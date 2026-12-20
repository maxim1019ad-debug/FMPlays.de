import {
  applyDeadzone,
  applyJoystickMode,
  clamp01,
  clampSigned,
  shapeSteerInput,
  shapeTriggerInput,
} from '../core/analogInput';
import type { JoystickMode, SteeringSensitivity } from '../save/SaveManager';
import type { VehicleInputState } from './VehiclePhysics';

export interface RawDrivingInput {
  /** Gas-Knopf oder Taste W (digital, wie bisher). */
  forward: boolean;
  /** Brems-/Rückwärts-Knopf oder Taste S (digital, wie bisher). */
  backward: boolean;
  left: boolean;
  right: boolean;
  /** Analoger Joystick: x rechts (+), y vorwärts (+), jeweils -1..1. */
  stickX: number;
  stickY: number;
  handbrake: boolean;
  nitro: boolean;
}

const STICK_DEADZONE = 0.08;
/** Zeitkonstante (s): Lenkung folgt dem Zielwert weich (v8.7: weicher). */
const STEER_ATTACK_TAU = 0.15;
/** Zeitkonstante (s): Loslassen / Gegenlenken federt sanft zur Mitte zurück. */
const STEER_RELEASE_TAU = 0.22;
/** Zeitkonstante (s): Gas/Bremse werden weich aufgebaut (kein ruckartiger Start). */
const TRIGGER_TAU = 0.13;
/** Bremse spricht etwas direkter an als das Gas, damit Bremsen spürbar bleibt. */
const BRAKE_TAU = 0.08;

/**
 * Verarbeitet die Fahrzeug-Eingabe auf Eingabe-Ebene:
 * - Tastatur/Knöpfe bleiben digital (voller Wert).
 * - Joystick liefert analoge Lenkung und dosierbares Gas/Bremse.
 * - Lenkung und dosiertes Gas werden zeitlich geglättet; voller Digitalwert
 *   bleibt sofort 1 (kein verändertes Anfahrverhalten bei Vollgas).
 * - Bei sehr niedrigem Tempo gibt die Lenkkennlinie etwas mehr Einschlag.
 * Die Physik-Balance in VehiclePhysics bleibt unverändert.
 */
export class DrivingInputProcessor {
  private steerValue = 0;
  private throttleValue = 0;
  private brakeValue = 0;
  private sensitivity: SteeringSensitivity = 'normal';
  private joystickMode: JoystickMode = 'analog';
  private readonly out: VehicleInputState = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };

  get steer(): number {
    return this.steerValue;
  }

  get throttle(): number {
    return this.throttleValue;
  }

  get brake(): number {
    return this.brakeValue;
  }

  /** Lenk-Empfindlichkeit: sanft (niedrig), normal oder direkt (hoch). */
  setSensitivity(sensitivity: SteeringSensitivity): void {
    this.sensitivity = sensitivity;
  }

  getSensitivity(): SteeringSensitivity {
    return this.sensitivity;
  }

  /** Joystick analog (dosiert) oder digital (D-Pad-Verhalten). */
  setJoystickMode(mode: JoystickMode): void {
    this.joystickMode = mode;
  }

  getJoystickMode(): JoystickMode {
    return this.joystickMode;
  }

  reset(): void {
    this.steerValue = 0;
    this.throttleValue = 0;
    this.brakeValue = 0;
    this.out.throttle = 0;
    this.out.brake = 0;
    this.out.steer = 0;
    this.out.handbrake = false;
    this.out.nitro = false;
  }

  update(dt: number, raw: RawDrivingInput, speed = 0, maxSpeed = 1): VehicleInputState {
    const step = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
    const rawStick = applyJoystickMode(
      applyDeadzone(raw.stickX, STICK_DEADZONE),
      applyDeadzone(raw.stickY, STICK_DEADZONE),
      this.joystickMode,
    );
    const stickX = rawStick.x;
    const stickY = rawStick.y;

    // Lenkung: Joystick analog geformt, Tastatur digital (-1/0/+1). Ungenutzt → 0.
    const keySteer = (raw.right ? 1 : 0) - (raw.left ? 1 : 0);
    const speedFrac = maxSpeed > 0 ? clamp01(speed / maxSpeed) : 0;
    const sensitivityScale =
      this.sensitivity === 'low' ? 0.72 : this.sensitivity === 'high' ? 1.25 : 1;
    const steerTarget = clampSigned(
      shapeSteerInput(stickX, speedFrac) * sensitivityScale + keySteer * sensitivityScale,
    );
    const steerTau = steerTarget === 0 || Math.sign(steerTarget) !== Math.sign(this.steerValue)
      ? STEER_RELEASE_TAU
      : STEER_ATTACK_TAU;
    this.steerValue = approach(this.steerValue, steerTarget, steerTau, step);
    if (Math.abs(this.steerValue) < 0.002) this.steerValue = 0;

    // Gas/Bremse: Tastatur/Knopf liefern voll (wie bisher), Joystick dosiert.
    let throttleTarget = raw.forward && !raw.backward ? 1 : 0;
    let brakeTarget = raw.backward && !raw.forward ? 1 : 0;
    if (stickY > 0) throttleTarget = Math.max(throttleTarget, shapeTriggerInput(stickY));
    else if (stickY < 0) brakeTarget = Math.max(brakeTarget, shapeTriggerInput(-stickY));
    // Gegenläufige Quellen (z. B. Gas-Knopf + Joystick nach unten) heben sich teilweise auf.
    const cancel = Math.min(throttleTarget, brakeTarget);
    throttleTarget -= cancel;
    brakeTarget -= cancel;
    // Voller Digitalwert schaltet die Gegenrichtung sofort ab (Bremsen wie bisher knackig).
    if (throttleTarget >= 0.999) this.brakeValue = 0;
    if (brakeTarget >= 0.999) this.throttleValue = 0;

    // Auch Tastatur/Knöpfe bauen Gas und Bremse weich auf (kein Durchdrehen bei jedem Start).
    this.throttleValue = smoothTrigger(this.throttleValue, throttleTarget, step, TRIGGER_TAU);
    this.brakeValue = smoothTrigger(this.brakeValue, brakeTarget, step, BRAKE_TAU);

    this.out.throttle = this.throttleValue;
    this.out.brake = this.brakeValue;
    this.out.steer = this.steerValue;
    this.out.handbrake = raw.handbrake;
    this.out.nitro = raw.nitro;
    return this.out;
  }
}

function approach(current: number, target: number, tau: number, dt: number): number {
  if (dt <= 0 || tau <= 0) return current;
  const factor = 1 - Math.exp(-dt / tau);
  return current + (target - current) * factor;
}

function smoothTrigger(current: number, target: number, dt: number, tau: number): number {
  const next = approach(current, target, tau, dt);
  if (target <= 0.001 && next < 0.002) return 0;
  if (target >= 0.999 && next > 0.998) return 1;
  return next;
}
