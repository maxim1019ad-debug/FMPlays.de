import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TrafficCarKind, TrafficCarSpec } from './trafficTypes';

/**
 * Lädt die echten CC0-Fahrzeug-GLBs (Grab3D) für den NPC-Verkehr und bereitet sie
 * als Instancing-Geometrien auf: Karosserie (einfärbbar), Scheiben, dunkle Anbauteile,
 * ein zentriertes Rad und eine vereinfachte Fern-LOD-Silhouette.
 */

/** Nur die sechs klassischen Arten laden echte GLBs; die neuen Nutz-/Spezialfahrzeuge
 *  laufen absichtlich über die leichten prozeduralen Instancing-Formen (Handy-Ladezeit). */
export const TRAFFIC_CAR_MODELS: Readonly<Partial<Record<TrafficCarKind, string>>> = {
  sedan: '/assets/webgta/vehicles/grab3d/1990s-sedan.glb',
  taxi: '/assets/webgta/vehicles/grab3d/1990s-taxi.glb',
  suv: '/assets/webgta/vehicles/grab3d/1990s-suv.glb',
  sport: '/assets/webgta/vehicles/grab3d/1990s-sports-car.glb',
  van: '/assets/webgta/vehicles/grab3d/1990s-minivan.glb',
  truck: '/assets/webgta/vehicles/grab3d/delivery-truck.glb',
};

export interface RealCarGeometry {
  body: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  /** Ein Rad, zentriert um den Ursprung (Achse = X). */
  wheels: THREE.BufferGeometry;
  /** Vereinfachte Fern-LOD-Geometrie (Karosserie + Scheiben). */
  far: THREE.BufferGeometry;
  wheelOffsets: Array<{ x: number; y: number; z: number }>;
  wheelRadius: number;
}

type WheelSide = 'fl' | 'fr' | 'rl' | 'rr';

function emptyGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(0), 3));
  return geo;
}

function prepGeometry(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): THREE.BufferGeometry {
  const base = geometry.clone();
  base.applyMatrix4(matrix);
  let out = base;
  if (base.getIndex()) {
    out = base.toNonIndexed();
    base.dispose();
  }
  for (const name of Object.keys(out.attributes)) {
    if (name !== 'position' && name !== 'normal') out.deleteAttribute(name);
  }
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  return out;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 0) return emptyGeometry();
  if (parts.length === 1) return parts[0]!;
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (merged) return merged;
  return emptyGeometry();
}

/** Einfache Vertex-Cluster-Vereinfachung für die Fern-LOD-Silhouette. */
function decimate(geometry: THREE.BufferGeometry, cells = 12): THREE.BufferGeometry {
  const pos = geometry.getAttribute('position');
  if (!pos || pos.count === 0) return emptyGeometry();
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const size = box.getSize(new THREE.Vector3());
  const cell = Math.max(0.1, Math.max(size.x, size.y, size.z) / cells);
  const clusters: Array<{ x: number; y: number; z: number; n: number }> = [];
  const lookup = new Map<string, number>();
  const remap = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = `${Math.floor((x - box.min.x) / cell)},${Math.floor((y - box.min.y) / cell)},${Math.floor((z - box.min.z) / cell)}`;
    let id = lookup.get(key);
    if (id === undefined) {
      id = clusters.length;
      lookup.set(key, id);
      clusters.push({ x: 0, y: 0, z: 0, n: 0 });
    }
    const c = clusters[id]!;
    c.x += x;
    c.y += y;
    c.z += z;
    c.n += 1;
    remap[i] = id;
  }
  const used = new Uint8Array(clusters.length);
  const indices: number[] = [];
  for (let i = 0; i + 2 < pos.count; i += 3) {
    const a = remap[i]!;
    const b = remap[i + 1]!;
    const c = remap[i + 2]!;
    if (a === b || b === c || a === c) continue;
    indices.push(a, b, c);
    used[a] = 1;
    used[b] = 1;
    used[c] = 1;
  }
  const newIndex = new Map<number, number>();
  const positions: number[] = [];
  for (let i = 0; i < clusters.length; i += 1) {
    if (!used[i]) continue;
    const c = clusters[i]!;
    newIndex.set(i, positions.length / 3);
    positions.push(c.x / c.n, c.y / c.n, c.z / c.n);
  }
  const outIndex = indices.map((i) => newIndex.get(i)!);
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setIndex(outIndex);
  out.computeVertexNormals();
  out.computeBoundingSphere();
  return out;
}

function namesOf(object: THREE.Object3D): string {
  const names: string[] = [];
  let cur: THREE.Object3D | null = object;
  while (cur) {
    if (cur.name) names.push(cur.name.toLowerCase());
    cur = cur.parent;
  }
  return names.join(' ');
}

function buildRealCarGeometry(gltf: { scene: THREE.Object3D }, spec: TrafficCarSpec): RealCarGeometry | null {
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(scene);
  const size = bounds.getSize(new THREE.Vector3());
  if (!Number.isFinite(size.z) || size.z <= 0.01) return null;
  const scale = spec.length / size.z;
  const center = bounds.getCenter(new THREE.Vector3());
  const norm = new THREE.Matrix4()
    .makeScale(scale, scale, scale)
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z));

  const bodyParts: THREE.BufferGeometry[] = [];
  const glassParts: THREE.BufferGeometry[] = [];
  const darkParts: THREE.BufferGeometry[] = [];
  const wheelParts: Record<WheelSide, THREE.BufferGeometry[]> = { fl: [], fr: [], rl: [], rr: [] };

  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const allNames = namesOf(object);
    if (allNames.includes('spare')) return;
    const mat = Array.isArray(object.material) ? object.material[0] : object.material;
    const matName = (mat?.name ?? '').toLowerCase();
    const matrix = new THREE.Matrix4().multiplyMatrices(norm, object.matrixWorld);
    const geo = prepGeometry(object.geometry, matrix);

    const wheel = allNames.match(/wheel[_-](fl|fr|rl|rr)/);
    if (wheel) {
      wheelParts[wheel[1] as WheelSide].push(geo);
      return;
    }
    if (/window|glass/.test(allNames) || /window|glass/.test(matName)) {
      glassParts.push(geo);
    } else if (/trim_charcoal|rubber|black_trim/.test(matName)) {
      darkParts.push(geo);
    } else {
      bodyParts.push(geo);
    }
  });

  const body = merge(bodyParts);
  const glass = merge(glassParts);
  const dark = merge(darkParts);
  if (body.getAttribute('position').count === 0) {
    body.dispose();
    glass.dispose();
    dark.dispose();
    return null;
  }

  const wheelCenters: Partial<Record<WheelSide, THREE.Vector3>> = {};
  let wheelFL: THREE.BufferGeometry | null = null;
  for (const side of ['fl', 'fr', 'rl', 'rr'] as WheelSide[]) {
    const parts = wheelParts[side];
    if (parts.length === 0) continue;
    const merged = merge(parts);
    const box = new THREE.Box3().setFromBufferAttribute(merged.getAttribute('position') as THREE.BufferAttribute);
    wheelCenters[side] = box.getCenter(new THREE.Vector3());
    if (side === 'fl') {
      const c = wheelCenters[side]!;
      merged.translate(-c.x, -c.y, -c.z);
      wheelFL = merged;
    } else {
      merged.dispose();
    }
  }
  const wheelOffsets: Array<{ x: number; y: number; z: number }> = [];
  for (const side of ['fl', 'fr', 'rl', 'rr'] as WheelSide[]) {
    const c = wheelCenters[side];
    if (c) wheelOffsets.push({ x: c.x, y: c.y, z: c.z });
  }
  let wheelRadius = 0.34;
  if (wheelFL) {
    const box = new THREE.Box3().setFromBufferAttribute(wheelFL.getAttribute('position') as THREE.BufferAttribute);
    wheelRadius = Math.max(0.2, (box.max.y - box.min.y) / 2);
  }

  // Fern-LOD: Karosserie + Scheiben verschmelzen und stark vereinfachen.
  const farSource = mergeGeometries([body.clone(), glass.clone()], false) ?? body.clone();
  const far = decimate(farSource, 12);
  farSource.dispose();
  if (!wheelFL) wheelFL = emptyGeometry();

  return { body, glass, dark, wheels: wheelFL, far, wheelOffsets, wheelRadius };
}

/** Lädt die echten Fahrzeugmodelle für den Verkehr. Fehler je Art werden nur geloggt. */
export async function loadTrafficCarModels(
  specs: Readonly<Record<TrafficCarKind, TrafficCarSpec>>,
  kinds: readonly TrafficCarKind[],
): Promise<Partial<Record<TrafficCarKind, RealCarGeometry>>> {
  const loader = new GLTFLoader();
  const result: Partial<Record<TrafficCarKind, RealCarGeometry>> = {};
  await Promise.all(
    kinds.map(async (kind) => {
      const url = TRAFFIC_CAR_MODELS[kind];
      if (!url) return;
      try {
        const gltf = await loader.loadAsync(url);
        const geo = buildRealCarGeometry(gltf, specs[kind]);
        if (geo) result[kind] = geo;
      } catch (error) {
        console.warn(`[WebGTA] NPC-Fahrzeugmodell ${url} konnte nicht geladen werden, bleibe bei Box-Fallback.`, error);
      }
    }),
  );
  return result;
}
