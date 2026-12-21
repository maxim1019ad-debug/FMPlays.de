import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WeaponId, WebGtaEvents } from '../core/events';
import type { VfxSystem } from '../vfx/VfxSystem';
import { applyAimAssistDirection } from './aimAssist';
import { rayBoxes, resolveWallPass, type WorldBox } from './collision';
import { coverSpreadMultiplier, type CoverFireMode } from './cover';
import {
  DRIVE_BY_DAMAGE_MULTIPLIER,
  canDriveByWeapon,
  driveByAimDirection,
  driveBySpreadAngle,
  nextDriveByWeapon,
} from './driveBy';
import {
  emptyLoadout,
  effectiveAimZoom,
  effectiveMagazineSize,
  effectiveMaxReserve,
  effectivePenetration,
  effectivePickupAmount,
  effectiveRange,
  effectiveRecoil,
  effectiveReloadTime,
  effectiveSpreadMultiplier,
  hasSilencer,
  hasUpgrade,
  type Loadout,
} from './equipment';
import { ProjectilePool, type ProjectileCallbacks } from './ProjectilePool';
import {
  AMMO_PICKUP_AMOUNTS,
  BODY_DAMAGE_MULTIPLIER,
  DEG_TO_RAD,
  HEADSHOT_DAMAGE_MULTIPLIER,
  PLAYER_TUNING,
  THIN_WALL_MAX_THICKNESS,
  WEAPONS,
  WEAPON_ORDER,
  canStealthTakedown,
  computeSpreadAngle,
  createInitialWeaponStates,
  isGun,
  isThrowable,
  meleeComboDamage,
  usesAmmo,
  type WeaponDefinition,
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

export interface DriveByFrameContext {
  /** Auge/Bezugspunkt des Fahrers (Fahrzeugmitte auf Fensterhöhe). */
  eye: THREE.Vector3;
  /** Fahrtrichtung des Fahrzeugs. */
  forward: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  /** Mündung an der Fahrzeugseite. */
  muzzle: THREE.Vector3;
  /** Eigengeschwindigkeit in m/s (Streuung). */
  speed: number;
  /** Fahrzeug erlaubt Drive-by (Auto/LKW/Bus, nicht Boot/Flugzeug/Motorrad)? */
  vehicleAllowed: boolean;
  /** Auto-Ziel (Körpermitte) oder null = in Fahrtrichtung schießen. */
  aimPoint: THREE.Vector3 | null;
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
  /** Blickrichtung des Spielers in Radiant (Standard aus forward). */
  yaw?: number;
}

export interface CombatCallbacks {
  onRecoil: (pitchRad: number, yawRad: number) => void;
  onWeaponKick: (amount: number) => void;
  onHitMarker: (killed: boolean) => void;
  /** Wurfwaffe werfen (Richtung normalisiert). true = geworfen. */
  onThrow?: (weaponId: WeaponId, origin: THREE.Vector3, direction: THREE.Vector3) => boolean;
  /** Lautloser Stealth-Takedown von hinten gelungen. */
  onStealthTakedown?: (targetId: string) => void;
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
  /** Munitionstyp (Anzeige, z. B. 9mm, 12g, Wurf). */
  ammoType: string;
  kind: WeaponDefinition['kind'];
  /** Visier angebaut und gerade am Zielen (deutliches Zielbild). */
  scoped: boolean;
}

const SOURCE_ID = 'player';
const MAX_BLOOM = 4.5;

/**
 * Kampfsystem zu Fuss: Waffenwahl, Munition, Nachladen, Streuung, Rückstoß,
 * Hitscan (Raycast gegen Welt-Boxen + TargetRegistry), Projektile mit Zwischenstrahl,
 * Wurfwaffen, Nahkampf-Kombos und Stealth-Takedown.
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

  private loadout: Loadout = emptyLoadout();
  /** Zwei Waffenplätze aus der Waffenkammer (Taste 1/2); null = alte Schnellplätze. */
  private weaponSlots: [WeaponId | null, WeaponId | null] = [null, null];
  private current: WeaponId = 'pistol';
  /** Freigeschaltete Waffen; null = alle (Standard für Tests/Showcase). */
  private owned: Set<WeaponId> | null = null;
  private cooldown = 0;
  private reloadTimer = 0;
  private reloadTotal = 0;
  private bloom = 0;
  /** Zeit seit dem letzten Schuss: erst danach läuft die Streuung wieder ab. */
  private sinceShot = 0;
  private aiming = false;
  private moonShotCounter = 0;
  /** Nahkampf-Kombo: Index des nächsten Schlags (0,1,2) + Restzeit. */
  private comboIndex = 0;
  private comboTimer = 0;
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

  get comboCount(): number {
    return this.comboIndex;
  }

  /** Setzt Ausrüstung + Waffen-Upgrades (Ladenkauf / Spielstand). */
  setLoadout(loadout: Loadout): void {
    this.loadout = {
      equipment: [...loadout.equipment],
      upgrades: { ...loadout.upgrades },
    };
  }

  getLoadout(): Loadout {
    return this.loadout;
  }

  /** Setzt die zwei Waffenplätze aus der Waffenkammer (Taste 1/2). */
  setWeaponSlots(slots: readonly (WeaponId | null)[]): void {
    this.weaponSlots = [slots[0] ?? null, slots[1] ?? null];
  }

  getWeaponSlots(): [WeaponId | null, WeaponId | null] {
    return [this.weaponSlots[0], this.weaponSlots[1]];
  }

  /** Wirkung der Anbauteile für Tests/Anzeige: Reichweite, Durchschlag, Nachladezeit. */
  getEffectNumbers(weaponId: WeaponId = this.current): {
    range: number;
    penetration: number;
    reloadTime: number;
    silenced: boolean;
  } {
    const def = WEAPONS[weaponId];
    return {
      range: effectiveRange(def, this.loadout),
      penetration: effectivePenetration(def, this.loadout),
      reloadTime: effectiveReloadTime(def, this.loadout),
      silenced: hasSilencer(this.loadout, weaponId),
    };
  }

  effectiveMagazineSize(weaponId: WeaponId = this.current): number {
    return effectiveMagazineSize(WEAPONS[weaponId], this.loadout);
  }

  effectiveMaxReserve(weaponId: WeaponId = this.current): number {
    return effectiveMaxReserve(WEAPONS[weaponId], this.loadout);
  }

  /** Aktueller Ziel-Zoom (inkl. Visier-Upgrade). */
  getAimZoom(weaponId: WeaponId = this.current): number {
    const def = WEAPONS[weaponId];
    return isGun(weaponId) ? effectiveAimZoom(def, this.loadout) : 1;
  }

  getHudState(): CombatHudState {
    const def = WEAPONS[this.current];
    const state = this.states[this.current];
    const magSize = effectiveMagazineSize(def, this.loadout);
    return {
      weaponId: this.current,
      name: def.name,
      magazine: state.magazine,
      reserve: state.reserve,
      magazineSize: magSize,
      reloading: this.reloadTimer > 0,
      reloadProgress: this.reloadTotal > 0 ? 1 - this.reloadTimer / this.reloadTotal : 0,
      aiming: this.aiming,
      spreadBloom: this.bloom,
      ammoType: def.ammoType,
      kind: def.kind,
      scoped: this.aiming && isGun(this.current) && hasUpgrade(this.loadout, this.current, 'scope'),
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

  /** Liste der aktuell besessenen Waffen in Menü-Reihenfolge (für das Waffenrad). */
  ownedWeapons(): WeaponId[] {
    return WEAPON_ORDER.filter((id) => this.isOwned(id));
  }

  equip(weaponId: WeaponId): void {
    if (weaponId === this.current) return;
    if (!this.isOwned(weaponId)) return;
    this.current = weaponId;
    this.reloadTimer = 0;
    this.reloadTotal = 0;
    this.cooldown = Math.max(this.cooldown, 0.12);
    this.bloom = 0;
    this.sinceShot = 0;
    this.comboIndex = 0;
    this.comboTimer = 0;
    this.emitWeaponChange();
  }

  /** Fügt allen Schusswaffen/Wurfwaffen Reserve-Munition hinzu (Pickup). */
  addAllAmmo(): boolean {
    let added = false;
    for (const id of WEAPON_ORDER) {
      if (!usesAmmo(id)) continue;
      const state = this.states[id];
      const def = WEAPONS[id];
      const max = effectiveMaxReserve(def, this.loadout);
      const amount = effectivePickupAmount(id, AMMO_PICKUP_AMOUNTS[id], this.loadout);
      const before = state.reserve;
      state.reserve = Math.min(max, state.reserve + amount);
      if (state.reserve > before) added = true;
    }
    if (added) this.emitWeaponChange();
    return added;
  }

  /** Munitionsautomat: füllt ein Magazin der aktuellen Schusswaffe auf. */
  refillMagazine(): boolean {
    if (!isGun(this.current)) return false;
    const def = WEAPONS[this.current];
    const state = this.states[this.current];
    const max = effectiveMaxReserve(def, this.loadout);
    const amount = def.magazineSize;
    if (state.reserve >= max) return false;
    state.reserve = Math.min(max, state.reserve + amount);
    this.emitWeaponChange();
    return true;
  }

  /** Munitionsstand direkt setzen (für Tests/Save). */
  setAmmo(weaponId: WeaponId, magazine: number, reserve: number): void {
    const def = WEAPONS[weaponId];
    const state = this.states[weaponId];
    state.magazine = Math.max(0, Math.min(effectiveMagazineSize(def, this.loadout), magazine));
    state.reserve = Math.max(0, Math.min(effectiveMaxReserve(def, this.loadout), reserve));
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
    if (state.magazine >= effectiveMagazineSize(def, this.loadout) || state.reserve <= 0) return;
    const reloadTime = effectiveReloadTime(def, this.loadout);
    this.reloadTotal = reloadTime;
    this.reloadTimer = reloadTime;
    this.bus?.emit('onReload', { weaponId: this.current, reloading: true, durationSec: reloadTime });
  }

  private finishReload(): void {
    const def = WEAPONS[this.current];
    if (!isGun(this.current)) return;
    const state = this.states[this.current];
    const need = effectiveMagazineSize(def, this.loadout) - state.magazine;
    const take = Math.min(need, state.reserve);
    state.magazine += take;
    state.reserve -= take;
    this.reloadTimer = 0;
    this.reloadTotal = 0;
    this.bus?.emit('onReload', { weaponId: this.current, reloading: false, durationSec: 0 });
    this.emitWeaponChange();
  }

  /**
   * Drive-by aus dem Fahrzeug: erlaubte Waffen (Pistole/Revolver/SMG/PDW), eigene Munition,
   * Nachladen, Auto-Ziel und Streuung nach Tempo. Gibt true zurück, wenn geschossen wurde.
   */
  updateDriveBy(dt: number, input: Pick<CombatInput, 'fireHeld' | 'firePressed' | 'aimHeld' | 'reloadPressed' | 'nextWeaponPressed' | 'wheel'>, ctx: DriveByFrameContext): boolean {
    const step = Math.min(Math.max(dt, 0), 0.05);

    // Waffe wechseln: nur unter den erlaubten, besessenen Drive-by-Waffen (Q / Mausrad / Waffe-Knopf).
    if (input.nextWeaponPressed || input.wheel !== 0) {
      const next = nextDriveByWeapon(this.ownedWeapons(), this.current);
      if (next) this.equip(next);
    }

    const def = WEAPONS[this.current];
    this.aiming = input.aimHeld && def.kind !== 'melee';

    if (input.reloadPressed) this.startReload();
    if (this.reloadTimer > 0) {
      this.reloadTimer -= step;
      if (this.reloadTimer <= 0) this.finishReload();
    }
    this.cooldown = Math.max(0, this.cooldown - step);
    this.sinceShot += step;
    if (this.sinceShot > 0.18) this.bloom = Math.max(0, this.bloom - def.spreadRecoveryPerSec * step);

    if (this.cooldown > 0 || this.reloadTimer > 0) return false;
    if (!ctx.vehicleAllowed || !canDriveByWeapon(this.current)) return false;
    const wantsFire = def.automatic ? input.fireHeld : input.firePressed;
    if (!wantsFire) return false;
    const state = this.states[this.current];
    if (!isGun(this.current) || state.magazine <= 0) {
      if (state.reserve > 0) this.startReload();
      else if (input.firePressed) this.audio?.playUiClick(180);
      return false;
    }

    // Zielrichtung: Auto-Ziel oder Fahrtrichtung, danach Streuung nach Tempo und Bloom.
    const base = driveByAimDirection(ctx.eye, ctx.aimPoint, ctx.forward);
    this.aimForward.set(base.x, base.y, base.z);
    const spreadRad = driveBySpreadAngle(this.current, ctx.speed, this.aiming) + this.bloom * DEG_TO_RAD;
    this.bloom = Math.min(MAX_BLOOM, this.bloom + def.spreadBloom);
    this.sinceShot = 0;
    this.cooldown = def.fireInterval;
    state.magazine -= 1;

    const frame: CombatFrameContext = {
      eye: ctx.eye,
      forward: this.aimForward,
      right: ctx.right,
      up: ctx.up,
      muzzle: ctx.muzzle,
      moveFactor: 0,
    };
    const hit = this.fireHitscan(
      spreadRad,
      def.damage * DRIVE_BY_DAMAGE_MULTIPLIER,
      effectiveRange(def, this.loadout),
      frame,
      true,
      effectivePenetration(def, this.loadout),
    );
    this.computeShotDirection(frame, spreadRad, this.shotDir);

    const silenced = hasSilencer(this.loadout, def.id);
    if (!silenced) this.vfx.spawnMuzzleFlash(ctx.muzzle, this.shotDir, { size: def.muzzleSize });
    this.vfx.spawnSmoke(ctx.muzzle, { count: 1, size: 0.28, life: 0.4, rise: 0.4, brightness: 0.32, speed: 0.35 });
    if (!silenced && typeof this.vfx.spawnShell === 'function') {
      this.vfx.spawnShell(ctx.muzzle, this.shotDir, ctx.right);
    }
    if (def.sound && def.sound !== 'melee' && def.sound !== 'throw') {
      this.audio?.playGunshot(def.sound);
    }
    this.callbacks.onWeaponKick(0.45);
    this.bus?.emit('onWeaponFire', {
      weaponId: def.id,
      ammoInMagazine: state.magazine,
      origin: { x: ctx.muzzle.x, y: ctx.muzzle.y, z: ctx.muzzle.z },
      direction: { x: this.shotDir.x, y: this.shotDir.y, z: this.shotDir.z },
      hit,
      silenced,
    });
    if (this.current === def.id) this.emitWeaponChange();
    return true;
  }

  update(dt: number, input: CombatInput, ctx: CombatFrameContext): void {
    const step = Math.min(Math.max(dt, 0), 0.05);

    // Waffenwahl: Schnellplätze 1–4, Q/Mausrad (alle Waffen), Waffenrad über equip().
    if (input.weaponSlot >= 1 && input.weaponSlot <= 4) {
      let slotWeapon = WEAPON_ORDER[input.weaponSlot - 1];
      // Plätze 1 und 2: Waffenkammer-Auswahl hat Vorrang vor den festen Schnellplätzen.
      if (input.weaponSlot <= 2) {
        const assigned = this.weaponSlots[input.weaponSlot - 1];
        if (assigned && assigned in WEAPONS) slotWeapon = assigned;
      }
      if (slotWeapon && this.isOwned(slotWeapon)) this.equip(slotWeapon);
    } else if (input.nextWeaponPressed || input.wheel !== 0) {
      const index = WEAPON_ORDER.indexOf(this.current);
      const dir = input.wheel !== 0 ? Math.sign(input.wheel) : 1;
      const count = WEAPON_ORDER.length;
      for (let stepN = 1; stepN <= count; stepN += 1) {
        const next = WEAPON_ORDER[(((index + dir * stepN) % count) + count) % count];
        if (next && this.isOwned(next)) {
          this.equip(next);
          break;
        }
      }
    }

    // Definition erst nach dem Waffenwechsel lesen (sonst gilt noch die alte Waffe).
    const def = WEAPONS[this.current];
    this.aiming = input.aimHeld && def.kind !== 'melee';

    // Nachladen
    if (input.reloadPressed) this.startReload();
    if (this.reloadTimer > 0) {
      this.reloadTimer -= step;
      if (this.reloadTimer <= 0) this.finishReload();
    }

    this.cooldown = Math.max(0, this.cooldown - step);
    // Streuung (Bloom) läuft erst kurz nach dem letzten Schuss wieder ab – Dauerfeuer streut stärker.
    // Nahkampf-Kombo-Fenster läuft ebenso ab.
    this.sinceShot += step;
    if (this.sinceShot > 0.18) this.bloom = Math.max(0, this.bloom - def.spreadRecoveryPerSec * step);
    if (this.comboTimer > 0) {
      this.comboTimer -= step;
      if (this.comboTimer <= 0) this.comboIndex = 0;
    }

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
    if (isThrowable(this.current) && state.reserve <= 0) {
      if (input.firePressed) this.audio?.playUiClick(180);
      return;
    }

    this.fire(ctx);
  }

  private fire(ctx: CombatFrameContext): void {
    const def = WEAPONS[this.current];
    const state = this.states[this.current];
    this.cooldown = def.fireInterval;
    this.sinceShot = 0;

    if (isGun(this.current)) {
      state.magazine -= 1;
    } else if (isThrowable(this.current)) {
      state.reserve -= 1;
    }
    this.aiming = this.aiming && def.kind !== 'melee';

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
      coverSpreadMultiplier(ctx.coverMode ?? 'none') * effectiveSpreadMultiplier(def.id, this.loadout),
    );
    this.bloom = Math.min(MAX_BLOOM, this.bloom + def.spreadBloom);

    const silenced = hasSilencer(this.loadout, def.id);
    let anyHit = false;
    if (def.kind === 'throwable') {
      this.computeShotDirection(ctx, 0, this.shotDir);
      const thrown = this.callbacks.onThrow?.(def.id, ctx.eye, this.shotDir) ?? false;
      if (thrown) {
        anyHit = true;
        this.audio?.playUiClick(240);
        this.bus?.emit('onWeaponFire', {
          weaponId: def.id,
          ammoInMagazine: Infinity,
          origin: { x: ctx.muzzle.x, y: ctx.muzzle.y, z: ctx.muzzle.z },
          direction: { x: this.shotDir.x, y: this.shotDir.y, z: this.shotDir.z },
          hit: false,
          silenced: false,
        });
        if (this.current === def.id) this.emitWeaponChange();
      } else {
        // Nichts geworfen (Limit): Munition zurückgeben.
        state.reserve += 1;
      }
      return;
    }

    // Nahkampf-Kombo: dritter Schlag innerhalb des Fensters ist ein Finisher.
    let isFinisher = false;
    if (def.kind === 'melee') {
      isFinisher = this.comboIndex === 2;
      this.comboIndex = (this.comboIndex + 1) % 3;
      this.comboTimer = PLAYER_TUNING.meleeComboWindow;
    }

    if (def.kind === 'melee') {
      anyHit = this.fireMelee(def, isFinisher, ctx);
    } else if (def.kind === 'projectile') {
      anyHit = this.fireProjectile(def, spreadRad, def.damage, ctx);
    } else {
      const range = effectiveRange(def, this.loadout);
      const penetration = effectivePenetration(def, this.loadout);
      for (let p = 0; p < def.pellets; p += 1) {
        const hit = this.fireHitscan(spreadRad, def.damage, range, ctx, p === 0, penetration);
        if (hit) anyHit = true;
      }
    }

    // Mündungsfeuer, Rauch, Sound (nur bei Schusswaffen; Schalldämpfer unterdrückt den Blitz).
    if (def.kind !== 'melee') {
      this.computeShotDirection(ctx, spreadRad, this.shotDir);
      if (!silenced) this.vfx.spawnMuzzleFlash(ctx.muzzle, this.shotDir, { size: def.muzzleSize });
      if (def.id === 'shotgun' || def.id === 'smg' || def.id === 'rifle') {
        this.vfx.spawnSmoke(ctx.muzzle, { count: 1, size: 0.35, life: 0.5, rise: 0.5, brightness: 0.35, speed: 0.4 });
      } else {
        this.vfx.spawnSmoke(ctx.muzzle, { count: 1, size: 0.22, life: 0.35, rise: 0.35, brightness: 0.3, speed: 0.3 });
      }
      if (!silenced && typeof this.vfx.spawnShell === 'function') {
        this.vfx.spawnShell(ctx.muzzle, this.shotDir, ctx.right);
      }
      if (def.sound && def.sound !== 'melee' && def.sound !== 'throw') {
        this.audio?.playGunshot(def.sound);
      }
    } else {
      this.audio?.playImpact(0.55, false);
      if (def.sound === 'melee') this.audio?.playUiClick(320);
    }

    // Rückstoß (Griff-Upgrade reduziert ihn).
    const recoil = effectiveRecoil(def, this.loadout);
    this.callbacks.onRecoil(recoil.pitch * DEG_TO_RAD, (Math.random() * 2 - 1) * recoil.yaw * DEG_TO_RAD);
    this.callbacks.onWeaponKick(def.kind === 'melee' ? 0.4 : def.id === 'shotgun' || def.id === 'sniper' ? 1.3 : 0.8);

    this.bus?.emit('onWeaponFire', {
      weaponId: def.id,
      ammoInMagazine: def.kind === 'melee' ? Infinity : state.magazine,
      origin: { x: ctx.muzzle.x, y: ctx.muzzle.y, z: ctx.muzzle.z },
      direction: { x: this.shotDir.x, y: this.shotDir.y, z: this.shotDir.z },
      hit: anyHit,
      silenced,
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

  /** Kleine, nicht übertriebene Treffer-Reaktion: Staub/rote Funken am Trefferpunkt. */
  private spawnHitFeedback(point: THREE.Vector3, dir: THREE.Vector3, targetKind: string, killed: boolean): void {
    const back = { x: -dir.x, y: -dir.y, z: -dir.z };
    if (targetKind === 'vehicle' || targetKind === 'prop') {
      this.vfx.spawnSpark(point, { count: killed ? 10 : 7, speed: 5.5, direction: back, spread: 0.7 });
      return;
    }
    this.vfx.spawnSpark(point, {
      count: killed ? 7 : 4,
      speed: 3.2,
      life: 0.28,
      color: [1.7, 0.32, 0.24],
      direction: back,
      spread: 0.8,
    });
    this.vfx.spawnSmoke(point, { count: 1, size: 0.24, life: 0.35, rise: 0.25, brightness: 0.22, speed: 0.25, color: [0.45, 0.16, 0.12] });
  }

  private fireMelee(def: WeaponDefinition, isFinisher: boolean, ctx: CombatFrameContext): boolean {
    this.computeShotDirection(ctx, 0, this.shotDir);
    const wallT = rayBoxes(
      ctx.eye.x,
      ctx.eye.y,
      ctx.eye.z,
      this.shotDir.x,
      this.shotDir.y,
      this.shotDir.z,
      this.boxes,
      def.range,
    );
    const maxT = Number.isFinite(wallT) ? wallT : def.range;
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
    const attackerYaw = typeof ctx.yaw === 'number' && Number.isFinite(ctx.yaw)
      ? ctx.yaw
      : Math.atan2(this.shotDir.x, this.shotDir.z);
    const stealth = canStealthTakedown(def.id, attackerYaw, {
      facingYaw: hit.target.facingYaw,
      aware: hit.target.aware,
      alive: hit.target.alive,
    });
    let dmg: number;
    if (stealth) {
      dmg = hit.target.health;
      this.callbacks.onStealthTakedown?.(hit.target.id);
    } else {
      dmg = meleeComboDamage(def, this.comboIndex, isFinisher) * (hit.headshot ? HEADSHOT_DAMAGE_MULTIPLIER : BODY_DAMAGE_MULTIPLIER);
    }
    const info = this.targets.applyDamage(
      hit.target.id,
      dmg,
      SOURCE_ID,
      { x: this.hitPoint.x, y: this.hitPoint.y, z: this.hitPoint.z },
      { x: this.shotDir.x, y: this.shotDir.y, z: this.shotDir.z },
    );
    if (info) {
      this.spawnHitFeedback(this.hitPoint, this.shotDir, hit.target.kind, info.killed);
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
    penetration = 0,
  ): boolean {
    this.computeShotDirection(ctx, spreadRad, this.shotDir);
    const ox = ctx.eye.x;
    const oy = ctx.eye.y;
    const oz = ctx.eye.z;
    // Nur große Kaliber (penetration > 0) durchschlagen dünne Wände, mit Schadensabzug.
    const wallPass = resolveWallPass(
      ox,
      oy,
      oz,
      this.shotDir.x,
      this.shotDir.y,
      this.shotDir.z,
      this.boxes,
      range,
      penetration > 0 ? THIN_WALL_MAX_THICKNESS : 0,
    );
    const wallT = wallPass.hitWall ? wallPass.hitT : Infinity;
    const maxT = Math.min(range, wallPass.hitT);
    const hit = this.targets.raycast(ox, oy, oz, this.shotDir.x, this.shotDir.y, this.shotDir.z, maxT);

    let endT: number;
    let hitTarget = false;
    if (hit) {
      endT = hit.t;
      hitTarget = true;
      this.hitPoint.set(ox + this.shotDir.x * endT, oy + this.shotDir.y * endT, oz + this.shotDir.z * endT);
      const zoneMult = hit.headshot ? HEADSHOT_DAMAGE_MULTIPLIER : BODY_DAMAGE_MULTIPLIER;
      const wallMult = wallPass.penetrated ? penetration : 1;
      const dmg = damage * zoneMult * wallMult;
      const info = this.targets.applyDamage(
        hit.target.id,
        dmg,
        SOURCE_ID,
        { x: this.hitPoint.x, y: this.hitPoint.y, z: this.hitPoint.z },
        { x: this.shotDir.x, y: this.shotDir.y, z: this.shotDir.z },
      );
      if (info) {
        if (spawnEffects) this.spawnHitFeedback(this.hitPoint, this.shotDir, hit.target.kind, info.killed);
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
    def: WeaponDefinition,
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
      range: effectiveRange(def, this.loadout),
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
    this.sinceShot = 0;
    this.comboIndex = 0;
    this.comboTimer = 0;
  }
}
