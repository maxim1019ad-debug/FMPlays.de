import * as THREE from 'three';
import { fbm2D } from '../gfx/noise';
import { heightCanvasToNormalCanvas, type TextureLibrary } from '../gfx/ProceduralTextures';
import { DISTRICT_IDS, type DistrictId } from './cityPlan';
import type { RealTextureSet, RealTextureStore } from './realAssets';
import { createDecalTextures, type DecalTextureSet } from './decals';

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
  | 'mondbar';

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
  /** Selbstleuchtende Neonflächen (Vertex-Farben, HDR-artig, ohne Beleuchtung). */
  neon: THREE.MeshBasicMaterial;
  signs: Record<SignKey, THREE.MeshBasicMaterial>;
  signPlane: THREE.PlaneGeometry;
  /** Warm beleuchtete Schaufenster im Erdgeschoss (Emissive über windowGlow). */
  shopWindow: THREE.MeshStandardMaterial;
  /** Straßen-Details (Gullis, Kanaldeckel, Flicken, Risse, Reifenspuren, Leitplanken). */
  streetDetail: THREE.MeshStandardMaterial;
  /** Pfützen mit HDRI-Reflexion (MeshPhysical, glatt); trocknen bei klarem Wetter aus. */
  puddle: THREE.MeshPhysicalMaterial;
  /** Warme Lichtkegel der Straßenlaternen am Boden (Additive, nachts an). */
  lampGlow: THREE.MeshBasicMaterial;
  /** Gischt-/Schaumstreifen an der Wasserlinie (scrollende Textur). */
  foam: THREE.MeshBasicMaterial;
  /** Graffiti (transparent) und Plakate an Fassaden. */
  graffitiMaterials: THREE.MeshStandardMaterial[];
  posterMaterials: THREE.MeshStandardMaterial[];
  /** Straßenschilder (fiktive Namen, nachts leicht sichtbar). */
  streetSignMaterials: Record<string, THREE.MeshBasicMaterial>;
  /** true, wenn mindestens die Kern-PBR-Texturen echt geladen wurden. */
  hasRealTextures: boolean;
  fallbackUnitBox: THREE.BoxGeometry;
  signalBulb: THREE.SphereGeometry;
  signalLampMaterial: THREE.MeshBasicMaterial;
  setWindowGlow(glow: number): void;
  /** Wetter auf Materialien anwenden: Nässe 0..1 (Pfützen/Straße), Bewölkung 0..1, Regen 0..1. */
  setWeather(wetness: number, cloudiness: number, rain: number): void;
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

/** Kachelbare Schaum-/Gischt-Textur (helle Streifen, oben/unten ausblendend). */
function createFoamTexture(): THREE.CanvasTexture {
  const width = 256;
  const height = 64;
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
        const bands = Math.abs(Math.sin(v * Math.PI * 2.6 + Math.sin(u * Math.PI * 6) * 0.45));
        const noise = fbm2D(u * 12, v * 4, 3, 73, 2, 0.55, 12);
        const edge = Math.pow(Math.sin(v * Math.PI), 0.65);
        const a = Math.max(0, Math.min(1, (bands * 0.75 + noise * 0.55 - 0.32) * edge * 0.95));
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
  const size = 256;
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
        Math.sin((u * 4 + v * 2) * Math.PI * 2) * 0.45 +
        Math.sin((u * 3 - v * 5) * Math.PI * 2 + 1.3) * 0.32 +
        Math.sin((u * 7 + v * 3) * Math.PI * 2 + 0.4) * 0.16;
      const ripple = fbm2D(u * 8, v * 8, 3, 41, 2, 0.55, 8);
      const h = Math.max(0, Math.min(1, 0.5 + wave * 0.18 + (ripple - 0.5) * 0.35));
      const i = (y * size + x) * 4;
      const b = Math.round(h * 255);
      image.data[i] = b;
      image.data[i + 1] = b;
      image.data[i + 2] = b;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const normalCanvas = heightCanvasToNormalCanvas(canvas, 3.2);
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

  const asphaltSet: PbrLike = getReal('Asphalt012') ?? textures.asphalt(1);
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
      color: 0x0e5b75,
      roughness: 0.09,
      metalness: 0.0,
      normalMap: waterNormal,
      normalScale: new THREE.Vector2(0.62, 0.62),
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.55,
      reflectivity: 0.6,
    }),
  );

  // Schaum/Gischt an der Wasserlinie: gekachelte Prozedur-Textur, scrollt mit der Zeit.
  const foamTexture = createFoamTexture();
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

  // Lichtkegel der Straßenlaternen: radialer Glow (Additive), Intensität über setWindowGlow.
  const lampGlowTexture = createGlowTexture();
  ownedTextures.push(lampGlowTexture);
  const lampGlow = track(
    new THREE.MeshBasicMaterial({
      map: lampGlowTexture,
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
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
  const neon = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      toneMapped: false,
    }),
  );

  const signs = {} as Record<SignKey, THREE.MeshBasicMaterial>;
  for (const [key, text, color] of SIGN_DEFS) {
    const map = textures.neonSign(text, color);
    signs[key] = track(
      new THREE.MeshBasicMaterial({
        map,
        transparent: true,
        toneMapped: false,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
  }
  const signPlane = new THREE.PlaneGeometry(1, 1);
  ownedGeometries.push(signPlane);

  // ---------------------------------------------------------------- Stadt-Details (Runde 2)
  const decals: DecalTextureSet = createDecalTextures();
  ownedTextures.push(decals.shopWindow);
  for (const tex of decals.graffiti) ownedTextures.push(tex);
  for (const tex of decals.posters) ownedTextures.push(tex);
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

  const graffitiMaterials = decals.graffiti.map((tex) =>
    track(
      new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        roughness: 0.82,
        metalness: 0,
        envMapIntensity: 0.3,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    ),
  );
  const posterMaterials = decals.posters.map((tex) =>
    track(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.78,
        metalness: 0,
        envMapIntensity: 0.35,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    ),
  );
  const streetSignMaterials: Record<string, THREE.MeshBasicMaterial> = {};
  for (const [name, tex] of Object.entries(decals.streetSigns)) {
    streetSignMaterials[name] = track(
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: true, transparent: true }),
    );
  }

  const fallbackUnitBox = new THREE.BoxGeometry(1, 1, 1);
  fallbackUnitBox.translate(0, 0.5, 0);

  const signalBulb = new THREE.SphereGeometry(0.15, 8, 6);
  const signalLampMaterial = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    }),
  );

  const hasRealTextures = Boolean(getReal('Asphalt012') && getReal('Facade021A'));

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
    neon,
    signs,
    signPlane,
    shopWindow,
    streetDetail,
    puddle,
    lampGlow,
    foam,
    graffitiMaterials,
    posterMaterials,
    streetSignMaterials,
    hasRealTextures,
    fallbackUnitBox,
    signalBulb,
    signalLampMaterial,
    setWindowGlow(glow: number): void {
      const value = Math.max(0, Math.min(1.2, glow));
      for (const material of emissiveFacades) material.emissiveIntensity = value * 2.35;
      windowLit.emissiveIntensity = value * 2.7;
      shopWindow.emissiveIntensity = 0.12 + value * 2.05;
      // Nachts wird das Schaufenster warm, am Tag bleibt nur ein leises Restlicht.
      shopWindow.color.setRGB(0.9 - value * 0.45, 0.82 - value * 0.42, 0.72 - value * 0.38);
      // Neonflächen und Leuchtschilder werden nachts kräftiger (HDR > 1 für Bloom).
      const neonBoost = 0.7 + value * 0.75;
      neon.color.setScalar(neonBoost);
      for (const key of Object.keys(signs) as SignKey[]) {
        signs[key].color.setScalar(0.72 + value * 0.62);
      }
      // Straßenlaternen: Lichtkegel am Boden nur nachts/Dämmerung sichtbar.
      lampGlow.opacity = Math.max(0, value - 0.12) * 0.9;
      lampGlow.visible = lampGlow.opacity > 0.01;
    },
    setWeather(wetness: number, cloudiness: number, rain: number): void {
      const wet = Math.max(0, Math.min(1, wetness));
      const cloud = Math.max(0, Math.min(1, cloudiness));
      const pour = Math.max(0, Math.min(1, rain));
      // Pfützen: klar nur dezente Reste, im Regen spiegelnd und sichtbar.
      puddle.opacity = 0.07 + wet * 0.8;
      puddle.roughness = 0.14 - wet * 0.115;
      puddle.clearcoatRoughness = 0.1 - wet * 0.08;
      puddle.envMapIntensity = 0.5 + wet * 2.05;
      // Wasser: bei Regen glatter/reflektierender, bei Bewölkung dunkler und unruhiger.
      water.roughness = 0.09 - pour * 0.035;
      water.envMapIntensity = 1.55 + pour * 0.4 - cloud * 0.3;
      water.normalScale.setScalar(0.62 + cloud * 0.1 + pour * 0.14);
      water.color.setRGB(0.055 * (1 - cloud * 0.28), 0.357 * (1 - cloud * 0.22), 0.459 * (1 - cloud * 0.18));
      foam.opacity = 0.42 + cloud * 0.12 + pour * 0.22;
    },
    updateWater(timeSeconds: number, wind = 0.2): void {
      const speed = 0.6 + Math.max(0, Math.min(1, wind)) * 1.6;
      waterNormal.offset.set(timeSeconds * 0.011 * speed, timeSeconds * 0.018 * speed);
      foamTexture.offset.set(timeSeconds * 0.012 * speed, Math.sin(timeSeconds * 0.22) * 0.012);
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
