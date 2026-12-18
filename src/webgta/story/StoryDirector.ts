import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { MissionId } from '../missions/types';
import type { SaveManager } from '../save/SaveManager';
import type { NavTarget } from '../nav/navTypes';
import { CutsceneCamera } from './cutscene';
import { STORY_ENDINGS } from './storyData';
import { getStoryBeatTarget } from './storyTargets';
import {
  getCurrentBeat,
  getCurrentChapter,
  resolveEnding,
  sanitizeStoryState,
  storyReducer,
} from './storyState';
import type {
  StoryAction,
  StoryBeat,
  StoryChapterCardBeat,
  StoryDecisionBeat,
  StoryDecisionOptionId,
  StoryDialogueBeat,
  StoryMissionBeat,
  StoryRadioBeat,
  StoryState,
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
  /** Optionale UI-Fabrik (Tests). Standard: echtes StoryUi-DOM. */
  uiFactory?: (root: HTMLElement, callbacks: StoryUiCallbacks) => StoryUiPort;
  onNotification?(text: string, tone: 'info' | 'success' | 'warning' | 'danger'): void;
  /** Jeder Beat-Grenzen-Save (nur dort wird gespeichert). */
  onBeatBoundary?(state: StoryState): void;
  /** Teleport zum aktuellen Story-Ziel (HUD-Knopf / Taste T). */
  onTeleportToTarget?: () => boolean;
}

const MAX_AUTO_ADVANCE = 64;

interface CurrentMissionBeat extends StoryMissionBeat {
  kind: 'mission';
}

/**
 * Datengetriebener Story-Director:
 * - hält genau einen aktiven Beat (Szene),
 * - schließt Szenen ausschließlich über finishScene() (Überspringen nimmt denselben Pfad),
 * - startet Missionen über das MissionSystem und hört auf dessen onMissionUpdate,
 * - speichert nur an Beat-Grenzen über SaveManager.updateStory + save('story'),
 * - Free Roam bleibt jederzeit möglich (Dialoge blockieren nicht, Missionen sind ausblendbar).
 */
export class StoryDirector {
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly save: SaveManager;
  private readonly startMissionFn: (missionId: MissionId) => boolean;
  private readonly isMissionActiveFn: () => boolean;
  private readonly ui: StoryUiPort;
  private readonly notify?: StoryDirectorOptions['onNotification'];
  private readonly onBeatBoundary?: StoryDirectorOptions['onBeatBoundary'];
  private readonly onTeleportToTarget?: StoryDirectorOptions['onTeleportToTarget'];
  private readonly cutscene = new CutsceneCamera();
  private readonly unsubscribe: () => void;

  private state: StoryState;
  private activeBeatId: string | null = null;
  private lineIndex = 0;
  private cardTimer = 0;
  private missionPanelVisible = false;
  private missionRunning = false;
  private finishing = false;
  private disposed = false;

  constructor(options: StoryDirectorOptions) {
    this.bus = options.bus;
    this.save = options.save;
    this.startMissionFn = options.startMission;
    this.isMissionActiveFn = options.isMissionActive;
    this.notify = options.onNotification;
    this.onBeatBoundary = options.onBeatBoundary;
    this.onTeleportToTarget = options.onTeleportToTarget;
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
    };
    this.ui = options.uiFactory
      ? options.uiFactory(options.root, callbacks)
      : new StoryUi(options.root, callbacks);
    this.unsubscribe = this.bus.on('onMissionUpdate', (event) => {
      this.handleMissionUpdate(event);
    });
  }

  // ------------------------------------------------------------ Öffentliche API

  /** Übernimmt den Story-Zustand aus dem Spielstand (z. B. nach Neues Spiel / Weiter). */
  syncFromSave(): void {
    if (this.disposed) return;
    this.state = sanitizeStoryState(this.save.state.story, this.save.state.missions.completed);
    this.activeBeatId = null;
    this.lineIndex = 0;
    this.cardTimer = 0;
    this.missionPanelVisible = false;
    this.missionRunning = false;
    this.finishing = false;
    this.cutscene.stop();
    this.ui.hideAll();
  }

  /** Menü „Story fortsetzen“: setzt am aktuellen Beat fort bzw. öffnet die Galerie. */
  continueStory(): void {
    if (this.disposed) return;
    if (this.state.finished) {
      this.openGallery();
      return;
    }
    if (!this.state.started) {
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

  /** true, solange ein Story-Beat aktiv ist (Story-Modus läuft). */
  isStoryActive(): boolean {
    return this.activeBeatId !== null && !this.state.finished;
  }

  /** Aktuelles Story-/Beat-Ziel (Kapitelanker oder Missionsstart) für Navi und Teleport. */
  getNavigationTarget(): NavTarget | null {
    if (this.disposed || !this.isStoryActive()) return null;
    const beat = this.currentBeat();
    if (!beat) return null;
    return getStoryBeatTarget(beat, this.state.chapterIndex);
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

  /** Kapitelkarten-Timer (jeden Frame aufrufen). */
  update(dt: number): void {
    if (this.disposed) return;
    if (this.activeBeatId === null || this.cardTimer <= 0 || !Number.isFinite(dt) || dt <= 0) return;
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
      },
      activeBeatId: this.activeBeatId,
      lineIndex: this.lineIndex,
      missionPanelVisible: this.missionPanelVisible,
      missionRunning: this.missionRunning,
      cameraMoveId: this.cutscene.currentMoveId,
      chapterTitle: getCurrentChapter(this.state)?.title ?? null,
      beatKind: beat?.kind ?? null,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribe();
    this.cutscene.stop();
    this.ui.dispose();
  }

  // ------------------------------------------------------------ Szenen

  private currentBeat(): StoryBeat | null {
    return getCurrentBeat(this.state);
  }

  private isMissionCompleted(missionId: MissionId): boolean {
    return this.save.state.missions.completed.includes(missionId);
  }

  private showBeat(): void {
    if (this.disposed || this.activeBeatId !== null) return;
    for (let guard = 0; guard < MAX_AUTO_ADVANCE; guard += 1) {
      const beat = this.currentBeat();
      if (!beat) {
        if (this.state.finished) this.openGallery();
        else this.ui.hideAll();
        return;
      }
      // Bereits erledigte Beats/Missionen werden übersprungen (z. B. Altspielstand).
      const alreadyDone = this.state.completedBeats.includes(beat.id);
      const missionDone = beat.kind === 'mission' && this.isMissionCompleted(beat.missionId);
      if (alreadyDone || missionDone) {
        this.applyAction({ type: 'advance', beatId: beat.id });
        if (missionDone && !alreadyDone) this.persistAtBoundary();
        continue;
      }
      this.activeBeatId = beat.id;
      this.lineIndex = 0;
      this.cardTimer = 0;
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
        this.ui.showDialogue(beat as StoryDialogueBeat, this.lineIndex);
        return;
      }
      case 'radio': {
        this.ui.showDialogue(beat as StoryRadioBeat, this.lineIndex);
        return;
      }
      case 'mission': {
        const mission = beat as CurrentMissionBeat;
        this.missionPanelVisible = true;
        this.missionRunning = this.isMissionActiveFn();
        if (this.missionRunning) this.ui.showMissionPill(mission);
        else this.ui.showMission(mission, this.state.attempts[mission.id] ?? 0);
        return;
      }
      case 'decision': {
        this.ui.showDecision(beat as StoryDecisionBeat);
        return;
      }
      case 'ending': {
        const endingId = resolveEnding(this.state.decisions);
        const isNew = !this.state.endingsSeen.includes(endingId);
        this.ui.showEnding(STORY_ENDINGS[endingId], isNew);
        return;
      }
      default:
        return;
    }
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
    if (beat.kind === 'ending') {
      this.applyAction({ type: 'finishEnding', beatId: beat.id, ending: resolveEnding(this.state.decisions) });
    } else if (beat.kind !== 'decision') {
      this.applyAction({ type: 'advance', beatId: beat.id });
    }
    this.persistAtBoundary();
    this.finishing = false;
    this.ui.hideAll();
    if (this.state.finished) {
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
      const lines = (beat as StoryDialogueBeat | StoryRadioBeat).lines;
      if (this.lineIndex + 1 < lines.length) {
        this.lineIndex += 1;
        this.ui.showDialogue(beat as StoryDialogueBeat | StoryRadioBeat, this.lineIndex);
        return;
      }
      this.finishScene();
      return;
    }
    if (beat.kind === 'chapterCard' || beat.kind === 'ending') {
      this.finishScene();
    }
  }

  /** „Überspringen“ nimmt denselben Pfad wie „Weiter“ (finishScene). */
  private handleSkip(): void {
    if (this.disposed) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId) return;
    if (beat.kind === 'dialogue' || beat.kind === 'radio' || beat.kind === 'chapterCard' || beat.kind === 'ending') {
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
    this.applyAction({
      type: 'choose',
      beatId: decision.id,
      decisionId: decision.decisionId,
      optionId,
    });
    this.persistAtBoundary();
    this.ui.hideAll();
    if (this.state.finished) {
      this.ui.showGallery(this.state.endingsSeen, this.state.ending, true);
      return;
    }
    this.showBeat();
  }

  private handleStartMission(): void {
    if (this.disposed) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId || beat.kind !== 'mission') return;
    const mission = beat as CurrentMissionBeat;
    if (this.isMissionActiveFn()) {
      this.missionPanelVisible = false;
      this.ui.showMissionPill(mission);
      return;
    }
    const started = this.startMissionFn(mission.missionId);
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
    if (!beat || beat.id !== this.activeBeatId || beat.kind !== 'mission') return;
    this.missionPanelVisible = false;
    this.ui.showMissionPill(beat as CurrentMissionBeat);
  }

  private handleReopenMission(): void {
    if (this.disposed) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId || beat.kind !== 'mission') return;
    this.missionPanelVisible = true;
    if (this.isMissionActiveFn() || this.missionRunning) {
      this.ui.showMissionPill(beat as CurrentMissionBeat);
      return;
    }
    this.ui.showMission(beat as CurrentMissionBeat, this.state.attempts[beat.id] ?? 0);
  }

  /** „Mission überspringen“ – nur nach 2 Fehlversuchen erlaubt. */
  private handleSkipMission(): void {
    if (this.disposed) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId || beat.kind !== 'mission') return;
    const attempts = this.state.attempts[beat.id] ?? 0;
    if (attempts < 2) return;
    this.activeBeatId = null;
    this.cutscene.stop();
    this.applyAction({ type: 'skipMission', beatId: beat.id });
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
    this.applyAction({ type: 'restart' });
    this.persistAtBoundary();
    this.ui.hideAll();
    this.showBeat();
  }

  private handleMissionUpdate(event: { missionId: string; status: string }): void {
    if (this.disposed) return;
    const beat = this.currentBeat();
    if (!beat || beat.id !== this.activeBeatId || beat.kind !== 'mission') return;
    const mission = beat as CurrentMissionBeat;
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
}

