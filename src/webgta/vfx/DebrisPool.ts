import * as THREE from 'three';
import { mulberry32 } from '../gfx/noise';

/**
 * Trümmer-Pool: ein InstancedMesh (1 Draw Call) mit fester Instanzzahl.
 * Instanzen fliegen mit Schwerkraft, drehen sich und sacken am Boden (y = groundY) ein.
 */
export class DebrisPool {
  readonly mesh: THREE.InstancedMesh;
  readonly capacity: number;
  private readonly geometry: THREE.BoxGeometry;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly rx: Float32Array;
  private readonly ry: Float32Array;
  private readonly rz: Float32Array;
  private readonly wx: Float32Array;
  private readonly wy: Float32Array;
  private readonly wz: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly scale: Float32Array;
  private readonly ground: Float32Array;
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3();
  private count = 0;
  private rng = mulberry32(0x51f15e);

  constructor(capacity: number) {
    this.capacity = Math.max(1, Math.floor(capacity));
    const cap = this.capacity;
    this.geometry = new THREE.BoxGeometry(0.18, 0.1, 0.26);
    this.material = new THREE.MeshStandardMaterial({
      color: 0x3a3d44,
      roughness: 0.62,
      metalness: 0.55,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, cap);
    this.mesh.name = 'VfxDebrisPool';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;

    this.px = new Float32Array(cap);
    this.py = new Float32Array(cap);
    this.pz = new Float32Array(cap);
    this.vx = new Float32Array(cap);
    this.vy = new Float32Array(cap);
    this.vz = new Float32Array(cap);
    this.rx = new Float32Array(cap);
    this.ry = new Float32Array(cap);
    this.rz = new Float32Array(cap);
    this.wx = new Float32Array(cap);
    this.wy = new Float32Array(cap);
    this.wz = new Float32Array(cap);
    this.age = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.scale = new Float32Array(cap);
    this.ground = new Float32Array(cap);

    // Alle Instanzen zunächst unsichtbar.
    this.scl.set(0, 0, 0);
    this.matrix.compose(this.pos, this.quat, this.scl);
    for (let i = 0; i < cap; i += 1) this.mesh.setMatrixAt(i, this.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  get activeCount(): number {
    return this.count;
  }

  /** Wirft `amount` Trümmer von (x, y, z) mit zufälliger Streuung. */
  spawnBurst(x: number, y: number, z: number, amount: number, speed: number, groundY = 0.13): void {
    for (let n = 0; n < amount; n += 1) {
      if (this.count >= this.capacity) return;
      const i = this.count;
      this.count += 1;
      const angle = this.rng() * Math.PI * 2;
      const up = 0.35 + this.rng() * 0.85;
      const radial = (0.4 + this.rng() * 0.6) * speed;
      this.px[i] = x + (this.rng() - 0.5) * 0.5;
      this.py[i] = y + (this.rng() - 0.5) * 0.4;
      this.pz[i] = z + (this.rng() - 0.5) * 0.5;
      this.vx[i] = Math.cos(angle) * radial;
      this.vy[i] = up * speed * (0.7 + this.rng() * 0.5);
      this.vz[i] = Math.sin(angle) * radial;
      this.rx[i] = this.rng() * Math.PI * 2;
      this.ry[i] = this.rng() * Math.PI * 2;
      this.rz[i] = this.rng() * Math.PI * 2;
      this.wx[i] = (this.rng() - 0.5) * 14;
      this.wy[i] = (this.rng() - 0.5) * 14;
      this.wz[i] = (this.rng() - 0.5) * 14;
      this.age[i] = 0;
      this.life[i] = 1.6 + this.rng() * 1.8;
      this.scale[i] = 0.6 + this.rng() * 1.1;
      this.ground[i] = groundY + this.rng() * 0.12;
    }
  }

  update(dt: number): void {
    const step = Math.min(Math.max(dt, 0), 0.1);
    let i = 0;
    while (i < this.count) {
      const nextAge = this.age[i]! + step;
      if (nextAge >= this.life[i]!) {
        const last = this.count - 1;
        if (i !== last) {
          this.px[i] = this.px[last]!;
          this.py[i] = this.py[last]!;
          this.pz[i] = this.pz[last]!;
          this.vx[i] = this.vx[last]!;
          this.vy[i] = this.vy[last]!;
          this.vz[i] = this.vz[last]!;
          this.rx[i] = this.rx[last]!;
          this.ry[i] = this.ry[last]!;
          this.rz[i] = this.rz[last]!;
          this.wx[i] = this.wx[last]!;
          this.wy[i] = this.wy[last]!;
          this.wz[i] = this.wz[last]!;
          this.age[i] = this.age[last]!;
          this.life[i] = this.life[last]!;
          this.scale[i] = this.scale[last]!;
          this.ground[i] = this.ground[last]!;
        }
        this.count = last;
        continue;
      }
      this.age[i] = nextAge;
      this.vy[i] = this.vy[i]! - 17 * step;
      let ny = this.py[i]! + this.vy[i]! * step;
      const floor = this.ground[i]!;
      if (ny < floor) {
        ny = floor;
        this.vy[i] = -this.vy[i]! * 0.32;
        this.vx[i] = this.vx[i]! * 0.55;
        this.vz[i] = this.vz[i]! * 0.55;
        this.wx[i] = this.wx[i]! * 0.5;
        this.wy[i] = this.wy[i]! * 0.5;
        this.wz[i] = this.wz[i]! * 0.5;
      }
      this.py[i] = ny;
      this.px[i] = this.px[i]! + this.vx[i]! * step;
      this.pz[i] = this.pz[i]! + this.vz[i]! * step;
      this.rx[i] = this.rx[i]! + this.wx[i]! * step;
      this.ry[i] = this.ry[i]! + this.wy[i]! * step;
      this.rz[i] = this.rz[i]! + this.wz[i]! * step;
      i += 1;
    }

    for (let k = 0; k < this.capacity; k += 1) {
      if (k < this.count) {
        const t = this.age[k]! / this.life[k]!;
        const shrink = t > 0.8 ? Math.max(0, 1 - (t - 0.8) / 0.2) : 1;
        this.pos.set(this.px[k]!, this.py[k]!, this.pz[k]!);
        this.euler.set(this.rx[k]!, this.ry[k]!, this.rz[k]!);
        this.quat.setFromEuler(this.euler);
        const s = this.scale[k]! * shrink;
        this.scl.set(s, s, s);
      } else {
        this.pos.set(0, -1000, 0);
        this.quat.identity();
        this.scl.set(0, 0, 0);
      }
      this.matrix.compose(this.pos, this.quat, this.scl);
      this.mesh.setMatrixAt(k, this.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.count = 0;
  }

  dispose(): void {
    this.mesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
