import * as THREE from 'three';
import {
  GRID_COORDS,
  PIERS,
  SIDEWALK_HEIGHT,
  WATERLINE_Z,
  chunkBounds,
  chunkIndexFromCoord,
  chunkKey,
  chunkOfPoint,
  districtAt,
  getBlockPlansInChunk,
  getGroundHeight,
  getMarkingsInChunk,
  getRoadRectsInChunk,
  isSignalizedIntersection,
  roadWidthAt,
  type BlockPlan,
  type BuildingSpec,
  type DistrictId,
} from './cityPlan';
import { addLandmarks, addRealBuilding, type BuildingBuilders, type SignRequest } from './buildings';
import type { ColliderWorld } from './colliders';
import { GeoBuilder } from './geo';
import type { FacadeMaterialKey, WorldMaterials } from './materials';
import { DestructiblePropSystem, type DestructibleKind, type PropLibrary } from './props';
import { getRoadGraph, getSignalGroupColor, nodeIdAt, type RoadGraphNode } from './roadGraph';
import type { AssetLibrary } from './assets';
import type { SignalColor, SignalGroup } from './types';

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
}

const UP = new THREE.Vector3(0, 1, 0);
const SIDEWALK_TINT: Record<DistrictId, number> = {
  downtown: 0xd6dae0,
  residential: 0xd8d2c0,
  industrial: 0xc8c4b8,
  beach: 0xf0e6cc,
};
const GROUND_TINT: Record<DistrictId, number> = {
  downtown: 0xb8bcc2,
  residential: 0xc8d6b0,
  industrial: 0xb0aca2,
  beach: 0xffffff,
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

  const baseBuilder = new GeoBuilder();
  const roadBuilder = new GeoBuilder();
  const sidewalkBuilder = new GeoBuilder();
  const grassBuilder = new GeoBuilder();
  const sandBuilder = new GeoBuilder();
  const concreteBuilder = new GeoBuilder();
  const markingBuilder = new GeoBuilder();

  const merged: THREE.BufferGeometry[] = [];
  const instanced: THREE.InstancedMesh[] = [];

  const facadeKeys: readonly FacadeMaterialKey[] = ['glass', 'office', 'officeAlt', 'modern', 'residential', 'brick', 'steel', 'roof', 'concrete', 'metal'];
  const buildingBuilders = {} as BuildingBuilders;
  for (const key of facadeKeys) buildingBuilders[key] = new GeoBuilder();
  buildingBuilders.windowGlass = new GeoBuilder();
  buildingBuilders.windowLit = new GeoBuilder();
  buildingBuilders.neon = new GeoBuilder();
  const signRequests: SignRequest[] = [];

  const vegetationBatches = new Map<string, { tile: string; model: string; matrices: THREE.Matrix4[] }>();
  const propBatches = new Map<string, { model: string; matrices: THREE.Matrix4[] }>();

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
  const baseZ0 = bounds.z0;
  const baseZ1 = Math.min(bounds.z1, WATERLINE_Z);
  if (baseZ1 > baseZ0 + 0.01) {
    const tint = GROUND_TINT[district];
    baseBuilder.addQuadPoints(
      [bounds.x0, -0.05, baseZ1],
      [bounds.x1, -0.05, baseZ1],
      [bounds.x1, -0.05, baseZ0],
      [bounds.x0, -0.05, baseZ0],
      tint,
      8,
    );
  }

  // ---------------------------------------------------------------- Straßen & Markierungen
  for (const rect of getRoadRectsInChunk(cx, cz)) {
    roadBuilder.addGroundQuad((rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2, rect.x1 - rect.x0, rect.z1 - rect.z0, 0, 0xffffff, 7);
  }
  for (const mark of getMarkingsInChunk(cx, cz)) {
    markingBuilder.addGroundQuad(mark.x, mark.z, mark.sx, mark.sz, 0.022, mark.color);
  }

  // ---------------------------------------------------------------- Blöcke
  const destructibles: { kind: DestructibleKind; x: number; z: number; yaw: number; baseY: number }[] = [];
  const signalLampDefs: { nodeId: string; group: SignalGroup; lamp: 0 | 1 | 2; x: number; y: number; z: number }[] = [];

  const addBuildingsToBatch = (specs: BuildingSpec[], baseY: number): void => {
    for (const spec of specs) {
      addRealBuilding(buildingBuilders, spec, district, baseY, signRequests);
      addCollider(spec.x - spec.w / 2, spec.x + spec.w / 2, baseY, baseY + spec.h, spec.z - spec.d / 2, spec.z + spec.d / 2, 'building');
    }
  };

  // Echte Poly-Haven-Modelle ersetzen die Low-Poly-Vegetation, wo passende Modelle geladen sind.
  const pickRealVeg = (key: string, x: number, z: number): string => {
    const h = (Math.round(x * 13.7) * 73856093) ^ (Math.round(z * 29.3) * 19349663);
    const pick = (list: readonly string[]): string => list[Math.abs(h) % list.length]!;
    if (key === 'tree_default' || key === 'tree_oak' || key === 'tree_detailed') return 'real-tree';
    if (key === 'tree_small') return 'real-tree';
    if (key === 'bush') return pick(['real-bush-a', 'real-bush-b', 'real-bush-c', 'real-bush-d']);
    if (key === 'rock') return pick(['real-rock', 'real-boulder']);
    return key;
  };

  const addVegetation = (plan: BlockPlan, baseY: number): void => {
    for (const veg of plan.vegetation) {
      let modelKey = veg.key;
      let height = veg.height;
      const realKey = pickRealVeg(veg.key, veg.x, veg.z);
      if (realKey !== veg.key && assets.get(realKey)) {
        modelKey = realKey;
        if (veg.key === 'tree_small') height *= 0.62;
        if (veg.key === 'bush') height *= 0.9;
        if (modelKey === 'real-bush-d') height *= 0.55;
        if (modelKey.startsWith('real-bush')) height = Math.max(0.55, height);
      }
      const template = assets.get(modelKey);
      if (!template || template.parts.length === 0) continue;
      const tile = plan.key;
      const batchKey = `${tile}|${modelKey}`;
      let batch = vegetationBatches.get(batchKey);
      if (!batch) {
        batch = { tile, model: modelKey, matrices: [] };
        vegetationBatches.set(batchKey, batch);
      }
      const y = getGroundHeight(veg.x, veg.z) + 0.01;
      batch.matrices.push(
        composeMatrix(veg.x, Number.isFinite(y) ? y : baseY, veg.z, veg.yaw, height * template.aspectX, height, height * template.aspectZ),
      );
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
    const planBaseY = plan.outer ? 0.04 : SIDEWALK_HEIGHT;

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
      }
      addBenches(plan, 0.16);
      addVegetation(plan, 0.16);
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
      // Container auf dem Kai
      for (const c of plan.containers) {
        for (let level = 0; level < c.stack; level += 1) {
          concreteBuilder.addBox(c.x, 0.16 + 1.3 + level * 2.64, c.z, 6.1, 2.6, 2.5, c.color, c.yaw);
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

    // --- Grundstücksfläche
    const lotW = lot.x1 - lot.x0;
    const lotD = lot.z1 - lot.z0;
    const lotCX = (lot.x0 + lot.x1) / 2;
    const lotCZ = (lot.z0 + lot.z1) / 2;
    if (lotW > 0.5 && lotD > 0.5) {
      if (plan.surface === 'concrete') concreteBuilder.addGroundQuad(lotCX, lotCZ, lotW, lotD, planBaseY, district === 'downtown' ? 0xb4b8c0 : 0xd2cdc0);
      else if (plan.surface === 'grass') grassBuilder.addGroundQuad(lotCX, lotCZ, lotW, lotD, planBaseY, 0xffffff, 7);
      else if (plan.surface === 'sand') sandBuilder.addGroundQuad(lotCX, lotCZ, lotW, lotD, planBaseY, 0xffffff, 7);
      else if (plan.surface === 'asphalt') roadBuilder.addGroundQuad(lotCX, lotCZ, lotW, lotD, planBaseY, 0xffffff, 7);
    }

    // --- Gebäude, Vegetation, Bänke, Rampe
    addBuildingsToBatch(plan.buildings, planBaseY);
    addVegetation(plan, planBaseY);
    addBenches(plan, planBaseY);
    addRampGeometry(plan);

    // Straßenmöbel aus echten Modellen: Hydrant am Blockrand, Pflanzkübel in Parks/Plätzen.
    const hydrantTemplate = assets.get('real-hydrant');
    if (hydrantTemplate && hydrantTemplate.parts.length > 0) {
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
    if (planterTemplate && planterTemplate.parts.length > 0 && (plan.kind === 'park' || plan.kind === 'plaza' || plan.kind === 'beachPark')) {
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
    for (const lamp of plan.lamps) destructibles.push({ kind: 'lamp', x: lamp.x, z: lamp.z, yaw: lamp.yaw, baseY: getGroundHeight(lamp.x, lamp.z) });
    for (const trash of plan.trash) destructibles.push({ kind: trash.kind, x: trash.x, z: trash.z, yaw: trash.yaw, baseY: getGroundHeight(trash.x, trash.z) });
    for (const fence of plan.fences) destructibles.push({ kind: 'fence', x: fence.x, z: fence.z, yaw: fence.yaw, baseY: planBaseY });
  }

  // ---------------------------------------------------------------- Ampeln
  for (const gx of GRID_COORDS) {
    if (chunkIndexFromCoord(gx) !== cx) continue;
    for (const gz of GRID_COORDS) {
      if (chunkIndexFromCoord(gz) !== cz) continue;
      const owner = chunkOfPoint(gx, gz);
      if (owner.cx !== cx || owner.cz !== cz) continue;
      if (!isSignalizedIntersection(gx, gz)) continue;
      const halfX = roadWidthAt(gx) / 2;
      const halfZ = roadWidthAt(gz) / 2;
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
  addMergedMesh(baseBuilder, materials.base[district], 'base', false);
  addMergedMesh(roadBuilder, materials.road, 'roads', false);
  addMergedMesh(sidewalkBuilder, materials.sidewalk, 'sidewalk', false);
  addMergedMesh(grassBuilder, materials.grass, 'grass', false);
  addMergedMesh(sandBuilder, materials.sand, 'sand', false);
  addMergedMesh(concreteBuilder, materials.concrete, 'concrete', true);
  addMergedMesh(markingBuilder, materials.markings, 'markings', false);

  // ---------------------------------------------------------------- Gebäude (mehrteilig, echte Fassaden)
  addLandmarks(cx, cz, buildingBuilders);
  for (const fk of facadeKeys) {
    addMergedMesh(buildingBuilders[fk], materials.facades[fk], `bld_${fk}`, true);
  }
  addMergedMesh(buildingBuilders.windowGlass, materials.windowGlass, 'bld_glass', false);
  addMergedMesh(buildingBuilders.windowLit, materials.windowLit, 'bld_winlit', false);
  addMergedMesh(buildingBuilders.neon, materials.neon, 'bld_neon', false);
  for (const sign of signRequests) {
    const mesh = new THREE.Mesh(materials.signPlane, materials.signs[sign.label]);
    mesh.name = `sign_${sign.label}_${key}`;
    mesh.position.set(sign.x, sign.y, sign.z);
    mesh.rotation.y = sign.yaw;
    mesh.scale.set(sign.w, sign.h, 1);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    root.add(mesh);
  }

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
      mesh.name = `veg_${batch.model}_${batch.tile}`;
      for (let i = 0; i < batch.matrices.length; i += 1) mesh.setMatrixAt(i, batch.matrices[i]!);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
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

  return { key, cx, cz, root, merged, instanced, signals };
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
