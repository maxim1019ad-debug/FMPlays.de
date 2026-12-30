import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { VOLLGAS_ASSET_BASE } from '../shared/constants.ts';
import type { MoodId } from '../sim/vehicles.ts';

export type PbrName = 'asphalt' | 'concrete' | 'sand' | 'grass' | 'plaster' | 'brick';

export interface PbrSet {
  map: THREE.Texture;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
  aoMap: THREE.Texture | null;
}

export interface MoodConfig {
  label: string;
  /** Richtung zur Sonne (normiert, aus dem HDRI ausgelesen). */
  sunDir: [number, number, number];
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  exposure: number;
  envIntensity: number;
  bgIntensity: number;
  /** 1 = Abend (Fenster leuchten im Shader), 0 = Tag. */
  nightAmount: number;
  lampEmissive: number;
  lampPool: number;
  /** Deckkraft der Fake-Lichtkegel an den Laternen. */
  lampCone: number;
  headlights: boolean;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
}

export const MOODS: Record<MoodId, MoodConfig> = {
  day: {
    label: 'Tag',
    sunDir: [0.82, 0.39, 0.41],
    sunColor: 0xfff0d8,
    sunIntensity: 2.2,
    hemiSky: 0xbfd6f5,
    hemiGround: 0x5c5548,
    hemiIntensity: 0.26,
    fogColor: 0xa9bfd2,
    fogNear: 230,
    fogFar: 980,
    exposure: 0.56,
    envIntensity: 0.48,
    bgIntensity: 0.6,
    nightAmount: 0,
    lampEmissive: 0,
    lampPool: 0,
    lampCone: 0,
    headlights: false,
    bloomStrength: 0.07,
    bloomRadius: 0.5,
    bloomThreshold: 0.92,
  },
  evening: {
    label: 'Abend',
    sunDir: [0.74, 0.06, 0.67],
    sunColor: 0xff9a4a,
    sunIntensity: 2.3,
    hemiSky: 0x5c6aa6,
    hemiGround: 0x3a2f2b,
    hemiIntensity: 0.3,
    fogColor: 0x9a6650,
    fogNear: 230,
    fogFar: 920,
    exposure: 0.64,
    envIntensity: 0.42,
    bgIntensity: 0.55,
    nightAmount: 1,
    lampEmissive: 5.5,
    lampPool: 0.5,
    lampCone: 0.075,
    headlights: true,
    bloomStrength: 0.14,
    bloomRadius: 0.42,
    bloomThreshold: 0.9,
  },
};

export interface VollgasAssets {
  anisotropy: number;
  hdr: Record<MoodId, THREE.Texture>;
  env: Record<MoodId, THREE.Texture>;
  pbr: Record<PbrName, PbrSet>;
  dispose(): void;
}

const PBR_FILES: Record<PbrName, { diff: string; nor: string; rough: string; ao: string }> = {
  asphalt: { diff: 'asphalt_diff.jpg', nor: 'asphalt_nor.jpg', rough: 'asphalt_rough.jpg', ao: 'asphalt_ao.jpg' },
  concrete: { diff: 'concrete_diff.jpg', nor: 'concrete_nor.jpg', rough: 'concrete_rough.jpg', ao: 'concrete_ao.jpg' },
  sand: { diff: 'sand_diff.jpg', nor: 'sand_nor.jpg', rough: 'sand_rough.jpg', ao: 'sand_ao.jpg' },
  grass: { diff: 'grass_diff.jpg', nor: 'grass_nor.jpg', rough: 'grass_rough.jpg', ao: 'grass_ao.jpg' },
  plaster: { diff: 'plaster_diff.jpg', nor: 'plaster_nor.jpg', rough: 'plaster_rough.jpg', ao: 'plaster_ao.jpg' },
  brick: { diff: 'brick_diff.jpg', nor: 'brick_nor.jpg', rough: 'brick_rough.jpg', ao: 'brick_ao.jpg' },
};

/** Kopie einer Textur mit eigener Wiederholung (teilt das Bild mit dem Original). */
export function tiledTexture(texture: THREE.Texture, repeatX: number, repeatY: number): THREE.Texture {
  const copy = texture.clone();
  copy.wrapS = THREE.RepeatWrapping;
  copy.wrapT = THREE.RepeatWrapping;
  copy.repeat.set(repeatX, repeatY);
  copy.needsUpdate = true;
  return copy;
}

/** Lädt HDRIs (Tag/Abend) und alle PBR-Texturen von public/vollgas. */
export async function loadVollgasAssets(
  renderer: THREE.WebGLRenderer,
  onProgress: (fraction: number) => void,
): Promise<VollgasAssets> {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const pbrNames = Object.keys(PBR_FILES) as PbrName[];
  const total = 2 + pbrNames.length * 4;
  let done = 0;
  const tick = () => {
    done += 1;
    onProgress(Math.min(1, done / total));
  };

  const hdrLoader = new RGBELoader();
  const texLoader = new THREE.TextureLoader();

  const loadHdr = (file: string) =>
    new Promise<THREE.Texture>((resolve, reject) => {
      hdrLoader.load(
        `${VOLLGAS_ASSET_BASE}/hdri/${file}`,
        (tex) => {
          tick();
          resolve(tex);
        },
        undefined,
        (err) => reject(err instanceof Error ? err : new Error(`HDRI ${file} fehlt`)),
      );
    });

  const loadTex = (file: string, srgb: boolean) =>
    new Promise<THREE.Texture>((resolve, reject) => {
      texLoader.load(
        `${VOLLGAS_ASSET_BASE}/textures/${file}`,
        (tex) => {
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.anisotropy = maxAniso;
          tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tick();
          resolve(tex);
        },
        undefined,
        (err) => reject(err instanceof Error ? err : new Error(`Textur ${file} fehlt`)),
      );
    });

  const [dayHdr, eveningHdr] = await Promise.all([loadHdr('day.hdr'), loadHdr('evening.hdr')]);

  const pbrEntries = await Promise.all(
    pbrNames.map(async (name) => {
      const files = PBR_FILES[name];
      const [map, normalMap, roughnessMap, aoMap] = await Promise.all([
        loadTex(files.diff, true),
        loadTex(files.nor, false),
        loadTex(files.rough, false),
        loadTex(files.ao, false),
      ]);
      return [name, { map, normalMap, roughnessMap, aoMap }] as const;
    }),
  );
  const pbr = Object.fromEntries(pbrEntries) as Record<PbrName, PbrSet>;

  // Umgebungskarten für Reflexionen auf Lack, Chrom, Glas und nassem Asphalt.
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const bake = (tex: THREE.Texture) => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    const target = pmrem.fromEquirectangular(tex);
    return target.texture;
  };
  const envDay = bake(dayHdr);
  const envEvening = bake(eveningHdr);
  pmrem.dispose();

  const textures: THREE.Texture[] = [dayHdr, eveningHdr, envDay, envEvening];
  for (const name of pbrNames) {
    const set = pbr[name];
    textures.push(set.map);
    if (set.normalMap) textures.push(set.normalMap);
    if (set.roughnessMap) textures.push(set.roughnessMap);
    if (set.aoMap) textures.push(set.aoMap);
  }

  return {
    anisotropy: maxAniso,
    hdr: { day: dayHdr, evening: eveningHdr },
    env: { day: envDay, evening: envEvening },
    pbr,
    dispose: () => {
      for (const tex of textures) tex.dispose();
    },
  };
}
