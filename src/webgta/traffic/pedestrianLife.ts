/**
 * Alltag der Fußgänger (rein rechnerisch, ohne Three/DOM, testbar):
 * - Tagesablauf: morgens Arbeit, mittags Imbiss/Café, abends Kneipe/Park, nachts wenig Leute + Betrunkene.
 * - Gruppen: Paare, Freunde, Familien mit Kinderwagen, Hund, Jogger, Radfahrer.
 * - Reaktionen: Hupe/Schuss (erschrecken), Unfall (flüchten/Schaulustige/filmen), Straftat (Polizei rufen).
 * - Haltestellen für Bus- und Bahnfahrgäste.
 * Alle Funktionen sind deterministisch und unabhängig vom Spielstand.
 */

import { BUS_STOPS } from './trafficLife';

export type DayPhase = 'morning' | 'midday' | 'evening' | 'night';

export interface DayLifeInfo {
  phase: DayPhase;
  /** Faktor für die Anzahl Fußgänger (1 = normal, nachts deutlich weniger). */
  densityMul: number;
  /** Anteil Betrunkener beim Spawn (0..1). */
  drunkChance: number;
  /** Wahrscheinlichkeit, dass ein neuer Fußgänger zu einer Haltestelle läuft. */
  commuterChance: number;
  /** Wahrscheinlichkeit für einen Besuch in Haus/Laden beim Gehen. */
  visitChance: number;
}

export type PedGroupKind = 'single' | 'couple' | 'friends' | 'family' | 'dog' | 'jogger' | 'cyclist';

export type PedActivity = 'work' | 'midday' | 'evening' | 'night' | 'stroll';

export interface GroupComposition {
  /** Erwachsene (inkl. Kind bei Familie zählt als eigener Ped). */
  adults: number;
  child: boolean;
  stroller: boolean;
  dog: boolean;
  bike: boolean;
  /** Tempo-Faktor gegenüber normalem Gehen. */
  speedMul: number;
}

export function dayPhaseFor(hours: number): DayPhase {
  const h = ((Number.isFinite(hours) ? hours : 12) % 24 + 24) % 24;
  if (h >= 5.5 && h < 10.5) return 'morning';
  if (h >= 10.5 && h < 15.5) return 'midday';
  if (h >= 15.5 && h < 22) return 'evening';
  return 'night';
}

export function dayLifeInfo(hours: number): DayLifeInfo {
  const phase = dayPhaseFor(hours);
  if (phase === 'morning') {
    return { phase, densityMul: 1.05, drunkChance: 0.01, commuterChance: 0.38, visitChance: 0.1 };
  }
  if (phase === 'midday') {
    return { phase, densityMul: 1, drunkChance: 0.02, commuterChance: 0.18, visitChance: 0.24 };
  }
  if (phase === 'evening') {
    return { phase, densityMul: 1.05, drunkChance: 0.14, commuterChance: 0.34, visitChance: 0.16 };
  }
  return { phase, densityMul: 0.45, drunkChance: 0.52, commuterChance: 0.1, visitChance: 0.08 };
}

/** Wie viele Fußgänger sind zu dieser Uhrzeit unterwegs (aus dem Preset-Limit)? */
export function pedestrianLimitFor(baseLimit: number, hours: number): number {
  const info = dayLifeInfo(hours);
  const limit = Math.max(0, Math.floor(baseLimit * info.densityMul + 0.0001));
  return Math.min(baseLimit, limit);
}

/**
 * Gruppenart nach Rollwert 0..1. Nachts dominieren Einzelgänger/Paare,
 * mittags und abends sind Familien, Freunde, Hunde und Jogger häufiger.
 */
export function pickGroupKind(roll: number, phase: DayPhase): PedGroupKind {
  const r = Math.max(0, Math.min(0.9999, Number.isFinite(roll) ? roll : 0));
  if (phase === 'night') {
    if (r < 0.5) return 'single';
    if (r < 0.78) return 'couple';
    if (r < 0.88) return 'friends';
    if (r < 0.93) return 'dog';
    if (r < 0.96) return 'family';
    if (r < 0.985) return 'cyclist';
    return 'jogger';
  }
  if (r < 0.36) return 'single';
  if (r < 0.52) return 'couple';
  if (r < 0.64) return 'friends';
  if (r < 0.75) return 'family';
  if (r < 0.84) return 'dog';
  if (r < 0.92) return 'jogger';
  return 'cyclist';
}

export function groupComposition(kind: PedGroupKind): GroupComposition {
  switch (kind) {
    case 'couple':
      return { adults: 2, child: false, stroller: false, dog: false, bike: false, speedMul: 1 };
    case 'friends':
      return { adults: 3, child: false, stroller: false, dog: false, bike: false, speedMul: 1 };
    case 'family':
      return { adults: 2, child: true, stroller: true, dog: false, bike: false, speedMul: 0.94 };
    case 'dog':
      return { adults: 1, child: false, stroller: false, dog: true, bike: false, speedMul: 0.9 };
    case 'jogger':
      return { adults: 1, child: false, stroller: false, dog: false, bike: false, speedMul: 2.0 };
    case 'cyclist':
      return { adults: 1, child: false, stroller: false, dog: false, bike: true, speedMul: 3.1 };
    default:
      return { adults: 1, child: false, stroller: false, dog: false, bike: false, speedMul: 1 };
  }
}

/** Beschriftung des Alltags (für Gespräche/Debug). */
export function activityForPhase(phase: DayPhase, kind: PedGroupKind = 'single'): PedActivity {
  if (kind === 'jogger' || kind === 'cyclist' || kind === 'dog') return phase === 'night' ? 'stroll' : 'stroll';
  if (phase === 'morning') return 'work';
  if (phase === 'midday') return 'midday';
  if (phase === 'evening') return 'evening';
  return 'night';
}

/* ------------------------------------------------------------------ Reaktionen */

/** Erschrickt sich eine Person bei einer Hupe in Reichweite? */
export function honkStartles(dist: number, radius = 15): boolean {
  return Number.isFinite(dist) && dist >= 0 && dist <= radius;
}

export type AccidentReaction = 'none' | 'flee' | 'gawk' | 'film';

/** Reaktion auf einen Unfall in der Nähe: nah = flüchten, mittel = Schaulustige (teils filmen). */
export function accidentReaction(dist: number, roll: number): AccidentReaction {
  if (!Number.isFinite(dist) || dist > 32) return 'none';
  if (dist <= 10) return 'flee';
  const r = Math.max(0, Math.min(1, Number.isFinite(roll) ? roll : 0.5));
  if (r < 0.35) return 'flee';
  if (r < 0.6) return 'film';
  if (r < 0.86) return 'gawk';
  return 'none';
}

export type CrimeReaction = 'none' | 'flee' | 'call';

/** Reaktion auf eine Straftat in Sichtweite: Zeugen rufen die Polizei, andere flüchten. */
export function crimeReaction(dist: number, roll: number): CrimeReaction {
  if (!Number.isFinite(dist) || dist > 30) return 'none';
  const r = Math.max(0, Math.min(1, Number.isFinite(roll) ? roll : 0.5));
  if (dist <= 8) return 'flee';
  if (r < 0.5) return 'call';
  if (r < 0.85) return 'flee';
  return 'none';
}

/** Dauer eines Plauschs/Stopps in einer Gruppe (Sekunden). */
export function groupStopDuration(roll: number): number {
  const r = Math.max(0, Math.min(1, Number.isFinite(roll) ? roll : 0.5));
  return 4 + r * 5;
}

/** Pause bis zum nächsten Plausch (Sekunden). */
export function groupPauseCooldown(roll: number): number {
  const r = Math.max(0, Math.min(1, Number.isFinite(roll) ? roll : 0.5));
  return 8 + r * 16;
}

/* ------------------------------------------------------------------ Haltestellen */

export interface TransitStop {
  id: string;
  name: string;
  x: number;
  z: number;
  kind: 'bus' | 'train';
}

const TRAIN_STOPS: readonly TransitStop[] = [
  { id: 'ubahn-altstadt-nord', name: 'Altstadt Nord', x: -360, z: -600, kind: 'train' },
  { id: 'ubahn-nord', name: 'Nordbahnhof', x: 0, z: -600, kind: 'train' },
  { id: 'ubahn-neonstrip', name: 'Neon Strip', x: 600, z: -360, kind: 'train' },
  { id: 'ubahn-ost', name: 'Ostbahnhof', x: 600, z: 0, kind: 'train' },
  { id: 'ubahn-sued', name: 'Südbahnhof', x: 0, z: 600, kind: 'train' },
  { id: 'ubahn-west', name: 'Westbahnhof', x: -600, z: 0, kind: 'train' },
  { id: 'ubahn-altstadt', name: 'Altstadt', x: -200, z: -320, kind: 'train' },
  { id: 'ubahn-kronenplatz', name: 'Kronenplatz', x: 0, z: -320, kind: 'train' },
  { id: 'ubahn-palmenhain', name: 'Palmenhain', x: 200, z: -320, kind: 'train' },
  { id: 'ubahn-ostpark', name: 'Ostpark', x: 320, z: 0, kind: 'train' },
  { id: 'ubahn-suedboulevard', name: 'Südboulevard', x: 0, z: 320, kind: 'train' },
  { id: 'ubahn-eisenkai', name: 'Eisenkai', x: -320, z: 0, kind: 'train' },
  { id: 'ubahn-industrie-ost', name: 'Industrie Ost', x: 308.284, z: 308.284, kind: 'train' },
];

/** Alle Bus- und U-Bahn-Haltestellen (Busse aus trafficLife, U-Bahn-Stationen aus trainRoute). */
export const TRANSIT_STOPS: readonly TransitStop[] = [
  ...BUS_STOPS.map((s) => ({ id: s.id, name: s.name, x: s.x, z: s.z, kind: 'bus' as const })),
  ...TRAIN_STOPS,
];

/** Nächste Haltestelle zu (x, z) innerhalb von maxRange (oder null). */
export function nearestTransitStop(x: number, z: number, maxRange = 90): TransitStop | null {
  let best: TransitStop | null = null;
  let bestSq = maxRange * maxRange;
  for (const stop of TRANSIT_STOPS) {
    const dSq = (stop.x - x) ** 2 + (stop.z - z) ** 2;
    if (dSq <= bestSq) {
      bestSq = dSq;
      best = stop;
    }
  }
  return best;
}
