/**
 * GTA FM – Etappe 1 (v1.4): erster spielbarer Stadt-Startblock "Neon Bay".
 * Auf dieser Datenbasis bauen die nächsten v1.4-Schritte Fahrzeuge, Missionen und weitere
 * Stadtteile auf (Spots, Kollisionen und Bewegung sind reine, testbare Logik).
 */

import {
  GTA_BMR336I_CONFIG,
  GTA_MOTOCROSS_CONFIG,
  GTA_TESLA_CONFIG,
  buildVehicleAabb,
  createVehicleState,
  type PhysicsWorld,
  type VehicleConfig,
  type VehicleState,
} from '../game/gtaFmPhysics.ts';

export type GtaSpotKind = 'garage' | 'diner' | 'mission' | 'radio' | 'viewpoint';

export interface GtaCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

export interface GtaBuilding {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  colorHex: number;
  accentHex: number;
  label?: string;
}

export interface GtaSpot {
  id: string;
  kind: GtaSpotKind;
  name: string;
  prompt: string;
  description: string;
  dialogueTitle: string;
  dialogueBody: string;
  accentHex: number;
  x: number;
  z: number;
  radius: number;
}

export interface GtaProp {
  id: string;
  kind:
    | 'car'
    | 'lamp'
    | 'palm'
    | 'tower'
    | 'bench'
    | 'hydrant'
    | 'planter'
    | 'bin'
    | 'trafficLight'
    | 'meter';
  x: number;
  z: number;
  rotation?: number;
  colorHex?: number;
}

export type GtaQualityTier = 'low' | 'normal' | 'high';

export interface GtaGraphicsProfile {
  tier: GtaQualityTier;
  label: string;
  pixelRatioCap: number;
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: number;
  bloom: boolean;
  bloomStrength: number;
  /** Dezente Staub-/Pollenpartikel im Sonnenlicht (ersetzt den früheren Regen). */
  atmosphereParticles: boolean;
  lightCones: boolean;
  environmentIntensity: number;
  skylineDensity: 0 | 1 | 2;
  extraDetails: boolean;
}

/** Ordnet die Portal-Grafikstufe einer GTA-FM-Qualitätsstufe zu. */
export function resolveGtaQualityTier(quality: string, lowSpecMode: boolean): GtaQualityTier {
  if (lowSpecMode || quality === 'low') return 'low';
  if (quality === 'medium') return 'normal';
  return 'high';
}

export function getGtaGraphicsProfile(quality: string, lowSpecMode: boolean): GtaGraphicsProfile {
  const tier = resolveGtaQualityTier(quality, lowSpecMode);
  if (tier === 'low') {
    return {
      tier,
      label: 'Low-Spec',
      pixelRatioCap: 1,
      antialias: false,
      shadows: false,
      shadowMapSize: 512,
      bloom: false,
      bloomStrength: 0,
      atmosphereParticles: false,
      lightCones: false,
      environmentIntensity: 0.28,
      skylineDensity: 0,
      extraDetails: false,
    };
  }
  if (tier === 'normal') {
    return {
      tier,
      label: 'Normal',
      pixelRatioCap: 1.35,
      antialias: true,
      shadows: true,
      shadowMapSize: 1024,
      bloom: false,
      bloomStrength: 0,
      atmosphereParticles: true,
      lightCones: true,
      environmentIntensity: 0.4,
      skylineDensity: 1,
      extraDetails: true,
    };
  }
  return {
    tier,
    label: 'High',
    pixelRatioCap: 2,
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    bloom: true,
    bloomStrength: 0.24,
    atmosphereParticles: true,
    lightCones: true,
    environmentIntensity: 0.5,
    skylineDensity: 2,
    extraDetails: true,
  };
}

export interface GtaRadioStation {
  id: string;
  name: string;
  frequency: string;
  tagline: string;
  accentHex: number;
  notes: number[];
}

export interface GtaProgress {
  visitedSpotIds: string[];
  activeMissionId: string | null;
  radioStationIndex: number;
}

export interface GtaPlayerState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  bobTime: number;
  moving: boolean;
  sprinting: boolean;
}

export interface GtaInputState {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  cameraYaw: number;
}

export const GTA_FM_VERSION = 'v1.7';
export const GTA_FM_PROGRESS_KEY = 'fmplays_gta_fm_v14_progress';
export const GTA_VEHICLE_STORAGE_KEY = 'fmplays_gta_fm_vehicle_v15';
export const GTA_BEST_LAP_STORAGE_KEY = 'fmplays_gta_fm_best_lap_v15';
export const GTA_LEADERBOARD_STORAGE_KEY = 'fmplays_gta_fm_leaderboard_v16';

export const GTA_PLAYER_RADIUS = 0.45;
export const GTA_WALK_SPEED = 4.3;
export const GTA_SPRINT_SPEED = 7.4;
/** Erweiterte Neon-Bay-Stadt: mehrere Distrikte mit eigenem Straßenraster. */
export const GTA_BLOCK_BOUNDS = {
  minX: -124,
  maxX: 124,
  minZ: -37,
  maxZ: 196,
};

/** Straßenraster: vertikale Straßen (x) und horizontale Straßen (z). */
export const GTA_ROAD_X: readonly number[] = [-80, 0, 80];
export const GTA_ROAD_Z: readonly number[] = [0, 80, 132];
export const GTA_ROAD_HALF_WIDTH = 4.2;
/** Die vertikalen Stadtstraßen enden an der Südachse (z = 132) vor dem Industriegebiet. */
export const GTA_CITY_ROAD_MAX_Z = 132;

/** Spieler startet direkt vor dem BMR-Autohändler (FM Garage). */
export const GTA_SPAWN: { x: number; z: number; yaw: number } = {
  x: -13,
  z: 8.6,
  yaw: Math.PI,
};

export const GTA_BUILDINGS: GtaBuilding[] = [
  {
    id: 'fm-garage',
    x: -20,
    z: 18,
    width: 16,
    depth: 14,
    height: 9,
    colorHex: 0x2a3147,
    accentHex: 0x38bdf8,
    label: 'FM Garage',
  },
  {
    id: 'south-west-tower',
    x: -21,
    z: 33,
    width: 18,
    depth: 8,
    height: 15,
    colorHex: 0x242b40,
    accentHex: 0x7dd3fc,
  },
  {
    id: 'liberty-diner',
    x: 19,
    z: 17,
    width: 16,
    depth: 12,
    height: 7,
    colorHex: 0x3b2530,
    accentHex: 0xff5d73,
    label: 'Liberty Diner',
  },
  {
    id: 'south-east-tower',
    x: 20,
    z: 32,
    width: 16,
    depth: 10,
    height: 17,
    colorHex: 0x1f2937,
    accentHex: 0xfb7185,
  },
  {
    id: 'contact-hq',
    x: -20,
    z: -18,
    width: 16,
    depth: 14,
    height: 11,
    colorHex: 0x24324a,
    accentHex: 0xfacc15,
    label: 'Kontakt-HQ',
  },
  {
    id: 'north-west-block',
    x: -20,
    z: -33,
    width: 16,
    depth: 8,
    height: 8,
    colorHex: 0x2b2f45,
    accentHex: 0xfbbf24,
  },
  {
    id: 'radio-tower-base',
    x: 19,
    z: -18,
    width: 16,
    depth: 14,
    height: 6,
    colorHex: 0x1f2a44,
    accentHex: 0x22d3ee,
    label: 'Radio FM Tower',
  },
  {
    id: 'north-east-block',
    x: 19,
    z: -33,
    width: 16,
    depth: 8,
    height: 13,
    colorHex: 0x283349,
    accentHex: 0x67e8f9,
  },
  // ---- Erweiterte Distrikte (West-, Ost- und Nordviertel) ----
  {
    id: 'west-inner-apartments',
    x: -58,
    z: -18,
    width: 16,
    depth: 12,
    height: 11,
    colorHex: 0x2b3148,
    accentHex: 0x38bdf8,
    label: 'West-Apartments',
  },
  {
    id: 'west-inner-offices',
    x: -58,
    z: 18,
    width: 16,
    depth: 14,
    height: 14,
    colorHex: 0x242b40,
    accentHex: 0x7dd3fc,
    label: 'West Offices',
  },
  {
    id: 'west-inner-hotel',
    x: -58,
    z: 60,
    width: 16,
    depth: 12,
    height: 17,
    colorHex: 0x2f2748,
    accentHex: 0xa78bfa,
    label: 'West Hotel',
  },
  {
    id: 'west-inner-mall',
    x: -58,
    z: 100,
    width: 16,
    depth: 12,
    height: 9,
    colorHex: 0x3b2530,
    accentHex: 0xf472b6,
    label: 'West Mall',
  },
  {
    id: 'east-inner-apartments',
    x: 58,
    z: -18,
    width: 16,
    depth: 12,
    height: 12,
    colorHex: 0x1f2a44,
    accentHex: 0x22d3ee,
    label: 'East-Apartments',
  },
  {
    id: 'east-inner-offices',
    x: 58,
    z: 18,
    width: 16,
    depth: 14,
    height: 10,
    colorHex: 0x283349,
    accentHex: 0x67e8f9,
    label: 'East Offices',
  },
  {
    id: 'east-inner-hotel',
    x: 58,
    z: 60,
    width: 16,
    depth: 12,
    height: 18,
    colorHex: 0x1f2937,
    accentHex: 0xfb7185,
    label: 'East Hotel',
  },
  {
    id: 'east-inner-mall',
    x: 58,
    z: 100,
    width: 16,
    depth: 12,
    height: 13,
    colorHex: 0x24324a,
    accentHex: 0xfacc15,
    label: 'East Mall',
  },
  {
    id: 'west-outer-tower',
    x: -100,
    z: -18,
    width: 16,
    depth: 12,
    height: 20,
    colorHex: 0x1b2440,
    accentHex: 0x60a5fa,
    label: 'West Tower',
  },
  {
    id: 'west-outer-block',
    x: -100,
    z: 18,
    width: 16,
    depth: 14,
    height: 9,
    colorHex: 0x2a3147,
    accentHex: 0x818cf8,
  },
  {
    id: 'west-outer-factory',
    x: -100,
    z: 60,
    width: 16,
    depth: 12,
    height: 12,
    colorHex: 0x2b2f45,
    accentHex: 0xfbbf24,
    label: 'Industrie West',
  },
  {
    id: 'west-outer-houses',
    x: -100,
    z: 100,
    width: 16,
    depth: 12,
    height: 8,
    colorHex: 0x334155,
    accentHex: 0xfde68a,
  },
  {
    id: 'east-outer-tower',
    x: 100,
    z: -18,
    width: 16,
    depth: 12,
    height: 19,
    colorHex: 0x16233f,
    accentHex: 0x38bdf8,
    label: 'East Tower',
  },
  {
    id: 'east-outer-block',
    x: 100,
    z: 18,
    width: 16,
    depth: 14,
    height: 10,
    colorHex: 0x2b3148,
    accentHex: 0x34d399,
  },
  {
    id: 'east-outer-factory',
    x: 100,
    z: 60,
    width: 16,
    depth: 12,
    height: 13,
    colorHex: 0x322b42,
    accentHex: 0xf97316,
    label: 'Industrie Ost',
  },
  {
    id: 'east-outer-houses',
    x: 100,
    z: 100,
    width: 16,
    depth: 12,
    height: 8,
    colorHex: 0x3b2530,
    accentHex: 0xf472b6,
  },
  {
    id: 'north-mid-west',
    x: -20,
    z: 60,
    width: 16,
    depth: 14,
    height: 12,
    colorHex: 0x24324a,
    accentHex: 0x22d3ee,
  },
  {
    id: 'north-mid-west-2',
    x: -20,
    z: 100,
    width: 16,
    depth: 12,
    height: 10,
    colorHex: 0x2b3148,
    accentHex: 0xa78bfa,
  },
  {
    id: 'north-mid-east',
    x: 20,
    z: 60,
    width: 16,
    depth: 14,
    height: 11,
    colorHex: 0x1f2a44,
    accentHex: 0xfacc15,
  },
  {
    id: 'north-mid-east-2',
    x: 20,
    z: 100,
    width: 16,
    depth: 12,
    height: 14,
    colorHex: 0x283349,
    accentHex: 0xfb7185,
  },
  // ---- Industrie- & Speedway-Zone im Süden (z 142..196) ----
  {
    id: 'industrial-warehouse-west',
    x: -98,
    z: 162,
    width: 30,
    depth: 26,
    height: 12,
    colorHex: 0x2b3147,
    accentHex: 0xf59e0b,
    label: 'Industriehalle West',
  },
  {
    id: 'industrial-depot-south',
    x: -98,
    z: 186,
    width: 26,
    depth: 12,
    height: 8,
    colorHex: 0x33324a,
    accentHex: 0xfbbf24,
  },
  {
    id: 'speedway-paddock',
    x: 64,
    z: 168,
    width: 46,
    depth: 16,
    height: 8,
    colorHex: 0x1f2a44,
    accentHex: 0x38bdf8,
    label: 'Speedway Paddock',
  },
];

// ---------------------------------------------------------------------------
// Parkbuchten an den Straßen x = 0 und z = 0 (halten die NPC-Spuren frei)
// ---------------------------------------------------------------------------

/** Tiefe einer Parkbucht: vom Fahrbahnrand bis zum Gehweg (Meter). */
export const GTA_PARKING_BAY_DEPTH = 2.6;

export interface GtaParkingBay {
  id: string;
  /** 'vertical': an einer Nord-Süd-Straße (Straßenmitte x = roadCoord), Bucht entlang z. */
  orientation: 'vertical' | 'horizontal';
  /** Straßenmitte quer zur Straße (x bei vertical, z bei horizontal). */
  roadCoord: number;
  /** Straßenseite: +1 = Osten (vertical) bzw. Süden (horizontal), -1 = Westen bzw. Norden. */
  side: 1 | -1;
  /** Mitte der Bucht entlang der Straße (z bei vertical, x bei horizontal). */
  center: number;
  /** Länge der Bucht entlang der Straße in Metern. */
  length: number;
}

export interface GtaParkingBayRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Parkbuchten auf den Straßen x = 0 und z = 0. Sie sind in den Gehweg vertieft und
 * liegen vollständig hinter dem Fahrbahnrand (4,2 m neben der Straßenmitte).
 * Die Fahrspuren (Mitte 2 m neben der Straßenmitte) bleiben damit frei.
 */
export const GTA_PARKING_BAYS: readonly GtaParkingBay[] = [
  // Straße x = 0, Westseite (Norden = -z)
  { id: 'park-x0w-n29', orientation: 'vertical', roadCoord: 0, side: -1, center: -29, length: 6 },
  { id: 'park-x0w-14', orientation: 'vertical', roadCoord: 0, side: -1, center: 14, length: 6 },
  { id: 'park-x0w-100', orientation: 'vertical', roadCoord: 0, side: -1, center: 100, length: 6 },
  // Straße x = 0, Ostseite
  { id: 'park-x0e-n18', orientation: 'vertical', roadCoord: 0, side: 1, center: -18, length: 6 },
  { id: 'park-x0e-30', orientation: 'vertical', roadCoord: 0, side: 1, center: 30, length: 6 },
  { id: 'park-x0e-60', orientation: 'vertical', roadCoord: 0, side: 1, center: 60, length: 6 },
  // Straße z = 0, Südseite: Parkstreifen vor der FM Garage (3 Buchten)
  { id: 'park-z0s-w16', orientation: 'horizontal', roadCoord: 0, side: 1, center: -16, length: 6 },
  { id: 'park-z0s-w22', orientation: 'horizontal', roadCoord: 0, side: 1, center: -22, length: 6 },
  { id: 'park-z0s-w28', orientation: 'horizontal', roadCoord: 0, side: 1, center: -28, length: 6 },
  // Straße z = 0, Nordseite
  { id: 'park-z0n-w34', orientation: 'horizontal', roadCoord: 0, side: -1, center: -34, length: 6 },
  { id: 'park-z0n-w50', orientation: 'horizontal', roadCoord: 0, side: -1, center: -50, length: 6 },
  { id: 'park-z0n-e50', orientation: 'horizontal', roadCoord: 0, side: -1, center: 50, length: 6 },
];

export function getGtaParkingBayRect(bay: GtaParkingBay): GtaParkingBayRect {
  const inner = GTA_ROAD_HALF_WIDTH;
  const outer = GTA_ROAD_HALF_WIDTH + GTA_PARKING_BAY_DEPTH;
  if (bay.orientation === 'vertical') {
    const x1 = bay.roadCoord + bay.side * inner;
    const x2 = bay.roadCoord + bay.side * outer;
    return {
      minX: Math.min(x1, x2),
      maxX: Math.max(x1, x2),
      minZ: bay.center - bay.length / 2,
      maxZ: bay.center + bay.length / 2,
    };
  }
  const z1 = bay.roadCoord + bay.side * inner;
  const z2 = bay.roadCoord + bay.side * outer;
  return {
    minX: bay.center - bay.length / 2,
    maxX: bay.center + bay.length / 2,
    minZ: Math.min(z1, z2),
    maxZ: Math.max(z1, z2),
  };
}

/** Mittelpunkt einer Parkbucht und passende Parkrichtung (Rechtsverkehr). */
export function getGtaParkingBayCenter(bay: GtaParkingBay): { x: number; z: number; rotation: number } {
  const rect = getGtaParkingBayRect(bay);
  return {
    x: (rect.minX + rect.maxX) / 2,
    z: (rect.minZ + rect.maxZ) / 2,
    rotation:
      bay.orientation === 'vertical'
        ? bay.side > 0
          ? 0
          : Math.PI
        : bay.side > 0
          ? Math.PI / 2
          : -Math.PI / 2,
  };
}

export function isInGtaParkingBay(
  x: number,
  z: number,
  bays: readonly GtaParkingBay[] = GTA_PARKING_BAYS,
): boolean {
  return bays.some((bay) => {
    const rect = getGtaParkingBayRect(bay);
    return x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;
  });
}

function parkedCarProp(id: string, bayId: string, colorHex: number): GtaProp {
  const bay = GTA_PARKING_BAYS.find((entry) => entry.id === bayId);
  if (!bay) throw new Error(`Unbekannte Parkbucht: ${bayId}`);
  const center = getGtaParkingBayCenter(bay);
  return { id, kind: 'car', x: center.x, z: center.z, rotation: center.rotation, colorHex };
}

export const GTA_PROPS: GtaProp[] = [
  // Gedeckte, natürliche Autolacke für die Parkbuchten (kein Neon-Look)
  parkedCarProp('car-1', 'park-x0w-14', 0x8a3b37),
  parkedCarProp('car-2', 'park-x0e-n18', 0x4f6b7a),
  parkedCarProp('car-3', 'park-z0n-w34', 0xb59a5a),
  parkedCarProp('car-4', 'park-x0e-30', 0x55506b),
  parkedCarProp('car-5', 'park-x0w-n29', 0x4f6b4f),
  parkedCarProp('car-6', 'park-x0e-60', 0xa24a3c),
  parkedCarProp('car-7', 'park-x0w-100', 0x5c7482),
  parkedCarProp('car-8', 'park-z0n-w50', 0xb0823f),
  parkedCarProp('car-9', 'park-z0n-e50', 0x6f7478),
  { id: 'tower', kind: 'tower', x: 26.5, z: -23, colorHex: 0x22d3ee },
  { id: 'lamp-1', kind: 'lamp', x: -6.2, z: 6.2 },
  { id: 'lamp-2', kind: 'lamp', x: 6.2, z: 6.2 },
  { id: 'lamp-3', kind: 'lamp', x: -6.2, z: -6.2 },
  { id: 'lamp-4', kind: 'lamp', x: 6.2, z: -6.2 },
  { id: 'lamp-5', kind: 'lamp', x: -6.2, z: 22 },
  { id: 'lamp-6', kind: 'lamp', x: 6.2, z: -22 },
  { id: 'palm-1', kind: 'palm', x: -10.5, z: 6.8 },
  { id: 'palm-2', kind: 'palm', x: 10.5, z: 6.8 },
  { id: 'palm-3', kind: 'palm', x: -10.5, z: -6.8 },
  { id: 'palm-4', kind: 'palm', x: 10.5, z: -6.8 },
  { id: 'bench-1', kind: 'bench', x: -8.4, z: 4.8, rotation: 0 },
  { id: 'bench-2', kind: 'bench', x: 8.4, z: 4.8, rotation: Math.PI },
  { id: 'bench-3', kind: 'bench', x: -8.4, z: -4.8, rotation: 0 },
  { id: 'bench-4', kind: 'bench', x: 8.4, z: -4.8, rotation: Math.PI },
  { id: 'hydrant-1', kind: 'hydrant', x: -6.9, z: 10.5 },
  { id: 'hydrant-2', kind: 'hydrant', x: 6.9, z: -12.5 },
  { id: 'bin-1', kind: 'bin', x: 7.1, z: 12.1 },
  { id: 'bin-2', kind: 'bin', x: -7.1, z: -12.1 },
  { id: 'planter-1', kind: 'planter', x: -9.6, z: 14.5 },
  { id: 'planter-2', kind: 'planter', x: 9.6, z: 14.5 },
  { id: 'planter-3', kind: 'planter', x: -9.6, z: -14.5 },
  { id: 'planter-4', kind: 'planter', x: 9.6, z: -14.5 },
  { id: 'traffic-nw', kind: 'trafficLight', x: -5.2, z: -5.2, rotation: Math.PI / 2 },
  { id: 'traffic-ne', kind: 'trafficLight', x: 5.2, z: -5.2, rotation: Math.PI },
  { id: 'traffic-sw', kind: 'trafficLight', x: -5.2, z: 5.2, rotation: 0 },
  { id: 'traffic-se', kind: 'trafficLight', x: 5.2, z: 5.2, rotation: -Math.PI / 2 },
];

export const GTA_SPOTS: GtaSpot[] = [
  {
    id: 'garage',
    kind: 'garage',
    name: 'BMR Autohändler',
    prompt: 'Autohaus ansehen',
    description: 'Autohandel am Broadway – hier steht dein gratis BMR 336i.',
    dialogueTitle: 'BMR Autohandel',
    dialogueBody:
      'Der Händler drückt dir den Schlüssel in die Hand: „Der BMR 336i gehört dir – gratis zum Start von Neon Bay. Reihensechszylinder, Heckantrieb, 90er-Limousine. Stell ihn vorher gut ab.“',
    accentHex: 0x38bdf8,
    x: -16,
    z: 8.6,
    radius: 2.6,
  },
  {
    id: 'diner',
    kind: 'diner',
    name: 'Liberty Diner',
    prompt: 'Im Diner stärken',
    description: 'Neon-Diner mit Kaffee, Burger und Stadtklatsch.',
    dialogueTitle: 'Liberty Diner',
    dialogueBody:
      'Frischer Kaffee und ein Burger für den Start. Die Kellnerin zwinkert: „Bleib heute Nacht in Neon Bay – hier passiert gleich etwas.“',
    accentHex: 0xff5d73,
    x: 14,
    z: 9.2,
    radius: 2.6,
  },
  {
    id: 'mission-board',
    kind: 'mission',
    name: 'Kontakt-HQ',
    prompt: 'Kurierfahrt annehmen',
    description: 'Kurierfahrt: 3 Pakete durch Neon Bay liefern – mit Zeitlimit und Bestzeit.',
    dialogueTitle: 'Kontakt-HQ · Kurierfahrt',
    dialogueBody:
      'Ein anonymer Kontakt schickt eine Nachricht: „Drei Pakete, drei Stopps: Hafen-Promenade, East Mall und Speedway-Einfahrt. Du hast 150 Sekunden – der Timer läuft, sobald du zusagst. Ein Auto ist schneller als deine Füße.“',
    accentHex: 0xfacc15,
    x: -14,
    z: -8.8,
    radius: 2.6,
  },
  {
    id: 'radio-tower',
    kind: 'radio',
    name: 'Radio FM Tower',
    prompt: 'Radio umschalten',
    description: 'Drei Sender mit eigenem Sound.',
    dialogueTitle: 'Radio FM Tower',
    dialogueBody: 'Der Sender wechselt!',
    accentHex: 0x22d3ee,
    x: 12,
    z: -8.8,
    radius: 2.6,
  },
  {
    id: 'harbor-view',
    kind: 'viewpoint',
    name: 'Hafen-Promenade',
    prompt: 'Aussicht genießen',
    description: 'Blick über die Neon Bay und den Uhrturm.',
    dialogueTitle: 'Hafen-Promenade',
    dialogueBody:
      'Wellen schlagen gegen die Kaimauer, in der Ferne leuchtet der Uhrturm. Von hier starten später Boote und weitere Stadtteile.',
    accentHex: 0xf97316,
    x: 0,
    z: -30,
    radius: 3,
  },
];

export const GTA_RADIO_STATIONS: GtaRadioStation[] = [
  {
    id: 'neon-synth',
    name: 'FM Neon 98.4',
    frequency: '98.4',
    tagline: 'Synthwave für Nachtfahrten',
    accentHex: 0x38bdf8,
    notes: [440, 523.25, 659.25, 783.99],
  },
  {
    id: 'harbor-lofi',
    name: 'Hafen-Radio 101.2',
    frequency: '101.2',
    tagline: 'Lo-Fi Beats am Wasser',
    accentHex: 0xfacc15,
    notes: [392, 466.16, 587.33, 698.46],
  },
  {
    id: 'turbo-drift',
    name: 'Turbo FM 104.6',
    frequency: '104.6',
    tagline: 'Drift-Beats & Motoren',
    accentHex: 0xf43f5e,
    notes: [523.25, 622.25, 783.99, 932.33],
  },
];

// ---------------------------------------------------------------------------
// Süd-Zone: Industrie, Drift-Gelände und Neon Bay Speedway
// ---------------------------------------------------------------------------

/** Asphaltierte Süd-Zone (Industriegebiet + Drift + Rennstrecke) hinter der Südachse. */
export const GTA_SOUTH_ZONE = {
  minX: GTA_BLOCK_BOUNDS.minX,
  maxX: GTA_BLOCK_BOUNDS.maxX,
  minZ: 142,
  maxZ: GTA_BLOCK_BOUNDS.maxZ,
} as const;

/** Zufahrten von der Südachse (z = 132) zum Drift-Gelände und zum Speedway. */
export const GTA_CONNECTORS = [
  { id: 'connector-drift', minX: -46, maxX: -34, minZ: 127.8, maxZ: 148 },
  { id: 'connector-speedway', minX: 59, maxX: 69, minZ: 127.8, maxZ: 148 },
] as const;

/** Industrie- und Drift-Gelände im Südwesten. */
export const GTA_DRIFT_YARD = {
  id: 'drift-yard',
  name: 'Industrial Drift Yard',
  minX: -70,
  maxX: -10,
  minZ: 148,
  maxZ: 190,
} as const;

/** Rechteckiger Rundkurs im Südosten (Breite 8,4 m, Centerline-Rechteck 104 × 40 m). */
export const GTA_SPEEDWAY = {
  id: 'neon-bay-speedway',
  name: 'Neon Bay Speedway',
  halfWidth: 4.2,
  outer: { minX: 7.8, maxX: 120.2, minZ: 143.8, maxZ: 192.2 },
  inner: { minX: 16.2, maxX: 111.8, minZ: 152.2, maxZ: 183.8 },
  startLine: { x: 64, z: 148 },
} as const;

export type GtaBarrierKind = 'tire' | 'guardrail' | 'concrete';

export interface GtaBarrier {
  id: string;
  kind: GtaBarrierKind;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

/** Reifenwälle, Beton-Inseln und Leitplanken mit Lücken für die Zufahrten. */
export const GTA_BARRIERS: GtaBarrier[] = [
  // Drift-Gelände: Reifenwälle rundherum, Einfahrt im Norden (x -46..-34)
  { id: 'drift-wall-n-west', kind: 'tire', minX: -70, maxX: -46, minZ: 147, maxZ: 148, height: 1.1 },
  { id: 'drift-wall-n-east', kind: 'tire', minX: -34, maxX: -10, minZ: 147, maxZ: 148, height: 1.1 },
  { id: 'drift-wall-south', kind: 'tire', minX: -70, maxX: -10, minZ: 190, maxZ: 191, height: 1.1 },
  { id: 'drift-wall-west', kind: 'tire', minX: -71, maxX: -70, minZ: 147, maxZ: 191, height: 1.1 },
  { id: 'drift-wall-east', kind: 'tire', minX: -10, maxX: -9, minZ: 147, maxZ: 191, height: 1.1 },
  // Beton-Inseln mitten auf dem Platz: Slalom- und Donut-Ziele
  { id: 'drift-island-west', kind: 'concrete', minX: -52, maxX: -46, minZ: 166, maxZ: 172, height: 1.0 },
  { id: 'drift-island-east', kind: 'concrete', minX: -34, maxX: -28, minZ: 166, maxZ: 172, height: 1.0 },
  // Speedway: Leitplanken außen, Einfahrt im Norden (x 59..69)
  { id: 'speedway-outer-n-west', kind: 'guardrail', minX: 7.8, maxX: 59, minZ: 142.8, maxZ: 143.8, height: 1.3 },
  { id: 'speedway-outer-n-east', kind: 'guardrail', minX: 69, maxX: 120.2, minZ: 142.8, maxZ: 143.8, height: 1.3 },
  { id: 'speedway-outer-south', kind: 'guardrail', minX: 7.8, maxX: 120.2, minZ: 192.2, maxZ: 193.2, height: 1.3 },
  { id: 'speedway-outer-west', kind: 'guardrail', minX: 6.8, maxX: 7.8, minZ: 142.8, maxZ: 193.2, height: 1.3 },
  { id: 'speedway-outer-east', kind: 'guardrail', minX: 120.2, maxX: 121.2, minZ: 142.8, maxZ: 193.2, height: 1.3 },
];

/** Torfolge für eine Speedway-Runde: Start/Ziel (Ost) → Kurve 1 (Süd) → Kurve 2 (West) → Kurve 3 (Nord). */
export interface GtaTrackGate {
  index: number;
  x: number;
  z: number;
  radius: number;
  dirX: number;
  dirZ: number;
}

export const GTA_TRACK_GATES: GtaTrackGate[] = [
  { index: 0, x: 64, z: 148, radius: 7, dirX: 1, dirZ: 0 },
  { index: 1, x: 116, z: 168, radius: 7, dirX: 0, dirZ: 1 },
  { index: 2, x: 64, z: 188, radius: 7, dirX: -1, dirZ: 0 },
  { index: 3, x: 12, z: 168, radius: 7, dirX: 0, dirZ: -1 },
];

export interface GtaTrackState {
  nextGateIndex: number;
  lapActive: boolean;
  lapStartTime: number;
  currentLapTime: number;
  lastLapTime: number | null;
  bestLapTime: number | null;
  lapCount: number;
}

export function createGtaTrackState(bestLapTime: number | null = null): GtaTrackState {
  return {
    nextGateIndex: 0,
    lapActive: false,
    lapStartTime: 0,
    currentLapTime: 0,
    lastLapTime: null,
    bestLapTime:
      typeof bestLapTime === 'number' && Number.isFinite(bestLapTime) && bestLapTime > 0
        ? bestLapTime
        : null,
    lapCount: 0,
  };
}

/** Reine Rundenlogik: Tore in Reihenfolge und mit passender Fahrtrichtung durchfahren. */
export function stepGtaTrackLap(
  state: GtaTrackState,
  vehicle: { x: number; z: number; vx: number; vz: number },
  timeSec: number,
): GtaTrackState {
  const now = Number.isFinite(timeSec) ? timeSec : 0;
  const gate = GTA_TRACK_GATES[state.nextGateIndex] ?? GTA_TRACK_GATES[0];
  const dx = vehicle.x - gate.x;
  const dz = vehicle.z - gate.z;
  const inGate = dx * dx + dz * dz <= gate.radius * gate.radius;
  const forwardAlong = vehicle.vx * gate.dirX + vehicle.vz * gate.dirZ;
  if (!inGate || forwardAlong < 1.5) {
    return {
      ...state,
      currentLapTime: state.lapActive ? Math.max(0, now - state.lapStartTime) : 0,
    };
  }

  let { lapActive, lapStartTime, lastLapTime, bestLapTime, lapCount } = state;
  if (state.nextGateIndex === 0) {
    if (lapActive) {
      const lapTime = now - lapStartTime;
      if (lapTime >= 3) {
        lastLapTime = lapTime;
        bestLapTime = bestLapTime === null || lapTime < bestLapTime ? lapTime : bestLapTime;
        lapCount += 1;
      }
    }
    lapActive = true;
    lapStartTime = now;
  }
  const nextGateIndex = (state.nextGateIndex + 1) % GTA_TRACK_GATES.length;
  return {
    nextGateIndex,
    lapActive,
    lapStartTime,
    currentLapTime: lapActive ? Math.max(0, now - lapStartTime) : 0,
    lastLapTime,
    bestLapTime,
    lapCount,
  };
}

export function formatGtaLapTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '--:--.--';
  }
  const totalCentis = Math.max(0, Math.round(seconds * 100));
  const mins = Math.floor(totalCentis / 6000);
  const restSeconds = (totalCentis % 6000) / 100;
  return `${String(mins).padStart(2, '0')}:${restSeconds.toFixed(2).padStart(5, '0')}`;
}

export function loadStoredGtaBestLap(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(GTA_BEST_LAP_STORAGE_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function saveStoredGtaBestLap(seconds: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GTA_BEST_LAP_STORAGE_KEY, String(seconds));
  } catch {
    // ignore storage quota errors
  }
}

// ---------------------------------------------------------------------------
// Fahrzeuge, Kamera-Ansichten und Speicherung
// ---------------------------------------------------------------------------

export type GtaVehicleId = 'bmr336i' | 'tesla' | 'motocross';
export type GtaVehicleSoundProfile = 'inline6' | 'electric' | 'single';
export type GtaVehicleKind = 'car' | 'bike';

export interface GtaVehicleSpec {
  id: GtaVehicleId;
  name: string;
  /** Vorbild-Klasse für die Anzeige (z. B. BMW-E36-Klasse, Tesla-Stil). */
  modelLabel: string;
  tagline: string;
  description: string;
  accentHex: number;
  paintHex: number;
  /** Schlüssel in GTA_CAR_MODEL_FILES / GtaModelLibrary. */
  modelKey: string;
  soundProfile: GtaVehicleSoundProfile;
  drivetrainLabel: string;
  /** Fahrzeugart: bestimmt Kamera-Rig (Auto oder Motorrad). */
  kind: GtaVehicleKind;
  config: VehicleConfig;
}

export const GTA_VEHICLES: readonly GtaVehicleSpec[] = [
  {
    id: 'bmr336i',
    name: 'BMR 336i',
    modelLabel: 'BMW-E36-Klasse',
    tagline: 'Reihensechszylinder · Heckantrieb · Drift-Maschine',
    description:
      'Klassischer 90er-Sportler mit Heckantrieb: drehfreudiger Sauger, kerniger Auspuff und ein Heck, das mit der Handbremse willig ausbricht.',
    accentHex: 0x22c55e,
    paintHex: 0x2f7d5b,
    modelKey: 'player',
    soundProfile: 'inline6',
    drivetrainLabel: 'RWD · 6-Zylinder',
    kind: 'car',
    config: GTA_BMR336I_CONFIG,
  },
  {
    id: 'tesla',
    name: 'Volt E',
    modelLabel: 'Tesla-Stil · Elektro',
    tagline: 'Sofortiges Drehmoment · E-Motor · Allrad-Grip',
    description:
      'Moderne Elektro-Limousine im Tesla-Stil: volles Drehmoment ab 0 km/h, leises futuristisches Surren, starke Rekuperation und viel Grip in Kurven.',
    accentHex: 0x60a5fa,
    paintHex: 0xf1f5f9,
    modelKey: 'player-tesla',
    soundProfile: 'electric',
    drivetrainLabel: 'AWD · E-Motor',
    kind: 'car',
    config: GTA_TESLA_CONFIG,
  },
  {
    id: 'motocross',
    name: 'MX 450',
    modelLabel: 'Motocross · Dirt Bike',
    tagline: 'Leicht · Einzylinder · Wheelie & Drift',
    description:
      'Leichte Motocross-Maschine mit Einzylinder: extrem handlich, starkes Drehmoment unten, kurze Übersetzung und ein Heck, das mit der Handbremse ausbricht.',
    accentHex: 0x84cc16,
    paintHex: 0x22c55e,
    modelKey: 'player-motocross',
    soundProfile: 'single',
    drivetrainLabel: 'RWD · Einzylinder · 118 kg',
    kind: 'bike',
    config: GTA_MOTOCROSS_CONFIG,
  },
];

export function normalizeGtaVehicleId(raw: unknown): GtaVehicleId {
  if (raw === 'tesla') return 'tesla';
  if (raw === 'motocross') return 'motocross';
  return 'bmr336i';
}

export function getGtaVehicleSpec(id: unknown): GtaVehicleSpec {
  const normalized = normalizeGtaVehicleId(id);
  return GTA_VEHICLES.find((v) => v.id === normalized) ?? GTA_VEHICLES[0];
}

export function loadStoredGtaVehicleId(): GtaVehicleId {
  if (typeof window === 'undefined') return 'bmr336i';
  try {
    return normalizeGtaVehicleId(window.localStorage.getItem(GTA_VEHICLE_STORAGE_KEY));
  } catch {
    return 'bmr336i';
  }
}

export function saveStoredGtaVehicleId(id: GtaVehicleId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GTA_VEHICLE_STORAGE_KEY, id);
  } catch {
    // ignore storage quota errors
  }
}

// ---------------------------------------------------------------------------
// Checkpoint-Rennen auf dem Speedway + Bestenliste
// ---------------------------------------------------------------------------

export const GTA_RACE_TRACK_ID = 'speedway';
export const GTA_RACE_LAPS = 2;
export const GTA_RACE_COUNTDOWN_SEC = 3;
/** Startaufstellung: 10 m vor der Start/Ziel-Linie (x = 64), Blick nach Osten (+X). */
export const GTA_RACE_START_GRID = { x: 54, z: 148, yaw: Math.PI / 2 } as const;
/** Torfolge für das Rennen: pro Runde K1 → K2 → K3 → Start/Ziel, insgesamt 2 Runden. */
export const GTA_RACE_CHECKPOINTS: readonly number[] = [1, 2, 3, 0, 1, 2, 3, 0];
export const GTA_RACE_TOTAL_CHECKPOINTS = GTA_RACE_CHECKPOINTS.length;
/** Plausibilitätsgrenzen für Bestenlisten-Einträge (Millisekunden). */
export const GTA_RACE_MIN_TOTAL_MS = 10_000;
export const GTA_RACE_MAX_TOTAL_MS = 15 * 60 * 1000;
export const GTA_RACE_MIN_LAP_MS = 4_000;
export const GTA_LEADERBOARD_MAX_ENTRIES = 10;

export type GtaRacePhase = 'idle' | 'countdown' | 'racing' | 'finished';

export interface GtaRaceState {
  phase: GtaRacePhase;
  /** Verbleibende Sekunden im Countdown (nur bei phase = 'countdown'). */
  countdown: number;
  /** Laufende Rennzeit in Sekunden. */
  elapsed: number;
  /** Index des nächsten Checkpoints in GTA_RACE_CHECKPOINTS. */
  checkpointIndex: number;
  /** Aktuelle Runde (1-basiert). */
  lap: number;
  /** Rennzeit beim Start der aktuellen Runde. */
  lapStartTime: number;
  lastLapTime: number | null;
  bestLapTime: number | null;
  totalTime: number | null;
  vehicleId: GtaVehicleId;
}

export interface GtaRaceStepEvents {
  /** Neue Countdown-Zahl (2, 1) oder 0 für GO; null wenn unverändert. */
  countdownTick: number | null;
  go: boolean;
  checkpointPassed: boolean;
  lapCompleted: boolean;
  finished: boolean;
}

export function createGtaRaceState(): GtaRaceState {
  return {
    phase: 'idle',
    countdown: 0,
    elapsed: 0,
    checkpointIndex: 0,
    lap: 1,
    lapStartTime: 0,
    lastLapTime: null,
    bestLapTime: null,
    totalTime: null,
    vehicleId: 'bmr336i',
  };
}

export function startGtaRace(vehicleId: GtaVehicleId): GtaRaceState {
  return {
    phase: 'countdown',
    countdown: GTA_RACE_COUNTDOWN_SEC,
    elapsed: 0,
    checkpointIndex: 0,
    lap: 1,
    lapStartTime: 0,
    lastLapTime: null,
    bestLapTime: null,
    totalTime: null,
    vehicleId,
  };
}

/** Nächstes Tor, das im Rennen durchfahren werden muss (null außerhalb eines Rennens). */
export function getGtaRaceCheckpointGate(state: GtaRaceState): GtaTrackGate | null {
  if (state.phase !== 'racing' && state.phase !== 'countdown') return null;
  const gateIndex = GTA_RACE_CHECKPOINTS[state.checkpointIndex];
  return gateIndex === undefined ? null : GTA_TRACK_GATES[gateIndex] ?? null;
}

/**
 * Reine Rennlogik: Countdown → Rennen → Ziel. Tore müssen in Reihenfolge und mit
 * passender Fahrtrichtung durchfahren werden. `dt` ist die Frame-Zeit in Sekunden.
 */
export function stepGtaRace(
  state: GtaRaceState,
  vehicle: { x: number; z: number; vx: number; vz: number },
  dt: number,
): { state: GtaRaceState; events: GtaRaceStepEvents } {
  const events: GtaRaceStepEvents = {
    countdownTick: null,
    go: false,
    checkpointPassed: false,
    lapCompleted: false,
    finished: false,
  };
  const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.1)) : 0;
  if (state.phase === 'idle' || state.phase === 'finished' || safeDt === 0) {
    return { state, events };
  }

  if (state.phase === 'countdown') {
    const nextCountdown = state.countdown - safeDt;
    if (nextCountdown > 0) {
      const before = Math.ceil(state.countdown);
      const after = Math.ceil(nextCountdown);
      if (after !== before) events.countdownTick = after;
      return { state: { ...state, countdown: nextCountdown }, events };
    }
    events.go = true;
    events.countdownTick = 0;
    return {
      state: {
        ...state,
        phase: 'racing',
        countdown: 0,
        elapsed: 0,
        lapStartTime: 0,
      },
      events,
    };
  }

  // phase === 'racing'
  const next: GtaRaceState = { ...state, elapsed: state.elapsed + safeDt };
  const gateIndex = GTA_RACE_CHECKPOINTS[next.checkpointIndex];
  const gate = gateIndex === undefined ? undefined : GTA_TRACK_GATES[gateIndex];
  if (gate) {
    const dx = vehicle.x - gate.x;
    const dz = vehicle.z - gate.z;
    const inGate = dx * dx + dz * dz <= gate.radius * gate.radius;
    const forwardAlong = vehicle.vx * gate.dirX + vehicle.vz * gate.dirZ;
    if (inGate && forwardAlong >= 1.5) {
      events.checkpointPassed = true;
      next.checkpointIndex = state.checkpointIndex + 1;
      if (next.checkpointIndex % GTA_TRACK_GATES.length === 0) {
        const lapTime = Math.max(0, next.elapsed - state.lapStartTime);
        next.lastLapTime = lapTime;
        next.bestLapTime =
          state.bestLapTime === null || lapTime < state.bestLapTime ? lapTime : state.bestLapTime;
        next.lapStartTime = next.elapsed;
        events.lapCompleted = true;
      }
      if (next.checkpointIndex >= GTA_RACE_CHECKPOINTS.length) {
        next.phase = 'finished';
        next.totalTime = next.elapsed;
        next.lap = GTA_RACE_LAPS;
        events.finished = true;
      } else {
        next.lap = Math.min(GTA_RACE_LAPS, Math.floor(next.checkpointIndex / GTA_TRACK_GATES.length) + 1);
      }
    }
  }
  return { state: next, events };
}

export interface GtaLeaderboardEntry {
  id: string;
  username: string;
  vehicleId: GtaVehicleId;
  totalMs: number;
  bestLapMs: number | null;
  createdAt: number;
}

export interface GtaRaceResultInput {
  totalMs: number;
  bestLapMs: number | null;
  laps: number;
}

/** Prüft, ob ein Rennergebnis plausibel ist (Schutz vor offensichtlich manipulierten Zeiten). */
export function isPlausibleGtaRaceResult(input: GtaRaceResultInput): boolean {
  const { totalMs, bestLapMs, laps } = input;
  if (!Number.isInteger(totalMs) || totalMs < GTA_RACE_MIN_TOTAL_MS || totalMs > GTA_RACE_MAX_TOTAL_MS) {
    return false;
  }
  if (laps !== GTA_RACE_LAPS) return false;
  if (bestLapMs !== null) {
    if (!Number.isInteger(bestLapMs)) return false;
    if (bestLapMs < GTA_RACE_MIN_LAP_MS || bestLapMs > totalMs) return false;
  }
  return true;
}

/** Sortiert Bestenlisten-Einträge: schnellste Gesamtzeit zuerst, bei Gleichstand der ältere Eintrag. */
export function sortGtaLeaderboardEntries(entries: readonly GtaLeaderboardEntry[]): GtaLeaderboardEntry[] {
  return [...entries].sort((a, b) => a.totalMs - b.totalMs || a.createdAt - b.createdAt);
}

/** Validiert und normalisiert Bestenlisten-Einträge (z. B. aus localStorage oder API). */
export function normalizeGtaLeaderboardEntries(raw: unknown): GtaLeaderboardEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: GtaLeaderboardEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const totalMs = Number(row.totalMs);
    const rawBestLap = row.bestLapMs;
    const bestLapMs =
      rawBestLap === null || rawBestLap === undefined ? null : Number(rawBestLap);
    const laps = row.laps === undefined ? GTA_RACE_LAPS : Number(row.laps);
    if (!isPlausibleGtaRaceResult({ totalMs, bestLapMs, laps })) continue;
    const vehicleId = normalizeGtaVehicleId(row.vehicleId);
    const username =
      typeof row.username === 'string' && row.username.trim()
        ? row.username.trim().slice(0, 24)
        : 'Admin';
    const createdAt = Number.isFinite(Number(row.createdAt)) ? Number(row.createdAt) : 0;
    const id =
      typeof row.id === 'string' && row.id.trim()
        ? row.id.trim().slice(0, 64)
        : `local-${createdAt}-${totalMs}`;
    entries.push({ id, username, vehicleId, totalMs, bestLapMs, createdAt });
  }
  return sortGtaLeaderboardEntries(entries).slice(0, GTA_LEADERBOARD_MAX_ENTRIES);
}

export function loadLocalGtaLeaderboard(): GtaLeaderboardEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GTA_LEADERBOARD_STORAGE_KEY);
    if (!raw) return [];
    return normalizeGtaLeaderboardEntries(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveLocalGtaLeaderboard(entries: readonly GtaLeaderboardEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      GTA_LEADERBOARD_STORAGE_KEY,
      JSON.stringify(sortGtaLeaderboardEntries(entries).slice(0, GTA_LEADERBOARD_MAX_ENTRIES)),
    );
  } catch {
    // ignore storage quota errors
  }
}

/** Fügt einen lokalen Eintrag hinzu (Fallback, wenn der Server nicht erreichbar ist). */
export function addLocalGtaLeaderboardEntry(
  entry: Omit<GtaLeaderboardEntry, 'id'> & { id?: string },
): GtaLeaderboardEntry[] {
  const next = normalizeGtaLeaderboardEntries([
    ...loadLocalGtaLeaderboard(),
    { ...entry, id: entry.id ?? `local-${entry.createdAt}-${entry.totalMs}` },
  ]);
  saveLocalGtaLeaderboard(next);
  return next;
}

// ---------------------------------------------------------------------------
// Kurierfahrt (Liefermission, v1.7)
// ---------------------------------------------------------------------------

export const GTA_DELIVERY_MISSION_ID = 'first-contact';
export const GTA_DELIVERY_TIME_LIMIT_SEC = 150;
export const GTA_DELIVERY_STORAGE_KEY = 'fmplays_gta_fm_delivery_v17';

export interface GtaDeliveryStop {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  accentHex: number;
}

/** Drei Lieferstopps auf freien Fahrbahnen/Zufahrten: Hafen → East Mall → Speedway. */
export const GTA_DELIVERY_STOPS: readonly GtaDeliveryStop[] = [
  { id: 'harbor', name: 'Hafen-Promenade', x: 0, z: -28, radius: 7, accentHex: 0x38bdf8 },
  { id: 'east-mall', name: 'East Mall', x: 80, z: 100, radius: 7, accentHex: 0xf472b6 },
  { id: 'speedway', name: 'Speedway-Einfahrt', x: 64, z: 136, radius: 7, accentHex: 0xfacc15 },
];

export type GtaDeliveryPhase = 'idle' | 'active' | 'finished' | 'failed';

export interface GtaDeliveryState {
  phase: GtaDeliveryPhase;
  /** Verbleibende Sekunden im Zeitlimit. */
  remaining: number;
  /** Verstrichene Sekunden seit dem Start. */
  elapsed: number;
  /** Index des nächsten Stopps in GTA_DELIVERY_STOPS. */
  stopIndex: number;
  totalTime: number | null;
}

export interface GtaDeliveryStepEvents {
  stopReached: boolean;
  finished: boolean;
  failed: boolean;
  stopIndex: number;
}

export function createGtaDeliveryState(): GtaDeliveryState {
  return {
    phase: 'idle',
    remaining: GTA_DELIVERY_TIME_LIMIT_SEC,
    elapsed: 0,
    stopIndex: 0,
    totalTime: null,
  };
}

export function startGtaDelivery(): GtaDeliveryState {
  return {
    phase: 'active',
    remaining: GTA_DELIVERY_TIME_LIMIT_SEC,
    elapsed: 0,
    stopIndex: 0,
    totalTime: null,
  };
}

/** Nächster Lieferstopp (null, wenn keine Kurierfahrt aktiv ist). */
export function getGtaDeliveryStop(
  state: Pick<GtaDeliveryState, 'phase' | 'stopIndex'>,
): GtaDeliveryStop | null {
  if (state.phase !== 'active') return null;
  return GTA_DELIVERY_STOPS[state.stopIndex] ?? null;
}

/**
 * Reine Mission-Logik: Timer läuft, Stopps zählen in Reihenfolge, bei 0 Sekunden
 * ist die Kurierfahrt fehlgeschlagen. `dt` ist die Frame-Zeit in Sekunden.
 */
export function stepGtaDelivery(
  state: GtaDeliveryState,
  position: { x: number; z: number },
  dt: number,
): { state: GtaDeliveryState; events: GtaDeliveryStepEvents } {
  const events: GtaDeliveryStepEvents = {
    stopReached: false,
    finished: false,
    failed: false,
    stopIndex: state.stopIndex,
  };
  const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.1)) : 0;
  if (state.phase !== 'active' || safeDt === 0) return { state, events };

  const remaining = Math.max(0, state.remaining - safeDt);
  const elapsed = state.elapsed + safeDt;
  const stop = GTA_DELIVERY_STOPS[state.stopIndex];
  if (stop) {
    const dx = position.x - stop.x;
    const dz = position.z - stop.z;
    if (dx * dx + dz * dz <= stop.radius * stop.radius) {
      events.stopReached = true;
      const nextIndex = state.stopIndex + 1;
      events.stopIndex = nextIndex;
      if (nextIndex >= GTA_DELIVERY_STOPS.length) {
        events.finished = true;
        return {
          state: { phase: 'finished', remaining, elapsed, stopIndex: nextIndex, totalTime: elapsed },
          events,
        };
      }
      return {
        state: { ...state, remaining, elapsed, stopIndex: nextIndex },
        events,
      };
    }
  }
  if (remaining <= 0) {
    events.failed = true;
    return {
      state: { ...state, phase: 'failed', remaining: 0, elapsed },
      events,
    };
  }
  return { state: { ...state, remaining, elapsed }, events };
}

export function formatGtaDeliveryTime(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) {
    return '--:--.--';
  }
  return formatGtaLapTime(ms / 1000);
}

export function loadStoredGtaDeliveryBestMs(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(GTA_DELIVERY_STORAGE_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function saveStoredGtaDeliveryBestMs(totalMs: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GTA_DELIVERY_STORAGE_KEY, String(Math.round(totalMs)));
  } catch {
    // ignore storage quota errors
  }
}

export type GtaCameraMode = 'chase' | 'far' | 'hood';

export const GTA_CAMERA_MODES: readonly { id: GtaCameraMode; label: string }[] = [
  { id: 'chase', label: 'Verfolger' },
  { id: 'far', label: 'Weit' },
  { id: 'hood', label: 'Motorhaube' },
];

export function normalizeGtaCameraMode(raw: unknown): GtaCameraMode {
  return raw === 'far' || raw === 'hood' ? raw : 'chase';
}

/** Kollisionen: Gebäude + parkende Autos + Barrieren (Spieler wird als Kreis behandelt). */
export const GTA_COLLIDERS: GtaCollider[] = [
  ...GTA_BUILDINGS.map((b) => ({
    id: b.id,
    minX: b.x - b.width / 2,
    maxX: b.x + b.width / 2,
    minZ: b.z - b.depth / 2,
    maxZ: b.z + b.depth / 2,
    height: b.height,
  })),
  ...GTA_PROPS.filter((p) => p.kind === 'car').map((car) => {
    const rotated = Math.abs((car.rotation ?? 0) % Math.PI) > 0.5;
    const halfW = rotated ? 2.3 : 1.05;
    const halfD = rotated ? 1.05 : 2.3;
    return {
      id: car.id,
      minX: car.x - halfW,
      maxX: car.x + halfW,
      minZ: car.z - halfD,
      maxZ: car.z + halfD,
      height: 1.5,
    };
  }),
  ...GTA_BARRIERS.map((b) => ({
    id: b.id,
    minX: b.minX,
    maxX: b.maxX,
    minZ: b.minZ,
    maxZ: b.maxZ,
    height: b.height,
  })),
  {
    id: 'speedway-infield',
    minX: GTA_SPEEDWAY.inner.minX,
    maxX: GTA_SPEEDWAY.inner.maxX,
    minZ: GTA_SPEEDWAY.inner.minZ,
    maxZ: GTA_SPEEDWAY.inner.maxZ,
    height: 1.2,
  },
];

export function createInitialGtaPlayerState(): GtaPlayerState {
  return {
    x: GTA_SPAWN.x,
    z: GTA_SPAWN.z,
    vx: 0,
    vz: 0,
    yaw: GTA_SPAWN.yaw,
    bobTime: 0,
    moving: false,
    sprinting: false,
  };
}

export function createInitialGtaProgress(): GtaProgress {
  return {
    visitedSpotIds: [],
    activeMissionId: null,
    radioStationIndex: 0,
  };
}

export function normalizeGtaProgress(raw: unknown): GtaProgress {
  const base = createInitialGtaProgress();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const input = raw as Record<string, unknown>;
  const knownSpotIds = new Set(GTA_SPOTS.map((s) => s.id));
  const visited = Array.isArray(input.visitedSpotIds)
    ? Array.from(new Set(input.visitedSpotIds.filter((id): id is string => typeof id === 'string' && knownSpotIds.has(id))))
    : [];
  const radioIndex =
    typeof input.radioStationIndex === 'number' && Number.isFinite(input.radioStationIndex)
      ? Math.max(0, Math.min(GTA_RADIO_STATIONS.length - 1, Math.floor(input.radioStationIndex)))
      : 0;
  return {
    visitedSpotIds: visited,
    activeMissionId:
      typeof input.activeMissionId === 'string' && input.activeMissionId ? input.activeMissionId : null,
    radioStationIndex: radioIndex,
  };
}

export function collidesAtGta(
  x: number,
  z: number,
  colliders: readonly GtaCollider[] = GTA_COLLIDERS,
  radius: number = GTA_PLAYER_RADIUS,
): boolean {
  for (const c of colliders) {
    if (x > c.minX - radius && x < c.maxX + radius && z > c.minZ - radius && z < c.maxZ + radius) {
      return true;
    }
  }
  return false;
}

export function stepGtaPlayer(
  state: GtaPlayerState,
  input: GtaInputState,
  dt: number,
  colliders: readonly GtaCollider[] = GTA_COLLIDERS,
): GtaPlayerState {
  const delta = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
  if (delta === 0) return state;

  const forwardAxis = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
  const strafeAxis = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const fx = -Math.sin(input.cameraYaw);
  const fz = -Math.cos(input.cameraYaw);
  const rx = Math.cos(input.cameraYaw);
  const rz = -Math.sin(input.cameraYaw);
  let wishX = fx * forwardAxis + rx * strafeAxis;
  let wishZ = fz * forwardAxis + rz * strafeAxis;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 0) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }
  const maxSpeed = input.sprint ? GTA_SPRINT_SPEED : GTA_WALK_SPEED;
  const targetVx = wishX * maxSpeed;
  const targetVz = wishZ * maxSpeed;
  const smoothing = 1 - Math.exp(-14 * delta);
  let vx = state.vx + (targetVx - state.vx) * smoothing;
  let vz = state.vz + (targetVz - state.vz) * smoothing;
  if (wishLen === 0 && Math.hypot(vx, vz) < 0.05) {
    vx = 0;
    vz = 0;
  }

  let x = state.x;
  let z = state.z;
  const nextX = x + vx * delta;
  if (!collidesAtGta(nextX, z, colliders)) {
    x = nextX;
  } else {
    vx = 0;
  }
  const nextZ = z + vz * delta;
  if (!collidesAtGta(x, nextZ, colliders)) {
    z = nextZ;
  } else {
    vz = 0;
  }

  const minX = GTA_BLOCK_BOUNDS.minX + GTA_PLAYER_RADIUS;
  const maxX = GTA_BLOCK_BOUNDS.maxX - GTA_PLAYER_RADIUS;
  const minZ = GTA_BLOCK_BOUNDS.minZ + GTA_PLAYER_RADIUS;
  const maxZ = GTA_BLOCK_BOUNDS.maxZ - GTA_PLAYER_RADIUS;
  if (x < minX) {
    x = minX;
    vx = Math.max(0, vx);
  } else if (x > maxX) {
    x = maxX;
    vx = Math.min(0, vx);
  }
  if (z < minZ) {
    z = minZ;
    vz = Math.max(0, vz);
  } else if (z > maxZ) {
    z = maxZ;
    vz = Math.min(0, vz);
  }

  const speed = Math.hypot(vx, vz);
  const moving = speed > 0.25;
  const yaw = moving ? Math.atan2(vx, vz) : state.yaw;
  return {
    x,
    z,
    vx,
    vz,
    yaw,
    bobTime: state.bobTime + speed * delta,
    moving,
    sprinting: input.sprint && moving,
  };
}

export function getNearestGtaSpot(
  x: number,
  z: number,
  spots: readonly GtaSpot[] = GTA_SPOTS,
): GtaSpot | null {
  let best: GtaSpot | null = null;
  let bestDist = Infinity;
  for (const spot of spots) {
    const dist = Math.hypot(spot.x - x, spot.z - z);
    if (dist <= spot.radius && dist < bestDist) {
      best = spot;
      bestDist = dist;
    }
  }
  return best;
}

export function interactWithGtaSpot(
  spot: GtaSpot,
  progress: GtaProgress,
): {
  progress: GtaProgress;
  title: string;
  body: string;
  radioStation: GtaRadioStation | null;
  firstVisit: boolean;
} {
  const firstVisit = !progress.visitedSpotIds.includes(spot.id);
  const visitedSpotIds = firstVisit
    ? [...progress.visitedSpotIds, spot.id]
    : [...progress.visitedSpotIds];
  let activeMissionId = progress.activeMissionId;
  let radioStationIndex = progress.radioStationIndex;
  let body = spot.dialogueBody;
  let radioStation: GtaRadioStation | null = null;

  if (spot.kind === 'mission') {
    activeMissionId = 'first-contact';
  } else if (spot.kind === 'radio') {
    radioStationIndex = (progress.radioStationIndex + 1) % GTA_RADIO_STATIONS.length;
    radioStation = GTA_RADIO_STATIONS[radioStationIndex];
    body = `${spot.dialogueBody} Jetzt läuft ${radioStation.name} (${radioStation.frequency} MHz) – ${radioStation.tagline}.`;
  }

  return {
    progress: {
      visitedSpotIds,
      activeMissionId,
      radioStationIndex,
    },
    title: spot.dialogueTitle,
    body,
    radioStation,
    firstVisit,
  };
}

export function computeGtaCameraPosition(
  target: { x: number; y: number; z: number },
  yaw: number,
  pitch: number,
  distance: number,
): { x: number; y: number; z: number } {
  const cosPitch = Math.cos(pitch);
  return {
    x: target.x + Math.sin(yaw) * cosPitch * distance,
    y: target.y + Math.sin(pitch) * distance,
    z: target.z + Math.cos(yaw) * cosPitch * distance,
  };
}

export function loadStoredGtaProgress(): GtaProgress {
  if (typeof window === 'undefined') return createInitialGtaProgress();
  try {
    const raw = window.localStorage.getItem(GTA_FM_PROGRESS_KEY);
    if (!raw) return createInitialGtaProgress();
    return normalizeGtaProgress(JSON.parse(raw));
  } catch {
    return createInitialGtaProgress();
  }
}

export function saveStoredGtaProgress(progress: GtaProgress): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GTA_FM_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // ignore storage quota errors
  }
}

/** Bodenhöhe: Straßen, Parkbuchten, Anbindungen, Drift-Gelände und Speedway liegen bei 0,02 m, Gehwege bei 0,18 m. */
export function getGtaGroundHeight(x: number, z: number): number {
  if (z >= GTA_SOUTH_ZONE.minZ && z <= GTA_SOUTH_ZONE.maxZ) return 0.02;
  if (isInGtaParkingBay(x, z)) return 0.02;
  for (const connector of GTA_CONNECTORS) {
    if (
      x >= connector.minX &&
      x <= connector.maxX &&
      z >= connector.minZ &&
      z <= connector.maxZ
    ) {
      return 0.02;
    }
  }
  const nearHorizontalRoad = GTA_ROAD_Z.some((rz) => Math.abs(z - rz) <= GTA_ROAD_HALF_WIDTH);
  const nearVerticalRoad =
    z <= GTA_CITY_ROAD_MAX_Z + GTA_ROAD_HALF_WIDTH &&
    GTA_ROAD_X.some((rx) => Math.abs(x - rx) <= GTA_ROAD_HALF_WIDTH);
  return nearHorizontalRoad || nearVerticalRoad ? 0.02 : 0.18;
}

/** Physik-Welt für Fahrzeuge: statische Kollider, Block-Grenzen und Bodenhöhen. */
export const GTA_PHYSICS_WORLD: PhysicsWorld = {
  colliders: GTA_COLLIDERS,
  bounds: GTA_BLOCK_BOUNDS,
  groundHeightAt: getGtaGroundHeight,
};

/** Parkbucht des Gratis-Autos BMR 336i direkt vor dem Autohändler (Straße z = 0, Südseite). */
export const GTA_TEST_VEHICLE_SPAWN = { x: -16, z: 5.5, yaw: -Math.PI / 2 } as const;
export const GTA_TEST_VEHICLE_COLOR = 0x2f7d5b;

export function createInitialGtaTestVehicleState(): VehicleState {
  const spawn = GTA_TEST_VEHICLE_SPAWN;
  return createVehicleState(
    spawn.x,
    spawn.z,
    spawn.yaw,
    getGtaGroundHeight(spawn.x, spawn.z),
  );
}

export function isNearGtaTestVehicle(
  x: number,
  z: number,
  vehicle: Pick<VehicleState, 'x' | 'z'>,
  radius = 2.9,
): boolean {
  return Math.hypot(vehicle.x - x, vehicle.z - z) <= radius;
}

/** Achsenparalleler Kollider des Testfahrzeugs für die On-Foot-Kollision. */
export function getGtaTestVehicleCollider(
  vehicle: Pick<VehicleState, 'x' | 'z' | 'yaw'>,
  config: VehicleConfig = GTA_BMR336I_CONFIG,
): GtaCollider {
  return buildVehicleAabb('test-vehicle', vehicle, config);
}
