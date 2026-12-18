/** Reine Hilfsfunktionen für analoge Joystick-Eingaben (testbar ohne DOM). */

export interface StickVector {
  /** Rechts positiv (-1..1). */
  x: number;
  /** Vorwärts/oben positiv (-1..1). */
  y: number;
  /** Auslenkung 0..1 (Länge des Vektors, auf 1 begrenzt). */
  magnitude: number;
}

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function clampSigned(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

/**
 * Wandelt eine rohe Zeiger-Auslenkung in Bildschirm-Pixeln (dx rechts, dy unten)
 * in einen analogen Vektor um: x = rechts (+), y = vorwärts/oben (+).
 */
export function normalizeStick(dx: number, dy: number, maxDistance: number): StickVector {
  const max = Math.max(1e-6, maxDistance);
  const dist = Math.hypot(dx, dy);
  const scale = dist > max ? max / dist : 1;
  const rawX = clampSigned((dx * scale) / max);
  const rawY = clampSigned((-dy * scale) / max);
  return { x: rawX === 0 ? 0 : rawX, y: rawY === 0 ? 0 : rawY, magnitude: Math.min(1, dist / max) };
}

/** Kleine Auslenkungen um die Mitte ignorieren und den Rest wieder auf 0..1 strecken. */
export function applyDeadzone(value: number, deadzone = 0.08): number {
  const v = clampSigned(value);
  const abs = Math.abs(v);
  if (abs <= deadzone) return 0;
  const scaled = (abs - deadzone) / (1 - deadzone);
  return Math.sign(v) * scaled;
}

/**
 * Lenkkennlinie: kleine Auslenkung lenkt sanft, große gibt vollen Einschlag.
 * Bei sehr niedrigem Tempo (Rangieren) ist die Kennlinie direkter (mehr Einschlag),
 * bei hohem Tempo feiner.
 */
export function shapeSteerInput(x: number, speedFrac = 0): number {
  const v = clampSigned(x);
  if (v === 0) return 0;
  const t = clamp01(speedFrac);
  const exponent = 1.15 + (1.65 - 1.15) * t;
  return Math.sign(v) * Math.pow(Math.abs(v), exponent);
}

/** Gas-/Bremskennlinie des Joysticks: dosierbar, sanft bei kleiner Auslenkung. */
export function shapeTriggerInput(value: number): number {
  const v = clamp01(Math.abs(value));
  if (v === 0) return 0;
  return Math.pow(v, 1.2);
}

/**
 * Joystick-Modus: analog = volle Auslenkung, digital = wie ein D-Pad (nur 0 / ±1 ab Schwelle).
 */
export function applyJoystickMode(
  x: number,
  y: number,
  mode: 'analog' | 'digital',
  threshold = 0.45,
): { x: number; y: number } {
  const sx = clampSigned(x);
  const sy = clampSigned(y);
  if (mode !== 'digital') return { x: sx, y: sy };
  return {
    x: Math.abs(sx) >= threshold ? Math.sign(sx) : 0,
    y: Math.abs(sy) >= threshold ? Math.sign(sy) : 0,
  };
}

export interface PlayerMoveInput {
  x: number;
  z: number;
  /** Joystick weit ausgelenkt → Sprint möglich. */
  sprint: boolean;
}

/** Voll ausgelenkter Joystick (mindestens 92 %) sprintet wie bisher nach vorn. */
export const SPRINT_STICK_THRESHOLD = 0.92;

/**
 * Kombiniert digitale Tastatur-/Button-Eingaben (je -1, 0, +1) mit dem analogen
 * Joystick zu einer Bewegung. Betrag < 1 bedeutet langsameres Gehen.
 */
export function combinePlayerMove(
  keyX: number,
  keyZ: number,
  stickX: number,
  stickY: number,
  joystickMode: 'analog' | 'digital' = 'analog',
): PlayerMoveInput {
  const stick = applyJoystickMode(stickX, stickY, joystickMode);
  let x = keyX + stick.x;
  let z = keyZ + stick.y;
  const len = Math.hypot(x, z);
  if (len > 1) {
    x /= len;
    z /= len;
  }
  const stickMagnitude = Math.min(1, Math.hypot(stickX, stickY));
  return { x, z, sprint: stickMagnitude >= SPRINT_STICK_THRESHOLD };
}
