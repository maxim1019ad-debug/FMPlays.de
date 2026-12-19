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

export interface ShootingRangeSave {
  /** Beste Zeit in Sekunden für eine geschaffte Übung (null = noch keine). */
  bestTimeSec: number | null;
  /** Beste Trefferquote 0..1. */
  bestAccuracy: number;
  runs: number;
  /** Insgesamt verdientes Geld. */
  earned: number;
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
  return { bestTimeSec: null, bestAccuracy: 0, runs: 0, earned: 0 };
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function sanitizeShootingRangeSave(raw: unknown): ShootingRangeSave {
  const base = createDefaultShootingRangeSave();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return base;
  const src = raw as Record<string, unknown>;
  const best = src.bestTimeSec;
  return {
    bestTimeSec:
      typeof best === 'number' && Number.isFinite(best) && best > 0 && best <= RANGE_TIME_LIMIT_SEC
        ? Math.round(best * 10) / 10
        : base.bestTimeSec,
    bestAccuracy: Math.round(clampNumber(src.bestAccuracy, base.bestAccuracy, 0, 1) * 100) / 100,
    runs: Math.round(clampNumber(src.runs, base.runs, 0, 1e9)),
    earned: Math.round(clampNumber(src.earned, base.earned, 0, 1e12)),
  };
}

export function startShootingRange(): ShootingRangeState {
  return {
    active: true,
    elapsed: 0,
    timeLeft: RANGE_TIME_LIMIT_SEC,
    hits: 0,
    headshots: 0,
    shots: 0,
    hitsNeeded: RANGE_HITS_NEEDED,
    timeLimit: RANGE_TIME_LIMIT_SEC,
    finished: false,
    completed: false,
    reason: null,
    accuracy: 0,
    reward: 0,
    finishTimeSec: 0,
  };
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
  if (reason === 'completed') {
    state.completed = true;
    const speed = Math.max(0, Math.floor(state.timeLeft)) * RANGE_SPEED_BONUS_PER_SEC;
    state.reward = Math.round(
      RANGE_BASE_REWARD +
        state.accuracy * RANGE_ACCURACY_BONUS +
        speed +
        state.headshots * RANGE_HEADSHOT_BONUS,
    );
  } else {
    state.completed = false;
    state.reward = Math.round((state.hits / state.hitsNeeded) * RANGE_PARTIAL_REWARD);
  }
  return state;
}

export interface RangeRewardUpdate {
  cash: number;
  save: ShootingRangeSave;
  newBest: boolean;
}

/** Schreibt die Übung in den Spielstand (Bestzeit nur bei geschaffter Übung). */
export function applyRangeResult(save: ShootingRangeSave, state: ShootingRangeState): RangeRewardUpdate {
  const prev = sanitizeShootingRangeSave(save);
  const next: ShootingRangeSave = {
    bestTimeSec: prev.bestTimeSec,
    bestAccuracy: Math.max(prev.bestAccuracy, Math.round(state.accuracy * 100) / 100),
    runs: prev.runs + 1,
    earned: prev.earned + Math.max(0, Math.round(state.reward)),
  };
  let newBest = false;
  if (state.completed && state.finishTimeSec > 0) {
    if (next.bestTimeSec === null || state.finishTimeSec < next.bestTimeSec) {
      next.bestTimeSec = Math.round(state.finishTimeSec * 10) / 10;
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
