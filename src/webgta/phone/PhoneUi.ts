import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type {
  CarCameraMode,
  CrouchMode,
  GameSave,
  LookSensitivity,
  SaveManager,
} from '../save/SaveManager';
import type { MinimapData } from '../ui/minimapData';
import { Minimap } from '../ui/Minimap';
import { TRAIN_MAP_STATIONS } from '../train/trainMap';
import { MapTools } from '../ui/mapTools';
import { loadMapFilters, type MapFilterId, type MapSearchEntry } from '../ui/mapFilters';
import { BUSINESS_ORDER, businessDoor } from '../business/businessData';
import { RACE_TRACK_DEFS, RACE_TRACK_ORDER } from '../races/raceData';
import { CHRISTMAS_ITEMS, CHRISTMAS_MARKET, CHRISTMAS_VILLAGE } from '../christmas/christmasData';
import { SHOPS } from '../gameplay/shopData';
import { SAFEHOUSES } from '../gameplay/safehouseData';
import { INTERIORS } from '../gameplay/interiorData';
import { NPCS, getNpcById } from '../npc/npcData';
import { renderCareerPhoneApp } from '../career/CareerUi';
import { renderDailyPhoneApp } from '../daily/dailyPhoneUi';
import { renderHomePhoneApp, type HomePhoneAction, type HomePhoneResult } from '../gameplay/homeLifePhoneUi';
import { renderBankPhoneApp, type BankPhoneAction, type BankPhoneResult } from '../bank/bankPhoneUi';
import { renderCrashLogPhoneApp } from '../stability/crashLogPhoneUi';
import { renderArmoryPhoneApp } from '../player/armoryPhoneUi';
import type { CollectionMapArea } from '../collections/collectionData';
import { searchRadiusForLevel } from '../police/gtaSearch';
import { VEHICLE_SPECS } from '../vehicle/vehicleData';
import { MISSION_DEFS, MISSION_ORDER, isMissionId } from '../missions/types';
import { STORY_CHAPTERS } from '../story/storyData';
import { isStoryMissionId } from '../story/missions/storyMissionsData';
import { isLandMissionId } from '../landstory/landStoryData';
import type { MinigamePhoneItem } from '../minigames/minigamesData';
import type { LeisurePhoneModel } from '../leisure/leisureData';
import type { LandMissionId } from '../landstory/landStoryTypes';
import {
  GANGS,
  INCOME_PER_TERRITORY,
  RESPECT_FRIENDLY,
  RESPECT_HOSTILE,
  RESPECT_MAX,
  RESPECT_MIN,
  STANCE_LABELS,
  TERRITORIES,
  TERRITORY_IDS,
  type GangId,
  type GangStance,
} from '../gangs/gangData';
import {
  PHONE_APPS,
  type PhoneAppDef,
  PHONE_CALL_CHARACTERS,
  PHONE_STORY_CONTACTS,
  addPhoneCallRecord,
  addPhoneNote,
  addPhonePhoto,
  advancePhoneCall,
  callHintsFor,
  deletePhoneNote,
  deletePhonePhoto,
  endPhoneCall,
  getCallerDef,
  isGameKeyBlockedWhilePhoneOpen,
  phoneCallDurationSec,
  phoneSmsOptions,
  sendPhoneSms,
  setPhoneRadio,
  startPhoneCall,
  validateBankTransfer,
  ensureLandContact,
  landMissionCompletedScripts,
  landMissionStartedScripts,
  landStoryPhoneModel,
  PHONE_CAR_CALL_DELAY_MS,
  PHONE_MAP_SPAN,
  addPhoneContact,
  addPhoneMessage,
  addPhoneTransaction,
  answerPhoneMessage,
  makeWaypointLabel,
  mapTapToWorld,
  markThreadRead,
  missionCompletedScripts,
  missionStartedScripts,
  storyMissionCompletedScripts,
  storyMissionStartedScripts,
  npcContactFromGift,
  npcTipScript,
  safehouseBoughtScript,
  scriptToMessage,
  storyChapterScript,
  unreadCount,
  welcomeScript,
  worldToMapPercent,
  type PhoneAppId,
  type PhoneSave,
  type PhoneContact,
  type PhoneMessage,
  type PhoneTransactionKind,
} from './phoneState';
import { RADIO_STATIONS } from '../audio/RadioAudio';
import type { PhoneCallState } from './phoneState';
import {
  buildPhoneBadges,
  buildPhoneHomePages,
  buildPhoneSearchEntries,
  dismissPhoneNotification,
  isImportantPhoneApp,
  movePhoneApp,
  pinPhoneApp,
  searchPhoneEntries,
  unpinPhoneApp,
  visiblePhoneNotifications,
  type PhoneHomePageId,
  type PhoneNotification,
  type PhoneNotificationInput,
  type PhoneSearchAnchor,
  type PhoneSearchEntry,
} from './phoneHome';
import {
  CLOTHING_ITEM_BY_ID,
  CLOTHING_SLOT_LABELS,
  CLOTHING_SLOT_ORDER,
  HAIR_COLOR_BY_ID,
  HAIR_STYLES,
  HAIR_COLORS,
  applyOutfitSlot,
  clearOutfitSlot,
  currentLook,
  equipClothing,
  saveOutfitSlot,
  type WardrobeLook,
  type WardrobeSave,
} from '../appearance/clothingData';
import './phone.css';

export interface PhoneMapModel {
  playerX: number;
  playerZ: number;
  heading: number;
  inVehicle: boolean;
  targetX: number | null;
  targetZ: number | null;
  missions: Array<{ id: string; title: string; x: number; z: number; done: boolean; active: boolean }>;
  jobs?: Array<{ id: string; title: string; x: number; z: number; color: string; active: boolean; category?: MapFilterId; icon?: string; sublabel?: string }>;
  /** Freizeit-Orte (v7.9) auf der Handy-Karte. */
  leisure?: Pick<LeisurePhoneModel, 'places'>;
  /** Fahndung für Kartenring und Banner (Hitze 0..1). */
  wanted?: { level: number; heat: number; inPursuit: boolean };
}

export interface PhoneJobModel {
  id: string;
  title: string;
  tagline: string;
  category: string;
  status: 'open' | 'active' | 'completed' | 'cooldown';
  rewardLabel: string;
  bestTimeSec: number | null;
  completedCount: number;
}

export interface PhoneActiveJobModel {
  id: string;
  title: string;
  objective: string | null;
  progressText: string;
  progressFrac: number | null;
  timeLeftSec: number | null;
  alarm: boolean;
}

export interface PhoneChapterModel {
  number: number;
  title: string;
  status: 'locked' | 'current' | 'completed';
  /** Abgeschlossen oder freigeschaltet – per Handy wiederholbar. */
  replayable: boolean;
}

export interface PhoneMissionModel {
  activeTitle: string | null;
  activeObjective: string | null;
  progressText: string;
  progressFrac: number | null;
  timeLeftSec: number | null;
  storyActive: boolean;
  storyChapterLabel: string;
  storyTitle: string;
  storyBeatLabel: string;
  storyProgressText: string;
  canTeleport: boolean;
  /** Kapitel 1–6 mit Status (laufend in Karte/Handy sichtbar, abgeschlossene wiederholbar). */
  chapters?: PhoneChapterModel[];
  /** Läuft gerade eine Story-Mission aus Kapitel 4–6? */
  storyMissionActive?: boolean;
  jobs?: PhoneJobModel[];
  activeJob?: PhoneActiveJobModel | null;
  /** Läuft gerade eine Landluft-Mission? */
  landMissionActive?: boolean;
  /** Nebenstory „Landluft“ (Missionen, Status, Freischaltung). */
  landStory?: ReturnType<typeof landStoryPhoneModel>;
  /** Freizeit-Mini-Spiele mit Rekorden (ab v4.4). */
  minigames?: MinigamePhoneItem[];
  /** Freizeit-Orte & Fischsammlung (ab v7.9). */
  leisure?: LeisurePhoneModel;
}

export interface PhoneCarCallResult {
  ok: boolean;
  message: string;
  specName?: string;
  delayMs?: number;
}

/** Handy-App „Polizei“ (ab v8.9): Bußgelder, Verkehrskontrolle, Haftbefehl, Anwalt, Licht. */
export interface PhonePoliceModel {
  wantedLevel: number;
  heat: number;
  warrant: { daysLeft: number; reason: string } | null;
  lawyer: { target: 'warrant' | 'wanted'; readyInSec: number; cost: number } | null;
  lawyerOffer: { target: 'warrant' | 'wanted'; cost: number; label: string } | null;
  fines: Array<{ id: string; reason: string; amount: number; day: number; paid: boolean }>;
  stop: {
    phase: 'pull_over' | 'conversation';
    reason: string;
    dialog: string;
    fine: number;
    canPay: boolean;
  } | null;
  nearCourt: boolean;
  courtCost: number;
  canPayCourt: boolean;
  inVehicle: boolean;
  lightsOn: boolean;
}

export type PhonePoliceAction =
  | { type: 'traffic_pay' }
  | { type: 'traffic_flee' }
  | { type: 'pay_fine'; id: string }
  | { type: 'court_pay' }
  | { type: 'call_lawyer' }
  | { type: 'toggle_lights' };

export interface PhoneGangStatusModel {
  id: GangId;
  name: string;
  shortName: string;
  districtName: string;
  color: string;
  stance: GangStance;
  respect: number;
  outfitLabel: string;
  weaponLabel: string;
  carLabel: string;
  motto: string;
  territories: Array<{ id: string; name: string; owner: 'gang' | 'player' }>;
  /** Nächstes eigenes Revier dieser Bande zahlt in so vielen Sekunden aus (null = keins). */
  incomeInSec: number | null;
}

export interface PhoneGangOfferModel {
  id: string;
  gangId: GangId;
  title: string;
  kindLabel: string;
  tagline: string;
  reward: number;
  timeLimitSec: number;
}

export interface PhoneGangModel {
  gangs: PhoneGangStatusModel[];
  activeContract: {
    id: string;
    title: string;
    gangName: string;
    objective: string;
    progressText: string;
    timeLeftSec: number;
    reward: number;
  } | null;
  offers: PhoneGangOfferModel[];
  incomeTotal: number;
  captures: number;
  contractsDone: number;
  defenseWins: number;
  retaliationEnabled: boolean;
}

export interface PhoneUiOptions {
  root: HTMLElement;
  save: SaveManager;
  bus: EventBus<WebGtaEvents>;
  onClose(): void;
  getMapModel(): PhoneMapModel;
  getMissionModel(): PhoneMissionModel;
  onSetWaypoint(x: number, z: number, label: string): void;
  onClearWaypoint(): void;
  onTeleportToStart(): void;
  onStartJob?(jobId: string): void;
  onCancelJob?(): void;
  /** Kapitel über das Handy wiederholen. */
  onReplayChapter?(chapterIndex: number): void;
  /** Laufende Story-Mission (Kapitel 4–6) abbrechen. */
  onCancelStoryMission?(): void;
  /** Landluft-Mission über das Handy starten (öffnet/schließt das Handy). */
  onStartLandMission?(missionId: LandMissionId): void;
  /** Laufende Landluft-Mission abbrechen. */
  onCancelLandMission?(): void;
  onCallCar(specId: string | null): PhoneCarCallResult;
  onVolume(volume: number): void;
  onSfxVolume?(volume: number): void;
  onAmbienceVolume?(volume: number): void;
  onMusicVolume?(volume: number): void;
  onRadioVolume?(volume: number): void;
  /** Lautstärke echter Stimmen (Story & wichtige NPCs, ab v4.9). */
  onVoiceVolume?(volume: number): void;
  onMusicEnabled?(enabled: boolean): void;
  onLookSensitivity(value: LookSensitivity): void;
  onCarCameraMode(value: CarCameraMode): void;
  onCrouchMode(value: CrouchMode): void;
  onAimAssist(enabled: boolean): void;
  onVibration(enabled: boolean): void;
  onBadgeChange(count: number): void;
  onUiSound?(): void;
  /** Handy-App „Notruf“: 110 Polizei, 112 Feuerwehr/Krankenwagen. */
  onEmergencyCall?(service: 'police' | 'fire' | 'ambulance'): { ok: boolean; reason?: string };
  /** Handy-App „Reviere“ (ab v4.5): Banden, Respekt, Reviere und Aufträge. */
  getGangModel?(): PhoneGangModel;
  onStartGangContract?(offerId: string): boolean;
  onCancelGangContract?(): void;
  /** Einstellungen: Banden-Rache (Rückeroberung) an/aus. */
  onGangRetaliation?(enabled: boolean): void;
  /** Einstellungen: KI-Gespräche (WebLLM/WebGPU) an/aus (ab v4.9). */
  onLlmDialogue?(enabled: boolean): void;
  /** Bank-App: Überweisung an eine Story-Figur (ab v5.3). */
  onTransfer?(recipientId: string, recipientName: string, amount: number): { ok: boolean; message: string } | undefined;
  /** Radio-App: aktueller Sender/Stumm-Zustand und Steuerung (ab v5.3). */
  getRadioState?(): { stationIndex: number; muted: boolean } | null;
  onRadioStation?(index: number): { stationIndex: number; muted: boolean } | void;
  onRadioMuted?(muted: boolean): { stationIndex: number; muted: boolean } | void;
  /** Kamera-App: kleines Foto der Spielszene als Data-URL (ab v5.3). */
  capturePhoto?(): string | null;
  /** Kleiderschrank-App (ab v5.6): Figur im Spiel nach Auswahl neu anziehen. */
  onWardrobeChange?(): void;
  /** Album-App (ab v6.1): Sammlung & Foto-Album rendern. */
  renderCollectionPhone?(): HTMLElement | null;
  /** Adventskalender-App (ab v6.5): 24 Türchen rendern. */
  renderAdventPhone?(): HTMLElement | null;
  /** Feste-App (ab v9.1): Jahreszeiten-Feste und Ankündigung rendern. */
  renderFestivalsPhone?(): HTMLElement | null;
  /** Turniere-App (ab v9.6): Renn-Meisterschaft, Schießwettbewerb, Angel-Turnier, Festwertung. */
  renderTournamentsPhone?(): HTMLElement | null;
  /** Karte (ab v6.1): optionale Sammelansicht (grobe Gebiete) an/aus. */
  isCollectionMapOn?(): boolean;
  onToggleCollectionMap?(): void;
  getCollectionMapAreas?(): CollectionMapArea[];
  /** Handy-App „Polizei“ (ab v8.9): Modell und Touch-Aktionen. */
  getPoliceDailyModel?(): PhonePoliceModel | null;
  onPoliceAction?(action: PhonePoliceAction): { ok: boolean; message?: string } | void;
  /** Handy-App „Wohnung“ (ab v9.3): Miete zahlen, Zuhause wählen, Umzug, Alarmanlage. */
  onHomeAction?(action: HomePhoneAction): HomePhoneResult;
  /** Handy-App „Bank“ (ab v9.9): Konten, Kredit, Immobilien. */
  onBankAction?(action: BankPhoneAction): BankPhoneResult;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const COURT_LABEL = 'Revier 1 – Gericht (Neon Heights)';

export function formatPhoneCash(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  const sign = rounded < 0 ? '-' : '';
  const digits = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}$${digits}`;
}

export function formatPhoneTime(seconds: number): string {
  const safe = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

function formatTime(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return '';
  try {
    return new Date(at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatClock(hours: number): string {
  const safe = Number.isFinite(hours) ? ((hours % 24) + 24) % 24 : 0;
  const h = Math.floor(safe);
  const m = Math.floor((safe - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const TX_KIND_LABEL: Readonly<Record<PhoneTransactionKind, string>> = {
  purchase: 'Kauf',
  sale: 'Verkauf',
  fine: 'Strafe',
  reward: 'Belohnung',
  other: 'Buchung',
};

/**
 * In-Game-Handy (Smartphone-Optik, dunkel mit Neon-Akzent):
 * Karte (Wegpunkt), Missionen/Story, Nachrichten, Auto rufen, Kontakte,
 * Einstellungen und Bank. Rein clientseitig (DOM), Zustand im Spielstand.
 */
export class PhoneUi {
  private readonly opts: PhoneUiOptions;
  private readonly save: SaveManager;
  private readonly root: HTMLDivElement;
  private readonly deviceEl: HTMLDivElement;
  private readonly screenEl: HTMLDivElement;
  private readonly mapCanvas: HTMLCanvasElement;
  private readonly minimap: Minimap;
  private readonly unsubscribers: Array<() => void> = [];

  private open = false;
  private disposed = false;
  private app: PhoneAppId | null = null;
  private openThread: string | null = null;
  private selectedCar: string | null = null;
  private carPending: { name: string; until: number } | null = null;
  private carStatus: string | null = null;
  private carTimer: ReturnType<typeof setTimeout> | null = null;
  private mapStatus: string | null = null;
  private notrufStatus: string | null = null;
  private policeStatus: string | null = null;
  private call: PhoneCallState | null = null;
  private callNow = 0;
  private homePage = 0;
  private editMode = false;
  private searchQuery = '';
  private pendingAnchor: PhoneSearchAnchor | null = null;
  private flash = false;
  private photoStatus: string | null = null;
  private noteStatus: string | null = null;
  private bankRecipient = PHONE_CALL_CHARACTERS[0]?.id ?? 'mara';
  private bankStatus: string | null = null;
  private radioStatus: string | null = null;
  private swipeStart: { x: number; y: number; time: number; edge: boolean } | null = null;
  private noteDraft = '';
  private lastRenderedKey = '';
  private mapData: MinimapData | null = null;
  private mapRoute: readonly { x: number; z: number }[] | null = null;
  private mapTarget: { x: number; z: number } | null = null;
  private mapWantedEl: HTMLElement | null = null;
  private readonly handleResize = (): void => {
    if (this.open && this.app === 'map') this.layoutMap();
  };

  /** Spieltasten (E, WASD, …) blockieren, solange das Handy offen ist. */
  private readonly handleKeyDownCapture = (event: KeyboardEvent): void => {
    if (!this.open) return;
    if (!isGameKeyBlockedWhilePhoneOpen(event.code)) return;
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === 'INPUT' && target?.classList.contains('wg-phone__search-input')) {
      // Die Suche bekommt ihre Tasten selbst (Enter/Escape) und blockiert das Tippen nicht.
      return;
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) {
      // Tippen in Notizen/Formularen erlaubt, aber keine Spielaktionen.
      event.stopPropagation();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private readonly handleSwipeStart = (event: PointerEvent): void => {
    if (!this.open) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    // Suche, Meldungen und der Stift-Modus haben eigene Gesten.
    if (target?.closest('.wg-phone__search, .wg-phone-notif, .wg-phone-app.is-editing')) return;
    const rect = this.screenEl.getBoundingClientRect();
    const edge = rect.width > 0 && event.clientX - rect.left <= 36;
    this.swipeStart = { x: event.clientX, y: event.clientY, time: performance.now(), edge };
  };

  private readonly handleSwipeEnd = (event: PointerEvent): void => {
    const start = this.swipeStart;
    this.swipeStart = null;
    if (!start || !this.open) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    const quick = performance.now() - start.time < 900;
    if (!quick) return;
    if (dx > 0) {
      // Wischen nach rechts: Zurück (aus App zur Startseite, im Thread zur Liste, Startseite: vorige Seite).
      if (this.call) return;
      if (this.app === 'messages' && this.openThread) {
        this.openThread = null;
        this.opts.onUiSound?.();
        this.render();
      } else if (this.app !== null) {
        this.app = null;
        this.openThread = null;
        this.opts.onUiSound?.();
        this.render();
      } else if (start.edge && this.homePage > 0) {
        this.homePage -= 1;
        this.opts.onUiSound?.();
        this.render();
      }
    } else if (this.app === null) {
      const pages = this.homePageCount();
      if (this.homePage < pages - 1) {
        this.homePage += 1;
        this.opts.onUiSound?.();
        this.render();
      }
    } else if (start.edge && this.app !== null) {
      // Wischen von der linken Kante nach links: zurück zur Startseite.
      this.app = null;
      this.openThread = null;
      this.opts.onUiSound?.();
      this.render();
    }
  };

  private homePageCount(): number {
    return Math.max(1, buildPhoneHomePages(this.save.phone).length);
  }

  constructor(options: PhoneUiOptions) {
    this.opts = options;
    this.save = options.save;
    this.root = el('div', 'wg-phone');
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Handy');
    this.root.setAttribute('aria-modal', 'true');
    this.deviceEl = el('div', 'wg-phone__device');
    const notch = el('div', 'wg-phone__notch');
    this.screenEl = el('div', 'wg-phone__screen');
    this.deviceEl.append(notch, this.screenEl);
    this.root.appendChild(this.deviceEl);
    options.root.appendChild(this.root);

    this.root.addEventListener('pointerdown', (event) => {
      if (event.target === this.root) this.close();
    });
    this.screenEl.addEventListener('pointerdown', this.handleSwipeStart);
    this.screenEl.addEventListener('pointerup', this.handleSwipeEnd);
    this.screenEl.addEventListener('pointercancel', () => {
      this.swipeStart = null;
    });
    window.addEventListener('keydown', this.handleKeyDownCapture, { capture: true });

    this.mapCanvas = el('canvas', 'wg-phone-map__canvas');
    this.mapCanvas.setAttribute('aria-label', 'Stadtkarte');
    this.minimap = new Minimap(this.mapCanvas, {
      size: 320,
      maxFps: 15,
      viewSpanMeters: PHONE_MAP_SPAN,
      fixedCenter: { x: 0, z: 0 },
    });
    this.minimap.setShops(SHOPS.map((def) => ({ x: def.x, z: def.z, color: def.accent })));
    this.minimap.setInteriors(
      INTERIORS.map((def) => ({ x: def.doorX, z: def.doorZ, color: def.accent, label: def.shortName })),
    );

    window.addEventListener('resize', this.handleResize);
    this.unsubscribers.push(
      options.bus.on('onMissionUpdate', ({ missionId, status }) => {
        // Stadtleben-Events nutzen denselben Kanal mit IDs wie „event-robbery“ – dafür gibt es keine Handy-Skripte.
        if (!isMissionId(missionId)) return;
        if (status === 'started') this.deliverScripts(missionStartedScripts(missionId));
        else if (status === 'completed') this.deliverScripts(missionCompletedScripts(missionId));
      }),
      options.bus.on('onStoryMissionUpdate', ({ missionId, status }) => {
        if (!isStoryMissionId(missionId)) return;
        if (status === 'started') this.deliverScripts(storyMissionStartedScripts(missionId));
        else if (status === 'completed') this.deliverScripts(storyMissionCompletedScripts(missionId));
      }),
      options.bus.on('onLandStoryUpdate', ({ missionId, status, rewardCash }) => {
        if (!isLandMissionId(missionId)) return;
        if (status === 'started') this.deliverScripts(landMissionStartedScripts(missionId));
        else if (status === 'completed') this.deliverScripts(landMissionCompletedScripts(missionId, rewardCash));
      }),
      options.bus.on('onCashTransaction', ({ label, amount, kind }) => {
        this.recordTransaction(label, amount, kind);
      }),
      options.bus.on('onWantedOutcome', ({ outcome, fine }) => {
        if (fine > 0) {
          this.recordTransaction(
            outcome === 'busted' ? 'Strafe: Verhaftung' : 'Krankenhaus: Behandlung',
            -fine,
            'fine',
          );
        }
      }),
    );

    this.syncFromSave(false, false);
    options.onBadgeChange(unreadCount(this.save.phone));
  }

  /** Farbenblind-Modus für die Handy-Karte (additiv ab v8.5). */
  setColorblindMode(enabled: boolean): void {
    this.minimap.setColorblindMode(enabled);
  }

  isOpen(): boolean {
    return this.open;
  }

  getActiveApp(): PhoneAppId | null {
    return this.app;
  }

  openPhone(): void {
    if (this.disposed || this.open) return;
    this.open = true;
    this.app = null;
    this.openThread = null;
    this.call = null;
    this.callNow = 0;
    this.homePage = 0;
    this.editMode = false;
    this.searchQuery = '';
    this.pendingAnchor = null;
    this.flash = false;
    this.root.hidden = false;
    this.root.parentElement?.classList.add('wg-phone-open');
    this.syncFromSave(true);
    this.updateGangMap();
    this.render();
  }

  /** Öffnet eine bestimmte App (z. B. Bank am Bankschalter). */
  openApp(app: PhoneAppId): void {
    if (this.disposed) return;
    if (!this.open) this.openPhone();
    this.app = app;
    this.openThread = null;
    this.editMode = false;
    this.searchQuery = '';
    this.pendingAnchor = null;
    this.render();
  }

  close(): void {
    if (!this.open) return;
    if (this.call && this.call.phase !== 'ended') this.finishCall();
    this.open = false;
    this.app = null;
    this.openThread = null;
    this.call = null;
    this.root.hidden = true;
    this.root.parentElement?.classList.remove('wg-phone-open');
    this.opts.onClose();
  }

  toggle(): void {
    if (this.open) this.close();
    else this.openPhone();
  }

  /** Jeden Frame im laufenden Spiel aufrufen: Zustand nachziehen, Karte zeichnen. */
  tick(): void {
    if (this.disposed) return;
    this.syncFromSave(true);
    if (!this.open) return;
    if (this.call) {
      const now = Date.now();
      const next = advancePhoneCall(this.call, now);
      if (next.phase !== this.call.phase || next.subtitleIndex !== this.call.subtitleIndex) {
        this.call = next;
        this.callNow = now;
        this.render();
      }
      return;
    }
    if (this.app === 'messages' && this.openThread) {
      // Neue Nachrichten im offenen Thread als gelesen markieren.
      const phone = markThreadRead(this.save.phone, this.openThread);
      if (phone !== this.save.phone) {
        this.save.updatePhone({ messages: phone.messages });
        this.opts.onBadgeChange(unreadCount(this.save.phone));
        this.render();
      }
    } else if (this.app === null) {
      if (!this.editMode && this.searchQuery.trim() === '' && this.stateKey() !== this.lastRenderedKey) {
        this.render();
      }
    } else if (this.app === 'messages' || this.app === 'contacts' || this.app === 'missions' || this.app === 'polizei') {
      if (this.stateKey() !== this.lastRenderedKey) this.render();
    }
    if (this.app === 'map') {
      this.updateMap();
      this.minimap.draw(performance.now());
    }
  }

  private stateKey(): string {
    const id = this.save.state;
    const phone = id.phone;
    return [
      phone.messages.length,
      phone.contacts.length,
      phone.transactions.length,
      unreadCount(phone),
      id.missions.completed.length,
      id.missions.active ?? '',
      id.jobs.active?.id ?? '',
      id.jobs.active?.stage ?? '',
      Object.values(id.jobs.completed).reduce((sum, n) => sum + n, 0),
      id.story.chapterIndex,
      id.story.beatIndex,
      id.story.replayChapterIndex ?? '',
      id.story.completedStoryMissions.length,
      id.story.finished ? 1 : 0,
      id.npcs.met.length,
      id.npcs.gifts.length,
      id.safehouses.owned.length,
      id.gangs?.captures ?? 0,
      id.gangs?.contractsDone ?? 0,
      id.gangs?.incomeTotal ?? 0,
      id.dailyTasks?.day ?? 0,
      id.dailyTasks?.tasks?.map((t) => `${t.id}:${t.progress}:${t.done ? 1 : 0}`).join(',') ?? '',
      id.dailyTasks?.streak ?? 0,
      id.dailyTasks?.weekly?.completedDays ?? 0,
      id.dailyTasks?.weekly?.claimed ? 1 : 0,
      id.dailyTasks?.discount ? `${id.dailyTasks.discount.pct}:${id.dailyTasks.discount.untilDay}` : '',
      Object.entries(id.homeLife?.rent ?? {}).map(([key, entry]) => `${key}:${entry?.status}:${entry?.overdue ?? 0}`).join(','),
      id.tournaments?.racing ? `${id.tournaments.racing.season}:${id.tournaments.racing.registered ? 1 : 0}:${id.tournaments.racing.done ? 1 : 0}` : '',
      id.tournaments?.shooting ? `${id.tournaments.shooting.season}:${id.tournaments.shooting.registered ? 1 : 0}:${id.tournaments.shooting.done ? 1 : 0}` : '',
      id.tournaments?.fishing ? `${id.tournaments.fishing.season}:${id.tournaments.fishing.registered ? 1 : 0}:${id.tournaments.fishing.done ? 1 : 0}` : '',
      id.tournaments?.festivals ? `${id.tournaments.festivals.season}:${id.tournaments.festivals.registered ? 1 : 0}:${id.tournaments.festivals.done ? 1 : 0}` : '',
      id.player.cash,
      this.policeStateKey(),
    ].join('|');
  }

  private policeStateKey(): string {
    const model = this.opts.getPoliceDailyModel?.();
    if (!model) return '';
    const fines = model.fines.map((fine) => `${fine.id}:${fine.paid ? 1 : 0}`).join(',');
    return [
      model.wantedLevel,
      model.heat,
      model.warrant?.daysLeft ?? 0,
      model.lawyer ? Math.ceil(model.lawyer.readyInSec) : 0,
      model.lawyerOffer?.target ?? '',
      fines,
      model.stop ? `${model.stop.phase}:${model.stop.fine}:${model.stop.canPay ? 1 : 0}` : '',
      model.nearCourt ? 1 : 0,
      model.canPayCourt ? 1 : 0,
      model.inVehicle ? 1 : 0,
      model.lightsOn ? 1 : 0,
    ].join('~');
  }

  /** Nach externen Änderungen (z. B. Einstellungen aus dem Pausenmenü) neu zeichnen. */
  refresh(): void {
    if (!this.open) {
      this.opts.onBadgeChange(unreadCount(this.save.phone));
      return;
    }
    this.updateGangMap();
    this.render();
  }

  /** Meldungs- und Badge-Quelle aus Spielstand und Polizei-Modell. */
  private notificationSource(): PhoneNotificationInput {
    return {
      save: this.save.state,
      policeFines: this.opts.getPoliceDailyModel?.()?.fines ?? null,
    };
  }

  /** Suchquelle aus Spielstand, Polizei-Frische und Freizeit-Modell. */
  private searchSource(): Parameters<typeof buildPhoneSearchEntries>[0] {
    return {
      save: this.save.state,
      policeFines: this.opts.getPoliceDailyModel?.()?.fines ?? null,
      leisure: this.opts.getMissionModel().leisure ?? null,
    };
  }

  /** Heften/Verschieben anwenden und im Spielstand sichern. */
  private applyPhoneLayout(next: PhoneSave): void {
    if (next === this.save.phone) return;
    this.save.updatePhone({ pinnedApps: next.pinnedApps ?? [], appOrder: next.appOrder ?? [] });
    this.save.save('phone');
    this.render();
  }

  /** Suchtreffer öffnet die App und springt zum Eintrag. */
  private openSearchEntry(entry: PhoneSearchEntry): void {
    this.opts.onUiSound?.();
    this.app = entry.app;
    this.openThread = entry.threadId ?? null;
    this.pendingAnchor = entry.anchor ?? null;
    this.searchQuery = '';
    this.editMode = false;
    this.carStatus = null;
    this.mapStatus = null;
    if (entry.app === 'messages' && entry.threadId) {
      const next = markThreadRead(this.save.phone, entry.threadId);
      if (next !== this.save.phone) {
        this.save.updatePhone({ messages: next.messages });
        this.save.save('phone');
        this.opts.onBadgeChange(unreadCount(this.save.phone));
      }
    }
    this.render();
  }

  /** Scrollt nach dem Rendern zum gesuchten Eintrag und hebt ihn kurz hervor. */
  private applyPendingAnchor(): void {
    const anchor = this.pendingAnchor;
    if (!anchor) return;
    this.pendingAnchor = null;
    const content = this.screenEl.querySelector('.wg-phone__content');
    if (!content) return;
    const attr = anchor.kind === 'section' ? 'section' : anchor.kind === 'task' ? 'task' : anchor.kind === 'house' ? 'house' : 'note';
    const nodes = Array.from(content.querySelectorAll<HTMLElement>(`[data-${attr}]`));
    const target = nodes.find((node) => (node.dataset as Record<string, string | undefined>)[attr] === anchor.id);
    if (!target) return;
    try {
      target.scrollIntoView({ block: 'center' });
    } catch {
      // Ohne Scroll-Unterstützung bleibt der Eintrag einfach sichtbar.
    }
    target.classList.add('is-search-hit');
  }

  /** Reviere auf der Handy-Karte dezent farbig einfärben (eigene Reviere grün). */
  private updateGangMap(): void {
    const gs = this.save.state.gangs;
    const zones = TERRITORY_IDS.map((id) => {
      const def = TERRITORIES[id];
      const owner = gs?.territories?.[id]?.owner ?? 'gang';
      return {
        x: def.x,
        z: def.z,
        radius: def.radius,
        color: owner === 'player' ? '#5cffa8' : GANGS[def.gangId].color,
      };
    });
    this.minimap.setGangTerritories(zones);
  }

  setMinimapData(data: MinimapData | null): void {
    this.mapData = data;
    this.minimap.setData(data);
  }

  setNaviRoute(points: readonly { x: number; z: number }[] | null): void {
    this.mapRoute = points;
    this.minimap.setRoute(points);
  }

  setPlayerPose(x: number, z: number, heading: number): void {
    this.minimap.setPlayer(x, z, heading);
  }

  setMapTarget(x: number, z: number, active: boolean): void {
    this.mapTarget = active ? { x, z } : null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDownCapture, { capture: true });
    this.root.parentElement?.classList.remove('wg-phone-open');
    if (this.carTimer) clearTimeout(this.carTimer);
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.minimap.dispose();
    this.root.remove();
  }

  // ------------------------------------------------------------ Zustand aus dem Spielstand

  private deliverScripts(scripts: ReturnType<typeof missionStartedScripts>): void {
    let phone = this.save.phone;
    let changed = false;
    const at = Date.now();
    for (const script of scripts) {
      const result = addPhoneMessage(phone, scriptToMessage(script, at));
      if (result.added) {
        phone = result.phone;
        changed = true;
        const contact = this.contactForThread(script.threadId);
        if (contact) {
          const withContact = addPhoneContact(phone, contact);
          phone = withContact.phone;
        }
      }
    }
    if (changed) {
      this.save.updatePhone({ messages: phone.messages, contacts: phone.contacts });
      this.save.save('phone');
      this.opts.onBadgeChange(unreadCount(this.save.phone));
      if (this.open) this.render();
    }
  }

  private contactForThread(threadId: string): PhoneContact | null {
    const story = PHONE_STORY_CONTACTS[threadId];
    const def = getNpcById(threadId);
    if (def) {
      const giftTitle = def.gift?.title;
      return {
        id: def.id,
        name: def.name,
        role: def.role,
        info: giftTitle ? `Tipp: ${giftTitle}` : def.bio.slice(0, 200),
      };
    }
    if (story) return { ...story };
    if (threadId === 'system') {
      return { id: 'system', name: 'Neon Bay', role: 'Stadtmeldungen', info: 'Hinweise aus Neon Bay.' };
    }
    return null;
  }

  /** Nachrichten, Kontakte, Story-Kapitel und Wohnungen aus dem Spielstand nachziehen. */
  private syncFromSave(allowWelcome: boolean, allowPersist = true): void {
    let phone = this.save.phone;
    const original = phone;
    const at = Date.now();
    let persist = false;

    const pushScript = (
      script: ReturnType<typeof welcomeScript> | null,
    ): void => {
      if (!script) return;
      const result = addPhoneMessage(phone, scriptToMessage(script, at));
      if (!result.added) return;
      phone = result.phone;
      persist = true;
      const contact = this.contactForThread(script.threadId);
      if (contact) phone = addPhoneContact(phone, contact).phone;
    };

    // Begrüßung, sobald das Spiel läuft (nur wenn noch keine Nachricht da ist).
    if (allowWelcome && phone.messages.length === 0) pushScript(welcomeScript());

    // Nebenstory „Landluft“: Hannes Brandl ist immer als Kontakt eingetragen.
    {
      const result = ensureLandContact(phone);
      if (result.added) {
        phone = result.phone;
        persist = true;
      }
    }

    // Story-Kapitel: Mara meldet sich beim Kapitelwechsel.
    const story = this.save.state.story;
    if (story.started || story.completedBeats.length > 0 || story.finished) {
      const maxChapter = Math.min(
        STORY_CHAPTERS.length,
        Math.max(
          story.chapterIndex,
          story.replayChapterIndex !== null ? story.replayChapterIndex + 1 : 0,
          story.finished ? STORY_CHAPTERS.length : 0,
        ),
      );
      for (let i = 1; i <= maxChapter; i += 1) pushScript(storyChapterScript(i));
    }

    // Gekaufte Wohnungen: Nachricht von Herrn Brandt.
    const owned = this.save.state.safehouses.owned;
    if (owned.length > 0) {
      for (const id of owned) {
        const def = SAFEHOUSES.find((entry) => entry.id === id);
        if (def) pushScript(safehouseBoughtScript(id, def.name));
      }
    }

    // Gesprochene NPCs → Kontakte; erhaltene Tipps → Nachricht.
    const npcs = this.save.state.npcs;
    if (npcs.met.length > 0) {
      for (const id of npcs.met) {
        const def = getNpcById(id) ?? NPCS.find((entry) => entry.id === id);
        if (!def) continue;
        const contact: PhoneContact = {
          id: def.id,
          name: def.name,
          role: def.role,
          info: def.gift?.title ? `Tipp: ${def.gift.title}` : def.bio.slice(0, 200),
        };
        const result = addPhoneContact(phone, contact);
        if (result.added) {
          phone = result.phone;
          persist = true;
        }
      }
    }
    if (npcs.gifts.length > 0) {
      for (const id of npcs.gifts) {
        const def = getNpcById(id) ?? NPCS.find((entry) => entry.id === id);
        if (!def?.gift) continue;
        const script = npcTipScript(def.id, def.name, def.gift.title, def.gift.detail);
        if (phone.messages.some((message) => message.id === script.id)) continue;
        pushScript(script);
        const giftContact = npcContactFromGift(def.id, def.name, def.role, def.gift.title);
        const result = addPhoneContact(phone, giftContact);
        if (result.added) {
          phone = result.phone;
          persist = true;
        }
      }
    }

    if (phone !== original) {
      this.save.updatePhone({
        messages: phone.messages,
        contacts: phone.contacts,
      });
      if (persist && allowPersist) this.save.save('phone');
      this.opts.onBadgeChange(unreadCount(this.save.phone));
    }
  }

  private recordTransaction(label: string, amount: number, kind: PhoneTransactionKind): void {
    const txId = `tx:${Date.now()}:${this.save.phone.transactions.length}:${Math.round(amount)}`;
    const result = addPhoneTransaction(this.save.phone, {
      id: txId,
      label,
      amount,
      at: Date.now(),
      kind,
    });
    if (!result.added) return;
    this.save.updatePhone({ transactions: result.phone.transactions });
    this.save.save('phone');
    if (this.open && this.app === 'bank') this.render();
  }

  // ------------------------------------------------------------ Darstellung

  private render(): void {
    if (!this.open || this.disposed) return;
    this.screenEl.replaceChildren();

    // Statusleiste (Uhrzeit aus dem Spielstand, Signal, Akku)
    const status = el('div', 'wg-phone__status');
    const clock = el('span', 'wg-phone__clock', formatClock(this.save.state.time.hours));
    const brand = el('span', 'wg-phone__brand', 'NEON·TEL');
    const right = el('span', 'wg-phone__signal', '▂▄▆█ 89 %');
    status.append(clock, brand, right);

    if (this.call) {
      this.screenEl.append(status, this.renderCallScreen());
    } else if (this.app === null) {
      this.screenEl.append(status, this.renderHome());
    } else {
      this.screenEl.append(status, this.renderApp());
    }
    this.lastRenderedKey = this.stateKey();
    if (this.app === 'map') this.layoutMap();
    if (this.app !== null) this.applyPendingAnchor();
  }

  private renderHome(): HTMLElement {
    const wrap = el('div', 'wg-phone__home');
    const head = el('div', 'wg-phone__home-head');
    const title = el('p', 'wg-phone__home-title', 'NEON BAY');
    const sub = el('p', 'wg-phone__home-sub', this.save.state.player.cash >= 0 ? `Konto ${formatPhoneCash(this.save.state.player.cash)}` : '');
    head.append(title, sub);

    // Suchzeile ganz oben: findet Apps und Inhalte (Miete, Kredit, Fisch, Tagesaufgabe …).
    const searchWrap = el('div', 'wg-phone__search');
    const searchInput = el('input', 'wg-phone__search-input');
    searchInput.type = 'search';
    searchInput.placeholder = 'Suchen: Miete, Kredit, Fisch, Tagesaufgabe …';
    searchInput.autocomplete = 'off';
    searchInput.setAttribute('aria-label', 'Handy durchsuchen');
    searchInput.value = this.searchQuery;
    const searchClear = el('button', 'wg-phone__search-clear', '×');
    searchClear.type = 'button';
    searchClear.setAttribute('aria-label', 'Suche löschen');
    const searchResults = el('div', 'wg-phone__search-results');
    searchResults.hidden = true;
    searchWrap.append(searchInput, searchClear);
    const body = el('div', 'wg-phone__home-body');

    const syncSearch = (): void => {
      const query = searchInput.value;
      this.searchQuery = query;
      const active = query.trim().length > 0;
      searchClear.hidden = !active;
      searchResults.hidden = !active;
      body.hidden = active;
      if (active) this.renderSearchPanel(searchResults, query);
      else searchResults.replaceChildren();
    };
    searchClear.addEventListener('click', () => {
      this.opts.onUiSound?.();
      searchInput.value = '';
      syncSearch();
      searchInput.focus();
    });
    searchInput.addEventListener('input', syncSearch);
    searchInput.addEventListener('keydown', (event) => {
      // Tippen in der Suche bleibt normales Tippen; Spieltasten lösen keine Spielaktion aus.
      event.stopPropagation();
      if (event.key === 'Enter') {
        const first = searchPhoneEntries(buildPhoneSearchEntries(this.searchSource()), searchInput.value, 1)[0];
        if (first) {
          event.preventDefault();
          this.openSearchEntry(first);
        }
        return;
      }
      if (event.key === 'Escape' && searchInput.value) {
        event.preventDefault();
        event.stopPropagation();
        searchInput.value = '';
        syncSearch();
      }
    });

    const source = this.notificationSource();
    const notifications = visiblePhoneNotifications(source);
    const badges = buildPhoneBadges(source);
    const pages = buildPhoneHomePages(this.save.phone);
    if (this.homePage >= pages.length) this.homePage = pages.length - 1;
    if (this.homePage < 0) this.homePage = 0;
    const page = pages[this.homePage]!;

    if (this.homePage === 0 && notifications.length > 0) {
      body.appendChild(this.renderNotifications(notifications));
    }

    const pageHead = el('div', 'wg-phone__page-head');
    pageHead.appendChild(el('span', 'wg-phone__page-title', page.title));
    const editBtn = el(
      'button',
      `wg-phone__edit-toggle${this.editMode ? ' is-active' : ''}`,
      this.editMode ? 'Fertig' : '✎ Anpassen',
    );
    editBtn.type = 'button';
    editBtn.dataset.action = 'edit-mode';
    editBtn.setAttribute('aria-pressed', String(this.editMode));
    editBtn.addEventListener('click', () => {
      this.opts.onUiSound?.();
      this.editMode = !this.editMode;
      this.render();
    });
    pageHead.appendChild(editBtn);
    body.appendChild(pageHead);
    if (this.editMode) {
      body.appendChild(
        el(
          'p',
          'wg-phone__edit-hint',
          page.id === 'important'
            ? '📌 heftet an · ◀ ▶ verschiebt angeheftete Apps · lange drücken geht auch'
            : '📌 heftet an die Startseite · ◀ ▶ verschiebt innerhalb der Seite · lange drücken geht auch',
        ),
      );
    }

    const grid = el('div', 'wg-phone__apps');
    page.apps.forEach((app, index) => {
      if (this.homePage === 0 && index === page.fixedCount && page.apps.length > page.fixedCount) {
        grid.appendChild(el('div', 'wg-phone__apps-label', 'Angeheftet'));
      }
      grid.appendChild(this.renderAppTile(app, badges, index, page.apps, page.id));
    });
    body.appendChild(grid);

    if (pages.length > 1) {
      const dots = el('div', 'wg-phone__dots');
      dots.setAttribute('aria-label', `Seite ${this.homePage + 1} von ${pages.length}`);
      for (let i = 0; i < pages.length; i += 1) {
        const dot = el('button', `wg-phone__dot${i === this.homePage ? ' is-active' : ''}`);
        dot.type = 'button';
        dot.dataset.page = String(i);
        dot.setAttribute('aria-label', `Seite ${i + 1}: ${pages[i]!.title}`);
        dot.title = pages[i]!.title;
        dot.addEventListener('click', () => {
          this.opts.onUiSound?.();
          this.homePage = i;
          this.editMode = false;
          this.render();
        });
        dots.appendChild(dot);
      }
      body.appendChild(dots);
    }
    body.appendChild(
      el(
        'p',
        'wg-phone__gesture-hint',
        'Tippen öffnet eine App · Wischen wechselt die Seite · ✎ oder lange drücken = anheften & verschieben · links wischen = Zurück',
      ),
    );
    const close = el('button', 'wg-phone__close-btn', 'Handy schließen (ESC)');
    close.type = 'button';
    close.addEventListener('click', () => this.close());
    wrap.append(head, searchWrap, searchResults, body, close);
    if (this.searchQuery.trim()) syncSearch();
    return wrap;
  }

  /** Suchtreffer-Liste unter der Suchzeile. */
  private renderSearchPanel(container: HTMLElement, query: string): void {
    container.replaceChildren();
    const entries = searchPhoneEntries(buildPhoneSearchEntries(this.searchSource()), query);
    if (entries.length === 0) {
      container.appendChild(
        el('p', 'wg-phone-empty', `Keine Treffer für „${query.trim()}“. Versuch es mit Miete, Kredit, Fisch oder Tagesaufgabe.`),
      );
      return;
    }
    const appById = new Map(PHONE_APPS.map((app) => [app.id, app]));
    const list = el('div', 'wg-phone__search-list');
    for (const entry of entries) {
      const def = appById.get(entry.app);
      const btn = el('button', 'wg-phone__search-hit');
      btn.type = 'button';
      btn.dataset.searchHit = entry.id;
      btn.dataset.app = entry.app;
      btn.dataset.kind = entry.kind;
      const icon = el('span', 'wg-phone__search-hit-icon', def?.icon ?? '›');
      icon.style.color = def?.accent ?? '#4be3ff';
      icon.style.borderColor = def?.accent ?? '#4be3ff';
      const text = el('span', 'wg-phone__search-hit-body');
      text.append(
        el('strong', 'wg-phone__search-hit-title', entry.title),
        el('span', 'wg-phone__search-hit-sub', entry.subtitle),
      );
      const tag = el(
        'span',
        `wg-phone__search-hit-tag wg-phone__search-hit-tag--${entry.kind}`,
        entry.kind === 'app' ? 'App' : def?.label ?? '',
      );
      btn.append(icon, text, tag);
      btn.addEventListener('click', () => this.openSearchEntry(entry));
      list.appendChild(btn);
    }
    container.appendChild(list);
  }

  /** Zusammengefasste Meldungen auf der Startseite; wegwischen blendet aus. */
  private renderNotifications(notifications: readonly PhoneNotification[]): HTMLElement {
    const wrap = el('section', 'wg-phone-notifs');
    wrap.dataset.section = 'notifications';
    wrap.appendChild(el('p', 'wg-phone-notifs__title', 'Meldungen · wegwischen zum Ausblenden'));
    const appById = new Map(PHONE_APPS.map((app) => [app.id, app]));
    for (const notification of notifications) {
      const def = appById.get(notification.app);
      const card = el('button', 'wg-phone-notif');
      card.type = 'button';
      card.dataset.notif = notification.id;
      card.dataset.app = notification.app;
      card.style.setProperty('--notif-accent', def?.accent ?? '#4be3ff');
      const icon = el('span', 'wg-phone-notif__icon', def?.icon ?? '•');
      icon.style.color = def?.accent ?? '#4be3ff';
      const text = el('span', 'wg-phone-notif__body');
      text.append(
        el('strong', 'wg-phone-notif__title', notification.title),
        el('span', 'wg-phone-notif__detail', notification.detail),
      );
      const count = el('span', 'wg-phone-notif__count', notification.count > 99 ? '99+' : String(notification.count));
      card.append(icon, text, count);

      let startX = 0;
      let startY = 0;
      let dragging = false;
      let suppressClick = false;
      card.addEventListener('pointerdown', (event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        startX = event.clientX;
        startY = event.clientY;
        dragging = true;
        suppressClick = false;
      });
      card.addEventListener('pointermove', (event) => {
        if (!dragging) return;
        const dx = event.clientX - startX;
        const dy = event.clientY - startY;
        if (Math.abs(dx) < Math.abs(dy) && Math.abs(dx) < 10) return;
        const shift = Math.max(-140, Math.min(140, dx));
        card.style.transform = `translateX(${shift}px)`;
        card.style.opacity = String(Math.max(0.3, 1 - Math.abs(dx) / 180));
      });
      const finishSwipe = (event: PointerEvent): void => {
        if (!dragging) return;
        dragging = false;
        const dx = event.clientX - startX;
        card.style.transform = '';
        card.style.opacity = '';
        if (Math.abs(dx) >= 56) {
          suppressClick = true;
          const next = dismissPhoneNotification(this.save.phone, notification.id);
          if (next !== this.save.phone) {
            this.save.updatePhone({ dismissedNotifications: next.dismissedNotifications });
            this.save.save('phone');
            this.render();
          }
        }
      };
      card.addEventListener('pointerup', finishSwipe);
      card.addEventListener('pointercancel', () => {
        dragging = false;
        card.style.transform = '';
        card.style.opacity = '';
      });
      card.addEventListener('click', (event) => {
        if (suppressClick) {
          suppressClick = false;
          event.preventDefault();
          return;
        }
        this.opts.onUiSound?.();
        this.app = notification.app;
        this.openThread = null;
        this.editMode = false;
        this.carStatus = null;
        this.mapStatus = null;
        this.render();
      });
      wrap.appendChild(card);
    }
    return wrap;
  }

  /** Eine App-Kachel mit Badge, Anheft-Markierung und Stift-Modus. */
  private renderAppTile(
    app: PhoneAppDef,
    badges: Partial<Record<PhoneAppId, number>>,
    index: number,
    pageApps: readonly PhoneAppDef[],
    pageId: PhoneHomePageId,
  ): HTMLDivElement {
    // Div statt Button, damit im Stift-Modus echte Knöpfe (anheften/verschieben) hineinpassen.
    const btn = el('div', 'wg-phone-app');
    btn.setAttribute('role', 'button');
    btn.tabIndex = 0;
    btn.dataset.app = app.id;
    btn.style.setProperty('--app-accent', app.accent);
    const isImportant = isImportantPhoneApp(app.id);
    const isPinned = (this.save.phone.pinnedApps ?? []).includes(app.id);
    if (isPinned) btn.classList.add('is-pinned');
    if (isImportant) btn.classList.add('is-fixed');
    if (this.editMode) btn.classList.add('is-editing');
    const icon = el('span', 'wg-phone-app__icon', app.icon);
    icon.style.borderColor = app.accent;
    icon.style.color = app.accent;
    const label = el('span', 'wg-phone-app__label', app.label);
    const hint = el('span', 'wg-phone-app__hint', app.hint);
    btn.append(icon, label, hint);
    if (isPinned || isImportant) {
      btn.appendChild(el('span', 'wg-phone-app__pin', '📌'));
    }
    const count = badges[app.id] ?? 0;
    if (count > 0) {
      const badge = el('span', 'wg-phone-app__badge', count > 99 ? '99+' : String(count));
      badge.setAttribute('aria-label', `${count} neu`);
      btn.appendChild(badge);
    }

    if (this.editMode && !isImportant) {
      const editRow = el('div', 'wg-phone-app__edit');
      const pinBtn = el('button', `wg-phone-app__edit-btn${isPinned ? ' is-active' : ''}`, isPinned ? '📌' : '📍');
      pinBtn.type = 'button';
      pinBtn.dataset.action = 'pin';
      pinBtn.dataset.app = app.id;
      pinBtn.setAttribute('aria-label', isPinned ? `${app.label} lösen` : `${app.label} anheften`);
      pinBtn.title = isPinned ? 'Lösen' : 'Anheften';
      pinBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        this.opts.onUiSound?.();
        const phone = this.save.phone;
        this.applyPhoneLayout(isPinned ? unpinPhoneApp(phone, app.id) : pinPhoneApp(phone, app.id));
      });
      const left = el('button', 'wg-phone-app__edit-btn', '◀');
      left.type = 'button';
      left.dataset.action = 'move-left';
      left.dataset.app = app.id;
      left.setAttribute('aria-label', `${app.label} nach links verschieben`);
      const right = el('button', 'wg-phone-app__edit-btn', '▶');
      right.type = 'button';
      right.dataset.action = 'move-right';
      right.dataset.app = app.id;
      right.setAttribute('aria-label', `${app.label} nach rechts verschieben`);
      const canMove = (delta: -1 | 1): boolean => {
        const partner = pageApps[index + delta];
        return !!partner && !isImportantPhoneApp(partner.id);
      };
      if (!canMove(-1)) left.disabled = true;
      if (!canMove(1)) right.disabled = true;
      left.addEventListener('click', (event) => {
        event.stopPropagation();
        this.opts.onUiSound?.();
        this.applyPhoneLayout(movePhoneApp(this.save.phone, app.id, -1, pageId));
      });
      right.addEventListener('click', (event) => {
        event.stopPropagation();
        this.opts.onUiSound?.();
        this.applyPhoneLayout(movePhoneApp(this.save.phone, app.id, 1, pageId));
      });
      editRow.append(pinBtn, left, right);
      btn.appendChild(editRow);
    }

    // Lange drücken (ca. 0,6 s) öffnet den Stift-Modus.
    let pressTimer: ReturnType<typeof setTimeout> | null = null;
    let pressX = 0;
    let pressY = 0;
    let longPressFired = false;
    const clearPress = (): void => {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
    };
    btn.addEventListener('pointerdown', (event) => {
      if (this.editMode || longPressFired) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      pressX = event.clientX;
      pressY = event.clientY;
      clearPress();
      pressTimer = setTimeout(() => {
        pressTimer = null;
        longPressFired = true;
        this.editMode = true;
        this.opts.onUiSound?.();
        this.render();
      }, 600);
    });
    btn.addEventListener('pointermove', (event) => {
      if (!pressTimer) return;
      if (Math.hypot(event.clientX - pressX, event.clientY - pressY) > 12) clearPress();
    });
    btn.addEventListener('pointerup', clearPress);
    btn.addEventListener('pointercancel', clearPress);
    btn.addEventListener('pointerleave', clearPress);
    const activate = (): void => {
      if (longPressFired) {
        longPressFired = false;
        return;
      }
      if (this.editMode) return;
      this.opts.onUiSound?.();
      this.app = app.id;
      this.openThread = null;
      this.carStatus = null;
      this.mapStatus = null;
      this.render();
    };
    btn.addEventListener('click', (event) => {
      if (longPressFired) {
        longPressFired = false;
        event.preventDefault();
        return;
      }
      activate();
    });
    btn.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      activate();
    });
    return btn;
  }

  private renderApp(): HTMLElement {
    const wrap = el('div', 'wg-phone__app');
    const header = el('div', 'wg-phone__app-head');
    const back = el('button', 'wg-phone__back', '‹ Zurück');
    back.type = 'button';
    back.setAttribute('aria-label', 'Zurück');
    back.addEventListener('click', () => {
      this.opts.onUiSound?.();
      if (this.app === 'messages' && this.openThread) {
        this.openThread = null;
      } else {
        this.app = null;
      }
      this.render();
    });
    const def = PHONE_APPS.find((entry) => entry.id === this.app);
    const title = el('strong', 'wg-phone__app-title', def?.label ?? '');
    const close = el('button', 'wg-phone__x', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Handy schließen');
    close.addEventListener('click', () => this.close());
    header.append(back, title, close);

    const content = el('div', 'wg-phone__content');
    switch (this.app) {
      case 'map':
        content.appendChild(this.renderMapApp());
        break;
      case 'missions':
        content.appendChild(this.renderMissionsApp());
        break;
      case 'gangs':
        content.appendChild(this.renderGangsApp());
        break;
      case 'messages':
        content.appendChild(this.renderMessagesApp());
        break;
      case 'car':
        content.appendChild(this.renderCarApp());
        break;
      case 'contacts':
        content.appendChild(this.renderContactsApp());
        break;
      case 'settings':
        content.appendChild(this.renderSettingsApp());
        break;
      case 'bank':
        content.appendChild(this.renderBankApp());
        break;
      case 'crashlog':
        content.appendChild(renderCrashLogPhoneApp());
        break;
      case 'notruf':
        content.appendChild(this.renderNotrufApp());
        break;
      case 'polizei':
        content.appendChild(this.renderPoliceApp());
        break;
      case 'camera':
        content.appendChild(this.renderCameraApp());
        break;
      case 'radio':
        content.appendChild(this.renderRadioApp());
        break;
      case 'notes':
        content.appendChild(this.renderNotesApp());
        break;
      case 'wardrobe':
        content.appendChild(this.renderWardrobeApp());
        break;
      case 'ausruestung':
        content.appendChild(renderArmoryPhoneApp(this.save.state));
        break;
      case 'career':
        content.appendChild(renderCareerPhoneApp(this.save.state));
        break;
      case 'daily':
        content.appendChild(renderDailyPhoneApp(this.save.state));
        break;
      case 'home':
        content.appendChild(
          renderHomePhoneApp(this.save.state, (action) => {
            const result = this.opts.onHomeAction?.(action) ?? { ok: false, message: 'Nicht verfügbar' };
            if (result.ok) this.render();
            return result;
          }),
        );
        break;
      case 'album': {
        const album = this.opts.renderCollectionPhone?.() ?? null;
        if (album) content.appendChild(album);
        else content.appendChild(el('p', 'wg-phone-empty', 'Album ist gerade nicht verfügbar.'));
        break;
      }
      case 'advent': {
        const advent = this.opts.renderAdventPhone?.() ?? null;
        if (advent) content.appendChild(advent);
        else content.appendChild(el('p', 'wg-phone-empty', 'Adventskalender ist gerade nicht verfügbar.'));
        break;
      }
      case 'feste': {
        const festivals = this.opts.renderFestivalsPhone?.() ?? null;
        if (festivals) content.appendChild(festivals);
        else content.appendChild(el('p', 'wg-phone-empty', 'Die Feste sind gerade nicht verfügbar.'));
        break;
      }
      case 'turniere': {
        const tournaments = this.opts.renderTournamentsPhone?.() ?? null;
        if (tournaments) content.appendChild(tournaments);
        else content.appendChild(el('p', 'wg-phone-empty', 'Die Turniere sind gerade nicht verfügbar.'));
        break;
      }
      default:
        break;
    }
    wrap.append(header, content);
    return wrap;
  }

  // ------------------------------------------------------------ Karte

  private renderMapApp(): HTMLElement {
    const wrap = el('div', 'wg-phone-mapapp');
    const status = el(
      'p',
      'wg-phone-note',
      this.mapStatus ?? 'Tippe auf die Karte oder ein Ziel, um einen Wegpunkt zu setzen.',
    );

    const mapEl = el('div', 'wg-phone-map');
    const markers = el('div', 'wg-phone-map__markers');
    mapEl.append(this.mapCanvas, markers);

    const addMarker = (
      x: number,
      z: number,
      icon: string,
      label: string,
      center: 'mission' | 'home' | 'shop' | 'waypoint' | 'interior',
    ): void => {
      const pos = worldToMapPercent(x, z, PHONE_MAP_SPAN);
      const btn = el('button', `wg-phone-marker wg-phone-marker--${center}`, icon);
      btn.type = 'button';
      btn.style.left = `${pos.left.toFixed(2)}%`;
      btn.style.top = `${pos.top.toFixed(2)}%`;
      btn.title = label;
      btn.setAttribute('aria-label', `Wegpunkt: ${label}`);
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        this.selectWaypoint(x, z, label);
      });
      markers.appendChild(btn);
    };

    const model = this.opts.getMapModel();
    const filters = loadMapFilters();
    const show = (cat: MapFilterId): boolean => filters[cat] !== false;
    const raceJobs = RACE_TRACK_ORDER.map((id) => {
      const def = RACE_TRACK_DEFS[id];
      return { id: `race-${id}`, title: `Rennen: ${def.name}`, x: def.start.x, z: def.start.z, color: '#ffd23f', active: false };
    });
    const mapJobs: NonNullable<PhoneMapModel['jobs']> = [...(model.jobs ?? []), ...raceJobs];

    // Karten-Werkzeuge (v7.0): Suche, Filter (gespeichert) und Legende.
    const tools = new MapTools({
      variant: 'compact',
      getEntries: () => {
        const entries: MapSearchEntry[] = [...this.minimap.getSearchEntries()];
        for (const mission of model.missions) {
          entries.push({
            label: mission.title,
            x: mission.x,
            z: mission.z,
            category: 'mission',
            icon: '★',
            color: '#ffd23f',
            sublabel: mission.done ? 'Mission · erledigt' : mission.active ? 'Mission · läuft' : 'Mission',
          });
        }
        const wp = this.save.phone.waypoint;
        if (wp) entries.push({ label: wp.label, x: wp.x, z: wp.z, category: 'waypoint', icon: '⚑', color: '#4be3ff', sublabel: 'Wegpunkt' });
        return entries;
      },
      onFiltersChange: (state) => {
        this.minimap.setFilterState(state);
        if (this.open && this.app === 'map') this.render();
      },
      onSelect: (entry) => this.selectWaypoint(entry.x, entry.z, entry.label),
    });
    this.minimap.setFilterState(tools.getState());
    wrap.appendChild(tools.root);

    for (const mission of model.missions) {
      addMarker(mission.x, mission.z, '★', `Mission: ${mission.title}`, 'mission');
    }
    for (const job of mapJobs) {
      const race = job.id.startsWith('race-');
      if (job.category ? !show(job.category) : !show(race ? 'races' : 'jobs')) continue;
      addMarker(job.x, job.z, job.icon ?? (race ? '⚑' : '◆'), `${job.sublabel ?? (race ? 'Rennen' : 'Job')}: ${job.title}`, 'mission');
    }
    this.minimap.setJobMarkers(
      mapJobs.map((job) => ({
        x: job.x,
        z: job.z,
        color: job.color,
        label: job.title,
        category: job.category,
        icon: job.icon,
        sublabel: job.sublabel,
      })),
    );
    const leisurePlaces = model.leisure?.places ?? [];
    this.minimap.setLeisureMarkers(leisurePlaces.map((place) => ({ x: place.x, z: place.z, color: place.color, label: place.title })));
    if (show('leisure')) {
      for (const place of leisurePlaces) {
        addMarker(place.x, place.z, place.icon, `Freizeit: ${place.title}`, 'mission');
      }
    }
    if (show('homes')) {
      for (const def of SAFEHOUSES) {
        addMarker(def.doorX, def.doorZ, '⌂', `Wohnung: ${def.name}`, 'home');
      }
    }
    if (show('shops')) {
      for (const def of SHOPS) {
        addMarker(def.x, def.z, '$', `Laden: ${def.name}`, 'shop');
      }
      for (const def of INTERIORS) {
        if (!def.shopId && def.id !== 'autohaus') {
          addMarker(def.doorX, def.doorZ, '▣', def.name, 'interior');
        }
      }
    }
    if (show('companies')) {
      for (const id of BUSINESS_ORDER) {
        const door = businessDoor(id);
        addMarker(door.x, door.z, '$', `Firma: ${door.name}`, 'shop');
      }
    }
    if (show('gangs')) {
      for (const id of TERRITORY_IDS) {
        const t = TERRITORIES[id];
        addMarker(t.hangout.x, t.hangout.z, '⚔', `Bande: ${t.hangout.label}`, 'mission');
      }
    }
    const waypoint = this.save.phone.waypoint;
    if (waypoint) addMarker(waypoint.x, waypoint.z, '⚑', waypoint.label, 'waypoint');

    mapEl.addEventListener('click', (event) => {
      const rect = mapEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const relX = (event.clientX - rect.left) / rect.width;
      const relY = (event.clientY - rect.top) / rect.height;
      const point = mapTapToWorld(relX, relY, PHONE_MAP_SPAN);
      this.selectWaypoint(point.x, point.z, makeWaypointLabel(point.x, point.z));
    });

    // Optionale Sammelansicht (ab v6.1): grobe Gebiete mit offenen Fundstücken.
    const collectionOn = this.opts.isCollectionMapOn?.() === true && show('collect');
    if (collectionOn) {
      const areas = this.opts.getCollectionMapAreas?.() ?? [];
      const layer = el('div', 'wg-phone-collection-layer');
      layer.dataset.wgCollectionLayer = 'true';
      for (const area of areas) {
        const pos = worldToMapPercent(area.x, area.z, PHONE_MAP_SPAN);
        const zone = el('div', 'wg-phone-collection-zone');
        zone.dataset.wgCollectionArea = area.id;
        const sizePct = Math.max(8, (area.radius * 2 * 100) / PHONE_MAP_SPAN);
        zone.style.left = `${pos.left.toFixed(2)}%`;
        zone.style.top = `${pos.top.toFixed(2)}%`;
        zone.style.width = `${sizePct.toFixed(2)}%`;
        zone.style.height = `${sizePct.toFixed(2)}%`;
        zone.style.color = area.color;
        zone.style.backgroundColor = `${area.color}22`;
        const label = el('span', 'wg-phone-collection-zone__label');
        label.append(
          el('span', undefined, area.label),
          el('span', 'wg-phone-collection-zone__count', `${area.remaining} von ${area.total} offen`),
        );
        zone.appendChild(label);
        layer.appendChild(zone);
      }
      mapEl.appendChild(layer);
    }

    this.mapWantedEl = el('p', 'wg-phone-wanted');
    this.mapWantedEl.hidden = true;
    if (this.opts.onToggleCollectionMap) {
      const toggle = el(
        'button',
        'wg-phone-btn wg-phone-btn--ghost wg-phone-collection-toggle',
        collectionOn ? 'Sammelansicht: An (grobe Gebiete)' : 'Sammelansicht: Aus',
      );
      toggle.type = 'button';
      toggle.dataset.action = 'toggle-collection-map';
      toggle.addEventListener('click', (event) => {
        event.stopPropagation();
        this.opts.onUiSound?.();
        this.opts.onToggleCollectionMap?.();
        this.render();
      });
      wrap.appendChild(toggle);
    }
    wrap.appendChild(mapEl);
    wrap.appendChild(this.mapWantedEl);
    wrap.appendChild(status);

    if (waypoint) {
      const row = el('div', 'wg-phone-map__wp');
      const text = el('span', 'wg-phone-map__wp-text', `⚑ ${waypoint.label}`);
      const clear = el('button', 'wg-phone-btn wg-phone-btn--ghost', 'Wegpunkt löschen');
      clear.type = 'button';
      clear.dataset.action = 'clear-waypoint';
      clear.addEventListener('click', () => {
        this.opts.onUiSound?.();
        this.opts.onClearWaypoint();
        this.mapStatus = 'Wegpunkt gelöscht.';
        this.render();
      });
      row.append(text, clear);
      wrap.appendChild(row);
    }

    const listTitle = el('p', 'wg-phone-section-title', 'Ziele antippen');
    wrap.appendChild(listTitle);
    const list = el('div', 'wg-phone-list');
    // U-Bahn-Stationen (ab v7.2): direkt als Ziel wählbar, Linien sind auf der Karte gezeichnet.
    const transitTitle = el('p', 'wg-phone-section-title', 'U-Bahn-Stationen · U1 / U2');
    wrap.appendChild(transitTitle);
    const transitList = el('div', 'wg-phone-list');
    wrap.appendChild(transitList);
    const addTransitRow = (icon: string, title: string, sub: string, x: number, z: number, label: string): void => {
      const row = el('button', 'wg-phone-row');
      row.type = 'button';
      const ic = el('span', 'wg-phone-row__icon', icon);
      const body = el('span', 'wg-phone-row__body');
      body.append(el('strong', 'wg-phone-row__title', title), el('span', 'wg-phone-row__sub', sub));
      row.append(ic, body);
      row.addEventListener('click', () => this.selectWaypoint(x, z, label));
      transitList.appendChild(row);
    };
    for (const station of TRAIN_MAP_STATIONS) {
      addTransitRow('U', `U${station.lineId.slice(1)} · ${station.name}`, `Station · ${station.lineId} · Bahnsteig`, station.x, station.z, `U-Bahn ${station.lineId}: ${station.name}`);
    }
    const addRow = (icon: string, title: string, sub: string, x: number, z: number, label: string): void => {
      const row = el('button', 'wg-phone-row');
      row.type = 'button';
      const ic = el('span', 'wg-phone-row__icon', icon);
      const body = el('span', 'wg-phone-row__body');
      body.append(el('strong', 'wg-phone-row__title', title), el('span', 'wg-phone-row__sub', sub));
      row.append(ic, body);
      row.addEventListener('click', () => this.selectWaypoint(x, z, label));
      list.appendChild(row);
    };
    for (const mission of model.missions) {
      addRow('★', `Mission: ${mission.title}`, mission.done ? 'Erledigt' : mission.active ? 'Läuft gerade' : 'Startpunkt', mission.x, mission.z, `Mission: ${mission.title}`);
    }
    for (const job of mapJobs) {
      const race = job.id.startsWith('race-');
      if (job.category ? !show(job.category) : !show(race ? 'races' : 'jobs')) continue;
      addRow(job.icon ?? (race ? '⚑' : '◆'), `${job.sublabel ?? (race ? 'Rennen' : 'Job')}: ${job.title}`, job.active ? 'Läuft gerade' : 'Startpunkt', job.x, job.z, job.title);
    }
    if (show('homes')) {
      for (const def of SAFEHOUSES) {
        const owned = this.save.state.safehouses.owned.includes(def.id);
        addRow('⌂', def.name, `${def.district} · ${owned ? 'Deine Wohnung' : `Kaufen ${formatPhoneCash(def.price)}`}`, def.doorX, def.doorZ, `Wohnung: ${def.name}`);
      }
    }
    if (show('shops')) {
      for (const def of SHOPS) {
        addRow('$', def.name, `${def.district} · Laden`, def.x, def.z, `Laden: ${def.name}`);
      }
      for (const def of INTERIORS) {
        if (def.id === 'autohaus' || !def.shopId) {
          addRow('▣', def.name, `${def.district} · Gebäude`, def.doorX, def.doorZ, def.name);
        }
      }
    }
    if (show('companies')) {
      for (const id of BUSINESS_ORDER) {
        const door = businessDoor(id);
        addRow('$', door.name, `${door.district} · Firma`, door.x, door.z, door.name);
      }
    }
    if (show('gangs')) {
      for (const id of TERRITORY_IDS) {
        const t = TERRITORIES[id];
        addRow('⚔', t.hangout.label, `${GANGS[t.gangId].name} · Bande`, t.hangout.x, t.hangout.z, `Bande: ${t.hangout.label}`);
      }
    }
    wrap.appendChild(list);
    return wrap;
  }

  private selectWaypoint(x: number, z: number, label: string): void {
    this.opts.onUiSound?.();
    this.opts.onSetWaypoint(x, z, label);
    this.mapStatus = `Wegpunkt gesetzt: ${label}. Route erscheint auf Karte und Minimap.`;
    this.render();
  }

  private layoutMap(): void {
    if (!this.open || this.app !== 'map') return;
    const mapEl = this.screenEl.querySelector<HTMLElement>('.wg-phone-map');
    if (!mapEl) return;
    const rect = mapEl.getBoundingClientRect();
    const size = Math.round(Math.min(rect.width || 300, rect.height || rect.width || 300));
    if (size >= 72) this.minimap.resize(size);
    this.updateMap();
  }

  private updateMap(): void {
    const model = this.opts.getMapModel();
    this.minimap.setData(this.mapData);
    this.minimap.setFilterState(loadMapFilters());
    // Banden & Feste auch auf der Handy-Karte (Filter "Banden" / "Feste").
    this.minimap.setGangTerritories(
      TERRITORY_IDS.map((id) => ({
        x: TERRITORIES[id].x,
        z: TERRITORIES[id].z,
        radius: TERRITORIES[id].radius,
        color: GANGS[TERRITORIES[id].gangId].color,
      })),
    );
    this.minimap.setGangMarkers(
      TERRITORY_IDS.map((id) => ({
        x: TERRITORIES[id].hangout.x,
        z: TERRITORIES[id].hangout.z,
        color: GANGS[TERRITORIES[id].gangId].color,
        label: TERRITORIES[id].hangout.label,
      })),
    );
    const christmasOn = this.save.state.settings.christmasMode !== false;
    const collected: readonly string[] = this.save.state.christmas.collected;
    this.minimap.setChristmasMarkers(
      christmasOn
        ? [
            { x: CHRISTMAS_MARKET.x, z: CHRISTMAS_MARKET.z, color: '#ff5a4a', label: CHRISTMAS_MARKET.name },
            { x: CHRISTMAS_VILLAGE.x, z: CHRISTMAS_VILLAGE.z, color: '#ff5a4a', label: CHRISTMAS_VILLAGE.name },
            ...CHRISTMAS_ITEMS.filter((item) => !collected.includes(item.id)).map((item) => ({
              x: item.x,
              z: item.z,
              color: '#ffd23f',
              label: item.label,
            })),
          ]
        : [],
    );
    this.minimap.setPlayer(model.playerX, model.playerZ, model.heading);
    this.minimap.setInVehicle(model.inVehicle);
    this.minimap.setWanted(model.wanted?.level ?? 0, model.wanted?.heat ?? 0, model.wanted?.inPursuit ?? false);
    this.syncMapWanted(model.wanted?.level ?? 0);
    this.minimap.setRoute(this.mapRoute);
    const waypoint = this.save.phone.waypoint;
    if (waypoint) {
      this.minimap.setTarget(waypoint.x, waypoint.z, true);
    } else if (model.targetX !== null && model.targetZ !== null) {
      this.minimap.setTarget(model.targetX, model.targetZ, true);
    } else if (this.mapTarget) {
      this.minimap.setTarget(this.mapTarget.x, this.mapTarget.z, true);
    } else {
      this.minimap.setTarget(0, 0, false);
    }
    const last = this.save.state.safehouses.last;
    this.minimap.setSafehouses(
      SAFEHOUSES.map((def) => ({
        x: def.doorX,
        z: def.doorZ,
        color: def.accent,
        label: def.shortName,
        last: def.id === last,
      })),
    );
  }

  /** Fahndungsbanner in der Handy-Karte (ein Banner, Radius in Metern). */
  private syncMapWanted(level: number): void {
    const banner = this.mapWantedEl;
    if (!banner || !banner.isConnected) return;
    if (level <= 0) {
      if (!banner.hidden) banner.hidden = true;
      return;
    }
    const text = `FAHNDUNG · ${'★'.repeat(level)} · Suchradius ${searchRadiusForLevel(level)} m`;
    if (banner.textContent !== text) banner.textContent = text;
    if (banner.hidden) banner.hidden = false;
  }

  // ------------------------------------------------------------ Missionen / Story

  private renderMissionsApp(): HTMLElement {
    const wrap = el('div', 'wg-phone-missions');
    const model = this.opts.getMissionModel();

    const story = el('section', 'wg-phone-card wg-phone-card--story');
    story.appendChild(el('p', 'wg-phone-section-title', 'Story'));
    story.appendChild(el('strong', 'wg-phone-card__title', `${model.storyChapterLabel} · ${model.storyTitle}`));
    story.appendChild(el('p', 'wg-phone-card__text', model.storyBeatLabel));
    story.appendChild(el('p', 'wg-phone-card__meta', model.storyProgressText));
    if (model.chapters && model.chapters.length > 0) {
      const chapterList = el('div', 'wg-phone-chapters');
      for (const chapter of model.chapters) {
        const row = el('div', `wg-phone-chapter wg-phone-chapter--${chapter.status}`);
        row.dataset.chapter = String(chapter.number);
        const body = el('span', 'wg-phone-row__body');
        body.append(
          el('strong', 'wg-phone-row__title', `Kapitel ${chapter.number}: ${chapter.title}`),
          el(
            'span',
            'wg-phone-row__sub',
            chapter.status === 'completed' ? 'Abgeschlossen' : chapter.status === 'current' ? 'Läuft gerade' : 'Noch gesperrt',
          ),
        );
        row.appendChild(body);
        if (chapter.replayable) {
          const replayBtn = el('button', 'wg-phone-btn wg-phone-btn--small', 'Kapitel wiederholen');
          replayBtn.type = 'button';
          replayBtn.dataset.action = `replay-chapter-${chapter.number}`;
          replayBtn.addEventListener('click', () => {
            this.opts.onUiSound?.();
            this.opts.onReplayChapter?.(chapter.number - 1);
            this.close();
          });
          row.appendChild(replayBtn);
        }
        chapterList.appendChild(row);
      }
      story.appendChild(chapterList);
    }
    if (model.canTeleport) {
      const teleBtn = el('button', 'wg-phone-btn wg-phone-btn--primary', 'Zum Start');
      teleBtn.type = 'button';
      teleBtn.dataset.action = 'teleport-start';
      teleBtn.addEventListener('click', () => {
        this.opts.onUiSound?.();
        this.opts.onTeleportToStart();
        this.close();
      });
      story.appendChild(teleBtn);
    }
    wrap.appendChild(story);

    // Nebenstory „Landluft“ (Kiefernbrunn): Fortschritt, Freischaltung, Start/Wiederholen.
    const land = model.landStory ?? null;
    if (land) {
      const landCard = el('section', 'wg-phone-card wg-phone-card--land');
      landCard.dataset.section = 'landluft';
      landCard.appendChild(el('p', 'wg-phone-section-title', 'Nebenstory: Landluft'));
      landCard.appendChild(el('strong', 'wg-phone-card__title', `Hannes Brandl · Bauernhof Kiefernbrunn`));
      landCard.appendChild(el('p', 'wg-phone-card__text', 'Acht Aufträge rund um Dorf, See, Wald und Küste – unabhängig von der Hauptstory.'));
      landCard.appendChild(el('p', 'wg-phone-card__meta', land.progressText));
      const landList = el('div', 'wg-phone-list');
      for (const mission of land.missions) {
        const row = el('div', `wg-phone-row wg-phone-land wg-phone-land--${mission.status}`);
        row.dataset.landMission = mission.id;
        const icon = el('span', 'wg-phone-row__icon', mission.status === 'completed' ? '✓' : mission.isNext ? '➤' : mission.status === 'locked' ? '🔒' : '★');
        const body = el('span', 'wg-phone-row__body');
        const sub = mission.status === 'completed'
          ? `Erledigt · ${mission.tagline}`
          : mission.status === 'locked'
            ? 'Noch gesperrt – erst die vorige Mission abschließen'
            : `${mission.isNext ? 'Als Nächstes' : 'Offen'} · ${mission.tagline}`;
        body.append(el('strong', 'wg-phone-row__title', mission.title), el('span', 'wg-phone-row__sub', sub));
        row.append(icon, body);
        if (mission.playable) {
          const startBtn = el('button', 'wg-phone-btn wg-phone-btn--small', mission.status === 'completed' ? 'Wiederholen' : 'Starten');
          startBtn.type = 'button';
          startBtn.dataset.action = `land-start-${mission.id}`;
          startBtn.addEventListener('click', () => {
            this.opts.onUiSound?.();
            this.opts.onStartLandMission?.(mission.id);
            this.close();
          });
          row.appendChild(startBtn);
        }
        landList.appendChild(row);
      }
      landCard.appendChild(landList);
      wrap.appendChild(landCard);
    }

    // Freizeit-Mini-Spiele (ab v4.4): Bowling, Darts, Billard, Arcade mit Rekord.
    const minigames = model.minigames ?? [];
    if (minigames.length > 0) {
      const mgCard = el('section', 'wg-phone-card wg-phone-card--minigames');
      mgCard.dataset.section = 'minigames';
      mgCard.appendChild(el('p', 'wg-phone-section-title', 'Freizeit: Mini-Spiele'));
      mgCard.appendChild(el('p', 'wg-phone-card__text', 'Bowling, Darts, Billard und Arcade – in der Stadt betreten, Einsatz wählen, Rekord holen.'));
      const mgList = el('div', 'wg-phone-list');
      for (const game of minigames) {
        const row = el('div', 'wg-phone-row wg-phone-minigame');
        row.dataset.minigame = game.id;
        const icon = el('span', 'wg-phone-row__icon', game.id === 'bowling' ? '🎳' : game.id === 'darts' ? '🎯' : game.id === 'billiards' ? '🎱' : '👾');
        const body = el('span', 'wg-phone-row__body');
        body.append(
          el('strong', 'wg-phone-row__title', `${game.title} · ${game.venue}`),
          el('span', 'wg-phone-row__sub', `${game.recordLabel}: ${game.recordText} · ${game.plays}× gespielt`),
        );
        row.append(icon, body);
        const wpBtn = el('button', 'wg-phone-btn wg-phone-btn--small', 'Wegpunkt');
        wpBtn.type = 'button';
        wpBtn.dataset.action = `minigame-waypoint-${game.id}`;
        wpBtn.addEventListener('click', () => {
          this.opts.onUiSound?.();
          this.opts.onSetWaypoint?.(game.x, game.z, game.venue);
          this.close();
        });
        row.appendChild(wpBtn);
        mgList.appendChild(row);
      }
      mgCard.appendChild(mgList);
      wrap.appendChild(mgCard);
    }

    // Freizeit-Orte & Fischsammlung (ab v7.9): Angeln, Bolzplatz, Freibad/See, Kneipe.
    if (model.leisure) {
      const leisure = model.leisure;
      const leisureCard = el('section', 'wg-phone-card wg-phone-card--leisure');
      leisureCard.dataset.section = 'leisure';
      leisureCard.appendChild(el('p', 'wg-phone-section-title', 'Freizeit: Orte & Fischsammlung'));
      leisureCard.appendChild(
        el(
          'p',
          'wg-phone-card__text',
          'Angeln, Bolzplatz, Schwimmbad/See und Kneipe – ohne Mission etwas erleben.',
        ),
      );
      const placeList = el('div', 'wg-phone-list');
      for (const place of leisure.places) {
        const row = el('div', 'wg-phone-row wg-phone-leisure');
        row.dataset.leisurePlace = place.id;
        const body = el('span', 'wg-phone-row__body');
        body.append(
          el('strong', 'wg-phone-row__title', `${place.icon} ${place.title}`),
          el('span', 'wg-phone-row__sub', place.subtitle),
        );
        row.appendChild(body);
        const wpBtn = el('button', 'wg-phone-btn wg-phone-btn--small', 'Wegpunkt');
        wpBtn.type = 'button';
        wpBtn.dataset.action = `leisure-waypoint-${place.id}`;
        wpBtn.addEventListener('click', () => {
          this.opts.onUiSound?.();
          this.opts.onSetWaypoint?.(place.x, place.z, place.title);
          this.close();
        });
        row.appendChild(wpBtn);
        placeList.appendChild(row);
      }
      leisureCard.appendChild(placeList);
      const fishTitle = el(
        'p',
        'wg-phone-section-title',
        `Fischsammlung · ${leisure.fishCount} im Eimer · ${leisure.totalKg.toFixed(2)} kg · Wert $${leisure.fishValue}`,
      );
      leisureCard.appendChild(fishTitle);
      if (leisure.recent.length === 0) {
        leisureCard.appendChild(el('p', 'wg-phone-card__text', 'Noch keine Fische gefangen. Rute am Angelsteg kaufen und auswerfen.'));
      } else {
        const fishList = el('div', 'wg-phone-list');
        for (const fish of leisure.recent) {
          const row = el('div', 'wg-phone-row wg-phone-fish');
          const body = el('span', 'wg-phone-row__body');
          body.append(
            el('strong', 'wg-phone-row__title', fish.name),
            el('span', 'wg-phone-row__sub', `${fish.cm.toFixed(1)} cm · ${fish.kg.toFixed(2)} kg · Wert $${fish.price}`),
          );
          row.appendChild(body);
          fishList.appendChild(row);
        }
        leisureCard.appendChild(fishList);
      }
      wrap.appendChild(leisureCard);
    }

    const active = el('section', 'wg-phone-card');
    active.appendChild(el('p', 'wg-phone-section-title', 'Aktuelle Mission'));
    if (model.activeTitle) {
      active.appendChild(el('strong', 'wg-phone-card__title', model.activeTitle));
      if (model.activeObjective) active.appendChild(el('p', 'wg-phone-card__text', model.activeObjective));
      const progress = el('div', 'wg-phone-progress');
      const fill = el('span', undefined);
      const frac = Math.max(0, Math.min(1, model.progressFrac ?? 0));
      fill.style.width = `${Math.round(frac * 100)}%`;
      progress.appendChild(fill);
      active.appendChild(progress);
      const meta = model.timeLeftSec !== null
        ? `${model.progressText} · Restzeit ${Math.max(0, Math.ceil(model.timeLeftSec))} s`
        : model.progressText;
      active.appendChild(el('p', 'wg-phone-card__meta', meta));
      if (model.storyMissionActive) {
        const cancel = el('button', 'wg-phone-btn wg-phone-btn--danger', 'Mission abbrechen');
        cancel.type = 'button';
        cancel.dataset.action = 'cancel-story-mission';
        cancel.addEventListener('click', () => {
          this.opts.onUiSound?.();
          this.opts.onCancelStoryMission?.();
          this.render();
        });
        active.appendChild(cancel);
      }
      if (model.landMissionActive) {
        const cancel = el('button', 'wg-phone-btn wg-phone-btn--danger', 'Mission abbrechen');
        cancel.type = 'button';
        cancel.dataset.action = 'cancel-land-mission';
        cancel.addEventListener('click', () => {
          this.opts.onUiSound?.();
          this.opts.onCancelLandMission?.();
          this.render();
        });
        active.appendChild(cancel);
      }
    } else {
      active.appendChild(el('p', 'wg-phone-card__text', 'Keine Mission läuft. Starte eine Mission an einem gelben Marker oder tippe unten auf ein Ziel.'));
    }
    wrap.appendChild(active);

    // Aktiver Nebenjob / Heist (ab v2.6) mit Abbruch-Knopf.
    const jobs = model.jobs ?? [];
    const activeJob = model.activeJob ?? null;
    if (activeJob) {
      const jobCard = el('section', 'wg-phone-card wg-phone-card--job');
      jobCard.appendChild(el('p', 'wg-phone-section-title', 'Aktiver Job'));
      jobCard.appendChild(el('strong', 'wg-phone-card__title', activeJob.title));
      if (activeJob.objective) jobCard.appendChild(el('p', 'wg-phone-card__text', activeJob.objective));
      const progress = el('div', 'wg-phone-progress');
      const fill = el('span', undefined);
      fill.style.width = `${Math.round(Math.max(0, Math.min(1, activeJob.progressFrac ?? 0)) * 100)}%`;
      progress.appendChild(fill);
      jobCard.appendChild(progress);
      const timer = activeJob.timeLeftSec !== null ? ` · Restzeit ${Math.max(0, Math.ceil(activeJob.timeLeftSec))} s` : '';
      jobCard.appendChild(el('p', 'wg-phone-card__meta', `${activeJob.progressText}${timer}`));
      const cancelBtn = el('button', 'wg-phone-btn wg-phone-btn--danger', 'Job abbrechen');
      cancelBtn.type = 'button';
      cancelBtn.dataset.action = 'job-cancel';
      cancelBtn.addEventListener('click', () => {
        this.opts.onUiSound?.();
        this.opts.onCancelJob?.();
        this.render();
      });
      jobCard.appendChild(cancelBtn);
      wrap.appendChild(jobCard);
    }

    wrap.appendChild(el('p', 'wg-phone-section-title', 'Alle Missionen'));
    const list = el('div', 'wg-phone-list');
    const save = this.save.state;
    for (const id of MISSION_ORDER) {
      const def = MISSION_DEFS[id];
      const done = save.missions.completed.includes(id);
      const running = model.activeTitle === def.title;
      const row = el('button', 'wg-phone-row');
      row.type = 'button';
      const ic = el('span', 'wg-phone-row__icon', done ? '✓' : running ? '●' : '★');
      const body = el('span', 'wg-phone-row__body');
      body.append(
        el('strong', 'wg-phone-row__title', def.title),
        el('span', 'wg-phone-row__sub', `${done ? 'Erledigt' : running ? 'Läuft gerade' : 'Offen'} · ${def.tagline}`),
      );
      row.append(ic, body);
      list.appendChild(row);
    }
    wrap.appendChild(list);

    // Schicht-Jobs (ab v6.2): kurze Erklärung im Handy.
    const shiftInfoCard = el('section', 'wg-phone-card wg-phone-shift-info');
    shiftInfoCard.appendChild(el('p', 'wg-phone-section-title', 'Schichten (6 Minuten)'));
    shiftInfoCard.appendChild(
      el(
        'p',
        'wg-phone-card__text',
        'Fünf Jobs an festen Standorten: Taxi, Busfahrer, Kurier, Müllabfuhr und Abschleppdienst. Starte eine Schicht beim Ansprechpartner oder hier. Jeder Job hat sein eigenes Fahrzeug an der Zentrale und eigene Regeln: Bus hält an Haltestellen, Müllabfuhr sammelt Tonnen, Abschleppdienst bringt Autos zur Werkstatt. Mehrere Aufträge hintereinander, Trinkgeld für schnelle Fahrten und am Ende die Abrechnung mit Fahrten, Kilometern, Trinkgeld und Lohn. Mit genug Schichten steigt der Rang je Job (mehr Lohn, bessere Aufträge). Schichten laufen nur im freien Spiel.',
      ),
    );
    wrap.appendChild(shiftInfoCard);

    // Nebenjobs, Rennen & Heist "Neon-Bank" (ab v2.6): Status, Bestzeit und Start-Knopf.
    if (jobs.length > 0) {
      wrap.appendChild(el('p', 'wg-phone-section-title', 'Nebenjobs, Rennen & Heist'));
      const jobList = el('div', 'wg-phone-list');
      for (const job of jobs) {
        const card = el('div', `wg-phone-job wg-phone-job--${job.category}`);
        card.dataset.job = job.id;
        const head = el('div', 'wg-phone-job__head');
        const icon = el('span', 'wg-phone-row__icon', job.status === 'completed' ? '✓' : job.status === 'cooldown' ? '◷' : job.category === 'race' ? '⚑' : job.category === 'heist' ? '✦' : job.category === 'illegal' ? '☾' : '◆');
        const body = el('span', 'wg-phone-row__body');
        const subParts = [
          job.status === 'active'
            ? 'Läuft gerade'
            : job.status === 'cooldown'
              ? 'Pause nach dem Auftrag'
              : job.status === 'completed'
                ? `Erledigt (${job.completedCount}×)`
                : 'Offen',
          job.tagline,
          job.rewardLabel,
        ];
        if (job.bestTimeSec !== null) subParts.push(`Bestzeit ${formatPhoneTime(job.bestTimeSec)}`);
        body.append(el('strong', 'wg-phone-row__title', job.title), el('span', 'wg-phone-row__sub', subParts.join(' · ')));
        head.append(icon, body);
        card.appendChild(head);
        if (job.category === 'street') {
          // Straßenaufträge (ab v9.9): nur vor Ort ansprechen, kein Start aus dem Handy.
          const note = el('span', 'wg-phone-note', job.status === 'active' ? 'Läuft' : 'Person ansprechen');
          card.appendChild(note);
        } else {
          const startBtn = el('button', 'wg-phone-btn wg-phone-btn--primary wg-phone-job__start', job.status === 'active' ? 'Läuft' : job.status === 'cooldown' ? 'Pause' : 'Starten');
          startBtn.type = 'button';
          startBtn.dataset.action = 'job-start';
          startBtn.dataset.jobStart = job.id;
          startBtn.addEventListener('click', () => {
            this.opts.onUiSound?.();
            this.opts.onStartJob?.(job.id);
            this.close();
          });
          card.appendChild(startBtn);
        }
        jobList.appendChild(card);
      }
      wrap.appendChild(jobList);
    }
    return wrap;
  }

  // ------------------------------------------------------------ Nachrichten

  private renderMessagesApp(): HTMLElement {
    const wrap = el('div', 'wg-phone-messages');
    const messages = this.save.phone.messages;
    if (this.openThread) {
      const thread = messages.filter((message) => message.threadId === this.openThread);
      if (thread.length === 0) {
        this.openThread = null;
      } else {
        const bubbles = el('div', 'wg-phone-thread');
        for (const message of thread) {
          const bubble = el(
            'div',
            `wg-phone-bubble wg-phone-bubble--${message.from === 'player' ? 'out' : 'in'}`,
          );
          if (message.from !== 'player') {
            bubble.appendChild(el('span', 'wg-phone-bubble__from', message.senderName));
          }
          bubble.appendChild(el('p', 'wg-phone-bubble__text', message.text));
          const meta = formatTime(message.at);
          if (meta) bubble.appendChild(el('span', 'wg-phone-bubble__time', meta));
          if (
            message.from !== 'player' &&
            message.answeredReplyId === null &&
            message.replies.length > 0
          ) {
            const replies = el('div', 'wg-phone-replies');
            for (const reply of message.replies) {
              const btn = el('button', 'wg-phone-btn wg-phone-reply', reply.label);
              btn.type = 'button';
              btn.dataset.reply = reply.id;
              btn.dataset.message = message.id;
              btn.addEventListener('click', () => {
                this.opts.onUiSound?.();
                const result = answerPhoneMessage(this.save.phone, message.id, reply.id, Date.now());
                if (!result.answered) return;
                this.save.updatePhone({ messages: result.phone.messages });
                this.save.save('phone');
                this.render();
              });
              replies.appendChild(btn);
            }
            bubble.appendChild(replies);
          } else if (message.answeredReplyId !== null) {
            const reply = message.replies.find((entry) => entry.id === message.answeredReplyId);
            if (reply) bubble.appendChild(el('span', 'wg-phone-bubble__answered', `Geantwortet: ${reply.label}`));
          }
          bubbles.appendChild(bubble);
        }
        wrap.appendChild(bubbles);
        const composer = el('div', 'wg-phone-composer');
        composer.appendChild(el('p', 'wg-phone-section-title', 'SMS senden (vorgegebene Antworten)'));
        const opts = el('div', 'wg-phone-replies');
        for (const text of phoneSmsOptions(this.openThread)) {
          const btn = el('button', 'wg-phone-btn wg-phone-reply', text);
          btn.type = 'button';
          btn.dataset.smsOption = text;
          btn.addEventListener('click', () => {
            this.opts.onUiSound?.();
            const threadId = this.openThread;
            if (!threadId) return;
            const senderName = thread.find((m) => m.from !== 'player')?.senderName ?? 'Du';
            const result = sendPhoneSms(this.save.phone, threadId, senderName, text, Date.now());
            if (!result.sent) return;
            this.save.updatePhone({ messages: result.phone.messages });
            this.save.save('phone');
            this.opts.onBadgeChange(unreadCount(this.save.phone));
            this.render();
          });
          opts.appendChild(btn);
        }
        composer.appendChild(opts);
        wrap.appendChild(composer);
        return wrap;
      }
    }

    if (messages.length === 0) {
      wrap.appendChild(el('p', 'wg-phone-empty', 'Noch keine Nachrichten. Im Spielverlauf melden sich Mara, Tarek, Lena, Kalle und Herr Brandt.'));
      return wrap;
    }

    const order: string[] = [];
    const groups = new Map<string, PhoneMessage[]>();
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const message = messages[i]!;
      if (!groups.has(message.threadId)) {
        groups.set(message.threadId, []);
        order.push(message.threadId);
      }
      groups.get(message.threadId)!.push(message);
    }

    const list = el('div', 'wg-phone-list');
    for (const threadId of order) {
      const thread = groups.get(threadId)!;
      const latest = thread[0]!;
      const unread = thread.filter((message) => !message.read && message.from !== 'player').length;
      const row = el('button', 'wg-phone-row wg-phone-row--thread');
      row.type = 'button';
      row.dataset.thread = threadId;
      const ic = el('span', 'wg-phone-row__avatar', latest.senderName.slice(0, 1).toUpperCase());
      const body = el('span', 'wg-phone-row__body');
      const head = el('span', 'wg-phone-row__head');
      head.append(el('strong', 'wg-phone-row__title', latest.from === 'player' ? thread.find((m) => m.from !== 'player')?.senderName ?? latest.senderName : latest.senderName));
      const time = formatTime(latest.at);
      if (time) head.appendChild(el('span', 'wg-phone-row__time', time));
      body.append(head, el('span', 'wg-phone-row__sub', latest.text));
      row.append(ic, body);
      if (unread > 0) row.appendChild(el('span', 'wg-phone-row__badge', String(unread)));
      row.addEventListener('click', () => {
        this.opts.onUiSound?.();
        this.openThread = threadId;
        const next = markThreadRead(this.save.phone, threadId);
        this.save.updatePhone({ messages: next.messages });
        this.save.save('phone');
        this.opts.onBadgeChange(unreadCount(this.save.phone));
        this.render();
      });
      list.appendChild(row);
    }
    wrap.appendChild(list);
    return wrap;
  }

  // ------------------------------------------------------------ Auto rufen

  private renderCarApp(): HTMLElement {
    const wrap = el('div', 'wg-phone-car');
    const owned = this.save.state.garage.owned;
    if (this.selectedCar === null || !owned.includes(this.selectedCar)) {
      this.selectedCar = owned[owned.length - 1] ?? null;
    }

    if (owned.length === 0) {
      wrap.appendChild(el('p', 'wg-phone-empty', 'Deine Garage ist leer – kein Auto zum Rufen. Kauf im Autohaus ein Fahrzeug.'));
      return wrap;
    }

    wrap.appendChild(
      el('p', 'wg-phone-note', 'Dein Auto aus der Garage wird an die nächste Straße bei dir gebracht. Kurz warten, dann steht es da.'),
    );
    const list = el('div', 'wg-phone-list');
    for (const specId of owned) {
      const spec = VEHICLE_SPECS[specId];
      const row = el('button', 'wg-phone-row wg-phone-row--select');
      row.type = 'button';
      row.dataset.car = specId;
      if (specId === this.selectedCar) row.classList.add('is-active');
      row.setAttribute('aria-pressed', String(specId === this.selectedCar));
      const ic = el('span', 'wg-phone-row__icon', specId === this.selectedCar ? '●' : '○');
      const body = el('span', 'wg-phone-row__body');
      body.append(
        el('strong', 'wg-phone-row__title', spec?.name ?? specId),
        el('span', 'wg-phone-row__sub', spec ? `${spec.classLabel} · Garage` : 'Garage'),
      );
      row.append(ic, body);
      row.addEventListener('click', () => {
        this.opts.onUiSound?.();
        this.selectedCar = specId;
        this.render();
      });
      list.appendChild(row);
    }
    wrap.appendChild(list);

    const pending = this.carPending !== null && this.carPending.until > Date.now();
    if (this.carPending && !pending) {
      this.carPending = null;
    }
    const callBtn = el(
      'button',
      'wg-phone-btn wg-phone-btn--primary wg-phone-call',
      pending ? `Wird gerufen … (${this.carPending!.name})` : 'Auto rufen',
    );
    callBtn.type = 'button';
    callBtn.dataset.action = 'call-car';
    callBtn.disabled = pending;
    callBtn.addEventListener('click', () => {
      this.opts.onUiSound?.();
      const result = this.opts.onCallCar(this.selectedCar);
      this.carStatus = result.message;
      if (result.ok) {
        const name = result.specName ?? 'Dein Auto';
        const delay = result.delayMs ?? PHONE_CAR_CALL_DELAY_MS;
        this.carPending = { name, until: Date.now() + delay };
        if (this.carTimer) clearTimeout(this.carTimer);
        this.carTimer = setTimeout(() => {
          this.carPending = null;
          this.carStatus = `${name} steht an der nächsten Straße. Steig mit F ein.`;
          if (this.open && this.app === 'car') this.render();
        }, delay);
      }
      this.render();
    });
    wrap.appendChild(callBtn);
    if (this.carStatus) wrap.appendChild(el('p', 'wg-phone-note wg-phone-note--status', this.carStatus));
    return wrap;
  }

  // ------------------------------------------------------------ Polizei (Alltag, v8.9)

  private renderPoliceApp(): HTMLElement {
    const wrap = el('div', 'wg-phone-police');
    const model = this.opts.getPoliceDailyModel?.();
    if (!model) {
      wrap.appendChild(el('p', 'wg-phone-empty', 'Polizei-Infos sind gerade nicht verfügbar.'));
      return wrap;
    }
    const act = (action: PhonePoliceAction): void => {
      this.opts.onUiSound?.();
      const result = this.opts.onPoliceAction?.(action);
      if (result && typeof result === 'object') this.policeStatus = result.message ?? (result.ok ? 'Erledigt.' : 'Nicht möglich.');
      this.render();
    };
    const card = (title: string, warn = false): { box: HTMLElement; body: HTMLElement; actions: HTMLElement } => {
      const box = el('div', `wg-phone-police__card${warn ? ' wg-phone-police__card--warn' : ''}`);
      box.appendChild(el('strong', 'wg-phone-police__title', title));
      const body = el('div', 'wg-phone-police__actions');
      box.appendChild(body);
      const actions = el('div', 'wg-phone-police__actions');
      box.appendChild(actions);
      wrap.appendChild(box);
      return { box, body, actions };
    };

    // Laufende Verkehrskontrolle
    if (model.stop) {
      const c = card(model.stop.phase === 'conversation' ? 'Verkehrskontrolle' : 'Streifenwagen hält dich an', true);
      if (model.stop.phase === 'pull_over') {
        c.box.insertBefore(
          el('span', 'wg-phone-police__text', 'Anhalten! Sobald du stehst, beginnt das Gespräch mit dem Beamten.'),
          c.body,
        );
      } else {
        c.box.insertBefore(el('span', 'wg-phone-police__text', model.stop.dialog), c.body);
        const pay = el('button', 'wg-phone-btn wg-phone-btn--primary', `Strafe zahlen ($${model.stop.fine})`);
        pay.type = 'button';
        pay.dataset.action = 'traffic-pay';
        pay.disabled = !model.stop.canPay;
        pay.addEventListener('click', () => act({ type: 'traffic_pay' }));
        const flee = el('button', 'wg-phone-btn wg-phone-btn--danger', 'Abhauen');
        flee.type = 'button';
        flee.dataset.action = 'traffic-flee';
        flee.addEventListener('click', () => act({ type: 'traffic_flee' }));
        c.actions.append(pay, flee);
        if (!model.stop.canPay) {
          c.box.insertBefore(el('span', 'wg-phone-police__text', 'Nicht genug Bargeld – dann bleibt nur abhauen.'), c.actions);
        }
      }
    }

    // Haftbefehl
    const warrantCard = card(model.warrant ? 'Haftbefehl aktiv' : 'Haftbefehl', !!model.warrant);
    if (model.warrant) {
      warrantCard.box.insertBefore(
        el(
          'span',
          'wg-phone-police__text',
          `Noch ${model.warrant.daysLeft} Spieltag(e) aktiv (${model.warrant.reason}). Polizei erkennt dich schneller. Beim Gericht (${COURT_LABEL}) zahlen oder Anwalt rufen.`,
        ),
        warrantCard.body,
      );
      const court = el('button', 'wg-phone-btn wg-phone-btn--primary', `Gericht: $${model.courtCost} zahlen`);
      court.type = 'button';
      court.dataset.action = 'court-pay';
      court.disabled = !model.canPayCourt;
      court.addEventListener('click', () => act({ type: 'court_pay' }));
      warrantCard.actions.appendChild(court);
      if (!model.nearCourt) {
        warrantCard.box.insertBefore(el('span', 'wg-phone-police__text', `Nur in der Nähe des Gerichts möglich: ${COURT_LABEL}.`), warrantCard.actions);
      } else if (!model.canPayCourt) {
        warrantCard.box.insertBefore(el('span', 'wg-phone-police__text', `Nicht genug Bargeld (${model.courtCost} $ nötig).`), warrantCard.actions);
      }
    } else {
      warrantCard.box.insertBefore(el('span', 'wg-phone-police__text', 'Kein Haftbefehl. Nach Flucht ab 3 Sternen bleibt einer für 3 Spieltage.'), warrantCard.body);
    }

    // Anwalt
    const lawyerCard = card('Anwalt', false);
    if (model.lawyer) {
      lawyerCard.box.insertBefore(
        el(
          'span',
          'wg-phone-police__text',
          model.lawyer.target === 'warrant'
            ? `Anwalt arbeitet am Haftbefehl – wirkt in ca. ${model.lawyer.readyInSec} s.`
            : `Anwalt bereitet die Fahndungssenkung vor – wirkt in ca. ${model.lawyer.readyInSec} s.`,
        ),
        lawyerCard.body,
      );
    } else if (model.lawyerOffer) {
      lawyerCard.box.insertBefore(
        el(
          'span',
          'wg-phone-police__text',
          `${model.lawyerOffer.label} – kostet $${model.lawyerOffer.cost}, Wartezeit ca. 25 s.`,
        ),
        lawyerCard.body,
      );
      const call = el('button', 'wg-phone-btn wg-phone-btn--primary', `Anwalt anrufen ($${model.lawyerOffer.cost})`);
      call.type = 'button';
      call.dataset.action = 'call-lawyer';
      call.addEventListener('click', () => act({ type: 'call_lawyer' }));
      lawyerCard.actions.appendChild(call);
    } else {
      lawyerCard.box.insertBefore(
        el('span', 'wg-phone-police__text', 'Kein Haftbefehl und keine Fahndung – der Anwalt hat gerade nichts zu tun.'),
        lawyerCard.body,
      );
    }

    // Fahndung
    const wantedCard = card('Fahndung', model.wantedLevel >= 2);
    wantedCard.box.insertBefore(
      el(
        'span',
        'wg-phone-police__text',
        model.wantedLevel > 0
          ? `${model.wantedLevel} Stern(e) · Hitze ${model.heat}/100. Ab 0–1 Sternen wird festgenommen statt geschossen.`
          : 'Keine Fahndung aktiv. Ab 2 Sternen schießt die Polizei, bei 0–1 Sternen nimmt sie dich fest.',
      ),
      wantedCard.body,
    );

    // Bußgelder (per Post / Kontrolle)
    const finesCard = card('Bußgelder', false);
    if (model.fines.length === 0) {
      finesCard.box.insertBefore(el('span', 'wg-phone-police__text', 'Keine Bußgelder.'), finesCard.body);
    } else {
      for (const fine of model.fines) {
        const row = el('div', 'wg-phone-police__card');
        row.append(
          el('strong', 'wg-phone-police__title', `${fine.reason} · $${fine.amount}`),
          el('span', 'wg-phone-police__text', `Spieltag ${fine.day} · ${fine.paid ? 'bezahlt' : 'offen'}`),
        );
        if (!fine.paid) {
          const pay = el('button', 'wg-phone-btn wg-phone-btn--primary', `Zahlen ($${fine.amount})`);
          pay.type = 'button';
          pay.dataset.action = 'fine-pay';
          pay.dataset.fine = fine.id;
          pay.addEventListener('click', () => act({ type: 'pay_fine', id: fine.id }));
          row.appendChild(pay);
        }
        finesCard.box.appendChild(row);
      }
    }

    // Licht (nur im Auto)
    const lightsCard = card('Abblendlicht', false);
    if (model.inVehicle) {
      lightsCard.box.insertBefore(
        el('span', 'wg-phone-police__text', `Abblendlicht ist ${model.lightsOn ? 'an' : 'aus'}. Nachts ohne Licht hält die Polizei dich an.`),
        lightsCard.body,
      );
      const toggle = el('button', 'wg-phone-btn wg-phone-btn--ghost', model.lightsOn ? 'Licht ausschalten' : 'Licht einschalten');
      toggle.type = 'button';
      toggle.dataset.action = 'toggle-lights';
      toggle.addEventListener('click', () => act({ type: 'toggle_lights' }));
      lightsCard.actions.appendChild(toggle);
    } else {
      lightsCard.box.insertBefore(el('span', 'wg-phone-police__text', 'Nur im Auto verfügbar.'), lightsCard.body);
    }

    if (this.policeStatus) wrap.appendChild(el('p', 'wg-phone-note wg-phone-note--status', this.policeStatus));
    wrap.appendChild(
      el('p', 'wg-phone-note', 'Alles per Touch: Strafe zahlen, Anwalt rufen, Gericht oder Licht. Bußgeldbescheide kommen als Nachricht von der Stadtkasse.'),
    );
    return wrap;
  }

  // ------------------------------------------------------------ Notruf (110 / 112)

  private renderNotrufApp(): HTMLElement {
    const wrap = el('div', 'wg-phone-notruf');
    wrap.appendChild(
      el(
        'p',
        'wg-phone-note',
        this.notrufStatus ?? 'Notrufzentrale Neon Bay – wähle 110 (Polizei) oder 112 (Feuerwehr/Krankenwagen).',
      ),
    );
    const list = el('div', 'wg-phone-list');
    const entries: ReadonlyArray<{
      service: 'police' | 'fire' | 'ambulance';
      number: string;
      title: string;
      detail: string;
    }> = [
      { service: 'police', number: '110', title: '110 · Polizei', detail: 'Streife zum Ort schicken' },
      { service: 'fire', number: '112', title: '112 · Feuerwehr', detail: 'Feuer löschen lassen (Feuerwehrauto kommt)' },
      { service: 'ambulance', number: '112', title: '112 · Krankenwagen', detail: 'Sanitäter versorgen Verletzte' },
    ];
    for (const entry of entries) {
      const btn = el('button', 'wg-phone-call-btn wg-phone-notruf-btn');
      btn.type = 'button';
      btn.dataset.call = entry.service;
      btn.dataset.number = entry.number;
      btn.append(el('strong', undefined, entry.title), el('span', 'wg-phone-row__sub', entry.detail));
      btn.addEventListener('click', () => {
        this.opts.onUiSound?.();
        const result = this.opts.onEmergencyCall?.(entry.service) ?? { ok: false, reason: 'unavailable' };
        this.notrufStatus = result.ok
          ? `Notruf ${entry.number} gewählt – ${entry.title.split('·')[1]?.trim() ?? ''} ist unterwegs.`
          : 'Notrufzentrale: Bitte kurz warten und erneut versuchen.';
        this.render();
      });
      list.appendChild(btn);
    }
    wrap.appendChild(list);
    return wrap;
  }

  // ------------------------------------------------------------ Kontakte

  private renderContactsApp(): HTMLElement {
    const wrap = el('div', 'wg-phone-contacts');
    const list = el('div', 'wg-phone-list');

    // Story-Figuren sind immer anrufbar – mit fortschrittsabhängigen Hinweisen.
    for (const character of PHONE_CALL_CHARACTERS) {
      const card = el('div', 'wg-phone-contact');
      card.dataset.contact = character.id;
      const avatar = el('span', 'wg-phone-row__avatar', character.name.slice(0, 1).toUpperCase());
      const body = el('span', 'wg-phone-row__body');
      body.append(
        el('strong', 'wg-phone-row__title', character.name),
        el('span', 'wg-phone-row__role', character.role),
        el('span', 'wg-phone-row__sub', character.info),
      );
      const callBtn = el('button', 'wg-phone-btn wg-phone-btn--primary wg-phone-contact__call', 'Anrufen');
      callBtn.type = 'button';
      callBtn.dataset.action = `call-${character.id}`;
      callBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        this.startCall(character.id);
      });
      card.append(avatar, body, callBtn);
      list.appendChild(card);
    }

    // Weitere bekannte Kontakte aus dem Spielstand (ohne Dubletten zu den Story-Figuren).
    const storyIds = new Set(PHONE_CALL_CHARACTERS.map((entry) => entry.id));
    const others = this.save.phone.contacts
      .filter((contact) => !storyIds.has(contact.id))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
    for (const contact of others) {
      const card = el('div', 'wg-phone-contact');
      card.dataset.contact = contact.id;
      const avatar = el('span', 'wg-phone-row__avatar', contact.name.slice(0, 1).toUpperCase());
      const body = el('span', 'wg-phone-row__body');
      body.append(
        el('strong', 'wg-phone-row__title', contact.name),
        el('span', 'wg-phone-row__role', contact.role),
        el('span', 'wg-phone-row__sub', contact.info),
      );
      const callBtn = el('button', 'wg-phone-btn wg-phone-btn--ghost wg-phone-contact__call', 'Anrufen');
      callBtn.type = 'button';
      callBtn.dataset.action = `call-${contact.id}`;
      callBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        this.startCall(contact.id);
      });
      card.append(avatar, body, callBtn);
      list.appendChild(card);
    }
    wrap.appendChild(list);
    wrap.appendChild(
      el('p', 'wg-phone-note', 'Anrufen: Figur nimmt nach kurzem Klingeln ab und gibt Hinweise passend zu deinem Story-Fortschritt.'),
    );
    return wrap;
  }

  // ------------------------------------------------------------ Anruf, Kamera, Radio, Notizen

  private startCall(callerId: string): void {
    if (this.call) return;
    const storyContact = getCallerDef(callerId);
    const saved = this.save.phone.contacts.find((entry) => entry.id === callerId);
    const name = storyContact?.name ?? saved?.name ?? 'Unbekannt';
    const story = this.save.state.story;
    const hints = callHintsFor(callerId, {
      chapterIndex: story?.chapterIndex ?? 0,
      finished: story?.finished === true,
    });
    const now = Date.now();
    this.call = startPhoneCall(callerId, name, hints, now);
    this.callNow = now;
    this.opts.onUiSound?.();
    this.opts.bus.emit('onPhoneCue', { kind: 'ring' });
    this.render();
  }

  private finishCall(): void {
    const call = this.call;
    if (!call) return;
    const now = Date.now();
    const ended = endPhoneCall(call, now);
    const durationSec = phoneCallDurationSec(ended, now);
    const result = addPhoneCallRecord(this.save.phone, {
      id: ended.id,
      callerId: ended.callerId,
      callerName: ended.callerName,
      at: ended.startedAt,
      durationSec,
    });
    if (result.added) {
      this.save.updatePhone({ calls: result.phone.calls });
      this.save.save('phone');
    }
    this.call = null;
  }

  private renderCallScreen(): HTMLElement {
    const call = this.call;
    const wrap = el('div', 'wg-phone-call');
    if (!call) return wrap;
    const now = Math.max(Date.now(), this.callNow);
    const connected = call.phase === 'connected';
    const avatar = el('div', 'wg-phone-call__avatar', call.callerName.slice(0, 1).toUpperCase());
    const name = el('strong', 'wg-phone-call__name', call.callerName);
    const role = el('span', 'wg-phone-call__role', getCallerDef(call.callerId)?.role ?? 'Kontakt');
    const status = el(
      'p',
      `wg-phone-call__status${connected ? ' is-connected' : ''}`,
      connected ? 'Verbunden' : 'Klingelt …',
    );
    const timer = el('p', 'wg-phone-call__timer', `${Math.max(0, Math.round((now - call.startedAt) / 1000))} s`);
    wrap.append(avatar, name, role, status, timer);

    if (connected) {
      const line = call.subtitles[call.subtitleIndex] ?? call.subtitles[0] ?? '…';
      const sub = el('p', 'wg-phone-call__subtitle', line);
      sub.dataset.subtitle = String(call.subtitleIndex);
      const progress = el('div', 'wg-phone-call__dots');
      for (let i = 0; i < call.subtitles.length; i += 1) {
        progress.appendChild(el('span', `wg-phone-call__dot${i === call.subtitleIndex ? ' is-active' : ''}`));
      }
      wrap.append(sub, progress);
    } else {
      wrap.appendChild(el('p', 'wg-phone-call__hint', 'Die Figur nimmt gleich ab …'));
    }

    const hangup = el('button', 'wg-phone-btn wg-phone-btn--danger wg-phone-call__hangup', 'Auflegen');
    hangup.type = 'button';
    hangup.dataset.action = 'call-hangup';
    hangup.addEventListener('click', () => {
      this.opts.onUiSound?.();
      this.finishCall();
      this.render();
    });
    wrap.appendChild(hangup);
    return wrap;
  }

  private renderCameraApp(): HTMLElement {
    const wrap = el('div', 'wg-phone-camera');
    const viewfinder = el('div', `wg-phone-camera__view${this.flash ? ' is-flash' : ''}`);
    viewfinder.append(
      el('span', 'wg-phone-camera__grid', ''),
      el('span', 'wg-phone-camera__reticle', ''),
    );
    wrap.appendChild(viewfinder);

    const shoot = el('button', 'wg-phone-btn wg-phone-btn--primary wg-phone-camera__shoot', 'Foto aufnehmen (mit Blitz)');
    shoot.type = 'button';
    shoot.dataset.action = 'take-photo';
    shoot.addEventListener('click', () => {
      this.opts.onUiSound?.();
      const data = this.opts.capturePhoto?.() ?? null;
      const now = Date.now();
      const n = this.save.phone.photos.length + 1;
      const result = addPhonePhoto(this.save.phone, {
        id: `photo:${now}:${n}`,
        at: now,
        label: `Foto ${n}`,
        data,
      });
      if (result.added) {
        this.save.updatePhone({ photos: result.phone.photos });
        this.save.save('phone');
        this.photoStatus = data
          ? `Foto ${n} in der Galerie gespeichert.`
          : `Foto ${n} in der Galerie gespeichert (Szene konnte nicht gelesen werden).`;
      } else {
        this.photoStatus = 'Galerie ist voll – lösche zuerst ein Foto.';
      }
      this.flash = true;
      this.render();
      setTimeout(() => {
        this.flash = false;
        if (this.open && this.app === 'camera') this.render();
      }, 180);
    });
    wrap.appendChild(shoot);
    if (this.photoStatus) wrap.appendChild(el('p', 'wg-phone-note wg-phone-note--status', this.photoStatus));

    const photos = this.save.phone.photos;
    wrap.appendChild(el('p', 'wg-phone-section-title', `Galerie (${photos.length})`));
    if (photos.length === 0) {
      wrap.appendChild(el('p', 'wg-phone-empty', 'Noch keine Fotos. Nimm mit dem Knopf oben ein Foto auf.'));
      return wrap;
    }
    const gallery = el('div', 'wg-phone-gallery');
    for (const photo of photos) {
      const card = el('figure', 'wg-phone-gallery__item');
      card.dataset.photo = photo.id;
      if (photo.data) {
        const img = el('img', 'wg-phone-gallery__img');
        img.src = photo.data;
        img.alt = photo.label;
        card.appendChild(img);
      } else {
        card.appendChild(el('div', 'wg-phone-gallery__placeholder', 'Szenenbild'));
      }
      const cap = el('figcaption', 'wg-phone-gallery__cap', photo.label);
      const actions = el('div', 'wg-phone-gallery__actions');
      if (photo.data) {
        const dl = el('a', 'wg-phone-btn wg-phone-btn--ghost wg-phone-btn--small', 'Laden');
        dl.href = photo.data;
        dl.download = `${photo.label.replace(/\s+/g, '-').toLowerCase()}.jpg`;
        actions.appendChild(dl);
      }
      const del = el('button', 'wg-phone-btn wg-phone-btn--danger wg-phone-btn--small', 'Löschen');
      del.type = 'button';
      del.dataset.action = `delete-photo-${photo.id}`;
      del.addEventListener('click', () => {
        this.opts.onUiSound?.();
        const next = deletePhonePhoto(this.save.phone, photo.id);
        if (next !== this.save.phone) {
          this.save.updatePhone({ photos: next.photos });
          this.save.save('phone');
          this.render();
        }
      });
      actions.appendChild(del);
      card.append(cap, actions);
      gallery.appendChild(card);
    }
    wrap.appendChild(gallery);
    return wrap;
  }

  private renderRadioApp(): HTMLElement {
    const wrap = el('div', 'wg-phone-radio');
    const state = this.opts.getRadioState?.() ?? this.save.phone.radio;
    const current = state.stationIndex;
    const muted = state.muted === true;

    const nowPlaying = el('section', 'wg-phone-card wg-phone-card--radio');
    const station = current >= 0 ? RADIO_STATIONS[current] : null;
    nowPlaying.append(
      el('p', 'wg-phone-section-title', 'Jetzt im Radio'),
      el('strong', 'wg-phone-card__title', station ? station.name : 'Radio aus'),
      el('p', 'wg-phone-card__text', station ? station.tagline : 'Wähle einen Sender – im Auto hörbar, beim Aussteigen aus.'),
      el('p', 'wg-phone-card__meta', `${RADIO_STATIONS.length} Sender · Sender wechselt auch mit R im Auto`),
    );
    wrap.appendChild(nowPlaying);

    wrap.appendChild(el('p', 'wg-phone-section-title', 'Sender'));
    const list = el('div', 'wg-phone-list');
    const offRow = el('button', 'wg-phone-row wg-phone-row--select');
    offRow.type = 'button';
    offRow.dataset.radioStation = 'off';
    if (current < 0) offRow.classList.add('is-active');
    offRow.append(el('span', 'wg-phone-row__icon', current < 0 ? '●' : '○'));
    const offBody = el('span', 'wg-phone-row__body');
    offBody.append(el('strong', 'wg-phone-row__title', 'Radio aus'), el('span', 'wg-phone-row__sub', 'Stumm geschaltet'));
    offRow.appendChild(offBody);
    offRow.addEventListener('click', () => this.setRadioStation(-1));
    list.appendChild(offRow);

    for (let i = 0; i < RADIO_STATIONS.length; i += 1) {
      const def = RADIO_STATIONS[i]!;
      const row = el('button', 'wg-phone-row wg-phone-row--select');
      row.type = 'button';
      row.dataset.radioStation = String(i);
      if (current === i) row.classList.add('is-active');
      row.setAttribute('aria-pressed', String(current === i));
      row.append(el('span', 'wg-phone-row__icon', current === i ? '●' : '○'));
      const body = el('span', 'wg-phone-row__body');
      body.append(el('strong', 'wg-phone-row__title', def.name), el('span', 'wg-phone-row__sub', def.tagline));
      row.appendChild(body);
      row.addEventListener('click', () => this.setRadioStation(i));
      list.appendChild(row);
    }
    wrap.appendChild(list);

    const muteBtn = el('button', 'wg-phone-toggle', muted ? 'Stumm: An' : 'Stumm: Aus');
    muteBtn.type = 'button';
    muteBtn.dataset.radioMute = muted ? 'on' : 'off';
    muteBtn.setAttribute('role', 'switch');
    muteBtn.setAttribute('aria-checked', String(muted));
    muteBtn.classList.toggle('is-active', muted);
    muteBtn.addEventListener('click', () => {
      this.opts.onUiSound?.();
      const next = this.opts.onRadioMuted?.(!muted) ?? { stationIndex: current, muted: !muted };
      this.persistRadio(next.stationIndex, next.muted);
      this.radioStatus = next.muted ? 'Radio stumm.' : 'Radio-Ton an.';
      this.render();
    });
    const muteField = el('div', 'wg-phone-field');
    muteField.append(el('span', 'wg-phone-field__label', 'Stumm'), muteBtn);
    wrap.appendChild(muteField);

    const sliderRow = el('div', 'wg-phone-field__slider');
    const slider = el('input', 'wg-phone-slider');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '5';
    slider.value = String(Math.round(this.save.state.settings.radioVolume * 100));
    slider.dataset.mix = 'radio';
    slider.setAttribute('aria-label', 'Radio-Lautstärke');
    const valueLabel = el('span', 'wg-phone-field__value', `${Math.round(this.save.state.settings.radioVolume * 100)} %`);
    slider.addEventListener('input', () => {
      const value = Math.max(0, Math.min(1, Number(slider.value) / 100));
      valueLabel.textContent = `${Math.round(value * 100)} %`;
      this.opts.onRadioVolume?.(value);
    });
    sliderRow.append(slider, valueLabel);
    const volField = el('div', 'wg-phone-field');
    volField.append(el('span', 'wg-phone-field__label', 'Radio-Lautstärke'), sliderRow);
    wrap.appendChild(volField);

    if (this.radioStatus) wrap.appendChild(el('p', 'wg-phone-note wg-phone-note--status', this.radioStatus));
    wrap.appendChild(el('p', 'wg-phone-note', 'Radio im Auto über R weiter oder M stumm (am Handy der RADIO-Knopf). Beim Aussteigen geht das Radio aus, bei Fahndung wird es leiser. Die Lautstärke gilt sofort und wird gespeichert.'));
    return wrap;
  }

  private setRadioStation(index: number): void {
    this.opts.onUiSound?.();
    const state = this.opts.onRadioStation?.(index) ?? { stationIndex: index, muted: this.save.phone.radio.muted };
    this.persistRadio(state.stationIndex, state.muted);
    this.radioStatus = index < 0 ? 'Radio aus.' : `Sender: ${RADIO_STATIONS[index]?.name ?? 'Radio'}.`;
    this.render();
  }

  private persistRadio(stationIndex: number, muted: boolean): void {
    const next = setPhoneRadio(this.save.phone, { stationIndex, muted });
    this.save.updatePhone({ radio: next.radio });
    this.save.save('phone');
  }

  private renderWardrobeApp(): HTMLElement {
    const wrap = el('div', 'wg-phone-wardrobe');
    const save = this.save;
    const wardrobe = save.state.appearance.wardrobe;
    const apply = (next: WardrobeSave): void => {
      save.updateWardrobe(next);
      save.save('manual');
      this.opts.onWardrobeChange?.();
      this.opts.onUiSound?.();
      this.render();
    };
    const itemName = (id: string | null): string => (id ? CLOTHING_ITEM_BY_ID[id]?.name ?? '—' : '—');
    const lookSummary = (look: WardrobeLook): string =>
      `${itemName(look.top)} · ${itemName(look.pants)} · ${itemName(look.shoes)}` +
      `${look.jacket ? ` · ${itemName(look.jacket)}` : ''}${look.hat ? ` · ${itemName(look.hat)}` : ''}` +
      ` · ${HAIR_STYLES.find((s) => s.id === look.hairStyle)?.name ?? look.hairStyle}` +
      ` · ${HAIR_COLOR_BY_ID[look.hairColor]?.name ?? look.hairColor}`;

    wrap.append(
      el('p', 'wg-phone-note', 'Getragene Sachen und drei Outfit-Plätze. Alles wird im Spielstand gespeichert.'),
      el('p', 'wg-phone-section-title', 'Aktuell getragen'),
      el('p', 'wg-phone-row__sub wg-phone-wardrobe__current', lookSummary(currentLook(wardrobe))),
    );

    wrap.appendChild(el('p', 'wg-phone-section-title', 'Outfits (3 Plätze) – schnell wechseln'));
    for (let i = 0; i < 3; i += 1) {
      const slot = wardrobe.slots[i] ?? null;
      const card = el('div', 'wg-phone-card wg-phone-wardrobe__slot');
      card.dataset.outfitSlot = String(i);
      card.append(
        el('strong', 'wg-phone-section-title', `Outfit ${i + 1}`),
        el('span', 'wg-phone-row__sub', slot ? lookSummary(slot) : 'Leer – aktuellen Look speichern'),
      );
      const actions = el('div', 'wg-phone-wardrobe__actions');
      if (slot) {
        const wear = el('button', 'wg-phone-btn wg-phone-btn--primary wg-phone-btn--small', 'Anziehen');
        wear.type = 'button';
        wear.dataset.action = `wear-outfit-${i}`;
        wear.addEventListener('click', () => {
          const result = applyOutfitSlot(wardrobe, i);
          if (result.ok) apply(result.wardrobe);
        });
        const del = el('button', 'wg-phone-btn wg-phone-btn--ghost wg-phone-btn--small', 'Löschen');
        del.type = 'button';
        del.dataset.action = `clear-outfit-${i}`;
        del.addEventListener('click', () => apply(clearOutfitSlot(wardrobe, i)));
        actions.append(wear, del);
      }
      const store = el('button', 'wg-phone-btn wg-phone-btn--ghost wg-phone-btn--small', slot ? 'Überschreiben' : 'Speichern');
      store.type = 'button';
      store.dataset.action = `save-outfit-${i}`;
      store.addEventListener('click', () => {
        const result = saveOutfitSlot(wardrobe, i);
        if (result.ok) apply(result.wardrobe);
      });
      actions.appendChild(store);
      card.appendChild(actions);
      wrap.appendChild(card);
    }

    const chip = (label: string, active: boolean, color: number | null, action: string, onClick: () => void): HTMLButtonElement => {
      const btn = el('button', `wg-phone-wardrobe__chip${active ? ' is-active' : ''}`);
      btn.type = 'button';
      btn.dataset.action = action;
      if (color !== null) {
        const sw = el('span', 'wg-phone-wardrobe__swatch');
        sw.style.background = `#${color.toString(16).padStart(6, '0')}`;
        btn.appendChild(sw);
      }
      btn.appendChild(el('span', 'wg-phone-wardrobe__chip-label', label));
      btn.addEventListener('click', () => {
        this.opts.onUiSound?.();
        onClick();
      });
      return btn;
    };

    for (const slot of CLOTHING_SLOT_ORDER) {
      const owned = wardrobe.owned
        .map((id) => CLOTHING_ITEM_BY_ID[id])
        .filter((item): item is NonNullable<typeof item> => item !== undefined && item.slot === slot);
      wrap.appendChild(el('p', 'wg-phone-section-title', CLOTHING_SLOT_LABELS[slot]));
      const grid = el('div', 'wg-phone-wardrobe__grid');
      for (const item of owned) {
        const active = slot === 'jacket' || slot === 'hat'
          ? wardrobe.equipped[slot] === item.id
          : wardrobe.equipped[slot] === item.id && wardrobe.custom;
        grid.appendChild(
          chip(item.name, active, item.color, `equip-${item.id}`, () => apply(equipClothing(wardrobe, item.id))),
        );
      }
      if ((slot === 'jacket' || slot === 'hat') && wardrobe.equipped[slot] !== null) {
        grid.appendChild(
          chip(slot === 'jacket' ? 'Ohne Jacke' : 'Ohne Hut', false, null, `unequip-${slot}`, () =>
            apply(equipClothing(wardrobe, null, slot)),
          ),
        );
      }
      wrap.appendChild(grid);
    }

    wrap.appendChild(el('p', 'wg-phone-section-title', 'Frisur (vom Friseur)'));
    const hairGrid = el('div', 'wg-phone-wardrobe__grid');
    for (const style of HAIR_STYLES) {
      if (!wardrobe.ownedHairStyles.includes(style.id)) continue;
      hairGrid.appendChild(
        chip(style.name, wardrobe.hairStyle === style.id, null, `hair-style-${style.id}`, () =>
          apply({ ...wardrobe, hairStyle: style.id, custom: true, slots: [...wardrobe.slots] }),
        ),
      );
    }
    for (const color of HAIR_COLORS) {
      if (!wardrobe.ownedHairColors.includes(color.id)) continue;
      hairGrid.appendChild(
        chip(color.name, wardrobe.hairColor === color.id, color.color, `hair-color-${color.id}`, () =>
          apply({ ...wardrobe, hairColor: color.id, custom: true, slots: [...wardrobe.slots] }),
        ),
      );
    }
    wrap.appendChild(hairGrid);
    wrap.appendChild(el('p', 'wg-phone-note', 'Neue Teile und Haarschnitte gibt es bei Faden & Form (Neon Strip) und Schere & Stil (Palmenhain).'));
    return wrap;
  }

  private renderNotesApp(): HTMLElement {
    const wrap = el('div', 'wg-phone-notes');
    const input = el('textarea', 'wg-phone-notes__input');
    input.rows = 2;
    input.maxLength = 280;
    input.placeholder = 'Kurze Notiz (z. B. Treffpunkt, Geheimcode, Vorhaben) …';
    input.setAttribute('aria-label', 'Neue Notiz');
    input.value = this.noteDraft;
    input.addEventListener('input', () => {
      this.noteDraft = input.value;
    });
    const saveBtn = el('button', 'wg-phone-btn wg-phone-btn--primary', 'Notiz speichern');
    saveBtn.type = 'button';
    saveBtn.dataset.action = 'add-note';
    saveBtn.addEventListener('click', () => {
      const text = this.noteDraft.trim();
      if (!text) {
        this.noteStatus = 'Bitte erst etwas schreiben.';
        this.render();
        return;
      }
      this.opts.onUiSound?.();
      const now = Date.now();
      const result = addPhoneNote(this.save.phone, {
        id: `note:${now}:${this.save.phone.notes.length}`,
        text,
        at: now,
      });
      if (result.added) {
        this.save.updatePhone({ notes: result.phone.notes });
        this.save.save('phone');
        this.noteDraft = '';
        this.noteStatus = 'Notiz im Spielstand gespeichert.';
      } else {
        this.noteStatus = 'Notiz konnte nicht gespeichert werden.';
      }
      this.render();
    });
    wrap.append(input, saveBtn);
    if (this.noteStatus) wrap.appendChild(el('p', 'wg-phone-note wg-phone-note--status', this.noteStatus));

    const notes = this.save.phone.notes;
    wrap.appendChild(el('p', 'wg-phone-section-title', `Gespeicherte Notizen (${notes.length})`));
    if (notes.length === 0) {
      wrap.appendChild(el('p', 'wg-phone-empty', 'Noch keine Notizen. Schreibe oben einen kurzen Text und speichere ihn.'));
      return wrap;
    }
    const list = el('div', 'wg-phone-list');
    for (const note of notes) {
      const row = el('div', 'wg-phone-note-card');
      row.dataset.note = note.id;
      const body = el('span', 'wg-phone-row__body');
      body.append(
        el('span', 'wg-phone-note-card__text', note.text),
        el('span', 'wg-phone-card__meta', formatTime(note.at)),
      );
      const del = el('button', 'wg-phone-btn wg-phone-btn--danger wg-phone-btn--small', 'Löschen');
      del.type = 'button';
      del.dataset.action = `delete-note-${note.id}`;
      del.addEventListener('click', () => {
        this.opts.onUiSound?.();
        const next = deletePhoneNote(this.save.phone, note.id);
        if (next !== this.save.phone) {
          this.save.updatePhone({ notes: next.notes });
          this.save.save('phone');
          this.render();
        }
      });
      row.append(body, del);
      list.appendChild(row);
    }
    wrap.appendChild(list);
    return wrap;
  }

  // ------------------------------------------------------------ Einstellungen

  private renderSettingsApp(): HTMLElement {
    const wrap = el('div', 'wg-phone-settings');
    const settings = this.save.state.settings;

    const field = (label: string, node: HTMLElement): HTMLElement => {
      const row = el('div', 'wg-phone-field');
      row.appendChild(el('span', 'wg-phone-field__label', label));
      row.appendChild(node);
      return row;
    };

    const volumeRow = el('div', 'wg-phone-field__slider');
    const slider = el('input', 'wg-phone-slider');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '5';
    slider.value = String(Math.round(settings.volume * 100));
    slider.setAttribute('aria-label', 'Lautstärke');
    const volValue = el('span', 'wg-phone-field__value', `${Math.round(settings.volume * 100)} %`);
    slider.addEventListener('input', () => {
      const value = Math.max(0, Math.min(1, Number(slider.value) / 100));
      volValue.textContent = `${Math.round(value * 100)} %`;
      this.opts.onVolume(value);
    });
    volumeRow.append(slider, volValue);
    wrap.appendChild(field('Gesamtlautstärke', volumeRow));

    const mixSliders: Array<[
      string,
      string,
      number,
      ((volume: number) => void) | undefined,
    ]> = [
      ['Effekte', 'sfx', settings.sfxVolume, this.opts.onSfxVolume],
      ['Umgebung', 'ambience', settings.ambienceVolume, this.opts.onAmbienceVolume],
      ['Musik', 'music', settings.musicVolume, this.opts.onMusicVolume],
      ['Radio', 'radio', settings.radioVolume, this.opts.onRadioVolume],
      ['Stimmen', 'voice', settings.voiceVolume, this.opts.onVoiceVolume],
    ];
    for (const [label, key, current, onChange] of mixSliders) {
      const row = el('div', 'wg-phone-field__slider');
      const input = el('input', 'wg-phone-slider');
      input.type = 'range';
      input.min = '0';
      input.max = '100';
      input.step = '5';
      input.value = String(Math.round(current * 100));
      input.dataset.mix = key;
      input.setAttribute('aria-label', `Lautstärke ${label}`);
      const valueLabel = el('span', 'wg-phone-field__value', `${Math.round(current * 100)} %`);
      input.addEventListener('input', () => {
        const value = Math.max(0, Math.min(1, Number(input.value) / 100));
        valueLabel.textContent = `${Math.round(value * 100)} %`;
        onChange?.(value);
      });
      row.append(input, valueLabel);
      wrap.appendChild(field(label, row));
    }

    const segments = <T extends string>(
      label: string,
      options: ReadonlyArray<[T, string]>,
      current: T,
      onPick: (value: T) => void,
      dataKey: string,
    ): void => {
      const group = el('div', 'wg-phone-seg');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', label);
      for (const [value, text] of options) {
        const btn = el('button', 'wg-phone-seg__btn', text);
        btn.type = 'button';
        btn.dataset[dataKey] = value;
        const active = value === current;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
        btn.addEventListener('click', () => {
          this.opts.onUiSound?.();
          onPick(value);
          this.render();
        });
        group.appendChild(btn);
      }
      wrap.appendChild(field(label, group));
    };

    segments<LookSensitivity>(
      'Kamera-Empfindlichkeit',
      [
        ['low', 'Niedrig'],
        ['normal', 'Normal'],
        ['high', 'Hoch'],
      ],
      settings.lookSensitivity,
      (value) => this.opts.onLookSensitivity(value),
      'look',
    );

    segments<CarCameraMode>(
      'Kamera im Auto',
      [
        ['near', 'Nah'],
        ['medium', 'Mittel'],
        ['far', 'Weit'],
        ['ego', 'Ego'],
        ['cinematic', 'Kino'],
      ],
      settings.carCameraMode,
      (value) => this.opts.onCarCameraMode(value),
      'carcam',
    );

    segments<CrouchMode>(
      'Ducken',
      [
        ['hold', 'Halten'],
        ['toggle', 'Umschalten'],
      ],
      settings.crouchMode,
      (value) => this.opts.onCrouchMode(value),
      'crouch',
    );

    const toggle = (label: string, on: boolean, dataKey: string, onToggle: (next: boolean) => void): void => {
      const btn = el('button', 'wg-phone-toggle', on ? 'An' : 'Aus');
      btn.type = 'button';
      btn.dataset[dataKey] = on ? 'on' : 'off';
      btn.setAttribute('role', 'switch');
      btn.setAttribute('aria-checked', String(on));
      btn.classList.toggle('is-active', on);
      btn.addEventListener('click', () => {
        this.opts.onUiSound?.();
        onToggle(!on);
        this.render();
      });
      wrap.appendChild(field(label, btn));
    };
    toggle('Hintergrundmusik', settings.musicEnabled, 'music', (next) => this.opts.onMusicEnabled?.(next));
    toggle('Zielhilfe', settings.aimAssist, 'aimassist', (next) => this.opts.onAimAssist(next));
    toggle('Vibration', settings.vibration, 'vibration', (next) => this.opts.onVibration(next));
    toggle('Banden-Rache', settings.gangRetaliation !== false, 'gangretal', (next) =>
      this.opts.onGangRetaliation?.(next),
    );
    toggle('KI-Gespräche (Beta)', settings.llmDialogue === true, 'llm', (next) =>
      this.opts.onLlmDialogue?.(next),
    );
    wrap.appendChild(
      el(
        'p',
        'wg-phone-note',
        'KI-Gespräche: kleines Sprachmodell im Browser (WebLLM/WebGPU), ca. 0,7 GB Download, viel Grafikspeicher nötig – auf Handys nur High-End. Ohne Modell bleiben die festen Antworten.',
      ),
    );

    wrap.appendChild(el('p', 'wg-phone-note', 'Diese Einstellungen gelten sofort und werden im Spielstand gespeichert.'));
    return wrap;
  }

  // ------------------------------------------------------------ Reviere (Banden)

  private renderGangsApp(): HTMLElement {
    const wrap = el('div', 'wg-phone-gangs');
    const model: PhoneGangModel = this.opts.getGangModel?.() ?? {
      gangs: [],
      activeContract: null,
      offers: [],
      incomeTotal: 0,
      captures: 0,
      contractsDone: 0,
      defenseWins: 0,
      retaliationEnabled: true,
    };
    if (model.gangs.length === 0) {
      wrap.appendChild(el('p', 'wg-phone-empty', 'Keine Bandendaten verfügbar.'));
      return wrap;
    }

    let ownedCount = 0;
    for (const gang of model.gangs) {
      for (const territory of gang.territories) {
        if (territory.owner === 'player') ownedCount += 1;
      }
    }
    const summary = el('section', 'wg-phone-card wg-phone-gangs__summary');
    summary.append(
      el('p', 'wg-phone-section-title', 'Banden & Reviere'),
      el(
        'p',
        'wg-phone-gangs__lead',
        `Eigene Reviere: ${ownedCount}/${model.gangs.length} · Einnahmen gesamt: ${formatPhoneCash(model.incomeTotal)}`,
      ),
      el(
        'p',
        'wg-phone-card__meta',
        `Übernahmen: ${model.captures} · Aufträge: ${model.contractsDone} · Verteidigt: ${model.defenseWins}`,
      ),
    );
    wrap.appendChild(summary);

    if (model.activeContract) {
      const c = model.activeContract;
      const card = el('section', 'wg-phone-card wg-phone-gangs__contract');
      card.dataset.gangActive = c.id;
      card.append(
        el('p', 'wg-phone-section-title', 'Laufender Auftrag'),
        el('strong', 'wg-phone-row__title', c.title),
        el('span', 'wg-phone-row__sub', `${c.gangName} · ${c.objective}`),
        el(
          'span',
          'wg-phone-card__meta',
          `${c.progressText} · ${formatPhoneTime(c.timeLeftSec)} · Lohn ${formatPhoneCash(c.reward)}`,
        ),
      );
      const cancel = el('button', 'wg-phone-btn wg-phone-btn--danger wg-phone-btn--small', 'Auftrag abbrechen');
      cancel.type = 'button';
      cancel.dataset.gangCancel = '1';
      cancel.addEventListener('click', () => {
        this.opts.onUiSound?.();
        this.opts.onCancelGangContract?.();
        this.render();
      });
      card.appendChild(cancel);
      wrap.appendChild(card);
    }

    wrap.appendChild(
      el(
        'p',
        'wg-phone-note',
        `Respekt: ab +${RESPECT_FRIENDLY} freundlich (Waffenstillstand, Gruß), ab ${RESPECT_HOSTILE} feindlich (Angriff im eigenen Revier). Jedes eigene Revier zahlt alle 3 Min. Spielzeit ${formatPhoneCash(INCOME_PER_TERRITORY)}.`,
      ),
    );
    if (!model.retaliationEnabled) {
      wrap.appendChild(
        el('p', 'wg-phone-note', 'Banden-Rache ist in den Einstellungen aus – Reviere werden nicht zurückerobert.'),
      );
    }

    for (const gang of model.gangs) {
      const card = el('section', 'wg-phone-card wg-phone-gang');
      card.dataset.gang = gang.id;
      card.style.setProperty('--gang-color', gang.color);
      const head = el('div', 'wg-phone-gang__head');
      head.append(
        el('span', 'wg-phone-gang__dot', ''),
        el('strong', 'wg-phone-row__title', gang.name),
        el('span', `wg-phone-gang__stance is-${gang.stance}`, STANCE_LABELS[gang.stance] ?? gang.stance),
      );
      card.appendChild(head);
      card.appendChild(el('p', 'wg-phone-row__sub', `${gang.districtName} · ${gang.outfitLabel}`));
      card.appendChild(el('p', 'wg-phone-card__meta', `Waffen: ${gang.weaponLabel} · Auto: ${gang.carLabel}`));

      const barWrap = el('div', 'wg-phone-gang__bar');
      const fill = el('span', 'wg-phone-gang__fill');
      const pct = ((gang.respect - RESPECT_MIN) / (RESPECT_MAX - RESPECT_MIN)) * 100;
      fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      const zero = el('span', 'wg-phone-gang__zero');
      zero.style.left = `${((0 - RESPECT_MIN) / (RESPECT_MAX - RESPECT_MIN)) * 100}%`;
      barWrap.append(fill, zero);
      card.appendChild(barWrap);

      const ownedText = gang.territories
        .map((t) => `${t.name}: ${t.owner === 'player' ? 'Deine Crew' : gang.shortName}`)
        .join(' · ');
      card.appendChild(el('p', 'wg-phone-card__meta', `Respekt ${gang.respect} · ${ownedText}`));
      if (gang.incomeInSec !== null) {
        card.appendChild(el('p', 'wg-phone-card__meta', `Nächste Einnahme in ca. ${formatPhoneTime(gang.incomeInSec)}`));
      }
      card.appendChild(el('p', 'wg-phone-card__meta', `„${gang.motto}“`));

      const offer = model.offers.find((entry) => entry.gangId === gang.id);
      if (offer) {
        const btn = el(
          'button',
          'wg-phone-btn wg-phone-btn--primary wg-phone-btn--small',
          `Auftrag: ${offer.title} (${formatPhoneCash(offer.reward)})`,
        );
        btn.type = 'button';
        btn.dataset.gangOffer = offer.id;
        btn.disabled = model.activeContract !== null;
        btn.addEventListener('click', () => {
          this.opts.onUiSound?.();
          const ok = this.opts.onStartGangContract?.(offer.id);
          if (ok) this.render();
        });
        card.appendChild(btn);
        card.appendChild(
          el(
            'p',
            'wg-phone-card__meta',
            `${offer.kindLabel} · ${offer.tagline} · Zeit ${formatPhoneTime(offer.timeLimitSec)}`,
          ),
        );
      }
      wrap.appendChild(card);
    }
    return wrap;
  }

  // ------------------------------------------------------------ Bank

  private renderBankApp(): HTMLElement {
    const wrap = el('div', 'wg-phone-bank');
    const save: GameSave = this.save.state;
    wrap.appendChild(
      el(
        'p',
        'wg-phone-card__meta',
        `Kiezpakete: ${save.pickups.collected.length} · Missionen: ${save.missions.completed.length}`,
      ),
    );
    wrap.appendChild(
      renderBankPhoneApp(this.save.state, (action) => {
        const result = this.opts.onBankAction?.(action) ?? { ok: false, message: 'Nicht verfügbar' };
        if (result.ok) this.render();
        return result;
      }),
    );

    // Überweisungen an Story-Figuren (ab v5.3).
    const transferCard = el('section', 'wg-phone-card wg-phone-card--transfer');
    transferCard.appendChild(el('p', 'wg-phone-section-title', 'Überweisung an Figur'));
    const recipientField = el('div', 'wg-phone-field');
    recipientField.appendChild(el('span', 'wg-phone-field__label', 'Empfänger'));
    const select = el('select', 'wg-phone-select');
    select.setAttribute('aria-label', 'Empfänger');
    for (const character of PHONE_CALL_CHARACTERS) {
      const option = el('option', undefined, `${character.name} · ${character.role}`);
      option.value = character.id;
      if (character.id === this.bankRecipient) option.selected = true;
      select.appendChild(option);
    }
    select.addEventListener('change', () => {
      this.bankRecipient = select.value;
      this.bankStatus = null;
    });
    recipientField.appendChild(select);
    transferCard.appendChild(recipientField);

    const amountField = el('div', 'wg-phone-field');
    amountField.appendChild(el('span', 'wg-phone-field__label', 'Betrag ($)'));
    const amountInput = el('input', 'wg-phone-input');
    amountInput.type = 'number';
    amountInput.min = '1';
    amountInput.step = '1';
    amountInput.value = '50';
    amountInput.setAttribute('aria-label', 'Betrag in Dollar');
    amountField.appendChild(amountInput);
    const quick = el('div', 'wg-phone-seg');
    for (const value of [10, 50, 100, 250]) {
      const btn = el('button', 'wg-phone-seg__btn', `${value} $`);
      btn.type = 'button';
      btn.dataset.amount = String(value);
      btn.addEventListener('click', () => {
        amountInput.value = String(value);
      });
      quick.appendChild(btn);
    }
    amountField.appendChild(quick);
    transferCard.appendChild(amountField);

    const sendBtn = el('button', 'wg-phone-btn wg-phone-btn--primary', 'Überweisen');
    sendBtn.type = 'button';
    sendBtn.dataset.action = 'bank-transfer';
    sendBtn.addEventListener('click', () => {
      this.opts.onUiSound?.();
      const amount = Math.round(Number(amountInput.value));
      const recipient = getCallerDef(this.bankRecipient);
      const check = validateBankTransfer(this.save.state.player.cash, amount, this.bankRecipient);
      if (!check.ok || !recipient) {
        this.bankStatus = check.message;
        this.render();
        return;
      }
      const result = this.opts.onTransfer?.(recipient.id, recipient.name, amount);
      if (result && !result.ok) {
        this.bankStatus = result.message;
        this.render();
        return;
      }
      if (!result) {
        this.save.updatePlayer({ cash: this.save.state.player.cash - amount });
      }
      const now = Date.now();
      const tx = addPhoneTransaction(this.save.phone, {
        id: `tx:transfer:${now}:${this.save.phone.transactions.length}:${amount}`,
        label: `Überweisung an ${recipient.name}`,
        amount: -amount,
        at: now,
        kind: 'other',
      });
      if (tx.added) this.save.updatePhone({ transactions: tx.phone.transactions });
      this.save.save('phone');
      this.bankStatus = `${formatPhoneCash(amount)} an ${recipient.name} überwiesen.`;
      this.render();
    });
    transferCard.appendChild(sendBtn);
    if (this.bankStatus) transferCard.appendChild(el('p', 'wg-phone-note wg-phone-note--status', this.bankStatus));
    wrap.appendChild(transferCard);

    wrap.appendChild(el('p', 'wg-phone-section-title', 'Letzte Transaktionen'));
    const transactions = save.phone.transactions;
    if (transactions.length === 0) {
      wrap.appendChild(el('p', 'wg-phone-empty', 'Noch keine Transaktionen. Käufe, Verkäufe und Strafen erscheinen hier.'));
      return wrap;
    }
    const list = el('div', 'wg-phone-list');
    for (const tx of transactions) {
      const row = el('div', 'wg-phone-tx');
      row.dataset.kind = tx.kind;
      const body = el('span', 'wg-phone-row__body');
      const time = formatTime(tx.at);
      body.append(
        el('strong', 'wg-phone-row__title', tx.label),
        el('span', 'wg-phone-row__sub', `${TX_KIND_LABEL[tx.kind]}${time ? ` · ${time}` : ''}`),
      );
      const amount = el(
        'span',
        `wg-phone-tx__amount ${tx.amount < 0 ? 'is-neg' : 'is-pos'}`,
        `${tx.amount < 0 ? '−' : '+'}${formatPhoneCash(Math.abs(tx.amount))}`,
      );
      row.append(body, amount);
      list.appendChild(row);
    }
    wrap.appendChild(list);
    return wrap;
  }
}
