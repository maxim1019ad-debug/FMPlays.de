/**
 * Turniere & Ligen (v9.6): reine Daten und Logik ohne Three/DOM – vollständig testbar.
 *
 * Vier Wettbewerbe, alle lokal gegen computergesteuerte Gegner:
 * - Renn-Meisterschaft: 8 Rennen über mehrere Spieltage, Punkte 10-8-6-4-2-1,
 *   Gegner mit eigenem Können, Meister-Prämie und Pokal für die Wohnung.
 * - Schießwettbewerb: 5 Durchgänge am Schießstand, Zeit und Treffer zählen,
 *   Bestenliste gegen computergesteuerte Schützen, kleine Prämien je Durchgang,
 *   großer Preis am Ende.
 * - Angel-Turnier: ein Spieltag, 3 Stunden Zeitfenster, größter und schwerster
 *   Fisch gewinnt gegen andere Angler.
 * - Fest-Jahreswertung: die fünf Fest-Wettbewerbe als gemeinsame Tabelle.
 *
 * Eine Saison dauert 20 Spieltage (wie der Fest-Zyklus). Jedes Turnier ist in
 * der nächsten Saison wiederholbar. Abbrechen kostet nichts (keine Strafe).
 * Spielstand `tournaments` ist additiv, SAVE_VERSION bleibt 3.
 */
import { RACE_TRACK_ORDER, type RaceTrackId } from '../races/raceData.ts';
import { SEASONAL_FESTIVALS, type SeasonalFestivalId } from '../festivals/festivalYearData.ts';

/* ------------------------------------------------------------------ Allgemein */

export type TournamentId = 'rennmeisterschaft' | 'schiesswettbewerb' | 'angelturnier' | 'festwertung';

export const TOURNAMENT_ORDER: readonly TournamentId[] = [
  'rennmeisterschaft',
  'schiesswettbewerb',
  'angelturnier',
  'festwertung',
];

/** Saisonlänge in Spieltagen (identisch mit dem Fest-Zyklus). */
export const TOURNAMENT_SEASON_DAYS = 20;

/** Punkte für Platz 1–6 (10-8-6-4-2-1). */
export const TOURNAMENT_POINTS: readonly number[] = [10, 8, 6, 4, 2, 1];

export const TOURNAMENT_PARTICIPANTS = 6;

export function pointsForTournamentPlace(place: number): number {
  if (!Number.isFinite(place) || place < 1 || place > TOURNAMENT_POINTS.length) return 0;
  return TOURNAMENT_POINTS[Math.floor(place) - 1] ?? 0;
}

/** 0-basierte Saison aus einem Spieltag (Tag 1–20 = Saison 0). */
export function tournamentSeasonOfDay(day: number): number {
  const safe = Number.isFinite(day) ? Math.max(1, Math.floor(day)) : 1;
  return Math.floor((safe - 1) / TOURNAMENT_SEASON_DAYS);
}

/** Tag innerhalb der Saison (1..20). */
export function dayInTournamentSeason(day: number): number {
  const safe = Number.isFinite(day) ? Math.max(1, Math.floor(day)) : 1;
  return ((safe - 1) % TOURNAMENT_SEASON_DAYS) + 1;
}

/** Spieltag (1-basiert) für Saison + Saisontag. */
export function gameDayForSeasonDay(season: number, seasonDay: number): number {
  return Math.max(0, Math.floor(season)) * TOURNAMENT_SEASON_DAYS + Math.max(1, Math.floor(seasonDay));
}

export function seasonLabel(season: number): string {
  return `Saison ${Math.max(1, Math.floor(season) + 1)}`;
}

export interface TournamentVenue {
  id: TournamentId;
  title: string;
  shortName: string;
  icon: string;
  color: string;
  place: string;
  x: number;
  z: number;
  description: string;
}

/** Alle Turnierorte (eine Stelle für Karte und App „Turniere“). */
export const TOURNAMENT_VENUES: Readonly<Record<TournamentId, TournamentVenue>> = {
  rennmeisterschaft: {
    id: 'rennmeisterschaft',
    title: 'Renn-Meisterschaft',
    shortName: 'Meisterschaft',
    icon: '🏁',
    color: '#ffd23f',
    place: 'Neon Strip (Start/Ziel)',
    x: 640,
    z: -320,
    description: 'Acht Rennen über mehrere Spieltage. Punkte für jede Platzierung, am Ende winkt der Meisterpokal.',
  },
  schiesswettbewerb: {
    id: 'schiesswettbewerb',
    title: 'Schießwettbewerb',
    shortName: 'Schießen',
    icon: '🎯',
    color: '#7dffb2',
    place: 'Ammu-Neon (Schießstand)',
    x: -24,
    z: 16,
    description: 'Fünf Durchgänge am Schießstand. Zeit und Treffer zählen gegen fünf computergesteuerte Schützen.',
  },
  angelturnier: {
    id: 'angelturnier',
    title: 'Angel-Turnier',
    shortName: 'Angeln',
    icon: '🎣',
    color: '#4be3ff',
    place: 'Angelsteg Kiefernsee',
    x: -1250,
    z: -303,
    description: 'Drei Stunden Zeitfenster an einem Spieltag. Der größte und schwerste Fisch gewinnt.',
  },
  festwertung: {
    id: 'festwertung',
    title: 'Fest-Jahreswertung',
    shortName: 'Festwertung',
    icon: '🎪',
    color: '#ff8ec7',
    place: 'Frühlingsfest am Lindenpark',
    x: -680,
    z: -22,
    description: 'Die fünf Fest-Wettbewerbe zählen gemeinsam: bei jedem Fest gibt es Punkte für die Jahrestabelle.',
  },
};

/* ------------------------------------------------------------------ Gegner */

export interface TournamentRival {
  id: string;
  name: string;
  /** Können 0..1 (größer = stärker). */
  skill: number;
  /** Fahrzeug-Spec (nur Rennen). */
  specId?: string;
}

export const RACE_CHAMPIONSHIP_RIVALS: readonly TournamentRival[] = [
  { id: 'rc-rico', name: 'Rico', skill: 0.99, specId: 'viperaRS' },
  { id: 'rc-mara', name: 'Mara', skill: 0.965, specId: 'kometRS' },
  { id: 'rc-vince', name: 'Vince', skill: 0.94, specId: 'roadRebel' },
  { id: 'rc-tarek', name: 'Tarek', skill: 0.915, specId: 'vulkan460' },
  { id: 'rc-nora', name: 'Nora', skill: 0.89, specId: 'piratGT' },
];

export const SHOOTING_RIVALS: readonly TournamentRival[] = [
  { id: 'sw-klara', name: 'Klara', skill: 0.99 },
  { id: 'sw-bene', name: 'Bene', skill: 0.95 },
  { id: 'sw-yusuf', name: 'Yusuf', skill: 0.91 },
  { id: 'sw-ines', name: 'Ines', skill: 0.87 },
  { id: 'sw-timo', name: 'Timo', skill: 0.82 },
];

export const FISHING_RIVALS: readonly TournamentRival[] = [
  { id: 'an-otto', name: 'Otto', skill: 0.98 },
  { id: 'an-lena', name: 'Lena', skill: 0.93 },
  { id: 'an-bert', name: 'Bert', skill: 0.88 },
  { id: 'an-mia', name: 'Mia', skill: 0.84 },
  { id: 'an-fritz', name: 'Fritz', skill: 0.79 },
];

export const FESTIVAL_RIVALS: readonly TournamentRival[] = [
  { id: 'fw-hanna', name: 'Hanna', skill: 0.97 },
  { id: 'fw-paul', name: 'Paul', skill: 0.92 },
  { id: 'fw-esi', name: 'Esi', skill: 0.88 },
  { id: 'fw-rocco', name: 'Rocco', skill: 0.83 },
  { id: 'fw-jule', name: 'Jule', skill: 0.78 },
];

/** Deterministischer Zufall 0..1 aus einem festen Schlüssel (gleiche Saison = gleiche Gegner). */
export function seededUnit(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

/* ------------------------------------------------------------------ Tabellen */

export interface TournamentStandingRow {
  id: string;
  name: string;
  isPlayer: boolean;
  points: number;
  wins: number;
  podiums: number;
}

export function createStandings(rivals: readonly TournamentRival[]): TournamentStandingRow[] {
  const rows: TournamentStandingRow[] = [
    { id: 'player', name: 'Du', isPlayer: true, points: 0, wins: 0, podiums: 0 },
    ...rivals.map((rival) => ({
      id: rival.id,
      name: rival.name,
      isPlayer: false,
      points: 0,
      wins: 0,
      podiums: 0,
    })),
  ];
  return sortStandings(rows);
}

export function sortStandings(rows: readonly TournamentStandingRow[]): TournamentStandingRow[] {
  return [...rows].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.podiums !== a.podiums) return b.podiums - a.podiums;
    if (a.isPlayer !== b.isPlayer) return a.isPlayer ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

/** Addiert eine komplette Rundenwertung (Reihenfolge = Platz 1..n) in die Tabelle. */
export function addRoundToStandings(
  standings: readonly TournamentStandingRow[],
  order: readonly { id: string; name: string; isPlayer: boolean; place: number }[],
): TournamentStandingRow[] {
  const rows = standings.map((row) => ({ ...row }));
  const ensure = (id: string, name: string, isPlayer: boolean): TournamentStandingRow => {
    let row = rows.find((entry) => entry.id === id);
    if (!row) {
      row = { id, name, isPlayer, points: 0, wins: 0, podiums: 0 };
      rows.push(row);
    }
    return row;
  };
  for (const entry of order) {
    const row = ensure(entry.id, entry.name, entry.isPlayer);
    row.points += pointsForTournamentPlace(entry.place);
    if (entry.place === 1) row.wins += 1;
    if (entry.place <= 3) row.podiums += 1;
  }
  return sortStandings(rows);
}

export function playerPlaceInStandings(standings: readonly TournamentStandingRow[]): number {
  const index = standings.findIndex((row) => row.isPlayer);
  return index >= 0 ? index + 1 : Math.max(1, standings.length);
}

/* ------------------------------------------------------------------ Renn-Meisterschaft */

export interface ChampionshipRoundDef {
  index: number;
  trackId: RaceTrackId;
  /** Tag in der Saison (1..20). */
  seasonDay: number;
  /** Startzeit (Stunde 0..23) am Renntag. */
  startHour: number;
  label: string;
}

const CHAMPIONSHIP_TRACKS: readonly RaceTrackId[] = [
  ...RACE_TRACK_ORDER,
  'neon-strip',
  'altstadt',
];
const CHAMPIONSHIP_DAYS: readonly number[] = [1, 3, 5, 7, 9, 11, 13, 15];

export const RACE_CHAMPIONSHIP_ROUNDS: readonly ChampionshipRoundDef[] = CHAMPIONSHIP_TRACKS.map((trackId, index) => ({
  index,
  trackId,
  seasonDay: CHAMPIONSHIP_DAYS[index] ?? 1 + index * 2,
  startHour: 18,
  label: `Rennen ${index + 1}`,
}));

export const RACE_CHAMPIONSHIP_ROUNDS_COUNT = RACE_CHAMPIONSHIP_ROUNDS.length;

/** Meister-Prämien (Platz 1–6). */
export const RACE_CHAMPIONSHIP_PRIZES: readonly number[] = [2500, 1200, 600, 300, 150, 100];
/** Pokal-ID für die Wohnung. */
export const RACE_TROPHY_ID = 'rennmeister-pokal';
export const RACE_TROPHY_NAME = 'Meisterpokal der Renn-Meisterschaft';

export function raceChampionshipPrize(place: number): number {
  if (!Number.isFinite(place) || place < 1) return 0;
  return RACE_CHAMPIONSHIP_PRIZES[Math.min(RACE_CHAMPIONSHIP_PRIZES.length, Math.floor(place)) - 1] ?? 0;
}

export interface RaceChampionshipResult {
  round: number;
  trackId: RaceTrackId;
  place: number;
  timeSec: number;
  points: number;
}

export interface RaceChampionshipState {
  season: number;
  registered: boolean;
  results: RaceChampionshipResult[];
  standings: TournamentStandingRow[];
  done: boolean;
  playerPlace: number | null;
  prize: number;
}

export function createRaceChampionshipState(season: number): RaceChampionshipState {
  return {
    season: Math.max(0, Math.floor(season)),
    registered: false,
    results: [],
    standings: createStandings(RACE_CHAMPIONSHIP_RIVALS),
    done: false,
    playerPlace: null,
    prize: 0,
  };
}

/** Nächste offene Runde (Index) oder null, wenn das Rennen der Saison fertig ist. */
export function nextChampionshipRound(state: RaceChampionshipState): ChampionshipRoundDef | null {
  if (state.done) return null;
  const next = state.results.length;
  return RACE_CHAMPIONSHIP_ROUNDS[next] ?? null;
}

export type RoundAvailability = 'locked' | 'open' | 'done' | 'season-over';

/** Verfügbarkeit der nächsten Rennrunde: Starttag + Startzeit, danach nachholbar bis Saisonende. */
export function championshipRoundAvailability(
  state: RaceChampionshipState,
  currentSeason: number,
  day: number,
  hours: number,
): RoundAvailability {
  if (state.season !== currentSeason) return 'season-over';
  if (state.done) return 'done';
  const round = nextChampionshipRound(state);
  if (!round) return 'done';
  const unlockDay = gameDayForSeasonDay(state.season, round.seasonDay);
  const safeDay = Math.max(1, Math.floor(day));
  if (safeDay < unlockDay) return 'locked';
  if (safeDay === unlockDay) {
    const safeHours = Number.isFinite(hours) ? ((hours % 24) + 24) % 24 : 0;
    if (safeHours < round.startHour) return 'locked';
  }
  return 'open';
}

/** Deterministische Reihenfolge der KI-Fahrer einer Runde (Können + kleine Streuung). */
export function simulatedRaceAiOrder(season: number, roundIndex: number): TournamentRival[] {
  return [...RACE_CHAMPIONSHIP_RIVALS].sort((a, b) => {
    const ja = a.skill + (seededUnit(`race:${season}:${roundIndex}:${a.id}`) - 0.5) * 0.1;
    const jb = b.skill + (seededUnit(`race:${season}:${roundIndex}:${b.id}`) - 0.5) * 0.1;
    return jb - ja;
  });
}

/** Komplette Rundenwertung: KI-Reihenfolge mit Spieler auf seinem gemeldeten Platz. */
export function raceRoundOrder(
  season: number,
  roundIndex: number,
  playerPlace: number,
): Array<{ id: string; name: string; isPlayer: boolean; place: number }> {
  const place = Math.max(1, Math.min(TOURNAMENT_PARTICIPANTS, Math.round(Number.isFinite(playerPlace) ? playerPlace : 1)));
  const ai = simulatedRaceAiOrder(season, roundIndex);
  const order: Array<{ id: string; name: string; isPlayer: boolean; place: number }> = [];
  let aiIndex = 0;
  for (let p = 1; p <= TOURNAMENT_PARTICIPANTS; p += 1) {
    if (p === place) {
      order.push({ id: 'player', name: 'Du', isPlayer: true, place: p });
    } else {
      const rival = ai[aiIndex] ?? RACE_CHAMPIONSHIP_RIVALS[aiIndex] ?? { id: `ai-${aiIndex}`, name: `Fahrer ${aiIndex + 1}` };
      aiIndex += 1;
      order.push({ id: rival.id, name: rival.name, isPlayer: false, place: p });
    }
  }
  return order;
}

/* ------------------------------------------------------------------ Schießwettbewerb */

export const SHOOTING_ROUNDS_COUNT = 5;
export const SHOOTING_ROUND_TIME_LIMIT = 30;
/** Kleine Prämie pro Durchgang nach Platzierung (1..6). */
export const SHOOTING_ROUND_REWARDS: readonly number[] = [80, 60, 45, 30, 20, 10];
/** Großer Preis am Ende (Platz 1..6). */
export const SHOOTING_FINAL_PRIZES: readonly number[] = [700, 350, 180, 90, 50, 25];

export function shootingRoundReward(place: number): number {
  if (!Number.isFinite(place) || place < 1) return 0;
  return SHOOTING_ROUND_REWARDS[Math.min(SHOOTING_ROUND_REWARDS.length, Math.floor(place)) - 1] ?? 0;
}

export function shootingFinalPrize(place: number): number {
  if (!Number.isFinite(place) || place < 1) return 0;
  return SHOOTING_FINAL_PRIZES[Math.min(SHOOTING_FINAL_PRIZES.length, Math.floor(place)) - 1] ?? 0;
}

export interface ShootingRoundInput {
  hits: number;
  shots: number;
  timeSec: number;
  completed: boolean;
}

/** Punktzahl eines Durchgangs: Treffer, Tempo und Geschafft-Bonus. */
export function shootingRoundScore(input: ShootingRoundInput): number {
  const hits = Math.max(0, Math.round(Number.isFinite(input.hits) ? input.hits : 0));
  const seconds = Math.max(0, Math.min(SHOOTING_ROUND_TIME_LIMIT, Number.isFinite(input.timeSec) ? input.timeSec : 0));
  const speed = Math.max(0, SHOOTING_ROUND_TIME_LIMIT - seconds) * 2;
  const done = input.completed ? 40 : 0;
  const shots = Math.max(hits, Math.round(Number.isFinite(input.shots) ? input.shots : 0));
  const accuracy = shots > 0 ? hits / shots : 0;
  return Math.round(hits * 12 + speed + done + accuracy * 20);
}

/** Deterministische Punktzahl eines KI-Schützen in einem Durchgang. */
export function shootingRivalScore(season: number, roundIndex: number, rival: TournamentRival): number {
  const jitter = (seededUnit(`shoot:${season}:${roundIndex}:${rival.id}`) - 0.5) * 44;
  const warmup = roundIndex === 0 ? -6 : 0;
  return Math.max(20, Math.round(100 + rival.skill * 68 + jitter + warmup));
}

export interface ShootingRoundResult extends ShootingRoundInput {
  round: number;
  score: number;
  place: number;
  points: number;
  reward: number;
}

export interface ShootingTournamentState {
  season: number;
  registered: boolean;
  results: ShootingRoundResult[];
  standings: TournamentStandingRow[];
  done: boolean;
  playerPlace: number | null;
  prize: number;
}

export function createShootingTournamentState(season: number): ShootingTournamentState {
  return {
    season: Math.max(0, Math.floor(season)),
    registered: false,
    results: [],
    standings: createStandings(SHOOTING_RIVALS),
    done: false,
    playerPlace: null,
    prize: 0,
  };
}

export function nextShootingRound(state: ShootingTournamentState): number | null {
  if (state.done) return null;
  return state.results.length < SHOOTING_ROUNDS_COUNT ? state.results.length : null;
}

/* ------------------------------------------------------------------ Angel-Turnier */

export const FISHING_WINDOW_SEASON_DAY = 10;
export const FISHING_WINDOW_START_HOUR = 14;
export const FISHING_WINDOW_HOURS = 3;
export const FISHING_WINDOW_END_HOUR = FISHING_WINDOW_START_HOUR + FISHING_WINDOW_HOURS;
export const FISHING_PRIZES: readonly number[] = [500, 250, 120, 60, 30, 15];

export function fishingPrize(place: number): number {
  if (!Number.isFinite(place) || place < 1) return 0;
  return FISHING_PRIZES[Math.min(FISHING_PRIZES.length, Math.floor(place)) - 1] ?? 0;
}

export interface FishingWindow {
  /** Spieltag (1-basiert, über Saisons hinweg). */
  day: number;
  startHour: number;
  endHour: number;
}

export function fishingWindowForSeason(season: number): FishingWindow {
  return {
    day: gameDayForSeasonDay(season, FISHING_WINDOW_SEASON_DAY),
    startHour: FISHING_WINDOW_START_HOUR,
    endHour: FISHING_WINDOW_END_HOUR,
  };
}

export interface TournamentFish {
  name: string;
  kg: number;
  cm: number;
}

export interface FishingTournamentState {
  season: number;
  registered: boolean;
  day: number;
  startHour: number;
  endHour: number;
  bestFish: TournamentFish | null;
  catches: number;
  done: boolean;
  playerPlace: number | null;
  prize: number;
  standings: TournamentStandingRow[];
}

export function createFishingTournamentState(season: number): FishingTournamentState {
  const window = fishingWindowForSeason(season);
  return {
    season: Math.max(0, Math.floor(season)),
    registered: false,
    day: window.day,
    startHour: window.startHour,
    endHour: window.endHour,
    bestFish: null,
    catches: 0,
    done: false,
    playerPlace: null,
    prize: 0,
    standings: createStandings(FISHING_RIVALS),
  };
}

/** Deterministischer bester Fisch eines gegnerischen Anglers. */
export function fishingRivalBestFish(season: number, rival: TournamentRival): TournamentFish {
  const jitter = (seededUnit(`fish:${season}:${rival.id}`) - 0.5) * 2.2;
  const kg = Math.max(0.4, Math.round((1.4 + rival.skill * 4.2 + jitter) * 100) / 100);
  const cm = Math.round((kg * 26 + 12) * 10) / 10;
  const name = kg >= 5 ? 'Wels' : kg >= 3.5 ? 'Hecht' : kg >= 2.2 ? 'Karpfen' : kg >= 1.4 ? 'Barsch' : 'Rotfeder';
  return { name, kg, cm };
}

export function compareFish(a: TournamentFish | null, b: TournamentFish | null): number {
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;
  if (a.kg !== b.kg) return a.kg - b.kg;
  return a.cm - b.cm;
}

export interface FishingRankRow {
  id: string;
  name: string;
  isPlayer: boolean;
  place: number;
  fish: TournamentFish | null;
  points: number;
}

/** Aktuelle Rangliste des Angel-Turniers (Spieler gegen KI-Angler). */
export function fishingRanking(season: number, playerFish: TournamentFish | null): FishingRankRow[] {
  const entries: Array<{ id: string; name: string; isPlayer: boolean; fish: TournamentFish | null }> = [
    { id: 'player', name: 'Du', isPlayer: true, fish: playerFish },
    ...FISHING_RIVALS.map((rival) => ({
      id: rival.id,
      name: rival.name,
      isPlayer: false,
      fish: fishingRivalBestFish(season, rival),
    })),
  ];
  entries.sort((a, b) => {
    const diff = compareFish(b.fish, a.fish);
    if (diff !== 0) return diff;
    if (a.isPlayer !== b.isPlayer) return a.isPlayer ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return entries.map((entry, index) => ({
    ...entry,
    place: index + 1,
    points: pointsForTournamentPlace(index + 1),
  }));
}

/* ------------------------------------------------------------------ Fest-Jahreswertung */

export const FESTIVAL_EVENT_IDS: readonly SeasonalFestivalId[] = SEASONAL_FESTIVALS.map((festival) => festival.id);
export const FESTIVAL_PRIZES: readonly number[] = [800, 400, 200, 100, 50, 25];

export function festivalAnnualPrize(place: number): number {
  if (!Number.isFinite(place) || place < 1) return 0;
  return FESTIVAL_PRIZES[Math.min(FESTIVAL_PRIZES.length, Math.floor(place)) - 1] ?? 0;
}

export interface FestivalContestResult {
  festivalId: SeasonalFestivalId;
  place: number;
  points: number;
  timeLeftSec: number;
}

export interface FestivalAnnualState {
  season: number;
  registered: boolean;
  results: FestivalContestResult[];
  standings: TournamentStandingRow[];
  done: boolean;
  playerPlace: number | null;
  prize: number;
}

export function createFestivalAnnualState(season: number): FestivalAnnualState {
  return {
    season: Math.max(0, Math.floor(season)),
    registered: false,
    results: [],
    standings: createStandings(FESTIVAL_RIVALS),
    done: false,
    playerPlace: null,
    prize: 0,
  };
}

/** Deterministischer Zeitrest eines KI-Festläufers beim jeweiligen Fest-Wettbewerb. */
export function festivalRivalTimeLeft(season: number, festivalId: SeasonalFestivalId, rival: TournamentRival): number {
  const jitter = (seededUnit(`fest:${season}:${festivalId}:${rival.id}`) - 0.5) * 14;
  return Math.max(4, Math.min(48, Math.round((10 + rival.skill * 26 + jitter) * 10) / 10));
}

/** Platzierung im Fest-Wettbewerb anhand des Zeitrests (mehr übrig = besser). */
export function festivalContestPlace(season: number, festivalId: SeasonalFestivalId, timeLeftSec: number): number {
  const timeLeft = Math.max(0, Number.isFinite(timeLeftSec) ? timeLeftSec : 0);
  let place = 1;
  for (const rival of FESTIVAL_RIVALS) {
    if (festivalRivalTimeLeft(season, festivalId, rival) > timeLeft) place += 1;
  }
  return place;
}

export function festivalContestOrder(
  season: number,
  festivalId: SeasonalFestivalId,
  timeLeftSec: number,
): Array<{ id: string; name: string; isPlayer: boolean; place: number }> {
  const playerTimeLeft = Math.max(0, Number.isFinite(timeLeftSec) ? timeLeftSec : 0);
  const entries: Array<{ id: string; name: string; isPlayer: boolean; score: number }> = [
    { id: 'player', name: 'Du', isPlayer: true, score: playerTimeLeft + 0.001 },
    ...FESTIVAL_RIVALS.map((rival) => ({
      id: rival.id,
      name: rival.name,
      isPlayer: false,
      score: festivalRivalTimeLeft(season, festivalId, rival),
    })),
  ];
  entries.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.isPlayer !== b.isPlayer) return a.isPlayer ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return entries.map((entry, index) => ({
    id: entry.id,
    name: entry.name,
    isPlayer: entry.isPlayer,
    place: index + 1,
  }));
}

/* ------------------------------------------------------------------ Spielstand */

export interface TournamentsSave {
  racing: RaceChampionshipState | null;
  shooting: ShootingTournamentState | null;
  fishing: FishingTournamentState | null;
  festivals: FestivalAnnualState | null;
  /** Gewonnene Pokale (z. B. RACE_TROPHY_ID für die Wohnung). */
  trophies: string[];
  /** Insgesamt über Turniere verdientes Geld. */
  totalEarned: number;
}

export function createDefaultTournamentsSave(): TournamentsSave {
  return { racing: null, shooting: null, fishing: null, festivals: null, trophies: [], totalEarned: 0 };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function clampInt(value: unknown, min: number, max: number, fallback = min): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(min, Math.min(max, n));
}

function clampNum(value: unknown, min: number, max: number, fallback = min): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanStringList(value: unknown, allowed: ReadonlySet<string>, maxItems = 20): string[] {
  const out: string[] = [];
  if (!Array.isArray(value)) return out;
  for (const item of value) {
    if (typeof item !== 'string' || !allowed.has(item) || out.includes(item)) continue;
    out.push(item);
    if (out.length >= maxItems) break;
  }
  return out;
}

function sanitizeStandings(raw: unknown, rivals: readonly TournamentRival[]): TournamentStandingRow[] {
  const allowed = new Set<string>(['player', ...rivals.map((r) => r.id)]);
  const byId = new Map<string, TournamentStandingRow>();
  for (const row of createStandings(rivals)) byId.set(row.id, row);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const rec = asRecord(item);
      const id = typeof rec.id === 'string' ? rec.id : '';
      const base = byId.get(id);
      if (!base || !allowed.has(id)) continue;
      byId.set(id, {
        id,
        name: base.name,
        isPlayer: base.isPlayer,
        points: clampInt(rec.points, 0, 100000, 0),
        wins: clampInt(rec.wins, 0, 1000, 0),
        podiums: clampInt(rec.podiums, 0, 5000, 0),
      });
    }
  }
  return sortStandings([...byId.values()]);
}

function sanitizeRaceState(raw: unknown): RaceChampionshipState | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const base = createRaceChampionshipState(clampInt(src.season, 0, 1e6, 0));
  const results: RaceChampionshipResult[] = [];
  if (Array.isArray(src.results)) {
    for (const item of src.results) {
      const rec = asRecord(item);
      const roundRaw = rec.round;
      const round =
        typeof roundRaw === 'number' && Number.isInteger(roundRaw) && roundRaw >= 0 && roundRaw < RACE_CHAMPIONSHIP_ROUNDS_COUNT
          ? roundRaw
          : -1;
      if (round < 0 || results.some((entry) => entry.round === round)) continue;
      const def = RACE_CHAMPIONSHIP_ROUNDS[round]!;
      const trackId = typeof rec.trackId === 'string' && RACE_TRACK_ORDER.includes(rec.trackId as RaceTrackId)
        ? (rec.trackId as RaceTrackId)
        : def.trackId;
      const place = clampInt(rec.place, 1, TOURNAMENT_PARTICIPANTS, 1);
      results.push({
        round,
        trackId,
        place,
        timeSec: Math.round(clampNum(rec.timeSec, 0, 86400, 0) * 100) / 100,
        points: pointsForTournamentPlace(place),
      });
      if (results.length >= RACE_CHAMPIONSHIP_ROUNDS_COUNT) break;
    }
  }
  results.sort((a, b) => a.round - b.round);
  const done = results.length >= RACE_CHAMPIONSHIP_ROUNDS_COUNT;
  const standings = sanitizeStandings(src.standings, RACE_CHAMPIONSHIP_RIVALS);
  const playerPlace = done ? playerPlaceInStandings(standings) : null;
  return {
    season: base.season,
    registered: src.registered === true && !done,
    results,
    standings,
    done,
    playerPlace,
    prize: done ? clampInt(src.prize, 0, 1e6, raceChampionshipPrize(playerPlace ?? 1)) : 0,
  };
}

function sanitizeShootingState(raw: unknown): ShootingTournamentState | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const base = createShootingTournamentState(clampInt(src.season, 0, 1e6, 0));
  const results: ShootingRoundResult[] = [];
  if (Array.isArray(src.results)) {
    for (const item of src.results) {
      const rec = asRecord(item);
      const roundRaw = rec.round;
      const round =
        typeof roundRaw === 'number' && Number.isInteger(roundRaw) && roundRaw >= 0 && roundRaw < SHOOTING_ROUNDS_COUNT
          ? roundRaw
          : -1;
      if (round < 0 || results.some((entry) => entry.round === round)) continue;
      const hits = clampInt(rec.hits, 0, 100, 0);
      const shots = Math.max(hits, clampInt(rec.shots, 0, 1000, hits));
      const timeSec = clampNum(rec.timeSec, 0, SHOOTING_ROUND_TIME_LIMIT, SHOOTING_ROUND_TIME_LIMIT);
      const completed = rec.completed === true;
      const place = clampInt(rec.place, 1, TOURNAMENT_PARTICIPANTS, 1);
      results.push({
        round,
        hits,
        shots,
        timeSec,
        completed,
        score: shootingRoundScore({ hits, shots, timeSec, completed }),
        place,
        points: pointsForTournamentPlace(place),
        reward: shootingRoundReward(place),
      });
      if (results.length >= SHOOTING_ROUNDS_COUNT) break;
    }
  }
  results.sort((a, b) => a.round - b.round);
  const done = results.length >= SHOOTING_ROUNDS_COUNT;
  const standings = sanitizeStandings(src.standings, SHOOTING_RIVALS);
  const playerPlace = done ? playerPlaceInStandings(standings) : null;
  return {
    season: base.season,
    registered: src.registered === true && !done,
    results,
    standings,
    done,
    playerPlace,
    prize: done ? clampInt(src.prize, 0, 1e6, shootingFinalPrize(playerPlace ?? 1)) : 0,
  };
}

function sanitizeFish(raw: unknown): TournamentFish | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.kg !== 'number' || !Number.isFinite(rec.kg) || rec.kg <= 0) return null;
  const kg = clampNum(rec.kg, 0.01, 400, 0.01);
  return {
    name: typeof rec.name === 'string' && rec.name.length > 0 ? rec.name.slice(0, 40) : 'Fisch',
    kg: Math.round(kg * 100) / 100,
    cm: Math.round(clampNum(rec.cm, 1, 600, 20) * 10) / 10,
  };
}

function sanitizeFishingState(raw: unknown): FishingTournamentState | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const base = createFishingTournamentState(clampInt(src.season, 0, 1e6, 0));
  const done = src.done === true;
  const playerPlace = done ? clampInt(src.playerPlace, 1, TOURNAMENT_PARTICIPANTS, TOURNAMENT_PARTICIPANTS) : null;
  return {
    season: base.season,
    registered: src.registered === true && !done,
    day: clampInt(src.day, 1, 1e7, base.day),
    startHour: clampNum(src.startHour, 0, 24, base.startHour),
    endHour: clampNum(src.endHour, 0, 24, base.endHour),
    bestFish: sanitizeFish(src.bestFish),
    catches: clampInt(src.catches, 0, 1e5, 0),
    done,
    playerPlace,
    prize: done ? clampInt(src.prize, 0, 1e6, 0) : 0,
    standings: sanitizeStandings(src.standings, FISHING_RIVALS),
  };
}

function sanitizeFestivalState(raw: unknown): FestivalAnnualState | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const base = createFestivalAnnualState(clampInt(src.season, 0, 1e6, 0));
  const known = new Set<string>(FESTIVAL_EVENT_IDS);
  const results: FestivalContestResult[] = [];
  if (Array.isArray(src.results)) {
    for (const item of src.results) {
      const rec = asRecord(item);
      const festivalId = typeof rec.festivalId === 'string' && known.has(rec.festivalId)
        ? (rec.festivalId as SeasonalFestivalId)
        : null;
      if (!festivalId || results.some((entry) => entry.festivalId === festivalId)) continue;
      const place = clampInt(rec.place, 1, TOURNAMENT_PARTICIPANTS, 1);
      results.push({
        festivalId,
        place,
        points: pointsForTournamentPlace(place),
        timeLeftSec: Math.round(clampNum(rec.timeLeftSec, 0, 600, 0) * 10) / 10,
      });
    }
  }
  const done = results.length >= FESTIVAL_EVENT_IDS.length;
  const standings = sanitizeStandings(src.standings, FESTIVAL_RIVALS);
  const playerPlace = done ? playerPlaceInStandings(standings) : null;
  return {
    season: base.season,
    registered: src.registered === true || results.length > 0,
    results,
    standings,
    done,
    playerPlace,
    prize: done ? clampInt(src.prize, 0, 1e6, festivalAnnualPrize(playerPlace ?? 1)) : 0,
  };
}

/** Bereinigt den tournaments-Teil eines Spielstands; alte Stände starten leer. */
export function sanitizeTournamentsSave(raw: unknown): TournamentsSave {
  const out = createDefaultTournamentsSave();
  const src = asRecord(raw);
  out.racing = sanitizeRaceState(src.racing);
  out.shooting = sanitizeShootingState(src.shooting);
  out.fishing = sanitizeFishingState(src.fishing);
  out.festivals = sanitizeFestivalState(src.festivals);
  const knownTrophies = new Set<string>([RACE_TROPHY_ID]);
  out.trophies = cleanStringList(src.trophies, knownTrophies);
  if (out.racing?.done && out.racing.playerPlace === 1 && !out.trophies.includes(RACE_TROPHY_ID)) {
    out.trophies.push(RACE_TROPHY_ID);
  }
  out.totalEarned = clampInt(src.totalEarned, 0, 1e9, 0);
  return out;
}

/* ------------------------------------------------------------------ Aktionen: Anmelden / Abbrechen */

export type TournamentActionReason = 'ok' | 'already' | 'done' | 'wrong-season' | 'not-registered';

export interface TournamentActionResult<T> {
  ok: boolean;
  reason: TournamentActionReason;
  save: TournamentsSave;
  state: T;
}

/** Meldet für ein Turnier in der laufenden Saison an (kostenlos). */
export function registerTournament(
  save: TournamentsSave,
  id: 'rennmeisterschaft',
  currentSeason: number,
): TournamentActionResult<RaceChampionshipState>;
export function registerTournament(
  save: TournamentsSave,
  id: 'schiesswettbewerb',
  currentSeason: number,
): TournamentActionResult<ShootingTournamentState>;
export function registerTournament(
  save: TournamentsSave,
  id: 'angelturnier',
  currentSeason: number,
): TournamentActionResult<FishingTournamentState>;
export function registerTournament(
  save: TournamentsSave,
  id: 'festwertung',
  currentSeason: number,
): TournamentActionResult<FestivalAnnualState>;
export function registerTournament(
  save: TournamentsSave,
  id: TournamentId,
  currentSeason: number,
): TournamentActionResult<unknown>;
export function registerTournament(save: TournamentsSave, id: TournamentId, currentSeason: number): TournamentActionResult<unknown> {
  const base = sanitizeTournamentsSave(save);
  const season = Math.max(0, Math.floor(currentSeason));
  if (id === 'rennmeisterschaft') {
    const current = base.racing && base.racing.season === season ? base.racing : null;
    if (current?.done) return { ok: false, reason: 'done', save: base, state: current };
    if (current?.registered) return { ok: true, reason: 'already', save: base, state: current };
    const state = { ...(current ?? createRaceChampionshipState(season)), registered: true };
    return { ok: true, reason: 'ok', save: { ...base, racing: state }, state };
  }
  if (id === 'schiesswettbewerb') {
    const current = base.shooting && base.shooting.season === season ? base.shooting : null;
    if (current?.done) return { ok: false, reason: 'done', save: base, state: current };
    if (current?.registered) return { ok: true, reason: 'already', save: base, state: current };
    const state = { ...(current ?? createShootingTournamentState(season)), registered: true };
    return { ok: true, reason: 'ok', save: { ...base, shooting: state }, state };
  }
  if (id === 'angelturnier') {
    const current = base.fishing && base.fishing.season === season ? base.fishing : null;
    if (current?.done) return { ok: false, reason: 'done', save: base, state: current };
    if (current?.registered) return { ok: true, reason: 'already', save: base, state: current };
    const state = { ...(current ?? createFishingTournamentState(season)), registered: true };
    return { ok: true, reason: 'ok', save: { ...base, fishing: state }, state };
  }
  const current = base.festivals && base.festivals.season === season ? base.festivals : null;
  if (current?.done) return { ok: false, reason: 'done', save: base, state: current };
  if (current?.registered) return { ok: true, reason: 'already', save: base, state: current };
  const state = { ...(current ?? createFestivalAnnualState(season)), registered: true };
  return { ok: true, reason: 'ok', save: { ...base, festivals: state }, state };
}

/** Bricht die Anmeldung ohne Strafe ab (kein Geldverlust, keine Sperre). */
export function cancelTournament(
  save: TournamentsSave,
  id: TournamentId,
  currentSeason: number,
): TournamentActionResult<unknown> {
  const base = sanitizeTournamentsSave(save);
  const season = Math.max(0, Math.floor(currentSeason));
  if (id === 'rennmeisterschaft') {
    const current = base.racing && base.racing.season === season ? base.racing : null;
    if (!current?.registered) return { ok: false, reason: 'not-registered', save: base, state: current };
    if (current.done) return { ok: false, reason: 'done', save: base, state: current };
    const state: RaceChampionshipState = { ...createRaceChampionshipState(season), registered: false };
    return { ok: true, reason: 'ok', save: { ...base, racing: state }, state };
  }
  if (id === 'schiesswettbewerb') {
    const current = base.shooting && base.shooting.season === season ? base.shooting : null;
    if (!current?.registered) return { ok: false, reason: 'not-registered', save: base, state: current };
    if (current.done) return { ok: false, reason: 'done', save: base, state: current };
    const state: ShootingTournamentState = { ...createShootingTournamentState(season), registered: false };
    return { ok: true, reason: 'ok', save: { ...base, shooting: state }, state };
  }
  if (id === 'angelturnier') {
    const current = base.fishing && base.fishing.season === season ? base.fishing : null;
    if (!current?.registered) return { ok: false, reason: 'not-registered', save: base, state: current };
    if (current.done) return { ok: false, reason: 'done', save: base, state: current };
    const state: FishingTournamentState = { ...createFishingTournamentState(season), registered: false };
    return { ok: true, reason: 'ok', save: { ...base, fishing: state }, state };
  }
  const current = base.festivals && base.festivals.season === season ? base.festivals : null;
  if (!current?.registered) return { ok: false, reason: 'not-registered', save: base, state: current };
  if (current.done) return { ok: false, reason: 'done', save: base, state: current };
  const state: FestivalAnnualState = { ...createFestivalAnnualState(season), registered: false };
  return { ok: true, reason: 'ok', save: { ...base, festivals: state }, state };
}

/* ------------------------------------------------------------------ Ergebnisse buchen */

export interface RaceChampionshipApply {
  ok: boolean;
  save: TournamentsSave;
  state: RaceChampionshipState;
  points: number;
  round: number;
  done: boolean;
  playerPlace: number | null;
  prize: number;
  cash: number;
  newTrophy: boolean;
}

/** Bucht ein gefahrenes Meisterschaftsrennen (Platz 1..6) in Tabelle und Spielstand. */
export function applyRaceChampionshipResult(
  save: TournamentsSave,
  currentSeason: number,
  trackId: RaceTrackId,
  place: number,
  timeSec: number,
): RaceChampionshipApply {
  const base = sanitizeTournamentsSave(save);
  const season = Math.max(0, Math.floor(currentSeason));
  const state = base.racing && base.racing.season === season ? base.racing : null;
  if (!state || !state.registered || state.done) {
    return { ok: false, save: base, state: state ?? createRaceChampionshipState(season), points: 0, round: 0, done: false, playerPlace: null, prize: 0, cash: 0, newTrophy: false };
  }
  const roundDef = nextChampionshipRound(state);
  if (!roundDef || roundDef.trackId !== trackId) {
    return { ok: false, save: base, state, points: 0, round: 0, done: false, playerPlace: null, prize: 0, cash: 0, newTrophy: false };
  }
  const safePlace = clampInt(place, 1, TOURNAMENT_PARTICIPANTS, 1);
  const points = pointsForTournamentPlace(safePlace);
  const order = raceRoundOrder(season, roundDef.index, safePlace);
  const standings = addRoundToStandings(state.standings, order);
  const results = [
    ...state.results,
    {
      round: roundDef.index,
      trackId,
      place: safePlace,
      timeSec: Math.round(clampNum(timeSec, 0, 86400, 0) * 100) / 100,
      points,
    },
  ];
  const done = results.length >= RACE_CHAMPIONSHIP_ROUNDS_COUNT;
  const playerPlace = done ? playerPlaceInStandings(standings) : null;
  const prize = done ? raceChampionshipPrize(playerPlace ?? 1) : 0;
  const nextState: RaceChampionshipState = {
    ...state,
    registered: true,
    results,
    standings,
    done,
    playerPlace,
    prize,
  };
  const newTrophy = done && playerPlace === 1 && !base.trophies.includes(RACE_TROPHY_ID);
  const trophies = newTrophy ? [...base.trophies, RACE_TROPHY_ID] : base.trophies;
  const next: TournamentsSave = {
    ...base,
    racing: nextState,
    trophies,
    totalEarned: base.totalEarned + prize,
  };
  return { ok: true, save: next, state: nextState, points, round: roundDef.index, done, playerPlace, prize, cash: prize, newTrophy };
}

export interface ShootingApply {
  ok: boolean;
  save: TournamentsSave;
  state: ShootingTournamentState;
  result: ShootingRoundResult | null;
  round: number;
  done: boolean;
  playerPlace: number | null;
  prize: number;
  cash: number;
}

/** Bucht einen Schießstand-Durchgang (Zeit, Treffer) in Bestenliste und Spielstand. */
export function applyShootingRound(
  save: TournamentsSave,
  currentSeason: number,
  input: ShootingRoundInput,
): ShootingApply {
  const base = sanitizeTournamentsSave(save);
  const season = Math.max(0, Math.floor(currentSeason));
  const state = base.shooting && base.shooting.season === season ? base.shooting : null;
  if (!state || !state.registered || state.done) {
    return { ok: false, save: base, state: state ?? createShootingTournamentState(season), result: null, round: 0, done: false, playerPlace: null, prize: 0, cash: 0 };
  }
  const round = nextShootingRound(state);
  if (round === null) {
    return { ok: false, save: base, state, result: null, round: 0, done: false, playerPlace: null, prize: 0, cash: 0 };
  }
  const score = shootingRoundScore(input);
  let place = 1;
  for (const rival of SHOOTING_RIVALS) {
    if (shootingRivalScore(season, round, rival) > score) place += 1;
  }
  const order = [
    ...SHOOTING_RIVALS.map((rival) => ({
      id: rival.id,
      name: rival.name,
      isPlayer: false,
      score: shootingRivalScore(season, round, rival),
    })),
    { id: 'player', name: 'Du', isPlayer: true, score: score + 0.001 },
  ]
    .sort((a, b) => b.score - a.score)
    .map((entry, index) => ({ id: entry.id, name: entry.name, isPlayer: entry.isPlayer, place: index + 1 }));
  const computedPlace = order.find((entry) => entry.isPlayer)?.place ?? place;
  const reward = shootingRoundReward(computedPlace);
  const result: ShootingRoundResult = {
    round,
    hits: Math.max(0, Math.round(Number.isFinite(input.hits) ? input.hits : 0)),
    shots: Math.max(0, Math.round(Number.isFinite(input.shots) ? input.shots : 0)),
    timeSec: Math.round(clampNum(input.timeSec, 0, SHOOTING_ROUND_TIME_LIMIT, 0) * 10) / 10,
    completed: input.completed === true,
    score,
    place: computedPlace,
    points: pointsForTournamentPlace(computedPlace),
    reward,
  };
  const results = [...state.results, result];
  const standings = addRoundToStandings(state.standings, order);
  const done = results.length >= SHOOTING_ROUNDS_COUNT;
  const playerPlace = done ? playerPlaceInStandings(standings) : null;
  const prize = done ? shootingFinalPrize(playerPlace ?? 1) : 0;
  const nextState: ShootingTournamentState = {
    ...state,
    registered: true,
    results,
    standings,
    done,
    playerPlace,
    prize,
  };
  const cash = reward + prize;
  return {
    ok: true,
    save: { ...base, shooting: nextState, totalEarned: base.totalEarned + cash },
    state: nextState,
    result,
    round,
    done,
    playerPlace,
    prize,
    cash,
  };
}

export interface FishingCatchApply {
  ok: boolean;
  save: TournamentsSave;
  state: FishingTournamentState;
  improved: boolean;
}

/** Zählt einen Fang im Angel-Turnier-Fenster (ein Spieltag, 3 Stunden). */
export function recordFishingTournamentCatch(
  save: TournamentsSave,
  currentSeason: number,
  fish: TournamentFish,
  day: number,
  hours: number,
): FishingCatchApply {
  const base = sanitizeTournamentsSave(save);
  const season = Math.max(0, Math.floor(currentSeason));
  const state = base.fishing && base.fishing.season === season ? base.fishing : null;
  if (!state || !state.registered || state.done) {
    return { ok: false, save: base, state: state ?? createFishingTournamentState(season), improved: false };
  }
  const safeDay = Math.max(1, Math.floor(day));
  const safeHours = Number.isFinite(hours) ? ((hours % 24) + 24) % 24 : 0;
  if (safeDay !== state.day || safeHours < state.startHour || safeHours >= state.endHour) {
    return { ok: false, save: base, state, improved: false };
  }
  const cleanFish: TournamentFish = {
    name: fish.name.slice(0, 40),
    kg: Math.round(Math.max(0.01, fish.kg) * 100) / 100,
    cm: Math.round(Math.max(1, fish.cm) * 10) / 10,
  };
  const improved = compareFish(cleanFish, state.bestFish) > 0;
  const nextState: FishingTournamentState = {
    ...state,
    bestFish: improved ? cleanFish : state.bestFish,
    catches: state.catches + 1,
  };
  return { ok: true, save: { ...base, fishing: nextState }, state: nextState, improved };
}

export interface FishingSettleApply {
  ok: boolean;
  save: TournamentsSave;
  state: FishingTournamentState;
  settled: boolean;
  playerPlace: number | null;
  prize: number;
  cash: number;
  bestFish: TournamentFish | null;
}

/**
 * Wertet das Angel-Turnier aus, sobald das 3-Stunden-Fenster vorbei ist
 * (oder die Saison endet). Ohne Fang gibt es Platz 6 und keine Prämie.
 */
export function settleFishingTournament(
  save: TournamentsSave,
  currentSeason: number,
  day: number,
  hours: number,
): FishingSettleApply {
  const base = sanitizeTournamentsSave(save);
  const season = Math.max(0, Math.floor(currentSeason));
  const state = base.fishing && base.fishing.season === season ? base.fishing : null;
  if (!state || state.done) {
    return { ok: false, save: base, state: state ?? createFishingTournamentState(season), settled: false, playerPlace: null, prize: 0, cash: 0, bestFish: null };
  }
  const safeDay = Math.max(1, Math.floor(day));
  const safeHours = Number.isFinite(hours) ? ((hours % 24) + 24) % 24 : 0;
  const afterWindow = safeDay > state.day || (safeDay === state.day && safeHours >= state.endHour);
  const overSeason = tournamentSeasonOfDay(safeDay) > season;
  if (!afterWindow && !overSeason) {
    return { ok: false, save: base, state, settled: false, playerPlace: null, prize: 0, cash: 0, bestFish: state.bestFish };
  }
  const ranking = fishingRanking(season, state.bestFish);
  const order = ranking.map((row) => ({ id: row.id, name: row.name, isPlayer: row.isPlayer, place: row.place }));
  const standings = addRoundToStandings(createStandings(FISHING_RIVALS), order);
  const playerPlace = playerPlaceInStandings(standings);
  const prize = state.bestFish ? fishingPrize(playerPlace) : 0;
  const nextState: FishingTournamentState = {
    ...state,
    registered: true,
    standings,
    done: true,
    playerPlace,
    prize,
  };
  return {
    ok: true,
    save: { ...base, fishing: nextState, totalEarned: base.totalEarned + prize },
    state: nextState,
    settled: true,
    playerPlace,
    prize,
    cash: prize,
    bestFish: state.bestFish,
  };
}

export interface FestivalApply {
  ok: boolean;
  save: TournamentsSave;
  state: FestivalAnnualState;
  festivalId: SeasonalFestivalId;
  place: number;
  points: number;
  done: boolean;
  playerPlace: number | null;
  prize: number;
  cash: number;
}

/** Bucht einen gewonnenen Fest-Wettbewerb in die gemeinsame Jahreswertung. */
export function applyFestivalContestResult(
  save: TournamentsSave,
  currentSeason: number,
  festivalId: SeasonalFestivalId,
  timeLeftSec: number,
): FestivalApply {
  const base = sanitizeTournamentsSave(save);
  const season = Math.max(0, Math.floor(currentSeason));
  const current = base.festivals && base.festivals.season === season ? base.festivals : null;
  if (current?.done) {
    return { ok: false, save: base, state: current, festivalId, place: 0, points: 0, done: true, playerPlace: current.playerPlace, prize: 0, cash: 0 };
  }
  const known = FESTIVAL_EVENT_IDS.includes(festivalId);
  if (!known) {
    return { ok: false, save: base, state: current ?? createFestivalAnnualState(season), festivalId, place: 0, points: 0, done: false, playerPlace: null, prize: 0, cash: 0 };
  }
  const state = current ?? createFestivalAnnualState(season);
  if (state.results.some((entry) => entry.festivalId === festivalId)) {
    return { ok: false, save: base, state, festivalId, place: 0, points: 0, done: state.done, playerPlace: state.playerPlace, prize: 0, cash: 0 };
  }
  const timeLeft = Math.max(0, Number.isFinite(timeLeftSec) ? timeLeftSec : 0);
  const order = festivalContestOrder(season, festivalId, timeLeft);
  const playerRow = order.find((entry) => entry.isPlayer);
  const place = playerRow?.place ?? TOURNAMENT_PARTICIPANTS;
  const points = pointsForTournamentPlace(place);
  const standings = addRoundToStandings(state.standings, order);
  const results = [
    ...state.results,
    { festivalId, place, points, timeLeftSec: Math.round(timeLeft * 10) / 10 },
  ];
  const done = results.length >= FESTIVAL_EVENT_IDS.length;
  const playerPlace = done ? playerPlaceInStandings(standings) : null;
  const prize = done ? festivalAnnualPrize(playerPlace ?? 1) : 0;
  const nextState: FestivalAnnualState = {
    ...state,
    registered: true,
    results,
    standings,
    done,
    playerPlace,
    prize,
  };
  return {
    ok: true,
    save: { ...base, festivals: nextState, totalEarned: base.totalEarned + prize },
    state: nextState,
    festivalId,
    place,
    points,
    done,
    playerPlace,
    prize,
    cash: prize,
  };
}

/** Nächstes Fest, das in dieser Saison noch nicht in der Jahreswertung steht. */
export function nextFestivalForAnnual(state: FestivalAnnualState | null, season: number): SeasonalFestivalId | null {
  const results = state && state.season === season ? state.results : [];
  return FESTIVAL_EVENT_IDS.find((id) => !results.some((entry) => entry.festivalId === id)) ?? null;
}
