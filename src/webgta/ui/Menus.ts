import { ACHIEVEMENT_TOTAL } from '../gameplay/achievementsData';
import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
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
import { CONTROL_HELP, GAME_SUBTITLE, GAME_TAGLINE, GAME_TITLE, WEBGTA_VERSION } from './content';
import { controlsBoardFor, controlsBoardLabel } from './controlsBoardData';
import { PauseMap } from './PauseMap';
import type { PauseMapModel, PauseMissionItem, PauseTaxiDestination } from './pauseModel';
import type { MinimapData } from './minimapData';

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
  /** Aktuelles Wetter (nur Anzeige in den Menüs, additiv ab v4.6). */
  weatherKind?: WeatherKind;
  weatherAuto?: boolean;
  /** Lautstärke echter Stimmen 0..1 (additiv ab v4.9). */
  voiceVolume?: number;
  /** Freie KI-Gespräche über WebLLM/WebGPU (additiv ab v4.9). */
  llmDialogue?: boolean;
  /** Farbschema für das HUD (additiv ab v5.8). */
  hudColorScheme?: HudColorScheme;
}

export interface MenuStats {
  missionsDone: number;
  missionsTotal: number;
  packages: number;
  packagesTotal: number;
  taxiJobs: number;
  cash: number;
  wantedStars: number;
  distanceM: number;
  playTimeSec: number;
  /** Zusatzwerte ab v3.2 (alle optional, damit alte Aufrufer gültig bleiben). */
  distanceFootM?: number;
  distanceCarM?: number;
  moneyEarned?: number;
  racesCompleted?: number;
  jobsCompleted?: number;
  wantedEscapes?: number;
  arrests?: number;
  vehiclesOwned?: number;
  /** Job-Zertifikate Nebenjobs Runde 2 (additiv ab v4.0). */
  jobCertificates?: number;
  jobs2Completed?: number;
}

export interface MenuAchievement {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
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
  /** Wetter manuell wählen (Klar/Bewölkt/Regen/Gewitter/Nebel/Schnee). */
  onWeather?(kind: WeatherKind): void;
  /** Wetter-Automatik an/aus. */
  onWeatherAuto?(enabled: boolean): void;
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
}

function formatCash(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  const sign = rounded < 0 ? '-' : '';
  const digits = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}$${digits}`;
}

function formatDistance(meters: number): string {
  const m = Math.max(0, Number.isFinite(meters) ? meters : 0);
  return m >= 1000 ? `${(m / 1000).toFixed(2).replace('.', ',')} km` : `${Math.round(m)} m`;
}

function formatPlayTime(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} h ${m} min`;
  return `${m}:${String(s).padStart(2, '0')} min`;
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

function settingsHtml(): string {
  return `
    <div class="wg-menu-settings">
      <div class="wg-menu-field">
        <span class="wg-menu-label">Grafik</span>
        <div class="wg-menu-row wg-menu-row--presets" role="group" aria-label="Grafik-Stufe">${presetButtonsHtml()}</div>
        <p class="wg-preset-auto-note" hidden></p>
        <div class="wg-menu-field">
          <span class="wg-menu-label">Bewegungsunschärfe <small>(nur bei hoher Geschwindigkeit)</small></span>
          <button type="button" class="wg-menu-btn wg-motionblur-btn" role="switch" aria-checked="true" data-wg-motionblur><span class="wg-motionblur-state">An</span></button>
        </div>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Wetter <span class="wg-weather-current"></span></span>
        <div class="wg-menu-row wg-menu-row--weather" role="group" aria-label="Wetter">${weatherButtonsHtml()}</div>
        <button type="button" class="wg-menu-btn wg-weatherauto-btn" role="switch" aria-checked="true" data-wg-weatherauto><span class="wg-weatherauto-state">Automatik: An</span></button>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Gesamtlautstärke <span class="wg-vol-value">70 %</span></label>
        <input type="range" class="wg-menu-slider wg-vol-slider" min="0" max="100" step="5" value="70" aria-label="Gesamtlautstärke" />
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Effekte <span class="wg-vol-value" data-wg-mix-value="sfx">85 %</span></label>
        <input type="range" class="wg-menu-slider wg-mix-slider" data-wg-mix="sfx" min="0" max="100" step="5" value="85" aria-label="Lautstärke Effekte" />
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Umgebung <span class="wg-vol-value" data-wg-mix-value="ambience">85 %</span></label>
        <input type="range" class="wg-menu-slider wg-mix-slider" data-wg-mix="ambience" min="0" max="100" step="5" value="85" aria-label="Lautstärke Umgebung" />
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Musik <span class="wg-vol-value" data-wg-mix-value="music">45 %</span></label>
        <input type="range" class="wg-menu-slider wg-mix-slider" data-wg-mix="music" min="0" max="100" step="5" value="45" aria-label="Lautstärke Musik" />
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Radio <span class="wg-vol-value" data-wg-mix-value="radio">60 %</span></label>
        <input type="range" class="wg-menu-slider wg-mix-slider" data-wg-mix="radio" min="0" max="100" step="5" value="60" aria-label="Lautstärke Radio" />
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label">Stimmen (Story &amp; NPCs) <span class="wg-vol-value" data-wg-mix-value="voice">80 %</span></label>
        <input type="range" class="wg-menu-slider wg-mix-slider" data-wg-mix="voice" min="0" max="100" step="5" value="80" aria-label="Lautstärke Stimmen" />
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Hintergrundmusik</span>
        <button type="button" class="wg-menu-btn wg-music-btn" role="switch" aria-checked="true" data-wg-music><span class="wg-music-state">An</span></button>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Touch-Steuerung</span>
        <div class="wg-menu-row" role="group" aria-label="Touch-Steuerung">${touchButtonsHtml()}</div>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Zielhilfe</span>
        <button type="button" class="wg-menu-btn wg-aimassist-btn" role="switch" aria-checked="true" data-wg-aimassist><span class="wg-aimassist-state">An</span></button>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Steuerungsempfindlichkeit – Lenken</span>
        <div class="wg-menu-row" role="group" aria-label="Steuerungsempfindlichkeit Lenken">${steerButtonsHtml()}</div>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Steuerungsempfindlichkeit – Kamera</span>
        <div class="wg-menu-row" role="group" aria-label="Steuerungsempfindlichkeit Kamera">${lookButtonsHtml()}</div>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Kamera invertieren (Y)</span>
        <button type="button" class="wg-menu-btn wg-inverty-btn" role="switch" aria-checked="false" data-wg-inverty><span class="wg-inverty-state">Aus</span></button>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Farbschema HUD</span>
        <div class="wg-menu-row wg-menu-row--hudcolor" role="group" aria-label="Farbschema HUD">${hudColorButtonsHtml()}</div>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Kamera-Wackeln</span>
        <button type="button" class="wg-menu-btn wg-shake-btn" role="switch" aria-checked="true" data-wg-shake><span class="wg-shake-state">An</span></button>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Kamera im Auto</span>
        <div class="wg-menu-row" role="group" aria-label="Kamera im Auto">${carCameraButtonsHtml()}</div>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Kamera-Rückzentrierung</span>
        <div class="wg-menu-row" role="group" aria-label="Kamera-Rückzentrierung">${carRecenterButtonsHtml()}</div>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Ansicht im Auto</span>
        <div class="wg-menu-row" role="group" aria-label="Ansicht im Auto">${carViewButtonsHtml()}</div>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Joystick</span>
        <div class="wg-menu-row" role="group" aria-label="Joystick-Modus">${joystickButtonsHtml()}</div>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Ducken</span>
        <div class="wg-menu-row" role="group" aria-label="Ducken">${crouchButtonsHtml()}</div>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Weihnachtsmodus</span>
        <button type="button" class="wg-menu-btn wg-christmas-btn" role="switch" aria-checked="true" data-wg-christmas><span class="wg-christmas-state">An</span></button>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Vibration</span>
        <button type="button" class="wg-menu-btn wg-vibration-btn" role="switch" aria-checked="false" data-wg-vibration><span class="wg-vibration-state">Aus</span></button>
      </div>
      <div class="wg-menu-field wg-menu-field--llm">
        <span class="wg-menu-label">KI-Gespräche (Beta, WebLLM/WebGPU)</span>
        <button type="button" class="wg-menu-btn wg-llm-btn" role="switch" aria-checked="false" data-wg-llm><span class="wg-llm-state">Aus</span></button>
        <p class="wg-llm-warning">Lädt ein kleines Sprachmodell (Llama 3.2 1B) direkt im Browser: <strong>ca. 0,7 GB Download</strong>, braucht viel Grafikspeicher (VRAM). Auf Handys nur High-End geeignet. Ohne Modell bleiben die festen Antworten; nach 10 s ohne Antwort kommt automatisch der feste Satz.</p>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Tutorial</span>
        <button type="button" class="wg-menu-btn wg-tutorial-restart">Tutorial neu starten</button>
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
      </div>
    </div>`;
}

function helpHtml(): string {
  const groups = CONTROL_HELP.map(
    (group) => `
      <div class="wg-help-group">
        <h4>${group.title}</h4>
        <dl>
          ${group.rows.map(([action, keys]) => `<dt>${action}</dt><dd>${keys}</dd>`).join('')}
        </dl>
      </div>`,
  ).join('');
  return `<div class="wg-help"><button type="button" class="wg-menu-btn wg-help-toggle">Steuerungs-Hilfe</button><div class="wg-help-body" hidden>${groups}</div></div>`;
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
  private readonly helpBlocks: Array<{ el: HTMLDivElement; body: HTMLDivElement; toggle: HTMLButtonElement }> = [];
  private readonly confirmEl: HTMLDivElement;
  private readonly pausePanelEl: HTMLDivElement;
  private readonly statsGridEl: HTMLDListElement;
  private readonly achListEl: HTMLUListElement;
  private readonly achCountEl: HTMLSpanElement;
  private readonly safehouseListEl: HTMLUListElement;
  private readonly pauseMap: PauseMap;
  private readonly taxiListEl: HTMLUListElement;
  private readonly pauseMissionsEl: HTMLDivElement;
  private readonly saveInfoEl: HTMLParagraphElement;
  private readonly saveMsgEl: HTMLParagraphElement;
  private readonly controlsEl: HTMLDivElement;
  private readonly controlsBodyEl: HTMLDivElement;
  private readonly controlsSubEl: HTMLParagraphElement;
  private readonly callbacks: MenusCallbacks;
  private touchActive = false;
  private controlsOpen = false;
  private pauseMapModel: PauseMapModel | null = null;
  private activeTab = 'karte';
  private weatherKind: WeatherKind = 'clear';
  private weatherAuto = true;

  private startOpen = false;
  private pauseOpen = false;
  private disposed = false;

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
        <p class="wg-menu-logo">${GAME_TITLE}</p>
        <p class="wg-menu-sub">${GAME_SUBTITLE} <span class="wg-menu-version">${WEBGTA_VERSION}</span></p>
        <p class="wg-menu-tagline">${GAME_TAGLINE}</p>
        <div class="wg-menu-actions">
          <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-start-new">Spielen</button>
          <button type="button" class="wg-menu-btn wg-start-continue" hidden>Weiter</button>
          <button type="button" class="wg-menu-btn wg-start-story" hidden>Story fortsetzen</button>
          <button type="button" class="wg-menu-btn wg-start-gallery">Enden-Galerie</button>
          <button type="button" class="wg-menu-btn wg-start-multiplayer">Multiplayer</button>
          <button type="button" class="wg-menu-btn wg-start-controls">Steuerungstafel</button>
        </div>
        <p class="wg-menu-save-note" hidden>Spielstand gefunden – „Weiter“ lädt deinen letzten Stand.</p>
        <p class="wg-menu-tagline">Start: zu Fuß neben dem Kestrel 240 · Gelbe Marker = Missionen</p>
        ${settingsHtml()}
        ${helpHtml()}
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
            <button type="button" class="wg-menu-btn wg-pause-controls">Steuerungstafel</button>
            <button type="button" class="wg-menu-btn wg-pause-tutorial">Tutorial</button>
            <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-pause-resume">Weiter</button>
          </div>
        </div>
        <div class="wg-pause-tabs" role="tablist" aria-label="Bereiche im Pausenmenü">
          <button type="button" class="wg-menu-btn wg-pause-tab is-active" role="tab" aria-selected="true" data-wg-tab="karte">Karte</button>
          <button type="button" class="wg-menu-btn wg-pause-tab" role="tab" aria-selected="false" data-wg-tab="missionen">Missionen</button>
          <button type="button" class="wg-menu-btn wg-pause-tab" role="tab" aria-selected="false" data-wg-tab="stats">Statistiken</button>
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
          <div class="wg-menu-stats" aria-label="Statistik">
            <h3 class="wg-menu-section-title">Statistik</h3>
            <dl class="wg-stats-grid"></dl>
          </div>
          <div class="wg-menu-achievements" aria-label="Erfolge">
            <h3 class="wg-menu-section-title">Erfolge <span class="wg-ach-count">0/${ACHIEVEMENT_TOTAL}</span></h3>
            <ul class="wg-ach-list"></ul>
          </div>
        </div>
        <div class="wg-pause-tabpanel" data-wg-panel="settings" hidden>
          ${settingsHtml()}
        </div>
        <div class="wg-pause-tabpanel" data-wg-panel="save" hidden>
          <div class="wg-save-panel">
            <h3 class="wg-menu-section-title">Speichern &amp; Laden</h3>
            <p class="wg-save-info"></p>
            <button type="button" class="wg-menu-btn wg-save-now">Spielstand speichern</button>
            <button type="button" class="wg-menu-btn wg-load-last">Letzten Spielstand laden</button>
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
        ${helpHtml()}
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
            <h3 class="wg-controls-board__title">Steuerungstafel</h3>
            <p class="wg-controls-board__sub"></p>
          </div>
          <button type="button" class="wg-menu-btn wg-controls-board__close">Schließen</button>
        </div>
        <div class="wg-controls-board__body"></div>
      </div>`;
    this.root.appendChild(this.controlsEl);
    this.controlsBodyEl = this.query<HTMLDivElement>(this.controlsEl, '.wg-controls-board__body');
    this.controlsSubEl = this.query<HTMLParagraphElement>(this.controlsEl, '.wg-controls-board__sub');
    this.callbacks = callbacks;
    this.pausePanelEl = this.query<HTMLDivElement>(this.pauseEl, '.wg-menu-panel');
    this.confirmEl = this.query<HTMLDivElement>(this.pauseEl, '.wg-confirm');
    this.statsGridEl = this.query<HTMLDListElement>(this.pauseEl, '.wg-stats-grid');
    this.achListEl = this.query<HTMLUListElement>(this.pauseEl, '.wg-ach-list');
    this.achCountEl = this.query<HTMLSpanElement>(this.pauseEl, '.wg-ach-count');
    this.safehouseListEl = this.query<HTMLUListElement>(this.pauseEl, '.wg-safehouse-list');
    this.taxiListEl = this.query<HTMLUListElement>(this.pauseEl, '.wg-taxi-list');
    this.pauseMissionsEl = this.query<HTMLDivElement>(this.pauseEl, '.wg-pause-mission-list');
    this.saveInfoEl = this.query<HTMLParagraphElement>(this.pauseEl, '.wg-save-info');
    this.saveMsgEl = this.query<HTMLParagraphElement>(this.pauseEl, '.wg-save-msg');
    this.pauseMap = new PauseMap({
      root: this.query<HTMLDivElement>(this.pauseEl, '.wg-pause-map-host'),
      onWaypoint: (x, z, label) => callbacks.onSetWaypoint?.(x, z, label),
      onClearWaypoint: () => callbacks.onClearWaypoint?.(),
    });
    window.addEventListener('resize', this.handleWindowResize);
    for (const block of Array.from(this.root.querySelectorAll<HTMLDivElement>('.wg-help'))) {
      const body = this.query<HTMLDivElement>(block, '.wg-help-body');
      const toggle = this.query<HTMLButtonElement>(block, '.wg-help-toggle');
      this.helpBlocks.push({ el: block, body, toggle });
    }

    this.wireEvents(callbacks);
  }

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
    this.controlsOpen = true;
    this.controlsEl.hidden = false;
    this.renderControlsBoard();
  }

  closeControlsBoard(): void {
    if (!this.controlsOpen) return;
    this.controlsOpen = false;
    this.controlsEl.hidden = true;
  }

  private renderControlsBoard(): void {
    const touch = this.touchActive;
    this.controlsSubEl.textContent = controlsBoardLabel(touch);
    const fragment = document.createDocumentFragment();
    for (const group of controlsBoardFor(touch)) {
      const section = document.createElement('section');
      section.className = 'wg-controls-board__group';
      const heading = document.createElement('h4');
      heading.textContent = group.title;
      section.appendChild(heading);
      const dl = document.createElement('dl');
      for (const [action, keys] of group.rows) {
        const dt = document.createElement('dt');
        dt.textContent = action;
        const dd = document.createElement('dd');
        dd.textContent = keys;
        dl.append(dt, dd);
      }
      section.appendChild(dl);
      fragment.appendChild(section);
    }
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
    this.setHasSave(hasSave);
  }

  hideStart(): void {
    this.startOpen = false;
    this.startEl.hidden = true;
    this.closeControlsBoard();
  }

  showPause(): void {
    this.startOpen = false;
    this.startEl.hidden = true;
    this.closeControlsBoard();
    this.pauseOpen = true;
    this.pauseEl.hidden = false;
    this.confirmEl.hidden = true;
    this.pausePanelEl.classList.remove('has-confirm');
    this.closeHelpBlocks();
    this.saveMsgEl.textContent = '';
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

  /** Kurze Rückmeldung im Tab Speichern/Laden. */
  flashSaveMessage(text: string): void {
    this.saveMsgEl.textContent = text;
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
    return this.startOpen || this.pauseOpen;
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

  /** Füllt den Statistik-Abschnitt im Pausenmenü. */
  setPauseStats(stats: MenuStats): void {
    const extra = [
      ['Distanz zu Fuß', formatDistance(stats.distanceFootM ?? 0)],
      ['Distanz Auto', formatDistance(stats.distanceCarM ?? 0)],
      ['Verdientes Geld', formatCash(stats.moneyEarned ?? 0)],
      ['Rennen', String(Math.max(0, Math.round(stats.racesCompleted ?? 0)))],
      ['Jobs erledigt', String(Math.max(0, Math.round(stats.jobsCompleted ?? 0)))],
      ['Job-Zertifikate', `${Math.max(0, Math.round(stats.jobCertificates ?? 0))}/12`],
      ['Fahndungen entkommen', String(Math.max(0, Math.round(stats.wantedEscapes ?? 0)))],
      ['Verhaftungen', String(Math.max(0, Math.round(stats.arrests ?? 0)))],
      ['Fahrzeuge', String(Math.max(0, Math.round(stats.vehiclesOwned ?? 0)))],
    ] as Array<[string, string]>;
    const rows: Array<[string, string]> = [
      ['Missionen', `${stats.missionsDone}/${stats.missionsTotal}`],
      ['Kiezpakete', `${stats.packages}/${stats.packagesTotal}`],
      ['Taxifahrten', String(Math.max(0, Math.round(stats.taxiJobs)))],
      ['Geld', formatCash(stats.cash)],
      ['Fahndung', `${Math.max(0, Math.min(5, Math.round(stats.wantedStars)))} / 5 ★`],
      ['Distanz', formatDistance(stats.distanceM)],
      ['Spielzeit', formatPlayTime(stats.playTimeSec)],
      ...extra,
    ];
    const fragment = document.createDocumentFragment();
    for (const [label, value] of rows) {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      fragment.append(dt, dd);
    }
    this.statsGridEl.replaceChildren(fragment);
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

  /** Füllt die Erfolgsliste im Pausenmenü (erledigt/offen). */
  setAchievements(items: readonly MenuAchievement[]): void {
    const fragment = document.createDocumentFragment();
    let done = 0;
    for (const item of items) {
      if (item.unlocked) done += 1;
      const li = document.createElement('li');
      li.className = `wg-ach-item${item.unlocked ? ' is-done' : ''}`;
      li.dataset.wgAchievement = item.id;
      const mark = document.createElement('span');
      mark.className = 'wg-ach-mark';
      mark.textContent = item.unlocked ? '✓' : '○';
      mark.setAttribute('aria-hidden', 'true');
      const body = document.createElement('span');
      body.className = 'wg-ach-body';
      const title = document.createElement('strong');
      title.className = 'wg-ach-title';
      title.textContent = item.title;
      const desc = document.createElement('span');
      desc.className = 'wg-ach-desc';
      desc.textContent = item.description;
      body.append(title, desc);
      const state = document.createElement('span');
      state.className = 'wg-ach-state';
      state.textContent = item.unlocked ? 'Erledigt' : 'Offen';
      li.append(mark, body, state);
      fragment.appendChild(li);
    }
    this.achListEl.replaceChildren(fragment);
    this.achCountEl.textContent = `${done}/${items.length}`;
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

  /** Synchronisiert Preset, Lautstärke, Touch-Modus und Zielhilfe in beiden Menüs. */
  setSettings(settings: MenuSettings): void {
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
  }

  private readonly handleWindowResize = (): void => {
    if (this.pauseOpen && this.activeTab === 'karte') this.pauseMap.resize();
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('resize', this.handleWindowResize);
    this.pauseMap.dispose();
    this.root.remove();
  }

  // ------------------------------------------------------------ intern

  private query<T extends HTMLElement>(parent: HTMLElement, selector: string): T {
    const el = parent.querySelector<T>(selector);
    if (!el) throw new Error(`Web-GTA-Menü-Element ${selector} fehlt.`);
    return el;
  }

  private closeHelpBlocks(): void {
    for (const block of this.helpBlocks) {
      block.el.classList.remove('is-open');
      block.body.hidden = true;
      block.toggle.setAttribute('aria-expanded', 'false');
    }
  }

  private wireEvents(callbacks: MenusCallbacks): void {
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
    this.query<HTMLButtonElement>(this.pauseEl, '.wg-pause-multiplayer').addEventListener('click', () => {
      callbacks.onMultiplayer?.();
    });
    this.query<HTMLButtonElement>(this.pauseEl, '.wg-pause-controls').addEventListener('click', (event) => {
      event.preventDefault();
      this.openControlsBoard();
    });
    this.query<HTMLButtonElement>(this.pauseEl, '.wg-pause-tutorial').addEventListener('click', (event) => {
      event.preventDefault();
      callbacks.onRestartTutorial?.();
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
    this.controlsEl.addEventListener('click', (event) => {
      if (event.target === this.controlsEl) this.closeControlsBoard();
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

    for (const block of this.helpBlocks) {
      block.toggle.setAttribute('aria-expanded', 'false');
      block.toggle.addEventListener('click', () => {
        const open = !block.el.classList.contains('is-open');
        block.el.classList.toggle('is-open', open);
        block.body.hidden = !open;
        block.toggle.setAttribute('aria-expanded', String(open));
      });
    }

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
