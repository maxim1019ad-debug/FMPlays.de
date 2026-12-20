import type { GraphicsPresetName } from '../gfx/GraphicsPresets';

/**
 * Reine Daten & Schnittstellen für Verkehr und Fußgänger (ohne Three/DOM).
 * Fiktive Fahrzeugarten und -farben, keine echten Marken.
 */

export type TrafficCarKind =
  | 'sedan'
  | 'taxi'
  | 'suv'
  | 'sport'
  | 'van'
  | 'truck'
  | 'pickup'
  | 'boxtruck'
  | 'bus'
  | 'coach'
  | 'garbage'
  | 'tipper'
  | 'tractor'
  | 'coupe'
  | 'minibus'
  | 'delivery'
  | 'citycar'
  | 'estate'
  | 'offroadPickup'
  | 'camperVan'
  | 'midibus'
  | 'trackSport'
  | 'superSport'
  | 'muscleGT'
  | 'motorcycle'
  | 'quad'
  | 'transporter'
  | 'pickupCargo'
  | 'sweeper'
  | 'taxiSign'
  | 'lightBike'
  | 'tourer';

export interface TrafficCarSpec {
  id: TrafficCarKind;
  label: string;
  /** Länge in Metern (entlang +Z bei heading 0). */
  length: number;
  width: number;
  height: number;
  wheelBase: number;
  mass: number;
  maxHealth: number;
  /** Lackfarben (fiktive Palette). */
  colors: readonly number[];
}

export const TRAFFIC_CAR_SPECS: Readonly<Record<TrafficCarKind, TrafficCarSpec>> = {
  sedan: {
    id: 'sedan',
    label: 'Limousine',
    length: 4.6,
    width: 1.84,
    height: 1.44,
    wheelBase: 2.72,
    mass: 1400,
    maxHealth: 100,
    colors: [0x8a9099, 0x2f5d8a, 0x7a2a2a, 0xd8d5cc, 0x23262b, 0xb9bcc2, 0x365d45],
  },
  taxi: {
    id: 'taxi',
    label: 'Taxi',
    length: 4.78,
    width: 1.86,
    height: 1.52,
    wheelBase: 2.84,
    mass: 1500,
    maxHealth: 110,
    colors: [0xe8b21a, 0xd9a514],
  },
  suv: {
    id: 'suv',
    label: 'SUV',
    length: 4.72,
    width: 1.98,
    height: 1.84,
    wheelBase: 2.76,
    mass: 2050,
    maxHealth: 140,
    colors: [0x2e4a35, 0x1d2024, 0x8f8270, 0x2a3f5c],
  },
  sport: {
    id: 'sport',
    label: 'Sportwagen',
    length: 4.3,
    width: 1.9,
    height: 1.2,
    wheelBase: 2.52,
    mass: 1250,
    maxHealth: 90,
    colors: [0xb5202c, 0xd8c21c, 0x1f8fa8, 0xd96a16, 0x1b1d21],
  },
  van: {
    id: 'van',
    label: 'Van',
    length: 5.2,
    width: 2.02,
    height: 2.16,
    wheelBase: 3.1,
    mass: 2200,
    maxHealth: 130,
    colors: [0xd9d9d4, 0x9aa0a8, 0x2c5b84, 0x6b7a5a],
  },
  truck: {
    id: 'truck',
    label: 'LKW',
    length: 7.2,
    width: 2.44,
    height: 3.0,
    wheelBase: 4.2,
    mass: 5200,
    maxHealth: 220,
    colors: [0xd6d6d2, 0x8b9199, 0x2a4c78, 0x8a3a2a],
  },
  pickup: {
    id: 'pickup',
    label: 'Pickup',
    length: 5.4,
    width: 2.05,
    height: 1.86,
    wheelBase: 3.3,
    mass: 2000,
    maxHealth: 150,
    colors: [0xb35a1f, 0x2f5d8a, 0x6b7a5a, 0x8a3a2a, 0xd8d5cc],
  },
  boxtruck: {
    id: 'boxtruck',
    label: 'Kasten-LKW',
    length: 6.4,
    width: 2.44,
    height: 3.0,
    wheelBase: 3.9,
    mass: 6500,
    maxHealth: 260,
    colors: [0x2a6fb0, 0xd6d6d2, 0x8b9199, 0x7a2a2a],
  },
  bus: {
    id: 'bus',
    label: 'Stadtbus',
    length: 12.3,
    width: 2.56,
    height: 3.2,
    wheelBase: 6.0,
    mass: 11000,
    maxHealth: 300,
    colors: [0x41a7ff, 0x2f8f6a, 0xd9d9d4],
  },
  coach: {
    id: 'coach',
    label: 'Reisebus',
    length: 12.4,
    width: 2.6,
    height: 4.4,
    wheelBase: 5.8,
    mass: 13000,
    maxHealth: 340,
    colors: [0xd7263d, 0x1b4fa8, 0xf2c200, 0x2e8b3a],
  },
  garbage: {
    id: 'garbage',
    label: 'Müllwagen',
    length: 8.6,
    width: 2.7,
    height: 3.4,
    wheelBase: 4.6,
    mass: 12000,
    maxHealth: 340,
    colors: [0x2e8b3a, 0x2a6f8a, 0x6e7480],
  },
  tipper: {
    id: 'tipper',
    label: 'Kipplaster',
    length: 7.8,
    width: 2.7,
    height: 3.2,
    wheelBase: 4.2,
    mass: 10000,
    maxHealth: 300,
    colors: [0xff7f11, 0xf2c200, 0xd6d6d2, 0x8a3a2a],
  },
  tractor: {
    id: 'tractor',
    label: 'Traktor',
    length: 4.0,
    width: 2.1,
    height: 3.0,
    wheelBase: 2.3,
    mass: 4500,
    maxHealth: 220,
    colors: [0x2e8b3a, 0xf2c200, 0xd7263d, 0x2a6fb0],
  },
  coupe: {
    id: 'coupe',
    label: 'Sport-Coupé',
    length: 4.35,
    width: 1.9,
    height: 1.22,
    wheelBase: 2.56,
    mass: 1280,
    maxHealth: 95,
    colors: [0xff8a1a, 0x1b4fa8, 0xf2c200, 0xd7263d, 0xf2f2f0, 0x1b1d21],
  },
  minibus: {
    id: 'minibus',
    label: 'Kleinbus',
    length: 5.6,
    width: 2.05,
    height: 2.35,
    wheelBase: 3.3,
    mass: 2600,
    maxHealth: 170,
    colors: [0xf2f2ef, 0x2a6fb0, 0x2f8f6a, 0xc4cad3, 0xf2c200],
  },
  delivery: {
    id: 'delivery',
    label: 'Lieferwagen',
    length: 5.4,
    width: 2.05,
    height: 2.3,
    wheelBase: 3.35,
    mass: 2400,
    maxHealth: 160,
    colors: [0xf2f2ef, 0x2a6fb0, 0xf2c200, 0xb5202c, 0x8a9099, 0x365d45],
  },
  // Neue Fahrzeugarten (v5.2): Kleinwagen, Kombi, Pickup, Van, Bus, zwei Sportwagen, Muscle, Motorrad, Quad.
  citycar: {
    id: 'citycar',
    label: 'Kleinwagen',
    length: 3.72,
    width: 1.62,
    height: 1.48,
    wheelBase: 2.34,
    mass: 980,
    maxHealth: 80,
    colors: [0x2f8fbf, 0xf2c200, 0xd7263d, 0xf2f2f0, 0x7b6cc4, 0x2e8b3a],
  },
  estate: {
    id: 'estate',
    label: 'Kombi',
    length: 4.82,
    width: 1.9,
    height: 1.56,
    wheelBase: 2.86,
    mass: 1560,
    maxHealth: 115,
    colors: [0x3d6b55, 0x2f5d8a, 0x8a3a2a, 0xd8d5cc, 0x6e7480, 0x1b4fa8],
  },
  offroadPickup: {
    id: 'offroadPickup',
    label: 'Pickup',
    length: 5.25,
    width: 2.06,
    height: 1.88,
    wheelBase: 3.28,
    mass: 2080,
    maxHealth: 150,
    colors: [0x4f6d8a, 0x8a3a2a, 0x365d45, 0xd8d5cc, 0x6b7a5a, 0x1b1d21],
  },
  camperVan: {
    id: 'camperVan',
    label: 'Van',
    length: 5.45,
    width: 2.06,
    height: 2.35,
    wheelBase: 3.35,
    mass: 2350,
    maxHealth: 145,
    colors: [0xe8e4d8, 0xd8d5cc, 0x2f8f6a, 0x2a6fb0, 0xb5202c],
  },
  midibus: {
    id: 'midibus',
    label: 'Bus',
    length: 8.4,
    width: 2.4,
    height: 2.95,
    wheelBase: 4.6,
    mass: 7200,
    maxHealth: 230,
    colors: [0x2f8f6a, 0x41a7ff, 0xf2c200, 0xd9d9d4],
  },
  trackSport: {
    id: 'trackSport',
    label: 'Sportwagen',
    length: 4.35,
    width: 1.88,
    height: 1.17,
    wheelBase: 2.5,
    mass: 1190,
    maxHealth: 86,
    colors: [0xff5a1f, 0xd7263d, 0xf2c200, 0x18b7b0, 0x1b1d21],
  },
  superSport: {
    id: 'superSport',
    label: 'Supersportwagen',
    length: 4.5,
    width: 1.96,
    height: 1.1,
    wheelBase: 2.62,
    mass: 1180,
    maxHealth: 82,
    colors: [0x6a2cd6, 0x39ff14, 0xff2fd6, 0x18e0ff, 0xf2f2f0],
  },
  muscleGT: {
    id: 'muscleGT',
    label: 'Muscle Car',
    length: 4.75,
    width: 2.02,
    height: 1.26,
    wheelBase: 2.78,
    mass: 1660,
    maxHealth: 110,
    colors: [0x1b1d21, 0xe0661a, 0xb5202c, 0xf2c200, 0x2f5d8a],
  },
  motorcycle: {
    id: 'motorcycle',
    label: 'Motorrad',
    length: 2.1,
    width: 0.66,
    height: 1.25,
    wheelBase: 1.38,
    mass: 185,
    maxHealth: 52,
    colors: [0x2b3a5c, 0xd7263d, 0x1b1d21, 0xf2c200, 0x2e8b3a],
  },
  quad: {
    id: 'quad',
    label: 'Quad',
    length: 2.35,
    width: 1.64,
    height: 1.3,
    wheelBase: 1.5,
    mass: 360,
    maxHealth: 70,
    colors: [0xffc21a, 0xd7263d, 0x2e8b3a, 0x18b7b0, 0xff5a1f],
  },
  // Neue Stadtfahrzeuge (v8.7)
  transporter: {
    id: 'transporter',
    label: 'Kleintransporter',
    length: 5.1,
    width: 2.0,
    height: 2.25,
    wheelBase: 3.2,
    mass: 2200,
    maxHealth: 140,
    colors: [0xe9e7e0, 0xd9d9d4, 0x2a6fb0, 0xb5202c, 0xf2c200],
  },
  pickupCargo: {
    id: 'pickupCargo',
    label: 'Pick-up',
    length: 5.35,
    width: 2.06,
    height: 1.86,
    wheelBase: 3.3,
    mass: 2050,
    maxHealth: 150,
    colors: [0x9a4b24, 0x2f5d8a, 0x365d45, 0xd8d5cc, 0x6b7a5a],
  },
  sweeper: {
    id: 'sweeper',
    label: 'Kehrmaschine',
    length: 6.2,
    width: 2.3,
    height: 2.65,
    wheelBase: 3.3,
    mass: 5600,
    maxHealth: 230,
    colors: [0xf2c200, 0xf2a900, 0xd9d9d4],
  },
  taxiSign: {
    id: 'taxiSign',
    label: 'Taxi',
    length: 4.75,
    width: 1.86,
    height: 1.6,
    wheelBase: 2.82,
    mass: 1480,
    maxHealth: 110,
    colors: [0xf2b705, 0xe8b21a],
  },
  lightBike: {
    id: 'lightBike',
    label: 'Leichtkraftrad',
    length: 2.0,
    width: 0.62,
    height: 1.16,
    wheelBase: 1.32,
    mass: 150,
    maxHealth: 45,
    colors: [0x2f7fb8, 0xd7263d, 0xf2c200, 0x1b1d21, 0x2e8b3a],
  },
  tourer: {
    id: 'tourer',
    label: 'Sporttourer',
    length: 2.16,
    width: 0.66,
    height: 1.2,
    wheelBase: 1.44,
    mass: 210,
    maxHealth: 56,
    colors: [0xd7263d, 0x1b4fa8, 0x1b1d21, 0xf2c200, 0x18b7b0],
  },
};

export const TRAFFIC_CAR_KINDS: readonly TrafficCarKind[] = [
  'sedan',
  'taxi',
  'suv',
  'sport',
  'van',
  'truck',
  'pickup',
  'boxtruck',
  'bus',
  'coach',
  'garbage',
  'tipper',
  'tractor',
  'coupe',
  'minibus',
  'delivery',
  'citycar',
  'estate',
  'offroadPickup',
  'camperVan',
  'midibus',
  'trackSport',
  'superSport',
  'muscleGT',
  'motorcycle',
  'quad',
  'transporter',
  'pickupCargo',
  'sweeper',
  'taxiSign',
  'lightBike',
  'tourer',
];

/** Relative Häufigkeit der Fahrzeugarten beim Spawn (Summe = 1). */
export const TRAFFIC_CAR_WEIGHTS: readonly number[] = [
  0.12876, 0.06612, 0.087, 0.04524, 0.06612, 0.0348, 0.03828, 0.03132, 0.02784, 0.012528, 0.01044, 0.012528, 0.009744,
  0.04176, 0.02784, 0.05568, 0.0261, 0.0174, 0.0174, 0.0174, 0.01305, 0.02175, 0.01305, 0.0174, 0.0174, 0.01305,
  0.03, 0.024, 0.012, 0.018, 0.028, 0.018,
];

export interface TrafficPresetConfig {
  maxCars: number;
  maxPeds: number;
  /** Autos erscheinen in diesem Abstand um den Fokus (außerhalb der Chunk-Sichtweite). */
  carSpawnMin: number;
  carSpawnMax: number;
  carDespawn: number;
  pedSpawnMin: number;
  pedSpawnMax: number;
  pedDespawn: number;
  /** Ab dieser Entfernung zur Kamera werden Autos als einfache Instanz gezeichnet. */
  carFarLod: number;
  /** Ab dieser Entfernung zum Fokus werden Fußgänger ausgeblendet. */
  pedDrawDistance: number;
  shadows: boolean;
}

export const TRAFFIC_PRESETS: Readonly<Record<GraphicsPresetName, TrafficPresetConfig>> = {
  low: {
    maxCars: 18,
    maxPeds: 38,
    carSpawnMin: 114,
    carSpawnMax: 142,
    carDespawn: 158,
    pedSpawnMin: 22,
    pedSpawnMax: 88,
    pedDespawn: 104,
    carFarLod: 42,
    pedDrawDistance: 62,
    shadows: false,
  },
  medium: {
    maxCars: 34,
    maxPeds: 72,
    carSpawnMin: 172,
    carSpawnMax: 204,
    carDespawn: 224,
    pedSpawnMin: 26,
    pedSpawnMax: 128,
    pedDespawn: 148,
    carFarLod: 60,
    pedDrawDistance: 84,
    shadows: true,
  },
  high: {
    maxCars: 52,
    maxPeds: 110,
    carSpawnMin: 262,
    carSpawnMax: 300,
    carDespawn: 330,
    pedSpawnMin: 30,
    pedSpawnMax: 180,
    pedDespawn: 205,
    carFarLod: 82,
    pedDrawDistance: 110,
    shadows: true,
  },
  ultra: {
    maxCars: 64,
    maxPeds: 136,
    carSpawnMin: 342,
    carSpawnMax: 384,
    carDespawn: 420,
    pedSpawnMin: 34,
    pedSpawnMax: 210,
    pedDespawn: 240,
    carFarLod: 96,
    pedDrawDistance: 128,
    shadows: true,
  },
};

/** Fahrerseitige Kollisionsinfo des Spielerautos (vom Fahrzeug-Modul geliefert). */
export interface PlayerVehicleInfo {
  id: string;
  x: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
  speed: number;
  halfWidth: number;
  halfLength: number;
  destroyed: boolean;
}

/**
 * Schmale Brücke zum Spielerfahrzeug (main.ts verdrahtet VehicleManager/ThirdPersonCamera).
 * NPCs können so mit dem Spielerauto kollidieren und Schaden an es weitergeben.
 */
export interface TrafficPlayerBridge {
  getPlayerVehicle(): PlayerVehicleInfo | null;
  damagePlayerVehicle(amount: number, x: number, z: number): void;
  /** Position des Spielers (im Auto oder zu Fuß), für Fußgänger-Ausweichen und Sicht-Fokus. */
  getPlayerPosition(): { x: number; z: number; crouching?: boolean } | null;
}

/** Ereignis-Empfänger der Simulation (VFX/HUD hängen hier, die Simulation bleibt Three-frei). */
export interface TrafficEventSink {
  carCollision(x: number, z: number, strength: number): void;
  carDamage(carId: string, health: number, maxHealth: number, amount: number, x: number, z: number): void;
  carExplode(carId: string, x: number, z: number): void;
  carHonk(x: number, z: number): void;
  pedHit(pedId: string, x: number, z: number, dirX: number, dirZ: number, severe: boolean, amount: number): void;
  /** NPC-Bus hält an einer Haltestelle und lässt Fahrgäste aus-/einsteigen. */
  busStop?(carId: string, stopId: string, x: number, z: number, alighted: number, boarded: number): void;
}

export const NOOP_TRAFFIC_SINK: TrafficEventSink = {
  carCollision: () => {},
  carDamage: () => {},
  carExplode: () => {},
  carHonk: () => {},
  pedHit: () => {},
};

/** Sichtbare Looks für Fußgänger (Haut, Oberteil, Hose, Haare, Körpergröße). */
export interface PedLook {
  skin: number;
  top: number;
  bottom: number;
  hair: number;
  height: number;
}

export const PED_LOOKS: readonly PedLook[] = [
  { skin: 0xd9a07a, top: 0x3b6ea5, bottom: 0x2a2f3a, hair: 0x2b1d14, height: 1.0 },
  { skin: 0xb97a55, top: 0xa63a3a, bottom: 0x3a3f4a, hair: 0x14100c, height: 0.96 },
  { skin: 0xf0c3a0, top: 0x4f8a5b, bottom: 0x4a4034, hair: 0x8a6a3a, height: 1.04 },
  { skin: 0x8a5a3c, top: 0xd9c7a0, bottom: 0x2f3542, hair: 0x0e0c0a, height: 0.98 },
  { skin: 0xc98f68, top: 0x6a4fa3, bottom: 0x343a44, hair: 0x3b2a1a, height: 0.93 },
  { skin: 0xe0b48f, top: 0x2f2f34, bottom: 0x4a5a6a, hair: 0xb8a070, height: 1.02 },
  { skin: 0xa96f4a, top: 0xd98a2b, bottom: 0x2b3038, hair: 0x1a1410, height: 0.97 },
  { skin: 0xf2cdb0, top: 0x3a8a8a, bottom: 0x52463a, hair: 0x5a3a24, height: 1.05 },
  { skin: 0x7a4e34, top: 0xb0b4ba, bottom: 0x2e323c, hair: 0x101010, height: 1.0 },
  { skin: 0xd0a080, top: 0x8a2f5a, bottom: 0x30343e, hair: 0x6a4a2a, height: 0.95 },
];
