/**
 * Daten für den Wasser-Spielteil (ab v9.11), ohne Three/DOM – vollständig testbar:
 * - Bootsverleih am Kiefernsee und am Hafenkai (Miete pro Spieltag oder Kauf),
 * - Angeln vom Boot mit eigenen Fischen (andere Arten als vom Steg),
 * - Schmuggel-Auftrag (Container im Hafen aufnehmen, in der Lagune abliefern),
 * - Schnellboot-Rennen gegen drei Gegner,
 * - Tauchstelle im Kiefernsee (Wrackteile + Kiste, nur mit Boot erreichbar),
 * - Wasserschutzpolizei (nur bei Fahndung im Hafenbereich),
 * - Kartenmarker für Freizeit und Umland.
 */
import type { BoatId } from './airwaterData';
import type { MapFilterId } from '../ui/mapFilters';
import { RURAL_LAKE } from '../rural/ruralPlan';

/* ------------------------------------------------------------------ Bootsverleih */

export type RentalStationId = 'lake' | 'harbor';

export interface BoatRentalPrice {
  /** Kaufpreis in Dollar (dauerhaft). */
  buy: number;
  /** Miete für einen Spieltag in Dollar. */
  rent: number;
}

/** Preise passend zum Balancing: Startgeld 300 $, Rennen 430–650 $, Fische 5–40 $. */
export const BOAT_RENTAL_PRICES: Readonly<Record<BoatId, BoatRentalPrice>> = {
  rowboat: { buy: 1200, rent: 40 },
  speedboat: { buy: 5200, rent: 130 },
  sportboat: { buy: 8200, rent: 220 },
  jetski: { buy: 3600, rent: 110 },
  sailboat: { buy: 6800, rent: 180 },
};

/** Im Verleih angebotene Boote (Reihenfolge im Panel). */
export const RENTAL_BOAT_IDS: readonly BoatId[] = ['rowboat', 'speedboat', 'sportboat', 'jetski'];

export interface RentalStationDef {
  id: RentalStationId;
  name: string;
  x: number;
  z: number;
  interactRadius: number;
  station: 'See' | 'Hafen';
}

export const RENTAL_STATIONS: readonly RentalStationDef[] = [
  { id: 'lake', name: 'Bootsverleih Kiefernsee', x: -1250, z: -336, interactRadius: 5.5, station: 'See' },
  { id: 'harbor', name: 'Bootsverleih Hafenkai', x: -240, z: 726, interactRadius: 6, station: 'Hafen' },
];

export function rentalStationById(id: string): RentalStationDef | null {
  return RENTAL_STATIONS.find((s) => s.id === id) ?? null;
}

/* ------------------------------------------------------------------ Angeln vom Boot */

export type BoatFishId = 'hering' | 'makrele' | 'dorsch' | 'lachs' | 'butt' | 'thunfisch' | 'wolfsbarsch';

export interface BoatFishDef {
  id: BoatFishId;
  name: string;
  minKg: number;
  maxKg: number;
  cmPerKg: number;
  pricePerKg: number;
  time: readonly ('morgen' | 'tag' | 'abend' | 'nacht')[] | 'any';
  weather: readonly ('sonne' | 'regen' | 'schnee')[] | 'any';
  weight: number;
  color: string;
}

/** Eigene Boot-Fische: andere Arten als die Steg-Fische (Rotfeder, Barsch, Forelle, Karpfen, Hecht, Wels, Aal). */
export const BOAT_FISH_SPECIES: Readonly<Record<BoatFishId, BoatFishDef>> = {
  hering: {
    id: 'hering',
    name: 'Hering',
    minKg: 0.15,
    maxKg: 0.6,
    cmPerKg: 32,
    pricePerKg: 14,
    time: 'any',
    weather: 'any',
    weight: 30,
    color: '#a9c4d6',
  },
  makrele: {
    id: 'makrele',
    name: 'Makrele',
    minKg: 0.3,
    maxKg: 1.2,
    cmPerKg: 28,
    pricePerKg: 16,
    time: ['morgen', 'tag', 'abend'],
    weather: 'any',
    weight: 24,
    color: '#4f9aa8',
  },
  dorsch: {
    id: 'dorsch',
    name: 'Dorsch',
    minKg: 0.8,
    maxKg: 4.5,
    cmPerKg: 30,
    pricePerKg: 20,
    time: 'any',
    weather: ['regen', 'schnee', 'sonne'],
    weight: 20,
    color: '#9a8f5c',
  },
  wolfsbarsch: {
    id: 'wolfsbarsch',
    name: 'Wolfsbarsch',
    minKg: 0.7,
    maxKg: 3.8,
    cmPerKg: 34,
    pricePerKg: 26,
    time: ['abend', 'nacht'],
    weather: ['sonne', 'regen'],
    weight: 10,
    color: '#73879a',
  },
  butt: {
    id: 'butt',
    name: 'Butt',
    minKg: 0.4,
    maxKg: 2.0,
    cmPerKg: 24,
    pricePerKg: 18,
    time: ['morgen', 'abend', 'nacht'],
    weather: 'any',
    weight: 12,
    color: '#8c7a5f',
  },
  lachs: {
    id: 'lachs',
    name: 'Lachs',
    minKg: 2.0,
    maxKg: 8.0,
    cmPerKg: 36,
    pricePerKg: 30,
    time: ['morgen', 'abend'],
    weather: ['regen', 'schnee'],
    weight: 6,
    color: '#f08a7a',
  },
  thunfisch: {
    id: 'thunfisch',
    name: 'Thunfisch',
    minKg: 6.0,
    maxKg: 22.0,
    cmPerKg: 38,
    pricePerKg: 34,
    time: ['tag', 'abend'],
    weather: ['sonne'],
    weight: 3,
    color: '#3f6f9a',
  },
};

export const BOAT_FISH_ORDER: readonly BoatFishId[] = [
  'hering',
  'makrele',
  'dorsch',
  'wolfsbarsch',
  'butt',
  'lachs',
  'thunfisch',
];

export const BOAT_FISHING_WAIT_MIN = 1.4;
export const BOAT_FISHING_WAIT_MAX = 4.2;
export const BOAT_FISHING_BITE_WINDOW = 1.1;
/** Höchstes Bootstempo, bei dem geangelt werden darf (m/s). */
export const BOAT_FISHING_MAX_SPEED = 2.5;

/* ------------------------------------------------------------------ Schmuggel-Auftrag */

export const SMUGGLE = {
  pickup: { x: -190, z: 770, radius: 13, label: 'Containerschiff im Hafen' },
  drop: { x: 340, z: 748, radius: 16, label: 'Übergabestelle Lagune' },
  timeLimitSec: 140,
  reward: 480,
} as const;

/* ------------------------------------------------------------------ Schnellboot-Rennen */

export interface BoatRaceCheckpoint {
  x: number;
  z: number;
  radius: number;
}

export interface BoatRaceOpponentDef {
  id: string;
  name: string;
  color: number;
  /** Durchschnittstempo in m/s entlang der Strecke. */
  speed: number;
}

export const SPEEDBOAT_RACE = {
  id: 'speedboat',
  name: 'Schnellboot-Jagd',
  /** Nur mit dem kleinen Schnellboot. */
  requiredBoat: 'sportboat' as BoatId,
  reward: 650,
  secondReward: 180,
  thirdReward: 80,
  timeLimitSec: 150,
  countdownSec: 3,
  checkpoints: [
    { x: 300, z: 760, radius: 16 },
    { x: 140, z: 778, radius: 16 },
    { x: -20, z: 792, radius: 16 },
    { x: -200, z: 792, radius: 16 },
    { x: -360, z: 774, radius: 16 },
    { x: -470, z: 748, radius: 16 },
    { x: -300, z: 742, radius: 16 },
    { x: -110, z: 744, radius: 16 },
    { x: 300, z: 760, radius: 18 },
  ] as readonly BoatRaceCheckpoint[],
  startX: 300,
  startZ: 760,
  startHeading: Math.PI / 2,
  opponents: [
    { id: 'opp-moewe', name: 'Möwenjäger', color: 0xe8572b, speed: 21.5 },
    { id: 'opp-blitz', name: 'Hafenblitz', color: 0x2f7fb8, speed: 20.5 },
    { id: 'opp-welle', name: 'Wellenreiter', color: 0x6fbf73, speed: 19.5 },
  ] as readonly BoatRaceOpponentDef[],
} as const;

/* ------------------------------------------------------------------ Tauchen */

export const DIVE_SITE = {
  id: 'tauchstelle-kiefernsee',
  name: 'Wrackstelle Kiefernsee',
  x: RURAL_LAKE.x,
  z: RURAL_LAKE.z,
  radius: 15,
  oxygenMax: 100,
  /** Sauerstoffverbrauch pro Sekunde unter Wasser. */
  oxygenDrainPerSec: 4.2,
  reward: 420,
  items: [
    { id: 'wrack-1', name: 'Wrackteil: Ruder', x: -1258, z: -246, collectSec: 4 },
    { id: 'wrack-2', name: 'Wrackteil: Planke', x: -1242, z: -244, collectSec: 4 },
    { id: 'wrack-3', name: 'Wrackteil: Laterne', x: -1252, z: -258, collectSec: 4 },
    { id: 'kiste', name: 'Schmugglerkiste am Wrack', x: -1246, z: -252, collectSec: 6 },
  ] as readonly DiveItemDef[],
} as const;

export interface DiveItemDef {
  id: string;
  name: string;
  x: number;
  z: number;
  /** Sekunden, die das Bergen unter Wasser dauert. */
  collectSec: number;
}

/* ------------------------------------------------------------------ Wasserschutzpolizei */

export const HARBOR_WATER = { x0: -520, x1: 20, z0: 720, z1: 830 } as const;

export const WATER_POLICE = {
  name: 'Wasserschutzpolizei',
  color: 0x2f6fd8,
  maxSpeed: 19,
  turnRate: 1.5,
  /** Abstand, ab dem das Polizeiboot wieder abdreht (m). */
  releaseRange: 65,
} as const;

export function isInHarborWater(x: number, z: number): boolean {
  return x >= HARBOR_WATER.x0 && x <= HARBOR_WATER.x1 && z >= HARBOR_WATER.z0 && z <= HARBOR_WATER.z1;
}

/* ------------------------------------------------------------------ Kartenmarker */

export interface WaterPlayMapMarker {
  id: string;
  label: string;
  x: number;
  z: number;
  color: string;
  category: MapFilterId;
  icon: string;
  sublabel: string;
}

/** Bootsverleih, Stege und Tauchstellen für Karte/Minimap (Freizeit bzw. Umland). */
export const WATERPLAY_MAP_MARKERS: readonly WaterPlayMapMarker[] = [
  {
    id: 'ws-bootsverleih-hafen',
    label: 'Bootsverleih Hafenkai',
    x: -240,
    z: 726,
    color: '#35d7ff',
    category: 'leisure',
    icon: '⛵',
    sublabel: 'Freizeit · Bootsverleih',
  },
  {
    id: 'ws-stege-hafen',
    label: 'Stege Hafenkai',
    x: -240,
    z: 760,
    color: '#7fe7ff',
    category: 'leisure',
    icon: '⚓',
    sublabel: 'Freizeit · Steg',
  },
  {
    id: 'ws-schnellboot-rennen',
    label: 'Schnellboot-Rennen Lagune',
    x: 300,
    z: 760,
    color: '#ffd23f',
    category: 'leisure',
    icon: '🏁',
    sublabel: 'Freizeit · Bootsrennen',
  },
  {
    id: 'ws-bootsverleih-see',
    label: 'Bootsverleih Kiefernsee',
    x: -1250,
    z: -336,
    color: '#35d7ff',
    category: 'umland',
    icon: '⛵',
    sublabel: 'Umland · Bootsverleih',
  },
  {
    id: 'ws-steg-see',
    label: 'Steg Kiefernsee',
    x: -1250,
    z: -292,
    color: '#7fe7ff',
    category: 'umland',
    icon: '⚓',
    sublabel: 'Umland · Steg',
  },
  {
    id: 'ws-tauchstelle-see',
    label: 'Tauchstelle Wrack Kiefernsee',
    x: DIVE_SITE.x,
    z: DIVE_SITE.z,
    color: '#b388ff',
    category: 'umland',
    icon: '🤿',
    sublabel: 'Umland · Tauchstelle',
  },
];
