import * as THREE from 'three';
import { GameAudio } from './audio/GameAudio';
import { AudioEngine } from './core/AudioEngine';
import { EventBus } from './core/EventBus';
import type { WebGtaEvents } from './core/events';
import { GameLoop } from './core/GameLoop';
import { InputManager, isTouchCapable } from './core/InputManager';
import { PerfMeter } from './core/PerfMeter';
import { MissionSystem } from './missions/MissionSystem';
import { MISSION_DEFS, MISSION_ORDER } from './missions/types';
import { JobsSystem } from './jobs/JobsSystem';
import { JOB_DEFS, JOB_ORDER, isJobId, type JobId } from './jobs/jobTypes';
import { Jobs2System, type Jobs2MapMarker } from './jobs2/Jobs2System';
import { JOBS2_DEFS, JOBS2_ORDER, isJobs2JobId, jobs2PhoneJobList, type Jobs2JobId } from './jobs2/jobs2Data';
import { ShiftsSystem, type ShiftSystemMapMarker } from './jobs/ShiftsSystem';
import { IndustrySystem, industryPhoneJobList } from './industry/IndustrySystem';
import { INDUSTRY_MAP_MARKERS, type IndustryJobId } from './industry/industryPlan';
import {
  SHIFT_DEFS,
  SHIFT_ORDER,
  isShiftJobId,
  shiftMapOverview,
  shiftsPhoneJobList,
  type ShiftJobId,
} from './jobs/shiftsData';
import type { MiniGameSystem } from './minigames/MiniGameSystem';
import {
  MINIGAME_DEFS,
  MINIGAME_ORDER,
  formatMinigameRecord,
  minigamesPhoneList,
  type MiniGameId,
} from './minigames/minigamesData';
import {
  getCurrentBeat,
  getCurrentChapter,
  getEndingEffects,
  getFreeRoamOpenItems,
  isChapterCompleted,
  isChapterUnlocked,
} from './story/storyState';
import { STORY_CHAPTERS } from './story/storyData';
import { STORY_MISSION_DEFS } from './story/missions/storyMissionsData';
import type { StoryMissionId } from './story/missions/storyMissionTypes';
import { StoryMissionSystem } from './story/missions/StoryMissionSystem';
import { SideMissionSystem } from './sidemissions/SideMissionSystem';
import {
  SIDE_MISSION_DEFS,
  SIDE_MISSION_PHONE_PREFIX,
  isSideMissionId,
  sideMissionMapMarkers,
  sideMissionPhoneJobList,
  type SideMissionId,
} from './sidemissions/sideMissionsData';
import { StreetJobsSystem } from './streetjobs/StreetJobsSystem';
import {
  STREET_JOB_DEFS,
  STREET_JOB_FRAUD_HEAT,
  STREET_JOB_PHONE_PREFIX,
  streetJobMapMarkers,
  streetJobPhoneJobList,
} from './streetjobs/streetJobsData';
import { LandStorySystem } from './landstory/LandStorySystem';
import { LAND_MISSION_DEFS, LAND_MISSION_ORDER, LAND_STORY_START } from './landstory/landStoryData';
import { getNextOpenLandMission, getLandStoryProgressText } from './landstory/landStoryCore';
import type { LandMissionId } from './landstory/landStoryTypes';
import { CityLifeSystem } from './citylife/CityLifeSystem';
import { StreetLifeSystem } from './streetlife/StreetLifeSystem';
import { AnimalSystem } from './animals/AnimalSystem';
import { GangsSystem, type GangMapMarker } from './gangs/GangsSystem';
import { HeistsSystem, type HeistMapMarker } from './heists/HeistsSystem';
import { HEIST_DEFS, HEIST_IDS, heistCooldownDaysLeft } from './heists/heistData';
import {
  dailyDiscountPct,
  markDailyFlag,
  recordDailyEvent,
  syncDailyTasks,
  type DailyEligibility,
  type DailyEvent,
  type DailyEventKind,
  type DailyTasksSave,
} from './daily/dailyTasks';
import { AuctionSystem } from './auction/AuctionSystem';
import { WorkshopBusinessSystem } from './workshopBusiness/WorkshopBusinessSystem';
import {
  CONTRACT_COLLECT_TARGETS,
  CONTRACT_OFFERS,
  GANGS,
  GANG_IDS,
  INCOME_INTERVAL_SEC,
  TERRITORIES,
  TERRITORY_IDS,
  contractOfferById,
  stanceForRespect,
  territoryOfGang,
  type GangId,
  type GangStance,
  type TerritoryId,
} from './gangs/gangData';
import { MilitarySystem } from './military/MilitarySystem';
import type { ChristmasSystem } from './christmas/ChristmasSystem';
import type { FestivalYearSystem } from './festivals/FestivalYearSystem';
import type { TournamentSystem } from './tournaments/TournamentSystem';
import { TOURNAMENT_ORDER, TOURNAMENT_VENUES } from './tournaments/tournamentData';
import {
  CHRISTMAS_ITEMS,
  CHRISTMAS_MARKET,
  CHRISTMAS_MISSION,
  CHRISTMAS_VILLAGE,
} from './christmas/christmasData';
import { SEASONAL_FESTIVALS } from './festivals/festivalYearData';
import { AirportWorld } from './airport/AirportWorld';
import { FlightSchoolSystem } from './airport/FlightSchoolSystem';
import { AIRPORT, AIRPORT_TAXI_POINT, airportColliders } from './airport/airportPlan';
import type { CityEventKind } from './citylife/cityLifeData';
import type { PhoneCarCallResult, PhoneGangModel, PhoneMapModel, PhoneMissionModel } from './phone/PhoneUi';
import { PHONE_CAR_CALL_DELAY_MS, landStoryPhoneModel, planCarCall } from './phone/phoneState';
import { NaviSystem } from './nav/NaviSystem';
import type { NavTarget } from './nav/navTypes';
import { planTeleport, DEFAULT_TELEPORT_VEHICLE } from './nav/teleportPlan';
import { StoryDirector } from './story/StoryDirector';
import './story/ui/StoryUi.css';
import {
  advanceTime,
  evaluateDayCycle,
  formatClock,
  getDayPhase,
  type DayCycleState,
} from './gfx/dayCycle';
import {
  LoadingTracker,
  LOADING_RETRY_LABEL,
  bootErrorMessage,
  loadingFailureMessage,
  startErrorDetailMessage,
  type LoadingStepId,
} from './stability/loading';
import {
  CrashLog,
  classifyCrash,
  crashOverlayCopy,
  memoryFullMessage,
  webglUnavailableMessage,
  type CrashKind,
} from './stability/crashGuard';
import {
  NETWORK_BACK_MESSAGE,
  NETWORK_OFFLINE_MESSAGE,
  NETWORK_RETRY_LABEL,
  NetworkWatch,
  backgroundReturn,
} from './stability/recovery';
import { GameRenderer } from './gfx/GameRenderer';
import { PedestrianWeather } from './vfx/PedestrianWeather';
import {
  SEASON_LABELS,
  WEATHER_LABELS,
  isSeason,
  seasonForDay,
  weatherVisibilityFactor,
  type Season,
  type WeatherKind,
  type WeatherState,
} from './gfx/weather';
import {
  GRAPHICS_PRESETS,
  GRAPHICS_PRESET_NAMES,
  detectPresetFromGpu,
  isValidPresetName,
  presetSwitchHint,
  readDeviceInfo,
  readRendererString,
  type GraphicsPresetName,
} from './gfx/GraphicsPresets';
import type { WorldBox } from './player/collision';
import type { WeaponId } from './core/events';
import { PLAYER_START, WEAPON_ORDER, WEAPONS } from './player/playerConfig';
import { PlayerModule } from './player/PlayerModule';
import { canDriveByVehicle, canDriveByWeapon, firstDriveByWeapon } from './player/driveBy';
import { PoliceSystem, WANTED_THRESHOLDS } from './police';
import { PrisonSystem } from './police/PrisonSystem';
import { DailyPoliceSystem } from './police/DailyPoliceSystem';
import { speedLimitAt } from './police/dailyPolice';
import { EmergencySystem } from './emergency/EmergencySystem';
import { findTireHit, type TireTarget } from './vehicle/tires';
import { canBoardPassengers, canSmashLightProps } from './vehicle/attachments';
import { LoaderCarrySystem } from './vehicle/LoaderCarrySystem';
import {
  START_OWNED_VEHICLE,
  SaveManager,
  createDefaultSave,
  lookSensitivityFactor,
  type GameSave,
  type WeaponsSave,
} from './save/SaveManager';
import { RuralAmbience } from './rural/RuralAmbience';
import { CountrysideSystem } from './rural/CountrysideSystem';
import { COUNTRYSIDE_ACTIONS, countrysideMapMarkers, countrysidePhotoMotifAt } from './rural/countrysidePlan';
import { ViewpointSystem } from './outskirts/ViewpointSystem';
import { isInOutskirtsTunnel, photoMotifAt } from './outskirts/mountainPlan';
import { activePlayTimeDelta, travelDelta } from './save/playStats';
import { fpsLimitValue } from './save/gameSettings';
import { TrafficSystem, type PlayerVehicleInfo, type TrafficCarKind } from './traffic';
import { TrainSystem, TRAIN_LINES } from './train';
import { NpcSystem } from './npc/NpcSystem';
import { NpcLlmChat } from './npc/NpcLlmChat';
import { StreetTalkSystem } from './npc/StreetTalkSystem';
import { VOICE_PROFILES, voiceProfileForNpc, voiceProfileForSpeaker, type VoiceProfileId } from './audio/VoiceLines';
import { Shops } from './gameplay/Shops';
import { ArmoryPanel } from './gameplay/ArmoryPanel';
import { defaultWeaponSlots } from './player/armory';
import { Autohaus } from './gameplay/Autohaus';
import type { Interiors } from './gameplay/Interiors';
import type { BusinessSystem } from './business/BusinessSystem';
import { BUSINESS_ORDER, isBusinessId, type BusinessId } from './business/businessData';
import { ParachuteLaunch } from './gameplay/ParachuteLaunch';
import {
  SAFEHOUSE_BY_ID,
  SAFEHOUSES,
  advanceTimeForSleep,
  planSleepToMorning,
  reduceWantedAfterSleep,
  safehouseExitPosition,
} from './gameplay/safehouseData';
import {
  applyDrinkBuff,
  buffSpeedMultiplier,
  buyAlarm,
  hasAlarm,
  payRent,
  planMove,
  registerRent,
  resolveBurglary,
  rollBurglaryDay,
  settleRentDay,
  tickBuff,
  type HomeLifeSave,
} from './gameplay/homeLifeData';
import type { HomePhoneAction, HomePhoneResult } from './gameplay/homeLifePhoneUi';
import {
  PROPERTY_BY_ID,
  buyProperty,
  loanLimit,
  ownedPropertyIds,
  payLoanRate,
  renovateProperty,
  settleBankDay,
  settleLoanEarly,
  setLoanAutoPay,
  takeLoan,
  transferBankMoney,
  type BankActionResult,
} from './bank/bankData';
import type { BankPhoneAction, BankPhoneResult } from './bank/bankPhoneUi';
import { GARAGES, garageGate, taxiPriceForDistance } from './gameplay/garageData';
import { outfitById, type OutfitId } from './player/outfits';
import { AppearanceSystem, type AppearanceShopKind } from './appearance/AppearanceSystem';
import { currentLook, legacyLookColors, resolveLookColors } from './appearance/clothingData';
import { INTERIOR_BY_ID, doorExitPosition } from './gameplay/interiorData';
import { KIEZPAKETE } from './gameplay/extrasData';
import type { PauseMapMarker, PauseMapModel, PauseMissionItem, PauseTaxiDestination } from './ui/pauseModel';
import { Extras } from './gameplay/Extras';
import { AchievementManager } from './gameplay/Achievements';
import { CareerSystem } from './career/CareerSystem';
import type { CollectionsSystem } from './collections/CollectionsSystem';
import { getCollectionMapAreas } from './collections/collectionData';
import type { LeisureSystem } from './leisure/LeisureSystem';
import { LEISURE_PLACES, leisurePhoneModel } from './leisure/leisureData';
import { FenceSystem } from './fence/FenceSystem';
import { HEHLER_LOCATION, SALE_RISK_HEAT, type OfferId } from './fence/fenceData';
import { renderCollectionPhone } from './collections/CollectionsUi';
import type { RaceSystem } from './races/RaceSystem';
import { isRaceTrackId, type RaceTrackId } from './races/raceData';
import { computeMenuStats } from './gameplay/achievementsData';
import { GameUi } from './ui/GameUi';
import { FIRST_STEPS_HINT, FIRST_STEPS_REWARD_HINT } from './ui/content';
import { TUTORIAL_START_BONUS, currentTutorialStep } from './tutorial/tutorialLogic';
import { MultiplayerManager } from './multiplayer/MultiplayerManager';
import { readRoomCodeFromUrl, stripRoomCodeFromUrl } from './multiplayer/roomCode';
import { captureMpAnchor, restoreMpAnchor, type MpPlayerAnchor } from './multiplayer/saveGuard';
import { CHEAT_DEFS, CheatDetector, type CheatDef, type CheatId } from './fun/cheatCodes';
import { PhotoMode } from './fun/photoMode';
import './fun/photoMode.css';
import { VehicleShowcase } from './vehicle/VehicleShowcase';
import { AirWaterSystem } from './airwater';
import type { WaterSportSystem } from './airwater/WaterSportSystem';
import { WATERPLAY_MAP_MARKERS } from './airwater/waterSportData';
import { boatUsable } from './airwater/waterSportLogic';
import type { ColliderBox } from './vehicle/VehiclePhysics';
import { VEHICLE_SPECS, type VehicleSpec } from './vehicle/vehicleData';
import { defaultTuning, sanitizeTuning } from './vehicle/tuning';
import { POIS, World } from './world';
import './styles.css';

const SETTINGS_KEY = 'webgta.settings.v1';
/** Reichweite, in der der Spieler ein Fahrzeug mit F betreten kann. */
const VEHICLE_ENTER_RANGE = 5;
/** Zuordnung NPC-Fahrzeugart → Fahrzeug-Spec des Spielermoduls (fürs Kavern). */
/** Van-Spec zur Laufzeit ergänzt (eigenes GLB, damit NPC-Vans als Van gekapert werden). */
const VAN_SPEC_ID = 'neonVan';
const VAN_SPEC: VehicleSpec = {
  id: VAN_SPEC_ID,
  name: 'Neon Van',
  classId: 'suv',
  classLabel: 'Van',
  profileId: 'van',
  glb: '/assets/webgta/vehicles/grab3d/1990s-minivan.glb',
  bodyColor: 0xd9d9d4,
  length: 5.2,
  halfWidth: 1.01,
  halfLength: 2.6,
  height: 2.16,
  wheelBase: 3.1,
  maxSpeed: 34,
  reverseSpeed: 7,
  accel: 8.5,
  brake: 18,
  rolling: 1.7,
  drag: 0.024,
  grip: 8.8,
  steering: 0.88,
  driftFactor: 0.95,
  mass: 2200,
  maxHealth: 130,
  gearCount: 4,
  engineTone: 0.78,
  hasLightbar: false,
  hasRoofSign: false,
  stats: { speed: 2, acceleration: 2, handling: 2 },
};
if (!VEHICLE_SPECS[VAN_SPEC_ID]) {
  (VEHICLE_SPECS as Record<string, VehicleSpec>)[VAN_SPEC_ID] = VAN_SPEC;
}

/** Zuordnung NPC-Fahrzeugart → Fahrzeug-Spec des Spielermoduls (fürs Kavern). */
const NPC_KIND_TO_SPEC: Record<TrafficCarKind, string> = {
  sedan: 'kestrel240',
  taxi: 'cityCab90',
  suv: 'terraHauler',
  sport: 'viperaRS',
  van: VAN_SPEC_ID,
  truck: 'kastenLkw',
  pickup: 'pickup90',
  boxtruck: 'kastenLkw',
  bus: 'stadtbus',
  coach: 'reisebus',
  garbage: 'muellwagen',
  tipper: 'kipplaster',
  tractor: 'traktor',
  coupe: 'piratGT',
  minibus: 'cityliner',
  delivery: 'kurier300',
  citycar: 'flitzer130',
  estate: 'fernweh240',
  offroadPickup: 'kompass280',
  camperVan: 'nomade300',
  midibus: 'kolibri45',
  trackSport: 'kometRS',
  superSport: 'phantomX',
  muscleGT: 'vulkan460',
  motorcycle: 'rabe600',
  quad: 'sandfloh400',
  transporter: 'kleintransporter',
  pickupCargo: 'pritsche250',
  sweeper: 'kehrmaschine',
  taxiSign: 'funkTaxi',
  lightBike: 'leichtkraft125',
  tourer: 'donner850',
};

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Web-GTA-Element #${id} fehlt im HTML.`);
  }
  return element as T;
}

function readStoredPreset(): GraphicsPresetName | null {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && 'preset' in parsed) {
      const value = (parsed as { preset?: unknown }).preset;
      if (isValidPresetName(value)) return value;
    }
  } catch {
    // LocalStorage kann blockiert sein (Privatmodus) – dann Standarderkennung nutzen.
  }
  return null;
}

function storePreset(preset: GraphicsPresetName): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ preset }));
  } catch {
    // Speichern ist optional; das Spiel läuft auch ohne.
  }
}

function showFatalError(message: string): void {
  const loading = document.getElementById('webgta-loading');
  const error = document.getElementById('webgta-error');
  const text = document.getElementById('webgta-error-text');
  const title = document.getElementById('webgta-error-title');
  if (loading) loading.hidden = true;
  if (text && message) text.textContent = message;
  if (title) title.textContent = 'Spiel konnte nicht starten';
  if (error) error.hidden = false;
}

async function boot(): Promise<void> {
  const canvas = byId<HTMLCanvasElement>('webgta-canvas');
  const loading = byId<HTMLDivElement>('webgta-loading');
  const loadingText = byId<HTMLParagraphElement>('webgta-loading-text');
  const fpsEl = byId<HTMLSpanElement>('wg-fps');
  const frameEl = byId<HTMLSpanElement>('wg-frame-ms');
  const qualityEl = byId<HTMLSpanElement>('wg-quality');
  const presetNoteEl = byId<HTMLParagraphElement>('wg-preset-note');
  const phaseEl = byId<HTMLSpanElement>('wg-phase');
  const clockEl = byId<HTMLSpanElement>('wg-clock');
  const slider = byId<HTMLInputElement>('wg-time-slider');
  const autoButton = byId<HTMLButtonElement>('wg-time-auto');
  const audioButton = byId<HTMLButtonElement>('wg-audio-test');
  const presetButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-preset]'));
  const hud = byId<HTMLDivElement>('webgta-hud');
  const appElement = byId<HTMLDivElement>('webgta-app');
  let photoMode: PhotoMode | null = null;
  // Dezenter Hinweis im Fotomodus (außerhalb der ausgeblendeten UI) + Beenden-Knopf für Touch.
  const photoHint = document.createElement('div');
  photoHint.className = 'wg-photo-hint';
  photoHint.hidden = true;
  const photoHintText = document.createElement('span');
  photoHintText.textContent = 'Fotomodus: Ziehen = drehen, Rad = zoomen, ESC/F10 = beenden';
  const photoExitBtn = document.createElement('button');
  photoExitBtn.type = 'button';
  photoExitBtn.className = 'wg-photo-exit';
  photoExitBtn.textContent = 'Beenden';
  photoExitBtn.addEventListener('click', (event) => {
    event.preventDefault();
    photoMode?.exit();
  });
  photoHint.append(photoHintText, photoExitBtn);
  appElement.appendChild(photoHint);

  // ---------------------------------------------------------------- Stabil (v9.10): Laden, Fehlerfang, Hinweise
  const loadingBar = document.getElementById('webgta-loading-bar');
  const loadingFill = document.getElementById('webgta-loading-fill');
  const loadingPercent = document.getElementById('webgta-loading-percent');
  const loadingSlow = document.getElementById('webgta-loading-slow');
  const loadingFail = document.getElementById('webgta-loading-fail');
  const loadingRetry = document.getElementById('webgta-loading-retry');
  const loadingStepEls = Array.from(document.querySelectorAll<HTMLLIElement>('[data-load-step]'));
  const tracker = new LoadingTracker();
  let loadingTicker: ReturnType<typeof setInterval> | null = null;
  const renderLoading = (): void => {
    const percent = tracker.percent;
    if (loadingBar) {
      loadingBar.classList.remove('is-indeterminate');
      loadingBar.setAttribute('aria-valuenow', String(percent));
    }
    if (loadingFill) loadingFill.style.width = `${percent}%`;
    if (loadingPercent) loadingPercent.textContent = tracker.isComplete ? '100 %' : `${percent} %`;
    loadingText.textContent = tracker.message();
    for (const li of loadingStepEls) {
      const id = li.dataset.loadStep as LoadingStepId;
      const state = tracker.stepState(id);
      li.classList.toggle('is-active', state === 'active');
      li.classList.toggle('is-done', state === 'done');
    }
    const slow = tracker.slowMessage();
    if (loadingSlow) {
      loadingSlow.hidden = slow === null;
      loadingSlow.textContent = slow ?? '';
    }
    const fail = tracker.failureNotice();
    if (loadingFail) {
      loadingFail.hidden = fail === null;
      loadingFail.textContent = fail ?? '';
    }
    if (loadingRetry) loadingRetry.hidden = tracker.failedCount === 0;
  };
  loadingRetry?.addEventListener('click', () => {
    window.location.reload();
  });
  if (loadingBar) loadingBar.classList.add('is-indeterminate');
  loadingTicker = setInterval(() => {
    const slow = tracker.slowMessage();
    if (loadingSlow) {
      loadingSlow.hidden = slow === null;
      loadingSlow.textContent = slow ?? '';
    }
  }, 1000);
  const stopLoadingTicker = (): void => {
    if (loadingTicker !== null) {
      clearInterval(loadingTicker);
      loadingTicker = null;
    }
  };

  // Absturz-Log und Fehler-Meldung (Fehler im Spiel beenden das Spiel nicht).
  const crashStorage = (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();
  const crashLog = new CrashLog(crashStorage);
  let crashOverlayOpen = false;
  let bootFinished = false;
  let crashRecover: (() => boolean) | null = null;
  const crashOverlay = document.createElement('div');
  crashOverlay.className = 'wg-crash-overlay';
  crashOverlay.hidden = true;
  crashOverlay.setAttribute('role', 'alertdialog');
  crashOverlay.setAttribute('aria-modal', 'true');
  const crashCard = document.createElement('div');
  crashCard.className = 'wg-crash-card';
  const crashTitle = document.createElement('p');
  crashTitle.className = 'wg-crash-title';
  const crashText = document.createElement('p');
  crashText.className = 'wg-crash-text';
  const crashNote = document.createElement('p');
  crashNote.className = 'wg-crash-note';
  const crashActions = document.createElement('div');
  crashActions.className = 'wg-crash-actions';
  const crashContinueBtn = document.createElement('button');
  crashContinueBtn.type = 'button';
  crashContinueBtn.className = 'wg-btn wg-btn--primary';
  const crashReloadBtn = document.createElement('button');
  crashReloadBtn.type = 'button';
  crashReloadBtn.className = 'wg-btn wg-btn--ghost';
  crashActions.append(crashContinueBtn, crashReloadBtn);
  crashCard.append(crashTitle, crashText, crashNote, crashActions);
  crashOverlay.append(crashCard);
  appElement.appendChild(crashOverlay);

  const showCrashOverlay = (kind: CrashKind): void => {
    const copy = crashOverlayCopy(kind);
    crashTitle.textContent = copy.title;
    crashText.textContent = copy.message;
    crashNote.textContent = copy.note;
    crashContinueBtn.textContent = copy.continueLabel;
    crashReloadBtn.textContent = copy.reloadLabel;
    crashOverlay.hidden = false;
    crashOverlayOpen = true;
    try {
      loop.pause();
    } catch {
      // Loop ist vielleicht noch nicht bereit.
    }
  };

  const handleGameError = (error: unknown, where: string): void => {
    try {
      const entry = crashLog.record({ error, where });
      console.error(`[WebGTA] Fehler abgefangen (${where}):`, error);
      if (!bootFinished || crashOverlayOpen) return;
      showCrashOverlay(entry.kind);
    } catch {
      // Der Fehlerfang darf selbst nie das Spiel beenden.
    }
  };

  const showReloadNotice = (message: string): void => {
    try {
      let notice = document.getElementById('wg-reload-notice');
      if (!notice) {
        notice = document.createElement('div');
        notice.id = 'wg-reload-notice';
        notice.className = 'wg-reload-notice';
        notice.setAttribute('role', 'alert');
        const span = document.createElement('span');
        span.className = 'wg-reload-text';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wg-btn wg-reload-retry';
        btn.textContent = LOADING_RETRY_LABEL;
        btn.addEventListener('click', () => window.location.reload());
        notice.append(span, btn);
        appElement.appendChild(notice);
      }
      const text = notice.querySelector('.wg-reload-text');
      if (text) text.textContent = message;
    } catch {
      // Hinweis ist optional.
    }
  };

  crashContinueBtn.addEventListener('click', () => {
    let ok = false;
    try {
      ok = crashRecover ? crashRecover() : false;
    } catch (error) {
      console.error('[WebGTA] Wiederherstellen nach Fehler fehlgeschlagen:', error);
      ok = false;
    }
    if (!ok) {
      window.location.reload();
      return;
    }
    crashOverlayOpen = false;
    crashOverlay.hidden = true;
  });
  crashReloadBtn.addEventListener('click', () => {
    window.location.reload();
  });
  window.addEventListener('error', (event) => {
    // Ressourcen-Fehler (Bild/Skript) haben ein Element als Ziel und sind keine Abstürze.
    if (event.target && event.target !== window) return;
    handleGameError(event.error ?? new Error(event.message || 'Unbekannter Fehler'), 'window.error');
  });
  window.addEventListener('unhandledrejection', (event) => {
    handleGameError(event.reason ?? 'Unbekannter Fehler', 'unhandledrejection');
  });

  // WebGL2-Verfügbarkeit früh und verständlich prüfen.
  tracker.setStep('engine', 0.4);
  renderLoading();
  const probe = canvas.getContext('webgl2');
  if (!probe) {
    crashLog.record({ error: 'WebGL2 nicht verfügbar', where: 'webgl-probe', kind: 'webgl' });
    stopLoadingTicker();
    showFatalError(webglUnavailableMessage());
    return;
  }

  loadingText.textContent = 'Texturen und 3D-Modelle werden geladen …';

  const device = readDeviceInfo();
  const gpuRenderer = readRendererString(probe);
  const storedPreset = readStoredPreset();
  const suggestedPreset: GraphicsPresetName = detectPresetFromGpu(device, gpuRenderer);
  const initialPreset: GraphicsPresetName = storedPreset ?? suggestedPreset;
  const coarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const touchCapable = isTouchCapable({
    mobile: device.mobile,
    coarsePointer,
    maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
  });
  photoHintText.textContent = touchCapable
    ? 'Fotomodus: Ziehen = drehen, zwei Finger = zoomen'
    : 'Fotomodus: Ziehen = drehen, Rad = zoomen, ESC/F10 = beenden';
  const bus = new EventBus<WebGtaEvents>();
  const input = new InputManager(window, { pointerLockElement: canvas });
  const audio = new AudioEngine();
  const save = new SaveManager({ defaultSettings: { vibration: touchCapable } });
  // Ohne manuell gespeichertes Preset das erkannte Start-Preset in die Einstellungen schreiben,
  // damit automatische Spielstände es nicht später durch den Standardwert („medium“) ersetzen.
  if (storedPreset === null) {
    // Nur das Preset ablegen, keinen Spielstand anlegen: sonst zeigt das Startmenü
    // beim ersten Besuch fälschlich „Weiter“/„Story fortsetzen“.
    save.updateSettings({ preset: initialPreset });
    storePreset(initialPreset);
  }
  save.onWriteError((kind) => {
    const message =
      kind === 'quota'
        ? 'Der Speicher auf deinem Gerät ist voll. Das Spiel kann gerade nicht speichern. Lösche ein paar Fotos im Handy oder einen alten Spielstand.'
        : 'Das Speichern hat gerade nicht geklappt. Versuche es im Pausenmenü noch einmal.';
    bus.emit('onNotification', { text: message, tone: 'warning', durationMs: 6000 });
  });
  // Warnung beim Schließen, wenn Fortschritt noch nicht gespeichert ist (v9.10).
  window.addEventListener('beforeunload', (event) => {
    if (ui?.isPlaying && save.hasUnsavedChanges()) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  let renderer: GameRenderer;
  try {
    renderer = new GameRenderer({
      canvas,
      preset: initialPreset,
      startHours: 17.5,
      onPresetChange: (preset) => {
        bus.emit('onPresetChange', { preset: preset.name });
      },
      onLightning: (delayMs, strength) => {
        audio.playThunder(delayMs, strength);
      },
    });
  } catch (error) {
    console.error('[WebGTA] Renderer-Start fehlgeschlagen:', error);
    crashLog.record({ error, where: 'renderer' });
    stopLoadingTicker();
    const kind = classifyCrash(error);
    showFatalError(kind === 'memory' ? memoryFullMessage() : webglUnavailableMessage());
    return;
  }
  tracker.completeStep('engine');
  tracker.setStep('textures', 0.02);
  renderLoading();

  // Gespeicherten Wetterstand inklusive Jahreszeit aus dem Spielstand wiederherstellen.
  renderer.weather.restore(
    save.state.weather.kind,
    save.state.weather.auto,
    isSeason(save.state.weather.season) ? save.state.weather.season : seasonForDay(save.state.time.day ?? 1),
  );
  if (save.state.settings.weatherEffects === false) {
    renderer.weather.setAuto(false);
    renderer.weather.setWeather('clear', { immediate: true });
  }
  renderer.setMotionBlurEnabled(save.state.settings.motionBlur !== false);
  renderer.setBrightness(save.state.settings.brightness ?? 1);
  renderer.setAntialiasEnabled(save.state.settings.antialias !== false);

  loadingText.textContent = 'Texturen und 3D-Modelle werden geladen …';
  // Die JS-Blöcke der selten gebrauchten Systeme schon während des Welt-Ladens herunterladen
  // (Netz ist parallel frei); aufgebaut werden sie erst nach „spielbar“ (v7.0).
  void Promise.all([
    import('./collections/CollectionsSystem'),
    import('./gameplay/Interiors'),
    import('./business/BusinessSystem'),
    import('./christmas/ChristmasSystem'),
    import('./festivals/FestivalYearSystem'),
    import('./races/RaceSystem'),
    import('./minigames/MiniGameSystem'),
  ]).catch(() => undefined);
  let world: World;
  try {
    world = await World.create({
      scene: renderer.scene,
      textures: renderer.textures,
      renderer: renderer.renderer,
      preset: initialPreset,
      onStage: (stage) => {
        if (stage === 'assets') {
          tracker.setStep('textures', 0.02);
        } else {
          tracker.completeStep('textures');
          tracker.completeStep('figures');
          tracker.setStep('world', 0.15);
        }
        renderLoading();
      },
      onDetail: (detail) => {
        if (detail.stage === 'assets') {
          if (detail.texturesTotal > 0) tracker.setStep('textures', detail.texturesDone / detail.texturesTotal);
          if (detail.modelsTotal > 0) tracker.setStep('figures', detail.modelsDone / detail.modelsTotal);
        }
        renderLoading();
      },
      onAssetFailed: (name, kind) => {
        tracker.reportFailure(name, kind);
        if (bootFinished) showReloadNotice(loadingFailureMessage(tracker.failedCount));
        else renderLoading();
      },
      onProgress: () => {
        renderLoading();
      },
    });
  } catch (error) {
    console.error('[WebGTA] Welt-Aufbau fehlgeschlagen:', error);
    crashLog.record({ error, where: 'world' });
    stopLoadingTicker();
    showFatalError(startErrorDetailMessage(error, 'Die Stadt konnte nicht aufgebaut werden.'));
    return;
  }
  tracker.completeStep('world');
  tracker.setStep('systems', 0.1);
  renderLoading();

  // Regionalflughafen "Neon Bay Regional" (ab v3.7): eigene 3D-Welt östlich der Stadt.
  const airportWorld = new AirportWorld(initialPreset === 'low' || device.mobile);
  renderer.scene.add(airportWorld.root);
  for (const c of airportColliders()) {
    world.colliders.add(
      { minX: c.x0, maxX: c.x1, minY: 0, maxY: c.h, minZ: c.z0, maxZ: c.z1 },
      'building',
      'world',
      { id: c.id },
    );
  }
  tracker.setStep('systems', 0.2);
  renderLoading();

  // ---------------------------------------------------------------- Spieler zu Fuss

  // Kollisionsboxen der Welt im Umkreis des Spielers (wiederverwendetes Array, kein Frame-Alloc).
  // In begehbaren Gebäuden kommen stattdessen die Boxen des Innenraums (siehe Interiors.ts).
  const playerBoxes: WorldBox[] = [];
  let interiors: Interiors | null = null;
  let autohaus: Autohaus | null = null;
  const refreshPlayerBoxes = (fx: number, fz: number): WorldBox[] => {
    playerBoxes.length = 0;
    if (interiors?.isInside) {
      const insideBoxes = interiors.colliders;
      for (let i = 0; i < insideBoxes.length; i += 1) playerBoxes.push(insideBoxes[i]!);
      return playerBoxes;
    }
    const boxes = world.colliders.queryAABB(fx - 75, fz - 75, fx + 75, fz + 75);
    for (let i = 0; i < boxes.length; i += 1) playerBoxes.push(boxes[i]!);
    return playerBoxes;
  };

  // Echte Straßenmaterialien werden bei Regen nass und glänzend.
  world.attachRain(renderer.rain);
  // Bereits eingesammelte Hofkisten aus dem Spielstand ausblenden (additiv, alte Saves ohne rural = leer).
  world.rural.markCollected(save.state.rural.discovered);

  const spawnPoint = PLAYER_START;
  const spawnGround = world.getGroundHeight(spawnPoint.x, spawnPoint.z);
  refreshPlayerBoxes(spawnPoint.x, spawnPoint.z);

  // Freien Platz (ohne Kollision) rund um einen Ankerpunkt suchen (Medkits, Absprungpunkte).
  const findFreeSpotNear = (ax: number, az: number, minR = 0, maxR = 14): { x: number; y: number; z: number } => {
    for (let radius = minR; radius <= maxR; radius += 1.5) {
      for (let a = 0; a < 12; a += 1) {
        const angle = (a / 12) * Math.PI * 2 + radius * 0.37;
        const x = ax + Math.cos(angle) * radius;
        const z = az + Math.sin(angle) * radius;
        if (world.colliders.queryCircle(x, z, 0.8).length === 0) {
          const y = world.getGroundHeight(x, z);
          if (y > -0.2) return { x, y, z };
        }
      }
    }
    return { x: ax, y: world.getGroundHeight(ax, az), z: az };
  };
  const findPoiSpot = (kind: 'hospital' | 'police'): { x: number; y: number; z: number } | null => {
    for (const poi of POIS) {
      if (poi.kind !== kind) continue;
      return findFreeSpotNear(poi.x, poi.z, 3, 46);
    }
    return null;
  };
  // Medkits an Klinik, Tankstellen-Ecken und Hinterhoefen (jeweils auf freiem Boden).
  const medkitPositions = [
    { x: -280, z: -280 },
    { x: -274, z: -266 },
    { x: -24, z: 24 },
    { x: 0, z: -80 },
    { x: 80, z: 80 },
    { x: -240, z: 240 },
    { x: 240, z: -240 },
    { x: 200, z: 200 },
  ].map((anchor) => {
    const spot = findFreeSpotNear(anchor.x, anchor.z, 0, 8);
    return { x: spot.x, z: spot.z };
  });
  // Absprungpunkte (Helikopter-Plattformen) fuer den Fallschirm.
  const parachuteLaunch = new ParachuteLaunch(
    [
      { x: 0, z: -80 },
      { x: 240, z: 240 },
    ].map((anchor) => {
      const spot = findFreeSpotNear(anchor.x, anchor.z, 0, 6);
      return { x: spot.x, z: spot.z };
    }),
    (x, z) => world.getGroundHeight(x, z),
  );
  renderer.scene.add(parachuteLaunch.group);

  let vehicles: VehicleShowcase;
  let police: PoliceSystem;
  let traffic: TrafficSystem;
  let playerHornHeld = false;
  let airwater: AirWaterSystem | null = null;
  let waterSport: WaterSportSystem | null = null;
  let flightSchool: FlightSchoolSystem | null = null;
  let prison: PrisonSystem | null = null;
  let dailyPolice: DailyPoliceSystem | null = null;
  let emergency: EmergencySystem | null = null;
  let military: MilitarySystem | null = null;
  // Spieluhr (v10.3): muss VOR allen Systemen angelegt sein, die im Konstruktor getDay/getClock
  // aufrufen (DailyPoliceSystem → syncFromSave → this.day). Sonst ReferenceError beim Start.
  let elapsedSeconds = 0;

  // Autos (eigene und Verkehr) als zusaetzliche Deckungsflaechen nahe dem Spieler.
  const extraCoverBoxes: WorldBox[] = [];
  const carCoverBox = (x: number, z: number, heading: number, halfW: number, halfL: number): void => {
    const c = Math.abs(Math.cos(heading));
    const s = Math.abs(Math.sin(heading));
    const ex = halfW * c + halfL * s;
    const ez = halfW * s + halfL * c;
    extraCoverBoxes.push({ minX: x - ex, maxX: x + ex, minY: 0, maxY: 1.35, minZ: z - ez, maxZ: z + ez });
  };
  const refreshCoverBoxes = (): WorldBox[] => {
    extraCoverBoxes.length = 0;
    const pos = player.controller.position;
    if (vehicles) {
      for (const entry of vehicles.manager.vehicles) {
        const p = entry.physics;
        if (p.destroyed) continue;
        if (Math.hypot(p.x - pos.x, p.z - pos.z) > 25) continue;
        carCoverBox(p.x, p.z, p.heading, p.spec.halfWidth, p.spec.halfLength);
      }
    }
    if (traffic) {
      for (const car of traffic.getCarList()) {
        if (!car.active) continue;
        if (Math.hypot(car.x - pos.x, car.z - pos.z) > 25) continue;
        carCoverBox(car.x, car.z, car.heading, 0.95, 2.2);
      }
    }
    return extraCoverBoxes;
  };
  // Verkehr & Fußgänger: schmale Brücke zum Spielerauto/Spieler (Fahrzeuge, Position, Schaden).
  const playerVehicleInfo: PlayerVehicleInfo = {
    id: '',
    x: 0,
    z: 0,
    heading: 0,
    vx: 0,
    vz: 0,
    speed: 0,
    halfWidth: 1,
    halfLength: 2.3,
    destroyed: false,
  };
  const playerPositionInfo = { x: 0, z: 0, crouching: false };
  let train: TrainSystem | null = null;
  const player = new PlayerModule({
    scene: renderer.scene,
    camera: renderer.camera,
    input,
    bus,
    audio,
    vfx: renderer.vfx,
    colliders: playerBoxes,
    dynamicColliders: () => {
      if (interiors?.isInside) return refreshPlayerBoxes(0, 0);
      const pos = player.controller.position;
      return refreshPlayerBoxes(pos.x, pos.z);
    },
    groundHeight: (x, z) => (interiors?.isInside ? 0 : world.getGroundHeight(x, z)),
    coverBoxes: refreshCoverBoxes,
    // Nach „Wasted“ (hospital): letzte gekaufte Wohnung, sonst Krankenhaus.
    respawnSpot: (reason) => {
      if (reason !== 'hospital') return null;
      const last = save.lastSafehouse;
      if (last) {
        const def = SAFEHOUSE_BY_ID[last];
        const exit = safehouseExitPosition(def);
        return { x: exit.x, y: world.getGroundHeight(exit.x, exit.z), z: exit.z, yaw: exit.yaw };
      }
      return findPoiSpot('hospital');
    },
    medkitPositions,
    vehicleHazards: () => {
      const hazards: Array<{ x: number; z: number; radius: number; speed: number }> = [];
      for (const entry of vehicles.manager.vehicles) {
        if (entry.physics.destroyed) continue;
        const spec = entry.physics.spec;
        hazards.push({
          x: entry.physics.x,
          z: entry.physics.z,
          radius: Math.max(spec.halfWidth + 0.3, spec.halfLength * 0.55),
          speed: entry.physics.speed,
        });
      }
      for (const car of traffic.getCarList()) {
        if (!car.active || car.state === 'wreck') continue;
        hazards.push({ x: car.x, z: car.z, radius: Math.max(1.0, car.spec.length * 0.45), speed: car.speed });
      }
      return hazards;
    },
    parentElement: appElement,
    isIndoors: () => interiors?.isInside === true,
    onFlash: (x, _y, z, radius, seconds) => police?.flashAt(x, z, radius, seconds),
    spawn: { x: spawnPoint.x, y: spawnGround, z: spawnPoint.z, yaw: spawnPoint.yaw },
    onEnterVehicle: () => {
      // Drinnen ist kein Auto fahrbar.
      if (interiors?.isInside) return;
      // Kampfhubschrauber am Militaria-Bunker (nur gekauft/gemietet).
      if (military?.tryEnterHeliNear(player.controller.position.x, player.controller.position.z)) {
        player.setOnFoot(false);
        return;
      }
      // Boote und Fluggeräte (Steg, Wasser, Piste, Helipad) haben Vorrang, wenn näher als ein Auto.
      if (airwater?.tryEnterNear(player.controller.position.x, player.controller.position.z)) {
        return;
      }
      if (police.tryHijackVehicle(vehicles.manager)) {
        player.setOnFoot(false);
        return;
      }
      let best: (typeof vehicles.manager.vehicles)[number] | null = null;
      let bestDist = VEHICLE_ENTER_RANGE;
      for (const entry of vehicles.manager.vehicles) {
        if (entry.physics.destroyed) continue;
        const dist = Math.max(
          0,
          Math.hypot(
            entry.physics.x - player.controller.position.x,
            entry.physics.z - player.controller.position.z,
          ) - Math.max(0, entry.physics.spec.halfLength - 2.4),
        );
        if (dist <= bestDist) {
          best = entry;
          bestDist = dist;
        }
      }
      // NPC-Auto in der Nähe? Dann Verkehrsfahrzeug kavern (nächstes gewinnt).
      const npcInfo = traffic.getVehicleAt(player.controller.position.x, player.controller.position.z, VEHICLE_ENTER_RANGE + 0.8);
      if (npcInfo) {
        const npcDist = Math.hypot(npcInfo.x - player.controller.position.x, npcInfo.z - player.controller.position.z);
        if (npcDist < bestDist) {
          const hijacked = traffic.hijackNearestVehicle(player.controller.position.x, player.controller.position.z, VEHICLE_ENTER_RANGE + 0.8);
          if (hijacked) {
            police.reportCrime('carTheft');
            const entry = vehicles.manager.spawnVehicle(NPC_KIND_TO_SPEC[hijacked.kind], hijacked.x, hijacked.z, hijacked.heading);
            entry.rig.setBodyColor(hijacked.color);
            if (hijacked.maxHealth > 0) {
              const ratio = Math.max(0.1, Math.min(1, hijacked.health / hijacked.maxHealth));
              entry.physics.health = entry.physics.spec.maxHealth * ratio;
            }
            if (vehicles.manager.enterVehicle(entry)) {
              player.setOnFoot(false);
              bus.emit('onNotification', {
                text: `${hijacked.label} gekapert!`,
                tone: 'info',
                durationMs: 1800,
              });
              return;
            }
          }
        }
      }
      if (best && vehicles.manager.enterVehicle(best)) {
        player.setOnFoot(false);
      } else if (streetTalk?.tryTalkNear(player.controller.position.x, player.controller.position.z)) {
        // F redet mit einem Fußgänger in der Nähe (v8.0), wenn kein Fahrzeug da ist.
      } else {
        bus.emit('onNotification', {
          text: 'Kein Fahrzeug in der Nähe.',
          tone: 'info',
          durationMs: 1500,
        });
      }
    },
  });

  // Fahrzeuge: Startauto bleibt stehen, der Spieler beginnt zu Fuss und steigt mit F ein.
  tracker.setStep('systems', 0.4);
  renderLoading();
  vehicles = new VehicleShowcase({ renderer, input, audioEngine: audio, bus, controls: null });
  if (vehicles.manager.active) {
    vehicles.manager.exitVehicle();
  }
  player.setOnFoot(true);

  // Polizei, Fahndung und Verhaftung.
  police = new PoliceSystem({
    scene: renderer.scene,
    bus,
    audio,
    vfx: renderer.vfx,
    world,
    player,
    vehicles: vehicles.manager,
    preset: renderer.preset.name,
    // Im Gebäude ist der Spieler für den Heli nicht sichtbar (Untertauchen).
    isPlayerHidden: () => interiors?.isInside === true,
    // Im Bergtunnel (oder in der U-Bahn) ist der Spieler für die Polizei nicht sichtbar.
    isInTunnel: () => {
      if (train?.isHidingFromPolice === true) return true;
      const active = vehicles?.manager.active;
      const px = active ? active.physics.x : player.controller.position.x;
      const pz = active ? active.physics.z : player.controller.position.z;
      return isInOutskirtsTunnel(px, pz);
    },
    // Verhaftung: Gefängnis-Ablauf im Polizeipräsidium (Szene, Timer, Ausbruch, Geldstrafe).
    onArrest: (info) => {
      prison?.arrest(info);
      // Kein Haftbefehl aus einer Verhaftung machen (v8.9).
      dailyPolice?.syncFromSave();
    },
  });

  // Gefängnis (Overlay + Logik) und Notdienste (Brände, Sanitäter, Feuerwehr, Krankenwagen).
  prison = new PrisonSystem({
    root: appElement,
    bus,
    player,
    world,
    save,
    audio,
    scene: renderer.scene,
    camera: renderer.camera,
    input,
    vehicles: vehicles.manager,
    // Ausbruch geschafft: frei, aber mit Fahndung (3 Sterne).
    onEscaped: () => {
      police.wantedSystem.addHeat(52, 'Ausbruch');
    },
  });
  // Polizei-Alltag (v8.9): Verkehrskontrollen, Blitzer, Haftbefehl, Anwalt, Festnahme 0–1 Sterne.
  dailyPolice = new DailyPoliceSystem({
    root: appElement,
    bus,
    save,
    player,
    vehicles: vehicles.manager,
    police,
    getDay: () => Math.floor(elapsedSeconds / 1200) + 1,
    getClock: () => elapsedSeconds,
    getNightFactor: () => renderer.dayState.nightFactor,
    getSpeedLimit: (x, z) => speedLimitAt(world.graph, x, z, 14),
    onPhoneRefresh: () => ui?.phoneUi?.refresh(),
  });
  // Abblendlicht im Auto umschalten (Taste U; am Handy: Polizei-App → Licht).
  window.addEventListener('keydown', (event) => {
    if (event.repeat || event.code !== 'KeyU') return;
    const target = event.target as HTMLElement | null;
    if (target) {
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) return;
    }
    if (ui?.arePhoneOpen() === true || ui?.isPaused === true || ui?.menus.isStartOpen() === true) return;
    if (!vehicles.manager.active || vehicles.manager.active.physics.destroyed) return;
    const on = vehicles.manager.toggleHeadlights();
    bus.emit('onNotification', {
      text: on ? 'Abblendlicht an.' : 'Abblendlicht aus – nachts gibt das Ärger!',
      tone: on ? 'info' : 'warning',
      durationMs: 2000,
    });
    ui?.phoneUi?.refresh();
  });
  emergency = new EmergencySystem({
    scene: renderer.scene,
    bus,
    audio,
    vfx: renderer.vfx,
    world,
    player,
    vehicles: vehicles.manager,
    police,
    save,
    preset: renderer.preset.name,
  });

  // Reifen platt schießen bei Spielerautos (Polizeiautos macht das PoliceSystem selbst).
  const playerTireTargets: TireTarget[] = [];
  bus.on('onWeaponFire', (event) => {
    if (event.weaponId === 'fists') return;
    playerTireTargets.length = 0;
    const list = vehicles.manager.vehicles;
    const activeEntry = vehicles.manager.active;
    for (let i = 0; i < list.length; i += 1) {
      const entry = list[i]!;
      if (entry === activeEntry || entry.physics.destroyed) continue;
      playerTireTargets.push({
        index: i,
        pose: { x: entry.physics.x, z: entry.physics.z, heading: entry.physics.heading, spec: entry.physics.spec },
        flatMask: entry.physics.tireMask,
      });
    }
    if (playerTireTargets.length === 0) return;
    const hit = findTireHit(
      event.origin.x,
      event.origin.y,
      event.origin.z,
      event.direction.x,
      event.direction.y,
      event.direction.z,
      playerTireTargets,
      70,
    );
    if (!hit) return;
    const entry = list[hit.index];
    if (!entry || !entry.physics.punctureTire(hit.tire)) return;
    renderer.vfx.spawnSpark(
      { x: hit.x, y: hit.y, z: hit.z },
      { count: 9, speed: 5.5, direction: { x: -event.direction.x, y: -event.direction.y, z: -event.direction.z }, spread: 0.8 },
    );
    renderer.vfx.spawnTireSmoke({ x: hit.x, y: hit.y, z: hit.z }, 0.9);
    audio?.playImpact(0.7, false);
    entry.rig.setFlatTires(entry.physics.tireMask);
    bus.emit('onNotification', { text: 'Reifen platt!', tone: 'info', durationMs: 1600 });
  });

  // Verkehr & Fußgänger (NPC-Autos auf dem Straßengraph, Fußgänger auf Gehwegen).
  tracker.setStep('systems', 0.65);
  renderLoading();
  traffic = new TrafficSystem({
    scene: renderer.scene,
    graph: world.graph,
    vfx: renderer.vfx,
    bus,
    preset: renderer.preset.name,
    camera: renderer.camera,
    targets: player.targets,
    // Unfall mit NPC-Auto: bei zu schnellem Fahren oder Rempler kommt ein Streifenwagen.
    onAccident: (x, z, severe) => {
      police.reportAccident(x, z, severe);
    },
    player: {
      getPlayerVehicle: () => {
        const active = vehicles.manager.active;
        if (!active || active.physics.destroyed) return null;
        const p = active.physics;
        playerVehicleInfo.id = active.id;
        playerVehicleInfo.x = p.x;
        playerVehicleInfo.z = p.z;
        playerVehicleInfo.heading = p.heading;
        playerVehicleInfo.vx = p.vx;
        playerVehicleInfo.vz = p.vz;
        playerVehicleInfo.speed = p.speed;
        playerVehicleInfo.halfWidth = p.spec.halfWidth;
        playerVehicleInfo.halfLength = p.spec.halfLength;
        playerVehicleInfo.destroyed = p.destroyed;
        return playerVehicleInfo;
      },
      damagePlayerVehicle: (amount) => {
        const active = vehicles.manager.active;
        if (active && !active.physics.destroyed) {
          active.physics.applyDamage(amount);
          // Verkehrskollisionen meldeten bisher kein onVehicleDamage → Nachtkurier verlor
          // nur Auto-HP, aber keinen Paketzustand. Jetzt läuft jeder Unfall über den Bus.
          bus.emit('onVehicleDamage', {
            vehicleId: active.id,
            health: active.physics.health,
            maxHealth: active.physics.spec.maxHealth,
            amount,
          });
        }
      },
      getPlayerPosition: () => {
        const active = vehicles.manager.active;
        if (active && !active.physics.destroyed) {
          playerPositionInfo.x = active.physics.x;
          playerPositionInfo.z = active.physics.z;
          playerPositionInfo.crouching = false;
        } else if (train?.isRiding) {
          const rider = train.getRiderPose();
          playerPositionInfo.x = rider.x;
          playerPositionInfo.z = rider.z;
          playerPositionInfo.crouching = false;
        } else {
          const pos = player.controller.position;
          playerPositionInfo.x = pos.x;
          playerPositionInfo.z = pos.z;
          playerPositionInfo.crouching = player.controller.crouching;
        }
        return playerPositionInfo;
      },
    },
  });
  // NPC-Fahrzeuge aus denselben echten CC0-GLBs zeichnen (Instancing, Fallback bleibt Boxen).
  void traffic.loadRealCarModels();
  // Unfall in der Nähe: Polizei rufen + Fußgänger flüchten oder bleiben als Schaulustige stehen (v8.0).
  traffic.cars.onPlayerAccident = (x, z, severe) => {
    police.reportAccident(x, z, severe);
    traffic.pedestrians.sceneAccident(x, z);
  };
  traffic.pedestrians.setPoliceCallHandler(() => {
    bus.emit('onNotification', { text: 'Ein Zeuge ruft die Polizei!', tone: 'warning', durationMs: 2600 });
  });

  // Wetter an Fußgängern: Regenschirme und Atemwolken (nur Mittel+, Niedrig bleibt ohne Extra-Draw-Calls).
  const pedWeather = new PedestrianWeather();
  renderer.scene.add(pedWeather.root);
  pedWeather.setEnabled(renderer.preset.name !== 'low');

  // U-Bahn auf eigener Schiene außerhalb der Ringautobahn (4 Stationen, 2 Wagen).
  train = new TrainSystem({ scene: renderer.scene, preset: renderer.preset.name });

  // HUD, Minimap, Menüs und Touch-Steuerung kommen aus ui/ – das kleine Spieler-HUD wird ausgeblendet.
  player.hud.root.style.display = 'none';

  // Kamera-Übergang weich zwischen zu Fuß und Fahrzeug.
  let cameraBlendPending = false;
  let cameraBlendT = 1;
  const CAMERA_BLEND_SEC = 0.4;
  const cameraBlendFromPos = new THREE.Vector3();
  const cameraBlendFromQuat = new THREE.Quaternion();
  const cameraBlendTargetPos = new THREE.Vector3();
  const cameraBlendTargetQuat = new THREE.Quaternion();
  const cameraPrePos = new THREE.Vector3();
  const cameraPreQuat = new THREE.Quaternion();
  /** Anzeige-Pose für Minimap/HUD (drinnen: Türposition in der Stadt). */
  const displayPose = { x: 0, z: 0, heading: 0 };

    // Rauchgranate blockiert Polizei-Sicht/Feuer.
  police.setSmokeCheck((x, z) => player.throwables.smokeBlockedAt(x, z));

  // Nach dem Aussteigen den Spieler an die freie Stelle neben dem Auto setzen.
  bus.on('onVehicleExit', ({ vehicleId }) => {
    if (ui) ui.touch.root.classList.remove('is-drive-by');
    const entry = vehicles.manager.vehicles.find((candidate) => candidate.id === vehicleId);
    if (!entry) return;
    const physics = entry.physics;
    const spec = physics.spec;
    const sinH = Math.sin(physics.heading);
    const cosH = Math.cos(physics.heading);
    const offsets: ReadonlyArray<readonly [number, number]> = [
      [spec.halfWidth + 1.3, 0],
      [-(spec.halfWidth + 1.3), 0],
      [0, -(spec.halfLength + 1.1)],
      [0, spec.halfLength + 1.1],
    ];
    let exitX = physics.x + offsets[0]![0] * cosH;
    let exitZ = physics.z - offsets[0]![0] * sinH;
    for (const [lx, lz] of offsets) {
      const cx = physics.x + lx * cosH + lz * sinH;
      const cz = physics.z - lx * sinH + lz * cosH;
      if (world.colliders.queryCircle(cx, cz, 0.5).length === 0) {
        exitX = cx;
        exitZ = cz;
        break;
      }
    }
    const exitY = world.getGroundHeight(exitX, exitZ);
    player.controller.teleport(exitX, exitY, exitZ, physics.heading);
    player.camera.setYaw(physics.heading);
    player.setOnFoot(true);
    cameraBlendPending = true;
    save.updateVehicle(null);
    save.updatePlayer({ x: exitX, y: exitY, z: exitZ, heading: physics.heading });
  });

  // Beim Einsteigen Fahrzeugzustand für den Spielstand sichern und Kamera überblenden.
  bus.on('onVehicleEnter', ({ vehicleId }) => {
    cameraBlendPending = true;
    if (ui) ui.touch.root.classList.add('is-drive-by');
    const entry = vehicles.manager.vehicles.find((candidate) => candidate.id === vehicleId);
    if (!entry) return;
    const physics = entry.physics;
    save.updateVehicle({
      id: entry.id,
      name: physics.spec.name,
      health: physics.health,
      x: physics.x,
      y: 0,
      z: physics.z,
      heading: physics.heading,
      color: entry.rig.bodyColor,
    });
  });

  // Wetter wirkt auf Welt, Fahrzeuge, Polizei, Verkehr und Sichtweite.
  const applyWeatherState = (ws: WeatherState): void => {
    world.setWeather(ws);
    vehicles.manager.setWeatherRain(ws.rain, ws.wetness, ws.groundSnow);
    traffic.setWeatherWetness(ws.wetness);
    police.setWeatherWetness(ws.wetness);
    police.setWeatherVisibility(weatherVisibilityFactor(ws));
  };

  // Wetter manuell wählen (Start-/Pausenmenü): sofort anwenden und speichern.
  const applyManualWeather = (kind: WeatherKind): void => {
    renderer.weather.setWeather(kind, { immediate: true });
    const ws = renderer.stepWeather(0);
    applyWeatherState(ws);
    persistWeather();
    ui?.refreshWeatherMenu();
  };

  // Optionaler Debug-Blickwinkel (nur für Tests/Debug über window.__webgta.setDebugCamera).
  let debugCamera: { px: number; py: number; pz: number; tx: number; ty: number; tz: number } | null = null;
  const shadowFocus = new THREE.Vector3();

  let hours = 17.5;
  let autoCycle = true;
  // Weihnachtsmodus (v3.6): Winterlicht (kürzere Tage, warmes Licht) standardmäßig an.
  let christmasMode = save.state.settings.christmasMode !== false;
  // Jahreszeit im Spieltag-Rhythmus (v7.8): ein Spieltag = eine Jahreszeit.
  let currentSeason: Season = renderer.weather.state.season;
  const evaluateDay = (h: number): DayCycleState => evaluateDayCycle(h, { winter: christmasMode, season: currentSeason });
  let dayState: DayCycleState = evaluateDay(hours);
  /** Aktueller Spieltag (1 Spieltag = 1200 s). */
  const currentDay = (): number => Math.floor(elapsedSeconds / 1200) + 1;

  // ---------------------------------------------------------------- Tagesaufgaben (v9.0)
  let dailyPollTimer = 0;
  let dailyBikePendingM = 0;
  let dailyBaseline = { fishCaught: 0, jobTotal: 0, raceWins: 0 };
  let lastMpActivityKey = '';

  const dailyJobTotal = (): number => {
    let total = 0;
    for (const value of Object.values(save.state.jobs.completed)) {
      if (typeof value === 'number' && value > 0) total += value;
    }
    for (const job of Object.values(save.state.jobs2.jobs)) total += Math.max(0, Math.round(job?.completed ?? 0));
    for (const job of Object.values(save.state.shifts.jobs)) total += Math.max(0, Math.round(job?.shifts ?? 0));
    return total;
  };
  const dailyRaceWins = (): number => {
    let total = 0;
    for (const value of Object.values(save.state.races.wins)) {
      if (typeof value === 'number' && value > 0) total += value;
    }
    return total;
  };
  const resetDailyTracking = (): void => {
    dailyPollTimer = 0;
    dailyBikePendingM = 0;
    lastMpActivityKey = '';
    dailyBaseline = {
      fishCaught: Math.max(0, Math.round(save.state.leisure.fishCaught ?? 0)),
      jobTotal: dailyJobTotal(),
      raceWins: dailyRaceWins(),
    };
  };
  const dailyHasMotorcycle = (): boolean => {
    if (save.state.garage.owned.some((id) => VEHICLE_SPECS[id]?.category === 'bike')) return true;
    for (const list of Object.values(save.state.garages.stored)) {
      if (list.some((entry) => entry && VEHICLE_SPECS[entry.specId]?.category === 'bike')) return true;
    }
    return false;
  };
  const dailyEligibility = (day: number): DailyEligibility => {
    const flags = save.state.dailyTasks.flags;
    const heistAvailable = HEIST_IDS.some((id) => heistCooldownDaysLeft(save.state.heists, id, day) === 0);
    return {
      heistReady: (flags.heistTableKnown || save.state.heists.totalCompleted > 0) && heistAvailable,
      rod: save.state.leisure.rodOwned === true,
      motorcycle: dailyHasMotorcycle(),
      multiplayer: flags.playedMultiplayer === true,
    };
  };
  const applyDailyEvents = (events: DailyEvent[]): void => {
    const parts: string[] = [];
    let cashTotal = 0;
    for (const ev of events) {
      if (ev.type === 'cash') {
        if (ev.amount > 0) {
          player.controller.addCash(ev.amount);
          save.updatePlayer({ cash: player.controller.cash });
          bus.emit('onCashTransaction', { label: ev.label, amount: ev.amount, kind: 'reward' });
          cashTotal += ev.amount;
        }
      } else if (ev.type === 'achievement') {
        if (save.setAchievement(ev.id)) parts.push(`Erfolg „${ev.title}“`);
      } else if (ev.type === 'discount') {
        parts.push(`Rabattmarke ${ev.pct} % bis Spieltag ${ev.untilDay}`);
      } else if (ev.type === 'taskDone') {
        parts.push(`${ev.title} erledigt (${ev.rewardText})`);
      } else if (ev.type === 'dayComplete') {
        parts.push(`Alle 3 erledigt · Serie ${ev.streak} · +${ev.bonusCash + ev.streakCash} $`);
      } else if (ev.type === 'weekly') {
        parts.push(`Wochenziel erreicht (+${ev.cash} $)`);
      }
    }
    if (parts.length > 0) {
      bus.emit('onNotification', {
        text: `Tagesaufgaben: ${parts.join(' · ')}`,
        tone: 'success',
        durationMs: 4800,
      });
    }
    if (cashTotal > 0) audio.playPickup();
  };
  const commitDaily = (result: { save: DailyTasksSave; changed: boolean; events: DailyEvent[] }): void => {
    if (!result.changed) return;
    save.updateDailyTasks(result.save);
    applyDailyEvents(result.events);
    ui?.phoneUi?.refresh();
    save.save('auto');
  };
  const dailySync = (day = currentDay()): void => {
    commitDaily(syncDailyTasks(save.state.dailyTasks, { day, eligibility: dailyEligibility(day) }));
  };
  const markDaily = (flag: 'heistTableKnown' | 'playedMultiplayer'): void => {
    const res = markDailyFlag(save.state.dailyTasks, flag);
    if (!res.changed) return;
    save.updateDailyTasks(res.save);
    ui?.phoneUi?.refresh();
  };
  const dailyRecord = (kind: DailyEventKind, amount = 1): void => {
    const day = currentDay();
    dailySync(day);
    commitDaily(recordDailyEvent(save.state.dailyTasks, { day, kind, amount }));
  };
  const dailyPoll = (): void => {
    const day = currentDay();
    dailySync(day);
    // Planungstisch entdeckt? (Heist-Aufgaben nur, wenn der Tisch bekannt ist)
    if (!save.state.dailyTasks.flags.heistTableKnown) {
      const active = vehicles.manager.active;
      const px = active && !active.physics.destroyed ? active.physics.x : player.controller.position.x;
      const pz = active && !active.physics.destroyed ? active.physics.z : player.controller.position.z;
      for (const id of HEIST_IDS) {
        const table = HEIST_DEFS[id].table;
        if (Math.hypot(px - table.x, pz - table.z) <= 10) {
          markDaily('heistTableKnown');
          break;
        }
      }
    }
    // Fischerfolge
    const fish = Math.max(0, Math.round(save.state.leisure.fishCaught ?? 0));
    if (fish > dailyBaseline.fishCaught) dailyRecord('fish', fish - dailyBaseline.fishCaught);
    dailyBaseline.fishCaught = fish;
    // Jobs/Schichten
    const jobTotal = dailyJobTotal();
    if (jobTotal > dailyBaseline.jobTotal) dailyRecord('job', jobTotal - dailyBaseline.jobTotal);
    dailyBaseline.jobTotal = jobTotal;
    // Rennsiege
    const wins = dailyRaceWins();
    if (wins > dailyBaseline.raceWins) dailyRecord('raceWin', wins - dailyBaseline.raceWins);
    dailyBaseline.raceWins = wins;
    // Motorrad-Meter (ganze Meter sammeln)
    if (dailyBikePendingM >= 1) {
      const whole = Math.floor(dailyBikePendingM);
      dailyBikePendingM -= whole;
      dailyRecord('bikeMeters', whole);
    }
    homeDayTick();
    bankDayTick();
  };
  resetDailyTracking();

  // ---------------------------------------------------------------- Wohnungsalltag (v9.3)
  let homeDayProcessed = 0;

  /** Tageswechsel: Miete abbuchen/Mahnung aussprechen, danach Einbruch prüfen. */
  const homeDayTick = (): void => {
    const day = currentDay();
    if (homeDayProcessed === day) return;
    homeDayProcessed = day;
    const owned = save.state.safehouses.owned;
    let homeLife: HomeLifeSave = save.state.homeLife;
    for (const id of owned) homeLife = registerRent(homeLife, id, day);
    const settlement = settleRentDay(homeLife, owned, player.controller.cash, day);
    let changed = false;
    if (settlement.cash !== player.controller.cash) {
      player.controller.addCash(settlement.cash - player.controller.cash);
      save.updatePlayer({ cash: player.controller.cash });
      changed = true;
    }
    if (settlement.owned.length !== owned.length) {
      save.setOwnedSafehouses(settlement.owned, save.state.safehouses.last);
      changed = true;
    }
    save.updateHomeLife(settlement.save);
    for (const ev of settlement.events) {
      const def = SAFEHOUSE_BY_ID[ev.id];
      if (ev.type === 'mahnung') {
        bus.emit('onNotification', {
          text: `Miete für ${def.name} offen (${ev.amount} $): Mahnung! Letzter Spieltag: Spieltag ${ev.lastDay}. Zahle im Handy unter „Wohnung“.`,
          tone: 'warning',
          durationMs: 5200,
        });
        changed = true;
      } else if (ev.type === 'evicted') {
        save.resetFurnitureLayout(ev.id);
        bus.emit('onNotification', {
          text: `Rauswurf: ${def.name} wurde wegen offener Miete geräumt. Die Möbel sind weg.`,
          tone: 'warning',
          durationMs: 5200,
        });
        changed = true;
      }
    }
    if (changed) ui?.phoneUi?.refresh();

    // Einbruch in Abwesenheit: etwas Bargeld weg, Alarmanlage hilft und Nachbarn rufen die Polizei.
    const ownedNow = save.state.safehouses.owned;
    if (ownedNow.length > 0 && !(interiors?.isInside === true && interiors?.insideId == null)) {
      const currentLife = save.state.homeLife;
      if (rollBurglaryDay(day, currentLife, ownedNow.length)) {
        const homeId = save.state.safehouses.last ?? ownedNow[0]!;
        const def = SAFEHOUSE_BY_ID[homeId];
        const result = resolveBurglary(player.controller.cash, hasAlarm(currentLife, homeId));
        if (result.loss > 0) {
          player.controller.addCash(-result.loss);
          save.updatePlayer({ cash: player.controller.cash });
          bus.emit('onCashTransaction', { label: `Einbruch: ${def.name}`, amount: -result.loss, kind: 'other' });
        }
        save.updateHomeLife({ ...currentLife, burglaryDay: day });
        if (result.heat > 0) police.wantedSystem.addHeat(result.heat, `Einbruchsalarm: ${def.name}`);
        bus.emit('onNotification', { text: `${result.message} (${def.name})`, tone: 'warning', durationMs: 5200 });
        changed = true;
      }
    }
    if (changed) {
      save.save('safehouse');
      ui?.phoneUi?.refresh();
    }
  };

  /** Aktionen aus der Handy-App „Wohnung“ (Miete, Zuhause, Umzug, Alarmanlage). */
  const handleHomeAction = (action: HomePhoneAction): HomePhoneResult => {
    const day = currentDay();
    if (action.type === 'setHome') {
      if (!save.ownsSafehouse(action.id)) return { ok: false, message: 'Wohnung ist nicht in deinem Besitz' };
      save.setLastSafehouse(action.id);
      save.updateHomeLife(registerRent(save.state.homeLife, action.id, day));
      save.save('safehouse');
      ui?.phoneUi?.refresh();
      return { ok: true, message: `Zuhause: ${SAFEHOUSE_BY_ID[action.id].name}` };
    }
    if (action.type === 'payRent') {
      const res = payRent(save.state.homeLife, action.id, save.state.safehouses.owned, player.controller.cash, day);
      if (!res.ok) return { ok: false, message: res.message };
      player.controller.addCash(res.cash - player.controller.cash);
      save.updatePlayer({ cash: player.controller.cash });
      save.updateHomeLife(res.save);
      save.save('safehouse');
      bus.emit('onCashTransaction', { label: `Miete: ${SAFEHOUSE_BY_ID[action.id].name}`, amount: -res.amount, kind: 'other' });
      ui?.phoneUi?.refresh();
      return { ok: true, message: res.message };
    }
    if (action.type === 'buyAlarm') {
      const res = buyAlarm(save.state.homeLife, action.id, save.state.safehouses.owned, player.controller.cash);
      if (!res.ok) return { ok: false, message: res.message };
      player.controller.addCash(res.cash - player.controller.cash);
      save.updatePlayer({ cash: player.controller.cash });
      save.updateHomeLife(res.save);
      save.save('safehouse');
      bus.emit('onCashTransaction', { label: 'Alarmanlage', amount: -350, kind: 'purchase' });
      ui?.phoneUi?.refresh();
      return { ok: true, message: res.message };
    }
    if (action.type === 'move') {
      const items = save.getFurnitureLayout(action.from);
      const res = planMove(action.from, action.to, items, player.controller.cash, save.state.safehouses.owned);
      if (!res.ok) return { ok: false, message: res.message };
      player.controller.addCash(res.cashDelta);
      save.updatePlayer({ cash: player.controller.cash });
      bus.emit('onCashTransaction', { label: `Umzug: ${SAFEHOUSE_BY_ID[action.to].name}`, amount: res.cashDelta, kind: 'other' });
      save.setFurnitureLayout(action.from, res.newFromLayout);
      save.setFurnitureLayout(action.to, res.newToLayout);
      save.setLastSafehouse(action.to);
      save.updateHomeLife(registerRent(save.state.homeLife, action.to, day));
      save.save('safehouse');
      bus.emit('onNotification', { text: res.message, tone: 'success', durationMs: 4200 });
      ui?.phoneUi?.refresh();
      return { ok: true, message: res.message };
    }
    return { ok: false, message: 'Unbekannte Aktion' };
  };

  // ---------------------------------------------------------------- Bank, Kredit, Immobilien (v9.9)
  let bankDayProcessed = 0;

  /** Übernimmt Ergebnis einer Bank-Aktion: Bargeld, Spielstand, Umsatz und Meldung. */
  const applyBankResult = (res: BankActionResult, label: string): BankPhoneResult => {
    if (!res.ok) return { ok: false, message: res.message };
    const delta = res.cash - player.controller.cash;
    if (delta !== 0) {
      player.controller.addCash(delta);
      save.updatePlayer({ cash: player.controller.cash });
    }
    save.updateBank(res.bank);
    save.save('bank');
    if (delta !== 0) bus.emit('onCashTransaction', { label, amount: delta, kind: 'other' });
    bus.emit('onNotification', { text: res.message, tone: res.ok ? 'success' : 'info', durationMs: 3600 });
    ui?.phoneUi?.refresh();
    return { ok: true, message: res.message };
  };

  /** Aktionen aus der Handy-App „Bank“ (Konten, Kredit, Immobilien). */
  const handleBankAction = (action: BankPhoneAction): BankPhoneResult => {
    const day = currentDay();
    const cash = player.controller.cash;
    const bank = save.state.bank;
    if (action.type === 'transfer') {
      const res = transferBankMoney(bank, cash, action.from, action.to, action.amount);
      return applyBankResult(res, `Bank: ${Math.round(action.amount)} $ umgebucht`);
    }
    if (action.type === 'takeLoan') {
      const limit = loanLimit({
        storyBeats: save.state.story.completedBeats.length,
        missionsCompleted: save.state.missions.completed.length,
        vehicles: save.state.garage.owned,
        properties: ownedPropertyIds(bank),
      });
      const res = takeLoan(bank, cash, action.amount, { day, limit, autoPay: action.autoPay });
      return applyBankResult(res, 'Kredit aufgenommen');
    }
    if (action.type === 'toggleAutoPay') {
      const res = setLoanAutoPay(bank, cash, action.autoPay);
      return applyBankResult(res, 'Kreditrate');
    }
    if (action.type === 'payRate') {
      const res = payLoanRate(bank, cash);
      return applyBankResult(res, 'Kreditrate');
    }
    if (action.type === 'settleLoan') {
      const res = settleLoanEarly(bank, cash);
      return applyBankResult(res, 'Kredit abgelöst');
    }
    if (action.type === 'buyProperty') {
      const res = buyProperty(bank, cash, action.id, day);
      return applyBankResult(res, 'Immobilie gekauft');
    }
    if (action.type === 'renovate') {
      const res = renovateProperty(bank, cash, action.id);
      return applyBankResult(res, 'Renovierung');
    }
    return { ok: false, message: 'Unbekannte Aktion' };
  };

  /** Tageswechsel: Sparkonto-Zinsen, Kreditrate (auto oder offen), Mahnung/Zins/Pfändung/Konkurs, Miete. */
  const bankDayTick = (): void => {
    const day = currentDay();
    if (bankDayProcessed === day) return;
    bankDayProcessed = day;
    const res = settleBankDay(save.state.bank, {
      day,
      cash: player.controller.cash,
      garage: save.state.garage.owned,
    });
    if (!res.changed) return;
    if (res.cash !== player.controller.cash) {
      player.controller.addCash(res.cash - player.controller.cash);
      save.updatePlayer({ cash: player.controller.cash });
    }
    save.updateBank(res.bank);
    if (res.garage.join('|') !== save.state.garage.owned.join('|')) {
      save.updateGarage({ owned: res.garage });
    }

    let interest = 0;
    let rent = 0;
    let autoPaid = 0;
    const rentNames: string[] = [];
    for (const ev of res.events) {
      if (ev.type === 'interest') {
        interest += ev.amount;
      } else if (ev.type === 'rent') {
        rent += ev.amount;
        const name = PROPERTY_BY_ID[ev.id].name;
        if (!rentNames.includes(name)) rentNames.push(name);
      } else if (ev.type === 'installment-paid' && ev.auto) {
        autoPaid += ev.amount;
      } else if (ev.type === 'mahnung') {
        bus.emit('onNotification', {
          text: `Mahnung Kredit: Rate ${ev.due} $ offen, ${ev.fee} $ Mahngebühr. Zahle im Handy unter „Bank“.`,
          tone: 'warning',
          durationMs: 5200,
        });
      } else if (ev.type === 'mahnung-erhoeht') {
        bus.emit('onNotification', {
          text: `Kredit weiter offen (${ev.balance} $): ab jetzt doppelter Zins pro Spieltag.`,
          tone: 'warning',
          durationMs: 5200,
        });
      } else if (ev.type === 'repossessed') {
        bus.emit('onNotification', {
          text: `Pfändung: ${VEHICLE_SPECS[ev.specId]?.name ?? ev.specId} wurde abgeholt. ${ev.credited} $ wurden auf die Kreditsschuld angerechnet.`,
          tone: 'warning',
          durationMs: 6000,
        });
      } else if (ev.type === 'bankruptcy') {
        bus.emit('onNotification', {
          text: `Konkurs: Kredit erlassen, ${ev.startCash} $ Startgeld gutgeschrieben. Bis Spieltag ${ev.blockedUntilDay} kein neuer Kredit. Deine Wohnung bleibt.`,
          tone: 'warning',
          durationMs: 6500,
        });
        if (ev.startCash > 0) {
          bus.emit('onCashTransaction', { label: 'Startgeld nach Konkurs', amount: ev.startCash, kind: 'reward' });
        }
      } else if (ev.type === 'loan-cleared' && ev.reason === 'paid') {
        bus.emit('onNotification', { text: 'Kredit vollständig zurückgezahlt. Du bist schuldenfrei.', tone: 'success', durationMs: 4200 });
      } else if (ev.type === 'loan-cleared' && ev.reason === 'repossessed') {
        bus.emit('onNotification', { text: 'Kredit durch die Pfändung getilgt. Du bist schuldenfrei.', tone: 'info', durationMs: 4200 });
      }
    }
    if (interest > 0) {
      bus.emit('onNotification', { text: `Sparkonto-Zinsen: +${interest} $ (Spieltag ${day}).`, tone: 'success', durationMs: 3200 });
    }
    if (rent > 0) {
      const names = rentNames.join(', ');
      bus.emit('onNotification', { text: `Mieteinnahmen: +${rent} $ von ${names}.`, tone: 'success', durationMs: 4200 });
      bus.emit('onCashTransaction', { label: `Miete: ${names}`, amount: rent, kind: 'reward' });
    }
    if (autoPaid > 0) {
      bus.emit('onNotification', { text: `Kreditrate automatisch abgebucht: −${autoPaid} $.`, tone: 'info', durationMs: 3200 });
      bus.emit('onCashTransaction', { label: 'Kreditrate (automatisch)', amount: -autoPaid, kind: 'other' });
    }
    save.save('bank');
    ui?.phoneUi?.refresh();
  };

  let lastEmittedHour = Math.floor(hours);
  let lastEmittedPhase = dayState.phase;
  let hudAccumulator = 0;
  let sirenTimer = 0;
  // Debug: F6 hält die Zeit an (Vorspulen), F7 wechselt das Wetter, F8 schaltet die Wetter-Automatik.
  let timeFastForward = 1;
  let weatherSaveTimer = 0;

  // Fokus für die Schattenkamera: Startpunkt des Spielers.
  renderer.updateShadowFollow(player.focusPoint);

  const persistWeather = (): void => {
    save.updateWeather(renderer.weather.serialize());
    save.save('settings');
  };

  const emitTimeIfChanged = (): void => {
    const hourFloor = Math.floor(dayState.timeHours);
    if (hourFloor !== lastEmittedHour || dayState.phase !== lastEmittedPhase) {
      lastEmittedHour = hourFloor;
      lastEmittedPhase = dayState.phase;
      bus.emit('onTimeChange', {
        hours: dayState.timeHours,
        phase: dayState.phase,
        nightFactor: dayState.nightFactor,
        day: Math.floor(elapsedSeconds / 1200) + 1,
      });
    }
  };
  emitTimeIfChanged();

  const syncPresetUi = (): void => {
    const preset = renderer.preset;
    qualityEl.textContent = preset.label;
    presetNoteEl.textContent = `${preset.summary} ${presetSwitchHint(preset.name)}`;
    for (const button of presetButtons) {
      button.classList.toggle('wg-btn--active', button.dataset.preset === preset.name);
      button.setAttribute('aria-pressed', String(button.dataset.preset === preset.name));
    }
  };
  syncPresetUi();

  const syncTimeUi = (): void => {
    phaseEl.textContent = dayState.phaseLabel;
    clockEl.textContent = formatClock(dayState.timeHours);
    if (autoCycle && document.activeElement !== slider) {
      slider.value = dayState.timeHours.toFixed(2);
    }
    autoButton.classList.toggle('wg-btn--active', autoCycle);
    autoButton.setAttribute('aria-pressed', String(autoCycle));
  };
  syncTimeUi();

  const setTimeOfDay = (value: number, stopAuto = true): void => {
    if (stopAuto) autoCycle = false;
    hours = ((value % 24) + 24) % 24;
    dayState = evaluateDay(hours);
    renderer.setDayState(dayState);
    emitTimeIfChanged();
    syncTimeUi();
  };

  /** Weihnachtsmodus umschalten: Winterlicht, Deko, Schnee, Audio und Aufgaben (v3.6). */
  const applyChristmasMode = (enabled: boolean): void => {
    christmasMode = enabled !== false;
    dayState = evaluateDay(hours);
    renderer.setDayState(dayState);
    christmas?.setMode(christmasMode);
    emitTimeIfChanged();
    syncTimeUi();
  };

  const unlockAudio = async (): Promise<boolean> => {
    const ready = await audio.unlock();
    if (ready) {
      // Lautstärken aus dem Spielstand (Save), nicht mit festen Werten überschreiben.
      const sound = save.state.settings;
      audio.setVolume(sound.volume);
      audio.setMixLevels({
        sfx: sound.sfxVolume,
        ambience: sound.ambienceVolume,
        music: sound.musicEnabled ? sound.musicVolume : 0,
        radio: sound.radioVolume,
        voice: sound.voiceVolume,
      });
      bus.emit('onAudioUnlock', { ready: true });
    }
    return ready;
  };

  // Audio darf erst nach einer Nutzer-Geste starten (Autoplay-Regel).
  const unlockFromGesture = (): void => {
    void unlockAudio().then((ready) => {
      if (ready) {
        audioButton.textContent = 'Audio aktiv';
        audioButton.classList.add('wg-btn--active');
      }
    });
  };
  window.addEventListener('pointerdown', unlockFromGesture, { once: true, capture: true });
  window.addEventListener('keydown', unlockFromGesture, { once: true, capture: true });

  // ---------------------------------------------------------------- HUD-Ereignisse

  for (const button of presetButtons) {
    button.addEventListener('click', () => {
      const name = button.dataset.preset;
      if (!isValidPresetName(name)) return;
      renderer.applyPreset(name);
      world.setPreset(name);
      police.setPreset(name);
      traffic.setPreset(name);
      pedWeather.setEnabled(name !== 'low');
      storePreset(name);
      syncPresetUi();
      void unlockAudio().then(() => audio.playUiClick(760));
    });
  }

  slider.addEventListener('input', () => {
    autoCycle = false;
    const value = Number.parseFloat(slider.value);
    if (!Number.isFinite(value)) return;
    hours = ((value % 24) + 24) % 24;
    dayState = evaluateDay(hours);
    renderer.setDayState(dayState);
    emitTimeIfChanged();
    syncTimeUi();
  });

  autoButton.addEventListener('click', () => {
    autoCycle = !autoCycle;
    if (autoCycle) {
      hours = dayState.timeHours;
    }
    syncTimeUi();
    void unlockAudio().then(() => audio.playUiClick(620));
  });

  audioButton.addEventListener('click', () => {
    void (async () => {
      const ready = await unlockAudio();
      if (!ready) return;
      audioButton.textContent = 'Audio aktiv';
      audioButton.classList.add('wg-btn--active');
      audio.playUiClick(880);
      window.setTimeout(() => audio.playPickup(), 140);
      window.setTimeout(() => audio.playGunshot('pistol'), 420);
      window.setTimeout(() => audio.playGunshot('shotgun'), 700);
      const siren = audio.createSirenVoice('wail');
      if (siren) {
        siren.setState(0.85, 18);
        window.setTimeout(() => siren.setKind('yelp'), 900);
        window.setTimeout(() => siren.stop(), 2000);
      }
      window.setTimeout(() => audio.playImpact(1.1, true), 2100);
      window.setTimeout(() => audio.playExplosion(1), 2400);
    })();
  });

  // Doppelklick auf Canvas: Pointer-Lock anfordern (Kamera per Maus drehen).
  canvas.addEventListener('dblclick', () => {
    input.requestPointerLock();
  });

  // Debug-Tasten (F6/F7/F8 sind sonst unbelegt): schnelles Vorspulen und Wettertest.
  const onDebugKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'F6') {
      event.preventDefault();
      timeFastForward = 30;
    } else if (event.code === 'F7' && !event.repeat) {
      event.preventDefault();
      renderer.weather.cycleWeather({ keepAuto: false });
      persistWeather();
    } else if (event.code === 'F8' && !event.repeat) {
      event.preventDefault();
      renderer.weather.setAuto(!renderer.weather.state.auto);
      persistWeather();
    } else if (event.code === 'F9' && !event.repeat) {
      event.preventDefault();
      perf.toggleOverlay();
    }
  };
  const onDebugKeyUp = (event: KeyboardEvent): void => {
    if (event.code === 'F6') {
      timeFastForward = 1;
    }
  };
  window.addEventListener('keydown', onDebugKeyDown);
  window.addEventListener('keyup', onDebugKeyUp);

  // ---------------------------------------------------------------- Loop

  // Scheinwerferkegel am Boden + Blaulicht-Reflexionen für Fahrzeuge in Kameranähe.
  const updateNightLights = (dt: number): void => {
    const lights = renderer.nightLights;
    const contacts = renderer.contactShadows;
    lights.begin();
    contacts.begin();
    const cam = renderer.camera.position;
    const maxDistSq = 95 * 95;
    let phase = 0;
    for (const entry of vehicles.manager.vehicles) {
      const p = entry.physics;
      if (p.destroyed) continue;
      const dx = p.x - cam.x;
      const dz = p.z - cam.z;
      if (dx * dx + dz * dz > maxDistSq) continue;
      const isActive = vehicles.manager.active === entry;
      if (vehicles.manager.headlightsOn) lights.addHeadlightBeam(p.x, p.z, p.heading, isActive ? 1 : 0.8);
      contacts.add(p.x, p.z, p.heading, p.spec.halfWidth, p.spec.halfLength);
      if (p.spec.hasLightbar) {
        lights.addLightbarGlow(p.x, p.z, p.heading, phase * 1.7);
        phase += 1;
      }
    }
    for (const car of traffic.cars.cars) {
      if (!car.active) continue;
      const dx = car.x - cam.x;
      const dz = car.z - cam.z;
      if (dx * dx + dz * dz > maxDistSq) continue;
      lights.addHeadlightBeam(car.x, car.z, car.heading, 0.85);
      contacts.add(car.x, car.z, car.heading, 1.0, car.spec.length * 0.5);
    }
    // Polizeiautos: PoliceSystem bleibt unangetastet, die gepoolten Autos werden nur gelesen.
    const policeCars = (
      police as unknown as {
        cars?: Array<{
          active: boolean;
          mode: string;
          physics: { x: number; z: number; heading: number; destroyed: boolean };
        }>;
      }
    ).cars;
    if (policeCars) {
      for (const car of policeCars) {
        if (!car.active || car.mode === 'wreck' || car.physics.destroyed) continue;
        const p = car.physics;
        const dx = p.x - cam.x;
        const dz = p.z - cam.z;
        if (dx * dx + dz * dz > maxDistSq) continue;
        lights.addHeadlightBeam(p.x, p.z, p.heading, 0.95);
        contacts.add(p.x, p.z, p.heading, 1.0, 2.3);
        if (car.mode === 'pursue' || car.mode === 'roadblock') {
          lights.addLightbarGlow(p.x, p.z, p.heading, phase * 1.7);
          phase += 1;
        }
      }
    }
    lights.end(dt, elapsedSeconds, renderer.dayState.nightFactor);
    contacts.end();
  };

  // Spielerfahrzeuge gegen die echte Stadt kollidieren lassen (vorher nur Showcase-Boxen
  // rund um den Startplatz → Auto fuhr durch Gebäude). Bordsteine/Rampen bleiben frei,
  // damit man zwischen Fahrbahn und Grundstücken wechseln kann.
  const vehicleColliders: ColliderBox[] = [];
  const refreshVehicleColliders = (): void => {
    const active = vehicles.manager.active;
    const fx = active ? active.physics.x : player.controller.position.x;
    const fz = active ? active.physics.z : player.controller.position.z;
    const smashProps = active !== null && canSmashLightProps(active.physics.spec);
    const boxes = world.colliders.queryAABB(fx - 160, fz - 160, fx + 160, fz + 160);
    vehicleColliders.length = 0;
    for (let i = 0; i < boxes.length; i += 1) {
      const box = boxes[i]!;
      if (box.kind === 'curb' || box.kind === 'ramp') continue;
      // Kasten-LKW, Busse und Radlader fahren leichte Deko (Zäune, Tonnen, Schilder) ohne Tempo-Verlust um.
      if (smashProps && box.kind === 'prop') continue;
      vehicleColliders.push(box);
    }
    vehicles.manager.setColliders(vehicleColliders);
    // Fahrkamera gegen dieselben Stadt-Gebäude absichern (kein Clipping durch Wände).
    vehicles.camera.setCollisionBoxes(vehicleColliders);
  };
  refreshVehicleColliders();
  let vehicleColliderTimer = 0;
  let busBoardTimer = 0;
  let towBrokenTimer = 0;
  // Radlader-Kisten auf der Baustelle im Kronenviertel (Block 13,1).
  const loaderCarry = new LoaderCarrySystem({
    scene: renderer.scene,
    crates: [
      { x: 276, z: -678 },
      { x: 279, z: -676 },
      { x: 282, z: -678 },
    ],
    groundHeight: (x, z) => world.getGroundHeight(x, z),
    bus,
  });

  const loop = new GameLoop();
  // Bildratenlimit aus den Einstellungen (30/60/aus, additiv ab v8.5); Aus = unbegrenzt.
  loop.maxFps = fpsLimitValue(save.state.settings.fpsLimit);
  // Kamera-Foto (v7.3): Ohne preserveDrawingBuffer ist das WebGL-Canvas nach dem Frame leer.
  // Vor dem Auslesen im selben Task die Szene synchron neu zeichnen (Stadt oder Innenraum).
  const renderSceneForCapture = (): void => {
    const interiorScene = interiors?.isInside ? interiors.activeScene : null;
    if (interiorScene) {
      renderer.renderInterior(interiorScene, 0, elapsedSeconds);
    } else {
      renderer.render(0, elapsedSeconds);
    }
  };
  const perf = new PerfMeter();
  let ui: GameUi | null = null;
  let multiplayer: MultiplayerManager | null = null;
  // Einzelspieler-Anker: wird beim Multiplayer-Start gemerkt und beim Verlassen wiederhergestellt.
  let mpAnchor: MpPlayerAnchor | null = null;
  let gameAudio: GameAudio | null = null;
  let ruralAmbience: RuralAmbience | null = null;
  let viewpointSystem: ViewpointSystem | null = null;
  let countryside: CountrysideSystem | null = null;
  let missions: MissionSystem | null = null;
  let story: StoryDirector | null = null;
  let storyMissions: StoryMissionSystem | null = null;
  let sideMissions: SideMissionSystem | null = null;
  let streetJobs: StreetJobsSystem | null = null;
  let landStory: LandStorySystem | null = null;
  let navi: NaviSystem | null = null;
  // Werden nach der UI-/Missions-Erzeugung gesetzt; Platzhalter, da die Loop früh startet.
  let resolveNaviTarget: () => NavTarget | null = () => null;
  let teleportToStoryTarget: () => boolean = () => false;
  let shops: Shops | null = null;
  let armory: ArmoryPanel | null = null;
  let appearance: AppearanceSystem | null = null;
  let npcs: NpcSystem | null = null;
  let npcLlm: NpcLlmChat | null = null;
  let streetTalk: StreetTalkSystem | null = null;
  let extras: Extras | null = null;
  let jobs: JobsSystem | null = null;
  let jobs2: Jobs2System | null = null;
  let shifts: ShiftsSystem | null = null;
  let industry: IndustrySystem | null = null;
  /** Story-/Missionsaufgaben: Schicht-Jobs laufen nur im freien Spiel. */
  const storyOrMissionActive = (): boolean =>
    (missions?.getDebugState().activeId ?? null) !== null ||
    storyMissions?.isActive() === true ||
    story?.isStoryActive() === true ||
    landStory?.isActive() === true ||
    sideMissions?.isActive() === true ||
    streetJobs?.isActive() === true;
  let minigames: MiniGameSystem | null = null;
  let business: BusinessSystem | null = null;
  let citylife: CityLifeSystem | null = null;
  let streetlife: StreetLifeSystem | null = null;
  let animals: AnimalSystem | null = null;
  let gangs: GangsSystem | null = null;
  let heists: HeistsSystem | null = null;
  let christmas: ChristmasSystem | null = null;
  let festivalYear: FestivalYearSystem | null = null;
  let tournaments: TournamentSystem | null = null;
  let achievements: AchievementManager | null = null;
  let career: CareerSystem | null = null;
  let collections: CollectionsSystem | null = null;
  let fence: FenceSystem | null = null;
  let leisure: LeisureSystem | null = null;
  let auction: AuctionSystem | null = null;
  let workshopBusiness: WorkshopBusinessSystem | null = null;
  let races: RaceSystem | null = null;
  // Letzte Position für die Distanz-Statistik (null = noch kein Frame).
  let statsPrevX: number | null = null;
  let statsPrevZ: number | null = null;
  // Tutorial-Fortschritt (ab v5.8): Baselines werden bei jedem Schrittwechsel zurückgesetzt.
  let tutorialStepSeen = -1;
  let tutorialLastX = 0;
  let tutorialLastZ = 0;
  let tutorialLastYaw = 0;
  let tutorialWalkAccum = 0;
  let tutorialYawAccum = 0;
  const resetTutorialTracking = (): void => {
    tutorialStepSeen = -1;
    tutorialWalkAccum = 0;
    tutorialYawAccum = 0;
  };
  // Einmalige Situations-Hinweise (ab v9.5): nur nach dem Einstieg, nie doppelt, abschaltbar.
  const pollHints = (): void => {
    if (!ui || !ui.isPlaying) return;
    const tutorial = save.state.tutorial;
    if (!tutorial || !tutorial.completed) return;
    if (save.state.settings.hintsEnabled === false) return;
    if (ui.hud.isBigMapOpen()) ui.showHint('map');
    if (ui.arePhoneOpen()) ui.showHint('phone');
    if (shops?.activeShop === 'weaponShop') ui.showHint('weaponShop');
    if (fence?.isPanelOpen === true) ui.showHint('fence');
    if (auction?.isPanelOpen === true) ui.showHint('auction');
    if (prison?.isActive() === true) ui.showHint('prison');
    const jobActive =
      (jobs?.getDebugState().activeId ?? null) !== null ||
      (jobs2?.getDebugState().activeId ?? null) !== null ||
      (shifts?.activeId ?? null) !== null ||
      sideMissions?.isActive() === true ||
      (industry?.getDebugState().activeId ?? null) !== null;
    if (jobActive) ui.showHint('job');
    if (ui.isTouchVisible) {
      const active = vehicles.manager.active;
      if (active && !active.physics.destroyed) {
        ui.showHint('firstEnter');
        if (Math.abs(active.physics.speed) >= 2.5) ui.showHint('touchDrive');
      }
      if (input.isDown('aim') && save.state.settings.aimAssist !== false) ui.showHint('touchAim');
      if (input.isDown('fire')) ui.showHint('firstFight');
    }
  };
  // U-Bahn-Ring (v9.4): besuchte Stationen je Mitfahrt.
  let trainRideLine: string | null = null;
  let trainVisitedStations = new Set<string>();
  let trainRingCredited = false;
  // Fahndung-Entkommen-Zähler (v3.2).
  let lastWantedStars = 0;
  let wantedOutcomeAt = -Infinity;
  let sleepWantedAt = -Infinity;
  loop.setCallbacks({
    fixedUpdate(dt) {
      if (photoMode?.active) return;
      // Im Gefängnis steht die Stadt still (nur der Haft-Timer läuft).
      if (prison?.isActive()) return;
      // Im Gebäude steht die Stadt still (keine Fahrzeuge, Polizei, Verkehr, Missionen).
      if (interiors?.isInside) return;
      if (autoCycle) {
        hours = advanceTime(hours, dt * timeFastForward);
        dayState = evaluateDay(hours);
      }
      vehicleColliderTimer -= dt;
      if (vehicleColliderTimer <= 0) {
        vehicleColliderTimer = 0.25;
        refreshVehicleColliders();
      }
      // 1-4 sind für Waffen reserviert; Pause öffnet das Pausenmenü (GameUi).
      vehicles.fixedUpdate(dt);
      // Tempo-Bonus durch Kaffee/Tee (v9.3): Restzeit läuft ab, Multiplikator gilt zu Fuß.
      {
        const buffNow = tickBuff(save.state.homeLife.buffSec, dt);
        if (buffNow !== save.state.homeLife.buffSec) {
          save.updateHomeLife({ ...save.state.homeLife, buffSec: buffNow });
        }
        player.controller.speedMultiplier = buffSpeedMultiplier(save.state.homeLife.buffSec);
      }
      // Tagesaufgaben (v9.0): Motorrad-Kilometer sammeln und periodisch Fortschritt prüfen.
      {
        const dailyCar = vehicles.manager.active;
        if (
          dailyCar &&
          !dailyCar.physics.destroyed &&
          dailyCar.physics.spec.category === 'bike' &&
          Math.abs(dailyCar.physics.speed) > 0.5
        ) {
          dailyBikePendingM += Math.abs(dailyCar.physics.speed) * dt;
        }
        dailyPollTimer -= dt;
        if (dailyPollTimer <= 0) {
          dailyPollTimer = 0.5;
          dailyPoll();
        }
      }
      // Straßenrennen (v6.2): KI-Fahrer und Checkpoint-Prüfung nach dem Fahrzeug-Physikschritt.
      races?.fixedUpdate(dt);
      airwater?.fixedUpdate(dt);
      military?.fixedUpdate(dt);
      police.fixedUpdate(dt);
      traffic.setTimeOfDay(hours);
      traffic.pedestrians.setTimeOfDay(hours);
      traffic.fixedUpdate(dt);
      // Hupe des Spielerautos: Fußgänger in der Nähe erschrecken sich (v8.0).
      {
        const hornCar = vehicles.manager.active;
        const hornOn = !!hornCar && !hornCar.physics.destroyed && input.isDown('horn');
        if (hornOn && !playerHornHeld && hornCar) {
          traffic.pedestrians.onHonk(hornCar.physics.x, hornCar.physics.z);
        }
        playerHornHeld = hornOn;
      }
      // Liegengebliebene Autos (Unfall/Panne): anhalten, kurz warten, dann für Geld abschleppen.
      {
        const towCar = vehicles.manager.active;
        const tp = towCar && !towCar.physics.destroyed ? towCar.physics : null;
        if (tp && Math.abs(tp.speed) <= 1.2 && traffic.hasBrokenCarNear(tp.x, tp.z, 7)) {
          towBrokenTimer += dt;
          if (towBrokenTimer >= 1.4) {
            towBrokenTimer = 0;
            const towed = traffic.towBrokenVehicleNear(tp.x, tp.z, 7.5);
            if (towed) {
              player.controller.addCash(towed.reward);
              bus.emit('onCashTransaction', { label: `Abschleppen: ${towed.label}`, amount: towed.reward, kind: 'reward' });
              dailyRecord('tow', 1);
              bus.emit('onNotification', {
                text: `Pannenfahrzeug abgeschleppt (+${towed.reward} $)`,
                tone: 'success',
                durationMs: 2400,
              });
            }
          }
        } else {
          towBrokenTimer = 0;
        }
      }
      loaderCarry.fixedUpdate(dt, vehicles.manager.active, traffic);
      // Schwere Nutzfahrzeuge räumen leichte Deko ohne Tempo-Verlust um.
      {
        const heavy = vehicles.manager.active;
        if (heavy && !heavy.physics.destroyed && heavy.physics.speed > 1.2 && canSmashLightProps(heavy.physics.spec)) {
          const hp = heavy.physics;
          const dirX = Math.sin(hp.heading);
          const dirZ = Math.cos(hp.heading);
          const reach = hp.spec.halfLength * 1.6;
          const stepSize = Math.max(1.2, hp.spec.halfWidth);
          for (let d = -reach * 0.5; d <= reach; d += stepSize) {
            world.ram(hp.x + dirX * d, hp.z + dirZ * d, dirX, dirZ, hp.speed, hp.spec.halfWidth + 1.1);
          }
        }
      }
      // Busse nehmen Fußgänger auf, wenn sie langsam stehen und die Türen offen sind.
      {
        const busEntry = vehicles.manager.active;
        const bp = busEntry && !busEntry.physics.destroyed ? busEntry.physics : null;
        if (bp && canBoardPassengers(bp.spec, bp.speed, bp.doorsOpen)) {
          busBoardTimer -= dt;
          if (busBoardTimer <= 0) {
            busBoardTimer = 0.7;
            if (bp.passengers < (bp.spec.seats ?? 0)) {
              const pedId = traffic.boardPedestrianNear(bp.x, bp.z, bp.spec.halfLength + 2.2);
              if (pedId && bp.boardPassenger()) {
                bus.emit('onNotification', {
                  text: `Fahrgast eingestiegen (${bp.passengers}/${bp.spec.seats ?? 0})`,
                  tone: 'info',
                  durationMs: 1600,
                });
              }
            }
          }
        } else {
          busBoardTimer = 0.3;
        }
      }
      train?.fixedUpdate(dt);
      missions?.fixedUpdate(dt);
      storyMissions?.fixedUpdate(dt);
      landStory?.fixedUpdate(dt);
      sideMissions?.fixedUpdate(dt);
      streetJobs?.fixedUpdate(dt);
      jobs?.fixedUpdate(dt);
      jobs2?.fixedUpdate(dt);
      shifts?.fixedUpdate(dt);
      industry?.fixedUpdate(dt);
    },
    update(dt) {
      if (photoMode?.active) {
        airwater?.update(dt);
        photoMode.update();
        return;
      }
      if (prison?.isActive()) {
        // Gefängnis: spielbare 3D-Szene (Spieler läuft/kriecht selbst), der Rest der Stadt pausiert.
        elapsedSeconds += dt;
        player.update(dt);
        prison.tick(dt);
        ui?.setTouchContext('prison');
        if (ui && ui.isPlaying && ui.isTouchVisible) {
          ui.touch.setVisible(true);
          ui.touch.setEnabled(true);
        }
        pollHints();
        gameAudio?.update(dt);
        ui?.update(dt, performance.now());
        return;
      }
      // Eigene Firmen (ab v5.4): Tagesabrechnung, Tresen-Aufgabe, Betreten/Abholen, Übersicht.
      business?.update(dt);
      if (!interiors?.isInside) pollHints();
      if (interiors?.isInside) {
        // Freizeit-Mini-Spiel offen: Spieler und Raum stehen still, nur das Overlay läuft.
        if (minigames?.isOpen) {
          minigames.update(dt);
          gameAudio?.update(dt);
          ui?.update(dt, performance.now());
          perf.updateOverlay(dt);
          return;
        }
        // Innenraum: nur der Spieler zu Fuß, die Innenraum-Szene und die UI laufen.
        elapsedSeconds += dt;
        player.update(dt);
        // Im Gebäude untergetaucht: Fahndung/Heli-Suche laufen weiter, Autos und Beamte pausieren.
        police.setNightFactor(renderer.dayState.nightFactor);
        police.updateHidden(dt);
        ui?.setPoliceSight(police.getSightCones());
        shops?.update(dt);
        autohaus?.update(dt);
        interiors.update(dt);
        flightSchool?.update(dt);
        citylife?.update(dt);
        collections?.update(dt);
        fence?.update(dt);
        leisure?.update(dt);
        auction?.update(dt);
        workshopBusiness?.update(dt);
        gangs?.update(dt);
        airportWorld.update(dt, renderer.dayState.nightFactor);
        pollHints();
        gameAudio?.update(dt);
        ui?.update(dt, performance.now());
        perf.updateOverlay(dt);
        hudAccumulator += dt;
        if (hudAccumulator >= 0.1) {
          hudAccumulator = 0;
          fpsEl.textContent = String(Math.round(loop.fps));
          frameEl.textContent = `${loop.frameTimeMs.toFixed(1)} ms`;
          syncTimeUi();
          if (ui) {
            ui.setTelemetry(false, 0, 0, 0);
            const pos = player.controller.position;
            interiors.getDisplayPose(pos.x, pos.z, player.camera.yaw, displayPose);
            ui.setPlayerPose(displayPose.x, displayPose.z, displayPose.heading);
          }
        }
        return;
      }
      elapsedSeconds += dt;
      if (autoCycle) {
        renderer.setDayState(dayState);
        emitTimeIfChanged();
      }
      // Wetter weich fortschreiben (nur wenn die Simulation läuft, also nicht im Pause-Menü).
      // Jahreszeit folgt dem Spieltag (alle 1200 s ein neuer Tag → nächste Jahreszeit).
      const seasonNow = seasonForDay(Math.floor(elapsedSeconds / 1200) + 1);
      if (seasonNow !== currentSeason) {
        currentSeason = seasonNow;
        renderer.weather.setSeason(seasonNow);
        dayState = evaluateDay(hours);
        renderer.setDayState(dayState);
        emitTimeIfChanged();
        syncTimeUi();
      }
      const weatherState = renderer.stepWeather(dt);
      applyWeatherState(weatherState);
      pedWeather.update(
        traffic.pedestrians.peds,
        renderer.camera.position.x,
        renderer.camera.position.z,
        elapsedSeconds,
        weatherState.rain,
        weatherState.groundSnow,
      );
      weatherSaveTimer += dt;
      if (weatherSaveTimer >= 5) {
        weatherSaveTimer = 0;
        save.updateWeather(renderer.weather.serialize());
      }
      cameraPrePos.copy(renderer.camera.position);
      cameraPreQuat.copy(renderer.camera.quaternion);
      const activeVehicle = vehicles.manager.active;
      // U-Bahn ein-/aussteigen (F) an Stationen mit offenen Türen, aufs Dach klettern (F/Sprung).
      let ridingTrain = train?.isRiding === true;
      if (!activeVehicle && train) {
        const fpos = player.controller.position;
        const enterPressed = input.wasPressed('enterVehicle');
        const jumpPressed = input.wasPressed('jump');
        if (!ridingTrain && !train.isOnRoof) {
          if (enterPressed) {
            const prompt = train.getBoardPrompt(fpos.x, fpos.z);
            if (prompt && train.board()) {
              ridingTrain = true;
              player.setOnFoot(false);
              cameraBlendPending = true;
              trainRideLine = prompt.lineId;
              trainVisitedStations = new Set([prompt.station.id]);
              trainRingCredited = false;
              bus.emit('onNotification', {
                text: `U-Bahn ${prompt.lineId} eingestiegen · ${prompt.station.name}`,
                tone: 'info',
                durationMs: 1800,
              });
            } else if (train.tryClimbRoof(fpos.x, fpos.z)) {
              player.setOnFoot(false);
              cameraBlendPending = true;
              bus.emit('onNotification', {
                text: 'Auf den U-Bahn-Waggon geklettert – oben mitfahren, Vorsicht in Kurven!',
                tone: 'info',
                durationMs: 2400,
              });
            }
          } else if (jumpPressed && fpos.y <= 2.5 && train.tryClimbRoof(fpos.x, fpos.z)) {
            player.setOnFoot(false);
            cameraBlendPending = true;
            bus.emit('onNotification', {
              text: 'Auf den U-Bahn-Waggon geklettert – oben mitfahren, Vorsicht in Kurven!',
              tone: 'info',
              durationMs: 2400,
            });
          }
        } else if (ridingTrain) {
          if (enterPressed) {
            const exit = train.canExit() ? train.exitAtStation() : null;
            if (exit) {
              const ey = world.getGroundHeight(exit.x, exit.z);
              player.controller.teleport(exit.x, ey, exit.z, exit.yaw);
              player.camera.setYaw(exit.yaw);
              player.setOnFoot(true);
              cameraBlendPending = true;
              ridingTrain = false;
              save.updatePlayer({ x: exit.x, y: ey, z: exit.z, heading: exit.yaw });
              bus.emit('onNotification', {
                text: `U-Bahn ${exit.lineId} ausgestiegen · ${exit.station.name}`,
                tone: 'info',
                durationMs: 1800,
              });
            } else {
              bus.emit('onNotification', {
                text: 'U-Bahn hält nur an Stationen mit offenen Türen',
                tone: 'info',
                durationMs: 1800,
              });
            }
          }
        } else if (train.isOnRoof && (enterPressed || jumpPressed)) {
          // Freiwillig vom Dach abspringen -> kurzer Ragdoll-Sturz.
          const fall = train.dismountRoof();
          if (fall) {
            player.setOnFoot(true);
            player.controller.launchAirborne(fall.x, fall.y, fall.z, fall.heading);
            player.controller.knockback(fall.vx, fall.vz, Math.max(1.6, Math.hypot(fall.vx, fall.vz)));
            player.ragdoll.trigger(1.05, fall.vx, fall.vz);
            cameraBlendPending = true;
            bus.emit('onNotification', {
              text: 'Vom U-Bahn-Dach abgesprungen',
              tone: 'info',
              durationMs: 1800,
            });
          }
        }
      }
      const milHeliActive = military?.isHeliActive === true;
      const awActive = milHeliActive ? null : airwater?.active ?? null;
      if (milHeliActive) {
        // Kampfhubschrauber aktiv: eigene Kamera, Physik und HUD; Autos nur LOD pflegen.
        military?.update(dt);
        vehicles.manager.updateLodOnly(renderer.camera.position);
        airwater?.update(dt);
      } else if (awActive) {
        // Luft-/Wasserfahrzeug aktiv: eigene Kamera, Physik und HUD; Autos nur LOD pflegen.
        airwater?.update(dt);
        vehicles.manager.updateLodOnly(renderer.camera.position);
      } else if (activeVehicle) {
        vehicles.update(dt);
        airwater?.update(dt);
        // Drive-by aus dem Auto (Pistole/Revolver/SMG/PDW, eigene Munition, Auto-Ziel).
        const vp = activeVehicle.physics;
        player.updateVehicleCombat(dt, {
          x: vp.x,
          y: vp.y,
          z: vp.z,
          heading: vp.heading,
          speed: vp.speed,
          halfWidth: vp.spec.halfWidth,
          category: vp.spec.category ?? null,
        });
      } else if (ridingTrain) {
        // Mitfahrt: der Zug bewegt den Spieler, keine Fußsteuerung.
        vehicles.manager.updateLodOnly(renderer.camera.position);
        airwater?.update(dt);
      } else if (train?.isOnRoof === true) {
        // Auf dem Waggondach mitfahren: Position folgt dem Zug, keine Fußphysik.
        vehicles.manager.updateLodOnly(renderer.camera.position);
        airwater?.update(dt);
        const rp = train.getRoofPose();
        if (rp) {
          player.controller.teleport(rp.x, rp.y, rp.z, rp.heading);
          player.rig.root.position.set(rp.x, rp.y, rp.z);
          player.rig.root.rotation.set(0, rp.heading, 0);
        }
      } else {
        player.update(dt);
        // Absprungpunkte: Betreten hebt den Spieler fuer den Fallschirm in die Hoehe.
        parachuteLaunch.update(dt, player, !vehicles.manager.active, (text) => {
          bus.emit('onNotification', { text, tone: 'info', durationMs: 2400 });
        });
        // Auch zu Fuß die LOD-Stufe der geparkten Fahrzeuge aktualisieren.
        vehicles.manager.updateLodOnly(renderer.camera.position);
        airwater?.update(dt);
      }
      if (!milHeliActive) military?.update(dt);
      if (train) {
        train.update(dt);
        const roofFall = train.takeRoofFall();
        if (roofFall) {
          // Zu schnelle Kurve: Fliehkraft wirft den Spieler vom Dach (Ragdoll).
          player.setOnFoot(true);
          player.controller.launchAirborne(roofFall.x, roofFall.y, roofFall.z, roofFall.heading);
          const fallSpeed = Math.max(2.2, Math.hypot(roofFall.vx, roofFall.vz) * 0.45);
          player.controller.knockback(roofFall.vx, roofFall.vz, fallSpeed);
          player.ragdoll.trigger(1.2, roofFall.vx, roofFall.vz);
          cameraBlendPending = true;
          bus.emit('onNotification', {
            text: 'Zu schnell in der Kurve – vom U-Bahn-Dach geflogen!',
            tone: 'danger',
            durationMs: 2800,
          });
        }
        for (const ev of train.takeEvents()) {
          const lineId = ev.lineId;
          if (trainRideLine === lineId && ev.type === 'arrive') {
            trainVisitedStations.add(ev.station.id);
            const lineDef = TRAIN_LINES.find((line) => line.id === lineId);
            if (!trainRingCredited && lineDef && trainVisitedStations.size >= lineDef.route.stations.length) {
              trainRingCredited = true;
              const statState = save.state.stats;
              save.updateStats({ trainLinesCompleted: statState.trainLinesCompleted + 1 });
              bus.emit('onNotification', {
                text: `U-Bahn ${lineId} einmal komplett abgefahren – Ring geschafft!`,
                tone: 'success',
                durationMs: 3400,
              });
            }
          }
          if (ev.type === 'depart') {
            bus.emit('onNotification', {
              text: `Ansage U-Bahn ${lineId}: Nächster Halt ${ev.nextStation?.name ?? ev.station.name}.`,
              tone: 'info',
              durationMs: 3000,
            });
          } else {
            bus.emit('onNotification', {
              text: `Ansage U-Bahn ${lineId}: ${ev.station.name} – Türen öffnen.`,
              tone: 'info',
              durationMs: 2600,
            });
          }
        }
      }
      // Debug-Kamera streamt die Chunks um ihren Blickpunkt (nur für Tests/Screenshots).
      const playerPos = player.controller.position;
      const trainPose = train?.isRiding ? train.getRiderPose() : null;
      const milPose = milHeliActive ? military?.getDebugState().heli ?? null : null;
      const focusX = debugCamera ? debugCamera.px : milPose ? milPose.x : awActive ? awActive.physics.x : trainPose ? trainPose.x : activeVehicle ? activeVehicle.physics.x : playerPos.x;
      const focusZ = debugCamera ? debugCamera.pz : milPose ? milPose.z : awActive ? awActive.physics.z : trainPose ? trainPose.z : activeVehicle ? activeVehicle.physics.z : playerPos.z;
      world.update(dt, elapsedSeconds, focusX, focusZ);
      // Hofkisten im Landkreis: einsammeln → Geld, Ton, Meldung und Spielstand.
      {
        const ruralEvents = world.rural.takeEvents();
        for (const ev of ruralEvents) {
          if (ev.cash > 0) {
            player.controller.addCash(ev.cash);
            save.updatePlayer({ cash: player.controller.cash });
            bus.emit('onCashTransaction', { label: ev.type === 'crateBonus' ? 'Hofkisten-Bonus' : 'Hofkiste', amount: ev.cash, kind: 'reward' });
          }
          save.updateRural({ discovered: world.rural.getCollectedIds() });
          save.save('auto');
          bus.emit('onNotification', {
            text: ev.type === 'crateBonus' ? `${ev.label} – +${ev.cash} $ Bonus!` : `${ev.label} eingesammelt – +${ev.cash} $`,
            tone: 'success',
            durationMs: 2600,
          });
          audio.playPickup();
        }
        if (ruralAmbience) {
          ruralAmbience.update(dt, focusX, focusZ, renderer.dayState.nightFactor, device.mobile || renderer.preset.name === 'low');
        }
      }
      shadowFocus.set(focusX, 0, focusZ);
      renderer.updateShadowFollow(shadowFocus);
      // Weicher Kamera-Übergang zwischen Fuß- und Fahrzeugkamera.
      if (cameraBlendPending) {
        cameraBlendPending = false;
        cameraBlendFromPos.copy(cameraPrePos);
        cameraBlendFromQuat.copy(cameraPreQuat);
        cameraBlendT = 0;
      }
      if (cameraBlendT < 1) {
        cameraBlendT = Math.min(1, cameraBlendT + dt / CAMERA_BLEND_SEC);
        cameraBlendTargetPos.copy(renderer.camera.position);
        cameraBlendTargetQuat.copy(renderer.camera.quaternion);
        const ease = 1 - Math.pow(1 - cameraBlendT, 3);
        renderer.camera.position.lerpVectors(cameraBlendFromPos, cameraBlendTargetPos, ease);
        renderer.camera.quaternion.slerpQuaternions(cameraBlendFromQuat, cameraBlendTargetQuat, ease);
      }
      // Story-Cutscene-Kamera liegt über der normalen Spielerkamera.
      story?.applyCamera(renderer.camera, dt);
      story?.update(dt);
      police.setStoryWorld(storyMissions?.isActive() ?? false);
      police.setNightFactor(renderer.dayState.nightFactor);
      police.update(dt);
      dailyPolice?.tick(dt);
      emergency?.update(dt);
      ui?.setPoliceSight(police.getSightCones());
      traffic.update(dt);
      npcs?.update(dt);
      streetTalk?.update();
      missions?.update(dt);
      storyMissions?.update(dt);
      landStory?.update(dt);
      sideMissions?.update(dt);
      streetJobs?.update(dt);
      races?.update(dt);
      jobs?.update(dt);
      jobs2?.update(dt);
      shifts?.update(dt);
      industry?.update(dt);
      countryside?.update(dt, focusX, focusZ, hours);
      citylife?.update(dt);
      collections?.update(dt);
      fence?.update(dt);
      leisure?.update(dt);
      waterSport?.update(dt);
      auction?.update(dt);
      workshopBusiness?.update(dt);
      streetlife?.update(dt);
      animals?.update(dt);
      gangs?.update(dt);
      heists?.update(dt);
      christmas?.update(dt);
      festivalYear?.update(dt);
      tournaments?.update(dt);
      flightSchool?.update(dt);
      airportWorld.update(dt, renderer.dayState.nightFactor);
      // Navigation: Route, 3D-Marker und HUD-Zustand (Story, Missionen, freies Spiel).
      if (navi) {
        const navVehicle = vehicles.manager.active;
        const navTrain = train?.isRiding ? train.getRiderPose() : null;
        const navPose = milHeliActive && military
          ? { x: military.getDebugState().heli.x, z: military.getDebugState().heli.z, heading: military.getDebugState().heli.heading }
          : awActive && !awActive.physics.destroyed
          ? { x: awActive.physics.x, z: awActive.physics.z, heading: awActive.physics.heading }
          : navTrain
            ? { x: navTrain.x, z: navTrain.z, heading: navTrain.heading }
          : navVehicle && !navVehicle.physics.destroyed
            ? { x: navVehicle.physics.x, z: navVehicle.physics.z, heading: navVehicle.physics.heading }
            : { x: player.controller.position.x, z: player.controller.position.z, heading: player.camera.yaw };
        navi.setTarget(resolveNaviTarget());
        navi.update(dt, navPose, renderer.camera);
      }
      ui?.setTeleportAvailable(story?.isStoryActive() === true && !races?.isActive());
      // Handy-Wegpunkt erreicht? Dann automatisch löschen (nur wenn er gerade das Navi-Ziel ist).
      {
        const waypoint = save.state.phone.waypoint;
        if (waypoint && (missions?.getDebugState().activeId ?? null) === null) {
          const wpDist = Math.hypot(playerPos.x - waypoint.x, playerPos.z - waypoint.z);
          const wpVeh = vehicles.manager.active;
          const wpDistVeh = wpVeh && !wpVeh.physics.destroyed
            ? Math.hypot(wpVeh.physics.x - waypoint.x, wpVeh.physics.z - waypoint.z)
            : Infinity;
          if (Math.min(wpDist, wpDistVeh) < 6) {
            save.updatePhone({ waypoint: null });
            save.save('phone');
            bus.emit('onNotification', { text: 'Wegpunkt erreicht.', tone: 'success', durationMs: 2200 });
            ui?.phoneUi?.refresh();
          }
        }
      }
      viewpointSystem?.update(dt);
      shops?.update(dt);
      extras?.update(dt);
      interiors?.update(dt);
      autohaus?.update(dt);
      // Statistik: aktive Spielzeit und Distanz (nur im laufenden Spiel; Pause/Fotomodus zählen nicht).
      {
        const statsX = awActive && !awActive.physics.destroyed ? awActive.physics.x : activeVehicle && !activeVehicle.physics.destroyed ? activeVehicle.physics.x : playerPos.x;
        const statsZ = awActive && !awActive.physics.destroyed ? awActive.physics.z : activeVehicle && !activeVehicle.physics.destroyed ? activeVehicle.physics.z : playerPos.z;
        const travel = travelDelta(statsPrevX, statsPrevZ, statsX, statsZ);
        statsPrevX = statsX;
        statsPrevZ = statsZ;
        const playDelta = activePlayTimeDelta(dt);
        if (travel > 0 || playDelta > 0) {
          const statState = save.state.stats;
          const inVehicleStats =
            (awActive !== null && !awActive.physics.destroyed) ||
            (activeVehicle !== null && activeVehicle !== undefined && !activeVehicle.physics.destroyed);
          save.updateStats({
            playTimeSec: statState.playTimeSec + playDelta,
            distanceM: statState.distanceM + travel,
            ...(inVehicleStats
              ? { distanceCarM: statState.distanceCarM + travel }
              : { distanceFootM: statState.distanceFootM + travel }),
          });
        }
      }
      // Fahndung entkommen (Sterne fallen auf 0, ohne Verhaftung/Schlaf).
      {
        const lvl = Math.round(save.state.wanted.level);
        if (lastWantedStars > 0 && lvl === 0) {
          const nowMs = performance.now();
          if (nowMs - wantedOutcomeAt > 5000 && nowMs - sleepWantedAt > 5000) {
            save.updateStats({ wantedEscapes: save.state.stats.wantedEscapes + 1 });
          }
        }
        lastWantedStars = lvl;
      }
      // Sirene bei laufender Fahndung: Fußgänger in der Nähe geraten in Panik.
      sirenTimer -= dt;
      if (sirenTimer <= 0 && police.getDebugState().inPursuit) {
        sirenTimer = 0.8;
        const activeForSiren = vehicles.manager.active;
        const bx = activeForSiren && !activeForSiren.physics.destroyed ? activeForSiren.physics.x : player.controller.position.x;
        const bz = activeForSiren && !activeForSiren.physics.destroyed ? activeForSiren.physics.z : player.controller.position.z;
        traffic.reportSiren(bx, bz, 75);
      }
      gameAudio?.update(dt);
      world.setNightGlow(renderer.dayState.windowGlow);
      updateNightLights(dt);
      if (debugCamera) {
        renderer.camera.position.set(debugCamera.px, debugCamera.py, debugCamera.pz);
        renderer.camera.lookAt(debugCamera.tx, debugCamera.ty, debugCamera.tz);
      }
      if (train?.isRiding) {
        const cam = train.getRideCamera();
        renderer.camera.position.set(cam.px, cam.py, cam.pz);
        renderer.camera.lookAt(cam.tx, cam.ty, cam.tz);
      } else if (train?.isOnRoof) {
        const cam = train.getRoofCamera();
        renderer.camera.position.set(cam.px, cam.py, cam.pz);
        renderer.camera.lookAt(cam.tx, cam.ty, cam.tz);
      }
      viewpointSystem?.applyCamera();
      multiplayer?.update(dt);
      // Kontextabhängige Touch-Knöpfe: nur passende Knöpfe je Situation zeigen.
      if (ui) {
        const pc = player.controller;
        const touchContext = activeVehicle
          ? 'vehicle'
          : pc.inWater
            ? 'water'
            : milHeliActive || awActive || pc.parachuteDeployed
              ? 'air'
              : 'foot';
        ui.setTouchContext(touchContext);
      }
      ui?.update(dt, performance.now());
      // Tutorial (ab v5.8, neu ab v9.5): kurzer Einstieg – laufen, umsehen, Auto, erste Mission.
      if (ui?.isPlaying) {
        const tutorial = save.state.tutorial;
        const stepId = tutorial && !tutorial.completed ? currentTutorialStep(tutorial) : null;
        const pc = player.controller;
        const act = vehicles.manager.active;
        const onFoot = !act && !awActive && !milHeliActive && !(train?.isRiding ?? false);
        if (tutorial.step !== tutorialStepSeen) {
          tutorialStepSeen = tutorial.step;
          tutorialWalkAccum = 0;
          tutorialYawAccum = 0;
        }
        const dx = pc.position.x - tutorialLastX;
        const dz = pc.position.z - tutorialLastZ;
        tutorialLastX = pc.position.x;
        tutorialLastZ = pc.position.z;
        let yawDelta = player.camera.yaw - tutorialLastYaw;
        while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
        while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
        tutorialLastYaw = player.camera.yaw;
        if (stepId) {
          if (stepId === 'walk' && onFoot) tutorialWalkAccum += Math.hypot(dx, dz);
          if (stepId === 'look') tutorialYawAccum += Math.abs(yawDelta);
          const mdbg = missions?.getDebugState();
          const missionActive =
            (mdbg?.activeId ?? null) !== null ||
            storyMissions?.isActive() === true ||
            sideMissions?.isActive() === true ||
            landStory?.isActive() === true ||
            (jobs?.getDebugState().activeId ?? null) !== null ||
            (jobs2?.getDebugState().activeId ?? null) !== null ||
            (shifts?.getDebugState().activeId ?? null) !== null ||
            story?.isStoryActive() === true;
          let nearMissionStart = false;
          if (!missionActive && mdbg && stepId === 'mission') {
            for (const start of Object.values(mdbg.starts)) {
              if (start && Math.hypot(pc.position.x - start.x, pc.position.z - start.z) <= 8) {
                nearMissionStart = true;
                break;
              }
            }
          }
          ui.updateTutorial({
            walkedOnFoot: stepId === 'walk' && tutorialWalkAccum >= 3.5,
            lookedAround: stepId === 'look' && tutorialYawAccum >= 0.35,
            enteredVehicle: stepId === 'car' && act !== null && act !== undefined && !act.physics.destroyed,
            missionStarted: stepId === 'mission' && (missionActive || nearMissionStart),
          });
        }
      }
      perf.updateOverlay(dt);

      hudAccumulator += dt;
      if (hudAccumulator >= 0.1) {
        hudAccumulator = 0;
        fpsEl.textContent = String(Math.round(loop.fps));
        frameEl.textContent = `${loop.frameTimeMs.toFixed(1)} ms`;
        syncTimeUi();
        // Fahrzeug-/Spielerdaten für HUD, Minimap und Spielstand (max. 10×/s, ohne HUD-DOM-Spam).
        ui?.setMultiplayerMarkers(multiplayer?.getMapMarkers() ?? []);
        if (ui) {
          const active = vehicles.manager.active;
          const aw = milHeliActive ? null : airwater?.active ?? null;
          const milHeli = milHeliActive && military ? military.getDebugState().heli : null;
          if (milHeli) {
            ui.setTelemetry(false, 0, 0, 0);
            ui.setVehicleExtra(null);
            ui.setTrainInfo(null);
            ui.setPlayerPose(milHeli.x, milHeli.z, milHeli.heading);
            save.updateVehicle(null);
            save.updatePlayer({ x: milHeli.x, y: milHeli.y, z: milHeli.z, heading: milHeli.heading, medkits: player.controller.medkits });
          } else if (aw) {
            const p = aw.physics;
            ui.setTelemetry(false, 0, 0, 0);
            ui.setPlayerPose(p.x, p.z, p.heading);
            save.updatePlayer({ x: p.x, y: p.y, z: p.z, heading: p.heading, medkits: player.controller.medkits });
          } else if (active) {
            const p = active.physics;
            ui.setTelemetry(true, p.speed * 3.6, active.gear, p.nitro);
            ui.setTrainInfo(null);
            ui.setVehicleExtra({
              pedalStamina: p.isBicycle ? p.pedalStamina : null,
              actionLabel: p.actionHint,
              actionActive: p.spec.hasBucket
                ? p.lift > 0.05
                : p.spec.hasLift
                ? p.liftTarget > 0.5
                : p.spec.hasTipper
                  ? p.bedTiltTarget > 0.1
                  : p.spec.doorCount
                    ? p.doorsOpen
                    : p.spec.trailerSpecId
                      ? p.trailerCoupled
                      : false,
            });
            ui.setPlayerPose(p.x, p.z, p.heading);
            save.updateVehicle({
              id: active.id,
              name: active.physics.spec.name,
              health: active.physics.health,
              x: p.x,
              y: 0,
              z: p.z,
              heading: p.heading,
              color: active.rig.bodyColor,
            });
          } else {
            ui.setTelemetry(false, 0, 0, 0);
            ui.setVehicleExtra(null);
            if (train?.isRiding) {
              const rp = train.getRiderPose();
              const ry = world.getGroundHeight(rp.x, rp.z);
              player.controller.teleport(rp.x, ry, rp.z, rp.heading);
              ui.setPlayerPose(rp.x, rp.z, rp.heading);
              const td = train.getDebugState();
              const canExit = train.canExit();
              ui.setTrainInfo(
                canExit
                  ? `U-Bahn ${rp.lineId} · ${td.stationName} · Türen offen – [F] aussteigen`
                  : `U-Bahn ${rp.lineId} → Nächster Halt ${td.nextStationName} · noch ${Math.max(0, Math.round(td.nextStationDistance))} m · [F] an Station`,
              );
              save.updatePlayer({ x: rp.x, y: ry, z: rp.z, heading: rp.heading, medkits: player.controller.medkits });
            } else if (train?.isOnRoof) {
              const rp = train.getRoofPose();
              if (rp) {
                ui.setPlayerPose(rp.x, rp.z, rp.heading);
                ui.setTrainInfo(
                  `U-Bahn ${rp.lineId} · Auf dem Dach · ${Math.max(0, Math.round(rp.speed * 3.6))} km/h – [F] oder Sprung abspringen`,
                );
                save.updatePlayer({ x: rp.x, y: rp.y, z: rp.z, heading: rp.heading, medkits: player.controller.medkits });
              }
            } else {
              const pos = player.controller.position;
              const yaw = player.camera.yaw;
              ui.setPlayerPose(pos.x, pos.z, yaw);
              const boardPrompt = train?.getBoardPrompt(pos.x, pos.z) ?? null;
              ui.setTrainInfo(boardPrompt ? boardPrompt.text : null);
              save.updatePlayer({ x: pos.x, y: pos.y, z: pos.z, heading: yaw, medkits: player.controller.medkits });
            }
          }
          save.updateTime({ hours: dayState.timeHours, day: Math.floor(elapsedSeconds / 1200) + 1 });
        }
      }
    },
    render() {
      try {
        const interiorScene = interiors?.isInside ? interiors.activeScene : null;
        if (interiorScene) {
          renderer.renderInterior(interiorScene, loop.timeScale >= 0 ? loop.fixedStep : 0, elapsedSeconds);
        } else {
          renderer.render(photoMode?.active ? 0 : loop.timeScale >= 0 ? loop.fixedStep : 0, elapsedSeconds);
        }
      } catch (error) {
        (window as unknown as { __webgtaRenderError?: string }).__webgtaRenderError = String(
          (error as Error)?.stack ?? error,
        );
        throw error;
      }
      const info = renderer.renderer.info;
      perf.sample(performance.now(), info.render, info.memory, {
        renderScale: renderer.renderScale,
        pixelRatio: renderer.renderer.getPixelRatio(),
        width: window.innerWidth,
        height: window.innerHeight,
      });
      input.endFrame();
    },
  });

  const resize = (): void => {
    renderer.resize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  // Tab-Wechsel: Schleife sauber pausieren (kein Weiterrechnen im Hintergrund) und
  // beim Zurückkehren ohne Riesenschritt fortsetzen. Spiel-Pause im Menü bleibt erhalten.
  let hiddenPaused = false;
  let hiddenAtMs = 0;
  const onVisibility = (): void => {
    if (document.hidden) {
      hiddenAtMs = Date.now();
      if (loop.isRunning && !loop.isPaused && ui?.isPlaying) {
        loop.pause();
        hiddenPaused = true;
      }
    } else if (hiddenPaused) {
      hiddenPaused = false;
      // Tab war zu lange im Hintergrund: sauber weiterlaufen statt aufholen (v9.10).
      const back = backgroundReturn(hiddenAtMs > 0 ? Date.now() - hiddenAtMs : 0);
      hiddenAtMs = 0;
      if (back.long) {
        input.resetState();
        renderer.invalidateShadows();
        loop.resetClock();
        if (back.message) bus.emit('onNotification', { text: back.message, tone: 'info', durationMs: 5000 });
      }
      if (ui?.isPlaying) {
        loop.resume();
      } else {
        loop.resetClock();
      }
      renderer.invalidateShadows();
    } else {
      const back = backgroundReturn(hiddenAtMs > 0 ? Date.now() - hiddenAtMs : 0);
      hiddenAtMs = 0;
      loop.resetClock();
      if (back.long) {
        input.resetState();
        renderer.invalidateShadows();
        if (back.message) bus.emit('onNotification', { text: back.message, tone: 'info', durationMs: 5000 });
      }
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  resize();
  // Startzeitpunkt aus der echten Uhrzeit ableiten, damit die Vorschau atmosphärisch startet.
  hours = 17.5;
  dayState = evaluateDay(hours);
  renderer.setDayState(dayState);

  // WebGL-Kontextverlust sauber behandeln: Schleife anhalten, Hinweis zeigen, nach
  // Wiederherstellung neu laden (Three-Ressourcen sind nach Kontextverlust neu aufzubauen).
  const onContextLost = (event: Event): void => {
    event.preventDefault();
    try {
      loop.pause();
      loop.stop();
    } catch {
      // Loop ist vielleicht schon gestoppt.
    }
    crashLog.record({ message: 'Die Grafik im Browser wurde zurückgesetzt.', error: 'WebGL context lost', where: 'webglcontextlost', kind: 'webgl' });
    if (!crashOverlayOpen) showCrashOverlay('webgl');
  };
  const onContextRestored = (): void => {
    window.location.reload();
  };
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);

  // Erster Frame synchron, danach Schleife starten und Ladeoverlay ausblenden.
  loop.advance(0);
  tracker.completeStep('systems');
  renderLoading();
  stopLoadingTicker();
  loading.hidden = true;
  hud.dataset.ready = 'true';
  loop.start();
  if (tracker.failedCount > 0) {
    showReloadNotice(loadingFailureMessage(tracker.failedCount));
    bus.emit('onNotification', { text: loadingFailureMessage(tracker.failedCount), tone: 'warning', durationMs: 6000 });
  }

  // ---------------------------------------------------------------- Spielstand-Integration

  const START_CAR_POS = { x: -24, z: 7.5, heading: Math.PI / 2 };

  const resolveSavedVehicleSpec = (id: string | null, name: string | null): string | null => {
    for (const spec of Object.values(VEHICLE_SPECS)) {
      if (id && (id === spec.id || id.startsWith(`${spec.id}_`))) return spec.id;
      if (name && name === spec.name) return spec.id;
    }
    return null;
  };

  const applyWeaponsFromSave = (weapons: WeaponsSave): void => {
    // Kopie anlegen: setAmmo/equip/setOwned lösen onWeaponChange aus, das den Spielstand
    // mutiert. Deshalb owned/active vorher als Schnappschuss lesen, sonst überschreibt
    // z. B. der Fallback auf Fäuste beim Neustart die gewünschte Startwaffe.
    const ids = WEAPON_ORDER;
    const owned = [...weapons.owned];
    const active = weapons.active;
    const slots = ids.map((id) => {
      const slot = weapons.slots[id];
      return { id, magazine: slot?.magazine ?? 0, reserve: slot?.reserve ?? 0 };
    });
    // Ausrüstung + Upgrades zuerst, damit Magazin-/Reservegrenzen stimmen.
    player.combat.setLoadout(save.loadout);
    player.setEquipment(save.state.equipment.owned);
    player.setWeaponSlots(save.state.equipment.weaponSlots);
    player.combat.setOwned(owned);
    for (const slot of slots) {
      if (!WEAPONS[slot.id]) continue;
      player.combat.setAmmo(slot.id, slot.magazine, slot.reserve);
    }
    const fallback = owned.includes('pistol') ? 'pistol' : 'fists';
    if (player.combat.weaponId !== active) {
      player.combat.equip(active);
    }
    // Falls die gespeicherte aktive Waffe nicht im Besitz ist, auf eine besessene Waffe wechseln.
    if (player.combat.weaponId !== active) {
      player.combat.equip(fallback);
    }
  };

  const resetStartCar = (): void => {
    const starter = vehicles.manager.vehicles.find((entry) => entry.physics.spec.id === 'kestrel240');
    if (!starter) return;
    vehicles.manager.setTuning(starter, defaultTuning());
    starter.physics.reset(START_CAR_POS.x, START_CAR_POS.z, START_CAR_POS.heading);
    starter.physics.health = starter.physics.spec.maxHealth;
    starter.rig.root.position.set(START_CAR_POS.x, 0, START_CAR_POS.z);
    starter.rig.root.rotation.y = START_CAR_POS.heading;
  };

  const leaveVehicle = (): void => {
    if (military?.isHeliActive) military.forceExitHeli();
    if (airwater?.active) airwater.exitActive();
    if (!vehicles.manager.active) return;
    vehicles.manager.exitVehicle();
    if (vehicles.manager.active) vehicles.manager.active = null;
    player.setOnFoot(true);
  };

  /** Figuren-Look (v5.6): eigener Kleiderschrank-Look oder klassisches Outfit-Preset. */
  const applyWardrobe = (): void => {
    const appearanceState = save.state.appearance;
    const look = appearanceState?.wardrobe?.custom
      ? resolveLookColors(currentLook(appearanceState.wardrobe))
      : legacyLookColors(outfitById(appearanceState?.outfit ?? 'klassik'));
    player.rig.setLook(look);
  };

  /** Neues Spiel / Neustart: Startwerte aus SaveManager auf Spieler, Waffen, Auto, Fahndung, Zeit anwenden. */
  const applyOutfit = (id: OutfitId): void => {
    player.rig.setOutfit(outfitById(id));
    applyWardrobe();
  };
  applyOutfit(save.state.appearance?.outfit ?? 'klassik');

  const resetToNewGameState = (): void => {
    resetTutorialTracking();
    resetDailyTracking();
    prison?.forceClose();
    appearance?.closePanel();
    interiors?.forceLeave();
    leaveVehicle();
    resetStartCar();
    const fresh = createDefaultSave();
    save.updateDailyTasks(fresh.dailyTasks);
    resetDailyTracking();
    applyOutfit('klassik');
    player.controller.teleport(spawnPoint.x, spawnGround, spawnPoint.z, spawnPoint.yaw);
    player.camera.setYaw(spawnPoint.yaw);
    player.controller.restoreStats(fresh.player);
    save.updatePlayer({
      x: spawnPoint.x,
      y: spawnGround,
      z: spawnPoint.z,
      heading: spawnPoint.yaw,
      health: fresh.player.health,
      armor: fresh.player.armor,
      stamina: fresh.player.stamina,
      cash: fresh.player.cash,
    });
    save.updateWeapons({ active: 'pistol', owned: ['fists', 'pistol'], slots: fresh.weapons.slots });
    save.updateEquipment({ owned: [], upgrades: {}, weaponSlots: defaultWeaponSlots(['fists', 'pistol']) });
    applyWeaponsFromSave(save.state.weapons);
    save.updateVehicle(null);
    save.resetGarage();
    applyOutfit('klassik');
    save.updateWanted({ level: 0, heat: 0, inPursuit: false });
    police.wantedAdapter.load({ heat: 0, cooldownAt: 0 });
    dailyPolice?.syncFromSave();
    save.updateTime({ hours: 17.5, day: 1 });
    hours = 17.5;
    autoCycle = true;
    currentSeason = 'spring';
    renderer.weather.restore('clear', true, 'spring');
    save.updateWeather({ kind: 'clear', auto: true, season: 'spring' });
    elapsedSeconds = 0;
    lastEmittedHour = -1;
    lastEmittedPhase = dayState.phase;
    dayState = evaluateDay(hours);
    renderer.setDayState(dayState);
    emitTimeIfChanged();
    syncTimeUi();
    missions?.syncFromSave();
    storyMissions?.syncFromSave();
    sideMissions?.syncFromSave();
    streetJobs?.syncFromSave();
    races?.syncFromSave();
    landStory?.syncFromSave();
    story?.syncFromSave();
    save.updateMissions({ active: null, checkpointIndex: 0 });
    shops?.closePanel();
    autohaus?.closePanel();
    business?.syncFromSave();
    extras?.syncFromSave();
    jobs?.syncFromSave();
    jobs2?.syncFromSave();
    shifts?.syncFromSave();
    industry?.syncFromSave();
    citylife?.syncFromSave();
    collections?.syncFromSave();
    fence?.syncFromSave();
    leisure?.syncFromSave();
    waterSport?.syncFromSave();
    auction?.syncFromSave();
    workshopBusiness?.syncFromSave();
    gangs?.syncFromSave();
    heists?.syncFromSave();
    christmas?.syncFromSave();
    festivalYear?.syncFromSave();
    npcs?.syncFromSave();
    military?.syncFromSave();
  };

  /** „Weiter“: gespeicherten Stand vollständig wiederherstellen. */
  const restoreFromSave = (state: GameSave): void => {
    // Fahndungsstand vor allen Wiederherstellungs-Callbacks sichern: setStoryWorld(true)
    // unten setzt das WantedSystem zurück und schreibt über onWantedChange sonst den
    // gespeicherten Stand in state.wanted. Außerdem darf das Equippen der Waffe keine
    // "Waffe in der Öffentlichkeit"-Fahndung auslösen.
    const wantedSnapshot = { level: state.wanted.level, heat: state.wanted.heat };
    prison?.forceClose();
    interiors?.forceLeave();
    leaveVehicle();
    police.setStoryWorld(true);

    const hasPlayerPos = Number.isFinite(state.player.x) && Number.isFinite(state.player.z);
    const px = hasPlayerPos ? state.player.x : spawnPoint.x;
    const pz = hasPlayerPos ? state.player.z : spawnPoint.z;
    const heading = Number.isFinite(state.player.heading) ? state.player.heading : spawnPoint.yaw;
    const groundY = world.getGroundHeight(px, pz);
    player.controller.teleport(px, groundY, pz, heading);
    player.camera.setYaw(heading);
    player.controller.restoreStats(state.player);
    applyWeaponsFromSave(state.weapons);
    applyOutfit(outfitById(state.appearance?.outfit).id);

    hours = Number.isFinite(state.time.hours) ? state.time.hours : 17.5;
    christmasMode = state.settings.christmasMode !== false;
    christmas?.setMode(christmasMode);
    autoCycle = true;
    elapsedSeconds = Math.max(0, state.time.day - 1) * 1200;
    lastEmittedHour = -1;
    lastEmittedPhase = dayState.phase;
    renderer.weather.restore(
      state.weather.kind,
      state.weather.auto,
      isSeason(state.weather.season) ? state.weather.season : seasonForDay(state.time.day ?? 1),
    );
    currentSeason = renderer.weather.state.season;
    if (state.settings.weatherEffects === false) {
      renderer.weather.setAuto(false);
      renderer.weather.setWeather('clear', { immediate: true });
    }
    dayState = evaluateDay(hours);
    renderer.setDayState(dayState);
    applyWeatherState(renderer.stepWeather(0));
    emitTimeIfChanged();
    syncTimeUi();

    // Fahndung über den Adapter des Polizei-Moduls (Hitze im Save 0..1, im System 0..100).
    const level = Math.round(Math.max(0, Math.min(5, wantedSnapshot.level)));
    let heat = Math.max(0, Math.min(1, wantedSnapshot.heat)) * 100;
    if (heat < 0.5 && level > 0) heat = WANTED_THRESHOLDS[level] ?? 0;
    // cooldownAt ist eine absolute Uhrzeit im WantedSystem (nicht relativ).
    police.wantedAdapter.load({ heat, cooldownAt: level > 0 ? police.wantedSystem.time + 6 : 0 });
    police.setStoryWorld(false);

    // Fahrzeugzustand: gespeichertes Auto am Ort mit Zustand wieder aufbauen und betreten.
    if (state.vehicle.id || state.vehicle.name) {
      const specId = resolveSavedVehicleSpec(state.vehicle.id, state.vehicle.name);
      if (specId) {
        const vx = Number.isFinite(state.vehicle.x) ? state.vehicle.x : px;
        const vz = Number.isFinite(state.vehicle.z) ? state.vehicle.z : pz;
        // Tuning des Fahrzeugs aus dem Spielstand laden (alte Spielstände: Serie + gespeicherte Farbe).
        const tuning = sanitizeTuning(state.garage.tuning[specId]);
        if (tuning.color === null && typeof state.vehicle.color === 'number' && state.vehicle.color > 0) {
          tuning.color = state.vehicle.color;
        }
        const entry = vehicles.manager.spawnVehicle(specId, vx, vz, state.vehicle.heading, tuning);
        save.addOwnedVehicle(specId);
        entry.rig.applyTuning(tuning);
        const maxHealth = entry.physics.spec.maxHealth;
        const savedHealth = state.vehicle.health > 0 ? state.vehicle.health : maxHealth;
        entry.physics.health = Math.max(1, Math.min(maxHealth, savedHealth));
        if (typeof state.vehicle.color === 'number' && state.vehicle.color > 0) {
          entry.rig.setBodyColor(state.vehicle.color);
        }
        if (vehicles.manager.enterVehicle(entry)) {
          player.setOnFoot(false);
        }
      }
    }

    save.updatePlayer({ x: px, y: groundY, z: pz, heading });
    save.updateTime({ hours, day: Math.max(1, Math.round(state.time.day)) });
    // Aktive Mission aus dem Spielstand wiederherstellen (nicht vorher löschen).
    missions?.syncFromSave();
    storyMissions?.syncFromSave();
    sideMissions?.syncFromSave();
    streetJobs?.syncFromSave();
    races?.syncFromSave();
    landStory?.syncFromSave();
    story?.syncFromSave();
    business?.syncFromSave();
    extras?.syncFromSave();
    jobs?.syncFromSave();
    jobs2?.syncFromSave();
    shifts?.syncFromSave();
    industry?.syncFromSave();
    citylife?.syncFromSave();
    collections?.syncFromSave();
    fence?.syncFromSave();
    leisure?.syncFromSave();
    waterSport?.syncFromSave();
    auction?.syncFromSave();
    workshopBusiness?.syncFromSave();
    gangs?.syncFromSave();
    heists?.syncFromSave();
    christmas?.syncFromSave();
    festivalYear?.syncFromSave();
    npcs?.syncFromSave();
    military?.syncFromSave();
    // Gespeichertes Gefängnis (justice.prison) wiederherstellen – additiv, alte Saves haben nichts.
    prison?.restoreFromSave();
    // Tagesaufgaben: Zählerstände auf den geladenen Stand setzen.
    resetDailyTracking();
    // Polizei-Alltag (justice.daily): Kontrolle beenden, Haftbefehl an die Polizei melden.
    dailyPolice?.syncFromSave();
  };

  // ---------------------------------------------------------------- In-Game-Handy (v2.1)

  let carCallToken = 0;

  const currentPose = (): { x: number; z: number; heading: number; inVehicle: boolean } => {
    const active = vehicles.manager.active;
    if (active && !active.physics.destroyed) {
      return { x: active.physics.x, z: active.physics.z, heading: active.physics.heading, inVehicle: true };
    }
    const pos = player.controller.position;
    return { x: pos.x, z: pos.z, heading: player.camera.yaw, inVehicle: false };
  };

  const buildPhoneMapModel = (): PhoneMapModel => {
    const pose = currentPose();
    const mdbg = missions?.getDebugState();
    const completed = save.state.missions.completed;
    const waypoint = save.phone.waypoint;
    const navTarget = waypoint ? null : resolveNaviTarget();
    const storyMapMissions: PhoneMapModel['missions'] = MISSION_ORDER.map((id) => ({
      id,
      title: MISSION_DEFS[id].title,
      x: mdbg?.starts[id]?.x ?? 0,
      z: mdbg?.starts[id]?.z ?? 0,
      done: completed.includes(id),
      active: mdbg?.activeId === id,
    }));
    // Laufendes Story-Kapitel bzw. Story-Ziel zusätzlich auf der Handy-Karte zeigen.
    const storyTarget = story?.isStoryActive() ? story.getNavigationTarget() : null;
    if (storyTarget) {
      const chapter = getCurrentChapter(save.state.story);
      storyMapMissions.unshift({
        id: `story-${storyTarget.id}`,
        title: chapter ? `Kapitel ${chapter.number}: ${chapter.title}` : storyTarget.label,
        x: storyTarget.x,
        z: storyTarget.z,
        done: false,
        active: true,
      });
    }
    // Weihnachts-Update (v3.6): Markt, Dorf und offene Geschenke/Glöckchen auf der Handy-Karte.
    if (save.state.settings.christmasMode !== false) {
      storyMapMissions.push({
        id: 'weihnachtsmarkt',
        title: CHRISTMAS_MARKET.name,
        x: CHRISTMAS_MARKET.x,
        z: CHRISTMAS_MARKET.z,
        done: false,
        active: christmas?.isMissionRunning === true,
      });
      storyMapMissions.push({
        id: 'weihnachtsdorf',
        title: CHRISTMAS_VILLAGE.name,
        x: CHRISTMAS_VILLAGE.x,
        z: CHRISTMAS_VILLAGE.z,
        done: false,
        active: false,
      });
      for (const item of CHRISTMAS_ITEMS) {
        if (save.state.christmas.collected.includes(item.id)) continue;
        storyMapMissions.push({
          id: item.id,
          title: item.label,
          x: item.x,
          z: item.z,
          done: false,
          active: false,
        });
      }
    }
    // Hehlerwerkstatt (v6.7): fester Ort auf der Handy-Karte.
    storyMapMissions.push({
      id: 'hehlerwerkstatt',
      title: HEHLER_LOCATION.shortLabel,
      x: HEHLER_LOCATION.markerX,
      z: HEHLER_LOCATION.markerZ,
      done: false,
      active: fence?.isPanelOpen === true,
    });
    return {
      playerX: pose.x,
      playerZ: pose.z,
      heading: pose.heading,
      inVehicle: pose.inVehicle,
      targetX: waypoint ? waypoint.x : navTarget?.x ?? null,
      targetZ: waypoint ? waypoint.z : navTarget?.z ?? null,
      wanted: {
        level: police.wantedSystem.level,
        heat: police.wantedSystem.heat / 100,
        inPursuit: police.wantedSystem.inPursuit,
      },
      missions: storyMapMissions,
      leisure: { places: leisurePhoneModel(save.state.leisure).places },
      jobs: [
        ...JOB_ORDER.map((id) => ({
          id,
          title: JOB_DEFS[id].title,
          x: JOB_DEFS[id].start.x,
          z: JOB_DEFS[id].start.z,
          color: JOB_DEFS[id].accent,
          active: jobs?.getDebugState().activeId === id,
        })),
        ...JOBS2_ORDER.map((id) => ({
          id: `j2-${id}`,
          title: JOBS2_DEFS[id].title,
          x: JOBS2_DEFS[id].start.x,
          z: JOBS2_DEFS[id].start.z,
          color: JOBS2_DEFS[id].accent,
          active: jobs2?.getDebugState().activeId === id,
        })),
        ...SHIFT_ORDER.map((id) => ({
          id: `sh-${id}`,
          title: `Schicht: ${SHIFT_DEFS[id].title}`,
          x: SHIFT_DEFS[id].start.x,
          z: SHIFT_DEFS[id].start.z,
          color: SHIFT_DEFS[id].accent,
          active: shifts?.activeId === id,
        })),
        ...MINIGAME_ORDER.map((id) => ({
          id: `mg-${id}`,
          title: MINIGAME_DEFS[id].title,
          x: INTERIOR_BY_ID[MINIGAME_DEFS[id].interior]?.doorX ?? 0,
          z: INTERIOR_BY_ID[MINIGAME_DEFS[id].interior]?.doorZ ?? 0,
          color: MINIGAME_DEFS[id].color,
          active: minigames?.activeGame === id,
        })),
        ...sideMissionMapMarkers(sideMissions?.getActiveId() ?? null),
        ...streetJobMapMarkers(streetJobs?.getActiveId() ?? null),
        ...INDUSTRY_MAP_MARKERS.map((m) => ({
          id: `ind-${m.id}`,
          title: m.label,
          x: m.x,
          z: m.z,
          color: m.color,
          active: industry?.activeJobId !== null && industry?.activeJobId !== undefined && m.label.toLowerCase().includes(industry.activeJobId === 'fabrik-schicht' ? 'schichtarbeiter' : industry.activeJobId === 'container-raub' ? 'überfall' : 'gabelstapler'),
          category: m.category,
          icon: m.icon,
          sublabel: m.sublabel,
        })),
        ...TOURNAMENT_ORDER.map((id) => {
          const venue = TOURNAMENT_VENUES[id];
          return {
            id: `tour-${id}`,
            title: venue.title,
            x: venue.x,
            z: venue.z,
            color: venue.color,
            active: false,
            category: 'turniere' as const,
            icon: venue.icon,
            sublabel: 'Turnier',
          };
        }),
        ...countrysideMapMarkers().map((m) => ({
          id: `um-${m.id}`,
          title: m.label,
          x: m.x,
          z: m.z,
          color: m.color,
          active: false,
          category: m.category,
          icon: m.icon,
          sublabel: m.sublabel,
        })),
        ...WATERPLAY_MAP_MARKERS.map((m) => ({
          id: m.id,
          title: m.label,
          x: m.x,
          z: m.z,
          color: m.color,
          active: false,
          category: m.category,
          icon: m.icon,
          sublabel: m.sublabel,
        })),
      ],
    };
  };

  const buildPhoneMissionModel = (): PhoneMissionModel => {
    const mdbg = missions?.getDebugState();
    const activeId = mdbg?.activeId ?? null;
    const smDbg = storyMissions?.getDebugState() ?? null;
    const storyMissionActive = smDbg?.activeId !== null && smDbg?.activeId !== undefined;
    const ldbg = landStory?.getDebugState() ?? null;
    const landMissionActive = ldbg?.activeId !== null && ldbg?.activeId !== undefined;
    let activeTitle: string | null = null;
    let activeObjective: string | null = null;
    let progressText = '';
    let progressFrac: number | null = null;
    let timeLeftSec: number | null = null;
    if (!activeId && storyMissionActive && smDbg?.activeId) {
      const def = STORY_MISSION_DEFS[smDbg.activeId];
      const runtime = smDbg.runtime;
      activeTitle = def.title;
      activeObjective = runtime?.hint ?? def.briefing;
      const stepTotal = Math.max(1, runtime?.stepTotal ?? def.steps.length);
      const stepIndex = runtime?.stepIndex ?? 0;
      progressText = `Schritt ${Math.min(stepTotal, stepIndex + 1)}/${stepTotal}`;
      if (runtime?.stepKind === 'shoot') progressText += ` · Gegner ${runtime.defeated}/${runtime.enemies}`;
      else if (runtime?.stepKind === 'interact' && runtime.holdTargetSec > 0) {
        progressText += ` · ${Math.min(runtime.holdTargetSec, Math.round(runtime.holdSec))}/${runtime.holdTargetSec} s`;
      } else if (runtime?.stepKind === 'race') {
        progressText += ` · Checkpoint ${Math.min(runtime.checkpointTotal, runtime.checkpointIndex + 1)}/${runtime.checkpointTotal}`;
      }
      progressFrac = Math.min(1, stepIndex / stepTotal);
      timeLeftSec = smDbg.timeLeftSec;
    } else if (landMissionActive && ldbg?.activeId) {
      const def = LAND_MISSION_DEFS[ldbg.activeId];
      const runtime = ldbg.runtime;
      activeTitle = `Landluft: ${def.title}`;
      activeObjective = runtime?.hint ?? def.briefing;
      const stepTotal = Math.max(1, runtime?.stepTotal ?? def.steps.length);
      const stepIndex = runtime?.stepIndex ?? 0;
      progressText = `Schritt ${Math.min(stepTotal, stepIndex + 1)}/${stepTotal}`;
      if (runtime?.stepKind === 'race') {
        progressText += ` · Checkpoint ${Math.min(runtime.checkpointTotal, runtime.checkpointIndex + 1)}/${runtime.checkpointTotal}`;
      } else if (runtime?.stepKind === 'collect') {
        progressText += ` · ${Math.min(runtime.collectTotal, runtime.collectIndex + 1)}/${runtime.collectTotal}`;
      } else if (runtime?.stepKind === 'shoot') {
        progressText += ` · Gegner ${runtime.defeated}/${runtime.enemies}`;
      }
      progressFrac = Math.min(1, stepIndex / stepTotal);
      timeLeftSec = ldbg.timeLeftSec;
    } else if (activeId) {
      const def = MISSION_DEFS[activeId];
      activeTitle = def.title;
      const target = missions?.getNavigationTarget();
      activeObjective = target?.label ?? def.briefing;
      const total = def.checkpoints.length;
      const cp = Math.max(0, mdbg?.checkpointIndex ?? 0);
      if (activeId === 'delivery') {
        const condition = Math.max(0, Math.min(100, mdbg?.packageCondition ?? 100));
        progressText = `Paketzustand ${Math.round(condition)} %`;
        progressFrac = condition / 100;
      } else {
        progressText = `Checkpoint ${Math.min(total, cp + 1)}/${total}`;
        progressFrac = total > 0 ? Math.min(1, cp / total) : 0;
      }
      timeLeftSec = mdbg?.timeLeftSec ?? null;
    }
    const storyState = save.state.story;
    const chapter = getCurrentChapter(storyState);
    const beat = getCurrentBeat(storyState);
    const storyActive = story?.isStoryActive() === true;
    let storyBeatLabel = 'Keine Story aktiv – freies Spiel in Neon Bay.';
    if (storyState.finished && !storyActive) {
      storyBeatLabel = 'Story abgeschlossen – freies Spiel.';
    } else if (storyActive && beat) {
      switch (beat.kind) {
        case 'chapterCard':
          storyBeatLabel = `Kapitelkarte: ${beat.title}`;
          break;
        case 'dialogue':
          storyBeatLabel = `Dialog mit ${beat.speaker}`;
          break;
        case 'radio':
          storyBeatLabel = `Funk von ${beat.speaker}`;
          break;
        case 'mission':
          storyBeatLabel = `Mission: ${beat.title} – ${beat.briefing}`;
          break;
        case 'decision':
          storyBeatLabel = `Entscheidung: ${beat.prompt}`;
          break;
        case 'ending':
          storyBeatLabel = 'Ende der Story';
          break;
      }
    }
    const jobDbg = jobs?.getDebugState() ?? null;
    const jobInfo = jobs?.getActiveInfo() ?? null;
    const job2Info = jobInfo ? null : jobs2?.getActiveInfo() ?? null;
    const shiftInfo = jobInfo || job2Info ? null : shifts?.getActiveInfo() ?? null;
    const industryInfo = jobInfo || job2Info || shiftInfo ? null : industry?.getActiveInfo() ?? null;
    const sideDbg = sideMissions?.getDebugState() ?? null;
    const sideActiveId = sideDbg?.activeId ?? null;
    const streetJobsActiveId = streetJobs?.getActiveId() ?? null;
    const streetPhoneJob = streetJobs?.getPhoneActiveJob() ?? null;
    const phoneJobs = [
      ...JOB_ORDER.map((id) => ({
        id,
        title: JOB_DEFS[id].title,
        tagline: JOB_DEFS[id].tagline,
        category: JOB_DEFS[id].category as string,
        status: (jobDbg?.statuses[id] ?? 'open') as 'open' | 'active' | 'completed',
        rewardLabel: JOB_DEFS[id].rewardLabel,
        bestTimeSec: jobDbg?.bestTimes[id] ?? null,
        completedCount: jobDbg?.completedCounts[id] ?? 0,
      })),
      ...jobs2PhoneJobList(save.state.jobs2, job2Info?.id ?? null),
      ...shiftsPhoneJobList(save.state.shifts, shiftInfo?.id ?? null),
      ...industryPhoneJobList(save.state.industrie, industry?.activeJobId ?? null, currentDay()),
      ...sideMissionPhoneJobList(save.state.sideMissions, sideActiveId, currentDay()),
      ...streetJobPhoneJobList(save.state.streetJobs, streetJobsActiveId),
    ];
    const sideRuntime = sideActiveId && sideDbg ? sideDbg.runtime : null;
    const activeJob = jobInfo
      ? {
          id: jobInfo.id,
          title: JOB_DEFS[jobInfo.id].title,
          objective: jobInfo.targetLabel || null,
          progressText: jobInfo.message,
          progressFrac: jobInfo.progressFrac,
          timeLeftSec: jobInfo.timeLeftSec > 0 ? jobInfo.timeLeftSec : null,
          alarm: jobInfo.alarmTriggered,
        }
      : job2Info
        ? {
            id: `j2-${job2Info.id}`,
            title: JOBS2_DEFS[job2Info.id].title,
            objective: job2Info.targetLabel || null,
            progressText: `${job2Info.message} · ${job2Info.rankLabel}`,
            progressFrac: job2Info.progressFrac,
            timeLeftSec: job2Info.timeLeftSec > 0 ? job2Info.timeLeftSec : null,
            alarm: false,
          }
        : shiftInfo
          ? {
              id: `sh-${shiftInfo.id}`,
              title: `Schicht: ${SHIFT_DEFS[shiftInfo.id].title}`,
              objective: shiftInfo.targetLabel || null,
              progressText: `${shiftInfo.message} · ${shiftInfo.rankLabel}`,
              progressFrac: shiftInfo.progressFrac,
              timeLeftSec: shiftInfo.timeLeftSec > 0 ? shiftInfo.timeLeftSec : null,
              alarm: false,
            }
          : industryInfo
            ? {
                id: `ind-${industryInfo.id}`,
                title: industryInfo.title,
                objective: industryInfo.targetLabel || null,
                progressText: industryInfo.message,
                progressFrac: industryInfo.progressFrac,
                timeLeftSec: industryInfo.timeLeftSec !== null && industryInfo.timeLeftSec > 0 ? industryInfo.timeLeftSec : null,
                alarm: industryInfo.id === 'container-raub' && industryInfo.message.startsWith('Alarm'),
              }
            : sideActiveId && sideDbg
            ? {
              id: `${SIDE_MISSION_PHONE_PREFIX}${sideActiveId}`,
              title: SIDE_MISSION_DEFS[sideActiveId].title,
              objective: sideRuntime?.label ?? null,
              progressText: sideRuntime?.hint ?? '',
              progressFrac: sideRuntime
                ? (sideRuntime.stepIndex + Math.min(1, sideRuntime.holdTargetSec > 0 ? sideRuntime.holdSec / sideRuntime.holdTargetSec : 0)) /
                  Math.max(1, sideRuntime.stepTotal)
                : 0,
              timeLeftSec: sideDbg.timeLeftSec > 0 ? sideDbg.timeLeftSec : null,
              alarm: false,
            }
          : streetPhoneJob;
    const chapters = STORY_CHAPTERS.map((entry, index) => {
      const completed = isChapterCompleted(storyState, index);
      const unlocked = isChapterUnlocked(storyState, index);
      const isCurrent = !storyState.finished && storyState.replayChapterIndex === null && storyState.chapterIndex === index;
      const status: 'locked' | 'current' | 'completed' = completed
        ? 'completed'
        : unlocked
          ? isCurrent || index === storyState.chapterIndex
            ? 'current'
            : 'completed'
          : 'locked';
      return {
        number: entry.number,
        title: entry.title,
        status,
        replayable: unlocked && (completed || index < storyState.chapterIndex),
      };
    });
    return {
      activeTitle,
      activeObjective,
      progressText,
      progressFrac,
      timeLeftSec,
      storyActive,
      storyChapterLabel: chapter
        ? storyState.replayChapterIndex !== null
          ? `Kapitel ${chapter.number} (Wiederholung)`
          : `Kapitel ${chapter.number}`
        : storyState.finished
          ? 'Ende'
          : 'Freies Spiel',
      storyTitle: chapter?.title ?? 'Neon Bay',
      storyBeatLabel,
      storyProgressText: `${storyState.completedBeats.length} Schritte erledigt`,
      canTeleport: storyActive,
      chapters,
      storyMissionActive,
      landMissionActive,
      landStory: landStoryPhoneModel(save.state.landStory),
      minigames: minigamesPhoneList(save.state.minigames),
      leisure: leisurePhoneModel(save.state.leisure),
      jobs: phoneJobs,
      activeJob,
    };
  };

  const callGarageCar = (requestedSpecId: string | null): PhoneCarCallResult => {
    if (interiors?.isInside) {
      return { ok: false, message: 'Im Gebäude kann kein Auto gerufen werden – geh erst raus.' };
    }
    const pose = currentPose();
    const plan = planCarCall(save.state.garage.owned, requestedSpecId, pose.x, pose.z, world.graph.nodes);
    if (!plan.ok) return { ok: false, message: plan.message };
    const active = vehicles.manager.active;
    if (active && !active.physics.destroyed && active.physics.spec.id === plan.specId) {
      return { ok: false, message: `Du sitzt schon in deinem ${plan.specName}.` };
    }
    const token = ++carCallToken;
    window.setTimeout(() => {
      if (token !== carCallToken) return;
      const owned = save.state.garage.owned;
      if (!owned.includes(plan.specId)) return;
      const tuning = sanitizeTuning(save.state.garage.tuning[plan.specId]);
      let entry = vehicles.manager.vehicles.find(
        (candidate) =>
          candidate !== vehicles.manager.active &&
          !candidate.physics.destroyed &&
          candidate.physics.spec.id === plan.specId,
      );
      if (entry) {
        entry.physics.reset(plan.x, plan.z, plan.heading);
        entry.physics.health = entry.physics.spec.maxHealth;
        vehicles.manager.setTuning(entry, tuning);
        entry.rig.applyTuning(tuning);
      } else {
        entry = vehicles.manager.spawnVehicle(plan.specId, plan.x, plan.z, plan.heading, tuning);
        entry.rig.applyTuning(tuning);
      }
      entry.rig.root.position.set(plan.x, 0, plan.z);
      entry.rig.root.rotation.y = plan.heading;
      entry.rig.root.visible = true;
      bus.emit('onNotification', {
        text: `Dein ${plan.specName} steht an der Straße. Steig mit F ein.`,
        tone: 'success',
        durationMs: 3200,
      });
      ui?.phoneUi?.refresh();
    }, PHONE_CAR_CALL_DELAY_MS);
    return {
      ok: true,
      message: `${plan.specName} wird gerufen – gleich an der nächsten Straße.`,
      specName: plan.specName,
      delayMs: PHONE_CAR_CALL_DELAY_MS,
    };
  };

  // Pausenmenü v3.2: Karte, Taxi-Reiseziele und Missionsliste.
  const buildPauseMapModel = (): PauseMapModel => {
    const pose = currentPose();
    const waypoint = save.state.phone.waypoint;
    const mdbg = missions?.getDebugState();
    const completed = save.state.missions.completed;
    const markers: PauseMapMarker[] = [];
    for (const id of MISSION_ORDER) {
      const start = mdbg?.starts[id];
      if (!start) continue;
      markers.push({
        x: start.x,
        z: start.z,
        color: completed.includes(id) ? '#7dffb2' : '#ffd23f',
        label: MISSION_DEFS[id].title,
      });
    }
    for (const id of JOB_ORDER) {
      const def = JOB_DEFS[id];
      markers.push({ x: def.start.x, z: def.start.z, color: def.accent, label: def.title });
    }
    // Nebenstory „Landluft“: Missionsorte rund um Kiefernbrunn auf der Pause-Karte.
    const landDbg = landStory?.getDebugState() ?? null;
    for (const id of LAND_MISSION_ORDER) {
      const def = LAND_MISSION_DEFS[id];
      const done = landDbg?.completed.includes(id) === true;
      markers.push({ x: def.start.x, z: def.start.z, color: done ? '#7dffb2' : '#9be26a', label: `Landluft: ${def.title}` });
    }
    for (const id of JOBS2_ORDER) {
      const def = JOBS2_DEFS[id];
      markers.push({ x: def.start.x, z: def.start.z, color: def.accent, label: def.title });
    }
    // Schicht-Jobs (ab v6.2): 5 feste Standorte auf der Karte.
    for (const id of SHIFT_ORDER) {
      const def = SHIFT_DEFS[id];
      markers.push({ x: def.start.x, z: def.start.z, color: def.accent, label: `Schicht: ${def.title}` });
    }
    // Nebenmissionen (Stadt, Land und See): eigene Marker auf der Pause-Karte.
    for (const marker of sideMissionMapMarkers(sideMissions?.getActiveId() ?? null)) {
      markers.push({ x: marker.x, z: marker.z, color: marker.color, label: marker.title });
    }
    // Straßenaufträge (ab v9.9): Kontakte auf der Pause-Karte.
    for (const marker of streetJobMapMarkers(streetJobs?.getActiveId() ?? null)) {
      markers.push({ x: marker.x, z: marker.z, color: marker.color, label: marker.title });
    }
    // Industriegebiet Ost (v8.8): alle Orte mit eigenem Filterpunkt „Industrie“.
    for (const marker of INDUSTRY_MAP_MARKERS) {
      markers.push({ x: marker.x, z: marker.z, color: marker.color, label: marker.label, category: marker.category, icon: marker.icon, sublabel: marker.sublabel });
    }
    // Umland (ab v9.8): alle neuen Orte mit eigenem Filterpunkt „Umland“.
    for (const marker of countrysideMapMarkers()) {
      markers.push({ x: marker.x, z: marker.z, color: marker.color, label: marker.label, category: marker.category, icon: marker.icon, sublabel: marker.sublabel });
    }
    // Wasser-Spielteil (ab v9.11): Bootsverleih, Stege, Tauchstelle (Freizeit/Umland).
    for (const marker of WATERPLAY_MAP_MARKERS) {
      markers.push({ x: marker.x, z: marker.z, color: marker.color, label: marker.label, category: marker.category, icon: marker.icon, sublabel: marker.sublabel });
    }

    const taxi: PauseTaxiDestination[] = [];
    const addTaxi = (id: string, label: string, x: number, z: number): void => {
      taxi.push({ id, label, x, z, price: taxiPriceForDistance(Math.hypot(x - pose.x, z - pose.z)) });
    };
    addTaxi('poi-industrie-fabrik', 'Industriegebiet Ost – Fabrikhalle', 361.5, 384);
    addTaxi('poi-industrie-containerhof', 'Industriegebiet Ost – Containerhof', 416, 425);
    const foot = (def: { doorX: number; doorZ: number; doorYaw: number }): { x: number; z: number } => ({
      x: def.doorX + Math.sin(def.doorYaw) * 2.4,
      z: def.doorZ + Math.cos(def.doorYaw) * 2.4,
    });
    for (const def of SAFEHOUSES) {
      if (!save.ownsSafehouse(def.id)) continue;
      const p = foot(def);
      addTaxi(`safe-${def.id}`, def.name, p.x, p.z);
    }
    for (const def of GARAGES) {
      if (!save.ownsGarage(def.id)) continue;
      const g = garageGate(def);
      addTaxi(`garage-${def.id}`, def.name, g.x, g.z);
    }
    addTaxi('poi-airport', 'Flughafen Neon Bay Regional', AIRPORT_TAXI_POINT.x, AIRPORT_TAXI_POINT.z);
    const ammu = INTERIOR_BY_ID.ammuNeon;
    if (ammu) {
      const p = doorExitPosition(ammu);
      addTaxi('poi-ammuNeon', 'Ammu-Neon', p.x, p.z);
    }
    const autohaus = INTERIOR_BY_ID.autohaus;
    if (autohaus) {
      const p = doorExitPosition(autohaus);
      addTaxi('poi-autohaus', 'Autohaus Neon Bay', p.x, p.z);
    }
    // v3.9: Werkstatt als Taxi-Ziel und Pause-Karten-Marker.
    const workshopDef = INTERIOR_BY_ID.workshop;
    if (workshopDef) {
      const p = doorExitPosition(workshopDef);
      addTaxi('poi-werkstatt', 'Schrauberei Kalle (Werkstatt)', p.x, p.z);
      markers.push({ x: workshopDef.doorX, z: workshopDef.doorZ, color: '#ff8a3d', label: 'Werkstatt' });
    }
    // v4.4: Freizeit-Mini-Spiele als Taxi-Ziele und Pause-Karten-Marker.
    for (const id of MINIGAME_ORDER) {
      const def = MINIGAME_DEFS[id];
      const interiorDef = INTERIOR_BY_ID[def.interior];
      if (!interiorDef) continue;
      const p = doorExitPosition(interiorDef);
      addTaxi(`minigame-${id}`, `Freizeit: ${def.title}`, p.x, p.z);
      markers.push({ x: interiorDef.doorX, z: interiorDef.doorZ, color: def.color, label: def.title });
    }
    for (const id of MISSION_ORDER) {
      const start = mdbg?.starts[id];
      if (!start) continue;
      addTaxi(`mission-${id}`, `Mission: ${MISSION_DEFS[id].title}`, start.x, start.z);
    }
    // Weihnachts-Update (v3.6): Markt & Weihnachtsdorf als Taxi-Ziele.
    addTaxi('poi-weihnachtsmarkt', CHRISTMAS_MARKET.name, CHRISTMAS_MARKET.taxiX, CHRISTMAS_MARKET.taxiZ);
    addTaxi('poi-weihnachtsdorf', CHRISTMAS_VILLAGE.name, CHRISTMAS_VILLAGE.taxiX, CHRISTMAS_VILLAGE.taxiZ);
    // Taxi-Schnellreise zur Landluft-Nebenstory (Bauernhof Kiefernbrunn).
    const nextLand = landDbg?.nextId ?? null;
    if (nextLand) {
      addTaxi(`land-story-${nextLand}`, `Landluft: ${LAND_MISSION_DEFS[nextLand].title} (Bauernhof)`, LAND_STORY_START.x, LAND_STORY_START.z);
    }
    taxi.sort((a, b) => a.price - b.price);
    // Weihnachts-Update (v3.6): Markt, Dorf, offene Fundstücke und Lieferziel auf der Pause-Karte.
    if (save.state.settings.christmasMode !== false) {
      markers.push({ x: CHRISTMAS_MARKET.x, z: CHRISTMAS_MARKET.z, color: '#ff5a4a', label: CHRISTMAS_MARKET.name });
      markers.push({ x: CHRISTMAS_VILLAGE.x, z: CHRISTMAS_VILLAGE.z, color: '#ff8a5a', label: CHRISTMAS_VILLAGE.name });
      for (const item of CHRISTMAS_ITEMS) {
        if (save.state.christmas.collected.includes(item.id)) continue;
        markers.push({ x: item.x, z: item.z, color: item.kind === 'gift' ? '#ffd23f' : '#7fe7ff', label: item.label });
      }
      const cstate = christmas?.getDebugState();
      if (cstate?.mission?.active && cstate.mission.stop) {
        markers.push({ x: cstate.mission.stop.x, z: cstate.mission.stop.z, color: '#5cffa8', label: `Weihnachtslieferung: ${cstate.mission.stop.label}` });
      }
    }

    const target = resolveNaviTarget();
    return {
      playerX: pose.x,
      playerZ: pose.z,
      heading: pose.heading,
      inVehicle: pose.inVehicle,
      targetX: waypoint ? waypoint.x : target?.x ?? null,
      targetZ: waypoint ? waypoint.z : target?.z ?? null,
      waypoint: waypoint ? { x: waypoint.x, z: waypoint.z, label: waypoint.label } : null,
      safehouses: SAFEHOUSES.filter((def) => save.ownsSafehouse(def.id)).map((def) => ({
        x: def.doorX,
        z: def.doorZ,
        color: def.accent,
        label: def.shortName,
        last: def.id === save.lastSafehouse,
      })),
      garages: GARAGES.filter((def) => save.ownsGarage(def.id)).map((def) => ({
        x: def.doorX,
        z: def.doorZ,
        color: def.accent,
        label: def.shortName,
      })),
      markers,
      multiplayerMarkers: multiplayer?.getMapMarkers() ?? [],
      leisureMarkers: LEISURE_PLACES.map((place) => ({
        x: place.markerX,
        z: place.markerZ,
        color: place.color,
        label: place.title,
      })),
      tournamentMarkers: TOURNAMENT_ORDER.map((id) => {
        const venue = TOURNAMENT_VENUES[id];
        return { x: venue.x, z: venue.z, color: venue.color, label: `Turnier: ${venue.title}` };
      }),
      packages: KIEZPAKETE.filter((p) => !save.state.pickups.collected.includes(p.id)).map((p) => ({ x: p.x, z: p.z })),
      taxi,
      shifts: shiftMapOverview(save.state.shifts, shifts?.activeId ?? null).map((item) => ({
        id: item.id,
        title: item.title,
        contactName: item.contactName,
        contactRole: item.contactRole,
        locationLabel: item.locationLabel,
        rankLabel: item.rankLabel,
        active: item.active,
        shiftCount: item.shiftCount,
        color: item.color,
      })),
    };
  };

  const buildPauseMissions = (): PauseMissionItem[] => {
    const items: PauseMissionItem[] = [];
    const phoneModel = buildPhoneMissionModel();
    items.push({
      title: `${phoneModel.storyChapterLabel}: ${phoneModel.storyTitle}`,
      state: phoneModel.storyActive ? 'Story aktiv' : 'Freies Spiel',
      detail: phoneModel.activeObjective ?? phoneModel.storyBeatLabel,
      active: phoneModel.storyActive,
    });
    const completed = save.state.missions.completed;
    for (const id of MISSION_ORDER) {
      const def = MISSION_DEFS[id];
      const done = completed.includes(id);
      const active = phoneModel.activeTitle === def.title;
      items.push({
        title: def.title,
        state: done ? 'Erledigt' : active ? 'Aktiv' : 'Offen',
        detail: def.tagline,
        done,
        active,
      });
    }
    for (const job of phoneModel.jobs ?? []) {
      items.push({
        title: job.title,
        state: job.status === 'active' ? 'Aktiv' : job.status === 'completed' ? `Erledigt (${job.completedCount}×)` : 'Offen',
        detail: `${job.tagline} · ${job.rewardLabel}`,
        done: job.status === 'completed',
        active: job.status === 'active',
      });
    }
    // Weihnachts-Update (v3.6): Aufgaben aus dem Weihnachtsstand (additiv).
    if (save.state.settings.christmasMode !== false) {
      const c = save.state.christmas;
      items.push({
        title: 'Weihnachtsaufgaben: Geschenke & Glöckchen',
        state: `${c.collected.length}/${CHRISTMAS_ITEMS.length} gefunden`,
        detail: 'Geschenke & Rentier-Glöckchen in Stadt und Kiefernbrunn sammeln',
        done: c.collected.length >= CHRISTMAS_ITEMS.length,
        active: false,
      });
      items.push({
        title: CHRISTMAS_MISSION.title,
        state: c.missionCompleted ? `Erledigt (${c.missionRuns}×)` : 'Offen',
        detail: `Beim Weihnachtsmann am Altstadt-Markt · ${CHRISTMAS_MISSION.rewardCash} $`,
        done: c.missionCompleted,
        active: christmas?.isMissionRunning === true,
      });
    }
    // Freizeit-Mini-Spiele (ab v4.4) mit Rekord in der Pausen-Missionsliste.
    for (const game of phoneModel.minigames ?? []) {
      items.push({
        title: `Freizeit: ${game.title}`,
        state: `${game.recordLabel}: ${game.recordText}`,
        detail: `${game.venue} · ${game.tagline} · ${game.plays}× gespielt`,
        done: game.plays > 0,
        active: false,
      });
    }
    // Nebenstory „Landluft“ (ab v4.0): alle 8 Missionen in der Pausen-Missionsliste.
    for (const mission of phoneModel.landStory?.missions ?? []) {
      const active = landStory?.getDebugState().activeId === mission.id;
      items.push({
        title: `Landluft: ${mission.title}`,
        state: mission.status === 'completed' ? 'Erledigt' : active ? 'Aktiv' : mission.status === 'open' ? 'Offen' : 'Gesperrt',
        detail: `${mission.tagline} · Belohnung $${mission.rewardCash}`,
        done: mission.status === 'completed',
        active,
      });
    }
    return items;
  };

  const taxiFastTravel = (destination: PauseTaxiDestination): void => {
    const controller = player.controller;
    if (races?.isActive()) {
      bus.emit('onNotification', {
        text: 'Während eines Rennens ist kein Taxi-Transfer möglich.',
        tone: 'warning',
        durationMs: 2400,
      });
      return;
    }
    if (controller.dead) {
      bus.emit('onNotification', { text: 'Taxi nicht möglich – Spieler ist ausgeschieden.', tone: 'warning', durationMs: 2200 });
      return;
    }
    if (controller.cash < destination.price) {
      bus.emit('onNotification', {
        text: `Zu wenig Geld fürs Taxi (${destination.price} $ nötig)`,
        tone: 'warning',
        durationMs: 2400,
      });
      return;
    }
    controller.addCash(-destination.price);
    save.updatePlayer({ cash: controller.cash });
    bus.emit('onCashTransaction', {
      label: `Taxi: ${destination.label}`,
      amount: -destination.price,
      kind: 'purchase',
    });
    if (interiors?.isInside) interiors.forceLeave();
    story?.cancelCamera();
    if (vehicles.manager.active) leaveVehicle();
    const spot = findTeleportSpot(destination.x, destination.z, 0.8);
    player.controller.teleport(spot.x, spot.y, spot.z, 0);
    player.camera.setYaw(0);
    player.setOnFoot(true);
    save.updateVehicle(null);
    save.updatePlayer({ x: spot.x, y: spot.y, z: spot.z, heading: 0 });
    save.save('manual');
    cameraBlendPending = true;
    ui?.playTeleportFade();
    bus.emit('onNotification', {
      text: `Taxi-Fahrt: ${destination.label} (−${destination.price} $)`,
      tone: 'success',
      durationMs: 2600,
    });
  };

  // Banden-App im Handy (v4.5): Respekt, Reviere, Einnahmen und Aufträge aus Save + Laufzeit.
  const buildPhoneGangModel = (): PhoneGangModel => {
    const gs = save.state.gangs;
    const dbg = gangs?.getDebugState() ?? null;
    const now = Math.floor(elapsedSeconds);
    const list = GANG_IDS.map((id) => {
      const gang = GANGS[id];
      const home = territoryOfGang(id);
      const stance: GangStance = stanceForRespect(gs.respect[id]);
      const territories = TERRITORY_IDS.filter((tid) => TERRITORIES[tid].gangId === id).map((tid) => ({
        id: tid,
        name: TERRITORIES[tid].name,
        owner: gs.territories[tid].owner as 'gang' | 'player',
      }));
      let incomeInSec: number | null = null;
      if (gs.territories[home.id].owner === 'player') {
        incomeInSec = Math.max(0, INCOME_INTERVAL_SEC - Math.max(0, now - gs.lastIncomeAt));
      }
      return {
        id,
        name: gang.name,
        shortName: gang.shortName,
        districtName: gang.districtName,
        color: gang.color,
        stance,
        respect: gs.respect[id],
        outfitLabel: gang.outfitLabel,
        weaponLabel: gang.weaponLabel,
        carLabel: `${gang.car.name} (${gang.car.typeLabel})`,
        motto: gang.motto,
        territories,
        incomeInSec,
      };
    });
    const activeDbg = dbg?.activeContract ?? null;
    let activeContract: PhoneGangModel['activeContract'] = null;
    if (activeDbg) {
      const offer = contractOfferById(activeDbg.id);
      let progressText = '';
      if (offer?.kind === 'race') {
        const total = offer.checkpoints?.length ?? 0;
        progressText = `Checkpoint ${Math.min(total, activeDbg.stage + 1)}/${total}`;
      } else if (offer?.kind === 'collect') {
        progressText = `Schuldner ${Math.min(activeDbg.progress, CONTRACT_COLLECT_TARGETS)}/${CONTRACT_COLLECT_TARGETS}`;
      } else if (offer?.kind === 'delivery') {
        progressText = activeDbg.stage === 0 ? 'Abholung offen' : 'Abgabe mit Auto';
      }
      activeContract = {
        id: activeDbg.id,
        title: activeDbg.title,
        gangName: offer ? GANGS[offer.gangId].name : '',
        objective: activeDbg.target?.label ?? '',
        progressText,
        timeLeftSec: activeDbg.timeLeftSec,
        reward: offer?.reward ?? 0,
      };
    }
    return {
      gangs: list,
      activeContract,
      offers: CONTRACT_OFFERS.map((offer) => ({
        id: offer.id,
        gangId: offer.gangId,
        title: offer.title,
        kindLabel: offer.kindLabel,
        tagline: offer.tagline,
        reward: offer.reward,
        timeLimitSec: offer.timeLimitSec,
      })),
      incomeTotal: gs.incomeTotal,
      captures: gs.captures,
      contractsDone: gs.contractsDone,
      defenseWins: gs.defenseWins,
      retaliationEnabled: save.state.settings.gangRetaliation !== false,
    };
  };

  // Spiel-UI: HUD, Minimap, Menüs, Touch-Steuerung und Speichern (Startbildschirm zuerst).
  ui = new GameUi({
    root: byId<HTMLDivElement>('wg-ui-root'),
    canvas,
    bus,
    input,
    audio,
    loop,
    save,
    initialPreset: renderer.preset.name,
    presetAutoNote:
      storedPreset === null
        ? `Automatische Grafik-Empfehlung für dein Gerät: ${GRAPHICS_PRESETS[initialPreset].label} – du kannst die Stufe jederzeit umstellen.`
        : null,
    applyPreset: (name) => {
      renderer.applyPreset(name);
      world.setPreset(name);
      police.setPreset(name);
      traffic.setPreset(name);
      pedWeather.setEnabled(name !== 'low');
      christmas?.setPreset(name);
      festivalYear?.setPreset(name);
      streetlife?.setPreset(name);
      animals?.setPreset(name);
      storePreset(name);
      syncPresetUi();
    },
    onChristmasMode: (enabled) => {
      applyChristmasMode(enabled);
    },
    onFestivalMode: (mode) => {
      save.updateSettings({ festivalMode: mode });
      christmas?.setFestivalMode(mode);
    },
    onMotionBlur: (enabled) => {
      renderer.setMotionBlurEnabled(enabled);
    },
    onWeather: (kind) => {
      applyManualWeather(kind);
    },
    onWeatherAuto: (enabled) => {
      renderer.weather.setAuto(enabled);
      persistWeather();
      ui?.refreshWeatherMenu();
    },
    onWeatherEffects: (enabled) => {
      if (enabled) {
        renderer.weather.setAuto(true);
      } else {
        renderer.weather.setAuto(false);
        renderer.weather.setWeather('clear', { immediate: true });
      }
      applyWeatherState(renderer.stepWeather(0));
      persistWeather();
      ui?.refreshWeatherMenu();
    },
    getWeather: () => ({
      kind: renderer.weather.state.kind,
      auto: renderer.weather.state.auto,
      season: renderer.weather.state.season,
    }),
    touchDevice: touchCapable,
    onSetWaypoint: (x, z, label) => {
      save.updatePhone({ waypoint: { x, z, label } });
      save.save('phone');
      bus.emit('onNotification', { text: `Wegpunkt gesetzt: ${label} (${x}, ${z})`, tone: 'info', durationMs: 2200 });
    },
    onClearWaypoint: () => {
      save.updatePhone({ waypoint: null });
      save.save('phone');
      bus.emit('onNotification', { text: 'Wegpunkt gelöscht.', tone: 'info', durationMs: 1600 });
    },
    getPauseMapModel: () => buildPauseMapModel(),
    onTaxiTravel: (destination) => taxiFastTravel(destination),
    getPauseMissions: () => buildPauseMissions(),
    onCallCar: (specId) => callGarageCar(specId),
    onStartJob: (jobId) => {
      if (races?.isActive()) return;
      if (jobId.startsWith(STREET_JOB_PHONE_PREFIX)) {
        bus.emit('onNotification', {
          text: 'Straßenauftrag: Sprich die Person auf der Straße an, um sie anzunehmen.',
          tone: 'info',
          durationMs: 2600,
        });
        return;
      }
      if (jobId.startsWith(SIDE_MISSION_PHONE_PREFIX)) {
        const id = jobId.slice(SIDE_MISSION_PHONE_PREFIX.length);
        if (isSideMissionId(id)) sideMissions?.startMission(id);
        return;
      }
      if (jobId.startsWith('j2-')) {
        const id = jobId.slice(3);
        if (isJobs2JobId(id)) jobs2?.startJob(id as Jobs2JobId);
        return;
      }
      if (jobId.startsWith('sh-')) {
        const id = jobId.slice(3);
        if (isShiftJobId(id)) shifts?.startShift(id as ShiftJobId);
        return;
      }
      if (jobId.startsWith('ind-')) {
        const id = jobId.slice(4);
        if (id === 'fabrik-schicht' || id === 'container-raub' || id === 'kisten-gabelstapler') industry?.startJob(id as IndustryJobId);
        return;
      }
      if (!isJobId(jobId)) return;
      jobs?.startJob(jobId as JobId);
    },
    onCancelJob: () => {
      if (!shifts?.endShift() && !jobs?.cancelJob() && !jobs2?.cancelJob() && !industry?.cancelJob()) {
        if (streetJobs?.isActive()) streetJobs.cancelJob();
        else sideMissions?.cancelMission();
      }
    },
    onEmergencyCall: (service) => emergency?.call(service) ?? { ok: false, reason: 'unavailable' },
    getPhonePoliceModel: () => dailyPolice?.getPhoneModel() ?? null,
    onPhonePoliceAction: (action) => dailyPolice?.handlePhoneAction(action) ?? { ok: false, message: 'Nicht verfügbar.' },
    onHomeAction: (action) => handleHomeAction(action),
    onBankAction: (action) => handleBankAction(action),
    onPhoneTransfer: (recipientId, recipientName, amount) => {
      const safeAmount = Math.round(Number.isFinite(amount) ? amount : 0);
      if (safeAmount < 1 || safeAmount > save.state.player.cash) {
        return { ok: false, message: 'Nicht genug Bargeld auf dem Konto.' };
      }
      if (!recipientId) return { ok: false, message: 'Bitte eine Figur wählen.' };
      player.controller.addCash(-safeAmount);
      save.updatePlayer({ cash: player.controller.cash });
      save.save('phone');
      bus.emit('onNotification', {
        text: `${safeAmount} $ an ${recipientName} überwiesen.`,
        tone: 'info',
        durationMs: 2200,
      });
      return { ok: true, message: 'Überweisung gesendet.' };
    },
    getPhoneRadioState: () => gameAudio?.getRadioStateForPhone() ?? save.state.phone.radio,
    onPhoneRadioStation: (index) => {
      if (gameAudio) return gameAudio.setRadioStationForPhone(index);
      const next = { stationIndex: index, muted: save.state.phone.radio.muted };
      return next;
    },
    onPhoneRadioMuted: (muted) => {
      if (gameAudio) return gameAudio.setRadioMutedForPhone(muted);
      return { stationIndex: save.state.phone.radio.stationIndex, muted };
    },
    onWardrobeChange: () => {
      applyWardrobe();
    },
    renderCollectionPhone: () => renderCollectionPhone(save.state),
    renderAdventPhone: () => christmas?.renderAdventPhone() ?? null,
    renderFestivalsPhone: () => festivalYear?.renderPhone() ?? null,
    renderTournamentsPhone: () => tournaments?.renderPhone() ?? null,
    isCollectionMapOn: () => save.state.collections?.mapView === true,
    onToggleCollectionMap: () => {
      collections?.toggleMapView();
    },
    getCollectionMapAreas: () => getCollectionMapAreas(save.state.collections),
    capturePhonePhoto: () => {
      try {
        const width = Math.max(1, canvas.width);
        const height = Math.max(1, canvas.height);
        if (width < 2 || height < 2) return null;
        const out = document.createElement('canvas');
        const scale = Math.min(1, 360 / width);
        out.width = Math.max(1, Math.round(width * scale));
        out.height = Math.max(1, Math.round(height * scale));
        const ctx = out.getContext('2d');
        if (!ctx) return null;
        // Foto-Fix (v7.3): direkt vor drawImage neu rendern, sonst ist das Bild schwarz.
        renderSceneForCapture();
        ctx.drawImage(canvas, 0, 0, out.width, out.height);
        const dataUrl = out.toDataURL('image/jpeg', 0.55);
        // Sammlungen (v6.1): Foto-Motiv in der Nähe erkennen und ins Album eintragen.
        const pose = currentPose();
        const handled = collections?.handlePhonePhoto(dataUrl, {
          x: pose.x,
          z: pose.z,
          hours,
          inside: interiors?.isInside === true,
        });
        // Foto-Motiv an den Aussichtspunkten im Berggebiet und am Umland-Aussichtsturm erkennen und kurz melden.
        const p = player.controller.position;
        const motif = countrysidePhotoMotifAt(p.x, p.z) ?? photoMotifAt(p.x, p.z);
        if (motif && handled?.status !== 'new' && handled?.status !== 'already') {
          bus.emit('onNotification', {
            text: `Foto-Motiv: ${motif}`,
            tone: 'success',
            durationMs: 2400,
          });
        }
        return dataUrl;
      } catch {
        return null;
      }
    },
    onReplayChapter: (chapterIndex) => {
      story?.replayChapter(chapterIndex);
    },
    onCancelStoryMission: () => {
      storyMissions?.cancelMission();
    },
    onStartLandMission: (missionId) => {
      landStory?.startMission(missionId);
    },
    onCancelLandMission: () => {
      landStory?.cancelMission();
    },
    getPhoneGangModel: () => buildPhoneGangModel(),
    onStartGangContract: (offerId) => gangs?.startContract(offerId) ?? false,
    onCancelGangContract: () => {
      gangs?.cancelContract();
      ui?.phoneUi?.refresh();
    },
    onGangRetaliation: () => {
      ui?.phoneUi?.refresh();
    },
    onLlmDialogue: (enabled) => {
      if (!enabled || !npcLlm) return;
      if (!npcLlm.getStatus().supported) {
        bus.emit('onNotification', {
          text: 'WebGPU fehlt in diesem Browser – KI-Gespräche nicht möglich, feste Antworten bleiben.',
          tone: 'warning',
          durationMs: 4200,
        });
        return;
      }
      bus.emit('onNotification', {
        text: 'KI-Gespräche an: kleines Sprachmodell wird geladen (ca. 0,7 GB).',
        tone: 'info',
        durationMs: 3600,
      });
      void npcLlm.prepare().then((ok) => {
        bus.emit('onNotification', {
          text: ok ? 'KI-Gespräche bereit.' : 'KI-Modell konnte nicht geladen werden – feste Antworten bleiben.',
          tone: ok ? 'success' : 'warning',
          durationMs: 3200,
        });
      });
    },
    getPhoneMapModel: () => buildPhoneMapModel(),
    getPhoneMissionModel: () => buildPhoneMissionModel(),
    isPanelOpen: () =>
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      interiors?.isPanelOpen === true ||
      interiors?.isDialogueOpen === true ||
      npcs?.isDialogueOpen === true ||
      streetTalk?.isOpen === true ||
      minigames?.isOpen === true ||
      business?.isPanelOpen === true ||
      military?.isPanelOpen === true ||
      fence?.isPanelOpen === true ||
      leisure?.isPanelOpen === true,
    onStartNew: () => {
      statsPrevX = null;
      statsPrevZ = null;
      resetTutorialTracking();
      resetToNewGameState();
    },
    onContinue: (state) => {
      statsPrevX = null;
      statsPrevZ = null;
      resetTutorialTracking();
      restoreFromSave(state);
    },
    onRestart: () => {
      statsPrevX = null;
      statsPrevZ = null;
      resetTutorialTracking();
      resetToNewGameState();
    },
    onAimAssist: (enabled) => {
      player.setAimAssistEnabled(enabled);
    },
    onFieldOfView: (fov) => {
      player.setFieldOfView(fov);
      vehicles.manager.setFieldOfView(fov);
    },
    onBrightness: (brightness) => {
      renderer.setBrightness(brightness);
    },
    onAntialias: (enabled) => {
      renderer.setAntialiasEnabled(enabled);
    },
    onFpsLimit: (limit) => {
      loop.maxFps = fpsLimitValue(limit);
    },
    onMouseSensitivity: (sensitivity) => {
      player.setPointerSensitivity(sensitivity);
      vehicles.manager.setPointerSensitivity(sensitivity);
    },
    onSteeringSensitivity: (value) => {
      vehicles.manager.setSteeringSensitivity(value);
    },
    onLookSensitivity: (value) => {
      player.setLookSensitivity(value);
      vehicles.manager.setLookSensitivity(value);
    },
    onCarCameraDistance: (value) => {
      vehicles.manager.setCarCameraDistance(value);
    },
    onCarCameraMode: (value) => {
      vehicles.manager.setCameraMode(value);
    },
    onCarCameraRecenter: (value) => {
      vehicles.manager.setCarCameraRecenter(value);
    },
    onInvertY: (enabled) => {
      player.setInvertY(enabled);
    },
    onCameraShake: (enabled) => {
      vehicles.manager.setCameraShake(enabled);
    },
    onCarView: (value) => {
      vehicles.manager.setInteriorView(value === 'interior');
    },
    onJoystickMode: (mode) => {
      vehicles.manager.setJoystickMode(mode);
    },
    onStoryContinue: () => {
      story?.continueStory();
    },
    onEndingsGallery: () => {
      story?.openGallery();
    },
    onTeleportToTarget: () => {
      teleportToStoryTarget();
    },
    onCrouchMode: (mode) => {
      player.setCrouchMode(mode);
    },
    onPhotoMode: () => {
      if (!photoMode || !ui) return;
      if (photoMode.active) {
        photoMode.exit();
      } else if (ui.isPlaying && !ui.isPaused && !ui.menus.isOpen()) {
        photoMode.enter();
      }
    },
    onTutorialFinished: ({ skipped }) => {
      const tutorial = save.state.tutorial;
      if (!tutorial.bonusGranted) {
        player.controller.addCash(TUTORIAL_START_BONUS);
        save.updatePlayer({ cash: player.controller.cash });
        if (!save.state.garage.owned.includes(START_OWNED_VEHICLE)) {
          save.addOwnedVehicle(START_OWNED_VEHICLE);
        }
        save.updateTutorial({ bonusGranted: true });
        bus.emit('onCashTransaction', { label: 'Startpaket Tutorial', amount: TUTORIAL_START_BONUS, kind: 'reward' });
      }
      bus.emit('onNotification', {
        text: FIRST_STEPS_HINT,
        tone: 'success',
        durationMs: 9000,
      });
      bus.emit('onNotification', {
        text: skipped
          ? `Tutorial übersprungen – Startauto Kestrel 240 steht am Start bereit.`
          : FIRST_STEPS_REWARD_HINT,
        tone: 'info',
        durationMs: 6500,
      });
      save.save('manual');
    },
    onTutorialRestarted: () => {
      resetTutorialTracking();
    },
    onStartGoal: (goalId) => {
      if (goalId === 'explore') {
        ui?.hud.toggleBigMap();
        return;
      }
      if (goalId === 'story') {
        if (!story?.isStoryActive()) story?.continueStory();
        const target = story?.getNavigationTarget() ?? resolveNaviTarget();
        if (target) {
          save.updatePhone({ waypoint: { x: target.x, z: target.z, label: target.label } });
          save.save('phone');
          bus.emit('onNotification', {
            text: `Wegpunkt gesetzt: ${target.label} – folge der Route.`,
            tone: 'info',
            durationMs: 3200,
          });
        }
        return;
      }
      if (goalId === 'job') {
        const id = JOB_ORDER[0]!;
        const start = JOB_DEFS[id].start;
        save.updatePhone({ waypoint: { x: start.x, z: start.z, label: start.label } });
        save.save('phone');
        bus.emit('onNotification', {
          text: `Wegpunkt gesetzt: ${start.label} – dort startet der Job.`,
          tone: 'info',
          durationMs: 3200,
        });
      }
    },
  });
  ui.setMinimapData(world.minimap);
  // Aussichtspunkte im Berggebiet: Fernglas mit E/AKTION, Blick über die Stadt, Foto-Motiv.
  viewpointSystem = new ViewpointSystem({
    input,
    camera: renderer.camera,
    parentElement: appElement,
    getPlayerPosition: () => {
      if (vehicles.manager.active) return null;
      if (interiors?.isInside || train?.isRiding) return null;
      const p = player.controller.position;
      return { x: p.x, z: p.z };
    },
    isBlocked: () =>
      !(ui?.isPlaying ?? false) ||
      (ui?.isPaused ?? false) ||
      (ui?.menus.isOpen() ?? false) ||
      ui?.arePhoneOpen?.() === true ||
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      flightSchool?.isPanelOpen === true ||
      business?.isPanelOpen === true ||
      fence?.isPanelOpen === true ||
      leisure?.isPanelOpen === true ||
      photoMode?.active === true,
  });
  // Umland-Erweiterung (ab v9.8): neue Orte, Leben draußen, Hofladen, Turm, Picknick, Stellplatz, Steinbruch.
  countryside = new CountrysideSystem({
    scene: renderer.scene,
    root: appElement,
    input,
    bus,
    save,
    colliders: world.colliders,
    getPlayerPosition: () => {
      if (vehicles.manager.active) return null;
      if (interiors?.isInside || train?.isRiding) return null;
      const p = player.controller.position;
      return { x: p.x, z: p.z };
    },
    getPreset: () => renderer.preset.name,
    getDay: () => currentDay(),
    getHours: () => hours,
    getCash: () => player.controller.cash,
    applyCash: (delta) => {
      player.controller.addCash(delta);
      save.updatePlayer({ cash: player.controller.cash });
    },
    heal: (amount) => {
      player.controller.heal(amount);
      save.updatePlayer({ health: player.controller.health });
    },
    addHeat: (heat, reason) => {
      police.wantedSystem.addHeat(heat, reason);
    },
    sleepInCamper: () => {
      const dayBefore = Math.floor(elapsedSeconds / 1200) + 1;
      const next = advanceTimeForSleep(dayState.timeHours, dayBefore, 8);
      elapsedSeconds = Math.max(0, next.day - 1) * 1200 + (next.hours / 24) * 1200;
      hours = next.hours;
      dayState = evaluateDay(hours);
      renderer.setDayState(dayState);
      emitTimeIfChanged();
      syncTimeUi();
      save.updateTime({ hours: next.hours, day: next.day });
      const weatherState = renderer.stepWeather(0);
      applyWeatherState(weatherState);
      persistWeather();
      return next.sleptHours;
    },
    isBlocked: () =>
      !(ui?.isPlaying ?? false) ||
      (ui?.isPaused ?? false) ||
      (ui?.menus.isOpen() ?? false) ||
      ui?.arePhoneOpen?.() === true ||
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      flightSchool?.isPanelOpen === true ||
      business?.isPanelOpen === true ||
      fence?.isPanelOpen === true ||
      leisure?.isPanelOpen === true ||
      waterSport?.isPanelOpen === true ||
      photoMode?.active === true,
  });
  // Luft- und Wasserfahrzeuge (Boote, Flugzeuge, Helikopter, Rennen, NPC-Verkehr).
  airwater = new AirWaterSystem({
    scene: renderer.scene,
    root: appElement,
    input,
    bus,
    save,
    player,
    camera: vehicles.camera,
    groundHeight: (x, z) => world.getGroundHeight(x, z),
    isInside: () => interiors?.isInside === true,
    isTouch: () => ui?.isTouchVisible === true,
    lookScale: () => lookSensitivityFactor(save.state.settings.lookSensitivity),
    lowQuality: renderer.preset.name === 'low',
    isAircraftOwned: (specId) => {
      const owned = save.state.airport.ownedPlanes as readonly string[];
      return owned.includes(specId);
    },
    isBoatAvailable: (specId) =>
      boatUsable(save.state.waterSport, specId, Math.floor(elapsedSeconds / 1200) + 1),
    isBoatControlLocked: () => waterSport?.isBusyDiving === true,
    isPaused: () =>
      !(ui?.isPlaying ?? false) ||
      (ui?.isPaused ?? false) ||
      (ui?.menus.isOpen() ?? false) ||
      flightSchool?.isPanelOpen === true ||
      photoMode?.active === true,
    onCameraBlend: () => {
      cameraBlendPending = true;
    },
  });
  // Flugschule, Ring-Herausforderungen, Hangar-Verkauf und Tower-Funk (ab v3.7).
  flightSchool = new FlightSchoolSystem({
    scene: renderer.scene,
    root: appElement,
    input,
    bus,
    save,
    player,
    airwater,
    isInside: () => interiors?.isInside === true,
    isTouch: () => ui?.isTouchVisible === true,
    isPaused: () =>
      !(ui?.isPlaying ?? false) ||
      (ui?.isPaused ?? false) ||
      (ui?.menus.isOpen() ?? false) ||
      photoMode?.active === true,
  });
  // Deckungs-/Wasserstatus an HUD und Unterwasser-Sound weitergeben.
  player.onStatus = (status) => {
    ui?.hud.setCover(status.inCover, status.coverLean, status.blindFire);
    ui?.hud.setOxygen(status.oxygen, status.maxOxygen, status.swimming || status.underwater, status.underwater);
    ui?.hud.setWaterOverlay(status.underwater, status.waterLineY);
    audio.setUnderwater(status.underwater ? 1 : 0);
  };
  // Ansicht innen/außen (Taste V / Touch-Knopf) im Save sichern und Menü nachziehen.
  bus.on('onCarViewChange', ({ view }) => {
    ui?.syncCarViewSetting(view);
  });
  bus.on('onCarCameraModeChange', ({ mode }) => {
    ui?.syncCarCameraModeSetting(mode);
  });
  bus.on('onWantedOutcome', () => {
    wantedOutcomeAt = performance.now();
  });

  // Multiplayer (WebRTC-Host-Stern): eigene Sitzung, fremde Autos interpoliert in der Szene.
  multiplayer = new MultiplayerManager({
    scene: renderer.scene,
    player,
    vehicles: vehicles.manager,
    getGroundHeight: (x, z) => world.getGroundHeight(x, z),
    bus,
    onViewChange: (view) => {
      ui?.handleMultiplayerView(view);
      career?.handleMultiplayerView(view);
      // Tagesaufgabe „Guter Freund“: gemeinsame Aktivität mit mindestens einem anderen Spieler.
      const activity = view.activity;
      if (activity && activity.phase === 'finished' && activity.participants.length >= 2) {
        const key = `${activity.kind}:${activity.startedAt}:${activity.updatedAt}`;
        if (key !== lastMpActivityKey) {
          lastMpActivityKey = key;
          if (activity.participants.some((p) => p.id === view.selfId)) {
            markDaily('playedMultiplayer');
            dailyRecord('favor', 1);
          }
        }
      }
    },
    getCameraPosition: () => renderer.camera.position,
    isHornActive: () => input.isDown('horn'),
    onReward: (amount, label) => {
      player.controller.addCash(amount);
      bus.emit('onCashTransaction', { label: `Multiplayer: ${label}`, amount, kind: 'reward' });
    },
    onSetupStart: (profile) => {
      // Einzelspieler-Position merken, damit der Save beim Verlassen unverändert bleibt.
      mpAnchor = captureMpAnchor(save.state.player);
      // Jeder startet am selben Punkt – im gewählten Auto aus der Lobby.
      leaveVehicle();
      const groundY = world.getGroundHeight(spawnPoint.x, spawnPoint.z);
      player.controller.teleport(spawnPoint.x, groundY, spawnPoint.z, spawnPoint.yaw);
      player.camera.setYaw(spawnPoint.yaw);
      player.setOnFoot(true);
      const entry = vehicles.manager.spawnVehicle(profile.model, START_CAR_POS.x, START_CAR_POS.z, START_CAR_POS.heading);
      entry.rig.setBodyColor(profile.color);
      entry.rig.root.position.set(START_CAR_POS.x, 0, START_CAR_POS.z);
      entry.rig.root.rotation.y = START_CAR_POS.heading;
      if (vehicles.manager.enterVehicle(entry)) {
        player.setOnFoot(false);
      }
      cameraBlendPending = false;
      cameraBlendT = 1;
      statsPrevX = null;
      statsPrevZ = null;
    },
    onEnded: (reason, wasPlaying) => {
      // Zurück zum gemerkten Einzelspieler-Punkt (Position/Blickrichtung), Belohnungen bleiben.
      if (wasPlaying && mpAnchor) {
        leaveVehicle();
        const anchor = restoreMpAnchor(mpAnchor);
        const groundY = world.getGroundHeight(anchor.x, anchor.z);
        player.controller.teleport(anchor.x, groundY, anchor.z, anchor.heading);
        player.camera.setYaw(anchor.heading);
        save.updatePlayer({ x: anchor.x, y: groundY, z: anchor.z, heading: anchor.heading, medkits: player.controller.medkits });
      }
      mpAnchor = null;
      ui?.handleMultiplayerEnded(reason, wasPlaying);
    },
  });
  ui.setMultiplayer(multiplayer);

  // Absturz-Erholung (v9.10): „Weiterspielen“ lädt die Sicherheitskopie und setzt das Spiel fort.
  crashRecover = (): boolean => {
    if (!ui) return false;
    const restored = save.restoreSafetySave();
    const state = restored.status === 'ok' ? restored.state : save.state;
    restoreFromSave(state);
    return ui.recoverFromCrash(state);
  };
  bootFinished = true;

  // Netzabbruch im Mehrspieler (v9.10): klare Meldung, Wiederholen, kein Einfrieren.
  const netWatch = new NetworkWatch(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
  const netBanner = document.createElement('div');
  netBanner.className = 'wg-net-banner';
  netBanner.hidden = true;
  netBanner.setAttribute('role', 'alert');
  const netText = document.createElement('p');
  netText.className = 'wg-net-text';
  const netRetryBtn = document.createElement('button');
  netRetryBtn.type = 'button';
  netRetryBtn.className = 'wg-btn wg-net-retry';
  netRetryBtn.textContent = NETWORK_RETRY_LABEL;
  netBanner.append(netText, netRetryBtn);
  appElement.appendChild(netBanner);
  let netHideTimer: number | null = null;
  const showNetBanner = (message: string, showRetry: boolean): void => {
    if (netHideTimer !== null) {
      window.clearTimeout(netHideTimer);
      netHideTimer = null;
    }
    netText.textContent = message;
    netRetryBtn.hidden = !showRetry;
    netBanner.hidden = false;
  };
  const hideNetBanner = (delayMs = 0): void => {
    if (netHideTimer !== null) window.clearTimeout(netHideTimer);
    netHideTimer = window.setTimeout(() => {
      netHideTimer = null;
      netBanner.hidden = true;
    }, delayMs);
  };
  const mpIsActive = (): boolean => {
    const view = multiplayer?.getView();
    return !!view && view.phase !== 'idle';
  };
  const onBrowserOffline = (): void => {
    const result = netWatch.setOnline(false, Date.now());
    if (result.changed && mpIsActive()) showNetBanner(NETWORK_OFFLINE_MESSAGE, true);
  };
  const onBrowserOnline = (): void => {
    const result = netWatch.setOnline(true, Date.now());
    if (!mpIsActive()) {
      if (!netBanner.hidden) hideNetBanner();
      return;
    }
    if (result.recovered || result.changed) {
      const ok = multiplayer?.retryConnection() ?? false;
      if (ok) {
        showNetBanner(NETWORK_BACK_MESSAGE, false);
        hideNetBanner(3200);
      } else {
        showNetBanner(
          'Du bist wieder online. Die Verbindung zum Raum ist abgebrochen – öffne den Raum bitte über „Multiplayer“ neu. Dein Spiel läuft weiter.',
          false,
        );
      }
    }
  };
  netRetryBtn.addEventListener('click', () => {
    const onlineNow = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    if (!onlineNow) {
      netWatch.setOnline(false, Date.now());
      showNetBanner(netWatch.requestRetry().message, true);
      return;
    }
    netWatch.setOnline(true, Date.now());
    const ok = multiplayer?.retryConnection() ?? false;
    if (ok) {
      showNetBanner('Verbindung wird wiederhergestellt …', false);
      netHideTimer = window.setTimeout(() => {
        netHideTimer = null;
        if (!mpIsActive()) netBanner.hidden = true;
      }, 4000);
    } else {
      showNetBanner(
        'Die Verbindung ist abgebrochen. Öffne den Raum bitte über „Multiplayer“ neu. Dein Spiel läuft weiter.',
        false,
      );
    }
  });
  window.addEventListener('offline', onBrowserOffline);
  window.addEventListener('online', onBrowserOnline);
  // Schuss-/Explosions-Ereignisse nur als Darstellung an andere Spieler weitergeben
  // (die Schusslogik bleibt lokal; parallele Kampf-Erweiterungen werden nicht verändert).
  bus.on('onWeaponFire', (event) => {
    if (event.weaponId === 'fists') return;
    multiplayer?.sendFx({
      kind: 'shot',
      x: event.origin.x,
      y: event.origin.y,
      z: event.origin.z,
      dx: event.direction.x,
      dy: event.direction.y,
      dz: event.direction.z,
      weapon: event.weaponId,
    });
  });
  bus.on('onVehicleExplode', ({ position }) => {
    multiplayer?.sendFx({
      kind: 'explosion',
      x: position.x,
      y: position.y + 1,
      z: position.z,
      dx: 0,
      dy: 0,
      dz: 0,
      weapon: 'vehicle',
    });
  });
  const inviteCode = readRoomCodeFromUrl(window.location.href);
  if (inviteCode) {
    try {
      window.history.replaceState(null, '', stripRoomCodeFromUrl(window.location.href));
    } catch {
      // URL-Anzeige ist optional.
    }
    window.setTimeout(() => ui?.openMultiplayer(inviteCode), 150);
  }

  // Fotomodus: Kamera um Spieler oder aktives Auto, blendet HUD/Audio/Eingaben aus.
  const photoFocus = new THREE.Vector3();
  let photoMutedBefore = false;
  // Fotomodus-Ziehen/Wischen, Pinch-Zoom: Zeigerzustand (wird beim Beenden geleert).
  let photoDragging = false;
  let photoLastX = 0;
  let photoLastY = 0;
  let photoPinchDistance = 0;
  const photoPointers = new Map<number, { x: number; y: number }>();
  const resetPhotoPointers = (): void => {
    photoPointers.clear();
    photoDragging = false;
    photoPinchDistance = 0;
  };
  photoMode = new PhotoMode({
    camera: renderer.camera,
    getFocus: () => {
      const active = vehicles.manager.active;
      if (active && !active.physics.destroyed) {
        photoFocus.set(active.physics.x, 1.15, active.physics.z);
      } else {
        const pos = player.controller.position;
        photoFocus.set(pos.x, pos.y + 1.4, pos.z);
      }
      return photoFocus;
    },
    getBoxes: () => refreshPlayerBoxes(photoFocus.x, photoFocus.z),
    getGroundHeight: (x, z) => world.getGroundHeight(x, z),
    onStateChange: (active) => {
      appElement.classList.toggle('wg-photo-mode', active);
      photoHint.hidden = !active;
      resetPhotoPointers();
      if (active) {
        // Im Fotomodus das Auto von außen zeigen (Innenansicht blendet die Karosserie aus).
        vehicles.manager.setPhotoMode(true);
        photoMutedBefore = audio.isMuted;
        audio.setMuted(true);
        input.exitPointerLock();
        input.setEnabled(false);
        input.resetState();
        ui?.hud.setAiming(false);
        ui?.hud.setVisible(false);
        ui?.touch.setVisible(false);
        ui?.touch.setEnabled(false);
      } else {
        vehicles.manager.setPhotoMode(false);
        audio.setMuted(photoMutedBefore);
        input.setEnabled(ui?.isPlaying ?? false);
        input.resetState();
        cameraBlendPending = false;
        cameraBlendT = 1;
        if (ui) {
          ui.hud.setVisible(ui.isPlaying);
          const showTouch = ui.isPlaying && ui.isTouchVisible;
          ui.touch.setVisible(showTouch);
          ui.touch.setEnabled(showTouch);
        }
      }
    },
  });

  // Waffenkammer (ab v9.12): zu Hause am Waffenschrank und im Waffenladen.
  armory = new ArmoryPanel({
    root: appElement,
    save,
    getCash: () => player.controller.cash,
    addCash: (delta) => {
      if (delta !== 0) player.controller.addCash(delta);
      save.updatePlayer({ cash: player.controller.cash });
    },
    onWeaponsChanged: () => {
      applyWeaponsFromSave(save.state.weapons);
    },
    onEquipmentChanged: (info) => {
      player.combat.setLoadout(save.loadout);
      player.setEquipment(save.state.equipment.owned);
      if (info.armor !== undefined) {
        player.controller.armor = Math.max(0, Math.min(150, info.armor));
        save.updatePlayer({ armor: player.controller.armor });
      }
    },
    onTransaction: (label, amount) => {
      bus.emit('onCashTransaction', { label, amount, kind: amount < 0 ? 'purchase' : 'sale' });
    },
    onNotify: (text, tone) => {
      bus.emit('onNotification', { text, tone, durationMs: 2400 });
    },
    onSound: () => audio.playUiClick(660),
  });

  // Läden (Werkstatt, Waffenladen, Imbiss): Marker, Hinweis, Kaufpanel, Speichern.
  shops = new Shops({
    scene: renderer.scene,
    bus,
    input,
    audio,
    vfx: renderer.vfx,
    player,
    vehicles: vehicles.manager,
    police,
    save,
    world,
    minimap: ui.hud.minimap,
    root: appElement,
    // Die 3 Läden sind jetzt begehbare Gebäude: Panels öffnen an der Theke im Innenraum.
    doorMode: true,
    // Aktive Rabattmarke aus den Tagesaufgaben (v9.0).
    getDiscountPct: () => dailyDiscountPct(save.state.dailyTasks, currentDay()),
    // Waffenkammer-Knopf im Waffenladen (ab v9.12).
    openArmory: () => armory?.open(true),
    isArmoryOpen: () => armory?.isOpen === true,
  });

  // Autohaus "Autohaus Neon Bay" (Herr Brandt): Ausstellung + Kaufen/Verkaufen.
  autohaus = new Autohaus({
    scene: renderer.scene,
    bus,
    audio,
    player,
    save,
    world,
    root: appElement,
  });

  // Freizeit-Mini-Spiele (ab v4.4): Bowling, Darts, Billard, Arcade als Overlay in den Innenräumen.
  // Selten gebraucht → eigener JS-Block, der erst nach „spielbar“ geladen wird (v7.0).
  const initMinigames = async (): Promise<void> => {
    const { MiniGameSystem } = await import('./minigames/MiniGameSystem');
    minigames = new MiniGameSystem({
    root: appElement,
    bus,
    save,
    getDay: () => Math.floor(elapsedSeconds / 1200) + 1,
    getCash: () => player.controller.cash,
    addCash: (delta, label) => {
      if (!Number.isFinite(delta) || delta === 0) return;
      player.controller.addCash(delta);
      save.updatePlayer({ cash: player.controller.cash });
      bus.emit('onCashTransaction', { label, amount: delta, kind: delta > 0 ? 'reward' : 'other' });
    },
    onOpenChange: (open) => ui?.setDialogueBlocking(open),
    onUiSound: () => audio.playUiClick(),
    isTouch: () => ui?.isTouchVisible === true,
    });
  };

  // Freizeit-Orte (ab v7.9): Angeln, Bolzplatz, Freibad/See, Kneipe (Dart & Billard).
  // Eigener JS-Block, der erst nach „spielbar“ geladen wird; auf Niedrig mit dabei.
  const initLeisure = async (): Promise<void> => {
    const { LeisureSystem } = await import('./leisure/LeisureSystem');
    leisure = new LeisureSystem({
      scene: renderer.scene,
      root: appElement,
      bus,
      input,
      audio,
      player,
      vehicles: vehicles.manager,
      save,
      world,
      getHours: () => dayState.timeHours,
      getWeather: () => renderer.weather.state.kind,
      getDay: () => Math.floor(elapsedSeconds / 1200) + 1,
      getCash: () => player.controller.cash,
      addCash: (delta, label) => {
        if (!Number.isFinite(delta) || delta === 0) return;
        player.controller.addCash(delta);
        save.updatePlayer({ cash: player.controller.cash });
        bus.emit('onCashTransaction', { label, amount: delta, kind: delta > 0 ? 'reward' : 'purchase' });
      },
      isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
      isBlocked: () =>
        ui?.isPlaying !== true ||
        ui?.arePhoneOpen() === true ||
        shops?.isPanelOpen === true ||
        autohaus?.isPanelOpen === true ||
        interiors?.isPanelOpen === true ||
        interiors?.isDialogueOpen === true ||
        npcs?.isDialogueOpen === true ||
        flightSchool?.isPanelOpen === true ||
        business?.isPanelOpen === true ||
        minigames?.isOpen === true ||
        military?.isPanelOpen === true ||
        fence?.isPanelOpen === true ||
        waterSport?.isPanelOpen === true ||
        photoMode?.active === true,
      isInside: () => interiors?.isInside === true,
      onPhoneRefresh: () => ui?.phoneUi?.refresh(),
      onFishCaught: (fish) => tournaments?.recordFishingCatch(fish),
    });
    ui?.setLeisureMarkers(
      LEISURE_PLACES.map((place) => ({ x: place.markerX, z: place.markerZ, color: place.color, label: place.title })),
    );
  };

  // Wasser-Spielteil (ab v9.11): Bootsverleih, Angeln vom Boot, Schmuggel, Rennen, Tauchen.
  // Eigener JS-Block, der erst nach „spielbar“ geladen wird.
  const initWaterSport = async (): Promise<void> => {
    if (!airwater) return;
    const { WaterSportSystem: WaterSportSystemImpl } = await import('./airwater/WaterSportSystem');
    waterSport = new WaterSportSystemImpl({
      scene: renderer.scene,
      root: appElement,
      input,
      bus,
      save,
      airwater,
      getDay: () => Math.floor(elapsedSeconds / 1200) + 1,
      getHours: () => dayState.timeHours,
      getWeather: () => renderer.weather.state.kind,
      getCash: () => player.controller.cash,
      addCash: (delta, label) => {
        if (!Number.isFinite(delta) || delta === 0) return;
        player.controller.addCash(delta);
        save.updatePlayer({ cash: player.controller.cash });
        bus.emit('onCashTransaction', { label, amount: delta, kind: delta > 0 ? 'reward' : 'purchase' });
      },
      getWantedLevel: () => police.wantedSystem.level,
      playerPos: () => player.controller.position,
      isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
      isBlocked: () =>
        ui?.isPlaying !== true ||
        ui?.arePhoneOpen() === true ||
        shops?.isPanelOpen === true ||
        autohaus?.isPanelOpen === true ||
        interiors?.isPanelOpen === true ||
        interiors?.isDialogueOpen === true ||
        npcs?.isDialogueOpen === true ||
        flightSchool?.isPanelOpen === true ||
        business?.isPanelOpen === true ||
        minigames?.isOpen === true ||
        military?.isPanelOpen === true ||
        fence?.isPanelOpen === true ||
        leisure?.isPanelOpen === true ||
        photoMode?.active === true,
      isInside: () => interiors?.isInside === true,
      isTouch: () => ui?.isTouchVisible === true,
      lowQuality: renderer.preset.name === 'low',
    });
  };

  // Echte Stimmen (gemeinfreie LibriVox-Aufnahmen) und optionales KI-Gespräch (WebLLM/WebGPU).
  npcLlm = new NpcLlmChat({ isEnabled: () => save.state.settings.llmDialogue === true });
  const playVoiceProfile = (id: VoiceProfileId): void => {
    const profile = VOICE_PROFILES[id];
    void unlockAudio().then((ready) => {
      if (ready) void audio.playVoice(profile.file);
    });
  };

  // Bekleidungsgeschäft & Friseur (ab v5.6): Kleiderschrank-Panel mit Dreh-Vorschau, Kauf mit Bestätigung.
  appearance = new AppearanceSystem({
    root: appElement,
    bus,
    audio,
    save,
    getCash: () => player.controller.cash,
    addCash: (delta, label) => {
      if (!Number.isFinite(delta) || delta === 0) return;
      player.controller.addCash(delta);
      save.updatePlayer({ cash: player.controller.cash });
      bus.emit('onCashTransaction', { label, amount: delta, kind: delta < 0 ? 'purchase' : 'other' });
    },
    onLookChange: () => {
      applyWardrobe();
    },
    isTouch: () => ui?.isTouchVisible === true,
    onUiSound: () => audio.playUiClick(),
  });

  // Begehbare Gebäude: Türen in der Stadt, Innenräume als eigene Szene, Theken öffnen Panels.
  // Enthält Möbel, Schießstand und alle Räume → eigener JS-Block, der erst nach „spielbar“ gebaut wird.
  const initInteriors = async (): Promise<void> => {
    const { Interiors } = await import('./gameplay/Interiors');
    interiors = new Interiors({
    worldScene: renderer.scene,
    camera: renderer.camera,
    renderer,
    bus,
    input,
    audio,
    player,
    vehicles: vehicles.manager,
    save,
    world,
    minimap: ui.hud.minimap,
    root: appElement,
    shops,
    autohaus,
    flightSchool: {
      get isPanelOpen() {
        return flightSchool?.isPanelOpen === true;
      },
      openPanel: () => flightSchool?.openPanel(),
      closePanel: () => flightSchool?.closePanel(),
    },
    minigames: {
      get isOpen() {
        return minigames?.isOpen === true;
      },
      open: (game) => minigames?.open(game) ?? false,
      close: () => minigames?.close(),
    },
    appearance: {
      get isPanelOpen() {
        return appearance?.isPanelOpen === true;
      },
      openShop: (kind, title) => appearance?.openShop(kind, title),
      closePanel: () => appearance?.closePanel(),
    },
    isTouchUi: () => ui?.isTouchVisible === true,
    isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
    onDialogueChange: (open) => ui?.setDialogueBlocking(open),
    llm: npcLlm ?? undefined,
    playNpcVoice: (npc) => {
      const voiceId = voiceProfileForNpc(npc);
      if (voiceId) playVoiceProfile(voiceId);
    },
    getHours: () => hours,
    getWantedLevel: () => save.state.wanted.level,
    // Wohnungsalltag (v9.3): Kaffee/Tee gibt Tempo-Bonus, Alarmanlage meldet Einbruch, Schreibtisch öffnet Handy.
    onDrink: (kind) => {
      const res = applyDrinkBuff(save.state.homeLife.buffSec, kind);
      save.updateHomeLife({ ...save.state.homeLife, buffSec: res.buffSec });
      bus.emit('onNotification', { text: res.message, tone: 'success', durationMs: 2400 });
    },
    onAlarmHeat: (heat, reason) => {
      police.wantedSystem.addHeat(heat, reason);
    },
    openPhoneApp: () => {
      ui?.openPhone();
    },
    // Bankfiliale (v9.9): Schalter öffnet die Handy-App „Bank“.
    onBankCounter: () => {
      ui?.openPhoneApp('bank');
    },
    getDay: () => currentDay(),
    // Waffenkammer zu Hause am Waffenschrank (ab v9.12).
    openArmory: () => armory?.open(false),
    isArmoryOpen: () => armory?.isOpen === true,
    onRangeResult: (state) => tournaments?.recordShootingAttempt(state),
    getTrophies: () => save.state.tournaments.trophies,
    // Schlafen im Safehouse: Uhrzeit vorspulen (+8 h), Tag bei Mitternacht hochzählen.
    advanceTime: (sleepHours) => {
      const currentDay = Math.floor(elapsedSeconds / 1200) + 1;
      const next = advanceTimeForSleep(dayState.timeHours, currentDay, sleepHours);
      elapsedSeconds = Math.max(0, next.day - 1) * 1200 + (next.hours / 24) * 1200;
      hours = next.hours;
      dayState = evaluateDay(hours);
      renderer.setDayState(dayState);
      emitTimeIfChanged();
      syncTimeUi();
      save.updateTime({ hours: next.hours, day: next.day });
    },
    // Safehouse-Schlaf v3.2: bis 8:00 Uhr, Wetter/Verkehr aktualisieren, Fahndung sinkt.
    sleepToMorning: () => {
      const currentDay = Math.floor(elapsedSeconds / 1200) + 1;
      const next = planSleepToMorning(dayState.timeHours, currentDay);
      elapsedSeconds = Math.max(0, next.day - 1) * 1200 + (next.hours / 24) * 1200;
      hours = next.hours;
      dayState = evaluateDay(hours);
      renderer.setDayState(dayState);
      emitTimeIfChanged();
      syncTimeUi();
      save.updateTime({ hours: next.hours, day: next.day });
      const weatherState = renderer.stepWeather(0);
      applyWeatherState(weatherState);
      persistWeather();
      const wanted = save.state.wanted;
      const reduced = reduceWantedAfterSleep(wanted.level, wanted.heat);
      let wantedDropped = false;
      if (reduced.level !== wanted.level || reduced.heat !== wanted.heat || wanted.inPursuit) {
        wantedDropped = reduced.dropped;
        sleepWantedAt = performance.now();
        save.updateWanted({ level: reduced.level, heat: reduced.heat, inPursuit: false });
        police.wantedAdapter.load({
          heat: reduced.heat * 100,
          cooldownAt: reduced.level > 0 ? police.wantedSystem.time + 6 : 0,
        });
      }
      return { sleptHours: next.sleptHours, wantedDropped };
    },
    onOutfitChange: (id) => {
      // Klassisches Outfit-Preset gewählt: der Kleiderschrank-Look tritt zurück.
      save.updateWardrobe({ ...save.wardrobe, custom: false });
      applyOutfit(id);
      bus.emit('onNotification', { text: `Outfit gewechselt: ${outfitById(id).name}`, tone: 'info', durationMs: 1800 });
    },
    });
  };

  // Eigene Firmen (ab v5.4): 6 kaufbare Betriebe, Tagesertrag, Ausbau, Tagesaufgabe, Übersicht.
  // Eigener JS-Block, der erst nach „spielbar“ geladen wird (v7.0).
  const initBusiness = async (): Promise<void> => {
    const { BusinessSystem } = await import('./business/BusinessSystem');
    business = new BusinessSystem({
    root: appElement,
    bus,
    input,
    audio,
    player,
    save,
    getDay: () => Math.floor(elapsedSeconds / 1200) + 1,
    getInteriorId: () => interiors?.insideId ?? null,
    getCash: () => player.controller.cash,
    addCash: (delta, label) => {
      if (!Number.isFinite(delta) || delta === 0) return;
      // Story-Ende „Stadt gehört dir“: Firmen-Einnahmen +25 % (additiv, v6.5).
      const scale = delta > 0 ? getEndingEffects(save.state.story.ending).incomeScale : 1;
      const amount = delta > 0 ? Math.round(delta * scale) : delta;
      player.controller.addCash(amount);
      save.updatePlayer({ cash: player.controller.cash });
      bus.emit('onCashTransaction', {
        label,
        amount,
        kind: delta > 0 ? 'reward' : 'purchase',
      });
    },
    isPaused: () =>
      ui?.isPaused === true ||
      ui?.menus.isOpen() === true ||
      photoMode?.active === true ||
      ui?.isPlaying !== true,
    isDialogueOpen: () => interiors?.isDialogueOpen === true || npcs?.isDialogueOpen === true || streetTalk?.isOpen === true,
    isOtherPanelOpen: () =>
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      interiors?.isPanelOpen === true ||
      flightSchool?.isPanelOpen === true ||
      minigames?.isOpen === true ||
      ui?.arePhoneOpen() === true,
    isPlaying: () => ui?.isPlaying === true,
    isTouch: () => ui?.isTouchVisible === true,
    onOpenChange: (open) => ui?.setDialogueBlocking(open),
    });
  };

  // Komplettes Audio (Hupe, Radio, Ambience, Zusatz-Effekte) – nutzt die bestehende AudioEngine.
  gameAudio = new GameAudio({
    audio,
    input,
    bus,
    player,
    vehicles,
    traffic,
    renderer,
    root: appElement,
    touchDevice: touchCapable,
    lowQuality: device.mobile || renderer.preset.name === 'low',
    isInterior: () => interiors?.isInside === true,
    getInteriorId: () => interiors?.insideId ?? null,
    getInSafehouse: () => interiors?.isInside === true && interiors?.insideId == null,
    getInTunnel: () => train?.isHidingFromPolice === true,
    getMusicEnabled: () => save.state.settings.musicEnabled,
    getPoliceAudio: (listenerX, listenerZ) => police.getAudioState(listenerX, listenerZ),
    getWantedLevel: () => police.wantedSystem.level,
    getFestivalHeadline: () => festivalYear?.getNewsHeadline() ?? '',
    initialRadio: { ...save.state.phone.radio },
    onRadioStateChange: (radioState) => {
      save.updatePhone({ radio: { ...radioState } });
      save.save('phone');
      ui?.phoneUi?.refresh();
    },
    getUiMode: () => ({
      startMenu: ui?.menus.isStartOpen() ?? false,
      paused: (ui?.isPaused ?? false) || photoMode?.active === true,
    }),
  });

  missions = new MissionSystem({
    scene: renderer.scene,
    bus,
    input,
    world,
    player,
    vehicles: vehicles.manager,
    police,
    save,
    ui,
    root: appElement,
    // E im offenen Laden-Panel, an einer Tür oder im Gebäude darf keinen Mission-Start auslösen.
    isInteractionBlocked: () =>
      races?.isActive() === true ||
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      flightSchool?.isPanelOpen === true ||
      business?.isPanelOpen === true ||
      shops?.nearShop !== null ||
      interiors?.isBusy === true,
  });

  // Story-Missionen Kapitel 4–8: eigener Zustandsautomat, Marker, Gegnerwellen, Entscheidungen.
  storyMissions = new StoryMissionSystem({
    scene: renderer.scene,
    bus,
    world,
    player,
    vehicles: vehicles.manager,
    airwater,
    police,
    save,
    getGroundHeight: (x, z) => world.getGroundHeight(x, z),
    getActiveStoryMissionId: () => story?.getActiveStoryMissionId() ?? null,
    root: appElement,
  });

  // Wiederholbare Nebenmissionen (11 Aufträge über die Stadt, inkl. U-Bahn-Kurier): blockieren sich mit Story/Mission/Job.
  sideMissions = new SideMissionSystem({
    scene: renderer.scene,
    bus,
    input,
    world,
    player,
    vehicles: vehicles.manager,
    save,
    root: appElement,
    getGroundHeight: (x, z) => world.getGroundHeight(x, z),
    getTrainRide: () => (train?.isRiding ? train.getRiderPose() : null),
    getDay: () => currentDay(),
    isBlocked: () =>
      storyMissions?.isActive() === true ||
      story?.isStoryActive() === true ||
      (missions?.getDebugState().activeId ?? null) !== null ||
      landStory?.isActive() === true ||
      jobs?.getDebugState().activeId !== null ||
      jobs2?.isActive === true ||
      streetJobs?.isActive() === true ||
      races?.isActive() === true ||
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      interiors?.isBusy === true ||
      fence?.isPanelOpen === true ||
      leisure?.isPanelOpen === true,
    onCompleted: (id: SideMissionId, rewardCash: number) => {
      if (rewardCash > 0) {
        player.controller.addCash(rewardCash);
        save.updatePlayer({ cash: player.controller.cash });
        bus.emit('onCashTransaction', {
          label: `Nebenmission: ${SIDE_MISSION_DEFS[id].title}`,
          amount: rewardCash,
          kind: 'reward',
        });
      }
      const prev = save.state.sideMissions;
      save.updateSideMissions({
        completed: { ...prev.completed, [id]: (prev.completed[id] ?? 0) + 1 },
        lastPlayed: id,
        lastCompletedDay: { ...(prev.lastCompletedDay ?? {}), [id]: currentDay() },
      });
      dailyRecord('sideMission', 1);
      if (id === 'abschleppen' || id === 'pannenhilfe') dailyRecord('tow', 1);
      save.save('mission');
      ui?.phoneUi?.refresh();
    },
    onPhoneRefresh: () => ui?.phoneUi?.refresh(),
  });

  // Straßenaufträge (ab v9.9): acht kurze Aufträge von Leuten auf der Straße.
  streetJobs = new StreetJobsSystem({
    scene: renderer.scene,
    bus,
    input,
    world,
    player,
    vehicles: vehicles.manager,
    save,
    root: appElement,
    getGroundHeight: (x, z) => world.getGroundHeight(x, z),
    isBlocked: () =>
      storyMissions?.isActive() === true ||
      story?.isStoryActive() === true ||
      (missions?.getDebugState().activeId ?? null) !== null ||
      landStory?.isActive() === true ||
      sideMissions?.isActive() === true ||
      jobs?.getDebugState().activeId !== null ||
      jobs2?.isActive === true ||
      shifts?.isActive === true ||
      (industry?.activeJobId ?? null) !== null ||
      races?.isActive() === true ||
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      interiors?.isBusy === true ||
      interiors?.isDialogueOpen === true ||
      npcs?.isDialogueOpen === true ||
      streetTalk?.isOpen === true ||
      fence?.isPanelOpen === true ||
      leisure?.isPanelOpen === true,
    isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
    onCompleted: (signal) => {
      const { jobId, reward, outcome, neighborBonus, touristBonus, grantTouristRecommend } = signal;
      if (reward > 0) {
        player.controller.addCash(reward);
        save.updatePlayer({ cash: player.controller.cash });
        bus.emit('onCashTransaction', {
          label: `Straßenauftrag: ${STREET_JOB_DEFS[jobId].title}`,
          amount: reward,
          kind: 'reward',
        });
      }
      const prev = save.state.streetJobs;
      save.updateStreetJobs({
        completed: { ...prev.completed, [jobId]: (prev.completed[jobId] ?? 0) + 1 },
        walletOutcome: outcome === 'returned' || outcome === 'kept' ? outcome : prev.walletOutcome,
        neighborFavor: Math.max(0, prev.neighborFavor - (neighborBonus > 0 ? 1 : 0) + (jobId === 'medikament' ? 1 : 0)),
        touristRecommend: Math.max(0, prev.touristRecommend - (touristBonus > 0 ? 1 : 0) + (grantTouristRecommend ? 1 : 0)),
      });
      // Nur der Betrug (Portemonnaie behalten) ändert die Fahndung.
      if (outcome === 'kept') {
        police.wantedSystem.addHeat(STREET_JOB_FRAUD_HEAT, 'Gefundenes Portemonnaie behalten');
      }
      save.save('mission');
      ui?.phoneUi?.refresh();
    },
    onPhoneRefresh: () => ui?.phoneUi?.refresh(),
  });

  // Straßenrennen (ab v6.2): 6 Strecken, KI-Gegner, Bestzeiten und Turnier.
  // Eigener JS-Block, der erst nach „spielbar“ geladen wird (v7.0).
  const initRaces = async (): Promise<void> => {
    const { RaceSystem } = await import('./races/RaceSystem');
    races = new RaceSystem({
    scene: renderer.scene,
    bus,
    input,
    player,
    vehicles: vehicles.manager,
    save,
    root: appElement,
    getGroundHeight: (x, z) => world.getGroundHeight(x, z),
    isBlocked: () =>
      storyMissions?.isActive() === true ||
      story?.isStoryActive() === true ||
      (missions?.getDebugState().activeId ?? null) !== null ||
      landStory?.isActive() === true ||
      jobs?.getDebugState().activeId !== null ||
      jobs2?.isActive === true ||
      shifts?.isActive === true ||
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      interiors?.isBusy === true ||
      fence?.isPanelOpen === true ||
      leisure?.isPanelOpen === true,
    onCashReward: (label, amount) => {
      if (amount > 0) {
        player.controller.addCash(amount);
        save.updatePlayer({ cash: player.controller.cash });
        bus.emit('onCashTransaction', { label, amount, kind: 'reward' });
      }
    },
    onUnlockVehicle: (specId) => {
      const before = save.state.garage.owned.includes(specId);
      save.addOwnedVehicle(specId);
      if (!before) {
        const name = VEHICLE_SPECS[specId]?.name ?? specId;
        bus.emit('onNotification', {
          text: `Fahrzeug freigeschaltet: ${name}`,
          tone: 'success',
          durationMs: 3400,
        });
      }
    },
    onPhoneRefresh: () => ui?.phoneUi?.refresh(),
    onRaceFinished: ({ trackId, place, timeSec }) => tournaments?.recordRaceResult(trackId, place, timeSec),
    });
  };

  // Nebenstory „Landluft“ rund um Kiefernbrunn (Start am Bauernhof, 8 Missionen, eigene Belohnungen).
  landStory = new LandStorySystem({
    scene: renderer.scene,
    bus,
    world,
    input,
    player,
    vehicles: vehicles.manager,
    police,
    save,
    getGroundHeight: (x, z) => world.getGroundHeight(x, z),
    isInteractionBlocked: () =>
      ui?.isPaused === true ||
      ui?.menus.isOpen() === true ||
      photoMode?.active === true ||
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      shops?.nearShop !== null ||
      interiors?.isBusy === true ||
      npcs?.isDialogueOpen === true ||
      streetTalk?.isOpen === true,
    isOtherMissionActive: () =>
      (missions?.getDebugState().activeId ?? null) !== null ||
      storyMissions?.isActive() === true ||
      story?.isStoryActive() === true,
    root: appElement,
    onCompleted: (missionId, rewardCash, decisions, elapsedSec) => {
      const def = LAND_MISSION_DEFS[missionId];
      const state = save.state.landStory;
      const completed = state.completed.includes(missionId) ? state.completed : [...state.completed, missionId];
      const bestTimesSec = { ...state.bestTimesSec };
      const prev = bestTimesSec[missionId];
      if (typeof prev !== 'number' || elapsedSec < prev) bestTimesSec[missionId] = Math.round(elapsedSec * 10) / 10;
      save.updateLandStory({ completed, decisions, bestTimesSec });
      if (rewardCash > 0) {
        player.controller.addCash(rewardCash);
        save.updatePlayer({ cash: player.controller.cash });
        bus.emit('onCashTransaction', { label: `Landluft: ${def.title}`, amount: rewardCash, kind: 'reward' });
      }
      for (const vehicle of def.reward.vehicles ?? []) {
        const before = save.state.garage.owned.includes(vehicle.specId);
        save.addOwnedVehicle(vehicle.specId);
        if (!before) {
          bus.emit('onNotification', {
            text: `Fahrzeug freigeschaltet: ${vehicle.name}`,
            tone: 'success',
            durationMs: 3400,
          });
        }
      }
      const next = getNextOpenLandMission(save.state.landStory);
      if (next) {
        bus.emit('onNotification', {
          text: `Neue Landluft-Mission: ${LAND_MISSION_DEFS[next].title} (${getLandStoryProgressText(save.state.landStory)})`,
          tone: 'info',
          durationMs: 3400,
        });
      } else {
        bus.emit('onNotification', {
          text: 'Nebenstory „Landluft“ abgeschlossen! Hannes dankt dir.',
          tone: 'success',
          durationMs: 4200,
        });
      }
      save.save('mission');
      ui?.phoneUi?.refresh();
    },
  });

  const computeSideProgress = (): number => {
    let total = 0;
    for (const count of Object.values(save.state.jobs.completed)) {
      if (typeof count === 'number' && Number.isFinite(count) && count > 0) total += Math.round(count);
    }
    return total;
  };

  const applyStoryMissionReward = (missionId: StoryMissionId): void => {
    const def = STORY_MISSION_DEFS[missionId];
    if (!def) return;
    const reward = def.reward;
    if (reward.cash > 0) {
      player.controller.addCash(reward.cash);
      save.updatePlayer({ cash: player.controller.cash });
      bus.emit('onCashTransaction', {
        label: `Story: ${def.title}`,
        amount: reward.cash,
        kind: 'reward',
      });
    }
    if (reward.vehicleSpecId) {
      const before = save.state.garage.owned.includes(reward.vehicleSpecId);
      save.addOwnedVehicle(reward.vehicleSpecId);
      if (!before) {
        bus.emit('onNotification', {
          text: `Fahrzeug freigeschaltet: ${reward.vehicleName ?? reward.vehicleSpecId}`,
          tone: 'success',
          durationMs: 3200,
        });
      }
    }
    if (reward.weaponId) {
      const owned = save.state.weapons.owned.includes(reward.weaponId)
        ? save.state.weapons.owned
        : [...save.state.weapons.owned, reward.weaponId];
      save.updateWeapons({ owned });
      applyWeaponsFromSave(save.state.weapons);
      bus.emit('onNotification', {
        text: `Waffe freigeschaltet: ${reward.weaponName ?? reward.weaponId}`,
        tone: 'success',
        durationMs: 3200,
      });
    }
    ui?.phoneUi?.refresh();
  };

  // Bleibender Effekt des Story-Endes im freien Spiel (Polizei-Härte, Outfit).
  const applyStoryEndingEffects = (): void => {
    const effect = getEndingEffects(save.state.story.ending);
    police.setWantedHeatScale(effect.policeHeatScale);
    if (effect.outfitId && save.state.appearance.outfit !== effect.outfitId) {
      save.setOutfit(effect.outfitId);
      applyOutfit(effect.outfitId);
    }
  };

  // Story-Modus: 10 Kapitel, 5 Entscheidungen, 8 Enden (5 alte + 3 neue aus Kapitel 10). Speichert nur an Beat-Grenzen.
  story = new StoryDirector({
    root: appElement,
    bus,
    save,
    startMission: (missionId) => {
      if (missions?.getDebugState().activeId !== null) return false;
      sideMissions?.cancelMission();
      return missions?.startMission(missionId) ?? false;
    },
    isMissionActive: () => missions?.getDebugState().activeId !== null,
    startStoryMission: (missionId) => {
      if (missions?.getDebugState().activeId) return false;
      sideMissions?.cancelMission();
      return storyMissions?.startMission(missionId) ?? false;
    },
    isStoryMissionActive: () => storyMissions?.isActive() ?? false,
    getStoryMissionTarget: (missionId) => storyMissions?.getTarget(missionId) ?? null,
    getStoryMissionDecisions: () => storyMissions?.getDecisions() ?? {},
    getSideProgress: () => computeSideProgress(),
    onStoryMissionCompleted: (missionId) => applyStoryMissionReward(missionId),
    onNotification: (text, tone) => {
      bus.emit('onNotification', { text, tone, durationMs: 2600 });
    },
    onTeleportToTarget: () => teleportToStoryTarget(),
    playVoice: (speaker) => {
      const voiceId = voiceProfileForSpeaker(speaker);
      if (voiceId) playVoiceProfile(voiceId);
    },
    hasVoice: (speaker) => voiceProfileForSpeaker(speaker) !== null,
    onStoryFinished: () => {
      applyStoryEndingEffects();
      save.save('story');
      const side = save.state.sideMissions.completed;
      const sideKeys = Object.keys(side);
      const bizKeys = Object.keys(save.state.businesses.businesses);
      const raceKeys = Object.keys(save.state.races.completed);
      const open = getFreeRoamOpenItems({
        sideMissionsDone: sideKeys.filter((key) => (side[key as keyof typeof side] ?? 0) > 0).length,
        sideMissionsTotal: sideKeys.length,
        collectionsFound: save.state.collections.found.length,
        collectionsTotal: 60,
        businessesOwned: bizKeys.filter((key) => save.state.businesses.businesses[key as keyof typeof save.state.businesses.businesses]?.owned === true).length,
        businessesTotal: bizKeys.length,
        racesDone: raceKeys.filter((key) => (save.state.races.completed[key as keyof typeof save.state.races.completed] ?? 0) > 0).length,
        racesTotal: raceKeys.length,
      });
      const effect = getEndingEffects(save.state.story.ending);
      bus.emit('onNotification', {
        text: open.length > 0
          ? `Freies Spiel – noch offen: ${open.join(' · ')}. ${effect.text}`
          : `Freies Spiel – alles erledigt. ${effect.text}`,
        tone: 'success',
        durationMs: 7000,
      });
    },
  });
  applyStoryEndingEffects();

  // Navigation (A*-Route über das Straßennetz, 3D-Marker, Minimap/große Karte).
  navi = new NaviSystem({
    scene: renderer.scene,
    world,
    onState: (state) => ui?.setNavigation(state),
    onRoute: (points) => ui?.setNaviRoute(points),
    getRouteOverride: () => races?.getTrackRoutePoints() ?? null,
    isInVehicle: () => vehicles?.manager.active != null && !vehicles.manager.active.physics.destroyed,
  });

  resolveNaviTarget = (): NavTarget | null => {
    // Laufende Story-Mission (Kapitel 4–8) hat Vorrang: aktueller Schritt bzw. Zielwagen.
    if (storyMissions?.isActive()) {
      const storyMissionId = storyMissions.getActiveId();
      if (storyMissionId) {
        const target = storyMissions.getTarget(storyMissionId);
        if (target) return target;
      }
    }
    // Aktives Straßenrennen (v6.2): Pfeil und Route zum nächsten Checkpoint.
    if (races?.isActive()) {
      const raceTarget = races.getNavTarget();
      if (raceTarget) return raceTarget;
    }
    // Aktive Nebenmission (wiederholbar): aktueller Schritt.
    if (sideMissions?.isActive()) {
      const sideTarget = sideMissions.getNavTarget();
      if (sideTarget) return sideTarget;
    }
    // Aktiver Straßenauftrag (ab v9.9): aktueller Schritt.
    if (streetJobs?.isActive()) {
      const streetTarget = streetJobs.getNavTarget();
      if (streetTarget) return streetTarget;
    }
    // Aktive Landluft-Mission hat Vorrang (aktueller Schritt bzw. Zielwagen).
    if (landStory?.isActive()) {
      const landTarget = landStory.getNavTarget();
      if (landTarget) return landTarget;
    }
    // Aktive Mission hat immer Vorrang (laufender Checkpoint / Zielwagen / Vipera RS).
    const missionActive = missions?.getDebugState().activeId ?? null;
    if (missionActive !== null) return missions?.getNavigationTarget() ?? null;
    // Aktiver Nebenjob / Heist hat Vorrang vor Wegpunkt und freiem Ziel.
    const jobTarget = jobs?.getNavigationTarget() ?? null;
    if (jobTarget) return jobTarget;
    const job2Target = jobs2?.getNavigationTarget() ?? null;
    if (job2Target) return job2Target;
    // Aktive Schicht (ab v6.2) hat Vorrang vor Wegpunkt und freiem Ziel.
    const shiftTarget = shifts?.getNavigationTarget() ?? null;
    if (shiftTarget) return shiftTarget;
    const industryTarget = industry?.getNavigationTarget() ?? null;
    if (industryTarget) return industryTarget;
    // Aktiver Heist (ab v7.4) hat Vorrang vor Bandenauftrag und Wegpunkt.
    const heistTarget = heists?.getNavigationTarget() ?? null;
    if (heistTarget) {
      return {
        id: `heist|${heistTarget.label}`,
        x: heistTarget.x,
        z: heistTarget.z,
        label: heistTarget.label,
        requiresVehicle: false,
        kind: 'free',
      };
    }
    // Aktiver Bandenauftrag hat Vorrang vor Wegpunkt und freiem Ziel (ab v4.5).
    const gangTarget = gangs?.getNavigationTarget() ?? null;
    if (gangTarget) {
      return {
        id: `gang-contract|${gangTarget.label}`,
        x: gangTarget.x,
        z: gangTarget.z,
        label: gangTarget.label,
        requiresVehicle: false,
        kind: 'free',
      };
    }
    // Manueller Wegpunkt aus der Handy-Karte (vor Story-/freiem Ziel; löschbar in der Karte).
    const waypoint = save.state.phone.waypoint;
    if (waypoint) {
      return {
        id: `phone-waypoint|${Math.round(waypoint.x)}|${Math.round(waypoint.z)}`,
        x: waypoint.x,
        z: waypoint.z,
        label: waypoint.label || 'Wegpunkt',
        requiresVehicle: false,
        kind: 'free',
      };
    }
    if (story?.isStoryActive()) {
      const storyTarget = story.getNavigationTarget();
      if (storyTarget) return storyTarget;
    }
    // In der Landregion zeigt das Navi ohne anderes Ziel auf den nächsten Landluft-Start.
    if (player.controller.position.x < -780) {
      const landIdle = landStory?.getNavTarget() ?? null;
      if (landIdle) return landIdle;
    }
    return missions?.getNavigationTarget() ?? null;
  };

  const findTeleportSpot = (ax: number, az: number, clearance: number): { x: number; y: number; z: number } => {
    const isFree = (x: number, z: number): boolean =>
      world.getGroundHeight(x, z) > -0.2 && world.colliders.queryCircle(x, z, clearance).length === 0;
    if (isFree(ax, az)) return { x: ax, y: world.getGroundHeight(ax, az), z: az };
    for (let radius = 1.5; radius <= 14; radius += 1.5) {
      for (let i = 0; i < 12; i += 1) {
        const angle = (i / 12) * Math.PI * 2 + radius * 0.4;
        const x = ax + Math.cos(angle) * radius;
        const z = az + Math.sin(angle) * radius;
        if (isFree(x, z)) return { x, y: world.getGroundHeight(x, z), z };
      }
    }
    return { x: ax, y: world.getGroundHeight(ax, az), z: az };
  };

  teleportToStoryTarget = (): boolean => {
    if (races?.isActive()) return false;
    if (!story?.isStoryActive()) return false;
    // Teleport nutzt immer das Story-Ziel (nicht einen manuellen Handy-Wegpunkt).
    const target = story.getNavigationTarget() ?? resolveNaviTarget();
    if (!target) return false;
    const active = vehicles.manager.active;
    const from =
      active && !active.physics.destroyed
        ? { x: active.physics.x, z: active.physics.z, heading: active.physics.heading }
        : { x: player.controller.position.x, z: player.controller.position.z, heading: player.camera.yaw };
    const plan = planTeleport(target, from);
    if (plan.mode === 'foot' && player.controller.dead) {
      bus.emit('onNotification', { text: 'Teleport nicht möglich – Spieler ist ausgeschieden.', tone: 'warning', durationMs: 2200 });
      return false;
    }
    if (interiors?.isInside) interiors.forceLeave();
    story.cancelCamera();
    const spot = findTeleportSpot(plan.x, plan.z, plan.mode === 'vehicle' ? 1.9 : 0.7);
    const heading = plan.heading;

    if (plan.mode === 'vehicle') {
      let entry = plan.vehicleId
        ? vehicles.manager.vehicles.find((candidate) => candidate.id === plan.vehicleId)
        : undefined;
      if (!entry && active && !active.physics.destroyed) entry = active;
      if (entry && entry.physics.destroyed) entry = undefined;
      if (!entry) {
        entry = vehicles.manager.spawnVehicle(plan.vehicleSpecId ?? DEFAULT_TELEPORT_VEHICLE, spot.x, spot.z, heading);
      }
      if (vehicles.manager.active && vehicles.manager.active !== entry) {
        vehicles.manager.exitVehicle();
        if (vehicles.manager.active && vehicles.manager.active !== entry) vehicles.manager.active = null;
      }
      entry.physics.reset(spot.x, spot.z, heading);
      entry.rig.root.position.set(spot.x, 0, spot.z);
      entry.rig.root.rotation.y = heading;
      entry.rig.root.visible = true;
      if (!vehicles.manager.enterVehicle(entry)) {
        bus.emit('onNotification', { text: 'Teleport nicht möglich – kein Platz für das Fahrzeug.', tone: 'warning', durationMs: 2200 });
        return false;
      }
      player.controller.teleport(spot.x, spot.y, spot.z, heading);
      player.camera.setYaw(heading);
      player.setOnFoot(false);
      save.updateVehicle({
        id: entry.id,
        name: entry.physics.spec.name,
        health: entry.physics.health,
        x: spot.x,
        y: 0,
        z: spot.z,
        heading,
        color: entry.rig.bodyColor,
      });
      save.updatePlayer({ x: spot.x, y: spot.y, z: spot.z, heading });
    } else {
      if (vehicles.manager.active) {
        vehicles.manager.exitVehicle();
        if (vehicles.manager.active) vehicles.manager.active = null;
      }
      player.controller.teleport(spot.x, spot.y, spot.z, heading);
      player.camera.setYaw(heading);
      player.setOnFoot(true);
      save.updateVehicle(null);
      save.updatePlayer({ x: spot.x, y: spot.y, z: spot.z, heading, medkits: player.controller.medkits });
    }
    cameraBlendPending = true;
    ui?.playTeleportFade();
    bus.emit('onNotification', {
      text: `Zum Start teleportiert: ${plan.label}`,
      tone: 'info',
      durationMs: 2200,
    });
    return true;
  };

  // Nebenjobs im freien Spiel: Taxi "Nachtfahrt" + Kiezpakete (Priorität Mission > Laden > Taxi).
  extras = new Extras({
    scene: renderer.scene,
    bus,
    input,
    audio,
    player,
    vehicles: vehicles.manager,
    save,
    world,
    minimap: ui.hud.minimap,
    root: ui.hud.root,
    lowQuality: device.mobile || renderer.preset.name === 'low',
    isMissionActive: () => missions?.getDebugState().activeId !== null,
    isNearMissionStart: () => {
      const state = missions?.getDebugState();
      if (!state || state.activeId !== null) return false;
      const px = vehicles.manager.active && !vehicles.manager.active.physics.destroyed
        ? vehicles.manager.active.physics.x
        : player.controller.position.x;
      const pz = vehicles.manager.active && !vehicles.manager.active.physics.destroyed
        ? vehicles.manager.active.physics.z
        : player.controller.position.z;
      for (const start of Object.values(state.starts)) {
        if (start && Math.hypot(px - start.x, pz - start.z) <= 8) return true;
      }
      return false;
    },
    isShopBusy: () =>
      (shops !== null && (shops.isPanelOpen || shops.nearShop !== null)) ||
      autohaus?.isPanelOpen === true ||
      interiors?.isBusy === true,
  });

  // Marker der alten und neuen Nebenjobs gemeinsam auf Minimap/Karte anzeigen.
  let legacyJobMarkers: { x: number; z: number; color: string; label: string }[] = [];
  let jobs2Markers: Jobs2MapMarker[] = [];
  let shiftMarkers: ShiftSystemMapMarker[] = [];
  const sideMissionMarkers = sideMissionMapMarkers().map((marker) => ({
    x: marker.x,
    z: marker.z,
    color: marker.color,
    label: marker.title,
  }));
  const streetJobMarkers = streetJobMapMarkers().map((marker) => ({
    x: marker.x,
    z: marker.z,
    color: marker.color,
    label: marker.title,
  }));
  const refreshJobMarkers = (): void => {
    ui?.setJobMarkers([
      ...legacyJobMarkers,
      ...jobs2Markers,
      ...shiftMarkers,
      ...sideMissionMarkers,
      ...streetJobMarkers,
      ...(races?.getMapMarkers() ?? []),
      // Industriegebiet Ost (v8.8): eigener Kartenfilter „Industrie“.
      ...INDUSTRY_MAP_MARKERS.map((m) => ({
        x: m.x,
        z: m.z,
        color: m.color,
        label: m.label,
        category: m.category,
        icon: m.icon,
        sublabel: m.sublabel,
      })),
      // Umland (ab v9.8): eigener Kartenfilter „Umland“.
      ...countrysideMapMarkers().map((m) => ({
        x: m.x,
        z: m.z,
        color: m.color,
        label: m.label,
        category: m.category,
        icon: m.icon,
        sublabel: m.sublabel,
      })),
      // Wasser-Spielteil (ab v9.11): Bootsverleih, Stege, Tauchstelle.
      ...WATERPLAY_MAP_MARKERS.map((m) => ({
        x: m.x,
        z: m.z,
        color: m.color,
        label: m.label,
        category: m.category,
        icon: m.icon,
        sublabel: m.sublabel,
      })),
    ]);
  };
  refreshJobMarkers();

  // Nebenjobs, Straßenrennen und Heist "Neon-Bank" (ab v2.6): Marker, Handy-Start, Belohnung.
  jobs = new JobsSystem({
    scene: renderer.scene,
    bus,
    input,
    world,
    player,
    vehicles: vehicles.manager,
    police,
    save,
    root: appElement,
    getHours: () => dayState.timeHours,
    isMissionActive: () => storyOrMissionActive(),
    isNearMissionStart: () => {
      const state = missions?.getDebugState();
      if (!state || state.activeId !== null) return false;
      const active = vehicles.manager.active;
      const px = active && !active.physics.destroyed ? active.physics.x : player.controller.position.x;
      const pz = active && !active.physics.destroyed ? active.physics.z : player.controller.position.z;
      for (const start of Object.values(state.starts)) {
        if (start && Math.hypot(px - start.x, pz - start.z) <= 8) return true;
      }
      return false;
    },
    isShopBusy: () =>
      (shops !== null && (shops.isPanelOpen || shops.nearShop !== null)) ||
      autohaus?.isPanelOpen === true ||
      interiors?.isBusy === true,
    isOtherJobActive: () => jobs2?.isActive === true || shifts?.isActive === true,
    onPhoneRefresh: () => ui?.phoneUi?.refresh(),
    onMapMarkers: (markers) => {
      legacyJobMarkers = [...markers];
      refreshJobMarkers();
    },
    onMapTarget: (x, z, active, color) => ui?.setJobTarget(x, z, active, color),
  });

  // Nebenjobs Runde 2 (ab v4.0): Fahrdienst, Rettungsdienst, Feuerwehr, Fischer.
  jobs2 = new Jobs2System({
    scene: renderer.scene,
    bus,
    input,
    world,
    player,
    vehicles: vehicles.manager,
    police,
    save,
    emergency,
    root: appElement,
    isMissionActive: () => storyOrMissionActive() || races?.isActive() === true,
    isNearMissionStart: () => {
      const state = missions?.getDebugState();
      if (!state || state.activeId !== null) return false;
      const active = vehicles.manager.active;
      const px = active && !active.physics.destroyed ? active.physics.x : player.controller.position.x;
      const pz = active && !active.physics.destroyed ? active.physics.z : player.controller.position.z;
      for (const start of Object.values(state.starts)) {
        if (start && Math.hypot(px - start.x, pz - start.z) <= 8) return true;
      }
      return false;
    },
    isShopBusy: () =>
      (shops !== null && (shops.isPanelOpen || shops.nearShop !== null)) ||
      autohaus?.isPanelOpen === true ||
      interiors?.isBusy === true,
    isOtherJobActive: () => jobs?.getDebugState().activeId !== null || shifts?.isActive === true,
    onPhoneRefresh: () => ui?.phoneUi?.refresh(),
    onMapMarkers: (markers) => {
      jobs2Markers = [...markers];
      refreshJobMarkers();
    },
    onMapTarget: (x, z, active, color) => ui?.setJobTarget(x, z, active, color),
  });

  // Schicht-Jobs (ab v6.2): Taxi, Busfahrer, Kurier, Müllabfuhr und Abschleppdienst.
  shifts = new ShiftsSystem({
    scene: renderer.scene,
    bus,
    input,
    world,
    player,
    vehicles: vehicles.manager,
    police,
    save,
    root: appElement,
    isMissionActive: () => storyOrMissionActive() || races?.isActive() === true,
    isStoryActive: () =>
      storyMissions?.isActive() === true ||
      story?.isStoryActive() === true ||
      landStory?.isActive() === true ||
      sideMissions?.isActive() === true ||
      races?.isActive() === true,
    isNearMissionStart: () => {
      const state = missions?.getDebugState();
      if (!state || state.activeId !== null) return false;
      const active = vehicles.manager.active;
      const px = active && !active.physics.destroyed ? active.physics.x : player.controller.position.x;
      const pz = active && !active.physics.destroyed ? active.physics.z : player.controller.position.z;
      for (const start of Object.values(state.starts)) {
        if (start && Math.hypot(px - start.x, pz - start.z) <= 8) return true;
      }
      return false;
    },
    isShopBusy: () =>
      (shops !== null && (shops.isPanelOpen || shops.nearShop !== null)) ||
      autohaus?.isPanelOpen === true ||
      interiors?.isBusy === true,
    isOtherJobActive: () =>
      jobs?.getDebugState().activeId !== null ||
      jobs2?.isActive === true ||
      sideMissions?.isActive() === true,
    onPhoneRefresh: () => ui?.phoneUi?.refresh(),
    onMapMarkers: (markers) => {
      shiftMarkers = [...markers];
      refreshJobMarkers();
    },
    onMapTarget: (x, z, active, color) => ui?.setJobTarget(x, z, active, color),
  });

  // Industriegebiet Ost (v8.8): Fabrik, Lagerhallen, Containerhof, Tanklager, Schrottplatz,
  // eigene Jobs (Schichtarbeiter, Container-Überfall, Gabelstapler-Aufgabe) und Leben.
  industry = new IndustrySystem({
    scene: renderer.scene,
    bus,
    input,
    world,
    player,
    vehicles: vehicles.manager,
    save,
    root: appElement,
    getDay: () => currentDay(),
    getHours: () => hours,
    getPreset: () => renderer.preset.name,
    getNightFactor: () => dayState.nightFactor,
    isMissionActive: () => storyOrMissionActive() || races?.isActive() === true,
    isStoryActive: () =>
      storyMissions?.isActive() === true ||
      story?.isStoryActive() === true ||
      landStory?.isActive() === true ||
      sideMissions?.isActive() === true ||
      races?.isActive() === true,
    isNearMissionStart: () => {
      const state = missions?.getDebugState();
      if (!state || state.activeId !== null) return false;
      const active = vehicles.manager.active;
      const px = active && !active.physics.destroyed ? active.physics.x : player.controller.position.x;
      const pz = active && !active.physics.destroyed ? active.physics.z : player.controller.position.z;
      for (const start of Object.values(state.starts)) {
        if (start && Math.hypot(px - start.x, pz - start.z) <= 8) return true;
      }
      return false;
    },
    isShopBusy: () =>
      (shops !== null && (shops.isPanelOpen || shops.nearShop !== null)) ||
      autohaus?.isPanelOpen === true ||
      interiors?.isBusy === true,
    isOtherJobActive: () =>
      jobs?.getDebugState().activeId !== null ||
      jobs2?.isActive === true ||
      shifts?.isActive === true ||
      sideMissions?.isActive() === true,
    isInteractionBlocked: () =>
      ui?.isPaused === true ||
      ui?.menus.isOpen() === true ||
      photoMode?.active === true ||
      shops?.isPanelOpen === true ||
      shops?.nearShop !== null ||
      autohaus?.isPanelOpen === true ||
      interiors?.isBusy === true ||
      fence?.isPanelOpen === true ||
      leisure?.isPanelOpen === true,
    onAlarmHeat: (heat) => {
      police.wantedSystem.addHeat(heat, 'Container-Überfall im Industriegebiet Ost');
    },
    onPhoneRefresh: () => ui?.phoneUi?.refresh(),
  });

  // Fußgänger-NPCs in Neon Bay: Figuren, Dialoge, Reaktionen, Tipps (Client, additiv).
  npcs = new NpcSystem({
    scene: renderer.scene,
    root: appElement,
    world,
    input,
    bus,
    save,
    getContext: () => {
      const active = vehicles.manager.active;
      const onFoot = !active || active.physics.destroyed;
      const pos = player.controller.position;
      return {
        playerX: onFoot ? pos.x : active.physics.x,
        playerZ: onFoot ? pos.z : active.physics.z,
        onFoot,
        // Waffe im Anschlag/Feuer erschreckt Fußgänger (bloßes Tragen am Gürtel nicht).
        weaponDrawn: player.combat.weaponId !== 'fists' && (input.isDown('aim') || input.isDown('fire')),
        vehicleX: active ? active.physics.x : 0,
        vehicleZ: active ? active.physics.z : 0,
        vehicleSpeed: active && !active.physics.destroyed ? active.physics.speed : 0,
        hours: dayState.timeHours,
      };
    },
    isInteractionBlocked: () =>
      shops?.isPanelOpen === true ||
      shops?.nearShop !== null ||
      autohaus?.isPanelOpen === true ||
      interiors?.isPanelOpen === true ||
      interiors?.isBusy === true ||
      fence?.isPanelOpen === true ||
      leisure?.isPanelOpen === true,
    isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
    isTouch: () => ui?.isTouchVisible === true,
    onDialogueChange: (open) => ui?.setDialogueBlocking(open),
    llm: npcLlm ?? undefined,
    playNpcVoice: (npc) => {
      const voiceId = voiceProfileForNpc(npc);
      if (voiceId) playVoiceProfile(voiceId);
    },
    getHours: () => hours,
    getWantedLevel: () => save.state.wanted.level,
  });
  void npcs.loadModels();

  // Kurze Straßengespräche mit Fußgängern (v8.0): F oder Reden-Knopf antippen.
  streetTalk = new StreetTalkSystem({
    root: appElement,
    pedestrians: traffic.pedestrians,
    getContext: () => {
      const active = vehicles.manager.active;
      const onFoot = !active || active.physics.destroyed;
      const pos = player.controller.position;
      return {
        x: onFoot ? pos.x : active.physics.x,
        z: onFoot ? pos.z : active.physics.z,
        onFoot,
        hours: dayState.timeHours,
      };
    },
    isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
    isBlocked: () =>
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      interiors?.isPanelOpen === true ||
      interiors?.isBusy === true ||
      interiors?.isDialogueOpen === true ||
      npcs?.isDialogueOpen === true ||
      fence?.isPanelOpen === true,
    isTouch: () => ui?.isTouchVisible === true,
    onDialogueChange: (open) => {
      ui?.setDialogueBlocking(open);
      if (open) {
        const statState = save.state.stats;
        save.updateStats({ pedestrianTalks: statState.pedestrianTalks + 1 });
      }
    },
  });

  // Stadtleben (v3.1): Zufallsereignisse, Stunt-Rampen, 20 versteckte Pakete.
  citylife = new CityLifeSystem({
    scene: renderer.scene,
    root: appElement,
    bus,
    input,
    audio,
    player,
    vehicles: vehicles.manager,
    police,
    save,
    world,
    getPlayerInside: () => ({ inside: interiors?.isInside === true, interiorId: interiors?.insideId ?? null }),
    getInteriorScene: () => (interiors?.isInside ? interiors.activeScene : null),
    getDay: () => Math.floor(elapsedSeconds / 1200) + 1,
    isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
    isMissionActive: () => missions?.getDebugState().activeId !== null,
    setTimeScale: (scale) => {
      loop.timeScale = scale;
    },
    lowQuality: device.mobile || renderer.preset.name === 'low',
    onMapMarkers: (markers) =>
      ui?.setCityLifeMarkers([
        ...markers,
        {
          x: HEHLER_LOCATION.markerX,
          z: HEHLER_LOCATION.markerZ,
          color: HEHLER_LOCATION.color,
          label: HEHLER_LOCATION.shortLabel,
        },
      ]),
    onMapTarget: (x, z, active, color) => ui?.setCityLifeTarget(x, z, active, color),
  });

  // Straßenleben (v4.6): Marktstände, Café-Tische, Straßenmusiker, Zeitungsverkäufer,
  // Hunde an der Leine und Pendler mit Alltagsrouten – leichtgewichtig je Grafikstufe.
  streetlife = new StreetLifeSystem({
    scene: renderer.scene,
    getGroundHeight: (x, z) => world.getGroundHeight(x, z),
    getFocus: () => {
      const active = vehicles.manager.active;
      if (active && !active.physics.destroyed) return { x: active.physics.x, z: active.physics.z };
      const pos = player.controller.position;
      return { x: pos.x, z: pos.z };
    },
    getHours: () => dayState.timeHours,
    getPreset: () => renderer.preset.name,
  });

  // Tiere in der Stadt (v10.7): Tauben, Möwen, Taubenschwärme, Hunde an der Leine,
  // Katzen und Ratten. Instancing, feste Pools, Anzahl/Sichtweite je Grafikstufe.
  animals = new AnimalSystem({
    scene: renderer.scene,
    bus,
    getGroundHeight: (x, z) => world.getGroundHeight(x, z),
    getFocus: () => {
      const active = vehicles.manager.active;
      if (active && !active.physics.destroyed) return { x: active.physics.x, z: active.physics.z };
      const pos = player.controller.position;
      return { x: pos.x, z: pos.z };
    },
    getPreset: () => renderer.preset.name,
    getPlayer: () => {
      const active = vehicles.manager.active;
      if (active && !active.physics.destroyed) {
        return { x: active.physics.x, z: active.physics.z, onFoot: false };
      }
      const p = player.controller.position;
      const onFoot = !(interiors?.isInside || train?.isRiding);
      return { x: p.x, z: p.z, onFoot };
    },
    getCars: () => traffic?.getCarList() ?? [],
    getPlayerCar: () => {
      const active = vehicles.manager.active;
      if (!active || active.physics.destroyed) return null;
      const p = active.physics;
      return { x: p.x, z: p.z, speed: p.speed };
    },
  });

  // Kartenmarker/-ziel von Banden und Heists teilen sich die bestehende Karten-Ebene.
  let gangMapMarkers: readonly GangMapMarker[] = [];
  let heistMapMarkers: readonly HeistMapMarker[] = [];
  let gangMapTarget: { x: number; z: number; color?: string } | null = null;
  let heistMapTarget: { x: number; z: number; color?: string } | null = null;
  const pushSharedMarkers = (): void => {
    ui?.setGangMarkers([...gangMapMarkers, ...heistMapMarkers]);
  };
  const pushSharedTarget = (): void => {
    const target = heistMapTarget ?? gangMapTarget;
    if (target) ui?.setGangTarget(target.x, target.z, true, target.color);
    else ui?.setGangTarget(0, 0, false);
  };

  // Banden & Reviere (v4.5): 3 Straßengangs, Revierkämpfe, Respekt, Einnahmen, Aufträge.
  gangs = new GangsSystem({
    scene: renderer.scene,
    root: appElement,
    bus,
    input,
    audio,
    player,
    vehicles: vehicles.manager,
    police,
    save,
    world,
    getPlayTimeSec: () => elapsedSeconds,
    isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
    isInside: () => interiors?.isInside === true,
    isBusy: () =>
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      interiors?.isPanelOpen === true ||
      interiors?.isDialogueOpen === true ||
      npcs?.isDialogueOpen === true ||
      streetTalk?.isOpen === true ||
      ui?.arePhoneOpen() === true ||
      fence?.isPanelOpen === true ||
      leisure?.isPanelOpen === true,
    lowQuality: device.mobile || renderer.preset.name === 'low',
    onMapTerritories: (zones) => ui?.setGangTerritories(zones),
    onMapMarkers: (markers) => {
      gangMapMarkers = markers;
      pushSharedMarkers();
    },
    onMapTarget: (x, z, active, color) => {
      gangMapTarget = active ? { x, z, color } : null;
      pushSharedTarget();
    },
    onPhoneRefresh: () => ui?.phoneUi?.refresh(),
  });

  // Militärfahrzeuge (v3.4): Militaria-Bunker, Panzer, Kampfhubschrauber, Jeep, LKW.
  military = new MilitarySystem({
    scene: renderer.scene,
    root: appElement,
    input,
    bus,
    save,
    audio,
    vfx: renderer.vfx,
    world,
    player,
    vehicles: vehicles.manager,
    camera: vehicles.camera,
    police,
    traffic,
    groundHeight: (x, z) => world.getGroundHeight(x, z),
    isInside: () => interiors?.isInside === true,
    isTouch: () => ui?.isTouchVisible === true,
    isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
    onCameraBlend: () => {
      cameraBlendPending = true;
    },
    qualityScale: () => {
      const name = renderer.preset.name;
      return name === 'low' ? 0.55 : name === 'medium' ? 0.8 : name === 'ultra' ? 1.25 : 1;
    },
    lowQuality: device.mobile || renderer.preset.name === 'low',
  });

  // Weihnachts-Update (v3.6): Markt, Geschenke/Glöckchen, Lieferung, Schnee & Lichter.
  // Feste sind saisonal → eigener JS-Block, der erst nach „spielbar“ geladen wird (v7.0).
  const initChristmas = async (): Promise<void> => {
    const { ChristmasSystem } = await import('./christmas/ChristmasSystem');
    christmas = new ChristmasSystem({
    root: appElement,
    bus,
    input,
    audio,
    player,
    vehicles: vehicles.manager,
    save,
    world,
    preset: renderer.preset.name,
    enabled: christmasMode,
    lowQuality: device.mobile || renderer.preset.name === 'low',
    isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
    isInside: () => interiors?.isInside === true,
    isBusy: () =>
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      interiors?.isPanelOpen === true ||
      interiors?.isDialogueOpen === true ||
      npcs?.isDialogueOpen === true ||
      streetTalk?.isOpen === true ||
      fence?.isPanelOpen === true ||
      leisure?.isPanelOpen === true,
    isMissionActive: () => missions?.getDebugState().activeId !== null,
    onDialogueBlocking: (open) => ui?.setDialogueBlocking(open),
    onMapMarkers: (markers) => ui?.setChristmasMarkers(markers),
    onMapTarget: (x, z, active, color) => ui?.setChristmasTarget(x, z, active, color),
    onOutfitUnlocked: () => {
      ui?.phoneUi?.refresh();
    },
    getFestivalMode: () => save.state.settings.festivalMode ?? 'auto',
    onPhoneRefresh: () => ui?.phoneUi?.refresh(),
    });
  };

  // Jahreszeit-Feste (v9.1): Frühlingsfest, Sommerfest, Erntedank, Lichterfest, Karneval.
  // Eigener JS-Block, der erst nach „spielbar“ geladen wird (v7.0).
  const initFestivalYear = async (): Promise<void> => {
    const { FestivalYearSystem: FestivalYearRuntime } = await import('./festivals/FestivalYearSystem');
    festivalYear = new FestivalYearRuntime({
      root: appElement,
      bus,
      input,
      audio,
      player,
      vehicles: vehicles.manager,
      save,
      world,
      preset: renderer.preset.name,
      lowQuality: device.mobile || renderer.preset.name === 'low',
      isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
      isInside: () => interiors?.isInside === true,
      isBusy: () =>
        ui?.arePhoneOpen() === true ||
        shops?.isPanelOpen === true ||
        autohaus?.isPanelOpen === true ||
        interiors?.isPanelOpen === true ||
        interiors?.isDialogueOpen === true ||
        npcs?.isDialogueOpen === true ||
        streetTalk?.isOpen === true ||
        fence?.isPanelOpen === true ||
        leisure?.isPanelOpen === true ||
        christmas?.isDialogueOpen === true,
      getDay: () => currentDay(),
      getHours: () => dayState.timeHours,
      getNightFactor: () => renderer.dayState.nightFactor,
      onPhoneRefresh: () => ui?.phoneUi?.refresh(),
      onContestWin: (festivalId, timeLeftSec, timeLimitSec) =>
        tournaments?.recordFestivalContest(festivalId, timeLeftSec, timeLimitSec),
    });
  };

  // Turniere & Ligen (v9.6): Renn-Meisterschaft, Schießwettbewerb, Angel-Turnier, Fest-Jahreswertung.
  // Eigener JS-Block, der erst nach „spielbar“ geladen wird.
  const initTournaments = async (): Promise<void> => {
    const { TournamentSystem: TournamentSystemRuntime } = await import('./tournaments/TournamentSystem');
    tournaments = new TournamentSystemRuntime({
      bus,
      save,
      getDay: () => currentDay(),
      getHours: () => dayState.timeHours,
      onCashReward: (label, amount) => {
        if (!Number.isFinite(amount) || amount <= 0) return;
        player.controller.addCash(amount);
        save.updatePlayer({ cash: player.controller.cash });
        bus.emit('onCashTransaction', { label, amount, kind: 'reward' });
      },
      onPhoneRefresh: () => ui?.phoneUi?.refresh(),
      onStartRaceRound: (trackId, rivals) => races?.startChampionshipRace(trackId, rivals) ?? false,
    });
    ui?.setTournamentMarkers(tournaments.getMapMarkers());
  };

  // Erfolge: leitet sich aus Save-Werten und vorhandenen Events ab, meldet einmalig per Toast.
  achievements = new AchievementManager({
    save,
    bus,
    onUnlock: () => audio.playPickup(),
    // Hinweise oben zeigt die Karriere (30 Erfolge); alte 12 Erfolge bleiben still im Spielstand.
    announce: false,
  });

  // Karriere (ab v6.0): 30 Erfolge in Gruppen, Fortschritt, Zähler und Statistik-Seite.
  career = new CareerSystem({
    save,
    bus,
    onUnlock: (view) => {
      ui?.hud.showCareerHint(view.title, `${view.description} · ${view.progressText}`);
      audio.playPickup();
    },
  });

  // Sammlungen & Foto-Aufträge (ab v6.1): 60 Objekte, 12 Foto-Motive, HUD-Zähler, Album, Sammelansicht.
  // Eigener JS-Block, der erst nach „spielbar“ geladen wird (v7.0).
  const initCollections = async (): Promise<void> => {
    const { CollectionsSystem } = await import('./collections/CollectionsSystem');
    collections = new CollectionsSystem({
    scene: renderer.scene,
    root: appElement,
    bus,
    input,
    audio,
    player,
    vehicles: vehicles.manager,
    save,
    world,
    getPlayerInside: () => ({ inside: interiors?.isInside === true, interiorId: interiors?.insideId ?? null }),
    getInteriorScene: () => (interiors?.isInside ? interiors.activeScene : null),
    getHours: () => hours,
    isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
    isBlocked: () =>
      ui?.isPlaying !== true ||
      ui?.arePhoneOpen() === true ||
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      interiors?.isPanelOpen === true ||
      interiors?.isDialogueOpen === true ||
      npcs?.isDialogueOpen === true ||
      streetTalk?.isOpen === true ||
      flightSchool?.isPanelOpen === true ||
      business?.isPanelOpen === true ||
      minigames?.isOpen === true ||
      military?.isPanelOpen === true ||
      fence?.isPanelOpen === true ||
      leisure?.isPanelOpen === true ||
      photoMode?.active === true,
    lowQuality: device.mobile || renderer.preset.name === 'low',
    addCash: (delta, label) => {
      if (!Number.isFinite(delta) || delta === 0) return;
      player.controller.addCash(delta);
      save.updatePlayer({ cash: player.controller.cash });
      bus.emit('onCashTransaction', { label, amount: delta, kind: 'reward' });
    },
    });
  };

  // Hehlerwerkstatt (ab v6.7): Hinterhof Eisenkai, Autos, Waren, Schwarzmarkt.
  fence = new FenceSystem({
    scene: renderer.scene,
    root: appElement,
    bus,
    input,
    audio,
    player,
    vehicles: vehicles.manager,
    save,
    world,
    getDay: () => Math.floor(elapsedSeconds / 1200) + 1,
    getWantedLevel: () => police.wantedSystem.level,
    isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
    isBlocked: () =>
      ui?.isPlaying !== true ||
      ui?.arePhoneOpen() === true ||
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      interiors?.isPanelOpen === true ||
      interiors?.isDialogueOpen === true ||
      npcs?.isDialogueOpen === true ||
      streetTalk?.isOpen === true ||
      flightSchool?.isPanelOpen === true ||
      business?.isPanelOpen === true ||
      minigames?.isOpen === true ||
      military?.isPanelOpen === true ||
      photoMode?.active === true,
    isInside: () => interiors?.isInside === true,
    isStoryActive: () => storyMissions?.isActive() === true || story?.isStoryActive() === true,
    lowQuality: device.mobile || renderer.preset.name === 'low',
    addCash: (delta, label) => {
      if (!Number.isFinite(delta) || delta === 0) return;
      player.controller.addCash(delta);
      save.updatePlayer({ cash: player.controller.cash });
      bus.emit('onCashTransaction', { label, amount: delta, kind: 'reward' });
    },
    onDialogueBlocking: (open) => ui?.setDialogueBlocking(open),
    onOfferEffect: (id: OfferId) => {
      if (id === 'fakePapers') {
        const wanted = police.wantedSystem;
        const nextHeat = Math.max(0, wanted.heat - 40);
        police.wantedAdapter.load({ heat: nextHeat, cooldownAt: nextHeat > 0 ? wanted.time + 20 : 0 });
        return `Fahndung gesenkt (Hitze ${Math.round(wanted.heat)}/100)`;
      }
      if (id === 'spareTires') {
        let repaired = 0;
        for (const entry of vehicles.manager.vehicles) {
          if ((entry.physics.tireMask & 15) === 0) continue;
          entry.physics.tireMask = 0;
          entry.rig.setFlatTires(0);
          repaired += 1;
        }
        return repaired > 0 ? `${repaired} Fahrzeug(e) mit frischen Reifen` : 'Alle Reifen sind heil';
      }
      return null;
    },
    getFlatTireCount: () => {
      let count = 0;
      for (const entry of vehicles.manager.vehicles) {
        if ((entry.physics.tireMask & 15) !== 0) count += 1;
      }
      return count;
    },
    reportPoliceSale: () => {
      police.wantedSystem.addHeat(SALE_RISK_HEAT, 'Hehlerverkauf – Polizeimeldung');
    },
    onPhoneRefresh: () => ui?.phoneUi?.refresh(),
  });

  // Raubüberfälle mit Planung (v7.4): Juwelier, Kronenbank, Geldtransporter.
  heists = new HeistsSystem({
    scene: renderer.scene,
    root: appElement,
    bus,
    input,
    audio,
    player,
    vehicles: vehicles.manager,
    police,
    save,
    world,
    getPlayTimeSec: () => elapsedSeconds,
    getDay: () => Math.floor(elapsedSeconds / 1200) + 1,
    isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
    isInside: () => interiors?.isInside === true,
    isBusy: () =>
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      interiors?.isPanelOpen === true ||
      interiors?.isDialogueOpen === true ||
      npcs?.isDialogueOpen === true ||
      streetTalk?.isOpen === true ||
      ui?.arePhoneOpen() === true ||
      fence?.isPanelOpen === true ||
      leisure?.isPanelOpen === true,
    isMissionActive: () => storyOrMissionActive(),
    lowQuality: device.mobile || renderer.preset.name === 'low',
    onMapMarkers: (markers) => {
      heistMapMarkers = markers;
      pushSharedMarkers();
    },
    onMapTarget: (x, z, active, color) => {
      heistMapTarget = active ? { x, z, color } : null;
      pushSharedTarget();
    },
    onCompleted: (_id, result) => {
      markDaily('heistTableKnown');
      if (result.clean) dailyRecord('heistClean', 1);
    },
    onPhoneRefresh: () => ui?.phoneUi?.refresh(),
  });

  // Auktionshaus am Hafenkai (v7.5): begehbare Halle, 6 Gebrauchtwagen alle 3 Spieltage, 3 KI-Bieter.
  auction = new AuctionSystem({
    scene: renderer.scene,
    root: appElement,
    bus,
    input,
    audio,
    player,
    vehicles: vehicles.manager,
    save,
    world,
    getDay: () => Math.floor(elapsedSeconds / 1200) + 1,
    getCash: () => player.controller.cash,
    addCash: (delta, label) => {
      if (!Number.isFinite(delta) || delta === 0) return;
      player.controller.addCash(delta);
      save.updatePlayer({ cash: player.controller.cash });
      bus.emit('onCashTransaction', { label, amount: delta, kind: delta > 0 ? 'reward' : 'purchase' });
    },
    isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true,
    isBlocked: () =>
      ui?.isPlaying !== true ||
      ui?.arePhoneOpen() === true ||
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      interiors?.isPanelOpen === true ||
      interiors?.isDialogueOpen === true ||
      npcs?.isDialogueOpen === true ||
      streetTalk?.isOpen === true ||
      flightSchool?.isPanelOpen === true ||
      business?.isPanelOpen === true ||
      minigames?.isOpen === true ||
      military?.isPanelOpen === true ||
      fence?.isPanelOpen === true ||
      leisure?.isPanelOpen === true ||
      workshopBusiness?.isPanelOpen === true ||
      photoMode?.active === true,
    isInside: () => interiors?.isInside === true,
    isStoryActive: () => storyMissions?.isActive() === true || story?.isStoryActive() === true,
    lowQuality: device.mobile || renderer.preset.name === 'low',
    onDialogueBlocking: (open) => ui?.setDialogueBlocking(open),
    onPhoneRefresh: () => ui?.phoneUi?.refresh(),
  });

  // Werkstatt als eigener Betrieb (v7.5): kaufen, ausbauen, Angestellter, Reparatur/Tuning/Lack.
  workshopBusiness = new WorkshopBusinessSystem({
    root: appElement,
    bus,
    input,
    audio,
    player,
    vehicles: vehicles.manager,
    save,
    getDay: () => Math.floor(elapsedSeconds / 1200) + 1,
    getCash: () => player.controller.cash,
    addCash: (delta, label) => {
      if (!Number.isFinite(delta) || delta === 0) return;
      const scale = delta > 0 ? getEndingEffects(save.state.story.ending).incomeScale : 1;
      const amount = delta > 0 ? Math.round(delta * scale) : delta;
      player.controller.addCash(amount);
      save.updatePlayer({ cash: player.controller.cash });
      bus.emit('onCashTransaction', { label, amount, kind: delta > 0 ? 'reward' : 'purchase' });
    },
    isPaused: () => ui?.isPaused === true || ui?.menus.isOpen() === true || photoMode?.active === true,
    isBlocked: () =>
      ui?.isPlaying !== true ||
      ui?.arePhoneOpen() === true ||
      shops?.isPanelOpen === true ||
      autohaus?.isPanelOpen === true ||
      interiors?.isPanelOpen === true ||
      interiors?.isDialogueOpen === true ||
      npcs?.isDialogueOpen === true ||
      streetTalk?.isOpen === true ||
      flightSchool?.isPanelOpen === true ||
      business?.isPanelOpen === true ||
      minigames?.isOpen === true ||
      military?.isPanelOpen === true ||
      fence?.isPanelOpen === true ||
      leisure?.isPanelOpen === true ||
      auction?.isPanelOpen === true,
    onOpenChange: (open) => ui?.setDialogueBlocking(open),
  });

  // ---------------------------------------------------------------- Geheimcodes & Fotomodus-Eingabe

  let lastCheat: CheatId | null = null;

  const notifyCheat = (text: string, tone: 'success' | 'warning' = 'success'): void => {
    bus.emit('onNotification', { text, tone, durationMs: 2400 });
  };

  const pickCheatVehicle = () => {
    const active = vehicles.manager.active;
    if (active) return active;
    const starter = vehicles.manager.vehicles.find((entry) => entry.physics.spec.id === 'kestrel240');
    if (starter) return starter;
    return vehicles.manager.vehicles.find((entry) => !entry.physics.destroyed) ?? null;
  };

  const applyCheat = (def: CheatDef): boolean => {
    switch (def.id) {
      case 'GELD': {
        player.controller.addCash(1000);
        save.updatePlayer({ cash: player.controller.cash });
        bus.emit('onCashTransaction', { label: 'Geheimcode GELD', amount: 1000, kind: 'reward' });
        notifyCheat('Geheimcode aktiv: +1000 $');
        return true;
      }
      case 'STERNE': {
        // Über den Adapter: setzt Hitze/Sterne zurück und sendet onWantedChange (HUD, Save).
        police.wantedAdapter.load({ heat: 0, cooldownAt: 0 });
        notifyCheat('Geheimcode aktiv: Fahndung gelöscht');
        return true;
      }
      case 'REGEN': {
        renderer.weather.setWeather('rain', { immediate: true });
        applyWeatherState(renderer.stepWeather(0));
        persistWeather();
        notifyCheat('Geheimcode aktiv: Regen');
        return true;
      }
      case 'SONNE': {
        renderer.weather.setWeather('clear', { immediate: true });
        applyWeatherState(renderer.stepWeather(0));
        persistWeather();
        notifyCheat('Geheimcode aktiv: Sonne');
        return true;
      }
      case 'ZEIT': {
        setTimeOfDay(hours + 6, false);
        save.updateTime({ hours: dayState.timeHours, day: Math.floor(elapsedSeconds / 1200) + 1 });
        notifyCheat('Geheimcode aktiv: +6 Stunden');
        return true;
      }
      case 'REPARATUR': {
        const target = pickCheatVehicle();
        if (!target) {
          notifyCheat('Kein Fahrzeug in der Nähe.', 'warning');
          return false;
        }
        const p = target.physics;
        p.health = p.spec.maxHealth;
        p.destroyed = false;
        p.nitro = 1;
        target.explodedHandled = false;
        notifyCheat(`Geheimcode aktiv: ${p.spec.name} repariert`);
        return true;
      }
      case 'NITRO': {
        const target = pickCheatVehicle();
        if (!target) {
          notifyCheat('Kein Fahrzeug in der Nähe.', 'warning');
          return false;
        }
        target.physics.nitro = 1;
        notifyCheat('Geheimcode aktiv: Nitro voll');
        return true;
      }
      default:
        return false;
    }
  };

  const triggerCheat = (def: CheatDef): void => {
    lastCheat = def.id;
    const ok = applyCheat(def);
    if (ok) audio.playPickup();
  };

  const isTypingTarget = (): boolean => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  };

  const cheatDetector = new CheatDetector(() => {
    if (!ui || !ui.isPlaying || ui.isPaused || ui.menus.isOpen()) return true;
    if (photoMode?.active === true) return true;
    return isTypingTarget();
  });

  const onPhotoCheatKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'F10') {
      event.preventDefault();
      if (!photoMode) return;
      if (photoMode.active) {
        event.stopPropagation();
        cheatDetector.reset();
        photoMode.exit();
      } else if (!event.repeat && ui && ui.isPlaying && !ui.isPaused && !ui.menus.isOpen()) {
        cheatDetector.reset();
        photoMode.enter();
      }
      return;
    }
    if (photoMode?.active) {
      // ESC beendet nur den Fotomodus und darf nicht die Pause öffnen; P wird geschluckt.
      if (event.code === 'Escape' || event.code === 'KeyP') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat && event.code === 'Escape') {
          cheatDetector.reset();
          photoMode.exit();
        }
        return;
      }
      if (event.repeat) return;
      if (event.code === 'Equal' || event.code === 'NumpadAdd') {
        event.preventDefault();
        photoMode.zoom(-1);
      } else if (event.code === 'Minus' || event.code === 'NumpadSubtract') {
        event.preventDefault();
        photoMode.zoom(1);
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        photoMode.rotate(-60, 0);
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        photoMode.rotate(60, 0);
      } else if (event.code === 'ArrowUp') {
        event.preventDefault();
        photoMode.rotate(0, -40);
      } else if (event.code === 'ArrowDown') {
        event.preventDefault();
        photoMode.rotate(0, 40);
      }
      return;
    }
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const now = performance.now();
    const pStartsCheat = event.code === 'KeyP' && cheatDetector.isLeadingToCheat(event.key, now);
    const def = cheatDetector.feed(event.key, now);
    if (def) triggerCheat(def);
    if (pStartsCheat) {
      // P ist hier Teil eines Codes (REPARATUR) und darf nicht die Pause öffnen.
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };

  // Taste T: im Story-Modus direkt zum aktuellen Ziel teleportieren.
  const onTeleportKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== 'KeyT' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!ui || !ui.isPlaying || ui.isPaused || ui.menus.isOpen()) return;
    if (photoMode?.active === true || isTypingTarget()) return;
    if (!story?.isStoryActive()) return;
    event.preventDefault();
    teleportToStoryTarget();
  };
  window.addEventListener('keydown', onTeleportKeyDown);

  // Fotomodus-Ziehen/Wischen, Pinch-Zoom und Mausrad auf dem Canvas.
  const photoPointerDistance = (): number => {
    const pts = Array.from(photoPointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
  };
  const onPhotoPointerDown = (event: PointerEvent): void => {
    if (!photoMode?.active) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    photoPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (photoPointers.size === 1) {
      photoDragging = true;
      photoLastX = event.clientX;
      photoLastY = event.clientY;
    } else {
      photoDragging = false;
      photoPinchDistance = photoPointerDistance();
    }
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer-Capture ist optional.
    }
  };
  const onPhotoPointerMove = (event: PointerEvent): void => {
    if (!photoMode?.active) return;
    const last = photoPointers.get(event.pointerId);
    if (!last) return;
    last.x = event.clientX;
    last.y = event.clientY;
    if (photoPointers.size >= 2) {
      const dist = photoPointerDistance();
      if (photoPinchDistance > 0 && dist > 0) photoMode.zoomByFactor(dist / photoPinchDistance);
      photoPinchDistance = dist;
      return;
    }
    if (!photoDragging) return;
    const dx = event.clientX - photoLastX;
    const dy = event.clientY - photoLastY;
    photoLastX = event.clientX;
    photoLastY = event.clientY;
    if (dx !== 0 || dy !== 0) photoMode.rotate(dx, dy);
  };
  const onPhotoPointerUp = (event: PointerEvent): void => {
    if (!photoPointers.has(event.pointerId)) return;
    photoPointers.delete(event.pointerId);
    if (photoPointers.size === 0) {
      photoDragging = false;
      photoPinchDistance = 0;
    } else if (photoPointers.size === 1) {
      const remaining = Array.from(photoPointers.values())[0]!;
      photoDragging = true;
      photoLastX = remaining.x;
      photoLastY = remaining.y;
      photoPinchDistance = 0;
    } else {
      photoPinchDistance = photoPointerDistance();
    }
  };
  const onPhotoWheel = (event: WheelEvent): void => {
    if (!photoMode?.active) return;
    event.preventDefault();
    photoMode.zoom(Math.sign(event.deltaY));
  };
  window.addEventListener('keydown', onPhotoCheatKeyDown, { capture: true });
  canvas.addEventListener('pointerdown', onPhotoPointerDown);
  canvas.addEventListener('pointermove', onPhotoPointerMove);
  canvas.addEventListener('pointerup', onPhotoPointerUp);
  canvas.addEventListener('pointercancel', onPhotoPointerUp);
  canvas.addEventListener('lostpointercapture', onPhotoPointerUp);
  canvas.addEventListener('wheel', onPhotoWheel, { passive: false });

  const roundInput = (value: number): number => Math.round(value * 1000) / 1000;
  const readInputDebug = () => {
    const axes = input.getVirtualAxes();
    const driving = vehicles.manager.getDrivingInputState();
    return {
      joystickX: roundInput(axes.x),
      joystickY: roundInput(axes.y),
      steer: roundInput(driving.steer),
      throttle: roundInput(driving.throttle),
      brake: roundInput(driving.brake),
      forward: input.isDown('forward'),
      backward: input.isDown('backward'),
      left: input.isDown('left'),
      right: input.isDown('right'),
    };
  };

  // Kleine Debug-Schnittstelle für die Konsole (nur lesend/Steuerung, kein Spielzustand).
  ruralAmbience = new RuralAmbience(audio);

  (window as unknown as { __webgta?: unknown }).__webgta = {
    getInput: readInputDebug,
    // Waffen-/Ausrüstungs-Debug für Browser-Tests (v2.8).
    weapons: {
      state: () => ({
        ...player.combat.getHudState(),
        owned: [...save.state.weapons.owned],
        equipment: [...save.state.equipment.owned],
        upgrades: { ...save.state.equipment.upgrades },
        combo: player.combat.comboCount,
        throwCount: player.throwables.activeCount,
        fireZones: player.throwables.fireZoneCount,
        smokeZones: player.throwables.smokeZoneCount,
        driveByWeapon: canDriveByWeapon(player.combat.weaponId),
        driveByOwned: [...save.state.weapons.owned].filter((id) => canDriveByWeapon(id)),
        driveByReady: firstDriveByWeapon(save.state.weapons.owned),
        armor: player.controller.armor,
        firstPerson: player.camera.isFirstPerson,
        wheelOpen: player.weaponWheel.isOpen,
      }),
      equip: (id: WeaponId) => player.combat.equip(id),
      give: (id: WeaponId, reserve?: number) => {
        const owned = save.state.weapons.owned.includes(id)
          ? [...save.state.weapons.owned]
          : [...save.state.weapons.owned, id];
        save.updateWeapons({ owned });
        player.combat.setOwned(owned);
        const def = WEAPONS[id];
        if (def && def.kind !== 'melee') {
          const mag = def.kind === 'throwable' ? 0 : player.combat.effectiveMagazineSize(id);
          player.combat.setAmmo(id, mag, reserve ?? def.startReserve);
        }
        player.combat.equip(id);
      },
      openWheel: () => player.weaponWheel.openWheel(true),
      closeWheel: () => player.weaponWheel.closeWheel(),
      // Waffenkammer-Debug für Browser-Tests (v10.5).
      armory: {
        open: (shopMode = false) => {
          armory?.open(shopMode === true);
          return armory?.isOpen === true;
        },
        close: () => armory?.close(),
        isOpen: () => armory?.isOpen === true,
        state: () => ({
          slots: [...save.state.equipment.weaponSlots],
          upgrades: { ...save.state.equipment.upgrades },
          equipment: [...save.state.equipment.owned],
          owned: [...save.state.weapons.owned],
          armor: save.state.player.armor,
          cash: player.controller.cash,
        }),
      },
      range: {
        start: () => interiors?.debugStartRange() ?? false,
        state: () => interiors?.debugRangeState() ?? null,
      },
      driveBy: () => {
        const active = vehicles.manager.active;
        return {
          inVehicle: active !== null,
          vehicleAllowed: active ? canDriveByVehicle(active.physics.spec.category ?? null) : false,
          weaponId: player.combat.weaponId,
          weaponAllowed: canDriveByWeapon(player.combat.weaponId),
          smokeZones: player.throwables.smokeZoneCount,
        };
      },
      throwables: () => ({
        active: player.throwables.activeCount,
        fireZones: player.throwables.fireZoneCount,
        smokeZones: player.throwables.smokeZoneCount,
      }),
      // Debug: Rauchgranate an einer Stelle zünden (Browser-Test).
      smokeAt: (x: number, z: number) => player.throwables.smokeBlockedAt(x, z),
    },
    getState: () => ({
      phase: dayState.phase,
      hours: dayState.timeHours,
      preset: renderer.preset.name,
      presetLabel: renderer.preset.label,
      presetAuto: {
        auto: storedPreset === null,
        suggested: suggestedPreset,
        gpu: gpuRenderer,
      },
      graphics: renderer.graphicsState,
      fps: loop.fps,
      phaseLabel: dayState.phaseLabel,
      nightFactor: renderer.dayState.nightFactor,
      settings: {
        lookSensitivity: save.state.settings.lookSensitivity,
        carCameraDistance: save.state.settings.carCameraDistance,
        carView: save.state.settings.carView,
        carCameraMode: save.state.settings.carCameraMode,
        carCameraRecenter: save.state.settings.carCameraRecenter,
        invertY: save.state.settings.invertY,
        cameraShake: save.state.settings.cameraShake,
        motionBlur: save.state.settings.motionBlur !== false,
        christmasMode: save.state.settings.christmasMode,
        festivalMode: save.state.settings.festivalMode ?? 'auto',
      },
      christmas: christmas?.getDebugState() ?? null,
      festivalYear: festivalYear?.getDebugState() ?? null,
      tournaments: tournaments?.getDebugState() ?? null,
      races: races?.getDebugState() ?? null,
      weather: {
        kind: renderer.weather.state.kind,
        label: WEATHER_LABELS[renderer.weather.state.kind],
        season: renderer.weather.state.season,
        seasonLabel: SEASON_LABELS[renderer.weather.state.season],
        rain: Math.round(renderer.weather.state.rain * 1000) / 1000,
        wetness: Math.round(renderer.weather.state.wetness * 1000) / 1000,
        cloudiness: Math.round(renderer.weather.state.cloudiness * 1000) / 1000,
        groundSnow: Math.round(renderer.weather.state.groundSnow * 1000) / 1000,
        leaves: Math.round(renderer.weather.state.leaves * 1000) / 1000,
        visibility: Math.round(weatherVisibilityFactor(renderer.weather.state) * 1000) / 1000,
        auto: renderer.weather.state.auto,
        effects: save.state.settings.weatherEffects !== false,
      },
      textures: renderer.textures.textureCount,
      drawCalls: renderer.renderer.info.render.calls,
      triangles: renderer.renderer.info.render.triangles,
      vehicle: vehicles.getDebugState(),
      train: train?.getDebugState() ?? null,
      input: readInputDebug(),
      traffic: traffic.getDebugState(),
      world: world.getState(),
      police: police.getDebugState(),
      dailyPolice: dailyPolice?.getDebugState() ?? null,
      prison: prison?.getDebugState() ?? null,
      emergency: emergency?.getDebugState() ?? null,
      jobs2: jobs2?.getDebugState() ?? null,
      shifts: shifts?.getDebugState() ?? null,
      minigames: minigames?.getDebugState() ?? null,
      leisure: leisure?.getDebugState() ?? null,
      watersport: waterSport?.getDebugState() ?? null,
      businesses: business?.getDebugState() ?? null,
      career: career?.getDebugState() ?? null,
      collections: collections?.getDebugState() ?? null,
      fence: fence?.getDebugState() ?? null,
      rural: world.rural.getDebugState(),
      countryside: countryside?.getDebugState() ?? null,
      outskirts: world.outskirts.getDebugState(),
      viewpoints: viewpointSystem?.getDebugState() ?? null,
      survival: {
        health: player.controller.health,
        armor: player.controller.armor,
        oxygen: Math.round(player.controller.oxygen),
        medkits: player.controller.medkits,
        parachute: player.controller.parachuteDeployed,
        inWater: player.controller.inWater,
        dead: player.controller.dead,
      },
    }),
    trafficSystem: traffic,
    train,
    police,
    policeDaily: {
      state: () => dailyPolice?.getDebugState() ?? null,
      action: (action: Parameters<DailyPoliceSystem['handlePhoneAction']>[0]) => dailyPolice?.handlePhoneAction(action) ?? null,
    },
    prison,
    emergency,
    multiplayer: () => multiplayer?.getDebugState() ?? null,
    // Multiplayer-Runde 2: Aktionen für Browser-Tests/Diagnose.
    mp: {
      state: () => multiplayer?.getDebugState() ?? null,
      turn: () => multiplayer?.getTurnConfig() ?? null,
      emote: (id: 'wave' | 'dance' | 'laugh' | 'thumbsup' | 'horn') => multiplayer?.sendEmote(id),
      startActivity: (kind: 'race' | 'coop' | 'heist' | 'cruise') => multiplayer?.startActivity(kind) ?? false,
      cancelActivity: () => multiplayer?.cancelActivity(),
      joinActivity: (kind: 'race' | 'coop' | 'heist' | 'cruise') => multiplayer?.joinActivity(kind),
      leaveActivity: (kind: 'race' | 'coop' | 'heist' | 'cruise') => multiplayer?.leaveActivity(kind),
      profile: () => multiplayer?.getPlayerProfile() ?? null,
      createCrew: (name?: string) => multiplayer?.createCrew(name) ?? null,
      joinCrew: (code: string) => multiplayer?.joinCrew(code) ?? { ok: false },
      leaveCrew: () => multiplayer?.leaveCrew(),
      mapMarkers: () => multiplayer?.getMapMarkers() ?? [],
      toggleMuted: () => multiplayer?.toggleMuted(),
      sendFx: (kind: 'shot' | 'explosion' | 'firework' | 'hit', x: number, y: number, z: number) =>
        multiplayer?.sendFx({ kind, x, y, z, dx: 0, dy: 0, dz: 0, weapon: 'test' }),
      openPanel: () => ui?.openMultiplayer(),
      joinPublic: (roomId: string) => multiplayer?.joinPublicRoom(roomId, multiplayer.getProfile()),
      quickJoin: () => multiplayer?.quickJoin(multiplayer.getProfile()),
      leave: () => multiplayer?.leave(),
    },
    missions,
    story,
    storyMissions,
    sideMissions: {
      getState: () => sideMissions?.getDebugState() ?? null,
      start: (id: string) => (isSideMissionId(id) ? sideMissions?.startMission(id) ?? false : false),
      cancel: () => sideMissions?.cancelMission(),
      target: () => sideMissions?.getNavTarget() ?? null,
    },
    streetJobs: {
      getState: () => streetJobs?.getDebugState() ?? null,
      start: (id: string) => (typeof id === 'string' && id in STREET_JOB_DEFS ? streetJobs?.startJob(id as keyof typeof STREET_JOB_DEFS) ?? false : false),
      cancel: () => streetJobs?.cancelJob(),
      choose: (option: 'returned' | 'kept') => streetJobs?.choose(option) ?? false,
      openOffer: (id: string) => (typeof id === 'string' && id in STREET_JOB_DEFS ? streetJobs?.openOffer(id as keyof typeof STREET_JOB_DEFS) ?? false : false),
      target: () => streetJobs?.getNavTarget() ?? null,
    },
    races: {
      getState: () => races?.getDebugState() ?? null,
      openSetup: (id: string) => (isRaceTrackId(id) ? races?.openSetup(id as RaceTrackId) ?? false : false),
      startRace: (
        id: string,
        config?: { difficulty?: 'easy' | 'normal' | 'hard'; laps?: number; vehicleChoice?: 'own' | 'provided' },
      ) => (isRaceTrackId(id) ? races?.startRace(id as RaceTrackId, config) ?? false : false),
      startTournament: () => races?.startTournament() ?? false,
      cancel: () => races?.cancelRace(),
      close: () => races?.closeRace(),
      trackRoute: () => races?.getTrackRoutePoints() ?? null,
    },
    landStory: {
      getState: () => landStory?.getDebugState() ?? null,
      start: (id: LandMissionId) => landStory?.startMission(id) ?? false,
      cancel: () => landStory?.cancelMission(),
      choose: (optionId: string) => landStory?.choose(optionId) ?? false,
      target: () => landStory?.getNavTarget() ?? null,
    },
    navigation: {
      getState: () => navi?.getDebugState() ?? null,
      resolveTarget: () => resolveNaviTarget(),
      teleportToTarget: () => teleportToStoryTarget(),
    },
    navi,
    shops,
    autohaus,
    // Getter, weil Interiors (Möbel, Schießstand, Räume) seit v7.0 erst nach „spielbar“ gebaut wird.
    get interiors() {
      return interiors;
    },
    extras,
    jobs,
    jobs2: {
      getState: () => jobs2?.getDebugState() ?? null,
      start: (id: string) => (isJobs2JobId(id) ? jobs2?.startJob(id as Jobs2JobId) ?? false : false),
      cancel: () => jobs2?.cancelJob() ?? false,
      teleportTo: (x: number, z: number, heading = 0) => jobs2?.debugTeleportTo(x, z, heading) ?? false,
      tap: () => jobs2?.debugTap() ?? false,
      hold: (active: boolean) => jobs2?.debugSetHold(active === true),
      advance: (seconds: number) => jobs2?.debugAdvance(seconds) ?? false,
    },
    shifts: {
      getState: () => shifts?.getDebugState() ?? null,
      start: (id: string) => (isShiftJobId(id) ? shifts?.startShift(id as ShiftJobId) ?? false : false),
      end: () => shifts?.endShift() ?? false,
      cancel: () => shifts?.cancelShift() ?? false,
      teleportTo: (x: number, z: number, heading = 0) => shifts?.debugTeleportTo(x, z, heading) ?? false,
      advance: (seconds: number) => shifts?.debugAdvance(seconds) ?? false,
      overview: () => shifts?.getMapOverview() ?? [],
    },
    industry: {
      getState: () => industry?.getDebugState() ?? null,
      start: (id: string) => industry?.startJob(id as IndustryJobId) ?? false,
      cancel: () => industry?.cancelJob() ?? false,
      teleport: (x: number, z: number) => industry?.debugTeleport(x, z),
      advance: (seconds: number) => industry?.debugAdvance(seconds) ?? false,
      markers: () => INDUSTRY_MAP_MARKERS,
    },
    minigames: {
      getState: () => minigames?.getDebugState() ?? null,
      list: () => minigamesPhoneList(save.state.minigames),
      open: (game: MiniGameId) => minigames?.open(game) ?? false,
      close: () => minigames?.close(),
      start: (game: MiniGameId, stake?: number) => minigames?.debugStart(game, stake) ?? false,
      action: () => minigames?.debugPrimaryAction() ?? false,
      advance: (seconds: number) => minigames?.debugAdvance(seconds),
      finish: (outcome: 'win' | 'draw' | 'loss', score?: number) => minigames?.debugFinishRound(outcome, score) ?? false,
      recordText: (game: MiniGameId) => formatMinigameRecord(game, save.state.minigames.records[game] ?? 0),
    },
    leisure: {
      getState: () => leisure?.getDebugState() ?? null,
      list: () => leisurePhoneModel(save.state.leisure),
    },
    businesses: {
      getState: () => business?.getDebugState() ?? null,
      list: () => BUSINESS_ORDER.map((id) => ({ id, ...(business?.getDebugState().businesses as Array<Record<string, unknown>> | undefined)?.find((b) => b.id === id) })),
      open: () => business?.openOverview(),
      close: () => business?.closeOverview(),
      buy: (id: string) => (isBusinessId(id) ? business?.debugBuy(id) ?? false : false),
      upgrade: (id: string) => (isBusinessId(id) ? business?.debugUpgrade(id) ?? false : false),
      collect: (id: string) => (isBusinessId(id) ? business?.debugCollect(id) ?? false : false),
      collectAll: () => business?.debugCollectAll() ?? false,
      completeTask: (id: string) => (isBusinessId(id) ? business?.debugCompleteTask(id) ?? false : false),
      startTask: (id: string) => (isBusinessId(id) ? business?.debugStartTask(id) ?? false : false),
      advanceTask: (seconds: number) => business?.debugAdvanceTask(seconds) ?? false,
      stationFor: (id: BusinessId) => {
        const state = business?.getDebugState();
        const entries = (state?.businesses ?? []) as Array<Record<string, unknown>>;
        return entries.find((entry) => entry.id === id) ?? null;
      },
    },
    npcs,
    llm: {
      status: () => npcLlm?.getStatus() ?? null,
      engine: () => npcLlm?.engine.getStatus() ?? null,
      prepare: () => npcLlm?.prepare() ?? Promise.resolve(false),
    },
    voices: {
      profiles: () => Object.values(VOICE_PROFILES).map((p) => ({ id: p.id, file: p.file, reader: p.reader, license: p.license })),
      preview: (id: VoiceProfileId) => {
        if (!VOICE_PROFILES[id]) return false;
        playVoiceProfile(id);
        return true;
      },
    },
    military: {
      getState: () => military?.getDebugState() ?? null,
      buy: (id: string, mode: 'buy' | 'rent' = 'buy') => military?.debugPurchase(id, mode) ?? 'nicht bereit',
      spawn: (id: string) => military?.debugSpawn(id) ?? false,
      openShop: () => military?.openShop(),
      closeShop: () => military?.closeShop(),
      enterHeli: () => military?.enterHeli() ?? false,
      exitHeli: () => military?.exitHeli() ?? false,
      fire: () => military?.debugFire() ?? false,
      teleportHeli: (x: number, y: number | null, z: number, heading = 0) => military?.debugTeleportHeli(x, y, z, heading) ?? false,
      outpost: () => military?.outpostInfo ?? null,
    },
    festivalYear: {
      getState: () => festivalYear?.getDebugState() ?? null,
      interact: () => festivalYear?.interact() ?? false,
      startContest: (festivalId: string) => festivalYear?.startContest(festivalId) ?? false,
      cancelContest: () => festivalYear?.cancelContest(),
      completeContest: () => festivalYear?.completeContestForDebug() ?? false,
      teleportToFestival: (festivalId: string) => {
        const festival = SEASONAL_FESTIVALS.find((entry) => entry.id === festivalId);
        if (!festival) return false;
        const tx = festival.contest.startX;
        const tz = festival.contest.startZ + 4;
        if (vehicles.manager.active) vehicles.manager.exitVehicle();
        const ty = world.getGroundHeight(tx, tz);
        player.controller.teleport(tx, ty, tz, 0);
        player.camera.setYaw(0);
        save.updatePlayer({ x: tx, y: ty, z: tz, heading: 0 });
        return true;
      },
    },
    tournaments: {
      getState: () => tournaments?.getDebugState() ?? null,
      register: (id: 'rennmeisterschaft' | 'schiesswettbewerb' | 'angelturnier' | 'festwertung') =>
        tournaments?.register(id) ?? false,
      cancel: (id: 'rennmeisterschaft' | 'schiesswettbewerb' | 'angelturnier' | 'festwertung') =>
        tournaments?.cancel(id) ?? false,
      startRace: () => tournaments?.startRaceRound() ?? false,
      recordRace: (trackId: RaceTrackId, place: number, timeSec: number) => tournaments?.recordRaceResult(trackId, place, timeSec),
      recordShooting: (hits: number, timeSec: number) => tournaments?.debugRecordShooting(hits, timeSec) ?? false,
      recordFishing: (name: string, kg: number, cm: number) => tournaments?.recordFishingCatch({ name, kg, cm }),
      recordFestival: (festivalId: 'fruehlingsfest' | 'sommerfest' | 'erntedank' | 'lichterfest' | 'karneval', timeLeftSec: number) =>
        tournaments?.debugRecordFestival(festivalId, timeLeftSec) ?? false,
      settleFishing: () => tournaments?.debugSettleFishing() ?? false,
      reset: () => tournaments?.debugReset(),
    },
    christmas: {
      getState: () => christmas?.getDebugState() ?? null,
      interact: () => christmas?.interact() ?? false,
      advance: () => christmas?.advanceDialogue(),
      close: () => christmas?.closeDialogue(),
      startMission: () => christmas?.startMission() ?? false,
      cancelMission: () => christmas?.cancelMission(),
      completeMission: () => christmas?.completeMissionForDebug() ?? false,
      openNpc: (id: string) => christmas?.openNpcDialogue(id) ?? false,
      setMode: (enabled: boolean) => applyChristmasMode(enabled !== false),
      setFestivalMode: (mode: 'auto' | 'christmas' | 'silvester') => {
        save.updateSettings({ festivalMode: mode });
        christmas?.setFestivalMode(mode);
        ui?.phoneUi?.refresh();
      },
      buy: (id: string) => christmas?.buyMarketItem(id) ?? false,
      startEvent: () => christmas?.startEvent() ?? false,
      cancelEvent: () => christmas?.cancelEvent(),
      completeEvent: () => christmas?.completeEventForDebug() ?? false,
      claimAdvent: (day: number) => christmas?.claimAdvent(day) ?? null,
      triggerNewYear: () => christmas?.triggerNewYear() ?? false,
      teleportToMarket: (which: 'market' | 'village' = 'market') => {
        const p = which === 'village' ? CHRISTMAS_VILLAGE : CHRISTMAS_MARKET;
        const tx = p.x;
        const tz = p.z + 12;
        if (vehicles.manager.active) vehicles.manager.exitVehicle();
        const ty = world.getGroundHeight(tx, tz);
        player.controller.teleport(tx, ty, tz, 0);
        player.camera.setYaw(0);
        save.updatePlayer({ x: tx, y: ty, z: tz, heading: 0 });
      },
    },
    citylife: {
      getState: () => citylife?.getDebugState() ?? null,
      startEvent: (kind: CityEventKind) => citylife?.startEvent(kind) ?? false,
      forceNext: () => citylife?.forceNextEvent() ?? false,
      acceptChallenge: () => citylife?.acceptChallenge() ?? false,
      dismissChallenge: () => citylife?.dismissChallenge(),
    },
    gangs: {
      getState: () => gangs?.getDebugState() ?? null,
      startContract: (offerId: string) => gangs?.startContract(offerId) ?? false,
      cancelContract: () => gangs?.cancelContract() ?? false,
      taunt: (gangId?: GangId) => gangs?.tauntNearest(gangId) ?? false,
      forceIncome: () => gangs?.forceIncomePayout() ?? false,
      setRespect: (gangId: GangId, value: number) => gangs?.setRespectDebug(gangId, value),
      startRaid: (campId?: string) => gangs?.startRaid(campId) ?? false,
      cancelRaid: () => gangs?.cancelRaid() ?? false,
      routGroup: (territoryId: TerritoryId) => gangs?.routGroupDebug(territoryId) ?? false,
      setInfluence: (territoryId: TerritoryId, value: number) => gangs?.setInfluenceDebug(territoryId, value),
      forceRetaliation: (territoryId: TerritoryId) => gangs?.forceRetaliationDebug(territoryId) ?? false,
      damageMember: (targetId: string, amount = 200) => {
        const target = player.targets.get(targetId);
        if (!target) return false;
        return player.targets.applyDamage(targetId, amount, 'player', target.center) !== null;
      },
    },
    rural: world.rural,
    countryside: {
      getState: () => countryside?.getDebugState() ?? null,
      markers: () => countrysideMapMarkers(),
      actions: COUNTRYSIDE_ACTIONS,
      photoMotifAt: countrysidePhotoMotifAt,
      openPanel: () => {
        const shop = COUNTRYSIDE_ACTIONS.find((a) => a.id === 'hofladen-stand');
        if (!shop) return;
        const y = world.getGroundHeight(shop.x, shop.z);
        if (vehicles.manager.active) vehicles.manager.exitVehicle();
        player.controller.teleport(shop.x, y, shop.z, 0);
        save.updatePlayer({ x: shop.x, y, z: shop.z, heading: 0 });
      },
    },
    outskirts: {
      getState: () => world.outskirts.getDebugState(),
      getViewpoints: () => viewpointSystem?.getDebugState() ?? null,
      startView: (id: string) => viewpointSystem?.debugStart(id) ?? false,
      stopView: () => viewpointSystem?.debugStop(),
      photoMotifAt,
      isInTunnel: isInOutskirtsTunnel,
      teleportToViewpoint: (id: string) => {
        const vp = world.outskirts.getDebugState().viewpoints.includes(id) ? id : 'stadtblick';
        const target = vp === 'adlerwarte' ? { x: 814, z: -97 } : { x: 818, z: -134 };
        if (vehicles.manager.active) vehicles.manager.exitVehicle();
        const ty = world.getGroundHeight(target.x, target.z);
        player.controller.teleport(target.x, ty, target.z, 0);
        save.updatePlayer({ x: target.x, y: ty, z: target.z, heading: 0 });
      },
    },
    ruralAmbience,
    achievements,
    getAchievements: () => achievements?.getDebugState() ?? null,
    career: {
      getState: () => career?.getDebugState() ?? null,
      refresh: () => career?.refresh(),
    },
    collections: {
      getState: () => collections?.getDebugState() ?? null,
      collect: (id: string) => collections?.collectById(id) ?? false,
      toggleMapView: () => collections?.toggleMapView() ?? false,
    },
    fence: {
      getState: () => fence?.getDebugState() ?? null,
      open: () => fence?.openPanel(),
      close: () => fence?.closePanel(),
      tab: (tab: 'cars' | 'goods' | 'market') => fence?.setTab(tab),
    },
    auction: {
      getState: () => auction?.getDebugState() ?? null,
      open: () => auction?.openPanel(),
      close: () => auction?.closePanel(),
    },
    workshopBusiness: {
      getState: () => workshopBusiness?.getDebugState() ?? null,
      open: () => workshopBusiness?.openPanel(),
      close: () => workshopBusiness?.closePanel(),
    },
    heists: {
      getState: () => heists?.getDebugState() ?? null,
      startPlanning: (id: string) => heists?.startPlanning(id) ?? false,
      chooseEntry: (entry: string) => heists?.debugChooseEntry(entry) ?? false,
      toggleCrew: (id: string) => heists?.debugToggleCrew(id) ?? false,
      confirmPlan: () => heists?.debugConfirmPlan() ?? false,
      buyPrep: (id: string) => heists?.debugBuyPrep(id) ?? false,
      triggerAlarm: () => heists?.debugTriggerAlarm() ?? false,
      killGuard: () => heists?.debugKillGuard() ?? false,
      cancel: () => heists?.cancelHeist() ?? false,
      teleportTo: (x: number, z: number) => heists?.debugTeleportTo(x, z) ?? false,
    },
    getStats: () => ({ ...save.state.stats, ...computeMenuStats(save.state) }),
    garages: {
      list: () => GARAGES.map((def) => ({ id: def.id, name: def.name, price: def.price, owned: save.ownsGarage(def.id) })),
      stored: (id: string) => (save.ownsGarage(id) ? save.storedVehicles(id as Parameters<typeof save.storedVehicles>[0]) : []),
      owned: () => [...save.state.garages.owned],
      // Garage v5.2: gekaufte Autos + gespeichertes Tuning (bleiben erhalten und sind abholbar).
      ownedVehicles: () => [...save.state.garage.owned],
      tuning: (specId: string) => sanitizeTuning(save.state.garage.tuning[specId]),
      spawnOwned: (specId: string) => {
        if (!save.state.garage.owned.includes(specId)) return false;
        const ax = vehicles.manager.active ? vehicles.manager.active.physics.x : player.controller.position.x;
        const az = vehicles.manager.active ? vehicles.manager.active.physics.z : player.controller.position.z;
        const tuning = sanitizeTuning(save.state.garage.tuning[specId]);
        const entry = vehicles.manager.spawnVehicle(specId, ax, az + 6, 0, tuning);
        entry.rig.applyTuning(tuning);
        return true;
      },
    },
    outfits: {
      current: () => save.state.appearance.outfit,
      set: (id: OutfitId) => {
        save.setOutfit(id);
        save.updateWardrobe({ ...save.wardrobe, custom: false });
        applyOutfit(save.state.appearance.outfit);
        save.save('settings');
      },
    },
    wardrobe: {
      getState: () => appearance?.getDebugState() ?? null,
      openShop: (kind: AppearanceShopKind, title?: string) => appearance?.openShop(kind, title),
      closePanel: () => appearance?.closePanel(),
      select: (category: string, id: string) => appearance?.debugSelect(category as Parameters<AppearanceSystem['debugSelect']>[0], id) ?? false,
      confirm: () => appearance?.debugConfirm() ?? false,
      cancel: () => appearance?.debugCancel() ?? false,
      saveSlot: (index: number) => appearance?.saveSlot(index),
      applySlot: (index: number) => appearance?.applySlot(index),
      clearSlot: (index: number) => appearance?.clearSlot(index),
    },
    wanted: () => police.wanted,
    daily: {
      state: () => save.state.dailyTasks,
      sync: () => {
        dailySync(currentDay());
        return save.state.dailyTasks;
      },
      record: (kind: DailyEventKind, amount = 1) => {
        dailyRecord(kind, amount);
        return save.state.dailyTasks;
      },
    },
    getWorldState: () => world.getState(),
    // Debug/Performance: Meshes und Dreiecke je Szenen-Gruppe (nur sichtbare Zweige) – zeigt, welche Systeme Draw Calls kosten.
    sceneStats: (top = 25) => {
      const groups = new Map<string, { meshes: number; triangles: number }>();
      renderer.scene.traverseVisible((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh && !(object as THREE.Points).isPoints) return;
        let named: THREE.Object3D | null = object;
        let key = 'ohne Namen';
        while (named) {
          if (named.name) {
            key = named.name;
            break;
          }
          if (named.parent === renderer.scene) break;
          named = named.parent;
        }
        const geometry = (mesh as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
        const index = geometry?.getIndex?.();
        const position = geometry?.getAttribute?.('position');
        const baseTris = Math.floor((index ? index.count : position ? position.count : 0) / 3);
        const instanced = (object as THREE.InstancedMesh).isInstancedMesh
          ? (object as THREE.InstancedMesh).count
          : (object as THREE.BatchedMesh).isBatchedMesh
            ? (object as THREE.BatchedMesh).maxInstanceCount
            : 1;
        const entry = groups.get(key) ?? { meshes: 0, triangles: 0 };
        entry.meshes += 1;
        entry.triangles += baseTris * instanced;
        groups.set(key, entry);
      });
      return [...groups.entries()]
        .map(([name, value]) => ({ name, ...value }))
        .sort((a, b) => b.triangles - a.triangles || b.meshes - a.meshes)
        .slice(0, top);
    },
    ramProps: (x: number, z: number, dirX: number, dirZ: number, strength: number, radius = 2.4) =>
      world.ram(x, z, dirX, dirZ, strength, radius),
    teleportPlayer: (x: number, z: number, yaw = 0) => {
      if (vehicles.manager.active) vehicles.manager.exitVehicle();
      const y = world.getGroundHeight(x, z);
      player.controller.teleport(x, y, z, yaw);
      player.camera.setYaw(yaw);
      save.updatePlayer({ x, y, z, heading: yaw });
    },
    setDebugCamera: (px: number, py: number, pz: number, tx: number, ty: number, tz: number) => {
      debugCamera = { px, py, pz, tx, ty, tz };
    },
    clearDebugCamera: () => {
      debugCamera = null;
    },
    setTime: (value: number) => {
      setTimeOfDay(value, true);
    },
    photoMode: {
      enter: () => photoMode?.enter() ?? false,
      exit: () => photoMode?.exit() ?? false,
      isActive: () => photoMode?.active === true,
    },
    cheats: {
      list: CHEAT_DEFS.map((def) => def.code),
      last: () => lastCheat,
      trigger: (code: string) => {
        const def = CHEAT_DEFS.find((entry) => entry.code === code.toUpperCase());
        if (!def) return false;
        triggerCheat(def);
        return true;
      },
    },
    setPreset: (name: GraphicsPresetName) => {
      if (!isValidPresetName(name)) return;
      renderer.applyPreset(name);
      world.setPreset(name);
      police.setPreset(name);
      traffic.setPreset(name);
      pedWeather.setEnabled(name !== 'low');
      christmas?.setPreset(name);
      festivalYear?.setPreset(name);
      streetlife?.setPreset(name);
      animals?.setPreset(name);
      storePreset(name);
      syncPresetUi();
    },
    weather: renderer.weather,
    streetlife: {
      getState: () => streetlife?.getDebugState() ?? null,
      setEnabled: (enabled: boolean) => streetlife?.setEnabled(enabled),
    },
    animals: {
      getState: () => animals?.getDebugState() ?? null,
      setEnabled: (enabled: boolean) => animals?.setEnabled(enabled),
      panic: (x: number, z: number, radius = 30) => animals?.addPanic(x, z, radius, 1),
    },
    getWeather: () => ({
      ...renderer.weather.state,
      label: WEATHER_LABELS[renderer.weather.state.kind],
      seasonLabel: SEASON_LABELS[renderer.weather.state.season],
      visibility: weatherVisibilityFactor(renderer.weather.state),
    }),
    setWeather: (kind: WeatherKind, options?: { immediate?: boolean; keepAuto?: boolean }) => {
      renderer.weather.setWeather(kind, options);
      applyWeatherState(renderer.stepWeather(0));
      persistWeather();
      ui?.refreshWeatherMenu();
      return { ...renderer.weather.state, label: WEATHER_LABELS[renderer.weather.state.kind] };
    },
    setWeatherAuto: (enabled: boolean) => {
      renderer.weather.setAuto(enabled);
      persistWeather();
      ui?.refreshWeatherMenu();
    },
    setSeason: (season: Season) => {
      if (!isSeason(season)) return;
      currentSeason = season;
      renderer.weather.setSeason(season);
      dayState = evaluateDay(hours);
      renderer.setDayState(dayState);
      applyWeatherState(renderer.stepWeather(0));
      persistWeather();
      ui?.refreshWeatherMenu();
    },
    setTimeFastForward: (factor: number) => {
      timeFastForward = Number.isFinite(factor) ? Math.max(1, Math.min(240, factor)) : 1;
    },
    renderer,
    world,
    perf: {
      snapshot: () => perf.snapshot(),
      reset: () => perf.reset(),
      toggleOverlay: () => perf.toggleOverlay(),
      isOverlayVisible: () => perf.overlayVisible,
    },
    vfx: renderer.vfx,
    rain: renderer.rain,
    nightLights: renderer.nightLights,
    player,
    vehicles: vehicles.manager,
    airport: {
      getState: () => flightSchool?.getDebugState() ?? null,
      openPanel: () => flightSchool?.openPanel(),
      closePanel: () => flightSchool?.closePanel(),
      buy: (id: string) => flightSchool?.buyPlane(id) ?? false,
      startLesson: (id: string) => flightSchool?.startLesson(id) ?? false,
      startChallenge: (id: string) => flightSchool?.startChallenge(id) ?? false,
      info: () => ({ ...AIRPORT }),
    },
    airwater: {
      getState: () => airwater?.getDebugState() ?? null,
      enterById: (id: string) => airwater?.enterById(id) ?? false,
      enterNear: (x: number, z: number) => airwater?.tryEnterNear(x, z) ?? false,
      findNear: (x: number, z: number) => airwater?.findEntryNear(x, z)?.id ?? null,
      exit: () => airwater?.exitActive() ?? false,
      startRace: (raceId: 'boat' | 'air') => airwater?.startRace(raceId) ?? false,
      teleport: (x: number, y: number | null, z: number, heading = 0) => airwater?.teleportActive(x, y, z, heading) ?? false,
    },
    watersport: {
      getState: () => waterSport?.getDebugState() ?? null,
      openRental: (id: string) => waterSport?.openRental(id) ?? false,
      closeRental: () => waterSport?.closeRental(),
      rent: (id: string) => waterSport?.rentBoatAction(id) ?? false,
      buy: (id: string) => waterSport?.buyBoatAction(id) ?? false,
      fish: () => waterSport?.fishAction() ?? 'idle',
      pickup: () => waterSport?.pickupAction() ?? false,
      deliver: () => waterSport?.deliverAction() ?? 0,
      diveStart: () => waterSport?.startDiveAction() ?? false,
      diveCollect: (id: string) => waterSport?.collectDiveItem(id) ?? false,
      surface: () => waterSport?.surfaceDive(),
      startRace: () => waterSport?.startRaceAction() ?? false,
    },
    damageVehicle: (amount: number) => vehicles.damageActive(amount),
    getDayPhase,
    ui,
    save,
    bus,
    input,
    phone: {
      state: () => save.phone,
      ui: () => ui?.phoneUi ?? null,
      open: () => ui?.openPhone(),
      close: () => ui?.phoneUi?.close(),
      isOpen: () => ui?.arePhoneOpen() === true,
    },
  };

  const cleanup = (): void => {
    loop.stop();
    perf.dispose();
    save.updateWeather(renderer.weather.serialize());
    if (ui?.isPlaying) save.save('auto');
    window.removeEventListener('keydown', onDebugKeyDown);
    window.removeEventListener('keyup', onDebugKeyUp);
    window.removeEventListener('keydown', onTeleportKeyDown);
    window.removeEventListener('keydown', onPhotoCheatKeyDown, { capture: true });
    canvas.removeEventListener('pointerdown', onPhotoPointerDown);
    canvas.removeEventListener('pointermove', onPhotoPointerMove);
    canvas.removeEventListener('pointerup', onPhotoPointerUp);
    canvas.removeEventListener('pointercancel', onPhotoPointerUp);
    canvas.removeEventListener('lostpointercapture', onPhotoPointerUp);
    canvas.removeEventListener('wheel', onPhotoWheel);
    window.removeEventListener('resize', resize);
    window.removeEventListener('orientationchange', resize);
    document.removeEventListener('visibilitychange', onVisibility);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    airwater?.dispose();
    traffic.dispose();
    pedWeather.dispose();
    train?.dispose();
    train = null;
    police.dispose();
    prison?.dispose();
    emergency?.dispose();
    missions?.dispose();
    storyMissions?.dispose();
    sideMissions?.dispose();
    streetJobs?.dispose();
    landStory?.dispose();
    story?.dispose();
    navi?.dispose();
    interiors?.dispose();
    appearance?.dispose();
    minigames?.dispose();
    business?.dispose();
    autohaus?.dispose();
    shops?.dispose();
    extras?.dispose();
    jobs?.dispose();
    jobs2?.dispose();
    shifts?.dispose();
    industry?.dispose();
    citylife?.dispose();
    streetlife?.dispose();
    animals?.dispose();
    gangs?.dispose();
    heists?.dispose();
    auction?.dispose();
    workshopBusiness?.dispose();
    flightSchool?.dispose();
    airportWorld.dispose();
    military?.dispose();
    christmas?.dispose();
    festivalYear?.dispose();
    tournaments = null;
    npcs?.dispose();
    streetTalk?.dispose();
    parachuteLaunch.dispose();
    achievements?.dispose();
    career?.dispose();
    collections?.dispose();
    fence?.dispose();
    waterSport?.dispose();
    waterSport = null;
    leisure?.dispose();
    leisure = null;
    races?.dispose();
    player.dispose();
    ui?.dispose();
    save.dispose();
    vehicles.dispose();
    world.dispose();
    renderer.dispose();
    input.dispose();
    countryside?.dispose();
    ruralAmbience?.dispose();
    viewpointSystem?.dispose();
    gameAudio?.dispose();
    audio.dispose();
    bus.clear();
  };
  window.addEventListener('pagehide', cleanup, { once: true });

  // Bus-Verdrahtung für HUD/Telemetrie (Demonstration der Event-Verträge).
  bus.on('onPresetChange', ({ preset }) => {
    loop.maxFps = GRAPHICS_PRESETS[preset].maxFps;
    traffic.setPreset(preset);
    streetlife?.setPreset(preset);
    animals?.setPreset(preset);
    if (presetButtons.some((button) => button.dataset.preset === preset)) {
      qualityEl.textContent = renderer.preset.label;
    }
  });
  bus.on('onAudioUnlock', ({ ready }) => {
    if (ready) {
      audioButton.classList.add('wg-btn--active');
    }
  });
  // Respawn nach „Wasted“: liegt die letzte gekaufte Wohnung vor, wacht der Spieler dort auf.
  bus.on('onPlayerRespawn', ({ position, reason }) => {
    if (reason !== 'hospital') return;
    interiors?.forceLeave();
    const last = save.lastSafehouse;
    if (!last) return;
    const def = SAFEHOUSE_BY_ID[last];
    const exit = safehouseExitPosition(def);
    player.camera.setYaw(exit.yaw);
    save.updatePlayer({ x: position.x, y: position.y, z: position.z, heading: exit.yaw });
    bus.emit('onNotification', {
      text: `Aufgewacht in ${def.name}`,
      tone: 'info',
      durationMs: 2800,
    });
  });

  // Selten gebrauchte Systeme erst nach „spielbar“ laden (Code-Splitting, v7.0): Möbel/Innenräume
  // (inkl. Schießstand), Rennen, Sammeln, Firmen, Feste und Mini-Spiele liegen in eigenen JS-Blöcken.
  // Sie werden parallel heruntergeladen und danach aufgebaut; bis dahin sind alle Zugriffe optional.
  const startDeferredSystems = (): void => {
    const run = (): void => {
      const started = performance.now();
      const times: Record<string, number> = {};
      const timed = (name: string, task: () => Promise<void>): Promise<void> =>
        task().then(() => {
          times[name] = Math.round(performance.now() - started);
        });
      void Promise.all([
        timed('collections', initCollections),
        timed('leisure', initLeisure),
        timed('waterSport', initWaterSport),
        timed('interiors', initInteriors),
        timed('business', initBusiness),
        timed('christmas', initChristmas),
        timed('festivalYear', initFestivalYear),
        timed('races', initRaces),
        timed('tournaments', initTournaments),
        timed('minigames', initMinigames),
      ])
        .then(() => {
          (window as unknown as { __webgtaDeferredTimings?: Record<string, number> }).__webgtaDeferredTimings = {
            ...times,
            total: Math.round(performance.now() - started),
          };
          // Zustände nachziehen, die während des Starts schon aus dem Spielstand kamen.
          collections?.syncFromSave();
          leisure?.syncFromSave();
          waterSport?.syncFromSave();
          business?.syncFromSave();
          christmas?.syncFromSave();
          christmas?.setMode(christmasMode);
          festivalYear?.syncFromSave();
          races?.syncFromSave();
          refreshJobMarkers();
          ui?.phoneUi?.refresh();
          (window as unknown as { __webgtaDeferredReady?: boolean }).__webgtaDeferredReady = true;
        })
        .catch((error) => {
          console.warn('[WebGTA] Verzögerte Systeme konnten nicht geladen werden:', error);
          crashLog.record({ error, where: 'deferred-systems', kind: 'network' });
          showReloadNotice(
            'Einige Zusatz-Systeme konnten nicht geladen werden. Das Spiel läuft weiter. Tippe auf „Erneut versuchen“, um sie nachzuladen.',
          );
        });
    };
    // Kein requestIdleCallback und kein Warten auf das window-load-Event: Der Render-Loop hält den
    // Main-Thread ausgelastet, und load wartet auf alle Bilder. Die JS-Blöcke starten deshalb
    // direkt nach dem Boot (wenige Millisekunden nach „spielbar“).
    setTimeout(run, 20);
  };
  startDeferredSystems();
}

boot().catch((error) => {
  console.error('[WebGTA] Startfehler:', error);
  try {
    new CrashLog(window.localStorage).record({ error, where: 'boot' });
  } catch {
    // Protokoll ist optional.
  }
  showFatalError(bootErrorMessage(error));
});

export { GRAPHICS_PRESET_NAMES };
