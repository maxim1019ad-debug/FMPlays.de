const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const ROTATION_EPOCH_UTC = Date.UTC(2026, 0, 5);
const QUEST_PROGRESS_KEY = 'fmplays-weekly-quest-progress-v1';

export interface WeeklyQuest {
  id: string;
  title: string;
  metric: 'distance' | 'coins' | 'runs';
  target: number;
}

export interface WeeklyRotation {
  weekId: number;
  skinIds: string[];
  boardIds: string[];
  quest: WeeklyQuest;
}

export interface SeasonalEventSnapshot {
  winterActive: boolean;
  newYearCountdown: {
    expired: boolean;
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
    targetAt: number;
  };
  rotation: WeeklyRotation;
}

const ROTATIONS: Array<Omit<WeeklyRotation, 'weekId'>> = [
  {
    skinIds: ['cyber-santa', 'frost-ninja'],
    boardIds: ['sled-board', 'standard-board'],
    quest: { id: 'distance', title: 'Laufe 1.200 Meter', metric: 'distance', target: 1200 },
  },
  {
    skinIds: ['yeti-streetwear', 'neon-hoodie-runner'],
    boardIds: ['sled-board', 'standard-board'],
    quest: { id: 'coins', title: 'Sammle 80 Spiel-Münzen', metric: 'coins', target: 80 },
  },
  {
    skinIds: ['galaxy-knight', 'frost-ninja'],
    boardIds: ['standard-board', 'sled-board'],
    quest: { id: 'runs', title: 'Schließe 5 Läufe ab', metric: 'runs', target: 5 },
  },
];

function positiveModulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

export function getWeeklyRotation(now: Date = new Date()): WeeklyRotation {
  const dateUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const weekId = Math.floor((dateUtc - ROTATION_EPOCH_UTC) / WEEK_MS);
  const rotation = ROTATIONS[positiveModulo(weekId, ROTATIONS.length)];
  return {
    weekId,
    skinIds: [...rotation.skinIds],
    boardIds: [...rotation.boardIds],
    quest: { ...rotation.quest },
  };
}

export function getSeasonalEventSnapshot(now: Date = new Date()): SeasonalEventSnapshot {
  const month = now.getMonth();
  const day = now.getDate();
  const winterActive = (month === 10 && day >= 25) || month === 11 || (month === 0 && day <= 6);
  // Jahreswechsel 2026/27; danach bleibt der Countdown abgelaufen.
  const targetAt = new Date(2026, 11, 31, 23, 59, 59, 0).getTime();
  const remainingSeconds = Math.max(0, Math.floor((targetAt - now.getTime()) / 1000));
  return {
    winterActive,
    newYearCountdown: {
      expired: now.getTime() >= targetAt,
      days: Math.floor(remainingSeconds / 86_400),
      hours: Math.floor((remainingSeconds % 86_400) / 3_600),
      minutes: Math.floor((remainingSeconds % 3_600) / 60),
      seconds: remainingSeconds % 60,
      targetAt,
    },
    rotation: getWeeklyRotation(now),
  };
}

export function getWeeklyQuestProgress(rotation: WeeklyRotation): number {
  try {
    const saved = window.localStorage.getItem(QUEST_PROGRESS_KEY);
    if (!saved) return 0;
    const progress = JSON.parse(saved) as { weekId?: unknown; questId?: unknown; value?: unknown };
    if (
      progress.weekId !== rotation.weekId ||
      progress.questId !== rotation.quest.id ||
      typeof progress.value !== 'number' ||
      !Number.isFinite(progress.value)
    ) {
      return 0;
    }
    return Math.max(0, Math.min(rotation.quest.target, progress.value));
  } catch {
    return 0;
  }
}

export function recordWeeklyQuestProgress(
  rotation: WeeklyRotation,
  run: { distance: number; coinsEarned: number },
  countRun = true,
): number {
  const before = getWeeklyQuestProgress(rotation);
  const increment = rotation.quest.metric === 'distance'
    ? Math.max(0, run.distance)
    : rotation.quest.metric === 'coins'
      ? Math.max(0, run.coinsEarned)
      : countRun ? 1 : 0;
  const value = Math.min(rotation.quest.target, before + increment);
  try {
    window.localStorage.setItem(
      QUEST_PROGRESS_KEY,
      JSON.stringify({ weekId: rotation.weekId, questId: rotation.quest.id, value }),
    );
  } catch {
    // The rotation remains usable if browser storage is disabled.
  }
  return value;
}
