import * as THREE from 'three';
import { enableBloom } from '../gfx/Materials';
import { DebrisPool } from './DebrisPool';
import { BulletHolePool, ShellPool, ShockwavePool, TracerPool } from './MeshPools';
import { ParticlePool } from './ParticlePool';
import { createGlowTexture, createSmokeTexture } from './textures';

/** Vektor-Schnittstelle ohne Three-Abhängigkeit (wie in core/events.ts). */
export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface SparkOptions {
  /** Anzahl Funken (Standard 8). */
  count?: number;
  /** Startgeschwindigkeit in m/s (Standard 6). */
  speed?: number;
  /** Farbe als lineares RGB, Werte > 1 leuchten. Standard warmgelb. */
  color?: readonly [number, number, number];
  /** Lebensdauer in Sekunden (Standard 0.35). */
  life?: number;
  /** Streurichtung (wird als Hauptrichtung genutzt), Standard radial. */
  direction?: Vec3Like;
  /** Streukegel 0..1 um die Richtung. */
  spread?: number;
}

export interface SmokeOptions {
  /** Anzahl Wolken (Standard 4). */
  count?: number;
  /** Startgröße in Metern (Standard 1.2). */
  size?: number;
  /** Lebensdauer in Sekunden (Standard 1.6). */
  life?: number;
  /** Aufsteig-Geschwindigkeit (Standard 1.4). */
  rise?: number;
  /** Helligkeit der Wolke 0..1 (Standard 0.55 für Reifenqualm, 0.2 für Explosionsrauch). */
  brightness?: number;
  /** Startgeschwindigkeit (Standard 1.2). */
  speed?: number;
  /** Farbe (Standard hellgrau). */
  color?: readonly [number, number, number];
}

export interface FireOptions {
  count?: number;
  size?: number;
  life?: number;
  speed?: number;
}

export interface ExplosionOptions {
  /** Radius der Schockwelle in Metern (Standard 9). */
  radius?: number;
  /** Stärke 0.5..2 (Standard 1). */
  power?: number;
}

export interface MuzzleFlashOptions {
  /** Größe der Flamme (Standard 0.5). */
  size?: number;
}

/**
 * VFX-Baukasten mit festen Object Pools (keine Allokation im Frame).
 * Schnittstelle für Fahrzeug-, Waffen- und Polizei-Code:
 *
 *   renderer.vfx.spawnSpark(pos);
 *   renderer.vfx.spawnExplosion(pos);
 *   renderer.vfx.spawnTireSmoke(wheelPos);
 *   renderer.vfx.spawnMuzzleFlash(pos, direction);
 *   renderer.vfx.spawnTracer(from, to);
 *   renderer.vfx.spawnDebris(pos, 10);
 *
 * Alle Pools hängen unter `root`, das die Szene einmalig aufnimmt.
 */
export class VfxSystem {
  readonly root = new THREE.Group();
  readonly smoke: ParticlePool;
  readonly sparks: ParticlePool;
  readonly fire: ParticlePool;
  readonly debris: DebrisPool;
  readonly tracers: TracerPool;
  readonly shockwaves: ShockwavePool;
  readonly shells: ShellPool;
  readonly bulletHoles: BulletHolePool;

  private readonly smokeTexture: THREE.Texture;
  private readonly glowTexture: THREE.Texture;
  private particleBudget = 1400;
  private disposed = false;
  private readonly tmpDir = new THREE.Vector3();

  constructor(options: { particleBudget?: number } = {}) {
    this.root.name = 'VfxSystem';
    this.particleBudget = Math.max(120, options.particleBudget ?? 1400);
    this.smokeTexture = createSmokeTexture();
    this.glowTexture = createGlowTexture();

    this.smoke = new ParticlePool(420, {
      texture: this.smokeTexture,
      additive: false,
      name: 'Smoke',
      opacity: 0.9,
    });
    this.sparks = new ParticlePool(360, {
      texture: this.glowTexture,
      additive: true,
      name: 'Sparks',
      opacity: 1,
    });
    this.fire = new ParticlePool(260, {
      texture: this.glowTexture,
      additive: true,
      name: 'Fire',
      opacity: 1,
    });
    this.debris = new DebrisPool(64);
    this.tracers = new TracerPool();
    this.shockwaves = new ShockwavePool();
    this.shells = new ShellPool();
    this.bulletHoles = new BulletHolePool();

    // Glühende Pools auf den Bloom-Layer legen (bleiben auf Layer 0 sichtbar).
    enableBloom(this.sparks.points);
    enableBloom(this.fire.points);
    enableBloom(this.tracers.object);
    enableBloom(this.shockwaves.group);

    this.root.add(this.smoke.points);
    this.root.add(this.sparks.points);
    this.root.add(this.fire.points);
    this.root.add(this.debris.mesh);
    this.root.add(this.tracers.object);
    this.root.add(this.shockwaves.group);
    this.root.add(this.shells.mesh);
    this.root.add(this.bulletHoles.mesh);
  }

  get activeParticles(): number {
    return this.smoke.activeCount + this.sparks.activeCount + this.fire.activeCount;
  }

  /** Setzt das Partikelbudget (aus Grafik-Preset). */
  setBudget(budget: number): void {
    this.particleBudget = Math.max(120, budget);
  }

  private hasBudget(): boolean {
    return this.activeParticles < this.particleBudget;
  }

  /** Funken (Schuss, Metall, Bremsen, Drift). Leuchten im Bloom. */
  spawnSpark(pos: Vec3Like, options: SparkOptions = {}): void {
    if (this.disposed || !this.hasBudget()) return;
    const count = Math.max(1, Math.round(options.count ?? 8));
    const speed = options.speed ?? 6;
    const life = options.life ?? 0.35;
    const [r, g, b] = options.color ?? [2.8, 1.9, 0.8];
    const dir = options.direction;
    const spread = options.spread ?? 1;
    for (let i = 0; i < count; i += 1) {
      if (!this.hasBudget()) return;
      const angle = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.35) * Math.PI * 0.7;
      let dx = Math.cos(angle) * Math.cos(elev);
      let dy = Math.sin(elev);
      let dz = Math.sin(angle) * Math.cos(elev);
      if (dir) {
        const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
        const nx = dir.x / len;
        const ny = dir.y / len;
        const nz = dir.z / len;
        dx = nx + dx * spread * 0.6;
        dy = ny + dy * spread * 0.6;
        dz = nz + dz * spread * 0.6;
      }
      const v = speed * (0.35 + Math.random() * 0.85);
      this.sparks.spawn({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        vx: dx * v,
        vy: dy * v + 1.2,
        vz: dz * v,
        life: life * (0.6 + Math.random() * 0.8),
        sizeStart: 0.1 + Math.random() * 0.08,
        sizeEnd: 0.03,
        r: r * (0.8 + Math.random() * 0.4),
        g: g * (0.8 + Math.random() * 0.4),
        b: b * (0.8 + Math.random() * 0.4),
        alpha: 1,
        gravity: -12,
        drag: 1.6,
      });
    }
  }

  /** Weicher Rauch / Reifenqualm. */
  spawnSmoke(pos: Vec3Like, options: SmokeOptions = {}): void {
    if (this.disposed || !this.hasBudget()) return;
    const count = Math.max(1, Math.round(options.count ?? 4));
    const size = options.size ?? 1.2;
    const life = options.life ?? 1.6;
    const rise = options.rise ?? 1.4;
    const brightness = options.brightness ?? 0.55;
    const speed = options.speed ?? 1.2;
    const [r, g, b] = options.color ?? [1, 1, 1];
    for (let i = 0; i < count; i += 1) {
      if (!this.hasBudget()) return;
      const angle = Math.random() * Math.PI * 2;
      const radial = Math.random() * speed;
      const shade = brightness * (0.75 + Math.random() * 0.25);
      this.smoke.spawn({
        x: pos.x + (Math.random() - 0.5) * 0.35,
        y: pos.y + Math.random() * 0.25,
        z: pos.z + (Math.random() - 0.5) * 0.35,
        vx: Math.cos(angle) * radial,
        vy: rise * (0.6 + Math.random() * 0.6),
        vz: Math.sin(angle) * radial,
        life: life * (0.7 + Math.random() * 0.6),
        sizeStart: size * 0.55,
        sizeEnd: size * (1.8 + Math.random() * 0.8),
        r: r * shade,
        g: g * shade,
        b: b * shade,
        alpha: 0.85,
        gravity: 0.4,
        drag: 0.9,
      });
    }
  }

  /** Reifenqualm an einem Rad (weißlich, steigt auf). */
  spawnTireSmoke(pos: Vec3Like, intensity = 1): void {
    const amount = Math.max(1, Math.round(2 * intensity));
    this.spawnSmoke(pos, {
      count: amount,
      size: 0.9 + 0.3 * intensity,
      life: 1.3 + 0.4 * intensity,
      rise: 1.1 + 0.4 * intensity,
      speed: 0.9 + 0.6 * intensity,
      brightness: 0.62,
    });
  }

  /** Wasserstrahl (Feuerwehr): helle, bläuliche Tropfen mit Bogen-Flugbahn. */
  spawnWaterSpray(pos: Vec3Like, direction: Vec3Like, count = 8): void {
    if (this.disposed || !this.hasBudget()) return;
    const dir = this.tmpDir.set(direction.x, direction.y, direction.z);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0.35, 1);
    dir.normalize();
    const amount = Math.max(1, Math.round(count));
    for (let i = 0; i < amount; i += 1) {
      if (!this.hasBudget()) return;
      const speed = 9 + Math.random() * 5;
      this.sparks.spawn({
        x: pos.x + (Math.random() - 0.5) * 0.25,
        y: pos.y + (Math.random() - 0.5) * 0.15,
        z: pos.z + (Math.random() - 0.5) * 0.25,
        vx: dir.x * speed + (Math.random() - 0.5) * 1.6,
        vy: dir.y * speed + 1.4 + Math.random() * 1.2,
        vz: dir.z * speed + (Math.random() - 0.5) * 1.6,
        life: 0.32 + Math.random() * 0.22,
        sizeStart: 0.16 + Math.random() * 0.08,
        sizeEnd: 0.05,
        r: 0.55 + Math.random() * 0.25,
        g: 0.85 + Math.random() * 0.2,
        b: 1.5 + Math.random() * 0.4,
        alpha: 0.8,
        gravity: -11,
        drag: 0.8,
      });
    }
  }

  /** Feuerflamme (brennendes Auto, Fass, Mündung). Leuchtet im Bloom. */
  spawnFire(pos: Vec3Like, options: FireOptions = {}): void {
    if (this.disposed || !this.hasBudget()) return;
    const count = Math.max(1, Math.round(options.count ?? 6));
    const size = options.size ?? 0.9;
    const life = options.life ?? 0.65;
    const speed = options.speed ?? 0.9;
    for (let i = 0; i < count; i += 1) {
      if (!this.hasBudget()) return;
      const angle = Math.random() * Math.PI * 2;
      const radial = Math.random() * speed * 0.4;
      const hot = Math.random();
      this.fire.spawn({
        x: pos.x + (Math.random() - 0.5) * size * 0.4,
        y: pos.y + Math.random() * size * 0.25,
        z: pos.z + (Math.random() - 0.5) * size * 0.4,
        vx: Math.cos(angle) * radial,
        vy: 1.1 + Math.random() * 1.4,
        vz: Math.sin(angle) * radial,
        life: life * (0.7 + Math.random() * 0.6),
        sizeStart: size * (0.5 + Math.random() * 0.3),
        sizeEnd: size * 0.12,
        r: 2.6 + hot * 0.9,
        g: 1.25 + hot * 0.55,
        b: 0.28 + hot * 0.2,
        alpha: 1,
        gravity: 1.6,
        drag: 0.8,
      });
    }
  }

  /** Explosion: Feuerball, Rauchsäule, Funken, Trümmer und Schockwellen-Ring. */
  spawnExplosion(pos: Vec3Like, options: ExplosionOptions = {}): void {
    if (this.disposed) return;
    const power = THREE.MathUtils.clamp(options.power ?? 1, 0.4, 2.5);
    const radius = options.radius ?? 9 * power;

    // Feuerball
    this.spawnFire({ x: pos.x, y: pos.y + 0.3, z: pos.z }, { count: Math.round(26 * power), size: 3.4 * power, life: 0.9, speed: 3 });
    // Kern-Flash
    for (let i = 0; i < Math.round(4 * power); i += 1) {
      this.fire.spawn({
        x: pos.x + (Math.random() - 0.5) * 0.6,
        y: pos.y + 0.4 + Math.random() * 0.6,
        z: pos.z + (Math.random() - 0.5) * 0.6,
        vx: (Math.random() - 0.5) * 2,
        vy: 1.5 + Math.random() * 2,
        vz: (Math.random() - 0.5) * 2,
        life: 0.32 + Math.random() * 0.14,
        sizeStart: 4.2 * power,
        sizeEnd: 1.6 * power,
        r: 4.5,
        g: 3.2,
        b: 1.7,
        alpha: 1,
        gravity: 0.6,
        drag: 1.4,
      });
    }
    // Rauchsäule
    this.spawnSmoke(
      { x: pos.x, y: pos.y + 0.8, z: pos.z },
      { count: Math.round(16 * power), size: 3.2 * power, life: 3.4, rise: 2.8, speed: 3.4, brightness: 0.16, color: [0.55, 0.55, 0.6] },
    );
    // Funken
    this.spawnSpark({ x: pos.x, y: pos.y + 0.5, z: pos.z }, {
      count: Math.round(40 * power),
      speed: 17 * power,
      life: 0.9,
      color: [3.2, 2.0, 0.7],
    });
    // Trümmer
    this.debris.spawnBurst(pos.x, pos.y + 0.6, pos.z, Math.round(12 * power), 11 * power);
    // Schockwelle
    this.shockwaves.spawn(pos.x, pos.y + 0.7, pos.z, radius, 0.55, 1.5, 1.05, 0.62);
  }

  /** Mündungsfeuer: kurzer greller Blitz in Schussrichtung. */
  spawnMuzzleFlash(pos: Vec3Like, direction?: Vec3Like, options: MuzzleFlashOptions = {}): void {
    if (this.disposed || !this.hasBudget()) return;
    const size = options.size ?? 0.5;
    const dir = this.tmpDir.set(direction?.x ?? 0, direction?.y ?? 0, direction?.z ?? -1);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
    dir.normalize();
    for (let i = 0; i < 3; i += 1) {
      const along = 0.05 + i * 0.16 * size;
      this.fire.spawn({
        x: pos.x + dir.x * along,
        y: pos.y + dir.y * along,
        z: pos.z + dir.z * along,
        vx: dir.x * 1.5,
        vy: dir.y * 1.5,
        vz: dir.z * 1.5,
        life: 0.055 + i * 0.012,
        sizeStart: size * (1.2 - i * 0.22),
        sizeEnd: size * 0.25,
        r: 4.2,
        g: 3.0,
        b: 1.3,
        alpha: 1,
        gravity: 0,
        drag: 2,
      });
    }
  }

  /** Leuchtspur von Schusswaffen (Mündung → Einschlag/Ziel). */
  spawnTracer(from: Vec3Like, to: Vec3Like): void {
    if (this.disposed) return;
    this.tracers.spawn(from.x, from.y, from.z, to.x, to.y, to.z);
  }

  /** Hülse auswerfen: fliegt seitlich/rechts aus der Waffe und fällt zu Boden. */
  spawnShell(pos: Vec3Like, direction: Vec3Like, right: Vec3Like): void {
    if (this.disposed) return;
    const speed = 2.2 + Math.random() * 0.8;
    const vx = right.x * speed - direction.x * 0.5 + (Math.random() - 0.5) * 0.4;
    const vy = 1.6 + Math.random() * 0.7;
    const vz = right.z * speed - direction.z * 0.5 + (Math.random() - 0.5) * 0.4;
    this.shells.spawn(pos.x + right.x * 0.12, pos.y + 0.02, pos.z + right.z * 0.12, vx, vy, vz);
  }

  /** Einschussloch an einer Wand (normal zeigt aus der Wand heraus). */
  spawnBulletHole(pos: Vec3Like, normal: Vec3Like): void {
    if (this.disposed) return;
    this.bulletHoles.spawn(pos.x, pos.y, pos.z, normal.x, normal.y, normal.z);
  }

  /** Trümmerwurf (z. B. Karambolage, Zerstörung). */
  spawnDebris(pos: Vec3Like, amount = 8, speed = 7): void {
    if (this.disposed) return;
    this.debris.spawnBurst(pos.x, pos.y, pos.z, Math.round(amount), speed);
  }

  /**
   * Aktualisiert alle Pools. `camera` und `viewportHeightPx` werden für die
   * kamerazugewandte Sprite-Größe gebraucht.
   */
  update(dt: number, camera: THREE.Camera, viewportHeightPx: number): void {
    if (this.disposed) return;
    const projectionScale = viewportHeightPx * 0.5 * Math.abs(camera.projectionMatrix.elements[5] ?? 1);
    this.smoke.setProjectionScale(projectionScale);
    this.sparks.setProjectionScale(projectionScale);
    this.fire.setProjectionScale(projectionScale);
    this.smoke.update(dt);
    this.sparks.update(dt);
    this.fire.update(dt);
    this.debris.update(dt);
    this.tracers.update(dt);
    this.shockwaves.update(dt, camera);
    this.shells.update(dt);
    this.bulletHoles.update(dt);
  }

  /** Entfernt alle aktiven Partikel (z. B. bei Szenenwechsel). */
  clear(): void {
    this.smoke.clear();
    this.sparks.clear();
    this.fire.clear();
    this.debris.clear();
    this.tracers.clear();
    this.shockwaves.clear();
    this.shells.clear();
    this.bulletHoles.clear();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.smoke.dispose();
    this.sparks.dispose();
    this.fire.dispose();
    this.debris.dispose();
    this.tracers.dispose();
    this.shockwaves.dispose();
    this.shells.dispose();
    this.bulletHoles.dispose();
    this.smokeTexture.dispose();
    this.glowTexture.dispose();
    this.root.clear();
  }
}
