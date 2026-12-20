/**
 * Daten für Luft- und Wasserfahrzeuge in Web GTA (ohne Three/DOM, testbar).
 * Alle Modelle werden sauber aus Code gebaut (keine KI-Bilder, keine fremden Assets);
 * Sounds und Wasser nutzen die bestehenden CC0-Aufnahmen und Weltdaten.
 */
import { WATERLINE_Z, WATER_LEVEL, WORLD_HALF } from '../world/cityPlan';
import { AIRPORT, airportGroundHeight } from '../airport/airportPlan';
import { RURAL_LAKE, isOnRuralPier } from '../rural/ruralPlan';

export type BoatId = 'rowboat' | 'speedboat' | 'sportboat' | 'sailboat' | 'jetski';
export type AircraftId = 'propPlane' | 'seaplane' | 'heli' | 'skylark' | 'moewe';
export type AirWaterKind = 'boat' | 'aircraft';

export interface BoatSpec {
  id: BoatId;
  name: string;
  classLabel: string;
  length: number;
  beam: number;
  height: number;
  /** Höchstgeschwindigkeit in m/s. */
  maxSpeed: number;
  reverseSpeed: number;
  accel: number;
  /** Wasserwiderstand (1/s). */
  drag: number;
  /** Wendigkeit (rad/s bei voller Fahrt). */
  turnRate: number;
  /** Neigung in Kurven (rad). */
  maxHeel: number;
  mass: number;
  maxHealth: number;
  /** Tiefgang: wie tief der Rumpf unter der Wasserlinie sitzt. */
  draft: number;
  /** Startwert der Motor-/Windtonhöhe (1 = neutral). */
  tone: number;
  bodyColor: number;
  /** true = Segelboot (Segel, Windkraft statt Motor). */
  sail: boolean;
  /** true = Ruderboot (Riemen statt Motor, sanfte Beschleunigung). */
  paddle: boolean;
}

export const BOAT_SPECS: Readonly<Record<BoatId, BoatSpec>> = {
  rowboat: {
    id: 'rowboat',
    name: 'Paddel Express',
    classLabel: 'Ruderboot',
    length: 3.6,
    beam: 1.35,
    height: 0.7,
    maxSpeed: 7.5,
    reverseSpeed: 2.4,
    accel: 2.8,
    drag: 0.09,
    turnRate: 1.55,
    maxHeel: 0.22,
    mass: 110,
    maxHealth: 55,
    draft: 0.16,
    tone: 0.6,
    bodyColor: 0x9a6a3c,
    sail: false,
    paddle: true,
  },
  sportboat: {
    id: 'sportboat',
    name: 'Klippenflitzer',
    classLabel: 'Schnellboot',
    length: 5.6,
    beam: 1.95,
    height: 1.25,
    maxSpeed: 31,
    reverseSpeed: 5.5,
    accel: 9.6,
    drag: 0.038,
    turnRate: 1.55,
    maxHeel: 0.33,
    mass: 900,
    maxHealth: 95,
    draft: 0.36,
    tone: 1.15,
    bodyColor: 0xf2c230,
    sail: false,
    paddle: false,
  },
  speedboat: {
    id: 'speedboat',
    name: 'Laguna Racer',
    classLabel: 'Motorboot',
    length: 6.4,
    beam: 2.2,
    height: 1.5,
    maxSpeed: 26,
    reverseSpeed: 5,
    accel: 7.2,
    drag: 0.045,
    turnRate: 1.25,
    maxHeel: 0.28,
    mass: 1400,
    maxHealth: 100,
    draft: 0.42,
    tone: 1,
    bodyColor: 0x1f7fa8,
    sail: false,
    paddle: false,
  },
  sailboat: {
    id: 'sailboat',
    name: 'Windrose',
    classLabel: 'Segelboot',
    length: 8.2,
    beam: 2.6,
    height: 9.5,
    maxSpeed: 11,
    reverseSpeed: 2,
    accel: 1.9,
    drag: 0.05,
    turnRate: 0.7,
    maxHeel: 0.32,
    mass: 3200,
    maxHealth: 120,
    draft: 0.65,
    tone: 0.7,
    bodyColor: 0xf2f4f6,
    sail: true,
    paddle: false,
  },
  jetski: {
    id: 'jetski',
    name: 'Splash 90',
    classLabel: 'Jetski',
    length: 2.9,
    beam: 1.15,
    height: 1.05,
    maxSpeed: 23,
    reverseSpeed: 3.5,
    accel: 10.5,
    drag: 0.07,
    turnRate: 2.55,
    maxHeel: 0.42,
    mass: 320,
    maxHealth: 70,
    draft: 0.2,
    tone: 1.35,
    bodyColor: 0xe8412f,
    sail: false,
    paddle: false,
  },
};

export interface AircraftSpec {
  id: AircraftId;
  name: string;
  classLabel: string;
  kind: 'plane' | 'heli';
  /** Kann auf Wasser landen (Wasserflugzeug/Heli). */
  waterCapable: boolean;
  length: number;
  span: number;
  height: number;
  maxSpeed: number;
  cruiseSpeed: number;
  /** Abhebegeschwindigkeit (m/s) – darunter kein Auftrieb. */
  liftOffSpeed: number;
  stallSpeed: number;
  accel: number;
  brake: number;
  /** Maximale Steig-/Sinkrate (m/s). */
  climbRate: number;
  /** Roll-/Kurvenrate im Flug (rad/s). */
  turnRate: number;
  /** Schwenkrate um die Hochachse (Heli, rad/s). */
  yawRate: number;
  maxAltitude: number;
  maxHealth: number;
  bodyColor: number;
}

export const AIRCRAFT_SPECS: Readonly<Record<AircraftId, AircraftSpec>> = {
  propPlane: {
    id: 'propPlane',
    name: 'Skyhopper 180',
    classLabel: 'Propellerflugzeug',
    kind: 'plane',
    waterCapable: false,
    length: 7.4,
    span: 9.6,
    height: 2.5,
    maxSpeed: 62,
    cruiseSpeed: 38,
    liftOffSpeed: 26,
    stallSpeed: 16,
    accel: 12,
    brake: 12,
    climbRate: 9,
    turnRate: 1.05,
    yawRate: 0,
    maxAltitude: 520,
    maxHealth: 100,
    bodyColor: 0xf1f3f5,
  },
  seaplane: {
    id: 'seaplane',
    name: 'Harbor Pelican',
    classLabel: 'Wasserflugzeug',
    kind: 'plane',
    waterCapable: true,
    length: 8.2,
    span: 11.2,
    height: 3.1,
    maxSpeed: 54,
    cruiseSpeed: 34,
    liftOffSpeed: 24,
    stallSpeed: 15,
    accel: 11,
    brake: 10,
    climbRate: 8,
    turnRate: 0.95,
    yawRate: 0,
    maxAltitude: 460,
    maxHealth: 110,
    bodyColor: 0xffd166,
  },
  skylark: {
    id: 'skylark',
    name: 'Skylark',
    classLabel: 'Propellerflugzeug',
    kind: 'plane',
    waterCapable: false,
    length: 7.0,
    span: 9.2,
    height: 2.4,
    maxSpeed: 58,
    cruiseSpeed: 36,
    liftOffSpeed: 24,
    stallSpeed: 14,
    accel: 12.5,
    brake: 12,
    climbRate: 8.5,
    turnRate: 1.1,
    yawRate: 0,
    maxAltitude: 480,
    maxHealth: 95,
    bodyColor: 0xe9eef3,
  },
  moewe: {
    id: 'moewe',
    name: 'Möwe',
    classLabel: 'Wasserflugzeug',
    kind: 'plane',
    waterCapable: true,
    length: 8.0,
    span: 11.0,
    height: 3.0,
    maxSpeed: 52,
    cruiseSpeed: 33,
    liftOffSpeed: 23,
    stallSpeed: 14,
    accel: 11,
    brake: 10,
    climbRate: 8,
    turnRate: 0.98,
    yawRate: 0,
    maxAltitude: 440,
    maxHealth: 110,
    bodyColor: 0xdde9ef,
  },
  heli: {
    id: 'heli',
    name: 'Bay Ranger',
    classLabel: 'Helikopter',
    kind: 'heli',
    waterCapable: true,
    length: 9.4,
    span: 10.4,
    height: 3.4,
    maxSpeed: 44,
    cruiseSpeed: 28,
    liftOffSpeed: 0,
    stallSpeed: 0,
    accel: 9,
    brake: 7,
    climbRate: 9,
    turnRate: 0.4,
    yawRate: 1.35,
    maxAltitude: 420,
    maxHealth: 120,
    bodyColor: 0xc0392b,
  },
};

export const BOAT_SPEC_LIST: readonly BoatSpec[] = Object.values(BOAT_SPECS);
export const AIRCRAFT_SPEC_LIST: readonly AircraftSpec[] = Object.values(AIRCRAFT_SPECS);

export function isBoatId(value: unknown): value is BoatId {
  return typeof value === 'string' && value in BOAT_SPECS;
}

export function isAircraftId(value: unknown): value is AircraftId {
  return typeof value === 'string' && value in AIRCRAFT_SPECS;
}

export interface SpawnDef {
  id: string;
  specId: BoatId | AircraftId;
  kind: AirWaterKind;
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Startplatz für Respawn (z. B. nach Absprung/Explosion). */
  homeX: number;
  homeZ: number;
  homeHeading: number;
  label: string;
  /** Nur nutzbar, wenn dieses Flugzeug im Hangar gekauft wurde (Save `airport.ownedPlanes`). */
  requiresOwnership?: string;
  /** true = Miet-/Kaufboot vom Bootsverleih (gesperrt, bis gemietet oder gekauft). */
  rental?: boolean;
}

/** Helipads (Markierung + Startplatz) und Piste des Flughafens. */
export const HELIPADS: ReadonlyArray<{ id: string; name: string; x: number; z: number; radius: number }> = [
  { id: 'helipad-airport', name: 'Helipad Flughafen', x: 88, z: -656, radius: 9 },
  { id: 'helipad-lagune', name: 'Helipad Rettungswache', x: 280, z: 650, radius: 8 },
];

/**
 * Kurze Piste am Flughafen im Norden (außerhalb des Rings, freie Fläche).
 * Verläuft entlang X (Ost-West), 240 m lang, 22 m breit, auf Höhe 0.05.
 */
export const RUNWAY = {
  id: 'airport-runway',
  name: 'Flughafen Nordpiste',
  x0: -120,
  x1: 120,
  z0: -690,
  z1: -668,
  y: 0.05,
  /** Startposition Westende, Blick nach Osten (+X). */
  spawnX: -104,
  spawnZ: -679,
  spawnHeading: Math.PI / 2,
};

/** Bootsanleger: Markierungen an den Stegen (Hafen) und Lagune. */
export const DOCKS: ReadonlyArray<{ id: string; name: string; x: number; z: number; radius: number; kind: 'pier' | 'buoy' }> = [
  { id: 'dock-hafen-mitte', name: 'Steg Hafenmitte', x: -240, z: 752, radius: 10, kind: 'pier' },
  { id: 'dock-hafen-ost', name: 'Steg Hafenost', x: -80, z: 752, radius: 10, kind: 'pier' },
  { id: 'dock-hafen-west', name: 'Steg Hafenwest', x: -400, z: 752, radius: 10, kind: 'pier' },
  { id: 'dock-lagune', name: 'Anleger Lagunenbucht', x: 250, z: 733, radius: 12, kind: 'buoy' },
  { id: 'dock-kiefernsee', name: 'Steg Kiefernsee', x: -1250, z: -292, radius: 10, kind: 'pier' },
];

/** Ist (x, z) die kurze Flughafen-Piste? */
export function isOnRunway(x: number, z: number): boolean {
  return x >= RUNWAY.x0 && x <= RUNWAY.x1 && z >= RUNWAY.z0 && z <= RUNWAY.z1;
}

/** Bodenhöhe inkl. Piste und Helipads (über der Welt-Bodenhöhe). */
export function airwaterGroundHeight(x: number, z: number, worldGround: (x: number, z: number) => number): number {
  let y = worldGround(x, z);
  if (isOnRunway(x, z)) y = Math.max(y, RUNWAY.y);
  if (x > AIRPORT.minX && x < AIRPORT.maxX && z > AIRPORT.minZ && z < AIRPORT.maxZ) {
    y = Math.max(y, airportGroundHeight(x, z));
  }
  for (const pad of HELIPADS) {
    const d = Math.hypot(x - pad.x, z - pad.z);
    if (d <= pad.radius) y = Math.max(y, 0.22);
  }
  return y;
}

/** Kiefernsee (Landregion): schiffbares Wasser im Seebecken, Steg ausgespart. */
export function isLakeBoatWater(x: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (isOnRuralPier(x, z)) return false;
  const lr = ((x - RURAL_LAKE.x) / RURAL_LAKE.rx) ** 2 + ((z - RURAL_LAKE.z) / RURAL_LAKE.rz) ** 2;
  return lr <= 0.84;
}

/** Wasserfläche für Boote: südlich der Wasserlinie (Hafenbecken, Bucht, Meer) und der Kiefernsee. */
export function isBoatWater(x: number, z: number): boolean {
  return (
    (x > -WORLD_HALF && x < WORLD_HALF && z > WATERLINE_Z + 0.5 && z < WORLD_HALF + 20) ||
    isLakeBoatWater(x, z)
  );
}

/** Wasserstand für Boote: Kiefernsee liegt etwas höher als das Meer. */
export function boatWaterLevelAt(x: number, z: number): number {
  return isLakeBoatWater(x, z) ? RURAL_LAKE.waterY : WATER_LEVEL;
}

/** Startfahrzeuge: Boote an Stegen (Hafen) und in der Lagune, Heli/Flugzeuge am Flughafen. */
export const AIRWATER_SPAWNS: readonly SpawnDef[] = [
  {
    id: 'boot-speedboat-hafen',
    specId: 'speedboat',
    kind: 'boat',
    x: -228,
    y: -0.2,
    z: 752,
    heading: 0,
    homeX: -228,
    homeZ: 752,
    homeHeading: 0,
    label: 'Motorboot am Steg Hafenmitte',
  },
  {
    id: 'boot-sailboat-hafen',
    specId: 'sailboat',
    kind: 'boat',
    x: -66,
    y: -0.2,
    z: 752,
    heading: 0,
    homeX: -66,
    homeZ: 752,
    homeHeading: 0,
    label: 'Segelboot am Steg Hafenost',
  },
  {
    id: 'boot-jetski-hafen',
    specId: 'jetski',
    kind: 'boat',
    x: -388,
    y: -0.2,
    z: 753,
    heading: 0,
    homeX: -388,
    homeZ: 753,
    homeHeading: 0,
    label: 'Jetski am Steg Hafenwest',
  },
  {
    id: 'boot-speedboat-lagune',
    specId: 'speedboat',
    kind: 'boat',
    x: 248,
    y: -0.2,
    z: 736,
    heading: 0,
    homeX: 248,
    homeZ: 736,
    homeHeading: 0,
    label: 'Rennboot Lagunenbucht',
  },
  {
    id: 'boot-jetski-lagune',
    specId: 'jetski',
    kind: 'boat',
    x: 282,
    y: -0.2,
    z: 732,
    heading: 0.4,
    homeX: 282,
    homeZ: 732,
    homeHeading: 0.4,
    label: 'Jetski Lagunenbucht',
  },
  // Bootsverleih Kiefernsee (gemietet oder gekauft, ab v9.11)
  {
    id: 'boot-rent-rowboat-see',
    specId: 'rowboat',
    kind: 'boat',
    x: -1256,
    y: -0.1,
    z: -286,
    heading: 0,
    homeX: -1256,
    homeZ: -286,
    homeHeading: 0,
    label: 'Ruderboot am Bootsverleih Kiefernsee',
    rental: true,
  },
  {
    id: 'boot-rent-speedboat-see',
    specId: 'speedboat',
    kind: 'boat',
    x: -1243,
    y: -0.1,
    z: -286,
    heading: 0,
    homeX: -1243,
    homeZ: -286,
    homeHeading: 0,
    label: 'Motorboot am Bootsverleih Kiefernsee',
    rental: true,
  },
  {
    id: 'boot-rent-jetski-see',
    specId: 'jetski',
    kind: 'boat',
    x: -1250,
    y: -0.1,
    z: -283.5,
    heading: 0.25,
    homeX: -1250,
    homeZ: -283.5,
    homeHeading: 0.25,
    label: 'Jetski am Bootsverleih Kiefernsee',
    rental: true,
  },
  // Bootsverleih Hafenkai (gemietet oder gekauft, ab v9.11)
  {
    id: 'boot-rent-rowboat-hafen',
    specId: 'rowboat',
    kind: 'boat',
    x: -226,
    y: -0.2,
    z: 764,
    heading: 0,
    homeX: -226,
    homeZ: 764,
    homeHeading: 0,
    label: 'Ruderboot am Bootsverleih Hafenkai',
    rental: true,
  },
  {
    id: 'boot-rent-sportboat-hafen',
    specId: 'sportboat',
    kind: 'boat',
    x: -232,
    y: -0.2,
    z: 772,
    heading: 0,
    homeX: -232,
    homeZ: 772,
    homeHeading: 0,
    label: 'Schnellboot am Bootsverleih Hafenkai',
    rental: true,
  },
  {
    id: 'boot-rent-jetski-hafen',
    specId: 'jetski',
    kind: 'boat',
    x: -226,
    y: -0.2,
    z: 746,
    heading: 0.3,
    homeX: -226,
    homeZ: 746,
    homeHeading: 0.3,
    label: 'Jetski am Bootsverleih Hafenkai',
    rental: true,
  },
  {
    id: 'air-heli-airport',
    specId: 'heli',
    kind: 'aircraft',
    x: 88,
    y: 0.3,
    z: -656,
    heading: Math.PI,
    homeX: 88,
    homeZ: -656,
    homeHeading: Math.PI,
    label: 'Helikopter am Flughafen-Helipad',
  },
  {
    id: 'air-heli-lagune',
    specId: 'heli',
    kind: 'aircraft',
    x: 280,
    y: 0.3,
    z: 650,
    heading: Math.PI,
    homeX: 280,
    homeZ: 650,
    homeHeading: Math.PI,
    label: 'Helikopter am Helipad Lagune',
  },
  {
    id: 'air-prop-plane',
    specId: 'propPlane',
    kind: 'aircraft',
    x: -104,
    y: RUNWAY.y,
    z: -679,
    heading: Math.PI / 2,
    homeX: -104,
    homeZ: -679,
    homeHeading: Math.PI / 2,
    label: 'Propellerflugzeug auf der Nordpiste',
  },
  {
    id: 'air-skylark',
    specId: 'skylark',
    kind: 'aircraft',
    x: AIRPORT.runway.spawnX,
    y: AIRPORT.runway.y,
    z: AIRPORT.runway.spawnZ,
    heading: AIRPORT.runway.spawnHeading,
    homeX: AIRPORT.runway.spawnX,
    homeZ: AIRPORT.runway.spawnZ,
    homeHeading: AIRPORT.runway.spawnHeading,
    label: 'Skylark auf Bahn 09/27 (Flughafen Neon Bay Regional)',
    requiresOwnership: 'skylark',
  },
  {
    id: 'air-moewe',
    specId: 'moewe',
    kind: 'aircraft',
    x: AIRPORT.lakeSpawn.x,
    y: AIRPORT.lake.waterY,
    z: AIRPORT.lakeSpawn.z,
    heading: AIRPORT.lakeSpawn.heading,
    homeX: AIRPORT.lakeSpawn.x,
    homeZ: AIRPORT.lakeSpawn.z,
    homeHeading: AIRPORT.lakeSpawn.heading,
    label: 'Möwe auf dem Kiefernsee (Flughafen Neon Bay Regional)',
    requiresOwnership: 'moewe',
  },
  {
    id: 'air-seaplane',
    specId: 'seaplane',
    kind: 'aircraft',
    x: -300,
    y: -0.2,
    z: 758,
    heading: 0,
    homeX: -300,
    homeZ: 758,
    homeHeading: 0,
    label: 'Wasserflugzeug im Hafenbecken',
  },
];

export interface RaceCheckpoint {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface RaceDef {
  id: 'boat' | 'air';
  name: string;
  kind: AirWaterKind;
  /** Belohnung in Dollar. */
  reward: number;
  /** Zeitlimit in Sekunden (0 = kein Limit). */
  timeLimitSec: number;
  /** Benötigte Fahrzeugart (Boote für Bootsrennen, Flugzeuge/Heli für Luftrennen). */
  craftFilter: (specId: string) => boolean;
  checkpoints: readonly RaceCheckpoint[];
}

/** Bootsrennen auf der Lagune (Rundkurs zwischen Lagune und Hafen). */
export const BOAT_RACE: RaceDef = {
  id: 'boat',
  name: 'Lagunen-Regatta',
  kind: 'boat',
  reward: 600,
  timeLimitSec: 150,
  craftFilter: (specId) => isBoatId(specId),
  checkpoints: [
    { x: 250, y: -0.35, z: 736, radius: 14 },
    { x: 420, y: -0.35, z: 760, radius: 16 },
    { x: 470, y: -0.35, z: 690 + 90, radius: 16 },
    { x: 250, y: -0.35, z: 790, radius: 16 },
    { x: 40, y: -0.35, z: 760, radius: 16 },
    { x: -180, y: -0.35, z: 760, radius: 16 },
    { x: -260, y: -0.35, z: 736, radius: 14 },
  ],
};

/** Luftrennen: kurze Ringe über der Stadt (Start am Flughafen). */
export const AIR_RACE: RaceDef = {
  id: 'air',
  name: 'Neon-Bay-Rundflug',
  kind: 'aircraft',
  reward: 900,
  timeLimitSec: 180,
  craftFilter: (specId) => isAircraftId(specId),
  checkpoints: [
    { x: 0, y: 42, z: -610, radius: 20 },
    { x: 40, y: 70, z: -260, radius: 20 },
    { x: -260, y: 85, z: -60, radius: 20 },
    { x: 0, y: 75, z: 120, radius: 20 },
    { x: 260, y: 65, z: 360, radius: 20 },
    { x: 120, y: 55, z: 600, radius: 20 },
    { x: -120, y: 48, z: 0, radius: 20 },
  ],
};

export const RACES: Readonly<Record<'boat' | 'air', RaceDef>> = {
  boat: BOAT_RACE,
  air: AIR_RACE,
};

/** NPC-Boote: einfache Rundkurse auf dem Wasser (Position rein aus der Zeit). */
export interface NpcBoatDef {
  id: string;
  color: number;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  speed: number; // rad/s
  phase: number;
  length: number;
}

export const NPC_BOATS: readonly NpcBoatDef[] = [
  { id: 'npc-boat-1', color: 0xd94f3d, centerX: 180, centerZ: 762, radiusX: 130, radiusZ: 16, speed: 0.11, phase: 0, length: 5 },
  { id: 'npc-boat-2', color: 0x2f7fb8, centerX: -140, centerZ: 764, radiusX: 120, radiusZ: 14, speed: 0.09, phase: 2.1, length: 5.5 },
  { id: 'npc-boat-3', color: 0xf0c34e, centerX: 360, centerZ: 742, radiusX: 80, radiusZ: 18, speed: 0.13, phase: 4.2, length: 4.2 },
  { id: 'npc-boat-4', color: 0x6fbf73, centerX: -360, centerZ: 746, radiusX: 60, radiusZ: 24, speed: 0.1, phase: 1.2, length: 4.6 },
];

/** NPC-Flugzeug: kreist hoch über der Stadt, erscheint periodisch. */
export const NPC_PLANE = {
  centerX: 0,
  centerZ: 40,
  radius: 320,
  altitude: 150,
  speed: 38,
  periodSec: 70,
  visibleSec: 34,
  color: 0xe8edf2,
};
