import {
  RACE_TOURNAMENT_UNLOCK_VEHICLE,
  RACE_TRACK_DEFS,
  RACE_TRACK_ORDER,
  type RacePoint,
  type RaceTrackDef,
  type RaceTrackId,
  type RacesSave,
  sanitizeRacesSave,
} from './raceData';

/**
 * Reine Rennlogik (ab v6.3): Countdown, Checkpoints, Runden, Zwischenzeiten,
 * Platzierungen, Schwierigkeiten, Auszahlung, Turnierpunkte und Save-Ergebnis.
 * Ohne Three/DOM – vollständig testbar.
 */

export type RaceDifficulty = 'easy' | 'normal' | 'hard';
export type RaceVehicleChoice = 'own' | 'provided';
export const RACE_DIFFICULTIES: readonly RaceDifficulty[] = ['easy', 'normal', 'hard'];
export const RACE_DIFFICULTY_LABELS: Readonly<Record<RaceDifficulty, string>> = {
  easy: 'Leicht',
  normal: 'Normal',
  hard: 'Schwer',
};
/** Tempo der KI relativ zur Höchstgeschwindigkeit des Spielerautos. */
export const RACE_DIFFICULTY_SPEED: Readonly<Record<RaceDifficulty, number>> = {
  easy: 0.78,
  normal: 0.88,
  hard: 0.97,
};
/** Auszahlungsfaktor je Schwierigkeit (Schwer zahlt am meisten). */
export const RACE_DIFFICULTY_PAYOUT: Readonly<Record<RaceDifficulty, number>> = {
  easy: 0.8,
  normal: 1,
  hard: 1.5,
};
/** Anteil der Basisbelohnung je Podiumsplatz (1., 2., 3.). */
export const RACE_PODIUM_SHARE: readonly number[] = [1, 0.55, 0.3];

export const RACE_AI_COUNT = 5;
export const RACE_AI_NAMES: readonly string[] = ['Rico', 'Mara', 'Vince', 'Tarek', 'Nora'];
export const RACE_AI_SPECS: readonly string[] = ['viperaRS', 'kometRS', 'roadRebel', 'vulkan460', 'piratGT'];
/** Gleichmäßige KI-Stärke (mal Schwierigkeitsfaktor), damit alle Gegner fair sind. */
export const RACE_AI_PACE: readonly number[] = [0.99, 0.97, 0.95, 0.93, 0.91];

export const RACE_COUNTDOWN_SEC = 3;
export const RACE_GO_DISPLAY_SEC = 0.9;
export const RACE_LAP_OPTIONS: readonly number[] = [1, 2, 3];

/** Punkte nach Platzierung im Turnier (6 Fahrer). */
export const RACE_TOURNAMENT_POINTS: readonly number[] = [10, 7, 5, 3, 1, 0];
/** Preisgeld nach Endplatzierung im Turnier (6 Fahrer). */
export const RACE_TOURNAMENT_PRIZES: readonly number[] = [5000, 3000, 1500, 800, 400, 200];

export function difficultySpeedFactor(difficulty: RaceDifficulty): number {
  return RACE_DIFFICULTY_SPEED[difficulty] ?? RACE_DIFFICULTY_SPEED.normal;
}

/** Geld fürs Podium (Platz 1–3), 0 ab Platz 4; auf Schwer mehr als auf Normal/Leicht. */
export function racePayout(trackId: RaceTrackId, place: number, difficulty: RaceDifficulty): number {
  if (!Number.isFinite(place) || place < 1 || place > 3) return 0;
  const def = RACE_TRACK_DEFS[trackId];
  if (!def) return 0;
  const share = RACE_PODIUM_SHARE[place - 1] ?? 0;
  const diff = RACE_DIFFICULTY_PAYOUT[difficulty] ?? 1;
  return Math.round((def.baseReward * share * diff) / 10) * 10;
}

export function pointsForPlace(place: number): number {
  if (!Number.isFinite(place) || place < 1) return 0;
  return RACE_TOURNAMENT_POINTS[Math.min(RACE_TOURNAMENT_POINTS.length, Math.floor(place)) - 1] ?? 0;
}

export function tournamentPrizeForPlace(place: number): number {
  if (!Number.isFinite(place) || place < 1) return 0;
  return RACE_TOURNAMENT_PRIZES[Math.min(RACE_TOURNAMENT_PRIZES.length, Math.floor(place)) - 1] ?? 0;
}

/* ------------------------------------------------------------------ Streckengeometrie */

export interface TrackGeometry {
  points: RacePoint[];
  /** Kumulierte Länge bis zu jedem Pfadpunkt (letzter = Gesamtlänge). */
  cumulative: number[];
  length: number;
  /** Streckenmeter bis zum jeweiligen Checkpoint. */
  checkpointProgress: number[];
}

function projectOnSegment(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  px: number,
  pz: number,
): { t: number; dist: number; x: number; z: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  let t = lenSq > 0 ? ((px - ax) * dx + (pz - az) * dz) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  const x = ax + dx * t;
  const z = az + dz * t;
  return { t, dist: Math.hypot(px - x, pz - z), x, z };
}

export function buildTrackGeometry(def: RaceTrackDef): TrackGeometry {
  const points = def.path.map((p) => ({ x: p.x, z: p.z }));
  const cumulative: number[] = [0];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    cumulative.push(cumulative[i - 1]! + Math.hypot(b.x - a.x, b.z - a.z));
  }
  const length = cumulative[cumulative.length - 1] ?? 0;
  const checkpointProgress: number[] = [];
  let prevS = 0;
  for (let ci = 0; ci < def.checkpoints.length; ci += 1) {
    const cp = def.checkpoints[ci]!;
    if (cp.finish) {
      checkpointProgress.push(length);
      prevS = length;
      continue;
    }
    // Auf Hin-und-Rück-Strecken zählt das nächste Vorkommen nach dem vorherigen Checkpoint.
    let bestDist = Infinity;
    let bestS = prevS;
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1]!;
      const b = points[i]!;
      const proj = projectOnSegment(a.x, a.z, b.x, b.z, cp.x, cp.z);
      const s = cumulative[i - 1]! + Math.hypot(b.x - a.x, b.z - a.z) * proj.t;
      if (s < prevS - 0.5) continue;
      if (proj.dist < bestDist) {
        bestDist = proj.dist;
        bestS = s;
      }
    }
    checkpointProgress.push(bestS);
    prevS = bestS;
  }
  return { points, cumulative, length, checkpointProgress };
}

export interface TrackSample {
  x: number;
  z: number;
  heading: number;
}

/** Position und Fahrtrichtung auf der Strecke bei Streckenmeter `s` (negative Werte laufen rückwärts in den Startbereich). */
export function sampleTrack(geo: TrackGeometry, s: number): TrackSample {
  const length = geo.length;
  if (length <= 0 || geo.points.length < 2) {
    const p = geo.points[0] ?? { x: 0, z: 0 };
    return { x: p.x, z: p.z, heading: 0 };
  }
  let wrapped = ((s % length) + length) % length;
  for (let i = 1; i < geo.points.length; i += 1) {
    const end = geo.cumulative[i]!;
    if (wrapped <= end || i === geo.points.length - 1) {
      const start = geo.cumulative[i - 1]!;
      const a = geo.points[i - 1]!;
      const b = geo.points[i]!;
      const segLen = Math.max(1e-6, end - start);
      const t = Math.max(0, Math.min(1, (wrapped - start) / segLen));
      return {
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
        heading: Math.atan2(b.x - a.x, b.z - a.z),
      };
    }
  }
  const last = geo.points[geo.points.length - 1]!;
  return { x: last.x, z: last.z, heading: 0 };
}

/* ------------------------------------------------------------------ Rennzustand */

export type RacePhase = 'countdown' | 'racing' | 'finished' | 'cancelled';

export interface RaceConfig {
  trackId: RaceTrackId;
  difficulty: RaceDifficulty;
  laps: number;
  vehicleChoice: RaceVehicleChoice;
  tournament?: boolean;
  /** Eigene Gegner (Turniere, ab v9.6): Name, Tempo-Faktor und Fahrzeug. */
  rivals?: readonly { name: string; pace: number; specId?: string }[];
}

export interface RaceSplit {
  label: string;
  timeSec: number;
  lap: number;
}

export interface RaceCompetitor {
  id: string;
  name: string;
  isPlayer: boolean;
  /** Fahrzeug-Spec für KI bzw. gestelltes Auto. */
  specId: string;
  /** Individuelles KI-Tempo (Turnier-Gegner mit eigenem Können). */
  pace?: number;
  lap: number;
  nextCheckpoint: number;
  finished: boolean;
  finishTimeSec: number | null;
  /** Gesamtfortschritt in Streckenmetern (kann im Startgrid negativ sein). */
  progressM: number;
}

export interface RaceState {
  trackId: RaceTrackId;
  difficulty: RaceDifficulty;
  laps: number;
  vehicleChoice: RaceVehicleChoice;
  tournament: boolean;
  phase: RacePhase;
  countdownSec: number;
  elapsedSec: number;
  competitors: RaceCompetitor[];
  playerId: string;
  splits: RaceSplit[];
  lastSplit: RaceSplit | null;
  playerPlace: number;
  totalCompetitors: number;
}

export function createRaceState(config: RaceConfig): RaceState {
  const competitors: RaceCompetitor[] = [
    {
      id: 'player',
      name: 'Du',
      isPlayer: true,
      specId: '',
      lap: 0,
      nextCheckpoint: 0,
      finished: false,
      finishTimeSec: null,
      progressM: 0,
    },
  ];
  const rivals = config.rivals && config.rivals.length > 0 ? config.rivals.slice(0, RACE_AI_COUNT) : null;
  for (let i = 0; i < RACE_AI_COUNT; i += 1) {
    const rival = rivals?.[i];
    competitors.push({
      id: `ai-${i}`,
      name: rival?.name ?? RACE_AI_NAMES[i] ?? `Fahrer ${i + 1}`,
      isPlayer: false,
      specId: rival?.specId ?? RACE_AI_SPECS[i] ?? 'viperaRS',
      pace: rival?.pace,
      lap: 0,
      nextCheckpoint: 0,
      finished: false,
      finishTimeSec: null,
      progressM: 0,
    });
  }
  const laps = Math.max(1, Math.min(5, Math.round(config.laps)));
  return {
    trackId: config.trackId,
    difficulty: config.difficulty,
    laps,
    vehicleChoice: config.vehicleChoice,
    tournament: config.tournament === true,
    phase: 'countdown',
    countdownSec: RACE_COUNTDOWN_SEC,
    elapsedSec: 0,
    competitors,
    playerId: 'player',
    splits: [],
    lastSplit: null,
    playerPlace: 1,
    totalCompetitors: competitors.length,
  };
}

/** Countdown herunterzählen; danach läuft die Rennuhr. Gibt true zurück, wenn gerade gestartet wurde. */
export function stepRaceClock(state: RaceState, dt: number): boolean {
  if (!Number.isFinite(dt) || dt <= 0) return false;
  if (state.phase === 'countdown') {
    state.countdownSec -= dt;
    if (state.countdownSec <= 0) {
      state.countdownSec = 0;
      state.phase = 'racing';
      return true;
    }
    return false;
  }
  if (state.phase === 'racing') {
    state.elapsedSec += dt;
  }
  return false;
}

/** Geschätzter Fortschritt des Spielers aus Runde, nächstem Checkpoint und Luftlinie dorthin. */
export function estimatePlayerProgress(state: RaceState, geo: TrackGeometry, x: number, z: number): number {
  const player = state.competitors.find((c) => c.id === state.playerId);
  if (!player) return 0;
  if (player.finished) return state.laps * geo.length;
  const def = RACE_TRACK_DEFS[state.trackId];
  const cpIndex = Math.min(player.nextCheckpoint, def.checkpoints.length - 1);
  const cp = def.checkpoints[cpIndex]!;
  const cpS = geo.checkpointProgress[cpIndex] ?? geo.length;
  const dist = Math.hypot(cp.x - x, cp.z - z);
  const withinLap = Math.max(0, Math.min(geo.length, cpS - dist));
  return player.lap * geo.length + withinLap;
}

export interface CheckpointHit {
  split: RaceSplit;
  lapCompleted: boolean;
  finished: boolean;
}

/**
 * Prüft, ob der Spieler den nächsten Checkpoint erreicht hat.
 * Checkpoints zählen nur in der richtigen Reihenfolge; der letzte ist die Runden-/Ziellinie.
 */
export function updatePlayerCheckpoints(
  state: RaceState,
  trackId: RaceTrackId,
  x: number,
  z: number,
  geo: TrackGeometry = buildTrackGeometry(RACE_TRACK_DEFS[trackId]),
): CheckpointHit | null {
  if (state.phase !== 'racing') return null;
  const player = state.competitors.find((c) => c.id === state.playerId);
  if (!player || player.finished) return null;
  const def = RACE_TRACK_DEFS[trackId];
  if (!def) return null;
  const cp = def.checkpoints[player.nextCheckpoint];
  if (!cp) return null;
  const dist = Math.hypot(cp.x - x, cp.z - z);
  if (dist > cp.radius) return null;

  const split: RaceSplit = {
    label: cp.label,
    timeSec: Math.round(state.elapsedSec * 100) / 100,
    lap: player.lap + 1,
  };
  state.splits.push(split);
  state.lastSplit = split;

  let lapCompleted = false;
  let finished = false;
  if (cp.finish) {
    lapCompleted = true;
    if (player.lap + 1 >= state.laps) {
      player.lap = state.laps;
      player.finished = true;
      player.finishTimeSec = split.timeSec;
      player.progressM = state.laps * geo.length;
      finished = true;
    } else {
      player.lap += 1;
      player.nextCheckpoint = 0;
      player.progressM = player.lap * geo.length;
    }
  } else {
    player.nextCheckpoint += 1;
  }
  return { split, lapCompleted, finished };
}

export interface RaceResultRow {
  place: number;
  id: string;
  name: string;
  isPlayer: boolean;
  timeSec: number | null;
  finished: boolean;
}

export interface RankedEntry {
  id: string;
  progressM: number;
  finished: boolean;
  finishTimeSec: number | null;
}

/** Sortiert Teilnehmer: Zuerst ins Ziel gekommene nach Zeit, dann laufende nach Fortschritt. */
export function rankCompetitors(state: RaceState, geo: TrackGeometry, playerX: number, playerZ: number): string[] {
  const player = state.competitors.find((c) => c.id === state.playerId);
  if (player) player.progressM = estimatePlayerProgress(state, geo, playerX, playerZ);
  const sorted = [...state.competitors].sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeSec ?? Infinity) - (b.finishTimeSec ?? Infinity);
    }
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (b.progressM !== a.progressM) return b.progressM - a.progressM;
    return a.id.localeCompare(b.id);
  });
  return sorted.map((c) => c.id);
}

export function computePlayerPlace(state: RaceState, geo: TrackGeometry, playerX: number, playerZ: number): number {
  const ids = rankCompetitors(state, geo, playerX, playerZ);
  const idx = ids.indexOf(state.playerId);
  const place = idx >= 0 ? idx + 1 : 1;
  state.playerPlace = place;
  return place;
}

export function getRaceResults(
  state: RaceState,
  geo: TrackGeometry,
  playerX: number,
  playerZ: number,
): RaceResultRow[] {
  const ids = rankCompetitors(state, geo, playerX, playerZ);
  const rows: RaceResultRow[] = [];
  for (let i = 0; i < ids.length; i += 1) {
    const c = state.competitors.find((entry) => entry.id === ids[i])!;
    rows.push({
      place: i + 1,
      id: c.id,
      name: c.name,
      isPlayer: c.isPlayer,
      timeSec: c.finished ? c.finishTimeSec : null,
      finished: c.finished,
    });
  }
  return rows;
}

/* ------------------------------------------------------------------ Turnier */

export interface TournamentRound {
  trackId: RaceTrackId;
  results: RaceResultRow[];
}

export interface TournamentStandingRow {
  id: string;
  name: string;
  isPlayer: boolean;
  points: number;
  wins: number;
  podiums: number;
}

export interface TournamentState {
  trackIds: readonly RaceTrackId[];
  currentIndex: number;
  rounds: TournamentRound[];
  standings: TournamentStandingRow[];
  done: boolean;
}

export function createTournamentState(trackIds: readonly RaceTrackId[] = RACE_TRACK_ORDER): TournamentState {
  return {
    trackIds: [...trackIds],
    currentIndex: 0,
    rounds: [],
    standings: [],
    done: trackIds.length === 0,
  };
}

/** Übernimmt das Ergebnis eines Turnierrennens: Punkte addieren, Zwischenstand sortieren. */
export function applyTournamentRace(
  state: TournamentState,
  trackId: RaceTrackId,
  results: readonly RaceResultRow[],
): TournamentState {
  const standings = state.standings.map((row) => ({ ...row }));
  const ensure = (id: string, name: string, isPlayer: boolean): TournamentStandingRow => {
    let row = standings.find((entry) => entry.id === id);
    if (!row) {
      row = { id, name, isPlayer, points: 0, wins: 0, podiums: 0 };
      standings.push(row);
    }
    return row;
  };
  for (const result of results) {
    const row = ensure(result.id, result.name, result.isPlayer);
    row.points += pointsForPlace(result.place);
    if (result.place === 1) row.wins += 1;
    if (result.place <= 3) row.podiums += 1;
  }
  standings.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.podiums !== a.podiums) return b.podiums - a.podiums;
    if (a.isPlayer !== b.isPlayer) return a.isPlayer ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  const currentIndex = Math.min(state.trackIds.length, state.currentIndex + 1);
  return {
    trackIds: state.trackIds,
    currentIndex,
    rounds: [...state.rounds, { trackId, results: results.map((r) => ({ ...r })) }],
    standings,
    done: currentIndex >= state.trackIds.length,
  };
}

export function tournamentPlayerPlace(state: TournamentState): number {
  const idx = state.standings.findIndex((row) => row.isPlayer);
  return idx >= 0 ? idx + 1 : Math.max(1, state.standings.length);
}

export function tournamentNextTrack(state: TournamentState): RaceTrackId | null {
  if (state.done) return null;
  return state.trackIds[state.currentIndex] ?? null;
}

/* ------------------------------------------------------------------ Ergebnis + Spielstand */

export interface RaceResultApply {
  save: RacesSave;
  payout: number;
  newBest: boolean;
  bestTimeSec: number | null;
}

/** Trägt ein beendetes Rennen in den Spielstand ein (Bestzeit, Zähler) und berechnet das Podiumsgeld. */
export function applyRaceResult(
  save: RacesSave,
  trackId: RaceTrackId,
  timeSec: number,
  place: number,
  difficulty: RaceDifficulty,
): RaceResultApply {
  const next = sanitizeRacesSave(save);
  const safeTime = Math.max(0.1, Math.round((Number.isFinite(timeSec) ? timeSec : 0) * 100) / 100);
  const prev = next.bestTimesSec[trackId];
  const newBest = prev === null || safeTime < prev;
  if (newBest) next.bestTimesSec[trackId] = safeTime;
  next.completed[trackId] = Math.min(100000, next.completed[trackId] + 1);
  if (place === 1) next.wins[trackId] = Math.min(100000, next.wins[trackId] + 1);
  if (place >= 1 && place <= 3) next.podiums = Math.min(1e6, next.podiums + 1);
  return {
    save: next,
    payout: racePayout(trackId, place, difficulty),
    newBest,
    bestTimeSec: next.bestTimesSec[trackId],
  };
}

export interface TournamentApply {
  save: RacesSave;
  playerPlace: number;
  prize: number;
  unlockedVehicle: string | null;
  newBestPoints: boolean;
}

/** Trägt ein beendetes Turnier in den Spielstand ein (Preisgeld, Siege, Freischaltung). */
export function applyTournamentResult(save: RacesSave, tournament: TournamentState): TournamentApply {
  const next = sanitizeRacesSave(save);
  const playerPlace = tournamentPlayerPlace(tournament);
  const playerRow = tournament.standings.find((row) => row.isPlayer);
  const points = Math.max(0, playerRow?.points ?? 0);
  const newBestPoints = points > next.tournamentBestPoints;
  if (newBestPoints) next.tournamentBestPoints = points;
  next.tournamentRuns = Math.min(1e6, next.tournamentRuns + 1);
  if (playerPlace === 1) next.tournamentWins = Math.min(1e6, next.tournamentWins + 1);
  const unlocked = next.unlockedVehicle ?? RACE_TOURNAMENT_UNLOCK_VEHICLE;
  next.unlockedVehicle = unlocked;
  return {
    save: next,
    playerPlace,
    prize: tournamentPrizeForPlace(playerPlace),
    unlockedVehicle: unlocked,
    newBestPoints,
  };
}
