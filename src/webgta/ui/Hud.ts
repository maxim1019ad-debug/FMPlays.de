import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import { WEAPONS } from '../player/playerConfig';
import { damageFlashStrength, relativeDamageAngle } from '../player/damageIndicator';
import { heatToSave, type GameSave } from '../save/SaveManager';
import {
  MISSION_STATUS_LABELS,
  TOAST_TEXTS,
  WEAPON_LABELS,
} from './content';
import { Minimap, type MinimapSightCone } from './Minimap';
import type { MinimapData, MinimapDataProvider } from './minimapData';
import { BigMap } from './BigMap';
import type { NaviHudState } from '../nav/navTypes';
import { formatDistance, formatEta, formatWalkEta } from '../nav/routePlan';

export type ToastTone = 'info' | 'success' | 'warning' | 'danger';

export interface HudOptions {
  /** Container, in den das HUD eingehängt wird (z. B. #wg-ui-root). */
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  onPause: () => void;
  /** Hilfe/Tutorial erneut anzeigen (auch per Touch-Button). */
  onHelp?: () => void;
  /** Tutorial-Banner überspringen (ab v5.8). */
  onTutorialSkip?: () => void;
  /** Einmaligen Hinweis schließen (ab v9.5). */
  onHintClose?: () => void;
  /** Fotomodus starten/beenden (Kamera-Knopf im HUD, auch per Touch). */
  onPhotoMode?: () => void;
  /** Story: Spieler zum aktuellen Navigationsziel teleportieren. */
  onTeleport?: () => void;
  /** In-Game-Handy öffnen (H oder Handy-Knopf). */
  onPhone?: () => void;
}

interface ToastEntry {
  el: HTMLDivElement;
  remaining: number;
}

interface MissionBanner {
  missionId: string;
  title: string;
  msg: string;
  timer: string;
  timerLow: boolean;
  progress: number;
  duration: number;
}

function formatCash(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '-' : '';
  const digits = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}$${digits}`;
}

function formatTimer(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  parent?: HTMLElement,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (parent) parent.appendChild(el);
  return el;
}

/**
 * Schlankes HUD: Minimap unten links, Status oben rechts, Mission/Tutorial/Toasts
 * oben mittig, Fahrzeugdaten, Zielkreuz, Treffermarker, Schadens-Vignette und
 * Richtungspfeil. Alle Werte kommen über EventBus oder Callbacks; DOM wird nur
 * bei tatsächlicher Änderung geschrieben.
 */
export class Hud {
  readonly root: HTMLDivElement;
  readonly minimap: Minimap;

  private readonly bus: EventBus<WebGtaEvents>;
  private readonly unsubscribers: Array<() => void> = [];

  // Elemente
  private readonly pauseBtn: HTMLButtonElement;
  private readonly phoneBadgeEl: HTMLSpanElement;
  private readonly cashEl: HTMLSpanElement;
  private readonly healthFill: HTMLSpanElement;
  private readonly healthValue: HTMLSpanElement;
  private readonly armorFill: HTMLSpanElement;
  private readonly armorValue: HTMLSpanElement;
  private readonly staminaRow: HTMLDivElement;
  private readonly staminaFill: HTMLSpanElement;
  private readonly staminaValue: HTMLSpanElement;
  private readonly weaponNameEl: HTMLSpanElement;
  private readonly ammoMagEl: HTMLElement;
  private readonly ammoReserveEl: HTMLElement;
  private readonly wantedEl: HTMLDivElement;
  private readonly wantedLabelEl: HTMLSpanElement;
  private readonly wantedStarEls: HTMLSpanElement[] = [];
  private readonly wantedHeatFill: HTMLSpanElement;
  private readonly vehicleEl: HTMLDivElement;
  private readonly speedEl: HTMLElement;
  private readonly gearEl: HTMLElement;
  private readonly nitroFill: HTMLSpanElement;
  private readonly pedalRow: HTMLDivElement;
  private readonly pedalFill: HTMLSpanElement;
  private readonly pedalValue: HTMLSpanElement;
  private readonly vehicleActionEl: HTMLDivElement;
  private readonly trainEl: HTMLDivElement;
  private readonly missionEl: HTMLDivElement;
  private readonly missionTitleEl: HTMLElement;
  private readonly missionMsgEl: HTMLElement;
  private readonly missionTimerEl: HTMLElement;
  private readonly missionProgressFill: HTMLSpanElement;
  private readonly tutorialEl: HTMLDivElement;
  private readonly tutorialProgressEl: HTMLSpanElement;
  private readonly tutorialTextEl: HTMLParagraphElement;
  private readonly tutorialCloseEl: HTMLButtonElement;
  private tutorialMode: 'help' | 'step' | 'hint' = 'help';
  private readonly careerHintEl: HTMLDivElement;
  private readonly careerHintTitleEl: HTMLElement;
  private readonly careerHintSubEl: HTMLElement;
  private careerHintQueue: Array<{ title: string; detail: string }> = [];
  private careerHintRemaining = 0;
  private readonly toastsEl: HTMLDivElement;
  private readonly crosshairEl: HTMLDivElement;
  private readonly hitmarkerEl: HTMLDivElement;
  private readonly vignetteEl: HTMLDivElement;
  private readonly damageArrowEl: HTMLDivElement;
  private readonly reloadEl: HTMLDivElement;
  private readonly oxygenEl: HTMLDivElement;
  private readonly oxygenFill: HTMLSpanElement;
  private readonly oxygenValue: HTMLSpanElement;
  private readonly medkitEl: HTMLDivElement;
  private readonly medkitCountEl: HTMLElement;
  private readonly outcomeEl: HTMLDivElement;
  private readonly outcomeTitleEl: HTMLDivElement;
  private readonly outcomeSubEl: HTMLDivElement;
  private readonly coverEl: HTMLDivElement;
  private readonly coverTextEl: HTMLSpanElement;
  private readonly coverArrowL: HTMLSpanElement;
  private readonly coverArrowR: HTMLSpanElement;
  private readonly waterOverlayEl: HTMLDivElement;
  private readonly waterLineEl: HTMLDivElement;
  private readonly naviEl: HTMLDivElement;
  private readonly naviArrowEl: HTMLSpanElement;
  private readonly naviDistEl: HTMLElement;
  private readonly naviTurnEl: HTMLElement;
  private readonly naviTeleportBtn: HTMLButtonElement;
  private lastPedalPct = -1;
  private pedalVisible = false;
  private lastActionKey = '';
  private lastTrainText = '';
  private readonly teleportFadeEl: HTMLDivElement;
  private readonly bigMap: BigMap;
  private bigMapTarget = { x: Number.NaN, z: Number.NaN, active: false };

  // Zwischenspeicher (nur bei Änderung ins DOM schreiben)
  private lastCash = Number.NaN;
  private lastHealth = Number.NaN;
  private lastArmor = Number.NaN;
  private lastArmorMax = 100;
  private lastStamina = Number.NaN;
  private lastWeapon: string | null = null;
  private lastAmmoKey = '';
  private lastReserve = 0;
  private lastWantedKey = '';
  private wantedLevel = 0;
  private wantedHeatNorm = 0;
  private wantedPursuit = false;
  private lastInVehicle: boolean | null = null;
  private lastSpeed = Number.NaN;
  private lastGear = Number.NaN;
  private lastNitro = Number.NaN;
  private lastMissionKey = '';
  private bannerQueue: MissionBanner[] = [];
  private activeBanner: (MissionBanner & { remaining: number }) | null = null;
  private lastVignetteOpacity = -1;
  private lastArrowVisible = false;
  private lastArrowAngle = Number.NaN;
  private lastAiming = false;
  private lastHitActive = false;
  private lastOxygenPct = -1;
  private lastOxygenLow = false;
  private oxygenVisible = false;
  private lastMedkits = Number.NaN;
  private outcomeTimer = 0;
  private lastCoverKey = '';
  private lastUnderwater = false;
  private lastWaterLinePct = -1;
  private lastNaviKey = '';
  private lastTeleportLabel = '';
  private naviTeleportAvailable = false;
  private teleportFlashTimer = 0;

  // Laufzeit
  private tutorialRemaining = 0;
  private damageFlash = 0;
  private damageArrowRemaining = 0;
  private reloadRemaining = 0;
  private reloadingNow = false;
  private arrowRelAngle = 0;
  private hitRemaining = 0;
  private readonly toasts: ToastEntry[] = [];
  private playerX = 0;
  private playerZ = 0;
  private playerHeading = 0;
  private touchLayout = false;
  private visible = true;
  private disposed = false;
  private readonly fpsEl: HTMLDivElement;
  private fpsVisible = false;
  private lastFpsText = '';

  constructor(options: HudOptions) {
    this.bus = options.bus;
    this.root = make('div', 'wg-hud');
    this.root.setAttribute('data-visible', 'false');
    options.root.appendChild(this.root);
    this.fpsEl = make('div', 'wg-fps-badge', this.root);
    this.fpsEl.setAttribute('aria-hidden', 'true');
    this.fpsEl.hidden = true;

    // --- Oben links: Pause-Button
    const topLeft = make('div', 'wg-hud__topleft', this.root);
    this.pauseBtn = make('button', 'wg-icon-btn wg-pause-btn', topLeft);
    this.pauseBtn.type = 'button';
    this.pauseBtn.setAttribute('aria-label', 'Pause');
    this.pauseBtn.title = 'Pause (ESC)';
    this.pauseBtn.textContent = 'II';
    this.pauseBtn.addEventListener('click', (event) => {
      event.preventDefault();
      options.onPause();
    });
    const helpBtn = make('button', 'wg-icon-btn wg-help-btn', topLeft);
    helpBtn.type = 'button';
    helpBtn.setAttribute('aria-label', 'Hilfe');
    helpBtn.title = 'Steuerungs-Hilfe (H)';
    helpBtn.textContent = '?';
    helpBtn.addEventListener('click', (event) => {
      event.preventDefault();
      options.onHelp?.();
    });
    const mapBtn = make('button', 'wg-icon-btn wg-map-btn', topLeft);
    mapBtn.type = 'button';
    mapBtn.setAttribute('aria-label', 'Karte öffnen');
    mapBtn.title = 'Große Karte (B)';
    mapBtn.textContent = 'Karte';
    mapBtn.addEventListener('click', (event) => {
      event.preventDefault();
      this.toggleBigMap();
    });
    const phoneBtn = make('button', 'wg-icon-btn wg-phone-btn', topLeft);
    phoneBtn.type = 'button';
    phoneBtn.dataset.hudAction = 'phone';
    phoneBtn.setAttribute('aria-label', 'Handy öffnen');
    phoneBtn.title = 'Handy (H)'; 
    phoneBtn.textContent = 'Handy';
    this.phoneBadgeEl = make('span', 'wg-phone-btn__badge', phoneBtn);
    this.phoneBadgeEl.hidden = true;
    phoneBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      options.onPhone?.();
    });
    if (options.onPhotoMode) {
      const photoBtn = make('button', 'wg-icon-btn wg-photo-btn', topLeft);
      photoBtn.type = 'button';
      photoBtn.setAttribute('aria-label', 'Fotomodus');
      photoBtn.title = 'Fotomodus (F10)';
      // Eigenes Kamera-Symbol (SVG) statt Emoji: sieht auf jedem System gleich aus.
      photoBtn.innerHTML =
        '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>';
      photoBtn.addEventListener('click', (event) => {
        event.preventDefault();
        options.onPhotoMode?.();
      });
    }

    // --- Oben mittig: Mission + Tutorial
    const topCenter = make('div', 'wg-hud__topcenter', this.root);

    this.missionEl = make('div', 'wg-mission', topCenter);
    this.missionEl.hidden = true;
    const missionHead = make('div', 'wg-mission__head', this.missionEl);
    this.missionTitleEl = make('span', 'wg-mission__title', missionHead);
    this.missionTitleEl.textContent = 'MISSION';
    this.missionTimerEl = make('span', 'wg-mission__timer', missionHead);
    this.missionMsgEl = make('div', 'wg-mission__msg', this.missionEl);
    const progress = make('div', 'wg-mission__progress', this.missionEl);
    this.missionProgressFill = make('span', undefined, progress);

    this.tutorialEl = make('div', 'wg-tutorial', topCenter);
    this.tutorialEl.hidden = true;
    const tutorialRow = make('div', 'wg-tutorial__row', this.tutorialEl);
    this.tutorialProgressEl = make('span', 'wg-tutorial__progress', tutorialRow);
    this.tutorialProgressEl.hidden = true;
    this.tutorialTextEl = make('p', 'wg-tutorial__text', tutorialRow);
    this.tutorialCloseEl = make('button', 'wg-icon-btn wg-tutorial__close', tutorialRow);
    this.tutorialCloseEl.type = 'button';
    this.tutorialCloseEl.setAttribute('aria-label', 'Tutorial schließen');
    this.tutorialCloseEl.textContent = 'OK';
    this.tutorialCloseEl.addEventListener('click', () => {
      if (this.tutorialMode === 'step') options.onTutorialSkip?.();
      else if (this.tutorialMode === 'hint') {
        this.hideTutorial();
        options.onHintClose?.();
      } else this.hideTutorial();
    });

    // Erfolgs-Hinweis (ab v6.0): eigener Block im oberen Stapel, kollidiert nicht mit dem Missionsbanner.
    this.careerHintEl = make('div', 'wg-career-hint', topCenter);
    this.careerHintEl.hidden = true;
    this.careerHintEl.setAttribute('role', 'status');
    const careerStarEl = make('span', 'wg-career-hint__star', this.careerHintEl);
    careerStarEl.textContent = '★';
    careerStarEl.setAttribute('aria-hidden', 'true');
    const careerTextBox = make('div', 'wg-career-hint__text', this.careerHintEl);
    this.careerHintTitleEl = make('b', undefined, careerTextBox);
    this.careerHintSubEl = make('span', undefined, careerTextBox);

    // --- Unterwasser-Filter und Wasserlinie (liegen unter den HUD-Elementen)
    this.waterOverlayEl = make('div', 'wg-water-overlay', this.root);
    this.root.insertBefore(this.waterOverlayEl, this.root.firstChild);
    this.waterLineEl = make('div', 'wg-water-line', this.root);
    this.root.insertBefore(this.waterLineEl, this.waterOverlayEl.nextSibling);

    // --- Oben rechts: Status
    const topRight = make('div', 'wg-hud__topright', this.root);
    this.cashEl = make('span', 'wg-cash', topRight);
    this.cashEl.textContent = '$0';

    const bars = make('div', 'wg-bars', topRight);
    const healthRow = make('div', 'wg-bar-row', bars);
    make('span', 'wg-bar-label', healthRow).textContent = 'Leben';
    const healthBar = make('div', 'wg-bar wg-bar--health', healthRow);
    this.healthFill = make('span', undefined, healthBar);
    this.healthValue = make('span', 'wg-bar-value', healthRow);

    const armorRow = make('div', 'wg-bar-row wg-bar-row--armor', bars);
    make('span', 'wg-bar-label', armorRow).textContent = 'Weste';
    const armorBar = make('div', 'wg-bar wg-bar--armor', armorRow);
    this.armorFill = make('span', undefined, armorBar);
    this.armorValue = make('span', 'wg-bar-value', armorRow);

    // Ausdauer-Leiste: nur sichtbar, wenn sie nicht voll ist (Sprint verbraucht, Regeneration).
    this.staminaRow = make('div', 'wg-bar-row wg-bar-row--stamina', bars);
    this.staminaRow.hidden = true;
    make('span', 'wg-bar-label', this.staminaRow).textContent = 'Ausdauer';
    const staminaBar = make('div', 'wg-bar wg-bar--stamina', this.staminaRow);
    this.staminaFill = make('span', undefined, staminaBar);
    this.staminaValue = make('span', 'wg-bar-value', this.staminaRow);

    const weaponRow = make('div', 'wg-weapon', topRight);
    this.weaponNameEl = make('span', 'wg-weapon__name', weaponRow);
    this.weaponNameEl.textContent = WEAPON_LABELS.fists;
    const ammoWrap = make('span', 'wg-weapon__ammo', weaponRow);
    this.ammoMagEl = make('b', undefined, ammoWrap);
    this.ammoMagEl.textContent = '∞';
    this.ammoReserveEl = make('em', undefined, ammoWrap);
    this.ammoReserveEl.textContent = '';

    // Sauerstoff (nur beim Schwimmen/Tauchen sichtbar)
    this.oxygenEl = make('div', 'wg-oxygen', topRight);
    this.oxygenEl.hidden = true;
    make('span', 'wg-oxygen__label', this.oxygenEl).textContent = 'Sauerstoff';
    const oxygenBar = make('div', 'wg-oxygen__bar', this.oxygenEl);
    this.oxygenFill = make('span', undefined, oxygenBar);
    this.oxygenValue = make('span', 'wg-oxygen__value', this.oxygenEl);
    this.oxygenValue.textContent = '100';

    // Medkit-Chip (Inventar, heilen mit M / Touch MEDKIT)
    this.medkitEl = make('div', 'wg-medkits', topRight);
    const medkitCross = make('span', 'wg-medkits__cross', this.medkitEl);
    medkitCross.textContent = '+';
    make('span', 'wg-medkits__label', this.medkitEl).textContent = 'Medkit';
    this.medkitCountEl = make('b', 'wg-medkits__count', this.medkitEl);
    this.medkitCountEl.textContent = '0';
    const medkitKey = make('span', 'wg-medkits__key', this.medkitEl);
    medkitKey.textContent = '[M]';

    this.wantedEl = make('div', 'wg-wanted', topRight);
    this.wantedEl.setAttribute('aria-label', 'Fahndung');
    const wantedRow = make('div', 'wg-wanted__row', this.wantedEl);
    this.wantedLabelEl = make('span', 'wg-wanted__label', wantedRow);
    this.wantedLabelEl.textContent = 'FAHNDUNG';
    const starsWrap = make('span', 'wg-wanted__stars', wantedRow);
    for (let i = 0; i < 5; i += 1) {
      const star = make('span', 'wg-star', starsWrap);
      star.textContent = '★';
      this.wantedStarEls.push(star);
    }
    const heatWrap = make('div', 'wg-wanted__heat', this.wantedEl);
    this.wantedHeatFill = make('span', undefined, heatWrap);

    // --- Unten links: Navi-Panel + Minimap
    const bottomLeft = make('div', 'wg-hud__bottomleft', this.root);
    this.naviEl = make('div', 'wg-navi', bottomLeft);
    this.naviEl.hidden = true;
    const naviRow = make('div', 'wg-navi__row', this.naviEl);
    this.naviArrowEl = make('span', 'wg-navi__arrow', naviRow);
    this.naviArrowEl.textContent = '▲';
    this.naviArrowEl.setAttribute('aria-hidden', 'true');
    const naviText = make('div', 'wg-navi__text', naviRow);
    this.naviDistEl = make('strong', 'wg-navi__dist', naviText);
    this.naviDistEl.textContent = 'Ziel: –';
    this.naviTurnEl = make('span', 'wg-navi__turn', naviText);
    this.naviTurnEl.textContent = '';
    this.naviTeleportBtn = make('button', 'wg-navi__teleport', this.naviEl);
    this.naviTeleportBtn.type = 'button';
    this.naviTeleportBtn.hidden = true;
    this.naviTeleportBtn.dataset.naviAction = 'teleport';
    this.naviTeleportBtn.innerHTML = 'Zum Start <span class="wg-navi__key">[T]</span>';
    this.naviTeleportBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      options.onTeleport?.();
    });
    const minimapWrap = make('div', 'wg-minimap', bottomLeft);
    const minimapCanvas = make('canvas', 'wg-minimap__canvas', minimapWrap);
    minimapCanvas.setAttribute('aria-label', 'Minimap');
    this.minimap = new Minimap(minimapCanvas);
    this.bigMap = new BigMap({ root: options.root });
    this.teleportFadeEl = make('div', 'wg-teleport-fade', this.root);
    this.teleportFadeEl.setAttribute('aria-hidden', 'true');

    // --- Fahrzeugdaten (unten rechts, über den Touch-Buttons bzw. unten mittig)
    this.vehicleEl = make('div', 'wg-vehicle', this.root);
    this.vehicleEl.hidden = true;
    const speedWrap = make('div', 'wg-vehicle__speed', this.vehicleEl);
    this.speedEl = make('b', undefined, speedWrap);
    this.speedEl.textContent = '0';
    make('span', undefined, speedWrap).textContent = 'km/h';
    this.gearEl = make('span', 'wg-vehicle__gear', this.vehicleEl);
    this.gearEl.textContent = 'Gang 1';
    const nitroBar = make('div', 'wg-nitro', this.vehicleEl);
    this.nitroFill = make('span', undefined, nitroBar);
    // Fahrrad-Tritt-Ausdauer (nur beim Fahrrad sichtbar)
    this.pedalRow = make('div', 'wg-vehicle__pedal', this.vehicleEl);
    this.pedalRow.hidden = true;
    make('span', 'wg-vehicle__pedal-label', this.pedalRow).textContent = 'Tritt';
    const pedalBar = make('div', 'wg-bar wg-bar--pedal', this.pedalRow);
    this.pedalFill = make('span', undefined, pedalBar);
    this.pedalValue = make('span', 'wg-bar-value', this.pedalRow);
    this.pedalValue.textContent = '100';
    // Sonderfunktion (Gabel, Mulde, Türen, Auflieger): Hinweis-Chip
    this.vehicleActionEl = make('div', 'wg-vehicle__action', this.vehicleEl);
    this.vehicleActionEl.hidden = true;
    this.trainEl = make('div', 'wg-train', this.root);
    this.trainEl.hidden = true;

    // --- Zielkreuz, Treffermarker, Vignette, Richtungspfeil
    this.crosshairEl = make('div', 'wg-crosshair', this.root);
    this.hitmarkerEl = make('div', 'wg-hitmarker', this.root);
    this.vignetteEl = make('div', 'wg-vignette', this.root);
    this.damageArrowEl = make('div', 'wg-dmg-arrow', this.root);
    const arrowShape = make('span', undefined, this.damageArrowEl);
    arrowShape.textContent = '▲';

    // --- Nachladebalken (über dem Fadenkreuz, sichtbarer Fortschritt)
    this.reloadEl = make('div', 'wg-reload', this.root);
    this.reloadEl.setAttribute('aria-hidden', 'true');
    const reloadTrack = make('span', 'wg-reload__track', this.reloadEl);
    make('span', 'wg-reload__fill', reloadTrack);
    make('span', 'wg-reload__label', this.reloadEl).textContent = 'NACHLADEN';

    // --- Deckungsanzeige (unten mittig)
    this.coverEl = make('div', 'wg-cover-indicator', this.root);
    this.coverArrowL = make('span', 'wg-cover-indicator__arrow', this.coverEl);
    this.coverArrowL.textContent = '◀';
    this.coverTextEl = make('span', 'wg-cover-indicator__text', this.coverEl);
    this.coverTextEl.textContent = 'IN DECKUNG';
    this.coverArrowR = make('span', 'wg-cover-indicator__arrow', this.coverEl);
    this.coverArrowR.textContent = '▶';

    this.toastsEl = make('div', 'wg-toasts', this.root);
    this.toastsEl.setAttribute('aria-live', 'polite');

    // GTA-Stil Overlay fuer "Wasted" und "Busted".
    this.outcomeEl = make('div', 'wg-outcome', this.root);
    this.outcomeEl.setAttribute('aria-live', 'assertive');
    this.outcomeTitleEl = make('div', 'wg-outcome__title', this.outcomeEl);
    this.outcomeSubEl = make('div', 'wg-outcome__sub', this.outcomeEl);

    this.applyInitialState();
    this.wireEvents();
  }

  // ------------------------------------------------------------ Öffentliche API

  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.root.setAttribute('data-visible', visible ? 'true' : 'false');
  }

  setTouchLayout(active: boolean): void {
    if (this.touchLayout === active) return;
    this.touchLayout = active;
    this.root.classList.toggle('wg-hud--touch', active);
    this.minimap.resize(active ? 104 : 164);
  }

  /** FPS-Anzeige ein-/ausblenden (Einstellung Anzeige, additiv ab v8.5). */
  setFpsVisible(visible: boolean): void {
    this.fpsVisible = visible === true;
    this.fpsEl.hidden = !this.fpsVisible;
  }

  /** Aktuellen FPS-Wert schreiben (nur bei Änderung ins DOM). */
  setFps(fps: number): void {
    if (!this.fpsVisible) return;
    const rounded = Number.isFinite(fps) && fps > 0 ? Math.round(fps) : 0;
    const text = `FPS ${rounded}`;
    if (text === this.lastFpsText) return;
    this.lastFpsText = text;
    this.fpsEl.textContent = text;
  }

  /** Farbenblind-Modus für Minimap und große Karte (additiv ab v8.5). */
  setColorblindMode(enabled: boolean): void {
    this.minimap.setColorblindMode(enabled);
    this.bigMap.setColorblindMode(enabled);
  }

  showTutorial(text: string, durationSec = 12): void {
    this.tutorialMode = 'help';
    this.tutorialProgressEl.hidden = true;
    this.tutorialEl.classList.remove('wg-tutorial--step');
    this.tutorialEl.classList.remove('wg-tutorial--hint');
    this.tutorialTextEl.textContent = text;
    this.tutorialCloseEl.setAttribute('aria-label', 'Tutorial schließen');
    this.tutorialCloseEl.textContent = 'OK';
    this.tutorialEl.hidden = false;
    this.tutorialRemaining = durationSec;
  }

  /** Kleines Tutorial-Banner für einen Schritt (bleibt, bis die Aktion erledigt ist). */
  showTutorialStep(text: string, stepIndex: number, total: number): void {
    this.tutorialMode = 'step';
    this.tutorialProgressEl.textContent = `Tutorial ${Math.max(1, stepIndex + 1)}/${Math.max(1, total)}`;
    this.tutorialProgressEl.hidden = false;
    this.tutorialEl.classList.add('wg-tutorial--step');
    this.tutorialEl.classList.remove('wg-tutorial--hint');
    this.tutorialTextEl.textContent = text;
    this.tutorialCloseEl.setAttribute('aria-label', 'Tutorial überspringen');
    this.tutorialCloseEl.textContent = 'Überspringen';
    this.tutorialEl.hidden = false;
    this.tutorialRemaining = 0;
  }

  /** Einmaliger Situations-Hinweis (ab v9.5): ein Text, OK schließt ihn. */
  showHint(text: string): void {
    this.tutorialMode = 'hint';
    this.tutorialProgressEl.hidden = true;
    this.tutorialEl.classList.remove('wg-tutorial--step');
    this.tutorialEl.classList.add('wg-tutorial--hint');
    this.tutorialTextEl.textContent = text;
    this.tutorialCloseEl.setAttribute('aria-label', 'Hinweis schließen');
    this.tutorialCloseEl.textContent = 'OK';
    this.tutorialEl.hidden = false;
    this.tutorialRemaining = 0;
  }

  hideTutorial(): void {
    this.tutorialRemaining = 0;
    if (this.tutorialEl.classList.contains('wg-tutorial--hint')) {
      this.tutorialEl.classList.remove('wg-tutorial--hint');
    }
    if (!this.tutorialEl.hidden) this.tutorialEl.hidden = true;
  }

  isTutorialVisible(): boolean {
    return !this.tutorialEl.hidden;
  }

  /** Kurzer Hinweis oben bei neu freigeschaltetem Erfolg (Warteschlange, max. 3,2 s). */
  showCareerHint(title: string, detail: string): void {
    if (!title) return;
    this.careerHintQueue.push({ title, detail });
    if (this.careerHintQueue.length > 4) this.careerHintQueue.shift();
    if (this.careerHintRemaining <= 0 && this.careerHintEl.hidden) this.showNextCareerHint();
  }

  private showNextCareerHint(): void {
    const next = this.careerHintQueue.shift();
    if (!next) {
      this.careerHintEl.hidden = true;
      this.careerHintRemaining = 0;
      return;
    }
    this.careerHintTitleEl.textContent = `Erfolg freigeschaltet: ${next.title}`;
    this.careerHintSubEl.textContent = next.detail;
    this.careerHintEl.hidden = false;
    this.careerHintRemaining = 3.2;
  }

  hideCareerHint(): void {
    this.careerHintQueue = [];
    this.careerHintRemaining = 0;
    this.careerHintEl.hidden = true;
  }

  addToast(text: string, tone: ToastTone = 'info', durationMs = 2600): void {
    if (!text) return;
    const el = make('div', `wg-toast wg-toast--${tone}`, this.toastsEl);
    el.textContent = text;
    this.toasts.push({ el, remaining: Math.max(400, durationMs) / 1000 });
    while (this.toasts.length > 3) {
      const oldest = this.toasts.shift();
      oldest?.el.remove();
    }
  }

  /** Blendet Missionsanzeige, Tutorial, Treffermarker und Schadensanzeigen aus (Neustart). */
  resetTransient(): void {
    this.hideTutorial();
    this.hideCareerHint();
    this.lastMissionKey = '';
    this.bannerQueue = [];
    this.activeBanner = null;
    this.missionEl.hidden = true;
    this.hitRemaining = 0;
    if (this.lastHitActive) {
      this.lastHitActive = false;
      this.hitmarkerEl.classList.remove('is-active');
    }
    this.damageFlash = 0;
    this.damageArrowRemaining = 0;
    this.vignetteEl.style.opacity = '0';
    this.lastVignetteOpacity = 0;
    if (this.lastArrowVisible) {
      this.lastArrowVisible = false;
      this.damageArrowEl.classList.remove('is-visible');
    }
    for (const toast of this.toasts) toast.el.remove();
    this.toasts.length = 0;
    this.hideOutcome();
    this.setCover(false, 0, false);
    this.setOxygen(100, 100, false, false);
    this.setWaterOverlay(false, -1);
  }

  /** Zeigt das grosse "Wasted"/"Busted"-Overlay (GTA-Stil). */
  showOutcome(kind: 'wasted' | 'busted', subtitle: string): void {
    this.outcomeEl.classList.remove('is-wasted', 'is-busted', 'is-visible');
    // Reflow erzwingen, damit die Animation bei schnell aufeinanderfolgenden Ausloesungen neu startet.
    void this.outcomeEl.offsetWidth;
    this.outcomeEl.classList.add(`is-${kind}`, 'is-visible');
    this.outcomeTitleEl.textContent = kind === 'busted' ? 'BUSTED' : 'WASTED';
    this.outcomeSubEl.textContent = subtitle;
    this.outcomeTimer = 2.8;
  }

  private hideOutcome(): void {
    this.outcomeTimer = 0;
    this.outcomeEl.classList.remove('is-visible');
  }

  /** Übernimmt Spieler-, Waffen- und Fahndungswerte aus einem Spielstand (Start/Weiter/Neustart). */
  applySaveState(state: GameSave): void {
    const owned = state.equipment?.owned ?? [];
    const cap = owned.includes('vest2') ? 150 : owned.includes('vest') ? 100 : 100;
    this.setStats(state.player.health, state.player.armor, state.player.cash, state.player.medkits ?? 0, cap);
    this.setStamina(state.player.stamina);
    const active = state.weapons.active;
    const slot = state.weapons.slots[active];
    this.setWeapon(active, slot?.magazine ?? 0, slot?.reserve ?? 0);
    this.lastWantedKey = '';
    // Spielstand speichert Hitze 0..1, setWanted erwartet wie das Event 0..100.
    this.setWanted(state.wanted.level, state.wanted.heat * 100, state.wanted.inPursuit);
  }

  setAiming(aiming: boolean): void {
    if (this.lastAiming === aiming) return;
    this.lastAiming = aiming;
    this.crosshairEl.classList.toggle('is-visible', aiming);
  }

  /** Deckungsanzeige: aktiv, Anlehnseite (-1 links, +1 rechts) und blindes Feuern. */
  setCover(inCover: boolean, lean = 0, blindFire = false): void {
    const side = lean > 0.25 ? 1 : lean < -0.25 ? -1 : 0;
    const key = inCover ? `${side}|${blindFire ? 1 : 0}` : 'off';
    if (key === this.lastCoverKey) return;
    this.lastCoverKey = key;
    this.coverEl.classList.toggle('is-active', inCover);
    this.coverEl.classList.toggle('is-blind', inCover && blindFire);
    this.coverTextEl.textContent = !inCover ? 'IN DECKUNG' : blindFire ? 'DECKUNG · BLIND' : 'IN DECKUNG';
    this.coverArrowL.classList.toggle('is-hot', side < 0);
    this.coverArrowR.classList.toggle('is-hot', side > 0);
    this.coverArrowL.style.opacity = side < 0 ? '1' : side > 0 ? '0.25' : '0.55';
    this.coverArrowR.style.opacity = side > 0 ? '1' : side < 0 ? '0.25' : '0.55';
  }

  /** Sauerstoffanzeige: sichtbar beim Schwimmen/Tauchen. */
  setOxygen(oxygen: number, max: number, visible: boolean, underwater = false): void {
    if (visible !== this.oxygenVisible) {
      this.oxygenVisible = visible;
      this.oxygenEl.hidden = !visible;
    }
    if (!visible) return;
    const safeMax = Math.max(1, max);
    const pct = Math.round(Math.max(0, Math.min(1, oxygen / safeMax)) * 100);
    const low = underwater && pct <= 25;
    if (pct !== this.lastOxygenPct) {
      this.lastOxygenPct = pct;
      this.oxygenFill.style.width = `${pct}%`;
      this.oxygenValue.textContent = String(Math.round(Math.max(0, oxygen)));
    }
    if (low !== this.lastOxygenLow) {
      this.lastOxygenLow = low;
      this.oxygenEl.classList.toggle('is-low', low);
    }
  }

  /** Unterwasser-Filter und Wasserlinie (Bildschirm-Y 0..1, -1 = aus). */
  setWaterOverlay(underwater: boolean, lineY: number): void {
    if (underwater !== this.lastUnderwater) {
      this.lastUnderwater = underwater;
      this.waterOverlayEl.classList.toggle('is-underwater', underwater);
    }
    const showLine = !underwater && lineY >= 0 && lineY <= 1;
    const pct = showLine ? Math.round(lineY * 1000) / 10 : -1;
    if (pct !== this.lastWaterLinePct) {
      this.lastWaterLinePct = pct;
      if (showLine) this.waterLineEl.style.top = `${pct}%`;
      this.waterLineEl.classList.toggle('is-visible', showLine);
    }
  }

  /** Wird vom Spiel (z. B. Fahrzeugmodul) im HUD-Takt aufgerufen. */
  setTelemetry(inVehicle: boolean, speedKmh: number, gear: number, nitro: number): void {
    if (this.lastInVehicle !== inVehicle) {
      this.lastInVehicle = inVehicle;
      this.vehicleEl.hidden = !inVehicle;
      this.minimap.setInVehicle(inVehicle);
      if (!inVehicle) {
        this.pedalRow.hidden = true;
        this.pedalVisible = false;
        this.lastPedalPct = -1;
        this.vehicleActionEl.hidden = true;
        this.lastActionKey = '';
      }
    }
    if (!inVehicle) return;
    const speed = Math.round(speedKmh);
    if (speed !== this.lastSpeed) {
      this.lastSpeed = speed;
      this.speedEl.textContent = String(Math.max(0, speed));
    }
    if (gear !== this.lastGear) {
      this.lastGear = gear;
      this.gearEl.textContent = `Gang ${gear > 0 ? gear : 'R'}`;
    }
    const nitroPct = Math.round(Math.max(0, Math.min(1, nitro)) * 100);
    if (nitroPct !== this.lastNitro) {
      this.lastNitro = nitroPct;
      this.nitroFill.style.width = `${nitroPct}%`;
    }
  }

  /** Zusatzanzeigen für neue Fahrzeugarten (Fahrrad-Ausdauer, Sonderfunktion). */
  setVehicleExtra(extra: { pedalStamina: number | null; actionLabel: string; actionActive: boolean } | null): void {
    if (!extra) {
      if (this.pedalVisible) {
        this.pedalVisible = false;
        this.pedalRow.hidden = true;
      }
      if (this.lastActionKey !== '') {
        this.lastActionKey = '';
        this.vehicleActionEl.hidden = true;
      }
      return;
    }
    const hasPedal = extra.pedalStamina !== null;
    if (hasPedal !== this.pedalVisible) {
      this.pedalVisible = hasPedal;
      this.pedalRow.hidden = !hasPedal;
      this.lastPedalPct = -1;
    }
    if (hasPedal) {
      const pct = Math.round(Math.max(0, Math.min(1, extra.pedalStamina ?? 0)) * 100);
      if (pct !== this.lastPedalPct) {
        this.lastPedalPct = pct;
        this.pedalFill.style.width = `${pct}%`;
        this.pedalValue.textContent = String(pct);
        this.pedalRow.classList.toggle('is-low', pct <= 30);
      }
    }
    const label = extra.actionLabel.trim();
    const key = label ? `${label}|${extra.actionActive ? 'on' : 'off'}` : '';
    if (key !== this.lastActionKey) {
      this.lastActionKey = key;
      this.vehicleActionEl.hidden = label.length === 0;
      if (label) {
        this.vehicleActionEl.textContent = `[X] ${label}${extra.actionActive ? ' · aktiv' : ''}`;
      }
    }
  }

  /** Statusanzeige beim Mitfahren in der U-Bahn (null = ausblenden). */
  setTrainInfo(text: string | null): void {
    const value = text ?? '';
    if (value === this.lastTrainText) return;
    this.lastTrainText = value;
    this.trainEl.hidden = value.length === 0;
    if (value) this.trainEl.textContent = value;
  }

  setPlayerPose(x: number, z: number, heading: number): void {
    this.playerX = x;
    this.playerZ = z;
    this.playerHeading = heading;
    this.minimap.setPlayer(x, z, heading);
  }

  setMissionTarget(x: number, z: number, active = true): void {
    this.minimap.setTarget(x, z, active);
    this.bigMapTarget.x = x;
    this.bigMapTarget.z = z;
    this.bigMapTarget.active = active;
    if (this.bigMap.isOpen()) this.bigMap.setTarget(x, z, active);
  }

  clearMissionTarget(): void {
    this.minimap.setTarget(0, 0, false);
    this.bigMapTarget.active = false;
    if (this.bigMap.isOpen()) this.bigMap.setTarget(0, 0, false);
  }

  setMinimapData(data: MinimapData | null): void {
    this.minimap.setData(data);
    this.bigMap.setData(data);
  }

  /** Sichtkegel der Polizei auf der Minimap. */
  setPoliceSight(cones: readonly MinimapSightCone[]): void {
    this.minimap.setSightCones(cones);
  }

  /** Navi-Panel (Entfernung, Fahrtzeit, nächste Abbiegung) aktualisieren. */
  setNavigation(state: NaviHudState | null): void {
    if (!state) {
      if (this.lastNaviKey !== '') {
        this.lastNaviKey = '';
        this.naviEl.hidden = true;
      }
      return;
    }
    const distText = `Ziel: ${formatDistance(state.distanceM)}`;
    const eta =
      state.requiresVehicle ? formatEta(state.durationSec) : formatWalkEta(state.walkSec) || formatEta(state.durationSec);
    const turnText = state.instruction.text;
    const key = `${state.label}|${distText}|${turnText}|${eta}|${state.instruction.direction}`;
    if (key === this.lastNaviKey) return;
    this.lastNaviKey = key;
    this.naviEl.hidden = false;
    this.naviEl.dataset.direction = state.instruction.direction;
    this.naviEl.title = state.label;
    const teleportLabel = state.hasMissionStart ? 'Zum Missionsstart' : 'Zum Start';
    if (teleportLabel !== this.lastTeleportLabel) {
      this.lastTeleportLabel = teleportLabel;
      this.naviTeleportBtn.innerHTML = `${teleportLabel} <span class="wg-navi__key">[T]</span>`;
    }
    this.naviDistEl.textContent = distText;
    this.naviTurnEl.textContent = `${turnText} · ${eta}`;
    const rotations: Record<NaviHudState['instruction']['direction'], number> = {
      geradeaus: 0,
      links: -90,
      rechts: 90,
      wenden: 180,
      ziel: 0,
    };
    this.naviArrowEl.style.transform = `rotate(${rotations[state.instruction.direction]}deg)`;
    this.naviArrowEl.classList.toggle('is-arrived', state.instruction.direction === 'ziel');
  }

  /** Route auf Minimap und großer Karte zeichnen. */
  setNaviRoute(points: readonly { x: number; z: number }[] | null): void {
    this.minimap.setRoute(points);
    this.bigMap.setRoute(points);
  }

  /** Ungelesene Handy-Nachrichten als Badge am Handy-Knopf zeigen. */
  /** Nebenjobs, Rennen und Heist: Startorte und aktives Ziel auf Minimap + großer Karte. */
  setJobMarkers(markers: readonly import('./mapFilters').JobMapMarker[]): void {
    this.minimap.setJobMarkers(markers);
    this.bigMap.setJobMarkers(markers);
  }

  setJobTarget(x: number, z: number, active: boolean, color = '#5cffa8'): void {
    this.minimap.setJobTarget(x, z, active, color);
    this.bigMap.setJobTarget(x, z, active, color);
  }

  /** Stadtleben: Stunt-Rampen/Event-Orte und aktives Event-Ziel auf Minimap + großer Karte. */
  setCityLifeMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.minimap.setCityLifeMarkers(markers);
    this.bigMap.setCityLifeMarkers(markers);
  }

  /** Freizeit-Orte (v7.9): gleiche Marker auf Minimap und großer Karte. */
  setLeisureMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.minimap.setLeisureMarkers(markers);
    this.bigMap.setLeisureMarkers(markers);
  }

  /** Turniere (v9.6): gleiche Marker auf Minimap und großer Karte. */
  setTournamentMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.minimap.setTournamentMarkers(markers);
    this.bigMap.setTournamentMarkers(markers);
  }

  setCityLifeTarget(x: number, z: number, active: boolean, color = '#ff5a5a'): void {
    this.minimap.setCityLifeTarget(x, z, active, color);
    this.bigMap.setCityLifeTarget(x, z, active, color);
  }

  /** Banden & Reviere: farbige Zonen, Treffpunkte und aktives Ziel auf Minimap + großer Karte. */
  setGangTerritories(zones: readonly { x: number; z: number; radius: number; color: string }[]): void {
    this.minimap.setGangTerritories(zones);
    this.bigMap.setGangTerritories(zones);
  }

  setGangMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.minimap.setGangMarkers(markers);
    this.bigMap.setGangMarkers(markers);
  }

  /** Multiplayer: Positionen anderer Spieler auf Minimap und großer Karte. */
  setMultiplayerMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.minimap.setMultiplayerMarkers(markers);
    this.bigMap.setMultiplayerMarkers(markers);
  }

  setGangTarget(x: number, z: number, active: boolean, color = '#ff8a3d'): void {
    this.minimap.setGangTarget(x, z, active, color);
    this.bigMap.setGangTarget(x, z, active, color);
  }

  /** Weihnachten: Markt, Geschenke, Glöckchen und aktives Ziel auf Minimap + großer Karte (ab v3.6). */
  setChristmasMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.minimap.setChristmasMarkers(markers);
    this.bigMap.setChristmasMarkers(markers);
  }

  setChristmasTarget(x: number, z: number, active: boolean, color = '#ffd23f'): void {
    this.minimap.setChristmasTarget(x, z, active, color);
    this.bigMap.setChristmasTarget(x, z, active, color);
  }

  setPhoneBadge(count: number): void {
    const safe = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
    this.phoneBadgeEl.hidden = safe === 0;
    this.phoneBadgeEl.textContent = safe > 99 ? '99+' : String(safe);
    const button = this.phoneBadgeEl.parentElement;
    if (button) {
      button.setAttribute(
        'aria-label',
        safe > 0 ? `Handy öffnen, ${safe} neue Nachricht${safe === 1 ? '' : 'en'}` : 'Handy öffnen',
      );
    }
  }

  /** Teleport-Knopf nur im Story-Modus zeigen. */
  setTeleportAvailable(visible: boolean): void {
    if (visible === this.naviTeleportAvailable) return;
    this.naviTeleportAvailable = visible;
    this.naviTeleportBtn.hidden = !visible;
  }

  /** Kurze helle Überblendung nach einem Teleport. */
  playTeleportFade(): void {
    this.teleportFlashTimer = 0.55;
    this.teleportFadeEl.classList.remove('is-active');
    // Reflow erzwingen, damit die Animation erneut startet.
    void this.teleportFadeEl.offsetWidth;
    this.teleportFadeEl.classList.add('is-active');
  }

  isBigMapOpen(): boolean {
    return this.bigMap.isOpen();
  }

  openBigMap(): void {
    this.bigMap.setPlayer(this.playerX, this.playerZ, this.playerHeading, this.lastInVehicle === true);
    this.bigMap.setTarget(this.bigMapTarget.x, this.bigMapTarget.z, this.bigMapTarget.active);
    this.bigMap.setWanted(this.wantedLevel, this.wantedHeatNorm, this.wantedPursuit);
    this.bigMap.openMap();
  }

  closeBigMap(): void {
    this.bigMap.close();
  }

  toggleBigMap(): void {
    if (this.bigMap.isOpen()) this.closeBigMap();
    else this.openBigMap();
  }

  setMinimapProvider(provider: MinimapDataProvider | null): void {
    this.minimap.setProvider(provider);
  }

  /** Pro Frame aufgerufen (nur Timer/Animation; DOM nur bei Änderung). */
  update(dt: number, nowMs: number): void {
    if (this.disposed) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;

    // Tutorial-Timer (nur Hilfe-Hinweis; Schritt-Banner bleiben bis zur Aktion stehen)
    if (this.tutorialMode === 'help' && this.tutorialRemaining > 0) {
      this.tutorialRemaining -= safeDt;
      if (this.tutorialRemaining <= 0) this.hideTutorial();
    }

    // Erfolgs-Hinweis: läuft nur, solange das nächste Banner nicht gedrängt wird.
    if (this.careerHintRemaining > 0) {
      this.careerHintRemaining -= safeDt;
      if (this.careerHintRemaining <= 0) this.showNextCareerHint();
    }

    // Missions-Banner: immer nur EIN Banner, der Rest wartet in der Warteschlange.
    if (this.activeBanner) {
      this.activeBanner.remaining -= safeDt;
      if (this.activeBanner.remaining <= 0) {
        this.activeBanner = null;
        this.showNextBanner();
      }
    }

    // Wasted/Busted-Overlay
    if (this.outcomeTimer > 0) {
      this.outcomeTimer -= safeDt;
      if (this.outcomeTimer <= 0) this.hideOutcome();
    }

    // Toasts
    if (this.toasts.length > 0) {
      for (let i = this.toasts.length - 1; i >= 0; i -= 1) {
        const toast = this.toasts[i]!;
        toast.remaining -= safeDt;
        if (toast.remaining <= 0) {
          toast.el.remove();
          this.toasts.splice(i, 1);
        } else if (toast.remaining < 0.35) {
          toast.el.style.opacity = String(Math.max(0, toast.remaining / 0.35));
        }
      }
    }

    // Treffermarker
    if (this.hitRemaining > 0) {
      this.hitRemaining -= safeDt;
      if (this.hitRemaining <= 0 && this.lastHitActive) {
        this.lastHitActive = false;
        this.hitmarkerEl.classList.remove('is-active');
      }
    }

    // Nachladebalken: läuft über die Nachladezeit, dann ausblenden.
    if (this.reloadRemaining > 0) {
      this.reloadRemaining = Math.max(0, this.reloadRemaining - safeDt);
      if (this.reloadRemaining <= 0 && this.reloadingNow) {
        this.reloadingNow = false;
        this.reloadEl.classList.remove('is-active');
      }
    }

    // Schadens-Vignette + Richtungspfeil
    if (this.damageFlash > 0 || this.damageArrowRemaining > 0) {
      if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - safeDt * 1.7);
      if (this.damageArrowRemaining > 0) {
        this.damageArrowRemaining = Math.max(0, this.damageArrowRemaining - safeDt);
      }
      const opacity = Math.round(Math.min(1, this.damageFlash) * 25) / 25;
      if (opacity !== this.lastVignetteOpacity) {
        this.lastVignetteOpacity = opacity;
        this.vignetteEl.style.opacity = String(opacity);
      }
      const arrowVisible = this.damageArrowRemaining > 0.05 && this.damageFlash > 0.08;
      if (arrowVisible !== this.lastArrowVisible) {
        this.lastArrowVisible = arrowVisible;
        this.damageArrowEl.classList.toggle('is-visible', arrowVisible);
      }
      if (arrowVisible) {
        const angle = Math.round(this.arrowRelAngle * 100) / 100;
        if (angle !== this.lastArrowAngle) {
          this.lastArrowAngle = angle;
          this.damageArrowEl.style.transform = `translate(-50%, -50%) rotate(${angle}rad)`;
        }
      }
    }

    if (this.teleportFlashTimer > 0) {
      this.teleportFlashTimer = Math.max(0, this.teleportFlashTimer - safeDt);
      if (this.teleportFlashTimer <= 0) this.teleportFadeEl.classList.remove('is-active');
    }

    this.minimap.draw(nowMs);
    if (this.bigMap.isOpen()) {
      this.bigMap.setPlayer(this.playerX, this.playerZ, this.playerHeading, this.lastInVehicle === true);
      this.bigMap.update(nowMs);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    for (const toast of this.toasts) toast.el.remove();
    this.toasts.length = 0;
    this.minimap.dispose();
    this.bigMap.dispose();
    this.root.remove();
  }

  // ------------------------------------------------------------ Events

  private wireEvents(): void {
    const bus = this.bus;

    this.unsubscribers.push(
      bus.on('onPlayerStatsChange', ({ health, armor, maxArmor, stamina, cash, medkits }) => {
        this.setStats(
          health,
          armor,
          cash,
          medkits ?? (this.lastMedkits >= 0 ? this.lastMedkits : 0),
          maxArmor ?? this.lastArmorMax,
        );
        this.setStamina(stamina);
      }),
    );

    this.unsubscribers.push(
      bus.on('onWeaponChange', ({ weaponId, ammoInMagazine, reserveAmmo }) => {
        this.setWeapon(weaponId, ammoInMagazine, reserveAmmo);
      }),
    );

    this.unsubscribers.push(
      bus.on('onWeaponFire', ({ weaponId, ammoInMagazine, hit }) => {
        if (weaponId !== 'fists') {
          this.setWeapon(weaponId, ammoInMagazine, this.lastReserve);
        }
        if (hit) this.showHitmarker();
      }),
    );

    this.unsubscribers.push(
      bus.on('onWantedChange', ({ level, heat, inPursuit }) => {
        this.setWanted(level, heat, inPursuit);
      }),
    );

    this.unsubscribers.push(
      bus.on('onWantedOutcome', ({ outcome, fine }) => {
        if (outcome === 'busted') {
          this.showOutcome('busted', fine > 0 ? `Polizeiwache · Strafe -$${Math.round(fine)}` : 'Polizeiwache');
          this.addToast(TOAST_TEXTS.busted, 'danger', 2600);
        } else {
          this.showOutcome('wasted', fine > 0 ? `Krankenhaus · -$${Math.round(fine)}` : 'Krankenhaus');
          const text = fine > 0 ? `${TOAST_TEXTS.wasted} · -$${Math.round(fine)}` : TOAST_TEXTS.wasted;
          this.addToast(text, 'warning', 2600);
        }
      }),
    );

    this.unsubscribers.push(
      bus.on('onMissionUpdate', (payload) => {
        this.handleMission(payload);
      }),
    );

    this.unsubscribers.push(
      bus.on('onNotification', ({ text, tone, durationMs }) => {
        this.addToast(text, tone, durationMs ?? 2600);
      }),
    );

    this.unsubscribers.push(
      bus.on('onPickup', ({ kind, amount, label }) => {
        const text = kind === 'cash' && amount > 0 ? `${label || 'Bargeld'} +$${Math.round(amount)}` : label;
        if (text) this.addToast(text, 'success', 2000);
      }),
    );

    this.unsubscribers.push(
      bus.on('onDamage', (payload) => {
        if (payload.targetKind !== 'player') return;
        this.triggerDamage(payload.amount, payload.position.x, payload.position.z);
      }),
    );

    this.unsubscribers.push(
      bus.on('onReload', ({ reloading, durationSec }) => {
        this.reloadingNow = reloading;
        if (reloading) {
          const duration = Math.max(0.1, Number.isFinite(durationSec) ? durationSec : 1);
          this.reloadRemaining = duration + 0.15;
          this.reloadEl.style.setProperty('--wg-reload-dur', `${duration.toFixed(2)}s`);
          this.reloadEl.classList.remove('is-active');
          // Reflow erzwingen, damit die Animation neu startet.
          void this.reloadEl.offsetWidth;
          this.reloadEl.classList.add('is-active');
        } else {
          this.reloadRemaining = Math.min(this.reloadRemaining, 0.12);
        }
      }),
    );

    this.unsubscribers.push(
      bus.on('onVehicleEnter', () => {
        this.lastInVehicle = null;
        this.setTelemetry(true, 0, 1, 0);
      }),
    );

    this.unsubscribers.push(
      bus.on('onVehicleExit', () => {
        this.lastInVehicle = null;
        this.setTelemetry(false, 0, 0, 0);
      }),
    );
  }

  private applyInitialState(): void {
    this.cashEl.textContent = formatCash(0);
    this.healthFill.style.width = '100%';
    this.healthValue.textContent = '100';
    this.armorFill.style.width = '0%';
    this.armorValue.textContent = '0';
    this.medkitCountEl.textContent = '0';
    this.wantedHeatFill.style.width = '0%';
    for (const star of this.wantedStarEls) star.classList.remove('is-active');
    this.wantedEl.classList.remove('is-pursuit');
  }

  private setStats(health: number, armor: number, cash: number, medkits = this.lastMedkits, armorMax = this.lastArmorMax): void {
    const h = Math.round(Math.max(0, Math.min(100, health)));
    const cap = Number.isFinite(armorMax) && armorMax > 0 ? Math.round(armorMax) : 100;
    const a = Math.round(Math.max(0, Math.min(cap, armor)));
    const m = Math.round(Math.max(0, Number.isFinite(medkits) ? medkits : 0));
    const c = Math.round(cash);
    if (c !== this.lastCash) {
      this.lastCash = c;
      this.cashEl.textContent = formatCash(c);
    }
    if (h !== this.lastHealth) {
      this.lastHealth = h;
      this.healthFill.style.width = `${h}%`;
      this.healthValue.textContent = String(h);
      this.healthFill.parentElement?.classList.toggle('is-low', h <= 25);
    }
    if (a !== this.lastArmor || cap !== this.lastArmorMax) {
      this.lastArmor = a;
      this.lastArmorMax = cap;
      this.armorFill.style.width = `${Math.round((a / cap) * 100)}%`;
      this.armorValue.textContent = a <= 0 ? '0' : `${a}`;
      this.armorValue.title = `${a} / ${cap}`;
      this.armorFill.parentElement?.classList.toggle('is-broken', a <= 0);
      this.armorFill.parentElement?.parentElement?.classList.toggle('is-broken', a <= 0);
    }
    if (m !== this.lastMedkits) {
      this.lastMedkits = m;
      this.medkitCountEl.textContent = String(m);
      this.medkitEl.classList.toggle('is-empty', m <= 0);
    }
  }

  private setStamina(stamina: number): void {
    const s = Math.round(Math.max(0, Math.min(100, Number.isFinite(stamina) ? stamina : 100)));
    if (s === this.lastStamina) return;
    this.lastStamina = s;
    const visible = s < 100;
    if (this.staminaRow.hidden === visible) this.staminaRow.hidden = !visible;
    this.staminaFill.style.width = `${s}%`;
    this.staminaValue.textContent = String(s);
    this.staminaRow.classList.toggle('is-low', s <= 20);
  }

  private setWeapon(weaponId: keyof typeof WEAPON_LABELS, magazine: number, reserve: number): void {
    const name = WEAPON_LABELS[weaponId] ?? weaponId;
    if (name !== this.lastWeapon) {
      this.lastWeapon = name;
      this.weaponNameEl.textContent = name;
    }
    if (weaponId !== 'fists') this.lastReserve = reserve;
    const def = WEAPONS[weaponId];
    const melee = def?.kind === 'melee';
    const throwable = def?.kind === 'throwable';
    const key = melee ? weaponId : `${magazine}/${reserve}`;
    if (key !== this.lastAmmoKey) {
      this.lastAmmoKey = key;
      if (melee) {
        this.ammoMagEl.textContent = '∞';
        this.ammoReserveEl.textContent = '';
      } else if (throwable) {
        this.ammoMagEl.textContent = String(Math.max(0, reserve));
        this.ammoReserveEl.textContent = 'Stk';
      } else {
        this.ammoMagEl.textContent = String(Math.max(0, magazine));
        this.ammoReserveEl.textContent = `/ ${Math.max(0, reserve)}`;
      }
    }
  }

  private setWanted(level: number, heat: number, inPursuit: boolean): void {
    const lvl = Math.round(Math.max(0, Math.min(5, level)));
    // WantedSystem/Event liefern Hitze 0..100; für Anzeige und Minimap auf 0..1 normalisieren.
    const heatNorm = heatToSave(heat);
    const heatPct = Math.round(Math.max(0, Math.min(1, heatNorm)) * 100);
    const key = `${lvl}|${heatPct}|${inPursuit ? 1 : 0}`;
    if (key === this.lastWantedKey) return;
    this.lastWantedKey = key;
    for (let i = 0; i < this.wantedStarEls.length; i += 1) {
      this.wantedStarEls[i]!.classList.toggle('is-active', i < lvl);
    }
    this.wantedHeatFill.style.width = `${heatPct}%`;
    this.wantedEl.classList.toggle('is-pursuit', inPursuit);
    this.wantedEl.classList.toggle('is-active', lvl > 0);
    this.wantedLevel = lvl;
    this.wantedHeatNorm = heatNorm;
    this.wantedPursuit = inPursuit;
    this.minimap.setWanted(lvl, heatNorm, inPursuit);
    this.bigMap.setWanted(lvl, heatNorm, inPursuit);
  }

  private handleMission(payload: WebGtaEvents['onMissionUpdate']): void {
    const { missionId, status, checkpointIndex, checkpointTotal, timeLeftSec, message } = payload;
    if (status === 'started' || status === 'checkpoint') {
      const label = MISSION_STATUS_LABELS[status] ?? 'Mission';
      const title = status === 'started' ? 'MISSION' : `MISSION · ${label.toUpperCase()}`;
      const progress =
        checkpointTotal > 0 ? Math.max(0, Math.min(1, checkpointIndex / checkpointTotal)) : 0;
      const timer = timeLeftSec !== null ? formatTimer(timeLeftSec) : '';
      const key = `${missionId}|${status}|${checkpointIndex}|${checkpointTotal}|${timer}|${message}`;
      if (key === this.lastMissionKey) return;
      this.lastMissionKey = key;
      const banner: MissionBanner = {
        missionId,
        title,
        msg: message || missionId,
        timer,
        timerLow: timeLeftSec !== null && timeLeftSec <= 10,
        progress,
        duration: status === 'started' ? 3.6 : 2.6,
      };
      // Gleiche Mission aktualisiert das laufende Banner, alles andere wird eingereiht.
      if (this.activeBanner && this.activeBanner.missionId === missionId) {
        const remaining = Math.max(this.activeBanner.remaining, banner.duration);
        this.activeBanner = { ...banner, remaining };
        this.renderBanner(this.activeBanner);
        return;
      }
      const queuedIndex = this.bannerQueue.findIndex((entry) => entry.missionId === missionId);
      if (queuedIndex >= 0) this.bannerQueue[queuedIndex] = banner;
      else {
        this.bannerQueue.push(banner);
        if (this.bannerQueue.length > 4) this.bannerQueue.shift();
      }
      if (!this.activeBanner) this.showNextBanner();
      return;
    }
    // completed / failed / cancelled
    this.lastMissionKey = '';
    this.bannerQueue = this.bannerQueue.filter((entry) => entry.missionId !== missionId);
    if (this.activeBanner?.missionId === missionId) {
      this.activeBanner = null;
      this.missionEl.hidden = true;
      this.showNextBanner();
    }
    if (status === 'completed') {
      this.addToast(message ? `${TOAST_TEXTS.missionCompleted}: ${message}` : TOAST_TEXTS.missionCompleted, 'success', 3200);
    } else if (status === 'failed') {
      this.addToast(message ? `${TOAST_TEXTS.missionFailed}: ${message}` : TOAST_TEXTS.missionFailed, 'danger', 3200);
    }
  }

  private showNextBanner(): void {
    const next = this.bannerQueue.shift();
    if (!next) {
      this.missionEl.hidden = true;
      return;
    }
    this.activeBanner = { ...next, remaining: next.duration };
    this.renderBanner(this.activeBanner);
  }

  private renderBanner(banner: MissionBanner): void {
    this.missionEl.hidden = false;
    this.missionTitleEl.textContent = banner.title;
    this.missionMsgEl.textContent = banner.msg;
    this.missionTimerEl.textContent = banner.timer;
    this.missionTimerEl.hidden = banner.timer === '';
    this.missionTimerEl.classList.toggle('is-low', banner.timerLow);
    this.missionProgressFill.style.width = `${Math.round(banner.progress * 100)}%`;
  }

  private showHitmarker(): void {
    this.hitRemaining = 0.2;
    if (!this.lastHitActive) {
      this.lastHitActive = true;
      this.hitmarkerEl.classList.add('is-active');
    }
  }

  private triggerDamage(amount: number, sourceX: number, sourceZ: number): void {
    const strength = damageFlashStrength(amount);
    this.damageFlash = Math.max(this.damageFlash, strength);
    this.damageArrowRemaining = 1.3;
    const rel = relativeDamageAngle(sourceX, sourceZ, this.playerX, this.playerZ, this.playerHeading);
    if (rel !== null) this.arrowRelAngle = rel;
    // Sofort sichtbar machen, auch wenn update erst im nächsten Frame läuft.
    this.vignetteEl.style.opacity = String(strength);
    this.lastVignetteOpacity = Math.round(strength * 25) / 25;
    if (!this.lastArrowVisible) {
      this.lastArrowVisible = true;
      this.damageArrowEl.classList.add('is-visible');
    }
    this.damageArrowEl.style.transform = `translate(-50%, -50%) rotate(${this.arrowRelAngle}rad)`;
    this.lastArrowAngle = Math.round(this.arrowRelAngle * 100) / 100;
  }
}
