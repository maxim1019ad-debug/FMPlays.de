import * as THREE from 'three';
import { KERB_HEIGHT, KERB_WIDTH, ROAD_HALF_WIDTH, WORLD_RADIUS } from '../shared/constants.ts';
import { MOODS, tiledTexture, type VollgasAssets } from './assets.ts';
import {
  ALL_ROADS,
  DEALER,
  DISTRICT_ROADS,
  MANHOLES,
  PLAZA,
  SIDE_ROADS,
  TRACK_CONTROL_POINTS,
  TRACK_PATH,
  WORKSHOP,
  inPlaza,
  nearestOnTrack,
  nearSideRoad,
  pointAtDistance,
  sideRoadLateral,
  type AnyRoad,
} from '../sim/track.ts';
import {
  ALTSTADT_FOUNTAIN,
  ALTSTADT_GATE,
  ALTSTADT_SQUARE,
  CONTAINER_SIZE,
  DISTRICT_SEGMENTS,
  HAFEN_CONTAINERS,
  HAFEN_QUAY,
  HAFEN_WATER,
  inDistrict,
  inDistrictReserved,
} from '../sim/districts.ts';
import { bergBlocked, inBergReserved } from '../sim/berg.ts';
import { STUNTPARK_CONTAINER, inStuntReserved } from '../sim/stuntpark.ts';
import { createBergVisual } from './bergVisual.ts';
import { createStuntParkVisual } from './stuntparkVisual.ts';
import type { MoodId } from '../sim/vehicles.ts';
import {
  Builder,
  WallBuilder,
  createConeTexture,
  createContactShadowTexture,
  createDistrictSignTexture,
  createFoliageTexture,
  createPoolTexture,
  createPuddleAlpha,
  createSignAtlas,
  createWallMaterial,
  makeInstanced,
  mulberry32,
  rgb,
  ribbonRange,
  roofGeometry,
  yawQuat,
  type InstancedItem,
  type V3,
  type WallMeta,
} from './worldKit.ts';

export interface Collider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface VollgasWorld {
  group: THREE.Group;
  colliders: Collider[];
  isBlocked(x: number, z: number): boolean;
  applyMood(mood: MoodId, hdri: THREE.Texture, env: THREE.Texture): void;
  /** Kurzer Blitz: hellt Himmel und Licht für einen Moment auf (0..1). */
  setFlash(amount: number): void;
  update(dt: number, playerX: number, playerZ: number): void;
  dispose(): void;
}

type WallKind = 'plaster' | 'brick' | 'concrete';
type BuildingKind = 'tower' | 'block' | 'house' | 'town';

interface BuildingDef {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rot: number;
  kind: BuildingKind;
  wall: WallKind;
  tint: V3;
  seed: number;
  /** Zusatz für die neuen Viertel (v1.0). */
  district?: 'hafen' | 'altstadt';
  fachwerk?: boolean;
}

interface FaceBasis {
  cx: number;
  cz: number;
  nx: number;
  nz: number;
  rx: number;
  rz: number;
  halfW: number;
}

interface ShopUnit {
  u: number;
  width: number;
  word: number;
  awning: boolean;
  colors: V3;
}

interface ShopPlan {
  face: number;
  units: ShopUnit[];
}

interface StreetTarget {
  x: number;
  z: number;
  dist: number;
  shrink: number;
}

/** Park und Parkplätze sind fest reservierte Flächen in der Stadt. */
const PARK = { x: 132, z: 86, radius: 23 };
const PARKING_LOTS = [
  { x: 100, z: 130, w: 32, d: 16 },
  { x: -17, z: -14, w: 26, d: 15 },
];
const ALLEE = SIDE_ROADS[0]!;

/** Liegt der Punkt im reservierten Bereich des Autohändlers (Gebäude plus Hof)? */
function inDealerArea(x: number, z: number, margin = 0): boolean {
  const minX = DEALER.courtX - DEALER.courtW / 2 - 2 - margin;
  const maxX = DEALER.courtX + DEALER.courtW / 2 + 2 + margin;
  const minZ = DEALER.courtZ - DEALER.courtD / 2 - 1 - margin;
  const maxZ = DEALER.z + DEALER.d / 2 + 2 + margin;
  return x > minX && x < maxX && z > minZ && z < maxZ;
}

/** v1.25: reservierter Bereich der Werkstatt (Gebäude plus Hof) westlich vom Autohaus. */
function inWorkshopArea(x: number, z: number, margin = 0): boolean {
  const minX = WORKSHOP.courtX - WORKSHOP.courtW / 2 - 2 - margin;
  const maxX = WORKSHOP.courtX + WORKSHOP.courtW / 2 + 2 + margin;
  const minZ = WORKSHOP.courtZ - WORKSHOP.courtD / 2 - 1 - margin;
  const maxZ = WORKSHOP.z + WORKSHOP.d / 2 + 2 + margin;
  return x > minX && x < maxX && z > minZ && z < maxZ;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function insideLoop(x: number, z: number): boolean {
  let inside = false;
  const poly = TRACK_CONTROL_POINTS;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const xi = poly[i]![0];
    const zi = poly[i]![1];
    const xj = poly[j]![0];
    const zj = poly[j]![1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Fläche eines Gebäudes: Mitte, Außennormale, Rechtsrichtung (für Windung) und halbe Breite. */
function getFace(x: number, z: number, w: number, d: number, rot: number, face: number): FaceBasis {
  let lnx = 0;
  let lnz = 0;
  let off = 0;
  let halfW = 0;
  if (face === 0) {
    lnx = 0; lnz = 1; off = d / 2; halfW = w / 2;
  } else if (face === 1) {
    lnx = 0; lnz = -1; off = d / 2; halfW = w / 2;
  } else if (face === 2) {
    lnx = 1; lnz = 0; off = w / 2; halfW = d / 2;
  } else {
    lnx = -1; lnz = 0; off = w / 2; halfW = d / 2;
  }
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const nx = lnx * c + lnz * s;
  const nz = -lnx * s + lnz * c;
  // Rechtsrichtung so, dass a -> b -> c von außen gegen den Uhrzeigersinn läuft.
  const rx = nz;
  const rz = -nx;
  return { cx: x + nx * off, cz: z + nz * off, nx, nz, rx, rz, halfW };
}

function rotatePoint(x: number, z: number, lx: number, lz: number, rot: number): [number, number] {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
}

/** Baut Strecke, Stadt, Läden, Park, Laternen, Bäume, Hügel und Himmel-Anbindung. */
export function buildWorld(scene: THREE.Scene, assets: VollgasAssets, options: { shadowMapSize?: number } = {}): VollgasWorld {
  const group = new THREE.Group();
  group.name = 'vollgas-world';
  scene.add(group);

  const disposables: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const rng = mulberry32(20261231);
  const colliders: Collider[] = [];

  scene.fog = new THREE.Fog(MOODS.evening.fogColor, MOODS.evening.fogNear, MOODS.evening.fogFar);

  // ---------- Materialien ----------
  const pbr = assets.pbr;
  const asphaltMat = keep(
    new THREE.MeshPhysicalMaterial({
      map: pbr.asphalt.map,
      normalMap: pbr.asphalt.normalMap,
      roughnessMap: pbr.asphalt.roughnessMap,
      aoMap: pbr.asphalt.aoMap,
      aoMapIntensity: 0.85,
      normalScale: new THREE.Vector2(1.15, 1.15),
      color: 0x8d9297,
      roughness: 0.52,
      metalness: 0.0,
      clearcoat: 0.82,
      clearcoatRoughness: 0.13,
      envMapIntensity: 1.4,
    }),
  );
  const concreteMat = keep(
    new THREE.MeshStandardMaterial({
      map: pbr.concrete.map,
      normalMap: pbr.concrete.normalMap,
      roughnessMap: pbr.concrete.roughnessMap,
      aoMap: pbr.concrete.aoMap,
      aoMapIntensity: 0.8,
      roughness: 0.94,
      metalness: 0.0,
      color: 0xafaba2,
      envMapIntensity: 0.25,
    }),
  );
  const curbMat = keep(concreteMat.clone());
  curbMat.side = THREE.DoubleSide;
  curbMat.color.set(0x9d988e);
  const sandMat = keep(
    new THREE.MeshStandardMaterial({
      map: pbr.sand.map,
      normalMap: pbr.sand.normalMap,
      roughnessMap: pbr.sand.roughnessMap,
      aoMap: pbr.sand.aoMap,
      aoMapIntensity: 0.7,
      roughness: 0.95,
      metalness: 0.0,
      color: 0xdccdb0,
      envMapIntensity: 0.35,
    }),
  );
  const paintMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0xd6d3c8,
      roughness: 0.6,
      metalness: 0.0,
      envMapIntensity: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const groundTex = keep(tiledTexture(pbr.grass.map, 260, 260));
  const groundNor = keep(tiledTexture(pbr.grass.normalMap!, 260, 260));
  const groundRough = keep(tiledTexture(pbr.grass.roughnessMap!, 260, 260));
  const groundMat = keep(
    new THREE.MeshStandardMaterial({
      map: groundTex,
      normalMap: groundNor,
      roughnessMap: groundRough,
      roughness: 0.96,
      metalness: 0,
      color: 0x8e9c79,
      envMapIntensity: 0.22,
    }),
  );
  const puddleAlpha = keep(createPuddleAlpha());
  const puddleMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x05070a,
      roughness: 0.03,
      metalness: 0.0,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.7,
      transparent: true,
      opacity: 0.58,
      alphaMap: puddleAlpha,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const plazaTex = keep(tiledTexture(pbr.concrete.map, 15, 15));
  const plazaNor = keep(tiledTexture(pbr.concrete.normalMap!, 15, 15));
  const plazaMat = keep(
    new THREE.MeshStandardMaterial({
      map: plazaTex,
      normalMap: plazaNor,
      color: 0x9d998f,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.3,
    }),
  );
  const ringMat = keep(new THREE.MeshStandardMaterial({ color: 0x7d796f, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.3 }));
  const stoneMat = keep(new THREE.MeshStandardMaterial({ color: 0x8c877d, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.3 }));
  // Altstadt-Brunnen: mattes, dunkleres Gestein, das im Scheinwerferlicht nicht ausblendet.
  const altFountainStoneMat = keep(new THREE.MeshStandardMaterial({ color: 0x6f675b, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.12 }));
  const waterMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x122c38,
      roughness: 0.04,
      metalness: 0.25,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.6,
    }),
  );

  // ---------- Materialien der neuen Viertel (Hafen, Altstadt) ----------
  // Kopfsteinpflaster: echte Poly-Haven-CC0-Texturen (cobblestone_floor_08), UVs in Metern/2,2.
  const cobbleMat = keep(
    new THREE.MeshStandardMaterial({
      map: pbr.cobble.map,
      normalMap: pbr.cobble.normalMap,
      roughnessMap: pbr.cobble.roughnessMap,
      aoMap: pbr.cobble.aoMap,
      aoMapIntensity: 0.8,
      normalScale: new THREE.Vector2(1.15, 1.15),
      color: 0xb3a89b,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.28,
    }),
  );
  const altSquareTex = keep(tiledTexture(pbr.cobble.map, 10, 10));
  const altSquareNor = keep(tiledTexture(pbr.cobble.normalMap!, 10, 10));
  const altSquareRough = keep(tiledTexture(pbr.cobble.roughnessMap!, 10, 10));
  const altSquareMat = keep(
    new THREE.MeshStandardMaterial({
      map: altSquareTex,
      normalMap: altSquareNor,
      roughnessMap: altSquareRough,
      color: 0xb8aa99,
      roughness: 0.84,
      metalness: 0.0,
      envMapIntensity: 0.3,
    }),
  );
  // Hafenwasser: bewegte Wellen im Shader, Spiegelungen aus der Umgebungskarte, im Regen dunkler und glatter.
  const harborWaterUniforms = { uTime: { value: 0 }, uRain: { value: 0 } };
  const harborWaterMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x15495c,
      roughness: 0.3,
      metalness: 0.0,
      clearcoat: 0.3,
      clearcoatRoughness: 0.35,
      envMapIntensity: 0.55,
    }),
  );
  harborWaterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = harborWaterUniforms.uTime;
    shader.uniforms.uRain = harborWaterUniforms.uRain;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        varying vec3 vWaterPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.y += sin(position.x * 0.32 + uTime * 1.15) * 0.075 + sin(position.z * 0.41 - uTime * 0.85) * 0.06;
        vWaterPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uRain;
        varying vec3 vWaterPos;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float wvSlope = sin(vWaterPos.x * 0.9 + uTime * 1.4) * 0.22 + sin(vWaterPos.z * 1.15 - uTime * 1.05) * 0.18 + sin((vWaterPos.x + vWaterPos.z) * 1.9 + uTime * 2.2) * 0.08;
        diffuseColor.rgb *= mix(0.8, 1.05, smoothstep(-0.4, 0.4, wvSlope));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.19, 0.25), uRain * 0.4);`,
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        float wvDx = cos(vWaterPos.x * 0.9 + uTime * 1.4) * 0.095 + cos((vWaterPos.x + vWaterPos.z) * 1.9 + uTime * 2.2) * 0.055;
        float wvDz = cos(vWaterPos.z * 1.15 - uTime * 1.05) * 0.095 - cos((vWaterPos.x + vWaterPos.z) * 1.9 + uTime * 2.2) * 0.055;
        vec3 wvN = normalize(vec3(wvDx, 1.0, wvDz));
        normal = normalize(normal + (viewMatrix * vec4(wvN - vec3(0.0, 1.0, 0.0), 0.0)).xyz);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.22, uRain * 0.7);`,
      );
  };
  harborWaterMat.customProgramCacheKey = () => 'vollgas-harbor-water-v1';

  const containerMat = keep(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.26, envMapIntensity: 0.5 }),
  );
  const timberMat = keep(new THREE.MeshStandardMaterial({ color: 0x4b3323, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.25 }));
  // Altstadt-Details (Fensterrahmen, Sohlbänke, Läden, Türen, Stühle) und Stoffe (Markisen, Wäsche, Blumen).
  const altDetailMat = keep(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.18 }),
  );
  const nightUniform = { value: MOODS.evening.nightAmount };
  // Altstadt-Glas (v1.3): dunkles, lesbares Glas mit Clearcoat-Reflexion (Himmel, Laternen) und Fresnel-Schein.
  const altGlassMat = keep(
    new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.18,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 2.6,
    }),
  );
  altGlassMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float vgFres = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
      totalEmissiveRadiance += diffuseColor.rgb * 0.55 + vec3(0.11, 0.15, 0.23) * vgFres * 0.95;`,
    );
  };
  altGlassMat.customProgramCacheKey = () => 'vollgas-altglas-v2';
  // Einfaches Fenster für weite Fassaden (LOD): Rahmen, Kreuz, Glas und Sohlbank im Shader, nur 2 Dreiecke.
  const altFarMat = keep(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.0, envMapIntensity: 1.0 }),
  );
  altFarMat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = nightUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vFarUv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvFarUv = uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uNight;\nvarying vec2 vFarUv;`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 fu = vFarUv;
        vec3 vgFarBase = diffuseColor.rgb;
        float vgFarLit = smoothstep(0.26, 0.36, vgFarBase.r);
        float vgFarNight = step(0.5, uNight);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.22, 0.28, 0.36), vgFarLit * (1.0 - vgFarNight));
        float vgFarFrame = max(max(step(fu.x, 0.085), step(0.915, fu.x)), max(step(fu.y, 0.93), step(0.075, fu.y)));
        vgFarFrame = max(vgFarFrame, max(step(abs(fu.x - 0.5), 0.032), step(abs(fu.y - 0.46), 0.03)));
        float vgFarSill = step(fu.y, 0.055);
        vec3 vgFarGlass = diffuseColor.rgb;
        diffuseColor.rgb = mix(vgFarGlass, vec3(0.026, 0.022, 0.018), vgFarFrame);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.28, 0.24), vgFarSill);
        vgFarFrame = max(vgFarFrame, vgFarSill);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.9, vgFarFrame);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vgFarBase * vgFarLit * vgFarNight * (1.0 - vgFarFrame) * 1.05;`,
      );
  };
  altFarMat.customProgramCacheKey = () => 'vollgas-altfar-v2';
  const altClothMat = keep(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.2 }),
  );
  const boatMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.12, envMapIntensity: 0.5 }));
  const contactTex = keep(createContactShadowTexture());
  const contactMat = keep(
    new THREE.MeshBasicMaterial({
      color: 0x05070a,
      alphaMap: contactTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  // Brunnenwasser der Altstadt: dunkles, leicht raues Wasser ohne grelle Spiegelung im Abendlicht.
  const altFountainMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x10262d,
      roughness: 0.65,
      metalness: 0.0,
      envMapIntensity: 0.2,
    }),
  );
  const districtSignTex = keep(createDistrictSignTexture());
  const districtSignMat = keep(
    new THREE.MeshStandardMaterial({
      map: districtSignTex,
      roughness: 0.68,
      metalness: 0.0,
      envMapIntensity: 0.3,
      side: THREE.DoubleSide,
    }),
  );

  // Laternen
  const poolTex = keep(createPoolTexture());
  const lampHeadMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x2b2b2e,
      roughness: 0.5,
      metalness: 0.4,
      emissive: 0xffd39a,
      emissiveIntensity: 0,
    }),
  );
  const lampMetalMat = keep(new THREE.MeshStandardMaterial({ color: 0x33383e, roughness: 0.5, metalness: 0.65, envMapIntensity: 0.8 }));
  const poolMat = keep(
    new THREE.MeshBasicMaterial({
      map: poolTex,
      color: 0xffb066,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
    }),
  );
  const coneTex = keep(createConeTexture());
  // Weicher Fake-Lichtkegel: an den Rändern (Silhouette) ausblenden, damit keine harten Kanten entstehen.
  const coneMat = keep(
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xffc47a) },
        uOpacity: { value: 0 },
        uMap: { value: coneTex },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform sampler2D uMap;
        varying vec2 vUv;
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          float g = texture2D(uMap, vUv).a;
          float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.7);
          float a = g * edge * uOpacity;
          gl_FragColor = vec4(uColor * a, 1.0);
        }
      `,
    }),
  );

  // Gebäude
  const wallMaterials: Record<WallKind, THREE.MeshStandardMaterial> = {
    plaster: keep(createWallMaterial(pbr.plaster, nightUniform, pbr.damage)),
    brick: keep(createWallMaterial(pbr.brick, nightUniform, pbr.damage)),
    concrete: keep(createWallMaterial(pbr.concrete, nightUniform, pbr.damage)),
  };
  for (const key of Object.keys(wallMaterials) as WallKind[]) {
    const mat = wallMaterials[key];
    for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.aoMap]) if (tex) keep(tex);
  }
  // Dachziegel: echte CC0-Ziegelpalette (Poly Haven roof_tiles_14), Reihen kommen aus der Textur.
  const tileRoofMat = keep(
    new THREE.MeshStandardMaterial({
      map: pbr.roof.map,
      normalMap: pbr.roof.normalMap,
      roughnessMap: pbr.roof.roughnessMap,
      aoMap: pbr.roof.aoMap,
      aoMapIntensity: 0.42,
      normalScale: new THREE.Vector2(1.15, 1.15),
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
      vertexColors: true,
      envMapIntensity: 0.45,
      // Leichte Ambient-Anhebung, damit Ziegel auch im Schatten nicht schwarz werden.
      emissive: 0x9a8a7e,
      emissiveMap: pbr.roof.map,
      emissiveIntensity: 0.3,
    }),
  );
  tileRoofMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vRoofUv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRoofUv = uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vRoofUv;`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Leichte Farbvariation je Ziegelreihe, damit die Reihen auch im Schatten lesbar bleiben.
        float vgRidgeRow = floor(vRoofUv.y * 7.0);
        float vgRidgeVar = fract(sin(vgRidgeRow * 12.9898 + 4.1) * 43758.5453);
        diffuseColor.rgb *= 0.84 + 0.28 * vgRidgeVar;`,
      );
  };
  tileRoofMat.customProgramCacheKey = () => 'vollgas-roof-v2';
  const flatRoofMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.05,
      vertexColors: true,
      envMapIntensity: 0.3,
    }),
  );
  const trimMat = keep(new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.5, metalness: 0.4, envMapIntensity: 0.6 }));
  const shopGlassMat = keep(
    new THREE.MeshStandardMaterial({ color: 0x0a1017, roughness: 0.07, metalness: 0.55, envMapIntensity: 1.6 }),
  );
  const shopLitMat = keep(new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }));
  const awningMat = keep(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.25 }),
  );
  const signTex = keep(createSignAtlas());
  const signMat = keep(
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 0,
      roughness: 0.55,
      metalness: 0.0,
      envMapIntensity: 0.35,
    }),
  );
  const benchMat = keep(new THREE.MeshStandardMaterial({ color: 0x6a4a2f, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.3 }));
  const trunkMat = keep(new THREE.MeshStandardMaterial({ color: 0x4a3829, roughness: 0.95, metalness: 0.0, envMapIntensity: 0.2 }));
  const foliageTex = keep(createFoliageTexture());
  const foliageMat = keep(
    new THREE.MeshStandardMaterial({
      map: foliageTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 1.0,
      metalness: 0.0,
      vertexColors: true,
      envMapIntensity: 0.15,
    }),
  );
  // v1.15: echte 3D-Baumkronen mit drei Detailstufen statt Pappaufsteller-Kreuzen.
  const canopyMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.15 }));
  const guardrailMat = keep(
    new THREE.MeshStandardMaterial({ color: 0xaeb3b8, roughness: 0.42, metalness: 0.75, envMapIntensity: 1.0, side: THREE.DoubleSide }),
  );
  const hillGrassMat = keep(
    new THREE.MeshStandardMaterial({
      map: tiledTexture(pbr.grass.map, 7, 4),
      vertexColors: true,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.2,
    }),
  );
  const hillSandMat = keep(
    new THREE.MeshStandardMaterial({
      map: tiledTexture(pbr.sand.map, 7, 4),
      vertexColors: true,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.2,
    }),
  );

  // ---------- Himmel, Licht, Grund ----------
  const sun = new THREE.DirectionalLight(MOODS.evening.sunColor, MOODS.evening.sunIntensity);
  sun.name = 'sun';
  const shadowSize = options.shadowMapSize ?? 1024;
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  const shadowCam = sun.shadow.camera;
  // Kleinere Schattenreichweite (v1.6): weniger Schattenzeichner, spuerbar weniger Dreiecke pro Bild.
  shadowCam.left = -28;
  shadowCam.right = 28;
  shadowCam.top = 28;
  shadowCam.bottom = -28;
  shadowCam.near = 36;
  shadowCam.far = 175;
  shadowCam.updateProjectionMatrix();
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.045;
  group.add(sun);
  group.add(sun.target);

  const hemi = new THREE.HemisphereLight(MOODS.evening.hemiSky, MOODS.evening.hemiGround, MOODS.evening.hemiIntensity);
  group.add(hemi);

  // Sterne für die Nacht: ein Punktfeld auf einer großen Kugelschale, nur bei Nacht sichtbar.
  const starCount = 520;
  const starGeo = keep(new THREE.BufferGeometry());
  {
    const starPos = new Float32Array(starCount * 3);
    let seed = 987654321;
    const srnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < starCount; i += 1) {
      const az = srnd() * Math.PI * 2;
      const elev = Math.asin(0.08 + srnd() * 0.92);
      const r = 980;
      starPos[i * 3] = Math.cos(az) * Math.cos(elev) * r;
      starPos[i * 3 + 1] = Math.sin(elev) * r;
      starPos[i * 3 + 2] = Math.sin(az) * Math.cos(elev) * r;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  }
  const starMat = keep(
    new THREE.PointsMaterial({
      color: 0xe8eeff,
      size: 2.1,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.9,
      fog: false,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const starField = new THREE.Points(starGeo, starMat);
  starField.name = 'stars';
  starField.visible = false;
  starField.frustumCulled = false;
  group.add(starField);

  const groundGeo = keep(new THREE.PlaneGeometry(2400, 2400, 1, 1));
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  ground.name = 'ground';
  group.add(ground);

  // ---------- Builder (alles Wiederholte wird zu wenigen Meshes verschmolzen) ----------
  const bAsphalt = new Builder();
  const bConcrete = new Builder();
  const bCurb = new Builder();
  const bSand = new Builder();
  const bLampMetal = new Builder();
  const bLampHeads = new Builder();
  const bLampPools = new Builder();
  const bLampCones = new Builder();
  const bFountain = new Builder();
  const bAltFountain = new Builder();
  const wallB: Record<WallKind, WallBuilder> = { plaster: new WallBuilder(), brick: new WallBuilder(), concrete: new WallBuilder() };
  const bPitchedRoofs = new Builder();
  const bFlatRoofs = new Builder();
  const bShopGlass = new Builder();
  const bShopLit = new Builder();
  const bShopTrim = new Builder();
  const bAwnings = new Builder();
  const bSigns = new Builder();
  const bTrunks = new Builder();
  const bFoliage = new Builder();
  const bBenches = new Builder();
  const bGuardrail = new Builder();
  const bHillsGrass = new Builder();
  const bHillSand = new Builder();
  const bCobble = new Builder();
  const bAltDetail = new Builder();
  const bAltCloth = new Builder();
  const bAltGlass = new Builder();
  const bAltFar = new Builder();
  // LOD-Zellen der Altstadt (2 Spalten x 3 Reihen): nur nahe Zellen tragen detaillierte Fenster.
  const ALT_CELL_X0 = -386;
  const ALT_CELL_X1 = -252;
  const ALT_CELL_Z0 = -66;
  const ALT_CELL_Z1 = 86;
  const altCells = Array.from({ length: 6 }, (_, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    return {
      cx: ALT_CELL_X0 + ((col + 0.5) * (ALT_CELL_X1 - ALT_CELL_X0)) / 2,
      cz: ALT_CELL_Z0 + ((row + 0.5) * (ALT_CELL_Z1 - ALT_CELL_Z0)) / 3,
      detail: new Builder(),
      glass: new Builder(),
    };
  });
  const altCellIndex = (x: number, z: number): number => {
    const col = x < (ALT_CELL_X0 + ALT_CELL_X1) / 2 ? 0 : 1;
    const row = Math.min(2, Math.max(0, Math.floor(((z - ALT_CELL_Z0) / (ALT_CELL_Z1 - ALT_CELL_Z0)) * 3)));
    return row * 2 + col;
  };
  let altWinDetail: Builder = bAltDetail;
  let altWinGlass: Builder = bAltGlass;
  const bTimber = new Builder();
  const bBoats = new Builder();
  const bContact = new Builder();
  const bDistrictSigns = new Builder();
  const timberUnitGeo = keep(new THREE.BoxGeometry(1, 1, 1));

  const paintGeo = keep(new THREE.BoxGeometry(1, 1, 1));
  const paintItems: InstancedItem[] = [];
  const addPaint = (x: number, z: number, yaw: number, lengthAlong: number, widthAcross: number) => {
    paintItems.push({
      matrix: new THREE.Matrix4().compose(
        new THREE.Vector3(x, 0.022, z),
        yawQuat(yaw),
        new THREE.Vector3(widthAcross, 0.016, lengthAlong),
      ),
    });
  };

  // ---------- Kreuzungen: Lücken in Gehwegen und Bordsteinen ----------
  const junctions = ALL_ROADS.map((road) => ({ s: road.s, half: road.halfWidth + 0.5 })).sort((a, b) => a.s - b.s);
  const inJunction = (s: number, pad = 0): boolean => junctions.some((j) => Math.abs(s - j.s) < j.half + pad);
  const sidewalkSegments: Array<[number, number]> = [];
  {
    let from = 0;
    for (const j of junctions) {
      sidewalkSegments.push([from, j.s - j.half]);
      from = j.s + j.half;
    }
    sidewalkSegments.push([from, TRACK_PATH.length]);
  }

  // Hauptstraße
  const roadGeo = keep(ribbonRange(TRACK_PATH, 0, TRACK_PATH.length, -ROAD_HALF_WIDTH, ROAD_HALF_WIDTH, 0, 0, 7, (ROAD_HALF_WIDTH * 2) / 7));
  const road = new THREE.Mesh(roadGeo, asphaltMat);
  road.receiveShadow = true;
  road.name = 'road';
  group.add(road);

  for (const [sA, sB] of sidewalkSegments) {
    if (sB - sA < 0.5) continue;
    const inner = ROAD_HALF_WIDTH;
    const outer = ROAD_HALF_WIDTH + KERB_WIDTH;
    const partsConcrete: THREE.BufferGeometry[] = [
      ribbonRange(TRACK_PATH, sA, sB, inner, outer, KERB_HEIGHT, KERB_HEIGHT, 2.6, KERB_WIDTH / 2.6),
      ribbonRange(TRACK_PATH, sA, sB, -outer, -inner, KERB_HEIGHT, KERB_HEIGHT, 2.6, KERB_WIDTH / 2.6),
    ];
    const partsCurb: THREE.BufferGeometry[] = [
      ribbonRange(TRACK_PATH, sA, sB, inner, inner, 0, KERB_HEIGHT, 2.6, 0.5),
      ribbonRange(TRACK_PATH, sA, sB, -inner, -inner, 0, KERB_HEIGHT, 2.6, 0.5),
      ribbonRange(TRACK_PATH, sA, sB, outer, outer, 0, KERB_HEIGHT, 2.6, 0.5),
      ribbonRange(TRACK_PATH, sA, sB, -outer, -outer, 0, KERB_HEIGHT, 2.6, 0.5),
    ];
    for (const g of partsConcrete) {
      bConcrete.addGeometry(g, new THREE.Matrix4());
      g.dispose();
    }
    for (const g of partsCurb) {
      bCurb.addGeometry(g, new THREE.Matrix4());
      g.dispose();
    }
  }

  // Sandstreifen außen (linke Seite der Runde).
  {
    const sandGeo = ribbonRange(TRACK_PATH, 0, TRACK_PATH.length, -(ROAD_HALF_WIDTH + KERB_WIDTH + 8.4), -(ROAD_HALF_WIDTH + KERB_WIDTH + 0.95), 0.006, 0.006, 5, 1.5);
    bSand.addGeometry(sandGeo, new THREE.Matrix4());
    sandGeo.dispose();
  }

  // ---------- Markierungen (eine InstancedMesh für alles) ----------
  // Kantenlinien und Mittellinie der Runde (an Kreuzungen ausgespart).
  for (const side of [-1, 1]) {
    const lat = side * (ROAD_HALF_WIDTH - 0.55);
    for (let s = 1.6; s < TRACK_PATH.length; s += 3.1) {
      if (inJunction(s, 0.4)) continue;
      const p = pointAtDistance(s);
      const yaw = Math.atan2(p.tx, p.tz);
      addPaint(p.x + p.nx * lat, p.z + p.nz * lat, yaw, 3.25, 0.13);
    }
  }
  for (let s = 4.5; s < TRACK_PATH.length; s += 9) {
    if (inJunction(s, 0.4)) continue;
    const p = pointAtDistance(s);
    addPaint(p.x, p.z, Math.atan2(p.tx, p.tz), 3.1, 0.15);
  }

  // Zebrastreifen über die Hauptstraße links und rechts jeder Kreuzung.
  for (const j of junctions) {
    for (const dir of [-1, 1]) {
      const s = j.s + dir * (j.half + 3.4);
      if (s < 2 || s > TRACK_PATH.length - 2) continue;
      const p = pointAtDistance(s);
      const yaw = Math.atan2(p.tx, p.tz);
      for (let lat = -7.3; lat <= 7.31; lat += 1.05) {
        addPaint(p.x + p.nx * lat, p.z + p.nz * lat, yaw, 2.7, 0.55);
      }
    }
  }

  // ---------- Nebenstraßen: Asphalt, Gehwege, Kanten, Markierungen ----------
  const sidePoint = (road: AnyRoad, along: number, lateral: number): [number, number] => [
    road.x + road.dx * along + -road.dz * lateral,
    road.z + road.dz * along + road.dx * lateral,
  ];
  for (const road of ALL_ROADS) {
    const yaw = Math.atan2(road.dx, road.dz);
    const hw = road.halfWidth;
    const sw = road.sidewalk;
    const a0 = ROAD_HALF_WIDTH - 0.6;
    const a1 = road.length;
    // Asphalt
    {
      const p0 = sidePoint(road, a0, -hw);
      const p1 = sidePoint(road, a0, hw);
      const p2 = sidePoint(road, a1, hw);
      const p3 = sidePoint(road, a1, -hw);
      bAsphalt.groundQuad(p0, p1, p2, p3, 0.008, [[0, a0 / 7], [2 * hw / 7, a0 / 7], [2 * hw / 7, a1 / 7], [0, a1 / 7]]);
    }
    // Gehwege + Bordsteine
    const swStart = ROAD_HALF_WIDTH + KERB_WIDTH;
    for (const side of [-1, 1]) {
      const la = side > 0 ? hw : -(hw + sw);
      const lb = side > 0 ? hw + sw : -hw;
      const q0 = sidePoint(road, swStart, la);
      const q1 = sidePoint(road, swStart, lb);
      const q2 = sidePoint(road, a1, lb);
      const q3 = sidePoint(road, a1, la);
      bConcrete.groundQuad(q0, q1, q2, q3, KERB_HEIGHT, [[0, 0], [sw / 2.6, 0], [sw / 2.6, (a1 - swStart) / 2.6], [0, (a1 - swStart) / 2.6]]);
      // Bordsteinkanten (senkrechte Bänder)
      const rail = (lat: number) => {
        const r0 = sidePoint(road, swStart, lat);
        const r1 = sidePoint(road, a1, lat);
        bCurb.quad([r0[0], 0, r0[1]], [r1[0], 0, r1[1]], [r1[0], KERB_HEIGHT, r1[1]], [r0[0], KERB_HEIGHT, r0[1]], [[0, 0], [1, 0], [1, 0.3], [0, 0.3]]);
      };
      rail(side * hw);
      rail(side * (hw + sw));
    }
    // Markierungen: Kantenlinien, Mittellinie, Zebrastreifen, Haltelinie
    for (const side of [-1, 1]) {
      const lat = side * (hw - 0.35);
      for (let along = swStart + 1; along < a1 - 1; along += 3.2) {
        const [x, z] = sidePoint(road, along, lat);
        addPaint(x, z, yaw, 3.2, 0.12);
      }
    }
    for (let along = swStart + 5; along < a1 - 3; along += 7.5) {
      const [x, z] = sidePoint(road, along, 0);
      addPaint(x, z, yaw, 2.6, 0.14);
    }
    const zebraAlong = swStart + 4.2;
    for (let lat = -(hw - 0.75); lat <= hw - 0.75; lat += 1.0) {
      const [x, z] = sidePoint(road, zebraAlong, lat);
      addPaint(x, z, yaw, 2.6, 0.52);
    }
    {
      const [sx, sz] = sidePoint(road, zebraAlong + 2.0, 0);
      addPaint(sx, sz, yaw, 0.3, hw - 0.5);
    }
  }

  // Parkplätze: Asphaltflächen und Parklinien.
  for (const lot of PARKING_LOTS) {
    const x0 = lot.x - lot.w / 2;
    const x1 = lot.x + lot.w / 2;
    const z0 = lot.z - lot.d / 2;
    const z1 = lot.z + lot.d / 2;
    bAsphalt.groundQuad([x0, z0], [x1, z0], [x1, z1], [x0, z1], 0.006, [[0, 0], [lot.w / 7, 0], [lot.w / 7, lot.d / 7], [0, lot.d / 7]]);
    const stalls = Math.floor(lot.w / 2.8);
    const startX = lot.x - (stalls * 2.8) / 2;
    for (let i = 0; i <= stalls; i += 1) {
      const px = startX + i * 2.8;
      addPaint(px, lot.z - lot.d * 0.22, 0, 4.6, 0.12);
      addPaint(px, lot.z + lot.d * 0.22, 0, 4.6, 0.12);
    }
  }

  // ---------- Neue Viertel: Hafen und Altstadt (v1.0) ----------
  const drng = mulberry32(771122);
  void drng;
  const harborContainerItems: InstancedItem[] = [];
  const harborBollardItems: InstancedItem[] = [];
  const bollardGeo = keep(new THREE.CylinderGeometry(0.13, 0.16, 0.85, 8).translate(0, 0.425, 0));
  const addFlatRect = (
    builder: Builder,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    y: number,
    tile: number,
  ) => {
    builder.groundQuad(
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
      y,
      [[0, 0], [(x1 - x0) / tile, 0], [(x1 - x0) / tile, (z1 - z0) / tile], [0, (z1 - z0) / tile]],
    );
  };
  const addContactRect = (cx: number, cz: number, w: number, d: number, rot = 0, pad = 0.9, y = 0.0215) => {
    const hw = w / 2 + pad;
    const hd = d / 2 + pad;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const corner = (lx: number, lz: number): [number, number] => [cx + lx * c + lz * s, cz - lx * s + lz * c];
    bContact.groundQuad(corner(-hw, -hd), corner(hw, -hd), corner(hw, hd), corner(-hw, hd), y, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  };
  // Straßenschild an einer Zufahrt: Text nicht gespiegelt, Schild zeigt zur ankommenden Richtung.
  const addRoadSign = (
    road: { x: number; z: number; dx: number; dz: number; halfWidth: number; sidewalk: number },
    along: number,
    side: number,
    v0: number,
    v1: number,
    boardHalf: number,
  ) => {
    const rx = -road.dz;
    const rz = road.dx;
    const lateral = side * (road.halfWidth + road.sidewalk + 1.9);
    const cx = road.x + road.dx * along + rx * lateral;
    const cz = road.z + road.dz * along + rz * lateral;
    const y0 = 2.7;
    const y1 = 2.7 + boardHalf * 0.58;
    bDistrictSigns.quad(
      [cx - rx * boardHalf, y0, cz - rz * boardHalf],
      [cx + rx * boardHalf, y0, cz + rz * boardHalf],
      [cx + rx * boardHalf, y1, cz + rz * boardHalf],
      [cx - rx * boardHalf, y1, cz - rz * boardHalf],
      [[0, v0], [1, v0], [1, v1], [0, v1]],
    );
    for (const k of [-0.82, 0.82]) {
      bTimber.addBox(0.17, y0 + 0.15, 0.17, cx + rx * boardHalf * k, (y0 + 0.15) / 2, cz + rz * boardHalf * k, 0);
    }
  };

  // ===== Hafen =====
  {
    // Betonfläche des Hafens, Kai und Wasserbecken.
    addFlatRect(bConcrete, 250, 339, 68, 190, 0.01, 3.0);
    addFlatRect(bConcrete, 327.2, 335.5, 78, 180, 0.019, 2.4);
    bConcrete.addBox(1.4, 1.9, 124, 335.8, -0.68, 129, 0);
    const waterGeo = keep(new THREE.PlaneGeometry(HAFEN_WATER.maxX - HAFEN_WATER.minX, HAFEN_WATER.maxZ - HAFEN_WATER.minZ, 56, 40));
    waterGeo.rotateX(-Math.PI / 2);
    const harborWater = new THREE.Mesh(waterGeo, harborWaterMat);
    harborWater.position.set((HAFEN_WATER.minX + HAFEN_WATER.maxX) / 2, -0.015, (HAFEN_WATER.minZ + HAFEN_WATER.maxZ) / 2);
    harborWater.name = 'harbor-water';
    harborWater.receiveShadow = false;
    group.add(harborWater);
    // Wasser ist gesperrt (Geländer und Kollision).
    colliders.push({ minX: 335.0, maxX: 445, minZ: 20, maxZ: 240 });

    // Hafenstraßen: Asphalt, flache Gehwegstreifen, Markierungen.
    for (const seg of DISTRICT_SEGMENTS) {
      if (seg.district !== 'hafen') continue;
      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len;
      const uz = dz / len;
      const rx = -uz;
      const rz = ux;
      const pt = (baseX: number, baseZ: number, lat: number): [number, number] => [baseX + rx * lat, baseZ + rz * lat];
      const hw = seg.halfWidth;
      const sw = seg.sidewalk;
      const a0 = pt(seg.x1, seg.z1, -hw);
      const a1 = pt(seg.x1, seg.z1, hw);
      const a2 = pt(seg.x2, seg.z2, hw);
      const a3 = pt(seg.x2, seg.z2, -hw);
      bAsphalt.groundQuad(a0, a1, a2, a3, 0.017, [[0, 0], [(2 * hw) / 7, 0], [(2 * hw) / 7, len / 7], [0, len / 7]]);
      for (const side of [-1, 1]) {
        const l0 = side > 0 ? hw : -(hw + sw);
        const l1 = side > 0 ? hw + sw : -hw;
        const s0 = pt(seg.x1, seg.z1, l0);
        const s1 = pt(seg.x1, seg.z1, l1);
        const s2 = pt(seg.x2, seg.z2, l1);
        const s3 = pt(seg.x2, seg.z2, l0);
        bConcrete.groundQuad(s0, s1, s2, s3, 0.016, [[0, 0], [sw / 2.6, 0], [sw / 2.6, len / 2.6], [0, len / 2.6]]);
        const latLine = side * (hw - 0.4);
        for (let along = 2.2; along < len - 1.6; along += 3.4) {
          const bx = seg.x1 + ux * along;
          const bz = seg.z1 + uz * along;
          addPaint(bx + rx * latLine, bz + rz * latLine, Math.atan2(ux, uz), 3.2, 0.12);
        }
      }
      // Mitte gestrichelt.
      for (let along = 4; along < len - 2; along += 8) {
        const bx = seg.x1 + ux * along;
        const bz = seg.z1 + uz * along;
        addPaint(bx, bz, Math.atan2(ux, uz), 2.8, 0.14);
      }
    }

    // Poller am Kai (instanced) und Geländer.
    for (let z = 84; z <= 176; z += 8) {
      harborBollardItems.push({ matrix: new THREE.Matrix4().makeTranslation(334.0, 0.02, z) });
    }
    for (let z = 80; z <= 176; z += 2.4) {
      bLampMetal.addBox(0.075, 1.15, 0.075, 334.85, 0.62, z, 0);
    }
    bLampMetal.addBox(0.07, 0.07, 97.2, 334.85, 1.02, 128, 0);
    bLampMetal.addBox(0.06, 0.06, 97.2, 334.85, 0.58, 128, 0);

    // Containerstapel (instanced) mit Kollision und Kontaktschatten.
    const ch = CONTAINER_SIZE.h;
    for (const c of HAFEN_CONTAINERS) {
      colliders.push({
        minX: c.x - CONTAINER_SIZE.w / 2,
        maxX: c.x + CONTAINER_SIZE.w / 2,
        minZ: c.z - CONTAINER_SIZE.d / 2,
        maxZ: c.z + CONTAINER_SIZE.d / 2,
      });
      addContactRect(c.x, c.z, CONTAINER_SIZE.w, CONTAINER_SIZE.d, 0, 0.55, 0.0205);
      const baseColor = new THREE.Color(c.color);
      for (let level = 0; level < c.levels; level += 1) {
        const tint = baseColor.clone().multiplyScalar(0.9 + level * 0.045);
        harborContainerItems.push({
          matrix: new THREE.Matrix4().compose(
            new THREE.Vector3(c.x, 0.018 + ch / 2 + level * ch, c.z),
            new THREE.Quaternion(),
            new THREE.Vector3(CONTAINER_SIZE.w, ch, CONTAINER_SIZE.d),
          ),
          color: tint,
        });
      }
    }

    // Zwei Portal-Krane am Kai.
    const addCrane = (cz: number, hangColor: number) => {
      for (const dz of [-5.6, 5.6]) {
        bLampMetal.addBox(0.62, 16.4, 0.62, 332, 8.22, cz + dz, 0);
        colliders.push({ minX: 331.35, maxX: 332.65, minZ: cz + dz - 0.65, maxZ: cz + dz + 0.65 });
      }
      bLampMetal.addBox(0.36, 0.36, 11.6, 332, 9.0, cz, 0);
      bLampMetal.addBox(0.4, 0.4, 13.4, 332, 14.6, cz, 0);
      bLampMetal.addBox(24, 0.75, 0.75, 334, 16.35, cz, 0);
      bLampMetal.addBox(24, 0.32, 0.32, 334, 15.2, cz, 0);
      bLampMetal.addBox(2.3, 1.15, 2.8, 339, 17.05, cz, 0);
      bLampMetal.addBox(1.5, 1.4, 1.9, 339, 15.3, cz, 0);
      bLampMetal.addBox(0.08, 5.3, 0.08, 339, 11.8, cz - 0.82, 0);
      bLampMetal.addBox(0.08, 5.3, 0.08, 339, 11.8, cz + 0.82, 0);
      harborContainerItems.push({
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(339, 7.45, cz),
          new THREE.Quaternion(),
          new THREE.Vector3(2.44, 2.6, CONTAINER_SIZE.w),
        ),
        color: new THREE.Color(hangColor),
      });
    };
    addCrane(108, 0x2f5f73);
    addCrane(152, 0x9a3b2c);

    // Boote am Kai (fest, im Wasser).
    const addBoat = (cx: number, cz: number, hull: number, cabin: number, yaw: number) => {
      const hullCol = rgb(hull);
      const white: V3 = [0.86, 0.85, 0.8];
      bBoats.addBox(3.0, 1.05, 9.0, cx, 0.34, cz, yaw, hullCol);
      bBoats.addBox(2.3, 0.22, 8.0, cx, 0.93, cz, yaw, rgb(0x8f7d63));
      bBoats.addBox(2.3, 0.28, 0.5, cx, 0.55, cz + 4.35, yaw, white);
      bBoats.addBox(2.0, 1.65, 3.1, cx, 1.8, cz + 1.3, yaw, white);
      bBoats.addBox(2.06, 0.5, 2.5, cx, 2.12, cz + 1.3, yaw, rgb(0x141c24));
      bBoats.addBox(1.85, 0.22, 2.3, cx, 2.72, cz + 1.3, yaw, rgb(cabin));
      bBoats.addBox(0.12, 2.6, 0.12, cx, 2.4, cz - 2.8, yaw, white);
    };
    addBoat(343.6, 98, 0xdedbd2, 0x2f5f73, 0);
    addBoat(345.2, 122, 0x8a2f25, 0xdedbd2, 0.03);
    addBoat(343.4, 146, 0x2a4c6e, 0xdedbd2, 0);
    addBoat(346.0, 166, 0xd8cfb8, 0x7d3b46, -0.04);

    // Schilder: HAFEN an der Zufahrt und am Hof.
    const harborRoad = DISTRICT_ROADS.find((r) => r.id === 'hafen')!;
    addRoadSign(harborRoad, 22, 1, 0.5, 1, 3.1);
    addRoadSign(harborRoad, 96, -1, 0.5, 1, 3.1);
  }

  // ===== Altstadt =====
  {
    // Kopfsteinpflaster in allen Gassen (UV in Metern / 2,2).
    for (const seg of DISTRICT_SEGMENTS) {
      if (seg.district !== 'altstadt') continue;
      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len;
      const uz = dz / len;
      const rx = -uz;
      const rz = ux;
      const ww = seg.halfWidth + seg.sidewalk;
      const p0: [number, number] = [seg.x1 - rx * ww, seg.z1 - rz * ww];
      const p1: [number, number] = [seg.x1 + rx * ww, seg.z1 + rz * ww];
      const p2: [number, number] = [seg.x2 + rx * ww, seg.z2 + rz * ww];
      const p3: [number, number] = [seg.x2 - rx * ww, seg.z2 - rz * ww];
      const tile = 2.2;
      bCobble.groundQuad(p0, p1, p2, p3, 0.012, [[0, 0], [(2 * ww) / tile, 0], [(2 * ww) / tile, len / tile], [0, len / tile]]);
      // Rinnsteine an beiden Fahrbahnrändern und hohe Bordsteine zum Gehweg (geben der Gasse Tiefe).
      const cx = (seg.x1 + seg.x2) / 2;
      const cz = (seg.z1 + seg.z2) / 2;
      const segYaw = Math.atan2(-uz, ux);
      for (const side of [-1, 1]) {
        const gx = cx + rx * side * (seg.halfWidth - 0.25);
        const gz = cz + rz * side * (seg.halfWidth - 0.25);
        bAltDetail.addBox(len - 0.2, 0.034, 0.44, gx, 0.024, gz, segYaw, rgb(0x7d786f));
        const kx = cx + rx * side * (seg.halfWidth + seg.sidewalk - 0.1);
        const kz = cz + rz * side * (seg.halfWidth + seg.sidewalk - 0.1);
        bAltDetail.addBox(len - 0.2, 0.08, 0.18, kx, 0.04, kz, segYaw, rgb(0x9c988e));
      }
    }
    // Wäscheleinen über einigen Gassen (Kleinkram für den Altstadt-Look).
    const addLaundry = (x: number, z: number, y: number, alongX: boolean, rl: () => number) => {
      const half = 5.5;
      const w = alongX ? half * 2 : 0.028;
      const d = alongX ? 0.028 : half * 2;
      bAltDetail.addBox(w, 0.03, d, x, y, z, 0, rgb(0x3a3631));
      const clothCols = [0xe9e2d2, 0xdcd3c0, 0xa8382f, 0x4f6480, 0xc9b36a, 0x7d9a86];
      const n = 4;
      for (let i = 0; i < n; i += 1) {
        const off = -half + 1.6 + i * 2.2 + (rl() - 0.5) * 0.3;
        const cw = 0.5 + rl() * 0.25;
        const ch = 0.62 + rl() * 0.32;
        const col = rgb(clothCols[Math.floor(rl() * clothCols.length)]!);
        if (alongX) bAltCloth.addBox(cw, ch, 0.025, x + off, y - ch / 2 - 0.02, z, 0, col);
        else bAltCloth.addBox(0.025, ch, cw, x, y - ch / 2 - 0.02, z + off, 0, col);
      }
    };
    {
      const lr2 = mulberry32(4411);
      addLaundry(-370, 32, 4.55, false, lr2);
      addLaundry(-370, -34, 4.7, false, lr2);
      addLaundry(-332, 46, 4.6, false, lr2);
      addLaundry(-294, 34, 4.55, false, lr2);
      addLaundry(-294, -26, 4.75, false, lr2);
      addLaundry(-350, 66, 4.6, true, lr2);
      addLaundry(-312, -48, 4.65, true, lr2);
    }
    // Kleiner Platz mit Brunnen.
    const squareGeo = keep(new THREE.CircleGeometry(ALTSTADT_SQUARE.radius + 0.7, 40));
    squareGeo.rotateX(-Math.PI / 2);
    const squareMesh = new THREE.Mesh(squareGeo, altSquareMat);
    squareMesh.position.set(ALTSTADT_SQUARE.x, 0.016, ALTSTADT_SQUARE.z);
    squareMesh.receiveShadow = true;
    squareMesh.name = 'altstadt-platz';
    group.add(squareMesh);
    const fx = ALTSTADT_FOUNTAIN.x;
    const fz = ALTSTADT_FOUNTAIN.z;
    const fbCyl = (rt: number, rb: number, h: number, y: number, segments = 18) => {
      const g = new THREE.CylinderGeometry(rt, rb, h, segments);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(fx, y, fz), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
      bAltFountain.addGeometry(g, m);
      g.dispose();
    };
    fbCyl(2.28, 2.46, 0.78, 0.39, 24);
    fbCyl(0.34, 0.52, 1.75, 1.52, 12);
    fbCyl(1.02, 0.78, 0.22, 2.45, 18);
    fbCyl(0.14, 0.2, 0.42, 2.76, 8);
    const fWaterGeo = keep(new THREE.CircleGeometry(2.0, 26));
    fWaterGeo.rotateX(-Math.PI / 2);
    const fWater = new THREE.Mesh(fWaterGeo, altFountainMat);
    fWater.position.set(fx, 0.78, fz);
    fWater.name = 'altstadt-brunnen-wasser';
    group.add(fWater);
    colliders.push({ minX: fx - 2.55, maxX: fx + 2.55, minZ: fz - 2.55, maxZ: fz + 2.55 });

    // Torbogen am Eingang der Altstadt.
    const altRoad = DISTRICT_ROADS.find((r) => r.id === 'altstadt')!;
    const gx = altRoad.x + altRoad.dx * ALTSTADT_GATE.along;
    const gz = altRoad.z + altRoad.dz * ALTSTADT_GATE.along;
    const grx = -altRoad.dz;
    const grz = altRoad.dx;
    const lat = ALTSTADT_GATE.opening / 2 + ALTSTADT_GATE.pillar / 2;
    const gateYaw = Math.atan2(-altRoad.dx, -altRoad.dz);
    for (const side of [-1, 1]) {
      const px = gx + grx * lat * side;
      const pz = gz + grz * lat * side;
      bFountain.addBox(ALTSTADT_GATE.pillar, 5.2, ALTSTADT_GATE.pillar, px, 2.61, pz, gateYaw);
      bFountain.addBox(ALTSTADT_GATE.pillar + 0.28, 0.38, ALTSTADT_GATE.pillar + 0.28, px, 5.39, pz, gateYaw);
      colliders.push({ minX: px - 1.0, maxX: px + 1.0, minZ: pz - 1.0, maxZ: pz + 1.0 });
    }
    const span = ALTSTADT_GATE.opening + ALTSTADT_GATE.pillar * 2 + 0.3;
    bFountain.addBox(span, 1.15, 1.55, gx, 5.72, gz, gateYaw);
    bFountain.addBox(span + 0.5, 0.28, 1.85, gx, 6.42, gz, gateYaw);

    // Schild ALTSTADT an der Zufahrt.
    addRoadSign(altRoad, 25, 1, 0, 0.5, 3.3);
    addRoadSign(altRoad, 52, -1, 0, 0.5, 3.3);
  }

  const puddleGeo = keep(new THREE.CircleGeometry(1, 22));
  puddleGeo.rotateX(-Math.PI / 2);
  const puddleItems: InstancedItem[] = [];
  for (let i = 0; i < 58; i += 1) {
    const s = rng() * TRACK_PATH.length;
    const lane = (rng() * 2 - 1) * (ROAD_HALF_WIDTH - 2.2);
    const p = pointAtDistance(s);
    puddleItems.push({
      matrix: new THREE.Matrix4().compose(
        new THREE.Vector3(p.x + p.nx * lane, 0.024, p.z + p.nz * lane),
        yawQuat(rng() * Math.PI),
        new THREE.Vector3(1.2 + rng() * 2.3, 1, 0.6 + rng() * 1.3),
      ),
    });
  }
  // Zusätzliche Pfützen in Hafen und Altstadt (Regen wirkt auf Pflaster und Beton nass).
  for (const [px, pz, y, sx, sz] of [
    [-294, 6, 0.022, 2.4, 1.4], [-332, 20.5, 0.022, 2.0, 1.1], [-357, 8, 0.022, 2.6, 1.3],
    [-370, -24, 0.022, 1.8, 2.4], [-315, -48, 0.022, 2.6, 1.2], [-294, 36, 0.022, 1.7, 2.2],
    [-362, 66, 0.022, 2.3, 1.2], [-332, -12, 0.022, 1.6, 1.1],
    [308, 88, 0.024, 2.6, 1.2], [280, 112, 0.024, 1.9, 1.3], [302, 128, 0.024, 2.8, 1.2],
    [310, 150, 0.024, 2.2, 1.3], [280, 162, 0.024, 1.8, 1.1], [331, 118, 0.026, 2.4, 1.5], [331.5, 156, 0.026, 1.9, 1.8],
  ] as const) {
    puddleItems.push({
      matrix: new THREE.Matrix4().compose(
        new THREE.Vector3(px, y, pz),
        yawQuat((px + pz) * 0.011),
        new THREE.Vector3(sx, 1, sz),
      ),
    });
  }

  // ---------- Kanaldeckel (dunkle Scheiben, geben den Ruck aus der Physik wieder) ----------
  const manholeGeo = keep(new THREE.CircleGeometry(0.36, 18));
  manholeGeo.rotateX(-Math.PI / 2);
  const manholeMat = new THREE.MeshStandardMaterial({
    color: 0x1b1c1f,
    roughness: 0.62,
    metalness: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const manholeItems: InstancedItem[] = MANHOLES.map((m) => ({ matrix: new THREE.Matrix4().makeTranslation(m.x, 0.026, m.z) }));

  // ---------- Platz mit Brunnen ----------
  {
    const plazaGeo = keep(new THREE.CircleGeometry(PLAZA.radius, 48));
    plazaGeo.rotateX(-Math.PI / 2);
    const plazaMesh = new THREE.Mesh(plazaGeo, plazaMat);
    plazaMesh.position.set(PLAZA.x, 0.02, PLAZA.z);
    plazaMesh.receiveShadow = true;
    plazaMesh.name = 'plaza';
    group.add(plazaMesh);
    for (const [rIn, rOut] of [[9.2, 10.2], [4.2, 4.9]]) {
      const ringGeo = keep(new THREE.RingGeometry(rIn, rOut, 44));
      ringGeo.rotateX(-Math.PI / 2);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(PLAZA.x, 0.03, PLAZA.z);
      ring.receiveShadow = true;
      ring.name = 'plaza-ring';
      group.add(ring);
    }
    const cyl = (rt: number, rb: number, h: number, y: number, segments = 18) => {
      const g = new THREE.CylinderGeometry(rt, rb, h, segments);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(PLAZA.x, y, PLAZA.z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
      bFountain.addGeometry(g, m);
      g.dispose();
    };
    cyl(3.25, 3.45, 0.62, 0.31, 24);
    cyl(0.5, 0.72, 1.5, 1.35, 12);
    cyl(1.45, 1.15, 0.24, 2.15, 18);
    cyl(0.16, 0.22, 0.5, 2.5, 8);
    const basinGeo = keep(new THREE.CircleGeometry(2.95, 28));
    basinGeo.rotateX(-Math.PI / 2);
    const basin = new THREE.Mesh(basinGeo, waterMat);
    basin.position.set(PLAZA.x, 0.64, PLAZA.z);
    basin.name = 'fountain-water';
    group.add(basin);
  }

  // ---------- Gebäude planen ----------
  const plasterTints = [0xffffff, 0xf1e6d4, 0xe6d7c3, 0xd9dde0, 0xe8d3c2, 0xd2c5b2, 0xefe0cb, 0xcfd3c7];
  const brickTints = [0xffffff, 0xe6d2c2, 0xd6c0b0, 0xbfa999];
  const concreteTints = [0xffffff, 0xe4e0d8, 0xd6d3cb, 0xcbced0, 0xb9bdc0];
  const tintPalette: Record<WallKind, number[]> = { plaster: plasterTints, brick: brickTints, concrete: concreteTints };
  const roofTints = [0xb08a78, 0xa57a68, 0x9a857a, 0x7d8288, 0x8a7464, 0xb59280];
  const buildings: BuildingDef[] = [];

  const addBuildingDef = (b: BuildingDef): void => {
    buildings.push(b);
    const c = Math.cos(b.rot);
    const s = Math.sin(b.rot);
    const hx = Math.abs(c) * b.w / 2 + Math.abs(s) * b.d / 2;
    const hz = Math.abs(s) * b.w / 2 + Math.abs(c) * b.d / 2;
    colliders.push({ minX: b.x - hx, maxX: b.x + hx, minZ: b.z - hz, maxZ: b.z + hz });
  };

  const canPlace = (x: number, z: number, w: number, d: number, rot: number, opts: { ignoreStreets?: boolean } = {}): boolean => {
    const c = Math.abs(Math.cos(rot));
    const s = Math.abs(Math.sin(rot));
    const hx = c * w / 2 + s * d / 2;
    const hz = s * w / 2 + c * d / 2;
    const halfDiag = Math.hypot(w, d) / 2;
    if (Math.hypot(x, z) + halfDiag > 396) return false;
    if (inBergReserved(x, z, halfDiag + 2)) return false;
    if (inStuntReserved(x, z, halfDiag + 2)) return false;
    if (!opts.ignoreStreets) {
      if (nearestOnTrack(x, z).dist < ROAD_HALF_WIDTH + KERB_WIDTH + 5.2 + halfDiag) return false;
      for (const road of SIDE_ROADS) {
        const { along, lateral } = sideRoadLateral(x, z, road);
        const clear = road.halfWidth + road.sidewalk + 3.0 + halfDiag;
        if (along > -clear && along < road.length + clear && lateral < clear) return false;
      }
    }
    if (inPlaza(x, z, 3.0 + halfDiag * 0.85)) return false;
    for (const col of colliders) {
      if (x + hx + 2.4 > col.minX && x - hx - 2.4 < col.maxX && z + hz + 2.4 > col.minZ && z - hz - 2.4 < col.maxZ) return false;
    }
    if (Math.hypot(x - PARK.x, z - PARK.z) < PARK.radius + 2.2 + halfDiag * 0.72) return false;
    for (const lot of PARKING_LOTS) {
      if (x + hx + 2.0 > lot.x - lot.w / 2 && x - hx - 2.0 < lot.x + lot.w / 2 && z + hz + 2.0 > lot.z - lot.d / 2 && z - hz - 2.0 < lot.z + lot.d / 2) return false;
    }
    if (inDealerArea(x, z, halfDiag + 2.4)) return false;
    if (inWorkshopArea(x, z, halfDiag + 2.4)) return false;
    return true;
  };

  const wallTint = (wall: WallKind): V3 => {
    const palette = tintPalette[wall];
    return rgb(palette[Math.floor(rng() * palette.length)]!);
  };

  // 1) Häuserzeile rund um den Platz (Facade zeigt zum Platz).
  {
    const angles = [-6, 34, 138, 180, 236, 312];
    for (const deg of angles) {
      const a = (deg * Math.PI) / 180;
      const dirX = Math.cos(a);
      const dirZ = Math.sin(a);
      const w = 15 + rng() * 5;
      const d = 10 + rng() * 3.5;
      const halfDiag = Math.hypot(w, d) / 2;
      const dist = PLAZA.radius + 3.2 + halfDiag * 0.85 + 0.8;
      const x = PLAZA.x + dirX * dist;
      const z = PLAZA.z + dirZ * dist;
      const rot = Math.atan2(-dirX, -dirZ);
      if (!canPlace(x, z, w, d, rot, { ignoreStreets: true })) continue;
      const wall: WallKind = rng() < 0.45 ? 'plaster' : rng() < 0.7 ? 'brick' : 'concrete';
      addBuildingDef({ x, z, w, d, h: 10 + rng() * 7.5, rot, kind: 'block', wall, tint: wallTint(wall), seed: Math.floor(rng() * 1e9) });
    }
  }

  // 2) Bebauung entlang der Allee (beide Seiten, leicht versetzt).
  {
    for (let along = 22; along < ALLEE.length - 12; along += 22 + rng() * 4) {
      for (const side of [-1, 1]) {
        const w = 10 + rng() * 3.5; // Tiefe quer zur Straße (X)
        const d = 14 + rng() * 5; // Breite entlang der Straße (Z)
        const lat = side * (ALLEE.halfWidth + ALLEE.sidewalk + 2.8 + w / 2);
        const x = ALLEE.x + lat;
        const z = ALLEE.z + ALLEE.dz * along;
        if (!canPlace(x, z, w, d, 0, { ignoreStreets: true })) continue;
        if (inPlaza(x, z, 4 + Math.hypot(w, d) / 2)) continue;
        const isHouse = rng() < 0.3;
        const kind: BuildingKind = isHouse ? 'town' : 'block';
        const h = isHouse ? 8.2 + rng() * 2.2 : 9 + rng() * 7;
        const wall: WallKind = rng() < 0.42 ? 'brick' : rng() < 0.7 ? 'plaster' : 'concrete';
        addBuildingDef({ x, z: z + ALLEE.dz * 0, w, d, h, rot: 0, kind, wall, tint: wallTint(wall), seed: Math.floor(rng() * 1e9) });
      }
    }
  }

  // 3) Unregelmäßiges Raster für den Rest der Stadt.
  const GRID_STEP = 31;
  for (let gx = -341; gx <= 341; gx += GRID_STEP) {
    for (let gz = -341; gz <= 341; gz += GRID_STEP) {
      const x = gx + (rng() * 2 - 1) * 6.5;
      const z = gz + (rng() * 2 - 1) * 6.5;
      const r = Math.hypot(x, z);
      if (r > 374) continue;
      if (rng() < 0.05) continue;
      const inside = insideLoop(x, z);
      const closeness = clamp01(1 - r / 245);
      const roll = rng();
      let kind: BuildingKind;
      if (inside) {
        if (r < 155 && roll < 0.32) kind = 'tower';
        else if (roll < 0.84) kind = 'block';
        else kind = 'town';
      } else if (roll < 0.6) kind = 'house';
      else if (roll < 0.84) kind = 'town';
      else kind = 'block';

      let w: number;
      let d: number;
      let h: number;
      let rot = 0;
      if (kind === 'tower') {
        w = 20 + rng() * 7;
        d = 20 + rng() * 7;
        h = 27 + closeness * 20 + rng() * 9;
      } else if (kind === 'block') {
        if (inside) {
          w = 15 + rng() * 8;
          d = 15 + rng() * 8;
          h = 9 + closeness * 9 + rng() * 6;
        } else {
          w = 15 + rng() * 6;
          d = 14 + rng() * 6;
          h = 8 + rng() * 6;
        }
      } else if (kind === 'town') {
        w = 7.6 + rng() * 2.6;
        d = 10 + rng() * 3.5;
        h = 8.2 + rng() * 3.2;
        rot = inside ? 0 : (rng() * 2 - 1) * 0.22;
      } else {
        w = 9.5 + rng() * 3.5;
        d = 8.5 + rng() * 3;
        h = 5.4 + rng() * 1.9;
        rot = (rng() * 2 - 1) * 0.3;
      }
      if (!canPlace(x, z, w, d, rot)) continue;
      let wall: WallKind;
      if (kind === 'house') wall = rng() < 0.72 ? 'plaster' : 'brick';
      else if (kind === 'town') wall = rng() < 0.4 ? 'plaster' : rng() < 0.72 ? 'brick' : 'concrete';
      else if (kind === 'tower') wall = (['plaster', 'concrete', 'brick', 'concrete'] as WallKind[])[Math.floor(rng() * 4)]!;
      else wall = rng() < 0.42 ? 'plaster' : rng() < 0.72 ? 'brick' : 'concrete';
      const tint = wallTint(wall);
      const seed = Math.floor(rng() * 1e9);
      // Neue Viertel bleiben frei (Zufallswerte oben bleiben gleich, damit die alte Stadt stabil bleibt).
      if (inDistrictReserved(x, z, Math.hypot(w, d) / 2 + 2.0)) continue;
      addBuildingDef({ x, z, w, d, h, rot, kind, wall, tint, seed });
    }
  }

  // 4) Hafen: drei Lagerhallen mit Kontaktschatten und Kollision.
  {
    const halls: Array<[number, number, number, number, number, WallKind, number]> = [
      [294, 74, 42, 11, 8.2, 'concrete', 0xd9d6cf],
      [294, 184.5, 44, 10.5, 8.8, 'brick', 0xe2d2c2],
      [257.5, 129, 10, 38, 7.6, 'concrete', 0xcfd2cd],
    ];
    for (const [hx, hz, hw, hd, hh, hwall, htint] of halls) {
      addBuildingDef({ x: hx, z: hz, w: hw, d: hd, h: hh, rot: 0, kind: 'block', wall: hwall, tint: rgb(htint), seed: 5100 + hx, district: 'hafen' });
      addContactRect(hx, hz, hw, hd, 0, 0.9, 0.0205);
    }
  }

  // 5) Altstadt: warm verputzte Bürgerhäuser und Fachwerkhäuser an engen Gassen.
  {
    const hrng = mulberry32(991177);
    // Drei verschiedene Material-Paletten, damit jede Gasse eigene Putz- und Backsteintöne zeigt.
    const lanePalettes: Array<{ plaster: number[]; brick: number[] }> = [
      { plaster: [0xf1ddb4, 0xe6c48f, 0xdcb27a, 0xefd9b0], brick: [0xd2a08a, 0xc58f79, 0xbc8a76] },
      { plaster: [0xe9c9ae, 0xdfb596, 0xf0d8bd, 0xe3bfa6], brick: [0xd8b19b, 0xc99782, 0xb98571] },
      { plaster: [0xefe6ce, 0xf4e9d2, 0xe7d9bb, 0xdcc9a6], brick: [0xc9927c, 0xb97d68, 0xd0a08a] },
    ];
    const altRoad = DISTRICT_ROADS.find((r) => r.id === 'altstadt')!;
    const altSegs = DISTRICT_SEGMENTS.filter((s) => s.district === 'altstadt');
    const segDist = (px: number, pz: number, seg: { x1: number; z1: number; x2: number; z2: number }): number => {
      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const len2 = dx * dx + dz * dz || 1;
      const t = Math.min(1, Math.max(0, ((px - seg.x1) * dx + (pz - seg.z1) * dz) / len2));
      return Math.hypot(px - (seg.x1 + dx * t), pz - (seg.z1 + dz * t));
    };
    const tryAltHouse = (x: number, z: number, w: number, d: number, palette: { plaster: number[]; brick: number[] }): boolean => {
      const hx = w / 2;
      const hz = d / 2;
      // Ecken müssen im Viertel liegen und außerhalb von Gassen, Platz und Zufahrt bleiben.
      for (const lx of [-hx, hx]) {
        for (const lz of [-hz, hz]) {
          const cx = x + lx;
          const cz = z + lz;
          if (cx < -386 || cx > -252 || cz < -66 || cz > 86) return false;
          if (Math.hypot(cx - ALTSTADT_SQUARE.x, cz - ALTSTADT_SQUARE.z) < ALTSTADT_SQUARE.radius + 0.45) return false;
          for (const seg of altSegs) {
            if (segDist(cx, cz, seg) < seg.halfWidth + seg.sidewalk + 0.35) return false;
          }
          const rx = cx - altRoad.x;
          const rz = cz - altRoad.z;
          const along = rx * altRoad.dx + rz * altRoad.dz;
          if (along > -2 && along < altRoad.length + 2) {
            const lat = Math.abs(rx * -altRoad.dz + rz * altRoad.dx);
            if (lat < altRoad.halfWidth + altRoad.sidewalk + 0.35) return false;
          }
        }
      }
      for (const col of colliders) {
        if (x + hx + 0.25 > col.minX && x - hx - 0.25 < col.maxX && z + hz + 0.25 > col.minZ && z - hz - 0.25 < col.maxZ) return false;
      }
      const useBrick = hrng() < 0.36;
      const wall: WallKind = useBrick ? 'brick' : 'plaster';
      const colors = useBrick ? palette.brick : palette.plaster;
      const tint = rgb(colors[Math.floor(hrng() * colors.length)]!);
      // Zwei bis drei Geschosse, unterschiedlich hoch, damit keine gleichförmige Reihe entsteht.
      const twoStorey = hrng() < 0.3;
      const h = twoStorey ? 6.3 + hrng() * 1.0 : 8.1 + hrng() * 2.9;
      const fachwerk = !useBrick && hrng() < 0.6;
      const seed = Math.floor(hrng() * 1e9);
      addBuildingDef({ x, z, w, d, h, rot: 0, kind: 'town', wall, tint, seed, district: 'altstadt', fachwerk });
      addContactRect(x, z, w, d, 0, 0.85, 0.0205);
      return true;
    };
    // Häuser an den drei senkrechten Gassen (leicht versetzte Fassaden, verschiedene Breiten).
    for (let li = 0; li < 3; li += 1) {
      const laneX = [-370, -332, -294][li]!;
      const palette = lanePalettes[li]!;
      for (const side of [-1, 1]) {
        for (let zc = -62; zc <= 82; zc += 11.4) {
          const w = 6.8 + hrng() * 1.7;
          const d = 8.4 + hrng() * 1.8;
          const set = 0.05 + hrng() * 0.75;
          const x = laneX + side * (4.2 + 0.35 + set + w / 2);
          tryAltHouse(x, zc + (hrng() - 0.5) * 1.4, w, d, palette);
        }
      }
    }
    // Häuser an den drei waagerechten Gassen.
    for (let li = 0; li < 3; li += 1) {
      const laneZ = [-48, 8, 66][li]!;
      const palette = lanePalettes[(li + 1) % 3]!;
      for (const side of [-1, 1]) {
        for (let xc = -376; xc <= -260; xc += 11.4) {
          const w = 8.4 + hrng() * 1.5;
          const d = 6.8 + hrng() * 2.1;
          const set = 0.05 + hrng() * 0.75;
          const z = laneZ + side * (4.2 + 0.35 + set + d / 2);
          tryAltHouse(xc + (hrng() - 0.5) * 1.4, z, w, d, palette);
        }
      }
    }
  }

  // ---------- Nächste Straße/Platz für Fassaden, Läden und Türen ----------
  const nearestTarget = (b: BuildingDef): StreetTarget => {
    const hit = nearestOnTrack(b.x, b.z);
    let best: StreetTarget = { x: hit.x, z: hit.z, dist: hit.dist - (ROAD_HALF_WIDTH + KERB_WIDTH), shrink: ROAD_HALF_WIDTH + KERB_WIDTH };
    const pd = Math.hypot(b.x - PLAZA.x, b.z - PLAZA.z) - PLAZA.radius;
    if (pd < best.dist) best = { x: PLAZA.x, z: PLAZA.z, dist: pd, shrink: PLAZA.radius };
    for (const road of SIDE_ROADS) {
      const rx = b.x - road.x;
      const rz = b.z - road.z;
      const along = Math.min(road.length, Math.max(0, rx * road.dx + rz * road.dz));
      const px = road.x + road.dx * along;
      const pz = road.z + road.dz * along;
      const shrink = road.halfWidth + road.sidewalk;
      const d = Math.hypot(b.x - px, b.z - pz) - shrink;
      if (d < best.dist) best = { x: px, z: pz, dist: d, shrink };
    }
    for (const road of DISTRICT_ROADS) {
      const rx = b.x - road.x;
      const rz = b.z - road.z;
      const along = Math.min(road.length, Math.max(0, rx * road.dx + rz * road.dz));
      const px = road.x + road.dx * along;
      const pz = road.z + road.dz * along;
      const shrink = road.halfWidth + road.sidewalk;
      const d = Math.hypot(b.x - px, b.z - pz) - shrink;
      if (d < best.dist) best = { x: px, z: pz, dist: d, shrink };
    }
    for (const seg of DISTRICT_SEGMENTS) {
      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const len2 = dx * dx + dz * dz || 1;
      const t = Math.min(1, Math.max(0, ((b.x - seg.x1) * dx + (b.z - seg.z1) * dz) / len2));
      const px = seg.x1 + dx * t;
      const pz = seg.z1 + dz * t;
      const shrink = seg.halfWidth + seg.sidewalk;
      const d = Math.hypot(b.x - px, b.z - pz) - shrink;
      if (d < best.dist) best = { x: px, z: pz, dist: d, shrink };
    }
    return best;
  };

  // Warme, gedimmte Innenbeleuchtung der Schaufenster (nicht grell).
  const shopColors: V3[] = [
    [0.62, 0.42, 0.2],
    [0.58, 0.48, 0.32],
    [0.4, 0.46, 0.58],
    [0.6, 0.34, 0.22],
    [0.56, 0.45, 0.26],
    [0.55, 0.39, 0.3],
  ];
  const awningColors: Array<[number, number]> = [
    [0x7d2a22, 0xf1e2c8],
    [0x1f4a42, 0xefe4cc],
    [0x8a5a1c, 0xf3e7cc],
    [0x2a3a5e, 0xe9e2d2],
    [0x5a2a44, 0xf0e2d0],
  ];

  const plans: Array<{ face: number; gap: number; target: StreetTarget; shops: ShopPlan | null; lr: () => number }> = buildings.map((b) => {
    const lr = mulberry32((b.seed ^ 0x5bd1e995) >>> 0);
    const target = nearestTarget(b);
    const dx = target.x - b.x;
    const dz = target.z - b.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    let face = 0;
    let bestDot = -2;
    for (let f = 0; f < 4; f += 1) {
      const fb = getFace(b.x, b.z, b.w, b.d, b.rot, f);
      const dot = fb.nx * tx + fb.nz * tz;
      if (dot > bestDot) {
        bestDot = dot;
        face = f;
      }
    }
    const fb = getFace(b.x, b.z, b.w, b.d, b.rot, face);
    const gap = Math.hypot(fb.cx - target.x, fb.cz - target.z) - target.shrink;
    const isShopKind = (b.kind === 'block' || b.kind === 'tower') && b.h >= 8.6 && !b.district;
    let shops: ShopPlan | null = null;
    if (isShopKind && gap < 13 && target.dist < 30) {
      const usable = 2 * fb.halfW - 2.2;
      const count = Math.max(1, Math.min(4, Math.floor(usable / 4.35)));
      if (count >= 1 && usable > 3.4) {
        const spacing = usable / count;
        const units: ShopUnit[] = [];
        for (let i = 0; i < count; i += 1) {
          units.push({
            u: -usable / 2 + spacing * (i + 0.5),
            width: Math.min(spacing - 0.55, 4.9),
            word: Math.floor(lr() * 8),
            awning: lr() < 0.68,
            colors: shopColors[Math.floor(lr() * shopColors.length)]!,
          });
        }
        shops = { face, units };
      }
    }
    return { face, gap, target, shops, lr };
  });

  // ---------- Gebäude-Geometrie aufbauen ----------
  const tmpMatrix = new THREE.Matrix4();
  const identity = new THREE.Matrix4();
  const colorWhite: V3 = [1, 1, 1];

  const fp = (fb: FaceBasis, u: number, y: number, out: number): V3 => [fb.cx + fb.rx * u + fb.nx * out, y, fb.cz + fb.rz * u + fb.nz * out];
  const yawOfFace = (fb: FaceBasis): number => Math.atan2(-fb.rz, fb.rx);
  // Fachwerk-Balken auf einer Fassade (lokal um die Fassadennormale gedreht).
  const addBeam = (fb: FaceBasis, yawFace: number, u: number, y: number, len: number, angle: number, thick: number) => {
    const p = fp(fb, u, y, 0.082);
    const q = yawQuat(yawFace).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, angle)));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(p[0], p[1], p[2]), q, new THREE.Vector3(len, thick, 0.095));
    bTimber.addGeometry(timberUnitGeo, m, [1, 1, 1]);
  };

  // Haustür-Position der Altstadt: an der äußersten Fensterspalte, damit der Shader dort Platz lässt.
  const altDoorUFor = (halfW: number, seed: number): number => {
    const usable = Math.floor(Math.max(0, (halfW - 1.05) / 2.55));
    if (usable < 1) return 0;
    return (Math.floor(seed / 7) % 2 === 0 ? 1 : -1) * usable * 2.55;
  };

  // Echte Altstadt-Fenster (v1.2): dunkler matte Rahmen, 2–4 cm tiefe Laibung (Glas hinter der Rahmenfront),
  // Sprossenkreuz als Geometrie, dunkles Glas mit Reflexion, Vorhänge, Klappläden, einzelne Nachtlichter.
  const altSillCol = rgb(0x8f897d);
  const altCurtainCols = [0xd2c5a8, 0xb6a688, 0x9a6a58, 0x7d8878, 0xbda377, 0xc9bda4];
  // Box ohne Rückseite (5 Flächen statt 6): spart bei den vielen Fensterteilen Dreiecke.
  const addAltBox5 = (cx: number, cy: number, cz: number, yaw: number, w: number, h: number, d: number, color: V3) => {
    const dx = Math.cos(yaw);
    const dz = -Math.sin(yaw);
    const ex = Math.sin(yaw);
    const ez = Math.cos(yaw);
    const P = (lx: number, ly: number, lz: number): V3 => [cx + dx * lx + ex * lz, cy + ly, cz + dz * lx + ez * lz];
    const uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    altWinDetail.quad(P(-w / 2, -h / 2, d / 2), P(w / 2, -h / 2, d / 2), P(w / 2, h / 2, d / 2), P(-w / 2, h / 2, d / 2), uv, color);
    altWinDetail.quad(P(w / 2, -h / 2, -d / 2), P(w / 2, -h / 2, d / 2), P(w / 2, h / 2, d / 2), P(w / 2, h / 2, -d / 2), uv, color);
    altWinDetail.quad(P(-w / 2, -h / 2, d / 2), P(-w / 2, -h / 2, -d / 2), P(-w / 2, h / 2, -d / 2), P(-w / 2, h / 2, d / 2), uv, color);
    altWinDetail.quad(P(-w / 2, h / 2, d / 2), P(w / 2, h / 2, d / 2), P(w / 2, h / 2, -d / 2), P(-w / 2, h / 2, -d / 2), uv, color);
    altWinDetail.quad(P(-w / 2, -h / 2, -d / 2), P(w / 2, -h / 2, -d / 2), P(w / 2, -h / 2, d / 2), P(-w / 2, -h / 2, d / 2), uv, color);
  };
  const putAltBox = (fb: FaceBasis, yawFace: number, u: number, y: number, out: number, w: number, h: number, d: number, color: V3) => {
    const p = fp(fb, u, y, out);
    addAltBox5(p[0], p[1], p[2], yawFace, w, h, d, color);
  };
  const putAltBoxRot = (fb: FaceBasis, yawFace: number, u: number, y: number, out: number, w: number, h: number, d: number, color: V3, angle: number) => {
    const p = fp(fb, u, y, out);
    addAltBox5(p[0], p[1], p[2], yawFace - angle, w, h, d, color);
  };
  const putAltClothStrip = (fb: FaceBasis, u0: number, u1: number, y0: number, y1: number, out: number, color: V3) => {
    bAltCloth.quad(fp(fb, u0, y0, out), fp(fb, u1, y0, out), fp(fb, u1, y1, out), fp(fb, u0, y1, out), [[0, 0], [1, 0], [1, 1], [0, 1]], color);
  };
  const altGlassPalette: V3[] = [[0.10, 0.135, 0.185], [0.155, 0.115, 0.085], [0.095, 0.135, 0.115], [0.115, 0.15, 0.18]];
  const altLightKey = (face: number, u: number, cy: number): string =>
    `${face}|${Math.round(u / 2.55)}|${Math.round((cy - 2.045) / 2.85)}`;
  const addAltWindow = (fb: FaceBasis, yawFace: number, u: number, cy: number, trim: V3, shutter: V3, wr: () => number, lit: boolean) => {
    // Rahmenpfosten und Sturz stehen 14 cm vor der Wand, das Glas sitzt 2 cm davor: so entsteht eine Laibung.
    for (const s of [-1, 1]) putAltBox(fb, yawFace, u + s * 0.585, cy, 0.06, 0.12, 1.4, 0.14, trim);
    putAltBox(fb, yawFace, u, cy + 0.705, 0.06, 1.39, 0.17, 0.18, trim);
    putAltBox(fb, yawFace, u, cy - 0.68, 0.12, 1.48, 0.11, 0.36, altSillCol);
    const gs = 0.85 + wr() * 0.35;
    const gPick = altGlassPalette[Math.floor(wr() * altGlassPalette.length)]!;
    const gCol: V3 = [gPick[0] * gs, gPick[1] * gs, gPick[2] * gs];
    const gp = (uu: number, yy: number, out = 0.022): V3 => fp(fb, uu, yy, out);
    altWinGlass.quad(
      gp(u - 0.525, cy - 0.61),
      gp(u + 0.525, cy - 0.61),
      gp(u + 0.525, cy + 0.61),
      gp(u - 0.525, cy + 0.61),
      [[0, 0], [1, 0], [1, 1], [0, 1]],
      gCol,
    );
    // Einfaches LOD-Fenster (2 Dreiecke) für alle Fassaden; nahe Zellen überdecken es mit der Detailgeometrie.
    // Leuchtende Fenster liegen etwas davor und werden im LOD-Shader nachts warm emittiert.
    const litBright = 0.42 + wr() * 0.3;
    if (lit) {
      bAltFar.quad(
        gp(u - 0.505, cy - 0.59, 0.026),
        gp(u + 0.505, cy - 0.59, 0.026),
        gp(u + 0.505, cy + 0.59, 0.026),
        gp(u - 0.505, cy + 0.59, 0.026),
        [[0.08, 0.09], [0.92, 0.09], [0.92, 0.91], [0.08, 0.91]],
        [litBright, 0.55 * litBright, 0.22 * litBright],
      );
    } else {
      bAltFar.quad(
        gp(u - 0.64, cy - 0.72, 0.012),
        gp(u + 0.64, cy - 0.72, 0.012),
        gp(u + 0.64, cy + 0.78, 0.012),
        gp(u - 0.64, cy + 0.78, 0.012),
        [[0, 0], [1, 0], [1, 1], [0, 1]],
        [gCol[0] * 1.1, gCol[1] * 1.1, gCol[2] * 1.1],
      );
    }
    // Fensterkreuz als echte Sprossen.
    putAltBox(fb, yawFace, u, cy, 0.07, 0.06, 1.23, 0.085, trim);
    putAltBox(fb, yawFace, u, cy + 0.14, 0.07, 1.06, 0.06, 0.085, trim);
    // Vorhänge hinter dem Glas (leicht davor, damit sie sichtbar bleiben).
    if (wr() < 0.26) {
      const cc = rgb(altCurtainCols[Math.floor(wr() * altCurtainCols.length)]!);
      const cwL = 0.2 + wr() * 0.14;
      const cwR = 0.16 + wr() * 0.16;
      putAltClothStrip(fb, u - 0.51, u - 0.51 + cwL, cy - 0.58, cy + 0.58, 0.034, cc);
      putAltClothStrip(fb, u + 0.51 - cwR, u + 0.51, cy - 0.58, cy + 0.58, 0.034, cc);
    }
    // Klappläden: teils flach an der Wand, teils halb geöffnet schräg vor dem Fenster.
    const shutKind = wr();
    if (shutKind < 0.46) {
      for (const s of [-1, 1]) putAltBox(fb, yawFace, u + s * 0.755, cy, 0.052, 0.44, 1.26, 0.055, shutter);
    } else if (shutKind < 0.64) {
      putAltBox(fb, yawFace, u + 0.755, cy, 0.052, 0.44, 1.26, 0.055, shutter);
      const ang = 0.55 + wr() * 0.35;
      const w = 0.44;
      const cu = u - 0.76 + Math.cos(ang) * w * 0.5;
      const cout = 0.06 + Math.sin(ang) * w * 0.5;
      putAltBoxRot(fb, yawFace, cu, cy, cout, w, 1.26, 0.05, shutter, ang);
    }
  };

  // Reiche Altstadt-Fassade: echte Fenster, Sohlbänke, Läden, Blumenkästen, Tür mit Rahmen und Stufen,
  // Schild, Markise, Wandlaterne, Stühle und Tisch. Alles verschmolzen in Detail-Builder.
  // Nachtlicht-Plan pro Haus: 1–3 zusammenhängende Fenster in einer Reihe, andere dunkel.
  const makeAltLights = (
    b: BuildingDef,
    frontFb: FaceBasis,
    faceIndex: number,
    doorU: number,
    sides: Array<{ f: number; fb: FaceBasis }>,
  ): Set<string> => {
    const rng = mulberry32((b.seed % 1000000033) + 98765);
    type W = { f: number; row: number; cy: number; col: number };
    const list: W[] = [];
    const collect = (f: number, fb: FaceBasis, door: number | null) => {
      const usable = Math.floor(Math.max(0, (fb.halfW - 1.05) / 2.55));
      for (let r = 0; r < 6; r += 1) {
        const cy = 1.0 + 0.42 + 0.625 + r * 2.85;
        if (cy + 0.625 + 0.22 > b.h - 0.22) continue;
        for (let c = -usable; c <= usable; c += 1) {
          const u = c * 2.55;
          if (door !== null && cy < 2.6 && Math.abs(u - door) < 0.9) continue;
          list.push({ f, row: r, cy, col: c });
        }
      }
    };
    collect(faceIndex, frontFb, doorU);
    for (const s of sides) collect(s.f, s.fb, null);
    const total = list.length;
    const result = new Set<string>();
    if (total === 0) return result;
    const target = Math.min(3, Math.max(1, Math.round(total * 0.23)));
    const rowsByKey = new Map<string, { f: number; row: number; cy: number; cols: number[] }>();
    for (const w of list) {
      const key = `${w.f}|${w.row}`;
      let row = rowsByKey.get(key);
      if (!row) {
        row = { f: w.f, row: w.row, cy: w.cy, cols: [] };
        rowsByKey.set(key, row);
      }
      row.cols.push(w.col);
    }
    const rows = Array.from(rowsByKey.values());
    for (const r of rows) r.cols.sort((a, b2) => a - b2);
    let runLen = target;
    while (runLen > 0) {
      const candidates: Array<{ r: (typeof rows)[0]; start: number }> = [];
      for (const r of rows) {
        for (let i = 0; i + runLen <= r.cols.length; i += 1) {
          let ok = true;
          for (let k = 1; k < runLen; k += 1) {
            if (r.cols[i + k]! !== r.cols[i + k - 1]! + 1) { ok = false; break; }
          }
          if (ok) candidates.push({ r, start: i });
        }
      }
      if (candidates.length > 0) {
        // v1.4: Leuchtfenster bevorzugt an der sichtbaren Straßenfront (sonst Seitenwand).
        const frontCandidates = candidates.filter((c) => c.r.f === faceIndex);
        const pool = frontCandidates.length > 0 ? frontCandidates : candidates;
        const pick = pool[Math.floor(rng() * pool.length)]!;
        for (let k = 0; k < runLen; k += 1) {
          const c = pick.r.cols[pick.start + k]!;
          result.add(altLightKey(pick.r.f, c * 2.55, pick.r.cy));
        }
        break;
      }
      runLen -= 1;
    }
    return result;
  };

  const addAltFacade = (b: BuildingDef, fb: FaceBasis, faceIndex: number, yawFace: number, lr: () => number, doorU: number, litSet: Set<string>) => {
    const wr = mulberry32((b.seed % 1000000007) + 12345);
    const hw = fb.halfW;
    const putBox = (u: number, y: number, out: number, w: number, h: number, d: number, color: V3) => {
      const p = fp(fb, u, y, out);
      bAltDetail.addBox(w, h, d, p[0], p[1], p[2], yawFace, color);
    };
    const putCloth = (u: number, y: number, out: number, w: number, h: number, d: number, color: V3) => {
      const p = fp(fb, u, y, out);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(p[0], p[1], p[2]), yawQuat(yawFace), new THREE.Vector3(w, h, d));
      bAltCloth.addGeometry(timberUnitGeo, m, color);
    };
    // Dunkle, matte Rahmen (Holz/dunkle Lasur), deutlich dunkler als der Putz.
    const trimChoices = [0x3a3128, 0x46382b, 0x2f3438, 0x3d463d, 0x4a3629, 0x2b2f33];
    const trim = rgb(trimChoices[Math.floor(lr() * trimChoices.length)]!);
    const shutterChoices = [0x4c6b58, 0x6e3b2f, 0x4f5d68, 0x7a5a32, 0x5b4a3a, 0x3f5f63];
    const shutter = rgb(shutterChoices[Math.floor(lr() * shutterChoices.length)]!);
    const sillCol = altSillCol;
    const usable = Math.floor(Math.max(0, (hw - 1.05) / 2.55));
    const rows: number[] = [];
    for (let r = 0; r < 6; r += 1) {
      const cy = 1.0 + 0.42 + 0.625 + r * 2.85;
      if (cy + 0.625 + 0.22 <= b.h - 0.22) rows.push(cy);
    }
    const groundUs: number[] = [];

    for (const cy of rows) {
      for (let c = -usable; c <= usable; c += 1) {
        const u = c * 2.55;
        if (cy < 2.6 && Math.abs(u - doorU) < 0.9) continue;
        if (cy < 2.6) groundUs.push(u);
        addAltWindow(fb, yawFace, u, cy, trim, shutter, wr, litSet.has(altLightKey(faceIndex, u, cy)));
        // Blumenkasten mit Blüten.
        if (lr() < 0.4) {
          const wood = rgb(0x4a3626);
          putBox(u, cy - 0.89, 0.29, 1.0, 0.17, 0.24, wood);
          const flowerCols = [0xb8332e, 0xd36f86, 0xdfc04a, 0xe8e0d0, 0xa9538f];
          for (let k = 0; k < 3; k += 1) {
            putCloth(u - 0.3 + k * 0.3, cy - 0.77 + (k % 2) * 0.03, 0.3, 0.22, 0.18, 0.2, rgb(flowerCols[(k + Math.floor(lr() * 5)) % flowerCols.length]!));
          }
        }
      }
    }

    // Haustür mit Holzrahmen, Füllungen, Klinke und zwei Steinstufen.
    const doorCols = [0x3f5a4a, 0x6b3b2a, 0x3d342a, 0x2f4a58, 0x6f5233, 0x5a3a30];
    const doorCol = rgb(doorCols[Math.floor(lr() * doorCols.length)]!);
    const doorDark: V3 = [doorCol[0] * 0.62, doorCol[1] * 0.62, doorCol[2] * 0.62];
    const doorMid: V3 = [doorCol[0] * 0.82, doorCol[1] * 0.82, doorCol[2] * 0.82];
    putBox(doorU, 1.14, 0.062, 1.02, 2.12, 0.09, doorCol);
    for (const s of [-1, 1]) putBox(doorU + s * 0.6, 1.2, 0.07, 0.15, 2.4, 0.21, trim);
    putBox(doorU, 2.46, 0.085, 1.52, 0.2, 0.26, trim);
    putBox(doorU, 2.62, 0.1, 1.76, 0.12, 0.34, sillCol);
    putBox(doorU, 1.7, 0.112, 0.7, 0.62, 0.03, doorMid);
    putBox(doorU, 0.72, 0.112, 0.7, 0.72, 0.03, doorMid);
    putBox(doorU, 1.15, 0.125, 0.76, 0.07, 0.035, doorDark);
    putBox(doorU + 0.37, 1.18, 0.14, 0.07, 0.16, 0.07, rgb(0xc9a44a));
    // Stufen aus Stein.
    putBox(doorU, 0.07, 0.48, 1.9, 0.14, 1.0, rgb(0x8c877d));
    putBox(doorU, 0.19, 0.33, 1.58, 0.13, 0.72, rgb(0x9b968b));

    // Schild oder Wandlaterne neben der Tür.
    if (lr() < 0.55) {
      const lu = doorU + (doorU > 0 ? -0.92 : 0.92);
      if (Math.abs(lu) < hw - 0.25) {
        putBox(lu, 2.95, 0.18, 0.055, 0.06, 0.36, rgb(0x2a2c2f));
        const p = fp(fb, lu, 2.68, 0.36);
        bLampHeads.addBox(0.24, 0.34, 0.24, p[0], p[1], p[2], yawFace, colorWhite);
        putBox(lu, 2.9, 0.36, 0.3, 0.06, 0.3, rgb(0x2a2c2f));
      }
    }
    if (lr() < 0.34) {
      const su = -Math.sign(doorU || 1) * Math.max(0.6, hw - 0.45);
      if (Math.abs(su - doorU) > 0.95) {
        const arm = fp(fb, su, 3.58, 0.46);
        bAltDetail.addBox(0.055, 0.055, 0.92, arm[0], 3.58, arm[2], yawFace, rgb(0x26282b));
        const boards = [0x5b2f26, 0x2f4a3b, 0x3c4657, 0x6b4a22];
        const boardCol = rgb(boards[Math.floor(lr() * boards.length)]!);
        putBox(su, 3.18, 0.62, 0.06, 0.56, 0.74, boardCol);
        putBox(su, 3.18, 0.66, 0.1, 0.25, 0.25, rgb(0xc7a552));
      }
    }
    // Markise über einem Erdgeschossfenster.
    if (groundUs.length > 0 && lr() < 0.36) {
      const au = groundUs[Math.floor(lr() * groundUs.length)]!;
      const cols: Array<[number, number]> = [[0x9a3b2c, 0xe8dcc4], [0x3d6252, 0xe8dcc4], [0x7a5a2a, 0xe8dcc4], [0x334a66, 0xe8dcc4]];
      const ac = cols[Math.floor(lr() * cols.length)]!;
      const stripes = 5;
      const wA = 1.9;
      for (let k = 0; k < stripes; k += 1) {
        const u0 = au - wA / 2 + (k / stripes) * wA;
        const u1 = au - wA / 2 + ((k + 1) / stripes) * wA;
        bAltCloth.quad(fp(fb, u0, 2.66, 0.04), fp(fb, u1, 2.66, 0.04), fp(fb, u1, 2.3, 0.95), fp(fb, u0, 2.3, 0.95), [[0, 0], [1, 0], [1, 1], [0, 1]], rgb(k % 2 === 0 ? ac[0] : ac[1]));
      }
    }
    // Kleine Sitzgruppe vor manchen Häusern.
    if (lr() < 0.24) {
      const tu = doorU + (doorU > 0 ? -1.55 : 1.55);
      if (Math.abs(tu) < hw - 0.45) {
        const wood = rgb(0x5b4029);
        const metal = rgb(0x2d2f32);
        putBox(tu, 0.72, 0.72, 0.62, 0.06, 0.62, wood);
        putBox(tu, 0.36, 0.72, 0.08, 0.72, 0.08, metal);
        putBox(tu, 0.02, 0.72, 0.42, 0.04, 0.42, metal);
        for (const [cu, backSide] of [[tu - 0.62, -1], [tu + 0.62, 1]] as const) {
          putBox(cu, 0.46, 0.72, 0.42, 0.06, 0.42, wood);
          putBox(cu + backSide * 0.2, 0.74, 0.72, 0.06, 0.5, 0.42, wood);
          for (const lx of [-0.16, 0.16]) {
            for (const lz of [-0.16, 0.16]) putBox(cu + lx, 0.23, 0.72 + lz, 0.045, 0.46, 0.045, metal);
          }
        }
      }
    }
  };

  // Sichtbare Seitenfassade der Altstadt: gleiche echten Fenster, Sohlbänke, Traufe und Fallrohr.
  const addAltSideFacade = (b: BuildingDef, fb: FaceBasis, faceIndex: number, yawFace: number, wr: () => number, litSet: Set<string>) => {
    const hw = fb.halfW;
    const frameCols = [0x3a3128, 0x46382b, 0x2f3438, 0x3d463d, 0x4a3629, 0x2b2f33];
    const shutterCols = [0x4c6b58, 0x6e3b2f, 0x4f5d68, 0x7a5a32, 0x5b4a3a, 0x3f5f63];
    const trim = rgb(frameCols[Math.floor(wr() * frameCols.length)]!);
    const shutter = rgb(shutterCols[Math.floor(wr() * shutterCols.length)]!);
    const usable = Math.floor(Math.max(0, (hw - 1.05) / 2.55));
    for (let r = 0; r < 6; r += 1) {
      const cy = 1.0 + 0.42 + 0.625 + r * 2.85;
      if (cy + 0.625 + 0.22 > b.h - 0.22) continue;
      for (let c = -usable; c <= usable; c += 1) {
        const u = c * 2.55;
        addAltWindow(fb, yawFace, u, cy, trim, shutter, wr, litSet.has(altLightKey(faceIndex, u, cy)));
      }
    }
    // Traufe und Fallrohr auch an der Seitenwand.
    const eave = fp(fb, 0, b.h - 0.02, 0.28);
    bAltDetail.addBox(hw * 2 + 0.3, 0.14, 0.42, eave[0], eave[1], eave[2], yawFace, rgb(0x3a3631));
    const dp = fp(fb, (wr() < 0.5 ? -1 : 1) * (hw - 0.18), b.h / 2 + 0.05, 0.09);
    bAltDetail.addBox(0.085, b.h - 0.12, 0.085, dp[0], dp[1], dp[2], yawFace, rgb(0x444a4d));
  };

  const pointBlocked = (x: number, z: number): boolean => {
    for (const col of colliders) {
      if (x > col.minX + 0.2 && x < col.maxX - 0.2 && z > col.minZ + 0.2 && z < col.maxZ - 0.2) return true;
    }
    return false;
  };
  const altFaceVisible = (fb: FaceBasis): boolean => {
    // Nur wirklich freie Seitenwände (Ecken, Gassen, Platz) bekommen Fenster; schmale Lücken nicht.
    for (const dist of [1.4, 2.2]) {
      const px = fb.cx + fb.nx * dist;
      const pz = fb.cz + fb.nz * dist;
      if (!pointBlocked(px, pz)) return true;
    }
    return false;
  };

  const addWallBox = (
    wb: WallBuilder,
    cx: number,
    cz: number,
    baseY: number,
    w: number,
    d: number,
    h: number,
    rot: number,
    tint: V3,
    seed: number,
    kind: number,
    skip: number,
  ) => {
    for (let f = 0; f < 4; f += 1) {
      const fb = getFace(cx, cz, w, d, rot, f);
      const meta: WallMeta = { seed, kind, skipGround: skip, halfW: fb.halfW, height: h };
      const a = fp(fb, -fb.halfW, baseY, 0);
      const b = fp(fb, fb.halfW, baseY, 0);
      const c = fp(fb, fb.halfW, baseY + h, 0);
      const dd = fp(fb, -fb.halfW, baseY + h, 0);
      wb.addQuad(a, b, c, dd, [[-fb.halfW, 0], [fb.halfW, 0], [fb.halfW, h], [-fb.halfW, h]], tint, meta);
    }
  };

  for (let bi = 0; bi < buildings.length; bi += 1) {
    const b = buildings[bi]!;
    const plan = plans[bi]!;
    const lr = plan.lr;
    const isHouseLike = b.kind === 'house' || b.kind === 'town';
    const wb = wallB[b.wall];
    const skipGround = plan.shops ? 1 : 0;
    const metaKind = isHouseLike ? 0 : 1;
    const frontFb = getFace(b.x, b.z, b.w, b.d, b.rot, plan.face);
    const altDoor = b.district === 'altstadt' && isHouseLike ? altDoorUFor(frontFb.halfW, b.seed) : 999;

    // Wände
    for (let f = 0; f < 4; f += 1) {
      const fb = getFace(b.x, b.z, b.w, b.d, b.rot, f);
      const isAlt = b.district === 'altstadt';
      const meta: WallMeta = {
        seed: b.seed,
        kind: metaKind,
        skipGround,
        halfW: fb.halfW,
        height: b.h,
        doorU: f === plan.face ? altDoor : undefined,
        plain: isAlt ? 1 : 0,
      };
      // Seitenwände der Altstadt bekommen eine dunklere, verwitterte Materialvariante.
      const sideTint: V3 = isAlt && f !== plan.face ? [b.tint[0] * 0.9, b.tint[1] * 0.86, b.tint[2] * 0.8] : b.tint;
      const a = fp(fb, -fb.halfW, 0, 0);
      const b2 = fp(fb, fb.halfW, 0, 0);
      const c = fp(fb, fb.halfW, b.h, 0);
      const dd = fp(fb, -fb.halfW, b.h, 0);
      wb.addQuad(a, b2, c, dd, [[-fb.halfW, 0], [fb.halfW, 0], [fb.halfW, b.h], [-fb.halfW, b.h]], sideTint, meta);
    }

    // Dach
    if (isHouseLike) {
      const roofH = 1.9 + lr() * 1.2;
      const ridgeSwap = lr() < 0.35;
      const rw = ridgeSwap ? b.d : b.w;
      const rd = ridgeSwap ? b.w : b.d;
      const roofGeo = roofGeometry(rw, rd, roofH, 0.45);
      tmpMatrix.compose(new THREE.Vector3(b.x, b.h, b.z), yawQuat(b.rot + (ridgeSwap ? Math.PI / 2 : 0)), new THREE.Vector3(1, 1, 1));
      bPitchedRoofs.addGeometry(roofGeo, tmpMatrix, rgb(roofTints[Math.floor(lr() * roofTints.length)]!));
      roofGeo.dispose();
      // Firstziegel als dunkle Terrakotta-Leiste auf dem Dachfirst (mit kurzen Fugenabschnitten).
      const ridgeYaw = b.rot + (ridgeSwap ? Math.PI / 2 : 0);
      bFlatRoofs.addBox(rw + 0.92, 0.15, 0.26, b.x, b.h + roofH + 0.03, b.z, ridgeYaw, rgb(0x7d5140));
      if (lr() < 0.62) {
        const [cx, cz] = rotatePoint(b.x, b.z, b.w * 0.2, (lr() * 2 - 1) * b.d * 0.14, b.rot);
        bFlatRoofs.addBox(0.72, 1.9, 0.72, cx, b.h + roofH * 0.66 + 0.55, cz, b.rot, rgb(0x7a5a4a));
      }
      // Altstadt: Traufe mit Rinne und teils ein Fallrohr an der Fassade.
      if (b.district === 'altstadt') {
        const eave = fp(frontFb, 0, b.h - 0.02, 0.3);
        const fyaw = yawOfFace(frontFb);
        bAltDetail.addBox(frontFb.halfW * 2 + 0.5, 0.15, 0.44, eave[0], eave[1], eave[2], fyaw, rgb(0x3a3631));
        if (lr() < 0.62) {
          const side = lr() < 0.5 ? -1 : 1;
          const dp = fp(frontFb, side * (frontFb.halfW - 0.2), b.h / 2 + 0.05, 0.09);
          bAltDetail.addBox(0.09, b.h - 0.12, 0.09, dp[0], dp[1], dp[2], fyaw, rgb(0x444a4d));
        }
      }
    } else {
      const flatTint: V3 = [0.2 + lr() * 0.05, 0.21 + lr() * 0.05, 0.23 + lr() * 0.05];
      bFlatRoofs.addBox(b.w + 0.5, 0.45, b.d + 0.5, b.x, b.h + 0.22, b.z, b.rot, flatTint);
      if (b.kind === 'tower' || lr() < 0.42) {
        const pw = b.w * 0.34;
        const pd = b.d * 0.34;
        const ph = 2.5 + lr() * 1.9;
        const [px, pz] = rotatePoint(b.x, b.z, (lr() - 0.5) * b.w * 0.22, (lr() - 0.5) * b.d * 0.22, b.rot);
        addWallBox(wb, px, pz, b.h + 0.45, pw, pd, ph, b.rot, b.tint, b.seed + 7, 0, 1);
        bFlatRoofs.addBox(pw + 0.35, 0.26, pd + 0.35, px, b.h + 0.45 + ph + 0.13, pz, b.rot, flatTint);
        if (b.kind === 'tower') {
          bShopTrim.addBox(0.07, 4.6, 0.07, px, b.h + 0.45 + ph + 2.3, pz, 0, [0.25, 0.26, 0.28]);
        }
      }
    }

    const fb = frontFb;
    const yawFace = yawOfFace(fb);

    // Fachwerk-Anmutung: waagerechte Balken, senkrechte Pfosten und schräge Streben.
    if (b.fachwerk) {
      const hw = fb.halfW;
      const midY = Math.min(2.95, b.h * 0.44);
      addBeam(fb, yawFace, 0, 0.2, hw * 2 - 0.06, 0, 0.24);
      addBeam(fb, yawFace, 0, midY, hw * 2 - 0.06, 0, 0.17);
      addBeam(fb, yawFace, 0, b.h - 0.24, hw * 2 - 0.06, 0, 0.2);
      const bays = Math.max(2, Math.round((hw * 2 - 0.5) / 1.55));
      const bayW = (hw * 2 - 0.5) / bays;
      const topY = b.h - 0.3;
      for (let i = 0; i <= bays; i += 1) {
        const u = -hw + 0.25 + i * bayW;
        addBeam(fb, yawFace, u, b.h / 2, b.h - 0.45, Math.PI / 2, 0.13);
      }
      for (let i = 0; i < bays; i += 1) {
        const uc = -hw + 0.25 + (i + 0.5) * bayW;
        if (i % 2 === 0) {
          const dy = midY - 0.32;
          addBeam(fb, yawFace, uc, (0.28 + midY) / 2, Math.hypot(bayW, dy), Math.atan2(dy, bayW), 0.12);
        }
        const dy2 = topY - midY - 0.12;
        if (i % 2 === 1 || bays < 4) {
          addBeam(fb, yawFace, uc, (midY + topY) / 2, Math.hypot(bayW, dy2), -Math.atan2(dy2, bayW), 0.115);
        }
      }
    }

    // Ladenfronten
    if (plan.shops) {
      const palette = awningColors[Math.floor(lr() * awningColors.length)]!;
      for (const unit of plan.shops.units) {
        const uL = unit.u - unit.width / 2 + 0.28;
        const uR = unit.u + unit.width / 2 - 0.28;
        // Schaufenster (Spiegelung) und abends beleuchtete Fläche
        bShopGlass.quad(fp(fb, uL, 0.58, 0.045), fp(fb, uR, 0.58, 0.045), fp(fb, uR, 2.42, 0.045), fp(fb, uL, 2.42, 0.045), [[0, 0], [1, 0], [1, 1], [0, 1]]);
        bShopLit.quad(fp(fb, uL, 0.58, 0.06), fp(fb, uR, 0.58, 0.06), fp(fb, uR, 2.42, 0.06), fp(fb, uL, 2.42, 0.06), [[0, 0], [1, 0], [1, 1], [0, 1]], unit.colors);
        // Rahmen, Fensterbank und senkrechte Sprossen (brechen die Fläche auf)
        const mid = (uL + uR) / 2;
        const spanW = uR - uL;
        const pMid = fp(fb, mid, 1.5, 0.055);
        bShopTrim.addBox(spanW + 0.22, 0.1, 0.09, pMid[0], 0.52, pMid[2], yawFace, colorWhite);
        bShopTrim.addBox(spanW + 0.22, 0.08, 0.09, pMid[0], 2.46, pMid[2], yawFace, colorWhite);
        bShopTrim.addBox(0.1, 1.9, 0.08, fp(fb, uL - 0.05, 1.5, 0.055)[0], 1.5, fp(fb, uL - 0.05, 1.5, 0.055)[2], yawFace, colorWhite);
        bShopTrim.addBox(0.1, 1.9, 0.08, fp(fb, uR + 0.05, 1.5, 0.055)[0], 1.5, fp(fb, uR + 0.05, 1.5, 0.055)[2], yawFace, colorWhite);
        for (const frac of [1 / 3, 2 / 3]) {
          const mullion = fp(fb, uL + spanW * frac, 1.5, 0.075);
          bShopTrim.addBox(0.075, 1.9, 0.06, mullion[0], 1.5, mullion[2], yawFace, colorWhite);
        }
        // Markise mit Streifen
        if (unit.awning) {
          const a0 = rgb(palette[0]);
          const a1 = rgb(palette[1]);
          const stripes = 6;
          const wAv = unit.width + 0.12;
          for (let k = 0; k < stripes; k += 1) {
            const s0 = unit.u - wAv / 2 + (k / stripes) * wAv;
            const s1 = unit.u - wAv / 2 + ((k + 1) / stripes) * wAv;
            bAwnings.quad(fp(fb, s0, 2.52, 0.05), fp(fb, s1, 2.52, 0.05), fp(fb, s1, 2.18, 1.0), fp(fb, s0, 2.18, 1.0), [[0, 0], [1, 0], [1, 1], [0, 1]], k % 2 === 0 ? a0 : a1);
          }
        }
        // Werbeschild aus dem Atlas (Text nicht gespiegelt)
        const sw = Math.min(unit.width - 0.5, 2.7);
        const word = unit.word;
        const col = word % 4;
        const row = Math.floor(word / 4);
        const u0 = col / 4;
        const u1 = (col + 1) / 4;
        const v0 = 1 - (row + 1) / 2;
        const v1 = 1 - row / 2;
        bSigns.quad(
          fp(fb, unit.u - sw / 2, 2.86, 0.085),
          fp(fb, unit.u + sw / 2, 2.86, 0.085),
          fp(fb, unit.u + sw / 2, 3.46, 0.085),
          fp(fb, unit.u - sw / 2, 3.46, 0.085),
          [[u0, v0], [u1, v0], [u1, v1], [u0, v1]],
        );
      }
    } else if (b.district === 'altstadt' && isHouseLike) {
      // Fenster-Detail nur in der nahen LOD-Zelle; weite Häuser nutzen das einfache 2-Dreiecke-Fenster.
      const cell = altCells[altCellIndex(b.x, b.z)]!;
      altWinDetail = cell.detail;
      altWinGlass = cell.glass;
      // Sichtbare Seitenwände (Ecken, Gassen, Platz) mit Fenstern, Traufe und Fallrohr.
      const sides: Array<{ f: number; fb: FaceBasis }> = [];
      for (let sf = 0; sf < 4; sf += 1) {
        if (sf === plan.face) continue;
        const sfb = getFace(b.x, b.z, b.w, b.d, b.rot, sf);
        if (altFaceVisible(sfb)) sides.push({ f: sf, fb: sfb });
      }
      const litSet = makeAltLights(b, fb, plan.face, altDoor, sides);
      addAltFacade(b, fb, plan.face, yawFace, lr, altDoor, litSet);
      const sideRng = mulberry32((b.seed % 1000000033) + 54321);
      for (const s of sides) addAltSideFacade(b, s.fb, s.f, yawOfFace(s.fb), sideRng, litSet);
    } else {
      // Haustür + Stufe
      const doorU = (lr() * 2 - 1) * Math.max(0.3, fb.halfW - 1.5);
      bAltDetail.quad(fp(fb, doorU - 0.52, 0.06, 0.05), fp(fb, doorU + 0.52, 0.06, 0.05), fp(fb, doorU + 0.52, 2.2, 0.05), fp(fb, doorU - 0.52, 2.2, 0.05), [[0, 0], [1, 0], [1, 1], [0, 1]], rgb(0x2a2018));
      const sp = fp(fb, doorU, 0.08, 0.5);
      bAltDetail.addBox(1.55, 0.16, 0.8, sp[0], 0.08, sp[2], yawFace, rgb(0x9d998f));
    }

    // Balkone an Blöcken mit Straßennähe
    if (!isHouseLike && plan.gap < 18) {
      const floors = Math.floor((b.h - 1.5 - 0.4) / 3.25);
      for (let f = 1; f <= Math.min(floors - 1, 3); f += 1) {
        if (lr() > 0.55) continue;
        const y = 1.5 + f * 3.25 + 0.05;
        const k = Math.round(((lr() * 2 - 1) * (fb.halfW - 2.2)) / 3.05);
        const u = k * 3.05;
        if (Math.abs(u) + 1.3 > fb.halfW - 0.3) continue;
        const slab = fp(fb, u, y, 0.52);
        bAltDetail.addBox(2.1, 0.12, 1.05, slab[0], y, slab[2], yawFace, rgb(0xa5a198));
        const railFront = fp(fb, u, y + 0.48, 1.0);
        bShopTrim.addBox(2.1, 0.85, 0.05, railFront[0], y + 0.48, railFront[2], yawFace, colorWhite);
        for (const s of [-1, 1]) {
          const railSide = fp(fb, u + s * 1.02, y + 0.48, 0.52);
          bShopTrim.addBox(0.05, 0.85, 0.98, railSide[0], y + 0.48, railSide[2], yawFace, colorWhite);
        }
      }
    }
  }

  // ---------- Bäume, Büsche und Park ----------
  const foliageGeo = keep(
    (() => {
      const fbld = new Builder();
      for (let i = 0; i < 3; i += 1) {
        const plane = new THREE.PlaneGeometry(1, 1);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(0, 0, 0),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (i * Math.PI) / 3, 0)),
          new THREE.Vector3(1, 1, 1),
        );
        fbld.addGeometry(plane, m, colorWhite);
        plane.dispose();
      }
      return fbld.build();
    })(),
  );
  const trunkGeo = keep(new THREE.CylinderGeometry(0.13, 0.24, 3.8, 6).translate(0, 1.9, 0));

  const cityTrees: Array<{ x: number; z: number; s: number; tint: V3 }> = [];
  const addTree = (x: number, z: number, scale: number) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), yawQuat(rng() * Math.PI * 2), new THREE.Vector3(scale, scale, scale));
    bTrunks.addGeometry(trunkGeo, m, colorWhite);
    const tint: V3 = [0.8 + rng() * 0.24, 0.86 + rng() * 0.18, 0.74 + rng() * 0.2];
    cityTrees.push({ x, z, s: scale, tint });
  };
  const addBush = (x: number, z: number, scale: number) => {
    const tint: V3 = [0.78 + rng() * 0.2, 0.84 + rng() * 0.16, 0.72 + rng() * 0.2];
    tmpMatrix.compose(new THREE.Vector3(x, 0.55 * scale, z), yawQuat(rng() * Math.PI * 2), new THREE.Vector3(2.1 * scale, 1.3 * scale, 2.1 * scale));
    bFoliage.addGeometry(foliageGeo, tmpMatrix, tint);
  };

  const propFree = (x: number, z: number, r: number): boolean => {
    if (Math.hypot(x, z) > 386) return false;
    if (inBergReserved(x, z, r + 2)) return false;
    if (inStuntReserved(x, z, r + 2)) return false;
    if (nearestOnTrack(x, z).dist < ROAD_HALF_WIDTH + KERB_WIDTH + 1.4 + r) return false;
    if (nearSideRoad(x, z, r + 0.6)) return false;
    if (inPlaza(x, z, 0.4 + r)) return false;
    if (Math.hypot(x - PARK.x, z - PARK.z) < PARK.radius + r) return false;
    for (const lot of PARKING_LOTS) {
      if (x > lot.x - lot.w / 2 - r && x < lot.x + lot.w / 2 + r && z > lot.z - lot.d / 2 - r && z < lot.z + lot.d / 2 + r) return false;
    }
    if (inDealerArea(x, z, r)) return false;
    if (inWorkshopArea(x, z, r)) return false;
    if (inDistrictReserved(x, z, r + 1.2)) return false;
    for (const col of colliders) {
      if (x > col.minX - r && x < col.maxX + r && z > col.minZ - r && z < col.maxZ + r) return false;
    }
    return true;
  };

  // Bäume an der Runde
  let treeIdx = 0;
  for (let s = 12; s < TRACK_PATH.length; s += 13) {
    if (inJunction(s, 4)) {
      treeIdx += 1;
      continue;
    }
    const side = treeIdx % 2 === 0 ? -1 : 1;
    const lateral = side * (ROAD_HALF_WIDTH + KERB_WIDTH + 3.6 + rng() * 4.4);
    const p = pointAtDistance(s);
    const x = p.x + p.nx * lateral;
    const z = p.z + p.nz * lateral;
    if (propFree(x, z, 1.4)) {
      addTree(x, z, 0.85 + rng() * 0.5);
      if (rng() < 0.4) addBush(x + (rng() - 0.5) * 3, z + (rng() - 0.5) * 3, 0.7 + rng() * 0.4);
    }
    treeIdx += 1;
  }
  // Bäume zwischen den Häusern (grüne Innenhöfe)
  for (let k = 0; k < 130; k += 1) {
    const x = (rng() * 2 - 1) * 350;
    const z = (rng() * 2 - 1) * 350;
    if (!propFree(x, z, 1.6)) continue;
    addTree(x, z, 0.8 + rng() * 0.55);
  }
  // Allee: Bäume auf beiden Gehwegen
  for (let along = 13; along < ALLEE.length - 7; along += 9.5) {
    for (const side of [-1, 1]) {
      const lat = side * (ALLEE.halfWidth + ALLEE.sidewalk + 1.3);
      const [x, z] = sidePoint(ALLEE, along, lat);
      if (inPlaza(x, z, 1.2)) continue;
      addTree(x, z, 1.12 + rng() * 0.24);
      if (rng() < 0.7) {
        const [bx, bz] = sidePoint(ALLEE, along + 4.7, side * (ALLEE.halfWidth + ALLEE.sidewalk + 1.1));
        if (!nearSideRoad(bx, bz, 0)) addBush(bx, bz, 0.8 + rng() * 0.3);
      }
    }
  }
  // Bäume und Büsche rund um den Platz (Eingänge frei lassen)
  {
    const entranceA = Math.atan2(1, 0); // Allee von +Z
    const entranceB = Math.atan2(ALLEE.dz * -1, ALLEE.dx * -1); // Diagonale
    const nearEntrance = (a: number) => {
      const d1 = Math.abs(Math.atan2(Math.sin(a - entranceA), Math.cos(a - entranceA)));
      const d2 = Math.abs(Math.atan2(Math.sin(a - entranceB), Math.cos(a - entranceB)));
      // Diagonale kommt aus -X/-Z-Richtung
      const diag = Math.atan2(-0.64, -0.78);
      const d3 = Math.abs(Math.atan2(Math.sin(a - diag), Math.cos(a - diag)));
      return d1 < 0.42 || d2 < 0.42 || d3 < 0.42;
    };
    for (let deg = 0; deg < 360; deg += 24) {
      const a = (deg * Math.PI) / 180;
      if (nearEntrance(a)) continue;
      const x = PLAZA.x + Math.cos(a) * (PLAZA.radius + 3.2);
      const z = PLAZA.z + Math.sin(a) * (PLAZA.radius + 3.2);
      if (propFree(x, z, 1.2) || Math.hypot(x - PLAZA.x, z - PLAZA.z) > PLAZA.radius + 1.6) addTree(x, z, 1.0 + rng() * 0.3);
      const bx = PLAZA.x + Math.cos(a + 0.21) * (PLAZA.radius + 1.9);
      const bz = PLAZA.z + Math.sin(a + 0.21) * (PLAZA.radius + 1.9);
      addBush(bx, bz, 0.85 + rng() * 0.3);
    }
  }
  // Park: Wege, Bäume, Büsche, Bänke
  const addBench = (x: number, z: number, yaw: number) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const local = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
    const p1 = local(0, 0.03);
    bBenches.addBox(1.75, 0.07, 0.48, p1[0], 0.46, p1[1], yaw, colorWhite);
    const p2 = local(0, -0.22);
    bBenches.addBox(1.75, 0.44, 0.06, p2[0], 0.74, p2[1], yaw, colorWhite);
    for (const sx of [-0.7, 0.7]) {
      const p3 = local(sx, 0);
      bShopTrim.addBox(0.08, 0.46, 0.44, p3[0], 0.23, p3[1], yaw, colorWhite);
    }
  };
  {
    const pathW = 1.3;
    for (const horizontal of [true, false]) {
      const p0: [number, number] = horizontal
        ? [PARK.x - Math.sqrt(PARK.radius ** 2 - pathW ** 2), PARK.z - pathW]
        : [PARK.x - pathW, PARK.z - Math.sqrt(PARK.radius ** 2 - pathW ** 2)];
      const p1: [number, number] = horizontal
        ? [PARK.x + Math.sqrt(PARK.radius ** 2 - pathW ** 2), PARK.z - pathW]
        : [PARK.x - pathW, PARK.z + Math.sqrt(PARK.radius ** 2 - pathW ** 2)];
      const p2: [number, number] = horizontal
        ? [PARK.x + Math.sqrt(PARK.radius ** 2 - pathW ** 2), PARK.z + pathW]
        : [PARK.x + pathW, PARK.z + Math.sqrt(PARK.radius ** 2 - pathW ** 2)];
      const p3: [number, number] = horizontal
        ? [PARK.x - Math.sqrt(PARK.radius ** 2 - pathW ** 2), PARK.z + pathW]
        : [PARK.x + pathW, PARK.z - Math.sqrt(PARK.radius ** 2 - pathW ** 2)];
      bConcrete.groundQuad(p0, p1, p2, p3, 0.018, [[0, 0], [4, 0], [4, 4], [0, 4]]);
    }
    let parkTrees = 0;
    for (let attempt = 0; attempt < 220 && parkTrees < 26; attempt += 1) {
      const a = rng() * Math.PI * 2;
      const rr = 4 + rng() * (PARK.radius - 5.5);
      const dx = Math.cos(a) * rr;
      const dz = Math.sin(a) * rr;
      if (Math.abs(dx) < 3.0 || Math.abs(dz) < 3.0) continue;
      addTree(PARK.x + dx, PARK.z + dz, 0.95 + rng() * 0.4);
      parkTrees += 1;
    }
    for (let i = 0; i < 30; i += 1) {
      const a = rng() * Math.PI * 2;
      const rr = 6 + rng() * (PARK.radius - 3);
      const dx = Math.cos(a) * rr;
      const dz = Math.sin(a) * rr;
      if (Math.abs(dx) < 2.6 || Math.abs(dz) < 2.6) continue;
      addBush(PARK.x + dx, PARK.z + dz, 0.75 + rng() * 0.45);
    }
    for (const deg of [45, 135, 225, 315]) {
      const a = (deg * Math.PI) / 180;
      const bx = PARK.x + Math.cos(a) * 14;
      const bz = PARK.z + Math.sin(a) * 14;
      addBench(bx, bz, Math.atan2(PARK.x - bx, PARK.z - bz));
    }
  }
  // Bänke und Büsche am Platz
  for (const deg of [8, 50, 126, 166, 250, 292]) {
    const a = (deg * Math.PI) / 180;
    const bx = PLAZA.x + Math.cos(a) * (PLAZA.radius - 3.8);
    const bz = PLAZA.z + Math.sin(a) * (PLAZA.radius - 3.8);
    addBench(bx, bz, Math.atan2(PLAZA.x - bx, PLAZA.z - bz));
  }
  for (const deg of [0, 24, 48, 120, 144, 168, 192, 240, 264, 288, 312, 336]) {
    const a = (deg * Math.PI) / 180;
    addBush(PLAZA.x + Math.cos(a) * (PLAZA.radius - 0.9), PLAZA.z + Math.sin(a) * (PLAZA.radius - 0.9), 0.72 + rng() * 0.24);
  }
  // Bänke an der Allee
  for (const along of [46, 84]) {
    const [bx, bz] = sidePoint(ALLEE, along, ALLEE.halfWidth + ALLEE.sidewalk - 1.3);
    addBench(bx, bz, Math.atan2(-ALLEE.dx * 0.6, -ALLEE.dz * 1) + Math.PI * 0.0);
    const [bx2, bz2] = sidePoint(ALLEE, along + 16, -(ALLEE.halfWidth + ALLEE.sidewalk - 1.3));
    addBench(bx2, bz2, Math.atan2(ALLEE.dx, ALLEE.dz));
  }

  // Mülleimer (dunkle Zylinder, Teil des Trim-Materials)
  const binGeo = new THREE.CylinderGeometry(0.25, 0.21, 0.82, 8).translate(0, 0.41, 0);
  const addBin = (x: number, z: number) => {
    tmpMatrix.compose(new THREE.Vector3(x, 0.02, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    bShopTrim.addGeometry(binGeo, tmpMatrix, colorWhite);
  };
  for (const deg of [28, 108, 206, 334]) {
    const a = (deg * Math.PI) / 180;
    addBin(PLAZA.x + Math.cos(a) * (PLAZA.radius - 2.8), PLAZA.z + Math.sin(a) * (PLAZA.radius - 2.8));
  }
  for (const deg of [0, 120, 240]) {
    const a = (deg * Math.PI) / 180;
    addBin(PARK.x + Math.cos(a) * 12, PARK.z + Math.sin(a) * 12);
  }
  for (const along of [30, 70, 106]) {
    const [bx, bz] = sidePoint(ALLEE, along, -(ALLEE.halfWidth + ALLEE.sidewalk - 0.9));
    addBin(bx, bz);
  }

  // ---------- Laternen (verschmolzen, Lichtkegel als Fake) ----------
  const poleGeo = keep(new THREE.CylinderGeometry(0.07, 0.115, 7.2, 7));
  const armGeo = keep(new THREE.BoxGeometry(3.0, 0.085, 0.085));
  const headGeo = keep(new THREE.BoxGeometry(0.66, 0.12, 0.28));
  const poolUnitGeo = keep(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2));
  const coneGeo = keep(new THREE.CylinderGeometry(0.14, 1.95, 7.0, 14, 1, true));
  const addLamp = (x: number, z: number, towardX: number, towardZ: number) => {
    const dx = towardX - x;
    const dz = towardZ - z;
    const len = Math.hypot(dx, dz) || 1;
    const dirX = dx / len;
    const dirZ = dz / len;
    const armYaw = Math.atan2(-dirZ, dirX);
    tmpMatrix.compose(new THREE.Vector3(x, 3.6 + KERB_HEIGHT, z), new THREE.Quaternion(), new THREE.Vector3(1.2, 1, 1.2));
    bLampMetal.addGeometry(poleGeo, tmpMatrix, colorWhite);
    tmpMatrix.compose(new THREE.Vector3(x + dirX * 1.5, 7.15 + KERB_HEIGHT, z + dirZ * 1.5), yawQuat(armYaw), new THREE.Vector3(1, 1, 1));
    bLampMetal.addGeometry(armGeo, tmpMatrix, colorWhite);
    const hx = x + dirX * 2.85;
    const hz = z + dirZ * 2.85;
    tmpMatrix.compose(new THREE.Vector3(hx, 7.08 + KERB_HEIGHT, hz), yawQuat(armYaw), new THREE.Vector3(1, 1, 1));
    bLampHeads.addGeometry(headGeo, tmpMatrix, colorWhite);
    tmpMatrix.compose(new THREE.Vector3(hx - dirX * 1.2, 0.13, hz - dirZ * 1.2), new THREE.Quaternion(), new THREE.Vector3(8.6, 1, 8.6));
    bLampPools.addGeometry(poolUnitGeo, tmpMatrix, colorWhite);
    tmpMatrix.compose(new THREE.Vector3(hx, 7.06 + KERB_HEIGHT - 3.53, hz), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    bLampCones.addGeometry(coneGeo, tmpMatrix, colorWhite);
  };
  let lampIndex = 0;
  for (let s = 6; s < TRACK_PATH.length; s += 29) {
    if (inJunction(s, 5.5)) {
      lampIndex += 1;
      continue;
    }
    const p = pointAtDistance(s);
    const side = lampIndex % 2 === 0 ? 1 : -1;
    const lateral = side * (ROAD_HALF_WIDTH + KERB_WIDTH + 0.35);
    const px = p.x + p.nx * lateral;
    const pz = p.z + p.nz * lateral;
    addLamp(px, pz, p.x, p.z);
    lampIndex += 1;
  }
  for (let along = 12; along < ALLEE.length - 5; along += 17) {
    const side = Math.round(along / 17) % 2 === 0 ? 1 : -1;
    const [lx, lz] = sidePoint(ALLEE, along, side * (ALLEE.halfWidth + ALLEE.sidewalk - 0.35));
    const [tx, tz] = sidePoint(ALLEE, along, 0);
    addLamp(lx, lz, tx, tz);
  }
  for (const road of SIDE_ROADS.slice(1)) {
    for (let along = 16; along < road.length - 6; along += 27) {
      const side = Math.round(along / 27) % 2 === 0 ? 1 : -1;
      const [lx, lz] = sidePoint(road, along, side * (road.halfWidth + road.sidewalk - 0.35));
      const [tx, tz] = sidePoint(road, along, 0);
      addLamp(lx, lz, tx, tz);
    }
  }
  {
    for (const deg of [30, 150, 250, 320]) {
      const a = (deg * Math.PI) / 180;
      const lx = PLAZA.x + Math.cos(a) * (PLAZA.radius - 1.7);
      const lz = PLAZA.z + Math.sin(a) * (PLAZA.radius - 1.7);
      addLamp(lx, lz, PLAZA.x, PLAZA.z);
    }
    for (const [ox, oz] of [[-16, 4], [14, -6]]) addLamp(PARK.x + ox, PARK.z + oz, PARK.x, PARK.z);
    // Hafen: Laternen an der Kaistraße und im Hof.
    for (const z of [92, 116, 140, 162]) addLamp(327.3, z, 322, z);
    for (const z of [100, 156]) addLamp(266.7, z, 272, z);
    addLamp(288, 82.6, 288, 88);
    addLamp(288, 175.4, 288, 170);
    // Altstadt: Laternen am Platz und in den Gassen.
    for (const deg of [42, 138, 222, 318]) {
      const a = (deg * Math.PI) / 180;
      const lx = ALTSTADT_SQUARE.x + Math.cos(a) * 11.6;
      const lz = ALTSTADT_SQUARE.z + Math.sin(a) * 11.6;
      addLamp(lx, lz, ALTSTADT_SQUARE.x, ALTSTADT_SQUARE.z);
    }
    for (const [lx, lz, tx, tz] of [
      [-366.2, -26, -370, -26], [-366.2, 44, -370, 44], [-297.8, -26, -294, -26], [-297.8, 44, -294, 44],
    ]) addLamp(lx, lz, tx, tz);
  }

  // ---------- Leitplanke auf freien Außenabschnitten ----------
  {
    const outerLatAt = (s: number): { x: number; z: number; yaw: number; ok: boolean } => {
      const p = pointAtDistance(s);
      const sign = p.nx * p.x + p.nz * p.z >= 0 ? 1 : -1;
      const lat = sign * (ROAD_HALF_WIDTH + KERB_WIDTH + 0.85);
      const x = p.x + p.nx * lat;
      const z = p.z + p.nz * lat;
      let ok = !inJunction(s, 2) && !nearSideRoad(x, z, 2.5);
      if (inDealerArea(x, z, 14)) ok = false;
      if (inWorkshopArea(x, z, 14)) ok = false;
      if (Math.hypot(x, z) > 398) ok = false;
      if (ok) {
        for (const col of colliders) {
          if (x > col.minX - 16 && x < col.maxX + 16 && z > col.minZ - 16 && z < col.maxZ + 16) {
            ok = false;
            break;
          }
        }
      }
      return { x, z, yaw: Math.atan2(p.tx, p.tz), ok };
    };
    let prev: { x: number; z: number; ok: boolean } | null = null;
    const stepS = 2.6;
    for (let s = 0; s <= TRACK_PATH.length + 0.01; s += stepS) {
      const cur = outerLatAt(s % TRACK_PATH.length);
      if (cur.ok && prev && prev.ok) {
        for (const [y0, y1] of [[0.32, 0.48], [0.54, 0.72]]) {
          bGuardrail.quad(
            [prev.x, y0, prev.z],
            [cur.x, y0, cur.z],
            [cur.x, y1, cur.z],
            [prev.x, y1, prev.z],
            [[0, 0], [1, 0], [1, 1], [0, 1]],
          );
        }
      }
      if (cur.ok) {
        bGuardrail.addBox(0.09, 0.64, 0.11, cur.x, 0.34, cur.z, cur.yaw, [0.7, 0.72, 0.75]);
      }
      prev = cur;
    }
  }

  // Hügel und Berge kommen seit v1.9 aus der Landschaft (game/landscape.ts).

  // ---------- Alles zu Meshes machen ----------
  const addBuilt = (builder: Builder | WallBuilder, material: THREE.Material, name: string, opts: { cast?: boolean; receive?: boolean; order?: number } = {}): THREE.Mesh | null => {
    if (builder.count === 0) return null;
    const geo = keep(builder.build());
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    mesh.castShadow = opts.cast ?? false;
    mesh.receiveShadow = opts.receive ?? true;
    if (opts.order !== undefined) mesh.renderOrder = opts.order;
    group.add(mesh);
    return mesh;
  };

  addBuilt(bAsphalt, asphaltMat, 'side-asphalt', { cast: false, receive: true, order: 0 });
  addBuilt(bConcrete, concreteMat, 'sidewalks', { cast: false, receive: true });
  addBuilt(bCurb, curbMat, 'kerb-faces', { cast: false, receive: false });
  addBuilt(bSand, sandMat, 'sand-shoulder', { cast: false, receive: true, order: -1 });
  addBuilt(bLampMetal, lampMetalMat, 'lamp-metal', { cast: false, receive: false });
  addBuilt(bLampHeads, lampHeadMat, 'lamp-heads', { cast: false, receive: false });
  const poolsMesh = addBuilt(bLampPools, poolMat, 'lamp-pools', { cast: false, receive: false, order: 3 });
  if (poolsMesh) poolsMesh.visible = false;
  const conesMesh = addBuilt(bLampCones, coneMat, 'lamp-cones', { cast: false, receive: false, order: 4 });
  if (conesMesh) conesMesh.visible = false;
  addBuilt(bFountain, stoneMat, 'fountain', { cast: false, receive: true });
  addBuilt(bAltFountain, altFountainStoneMat, 'altstadt-brunnen', { cast: false, receive: true });
  addBuilt(bCobble, cobbleMat, 'altstadt-pflaster', { cast: false, receive: true });
  addBuilt(bTimber, timberMat, 'fachwerk-und-schilder-pfosten', { cast: false, receive: true });
  addBuilt(bAltDetail, altDetailMat, 'altstadt-details', { cast: false, receive: true });
  addBuilt(bAltCloth, altClothMat, 'altstadt-stoffe', { cast: false, receive: true });
  addBuilt(bAltGlass, altGlassMat, 'altstadt-glas', { cast: false, receive: false });
  addBuilt(bAltFar, altFarMat, 'altstadt-fenster-lod', { cast: false, receive: false });
  // Nachtlichter stecken im LOD-Fenster-Mesh (ein Draw-Call, emissiv ab Abend/Nacht).
  const altCellMeshes: Array<{ cx: number; cz: number; meshes: THREE.Mesh[]; near: boolean }> = [];
  for (const cell of altCells) {
    const meshes: THREE.Mesh[] = [];
    const dm = addBuilt(cell.detail, altDetailMat, 'altstadt-fenster-detail', { cast: false, receive: true });
    if (dm) meshes.push(dm);
    const gm = addBuilt(cell.glass, altGlassMat, 'altstadt-fenster-glas', { cast: false, receive: false });
    if (gm) meshes.push(gm);
    if (meshes.length > 0) altCellMeshes.push({ cx: cell.cx, cz: cell.cz, meshes, near: true });
  }
  addBuilt(bBoats, boatMat, 'hafen-boote', { cast: false, receive: true });
  const contactMesh = addBuilt(bContact, contactMat, 'kontaktschatten', { cast: false, receive: false, order: 1 });
  if (contactMesh) contactMesh.renderOrder = 1;
  addBuilt(bDistrictSigns, districtSignMat, 'viertel-schilder', { cast: false, receive: true });
  addBuilt(wallB.plaster, wallMaterials.plaster, 'walls-plaster', { cast: true, receive: true });
  addBuilt(wallB.brick, wallMaterials.brick, 'walls-brick', { cast: true, receive: true });
  addBuilt(wallB.concrete, wallMaterials.concrete, 'walls-concrete', { cast: true, receive: true });
  addBuilt(bPitchedRoofs, tileRoofMat, 'roofs-pitched', { cast: false, receive: true });
  addBuilt(bFlatRoofs, flatRoofMat, 'roofs-flat', { cast: false, receive: true });
  addBuilt(bShopGlass, shopGlassMat, 'shop-glass', { cast: false, receive: false });
  const shopLitMesh = addBuilt(bShopLit, shopLitMat, 'shop-lit', { cast: false, receive: false });
  if (shopLitMesh) shopLitMesh.visible = false;
  addBuilt(bShopTrim, trimMat, 'trim-metal', { cast: false, receive: true });
  addBuilt(bAwnings, awningMat, 'awnings', { cast: false, receive: true });
  addBuilt(bSigns, signMat, 'signs', { cast: false, receive: true });
  addBuilt(bTrunks, trunkMat, 'tree-trunks', { cast: false, receive: true });
  addBuilt(bFoliage, foliageMat, 'foliage', { cast: false, receive: false });

  // v1.15: Baumkronen in drei Stufen (nah rund und dicht, mittel, weit ganz leicht).
  const buildCanopyGeo = (blobs: Array<{ r: number; detail: 0 | 1; x: number; y: number; z: number; sy?: number; color: number }>): THREE.BufferGeometry => {
    const b = new Builder();
    for (const blob of blobs) {
      const ic = new THREE.IcosahedronGeometry(blob.r, blob.detail);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(blob.x, blob.y, blob.z), new THREE.Quaternion(), new THREE.Vector3(1, blob.sy ?? 1, 1));
      b.addGeometry(ic, m, rgb(blob.color));
      ic.dispose();
    }
    return b.build();
  };
  const canopyNearGeo = keep(buildCanopyGeo([
    { r: 2.25, detail: 1, x: 0, y: 5.0, z: 0, sy: 0.9, color: 0x4d6b3d },
    { r: 1.45, detail: 0, x: 1.35, y: 4.35, z: 0.65, color: 0x456238 },
    { r: 1.4, detail: 0, x: -1.3, y: 4.55, z: -0.55, color: 0x557545 },
    { r: 1.35, detail: 0, x: 0.25, y: 6.35, z: 0.25, color: 0x5c7d4a },
    { r: 1.25, detail: 0, x: -0.7, y: 5.7, z: 1.15, color: 0x48653b },
  ]));
  const canopyMidGeo = keep(buildCanopyGeo([
    { r: 2.5, detail: 0, x: 0, y: 5.0, z: 0, sy: 0.9, color: 0x4d6b3d },
    { r: 1.55, detail: 0, x: 1.25, y: 4.55, z: 0.55, color: 0x557545 },
    { r: 1.5, detail: 0, x: -1.15, y: 5.35, z: -0.5, color: 0x456238 },
  ]));
  const canopyFarGeo = keep(buildCanopyGeo([
    { r: 2.7, detail: 0, x: 0, y: 5.1, z: 0, sy: 0.9, color: 0x4d6b3d },
  ]));
  const canopyGeos = [canopyNearGeo, canopyMidGeo, canopyFarGeo];
  const canopyMeshes = canopyGeos.map((geo, lod) => {
    const mesh = new THREE.InstancedMesh(geo, canopyMat, Math.max(1, cityTrees.length));
    mesh.name = `stadtbaumkrone-lod${lod}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.count = 0;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });
  const canopyDummy = new THREE.Object3D();
  const canopyColor = new THREE.Color();
  let canopyLx = Infinity;
  let canopyLz = Infinity;
  const updateTreeCanopyLod = (px: number, pz: number, force = false) => {
    if (!force && Math.hypot(px - canopyLx, pz - canopyLz) < 8) return;
    canopyLx = px;
    canopyLz = pz;
    const counts = [0, 0, 0];
    for (const t of cityTrees) {
      const d = Math.hypot(t.x - px, t.z - pz);
      const lod = d < 55 ? 0 : d < 160 ? 1 : 2;
      const mesh = canopyMeshes[lod]!;
      const idx = counts[lod]!;
      counts[lod] = idx + 1;
      canopyDummy.position.set(t.x, 0, t.z);
      canopyDummy.rotation.set(0, (idx * 2.39996) % (Math.PI * 2), 0);
      canopyDummy.scale.setScalar(t.s);
      canopyDummy.updateMatrix();
      mesh.setMatrixAt(idx, canopyDummy.matrix);
      canopyColor.setRGB(t.tint[0], t.tint[1], t.tint[2]);
      mesh.setColorAt(idx, canopyColor);
    }
    canopyMeshes.forEach((mesh, lod) => {
      mesh.count = counts[lod]!;
      mesh.visible = counts[lod]! > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  };
  addBuilt(bBenches, benchMat, 'benches', { cast: false, receive: true });
  addBuilt(bGuardrail, guardrailMat, 'guardrails', { cast: false, receive: false });
  addBuilt(bHillsGrass, hillGrassMat, 'hills-grass', { cast: false, receive: true });
  addBuilt(bHillSand, hillSandMat, 'hills-sand', { cast: false, receive: true });

  const paintMesh = makeInstanced(paintGeo, paintMat, paintItems, 'road-paint');
  paintMesh.renderOrder = 1;
  paintMesh.receiveShadow = true;
  group.add(paintMesh);
  const containerMesh = makeInstanced(new THREE.BoxGeometry(1, 1, 1), containerMat, harborContainerItems, 'hafen-container');
  containerMesh.castShadow = false;
  containerMesh.receiveShadow = true;
  group.add(containerMesh);
  const bollardMesh = makeInstanced(bollardGeo, lampMetalMat, harborBollardItems, 'hafen-poller');
  bollardMesh.castShadow = false;
  bollardMesh.receiveShadow = true;
  group.add(bollardMesh);
  const puddleMesh = makeInstanced(puddleGeo, puddleMat, puddleItems, 'puddles');
  puddleMesh.renderOrder = 2;
  group.add(puddleMesh);
  const manholeMesh = makeInstanced(manholeGeo, manholeMat, manholeItems, 'manholes');
  manholeMesh.renderOrder = 2;
  manholeMesh.receiveShadow = true;
  group.add(manholeMesh);

  const bergVisual = createBergVisual(group, assets);
  const stuntVisual = createStuntParkVisual(group, assets);
  // Containerstapel ist am Boden fest; waehrend eines Sprungs wird die Kollision in der Engine uebergangen.
  colliders.push({
    minX: STUNTPARK_CONTAINER.x - STUNTPARK_CONTAINER.halfX,
    maxX: STUNTPARK_CONTAINER.x + STUNTPARK_CONTAINER.halfX,
    minZ: STUNTPARK_CONTAINER.z - STUNTPARK_CONTAINER.halfZ,
    maxZ: STUNTPARK_CONTAINER.z + STUNTPARK_CONTAINER.halfZ,
  });

  const isBlocked = (x: number, z: number): boolean => {
    if (x * x + z * z > WORLD_RADIUS * WORLD_RADIUS) return true;
    if (bergBlocked(x, z)) return true;
    for (let i = 0; i < colliders.length; i += 1) {
      const c = colliders[i]!;
      if (x > c.minX - 1.1 && x < c.maxX + 1.1 && z > c.minZ - 1.1 && z < c.maxZ + 1.1) return true;
    }
    return false;
  };

  let sunDir = new THREE.Vector3(...MOODS.evening.sunDir).normalize();
  let sunBaseIntensity = MOODS.evening.sunIntensity;
  let hemiBaseIntensity = MOODS.evening.hemiIntensity;
  let fogBaseColor = new THREE.Color(MOODS.evening.fogColor);
  let lightningFlash = 0;
  const nightSky = new THREE.Color(0x050a18);
  const rainSky = new THREE.Color(0x0c131d);
  const flashSky = new THREE.Color(0x8fa6c8);

  const applyMood = (mood: MoodId, hdri: THREE.Texture, env: THREE.Texture): void => {
    const cfg = MOODS[mood];
    if (cfg.sky === 'hdr') {
      scene.background = hdri;
    } else {
      // Nacht/Regen: dunkelblauer Himmel statt HDRI; Sterne nur in klarer Nacht.
      scene.background = (cfg.sky === 'rain' ? rainSky : nightSky).clone();
    }
    scene.environment = env;
    scene.backgroundIntensity = cfg.bgIntensity;
    scene.environmentIntensity = cfg.envIntensity;
    const fog = scene.fog as THREE.Fog;
    fog.color.set(cfg.fogColor);
    fogBaseColor = new THREE.Color(cfg.fogColor);
    fog.near = cfg.fogNear;
    fog.far = cfg.fogFar;
    sunDir = new THREE.Vector3(...cfg.sunDir).normalize();
    sun.color.set(cfg.sunColor);
    sun.intensity = cfg.sunIntensity;
    sunBaseIntensity = cfg.sunIntensity;
    hemi.color.set(cfg.hemiSky);
    hemi.groundColor.set(cfg.hemiGround);
    hemi.intensity = cfg.hemiIntensity;
    hemiBaseIntensity = cfg.hemiIntensity;
    nightUniform.value = cfg.nightAmount;
    starField.visible = cfg.stars;
    lampHeadMat.emissiveIntensity = cfg.lampEmissive;
    poolMat.opacity = cfg.lampPool;
    if (poolsMesh) poolsMesh.visible = cfg.lampPool > 0.01;
    coneMat.uniforms.uOpacity!.value = cfg.lampCone;
    if (conesMesh) conesMesh.visible = cfg.lampCone > 0.01;
    if (shopLitMesh) shopLitMesh.visible = cfg.nightAmount > 0.5;
    signMat.emissiveIntensity = cfg.nightAmount > 0.5 ? 0.95 : 0;

    // Nasse Fahrbahn: dunklerer, glatterer Asphalt mit stärkeren Spiegelungen und volleren Pfützen.
    const wet = cfg.rain;
    asphaltMat.color.set(wet ? 0x565c63 : 0x8d9297);
    asphaltMat.roughness = wet ? 0.16 : 0.52;
    asphaltMat.clearcoat = wet ? 1.0 : 0.82;
    asphaltMat.clearcoatRoughness = wet ? 0.03 : 0.13;
    asphaltMat.envMapIntensity = wet ? 2.8 : 1.4;
    puddleMat.opacity = wet ? 0.86 : 0.58;
    puddleMat.color.set(wet ? 0x0b1018 : 0x05070a);
    puddleMat.envMapIntensity = wet ? 2.8 : 1.7;
    concreteMat.roughness = wet ? 0.62 : 0.94;
    concreteMat.color.set(wet ? 0x7d7b76 : 0xafaba2);
    concreteMat.envMapIntensity = wet ? 0.7 : 0.25;
    // Kopfsteinpflaster der Altstadt: nass dunkler und glatter, Fugen bleiben rau.
    cobbleMat.roughness = wet ? 0.42 : 0.86;
    cobbleMat.color.set(wet ? 0x7e7469 : 0xb3a89b);
    cobbleMat.envMapIntensity = wet ? 0.85 : 0.28;
    altSquareMat.roughness = wet ? 0.42 : 0.84;
    altSquareMat.color.set(wet ? 0x81766a : 0xb8aa99);
    altSquareMat.envMapIntensity = wet ? 0.85 : 0.3;
    // Hafenwasser: im Regen dunkler, unruhiger und glänzender.
    harborWaterUniforms.uRain.value = wet ? 1 : 0;
    harborWaterMat.envMapIntensity = wet ? 0.8 : mood === 'day' ? 0.7 : mood === 'night' ? 0.3 : 0.55;
    harborWaterMat.color.set(wet ? 0x0e2f3a : mood === 'day' ? 0x1d6078 : mood === 'night' ? 0x0d2834 : 0x17506a);
  };

  const setFlash = (amount: number): void => {
    lightningFlash = Math.min(1, Math.max(0, amount));
    // Himmel und Licht kurz aufhellen.
    hemi.intensity = hemiBaseIntensity + lightningFlash * 2.6;
    sun.intensity = sunBaseIntensity + lightningFlash * 2.4;
    const fog = scene.fog as THREE.Fog;
    fog.color.copy(fogBaseColor).lerp(flashSky, lightningFlash * 0.7);
    if (scene.background instanceof THREE.Color) {
      const base = (scene.background as THREE.Color).r > 0.04 || (scene.background as THREE.Color).b > 0.1 ? rainSky : nightSky;
      scene.background.copy(base).lerp(flashSky, lightningFlash * 0.8);
    }
    starMat.opacity = 0.9 * (1 - lightningFlash * 0.6);
  };

  const update = (dt: number, playerX: number, playerZ: number): void => {
    harborWaterUniforms.uTime.value = (harborWaterUniforms.uTime.value + Math.max(0, Math.min(0.1, dt))) % 3600;
    updateTreeCanopyLod(playerX, playerZ);
    stuntVisual.update(playerX, playerZ);
    // Fenster-LOD v1.7: frueher auf die grobe Stufe (2 Dreiecke pro Fenster).
    const LOD_ENTER = 26 * 26;
    const LOD_LEAVE = 34 * 34;
    for (const c of altCellMeshes) {
      const dx = playerX - c.cx;
      const dz = playerZ - c.cz;
      const d2 = dx * dx + dz * dz;
      const near = c.near ? d2 <= LOD_LEAVE : d2 <= LOD_ENTER;
      if (near !== c.near) {
        c.near = near;
        for (const m of c.meshes) m.visible = near;
      }
    }
    sun.position.set(playerX + sunDir.x * 130, Math.max(8, sunDir.y * 130), playerZ + sunDir.z * 130);
    sun.target.position.set(playerX, 0, playerZ);
    sun.target.updateMatrixWorld();
    // Sterne mit dem Spieler mitführen, damit sie immer am Himmel stehen.
    starField.position.set(playerX, 0, playerZ);
  };

  return {
    group,
    colliders,
    isBlocked,
    applyMood,
    setFlash,
    update,
    dispose: () => {
      bergVisual.dispose();
      stuntVisual.dispose();
      for (const item of disposables) item.dispose();
      group.removeFromParent();
    },
  };
}
