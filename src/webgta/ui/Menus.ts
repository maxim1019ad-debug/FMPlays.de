import { ACHIEVEMENT_TOTAL } from '../gameplay/achievementsData';
import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import type { SafehouseOverviewItem } from '../gameplay/safehouseData';
import type {
  CarCameraDistance,
  CarCameraMode,
  CarCameraRecenter,
  CarView,
  CrouchMode,
  JoystickMode,
  LookSensitivity,
  SteeringSensitivity,
  TouchMode,
} from '../save/SaveManager';
import { CONTROL_HELP, GAME_SUBTITLE, GAME_TAGLINE, GAME_TITLE, WEBGTA_VERSION } from './content';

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
  onMusicEnabled?(enabled: boolean): void;
  onTouchMode(mode: TouchMode): void;
  onAimAssist(enabled: boolean): void;
  onSteeringSensitivity(value: SteeringSensitivity): void;
  onLookSensitivity(value: LookSensitivity): void;
  onCarCameraDistance(value: CarCameraDistance): void;
  onCarCameraMode(value: CarCameraMode): void;
  onCarCameraRecenter(value: CarCameraRecenter): void;
  onInvertY(enabled: boolean): void;
  onCameraShake(enabled: boolean): void;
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

function settingsHtml(): string {
  return `
    <div class="wg-menu-settings">
      <div class="wg-menu-field">
        <span class="wg-menu-label">Grafik</span>
        <div class="wg-menu-row wg-menu-row--presets" role="group" aria-label="Grafik-Stufe">${presetButtonsHtml()}</div>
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
        <span class="wg-menu-label">Lenk-Empfindlichkeit</span>
        <div class="wg-menu-row" role="group" aria-label="Lenk-Empfindlichkeit">${steerButtonsHtml()}</div>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Kamera-Empfindlichkeit</span>
        <div class="wg-menu-row" role="group" aria-label="Kamera-Empfindlichkeit">${lookButtonsHtml()}</div>
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Kamera Y invertieren</span>
        <button type="button" class="wg-menu-btn wg-inverty-btn" role="switch" aria-checked="false" data-wg-inverty><span class="wg-inverty-state">Aus</span></button>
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
        <span class="wg-menu-label">Vibration</span>
        <button type="button" class="wg-menu-btn wg-vibration-btn" role="switch" aria-checked="false" data-wg-vibration><span class="wg-vibration-state">Aus</span></button>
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
        </div>
        <p class="wg-menu-save-note" hidden>Spielstand gefunden – „Weiter“ lädt deinen letzten Stand.</p>
        <p class="wg-menu-tagline">Start: zu Fuß neben dem Kestrel 240 · Gelbe Marker = Missionen</p>
        ${settingsHtml()}
        ${helpHtml()}
      </div>`;
    this.root.appendChild(this.startEl);
    this.startContinueBtn = this.query<HTMLButtonElement>(this.startEl, '.wg-start-continue');
    this.startStoryBtn = this.query<HTMLButtonElement>(this.startEl, '.wg-start-story');

    // --- Pausenmenü
    this.pauseEl = document.createElement('div');
    this.pauseEl.className = 'wg-menu wg-menu--pause';
    this.pauseEl.hidden = true;
    this.pauseEl.innerHTML = `
      <div class="wg-menu-panel wg-menu-panel--pause" role="dialog" aria-modal="true" aria-label="Pausenmenü">
        <p class="wg-menu-heading">Pause <span class="wg-menu-version">${WEBGTA_VERSION}</span></p>
        <div class="wg-menu-actions">
          <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-pause-resume">Weiter</button>
          <button type="button" class="wg-menu-btn wg-pause-story">Story fortsetzen</button>
          <button type="button" class="wg-menu-btn wg-pause-gallery">Enden-Galerie</button>
          <button type="button" class="wg-menu-btn wg-pause-multiplayer">Multiplayer</button>
          <button type="button" class="wg-menu-btn wg-pause-restart">Neustart</button>
        </div>
        <div class="wg-confirm" hidden>
          <p>Wirklich neu starten? Dein Fortschritt geht verloren.</p>
          <div class="wg-menu-row">
            <button type="button" class="wg-menu-btn wg-menu-btn--danger wg-confirm-yes">Ja, neu starten</button>
            <button type="button" class="wg-menu-btn wg-confirm-no">Abbrechen</button>
          </div>
        </div>
        <div class="wg-pause-columns">
          <div class="wg-pause-col">
            ${settingsHtml()}
            <div class="wg-menu-stats" aria-label="Statistik">
              <h3 class="wg-menu-section-title">Statistik</h3>
              <dl class="wg-stats-grid"></dl>
            </div>
          </div>
          <div class="wg-pause-col">
            <div class="wg-menu-safehouses" aria-label="Meine Wohnungen">
              <h3 class="wg-menu-section-title">Meine Wohnungen</h3>
              <ul class="wg-safehouse-list"></ul>
            </div>
            <div class="wg-menu-achievements" aria-label="Erfolge">
              <h3 class="wg-menu-section-title">Erfolge <span class="wg-ach-count">0/${ACHIEVEMENT_TOTAL}</span></h3>
              <ul class="wg-ach-list"></ul>
            </div>
          </div>
        </div>
        ${helpHtml()}
      </div>`;
    this.root.appendChild(this.pauseEl);
    this.pausePanelEl = this.query<HTMLDivElement>(this.pauseEl, '.wg-menu-panel');
    this.confirmEl = this.query<HTMLDivElement>(this.pauseEl, '.wg-confirm');
    this.statsGridEl = this.query<HTMLDListElement>(this.pauseEl, '.wg-stats-grid');
    this.achListEl = this.query<HTMLUListElement>(this.pauseEl, '.wg-ach-list');
    this.achCountEl = this.query<HTMLSpanElement>(this.pauseEl, '.wg-ach-count');
    this.safehouseListEl = this.query<HTMLUListElement>(this.pauseEl, '.wg-safehouse-list');
    for (const block of Array.from(this.root.querySelectorAll<HTMLDivElement>('.wg-help'))) {
      const body = this.query<HTMLDivElement>(block, '.wg-help-body');
      const toggle = this.query<HTMLButtonElement>(block, '.wg-help-toggle');
      this.helpBlocks.push({ el: block, body, toggle });
    }

    this.wireEvents(callbacks);
  }

  showStart(hasSave: boolean): void {
    this.pauseOpen = false;
    this.pauseEl.hidden = true;
    this.startOpen = true;
    this.startEl.hidden = false;
    this.setHasSave(hasSave);
  }

  hideStart(): void {
    this.startOpen = false;
    this.startEl.hidden = true;
  }

  showPause(): void {
    this.startOpen = false;
    this.startEl.hidden = true;
    this.pauseOpen = true;
    this.pauseEl.hidden = false;
    this.confirmEl.hidden = true;
    this.pausePanelEl.classList.remove('has-confirm');
    this.closeHelpBlocks();
  }

  hidePause(): void {
    this.pauseOpen = false;
    this.pauseEl.hidden = true;
    this.confirmEl.hidden = true;
    this.pausePanelEl.classList.remove('has-confirm');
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
    const rows: Array<[string, string]> = [
      ['Missionen', `${stats.missionsDone}/${stats.missionsTotal}`],
      ['Kiezpakete', `${stats.packages}/${stats.packagesTotal}`],
      ['Taxifahrten', String(Math.max(0, Math.round(stats.taxiJobs)))],
      ['Geld', formatCash(stats.cash)],
      ['Fahndung', `${Math.max(0, Math.min(5, Math.round(stats.wantedStars)))} / 5 ★`],
      ['Distanz', formatDistance(stats.distanceM)],
      ['Spielzeit', formatPlayTime(stats.playTimeSec)],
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

  /** Synchronisiert Preset, Lautstärke, Touch-Modus und Zielhilfe in beiden Menüs. */
  setSettings(settings: MenuSettings): void {
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-preset]'))) {
      const active = btn.dataset.wgPreset === settings.preset;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-touch]'))) {
      const active = btn.dataset.wgTouch === settings.touchControls;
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
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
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
    this.query<HTMLButtonElement>(this.pauseEl, '.wg-pause-multiplayer').addEventListener('click', () => {
      callbacks.onMultiplayer?.();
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
      const presetBtn = target.closest<HTMLButtonElement>('[data-wg-preset]');
      if (presetBtn) {
        const value = presetBtn.dataset.wgPreset;
        if (value === 'low' || value === 'medium' || value === 'high' || value === 'ultra') {
          callbacks.onPreset(value);
        }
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
      const vibrationBtn = target.closest<HTMLButtonElement>('[data-wg-vibration]');
      if (vibrationBtn) {
        callbacks.onVibration(vibrationBtn.getAttribute('aria-checked') !== 'true');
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
      }
    });
  }
}
