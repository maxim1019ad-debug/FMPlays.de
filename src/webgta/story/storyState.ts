import { isMissionId, type MissionId } from '../missions/types';
import { isStoryMissionId } from './missions/storyMissionsData';
import {
  STORY_CHAPTERS,
  STORY_ENDINGS,
  STORY_ENDING_ORDER,
  findStoryBeat,
  getDecisionBeat,
  getMissionBeats,
  getStoryMissionBeats,
} from './storyData';
import type {
  StoryAction,
  StoryBeat,
  StoryChapter,
  StoryChapterStats,
  StoryDecisionId,
  StoryDecisionOptionId,
  StoryEndingEffect,
  StoryEndingId,
  StoryState,
} from './storyTypes';

export type { StoryState } from './storyTypes';

const DECISION_IDS: readonly StoryDecisionId[] = ['kalle', 'finale', 'anklage', 'verrat', 'finale6', 'finale8', 'finale10', 'finale12'];
const ENDING_IDS: readonly StoryEndingId[] = STORY_ENDING_ORDER;
const DECISION_OPTION_IDS: Readonly<Record<StoryDecisionId, readonly StoryDecisionOptionId[]>> = {
  kalle: ['decken', 'verpfeifen'],
  finale: ['aussage', 'krone', 'flucht'],
  anklage: ['buergermeister', 'kommissar', 'vince'],
  verrat: ['vince-warnen', 'vince-ausliefern', 'selbst-kassieren'],
  finale6: ['stellen', 'krone', 'flucht'],
  finale8: ['stellen', 'deal', 'flucht'],
  finale10: ['sauber', 'krone', 'untertauchen'],
  finale12: ['geld', 'bleiben'],
};
/** Entscheidungen aus den Story-Missionen (Kapitel 4–10). */
const MISSION_DECISION_IDS: readonly StoryDecisionId[] = ['anklage', 'verrat', 'finale6', 'finale8', 'finale10'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isEndingId(value: unknown): value is StoryEndingId {
  return typeof value === 'string' && (ENDING_IDS as readonly string[]).includes(value);
}

function isOptionForDecision(decisionId: StoryDecisionId, value: unknown): value is StoryDecisionOptionId {
  if (typeof value !== 'string') return false;
  const beat = getDecisionBeat(decisionId);
  if (beat) return beat.options.some((option) => option.id === value);
  return (DECISION_OPTION_IDS[decisionId] as readonly string[]).includes(value);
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
    completedStoryMissions: [],
    skippedStoryMissions: [],
    chapterTimesSec: {},
    replayChapterIndex: null,
    replayBeatIndex: 0,
  };
}

export function isReplayActive(state: StoryState): boolean {
  return state.replayChapterIndex !== null;
}

function activeChapterIndex(state: StoryState): number {
  return state.replayChapterIndex !== null ? state.replayChapterIndex : state.chapterIndex;
}

function activeBeatIndex(state: StoryState): number {
  return state.replayChapterIndex !== null ? state.replayBeatIndex : state.beatIndex;
}

export function getCurrentChapter(state: StoryState): StoryChapter | null {
  return STORY_CHAPTERS[activeChapterIndex(state)] ?? null;
}

export function getCurrentBeat(state: StoryState): StoryBeat | null {
  const chapter = getCurrentChapter(state);
  if (!chapter) return null;
  return chapter.beats[activeBeatIndex(state)] ?? null;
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

/** true, wenn alle Beats eines Kapitels abgeschlossen sind (oder die Story beendet ist). */
export function isChapterCompleted(state: StoryState, chapterIndex: number): boolean {
  const chapter = STORY_CHAPTERS[chapterIndex];
  if (!chapter) return false;
  if (state.finished && state.ending !== null && chapterIndex < STORY_CHAPTERS.length - 1) return true;
  return chapter.beats.every((beat) => state.completedBeats.includes(beat.id));
}

/** Kapitel 1 ist immer offen; Kapitel N erst, wenn alle vorherigen Kapitel abgeschlossen sind. */
export function isChapterUnlocked(state: StoryState, chapterIndex: number): boolean {
  if (chapterIndex < 0 || chapterIndex >= STORY_CHAPTERS.length) return false;
  if (chapterIndex === 0) return true;
  if (state.finished && state.ending !== null) return true;
  for (let i = 0; i < chapterIndex; i += 1) {
    if (!isChapterCompleted(state, i)) return false;
  }
  return true;
}

/** Aktuelles bzw. nächstes offenes Kapitel für Karte/Handy. */
export function getActiveChapterNumber(state: StoryState): number | null {
  if (state.finished && !isReplayActive(state)) return null;
  if (state.replayChapterIndex !== null) return STORY_CHAPTERS[state.replayChapterIndex]?.number ?? null;
  const chapter = getCurrentChapter(state);
  return chapter ? chapter.number : null;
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

/**
 * Rückt den Cursor weiter. Im Wiederholungsmodus läuft nur das gewählte Kapitel;
 * danach kehrt der normale Cursor zurück (und die Story gilt ggf. wieder als beendet).
 */
function advanceCursor(state: StoryState, completedBeats: string[]): StoryState {
  if (state.replayChapterIndex !== null) {
    const chapter = STORY_CHAPTERS[state.replayChapterIndex];
    if (chapter && state.replayBeatIndex + 1 < chapter.beats.length) {
      return { ...state, completedBeats, replayBeatIndex: state.replayBeatIndex + 1 };
    }
    return exitReplayState({ ...state, completedBeats });
  }
  const next = nextCursor(state.chapterIndex, state.beatIndex);
  if (!next) {
    return { ...state, completedBeats, chapterIndex: STORY_CHAPTERS.length, beatIndex: 0 };
  }
  return { ...state, completedBeats, chapterIndex: next.chapterIndex, beatIndex: next.beatIndex };
}

function exitReplayState(state: StoryState): StoryState {
  // Der normale Cursor bleibt erhalten; nach einer Wiederholung steht er wieder auf dem alten Stand.
  const chapterIndex = state.chapterIndex;
  const pastEnd = chapterIndex >= STORY_CHAPTERS.length;
  const finished = state.ending !== null && pastEnd;
  return {
    ...state,
    replayChapterIndex: null,
    replayBeatIndex: 0,
    chapterIndex,
    finished,
    started: finished ? false : state.started,
  };
}

/** Schiebt den Cursor weiter, solange der aktuelle Beat bereits erledigt ist (nur normaler Modus). */
function skipCompletedCursor(state: StoryState): StoryState {
  if (state.replayChapterIndex !== null) return state;
  const done = new Set(state.completedBeats);
  let chapterIndex = state.chapterIndex;
  let beatIndex = state.beatIndex;
  let guard = 0;
  while (guard < 1000) {
    guard += 1;
    const chapter = STORY_CHAPTERS[chapterIndex];
    if (!chapter) {
      if (state.ending !== null) {
        return { ...state, chapterIndex: STORY_CHAPTERS.length, beatIndex: 0, finished: true, started: false };
      }
      return { ...state, chapterIndex: STORY_CHAPTERS.length, beatIndex: 0 };
    }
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

/** Markiert Missions-Beats (alt und neu), deren Mission bereits erledigt ist. */
function markCompletedMissions(state: StoryState, completedMissions: readonly string[]): StoryState {
  const completed = new Set(completedMissions);
  const doneStory = new Set(state.completedStoryMissions);
  const done = new Set(state.completedBeats);
  let changed = false;
  for (const beat of getMissionBeats()) {
    if (completed.has(beat.missionId) && !done.has(beat.id)) {
      done.add(beat.id);
      changed = true;
    }
  }
  for (const beat of getStoryMissionBeats()) {
    if (doneStory.has(beat.missionId) && !done.has(beat.id)) {
      done.add(beat.id);
      changed = true;
    }
  }
  if (!changed) return state;
  return skipCompletedCursor({ ...state, completedBeats: [...done] });
}

/**
 * Entscheidet das Ende:
 * - finale12 'geld' → Beute und raus
 * - finale12 'bleiben' → Waechter der Stadt
 * - finale6 'flucht' → Lagunenlegende
 * - finale6 'krone' → Neon-Koenig
 * - finale6 'stellen': richtige Anklage + genug Nebenjob-Fortschritt → Kronenwaechter, sonst Kronzeuge
 * - alte Spielstände ohne finale6: bisherige Logik (Kalle/finale) → Neon-Koenig/Kronzeuge/Nachtfalter
 */
export function resolveEnding(decisions: StoryState['decisions'], sideProgress = 0): StoryEndingId {
  // Kapitel 12 (Finale Industriegebiet Ost): zwei klar getrennte Ausgänge.
  const finale12 = decisions.finale12;
  if (finale12 === 'geld') return 'beute';
  if (finale12 === 'bleiben') return 'waechter';
  // Kapitel 10 (Finale): drei klar getrennte Enden.
  const finale10 = decisions.finale10;
  if (finale10 === 'sauber') return 'sauber';
  if (finale10 === 'krone') return 'stadt';
  if (finale10 === 'untertauchen') return 'untergetaucht';
  const finale6 = decisions.finale6;
  if (finale6 === 'flucht') return 'lagunenlegende';
  if (finale6 === 'krone') return 'neon-koenig';
  if (finale6 === 'stellen') {
    const rightCulprit = decisions.anklage === 'kommissar' || decisions.anklage === 'buergermeister';
    const goodSideProgress = Number.isFinite(sideProgress) && sideProgress >= 2;
    return rightCulprit && goodSideProgress ? 'kronenwaechter' : 'kronzeuge';
  }
  if (decisions.kalle === 'decken' && decisions.finale === 'krone') return 'neon-koenig';
  if (decisions.kalle === 'verpfeifen' && decisions.finale === 'aussage') return 'kronzeuge';
  return 'nachtfalter';
}

/**
 * Löst die Zeilen eines Dialogs/Funkspruchs auf: Kapitel 9 reagiert auf die Entscheidung
 * aus Kapitel 8 (stellen/deal/flucht), Kapitel 11 auf das Ende aus Kapitel 10
 * (sauber/krone/untertauchen) und Kapitel 12 auf den Ausgang aus Kapitel 12 (geld/bleiben).
 * Ohne passende Variante gelten die Standardzeilen.
 */
export function getBeatLines(
  beat: StoryBeat,
  decisions: StoryState['decisions'],
): readonly string[] {
  if (beat.kind !== 'dialogue' && beat.kind !== 'radio') return [];
  const choices = [decisions.finale12, decisions.finale10, decisions.finale8];
  for (const choice of choices) {
    if (choice && beat.variants && beat.variants[choice] && beat.variants[choice]!.length > 0) {
      return beat.variants[choice]!;
    }
  }
  return beat.lines;
}

/** Kopie eines Beats mit aufgelösten Zeilen (für Darstellung und Stimme). */
export function resolveBeatForState(beat: StoryBeat, decisions: StoryState['decisions']): StoryBeat {
  if (beat.kind !== 'dialogue' && beat.kind !== 'radio') return beat;
  const lines = getBeatLines(beat, decisions);
  if (lines === beat.lines) return beat;
  return { ...beat, lines };
}

/** Bleibender Effekt eines Endes im freien Spiel (additiv, alte Enden bleiben neutral). */
export function getEndingEffects(endingId: StoryEndingId | null): StoryEndingEffect {
  switch (endingId) {
    case 'sauber':
      return {
        ending: 'sauber',
        title: 'Sauber raus',
        policeHeatScale: 0.75,
        incomeScale: 1,
        outfitId: null,
        text: 'Die Polizei bleibt gelassen: neue Fahndung steigt 25 % langsamer.',
      };
    case 'stadt':
      return {
        ending: 'stadt',
        title: 'Die Stadt gehört dir',
        policeHeatScale: 1,
        incomeScale: 1.25,
        outfitId: 'koenig',
        text: 'Deine Firmen bringen 25 % mehr Einnahmen. Dazu das Krone-Outfit.',
      };
    case 'untergetaucht':
      return {
        ending: 'untergetaucht',
        title: 'Untergetaucht',
        policeHeatScale: 1.15,
        incomeScale: 1,
        outfitId: 'nacht',
        text: 'Die Polizei ist angespannt (Fahndung 15 % schneller). Dazu das Nacht-Outfit.',
      };
    case 'beute':
      return {
        ending: 'beute',
        title: 'Beute und raus',
        policeHeatScale: 1.1,
        incomeScale: 1.1,
        outfitId: null,
        text: 'Dein Geld arbeitet weiter: Einnahmen +10 %, Fahndung 10 % schneller.',
      };
    case 'waechter':
      return {
        ending: 'waechter',
        title: 'Wächter der Stadt',
        policeHeatScale: 0.85,
        incomeScale: 1,
        outfitId: null,
        text: 'Die Stadt steht hinter dir: neue Fahndung steigt 15 % langsamer.',
      };
    default:
      return {
        ending: endingId,
        title: endingId ? STORY_ENDINGS[endingId].title : 'Kein Ende',
        policeHeatScale: 1,
        incomeScale: 1,
        outfitId: null,
        text: 'Kein besonderer Effekt im freien Spiel.',
      };
  }
}

export interface FreeRoamProgress {
  sideMissionsDone: number;
  sideMissionsTotal: number;
  collectionsFound: number;
  collectionsTotal: number;
  businessesOwned: number;
  businessesTotal: number;
  racesDone: number;
  racesTotal: number;
}

/** Hinweis nach dem Finale: was im freien Spiel noch offen ist (nur Bereiche mit Rest). */
export function getFreeRoamOpenItems(progress: FreeRoamProgress): string[] {
  const items: string[] = [];
  const sideOpen = Math.max(0, progress.sideMissionsTotal - progress.sideMissionsDone);
  if (sideOpen > 0) items.push(`Nebenmissionen: ${sideOpen} offen`);
  const colOpen = Math.max(0, progress.collectionsTotal - progress.collectionsFound);
  if (colOpen > 0) items.push(`Sammlungen: ${colOpen} Fundstücke offen`);
  const bizOpen = Math.max(0, progress.businessesTotal - progress.businessesOwned);
  if (bizOpen > 0) items.push(`Firmen: ${bizOpen} zu kaufen`);
  const raceOpen = Math.max(0, progress.racesTotal - progress.racesDone);
  if (raceOpen > 0) items.push(`Rennen: ${raceOpen} Strecken offen`);
  return items;
}

/** Statistik eines Kapitels (Zeit, Fehlversuche, Missionen) für die Abschlusskarte. */
export function getChapterStats(state: StoryState, chapterIndex: number): StoryChapterStats | null {
  const chapter = STORY_CHAPTERS[chapterIndex];
  if (!chapter) return null;
  let failures = 0;
  let missionsDone = 0;
  let missionsTotal = 0;
  for (const beat of chapter.beats) {
    failures += state.attempts[beat.id] ?? 0;
    if (beat.kind === 'mission' || beat.kind === 'storyMission') {
      missionsTotal += 1;
      if (state.completedBeats.includes(beat.id)) missionsDone += 1;
    }
  }
  const timeSec = Math.max(0, Math.round(state.chapterTimesSec[chapter.id] ?? 0));
  const minutes = Math.floor(timeSec / 60);
  const seconds = timeSec % 60;
  return {
    chapterLabel: `Kapitel ${chapter.number}`,
    title: chapter.title,
    timeSec,
    failures,
    missionsDone,
    missionsTotal,
    text: `Zeit ${minutes}:${String(seconds).padStart(2, '0')} · Fehlversuche ${failures} · Missionen ${missionsDone}/${missionsTotal}`,
  };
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
      return advanceCursor(state, completedBeats);
    }
    case 'choose': {
      const beat = getCurrentBeat(state);
      if (!beat || beat.id !== action.beatId || beat.kind !== 'decision') return state;
      if (beat.decisionId !== action.decisionId) return state;
      if (!beat.options.some((option) => option.id === action.optionId)) return state;
      const completedBeats = state.completedBeats.includes(beat.id)
        ? state.completedBeats
        : [...state.completedBeats, beat.id];
      const decisions = { ...state.decisions, [action.decisionId]: action.optionId };
      return advanceCursor({ ...state, decisions }, completedBeats);
    }
    case 'missionFailed': {
      const beat = getCurrentBeat(state);
      if (!beat || beat.id !== action.beatId) return state;
      if (beat.kind !== 'mission' && beat.kind !== 'storyMission') return state;
      return bumpAttempt(state, beat.id);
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
      return advanceCursor({ ...state, attempts, skippedMissions }, completedBeats);
    }
    case 'completeStoryMission': {
      const beat = getCurrentBeat(state);
      if (!beat || beat.id !== action.beatId || beat.kind !== 'storyMission') return state;
      if (!isStoryMissionId(action.missionId) || beat.missionId !== action.missionId) return state;
      const completedBeats = state.completedBeats.includes(beat.id)
        ? state.completedBeats
        : [...state.completedBeats, beat.id];
      const completedStoryMissions = state.completedStoryMissions.includes(action.missionId)
        ? state.completedStoryMissions
        : [...state.completedStoryMissions, action.missionId];
      const decisions = { ...state.decisions };
      if (action.decisions) {
        for (const decisionId of MISSION_DECISION_IDS) {
          const value = action.decisions[decisionId];
          if (isOptionForDecision(decisionId, value)) decisions[decisionId] = value;
        }
      }
      const attempts = { ...state.attempts };
      delete attempts[beat.id];
      return advanceCursor({ ...state, decisions, attempts, completedStoryMissions }, completedBeats);
    }
    case 'skipStoryMission': {
      const beat = getCurrentBeat(state);
      if (!beat || beat.id !== action.beatId || beat.kind !== 'storyMission') return state;
      if (!isStoryMissionId(action.missionId) || beat.missionId !== action.missionId) return state;
      if (state.completedBeats.includes(beat.id)) return state;
      const completedBeats = [...state.completedBeats, beat.id];
      const attempts = { ...state.attempts };
      delete attempts[beat.id];
      const skippedStoryMissions = state.skippedStoryMissions.includes(action.missionId)
        ? state.skippedStoryMissions
        : [...state.skippedStoryMissions, action.missionId];
      return advanceCursor({ ...state, attempts, skippedStoryMissions }, completedBeats);
    }
    case 'addChapterTime': {
      if (!Number.isFinite(action.seconds) || action.seconds <= 0) return state;
      const current = state.chapterTimesSec[action.chapterId] ?? 0;
      const next = Math.min(86400, Math.round((current + action.seconds) * 10) / 10);
      return { ...state, chapterTimesSec: { ...state.chapterTimesSec, [action.chapterId]: next } };
    }
    case 'replayChapter': {
      const chapter = STORY_CHAPTERS[action.chapterIndex];
      if (!chapter) return state;
      if (!isChapterUnlocked(state, action.chapterIndex)) return state;
      return {
        ...state,
        started: true,
        finished: false,
        replayChapterIndex: action.chapterIndex,
        replayBeatIndex: 0,
      };
    }
    case 'exitReplay':
      return state.replayChapterIndex === null ? state : exitReplayState(state);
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
      const chapterIndex = activeChapterIndex(state);
      const isLastChapter = chapterIndex === STORY_CHAPTERS.length - 1;
      if (state.replayChapterIndex !== null) {
        // Wiederholung: Ende wird in die Galerie eingetragen, der normale Cursor bleibt.
        const next = { ...state, completedBeats, endingsSeen };
        return exitReplayState(state.finished ? next : { ...next, ending: action.ending });
      }
      if (!isLastChapter) {
        // Kapitel 10 (Ende) und davor: Ende wird eingetragen, die Story läuft danach weiter
        // (z. B. Kapitel 11 nach dem Ende von Kapitel 10).
        return advanceCursor(
          { ...state, completedBeats, ending: action.ending, endingsSeen, finished: false, started: true },
          completedBeats,
        );
      }
      return {
        ...state,
        completedBeats,
        ending: action.ending,
        endingsSeen,
        finished: true,
        started: false,
        replayChapterIndex: null,
        replayBeatIndex: 0,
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

function bumpAttempt(state: StoryState, beatId: string): StoryState {
  const current = state.attempts[beatId] ?? 0;
  return {
    ...state,
    attempts: { ...state.attempts, [beatId]: Math.min(99, current + 1) },
  };
}

/**
 * Prüft und repariert einen gespeicherten Story-Zustand.
 * Unbekannte Felder bleiben erhalten; alte Spielstände bekommen die neuen Felder additiv.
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
  const missionBeatIds = new Set(
    [...getMissionBeats().map((beat) => beat.id), ...getStoryMissionBeats().map((beat) => beat.id)],
  );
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

  // Kapitel 4–6 (additiv): fehlende Felder werden mit Standardwerten ergänzt.
  const completedStoryMissions: string[] = [];
  if (Array.isArray(raw.completedStoryMissions)) {
    for (const item of raw.completedStoryMissions) {
      if (isStoryMissionId(item) && !completedStoryMissions.includes(item)) completedStoryMissions.push(item);
    }
  }
  const skippedStoryMissions: string[] = [];
  if (Array.isArray(raw.skippedStoryMissions)) {
    for (const item of raw.skippedStoryMissions) {
      if (isStoryMissionId(item) && !skippedStoryMissions.includes(item)) skippedStoryMissions.push(item);
    }
  }
  const chapterTimesSec: Record<string, number> = {};
  const timesRaw = isRecord(raw.chapterTimesSec) ? raw.chapterTimesSec : {};
  const chapterIds = new Set(STORY_CHAPTERS.map((chapter) => chapter.id));
  for (const [chapterId, value] of Object.entries(timesRaw)) {
    if (!chapterIds.has(chapterId)) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
    chapterTimesSec[chapterId] = Math.min(86400, Math.round(value * 10) / 10);
  }

  const chapterIndex =
    typeof raw.chapterIndex === 'number' && Number.isInteger(raw.chapterIndex) ? raw.chapterIndex : 0;
  const beatIndex =
    typeof raw.beatIndex === 'number' && Number.isInteger(raw.beatIndex) ? raw.beatIndex : 0;
  const finished = raw.finished === true && ending !== null;
  const started = raw.started === true && !finished;

  let replayChapterIndex: number | null =
    typeof raw.replayChapterIndex === 'number' && Number.isInteger(raw.replayChapterIndex)
      ? raw.replayChapterIndex
      : null;
  let replayBeatIndex =
    typeof raw.replayBeatIndex === 'number' && Number.isInteger(raw.replayBeatIndex) && raw.replayBeatIndex >= 0
      ? raw.replayBeatIndex
      : 0;
  if (replayChapterIndex !== null) {
    const replayChapter = STORY_CHAPTERS[replayChapterIndex];
    if (!replayChapter || finished) {
      replayChapterIndex = null;
      replayBeatIndex = 0;
    } else if (replayBeatIndex >= replayChapter.beats.length) {
      replayBeatIndex = 0;
    }
  }

  let state: StoryState = {
    ...(raw as Partial<StoryState>),
    started,
    finished,
    chapterIndex: finished ? STORY_CHAPTERS.length : 0,
    beatIndex: finished ? 0 : 0,
    completedBeats,
    decisions,
    ending,
    endingsSeen,
    attempts,
    skippedMissions,
    completedStoryMissions,
    skippedStoryMissions,
    chapterTimesSec,
    replayChapterIndex,
    replayBeatIndex,
  };

  state = markCompletedMissions(state, completedMissions);

  if (state.finished) {
    // Alter Spielstand, der vor den additiven Kapiteln 7–8 beendet wurde:
    // Ende und Galerie bleiben erhalten, die Story läuft aber additiv weiter.
    const done = new Set(state.completedBeats);
    const allDone = getAllBeatIds().every((beatId) => done.has(beatId));
    if (allDone) return state;
    state = { ...state, finished: false, started: true, chapterIndex: 0, beatIndex: 0 };
  }

  {
    let cursor: Cursor;
    if (cursorIsValid(chapterIndex, beatIndex) && !finished) {
      cursor = { chapterIndex, beatIndex };
    } else {
      // Alte Spielstände (z. B. Kapitel 3 beendet, vor Einführung von Kapitel 4–6):
      // gültiger Cursor oder erster offener Beat.
      cursor = firstIncompleteCursor(state.completedBeats);
    }
    // Cursor auf den ersten nicht erledigten Beat schieben (nicht im Wiederholungsmodus).
    state = { ...state, chapterIndex: cursor.chapterIndex, beatIndex: cursor.beatIndex };
    if (replayChapterIndex === null) state = skipCompletedCursor(state);
  }
  return state;
}

/**
 * Migration eines alten Story-Felds (oder fehlenden Felds) beim Laden.
 * Erledigte Missionen aus dem Spielstand werden als erledigte Beats übernommen;
 * neue Felder für Kapitel 4–6 werden additiv ergänzt.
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
