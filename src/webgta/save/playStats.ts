/** Obergrenze für einen einzelnen Frame-Schritt (m). Größere Sprünge gelten als Teleport/Debug. */
export const MAX_TRAVEL_STEP_M = 60;

/**
 * Zurückgelegte Distanz zwischen zwei Frames in Metern.
 * Erster Frame (prev = null), ungültige Werte und Teleports (zu großer Sprung) zählen 0.
 */
export function travelDelta(prevX: number | null, prevZ: number | null, x: number, z: number): number {
  if (prevX === null || prevZ === null) return 0;
  if (!Number.isFinite(prevX) || !Number.isFinite(prevZ) || !Number.isFinite(x) || !Number.isFinite(z)) return 0;
  const dist = Math.hypot(x - prevX, z - prevZ);
  return dist <= MAX_TRAVEL_STEP_M ? dist : 0;
}

/** Aktive Spielzeit für einen Frame in Sekunden (nur positive, endliche Werte). */
export function activePlayTimeDelta(dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  return Math.min(dt, 1);
}
