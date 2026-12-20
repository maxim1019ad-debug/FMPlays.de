import * as THREE from 'three';
import { ASSET_TIMEOUT_MS, withTimeout } from '../stability/loading';

/**
 * Lädt die echten PBR-Texturen (ambientCG, CC0, 2K-WebP) aus /assets/webgta/real/textures/.
 * Jede Textur wird beim Laden auf die Preset-Größe herunterskaliert (Low 512, Medium 1024,
 * High 2048), damit Handys nicht unnötig GPU-Speicher belegen.
 */

export interface RealTextureSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  emissiveMap?: THREE.Texture;
}

/**
 * Echte PBR-Texturen: Originale (2K) für Hoch/Ultra, vorberechnete 1K- (Mittel) und
 * 512-px-Varianten (Niedrig) unter textures-1k/ und textures-512/.
 */
export const REAL_TEXTURE_NAMES = [
  'Asphalt012',
  'Asphalt031',
  'PavingStones128',
  'Concrete034',
  'Facade021A',
  'Facade023A',
  'Facade024A',
  'Facade025A',
  'Facade017',
  'Bricks105',
  'CorrugatedSteel009',
  'RoofingTiles013A',
  'Ground054',
  'Grass004',
  'Metal032',
] as const;

export type RealTextureName = (typeof REAL_TEXTURE_NAMES)[number];

const EMISSIVE_FACADES: ReadonlySet<string> = new Set([
  'Facade021A',
  'Facade023A',
  'Facade024A',
  'Facade025A',
  'Facade017',
]);

export interface RealTextureLoadOptions {
  /** Basis-URL (Standard: /assets/webgta). */
  base?: string;
  /** Maximale Kantenlänge in Pixeln (Preset). */
  maxSize: number;
  anisotropy: number;
  /** Wird nach jeder fertigen Textur aufgerufen (für den Ladefortschritt). */
  onEach?: (done: number, total: number) => void;
  /** Wird gerufen, wenn eine Textur nicht geladen werden konnte (Ersatztextur aktiv). */
  onFail?: (name: string) => void;
  /** Höchstzeit je Textur; danach geht das Laden ohne sie weiter. */
  timeoutMs?: number;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Bild nicht ladbar: ${url}`));
    image.src = url;
  });
}

function canvasFromSource(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D-Canvas nicht verfügbar.');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Lädt ein Bild und skaliert es auf höchstens `maxSize` Pixel Kantenlänge.
 * Bevorzugt `createImageBitmap` (Dekodieren und Verkleinern laufen dann außerhalb des
 * Haupt-Threads, das spart beim Start deutlich Zeit), fällt sonst auf `<img>` zurück.
 */
async function loadImageCanvas(url: string, maxSize: number): Promise<HTMLCanvasElement> {
  if (typeof createImageBitmap === 'function' && typeof fetch === 'function') {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      let bitmap = await createImageBitmap(blob);
      const srcSize = Math.max(bitmap.width || 1, bitmap.height || 1);
      const size = Math.max(64, Math.min(maxSize, srcSize));
      if (size < srcSize) {
        const w = Math.max(1, Math.round((bitmap.width * size) / srcSize));
        const h = Math.max(1, Math.round((bitmap.height * size) / srcSize));
        const small = await createImageBitmap(bitmap, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
        bitmap.close();
        bitmap = small;
      }
      const width = bitmap.width;
      const height = bitmap.height;
      const canvas = canvasFromSource(bitmap, width, height);
      bitmap.close();
      return canvas;
    } catch {
      // Fallback unten (z. B. ältere Browser ohne resizeWidth).
    }
  }
  const image = await loadImage(url);
  const srcSize = Math.max(image.naturalWidth || 1, image.naturalHeight || 1);
  const size = Math.max(64, Math.min(maxSize, srcSize));
  return canvasFromSource(image, size, size);
}

export class RealTextureStore {
  readonly sets = new Map<RealTextureName, RealTextureSet>();
  private disposed = false;

  get(name: RealTextureName): RealTextureSet | undefined {
    return this.sets.get(name);
  }

  async load(options: RealTextureLoadOptions): Promise<void> {
    const base = options.base ?? '/assets/webgta';
    const maxAniso = Math.max(1, options.anisotropy);
    const queue = [...REAL_TEXTURE_NAMES];
    let cursor = 0;
    let done = 0;
    const worker = async (): Promise<void> => {
      for (;;) {
        const index = cursor;
        cursor += 1;
        if (index >= queue.length) return;
        const name = queue[index]!;
        // Kleinere Varianten (1K/512) liegen vorberechnet unter real/textures-1k bzw. -512.
        // So lädt ein Handy (Niedrig/Mittel) statt ~24 MB 2K-WebP nur ~1,5–7 MB herunter.
        const variant = options.maxSize <= 512 ? 'textures-512' : options.maxSize <= 1024 ? 'textures-1k' : 'textures';
        const variantTag = options.maxSize <= 512 ? '512' : options.maxSize <= 1024 ? '1K' : '2K';
        const dir = `${base}/real/${variant}/${name}`;
        const bigDir = `${base}/real/textures/${name}`;
        const textureUrl = (suffix: string): string => `${dir}/${name}_${variantTag}_${suffix}.webp`;
        const bigUrl = (suffix: string): string => `${bigDir}/${name}_2K_${suffix}.webp`;
        try {
          const loadOne = async (suffix: string, srgb: boolean): Promise<THREE.Texture> => {
            let url = textureUrl(suffix);
            let canvas: HTMLCanvasElement;
            try {
              canvas = await loadImageCanvas(url, options.maxSize);
            } catch (variantError) {
              // Variante fehlt (z. B. altes Deployment) → großes Original als Fallback.
              if (variant === 'textures') throw variantError;
              url = bigUrl(suffix);
              canvas = await loadImageCanvas(url, options.maxSize);
            }
            const texture = new THREE.CanvasTexture(canvas);
            texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            texture.wrapS = THREE.RepeatWrapping;
            texture.wrapT = THREE.RepeatWrapping;
            texture.anisotropy = maxAniso;
            texture.generateMipmaps = true;
            texture.minFilter = THREE.LinearMipmapLinearFilter;
            texture.magFilter = THREE.LinearFilter;
            texture.needsUpdate = true;
            return texture;
          };
          const [map, normalMap, roughnessMap] = await withTimeout(
            Promise.all([
              loadOne('Color', true),
              loadOne('NormalGL', false),
              loadOne('Roughness', false),
            ]),
            options.timeoutMs ?? ASSET_TIMEOUT_MS,
            `Textur ${name}`,
          );
          let emissiveMap: THREE.Texture | undefined;
          if (EMISSIVE_FACADES.has(name)) {
            try {
              let canvas: HTMLCanvasElement;
              try {
                canvas = await loadImageCanvas(textureUrl('Emissive'), options.maxSize);
              } catch (variantError) {
                if (variant === 'textures') throw variantError;
                canvas = await loadImageCanvas(bigUrl('Emissive'), options.maxSize);
              }
              emissiveMap = new THREE.CanvasTexture(canvas);
              emissiveMap.colorSpace = THREE.SRGBColorSpace;
              emissiveMap.wrapS = THREE.RepeatWrapping;
              emissiveMap.wrapT = THREE.RepeatWrapping;
              emissiveMap.anisotropy = maxAniso;
              emissiveMap.generateMipmaps = true;
              emissiveMap.minFilter = THREE.LinearMipmapLinearFilter;
              emissiveMap.magFilter = THREE.LinearFilter;
              emissiveMap.needsUpdate = true;
            } catch {
              emissiveMap = undefined;
            }
          }
          if (this.disposed) {
            map.dispose();
            normalMap.dispose();
            roughnessMap.dispose();
            emissiveMap?.dispose();
            return;
          }
          this.sets.set(name, { map, normalMap, roughnessMap, emissiveMap });
        } catch (error) {
          options.onFail?.(name);
          console.warn(`[WebGTA] Echte Textur ${name} fehlt – prozeduraler Fallback aktiv.`, error);
        }
        done += 1;
        options.onEach?.(done, queue.length);
      }
    };
    const workers = Array.from({ length: Math.min(6, queue.length) }, () => worker());
    await Promise.all(workers);
  }

  /** Setzt die Textur-Anisotropie aller geladenen echten Texturen (Grafikstufe). */
  setAnisotropy(value: number): void {
    const aniso = Math.max(1, Math.round(Number.isFinite(value) ? value : 1));
    for (const set of this.sets.values()) {
      set.map.anisotropy = aniso;
      set.normalMap.anisotropy = aniso;
      set.roughnessMap.anisotropy = aniso;
      if (set.emissiveMap) set.emissiveMap.anisotropy = aniso;
      set.map.needsUpdate = true;
      set.normalMap.needsUpdate = true;
      set.roughnessMap.needsUpdate = true;
      if (set.emissiveMap) set.emissiveMap.needsUpdate = true;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const set of this.sets.values()) {
      set.map.dispose();
      set.normalMap.dispose();
      set.roughnessMap.dispose();
      set.emissiveMap?.dispose();
    }
    this.sets.clear();
  }
}
