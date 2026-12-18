import { rayBoxes, type WorldBox } from '../player/collision';
import type { CarCameraMode, CarCameraRecenter } from '../save/SaveManager';

/**
 * Reine Kamera-Rechenhelfer (ohne Three/DOM) – direkt testbar.
 * Enthalten: Spring-Arm-Abstand, FOV/Tempo, Rückzentrierung, Shake,
 * Ziel-Zoom und die Touch-Blickzone (rechte Bildschirmhälfte).
 */

export const CAMERA_BASE_FOV = 62;
export const CAMERA_SPRING_MARGIN = 0.35;
export const CAMERA_MIN_ARM = 0.8;

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/** Kamera-Zyklus am Handy/PC: Nah → Mittel → Fern → Ego → Kino → Nah. */
export const CAR_CAMERA_CYCLE: readonly CarCameraMode[] = [
  'near',
  'medium',
  'far',
  'ego',
  'cinematic',
];

/** Nächste Fahrzeug-Kamera im Zyklus. */
export function nextCarCameraMode(mode: CarCameraMode): CarCameraMode {
  const index = CAR_CAMERA_CYCLE.indexOf(mode);
  if (index < 0) return 'medium';
  return CAR_CAMERA_CYCLE[(index + 1) % CAR_CAMERA_CYCLE.length]!;
}

/** Faktor der Rückzentrierung: Aus 0 / Niedrig 0,5 / Normal 1 / Stark 1,6. */
export function recenterStrengthFactor(strength: CarCameraRecenter): number {
  if (strength === 'off') return 0;
  if (strength === 'low') return 0.5;
  if (strength === 'high') return 1.6;
  return 1;
}

/** Ziel-FOV beim Fahren: steigt mit Tempo und Nitro. */
export function driveFovTarget(baseFov: number, speed: number, maxSpeed: number, nitro = false): number {
  const frac = Math.max(0, Math.min(1.2, speed / Math.max(1, maxSpeed)));
  return baseFov + frac * 6.5 + (nitro ? 8 : 0);
}

/** Ziel-FOV zu Fuß beim Zielen inkl. Zoom (Scharfschütze: z. B. 4× = 15,5°). */
export function aimFovTarget(baseFov: number, zoom: number): number {
  const z = Number.isFinite(zoom) && zoom > 1 ? zoom : 1;
  if (z > 1.5) return Math.max(8, baseFov / z);
  return baseFov - 14 * z;
}

/**
 * Spring-Arm: erlaubter Abstand vom Zielpunkt entlang der Kamera-Richtung,
 * ohne in eine Wand/Gebäude-Box zu ragen (Ray-AABB).
 */
export function springArmDistance(
  pivot: Vec3Like,
  dir: Vec3Like,
  desiredDistance: number,
  boxes: readonly WorldBox[],
  margin = CAMERA_SPRING_MARGIN,
  minDistance = CAMERA_MIN_ARM,
): number {
  const desired = Math.max(minDistance, desiredDistance);
  if (boxes.length === 0) return desired;
  const hit = rayBoxes(
    pivot.x,
    pivot.y,
    pivot.z,
    dir.x,
    dir.y,
    dir.z,
    boxes,
    desired + margin,
  );
  if (!Number.isFinite(hit)) return desired;
  return Math.max(minDistance, Math.min(desired, hit - margin));
}

/** Wie stark die Kamera pro Sekunde hinter das Auto zurückdreht (0 = aus). */
export function recenterRate(dt: number, speed: number, strengthFactor: number): number {
  if (strengthFactor <= 0 || speed <= 2) return 0;
  const speedScale = Math.max(0.25, Math.min(1.4, speed / 10));
  return 1 - Math.exp(-Math.max(0, dt) * speedScale * strengthFactor);
}

/** Wendet die Rückzentrierung auf den gewünschten Azimut an. */
export function recenterAzimuth(
  azimuth: number,
  behind: number,
  dt: number,
  speed: number,
  strengthFactor: number,
): number {
  const rate = recenterRate(dt, speed, strengthFactor) * 0.9;
  if (rate <= 0) return azimuth;
  let diff = (behind - azimuth) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return azimuth + diff * rate;
}

/** Shake-Stärke in Metern: leichtes Wackeln bei Tempo plus kurzer Unfall-Impuls. */
export function shakeIntensity(speed: number, maxSpeed: number, impact: number): number {
  const frac = Math.max(0, Math.min(1.2, speed / Math.max(1, maxSpeed)));
  const speedShake = frac * frac * 0.035;
  const impactShake = Math.max(0, Math.min(1.5, impact)) * 0.22;
  return speedShake + impactShake;
}

/** Deterministischer, weicher Kamera-Shake-Offset (Meter). */
export function shakeOffset(intensity: number, time: number, seed = 0): Vec3Like {
  if (intensity <= 0) return { x: 0, y: 0, z: 0 };
  return {
    x: Math.sin(time * 37.1 + seed) * intensity,
    y: Math.sin(time * 53.7 + seed * 1.7) * intensity * 0.8,
    z: Math.cos(time * 41.3 + seed * 0.6) * intensity * 0.5,
  };
}

/** Touch-Kamera-Wischen nur auf der rechten Bildschirmhälfte (nicht auf Buttons). */
export function isLookTouchZone(clientX: number, viewportWidth: number): boolean {
  if (!Number.isFinite(clientX) || !Number.isFinite(viewportWidth) || viewportWidth <= 0) return false;
  return clientX >= viewportWidth * 0.5;
}
