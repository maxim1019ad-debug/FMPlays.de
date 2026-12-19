/**
 * Reine Rechnung für den Schadensindikator (Richtungspfeil im HUD):
 * Winkel des Angreifers relativ zur Spielerblickrichtung (Bildschirm oben = Blickrichtung).
 */
export function relativeDamageAngle(
  sourceX: number,
  sourceZ: number,
  playerX: number,
  playerZ: number,
  playerHeading: number,
): number | null {
  const dx = sourceX - playerX;
  const dz = sourceZ - playerZ;
  if (dx * dx + dz * dz <= 0.01) return null;
  const worldAngle = Math.atan2(dx, dz);
  return worldAngle - playerHeading;
}

/** Stärke der Schadens-Vignette 0,25..0,9 aus der Schadenshöhe. */
export function damageFlashStrength(amount: number): number {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return Math.max(0.25, Math.min(0.9, 0.3 + safe / 60));
}
