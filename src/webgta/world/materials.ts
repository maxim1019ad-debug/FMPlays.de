import * as THREE from 'three';
import { fbm2D } from '../gfx/noise';
import { heightCanvasToNormalCanvas, type TextureLibrary } from '../gfx/ProceduralTextures';
import { DISTRICT_IDS, type DistrictId } from './cityPlan';
import type { RealTextureSet, RealTextureStore } from './realAssets';
import { createDecalTextures, type DecalTextureSet } from './decals';
import { pixelRectToUv, type AtlasUV } from './atlasBatch';
import type { Season } from '../gfx/weather';

/**
 * Gemeinsame Materialien der Welt. Sie werden EINMAL erzeugt, von allen Chunks geteilt
 * und erst beim Entsorgen der Welt freigegeben (nicht beim Chunk-Entladen).
 * Bevorzugt echte PBR-Texturen (ambientCG, CC0); fehlen sie, greift der prozedurale Fallback.
 */

export type FacadeMaterialKey =
  | 'glass'
  | 'office'
  | 'officeAlt'
  | 'modern'
  | 'residential'
  | 'brick'
  | 'steel'
  | 'roof'
  | 'concrete'
  | 'metal';

export type SignKey =
  | 'neon-heights'
  | 'grand-lagoon'
  | 'neon-medical'
  | 'polizei'
  | 'eisenkai'
  | 'lumen'
  | 'pixel'
  | 'kai7'
  | 'turbowash'
  | 'orbit'
  | 'mondbar'
  | 'neon-bay'
  | 'altstadt'
  | 'lindenpark'
  | 'neonstrip'
  | 'industrie'
  | 'casino'
  | 'kino'
  | 'restaurant'
  | 'tankstelle'
  | 'polizei-altstadt'
  | 'stadion'
  | 'haltestelle'
  | 'baustelle';

export interface WorldMaterials {
  /** Grundfläche je Distrikt (Beton / Gras / Sand). */
  base: Record<DistrictId, THREE.MeshStandardMaterial>;
  road: THREE.MeshStandardMaterial;
  sidewalk: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  sand: THREE.MeshStandardMaterial;
  concreteGround: THREE.MeshStandardMaterial;
  /** Unbemalte Quader (Bordsteine, Masten, Container, Bänke …) über Vertex-Farben. */
  concrete: THREE.MeshStandardMaterial;
  /** Fahrbahnmarkierungen über Vertex-Farben. */
  markings: THREE.MeshStandardMaterial;
  water: THREE.MeshPhysicalMaterial;
  outerLand: THREE.MeshStandardMaterial;
  fallbackBuilding: Record<DistrictId, THREE.MeshStandardMaterial>;
  /** Echte Fassaden-/Detailmaterialien für die mehrteiligen Gebäude. */
  facades: Record<FacadeMaterialKey, THREE.MeshStandardMaterial>;
  windowGlass: THREE.MeshStandardMaterial;
  windowLit: THREE.MeshStandardMaterial;
  /**
   * Alle Leuchtschilder UND Neonflächen in EINEM Texturatlas (Vertex-Farben, Bloom-Layer).
   * Ein Material, ein Aufruf je Chunk statt je Schild/Marke.
   */
  signAtlas: THREE.MeshBasicMaterial;
  signAtlasCell(label: SignKey): AtlasUV;
  /** Weiße, voll deckende Atlas-Zelle für Neonflächen (nur Vertex-Farbe zählt). */
  signAtlasWhiteCell: AtlasUV;
  signPlane: THREE.PlaneGeometry;
  /** Warm beleuchtete Schaufenster im Erdgeschoss (Emissive über windowGlow). */
  shopWindow: THREE.MeshStandardMaterial;
  /** Straßen-Details (Gullis, Kanaldeckel, Flicken, Risse, Reifenspuren, Leitplanken). */
  streetDetail: THREE.MeshStandardMaterial;
  /** Pfützen mit HDRI-Reflexion (MeshPhysical, glatt); trocknen bei klarem Wetter aus. */
  puddle: THREE.MeshPhysicalMaterial;
  /** Warme Lichtkegel der Straßenlaternen am Boden (Additive, nachts an). */
  lampGlow: THREE.MeshBasicMaterial;
  /** Leuchtkegel unter Straßenlaternen (Additive, nachts über windowGlow). */
  lampCone: THREE.MeshBasicMaterial;
  /** Gischt-/Schaumstreifen an der Wasserlinie (scrollende Textur). */
  foam: THREE.MeshBasicMaterial;
  /** Breiterer, weicherer Schaum-Saum vor der Wasserlinie (zweite Welle). */
  foamWide: THREE.MeshBasicMaterial;
  /** Graffiti und Plakate gemeinsam in EINEM Texturatlas (ein Aufruf je Chunk). */
  decalAtlas: THREE.MeshStandardMaterial;
  decalCell(type: 'graffiti' | 'poster' | 'sign' | 'billboard', variant: number | string): AtlasUV | null;
  /** true, wenn mindestens die Kern-PBR-Texturen echt geladen wurden. */
  hasRealTextures: boolean;
  fallbackUnitBox: THREE.BoxGeometry;
  signalBulb: THREE.SphereGeometry;
  signalLampMaterial: THREE.MeshBasicMaterial;
  setWindowGlow(glow: number): void;
  /** Wetter/Jahreszeit auf Materialien anwenden: Nässe, Bewölkung, Regen, Schneedecke 0..1, Jahreszeit. */
  setWeather(wetness: number, cloudiness: number, rain: number, snowCover?: number, season?: Season): void;
  /** Setzt die Textur-Anisotropie der Material-Texturen (Grafikstufe). */
  setAnisotropy(value: number): void;
  /** Skaliert alle Umgebungsreflexionen (envMapIntensity) je Grafikstufe (0.45 … 1.2). */
  setReflectionScale(scale: number): void;
  updateWater(timeSeconds: number, wind?: number): void;
  dispose(): void;
}

interface PbrLike {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  emissiveMap?: THREE.Texture;
}

const SIGN_DEFS: ReadonlyArray<readonly [SignKey, string, string]> = [
  ['neon-heights', 'NEON HEIGHTS', '#35d7ff'],
  ['grand-lagoon', 'GRAND LAGOON', '#ff4fa3'],
  ['neon-medical', 'NEON MEDICAL', '#ff5566'],
  ['polizei', 'POLIZEI', '#4d8cff'],
  ['eisenkai', 'EISENKAI', '#ff8a3d'],
  ['lumen', 'LUMEN MOTEL', '#b48cff'],
  ['pixel', 'PIXEL ARCADE', '#4dff9a'],
  ['kai7', 'KAI 7', '#ffbe3d'],
  ['turbowash', 'TURBO WASH', '#35c8ff'],
  ['orbit', 'ORBIT DINER', '#ff5a6e'],
  ['mondbar', 'MONO BAR', '#ff4fd8'],
  ['neon-bay', 'NEON BAY', '#35d7ff'],
  ['altstadt', 'ALTSTADT KRONENVIERTEL', '#ffc76b'],
  ['lindenpark', 'LINDENPARK', '#b6e388'],
  ['neonstrip', 'NEON STRIP', '#ff5fd2'],
  ['industrie', 'INDUSTRIEGEBIET OST', '#ff8a3d'],
  ['casino', 'CASINO NEON BAY', '#ffd23f'],
  ['kino', 'LICHTSPIELHAUS', '#ff8a5c'],
  ['restaurant', 'KRONE & KELLE', '#ffb86b'],
  ['tankstelle', 'TANKSTELLE LINDENHOF', '#7dffb2'],
  ['polizei-altstadt', 'POLIZEI ALTSTADT', '#4d8cff'],
  ['stadion', 'LINDENSTADION', '#8fd8ff'],
  ['haltestelle', 'HALTESTELLE', '#ffd166'],
  ['baustelle', 'BAUSTELLE', '#ff8a3d'],
];

const WARM_EMISSIVE = 0xffd9a8;

function pbrMaterial(
  set: PbrLike,
  options: {
    metalness?: number;
    roughness?: number;
    normalScale?: number;
    envMapIntensity?: number;
    polygonOffset?: boolean;
    vertexColors?: boolean;
    color?: number;
  } = {},
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(options.normalScale ?? 0.9, options.normalScale ?? 0.9),
    roughnessMap: set.roughnessMap,
    roughness: options.roughness ?? 1,
    metalness: options.metalness ?? 0,
    vertexColors: options.vertexColors ?? true,
    envMapIntensity: options.envMapIntensity ?? 0.65,
    color: options.color ?? 0xffffff,
  });
  if (options.polygonOffset) {
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -1;
  }
  return material;
}

function createGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const image = ctx.createImageData(size, size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const dx = (x + 0.5) / size - 0.5;
        const dy = (y + 0.5) / size - 0.5;
        const r = Math.hypot(dx, dy) * 2;
        const a = Math.max(0, Math.min(1, Math.pow(Math.max(0, 1 - r), 2.2)));
        const i = (y * size + x) * 4;
        image.data[i] = 255;
        image.data[i + 1] = 255;
        image.data[i + 2] = 255;
        image.data[i + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** Weicher Lichtkegel einer Laterne: oben (v=1) hell, nach unten und zu den Rändern ausblendend. */
function createLampConeTexture(): THREE.CanvasTexture {
  const width = 32;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const image = ctx.createImageData(width, height);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const v = 1 - y / height;
        const u = x / width;
        // Feine senkrechte Streifen wie im Lampenkegel, nach unten weich auslaufend.
        const streaks = 0.82 + 0.18 * Math.sin(u * Math.PI * 2 * 3 + v * 2.5);
        const a = Math.max(0, Math.min(1, Math.pow(v, 1.8) * streaks * 0.85));
        const i = (y * width + x) * 4;
        image.data[i] = 255;
        image.data[i + 1] = 220;
        image.data[i + 2] = 170;
        image.data[i + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** Kachelbare Schaum-/Gischt-Textur (helle Streifen, oben/unten ausblendend). */
function createFoamTexture(seed = 73, softness = 0): THREE.CanvasTexture {
  const width = 512;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const image = ctx.createImageData(width, height);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const u = x / width;
        const v = y / height;
        const bands = Math.abs(
          Math.sin(v * Math.PI * (softness > 0 ? 1.8 : 2.6) + Math.sin(u * Math.PI * 6) * 0.45),
        );
        const noise = fbm2D(u * 16, v * 6, 4, seed, 2, 0.55, 14);
        const fine = fbm2D(u * 46, v * 18, 2, seed + 7, 2, 0.5, 10);
        const edge = Math.pow(Math.sin(v * Math.PI), softness > 0 ? 1.25 : 0.65);
        const foam = bands * 0.68 + noise * 0.5 + fine * 0.22 - 0.34;
        const a = Math.max(0, Math.min(1, foam * edge * (softness > 0 ? 0.8 : 0.98)));
        const i = (y * width + x) * 4;
        image.data[i] = 235;
        image.data[i + 1] = 244;
        image.data[i + 2] = 246;
        image.data[i + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function createWaterNormalTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D-Canvas nicht verfügbar.');
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      // Zwei gekreuzte Wellenzüge + FBM-Rauschen, kachelbar über ganze Perioden.
      const wave =
        Math.sin((u * 4 + v * 2) * Math.PI * 2) * 0.42 +
        Math.sin((u * 3 - v * 5) * Math.PI * 2 + 1.3) * 0.3 +
        Math.sin((u * 7 + v * 3) * Math.PI * 2 + 0.4) * 0.15 +
        Math.sin((u * 2 - v * 9) * Math.PI * 2 + 2.1) * 0.1;
      const ripple = fbm2D(u * 8, v * 8, 3, 41, 2, 0.55, 8);
      const chop = fbm2D(u * 24, v * 24, 2, 17, 2, 0.5, 12);
      const h = Math.max(0, Math.min(1, 0.5 + wave * 0.17 + (ripple - 0.5) * 0.32 + (chop - 0.5) * 0.14));
      const i = (y * size + x) * 4;
      const b = Math.round(h * 255);
      image.data[i] = b;
      image.data[i + 1] = b;
      image.data[i + 2] = b;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const normalCanvas = heightCanvasToNormalCanvas(canvas, 4.0);
  const texture = new THREE.CanvasTexture(normalCanvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function createWorldMaterials(
  textures: TextureLibrary,
  real: RealTextureStore | null = null,
): WorldMaterials {
  const owned: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];
  const ownedGeometries: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.Material>(material: T): T => {
    owned.push(material);
    return material;
  };
  const getReal = (name: Parameters<RealTextureStore['get']>[0]): RealTextureSet | undefined => real?.get(name);

  // Rauere, feinkörnigere Asphalt-PBR (ambientCG Asphalt031, CC0) als Fahrbahnbelag.
  const asphaltSet: PbrLike = getReal('Asphalt031') ?? getReal('Asphalt012') ?? textures.asphalt(1);
  const sidewalkSet: PbrLike = getReal('PavingStones128') ?? textures.sidewalk(1);
  const grassSet: PbrLike = getReal('Grass004') ?? textures.grass(1);
  const concreteSet: PbrLike = getReal('Concrete034') ?? textures.sidewalk(2);
  const sandSet: PbrLike = getReal('Ground054') ?? textures.sidewalk(3);

  const road = track(
    pbrMaterial(asphaltSet, { metalness: 0.04, roughness: 0.95, normalScale: 0.95, envMapIntensity: 0.85, polygonOffset: true }),
  );
  const sidewalk = track(
    pbrMaterial(sidewalkSet, { metalness: 0.0, roughness: 1, normalScale: 1.0, envMapIntensity: 0.55 }),
  );
  const grass = track(pbrMaterial(grassSet, { metalness: 0.0, roughness: 1, normalScale: 0.85, envMapIntensity: 0.35 }));
  const concreteGround = track(
    pbrMaterial(concreteSet, { metalness: 0.02, roughness: 0.97, normalScale: 0.65, envMapIntensity: 0.3, color: 0x9a9a98 }),
  );
  const sand = track(pbrMaterial(sandSet, { metalness: 0, roughness: 1.0, normalScale: 0.9, envMapIntensity: 0.35 }));

  // Grundfläche je Distrikt; die Farbtönung kommt über Vertex-Farben im Chunk-Builder.
  const base: Record<DistrictId, THREE.MeshStandardMaterial> = {
    downtown: concreteGround,
    residential: grass,
    industrial: concreteGround,
    beach: sand,
    altstadt: concreteGround,
    wohnpark: grass,
    neonstrip: concreteGround,
    industrie: concreteGround,
    land: grass,
  };

  const concrete = track(
    pbrMaterial(concreteSet, { metalness: 0.02, roughness: 0.98, normalScale: 0.7, envMapIntensity: 0.22, color: 0x6e7072 }),
  );
  // Beton soll matt sein (keine Glanzreflexe auf Dächern/Bordsteinen).
  concrete.roughnessMap = null;
  const markings = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0,
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      envMapIntensity: 0.45,
    }),
  );

  // Wasser: glänzende, wellige Oberfläche mit HDRI-Reflexion.
  const waterNormal = createWaterNormalTexture();
  ownedTextures.push(waterNormal);
  waterNormal.repeat.set(46, 62);
  const water = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0d5a76,
      roughness: 0.07,
      metalness: 0.0,
      normalMap: waterNormal,
      normalScale: new THREE.Vector2(0.72, 0.72),
      clearcoat: 1,
      clearcoatRoughness: 0.045,
      envMapIntensity: 1.75,
      reflectivity: 0.65,
    }),
  );

  // Schaum/Gischt an der Wasserlinie: gekachelte Prozedur-Textur, scrollt mit der Zeit.
  const foamTexture = createFoamTexture(73, 0);
  ownedTextures.push(foamTexture);
  const foam = track(
    new THREE.MeshBasicMaterial({
      map: foamTexture,
      color: 0xe8f1f2,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      toneMapped: true,
      side: THREE.DoubleSide,
    }),
  );
  // Zweiter, breiterer Schaum-Saum weiter draußen auf dem Wasser (weicher, langsamer).
  const foamWideTexture = createFoamTexture(131, 1);
  ownedTextures.push(foamWideTexture);
  const foamWide = track(
    new THREE.MeshBasicMaterial({
      map: foamWideTexture,
      color: 0xdcecef,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      toneMapped: true,
      side: THREE.DoubleSide,
    }),
  );

  // Lichtkegel der Straßenlaternen: radialer Glow (Additive), Intensität über setWindowGlow.
  const lampGlowTexture = createGlowTexture();
  ownedTextures.push(lampGlowTexture);
  const lampGlow = track(
    new THREE.MeshBasicMaterial({
      map: lampGlowTexture,
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const lampConeTexture = createLampConeTexture();
  ownedTextures.push(lampConeTexture);
  const lampCone = track(
    new THREE.MeshBasicMaterial({
      map: lampConeTexture,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      side: THREE.DoubleSide,
      fog: true,
    }),
  );
  lampCone.visible = false;
  const outerLand = track(
    new THREE.MeshStandardMaterial({
      color: 0x3c4d34,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0.3,
    }),
  );

  const fallbackBuilding = {} as Record<DistrictId, THREE.MeshStandardMaterial>;
  for (const id of DISTRICT_IDS) {
    fallbackBuilding[id] = track(
      new THREE.MeshStandardMaterial({
        color: id === 'downtown' ? 0x33475f : id === 'residential' ? 0xc9a07a : id === 'industrial' ? 0x8a8078 : 0xe8dcc0,
        roughness: 0.85,
        metalness: id === 'downtown' ? 0.25 : 0.05,
        envMapIntensity: 0.5,
      }),
    );
  }

  // ---------------------------------------------------------------- Fassaden (echte PBR-Sets)
  const emissiveFacades: THREE.MeshStandardMaterial[] = [];
  const facadeMaterial = (
    realName: Parameters<RealTextureStore['get']>[0] | null,
    fallback: PbrLike | null,
    options: { metalness?: number; envMapIntensity?: number; normalScale?: number; fallbackColor?: number; emissive?: boolean } = {},
  ): THREE.MeshStandardMaterial => {
    const realSet = realName ? getReal(realName) : undefined;
    if (realSet) {
      const material = new THREE.MeshStandardMaterial({
        map: realSet.map,
        normalMap: realSet.normalMap,
        normalScale: new THREE.Vector2(options.normalScale ?? 0.85, options.normalScale ?? 0.85),
        roughnessMap: realSet.roughnessMap,
        roughness: 1,
        metalness: options.metalness ?? 0.08,
        envMapIntensity: options.envMapIntensity ?? 0.7,
        vertexColors: true,
        emissive: new THREE.Color(WARM_EMISSIVE),
        emissiveMap: options.emissive ? realSet.emissiveMap ?? null : null,
        emissiveIntensity: 0,
      });
      if (options.emissive && realSet.emissiveMap) emissiveFacades.push(material);
      return track(material);
    }
    if (fallback) {
      const material = pbrMaterial(fallback, {
        metalness: options.metalness ?? 0.08,
        envMapIntensity: options.envMapIntensity ?? 0.8,
        vertexColors: true,
      });
      if (options.emissive && fallback.emissiveMap) {
        material.emissive = new THREE.Color(WARM_EMISSIVE);
        material.emissiveMap = fallback.emissiveMap;
        material.emissiveIntensity = 0;
        emissiveFacades.push(material);
      }
      return track(material);
    }
    return track(
      new THREE.MeshStandardMaterial({
        color: options.fallbackColor ?? 0x6f747c,
        roughness: 0.86,
        metalness: options.metalness ?? 0.05,
        envMapIntensity: 0.6,
      }),
    );
  };

  const facades: Record<FacadeMaterialKey, THREE.MeshStandardMaterial> = {
    glass: facadeMaterial('Facade021A', textures.facade('glass', 11), { metalness: 0.32, envMapIntensity: 1.1, emissive: true }),
    office: facadeMaterial('Facade023A', textures.facade('glass', 12), { metalness: 0.22, emissive: true }),
    officeAlt: facadeMaterial('Facade024A', textures.facade('hotel', 12), { metalness: 0.2, emissive: true }),
    modern: facadeMaterial('Facade025A', textures.facade('hotel', 13), { metalness: 0.14, emissive: true }),
    residential: facadeMaterial('Facade017', textures.facade('residential', 11), { metalness: 0.05, emissive: true }),
    brick: facadeMaterial('Bricks105', textures.facade('residential', 12), { metalness: 0.02, fallbackColor: 0xb9806a }),
    steel: facadeMaterial('CorrugatedSteel009', textures.facade('industrial', 11), { metalness: 0.38, envMapIntensity: 0.95, fallbackColor: 0x7d858d }),
    roof: facadeMaterial('RoofingTiles013A', concreteSet, { metalness: 0.05, envMapIntensity: 0.4, fallbackColor: 0x55595e }),
    concrete: facadeMaterial('Concrete034', concreteSet, { metalness: 0.02, envMapIntensity: 0.35, fallbackColor: 0x74787c }),
    // Hinweis: Concrete034 ist sehr hell; die Materialfarbe dunkelt es auf realistisches Betongrau ab.
    metal: facadeMaterial('Metal032', concreteSet, { metalness: 0.62, envMapIntensity: 0.85, fallbackColor: 0x4b5058 }),
  };

  facades.concrete.color.setHex(0x707274);
  facades.concrete.roughnessMap = null;
  facades.concrete.roughness = 0.96;
  facades.concrete.envMapIntensity = 0.2;

  const windowGlass = track(
    new THREE.MeshStandardMaterial({
      color: 0x131d28,
      roughness: 0.06,
      metalness: 0.72,
      envMapIntensity: 1.6,
    }),
  );
  const windowLit = track(
    new THREE.MeshStandardMaterial({
      color: 0x1b2530,
      roughness: 0.08,
      metalness: 0.5,
      envMapIntensity: 1.2,
      emissive: new THREE.Color(WARM_EMISSIVE),
      emissiveIntensity: 0,
    }),
  );

  // Leuchtschilder-Atlas: 2 Spalten × 6 Reihen à 512×160 px.
  const signCols = 2;
  const signCellW = 512;
  const signCellH = 160;
  const signRows = Math.ceil(SIGN_DEFS.length / signCols);
  const signAtlasW = signCols * signCellW;
  const signAtlasH = signRows * signCellH + 64;
  const signCanvas = document.createElement('canvas');
  signCanvas.width = signAtlasW;
  signCanvas.height = signAtlasH;
  const signCtx = signCanvas.getContext('2d');
  const signCells = {} as Record<SignKey, AtlasUV>;
  SIGN_DEFS.forEach(([key, text, color], index) => {
    const source = textures.neonSign(text, color);
    const x = (index % signCols) * signCellW;
    const y = Math.floor(index / signCols) * signCellH;
    signCtx?.drawImage(source.image as CanvasImageSource, x, y, signCellW, signCellH);
    // 1 px Innenabstand, damit die Lineare Filterung nicht in die Nachbarzelle greift.
    signCells[key] = pixelRectToUv(x + 1, y + 1, signCellW - 2, signCellH - 2, signAtlasW, signAtlasH);
  });
  // Weißer Block für Neonflächen (an den Rändern transparent, damit keine Nachbarzelle blutet).
  if (signCtx) {
    signCtx.fillStyle = '#ffffff';
    signCtx.fillRect(768, signRows * signCellH, 240, 56);
  }
  const signAtlasTex = new THREE.CanvasTexture(signCanvas);
  signAtlasTex.colorSpace = THREE.SRGBColorSpace;
  signAtlasTex.anisotropy = 4;
  signAtlasTex.wrapS = THREE.ClampToEdgeWrapping;
  signAtlasTex.wrapT = THREE.ClampToEdgeWrapping;
  signAtlasTex.needsUpdate = true;
  ownedTextures.push(signAtlasTex);
  const signAtlas = track(
    new THREE.MeshBasicMaterial({
      map: signAtlasTex,
      vertexColors: true,
      transparent: true,
      toneMapped: false,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const signAtlasWhiteCell = pixelRectToUv(776, signRows * signCellH + 8, 224, 40, signAtlasW, signAtlasH);
  const signPlane = new THREE.PlaneGeometry(1, 1);
  ownedGeometries.push(signPlane);

  // ---------------------------------------------------------------- Stadt-Details (Runde 2)
  const decals: DecalTextureSet = createDecalTextures();
  ownedTextures.push(decals.shopWindow);
  for (const tex of decals.graffiti) ownedTextures.push(tex);
  for (const tex of decals.posters) ownedTextures.push(tex);
  for (const tex of decals.billboards) ownedTextures.push(tex);
  for (const tex of Object.values(decals.streetSigns)) ownedTextures.push(tex);

  const shopWindow = track(
    new THREE.MeshStandardMaterial({
      map: decals.shopWindow,
      emissive: new THREE.Color(0xffb066),
      emissiveMap: decals.shopWindow,
      emissiveIntensity: 0.4,
      color: 0x9a8a78,
      roughness: 0.32,
      metalness: 0.25,
      envMapIntensity: 1.1,
      vertexColors: true,
    }),
  );

  const streetDetail = track(
    pbrMaterial(concreteSet, {
      metalness: 0.18,
      roughness: 0.9,
      normalScale: 0.35,
      envMapIntensity: 0.35,
      vertexColors: true,
      polygonOffset: true,
    }),
  );
  streetDetail.roughnessMap = null;
  streetDetail.roughness = 0.86;

  const puddle = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0e141c,
      roughness: 0.035,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 2.35,
      reflectivity: 0.75,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      vertexColors: true,
    }),
  );

  // Graffiti + Plakate in EINEM Atlas: 4 Spalten × 2 Reihen à 512×512 px (2048×1024).
  const decalAtlasW = 2048;
  const decalAtlasH = 1024;
  const decalCanvas = document.createElement('canvas');
  decalCanvas.width = decalAtlasW;
  decalCanvas.height = decalAtlasH;
  const decalCtx = decalCanvas.getContext('2d');
  const graffitiCells: AtlasUV[] = decals.graffiti.map((tex, index) => {
    const x = index * 512;
    const y = 0;
    const w = 512;
    const h = 256;
    decalCtx?.drawImage(tex.image as CanvasImageSource, x, y, w, h);
    return pixelRectToUv(x + 1, y + 1, w - 2, h - 2, decalAtlasW, decalAtlasH);
  });
  const posterCells: AtlasUV[] = decals.posters.map((tex, index) => {
    const x = index * 512 + 128;
    const y = 512 + 64;
    const w = 256;
    const h = 384;
    decalCtx?.drawImage(tex.image as CanvasImageSource, x, y, w, h);
    return pixelRectToUv(x + 1, y + 1, w - 2, h - 2, decalAtlasW, decalAtlasH);
  });
  // Straßenschilder: 4 Spalten × 2 Reihen à 512×128 px im Bereich y=256..512.
  const streetSignCells: Record<string, AtlasUV> = {};
  Object.entries(decals.streetSigns).forEach(([name, tex], index) => {
    const x = (index % 4) * 512;
    const y = 256 + Math.floor(index / 4) * 128;
    decalCtx?.drawImage(tex.image as CanvasImageSource, x, y, 512, 128);
    streetSignCells[name] = pixelRectToUv(x + 1, y + 1, 510, 126, decalAtlasW, decalAtlasH);
  });
  // Große Werbetafeln: 2 Stück im freien Bereich rechts unten (je 496×240 px).
  const billboardCells: AtlasUV[] = decals.billboards.map((tex, index) => {
    const x = 1544;
    const y = 520 + index * 256;
    const w = 496;
    const h = 240;
    decalCtx?.drawImage(tex.image as CanvasImageSource, x, y, w, h);
    return pixelRectToUv(x + 1, y + 1, w - 2, h - 2, decalAtlasW, decalAtlasH);
  });
  const decalAtlasTex = new THREE.CanvasTexture(decalCanvas);
  decalAtlasTex.colorSpace = THREE.SRGBColorSpace;
  decalAtlasTex.anisotropy = 4;
  decalAtlasTex.wrapS = THREE.ClampToEdgeWrapping;
  decalAtlasTex.wrapT = THREE.ClampToEdgeWrapping;
  decalAtlasTex.needsUpdate = true;
  ownedTextures.push(decalAtlasTex);
  const decalAtlas = track(
    new THREE.MeshStandardMaterial({
      map: decalAtlasTex,
      transparent: true,
      depthWrite: false,
      roughness: 0.82,
      metalness: 0,
      envMapIntensity: 0.3,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  const fallbackUnitBox = new THREE.BoxGeometry(1, 1, 1);
  fallbackUnitBox.translate(0, 0.5, 0);

  const signalBulb = new THREE.SphereGeometry(0.15, 8, 6);
  const signalLampMaterial = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    }),
  );

  const hasRealTextures = Boolean((getReal('Asphalt031') || getReal('Asphalt012')) && getReal('Facade021A'));

  // ---------------------------------------------------------------- Umgebungsreflexion je Grafikstufe
  // Basislage aller envMapIntensity-Werte merken; Wasser, Pfütze und Schaum werden in
  // setWeather/applyReflectionScale separat skaliert.
  const envBases = new Map<THREE.Material, number>();
  for (const material of owned) {
    if (material === (water as THREE.Material) || material === (puddle as THREE.Material) || material === (foam as THREE.Material) || material === (foamWide as THREE.Material)) {
      continue;
    }
    const std = material as THREE.MeshStandardMaterial;
    if (typeof std.envMapIntensity === 'number') envBases.set(material, std.envMapIntensity);
  }
  // Jahreszeit/Schnee: Grundfarben einmal merken, damit Tönung nicht aufsummiert.
  const seasonalBases = new Map<THREE.MeshStandardMaterial, THREE.Color>();
  const seasonalTinted: THREE.MeshStandardMaterial[] = [
    sidewalk,
    concreteGround,
    concrete,
    sand,
    road,
    outerLand,
    facades.roof,
    grass,
  ];
  const seasonalWhite = new THREE.Color(0.86, 0.9, 0.96);
  const seasonalAutumn = new THREE.Color(0.62, 0.48, 0.16);
  const seasonalSpring = new THREE.Color(0.62, 0.82, 0.5);
  let reflectionScale = 1;
  let lastWet = 0;
  let lastCloud = 0;
  let lastPour = 0;
  let lastGlow = -1;
  const applyReflectionScale = (): void => {
    for (const [material, base] of envBases) {
      (material as THREE.MeshStandardMaterial).envMapIntensity = base * reflectionScale;
    }
    // Nasse Schaufenster und Autoglas spiegeln stärker; Pfützen und Wasser folgen der Stufe.
    shopWindow.envMapIntensity = 1.1 * reflectionScale * (1 + lastWet * 0.7);
    shopWindow.roughness = 0.32 - lastWet * 0.14;
    puddle.envMapIntensity = (0.5 + lastWet * 2.05) * reflectionScale;
    water.envMapIntensity = (1.75 + lastPour * 0.4 - lastCloud * 0.3) * reflectionScale;
  };

  return {
    base,
    road,
    sidewalk,
    grass,
    sand,
    concreteGround,
    concrete,
    markings,
    water,
    outerLand,
    fallbackBuilding,
    facades,
    windowGlass,
    windowLit,
    signAtlas,
    signAtlasCell: (label: SignKey) => signCells[label],
    signAtlasWhiteCell,
    signPlane,
    shopWindow,
    streetDetail,
    puddle,
    lampGlow,
    lampCone,
    foam,
    foamWide,
    decalAtlas,
    decalCell: (type, variant) => {
      if (type === 'sign') return streetSignCells[String(variant)] ?? null;
      const index = Math.abs(Math.floor(Number(variant) || 0));
      if (type === 'graffiti') return graffitiCells[index % graffitiCells.length] ?? null;
      if (type === 'billboard') return billboardCells[index % billboardCells.length] ?? null;
      return posterCells[index % posterCells.length] ?? null;
    },
    hasRealTextures,
    fallbackUnitBox,
    signalBulb,
    signalLampMaterial,
    setWindowGlow(glow: number): void {
      const value = Math.max(0, Math.min(1.2, glow));
      if (Math.abs(value - lastGlow) < 0.002) return;
      lastGlow = value;
      for (const material of emissiveFacades) material.emissiveIntensity = value * 2.35;
      windowLit.emissiveIntensity = value * 2.7;
      shopWindow.emissiveIntensity = 0.12 + value * 2.05;
      // Nachts wird das Schaufenster warm, am Tag bleibt nur ein leises Restlicht.
      shopWindow.color.setRGB(0.9 - value * 0.45, 0.82 - value * 0.42, 0.72 - value * 0.38);
      // Neonflächen und Leuchtschilder werden nachts kräftiger (HDR > 1 für Bloom).
      signAtlas.color.setScalar(0.68 + value * 0.36);
      // Straßenlaternen: dezente, warme Lichtkegel am Boden (nicht ausgebrannt).
      lampGlow.opacity = Math.max(0, value - 0.12) * 0.42;
      lampGlow.visible = lampGlow.opacity > 0.01;
      // Lichtkegel unter den Laternen: sichtbarer warmer Kegel in der Luft.
      lampCone.opacity = Math.max(0, value - 0.1) * 0.42;
      lampCone.visible = lampCone.opacity > 0.01;
    },
    setWeather(wetness: number, cloudiness: number, rain: number, snowCover = 0, season: Season = 'spring'): void {
      const wet = Math.max(0, Math.min(1, wetness));
      const cloud = Math.max(0, Math.min(1, cloudiness));
      const pour = Math.max(0, Math.min(1, rain));
      lastWet = wet;
      lastCloud = cloud;
      lastPour = pour;
      // Jahreszeit/Schnee: Schneedecke auf Gehwegen, Dächern, Wiesen und leicht auf der Straße.
      const snow = Math.max(0, Math.min(1, Number.isFinite(snowCover) ? snowCover : 0));
      if (seasonalBases.size === 0) {
        for (const material of seasonalTinted) seasonalBases.set(material, material.color.clone());
      }
      const applyTint = (material: THREE.MeshStandardMaterial, color: THREE.Color): void => {
        const base = seasonalBases.get(material);
        if (base) material.color.copy(base).lerp(color, snow * (material === road ? 0.42 : 0.78));
      };
      const white = seasonalWhite;
      applyTint(sidewalk, white);
      applyTint(concreteGround, white);
      applyTint(concrete, white);
      applyTint(sand, white);
      applyTint(road, white);
      applyTint(outerLand, white);
      applyTint(facades.roof, white);
      // Gras/Wiese: im Herbst gelb-braun, im Winter schneebedeckt, im Frühling frisch.
      const grassBase = seasonalBases.get(grass);
      if (grassBase) {
        grass.color.copy(grassBase);
        if (season === 'autumn') grass.color.lerp(seasonalAutumn, 0.42 * (1 - snow));
        else if (season === 'spring') grass.color.lerp(seasonalSpring, 0.12);
        grass.color.lerp(white, snow * 0.8);
      }
      const landBase = seasonalBases.get(outerLand);
      if (landBase) {
        outerLand.color.copy(landBase);
        if (season === 'autumn') outerLand.color.lerp(seasonalAutumn, 0.35 * (1 - snow));
        outerLand.color.lerp(white, snow * 0.7);
      }
      // Pfützen im Schnee etwas matter, sonst wie bisher.
      puddle.opacity = (0.07 + wet * 0.8) * (1 - snow * 0.35);
      // Pfützen: klar nur dezente Reste, im Regen spiegelnd und sichtbar.
      puddle.opacity = 0.07 + wet * 0.8;
      puddle.roughness = 0.14 - wet * 0.115;
      puddle.clearcoatRoughness = 0.1 - wet * 0.08;
      // Wasser: bei Regen glatter/reflektierender, bei Bewölkung dunkler und unruhiger.
      water.roughness = 0.07 - pour * 0.03;
      water.normalScale.setScalar(0.72 + cloud * 0.1 + pour * 0.14);
      water.color.setRGB(0.055 * (1 - cloud * 0.28), 0.357 * (1 - cloud * 0.22), 0.459 * (1 - cloud * 0.18));
      foam.opacity = 0.32 + cloud * 0.08 + pour * 0.12;
      foamWide.opacity = 0.2 + cloud * 0.05 + pour * 0.1;
      applyReflectionScale();
    },
    setReflectionScale(scale: number): void {
      const next = Math.max(0.2, Math.min(2, Number.isFinite(scale) ? scale : 1));
      if (Math.abs(next - reflectionScale) < 0.001) return;
      reflectionScale = next;
      applyReflectionScale();
    },
    setAnisotropy(value: number): void {
      const aniso = Math.max(1, Math.round(Number.isFinite(value) ? value : 1));
      for (const texture of ownedTextures) {
        if (texture.anisotropy === aniso) continue;
        texture.anisotropy = aniso;
        texture.needsUpdate = true;
      }
    },
    updateWater(timeSeconds: number, wind = 0.2): void {
      const speed = 0.6 + Math.max(0, Math.min(1, wind)) * 1.6;
      waterNormal.offset.set(timeSeconds * 0.011 * speed, timeSeconds * 0.018 * speed);
      // Leichtes Anschwellen der Wellen (kein neuer Draw Call, nur Uniform-Wert).
      const swell = 1 + 0.09 * Math.sin(timeSeconds * 0.85) + Math.max(0, Math.min(1, wind)) * 0.08;
      const wave = 0.72 + Math.max(0, Math.min(1, wind)) * 0.16 + lastCloud * 0.1 + lastPour * 0.14;
      water.normalScale.setScalar(wave * swell);
      foamTexture.offset.set(timeSeconds * 0.012 * speed, Math.sin(timeSeconds * 0.22) * 0.012);
      foamWideTexture.offset.set(-timeSeconds * 0.006 * speed, 0.35 + Math.sin(timeSeconds * 0.16) * 0.02);
    },
    dispose(): void {
      for (const material of owned) material.dispose();
      for (const texture of ownedTextures) texture.dispose();
      for (const geometry of ownedGeometries) geometry.dispose();
      fallbackUnitBox.dispose();
      signalBulb.dispose();
      owned.length = 0;
      ownedTextures.length = 0;
      ownedGeometries.length = 0;
    },
  };
}
