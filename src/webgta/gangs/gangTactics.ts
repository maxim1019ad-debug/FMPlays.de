import { segmentBlocked, type WorldBox } from '../player/collision.ts';

/**
 * Reine Taktik-Regeln für Bandenmitglieder (ohne Three/DOM, testbar):
 * - Feuerstöße mit Pause statt Dauerfeuer
 * - Deckung hinter Mauern/Autos suchen (Fläche vom Spieler abgewandt)
 * - Vorrücken, wenn der Spieler nachlädt
 * - Verstärkung rufen statt einzeln reinzulaufen
 * - Auf Low/Touch nur wenige Schützen gleichzeitig
 */
export interface GangBurstState {
  shots: number;
  pauseTimer: number;
}

export const GANG_BURST_SHOTS = 3;
export const GANG_BURST_PAUSE_MIN = 1.5;
export const GANG_BURST_PAUSE_VAR = 0.8;
/** Zwischen zwei Schüssen eines Feuerstoßes (Sekunden). */
export const GANG_BURST_SHOT_GAP = 0.42;
/** Schadensfaktor pro Schuss im Feuerstoß (gleiche Gesamtlast wie vorher). */
export const GANG_BURST_DAMAGE_MUL = 0.6;

export function gangMayFire(state: GangBurstState, hasLineOfSight: boolean): boolean {
  if (!hasLineOfSight) return false;
  return state.pauseTimer <= 0 && state.shots < GANG_BURST_SHOTS;
}

export function registerGangShot(state: GangBurstState, random: () => number = Math.random): void {
  state.shots += 1;
  if (state.shots >= GANG_BURST_SHOTS) {
    state.shots = 0;
    state.pauseTimer = GANG_BURST_PAUSE_MIN + random() * GANG_BURST_PAUSE_VAR;
  }
}

export function tickGangBurst(state: GangBurstState, dt: number): void {
  if (state.pauseTimer > 0) state.pauseTimer = Math.max(0, state.pauseTimer - Math.max(0, dt));
}

/** Wie viele Bandenmitglieder gleichzeitig schießen dürfen (Low/Touch: 2, sonst 3). */
export function maxGangShooters(lowQuality: boolean): number {
  return lowQuality ? 2 : 3;
}

/** Lädt der Spieler nach, rücken die Angreifer vor (Deckung kurz verlassen)? */
export function gangShouldAdvanceOnReload(
  dist: number,
  preferredDistance: number,
  playerReloading: boolean,
): boolean {
  if (!playerReloading) return false;
  return Number.isFinite(dist) && dist > preferredDistance * 0.5 && dist < 30;
}

/** Verstärkung rufen, wenn nur noch wenige Angreifer stehen und die Abklingzeit abgelaufen ist. */
export function shouldCallGangBackup(aliveAttackers: number, maxAttackers: number, cooldown: number): boolean {
  if (aliveAttackers < 1) return false;
  if (aliveAttackers >= maxAttackers) return false;
  return cooldown <= 0;
}

export interface CoverSpot {
  x: number;
  z: number;
  /** Index der Box in der übergebenen Liste. */
  boxIndex: number;
}

/**
 * Sucht die nächste Deckung für ein Mitglied bei (x, z) gegen Bedrohung (threatX, threatZ).
 * Gültig ist eine Box, die hoch genug ist und zwischen Kandidat und Bedrohung liegt.
 * Der Kandidat steht auf der Fläche, die vom Spieler abgewandt ist (plus Körperradius).
 */
export function findCoverSpot(
  boxes: readonly WorldBox[],
  x: number,
  z: number,
  feetY: number,
  threatX: number,
  threatZ: number,
  maxDist = 14,
  radius = 0.5,
  minHeight = 0.8,
): CoverSpot | null {
  let best: CoverSpot | null = null;
  let bestDist = Infinity;
  const gap = radius + 0.1;
  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i]!;
    if (box.maxY < feetY + minHeight) continue;
    if (box.minY > feetY + 1.5) continue;
    if (box.maxY - box.minY < minHeight) continue;
    const cx = (box.minX + box.maxX) * 0.5;
    const cz = (box.minZ + box.maxZ) * 0.5;
    const boxToMember = Math.hypot(x - cx, z - cz);
    if (boxToMember > maxDist) continue;
    if (box.maxX < x - maxDist || box.minX > x + maxDist) continue;
    if (box.maxZ < z - maxDist || box.minZ > z + maxDist) continue;
    const faces: ReadonlyArray<[nx: number, nz: number, faceX: number, faceZ: number, axis: 'x' | 'z']> = [
      [1, 0, box.maxX, 0, 'x'],
      [-1, 0, box.minX, 0, 'x'],
      [0, 1, 0, box.maxZ, 'z'],
      [0, -1, 0, box.minZ, 'z'],
    ];
    for (const [nx, nz, faceX, faceZ, axis] of faces) {
      // Fläche zeigt vom Spieler weg? (Normale zeigt zum Kandidaten, also vom Spieler weg)
      const toThreatX = threatX - (axis === 'x' ? faceX : cx);
      const toThreatZ = threatZ - (axis === 'z' ? faceZ : cz);
      if (nx * toThreatX + nz * toThreatZ >= -0.2) continue;
      // Kandidat auf der Fläche, möglichst nah an der Position des Mitglieds.
      const px = axis === 'x' ? faceX + nx * gap : Math.min(box.maxX - 0.2, Math.max(box.minX + 0.2, x));
      const pz = axis === 'z' ? faceZ + nz * gap : Math.min(box.maxZ - 0.2, Math.max(box.minZ + 0.2, z));
      const d = Math.hypot(px - x, pz - z);
      if (d >= bestDist) continue;
      // Sichtlinie Kandidat → Bedrohung muss durch die Box blockiert sein.
      if (!segmentBlocked(px, feetY + 1.2, pz, threatX, feetY + 1.2, threatZ, [box], 0.05)) continue;
      bestDist = d;
      best = { x: px, z: pz, boxIndex: i };
    }
  }
  return best;
}
