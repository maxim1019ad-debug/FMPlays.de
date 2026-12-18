import type { MissionId } from '../missions/types';

/**
 * Web-GTA-Story-Modus: reine Typen (ohne Three/DOM, dadurch testbar).
 * Drei Kapitel, zwei Entscheidungen, drei Enden.
 */

export type StoryEndingId = 'kronzeuge' | 'neon-koenig' | 'nachtfalter';
export type StoryDecisionId = 'kalle' | 'finale';
export type StoryDecisionOptionId = 'decken' | 'verpfeifen' | 'aussage' | 'krone' | 'flucht';
export type StoryBeatKind = 'chapterCard' | 'dialogue' | 'radio' | 'mission' | 'decision' | 'ending';

/** Kamerapose: Position und Blickpunkt. */
export interface StoryCameraPose {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
}

/** Eine Kamerabewegung (Cutscene) von Pose A nach Pose B. */
export interface StoryCameraMove {
  id: string;
  durationSec: number;
  from: StoryCameraPose;
  to: StoryCameraPose;
}

interface StoryBeatBase {
  id: string;
  kind: StoryBeatKind;
  /** Optionale Kamerabewegung, die beim Start des Beats läuft. */
  camera?: StoryCameraMove;
}

export interface StoryChapterCardBeat extends StoryBeatBase {
  kind: 'chapterCard';
  chapterLabel: string;
  title: string;
  subtitle: string;
  /** Anzeigedauer in Sekunden (2–4 s). */
  durationSec: number;
}

export interface StoryDialogueBeat extends StoryBeatBase {
  kind: 'dialogue';
  speaker: string;
  lines: readonly string[];
}

export interface StoryRadioBeat extends StoryBeatBase {
  kind: 'radio';
  speaker: string;
  channel: string;
  lines: readonly string[];
}

export interface StoryMissionBeat extends StoryBeatBase {
  kind: 'mission';
  missionId: MissionId;
  title: string;
  briefing: string;
}

export interface StoryDecisionOption {
  id: StoryDecisionOptionId;
  label: string;
  hint: string;
}

export interface StoryDecisionBeat extends StoryBeatBase {
  kind: 'decision';
  decisionId: StoryDecisionId;
  prompt: string;
  options: readonly StoryDecisionOption[];
}

export interface StoryEndingBeat extends StoryBeatBase {
  kind: 'ending';
}

export type StoryBeat =
  | StoryChapterCardBeat
  | StoryDialogueBeat
  | StoryRadioBeat
  | StoryMissionBeat
  | StoryDecisionBeat
  | StoryEndingBeat;

export interface StoryChapter {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  beats: readonly StoryBeat[];
}

export interface StoryEndingDef {
  id: StoryEndingId;
  title: string;
  subtitle: string;
  description: string;
}

/** Gespeicherter Story-Zustand (Teil des Spielstands, SAVE_VERSION 2). */
export interface StoryState {
  /** Story wurde begonnen („Story fortsetzen“). */
  started: boolean;
  /** Ende erreicht. */
  finished: boolean;
  /** Aktuelles Kapitel (0..2; chapters.length = abgeschlossen). */
  chapterIndex: number;
  /** Aktueller Beat im Kapitel. */
  beatIndex: number;
  /** IDs aller abgeschlossenen Beats. */
  completedBeats: string[];
  /** Getroffene Entscheidungen. */
  decisions: Partial<Record<StoryDecisionId, StoryDecisionOptionId>>;
  /** Erreichtes Ende (null = noch keins). */
  ending: StoryEndingId | null;
  /** Alle jemals gesehenen Enden (für die Enden-Galerie). */
  endingsSeen: StoryEndingId[];
  /** Fehlversuche je Missions-Beat. */
  attempts: Record<string, number>;
  /** Übersprungene Missionen (nach 2 Fehlversuchen). */
  skippedMissions: MissionId[];
}

export type StoryAction =
  | { type: 'start' }
  | { type: 'advance'; beatId: string }
  | { type: 'choose'; beatId: string; decisionId: StoryDecisionId; optionId: StoryDecisionOptionId }
  | { type: 'missionFailed'; beatId: string }
  | { type: 'skipMission'; beatId: string }
  | { type: 'finishEnding'; beatId: string; ending: StoryEndingId }
  | { type: 'syncCompletedMissions'; completed: readonly string[] }
  | { type: 'restart' }
  | { type: 'reset' };
