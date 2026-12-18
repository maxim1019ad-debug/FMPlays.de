import * as THREE from 'three';
import { enableBloom } from '../gfx/Materials';
import type { VfxSystem } from '../vfx/VfxSystem';
import { rayBoxes, raySphere, type WorldBox } from './collision';
import type { TargetRegistry } from './targets';

const MAX_PROJECTILES = 64;

export interface ProjectileSpawn {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  speed: number;
  damage: number;
  range: number;
  sourceId: string;
}

export interface ProjectileCallbacks {
  onTargetHit: (targetId: string, killed: boolean) => void;
  onImpact: (x: number, y: number, z: number, hitTarget: boolean) => void;
}

/**
 * Fester Projektil-Pool: bewegte, leuchtende Kugeln (ein InstancedMesh).
 * Pro Tick wird ein Zwischenstrahl von der alten zur neuen Position geprüft
 * (Welt-Boxen + TargetRegistry), damit schnelle Projektile nicht durch Ziele springen.
 */
export class ProjectilePool {
  readonly mesh: THREE.InstancedMesh;
  private readonly capacity = MAX_PROJECTILES;
  private readonly geometry: THREE.SphereGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly px = new Float32Array(MAX_PROJECTILES);
  private readonly py = new Float32Array(MAX_PROJECTILES);
  private readonly pz = new Float32Array(MAX_PROJECTILES);
  private readonly vx = new Float32Array(MAX_PROJECTILES);
  private readonly vy = new Float32Array(MAX_PROJECTILES);
  private readonly vz = new Float32Array(MAX_PROJECTILES);
  private readonly damage = new Float32Array(MAX_PROJECTILES);
  private readonly remaining = new Float32Array(MAX_PROJECTILES);
  private readonly sourceIndex = new Uint8Array(MAX_PROJECTILES);
  private count = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly scale = new THREE.Vector3(1, 1, 1);

  constructor() {
    this.geometry = new THREE.SphereGeometry(0.055, 6, 4);
    this.material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.6, 1.9, 0.8),
      toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, this.capacity);
    this.mesh.name = 'PlayerProjectiles';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    enableBloom(this.mesh);
    this.matrix.makeScale(0, 0, 0);
    for (let i = 0; i < this.capacity; i += 1) {
      this.mesh.setMatrixAt(i, this.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  get activeCount(): number {
    return this.count;
  }

  spawn(spec: ProjectileSpawn): boolean {
    if (this.count >= this.capacity) return false;
    const i = this.count;
    this.count += 1;
    this.px[i] = spec.x;
    this.py[i] = spec.y;
    this.pz[i] = spec.z;
    this.vx[i] = spec.dx * spec.speed;
    this.vy[i] = spec.dy * spec.speed;
    this.vz[i] = spec.dz * spec.speed;
    this.damage[i] = spec.damage;
    this.remaining[i] = spec.range;
    this.sourceIndex[i] = 0;
    void spec.sourceId;
    return true;
  }

  private removeAt(i: number): void {
    const last = this.count - 1;
    if (i !== last) {
      this.px[i] = this.px[last]!;
      this.py[i] = this.py[last]!;
      this.pz[i] = this.pz[last]!;
      this.vx[i] = this.vx[last]!;
      this.vy[i] = this.vy[last]!;
      this.vz[i] = this.vz[last]!;
      this.damage[i] = this.damage[last]!;
      this.remaining[i] = this.remaining[last]!;
      this.sourceIndex[i] = this.sourceIndex[last]!;
    }
    this.count = last;
  }

  update(
    dt: number,
    boxes: readonly WorldBox[],
    targets: TargetRegistry,
    vfx: VfxSystem,
    callbacks: ProjectileCallbacks,
  ): void {
    const step = Math.min(Math.max(dt, 0), 0.05);
    let i = 0;
    while (i < this.count) {
      const speed = Math.hypot(this.vx[i]!, this.vy[i]!, this.vz[i]!) || 1;
      const dx = this.vx[i]! / speed;
      const dy = this.vy[i]! / speed;
      const dz = this.vz[i]! / speed;
      const move = speed * step;
      const remain = this.remaining[i]!;
      const travel = Math.min(move, remain);

      const ox = this.px[i]!;
      const oy = this.py[i]!;
      const oz = this.pz[i]!;
      const nx = ox + dx * travel;
      const ny = oy + dy * travel;
      const nz = oz + dz * travel;

      // Zwischenstrahl: nächster Wandtreffer und nächster Zieltreffer.
      let wallT = rayBoxes(ox, oy, oz, dx, dy, dz, boxes, travel);
      if (!Number.isFinite(wallT)) wallT = Infinity;
      const targetHit = targets.raycast(ox, oy, oz, dx, dy, dz, Math.min(travel, wallT));

      if (targetHit) {
        const hitT = targetHit.t;
        const hx = ox + dx * hitT;
        const hy = oy + dy * hitT;
        const hz = oz + dz * hitT;
        const damage = this.damage[i]! * (targetHit.headshot ? 1.8 : 1);
        const info = targets.applyDamage(targetHit.target.id, damage, 'player', { x: hx, y: hy, z: hz }, { x: dx, y: dy, z: dz });
        vfx.spawnTracer({ x: ox, y: oy, z: oz }, { x: hx, y: hy, z: hz });
        vfx.spawnSpark({ x: hx, y: hy, z: hz }, { count: 5, speed: 5, direction: { x: -dx, y: -dy, z: -dz }, spread: 0.6 });
        callbacks.onTargetHit(targetHit.target.id, info?.killed ?? false);
        callbacks.onImpact(hx, hy, hz, true);
        this.removeAt(i);
        continue;
      }

      if (Number.isFinite(wallT)) {
        const hx = ox + dx * wallT;
        const hy = oy + dy * wallT;
        const hz = oz + dz * wallT;
        vfx.spawnTracer({ x: ox, y: oy, z: oz }, { x: hx, y: hy, z: hz });
        vfx.spawnSpark({ x: hx, y: hy, z: hz }, { count: 4, speed: 4.5, direction: { x: -dx, y: -dy, z: -dz }, spread: 0.7 });
        if (typeof vfx.spawnBulletHole === 'function') {
          vfx.spawnBulletHole({ x: hx, y: hy, z: hz }, { x: -dx, y: -dy, z: -dz });
        }
        callbacks.onImpact(hx, hy, hz, false);
        this.removeAt(i);
        continue;
      }

      this.px[i] = nx;
      this.py[i] = ny;
      this.pz[i] = nz;
      this.remaining[i] = remain - travel;
      if (this.remaining[i]! <= 0.001) {
        this.removeAt(i);
        continue;
      }
      i += 1;
    }

    // Instanz-Matrizen aktualisieren (nur Translation; leere Slots auf Skalierung 0).
    for (let k = 0; k < this.capacity; k += 1) {
      if (k < this.count) {
        this.matrix.makeTranslation(this.px[k]!, this.py[k]!, this.pz[k]!);
        this.matrix.scale(this.scale);
      } else {
        this.matrix.makeScale(0, 0, 0);
      }
      this.mesh.setMatrixAt(k, this.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.count = 0;
    this.matrix.makeScale(0, 0, 0);
    for (let k = 0; k < this.capacity; k += 1) {
      this.mesh.setMatrixAt(k, this.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
  }
}

/** Hilfsfunktion für Tests: Strahl gegen Kugel (identisch zum Pool-Test). */
export function projectileHitsSphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
): boolean {
  return raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, radius) !== Infinity;
}
