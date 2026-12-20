/**
 * Wasserphysik für Boote (ohne Three/DOM, testbar):
 * - Auftrieb: Das Boot schwimmt auf der Wellenoberfläche (Wasserstand + Wellen).
 * - Wellen: sanfte Sinuswellen heben/senken und neigen das Boot (Bug/Hinten, Backbord/Steuerbord).
 * - Neigung in Kurven: Rollen in die Kurve hinein, abhängig von Tempo und Lenkung.
 * - Gischt/Schaum & Kielwasser: Zustandswerte (foam, wake, spray) für die Darstellung.
 * - Kollision mit Ufer, Steg und Hafenmauer: Boot wird zurückgeschoben, bremst und nimmt Schaden.
 * - Jetski ist deutlich wendiger (höhere turnRate, kleinerer Wendekreis).
 */
import { WATER_LEVEL } from '../world/cityPlan';
import type { BoatSpec } from './airwaterData';

export interface BoatInput {
  /** 0..1 Gas */
  throttle: number;
  /** 0..1 Bremse / Rückwärts */
  brake: number;
  /** -1 links .. +1 rechts */
  steer: number;
  handbrake: boolean;
}

export const IDLE_BOAT_INPUT: BoatInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };

export interface BoatEnv {
  /** true, wenn an (x, z) schiffbares Wasser ist. */
  waterAt: (x: number, z: number) => boolean;
  /** Bodenhöhe der Welt (Ufer/Hafenmauer/Steg). */
  groundAt: (x: number, z: number) => number;
  /** Optionale Kollisionsboxen (z. B. Hafenmauern). */
  walls?: ReadonlyArray<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
  /** Zeit in Sekunden für die Wellen. */
  timeSec: number;
  /** Wellenstärke 0..1 (Standard 1). */
  waveScale?: number;
  /** Optionaler Wasserstand je Ort (Kiefernsee höher als das Meer). */
  waterLevelAt?: (x: number, z: number) => number;
}

export interface BoatImpact {
  x: number;
  z: number;
  nx: number;
  nz: number;
  strength: number;
  damage: number;
}

/** Wellenhöhe an (x, z) zur Zeit t (Meter über WATER_LEVEL). */
export function waveHeightAt(x: number, z: number, timeSec: number, waveScale = 1): number {
  const t = Number.isFinite(timeSec) ? timeSec : 0;
  const s = Math.max(0, Math.min(1.5, waveScale));
  return (
    (Math.sin(x * 0.085 + t * 1.25) * 0.11 +
      Math.sin(z * 0.11 - t * 1.05) * 0.09 +
      Math.sin((x + z) * 0.052 + t * 0.72) * 0.07) *
    s
  );
}

/** Wasseroberfläche (Welt-Y) inkl. Welle an (x, z). */
export function waterSurfaceAt(x: number, z: number, timeSec: number, waveScale = 1, level = WATER_LEVEL): number {
  return level + waveHeightAt(x, z, timeSec, waveScale);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function moveToward(value: number, target: number, maxDelta: number): number {
  if (Math.abs(target - value) <= maxDelta) return target;
  return value + Math.sign(target - value) * maxDelta;
}

export class BoatPhysics {
  readonly spec: BoatSpec;

  x = 0;
  z = 0;
  /** Rumpfhöhe (Wasserlinie am Rumpfmittelpunkt). */
  y = WATER_LEVEL;
  heading = 0;
  /** Vorwärtsgeschwindigkeit (m/s, negativ = rückwärts). */
  speed = 0;
  /** Schwimmgeschwindigkeit seitlich (m/s, für Drift/Neigung). */
  lateral = 0;
  /** Geglätteter Lenkwinkel (rad). */
  steer = 0;
  /** Roll-Neigung in Kurven (rad, + = nach Steuerbord/ rechts). */
  roll = 0;
  /** Nick-Winkel aus Wellen und Beschleunigung (rad). */
  pitch = 0;
  /** Rückkehrzeit der Rollbewegung. */
  yawRate = 0;
  health: number;
  destroyed = false;

  // Zustand für Darstellung, Sound und Effekte
  vLong = 0;
  vLat = 0;
  speedFrac = 0;
  /** 0..1 Gischt am Bug. */
  spray = 0;
  /** 0..1 Kielwasser hinter dem Boot. */
  wake = 0;
  /** 0..1 Schaum an den Flanken. */
  foam = 0;
  /** true = in Kurve mit Neigung. */
  banking = false;
  /** true, wenn das Boot in dieser Sekunde Schaden durch Grundberührung nahm. */
  aground = false;
  /** true = in zu schneller Kurve gekentert (nicht zerstört, nur gekippt). */
  capsized = false;
  /** Aufgebautes Kentern-Risiko (0..0.95). */
  capsizeRisk = 0;
  /** true = Boot springt gerade über eine Welle. */
  airborne = false;
  /** Senkrechte Geschwindigkeit beim Wellensprung (m/s). */
  vy = 0;
  /** true = am Steg angelegt (vom System gesetzt). */
  docked = false;
  /** Gischt-Nachschlag nach der Landung (0..1). */
  landedSplash = 0;
  private airTime = 0;
  private capsizeDir = 1;

  readonly impacts: BoatImpact[] = [];

  private collisionCooldown = 0;
  private lastY = WATER_LEVEL;
  private lastPitch = 0;

  constructor(spec: BoatSpec) {
    this.spec = spec;
    this.health = spec.maxHealth;
  }

  reset(x: number, z: number, heading: number): void {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.y = WATER_LEVEL;
    this.lastY = WATER_LEVEL;
    this.speed = 0;
    this.lateral = 0;
    this.vLong = 0;
    this.vLat = 0;
    this.steer = 0;
    this.roll = 0;
    this.pitch = 0;
    this.yawRate = 0;
    this.speedFrac = 0;
    this.spray = 0;
    this.wake = 0;
    this.foam = 0;
    this.banking = false;
    this.aground = false;
    this.capsized = false;
    this.capsizeRisk = 0;
    this.airborne = false;
    this.vy = 0;
    this.docked = false;
    this.landedSplash = 0;
    this.airTime = 0;
    this.capsizeDir = 1;
    this.destroyed = false;
    this.health = this.spec.maxHealth;
    this.collisionCooldown = 0;
    this.impacts.length = 0;
  }

  applyDamage(amount: number): void {
    if (this.destroyed || !Number.isFinite(amount) || amount <= 0) return;
    this.health = Math.max(0, this.health - amount);
    if (this.health <= 0) {
      this.destroyed = true;
      this.speed *= 0.1;
    }
  }

  step(dt: number, input: BoatInput, env: BoatEnv): void {
    this.impacts.length = 0;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const safeDt = clamp(dt, 0.0001, 0.05);
    const spec = this.spec;
    const waveScale = env.waveScale ?? 1;

    const levelAt = env.waterLevelAt ?? (() => WATER_LEVEL);
    const capsizedNow = this.capsized;
    const throttle = this.destroyed || capsizedNow ? 0 : clamp(input.throttle, 0, 1);
    const brake = this.destroyed || capsizedNow ? 0 : clamp(input.brake, 0, 1);
    const steerIn = this.destroyed || capsizedNow ? 0 : clamp(input.steer, -1, 1);
    const handbrake = !this.destroyed && input.handbrake;

    if (this.collisionCooldown > 0) this.collisionCooldown -= safeDt;
    if (this.landedSplash > 0) this.landedSplash = Math.max(0, this.landedSplash - safeDt * 1.6);

    // ---------------------------------------------------------- Lenkung
    const speedAbs = Math.abs(this.speed);
    const speedFrac = clamp(speedAbs / spec.maxSpeed, 0, 1);
    const maxSteer = 0.7;
    this.steer = moveToward(this.steer, steerIn * maxSteer, 3.4 * safeDt);
    if (steerIn === 0) this.steer = moveToward(this.steer, 0, 4.2 * safeDt);

    // ---------------------------------------------------------- Längsrichtung
    const top = spec.maxSpeed;
    let accel = 0;
    if (spec.sail || spec.paddle) {
      // Segelboot/Ruderboot: sanfte Beschleunigung, Wind bzw. Riemenschlag aus wechselnder Stärke.
      const pulse = spec.paddle ? 0.85 + 0.15 * Math.sin(env.timeSec * 2.2) : 0.9 + 0.1 * Math.sin(env.timeSec * 0.4);
      accel += throttle * spec.accel * (1 - clamp(this.speed / top, 0, 1)) * pulse;
      accel -= brake * spec.accel * 0.8 * (this.speed > 0.4 ? 1 : -0.5);
    } else {
      if (throttle > 0) {
        if (this.speed < -0.4) accel += spec.accel * 1.4 * throttle;
        else accel += throttle * spec.accel * (1 - clamp(this.speed / top, 0, 1) * 0.82);
      }
      if (brake > 0) {
        if (this.speed > 0.4) accel -= spec.accel * 1.25 * brake;
        else accel -= spec.accel * 0.55 * brake * (1 - clamp(-this.speed / spec.reverseSpeed, 0, 1));
      }
    }
    if (handbrake) accel -= Math.sign(this.speed) * spec.accel * 0.7;

    // Wasserwiderstand (quadratisch) + Grundreibung.
    const dragLoss = spec.drag * this.speed * Math.abs(this.speed) * 0.35 + spec.drag * this.speed * 1.4;
    let nextSpeed = this.speed + (accel - dragLoss) * safeDt;
    if (throttle === 0 && brake === 0) {
      nextSpeed = moveToward(nextSpeed, 0, (0.55 + spec.drag * Math.abs(nextSpeed) * 0.6) * safeDt);
    }
    nextSpeed = clamp(nextSpeed, -spec.reverseSpeed, top);
    this.speed = nextSpeed;

    // Seitliche Drift (Boote schieben in Kurven leicht nach außen).
    const drift = -this.steer * speedFrac * (spec.sail ? 0.4 : 1.4);
    this.lateral += (drift - this.lateral) * (1 - Math.exp(-3.2 * safeDt));

    // ---------------------------------------------------------- Kurs (Gieren)
    const turnFactor = clamp(speedAbs / 3.2, 0, 1) * (1 - 0.35 * speedFrac);
    const dir = this.speed >= 0 ? 1 : -1;
    // rechts lenken (+steer) dreht den Kurs nach rechts (heading sinkt, wie beim Auto).
    const yawTarget = -this.steer * spec.turnRate * turnFactor * dir;
    this.yawRate += (yawTarget - this.yawRate) * (1 - Math.exp(-6 * safeDt));
    this.heading += this.yawRate * safeDt;
    if (this.heading > Math.PI) this.heading -= Math.PI * 2;
    if (this.heading < -Math.PI) this.heading += Math.PI * 2;

    // ---------------------------------------------------------- Position + Kollision
    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    const vx = sinH * this.speed + -cosH * this.lateral;
    const vz = cosH * this.speed + sinH * this.lateral;
    const halfL = spec.length * 0.5;
    const halfW = spec.beam * 0.5;
    // Bug- und Heckpunkte prüfen (Boot ragt länger als der Mittelpunkt).
    const probe = (px: number, pz: number): boolean => {
      if (!env.waterAt(px, pz)) return false;
      if (env.groundAt(px, pz) > levelAt(px, pz) + 0.18) return false;
      if (env.walls) {
        for (let i = 0; i < env.walls.length; i += 1) {
          const b = env.walls[i]!;
          if (px > b.minX - halfW && px < b.maxX + halfW && pz > b.minZ - 2 && pz < b.maxZ + 2) return false;
        }
      }
      return true;
    };
    const nextX = this.x + vx * safeDt;
    const nextZ = this.z + vz * safeDt;
    const nextFx = nextX + sinH * halfL * 0.72;
    const nextFz = nextZ + cosH * halfL * 0.72;
    const nextBx = nextX - sinH * halfL * 0.72;
    const nextBz = nextZ - cosH * halfL * 0.72;
    this.aground = false;

    if (probe(nextX, nextZ) && probe(nextFx, nextFz) && probe(nextBx, nextBz)) {
      this.x = nextX;
      this.z = nextZ;
    } else {
      // Ufer/Hafenmauer/Steg: Anstoß. Versuche Ausweichen entlang der Wand, sonst abbremsen.
      const speedBefore = Math.abs(this.speed);
      this.aground = true;
      let slid = false;
      const tryX = this.x + vx * safeDt;
      if (!probe(tryX, this.z) && probe(tryX + sinH * halfL * 0.72, this.z + cosH * halfL * 0.72)) {
        this.x = tryX;
        this.lateral *= 0.6;
        slid = true;
      }
      const tryZ = this.z + vz * safeDt;
      if (!slid && !probe(this.x, tryZ) && probe(this.x + sinH * halfL * 0.72, tryZ + cosH * halfL * 0.72)) {
        this.z = tryZ;
        this.lateral *= 0.6;
        slid = true;
      }
      if (!slid) {
        this.speed *= -0.18;
        this.lateral = 0;
        const hitPointX = nextX + sinH * halfL * 0.72;
        const hitPointZ = nextZ + cosH * halfL * 0.72;
        if (speedBefore > 2.2 && this.collisionCooldown <= 0 && !this.destroyed) {
          this.collisionCooldown = 0.35;
          const strength = speedBefore;
          const damage = clamp((strength - 2) * (spec.mass / 1400) * 1.6, 0, 30);
          this.health = Math.max(0, this.health - damage);
          this.impacts.push({
            x: hitPointX,
            z: hitPointZ,
            nx: -sinH,
            nz: -cosH,
            strength,
            damage,
          });
          if (this.health <= 0) {
            this.destroyed = true;
            this.speed = 0;
          }
        }
      } else {
        // Seitliche Kollision bremst leicht und nimmt wenig Schaden.
        if (Math.abs(this.lateral) > 3.5 && this.collisionCooldown <= 0 && !this.destroyed) {
          this.collisionCooldown = 0.5;
          this.health = Math.max(0, this.health - 4);
          if (this.health <= 0) this.destroyed = true;
        }
        this.lateral *= 0.5;
      }
    }

    // ---------------------------------------------------------- Auftrieb & Wellen
    const levelNow = levelAt(this.x, this.z);
    const waveHere = waterSurfaceAt(this.x, this.z, env.timeSec, waveScale, levelNow);
    const targetY = waveHere - spec.draft * 0.18;
    // Wellensprung: über einen Wellenkamm bei zügiger Fahrt springt das Boot kurz ab.
    if (!this.airborne && !this.destroyed && !this.capsized && speedFrac > 0.5) {
      const ahead = waterSurfaceAt(this.x + sinH * (halfL + 1.6), this.z + cosH * (halfL + 1.6), env.timeSec, waveScale, levelNow);
      const drop = waveHere - ahead;
      if (drop > 0.045) {
        this.airborne = true;
        this.airTime = 0;
        this.vy = Math.min(3.4, 0.9 + speedFrac * 1.8 + drop * 6);
      }
    }
    if (this.airborne && !this.destroyed) {
      this.airTime += safeDt;
      this.vy -= 9.81 * safeDt;
      this.y += this.vy * safeDt;
      if ((this.y <= targetY && this.vy < 0) || this.airTime > 2.2) {
        this.y = targetY;
        this.airborne = false;
        this.vy = 0;
        this.landedSplash = Math.min(1, 0.35 + speedFrac * 0.65);
      }
    } else {
      // Feder-Dämpfer: das Boot folgt der Wasseroberfläche weich.
      const k = 22;
      const c = 7;
      const dtS = safeDt;
      const accelY = k * (targetY - this.y) - c * ((this.y - this.lastY) / dtS);
      if (!Number.isFinite(accelY) || Math.abs(accelY) > 200) {
        this.y = targetY;
      } else {
        this.y += (this.y - this.lastY) + accelY * dtS * dtS;
      }
    }
    if (this.destroyed) {
      // Gesunkenes Boot bleibt leicht unter der Oberfläche treiben.
      this.y += (waveHere - 0.55 - this.y) * (1 - Math.exp(-2 * safeDt));
    }

    // Wellen-Neigung: Bug/Hinten und Backbord/Steuerbord abtasten.
    const waveBow = waterSurfaceAt(this.x + sinH * halfL, this.z + cosH * halfL, env.timeSec, waveScale, levelNow);
    const waveStern = waterSurfaceAt(this.x - sinH * halfL, this.z - cosH * halfL, env.timeSec, waveScale, levelNow);
    const waveLeft = waterSurfaceAt(this.x + cosH * halfW, this.z - sinH * halfW, env.timeSec, waveScale, levelNow);
    const waveRight = waterSurfaceAt(this.x - cosH * halfW, this.z + sinH * halfW, env.timeSec, waveScale, levelNow);
    const wavePitch = Math.atan2(waveBow - waveStern, spec.length) * 0.85;
    const waveRoll = Math.atan2(waveRight - waveLeft, spec.beam) * 0.7;

    // Kentern bei zu schneller Kurve: wer bei hohem Tempo lange voll einlenkt, kippt um.
    if (!this.destroyed && !this.capsized) {
      const hardTurn = speedFrac > 0.45 && Math.abs(steerIn) > 0.72 && speedAbs > 0;
      if (hardTurn) {
        const rate = ((speedFrac - 0.4) * 3.0 * Math.abs(steerIn)) / Math.max(0.6, spec.maxHeel / 0.28);
        this.capsizeRisk += rate * safeDt;
        if (this.capsizeRisk >= 0.7) {
          this.capsized = true;
          this.capsizeRisk = 0;
          this.capsizeDir = Math.sign(this.steer) || 1;
          this.speed *= 0.25;
        }
      } else {
        this.capsizeRisk = Math.max(0, this.capsizeRisk - 1.4 * safeDt);
      }
    }

    // Neigung in Kurven + leichte Bug-Anhebung bei Fahrt.
    const heelTarget = clamp(this.steer * speedFrac * spec.maxHeel * (spec.sail ? 1.25 : 1), -spec.maxHeel * 1.4, spec.maxHeel * 1.4);
    this.banking = !capsizedNow && !this.capsized && Math.abs(heelTarget) > 0.04 && speedAbs > 3;
    const rollTarget = this.capsized ? this.capsizeDir * 1.25 : heelTarget + waveRoll;
    const pitchTarget =
      wavePitch + clamp(this.speed / spec.maxSpeed, 0, 1) * (spec.sail ? 0.05 : 0.075) + (this.speed < -1 ? -0.04 : 0);
    this.roll += (rollTarget - this.roll) * (1 - Math.exp(-5 * safeDt));
    this.pitch += (pitchTarget - this.pitch) * (1 - Math.exp(-5 * safeDt));
    this.lastY = this.y;
    this.lastPitch = this.pitch;

    // ---------------------------------------------------------- Abgeleitete Effekte
    this.vLong = this.speed;
    this.vLat = this.lateral;
    this.speedFrac = clamp(Math.abs(this.speed) / spec.maxSpeed, 0, 1);
    const fast = clamp((Math.abs(this.speed) - spec.maxSpeed * 0.18) / (spec.maxSpeed * 0.55), 0, 1);
    this.spray = this.destroyed
      ? 0
      : clamp(fast * (0.55 + 0.45 * throttle) + (this.aground ? 0.4 : 0) + this.landedSplash * 0.5 + (this.airborne ? 0.15 : 0), 0, 1);
    this.wake = this.destroyed ? 0 : clamp(this.speedFrac * 1.35 + Math.abs(this.steer) * 0.25 * fast, 0, 1);
    this.foam = this.destroyed ? 0 : clamp(this.speedFrac * 0.8 + Math.abs(this.yawRate) * speedFrac * 0.9, 0, 1);
    void this.lastPitch;
  }

  /** Aktueller Kompasskurs in Grad (0 = Norden = -Z). */
  get headingDeg(): number {
    return ((Math.atan2(Math.sin(this.heading), -Math.cos(this.heading)) * 180) / Math.PI + 360) % 360;
  }
}
