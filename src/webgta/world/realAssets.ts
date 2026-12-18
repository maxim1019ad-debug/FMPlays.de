import * as THREE from 'three';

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

function resizeToCanvas(image: HTMLImageElement, maxSize: number): HTMLCanvasElement {
  const srcSize = Math.max(image.naturalWidth || 1, image.naturalHeight || 1);
  const size = Math.max(64, Math.min(maxSize, srcSize));
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D-Canvas nicht verfügbar.');
  ctx.drawImage(image, 0, 0, size, size);
  return canvas;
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
    const worker = async (): Promise<void> => {
      for (;;) {
        const index = cursor;
        cursor += 1;
        if (index >= queue.length) return;
        const name = queue[index]!;
        const dir = `${base}/real/textures/${name}`;
        try {
          const loadOne = async (suffix: string, srgb: boolean): Promise<THREE.Texture> => {
            const image = await loadImage(`${dir}/${name}_2K_${suffix}.webp`);
            const texture = new THREE.CanvasTexture(resizeToCanvas(image, options.maxSize));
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
          const [map, normalMap, roughnessMap] = await Promise.all([
            loadOne('Color', true),
            loadOne('NormalGL', false),
            loadOne('Roughness', false),
          ]);
          let emissiveMap: THREE.Texture | undefined;
          if (EMISSIVE_FACADES.has(name)) {
            try {
              const image = await loadImage(`${dir}/${name}_Emissive.webp`);
              emissiveMap = new THREE.CanvasTexture(resizeToCanvas(image, options.maxSize));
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
          console.warn(`[WebGTA] Echte Textur ${name} fehlt – prozeduraler Fallback aktiv.`, error);
        }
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
