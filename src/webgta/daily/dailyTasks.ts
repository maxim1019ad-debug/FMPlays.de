/**
 * Tagesaufgaben, Wochenziel und Serie (v9.0).
 * Reine Logik ohne DOM/Three: Auswahl aus festem Vorrat, Fortschritt, Belohnungen,
 * Serie, Wochenziel und Spielstand (additiv, alte Stände bleiben lesbar).
 *
 * Anti-Uhrzeitmanipulation: Der Spieltag kommt ausschließlich aus dem Spielstand
 * (Spielzeit), nie aus Date.now(). Der letzte gesehene Spieltag läuft nur vorwärts;
 * ein zurückgedrehter Stand holt keine Aufgaben oder Belohnungen erneut.
 */

export const DAILY_TASK_COUNT = 3;
export const WEEKLY_GOAL_DAYS = 3;
export const WEEK_LENGTH_DAYS = 7;
export const DAILY_ALL_BONUS = 300;
export const STREAK_BONUS_STEP = 40;
export const STREAK_BONUS_CAP_DAYS = 7;
export const WEEKLY_REWARD = 600;
export const DISCOUNT_DAYS = 2;
export const MAX_EFFORT_BUDGET = 5;
export const MAX_DISCOUNT_PCT = 50;

export type DailyTaskId =
  | 'tow3'
  | 'fish2'
  | 'heist-clean'
  | 'bike-2km'
  | 'friend-favor'
  | 'race-win'
  | 'job1'
  | 'side1';

export type DailyEventKind =
  | 'tow'
  | 'fish'
  | 'heistClean'
  | 'bikeMeters'
  | 'favor'
  | 'raceWin'
  | 'job'
  | 'sideMission';

export type DailyConfidence = 'cash' | 'discount' | 'achievement';

export type DailyReward =
  | { kind: 'cash'; amount: number }
  | { kind: 'discount'; pct: number; days: number }
  | { kind: 'achievement'; id: string; title: string };

export interface DailyTaskDef {
  id: DailyTaskId;
  title: string;
  description: string;
  event: DailyEventKind;
  target: number;
  unit: string;
  effort: number;
  /** Aufgaben mit gleicher Gruppe werden nie gemeinsam gezogen. */
  conflictGroup: 'long' | null;
  /** Mindestfortschritt, damit die Aufgabe fair lösbar ist. */
  requires: keyof DailyEligibility | null;
  reward: DailyReward;
}

export const DAILY_TASK_ORDER: readonly DailyTaskId[] = [
  'tow3',
  'fish2',
  'heist-clean',
  'bike-2km',
  'friend-favor',
  'race-win',
  'job1',
  'side1',
];

export const DAILY_TASK_DEFS: Readonly<Record<DailyTaskId, DailyTaskDef>> = {
  tow3: {
    id: 'tow3',
    title: 'Abschleppdienst',
    description: '3 liegengebliebene Autos abschleppen',
    event: 'tow',
    target: 3,
    unit: 'Autos',
    effort: 2,
    conflictGroup: null,
    requires: null,
    reward: { kind: 'cash', amount: 180 },
  },
  fish2: {
    id: 'fish2',
    title: 'Anglerrunde',
    description: '2 Fische am Angelsteg fangen',
    event: 'fish',
    target: 2,
    unit: 'Fische',
    effort: 1,
    conflictGroup: null,
    requires: 'rod',
    reward: { kind: 'cash', amount: 150 },
  },
  'heist-clean': {
    id: 'heist-clean',
    title: 'Sauberer Coup',
    description: 'Einen Heist ohne Alarm abschließen',
    event: 'heistClean',
    target: 1,
    unit: 'Heist',
    effort: 3,
    conflictGroup: 'long',
    requires: 'heistReady',
    reward: { kind: 'cash', amount: 400 },
  },
  'bike-2km': {
    id: 'bike-2km',
    title: 'Motorradrunde',
    description: '2 km mit dem Motorrad fahren',
    event: 'bikeMeters',
    target: 2000,
    unit: 'm',
    effort: 2,
    conflictGroup: null,
    requires: 'motorcycle',
    reward: { kind: 'discount', pct: 20, days: DISCOUNT_DAYS },
  },
  'friend-favor': {
    id: 'friend-favor',
    title: 'Guter Freund',
    description: 'Einem Freund mit einer gemeinsamen Aktivität helfen',
    event: 'favor',
    target: 1,
    unit: 'Aktivität',
    effort: 2,
    conflictGroup: 'long',
    requires: 'multiplayer',
    reward: { kind: 'achievement', id: 'daily_guter_freund', title: 'Guter Freund' },
  },
  'race-win': {
    id: 'race-win',
    title: 'Rennsieg',
    description: 'Ein Straßenrennen gewinnen',
    event: 'raceWin',
    target: 1,
    unit: 'Sieg',
    effort: 2,
    conflictGroup: null,
    requires: null,
    reward: { kind: 'cash', amount: 250 },
  },
  job1: {
    id: 'job1',
    title: 'Schichtdienst',
    description: 'Einen Job oder eine Schicht abschließen',
    event: 'job',
    target: 1,
    unit: 'Job',
    effort: 1,
    conflictGroup: null,
    requires: null,
    reward: { kind: 'discount', pct: 15, days: DISCOUNT_DAYS },
  },
  side1: {
    id: 'side1',
    title: 'Nachbarschaftshilfe',
    description: 'Eine Nebenmission abschließen',
    event: 'sideMission',
    target: 1,
    unit: 'Mission',
    effort: 1,
    conflictGroup: null,
    requires: null,
    reward: { kind: 'cash', amount: 140 },
  },
};

export interface DailyEligibility {
  /** Planungstisch bekannt und mindestens ein Heist gerade verfügbar. */
  heistReady: boolean;
  /** Angelrute im Besitz. */
  rod: boolean;
  /** Motorrad im Besitz (Garage/Einlagerung). */
  motorcycle: boolean;
  /** Schon einmal eine gemeinsame Multiplayer-Aktivität abgeschlossen. */
  multiplayer: boolean;
}

export const FULL_ELIGIBILITY: DailyEligibility = {
  heistReady: true,
  rod: true,
  motorcycle: true,
  multiplayer: true,
};

/** Immer lösbare Aufgaben (unabhängig vom Fortschritt). */
export const ALWAYS_ELIGIBLE_TASKS: readonly DailyTaskId[] = ['tow3', 'race-win', 'job1', 'side1'];

export function isDailyTaskId(value: unknown): value is DailyTaskId {
  return typeof value === 'string' && (DAILY_TASK_ORDER as readonly string[]).includes(value);
}

export function isTaskEligible(id: DailyTaskId, eligibility: DailyEligibility): boolean {
  const def = DAILY_TASK_DEFS[id];
  if (!def.requires) return true;
  return eligibility[def.requires] === true;
}

/* ------------------------------------------------------------------ Spielstand (additiv) */

export interface DailyTaskProgress {
  id: DailyTaskId;
  progress: number;
  done: boolean;
}

export interface DailyWeeklySave {
  /** Erster Spieltag des laufenden 7-Tage-Fensters. */
  startDay: number;
  /** Komplett erledigte Spieltage im laufenden Fenster. */
  completedDays: number;
  claimed: boolean;
}

export interface DailyDiscountSave {
  pct: number;
  /** Gültig bis einschließlich diesem Spieltag. */
  untilDay: number;
}

export interface DailyTasksSave {
  /** Spieltag, für den die aktuellen Aufgaben gelten (0 = noch nie initialisiert). */
  day: number;
  /** Höchster gesehener Spieltag (läuft nur vorwärts). */
  lastSeenDay: number;
  tasks: DailyTaskProgress[];
  streak: number;
  bestStreak: number;
  /** Spieltag, an dem die Serie zuletzt gewachsen ist. */
  streakDay: number;
  /** Spieltag, an dem zuletzt alle drei Aufgaben erledigt wurden. */
  completedDay: number;
  weekly: DailyWeeklySave;
  discount: DailyDiscountSave | null;
  flags: {
    heistTableKnown: boolean;
    playedMultiplayer: boolean;
  };
  totalTasksCompleted: number;
  totalDaysCompleted: number;
}

export function createDefaultDailyTasksSave(): DailyTasksSave {
  return {
    day: 0,
    lastSeenDay: 0,
    tasks: [],
    streak: 0,
    bestStreak: 0,
    streakDay: 0,
    completedDay: 0,
    weekly: { startDay: 0, completedDays: 0, claimed: false },
    discount: null,
    flags: { heistTableKnown: false, playedMultiplayer: false },
    totalTasksCompleted: 0,
    totalDaysCompleted: 0,
  };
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

/** Bereinigt den dailyTasks-Teil; alte Stände ohne Feld bekommen leere Standardwerte. */
export function sanitizeDailyTasksSave(raw: unknown): DailyTasksSave {
  const out = createDefaultDailyTasksSave();
  const src = asRecord(raw);
  const lastSeenDay = clampInt(src.lastSeenDay, 0, 100000, 0);
  const day = clampInt(src.day, 0, 100000, 0);
  // Der letzte gesehene Tag läuft nie rückwärts.
  out.lastSeenDay = Math.max(lastSeenDay, day);
  out.day = day;
  if (day > 0 && out.lastSeenDay > day) out.day = out.lastSeenDay;
  out.streak = clampInt(src.streak, 0, 100000, 0);
  out.bestStreak = Math.max(out.streak, clampInt(src.bestStreak, 0, 100000, 0));
  out.streakDay = clampInt(src.streakDay, 0, 100000, 0);
  out.completedDay = clampInt(src.completedDay, 0, 100000, 0);
  out.totalTasksCompleted = clampInt(src.totalTasksCompleted, 0, 1e7, 0);
  out.totalDaysCompleted = clampInt(src.totalDaysCompleted, 0, 1e6, 0);

  const weeklyRaw = asRecord(src.weekly);
  out.weekly = {
    startDay: clampInt(weeklyRaw.startDay, 0, 100000, 0),
    completedDays: clampInt(weeklyRaw.completedDays, 0, WEEK_LENGTH_DAYS, 0),
    claimed: weeklyRaw.claimed === true,
  };

  const discountRaw = asRecord(src.discount);
  const pct = clampInt(discountRaw.pct, 0, MAX_DISCOUNT_PCT, 0);
  const untilDay = clampInt(discountRaw.untilDay, 0, 100000, 0);
  out.discount = pct > 0 && untilDay > 0 ? { pct, untilDay } : null;

  const flagsRaw = asRecord(src.flags);
  out.flags = {
    heistTableKnown: flagsRaw.heistTableKnown === true,
    playedMultiplayer: flagsRaw.playedMultiplayer === true,
  };

  const tasks: DailyTaskProgress[] = [];
  if (out.day > 0 && Array.isArray(src.tasks)) {
    for (const item of src.tasks) {
      const rec = asRecord(item);
      if (!isDailyTaskId(rec.id)) continue;
      if (tasks.some((t) => t.id === rec.id)) continue;
      const def = DAILY_TASK_DEFS[rec.id];
      const progress = clampInt(rec.progress, 0, def.target, 0);
      tasks.push({ id: rec.id, progress, done: progress >= def.target || rec.done === true });
      if (tasks.length >= DAILY_TASK_COUNT) break;
    }
  }
  out.tasks = tasks;
  for (const task of out.tasks) {
    if (task.done) task.progress = DAILY_TASK_DEFS[task.id].target;
  }
  return out;
}

function cloneSave(save: DailyTasksSave): DailyTasksSave {
  return {
    ...save,
    tasks: save.tasks.map((t) => ({ ...t })),
    weekly: { ...save.weekly },
    discount: save.discount ? { ...save.discount } : null,
    flags: { ...save.flags },
  };
}

/* ------------------------------------------------------------------ Ziehung (deterministisch) */

function hashSeed(seed: number): number {
  let x = (seed >>> 0) + 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(list: readonly T[], rand: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function pickThree(
  candidates: readonly DailyTaskId[],
  rand: () => number,
  respectBudget: boolean,
): DailyTaskId[] | null {
  const order = shuffled(candidates, rand);
  const chosen: DailyTaskId[] = [];
  let effort = 0;
  const groups = new Set<string>();

  const search = (start: number): boolean => {
    if (chosen.length === DAILY_TASK_COUNT) return true;
    if (start >= order.length) return false;
    if (order.length - start < DAILY_TASK_COUNT - chosen.length) return false;
    for (let i = start; i < order.length; i += 1) {
      const id = order[i]!;
      const def = DAILY_TASK_DEFS[id];
      if (def.conflictGroup && groups.has(def.conflictGroup)) continue;
      if (respectBudget && effort + def.effort > MAX_EFFORT_BUDGET) continue;
      chosen.push(id);
      effort += def.effort;
      if (def.conflictGroup) groups.add(def.conflictGroup);
      if (search(i + 1)) return true;
      chosen.pop();
      effort -= def.effort;
      if (def.conflictGroup) groups.delete(def.conflictGroup);
    }
    return false;
  };
  return search(0) ? chosen : null;
}

/**
 * Zieht die drei Tagesaufgaben für einen Spieltag aus dem festen Vorrat.
 * Deterministisch je Spieltag (Neuladen bringt dieselben Aufgaben), nur lösbare Aufgaben,
 * keine zwei langen Aufgaben, begrenztes Gesamtaufwand-Budget.
 */
export function drawDailyTasks(day: number, eligibility: DailyEligibility): DailyTaskId[] {
  const safeDay = Math.max(1, Math.round(Number.isFinite(day) ? day : 1));
  const candidates = DAILY_TASK_ORDER.filter((id) => isTaskEligible(id, eligibility));
  const baseSeed = hashSeed(safeDay * 7919 + 17);
  // Erst mit Budget versuchen; falls die Auswahl dadurch zu klein würde, ohne Budget (Konflikte bleiben).
  for (const respectBudget of [true, false]) {
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const picked = pickThree(candidates, mulberry32(hashSeed(baseSeed + attempt * 104729)), respectBudget);
      if (picked) {
        const set = new Set(picked);
        return DAILY_TASK_ORDER.filter((id) => set.has(id));
      }
    }
  }
  // Fallback (nicht erwartet, da mindestens 4 Aufgaben immer lösbar sind).
  return candidates.slice(0, DAILY_TASK_COUNT);
}

/* ------------------------------------------------------------------ Sync / Fortschritt / Belohnungen */

export type DailyEvent =
  | { type: 'taskDone'; taskId: DailyTaskId; title: string; rewardText: string }
  | { type: 'cash'; amount: number; label: string }
  | { type: 'achievement'; id: string; title: string }
  | { type: 'discount'; pct: number; days: number; untilDay: number }
  | { type: 'dayComplete'; day: number; streak: number; bonusCash: number; streakCash: number }
  | { type: 'weekly'; cash: number; goalDays: number };

export interface DailyResult {
  save: DailyTasksSave;
  changed: boolean;
  events: DailyEvent[];
}

export interface DailySyncInput {
  day: number;
  eligibility: DailyEligibility;
}

export function rewardLabel(reward: DailyReward): string {
  if (reward.kind === 'cash') return `${reward.amount} $`;
  if (reward.kind === 'discount') return `Rabatt ${reward.pct} % (${reward.days} Spieltage)`;
  return `Erfolg „${reward.title}“`;
}

export function streakBonusFor(streak: number): number {
  const days = Math.max(0, Math.min(STREAK_BONUS_CAP_DAYS, Math.round(Number.isFinite(streak) ? streak : 0)));
  return days * STREAK_BONUS_STEP;
}

function tasksAllDone(save: DailyTasksSave): boolean {
  return save.tasks.length === DAILY_TASK_COUNT && save.tasks.every((task) => task.done);
}

/** Setzt einen Fortschritts-Flag (z. B. Planungstisch gesehen). Additiv und idempotent. */
export function markDailyFlag(
  save: DailyTasksSave,
  flag: 'heistTableKnown' | 'playedMultiplayer',
): DailyResult {
  const next = cloneSave(save);
  if (next.flags[flag]) return { save: next, changed: false, events: [] };
  next.flags[flag] = true;
  return { save: next, changed: true, events: [] };
}

/**
 * Bringt den Aufgabenstand auf den aktuellen Spieltag:
 * - erster Start: Aufgaben für den Tag ziehen
 * - neuer Tag: alte Aufgaben ohne Abschluss setzen die Serie zurück, neue Aufgaben ziehen,
 *   Wochenfenster weiterdrehen, abgelaufenen Rabatt entfernen
 * - zurückgedrehter Spieltag (Uhrzeitmanipulation): nichts passiert
 */
export function syncDailyTasks(save: DailyTasksSave, input: DailySyncInput): DailyResult {
  const requested = Math.max(1, Math.round(Number.isFinite(input.day) ? input.day : 1));
  const lastSeen = Math.max(0, Math.round(Number.isFinite(save.lastSeenDay) ? save.lastSeenDay : 0));
  const effective = Math.max(requested, lastSeen);
  const next = cloneSave(save);
  let changed = false;

  if (next.day <= 0) {
    // Erster Start: Aufgaben für den Tag ziehen.
    next.day = effective;
    next.lastSeenDay = effective;
    next.tasks = drawDailyTasks(effective, input.eligibility).map((id) => ({ id, progress: 0, done: false }));
    next.weekly = { startDay: effective, completedDays: 0, claimed: false };
    next.streak = 0;
    next.streakDay = 0;
    next.completedDay = 0;
    changed = true;
  } else if (effective > next.day) {
    const oldDay = next.day;
    // Serie: verpasster Tag oder Lücke setzt zurück.
    if (next.completedDay !== oldDay || effective > oldDay + 1) {
      if (next.streak !== 0) {
        next.streak = 0;
        changed = true;
      }
    }
    // Wochenfenster weiterdrehen (auch bei großen Sprüngen).
    if (next.weekly.startDay <= 0) {
      next.weekly = { startDay: effective, completedDays: 0, claimed: false };
      changed = true;
    } else if (effective >= next.weekly.startDay + WEEK_LENGTH_DAYS) {
      const weeks = Math.floor((effective - next.weekly.startDay) / WEEK_LENGTH_DAYS);
      next.weekly = {
        startDay: next.weekly.startDay + weeks * WEEK_LENGTH_DAYS,
        completedDays: 0,
        claimed: false,
      };
      changed = true;
    }
    next.day = effective;
    next.tasks = drawDailyTasks(effective, input.eligibility).map((id) => ({ id, progress: 0, done: false }));
    changed = true;
  } else if (next.day !== effective) {
    // Sollte durch sanitize nicht vorkommen; defensiv korrigieren.
    next.day = effective;
    changed = true;
  }

  if (next.lastSeenDay < effective) {
    next.lastSeenDay = effective;
    changed = true;
  }

  // Abgelaufene Rabattmarke entfernen.
  if (next.discount && effective > next.discount.untilDay) {
    next.discount = null;
    changed = true;
  }

  // Defekte/leere Aufgabenliste für einen laufenden Tag neu ziehen.
  if (next.day > 0 && next.tasks.length !== DAILY_TASK_COUNT) {
    next.tasks = drawDailyTasks(next.day, input.eligibility).map((id) => ({ id, progress: 0, done: false }));
    changed = true;
  }

  return { save: next, changed, events: [] };
}

/**
 * Verbucht ein Spielereignis auf die Aufgaben des aktuellen Spieltags.
 * Belohnungen werden genau einmal vergeben; Abschluss aller drei gibt Zusatz-,
 * Serien- und ggf. Wochenbelohnung.
 */
export function recordDailyEvent(
  save: DailyTasksSave,
  input: { day: number; kind: DailyEventKind; amount?: number },
): DailyResult {
  const requested = Math.max(1, Math.round(Number.isFinite(input.day) ? input.day : 1));
  const next = cloneSave(save);
  const events: DailyEvent[] = [];
  if (next.day <= 0 || requested !== next.day) {
    return { save: next, changed: false, events };
  }
  const amount =
    typeof input.amount === 'number' && Number.isFinite(input.amount) ? Math.max(0, input.amount) : 1;
  if (amount <= 0) return { save: next, changed: false, events };
  let changed = false;

  for (const task of next.tasks) {
    if (task.done) continue;
    const def = DAILY_TASK_DEFS[task.id];
    if (def.event !== input.kind) continue;
    task.progress = Math.min(def.target, task.progress + amount);
    changed = true;
    if (task.progress < def.target) continue;
    task.done = true;
    next.totalTasksCompleted += 1;
    events.push({ type: 'taskDone', taskId: def.id, title: def.title, rewardText: rewardLabel(def.reward) });
    const reward = def.reward;
    if (reward.kind === 'cash') {
      events.push({ type: 'cash', amount: reward.amount, label: `Tagesaufgabe: ${def.title}` });
    } else if (reward.kind === 'achievement') {
      events.push({ type: 'achievement', id: reward.id, title: reward.title });
    } else {
      const untilDay = next.day + Math.max(1, reward.days) - 1;
      // Höherer Rabatt gewinnt; sonst bis zum späteren Tag verlängern.
      if (!next.discount || reward.pct > next.discount.pct || untilDay > next.discount.untilDay) {
        next.discount = {
          pct: Math.min(MAX_DISCOUNT_PCT, reward.pct),
          untilDay: Math.max(untilDay, next.discount?.untilDay ?? 0),
        };
      }
      events.push({ type: 'discount', pct: reward.pct, days: reward.days, untilDay });
    }
  }

  if (changed && tasksAllDone(next) && next.completedDay !== next.day) {
    next.completedDay = next.day;
    next.totalDaysCompleted += 1;
    if (next.streakDay === next.day) {
      // Serie für diesen Tag schon gezählt.
    } else if (next.streakDay === next.day - 1) {
      next.streak += 1;
      next.streakDay = next.day;
    } else {
      next.streak = 1;
      next.streakDay = next.day;
    }
    next.bestStreak = Math.max(next.bestStreak, next.streak);

    const streakCash = streakBonusFor(next.streak);
    events.push({
      type: 'dayComplete',
      day: next.day,
      streak: next.streak,
      bonusCash: DAILY_ALL_BONUS,
      streakCash,
    });
    events.push({ type: 'cash', amount: DAILY_ALL_BONUS, label: 'Alle Tagesaufgaben erledigt' });
    if (streakCash > 0) {
      events.push({ type: 'cash', amount: streakCash, label: `Serienbonus (${next.streak} Tage)` });
    }

    // Wochenziel: komplette Spieltage im laufenden 7-Tage-Fenster.
    if (next.weekly.startDay <= 0) {
      next.weekly = { startDay: next.day, completedDays: 0, claimed: false };
    }
    if (next.day >= next.weekly.startDay && next.day < next.weekly.startDay + WEEK_LENGTH_DAYS) {
      next.weekly = { ...next.weekly, completedDays: Math.min(WEEK_LENGTH_DAYS, next.weekly.completedDays + 1) };
    }
    if (next.weekly.completedDays >= WEEKLY_GOAL_DAYS && !next.weekly.claimed) {
      next.weekly = { ...next.weekly, claimed: true };
      events.push({ type: 'weekly', cash: WEEKLY_REWARD, goalDays: WEEKLY_GOAL_DAYS });
      events.push({ type: 'cash', amount: WEEKLY_REWARD, label: 'Wochenziel erreicht' });
    }
  }

  return { save: next, changed, events };
}

/* ------------------------------------------------------------------ Anzeige-Helfer */

export interface DailyTaskView {
  id: DailyTaskId;
  title: string;
  description: string;
  progress: number;
  target: number;
  progressText: string;
  fraction: number;
  done: boolean;
  rewardKind: DailyConfidence;
  rewardLabel: string;
}

export function formatTaskProgress(progress: number, target: number, unit: string): string {
  const p = Math.max(0, Math.min(target, Math.round(progress)));
  if (unit === 'm') return `${p} / ${target} m`;
  if (unit === 'Autos' || unit === 'Fische') return `${p} / ${target} ${unit}`;
  return `${p} / ${target}`;
}

export function dailyTaskViews(save: DailyTasksSave): DailyTaskView[] {
  return save.tasks.map((task) => {
    const def = DAILY_TASK_DEFS[task.id];
    return {
      id: task.id,
      title: def.title,
      description: def.description,
      progress: task.progress,
      target: def.target,
      progressText: formatTaskProgress(task.progress, def.target, def.unit),
      fraction: def.target > 0 ? Math.max(0, Math.min(1, task.progress / def.target)) : 0,
      done: task.done,
      rewardKind: def.reward.kind,
      rewardLabel: rewardLabel(def.reward),
    };
  });
}

export interface DailyWeeklyView {
  completedDays: number;
  goalDays: number;
  claimed: boolean;
  daysLeft: number;
  rewardCash: number;
}

export function dailyWeeklyView(save: DailyTasksSave, currentDay: number): DailyWeeklyView {
  const startDay = save.weekly.startDay > 0 ? save.weekly.startDay : Math.max(1, Math.round(currentDay));
  const day = Math.max(1, Math.round(currentDay));
  const daysLeft = Math.max(0, startDay + WEEK_LENGTH_DAYS - day);
  return {
    completedDays: Math.max(0, Math.min(WEEK_LENGTH_DAYS, save.weekly.completedDays)),
    goalDays: WEEKLY_GOAL_DAYS,
    claimed: save.weekly.claimed,
    daysLeft,
    rewardCash: WEEKLY_REWARD,
  };
}

export function activeDailyDiscount(
  save: DailyTasksSave,
  currentDay: number,
): DailyDiscountSave | null {
  const d = save.discount;
  const day = Math.max(1, Math.round(currentDay));
  if (!d || d.pct <= 0) return null;
  return day <= d.untilDay ? d : null;
}

export function dailyDiscountPct(save: DailyTasksSave | undefined | null, currentDay: number): number {
  if (!save) return 0;
  return activeDailyDiscount(save, currentDay)?.pct ?? 0;
}
