import { clamp, lerp, moveToward, type VehicleSpec } from './vehicleData';
import {
  DEFAULT_PERFORMANCE,
  DEFAULT_TUNING,
  type VehiclePerformance,
  type VehicleTuning,
} from './tuning';

/** Einfache achsenparallele Kollisionsbox der Stadt (XZ-Ebene). */
export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface VehicleInputState {
  /** 0..1 Gas */
  throttle: number;
  /** 0..1 Bremse / Rückwärts */
  brake: number;
  /** -1 links .. +1 rechts */
  steer: number;
  handbrake: boolean;
  nitro: boolean;
}

export interface VehicleImpact {
  x: number;
  z: number;
  nx: number;
  nz: number;
  /** Aufprallgeschwindigkeit normal zur Wand in m/s. */
  strength: number;
  damage: number;
}

export const IDLE_INPUT: VehicleInputState = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: false,
  nitro: false,
};

const FRONT_CIRCLE_OFFSET_FACTOR = 0.3;
const IMPACT_MIN_SPEED = 2.5;

/**
 * Leichtgewichtige Arcade-Fahrphysik (deterministisch, fester Schritt):
 * - Längswert vLong: Gas, Bremse, Rückwärtsgang, Rollwiderstand.
 * - Querwert vLat: Grip (Handbremse = wenig Grip auf der Hinterachse → Drift).
 * - Lenkwinkel sinkt mit Tempo, Lenkung gleitet, im Stand kein Drehen.
 * - Kollision gegen AABB-Boxen mit Geschwindigkeitsbegrenzung und Schaden.
 */
export class VehiclePhysics {
  readonly spec: VehicleSpec;

  /** Tuning-Optik/Hupe dieses Fahrzeugs (Standard = Serie). */
  tuning: VehicleTuning = { ...DEFAULT_TUNING };
  /** Aus dem Tuning berechnete Fahrwerte (Standard = alle 1 = Serienverhalten). */
  performance: VehiclePerformance = { ...DEFAULT_PERFORMANCE };

  x = 0;
  z = 0;
  heading = 0;
  vx = 0;
  vz = 0;

  /** Aktueller (geglätteter) Lenkwinkel in Radiant, positiv = rechts. */
  steer = 0;
  health: number;
  nitro = 1;
  destroyed = false;

  // Abgeleitete Werte für Darstellung, Audio und Effekte
  vLong = 0;
  vLat = 0;
  speed = 0;
  slip = 0;
  drifting = false;
  braking = false;
  reversing = false;
  nitroActive = false;
  offRoad = false;

  /** Aufpralle des letzten Schritts (wird nicht neu allokiert). */
  readonly impacts: VehicleImpact[] = [];

  private nitroCooldown = 0;
  private collisionCooldown = 0;

  constructor(spec: VehicleSpec) {
    this.spec = spec;
    this.health = spec.maxHealth;
  }

  reset(x: number, z: number, heading: number): void {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.vx = 0;
    this.vz = 0;
    this.steer = 0;
    this.vLong = 0;
    this.vLat = 0;
    this.speed = 0;
    this.slip = 0;
    this.drifting = false;
    this.braking = false;
    this.reversing = false;
    this.nitroActive = false;
    this.destroyed = false;
    this.health = this.spec.maxHealth;
    this.nitro = 1;
    this.nitroCooldown = 0;
    this.collisionCooldown = 0;
    this.impacts.length = 0;
  }

  /** Beschleunigung (m/s²) für die visuelle Nickbewegung der Karosserie. */
  get longitudinalAccel(): number {
    return this.lastAccel;
  }

  private lastAccel = 0;

  step(dt: number, input: VehicleInputState, colliders: readonly ColliderBox[]): void {
    this.impacts.length = 0;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const spec = this.spec;
    const safeDt = clamp(dt, 0.0001, 0.05);
    const perf = this.performance;
    const effMaxSpeed = spec.maxSpeed * perf.topSpeedMul;
    const nitroThrust = 1.8 * perf.nitroThrustMul;
    const nitroTop = 1.14 * perf.nitroTopMul;

    const throttle = this.destroyed ? 0 : clamp(input.throttle, 0, 1);
    const brake = this.destroyed ? 0 : clamp(input.brake, 0, 1);
    const steerInput = this.destroyed ? 0 : clamp(input.steer, -1, 1);
    const handbrake = !this.destroyed && input.handbrake;

    if (this.collisionCooldown > 0) this.collisionCooldown -= safeDt;
    if (this.nitroCooldown > 0) this.nitroCooldown -= safeDt;

    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    // Vorwärts = +Z bei heading 0, rechts = -X.
    let vLong = this.vx * sinH + this.vz * cosH;
    let vLat = this.vx * -cosH + this.vz * sinH;
    const absLong = Math.abs(vLong);

    // ---------------------------------------------------------- Lenkung
    const speedFrac = clamp(absLong / effMaxSpeed, 0, 1);
    const maxSteer = lerp(0.58, 0.13, Math.pow(speedFrac, 0.65)) * spec.steering * perf.steerMul;
    const targetSteer = steerInput * maxSteer;
    // Etwas knackigere Lenkung (Rate 4,2 → 2,0 statt 3,4 → 1,7): reagiert bei Tastatur und
    // Touch direkter, ohne bei hohem Tempo zu nervös zu werden.
    const steerRate = lerp(4.2, 2.0, speedFrac);
    this.steer = moveToward(this.steer, targetSteer, steerRate * safeDt);
    if (steerInput === 0) {
      this.steer = moveToward(this.steer, 0, steerRate * 1.35 * safeDt);
    }

    // ---------------------------------------------------------- Nitro
    const wantNitro = !this.destroyed && input.nitro && this.nitro > 0.02 && vLong > 1 && this.nitroCooldown <= 0;
    this.nitroActive = wantNitro;
    if (this.nitroActive) {
      this.nitro = Math.max(0, this.nitro - 0.26 * perf.nitroDrainMul * safeDt);
      if (this.nitro <= 0) {
        this.nitroActive = false;
        this.nitroCooldown = 1.2 * perf.nitroCooldownMul;
      }
    } else {
      this.nitro = Math.min(1, this.nitro + 0.055 * perf.nitroRegenMul * safeDt);
    }

    // ---------------------------------------------------------- Längsrichtung
    const topSpeed = effMaxSpeed * (this.nitroActive ? nitroTop : 1);
    const brakePower = spec.brake * perf.brakeMul;
    let accel = 0;
    this.braking = false;
    this.reversing = false;

    if (throttle > 0) {
      if (vLong < -0.6) {
        // Bremsassistenz beim Rollen rückwärts.
        accel += brakePower * throttle;
        this.braking = true;
      } else {
        const power = spec.accel * perf.accelMul * (this.nitroActive ? nitroThrust : 1);
        const curve = Math.max(0, 1 - Math.max(vLong, 0) / topSpeed);
        accel += power * throttle * (0.32 + 0.68 * curve);
      }
    }
    if (brake > 0) {
      if (vLong > 0.6) {
        // Bremsassistenz: kräftig verzögern, kein sofortiges Umkehren.
        accel -= brakePower * brake;
        this.braking = true;
      } else {
        this.reversing = true;
        const reverseFrac = clamp(Math.abs(Math.min(vLong, 0)) / spec.reverseSpeed, 0, 1);
        accel -= spec.accel * perf.accelMul * 0.55 * brake * (1 - reverseFrac);
      }
    }
    if (handbrake) {
      accel -= Math.sign(vLong) * brakePower * 0.22;
      if (vLong > 0.6) this.braking = true;
    }

    // Rollwiderstand (konstant) bremst bis auf 0, plus geschwindigkeitsabhängige Dämpfung.
    const prevLong = vLong;
    let nextLong = vLong + accel * safeDt;
    const dragLoss = spec.drag * Math.abs(nextLong) * safeDt;
    if (throttle === 0 && brake === 0) {
      nextLong = moveToward(nextLong, 0, (spec.rolling + spec.drag * Math.abs(nextLong)) * safeDt);
    } else {
      nextLong = moveToward(nextLong, 0, dragLoss);
    }
    if (prevLong > 0 && nextLong < 0 && brake === 0) nextLong = 0;
    if (prevLong < 0 && nextLong > 0 && throttle === 0) nextLong = 0;
    if (handbrake && throttle === 0 && ((prevLong > 0 && nextLong < 0) || (prevLong < 0 && nextLong > 0))) {
      nextLong = 0;
    }
    nextLong = clamp(nextLong, -spec.reverseSpeed, effMaxSpeed * (this.nitroActive ? Math.max(1.16, nitroTop) : 1.16));
    this.lastAccel = (nextLong - vLong) / safeDt;
    vLong = nextLong;

    // ---------------------------------------------------------- Querrichtung / Drift
    let gripRate = spec.grip * perf.gripMul;
    if (handbrake) gripRate *= 0.2;
    // Bei sehr niedrigem Tempo stabilisieren (kein Rutschen im Stand).
    if (absLong < 1.2) gripRate = Math.max(gripRate, spec.grip * perf.gripMul * 3);
    vLat *= Math.exp(-gripRate * safeDt);
    vLat = clamp(vLat, -26, 26);

    // ---------------------------------------------------------- Gieren
    let yawRate = 0;
    if (absLong > 0.45) {
      let yawGain = 1;
      if (handbrake && absLong > 3) {
        yawGain = 1.4 * spec.driftFactor;
      } else {
        yawGain = 1 + clamp(Math.abs(vLat) / 26, 0, 0.3) * (spec.driftFactor - 1);
      }
      yawRate = -(vLong / spec.wheelBase) * Math.tan(this.steer) * yawGain;
      // Querbeschleunigungsgrenze: mit Handbremse darf das Heck weiter ausbrechen.
      const maxYaw = handbrake ? 2.1 : clamp((13.5 * perf.steerMul) / Math.max(absLong, 1), 0, 2.4 * perf.steerMul);
      yawRate = clamp(yawRate, -maxYaw, maxYaw);
    }
    this.heading += yawRate * safeDt;
    // Heading auf [-PI, PI] halten (stabil für Interpolation/Tests).
    if (this.heading > Math.PI) this.heading -= Math.PI * 2;
    if (this.heading < -Math.PI) this.heading += Math.PI * 2;

    // Weltgeschwindigkeit mit der ALTEN Blickrichtung zusammensetzen: die Drehung des
    // Fahrzeugs erzeugt dadurch Quergeschwindigkeit (vLat), die der Grip abbaut → Drift.
    this.vx = sinH * vLong + -cosH * vLat;
    this.vz = cosH * vLong + sinH * vLat;
    const nSin = Math.sin(this.heading);
    const nCos = Math.cos(this.heading);

    // Geschwindigkeitsbegrenzung (Sicherheitsnetz).
    const maxAllowed = effMaxSpeed * Math.max(1.2, nitroTop);
    const speedSq = this.vx * this.vx + this.vz * this.vz;
    if (speedSq > maxAllowed * maxAllowed) {
      const scale = maxAllowed / Math.sqrt(speedSq);
      this.vx *= scale;
      this.vz *= scale;
    }

    // ---------------------------------------------------------- Position + Kollision
    this.x += this.vx * safeDt;
    this.z += this.vz * safeDt;
    this.resolveCollisions(colliders);

    // ---------------------------------------------------------- Abgeleitete Werte
    this.vLong = this.vx * nSin + this.vz * nCos;
    this.vLat = this.vx * -nCos + this.vz * nSin;
    this.speed = Math.hypot(this.vx, this.vz);
    const lateralSlip = clamp(Math.abs(this.vLat) / 9, 0, 1);
    const handbrakeSlip = handbrake && this.speed > 5 ? 0.35 : 0;
    this.slip = clamp(lateralSlip + handbrakeSlip, 0, 1);
    this.drifting =
      !this.destroyed && this.speed > 5 && (Math.abs(this.vLat) > 2.2 || (handbrake && this.speed > 7));
  }

  /** Schaden von außen (z. B. Waffen). Löst bei 0 HP die Explosion aus. */
  applyDamage(amount: number): void {
    if (this.destroyed || !Number.isFinite(amount) || amount <= 0) return;
    this.health = Math.max(0, this.health - amount);
    if (this.health <= 0) {
      this.detonate();
    }
  }

  private detonate(): void {
    this.destroyed = true;
    this.nitroActive = false;
    this.braking = false;
    this.drifting = false;
    this.slip = 0;
    this.vx *= 0.15;
    this.vz *= 0.15;
  }

  private resolveCollisions(colliders: readonly ColliderBox[]): void {
    if (colliders.length === 0) return;
    const spec = this.spec;
    const radius = spec.halfWidth + 0.18;
    const offset = spec.wheelBase * FRONT_CIRCLE_OFFSET_FACTOR;
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);

    // Drei Kollisionskreise (vorne, Mitte, hinten): mit nur zwei Kreisen blieben dünne
    // Pfosten/Laternen zwischen den Kreisen „hängen“ und das Auto war rückwärts festgefahren.
    for (let c = -1; c <= 1; c += 1) {
      for (let i = 0; i < colliders.length; i += 1) {
        // Kreiszentrum jeweils aus der AKTUELLEN Position berechnen: sonst würden mehrere
        // Kreise desselben Fahrzeugs denselben Box-Überlapp mit veralteten Koordinaten
        // mehrfach vollständig hinausschieben (Auto wird über die Box katapultiert).
        const cx = this.x + fx * offset * c;
        const cz = this.z + fz * offset * c;
        const box = colliders[i]!;
        if (cx + radius < box.minX || cx - radius > box.maxX || cz + radius < box.minZ || cz - radius > box.maxZ) {
          continue;
        }
        // Nächster Punkt auf der Box zum Kreiszentrum.
        const nearestX = clamp(cx, box.minX, box.maxX);
        const nearestZ = clamp(cz, box.minZ, box.maxZ);
        const dx = cx - nearestX;
        const dz = cz - nearestZ;
        const dist = Math.hypot(dx, dz);
        let nx: number;
        let nz: number;
        let penetration: number;
        if (dist < 0.0001) {
          // Kreiszentrum liegt in der Box: über die kleinste Seite hinausdrücken.
          const left = cx - box.minX;
          const right = box.maxX - cx;
          const top = cz - box.minZ;
          const bottom = box.maxZ - cz;
          const min = Math.min(left, right, top, bottom);
          if (min === left) {
            nx = -1;
            nz = 0;
            penetration = left + radius;
          } else if (min === right) {
            nx = 1;
            nz = 0;
            penetration = right + radius;
          } else if (min === top) {
            nx = 0;
            nz = -1;
            penetration = top + radius;
          } else {
            nx = 0;
            nz = 1;
            penetration = bottom + radius;
          }
        } else {
          nx = dx / dist;
          nz = dz / dist;
          penetration = radius - dist;
        }
        // Push für beide Kreise auf die Fahrzeugmitte übertragen.
        this.x += nx * penetration;
        this.z += nz * penetration;
        // Geschwindigkeit in Normalenrichtung entfernen (leicht abprallend).
        const vn = this.vx * nx + this.vz * nz;
        if (vn < 0) {
          const strength = -vn;
          this.vx -= vn * nx * 1.12;
          this.vz -= vn * nz * 1.12;
          // Seitliche Reibung an der Wand.
          this.vx *= 0.985;
          this.vz *= 0.985;
          if (strength > IMPACT_MIN_SPEED && this.collisionCooldown <= 0 && !this.destroyed) {
            this.collisionCooldown = 0.28;
            // Aufprallschaden: Faktor 1,5 statt 2,4, max. 36 statt 55. Ein Volltreffer bei
            // 100 km/h kostet ~30 HP (vorher ~55), leichte Rempler ~2–4 HP. So überlebt man
            // ein Rennen mit 1–2 Fehlern, ohne dass Unfälle harmlos werden.
            const damage = clamp((strength - 2) * 1.5 * (spec.mass / 1400), 0, 36);
            this.health = Math.max(0, this.health - damage);
            const impact: VehicleImpact = {
              x: cx - nx * radius,
              z: cz - nz * radius,
              nx,
              nz,
              strength,
              damage,
            };
            this.impacts.push(impact);
            if (this.health <= 0) {
              this.detonate();
            }
          }
        }
      }
    }
  }
}

/** Reine Hilfsfunktion: Drehzahl aus Geschwindigkeit und Gang (für Motor/Audio). */
export function computeRpm(
  speed: number,
  maxSpeed: number,
  gearCount: number,
  throttle: number,
  idleRpm = 850,
  redlineRpm = 6800,
): { rpm: number; gear: number } {
  const ratio = clamp(Math.abs(speed) / Math.max(1, maxSpeed), 0, 1.1);
  const gearFloat = Math.min(gearCount - 1, Math.floor(ratio * gearCount));
  const inGear = clamp(ratio * gearCount - gearFloat, 0, 1);
  const load = clamp(throttle, 0, 1);
  const rpm = idleRpm + inGear * (redlineRpm - idleRpm) * (0.82 + load * 0.18) + load * 250;
  return { rpm, gear: gearFloat + 1 };
}
