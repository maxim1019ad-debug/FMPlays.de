import type { PlayerInput } from '../shared/types.ts';

const FORWARD_KEYS = ['KeyW', 'ArrowUp'];
const BACK_KEYS = ['KeyS', 'ArrowDown'];
const LEFT_KEYS = ['KeyA', 'ArrowLeft'];
const RIGHT_KEYS = ['KeyD', 'ArrowRight'];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Sammelt alle Eingaben: Tastatur, Joystick (Handy) und Blick-Zug (Maus/Finger).
 * Läuft ohne DOM und ist damit testbar.
 */
export class InputState {
  private readonly pressed = new Set<string>();
  private joyForward = 0;
  private joyRight = 0;
  private lookDx = 0;
  private lookDy = 0;

  setKey(code: string, down: boolean): void {
    if (down) this.pressed.add(code);
    else this.pressed.delete(code);
  }

  isPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  clearKeys(): void {
    this.pressed.clear();
  }

  /** Joystick-Werte: right -1..1, forward -1..1 (oben = vorwärts). */
  setJoystick(right: number, forward: number): void {
    this.joyRight = clamp(right, -1, 1);
    this.joyForward = clamp(forward, -1, 1);
  }

  resetJoystick(): void {
    this.joyRight = 0;
    this.joyForward = 0;
  }

  addLook(dx: number, dy: number): void {
    this.lookDx += dx;
    this.lookDy += dy;
  }

  /** Gibt den angesammelten Blick-Zug zurück und setzt ihn zurück. */
  consumeLook(): { dx: number; dy: number } {
    const result = { dx: this.lookDx, dy: this.lookDy };
    this.lookDx = 0;
    this.lookDy = 0;
    return result;
  }

  /** Aktuelle Bewegungsrichtung aus Tasten und Joystick, Länge höchstens 1. */
  readMove(): PlayerInput {
    const keyForward = Number(FORWARD_KEYS.some((k) => this.pressed.has(k))) - Number(BACK_KEYS.some((k) => this.pressed.has(k)));
    const keyRight = Number(RIGHT_KEYS.some((k) => this.pressed.has(k))) - Number(LEFT_KEYS.some((k) => this.pressed.has(k)));
    let forward = clamp(keyForward + this.joyForward, -1, 1);
    let right = clamp(keyRight + this.joyRight, -1, 1);
    const length = Math.hypot(forward, right);
    if (length > 1) {
      forward /= length;
      right /= length;
    }
    return { forward, right };
  }

  /** Setzt alles zurück (z. B. wenn das Fenster den Fokus verliert). */
  reset(): void {
    this.pressed.clear();
    this.resetJoystick();
    this.consumeLook();
  }
}
