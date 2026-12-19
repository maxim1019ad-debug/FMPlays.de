import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { MissionId } from '../missions/types';
import type { SaveManager } from '../save/SaveManager';
import type { NavTarget } from '../nav/navTypes';
import { CutsceneCamera } from './cutscene';
import { STORY_ENDINGS, findStoryBeat } from './storyData';
import type { StoryMissionId } from './missions/storyMissionTypes';
import { getStoryBeatTarget } from './storyTargets';
import {
  getChapterStats,
  getCurrentBeat,
  getCurrentChapter,
  getEndingEffects,
  isReplayActive,
  resolveBeatForState,
  resolveEnding,
  sanitizeStoryState,
  storyReducer,
} from './storyState';
import type {
  StoryAction,
  StoryBeat,
  StoryChapterCardBeat,
  StoryChapterSummaryBeat,
  StoryDecisionBeat,
  StoryDecisionOptionId,
  StoryDialogueBeat,
  StoryMissionBeat,
  StoryRadioBeat,
  StoryRewardBeat,
  StoryState,
  StoryStoryMissionBeat,
} from './storyTypes';
import { StoryUi, type StoryUiCallbacks, type StoryUiPort } from './ui/StoryUi';
import type { PerspectiveCamera } from 'three';

export interface StoryDirectorOptions {
  /** Container für die Story-UI (z. B. #webgta-app). */
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  save: SaveManager;
  /** Startet eine Mission über das bestehende MissionSystem. */
  startMission(missionId: MissionId): boolean;
  /** true, solange gerade eine Mission läuft. */
  isMissionActive(): boolean;
  /** Startet eine Story-Mission aus Kapitel 4–6. */
  startStoryMission?(missionId: StoryMissionId): boolean;
  /** true, solange eine Story-Mission aus Kapitel 4–6 läuft. */
  isStoryMissionActive?(): boolean;
  /** Aktuelles Navigationsziel einer Story-Mission (Start oder laufender Schritt). */
  getStoryMissionTarget?(missionId: StoryMissionId): NavTarget | null;
  /** Entscheidungen der laufenden Story-Mission (z. B. anklage/finale6). */
  getStoryMissionDecisions?(): Record<string, string>;
  /** Nebenjob-Fortschritt für die Enden-Auflösung. */
  getSideProgress?(): number;
  /** Belohnung einer Story-Mission anwenden (Geld, Fahrzeug, Waffe). */
  onStoryMissionCompleted?(missionId: StoryMissionId): void;
  /** Optionale UI-Fabrik (Tests). Standard: echtes StoryUi-DOM. */
  uiFactory?: (root: HTMLElement, callbacks: StoryUiCallbacks) => StoryUiPort;
  onNotification?(text: string, tone: 'info' | 'success' | 'warning' | 'danger'): void;
  /** Jeder Beat-Grenzen-Save (nur dort wird gespeichert). */
  onBeatBoundary?(state: StoryState): void;
  /** Teleport zum aktuellen Story-Ziel (HUD-Knopf / Taste T). */
  onTeleportToTarget?: () => boolean;
  /** Echte Stimme im richtigen Moment abspielen (Dialog, Funk/Anruf). */
  playVoice?(speaker: string, line: string, kind: 'dialogue' | 'radio'): void;
  /** Gibt es für diesen Sprecher eine echte Sprachaufnahme? */
  hasVoice?(speaker: string): boolean;
  /** Story gerade beendet (Ende gewählt): Effekt im freien Spiel anwenden, Hinweis zeigen. */
  onStoryFinished?(ending: StoryState['ending'], state: StoryState): void;
}

const MAX_AUTO_ADVANCE = 64;

type CurrentMissionBeat = StoryMissionBeat | StoryStoryMissionBeat;

/**
 * Datengetriebener Story-Director:
 * - hält genau einen aktiven Beat (Szene),
 * - schließt Szenen ausschließlich über finishScene() (Überspringen nimmt denselben Pfad),
 * - startet Missionen über das MissionSystem bzw. Story-Missionen (Kapitel 4–6),
 * - speichert nur an Beat-Grenzen über SaveManager.updateStory + save('story'),
 * - Free Roam bleibt jederzeit möglich (Dialoge blockieren nicht, Missionen sind ausblendbar).
 */
export class StoryDirector {
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly save: SaveManager;
  private readonly startMissionFn: (missionId: MissionId) => boolean;
  private readonly isMissionActiveFn: () => boolean;
  private readonly startStoryMissionFn?: (missionId: StoryMissionId) => boolean;
  private readonly isStoryMissionActiveFn?: () => boolean;
  private readonly getStoryMissionTargetFn?: (missionId: StoryMissionId) => NavTarget | null;
  private readonly getStoryMissionDecisionsFn?: () => Record<string, string>;
  private readonly getSideProgressFn?: () => number;
  private readonly onStoryMissionCompletedFn?: (missionId: StoryMissionId) => void;
  private readonly ui: StoryUiPort;
  private readonly notify?: StoryDirectorOptions['onNotification'];
  private readonly onBeatBoundary?: StoryDirectorOptions['onBeatBoundary'];
  private readonly onTeleportToTarget?: StoryDirectorOptions['onTeleportToTarget'];
  private readonly playVoiceFn?: StoryDirectorOptions['playVoice'];
  private readonly hasVoiceFn?: StoryDirectorOptions['hasVoice'];
  private readonly onStoryFinishedFn?: StoryDirectorOptions['onStoryFinished'];
  private readonly cutscene = new CutsceneCamera();
  private readonly unsubscribers: Array<() => void> = [];

  private state: StoryState;
  private activeBeatId: string | null = null;
  private lineIndex = 0;
  private cardTimer = 0;
  private beatElapsedSec = 0;
  private missionPanelVisible = false;
  private missionRunning = false;
  private finishing = false;
  private disposed = false;

  constructor(options: StoryDirectorOptions) {
    this.bus = options.bus;
    this.save = options.save;
    this.startMissionFn = options.startMission;
    this.isMissionActiveFn = options.isMissionActive;
    this.startStoryMissionFn = options.startStoryMission;
    this.isStoryMissionActiveFn = options.isStoryMissionActive;
    this.getStoryMissionTargetFn = options.getStoryMissionTarget;
    this.getStoryMissionDecisionsFn = options.getStoryMissionDecisions;
    this.getSideProgressFn = options.getSideProgress;
    this.onStoryMissionCompletedFn = options.onStoryMissionCompleted;
    this.notify = options.onNotification;
    this.onBeatBoundary = options.onBeatBoundary;
    this.onTeleportToTarget = options.onTeleportToTarget;
    this.playVoiceFn = options.playVoice;
    this.hasVoiceFn = options.hasVoice;
    this.onStoryFinishedFn = options.onStoryFinished;
    this.state = sanitizeStoryState(this.save.state.story, this.save.state.missions.completed);
    const callbacks: StoryUiCallbacks = {
      onNext: () => this.handleNext(),
      onSkip: () => this.handleSkip(),
      onStartMission: () => this.handleStartMission(),
      onHideMission: () => this.handleHideMission(),
      onReopenMission: () => this.handleReopenMission(),
      onSkipMission: () => this.handleSkipMission(),
      onChoose: (optionId) => this.handleChoose(optionId),
      onCloseGallery: () => this.handleCloseGallery(),
      onRestartStory: () => this.handleRestartStory(),
      onTeleport: () => this.handleTeleportToTarget(),
      onReplayVoice: (speaker, line) => {
        const beat = this.currentBeat();
        const kind = beat?.kind === 'radio' ? 'radio' : 'dialogue';
        this.playVoiceFn?.(speaker, line, kind);
      },
      hasVoice: (speaker) => this.hasVoiceFn?.(speaker) === true,
    };
    this.ui = options.uiFactory
      ? options.uiFactory(options.root, callbacks)
      : new StoryUi(options.root, callbacks);
    this.unsubscribers.push(
      this.bus.on('onMissionUpdate', (event) => {
        this.handleMissionUpdate(event);
      }),
      this.bus.on('onStoryMissionUpdate', (event) => {
        this.handleStoryMissionUpdate(event);
      }),
    );
  }

  // ------------------------------------------------------------ Öffentliche API

  /** Übernimmt den Story-Zustand aus dem Spielstand (z. B. nach Neues Spiel / Weiter). */
  syncFromSave(): void {
    if (this.disposed) return;
    this.state = sanitizeStoryState(this.save.state.story, this.save.state.missions.completed);
    this.activeBeatId = null;
    this.lineIndex = 0;
    this.cardTimer = 0;
    this.beatElapsedSec = 0;
    this.missionPanelVisible = false;
    this.missionRunning = false;
    this.finishing = false;
    this.cutscene.stop();
    this.ui.hideAll();
  }

  /** Menü „Story fortsetzen“: setzt am aktuellen Beat fort bzw. öffnet die Galerie. */
  continueStory(): void {
    if (this.disposed) return;
    if (this.state.finished && !isReplayActive(this.state)) {
      this.openGallery();
      return;
    }
    if (!this.state.started && !isReplayActive(this.state)) {
      this.state = storyReducer(this.state, { type: 'start' });
    }
    if (this.activeBeatId !== null) return;
    this.showBeat();
  }

  /** Öffnet die Enden-Galerie (z. B. aus Start-/Pausenmenü). */
  openGallery(): void {
    if (this.disposed) return;
    this.ui.showGallery(this.state.endingsSeen, this.state.ending, this.state.finished);
  }

  /** Wiederholt ein freigeschaltetes Kapitel (z. B. über das Handy). */
  replayChapter(chapterIndex: number): boolean {
    if (this.disposed) return false;
    const next = storyReducer(this.state, { type: 'replayChapter', chapterIndex });
    if (next === this.state) return false;
    this.activeBeatId = null;
    this.cutscene.stop();
    this.ui.hideAll();
    this.state = next;
    this.beatElapsedSec = 0;
    this.persistAtBoundary();
    this.showBeat();
    return true;
  }

  /** Aktuelle Story-Missions-ID, wenn der aktive Beat eine Story-Mission (Kapitel 4–6) ist. */
  getActiveStoryMissionId(): StoryMissionId | null {
    const beat = this.currentBeat();
    return beat && beat.kind === 'storyMission' ? beat.missionId : null;
  }

  /** true, solange ein Story-Beat aktiv ist (Story-Modus läuft). */
  isStoryActive(): boolean {
    return this.activeBeatId !== null && (!this.state.finished || isReplayActive(this.state));
  }

  /** Aktuelles Story-/Beat-Ziel (Kapitelanker, Missionsstart oder laufender Schritt). */
  getNavigationTarget(): NavTarget | null {
    if (this.disposed || !this.isStoryActive()) return null;
    const beat = this.currentBeat();
    if (!beat) return null;
    if (beat.kind === 'storyMission') {
      const target = this.getStoryMissionTargetFn?.(beat.missionId) ?? null;
      if (target) return target;
    }
    return getStoryBeatTarget(beat, this.state.replayChapterIndex ?? this.state.chapterIndex);
  }

  /** Teleport zum aktuellen Ziel (nur im Story-Modus). */
  teleportToTarget(): boolean {
    if (this.disposed || !this.isStoryActive()) return false;
    return this.onTeleportToTarget?.() === true;
  }

  /** Beendet eine laufende Cutscene-Kamera (z. B. nach Teleport). */
  cancelCamera(): void {
    this.cutscene.stop();
  }

  /** Kapitelkarten-Timer und Beat-Zeit (jeden Frame aufrufen). */
  update(dt: number): void {
    if (this.disposed) return;
    if (this.activeBeatId === null || !Number.isFinite(dt) || dt <= 0) return;
    this.beatElapsedSec = Math.min(86400, this.beatElapsedSec + dt);
    if (this.cardTimer <= 0) return;
    this.cardTimer -= dt;
    if (this.cardTimer <= 0) this.finishScene();
  }

  /** Cutscene-Kamera anwenden (nach der normalen Kamera, jeden Frame). */
  applyCamera(camera: PerspectiveCamera, dt: number): boolean {
    if (this.disposed || !this.cutscene.active) return false;
    return this.cutscene.update(dt, camera);
  }

  getDebugState(): {
    state: StoryState;
    activeBeatId: string | null;
    lineIndex: number;
    missionPanelVisible: boolean;
    missionRunning: boolean;
    cameraMoveId: string | null;
    chapterTitle: string | null;
    beatKind: string | null;
    beatElapsedSec: number;
    replayChapterIndex: number | null;
    endingEffect: ReturnType<typeof getEndingEffects>;
  } {
    const beat = getCurrentBeat(this.state);
    return {
      state: {
        ...this.state,
        completedBeats: [...this.state.completedBeats],
        decisions: { ...this.state.decisions },
        endingsSeen: [...this.state.endingsSeen],
        attempts: { ...this.state.attempts },
        skippedMissions: [...this.state.skippedMissions],
        completedStoryMissions: [...this.state.completedStoryMissions],
        skippedStoryMissions: [...this.state.skippedStoryMissions],
        chapterTimesSec: { ...this.state.chapterTimesSec },
      },
      activeBeatId: this.activeBeatId,
      lineIndex: this.lineIndex,
      missionPanelVisible: this.missionPanelVisible,
      missionRunning: this.missionRunning,
      cameraMoveId: this.cutscene.currentMoveId,
      chapterTitle: getCurrentChapter(this.state)?.title ?? null,
      beatKind: beat?.kind ?? null,
      beatElapsedSec: this.beatElapsedSec,
      replayChapterIndex: this.state.replayChapterIndex,
      endingEffect: getEndingEffects(this.state.ending),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.cutscene.stop();
    this.ui.dispose();
  }

  // ------------------------------------------------------------ Szenen

  private currentBeat(): StoryBeat | null {
    return getCurrentBeat(this.state);
  }

  private currentChapterIndex(): number {
    return this.state.replayChapterIndex ?? this.state.chapterIndex;
  }

  private isMissionCompleted(missionId: MissionId): boolean {
    return this.save.state.missions.completed.includes(missionId);
  }

  private isStoryMissionCompleted(missionId: StoryMissionId): boolean {
    return this.state.completedStoryMissions.includes(missionId);
  }

  private showBeat(): void {
    if (this.disposed || this.activeBeatId !== null) return;
    const replay = isReplayActive(this.state);
    for (let guard = 0; guard < MAX_AUTO_ADVANCE; guard += 1) {
      const beat = this.currentBeat();
      if (!beat) {
        if (this.state.finished && !replay) this.openGallery();
        else this.ui.hideAll();
        return;
      }
      // Bereits erledigte Beats/Missionen werden übersprungen (z. B. Altspielstand) –
      // nicht aber beim Wiederholen eines Kapitels über das Handy.
      const alreadyDone = !replay && this.state.completedBeats.includes(beat.id);
      const missionDone =
        beat.kind === 'mission' && this.isMissionCompleted(beat.missionId)
          ? true
          : beat.kind === 'storyMission' && this.isStoryMissionCompleted(beat.missionId);
      if (alreadyDone || missionDone) {
        if (beat.kind === 'storyMission' && missionDone && !alreadyDone) {
          this.applyAction({
            type: 'completeStoryMission',
            beatId: beat.id,
            missionId: beat.missionId,
            decisions: {},
          });
          this.persistAtBoundary();
        } else {
          this.applyAction({ type: 'advance', beatId: beat.id });
          if (missionDone && !alreadyDone) this.persistAtBoundary();
        }
        continue;
      }
      this.activeBeatId = beat.id;
      this.lineIndex = 0;
      this.cardTimer = 0;
      this.beatElapsedSec = 0;
      this.missionPanelVisible = false;
      this.missionRunning = false;
      this.finishing = false;
      if (beat.camera) this.cutscene.play(beat.camera);
      this.renderBeat(beat);
      return;
    }
  }

  private renderBeat(beat: StoryBeat): void {
    switch (beat.kind) {
      case 'chapterCard': {
        const card = beat as StoryChapterCardBeat;
        this.cardTimer = card.durationSec;
        this.ui.showChapterCard(card);
        return;
      }
      case 'dialogue': {
        const shown = resolveBeatForState(beat, this.state.decisions) as StoryDialogueBeat;
        this.ui.showDialogue(shown, this.lineIndex);
        this.cueVoice(shown);
        return;
      }
      case 'radio': {
        const shown = resolveBeatForState(beat, this.state.decisions) as StoryRadioBeat;
        this.ui.showDialogue(shown, this.lineIndex);
        this.cueVoice(shown);
        return;
      }
      case 'mission':
      case 'storyMission': {
        const mission = beat as CurrentMissionBeat;
        const active = mission.kind === 'storyMission'
          ? this.isStoryMissionActiveFn?.() === true
          : this.isMissionActiveFn();
        this.missionPanelVisible = true;
        this.missionRunning = active;
        if (this.missionRunning) this.ui.showMissionPill(mission);
        else this.ui.showMission(mission, this.state.attempts[mission.id] ?? 0);
        return;
      }
      case 'reward': {
        this.ui.showReward(beat as StoryRewardBeat);
        return;
      }
      case 'decision': {
        this.ui.showDecision(beat as StoryDecisionBeat);
        return;
      }
      case 'chapterSummary': {
        const summary = beat as StoryChapterSummaryBeat;
        const found = findStoryBeat(summary.id);
        const stats = getChapterStats(this.state, found?.chapterIndex ?? this.currentChapterIndex());
        this.ui.showChapterSummary(
          summary,
          stats ?? {
            chapterLabel: summary.chapterLabel,
            title: summary.title,
            timeSec: 0,
            failures: 0,
            missionsDone: 0,
            missionsTotal: 0,
            text: summary.text,
          },
        );
        return;
      }
      case 'ending': {
        const endingId = resolveEnding(this.state.decisions, this.getSideProgressFn?.() ?? 0);
        const isNew = !this.state.endingsSeen.includes(endingId);
        this.ui.showEnding(STORY_ENDINGS[endingId], isNew);
        return;
      }
      default:
        return;
    }
  }

  /** Spricht die aktuelle Zeile eines Dialogs/Funkspruchs mit echter Stimme (falls vorhanden). */
  private cueVoice(beat: StoryDialogueBeat | StoryRadioBeat): void {
    const line = beat.lines[this.lineIndex] ?? '';
    if (!line) return;
    this.playVoiceFn?.(beat.speaker, line, beat.kind);
  }

  /** Schreibt die Beat-Zeit dem aktuellen Kapitel gut (für die Abschluss-Statistik). */
  private recordBeatTime(): void {
    const chapter = getCurrentChapter(this.state);
    const seconds = this.beatElapsedSec;
    this.beatElapsedSec = 0;
    if (!chapter || seconds <= 0) return;
    this.state = storyReducer(this.state, { type: 'addChapterTime', chapterId: chapter.id, seconds });
  }

  /**
   * Einziges finishScene(): schließt den aktiven Beat, schreibt den Beat-Grenzen-Save
   * und zeigt den nächsten Beat. „Weiter“ und „Überspringen“ laufen beide hier durch.
   */
  private finishScene(): void {
    if (this.finishing) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId) return;
    this.finishing = true;
    this.activeBeatId = null;
    this.cardTimer = 0;
    this.missionPanelVisible = false;
    this.missionRunning = false;
    this.cutscene.stop();
    this.recordBeatTime();
    if (beat.kind === 'ending') {
      this.applyAction({
        type: 'finishEnding',
        beatId: beat.id,
        ending: resolveEnding(this.state.decisions, this.getSideProgressFn?.() ?? 0),
      });
    } else if (beat.kind !== 'decision') {
      this.applyAction({ type: 'advance', beatId: beat.id });
    }
    this.persistAtBoundary();
    this.finishing = false;
    this.ui.hideAll();
    if (this.state.finished && !isReplayActive(this.state)) {
      this.onStoryFinishedFn?.(this.state.ending, this.state);
      this.ui.showGallery(this.state.endingsSeen, this.state.ending, true);
      return;
    }
    this.showBeat();
  }

  private applyAction(action: StoryAction): void {
    this.state = storyReducer(this.state, action);
  }

  /** Speichert ausschließlich an Beat-Grenzen. */
  private persistAtBoundary(): void {
    this.save.updateStory(this.state);
    this.save.save('story');
    this.onBeatBoundary?.(this.state);
  }

  // ------------------------------------------------------------ Eingaben der UI

  private handleNext(): void {
    if (this.disposed) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId) return;
    if (beat.kind === 'dialogue' || beat.kind === 'radio') {
      const shown = resolveBeatForState(beat, this.state.decisions) as StoryDialogueBeat | StoryRadioBeat;
      const lines = shown.lines;
      if (this.lineIndex + 1 < lines.length) {
        this.lineIndex += 1;
        this.ui.showDialogue(shown, this.lineIndex);
        this.cueVoice(shown);
        return;
      }
      this.finishScene();
      return;
    }
    if (
      beat.kind === 'chapterCard' ||
      beat.kind === 'ending' ||
      beat.kind === 'reward' ||
      beat.kind === 'chapterSummary'
    ) {
      this.finishScene();
    }
  }

  /** „Überspringen“ nimmt denselben Pfad wie „Weiter“ (finishScene). */
  private handleSkip(): void {
    if (this.disposed) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId) return;
    if (
      beat.kind === 'dialogue' ||
      beat.kind === 'radio' ||
      beat.kind === 'chapterCard' ||
      beat.kind === 'ending' ||
      beat.kind === 'reward' ||
      beat.kind === 'chapterSummary'
    ) {
      this.finishScene();
    }
  }

  private handleChoose(optionId: StoryDecisionOptionId): void {
    if (this.disposed) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId || beat.kind !== 'decision') return;
    const decision = beat as StoryDecisionBeat;
    if (!decision.options.some((option) => option.id === optionId)) return;
    this.activeBeatId = null;
    this.cutscene.stop();
    this.recordBeatTime();
    this.applyAction({
      type: 'choose',
      beatId: decision.id,
      decisionId: decision.decisionId,
      optionId,
    });
    this.persistAtBoundary();
    this.ui.hideAll();
    if (this.state.finished && !isReplayActive(this.state)) {
      this.ui.showGallery(this.state.endingsSeen, this.state.ending, true);
      return;
    }
    this.showBeat();
  }

  private isAnyMissionActive(): boolean {
    return this.isMissionActiveFn() || this.isStoryMissionActiveFn?.() === true;
  }

  private handleStartMission(): void {
    if (this.disposed) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId) return;
    if (beat.kind !== 'mission' && beat.kind !== 'storyMission') return;
    const mission = beat as CurrentMissionBeat;
    if (this.isAnyMissionActive()) {
      this.missionPanelVisible = false;
      this.ui.showMissionPill(mission);
      return;
    }
    const started =
      mission.kind === 'storyMission'
        ? this.startStoryMissionFn?.(mission.missionId) === true
        : this.startMissionFn(mission.missionId);
    if (started) {
      this.missionRunning = true;
      this.missionPanelVisible = false;
      this.ui.showMissionPill(mission);
    } else {
      this.notify?.('Mission konnte nicht gestartet werden. Steig aus dem Fahrzeug oder warte kurz.', 'warning');
    }
  }

  private handleHideMission(): void {
    if (this.disposed) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId) return;
    if (beat.kind !== 'mission' && beat.kind !== 'storyMission') return;
    this.missionPanelVisible = false;
    this.ui.showMissionPill(beat as CurrentMissionBeat);
  }

  private handleReopenMission(): void {
    if (this.disposed) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId) return;
    if (beat.kind !== 'mission' && beat.kind !== 'storyMission') return;
    this.missionPanelVisible = true;
    if (this.isAnyMissionActive() || this.missionRunning) {
      this.ui.showMissionPill(beat as CurrentMissionBeat);
      return;
    }
    this.ui.showMission(beat as CurrentMissionBeat, this.state.attempts[beat.id] ?? 0);
  }

  /** „Mission überspringen“ – nur nach 2 Fehlversuchen erlaubt. */
  private handleSkipMission(): void {
    if (this.disposed) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId) return;
    if (beat.kind !== 'mission' && beat.kind !== 'storyMission') return;
    const attempts = this.state.attempts[beat.id] ?? 0;
    if (attempts < 2) return;
    this.activeBeatId = null;
    this.cutscene.stop();
    this.recordBeatTime();
    if (beat.kind === 'storyMission') {
      this.applyAction({ type: 'skipStoryMission', beatId: beat.id, missionId: beat.missionId });
    } else {
      this.applyAction({ type: 'skipMission', beatId: beat.id });
    }
    this.persistAtBoundary();
    this.ui.hideAll();
    this.notify?.(`Mission „${beat.title}“ übersprungen.`, 'info');
    this.showBeat();
  }

  private handleTeleportToTarget(): void {
    if (this.disposed || !this.isStoryActive()) return;
    this.cancelCamera();
    this.onTeleportToTarget?.();
  }

  private handleCloseGallery(): void {
    if (this.disposed) return;
    this.ui.hideAll();
  }

  /** „Story neu spielen“ aus der Enden-Galerie (gesehene Enden bleiben erhalten). */
  private handleRestartStory(): void {
    if (this.disposed) return;
    this.activeBeatId = null;
    this.cutscene.stop();
    this.beatElapsedSec = 0;
    this.applyAction({ type: 'restart' });
    this.persistAtBoundary();
    this.ui.hideAll();
    this.showBeat();
  }

  private handleMissionUpdate(event: { missionId: string; status: string }): void {
    if (this.disposed) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId || beat.kind !== 'mission') return;
    const mission = beat as StoryMissionBeat;
    if (event.missionId !== mission.missionId) return;

    if (event.status === 'started') {
      this.missionRunning = true;
      if (this.missionPanelVisible) {
        this.missionPanelVisible = false;
        this.ui.showMissionPill(mission);
      }
      return;
    }
    if (event.status === 'completed') {
      this.missionRunning = false;
      this.finishScene();
      return;
    }
    if (event.status === 'failed') {
      this.missionRunning = false;
      this.applyAction({ type: 'missionFailed', beatId: mission.id });
      this.missionPanelVisible = true;
      this.ui.showMission(mission, this.state.attempts[mission.id] ?? 0);
      return;
    }
    if (event.status === 'cancelled') {
      this.missionRunning = false;
      this.missionPanelVisible = true;
      this.ui.showMission(mission, this.state.attempts[mission.id] ?? 0);
    }
  }

  private handleStoryMissionUpdate(event: {
    missionId: string;
    status: 'started' | 'step' | 'decision' | 'decisionMade' | 'completed' | 'failed' | 'cancelled';
    message: string;
  }): void {
    if (this.disposed) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId || beat.kind !== 'storyMission') return;
    const mission = beat as StoryStoryMissionBeat;
    if (event.missionId !== mission.missionId) return;

    if (event.status === 'started') {
      this.missionRunning = true;
      if (this.missionPanelVisible) {
        this.missionPanelVisible = false;
        this.ui.showMissionPill(mission);
      }
      return;
    }
    if (event.status === 'decisionMade') {
      if (event.message) this.notify?.(event.message, 'info');
      return;
    }
    if (event.status === 'completed') {
      this.missionRunning = false;
      this.activeBeatId = null;
      this.missionPanelVisible = false;
      this.cutscene.stop();
      this.recordBeatTime();
      this.applyAction({
        type: 'completeStoryMission',
        beatId: mission.id,
        missionId: mission.missionId,
        decisions: this.getStoryMissionDecisionsFn?.() ?? {},
      });
      this.onStoryMissionCompletedFn?.(mission.missionId);
      this.persistAtBoundary();
      this.ui.hideAll();
      this.showBeat();
      return;
    }
    if (event.status === 'failed') {
      this.missionRunning = false;
      this.applyAction({ type: 'missionFailed', beatId: mission.id });
      this.missionPanelVisible = true;
      this.ui.showMission(mission, this.state.attempts[mission.id] ?? 0);
      return;
    }
    if (event.status === 'cancelled') {
      this.missionRunning = false;
      this.missionPanelVisible = true;
      this.ui.showMission(mission, this.state.attempts[mission.id] ?? 0);
    }
  }
}
