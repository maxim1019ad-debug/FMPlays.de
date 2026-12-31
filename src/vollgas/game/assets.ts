import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { VOLLGAS_ASSET_BASE } from '../shared/constants.ts';
import type { MoodId } from '../sim/vehicles.ts';

export type PbrName = 'asphalt' | 'concrete' | 'sand' | 'grass' | 'plaster' | 'brick' | 'cobble' | 'roof' | 'damage';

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
  /** 1 = Fenster leuchten im Shader (Abend/Nacht/Regen), 0 = Tag. */
  nightAmount: number;
  /** Himmel: echtes HDRI oder dunkler Nachthimmel/Regenhimmel mit Sternen. */
  sky: 'hdr' | 'night' | 'rain';
  /** Sterne sichtbar? */
  stars: boolean;
  /** Regen (nasse Fahrbahn, Tropfen, Blitze)? */
  rain: boolean;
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
    fogFar: 1750,
    exposure: 0.56,
    envIntensity: 0.48,
    bgIntensity: 0.6,
    nightAmount: 0,
    sky: 'hdr',
    stars: false,
    rain: false,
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
    sunColor: 0xffa45c,
    sunIntensity: 1.75,
    hemiSky: 0x6372ad,
    hemiGround: 0x3a2f2b,
    hemiIntensity: 0.45,
    fogColor: 0x9a6650,
    fogNear: 230,
    fogFar: 1650,
    exposure: 0.58,
    envIntensity: 0.36,
    bgIntensity: 0.46,
    nightAmount: 1,
    sky: 'hdr',
    stars: false,
    rain: false,
    lampEmissive: 5.5,
    lampPool: 0.55,
    lampCone: 0.075,
    headlights: true,
    bloomStrength: 0.075,
    bloomRadius: 0.34,
    bloomThreshold: 1.06,
  },
  night: {
    label: 'Nacht',
    // Schwaches Mondlicht von schräg oben, kühles Blau.
    sunDir: [0.3, 0.78, -0.42],
    sunColor: 0x9fb6e8,
    sunIntensity: 0.34,
    hemiSky: 0x25335c,
    hemiGround: 0x0d1018,
    hemiIntensity: 0.26,
    fogColor: 0x0a1020,
    fogNear: 110,
    fogFar: 1200,
    exposure: 0.74,
    envIntensity: 0.16,
    bgIntensity: 0,
    nightAmount: 1,
    sky: 'night',
    stars: true,
    rain: false,
    lampEmissive: 7.5,
    lampPool: 0.66,
    lampCone: 0.12,
    headlights: true,
    bloomStrength: 0.2,
    bloomRadius: 0.45,
    bloomThreshold: 0.86,
  },
  rain: {
    label: 'Regen',
    // Nacht mit Regen: dunkler, graublauer Himmel, enger Nebel, nasse Straße.
    sunDir: [0.3, 0.78, -0.42],
    sunColor: 0x8fa3cf,
    sunIntensity: 0.2,
    hemiSky: 0x2c3a55,
    hemiGround: 0x0c1016,
    hemiIntensity: 0.34,
    fogColor: 0x101722,
    fogNear: 55,
    fogFar: 330,
    exposure: 0.66,
    envIntensity: 0.26,
    bgIntensity: 0,
    nightAmount: 1,
    sky: 'rain',
    stars: false,
    rain: true,
    lampEmissive: 7.5,
    lampPool: 0.78,
    lampCone: 0.14,
    headlights: true,
    bloomStrength: 0.17,
    bloomRadius: 0.48,
    bloomThreshold: 0.84,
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
  // Poly Haven cobblestone_floor_08 (CC0), Kopfsteinpflaster der Altstadt.
  cobble: { diff: 'cobble_diff.jpg', nor: 'cobble_nor.jpg', rough: 'cobble_rough.jpg', ao: 'cobble_ao.jpg' },
  // Poly Haven roof_tiles_14 (CC0), Dachziegel der Altstadt (v1.2).
  roof: { diff: 'roof_diff.jpg', nor: 'roof_nor.jpg', rough: 'roof_rough.jpg', ao: 'roof_ao.jpg' },
  // Poly Haven damaged_plaster (CC0), weiche Putz-/Backsteinmaske der Altstadt (v1.3).
  damage: { diff: 'damage_diff.jpg', nor: 'damage_nor.jpg', rough: 'damage_rough.jpg', ao: 'damage_ao.jpg' },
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
    // Nacht und Regen nutzen die vorhandenen Abend-Karten nur für Reflexionen; der Himmel wird dunkel übermalt.
    hdr: { day: dayHdr, evening: eveningHdr, night: eveningHdr, rain: eveningHdr },
    env: { day: envDay, evening: envEvening, night: envEvening, rain: envEvening },
    pbr,
    dispose: () => {
      for (const tex of textures) tex.dispose();
    },
  };
}
