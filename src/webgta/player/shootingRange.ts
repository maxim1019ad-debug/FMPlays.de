/**
 * Schießstand-Übung in Ammu-Neon: reine Logik ohne Three/DOM.
 * Kurze Übung mit Zielen, Zeit, Trefferquote, Geldbelohnung und Bestzeit.
 */

export const RANGE_TIME_LIMIT_SEC = 30;
export const RANGE_HITS_NEEDED = 8;
export const RANGE_BASE_REWARD = 50;
export const RANGE_ACCURACY_BONUS = 100;
export const RANGE_SPEED_BONUS_PER_SEC = 2;
export const RANGE_HEADSHOT_BONUS = 5;
/** Trostprämie bei Zeitablauf: höchstens dieser Betrag, anteilig zu den Treffern. */
export const RANGE_PARTIAL_REWARD = 30;

export type RangeFinishReason = 'completed' | 'timeout' | 'aborted';

/** Fünf Übungen mit unterschiedlichen Zielen (ab v9.12). */
export type RangeExerciseId = 'precision' | 'speed' | 'moving' | 'penetration' | 'melee';

export const RANGE_EXERCISE_ORDER: readonly RangeExerciseId[] = [
  'precision',
  'speed',
  'moving',
  'penetration',
  'melee',
];

export interface RangeExerciseDef {
  id: RangeExerciseId;
  name: string;
  description: string;
  timeLimitSec: number;
  hitsNeeded: number;
  /** Belohnungsfaktor auf die normale Schießstand-Belohnung. */
  rewardMultiplier: number;
  /** Sekunden bis eine getroffene Scheibe wieder auftaucht. */
  respawnSec: number;
  /** Größe der Scheibe (1 = Standard, <1 = kleiner = schwerer zu treffen). */
  targetScale: number;
  /** Wie weit bewegliche Scheiben seitlich fahren (Meter, 0 = fest). */
  moveAmplitude: number;
  /** Tempo der beweglichen Scheiben (Meter/Sekunde). */
  moveSpeed: number;
  /** Bedingung für einen gültigen Treffer. */
  requires: 'gun' | 'penetration' | 'melee';
}

export const RANGE_EXERCISES: Readonly<Record<RangeExerciseId, RangeExerciseDef>> = {
  precision: {
    id: 'precision',
    name: 'Präzision',
    description: '8 Treffer auf kleine Scheiben in 30 s',
    timeLimitSec: 30,
    hitsNeeded: 8,
    rewardMultiplier: 1,
    respawnSec: 1.6,
    targetScale: 0.72,
    moveAmplitude: 0,
    moveSpeed: 0,
    requires: 'gun',
  },
  speed: {
    id: 'speed',
    name: 'Schnelle Ziele',
    description: '10 Treffer in 15 s – die Scheiben kommen schnell zurück',
    timeLimitSec: 15,
    hitsNeeded: 10,
    rewardMultiplier: 1.1,
    respawnSec: 0.35,
    targetScale: 1,
    moveAmplitude: 0,
    moveSpeed: 0,
    requires: 'gun',
  },
  moving: {
    id: 'moving',
    name: 'Bewegliche Ziele',
    description: '8 Treffer auf fahrende Scheiben in 25 s',
    timeLimitSec: 25,
    hitsNeeded: 8,
    rewardMultiplier: 1.15,
    respawnSec: 1,
    targetScale: 1,
    moveAmplitude: 1.5,
    moveSpeed: 1.8,
    requires: 'gun',
  },
  penetration: {
    id: 'penetration',
    name: 'Durchschlag',
    description: '6 Treffer durch Panzerplatten in 30 s – nur großes Kaliber',
    timeLimitSec: 30,
    hitsNeeded: 6,
    rewardMultiplier: 1.2,
    respawnSec: 1.2,
    targetScale: 1,
    moveAmplitude: 0,
    moveSpeed: 0,
    requires: 'penetration',
  },
  melee: {
    id: 'melee',
    name: 'Nahkampf',
    description: '5 Treffer mit einer Nahkampfwaffe in 20 s – ohne Munition',
    timeLimitSec: 20,
    hitsNeeded: 5,
    rewardMultiplier: 1,
    respawnSec: 0.8,
    targetScale: 1,
    moveAmplitude: 0,
    moveSpeed: 0,
    requires: 'melee',
  },
};

export function isRangeExerciseId(value: unknown): value is RangeExerciseId {
  return typeof value === 'string' && (RANGE_EXERCISE_ORDER as readonly string[]).includes(value);
}

export interface ShootingRangeSave {
  /** Beste Zeit in Sekunden für eine geschaffte Übung (null = noch keine). */
  bestTimeSec: number | null;
  /** Beste Trefferquote 0..1. */
  bestAccuracy: number;
  runs: number;
  /** Insgesamt verdientes Geld. */
  earned: number;
  /** Bestzeit je Übung (additiv, ab v9.12; alte Stände starten leer). */
  bestTimes?: Partial<Record<RangeExerciseId, number>>;
}

export interface ShootingRangeState {
  active: boolean;
  elapsed: number;
  timeLeft: number;
  hits: number;
  headshots: number;
  shots: number;
  hitsNeeded: number;
  timeLimit: number;
  /** Gewählte Übung (Standard: Präzision). */
  exercise?: RangeExerciseId;
  finished: boolean;
  completed: boolean;
  reason: RangeFinishReason | null;
  /** Trefferquote 0..1 (0 = noch kein Schuss). */
  accuracy: number;
  /** Geldbelohnung nach Abschluss. */
  reward: number;
  /** Dauer der Übung beim Abschluss in Sekunden. */
  finishTimeSec: number;
}

export function createDefaultShootingRangeSave(): ShootingRangeSave {
  return { bestTimeSec: null, bestAccuracy: 0, runs: 0, earned: 0, bestTimes: {} };
}

function sanitizeBestTime(value: unknown, limitSec: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > limitSec) return null;
  return Math.round(value * 10) / 10;
}

/** Bestzeit einer bestimmten Übung (null = noch keine). */
export function bestRangeTimeFor(save: ShootingRangeSave, exercise: RangeExerciseId): number | null {
  const value = sanitizeShootingRangeSave(save).bestTimes?.[exercise];
  return value ?? null;
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function sanitizeShootingRangeSave(raw: unknown): ShootingRangeSave {
  const base = createDefaultShootingRangeSave();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return base;
  const src = raw as Record<string, unknown>;
  const bestTimes: Partial<Record<RangeExerciseId, number>> = {};
  const rawTimes = src.bestTimes;
  if (typeof rawTimes === 'object' && rawTimes !== null && !Array.isArray(rawTimes)) {
    for (const id of RANGE_EXERCISE_ORDER) {
      const value = sanitizeBestTime((rawTimes as Record<string, unknown>)[id], RANGE_EXERCISES[id].timeLimitSec);
      if (value !== null) bestTimes[id] = value;
    }
  }
  return {
    bestTimeSec: sanitizeBestTime(src.bestTimeSec, RANGE_TIME_LIMIT_SEC),
    bestAccuracy: Math.round(clampNumber(src.bestAccuracy, base.bestAccuracy, 0, 1) * 100) / 100,
    runs: Math.round(clampNumber(src.runs, base.runs, 0, 1e9)),
    earned: Math.round(clampNumber(src.earned, base.earned, 0, 1e12)),
    bestTimes,
  };
}

/** Neue Übung starten (Standard: Präzision, 8 Treffer in 30 s wie bisher). */
export function startShootingRange(exercise: RangeExerciseId = 'precision'): ShootingRangeState {
  const def = RANGE_EXERCISES[exercise] ?? RANGE_EXERCISES.precision;
  return {
    active: true,
    elapsed: 0,
    timeLeft: def.timeLimitSec,
    hits: 0,
    headshots: 0,
    shots: 0,
    hitsNeeded: def.hitsNeeded,
    timeLimit: def.timeLimitSec,
    exercise: def.id,
    finished: false,
    completed: false,
    reason: null,
    accuracy: 0,
    reward: 0,
    finishTimeSec: 0,
  };
}

/** Braucht die Übung eine Schusswaffe mit Munition? (Nahkampf geht ohne Munition.) */
export function rangeExerciseNeedsAmmo(exercise: RangeExerciseId): boolean {
  return RANGE_EXERCISES[exercise].requires !== 'melee';
}

/**
 * Zählt ein Treffer für die Übung? Durchschlag braucht großes Kaliber
 * (Durchschlagswert > 0, ggf. mit Lauf), Nahkampf eine Nahkampfwaffe.
 */
export function rangeHitQualifies(
  exercise: RangeExerciseId,
  weapon: { kind: 'melee' | 'hitscan' | 'projectile' | 'throwable'; penetration: number },
): boolean {
  const requires = RANGE_EXERCISES[exercise].requires;
  if (requires === 'melee') return weapon.kind === 'melee';
  if (weapon.kind !== 'hitscan' && weapon.kind !== 'projectile') return false;
  if (requires === 'penetration') return weapon.penetration > 0;
  return true;
}

/** Zählt einen abgegebenen Schuss (Treffer oder Fehlschuss). */
export function registerRangeShot(state: ShootingRangeState, hit: boolean, headshot = false): void {
  if (!state.active || state.finished) return;
  countRangeShot(state);
  if (hit) countRangeHit(state, headshot);
}

/** Zählt nur den abgegebenen Schuss (für Projektile, deren Treffer später kommt). */
export function countRangeShot(state: ShootingRangeState): void {
  if (!state.active || state.finished) return;
  state.shots += 1;
  refreshRangeAccuracy(state);
  checkRangeProgress(state);
}

/** Zählt einen Treffer auf einer Schießstand-Scheibe. */
export function countRangeHit(state: ShootingRangeState, headshot = false): void {
  if (!state.active || state.finished) return;
  state.hits += 1;
  if (headshot) state.headshots += 1;
  refreshRangeAccuracy(state);
  checkRangeProgress(state);
}

export function refreshRangeAccuracy(state: ShootingRangeState): void {
  state.accuracy = state.shots > 0 ? Math.min(1, state.hits / state.shots) : 0;
}

export function checkRangeProgress(state: ShootingRangeState): void {
  if (!state.active || state.finished) return;
  if (state.hits >= state.hitsNeeded && state.shots >= state.hits) {
    finishShootingRange(state, 'completed');
  }
}

export function updateShootingRange(state: ShootingRangeState, dt: number): void {
  if (!state.active || state.finished) return;
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  state.elapsed += step;
  state.timeLeft = Math.max(0, state.timeLimit - state.elapsed);
  if (state.hits >= state.hitsNeeded) {
    finishShootingRange(state, 'completed');
  } else if (state.timeLeft <= 0) {
    finishShootingRange(state, 'timeout');
  }
}

/** Beendet die Übung und berechnet die Belohnung. Nochmaliger Aufruf ändert nichts. */
export function finishShootingRange(state: ShootingRangeState, reason: RangeFinishReason): ShootingRangeState {
  if (state.finished) return state;
  state.finished = true;
  state.active = false;
  state.reason = reason;
  state.accuracy = state.shots > 0 ? state.hits / state.shots : 0;
  state.finishTimeSec = Math.min(state.timeLimit, Math.round(state.elapsed * 10) / 10);
  if (reason === 'aborted') {
    state.completed = false;
    state.reward = 0;
    return state;
  }
  const multiplier = RANGE_EXERCISES[state.exercise ?? 'precision']?.rewardMultiplier ?? 1;
  if (reason === 'completed') {
    state.completed = true;
    const speed = Math.max(0, Math.floor(state.timeLeft)) * RANGE_SPEED_BONUS_PER_SEC;
    state.reward = Math.round(
      (RANGE_BASE_REWARD +
        state.accuracy * RANGE_ACCURACY_BONUS +
        speed +
        state.headshots * RANGE_HEADSHOT_BONUS) *
        multiplier,
    );
  } else {
    state.completed = false;
    state.reward = Math.round((state.hits / state.hitsNeeded) * RANGE_PARTIAL_REWARD * multiplier);
  }
  return state;
}

export interface RangeRewardUpdate {
  cash: number;
  save: ShootingRangeSave;
  newBest: boolean;
}

/** Schreibt die Übung in den Spielstand (Bestzeit je Übung und gesamt, nur bei geschaffter Übung). */
export function applyRangeResult(save: ShootingRangeSave, state: ShootingRangeState): RangeRewardUpdate {
  const prev = sanitizeShootingRangeSave(save);
  const exercise = isRangeExerciseId(state.exercise) ? state.exercise : 'precision';
  const next: ShootingRangeSave = {
    bestTimeSec: prev.bestTimeSec,
    bestAccuracy: Math.max(prev.bestAccuracy, Math.round(state.accuracy * 100) / 100),
    runs: prev.runs + 1,
    earned: prev.earned + Math.max(0, Math.round(state.reward)),
    bestTimes: { ...(prev.bestTimes ?? {}) },
  };
  let newBest = false;
  if (state.completed && state.finishTimeSec > 0) {
    const time = Math.round(state.finishTimeSec * 10) / 10;
    const prevExercise = next.bestTimes![exercise];
    if (prevExercise === undefined || time < prevExercise) {
      next.bestTimes![exercise] = time;
      newBest = true;
    }
    if (next.bestTimeSec === null || time < next.bestTimeSec) {
      next.bestTimeSec = time;
      newBest = true;
    }
  }
  return { cash: Math.max(0, Math.round(state.reward)), save: next, newBest };
}

export function formatRangeTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '–';
  return `${seconds.toFixed(1)} s`;
}

export function formatRangeAccuracy(accuracy: number): string {
  if (!Number.isFinite(accuracy) || accuracy <= 0) return '0 %';
  return `${Math.round(Math.min(1, accuracy) * 100)} %`;
}
