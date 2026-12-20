import type { MissionId } from '../missions/types';
import type { StoryMissionId, StoryRewardWeaponId } from './missions/storyMissionTypes';

/**
 * Web-GTA-Story-Modus: reine Typen (ohne Three/DOM, dadurch testbar).
 * Kapitel 1–3 (Neon Bay) und Kapitel 4–6 (Altstadt, Neon Strip, Lindenpark).
 * Entscheidungen: kalle, finale (Kapitel 2/3) sowie anklage, verrat, finale6 (Kapitel 4–6) und finale8 (Kapitel 8).
 * Kapitel 7–8 (Stille Beute, Showdown an der Wache) sind additiv ergänzt.
 */

export type StoryEndingId =
  | 'kronzeuge'
  | 'neon-koenig'
  | 'nachtfalter'
  | 'kronenwaechter'
  | 'lagunenlegende'
  | 'sauber'
  | 'stadt'
  | 'untergetaucht'
  | 'beute'
  | 'waechter';
export type StoryDecisionId =
  | 'kalle'
  | 'finale'
  | 'anklage'
  | 'verrat'
  | 'finale6'
  | 'finale8'
  | 'finale10'
  | 'finale12';
export type StoryDecisionOptionId =
  | 'decken'
  | 'verpfeifen'
  | 'aussage'
  | 'krone'
  | 'flucht'
  | 'buergermeister'
  | 'kommissar'
  | 'vince'
  | 'vince-warnen'
  | 'vince-ausliefern'
  | 'selbst-kassieren'
  | 'stellen'
  | 'deal'
  | 'sauber'
  | 'untertauchen'
  | 'geld'
  | 'bleiben';
export type StoryBeatKind =
  | 'chapterCard'
  | 'dialogue'
  | 'radio'
  | 'mission'
  | 'storyMission'
  | 'reward'
  | 'decision'
  | 'chapterSummary'
  | 'ending';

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
  /** Optionales Porträt-Kürzel (z. B. Figur-Monogramm/Emoji). */
  portrait?: string;
  lines: readonly string[];
  /** Kapitel 9: andere Zeilen je nach Entscheidung aus Kapitel 8 (stellen/deal/flucht). */
  variants?: Partial<Record<StoryDecisionOptionId, readonly string[]>>;
}

export interface StoryRadioBeat extends StoryBeatBase {
  kind: 'radio';
  speaker: string;
  channel: string;
  portrait?: string;
  lines: readonly string[];
  /** Kapitel 9: andere Zeilen je nach Entscheidung aus Kapitel 8 (stellen/deal/flucht). */
  variants?: Partial<Record<StoryDecisionOptionId, readonly string[]>>;
}

export interface StoryMissionBeat extends StoryBeatBase {
  kind: 'mission';
  missionId: MissionId;
  title: string;
  briefing: string;
}

/** Story-Mission aus Kapitel 4–6 (eigener Zustandsautomat, siehe story/missions). */
export interface StoryStoryMissionBeat extends StoryBeatBase {
  kind: 'storyMission';
  missionId: StoryMissionId;
  title: string;
  briefing: string;
}

/** Belohnungs-Karte nach einer Story-Mission. */
export interface StoryRewardBeat extends StoryBeatBase {
  kind: 'reward';
  title: string;
  text: string;
  cash: number;
  vehicleSpecId?: string;
  vehicleName?: string;
  weaponId?: StoryRewardWeaponId;
  weaponName?: string;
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

/** Kapitel-Abschluss mit Statistik (Zeit, Fehlversuche). */
export interface StoryChapterSummaryBeat extends StoryBeatBase {
  kind: 'chapterSummary';
  chapterLabel: string;
  title: string;
  text: string;
}

export interface StoryEndingBeat extends StoryBeatBase {
  kind: 'ending';
}

export type StoryBeat =
  | StoryChapterCardBeat
  | StoryDialogueBeat
  | StoryRadioBeat
  | StoryMissionBeat
  | StoryStoryMissionBeat
  | StoryRewardBeat
  | StoryDecisionBeat
  | StoryChapterSummaryBeat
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
  /** Eigener Epilog-Text für Endkarte und Enden-Galerie (Kapitel 12, additiv). */
  epilogue?: string;
  /** Eigene Abschluss-Szene (Zeilen) für Endkarte und Enden-Galerie. */
  scene: readonly string[];
  /** Kleiner bleibender Effekt im freien Spiel, in Worten. */
  effectText: string;
}

/** Bleibender Effekt eines Endes im freien Spiel. */
export interface StoryEndingEffect {
  ending: StoryEndingId | null;
  title: string;
  /** Multiplikator auf neue Fahndungshitze (1 = normal, < 1 = milder). */
  policeHeatScale: number;
  /** Multiplikator auf Firmen-Einnahmen (1 = normal). */
  incomeScale: number;
  /** Outfit, das beim Erreichen des Endes angezogen wird. */
  outfitId: 'koenig' | 'nacht' | null;
  /** Kurzbeschreibung des Effekts. */
  text: string;
}

/** Statistik eines abgeschlossenen Kapitels für die Abschlusskarte. */
export interface StoryChapterStats {
  chapterLabel: string;
  title: string;
  timeSec: number;
  failures: number;
  missionsDone: number;
  missionsTotal: number;
  text: string;
}

/** Gespeicherter Story-Zustand (Teil des Spielstands, SAVE_VERSION 2 – additiv erweitert). */
export interface StoryState {
  /** Story wurde begonnen („Story fortsetzen“). */
  started: boolean;
  /** Ende erreicht. */
  finished: boolean;
  /** Aktuelles Kapitel (0..STORY_CHAPTERS.length-1; chapters.length = abgeschlossen). */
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
  /** Kapitel 4–6: abgeschlossene Story-Missionen (additiv). */
  completedStoryMissions: string[];
  /** Kapitel 4–6: übersprungene Story-Missionen (additiv). */
  skippedStoryMissions: string[];
  /** Aufgewendete Zeit je Kapitel-ID in Sekunden (additiv). */
  chapterTimesSec: Record<string, number>;
  /** Wiederholung eines abgeschlossenen Kapitels über das Handy (null = normale Story). */
  replayChapterIndex: number | null;
  replayBeatIndex: number;
}

export type StoryAction =
  | { type: 'start' }
  | { type: 'advance'; beatId: string }
  | { type: 'choose'; beatId: string; decisionId: StoryDecisionId; optionId: StoryDecisionOptionId }
  | { type: 'missionFailed'; beatId: string }
  | { type: 'skipMission'; beatId: string }
  | {
      type: 'completeStoryMission';
      beatId: string;
      missionId: string;
      decisions?: Record<string, string>;
    }
  | { type: 'skipStoryMission'; beatId: string; missionId: string }
  | { type: 'addChapterTime'; chapterId: string; seconds: number }
  | { type: 'replayChapter'; chapterIndex: number }
  | { type: 'exitReplay' }
  | { type: 'finishEnding'; beatId: string; ending: StoryEndingId }
  | { type: 'syncCompletedMissions'; completed: readonly string[] }
  | { type: 'restart' }
  | { type: 'reset' };
