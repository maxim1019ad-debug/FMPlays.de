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

/** Schaden eines Polizei-Drive-by-Schusses (leicht, damit es auf dem Handy fair bleibt). */
export function carDriveByDamage(random: () => number = Math.random): number {
  return 2 + random() * 3;
}

/** Wie viele Beamte gleichzeitig schießen dürfen (Touch/low fair: 2, sonst 3). */
export function maxSimultaneousShooters(preset = 'high'): number {
  return preset === 'low' ? 2 : 3;
}

/** Rückt ein Beamter vor, während der Spieler nachlädt? (nimmt die Pause weg) */
export function shouldAdvanceOnReload(dist: number, playerReloading: boolean): boolean {
  return playerReloading && Number.isFinite(dist) && dist > 2 && dist <= 28;
}

/**
 * Ruft die Polizei Verstärkung, statt einzeln reinzulaufen? Erst ab 2 Sternen, wenn
 * mindestens ein Beamter zu Fuß aktiv ist, noch keine Backup-Streife unterwegs ist
 * und die Abklingzeit abgelaufen ist.
 */
export function shouldCallPoliceBackup(
  level: number,
  activeOfficers: number,
  backupCarActive: boolean,
  cooldown: number,
): boolean {
  if (level < 2) return false;
  if (activeOfficers < 1) return false;
  if (backupCarActive) return false;
  return cooldown <= 0;
}

// ------------------------------------------------------------ SWAT: Deckung & Gruppen-Vorstoß

/** Dauer einer Phase im Gruppen-Vorstoß (Sekunden): Deckung und Vorgehen wechseln sich ab. */
export const SWAT_BOUND_SECONDS = 4;
/** Abstand eines SWAT-Beamten hinter einem Auto (Deckung). */
export const SWAT_COVER_RADIUS = 2.9;

/**
 * Rückt Beamter `index` in dieser Phase vor? Gerade/ungerade wechseln sich ab, alle
 * SWAT_BOUND_SECONDS dreht die Phase: ein Teil der Gruppe rückt vor, der andere gibt Deckung.
 */
export function swatAdvancing(index: number, time: number): boolean {
  const safeTime = Number.isFinite(time) ? Math.max(0, time) : 0;
  const phase = Math.floor(safeTime / SWAT_BOUND_SECONDS);
  return ((Math.round(index) + phase) % 2 + 2) % 2 === 0;
}

/** Deckungspunkt auf der vom Ziel abgewandten Seite eines Autos. */
export function swatCoverPoint(
  officerX: number,
  officerZ: number,
  targetX: number,
  targetZ: number,
  carX: number,
  carZ: number,
  radius = SWAT_COVER_RADIUS,
): { x: number; z: number } {
  void officerX;
  void officerZ;
  const dx = carX - targetX;
  const dz = carZ - targetZ;
  const len = Math.hypot(dx, dz);
  if (len < 0.001) return { x: carX + radius, z: carZ };
  return { x: carX + (dx / len) * radius, z: carZ + (dz / len) * radius };
}

export interface SwatCoverCar {
  x: number;
  z: number;
}

/**
 * Wählt das nächste Auto als Deckung (Index) oder -1. Bevorzugt Autos, die zwischen
 * Beamten und Ziel liegen (Deckungspunkt näher am Beamten als das Ziel).
 */
export function pickSwatCoverCar(
  officerX: number,
  officerZ: number,
  targetX: number,
  targetZ: number,
  cars: readonly SwatCoverCar[],
  maxDist = 18,
): number {
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < cars.length; i += 1) {
    const car = cars[i]!;
    const d = Math.hypot(car.x - officerX, car.z - officerZ);
    if (d > maxDist) continue;
    const cover = swatCoverPoint(officerX, officerZ, targetX, targetZ, car.x, car.z);
    const coverToOfficer = Math.hypot(cover.x - officerX, cover.z - officerZ);
    const coverToTarget = Math.hypot(cover.x - targetX, cover.z - targetZ);
    const carToTarget = Math.hypot(car.x - targetX, car.z - targetZ);
    // Auto soll nicht schon hinter dem Ziel stehen: Deckungspunkt muss weiter weg sein.
    if (coverToTarget < carToTarget - 0.5) continue;
    const score = coverToOfficer + Math.max(0, d - 10) * 0.5;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}
