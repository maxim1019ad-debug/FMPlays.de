import { DEFAULT_BINDINGS, INPUT_ACTIONS, type InputAction } from '../core/InputManager';

/**
 * Reine Einstellungs-Logik für die Anpassung an schwache Geräte und
 * Barrierefreiheit (ab v8.5). Ohne DOM/Three – direkt testbar.
 * Alte Spielstände bekommen fehlende Felder additiv als Standardwert.
 */

export type FpsLimit = '30' | '60' | 'off';
export const FPS_LIMITS: readonly FpsLimit[] = ['30', '60', 'off'];
export const DEFAULT_FPS_LIMIT: FpsLimit = '60';

export const FOV_MIN = 60;
export const FOV_MAX = 100;
export const DEFAULT_FOV = 62;

export const BRIGHTNESS_MIN = 0.7;
export const BRIGHTNESS_MAX = 1.4;
export const DEFAULT_BRIGHTNESS = 1;

export const MOUSE_SENSITIVITY_MIN = 0.5;
export const MOUSE_SENSITIVITY_MAX = 2;
export const DEFAULT_MOUSE_SENSITIVITY = 1;
export const TOUCH_SENSITIVITY_MIN = 0.5;
export const TOUCH_SENSITIVITY_MAX = 2;
export const DEFAULT_TOUCH_SENSITIVITY = 1;

export const TOUCH_BUTTON_SCALE_MIN = 0.75;
export const TOUCH_BUTTON_SCALE_MAX = 1.5;
export const DEFAULT_TOUCH_BUTTON_SCALE = 1;
export const TOUCH_BUTTON_OFFSET_MAX = 120;
export const DEFAULT_TOUCH_BUTTON_OFFSET = 0;

export const SUBTITLE_SCALE_MIN = 0.8;
export const SUBTITLE_SCALE_MAX = 1.6;
export const DEFAULT_SUBTITLE_SCALE = 1;

export const HUD_SCALE_MIN = 0.75;
export const HUD_SCALE_MAX = 1.5;
export const DEFAULT_HUD_SCALE = 1;

export const KEY_BINDINGS_MAX_CODES = 4;
export const KEY_CODE_MAX_LENGTH = 32;

export type KeyBindingMap = Partial<Record<InputAction, string[]>>;

/** Beschriftungen der frei belegbaren Tastatur-Aktionen (Menü). */
export const KEY_ACTION_LABELS: Readonly<Record<InputAction, string>> = {
  forward: 'Vorwärts / Gas',
  backward: 'Rückwärts / Bremse',
  left: 'Links / Lenken',
  right: 'Rechts / Lenken',
  sprint: 'Sprint',
  jump: 'Springen',
  crouch: 'Ducken / Tauchen',
  interact: 'Interagieren / Mission',
  enterVehicle: 'Fahrzeug ein- / aussteigen',
  handbrake: 'Handbremse',
  nitro: 'Nitro',
  reload: 'Nachladen',
  fire: 'Schießen',
  aim: 'Zielen',
  horn: 'Hupe',
  nextWeapon: 'Waffe wechseln',
  weapon1: 'Waffe 1',
  weapon2: 'Waffe 2',
  weapon3: 'Waffe 3',
  weapon4: 'Waffe 4',
  cameraView: 'Kamera umschalten',
  cover: 'Deckung',
  heal: 'Medkit',
  parachute: 'Fallschirm',
  vehicleAction: 'Sonderfunktion im Auto',
  weaponWheel: 'Waffenrad',
  dodge: 'Ausweichen',
  flashlight: 'Taschenlampe',
  nightVision: 'Nachtsicht',
  pause: 'Pause',
};

export const KEY_BINDABLE_ACTIONS: readonly InputAction[] = INPUT_ACTIONS;

function clampValue(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function isValidFpsLimit(value: unknown): value is FpsLimit {
  return value === '30' || value === '60' || value === 'off';
}

/** Bildratenlimit als Zahlenwert für die Spielschleife (0 = unbegrenzt). */
export function fpsLimitValue(limit: FpsLimit | undefined): number {
  if (limit === '30') return 30;
  if (limit === 'off') return 0;
  return 60;
}

export function clampFov(value: unknown, fallback = DEFAULT_FOV): number {
  return Math.round(clampValue(value, fallback, FOV_MIN, FOV_MAX));
}

export function clampBrightness(value: unknown, fallback = DEFAULT_BRIGHTNESS): number {
  return Math.round(clampValue(value, fallback, BRIGHTNESS_MIN, BRIGHTNESS_MAX) * 100) / 100;
}

export function clampMouseSensitivity(value: unknown, fallback = DEFAULT_MOUSE_SENSITIVITY): number {
  return Math.round(clampValue(value, fallback, MOUSE_SENSITIVITY_MIN, MOUSE_SENSITIVITY_MAX) * 100) / 100;
}

export function clampTouchSensitivity(value: unknown, fallback = DEFAULT_TOUCH_SENSITIVITY): number {
  return Math.round(clampValue(value, fallback, TOUCH_SENSITIVITY_MIN, TOUCH_SENSITIVITY_MAX) * 100) / 100;
}

export function clampTouchButtonScale(value: unknown, fallback = DEFAULT_TOUCH_BUTTON_SCALE): number {
  return Math.round(clampValue(value, fallback, TOUCH_BUTTON_SCALE_MIN, TOUCH_BUTTON_SCALE_MAX) * 100) / 100;
}

export function clampTouchButtonOffset(value: unknown, fallback = DEFAULT_TOUCH_BUTTON_OFFSET): number {
  return Math.round(clampValue(value, fallback, 0, TOUCH_BUTTON_OFFSET_MAX));
}

export function clampSubtitleScale(value: unknown, fallback = DEFAULT_SUBTITLE_SCALE): number {
  return Math.round(clampValue(value, fallback, SUBTITLE_SCALE_MIN, SUBTITLE_SCALE_MAX) * 100) / 100;
}

/** HUD-Skalierung 0,75..1,5 (für CSS-Variable --wg-hud-scale). */
export function clampHudScale(value: unknown, fallback = DEFAULT_HUD_SCALE): number {
  return Math.round(clampValue(value, fallback, HUD_SCALE_MIN, HUD_SCALE_MAX) * 100) / 100;
}

/** CSS-Wert der HUD-Skalierung. */
export function hudScaleCss(value: unknown): string {
  return String(clampHudScale(value));
}

/**
 * Bereinigt eine eigene Tastaturbelegung: nur bekannte Aktionen, gültige Codes,
 * höchstens 4 Tasten je Aktion. Leere Einträge fallen auf die Standardbelegung zurück.
 */
export function sanitizeKeyBindings(raw: unknown): KeyBindingMap {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const record = raw as Record<string, unknown>;
  const out: KeyBindingMap = {};
  for (const action of INPUT_ACTIONS) {
    const value = record[action];
    const codes: string[] = [];
    const list = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
    for (const item of list) {
      if (typeof item !== 'string') continue;
      const code = item.trim().slice(0, KEY_CODE_MAX_LENGTH);
      if (!code || !/^[A-Za-z0-9_]+$/.test(code)) continue;
      if (!codes.includes(code)) codes.push(code);
      if (codes.length >= KEY_BINDINGS_MAX_CODES) break;
    }
    if (codes.length > 0) out[action] = codes;
  }
  return out;
}

/** Vollständige Belegung: eigene Tasten überschreiben die Standardwerte je Aktion. */
export function resolveKeyBindings(custom: KeyBindingMap | undefined): Record<InputAction, string[]> {
  const clean = sanitizeKeyBindings(custom);
  const result = {} as Record<InputAction, string[]>;
  for (const action of INPUT_ACTIONS) {
    const override = clean[action];
    result[action] = override && override.length > 0 ? [...override] : [...DEFAULT_BINDINGS[action]];
  }
  return result;
}

/** Setzt eine Aktion auf einen neuen Code (ersetzt die bisherigen Tasten der Aktion). */
export function withKeyBinding(
  current: KeyBindingMap | undefined,
  action: InputAction,
  code: string,
): KeyBindingMap {
  const clean = sanitizeKeyBindings(current);
  const single = sanitizeKeyBindings({ [action]: [code] })[action];
  if (!single) return clean;
  clean[action] = single;
  return clean;
}

/** Lesbare Beschriftung eines Tastencodes für die Belegungsliste. */
export function formatKeyCode(code: string): string {
  if (!code) return '—';
  if (code.startsWith('Mouse')) {
    const button = code.slice(5);
    if (button === '0') return 'Linksklick';
    if (button === '1') return 'Mittelklick';
    if (button === '2') return 'Rechtsklick';
    return `Maus ${button}`;
  }
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  const labels: Readonly<Record<string, string>> = {
    Space: 'Leertaste',
    ShiftLeft: 'Shift L',
    ShiftRight: 'Shift R',
    ControlLeft: 'Strg L',
    ControlRight: 'Strg R',
    AltLeft: 'Alt L',
    AltRight: 'Alt R',
    Tab: 'Tab',
    Escape: 'Esc',
    Enter: 'Enter',
    Backspace: 'Backspace',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    CapsLock: 'Feststell',
  };
  return labels[code] ?? code;
}

/** Alle Tasten einer Aktion als Text, z. B. „W / ↑“. */
export function formatKeyBinding(codes: readonly string[] | undefined): string {
  if (!codes || codes.length === 0) return '—';
  return codes.map(formatKeyCode).join(' / ');
}
