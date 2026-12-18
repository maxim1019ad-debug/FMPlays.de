/** Eingabe-Aktionen der Spielsteuerung (Tastatur, Maus, später Touch). */
export type InputAction =
  | 'forward'
  | 'backward'
  | 'left'
  | 'right'
  | 'sprint'
  | 'jump'
  | 'crouch'
  | 'interact'
  | 'enterVehicle'
  | 'handbrake'
  | 'reload'
  | 'fire'
  | 'aim'
  | 'horn'
  | 'nextWeapon'
  | 'weapon1'
  | 'weapon2'
  | 'weapon3'
  | 'weapon4'
  | 'pause';

/** Standardbelegung: KeyboardEvent.code bzw. Mouse-Button-Namen. */
export const DEFAULT_BINDINGS: Readonly<Record<InputAction, readonly string[]>> = {
  forward: ['KeyW', 'ArrowUp'],
  backward: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  jump: ['Space'],
  crouch: ['KeyC', 'ControlLeft'],
  interact: ['KeyE'],
  enterVehicle: ['KeyF'],
  handbrake: ['Space'],
  reload: ['KeyR'],
  fire: ['Mouse0'],
  aim: ['Mouse2'],
  horn: ['KeyH'],
  nextWeapon: ['KeyQ'],
  weapon1: ['Digit1'],
  weapon2: ['Digit2'],
  weapon3: ['Digit3'],
  weapon4: ['Digit4'],
  pause: ['Escape', 'KeyP'],
};

export const INPUT_ACTIONS = Object.keys(DEFAULT_BINDINGS) as InputAction[];

export type BindingMap = Partial<Record<InputAction, readonly string[]>>;

/** Reine Hilfsfunktion: welche Aktionen sind einem Code zugeordnet? (testbar ohne DOM) */
export function actionsForCode(code: string, bindings: BindingMap = DEFAULT_BINDINGS): InputAction[] {
  const result: InputAction[] = [];
  for (const action of INPUT_ACTIONS) {
    const codes = bindings[action] ?? DEFAULT_BINDINGS[action];
    if (codes.includes(code)) result.push(action);
  }
  return result;
}

export interface InputManagerOptions {
  bindings?: BindingMap;
  /** Maus-Empfindlichkeit in Radiant pro Pixel (wird von der Kamera genutzt). */
  mouseSensitivity?: number;
  /** Element, auf dem Pointer-Lock angefordert wird. */
  pointerLockElement?: HTMLElement | null;
  preventDefaultKeys?: boolean;
}

interface MouseDelta {
  x: number;
  y: number;
}

/**
 * Erfasst Tastatur und Maus und übersetzt sie in Aktionen.
 * `wasPressed` gilt nur bis zum nächsten `endFrame()` (am Ende des Render-Frames).
 */
export class InputManager {
  private readonly target: EventTarget;
  private readonly bindings: Record<InputAction, Set<string>>;
  private readonly downCodes = new Set<string>();
  private readonly pressedCodes = new Set<string>();
  private readonly releasedCodes = new Set<string>();
  private readonly downActions = new Set<InputAction>();
  private readonly pressedActions = new Set<InputAction>();
  private readonly releasedActions = new Set<InputAction>();
  private readonly mouseDelta: MouseDelta = { x: 0, y: 0 };
  private wheelDelta = 0;
  private enabled = true;
  private pointerLocked = false;
  private rightMouseDown = false;
  private disposed = false;
  private _mouseSensitivity: number;
  private pointerLockElement: HTMLElement | null;
  private readonly preventDefaultKeys: boolean;

  private readonly handleKeyDown = (event: Event): void => {
    const e = event as KeyboardEvent;
    if (!this.enabled) return;
    if (e.code === 'Tab') return;
    if (this.preventDefaultKeys && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    this.downCodes.add(e.code);
    this.pressedCodes.add(e.code);
    this.applyActions(e.code, this.pressedActions, this.downActions);
  };

  private readonly handleKeyUp = (event: Event): void => {
    const e = event as KeyboardEvent;
    this.releaseCode(e.code);
  };

  private releaseCode(code: string): void {
    this.downCodes.delete(code);
    this.releasedCodes.add(code);
    for (const action of INPUT_ACTIONS) {
      if (!this.bindings[action].has(code)) continue;
      this.releasedActions.add(action);
      // Aktion nur lösen, wenn keine andere Taste dieser Aktion mehr gedrückt ist.
      let stillHeld = false;
      for (const boundCode of this.bindings[action]) {
        if (this.downCodes.has(boundCode)) {
          stillHeld = true;
          break;
        }
      }
      if (!stillHeld) this.downActions.delete(action);
    }
  }

  private readonly handleMouseDown = (event: Event): void => {
    const e = event as MouseEvent;
    if (!this.enabled) return;
    if (e.button === 2) this.rightMouseDown = true;
    const code = `Mouse${e.button}`;
    this.downCodes.add(code);
    this.pressedCodes.add(code);
    this.applyActions(code, this.pressedActions, this.downActions);
  };

  private readonly handleMouseUp = (event: Event): void => {
    const e = event as MouseEvent;
    if (e.button === 2) this.rightMouseDown = false;
    this.releaseCode(`Mouse${e.button}`);
  };

  private readonly handleMouseMove = (event: Event): void => {
    const e = event as MouseEvent;
    if (!this.enabled) return;
    // Mit Pointer-Lock oder gehaltener rechter Maustaste dreht die Kamera.
    if (!this.pointerLocked && !this.rightMouseDown) return;
    const dx = e.movementX ?? 0;
    const dy = e.movementY ?? 0;
    // Browser-Spikes bei Pointer-Lock-Eintritt begrenzen.
    this.mouseDelta.x += Math.max(-200, Math.min(200, dx));
    this.mouseDelta.y += Math.max(-200, Math.min(200, dy));
  };

  private readonly handleWheel = (event: Event): void => {
    if (!this.enabled) return;
    const e = event as WheelEvent;
    this.wheelDelta += Math.sign(e.deltaY);
  };

  private readonly handleContextMenu = (event: Event): void => {
    if (this.enabled) event.preventDefault();
  };

  private readonly handleBlur = (): void => {
    this.resetState();
  };

  private readonly handleVisibility = (): void => {
    if (typeof document !== 'undefined' && document.hidden) {
      this.resetState();
    }
  };

  private readonly handlePointerLockChange = (): void => {
    if (typeof document === 'undefined') return;
    this.pointerLocked = document.pointerLockElement === this.pointerLockElement;
    if (!this.pointerLocked) {
      this.rightMouseDown = false;
      this.mouseDelta.x = 0;
      this.mouseDelta.y = 0;
    }
  };

  constructor(target: EventTarget | null = typeof window !== 'undefined' ? window : null, options: InputManagerOptions = {}) {
    if (!target) {
      throw new Error('InputManager braucht ein EventTarget (window im Browser).');
    }
    this.target = target;
    this._mouseSensitivity = options.mouseSensitivity ?? 0.0022;
    this.pointerLockElement = options.pointerLockElement ?? null;
    this.preventDefaultKeys = options.preventDefaultKeys ?? true;
    this.bindings = {} as Record<InputAction, Set<string>>;
    for (const action of INPUT_ACTIONS) {
      this.bindings[action] = new Set(options.bindings?.[action] ?? DEFAULT_BINDINGS[action]);
    }
    this.target.addEventListener('keydown', this.handleKeyDown);
    this.target.addEventListener('keyup', this.handleKeyUp);
    this.target.addEventListener('mousedown', this.handleMouseDown);
    this.target.addEventListener('mouseup', this.handleMouseUp);
    this.target.addEventListener('mousemove', this.handleMouseMove);
    this.target.addEventListener('wheel', this.handleWheel, { passive: true });
    this.target.addEventListener('contextmenu', this.handleContextMenu);
    this.target.addEventListener('blur', this.handleBlur);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibility);
      document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    }
  }

  get mouseSensitivity(): number {
    return this._mouseSensitivity;
  }

  set mouseSensitivity(value: number) {
    this._mouseSensitivity = Math.max(0.0002, value);
  }

  get isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  setPointerLockElement(element: HTMLElement | null): void {
    this.pointerLockElement = element;
  }

  /** Sperrt den Mauszeiger (muss aus einer Nutzer-Geste aufgerufen werden). */
  requestPointerLock(): void {
    const element = this.pointerLockElement;
    if (!element || typeof element.requestPointerLock !== 'function') return;
    try {
      const maybePromise = element.requestPointerLock() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          // Browser verweigert Pointer-Lock (z. B. ohne Geste) – Kamera bleibt per Rechtsklick drehbar.
        });
      }
    } catch {
      // Kein Pointer-Lock verfügbar (z. B. iOS) – Kamera bleibt per Drag/Rechtsklick drehbar.
    }
  }

  exitPointerLock(): void {
    if (typeof document !== 'undefined' && document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.resetState();
    }
  }

  isDown(action: InputAction): boolean {
    return this.enabled && this.downActions.has(action);
  }

  wasPressed(action: InputAction): boolean {
    return this.enabled && this.pressedActions.has(action);
  }

  wasReleased(action: InputAction): boolean {
    return this.enabled && this.releasedActions.has(action);
  }

  isCodeDown(code: string): boolean {
    return this.enabled && this.downCodes.has(code);
  }

  /** Liefert das Maus-Delta seit dem letzten Aufruf und setzt es zurück. */
  consumeMouseDelta(): MouseDelta {
    const delta = { x: this.mouseDelta.x, y: this.mouseDelta.y };
    this.mouseDelta.x = 0;
    this.mouseDelta.y = 0;
    return delta;
  }

  /** Liefert das Rad-Delta (−1 / 0 / +1) seit dem letzten Aufruf und setzt es zurück. */
  consumeWheel(): number {
    const value = this.wheelDelta;
    this.wheelDelta = 0;
    return value;
  }

  setBinding(action: InputAction, codes: readonly string[]): void {
    this.bindings[action] = new Set(codes);
  }

  getBindings(): Record<InputAction, string[]> {
    const result = {} as Record<InputAction, string[]>;
    for (const action of INPUT_ACTIONS) {
      result[action] = Array.from(this.bindings[action]);
    }
    return result;
  }

  /** Muss am Ende jedes Render-Frames aufgerufen werden. */
  endFrame(): void {
    this.pressedActions.clear();
    this.releasedActions.clear();
    this.pressedCodes.clear();
    this.releasedCodes.clear();
  }

  /** Setzt alle gedrückten Tasten/Aktionen zurück (Fokusverlust, Menü, Pause). */
  resetState(): void {
    this.downCodes.clear();
    this.downActions.clear();
    this.pressedActions.clear();
    this.releasedActions.clear();
    this.pressedCodes.clear();
    this.releasedCodes.clear();
    this.mouseDelta.x = 0;
    this.mouseDelta.y = 0;
    this.wheelDelta = 0;
    this.rightMouseDown = false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.target.removeEventListener('keydown', this.handleKeyDown);
    this.target.removeEventListener('keyup', this.handleKeyUp);
    this.target.removeEventListener('mousedown', this.handleMouseDown);
    this.target.removeEventListener('mouseup', this.handleMouseUp);
    this.target.removeEventListener('mousemove', this.handleMouseMove);
    this.target.removeEventListener('wheel', this.handleWheel);
    this.target.removeEventListener('contextmenu', this.handleContextMenu);
    this.target.removeEventListener('blur', this.handleBlur);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibility);
      document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    }
    this.resetState();
  }

  private applyActions(code: string, pressed: Set<InputAction>, down: Set<InputAction>): void {
    for (const action of INPUT_ACTIONS) {
      if (this.bindings[action].has(code)) {
        pressed.add(action);
        down.add(action);
      }
    }
  }
}
