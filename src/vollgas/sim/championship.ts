/**
 * Vollgas v1.27: Meisterschaften mit drei Ligen, Punktewertung und Titel.
 * v1.29: Vierte Liga auf dem Autobahnring (Autobahn-Liga, ab 40 Sternen).
 * Reine Logik ohne Three.js, damit Tabelle, Freischaltung und Speicherung testbar bleiben.
 */
import type { RaceLevel, RaceRouteId } from './race.ts';
import type { MissionDef } from './missions.ts';

export const CHAMPIONSHIP_STORAGE_KEY = 'fmplays_vollgas_championship_v1';

export type LeagueId = 'stadt' | 'hafen' | 'berg' | 'autobahn';
export const LEAGUE_IDS: readonly LeagueId[] = ['stadt', 'hafen', 'berg', 'autobahn'];

/** Punkte nach Platzierung: 1. = 10, 2. = 7, 3. = 5, 4. = 3, danach 1. */
export const LEAGUE_POINTS = [10, 7, 5, 3, 1] as const;

export function pointsForPlace(place: number): number {
  const p = Math.max(1, Math.floor(Number.isFinite(place) ? place : 5));
  return LEAGUE_POINTS[Math.min(LEAGUE_POINTS.length - 1, p - 1)]!;
}

export interface LeagueRaceDef {
  index: number;
  name: string;
  laps: number;
  level: RaceLevel;
}

export interface LeagueDef {
  id: LeagueId;
  name: string;
  /** Meistertitel, z. B. „Hafen-Meister“. */
  title: string;
  route: RaceRouteId;
  trackName: string;
  requiredStars: number;
  /** Preisgeld für den Meistertitel. */
  prize: number;
  /** Feste Namen der drei KI-Fahrer (Reihenfolge = RaceSession-Gegner 0..2). */
  aiNames: readonly [string, string, string];
  races: readonly LeagueRaceDef[];
}

export const LEAGUES: Record<LeagueId, LeagueDef> = {
  stadt: {
    id: 'stadt',
    name: 'Stadt-Liga',
    title: 'Stadt-Meister',
    route: 'stadt',
    trackName: 'Stadtstrecke',
    requiredStars: 0,
    prize: 8000,
    aiNames: ['Lena Brandt', 'Tom Hagedorn', 'Mira Voss'],
    races: [
      { index: 0, name: 'Stadt-Sprint', laps: 1, level: 'mittel' },
      { index: 1, name: 'Stadtjagd', laps: 1, level: 'mittel' },
      { index: 2, name: 'Stadt-Finale', laps: 1, level: 'mittel' },
    ],
  },
  hafen: {
    id: 'hafen',
    name: 'Hafen-Liga',
    title: 'Hafen-Meister',
    route: 'hafen',
    trackName: 'Hafenrunde',
    requiredStars: 8,
    prize: 12000,
    aiNames: ['Jens Kessler', 'Aylin Demir', 'Rico Falk'],
    races: [
      { index: 0, name: 'Hafen-Sprint', laps: 2, level: 'mittel' },
      { index: 1, name: 'Kurvenjagd', laps: 2, level: 'mittel' },
      { index: 2, name: 'Hafen-Finale', laps: 3, level: 'mittel' },
    ],
  },
  berg: {
    id: 'berg',
    name: 'Berg-Liga',
    title: 'Berg-Meister',
    route: 'berg',
    trackName: 'Passstrasse',
    requiredStars: 24,
    prize: 20000,
    aiNames: ['Nora Albrecht', 'Sven Brunner', 'Milo Tanner'],
    races: [
      { index: 0, name: 'Pass-Sprint', laps: 1, level: 'mittel' },
      { index: 1, name: 'Serpentinenjagd', laps: 1, level: 'mittel' },
      { index: 2, name: 'Gipfel-Finale', laps: 1, level: 'mittel' },
    ],
  },
  autobahn: {
    id: 'autobahn',
    name: 'Autobahn-Liga',
    title: 'Autobahn-Meister',
    route: 'autobahn',
    trackName: 'Autobahnring',
    requiredStars: 40,
    prize: 30000,
    aiNames: ['Frida Lenz', 'Oskar Wendt', 'Nele Hartwig'],
    races: [
      { index: 0, name: 'Ostring-Sprint', laps: 1, level: 'mittel' },
      { index: 1, name: 'Anschlusshatz', laps: 1, level: 'mittel' },
      { index: 2, name: 'Ring-Finale', laps: 1, level: 'mittel' },
    ],
  },
};

export interface ChampionshipRaceRecord {
  /** Platz des Spielers (1..4). */
  place: number;
  /** Punkte des Spielers in diesem Rennen. */
  points: number;
  /** Fahrzeit in Sekunden. */
  time: number;
  /** Zielreihenfolge: Gegner 0..2 und Spieler 3, jeweils Index; Länge 4. */
  order: number[];
}

export interface LeagueProgress {
  races: Array<ChampionshipRaceRecord | null>;
  title: boolean;
  bonusPaid: boolean;
}

export type ChampionshipStore = Partial<Record<LeagueId, LeagueProgress>>;

export function emptyLeagueProgress(): LeagueProgress {
  return { races: [null, null, null], title: false, bonusPaid: false };
}

export function emptyChampionshipStore(): ChampionshipStore {
  return {};
}

export function leagueProgress(store: ChampionshipStore, id: LeagueId): LeagueProgress {
  const p = store[id];
  if (!p) return emptyLeagueProgress();
  return {
    races: p.races.map((r) => (r ? { ...r, order: [...r.order] } : null)),
    title: p.title,
    bonusPaid: p.bonusPaid,
  };
}

export function leagueUnlocked(id: LeagueId, stars: number): boolean {
  return Math.max(0, Math.floor(Number.isFinite(stars) ? stars : 0)) >= LEAGUES[id].requiredStars;
}

/** Klarer Sperrtext: „Ab X Sternen – du hast Y“. */
export function leagueLockText(id: LeagueId, stars: number): string {
  const def = LEAGUES[id];
  const have = Math.max(0, Math.floor(Number.isFinite(stars) ? stars : 0));
  if (have >= def.requiredStars) return '';
  return `Ab ${def.requiredStars} Sternen – du hast ${have}`;
}

export function nextRaceIndex(id: LeagueId, store: ChampionshipStore): number {
  const p = leagueProgress(store, id);
  const idx = p.races.findIndex((r) => !r);
  return idx < 0 ? 3 : idx;
}

/** Nur das nächste offene Rennen ist erlaubt – kein Überspringen, kein Weiterkommen ohne das dritte Rennen. */
export function canStartLeagueRace(store: ChampionshipStore, id: LeagueId, raceIndex: number, stars: number): boolean {
  return (
    leagueUnlocked(id, stars) &&
    Number.isInteger(raceIndex) &&
    raceIndex >= 0 &&
    raceIndex < 3 &&
    raceIndex === nextRaceIndex(id, store)
  );
}

function isPermutation(order: unknown): order is number[] {
  if (!Array.isArray(order) || order.length !== 4) return false;
  const seen = new Set<number>();
  for (const v of order) {
    if (!Number.isInteger(v) || v < 0 || v > 3 || seen.has(v)) return false;
    seen.add(v);
  }
  return seen.size === 4;
}

/** Zielreihenfolge prüfen; falls kaputt, aus dem Spielerplatz eine sinnvolle Reihenfolge bauen. */
export function normalizeRaceOrder(order: unknown, place: number): number[] {
  if (isPermutation(order)) return [...order];
  const p = Math.min(4, Math.max(1, Math.floor(Number.isFinite(place) ? place : 4)));
  const ai = [0, 1, 2];
  const result: number[] = [];
  let aiIdx = 0;
  for (let i = 0; i < 4; i += 1) {
    if (i === p - 1) result.push(3);
    else result.push(ai[aiIdx++]!);
  }
  return result;
}

export interface LeagueStanding {
  key: string;
  name: string;
  isPlayer: boolean;
  aiIndex: number | null;
  points: number;
  /** Punkte je Rennen (0, wenn noch nicht gefahren). */
  racePoints: number[];
  bestPlace: number | null;
  place: number;
}

/** Gesamtwertung einer Liga über alle gefahrenen Rennen (Spieler + drei KI-Fahrer). */
export function leagueStandings(id: LeagueId, store: ChampionshipStore): LeagueStanding[] {
  const def = LEAGUES[id];
  const progress = leagueProgress(store, id);
  const rows: Array<Omit<LeagueStanding, 'place'>> = [
    { key: 'player', name: 'Du', isPlayer: true, aiIndex: null, points: 0, racePoints: [0, 0, 0], bestPlace: null },
    ...def.aiNames.map((name, i) => ({
      key: `ai-${i}`,
      name,
      isPlayer: false,
      aiIndex: i,
      points: 0,
      racePoints: [0, 0, 0],
      bestPlace: null as number | null,
    })),
  ];
  progress.races.forEach((rec, raceIdx) => {
    if (!rec) return;
    rec.order.forEach((driverIndex, placeIdx) => {
      const place = placeIdx + 1;
      const pts = pointsForPlace(place);
      const row = driverIndex === 3 ? rows[0] : rows[driverIndex + 1];
      if (!row) return;
      row.points += pts;
      row.racePoints[raceIdx] = pts;
      if (row.bestPlace === null || place < row.bestPlace) row.bestPlace = place;
    });
  });
  rows.sort(
    (a, b) =>
      b.points - a.points ||
      (a.bestPlace ?? 99) - (b.bestPlace ?? 99) ||
      a.name.localeCompare(b.name, 'de'),
  );
  return rows.map((r, i) => ({ ...r, place: i + 1 }));
}

export function parseChampionshipStore(raw: string | null | undefined): ChampionshipStore {
  if (!raw) return emptyChampionshipStore();
  try {
    const data = JSON.parse(raw) as { leagues?: unknown };
    const leagues = data?.leagues;
    if (!leagues || typeof leagues !== 'object') return emptyChampionshipStore();
    const store: ChampionshipStore = {};
    for (const id of LEAGUE_IDS) {
      const value = (leagues as Record<string, unknown>)[id];
      if (!value || typeof value !== 'object') continue;
      const v = value as Record<string, unknown>;
      const rawRaces = Array.isArray(v.races) ? v.races : [];
      const races: Array<ChampionshipRaceRecord | null> = [null, null, null];
      let gap = false;
      for (let i = 0; i < 3; i += 1) {
        const entry = rawRaces[i];
        if (gap || !entry || typeof entry !== 'object') {
          gap = true;
          races[i] = null;
          continue;
        }
        const e = entry as Record<string, unknown>;
        if (!isPermutation(e.order)) {
          gap = true;
          races[i] = null;
          continue;
        }
        const order = [...e.order];
        const place = order.indexOf(3) + 1;
        const time = typeof e.time === 'number' && Number.isFinite(e.time) && e.time > 0 ? Math.round(e.time * 100) / 100 : 0;
        races[i] = { place, points: pointsForPlace(place), time, order };
      }
      const allDone = races.every((r) => r !== null);
      // Titel nur anerkennen, wenn alle drei Rennen da sind und der Spieler wirklich Meister ist.
      let title = false;
      if (allDone && v.title === true) {
        const candidate: ChampionshipStore = { [id]: { races, title: false, bonusPaid: false } };
        title = leagueStandings(id, candidate)[0]?.isPlayer === true;
      }
      const bonusPaid = title && v.bonusPaid === true;
      if (races.some((r) => r !== null) || title || bonusPaid) {
        store[id] = { races, title, bonusPaid };
      }
    }
    return store;
  } catch {
    return emptyChampionshipStore();
  }
}

export function serializeChampionshipStore(store: ChampionshipStore): string {
  const leagues: Record<string, LeagueProgress> = {};
  for (const id of LEAGUE_IDS) {
    const p = store[id];
    if (!p) continue;
    if (!p.races.some((r) => r !== null) && !p.title && !p.bonusPaid) continue;
    leagues[id] = {
      races: p.races.map((r) => (r ? { ...r, order: [...r.order] } : null)),
      title: p.title === true,
      bonusPaid: p.bonusPaid === true,
    };
  }
  return JSON.stringify({ v: 1, leagues });
}

export interface ApplyLeagueRaceInput {
  place: number;
  timeUsed: number;
  /** Zielreihenfolge (Gegner 0..2, Spieler 3). */
  order?: number[];
}

export interface ApplyLeagueRaceResult {
  ok: boolean;
  reason?: 'locked' | 'done' | 'invalid' | 'unknown';
  store: ChampionshipStore;
  league: LeagueDef;
  record: ChampionshipRaceRecord | null;
  points: number;
  totalPoints: number;
  completed: boolean;
  standings: LeagueStanding[];
  champion: boolean;
  titleAwarded: boolean;
  bonus: number;
  nextRaceIndex: number;
}

/** Ein Ligen-Rennen eintragen; Titel und Preisgeld gibt es erst nach dem dritten Rennen. */
export function applyLeagueRace(
  store: ChampionshipStore,
  id: LeagueId,
  raceIndex: number,
  input: ApplyLeagueRaceInput,
): ApplyLeagueRaceResult {
  const def = LEAGUES[id];
  if (!def) {
    return {
      ok: false,
      reason: 'unknown',
      store,
      league: LEAGUES.stadt,
      record: null,
      points: 0,
      totalPoints: 0,
      completed: false,
      standings: [],
      champion: false,
      titleAwarded: false,
      bonus: 0,
      nextRaceIndex: 0,
    };
  }
  const prev = leagueProgress(store, id);
  const expected = nextRaceIndex(id, store);
  const standingsBefore = leagueStandings(id, store);
  const fallback = (reason: 'locked' | 'done' | 'invalid'): ApplyLeagueRaceResult => ({
    ok: false,
    reason,
    store,
    league: def,
    record: null,
    points: 0,
    totalPoints: standingsBefore.find((s) => s.isPlayer)?.points ?? 0,
    completed: expected >= 3,
    standings: standingsBefore,
    champion: expected >= 3 && standingsBefore[0]?.isPlayer === true,
    titleAwarded: false,
    bonus: 0,
    nextRaceIndex: expected,
  });
  if (!Number.isInteger(raceIndex) || raceIndex < 0 || raceIndex >= 3) return fallback('invalid');
  if (expected >= 3) return fallback('done');
  if (raceIndex !== expected) return fallback('locked');
  if (!input || typeof input !== 'object') return fallback('invalid');

  const order = normalizeRaceOrder(input.order, input.place);
  const place = order.indexOf(3) + 1;
  const points = pointsForPlace(place);
  const time = typeof input.timeUsed === 'number' && Number.isFinite(input.timeUsed) ? Math.max(0, Math.round(input.timeUsed * 100) / 100) : 0;
  const record: ChampionshipRaceRecord = { place, points, time, order };
  const races = [...prev.races];
  races[raceIndex] = record;
  const completed = races.every((r) => r !== null);
  const baseStore: ChampionshipStore = { ...store, [id]: { races, title: prev.title, bonusPaid: prev.bonusPaid } };
  const standings = leagueStandings(id, baseStore);
  const champion = completed && standings[0]?.isPlayer === true;
  let title = prev.title;
  let bonusPaid = prev.bonusPaid;
  let titleAwarded = false;
  let bonus = 0;
  if (champion && !bonusPaid) {
    title = true;
    titleAwarded = true;
    bonusPaid = true;
    bonus = def.prize;
  } else if (champion) {
    title = true;
  }
  const nextStore: ChampionshipStore = { ...store, [id]: { races, title, bonusPaid } };
  return {
    ok: true,
    store: nextStore,
    league: def,
    record,
    points,
    totalPoints: standings.find((s) => s.isPlayer)?.points ?? points,
    completed,
    standings,
    champion,
    titleAwarded,
    bonus,
    nextRaceIndex: completed ? 3 : raceIndex + 1,
  };
}

/** Baut aus einer Liga und einem Rennen den Auftrag für die Engine (ohne Eintrag in MISSIONS). */
export function championshipRaceMission(id: LeagueId, raceIndex: number): MissionDef | null {
  const def = LEAGUES[id];
  if (!def) return null;
  const race = def.races[raceIndex];
  if (!race) return null;
  return {
    id: `liga-${id}-${raceIndex + 1}`,
    name: `${def.name} · ${race.name}`,
    type: 'rennen',
    level: race.level,
    reward: 0,
    requiredStars: def.requiredStars,
    brief: `${race.laps} ${race.laps === 1 ? 'Runde' : 'Runden'} ${def.trackName}. Punkte für die Gesamtwertung der ${def.name}.`,
    startS: 0,
    checkpointsS: [],
    timeLimit: 999,
    gold: 0,
    silver: 0,
    bronze: 0,
    raceTrack: def.route,
    laps: race.laps,
    raceLevel: race.level,
    championship: { leagueId: id, raceIndex },
  };
}

/** Ergebnis eines Ligen-Rennens für das Overlay in der HUD. */
export interface ChampionshipOutcome {
  leagueId: LeagueId;
  leagueName: string;
  raceIndex: number;
  raceName: string;
  place: number;
  timeUsed: number;
  points: number;
  totalPoints: number;
  standings: LeagueStanding[];
  completed: boolean;
  champion: boolean;
  title: string;
  titleAwarded: boolean;
  bonus: number;
  nextRaceIndex: number;
}
