/**
 * Reine Rechenlogik für die GTA-FM-Touch-Steuerung (Joystick -> Eingaben).
 * Kein DOM, damit die Zuordnung unabhängig von React/Three getestet werden kann.
 */

export interface JoystickVector {
  /** -1..1, positiv = rechts */
  x: number;
  /** -1..1, positiv = oben (Joystick nach vorn) */
  y: number;
  /** 0..1, Länge des Vektors */
  magnitude: number;
  /** false innerhalb der Deadzone */
  active: boolean;
}

export interface TouchDriveInput {
  throttle: number;
  brake: number;
  steer: number;
}

export interface TouchWalkInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
}

export const TOUCH_JOYSTICK_DEADZONE = 0.16;
export const TOUCH_WALK_THRESHOLD = 0.25;
export const TOUCH_SPRINT_MAGNITUDE = 0.9;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Rechnet die Zeigerposition relativ zum Joystick-Mittelpunkt in einen
 * normalisierten Vektor um (auf den Einheitskreis begrenzt).
 */
export function computeJoystickVector(
  deltaX: number,
  deltaY: number,
  maxRadius: number,
  deadzone: number = TOUCH_JOYSTICK_DEADZONE,
): JoystickVector {
  const radius = Math.max(1, finiteOr(maxRadius, 1));
  const dx = finiteOr(deltaX, 0);
  const dy = finiteOr(deltaY, 0);
  let x = dx / radius;
  let y = -dy / radius;
  const length = Math.hypot(x, y);
  if (length > 1) {
    x /= length;
    y /= length;
  }
  const magnitude = Math.min(1, Math.hypot(x, y));
  const zone = clamp(finiteOr(deadzone, TOUCH_JOYSTICK_DEADZONE), 0, 0.9);
  if (magnitude < zone) {
    return { x: 0, y: 0, magnitude: 0, active: false };
  }
  return { x, y, magnitude, active: true };
}

/** Joystick -> Fahrzeug: oben Gas, unten Bremse/Rückwärts, links/rechts lenken. */
export function mapJoystickToDrive(vector: JoystickVector): TouchDriveInput {
  if (!vector.active) return { throttle: 0, brake: 0, steer: 0 };
  return {
    throttle: clamp(vector.y, 0, 1),
    brake: clamp(-vector.y, 0, 1),
    steer: clamp(-vector.x, -1, 1),
  };
}

/** Joystick -> zu Fuß: Richtungen als Tasten, voller Ausschlag sprintet. */
export function mapJoystickToWalk(
  vector: JoystickVector,
  threshold: number = TOUCH_WALK_THRESHOLD,
): TouchWalkInput {
  if (!vector.active) {
    return { forward: false, back: false, left: false, right: false, sprint: false };
  }
  const cut = clamp(finiteOr(threshold, TOUCH_WALK_THRESHOLD), 0.05, 0.9);
  return {
    forward: vector.y > cut,
    back: vector.y < -cut,
    left: vector.x < -cut,
    right: vector.x > cut,
    sprint: vector.magnitude > TOUCH_SPRINT_MAGNITUDE,
  };
}
