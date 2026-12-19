import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine';
import type { WeaponId } from '../core/events';
import type { VfxSystem } from '../vfx/VfxSystem';
import { rayBoxes, type WorldBox } from './collision';
import { WEAPONS, type WeaponDefinition } from './playerConfig';
import type { TargetRegistry } from './targets';

/**
 * Wurfwaffen (Molotowcocktail, Handgranate, Blendgranate):
 * - reine Bogen-Berechnung für die Bogenanzeige (testbar)
 * - einfache Flug-/Zünd-Simulation mit Aufprall, Explosion, Brandfläche und Blendung
 * - VFX-Pool für die geworfenen Objekte + Vorschau-Linie
 */

export interface ThrowVec {
  x: number;
  y: number;
  z: number;
}

export const THROW_SPEED = 15.5;
export const THROW_GRAVITY = 13.5;
export const THROW_PREVIEW_LIFE = 2.4;
export const THROW_PREVIEW_STEPS = 34;

/** Leitet die Wurfrichtung aus Blickrichtung ab (etwas nach oben, damit der Bogen trägt). */
export function launchVelocity(dir: ThrowVec, speed = THROW_SPEED, lift = 0.24): ThrowVec {
  const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const nx = dir.x / len;
  const ny = dir.y / len + lift;
  const nz = dir.z / len;
  const nLen = Math.hypot(nx, ny, nz) || 1;
  return { x: (nx / nLen) * speed, y: (ny / nLen) * speed, z: (nz / nLen) * speed };
}

/** Punkte der Flugbahn (Bogenanzeige). Bricht unter y = floor ab. */
export function computeThrowArc(
  origin: ThrowVec,
  velocity: ThrowVec,
  gravity = THROW_GRAVITY,
  steps = THROW_PREVIEW_STEPS,
  duration = THROW_PREVIEW_LIFE,
  floor = 0.05,
): ThrowVec[] {
  const points: ThrowVec[] = [];
  const n = Math.max(2, Math.round(steps));
  const dt = duration / n;
  let x = origin.x;
  let y = origin.y;
  let z = origin.z;
  let vx = velocity.x;
  let vy = velocity.y;
  let vz = velocity.z;
  points.push({ x, y, z });
  for (let i = 0; i < n; i += 1) {
    x += vx * dt;
    z += vz * dt;
    vy -= gravity * dt;
    y += vy * dt;
    if (y < floor) {
      y = floor;
      points.push({ x, y, z });
      break;
    }
    points.push({ x, y, z });
  }
  return points;
}

/** Schaden einer Explosion mit linearer Abnahme zum Rand (0 außerhalb). */
export function blastDamageAt(baseDamage: number, radius: number, distance: number): number {
  if (!Number.isFinite(baseDamage) || baseDamage <= 0 || radius <= 0) return 0;
  if (!Number.isFinite(distance) || distance >= radius) return 0;
  const t = Math.max(0, 1 - distance / radius);
  return baseDamage * t;
}

/** Zündzeit nach Aufprall: Handgranate läuft weiter (Zeitzünder), Molotow zerbricht sofort. */
export function fuseAfterImpact(weaponId: WeaponId, fuseRemaining: number): number {
  if (weaponId === 'molotov') return 0;
  return Math.max(0.1, Math.min(fuseRemaining, 1.4));
}

interface ActiveThrow {
  weaponId: WeaponId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
  age: number;
  resting: boolean;
  mesh: THREE.Mesh;
}

interface FireZone {
  x: number;
  z: number;
  radius: number;
  timeLeft: number;
  tick: number;
  fxTimer: number;
}

/** Rauchwolke der Rauchgranate (blockiert Sicht/Polizei-Feuer). */
interface SmokeZone {
  x: number;
  z: number;
  radius: number;
  timeLeft: number;
  fxTimer: number;
}

export interface ThrowCallbacks {
  onExplosion?: (x: number, y: number, z: number, radius: number) => void;
  onFlash?: (x: number, y: number, z: number, radius: number, seconds: number) => void;
  onHitTarget?: (killed: boolean) => void;
  onSmoke?: (x: number, y: number, z: number, radius: number, seconds: number) => void;
}

const MAX_THROWN = 6;
const FIRE_TICK_SEC = 0.45;
const FIRE_DPS_TICK = 9;

export class Throwables {
  readonly group = new THREE.Group();
  private readonly audio: AudioEngine | null;
  private readonly vfx: VfxSystem;
  private readonly boxes: readonly WorldBox[];
  private readonly targets: TargetRegistry;
  private readonly active: ActiveThrow[] = [];
  private readonly zones: FireZone[] = [];
  private readonly smokeZones: SmokeZone[] = [];
  private readonly previewLine: THREE.Line;
  private readonly previewPositions: Float32Array;
  private readonly previewGeometry: THREE.BufferGeometry;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly meshesByWeapon: Record<'molotov' | 'grenade' | 'flashbang' | 'smoke', THREE.Mesh>;

  constructor(options: {
    audio: AudioEngine | null;
    vfx: VfxSystem;
    boxes: readonly WorldBox[];
    targets: TargetRegistry;
  }) {
    this.audio = options.audio;
    this.vfx = options.vfx;
    this.boxes = options.boxes;
    this.targets = options.targets;
    this.group.name = 'Throwables';

    const bodyGeo = new THREE.SphereGeometry(0.09, 10, 8);
    const bottleGeo = new THREE.CylinderGeometry(0.055, 0.07, 0.26, 9);
    const canGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.2, 9);
    this.geometries.push(bodyGeo, bottleGeo, canGeo);
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x2c3a2c, roughness: 0.5, metalness: 0.45 });
    const flashMat = new THREE.MeshStandardMaterial({ color: 0xbfc4cc, roughness: 0.35, metalness: 0.7 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x3f7a4a, roughness: 0.25, metalness: 0.1, emissive: 0x163a1f, emissiveIntensity: 0.5 });
    const smokeMat = new THREE.MeshStandardMaterial({ color: 0x8a94a0, roughness: 0.55, metalness: 0.4, emissive: 0x2a3138, emissiveIntensity: 0.4 });
    this.materials.push(darkMat, flashMat, glassMat, smokeMat);
    this.meshesByWeapon = {
      molotov: new THREE.Mesh(bottleGeo, glassMat),
      grenade: new THREE.Mesh(bodyGeo, darkMat),
      flashbang: new THREE.Mesh(canGeo, flashMat),
      smoke: new THREE.Mesh(canGeo, smokeMat),
    };
    for (const mesh of Object.values(this.meshesByWeapon)) mesh.visible = false;

    // Bogenanzeige (Linie mit festen Punkten, keine Allokation im Frame).
    this.previewPositions = new Float32Array(THROW_PREVIEW_STEPS * 3);
    this.previewGeometry = new THREE.BufferGeometry();
    this.previewGeometry.setAttribute('position', new THREE.BufferAttribute(this.previewPositions, 3));
    this.previewGeometry.setDrawRange(0, 0);
    const previewMat = new THREE.LineBasicMaterial({ color: 0x7dffb2, transparent: true, opacity: 0.85, toneMapped: false });
    this.materials.push(previewMat);
    this.previewLine = new THREE.Line(this.previewGeometry, previewMat);
    this.previewLine.frustumCulled = false;
    this.previewLine.visible = false;
    this.group.add(this.previewLine);
  }

  get activeCount(): number {
    return this.active.length;
  }

  get fireZoneCount(): number {
    return this.zones.length;
  }

  get smokeZoneCount(): number {
    return this.smokeZones.length;
  }

  /** Liegt (x, z) in einer aktiven Rauchwolke? (Sicht-/Feuerblockade) */
  smokeBlockedAt(x: number, z: number): boolean {
    for (let i = 0; i < this.smokeZones.length; i += 1) {
      const zone = this.smokeZones[i]!;
      const dx = x - zone.x;
      const dz = z - zone.z;
      if (dx * dx + dz * dz <= zone.radius * zone.radius) return true;
    }
    return false;
  }

  /** Ist die Sichtlinie zwischen zwei Punkten durch Rauch blockiert? (Mitte der Strecke prüfen) */
  smokeBlocksLine(ax: number, az: number, bx: number, bz: number): boolean {
    if (this.smokeZones.length === 0) return false;
    const midX = (ax + bx) * 0.5;
    const midZ = (az + bz) * 0.5;
    if (this.smokeBlockedAt(midX, midZ)) return true;
    const q1x = ax + (bx - ax) * 0.3;
    const q1z = az + (bz - az) * 0.3;
    if (this.smokeBlockedAt(q1x, q1z)) return true;
    const q3x = ax + (bx - ax) * 0.7;
    const q3z = az + (bz - az) * 0.7;
    return this.smokeBlockedAt(q3x, q3z);
  }

  /** Zeigt die Bogenanzeige für die aktuelle Blickrichtung/Wurfwaffe. */
  updatePreview(origin: ThrowVec, dir: ThrowVec, visible: boolean): void {
    if (!visible) {
      if (this.previewLine.visible) this.previewLine.visible = false;
      return;
    }
    const velocity = launchVelocity(dir);
    const arc = computeThrowArc(origin, velocity);
    const count = Math.min(arc.length, THROW_PREVIEW_STEPS);
    for (let i = 0; i < count; i += 1) {
      const p = arc[i]!;
      this.previewPositions[i * 3] = p.x;
      this.previewPositions[i * 3 + 1] = p.y;
      this.previewPositions[i * 3 + 2] = p.z;
    }
    this.previewGeometry.setDrawRange(0, count);
    const attr = this.previewGeometry.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
    this.previewLine.visible = true;
  }

  /** Wirft eine Wurfwaffe. Gibt false zurück, wenn das Limit erreicht ist. */
  throwWeapon(weaponId: WeaponId, origin: ThrowVec, dir: ThrowVec): boolean {
    const def = WEAPONS[weaponId];
    if (def.kind !== 'throwable') return false;
    if (this.active.length >= MAX_THROWN) return false;
    const key = weaponId as 'molotov' | 'grenade' | 'flashbang' | 'smoke';
    const template = this.meshesByWeapon[key] ?? this.meshesByWeapon.grenade;
    const mesh = template.clone();
    mesh.visible = true;
    mesh.position.set(origin.x, origin.y, origin.z);
    this.group.add(mesh);
    const velocity = launchVelocity(dir);
    this.active.push({
      weaponId,
      x: origin.x,
      y: origin.y,
      z: origin.z,
      vx: velocity.x,
      vy: velocity.y,
      vz: velocity.z,
      fuse: def.fuse ?? 1.8,
      age: 0,
      resting: false,
      mesh,
    });
    this.audio?.playUiClick(240);
    return true;
  }

  update(dt: number, callbacks: ThrowCallbacks = {}): void {
    const step = Math.min(Math.max(dt, 0), 0.05);
    for (let i = this.active.length - 1; i >= 0; i -= 1) {
      const item = this.active[i]!;
      const def = WEAPONS[item.weaponId];
      item.age += step;
      item.fuse -= step;

      if (!item.resting) {
        const nx = item.x + item.vx * step;
        const ny = item.y + item.vy * step;
        const nz = item.z + item.vz * step;
        // Wandtreffer: Strahl vom alten zum neuen Punkt.
        const dx = nx - item.x;
        const dy = ny - item.y;
        const dz = nz - item.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > 0.0001) {
          const wallT = rayBoxes(item.x, item.y, item.z, dx / dist, dy / dist, dz / dist, this.boxes, dist);
          if (Number.isFinite(wallT)) {
            const t = Math.max(0, wallT - 0.06);
            item.x += (dx / dist) * t;
            item.y += (dy / dist) * t;
            item.z += (dz / dist) * t;
            item.vx *= -0.25;
            item.vz *= -0.25;
            item.vy = Math.max(0, item.vy) * 0.2;
            item.fuse = Math.min(item.fuse, fuseAfterImpact(item.weaponId, item.fuse));
            item.resting = true;
          } else {
            item.vy -= THROW_GRAVITY * step;
            item.x = nx;
            item.y = ny;
            item.z = nz;
          }
        }
        const floor = 0.08;
        if (item.y <= floor) {
          item.y = floor;
          item.vy = Math.abs(item.vy) * 0.28;
          item.vx *= 0.55;
          item.vz *= 0.55;
          if (Math.abs(item.vy) < 0.6) {
            item.vy = 0;
            item.vx = 0;
            item.vz = 0;
            item.resting = true;
          }
          item.fuse = Math.min(item.fuse, fuseAfterImpact(item.weaponId, item.fuse));
        }
      }

      item.mesh.position.set(item.x, item.y, item.z);
      item.mesh.rotation.x += step * 7;
      item.mesh.rotation.z += step * 5;

      if (item.fuse <= 0) {
        this.explode(item, def, callbacks);
        item.mesh.removeFromParent();
        this.active.splice(i, 1);
      }
    }

    // Brandflächen (Molotow): periodischer Schaden + Flammen.
    for (let i = this.zones.length - 1; i >= 0; i -= 1) {
      const zone = this.zones[i]!;
      zone.timeLeft -= step;
      zone.fxTimer -= step;
      if (zone.fxTimer <= 0) {
        zone.fxTimer = 0.18;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * zone.radius * 0.7;
        this.vfx.spawnFire({ x: zone.x + Math.cos(a) * r, y: 0.15, z: zone.z + Math.sin(a) * r }, { count: 2, size: 0.8, life: 0.55, speed: 0.6 });
      }
      zone.tick -= step;
      if (zone.tick <= 0) {
        zone.tick = FIRE_TICK_SEC;
        this.damageArea(zone.x, 1, zone.z, zone.radius, FIRE_DPS_TICK, callbacks, 'molotov');
      }
      if (zone.timeLeft <= 0) this.zones.splice(i, 1);
    }

    // Rauchwolken (Rauchgranate): dichte graue Wolken, begrenzte Partikelzahl (handyfreundlich).
    for (let i = this.smokeZones.length - 1; i >= 0; i -= 1) {
      const zone = this.smokeZones[i]!;
      zone.timeLeft -= step;
      zone.fxTimer -= step;
      if (zone.fxTimer <= 0 && zone.timeLeft > 0.8) {
        zone.fxTimer = 0.26;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * zone.radius * 0.75;
        this.vfx.spawnSmoke(
          { x: zone.x + Math.cos(a) * r, y: 0.5 + Math.random() * 0.7, z: zone.z + Math.sin(a) * r },
          { count: 2, size: 2.2, life: 2.4, rise: 0.35, brightness: 0.5, speed: 0.5, color: [0.78, 0.8, 0.83] },
        );
      }
      if (zone.timeLeft <= 0) this.smokeZones.splice(i, 1);
    }
  }

  private explode(item: ActiveThrow, def: WeaponDefinition, callbacks: ThrowCallbacks): void {
    const radius = def.blastRadius ?? 5;
    if (item.weaponId === 'molotov') {
      const x = item.x;
      const z = item.z;
      this.vfx.spawnExplosion({ x, y: item.y, z }, { radius: radius * 0.7, power: 0.45 });
      this.vfx.spawnFire({ x, y: 0.3, z }, { count: 14, size: 1.5, life: 1.0, speed: 2 });
      this.audio?.playExplosion(0.5);
      this.zones.push({ x, z, radius, timeLeft: 4.5, tick: 0, fxTimer: 0 });
      this.damageArea(x, item.y, z, radius, def.blastDamage ?? 20, callbacks, 'molotov');
      callbacks.onExplosion?.(x, item.y, z, radius);
      return;
    }
    if (item.weaponId === 'flashbang') {
      this.vfx.spawnExplosion({ x: item.x, y: item.y, z: item.z }, { radius: radius * 0.6, power: 0.35 });
      this.vfx.spawnSpark({ x: item.x, y: item.y + 0.2, z: item.z }, { count: 26, speed: 12, life: 0.35, color: [4, 4.6, 5] });
      this.audio?.playImpact(1.4, true);
      callbacks.onFlash?.(item.x, item.y, item.z, radius, def.blindSeconds ?? 3);
      return;
    }
    if (item.weaponId === 'smoke') {
      const seconds = def.smokeSeconds ?? 8;
      this.smokeZones.push({ x: item.x, z: item.z, radius, timeLeft: seconds, fxTimer: 0 });
      this.vfx.spawnSmoke(
        { x: item.x, y: item.y + 0.3, z: item.z },
        { count: 8, size: 2.4, life: 2.4, rise: 0.5, brightness: 0.52, speed: 1.2, color: [0.78, 0.8, 0.83] },
      );
      this.audio?.playImpact(0.6, false);
      callbacks.onSmoke?.(item.x, item.y, item.z, radius, seconds);
      return;
    }
    // Handgranate
    this.vfx.spawnExplosion({ x: item.x, y: item.y, z: item.z }, { radius, power: 0.9 });
    this.audio?.playExplosion(0.9);
    this.damageArea(item.x, item.y, item.z, radius, def.blastDamage ?? 90, callbacks, 'grenade');
    callbacks.onExplosion?.(item.x, item.y, item.z, radius);
  }

  private damageArea(
    x: number,
    y: number,
    z: number,
    radius: number,
    baseDamage: number,
    callbacks: ThrowCallbacks,
    sourceTag: 'grenade' | 'molotov',
  ): void {
    const list = this.targets.getTargets();
    for (let i = 0; i < list.length; i += 1) {
      const target = list[i]!;
      if (!target.alive) continue;
      const dx = target.center.x - x;
      const dy = target.center.y - y;
      const dz = target.center.z - z;
      const dist = Math.hypot(dx, dy, dz);
      const dmg = blastDamageAt(baseDamage, radius, dist);
      if (dmg <= 0.5) continue;
      const info = this.targets.applyDamage(
        target.id,
        dmg,
        `player:${sourceTag}`,
        { x: target.center.x, y: target.center.y, z: target.center.z },
        { x: 0, y: 1, z: 0 },
      );
      if (info) callbacks.onHitTarget?.(info.killed);
    }
  }

  clear(): void {
    for (const item of this.active) item.mesh.removeFromParent();
    this.active.length = 0;
    this.zones.length = 0;
    this.smokeZones.length = 0;
    this.previewLine.visible = false;
  }

  dispose(): void {
    this.clear();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.previewGeometry.dispose();
    this.group.removeFromParent();
  }
}
