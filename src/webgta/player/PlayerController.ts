import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import { findGroundY, isCircleFree, resolveHorizontal, type HorizontalMoveResult, type WorldBox } from './collision';
import {
  COVER_TUNING,
  coverContactAt,
  coverStandPoint,
  coverStandPointAlong,
  findCover,
  findNextCover,
  type CoverInfo,
} from './cover';
import { PLAYER_TUNING as T } from './playerConfig';
import { findVaultTarget, type VaultTarget } from './vault';
import {
  applyArmorFirst,
  canDeployParachute,
  fallDamageFor,
  regenerateHealth,
  useMedkit,
  wastedCashLoss,
} from './Survival';
import {
  WATER_TUNING,
  isHeadUnderwater,
  isWaterAt,
  stepOxygen,
  swimTargetFeetY,
} from './water';

export interface PlayerInputState {
  /** -1..1 (links/rechts relativ zur Kamera). */
  moveX: number;
  /** -1..1 (rückwärts/vorwärts relativ zur Kamera). */
  moveZ: number;
  sprint: boolean;
  jumpPressed: boolean;
  crouchHeld: boolean;
  aimHeld: boolean;
  /** Deckungstaste (PC: G, Touch: DECKUNG). */
  coverPressed?: boolean;
  /** Ausweichen (PC: Z). */
  dodgePressed?: boolean;
}

export interface PlayerSpawn {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface PlayerStats {
  health: number;
  armor: number;
  stamina: number;
  cash: number;
  oxygen: number;
  medkits: number;
}

export interface RespawnSpot {
  x: number;
  y: number;
  z: number;
  /** Optionale Blickrichtung (z. B. Wohnungstür). */
  yaw?: number;
}

function lerpAngle(current: number, target: number, amount: number): number {
  let delta = target - current;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return current + delta * amount;
}

/**
 * Spieler-Controller zu Fuss: WASD-Laufen relativ zur Kamera, Sprinten mit Ausdauer,
 * Springen, Ducken, Schwerkraft, Kollision gegen Welt-Boxen, Gesundheit/Panzerung/Geld,
 * Respawn nach dem Tod, Deckungssystem (anlehnen, schlittern, Deckungswechsel) sowie
 * Schwimmen und Tauchen mit Sauerstoff. Rein simulativ – rendert nicht.
 */
export class PlayerController {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  facingYaw: number;
  grounded = true;
  crouching = false;
  sprinting = false;
  moving = false;
  aiming = false;
  dead = false;
  deadTimer = 0;
  /** Kletter-/Vault-Bewegung läuft (Hindernis wird übersprungen). */
  vaulting = false;
  /** Tempo-Multiplikator zu Fuß (z. B. Kaffee-Bonus in der Wohnung, ab v9.3). */
  speedMultiplier = 1;

  /** Deckung aktiv? */
  inCover = false;
  cover: CoverInfo | null = null;
  /** -1..1: seitliches Anlehnen (Rig/Kamera), Zielwert geglaettet. */
  coverLean = 0;
  /** Deckungswechsel per Sprint/Dash laeuft. */
  coverDashing = false;
  /** Ausweichen: Restzeit, Abklingzeit, Richtung. */
  dodgeTimer = 0;
  dodgeCooldown = 0;
  dodgeDirX = 0;
  dodgeDirZ = 0;

  /** Im Wasser (schwimmen oder tauchen). */
  inWater = false;
  /** Kopf unter der Wasseroberflaeche. */
  underwater = false;
  /** Tauchen gehalten (unter Wasser ziehen). */
  diving = false;
  /** Sauerstoff 0..100. */
  oxygen = WATER_TUNING.oxygenMax;
  /** Medkits im Inventar (max. T.maxMedkits). */
  medkits = 0;
  /** Fallschirm ist offen. */
  parachuteDeployed = false;
  /** Gerade sanft mit Fallschirm gelandet (fuer Ragdoll im Modul). */
  parachuteLanded = false;

  health = T.startHealth;
  armor = T.startArmor;
  /** Anzeige-Kapazität der Weste (setzt PlayerModule aus der Ausrüstung). */
  armorCap = 100;
  stamina = T.maxStamina;
  cash = T.startCash;

  private readonly bus: EventBus<WebGtaEvents> | null;
  private readonly colliders: readonly WorldBox[];
  private readonly spawn: PlayerSpawn;
  private readonly moveOut: HorizontalMoveResult = { x: 0, z: 0, blocked: false };
  private staminaRegenDelay = 0;
  /** Ausdauer war leer: kein Sprint, bis sie sich wieder erholt hat. */
  exhausted = false;
  /** Kurze Sprung-Pufferzeit und Boden-Kulanz für ein direkteres Sprunggefühl. */
  private jumpBuffer = 0;
  private coyote = 0;
  private readonly groundHeightFn: ((x: number, z: number, feetY: number) => number) | null;
  private readonly isWaterFn: (x: number, z: number) => boolean;
  private readonly coverBoxesFn: (() => readonly WorldBox[]) | null;
  private readonly respawnSpotFn: ((reason: 'hospital' | 'police' | 'mission') => RespawnSpot | null) | null;
  private height = T.standHeight;
  private lastStatsKey = '';
  private timeSinceDamage = 999;
  /** Hoechster Punkt seit dem letzten Bodenkontakt (fuer Sturzs chaden). */
  private airPeakY = 0;
  private coverDashTarget: CoverInfo | null = null;
  private coverDashTargetX = 0;
  private coverDashTargetZ = 0;
  private coverDashTimer = 0;
  private drownAccumulator = 0;
  private readonly coverBoxesCache: WorldBox[] = [];
  private vaultTimer = 0;
  private vaultDuration = 0;
  private vaultTopY = 0;
  private vaultDirX = 0;
  private vaultDirZ = 1;
  private readonly vaultStart = new THREE.Vector3();
  private readonly vaultEnd = new THREE.Vector3();

  constructor(options: {
    bus: EventBus<WebGtaEvents> | null;
    colliders: readonly WorldBox[];
    spawn: PlayerSpawn;
    /** Optionale Bodenhöhe der Welt (Straßen, Gehwege, Strand, Stege, Rampen). */
    groundHeight?: (x: number, z: number, feetY: number) => number;
    /** Optionale Wasserflaeche (Standard: Bucht/Hafen suedlich der Wasserlinie). */
    isWater?: (x: number, z: number) => boolean;
    /** Optionale zusaetzliche Deckungsflaechen (z. B. Autos), zusaetzlich zu den Kollisionsboxen. */
    coverBoxes?: () => readonly WorldBox[];
    /** Optionale Respawn-Punkte (z. B. Krankenhaus oder letzte gekaufte Wohnung). */
    respawnSpot?: (reason: 'hospital' | 'police' | 'mission') => RespawnSpot | null;
  }) {
    this.bus = options.bus;
    this.colliders = options.colliders;
    this.spawn = options.spawn;
    this.groundHeightFn = options.groundHeight ?? null;
    this.isWaterFn = options.isWater ?? isWaterAt;
    this.coverBoxesFn = options.coverBoxes ?? null;
    this.respawnSpotFn = options.respawnSpot ?? null;
    this.position.set(options.spawn.x, options.spawn.y, options.spawn.z);
    this.facingYaw = options.spawn.yaw;
    this.airPeakY = options.spawn.y;
    this.emitStatsIfChanged(true);
  }

  get eyeHeight(): number {
    return this.crouching ? T.eyeHeightCrouch : T.eyeHeightStand;
  }

  get radius(): number {
    return T.radius;
  }

  get waterSurfaceY(): number {
    return WATER_TUNING.surfaceY;
  }

  get coverTopY(): number {
    return this.cover ? this.cover.maxY : 0;
  }

  /** Ausweichen laeuft gerade (halber Schaden). */
  get isDodging(): boolean {
    return this.dodgeTimer > 0;
  }

  /** Fortschritt 0..1 der laufenden Kletterbewegung (0, wenn nicht am Klettern). */
  get vaultProgress(): number {
    if (!this.vaulting || this.vaultDuration <= 0) return 0;
    return Math.min(1, Math.max(0, this.vaultTimer / this.vaultDuration));
  }

  /** Wahrnehmungsfaktor für Polizei/NPCs: Ducken senkt ihn, Sprinten erhöht ihn. */
  get stealthFactor(): number {
    if (this.crouching) return T.crouchStealthFactor;
    if (this.sprinting) return T.sprintStealthFactor;
    return 1;
  }

  getEyePosition(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.position.x, this.position.y + this.eyeHeight, this.position.z);
  }

  /** Setzt den Spieler an einen Punkt (z. B. nach Fahrzeug-Aussteigen). */
  teleport(x: number, y: number, z: number, yaw = this.facingYaw): void {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.facingYaw = yaw;
    this.grounded = true;
    this.airPeakY = y;
    this.parachuteDeployed = false;
    this.parachuteLanded = false;
    this.exitCover();
    this.resetWaterState();
    this.vaulting = false;
    this.vaultTimer = 0;
    this.crouching = false;
    this.height = T.standHeight;
  }

  /** Hebt den Spieler an (z. B. Absprungpunkt/Helikopter) – er faellt kopfuber los. */
  launchAirborne(x: number, y: number, z: number, yaw = this.facingYaw): void {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.facingYaw = yaw;
    this.grounded = false;
    this.crouching = false;
    this.parachuteDeployed = false;
    this.parachuteLanded = false;
    this.exitCover();
    this.resetWaterState();
    this.airPeakY = y;
  }

  /** Oeffnet den Fallschirm, wenn Mindesthoehe und Fallzustand passen. */
  tryDeployParachute(groundY: number): boolean {
    const heightAboveGround = this.position.y - groundY;
    if (
      !canDeployParachute({
        grounded: this.grounded,
        dead: this.dead,
        deployed: this.parachuteDeployed,
        heightAboveGround,
        vy: this.velocity.y,
        minHeight: T.parachuteMinHeight,
        maxVy: T.parachuteDeployMaxVy,
      })
    ) {
      return false;
    }
    this.parachuteDeployed = true;
    this.velocity.y = Math.max(this.velocity.y, -T.parachuteDescentSpeed);
    this.airPeakY = this.position.y;
    return true;
  }

  /** Kurzer Rueckstoss (z. B. wenn ein Auto den Spieler trifft). */
  knockback(dirX: number, dirZ: number, strength: number): void {
    if (!Number.isFinite(strength) || strength <= 0) return;
    const len = Math.hypot(dirX, dirZ);
    if (len < 0.001) return;
    this.velocity.x += (dirX / len) * strength;
    this.velocity.z += (dirZ / len) * strength;
    this.grounded = false;
    this.velocity.y = Math.max(this.velocity.y, 1.6);
  }

  /** Deckung verlassen. */
  exitCover(): void {
    this.inCover = false;
    this.cover = null;
    this.coverDashing = false;
    this.coverDashTarget = null;
    this.coverDashTimer = 0;
  }

  private resetWaterState(): void {
    this.inWater = false;
    this.underwater = false;
    this.diving = false;
    this.oxygen = WATER_TUNING.oxygenMax;
    this.drownAccumulator = 0;
  }

  private getCoverBoxes(): readonly WorldBox[] {
    if (!this.coverBoxesFn) return this.colliders;
    const extra = this.coverBoxesFn();
    if (extra.length === 0) return this.colliders;
    this.coverBoxesCache.length = 0;
    for (let i = 0; i < this.colliders.length; i += 1) this.coverBoxesCache.push(this.colliders[i]!);
    for (let i = 0; i < extra.length; i += 1) this.coverBoxesCache.push(extra[i]!);
    return this.coverBoxesCache;
  }

  /** Versucht, aus der aktuellen Blick-/Laufrichtung in Deckung zu gehen. */
  tryEnterCover(): boolean {
    if (this.dead || this.inWater || !this.grounded || this.inCover) return false;
    const boxes = this.getCoverBoxes();
    const fx = Math.sin(this.facingYaw);
    const fz = Math.cos(this.facingYaw);
    const info = findCover(boxes, this.position.x, this.position.z, this.position.y, fx, fz, T.radius);
    if (!info) return false;
    this.inCover = true;
    this.cover = info;
    this.coverDashing = false;
    this.coverDashTarget = null;
    this.coverDashTimer = 0;
    this.coverLean = 0;
    const stand = coverStandPoint(info, this.position.x, this.position.z, T.radius);
    this.position.x = stand.x;
    this.position.z = stand.z;
    this.velocity.x = 0;
    this.velocity.z = 0;
    this.facingYaw = Math.atan2(-info.normalX, -info.normalZ);
    return true;
  }

  update(dt: number, input: PlayerInputState, cameraYaw: number): void {
    const step = Math.min(Math.max(dt, 0), 0.05);
    this.timeSinceDamage += step;
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - step);
    if (this.dodgeTimer > 0) this.dodgeTimer = Math.max(0, this.dodgeTimer - step);

    if (this.dead) {
      this.deadTimer -= step;
      this.velocity.x = 0;
      this.velocity.z = 0;
      this.parachuteDeployed = false;
      this.exitCover();
      if (this.deadTimer <= 0) this.respawn('hospital');
      this.emitStatsIfChanged(false);
      return;
    }

    this.parachuteLanded = false;
    // Regeneration: langsam und nur bis zum Teil-Limit (nicht unter Wasser).
    if (!this.inWater) {
      this.health = regenerateHealth(this.health, this.timeSinceDamage, step, {
        cap: T.regenCap,
        rate: T.regenRate,
        delay: T.regenDelay,
      });
    }

    const coverPressed = input.coverPressed === true;

    // Wasserstatus zuerst pruefen (Bucht/Hafen oder eigene Wasserflaeche).
    let inWater = this.isWaterFn(this.position.x, this.position.z) && (this.inWater || this.position.y <= WATER_TUNING.surfaceY + 0.35);
    if (!inWater) {
      if (this.inWater) {
        this.inWater = false;
        this.underwater = false;
        this.diving = false;
      }
    } else if (this.inCover) {
      this.exitCover();
    }

    // Klettern: während der Bewegung keine normale Steuerung/Kollision.
    if (this.vaulting) {
      this.updateVault(step);
      this.emitStatsIfChanged(false);
      return;
    }

    // Bewegungsrichtung relativ zur Kamerablickrichtung.
    const fx = Math.sin(cameraYaw);
    const fz = Math.cos(cameraYaw);
    // Rechts der Kamera (bei Blick nach +Z ist rechts = -X).
    const rx = -fz;
    const rz = fx;
    let moveX = fx * input.moveZ + rx * input.moveX;
    let moveZ = fz * input.moveZ + rz * input.moveX;
    const inputLen = Math.hypot(moveX, moveZ);
    if (inputLen > 1) {
      moveX /= inputLen;
      moveZ /= inputLen;
    }
    const hasInput = inputLen > 0.05;
    this.moving = hasInput;

    // ------------------------------------------------------------ Deckung
    if (!inWater) {
      if (coverPressed) {
        if (this.inCover) this.exitCover();
        else if (this.grounded && !this.coverDashing) this.tryEnterCover();
      }
      if (this.inCover && this.cover && !this.coverDashing) {
        const c = coverContactAt(this.cover, this.position.x, this.position.z);
        const maxDist = T.radius + COVER_TUNING.maxDistance * 1.8;
        if (!c.onFace || c.distance > maxDist || c.distance < -0.3) {
          this.exitCover();
        } else {
          this.cover.distance = Math.max(0, c.distance);
          if (input.jumpPressed) {
            this.exitCover();
            this.jumpBuffer = 0.12;
          } else if (hasInput && moveX * this.cover.normalX + moveZ * this.cover.normalZ > 0.6) {
            // Deutlich von der Deckung weglaufen.
            this.exitCover();
          }
        }
      }
    } else if (this.inCover) {
      this.exitCover();
    }

    // Deckungswechsel per Sprint/Dash zur naechsten Deckung.
    if (
      !inWater &&
      this.inCover &&
      this.cover &&
      !this.coverDashing &&
      input.sprint &&
      hasInput &&
      this.stamina >= COVER_TUNING.dashStaminaCost
    ) {
      const next = findNextCover(
        this.getCoverBoxes(),
        this.position.x,
        this.position.z,
        this.position.y,
        moveX,
        moveZ,
        this.cover,
        T.radius,
        COVER_TUNING.dashRange,
      );
      if (next) {
        const stand = coverStandPointAlong(next, this.position.x, this.position.z, moveX, moveZ, T.radius);
        this.coverDashing = true;
        this.coverDashTarget = next;
        this.coverDashTargetX = stand.x;
        this.coverDashTargetZ = stand.z;
        const dist = Math.hypot(stand.x - this.position.x, stand.z - this.position.z);
        this.coverDashTimer = Math.max(0.12, dist / COVER_TUNING.dashSpeed);
        this.stamina = Math.max(0, this.stamina - COVER_TUNING.dashStaminaCost);
        this.staminaRegenDelay = T.staminaRegenDelay;
      }
    }

    // Erschöpfung endet erst, wenn genug Ausdauer zurück ist.
    if (this.exhausted && this.stamina >= T.staminaRecoverThreshold) this.exhausted = false;

    if (this.coverDashing && this.coverDashTarget) {
      const dx = this.coverDashTargetX - this.position.x;
      const dz = this.coverDashTargetZ - this.position.z;
      const dist = Math.hypot(dx, dz);
      this.coverDashTimer -= step;
      if (dist < 0.2 || this.coverDashTimer <= 0) {
        this.position.x = this.coverDashTargetX;
        this.position.z = this.coverDashTargetZ;
        this.cover = this.coverDashTarget;
        this.coverDashTarget = null;
        this.coverDashing = false;
        this.facingYaw = Math.atan2(-this.cover.normalX, -this.cover.normalZ);
        this.velocity.x = 0;
        this.velocity.z = 0;
      } else {
        const travel = Math.min(dist, COVER_TUNING.dashSpeed * step);
        this.position.x += (dx / dist) * travel;
        this.position.z += (dz / dist) * travel;
        this.velocity.x = (dx / dist) * COVER_TUNING.dashSpeed;
        this.velocity.z = (dz / dist) * COVER_TUNING.dashSpeed;
        this.facingYaw = Math.atan2(dx, dz);
      }
      this.grounded = true;
      this.crouching = this.cover?.low === true;
      this.height = this.crouching ? T.crouchHeight : T.standHeight;
      this.aiming = input.aimHeld;
      this.sprinting = true;
      this.updateCoverLean(step, cameraYaw);
      this.emitStatsIfChanged(false);
      return;
    }

    this.aiming = input.aimHeld && !inWater;
    let crouching = false;
    if (inWater) {
      crouching = false;
    } else if (this.inCover && this.cover) {
      crouching = this.cover.low || (input.crouchHeld && this.grounded);
    } else {
      // Ducken: nur am Boden beginnen; Aufstehen nur, wenn über dem Kopf Platz ist.
      const wantsCrouch = input.crouchHeld && (this.grounded || this.crouching);
      if (wantsCrouch) {
        crouching = true;
      } else if (this.crouching) {
        crouching = !isCircleFree(
          this.position.x,
          this.position.z,
          this.position.y,
          T.standHeight,
          T.radius,
          this.colliders,
          T.stepHeight,
        );
      }
    }
    this.crouching = crouching;
    this.height = this.crouching ? T.crouchHeight : T.standHeight;

    // ------------------------------------------------------------ Schwimmen: an Land klettern
    if (inWater && (hasInput || input.jumpPressed)) {
      const dirX = hasInput ? moveX : Math.sin(this.facingYaw);
      const dirZ = hasInput ? moveZ : Math.cos(this.facingYaw);
      const probeDist = input.jumpPressed ? 1.35 : 1.0;
      const probeX = this.position.x + dirX * probeDist;
      const probeZ = this.position.z + dirZ * probeDist;
      if (!this.isWaterFn(probeX, probeZ) && this.groundHeightFn) {
        const gy = this.groundHeightFn(probeX, probeZ, this.position.y);
        if (gy <= WATER_TUNING.surfaceY + WATER_TUNING.climbReach && gy >= WATER_TUNING.surfaceY - 0.6) {
          // An Land klettern (Ufer, Strand, Kai, Steg).
          this.position.set(probeX, gy, probeZ);
          this.velocity.set(0, 0, 0);
          inWater = false;
          this.inWater = false;
          this.underwater = false;
          this.diving = false;
          this.grounded = true;
          this.oxygen = Math.min(WATER_TUNING.oxygenMax, this.oxygen + 5);
        }
      }
    }

    // ------------------------------------------------------------ Geschwindigkeit
    const inCover = this.inCover && this.cover !== null && !inWater;
    let sprinting = false;
    let targetVx = 0;
    let targetVz = 0;
    let response = this.grounded ? (hasInput ? 16 : 18) : 2.4;

    if (inWater) {
      const canSwimSprint =
        input.sprint && hasInput && this.stamina > WATER_TUNING.minStaminaToSprint;
      sprinting = canSwimSprint;
      let speed = canSwimSprint ? WATER_TUNING.swimSprintSpeed : WATER_TUNING.swimSpeed;
      if (this.stamina <= 0) speed *= 0.65;
      if (input.moveZ < -0.1) speed *= 0.8;
      targetVx = hasInput ? moveX * speed : 0;
      targetVz = hasInput ? moveZ * speed : 0;
      response = 5.5;
    } else if (inCover && this.cover) {
      // Seitlich an der Deckung entlang schlittern (nur Tangente).
      const slide = moveX * this.cover.tangentX + moveZ * this.cover.tangentZ;
      const slideSpeed = COVER_TUNING.slideSpeed;
      targetVx = this.cover.tangentX * slide * slideSpeed;
      targetVz = this.cover.tangentZ * slide * slideSpeed;
      response = 15;
    } else {
      // Sprinten nur mit Ausdauer, auf dem Boden, nicht geduckt und nicht beim Zielen.
      const canSprint =
        input.sprint &&
        hasInput &&
        !this.crouching &&
        !this.aiming &&
        this.grounded &&
        !this.exhausted &&
        this.stamina > T.minStaminaToSprint;
      sprinting = canSprint;
      let speed = T.walkSpeed;
      if (this.parachuteDeployed) speed = T.parachuteSpeed;
      else if (this.crouching) speed = T.crouchSpeed;
      else if (this.aiming) speed = T.aimSpeed;
      else if (sprinting) speed = T.sprintSpeed;
      // Rückwärts etwas langsamer (fühlt sich besser an).
      if (input.moveZ < -0.1 && !this.parachuteDeployed) speed *= 0.8;
      if (Number.isFinite(this.speedMultiplier) && this.speedMultiplier > 0) speed *= this.speedMultiplier;
      targetVx = hasInput ? moveX * speed : 0;
      targetVz = hasInput ? moveZ * speed : 0;
    }
    this.sprinting = sprinting;

    // Ausweichen: kurzer Dash in Laufrichtung (ohne Eingabe nach hinten), kostet Ausdauer.
    const dodgeRequested = input.dodgePressed === true;
    if (
      dodgeRequested &&
      !inWater &&
      this.grounded &&
      !inCover &&
      this.dodgeCooldown <= 0 &&
      this.dodgeTimer <= 0 &&
      this.stamina >= T.dodgeStaminaCost
    ) {
      let dx = hasInput ? moveX : -fx;
      let dz = hasInput ? moveZ : -fz;
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;
      this.dodgeDirX = dx;
      this.dodgeDirZ = dz;
      this.dodgeTimer = T.dodgeDuration;
      this.dodgeCooldown = T.dodgeCooldown;
      this.stamina = Math.max(0, this.stamina - T.dodgeStaminaCost);
      this.staminaRegenDelay = T.staminaRegenDelay;
      this.velocity.x = dx * T.dodgeSpeed;
      this.velocity.z = dz * T.dodgeSpeed;
    }

    const blend = 1 - Math.exp(-response * step);
    if (this.dodgeTimer > 0) {
      const fade = Math.max(0.3, this.dodgeTimer / T.dodgeDuration);
      this.velocity.x = this.dodgeDirX * T.dodgeSpeed * fade;
      this.velocity.z = this.dodgeDirZ * T.dodgeSpeed * fade;
    } else {
      this.velocity.x += (targetVx - this.velocity.x) * blend;
      this.velocity.z += (targetVz - this.velocity.z) * blend;
    }

    // Ausdauer
    if (inWater) {
      if (hasInput) {
        const drain = sprinting ? WATER_TUNING.swimSprintDrain : WATER_TUNING.swimStaminaDrain;
        this.stamina = Math.max(0, this.stamina - drain * step);
        this.staminaRegenDelay = T.staminaRegenDelay;
      } else if (this.staminaRegenDelay > 0) {
        this.staminaRegenDelay -= step;
      } else {
        this.stamina = Math.min(T.maxStamina, this.stamina + T.staminaRegen * 0.5 * step);
      }
    } else if (this.sprinting) {
      this.stamina = Math.max(0, this.stamina - T.sprintDrain * step);
      if (this.stamina <= T.minStaminaToSprint) this.exhausted = true;
      this.staminaRegenDelay = T.staminaRegenDelay;
    } else if (this.staminaRegenDelay > 0) {
      this.staminaRegenDelay -= step;
    } else {
      this.stamina = Math.min(T.maxStamina, this.stamina + T.staminaRegen * step);
    }

    // Springen mit kurzem Puffer (Taste kurz vor der Landung) und Coyote-Zeit.
    if (!inWater) {
      if (input.jumpPressed) this.jumpBuffer = 0.12;
      else this.jumpBuffer = Math.max(0, this.jumpBuffer - step);
      if (this.grounded) this.coyote = 0.1;
      else this.coyote = Math.max(0, this.coyote - step);
      if (this.jumpBuffer > 0 && !this.crouching && !inCover) {
        // Zuerst prüfen, ob ein niedriges Hindernis in Laufrichtung überklettert werden kann.
        const vaultDirX = hasInput ? moveX : Math.sin(this.facingYaw);
        const vaultDirZ = hasInput ? moveZ : Math.cos(this.facingYaw);
        const target = this.findVault(vaultDirX, vaultDirZ);
        if (target) {
          this.startVault(target);
          this.emitStatsIfChanged(false);
          return;
        }
        if (this.coyote > 0 && !this.parachuteDeployed) {
          this.velocity.y = T.jumpSpeed;
          this.grounded = false;
          this.airPeakY = this.position.y;
          this.jumpBuffer = 0;
          this.coyote = 0;
        }
      } else if (this.jumpBuffer > 0) {
        this.jumpBuffer = 0;
        this.coyote = 0;
      }
    }

    // Horizontale Bewegung + Kollision
    let nextX = this.position.x + this.velocity.x * step;
    let nextZ = this.position.z + this.velocity.z * step;
    const limit = T.worldLimit;
    nextX = Math.max(T.worldLimitMinX, Math.min(T.worldLimitMaxX, nextX));
    nextZ = Math.max(-limit, Math.min(limit, nextZ));
    resolveHorizontal(nextX, this.position.y, nextZ, T.radius, this.height, T.stepHeight, this.colliders, this.moveOut);
    if (this.moveOut.blocked) {
      // Geschwindigkeit an der Wand nicht aufbauen (verhindert Kleben/Vibrieren).
      const resolvedX = this.moveOut.x;
      const resolvedZ = this.moveOut.z;
      if (Math.abs(resolvedX - nextX) > 0.0001) this.velocity.x = 0;
      if (Math.abs(resolvedZ - nextZ) > 0.0001) this.velocity.z = 0;
    }
    this.position.x = this.moveOut.x;
    this.position.z = this.moveOut.z;

    // In Deckung: an die Deckungsflaeche halten, ueber die Kante rutscht man heraus.
    if (this.inCover && this.cover && !inWater) {
      const c = coverContactAt(this.cover, this.position.x, this.position.z);
      if (!c.onFace) {
        this.exitCover();
      } else {
        const d = T.radius + COVER_TUNING.gap;
        this.position.x = c.contactX + c.normalX * d;
        this.position.z = c.contactZ + c.normalZ * d;
        const vn = this.velocity.x * c.normalX + this.velocity.z * c.normalZ;
        if (vn < 0) {
          this.velocity.x -= vn * c.normalX;
          this.velocity.z -= vn * c.normalZ;
        }
      }
    }

    // In der Luft gegen ein niedriges Hindernis gesprungen? Dann überklettern.
    if (this.moveOut.blocked && !this.grounded && this.velocity.y > -1.2 && !this.crouching) {
      const vaultDirX = hasInput ? moveX : Math.sin(this.facingYaw);
      const vaultDirZ = hasInput ? moveZ : Math.cos(this.facingYaw);
      const target = this.findVault(vaultDirX, vaultDirZ);
      if (target) {
        this.startVault(target);
        this.emitStatsIfChanged(false);
        return;
      }
    }

    if (inWater) {
      // Schwimmen/Tauchen: nicht untergehen, Hoehe weich zur Oberflaeche bzw. Tauchtiefe.
      const wantDive = input.crouchHeld && !input.jumpPressed;
      this.diving = wantDive;
      const targetY = swimTargetFeetY(wantDive, WATER_TUNING.surfaceY);
      this.position.y += (targetY - this.position.y) * (1 - Math.exp(-WATER_TUNING.verticalResponse * step));
      this.velocity.y = 0;
      this.grounded = false;
      this.inWater = true;
      this.underwater = isHeadUnderwater(this.position.y, this.eyeHeight, WATER_TUNING.surfaceY);
      const ox = stepOxygen(this.oxygen, this.underwater, step, WATER_TUNING.surfaceY);
      this.oxygen = ox.oxygen;
      if (ox.damage > 0) {
        this.drownAccumulator += ox.damage;
        const tick = WATER_TUNING.drownDamagePerSec * WATER_TUNING.drownTickInterval;
        while (this.drownAccumulator >= tick) {
          this.drownAccumulator -= tick;
          this.applyDamage(tick, 'drown');
          if (this.dead) break;
        }
      } else {
        this.drownAccumulator = 0;
      }
    } else {
      // Vertikal: Schwerkraft, Fallschirm-Sinkflug, Bodenkontakt.
      const prevFeetY = this.position.y;
      if (this.parachuteDeployed) {
        const sinkBlend = 1 - Math.exp(-4 * step);
        this.velocity.y += (-T.parachuteDescentSpeed - this.velocity.y) * sinkBlend;
      } else {
        this.velocity.y -= T.gravity * step;
      }
      this.position.y += this.velocity.y * step;
      // Für die Bodenerkennung die höhere der beiden Fußhöhen nutzen, sonst tunnelt der
      // Spieler bei großen Zeitschritten durch erhöhte Böden (Stege, Rampen, Gehwege).
      let groundY = findGroundY(
        this.position.x,
        this.position.z,
        Math.max(prevFeetY, this.position.y),
        T.radius,
        T.stepHeight,
        this.colliders,
      );
      if (this.groundHeightFn) {
        const worldY = this.groundHeightFn(this.position.x, this.position.z, this.position.y);
        if (worldY > groundY) groundY = worldY;
      }
      if (this.position.y <= groundY && this.velocity.y <= 0) {
        // Landung: Sturzschaden nur ohne Fallschirm und ab sicherer Fallhoehe.
        if (!this.grounded) {
          const fallDistance = this.airPeakY - groundY;
          if (this.parachuteDeployed) {
            this.parachuteDeployed = false;
            this.parachuteLanded = true;
            this.velocity.x *= 0.35;
            this.velocity.z *= 0.35;
          } else {
            const fallDamage = fallDamageFor(
              fallDistance,
              T.fallSafeHeight,
              T.fallDamagePerMeter,
              T.maxFallDamage,
            );
            if (fallDamage > 0) {
              this.position.y = groundY;
              this.velocity.y = 0;
              this.grounded = true;
              this.airPeakY = groundY;
              this.applyDamage(fallDamage, 'fall');
              if (this.dead) return;
            }
          }
        }
        this.position.y = groundY;
        this.velocity.y = 0;
        this.grounded = true;
        this.airPeakY = groundY;
      } else if (this.position.y > groundY + 0.02) {
        this.grounded = false;
        this.airPeakY = Math.max(this.airPeakY, this.position.y);
      }
      // Auf Stufen hochziehen (z. B. Gehwegkante), solange man am Boden ist.
      if (this.grounded && groundY > this.position.y) {
        this.position.y = groundY;
        this.airPeakY = groundY;
      }
      this.inWater = false;
      this.underwater = false;
      this.diving = false;
      if (this.oxygen < WATER_TUNING.oxygenMax) {
        this.oxygen = Math.min(WATER_TUNING.oxygenMax, this.oxygen + WATER_TUNING.oxygenRefill * step);
      }
    }

    // Blickrichtung: in Deckung zur Deckung, beim Zielen zur Kamera, sonst in Laufrichtung.
    if (inCover && this.inCover && this.cover) {
      this.facingYaw = lerpAngle(
        this.facingYaw,
        Math.atan2(-this.cover.normalX, -this.cover.normalZ),
        1 - Math.exp(-16 * step),
      );
    } else if (this.aiming && hasInput === false) {
      this.facingYaw = lerpAngle(this.facingYaw, cameraYaw, 1 - Math.exp(-18 * step));
    } else if (hasInput) {
      const targetYaw = Math.atan2(moveX, moveZ);
      this.facingYaw = lerpAngle(this.facingYaw, targetYaw, 1 - Math.exp(-14 * step));
    }

    this.updateCoverLean(step, cameraYaw);
    this.emitStatsIfChanged(false);
  }

  private updateCoverLean(step: number, cameraYaw: number): void {
    if (!this.inCover || !this.cover) {
      this.coverLean *= Math.exp(-12 * step);
      if (Math.abs(this.coverLean) < 0.001) this.coverLean = 0;
      return;
    }
    const camFx = Math.sin(cameraYaw);
    const camFz = Math.cos(cameraYaw);
    const camRx = -Math.cos(cameraYaw);
    const camRz = Math.sin(cameraYaw);
    const along = this.cover.tangentX * camFx + this.cover.tangentZ * camFz;
    const side =
      Math.abs(along) > 0.25
        ? Math.sign(along)
        : Math.sign(this.cover.tangentX * camRx + this.cover.tangentZ * camRz) || 1;
    const target = (this.cover.tangentX * side) * camRx + (this.cover.tangentZ * side) * camRz;
    const clamped = Math.max(-1, Math.min(1, target));
    this.coverLean += (clamped - this.coverLean) * (1 - Math.exp(-10 * step));
  }

  /** Zwingt den Spieler, in Kamerarichtung zu schauen (beim Zielen/Schiessen). */
  faceCamera(cameraYaw: number, dt: number): void {
    this.facingYaw = lerpAngle(this.facingYaw, cameraYaw, 1 - Math.exp(-20 * Math.min(Math.max(dt, 0), 0.05)));
  }

  /** Schaden am Spieler: Panzerung fängt zuerst ab, dann Gesundheit. */
  applyDamage(amount: number, sourceId: string, hitPosition?: { x: number; y: number; z: number }): void {
    if (this.dead || !Number.isFinite(amount) || amount <= 0) return;
    // Während des Ausweichens nur halber Schaden.
    const effective = this.dodgeTimer > 0 ? amount * 0.5 : amount;
    const result = applyArmorFirst(this.health, this.armor, effective);
    this.armor = result.armor;
    this.health = result.health;
    const dealt = result.healthLost;
    this.timeSinceDamage = 0;

    const pos = hitPosition ?? { x: this.position.x, y: this.position.y + 1.2, z: this.position.z };
    this.bus?.emit('onDamage', {
      targetId: 'player',
      targetKind: 'player',
      amount: dealt,
      health: this.health,
      sourceId,
      position: pos,
    });

    if (this.health <= 0) this.die();
    this.emitStatsIfChanged(true);
  }

  /** Tod: Wasted-Overlay, Geldverlust, Respawn-Timer, Wunsch nach Krankenhaus. */
  private die(): void {
    this.dead = true;
    this.deadTimer = T.respawnDelay;
    this.sprinting = false;
    this.aiming = false;
    this.moving = false;
    this.parachuteDeployed = false;
    this.exitCover();
    this.vaulting = false;
    this.velocity.set(0, 0, 0);
    const loss = wastedCashLoss(this.cash, T.wastedCashLoss);
    if (loss > 0) this.cash -= loss;
    const position = { x: this.position.x, y: this.position.y, z: this.position.z };
    this.bus?.emit('onWantedOutcome', { outcome: 'wasted', position, fine: loss });
  }

  /** Medkit benutzen (Taste M / Touch-Knopf). */
  useMedkit(): boolean {
    if (this.dead) return false;
    const result = useMedkit(this.health, this.medkits, T.maxHealth, T.medkitHeal);
    if (!result.used) return false;
    this.health = result.health;
    this.medkits = result.medkits;
    this.emitStatsIfChanged(true);
    return true;
  }

  /** Medkit aufsammeln (Inventar-Grenze beachten). */
  addMedkit(count = 1): boolean {
    if (!Number.isFinite(count) || count <= 0) return false;
    if (this.medkits >= T.maxMedkits) return false;
    this.medkits = Math.min(T.maxMedkits, this.medkits + Math.floor(count));
    this.emitStatsIfChanged(true);
    return true;
  }

  addCash(amount: number): void {
    if (!Number.isFinite(amount)) return;
    this.cash = Math.max(0, Math.round(this.cash + amount));
    this.emitStatsIfChanged(true);
  }

  /** Setzt die Anzeige-Kapazität der Weste und kappt mehr Schild als die Weste trägt. */
  setArmorCap(cap: number): void {
    const safe = Number.isFinite(cap) && cap > 0 ? cap : 100;
    this.armorCap = safe;
    if (this.armor > safe) this.armor = safe;
    this.emitStatsIfChanged(false);
  }

  /** Übernimmt gespeicherte Spielerwerte (Weiter/Neuladen) und hebt den Tod auf. */
  restoreStats(stats: {
    health: number;
    armor: number;
    stamina: number;
    cash: number;
    medkits?: number;
  }): void {
    const clamp = (value: number, min: number, max: number): number =>
      Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
    this.dead = false;
    this.deadTimer = 0;
    this.velocity.set(0, 0, 0);
    this.parachuteDeployed = false;
    this.parachuteLanded = false;
    this.resetWaterState();
    this.timeSinceDamage = 999;
    // Mindestens 1 HP: ein als 0 gespeicherter Tod darf nicht als lebender Spieler erscheinen.
    this.health = clamp(stats.health, 1, T.maxHealth);
    this.armor = clamp(stats.armor, 0, T.maxArmor);
    this.stamina = clamp(stats.stamina, 0, T.maxStamina);
    this.exhausted = this.stamina <= T.minStaminaToSprint;
    this.cash = Math.max(0, Math.round(Number.isFinite(stats.cash) ? stats.cash : 0));
    this.medkits = Math.round(clamp(stats.medkits ?? 0, 0, T.maxMedkits));
    this.emitStatsIfChanged(true);
  }

  heal(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.health = Math.min(T.maxHealth, this.health + amount);
    this.emitStatsIfChanged(true);
  }

  respawn(reason: 'hospital' | 'police' | 'mission'): void {
    this.dead = false;
    this.deadTimer = 0;
    this.health = T.startHealth;
    this.armor = T.startArmor;
    this.stamina = T.maxStamina;
    this.parachuteDeployed = false;
    this.parachuteLanded = false;
    this.timeSinceDamage = 999;
    // Nach „Wasted“ (hospital): letzte gekaufte Wohnung, sonst Krankenhaus/Standard-Spawn.
    this.exhausted = false;
    this.staminaRegenDelay = 0;
    let spot: RespawnSpot | null = null;
    if (this.respawnSpotFn) spot = this.respawnSpotFn(reason);
    if (spot) {
      this.position.set(spot.x, spot.y, spot.z);
    } else {
      this.position.set(this.spawn.x, this.spawn.y, this.spawn.z);
    }
    this.velocity.set(0, 0, 0);
    this.facingYaw = spot?.yaw ?? this.spawn.yaw;
    this.grounded = true;
    this.airPeakY = this.position.y;
    this.crouching = false;
    this.sprinting = false;
    this.aiming = false;
    this.moving = false;
    this.vaulting = false;
    this.vaultTimer = 0;
    this.height = T.standHeight;
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.exitCover();
    this.resetWaterState();
    this.bus?.emit('onPlayerRespawn', {
      position: { x: this.position.x, y: this.position.y, z: this.position.z },
      reason,
    });
    this.emitStatsIfChanged(true);
  }

  getStats(): PlayerStats {
    return {
      health: this.health,
      armor: this.armor,
      stamina: this.stamina,
      cash: this.cash,
      oxygen: this.oxygen,
      medkits: this.medkits,
    };
  }

  private findVault(dirX: number, dirZ: number): VaultTarget | null {
    return findVaultTarget({
      x: this.position.x,
      y: this.position.y,
      z: this.position.z,
      dirX,
      dirZ,
      radius: T.radius,
      standHeight: T.standHeight,
      stepHeight: T.stepHeight,
      boxes: this.colliders,
      tuning: T.vault,
      groundHeight: this.groundHeightFn ?? undefined,
    });
  }

  private startVault(target: VaultTarget): void {
    this.vaulting = true;
    this.vaultTimer = 0;
    this.vaultDuration = target.duration;
    this.vaultTopY = target.topY;
    this.vaultDirX = target.dirX;
    this.vaultDirZ = target.dirZ;
    this.vaultStart.copy(this.position);
    this.vaultEnd.set(target.landingX, target.landingY, target.landingZ);
    this.velocity.set(0, 0, 0);
    this.grounded = false;
    this.sprinting = false;
    this.moving = true;
    this.crouching = false;
    this.height = T.standHeight;
    this.jumpBuffer = 0;
    this.coyote = 0;
  }

  private updateVault(step: number): void {
    this.vaultTimer += step;
    const t = this.vaultDuration > 0 ? Math.min(1, this.vaultTimer / this.vaultDuration) : 1;
    const s = t * t * (3 - 2 * t);
    this.position.x = this.vaultStart.x + (this.vaultEnd.x - this.vaultStart.x) * s;
    this.position.z = this.vaultStart.z + (this.vaultEnd.z - this.vaultStart.z) * s;
    const baseY = this.vaultStart.y + (this.vaultEnd.y - this.vaultStart.y) * s;
    const lift = Math.max(0.25, this.vaultTopY - Math.min(this.vaultStart.y, this.vaultEnd.y) + 0.2);
    this.position.y = baseY + Math.sin(Math.PI * t) * lift;
    const targetYaw = Math.atan2(this.vaultDirX, this.vaultDirZ);
    this.facingYaw = lerpAngle(this.facingYaw, targetYaw, 1 - Math.exp(-18 * step));
    this.velocity.set(0, 0, 0);
    this.grounded = false;
    if (t >= 1) {
      this.position.copy(this.vaultEnd);
      this.vaulting = false;
      this.vaultTimer = 0;
      this.grounded = true;
      this.moving = false;
    }
  }

  private emitStatsIfChanged(force: boolean): void {
    const key =
      `${Math.round(this.health * 10)}|${Math.round(this.armor * 10)}|${this.armorCap}|${Math.round(this.stamina)}|` +
      `${this.cash}|${Math.round(this.oxygen)}|${this.medkits}`;
    if (!force && key === this.lastStatsKey) return;
    this.lastStatsKey = key;
    this.bus?.emit('onPlayerStatsChange', {
      health: this.health,
      armor: this.armor,
      maxArmor: this.armorCap,
      stamina: this.stamina,
      cash: this.cash,
      oxygen: this.oxygen,
      medkits: this.medkits,
    });
  }
}
