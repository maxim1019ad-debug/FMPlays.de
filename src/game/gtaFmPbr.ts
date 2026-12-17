import * as THREE from 'three';
import {
  GTA_PBR_TEXTURE_DIR,
  GTA_PBR_TEXTURE_SETS,
  type GtaPbrSetName,
} from '../data/gtaFmAssets';

export interface GtaPbrSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

export interface GtaPbrApplyOptions {
  /** Wiederholung für das UV-Feld [0..1]. Bei gekachelten Box-/Plane-UVs (Weltkacheln) 1 lassen. */
  repeatX?: number;
  repeatY?: number;
  color?: number;
  roughness?: number;
  metalness?: number;
  normalScale?: number;
  envMapIntensity?: number;
}

/**
 * Lädt die lokalen CC0-PBR-Textursätze (Poly Haven, 1k-Farbe + 512er Normal/Roughness als WebP)
 * von `/assets/gta/tex/`. Alle Dateien liegen im Repo, es gibt keine externen URLs und kein CORS.
 * Schlägt ein Satz fehl, bleibt das Canvas-Fallback des Materials aktiv.
 */
export class GtaPbrLibrary {
  private loader = new THREE.TextureLoader();
  private sets = new Map<GtaPbrSetName, GtaPbrSet>();
  private loadedTextures: THREE.Texture[] = [];
  private loading: Promise<void> | null = null;

  loadAll(): Promise<void> {
    if (this.loading) return this.loading;
    this.loading = Promise.all(
      GTA_PBR_TEXTURE_SETS.map(async (name) => {
        try {
          const [map, normalMap, roughnessMap] = await Promise.all([
            this.loader.loadAsync(`${GTA_PBR_TEXTURE_DIR}/${name}_color.webp`),
            this.loader.loadAsync(`${GTA_PBR_TEXTURE_DIR}/${name}_normal.webp`),
            this.loader.loadAsync(`${GTA_PBR_TEXTURE_DIR}/${name}_rough.webp`),
          ]);
          map.colorSpace = THREE.SRGBColorSpace;
          normalMap.colorSpace = THREE.NoColorSpace;
          roughnessMap.colorSpace = THREE.NoColorSpace;
          for (const texture of [map, normalMap, roughnessMap]) {
            texture.wrapS = THREE.RepeatWrapping;
            texture.wrapT = THREE.RepeatWrapping;
            texture.anisotropy = 8;
            texture.needsUpdate = true;
            this.loadedTextures.push(texture);
          }
          this.sets.set(name, { map, normalMap, roughnessMap });
        } catch (error) {
          console.warn(`[GTA FM] PBR-Textur konnte nicht geladen werden: ${name}`, error);
        }
      }),
    ).then(() => undefined);
    return this.loading;
  }

  has(name: GtaPbrSetName): boolean {
    return this.sets.has(name);
  }

  /**
   * Weist einem Standard-Material echte PBR-Maps zu. Bei `repeatX = repeatY = 1` werden die
   * Texturen geteilt (wenig GPU-Speicher), sonst geklont. Die Flächen-Geometrien in
   * GtaFmGame skalieren ihre UVs in Weltkacheln, damit ein Textursatz überall gleich dicht liegt.
   */
  apply(
    material: THREE.MeshStandardMaterial,
    name: GtaPbrSetName,
    options: GtaPbrApplyOptions = {},
  ): boolean {
    const set = this.sets.get(name);
    if (!set) return false;
    const repeatX = options.repeatX ?? 1;
    const repeatY = options.repeatY ?? 1;
    const shared = repeatX === 1 && repeatY === 1;
    const pick = (texture: THREE.Texture): THREE.Texture => {
      if (shared) return texture;
      const clone = texture.clone();
      clone.wrapS = THREE.RepeatWrapping;
      clone.wrapT = THREE.RepeatWrapping;
      clone.anisotropy = 8;
      clone.repeat.set(repeatX, repeatY);
      clone.needsUpdate = true;
      this.loadedTextures.push(clone);
      return clone;
    };
    material.map = pick(set.map);
    material.normalMap = pick(set.normalMap);
    material.roughnessMap = pick(set.roughnessMap);
    const normalScale = options.normalScale ?? 1;
    material.normalScale.set(normalScale, normalScale);
    material.color.setHex(options.color ?? 0xffffff);
    material.roughness = options.roughness ?? 1;
    material.metalness = options.metalness ?? 0;
    if (options.envMapIntensity !== undefined) {
      material.envMapIntensity = options.envMapIntensity;
    }
    material.needsUpdate = true;
    return true;
  }

  dispose(): void {
    for (const texture of this.loadedTextures) texture.dispose();
    this.loadedTextures = [];
    this.sets.clear();
  }
}

/** Teilt eine UV-Koordinate (0..1) in Weltkacheln: u/v werden mit Größe / Kachelmeter multipliziert. */
export function tileUvAttribute(uv: THREE.BufferAttribute, repeatX: number, repeatY: number): void {
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * repeatX, uv.getY(i) * repeatY);
  }
  uv.needsUpdate = true;
}

/** Kachelt die UVs einer BoxGeometry nach Weltmaßen (jede Seite mit eigener Texturdichte). */
export function tileBoxGeometryUv(
  geometry: THREE.BufferGeometry,
  width: number,
  height: number,
  depth: number,
  tileMeters: number,
): void {
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / 4);
    const dims =
      face === 0 || face === 1
        ? [depth, height]
        : face === 2 || face === 3
          ? [width, depth]
          : [width, height];
    uv.setXY(i, uv.getX(i) * (dims[0] / tileMeters), uv.getY(i) * (dims[1] / tileMeters));
  }
  uv.needsUpdate = true;
}
