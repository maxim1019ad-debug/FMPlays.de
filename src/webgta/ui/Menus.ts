import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import { FESTIVAL_MODES, FESTIVAL_MODE_LABELS, type FestivalMode } from '../christmas/festivalData';
import { WEATHER_KINDS, WEATHER_LABELS, type WeatherKind } from '../gfx/weather';
import type { SafehouseOverviewItem } from '../gameplay/safehouseData';
import type {
  CarCameraDistance,
  CarCameraMode,
  CarCameraRecenter,
  CarView,
  CrouchMode,
  HudColorScheme,
  JoystickMode,
  LookSensitivity,
  SteeringSensitivity,
  TouchMode,
} from '../save/SaveManager';
import { GAME_SUBTITLE, GAME_TAGLINE, GAME_TITLE, WEBGTA_VERSION } from './content';
import {
  HELP_TOPICS,
  HELP_TOPIC_IDS,
  START_GOAL_CARDS,
  helpTopicById,
  isStartGoalId,
  type HelpTopicId,
  type StartGoalId,
} from '../tutorial/onboardingData';
import { PauseMap } from './PauseMap';
import type { PauseMapModel, PauseMissionItem, PauseTaxiDestination } from './pauseModel';
import type { MinimapData } from './minimapData';
import { SLOT_NAME_MAX, type SaveSlotInfo, type SlotId } from '../save/saveSlots';
import type { InputAction } from '../core/InputManager';
import {
  DEFAULT_BRIGHTNESS,
  DEFAULT_FOV,
  DEFAULT_FPS_LIMIT,
  DEFAULT_HUD_SCALE,
  DEFAULT_MOUSE_SENSITIVITY,
  DEFAULT_SUBTITLE_SCALE,
  DEFAULT_TOUCH_BUTTON_OFFSET,
  DEFAULT_TOUCH_BUTTON_SCALE,
  DEFAULT_TOUCH_SENSITIVITY,
  KEY_ACTION_LABELS,
  KEY_BINDABLE_ACTIONS,
  formatKeyBinding,
  resolveKeyBindings,
  type FpsLimit,
  type KeyBindingMap,
} from '../save/gameSettings';

/** Rückmeldung des Imports aus der Sicht der Oberfläche (ab v7.1). */
export interface SaveImportUiResult {
  ok: boolean;
  message: string;
  /** true: Slot ist belegt, Oberfläche fragt vor dem Überschreiben nach. */
  needsConfirm?: boolean;
  slotId?: SlotId;
}

export interface MenuSettings {
  preset: GraphicsPresetName;
  volume: number;
  /** Getrennte Sound-Lautstärken (additiv ab v2.5). */
  sfxVolume?: number;
  ambienceVolume?: number;
  musicVolume?: number;
  radioVolume?: number;
  musicEnabled?: boolean;
  touchControls: TouchMode;
  aimAssist: boolean;
  /** Leichte Bewegungsunschärfe bei hoher Geschwindigkeit (additiv ab v5.1, Standard an). */
  motionBlur?: boolean;
  steeringSensitivity: SteeringSensitivity;
  lookSensitivity: LookSensitivity;
  carCameraDistance: CarCameraDistance;
  carCameraMode?: CarCameraMode;
  carCameraRecenter?: CarCameraRecenter;
  carView: CarView;
  joystickMode: JoystickMode;
  vibration: boolean;
  crouchMode: CrouchMode;
  invertY?: boolean;
  cameraShake?: boolean;
  /** Weihnachtsmodus an/aus (additiv ab v3.6, Standard an). */
  christmasMode?: boolean;
  /** Festtage testen: Auto/Weihnachten/Silvester (additiv ab v6.5). */
  festivalMode?: FestivalMode;
  /** Aktuelles Wetter (nur Anzeige in den Menüs, additiv ab v4.6). */
  weatherKind?: WeatherKind;
  weatherAuto?: boolean;
  /** Lautstärke echter Stimmen 0..1 (additiv ab v4.9). */
  voiceVolume?: number;
  /** Freie KI-Gespräche über WebLLM/WebGPU (additiv ab v4.9). */
  llmDialogue?: boolean;
  /** Farbschema für das HUD (additiv ab v5.8). */
  hudColorScheme?: HudColorScheme;
  /** Wettereffekte an/aus (additiv ab v7.8). */
  weatherEffects?: boolean;
  /** Anpassung & Barrierefreiheit (additiv ab v8.5). */
  fov?: number;
  brightness?: number;
  antialias?: boolean;
  fpsLimit?: FpsLimit;
  showFps?: boolean;
  mouseSensitivity?: number;
  touchSensitivity?: number;
  keyBindings?: KeyBindingMap;
  touchButtonScale?: number;
  touchButtonOffset?: number;
  leftHanded?: boolean;
  muteAll?: boolean;
  subtitles?: boolean;
  subtitleScale?: number;
  hudScale?: number;
  colorblindMode?: boolean;
  hudTextContrast?: boolean;
  /** Einmalige Situations-Hinweise an/aus (additiv ab v9.5). */
  hintsEnabled?: boolean;
}

export interface MenusCallbacks {
  onStartNew(): void;
  onContinue(): void;
  onResume(): void;
  onRestart(): void;
  onPreset(preset: GraphicsPresetName): void;
  onVolume(volume: number): void;
  onSfxVolume?(volume: number): void;
  onAmbienceVolume?(volume: number): void;
  onMusicVolume?(volume: number): void;
  onRadioVolume?(volume: number): void;
  /** Lautstärke der echten Stimmen (Story & wichtige NPCs, ab v4.9). */
  onVoiceVolume?(volume: number): void;
  /** KI-Gespräche (WebLLM/WebGPU) an/aus (ab v4.9). */
  onLlmDialogue?(enabled: boolean): void;
  onMusicEnabled?(enabled: boolean): void;
  onTouchMode(mode: TouchMode): void;
  onAimAssist(enabled: boolean): void;
  /** Bewegungsunschärfe an/aus (additiv ab v5.1). */
  onMotionBlur?(enabled: boolean): void;
  onSteeringSensitivity(value: SteeringSensitivity): void;
  onLookSensitivity(value: LookSensitivity): void;
  onCarCameraDistance(value: CarCameraDistance): void;
  onCarCameraMode(value: CarCameraMode): void;
  onCarCameraRecenter(value: CarCameraRecenter): void;
  onInvertY(enabled: boolean): void;
  onCameraShake(enabled: boolean): void;
  /** Weihnachtsmodus an/aus (additiv ab v3.6). */
  onChristmasMode?(enabled: boolean): void;
  /** Festtage testen: Auto/Weihnachten/Silvester (additiv ab v6.5). */
  onFestivalMode?(mode: FestivalMode): void;
  /** Wetter manuell wählen (Klar/Bewölkt/Regen/Gewitter/Nebel/Schnee). */
  onWeather?(kind: WeatherKind): void;
  /** Wetter-Automatik an/aus. */
  onWeatherAuto?(enabled: boolean): void;
  /** Wettereffekte (Regen, Schnee, Gewitter, Nebel) an/aus. */
  onWeatherEffects?(enabled: boolean): void;
  /** Anpassung & Barrierefreiheit (additiv ab v8.5). */
  onFov?(value: number): void;
  onBrightness?(value: number): void;
  onAntialias?(enabled: boolean): void;
  onFpsLimit?(value: FpsLimit): void;
  onShowFps?(enabled: boolean): void;
  onMouseSensitivity?(value: number): void;
  onTouchSensitivity?(value: number): void;
  onKeyBinding?(action: InputAction, code: string): void;
  onResetKeyBindings?(): void;
  onTouchButtonScale?(value: number): void;
  onTouchButtonOffset?(value: number): void;
  onLeftHanded?(enabled: boolean): void;
  onMuteAll?(enabled: boolean): void;
  onSubtitles?(enabled: boolean): void;
  onSubtitleScale?(value: number): void;
  onHudScale?(value: number): void;
  onColorblindMode?(enabled: boolean): void;
  onHudTextContrast?(enabled: boolean): void;
  onCarView(value: CarView): void;
  onJoystickMode(mode: JoystickMode): void;
  onVibration(enabled: boolean): void;
  onCrouchMode(mode: CrouchMode): void;
  /** Multiplayer-Menü öffnen (Start- und Pausenmenü). */
  onMultiplayer?(): void;
  /** Menü „Story fortsetzen“ (Start- und Pausenmenü). */
  onStoryContinue?(): void;
  /** Enden-Galerie öffnen (Start- und Pausenmenü). */
  onEndingsGallery?(): void;
  /** Optionaler Klick-Sound für Menü-Buttons. */
  onUiSound?(): void;
  /** Pause-Menü v3.2: Spielstand speichern. */
  onSaveNow?(): void;
  /** Pause-Menü v3.2: letzten Spielstand laden. */
  onLoadLast?(): void;
  /** Pause-Menü v3.2: Modell für Karte, Taxi-Ziele und Wegpunkt. */
  getPauseMapModel?(): PauseMapModel;
  onSetWaypoint?(x: number, z: number, label: string): void;
  onClearWaypoint?(): void;
  onTaxiTravel?(destination: PauseTaxiDestination): void;
  /** Pause-Menü v3.2: Missionsliste für den Tab „Missionen“. */
  getPauseMissions?(): PauseMissionItem[];
  /** Farbschema für das HUD (additiv ab v5.8). */
  onHudColorScheme?(value: HudColorScheme): void;
  /** Alle Einstellungen zurücksetzen (mit Sicherheitsabfrage, ab v5.8). */
  onResetAll?(): void;
  /** Tutorial neu starten (Pausenmenü/Einstellungen, ab v5.8). */
  onRestartTutorial?(): void;
  /** Einmalige Situations-Hinweise an/aus (ab v9.5). */
  onHintsEnabled?(enabled: boolean): void;
  /** Hilfe (?) wurde geöffnet: erstes Mal Grundsteuerung, danach Themenauswahl (ab v9.5). */
  isFirstHelpOpen?(): boolean;
  onHelpOpened?(): void;
  /** Offener Startbildschirm mit drei Startzielen (ab v9.5). */
  onShowStartGoals?(): void;
  onStartGoal?(goalId: StartGoalId): void;
  onStartGoalsClosed?(): void;
  /** Statistik & Erfolge rendern (Pausenmenü-Tab und Startmenü-Overlay, ab v6.0). */
  renderCareer?(container: HTMLElement): void;
  /** Spielstand-Slots (ab v7.1): aktuelle Übersicht der drei Slots. */
  getSaveSlots?(): SaveSlotInfo[];
  onSlotNew?(id: SlotId): void;
  onSlotLoad?(id: SlotId): void;
  onSlotSave?(id: SlotId): void;
  onSlotDelete?(id: SlotId): void;
  onSlotRename?(id: SlotId, name: string): void;
  /** Export des aktiven/aktuellen Stands als Datei oder Code. */
  onExportSave?(kind: 'file' | 'code'): void;
  /** Import: confirmed=false fragt ggf. nach (needsConfirm), confirmed=true überschreibt. */
  onImportSave?(text: string, confirmed: boolean): SaveImportUiResult;
}

/** Gemeinsamer Block „Spielstand sichern & übertragen“ für Start- und Pausenmenü. */
function transferHtml(): string {
  return `
    <details class="wg-save-transfer wg-collapsible" aria-label="Spielstand sichern und übertragen">
      <summary class="wg-save-transfer__title">Spielstand sichern &amp; übertragen</summary>
      <div class="wg-save-transfer__body">
        <p class="wg-save-transfer__hint">Alles bleibt im Browser. Datei oder Code eignet sich als Backup oder für ein anderes Gerät.</p>
        <div class="wg-transfer-row">
          <button type="button" class="wg-menu-btn wg-export-file">Als Datei herunterladen</button>
          <button type="button" class="wg-menu-btn wg-export-code">Als Code kopieren</button>
        </div>
        <div class="wg-transfer-import">
          <label class="wg-menu-btn wg-import-file-btn">Datei wählen<input type="file" class="wg-import-file" accept=".json,application/json,text/plain" hidden /></label>
          <textarea class="wg-import-code" rows="3" maxlength="2000000" placeholder="Spielstand-Code hier einfügen" aria-label="Spielstand-Code"></textarea>
          <button type="button" class="wg-menu-btn wg-import-code-btn">Code importieren</button>
        </div>
        <div class="wg-transfer-confirm" hidden>
          <p></p>
          <div class="wg-menu-row">
            <button type="button" class="wg-menu-btn wg-menu-btn--danger wg-transfer-confirm-yes">Ja, überschreiben</button>
            <button type="button" class="wg-menu-btn wg-transfer-confirm-no">Abbrechen</button>
          </div>
        </div>
        <p class="wg-transfer-msg" role="status"></p>
      </div>
    </details>`;
}

const PRESET_LABELS: ReadonlyArray<[GraphicsPresetName, string]> = [
  ['low', 'Niedrig'],
  ['medium', 'Mittel'],
  ['high', 'Hoch'],
  ['ultra', 'Ultra'],
];

const TOUCH_LABELS: ReadonlyArray<[TouchMode, string]> = [
  ['auto', 'Auto'],
  ['on', 'An'],
  ['off', 'Aus'],
];

const STEER_LABELS: ReadonlyArray<[SteeringSensitivity, string]> = [
  ['low', 'Niedrig'],
  ['normal', 'Normal'],
  ['high', 'Hoch'],
];

const LOOK_LABELS: ReadonlyArray<[LookSensitivity, string]> = [
  ['low', 'Niedrig'],
  ['normal', 'Normal'],
  ['high', 'Hoch'],
];

const CAR_CAMERA_LABELS: ReadonlyArray<[CarCameraMode, string]> = [
  ['near', 'Nah'],
  ['medium', 'Mittel'],
  ['far', 'Weit'],
  ['ego', 'Ego'],
  ['cinematic', 'Kino'],
];

const CAR_RECENTER_LABELS: ReadonlyArray<[CarCameraRecenter, string]> = [
  ['off', 'Aus'],
  ['low', 'Niedrig'],
  ['normal', 'Normal'],
  ['high', 'Stark'],
];

const CAR_VIEW_LABELS: ReadonlyArray<[CarView, string]> = [
  ['exterior', 'Außen'],
  ['interior', 'Innen'],
];

const JOYSTICK_LABELS: ReadonlyArray<[JoystickMode, string]> = [
  ['analog', 'Analog'],
  ['digital', 'Digital'],
];

const CROUCH_LABELS: ReadonlyArray<[CrouchMode, string]> = [
  ['hold', 'Halten'],
  ['toggle', 'Umschalten'],
];

const HUD_COLOR_LABELS: ReadonlyArray<[HudColorScheme, string]> = [
  ['standard', 'Standard'],
  ['contrast', 'Hoher Kontrast'],
  ['light', 'Hell'],
];

const FPS_LIMIT_LABELS: ReadonlyArray<[FpsLimit, string]> = [
  ['30', '30'],
  ['60', '60'],
  ['off', 'Aus'],
];

function fpsLimitButtonsHtml(): string {
  return FPS_LIMIT_LABELS.map(
    ([id, label]) =>
      `<button type="button" class="wg-menu-btn wg-fpslimit-btn" data-wg-fpslimit="${id}">${label}</button>`,
  ).join('');
}

/** Tastaturbelegung: eine Zeile je Aktion mit Aufnahme-Knopf. */
function keyBindingsHtml(): string {
  return KEY_BINDABLE_ACTIONS.map(
    (action) =>
      `<div class="wg-keybind-row"><span class="wg-keybind-label">${KEY_ACTION_LABELS[action]}</span>` +
      `<button type="button" class="wg-menu-btn wg-keybind-btn" data-wg-keybind="${action}" aria-label="Taste für ${KEY_ACTION_LABELS[action]} ändern">—</button></div>`,
  ).join('');
}

function weatherButtonsHtml(): string {
  return WEATHER_KINDS.map(
    (kind: WeatherKind) =>
      `<button type="button" class="wg-menu-btn wg-weather-btn" data-wg-weather="${kind}">${WEATHER_LABELS[kind]}</button>`,
  ).join('');
}

function presetButtonsHtml(): string {
  return PRESET_LABELS.map(
    ([id, label]) =>
      `<button type="button" class="wg-menu-btn wg-preset-btn" data-wg-preset="${id}">${label}</button>`,
  ).join('');
}

function touchButtonsHtml(): string {
  return TOUCH_LABELS.map(
    ([id, label]) =>
      `<button type="button" class="wg-menu-btn wg-touchmode-btn" data-wg-touch="${id}">${label}</button>`,
  ).join('');
}

function steerButtonsHtml(): string {
  return STEER_LABELS.map(
    ([id, label]) =>
      `<button type="button" class="wg-menu-btn wg-steer-btn" data-wg-steer="${id}">${label}</button>`,
  ).join('');
}

function lookButtonsHtml(): string {
  return LOOK_LABELS.map(
    ([id, label]) =>
      `<button type="button" class="wg-menu-btn wg-looksens-btn" data-wg-looksens="${id}">${label}</button>`,
  ).join('');
}

function carCameraButtonsHtml(): string {
  return CAR_CAMERA_LABELS.map(
    ([id, label]) =>
      `<button type="button" class="wg-menu-btn wg-carcam-btn" data-wg-carcam="${id}">${label}</button>`,
  ).join('');
}

function carRecenterButtonsHtml(): string {
  return CAR_RECENTER_LABELS.map(
    ([id, label]) =>
      `<button type="button" class="wg-menu-btn wg-carrecenter-btn" data-wg-carrecenter="${id}">${label}</button>`,
  ).join('');
}

function carViewButtonsHtml(): string {
  return CAR_VIEW_LABELS.map(
    ([id, label]) =>
      `<button type="button" class="wg-menu-btn wg-carview-btn" data-wg-carview="${id}">${label}</button>`,
  ).join('');
}

function joystickButtonsHtml(): string {
  return JOYSTICK_LABELS.map(
    ([id, label]) =>
      `<button type="button" class="wg-menu-btn wg-joystick-btn" data-wg-joystick="${id}">${label}</button>`,
  ).join('');
}

function crouchButtonsHtml(): string {
  return CROUCH_LABELS.map(
    ([id, label]) =>
      `<button type="button" class="wg-menu-btn wg-crouch-btn" data-wg-crouch="${id}">${label}</button>`,
  ).join('');
}

function hudColorButtonsHtml(): string {
  return HUD_COLOR_LABELS.map(
    ([id, label]) =>
      `<button type="button" class="wg-menu-btn wg-hudcolor-btn" data-wg-hudcolor="${id}">${label}</button>`,
  ).join('');
}

function festivalModeButtonsHtml(): string {
  return FESTIVAL_MODES.map(
    (mode) =>
      `<button type="button" class="wg-menu-btn wg-festival-btn" data-wg-festival="${mode}">${FESTIVAL_MODE_LABELS[mode]}</button>`,
  ).join('');
}

function settingsHtml(): string {
  return `
    <div class="wg-menu-settings">
      <h3 class="wg-settings-group">Bild</h3>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Grafik</span>
        <div class="wg-menu-row wg-menu-row--presets" role="group" aria-label="Grafik-Stufe">${presetButtonsHtml()}</div>
        <p class="wg-preset-auto-note" hidden></p>
        <p class="wg-menu-hint">Grafik-Stufe: Niedrig schont schwache Handys, Hoch und Ultra sehen schöner aus.</p>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Sichtfeld <span class="wg-vol-value wg-fov-value">62°</span></label>
        <input type="range" class="wg-menu-slider wg-fov-slider" min="60" max="100" step="1" value="62" aria-label="Sichtfeld" />
        <p class="wg-menu-hint">Sichtfeld: Mehr Grad zeigt mehr von der Umgebung, weniger vergrößert die Mitte.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Bildschirm-Wackeln</span>
        <button type="button" class="wg-menu-btn wg-shake-btn" role="switch" aria-checked="true" data-wg-shake><span class="wg-shake-state">An</span></button>
        <p class="wg-menu-hint">Bildschirm-Wackeln: Schaltet das Kamera-Wackeln bei Unfällen und hohem Tempo ab.</p>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Helligkeit <span class="wg-vol-value wg-brightness-value">100 %</span></label>
        <input type="range" class="wg-menu-slider wg-brightness-slider" min="70" max="140" step="5" value="100" aria-label="Helligkeit" />
        <p class="wg-menu-hint">Helligkeit: Hellt das Spielbild auf, damit man in dunklen Ecken besser sieht.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Kantenglättung</span>
        <button type="button" class="wg-menu-btn wg-antialias-btn" role="switch" aria-checked="true" data-wg-antialias><span class="wg-antialias-state">An</span></button>
        <p class="wg-menu-hint">Kantenglättung: Glättet Kanten auf Hoch und Ultra; Aus spart Rechenzeit auf schwachen Geräten.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Bildrate begrenzen</span>
        <div class="wg-menu-row" role="group" aria-label="Bildrate begrenzen">${fpsLimitButtonsHtml()}</div>
        <p class="wg-menu-hint">Bildrate: Begrenzt auf 30 oder 60 Bilder pro Sekunde; Aus lässt die Bildrate frei laufen.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">FPS anzeigen</span>
        <button type="button" class="wg-menu-btn wg-showfps-btn" role="switch" aria-checked="false" data-wg-showfps><span class="wg-showfps-state">Aus</span></button>
        <p class="wg-menu-hint">FPS anzeigen: Zeigt oben im HUD die aktuelle Bildrate an.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Bewegungsunschärfe <small>(nur bei hoher Geschwindigkeit)</small></span>
        <button type="button" class="wg-menu-btn wg-motionblur-btn" role="switch" aria-checked="true" data-wg-motionblur><span class="wg-motionblur-state">An</span></button>
        <p class="wg-menu-hint">Bewegungsunschärfe: Weicht schnelle Fahrten weich auf; Aus schärft das Bild und spart Rechenzeit.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Wetter <span class="wg-weather-current"></span></span>
        <div class="wg-menu-row wg-menu-row--weather" role="group" aria-label="Wetter">${weatherButtonsHtml()}</div>
        <button type="button" class="wg-menu-btn wg-weatherauto-btn" role="switch" aria-checked="true" data-wg-weatherauto><span class="wg-weatherauto-state">Automatik: An</span></button>
        <button type="button" class="wg-menu-btn wg-weathereffects-btn" role="switch" aria-checked="true" data-wg-weathereffects><span class="wg-weathereffects-state">Wettereffekte: An</span></button>
        <p class="wg-menu-hint">Wetter: Wählt Regen, Schnee oder Sonne; Wettereffekte aus spart Rechenzeit für Partikel.</p>
      </div>

      <h3 class="wg-settings-group">Steuerung</h3>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Touch-Steuerung</span>
        <div class="wg-menu-row" role="group" aria-label="Touch-Steuerung">${touchButtonsHtml()}</div>
        <p class="wg-menu-hint">Touch-Steuerung: Auto blendet die Knöpfe nur auf Handys und Touch-Geräten ein.</p>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Maus-Empfindlichkeit <span class="wg-vol-value wg-mouse-sens-value">100 %</span></label>
        <input type="range" class="wg-menu-slider wg-mouse-sens-slider" min="50" max="200" step="5" value="100" aria-label="Maus-Empfindlichkeit" />
        <p class="wg-menu-hint">Maus-Empfindlichkeit: Legt fest, wie weit sich die Kamera pro Mausbewegung dreht.</p>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Touch-Empfindlichkeit <span class="wg-vol-value wg-touch-sens-value">100 %</span></label>
        <input type="range" class="wg-menu-slider wg-touch-sens-slider" min="50" max="200" step="5" value="100" aria-label="Touch-Empfindlichkeit" />
        <p class="wg-menu-hint">Touch-Empfindlichkeit: Legt fest, wie schnell sich die Kamera beim Wischen dreht.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Steuerungsempfindlichkeit – Lenken</span>
        <div class="wg-menu-row" role="group" aria-label="Steuerungsempfindlichkeit Lenken">${steerButtonsHtml()}</div>
        <p class="wg-menu-hint">Lenken: Niedrig lenkt ruhiger, Hoch lenkt schneller ein.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Steuerungsempfindlichkeit – Kamera</span>
        <div class="wg-menu-row" role="group" aria-label="Steuerungsempfindlichkeit Kamera">${lookButtonsHtml()}</div>
        <p class="wg-menu-hint">Kamera: Grobe Stufe für die Blickgeschwindigkeit, zusätzlich zur Maus- und Touch-Empfindlichkeit.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Kamera invertieren (Y)</span>
        <button type="button" class="wg-menu-btn wg-inverty-btn" role="switch" aria-checked="false" data-wg-inverty><span class="wg-inverty-state">Aus</span></button>
        <p class="wg-menu-hint">Kamera invertieren: Maus oder Wischen nach unten schaut nach oben.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Zielhilfe</span>
        <button type="button" class="wg-menu-btn wg-aimassist-btn" role="switch" aria-checked="true" data-wg-aimassist><span class="wg-aimassist-state">An</span></button>
        <p class="wg-menu-hint">Zielhilfe: Zieht den Schuss leicht zum nächsten Ziel, auf dem Handy deutlicher als am PC.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Kamera im Auto</span>
        <div class="wg-menu-row" role="group" aria-label="Kamera im Auto">${carCameraButtonsHtml()}</div>
        <p class="wg-menu-hint">Kamera im Auto: Wählt die Fahrzeugansicht von nah bis Kino.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Kamera-Rückzentrierung</span>
        <div class="wg-menu-row" role="group" aria-label="Kamera-Rückzentrierung">${carRecenterButtonsHtml()}</div>
        <p class="wg-menu-hint">Rückzentrierung: Legt fest, wie stark sich die Fahrkamera wieder hinter das Auto dreht.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Ansicht im Auto</span>
        <div class="wg-menu-row" role="group" aria-label="Ansicht im Auto">${carViewButtonsHtml()}</div>
        <p class="wg-menu-hint">Ansicht im Auto: Außenansicht oder Innenansicht (Cockpit).</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Joystick</span>
        <div class="wg-menu-row" role="group" aria-label="Joystick-Modus">${joystickButtonsHtml()}</div>
        <p class="wg-menu-hint">Joystick: Analog lenkt stufenlos nach Auslenkung, Digital schaltet nur ganz an und aus.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Ducken</span>
        <div class="wg-menu-row" role="group" aria-label="Ducken">${crouchButtonsHtml()}</div>
        <p class="wg-menu-hint">Ducken: Halten verlangt gedrückte Taste, Umschalten bleibt nach einem Tipp aktiv.</p>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Touch-Knopfgröße <span class="wg-vol-value wg-touch-scale-value">100 %</span></label>
        <input type="range" class="wg-menu-slider wg-touch-scale-slider" min="75" max="150" step="5" value="100" aria-label="Touch-Knopfgröße" />
        <p class="wg-menu-hint">Touch-Knopfgröße: Macht die Knöpfe am Bildschirm größer, damit man sie leichter trifft.</p>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Touch-Knopfabstand <span class="wg-vol-value wg-touch-offset-value">0 px</span></label>
        <input type="range" class="wg-menu-slider wg-touch-offset-slider" min="0" max="120" step="5" value="0" aria-label="Touch-Knopfabstand vom unteren Rand" />
        <p class="wg-menu-hint">Touch-Knopfabstand: Schiebt Joystick und Knöpfe höher vom unteren Bildrand weg.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Linkshänder-Layout</span>
        <button type="button" class="wg-menu-btn wg-lefthanded-btn" role="switch" aria-checked="false" data-wg-lefthanded><span class="wg-lefthanded-state">Aus</span></button>
        <p class="wg-menu-hint">Linkshänder-Layout: Verschiebt den Joystick nach rechts und die Aktionsknöpfe nach links.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Tastaturbelegung</span>
        <div class="wg-keybind-list">${keyBindingsHtml()}</div>
        <button type="button" class="wg-menu-btn wg-keybind-reset">Tastaturbelegung zurücksetzen</button>
        <p class="wg-menu-hint">Tastaturbelegung: Klicke einen Eintrag und drücke dann die neue Taste; Escape bricht ab.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Vibration</span>
        <button type="button" class="wg-menu-btn wg-vibration-btn" role="switch" aria-checked="false" data-wg-vibration><span class="wg-vibration-state">Aus</span></button>
        <p class="wg-menu-hint">Vibration: Handy vibriert bei Unfällen, Verhaftung und Erfolgen.</p>
      </div>

      <h3 class="wg-settings-group">Ton</h3>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Gesamtlautstärke <span class="wg-vol-value">70 %</span></label>
        <input type="range" class="wg-menu-slider wg-vol-slider" min="0" max="100" step="5" value="70" aria-label="Gesamtlautstärke" />
        <p class="wg-menu-hint">Gesamtlautstärke: Stellt alle Geräusche zusammen leiser oder lauter.</p>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Effekte <span class="wg-vol-value" data-wg-mix-value="sfx">85 %</span></label>
        <input type="range" class="wg-menu-slider wg-mix-slider" data-wg-mix="sfx" min="0" max="100" step="5" value="85" aria-label="Lautstärke Effekte" />
        <p class="wg-menu-hint">Effekte: Schritte, Schüsse, Türen und Hupe.</p>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Umgebung <span class="wg-vol-value" data-wg-mix-value="ambience">85 %</span></label>
        <input type="range" class="wg-menu-slider wg-mix-slider" data-wg-mix="ambience" min="0" max="100" step="5" value="85" aria-label="Lautstärke Umgebung" />
        <p class="wg-menu-hint">Umgebung: Stadtgeräusche, Wind, Regen und Stimmengewirr.</p>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Musik <span class="wg-vol-value" data-wg-mix-value="music">45 %</span></label>
        <input type="range" class="wg-menu-slider wg-mix-slider" data-wg-mix="music" min="0" max="100" step="5" value="45" aria-label="Lautstärke Musik" />
        <p class="wg-menu-hint">Musik: Dezente Hintergrundmusik nach Ort und Tageszeit.</p>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Radio <span class="wg-vol-value" data-wg-mix-value="radio">60 %</span></label>
        <input type="range" class="wg-menu-slider wg-mix-slider" data-wg-mix="radio" min="0" max="100" step="5" value="60" aria-label="Lautstärke Radio" />
        <p class="wg-menu-hint">Radio: Lautstärke der Sender im Auto.</p>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Stimmen (Story &amp; NPCs) <span class="wg-vol-value" data-wg-mix-value="voice">80 %</span></label>
        <input type="range" class="wg-menu-slider wg-mix-slider" data-wg-mix="voice" min="0" max="100" step="5" value="80" aria-label="Lautstärke Stimmen" />
        <p class="wg-menu-hint">Stimmen: Sprachaufnahmen aus Story und Funk.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Hintergrundmusik</span>
        <button type="button" class="wg-menu-btn wg-music-btn" role="switch" aria-checked="true" data-wg-music><span class="wg-music-state">An</span></button>
        <p class="wg-menu-hint">Hintergrundmusik: Schaltet die Musik unabhängig vom Regler ganz ab.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Alles stumm</span>
        <button type="button" class="wg-menu-btn wg-muteall-btn" role="switch" aria-checked="false" data-wg-muteall><span class="wg-muteall-state">Aus</span></button>
        <p class="wg-menu-hint">Alles stumm: Schaltet alle Geräusche sofort stumm, ohne die Regler zu verändern.</p>
      </div>

      <h3 class="wg-settings-group">Anzeige</h3>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Untertitel</span>
        <button type="button" class="wg-menu-btn wg-subtitles-btn" role="switch" aria-checked="true" data-wg-subtitles><span class="wg-subtitles-state">An</span></button>
        <p class="wg-menu-hint">Untertitel: Zeigt Radio-Meldungen, Story-Sätze und Anruftexte als Text an.</p>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Untertitel-Größe <span class="wg-vol-value wg-subtitle-scale-value">100 %</span></label>
        <input type="range" class="wg-menu-slider wg-subtitle-scale-slider" min="80" max="160" step="5" value="100" aria-label="Untertitel-Größe" />
        <p class="wg-menu-hint">Untertitel-Größe: Macht die Untertitel größer, wenn man schlecht liest.</p>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">HUD-Skalierung <span class="wg-vol-value wg-hud-scale-value">100 %</span></label>
        <input type="range" class="wg-menu-slider wg-hud-scale-slider" min="75" max="150" step="5" value="100" aria-label="HUD-Skalierung" />
        <p class="wg-menu-hint">HUD-Skalierung: Macht alle Anzeigen im Spiel größer oder kleiner.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Farbschema HUD</span>
        <div class="wg-menu-row wg-menu-row--hudcolor" role="group" aria-label="Farbschema HUD">${hudColorButtonsHtml()}</div>
        <p class="wg-menu-hint">Farbschema HUD: Standard dunkel, hoher Kontrast oder helle Anzeigen.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Kontrast für HUD-Texte</span>
        <button type="button" class="wg-menu-btn wg-hudcontrast-btn" role="switch" aria-checked="false" data-wg-hudcontrast><span class="wg-hudcontrast-state">Aus</span></button>
        <p class="wg-menu-hint">Text-Kontrast: Gibt HUD-Texte eine dunkle Umrandung und kräftigere Schrift.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Farbenblind-Modus</span>
        <button type="button" class="wg-menu-btn wg-colorblind-btn" role="switch" aria-checked="false" data-wg-colorblind><span class="wg-colorblind-state">Aus</span></button>
        <p class="wg-menu-hint">Farbenblind-Modus: Karten-Symbole bekommen eigene Formen und eine besser unterscheidbare Palette.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Weihnachtsmodus</span>
        <button type="button" class="wg-menu-btn wg-christmas-btn" role="switch" aria-checked="true" data-wg-christmas><span class="wg-christmas-state">An</span></button>
        <p class="wg-menu-hint">Weihnachtsmodus: Zeigt Winteratmosphäre, Markt und Schnee zur Weihnachtszeit.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Festtage testen</span>
        <div class="wg-menu-row" role="group" aria-label="Festtage testen">${festivalModeButtonsHtml()}</div>
        <p class="wg-menu-hint">Festtage testen: Auto folgt dem echten Kalender; Weihnachten oder Silvester werden erzwungen.</p>
      </div>
      <div class="wg-menu-field wg-menu-field--llm">
        <span class="wg-menu-label">KI-Gespräche (Beta, WebLLM/WebGPU)</span>
        <button type="button" class="wg-menu-btn wg-llm-btn" role="switch" aria-checked="false" data-wg-llm><span class="wg-llm-state">Aus</span></button>
        <p class="wg-menu-hint">KI-Gespräche: Lädt ein kleines Sprachmodell (ca. 0,7 GB), nur für starke Geräte.</p>
        <p class="wg-llm-warning">Lädt ein kleines Sprachmodell (Llama 3.2 1B) direkt im Browser: <strong>ca. 0,7 GB Download</strong>, braucht viel Grafikspeicher (VRAM). Auf Handys nur High-End geeignet. Ohne Modell bleiben die festen Antworten; nach 10 s ohne Antwort kommt automatisch der feste Satz.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Tutorial</span>
        <button type="button" class="wg-menu-btn wg-pause-tutorial wg-tutorial-restart">Tutorial neu starten</button>
        <p class="wg-menu-hint">Tutorial: Startet die Einführung erneut ab dem ersten Schritt.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Hinweise</span>
        <button type="button" class="wg-menu-btn wg-hints-btn" role="switch" aria-checked="true" data-wg-hints><span class="wg-hints-state">An</span></button>
        <p class="wg-menu-hint">Hinweise: Einmalige Tipps beim ersten Mal in einer Situation (z. B. Waffenladen, Job). Abschalten blendet sie aus.</p>
      </div>
      <div class="wg-menu-field wg-reset-wrap">
        <span class="wg-menu-label">Alles zurücksetzen</span>
        <button type="button" class="wg-menu-btn wg-menu-btn--danger wg-reset-all">Alles zurücksetzen</button>
        <div class="wg-reset-confirm" hidden>
          <p>Wirklich alle Einstellungen zurücksetzen? Spielstand und Fortschritt bleiben erhalten.</p>
          <div class="wg-menu-row">
            <button type="button" class="wg-menu-btn wg-menu-btn--danger wg-reset-yes">Ja, zurücksetzen</button>
            <button type="button" class="wg-menu-btn wg-reset-no">Abbrechen</button>
          </div>
        </div>
        <p class="wg-menu-hint">Alles zurücksetzen: Setzt alle Einstellungen auf Standard, Spielstand und Fortschritt bleiben.</p>
      </div>
    </div>`;
}


/**
 * Start- und Pausenmenü (reines DOM, keine Bibliothek). Maus- und Touch-bedienbar.
 */
export class Menus {
  private readonly root: HTMLDivElement;
  private readonly startEl: HTMLDivElement;
  private readonly pauseEl: HTMLDivElement;
  private readonly startContinueBtn: HTMLButtonElement;
  private readonly startStoryBtn: HTMLButtonElement;
  private readonly confirmEl: HTMLDivElement;
  private readonly pausePanelEl: HTMLDivElement;
  private readonly safehouseListEl: HTMLUListElement;
  private readonly pauseMap: PauseMap;
  private readonly taxiListEl: HTMLUListElement;
  private readonly pauseMissionsEl: HTMLDivElement;
  private readonly saveInfoEl: HTMLParagraphElement;
  private readonly saveMsgEl: HTMLParagraphElement;
  private readonly startMsgEl: HTMLParagraphElement;
  private readonly startSlotsEl: HTMLDivElement;
  private readonly pauseSlotsEl: HTMLDivElement;
  private slots: SaveSlotInfo[] = [];
  private pendingSlotConfirm: { card: HTMLElement; action: string; slotId: SlotId } | null = null;
  private pendingImport: { text: string; slotId: SlotId } | null = null;
  private readonly controlsEl: HTMLDivElement;
  private readonly controlsBodyEl: HTMLDivElement;
  private readonly controlsSubEl: HTMLParagraphElement;
  private readonly startGoalsEl: HTMLDivElement;
  private helpTopic: HelpTopicId | null = null;
  private startGoalsOpen = false;
  private readonly careerOverlayEl: HTMLDivElement;
  private readonly careerOverlayBodyEl: HTMLDivElement;
  private readonly careerPanelEl: HTMLDivElement;
  private readonly callbacks: MenusCallbacks;
  private touchActive = false;
  private controlsOpen = false;
  private careerOverlayOpen = false;
  private pauseMapModel: PauseMapModel | null = null;
  private activeTab = 'karte';
  private weatherKind: WeatherKind = 'clear';
  private weatherAuto = true;
  private pendingKeyAction: InputAction | null = null;
  private currentSettings: MenuSettings | null = null;

  private startOpen = false;
  private pauseOpen = false;
  private disposed = false;
  private lastCompact: boolean | null = null;

  constructor(root: HTMLElement, callbacks: MenusCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'wg-menus';
    root.appendChild(this.root);

    // --- Startbildschirm
    this.startEl = document.createElement('div');
    this.startEl.className = 'wg-menu wg-menu--start';
    this.startEl.hidden = true;
    this.startEl.innerHTML = `
      <div class="wg-menu-panel wg-menu-panel--start" role="dialog" aria-modal="true" aria-label="Startbildschirm">
        <div class="wg-start-head">
          <p class="wg-menu-logo">${GAME_TITLE}</p>
          <p class="wg-menu-sub">${GAME_SUBTITLE} <span class="wg-menu-version">${WEBGTA_VERSION}</span></p>
          <p class="wg-menu-tagline">${GAME_TAGLINE}</p>
          <p class="wg-active-slot-hint wg-start-active-slot"></p>
          <p class="wg-menu-save-note" hidden>Spielstand gefunden – „Weiter“ lädt deinen letzten Stand.</p>
        </div>
        <div class="wg-start-layout">
          <div class="wg-start-col wg-start-col--main">
            <div class="wg-menu-actions wg-start-actions-main">
              <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-start-new">Neues Spiel</button>
              <button type="button" class="wg-menu-btn wg-start-continue" hidden>Weiter</button>
              <button type="button" class="wg-menu-btn wg-start-story" hidden>Story fortsetzen</button>
            </div>
            <p class="wg-start-msg wg-slot-msg" role="status"></p>
          </div>
          <div class="wg-start-col wg-start-col--side">
            <div class="wg-menu-actions wg-start-actions-side">
              <button type="button" class="wg-menu-btn wg-start-career">Erfolge &amp; Statistik</button>
              <button type="button" class="wg-menu-btn wg-start-multiplayer">Multiplayer</button>
              <button type="button" class="wg-menu-btn wg-start-controls">Hilfe &amp; Steuerung</button>
              <button type="button" class="wg-menu-btn wg-start-settings-toggle" aria-expanded="false" aria-controls="wg-start-settings">Einstellungen</button>
              <button type="button" class="wg-menu-btn wg-start-gallery">Enden-Galerie</button>
            </div>
            <details class="wg-slots wg-collapsible wg-start-slots-wrap" aria-label="Spielstände">
              <summary class="wg-slots__title">Spielstände <small>(3 Slots, automatisch im aktiven Slot gespeichert)</small></summary>
              <div class="wg-start-slots"></div>
            </details>
            ${transferHtml()}
          </div>
        </div>
        <p class="wg-menu-tagline wg-start-foot">Start: zu Fuß neben dem Kestrel 240 · Gelbe Marker = Missionen</p>
        <div id="wg-start-settings" class="wg-start-settings" hidden>
          ${settingsHtml()}
        </div>
      </div>`;
    this.root.appendChild(this.startEl);
    this.startContinueBtn = this.query<HTMLButtonElement>(this.startEl, '.wg-start-continue');
    this.startStoryBtn = this.query<HTMLButtonElement>(this.startEl, '.wg-start-story');

    // --- Pausenmenü (v3.2: Tabs Karte, Missionen, Statistiken, Einstellungen, Speichern/Laden)
    this.pauseEl = document.createElement('div');
    this.pauseEl.className = 'wg-menu wg-menu--pause';
    this.pauseEl.hidden = true;
    this.pauseEl.innerHTML = `
      <div class="wg-menu-panel wg-menu-panel--pause" role="dialog" aria-modal="true" aria-label="Pausenmenü">
        <div class="wg-pause-head">
          <p class="wg-menu-heading">Pause <span class="wg-menu-version">${WEBGTA_VERSION}</span></p>
          <div class="wg-pause-head-actions">
            <button type="button" class="wg-menu-btn wg-pause-controls">Hilfe &amp; Steuerung</button>
            <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-pause-resume">Weiter</button>
          </div>
        </div>
        <div class="wg-pause-tabs" role="tablist" aria-label="Bereiche im Pausenmenü">
          <button type="button" class="wg-menu-btn wg-pause-tab is-active" role="tab" aria-selected="true" data-wg-tab="karte">Karte</button>
          <button type="button" class="wg-menu-btn wg-pause-tab" role="tab" aria-selected="false" data-wg-tab="missionen">Missionen</button>
          <button type="button" class="wg-menu-btn wg-pause-tab" role="tab" aria-selected="false" data-wg-tab="stats">Erfolge &amp; Statistik</button>
          <button type="button" class="wg-menu-btn wg-pause-tab" role="tab" aria-selected="false" data-wg-tab="settings">Einstellungen</button>
          <button type="button" class="wg-menu-btn wg-pause-tab" role="tab" aria-selected="false" data-wg-tab="save">Speichern/Laden</button>
        </div>
        <div class="wg-pause-tabpanel wg-pause-tabpanel--karte" data-wg-panel="karte">
          <div class="wg-pause-map-wrap">
            <div class="wg-pause-map-host"></div>
            <div class="wg-pause-taxi">
              <h3 class="wg-menu-section-title">Taxi-Schnellreise</h3>
              <p class="wg-pause-taxi__hint">Zu entdeckten Orten reisen – kostet etwas Geld und blendet kurz über.</p>
              <ul class="wg-taxi-list"></ul>
              <p class="wg-pause-taxi__msg"></p>
            </div>
          </div>
        </div>
        <div class="wg-pause-tabpanel" data-wg-panel="missionen" hidden>
          <div class="wg-pause-missions">
            <h3 class="wg-menu-section-title">Missionen, Story &amp; Jobs</h3>
            <div class="wg-pause-mission-list"></div>
          </div>
          <div class="wg-menu-safehouses" aria-label="Meine Wohnungen">
            <h3 class="wg-menu-section-title">Meine Wohnungen</h3>
            <ul class="wg-safehouse-list"></ul>
          </div>
        </div>
        <div class="wg-pause-tabpanel" data-wg-panel="stats" hidden>
          <div class="wg-menu-career" aria-label="Statistik und Erfolge" data-wg-career></div>
        </div>
        <div class="wg-pause-tabpanel" data-wg-panel="settings" hidden>
          ${settingsHtml()}
        </div>
        <div class="wg-pause-tabpanel" data-wg-panel="save" hidden>
          <div class="wg-save-panel">
            <h3 class="wg-menu-section-title">Speichern &amp; Laden</h3>
            <p class="wg-active-slot-hint wg-pause-active-slot"></p>
            <p class="wg-save-info"></p>
            <div class="wg-slots" aria-label="Spielstände">
              <h4 class="wg-slots__title">Spielstände</h4>
              <div class="wg-pause-slots"></div>
            </div>
            <button type="button" class="wg-menu-btn wg-save-now">Jetzt im aktiven Slot speichern</button>
            <button type="button" class="wg-menu-btn wg-load-last">Aktiven Slot neu laden</button>
            ${transferHtml()}
            <button type="button" class="wg-menu-btn wg-pause-story">Story fortsetzen</button>
            <button type="button" class="wg-menu-btn wg-pause-gallery">Enden-Galerie</button>
            <button type="button" class="wg-menu-btn wg-pause-multiplayer">Multiplayer</button>
            <button type="button" class="wg-menu-btn wg-menu-btn--danger wg-pause-restart">Neustart</button>
            <div class="wg-confirm" hidden>
              <p>Wirklich neu starten? Dein Fortschritt geht verloren.</p>
              <div class="wg-menu-row">
                <button type="button" class="wg-menu-btn wg-menu-btn--danger wg-confirm-yes">Ja, neu starten</button>
                <button type="button" class="wg-menu-btn wg-confirm-no">Abbrechen</button>
              </div>
            </div>
            <p class="wg-save-msg"></p>
          </div>
        </div>
      </div>`;
    this.root.appendChild(this.pauseEl);

    // --- Steuerungstafel (Overlay, aus Start- und Pausenmenü erreichbar, ab v5.8)
    this.controlsEl = document.createElement('div');
    this.controlsEl.className = 'wg-controls-board';
    this.controlsEl.hidden = true;
    this.controlsEl.setAttribute('role', 'dialog');
    this.controlsEl.setAttribute('aria-modal', 'true');
    this.controlsEl.setAttribute('aria-label', 'Steuerungstafel');
    this.controlsEl.innerHTML = `
      <div class="wg-controls-board__box">
        <div class="wg-controls-board__head">
          <div>
            <h3 class="wg-controls-board__title">Hilfe</h3>
            <p class="wg-controls-board__sub"></p>
          </div>
          <div class="wg-controls-board__head-actions">
            <button type="button" class="wg-menu-btn wg-controls-board__goals">Startziele</button>
            <button type="button" class="wg-menu-btn wg-controls-board__close">Schließen</button>
          </div>
        </div>
        <div class="wg-controls-board__topics" role="tablist" aria-label="Hilfe-Themen"></div>
        <div class="wg-controls-board__body"></div>
      </div>`;
    this.root.appendChild(this.controlsEl);
    this.controlsBodyEl = this.query<HTMLDivElement>(this.controlsEl, '.wg-controls-board__body');
    this.controlsSubEl = this.query<HTMLParagraphElement>(this.controlsEl, '.wg-controls-board__sub');

    // --- Offener Startbildschirm mit drei Startzielen (ab v9.5)
    this.startGoalsEl = document.createElement('div');
    this.startGoalsEl.className = 'wg-start-goals';
    this.startGoalsEl.hidden = true;
    this.startGoalsEl.setAttribute('role', 'dialog');
    this.startGoalsEl.setAttribute('aria-modal', 'true');
    this.startGoalsEl.setAttribute('aria-label', 'Startziele');
    this.startGoalsEl.innerHTML = `
      <div class="wg-start-goals__box">
        <div class="wg-start-goals__head">
          <div>
            <h3 class="wg-start-goals__title">Wo soll es losgehen?</h3>
            <p class="wg-start-goals__sub">Drei Vorschläge für deinen Start. Die Hilfe findest du jederzeit über ? oben links.</p>
          </div>
          <button type="button" class="wg-menu-btn wg-start-goals__close">Später</button>
        </div>
        <div class="wg-start-goals__cards"></div>
      </div>`;
    this.root.appendChild(this.startGoalsEl);

    // --- Statistik & Erfolge als Overlay aus dem Startmenü (ab v6.0)
    this.careerOverlayEl = document.createElement('div');
    this.careerOverlayEl.className = 'wg-career-overlay';
    this.careerOverlayEl.hidden = true;
    this.careerOverlayEl.setAttribute('role', 'dialog');
    this.careerOverlayEl.setAttribute('aria-modal', 'true');
    this.careerOverlayEl.setAttribute('aria-label', 'Erfolge und Statistik');
    this.careerOverlayEl.innerHTML = `
      <div class="wg-career-overlay__box">
        <div class="wg-career-overlay__head">
          <h3 class="wg-career-overlay__title">Erfolge &amp; Statistik</h3>
          <button type="button" class="wg-menu-btn wg-career-overlay__close">Schließen</button>
        </div>
        <div class="wg-career-overlay__body"></div>
      </div>`;
    this.root.appendChild(this.careerOverlayEl);
    this.careerOverlayBodyEl = this.query<HTMLDivElement>(this.careerOverlayEl, '.wg-career-overlay__body');
    this.callbacks = callbacks;
    this.pausePanelEl = this.query<HTMLDivElement>(this.pauseEl, '.wg-menu-panel');
    this.confirmEl = this.query<HTMLDivElement>(this.pauseEl, '.wg-confirm');
    this.careerPanelEl = this.query<HTMLDivElement>(this.pauseEl, '[data-wg-career]');
    this.safehouseListEl = this.query<HTMLUListElement>(this.pauseEl, '.wg-safehouse-list');
    this.taxiListEl = this.query<HTMLUListElement>(this.pauseEl, '.wg-taxi-list');
    this.pauseMissionsEl = this.query<HTMLDivElement>(this.pauseEl, '.wg-pause-mission-list');
    this.saveInfoEl = this.query<HTMLParagraphElement>(this.pauseEl, '.wg-save-info');
    this.saveMsgEl = this.query<HTMLParagraphElement>(this.pauseEl, '.wg-save-msg');
    this.startMsgEl = this.query<HTMLParagraphElement>(this.startEl, '.wg-start-msg');
    this.startSlotsEl = this.query<HTMLDivElement>(this.startEl, '.wg-start-slots');
    this.pauseSlotsEl = this.query<HTMLDivElement>(this.pauseEl, '.wg-pause-slots');
    this.pauseMap = new PauseMap({
      root: this.query<HTMLDivElement>(this.pauseEl, '.wg-pause-map-host'),
      onWaypoint: (x, z, label) => callbacks.onSetWaypoint?.(x, z, label),
      onClearWaypoint: () => callbacks.onClearWaypoint?.(),
    });
    window.addEventListener('resize', this.handleWindowResize);
    window.addEventListener('keydown', this.handleKeyCapture, true);
    if (typeof window.matchMedia === 'function') {
      const query = window.matchMedia('(max-width: 720px), (max-height: 460px)');
      if (typeof query.addEventListener === 'function') query.addEventListener('change', this.handleCompactChange);
      else if (typeof query.addListener === 'function') query.addListener(this.handleCompactChange);
    }
    this.syncCollapsibles(true);

    this.wireEvents(callbacks);
  }

  /** Slot-Karten und Export/Import auf dem Handy eingeklappt halten, auf dem Desktop offen zeigen. */
  private syncCollapsibles(force: boolean): void {
    if (typeof window.matchMedia !== 'function') return;
    const compact = window.matchMedia('(max-width: 720px), (max-height: 460px)').matches;
    if (!force && compact === this.lastCompact) return;
    this.lastCompact = compact;
    for (const el of Array.from(this.root.querySelectorAll<HTMLDetailsElement>('details.wg-collapsible'))) {
      el.open = !compact;
    }
  }

  private readonly handleCompactChange = (): void => {
    this.syncCollapsibles(true);
  };

  /** Handy-/Desktop-Beschriftung der Steuerungstafel umschalten. */
  setTouchActive(active: boolean): void {
    if (this.touchActive === active) return;
    this.touchActive = active;
    if (this.controlsOpen) this.renderControlsBoard();
  }

  isControlsBoardOpen(): boolean {
    return this.controlsOpen;
  }

  openControlsBoard(): void {
    this.closeCareerOverlay();
    // Erstes Öffnen zeigt die Grundsteuerung, danach startet die Hilfe in der Themenauswahl.
    const first = this.callbacks.isFirstHelpOpen?.() === true;
    this.helpTopic = first ? 'steuern' : null;
    this.callbacks.onHelpOpened?.();
    this.controlsOpen = true;
    this.controlsEl.hidden = false;
    this.renderControlsBoard();
  }

  closeControlsBoard(): void {
    if (!this.controlsOpen) return;
    this.controlsOpen = false;
    this.controlsEl.hidden = true;
  }

  isStartGoalsOpen(): boolean {
    return this.startGoalsOpen;
  }

  openStartGoals(): void {
    this.closeControlsBoard();
    this.closeCareerOverlay();
    this.helpTopic = null;
    this.startGoalsOpen = true;
    this.renderStartGoals();
    this.startGoalsEl.hidden = false;
  }

  closeStartGoals(): void {
    if (!this.startGoalsOpen) return;
    this.startGoalsOpen = false;
    this.startGoalsEl.hidden = true;
  }

  private renderStartGoals(): void {
    const host = this.query<HTMLDivElement>(this.startGoalsEl, '.wg-start-goals__cards');
    const fragment = document.createDocumentFragment();
    for (const card of START_GOAL_CARDS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-start-goal';
      btn.dataset.wgGoal = card.id;
      const kicker = document.createElement('span');
      kicker.className = 'wg-start-goal__kicker';
      kicker.textContent = card.kicker;
      const title = document.createElement('strong');
      title.className = 'wg-start-goal__title';
      title.textContent = card.title;
      const text = document.createElement('span');
      text.className = 'wg-start-goal__text';
      text.textContent = card.text;
      const path = document.createElement('span');
      path.className = 'wg-start-goal__path';
      path.textContent = card.path;
      btn.append(kicker, title, text, path);
      fragment.appendChild(btn);
    }
    host.replaceChildren(fragment);
  }

  isCareerOverlayOpen(): boolean {
    return this.careerOverlayOpen;
  }

  openCareerOverlay(): void {
    this.closeControlsBoard();
    this.careerOverlayOpen = true;
    this.careerOverlayEl.hidden = false;
    this.refreshCareerContent();
  }

  closeCareerOverlay(): void {
    if (!this.careerOverlayOpen) return;
    this.careerOverlayOpen = false;
    this.careerOverlayEl.hidden = true;
  }

  private refreshCareerContent(): void {
    const render = this.callbacks.renderCareer;
    if (!render) return;
    this.careerPanelEl.replaceChildren();
    this.careerOverlayBodyEl.replaceChildren();
    render(this.careerPanelEl);
    render(this.careerOverlayBodyEl);
  }

  private renderControlsBoard(): void {
    const touch = this.touchActive;
    const topic = this.helpTopic;
    const topicsEl = this.query<HTMLDivElement>(this.controlsEl, '.wg-controls-board__topics');
    const topicFrag = document.createDocumentFragment();
    for (const def of HELP_TOPICS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `wg-menu-btn wg-help-topic${topic === def.id ? ' is-active' : ''}`;
      btn.dataset.wgHelptopic = def.id;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(topic === def.id));
      btn.textContent = def.title;
      topicFrag.appendChild(btn);
    }
    topicsEl.replaceChildren(topicFrag);
    this.controlsSubEl.textContent = topic
      ? `${touch ? 'Handy' : 'PC'} · kurze Hilfe`
      : 'Wähle ein Thema. Beim ersten Öffnen steht die Grundsteuerung bereit.';
    const fragment = document.createDocumentFragment();
    if (!topic) {
      for (const def of HELP_TOPICS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wg-help-card';
        btn.dataset.wgHelptopic = def.id;
        const title = document.createElement('strong');
        title.textContent = def.title;
        const summary = document.createElement('span');
        summary.textContent = def.summary;
        btn.append(title, summary);
        fragment.appendChild(btn);
      }
      this.controlsBodyEl.replaceChildren(fragment);
      return;
    }
    const def = helpTopicById(topic as HelpTopicId);
    const section = document.createElement('section');
    section.className = 'wg-controls-board__group';
    const heading = document.createElement('h4');
    heading.textContent = def.title;
    const summary = document.createElement('p');
    summary.className = 'wg-help-topic__summary';
    summary.textContent = def.summary;
    section.append(heading, summary);
    const dl = document.createElement('dl');
    for (const [action, keys] of touch ? def.touch : def.desktop) {
      const dt = document.createElement('dt');
      dt.textContent = action;
      const dd = document.createElement('dd');
      dd.textContent = keys;
      dl.append(dt, dd);
    }
    section.appendChild(dl);
    fragment.appendChild(section);
    this.controlsBodyEl.replaceChildren(fragment);
  }

  /** Hinweis zur automatischen Grafik-Empfehlung beim ersten Start (null = ausblenden). */
  setPresetAutoNote(text: string | null): void {
    for (const el of Array.from(this.root.querySelectorAll<HTMLParagraphElement>('.wg-preset-auto-note'))) {
      el.textContent = text ?? '';
      el.hidden = !text;
    }
  }

  showStart(hasSave: boolean): void {
    this.pauseOpen = false;
    this.pauseEl.hidden = true;
    this.startOpen = true;
    this.startEl.hidden = false;
    this.closeControlsBoard();
    this.closeCareerOverlay();
    this.closeStartGoals();
    this.setHasSave(hasSave);
    this.refreshCareerContent();
    this.resetTransferUi();
    this.refreshSlots();
    this.startMsgEl.textContent = '';
    this.syncCollapsibles(true);
  }

  hideStart(): void {
    this.startOpen = false;
    this.startEl.hidden = true;
    this.closeControlsBoard();
    this.closeCareerOverlay();
    this.closeStartGoals();
  }

  showPause(): void {
    this.startOpen = false;
    this.startEl.hidden = true;
    this.closeControlsBoard();
    this.closeCareerOverlay();
    this.closeStartGoals();
    this.refreshCareerContent();
    this.pauseOpen = true;
    this.pauseEl.hidden = false;
    this.confirmEl.hidden = true;
    this.pausePanelEl.classList.remove('has-confirm');
    this.saveMsgEl.textContent = '';
    this.resetTransferUi();
    this.refreshSlots();
    this.syncCollapsibles(true);
    this.activeTab = 'karte';
    this.refreshPauseContent();
    this.switchTab(this.activeTab);
    this.pauseMap.openMap();
    // Nach dem Einblenden erneut messen, damit die Canvas-Größe stimmt.
    if (typeof window !== 'undefined') window.setTimeout(() => this.pauseMap.resize(), 0);
  }

  hidePause(): void {
    this.pauseOpen = false;
    this.closeControlsBoard();
    this.closeCareerOverlay();
    this.closeStartGoals();
    this.pauseEl.hidden = true;
    this.confirmEl.hidden = true;
    this.pausePanelEl.classList.remove('has-confirm');
    this.pauseMap.close();
  }

  /** Öffnet einen Tab (karte/missionen/stats/settings/save). */
  switchTab(tab: string): void {
    const allowed = ['karte', 'missionen', 'stats', 'settings', 'save'];
    const next = allowed.includes(tab) ? tab : 'karte';
    this.activeTab = next;
    for (const btn of Array.from(this.pauseEl.querySelectorAll<HTMLButtonElement>('[data-wg-tab]'))) {
      const active = btn.dataset.wgTab === next;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }
    for (const panel of Array.from(this.pauseEl.querySelectorAll<HTMLDivElement>('[data-wg-panel]'))) {
      panel.hidden = panel.dataset.wgPanel !== next;
    }
    if (next === 'karte') {
      this.pauseMap.openMap();
      if (typeof window !== 'undefined') window.setTimeout(() => this.pauseMap.resize(), 0);
      this.refreshPauseMap();
    } else {
      this.pauseMap.close();
    }
  }

  /** Farbenblind-Modus für die Pause-Karte weiterreichen (additiv ab v8.5). */
  setColorblindMode(enabled: boolean): void {
    this.pauseMap.setColorblindMode(enabled);
    this.root.classList.toggle('wg-colorblind', enabled);
    this.root.dataset.wgColorblind = enabled ? 'on' : 'off';
  }

  /** Karten-Daten (Straßen, Wasser, POIs) für die Pause-Karte setzen. */
  setMapData(data: MinimapData | null): void {
    this.pauseMap.setMapData(data);
  }

  /** Aktualisiert Karte, Taxi-Liste und Missionsliste aus dem laufenden Spiel. */
  private refreshPauseContent(): void {
    this.refreshPauseMap();
    if (this.callbacks.getPauseMissions) {
      this.setPauseMissions(this.callbacks.getPauseMissions());
    }
  }

  private refreshPauseMap(): void {
    const model = this.callbacks.getPauseMapModel?.() ?? this.pauseMapModel;
    if (model) {
      this.pauseMapModel = model;
      this.pauseMap.setModel(model);
      this.renderTaxiList(model.taxi);
    }
  }

  /** Pro Frame aufrufen, solange die Pause offen ist. */
  updatePauseMap(_nowMs: number): void {
    if (!this.pauseOpen || this.activeTab !== 'karte') return;
    this.refreshPauseMap();
    this.pauseMap.drawNow();
  }

  /** Info-Zeile im Tab Speichern/Laden. */
  setPauseSaveInfo(text: string): void {
    this.saveInfoEl.textContent = text;
  }

  /** Kurze Rückmeldung im Tab Speichern/Laden (und im Startmenü). */
  flashSaveMessage(text: string): void {
    this.saveMsgEl.textContent = text;
    this.startMsgEl.textContent = text;
  }

  /** Rückmeldung im Import/Export-Block. */
  setTransferMessage(text: string): void {
    for (const el of Array.from(this.root.querySelectorAll<HTMLParagraphElement>('.wg-transfer-msg'))) {
      el.textContent = text;
    }
  }

  /** Aktive-Slot-Hinweis, Slot-Karten und Startmenü-Notiz neu aufbauen. */
  refreshSlots(): void {
    if (!this.callbacks.getSaveSlots) return;
    this.slots = this.callbacks.getSaveSlots() ?? [];
    const active = this.slots.find((slot) => slot.active);
    const hint = active
      ? active.empty
        ? `Aktiver Slot: Slot ${active.id} – noch leer (Autosave legt ihn an)`
        : `Aktiver Slot: Slot ${active.id} – ${active.name} (Autosave an)`
      : 'Kein aktiver Slot';
    for (const el of Array.from(this.root.querySelectorAll<HTMLElement>('.wg-active-slot-hint'))) {
      el.textContent = hint;
    }
    const filled = this.slots.filter((slot) => !slot.empty).length;
    const note = this.startEl.querySelector<HTMLParagraphElement>('.wg-menu-save-note');
    if (note) {
      note.hidden = filled === 0;
      note.textContent =
        filled === 0
          ? 'Noch kein Spielstand – „Neues Spiel“ legt Slot 1 an.'
          : `${filled} von 3 Slots belegt · ${hint} · „Weiter“ lädt den aktiven Slot.`;
    }
    this.renderSlotCards(this.startSlotsEl, 'start');
    this.renderSlotCards(this.pauseSlotsEl, 'pause');
  }

  private resetTransferUi(): void {
    this.pendingImport = null;
    this.pendingSlotConfirm = null;
    this.setTransferMessage('');
    for (const el of Array.from(this.root.querySelectorAll<HTMLElement>('.wg-transfer-confirm'))) {
      el.hidden = true;
    }
    for (const ta of Array.from(this.root.querySelectorAll<HTMLTextAreaElement>('.wg-import-code'))) {
      ta.value = '';
    }
  }

  private renderSlotCards(container: HTMLElement | null, mode: 'start' | 'pause'): void {
    if (!container) return;
    const fragment = document.createDocumentFragment();
    for (const info of this.slots) {
      fragment.appendChild(this.buildSlotCard(info, mode));
    }
    container.replaceChildren(fragment);
  }

  private buildSlotCard(info: SaveSlotInfo, mode: 'start' | 'pause'): HTMLElement {
    const card = document.createElement('div');
    card.className = `wg-slot-card${info.active ? ' is-active' : ''}${info.empty ? ' is-empty' : ''}`;
    card.dataset.wgSlot = String(info.id);

    const head = document.createElement('div');
    head.className = 'wg-slot-head';
    const title = document.createElement('strong');
    title.className = 'wg-slot-title';
    title.textContent = `Slot ${info.id} · ${info.name}`;
    head.appendChild(title);
    if (info.active) {
      const badge = document.createElement('span');
      badge.className = 'wg-slot-badge wg-slot-badge--active';
      badge.textContent = 'Aktiv';
      head.appendChild(badge);
    }
    if (info.empty) {
      const badge = document.createElement('span');
      badge.className = 'wg-slot-badge';
      badge.textContent = 'Leer';
      head.appendChild(badge);
    }
    card.appendChild(head);

    const meta = document.createElement('div');
    meta.className = 'wg-slot-meta';
    if (info.empty) {
      const empty = document.createElement('span');
      empty.textContent = 'Leer – hier ist Platz für einen neuen Spielstand oder Import.';
      meta.appendChild(empty);
    } else {
      const parts = [
        `Spielzeit: ${info.playTimeLabel}`,
        `Geld: ${info.cashLabel}`,
        info.chapterLabel,
        `Gespeichert: ${info.savedLabel}`,
      ];
      for (const part of parts) {
        const span = document.createElement('span');
        span.textContent = part;
        meta.appendChild(span);
      }
    }
    card.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'wg-slot-actions';
    const addAction = (label: string, action: string, variant: 'primary' | 'danger' | '' = ''): void => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `wg-menu-btn wg-slot-action${variant ? ` wg-menu-btn--${variant}` : ''}`;
      btn.dataset.wgSlotAction = action;
      btn.dataset.wgSlot = String(info.id);
      btn.textContent = label;
      actions.appendChild(btn);
    };
    if (mode === 'start') {
      if (info.empty) {
        addAction('Neues Spiel', 'new', 'primary');
      } else {
        addAction('Laden', 'load', 'primary');
        addAction('Neu beginnen', 'new');
        addAction('Löschen', 'delete', 'danger');
      }
    } else if (info.empty) {
      addAction('Hier speichern', 'save', 'primary');
    } else if (info.active) {
      addAction('Jetzt speichern', 'save', 'primary');
    } else {
      addAction('Laden', 'load', 'primary');
      addAction('Überschreiben', 'save');
      addAction('Löschen', 'delete', 'danger');
    }
    addAction('Name ändern', 'rename-toggle');
    card.appendChild(actions);

    const renameRow = document.createElement('div');
    renameRow.className = 'wg-slot-rename';
    renameRow.hidden = true;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'wg-slot-name-input';
    input.maxLength = SLOT_NAME_MAX;
    input.value = info.name;
    input.placeholder = `Spielstand ${info.id}`;
    input.setAttribute('aria-label', `Name für Slot ${info.id}`);
    input.autocomplete = 'off';
    input.spellcheck = false;
    const saveName = document.createElement('button');
    saveName.type = 'button';
    saveName.className = 'wg-menu-btn wg-menu-btn--primary wg-slot-action';
    saveName.dataset.wgSlotAction = 'rename-save';
    saveName.dataset.wgSlot = String(info.id);
    saveName.textContent = 'Name speichern';
    const cancelName = document.createElement('button');
    cancelName.type = 'button';
    cancelName.className = 'wg-menu-btn wg-slot-action';
    cancelName.dataset.wgSlotAction = 'rename-cancel';
    cancelName.dataset.wgSlot = String(info.id);
    cancelName.textContent = 'Abbrechen';
    renameRow.append(input, saveName, cancelName);
    card.appendChild(renameRow);

    const confirm = document.createElement('div');
    confirm.className = 'wg-slot-confirm';
    confirm.hidden = true;
    const confirmText = document.createElement('p');
    const confirmRow = document.createElement('div');
    confirmRow.className = 'wg-menu-row';
    const yes = document.createElement('button');
    yes.type = 'button';
    yes.className = 'wg-menu-btn wg-menu-btn--danger wg-slot-confirm-yes';
    yes.dataset.wgSlot = String(info.id);
    yes.textContent = 'Ja, fortfahren';
    const no = document.createElement('button');
    no.type = 'button';
    no.className = 'wg-menu-btn wg-slot-confirm-no';
    no.dataset.wgSlot = String(info.id);
    no.textContent = 'Abbrechen';
    confirmRow.append(yes, no);
    confirm.append(confirmText, confirmRow);
    card.appendChild(confirm);
    return card;
  }

  /** Klick auf Slot-Knöpfe, Bestätigungen und Import/Export (Delegation). */
  private handleSlotClick(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const actionBtn = target.closest<HTMLButtonElement>('.wg-slot-action');
    if (actionBtn) {
      event.preventDefault();
      const card = actionBtn.closest<HTMLElement>('.wg-slot-card');
      if (!card) return;
      this.handleSlotAction(actionBtn.dataset.wgSlotAction ?? '', card);
      return;
    }
    const slotYes = target.closest<HTMLButtonElement>('.wg-slot-confirm-yes');
    if (slotYes) {
      const card = slotYes.closest<HTMLElement>('.wg-slot-card');
      const pending = this.pendingSlotConfirm;
      this.pendingSlotConfirm = null;
      if (card) {
        const confirm = card.querySelector<HTMLElement>('.wg-slot-confirm');
        if (confirm) confirm.hidden = true;
      }
      if (pending) this.executeSlotAction(pending.action, pending.slotId);
      return;
    }
    const slotNo = target.closest<HTMLButtonElement>('.wg-slot-confirm-no');
    if (slotNo) {
      const card = slotNo.closest<HTMLElement>('.wg-slot-card');
      if (card) {
        const confirm = card.querySelector<HTMLElement>('.wg-slot-confirm');
        if (confirm) confirm.hidden = true;
      }
      this.pendingSlotConfirm = null;
      return;
    }
    const exportFile = target.closest<HTMLButtonElement>('.wg-export-file');
    if (exportFile) {
      event.preventDefault();
      this.callbacks.onExportSave?.('file');
      return;
    }
    const exportCode = target.closest<HTMLButtonElement>('.wg-export-code');
    if (exportCode) {
      event.preventDefault();
      this.callbacks.onExportSave?.('code');
      return;
    }
    const importBtn = target.closest<HTMLButtonElement>('.wg-import-code-btn');
    if (importBtn) {
      event.preventDefault();
      const block = importBtn.closest<HTMLElement>('.wg-save-transfer');
      const textarea = block?.querySelector<HTMLTextAreaElement>('.wg-import-code');
      this.handleImportText(textarea?.value ?? '');
      return;
    }
    const importYes = target.closest<HTMLButtonElement>('.wg-transfer-confirm-yes');
    if (importYes) {
      event.preventDefault();
      const pending = this.pendingImport;
      this.pendingImport = null;
      this.hideImportConfirm();
      if (!pending) return;
      const result = this.callbacks.onImportSave?.(pending.text, true);
      if (!result) return;
      this.setTransferMessage(result.message);
      if (result.ok) this.clearImportInputs();
      return;
    }
    const importNo = target.closest<HTMLButtonElement>('.wg-transfer-confirm-no');
    if (importNo) {
      event.preventDefault();
      this.pendingImport = null;
      this.hideImportConfirm();
      this.setTransferMessage('Import abgebrochen.');
      return;
    }
  }

  private handleSlotAction(action: string, card: HTMLElement): void {
    const slotId = Number(card.dataset.wgSlot) as SlotId;
    const info = this.slots.find((slot) => slot.id === slotId);
    if (action === 'rename-toggle') {
      const row = card.querySelector<HTMLElement>('.wg-slot-rename');
      if (!row) return;
      row.hidden = !row.hidden;
      if (!row.hidden) row.querySelector<HTMLInputElement>('.wg-slot-name-input')?.focus();
      return;
    }
    if (action === 'rename-cancel') {
      const row = card.querySelector<HTMLElement>('.wg-slot-rename');
      if (row) row.hidden = true;
      return;
    }
    if (action === 'rename-save') {
      const input = card.querySelector<HTMLInputElement>('.wg-slot-name-input');
      this.callbacks.onSlotRename?.(slotId, input?.value ?? '');
      return;
    }
    if (action === 'load') {
      this.callbacks.onSlotLoad?.(slotId);
      return;
    }
    if (action === 'new' && info && !info.empty) {
      this.askSlotConfirm(card, 'new', `Slot ${slotId} „${info.name}“ ist belegt. Neu beginnen überschreibt diesen Stand. Fortfahren?`, 'Ja, neu beginnen');
      return;
    }
    if (action === 'save' && info && !info.empty && !info.active) {
      this.askSlotConfirm(card, 'save', `Slot ${slotId} „${info.name}“ überschreiben? Der bisherige Stand geht verloren.`, 'Ja, überschreiben');
      return;
    }
    if (action === 'delete' && info && !info.empty) {
      this.askSlotConfirm(card, 'delete', `Slot ${slotId} „${info.name}“ wirklich löschen?`, 'Ja, löschen');
      return;
    }
    this.executeSlotAction(action, slotId);
  }

  private askSlotConfirm(card: HTMLElement, action: string, text: string, yesLabel: string): void {
    const slotId = Number(card.dataset.wgSlot) as SlotId;
    for (const other of Array.from(this.root.querySelectorAll<HTMLElement>('.wg-slot-confirm'))) {
      other.hidden = true;
    }
    const confirm = card.querySelector<HTMLElement>('.wg-slot-confirm');
    if (!confirm) return;
    const p = confirm.querySelector<HTMLParagraphElement>('p');
    if (p) p.textContent = text;
    const yes = confirm.querySelector<HTMLButtonElement>('.wg-slot-confirm-yes');
    if (yes) yes.textContent = yesLabel;
    confirm.hidden = false;
    this.pendingSlotConfirm = { card, action, slotId };
  }

  private executeSlotAction(action: string, slotId: SlotId): void {
    if (action === 'new') this.callbacks.onSlotNew?.(slotId);
    else if (action === 'save') this.callbacks.onSlotSave?.(slotId);
    else if (action === 'delete') this.callbacks.onSlotDelete?.(slotId);
    else if (action === 'load') this.callbacks.onSlotLoad?.(slotId);
  }

  private handleImportText(text: string): void {
    const trimmed = text.trim();
    if (!trimmed) {
      this.setTransferMessage('Bitte eine Spielstand-Datei wählen oder einen Code einfügen.');
      return;
    }
    const result = this.callbacks.onImportSave?.(trimmed, false);
    if (!result) return;
    if (result.needsConfirm && result.slotId) {
      this.pendingImport = { text: trimmed, slotId: result.slotId };
      this.hideImportConfirm();
      for (const confirm of Array.from(this.root.querySelectorAll<HTMLElement>('.wg-transfer-confirm'))) {
        confirm.hidden = false;
        const p = confirm.querySelector<HTMLParagraphElement>('p');
        if (p) p.textContent = result.message;
        const yes = confirm.querySelector<HTMLButtonElement>('.wg-transfer-confirm-yes');
        if (yes) yes.textContent = 'Ja, überschreiben';
      }
      this.setTransferMessage('');
      return;
    }
    this.setTransferMessage(result.message);
    if (result.ok) this.clearImportInputs();
  }

  private hideImportConfirm(): void {
    for (const el of Array.from(this.root.querySelectorAll<HTMLElement>('.wg-transfer-confirm'))) {
      el.hidden = true;
    }
  }

  private clearImportInputs(): void {
    for (const ta of Array.from(this.root.querySelectorAll<HTMLTextAreaElement>('.wg-import-code'))) {
      ta.value = '';
    }
    for (const file of Array.from(this.root.querySelectorAll<HTMLInputElement>('.wg-import-file'))) {
      file.value = '';
    }
  }

  private renderTaxiList(destinations: readonly PauseTaxiDestination[]): void {
    const fragment = document.createDocumentFragment();
    if (destinations.length === 0) {
      const li = document.createElement('li');
      li.className = 'wg-taxi-empty';
      li.textContent = 'Noch keine Ziele entdeckt.';
      fragment.appendChild(li);
    }
    for (const dest of destinations) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-menu-btn wg-taxi-item';
      btn.dataset.taxi = dest.id;
      btn.innerHTML = `<strong></strong><span></span>`;
      btn.querySelector('strong')!.textContent = dest.label;
      btn.querySelector('span')!.textContent = `${dest.price} $`;
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const cb = this.callbacks;
        if (this.pauseMapModel) {
          const current = this.pauseMapModel.taxi.find((t) => t.id === dest.id);
          if (current) cb.onTaxiTravel?.(current);
        }
      });
      li.appendChild(btn);
      fragment.appendChild(li);
    }
    this.taxiListEl.replaceChildren(fragment);
  }

  /** Missions-/Job-Liste im Tab „Missionen“. */
  setPauseMissions(items: readonly PauseMissionItem[]): void {
    const fragment = document.createDocumentFragment();
    if (items.length === 0) {
      const p = document.createElement('p');
      p.className = 'wg-pause-missions__empty';
      p.textContent = 'Keine Missionen verfügbar.';
      fragment.appendChild(p);
    }
    for (const item of items) {
      const row = document.createElement('div');
      row.className = `wg-pause-mission${item.done ? ' is-done' : ''}${item.active ? ' is-active' : ''}`;
      const title = document.createElement('strong');
      title.textContent = item.title;
      const state = document.createElement('span');
      state.className = 'wg-pause-mission__state';
      state.textContent = item.state;
      const detail = document.createElement('span');
      detail.className = 'wg-pause-mission__detail';
      detail.textContent = item.detail;
      row.append(title, state, detail);
      fragment.appendChild(row);
    }
    this.pauseMissionsEl.replaceChildren(fragment);
  }

  isOpen(): boolean {
    return this.startOpen || this.pauseOpen || this.startGoalsOpen;
  }

  isStartOpen(): boolean {
    return this.startOpen;
  }

  isPauseOpen(): boolean {
    return this.pauseOpen;
  }

  setHasSave(hasSave: boolean): void {
    this.startContinueBtn.hidden = !hasSave;
    this.startStoryBtn.hidden = !hasSave;
    const note = this.startEl.querySelector<HTMLParagraphElement>('.wg-menu-save-note');
    if (note) note.hidden = !hasSave;
  }

  /** Füllt die Wohnungs-Übersicht im Pausenmenü „Meine Wohnungen“. */
  setSafehouses(items: readonly SafehouseOverviewItem[]): void {
    const fragment = document.createDocumentFragment();
    for (const item of items) {
      const li = document.createElement('li');
      li.className = `wg-safehouse-item${item.owned ? ' is-owned' : ''}${item.last ? ' is-last' : ''}`;
      li.dataset.wgSafehouse = item.id;
      const head = document.createElement('div');
      head.className = 'wg-safehouse-item__head';
      const name = document.createElement('strong');
      name.className = 'wg-safehouse-item__name';
      name.textContent = item.name;
      const state = document.createElement('span');
      state.className = 'wg-safehouse-item__state';
      state.textContent = item.owned ? (item.last ? 'Letzte Wohnung' : 'Gekauft') : `${item.price} $`;
      head.append(name, state);
      const sub = document.createElement('div');
      sub.className = 'wg-safehouse-item__sub';
      sub.textContent = `${item.district} · ${item.priceLabel}`;
      const hint = document.createElement('div');
      hint.className = 'wg-safehouse-item__hint';
      hint.textContent = item.hint;
      li.append(head, sub, hint);
      fragment.appendChild(li);
    }
    this.safehouseListEl.replaceChildren(fragment);
  }

  /** Aktualisiert die Wetter-Auswahl in Start- und Pausenmenü. */
  setWeather(kind: WeatherKind, auto: boolean): void {
    this.applyWeatherButtons(kind, auto);
  }

  private applyWeatherButtons(kind: WeatherKind, auto: boolean): void {
    this.weatherKind = kind;
    this.weatherAuto = auto;
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-weather]'))) {
      const active = btn.dataset.wgWeather === kind;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-weatherauto]'))) {
      btn.classList.toggle('is-active', auto);
      btn.setAttribute('aria-checked', String(auto));
      const label = btn.querySelector<HTMLSpanElement>('.wg-weatherauto-state');
      if (label) label.textContent = auto ? 'Automatik: An' : 'Automatik: Aus';
    }
    for (const label of Array.from(this.root.querySelectorAll<HTMLSpanElement>('.wg-weather-current'))) {
      label.textContent = `${WEATHER_LABELS[kind]}${auto ? ' · Automatik' : ''}`;
    }
  }

  /** Nimmt die nächste Taste für die freie Tastaturbelegung auf (ab v8.5). */
  private readonly handleKeyCapture = (event: KeyboardEvent): void => {
    if (!this.pendingKeyAction) return;
    event.preventDefault();
    event.stopPropagation();
    // Auch andere Window-Listener (Pause/ESC) dürfen die aufgenommene Taste nicht sehen.
    event.stopImmediatePropagation?.();
    const action = this.pendingKeyAction;
    this.pendingKeyAction = null;
    if (event.code === 'Escape') {
      this.refreshKeyBindingButtons();
      return;
    }
    this.callbacks.onKeyBinding?.(action, event.code);
  };

  /** Beschriftung der Tastaturbelegungs-Knöpfe aus den aktuellen Einstellungen setzen. */
  private refreshKeyBindingButtons(): void {
    const resolved = resolveKeyBindings(this.currentSettings?.keyBindings ?? {});
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-keybind]'))) {
      const action = btn.dataset.wgKeybind as InputAction | undefined;
      if (!action || !(action in resolved)) continue;
      btn.classList.remove('is-capturing');
      btn.textContent = formatKeyBinding(resolved[action]);
    }
  }

  /** Synchronisiert Preset, Lautstärke, Touch-Modus und Zielhilfe in beiden Menüs. */
  setSettings(settings: MenuSettings): void {
    this.currentSettings = settings;
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-preset]'))) {
      const active = btn.dataset.wgPreset === settings.preset;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    this.applyWeatherButtons(settings.weatherKind ?? this.weatherKind, settings.weatherAuto ?? this.weatherAuto);
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-touch]'))) {
      const active = btn.dataset.wgTouch === settings.touchControls;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-hudcolor]'))) {
      const active = btn.dataset.wgHudcolor === (settings.hudColorScheme ?? 'standard');
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-steer]'))) {
      const active = btn.dataset.wgSteer === settings.steeringSensitivity;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-looksens]'))) {
      const active = btn.dataset.wgLooksens === settings.lookSensitivity;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    const cameraMode = settings.carCameraMode ?? (settings.carView === 'interior' ? 'ego' : settings.carCameraDistance);
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-carcam]'))) {
      const active = btn.dataset.wgCarcam === cameraMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-carrecenter]'))) {
      const active = btn.dataset.wgCarrecenter === (settings.carCameraRecenter ?? 'normal');
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    const christmasOn = settings.christmasMode !== false;
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-christmas]'))) {
      btn.classList.toggle('is-active', christmasOn);
      btn.setAttribute('aria-checked', String(christmasOn));
      const label = btn.querySelector<HTMLSpanElement>('.wg-christmas-state');
      if (label) label.textContent = christmasOn ? 'An' : 'Aus';
    }
    const festivalMode = settings.festivalMode ?? 'auto';
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-festival]'))) {
      const active = btn.dataset.wgFestival === festivalMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-inverty]'))) {
      const on = settings.invertY === true;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-checked', String(on));
      const label = btn.querySelector<HTMLSpanElement>('.wg-inverty-state');
      if (label) label.textContent = on ? 'An' : 'Aus';
    }
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-shake]'))) {
      const on = settings.cameraShake !== false;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-checked', String(on));
      const label = btn.querySelector<HTMLSpanElement>('.wg-shake-state');
      if (label) label.textContent = on ? 'An' : 'Aus';
    }
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-carview]'))) {
      const active = btn.dataset.wgCarview === settings.carView;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-joystick]'))) {
      const active = btn.dataset.wgJoystick === settings.joystickMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-crouch]'))) {
      const active = btn.dataset.wgCrouch === settings.crouchMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-vibration]'))) {
      btn.classList.toggle('is-active', settings.vibration);
      btn.setAttribute('aria-checked', String(settings.vibration));
      const label = btn.querySelector<HTMLSpanElement>('.wg-vibration-state');
      if (label) label.textContent = settings.vibration ? 'An' : 'Aus';
    }
    const llmOn = settings.llmDialogue === true;
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-llm]'))) {
      btn.classList.toggle('is-active', llmOn);
      btn.setAttribute('aria-checked', String(llmOn));
      const label = btn.querySelector<HTMLSpanElement>('.wg-llm-state');
      if (label) label.textContent = llmOn ? 'An' : 'Aus';
    }
    const percent = Math.round(settings.volume * 100);
    for (const slider of Array.from(this.root.querySelectorAll<HTMLInputElement>('.wg-vol-slider'))) {
      if (Number(slider.value) !== percent) slider.value = String(percent);
    }
    for (const label of Array.from(this.root.querySelectorAll<HTMLSpanElement>('.wg-vol-value:not([data-wg-mix-value])'))) {
      label.textContent = `${percent} %`;
    }
    const mixValues: Readonly<Record<string, number>> = {
      sfx: settings.sfxVolume ?? 0.85,
      ambience: settings.ambienceVolume ?? 0.85,
      music: settings.musicVolume ?? 0.45,
      radio: settings.radioVolume ?? 0.6,
      voice: settings.voiceVolume ?? 0.8,
    };
    for (const [key, value] of Object.entries(mixValues)) {
      const mixPercent = Math.round(value * 100);
      for (const slider of Array.from(this.root.querySelectorAll<HTMLInputElement>(`.wg-mix-slider[data-wg-mix="${key}"]`))) {
        if (Number(slider.value) !== mixPercent) slider.value = String(mixPercent);
      }
      for (const label of Array.from(this.root.querySelectorAll<HTMLSpanElement>(`[data-wg-mix-value="${key}"]`))) {
        label.textContent = `${mixPercent} %`;
      }
    }
    const musicOn = settings.musicEnabled !== false;
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-music]'))) {
      btn.classList.toggle('is-active', musicOn);
      btn.setAttribute('aria-checked', String(musicOn));
      const label = btn.querySelector<HTMLSpanElement>('.wg-music-state');
      if (label) label.textContent = musicOn ? 'An' : 'Aus';
    }
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-aimassist]'))) {
      btn.classList.toggle('is-active', settings.aimAssist);
      btn.setAttribute('aria-checked', String(settings.aimAssist));
      const label = btn.querySelector<HTMLSpanElement>('.wg-aimassist-state');
      if (label) label.textContent = settings.aimAssist ? 'An' : 'Aus';
    }
    const motionBlurOn = settings.motionBlur !== false;
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-motionblur]'))) {
      btn.classList.toggle('is-active', motionBlurOn);
      btn.setAttribute('aria-checked', String(motionBlurOn));
      const label = btn.querySelector<HTMLSpanElement>('.wg-motionblur-state');
      if (label) label.textContent = motionBlurOn ? 'An' : 'Aus';
    }
    const weatherEffectsOn = settings.weatherEffects !== false;
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-weathereffects]'))) {
      btn.classList.toggle('is-active', weatherEffectsOn);
      btn.setAttribute('aria-checked', String(weatherEffectsOn));
      const label = btn.querySelector<HTMLSpanElement>('.wg-weathereffects-state');
      if (label) label.textContent = weatherEffectsOn ? 'Wettereffekte: An' : 'Wettereffekte: Aus';
    }

    // --- Anpassung & Barrierefreiheit (ab v8.5)
    const sw = (selector: string, stateSelector: string, on: boolean): void => {
      for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>(selector))) {
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-checked', String(on));
        const label = btn.querySelector<HTMLSpanElement>(stateSelector);
        if (label) label.textContent = on ? 'An' : 'Aus';
      }
    };
    sw('[data-wg-antialias]', '.wg-antialias-state', settings.antialias !== false);
    sw('[data-wg-showfps]', '.wg-showfps-state', settings.showFps === true);
    sw('[data-wg-lefthanded]', '.wg-lefthanded-state', settings.leftHanded === true);
    sw('[data-wg-muteall]', '.wg-muteall-state', settings.muteAll === true);
    sw('[data-wg-subtitles]', '.wg-subtitles-state', settings.subtitles !== false);
    sw('[data-wg-hudcontrast]', '.wg-hudcontrast-state', settings.hudTextContrast === true);
    sw('[data-wg-colorblind]', '.wg-colorblind-state', settings.colorblindMode === true);
    sw('[data-wg-hints]', '.wg-hints-state', settings.hintsEnabled !== false);
    const fpsLimit = settings.fpsLimit ?? DEFAULT_FPS_LIMIT;
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-fpslimit]'))) {
      const active = btn.dataset.wgFpslimit === fpsLimit;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    const setRange = (selector: string, valueText: string, valueLabels: string[]): void => {
      for (const slider of Array.from(this.root.querySelectorAll<HTMLInputElement>(selector))) {
        if (slider.value !== valueText) slider.value = valueText;
      }
      for (const label of Array.from(this.root.querySelectorAll<HTMLSpanElement>(valueLabels[0]!))) {
        label.textContent = valueLabels[1] ?? valueText;
      }
    };
    const fov = Math.round(settings.fov ?? DEFAULT_FOV);
    setRange('.wg-fov-slider', String(fov), ['.wg-fov-value', `${fov}°`]);
    const brightnessPct = Math.round((settings.brightness ?? DEFAULT_BRIGHTNESS) * 100);
    setRange('.wg-brightness-slider', String(brightnessPct), ['.wg-brightness-value', `${brightnessPct} %`]);
    const mousePct = Math.round((settings.mouseSensitivity ?? DEFAULT_MOUSE_SENSITIVITY) * 100);
    setRange('.wg-mouse-sens-slider', String(mousePct), ['.wg-mouse-sens-value', `${mousePct} %`]);
    const touchPct = Math.round((settings.touchSensitivity ?? DEFAULT_TOUCH_SENSITIVITY) * 100);
    setRange('.wg-touch-sens-slider', String(touchPct), ['.wg-touch-sens-value', `${touchPct} %`]);
    const touchScalePct = Math.round((settings.touchButtonScale ?? DEFAULT_TOUCH_BUTTON_SCALE) * 100);
    setRange('.wg-touch-scale-slider', String(touchScalePct), ['.wg-touch-scale-value', `${touchScalePct} %`]);
    const touchOffset = Math.round(settings.touchButtonOffset ?? DEFAULT_TOUCH_BUTTON_OFFSET);
    setRange('.wg-touch-offset-slider', String(touchOffset), ['.wg-touch-offset-value', `${touchOffset} px`]);
    const subtitlePct = Math.round((settings.subtitleScale ?? DEFAULT_SUBTITLE_SCALE) * 100);
    setRange('.wg-subtitle-scale-slider', String(subtitlePct), ['.wg-subtitle-scale-value', `${subtitlePct} %`]);
    const hudPct = Math.round((settings.hudScale ?? DEFAULT_HUD_SCALE) * 100);
    setRange('.wg-hud-scale-slider', String(hudPct), ['.wg-hud-scale-value', `${hudPct} %`]);
    this.refreshKeyBindingButtons();
  }

  private readonly handleWindowResize = (): void => {
    if (this.pauseOpen && this.activeTab === 'karte') this.pauseMap.resize();
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('resize', this.handleWindowResize);
    window.removeEventListener('keydown', this.handleKeyCapture, true);
    if (typeof window.matchMedia === 'function') {
      const query = window.matchMedia('(max-width: 720px), (max-height: 460px)');
      if (typeof query.removeEventListener === 'function') query.removeEventListener('change', this.handleCompactChange);
      else if (typeof query.removeListener === 'function') query.removeListener(this.handleCompactChange);
    }
    this.pauseMap.dispose();
    this.careerOverlayEl.remove();
    this.startGoalsEl.remove();
    this.root.remove();
  }

  // ------------------------------------------------------------ intern

  private query<T extends HTMLElement>(parent: HTMLElement, selector: string): T {
    const el = parent.querySelector<T>(selector);
    if (!el) throw new Error(`Web-GTA-Menü-Element ${selector} fehlt.`);
    return el;
  }


  private wireEvents(callbacks: MenusCallbacks): void {
    this.root.addEventListener('click', (event) => this.handleSlotClick(event));
    this.root.addEventListener('change', (event) => {
      const target = event.target as HTMLElement | null;
      if (!(target instanceof HTMLInputElement) || !target.classList.contains('wg-import-file')) return;
      const file = target.files?.[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) {
        this.setTransferMessage('Die Datei ist zu groß für einen Spielstand (max. 8 MB).');
        target.value = '';
        return;
      }
      file
        .text()
        .then((text) => this.handleImportText(text))
        .catch(() => this.setTransferMessage('Die Datei konnte nicht gelesen werden.'))
        .finally(() => {
          target.value = '';
        });
    });
    this.query<HTMLButtonElement>(this.startEl, '.wg-start-new').addEventListener('click', () => {
      callbacks.onStartNew();
    });
    this.startContinueBtn.addEventListener('click', () => callbacks.onContinue());
    this.startStoryBtn.addEventListener('click', () => callbacks.onStoryContinue?.());
    this.query<HTMLButtonElement>(this.startEl, '.wg-start-gallery').addEventListener('click', () => {
      callbacks.onEndingsGallery?.();
    });
    this.query<HTMLButtonElement>(this.startEl, '.wg-start-multiplayer').addEventListener('click', () => {
      callbacks.onMultiplayer?.();
    });
    this.query<HTMLButtonElement>(this.startEl, '.wg-start-controls').addEventListener('click', (event) => {
      event.preventDefault();
      this.openControlsBoard();
    });
    this.query<HTMLButtonElement>(this.startEl, '.wg-start-career').addEventListener('click', (event) => {
      event.preventDefault();
      callbacks.onUiSound?.();
      this.openCareerOverlay();
    });
    this.query<HTMLButtonElement>(this.careerOverlayEl, '.wg-career-overlay__close').addEventListener('click', (event) => {
      event.preventDefault();
      this.closeCareerOverlay();
    });
    this.careerOverlayEl.addEventListener('click', (event) => {
      if (event.target === this.careerOverlayEl) this.closeCareerOverlay();
    });
    this.query<HTMLButtonElement>(this.pauseEl, '.wg-pause-multiplayer').addEventListener('click', () => {
      callbacks.onMultiplayer?.();
    });
    this.query<HTMLButtonElement>(this.pauseEl, '.wg-pause-controls').addEventListener('click', (event) => {
      event.preventDefault();
      this.openControlsBoard();
    });

    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('.wg-tutorial-restart'))) {
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        callbacks.onRestartTutorial?.();
      });
    }
    this.query<HTMLButtonElement>(this.controlsEl, '.wg-controls-board__close').addEventListener('click', (event) => {
      event.preventDefault();
      this.closeControlsBoard();
    });
    this.query<HTMLButtonElement>(this.controlsEl, '.wg-controls-board__goals').addEventListener('click', (event) => {
      event.preventDefault();
      callbacks.onShowStartGoals?.();
    });
    this.controlsEl.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      if (target === this.controlsEl) {
        this.closeControlsBoard();
        return;
      }
      const topicBtn = target?.closest<HTMLElement>('[data-wg-helptopic]');
      const topicId = topicBtn?.dataset.wgHelptopic;
      if (topicId && (HELP_TOPIC_IDS as readonly string[]).includes(topicId)) {
        this.helpTopic = topicId as HelpTopicId;
        this.renderControlsBoard();
      }
    });
    this.query<HTMLButtonElement>(this.startGoalsEl, '.wg-start-goals__close').addEventListener('click', (event) => {
      event.preventDefault();
      this.closeStartGoals();
      callbacks.onStartGoalsClosed?.();
    });
    this.startGoalsEl.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      if (target === this.startGoalsEl) {
        this.closeStartGoals();
        callbacks.onStartGoalsClosed?.();
        return;
      }
      const card = target?.closest<HTMLButtonElement>('[data-wg-goal]');
      const goalId = card?.dataset.wgGoal;
      if (isStartGoalId(goalId)) callbacks.onStartGoal?.(goalId);
    });

    this.query<HTMLButtonElement>(this.pauseEl, '.wg-pause-resume').addEventListener('click', () => {
      callbacks.onResume();
    });
    this.query<HTMLButtonElement>(this.pauseEl, '.wg-pause-story').addEventListener('click', () => {
      callbacks.onStoryContinue?.();
    });
    this.query<HTMLButtonElement>(this.pauseEl, '.wg-pause-gallery').addEventListener('click', () => {
      callbacks.onEndingsGallery?.();
    });
    for (const tabBtn of Array.from(this.pauseEl.querySelectorAll<HTMLButtonElement>('[data-wg-tab]'))) {
      tabBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.switchTab(tabBtn.dataset.wgTab ?? 'karte');
      });
    }
    this.query<HTMLButtonElement>(this.pauseEl, '.wg-save-now').addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.callbacks.onSaveNow?.();
      this.flashSaveMessage('Spielstand gespeichert.');
    });
    this.query<HTMLButtonElement>(this.pauseEl, '.wg-load-last').addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.callbacks.onLoadLast?.();
    });
    const restartBtn = this.query<HTMLButtonElement>(this.pauseEl, '.wg-pause-restart');
    const confirmYes = this.query<HTMLButtonElement>(this.pauseEl, '.wg-confirm-yes');
    const confirmNo = this.query<HTMLButtonElement>(this.pauseEl, '.wg-confirm-no');
    restartBtn.addEventListener('click', () => {
      this.confirmEl.hidden = false;
      this.pausePanelEl.classList.add('has-confirm');
      confirmNo.focus({ preventScroll: true });
    });
    confirmNo.addEventListener('click', () => {
      this.confirmEl.hidden = true;
      this.pausePanelEl.classList.remove('has-confirm');
    });
    confirmYes.addEventListener('click', () => {
      this.confirmEl.hidden = true;
      this.pausePanelEl.classList.remove('has-confirm');
      callbacks.onRestart();
    });

    const startSettingsToggle = this.startEl.querySelector<HTMLButtonElement>('.wg-start-settings-toggle');
    const startSettings = this.startEl.querySelector<HTMLDivElement>('.wg-start-settings');
    startSettingsToggle?.addEventListener('click', (event) => {
      event.preventDefault();
      if (!startSettings) return;
      const open = startSettings.hidden;
      startSettings.hidden = !open;
      startSettingsToggle.setAttribute('aria-expanded', String(open));
    });

    this.root.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('.wg-menu-btn')) callbacks.onUiSound?.();
      const resetAllBtn = target.closest<HTMLButtonElement>('.wg-reset-all');
      if (resetAllBtn) {
        const wrap = resetAllBtn.closest<HTMLElement>('.wg-reset-wrap');
        const confirm = wrap?.querySelector<HTMLElement>('.wg-reset-confirm');
        if (confirm) confirm.hidden = false;
        return;
      }
      const resetNoBtn = target.closest<HTMLButtonElement>('.wg-reset-no');
      if (resetNoBtn) {
        const confirm = resetNoBtn.closest<HTMLElement>('.wg-reset-confirm');
        if (confirm) confirm.hidden = true;
        return;
      }
      const resetYesBtn = target.closest<HTMLButtonElement>('.wg-reset-yes');
      if (resetYesBtn) {
        const confirm = resetYesBtn.closest<HTMLElement>('.wg-reset-confirm');
        if (confirm) confirm.hidden = true;
        callbacks.onResetAll?.();
        return;
      }
      const hudColorBtn = target.closest<HTMLButtonElement>('[data-wg-hudcolor]');
      if (hudColorBtn) {
        const value = hudColorBtn.dataset.wgHudcolor;
        if (value === 'standard' || value === 'contrast' || value === 'light') {
          callbacks.onHudColorScheme?.(value);
        }
        return;
      }
      const fpsLimitBtn = target.closest<HTMLButtonElement>('[data-wg-fpslimit]');
      if (fpsLimitBtn) {
        const value = fpsLimitBtn.dataset.wgFpslimit;
        if (value === '30' || value === '60' || value === 'off') callbacks.onFpsLimit?.(value);
        return;
      }
      const antialiasBtn = target.closest<HTMLButtonElement>('[data-wg-antialias]');
      if (antialiasBtn) {
        callbacks.onAntialias?.(antialiasBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const showFpsBtn = target.closest<HTMLButtonElement>('[data-wg-showfps]');
      if (showFpsBtn) {
        callbacks.onShowFps?.(showFpsBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const leftHandedBtn = target.closest<HTMLButtonElement>('[data-wg-lefthanded]');
      if (leftHandedBtn) {
        callbacks.onLeftHanded?.(leftHandedBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const muteAllBtn = target.closest<HTMLButtonElement>('[data-wg-muteall]');
      if (muteAllBtn) {
        callbacks.onMuteAll?.(muteAllBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const subtitlesBtn = target.closest<HTMLButtonElement>('[data-wg-subtitles]');
      if (subtitlesBtn) {
        callbacks.onSubtitles?.(subtitlesBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const hudContrastBtn = target.closest<HTMLButtonElement>('[data-wg-hudcontrast]');
      if (hudContrastBtn) {
        callbacks.onHudTextContrast?.(hudContrastBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const colorblindBtn = target.closest<HTMLButtonElement>('[data-wg-colorblind]');
      if (colorblindBtn) {
        callbacks.onColorblindMode?.(colorblindBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const keybindBtn = target.closest<HTMLButtonElement>('[data-wg-keybind]');
      if (keybindBtn) {
        const action = keybindBtn.dataset.wgKeybind as InputAction | undefined;
        if (action) {
          this.pendingKeyAction = action;
          this.refreshKeyBindingButtons();
          keybindBtn.classList.add('is-capturing');
          keybindBtn.textContent = 'Taste drücken …';
        }
        return;
      }
      const keybindResetBtn = target.closest<HTMLButtonElement>('.wg-keybind-reset');
      if (keybindResetBtn) {
        this.pendingKeyAction = null;
        callbacks.onResetKeyBindings?.();
        this.refreshKeyBindingButtons();
        return;
      }
      const presetBtn = target.closest<HTMLButtonElement>('[data-wg-preset]');
      if (presetBtn) {
        const value = presetBtn.dataset.wgPreset;
        if (value === 'low' || value === 'medium' || value === 'high' || value === 'ultra') {
          callbacks.onPreset(value);
        }
        return;
      }
      const weatherBtn = target.closest<HTMLButtonElement>('[data-wg-weather]');
      if (weatherBtn) {
        const value = weatherBtn.dataset.wgWeather;
        if (value && (WEATHER_KINDS as readonly string[]).includes(value)) {
          callbacks.onWeather?.(value as WeatherKind);
        }
        return;
      }
      const weatherAutoBtn = target.closest<HTMLButtonElement>('[data-wg-weatherauto]');
      if (weatherAutoBtn) {
        callbacks.onWeatherAuto?.(weatherAutoBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const weatherEffectsBtn = target.closest<HTMLButtonElement>('[data-wg-weathereffects]');
      if (weatherEffectsBtn) {
        callbacks.onWeatherEffects?.(weatherEffectsBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const musicBtn = target.closest<HTMLButtonElement>('[data-wg-music]');
      if (musicBtn) {
        callbacks.onMusicEnabled?.(musicBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const touchBtn = target.closest<HTMLButtonElement>('[data-wg-touch]');
      if (touchBtn) {
        const value = touchBtn.dataset.wgTouch;
        if (value === 'auto' || value === 'on' || value === 'off') {
          callbacks.onTouchMode(value);
        }
        return;
      }
      const aimBtn = target.closest<HTMLButtonElement>('[data-wg-aimassist]');
      if (aimBtn) {
        callbacks.onAimAssist(aimBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const hintsBtn = target.closest<HTMLButtonElement>('[data-wg-hints]');
      if (hintsBtn) {
        callbacks.onHintsEnabled?.(hintsBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const motionBlurBtn = target.closest<HTMLButtonElement>('[data-wg-motionblur]');
      if (motionBlurBtn) {
        callbacks.onMotionBlur?.(motionBlurBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const steerBtn = target.closest<HTMLButtonElement>('[data-wg-steer]');
      if (steerBtn) {
        const value = steerBtn.dataset.wgSteer;
        if (value === 'low' || value === 'normal' || value === 'high') {
          callbacks.onSteeringSensitivity(value);
        }
        return;
      }
      const lookBtn = target.closest<HTMLButtonElement>('[data-wg-looksens]');
      if (lookBtn) {
        const value = lookBtn.dataset.wgLooksens;
        if (value === 'low' || value === 'normal' || value === 'high') {
          callbacks.onLookSensitivity(value);
        }
        return;
      }
      const carCamBtn = target.closest<HTMLButtonElement>('[data-wg-carcam]');
      if (carCamBtn) {
        const value = carCamBtn.dataset.wgCarcam;
        if (
          value === 'near' ||
          value === 'medium' ||
          value === 'far' ||
          value === 'ego' ||
          value === 'cinematic'
        ) {
          callbacks.onCarCameraMode(value);
        }
        return;
      }
      const recenterBtn = target.closest<HTMLButtonElement>('[data-wg-carrecenter]');
      if (recenterBtn) {
        const value = recenterBtn.dataset.wgCarrecenter;
        if (value === 'off' || value === 'low' || value === 'normal' || value === 'high') {
          callbacks.onCarCameraRecenter(value);
        }
        return;
      }
      const invertBtn = target.closest<HTMLButtonElement>('[data-wg-inverty]');
      if (invertBtn) {
        callbacks.onInvertY(invertBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const shakeBtn = target.closest<HTMLButtonElement>('[data-wg-shake]');
      if (shakeBtn) {
        callbacks.onCameraShake(shakeBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const carViewBtn = target.closest<HTMLButtonElement>('[data-wg-carview]');
      if (carViewBtn) {
        const value = carViewBtn.dataset.wgCarview;
        if (value === 'exterior' || value === 'interior') {
          callbacks.onCarView(value);
        }
        return;
      }
      const joystickBtn = target.closest<HTMLButtonElement>('[data-wg-joystick]');
      if (joystickBtn) {
        const value = joystickBtn.dataset.wgJoystick;
        if (value === 'analog' || value === 'digital') {
          callbacks.onJoystickMode(value);
        }
        return;
      }
      const crouchBtn = target.closest<HTMLButtonElement>('[data-wg-crouch]');
      if (crouchBtn) {
        const value = crouchBtn.dataset.wgCrouch;
        if (value === 'hold' || value === 'toggle') {
          callbacks.onCrouchMode(value);
        }
        return;
      }
      const christmasBtn = target.closest<HTMLButtonElement>('[data-wg-christmas]');
      if (christmasBtn) {
        callbacks.onChristmasMode?.(christmasBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const festivalBtn = target.closest<HTMLButtonElement>('[data-wg-festival]');
      if (festivalBtn) {
        const value = festivalBtn.dataset.wgFestival;
        if (value === 'auto' || value === 'christmas' || value === 'silvester') {
          callbacks.onFestivalMode?.(value);
        }
        return;
      }
      const vibrationBtn = target.closest<HTMLButtonElement>('[data-wg-vibration]');
      if (vibrationBtn) {
        callbacks.onVibration(vibrationBtn.getAttribute('aria-checked') !== 'true');
        return;
      }
      const llmBtn = target.closest<HTMLButtonElement>('[data-wg-llm]');
      if (llmBtn) {
        callbacks.onLlmDialogue?.(llmBtn.getAttribute('aria-checked') !== 'true');
      }
    });

    this.root.addEventListener('input', (event) => {
      const target = event.target as HTMLElement | null;
      if (target instanceof HTMLInputElement && target.classList.contains('wg-vol-slider')) {
        const value = Number(target.value);
        if (Number.isFinite(value)) callbacks.onVolume(Math.max(0, Math.min(1, value / 100)));
      } else if (target instanceof HTMLInputElement && target.classList.contains('wg-fov-slider')) {
        const value = Number(target.value);
        if (Number.isFinite(value)) callbacks.onFov?.(value);
      } else if (target instanceof HTMLInputElement && target.classList.contains('wg-brightness-slider')) {
        const value = Number(target.value);
        if (Number.isFinite(value)) callbacks.onBrightness?.(value / 100);
      } else if (target instanceof HTMLInputElement && target.classList.contains('wg-mouse-sens-slider')) {
        const value = Number(target.value);
        if (Number.isFinite(value)) callbacks.onMouseSensitivity?.(value / 100);
      } else if (target instanceof HTMLInputElement && target.classList.contains('wg-touch-sens-slider')) {
        const value = Number(target.value);
        if (Number.isFinite(value)) callbacks.onTouchSensitivity?.(value / 100);
      } else if (target instanceof HTMLInputElement && target.classList.contains('wg-touch-scale-slider')) {
        const value = Number(target.value);
        if (Number.isFinite(value)) callbacks.onTouchButtonScale?.(value / 100);
      } else if (target instanceof HTMLInputElement && target.classList.contains('wg-touch-offset-slider')) {
        const value = Number(target.value);
        if (Number.isFinite(value)) callbacks.onTouchButtonOffset?.(value);
      } else if (target instanceof HTMLInputElement && target.classList.contains('wg-subtitle-scale-slider')) {
        const value = Number(target.value);
        if (Number.isFinite(value)) callbacks.onSubtitleScale?.(value / 100);
      } else if (target instanceof HTMLInputElement && target.classList.contains('wg-hud-scale-slider')) {
        const value = Number(target.value);
        if (Number.isFinite(value)) callbacks.onHudScale?.(value / 100);
      } else if (target instanceof HTMLInputElement && target.classList.contains('wg-mix-slider')) {
        const value = Number(target.value);
        if (!Number.isFinite(value)) return;
        const volume = Math.max(0, Math.min(1, value / 100));
        const kind = target.dataset.wgMix;
        if (kind === 'sfx') callbacks.onSfxVolume?.(volume);
        else if (kind === 'ambience') callbacks.onAmbienceVolume?.(volume);
        else if (kind === 'music') callbacks.onMusicVolume?.(volume);
        else if (kind === 'radio') callbacks.onRadioVolume?.(volume);
        else if (kind === 'voice') callbacks.onVoiceVolume?.(volume);
      }
    });
  }
}
