import type { VehicleInput } from '../sim/physics.ts';


export type KeyboardAction = 'gas' | 'brake' | 'left' | 'right' | 'handbrake' | 'shiftUp' | 'shiftDown' | 'reverse' | 'neutral' | 'drive' | 'reset' | 'camera';
export type ControllerAction = 'shiftUp' | 'shiftDown' | 'reverse' | 'drive' | 'camera';

export interface ControlBindings {
  keyboard: Record<KeyboardAction, string>;
  controller: Record<ControllerAction, string>;
}

export const BINDINGS_STORAGE_KEY = 'fmplays_vollgas_bindings_v1';

export const DEFAULT_BINDINGS: ControlBindings = {
  keyboard: {
    gas: 'KeyW',
    brake: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    handbrake: 'Space',
    shiftUp: 'KeyX',
    shiftDown: 'KeyZ',
    reverse: 'KeyR',
    neutral: 'KeyN',
    drive: 'KeyD',
    reset: 'KeyT',
    camera: 'KeyC',
  },
  controller: { shiftUp: '5', shiftDown: '4', reverse: '1', drive: '12', camera: '8' },
};

/** Laedt die Tastenbelegung aus localStorage und ergaenzt fehlende Felder mit den Vorgaben. */
export function loadBindings(): ControlBindings {
  const out: ControlBindings = { keyboard: { ...DEFAULT_BINDINGS.keyboard }, controller: { ...DEFAULT_BINDINGS.controller } };
  if (typeof window === 'undefined') return out;
  try {
    const raw = window.localStorage.getItem(BINDINGS_STORAGE_KEY);
    if (!raw) return out;
    const parsed = JSON.parse(raw) as Partial<ControlBindings>;
    if (parsed.keyboard && typeof parsed.keyboard === 'object') {
      for (const key of Object.keys(out.keyboard) as KeyboardAction[]) {
        if (typeof parsed.keyboard[key] === 'string' && parsed.keyboard[key]) out.keyboard[key] = parsed.keyboard[key]!;
      }
    }
    if (parsed.controller && typeof parsed.controller === 'object') {
      for (const key of Object.keys(out.controller) as ControllerAction[]) {
        if (typeof parsed.controller[key] === 'string' && parsed.controller[key]) out.controller[key] = parsed.controller[key]!;
      }
    }
  } catch {
    // kaputte Speicherung: Vorgaben nutzen
  }
  return out;
}

export function saveBindings(bindings: ControlBindings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BINDINGS_STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    // Speicher voll oder gesperrt: Belegung gilt trotzdem fuer diese Sitzung
  }
}

/** Anzeigename fuer eine Tastaturtaste (z. B. KeyW -> W, Space -> Leertaste). */
export function keyLabel(code: string): string {
  if (code === 'Space') return 'Leertaste';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code === 'ArrowUp' ? 'Pfeil hoch' : code === 'ArrowDown' ? 'Pfeil runter' : code === 'ArrowLeft' ? 'Pfeil links' : 'Pfeil rechts';
  if (code === 'ShiftLeft') return 'Umschalttaste links';
  if (code === 'ShiftRight') return 'Umschalttaste rechts';
  if (code === 'Comma') return ',';
  if (code === 'Period') return '.';
  return code;
}

export function controllerLabel(value: string): string {
  const names: Record<string, string> = { '0': 'A / Kreuz', '1': 'B / Kreis', '2': 'X / Quadrat', '3': 'Y / Dreieck', '4': 'LB / L1', '5': 'RB / R1', '6': 'LT / L2', '7': 'RT / R2', '8': 'Zurück / View (Kamera)', '9': 'Start / Menü', '12': 'Steuerkreuz hoch', '13': 'Steuerkreuz runter' };
  return names[value] ?? `Taste ${value}`;
}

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
  /** Gangwahl: 'D' Automatik, -1 R, 0 N, 1..6 manueller Gang. */
  gearSelector: number | 'D' = 'D';
  bindings: ControlBindings = loadBindings();
  /** Aktuelles Tempo in km/h, vom Spiel gesetzt (fuer D-Taste im Stand). */
  speedKmh = 0;
  private tiltSmoothed = 0;
  private steerSmoothed = 0;
  private prevPad: boolean[] = [];
  private padCameraPending = false;
  private padShiftPending: Array<1 | -1 | 'R' | 'D'> = [];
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
    this.padCameraPending = false;
    this.padShiftPending = [];
    this.steerSmoothed = 0;
    this.tiltSmoothed = 0;
    this.touch.gas = false;
    this.touch.brake = false;
    this.touch.left = false;
    this.touch.right = false;
    this.touch.handbrake = false;
  }

  /** Aeendert die Tastenbelegung sofort und speichert sie. */
  setBindings(next: ControlBindings): void {
    this.bindings = { keyboard: { ...next.keyboard }, controller: { ...next.controller } };
  }

  /** Waehlt einen Gang direkt: -1 R, 0 N, 'D' Automatik, 1..6 manuell. */
  selectGear(selector: number | 'D'): void {
    this.gearSelector = selector;
  }

  /** Schaltet manuell eins hoch oder runter (Tastatur/Controller). */
  shiftManual(direction: 1 | -1): void {
    const current = typeof this.gearSelector === 'number' && this.gearSelector > 0 ? this.gearSelector : direction > 0 ? 1 : 1;
    const next = Math.max(1, Math.min(6, current + direction));
    this.gearSelector = next;
  }

  /** Liest Gamepad/Controller (Standardbelegung: RT Gas, LT Bremse, Stick lenken, LB/RB schalten, B rueckwaerts). */
  private pollGamepad(): { gas: boolean; brake: boolean; steer: number; handbrake: boolean } | null {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return null;
    let pad: Gamepad | null = null;
    try {
      const pads = navigator.getGamepads();
      for (const p of pads) if (p && p.connected) { pad = p; break; }
    } catch {
      return null;
    }
    if (!pad) return null;
    const btn = (i: number) => Boolean(pad!.buttons[i]?.pressed);
    const val = (i: number) => pad!.buttons[i]?.value ?? 0;
    const c = this.bindings.controller;
    const pressed = (v: string) => btn(Number(v));
    const edge = (v: string) => {
      const idx = Number(v);
      const down = pressed(v);
      const was = this.prevPad[idx] ?? false;
      this.prevPad[idx] = down;
      return down && !was;
    };
    if (edge(c.shiftUp)) this.padShiftPending.push(1);
    if (edge(c.shiftDown)) this.padShiftPending.push(-1);
    if (edge(c.reverse)) this.padShiftPending.push('R');
    if (edge(c.drive)) this.padShiftPending.push('D');
    if (edge(c.camera ?? '8')) this.padCameraPending = true;
    const axis = pad.axes[0] ?? 0;
    const steer = Math.abs(axis) > 0.12 ? Math.max(-1, Math.min(1, axis)) : 0;
    const gas = val(7) > 0.15 || btn(0);
    const brake = val(6) > 0.15 || btn(2);
    return { gas, brake, steer, handbrake: btn(3) };
  }

  /** Einmaliger Tastendruck am Gamepad: Kamera wechseln (v1.17). */
  consumePadCamera(): boolean {
    const v = this.padCameraPending;
    this.padCameraPending = false;
    return v;
  }

  /** Aktuelle Eingabe für die Physik. Wird pro Bild einmal aufgerufen. */
  read(dt: number): VehicleInput {
    const k = this.keys;
    const b = this.bindings.keyboard;
    const pad = this.pollGamepad();
    for (const action of this.padShiftPending) {
      if (action === 1 || action === -1) this.shiftManual(action);
      else if (action === 'R') this.selectGear(-1);
      else this.selectGear('D');
    }
    this.padShiftPending = [];
    // Eingaben fuer Gas und Bremse sind streng getrennt; sie waehlen nie einen Gang.
    const throttle = k.has(b.gas) || k.has('ArrowUp') || this.touch.gas || Boolean(pad?.gas) ? 1 : 0;
    const brake = k.has(b.brake) || k.has('ArrowDown') || this.touch.brake || Boolean(pad?.brake) ? 1 : 0;
    const handbrake = k.has(b.handbrake) || this.touch.handbrake || Boolean(pad?.handbrake);
    const left = k.has(b.left) || k.has('ArrowLeft') || this.touch.left ? 1 : 0;
    const right = k.has(b.right) || k.has('ArrowRight') || this.touch.right ? 1 : 0;
    let steer = right - left;
    if (pad && pad.steer !== 0) steer = pad.steer;
    // Lenkwinkel läuft in etwa 0,25 s auf den Zielwert: gehaltene Taste lenkt sauber statt schlagartig.
    if (!this.tiltEnabled && !(pad && pad.steer !== 0)) {
      const target = Math.max(-1, Math.min(1, steer));
      const maxDelta = (dt / DriveInput.STEER_TIME) * (target === 0 ? 1.6 : 1);
      this.steerSmoothed += Math.max(-maxDelta, Math.min(maxDelta, target - this.steerSmoothed));
      if (Math.abs(this.steerSmoothed) < 0.01 && target === 0) this.steerSmoothed = 0;
      steer = this.steerSmoothed;
    } else if (pad && pad.steer !== 0) {
      this.steerSmoothed = steer;
    }
    if (this.tiltEnabled) {
      const target = this.tiltRaw;
      this.tiltSmoothed += (target - this.tiltSmoothed) * Math.min(1, dt * 6);
      steer = Math.max(-1, Math.min(1, this.tiltSmoothed + steerSmoothedTilt(this.tiltSmoothed)));
    }
    return {
      throttle,
      brake,
      steer,
      handbrake,
      gearSelector: this.gearSelector,
    };
  }
}

/** Hilfsfunktion: Neigung liefert bereits -1..1, kein zusaetzlicher Ausschlag. */
function steerSmoothedTilt(value: number): number {
  return 0;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/** Alle Tasten, die als Fahrtasten gelten und im Spiel nicht die Seite scrollen. */
function driveCodes(input: DriveInput): Set<string> {
  const b = input.bindings.keyboard;
  return new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
    b.gas, b.brake, b.left, b.right, b.handbrake, b.shiftUp, b.shiftDown, b.reverse, b.neutral, b.drive,
    'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'Numpad5', 'Numpad6',
  ]);
}

/** Tastenbelegung aendern: nimmt die naechste gedrueckte Taste fuer eine Aktion auf. */
export function captureNextKey(onCapture: (code: string) => void): () => void {
  const handler = (event: KeyboardEvent) => {
    if (event.code === 'Escape') { window.removeEventListener('keydown', handler, true); return; }
    event.preventDefault();
    event.stopPropagation();
    window.removeEventListener('keydown', handler, true);
    onCapture(event.code);
  };
  window.addEventListener('keydown', handler, true);
  return () => window.removeEventListener('keydown', handler, true);
}

export function attachDriveKeyboard(input: DriveInput, handlers: DriveInputHandlers): () => void {
  const handleDown = (event: KeyboardEvent) => {
    if (isTypingTarget(event.target)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const b = input.bindings.keyboard;
    const digit = /^(?:Digit|Numpad)([1-6])$/.exec(event.code);
    if (driveCodes(input).has(event.code)) {
      event.preventDefault();
      input.setKey(event.code, true);
      if (!event.repeat) {
        if (digit) input.selectGear(Number(digit[1]));
        else if (event.code === b.reverse) input.selectGear(-1);
        else if (event.code === b.neutral) input.selectGear(0);
        else if (event.code === b.drive) {
          // D ist auch Lenkung rechts: Fahrstufe D nur im Stand, F immer.
          if (input.speedKmh < 4) input.selectGear('D');
        } else if (event.code === b.shiftUp) input.shiftManual(1);
        else if (event.code === b.shiftDown) input.shiftManual(-1);
      }
      return;
    }
    if (event.repeat) return;
    if (event.code === 'Escape' || event.code === 'KeyP') {
      event.preventDefault();
      handlers.onToggleMenu();
    } else if (event.code === b.camera) {
      handlers.onCamera();
    } else if (event.code === b.reset) {
      handlers.onReset();
    } else if (event.code === 'KeyG') {
      handlers.onGarage?.();
    } else if (event.code === 'KeyE') {
      handlers.onInteract?.();
    }
  };
  const handleUp = (event: KeyboardEvent) => {
    if (driveCodes(input).has(event.code)) {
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
