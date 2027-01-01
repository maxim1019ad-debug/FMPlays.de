/**
 * Vollgas v1.24: Tages-Challenge mit Serie, nur in localStorage.
 * Jeden Tag genau eine Challenge; erledigt gibt Bonusgeld, die Serie reißt bei einem Tag Pause.
 */
import { dateKey, type FinishPayload, type MissionDef } from './missions.ts';

export const CHALLENGE_STORAGE_KEY = 'fmplays_vollgas_challenge_v1';

export type ChallengeKind = 'passkurier' | 'clean-landings' | 'race-clean' | 'mission';

export interface DailyChallengeDef {
  id: string;
  title: string;
  description: string;
  reward: number;
  kind: ChallengeKind;
  missionId?: string;
  maxTime?: number;
  target: number;
}

export const DAILY_CHALLENGES: readonly DailyChallengeDef[] = [
  {
    id: 'passkurier-90',
    title: 'Passkurier unter 90 s',
    description: 'Schaffe den Passkurier in unter 90 Sekunden.',
    reward: 700,
    kind: 'passkurier',
    missionId: 'kurier-pass',
    maxTime: 90,
    target: 1,
  },
  {
    id: 'clean-landings-3',
    title: 'Drei saubere Landungen',
    description: 'Lande heute dreimal sauber im Stuntpark.',
    reward: 500,
    kind: 'clean-landings',
    target: 3,
  },
  {
    id: 'rennen-clean',
    title: 'Rennen ohne Wandkontakt',
    description: 'Beende ein Rennen ohne eine einzige Wandkorrektur.',
    reward: 650,
    kind: 'race-clean',
    target: 1,
  },
  {
    id: 'schanzen-clean',
    title: 'Schanzensprung sauber',
    description: 'Schaffe den Schanzensprung mit sauberer Landung.',
    reward: 450,
    kind: 'mission',
    missionId: 'schanzensprung',
    target: 1,
  },
];

interface DateParts {
  y: number;
  m: number;
  d: number;
}

function parseDateKey(key: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const date = new Date(y, m - 1, d, 12);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return { y, m, d };
}

/** Vorheriger lokaler Kalendertag als JJJJ-MM-TT. */
export function previousDateKey(key: string): string {
  const parts = parseDateKey(key);
  if (!parts) return key;
  return dateKey(new Date(parts.y, parts.m - 1, parts.d - 1, 12));
}

function dayNumber(key: string): number {
  const parts = parseDateKey(key);
  if (!parts) return 0;
  return Math.floor(Date.UTC(parts.y, parts.m - 1, parts.d) / 86_400_000);
}

/** Deterministisch genau eine Challenge pro lokalem Kalendertag. */
export function dailyChallengeFor(key: string): DailyChallengeDef {
  const count = DAILY_CHALLENGES.length;
  const index = ((dayNumber(key) % count) + count) % count;
  return DAILY_CHALLENGES[index]!;
}

export interface ChallengeStore {
  /** Datum der zuletzt erledigten Tages-Challenge. */
  lastDoneDate: string | null;
  /** Serie bis einschließlich lastDoneDate. */
  streak: number;
  /** Tag, für den cleanLandings gezählt wurden. */
  todayDate: string;
  /** Saubere Landungen am todayDate (für die Challenge "Drei saubere Landungen"). */
  cleanLandings: number;
}

export function emptyChallengeStore(today: string): ChallengeStore {
  return { lastDoneDate: null, streak: 0, todayDate: today, cleanLandings: 0 };
}

function sanitizeDate(raw: unknown): string | null {
  return typeof raw === 'string' && parseDateKey(raw) ? raw : null;
}

function clampCount(value: unknown, hi: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 0;
  return Math.min(hi, Math.max(0, n));
}

/**
 * Hält den Stand aktuell: Heute-Zähler bei Tageswechsel zurücksetzen,
 * Serie nach einem Tag Pause auf 0 setzen (redundant zu lastDoneDate).
 */
export function normalizeChallenge(store: ChallengeStore, today: string): ChallengeStore {
  const day = parseDateKey(today) ? today : dateKey(new Date());
  const yesterday = previousDateKey(day);
  let lastDoneDate = sanitizeDate(store.lastDoneDate);
  let streak = clampCount(store.streak, 100_000);
  if (lastDoneDate !== day && lastDoneDate !== yesterday) {
    lastDoneDate = null;
    streak = 0;
  } else if (streak === 0) {
    streak = 1;
  }
  const sameDay = sanitizeDate(store.todayDate) === day;
  return {
    lastDoneDate,
    streak,
    todayDate: day,
    cleanLandings: sameDay ? clampCount(store.cleanLandings, 99) : 0,
  };
}

export function parseChallengeStore(raw: string | null, today: string = dateKey(new Date())): ChallengeStore {
  const day = parseDateKey(today) ? today : dateKey(new Date());
  if (!raw) return emptyChallengeStore(day);
  try {
    const data = JSON.parse(raw) as { lastDoneDate?: unknown; streak?: unknown; todayDate?: unknown; cleanLandings?: unknown };
    return normalizeChallenge(
      {
        lastDoneDate: typeof data.lastDoneDate === 'string' ? data.lastDoneDate : null,
        streak: typeof data.streak === 'number' ? data.streak : 0,
        todayDate: typeof data.todayDate === 'string' ? data.todayDate : day,
        cleanLandings: typeof data.cleanLandings === 'number' ? data.cleanLandings : 0,
      },
      day,
    );
  } catch {
    return emptyChallengeStore(day);
  }
}

export function serializeChallengeStore(store: ChallengeStore): string {
  return JSON.stringify({
    v: 1,
    lastDoneDate: store.lastDoneDate,
    streak: store.streak,
    todayDate: store.todayDate,
    cleanLandings: store.cleanLandings,
  });
}

export function sameChallenge(a: ChallengeStore, b: ChallengeStore): boolean {
  return (
    a.lastDoneDate === b.lastDoneDate &&
    a.streak === b.streak &&
    a.todayDate === b.todayDate &&
    a.cleanLandings === b.cleanLandings
  );
}

export interface ChallengeProgress {
  current: number;
  target: number;
}

export function isChallengeDone(store: ChallengeStore, today: string): boolean {
  return normalizeChallenge(store, today).lastDoneDate === today;
}

export function challengeProgress(def: DailyChallengeDef, store: ChallengeStore, today: string): ChallengeProgress {
  const normalized = normalizeChallenge(store, today);
  if (def.kind === 'clean-landings') {
    const target = Math.max(1, def.target);
    return { current: Math.min(normalized.cleanLandings, target), target };
  }
  return { current: normalized.lastDoneDate === today ? 1 : 0, target: 1 };
}

export interface ChallengeStep {
  store: ChallengeStore;
  completed: boolean;
  reward: number;
}

function completeChallenge(store: ChallengeStore, today: string, def: DailyChallengeDef): ChallengeStep {
  const yesterday = previousDateKey(today);
  const streak = store.lastDoneDate === yesterday ? store.streak + 1 : 1;
  return { store: { ...store, lastDoneDate: today, streak }, completed: true, reward: def.reward };
}

/** Eine saubere Landung im Stuntpark zählt für die heutige Challenge. */
export function applyCleanLanding(store: ChallengeStore, today: string): ChallengeStep {
  const def = dailyChallengeFor(today);
  const normalized = normalizeChallenge(store, today);
  if (def.kind !== 'clean-landings' || normalized.lastDoneDate === today) {
    return { store: normalized, completed: false, reward: 0 };
  }
  const cleanLandings = Math.min(99, normalized.cleanLandings + 1);
  const next = { ...normalized, cleanLandings };
  if (cleanLandings >= Math.max(1, def.target)) return completeChallenge(next, today, def);
  return { store: next, completed: false, reward: 0 };
}

/** Prüft einen abgeschlossenen Auftrag gegen die heutige Challenge. */
export function applyMissionChallenge(
  store: ChallengeStore,
  today: string,
  mission: MissionDef,
  result: FinishPayload,
): ChallengeStep {
  const def = dailyChallengeFor(today);
  const normalized = normalizeChallenge(store, today);
  if (normalized.lastDoneDate === today || !result.success) {
    return { store: normalized, completed: false, reward: 0 };
  }
  let ok = false;
  if (def.kind === 'passkurier') {
    ok = mission.id === def.missionId && (result.timeUsed ?? Infinity) < (def.maxTime ?? 90);
  } else if (def.kind === 'mission') {
    ok = mission.id === def.missionId;
  } else if (def.kind === 'race-clean') {
    ok = mission.type === 'rennen' && (result.wallCorrections ?? 0) === 0;
  }
  if (!ok) return { store: normalized, completed: false, reward: 0 };
  return completeChallenge(normalized, today, def);
}
