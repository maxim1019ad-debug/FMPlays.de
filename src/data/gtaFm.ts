/**
 * GTA FM – Etappe 1 (v1.4): erster spielbarer Stadt-Startblock "Neon Bay".
 * Auf dieser Datenbasis bauen die nächsten v1.4-Schritte Fahrzeuge, Missionen und weitere
 * Stadtteile auf (Spots, Kollisionen und Bewegung sind reine, testbare Logik).
 */

import {
  buildVehicleAabb,
  createVehicleState,
  type PhysicsWorld,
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
  rain: boolean;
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
      rain: false,
      lightCones: false,
      environmentIntensity: 0.22,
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
      rain: false,
      lightCones: true,
      environmentIntensity: 0.36,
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
    bloomStrength: 0.58,
    rain: true,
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

export const GTA_FM_VERSION = 'v1.4';
export const GTA_FM_PROGRESS_KEY = 'fmplays_gta_fm_v14_progress';

export const GTA_PLAYER_RADIUS = 0.45;
export const GTA_WALK_SPEED = 4.3;
export const GTA_SPRINT_SPEED = 7.4;
/** Erweiterte Neon-Bay-Stadt: mehrere Distrikte mit eigenem Straßenraster. */
export const GTA_BLOCK_BOUNDS = {
  minX: -124,
  maxX: 124,
  minZ: -37,
  maxZ: 124,
};

/** Straßenraster: vertikale Straßen (x) und horizontale Straßen (z). */
export const GTA_ROAD_X: readonly number[] = [-80, 0, 80];
export const GTA_ROAD_Z: readonly number[] = [0, 80];
export const GTA_ROAD_HALF_WIDTH = 4.2;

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
];

export const GTA_PROPS: GtaProp[] = [
  { id: 'car-1', kind: 'car', x: -2.4, z: 14, rotation: 0, colorHex: 0xf43f5e },
  { id: 'car-2', kind: 'car', x: 2.4, z: -16, rotation: Math.PI, colorHex: 0x38bdf8 },
  { id: 'car-3', kind: 'car', x: -34, z: 2.4, rotation: Math.PI / 2, colorHex: 0xfacc15 },
  { id: 'car-4', kind: 'car', x: 2.5, z: 30, rotation: 0, colorHex: 0x8b5cf6 },
  { id: 'car-5', kind: 'car', x: -2.5, z: -30, rotation: Math.PI, colorHex: 0x22c55e },
  { id: 'car-6', kind: 'car', x: 2.4, z: 60, rotation: 0, colorHex: 0xdc2626 },
  { id: 'car-7', kind: 'car', x: -2.4, z: 100, rotation: Math.PI, colorHex: 0x0ea5e9 },
  { id: 'car-8', kind: 'car', x: -50, z: 2.4, rotation: Math.PI / 2, colorHex: 0xf59e0b },
  { id: 'car-9', kind: 'car', x: 50, z: -2.4, rotation: -Math.PI / 2, colorHex: 0x64748b },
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
    prompt: 'Mission annehmen',
    description: 'Erster Story-Kontakt für GTA FM.',
    dialogueTitle: 'Kontakt-HQ · Erste Mission',
    dialogueBody:
      'Ein anonymer Kontakt schickt eine Nachricht: „Liefere das Paket zur Hafen-Promenade.“ Die Story-Missionen werden ab Etappe 2 spielbar.',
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

/** Kollisionen: Gebäude + parkende Autos (Spieler wird als Kreis behandelt). */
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

/** Bodenhöhe: Straßen liegen bei 0,02 m, Gehwege/Bordsteine bei 0,18 m. */
export function getGtaGroundHeight(x: number, z: number): number {
  const nearRoad =
    GTA_ROAD_X.some((rx) => Math.abs(x - rx) <= GTA_ROAD_HALF_WIDTH) ||
    GTA_ROAD_Z.some((rz) => Math.abs(z - rz) <= GTA_ROAD_HALF_WIDTH);
  return nearRoad ? 0.02 : 0.18;
}

/** Physik-Welt für Fahrzeuge: statische Kollider, Block-Grenzen und Bodenhöhen. */
export const GTA_PHYSICS_WORLD: PhysicsWorld = {
  colliders: GTA_COLLIDERS,
  bounds: GTA_BLOCK_BOUNDS,
  groundHeightAt: getGtaGroundHeight,
};

/** Parkplatz des Gratis-Autos BMR 336i direkt vor dem Autohändler. */
export const GTA_TEST_VEHICLE_SPAWN = { x: -16, z: 2.4, yaw: -Math.PI / 2 } as const;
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
): GtaCollider {
  return buildVehicleAabb('test-vehicle', vehicle);
}
