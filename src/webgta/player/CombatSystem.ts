import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WeaponId, WebGtaEvents } from '../core/events';
import type { VfxSystem } from '../vfx/VfxSystem';
import { applyAimAssistDirection } from './aimAssist';
import { rayBoxes, type WorldBox } from './collision';
import { coverSpreadMultiplier, type CoverFireMode } from './cover';
import { ProjectilePool, type ProjectileCallbacks } from './ProjectilePool';
import {
  AMMO_PICKUP_AMOUNTS,
  DEG_TO_RAD,
  WEAPONS,
  WEAPON_ORDER,
  computeSpreadAngle,
  createInitialWeaponStates,
  isGun,
  type WeaponState,
} from './playerConfig';
import type { TargetRegistry } from './targets';

export interface CombatInput {
  fireHeld: boolean;
  firePressed: boolean;
  aimHeld: boolean;
  reloadPressed: boolean;
  /** 1..4 oder 0 = keine Waffenrad-Taste. */
  weaponSlot: number;
  nextWeaponPressed: boolean;
  /** Mausrad: negativ = vorige Waffe, positiv = nächste Waffe. */
  wheel: number;
}

export interface CombatFrameContext {
  eye: THREE.Vector3;
  forward: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  muzzle: THREE.Vector3;
  /** 0..1 – wie stark sich der Spieler bewegt (Streuung). */
  moveFactor: number;
  /** Optionale sanfte Zielhilfe: Zielpunkt + Stärke 0..1 (ändert Schaden/Streuung nicht). */
  aimAssist?: { point: THREE.Vector3; strength: number } | null;
  /** Deckungsmodus: frei, gezielt ueber die Deckung oder blind (mehr Streuung). */
  coverMode?: CoverFireMode;
}

export interface CombatCallbacks {
  onRecoil: (pitchRad: number, yawRad: number) => void;
  onWeaponKick: (amount: number) => void;
  onHitMarker: (killed: boolean) => void;
}

export interface CombatHudState {
  weaponId: WeaponId;
  name: string;
  magazine: number;
  reserve: number;
  magazineSize: number;
  reloading: boolean;
  reloadProgress: number;
  aiming: boolean;
  spreadBloom: number;
}

const SOURCE_ID = 'player';
const MAX_BLOOM = 4.5;

/**
 * Kampfsystem zu Fuss: Waffenwahl, Munition, Nachladen, Streuung, Rückstoß,
 * Hitscan (Raycast gegen Welt-Boxen + TargetRegistry) und Projektile mit Zwischenstrahl.
 * Alle Treffer laufen über die gemeinsame TargetRegistry (onDamage-Event).
 */
export class CombatSystem {
  readonly targets: TargetRegistry;
  readonly projectiles: ProjectilePool;
  readonly recoilOut = { pitchDeg: 0, yawDeg: 0 };

  private readonly bus: EventBus<WebGtaEvents> | null;
  private readonly vfx: VfxSystem;
  private readonly audio: AudioEngine | null;
  private readonly boxes: readonly WorldBox[];
  private readonly callbacks: CombatCallbacks;
  private readonly states: Record<WeaponId, WeaponState>;
  private readonly shotDir = new THREE.Vector3();
  private readonly aimForward = new THREE.Vector3();
  private readonly hitPoint = new THREE.Vector3();
  private readonly endPoint = new THREE.Vector3();

  private current: WeaponId = 'pistol';
  /** Freigeschaltete Waffen; null = alle (Standard für Tests/Showcase). */
  private owned: Set<WeaponId> | null = null;
  private cooldown = 0;
  private reloadTimer = 0;
  private reloadTotal = 0;
  private bloom = 0;
  private aiming = false;
  private moonShotCounter = 0;
  private readonly projectileCallbacks: ProjectileCallbacks = {
    onTargetHit: (_targetId, killed) => {
      this.callbacks.onHitMarker(killed);
      this.audio?.playImpact(0.8, false);
    },
    onImpact: (_x, _y, _z, hitTarget) => {
      if (!hitTarget) this.audio?.playImpact(0.5, false);
    },
  };

  constructor(options: {
    bus: EventBus<WebGtaEvents> | null;
    targets: TargetRegistry;
    vfx: VfxSystem;
    audio: AudioEngine | null;
    boxes: readonly WorldBox[];
    callbacks: CombatCallbacks;
  }) {
    this.bus = options.bus;
    this.targets = options.targets;
    this.vfx = options.vfx;
    this.audio = options.audio;
    this.boxes = options.boxes;
    this.callbacks = options.callbacks;
    this.projectiles = new ProjectilePool();
    this.states = createInitialWeaponStates();
  }

  get weaponId(): WeaponId {
    return this.current;
  }

  get isReloading(): boolean {
    return this.reloadTimer > 0;
  }

  getHudState(): CombatHudState {
    const def = WEAPONS[this.current];
    const state = this.states[this.current];
    return {
      weaponId: this.current,
      name: def.name,
      magazine: state.magazine,
      reserve: state.reserve,
      magazineSize: def.magazineSize,
      reloading: this.reloadTimer > 0,
      reloadProgress: this.reloadTotal > 0 ? 1 - this.reloadTimer / this.reloadTotal : 0,
      aiming: this.aiming,
      spreadBloom: this.bloom,
    };
  }

  getAmmo(weaponId: WeaponId): WeaponState {
    return this.states[weaponId];
  }

  /** Setzt die freigeschalteten Waffen (aus dem Spielstand / nach einem Ladenkauf). */
  setOwned(ids: readonly WeaponId[]): void {
    this.owned = new Set(ids);
    if (!this.owned.has(this.current)) {
      this.current = 'fists';
      this.reloadTimer = 0;
      this.reloadTotal = 0;
      this.bloom = 0;
      this.emitWeaponChange();
    }
  }

  isOwned(weaponId: WeaponId): boolean {
    return this.owned === null || this.owned.has(weaponId);
  }

  equip(weaponId: WeaponId): void {
    if (weaponId === this.current) return;
    if (!this.isOwned(weaponId)) return;
    this.current = weaponId;
    this.reloadTimer = 0;
    this.reloadTotal = 0;
    this.cooldown = Math.max(this.cooldown, 0.12);
    this.bloom = 0;
    this.emitWeaponChange();
  }

  /** Fügt allen Schusswaffen Reserve-Munition hinzu (Pickup). */
  addAllAmmo(): boolean {
    let added = false;
    for (const id of WEAPON_ORDER) {
      if (!isGun(id)) continue;
      const state = this.states[id];
      const def = WEAPONS[id];
      const before = state.reserve;
      state.reserve = Math.min(def.maxReserve, state.reserve + AMMO_PICKUP_AMOUNTS[id]);
      if (state.reserve > before) added = true;
    }
    if (added) this.emitWeaponChange();
    return added;
  }

  /** Munitionsstand direkt setzen (für Tests/Save). */
  setAmmo(weaponId: WeaponId, magazine: number, reserve: number): void {
    const def = WEAPONS[weaponId];
    const state = this.states[weaponId];
    state.magazine = Math.max(0, Math.min(def.magazineSize, magazine));
    state.reserve = Math.max(0, Math.min(def.maxReserve, reserve));
    this.emitWeaponChange();
  }

  private emitWeaponChange(): void {
    const def = WEAPONS[this.current];
    const state = this.states[this.current];
    this.bus?.emit('onWeaponChange', {
      weaponId: this.current,
      ammoInMagazine: def.kind === 'melee' ? Infinity : state.magazine,
      reserveAmmo: state.reserve,
    });
  }

  private startReload(): void {
    const def = WEAPONS[this.current];
    if (!isGun(this.current)) return;
    if (this.reloadTimer > 0) return;
    const state = this.states[this.current];
    if (state.magazine >= def.magazineSize || state.reserve <= 0) return;
    this.reloadTotal = def.reloadTime;
    this.reloadTimer = def.reloadTime;
  }

  private finishReload(): void {
    const def = WEAPONS[this.current];
    if (!isGun(this.current)) return;
    const state = this.states[this.current];
    const need = def.magazineSize - state.magazine;
    const take = Math.min(need, state.reserve);
    state.magazine += take;
    state.reserve -= take;
    this.reloadTimer = 0;
    this.reloadTotal = 0;
    this.emitWeaponChange();
  }

  update(dt: number, input: CombatInput, ctx: CombatFrameContext): void {
    const step = Math.min(Math.max(dt, 0), 0.05);

    // Waffenwahl
    if (input.weaponSlot >= 1 && input.weaponSlot <= 4) {
      const slotWeapon = WEAPON_ORDER[input.weaponSlot - 1];
      if (slotWeapon && this.isOwned(slotWeapon)) this.equip(slotWeapon);
    } else if (input.nextWeaponPressed || input.wheel !== 0) {
      const index = WEAPON_ORDER.indexOf(this.current);
      const dir = input.wheel !== 0 ? Math.sign(input.wheel) : 1;
      const count = WEAPON_ORDER.length;
      for (let step = 1; step <= count; step += 1) {
        const next = WEAPON_ORDER[(((index + dir * step) % count) + count) % count];
        if (next && this.isOwned(next)) {
          this.equip(next);
          break;
        }
      }
    }

    // Definition erst nach dem Waffenwechsel lesen (sonst gilt noch die alte Waffe).
    const def = WEAPONS[this.current];
    this.aiming = input.aimHeld && isGun(this.current);

    // Nachladen
    if (input.reloadPressed) this.startReload();
    if (this.reloadTimer > 0) {
      this.reloadTimer -= step;
      if (this.reloadTimer <= 0) this.finishReload();
    }

    this.cooldown = Math.max(0, this.cooldown - step);
    // Streuung (Bloom) läuft wieder ab.
    const bloomDecay = WEAPONS[this.current].spreadRecoveryPerSec * step;
    this.bloom = Math.max(0, this.bloom - bloomDecay);

    // Projektile bewegen und prüfen (auch ohne Schuss in diesem Frame).
    this.projectiles.update(step, this.boxes, this.targets, this.vfx, this.projectileCallbacks);

    if (this.cooldown > 0 || this.reloadTimer > 0) return;

    const wantsFire = def.automatic ? input.fireHeld : input.firePressed;
    if (!wantsFire) return;

    const state = this.states[this.current];
    if (isGun(this.current) && state.magazine <= 0) {
      if (state.reserve > 0) {
        this.startReload();
      } else if (input.firePressed) {
        this.audio?.playUiClick(180);
      }
      return;
    }

    this.fire(ctx);
  }

  private fire(ctx: CombatFrameContext): void {
    const def = WEAPONS[this.current];
    const state = this.states[this.current];
    this.cooldown = def.fireInterval;

    if (isGun(this.current)) {
      state.magazine -= 1;
    }
    this.aiming = this.aiming && isGun(this.current);

    // Sanfte Zielhilfe zieht die Basisrichtung leicht zum Ziel (vor der Streuung).
    if (ctx.aimAssist && ctx.aimAssist.strength > 0) {
      applyAimAssistDirection(ctx.forward, ctx.eye, ctx.aimAssist.point, ctx.aimAssist.strength, this.aimForward);
    } else {
      this.aimForward.copy(ctx.forward);
    }

    // Zielrichtung mit Streuung (aus der Deckung: blind schlechter als gezielt, beide schlechter als frei).
    const spreadRad = computeSpreadAngle(
      def,
      this.aiming,
      this.bloom,
      ctx.moveFactor,
      coverSpreadMultiplier(ctx.coverMode ?? 'none'),
    );
    this.bloom = Math.min(MAX_BLOOM, this.bloom + def.spreadBloom);

    let anyHit = false;
    if (def.kind === 'melee') {
      anyHit = this.fireMelee(def.damage, def.range, ctx);
    } else if (def.kind === 'projectile') {
      anyHit = this.fireProjectile(def, spreadRad, def.damage, ctx);
    } else {
      for (let p = 0; p < def.pellets; p += 1) {
        const hit = this.fireHitscan(spreadRad, def.damage, def.range, ctx, p === 0);
        if (hit) anyHit = true;
      }
    }

    // Mündungsfeuer, Rauch, Sound (nur bei Schusswaffen)
    if (def.kind !== 'melee') {
      this.computeShotDirection(ctx, spreadRad, this.shotDir);
      this.vfx.spawnMuzzleFlash(ctx.muzzle, this.shotDir, { size: def.muzzleSize });
      if (def.id === 'shotgun' || def.id === 'smg') {
        this.vfx.spawnSmoke(ctx.muzzle, { count: 1, size: 0.35, life: 0.5, rise: 0.5, brightness: 0.35, speed: 0.4 });
      } else {
        this.vfx.spawnSmoke(ctx.muzzle, { count: 1, size: 0.22, life: 0.35, rise: 0.35, brightness: 0.3, speed: 0.3 });
      }
      if (typeof this.vfx.spawnShell === 'function') {
        this.vfx.spawnShell(ctx.muzzle, this.shotDir, ctx.right);
      }
      if (def.sound) this.audio?.playGunshot(def.sound);
    } else {
      this.audio?.playImpact(0.55, false);
    }

    // Rückstoß
    this.callbacks.onRecoil(def.recoilPitch * DEG_TO_RAD, (Math.random() * 2 - 1) * def.recoilYaw * DEG_TO_RAD);
    this.callbacks.onWeaponKick(def.kind === 'melee' ? 0.4 : def.id === 'shotgun' ? 1.3 : 0.8);

    this.bus?.emit('onWeaponFire', {
      weaponId: def.id,
      ammoInMagazine: def.kind === 'melee' ? Infinity : state.magazine,
      origin: { x: ctx.muzzle.x, y: ctx.muzzle.y, z: ctx.muzzle.z },
      direction: { x: this.shotDir.x, y: this.shotDir.y, z: this.shotDir.z },
      hit: anyHit,
    });
    if (this.current === def.id) this.emitWeaponChange();
  }

  /** Berechnet eine gestreute Richtung in das Ausgabeziel (allokationsfrei). */
  private computeShotDirection(ctx: CombatFrameContext, spreadRad: number, out: THREE.Vector3): THREE.Vector3 {
    if (spreadRad <= 0.0001) {
      return out.copy(this.aimForward);
    }
    // Gleichmäßig verteilter Punkt in der Kreisscheibe.
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * Math.tan(spreadRad);
    const ox = Math.cos(angle) * radius;
    const oy = Math.sin(angle) * radius;
    out
      .copy(this.aimForward)
      .addScaledVector(ctx.right, ox)
      .addScaledVector(ctx.up, oy)
      .normalize();
    return out;
  }

  private fireMelee(damage: number, range: number, ctx: CombatFrameContext): boolean {
    this.computeShotDirection(ctx, 0, this.shotDir);
    const wallT = rayBoxes(
      ctx.eye.x,
      ctx.eye.y,
      ctx.eye.z,
      this.shotDir.x,
      this.shotDir.y,
      this.shotDir.z,
      this.boxes,
      range,
    );
    const maxT = Number.isFinite(wallT) ? wallT : range;
    const hit = this.targets.raycast(
      ctx.eye.x,
      ctx.eye.y,
      ctx.eye.z,
      this.shotDir.x,
      this.shotDir.y,
      this.shotDir.z,
      maxT,
    );
    if (!hit) return false;
    this.hitPoint.set(
      ctx.eye.x + this.shotDir.x * hit.t,
      ctx.eye.y + this.shotDir.y * hit.t,
      ctx.eye.z + this.shotDir.z * hit.t,
    );
    const dmg = damage * (hit.headshot ? 1.8 : 1);
    const info = this.targets.applyDamage(
      hit.target.id,
      dmg,
      SOURCE_ID,
      { x: this.hitPoint.x, y: this.hitPoint.y, z: this.hitPoint.z },
      { x: this.shotDir.x, y: this.shotDir.y, z: this.shotDir.z },
    );
    if (info) {
      this.vfx.spawnSpark(this.hitPoint, {
        count: 4,
        speed: 3.5,
        direction: { x: -this.shotDir.x, y: -this.shotDir.y, z: -this.shotDir.z },
        spread: 0.6,
      });
      this.callbacks.onHitMarker(info.killed);
      return true;
    }
    return false;
  }

  private fireHitscan(
    spreadRad: number,
    damage: number,
    range: number,
    ctx: CombatFrameContext,
    spawnEffects: boolean,
  ): boolean {
    this.computeShotDirection(ctx, spreadRad, this.shotDir);
    const ox = ctx.eye.x;
    const oy = ctx.eye.y;
    const oz = ctx.eye.z;
    let wallT = rayBoxes(ox, oy, oz, this.shotDir.x, this.shotDir.y, this.shotDir.z, this.boxes, range);
    if (!Number.isFinite(wallT)) wallT = Infinity;
    const maxT = Math.min(range, wallT);
    const hit = this.targets.raycast(ox, oy, oz, this.shotDir.x, this.shotDir.y, this.shotDir.z, maxT);

    let endT: number;
    let hitTarget = false;
    if (hit) {
      endT = hit.t;
      hitTarget = true;
      this.hitPoint.set(ox + this.shotDir.x * endT, oy + this.shotDir.y * endT, oz + this.shotDir.z * endT);
      const dmg = damage * (hit.headshot ? 1.8 : 1);
      const info = this.targets.applyDamage(
        hit.target.id,
        dmg,
        SOURCE_ID,
        { x: this.hitPoint.x, y: this.hitPoint.y, z: this.hitPoint.z },
        { x: this.shotDir.x, y: this.shotDir.y, z: this.shotDir.z },
      );
      if (info) {
        this.vfx.spawnSpark(this.hitPoint, {
          count: spawnEffects ? 7 : 3,
          speed: 5.5,
          direction: { x: -this.shotDir.x, y: -this.shotDir.y, z: -this.shotDir.z },
          spread: 0.7,
        });
        if (spawnEffects) this.callbacks.onHitMarker(info.killed);
      }
    } else if (Number.isFinite(wallT)) {
      endT = wallT;
      this.hitPoint.set(ox + this.shotDir.x * endT, oy + this.shotDir.y * endT, oz + this.shotDir.z * endT);
      this.vfx.spawnSpark(this.hitPoint, {
        count: spawnEffects ? 6 : 2,
        speed: 4.5,
        direction: { x: -this.shotDir.x, y: -this.shotDir.y, z: -this.shotDir.z },
        spread: 0.8,
      });
      if (spawnEffects && typeof this.vfx.spawnBulletHole === 'function') {
        this.vfx.spawnBulletHole(this.hitPoint, { x: -this.shotDir.x, y: -this.shotDir.y, z: -this.shotDir.z });
      }
    } else {
      endT = range;
      this.endPoint.set(ox + this.shotDir.x * endT, oy + this.shotDir.y * endT, oz + this.shotDir.z * endT);
      if (spawnEffects) this.vfx.spawnSmoke(this.endPoint, { count: 1, size: 0.3, life: 0.6, brightness: 0.25, speed: 0.2 });
      // Leuchtspur nur bis zu einem sinnvollen Punkt (nicht 120 m durch die Luft).
      endT = Math.min(range, 60);
    }

    const ex = ox + this.shotDir.x * endT;
    const ey = oy + this.shotDir.y * endT;
    const ez = oz + this.shotDir.z * endT;
    if (spawnEffects) {
      this.vfx.spawnTracer(
        { x: ctx.muzzle.x, y: ctx.muzzle.y, z: ctx.muzzle.z },
        { x: ex, y: ey, z: ez },
      );
    }
    return hitTarget;
  }

  private fireProjectile(
    def: (typeof WEAPONS)[WeaponId],
    spreadRad: number,
    damage: number,
    ctx: CombatFrameContext,
  ): boolean {
    this.computeShotDirection(ctx, spreadRad, this.shotDir);
    const spawned = this.projectiles.spawn({
      x: ctx.muzzle.x,
      y: ctx.muzzle.y,
      z: ctx.muzzle.z,
      dx: this.shotDir.x,
      dy: this.shotDir.y,
      dz: this.shotDir.z,
      speed: def.projectileSpeed,
      damage,
      range: def.range,
      sourceId: SOURCE_ID,
    });
    if (!spawned) return false;
    this.moonShotCounter = (this.moonShotCounter + 1) % 1000;
    return false;
  }

  clear(): void {
    this.projectiles.clear();
    this.reloadTimer = 0;
    this.reloadTotal = 0;
    this.cooldown = 0;
    this.bloom = 0;
  }
}
