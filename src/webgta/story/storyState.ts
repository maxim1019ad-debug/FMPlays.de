import { isMissionId, type MissionId } from '../missions/types';
import {
  STORY_CHAPTERS,
  STORY_ENDINGS,
  STORY_ENDING_ORDER,
  findStoryBeat,
  getDecisionBeat,
  getMissionBeats,
} from './storyData';
import type {
  StoryAction,
  StoryBeat,
  StoryChapter,
  StoryDecisionId,
  StoryDecisionOptionId,
  StoryEndingId,
  StoryState,
} from './storyTypes';

export type { StoryState } from './storyTypes';

const DECISION_IDS: readonly StoryDecisionId[] = ['kalle', 'finale'];
const ENDING_IDS: readonly StoryEndingId[] = STORY_ENDING_ORDER;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isEndingId(value: unknown): value is StoryEndingId {
  return typeof value === 'string' && (ENDING_IDS as readonly string[]).includes(value);
}

function isOptionForDecision(decisionId: StoryDecisionId, value: unknown): value is StoryDecisionOptionId {
  if (typeof value !== 'string') return false;
  const beat = getDecisionBeat(decisionId);
  if (!beat) return false;
  return beat.options.some((option) => option.id === value);
}

/** Startwerte für einen neuen Story-Zustand. */
export function createDefaultStoryState(): StoryState {
  return {
    started: false,
    finished: false,
    chapterIndex: 0,
    beatIndex: 0,
    completedBeats: [],
    decisions: {},
    ending: null,
    endingsSeen: [],
    attempts: {},
    skippedMissions: [],
  };
}

export function getCurrentChapter(state: StoryState): StoryChapter | null {
  return STORY_CHAPTERS[state.chapterIndex] ?? null;
}

export function getCurrentBeat(state: StoryState): StoryBeat | null {
  const chapter = getCurrentChapter(state);
  if (!chapter) return null;
  return chapter.beats[state.beatIndex] ?? null;
}

export function getBeatById(beatId: string): StoryBeat | null {
  return findStoryBeat(beatId)?.beat ?? null;
}

export function getAllBeatIds(): string[] {
  const out: string[] = [];
  for (const chapter of STORY_CHAPTERS) {
    for (const beat of chapter.beats) out.push(beat.id);
  }
  return out;
}

interface Cursor {
  chapterIndex: number;
  beatIndex: number;
}

function nextCursor(chapterIndex: number, beatIndex: number): Cursor | null {
  const chapter = STORY_CHAPTERS[chapterIndex];
  if (!chapter) return null;
  if (beatIndex + 1 < chapter.beats.length) return { chapterIndex, beatIndex: beatIndex + 1 };
  if (chapterIndex + 1 < STORY_CHAPTERS.length) return { chapterIndex: chapterIndex + 1, beatIndex: 0 };
  return null;
}

function endCursor(): Cursor {
  return { chapterIndex: STORY_CHAPTERS.length, beatIndex: 0 };
}

function firstIncompleteCursor(completedBeats: readonly string[]): Cursor {
  const done = new Set(completedBeats);
  for (let c = 0; c < STORY_CHAPTERS.length; c += 1) {
    const chapter = STORY_CHAPTERS[c]!;
    for (let b = 0; b < chapter.beats.length; b += 1) {
      if (!done.has(chapter.beats[b]!.id)) return { chapterIndex: c, beatIndex: b };
    }
  }
  return endCursor();
}

function cursorIsValid(chapterIndex: number, beatIndex: number): boolean {
  const chapter = STORY_CHAPTERS[chapterIndex];
  if (!chapter) return false;
  return beatIndex >= 0 && beatIndex < chapter.beats.length;
}

/** Schiebt den Cursor weiter, solange der aktuelle Beat bereits erledigt ist. */
function skipCompletedCursor(state: StoryState): StoryState {
  const done = new Set(state.completedBeats);
  let chapterIndex = state.chapterIndex;
  let beatIndex = state.beatIndex;
  let guard = 0;
  while (guard < 1000) {
    guard += 1;
    const chapter = STORY_CHAPTERS[chapterIndex];
    if (!chapter) return { ...state, chapterIndex: STORY_CHAPTERS.length, beatIndex: 0 };
    const beat = chapter.beats[beatIndex];
    if (!beat) {
      const next = nextCursor(chapterIndex, beatIndex);
      if (!next) return { ...state, chapterIndex: STORY_CHAPTERS.length, beatIndex: 0 };
      chapterIndex = next.chapterIndex;
      beatIndex = next.beatIndex;
      continue;
    }
    if (!done.has(beat.id)) {
      return { ...state, chapterIndex, beatIndex };
    }
    const next = nextCursor(chapterIndex, beatIndex);
    if (!next) return { ...state, chapterIndex: STORY_CHAPTERS.length, beatIndex: 0 };
    chapterIndex = next.chapterIndex;
    beatIndex = next.beatIndex;
  }
  return state;
}

/** Markiert alle Missions-Beats, deren Mission bereits erledigt ist. */
function markCompletedMissions(state: StoryState, completedMissions: readonly string[]): StoryState {
  const completed = new Set(completedMissions);
  const done = new Set(state.completedBeats);
  let changed = false;
  for (const beat of getMissionBeats()) {
    if (completed.has(beat.missionId) && !done.has(beat.id)) {
      done.add(beat.id);
      changed = true;
    }
  }
  if (!changed) return state;
  return skipCompletedCursor({ ...state, completedBeats: [...done] });
}

/**
 * Entscheidet das Ende aus den beiden Entscheidungen:
 * - Kalle decken + Krone nehmen → Neon-Koenig
 * - Kalle verpfeifen + Aussage → Kronzeuge
 * - alles andere → Nachtfalter (auffangendes Ende)
 */
export function resolveEnding(decisions: StoryState['decisions']): StoryEndingId {
  if (decisions.kalle === 'decken' && decisions.finale === 'krone') return 'neon-koenig';
  if (decisions.kalle === 'verpfeifen' && decisions.finale === 'aussage') return 'kronzeuge';
  return 'nachtfalter';
}

export function storyReducer(state: StoryState, action: StoryAction): StoryState {
  switch (action.type) {
    case 'reset':
      return createDefaultStoryState();
    case 'restart': {
      // Story neu spielen: Fortschritt und Entscheidungen zurück, gesehene Enden bleiben.
      const fresh = createDefaultStoryState();
      return { ...fresh, started: true, endingsSeen: [...state.endingsSeen] };
    }
    case 'start': {
      if (state.finished) return state;
      if (state.started) return state;
      return { ...state, started: true };
    }
    case 'advance': {
      const beat = getCurrentBeat(state);
      if (!beat || beat.id !== action.beatId) return state;
      if (beat.kind === 'decision' || beat.kind === 'ending') return state;
      const alreadyDone = state.completedBeats.includes(beat.id);
      const completedBeats = alreadyDone ? state.completedBeats : [...state.completedBeats, beat.id];
      const next = nextCursor(state.chapterIndex, state.beatIndex);
      if (!next) {
        return { ...state, completedBeats, chapterIndex: STORY_CHAPTERS.length, beatIndex: 0 };
      }
      return { ...state, completedBeats, chapterIndex: next.chapterIndex, beatIndex: next.beatIndex };
    }
    case 'choose': {
      const beat = getCurrentBeat(state);
      if (!beat || beat.id !== action.beatId || beat.kind !== 'decision') return state;
      if (beat.decisionId !== action.decisionId) return state;
      if (!beat.options.some((option) => option.id === action.optionId)) return state;
      if (state.completedBeats.includes(beat.id)) return state;
      const completedBeats = [...state.completedBeats, beat.id];
      const next = nextCursor(state.chapterIndex, state.beatIndex);
      const decisions = { ...state.decisions, [action.decisionId]: action.optionId };
      if (!next) {
        return {
          ...state,
          decisions,
          completedBeats,
          chapterIndex: STORY_CHAPTERS.length,
          beatIndex: 0,
        };
      }
      return {
        ...state,
        decisions,
        completedBeats,
        chapterIndex: next.chapterIndex,
        beatIndex: next.beatIndex,
      };
    }
    case 'missionFailed': {
      const beat = getCurrentBeat(state);
      if (!beat || beat.id !== action.beatId || beat.kind !== 'mission') return state;
      const current = state.attempts[beat.id] ?? 0;
      return {
        ...state,
        attempts: { ...state.attempts, [beat.id]: Math.min(99, current + 1) },
      };
    }
    case 'skipMission': {
      const beat = getCurrentBeat(state);
      if (!beat || beat.id !== action.beatId || beat.kind !== 'mission') return state;
      if (state.completedBeats.includes(beat.id)) return state;
      const completedBeats = [...state.completedBeats, beat.id];
      const attempts = { ...state.attempts };
      delete attempts[beat.id];
      const skippedMissions = state.skippedMissions.includes(beat.missionId)
        ? state.skippedMissions
        : [...state.skippedMissions, beat.missionId];
      const next = nextCursor(state.chapterIndex, state.beatIndex);
      if (!next) {
        return {
          ...state,
          completedBeats,
          attempts,
          skippedMissions,
          chapterIndex: STORY_CHAPTERS.length,
          beatIndex: 0,
        };
      }
      return {
        ...state,
        completedBeats,
        attempts,
        skippedMissions,
        chapterIndex: next.chapterIndex,
        beatIndex: next.beatIndex,
      };
    }
    case 'finishEnding': {
      const beat = getCurrentBeat(state);
      if (!beat || beat.id !== action.beatId || beat.kind !== 'ending') return state;
      if (!isEndingId(action.ending)) return state;
      const completedBeats = state.completedBeats.includes(beat.id)
        ? state.completedBeats
        : [...state.completedBeats, beat.id];
      const endingsSeen = state.endingsSeen.includes(action.ending)
        ? state.endingsSeen
        : [...state.endingsSeen, action.ending];
      return {
        ...state,
        completedBeats,
        ending: action.ending,
        endingsSeen,
        finished: true,
        started: false,
        chapterIndex: STORY_CHAPTERS.length,
        beatIndex: 0,
      };
    }
    case 'syncCompletedMissions':
      return markCompletedMissions(state, action.completed);
    default:
      return state;
  }
}

/**
 * Prüft und repariert einen gespeicherten Story-Zustand.
 * Unbekannte Felder bleiben erhalten; bereits erledigte Missionen werden als
 * erledigte Beats übernommen.
 */
export function sanitizeStoryState(raw: unknown, completedMissions: readonly string[] = []): StoryState {
  const base = createDefaultStoryState();
  if (!isRecord(raw)) {
    return markCompletedMissions(base, completedMissions);
  }
  const validBeatIds = new Set(getAllBeatIds());
  const completedBeats: string[] = [];
  if (Array.isArray(raw.completedBeats)) {
    for (const item of raw.completedBeats) {
      if (typeof item === 'string' && validBeatIds.has(item) && !completedBeats.includes(item)) {
        completedBeats.push(item);
      }
    }
  }
  const decisions: StoryState['decisions'] = {};
  const decisionsRaw = isRecord(raw.decisions) ? raw.decisions : {};
  for (const decisionId of DECISION_IDS) {
    const value = decisionsRaw[decisionId];
    if (isOptionForDecision(decisionId, value)) decisions[decisionId] = value;
  }
  const ending = isEndingId(raw.ending) ? raw.ending : null;
  const endingsSeen: StoryEndingId[] = [];
  if (Array.isArray(raw.endingsSeen)) {
    for (const item of raw.endingsSeen) {
      if (isEndingId(item) && !endingsSeen.includes(item)) endingsSeen.push(item);
    }
  }
  if (ending && !endingsSeen.includes(ending)) endingsSeen.push(ending);

  const attempts: Record<string, number> = {};
  const attemptsRaw = isRecord(raw.attempts) ? raw.attempts : {};
  const missionBeatIds = new Set(getMissionBeats().map((beat) => beat.id));
  for (const [beatId, value] of Object.entries(attemptsRaw)) {
    if (!missionBeatIds.has(beatId)) continue;
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const count = Math.max(0, Math.min(99, Math.round(value)));
    if (count > 0) attempts[beatId] = count;
  }

  const skippedMissions: MissionId[] = [];
  if (Array.isArray(raw.skippedMissions)) {
    for (const item of raw.skippedMissions) {
      if (isMissionId(item) && !skippedMissions.includes(item)) skippedMissions.push(item);
    }
  }

  const chapterIndex =
    typeof raw.chapterIndex === 'number' && Number.isInteger(raw.chapterIndex) ? raw.chapterIndex : 0;
  const beatIndex =
    typeof raw.beatIndex === 'number' && Number.isInteger(raw.beatIndex) ? raw.beatIndex : 0;
  const cursorValid = cursorIsValid(chapterIndex, beatIndex);
  const cursor = cursorValid ? { chapterIndex, beatIndex } : firstIncompleteCursor(completedBeats);

  const finished = raw.finished === true && ending !== null;
  const started = raw.started === true && !finished;

  const state: StoryState = {
    ...(raw as Partial<StoryState>),
    started,
    finished,
    chapterIndex: finished ? STORY_CHAPTERS.length : cursor.chapterIndex,
    beatIndex: finished ? 0 : cursor.beatIndex,
    completedBeats,
    decisions,
    ending,
    endingsSeen,
    attempts,
    skippedMissions,
  };
  return markCompletedMissions(state, completedMissions);
}

/**
 * Migration eines alten Story-Felds (oder fehlenden Felds) beim Wechsel auf SAVE_VERSION 2.
 * Erledigte Missionen aus dem Spielstand werden als erledigte Beats übernommen.
 */
export function migrateStorySave(raw: unknown, completedMissions: readonly string[] = []): StoryState {
  return sanitizeStoryState(raw, completedMissions);
}

export function isEndingUnlocked(state: StoryState, endingId: StoryEndingId): boolean {
  return state.endingsSeen.includes(endingId);
}

export function getEndingDef(endingId: StoryEndingId) {
  return STORY_ENDINGS[endingId];
}
