/**
 * Flugphysik für Flugzeuge und Helikopter (ohne Three/DOM, testbar).
 *
 * Flugzeug (Propeller-/Wasserflugzeug):
 * - Rollen am Boden, Abheben erst ab Abhebegeschwindigkeit (liftOffSpeed) mit Ziehen.
 * - Kurvenflug über Rollen (Bank-to-Turn), sanfte Steuerung mit Tastatur/Joystick.
 * - Landung auf Boden (Fahrwerk) oder Wasser (nur Wasserflugzeug) mit Aufsetzen,
 *   harter Landung = Schaden, Wasserlandung mit falschem Flugzeug = Bruchlandung.
 * - Trimmung (Q/E) verstellt die Grundneigung.
 *
 * Helikopter:
 * - Start/Landung über Kollektiv (hoch/runter), Schwenken (Gieren), Vorwärtsflug
 *   (Zyklik), Höhe halten (Shift) und Trimmung.
 */
import { WATER_LEVEL } from '../world/cityPlan';
import type { AircraftSpec } from './airwaterData';

export interface FlightInput {
  /** 0..1: W / Gas bzw. Zyklik vorwärts. */
  forward: number;
  /** 0..1: S / Bremse bzw. Zyklik rückwärts. */
  backward: number;
  /** -1 links .. +1 rechts (A/D bzw. Joystick X). */
  leftRight: number;
  /** 0..1: Space / Kollektiv hoch / Nase hoch. */
  up: number;
  /** 0..1: C / Kollektiv runter / Nase runter. */
  down: number;
  /** Joystick Y: + = vor (Nase hoch), − = zurück (Nase runter). */
  stickY: number;
  /** Handbremse / Radbremse (Leertaste). */
  handbrake: boolean;
  /** Höhe halten (Shift) – Helikopter schwebt auf aktueller Höhe. */
  altitudeHold: boolean;
  /** Trimmung: Q (runter) / E (hoch). */
  trimUp: boolean;
  trimDown: boolean;
}

export const IDLE_FLIGHT_INPUT: FlightInput = {
  forward: 0,
  backward: 0,
  leftRight: 0,
  up: 0,
  down: 0,
  stickY: 0,
  handbrake: false,
  altitudeHold: false,
  trimUp: false,
  trimDown: false,
};

export interface FlightEnv {
  /** Bodenhöhe inkl. Piste/Helipads. */
  groundAt: (x: number, z: number) => number;
  /** true, wenn an (x, z) Wasser ist (Bucht/Hafen/Meer/Kiefernsee). */
  waterAt: (x: number, z: number) => boolean;
  /** Wasseroberfläche an (x, z); Standard: Meereshöhe WATER_LEVEL. */
  waterLevelAt?: (x: number, z: number) => number;
  /** Höchste Gebäude-/Hindernis-Oberkante an (x, z) in Metern (0 = frei); nur für Helikopter. */
  buildingTopAt?: (x: number, z: number) => number;
  /** Zeit für Böen/Turbulenz. */
  timeSec: number;
}

export interface FlightImpact {
  kind: 'ground' | 'water' | 'ceiling' | 'building';
  x: number;
  z: number;
  /** Aufprallgeschwindigkeit (m/s, positiv). */
  strength: number;
  damage: number;
}

const MAX_PITCH = 0.42;
const MAX_ROLL = 0.62;
const TRIM_RATE = 0.32;
const WORLD_BORDER = 1500;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function moveToward(value: number, target: number, maxDelta: number): number {
  if (Math.abs(target - value) <= maxDelta) return target;
  return value + Math.sign(target - value) * maxDelta;
}

function approach(current: number, target: number, tau: number, dt: number): number {
  if (dt <= 0 || tau <= 0) return current;
  return current + (target - current) * (1 - Math.exp(-dt / tau));
}

export interface FlightHudState {
  /** Höhe über Grund (m). */
  altitudeAgl: number;
  /** Höhe über Meeresspiegel (m). */
  altitudeMsl: number;
  speedKmh: number;
  verticalSpeed: number;
  /** 0..1 Gas (Flugzeug) bzw. Kollektiv (Heli). */
  power: number;
  /** -1..1 Trimmung. */
  trim: number;
  altitudeHold: boolean;
  grounded: boolean;
  onWater: boolean;
  stalled: boolean;
  /** 0..1 Rotor-Drehzahl (nur Heli). */
  rotor: number;
}

// ------------------------------------------------------------------ Flugzeug

export class PlanePhysics {
  readonly spec: AircraftSpec;

  x = 0;
  y = 0;
  z = 0;
  heading = 0;
  /** Vorwärtsgeschwindigkeit (m/s). */
  speed = 0;
  /** Vertikalgeschwindigkeit (m/s, + = steigen). */
  vy = 0;
  /** Nickwinkel (rad, + = Nase hoch). */
  pitch = 0;
  /** Rollwinkel (rad, + = rechte Tragfläche runter). */
  roll = 0;
  /** Trimmung −1..1 (Q/E). */
  trim = 0;
  /** Gas 0..1. */
  throttle = 0;
  onGround = true;
  onWater = false;
  stalled = false;
  health: number;
  destroyed = false;

  readonly impacts: FlightImpact[] = [];
  private lastLandingSurface: 'ground' | 'water' = 'ground';

  constructor(spec: AircraftSpec) {
    this.spec = spec;
    this.health = spec.maxHealth;
  }

  reset(x: number, y: number, z: number, heading: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.heading = heading;
    this.speed = 0;
    this.vy = 0;
    this.pitch = 0;
    this.roll = 0;
    this.trim = 0;
    this.throttle = 0;
    this.onGround = true;
    this.onWater = false;
    this.stalled = false;
    this.destroyed = false;
    this.health = this.spec.maxHealth;
    this.impacts.length = 0;
  }

  applyDamage(amount: number): void {
    if (this.destroyed || !Number.isFinite(amount) || amount <= 0) return;
    this.health = Math.max(0, this.health - amount);
    if (this.health <= 0) {
      this.destroyed = true;
      this.throttle = 0;
    }
  }

  private surfaceInfo(env: FlightEnv): { surfaceY: number; water: boolean; radarAlt: number } {
    const ground = env.groundAt(this.x, this.z);
    const waterLevel = env.waterLevelAt ? env.waterLevelAt(this.x, this.z) : WATER_LEVEL;
    const waterHere = env.waterAt(this.x, this.z) && ground <= waterLevel + 0.06;
    const water = waterHere;
    const clearance = water ? (this.spec.waterCapable ? 0.42 : 0.15) : 0.52;
    const surfaceY = (water ? waterLevel : ground) + clearance;
    return { surfaceY, water, radarAlt: surfaceY };
  }

  step(dt: number, input: FlightInput, env: FlightEnv): void {
    this.impacts.length = 0;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const safeDt = clamp(dt, 0.0001, 0.05);
    const spec = this.spec;

    // Trimmung
    const trimInput = (input.trimUp ? 1 : 0) - (input.trimDown ? 1 : 0);
    if (trimInput !== 0 && !this.destroyed) {
      this.trim = clamp(this.trim + trimInput * TRIM_RATE * safeDt, -1, 1);
    }

    // Gas (W erhöht, S verringert; am Boden bremst S zusätzlich)
    if (!this.destroyed) {
      if (input.forward > 0) this.throttle = clamp(this.throttle + input.forward * 0.85 * safeDt, 0, 1);
      if (input.backward > 0) this.throttle = clamp(this.throttle - input.backward * 1.1 * safeDt, 0, 1);
    } else {
      this.throttle = moveToward(this.throttle, 0, 1.5 * safeDt);
    }

    const rollIn = clamp(input.leftRight, -1, 1);
    const pitchIn = clamp(input.up - input.down + input.stickY, -1, 1);
    const info = this.surfaceInfo(env);
    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);

    if (this.onGround) {
      // ---------------------------------------------------------- Rollen am Boden/Wasser
      this.vy = 0;
      this.y += (info.surfaceY - this.y) * (1 - Math.exp(-14 * safeDt));
      if (Math.abs(info.surfaceY - this.y) < 0.01) this.y = info.surfaceY;
      this.onWater = info.water;
      this.pitch = approach(this.pitch, 0, 0.25, safeDt);
      this.roll = approach(this.roll, 0, 0.22, safeDt);

      // Nosewheel-Steuerung (langsam und sanft).
      const steerAuthority = clamp(Math.abs(this.speed) / 9, 0, 1) * 0.55;
      if (Math.abs(rollIn) > 0.05) {
        this.heading -= rollIn * steerAuthority * safeDt * (this.speed >= 0 ? 1 : -1);
      }

      // Längsdynamik
      const top = spec.maxSpeed * (info.water ? 0.78 : 0.96);
      const dragCoef = spec.accel / (spec.maxSpeed * spec.maxSpeed);
      const brakeForce = input.handbrake ? spec.brake : input.backward > 0 ? spec.brake * 0.55 : 0;
      const rolling = info.water ? 1.2 + this.speed * 0.04 : 0.4;
      const thrust = this.throttle * spec.accel * (1 - clamp(this.speed / top, 0, 1) * 0.88);
      const drag = dragCoef * this.speed * Math.abs(this.speed) * 1.1;
      let next = this.speed + (thrust - drag - brakeForce * this.throttle * 0.0 - brakeForce * 0.6 - rolling) * safeDt;
      if (this.throttle < 0.02 && Math.abs(next) < 0.3) next = 0;
      this.speed = clamp(next, 0, spec.maxSpeed);

      // Abheben: erst ab Abhebegeschwindigkeit und mit Ziehen (Space/Joystick hoch).
      if (!this.destroyed && this.speed >= spec.liftOffSpeed && pitchIn > 0.2) {
        this.onGround = false;
        this.lastLandingSurface = info.water ? 'water' : 'ground';
        this.pitch = 0.16;
        this.vy = 1.2;
        this.y += 0.06;
      }
      this.stalled = false;
      return;
    }

    // ---------------------------------------------------------- Flug
    const pitchTarget = pitchIn * MAX_PITCH + this.trim * 0.2;
    this.pitch = moveToward(this.pitch, pitchTarget, 1.5 * safeDt);
    const rollTarget = rollIn * MAX_ROLL;
    if (Math.abs(rollIn) > 0.05) {
      this.roll = moveToward(this.roll, rollTarget, 2.4 * safeDt);
    } else {
      this.roll = approach(this.roll, 0, 0.55, safeDt);
    }

    // Schub, Luftwiderstand, Steig-/Sinkanteil
    const dragCoef = spec.accel / (spec.maxSpeed * spec.maxSpeed);
    const thrust = this.destroyed ? 0 : this.throttle * spec.accel;
    const climbPenalty = Math.sin(Math.max(0, this.pitch)) * 6.5;
    const diveBoost = Math.sin(Math.min(0, this.pitch)) * 4.5;
    const drag = dragCoef * this.speed * this.speed;
    let nextSpeed = this.speed + (thrust - drag - climbPenalty + diveBoost) * safeDt;
    if (this.destroyed) nextSpeed -= 3.5 * safeDt;
    this.speed = clamp(nextSpeed, 0, spec.maxSpeed * 1.08);

    // Auftrieb: unterhalb der Abhebegeschwindigkeit fehlt Auftrieb (Strömungsabriss).
    const liftSpan = Math.max(1, spec.liftOffSpeed - spec.stallSpeed * 0.6);
    const liftFactor = clamp((this.speed - spec.stallSpeed * 0.6) / liftSpan, 0, 1.15);
    this.stalled = liftFactor < 0.3 && !this.destroyed;
    let targetVy = Math.sin(this.pitch + this.trim * 0.12) * Math.max(this.speed, 8) * 0.92 * liftFactor;
    targetVy = clamp(targetVy, -spec.climbRate, spec.climbRate);
    if (liftFactor < 0.3) targetVy -= (0.3 - liftFactor) * 24;
    // Leichte Böe
    const gust = Math.sin(env.timeSec * 0.9 + this.x * 0.01) * 0.25;
    this.vy = approach(this.vy, targetVy + gust, 0.35, safeDt);

    // Bank-to-Turn: Rollen erzeugt Kurve, sanft mit der Fahrt.
    const bank = this.roll / MAX_ROLL;
    const turnAuthority = clamp(this.speed / Math.max(1, spec.liftOffSpeed), 0, 1);
    this.heading -= bank * spec.turnRate * turnAuthority * safeDt;
    if (this.heading > Math.PI) this.heading -= Math.PI * 2;
    if (this.heading < -Math.PI) this.heading += Math.PI * 2;

    this.x += sinH * this.speed * safeDt;
    this.z += cosH * this.speed * safeDt;
    this.y += this.vy * safeDt;

    // Weltgrenze / Höhenlimit
    if (Math.abs(this.x) > WORLD_BORDER) {
      this.x = Math.sign(this.x) * WORLD_BORDER;
      this.speed *= 0.9;
    }
    if (Math.abs(this.z) > WORLD_BORDER) {
      this.z = Math.sign(this.z) * WORLD_BORDER;
      this.speed *= 0.9;
    }
    if (this.y > spec.maxAltitude) {
      this.y = spec.maxAltitude;
      if (this.vy > 0) this.vy = 0;
    }

    // ---------------------------------------------------------- Aufsetzen / Landung
    const landing = this.surfaceInfo(env);
    if (this.y <= landing.surfaceY) {
      const impactVy = -this.vy;
      const hard = impactVy > 6.2 || Math.abs(this.roll) > 0.32 || Math.abs(this.pitch) > 0.3;
      if (landing.water && !spec.waterCapable) {
        // Bruchlandung auf dem Wasser: starkes Flugzeug, aber es bleibt auf dem Wasser liegen.
        const damage = clamp(28 + this.speed * 0.75 + Math.max(0, impactVy) * 2.2, 0, 90);
        this.health = Math.max(0, this.health - damage);
        if (this.health <= 0) this.destroyed = true;
        this.y = (env.waterLevelAt ? env.waterLevelAt(this.x, this.z) : WATER_LEVEL) + 0.15;
        this.onGround = true;
        this.onWater = true;
        this.vy = 0;
        this.speed *= 0.25;
        this.pitch = 0;
        this.roll = 0;
        this.impacts.push({ kind: 'water', x: this.x, z: this.z, strength: Math.max(this.speed, impactVy), damage });
        return;
      }
      const surface: 'ground' | 'water' = landing.water ? 'water' : 'ground';
      this.y = landing.surfaceY;
      this.onGround = true;
      this.onWater = landing.water;
      this.lastLandingSurface = surface;
      let damage = 0;
      if (impactVy > 4.2) damage += clamp((impactVy - 4.2) * 4.2, 0, 55);
      if (Math.abs(this.roll) > 0.28) damage += clamp((Math.abs(this.roll) - 0.28) * 55, 0, 25);
      if (Math.abs(this.pitch) > 0.26) damage += clamp((Math.abs(this.pitch) - 0.26) * 45, 0, 20);
      if (this.speed > spec.maxSpeed * 0.62) damage += 14;
      damage = clamp(damage, 0, 95);
      if (damage > 0) {
        this.health = Math.max(0, this.health - damage);
        if (this.health <= 0) this.destroyed = true;
        this.impacts.push({ kind: landing.water ? 'water' : 'ground', x: this.x, z: this.z, strength: impactVy, damage });
      }
      if (hard) this.speed *= 0.72;
      this.vy = 0;
      this.pitch = approach(this.pitch, 0, 0.25, safeDt);
      this.roll = approach(this.roll, 0, 0.2, safeDt);
    }
  }

  get hud(): FlightHudState {
    return {
      altitudeAgl: 0,
      altitudeMsl: this.y,
      speedKmh: this.speed * 3.6,
      verticalSpeed: this.vy,
      power: this.throttle,
      trim: this.trim,
      altitudeHold: false,
      grounded: this.onGround,
      onWater: this.onWater,
      stalled: this.stalled,
      rotor: 0,
    };
  }

  get lastLanding(): 'ground' | 'water' {
    return this.lastLandingSurface;
  }
}

// ------------------------------------------------------------------ Helikopter

export class HeliPhysics {
  readonly spec: AircraftSpec;

  x = 0;
  y = 0;
  z = 0;
  heading = 0;
  vx = 0;
  vz = 0;
  vy = 0;
  /** Kollektiv 0..1 (0.5 = Schwebe). */
  collective = 0;
  /** Rotor-Drehzahl 0..1. */
  rotor = 0;
  /** Nickwinkel (rad, + = Nase hoch). */
  pitch = 0;
  /** Rollwinkel (rad). */
  roll = 0;
  /** Trimmung −1..1 (verstellt die Schwebe-Schwelle). */
  trim = 0;
  grounded = true;
  altHoldActive = false;
  health: number;
  destroyed = false;

  readonly impacts: FlightImpact[] = [];
  private rotorAngle = 0;

  constructor(spec: AircraftSpec) {
    this.spec = spec;
    this.health = spec.maxHealth;
  }

  reset(x: number, y: number, z: number, heading: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.heading = heading;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.collective = 0;
    this.rotor = 0;
    this.pitch = 0;
    this.roll = 0;
    this.trim = 0;
    this.grounded = true;
    this.altHoldActive = false;
    this.destroyed = false;
    this.health = this.spec.maxHealth;
    this.impacts.length = 0;
  }

  applyDamage(amount: number): void {
    if (this.destroyed || !Number.isFinite(amount) || amount <= 0) return;
    this.health = Math.max(0, this.health - amount);
    if (this.health <= 0) {
      this.destroyed = true;
    }
  }

  /** Aktueller Rotorwinkel für die Darstellung (rad). */
  get rotorSpin(): number {
    return this.rotorAngle;
  }

  private surfaceInfo(env: FlightEnv): { surfaceY: number; water: boolean } {
    const ground = env.groundAt(this.x, this.z);
    const waterLevel = env.waterLevelAt ? env.waterLevelAt(this.x, this.z) : WATER_LEVEL;
    const waterHere = env.waterAt(this.x, this.z) && ground <= waterLevel + 0.06;
    const skidHeight = waterHere ? 0.32 : 0.42;
    return { surfaceY: (waterHere ? waterLevel : ground) + skidHeight, water: waterHere };
  }

  step(dt: number, input: FlightInput, env: FlightEnv): void {
    this.impacts.length = 0;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const safeDt = clamp(dt, 0.0001, 0.05);
    const spec = this.spec;

    // Rotor hochfahren (braucht ~1,2 s).
    this.rotor = clamp(this.rotor + (this.destroyed ? -0.35 : 0.85) * safeDt, 0, 1);
    this.rotorAngle += this.rotor * 34 * safeDt;

    // Trimmung
    const trimInput = (input.trimUp ? 1 : 0) - (input.trimDown ? 1 : 0);
    if (trimInput !== 0 && !this.destroyed) {
      this.trim = clamp(this.trim + trimInput * TRIM_RATE * safeDt, -1, 1);
    }

    const yawIn = clamp(input.leftRight, -1, 1);
    const fwd = clamp(input.forward - input.backward + input.stickY, -1, 1);
    const up = this.destroyed ? 0 : clamp(input.up, 0, 1);
    const down = this.destroyed ? 0 : clamp(input.down, 0, 1);

    const info = this.surfaceInfo(env);

    // ---------------------------------------------------------- Am Boden
    if (this.grounded) {
      this.y += (info.surfaceY - this.y) * (1 - Math.exp(-14 * safeDt));
      if (Math.abs(info.surfaceY - this.y) < 0.01) this.y = info.surfaceY;
      // Am Boden leicht drehen (Schwenken mit Pedalen).
      if (this.rotor > 0.6) this.heading -= yawIn * spec.yawRate * 0.45 * safeDt;
      // Kollektiv am Boden: hoch = Schub aufbauen, runter = abbauen.
      if (up > 0) this.collective = clamp(this.collective + 0.85 * safeDt, 0, 1);
      else if (down > 0) this.collective = clamp(this.collective - 0.85 * safeDt, 0.35, 1);
      this.vx = 0;
      this.vz = 0;
      this.vy = 0;
      this.pitch = approach(this.pitch, 0, 0.2, safeDt);
      this.roll = approach(this.roll, 0, 0.2, safeDt);
      if (this.heading > Math.PI) this.heading -= Math.PI * 2;
      if (this.heading < -Math.PI) this.heading += Math.PI * 2;
      // Abheben: Rotor läuft, Kollektiv über Schwebe-Schwelle.
      const hoverCenter = this.hoverCollective;
      if (!this.destroyed && this.rotor > 0.75 && this.collective > hoverCenter + 0.06) {
        this.grounded = false;
        this.vy = 0.9;
        this.y += 0.05;
      }
      this.altHoldActive = input.altitudeHold && !this.grounded;
      return;
    }

    // ---------------------------------------------------------- Flug
    this.collective = clamp(this.collective + (up - down) * 0.9 * safeDt, 0, 1);
    const hoverCenter = this.hoverCollective;
    this.altHoldActive = input.altitudeHold && up === 0 && down === 0;

    // Horizontal: Zyklik beschleunigt vorwärts/rückwärts, Schwenken dreht den Kurs.
    this.heading -= yawIn * spec.yawRate * safeDt;
    if (this.heading > Math.PI) this.heading -= Math.PI * 2;
    if (this.heading < -Math.PI) this.heading += Math.PI * 2;
    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    let vFwd = this.vx * sinH + this.vz * cosH;
    let vSide = this.vx * -cosH + this.vz * sinH;
    const targetFwd = fwd * spec.maxSpeed * 0.78;
    // Vorwärts: sanft beschleunigen; ohne Eingabe bremst der Heli in der Luft ab.
    if (Math.abs(fwd) > 0.05) {
      vFwd = approach(vFwd, targetFwd, 1.1, safeDt);
    } else {
      vFwd = approach(vFwd, 0, 0.9, safeDt);
    }
    // Seitendrift stark dämpfen (Heckrotor stabilisiert).
    vSide *= Math.exp(-2.6 * safeDt);
    // Schwenken bei Fahrt erzeugt leichte Kurve (Kreisflug).
    const bank = yawIn * -0.16 * clamp(Math.abs(vFwd) / 12, 0, 1);
    this.roll = approach(this.roll, bank, 0.3, safeDt);
    // Nase neigt sich in Fahrtrichtung.
    const pitchTarget = clamp(-fwd * 0.17 - (Math.abs(vFwd) / Math.max(1, spec.maxSpeed)) * 0.06, -0.28, 0.28);
    this.pitch = approach(this.pitch, pitchTarget, 0.32, safeDt);

    this.vx = sinH * vFwd + -cosH * vSide;
    this.vz = cosH * vFwd + sinH * vSide;

    // Vertikal: Kollektiv über/unter Schwebe-Schwelle, optional Höhe halten.
    let targetVy: number;
    if (this.altHoldActive) {
      targetVy = 0;
    } else {
      targetVy = clamp((this.collective - hoverCenter) * 2 * spec.climbRate, -spec.climbRate, spec.climbRate);
    }
    if (this.destroyed) targetVy = -spec.climbRate * 1.25;
    // Rückwärts-/Seitenflug kostet etwas Höhe, leichte Turbulenz.
    targetVy -= Math.abs(vFwd) * 0.035 + Math.abs(vSide) * 0.05;
    const turb = Math.sin(env.timeSec * 1.1 + this.z * 0.01) * 0.35 + Math.sin(env.timeSec * 2.3) * 0.12;
    this.vy = approach(this.vy, targetVy + (this.destroyed || this.altHoldActive ? 0 : turb), this.altHoldActive ? 0.1 : 0.4, safeDt);

    const prevX = this.x;
    const prevZ = this.z;
    const prevY = this.y;
    this.x += this.vx * safeDt;
    this.z += this.vz * safeDt;
    this.y += this.vy * safeDt;

    // Gebäude-Kollision: nicht durch Häuser fliegen.
    if (env.buildingTopAt) {
      const clearance = 0.85;
      const roofHere = env.buildingTopAt(this.x, this.z);
      if (roofHere > 0 && this.y < roofHere + clearance) {
        const roofBefore = env.buildingTopAt(prevX, prevZ);
        if (roofBefore > 0) {
          // Kam von oben (oder schwebt schon über dem Dach): auf der Dachhöhe abfangen.
          this.y = roofHere + clearance;
          if (this.vy < 0) {
            const impactVy = -this.vy;
            this.vy = 0;
            if (impactVy > 4.5 && !this.destroyed) {
              const damage = clamp((impactVy - 4.5) * 4.5, 0, 60);
              this.health = Math.max(0, this.health - damage);
              if (this.health <= 0) this.destroyed = true;
              this.impacts.push({ kind: 'building', x: this.x, z: this.z, strength: impactVy, damage });
            }
          }
        } else {
          // Seitenwand getroffen: an die letzte freie Position zurück und abprallen.
          const speed = Math.hypot(this.vx, this.vz);
          this.x = prevX;
          this.z = prevZ;
          this.y = prevY;
          this.vx *= -0.25;
          this.vz *= -0.25;
          if (speed > 3 && !this.destroyed) {
            const damage = clamp((speed - 3) * 1.6, 0, 50);
            this.health = Math.max(0, this.health - damage);
            if (this.health <= 0) this.destroyed = true;
            this.impacts.push({ kind: 'building', x: this.x, z: this.z, strength: speed, damage });
          }
        }
      }
    }

    // Weltgrenzen
    const border = WORLD_BORDER;
    if (Math.abs(this.x) > border) {
      this.x = Math.sign(this.x) * border;
      this.vx *= -0.2;
    }
    if (Math.abs(this.z) > border) {
      this.z = Math.sign(this.z) * border;
      this.vz *= -0.2;
    }
    if (this.y > spec.maxAltitude) {
      this.y = spec.maxAltitude;
      this.vy = Math.min(0, this.vy);
    }

    // ---------------------------------------------------------- Landung
    if (this.y <= info.surfaceY) {
      const impactVy = -this.vy;
      this.y = info.surfaceY;
      this.grounded = true;
      this.vx = 0;
      this.vz = 0;
      this.vy = 0;
      if (impactVy > 4.5) {
        const damage = clamp((impactVy - 4.5) * 4.5, 0, 60);
        this.health = Math.max(0, this.health - damage);
        if (this.health <= 0) this.destroyed = true;
        this.impacts.push({
          kind: info.water ? 'water' : 'ground',
          x: this.x,
          z: this.z,
          strength: impactVy,
          damage,
        });
      }
      // Nach der Landung Kollektiv auf Leerlauf zurücknehmen.
      this.collective = Math.min(this.collective, this.hoverCollective);
    }
  }

  /** Kollektivwert, bei dem der Heli schwebt (Trimmung verschiebt ihn). */
  get hoverCollective(): number {
    return 0.5 - this.trim * 0.14;
  }

  /** Aktuelle Höhe über Grund in Metern. */
  altitudeAbove(groundY: number): number {
    return Math.max(0, this.y - groundY);
  }

  get hud(): FlightHudState {
    return {
      altitudeAgl: 0,
      altitudeMsl: this.y,
      speedKmh: Math.hypot(this.vx, this.vz) * 3.6,
      verticalSpeed: this.vy,
      power: this.collective,
      trim: this.trim,
      altitudeHold: this.altHoldActive,
      grounded: this.grounded,
      onWater: false,
      stalled: false,
      rotor: this.rotor,
    };
  }
}

export type AnyAircraftPhysics = PlanePhysics | HeliPhysics;

/** Reine Hilfsfunktion für HUD/Anzeige: Höhe über Grund aus Flughöhe und Bodenhöhe. */
export function altitudeAboveGround(y: number, groundY: number): number {
  return Math.max(0, y - groundY);
}
