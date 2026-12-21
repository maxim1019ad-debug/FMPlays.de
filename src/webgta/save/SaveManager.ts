import { DEFAULT_SOUND_SETTINGS, sanitizeSoundSettings } from '../audio/soundscape';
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
  clampBrightness,
  clampFov,
  clampHudScale,
  clampMouseSensitivity,
  clampSubtitleScale,
  clampTouchButtonOffset,
  clampTouchButtonScale,
  clampTouchSensitivity,
  isValidFpsLimit,
  sanitizeKeyBindings,
  type FpsLimit,
  type KeyBindingMap,
} from './gameSettings';
import type { EventBus } from '../core/EventBus';
import type { WeaponId, WebGtaEvents } from '../core/events';
import {
  createDefaultDailyPoliceSave,
  sanitizeDailyPoliceSave,
  type DailyPoliceSave,
} from '../police/dailyPolice';
import {
  PLAYER_TUNING,
  WEAPON_ORDER,
} from '../player/playerConfig';
import {
  createDefaultShootingRangeSave,
  sanitizeShootingRangeSave,
  type ShootingRangeSave,
} from '../player/shootingRange';
import {
  REGIONAL_GOODS,
  createDefaultCountrysideState,
  type CountrysideState,
} from '../rural/countrysidePlan';
import {
  cleanEquipmentList,
  cleanUpgradeMap,
  type EquipmentId,
  type Loadout,
  type WeaponUpgradeId,
} from '../player/equipment';
import { cleanWeaponSlots, defaultWeaponSlots, type WeaponSlots } from '../player/armory';
import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import { SAFEHOUSE_BY_ID, isSafehouseId, type SafehouseId } from '../gameplay/safehouseData';
import {
  createDefaultFurnitureSave,
  sanitizeFurnitureLayout,
  sanitizeFurnitureSave,
  type FurnitureItem,
  type FurnitureSave,
} from '../gameplay/furnitureData';
import {
  createDefaultHomeLifeSave,
  sanitizeHomeLifeSave,
  type HomeLifeSave,
} from '../gameplay/homeLifeData';
import {
  createDefaultBankSave,
  sanitizeBankSave,
  type BankSave,
} from '../bank/bankData';
import {
  createDefaultGaragesSave,
  isGarageId,
  sanitizeGaragesSave,
  type GarageId,
  type GaragesSave,
  type StoredVehicle,
} from '../gameplay/garageData';
import { isOutfitId, outfitById, type OutfitId } from '../player/outfits';
import {
  createDefaultWardrobeSave,
  sanitizeWardrobeSave,
  type WardrobeSave,
} from '../appearance/clothingData';
import {
  createDefaultChristmasSave,
  isChristmasOutfitUnlocked,
  sanitizeChristmasSave,
  type ChristmasSave,
} from '../christmas/christmasData';
import {
  createDefaultFestivalSave,
  isFestivalMode,
  sanitizeFestivalSave,
  type FestivalMode,
  type FestivalSave,
} from '../christmas/festivalData';
import { isRaceJob, isJobId } from '../jobs/jobTypes';
import { isSeason, isWeatherKind, seasonForDay, type Season, type WeatherKind } from '../gfx/weather';
import { GARAGE_VEHICLE_IDS, sanitizeTuning, type VehicleTuning } from '../vehicle/tuning';
import { isKnownNpcId } from '../npc/npcData';
import { isKnownInteriorNpcId } from '../npc/interiorNpcData';
import { VEHICLE_SPECS } from '../vehicle/vehicleData';
import {
  createDefaultPhoneSave,
  sanitizePhoneSave,
  type PhoneSave,
} from '../phone/phoneState';
import {
  createDefaultStoryState,
  migrateStorySave,
  sanitizeStoryState,
  type StoryState,
} from '../story/storyState';
import {
  createDefaultJobsSave,
  sanitizeJobsSave,
  type JobsSaveData,
} from '../jobs/jobTypes';
import {
  createDefaultJobs2Save,
  sanitizeJobs2Save,
  type Jobs2Save,
} from '../jobs2/jobs2Data';
import {
  createDefaultShiftSave,
  sanitizeShiftSave,
  type ShiftSave,
} from '../jobs/shiftsData';
import {
  createDefaultCityLifeSave,
  sanitizeCityLifeSave,
  type CityLifeSave,
} from '../citylife/cityLifeData';
import {
  createDefaultFestivalYearSave,
  sanitizeFestivalYearSave,
  type FestivalYearSave,
} from '../festivals/festivalYearData';
import {
  createDefaultMilitarySave,
  sanitizeMilitarySave,
  type MilitarySave,
} from '../military/militaryData';
import {
  createDefaultAirportSave,
  sanitizeAirportSave,
  type AirportSave,
} from '../airport/flightSchool';
import {
  createDefaultLandStorySave,
  sanitizeLandStorySave,
  type LandStorySave,
} from '../landstory/landStoryCore';
import {
  createDefaultGangSave,
  sanitizeGangSave,
  type GangSave,
} from '../gangs/gangData';
import {
  createDefaultMinigamesSave,
  sanitizeMinigamesSave,
  type MinigamesSave,
} from '../minigames/minigamesData';
import {
  createDefaultSideMissionsSave,
  sanitizeSideMissionsSave,
  type SideMissionsSave,
} from '../sidemissions/sideMissionsData';
import {
  createDefaultStreetJobsSave,
  sanitizeStreetJobsSave,
  type StreetJobsSave,
} from '../streetjobs/streetJobsData';
import {
  createDefaultDailyTasksSave,
  sanitizeDailyTasksSave,
  type DailyTasksSave,
} from '../daily/dailyTasks';
import {
  createDefaultBusinessSave,
  sanitizeBusinessSave,
  type BusinessSave,
} from '../business/businessData';
import {
  createDefaultTutorialSave,
  sanitizeTutorialSave,
  TUTORIAL_TOTAL_STEPS,
  type TutorialSave,
} from '../tutorial/tutorialLogic';
import {
  createDefaultCollectionSave,
  sanitizeCollectionSave,
  type CollectionSave,
} from '../collections/collectionData';
import {
  createDefaultCareerSave,
  sanitizeCareerSave,
  type CareerSave,
} from '../career/careerData';
import {
  createDefaultRacesSave,
  sanitizeRacesSave,
  type RacesSave,
} from '../races/raceData';
import {
  createDefaultTournamentsSave,
  sanitizeTournamentsSave,
  type TournamentsSave,
} from '../tournaments/tournamentData';
import {
  createDefaultFenceSave,
  sanitizeFenceSave,
  type FenceSave,
} from '../fence/fenceData';
import {
  createDefaultHeistSave,
  sanitizeHeistSave,
  type HeistSave,
} from '../heists/heistData';
import {
  createDefaultIndustrySave,
  sanitizeIndustrySave,
  type IndustrySave,
} from '../industry/industryPlan';
import {
  createDefaultLeisureSave,
  sanitizeLeisureSave,
  type LeisureSave,
} from '../leisure/leisureData';
import {
  createDefaultAuctionSave,
  sanitizeAuctionSave,
  type AuctionSave,
} from '../auction/auctionData';
import {
  createDefaultWorkshopBusinessSave,
  sanitizeWorkshopBusinessSave,
  type WorkshopBusinessSave,
} from '../workshopBusiness/workshopBusinessData';

import {
  SAVE_KEY,
  SLOT_IDS,
  SLOTS_META_KEY,
  buildSlotInfo,
  createDefaultSlotsMeta,
  defaultSlotName,
  isSlotId,
  sanitizeSlotName,
  sanitizeSlotsMeta,
  slotDataKey,
  type SaveSlotInfo,
  type SaveSlotsMeta,
  type SlotId,
} from './saveSlots';

/** LocalStorage-Schlüssel laut Inhalte-Plan (Slot 1; ab v7.1 auch Altstand). */
export const SAFETY_KEY = 'nebelhafen.safety.v1';
export const CORRUPT_BACKUP_KEY = 'nebelhafen.corrupt.v1';
export { SAVE_KEY } from './saveSlots';
/** Version 3: wiederholbare Nebenmissionen (sideMissions) + Migration von Version 1/2. */
export const SAVE_VERSION = 3;
/** Bisheriger Einstellungs-Schlüssel (Preset) – bleibt für Abwärtskompatibilität erhalten. */
export const LEGACY_SETTINGS_KEY = 'webgta.settings.v1';
/** Früherer separater Wetter-Schlüssel; wird beim Laden einmalig ins Save übernommen. */
export const LEGACY_WEATHER_KEY = 'webgta.weather.v1';

export type TouchMode = 'auto' | 'on' | 'off';
export type SteeringSensitivity = 'low' | 'normal' | 'high';
export type JoystickMode = 'analog' | 'digital';
/** Kamera-Empfindlichkeit für Maus-/Touch-Blick (Standard normal = 1x). */
export type LookSensitivity = 'low' | 'normal' | 'high';
/** Abstand der Fahrkamera (Standard medium = wie bisher). */
export type CarCameraDistance = 'near' | 'medium' | 'far';
/** Fahrzeug-Kamera: Nah/Mittel/Fern, Ego (Cockpit) oder Kino (Kino-Kamera). */
export type CarCameraMode = 'near' | 'medium' | 'far' | 'ego' | 'cinematic';
/** Rückzentrierung hinter dem Auto: Aus/Niedrig/Normal/Stark. */
export type CarCameraRecenter = 'off' | 'low' | 'normal' | 'high';
/** Fahrzeug-Ansicht: Außenansicht (Standard) oder Innenansicht (Cockpit). */
export type CarView = 'exterior' | 'interior';
/** Ducken: Taste halten (Standard) oder umschalten (Toggle). */
export type CrouchMode = 'hold' | 'toggle';
/** Farbschema für das HUD (ab v5.8): Standard dunkel, hoher Kontrast, hell. */
export type HudColorScheme = 'standard' | 'contrast' | 'light';
export const DEFAULT_HUD_COLOR_SCHEME: HudColorScheme = 'standard';

/** Faktoren relativ zu Normal: Niedrig ca. 0,6x, Hoch ca. 1,5x. */
export const LOOK_SENSITIVITY_FACTORS: Readonly<Record<LookSensitivity, number>> = {
  low: 0.6,
  normal: 1,
  high: 1.5,
};

/** Abstandsfaktoren der Fahrkamera relativ zur bisherigen Distanz (6,4 m). */
export const CAR_CAMERA_DISTANCE_SCALES: Readonly<Record<CarCameraDistance, number>> = {
  near: 0.8,
  medium: 1,
  far: 1.3,
};

export interface WeatherSave {
  kind: WeatherKind;
  auto: boolean;
  /** Jahreszeit (additiv ab v7.8; alte Stände aus dem Spieltag abgeleitet). */
  season: Season;
}

export interface PlayerSave {
  x: number;
  y: number;
  z: number;
  heading: number;
  health: number;
  armor: number;
  cash: number;
  stamina: number;
  /** Medkits im Inventar (additiv, fehlt in alten Spielstaenden = 0). */
  medkits: number;
}

export interface WeaponSlotSave {
  magazine: number;
  reserve: number;
}

export interface WeaponsSave {
  active: WeaponId;
  owned: WeaponId[];
  slots: Record<WeaponId, WeaponSlotSave>;
}

/** Ausrüstung + Waffen-Upgrades (additiv, ab v2.8; fehlt in alten Spielständen). */
export interface EquipmentSave {
  owned: EquipmentId[];
  upgrades: Partial<Record<WeaponId, WeaponUpgradeId[]>>;
  /** Zwei Waffenplätze für die Waffenkammer (additiv, ab v9.12). */
  weaponSlots: WeaponSlots;
}

export interface WantedSave {
  level: number;
  heat: number;
  inPursuit: boolean;
}

export interface VehicleSave {
  id: string | null;
  name: string | null;
  health: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Lackfarbe (Hex, 0 = Standardfarbe des Fahrzeugs). */
  color?: number;
}

export interface TimeSave {
  hours: number;
  day: number;
}

export interface MissionsSave {
  completed: string[];
  failed: string[];
  active: string | null;
  checkpointIndex: number;
  /** Restzeit der aktiven Mission in Sekunden (0 = keine aktiv). */
  timeLeftSec: number;
  /** Paketzustand der aktiven Lieferung (0..100). */
  packageCondition: number;
  /** Schattenfahrt: Position des Zielwagens (null = nicht gespeichert / neu starten). */
  shadowTargetX: number | null;
  shadowTargetZ: number | null;
  shadowTargetHeading: number | null;
  shadowTargetArrived: boolean;
}

export interface PickupsSave {
  collected: string[];
}

export interface StatsSave {
  playTimeSec: number;
  distanceM: number;
  shotsFired: number;
  missionsCompleted: number;
  bustedCount: number;
  wastedCount: number;
  /** Abgeschlossene Taxi-Fahrten (Nachtfahrt). */
  taxiJobs: number;
  /** Reparaturen in der Werkstatt. */
  repairs: number;
  /** Umlackierungen in der Werkstatt. */
  repaints: number;
  /** Gegessene Hotdogs am Imbiss. */
  hotdogs: number;
  /** Ausgeschaltete NPC-Ziele. */
  kills: number;
  /** Distanz zu Fuß in Metern (additiv ab v3.2). */
  distanceFootM: number;
  /** Distanz mit Fahrzeug in Metern (additiv ab v3.2). */
  distanceCarM: number;
  /** Insgesamt verdientes Geld in Dollar (additiv ab v3.2). */
  moneyEarned: number;
  /** Abgeschlossene Straßenrennen (additiv ab v3.2). */
  racesCompleted: number;
  /** Abgeschlossene Nebenjobs/Heists (additiv ab v3.2). */
  jobsCompleted: number;
  /** Entkommene Fahndungen (Fahndung endete ohne Verhaftung, additiv ab v3.2). */
  wantedEscapes: number;
  /** Ausgegebenes Geld in Dollar (additiv ab v9.4). */
  moneySpent: number;
  /** Gespräche mit Passanten auf der Straße (additiv ab v9.4). */
  pedestrianTalks: number;
  /** Container-Überfälle ohne Fahndungssterne abgeschlossen (additiv ab v9.4). */
  containerRaidsStealth: number;
  /** Vollständig abgefahrene U-Bahn-Ringe (additiv ab v9.4). */
  trainLinesCompleted: number;
}

/** Aussehen der Spielerfigur (Outfit, additiv ab v3.2). */
export interface AppearanceSave {
  outfit: OutfitId;
  /** Freigeschaltete Bonus-Outfits (Weihnachts-Update, additiv ab v3.6). */
  unlockedOutfits: OutfitId[];
  /** Kleiderschrank (additiv ab v5.6): gekaufte Teile, Frisur, 3 Outfit-Plätze. */
  wardrobe: WardrobeSave;
}

export interface SettingsSave {
  preset: GraphicsPresetName;
  /** Gesamtlautstärke (Master), 0..1. */
  volume: number;
  /** Effekt-Lautstärke, 0..1 (additiv, Standard 0.85). */
  sfxVolume: number;
  /** Umgebungs-Lautstärke, 0..1 (additiv, Standard 0.85). */
  ambienceVolume: number;
  /** Hintergrundmusik-Lautstärke, 0..1 (additiv, Standard 0.45). */
  musicVolume: number;
  /** Radio-Lautstärke, 0..1 (additiv, Standard 0.6). */
  radioVolume: number;
  /** Hintergrundmusik an/aus (additiv, Standard an). */
  musicEnabled: boolean;
  touchControls: TouchMode;
  /** Zielhilfe an/aus (Standard an). */
  aimAssist: boolean;
  /** Leichte Bewegungsunschärfe bei hoher Geschwindigkeit (Standard an, additiv ab v5.1). */
  motionBlur: boolean;
  /** Lenk-Empfindlichkeit (Standard normal). */
  steeringSensitivity: SteeringSensitivity;
  /** Kamera-Empfindlichkeit für Maus-/Touch-Blick (Standard normal). */
  lookSensitivity: LookSensitivity;
  /** Abstand der Fahrkamera (Standard medium = wie bisher). */
  carCameraDistance: CarCameraDistance;
  /** Fahrzeug-Ansicht innen/außen (Standard außen). */
  carView: CarView;
  /** Joystick analog oder digital (Standard analog). */
  joystickMode: JoystickMode;
  /** Vibrationsfeedback (Standard an auf Touch, aus auf Desktop). */
  vibration: boolean;
  /** Ducken halten oder umschalten (Standard halten; fehlt in alten Spielständen). */
  crouchMode: CrouchMode;
  /** Maus-/Touch-Blick vertikal invertieren (Standard aus). */
  invertY: boolean;
  /** Kamerawackeln bei Tempo/Unfall (Standard an). */
  cameraShake: boolean;
  /** Fahrzeug-Kamera gesamt: Nah/Mittel/Fern/Ego/Kino (Standard medium). */
  carCameraMode: CarCameraMode;
  /** Rückzentrierung der Fahrkamera (Standard normal). */
  carCameraRecenter: CarCameraRecenter;
  /** Weihnachtsmodus (Winter-Atmosphäre, Markt, Schnee; Standard an, additiv ab v3.6). */
  christmasMode: boolean;
  /** Festtage testen: Auto (echter Kalender) oder Weihnachten/Silvester erzwungen (additiv ab v6.5). */
  festivalMode: FestivalMode;
  /** Banden-Rache: Reviere können zurückerobert werden (Standard an, additiv ab v4.5). */
  gangRetaliation: boolean;
  /** Lautstärke echter Stimmen für Story und wichtige NPCs, 0..1 (additiv ab v4.9, Standard 0.8). */
  voiceVolume: number;
  /** Freie KI-Gespräche über WebLLM/WebGPU (Standard aus, additiv ab v4.9). */
  llmDialogue: boolean;
  /** Farbschema für das HUD (additiv ab v5.8, Standard 'standard'). */
  hudColorScheme: HudColorScheme;
  /** Wettereffekte (Regen, Schnee, Gewitter, Nebel) an/aus (additiv ab v7.8, Standard an). */
  weatherEffects: boolean;
  /** Bild: Sichtfeld 60..100 Grad (additiv ab v8.5, Standard 62 = bisher). */
  fov: number;
  /** Bild: Helligkeit 0,7..1,4 (additiv ab v8.5, Standard 1). */
  brightness: number;
  /** Bild: Kantenglättung (SMAA auf Hoch/Ultra) an/aus (additiv ab v8.5, Standard an). */
  antialias: boolean;
  /** Bild: Bildratenlimit 30/60/aus (additiv ab v8.5, Standard 60). */
  fpsLimit: FpsLimit;
  /** Anzeige: FPS-Zähler im HUD ein/aus (additiv ab v8.5, Standard aus). */
  showFps: boolean;
  /** Steuerung: Maus-Empfindlichkeit 0,5..2 (additiv ab v8.5, Standard 1). */
  mouseSensitivity: number;
  /** Steuerung: Touch-Wisch-Empfindlichkeit 0,5..2 (additiv ab v8.5, Standard 1). */
  touchSensitivity: number;
  /** Steuerung: freie Tastaturbelegung (additiv ab v8.5; leer = Standard). */
  keyBindings: KeyBindingMap;
  /** Steuerung: Größe der Touch-Knöpfe 0,75..1,5 (additiv ab v8.5, Standard 1). */
  touchButtonScale: number;
  /** Steuerung: Abstand der Touch-Knöpfe vom unteren Rand in px, 0..120 (additiv ab v8.5). */
  touchButtonOffset: number;
  /** Steuerung: Linkshänder-Layout (Joystick rechts, Knöpfe links; additiv ab v8.5). */
  leftHanded: boolean;
  /** Ton: alles auf einmal stumm (additiv ab v8.5, Standard aus). */
  muteAll: boolean;
  /** Anzeige: Untertitel (Radio, Story, Anrufe) an/aus (additiv ab v8.5, Standard an). */
  subtitles: boolean;
  /** Anzeige: Untertitel-Größe 0,8..1,6 (additiv ab v8.5, Standard 1). */
  subtitleScale: number;
  /** Anzeige: HUD-Skalierung 0,75..1,5 (additiv ab v8.5, Standard 1). */
  hudScale: number;
  /** Anzeige: Farbenblind-Modus mit unterscheidbaren Symbolformen (additiv ab v8.5). */
  colorblindMode: boolean;
  /** Anzeige: hoher Kontrast für HUD-Texte (additiv ab v8.5, Standard aus). */
  hudTextContrast: boolean;
  /** Hilfe: einmalige Situations-Hinweise an/aus (additiv ab v9.5, Standard an). */
  hintsEnabled: boolean;
}

export interface GarageSave {
  /** Gekaufte Fahrzeuge (Spec-IDs). Das Startauto ist immer dabei. */
  owned: string[];
  /** Tuning je Fahrzeug (Spec-ID → Tuning). NPC-Autos haben kein Tuning. */
  tuning: Record<string, VehicleTuning>;
}

export const START_OWNED_VEHICLE = 'kestrel240';

/** Kaufte Wohnungen (Safehouses) + zuletzt gekaufte Wohnung für den Respawn. */
export interface SafehouseSave {
  owned: SafehouseId[];
  last: SafehouseId | null;
}

/** NPC-Gespräche: angesprochen, abgeschlossen und erhaltene Tipps (additiv). */
export interface NpcSave {
  met: string[];
  completed: string[];
  gifts: string[];
}

/** Luft- & Wasserfahrzeuge: Renn-Ergebnisse (additiv, fehlt in alten Spielständen). */
export interface AirwaterSave {
  boatRaceWins: number;
  airRaceWins: number;
  boatRaceBestSec: number | null;
  airRaceBestSec: number | null;
  completed: string[];
}

export function createDefaultAirwaterSave(): AirwaterSave {
  return { boatRaceWins: 0, airRaceWins: 0, boatRaceBestSec: null, airRaceBestSec: null, completed: [] };
}

export function sanitizeAirwaterSave(raw: unknown): AirwaterSave {
  const source = asRecord(raw);
  const completed = cleanStringArray(source.completed, 20).filter((id) => id === 'boat' || id === 'air');
  return {
    boatRaceWins: Math.round(clampNumber(source.boatRaceWins, 0, 0, 1e6)),
    airRaceWins: Math.round(clampNumber(source.airRaceWins, 0, 0, 1e6)),
    boatRaceBestSec: clampNullable(source.boatRaceBestSec, 0, 86400),
    airRaceBestSec: clampNullable(source.airRaceBestSec, 0, 86400),
    completed,
  };
}

/** Wasser-Spielteil (additiv, ab v9.11): Bootsverleih, Angeln vom Boot, Schmuggel, Rennen, Tauchen. */
export interface WaterSportSave {
  /** Gekaufte Mietboote (Ruderboot, Motorboot, Schnellboot, Jetski). */
  ownedBoats: string[];
  /** Gemietet bis Spieltag (Boot-ID → letzter gültiger Tag). */
  rentedUntil: Record<string, number>;
  boatFishCaught: number;
  boatFishBestKg: number;
  boatFishEarned: number;
  smuggled: number;
  smugglingEarned: number;
  boatRaceWins: number;
  boatRaceBestSec: number | null;
  /** Geborgene Wrackteile/Kiste im Kiefernsee. */
  wreckParts: string[];
  diveCount: number;
  diveRewardClaimed: boolean;
  policeBoatChases: number;
}

const WATERSPORT_BOAT_IDS: readonly string[] = ['rowboat', 'speedboat', 'sportboat', 'jetski', 'sailboat'];
const WATERSPORT_DIVE_IDS: readonly string[] = ['wrack-1', 'wrack-2', 'wrack-3', 'kiste'];

export function createDefaultWaterSportSave(): WaterSportSave {
  return {
    ownedBoats: [],
    rentedUntil: {},
    boatFishCaught: 0,
    boatFishBestKg: 0,
    boatFishEarned: 0,
    smuggled: 0,
    smugglingEarned: 0,
    boatRaceWins: 0,
    boatRaceBestSec: null,
    wreckParts: [],
    diveCount: 0,
    diveRewardClaimed: false,
    policeBoatChases: 0,
  };
}

export function sanitizeWaterSportSave(raw: unknown): WaterSportSave {
  const source = asRecord(raw);
  const ownedBoats = cleanStringArray(source.ownedBoats, 10).filter((id) => WATERSPORT_BOAT_IDS.includes(id));
  const rentedRaw = asRecord(source.rentedUntil);
  const rentedUntil: Record<string, number> = {};
  for (const id of WATERSPORT_BOAT_IDS) {
    const value = rentedRaw[id];
    if (typeof value === 'number' && Number.isFinite(value)) {
      rentedUntil[id] = Math.max(0, Math.min(1e7, Math.round(value)));
    }
  }
  const wreckParts = cleanStringArray(source.wreckParts, 10).filter((id) => WATERSPORT_DIVE_IDS.includes(id));
  return {
    ownedBoats: [...new Set(ownedBoats)],
    rentedUntil,
    boatFishCaught: Math.round(clampNumber(source.boatFishCaught, 0, 0, 1e7)),
    boatFishBestKg: Math.round(clampNumber(source.boatFishBestKg, 0, 0, 500) * 100) / 100,
    boatFishEarned: Math.round(clampNumber(source.boatFishEarned, 0, 0, 1e9)),
    smuggled: Math.round(clampNumber(source.smuggled, 0, 0, 1e7)),
    smugglingEarned: Math.round(clampNumber(source.smugglingEarned, 0, 0, 1e9)),
    boatRaceWins: Math.round(clampNumber(source.boatRaceWins, 0, 0, 1e6)),
    boatRaceBestSec: clampNullable(source.boatRaceBestSec, 0, 86400),
    wreckParts: [...new Set(wreckParts)],
    diveCount: Math.round(clampNumber(source.diveCount, 0, 0, 1e7)),
    diveRewardClaimed: source.diveRewardClaimed === true,
    policeBoatChases: Math.round(clampNumber(source.policeBoatChases, 0, 0, 1e7)),
  };
}

/** Landregion Kiefernbrunn (additiv, fehlt in alten Spielständen): eingesammelte Hofkisten. */
export interface RuralSave {
  discovered: string[];
}

export function createDefaultRuralSave(): RuralSave {
  return { discovered: [] };
}

export function sanitizeRuralSave(raw: unknown): RuralSave {
  const source = asRecord(raw);
  const ids = cleanStringArray(source.discovered, 20).filter((id) => id.startsWith('kiste-'));
  return { discovered: [...new Set(ids)] };
}

/** Umland-Erweiterung (additiv, ab v9.8): Hofladen, Picknick, Stellplatz, Steinbruch, Turm. */
export type CountrysideSave = CountrysideState;

export function createDefaultCountrysideSave(): CountrysideSave {
  return createDefaultCountrysideState();
}

const COUNTRYSIDE_GOOD_IDS: ReadonlySet<string> = new Set([
  ...REGIONAL_GOODS.map((good) => good.id),
  'gestein',
]);

export function sanitizeCountrysideSave(raw: unknown): CountrysideSave {
  const source = asRecord(raw);
  const goodsRaw = asRecord(source.goods);
  const goods: Record<string, number> = {};
  for (const [id, value] of Object.entries(goodsRaw)) {
    if (!COUNTRYSIDE_GOOD_IDS.has(id)) continue;
    const count = Math.floor(clampNumber(value, 0, 0, 9999));
    if (count > 0) goods[id] = count;
  }
  return {
    shopPurchases: Math.round(clampNumber(source.shopPurchases, 0, 0, 1e6)),
    goods,
    lastGrillDay: Math.round(clampNumber(source.lastGrillDay, -999, -999, 1e9)),
    stays: Math.round(clampNumber(source.stays, 0, 0, 1e6)),
    lastStayDay: Math.round(clampNumber(source.lastStayDay, -999, -999, 1e9)),
    quarryBlasts: Math.round(clampNumber(source.quarryBlasts, 0, 0, 1e6)),
    lastBlastDay: Math.round(clampNumber(source.lastBlastDay, -999, -999, 1e9)),
    quarryThefts: Math.round(clampNumber(source.quarryThefts, 0, 0, 1e6)),
    lastTheftDay: Math.round(clampNumber(source.lastTheftDay, -999, -999, 1e9)),
    towerVisits: Math.round(clampNumber(source.towerVisits, 0, 0, 1e6)),
  };
}

/** Gespeicherter Zustand des ausgebauten Gefängnisses (additiv, ab v9.2). */
export interface PrisonComplexSave {
  x: number;
  z: number;
  hiddenSpot: string | null;
  sentenceSec: number;
  remainingSec: number;
  fine: number;
  level: number;
  privileges: number;
  failedAttempts: number;
  hasTool: boolean;
  grateProgress: number;
  grateOpen: boolean;
  hasLadder: boolean;
  ladderPlaced: boolean;
  documents: 'none' | 'ordered' | 'ready' | 'holding';
  documentsLeft: number;
  cellDoors: boolean[];
  elapsed: number;
  gateOpen: boolean;
  clues: string[];
}

export interface JusticeEscapeRoutes {
  laundry: number;
  yard: number;
  workshop: number;
  visitor: number;
}

/** Justiz & Notdienste (additiv, fehlt in alten Spielständen): Gefängnis, Strafen, Einsätze. */
export interface JusticeSave {
  arrests: number;
  escapes: number;
  bribes: number;
  finesPaid: number;
  /** Gescheiterte Ausbruchsversuche (additiv ab v9.2). */
  failedEscapes: number;
  /** Erfolgreiche Ausbrüche je Weg (additiv ab v9.2). */
  escapeRoutes: JusticeEscapeRoutes;
  emergencyJobs: number;
  emergencyEarnings: number;
  prison: {
    active: boolean;
    level: number;
    phase: 'scene' | 'cell';
    remainingSec: number;
    fine: number;
    sentenceSec: number;
    escapeMethod: 'vent' | 'bribe' | 'laundry' | 'yard' | 'workshop' | 'visitor' | null;
    escapeProgressSec: number;
    /** Ausgebautes Gefängnis (v9.2); fehlt in alten Ständen. */
    complex?: PrisonComplexSave;
  } | null;
  /** Polizei-Alltag (ab v8.9): Bußgelder, Haftbefehl, Anwalt (additiv, alte Stände bekommen Standardwerte). */
  daily: DailyPoliceSave;
}

export function createDefaultJusticeSave(): JusticeSave {
  return {
    arrests: 0,
    escapes: 0,
    bribes: 0,
    finesPaid: 0,
    failedEscapes: 0,
    escapeRoutes: { laundry: 0, yard: 0, workshop: 0, visitor: 0 },
    emergencyJobs: 0,
    emergencyEarnings: 0,
    prison: null,
    daily: createDefaultDailyPoliceSave(),
  };
}

type EscapeMethodSave = 'vent' | 'bribe' | 'laundry' | 'yard' | 'workshop' | 'visitor';

function sanitizeEscapeMethod(raw: unknown): EscapeMethodSave | null {
  if (
    raw === 'vent' ||
    raw === 'bribe' ||
    raw === 'laundry' ||
    raw === 'yard' ||
    raw === 'workshop' ||
    raw === 'visitor'
  ) {
    return raw;
  }
  return null;
}

function sanitizePrisonComplex(raw: unknown): PrisonComplexSave | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const c = asRecord(raw);
  const docs = c.documents === 'ordered' || c.documents === 'ready' || c.documents === 'holding' ? c.documents : 'none';
  return {
    x: clampNumber(c.x, 5.4, 0, 78),
    z: clampNumber(c.z, 6.2, 0, 46.5),
    hiddenSpot: typeof c.hiddenSpot === 'string' && c.hiddenSpot.length <= 40 ? c.hiddenSpot : null,
    sentenceSec: clampNumber(c.sentenceSec, 20, 0, 3600),
    remainingSec: clampNumber(c.remainingSec, 20, 0, 3600),
    fine: Math.round(clampNumber(c.fine, 150, 0, 100000)),
    level: Math.round(clampNumber(c.level, 1, 1, 5)),
    privileges: Math.round(clampNumber(c.privileges, 2, 0, 2)),
    failedAttempts: Math.round(clampNumber(c.failedAttempts, 0, 0, 999)),
    hasTool: c.hasTool === true,
    grateProgress: Math.round(clampNumber(c.grateProgress, 0, 0, 3)),
    grateOpen: c.grateOpen === true,
    hasLadder: c.hasLadder === true,
    ladderPlaced: c.ladderPlaced === true,
    documents: docs,
    documentsLeft: clampNumber(c.documentsLeft, 0, 0, 120),
    cellDoors: Array.isArray(c.cellDoors)
      ? Array.from({ length: 6 }, (_, i) => (Array.isArray(c.cellDoors) ? c.cellDoors[i] === true : false))
      : [false, false, false, false, false, false],
    elapsed: clampNumber(c.elapsed, 0, 0, 1e7),
    gateOpen: c.gateOpen === true,
    clues: cleanStringArray(c.clues, 20),
  };
}

export function sanitizeJusticeSave(raw: unknown): JusticeSave {
  const source = asRecord(raw);
  const prisonRaw = asRecord(source.prison);
  const prisonActive = source.prison !== null && prisonRaw.active === true;
  const complex = sanitizePrisonComplex(prisonRaw.complex);
  const prison: JusticeSave['prison'] = prisonActive
    ? {
        active: true,
        level: Math.round(clampNumber(prisonRaw.level, 1, 1, 5)),
        phase: prisonRaw.phase === 'scene' ? 'scene' : 'cell',
        remainingSec: clampNumber(prisonRaw.remainingSec, 20, 0, 3600),
        fine: Math.round(clampNumber(prisonRaw.fine, 150, 0, 100000)),
        sentenceSec: clampNumber(prisonRaw.sentenceSec, 20, 0, 3600),
        escapeMethod: sanitizeEscapeMethod(prisonRaw.escapeMethod),
        escapeProgressSec: clampNumber(prisonRaw.escapeProgressSec, 0, 0, 60),
        ...(complex ? { complex } : {}),
      }
    : null;
  const routesRaw = asRecord(source.escapeRoutes);
  return {
    arrests: Math.round(clampNumber(source.arrests, 0, 0, 1e6)),
    escapes: Math.round(clampNumber(source.escapes, 0, 0, 1e6)),
    bribes: Math.round(clampNumber(source.bribes, 0, 0, 1e6)),
    finesPaid: Math.round(clampNumber(source.finesPaid, 0, 0, 1e9)),
    failedEscapes: Math.round(clampNumber(source.failedEscapes, 0, 0, 1e6)),
    escapeRoutes: {
      laundry: Math.round(clampNumber(routesRaw.laundry, 0, 0, 1e6)),
      yard: Math.round(clampNumber(routesRaw.yard, 0, 0, 1e6)),
      workshop: Math.round(clampNumber(routesRaw.workshop, 0, 0, 1e6)),
      visitor: Math.round(clampNumber(routesRaw.visitor, 0, 0, 1e6)),
    },
    emergencyJobs: Math.round(clampNumber(source.emergencyJobs, 0, 0, 1e6)),
    emergencyEarnings: Math.round(clampNumber(source.emergencyEarnings, 0, 0, 1e9)),
    prison,
    daily: sanitizeDailyPoliceSave(source.daily),
  };
}

export interface GameSave {
  version: number;
  savedAt: number;
  player: PlayerSave;
  weapons: WeaponsSave;
  wanted: WantedSave;
  vehicle: VehicleSave;
  time: TimeSave;
  missions: MissionsSave;
  pickups: PickupsSave;
  stats: StatsSave;
  settings: SettingsSave;
  /** Wetterstand (früher eigener Schlüssel webgta.weather.v1). */
  weather: WeatherSave;
  /** Einmal freigeschaltete Erfolge, z. B. { firstJob: true }. */
  achievements: Record<string, boolean>;
  /** Garage: gekaufte Fahrzeuge + Tuning je Fahrzeug (fehlt in alten Spielständen). */
  garage: GarageSave;
  /** Story-Modus: Kapitel, Beats, Entscheidungen, Enden (ab SAVE_VERSION 2). */
  story: StoryState;
  /** Kaufte Wohnungen + letzte Wohnung (additiv, fehlt in alten Spielständen). */
  safehouses: SafehouseSave;
  /** Einrichtung je Wohnung (additiv, ab v6.3): alte Spielstände laden Standardmöbel. */
  furniture: FurnitureSave;
  /** Wohnungsalltag (additiv, ab v9.3): Miete, Alarmanlage, Tempo-Bonus, Nachbarn. */
  homeLife: HomeLifeSave;
  /** Bank, Kredit und Immobilien (additiv, ab v9.9): Sparkonto, Tresor, Kredit, Miete. */
  bank: BankSave;
  /** NPC-Gespräche (additiv, fehlt in alten Spielständen). */
  npcs: NpcSave;
  /** Nebenjobs, Rennen und Heist "Neon-Bank": Fortschritt, Bestzeiten, aktiver Job (additiv, ab v2.6). */
  jobs: JobsSaveData;
  /** Nebenjobs Runde 2 (ab v4.2): Stufen, Zertifikate, erledigte Aufträge (additiv). */
  jobs2: Jobs2Save;
  /** Schicht-Jobs (additiv, ab v6.2): Schichten, Rang 1–3, Aufträge, Trinkgeld je Job. */
  shifts: ShiftSave;
  /** In-Game-Handy: Nachrichten, Kontakte, Wegpunkt, Konto-Umsätze (additiv). */
  phone: PhoneSave;
  /** Luft- & Wasserfahrzeuge: Renn-Siege und Bestzeiten (additiv). */
  airwater: AirwaterSave;
  /** Wasser-Spielteil (additiv, ab v9.11): Bootsverleih, Boot-Angeln, Schmuggel, Tauchen. */
  waterSport: WaterSportSave;
  /** Ausrüstung (Weste, Helm, Taschenlampe, Nachtsicht) + Waffen-Upgrades (additiv, ab v2.8). */
  equipment: EquipmentSave;
  /** Justiz & Notdienste: Gefängnis, Strafen, Einsätze (additiv, ab v2.9). */
  justice: JusticeSave;
  /** Garagen: gekaufte Garagen + eingelagerte Fahrzeuge (additiv, ab v3.2). */
  garages: GaragesSave;
  /** Aussehen der Spielfigur (Outfit, additiv, ab v3.2). */
  appearance: AppearanceSave;
  /** Stadtleben (ab v3.3): versteckte Pakete, Stunt-Rekorde, Event-Zähler (additiv). */
  citylife: CityLifeSave;
  /** Landregion Kiefernbrunn: Hofkisten (additiv, ab v3.3). */
  rural: RuralSave;
  /** Umland-Erweiterung (additiv, ab v9.8): Orte, Hofladen, Übernachtung, Steinbruch. */
  countryside: CountrysideSave;
  /** Militärfahrzeuge (ab v3.4): Falke AH, Schusszähler, Käufe (additiv). */
  military: MilitarySave;
  /** Weihnachts-Update (ab v3.6): Geschenke, Glöckchen, Lieferung, NPCs (additiv). */
  christmas: ChristmasSave;
  /** Fest-Update (ab v6.5): Adventskalender, Fest-Event, Neujahrsgeschenk (additiv). */
  festivals: FestivalSave;
  /** Jahreszeit-Feste (ab v9.1): Erfolg, Stand-Einnahmen, gewonnene Wettbewerbe (additiv). */
  festivalYear: FestivalYearSave;
  /** Regionalflughafen (ab v3.7): gekaufte Flugzeuge, Flugstunden, Challenge-Rekorde (additiv). */
  airport: AirportSave;
  /** Nebenstory „Landluft“ rund um Kiefernbrunn (additiv, ab v3.8): Missionen, Entscheidungen, Bestzeiten. */
  landStory: LandStorySave;
  /** Banden & Reviere (additiv, ab v4.5): Respekt, Reviere, Einnahmen, Aufträge. */
  gangs: GangSave;
  /** Freizeit-Mini-Spiele (additiv, ab v4.6): Rekorde, Einsätze/Gewinne, Arcade-Highscores. */
  minigames: MinigamesSave;
  /** Wiederholbare Nebenmissionen (additiv, ab v5.1, SAVE_VERSION 3): Zähler je Auftrag. */
  sideMissions: SideMissionsSave;
  /** Straßenaufträge (additiv, ab v9.9): Zähler, Portemonnaie-Ausgang, offene Hilfen/Empfehlungen. */
  streetJobs: StreetJobsSave;
  /** Tagesaufgaben, Serie, Wochenziel, Rabattmarke (additiv, ab v9.0). */
  dailyTasks: DailyTasksSave;
  /** Eigene Firmen (additiv, ab v5.4): 6 kaufbare Betriebe, Ausbau, offene Einnahmen, Aufgaben. */
  businesses: BusinessSave;
  /** Schießstand (additiv, ab v5.7): Bestzeit, beste Trefferquote, Übungen, verdientes Geld. */
  shootingRange: ShootingRangeSave;
  /** Tutorial beim ersten Start (additiv, ab v5.9): Schritt/Fortschritt; alte Stände = erledigt. */
  tutorial: TutorialSave;
  /** Karriere (additiv, ab v6.0): 30 Erfolge + Zähler; alte Stände starten bei 0. */
  career: CareerSave;
  /** Sammlungen & Foto-Album (additiv, ab v6.1): 60 Objekte, 12 Motive, Belohnungen, Sammelansicht. */
  collections: CollectionSave;
  /** Straßenrennen (additiv, ab v6.3): Bestzeiten je Strecke, Siege, Turniere, Freischaltung. */
  races: RacesSave;
  /** Hehlerwerkstatt (additiv, ab v6.7): Transporter-Beute, verkaufte Sammelobjekte, Schwarzmarkt. */
  fence: FenceSave;
  /** Raubüberfälle mit Planung (additiv, ab v7.4): Zähler, beste Beute, letzter Spieltag je Heist. */
  heists: HeistSave;
  /** Auktionshaus Hafenkai (additiv, ab v7.5): gewonnene Gebrauchtwagen, Papiere, Ausgaben. */
  auction: AuctionSave;
  /** Werkstatt als eigener Betrieb (additiv, ab v7.5): Ausbau, Angestellter, Einnahmen, Leistungen. */
  workshopBusiness: WorkshopBusinessSave;
  /** Freizeit-Orte (additiv, ab v7.9): Angelrute, Fischsammlung, Bolzplatz, Schwimmen, Kneipe. */
  leisure: LeisureSave;
  /** Industriegebiet Ost (additiv, ab v8.8): Schicht, Überfall, Gabelstapler-Aufgabe. */
  industrie: IndustrySave;
  /** Turniere & Ligen (additiv, ab v9.6): Meisterschaft, Schießen, Angeln, Festwertung, Pokale. */
  tournaments: TournamentsSave;
}

export type LoadStatus = 'ok' | 'missing' | 'corrupt' | 'version';
export type SaveReason =
  | 'manual'
  | 'auto'
  | 'pause'
  | 'mission'
  | 'settings'
  | 'story'
  | 'safehouse'
  | 'bank'
  | 'phone'
  | 'airwater'
  | 'waterSport';

export interface LoadResult {
  status: LoadStatus;
  /** Immer ein vollständiges, gültiges Save-Objekt (bei Fehlern mit Startwerten). */
  state: GameSave;
  message: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveManagerOptions {
  storage?: StorageLike | null;
  now?: () => number;
  autoSaveMs?: number;
  /** Standard: nur im Browser einen Timer erlauben. */
  browserTimer?: boolean;
  /** Startwerte für Einstellungen, die im Spielstand fehlen (z. B. Vibration je Gerät). */
  defaultSettings?: Partial<SettingsSave>;
}

const WEAPON_IDS: readonly WeaponId[] = WEAPON_ORDER;

const DEFAULT_WEAPON_SLOTS: Record<WeaponId, WeaponSlotSave> = {
  fists: { magazine: 0, reserve: 0 },
  pistol: { magazine: 12, reserve: 24 },
  smg: { magazine: 30, reserve: 90 },
  shotgun: { magazine: 6, reserve: 18 },
  knife: { magazine: 0, reserve: 0 },
  bat: { magazine: 0, reserve: 0 },
  revolver: { magazine: 6, reserve: 18 },
  rifle: { magazine: 30, reserve: 90 },
  sniper: { magazine: 5, reserve: 15 },
  molotov: { magazine: 0, reserve: 2 },
  grenade: { magazine: 0, reserve: 2 },
  flashbang: { magazine: 0, reserve: 2 },
  smoke: { magazine: 0, reserve: 2 },
  pdw: { magazine: 24, reserve: 96 },
  carbine: { magazine: 12, reserve: 48 },
  magnum: { magazine: 8, reserve: 24 },
  mp: { magazine: 20, reserve: 80 },
  doublebarrel: { magazine: 2, reserve: 16 },
  marksman: { magazine: 10, reserve: 30 },
};

const MAX_WEAPON_AMMO = 999;

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function clampNullable(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.min(max, Math.max(min, value));
}

function cleanStringArray(value: unknown, maxItems = 200): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const text = item.slice(0, 120);
    if (!out.includes(text)) out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

export function isValidWeaponId(value: unknown): value is WeaponId {
  return typeof value === 'string' && (WEAPON_IDS as readonly string[]).includes(value);
}

export function isValidTouchMode(value: unknown): value is TouchMode {
  return value === 'auto' || value === 'on' || value === 'off';
}

export function isValidSteeringSensitivity(value: unknown): value is SteeringSensitivity {
  return value === 'low' || value === 'normal' || value === 'high';
}

export function isValidJoystickMode(value: unknown): value is JoystickMode {
  return value === 'analog' || value === 'digital';
}

export function isValidLookSensitivity(value: unknown): value is LookSensitivity {
  return value === 'low' || value === 'normal' || value === 'high';
}

export function isValidCarCameraDistance(value: unknown): value is CarCameraDistance {
  return value === 'near' || value === 'medium' || value === 'far';
}

export function isValidCarView(value: unknown): value is CarView {
  return value === 'exterior' || value === 'interior';
}

export function isValidCarCameraMode(value: unknown): value is CarCameraMode {
  return (
    value === 'near' ||
    value === 'medium' ||
    value === 'far' ||
    value === 'ego' ||
    value === 'cinematic'
  );
}

export function isValidCarCameraRecenter(value: unknown): value is CarCameraRecenter {
  return value === 'off' || value === 'low' || value === 'normal' || value === 'high';
}

export function isValidCrouchMode(value: unknown): value is CrouchMode {
  return value === 'hold' || value === 'toggle';
}

/** Schaltet die Fahrzeug-Ansicht um (außen ↔ innen). */
export function toggleCarView(view: CarView): CarView {
  return view === 'interior' ? 'exterior' : 'interior';
}

/** Skalenfaktor für die Blickgeschwindigkeit (Niedrig 0,6 / Normal 1 / Hoch 1,5). */
export function lookSensitivityFactor(value: LookSensitivity): number {
  return LOOK_SENSITIVITY_FACTORS[value] ?? 1;
}

/** Abstandsfaktor der Fahrkamera (Nah 0,8 / Mittel 1 / Weit 1,3). */
export function carCameraDistanceFactor(value: CarCameraDistance): number {
  return CAR_CAMERA_DISTANCE_SCALES[value] ?? 1;
}

/**
 * Einheit der Fahndung: Events des WantedSystem liefern Hitze 0..100,
 * der Spielstand speichert sie normalisiert 0..1 (wie settings.volume).
 */
export function heatToSave(heat: number): number {
  if (typeof heat !== 'number' || !Number.isFinite(heat)) return 0;
  return Math.min(1, Math.max(0, heat / 100));
}

function isPresetName(value: unknown): value is GraphicsPresetName {
  return value === 'low' || value === 'medium' || value === 'high' || value === 'ultra';
}

export function isValidHudColorScheme(value: unknown): value is HudColorScheme {
  return value === 'standard' || value === 'contrast' || value === 'light';
}

function defaultSettingsWith(overrides?: Partial<SettingsSave>): SettingsSave {
  const base: SettingsSave = {
    preset: 'medium',
    volume: 0.7,
    ...DEFAULT_SOUND_SETTINGS,
    touchControls: 'auto',
    aimAssist: true,
    motionBlur: true,
    steeringSensitivity: 'normal',
    lookSensitivity: 'normal',
    carCameraDistance: 'medium',
    carView: 'exterior',
    joystickMode: 'analog',
    vibration: false,
    crouchMode: 'hold',
    invertY: false,
    cameraShake: true,
    carCameraMode: 'medium',
    carCameraRecenter: 'normal',
    christmasMode: true,
    festivalMode: 'auto',
    gangRetaliation: true,
    voiceVolume: 0.8,
    llmDialogue: false,
    hudColorScheme: DEFAULT_HUD_COLOR_SCHEME,
    weatherEffects: true,
    fov: DEFAULT_FOV,
    brightness: DEFAULT_BRIGHTNESS,
    antialias: true,
    fpsLimit: DEFAULT_FPS_LIMIT,
    showFps: false,
    mouseSensitivity: DEFAULT_MOUSE_SENSITIVITY,
    touchSensitivity: DEFAULT_TOUCH_SENSITIVITY,
    keyBindings: {},
    touchButtonScale: DEFAULT_TOUCH_BUTTON_SCALE,
    touchButtonOffset: DEFAULT_TOUCH_BUTTON_OFFSET,
    leftHanded: false,
    muteAll: false,
    subtitles: true,
    subtitleScale: DEFAULT_SUBTITLE_SCALE,
    hudScale: DEFAULT_HUD_SCALE,
    colorblindMode: false,
    hudTextContrast: false,
    hintsEnabled: true,
  };
  if (!overrides) return base;
  if (isPresetName(overrides.preset)) base.preset = overrides.preset;
  if (typeof overrides.volume === 'number' && Number.isFinite(overrides.volume)) {
    base.volume = Math.max(0, Math.min(1, overrides.volume));
  }
  const soundOverrides = sanitizeSoundSettings(overrides);
  base.sfxVolume = soundOverrides.sfxVolume;
  base.ambienceVolume = soundOverrides.ambienceVolume;
  base.musicVolume = soundOverrides.musicVolume;
  base.radioVolume = soundOverrides.radioVolume;
  base.musicEnabled = soundOverrides.musicEnabled;
  if (isValidTouchMode(overrides.touchControls)) base.touchControls = overrides.touchControls;
  if (typeof overrides.aimAssist === 'boolean') base.aimAssist = overrides.aimAssist;
  if (typeof overrides.motionBlur === 'boolean') base.motionBlur = overrides.motionBlur;
  if (isValidSteeringSensitivity(overrides.steeringSensitivity)) {
    base.steeringSensitivity = overrides.steeringSensitivity;
  }
  if (isValidLookSensitivity(overrides.lookSensitivity)) {
    base.lookSensitivity = overrides.lookSensitivity;
  }
  if (isValidCarCameraDistance(overrides.carCameraDistance)) {
    base.carCameraDistance = overrides.carCameraDistance;
  }
  if (isValidCarView(overrides.carView)) {
    base.carView = overrides.carView;
  }
  if (isValidJoystickMode(overrides.joystickMode)) base.joystickMode = overrides.joystickMode;
  if (typeof overrides.vibration === 'boolean') base.vibration = overrides.vibration;
  if (isValidCrouchMode(overrides.crouchMode)) base.crouchMode = overrides.crouchMode;
  if (typeof overrides.invertY === 'boolean') base.invertY = overrides.invertY;
  if (typeof overrides.cameraShake === 'boolean') base.cameraShake = overrides.cameraShake;
  if (isValidCarCameraMode(overrides.carCameraMode)) base.carCameraMode = overrides.carCameraMode;
  if (isValidCarCameraRecenter(overrides.carCameraRecenter)) {
    base.carCameraRecenter = overrides.carCameraRecenter;
  }
  if (typeof overrides.christmasMode === 'boolean') base.christmasMode = overrides.christmasMode;
  if (typeof overrides.gangRetaliation === 'boolean') base.gangRetaliation = overrides.gangRetaliation;
  if (typeof overrides.voiceVolume === 'number' && Number.isFinite(overrides.voiceVolume)) {
    base.voiceVolume = Math.max(0, Math.min(1, overrides.voiceVolume));
  }
  if (typeof overrides.llmDialogue === 'boolean') base.llmDialogue = overrides.llmDialogue;
  if (isValidHudColorScheme(overrides.hudColorScheme)) base.hudColorScheme = overrides.hudColorScheme;
  if (overrides.fov !== undefined) base.fov = clampFov(overrides.fov, base.fov);
  if (overrides.brightness !== undefined) base.brightness = clampBrightness(overrides.brightness, base.brightness);
  if (typeof overrides.antialias === 'boolean') base.antialias = overrides.antialias;
  if (isValidFpsLimit(overrides.fpsLimit)) base.fpsLimit = overrides.fpsLimit;
  if (typeof overrides.showFps === 'boolean') base.showFps = overrides.showFps;
  if (overrides.mouseSensitivity !== undefined) base.mouseSensitivity = clampMouseSensitivity(overrides.mouseSensitivity, base.mouseSensitivity);
  if (overrides.touchSensitivity !== undefined) base.touchSensitivity = clampTouchSensitivity(overrides.touchSensitivity, base.touchSensitivity);
  if (overrides.keyBindings !== undefined) base.keyBindings = sanitizeKeyBindings(overrides.keyBindings);
  if (overrides.touchButtonScale !== undefined) base.touchButtonScale = clampTouchButtonScale(overrides.touchButtonScale, base.touchButtonScale);
  if (overrides.touchButtonOffset !== undefined) base.touchButtonOffset = clampTouchButtonOffset(overrides.touchButtonOffset, base.touchButtonOffset);
  if (typeof overrides.leftHanded === 'boolean') base.leftHanded = overrides.leftHanded;
  if (typeof overrides.muteAll === 'boolean') base.muteAll = overrides.muteAll;
  if (typeof overrides.subtitles === 'boolean') base.subtitles = overrides.subtitles;
  if (overrides.subtitleScale !== undefined) base.subtitleScale = clampSubtitleScale(overrides.subtitleScale, base.subtitleScale);
  if (overrides.hudScale !== undefined) base.hudScale = clampHudScale(overrides.hudScale, base.hudScale);
  if (typeof overrides.colorblindMode === 'boolean') base.colorblindMode = overrides.colorblindMode;
  if (typeof overrides.hudTextContrast === 'boolean') base.hudTextContrast = overrides.hudTextContrast;
  if (typeof overrides.hintsEnabled === 'boolean') base.hintsEnabled = overrides.hintsEnabled;
  return base;
}

/** Startwerte für einen neuen Spielstand (Neon Bay). */
export function createDefaultSave(nowMs = 0, defaultSettings?: Partial<SettingsSave>): GameSave {
  return {
    version: SAVE_VERSION,
    savedAt: nowMs,
    player: {
      x: 0,
      y: 0,
      z: 0,
      heading: 0,
      health: 100,
      armor: 0,
      cash: PLAYER_TUNING.startCash,
      stamina: 100,
      medkits: 0,
    },
    weapons: {
      active: 'fists',
      owned: ['fists', 'pistol'],
      slots: {
        fists: { ...DEFAULT_WEAPON_SLOTS.fists },
        pistol: { ...DEFAULT_WEAPON_SLOTS.pistol },
        smg: { ...DEFAULT_WEAPON_SLOTS.smg },
        shotgun: { ...DEFAULT_WEAPON_SLOTS.shotgun },
        knife: { ...DEFAULT_WEAPON_SLOTS.knife },
        bat: { ...DEFAULT_WEAPON_SLOTS.bat },
        revolver: { ...DEFAULT_WEAPON_SLOTS.revolver },
        rifle: { ...DEFAULT_WEAPON_SLOTS.rifle },
        sniper: { ...DEFAULT_WEAPON_SLOTS.sniper },
        molotov: { ...DEFAULT_WEAPON_SLOTS.molotov },
        grenade: { ...DEFAULT_WEAPON_SLOTS.grenade },
        flashbang: { ...DEFAULT_WEAPON_SLOTS.flashbang },
        smoke: { ...DEFAULT_WEAPON_SLOTS.smoke },
        pdw: { ...DEFAULT_WEAPON_SLOTS.pdw },
        carbine: { ...DEFAULT_WEAPON_SLOTS.carbine },
        magnum: { ...DEFAULT_WEAPON_SLOTS.magnum },
        mp: { ...DEFAULT_WEAPON_SLOTS.mp },
        doublebarrel: { ...DEFAULT_WEAPON_SLOTS.doublebarrel },
        marksman: { ...DEFAULT_WEAPON_SLOTS.marksman },
      },
    },
    wanted: { level: 0, heat: 0, inPursuit: false },
    vehicle: { id: null, name: null, health: 0, x: 0, y: 0, z: 0, heading: 0, color: 0 },
    time: { hours: 17.5, day: 1 },
    missions: {
      completed: [],
      failed: [],
      active: null,
      checkpointIndex: 0,
      timeLeftSec: 0,
      packageCondition: 100,
      shadowTargetX: null,
      shadowTargetZ: null,
      shadowTargetHeading: null,
      shadowTargetArrived: false,
    },
    pickups: { collected: [] },
    stats: {
      playTimeSec: 0,
      distanceM: 0,
      shotsFired: 0,
      missionsCompleted: 0,
      bustedCount: 0,
      wastedCount: 0,
      taxiJobs: 0,
      repairs: 0,
      repaints: 0,
      hotdogs: 0,
      kills: 0,
      distanceFootM: 0,
      distanceCarM: 0,
      moneyEarned: 0,
      racesCompleted: 0,
      jobsCompleted: 0,
      wantedEscapes: 0,
      moneySpent: 0,
      pedestrianTalks: 0,
      containerRaidsStealth: 0,
      trainLinesCompleted: 0,
    },
    settings: defaultSettingsWith(defaultSettings),
    weather: { kind: 'clear', auto: true, season: 'spring' },
    achievements: {},
    garage: { owned: [START_OWNED_VEHICLE], tuning: {} },
    story: createDefaultStoryState(),
    safehouses: { owned: [], last: null },
    furniture: createDefaultFurnitureSave(),
    homeLife: createDefaultHomeLifeSave(),
    bank: createDefaultBankSave(),
    npcs: { met: [], completed: [], gifts: [] },
    jobs: createDefaultJobsSave(),
    jobs2: createDefaultJobs2Save(),
    shifts: createDefaultShiftSave(),
    phone: createDefaultPhoneSave(),
    airwater: createDefaultAirwaterSave(),
    waterSport: createDefaultWaterSportSave(),
    equipment: { owned: [], upgrades: {}, weaponSlots: defaultWeaponSlots(['fists', 'pistol']) },
    justice: createDefaultJusticeSave(),
    garages: createDefaultGaragesSave(),
    appearance: { outfit: 'klassik', unlockedOutfits: [], wardrobe: createDefaultWardrobeSave() },
    citylife: createDefaultCityLifeSave(),
    rural: createDefaultRuralSave(),
    countryside: createDefaultCountrysideSave(),
    military: createDefaultMilitarySave(),
    christmas: createDefaultChristmasSave(),
    festivals: createDefaultFestivalSave(),
    festivalYear: createDefaultFestivalYearSave(),
    airport: createDefaultAirportSave(),
    landStory: createDefaultLandStorySave(),
    gangs: createDefaultGangSave(),
    minigames: createDefaultMinigamesSave(),
    sideMissions: createDefaultSideMissionsSave(),
    streetJobs: createDefaultStreetJobsSave(),
    dailyTasks: createDefaultDailyTasksSave(),
    businesses: createDefaultBusinessSave(),
    shootingRange: createDefaultShootingRangeSave(),
    tutorial: createDefaultTutorialSave(),
    career: createDefaultCareerSave(),
    collections: createDefaultCollectionSave(),
    races: createDefaultRacesSave(),
    fence: createDefaultFenceSave(),
    heists: createDefaultHeistSave(),
    auction: createDefaultAuctionSave(),
    workshopBusiness: createDefaultWorkshopBusinessSave(),
    leisure: createDefaultLeisureSave(),
    industrie: createDefaultIndustrySave(),
    tournaments: createDefaultTournamentsSave(),
  };
}

/**
 * Pflicht-Migration: bringt ältere Spielstände auf SAVE_VERSION 3.
 * Unbekannte Felder (z. B. garage, tuning, carView oder spätere Erweiterungen)
 * bleiben vollständig erhalten. Version 1 und 2 bekommen Story-Feld und
 * additive Nebenmissions-Daten; bereits
 * erledigte Missionen werden als erledigte Beats übernommen.
 * Gibt null zurück, wenn die Version unbekannt ist.
 */
export function migrateSave(raw: unknown): Record<string, unknown> | null {
  if (!isRecord(raw)) return null;
  const version = raw.version;
  if (version === SAVE_VERSION) return { ...raw };
  if (version === 1 || version === 2) {
    const missionsRaw = asRecord(raw.missions);
    const completed = Array.isArray(missionsRaw.completed)
      ? missionsRaw.completed.filter((item): item is string => typeof item === 'string')
      : [];
    return {
      ...raw,
      version: SAVE_VERSION,
      story: migrateStorySave(raw.story, completed),
      sideMissions: sanitizeSideMissionsSave(asRecord(raw).sideMissions),
    };
  }
  return null;
}

/** Füllt fehlende Felder aus einem beliebigen Objekt mit Startwerten auf. */
export function sanitizeSave(raw: unknown, fallbackSettings?: Partial<SettingsSave>): GameSave {
  const base = createDefaultSave();
  const root = asRecord(raw);

  const playerRaw = asRecord(root.player);
  const player: PlayerSave = {
    x: clampNumber(playerRaw.x, base.player.x, -100000, 100000),
    y: clampNumber(playerRaw.y, base.player.y, -1000, 10000),
    z: clampNumber(playerRaw.z, base.player.z, -100000, 100000),
    heading: clampNumber(playerRaw.heading, base.player.heading, -Math.PI * 4, Math.PI * 4),
    health: clampNumber(playerRaw.health, base.player.health, 0, 100),
    armor: clampNumber(playerRaw.armor, base.player.armor, 0, 150),
    cash: Math.round(clampNumber(playerRaw.cash, base.player.cash, 0, 1e12)),
    stamina: clampNumber(playerRaw.stamina, base.player.stamina, 0, 100),
    medkits: Math.round(clampNumber(playerRaw.medkits, 0, 0, 9)),
  };

  const weaponsRaw = asRecord(root.weapons);
  const slotsRaw = asRecord(weaponsRaw.slots);
  const ownedRaw = Array.isArray(weaponsRaw.owned) ? weaponsRaw.owned : base.weapons.owned;
  const owned: WeaponId[] = [];
  for (const id of ownedRaw) {
    if (isValidWeaponId(id) && !owned.includes(id)) owned.push(id);
  }
  if (!owned.includes('fists')) owned.unshift('fists');
  const slots = {} as Record<WeaponId, WeaponSlotSave>;
  for (const id of WEAPON_IDS) {
    const slotRaw = asRecord(slotsRaw[id]);
    const fallback = DEFAULT_WEAPON_SLOTS[id];
    slots[id] = {
      magazine: Math.round(clampNumber(slotRaw.magazine, fallback.magazine, 0, MAX_WEAPON_AMMO)),
      reserve: Math.round(clampNumber(slotRaw.reserve, fallback.reserve, 0, MAX_WEAPON_AMMO)),
    };
  }
  let active: WeaponId = isValidWeaponId(weaponsRaw.active) ? weaponsRaw.active : base.weapons.active;
  if (!owned.includes(active)) active = 'fists';
  const weapons: WeaponsSave = { active, owned, slots };

  const wantedRaw = asRecord(root.wanted);
  const wanted: WantedSave = {
    level: Math.round(clampNumber(wantedRaw.level, base.wanted.level, 0, 5)),
    heat: clampNumber(wantedRaw.heat, base.wanted.heat, 0, 1),
    inPursuit: wantedRaw.inPursuit === true,
  };

  const vehicleRaw = asRecord(root.vehicle);
  const vehicle: VehicleSave = {
    id: typeof vehicleRaw.id === 'string' ? vehicleRaw.id.slice(0, 80) : null,
    name: typeof vehicleRaw.name === 'string' ? vehicleRaw.name.slice(0, 80) : null,
    health: clampNumber(vehicleRaw.health, base.vehicle.health, 0, 10000),
    x: clampNumber(vehicleRaw.x, 0, -100000, 100000),
    y: clampNumber(vehicleRaw.y, 0, -1000, 10000),
    z: clampNumber(vehicleRaw.z, 0, -100000, 100000),
    heading: clampNumber(vehicleRaw.heading, 0, -Math.PI * 4, Math.PI * 4),
    color: Math.round(clampNumber(vehicleRaw.color, 0, 0, 0xffffff)),
  };

  const timeRaw = asRecord(root.time);
  const hoursRaw = clampNumber(timeRaw.hours, base.time.hours, 0, 24);
  const time: TimeSave = {
    hours: hoursRaw >= 24 ? 0 : hoursRaw,
    day: Math.round(clampNumber(timeRaw.day, base.time.day, 1, 100000)),
  };

  const missionsRaw = asRecord(root.missions);
  const completed = cleanStringArray(missionsRaw.completed);
  // Alte Spielstände: erledigte Missionen dürfen nicht zusätzlich als fehlgeschlagen gelten.
  const failed = cleanStringArray(missionsRaw.failed).filter((id) => !completed.includes(id));
  const missions: MissionsSave = {
    completed,
    failed,
    active: typeof missionsRaw.active === 'string' ? missionsRaw.active.slice(0, 80) : null,
    checkpointIndex: Math.round(clampNumber(missionsRaw.checkpointIndex, 0, 0, 1000)),
    timeLeftSec: clampNumber(missionsRaw.timeLeftSec, 0, 0, 3600),
    packageCondition: clampNumber(missionsRaw.packageCondition, 100, 0, 100),
    shadowTargetX: clampNullable(missionsRaw.shadowTargetX, -100000, 100000),
    shadowTargetZ: clampNullable(missionsRaw.shadowTargetZ, -100000, 100000),
    shadowTargetHeading: clampNullable(missionsRaw.shadowTargetHeading, -Math.PI * 4, Math.PI * 4),
    shadowTargetArrived: missionsRaw.shadowTargetArrived === true,
  };

  const pickupsRaw = asRecord(root.pickups);
  const pickups: PickupsSave = { collected: cleanStringArray(pickupsRaw.collected, 1000) };

  const statsRaw = asRecord(root.stats);
  const stats: StatsSave = {
    playTimeSec: clampNumber(statsRaw.playTimeSec, base.stats.playTimeSec, 0, 1e9),
    distanceM: clampNumber(statsRaw.distanceM, base.stats.distanceM, 0, 1e9),
    shotsFired: Math.round(clampNumber(statsRaw.shotsFired, base.stats.shotsFired, 0, 1e9)),
    missionsCompleted: Math.round(
      clampNumber(statsRaw.missionsCompleted, base.stats.missionsCompleted, 0, 1e6),
    ),
    bustedCount: Math.round(clampNumber(statsRaw.bustedCount, base.stats.bustedCount, 0, 1e6)),
    wastedCount: Math.round(clampNumber(statsRaw.wastedCount, base.stats.wastedCount, 0, 1e6)),
    taxiJobs: Math.round(clampNumber(statsRaw.taxiJobs, base.stats.taxiJobs, 0, 1e6)),
    repairs: Math.round(clampNumber(statsRaw.repairs, base.stats.repairs, 0, 1e6)),
    repaints: Math.round(clampNumber(statsRaw.repaints, base.stats.repaints, 0, 1e6)),
    hotdogs: Math.round(clampNumber(statsRaw.hotdogs, base.stats.hotdogs, 0, 1e6)),
    kills: Math.round(clampNumber(statsRaw.kills, base.stats.kills, 0, 1e6)),
    distanceFootM: clampNumber(statsRaw.distanceFootM, 0, 0, 1e9),
    distanceCarM: clampNumber(statsRaw.distanceCarM, 0, 0, 1e9),
    moneyEarned: Math.round(clampNumber(statsRaw.moneyEarned, 0, 0, 1e12)),
    racesCompleted: Math.round(clampNumber(statsRaw.racesCompleted, 0, 0, 1e6)),
    jobsCompleted: Math.round(clampNumber(statsRaw.jobsCompleted, 0, 0, 1e6)),
    wantedEscapes: Math.round(clampNumber(statsRaw.wantedEscapes, 0, 0, 1e6)),
    moneySpent: Math.round(clampNumber(statsRaw.moneySpent, 0, 0, 1e12)),
    pedestrianTalks: Math.round(clampNumber(statsRaw.pedestrianTalks, 0, 0, 1e6)),
    containerRaidsStealth: Math.round(clampNumber(statsRaw.containerRaidsStealth, 0, 0, 1e6)),
    trainLinesCompleted: Math.round(clampNumber(statsRaw.trainLinesCompleted, 0, 0, 1e6)),
  };

  const settingsRaw = asRecord(root.settings);
  const fallback = defaultSettingsWith(fallbackSettings);
  const savedCarView: CarView = isValidCarView(settingsRaw.carView)
    ? settingsRaw.carView
    : fallback.carView;
  const savedCarDistance: CarCameraDistance = isValidCarCameraDistance(settingsRaw.carCameraDistance)
    ? settingsRaw.carCameraDistance
    : fallback.carCameraDistance;
  // Alte Spielstände ohne carCameraMode: aus Ansicht/Abstand ableiten (Ego, wenn innen).
  const derivedCarMode: CarCameraMode =
    savedCarView === 'interior' ? 'ego' : savedCarDistance;
  const sound = sanitizeSoundSettings({ ...fallback, ...settingsRaw });
  const settings: SettingsSave = {
    preset: isPresetName(settingsRaw.preset) ? settingsRaw.preset : fallback.preset,
    volume: clampNumber(settingsRaw.volume, fallback.volume, 0, 1),
    sfxVolume: sound.sfxVolume,
    ambienceVolume: sound.ambienceVolume,
    musicVolume: sound.musicVolume,
    radioVolume: sound.radioVolume,
    musicEnabled: sound.musicEnabled,
    touchControls: isValidTouchMode(settingsRaw.touchControls)
      ? settingsRaw.touchControls
      : fallback.touchControls,
    aimAssist: typeof settingsRaw.aimAssist === 'boolean' ? settingsRaw.aimAssist : fallback.aimAssist,
    motionBlur: typeof settingsRaw.motionBlur === 'boolean' ? settingsRaw.motionBlur : fallback.motionBlur,
    steeringSensitivity: isValidSteeringSensitivity(settingsRaw.steeringSensitivity)
      ? settingsRaw.steeringSensitivity
      : fallback.steeringSensitivity,
    lookSensitivity: isValidLookSensitivity(settingsRaw.lookSensitivity)
      ? settingsRaw.lookSensitivity
      : fallback.lookSensitivity,
    carCameraDistance: isValidCarCameraDistance(settingsRaw.carCameraDistance)
      ? settingsRaw.carCameraDistance
      : fallback.carCameraDistance,
    carView: savedCarView,
    joystickMode: isValidJoystickMode(settingsRaw.joystickMode)
      ? settingsRaw.joystickMode
      : fallback.joystickMode,
    vibration: typeof settingsRaw.vibration === 'boolean' ? settingsRaw.vibration : fallback.vibration,
    crouchMode: isValidCrouchMode(settingsRaw.crouchMode) ? settingsRaw.crouchMode : fallback.crouchMode,
    invertY: typeof settingsRaw.invertY === 'boolean' ? settingsRaw.invertY : fallback.invertY,
    cameraShake:
      typeof settingsRaw.cameraShake === 'boolean' ? settingsRaw.cameraShake : fallback.cameraShake,
    carCameraMode: isValidCarCameraMode(settingsRaw.carCameraMode)
      ? settingsRaw.carCameraMode
      : derivedCarMode,
    carCameraRecenter: isValidCarCameraRecenter(settingsRaw.carCameraRecenter)
      ? settingsRaw.carCameraRecenter
      : fallback.carCameraRecenter,
    christmasMode:
      typeof settingsRaw.christmasMode === 'boolean' ? settingsRaw.christmasMode : fallback.christmasMode,
    festivalMode: isFestivalMode(settingsRaw.festivalMode) ? settingsRaw.festivalMode : fallback.festivalMode,
    gangRetaliation:
      typeof settingsRaw.gangRetaliation === 'boolean' ? settingsRaw.gangRetaliation : fallback.gangRetaliation,
    voiceVolume: clampNumber(settingsRaw.voiceVolume, fallback.voiceVolume, 0, 1),
    llmDialogue:
      typeof settingsRaw.llmDialogue === 'boolean' ? settingsRaw.llmDialogue : fallback.llmDialogue,
    hudColorScheme: isValidHudColorScheme(settingsRaw.hudColorScheme)
      ? settingsRaw.hudColorScheme
      : fallback.hudColorScheme,
    weatherEffects:
      typeof settingsRaw.weatherEffects === 'boolean' ? settingsRaw.weatherEffects : fallback.weatherEffects,
    fov: clampFov(settingsRaw.fov, fallback.fov),
    brightness: clampBrightness(settingsRaw.brightness, fallback.brightness),
    antialias: typeof settingsRaw.antialias === 'boolean' ? settingsRaw.antialias : fallback.antialias,
    fpsLimit: isValidFpsLimit(settingsRaw.fpsLimit) ? settingsRaw.fpsLimit : fallback.fpsLimit,
    showFps: typeof settingsRaw.showFps === 'boolean' ? settingsRaw.showFps : fallback.showFps,
    mouseSensitivity: clampMouseSensitivity(settingsRaw.mouseSensitivity, fallback.mouseSensitivity),
    touchSensitivity: clampTouchSensitivity(settingsRaw.touchSensitivity, fallback.touchSensitivity),
    keyBindings: sanitizeKeyBindings(settingsRaw.keyBindings),
    touchButtonScale: clampTouchButtonScale(settingsRaw.touchButtonScale, fallback.touchButtonScale),
    touchButtonOffset: clampTouchButtonOffset(settingsRaw.touchButtonOffset, fallback.touchButtonOffset),
    leftHanded: typeof settingsRaw.leftHanded === 'boolean' ? settingsRaw.leftHanded : fallback.leftHanded,
    muteAll: typeof settingsRaw.muteAll === 'boolean' ? settingsRaw.muteAll : fallback.muteAll,
    subtitles: typeof settingsRaw.subtitles === 'boolean' ? settingsRaw.subtitles : fallback.subtitles,
    subtitleScale: clampSubtitleScale(settingsRaw.subtitleScale, fallback.subtitleScale),
    hudScale: clampHudScale(settingsRaw.hudScale, fallback.hudScale),
    colorblindMode:
      typeof settingsRaw.colorblindMode === 'boolean' ? settingsRaw.colorblindMode : fallback.colorblindMode,
    hudTextContrast:
      typeof settingsRaw.hudTextContrast === 'boolean' ? settingsRaw.hudTextContrast : fallback.hudTextContrast,
    hintsEnabled:
      typeof settingsRaw.hintsEnabled === 'boolean' ? settingsRaw.hintsEnabled : fallback.hintsEnabled,
  };

  const weatherRaw = asRecord(root.weather);
  const weather: WeatherSave = {
    kind: isWeatherKind(weatherRaw.kind) ? weatherRaw.kind : base.weather.kind,
    auto: typeof weatherRaw.auto === 'boolean' ? weatherRaw.auto : base.weather.auto,
    season: isSeason(weatherRaw.season) ? weatherRaw.season : seasonForDay(time.day),
  };

  const achievements = cleanAchievementRecord(root.achievements);

  // Garage: alte Spielstände haben kein garage-Feld → Startauto (und ggf. das gespeicherte Auto) übernehmen.
  const garageRaw = asRecord(root.garage);
  const knownSpecIds = garageSpecIds();
  const ownedSet = new Set<string>([START_OWNED_VEHICLE]);
  if (Array.isArray(garageRaw.owned)) {
    for (const item of garageRaw.owned) {
      if (typeof item === 'string' && knownSpecIds.includes(item)) ownedSet.add(item);
    }
  }
  if (typeof vehicle.name === 'string') {
    for (const spec of Object.values(VEHICLE_SPECS)) {
      if (spec.name === vehicle.name) ownedSet.add(spec.id);
    }
  }
  if (typeof vehicle.id === 'string') {
    const baseId = vehicle.id.split('_')[0] ?? '';
    if (knownSpecIds.includes(baseId)) ownedSet.add(baseId);
  }
  const tuningRaw = asRecord(garageRaw.tuning);
  const tuning: Record<string, VehicleTuning> = {};
  for (const [specId, value] of Object.entries(tuningRaw)) {
    if (!knownSpecIds.includes(specId)) continue;
    tuning[specId] = sanitizeTuning(value);
  }
  const garage: GarageSave = { ...(garageRaw as Partial<GarageSave>), owned: [...ownedSet], tuning };
  const story = sanitizeStoryState(root.story, missions.completed);

  // Wohnungen (additiv): alte Spielstände ohne safehouses bekommen eine leere Liste.
  const safehousesRaw = asRecord(root.safehouses);
  const ownedSafehouses: SafehouseId[] = [];
  if (Array.isArray(safehousesRaw.owned)) {
    for (const item of safehousesRaw.owned) {
      if (isSafehouseId(item) && !ownedSafehouses.includes(item)) ownedSafehouses.push(item);
    }
  }
  const lastSafehouse =
    isSafehouseId(safehousesRaw.last) && ownedSafehouses.includes(safehousesRaw.last)
      ? safehousesRaw.last
      : null;
  const safehouses: SafehouseSave = { owned: ownedSafehouses, last: lastSafehouse };
  // Einrichtung (additiv, ab v6.3): fehlt sie in einem alten Spielstand, gibt es Standardmöbel.
  const furniture: FurnitureSave = sanitizeFurnitureSave(root.furniture);
  // Wohnungsalltag (additiv, ab v9.3): alte Spielstände starten ohne Miete/Alarm.
  const homeLife: HomeLifeSave = sanitizeHomeLifeSave(root.homeLife);
  // Bank, Kredit und Immobilien (additiv, ab v9.9): alte Spielstände starten mit leeren Konten.
  const bank: BankSave = sanitizeBankSave(root.bank);

  // NPC-Gespräche (additiv): alte Spielstände ohne npcs bekommen leere Listen.
  const npcsRaw = asRecord(root.npcs);
  const cleanNpcIds = (value: unknown): string[] =>
    cleanStringArray(value, 100).filter((id) => isKnownNpcId(id) || isKnownInteriorNpcId(id));
  const npcs: NpcSave = {
    met: cleanNpcIds(npcsRaw.met),
    completed: cleanNpcIds(npcsRaw.completed),
    gifts: cleanNpcIds(npcsRaw.gifts),
  };

  // Nebenjobs/Rennen/Heist (additiv): alte Spielstände ohne jobs bekommen Standardwerte.
  const jobs: JobsSaveData = sanitizeJobsSave(root.jobs);
  // Nebenjobs Runde 2 (additiv, ab v4.2): alte Spielstände ohne jobs2 bekommen Standardwerte.
  const jobs2: Jobs2Save = sanitizeJobs2Save(root.jobs2);
  // Schicht-Jobs (additiv, ab v6.2): alte Spielstände ohne shifts starten bei Rang 1.
  const shifts: ShiftSave = sanitizeShiftSave(root.shifts);

  // Handy (additiv): alte Spielstände ohne phone bekommen leere Listen.
  const phone: PhoneSave = sanitizePhoneSave(root.phone);
  // Luft & Wasser (additiv): alte Spielstände ohne airwater bekommen leere Renndaten.
  const airwater: AirwaterSave = sanitizeAirwaterSave(root.airwater);
  // Wasser-Spielteil (additiv, ab v9.11): alte Spielstände starten ohne Boote/Wrackteile.
  const waterSport: WaterSportSave = sanitizeWaterSportSave(root.waterSport);
  // Justiz & Notdienste (additiv): alte Spielstände ohne justice bekommen Standardwerte.
  const justice: JusticeSave = sanitizeJusticeSave(root.justice);
  // Stadtleben (additiv): alte Spielstände ohne citylife bekommen leere Paket-/Stunt-Daten.
  const citylife: CityLifeSave = sanitizeCityLifeSave(root.citylife);
  // Landregion (additiv): alte Spielstände ohne rural bekommen eine leere Kistenliste.
  const rural: RuralSave = sanitizeRuralSave(root.rural);
  // Umland-Erweiterung (additiv, ab v9.8): alte Spielstände ohne countryside starten leer.
  const countryside: CountrysideSave = sanitizeCountrysideSave(root.countryside);
  const military: MilitarySave = sanitizeMilitarySave(root.military);
  // Flughafen (additiv, ab v3.7): alte Spielstände ohne airport bekommen leere Listen.
  const airport: AirportSave = sanitizeAirportSave(root.airport);
  // Nebenstory „Landluft“ (additiv): alte Spielstände bekommen leere Listen.
  const landStory: LandStorySave = sanitizeLandStorySave(root.landStory);
  // Banden & Reviere (additiv, ab v4.5): alte Spielstände ohne gangs bekommen Standardwerte.
  const gangs: GangSave = sanitizeGangSave(root.gangs);
  // Freizeit-Mini-Spiele (additiv, ab v4.6): alte Spielstände bekommen Standardwerte.
  const minigames: MinigamesSave = sanitizeMinigamesSave(root.minigames);
  // Nebenmissionen (additiv, ab v5.1 / SAVE_VERSION 3): alte Spielstände bekommen Zähler 0.
  const sideMissions: SideMissionsSave = sanitizeSideMissionsSave(root.sideMissions);
  // Straßenaufträge (additiv, ab v9.9): alte Spielstände starten mit offenen Aufträgen.
  const streetJobs: StreetJobsSave = sanitizeStreetJobsSave(root.streetJobs);
  // Eigene Firmen (additiv, ab v5.4): alte Spielstände bekommen 6 unverkaufte Betriebe.
  const businesses: BusinessSave = sanitizeBusinessSave(root.businesses);
  const shootingRange: ShootingRangeSave = sanitizeShootingRangeSave(root.shootingRange);

  // Ausrüstung + Waffen-Upgrades (additiv): alte Spielstände bekommen leere Listen.
  const equipmentRaw = asRecord(root.equipment);
  const equipment: EquipmentSave = {
    owned: cleanEquipmentList(equipmentRaw.owned),
    upgrades: cleanUpgradeMap(equipmentRaw.upgrades),
    weaponSlots: cleanWeaponSlots(equipmentRaw.weaponSlots, weapons.owned),
  };

  // Garagen (additiv, ab v3.2): alte Spielstände ohne garages bekommen leere Listen.
  const garages: GaragesSave = sanitizeGaragesSave(root.garages, garageSpecIds());
  // Aussehen (additiv, ab v3.2): alte Spielstände tragen das klassische Outfit.
  const appearanceRaw = asRecord(root.appearance);
  const unlockedOutfits: OutfitId[] = [];
  if (Array.isArray(appearanceRaw.unlockedOutfits)) {
    for (const item of appearanceRaw.unlockedOutfits) {
      if (isOutfitId(item) && !unlockedOutfits.includes(item)) unlockedOutfits.push(item);
    }
  }
  const rawOutfit = isOutfitId(appearanceRaw.outfit) ? appearanceRaw.outfit : 'klassik';
  // Gesperrte Bonus-Outfits aus alten/manipulierten Ständen fallen auf Klassik zurück.
  const outfit =
    unlockedOutfits.includes(rawOutfit) || isChristmasOutfitUnlocked(rawOutfit, sanitizeChristmasSave(root.christmas))
      ? rawOutfit
      : 'klassik';
  const appearance: AppearanceSave = {
    outfit,
    unlockedOutfits,
    wardrobe: sanitizeWardrobeSave(appearanceRaw.wardrobe),
  };
  const christmas: ChristmasSave = sanitizeChristmasSave(root.christmas);
  // Fest-Update (ab v6.5):alte Spielstände ohne festivals starten mit leerem Kalender.
  const festivals: FestivalSave = sanitizeFestivalSave(root.festivals);
  // Jahreszeit-Feste (ab v9.1): alte Spielstände starten mit leerem Fest-Fortschritt.
  const festivalYear: FestivalYearSave = sanitizeFestivalYearSave(root.festivalYear);
  // Tutorial (ab v5.8): fehlt das Feld in einem alten Spielstand, gilt es als erledigt.
  const tutorial: TutorialSave =
    root.tutorial === undefined ? sanitizeTutorialSave(undefined, true) : sanitizeTutorialSave(root.tutorial, false);
  // Karriere (additiv, ab v6.0): alte Spielstände ohne career starten mit Zählern 0.
  const career: CareerSave = sanitizeCareerSave(root.career);
  // Sammlungen & Foto-Album (additiv, ab v6.1): alte Spielstände ohne collections starten leer.
  const collections: CollectionSave = sanitizeCollectionSave(root.collections);
  // Straßenrennen (additiv, ab v6.3): alte Spielstände ohne races starten ohne Bestzeiten.
  const races: RacesSave = sanitizeRacesSave(root.races);
  // Hehlerwerkstatt (additiv, ab v6.7): alte Spielstände ohne fence starten mit leerem Bestand.
  const fence: FenceSave = sanitizeFenceSave(root.fence);
  // Raubüberfälle (additiv, ab v7.4): alte Spielstände ohne heists starten mit leeren Zählern.
  const heists: HeistSave = sanitizeHeistSave(root.heists);
  // Auktionshaus & Werkstatt-Betrieb (additiv, ab v7.5): alte Spielstände starten leer.
  const auction: AuctionSave = sanitizeAuctionSave(root.auction);
  const workshopBusiness: WorkshopBusinessSave = sanitizeWorkshopBusinessSave(root.workshopBusiness);
  // Freizeit-Orte (additiv, ab v7.9): alte Spielstände starten ohne Rute und mit leerer Sammlung.
  const leisure: LeisureSave = sanitizeLeisureSave(root.leisure);
  // Industriegebiet Ost (additiv, ab v8.8): alte Spielstände starten mit leeren Zählern.
  const industrie: IndustrySave = sanitizeIndustrySave(root.industrie);
  // Tagesaufgaben (additiv, ab v9.1): alte Spielstände starten mit leeren Standardwerten.
  const dailyTasks: DailyTasksSave = sanitizeDailyTasksSave(root.dailyTasks);
  // Turniere & Ligen (additiv, ab v9.6): alte Spielstände starten mit leeren Turnierdaten.
  const tournaments: TournamentsSave = sanitizeTournamentsSave(root.tournaments);

  // Unbekannte Felder aus dem Spielstand erhalten (Pflicht-Migration / Vorwärtskompatibilität).
  return {
    ...(root as Partial<GameSave>),
    version: SAVE_VERSION,
    savedAt: clampNumber(root.savedAt, 0, 0, 1e15),
    player,
    weapons,
    wanted,
    vehicle,
    time,
    missions: { ...(missionsRaw as Partial<MissionsSave>), ...missions },
    pickups,
    stats,
    settings: { ...(settingsRaw as Partial<SettingsSave>), ...settings },
    weather,
    achievements,
    garage,
    story,
    safehouses,
    furniture,
    homeLife,
    bank,
    npcs,
    jobs,
    jobs2,
    shifts,
    phone,
    airwater,
    waterSport,
    equipment,
    justice,
    garages,
    appearance,
    citylife,
    rural,
    countryside,
    military,
    christmas,
    festivals,
    festivalYear,
    airport,
    landStory,
    gangs,
    minigames,
    sideMissions,
    streetJobs,
    dailyTasks,
    businesses,
    shootingRange,
    tutorial,
    career,
    collections,
    races,
    fence,
    heists,
    auction,
    workshopBusiness,
    leisure,
    industrie,
    tournaments,
  };
}

function garageSpecIds(): string[] {
  const ids = new Set<string>([...GARAGE_VEHICLE_IDS, ...Object.keys(VEHICLE_SPECS)]);
  return [...ids];
}

function cleanAchievementRecord(value: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!isRecord(value)) return out;
  let count = 0;
  for (const [key, done] of Object.entries(value)) {
    if (done !== true) continue;
    const id = key.slice(0, 64);
    if (!id) continue;
    out[id] = true;
    count += 1;
    if (count >= 200) break;
  }
  return out;
}

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function resolveBrowserStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const probeKey = 'webgta.__probe';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Verwaltet den Spielstand in LocalStorage (`nebelhafen.save.v1`, Schlüssel bleibt
 * aus Kompatibilitätsgründen erhalten). Inhaltlich gehört der Spielstand zu Neon Bay.
 * Andere Module nutzen die update*-Methoden oder `attachToBus(bus)`.
 */
export class SaveManager {
  private readonly storage: StorageLike;
  private readonly now: () => number;
  private readonly autoSaveMs: number;
  private readonly browserTimer: boolean;
  private readonly defaultSettings?: Partial<SettingsSave>;
  private current: GameSave;
  private timer: ReturnType<typeof setInterval> | null = null;
  private autoSaveActive = false;
  private busUnsubscribers: Array<() => void> = [];
  private listeners = new Set<(reason: SaveReason, state: GameSave) => void>();
  private lastStatus: LoadStatus = 'missing';
  /** Serialisierter Stand des letzten erfolgreichen Speicherns/Ladens (für „ungespeichert?“). */
  private lastSavedJson: string | null = null;
  /** true, sobald ein beschädigter Spielstand gesichert (aber nicht gelöscht) wurde. */
  private corruptPreserved = false;
  private writeErrorListeners = new Set<(kind: 'quota' | 'unknown') => void>();
  /** Slots 1–3 (ab v7.1): aktiver Slot + Namen; Daten liegen je Slot in localStorage. */
  private slotsMeta: SaveSlotsMeta = createDefaultSlotsMeta();

  constructor(options: SaveManagerOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.autoSaveMs = Math.max(1000, options.autoSaveMs ?? 30000);
    this.browserTimer = options.browserTimer ?? true;
    this.defaultSettings = options.defaultSettings;
    this.storage = options.storage ?? resolveBrowserStorage() ?? createMemoryStorage();
    this.current = createDefaultSave(this.now(), this.defaultSettings);
    const loaded = this.load();
    this.current = loaded.state;
    this.lastSavedJson = this.serialize(this.current);
  }

  /** Meldet einen fehlgeschlagenen Speichervorgang (z. B. Speicher voll). */
  onWriteError(listener: (kind: 'quota' | 'unknown') => void): () => void {
    this.writeErrorListeners.add(listener);
    return () => {
      this.writeErrorListeners.delete(listener);
    };
  }

  private serialize(state: GameSave): string | null {
    try {
      return JSON.stringify(state);
    } catch {
      return null;
    }
  }

  private reportWriteError(kind: 'quota' | 'unknown'): void {
    for (const listener of this.writeErrorListeners) {
      try {
        listener(kind);
      } catch {
        // Ein Fehler-Listener darf das Spiel nicht stören.
      }
    }
  }

  /**
   * Sichert einen beschädigten Spielstand unter eigenem Schlüssel, ohne ihn zu löschen
   * oder zu überschreiben. So kann Max nachsehen und der Stand geht nicht verloren.
   */
  private preserveCorrupt(raw: string | null): void {
    if (raw === null) return;
    try {
      this.storage.setItem(CORRUPT_BACKUP_KEY, raw);
      this.corruptPreserved = true;
    } catch {
      // Speicher voll/blockiert – der beschädigte Stand bleibt trotzdem an Ort und Stelle.
    }
  }

  /** true, wenn ein beschädigter Spielstand gesichert wurde. */
  hasCorruptBackup(): boolean {
    if (this.corruptPreserved) return true;
    try {
      return this.storage.getItem(CORRUPT_BACKUP_KEY) !== null;
    } catch {
      return false;
    }
  }

  /** Sicherheitskopie: zusätzlich zu den Slots bei jedem Speichern geschrieben. */
  private writeSafetyCopy(serialized: string): void {
    try {
      this.storage.setItem(SAFETY_KEY, serialized);
    } catch {
      // Sicherheitskopie ist optional; der Slot selbst wurde schon gespeichert.
    }
  }

  hasSafetySave(): boolean {
    try {
      return this.storage.getItem(SAFETY_KEY) !== null;
    } catch {
      return false;
    }
  }

  /**
   * „Weiterspielen (letzter Speicherpunkt)“: lädt die Sicherheitskopie (falls gültig),
   * sonst den aktiven Slot. Wirft nie.
   */
  restoreSafetySave(): LoadResult {
    let raw: string | null = null;
    try {
      raw = this.storage.getItem(SAFETY_KEY);
    } catch {
      raw = null;
    }
    if (raw !== null) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (isRecord(parsed)) {
          const migrated = migrateSave(parsed);
          if (migrated) {
            const state = sanitizeSave(migrated, this.defaultSettings);
            this.current = state;
            this.lastStatus = 'ok';
            this.lastSavedJson = this.serialize(state);
            return { status: 'ok', state, message: 'Sicherheitskopie geladen.' };
          }
        }
      } catch {
        // Sicherheitskopie defekt → aktiven Slot versuchen.
      }
    }
    return this.reload();
  }

  /** true, wenn der aktuelle Stand seit dem letzten Laden/Speichern geändert wurde. */
  hasUnsavedChanges(): boolean {
    if (this.lastSavedJson === null) return false;
    const now = this.serialize(this.current);
    return now !== null && now !== this.lastSavedJson;
  }

  get state(): Readonly<GameSave> {
    return this.current;
  }

  get status(): LoadStatus {
    return this.lastStatus;
  }

  /** Tiefe Kopie für Speicherung/Debug/Tests. */
  getSnapshot(): GameSave {
    return JSON.parse(JSON.stringify(this.current)) as GameSave;
  }

  hasSave(): boolean {
    return this.load().status === 'ok';
  }

  subscribe(listener: (reason: SaveReason, state: GameSave) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private defaultState(): GameSave {
    const state = createDefaultSave(this.now(), this.defaultSettings);
    this.applyLegacySettings(state);
    this.applyLegacyWeather(state, true);
    return state;
  }

  /** Prüft und bereinigt einen gespeicherten Slot; null = leer oder defekt. */
  private readSlotSave(id: SlotId): GameSave | null {
    let raw: string | null = null;
    try {
      raw = this.storage.getItem(slotDataKey(id));
    } catch {
      raw = null;
    }
    if (raw === null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed)) return null;
      const migrated = migrateSave(parsed);
      if (!migrated) return null;
      return sanitizeSave(migrated, this.defaultSettings);
    } catch {
      return null;
    }
  }

  private readSlotsMeta(): SaveSlotsMeta | null {
    let raw: string | null = null;
    try {
      raw = this.storage.getItem(SLOTS_META_KEY);
    } catch {
      raw = null;
    }
    if (raw === null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed)) return null;
      return sanitizeSlotsMeta(parsed);
    } catch {
      return null;
    }
  }

  private persistSlotsMeta(): boolean {
    try {
      this.storage.setItem(SLOTS_META_KEY, JSON.stringify(this.slotsMeta));
      return true;
    } catch {
      return false;
    }
  }

  private removeSlotData(id: SlotId): void {
    try {
      this.storage.removeItem(slotDataKey(id));
    } catch {
      // Ignorieren – Speicher kann blockiert sein.
    }
  }

  /** Liest und validiert den Spielstand des aktiven Slots. Fehler werfen nie. */
  load(): LoadResult {
    const meta = this.readSlotsMeta();
    if (meta) {
      this.slotsMeta = meta;
      const active = meta.activeSlot;
      let raw: string | null = null;
      try {
        raw = this.storage.getItem(slotDataKey(active));
      } catch {
        raw = null;
      }
      if (raw === null) {
        this.lastStatus = 'missing';
        return { status: 'missing', state: this.defaultState(), message: `Slot ${active} ist leer.` };
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        this.preserveCorrupt(raw);
        this.lastStatus = 'corrupt';
        return {
          status: 'corrupt',
          state: this.defaultState(),
          message: 'Spielstand war beschädigt. Er wurde gesichert und nicht überschrieben.',
        };
      }
      if (!isRecord(parsed)) {
        this.preserveCorrupt(raw);
        this.lastStatus = 'corrupt';
        return {
          status: 'corrupt',
          state: this.defaultState(),
          message: 'Spielstand war beschädigt. Er wurde gesichert und nicht überschrieben.',
        };
      }
      const migrated = migrateSave(parsed);
      if (!migrated) {
        this.removeSlotData(active);
        this.lastStatus = 'version';
        return {
          status: 'version',
          state: this.defaultState(),
          message: 'Spielstand hat eine unbekannte Version und wurde zurückgesetzt.',
        };
      }
      const state = sanitizeSave(migrated, this.defaultSettings);
      const savedWeather = asRecord(parsed.weather);
      const hasWeather = isWeatherKind(savedWeather.kind);
      this.applyLegacyWeather(state, !hasWeather);
      this.lastStatus = 'ok';
      this.lastSavedJson = this.serialize(state);
      return { status: 'ok', state, message: `Slot ${active} geladen.` };
    }

    // Noch kein Slot-Register: alten Einzelstand (SAVE_KEY) prüfen und automatisch als Slot 1 übernehmen.
    let raw: string | null = null;
    try {
      raw = this.storage.getItem(SAVE_KEY);
    } catch {
      raw = null;
    }
    this.slotsMeta = createDefaultSlotsMeta();
    if (raw === null) {
      this.lastStatus = 'missing';
      return { status: 'missing', state: this.defaultState(), message: 'Kein Spielstand vorhanden.' };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.preserveCorrupt(raw);
      this.lastStatus = 'corrupt';
      return {
        status: 'corrupt',
        state: this.defaultState(),
        message: 'Spielstand war beschädigt. Er wurde gesichert und nicht überschrieben.',
      };
    }
    if (!isRecord(parsed)) {
      this.preserveCorrupt(raw);
      this.lastStatus = 'corrupt';
      return {
        status: 'corrupt',
        state: this.defaultState(),
        message: 'Spielstand war beschädigt. Er wurde gesichert und nicht überschrieben.',
      };
    }
    const migrated = migrateSave(parsed);
    if (!migrated) {
      // Unbekannte Version: neu starten.
      this.clearStorage();
      this.lastStatus = 'version';
      return {
        status: 'version',
        state: this.defaultState(),
        message: 'Spielstand hat eine unbekannte Version und wurde zurückgesetzt.',
      };
    }
    const state = sanitizeSave(migrated, this.defaultSettings);
    // Altes Wetter nur übernehmen, wenn der Spielstand noch kein gültiges Wetterfeld hat.
    const savedWeather = asRecord(parsed.weather);
    const hasWeather = isWeatherKind(savedWeather.kind);
    this.applyLegacyWeather(state, !hasWeather);
    // Migration: bestehender Einzelstand wird Slot 1, Daten bleiben unverändert liegen.
    this.slotsMeta = createDefaultSlotsMeta();
    this.persistSlotsMeta();
    this.lastStatus = 'ok';
    this.lastSavedJson = this.serialize(state);
    return { status: 'ok', state, message: 'Spielstand geladen (Slot 1).' };
  }

  // ------------------------------------------------------------ Spielstand-Slots (ab v7.1)

  /** Aktiver Slot (1–3): dorthin speichert Autosave. */
  getActiveSlotId(): SlotId {
    return this.slotsMeta.activeSlot;
  }

  getActiveSlotName(): string {
    const id = this.slotsMeta.activeSlot;
    return sanitizeSlotName(this.slotsMeta.names[id], defaultSlotName(id));
  }

  /** Übersicht aller drei Slots mit Name, Spielzeit, Geld, Kapitel und letztem Speichern. */
  listSlots(): SaveSlotInfo[] {
    return SLOT_IDS.map((id) =>
      buildSlotInfo(
        id,
        this.slotsMeta.names[id],
        this.readSlotSave(id),
        this.slotsMeta.activeSlot === id,
      ),
    );
  }

  /** Setzt den aktiven Slot, ohne Daten zu laden (z. B. vor neuem Spiel). */
  setActiveSlot(id: SlotId): void {
    if (!isSlotId(id)) return;
    this.slotsMeta.activeSlot = id;
    this.persistSlotsMeta();
  }

  /** Benennt einen Slot um (max. 24 Zeichen, leer = Standardname). */
  renameSlot(id: SlotId, name: string): string {
    if (!isSlotId(id)) return '';
    const next = sanitizeSlotName(name, defaultSlotName(id));
    this.slotsMeta.names[id] = next;
    this.persistSlotsMeta();
    return next;
  }

  /** Speichert den aktuellen Stand in einen Slot und macht ihn zum aktiven Slot. */
  saveToSlot(id: SlotId, name?: string): boolean {
    if (!isSlotId(id)) return false;
    if (name !== undefined) {
      this.slotsMeta.names[id] = sanitizeSlotName(name, defaultSlotName(id));
    }
    this.slotsMeta.activeSlot = id;
    return this.save('manual');
  }

  /** Lädt einen gefüllten Slot und macht ihn zum aktiven Slot. */
  loadSlot(id: SlotId): LoadResult {
    if (!isSlotId(id)) {
      return { status: 'missing', state: this.current, message: 'Unbekannter Slot.' };
    }
    const save = this.readSlotSave(id);
    if (!save) {
      return { status: 'missing', state: this.current, message: `Slot ${id} ist leer.` };
    }
    this.slotsMeta.activeSlot = id;
    this.persistSlotsMeta();
    this.current = save;
    this.lastStatus = 'ok';
    this.lastSavedJson = this.serialize(save);
    this.mirrorLegacySettings();
    return { status: 'ok', state: save, message: `Slot ${id} geladen.` };
  }

  /** Löscht einen Slot. War er aktiv, wird der nächste gefüllte (sonst Slot 1) aktiv. */
  deleteSlot(id: SlotId): boolean {
    if (!isSlotId(id)) return false;
    let hadData = false;
    try {
      hadData = this.storage.getItem(slotDataKey(id)) !== null;
    } catch {
      hadData = false;
    }
    this.removeSlotData(id);
    if (this.slotsMeta.activeSlot === id) {
      const filledOther = SLOT_IDS.find((entry) => entry !== id && this.readSlotSave(entry) !== null);
      this.slotsMeta.activeSlot = filledOther ?? SLOT_IDS[0];
      this.lastStatus = 'missing';
    }
    this.persistSlotsMeta();
    return hadData;
  }

  /** Übernimmt einen geprüften/importierten Stand in einen Slot und macht ihn aktiv. */
  importIntoSlot(id: SlotId, save: GameSave): boolean {
    if (!isSlotId(id)) return false;
    let next: GameSave;
    try {
      next = JSON.parse(JSON.stringify(save)) as GameSave;
    } catch {
      return false;
    }
    next.version = SAVE_VERSION;
    this.slotsMeta.activeSlot = id;
    try {
      this.storage.setItem(slotDataKey(id), JSON.stringify(next));
      this.persistSlotsMeta();
      this.mirrorLegacySettings();
    } catch {
      return false;
    }
    this.current = next;
    this.lastStatus = 'ok';
    this.lastSavedJson = this.serialize(next);
    return true;
  }

  /** Lädt den Spielstand und übernimmt ihn als aktuellen Zustand. */
  reload(): LoadResult {
    const result = this.load();
    this.current = result.state;
    this.lastSavedJson = result.status === 'ok' ? this.serialize(result.state) : null;
    return result;
  }

  save(reason: SaveReason = 'manual'): boolean {
    this.current.savedAt = this.now();
    this.current.version = SAVE_VERSION;
    const slotId = this.slotsMeta.activeSlot;
    this.slotsMeta.names[slotId] = sanitizeSlotName(
      this.slotsMeta.names[slotId],
      defaultSlotName(slotId),
    );
    const serialized = this.serialize(this.current);
    if (serialized === null) {
      this.reportWriteError('unknown');
      return false;
    }
    try {
      this.storage.setItem(slotDataKey(slotId), serialized);
      // Sicherheitsnetz zusätzlich zum Slot (v9.10).
      this.writeSafetyCopy(serialized);
      this.persistSlotsMeta();
      this.mirrorLegacySettings();
    } catch (error) {
      this.reportWriteError(isQuotaLikeError(error) ? 'quota' : 'unknown');
      return false;
    }
    this.lastSavedJson = serialized;
    for (const listener of this.listeners) {
      try {
        listener(reason, this.current);
      } catch (error) {
        console.error('[WebGTA Save] Listener-Fehler:', error);
      }
    }
    return true;
  }

  /** Setzt Fortschritt zurück, behält aber die Einstellungen. */
  resetProgress(): void {
    const settings = { ...this.current.settings };
    this.current = createDefaultSave(this.now(), this.defaultSettings);
    this.current.settings = settings;
  }

  /** Setzt alle Einstellungen auf den Standard zurück; Spielstand und Fortschritt bleiben erhalten. */
  resetSettings(): SettingsSave {
    this.current.settings = defaultSettingsWith(this.defaultSettings);
    this.mirrorLegacySettings();
    return { ...this.current.settings };
  }

  /** Tutorial-Fortschritt aktualisieren (additiv ab v5.8). */
  updateTutorial(patch: Partial<TutorialSave>): void {
    const next = { ...this.current.tutorial };
    if (typeof patch.completed === 'boolean') next.completed = patch.completed;
    if (typeof patch.skipped === 'boolean') next.skipped = patch.skipped;
    if (typeof patch.step === 'number' && Number.isFinite(patch.step)) {
      next.step = Math.max(0, Math.min(TUTORIAL_TOTAL_STEPS, Math.floor(patch.step)));
    }
    if (next.completed) next.step = TUTORIAL_TOTAL_STEPS;
    if (next.step >= TUTORIAL_TOTAL_STEPS) next.completed = true;
    if (typeof patch.bonusGranted === 'boolean') next.bonusGranted = patch.bonusGranted;
    if (Array.isArray(patch.hintsSeen)) {
      next.hintsSeen = [...new Set(patch.hintsSeen.filter((id) => typeof id === 'string'))];
    }
    if (typeof patch.welcomeDone === 'boolean') next.welcomeDone = patch.welcomeDone;
    if (typeof patch.helpSeen === 'boolean') next.helpSeen = patch.helpSeen;
    this.current.tutorial = next;
  }

  clear(): void {
    this.current = createDefaultSave(this.now(), this.defaultSettings);
    this.applyLegacySettings(this.current);
    this.applyLegacyWeather(this.current, true);
    this.lastStatus = 'missing';
    this.clearStorage();
  }

  /** Aktiviert/deaktiviert den 30-s-Autosave (nur während des Spielens). */
  setAutoSave(active: boolean): void {
    this.autoSaveActive = active;
    if (active) {
      this.startTimer();
    } else {
      this.stopTimer();
    }
  }

  get isAutoSaveActive(): boolean {
    return this.autoSaveActive;
  }

  // ------------------------------------------------------------ Abschnitts-API für andere Module

  updatePlayer(patch: Partial<PlayerSave>): void {
    Object.assign(this.current.player, sanitizePlayerPatch(patch));
  }

  updateWeapons(patch: Partial<WeaponsSave>): void {
    if (patch.owned !== undefined) {
      const owned: WeaponId[] = ['fists'];
      for (const id of patch.owned) {
        if (isValidWeaponId(id) && !owned.includes(id)) owned.push(id);
      }
      this.current.weapons.owned = owned;
      if (!owned.includes(this.current.weapons.active)) this.current.weapons.active = 'fists';
      this.current.equipment.weaponSlots = cleanWeaponSlots(this.current.equipment.weaponSlots, owned);
    }
    if (patch.active !== undefined && isValidWeaponId(patch.active)) {
      this.current.weapons.active = this.current.weapons.owned.includes(patch.active)
        ? patch.active
        : 'fists';
    }
    if (patch.slots !== undefined) {
      for (const id of WEAPON_IDS) {
        const slot = patch.slots[id];
        if (!slot) continue;
        this.current.weapons.slots[id].magazine = Math.round(
          clampNumber(slot.magazine, this.current.weapons.slots[id].magazine, 0, MAX_WEAPON_AMMO),
        );
        this.current.weapons.slots[id].reserve = Math.round(
          clampNumber(slot.reserve, this.current.weapons.slots[id].reserve, 0, MAX_WEAPON_AMMO),
        );
      }
    }
  }

  setWeaponSlot(weaponId: WeaponId, magazine: number, reserve: number): void {
    this.updateWeapons({ slots: { [weaponId]: { magazine, reserve } } as WeaponsSave['slots'] });
  }

  /** Setzt Ausrüstung, Upgrades und Waffenplätze (additiv). */
  updateEquipment(patch: {
    owned?: readonly EquipmentId[];
    upgrades?: Partial<Record<WeaponId, readonly WeaponUpgradeId[]>>;
    weaponSlots?: readonly (WeaponId | null)[];
  }): void {
    if (patch.owned !== undefined) {
      this.current.equipment.owned = cleanEquipmentList(patch.owned);
    }
    if (patch.upgrades !== undefined) {
      this.current.equipment.upgrades = cleanUpgradeMap(patch.upgrades);
    }
    if (patch.weaponSlots !== undefined) {
      this.current.equipment.weaponSlots = cleanWeaponSlots(patch.weaponSlots, this.current.weapons.owned);
    }
  }

  /** Aktueller Loadout (Ausrüstung + Upgrades) für Kampfsystem/Shop. */
  get loadout(): Loadout {
    return {
      equipment: [...this.current.equipment.owned],
      upgrades: { ...this.current.equipment.upgrades },
    };
  }

  updateWanted(patch: Partial<WantedSave>): void {
    if (patch.level !== undefined) {
      this.current.wanted.level = Math.round(clampNumber(patch.level, this.current.wanted.level, 0, 5));
    }
    if (patch.heat !== undefined) {
      this.current.wanted.heat = clampNumber(patch.heat, this.current.wanted.heat, 0, 1);
    }
    if (patch.inPursuit !== undefined) this.current.wanted.inPursuit = patch.inPursuit === true;
  }

  updateGarage(patch: Partial<GarageSave>): void {
    const known = garageSpecIds();
    if (patch.owned !== undefined) {
      const owned = new Set<string>([START_OWNED_VEHICLE]);
      for (const id of patch.owned) {
        if (known.includes(id)) owned.add(id);
      }
      this.current.garage.owned = [...owned];
    }
    if (patch.tuning !== undefined) {
      const tuning: Record<string, VehicleTuning> = {};
      for (const [specId, value] of Object.entries(patch.tuning)) {
        if (known.includes(specId)) tuning[specId] = sanitizeTuning(value);
      }
      this.current.garage.tuning = tuning;
    }
  }

  /** Fügt ein Fahrzeug (Spec-ID) zur Garage hinzu, falls noch nicht vorhanden. */
  addOwnedVehicle(specId: string): void {
    if (!garageSpecIds().includes(specId)) return;
    if (!this.current.garage.owned.includes(specId)) {
      this.current.garage.owned = [...this.current.garage.owned, specId];
    }
  }

  /**
   * Verkauft ein Fahrzeug aus der Garage (Autohaus). Das letzte Auto bleibt immer drin.
   * Entfernt auch das Tuning, damit ein Rückkauf nicht die alte Abstimmung erbt.
   */
  removeOwnedVehicle(specId: string): boolean {
    if (!this.current.garage.owned.includes(specId)) return false;
    if (this.current.garage.owned.length <= 1) return false;
    this.current.garage.owned = this.current.garage.owned.filter((id) => id !== specId);
    if (specId in this.current.garage.tuning) {
      const tuning = { ...this.current.garage.tuning };
      delete tuning[specId];
      this.current.garage.tuning = tuning;
    }
    return true;
  }

  /** Speichert das Tuning eines Fahrzeugs (Spec-ID). */
  setVehicleTuning(specId: string, tuning: VehicleTuning): void {
    if (!garageSpecIds().includes(specId)) return;
    this.current.garage.tuning = { ...this.current.garage.tuning, [specId]: sanitizeTuning(tuning) };
  }

  /** Neues Spiel: nur das Startauto, kein Tuning, keine Garagen. */
  resetGarage(): void {
    this.current.garage = { owned: [START_OWNED_VEHICLE], tuning: {} };
    this.current.garages = createDefaultGaragesSave();
    this.current.appearance = { outfit: 'klassik', unlockedOutfits: [], wardrobe: createDefaultWardrobeSave() };
    this.current.christmas = createDefaultChristmasSave();
    this.current.festivals = createDefaultFestivalSave();
    this.current.festivalYear = createDefaultFestivalYearSave();
    this.current.stats.distanceFootM = 0;
    this.current.stats.distanceCarM = 0;
    this.current.stats.moneyEarned = 0;
    this.current.stats.racesCompleted = 0;
    this.current.stats.jobsCompleted = 0;
    this.current.stats.wantedEscapes = 0;
    this.current.jobs2 = createDefaultJobs2Save();
    this.current.shifts = createDefaultShiftSave();
    this.current.industrie = createDefaultIndustrySave();
    this.current.minigames = createDefaultMinigamesSave();
    this.current.sideMissions = createDefaultSideMissionsSave();
    this.current.streetJobs = createDefaultStreetJobsSave();
    this.current.dailyTasks = createDefaultDailyTasksSave();
    this.current.homeLife = createDefaultHomeLifeSave();
    this.current.bank = createDefaultBankSave();
    this.current.businesses = createDefaultBusinessSave();
    this.current.shootingRange = createDefaultShootingRangeSave();
    this.current.career = createDefaultCareerSave();
    this.current.collections = createDefaultCollectionSave();
    this.current.races = createDefaultRacesSave();
    this.current.auction = createDefaultAuctionSave();
    this.current.workshopBusiness = createDefaultWorkshopBusinessSave();
    this.current.leisure = createDefaultLeisureSave();
  }

  /** Garagen-Daten (gekauft + eingelagert) additiv aktualisieren. */
  updateGarages(patch: Partial<GaragesSave>): void {
    this.current.garages = sanitizeGaragesSave({ ...this.current.garages, ...patch }, garageSpecIds());
  }

  /** Trägt eine gekaufte Garage ein (true = neu). */
  ownGarage(id: GarageId): boolean {
    if (!isGarageId(id)) return false;
    const owned = this.current.garages.owned;
    if (owned.includes(id)) return false;
    this.current.garages.owned = [...owned, id];
    return true;
  }

  ownsGarage(id: string): boolean {
    return isGarageId(id) && this.current.garages.owned.includes(id);
  }

  /** Eingelagerte Fahrzeuge einer Garage (Kopie). */
  storedVehicles(id: GarageId): StoredVehicle[] {
    return [...(this.current.garages.stored[id] ?? [])];
  }

  /** Lagert ein Fahrzeug in einer Garage ein (max. 4). */
  storeVehicle(id: GarageId, vehicle: StoredVehicle): boolean {
    if (!isGarageId(id) || !garageSpecIds().includes(vehicle.specId)) return false;
    const list = this.storedVehicles(id);
    if (list.length >= 4) return false;
    const clean = sanitizeGaragesSave(
      { owned: this.current.garages.owned, stored: { ...this.current.garages.stored, [id]: [...list, vehicle] } },
      garageSpecIds(),
    );
    this.current.garages = clean;
    return (clean.stored[id] ?? []).some((v) => v.uid === vehicle.uid);
  }

  /** Entfernt ein eingelagertes Fahrzeug (Herausholen/Verkaufen). */
  removeStoredVehicle(id: GarageId, uid: string): StoredVehicle | null {
    if (!isGarageId(id)) return null;
    const list = this.storedVehicles(id);
    const found = list.find((v) => v.uid === uid) ?? null;
    if (!found) return null;
    this.current.garages.stored = { ...this.current.garages.stored, [id]: list.filter((v) => v.uid !== uid) };
    return found;
  }

  /** Aktuellen Look (Outfit) setzen (gesperrte Bonus-Outfits werden ignoriert). */
  setOutfit(id: string): void {
    if (!isOutfitId(id)) return;
    if (!this.isOutfitUnlocked(id)) return;
    this.current.appearance.outfit = id;
  }

  /** Prüft, ob ein Outfit im Kleiderschrank verfügbar ist (Basis immer, Bonus per Weihnachtsfortschritt). */
  isOutfitUnlocked(id: string): boolean {
    if (!isOutfitId(id)) return false;
    const unlocked = this.current.appearance.unlockedOutfits;
    return (
      isChristmasOutfitUnlocked(id, this.current.christmas) ||
      (unlocked as readonly string[]).includes(id)
    );
  }

  /** Schaltet ein Bonus-Outfit frei (true = neu freigeschaltet). */
  unlockOutfit(id: string): boolean {
    if (!isOutfitId(id)) return false;
    const unlocked = this.current.appearance.unlockedOutfits;
    if ((unlocked as readonly string[]).includes(id)) return false;
    this.current.appearance.unlockedOutfits = [...unlocked, id];
    return true;
  }

  /** Kleiderschrank (v5.6) additiv aktualisieren (bereinigt wie beim Laden). */
  updateWardrobe(wardrobe: WardrobeSave): void {
    this.current.appearance.wardrobe = sanitizeWardrobeSave(wardrobe);
  }

  get wardrobe(): WardrobeSave {
    return this.current.appearance.wardrobe;
  }

  /** Weihnachts-Fortschritt additiv aktualisieren (bereinigt wie beim Laden). */
  updateChristmas(patch: Partial<ChristmasSave>): void {
    this.current.christmas = sanitizeChristmasSave({ ...this.current.christmas, ...patch });
  }

  /** Fest-Fortschritt (Adventskalender, Fest-Event, Neujahr) additiv aktualisieren. */
  updateFestivals(patch: Partial<FestivalSave>): void {
    this.current.festivals = sanitizeFestivalSave({ ...this.current.festivals, ...patch });
  }

  /** Jahreszeit-Feste (Erfolg, Stand-Einnahmen, Wettbewerbe) additiv aktualisieren. */
  updateFestivalYear(patch: Partial<FestivalYearSave>): void {
    this.current.festivalYear = sanitizeFestivalYearSave({ ...this.current.festivalYear, ...patch });
  }

  get outfit(): OutfitId {
    return outfitById(this.current.appearance.outfit).id;
  }

  updateVehicle(vehicle: VehicleSave | null): void {
    if (!vehicle) {
      this.current.vehicle = { id: null, name: null, health: 0, x: 0, y: 0, z: 0, heading: 0, color: 0 };
      return;
    }
    this.current.vehicle = {
      id: typeof vehicle.id === 'string' ? vehicle.id.slice(0, 80) : null,
      name: typeof vehicle.name === 'string' ? vehicle.name.slice(0, 80) : null,
      health: clampNumber(vehicle.health, 0, 0, 10000),
      x: clampNumber(vehicle.x, 0, -100000, 100000),
      y: clampNumber(vehicle.y, 0, -1000, 10000),
      z: clampNumber(vehicle.z, 0, -100000, 100000),
      heading: clampNumber(vehicle.heading, 0, -Math.PI * 4, Math.PI * 4),
      color:
        typeof vehicle.color === 'number' && Number.isFinite(vehicle.color)
          ? Math.round(Math.min(0xffffff, Math.max(0, vehicle.color)))
          : 0,
    };
  }

  updateTime(patch: Partial<TimeSave>): void {
    if (patch.hours !== undefined) {
      const hours = clampNumber(patch.hours, this.current.time.hours, 0, 24);
      this.current.time.hours = hours >= 24 ? 0 : hours;
    }
    if (patch.day !== undefined) {
      this.current.time.day = Math.round(clampNumber(patch.day, this.current.time.day, 1, 100000));
    }
  }

  updateMissions(patch: Partial<MissionsSave>): void {
    if (patch.completed !== undefined) this.current.missions.completed = cleanStringArray(patch.completed);
    if (patch.failed !== undefined) this.current.missions.failed = cleanStringArray(patch.failed);
    if (patch.active !== undefined) {
      this.current.missions.active =
        typeof patch.active === 'string' ? patch.active.slice(0, 80) : null;
    }
    if (patch.checkpointIndex !== undefined) {
      this.current.missions.checkpointIndex = Math.round(
        clampNumber(patch.checkpointIndex, this.current.missions.checkpointIndex, 0, 1000),
      );
    }
    if (patch.timeLeftSec !== undefined) {
      this.current.missions.timeLeftSec = clampNumber(
        patch.timeLeftSec,
        this.current.missions.timeLeftSec,
        0,
        3600,
      );
    }
    if (patch.packageCondition !== undefined) {
      this.current.missions.packageCondition = clampNumber(
        patch.packageCondition,
        this.current.missions.packageCondition,
        0,
        100,
      );
    }
    if (patch.shadowTargetX !== undefined) {
      this.current.missions.shadowTargetX = clampNullable(patch.shadowTargetX, -100000, 100000);
    }
    if (patch.shadowTargetZ !== undefined) {
      this.current.missions.shadowTargetZ = clampNullable(patch.shadowTargetZ, -100000, 100000);
    }
    if (patch.shadowTargetHeading !== undefined) {
      this.current.missions.shadowTargetHeading = clampNullable(
        patch.shadowTargetHeading,
        -Math.PI * 4,
        Math.PI * 4,
      );
    }
    if (patch.shadowTargetArrived !== undefined) {
      this.current.missions.shadowTargetArrived = patch.shadowTargetArrived === true;
    }
  }

  /** Aktualisiert den Job-Fortschritt (Nebenjobs, Rennen, Heist) additiv. */
  updateJobs(jobs: Partial<JobsSaveData>): void {
    this.current.jobs = sanitizeJobsSave({ ...this.current.jobs, ...jobs });
  }

  /** Aktualisiert die Nebenjobs Runde 2 (Stufen, Zertifikate, Aufträge) additiv. */
  updateJobs2(jobs2: Jobs2Save): void {
    this.current.jobs2 = sanitizeJobs2Save(jobs2);
  }

  /** Aktualisiert die Schicht-Jobs (Schichten, Rang, Aufträge, Trinkgeld) additiv (ab v6.2). */
  updateShifts(shifts: ShiftSave): void {
    this.current.shifts = sanitizeShiftSave(shifts);
  }

  /** Aktualisiert die wiederholbaren Nebenmissionen additiv. */
  updateSideMissions(sideMissions: SideMissionsSave): void {
    this.current.sideMissions = sanitizeSideMissionsSave(sideMissions);
  }

  /** Aktualisiert die Straßenaufträge additiv (ab v9.9). */
  updateStreetJobs(streetJobs: StreetJobsSave): void {
    this.current.streetJobs = sanitizeStreetJobsSave(streetJobs);
  }

  /** Aktualisiert Tagesaufgaben, Serie, Wochenziel und Rabattmarke additiv (ab v9.0). */
  updateDailyTasks(dailyTasks: DailyTasksSave): void {
    this.current.dailyTasks = sanitizeDailyTasksSave(dailyTasks);
  }

  /** Wohnungsalltag (Miete, Alarm, Tempo-Bonus) additiv aktualisieren (ab v9.3). */
  updateHomeLife(homeLife: HomeLifeSave): void {
    this.current.homeLife = sanitizeHomeLifeSave(homeLife);
  }

  get homeLife(): Readonly<HomeLifeSave> {
    return this.current.homeLife;
  }

  /** Bank, Kredit und Immobilien additiv aktualisieren (ab v9.9). */
  updateBank(bank: BankSave): void {
    this.current.bank = sanitizeBankSave(bank);
  }

  get bank(): Readonly<BankSave> {
    return this.current.bank;
  }

  /** Besitzliste der Wohnungen ersetzen (Rauswurf, Umzug) und letzte Wohnung prüfen. */
  setOwnedSafehouses(owned: readonly SafehouseId[], last: SafehouseId | null): void {
    const clean: SafehouseId[] = [];
    for (const id of owned) {
      if (isSafehouseId(id) && !clean.includes(id)) clean.push(id);
    }
    this.current.safehouses.owned = clean;
    this.current.safehouses.last = last && clean.includes(last) ? last : (clean[clean.length - 1] ?? null);
  }

  /** Übernimmt den Story-Zustand (wird nur an Beat-Grenzen aufgerufen). */
  updateStory(story: StoryState): void {
    this.current.story = sanitizeStoryState(story, this.current.missions.completed);
  }

  /** Trägt eine gekaufte Wohnung ein und merkt sie als letzte Wohnung (Respawn). */
  addOwnedSafehouse(id: SafehouseId): boolean {
    if (!isSafehouseId(id)) return false;
    const owned = this.current.safehouses.owned;
    const isNew = !owned.includes(id);
    if (isNew) owned.push(id);
    this.current.safehouses.last = id;
    return isNew;
  }

  /** Setzt die letzte Wohnung (nur wenn sie im Besitz ist; null löscht). */
  setLastSafehouse(id: SafehouseId | null): void {
    if (id === null) {
      this.current.safehouses.last = null;
      return;
    }
    if (this.current.safehouses.owned.includes(id)) this.current.safehouses.last = id;
  }

  ownsSafehouse(id: SafehouseId): boolean {
    return this.current.safehouses.owned.includes(id);
  }

  /** Einrichtung einer Wohnung (Kopie der platzierten Möbel). */
  getFurnitureLayout(id: SafehouseId): FurnitureItem[] {
    return this.current.furniture.layouts[id].map((item) => ({ ...item }));
  }

  /** Einrichtung einer Wohnung speichern (bereinigt und begrenzt wie beim Laden). */
  setFurnitureLayout(id: SafehouseId, items: readonly FurnitureItem[]): void {
    if (!isSafehouseId(id)) return;
    const room = SAFEHOUSE_BY_ID[id];
    this.current.furniture.layouts[id] = sanitizeFurnitureLayout(room, items);
  }

  /** Einrichtung einer Wohnung auf die Standardmöbel zurücksetzen. */
  resetFurnitureLayout(id: SafehouseId): void {
    if (!isSafehouseId(id)) return;
    this.current.furniture.layouts[id] = sanitizeFurnitureLayout(SAFEHOUSE_BY_ID[id], undefined);
  }

  /** NPC wurde angesprochen (true = neu eingetragen). */
  markNpcMet(id: string): boolean {
    if (!isKnownNpcId(id) && !isKnownInteriorNpcId(id)) return false;
    const list = this.current.npcs.met;
    if (list.includes(id)) return false;
    list.push(id);
    return true;
  }

  /** NPC-Gespräch wurde mit „Beenden“ abgeschlossen (true = neu eingetragen). */
  markNpcCompleted(id: string): boolean {
    if (!isKnownNpcId(id) && !isKnownInteriorNpcId(id)) return false;
    const list = this.current.npcs.completed;
    if (list.includes(id)) return false;
    list.push(id);
    return true;
  }

  /** Tipp/Geschenk eines NPCs wurde erhalten (true = neu eingetragen). */
  markNpcGift(id: string): boolean {
    if (!isKnownNpcId(id) && !isKnownInteriorNpcId(id)) return false;
    const list = this.current.npcs.gifts;
    if (list.includes(id)) return false;
    list.push(id);
    return true;
  }

  hasNpcGift(id: string): boolean {
    return this.current.npcs.gifts.includes(id);
  }

  /** Handy-Zustand (Nachrichten, Kontakte, Wegpunkt, Umsätze) lesen. */
  get phone(): Readonly<PhoneSave> {
    return this.current.phone;
  }

  /** Handy-Zustand additiv aktualisieren (bereinigt und begrenzt wie beim Laden). */
  updatePhone(patch: Partial<PhoneSave>): void {
    this.current.phone = sanitizePhoneSave({ ...this.current.phone, ...patch });
  }

  /** Luft-/Wasser-Renndaten (Siege, Bestzeiten) additiv aktualisieren. */
  updateAirwater(patch: Partial<AirwaterSave>): void {
    this.current.airwater = sanitizeAirwaterSave({ ...this.current.airwater, ...patch });
  }

  /** Wasser-Spielteil (Bootsverleih, Boot-Angeln, Schmuggel, Tauchen) additiv aktualisieren. */
  updateWaterSport(patch: Partial<WaterSportSave>): void {
    this.current.waterSport = sanitizeWaterSportSave({ ...this.current.waterSport, ...patch });
  }

  /** Justiz-/Notdienst-Zustand additiv aktualisieren (Gefängnis, Strafen, Einsätze). */
  updateJustice(patch: Partial<JusticeSave>): void {
    this.current.justice = sanitizeJusticeSave({ ...this.current.justice, ...patch });
  }

  /** Stadtleben (Pakete, Stunt-Rekorde, Events) additiv aktualisieren. */
  updateMilitary(patch: Partial<MilitarySave>): void {
    this.current.military = sanitizeMilitarySave({ ...this.current.military, ...patch });
  }

  /** Flughafen-Fortschritt (Flugzeuge, Flugstunden, Challenge-Rekorde) additiv aktualisieren. */
  updateAirport(patch: Partial<AirportSave>): void {
    this.current.airport = sanitizeAirportSave({ ...this.current.airport, ...patch });
  }

  updateCitylife(patch: Partial<CityLifeSave>): void {
    this.current.citylife = sanitizeCityLifeSave({ ...this.current.citylife, ...patch });
  }

  /** Banden & Reviere (Respekt, Reviere, Einnahmen, Aufträge) additiv aktualisieren. */
  updateGangs(patch: Partial<GangSave>): void {
    this.current.gangs = sanitizeGangSave({ ...this.current.gangs, ...patch });
  }

  /** Aktualisiert die Freizeit-Mini-Spiele (Rekorde, Einsätze, Highscores) additiv (ab v4.6). */
  updateMinigames(minigames: MinigamesSave): void {
    this.current.minigames = sanitizeMinigamesSave(minigames);
  }

  /** Aktualisiert die eigenen Firmen additiv (ab v5.4). */
  updateBusinesses(businesses: BusinessSave): void {
    this.current.businesses = sanitizeBusinessSave(businesses);
  }

  /** Sammlungen & Foto-Album (v6.1) additiv speichern (bereinigt wie beim Laden). */
  setCollections(collections: CollectionSave): void {
    this.current.collections = sanitizeCollectionSave(collections);
  }

  /** Hehlerwerkstatt (ab v6.7) additiv aktualisieren (bereinigt wie beim Laden). */
  updateFence(patch: Partial<FenceSave>): void {
    this.current.fence = sanitizeFenceSave({ ...this.current.fence, ...patch });
  }

  /** Raubüberfälle (ab v7.4) additiv aktualisieren (bereinigt wie beim Laden). */
  updateHeists(patch: Partial<HeistSave>): void {
    this.current.heists = sanitizeHeistSave({ ...this.current.heists, ...patch });
  }

  /** Industriegebiet Ost (ab v8.8) additiv aktualisieren (bereinigt wie beim Laden). */
  updateIndustrie(industrie: IndustrySave): void {
    this.current.industrie = sanitizeIndustrySave(industrie);
  }

  /** Auktionshaus Hafenkai (ab v7.5) additiv aktualisieren (bereinigt wie beim Laden). */
  updateAuction(patch: Partial<AuctionSave>): void {
    this.current.auction = sanitizeAuctionSave({ ...this.current.auction, ...patch });
  }

  /** Werkstatt-Betrieb (ab v7.5) additiv aktualisieren (bereinigt wie beim Laden). */
  updateWorkshopBusiness(workshopBusiness: WorkshopBusinessSave): void {
    this.current.workshopBusiness = sanitizeWorkshopBusinessSave(workshopBusiness);
  }

  /** Freizeit-Orte (ab v7.9) additiv aktualisieren (bereinigt wie beim Laden). */
  updateLeisure(leisure: LeisureSave): void {
    this.current.leisure = sanitizeLeisureSave(leisure);
  }

  /** Schießstand-Ergebnis (Bestzeit, Trefferquote, Übungen) additiv aktualisieren (ab v5.7). */
  updateShootingRange(shootingRange: ShootingRangeSave): void {
    this.current.shootingRange = sanitizeShootingRangeSave(shootingRange);
  }

  /** Landregion-Zustand (eingesammelte Hofkisten) additiv aktualisieren. */
  updateRural(patch: Partial<RuralSave>): void {
    this.current.rural = sanitizeRuralSave({ ...this.current.rural, ...patch });
  }

  /** Umland-Zustand (Hofladen, Picknick, Stellplatz, Steinbruch) additiv aktualisieren. */
  updateCountryside(patch: Partial<CountrysideSave>): void {
    this.current.countryside = sanitizeCountrysideSave({ ...this.current.countryside, ...patch });
  }

  /** Nebenstory „Landluft“ (Missionen, Entscheidungen, Bestzeiten) additiv aktualisieren. */
  updateLandStory(patch: Partial<LandStorySave>): void {
    const current = this.current.landStory ?? createDefaultLandStorySave();
    this.current.landStory = sanitizeLandStorySave({
      completed: patch.completed ?? current.completed,
      decisions: { ...current.decisions, ...(patch.decisions ?? {}) },
      bestTimesSec: { ...current.bestTimesSec, ...(patch.bestTimesSec ?? {}) },
    });
  }

  hasMetNpc(id: string): boolean {
    return this.current.npcs.met.includes(id);
  }

  /** Zuletzt gekaufte Wohnung, falls vorhanden und im Besitz. */
  get lastSafehouse(): SafehouseId | null {
    const last = this.current.safehouses.last;
    return last && this.current.safehouses.owned.includes(last) ? last : null;
  }

  updateWeather(patch: Partial<WeatherSave>): void {
    if (patch.kind !== undefined && isWeatherKind(patch.kind)) {
      this.current.weather.kind = patch.kind;
    }
    if (patch.auto !== undefined && typeof patch.auto === 'boolean') {
      this.current.weather.auto = patch.auto;
    }
    if (patch.season !== undefined && isSeason(patch.season)) {
      this.current.weather.season = patch.season;
    }
  }

  updatePickups(patch: Partial<PickupsSave>): void {
    if (patch.collected !== undefined) {
      this.current.pickups.collected = cleanStringArray(patch.collected, 1000);
    }
  }

  addCollectedPickup(id: string): void {
    const clean = id.slice(0, 120);
    if (!clean || this.current.pickups.collected.includes(clean)) return;
    this.current.pickups.collected.push(clean);
    if (this.current.pickups.collected.length > 1000) this.current.pickups.collected.shift();
  }

  updateStats(patch: Partial<StatsSave>): void {
    const s = this.current.stats;
    if (patch.playTimeSec !== undefined) s.playTimeSec = clampNumber(patch.playTimeSec, s.playTimeSec, 0, 1e9);
    if (patch.distanceM !== undefined) s.distanceM = clampNumber(patch.distanceM, s.distanceM, 0, 1e9);
    if (patch.shotsFired !== undefined) {
      s.shotsFired = Math.round(clampNumber(patch.shotsFired, s.shotsFired, 0, 1e9));
    }
    if (patch.missionsCompleted !== undefined) {
      s.missionsCompleted = Math.round(clampNumber(patch.missionsCompleted, s.missionsCompleted, 0, 1e6));
    }
    if (patch.bustedCount !== undefined) {
      s.bustedCount = Math.round(clampNumber(patch.bustedCount, s.bustedCount, 0, 1e6));
    }
    if (patch.wastedCount !== undefined) {
      s.wastedCount = Math.round(clampNumber(patch.wastedCount, s.wastedCount, 0, 1e6));
    }
    if (patch.taxiJobs !== undefined) {
      s.taxiJobs = Math.round(clampNumber(patch.taxiJobs, s.taxiJobs, 0, 1e6));
    }
    if (patch.repairs !== undefined) {
      s.repairs = Math.round(clampNumber(patch.repairs, s.repairs, 0, 1e6));
    }
    if (patch.repaints !== undefined) {
      s.repaints = Math.round(clampNumber(patch.repaints, s.repaints, 0, 1e6));
    }
    if (patch.hotdogs !== undefined) {
      s.hotdogs = Math.round(clampNumber(patch.hotdogs, s.hotdogs, 0, 1e6));
    }
    if (patch.kills !== undefined) {
      s.kills = Math.round(clampNumber(patch.kills, s.kills, 0, 1e6));
    }
    if (patch.distanceFootM !== undefined) {
      s.distanceFootM = clampNumber(patch.distanceFootM, s.distanceFootM, 0, 1e9);
    }
    if (patch.distanceCarM !== undefined) {
      s.distanceCarM = clampNumber(patch.distanceCarM, s.distanceCarM, 0, 1e9);
    }
    if (patch.moneyEarned !== undefined) {
      s.moneyEarned = Math.round(clampNumber(patch.moneyEarned, s.moneyEarned, 0, 1e12));
    }
    if (patch.racesCompleted !== undefined) {
      s.racesCompleted = Math.round(clampNumber(patch.racesCompleted, s.racesCompleted, 0, 1e6));
    }
    if (patch.jobsCompleted !== undefined) {
      s.jobsCompleted = Math.round(clampNumber(patch.jobsCompleted, s.jobsCompleted, 0, 1e6));
    }
    if (patch.wantedEscapes !== undefined) {
      s.wantedEscapes = Math.round(clampNumber(patch.wantedEscapes, s.wantedEscapes, 0, 1e6));
    }
    if (patch.moneySpent !== undefined) {
      s.moneySpent = Math.round(clampNumber(patch.moneySpent, s.moneySpent, 0, 1e12));
    }
    if (patch.pedestrianTalks !== undefined) {
      s.pedestrianTalks = Math.round(clampNumber(patch.pedestrianTalks, s.pedestrianTalks, 0, 1e6));
    }
    if (patch.containerRaidsStealth !== undefined) {
      s.containerRaidsStealth = Math.round(clampNumber(patch.containerRaidsStealth, s.containerRaidsStealth, 0, 1e6));
    }
    if (patch.trainLinesCompleted !== undefined) {
      s.trainLinesCompleted = Math.round(clampNumber(patch.trainLinesCompleted, s.trainLinesCompleted, 0, 1e6));
    }
  }

  /** Markiert einen Erfolg als freigeschaltet. true, wenn er neu war. */
  setAchievement(id: string): boolean {
    const clean = id.slice(0, 64);
    if (!clean || this.current.achievements[clean] === true) return false;
    this.current.achievements[clean] = true;
    return true;
  }

  hasAchievement(id: string): boolean {
    return this.current.achievements[id] === true;
  }

  /** Karriere (v6.0) additiv aktualisieren (Erfolge, Zähler, höchster Fahndungsstand). */
  updateCareer(patch: Partial<Omit<CareerSave, 'counters'>> & { counters?: Partial<CareerSave['counters']> }): void {
    const cur = this.current.career ?? createDefaultCareerSave();
    this.current.career = sanitizeCareerSave({
      unlocked: patch.unlocked ?? cur.unlocked,
      counters: { ...cur.counters, ...(patch.counters ?? {}) },
      maxWantedLevel: patch.maxWantedLevel ?? cur.maxWantedLevel,
    });
  }

  /** Straßenrennen (v6.3) additiv aktualisieren (Bestzeiten, Siege, Turniere, Freischaltung). */
  updateRaces(races: RacesSave): void {
    this.current.races = sanitizeRacesSave(races);
  }

  /** Turniere & Ligen (v9.6) additiv aktualisieren (Anmeldung, Tabellen, Pokale). */
  updateTournaments(tournaments: TournamentsSave): void {
    this.current.tournaments = sanitizeTournamentsSave(tournaments);
  }

  /** Markiert einen Karriere-Erfolg als freigeschaltet. true, wenn er neu war. */
  setCareerAchievement(id: string): boolean {
    const cur = this.current.career ?? createDefaultCareerSave();
    if (cur.unlocked[id] === true) return false;
    this.current.career = sanitizeCareerSave({ ...cur, unlocked: { ...cur.unlocked, [id]: true } });
    return this.current.career.unlocked[id] === true;
  }

  updateSettings(patch: Partial<SettingsSave>): void {
    if (patch.preset !== undefined && isPresetName(patch.preset)) {
      this.current.settings.preset = patch.preset;
    }
    if (patch.volume !== undefined) {
      this.current.settings.volume = clampNumber(patch.volume, this.current.settings.volume, 0, 1);
    }
    if (patch.sfxVolume !== undefined) {
      this.current.settings.sfxVolume = clampNumber(patch.sfxVolume, this.current.settings.sfxVolume, 0, 1);
    }
    if (patch.ambienceVolume !== undefined) {
      this.current.settings.ambienceVolume = clampNumber(
        patch.ambienceVolume,
        this.current.settings.ambienceVolume,
        0,
        1,
      );
    }
    if (patch.musicVolume !== undefined) {
      this.current.settings.musicVolume = clampNumber(patch.musicVolume, this.current.settings.musicVolume, 0, 1);
    }
    if (patch.radioVolume !== undefined) {
      this.current.settings.radioVolume = clampNumber(patch.radioVolume, this.current.settings.radioVolume, 0, 1);
    }
    if (patch.musicEnabled !== undefined && typeof patch.musicEnabled === 'boolean') {
      this.current.settings.musicEnabled = patch.musicEnabled;
    }
    if (patch.touchControls !== undefined && isValidTouchMode(patch.touchControls)) {
      this.current.settings.touchControls = patch.touchControls;
    }
    if (patch.aimAssist !== undefined && typeof patch.aimAssist === 'boolean') {
      this.current.settings.aimAssist = patch.aimAssist;
    }
    if (patch.motionBlur !== undefined && typeof patch.motionBlur === 'boolean') {
      this.current.settings.motionBlur = patch.motionBlur;
    }
    if (patch.steeringSensitivity !== undefined && isValidSteeringSensitivity(patch.steeringSensitivity)) {
      this.current.settings.steeringSensitivity = patch.steeringSensitivity;
    }
    if (patch.lookSensitivity !== undefined && isValidLookSensitivity(patch.lookSensitivity)) {
      this.current.settings.lookSensitivity = patch.lookSensitivity;
    }
    if (patch.carCameraDistance !== undefined && isValidCarCameraDistance(patch.carCameraDistance)) {
      this.current.settings.carCameraDistance = patch.carCameraDistance;
    }
    if (patch.carView !== undefined && isValidCarView(patch.carView)) {
      this.current.settings.carView = patch.carView;
    }
    if (patch.joystickMode !== undefined && isValidJoystickMode(patch.joystickMode)) {
      this.current.settings.joystickMode = patch.joystickMode;
    }
    if (patch.vibration !== undefined && typeof patch.vibration === 'boolean') {
      this.current.settings.vibration = patch.vibration;
    }
    if (patch.crouchMode !== undefined && isValidCrouchMode(patch.crouchMode)) {
      this.current.settings.crouchMode = patch.crouchMode;
    }
    if (patch.invertY !== undefined && typeof patch.invertY === 'boolean') {
      this.current.settings.invertY = patch.invertY;
    }
    if (patch.weatherEffects !== undefined && typeof patch.weatherEffects === 'boolean') {
      this.current.settings.weatherEffects = patch.weatherEffects;
    }
    if (patch.cameraShake !== undefined && typeof patch.cameraShake === 'boolean') {
      this.current.settings.cameraShake = patch.cameraShake;
    }
    if (patch.carCameraMode !== undefined && isValidCarCameraMode(patch.carCameraMode)) {
      this.current.settings.carCameraMode = patch.carCameraMode;
    }
    if (patch.carCameraRecenter !== undefined && isValidCarCameraRecenter(patch.carCameraRecenter)) {
      this.current.settings.carCameraRecenter = patch.carCameraRecenter;
    }
    if (patch.christmasMode !== undefined && typeof patch.christmasMode === 'boolean') {
      this.current.settings.christmasMode = patch.christmasMode;
    }
    if (patch.festivalMode !== undefined && isFestivalMode(patch.festivalMode)) {
      this.current.settings.festivalMode = patch.festivalMode;
    }
    if (patch.gangRetaliation !== undefined && typeof patch.gangRetaliation === 'boolean') {
      this.current.settings.gangRetaliation = patch.gangRetaliation;
    }
    if (patch.voiceVolume !== undefined) {
      this.current.settings.voiceVolume = clampNumber(patch.voiceVolume, this.current.settings.voiceVolume, 0, 1);
    }
    if (patch.llmDialogue !== undefined && typeof patch.llmDialogue === 'boolean') {
      this.current.settings.llmDialogue = patch.llmDialogue;
    }
    if (patch.hudColorScheme !== undefined && isValidHudColorScheme(patch.hudColorScheme)) {
      this.current.settings.hudColorScheme = patch.hudColorScheme;
    }
    if (patch.fov !== undefined) this.current.settings.fov = clampFov(patch.fov, this.current.settings.fov);
    if (patch.brightness !== undefined) {
      this.current.settings.brightness = clampBrightness(patch.brightness, this.current.settings.brightness);
    }
    if (patch.antialias !== undefined && typeof patch.antialias === 'boolean') {
      this.current.settings.antialias = patch.antialias;
    }
    if (patch.fpsLimit !== undefined && isValidFpsLimit(patch.fpsLimit)) {
      this.current.settings.fpsLimit = patch.fpsLimit;
    }
    if (patch.showFps !== undefined && typeof patch.showFps === 'boolean') {
      this.current.settings.showFps = patch.showFps;
    }
    if (patch.mouseSensitivity !== undefined) {
      this.current.settings.mouseSensitivity = clampMouseSensitivity(
        patch.mouseSensitivity,
        this.current.settings.mouseSensitivity,
      );
    }
    if (patch.touchSensitivity !== undefined) {
      this.current.settings.touchSensitivity = clampTouchSensitivity(
        patch.touchSensitivity,
        this.current.settings.touchSensitivity,
      );
    }
    if (patch.keyBindings !== undefined) {
      this.current.settings.keyBindings = sanitizeKeyBindings(patch.keyBindings);
    }
    if (patch.touchButtonScale !== undefined) {
      this.current.settings.touchButtonScale = clampTouchButtonScale(
        patch.touchButtonScale,
        this.current.settings.touchButtonScale,
      );
    }
    if (patch.touchButtonOffset !== undefined) {
      this.current.settings.touchButtonOffset = clampTouchButtonOffset(
        patch.touchButtonOffset,
        this.current.settings.touchButtonOffset,
      );
    }
    if (patch.leftHanded !== undefined && typeof patch.leftHanded === 'boolean') {
      this.current.settings.leftHanded = patch.leftHanded;
    }
    if (patch.muteAll !== undefined && typeof patch.muteAll === 'boolean') {
      this.current.settings.muteAll = patch.muteAll;
    }
    if (patch.subtitles !== undefined && typeof patch.subtitles === 'boolean') {
      this.current.settings.subtitles = patch.subtitles;
    }
    if (patch.subtitleScale !== undefined) {
      this.current.settings.subtitleScale = clampSubtitleScale(
        patch.subtitleScale,
        this.current.settings.subtitleScale,
      );
    }
    if (patch.hudScale !== undefined) {
      this.current.settings.hudScale = clampHudScale(patch.hudScale, this.current.settings.hudScale);
    }
    if (patch.colorblindMode !== undefined && typeof patch.colorblindMode === 'boolean') {
      this.current.settings.colorblindMode = patch.colorblindMode;
    }
    if (patch.hudTextContrast !== undefined && typeof patch.hudTextContrast === 'boolean') {
      this.current.settings.hudTextContrast = patch.hudTextContrast;
    }
    if (patch.hintsEnabled !== undefined && typeof patch.hintsEnabled === 'boolean') {
      this.current.settings.hintsEnabled = patch.hintsEnabled;
    }
    this.mirrorLegacySettings();
  }

  /**
   * Hängt sich an den EventBus und pflegt Spieler-, Waffen-, Fahndungs-, Zeit- und Missionsdaten.
   * Gibt die Abmelde-Funktion zurück.
   */
  attachToBus(bus: EventBus<WebGtaEvents>): () => void {
    const offs: Array<() => void> = [
      bus.on('onPlayerStatsChange', ({ health, armor, stamina, cash, medkits }) => {
        this.updatePlayer({
          health,
          armor,
          stamina,
          cash,
          ...(medkits !== undefined ? { medkits } : {}),
        });
      }),
      bus.on('onWeaponChange', ({ weaponId, ammoInMagazine, reserveAmmo }) => {
        const owned = this.current.weapons.owned.includes(weaponId)
          ? this.current.weapons.owned
          : [...this.current.weapons.owned, weaponId];
        this.updateWeapons({ owned, active: weaponId });
        if (weaponId !== 'fists') this.setWeaponSlot(weaponId, ammoInMagazine, reserveAmmo);
      }),
      bus.on('onWeaponFire', ({ weaponId, ammoInMagazine }) => {
        this.updateStats({ shotsFired: this.current.stats.shotsFired + 1 });
        if (weaponId !== 'fists') {
          const slot = this.current.weapons.slots[weaponId];
          this.setWeaponSlot(weaponId, ammoInMagazine, slot.reserve);
        }
      }),
      bus.on('onWantedChange', ({ level, heat, inPursuit }) => {
        // WantedSystem liefert Hitze 0..100, der Spielstand speichert sie normalisiert 0..1.
        this.updateWanted({ level, heat: heatToSave(heat), inPursuit });
      }),
      bus.on('onDamage', ({ targetKind, health }) => {
        if (targetKind === 'npc' && health <= 0) {
          this.updateStats({ kills: this.current.stats.kills + 1 });
        }
      }),
      bus.on('onWantedOutcome', ({ outcome }) => {
        if (outcome === 'busted') {
          this.updateStats({ bustedCount: this.current.stats.bustedCount + 1 });
        } else {
          this.updateStats({ wastedCount: this.current.stats.wastedCount + 1 });
        }
        this.save('auto');
      }),
      bus.on('onCashTransaction', ({ amount, kind }) => {
        if (amount > 0 && (kind === 'reward' || kind === 'sale')) {
          this.updateStats({ moneyEarned: this.current.stats.moneyEarned + Math.round(amount) });
        } else if (amount < 0) {
          this.updateStats({ moneySpent: this.current.stats.moneySpent + Math.round(-amount) });
        }
      }),
      bus.on('onTimeChange', ({ hours, day }) => {
        this.updateTime({ hours, day });
      }),
      bus.on('onVehicleEnter', ({ vehicleId }) => {
        this.current.vehicle.id = vehicleId;
      }),
      bus.on('onVehicleExit', ({ vehicleId }) => {
        if (this.current.vehicle.id === vehicleId) this.current.vehicle.id = null;
      }),
      bus.on('onMissionUpdate', ({ missionId, status, checkpointIndex, timeLeftSec }) => {
        const m = this.current.missions;
        if (status === 'started' || status === 'checkpoint') {
          if (status === 'started') {
            // Neustart einer zuvor fehlgeschlagenen Mission räumt den Fehlschlag auf.
            m.failed = m.failed.filter((id) => id !== missionId);
          }
          if (m.active !== missionId) {
            m.shadowTargetX = null;
            m.shadowTargetZ = null;
            m.shadowTargetHeading = null;
            m.shadowTargetArrived = false;
          }
          m.active = missionId;
          m.checkpointIndex = checkpointIndex;
          if (typeof timeLeftSec === 'number' && Number.isFinite(timeLeftSec)) {
            m.timeLeftSec = Math.max(0, Math.min(3600, timeLeftSec));
          }
        } else if (status === 'completed') {
          if (!m.completed.includes(missionId)) m.completed.push(missionId);
          m.failed = m.failed.filter((id) => id !== missionId);
          m.active = null;
          m.checkpointIndex = 0;
          m.timeLeftSec = 0;
          m.shadowTargetX = null;
          m.shadowTargetZ = null;
          m.shadowTargetHeading = null;
          m.shadowTargetArrived = false;
          this.updateStats({ missionsCompleted: m.completed.length });
          if (missionId.startsWith('job-')) {
            const jobId = missionId.slice(4);
            if (isJobId(jobId)) {
              if (isRaceJob(jobId)) {
                this.updateStats({ racesCompleted: this.current.stats.racesCompleted + 1 });
              } else {
                this.updateStats({ jobsCompleted: this.current.stats.jobsCompleted + 1 });
              }
            }
          }
          this.save('mission');
        } else if (status === 'failed') {
          if (!m.failed.includes(missionId)) m.failed.push(missionId);
          if (m.active === missionId) m.active = null;
          m.checkpointIndex = 0;
          m.timeLeftSec = 0;
          m.shadowTargetX = null;
          m.shadowTargetZ = null;
          m.shadowTargetHeading = null;
          m.shadowTargetArrived = false;
          this.save('mission');
        } else if (status === 'cancelled') {
          if (m.active === missionId) m.active = null;
          m.checkpointIndex = 0;
          m.timeLeftSec = 0;
          m.shadowTargetX = null;
          m.shadowTargetZ = null;
          m.shadowTargetHeading = null;
          m.shadowTargetArrived = false;
        }
      }),
    ];
    this.busUnsubscribers = offs;
    return () => {
      for (const off of offs) off();
      if (this.busUnsubscribers === offs) this.busUnsubscribers = [];
    };
  }

  dispose(): void {
    this.stopTimer();
    this.autoSaveActive = false;
    for (const off of this.busUnsubscribers) off();
    this.busUnsubscribers = [];
    this.listeners.clear();
  }

  // ------------------------------------------------------------ intern

  private startTimer(): void {
    if (this.timer !== null) return;
    if (!this.browserTimer && typeof window === 'undefined') return;
    this.timer = setInterval(() => {
      if (this.autoSaveActive) this.save('auto');
    }, this.autoSaveMs);
    // Im Browser den Node-Timer nicht den Prozess offen halten (relevant für Tests).
    const handle = this.timer as unknown as { unref?: () => void };
    if (typeof handle.unref === 'function') handle.unref();
  }

  private stopTimer(): void {
    if (this.timer === null) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  private clearStorage(): void {
    try {
      this.storage.removeItem(SAVE_KEY);
    } catch {
      // Ignorieren – Speicher kann blockiert sein.
    }
  }

  private applyLegacySettings(state: GameSave): void {
    try {
      const raw = this.storage.getItem(LEGACY_SETTINGS_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed)) return;
      if (isPresetName(parsed.preset)) state.settings.preset = parsed.preset;
      if (typeof parsed.volume === 'number') {
        state.settings.volume = clampNumber(parsed.volume, state.settings.volume, 0, 1);
      }
    } catch {
      // Alte Einstellungen sind optional.
    }
  }

  private mirrorLegacySettings(): void {
    try {
      this.storage.setItem(LEGACY_SETTINGS_KEY, JSON.stringify({ preset: this.current.settings.preset }));
    } catch {
      // Optional.
    }
  }

  /**
   * Übernimmt den früheren separaten Wetter-Schlüssel einmalig in den Spielstand und entfernt ihn.
   * `apply` = false entfernt den alten Schlüssel nur (Spielstand hat schon ein Wetterfeld).
   */
  private applyLegacyWeather(state: GameSave, apply: boolean): void {
    let raw: string | null = null;
    try {
      raw = this.storage.getItem(LEGACY_WEATHER_KEY);
    } catch {
      return;
    }
    if (raw === null) return;
    if (apply) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (isRecord(parsed) && isWeatherKind(parsed.kind)) {
          state.weather.kind = parsed.kind;
          state.weather.auto = parsed.auto !== false;
        }
      } catch {
        // Defekter alter Wetterstand wird ignoriert.
      }
    }
    try {
      this.storage.removeItem(LEGACY_WEATHER_KEY);
    } catch {
      // Optional.
    }
  }
}

function isQuotaLikeError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '');
  return /quota|quotaexceeded|dom exception 22|storage full|speicher voll/i.test(text);
}

function sanitizePlayerPatch(patch: Partial<PlayerSave>): Partial<PlayerSave> {
  const out: Partial<PlayerSave> = {};
  if (patch.x !== undefined) out.x = clampNumber(patch.x, 0, -100000, 100000);
  if (patch.y !== undefined) out.y = clampNumber(patch.y, 0, -1000, 10000);
  if (patch.z !== undefined) out.z = clampNumber(patch.z, 0, -100000, 100000);
  if (patch.heading !== undefined) out.heading = clampNumber(patch.heading, 0, -Math.PI * 4, Math.PI * 4);
  if (patch.health !== undefined) out.health = clampNumber(patch.health, 100, 0, 100);
  if (patch.armor !== undefined) out.armor = clampNumber(patch.armor, 0, 0, 150);
  if (patch.cash !== undefined) out.cash = Math.round(clampNumber(patch.cash, 0, 0, 1e12));
  if (patch.stamina !== undefined) out.stamina = clampNumber(patch.stamina, 100, 0, 100);
  if (patch.medkits !== undefined) out.medkits = Math.round(clampNumber(patch.medkits, 0, 0, 9));
  return out;
}

