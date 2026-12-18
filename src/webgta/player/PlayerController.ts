import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import { findGroundY, resolveHorizontal, type HorizontalMoveResult, type WorldBox } from './collision';
import { PLAYER_TUNING as T } from './playerConfig';

export interface PlayerInputState {
  /** -1..1 (links/rechts relativ zur Kamera). */
  moveX: number;
  /** -1..1 (rückwärts/vorwärts relativ zur Kamera). */
  moveZ: number;
  sprint: boolean;
  jumpPressed: boolean;
  crouchHeld: boolean;
  aimHeld: boolean;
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
}

function lerpAngle(current: number, target: number, amount: number): number {
  let delta = target - current;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return current + delta * amount;
}

/**
 * Spieler-Controller zu Fuss: WASD-Laufen relativ zur Kamera, Sprinten mit Ausdauer,
 * Springen, Ducken, Schwerkraft, Kollision gegen Welt-Boxen, Gesundheit/Panzerung/Geld
 * und Respawn nach dem Tod. Rein simulativ – rendert nicht.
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

  health = T.startHealth;
  armor = T.startArmor;
  stamina = T.maxStamina;
  cash = T.startCash;

  private readonly bus: EventBus<WebGtaEvents> | null;
  private readonly colliders: readonly WorldBox[];
  private readonly spawn: PlayerSpawn;
  private readonly moveOut: HorizontalMoveResult = { x: 0, z: 0, blocked: false };
  private staminaRegenDelay = 0;
  /** Kurze Sprung-Pufferzeit und Boden-Kulanz für ein direkteres Sprunggefühl. */
  private jumpBuffer = 0;
  private coyote = 0;
  private readonly groundHeightFn: ((x: number, z: number, feetY: number) => number) | null;
  private height = T.standHeight;
  private lastStatsKey = '';

  constructor(options: {
    bus: EventBus<WebGtaEvents> | null;
    colliders: readonly WorldBox[];
    spawn: PlayerSpawn;
    /** Optionale Bodenhöhe der Welt (Straßen, Gehwege, Strand, Stege, Rampen). */
    groundHeight?: (x: number, z: number, feetY: number) => number;
  }) {
    this.bus = options.bus;
    this.colliders = options.colliders;
    this.spawn = options.spawn;
    this.groundHeightFn = options.groundHeight ?? null;
    this.position.set(options.spawn.x, options.spawn.y, options.spawn.z);
    this.facingYaw = options.spawn.yaw;
    this.emitStatsIfChanged(true);
  }

  get eyeHeight(): number {
    return this.crouching ? T.eyeHeightCrouch : T.eyeHeightStand;
  }

  get radius(): number {
    return T.radius;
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
  }

  update(dt: number, input: PlayerInputState, cameraYaw: number): void {
    const step = Math.min(Math.max(dt, 0), 0.05);

    if (this.dead) {
      this.deadTimer -= step;
      this.velocity.x = 0;
      this.velocity.z = 0;
      if (this.deadTimer <= 0) this.respawn('hospital');
      this.emitStatsIfChanged(false);
      return;
    }

    const wantsCrouch = input.crouchHeld && this.grounded;
    this.crouching = wantsCrouch;
    this.height = this.crouching ? T.crouchHeight : T.standHeight;
    this.aiming = input.aimHeld;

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

    // Sprinten nur mit Ausdauer, auf dem Boden, nicht geduckt und nicht beim Zielen.
    const canSprint =
      input.sprint &&
      hasInput &&
      !this.crouching &&
      !this.aiming &&
      this.grounded &&
      this.stamina > T.minStaminaToSprint;
    this.sprinting = canSprint;

    let speed = T.walkSpeed;
    if (this.crouching) speed = T.crouchSpeed;
    else if (this.aiming) speed = T.aimSpeed;
    else if (this.sprinting) speed = T.sprintSpeed;
    // Rückwärts etwas langsamer (fühlt sich besser an).
    if (input.moveZ < -0.1) speed *= 0.8;

    const targetVx = hasInput ? moveX * speed : 0;
    const targetVz = hasInput ? moveZ * speed : 0;
    const response = this.grounded ? (hasInput ? 16 : 18) : 2.4;
    const blend = 1 - Math.exp(-response * step);
    this.velocity.x += (targetVx - this.velocity.x) * blend;
    this.velocity.z += (targetVz - this.velocity.z) * blend;

    // Ausdauer
    if (this.sprinting) {
      this.stamina = Math.max(0, this.stamina - T.sprintDrain * step);
      this.staminaRegenDelay = T.staminaRegenDelay;
    } else if (this.staminaRegenDelay > 0) {
      this.staminaRegenDelay -= step;
    } else {
      this.stamina = Math.min(T.maxStamina, this.stamina + T.staminaRegen * step);
    }

    // Springen mit kurzem Puffer (Taste kurz vor der Landung) und Coyote-Zeit.
    if (input.jumpPressed) this.jumpBuffer = 0.12;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - step);
    if (this.grounded) this.coyote = 0.1;
    else this.coyote = Math.max(0, this.coyote - step);
    if (this.jumpBuffer > 0 && this.coyote > 0 && !this.crouching) {
      this.velocity.y = T.jumpSpeed;
      this.grounded = false;
      this.jumpBuffer = 0;
      this.coyote = 0;
    }

    // Horizontale Bewegung + Kollision
    let nextX = this.position.x + this.velocity.x * step;
    let nextZ = this.position.z + this.velocity.z * step;
    const limit = T.worldLimit;
    nextX = Math.max(-limit, Math.min(limit, nextX));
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

    // Vertikal: Schwerkraft, Bodenkontakt.
    const prevFeetY = this.position.y;
    this.velocity.y -= T.gravity * step;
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
      this.position.y = groundY;
      this.velocity.y = 0;
      this.grounded = true;
    } else if (this.position.y > groundY + 0.02) {
      this.grounded = false;
    }
    // Auf Stufen hochziehen (z. B. Gehwegkante), solange man am Boden ist.
    if (this.grounded && groundY > this.position.y) {
      this.position.y = groundY;
    }

    // Blickrichtung: beim Zielen/Schiessen zur Kamera, sonst in Laufrichtung.
    if (this.aiming && hasInput === false) {
      this.facingYaw = lerpAngle(this.facingYaw, cameraYaw, 1 - Math.exp(-18 * step));
    } else if (hasInput) {
      const targetYaw = Math.atan2(moveX, moveZ);
      this.facingYaw = lerpAngle(this.facingYaw, targetYaw, 1 - Math.exp(-14 * step));
    }

    this.emitStatsIfChanged(false);
  }

  /** Zwingt den Spieler, in Kamerarichtung zu schauen (beim Zielen/Schiessen). */
  faceCamera(cameraYaw: number, dt: number): void {
    this.facingYaw = lerpAngle(this.facingYaw, cameraYaw, 1 - Math.exp(-20 * Math.min(Math.max(dt, 0), 0.05)));
  }

  /** Schaden am Spieler: Panzerung fängt zuerst ab, dann Gesundheit. */
  applyDamage(amount: number, sourceId: string, hitPosition?: { x: number; y: number; z: number }): void {
    if (this.dead || !Number.isFinite(amount) || amount <= 0) return;
    let remaining = amount;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, remaining);
      this.armor -= absorbed;
      remaining -= absorbed;
    }
    const healthBefore = this.health;
    this.health = Math.max(0, this.health - remaining);
    const dealt = healthBefore - this.health;

    const pos = hitPosition ?? { x: this.position.x, y: this.position.y + 1.2, z: this.position.z };
    this.bus?.emit('onDamage', {
      targetId: 'player',
      targetKind: 'player',
      amount: dealt,
      health: this.health,
      sourceId,
      position: pos,
    });

    if (this.health <= 0) {
      this.dead = true;
      this.deadTimer = T.respawnDelay;
      this.sprinting = false;
      this.aiming = false;
      this.moving = false;
      this.velocity.set(0, 0, 0);
    }
    this.emitStatsIfChanged(true);
  }

  addCash(amount: number): void {
    if (!Number.isFinite(amount)) return;
    this.cash = Math.max(0, Math.round(this.cash + amount));
    this.emitStatsIfChanged(true);
  }

  /** Übernimmt gespeicherte Spielerwerte (Weiter/Neuladen) und hebt den Tod auf. */
  restoreStats(stats: { health: number; armor: number; stamina: number; cash: number }): void {
    const clamp = (value: number, min: number, max: number): number =>
      Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
    this.dead = false;
    this.deadTimer = 0;
    this.velocity.set(0, 0, 0);
    // Mindestens 1 HP: ein als 0 gespeicherter Tod darf nicht als lebender Spieler erscheinen.
    this.health = clamp(stats.health, 1, T.maxHealth);
    this.armor = clamp(stats.armor, 0, T.maxArmor);
    this.stamina = clamp(stats.stamina, 0, T.maxStamina);
    this.cash = Math.max(0, Math.round(Number.isFinite(stats.cash) ? stats.cash : 0));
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
    this.position.set(this.spawn.x, this.spawn.y, this.spawn.z);
    this.velocity.set(0, 0, 0);
    this.facingYaw = this.spawn.yaw;
    this.grounded = true;
    this.crouching = false;
    this.sprinting = false;
    this.aiming = false;
    this.moving = false;
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.bus?.emit('onPlayerRespawn', {
      position: { x: this.spawn.x, y: this.spawn.y, z: this.spawn.z },
      reason,
    });
    this.emitStatsIfChanged(true);
  }

  getStats(): PlayerStats {
    return { health: this.health, armor: this.armor, stamina: this.stamina, cash: this.cash };
  }

  private emitStatsIfChanged(force: boolean): void {
    const key = `${Math.round(this.health * 10)}|${Math.round(this.armor * 10)}|${Math.round(this.stamina)}|${this.cash}`;
    if (!force && key === this.lastStatsKey) return;
    this.lastStatsKey = key;
    this.bus?.emit('onPlayerStatsChange', {
      health: this.health,
      armor: this.armor,
      stamina: this.stamina,
      cash: this.cash,
    });
  }
}
