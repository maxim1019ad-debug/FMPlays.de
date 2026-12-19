/**
 * Reine Taktik-Regeln für Polizei/Beamte (ohne Three/DOM, testbar):
 * - Feuerpause nach kurzen Feuerstößen (kein Dauerfeuer)
 * - Rauch blockiert Schüsse
 * - Flankieren statt Frontal-Ansturm
 * - Drive-by aus Polizeiautos auf das Spielerfahrzeug
 */
export interface BurstState {
  shots: number;
  pauseTimer: number;
}

export const OFFICER_BURST_SHOTS = 4;
export const OFFICER_BURST_PAUSE_SEC = 2.1;
export const OFFICER_PAUSE_VARIANCE = 0.7;

/** Darf der Beamte in diesem Frame schießen (keine Pause, nicht durch Rauch geblockt)? */
export function officerMayFire(state: BurstState, smokeBlocked: boolean): boolean {
  if (smokeBlocked) return false;
  return state.pauseTimer <= 0 && state.shots < OFFICER_BURST_SHOTS;
}

/** Nach einem Schuss: Feuerstoß hochzählen; danach Pause mit etwas Streuung. */
export function registerOfficerShot(state: BurstState, random: () => number = Math.random): void {
  state.shots += 1;
  if (state.shots >= OFFICER_BURST_SHOTS) {
    state.shots = 0;
    state.pauseTimer = OFFICER_BURST_PAUSE_SEC + random() * OFFICER_PAUSE_VARIANCE;
  }
}

/** Pause-Timer herunterzählen (einmal pro Frame). */
export function tickOfficerBurst(state: BurstState, dt: number): void {
  if (state.pauseTimer > 0) state.pauseTimer = Math.max(0, state.pauseTimer - Math.max(0, dt));
}

/**
 * Flankieren: gibt die Richtung (Weltvektor) für einen Beamten zurück, der das Ziel seitlich
 * umgeht. Index gerade → links, ungerade → rechts. `offset` begrenzt den Quer-Versatz.
 */
export function flankDirection(
  dx: number,
  dz: number,
  index: number,
  dist: number,
  offset = 7,
): { x: number; z: number } {
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  if (dist <= 6) return { x: ux, z: uz };
  const side = index % 2 === 0 ? 1 : -1;
  const perpX = uz * side;
  const perpZ = -ux * side;
  const mag = Math.min(offset, dist * 0.55);
  const tx = dx + perpX * mag;
  const tz = dz + perpZ * mag;
  const tl = Math.hypot(tx, tz) || 1;
  return { x: tx / tl, z: tz / tl };
}

export interface CarDriveByInput {
  level: number;
  onFoot: boolean;
  dist: number;
  carSpeed: number;
  blockedBySmoke: boolean;
  cooldown: number;
}

/** Polizeiauto schießt im Vorbeifahren auf das Spielerfahrzeug (Reaktion auf Drive-by). */
export function shouldCarDriveBy(input: CarDriveByInput): boolean {
  if (input.onFoot) return false;
  if (input.level < 2) return false;
  if (input.blockedBySmoke) return false;
  if (input.cooldown > 0) return false;
  if (input.dist > 18 || input.dist < 3) return false;
  return input.carSpeed > 2.5;
}

/** Schaden eines Polizei-Drive-by-Schusses (leicht, damit es fair bleibt). */
export function carDriveByDamage(random: () => number = Math.random): number {
  return 3 + random() * 3;
}
