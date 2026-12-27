import * as THREE from 'three';
import { PLAYER_RADIUS } from '../shared/constants.ts';
import type { TerrainSampler, Vec2 } from '../shared/types.ts';

/** Ein Hindernis aus der Welt (Haus oder Baum). Wird nur gelesen, nie verändert. */
export interface Collider {
  x: number;
  z: number;
  /** Halbe Breite/Tiefe für Häuser, Radius für Bäume. */
  halfX: number;
  halfZ: number;
  /** Drehung um Y (Häuser stehen auf 0 oder 90 Grad). */
  rotY: number;
  /** Oberkante in Welt-Einheiten (für die Kamera). */
  top: number;
}

export interface CollisionWorld {
  /** Blockiert ein Haus oder ein Baum den Spieler an dieser Stelle? */
  blocked(x: number, z: number): boolean;
  /** Blockiert ein Haus oder ein Baum die Kamera an dieser Stelle? */
  cameraBlocked(x: number, y: number, z: number): boolean;
  readonly count: number;
}

const CELL = 3;

class ColliderIndex {
  private cells = new Map<string, Collider[]>();
  readonly colliders: Collider[] = [];

  add(c: Collider): void {
    this.colliders.push(c);
    const reach = Math.max(c.halfX, c.halfZ) + 1;
    const minX = Math.floor((c.x - reach) / CELL);
    const maxX = Math.floor((c.x + reach) / CELL);
    const minZ = Math.floor((c.z - reach) / CELL);
    const maxZ = Math.floor((c.z + reach) / CELL);
    for (let cx = minX; cx <= maxX; cx += 1) {
      for (let cz = minZ; cz <= maxZ; cz += 1) {
        const key = `${cx},${cz}`;
        let list = this.cells.get(key);
        if (!list) {
          list = [];
          this.cells.set(key, list);
        }
        list.push(c);
      }
    }
  }

  near(x: number, z: number): Collider[] {
    return this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? EMPTY;
  }
}

const EMPTY: Collider[] = [];

function isRound(c: Collider): boolean {
  return c.halfX === c.halfZ;
}

function boxOverlap(c: Collider, x: number, z: number, radius: number): boolean {
  let px = x - c.x;
  let pz = z - c.z;
  if (c.rotY !== 0) {
    const cos = Math.cos(-c.rotY);
    const sin = Math.sin(-c.rotY);
    const rx = px * cos - pz * sin;
    const rz = px * sin + pz * cos;
    px = rx;
    pz = rz;
  }
  const closestX = Math.max(-c.halfX, Math.min(c.halfX, px));
  const closestZ = Math.max(-c.halfZ, Math.min(c.halfZ, pz));
  const dx = px - closestX;
  const dz = pz - closestZ;
  return dx * dx + dz * dz < radius * radius;
}

/** Baue das Kollisions-Netz aus einer Liste von Hindernissen. */
export function createCollisionWorld(colliders: Iterable<Collider>): CollisionWorld {
  const index = new ColliderIndex();
  for (const c of colliders) index.add(c);

  return {
    count: index.colliders.length,
    blocked: (x, z) => {
      for (const c of index.near(x, z)) {
        if (isRound(c)) {
          const dx = x - c.x;
          const dz = z - c.z;
          const r = c.halfX + PLAYER_RADIUS;
          if (dx * dx + dz * dz < r * r) return true;
        } else if (boxOverlap(c, x, z, PLAYER_RADIUS)) {
          return true;
        }
      }
      return false;
    },
    cameraBlocked: (x, y, z) => {
      for (const c of index.near(x, z)) {
        if (y > c.top + 0.35) continue;
        if (isRound(c)) {
          const dx = x - c.x;
          const dz = z - c.z;
          const r = c.halfX + 0.3;
          if (dx * dx + dz * dz < r * r) return true;
        } else if (boxOverlap(c, x, z, 0.3)) {
          return true;
        }
      }
      return false;
    },
  };
}

/**
 * Liest Häuser (city-walls) und Bäume (tree-trunks) aus der fertigen Welt.
 * Die Welt selbst bleibt unverändert; hier wird nur gelesen.
 */
export function buildCollisionFromWorld(world: THREE.Object3D): CollisionWorld {
  const colliders: Collider[] = [];
  world.updateMatrixWorld(true);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3();

  world.traverse((object) => {
    const mesh = object as THREE.InstancedMesh;
    if (!mesh.isInstancedMesh) return;
    if (mesh.name !== 'city-walls' && mesh.name !== 'tree-trunks') return;
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      matrix.decompose(position, quaternion, scale);
      euler.setFromQuaternion(quaternion);
      const rotY = Math.round(euler.y / (Math.PI / 2)) * (Math.PI / 2);
      if (mesh.name === 'city-walls') {
        colliders.push({
          x: position.x,
          z: position.z,
          halfX: Math.abs(scale.x) / 2,
          halfZ: Math.abs(scale.z) / 2,
          rotY,
          top: position.y + Math.abs(scale.y) / 2,
        });
      } else {
        // Baum: Stammdicke gibt die Größe, die Krone sitzt darüber.
        const size = Math.abs(scale.x) / 0.13;
        colliders.push({
          x: position.x,
          z: position.z,
          halfX: Math.max(0.24, size * 0.28),
          halfZ: Math.max(0.24, size * 0.28),
          rotY: 0,
          top: position.y + Math.abs(scale.y) + 0.75 * size,
        });
      }
    }
  });

  return createCollisionWorld(colliders);
}

/**
 * Nächster freier Landplatz rund um einen Wunschpunkt (z. B. Stadtmitte),
 * damit der Spieler nicht in einem Haus oder Baum startet.
 */
export function findFreeSpot(
  desired: Vec2,
  terrain: TerrainSampler & { landAt?: (x: number, z: number) => boolean },
  collision: CollisionWorld,
  maxRadius = 8,
): Vec2 {
  const isFree = (x: number, z: number): boolean => {
    if (!terrain.isLandAt(x, z)) return false;
    if (terrain.landAt && !terrain.landAt(x, z)) return false;
    return !collision.blocked(x, z);
  };
  if (isFree(desired.x, desired.z)) return { x: desired.x, z: desired.z };
  for (let radius = 0.4; radius <= maxRadius; radius += 0.4) {
    const steps = Math.max(8, Math.ceil(radius * 10));
    for (let i = 0; i < steps; i += 1) {
      const angle = (i / steps) * Math.PI * 2;
      const x = desired.x + Math.cos(angle) * radius;
      const z = desired.z + Math.sin(angle) * radius;
      if (isFree(x, z)) return { x, z };
    }
  }
  return { x: desired.x, z: desired.z };
}
