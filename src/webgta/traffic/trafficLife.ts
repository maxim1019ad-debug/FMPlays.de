/**
 * Stadtleben-Verkehr (rein rechnerisch, ohne Three/DOM, testbar):
 * - Stoßzeiten (Stau): mehr Autos, langsamer, dichter auffahren.
 * - Ausweichen vor schnellen Autos.
 * - Unfälle/Pannen (liegengebliebene Autos) und Polizei-Ruf.
 * - Zwei wechselnde Baustellen mit Absperrung und Umleitung.
 * - Bushaltestellen mit Ein-/Aussteigern.
 */

/* ------------------------------------------------------------------ Stoßzeiten */

export interface RushHourInfo {
  /** Tatsächlich Stoßzeit (7–9 Uhr oder 16–19 Uhr). */
  rush: boolean;
  /** Faktor für die Autodichte (1 = normal). */
  densityMul: number;
  /** Faktor für das Tempo (1 = normal). */
  speedMul: number;
}

/** Glockenkurve um eine Stoßzeit-Spitze (0 außerhalb, 1 am Peak). */
function rushPeak(hours: number, start: number, end: number): number {
  if (hours <= start || hours >= end) return 0;
  const mid = (start + end) / 2;
  const half = (end - start) / 2;
  const x = Math.abs(hours - mid) / half;
  return Math.max(0, 1 - x * x);
}

/** Stoßzeit-Info für eine Uhrzeit (0..24). */
export function rushHourInfo(hours: number): RushHourInfo {
  const h = ((Number.isFinite(hours) ? hours : 12) % 24 + 24) % 24;
  const morning = rushPeak(h, 6.2, 9.8);
  const evening = rushPeak(h, 15.4, 19.8);
  const peak = Math.max(morning, evening);
  const night = h >= 22 || h < 5.5 ? 1 : 0;
  const densityMul = 1 + peak * 0.36 - night * 0.3;
  const speedMul = 1 - peak * 0.2 - night * 0.03;
  return {
    rush: peak > 0.35,
    densityMul: Math.round(Math.max(0.65, densityMul) * 1000) / 1000,
    speedMul: Math.round(Math.max(0.75, speedMul) * 1000) / 1000,
  };
}

/** Zusätzliche Autos in der Stoßzeit (auf das normale Limit aufgeschlagen). */
export function rushSpawnLimit(baseLimit: number, info: RushHourInfo): number {
  const extra = Math.round(baseLimit * Math.max(0, info.densityMul - 1));
  return Math.max(0, Math.min(52, baseLimit + extra));
}

/** Abstand hinter einem stehenden Auto (Stoßzeit = dichter auffahren = Rückstau). */
export function followingGap(rush: boolean): number {
  return rush ? 0.55 : 0.95;
}

/* ------------------------------------------------------------------ Ausweichen */

export const EVADE_OTHER_MIN_SPEED = 9;
export const EVADE_MAX_RANGE = 26;

export interface EvadeInput {
  /** Abstand vor mir zum anderen Fahrzeug (m). */
  forward: number;
  /** Seitenversatz des anderen Fahrzeugs (m, positiv = rechts). */
  lateral: number;
  /** Annäherungstempo (m/s, positiv = kommt auf mich zu). */
  closingSpeed: number;
  /** Tempo des anderen Fahrzeugs (m/s). */
  otherSpeed: number;
}

export interface EvadeDecision {
  /** Ziel-Seitenversatz in Richtung (−1 links … +1 rechts), 0 = nicht ausweichen. */
  dodge: number;
  /** Stark abbremsen. */
  brake: boolean;
  /** 0..1 (0 = kein Ausweichen). */
  urgency: number;
}

const NO_EVADE: EvadeDecision = { dodge: 0, brake: false, urgency: 0 };

/** Entscheidet, ob ein Fahrer vor einem schnellen Fahrzeug ausweicht oder bremst. */
export function evadeDecision(input: EvadeInput): EvadeDecision {
  const { forward, lateral, closingSpeed, otherSpeed } = input;
  if (!Number.isFinite(forward) || !Number.isFinite(lateral) || !Number.isFinite(closingSpeed)) return NO_EVADE;
  if (forward <= 0 || forward > EVADE_MAX_RANGE) return NO_EVADE;
  if (Math.abs(lateral) > 3.4) return NO_EVADE;
  if (closingSpeed < 2.5) return NO_EVADE;
  if (otherSpeed < EVADE_OTHER_MIN_SPEED && closingSpeed < 6) return NO_EVADE;
  const proximity = 1 - forward / (EVADE_MAX_RANGE + 2);
  const urgency = Math.max(0.25, Math.min(1, ((closingSpeed - 2.5) / 8) * (0.35 + proximity)));
  // Steht das andere Fahrzeug fast direkt vor mir, nach rechts ausweichen;
  // sonst zur Seite weg, auf der es nicht ist.
  const dir = Math.abs(lateral) < 0.6 ? 1 : lateral > 0 ? -1 : 1;
  const dodge = dir * urgency;
  const brake = forward < 6 + closingSpeed * 0.6;
  return { dodge, brake, urgency };
}

/* ------------------------------------------------------------------ Unfälle & Pannen */

/** Prüfintervall für seltene Pannen (s). */
export const BREAKDOWN_CHECK_INTERVAL = 13;
export const MAX_BROKEN_CARS = 3;
export const BROKEN_MIN_SEC = 26;
export const BROKEN_MAX_SEC = 50;

/** Selten: bleibt ein Auto liegen? (Rollwert 0..1) */
export function shouldBreakdown(roll: number, rush: boolean): boolean {
  return roll >= 0 && roll < (rush ? 0.4 : 0.3);
}

/** Wie lange bleibt ein Auto liegen (s)? */
export function breakdownDuration(roll: number): number {
  const r = Math.max(0, Math.min(1, Number.isFinite(roll) ? roll : 0.5));
  return Math.round(BROKEN_MIN_SEC + r * (BROKEN_MAX_SEC - BROKEN_MIN_SEC));
}

/** Zerlegt ein harter Spieler-Rempler das NPC-Auto (liegengeblieben)? */
export function collisionCausesBreakdown(impact: number, roll: number): boolean {
  if (impact < 3.4) return false;
  const chance = Math.min(0.85, 0.2 + impact * 0.05);
  return roll < chance;
}

export interface PoliceAccidentInput {
  /** Tempo des Spielerautos bei der Kollision (m/s). */
  playerSpeed: number;
  /** Aufprallstärke (m/s). */
  impact: number;
}

/** Geschwindigkeitsgrenze, ab der ein Unfall als „zu schnell“ gilt (m/s, ~47 km/h). */
export const ACCIDENT_SPEED_LIMIT = 13;

/** Kommt die Polizei? Nur wenn du zu schnell warst oder jemanden gerammt hast. */
export function shouldPoliceRespond(input: PoliceAccidentInput): boolean {
  if (!Number.isFinite(input.impact) || input.impact < 1.4) return false;
  const speeding = input.playerSpeed > ACCIDENT_SPEED_LIMIT;
  const rammed = input.impact >= 3.2;
  return speeding || rammed;
}

/** Abschleppprämie für ein liegengebliebenes NPC-Auto (5 $ gerundet). */
export function breakdownReward(mass: number): number {
  const m = Number.isFinite(mass) ? Math.max(500, mass) : 1400;
  return Math.round((80 + Math.min(90, m * 0.03)) / 5) * 5;
}

export const TOW_BROKEN_RANGE = 7.5;
export const TOW_HOLD_SEC = 1.4;

/* ------------------------------------------------------------------ Baustellen */

export type ConstructionSiteId = 'kronenallee' | 'palmenallee';

export interface ConstructionSite {
  id: ConstructionSiteId;
  name: string;
  /** 'z' = Nord-Süd-Straße bei x = roadCoord, 'x' = Ost-West-Straße bei z = roadCoord. */
  axis: 'x' | 'z';
  roadCoord: number;
  /** Mitte der Baustelle entlang der Straße (z bzw. x). */
  center: number;
  halfLen: number;
  /** Vorzeichen der gesperrten Straßenseite (Richtung der gesperrten Spuren). */
  side: 1 | -1;
}

/** Zwei Baustellen an Hauptstraßen (je 2 Spuren pro Richtung, eine Richtung gesperrt). */
export const CONSTRUCTION_SITES: readonly ConstructionSite[] = [
  {
    id: 'kronenallee',
    name: 'Kronenallee',
    axis: 'z',
    roadCoord: 0,
    center: -240,
    halfLen: 12,
    side: -1,
  },
  {
    id: 'palmenallee',
    name: 'Palmenallee',
    axis: 'x',
    roadCoord: 160,
    center: 240,
    halfLen: 12,
    side: 1,
  },
];

export const CONSTRUCTION_ACTIVE_SEC = 80;
export const CONSTRUCTION_SWITCH_SEC = 12;
export const CONSTRUCTION_CYCLE_SEC = (CONSTRUCTION_ACTIVE_SEC + CONSTRUCTION_SWITCH_SEC) * CONSTRUCTION_SITES.length;

/** Aktive Baustelle zum Zeitpunkt (abwechselnd, dazwischen kurze Pause zum Abbauen). */
export function activeConstructionSite(timeSeconds: number): ConstructionSite | null {
  const t = ((Number.isFinite(timeSeconds) ? timeSeconds : 0) % CONSTRUCTION_CYCLE_SEC + CONSTRUCTION_CYCLE_SEC) % CONSTRUCTION_CYCLE_SEC;
  const phase = CONSTRUCTION_ACTIVE_SEC + CONSTRUCTION_SWITCH_SEC;
  const index = Math.floor(t / phase);
  const local = t - index * phase;
  if (local >= CONSTRUCTION_ACTIVE_SEC) return null;
  return CONSTRUCTION_SITES[index % CONSTRUCTION_SITES.length] ?? null;
}

/** Weltposition der Baustellenmitte (auf der gesperrten Fahrbahnseite). */
export function constructionSiteOrigin(site: ConstructionSite): { x: number; z: number; heading: number } {
  const lateral = site.roadCoord + site.side * 4;
  if (site.axis === 'z') return { x: lateral, z: site.center, heading: 0 };
  return { x: site.center, z: lateral, heading: Math.PI / 2 };
}

/** Liegt ein Punkt in der gesperrten Baustellenfläche? */
export function constructionBlocksPoint(site: ConstructionSite, x: number, z: number, margin = 0): boolean {
  const lateralCenter = site.roadCoord + site.side * 4;
  const lateral = site.axis === 'z' ? x - lateralCenter : z - lateralCenter;
  const along = site.axis === 'z' ? z - site.center : x - site.center;
  return Math.abs(lateral) <= 3.4 + margin && Math.abs(along) <= site.halfLen + margin;
}

/** Abstand bis zur Baustelle voraus in Fahrtrichtung (Infinity = frei). */
export function constructionAheadGap(
  site: ConstructionSite,
  x: number,
  z: number,
  fx: number,
  fz: number,
  halfLength: number,
  maxRange = 34,
): number {
  if (constructionBlocksPoint(site, x, z, 1.2)) return Infinity; // schon drin: weiterfahren
  for (let d = halfLength; d <= maxRange; d += 2) {
    if (constructionBlocksPoint(site, x + fx * d, z + fz * d, 0.9)) return Math.max(0, d - halfLength);
  }
  return Infinity;
}

/* ------------------------------------------------------------------ Bushaltestellen */

export interface BusStop {
  id: string;
  name: string;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
}

/** Haltestellen auf der rechten Fahrspur der Hauptstraßen (Mitte zwischen Kreuzungen). */
export const BUS_STOPS: readonly BusStop[] = [
  { id: 'stop-kronen-nord', name: 'Kronenallee Nord', x: -2, z: -120, dirX: 0, dirZ: 1 },
  { id: 'stop-kronen-sued', name: 'Kronenallee Süd', x: 2, z: 120, dirX: 0, dirZ: -1 },
  { id: 'stop-skyline-west', name: 'Skyline-Allee West', x: -162, z: -200, dirX: 0, dirZ: 1 },
  { id: 'stop-skyline-sued', name: 'Skyline-Allee Süd', x: -158, z: 200, dirX: 0, dirZ: -1 },
  { id: 'stop-lagune-mitte', name: 'Lagunenallee Mitte', x: 318, z: 200, dirX: 0, dirZ: 1 },
  { id: 'stop-palmen-mitte', name: 'Palmenallee Mitte', x: 200, z: 162, dirX: 1, dirZ: 0 },
  { id: 'stop-boulevard-west', name: 'Neon Bay Boulevard West', x: -200, z: -2, dirX: -1, dirZ: 0 },
  { id: 'stop-suedallee', name: 'Südallee', x: 120, z: 162, dirX: 1, dirZ: 0 },
];

export const BUS_STOP_DWELL_SEC = 4.2;
export const BUS_STOP_COOLDOWN_SEC = 20;
export const BUS_KINDS: readonly string[] = ['bus', 'coach', 'midibus'];

export function isBusKind(kind: string): boolean {
  return BUS_KINDS.includes(kind);
}

/** Wie viele Fahrgäste steigen an einer Haltestelle aus/ein? Deterministisch aus Index/Zähler. */
export function busStopPassengers(stopIndex: number, tripCounter: number): { alighted: number; boarded: number } {
  const h = (stopIndex * 7 + tripCounter * 13 + 5) % 11;
  const alighted = h < 2 ? 0 : (h % 3) + 1;
  const boarded = (h + tripCounter) % 4 === 0 ? 0 : ((h + stopIndex) % 2) + 1;
  return { alighted, boarded };
}

/** Nächste passende Haltestelle voraus in Reichweite (oder null). */
export function findBusStopAhead(
  x: number,
  z: number,
  fx: number,
  fz: number,
  rx: number,
  rz: number,
  range = 18,
): { stop: BusStop; index: number; forward: number } | null {
  let best: { stop: BusStop; index: number; forward: number } | null = null;
  for (let i = 0; i < BUS_STOPS.length; i += 1) {
    const stop = BUS_STOPS[i]!;
    if (stop.dirX * fx + stop.dirZ * fz < 0.7) continue;
    const dx = stop.x - x;
    const dz = stop.z - z;
    const forward = dx * fx + dz * fz;
    if (forward < 0 || forward > range) continue;
    const lateral = Math.abs(dx * rx + dz * rz);
    if (lateral > 4.5) continue;
    if (!best || forward < best.forward) best = { stop, index: i, forward };
  }
  return best;
}
