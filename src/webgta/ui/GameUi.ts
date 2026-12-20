import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { GameLoop } from '../core/GameLoop';
import type { InputManager } from '../core/InputManager';
import { INPUT_ACTIONS, type InputAction } from '../core/InputManager';
import {
  clampBrightness,
  clampFov,
  clampHudScale,
  clampMouseSensitivity,
  clampSubtitleScale,
  clampTouchButtonOffset,
  clampTouchButtonScale,
  clampTouchSensitivity,
  resolveKeyBindings,
  withKeyBinding,
  type FpsLimit,
} from '../save/gameSettings';
import { presetSwitchHint, type GraphicsPresetName } from '../gfx/GraphicsPresets';
import type { WeatherKind } from '../gfx/weather';
import { Haptics } from '../core/haptics';
import {
  isValidCarView,
  type CarCameraDistance,
  type CarCameraMode,
  type CarCameraRecenter,
  type CarView,
  type HudColorScheme,
} from '../save/SaveManager';
import type {
  CrouchMode,
  GameSave,
  JoystickMode,
  LookSensitivity,
  SaveManager,
  SettingsSave,
  SteeringSensitivity,
  TouchMode,
} from '../save/SaveManager';
import {
  TUTORIAL_TOTAL_STEPS,
  advanceTutorial,
  currentTutorialStep,
  markHelpSeen,
  markHintSeen,
  markWelcomeDone as markWelcomeDoneState,
  restartTutorial,
  shouldShowHint,
  skipTutorial,
  tutorialStepText,
  type TutorialSignals,
} from '../tutorial/tutorialLogic';
import { HINT_DURATION_SEC, hintText, type HintId, type StartGoalId } from '../tutorial/onboardingData';
import type { PauseMapModel, PauseMissionItem, PauseTaxiDestination } from './pauseModel';
import {
  MISSION_START_HINT,
  TOAST_TEXTS,
} from './content';
import { getSafehouseOverview } from '../gameplay/safehouseData';
import { Hud } from './Hud';
import type { MinimapData, MinimapDataProvider } from './minimapData';
import type { NaviHudState } from '../nav/navTypes';
import { Menus, type SaveImportUiResult } from './Menus';
import { SLOT_IDS, exportSaveFilename, type SlotId } from '../save/saveSlots';
import { exportSaveToCode, exportSaveToJson, parseSaveImport } from '../save/saveTransfer';
import { renderCareerContent } from '../career/CareerUi';
import { TouchControls } from './TouchControls';
import type { MultiplayerManager, MultiplayerView } from '../multiplayer/MultiplayerManager.ts';
import { MultiplayerPanel } from './MultiplayerPanel.ts';
import {
  PhoneUi,
  type PhoneCarCallResult,
  type PhoneMapModel,
  type PhoneMissionModel,
} from '../phone/PhoneUi';
import './ui.css';

export interface GameUiOptions {
  /** Container für HUD, Menüs und Touch-Steuerung (z. B. #wg-ui-root). */
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  audio: AudioEngine;
  loop: GameLoop;
  save: SaveManager;
  initialPreset: GraphicsPresetName;
  /** Hinweis zur automatischen Grafik-Empfehlung beim ersten Start (optional). */
  presetAutoNote?: string | null;
  applyPreset(preset: GraphicsPresetName): void;
  /** Optional: Touch-Erkennung überschreiben. */
  touchDevice?: boolean;
  onStartNew?(): void;
  onContinue?(state: GameSave): void;
  onRestart?(): void;
  /** Zielhilfe an/aus an das Spielermodul weitergeben. */
  onAimAssist?(enabled: boolean): void;
  /** Bewegungsunschärfe an/aus an den Renderer weitergeben (ab v5.1). */
  onMotionBlur?(enabled: boolean): void;
  /** Lenk-Empfindlichkeit an das Fahrzeugmodul weitergeben. */
  onSteeringSensitivity?(value: SteeringSensitivity): void;
  /** Kamera-Empfindlichkeit (Maus-/Touch-Blick) weitergeben. */
  onLookSensitivity?(value: LookSensitivity): void;
  /** Abstand der Fahrkamera (Weit/Mittel/Nah) weitergeben. */
  onCarCameraDistance?(value: CarCameraDistance): void;
  /** Fahrzeug-Kamera (Nah/Mittel/Fern/Ego/Kino) weitergeben. */
  onCarCameraMode?(value: CarCameraMode): void;
  /** Rückzentrierung der Fahrkamera weitergeben. */
  onCarCameraRecenter?(value: CarCameraRecenter): void;
  /** Blick vertikal invertieren. */
  onInvertY?(enabled: boolean): void;
  /** Kamerawackeln an/aus. */
  onCameraShake?(enabled: boolean): void;
  /** Sichtfeld 60..100 Grad an Kameras weitergeben (additiv ab v8.5). */
  onFieldOfView?(fov: number): void;
  /** Helligkeit 0,7..1,4 an den Renderer weitergeben (additiv ab v8.5). */
  onBrightness?(brightness: number): void;
  /** Kantenglättung an/aus an den Renderer weitergeben (additiv ab v8.5). */
  onAntialias?(enabled: boolean): void;
  /** Bildratenlimit 30/60/aus an die Spielschleife weitergeben (additiv ab v8.5). */
  onFpsLimit?(limit: FpsLimit): void;
  /** Maus-Empfindlichkeit 0,5..2 an Spieler/Fahrzeuge weitergeben (additiv ab v8.5). */
  onMouseSensitivity?(sensitivity: number): void;
  /** Weihnachtsmodus an/aus (additiv ab v3.6). */
  onChristmasMode?(enabled: boolean): void;
  /** Festtage testen: Auto/Weihnachten/Silvester (additiv ab v6.5). */
  onFestivalMode?(mode: import('../christmas/festivalData').FestivalMode): void;
  /** Wetter manuell wählen (additiv ab v4.6). */
  onWeather?(kind: WeatherKind): void;
  /** Wetter-Automatik an/aus (additiv ab v4.6). */
  onWeatherAuto?(enabled: boolean): void;
  /** Wettereffekte (Regen, Schnee, Gewitter, Nebel) an/aus (additiv ab v7.8). */
  onWeatherEffects?(enabled: boolean): void;
  /** Aktueller Wetterzustand für die Menü-Anzeige. */
  getWeather?(): { kind: WeatherKind; auto: boolean };
  /** Banden-Rache (Rückeroberung) an/aus (additiv ab v4.5). */
  onGangRetaliation?(enabled: boolean): void;
  /** KI-Gespräche (WebLLM/WebGPU) an/aus (additiv ab v4.9). */
  onLlmDialogue?(enabled: boolean): void;
  /** Fahrzeug-Ansicht (außen/innen) weitergeben. */
  onCarView?(value: CarView): void;
  /** Joystick-Modus (analog/digital) weitergeben. */
  onJoystickMode?(mode: JoystickMode): void;
  /** Menü „Story fortsetzen“: Story am aktuellen Beat fortsetzen. */
  onStoryContinue?(): void;
  /** Enden-Galerie öffnen. */
  onEndingsGallery?(): void;
  /** Ducken-Modus (halten/umschalten) weitergeben. */
  onCrouchMode?(mode: CrouchMode): void;
  /** Fotomodus starten/beenden (HUD-Kamera-Knopf). */
  onPhotoMode?(): void;
  /** Story: Spieler zum aktuellen Navigationsziel teleportieren. */
  onTeleportToTarget?(): void;
  /** Handy-Karte: Wegpunkt setzen/löschen. */
  onSetWaypoint?(x: number, z: number, label: string): void;
  onClearWaypoint?(): void;
  /** Handy-App „Auto rufen“: Garagenauto an die nächste Straße holen. */
  onCallCar?(specId: string | null): PhoneCarCallResult;
  /** Handy-Missionen-App: Nebenjob/Rennen/Heist starten bzw. abbrechen (ab v2.6). */
  onStartJob?(jobId: string): void;
  onCancelJob?(): void;
  /** Handy-App „Notruf“: 110/112 (ab v2.9). */
  onEmergencyCall?(service: 'police' | 'fire' | 'ambulance'): { ok: boolean; reason?: string };
  /** Handy-App „Bank“: Überweisung an eine Story-Figur (ab v5.3). */
  onPhoneTransfer?(recipientId: string, recipientName: string, amount: number): { ok: boolean; message: string };
  /** Handy-App „Radio“: aktueller Sender/Stumm-Zustand und Steuerung (ab v5.3). */
  getPhoneRadioState?(): { stationIndex: number; muted: boolean };
  onPhoneRadioStation?(index: number): { stationIndex: number; muted: boolean } | void;
  onPhoneRadioMuted?(muted: boolean): { stationIndex: number; muted: boolean } | void;
  /** Handy-App „Kamera“: kleines Foto der Spielszene als Data-URL (ab v5.3). */
  capturePhonePhoto?(): string | null;
  /** Handy-App „Kleiderschrank“ (ab v5.6): Figur nach Outfit-/Kleidungswahl neu anziehen. */
  onWardrobeChange?(): void;
  /** Handy-App „Album“ (ab v6.1): Sammlung & Foto-Album rendern. */
  renderCollectionPhone?(): HTMLElement | null;
  /** Handy-App „Adventskalender“ (ab v6.5): 24 Türchen rendern. */
  renderAdventPhone?(): HTMLElement | null;
  /** Handy-App „Feste“ (ab v9.1): Jahreszeiten-Feste rendern. */
  renderFestivalsPhone?(): HTMLElement | null;
  /** Handy-App „Turniere“ (ab v9.6): Ligen, Tabellen, Pokale rendern. */
  renderTournamentsPhone?(): HTMLElement | null;
  /** Handy-Karte (ab v6.1): optionale Sammelansicht (grobe Gebiete) an/aus. */
  isCollectionMapOn?(): boolean;
  onToggleCollectionMap?(): void;
  getCollectionMapAreas?(): import('../collections/collectionData').CollectionMapArea[];
  /** Handy-App „Polizei“ (ab v8.9): Bußgelder, Haftbefehl, Anwalt, Licht. */
  getPhonePoliceModel?(): import('../phone/PhoneUi').PhonePoliceModel | null;
  onPhonePoliceAction?(action: import('../phone/PhoneUi').PhonePoliceAction): { ok: boolean; message?: string } | void;
  /** Handy-App „Wohnung“ (ab v9.3): Miete zahlen, Zuhause wählen, Umzug, Alarmanlage. */
  onHomeAction?(action: import('../gameplay/homeLifePhoneUi').HomePhoneAction): import('../gameplay/homeLifePhoneUi').HomePhoneResult;
  /** Handy-App „Bank“ (ab v9.9): Konten, Kredit, Immobilien. */
  onBankAction?(action: import('../bank/bankPhoneUi').BankPhoneAction): import('../bank/bankPhoneUi').BankPhoneResult;
  /** Handy-Missionen-App: Kapitel wiederholen bzw. laufende Story-Mission abbrechen. */
  onReplayChapter?(chapterIndex: number): void;
  onCancelStoryMission?(): void;
  /** Handy-Missionen-App: Landluft-Mission starten bzw. abbrechen (ab v3.8). */
  onStartLandMission?(missionId: import('../landstory/landStoryTypes').LandMissionId): void;
  onCancelLandMission?(): void;
  /** Handy-App „Reviere“ (ab v4.5): Bandenauftrag starten bzw. abbrechen. */
  onStartGangContract?(offerId: string): boolean;
  onCancelGangContract?(): void;
  /** Daten für die Handy-Karte (Spieler, Missionen, Ziel). */
  getPhoneMapModel?(): PhoneMapModel;
  /** Daten für die Handy-App „Missionen/Story“. */
  getPhoneMissionModel?(): PhoneMissionModel;
  /** Daten für die Handy-App „Reviere“ (Banden, Respekt, Aufträge; ab v4.5). */
  getPhoneGangModel?(): import('../phone/PhoneUi').PhoneGangModel;
  /** true, solange ein Ladepanel offen ist – ESC/P schließt dann nur das Panel. */
  isPanelOpen?(): boolean;
  /** Pause-Menü v3.2: Modell für Karte, Taxi-Reiseziele und Wegpunkt. */
  getPauseMapModel?(): PauseMapModel;
  /** Pause-Menü v3.2: Taxi-Schnellreise starten. */
  onTaxiTravel?(destination: PauseTaxiDestination): void;
  /** Pause-Menü v3.2: fertige Missions-/Job-Liste für den Tab „Missionen“. */
  getPauseMissions?(): PauseMissionItem[];
  /** Tutorial abgeschlossen oder übersprungen (ab v5.8): Startbonus und erste Schritte. */
  onTutorialFinished?(info: { skipped: boolean }): void;
  /** Tutorial neu gestartet (ab v5.8): Tracking im Hauptmodul zurücksetzen. */
  onTutorialRestarted?(): void;
  /** Startziel aus dem offenen Startbildschirm (Story, Job, Umsehen; ab v9.5). */
  onStartGoal?(goalId: StartGoalId): void;
}

/**
 * Fassade für HUD, Minimap, Touch-Steuerung, Menüs und Speichern.
 * main.ts muss nur `new GameUi(...)`, `ui.update(dt)` und `ui.setTelemetry(...)` aufrufen.
 */
export class GameUi {
  readonly hud: Hud;
  readonly touch: TouchControls;
  readonly menus: Menus;
  readonly root: HTMLElement;

  private readonly bus: EventBus<WebGtaEvents>;
  private readonly input: InputManager;
  private readonly audio: AudioEngine;
  private readonly loop: GameLoop;
  private readonly save: SaveManager;
  private touchDevice: boolean;
  private touchDetected = false;

  private readonly handleTouchPointer = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') this.handleTouchSignal();
  };

  private readonly handleTouchStart = (): void => {
    this.handleTouchSignal();
  };
  private readonly applyPresetCallback: (preset: GraphicsPresetName) => void;
  private readonly onStartNewCallback?: () => void;
  private readonly onContinueCallback?: (state: GameSave) => void;
  private readonly onRestartCallback?: () => void;
  private readonly onAimAssistCallback?: (enabled: boolean) => void;
  private readonly onMotionBlurCallback?: (enabled: boolean) => void;
  private readonly onSteeringSensitivityCallback?: (value: SteeringSensitivity) => void;
  private readonly onLookSensitivityCallback?: (value: LookSensitivity) => void;
  private readonly onCarCameraDistanceCallback?: (value: CarCameraDistance) => void;
  private readonly onCarCameraModeCallback?: (value: CarCameraMode) => void;
  private readonly onCarCameraRecenterCallback?: (value: CarCameraRecenter) => void;
  private readonly onInvertYCallback?: (enabled: boolean) => void;
  private readonly onCameraShakeCallback?: (enabled: boolean) => void;
  private readonly onFieldOfViewCallback?: (fov: number) => void;
  private readonly onBrightnessCallback?: (brightness: number) => void;
  private readonly onAntialiasCallback?: (enabled: boolean) => void;
  private readonly onFpsLimitCallback?: (limit: FpsLimit) => void;
  private readonly onMouseSensitivityCallback?: (sensitivity: number) => void;
  private readonly onChristmasModeCallback?: (enabled: boolean) => void;
  private readonly onFestivalModeCallback?: (mode: import('../christmas/festivalData').FestivalMode) => void;
  private readonly onWeatherCallback?: (kind: WeatherKind) => void;
  private readonly onWeatherAutoCallback?: (enabled: boolean) => void;
  private readonly onWeatherEffectsCallback?: (enabled: boolean) => void;
  private readonly getWeatherCallback?: () => { kind: WeatherKind; auto: boolean };
  private readonly onGangRetaliationCallback?: (enabled: boolean) => void;
  private readonly onLlmDialogueCallback?: (enabled: boolean) => void;
  private readonly onCarViewCallback?: (value: CarView) => void;
  private readonly onJoystickModeCallback?: (mode: JoystickMode) => void;
  private readonly onCrouchModeCallback?: (mode: CrouchMode) => void;
  private readonly haptics = new Haptics();
  private readonly onPhotoModeCallback?: () => void;
  private readonly onTeleportToTargetCallback?: () => void;
  private readonly onStoryContinueCallback?: () => void;
  private readonly onEndingsGalleryCallback?: () => void;
  private readonly isPanelOpenCallback?: () => boolean;
  private readonly getPhoneMissionModelCallback?: () => PhoneMissionModel;
  private readonly getPauseMissionsCallback?: () => PauseMissionItem[];
  private readonly onTutorialFinishedCallback?: (info: { skipped: boolean }) => void;
  private readonly onTutorialRestartedCallback?: () => void;
  private readonly onStartGoalCallback?: (goalId: StartGoalId) => void;
  private phone: PhoneUi | null = null;
  private mpManager: MultiplayerManager | null = null;
  private mpPanel: MultiplayerPanel | null = null;
  private mpReturn: 'start' | 'pause' = 'start';

  private readonly unsubscribers: Array<() => void> = [];
  private playing = false;
  private touchVisible = false;
  private disposed = false;
  private pendingToast: { text: string; tone: 'info' | 'success' | 'warning' | 'danger' } | null = null;
  private startSaveNotice: string | null = null;
  private hintQueue: HintId[] = [];
  private currentHint: HintId | null = null;
  private hintRemaining = 0;
  private hintGap = 0;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    // Keine Spieltasten, solange in einem Textfeld (z. B. Import-Code oder Slot-Name) getippt wird.
    const editTarget = event.target as HTMLElement | null;
    if (editTarget) {
      const tag = editTarget.tagName;
      if (tag === 'TEXTAREA' || editTarget.isContentEditable) return;
      if (tag === 'INPUT') {
        const type = (editTarget as HTMLInputElement).type;
        if (type !== 'range' && type !== 'checkbox' && type !== 'radio' && type !== 'button') return;
      }
    }
    if (this.menus.isStartGoalsOpen()) {
      if (event.code === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.menus.closeStartGoals();
        this.handleStartGoalsClosed();
      }
      return;
    }
    if (this.menus.isControlsBoardOpen()) {
      if (event.code === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.menus.closeControlsBoard();
      }
      return;
    }
    if (this.menus.isCareerOverlayOpen()) {
      if (event.code === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.menus.closeCareerOverlay();
      }
      return;
    }
    if (this.phone?.isOpen()) {
      if (event.code === 'Escape' || event.code === 'KeyH') {
        event.preventDefault();
        event.stopPropagation();
        this.phone.close();
      }
      return;
    }
    if (this.mpPanel?.isOpen()) {
      if (event.code === 'Escape') {
        event.preventDefault();
        this.mpPanel.handleEscape();
      }
      return;
    }
    if (event.code === 'Escape' || event.code === 'KeyP') {
      if (this.playing) {
        // ESC bei offener großer Karte schließt nur die Karte, nicht die Pause.
        if (this.hud.isBigMapOpen()) {
          event.preventDefault();
          this.hud.closeBigMap();
          return;
        }
        // ESC bei offenem Panel schließt nur das Panel (Shops-Handler), nicht die Pause.
        if (this.isPanelOpenCallback?.()) return;
        event.preventDefault();
        this.pause();
      } else if (this.menus.isPauseOpen()) {
        event.preventDefault();
        this.resume();
      }
      return;
    }
    if (event.code === 'KeyB' && this.playing) {
      event.preventDefault();
      this.hud.toggleBigMap();
      return;
    }
    // Multiplayer im Spiel: Enter öffnet den Chat, U die Emotes (Handy: HUD-Leiste).
    if ((event.code === 'Enter' || event.code === 'KeyU') && this.playing && this.mpManager?.isPlaying()) {
      event.preventDefault();
      this.mpPanel?.focusShortcut(event.code === 'Enter' ? 'chat' : 'emote');
      this.openMultiplayer();
      return;
    }
    if (event.code === 'KeyH' && this.playing) {
      event.preventDefault();
      // Handy nur öffnen, wenn keine Eingabe blockiert (z. B. kein Gespräch, kein Fotomodus).
      if (this.input.isEnabled && !this.hud.isBigMapOpen() && !this.isPanelOpenCallback?.()) {
        this.openPhone();
      }
    }
  };

  /** Erstes Touch-Event aktiviert die Touch-Steuerung (Auto) auch ohne mobile UA. */
  private handleTouchSignal(): void {
    if (this.touchDetected) return;
    this.touchDetected = true;
    if (this.touchDevice) return;
    this.touchDevice = true;
    if (this.save.state.settings.touchControls === 'auto') {
      this.applyTouchMode('auto');
    }
  }

  private readonly handleVisibility = (): void => {
    if (document.hidden && this.playing) {
      this.save.save('auto');
    }
  };

  private readonly handlePageHide = (): void => {
    if (this.playing) this.save.save('auto');
  };

  constructor(options: GameUiOptions) {
    this.root = options.root;
    this.bus = options.bus;
    this.input = options.input;
    this.audio = options.audio;
    this.loop = options.loop;
    this.save = options.save;
    this.applyPresetCallback = options.applyPreset;
    this.onStartNewCallback = options.onStartNew;
    this.onContinueCallback = options.onContinue;
    this.onRestartCallback = options.onRestart;
    this.onAimAssistCallback = options.onAimAssist;
    this.onMotionBlurCallback = options.onMotionBlur;
    this.onSteeringSensitivityCallback = options.onSteeringSensitivity;
    this.onLookSensitivityCallback = options.onLookSensitivity;
    this.onCarCameraDistanceCallback = options.onCarCameraDistance;
    this.onCarCameraModeCallback = options.onCarCameraMode;
    this.onCarCameraRecenterCallback = options.onCarCameraRecenter;
    this.onInvertYCallback = options.onInvertY;
    this.onCameraShakeCallback = options.onCameraShake;
    this.onFieldOfViewCallback = options.onFieldOfView;
    this.onBrightnessCallback = options.onBrightness;
    this.onAntialiasCallback = options.onAntialias;
    this.onFpsLimitCallback = options.onFpsLimit;
    this.onMouseSensitivityCallback = options.onMouseSensitivity;
    this.onChristmasModeCallback = options.onChristmasMode;
    this.onFestivalModeCallback = options.onFestivalMode;
    this.onWeatherCallback = options.onWeather;
    this.onWeatherAutoCallback = options.onWeatherAuto;
    this.onWeatherEffectsCallback = options.onWeatherEffects;
    this.getWeatherCallback = options.getWeather;
    this.onGangRetaliationCallback = options.onGangRetaliation;
    this.onLlmDialogueCallback = options.onLlmDialogue;
    this.onCarViewCallback = options.onCarView;
    this.onJoystickModeCallback = options.onJoystickMode;
    this.onCrouchModeCallback = options.onCrouchMode;
    this.onPhotoModeCallback = options.onPhotoMode;
    this.onTeleportToTargetCallback = options.onTeleportToTarget;
    this.onStoryContinueCallback = options.onStoryContinue;
    this.onEndingsGalleryCallback = options.onEndingsGallery;
    this.isPanelOpenCallback = options.isPanelOpen;
    this.getPhoneMissionModelCallback = options.getPhoneMissionModel;
    this.getPauseMissionsCallback = options.getPauseMissions;
    this.onTutorialFinishedCallback = options.onTutorialFinished;
    this.onTutorialRestartedCallback = options.onTutorialRestarted;
    this.onStartGoalCallback = options.onStartGoal;
    this.touchDevice =
      options.touchDevice ??
      (typeof window !== 'undefined' &&
        (window.matchMedia?.('(pointer: coarse)').matches === true || navigator.maxTouchPoints > 0));

    // Aktuellen Speicherstand lesen (Status für Hinweise).
    const loaded = this.save.reload();
    if (loaded.status === 'corrupt') {
      // Beschädigter Spielstand wird gemeldet und nicht überschrieben (v9.10).
      this.pendingToast = { text: TOAST_TEXTS.saveCorrupt, tone: 'warning' };
      this.startSaveNotice = loaded.message;
    } else if (loaded.status === 'version') {
      this.pendingToast = { text: TOAST_TEXTS.saveVersion, tone: 'warning' };
      this.startSaveNotice = loaded.message;
    }

    const settings = this.save.state.settings;
    this.applyHudColorScheme(settings.hudColorScheme);

    this.hud = new Hud({
      root: options.root,
      bus: options.bus,
      onPause: () => this.pause(),
      onHelp: () => this.menus.openControlsBoard(),
      onTutorialSkip: () => this.skipTutorial(),
      onHintClose: () => this.hintClosed(),
      onPhotoMode: options.onPhotoMode ? () => this.onPhotoModeCallback?.() : undefined,
      onTeleport: options.onTeleportToTarget ? () => options.onTeleportToTarget?.() : undefined,
      onPhone: () => this.openPhone(),
    });
    this.touch = new TouchControls({
      root: options.root,
      input: options.input,
      canvas: options.canvas,
    });
    this.menus = new Menus(options.root, {
      onStartNew: () => this.startNew(),
      onContinue: () => this.continueGame(),
      onResume: () => this.resume(),
      onRestart: () => this.restart(),
      onPreset: (preset) => this.changePreset(preset),
      onVolume: (volume) => this.changeVolume(volume),
      onSfxVolume: (volume) => this.changeMixSetting('sfxVolume', volume),
      onAmbienceVolume: (volume) => this.changeMixSetting('ambienceVolume', volume),
      onMusicVolume: (volume) => this.changeMixSetting('musicVolume', volume),
      onRadioVolume: (volume) => this.changeMixSetting('radioVolume', volume),
      onVoiceVolume: (volume) => this.changeMixSetting('voiceVolume', volume),
      onLlmDialogue: (enabled) => this.changeLlmDialogue(enabled),
      onMusicEnabled: (enabled) => this.changeMusicEnabled(enabled),
      onTouchMode: (mode) => this.changeTouchMode(mode),
      onAimAssist: (enabled) => this.changeAimAssist(enabled),
      onMotionBlur: (enabled) => this.changeMotionBlur(enabled),
      onFov: (value) => this.changeFov(value),
      onBrightness: (value) => this.changeBrightness(value),
      onAntialias: (enabled) => this.changeAntialias(enabled),
      onFpsLimit: (value) => this.changeFpsLimit(value),
      onShowFps: (enabled) => this.changeShowFps(enabled),
      onMouseSensitivity: (value) => this.changeMouseSensitivity(value),
      onTouchSensitivity: (value) => this.changeTouchSensitivity(value),
      onKeyBinding: (action, code) => this.changeKeyBinding(action, code),
      onResetKeyBindings: () => this.resetKeyBindings(),
      onTouchButtonScale: (value) => this.changeTouchButtonScale(value),
      onTouchButtonOffset: (value) => this.changeTouchButtonOffset(value),
      onLeftHanded: (enabled) => this.changeLeftHanded(enabled),
      onMuteAll: (enabled) => this.changeMuteAll(enabled),
      onSubtitles: (enabled) => this.changeSubtitles(enabled),
      onSubtitleScale: (value) => this.changeSubtitleScale(value),
      onHudScale: (value) => this.changeHudScale(value),
      onColorblindMode: (enabled) => this.changeColorblindMode(enabled),
      onHudTextContrast: (enabled) => this.changeHudTextContrast(enabled),
      onSteeringSensitivity: (value) => this.changeSteeringSensitivity(value),
      onLookSensitivity: (value) => this.changeLookSensitivity(value),
      onCarCameraDistance: (value) => this.changeCarCameraDistance(value),
      onCarCameraMode: (value) => this.changeCarCameraMode(value),
      onCarCameraRecenter: (value) => this.changeCarCameraRecenter(value),
      onInvertY: (enabled) => this.changeInvertY(enabled),
      onCameraShake: (enabled) => this.changeCameraShake(enabled),
      onChristmasMode: (enabled) => this.changeChristmasMode(enabled),
      onFestivalMode: (mode) => this.changeFestivalMode(mode),
      onWeather: (kind) => this.changeWeather(kind),
      onWeatherAuto: (enabled) => this.changeWeatherAuto(enabled),
      onWeatherEffects: (enabled) => this.changeWeatherEffects(enabled),
      onCarView: (value) => this.changeCarView(value),
      onJoystickMode: (mode) => this.changeJoystickMode(mode),
      onVibration: (enabled) => this.changeVibration(enabled),
      onStoryContinue: () => this.handleStoryContinue(),
      onEndingsGallery: () => this.onEndingsGalleryCallback?.(),
      onCrouchMode: (mode) => this.changeCrouchMode(mode),
      onHudColorScheme: (value) => this.changeHudColorScheme(value),
      onResetAll: () => this.resetAllSettings(),
      onRestartTutorial: () => this.restartTutorial(),
      onHintsEnabled: (enabled) => this.changeHintsEnabled(enabled),
      isFirstHelpOpen: () => this.save.state.tutorial?.helpSeen !== true,
      onHelpOpened: () => this.markHelpOpened(),
      onShowStartGoals: () => this.openStartGoals(),
      onStartGoal: (goalId) => this.handleStartGoal(goalId),
      onStartGoalsClosed: () => this.handleStartGoalsClosed(),
      renderCareer: (container) => {
        container.replaceChildren(renderCareerContent(this.save.state));
      },
      getSaveSlots: () => this.save.listSlots(),
      onSlotNew: (id) => this.startNew(id),
      onSlotLoad: (id) => this.loadSlotInUi(id),
      onSlotSave: (id) => this.saveCurrentToSlot(id),
      onSlotDelete: (id) => this.deleteSlotInUi(id),
      onSlotRename: (id, name) => {
        const next = this.save.renameSlot(id, name);
        this.syncPauseInfo();
        this.menus.flashSaveMessage(`Slot ${id} heißt jetzt „${next}“.`);
      },
      onExportSave: (kind) => this.exportSaveFromUi(kind),
      onImportSave: (text, confirmed) => this.importSaveFromUi(text, confirmed),
      onUiSound: () => {
        this.unlockAudio();
        this.audio.playUiClick(660);
      },
      onMultiplayer: () => this.openMultiplayer(),
      onSaveNow: () => {
        this.save.save('manual');
      },
      onLoadLast: () => this.loadLastFromPause(),
      getPauseMapModel: () => options.getPauseMapModel?.() ?? this.emptyPauseModel(),
      onSetWaypoint: (x, z, label) => {
        options.onSetWaypoint?.(x, z, label);
        this.syncPauseInfo();
      },
      onClearWaypoint: () => {
        options.onClearWaypoint?.();
        this.syncPauseInfo();
      },
      onTaxiTravel: (destination) => {
        options.onTaxiTravel?.(destination);
        if (this.menus.isPauseOpen()) this.resume();
        else this.syncPauseInfo();
      },
      getPauseMissions: () => this.buildPauseMissions(),
    });

    this.phone = new PhoneUi({
      root: options.root,
      save: this.save,
      bus: this.bus,
      onClose: () => this.handlePhoneClosed(),
      getMapModel: () =>
        options.getPhoneMapModel?.() ?? {
          playerX: 0,
          playerZ: 0,
          heading: 0,
          inVehicle: false,
          targetX: null,
          targetZ: null,
          missions: [],
          jobs: [],
        },
      getMissionModel: () =>
        options.getPhoneMissionModel?.() ?? {
          activeTitle: null,
          activeObjective: null,
          progressText: '',
          progressFrac: null,
          timeLeftSec: null,
          storyActive: false,
          storyChapterLabel: 'Freies Spiel',
          storyTitle: 'Neon Bay',
          storyBeatLabel: 'Keine Story aktiv.',
          storyProgressText: '',
          canTeleport: false,
          jobs: [],
          activeJob: null,
        },
      onSetWaypoint: (x, z, label) => options.onSetWaypoint?.(x, z, label),
      onClearWaypoint: () => options.onClearWaypoint?.(),
      onTeleportToStart: () => this.onTeleportToTargetCallback?.(),
      onStartJob: (jobId) => options.onStartJob?.(jobId),
      onCancelJob: () => options.onCancelJob?.(),
      onEmergencyCall: (service) => options.onEmergencyCall?.(service) ?? { ok: false, reason: 'unavailable' },
      onTransfer: (recipientId, recipientName, amount) => options.onPhoneTransfer?.(recipientId, recipientName, amount),
      getRadioState: () => options.getPhoneRadioState?.() ?? null,
      onRadioStation: (index) => options.onPhoneRadioStation?.(index),
      onRadioMuted: (muted) => options.onPhoneRadioMuted?.(muted),
      capturePhoto: () => options.capturePhonePhoto?.() ?? null,
      onWardrobeChange: () => options.onWardrobeChange?.(),
      renderCollectionPhone: () => options.renderCollectionPhone?.() ?? null,
      renderAdventPhone: () => options.renderAdventPhone?.() ?? null,
      renderFestivalsPhone: () => options.renderFestivalsPhone?.() ?? null,
      renderTournamentsPhone: () => options.renderTournamentsPhone?.() ?? null,
      isCollectionMapOn: () => options.isCollectionMapOn?.() === true,
      onToggleCollectionMap: () => options.onToggleCollectionMap?.(),
      getCollectionMapAreas: () => options.getCollectionMapAreas?.() ?? [],
      getPoliceDailyModel: () => options.getPhonePoliceModel?.() ?? null,
      onPoliceAction: (action) => options.onPhonePoliceAction?.(action),
      onHomeAction: (action) => options.onHomeAction?.(action) ?? { ok: false, message: 'Nicht verfügbar' },
      onBankAction: (action) => options.onBankAction?.(action) ?? { ok: false, message: 'Nicht verfügbar' },
      onReplayChapter: (chapterIndex) => options.onReplayChapter?.(chapterIndex),
      onCancelStoryMission: () => options.onCancelStoryMission?.(),
      onStartLandMission: (missionId) => options.onStartLandMission?.(missionId),
      onCancelLandMission: () => options.onCancelLandMission?.(),
      getGangModel: () =>
        options.getPhoneGangModel?.() ?? {
          gangs: [],
          activeContract: null,
          incomeTotal: 0,
          captures: 0,
          contractsDone: 0,
          defenseWins: 0,
          retaliationEnabled: true,
          offers: [],
        },
      onStartGangContract: (offerId) => options.onStartGangContract?.(offerId) ?? false,
      onCancelGangContract: () => options.onCancelGangContract?.(),
      onGangRetaliation: (enabled) => this.changeGangRetaliation(enabled),
      onCallCar: (specId) => {
        const result = options.onCallCar?.(specId) ?? {
          ok: false,
          message: 'Auto rufen ist gerade nicht verfügbar.',
        };
        if (result.ok) this.bus.emit('onPhoneCue', { kind: 'ring' });
        return result;
      },
      onVolume: (volume) => this.changeVolume(volume),
      onSfxVolume: (volume) => this.changeMixSetting('sfxVolume', volume),
      onAmbienceVolume: (volume) => this.changeMixSetting('ambienceVolume', volume),
      onMusicVolume: (volume) => this.changeMixSetting('musicVolume', volume),
      onRadioVolume: (volume) => this.changeMixSetting('radioVolume', volume),
      onVoiceVolume: (volume) => this.changeMixSetting('voiceVolume', volume),
      onLlmDialogue: (enabled) => this.changeLlmDialogue(enabled),
      onMusicEnabled: (enabled) => this.changeMusicEnabled(enabled),
      onLookSensitivity: (value) => this.changeLookSensitivity(value),
      onCarCameraMode: (value) => this.changeCarCameraMode(value),
      onCrouchMode: (mode) => this.changeCrouchMode(mode),
      onAimAssist: (enabled) => this.changeAimAssist(enabled),
      onVibration: (enabled) => this.changeVibration(enabled),
      onBadgeChange: (count) => this.hud.setPhoneBadge(count),
      onUiSound: () => {
        this.unlockAudio();
        this.audio.playUiClick(660);
      },
    });

    this.menus.setSettings(settings);
    this.syncWeatherMenu();
    this.applySoundSettings(settings);
    this.applyKeyBindings(settings);
    this.applyInputSensitivity(settings);
    this.applyVisualSettings(settings);
    this.onAimAssistCallback?.(settings.aimAssist);
    this.onMotionBlurCallback?.(settings.motionBlur !== false);
    this.onSteeringSensitivityCallback?.(settings.steeringSensitivity);
    this.onLookSensitivityCallback?.(settings.lookSensitivity);
    this.onCarCameraDistanceCallback?.(settings.carCameraDistance);
    this.onCarCameraModeCallback?.(settings.carCameraMode);
    this.onCarCameraRecenterCallback?.(settings.carCameraRecenter);
    this.onInvertYCallback?.(settings.invertY);
    this.onCameraShakeCallback?.(settings.cameraShake);
    this.onCarViewCallback?.(settings.carView);
    this.onJoystickModeCallback?.(settings.joystickMode);
    this.onCrouchModeCallback?.(settings.crouchMode);
    this.haptics.setEnabled(settings.vibration);
    this.applyTouchMode(settings.touchControls);
    this.unsubscribers.push(this.save.attachToBus(this.bus));
    this.unsubscribers.push(
      this.bus.on('onPresetChange', () => {
        this.syncSettingsUi();
      }),
    );
    // Vibrationsfeedback: starker Crash, Verhaftung, Mission geschafft (mit Cooldown).
    this.unsubscribers.push(
      this.bus.on('onDamage', ({ targetKind, amount }) => {
        if (targetKind === 'vehicle' && amount >= 8) this.haptics.trigger('crash');
      }),
      this.bus.on('onWantedOutcome', ({ outcome }) => {
        if (outcome === 'busted') this.haptics.trigger('busted');
      }),
      this.bus.on('onMissionUpdate', ({ status }) => {
        if (status === 'completed') this.haptics.trigger('success');
      }),
    );

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('pointerdown', this.handleTouchPointer, { capture: true });
    window.addEventListener('touchstart', this.handleTouchStart, { capture: true, passive: true });
    document.addEventListener('visibilitychange', this.handleVisibility);
    window.addEventListener('pagehide', this.handlePageHide);

    // Startbildschirm: noch kein Spielstart, Eingaben aus.
    this.playing = false;
    this.input.setEnabled(false);
    this.touch.setEnabled(false);
    this.hud.setVisible(false);
    this.loop.pause();
    this.menus.showStart(this.save.hasSave());
    this.menus.setSettings({ ...settings, preset: options.initialPreset });
    this.menus.setPresetAutoNote(options.presetAutoNote ?? null);
    if (this.startSaveNotice) this.menus.flashSaveMessage(this.startSaveNotice);
  }

  /**
   * Nach einem abgefangenen Fehler (v9.10): an den letzten Speicherpunkt zurück.
   * Gibt false zurück, wenn das Wiederherstellen nicht geklappt hat (dann neu laden).
   */
  recoverFromCrash(state: GameSave): boolean {
    try {
      this.restoreLoadedState(state);
      if (this.playing || this.menus.isPauseOpen() || this.menus.isStartOpen?.()) {
        this.menus.hideStart();
        this.menus.hidePause();
        this.hud.setVisible(true);
        this.input.setEnabled(true);
        this.input.resetState();
        this.playing = true;
        this.save.setAutoSave(true);
        this.loop.resume();
        this.loop.resetClock();
        this.updateTouchVisibility();
      }
      return true;
    } catch {
      return false;
    }
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get isTouchVisible(): boolean {
    return this.touchVisible;
  }

  // ------------------------------------------------------------ Spielsteuerung

  /**
   * Neues Spiel starten (ab v7.1): im angegebenen Slot oder im ersten freien Slot.
   * Kein stilles Überschreiben: sind alle drei Slots belegt, kommt ein Hinweis.
   */
  private startNew(slotId?: SlotId): void {
    this.unlockAudio();
    let target = slotId;
    if (!target) {
      const slots = this.save.listSlots();
      const active = slots.find((slot) => slot.active);
      if (active && active.empty) target = active.id;
      else target = slots.find((slot) => slot.empty)?.id;
    }
    if (!target) {
      this.menus.flashSaveMessage('Alle 3 Slots sind belegt. Lösche oder überschreibe zuerst einen Slot.');
      return;
    }
    this.save.setActiveSlot(target);
    this.save.resetProgress();
    this.onStartNewCallback?.();
    this.save.save('manual');
    this.hud.resetTransient();
    this.hud.applySaveState(this.save.state);
    this.beginPlay();
    const name = this.save.getActiveSlotName();
    this.hud.addToast(`${TOAST_TEXTS.newGame} – Slot ${target} (${name}) · Autosave an`, 'info', 2800);
    if (!this.save.state.tutorial || this.save.state.tutorial.completed) {
      this.hud.addToast(MISSION_START_HINT, 'info', 3600);
    }
  }

  // ------------------------------------------------------------ Spielstand-Slots (ab v7.1)

  /** Lädt einen Slot: im Startmenü startet das Spiel, im Pausenmenü läuft es danach weiter. */
  private loadSlotInUi(id: SlotId): void {
    const loaded = this.save.loadSlot(id);
    if (loaded.status !== 'ok') {
      this.menus.flashSaveMessage(`Slot ${id} konnte nicht geladen werden (leer oder beschädigt).`);
      this.menus.refreshSlots();
      return;
    }
    this.restoreLoadedState(loaded.state);
    const name = this.save.getActiveSlotName();
    if (this.menus.isPauseOpen()) {
      // Im Pausenmenü: wie „Aktiven Slot neu laden“ direkt weiterspielen.
      this.playing = true;
      this.save.setAutoSave(true);
      this.menus.hidePause();
      this.menus.hideStart();
      this.hud.setVisible(true);
      this.input.setEnabled(true);
      this.input.resetState();
      this.loop.resume();
      this.loop.resetClock();
      this.updateTouchVisibility();
      this.syncTutorialBanner();
      this.hud.addToast(`Slot ${id} geladen (${name}) – Autosave an.`, 'success', 2800);
    } else {
      this.beginPlay();
      this.hud.addToast(`Slot ${id} geladen (${name}) – Autosave an.`, 'success', 2800);
    }
  }

  /** Speichert den laufenden Stand in einen Slot und macht ihn zum aktiven Slot. */
  private saveCurrentToSlot(id: SlotId): void {
    if (!this.playing && !this.menus.isPauseOpen()) return;
    const ok = this.save.saveToSlot(id);
    this.syncPauseInfo();
    if (!ok) {
      this.menus.flashSaveMessage(`Speichern in Slot ${id} fehlgeschlagen (Speicher voll oder blockiert).`);
      return;
    }
    const name = this.save.getActiveSlotName();
    this.menus.flashSaveMessage(`In Slot ${id} „${name}“ gespeichert – Autosave speichert jetzt hier.`);
  }

  /** Löscht einen Slot (im Pausenmenü nur nicht-aktive Slots). */
  private deleteSlotInUi(id: SlotId): void {
    if (this.save.getActiveSlotId() === id && this.playing) {
      this.menus.flashSaveMessage('Der aktive Slot kann nicht gelöscht werden, während das Spiel läuft.');
      return;
    }
    if (this.save.getActiveSlotId() === id && this.menus.isPauseOpen()) {
      this.menus.flashSaveMessage('Der aktive Slot kann nicht gelöscht werden. Zum Löschen im Startmenü löschen.');
      return;
    }
    this.save.deleteSlot(id);
    this.menus.setHasSave(this.save.hasSave());
    this.menus.refreshSlots();
    this.menus.flashSaveMessage(`Slot ${id} gelöscht.`);
  }

  /** Aktuellen bzw. aktiven Stand als JSON-Datei herunterladen oder als Code kopieren. */
  private exportSaveFromUi(kind: 'file' | 'code'): void {
    if (this.menus.isPauseOpen()) {
      this.save.save('pause');
      this.menus.refreshSlots();
    } else if (this.save.hasSave()) {
      const loaded = this.save.reload();
      if (loaded.status !== 'ok') {
        this.menus.setTransferMessage('Kein gültiger Spielstand zum Exportieren vorhanden.');
        return;
      }
      this.menus.refreshSlots();
    } else {
      this.menus.setTransferMessage('Noch kein Spielstand vorhanden – starte zuerst ein Spiel oder importiere einen Stand.');
      return;
    }
    const snapshot = this.save.getSnapshot();
    try {
      if (kind === 'file') {
        const json = exportSaveToJson(snapshot, Date.now());
        const filename = exportSaveFilename(this.save.getActiveSlotName(), Date.now());
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 2000);
        this.menus.setTransferMessage(`Datei „${filename}“ wird heruntergeladen.`);
      } else {
        const code = exportSaveToCode(snapshot);
        const copyFallback = (): void => {
          const textareas = Array.from(this.root.querySelectorAll<HTMLTextAreaElement>('.wg-import-code'));
          for (const area of textareas) area.value = code;
          this.menus.setTransferMessage('Kopieren nicht erlaubt – der Code steht im Textfeld. Bitte markieren und kopieren.');
        };
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          navigator.clipboard
            .writeText(code)
            .then(() => this.menus.setTransferMessage('Spielstand-Code in die Zwischenablage kopiert.'))
            .catch(copyFallback);
        } else {
          copyFallback();
        }
      }
    } catch {
      this.menus.setTransferMessage('Export fehlgeschlagen. Bitte erneut versuchen.');
    }
  }

  /** Import aus Datei/Code: prüfen, ggf. nachfragen, in einen Slot übernehmen. */
  private importSaveFromUi(text: string, confirmed: boolean): SaveImportUiResult {
    const parsed = parseSaveImport(text);
    if (!parsed.ok) return { ok: false, message: parsed.error };
    const slots = this.save.listSlots();
    const active = slots.find((slot) => slot.active);
    const target =
      active && active.empty
        ? active.id
        : slots.find((slot) => slot.empty)?.id ?? active?.id ?? SLOT_IDS[0];
    const targetInfo = slots.find((slot) => slot.id === target);
    if (targetInfo && !targetInfo.empty && !confirmed) {
      return {
        ok: false,
        needsConfirm: true,
        slotId: target,
        message: `Slot ${target} „${targetInfo.name}“ ist belegt. Der Import überschreibt diesen Stand. Fortfahren?`,
      };
    }
    const ok = this.save.importIntoSlot(target, parsed.save);
    if (!ok) return { ok: false, message: 'Import fehlgeschlagen (Speicher voll oder blockiert).' };
    const name = this.save.getActiveSlotName();
    const versionNote = parsed.migrated
      ? ` Alter Stand (Version ${parsed.sourceVersion}) wurde übernommen.`
      : '';
    if (this.menus.isPauseOpen()) {
      // Im Pausenmenü direkt in den importierten Stand wechseln.
      this.restoreLoadedState(this.save.state);
      this.playing = true;
      this.save.setAutoSave(true);
      this.menus.hidePause();
      this.menus.hideStart();
      this.hud.setVisible(true);
      this.input.setEnabled(true);
      this.input.resetState();
      this.loop.resume();
      this.loop.resetClock();
      this.updateTouchVisibility();
      this.syncTutorialBanner();
      const message = `Import erfolgreich in Slot ${target} (${name}).${versionNote}`;
      this.hud.addToast(message, 'success', 4200);
      return { ok: true, message };
    }
    this.menus.setHasSave(this.save.hasSave());
    this.menus.refreshSlots();
    return {
      ok: true,
      message: `Import erfolgreich in Slot ${target} (${name}).${versionNote} Tippe jetzt auf „Laden“.`,
    };
  }

  private continueGame(): void {
    const loaded = this.save.reload();
    if (loaded.status !== 'ok') {
      this.startNew();
      return;
    }
    this.restoreLoadedState(loaded.state);
    this.beginPlay();
  }

  /** Menü „Story fortsetzen“: aus dem Startmenü laden und Story starten, im Pausenmenü nur fortsetzen. */
  private handleStoryContinue(): void {
    if (this.playing) return;
    if (this.menus.isPauseOpen()) {
      this.resume();
      this.onStoryContinueCallback?.();
      return;
    }
    const loaded = this.save.reload();
    if (loaded.status !== 'ok') {
      this.startNew();
      this.onStoryContinueCallback?.();
      return;
    }
    this.restoreLoadedState(loaded.state);
    this.beginPlay();
    this.onStoryContinueCallback?.();
  }

  private restoreLoadedState(state: GameSave): void {
    this.unlockAudio();
    this.menus.setSettings(state.settings);
    this.applySoundSettings(state.settings);
    this.applyKeyBindings(state.settings);
    this.applyInputSensitivity(state.settings);
    this.applyVisualSettings(state.settings);
    this.onAimAssistCallback?.(state.settings.aimAssist);
    this.onMotionBlurCallback?.(state.settings.motionBlur !== false);
    this.onSteeringSensitivityCallback?.(state.settings.steeringSensitivity);
    this.onLookSensitivityCallback?.(state.settings.lookSensitivity);
    this.onCarCameraDistanceCallback?.(state.settings.carCameraDistance);
    this.onCarCameraModeCallback?.(state.settings.carCameraMode);
    this.onCarCameraRecenterCallback?.(state.settings.carCameraRecenter);
    this.onInvertYCallback?.(state.settings.invertY);
    this.onCameraShakeCallback?.(state.settings.cameraShake);
    this.onChristmasModeCallback?.(state.settings.christmasMode !== false);
    this.onCarViewCallback?.(state.settings.carView);
    this.onJoystickModeCallback?.(state.settings.joystickMode);
    this.onCrouchModeCallback?.(state.settings.crouchMode);
    this.haptics.setEnabled(state.settings.vibration);
    this.applyTouchMode(state.settings.touchControls);
    this.resetHints();
    this.hud.resetTransient();
    this.syncWeatherMenu();
    // Erst Spielstand wiederherstellen, dann Preset anwenden (Polizei-Preset feuert onWantedChange)
    // und zuletzt den HUD-Zustand aus dem wiederhergestellten Spielstand setzen.
    this.onContinueCallback?.(state);
    this.applyPresetCallback(state.settings.preset);
    this.hud.applySaveState(this.save.state);
  }

  private beginPlay(): void {
    this.playing = true;
    this.save.setAutoSave(true);
    this.menus.hideStart();
    this.menus.hidePause();
    this.hud.setVisible(true);
    this.input.setEnabled(true);
    this.input.resetState();
    this.loop.resume();
    this.loop.resetClock();
    this.updateTouchVisibility();
    this.syncTutorialBanner();
    if (this.pendingToast) {
      this.hud.addToast(this.pendingToast.text, this.pendingToast.tone, 3200);
      this.pendingToast = null;
    }
    this.maybeShowStartGoals();
  }

  /** Handy öffnen: blockiert Eingabe und Touch-Knöpfe, solange das Panel offen ist. */
  openPhone(): void {
    if (!this.phone || !this.playing || this.phone.isOpen()) return;
    if (this.input.isEnabled === false) return;
    this.bus.emit('onPhoneCue', { kind: 'vibrate' });
    this.input.setEnabled(false);
    this.input.resetState();
    this.touch.setEnabled(false);
    this.touch.setVisible(false);
    this.hud.setAiming(false);
    this.phone.openPhone();
  }

  /** Handy öffnen und direkt eine App zeigen (z. B. „bank“ am Bankschalter). */
  openPhoneApp(app: import('../phone/phoneState').PhoneAppId): void {
    if (!this.phone || !this.playing) return;
    if (!this.phone.isOpen()) this.openPhone();
    this.phone.openApp(app);
  }

  private handlePhoneClosed(): void {
    if (!this.playing) return;
    this.input.setEnabled(true);
    this.input.resetState();
    this.updateTouchVisibility();
  }

  /** Für Tests/Debug: Handy öffnen/schließen. */
  togglePhone(): void {
    if (!this.phone) return;
    if (this.phone.isOpen()) this.phone.close();
    else this.openPhone();
  }

  arePhoneOpen(): boolean {
    return this.phone?.isOpen() === true;
  }

  get phoneUi(): PhoneUi | null {
    return this.phone;
  }

  private emptyPauseModel(): PauseMapModel {
    return {
      playerX: 0,
      playerZ: 0,
      heading: 0,
      inVehicle: false,
      targetX: null,
      targetZ: null,
      waypoint: null,
      safehouses: [],
      garages: [],
      markers: [],
      packages: [],
      taxi: [],
    };
  }

  private buildPauseMissions(): PauseMissionItem[] {
    const custom = this.getPauseMissionsCallback?.();
    if (custom) return custom;
    const items: PauseMissionItem[] = [];
    const model = this.getPhoneMissionModelCallback?.();
    if (model) {
      items.push({
        title: `${model.storyChapterLabel}: ${model.storyTitle}`,
        state: model.storyActive ? 'Aktiv' : 'Freies Spiel',
        detail: model.activeObjective ?? model.storyBeatLabel,
        active: model.storyActive,
      });
      for (const job of model.jobs ?? []) {
        items.push({
          title: job.title,
          state: job.status === 'active' ? 'Aktiv' : job.status === 'completed' ? 'Erledigt' : 'Offen',
          detail: `${job.tagline} · ${job.rewardLabel}`,
          done: job.status === 'completed',
          active: job.status === 'active',
        });
      }
    }
    return items;
  }

  /** Lädt im Pausenmenü den letzten Spielstand und setzt das Spiel fort. */
  private loadLastFromPause(): void {
    const loaded = this.save.reload();
    if (loaded.status !== 'ok') {
      this.menus.flashSaveMessage('Kein gültiger Spielstand gefunden.');
      return;
    }
    this.restoreLoadedState(loaded.state);
    this.playing = true;
    this.save.setAutoSave(true);
    this.menus.hidePause();
    this.input.setEnabled(true);
    this.input.resetState();
    this.loop.resume();
    this.loop.resetClock();
    this.updateTouchVisibility();
    this.syncTutorialBanner();
    this.hud.addToast('Spielstand geladen.', 'success', 2000);
  }

  private pause(): void {
    if (!this.playing) return;
    this.hud.closeBigMap();
    this.playing = false;
    this.phone?.close();
    this.loop.pause();
    this.save.setAutoSave(false);
    this.input.setEnabled(false);
    this.input.exitPointerLock();
    this.touch.setEnabled(false);
    // Touch-Knöpfe nicht über dem Pausenmenü stehen lassen.
    this.updateTouchVisibility();
    this.hud.setAiming(false);
    this.save.save('pause');
    this.syncPauseInfo();
    this.menus.showPause();
    this.menus.setSettings(this.save.state.settings);
    this.syncWeatherMenu();
  }

  private syncPauseInfo(): void {
    const state = this.save.state;
    this.menus.setSafehouses(getSafehouseOverview(state.safehouses.owned, state.safehouses.last));
    this.menus.setPauseMissions(this.buildPauseMissions());
    this.menus.refreshSlots();
    const savedAt = state.savedAt > 0 ? new Date(state.savedAt).toLocaleString('de-DE') : 'noch nicht gespeichert';
    const slotId = this.save.getActiveSlotId();
    const slotName = this.save.getActiveSlotName();
    this.menus.setPauseSaveInfo(
      `Aktiver Slot: Slot ${slotId} – ${slotName} · zuletzt gespeichert: ${savedAt} · Kasse ${Math.round(state.player.cash)} $`,
    );
  }

  private resume(): void {
    if (this.playing) return;
    if (!this.menus.isPauseOpen()) return;
    this.playing = true;
    this.save.setAutoSave(true);
    this.menus.hidePause();
    this.input.setEnabled(true);
    this.input.resetState();
    this.loop.resume();
    this.loop.resetClock();
    this.updateTouchVisibility();
  }

  private restart(): void {
    this.save.resetProgress();
    this.onRestartCallback?.();
    this.save.save('manual');
    this.resetHints();
    this.hud.resetTransient();
    this.hud.applySaveState(this.save.state);
    this.hud.setAiming(false);
    this.playing = true;
    this.save.setAutoSave(true);
    this.menus.hidePause();
    this.input.setEnabled(true);
    this.input.resetState();
    this.updateTouchVisibility();
    this.loop.resume();
    this.loop.resetClock();
    this.syncTutorialBanner();
    this.hud.addToast(TOAST_TEXTS.restarted, 'info', 2200);
    if (!this.save.state.tutorial || this.save.state.tutorial.completed) {
      this.hud.addToast(MISSION_START_HINT, 'info', 3600);
    }
  }

  /** Zeigt das aktuelle Tutorial-Banner (nur beim ersten Start / nach Neustart). */
  private syncTutorialBanner(): void {
    if (!this.playing) return;
    const tutorial = this.save.state.tutorial;
    const step = tutorial ? currentTutorialStep(tutorial) : null;
    if (!step) {
      this.hud.hideTutorial();
      return;
    }
    this.hud.showTutorialStep(tutorialStepText(step, this.touchVisible), tutorial.step, TUTORIAL_TOTAL_STEPS);
  }

  /** Kriterien aus dem Spiel (Laufen, Auto, Mission …) für den aktuellen Tutorial-Schritt. */
  updateTutorial(signals: Partial<TutorialSignals>): void {
    if (!this.playing) return;
    const current = this.save.state.tutorial;
    if (!current || current.completed) return;
    const result = advanceTutorial(current, signals);
    if (!result.advanced) return;
    this.save.updateTutorial(result.tutorial);
    this.save.save('auto');
    if (result.completedNow) {
      this.hud.hideTutorial();
      this.onTutorialFinishedCallback?.({ skipped: false });
      this.maybeShowStartGoals();
    } else {
      this.syncTutorialBanner();
    }
  }

  /** Tutorial überspringen (Banner-Knopf „Überspringen“). */
  skipTutorial(): void {
    const current = this.save.state.tutorial;
    if (!current || current.completed) return;
    this.save.updateTutorial(skipTutorial(current));
    this.save.save('auto');
    this.hud.hideTutorial();
    this.onTutorialFinishedCallback?.({ skipped: true });
    this.maybeShowStartGoals();
  }

  /** Tutorial neu starten (Pausenmenü/Einstellungen). */
  restartTutorial(): void {
    const current = this.save.state.tutorial;
    this.save.updateTutorial(restartTutorial(current));
    this.save.save('settings');
    this.onTutorialRestartedCallback?.();
    if (this.playing) {
      if (this.menus.isPauseOpen()) this.resume();
      this.syncTutorialBanner();
    } else {
      this.hud.addToast('Tutorial startet beim nächsten Spielstart.', 'info', 2600);
    }
  }

  /** Offener Startbildschirm mit drei Startzielen (ab v9.5): nur nach dem Einstieg, nie für alte Spielstände. */
  private maybeShowStartGoals(): void {
    if (!this.playing) return;
    const tutorial = this.save.state.tutorial;
    if (!tutorial || !tutorial.completed || tutorial.welcomeDone) return;
    if (this.menus.isStartGoalsOpen() || this.menus.isControlsBoardOpen() || this.phone?.isOpen()) return;
    this.openStartGoals();
  }

  openStartGoals(): void {
    if (!this.playing) return;
    if (this.menus.isStartGoalsOpen()) return;
    this.menus.openStartGoals();
    this.input.setEnabled(false);
    this.input.resetState();
    this.touch.setEnabled(false);
    this.touch.setVisible(false);
    this.hud.setAiming(false);
  }

  private handleStartGoal(goalId: StartGoalId): void {
    this.menus.closeStartGoals();
    this.markWelcomeDone();
    this.releaseGoalsBlocking();
    this.onStartGoalCallback?.(goalId);
  }

  private handleStartGoalsClosed(): void {
    this.markWelcomeDone();
    this.releaseGoalsBlocking();
  }

  private markWelcomeDone(): void {
    const current = this.save.state.tutorial;
    if (!current || current.welcomeDone) return;
    this.save.updateTutorial(markWelcomeDoneState(current));
    this.save.save('auto');
  }

  private releaseGoalsBlocking(): void {
    if (!this.playing) return;
    this.input.setEnabled(true);
    this.input.resetState();
    this.updateTouchVisibility();
  }

  /** Erstes Öffnen der Hilfe (?): dauerhaft vermerken, damit später die Themenauswahl erscheint. */
  private markHelpOpened(): void {
    const current = this.save.state.tutorial;
    if (!current || current.helpSeen) return;
    this.save.updateTutorial(markHelpSeen(current));
    this.save.save('settings');
  }

  /** Einstellung „Hinweise“ an/aus (ab v9.5). */
  private changeHintsEnabled(enabled: boolean): void {
    this.save.updateSettings({ hintsEnabled: enabled });
    this.save.save('settings');
    this.menus.setSettings(this.save.state.settings);
    if (!enabled) this.clearHint();
  }

  /** Einmaligen Situations-Hinweis anstoßen (ab v9.5): höchstens einmal, nie während des Einstiegs. */
  showHint(id: HintId): void {
    if (!this.playing || this.disposed) return;
    const tutorial = this.save.state.tutorial;
    if (!tutorial || !shouldShowHint(tutorial, id, this.save.state.settings.hintsEnabled !== false)) return;
    if (this.currentHint === id || this.hintQueue.includes(id)) return;
    if (this.currentHint || this.hintQueue.length > 0) {
      this.hintQueue.push(id);
      return;
    }
    this.displayHint(id);
  }

  private displayHint(id: HintId): void {
    const tutorial = this.save.state.tutorial;
    if (!tutorial || !shouldShowHint(tutorial, id, this.save.state.settings.hintsEnabled !== false)) return;
    this.save.updateTutorial(markHintSeen(tutorial, id));
    this.save.save('auto');
    this.currentHint = id;
    this.hintRemaining = HINT_DURATION_SEC;
    this.hintGap = 0;
    this.hud.showHint(hintText(id, this.touchVisible));
  }

  private hintClosed(): void {
    if (!this.currentHint) return;
    this.currentHint = null;
    this.hintRemaining = 0;
    this.hintGap = 0.9;
    this.hud.hideTutorial();
  }

  private clearHint(): void {
    this.hintQueue = [];
    this.currentHint = null;
    this.hintRemaining = 0;
    this.hintGap = 0;
    this.hud.hideTutorial();
  }

  private resetHints(): void {
    this.hintQueue = [];
    this.currentHint = null;
    this.hintRemaining = 0;
    this.hintGap = 0;
  }

  private updateHints(dt: number): void {
    if (!this.playing) return;
    const tutorial = this.save.state.tutorial;
    if (!tutorial || !tutorial.completed) return;
    if (this.save.state.settings.hintsEnabled === false) {
      if (this.currentHint) this.clearHint();
      return;
    }
    const blocked = this.phone?.isOpen() === true || this.menus.isOpen() || this.menus.isControlsBoardOpen();
    if (this.currentHint) {
      if (!blocked) {
        this.hintRemaining -= dt;
        if (this.hintRemaining <= 0) this.hintClosed();
      }
      return;
    }
    if (blocked) return;
    if (this.hintGap > 0) {
      this.hintGap -= dt;
      return;
    }
    const next = this.hintQueue.shift();
    if (next) this.displayHint(next);
  }

  private unlockAudio(): void {
    void this.audio.unlock().then((ready) => {
      if (ready) {
        this.applySoundSettings(this.save.state.settings);
        this.bus.emit('onAudioUnlock', { ready: true });
      }
    });
  }

  /** Setzt Master sowie die getrennten Pegel für Effekte, Umgebung, Musik und Radio. */
  private applySoundSettings(settings: SettingsSave): void {
    this.audio.setVolume(settings.volume);
    // „Alles stumm“ schaltet Master sofort auf 0, die Einzelregler bleiben erhalten.
    this.audio.setMuted(settings.muteAll === true);
    this.audio.setMixLevels({
      sfx: settings.sfxVolume,
      ambience: settings.ambienceVolume,
      music: settings.musicEnabled ? settings.musicVolume : 0,
      radio: settings.radioVolume,
      voice: settings.voiceVolume,
    });
  }

  /** Getrennte Lautstärke (Effekte/Umgebung/Musik/Radio) ändern, anwenden und speichern. */
  private changeMixSetting(
    key: 'sfxVolume' | 'ambienceVolume' | 'musicVolume' | 'radioVolume' | 'voiceVolume',
    value: number,
  ): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
    this.save.updateSettings({ [key]: clamped });
    this.save.save('settings');
    this.applySoundSettings(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  /** Hintergrundmusik ein-/ausschalten; der Pegel wird sofort angewendet. */
  private changeMusicEnabled(enabled: boolean): void {
    this.save.updateSettings({ musicEnabled: enabled });
    this.save.save('settings');
    this.applySoundSettings(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  // ------------------------------------------------------------ Einstellungen

  private changePreset(preset: GraphicsPresetName): void {
    this.save.updateSettings({ preset });
    this.save.save('settings');
    // Hinweis zur gewählten Stufe zeigen (z. B. Ultra braucht einen starken PC).
    this.menus.setPresetAutoNote(presetSwitchHint(preset));
    // Renderer informiert über onPresetChange → syncSettingsUi.
    this.applyPresetCallback(preset);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeMotionBlur(enabled: boolean): void {
    this.save.updateSettings({ motionBlur: enabled });
    this.save.save('settings');
    this.onMotionBlurCallback?.(enabled);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    this.save.updateSettings({ volume: clamped });
    this.save.save('settings');
    this.applySoundSettings(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeTouchMode(mode: TouchMode): void {
    this.save.updateSettings({ touchControls: mode });
    this.menus.setSettings(this.save.state.settings);
    this.applyTouchMode(mode);
    this.save.save('settings');
  }

  private changeAimAssist(enabled: boolean): void {
    this.save.updateSettings({ aimAssist: enabled });
    this.save.save('settings');
    this.onAimAssistCallback?.(enabled);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeSteeringSensitivity(value: SteeringSensitivity): void {
    this.save.updateSettings({ steeringSensitivity: value });
    this.save.save('settings');
    this.onSteeringSensitivityCallback?.(value);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeLookSensitivity(value: LookSensitivity): void {
    this.save.updateSettings({ lookSensitivity: value });
    this.save.save('settings');
    this.onLookSensitivityCallback?.(value);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeCarCameraDistance(value: CarCameraDistance): void {
    this.save.updateSettings({ carCameraDistance: value });
    this.save.save('settings');
    this.onCarCameraDistanceCallback?.(value);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeCarCameraMode(value: CarCameraMode): void {
    const exterior = value === 'near' || value === 'medium' || value === 'far';
    this.save.updateSettings({
      carCameraMode: value,
      ...(exterior ? { carCameraDistance: value } : {}),
      carView: value === 'ego' ? 'interior' : 'exterior',
    });
    this.save.save('settings');
    this.onCarCameraModeCallback?.(value);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeCarCameraRecenter(value: CarCameraRecenter): void {
    this.save.updateSettings({ carCameraRecenter: value });
    this.save.save('settings');
    this.onCarCameraRecenterCallback?.(value);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeInvertY(enabled: boolean): void {
    this.save.updateSettings({ invertY: enabled });
    this.save.save('settings');
    this.onInvertYCallback?.(enabled);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeCameraShake(enabled: boolean): void {
    this.save.updateSettings({ cameraShake: enabled });
    this.save.save('settings');
    this.onCameraShakeCallback?.(enabled);
    this.menus.setSettings(this.save.state.settings);
  }

  // ------------------------------------------------------------ Anpassung & Barrierefreiheit (ab v8.5)

  /** Tastaturbelegung aus den Einstellungen auf den InputManager anwenden. */
  private applyKeyBindings(settings: SettingsSave): void {
    const resolved = resolveKeyBindings(settings.keyBindings);
    for (const action of INPUT_ACTIONS) {
      this.input.setBinding(action, resolved[action]);
    }
  }

  /** Maus-/Touch-Empfindlichkeit anwenden (Basis 0,5..2). */
  private applyInputSensitivity(settings: SettingsSave): void {
    this.input.mouseSensitivity = 0.0022 * settings.mouseSensitivity;
    this.touch.setLookSensitivityScale(settings.touchSensitivity);
    this.onMouseSensitivityCallback?.(settings.mouseSensitivity);
  }

  /** Bild-, Anzeige- und Touch-Layout-Einstellungen auf UI, HUD und Renderer anwenden. */
  private applyVisualSettings(settings: SettingsSave): void {
    this.applyHudColorScheme(settings.hudColorScheme);
    const root = this.root;
    root.classList.toggle('wg-colorblind', settings.colorblindMode === true);
    root.dataset.wgColorblind = settings.colorblindMode === true ? 'on' : 'off';
    root.dataset.wgHudContrast = settings.hudTextContrast === true ? 'high' : 'normal';
    root.dataset.wgSubtitles = settings.subtitles === false ? 'off' : 'on';
    root.style.setProperty('--wg-hud-scale', String(clampHudScale(settings.hudScale)));
    root.style.setProperty('--wg-subtitle-scale', String(clampSubtitleScale(settings.subtitleScale)));
    if (typeof document !== 'undefined') {
      const body = document.body;
      if (body) {
        body.dataset.wgSubtitles = settings.subtitles === false ? 'off' : 'on';
        body.dataset.wgColorblind = settings.colorblindMode === true ? 'on' : 'off';
        body.style.setProperty('--wg-subtitle-scale', String(clampSubtitleScale(settings.subtitleScale)));
      }
    }
    this.touch.setLayoutSettings({
      scale: settings.touchButtonScale,
      offset: settings.touchButtonOffset,
      leftHanded: settings.leftHanded === true,
    });
    this.hud.setFpsVisible(settings.showFps === true);
    this.hud.setColorblindMode(settings.colorblindMode === true);
    this.phone?.setColorblindMode(settings.colorblindMode === true);
    this.menus.setColorblindMode?.(settings.colorblindMode === true);
    this.onFieldOfViewCallback?.(settings.fov);
    this.onBrightnessCallback?.(settings.brightness);
    this.onAntialiasCallback?.(settings.antialias !== false);
    this.onFpsLimitCallback?.(settings.fpsLimit);
  }

  private changeFov(value: number): void {
    const fov = clampFov(value, this.save.state.settings.fov);
    this.save.updateSettings({ fov });
    this.save.save('settings');
    this.onFieldOfViewCallback?.(fov);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeBrightness(value: number): void {
    const brightness = clampBrightness(value, this.save.state.settings.brightness);
    this.save.updateSettings({ brightness });
    this.save.save('settings');
    this.onBrightnessCallback?.(brightness);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeAntialias(enabled: boolean): void {
    this.save.updateSettings({ antialias: enabled });
    this.save.save('settings');
    this.onAntialiasCallback?.(enabled);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeFpsLimit(value: FpsLimit): void {
    this.save.updateSettings({ fpsLimit: value });
    this.save.save('settings');
    this.onFpsLimitCallback?.(value);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeShowFps(enabled: boolean): void {
    this.save.updateSettings({ showFps: enabled });
    this.save.save('settings');
    this.hud.setFpsVisible(enabled);
    if (enabled) this.hud.setFps(this.loop.fps);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeMouseSensitivity(value: number): void {
    const next = clampMouseSensitivity(value, this.save.state.settings.mouseSensitivity);
    this.save.updateSettings({ mouseSensitivity: next });
    this.save.save('settings');
    this.applyInputSensitivity(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeTouchSensitivity(value: number): void {
    const next = clampTouchSensitivity(value, this.save.state.settings.touchSensitivity);
    this.save.updateSettings({ touchSensitivity: next });
    this.save.save('settings');
    this.applyInputSensitivity(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeKeyBinding(action: InputAction, code: string): void {
    const current = this.save.state.settings.keyBindings;
    const keyBindings = withKeyBinding(current, action, code);
    this.save.updateSettings({ keyBindings });
    this.save.save('settings');
    this.applyKeyBindings(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  private resetKeyBindings(): void {
    this.save.updateSettings({ keyBindings: {} });
    this.save.save('settings');
    this.applyKeyBindings(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeTouchButtonScale(value: number): void {
    const next = clampTouchButtonScale(value, this.save.state.settings.touchButtonScale);
    this.save.updateSettings({ touchButtonScale: next });
    this.save.save('settings');
    this.applyVisualSettings(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeTouchButtonOffset(value: number): void {
    const next = clampTouchButtonOffset(value, this.save.state.settings.touchButtonOffset);
    this.save.updateSettings({ touchButtonOffset: next });
    this.save.save('settings');
    this.applyVisualSettings(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeLeftHanded(enabled: boolean): void {
    this.save.updateSettings({ leftHanded: enabled });
    this.save.save('settings');
    this.applyVisualSettings(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeMuteAll(enabled: boolean): void {
    this.save.updateSettings({ muteAll: enabled });
    this.save.save('settings');
    this.applySoundSettings(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeSubtitles(enabled: boolean): void {
    this.save.updateSettings({ subtitles: enabled });
    this.save.save('settings');
    this.applyVisualSettings(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeSubtitleScale(value: number): void {
    const next = clampSubtitleScale(value, this.save.state.settings.subtitleScale);
    this.save.updateSettings({ subtitleScale: next });
    this.save.save('settings');
    this.applyVisualSettings(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeHudScale(value: number): void {
    const next = clampHudScale(value, this.save.state.settings.hudScale);
    this.save.updateSettings({ hudScale: next });
    this.save.save('settings');
    this.applyVisualSettings(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeColorblindMode(enabled: boolean): void {
    this.save.updateSettings({ colorblindMode: enabled });
    this.save.save('settings');
    this.applyVisualSettings(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeHudTextContrast(enabled: boolean): void {
    this.save.updateSettings({ hudTextContrast: enabled });
    this.save.save('settings');
    this.applyVisualSettings(this.save.state.settings);
    this.menus.setSettings(this.save.state.settings);
  }

  /** Weihnachtsmodus umschalten (Einstellungen, sofort wirksam, im Save haltbar). */
  private changeFestivalMode(mode: import('../christmas/festivalData').FestivalMode): void {
    this.save.updateSettings({ festivalMode: mode });
    this.onFestivalModeCallback?.(mode);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeChristmasMode(enabled: boolean): void {
    this.save.updateSettings({ christmasMode: enabled });
    this.save.save('settings');
    this.onChristmasModeCallback?.(enabled);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeGangRetaliation(enabled: boolean): void {
    this.save.updateSettings({ gangRetaliation: enabled });
    this.save.save('settings');
    this.onGangRetaliationCallback?.(enabled);
    this.menus.setSettings(this.save.state.settings);
  }

  /** KI-Gespräche (WebLLM/WebGPU) ein-/ausschalten; Laden startet bei „An“ sofort. */
  private changeLlmDialogue(enabled: boolean): void {
    this.save.updateSettings({ llmDialogue: enabled });
    this.save.save('settings');
    this.onLlmDialogueCallback?.(enabled);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeCarView(value: CarView): void {
    const mode: CarCameraMode = value === 'interior' ? 'ego' : 'medium';
    this.save.updateSettings({ carView: value, carCameraMode: mode });
    this.save.save('settings');
    this.onCarViewCallback?.(value);
    this.menus.setSettings(this.save.state.settings);
  }

  /** Ansicht aus dem laufenden Spiel (Taste V / Touch-Knopf) im Save sichern und Menü nachziehen. */
  syncCarViewSetting(value: CarView): void {
    if (!isValidCarView(value)) return;
    this.save.updateSettings({ carView: value });
    this.save.save('settings');
    this.menus.setSettings(this.save.state.settings);
  }

  /** Kamera-Modus aus dem laufenden Spiel (Taste V / Touch-Knopf) im Save sichern. */
  syncCarCameraModeSetting(value: CarCameraMode): void {
    if (value === 'ego') {
      this.syncCarViewSetting('interior');
    } else {
      this.syncCarViewSetting('exterior');
    }
    const exterior = value === 'near' || value === 'medium' || value === 'far';
    this.save.updateSettings({
      carCameraMode: value,
      ...(exterior ? { carCameraDistance: value } : {}),
    });
    this.save.save('settings');
    this.menus.setSettings(this.save.state.settings);
  }

  private changeJoystickMode(mode: JoystickMode): void {
    this.save.updateSettings({ joystickMode: mode });
    this.save.save('settings');
    this.onJoystickModeCallback?.(mode);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeVibration(enabled: boolean): void {
    this.save.updateSettings({ vibration: enabled });
    this.save.save('settings');
    this.haptics.setEnabled(enabled);
    this.menus.setSettings(this.save.state.settings);
  }

  private changeCrouchMode(mode: CrouchMode): void {
    this.save.updateSettings({ crouchMode: mode });
    this.save.save('settings');
    this.onCrouchModeCallback?.(mode);
    this.menus.setSettings(this.save.state.settings);
  }

  private applyTouchMode(mode: TouchMode): void {
    this.touchVisible = mode === 'on' || (mode === 'auto' && this.touchDevice);
    this.hud.setTouchLayout(this.touchVisible);
    this.menus.setTouchActive(this.touchVisible);
    this.root.classList.toggle('wg-touch-mode', this.touchVisible);
    this.updateTouchVisibility();
    this.syncTutorialBanner();
  }

  /** HUD-Farbschema anwenden (Standard dunkel, hoher Kontrast, hell; ab v5.8). */
  private applyHudColorScheme(value: HudColorScheme | undefined): void {
    const scheme: HudColorScheme = value === 'contrast' || value === 'light' ? value : 'standard';
    if (scheme === 'standard') this.root.removeAttribute('data-wg-hud-theme');
    else this.root.setAttribute('data-wg-hud-theme', scheme);
  }

  private changeHudColorScheme(value: HudColorScheme): void {
    this.save.updateSettings({ hudColorScheme: value });
    this.save.save('settings');
    this.applyHudColorScheme(this.save.state.settings.hudColorScheme);
    this.menus.setSettings(this.save.state.settings);
  }

  /** „Alles zurücksetzen“ mit Sicherheitsabfrage: alle Einstellungen auf Standard, Spielstand bleibt. */
  private resetAllSettings(): void {
    const defaults = this.save.resetSettings();
    this.save.save('settings');
    this.menus.setPresetAutoNote(null);
    this.applyPresetCallback(defaults.preset);
    this.applySoundSettings(defaults);
    this.onAimAssistCallback?.(defaults.aimAssist);
    this.onMotionBlurCallback?.(defaults.motionBlur !== false);
    this.onSteeringSensitivityCallback?.(defaults.steeringSensitivity);
    this.onLookSensitivityCallback?.(defaults.lookSensitivity);
    this.onCarCameraDistanceCallback?.(defaults.carCameraDistance);
    this.onCarCameraModeCallback?.(defaults.carCameraMode);
    this.onCarCameraRecenterCallback?.(defaults.carCameraRecenter);
    this.onInvertYCallback?.(defaults.invertY);
    this.onCameraShakeCallback?.(defaults.cameraShake);
    this.applyKeyBindings(defaults);
    this.applyInputSensitivity(defaults);
    this.applyVisualSettings(defaults);
    this.onFpsLimitCallback?.(defaults.fpsLimit);
    this.onChristmasModeCallback?.(defaults.christmasMode !== false);
    this.onWeatherEffectsCallback?.(defaults.weatherEffects !== false);
    this.onCarViewCallback?.(defaults.carView);
    this.onJoystickModeCallback?.(defaults.joystickMode);
    this.onCrouchModeCallback?.(defaults.crouchMode);
    this.onGangRetaliationCallback?.(defaults.gangRetaliation);
    this.haptics.setEnabled(defaults.vibration);
    this.applyHudColorScheme(defaults.hudColorScheme);
    this.applyTouchMode(defaults.touchControls);
    this.menus.setSettings(this.save.state.settings);
    this.syncWeatherMenu();
    this.hud.addToast('Alle Einstellungen zurückgesetzt.', 'success', 2400);
  }

  private updateTouchVisibility(): void {
    this.touch.setVisible(this.touchVisible && this.playing);
    this.touch.setEnabled(this.touchVisible && this.playing);
  }

  /**
   * NPC-Gespräch offen: Eingaben und Touch-Knöpfe ausblenden, damit nichts überlappt.
   * Beim Schließen wird nur im laufenden Spiel wieder freigegeben (nicht in der Pause).
   */
  setDialogueBlocking(blocked: boolean): void {
    if (blocked) {
      this.input.setEnabled(false);
      this.input.resetState();
      this.touch.setEnabled(false);
      this.touch.setVisible(false);
    } else if (this.playing) {
      this.input.setEnabled(true);
      this.input.resetState();
      this.updateTouchVisibility();
    }
  }

  private syncSettingsUi(): void {
    this.menus.setSettings(this.save.state.settings);
    this.syncWeatherMenu();
    this.haptics.setEnabled(this.save.state.settings.vibration);
  }

  private syncWeatherMenu(): void {
    const weather = this.getWeatherCallback?.() ?? { kind: 'clear' as const, auto: true };
    this.menus.setWeather(weather.kind, weather.auto);
  }

  /** Wetter manuell wählen (Pausen-/Startmenü): Hauptmodul setzt es sofort und speichert. */
  private changeWeather(kind: WeatherKind): void {
    this.onWeatherCallback?.(kind);
    this.syncWeatherMenu();
  }

  private changeWeatherAuto(enabled: boolean): void {
    this.onWeatherAutoCallback?.(enabled);
    this.syncWeatherMenu();
  }

  private changeWeatherEffects(enabled: boolean): void {
    this.save.updateSettings({ weatherEffects: enabled });
    this.save.save('settings');
    this.onWeatherEffectsCallback?.(enabled);
    this.menus.setSettings(this.save.state.settings);
    this.syncWeatherMenu();
  }

  /** Für Debug/Auto-Wechsel: Menü-Anzeige des Wetters aktualisieren. */
  refreshWeatherMenu(): void {
    this.syncWeatherMenu();
  }

  // ------------------------------------------------------------ Multiplayer

  /** Verbindet die Multiplayer-Oberfläche mit dem Multiplayer-Manager. */
  setMultiplayer(manager: MultiplayerManager): void {
    this.mpManager = manager;
    if (this.mpPanel) {
      this.mpPanel.dispose();
      this.mpPanel = null;
    }
    this.mpPanel = new MultiplayerPanel(this.root, {
      createRoom: (profile, options) => manager.createRoom(profile, options),
      joinRoom: (code, profile, password) => manager.joinRoom(code, profile, password),
      joinPublicRoom: (roomId, profile) => manager.joinPublicRoom(roomId, profile),
      setProfile: (profile) => manager.setProfile(profile),
      setReady: (ready) => manager.setReady(ready),
      startGame: () => manager.startGame(),
      kick: (peerId) => manager.kick(peerId),
      setAccess: (access) => manager.setAccess(access),
      sendChat: (text) => manager.sendChat(text),
      probePublicRooms: () => manager.probePublicRooms(),
      quickJoin: (profile) => manager.quickJoin(profile),
      switchPublicRoom: (roomId, profile) => manager.joinPublicRoom(roomId, profile),
      toggleMuted: () => manager.toggleMuted(),
      startActivity: (kind, trackId) => {
        manager.startActivity(kind, trackId);
      },
      cancelActivity: () => manager.cancelActivity(),
      joinActivity: (kind) => manager.joinActivity(kind),
      leaveActivity: (kind) => manager.leaveActivity(kind),
      setPlayerProfile: (profile) => manager.setPlayerProfile(profile),
      createCrew: (name) => manager.createCrew(name ?? ''),
      joinCrew: (code) => manager.joinCrew(code),
      leaveCrew: () => manager.leaveCrew(),
      sendEmote: (emote) => manager.sendEmote(emote),
      togglePlayerMute: (peerId) => manager.togglePlayerMute(peerId),
      reportPlayer: (peerId) => manager.reportPlayer(peerId),
      openOverlay: () => this.openMultiplayer(),
      leave: () => manager.leave(),
      close: () => this.handleMultiplayerPanelClosed(),
    });
    this.mpPanel.setView(manager.getView());
  }

  /** Öffnet das Multiplayer-Menü (aus Start-/Pausenmenü oder per Einladungslink). */
  openMultiplayer(autoJoinCode?: string): void {
    if (!this.mpManager || !this.mpPanel) return;
    this.mpReturn = this.menus.isStartOpen() ? 'start' : 'pause';
    this.menus.hideStart();
    this.menus.hidePause();
    this.input.setEnabled(false);
    this.touch.setEnabled(false);
    this.updateTouchVisibility();
    this.mpPanel.open(autoJoinCode);
  }

  /** Zustand des Multiplayer-Managers hat sich geändert. */
  handleMultiplayerView(view: MultiplayerView): void {
    if (!this.mpPanel) return;
    this.mpPanel.setView(view);
    if (view.phase === 'playing' && !this.playing) {
      this.beginMultiplayerPlay();
    }
  }

  /** Multiplayer-Sitzung wurde beendet (Verlassen, Kick, Host weg, Fehler). */
  handleMultiplayerEnded(reason: string, wasPlaying: boolean): void {
    if (wasPlaying) this.mpPanel?.close();
    if (wasPlaying) {
      // Zurück in den Einzelspieler: Spiel pausiert, Pausenmenü offen.
      this.playing = false;
      this.loop.pause();
      this.save.setAutoSave(false);
      this.input.setEnabled(false);
      this.input.exitPointerLock();
      this.touch.setEnabled(false);
      this.updateTouchVisibility();
      this.hud.setAiming(false);
      this.save.save('pause');
      this.syncPauseInfo();
      this.menus.showPause();
      this.menus.setSettings(this.save.state.settings);
      const text = reason === 'Raum verlassen.' ? 'Multiplayer beendet – weiter im Einzelspieler.' : `Multiplayer beendet: ${reason}`;
      this.hud.addToast(text, 'info', 3200);
      this.hud.setVisible(true);
    } else if (reason === 'Raum verlassen.') {
      // Eigenes Verlassen: Panel zu und zurück ins vorherige Menü, keine Fehlermeldung.
      this.mpPanel?.close();
      if (this.mpReturn === 'start' && !this.playing) {
        this.menus.showStart(this.save.hasSave());
      } else if (!this.playing) {
        this.menus.showPause();
      }
    } else if (this.mpPanel?.isOpen()) {
      // Z. B. Raum voll, Raum schon gestartet, Host weg: Meldung im Panel stehen lassen.
      this.mpPanel.showError(reason);
    } else if (this.mpReturn === 'start' && !this.playing) {
      this.menus.showStart(this.save.hasSave());
    } else if (!this.playing) {
      this.menus.showPause();
    }
  }

  private beginMultiplayerPlay(): void {
    this.playing = true;
    this.save.setAutoSave(true);
    this.menus.hideStart();
    this.menus.hidePause();
    this.mpPanel?.close();
    this.hud.setVisible(true);
    this.input.setEnabled(true);
    this.input.resetState();
    this.loop.resume();
    this.loop.resetClock();
    this.updateTouchVisibility();
  }

  private handleMultiplayerPanelClosed(): void {
    if (this.mpManager?.isPlaying()) {
      this.mpPanel?.close();
      if (!this.playing) {
        this.beginMultiplayerPlay();
      } else {
        // Overlay aus dem laufenden Spiel geöffnet: Eingaben wieder freigeben.
        this.input.setEnabled(true);
        this.input.resetState();
        this.touch.setEnabled(true);
        this.updateTouchVisibility();
      }
      return;
    }
    this.mpPanel?.close();
    if (this.mpReturn === 'start' && !this.playing) {
      this.menus.showStart(this.save.hasSave());
    } else if (!this.playing) {
      this.menus.showPause();
    }
  }

  // ------------------------------------------------------------ Frame-Update

  /** Jeden Frame aufrufen (nach dem Spiel-Update). */
  update(dt: number, nowMs: number): void {
    if (this.disposed) return;
    this.hud.update(dt, nowMs);
    if (this.save.state.settings.showFps === true) this.hud.setFps(this.loop.fps);
    if (this.playing) {
      this.hud.setAiming(this.input.isDown('aim'));
      this.phone?.tick();
      this.updateHints(dt);
    } else if (this.menus.isPauseOpen()) {
      this.menus.updatePauseMap(nowMs);
    }
  }

  /** Touch-Knöpfe an den Spielkontext anpassen (zu Fuß, Auto, Wasser, Luft, Gefängnis). */
  setTouchContext(context: import('./TouchControls').TouchContext): void {
    this.touch.setContext(context);
  }

  /** Fahrzeugdaten im HUD-Takt (z. B. 10×/s) setzen. */
  setTelemetry(inVehicle: boolean, speedKmh: number, gear: number, nitro: number): void {
    this.hud.setTelemetry(inVehicle, speedKmh, gear, nitro);
  }

  /** Zusatzanzeigen für neue Fahrzeugarten (Fahrrad-Tritt, Sonderfunktion). */
  setVehicleExtra(extra: { pedalStamina: number | null; actionLabel: string; actionActive: boolean } | null): void {
    this.hud.setVehicleExtra(extra);
  }

  /** U-Bahn-Hinweis beim Mitfahren. */
  setTrainInfo(text: string | null): void {
    this.hud.setTrainInfo(text);
  }

  setPlayerPose(x: number, z: number, heading: number): void {
    this.hud.setPlayerPose(x, z, heading);
    this.phone?.setPlayerPose(x, z, heading);
  }

  setMissionTarget(x: number, z: number, active = true): void {
    this.hud.setMissionTarget(x, z, active);
    this.phone?.setMapTarget(x, z, active);
  }

  clearMissionTarget(): void {
    this.hud.clearMissionTarget();
    this.phone?.setMapTarget(0, 0, false);
  }

  setMinimapData(data: MinimapData | null): void {
    this.hud.setMinimapData(data);
    this.phone?.setMinimapData(data);
    this.menus.setMapData(data);
  }

  /** Sichtkegel der Polizei auf der Minimap. */
  setPoliceSight(cones: readonly { x: number; z: number; heading: number; halfAngle: number; range: number; kind?: string }[]): void {
    this.hud.setPoliceSight(cones);
  }

  setMinimapProvider(provider: MinimapDataProvider | null): void {
    this.hud.setMinimapProvider(provider);
  }

  /** Navi-HUD (Entfernung, Fahrtzeit, nächste Abbiegung). */
  setNavigation(state: NaviHudState | null): void {
    this.hud.setNavigation(state);
  }

  /** Route für Minimap und große Karte. */
  /** Nebenjobs/Rennen/Heist: Startorte und aktives Ziel auf Minimap + großer Karte. */
  setJobMarkers(markers: readonly import('./mapFilters').JobMapMarker[]): void {
    this.hud.setJobMarkers(markers);
  }

  setJobTarget(x: number, z: number, active: boolean, color?: string): void {
    this.hud.setJobTarget(x, z, active, color);
  }

  /** Stadtleben: Stunt-Rampen/Event-Orte und aktives Event-Ziel auf Minimap + großer Karte. */
  setCityLifeMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.hud.setCityLifeMarkers(markers);
  }

  /** Freizeit-Orte (v7.9): Marker auf Minimap und großer Karte. */
  setLeisureMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.hud.setLeisureMarkers(markers);
  }

  /** Turniere (v9.6): Marker auf Minimap und großer Karte. */
  setTournamentMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.hud.setTournamentMarkers(markers);
  }

  setCityLifeTarget(x: number, z: number, active: boolean, color?: string): void {
    this.hud.setCityLifeTarget(x, z, active, color);
  }

  /** Weihnachten (ab v3.6): Markt/Aufgaben-Marker und aktives Missionsziel. */
  setChristmasMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.hud.setChristmasMarkers(markers);
  }

  setChristmasTarget(x: number, z: number, active: boolean, color?: string): void {
    this.hud.setChristmasTarget(x, z, active, color);
  }

  /** Banden & Reviere (ab v4.5): farbige Zonen, Treffpunkte und aktives Ziel auf Minimap + großer Karte. */
  setGangTerritories(zones: readonly { x: number; z: number; radius: number; color: string }[]): void {
    this.hud.setGangTerritories(zones);
  }

  setGangMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.hud.setGangMarkers(markers);
  }

  setMultiplayerMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.hud.setMultiplayerMarkers(markers);
  }

  setGangTarget(x: number, z: number, active: boolean, color?: string): void {
    this.hud.setGangTarget(x, z, active, color);
  }

  setNaviRoute(points: readonly { x: number; z: number }[] | null): void {
    this.hud.setNaviRoute(points);
    this.phone?.setNaviRoute(points);
  }

  /** Teleport-Knopf nur im Story-Modus anzeigen. */
  setTeleportAvailable(visible: boolean): void {
    this.hud.setTeleportAvailable(visible);
  }

  playTeleportFade(): void {
    this.hud.playTeleportFade();
  }

  get isPaused(): boolean {
    return this.menus.isPauseOpen();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('pointerdown', this.handleTouchPointer, { capture: true });
    window.removeEventListener('touchstart', this.handleTouchStart, { capture: true });
    document.removeEventListener('visibilitychange', this.handleVisibility);
    window.removeEventListener('pagehide', this.handlePageHide);
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.save.setAutoSave(false);
    this.touch.dispose();
    this.phone?.dispose();
    this.phone = null;
    this.menus.dispose();
    this.hud.dispose();
    this.mpPanel?.dispose();
    this.mpPanel = null;
  }
}
