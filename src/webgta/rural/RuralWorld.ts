import * as THREE from 'three';
import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import type { ColliderWorld } from '../world/colliders';
import {
  LAND_MAX_X,
  LAND_MAX_Z,
  LAND_MIN_X,
  LAND_MIN_Z,
  RURAL_ANIMALS,
  RURAL_BEACH,
  RURAL_BUILDINGS,
  RURAL_COAST_START_Z,
  RURAL_CRATES,
  RURAL_CRATE_BONUS,
  RURAL_CRATE_CASH,
  RURAL_FIELDS,
  RURAL_HILL,
  RURAL_LAKE,
  RURAL_PED_PATHS,
  RURAL_PIER,
  RURAL_PADS,
  RURAL_ROADS,
  RURAL_SIGNS,
  RURAL_TRAFFIC,
  RURAL_WALKWAYS,
  buildTrafficLoop,
  nodePoint,
  ruralBuildingColliders,
  ruralGroundHeight,
  ruralTreePositions,
  sampleTrafficLoop,
  type RuralAnimalDef,
  type RuralBuildingDef,
  type RuralPedPath,
  type RuralVehicleDef,
} from './ruralPlan';

export interface RuralEvent {
  type: 'crate' | 'crateBonus';
  id: string;
  label: string;
  cash: number;
  x: number;
  z: number;
}

export interface RuralWorldOptions {
  colliders: ColliderWorld;
  parent: THREE.Object3D;
  preset: GraphicsPresetName;
}

const TREE_LIMITS: Record<GraphicsPresetName, { far: number; near: number }> = {
  low: { far: 130, near: 0 },
  medium: { far: 270, near: 40 },
  high: { far: 430, near: 70 },
  ultra: { far: 600, near: 100 },
};

const PED_LIMITS: Record<GraphicsPresetName, number> = { low: 4, medium: 6, high: 8, ultra: 8 };
const VEHICLE_LIMITS: Record<GraphicsPresetName, number> = { low: 3, medium: 4, high: 6, ultra: 6 };

interface PedState {
  path: RuralPedPath;
  group: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  body: THREE.Group;
  length: number;
  cumulative: number[];
}

interface AnimalState {
  def: RuralAnimalDef;
  group: THREE.Group;
  head: THREE.Mesh | null;
  phase: number;
}

interface VehicleState {
  def: RuralVehicleDef;
  group: THREE.Group;
  wheels: THREE.Mesh[];
}

interface CrateState {
  def: (typeof RURAL_CRATES)[number];
  group: THREE.Group;
  marker: THREE.Mesh;
}

interface FlatBucket {
  positions: number[];
  normals: number[];
}

/** Kanonische Ebenen-Hilfsfläche für Straßen, Markierungen und Schultern. */
function addQuad(bucket: FlatBucket, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number): void {
  // A-B-C und A-C-D (Reihenfolge so, dass die Normale nach oben zeigt).
  bucket.positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
  for (let i = 0; i < 6; i += 1) bucket.normals.push(0, 1, 0);
}

function bucketGeometry(bucket: FlatBucket): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(bucket.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.normals, 3));
  geo.computeBoundingSphere();
  return geo;
}

function makeSignTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f1efe6';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = '#1f3a2a';
    ctx.lineWidth = 14;
    ctx.strokeRect(12, 12, 488, 232);
    ctx.fillStyle = '#173324';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 62px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(title, 256, 98, 450);
    ctx.font = '600 32px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#3a5a44';
    ctx.fillText(subtitle, 256, 176, 450);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Baut die Landregion "Kiefernbrunn" (Terrain, Hügel, Wälder, Felder, See, Steg, Küste,
 * Straßen, Dorf, Bauernhof, Raststätte, Schilder, Tiere, Wanderer, Landverkehr, Hofkisten).
 * Alles aus Code-Geometrie, wenige Draw-Calls (Instancing), Qualitätsstufen begrenzen Bäume/Personal.
 */
export class RuralWorld {
  readonly root = new THREE.Group();
  private readonly colliders: ColliderWorld;
  private preset: GraphicsPresetName;
  private time = 0;
  private nightGlow = 0;
  private disposed = false;

  private readonly treesFar: THREE.InstancedMesh[] = [];
  private readonly treesNear = new THREE.Group();
  private readonly pedStates: PedState[] = [];
  private readonly animalStates: AnimalState[] = [];
  private readonly vehicleStates: VehicleState[] = [];
  private crateStates: CrateState[] = [];
  private readonly loop = buildTrafficLoop();
  private readonly windowMaterial: THREE.MeshStandardMaterial;
  private readonly events: RuralEvent[] = [];
  private collected = new Set<string>();
  private cratesSinceLoad = 0;

  constructor(options: RuralWorldOptions) {
    this.colliders = options.colliders;
    this.preset = options.preset;
    this.root.name = 'RuralKiefernbrunn';
    this.windowMaterial = new THREE.MeshStandardMaterial({
      color: 0xffe6a8,
      emissive: 0xffc46b,
      emissiveIntensity: 0.2,
      roughness: 0.4,
    });

    this.buildTerrain();
    this.buildMountains();
    this.buildLakeAndPier();
    this.buildRoads();
    this.buildFields();
    this.buildVillage();
    this.buildFencesAndProps();
    this.buildSigns();
    this.buildTrees();
    this.buildPeds();
    this.buildAnimals();
    this.buildTraffic();
    this.buildCrates();
    this.registerColliders();
    this.applyPreset(options.preset);

    options.parent.add(this.root);
  }

  /* ------------------------------------------------------------------ Terrain */

  private buildTerrain(): void {
    const width = LAND_MAX_X - LAND_MIN_X;
    const depth = LAND_MAX_Z - LAND_MIN_Z;
    // Feinere Auflösung, damit Hügel, Seebecken und Strandabfall im Mesh genauso verlaufen
    // wie ruralGroundHeight (vorher ~15 m × 17 m Raster → sichtbare Kanten und Versatz).
    const segX = 120;
    const segZ = 200;
    const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    geo.translate((LAND_MIN_X + LAND_MAX_X) / 2, 0, (LAND_MIN_Z + LAND_MAX_Z) / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const grassA = new THREE.Color(0x4f7a38);
    const grassB = new THREE.Color(0x6b9244);
    const hill = new THREE.Color(0x7a9850);
    const sand = new THREE.Color(0xd9c58f);
    const dirt = new THREE.Color(0x6b5a44);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = ruralGroundHeight(x, z) - 0.02;
      pos.setY(i, y);
      const hash = Math.sin(x * 0.11 + z * 0.07) * 0.5 + 0.5;
      tmp.copy(grassA).lerp(grassB, hash);
      const hillH = Math.hypot(x - RURAL_HILL.x, z - RURAL_HILL.z);
      if (hillH < RURAL_HILL.radius * 1.1) tmp.lerp(hill, 0.5);
      if (z > RURAL_COAST_START_Z) {
        const t = Math.min(1, Math.max(0, (z - RURAL_COAST_START_Z) / 45));
        const onBeach = x >= RURAL_BEACH.x0 - 10;
        if (onBeach || z > 700) tmp.lerp(sand, Math.min(1, t * 1.2));
      }
      if (x >= RURAL_BEACH.x0 && x <= RURAL_BEACH.x1 && z >= RURAL_BEACH.z0 && z <= RURAL_BEACH.z1) {
        tmp.copy(sand);
      }
      if (y < -0.05) tmp.lerp(new THREE.Color(0x3a4a2f), 0.4);
      if (Math.abs(x - RURAL_PIER.x) < 8 && z > -335 && z < -285) tmp.lerp(dirt, 0.35);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'RuralTerrain';
    mesh.receiveShadow = true;
    this.root.add(mesh);
  }

  private buildMountains(): void {
    const specs: Array<[number, number, number, number, number]> = [
      [-1660, -650, 190, 110, 0x40573a],
      [-1700, -160, 220, 135, 0x3a5036],
      [-1690, 320, 200, 120, 0x44593c],
      [-1560, 640, 160, 85, 0x4a5a42],
      [-1320, -1040, 220, 125, 0x3d5438],
      [-960, -1060, 190, 100, 0x425a3c],
      [-620, -1040, 170, 90, 0x48603f],
      [-1520, -920, 170, 95, 0x4a635a],
    ];
    const matCache = new Map<number, THREE.MeshStandardMaterial>();
    for (const [x, z, radius, height, color] of specs) {
      let mat = matCache.get(color);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, flatShading: true });
        matCache.set(color, mat);
      }
      const geo = new THREE.ConeGeometry(radius, height, 7, 1);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, height / 2 - 1, z);
      mesh.name = 'RuralMountain';
      this.root.add(mesh);
    }
  }

  private buildLakeAndPier(): void {
    const geo = new THREE.CircleGeometry(1, 32);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2a6f8f,
      roughness: 0.18,
      metalness: 0.15,
      transparent: true,
      opacity: 0.9,
    });
    const lake = new THREE.Mesh(geo, mat);
    // Wasserfläche endet knapp innen am Ufer (Untergrund liegt dort bereits über dem Wasserspiegel).
    lake.scale.set(RURAL_LAKE.rx * 0.84, 1, RURAL_LAKE.rz * 0.84);
    lake.position.set(RURAL_LAKE.x, RURAL_LAKE.waterY, RURAL_LAKE.z);
    lake.name = 'Kiefernsee';
    this.root.add(lake);

    // Steg am Nordufer.
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.9 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(RURAL_PIER.halfWidth * 2, 0.12, RURAL_PIER.z1 - RURAL_PIER.z0), wood);
    deck.position.set(RURAL_PIER.x, 0.14, (RURAL_PIER.z0 + RURAL_PIER.z1) / 2);
    deck.name = 'KiefernseeSteg';
    this.root.add(deck);
    for (let i = 0; i < 4; i += 1) {
      for (const side of [-1, 1] as const) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.0, 6), wood);
        post.position.set(RURAL_PIER.x + side * (RURAL_PIER.halfWidth - 0.15), -0.35, RURAL_PIER.z0 + 4 + i * 10);
        this.root.add(post);
      }
    }
    // Ruderboot am Steg (Deko).
    const boatMat = new THREE.MeshStandardMaterial({ color: 0x8a3a2a, roughness: 0.7 });
    const boat = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 3.4), boatMat);
    // Boot liegt im Wasser neben dem Steg (z = -282 ist südlich des Stegende bei -292 im Seebecken).
    boat.position.set(RURAL_PIER.x + 4.2, RURAL_LAKE.waterY + 0.12, -282);
    boat.rotation.y = 0.25;
    this.root.add(boat);
  }

  /* ------------------------------------------------------------------ Straßen */

  private buildRoads(): void {
    const asphalt: FlatBucket = { positions: [], normals: [] };
    const gravel: FlatBucket = { positions: [], normals: [] };
    const shoulder: FlatBucket = { positions: [], normals: [] };
    const markings: FlatBucket = { positions: [], normals: [] };
    const walkway: FlatBucket = { positions: [], normals: [] };
    const railMatrix: THREE.Matrix4[] = [];
    const postMatrix: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const groundAt = (x: number, z: number): number => ruralGroundHeight(x, z) + 0.02;

    for (const road of RURAL_ROADS) {
      const bucket = road.surface === 'asphalt' ? asphalt : gravel;
      for (let i = 0; i < road.nodes.length - 1; i += 1) {
        const a = nodePoint(road.nodes[i]!);
        const b = nodePoint(road.nodes[i + 1]!);
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const nx = -dz / len;
        const nz = dx / len;
        const half = road.width / 2;
        const steps = Math.max(1, Math.ceil(len / 5));
        let prevL: [number, number, number] | null = null;
        let prevR: [number, number, number] | null = null;
        let prevSL: [number, number, number] | null = null;
        let prevSR: [number, number, number] | null = null;
        for (let s = 0; s <= steps; s += 1) {
          const t = s / steps;
          const cx = a.x + dx * t;
          const cz = a.z + dz * t;
          const y = groundAt(cx, cz);
          const lx = cx - nx * half;
          const lz = cz - nz * half;
          const rx = cx + nx * half;
          const rz = cz + nz * half;
          const L: [number, number, number] = [lx, y, lz];
          const R: [number, number, number] = [rx, y, rz];
          if (prevL && prevR) {
            addQuad(bucket, prevL[0], prevL[1], prevL[2], prevR[0], prevR[1], prevR[2], R[0], R[1], R[2], L[0], L[1], L[2]);
          }
          // Bankett (nur Asphaltstraßen): dunkler Saum links/rechts.
          const sh = half + 0.9;
          const SL: [number, number, number] = [cx - nx * sh, y - 0.015, cz - nz * sh];
          const SR: [number, number, number] = [cx + nx * sh, y - 0.015, cz + nz * sh];
          if (road.surface === 'asphalt') {
            if (prevSL && prevSR && prevL && prevR) {
              addQuad(shoulder, prevSL[0], prevSL[1], prevSL[2], prevL[0], prevL[1] - 0.015, prevL[2], L[0], L[1] - 0.015, L[2], SL[0], SL[1], SL[2]);
              addQuad(shoulder, prevR[0], prevR[1] - 0.015, prevR[2], prevSR[0], prevSR[1], prevSR[2], SR[0], SR[1], SR[2], R[0], R[1] - 0.015, R[2]);
            }
          }
          prevL = L;
          prevR = R;
          prevSL = SL;
          prevSR = SR;
        }

        // Markierungen: gestrichelte Mittellinie + durchgezogene Seitenlinien.
        if (road.markings) {
          const mw = 0.12;
          const edgeOffset = half - 0.35;
          const mx = -dz / len;
          const mz = dx / len;
          for (let d = 0; d < len; d += 7) {
            const d2 = Math.min(len, d + 3.2);
            const t0 = d / len;
            const t1 = d2 / len;
            const ax = a.x + dx * t0;
            const az = a.z + dz * t0;
            const bx = a.x + dx * t1;
            const bz = a.z + dz * t1;
            const y = groundAt((ax + bx) / 2, (az + bz) / 2) + 0.012;
            const w = mw;
            addQuad(
              markings,
              ax - mx * w, y, az - mz * w,
              ax + mx * w, y, az + mz * w,
              bx + mx * w, y, bz + mz * w,
              bx - mx * w, y, bz - mz * w,
            );
          }
          for (const side of [-1, 1] as const) {
            const off = side * edgeOffset;
            const y = groundAt((a.x + b.x) / 2, (a.z + b.z) / 2) + 0.011;
            const ex = -nz * off;
            const ez = nx * off;
            const w = 0.09;
            addQuad(
              markings,
              a.x + ex - nx * w, y, a.z + ez - nz * w,
              a.x + ex + nx * w, y, a.z + ez + nz * w,
              b.x + ex + nx * w, y, b.z + ez + nz * w,
              b.x + ex - nx * w, y, b.z + ez - nz * w,
            );
          }
        }

        // Leitplanken an Kurven: Landstraße (r2→v1), Klippenstraße (l2→j3, j3→j4, j4→j5).
        const railSeg =
          (road.id === 'landstrasse' && i === 2) ||
          (road.id === 'klippenstrasse' && i >= 1 && i <= 3) ||
          (road.id === 'kuestenstrasse' && i === 2);
        if (railSeg) {
          const side = road.id === 'klippenstrasse' ? 1 : -1;
          const off = side * (half + 1.3);
          for (let d = 2; d < len - 2; d += 3.2) {
            const t = d / len;
            const cx = a.x + dx * t + nx * off;
            const cz = a.z + dz * t + nz * off;
            const y = groundAt(cx, cz);
            dummy.position.set(cx, y + 0.42, cz);
            dummy.rotation.set(0, Math.atan2(dx, dz), 0);
            dummy.scale.set(0.09, 0.85, 0.09);
            dummy.updateMatrix();
            postMatrix.push(dummy.matrix.clone());
            const d2 = Math.min(len - 2, d + 3.2);
            const t2 = d2 / len;
            const cx2 = a.x + dx * t2 + nx * off;
            const cz2 = a.z + dz * t2 + nz * off;
            const y2 = groundAt(cx2, cz2);
            dummy.position.set((cx + cx2) / 2, (y + y2) / 2 + 0.72, (cz + cz2) / 2);
            dummy.rotation.set(0, Math.atan2(cx2 - cx, cz2 - cz), 0);
            dummy.scale.set(0.07, 0.24, 3.3);
            dummy.updateMatrix();
            railMatrix.push(dummy.matrix.clone());
          }
        }
      }
    }

    // Vorplätze (Asphalt/Schotter).
    for (const pad of RURAL_PADS) {
      const bucket = pad.surface === 'asphalt' ? asphalt : gravel;
      const x0 = pad.x - pad.w / 2;
      const x1 = pad.x + pad.w / 2;
      const z0 = pad.z - pad.d / 2;
      const z1 = pad.z + pad.d / 2;
      const corners: Array<[number, number]> = [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ];
      const pts = corners.map(([x, z]) => [x, ruralGroundHeight(x, z) + 0.018, z] as [number, number, number]);
      addQuad(bucket, pts[0]![0], pts[0]![1], pts[0]![2], pts[3]![0], pts[3]![1], pts[3]![2], pts[2]![0], pts[2]![1], pts[2]![2], pts[1]![0], pts[1]![1], pts[1]![2]);
    }

    // Gehwege (befestigt, leicht erhöht, keine Fahrbahn).
    for (const walk of RURAL_WALKWAYS) {
      const x0 = walk.x - walk.w / 2;
      const x1 = walk.x + walk.w / 2;
      const z0 = walk.z - walk.d / 2;
      const z1 = walk.z + walk.d / 2;
      const y = (x: number, z: number): number => ruralGroundHeight(x, z) + 0.02;
      addQuad(
        walkway,
        x0, y(x0, z0), z0,
        x0, y(x0, z1), z1,
        x1, y(x1, z1), z1,
        x1, y(x1, z0), z0,
      );
    }

    const addBucketMesh = (bucket: FlatBucket, color: number, name: string, roughness: number): void => {
      if (bucket.positions.length === 0) return;
      const mat = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
      const mesh = new THREE.Mesh(bucketGeometry(bucket), mat);
      mesh.name = name;
      mesh.receiveShadow = true;
      this.root.add(mesh);
    };
    addBucketMesh(walkway, 0xa8a49a, 'RuralWalkways', 0.95);
    addBucketMesh(shoulder, 0x5c5142, 'RuralRoadShoulder', 1);
    addBucketMesh(asphalt, 0x34373d, 'RuralRoads', 0.9);
    addBucketMesh(gravel, 0x8a7862, 'RuralTracks', 1);
    addBucketMesh(markings, 0xe8e6dc, 'RuralRoadMarkings', 0.7);

    if (postMatrix.length > 0) {
      const postMat = new THREE.MeshStandardMaterial({ color: 0x8f9aa4, roughness: 0.45, metalness: 0.6 });
      const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), postMat, postMatrix.length);
      for (let i = 0; i < postMatrix.length; i += 1) posts.setMatrixAt(i, postMatrix[i]!);
      posts.instanceMatrix.needsUpdate = true;
      posts.name = 'RuralGuardrailPosts';
      this.root.add(posts);
      const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), postMat, railMatrix.length);
      for (let i = 0; i < railMatrix.length; i += 1) rails.setMatrixAt(i, railMatrix[i]!);
      rails.instanceMatrix.needsUpdate = true;
      rails.name = 'RuralGuardrails';
      this.root.add(rails);
    }
  }

  private buildFields(): void {
    for (const field of RURAL_FIELDS) {
      const w = field.x1 - field.x0;
      const d = field.z1 - field.z0;
      const geo = new THREE.PlaneGeometry(w, d);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshStandardMaterial({ color: field.color, roughness: 0.98 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((field.x0 + field.x1) / 2, 0.05, (field.z0 + field.z1) / 2);
      mesh.receiveShadow = true;
      mesh.name = `RuralField:${field.id}`;
      this.root.add(mesh);
      // Furchen als dunkle Streifen (ein InstancedMesh pro Feld wäre teuer → wenige breite Streifen).
      const stripeMat = new THREE.MeshStandardMaterial({ color: field.kind === 'field' ? 0x8a7a34 : 0x456c32, roughness: 1 });
      const stripes = 4;
      const stripeGeo = new THREE.PlaneGeometry(w * 0.94, 0.6);
      stripeGeo.rotateX(-Math.PI / 2);
      for (let i = 0; i < stripes; i += 1) {
        const stripe = new THREE.Mesh(stripeGeo, stripeMat);
        stripe.position.set((field.x0 + field.x1) / 2, 0.062, field.z0 + ((i + 0.5) / stripes) * d);
        this.root.add(stripe);
      }
    }
  }

  /* ------------------------------------------------------------------ Dorf & Gebäude */

  private buildVillage(): void {
    const windows: Array<{ x: number; y: number; z: number; ry: number; w: number; h: number }> = [];
    for (const b of RURAL_BUILDINGS) {
      if (b.kind === 'canopy') {
        this.buildCanopy(b);
        continue;
      }
      const baseY = b.x < LAND_MAX_X ? Math.max(0, ruralGroundHeight(b.x, b.z)) : 0;
      const wallMat = new THREE.MeshStandardMaterial({ color: b.wall, roughness: 0.86 });
      const roofMat = new THREE.MeshStandardMaterial({ color: b.roof, roughness: 0.82, flatShading: true });
      const group = new THREE.Group();
      group.name = `RuralBuilding:${b.id}`;
      const walls = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), wallMat);
      walls.position.y = baseY + b.h / 2;
      walls.castShadow = false;
      walls.receiveShadow = true;
      group.add(walls);

      // Dach: Pyramidenform (4 Segmente) bzw. Walmdach.
      const roofH = b.kind === 'barn' ? 4.0 : b.kind === 'chapel' ? 3.2 : 2.4;
      const roofGeo = new THREE.ConeGeometry(Math.max(b.w, b.d) * 0.74, roofH, 4, 1);
      roofGeo.rotateY(Math.PI / 4);
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.scale.set(b.w / Math.max(b.w, b.d), 1, b.d / Math.max(b.w, b.d));
      roof.position.y = baseY + b.h + roofH / 2 - 0.05;
      group.add(roof);

      if (b.kind === 'barn') {
        // Große Scheunentür an der Südseite (z + d/2) + dunkles Tor.
        const doorMat = new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.9 });
        const door = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.6, 0.12), doorMat);
        door.position.set(0, baseY + 1.8, b.d / 2 + 0.07);
        group.add(door);
        // Weiße Kreuzbalken auf dem Tor.
        const trimMat = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.8 });
        const trimV = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.6, 0.14), trimMat);
        trimV.position.set(0, baseY + 1.8, b.d / 2 + 0.09);
        group.add(trimV);
        const trimH = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 0.14), trimMat);
        trimH.position.set(0, baseY + 2.0, b.d / 2 + 0.09);
        group.add(trimH);
      }
      if (b.kind === 'chapel') {
        // Kleiner Glockenturm an der Vorderseite.
        const towerMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.9 });
        const tower = new THREE.Mesh(new THREE.BoxGeometry(3.0, 10.5, 3.0), towerMat);
        tower.position.set(0, baseY + 5.25, b.d / 2 - 1.2);
        group.add(tower);
        const spire = new THREE.Mesh(new THREE.ConeGeometry(2.2, 4.2, 4), roofMat);
        spire.rotation.y = Math.PI / 4;
        spire.position.set(0, baseY + 12.6, b.d / 2 - 1.2);
        group.add(spire);
        const crossMat = new THREE.MeshStandardMaterial({ color: 0xd9b85a, roughness: 0.4, metalness: 0.6 });
        const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.2, 0.12), crossMat);
        crossV.position.set(0, baseY + 15.1, b.d / 2 - 1.2);
        group.add(crossV);
        const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.12), crossMat);
        crossH.position.set(0, baseY + 15.2, b.d / 2 - 1.2);
        group.add(crossH);
      }
      // Schornstein bei Wohnhäusern/Bauernhaus.
      if (b.kind === 'house' || b.kind === 'farmhouse' || b.kind === 'inn') {
        const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.6, 0.7), new THREE.MeshStandardMaterial({ color: 0x8a7a6a, roughness: 0.9 }));
        chimney.position.set(b.w * 0.22, baseY + b.h + roofH * 0.6, -b.d * 0.15);
        group.add(chimney);
      }

      // Fenster (später als ein InstancedMesh gebaut).
      const front = b.d / 2 + 0.06;
      windows.push({ x: b.x - b.w * 0.28, y: baseY + b.h * 0.58, z: b.z + front, ry: 0, w: 1.2, h: 1.3 });
      windows.push({ x: b.x + b.w * 0.28, y: baseY + b.h * 0.58, z: b.z + front, ry: 0, w: 1.2, h: 1.3 });
      windows.push({ x: b.x - b.w / 2 - 0.06, y: baseY + b.h * 0.58, z: b.z, ry: Math.PI / 2, w: 1.2, h: 1.2 });
      windows.push({ x: b.x + b.w / 2 + 0.06, y: baseY + b.h * 0.58, z: b.z, ry: Math.PI / 2, w: 1.2, h: 1.2 });

      // Tür + Namensschild für begehbare Gebäude.
      if (b.door) {
        const doorFrame = new THREE.Mesh(
          new THREE.BoxGeometry(1.5, 2.4, 0.14),
          new THREE.MeshStandardMaterial({ color: 0x4a2f1c, roughness: 0.8 }),
        );
        const tangentX = Math.cos(b.door.yaw);
        const tangentZ = -Math.sin(b.door.yaw);
        doorFrame.position.set(b.door.x - b.x, baseY + 1.2, b.door.z - b.z);
        doorFrame.rotation.y = Math.atan2(Math.cos(b.door.yaw), Math.sin(b.door.yaw)) - Math.PI / 2;
        void tangentX;
        void tangentZ;
        group.add(doorFrame);
        const tex = makeSignTexture(b.name, 'E zum Betreten');
        const signMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), signMat);
        const outX = Math.sin(b.door.yaw);
        const outZ = Math.cos(b.door.yaw);
        sign.position.set(b.door.x - b.x + outX * 0.16, baseY + 3.6, b.door.z - b.z + outZ * 0.16);
        sign.rotation.y = Math.atan2(outX, outZ);
        group.add(sign);
      }

      group.position.set(b.x, 0, b.z);
      this.root.add(group);
    }

    if (windows.length > 0) {
      const geo = new THREE.PlaneGeometry(1, 1);
      const inst = new THREE.InstancedMesh(geo, this.windowMaterial, windows.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < windows.length; i += 1) {
        const w = windows[i]!;
        dummy.position.set(w.x, w.y, w.z);
        dummy.rotation.set(0, w.ry, 0);
        dummy.scale.set(w.w, w.h, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.name = 'RuralWindows';
      this.root.add(inst);
    }
  }

  private buildCanopy(b: RuralBuildingDef): void {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.4, metalness: 0.6 });
    const roofMat = new THREE.MeshStandardMaterial({ color: b.roof, roughness: 0.6 });
    const group = new THREE.Group();
    group.name = 'RuralTankstelle';
    const roof = new THREE.Mesh(new THREE.BoxGeometry(b.w, 0.5, b.d), roofMat);
    roof.position.set(b.x, b.h, b.z);
    group.add(roof);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, b.h, 0.35), postMat);
        post.position.set(b.x + sx * (b.w / 2 - 0.8), b.h / 2, b.z + sz * (b.d / 2 - 0.8));
        group.add(post);
      }
    }
    const pumpMat = new THREE.MeshStandardMaterial({ color: 0xd8dde0, roughness: 0.5 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x2f8a5a, roughness: 0.5 });
    for (const px of [-918, -908]) {
      const pump = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.7, 1.0), pumpMat);
      pump.position.set(px, 0.85, -580);
      group.add(pump);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.4, 1.04), stripeMat);
      stripe.position.set(px, 1.45, -580);
      group.add(stripe);
    }
    // Preisschild an der Landstraße.
    const tex = makeSignTexture('Tankstelle', 'Benzin · Diesel · Shop');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 2.0), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    sign.position.set(b.x, 5.6, b.z + b.d / 2 + 0.1);
    group.add(sign);
    this.root.add(group);
  }

  private buildFencesAndProps(): void {
    // Weidezaun um die Kuhweide (Holz, ohne Kollision, mit Lücke am Hof).
    const postMat = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.95 });
    const fencePosts: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const addFenceLine = (x0: number, z0: number, x1: number, z1: number, skipAt?: { x: number; z: number; r: number }): void => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.max(1, Math.round(len / 3.2));
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const x = x0 + (x1 - x0) * t;
        const z = z0 + (z1 - z0) * t;
        if (skipAt && Math.hypot(x - skipAt.x, z - skipAt.z) < skipAt.r) continue;
        dummy.position.set(x, ruralGroundHeight(x, z) + 0.5, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.14, 1.0, 0.14);
        dummy.updateMatrix();
        fencePosts.push(dummy.matrix.clone());
      }
    };
    addFenceLine(-966, -706, -902, -706, { x: -934, z: -706, r: 7 });
    addFenceLine(-902, -706, -902, -628, { x: -902, z: -640, r: 6 });
    addFenceLine(-902, -628, -966, -628, { x: -934, z: -628, r: 7 });
    addFenceLine(-966, -628, -966, -706, { x: -966, z: -680, r: 5 });
    if (fencePosts.length > 0) {
      const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), postMat, fencePosts.length);
      for (let i = 0; i < fencePosts.length; i += 1) inst.setMatrixAt(i, fencePosts[i]!);
      inst.instanceMatrix.needsUpdate = true;
      inst.name = 'RuralFence';
      this.root.add(inst);
    }

    // Heuballen am Hof und auf den Feldern.
    const hayMat = new THREE.MeshStandardMaterial({ color: 0xd9b85a, roughness: 0.95 });
    const hayGeo = new THREE.CylinderGeometry(0.8, 0.8, 1.3, 12);
    hayGeo.rotateZ(Math.PI / 2);
    const haySpots: Array<[number, number]> = [
      [-1012, -688],
      [-1012, -682],
      [-906, -380],
      [-890, -300],
      [-1210, 270],
      [-1130, 330],
    ];
    const hay = new THREE.InstancedMesh(hayGeo, hayMat, haySpots.length);
    for (let i = 0; i < haySpots.length; i += 1) {
      const [x, z] = haySpots[i]!;
      dummy.position.set(x, ruralGroundHeight(x, z) + 0.8, z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hay.setMatrixAt(i, dummy.matrix);
    }
    hay.instanceMatrix.needsUpdate = true;
    hay.name = 'RuralHayBales';
    this.root.add(hay);

    // Aussichtspunkt auf dem Hügel: Bank, Geländer, Schild.
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.9 });
    const benchGroup = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 0.6), benchMat);
    seat.position.set(0, 0.55, 0);
    benchGroup.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.6, 0.12), benchMat);
    back.position.set(0, 0.95, -0.28);
    benchGroup.add(back);
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 0.55), benchMat);
      leg.position.set(sx * 0.95, 0.28, 0);
      benchGroup.add(leg);
    }
    const benchX = -1120;
    const benchZ = -741;
    benchGroup.position.set(benchX, ruralGroundHeight(benchX, benchZ), benchZ);
    benchGroup.rotation.y = Math.PI;
    benchGroup.name = 'RuralAussichtsbank';
    this.root.add(benchGroup);
    const viewTex = makeSignTexture('Aussichtspunkt', 'Dorf · Kiefernsee · Klippenküste');
    const viewSign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), new THREE.MeshBasicMaterial({ map: viewTex, toneMapped: false }));
    viewSign.position.set(benchX + 3.2, ruralGroundHeight(benchX + 3.2, benchZ + 1) + 2.0, benchZ + 1);
    viewSign.rotation.y = 0.35;
    this.root.add(viewSign);
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 0.14), postMat);
    pole.position.set(benchX + 3.2, ruralGroundHeight(benchX + 3.2, benchZ + 1) + 1.1, benchZ + 0.94);
    this.root.add(pole);

    // Klippen: Felsblöcke am Weststrand (ein InstancedMesh).
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6f6a62, roughness: 1, flatShading: true });
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rocks: Array<[number, number, number, number]> = [
      [-1440, 676, 3.2, 2.4],
      [-1428, 690, 2.6, 2.0],
      [-1456, 668, 3.8, 2.8],
      [-1408, 704, 2.2, 1.8],
      [-1468, 700, 4.4, 3.2],
      [-1448, 716, 3.6, 2.6],
      [-1420, 720, 2.8, 2.2],
      [-1476, 640, 3.0, 2.2],
      [-1220, 700, 3.0, 2.0],
      [-1170, 704, 2.6, 1.8],
      [-1060, 702, 3.4, 2.2],
      [-980, 706, 2.8, 2.0],
    ];
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
    for (let i = 0; i < rocks.length; i += 1) {
      const [x, z, s, sy] = rocks[i]!;
      dummy.position.set(x, ruralGroundHeight(x, z) + sy * 0.4, z);
      dummy.rotation.set(i * 0.5, i * 1.1, i * 0.3);
      dummy.scale.set(s, sy, s);
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);
    }
    rockInst.instanceMatrix.needsUpdate = true;
    rockInst.name = 'RuralCliffs';
    this.root.add(rockInst);
  }

  private buildSigns(): void {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.5, metalness: 0.5 });
    for (const sign of RURAL_SIGNS) {
      const y = ruralGroundHeight(sign.x, sign.z);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.6, 0.14), postMat);
      post.position.set(sign.x, y + 1.3, sign.z);
      this.root.add(post);
      const tex = makeSignTexture(sign.title, sign.subtitle);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.7), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      board.position.set(sign.x, y + 2.6, sign.z);
      board.rotation.y = sign.yaw;
      this.root.add(board);
      const back = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.7, 0.06), postMat);
      back.position.set(sign.x, y + 2.6, sign.z - 0.04);
      back.rotation.y = sign.yaw;
      this.root.add(back);
    }
  }

  /* ------------------------------------------------------------------ Wälder (LOD, Instancing) */

  private buildTrees(): void {
    const maxFar = TREE_LIMITS.ultra.far;
    const maxNear = TREE_LIMITS.ultra.near;
    const all = ruralTreePositions(Math.max(maxFar, 4000));
    // Fern-LOD: alle Bäume, sehr einfache Geometrie (5-Eck-Kegel / Ikosaeder).
    const farPines = all.filter((t) => t.kind === 'pine').slice(0, maxFar);
    const farLeaves = all.filter((t) => t.kind === 'leaf').slice(0, maxFar);
    // Nah-LOD: nur Bäume rund um Dorf/See/Küste, detailliertere Geometrie.
    const nearCandidates = all
      .filter((t) => Math.hypot(t.x - (-1120), t.z - (-480)) < 240 || Math.hypot(t.x - RURAL_LAKE.x, t.z - RURAL_LAKE.z) < 130)
      .slice(0, maxNear);
    const nearPines = nearCandidates.filter((t) => t.kind === 'pine');
    const nearLeaves = nearCandidates.filter((t) => t.kind === 'leaf');

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a422a, roughness: 1 });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x2f5a34, roughness: 0.95, flatShading: true });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4a7a3a, roughness: 0.95, flatShading: true });

    const buildSet = (
      pines: typeof all,
      leaves: typeof all,
      trunkGeo: THREE.BufferGeometry,
      pineGeo: THREE.BufferGeometry,
      leafGeo: THREE.BufferGeometry,
      parent: THREE.Object3D,
      name: string,
    ): THREE.InstancedMesh[] => {
      const meshes: THREE.InstancedMesh[] = [];
      const dummy = new THREE.Object3D();
      if (pines.length > 0) {
        const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, pines.length);
        const canopy = new THREE.InstancedMesh(pineGeo, pineMat, pines.length);
        for (let i = 0; i < pines.length; i += 1) {
          const t = pines[i]!;
          const y = ruralGroundHeight(t.x, t.z);
          dummy.position.set(t.x, y + 1.1 * t.scale, t.z);
          dummy.rotation.set(0, i * 0.9, 0);
          dummy.scale.set(t.scale, t.scale, t.scale);
          dummy.updateMatrix();
          trunks.setMatrixAt(i, dummy.matrix);
          dummy.position.set(t.x, y + (2.0 + 2.4) * t.scale, t.z);
          dummy.updateMatrix();
          canopy.setMatrixAt(i, dummy.matrix);
        }
        trunks.instanceMatrix.needsUpdate = true;
        canopy.instanceMatrix.needsUpdate = true;
        trunks.name = `${name}PineTrunks`;
        canopy.name = `${name}PineCanopy`;
        parent.add(trunks, canopy);
        meshes.push(trunks, canopy);
      }
      if (leaves.length > 0) {
        const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, leaves.length);
        const canopy = new THREE.InstancedMesh(leafGeo, leafMat, leaves.length);
        for (let i = 0; i < leaves.length; i += 1) {
          const t = leaves[i]!;
          const y = ruralGroundHeight(t.x, t.z);
          dummy.position.set(t.x, y + 1.2 * t.scale, t.z);
          dummy.rotation.set(0, i * 1.3, 0);
          dummy.scale.set(t.scale, t.scale * 1.15, t.scale);
          dummy.updateMatrix();
          trunks.setMatrixAt(i, dummy.matrix);
          dummy.position.set(t.x, y + 3.4 * t.scale, t.z);
          dummy.scale.set(t.scale, t.scale * 0.95, t.scale);
          dummy.updateMatrix();
          canopy.setMatrixAt(i, dummy.matrix);
        }
        trunks.instanceMatrix.needsUpdate = true;
        canopy.instanceMatrix.needsUpdate = true;
        trunks.name = `${name}LeafTrunks`;
        canopy.name = `${name}LeafCanopy`;
        parent.add(trunks, canopy);
        meshes.push(trunks, canopy);
      }
      return meshes;
    };

    // Fern-Set
    const farTrunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.6, 5);
    const farPineGeo = new THREE.ConeGeometry(1.7, 5.4, 5);
    farPineGeo.translate(0, 0, 0);
    const farLeafGeo = new THREE.IcosahedronGeometry(1.9, 0);
    this.treesFar.push(...buildSet(farPines, farLeaves, farTrunkGeo, farPineGeo, farLeafGeo, this.root, 'RuralFar'));

    // Nah-Set
    const nearTrunkGeo = new THREE.CylinderGeometry(0.2, 0.34, 2.8, 8);
    const nearPineGeo = new THREE.ConeGeometry(1.9, 6.0, 9);
    const nearLeafGeo = new THREE.IcosahedronGeometry(2.1, 1);
    this.treesNear.name = 'RuralNearTrees';
    this.treesNear.visible = false;
    this.root.add(this.treesNear);
    buildSet(nearPines, nearLeaves, nearTrunkGeo, nearPineGeo, nearLeafGeo, this.treesNear, 'RuralNear');
  }

  /* ------------------------------------------------------------------ Leben */

  private buildPeds(): void {
    const colors = [0x8a3a2a, 0x2f5a8a, 0x3f6b3a, 0x8a6a2a, 0x6a3a6a, 0x2a6a6a, 0xa83a4a, 0x4a4a5a];
    for (let i = 0; i < RURAL_PED_PATHS.length; i += 1) {
      const path = RURAL_PED_PATHS[i]!;
      const group = new THREE.Group();
      group.name = `RuralPed:${path.id}`;
      const body = new THREE.Group();
      const clothMat = new THREE.MeshStandardMaterial({ color: colors[i % colors.length]!, roughness: 0.8 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a2c33, roughness: 0.9 });
      const skinMat = new THREE.MeshStandardMaterial({ color: 0xdcb08a, roughness: 0.8 });
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.68, 0.32), clothMat);
      torso.position.y = 1.18;
      body.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), skinMat);
      head.position.y = 1.72;
      body.add(head);
      const legGeo = new THREE.BoxGeometry(0.17, 0.78, 0.2);
      legGeo.translate(0, -0.39, 0);
      const legL = new THREE.Mesh(legGeo, darkMat);
      legL.position.set(-0.13, 0.8, 0);
      const legR = new THREE.Mesh(legGeo, darkMat);
      legR.position.set(0.13, 0.8, 0);
      body.add(legL, legR);
      if (i % 3 === 0) {
        // Wanderer mit Rucksack.
        const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.2), new THREE.MeshStandardMaterial({ color: 0x4a6a3a, roughness: 0.9 }));
        pack.position.set(0, 1.2, -0.26);
        body.add(pack);
      }
      group.add(body);
      this.root.add(group);
      const cumulative: number[] = [];
      let length = 0;
      for (let k = 0; k < path.points.length; k += 1) {
        const a = path.points[k]!;
        const b = path.points[(k + 1) % path.points.length]!;
        cumulative.push(length);
        length += Math.hypot(b.x - a.x, b.z - a.z);
      }
      cumulative.push(length);
      this.pedStates.push({ path, group, legL, legR, body, length: Math.max(1, length), cumulative });
    }
  }

  private buildAnimals(): void {
    for (let i = 0; i < RURAL_ANIMALS.length; i += 1) {
      const def = RURAL_ANIMALS[i]!;
      const group = new THREE.Group();
      group.name = `RuralAnimal:${def.id}`;
      const hideMat = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.92 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.9 });
      let head: THREE.Mesh | null = null;
      if (def.kind === 'cow') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.95, 1.75), hideMat);
        body.position.y = 1.05;
        group.add(body);
        head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 0.55), hideMat);
        head.position.set(0, 1.32, 1.05);
        group.add(head);
        const patch = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.5, 0.7), darkMat);
        patch.position.set(0, 1.22, 0.2);
        group.add(patch);
        for (const sx of [-0.3, 0.3]) {
          for (const sz of [-0.62, 0.62]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 0.18), darkMat);
            leg.position.set(sx, 0.31, sz);
            group.add(leg);
          }
        }
      } else if (def.kind === 'sheep') {
        const wool = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 1), hideMat);
        wool.scale.set(1, 0.95, 1.35);
        wool.position.y = 0.82;
        group.add(wool);
        head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.42), darkMat);
        head.position.set(0, 0.95, 0.78);
        group.add(head);
        for (const sx of [-0.26, 0.26]) {
          for (const sz of [-0.34, 0.34]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.52, 0.1), darkMat);
            leg.position.set(sx, 0.26, sz);
            group.add(leg);
          }
        }
      } else {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.95), hideMat);
        body.position.y = 0.62;
        group.add(body);
        head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.32, 0.36), hideMat);
        head.position.set(0, 0.82, 0.62);
        group.add(head);
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.5), hideMat);
        tail.position.set(0, 0.78, -0.62);
        tail.rotation.x = -0.5;
        group.add(tail);
        for (const sx of [-0.13, 0.13]) {
          for (const sz of [-0.32, 0.32]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.42, 0.11), darkMat);
            leg.position.set(sx, 0.21, sz);
            group.add(leg);
          }
        }
      }
      this.root.add(group);
      this.animalStates.push({ def, group, head, phase: i * 1.7 });
    }
  }

  private buildTraffic(): void {
    for (const def of RURAL_TRAFFIC) {
      const group = new THREE.Group();
      group.name = `RuralVehicle:${def.id}`;
      const paint = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.55, metalness: 0.2 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.4, metalness: 0.2 });
      const glass = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.15, metalness: 0.3 });
      const wheels: THREE.Mesh[] = [];
      const addWheel = (x: number, y: number, z: number, r: number, w: number): void => {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 10), dark);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(x, y, z);
        group.add(wheel);
        wheels.push(wheel);
      };
      if (def.kind === 'pickup') {
        const cab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.1, 2.2), paint);
        cab.position.set(0, 1.15, 0.35);
        group.add(cab);
        const glassBox = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 0.9), glass);
        glassBox.position.set(0, 1.45, 0.8);
        group.add(glassBox);
        const bed = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.65, 2.3), paint);
        bed.position.set(0, 0.95, -1.65);
        group.add(bed);
        addWheel(-1.0, 0.45, 1.25, 0.45, 0.3);
        addWheel(1.0, 0.45, 1.25, 0.45, 0.3);
        addWheel(-1.0, 0.45, -1.45, 0.45, 0.3);
        addWheel(1.0, 0.45, -1.45, 0.45, 0.3);
      } else if (def.kind === 'tractor') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 2.6), paint);
        body.position.set(0, 1.25, 0);
        group.add(body);
        const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.2), paint);
        cabin.position.set(0, 2.2, -0.5);
        group.add(cabin);
        const cabinGlass = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.6, 1.0), glass);
        cabinGlass.position.set(0, 2.35, -0.5);
        group.add(cabinGlass);
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.0, 6), dark);
        pipe.position.set(0.55, 2.6, 1.0);
        group.add(pipe);
        addWheel(-0.95, 0.85, -0.7, 0.85, 0.42);
        addWheel(0.95, 0.85, -0.7, 0.85, 0.42);
        addWheel(-0.85, 0.48, 1.2, 0.48, 0.3);
        addWheel(0.85, 0.48, 1.2, 0.48, 0.3);
      } else if (def.kind === 'minibus') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.8, 4.6), paint);
        body.position.set(0, 1.45, 0);
        group.add(body);
        const band = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.65, 3.8), glass);
        band.position.set(0, 1.85, 0);
        group.add(band);
        addWheel(-1.05, 0.45, 1.5, 0.45, 0.3);
        addWheel(1.05, 0.45, 1.5, 0.45, 0.3);
        addWheel(-1.05, 0.45, -1.5, 0.45, 0.3);
        addWheel(1.05, 0.45, -1.5, 0.45, 0.3);
      } else {
        const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 2.0), paint);
        cab.position.set(0, 1.7, 2.0);
        group.add(cab);
        const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.7, 0.6), glass);
        cabGlass.position.set(0, 2.2, 2.75);
        group.add(cabGlass);
        const trailer = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.5, 5.0), new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.7 }));
        trailer.position.set(0, 1.9, -1.7);
        group.add(trailer);
        addWheel(-1.1, 0.5, 2.2, 0.5, 0.34);
        addWheel(1.1, 0.5, 2.2, 0.5, 0.34);
        addWheel(-1.1, 0.5, -0.6, 0.5, 0.34);
        addWheel(1.1, 0.5, -0.6, 0.5, 0.34);
        addWheel(-1.1, 0.5, -3.0, 0.5, 0.34);
        addWheel(1.1, 0.5, -3.0, 0.5, 0.34);
      }
      this.root.add(group);
      this.vehicleStates.push({ def, group, wheels });
    }
  }

  private buildCrates(): void {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xa9763d, roughness: 0.85 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.5, emissive: 0xffb000, emissiveIntensity: 0.25 });
    for (const def of RURAL_CRATES) {
      const group = new THREE.Group();
      group.name = `RuralCrate:${def.id}`;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.6, 0.75), woodMat);
      box.position.y = 0.3;
      group.add(box);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.79, 0.14, 0.79), bandMat);
      band.position.y = 0.42;
      group.add(band);
      const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), bandMat);
      marker.position.y = 1.5;
      group.add(marker);
      const y = ruralGroundHeight(def.x, def.z);
      group.position.set(def.x, y, def.z);
      this.root.add(group);
      this.crateStates.push({ def, group, marker });
    }
  }

  private registerColliders(): void {
    for (const c of ruralBuildingColliders()) {
      this.colliders.add(
        { minX: c.x0, maxX: c.x1, minY: 0, maxY: c.h, minZ: c.z0, maxZ: c.z1 },
        'building',
        'rural',
        { id: `rural-${c.id}` },
      );
    }
  }

  /* ------------------------------------------------------------------ Steuerung */

  setPreset(preset: GraphicsPresetName): void {
    this.preset = preset;
    this.applyPreset(preset);
  }

  private applyPreset(preset: GraphicsPresetName): void {
    const limits = TREE_LIMITS[preset];
    // Fernbäume: Anzahl je InstancedMesh begrenzen (Reihenfolge: je Set 2 Meshes).
    for (let i = 0; i < this.treesFar.length; i += 1) {
      const mesh = this.treesFar[i]!;
      const isPineCanopy = mesh.name.endsWith('PineCanopy');
      const isPineTrunk = mesh.name.endsWith('PineTrunks');
      const want = isPineCanopy || isPineTrunk ? Math.min(mesh.instanceMatrix.count, Math.ceil(limits.far * 0.62)) : Math.min(mesh.instanceMatrix.count, Math.ceil(limits.far * 0.38));
      mesh.count = want;
      mesh.visible = want > 0;
    }
    // Nahbäume: 2 Meshes pro Baumart (4 insgesamt), je Hälfte begrenzen.
    let nearIndex = 0;
    for (const mesh of this.treesNear.children) {
      if (!(mesh instanceof THREE.InstancedMesh)) continue;
      const group = nearIndex < 2 ? 'pine' : 'leaf';
      const want = group === 'pine' ? Math.min(mesh.instanceMatrix.count, Math.ceil(limits.near * 0.62)) : Math.min(mesh.instanceMatrix.count, Math.ceil(limits.near * 0.38));
      // near hat evtl. wenige Bäume → nicht über Bestand hinaus.
      mesh.count = Math.min(mesh.instanceMatrix.count, want);
      nearIndex += 1;
      void group;
    }
    const pedLimit = PED_LIMITS[preset];
    for (let i = 0; i < this.pedStates.length; i += 1) this.pedStates[i]!.group.visible = i < pedLimit;
    const vehLimit = VEHICLE_LIMITS[preset];
    for (let i = 0; i < this.vehicleStates.length; i += 1) this.vehicleStates[i]!.group.visible = i < vehLimit;
  }

  setNightGlow(glow: number): void {
    this.nightGlow = Math.max(0, Math.min(1, glow));
    this.windowMaterial.emissiveIntensity = 0.15 + this.nightGlow * 1.5;
  }

  /** Markiert bereits eingesammelte Hofkisten (aus dem Spielstand). */
  markCollected(ids: readonly string[]): void {
    this.collected = new Set(ids);
    for (const crate of this.crateStates) {
      crate.group.visible = !this.collected.has(crate.def.id);
    }
  }

  getCollectedIds(): string[] {
    return [...this.collected];
  }

  takeEvents(): RuralEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events.splice(0, this.events.length);
    return out;
  }

  update(dt: number, elapsed: number, focusX: number, focusZ: number): void {
    if (this.disposed) return;
    this.time = elapsed;
    const nearRural = focusX < -520;
    const distCore = Math.hypot(focusX - (-1120), focusZ - (-460));
    // Nah-LOD-Bäume nur in Qualität >= mittel und in der Nähe des Kerns.
    this.treesNear.visible = this.preset !== 'low' && nearRural && distCore < 460;

    // Hofkisten einsammeln (Spieler/Fahrzeug-Fokus in 2,6 m).
    for (const crate of this.crateStates) {
      if (this.collected.has(crate.def.id)) continue;
      if (Math.hypot(focusX - crate.def.x, focusZ - crate.def.z) < 2.6) {
        this.collected.add(crate.def.id);
        crate.group.visible = false;
        this.cratesSinceLoad += 1;
        this.events.push({ type: 'crate', id: crate.def.id, label: crate.def.label, cash: RURAL_CRATE_CASH, x: crate.def.x, z: crate.def.z });
        if (this.collected.size >= RURAL_CRATES.length) {
          this.events.push({ type: 'crateBonus', id: 'kisten-bonus', label: 'Alle Hofkisten gesammelt', cash: RURAL_CRATE_BONUS, x: crate.def.x, z: crate.def.z });
        }
      }
    }
    // Kisten-Markierungen drehen.
    for (const crate of this.crateStates) {
      if (!crate.group.visible) continue;
      crate.marker.rotation.y += dt * 1.6;
      crate.marker.position.y = 1.5 + Math.sin(elapsed * 2.2 + crate.def.x) * 0.12;
    }

    if (!nearRural) return;

    // Wanderer auf ihren Rundwegen.
    const pedLimit = PED_LIMITS[this.preset];
    for (let i = 0; i < this.pedStates.length; i += 1) {
      if (i >= pedLimit) continue;
      const ped = this.pedStates[i]!;
      const p = ped.path;
      const dist = Math.hypot(focusX - p.points[0]!.x, focusZ - p.points[0]!.z);
      if (dist > 320) {
        ped.group.visible = false;
        continue;
      }
      ped.group.visible = true;
      const t = (((p.start + (elapsed * p.speed) / ped.length) % 1) + 1) % 1;
      const target = t * ped.length;
      let k = 0;
      while (k < ped.cumulative.length - 2 && ped.cumulative[k + 1]! < target) k += 1;
      const a = p.points[k]!;
      const b = p.points[(k + 1) % p.points.length]!;
      const segStart = ped.cumulative[k]!;
      const segLen = Math.max(0.001, ped.cumulative[k + 1]! - segStart);
      const f = Math.max(0, Math.min(1, (target - segStart) / segLen));
      const x = a.x + (b.x - a.x) * f;
      const z = a.z + (b.z - a.z) * f;
      ped.group.position.set(x, ruralGroundHeight(x, z), z);
      ped.group.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      const phase = elapsed * p.speed * 4.2 + i;
      ped.legL.rotation.x = Math.sin(phase) * 0.5;
      ped.legR.rotation.x = -Math.sin(phase) * 0.5;
      ped.body.position.y = Math.abs(Math.sin(phase)) * 0.04;
    }

    // Tiere: langsame Runde auf der Weide, Kopf nickt.
    for (const animal of this.animalStates) {
      const d = animal.def;
      const dist = Math.hypot(focusX - d.x, focusZ - d.z);
      if (dist > 260) {
        animal.group.visible = false;
        continue;
      }
      animal.group.visible = true;
      const angle = (d.kind === 'dog' ? elapsed * 0.5 : elapsed * 0.12) + animal.phase;
      const r = d.radius * 0.35 * (0.6 + 0.4 * Math.sin(elapsed * 0.15 + animal.phase));
      const x = d.x + Math.cos(angle) * r;
      const z = d.z + Math.sin(angle) * r;
      animal.group.position.set(x, ruralGroundHeight(x, z), z);
      animal.group.rotation.y = angle + Math.PI / 2;
      if (animal.head) animal.head.rotation.x = Math.sin(elapsed * (d.kind === 'cow' ? 0.7 : 1.4) + animal.phase) * 0.22;
    }

    // Landverkehr auf dem Rundkurs.
    const vehLimit = VEHICLE_LIMITS[this.preset];
    for (let i = 0; i < this.vehicleStates.length; i += 1) {
      if (i >= vehLimit) continue;
      const veh = this.vehicleStates[i]!;
      const def = veh.def;
      const t = def.start + (elapsed * def.speed) / this.loop.length;
      const pos = sampleTrafficLoop(t, this.loop);
      const y = ruralGroundHeight(pos.x, pos.z);
      veh.group.position.set(pos.x, y + 0.02, pos.z);
      veh.group.rotation.y = pos.heading;
      const wheelSpin = (elapsed * def.speed) / 0.45;
      for (const wheel of veh.wheels) wheel.rotation.x = wheelSpin;
    }
  }

  getDebugState(): {
    preset: GraphicsPresetName;
    crates: number;
    cratesCollected: number;
    treesFar: number;
    nearTreesVisible: boolean;
    peds: number;
    animals: number;
    vehicles: number;
    time: number;
    nightGlow: number;
  } {
    let treesFar = 0;
    for (const mesh of this.treesFar) treesFar += mesh.visible ? mesh.count : 0;
    return {
      preset: this.preset,
      time: this.time,
      nightGlow: this.nightGlow,
      crates: RURAL_CRATES.length,
      cratesCollected: this.collected.size,
      treesFar: Math.round(treesFar / 2),
      nearTreesVisible: this.treesNear.visible,
      peds: this.pedStates.filter((p) => p.group.visible).length,
      animals: this.animalStates.length,
      vehicles: this.vehicleStates.filter((v) => v.group.visible).length,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const c of ruralBuildingColliders()) this.colliders.remove(`rural-${c.id}`);
    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) for (const m of mat) m.dispose();
        else mat?.dispose();
      }
    });
    this.root.removeFromParent();
    this.root.clear();
    this.treesFar.length = 0;
    this.pedStates.length = 0;
    this.animalStates.length = 0;
    this.vehicleStates.length = 0;
    this.crateStates = [];
    void this.nightGlow;
    void LAND_MIN_Z;
    void ruralTreePositions;
  }
}
