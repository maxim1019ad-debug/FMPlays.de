import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  INTERSECTIONS,
  LANDMARK_COLLIDERS,
  PIERS,
  SIDEWALK_HEIGHT,
  WATERLINE_Z,
  chunkBounds,
  chunkIndexFromCoord,
  chunkKey,
  districtAt,
  getBlockPlansInChunk,
  getGroundHeight,
  getMarkingsInChunk,
  getRoadRectsInChunk,
  horizontalRoadWidthAt,
  isSignalizedIntersection,
  roadWidthAt,
  verticalRoadWidthAt,
  LANDMARKS,
  type BlockPlan,
  type BuildingSpec,
  type DistrictId,
} from './cityPlan';
import { addBuildingNameSign, addLandmarks, addRealBuilding, type BuildingBuilders, type SignRequest } from './buildings';
import { buildingAssetKeyFor, buildingLodAssetKey } from './buildingModels';
import type { ColliderWorld } from './colliders';
import { GeoBuilder } from './geo';
import type { FacadeMaterialKey, WorldMaterials } from './materials';
import { DestructiblePropSystem, type DestructibleKind, type PropLibrary } from './props';
import { getRoadGraph, getSignalGroupColor, nodeIdAt, type RoadGraphNode } from './roadGraph';
import type { AssetLibrary } from './assets';
import type { SignalColor, SignalGroup } from './types';
import { enableBloom } from '../gfx/Materials';
import { GRAPHICS_PRESETS, type GraphicsPresetName } from '../gfx/GraphicsPresets';
import { lodKeyFor } from './assetLods';
import { STREET_SIGN_NAMES } from './decals';
import { buildAtlasQuads, type AtlasQuad } from './atlasBatch';
import { mulberry32 } from '../gfx/noise';

/**
 * Baut einen 160-m-Chunk (4 Blöcke) prozedural aus dem Stadtplan auf:
 * Grundflächen, Straßen, Gehwege, Bordsteine, Markierungen, Gebäude (GLB-instanced oder Fallback),
 * Vegetation/Props (InstancedMesh je 80-m-Kachel), Ampeln (Lampen als InstancedMesh mit Farbe),
 * zerstörbare Straßenmöbel und Kollisionskästen. Alles Chunk-Eigene wird beim Entladen freigegeben.
 */

export interface ChunkResources {
  assets: AssetLibrary;
  materials: WorldMaterials;
  props: PropLibrary;
  colliders: ColliderWorld;
  propSystem: DestructiblePropSystem;
  /** Grafik-Preset: Low spart Mikro-Details, Pfützen, Graffiti und Straßenmüll. */
  preset?: GraphicsPresetName;
  /** Fern-Chunk: leichte Vegetations-LODs, keine Mikro-Props, keine Schatten. */
  lod?: 'near' | 'far';
}

interface DecalRequest {
  type: 'graffiti' | 'poster' | 'sign' | 'billboard';
  variant: number | string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  w: number;
  h: number;
}

export interface SignalLampRecord {
  nodeId: string;
  group: SignalGroup;
  /** 0 = rot (oben), 1 = gelb (Mitte), 2 = grün (unten). */
  lamp: 0 | 1 | 2;
}

export interface SignalBlock {
  mesh: THREE.InstancedMesh;
  records: SignalLampRecord[];
  lastSignature: number;
}

export interface LoadedChunk {
  key: string;
  cx: number;
  cz: number;
  root: THREE.Group;
  /** Eigene (gemergte) Geometrien → dispose beim Entladen. */
  merged: THREE.BufferGeometry[];
  /** InstancedMeshes → nur Instanz-Puffer freigeben, Geometrie/Material sind geteilt. */
  instanced: THREE.InstancedMesh[];
  signals: SignalBlock | null;
  /** Volle Gebäude-Modelle und ihre leichten Fern-LODs (Sichtbarkeit schaltet die Welt um). */
  buildingFull: THREE.Object3D[];
  buildingLod: THREE.Object3D[];
  farLod: boolean;
  /** Nur Gebäude: true = Kasten-LOD sichtbar (unabhängig von Vegetation/Props). */
  buildingLodFar?: boolean;
}

const UP = new THREE.Vector3(0, 1, 0);
let pondWaterMat: THREE.MeshStandardMaterial | null = null;
const SIDEWALK_TINT: Record<DistrictId, number> = {
  downtown: 0xd6dae0,
  residential: 0xd8d2c0,
  industrial: 0xc8c4b8,
  beach: 0xf0e6cc,
  altstadt: 0xd8cbb4,
  wohnpark: 0xd8d2c0,
  neonstrip: 0xcfc4dc,
  industrie: 0xbdb5a6,
  land: 0xb8b09a,
};
const GROUND_TINT: Record<DistrictId, number> = {
  downtown: 0xb8bcc2,
  residential: 0xc8d6b0,
  industrial: 0xb0aca2,
  beach: 0xffffff,
  altstadt: 0xc4b8a8,
  wohnpark: 0xc8d6b0,
  neonstrip: 0xb4aac4,
  industrie: 0xa8a296,
  land: 0x8aa86a,
};

const COL = {
  curb: 0xc4c1b8,
  promenade: 0xe6ddc8,
  promenadeRail: 0xf0eadc,
  quay: 0xa8a49a,
  quayWall: 0x77746c,
  pier: 0x918e86,
  bollard: 0x2f343b,
  containerBase: 0xffffff,
  signPole: 0x252a30,
  signHousing: 0x12151a,
  signVisor: 0x343a42,
  monument: 0x9aa0a8,
  monumentDark: 0x6f747c,
  monumentWater: 0x2b7c96,
  benchWood: 0x7a5433,
  benchMetal: 0x2b3037,
  ramp: 0x9c9990,
  rampSide: 0x7c7972,
} as const;

function composeMatrix(
  x: number,
  y: number,
  z: number,
  yaw: number,
  sx: number,
  sy: number,
  sz: number,
): THREE.Matrix4 {
  const quaternion = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), quaternion, new THREE.Vector3(sx, sy, sz));
}

/** Farbe eines Ampel-Leuchtmittels (HDR-Werte für Bloom bei aktiven Lampen). */
export function setSignalLampColor(out: THREE.Color, state: SignalColor, lamp: 0 | 1 | 2): void {
  const active = (lamp === 0 && state === 'red') || (lamp === 1 && state === 'yellow') || (lamp === 2 && state === 'green');
  if (!active) {
    out.setRGB(0.03, 0.032, 0.036);
    return;
  }
  if (lamp === 0) out.setRGB(5.5, 0.3, 0.2);
  else if (lamp === 1) out.setRGB(5.5, 3.2, 0.25);
  else out.setRGB(0.25, 4.8, 1.0);
}

/** Aktualisiert die Ampelfarben eines Chunks, wenn sich der Zustand geändert hat. */
export function updateChunkSignals(block: SignalBlock, timeSeconds: number, graphNodes: Map<string, RoadGraphNode>): boolean {
  const { records, mesh } = block;
  if (records.length === 0) return false;
  const signature = Math.floor(timeSeconds * 4); // 4× pro Sekunde neu prüfen reicht
  if (signature === block.lastSignature) return false;
  block.lastSignature = signature;

  const colors: number[] = [];
  const color = new THREE.Color();
  for (const record of records) {
    const node = graphNodes.get(record.nodeId);
    const state: SignalColor = node ? getSignalGroupColor(node, record.group, timeSeconds) : 'red';
    setSignalLampColor(color, state, record.lamp);
    colors.push(color.r, color.g, color.b);
  }
  const colorAttr = mesh.instanceColor;
  if (!colorAttr) return false;
  const array = colorAttr.array as Float32Array;
  let changed = false;
  for (let i = 0; i < colors.length; i += 1) {
    if (Math.abs(array[i]! - colors[i]!) > 1e-4) {
      array[i] = colors[i]!;
      changed = true;
    }
  }
  if (changed) colorAttr.needsUpdate = true;
  return changed;
}

function hashUnit(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function buildChunk(cx: number, cz: number, res: ChunkResources): LoadedChunk {
  const key = chunkKey(cx, cz);
  const bundleKey = key;
  const bounds = chunkBounds(cx, cz);
  const centerX = (bounds.x0 + bounds.x1) / 2;
  const centerZ = (bounds.z0 + bounds.z1) / 2;
  const district = districtAt(centerX, centerZ);
  const { assets, materials, colliders, propSystem, props: propLibrary } = res;

  const root = new THREE.Group();
  root.name = `chunk_${key}`;

  const roadBuilder = new GeoBuilder();
  const sidewalkBuilder = new GeoBuilder();
  const grassBuilder = new GeoBuilder();
  const sandBuilder = new GeoBuilder();
  const concreteBuilder = new GeoBuilder();
  const markingBuilder = new GeoBuilder();
  const detailBuilder = new GeoBuilder();
  const puddleBuilder = new GeoBuilder();
  const lampGlowBuilder = new GeoBuilder();
  const lampConeDefs: { x: number; y: number; z: number }[] = [];
  const presetName = res.preset ?? 'high';
  const detailed = presetName !== 'low';
  const quality = Math.max(0, Math.min(2, GRAPHICS_PRESETS[presetName].detailLevel));
  const farLod = res.lod === 'far';

  const merged: THREE.BufferGeometry[] = [];
  const instanced: THREE.InstancedMesh[] = [];

  const facadeKeys: readonly FacadeMaterialKey[] = ['glass', 'office', 'officeAlt', 'modern', 'residential', 'brick', 'steel', 'roof', 'concrete', 'metal'];
  const buildingBuilders = {} as BuildingBuilders;
  for (const key of facadeKeys) buildingBuilders[key] = new GeoBuilder();
  buildingBuilders.windowGlass = new GeoBuilder();
  buildingBuilders.windowLit = new GeoBuilder();
  buildingBuilders.neon = new GeoBuilder();
  buildingBuilders.shopWindow = new GeoBuilder();
  const signRequests: SignRequest[] = [];
  const decalRequests: DecalRequest[] = [];

  // Vegetation wird je Chunk und Modell gebündelt (nicht mehr je 80-m-Kachel).
  const vegetationBatches = new Map<string, { model: string; matrices: THREE.Matrix4[] }>();
  const propBatches = new Map<string, { model: string; matrices: THREE.Matrix4[] }>();
  /** Echte Gebäude-Modelle, je Vorlage einmal pro Chunk instanziert (1 Draw Call je Material). */
  const buildingBatches = new Map<string, { model: string; matrices: THREE.Matrix4[]; colors: (THREE.Color | null)[] | null }>();
  /** Leichte Kasten-LODs derselben Instanzen (nur sichtbar in Fern-Chunks). */
  const buildingLodBatches = new Map<string, { model: string; matrices: THREE.Matrix4[]; colors: (THREE.Color | null)[] | null }>();

  const pushToBatch = (
    batches: Map<string, { model: string; matrices: THREE.Matrix4[]; colors: (THREE.Color | null)[] | null }>,
    modelKey: string,
    matrix: THREE.Matrix4,
    color?: THREE.Color,
  ): boolean => {
    const template = assets.get(modelKey);
    if (!template || template.parts.length === 0) return false;
    let batch = batches.get(modelKey);
    if (!batch) {
      batch = { model: modelKey, matrices: [], colors: null };
      batches.set(modelKey, batch);
    }
    if (color && !batch.colors) batch.colors = batch.matrices.map(() => null);
    if (batch.colors) batch.colors.push(color ?? null);
    batch.matrices.push(matrix);
    return true;
  };

  const addBuildingInstance = (modelKey: string, matrix: THREE.Matrix4, color?: THREE.Color): boolean => {
    if (!pushToBatch(buildingBatches, modelKey, matrix, color)) return false;
    const lodKey = buildingLodAssetKey(modelKey);
    if (lodKey) pushToBatch(buildingLodBatches, lodKey, matrix, color);
    return true;
  };

  const addPropInstance = (modelKey: string, matrix: THREE.Matrix4): boolean => {
    const template = assets.get(modelKey);
    if (!template || template.parts.length === 0) return false;
    const batchKey = `${modelKey}|${bundleKey}`;
    let batch = propBatches.get(batchKey);
    if (!batch) {
      batch = { model: modelKey, matrices: [] };
      propBatches.set(batchKey, batch);
    }
    batch.matrices.push(matrix);
    return true;
  };

  const addCollider = (
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    kind: 'building' | 'curb' | 'wall' | 'ramp',
  ): string => colliders.add({ minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: z1 }, kind, key);

  // ---------------------------------------------------------------- Grundfläche
  // Die Grundfläche nutzt dasselbe Material wie der passende Boden-Sammler des Distrikts
  // (Beton/Gras/Sand) und wird dort mit eingemerged – spart einen Draw Call je Chunk.
  const baseZ0 = bounds.z0;
  const baseZ1 = Math.min(bounds.z1, WATERLINE_Z);
  if (baseZ1 > baseZ0 + 0.01) {
    const [baseP0, baseP1, baseP2, baseP3] = [
      [bounds.x0, -0.05, baseZ1],
      [bounds.x1, -0.05, baseZ1],
      [bounds.x1, -0.05, baseZ0],
      [bounds.x0, -0.05, baseZ0],
    ] as [number, number, number][];
    if (district === 'residential' || district === 'wohnpark') {
      grassBuilder.addQuadPoints(baseP0!, baseP1!, baseP2!, baseP3!, GROUND_TINT[district], 8);
    } else if (district === 'beach') {
      sandBuilder.addQuadPoints(baseP0!, baseP1!, baseP2!, baseP3!, GROUND_TINT[district], 8);
    } else {
      // Betonmaterial ist dunkler als der alte Grundflächen-Ton → Tint ausgleichen.
      const tint = district === 'downtown' || district === 'altstadt' || district === 'neonstrip' ? 0xffffff : 0xf6edd9;
      concreteBuilder.addQuadPoints(baseP0!, baseP1!, baseP2!, baseP3!, tint, 8);
    }
  }

  // ---------------------------------------------------------------- Straßen & Markierungen
  const addRoadSurfaceDetails = (rect: { x0: number; x1: number; z0: number; z1: number }, index: number): void => {
    const w = rect.x1 - rect.x0;
    const d = rect.z1 - rect.z0;
    const alongX = w >= d;
    const length = alongX ? w : d;
    const width = alongX ? d : w;
    if (width < 6 || length < 14) return;
    let state = (Math.round(rect.x0 * 13.1) * 73856093) ^ (Math.round(rect.z0 * 29.7) * 19349663) ^ (cx * 83492791 + cz * 911382323 + index * 2654435761);
    const rand = (): number => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const cxr = (rect.x0 + rect.x1) / 2;
    const czr = (rect.z0 + rect.z1) / 2;
    const toWorld = (along: number, across: number): [number, number] => alongX ? [cxr + along, czr + across] : [cxr - across, czr + along];
    // Kanaldeckel + Gullis
    const manholes = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < manholes; i += 1) {
      const [mx, mz] = toWorld((rand() - 0.5) * (length - 4), (rand() - 0.5) * (width * 0.36));
      detailBuilder.addDisc(mx, mz, 0.38, 0.38, 0.006, 0x1b1d20, 12, 0, 0, 0);
      detailBuilder.addDisc(mx, mz, 0.29, 0.29, 0.009, 0x2c3035, 12, 0, 0, 0);
    }
    for (let i = 0; i < 2; i += 1) {
      const side = i === 0 ? 1 : -1;
      const [gx, gz] = toWorld((rand() - 0.5) * (length - 8), side * (width / 2 - 0.55));
      const gw = alongX ? 0.75 : 0.36;
      const gd = alongX ? 0.36 : 0.75;
      detailBuilder.addBox(gx, 0.02, gz, gw, 0.03, gd, 0x15171a, 0);
      detailBuilder.addBox(gx, 0.035, gz, alongX ? 0.6 : 0.22, 0.02, alongX ? 0.22 : 0.6, 0x353a40, 0);
    }
    // Flickstellen (gröbere dunkle Asphaltflicken)
    const patches = 2 + Math.floor(rand() * 3);
    for (let i = 0; i < patches; i += 1) {
      const [px, pz] = toWorld((rand() - 0.5) * (length - 6), (rand() - 0.5) * (width * 0.5));
      const psx = 1.4 + rand() * 2.6;
      const psz = 0.9 + rand() * 1.8;
      const c = 0x2e3135 + Math.floor(rand() * 3) * 0x020202;
      detailBuilder.addGroundQuad(px, pz, alongX ? psx : psz, alongX ? psz : psx, 0.004, c, 0, 0);
    }
    // Risse
    const cracks = 3 + Math.floor(rand() * 4);
    for (let i = 0; i < cracks; i += 1) {
      const [px, pz] = toWorld((rand() - 0.5) * (length - 4), (rand() - 0.5) * (width * 0.56));
      const cw = 0.045 + rand() * 0.05;
      const cl = 1.6 + rand() * 3.4;
      detailBuilder.addGroundQuad(px, pz, alongX ? cl : cw, alongX ? cw : cl, 0.005, 0x131518, 0, (rand() - 0.5) * 0.5);
    }
    // Reifenspuren (dunkle Gummistreifen in Fahrtrichtung)
    if (detailed) {
      for (const lane of [-0.34, -0.2, 0.2, 0.34]) {
        const [tx, tz] = toWorld(0, width * lane);
        const tl = length * (0.35 + rand() * 0.3);
        detailBuilder.addGroundQuad(tx, tz, alongX ? tl : 0.16, alongX ? 0.16 : tl, 0.003, 0x24262a, 0, 0);
      }
    }
    // Pfützen (glatt, spiegeln die HDRI-Umgebung) – auf Low eine kleine Pfütze je Straße.
    {
      const puddles = detailed ? 2 + Math.floor(rand() * 3) : 1;
      for (let i = 0; i < puddles; i += 1) {
        const [qx, qz] = toWorld((rand() - 0.5) * (length - 6), (rand() * 2 - 1) * (width * 0.5 - 1.4));
        const rx = 1.0 + rand() * 2.4;
        const rz = 0.6 + rand() * 1.1;
        puddleBuilder.addDisc(qx, qz, alongX ? rx : rz, alongX ? rz : rx, 0.012, 0xffffff, 14, 0, rand() * Math.PI, 0.22);
      }
    }
    void toWorld;
  };
  const roadRects = getRoadRectsInChunk(cx, cz);
  for (let ri = 0; ri < roadRects.length; ri += 1) {
    const rect = roadRects[ri]!;
    roadBuilder.addGroundQuad((rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2, rect.x1 - rect.x0, rect.z1 - rect.z0, 0, 0xffffff, 7);
    if (!farLod) addRoadSurfaceDetails(rect, ri);
  }
  for (const mark of getMarkingsInChunk(cx, cz)) {
    // Abgenutzte Markierungen: leichte Helligkeitsschwankung je Fläche (Reifenabrieb, Schmutz).
    const h = (Math.abs(Math.round(mark.x * 13.7)) * 73856093) ^ (Math.abs(Math.round(mark.z * 29.3)) * 19349663) ^ (cx * 83492791 + cz * 911382323);
    const wear = 0.8 + (((h >>> 8) & 255) / 255) * 0.17;
    const r = Math.round(((mark.color >> 16) & 255) * wear);
    const g = Math.round(((mark.color >> 8) & 255) * wear);
    const b = Math.round((mark.color & 255) * wear);
    markingBuilder.addGroundQuad(mark.x, mark.z, mark.sx, mark.sz, 0.022, (r << 16) | (g << 8) | b, 0, mark.yaw ?? 0);
  }

  // Kollider der Wahrzeichen (Kräne, Leuchtturm, Rettungstürme) – passend zur Darstellung.
  for (const lm of LANDMARK_COLLIDERS) {
    if (chunkIndexFromCoord(lm.x0) !== cx || chunkIndexFromCoord(lm.z0) !== cz) continue;
    addCollider(lm.x0, lm.x1, 0.05, lm.height, lm.z0, lm.z1, 'wall');
  }
  // Lichtinseln an den neuen Wahrzeichen (Aussichtsturm, Stadion, Riesenrad) – additiv, nachts sichtbar.
  for (const lm of LANDMARKS) {
    if (lm.kind !== 'observation' && lm.kind !== 'stadium' && lm.kind !== 'ferris') continue;
    if (chunkIndexFromCoord(lm.x) !== cx || chunkIndexFromCoord(lm.z) !== cz || farLod) continue;
    const baseY = Math.max(0.16, getGroundHeight(lm.x, lm.z));
    if (lm.kind === 'stadium') {
      lampGlowBuilder.addDisc(lm.x, lm.z, 30, 24, baseY + 0.04, 0xd8f0ff, 24, 22, 0, 0.05);
      lampGlowBuilder.addDisc(lm.x - 22, lm.z, 6, 6, baseY + 0.05, 0xffd27a, 16, 9, 0, 0.04);
      lampGlowBuilder.addDisc(lm.x + 22, lm.z, 6, 6, baseY + 0.05, 0xffd27a, 16, 9, 0, 0.04);
    } else if (lm.kind === 'observation') {
      lampGlowBuilder.addDisc(lm.x, lm.z, 9, 9, baseY + 0.04, 0xffc76b, 20, 14, 0, 0.05);
    } else {
      lampGlowBuilder.addDisc(lm.x, lm.z, 13, 7, baseY + 0.04, 0xff5fd2, 20, 16, 0, 0.05);
    }
  }

  // ---------------------------------------------------------------- Blöcke
  const destructibles: { kind: DestructibleKind; x: number; z: number; yaw: number; baseY: number }[] = [];
  const signalLampDefs: { nodeId: string; group: SignalGroup; lamp: 0 | 1 | 2; x: number; y: number; z: number }[] = [];

  /** Große Werbetafel auf dem Dach (fiktive Plakate aus dem Decal-Atlas). */
  const addRooftopBillboard = (spec: BuildingSpec, baseY: number, r: () => number): void => {
    if (!(spec.h > 10 && r() < (detailed ? 0.22 : 0.16))) return;
    const bx = spec.x;
    const bz = spec.z;
    const signW = 8.4;
    const signH = 4.0;
    const boardY = baseY + spec.h + 2.9;
    const cosB = Math.cos(spec.yaw);
    const sinB = Math.sin(spec.yaw);
    for (const off of [-signW * 0.36, signW * 0.36]) {
      concreteBuilder.addBox(bx + off * cosB, boardY - 1.0, bz - off * sinB, 0.2, 4.0, 0.2, 0x2c3138, spec.yaw);
    }
    concreteBuilder.addBox(bx, boardY, bz - 0.08, signW + 0.3, signH + 0.3, 0.18, 0x1a1d22, spec.yaw);
    decalRequests.push({
      type: 'billboard',
      variant: Math.floor(r() * 2),
      x: bx + sinB * 0.12,
      y: boardY,
      z: bz + cosB * 0.12,
      yaw: spec.yaw,
      w: signW,
      h: signH,
    });
  };

  /**
   * Setzt ein echtes Gebäude-Modell als Instanz (auf die Grundfläche des BuildingSpec skaliert,
   * Ursprung = Bodenmitte). Fern-Chunks nutzen die leichte Kasten-LOD. Liefert false, wenn kein
   * Modell geladen ist – dann baut der Chunk-Builder das Gebäude weiter prozedural.
   */
  const addModelBuilding = (spec: BuildingSpec, baseY: number): boolean => {
    const modelKey = buildingAssetKeyFor(spec.key, (k) => !!assets.get(k));
    if (!modelKey) return false;
    const template = assets.get(modelKey);
    if (!template || template.parts.length === 0) return false;
    const matrix = composeMatrix(
      spec.x,
      baseY,
      spec.z,
      spec.yaw,
      spec.w / template.aspectX,
      spec.h,
      spec.d / template.aspectZ,
    );
    return addBuildingInstance(modelKey, matrix);
  };

  const addBuildingsToBatch = (specs: BuildingSpec[], baseY: number): void => {
    for (const spec of specs) {
      addCollider(spec.x - spec.w / 2, spec.x + spec.w / 2, baseY, baseY + spec.h, spec.z - spec.d / 2, spec.z + spec.d / 2, 'building');
      const usedModel = addModelBuilding(spec, baseY);
      if (usedModel) {
        // Namensschild der Wahrzeichen bleibt erhalten; Fassaden-Fassade/Decals kommen aus dem Modell.
        addBuildingNameSign(buildingBuilders, signRequests, spec, baseY);
        if (!farLod) {
          const seed = (Math.round(spec.x * 7.3) * 73856093) ^ (Math.round(spec.z * 11.9) * 19349663) ^ 0x51ed;
          addRooftopBillboard(spec, baseY, mulberry32(seed));
        }
        continue;
      }
      addRealBuilding(buildingBuilders, spec, district, baseY, signRequests);
      // Graffiti und Plakate an der Straßenseite (+Z), fiktive Motive.
      if (!farLod && spec.w > 6 && spec.h > 4) {
        const seed = (Math.round(spec.x * 7.3) * 73856093) ^ (Math.round(spec.z * 11.9) * 19349663) ^ 0x51ed;
        const r = mulberry32(seed);
        const cosY = Math.cos(spec.yaw);
        const sinY = Math.sin(spec.yaw);
        const toWorld = (lx: number, lz: number): [number, number] => [spec.x + lx * cosY + lz * sinY, spec.z - lx * sinY + lz * cosY];
        if (detailed) {
        if (r() < 0.32) {
          const w = Math.min(3.8, spec.w * 0.5);
          const gx = (r() - 0.5) * Math.max(0, spec.w - w - 1.2);
          const p = toWorld(gx, spec.d / 2 + 0.05);
          decalRequests.push({ type: 'graffiti', variant: Math.floor(r() * 4), x: p[0], y: baseY + 1.9, z: p[1], yaw: spec.yaw, w, h: w * 0.5 });
        }
        if (r() < 0.42) {
          const w = 1.05;
          const px = (r() - 0.5) * Math.max(0, spec.w - 2.4);
          const p = toWorld(px, spec.d / 2 + 0.055);
          decalRequests.push({ type: 'poster', variant: Math.floor(r() * 3), x: p[0], y: baseY + 2.15, z: p[1], yaw: spec.yaw, w, h: 1.55 });
        }
        // Strassenleben: Zeitungskasten, halb offene Muelltonne, A-Board am Laden.
        if (r() < 0.38) {
          const px = (r() - 0.5) * Math.max(0, spec.w - 2.2);
          const p = toWorld(px, spec.d / 2 + 0.85);
          const boxColor = r() < 0.5 ? 0x26508e : 0xa8322a;
          concreteBuilder.addBox(p[0], baseY + 0.52, p[1], 0.48, 1.04, 0.42, boxColor, spec.yaw);
          concreteBuilder.addBox(p[0], baseY + 1.08, p[1], 0.52, 0.08, 0.46, 0x1b1d21, spec.yaw);
          concreteBuilder.addBox(p[0] + Math.sin(spec.yaw) * 0.22, baseY + 0.72, p[1] + Math.cos(spec.yaw) * 0.22, 0.34, 0.42, 0.02, 0xd8d6cc, spec.yaw);
        }
        if (r() < 0.34) {
          const px = (r() - 0.5) * Math.max(0, spec.w - 2.0);
          const p = toWorld(px, spec.d / 2 + 1.05);
          const binYaw = spec.yaw + (r() - 0.5) * 0.5;
          concreteBuilder.addBox(p[0], baseY + 0.42, p[1], 0.56, 0.84, 0.56, 0x2f6b4f, binYaw);
          // Deckel halb offen (leicht gekippt und versetzt)
          concreteBuilder.addBox(p[0] + Math.cos(binYaw) * 0.16, baseY + 0.96, p[1] - Math.sin(binYaw) * 0.16, 0.54, 0.07, 0.44, 0x24523c, binYaw);
        }
        }
        // Grosse Werbetafel auf dem Dach (fiktive Plakate, Sign-Atlas-frei im Decal-Atlas).
        // Auch auf Low, damit die Stadt nicht kahl wirkt (nur Decal-Atlas + wenige Boxen).
        addRooftopBillboard(spec, baseY, r);
      }
    }
  };

  // Echte Poly-Haven-Modelle ersetzen die Low-Poly-Vegetation, wo passende Modelle geladen sind.
  const pickRealVeg = (key: string, x: number, z: number): string => {
    const h = (Math.round(x * 13.7) * 73856093) ^ (Math.round(z * 29.3) * 19349663);
    const pick = (list: readonly string[]): string => list[Math.abs(h) % list.length]!;
    if (key === 'tree_default' || key === 'tree_oak' || key === 'tree_detailed') return 'real-tree';
    if (key === 'tree_small') return 'real-tree';
    if (key === 'tree_palm' || key === 'tree_palmTall') return 'real-palm';
    if (key === 'bush') return pick(['real-bush-a', 'real-bush-b', 'real-bush-c', 'real-bush-d']);
    if (key === 'rock') return pick(['real-rock', 'real-boulder']);
    return key;
  };

  const pushVegetation = (modelKeyIn: string, x: number, z: number, height: number, yaw: number, baseY: number): void => {
    let modelKey = modelKeyIn;
    // Low nutzt die leichten Vegetations-LODs auch im Nahbereich (Mittelklasse-Handy).
    if (farLod || quality === 0) {
      const lodKey = lodKeyFor(modelKey);
      if (lodKey && assets.get(lodKey)) modelKey = lodKey;
    }
    const template = assets.get(modelKey);
    if (!template || template.parts.length === 0) return;
    let batch = vegetationBatches.get(modelKey);
    if (!batch) {
      batch = { model: modelKey, matrices: [] };
      vegetationBatches.set(modelKey, batch);
    }
    const y = getGroundHeight(x, z) + 0.01;
    batch.matrices.push(
      composeMatrix(x, Number.isFinite(y) ? y : baseY, z, yaw, height * template.aspectX, height, height * template.aspectZ),
    );
    // Ultra: Bäume/Palmen bekommen eine zweite, leicht versetzte Krone für dichteres Blattwerk
    // (gleicher Instanced-Batch = kein zusätzlicher Draw Call, nur in nahen Chunks).
    if (
      presetName === 'ultra' &&
      !farLod &&
      (modelKey === 'real-tree' || modelKey === 'real-palm') &&
      hashUnit(x * 1.7 + 3.1, z * 2.3 - 1.7) < 0.75
    ) {
      const ox = (hashUnit(x, z + 7) - 0.5) * 1.5;
      const oz = (hashUnit(x + 11, z) - 0.5) * 1.5;
      const oy = getGroundHeight(x + ox, z + oz) + 0.01;
      const leafHeight = height * (0.86 + hashUnit(x - 5, z + 3) * 0.14);
      batch.matrices.push(
        composeMatrix(
          x + ox,
          Number.isFinite(oy) ? oy : Number.isFinite(y) ? y : baseY,
          z + oz,
          yaw + 1.3 + hashUnit(x + 2, z - 4) * 1.4,
          leafHeight * template.aspectX * 0.94,
          leafHeight,
          leafHeight * template.aspectZ * 0.94,
        ),
      );
    }
  };

  const addVegetation = (plan: BlockPlan, baseY: number): void => {
    for (const veg of plan.vegetation) {
      let modelKey = veg.key;
      let height = veg.height;
      const realKey = pickRealVeg(veg.key, veg.x, veg.z);
      if (realKey !== veg.key && assets.get(realKey)) {
        modelKey = realKey;
        if (veg.key === 'tree_small') height *= 0.62;
        if (veg.key === 'tree_palmTall') height *= 1.08;
        if (modelKey === 'palm-b') height *= 0.92;
        if (veg.key === 'bush') height *= 0.9;
        if (modelKey === 'real-bush-d') height *= 0.55;
        if (modelKey.startsWith('real-bush')) height = Math.max(0.55, height);
      }
      pushVegetation(modelKey, veg.x, veg.z, height, veg.yaw, baseY);
    }
  };

  /** Allee-Bäume/Palmen am Gehwegrand entlang der Hauptstraßen (Wohnviertel & Strand). */
  const addAvenueTrees = (plan: BlockPlan, baseY: number): void => {
    const blockDistrict = plan.district;
    if (blockDistrict !== 'residential' && blockDistrict !== 'beach') return;
    if (plan.kind === 'promenade' || plan.kind === 'harborQuay') return;
    const b = plan.bounds;
    const isPalmDistrict = blockDistrict === 'beach';
    const seed = ((plan.bx * 73856093) ^ (plan.bz * 19349663) ^ 0x51a7) >>> 0;
    const rng = mulberry32(seed);
    const sides: Array<{ edge: 'w' | 'e' | 'n' | 's'; half: number }> = [
      { edge: 'w', half: roadWidthAt(b.x0) / 2 },
      { edge: 'e', half: roadWidthAt(b.x1) / 2 },
      { edge: 'n', half: roadWidthAt(b.z0) / 2 },
      { edge: 's', half: roadWidthAt(b.z1) / 2 },
    ];
    for (const side of sides) {
      // Nur an Hauptstraßen (14 m, halbe Breite 7 m) – nicht am Ring (20 m).
      if (Math.abs(side.half - 7) > 0.1) continue;
      const count = 2;
      for (let i = 0; i < count; i += 1) {
        const along = b.x0 + 18 + i * 40 + (rng() - 0.5) * 8;
        const alongZ = b.z0 + 18 + i * 40 + (rng() - 0.5) * 8;
        const off = side.half + 1.0;
        let x: number;
        let z: number;
        if (side.edge === 'w') {
          x = b.x0 + off;
          z = alongZ;
        } else if (side.edge === 'e') {
          x = b.x1 - off;
          z = alongZ;
        } else if (side.edge === 'n') {
          x = along;
          z = b.z0 + off;
        } else {
          x = along;
          z = b.z1 - off;
        }
        if (x < b.x0 + 0.5 || x > b.x1 - 0.5 || z < b.z0 + 0.5 || z > b.z1 - 0.5) continue;
        const palm = isPalmDistrict || rng() < 0.45;
        const model = palm ? (assets.get('real-palm') ? 'real-palm' : 'palm-a') : 'real-tree';
        const height = palm ? 7.2 + rng() * 3.2 : 6.2 + rng() * 2.6;
        pushVegetation(model, x, z, height, rng() * Math.PI * 2, baseY);
      }
    }
  };

  const addBenches = (plan: BlockPlan, baseY: number): void => {
    const benchTemplate = assets.get('real-bench');
    for (const bench of plan.benches) {
      if (benchTemplate && benchTemplate.parts.length > 0) {
        const y = getGroundHeight(bench.x, bench.z) + 0.01;
        const h = 0.86;
        addPropInstance(
          'real-bench',
          composeMatrix(bench.x, Number.isFinite(y) ? y : baseY, bench.z, bench.yaw + Math.PI / 2, h * benchTemplate.aspectX, h, h * benchTemplate.aspectZ),
        );
        continue;
      }
      const cos = Math.cos(bench.yaw);
      const sin = Math.sin(bench.yaw);
      const alongX = Math.abs(cos) > 0.5;
      const y0 = baseY;
      // Sitzfläche
      concreteBuilder.addBox(bench.x, y0 + 0.48, bench.z, 2.0, 0.1, 0.55, COL.benchWood, bench.yaw);
      // Rückenlehne (leicht nach hinten versetzt)
      const backX = bench.x + (alongX ? 0 : 0.26 * (sin >= 0 ? 1 : -1));
      const backZ = bench.z + (alongX ? 0.26 : 0);
      concreteBuilder.addBox(backX, y0 + 0.82, backZ, alongX ? 2.0 : 0.1, 0.5, alongX ? 0.1 : 2.0, COL.benchWood, bench.yaw);
      // Beine
      for (const s of [-0.8, 0.8]) {
        const lx = bench.x + (alongX ? s * cos : 0);
        const lz = bench.z + (alongX ? 0 : -s * sin);
        concreteBuilder.addBox(lx, y0 + 0.22, lz, 0.12, 0.44, 0.5, COL.benchMetal, bench.yaw);
      }
    }
  };

  const addRampGeometry = (plan: BlockPlan): void => {
    for (const ramp of plan.ramps) {
      concreteBuilder.addRamp(ramp.x, ramp.z, 0, ramp.yaw, ramp.length, ramp.width, ramp.height, COL.ramp, COL.rampSide);
      // Treppen-Kollider (3 Stufen) passend zur Rampe.
      const cos = Math.cos(ramp.yaw);
      const sin = Math.sin(ramp.yaw);
      const alongX = Math.abs(cos) > 0.5;
      for (let i = 0; i < 3; i += 1) {
        const lx0 = -ramp.length / 2 + (i * ramp.length) / 3;
        const lx1 = lx0 + ramp.length / 3;
        const h = ((i + 1) / 3) * ramp.height;
        const cxl = (lx0 + lx1) / 2;
        const wx = ramp.x + cxl * cos;
        const wz = ramp.z - cxl * sin;
        const hx = alongX ? (lx1 - lx0) / 2 : ramp.width / 2;
        const hz = alongX ? ramp.width / 2 : (lx1 - lx0) / 2;
        addCollider(wx - hx, wx + hx, 0, h, wz - hz, wz + hz, 'ramp');
      }
    }
  };

  for (const plan of getBlockPlansInChunk(cx, cz)) {
    // Außenband der neuen Stadtteile (z < 560) liegt auf Gehwegniveau, der alte Südrand auf 0,04 m.
    const planBaseY = plan.outer && plan.bounds.z0 >= 560 ? 0.04 : SIDEWALK_HEIGHT;

    // --- Promenade (Strand) und Kai (Hafen) im Südband
    if (plan.kind === 'promenade') {
      const x0 = plan.bounds.x0;
      const x1 = plan.bounds.x1;
      if (plan.bz === 18) {
        // Betonpromenade z 640..660
        concreteBuilder.addGroundQuad((x0 + x1) / 2, 650, x1 - x0, 20, 0.16, COL.promenade);
        // Niedrige Brüstung am Strandrand
        concreteBuilder.addBox((x0 + x1) / 2, 0.42, 659.6, x1 - x0, 0.52, 0.3, COL.promenadeRail);
        // Sandstrand z 660..720 (fällt zum Wasser ab)
        sandBuilder.addSlopedQuadZ(x0, x1, 660, 720, 0.05, -0.38, 0xffffff, 7);
        // Nasser, dunklerer Sandstreifen an der Wasserlinie (klare Kante zum Wasser)
        sandBuilder.addSlopedQuadZ(x0, x1, 710, 720, -0.298, -0.37, 0xc2ad84, 7);
      }
      addBenches(plan, 0.16);
      addVegetation(plan, 0.16);
      // Lichtinsel auf der Strandpromenade (additiv, 0 Draw Calls extra; auch auf Low).
      if (plan.bz === 18 && !farLod) {
        const mid = (x0 + x1) / 2;
        lampGlowBuilder.addDisc(mid, 651, 7.5, 4.2, 0.2, 0xffb066, 20, 15, 0, 0.04);
        if (detailed) {
          lampGlowBuilder.addDisc(mid - 44, 651, 5, 3, 0.2, 0x6fb8e8, 18, 10, 0, 0.04);
          lampGlowBuilder.addDisc(mid + 44, 651, 5, 3, 0.2, 0xe07ab0, 18, 10, 0, 0.04);
        }
      }
      // Stranddetails: Liegen und Sonnenschirme auf dem Sand (auch auf Low, dann weniger)
      if (plan.bz === 18) {
        const beachRng = mulberry32((plan.bx * 7919 + plan.bz * 104729 + 0xbeac) >>> 0);
        const umbrellaColors = [0xe04a3a, 0x2f8fc4, 0xf0b42a, 0x3da36a, 0xd85aa8];
        const loungers = detailed ? 4 + Math.floor(beachRng() * 3) : 2;
        for (let i = 0; i < loungers; i += 1) {
          const lx = x0 + 12 + beachRng() * (x1 - x0 - 24);
          const lz = 666 + beachRng() * 26;
          const groundY = Math.max(-0.3, 0.05 - ((lz - 660) / 60) * 0.43);
          const yaw = beachRng() * Math.PI;
          const cos = Math.cos(yaw);
          const sin = Math.sin(yaw);
          // Liege (Holzrahmen + Polster)
          concreteBuilder.addBox(lx, groundY + 0.22, lz, 0.72, 0.1, 1.9, 0xf2ede0, yaw);
          concreteBuilder.addBox(lx - sin * 0.72, groundY + 0.45, lz + cos * 0.72, 0.68, 0.08, 0.7, 0xf2ede0, yaw);
          concreteBuilder.addBox(lx, groundY + 0.12, lz, 0.6, 0.14, 1.6, 0x8a6a44, yaw);
          // Sonnenschirm daneben
          const ux = lx + cos * 2.2;
          const uz = lz - sin * 2.2;
          const color = umbrellaColors[Math.floor(beachRng() * umbrellaColors.length)]!;
          concreteBuilder.addBox(ux, groundY + 1.1, uz, 0.08, 2.2, 0.08, 0x6a6a68, yaw);
          concreteBuilder.addBox(ux, groundY + 2.25, uz, 2.3, 0.16, 2.3, color, yaw + 0.4);
          concreteBuilder.addBox(ux, groundY + 2.05, uz, 1.5, 0.14, 1.5, color, yaw + 0.4 + Math.PI / 4);
        }
      }
      continue;
    }
    if (plan.kind === 'harborQuay') {
      const x0 = plan.bounds.x0;
      const x1 = plan.bounds.x1;
      if (plan.bz === 18) {
        concreteBuilder.addGroundQuad((x0 + x1) / 2, 680, x1 - x0, 80, 0.16, COL.quay);
        // Kaikante (Wand zur Bucht)
        concreteBuilder.addBox((x0 + x1) / 2, -0.3, WATERLINE_Z - 0.3, x1 - x0, 1.1, 0.6, COL.quayWall);
      }
      // Lichtinsel am Hafenkai (warm + kühl; auch auf Low, dort nur die Hauptinsel).
      if (plan.bz === 18 && !farLod) {
        const mid = (x0 + x1) / 2;
        lampGlowBuilder.addDisc(mid, 684, 8.5, 4.6, 0.2, 0xffb066, 20, 17, 0, 0.04);
        if (detailed) {
          lampGlowBuilder.addDisc(mid - 42, 684, 5.5, 3.2, 0.2, 0x6fb8e8, 18, 11, 0, 0.04);
          lampGlowBuilder.addDisc(mid + 42, 684, 5.5, 3.2, 0.2, 0xff7a52, 18, 11, 0, 0.04);
        }
      }
      // Stege
      for (const pier of PIERS) {
        if (pier.x < bounds.x0 || pier.x >= bounds.x1) continue;
        const width = pier.halfWidth * 2;
        const length = pier.z1 - 640;
        concreteBuilder.addBox(pier.x, -0.34, 640 + length / 2, width, 0.92, length, COL.pier);
        for (let z = 648; z <= pier.z1 - 2; z += 8) {
          concreteBuilder.addBox(pier.x - pier.halfWidth + 0.4, 0.42, z, 0.28, 0.6, 0.28, COL.bollard);
          concreteBuilder.addBox(pier.x + pier.halfWidth - 0.4, 0.42, z, 0.28, 0.6, 0.28, COL.bollard);
        }
      }
      // Container auf dem Kai: echtes Container-Modell (instanziert, eingefärbt), sonst Box-Fallback.
      const containerKey = buildingAssetKeyFor('container', (k) => !!assets.get(k));
      const containerTemplate = containerKey ? assets.get(containerKey) : undefined;
      for (const c of plan.containers) {
        for (let level = 0; level < c.stack; level += 1) {
          const y = 0.16 + level * 2.64;
          if (containerTemplate && containerTemplate.key === containerKey) {
            addBuildingInstance(
              containerTemplate.key,
              composeMatrix(c.x, y, c.z, c.yaw, 6.1 / containerTemplate.aspectX, 2.6, 2.5 / containerTemplate.aspectZ),
              new THREE.Color(c.color),
            );
          } else {
            concreteBuilder.addBox(c.x, y + 1.3, c.z, 6.1, 2.6, 2.5, c.color, c.yaw);
          }
        }
        addCollider(c.x - 3.05, c.x + 3.05, 0.16, 0.16 + c.stack * 2.64, c.z - 1.25, c.z + 1.25, 'wall');
      }
      for (const t of plan.trash) destructibles.push({ kind: t.kind, x: t.x, z: t.z, yaw: t.yaw, baseY: 0.16 });
      continue;
    }

    // --- Gehwegring + Bordsteine
    const b = plan.bounds;
    const lot = plan.lot;
    const stripN = lot.z0 - b.z0;
    const stripS = b.z1 - lot.z1;
    const stripW = lot.x0 - b.x0;
    const stripE = b.x1 - lot.x1;
    const roadHalfW = roadWidthAt(b.x0) / 2;
    const roadHalfE = roadWidthAt(b.x1) / 2;
    const roadHalfN = roadWidthAt(b.z0) / 2;
    const roadHalfS = roadWidthAt(b.z1) / 2;
    const hasW = stripW > 0.05;
    const hasE = stripE > 0.05;
    const hasN = stripN > 0.05;
    const hasS = stripS > 0.05;
    const tint = SIDEWALK_TINT[district];
    const swScale = 4;

    // Gehwegstücke mit Weltkarten-UVs (0.16 m hoch).
    if (hasN) sidewalkBuilder.addBox((b.x0 + b.x1) / 2, 0.08, (b.z0 + lot.z0) / 2, b.x1 - b.x0, 0.16, stripN, tint, 0, swScale);
    if (hasS) sidewalkBuilder.addBox((b.x0 + b.x1) / 2, 0.08, (lot.z1 + b.z1) / 2, b.x1 - b.x0, 0.16, stripS, tint, 0, swScale);
    if (hasW) sidewalkBuilder.addBox((b.x0 + lot.x0) / 2, 0.08, (lot.z0 + lot.z1) / 2, stripW, 0.16, lot.z1 - lot.z0, tint, 0, swScale);
    if (hasE) sidewalkBuilder.addBox((lot.x1 + b.x1) / 2, 0.08, (lot.z0 + lot.z1) / 2, stripE, 0.16, lot.z1 - lot.z0, tint, 0, swScale);

    // Bordsteine + Kollider
    const curbW = 0.3;
    const curbH = 0.2;
    if (hasW && roadHalfW > 0) {
      concreteBuilder.addBox(b.x0 + curbW / 2, curbH / 2, (b.z0 + b.z1) / 2, curbW, curbH, b.z1 - b.z0, COL.curb);
      addCollider(b.x0, b.x0 + curbW, 0, curbH, b.z0, b.z1, 'curb');
    }
    if (hasE && roadHalfE > 0) {
      concreteBuilder.addBox(b.x1 - curbW / 2, curbH / 2, (b.z0 + b.z1) / 2, curbW, curbH, b.z1 - b.z0, COL.curb);
      addCollider(b.x1 - curbW, b.x1, 0, curbH, b.z0, b.z1, 'curb');
    }
    if (hasN && roadHalfN > 0) {
      concreteBuilder.addBox((b.x0 + b.x1) / 2, curbH / 2, b.z0 + curbW / 2, b.x1 - b.x0, curbH, curbW, COL.curb);
      addCollider(b.x0, b.x1, 0, curbH, b.z0, b.z0 + curbW, 'curb');
    }
    if (hasS && roadHalfS > 0) {
      concreteBuilder.addBox((b.x0 + b.x1) / 2, curbH / 2, b.z1 - curbW / 2, b.x1 - b.x0, curbH, curbW, COL.curb);
      addCollider(b.x0, b.x1, 0, curbH, b.z1 - curbW, b.z1, 'curb');
    }
    // Farbige Bordstein-Markierungen (Halteverbot gelb/rot, nur High/Medium): kurze Farbsegmente.
    if (detailed && !farLod) {
      const paintRng = mulberry32(((plan.bx * 911 + plan.bz * 3571) ^ 0x7c3a) >>> 0);
      const paintColors = [0xe8c23a, 0xc94a3a, 0xe8c23a, 0xe6e2d6];
      const paintY = curbH + 0.006;
      const paintSeg = (x: number, z: number, len: number, alongX: boolean, color: number) => {
        const pw = alongX ? len : curbW + 0.02;
        const pd = alongX ? curbW + 0.02 : len;
        concreteBuilder.addBox(x, paintY, z, pw, 0.012, pd, color);
      };
      if (hasW && paintRng() < 0.55) {
        const z0 = b.z0 + 4 + paintRng() * Math.max(0, b.z1 - b.z0 - 22);
        paintSeg(b.x0 + curbW / 2, z0 + 4, 8, false, paintColors[Math.floor(paintRng() * paintColors.length)]!);
      }
      if (hasE && paintRng() < 0.55) {
        const z0 = b.z0 + 4 + paintRng() * Math.max(0, b.z1 - b.z0 - 22);
        paintSeg(b.x1 - curbW / 2, z0 + 4, 8, false, paintColors[Math.floor(paintRng() * paintColors.length)]!);
      }
      if (hasN && paintRng() < 0.5) {
        const x0 = b.x0 + 4 + paintRng() * Math.max(0, b.x1 - b.x0 - 22);
        paintSeg(x0 + 4, b.z0 + curbW / 2, 8, true, paintColors[Math.floor(paintRng() * paintColors.length)]!);
      }
      if (hasS && paintRng() < 0.5) {
        const x0 = b.x0 + 4 + paintRng() * Math.max(0, b.x1 - b.x0 - 22);
        paintSeg(x0 + 4, b.z1 - curbW / 2, 8, true, paintColors[Math.floor(paintRng() * paintColors.length)]!);
      }
    }

    // --- Grundstücksfläche
    const lotW = lot.x1 - lot.x0;
    const lotD = lot.z1 - lot.z0;
    const lotCX = (lot.x0 + lot.x1) / 2;
    const lotCZ = (lot.z0 + lot.z1) / 2;
    if (lotW > 0.5 && lotD > 0.5) {
      if (plan.surface === 'concrete') {
        const lotTint = district === 'downtown' ? 0xb4b8c0 : district === 'altstadt' ? 0xc8b8a2 : district === 'neonstrip' ? 0xb0a8c4 : district === 'industrie' ? 0xb8b2a6 : 0xd2cdc0;
        concreteBuilder.addGroundQuad(lotCX, lotCZ, lotW, lotD, planBaseY, lotTint);
      }
      else if (plan.surface === 'grass') grassBuilder.addGroundQuad(lotCX, lotCZ, lotW, lotD, planBaseY, 0xffffff, 7);
      else if (plan.surface === 'sand') sandBuilder.addGroundQuad(lotCX, lotCZ, lotW, lotD, planBaseY, 0xffffff, 7);
      else if (plan.surface === 'asphalt') roadBuilder.addGroundQuad(lotCX, lotCZ, lotW, lotD, planBaseY, 0xffffff, 7);
    }

    // --- Parkwege, Blumenbeete und zusätzliche Bänke in Parks/Plätzen
    if (plan.kind === 'park' || plan.kind === 'beachPark' || plan.kind === 'plaza' || plan.kind === 'parkPond' || plan.kind === 'market') {
      const pathTint = plan.kind === 'plaza' || plan.kind === 'market' ? 0xc8c2b4 : 0xd9cfb6;
      const pathY = planBaseY + 0.012;
      concreteBuilder.addGroundQuad(lotCX, lotCZ, lotW - 3, 2.4, pathY, pathTint);
      concreteBuilder.addGroundQuad(lotCX, lotCZ, 2.4, lotD - 3, pathY, pathTint);
      // Zwei einfache Holzbänke am Weg (günstig, ohne Kollider)
      for (const s of [-1, 1]) {
        const bx = lotCX + s * 10;
        const bz = lotCZ + 2.2;
        concreteBuilder.addBox(bx, planBaseY + 0.46, bz, 1.9, 0.1, 0.5, COL.benchWood);
        concreteBuilder.addBox(bx, planBaseY + 0.78, bz + 0.24, 1.9, 0.42, 0.1, COL.benchWood);
        concreteBuilder.addBox(bx - 0.7, planBaseY + 0.22, bz, 0.12, 0.44, 0.46, COL.benchMetal);
        concreteBuilder.addBox(bx + 0.7, planBaseY + 0.22, bz, 0.12, 0.44, 0.46, COL.benchMetal);
      }
      if (plan.kind === 'plaza') {
        // Blumenbeete rund um das Denkmal (farbige Flächen, günstig)
        const bedColors = [0xd85a7a, 0xe8b23a, 0x7a5ad8, 0xe86a3a];
        for (let i = 0; i < 4; i += 1) {
          const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
          const fx = lotCX + Math.cos(a) * 13;
          const fz = lotCZ + Math.sin(a) * 13;
          concreteBuilder.addGroundQuad(fx, fz, 3.2, 3.2, pathY + 0.004, 0x4f6a3a);
          concreteBuilder.addGroundQuad(fx, fz, 2.4, 2.4, pathY + 0.008, bedColors[i]!);
        }
      }
    }

    // --- Gebäude, Vegetation, Bänke, Rampe
    addBuildingsToBatch(plan.buildings, planBaseY);
    addVegetation(plan, planBaseY);
    addAvenueTrees(plan, planBaseY);
    addBenches(plan, planBaseY);
    addRampGeometry(plan);

    // --- Stadtleben der neuen Stadtteile: Marktstände, Teich, Baustelle
    const lifeRng = mulberry32(((plan.bx * 73856093) ^ (plan.bz * 19349663) ^ 0x5fa1) >>> 0);
    if (plan.kind === 'market') {
      const stallColors = [0xd9534f, 0xf0ad4e, 0x5bc0de, 0x6fbf73, 0xb07ad8];
      const count = detailed ? 6 : 4;
      for (let i = 0; i < count; i += 1) {
        const a = (i / count) * Math.PI * 2 + 0.35;
        const sx = lotCX + Math.cos(a) * 16;
        const sz = lotCZ + Math.sin(a) * 16;
        const yaw = -a + Math.PI / 2;
        const col = stallColors[i % stallColors.length]!;
        concreteBuilder.addBox(sx, planBaseY + 0.5, sz, 2.8, 1.0, 1.2, 0x8a6a44, yaw);
        concreteBuilder.addBox(sx, planBaseY + 1.08, sz, 3.0, 0.12, 1.4, 0xe8dcc0, yaw);
        for (const s of [-1.2, 1.2]) {
          concreteBuilder.addBox(sx + Math.cos(yaw) * s, planBaseY + 1.7, sz - Math.sin(yaw) * s, 0.1, 1.4, 0.1, 0x5a4632, yaw);
        }
        concreteBuilder.addBox(sx, planBaseY + 2.45, sz, 3.3, 0.16, 1.9, col, yaw);
        addCollider(sx - 1.5, sx + 1.5, planBaseY, planBaseY + 1.3, sz - 0.7, sz + 0.7, 'wall');
      }
      if (!farLod) lampGlowBuilder.addDisc(lotCX, lotCZ, 18, 18, planBaseY + 0.035, 0xffc76b, 22, 14, 0, 0.045);
    }
    if (plan.kind === 'parkPond' && plan.pond) {
      const pond = plan.pond;
      const pondGeo = new THREE.CircleGeometry(1, 28);
      pondGeo.rotateX(-Math.PI / 2);
      // Eigenes, helles Teich-Material (die Meeres-Wasserfläche ist dunkler und für Wellen-Shader gedacht).
      if (!pondWaterMat) {
        pondWaterMat = new THREE.MeshStandardMaterial({ color: 0x3f95c8, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.88, envMapIntensity: 1.2 });
      }
      const pondMesh = new THREE.Mesh(pondGeo, pondWaterMat);
      pondMesh.name = `pond_${key}`;
      pondMesh.position.set(pond.x, planBaseY + 0.08, pond.z);
      pondMesh.scale.set(pond.rx, 1, pond.rz);
      root.add(pondMesh);
      // Steinerne Umrandung + flache Teich-Kollision (niemand läuft ins Wasser).
      // Umrandung liegt unter dem Wasserspiegel, damit der Teich sichtbar bleibt.
      concreteBuilder.addBox(pond.x, planBaseY + 0.02, pond.z, pond.rx * 2 + 1.4, 0.08, pond.rz * 2 + 1.4, 0xb9b2a4, 0);
      addCollider(pond.x - pond.rx, pond.x + pond.rx, planBaseY, planBaseY + 0.7, pond.z - pond.rz, pond.z + pond.rz, 'wall');
      if (!farLod) lampGlowBuilder.addDisc(pond.x, pond.z, pond.rx * 0.9, pond.rz * 0.9, planBaseY + 0.08, 0x6fb8e8, 22, 8, 0, 0.03);
    }
    if (plan.construction) {
      const dirtW = Math.max(8, lotW - 4);
      const dirtD = Math.max(8, lotD - 4);
      concreteBuilder.addGroundQuad(lotCX, lotCZ, dirtW, dirtD, planBaseY + 0.012, 0x7a5a3a);
      const barriers = detailed ? 10 : 5;
      for (let i = 0; i < barriers; i += 1) {
        const t = i / barriers;
        const horiz = i % 2 === 0;
        const bx2 = horiz ? lot.x0 + 4 + t * (lotW - 8) : i < barriers / 2 ? lot.x0 + 1.5 : lot.x1 - 1.5;
        const bz2 = horiz ? (i < barriers / 2 ? lot.z0 + 1.5 : lot.z1 - 1.5) : lot.z0 + 4 + t * (lotD - 8);
        concreteBuilder.addBox(bx2, planBaseY + 0.55, bz2, horiz ? 2.2 : 0.18, 1.0, horiz ? 0.18 : 2.2, i % 4 < 2 ? 0xd9433a : 0xf2f0e8, 0);
      }
      concreteBuilder.addBox(lotCX - 6, planBaseY + 0.7, lotCZ + 4, 7, 1.4, 5, 0x8a6a44, 0.3);
      concreteBuilder.addBox(lotCX + 7, planBaseY + 0.9, lotCZ - 5, 3.6, 1.8, 2.4, 0x2f6f8a, 0);
      addCollider(lotCX + 5.2, lotCX + 8.8, planBaseY, planBaseY + 1.8, lotCZ - 6.2, lotCZ - 3.8, 'wall');
      for (let i = 0; i < (detailed ? 3 : 1); i += 1) {
        concreteBuilder.addBox(lotCX + 2, planBaseY + 0.35 + i * 0.5, lotCZ + 8, 4.2, 0.5, 0.5, 0x9a9a94, 0.05 * i);
      }
      if (!farLod) {
        lampGlowBuilder.addDisc(lotCX, lotCZ, 9, 7, planBaseY + 0.04, 0xffb066, 18, 8, 0, 0.04);
        signRequests.push({ label: 'baustelle', x: lotCX, y: planBaseY + 2.2, z: lot.z0 + 2.6, yaw: 0, w: 2.4, h: 0.65 });
      }
    }

    // --- Mikro-Details: Grasbüschel, Blumen, Unkraut, Müllbeutel, Betonabsperrung
    const microRng = mulberry32(((plan.bx * 2654435761) ^ (plan.bz * 40503) ^ 0x3c6e) >>> 0);
    const grassTpl = assets.get('real2-grass');
    const flowerTpl = assets.get('real2-flower');
    const trashTpl = assets.get('real2-trashbag');
    const barrierTpl = assets.get('real2-barrier');
    const grassSpots = quality === 2 ? 7 : quality === 1 ? 4 : 2;
    if (!farLod && grassTpl && grassTpl.parts.length > 0) {
      let placed = 0;
      let guard = 0;
      while (placed < grassSpots && guard < grassSpots * 4) {
        guard += 1;
        const edge = Math.floor(microRng() * 4);
        const t = 4 + microRng() * Math.max(1, (edge < 2 ? lotW : lotD) - 8);
        const gx = edge === 0 ? lot.x0 + 1.2 : edge === 1 ? lot.x1 - 1.2 : lot.x0 + t;
        const gz = edge === 2 ? lot.z0 + 1.2 : edge === 3 ? lot.z1 - 1.2 : lot.z0 + t;
        if (gx < b.x0 + 1 || gx > b.x1 - 1 || gz < b.z0 + 1 || gz > b.z1 - 1) continue;
        const gy = getGroundHeight(gx, gz);
        if (!Number.isFinite(gy) || gy < -0.1) continue;
        const h = 0.24 + microRng() * 0.26;
        addPropInstance(
          'real2-grass',
          composeMatrix(gx, gy + 0.015, gz, microRng() * Math.PI * 2, h * grassTpl.aspectX * 0.95, h, h * grassTpl.aspectZ * 0.95),
        );
        placed += 1;
      }
    }
    if (!farLod && quality > 0 && flowerTpl && flowerTpl.parts.length > 0 && (plan.kind === 'park' || plan.kind === 'plaza' || plan.kind === 'beachPark')) {
      const flowers = quality === 2 ? 6 : 3;
      for (let i = 0; i < flowers; i += 1) {
        const fx = lot.x0 + 3 + microRng() * Math.max(1, lotW - 6);
        const fz = lot.z0 + 3 + microRng() * Math.max(1, lotD - 6);
        const fy = getGroundHeight(fx, fz);
        if (!Number.isFinite(fy)) continue;
        const h = 0.34 + microRng() * 0.22;
        addPropInstance(
          'real2-flower',
          composeMatrix(fx, fy + 0.01, fz, microRng() * Math.PI * 2, h * flowerTpl.aspectX, h, h * flowerTpl.aspectZ),
        );
      }
    }
    if (!farLod && detailed && trashTpl && trashTpl.parts.length > 0 && microRng() < 0.42) {
      const tx = lot.x0 + 1.6 + microRng() * Math.max(1, lotW - 3.2);
      const tz = lot.z1 - 1.4;
      const ty = getGroundHeight(tx, tz);
      if (Number.isFinite(ty)) {
        const h = 0.62 + microRng() * 0.18;
        addPropInstance(
          'real2-trashbag',
          composeMatrix(tx, ty + 0.01, tz, microRng() * Math.PI * 2, h * trashTpl.aspectX, h, h * trashTpl.aspectZ),
        );
      }
    }
    if (!farLod && detailed && barrierTpl && barrierTpl.parts.length > 0 && (plan.ramps.length > 0 || microRng() < 0.12)) {
      const bx = plan.ramps.length > 0 ? plan.ramps[0]!.x + plan.ramps[0]!.length * 0.8 : lot.x0 + 2.5;
      const bz = plan.ramps.length > 0 ? plan.ramps[0]!.z + 3.4 : lot.z1 - 2.2;
      const by = getGroundHeight(bx, bz);
      if (Number.isFinite(by) && bx > b.x0 + 1 && bx < b.x1 - 1) {
        const h = 0.82;
        addPropInstance(
          'real2-barrier',
          composeMatrix(bx, by + 0.01, bz, plan.ramps.length > 0 ? plan.ramps[0]!.yaw : 0, h * barrierTpl.aspectX, h, h * barrierTpl.aspectZ),
        );
      }
    }

    // Straßenmöbel aus echten Modellen: Hydrant am Blockrand, Pflanzkübel in Parks/Plätzen.
    const hydrantTemplate = assets.get('real-hydrant');
    if (!farLod && hydrantTemplate && hydrantTemplate.parts.length > 0) {
      const hx = b.x0 + 2.4;
      const hz = b.z0 + 2.4;
      const hy = getGroundHeight(hx, hz) + 0.01;
      const h = 0.8;
      addPropInstance(
        'real-hydrant',
        composeMatrix(hx, Number.isFinite(hy) ? hy : planBaseY, hz, ((plan.bx * 7 + plan.bz * 13) % 4) * (Math.PI / 2), h * hydrantTemplate.aspectX, h, h * hydrantTemplate.aspectZ),
      );
    }
    const planterTemplate = assets.get('real-planter');
    if (!farLod && quality > 0 && planterTemplate && planterTemplate.parts.length > 0 && (plan.kind === 'park' || plan.kind === 'plaza' || plan.kind === 'beachPark')) {
      const p1x = lot.x0 + 3.2;
      const p1z = lot.z0 + 3.2;
      const p2x = lot.x1 - 3.2;
      const p2z = lot.z1 - 3.2;
      for (const [px, pz, yaw] of [[p1x, p1z, 0], [p2x, p2z, Math.PI]] as const) {
        const py = getGroundHeight(px, pz);
        const h = 0.95;
        addPropInstance(
          'real-planter',
          composeMatrix(px, Number.isFinite(py) ? py : planBaseY, pz, yaw, h * planterTemplate.aspectX, h, h * planterTemplate.aspectZ),
        );
      }
    }

    // --- Containerstapel
    for (const c of plan.containers) {
      for (let level = 0; level < c.stack; level += 1) {
        concreteBuilder.addBox(c.x, planBaseY + 1.3 + level * 2.64, c.z, 6.1, 2.6, 2.5, c.color, c.yaw);
      }
      addCollider(c.x - 3.05, c.x + 3.05, planBaseY, planBaseY + c.stack * 2.64, c.z - 1.25, c.z + 1.25, 'wall');
    }

    // --- Denkmal auf Plätzen
    if (plan.monument) {
      const m = plan.monument;
      const size = m.size;
      concreteBuilder.addBox(m.x, planBaseY + 0.4, m.z, size + 1.2, 0.8, size + 1.2, COL.monumentDark);
      concreteBuilder.addBox(m.x, planBaseY + 0.56, m.z, size, 0.14, size, COL.monumentWater);
      concreteBuilder.addBox(m.x, planBaseY + 0.9 + m.height / 2, m.z, size * 0.34, m.height, size * 0.34, COL.monument);
      concreteBuilder.addBox(m.x, planBaseY + 0.9 + m.height + 0.35, m.z, size * 0.6, 0.7, size * 0.6, COL.monument);
      // Lichtinsel um das Denkmal (nur High/Medium)
      if (detailed && !farLod) {
        lampGlowBuilder.addDisc(m.x, m.z, 6.5, 6.5, planBaseY + 0.03, 0xffb066, 20, 13, 0, 0.04);
        lampGlowBuilder.addDisc(m.x - 12, m.z, 4, 4, planBaseY + 0.03, 0x6fb8e8, 16, 8, 0, 0.04);
      }
      addCollider(m.x - size / 2 - 0.6, m.x + size / 2 + 0.6, planBaseY, planBaseY + 0.8, m.z - size / 2 - 0.6, m.z + size / 2 + 0.6, 'wall');
      addCollider(m.x - size * 0.2, m.x + size * 0.2, planBaseY, planBaseY + 1 + m.height + 0.7, m.z - size * 0.2, m.z + size * 0.2, 'wall');
    }

    // --- Parkbuchten-Markierungen
    for (const line of plan.parkingLines) {
      const clipped = {
        x0: Math.max(line.x - line.sx / 2, lot.x0),
        x1: Math.min(line.x + line.sx / 2, lot.x1),
        z0: Math.max(line.z - line.sz / 2, lot.z0),
        z1: Math.min(line.z + line.sz / 2, lot.z1),
      };
      if (clipped.x1 - clipped.x0 < 0.05 || clipped.z1 - clipped.z0 < 0.05) continue;
      markingBuilder.addGroundQuad(
        (clipped.x0 + clipped.x1) / 2,
        (clipped.z0 + clipped.z1) / 2,
        clipped.x1 - clipped.x0,
        clipped.z1 - clipped.z0,
        planBaseY + 0.02,
        0xf1f0e6,
      );
    }

    // --- Straßenmöbel (zerstörbar)
    const planLamps: { x: number; z: number; yaw: number }[] = [];
    for (const lamp of plan.lamps) {
      const lampBaseY = getGroundHeight(lamp.x, lamp.z);
      destructibles.push({ kind: 'lamp', x: lamp.x, z: lamp.z, yaw: lamp.yaw, baseY: lampBaseY });
      planLamps.push({ x: lamp.x, z: lamp.z, yaw: lamp.yaw });
      // Warmer Lichtkegel der Laterne auf dem Boden (Additive, nachts über setWindowGlow).
      if (!farLod) {
        const headX = lamp.x + Math.cos(lamp.yaw) * 1.1;
        const headZ = lamp.z - Math.sin(lamp.yaw) * 1.1;
        const headGround = getGroundHeight(headX, headZ);
        lampGlowBuilder.addDisc(headX, headZ, 3.0, 3.0, headGround + 0.035, 0xffb066, 18, 6.0, 0, 0.06);
        // Leuchtkegel unter der Laterne nur ab Mittel (Low spart den zusätzlichen Draw Call).
        if (detailed) lampConeDefs.push({ x: headX, y: headGround, z: headZ });
      }
    }
    for (const trash of plan.trash) destructibles.push({ kind: trash.kind, x: trash.x, z: trash.z, yaw: trash.yaw, baseY: getGroundHeight(trash.x, trash.z) });
    for (const fence of plan.fences) destructibles.push({ kind: 'fence', x: fence.x, z: fence.z, yaw: fence.yaw, baseY: planBaseY });
    // Stadtteil-Charakter: Schilder, Neonkrone, Kiosk und Bushaltestelle (günstig, deterministisch je Block).
    if (!farLod) {
      if (plan.buildings.length > 0) {
        const first = plan.buildings[0]!;
        const signLabel =
          plan.district === 'altstadt'
            ? 'altstadt'
            : plan.district === 'wohnpark'
              ? 'lindenpark'
              : plan.district === 'neonstrip'
                ? lifeRng() < 0.4
                  ? 'neonstrip'
                  : lifeRng() < 0.5
                    ? 'casino'
                    : 'kino'
                : plan.district === 'industrie'
                  ? 'industrie'
                  : null;
        if (signLabel) {
          const sw = Math.min(first.w * 0.62, 8.5);
          signRequests.push({
            label: signLabel,
            x: first.x + Math.sin(first.yaw) * (first.d / 2 + 0.09),
            y: planBaseY + Math.min(first.h - 1.2, 5.2),
            z: first.z + Math.cos(first.yaw) * (first.d / 2 + 0.09),
            yaw: first.yaw,
            w: sw,
            h: 1.5,
          });
          if (plan.district === 'neonstrip' && detailed) {
            const neonCols = [0xff4fd8, 0x35d7ff, 0xffd23f, 0x7dff8a];
            const nc = neonCols[Math.floor(lifeRng() * neonCols.length)]!;
            buildingBuilders.neon.addBox(first.x, planBaseY + first.h + 0.22, first.z, first.w * 0.72, 0.24, first.d * 0.72, nc, first.yaw);
          }
        }
      }
      // Bushaltestelle am Nord- oder Südgehweg (nur Mittel/Hoch, nicht auf Low).
      if (detailed && lifeRng() < 0.16 && (hasN || hasS)) {
        const north = hasN;
        const half = north ? roadHalfN : roadHalfS;
        const stripEdge = north ? b.z0 + half : b.z1 - half;
        const sz = north ? stripEdge + 2.0 : stripEdge - 2.0;
        const sx = lotCX + 10;
        concreteBuilder.addBox(sx, planBaseY + 2.5, sz, 4.2, 0.12, 1.5, 0x2c3238, 0);
        for (const s of [-1.8, 1.8]) {
          concreteBuilder.addBox(sx + s, planBaseY + 1.25, sz + (north ? 0.55 : -0.55), 0.12, 2.5, 0.12, 0x3a4148, 0);
        }
        concreteBuilder.addBox(sx, planBaseY + 1.5, sz + (north ? 0.62 : -0.62), 3.9, 1.7, 0.08, 0x7fb6c8, 0);
        concreteBuilder.addBox(sx, planBaseY + 0.5, sz, 2.6, 0.1, 0.45, 0xb98a54, 0);
        concreteBuilder.addBox(sx + 2.6, planBaseY + 1.6, sz, 0.08, 3.2, 0.08, 0x252a30, 0);
        signRequests.push({ label: 'haltestelle', x: sx + 2.6, y: planBaseY + 3.1, z: sz + (north ? 0.08 : -0.08), yaw: 0, w: 1.4, h: 0.42 });
        addCollider(sx - 2.0, sx + 2.0, planBaseY, planBaseY + 1.6, sz - 0.1, sz + 0.1, 'wall');
      }
      // Straßenkiosk am Gehweg (nur Mittel/Hoch).
      if (detailed && lifeRng() < 0.1 && (hasN || hasW)) {
        const kx = hasN ? lotCX - 12 : (b.x0 + roadHalfW + lot.x0) / 2 + 0.4;
        const kz = hasN ? (b.z0 + roadHalfN + lot.z0) / 2 : lotCZ - 12;
        concreteBuilder.addBox(kx, planBaseY + 1.2, kz, 2.2, 2.4, 2.0, 0x2f4a5a, 0);
        concreteBuilder.addBox(kx, planBaseY + 2.5, kz, 2.6, 0.14, 2.4, 0xd9534f, 0);
        concreteBuilder.addBox(kx, planBaseY + 1.5, kz + 1.02, 1.6, 0.8, 0.06, 0x9fd8e8, 0);
        concreteBuilder.addBox(kx, planBaseY + 2.1, kz + 1.06, 1.9, 0.45, 0.06, 0xffd23f, 0);
        addCollider(kx - 1.1, kx + 1.1, planBaseY, planBaseY + 2.4, kz - 1.0, kz + 1.0, 'wall');
      }
    }
    // Kabel zwischen Laternen in Wohnstraßen und Altstadt (dünne dunkle Spannseile, Teil des Detail-Merges).
    if ((district === 'residential' || district === 'wohnpark' || district === 'altstadt') && detailed && !farLod && planLamps.length > 1) {
      for (let i = 0; i < planLamps.length - 1; i += 1) {
        const a = planLamps[i]!;
        const c = planLamps[i + 1]!;
        const dx = c.x - a.x;
        const dz = c.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 4 || dist > 46) continue;
        const yaw = Math.atan2(-dz, dx);
        const segments = Math.max(2, Math.round(dist / 9));
        for (let s = 0; s < segments; s += 1) {
          const t0 = s / segments;
          const t1 = (s + 1) / segments;
          const tm = (t0 + t1) / 2;
          const sag = Math.sin(tm * Math.PI) * 0.55;
          detailBuilder.addBox(a.x + dx * tm, 5.35 - sag, a.z + dz * tm, dist / segments + 0.04, 0.028, 0.028, 0x14161a, yaw);
        }
      }
    }
  }

  // ---------------------------------------------------------------- Leitplanken an der Ringautobahn
  {
    const ringHalf = 10;
    const rails: { edge: number; fixed: 'x' | 'z'; sign: number }[] = [];
    for (const coord of [-560, 560]) {
      if (coord >= bounds.x0 - 0.01 && coord < bounds.x1 + 0.01) rails.push({ edge: coord + Math.sign(coord) * (ringHalf + 1.0), fixed: 'z', sign: Math.sign(coord) });
      if (coord >= bounds.z0 - 0.01 && coord < bounds.z1 + 0.01) rails.push({ edge: coord + Math.sign(coord) * (ringHalf + 1.0), fixed: 'x', sign: Math.sign(coord) });
    }
    const step = detailed ? 4 : 8;
    for (const rail of rails) {
      const start = rail.fixed === 'z' ? bounds.z0 : bounds.x0;
      const end = rail.fixed === 'z' ? bounds.z1 : bounds.x1;
      for (let s = start + 1; s < end - 1; s += step) {
        const mid = s + step / 2;
        if (rail.fixed === 'z') {
          detailBuilder.addBox(rail.edge, 0.72, mid, 0.14, 0.3, step - 0.1, 0xb9bfc5);
          if (detailed) {
            detailBuilder.addBox(rail.edge, 0.46, mid, 0.1, 0.16, 3.9, 0x8f969c);
            detailBuilder.addBox(rail.edge, 0.42, s, 0.12, 0.84, 0.12, 0x5c6268);
          }
        } else {
          detailBuilder.addBox(mid, 0.72, rail.edge, step - 0.1, 0.3, 0.14, 0xb9bfc5);
          if (detailed) {
            detailBuilder.addBox(mid, 0.46, rail.edge, 3.9, 0.16, 0.1, 0x8f969c);
            detailBuilder.addBox(s, 0.42, rail.edge, 0.12, 0.84, 0.12, 0x5c6268);
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- Ampeln
  for (const inter of INTERSECTIONS) {
    const gx = inter.x;
    const gz = inter.z;
    {
      if (chunkIndexFromCoord(gx) !== cx || chunkIndexFromCoord(gz) !== cz) continue;
      if (!isSignalizedIntersection(gx, gz)) continue;
      const halfX = verticalRoadWidthAt(gx) / 2;
      const halfZ = horizontalRoadWidthAt(gz) / 2;
      const nodeId = nodeIdAt(gx, gz);
      const corners: { sx: number; sz: number; fx: number; fz: number; group: SignalGroup }[] = [
        { sx: 1, sz: 1, fx: 1, fz: 0, group: 'ew' },
        { sx: -1, sz: -1, fx: -1, fz: 0, group: 'ew' },
        { sx: 1, sz: -1, fx: 0, fz: 1, group: 'ns' },
        { sx: -1, sz: 1, fx: 0, fz: -1, group: 'ns' },
      ];
      for (const corner of corners) {
        const px = gx + corner.sx * (halfX + 1.4);
        const pz = gz + corner.sz * (halfZ + 1.4);
        concreteBuilder.addBox(px, 0.16 + 2.25, pz, 0.18, 4.5, 0.18, COL.signPole);
        concreteBuilder.addBox(px, 0.16 + 4.3, pz, 0.5, 0.12, 0.5, COL.signVisor);
        const bx = Math.abs(corner.fz) > 0.5 ? 0.44 : 0.26;
        const bz = Math.abs(corner.fx) > 0.5 ? 0.44 : 0.26;
        const boxY = 0.16 + 4.2;
        concreteBuilder.addBox(px, boxY, pz, bx, 1.2, bz, COL.signHousing);
        concreteBuilder.addBox(px, boxY + 0.64, pz, bx + 0.08, 0.08, bz + 0.08, COL.signVisor);
        concreteBuilder.addBox(px, boxY - 0.64, pz, bx + 0.08, 0.08, bz + 0.08, COL.signVisor);
        const off = 0.24;
        const lampYs = [boxY + 0.36, boxY, boxY - 0.36];
        for (let lamp = 0; lamp < 3; lamp += 1) {
          signalLampDefs.push({
            nodeId,
            group: corner.group,
            lamp: lamp as 0 | 1 | 2,
            x: px + corner.fx * off,
            y: lampYs[lamp]!,
            z: pz + corner.fz * off,
          });
        }
        // Pfosten-Kollider (dünn, aber dick genug für Fahrzeuge)
        addCollider(px - 0.16, px + 0.16, 0.16, 5.0, pz - 0.16, pz + 0.16, 'wall');
        // Straßenschild an der ersten Ecke jeder Kreuzung (ein Schild je Kreuzung,
        // Name je Chunk fest → nur ein Material/InstancedMesh pro Chunk; auch auf Low).
        if (!farLod && corner === corners[0]) {
          const name = STREET_SIGN_NAMES[Math.abs(cx * 7 + cz * 13) % STREET_SIGN_NAMES.length]!;
          const sx = gx + corner.sx * (halfX + 1.4);
          const sz = gz + corner.sz * (halfZ + 1.4);
          concreteBuilder.addBox(sx, 0.16 + 1.9, sz, 0.08, 3.8, 0.08, COL.signPole);
          decalRequests.push({ type: 'sign', variant: name, x: sx, y: 0.16 + 3.1, z: sz + 0.06, yaw: 0, w: 1.9, h: 0.48 });
        }
      }
    }
  }

  // ---------------------------------------------------------------- Meshes aus den Sammlern
  const addMergedMesh = (builder: GeoBuilder, material: THREE.Material, name: string, shadows: boolean): void => {
    const geometry = builder.build();
    if (!geometry) return;
    merged.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `${name}_${key}`;
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    root.add(mesh);
  };
  addMergedMesh(roadBuilder, materials.road, 'roads', false);
  addMergedMesh(sidewalkBuilder, materials.sidewalk, 'sidewalk', false);
  addMergedMesh(grassBuilder, materials.grass, 'grass', false);
  addMergedMesh(sandBuilder, materials.sand, 'sand', false);
  addMergedMesh(concreteBuilder, materials.concrete, 'concrete', true);
  addMergedMesh(markingBuilder, materials.markings, 'markings', false);
  addMergedMesh(detailBuilder, materials.streetDetail, 'streetdetail', false);
  const puddleGeo = puddleBuilder.build();
  if (puddleGeo) {
    merged.push(puddleGeo);
    const puddleMesh = new THREE.Mesh(puddleGeo, materials.puddle);
    puddleMesh.name = `puddles_${key}`;
    puddleMesh.castShadow = false;
    puddleMesh.receiveShadow = false;
    puddleMesh.renderOrder = 1;
    root.add(puddleMesh);
  }
  const lampGlowGeo = lampGlowBuilder.build();
  if (lampGlowGeo) {
    merged.push(lampGlowGeo);
    const lampGlowMesh = new THREE.Mesh(lampGlowGeo, materials.lampGlow);
    lampGlowMesh.name = `lampglow_${key}`;
    lampGlowMesh.castShadow = false;
    lampGlowMesh.receiveShadow = false;
    lampGlowMesh.renderOrder = 2;
    root.add(lampGlowMesh);
  }
  if (lampConeDefs.length > 0) {
    // Warme Lichtkegel in der Luft unter den Straßenlaternen (ein Mesh je Chunk, nachts sichtbar).
    const coneParts: THREE.BufferGeometry[] = [];
    for (const cone of lampConeDefs) {
      const geometry = new THREE.CylinderGeometry(0.14, 2.5, 5.4, 8, 1, true);
      geometry.translate(cone.x, cone.y + 2.85, cone.z);
      coneParts.push(geometry);
    }
    const coneMerged = mergeGeometries(coneParts, false);
    for (const part of coneParts) part.dispose();
    if (coneMerged) {
      merged.push(coneMerged);
      const lampConeMesh = new THREE.Mesh(coneMerged, materials.lampCone);
      lampConeMesh.name = `lampcone_${key}`;
      lampConeMesh.castShadow = false;
      lampConeMesh.receiveShadow = false;
      lampConeMesh.renderOrder = 2;
      root.add(lampConeMesh);
    }
  }

  // ---------------------------------------------------------------- Gebäude (mehrteilig, echte Fassaden)
  addLandmarks(cx, cz, buildingBuilders, signRequests);
  for (const fk of facadeKeys) {
    addMergedMesh(buildingBuilders[fk], materials.facades[fk], `bld_${fk}`, true);
  }
  addMergedMesh(buildingBuilders.windowGlass, materials.windowGlass, 'bld_glass', false);
  addMergedMesh(buildingBuilders.windowLit, materials.windowLit, 'bld_winlit', false);
  addMergedMesh(buildingBuilders.shopWindow, materials.shopWindow, 'bld_shop', false);
  // Warme Fenster beleuchten im Bloom-Pass mit (Layer 1, Low rendert ohne Post).
  for (const child of root.children) {
    if (child.name === `bld_winlit_${key}`) enableBloom(child);
  }
  // Leuchtschilder + Neonflächen: beide über denselben Texturatlas in EINEM Mesh
  // (Neon nutzt die weiße Atlas-Zelle + Vertex-Farbe). Bloom bleibt über den Layer erhalten.
  {
    const signQuads: AtlasQuad[] = signRequests.map((sign) => ({
      x: sign.x,
      y: sign.y,
      z: sign.z,
      yaw: sign.yaw,
      w: sign.w,
      h: sign.h,
      uv: materials.signAtlasCell(sign.label),
    }));
    const signGeo = buildAtlasQuads(signQuads);
    const neonGeo = buildingBuilders.neon.build();
    if (neonGeo) {
      const white = materials.signAtlasWhiteCell;
      const wu = (white[0] + white[2]) / 2;
      const wv = (white[1] + white[3]) / 2;
      const uvAttr = neonGeo.getAttribute('uv');
      for (let i = 0; i < uvAttr.count; i += 1) uvAttr.setXY(i, wu, wv);
      uvAttr.needsUpdate = true;
    }
    let glowGeo: THREE.BufferGeometry | null = signGeo;
    if (signGeo && neonGeo) {
      glowGeo = mergeGeometries([signGeo, neonGeo], false);
      signGeo.dispose();
      neonGeo.dispose();
    } else if (!glowGeo && neonGeo) {
      glowGeo = neonGeo;
    }
    if (glowGeo) {
      merged.push(glowGeo);
      const mesh = new THREE.Mesh(glowGeo, materials.signAtlas);
      mesh.name = `signs_${key}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      enableBloom(mesh);
      root.add(mesh);
    }
  }
  // Graffiti, Plakate und Straßenschilder: alle über denselben Atlas in EINEM Mesh je Chunk.
  const decalQuads: AtlasQuad[] = [];
  for (const decal of decalRequests) {
    const uv = materials.decalCell(decal.type, decal.variant);
    if (!uv) continue;
    decalQuads.push({ x: decal.x, y: decal.y, z: decal.z, yaw: decal.yaw, w: decal.w, h: decal.h, uv });
  }
  if (decalQuads.length > 0) {
    const decalGeo = buildAtlasQuads(decalQuads);
    if (decalGeo) {
      merged.push(decalGeo);
      const mesh = new THREE.Mesh(decalGeo, materials.decalAtlas);
      mesh.name = `decals_${key}`;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      root.add(mesh);
    }
  }

  // ---------------------------------------------------------------- Instanzen: echte Gebäude-Modelle (je Vorlage 1 Draw Call)
  const buildingFull: THREE.Object3D[] = [];
  const buildingLod: THREE.Object3D[] = [];
  const buildBuildingMeshes = (
    batches: Map<string, { model: string; matrices: THREE.Matrix4[]; colors: (THREE.Color | null)[] | null }>,
    kind: 'full' | 'lod',
  ): void => {
    for (const batch of batches.values()) {
      const template = assets.get(batch.model);
      if (!template || batch.matrices.length === 0) continue;
      for (const part of template.parts) {
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, batch.matrices.length);
        mesh.name = `bldm_${kind}_${batch.model}_${key}`;
        for (let i = 0; i < batch.matrices.length; i += 1) mesh.setMatrixAt(i, batch.matrices[i]!);
        mesh.instanceMatrix.needsUpdate = true;
        if (batch.colors) {
          const white = new THREE.Color(0xffffff);
          for (let i = 0; i < batch.matrices.length; i += 1) mesh.setColorAt(i, batch.colors[i] ?? white);
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
        mesh.castShadow = kind === 'full';
        mesh.receiveShadow = true;
        mesh.visible = kind === 'full' ? !farLod : farLod;
        mesh.computeBoundingSphere();
        instanced.push(mesh);
        (kind === 'full' ? buildingFull : buildingLod).push(mesh);
        root.add(mesh);
      }
    }
  };
  buildBuildingMeshes(buildingBatches, 'full');
  buildBuildingMeshes(buildingLodBatches, 'lod');

  // ---------------------------------------------------------------- Instanzen: echte Props (Bänke, Hydranten, Pflanzkübel)
  for (const batch of propBatches.values()) {
    const template = assets.get(batch.model);
    if (!template || batch.matrices.length === 0) continue;
    for (const part of template.parts) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, batch.matrices.length);
      mesh.name = `propb_${batch.model}_${key}`;
      for (let i = 0; i < batch.matrices.length; i += 1) mesh.setMatrixAt(i, batch.matrices[i]!);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      instanced.push(mesh);
      root.add(mesh);
    }
  }

  // ---------------------------------------------------------------- Instanzen: Vegetation (je 80-m-Kachel)
  for (const batch of vegetationBatches.values()) {
    const template = assets.get(batch.model);
    if (!template || batch.matrices.length === 0) continue;
    for (const part of template.parts) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, batch.matrices.length);
      mesh.name = `veg_${batch.model}_${key}`;
      for (let i = 0; i < batch.matrices.length; i += 1) mesh.setMatrixAt(i, batch.matrices[i]!);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = !farLod;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      instanced.push(mesh);
      root.add(mesh);
    }
  }

  // ---------------------------------------------------------------- Zerstörbare Props (Instanced je Chunk+Art)
  const byKind = new Map<DestructibleKind, { x: number; z: number; yaw: number; baseY: number }[]>();
  for (const item of destructibles) {
    const list = byKind.get(item.kind) ?? [];
    list.push(item);
    byKind.set(item.kind, list);
  }
  for (const [kind, list] of byKind) {
    const visual = propLibrary.visuals.get(kind);
    if (!visual || list.length === 0) continue;
    const mesh = new THREE.InstancedMesh(visual.geometry, visual.material, list.length);
    mesh.name = `prop_${kind}_${key}`;
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i]!;
      mesh.setMatrixAt(i, composeMatrix(item.x, item.baseY, item.z, item.yaw, 1, 1, 1));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    instanced.push(mesh);
    root.add(mesh);
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i]!;
      propSystem.addStanding(kind, item.x, item.z, item.yaw, item.baseY, key, mesh, i);
    }
  }

  // ---------------------------------------------------------------- Ampelleuchten
  let signals: SignalBlock | null = null;
  if (signalLampDefs.length > 0) {
    const mesh = new THREE.InstancedMesh(materials.signalBulb, materials.signalLampMaterial, signalLampDefs.length);
    mesh.name = `signals_${key}`;
    const records: SignalLampRecord[] = [];
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    const graph = getRoadGraph();
    for (let i = 0; i < signalLampDefs.length; i += 1) {
      const def = signalLampDefs[i]!;
      matrix.makeTranslation(def.x, def.y, def.z);
      mesh.setMatrixAt(i, matrix);
      const node = graph.nodeById.get(def.nodeId);
      const state: SignalColor = node ? getSignalGroupColor(node, def.group, 0) : 'red';
      setSignalLampColor(color, state, def.lamp);
      mesh.setColorAt(i, color);
      records.push({ nodeId: def.nodeId, group: def.group, lamp: def.lamp });
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.computeBoundingSphere();
    signals = { mesh, records, lastSignature: -1 };
    root.add(mesh);
  }

  return { key, cx, cz, root, merged, instanced, signals, buildingFull, buildingLod, farLod, buildingLodFar: farLod };
}

/** Schaltet einen Chunk zwischen vollen Gebäude-Modellen (nah) und Kasten-LODs (fern) um. */
export function setChunkLod(chunk: LoadedChunk, far: boolean): void {
  if (chunk.farLod === far) return;
  chunk.farLod = far;
  for (const mesh of chunk.buildingFull) mesh.visible = !far;
  for (const mesh of chunk.buildingLod) mesh.visible = far;
}

/**
 * Schaltet nur die Gebäude-Modelle eines Chunks zwischen vollem Modell und leichter Kasten-LOD um
 * (Niedrig nutzt die LOD schon ab dem Nachbar-Chunk, Vegetation/Props bleiben unberührt).
 */
export function setChunkBuildingLod(chunk: LoadedChunk, far: boolean): void {
  if (chunk.buildingLodFar === far) return;
  chunk.buildingLodFar = far;
  for (const mesh of chunk.buildingFull) mesh.visible = !far;
  for (const mesh of chunk.buildingLod) mesh.visible = far;
}

/** Gibt alle Ressourcen eines Chunks frei (Geometrien, Instanz-Puffer, Props, Kollider). */
export function disposeChunk(chunk: LoadedChunk, res: ChunkResources): void {
  res.propSystem.removeByOwner(chunk.key);
  res.colliders.removeByOwner(chunk.key);
  chunk.root.removeFromParent();
  chunk.root.clear();
  for (const geometry of chunk.merged) geometry.dispose();
  chunk.merged.length = 0;
  for (const mesh of chunk.instanced) mesh.dispose();
  chunk.instanced.length = 0;
  if (chunk.signals) {
    chunk.signals.mesh.dispose();
    chunk.signals = null;
  }
}
