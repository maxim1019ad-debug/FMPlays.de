import type { VehicleInput } from '../sim/physics.ts';

export interface TouchButtonState {
  gas: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
}

export interface DriveInputHandlers {
  onToggleMenu: () => void;
  onCamera: () => void;
  onReset: () => void;
  onGarage?: () => void;
  /** E: Autohaus öffnen (nur in der Nähe). */
  onInteract?: () => void;
}

const DRIVE_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

/** Sammelt Tastatur, Touch-Knöpfe und optionale Neigung zu einer Fahrzeug-Eingabe. */
export class DriveInput {
  readonly keys = new Set<string>();
  readonly touch: TouchButtonState = { gas: false, brake: false, left: false, right: false, handbrake: false };
  tiltEnabled = false;
  tiltRaw = 0;
  private tiltSmoothed = 0;
  private steerSmoothed = 0;
  /** Zeit für einen vollen Lenkeinschlag von Anschlag zu Anschlag in Sekunden (Tastatur). */
  static readonly STEER_TIME = 0.25;

  setKey(code: string, down: boolean): void {
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }

  setTouch(button: keyof TouchButtonState, down: boolean): void {
    this.touch[button] = down;
  }

  reset(): void {
    this.keys.clear();
    this.steerSmoothed = 0;
    this.tiltSmoothed = 0;
    this.touch.gas = false;
    this.touch.brake = false;
    this.touch.left = false;
    this.touch.right = false;
    this.touch.handbrake = false;
  }

  /** Aktuelle Eingabe für die Physik. Wird pro Bild einmal aufgerufen. */
  read(dt: number): VehicleInput {
    const k = this.keys;
    const throttle = k.has('KeyW') || k.has('ArrowUp') || this.touch.gas ? 1 : 0;
    const brake = k.has('KeyS') || k.has('ArrowDown') || this.touch.brake ? 1 : 0;
    const handbrake = k.has('Space') || this.touch.handbrake;
    const left = k.has('KeyA') || k.has('ArrowLeft') || this.touch.left ? 1 : 0;
    const right = k.has('KeyD') || k.has('ArrowRight') || this.touch.right ? 1 : 0;
    let steer = right - left;
    // Lenkwinkel läuft in etwa 0,25 s auf den Zielwert: gehaltene Taste lenkt sauber statt schlagartig.
    if (!this.tiltEnabled) {
      const target = Math.max(-1, Math.min(1, steer));
      const maxDelta = (dt / DriveInput.STEER_TIME) * (target === 0 ? 1.6 : 1);
      this.steerSmoothed += Math.max(-maxDelta, Math.min(maxDelta, target - this.steerSmoothed));
      if (Math.abs(this.steerSmoothed) < 0.01 && target === 0) this.steerSmoothed = 0;
      steer = this.steerSmoothed;
    }
    if (this.tiltEnabled) {
      const target = this.tiltRaw;
      const rate = Math.min(1, dt * 6);
      this.tiltSmoothed += (target - this.tiltSmoothed) * rate;
      const tilt = Math.abs(this.tiltSmoothed) < 0.06 ? 0 : Math.max(-1, Math.min(1, this.tiltSmoothed));
      steer = Math.max(-1, Math.min(1, steer + tilt));
    } else {
      this.tiltSmoothed = 0;
    }
    return { throttle, brake, steer, handbrake };
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function attachDriveKeyboard(input: DriveInput, handlers: DriveInputHandlers): () => void {
  const handleDown = (event: KeyboardEvent) => {
    if (isTypingTarget(event.target)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (DRIVE_CODES.has(event.code)) {
      event.preventDefault();
      input.setKey(event.code, true);
      return;
    }
    if (event.repeat) return;
    if (event.code === 'Escape' || event.code === 'KeyP') {
      event.preventDefault();
      handlers.onToggleMenu();
    } else if (event.code === 'KeyC') {
      handlers.onCamera();
    } else if (event.code === 'KeyR') {
      handlers.onReset();
    } else if (event.code === 'KeyG') {
      handlers.onGarage?.();
    } else if (event.code === 'KeyE') {
      handlers.onInteract?.();
    }
  };
  const handleUp = (event: KeyboardEvent) => {
    if (DRIVE_CODES.has(event.code)) {
      input.setKey(event.code, false);
    }
  };
  const handleBlur = () => input.reset();
  window.addEventListener('keydown', handleDown);
  window.addEventListener('keyup', handleUp);
  window.addEventListener('blur', handleBlur);
  return () => {
    window.removeEventListener('keydown', handleDown);
    window.removeEventListener('keyup', handleUp);
    window.removeEventListener('blur', handleBlur);
  };
}

/** Prüft, ob das Gerät Neigungssteuerung anbieten kann. */
export function tiltAvailable(): boolean {
  return typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
}

interface OrientationEventWithPermission extends DeviceOrientationEvent {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

/** Fragt am Handy (iOS) die Neigungs-Erlaubnis an. */
export async function requestTiltPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return false;
  const ctor = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<'granted' | 'denied'> };
  if (typeof ctor.requestPermission === 'function') {
    try {
      const result = await ctor.requestPermission();
      return result === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}

/** Rechnet die Gerätehaltung in einen Lenkwert (-1 links bis +1 rechts) um. */
export function orientationToSteer(beta: number | null, gamma: number | null, screenAngle: number): number {
  const b = typeof beta === 'number' && Number.isFinite(beta) ? beta : 0;
  const g = typeof gamma === 'number' && Number.isFinite(gamma) ? gamma : 0;
  const angle = ((screenAngle % 360) + 360) % 360;
  let raw: number;
  if (angle === 90) raw = b;
  else if (angle === 270) raw = -b;
  else raw = g;
  const dead = 3;
  const abs = Math.abs(raw);
  if (abs <= dead) return 0;
  const value = Math.sign(raw) * Math.min(1, (abs - dead) / 20);
  return value;
}

export function attachTilt(input: DriveInput): () => void {
  const handle = (event: DeviceOrientationEvent) => {
    if (!input.tiltEnabled) return;
    const angle = typeof screen !== 'undefined' && screen.orientation ? screen.orientation.angle : 0;
    input.tiltRaw = orientationToSteer(event.beta as number | null, event.gamma as number | null, angle);
  };
  window.addEventListener('deviceorientation', handle);
  return () => window.removeEventListener('deviceorientation', handle);
}

export type { OrientationEventWithPermission };
