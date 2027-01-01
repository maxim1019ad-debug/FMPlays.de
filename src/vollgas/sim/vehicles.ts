import { VOLLGAS_ASSET_BASE } from '../shared/constants.ts';
import type { TireConfig } from './tires.ts';

export type VehicleId =
  | 'rally'
  | 'floh'
  | 'motorcycle'
  | 'coupe90'
  | 'bison'
  | 'pfeil'
  | 'keks'
  | 'summ'
  | 'lore'
  | 'brocken'
  | 'vulkan'
  | 'sturm'
  | 'blitz'
  | 'sedan'
  | 'limo'
  | 'suv'
  | 'van';
export type VehicleKind = 'car' | 'motorcycle';
export type VehicleClass = 'Kleinwagen' | 'Limousine' | 'Sportwagen' | 'SUV' | 'Geländewagen' | 'Van' | 'Pickup' | 'Motorrad' | 'Elektro';
/** @deprecated Alte Baukasten-Kits gibt es seit v1.5 nicht mehr; Feld bleibt fuer alte Speicher leer. */
export type BodyKitId = 'pickup' | 'suv' | 'muscle' | 'hyper' | 'bike2';
export type MoodId = 'day' | 'evening' | 'night' | 'rain';

export const VEHICLE_CLASS_ORDER: VehicleClass[] = [
  'Kleinwagen',
  'Limousine',
  'Sportwagen',
  'SUV',
  'Geländewagen',
  'Van',
  'Pickup',
  'Motorrad',
  'Elektro',
];

export interface VehicleSoundProfile {
  set: VehicleKind;
  pitch: number;
  brightness: number;
  /** Leises elektrisches Summen statt Motorsound (v1.13). */
  electric?: boolean;
}

export const CLASS_SOUND: Record<VehicleClass, VehicleSoundProfile> = {
  Kleinwagen: { set: 'car', pitch: 0.82, brightness: 0.6 },
  Limousine: { set: 'car', pitch: 0.8, brightness: 0.58 },
  Sportwagen: { set: 'car', pitch: 1.0, brightness: 0.8 },
  SUV: { set: 'car', pitch: 0.78, brightness: 0.56 },
  Geländewagen: { set: 'car', pitch: 0.72, brightness: 0.52 },
  Van: { set: 'car', pitch: 0.78, brightness: 0.56 },
  Pickup: { set: 'car', pitch: 0.74, brightness: 0.53 },
  Motorrad: { set: 'motorcycle', pitch: 0.92, brightness: 0.7 },
  Elektro: { set: 'car', pitch: 0.88, brightness: 0.35, electric: true },
};

export interface VehicleSpec {
  id: VehicleId;
  /** Eigener Name, kein echtes Fabrikat. */
  name: string;
  kind: VehicleKind;
  vehicleClass: VehicleClass;
  price: number;
  /** v1.24: Mindestzahl Sterne im Händler (nur für die teuersten Fahrzeuge). */
  requiredStars?: number;
  ps: number;
  tagline: string;
  maxSpeed: number;
  accel: number;
  brake: number;
  reverseSpeed: number;
  steerMax: number;
  steerRate: number;
  steerReturn: number;
  steerHighSpeedFactor: number;
  grip: number;
  driftGrip: number;
  wheelBase: number;
  wheelRadius: number;
  gears: number;
  idleRpm: number;
  redline: number;
  wheeliePower: number;
  maxLean: number;
  offroadFactor: number;
  cylinders: number;
  /** Detailmodell unter public/vollgas/models (Spieler und Showroom). */
  modelFile: string;
  /** Leichtes Modell (rund 25.000 bis 40.000 Dreiecke) fuer Gegner und Verkehr. */
  lodFile: string;
  /** Bild fuer Karten und Showroom unter public/vollgas/renders. */
  renderFile: string;
  mass: number;
  frontWeight: number;
  cgHeight: number;
  trackWidth: number;
  torquePeak: number;
  driveBias: number;
  brakeBias: number;
  tire: TireConfig;
  hoodCamera: [number, number, number];
  cockpitCamera: [number, number, number];
  /** Optionale Lackfarbe (z. B. fuer Gegner mit eigenem Lack). */
  paint?: number;
  /** Laenge in Metern (Anzeige Datenblock). */
  lengthM: number;
  /** Antriebsart fuer den Datenblock. */
  driveLabel: 'Front' | 'Heck' | 'Allrad';
  gearboxLabel: string;
  /** Drehung des GLB um die Hochachse, damit die Front nach +Z zeigt. */
  modelRotY?: number;
  /** Radknoten, wenn das Modell nicht Wheel_FL/FR/RL/RR nutzt. */
  wheelNames?: { fl: string; fr: string; rl: string; rr: string };
  /** Materialnamen, die beim Umfaerben getauscht werden (statt Paint_*). */
  paintMaterials?: string[];
  /** @deprecated nur noch fuer alte Speicherstaende. */
  visualScale?: [number, number, number];
  bodyKit?: BodyKitId;
  brakeBoost?: number;
  /** v1.25: Fahrwerk-Tuning – Dämpfungsfaktor (1 = Serie). */
  chassisDamping?: number;
  /** v1.25: Fahrwerk-Tuning – Anti-Roll-Faktor (1 = Serie). */
  chassisAntiRoll?: number;
  /** v1.25: Fahrwerk-Tuning – Stabilitätsfaktor bei hohem Tempo (1 = Serie). */
  highSpeedStability?: number;
  /** Altes Feld, wird ab v1.5 nicht mehr gelesen. */
  nodePrefix?: string;
}

const CAR_TIRE: TireConfig = { mu: 1.35, bLong: 16, bLat: 13, cLong: 1.62, cLat: 1.52, e: 1.0 };
const BIKE_TIRE: TireConfig = { mu: 1.35, bLong: 17, bLat: 14, cLong: 1.55, cLat: 1.45, e: 1.0 };

type SpecInput = Partial<VehicleSpec> &
  Pick<VehicleSpec, 'id' | 'name' | 'kind' | 'vehicleClass' | 'price' | 'ps' | 'tagline' | 'maxSpeed' | 'accel' | 'mass' | 'torquePeak' | 'grip' | 'modelFile' | 'renderFile' | 'lengthM' | 'driveLabel' | 'gearboxLabel'>;

const BASE: Omit<VehicleSpec, 'id' | 'name' | 'kind' | 'vehicleClass' | 'price' | 'ps' | 'tagline' | 'maxSpeed' | 'accel' | 'mass' | 'torquePeak' | 'grip' | 'modelFile' | 'renderFile' | 'lengthM' | 'driveLabel' | 'gearboxLabel'> = {
  brake: 27,
  reverseSpeed: 11,
  steerMax: 0.5,
  steerRate: 3.2,
  steerReturn: 4.6,
  steerHighSpeedFactor: 0.17,
  driftGrip: 1.5,
  wheelBase: 2.52,
  wheelRadius: 0.34,
  gears: 6,
  idleRpm: 900,
  redline: 7200,
  wheeliePower: 0,
  maxLean: 0.055,
  offroadFactor: 0.74,
  cylinders: 4,
  lodFile: '',
  frontWeight: 0.58,
  cgHeight: 0.52,
  trackWidth: 1.54,
  driveBias: 0.5,
  brakeBias: 0.64,
  tire: CAR_TIRE,
  hoodCamera: [0, 1.28, 1.05],
  cockpitCamera: [0.34, 1.16, 0.15],
};

function car(input: SpecInput): VehicleSpec {
  const lodBase = input.modelFile.replace(/\.glb$/, '');
  return { ...BASE, lodFile: `${lodBase}-lod.glb`, ...input } as VehicleSpec;
}

function bike(input: SpecInput): VehicleSpec {
  const lodBase = input.modelFile.replace(/\.glb$/, '');
  return {
    ...BASE,
    wheelBase: 1.42,
    wheelRadius: 0.31,
    gears: 6,
    idleRpm: 1300,
    redline: 8800,
    wheeliePower: 0.9,
    maxLean: 0.6,
    offroadFactor: 0.66,
    frontWeight: 0.48,
    cgHeight: 0.62,
    trackWidth: 0.7,
    driveBias: 0,
    brakeBias: 0.85,
    tire: BIKE_TIRE,
    cylinders: 2,
    hoodCamera: [0, 1.42, 0.42],
    cockpitCamera: [0, 1.68, 0.24],
    reverseSpeed: 3.5,
    steerMax: 0.5,
    steerRate: 3.9,
    steerReturn: 5.6,
    steerHighSpeedFactor: 0.2,
    driftGrip: 1.7,
    lodFile: `${lodBase}-lod.glb`,
    ...input,
  } as VehicleSpec;
}

export const VEHICLES: VehicleSpec[] = [
  car({
    id: 'rally', name: 'Gipfel GT', kind: 'car', vehicleClass: 'Kleinwagen', price: 0, ps: 150,
    tagline: 'Kompakter Allradler mit kurzem Radstand und viel Grip in engen Gassen.',
    maxSpeed: 69, accel: 9.6, brake: 27, mass: 1220, torquePeak: 320, grip: 7.2,
    modelFile: 'hot-hatchback.glb', renderFile: 'hot-hatchback.png', lengthM: 4.22, driveLabel: 'Allrad', gearboxLabel: '6-Gang',
    steerMax: 0.5, steerRate: 3.2, steerReturn: 4.6, steerHighSpeedFactor: 0.17, driftGrip: 1.5, wheelBase: 2.52, wheelRadius: 0.34,
    gears: 6, idleRpm: 900, redline: 7200, maxLean: 0.055, offroadFactor: 0.74, cylinders: 4, frontWeight: 0.58, cgHeight: 0.52,
    trackWidth: 1.54, driveBias: 0.5, brakeBias: 0.64, tire: CAR_TIRE,
  }),
  car({
    id: 'floh', name: 'Knirps 60', kind: 'car', vehicleClass: 'Kleinwagen', price: 950, ps: 75,
    tagline: 'Kleiner Stadtwagen mit Heckmotor. Leicht, wendig und billig im Unterhalt.',
    maxSpeed: 49.5, accel: 7.2, brake: 23, mass: 960, torquePeak: 150, grip: 7.6,
    modelFile: 'retro-city-car.glb', renderFile: 'retro-city-car.png', lengthM: 3.59, driveLabel: 'Heck', gearboxLabel: '5-Gang',
    steerMax: 0.54, steerRate: 3.5, steerReturn: 5.0, steerHighSpeedFactor: 0.22, driftGrip: 1.6, wheelBase: 2.38, wheelRadius: 0.3,
    gears: 5, idleRpm: 850, redline: 6000, maxLean: 0.065, offroadFactor: 0.7, cylinders: 3, frontWeight: 0.62, cgHeight: 0.56,
    trackWidth: 1.42, driveBias: 1, brakeBias: 0.7, tire: { mu: 1.24, bLong: 15, bLat: 12, cLong: 1.6, cLat: 1.5, e: 1.0 },
    hoodCamera: [0, 1.2, 0.98], cockpitCamera: [0.32, 1.1, 0.14],
  }),
  bike({
    id: 'motorcycle', name: 'Ratte 650', kind: 'motorcycle', vehicleClass: 'Motorrad', price: 3000, ps: 88,
    tagline: 'Leichtes Naked-Bike. Am Gas hängt das Vorderrad gern in der Luft.',
    maxSpeed: 61, accel: 11.6, brake: 24, mass: 220, torquePeak: 85, grip: 6.4,
    modelFile: 'street-motorcycle.glb', renderFile: 'street-motorcycle.png', lengthM: 2.04, driveLabel: 'Heck', gearboxLabel: '6-Gang',
    wheelBase: 1.42, wheelRadius: 0.31, cylinders: 2,
  }),
  car({
    id: 'coupe90', name: 'Seitenwind RS', kind: 'car', vehicleClass: 'Sportwagen', price: 6500, ps: 280,
    tagline: 'Kompressor-Coupé mit Heckmotor. Auf der Geraden schnell, in Kurven anspruchsvoll.',
    maxSpeed: 79, accel: 10.7, brake: 28.5, mass: 1180, torquePeak: 300, grip: 8.1,
    modelFile: 'rear-engine-sports-coupe.glb', renderFile: 'rear-engine-sports-coupe.png', lengthM: 4.33, driveLabel: 'Heck', gearboxLabel: '6-Gang',
    steerMax: 0.48, steerRate: 3.4, steerReturn: 4.9, steerHighSpeedFactor: 0.15, driftGrip: 1.35, wheelBase: 2.54, wheelRadius: 0.31,
    gears: 6, idleRpm: 950, redline: 7600, maxLean: 0.05, offroadFactor: 0.64, cylinders: 6, frontWeight: 0.53, cgHeight: 0.48,
    trackWidth: 1.5, driveBias: 0.12, brakeBias: 0.62, tire: { mu: 1.38, bLong: 15, bLat: 12, cLong: 1.65, cLat: 1.5, e: 1.0 },
    hoodCamera: [0, 1.02, 0.95], cockpitCamera: [0.33, 0.95, 0.05],
  }),
  car({
    id: 'bison', name: 'Bison V8', kind: 'car', vehicleClass: 'Sportwagen', price: 12000, ps: 430,
    tagline: 'Breites Muskel-Coupé mit V8. Schiebt gewaltig, will aber geradeaus.',
    maxSpeed: 74, accel: 13.2, brake: 26, mass: 1580, torquePeak: 560, grip: 6.3,
    modelFile: 'muscle-coupe.glb', renderFile: 'muscle-coupe.png', lengthM: 4.87, driveLabel: 'Heck', gearboxLabel: '5-Gang',
    steerMax: 0.46, steerRate: 3.0, steerReturn: 4.3, steerHighSpeedFactor: 0.14, driftGrip: 1.15, wheelBase: 2.62, wheelRadius: 0.335,
    gears: 5, idleRpm: 750, redline: 6400, maxLean: 0.075, offroadFactor: 0.56, cylinders: 8, frontWeight: 0.56, cgHeight: 0.55,
    trackWidth: 1.62, driveBias: 0.04, brakeBias: 0.6, tire: { mu: 1.28, bLong: 15, bLat: 11, cLong: 1.68, cLat: 1.48, e: 1.0 },
    hoodCamera: [0, 1.04, 0.98], cockpitCamera: [0.34, 0.97, 0.05],
  }),
  car({
    id: 'pfeil', name: 'Pfeil GT', kind: 'car', vehicleClass: 'Sportwagen', price: 25000, requiredStars: 12, ps: 620,
    tagline: 'Breite Sportlimousine: flach, leicht, brutal schnell und teuer.',
    maxSpeed: 93, accel: 14.4, brake: 31, mass: 1320, torquePeak: 640, grip: 9.0,
    modelFile: 'sport-sedan.glb', renderFile: 'sport-sedan.png', lengthM: 4.81, driveLabel: 'Allrad', gearboxLabel: '7-Gang',
    steerMax: 0.47, steerRate: 3.6, steerReturn: 5.1, steerHighSpeedFactor: 0.13, driftGrip: 1.25, wheelBase: 2.6, wheelRadius: 0.31,
    gears: 7, idleRpm: 1000, redline: 8400, maxLean: 0.045, offroadFactor: 0.58, cylinders: 8, frontWeight: 0.48, cgHeight: 0.44,
    trackWidth: 1.58, driveBias: 0.3, brakeBias: 0.6, tire: { mu: 1.46, bLong: 16, bLat: 13, cLong: 1.68, cLat: 1.54, e: 1.0 },
    hoodCamera: [0, 0.98, 0.94], cockpitCamera: [0.32, 0.9, 0.05],
  }),
  car({
    id: 'keks', name: 'Keks E', kind: 'car', vehicleClass: 'Elektro', price: 12000, ps: 218,
    tagline: 'Leise Elektro-Limousine mit Akku. Ein Gang, volles Drehmoment ab Start und Rekuperation beim Bremsen.',
    maxSpeed: 52.8, accel: 8.0, brake: 22, mass: 1620, torquePeak: 820, grip: 7.4,
    modelFile: 'electric-fastback.glb', renderFile: 'electric-fastback.png', lengthM: 4.6, driveLabel: 'Heck', gearboxLabel: '1-Gang',
    steerMax: 0.53, steerRate: 3.4, steerReturn: 4.8, steerHighSpeedFactor: 0.2, driftGrip: 1.6, wheelBase: 2.88, wheelRadius: 0.32,
    gears: 1, idleRpm: 700, redline: 6500, wheeliePower: 0, maxLean: 0.06, offroadFactor: 0.72, cylinders: 0, frontWeight: 0.5, cgHeight: 0.4,
    trackWidth: 1.6, driveBias: 0.9, brakeBias: 0.66, tire: { mu: 1.3, bLong: 15, bLat: 12.5, cLong: 1.6, cLat: 1.5, e: 1.0 },
    hoodCamera: [0, 1.08, 1.02], cockpitCamera: [0.33, 1.0, 0.12],
  }),
  car({
    id: 'summ', name: 'Summ 45', kind: 'car', vehicleClass: 'Elektro', price: 16500, ps: 95,
    tagline: 'Kleiner Stadtstromer mit kurzem Radstand und kleinem Akku. Leise, wendig, lädt schnell.',
    maxSpeed: 44.3, accel: 10.5, brake: 24, mass: 1340, torquePeak: 510, grip: 7.3,
    modelFile: 'retro-city-car.glb', renderFile: 'retro-city-car.png', lengthM: 3.59, driveLabel: 'Front', gearboxLabel: '1-Gang',
    steerMax: 0.54, steerRate: 3.5, steerReturn: 5.0, steerHighSpeedFactor: 0.22, driftGrip: 1.6, wheelBase: 2.38, wheelRadius: 0.3,
    gears: 1, idleRpm: 650, redline: 6200, wheeliePower: 0, maxLean: 0.065, offroadFactor: 0.7, cylinders: 0, frontWeight: 0.58, cgHeight: 0.5,
    trackWidth: 1.42, driveBias: 0.9, brakeBias: 0.68, tire: { mu: 1.24, bLong: 15, bLat: 12, cLong: 1.6, cLat: 1.5, e: 1.0 },
    hoodCamera: [0, 1.2, 0.98], cockpitCamera: [0.32, 1.1, 0.14],
  }),
  car({
    id: 'lore', name: 'Lore Pickup', kind: 'car', vehicleClass: 'Pickup', price: 18000, ps: 210,
    tagline: 'Robuster Pickup mit Pritsche und Allrad. Schwer, zäh, nimmt Schotter gelassen.',
    maxSpeed: 54.2, accel: 9.2, brake: 23.5, mass: 1950, torquePeak: 400, grip: 6.6,
    modelFile: 'pickup-toro.glb', renderFile: 'pickup-toro.png', lengthM: 5.49, driveLabel: 'Allrad', gearboxLabel: '6-Gang',
    steerMax: 0.47, steerRate: 2.9, steerReturn: 4.2, steerHighSpeedFactor: 0.18, driftGrip: 1.3, wheelBase: 3.05, wheelRadius: 0.37,
    gears: 6, idleRpm: 800, redline: 5600, maxLean: 0.08, offroadFactor: 0.84, cylinders: 4, frontWeight: 0.56, cgHeight: 0.68,
    trackWidth: 1.62, driveBias: 0.55, brakeBias: 0.62, tire: { mu: 1.24, bLong: 14, bLat: 11, cLong: 1.62, cLat: 1.46, e: 1.0 },
    hoodCamera: [0, 1.36, 1.05], cockpitCamera: [0.34, 1.26, 0.16],
    modelRotY: Math.PI, paintMaterials: ['primary.002'],
  }),
  car({
    id: 'brocken', name: 'Brocken 4x4', kind: 'car', vehicleClass: 'Geländewagen', price: 26000, requiredStars: 12, ps: 300,
    tagline: 'Kantiger Geländewagen mit viel Bodenfreiheit. Liegt satt, ist aber kein Kurvenräuber.',
    maxSpeed: 61.1, accel: 10.2, brake: 25, mass: 2250, torquePeak: 520, grip: 6.9,
    modelFile: 'boxy-off-roader.glb', renderFile: 'boxy-off-roader.png', lengthM: 4.86, driveLabel: 'Allrad', gearboxLabel: '6-Gang',
    steerMax: 0.46, steerRate: 2.8, steerReturn: 4.0, steerHighSpeedFactor: 0.17, driftGrip: 1.25, wheelBase: 2.9, wheelRadius: 0.38,
    gears: 6, idleRpm: 800, redline: 6200, maxLean: 0.075, offroadFactor: 0.82, cylinders: 6, frontWeight: 0.55, cgHeight: 0.72,
    trackWidth: 1.66, driveBias: 0.5, brakeBias: 0.64, tire: { mu: 1.28, bLong: 14.5, bLat: 11.5, cLong: 1.62, cLat: 1.48, e: 1.0 },
    hoodCamera: [0, 1.46, 1.08], cockpitCamera: [0.35, 1.36, 0.16],
  }),
  car({
    id: 'vulkan', name: 'Vulkan GT', kind: 'car', vehicleClass: 'Sportwagen', price: 34000, requiredStars: 24, ps: 520,
    tagline: 'Großes Reise-Coupé mit V8. Brutal geradeaus, giftig in engen Kurven.',
    maxSpeed: 80.6, accel: 14.5, brake: 27, mass: 1680, torquePeak: 690, grip: 6.1,
    modelFile: 'grand-tourer.glb', renderFile: 'grand-tourer.png', lengthM: 4.78, driveLabel: 'Heck', gearboxLabel: '6-Gang',
    steerMax: 0.45, steerRate: 2.9, steerReturn: 4.1, steerHighSpeedFactor: 0.14, driftGrip: 1.05, wheelBase: 2.72, wheelRadius: 0.35,
    gears: 6, idleRpm: 750, redline: 6600, maxLean: 0.08, offroadFactor: 0.5, cylinders: 8, frontWeight: 0.58, cgHeight: 0.54,
    trackWidth: 1.64, driveBias: 0.03, brakeBias: 0.6, tire: { mu: 1.3, bLong: 15, bLat: 11, cLong: 1.66, cLat: 1.46, e: 1.0 },
    hoodCamera: [0, 1.05, 0.98], cockpitCamera: [0.34, 0.98, 0.05],
  }),
  bike({
    id: 'sturm', name: 'Sturm 900', kind: 'motorcycle', vehicleClass: 'Motorrad', price: 22000, requiredStars: 12, ps: 150,
    tagline: 'Voll verkleideter Supersportler mit viel Druck obenherum und tiefer Sitzposition.',
    maxSpeed: 79.2, accel: 14.8, brake: 26, mass: 235, torquePeak: 122, grip: 6.5,
    modelFile: 'sport-motorcycle.glb', renderFile: 'sport-motorcycle.png', lengthM: 2.02, driveLabel: 'Heck', gearboxLabel: '6-Gang',
    wheelBase: 1.46, wheelRadius: 0.32, idleRpm: 1400, redline: 9200, wheeliePower: 0.88, maxLean: 0.58,
    offroadFactor: 0.68, cylinders: 3, cgHeight: 0.64, trackWidth: 0.72,
    tire: { mu: 1.38, bLong: 17.5, bLat: 14.2, cLong: 1.56, cLat: 1.46, e: 1.0 },
    hoodCamera: [0, 1.44, 0.44], cockpitCamera: [0, 1.7, 0.26],
  }),
  car({
    id: 'blitz', name: 'Blitz 1200', kind: 'car', vehicleClass: 'Sportwagen', price: 60000, requiredStars: 40, ps: 1100,
    tagline: 'Das Endziel: flach, breit, Mittelmotor und unmenschlicher Schub.',
    maxSpeed: 105.5, accel: 17.5, brake: 34, mass: 1420, torquePeak: 980, grip: 9.6,
    modelFile: 'mid-engine-supercar.glb', renderFile: 'mid-engine-supercar.png', lengthM: 4.46, driveLabel: 'Heck', gearboxLabel: '7-Gang',
    steerMax: 0.46, steerRate: 3.5, steerReturn: 5.0, steerHighSpeedFactor: 0.12, driftGrip: 1.15, wheelBase: 2.72, wheelRadius: 0.32,
    gears: 7, idleRpm: 1000, redline: 8800, maxLean: 0.042, offroadFactor: 0.5, cylinders: 10, frontWeight: 0.45, cgHeight: 0.42,
    trackWidth: 1.66, driveBias: 0.12, brakeBias: 0.6, tire: { mu: 1.5, bLong: 16.5, bLat: 13.5, cLong: 1.7, cLat: 1.56, e: 1.0 },
    hoodCamera: [0, 0.94, 0.95], cockpitCamera: [0.32, 0.88, 0.05],
  }),
  car({
    id: 'sedan', name: 'Kontor L', kind: 'car', vehicleClass: 'Limousine', price: 16000, ps: 260,
    tagline: 'Lange Business-Limousine mit Hinterradantrieb. Ruhig auf der Bahn, träge in der Stadt.',
    maxSpeed: 71, accel: 9.8, brake: 27, mass: 1650, torquePeak: 360, grip: 7.1,
    modelFile: 'executive-sedan.glb', renderFile: 'executive-sedan.png', lengthM: 5.01, driveLabel: 'Heck', gearboxLabel: '8-Gang',
    steerMax: 0.48, steerRate: 3.0, steerReturn: 4.4, steerHighSpeedFactor: 0.16, driftGrip: 1.3, wheelBase: 3.0, wheelRadius: 0.34,
    gears: 8, idleRpm: 800, redline: 6800, maxLean: 0.06, offroadFactor: 0.66, cylinders: 6, frontWeight: 0.52, cgHeight: 0.54,
    trackWidth: 1.62, driveBias: 0.1, brakeBias: 0.64, tire: { mu: 1.3, bLong: 15, bLat: 12, cLong: 1.62, cLat: 1.5, e: 1.0 },
    hoodCamera: [0, 1.14, 1.1], cockpitCamera: [0.34, 1.06, 0.12],
  }),
  car({
    id: 'limo', name: 'Marschall XL', kind: 'car', vehicleClass: 'Limousine', price: 32000, requiredStars: 24, ps: 380,
    tagline: 'Oberklasse mit langem Radstand und Allrad. Schwer, komfortabel, nicht für die Rennstrecke.',
    maxSpeed: 76, accel: 10.4, brake: 26, mass: 2100, torquePeak: 480, grip: 7.05,
    modelFile: 'luxury-limousine.glb', renderFile: 'luxury-limousine.png', lengthM: 5.49, driveLabel: 'Allrad', gearboxLabel: '8-Gang',
    steerMax: 0.45, steerRate: 2.7, steerReturn: 4.0, steerHighSpeedFactor: 0.15, driftGrip: 1.2, wheelBase: 3.15, wheelRadius: 0.36,
    gears: 8, idleRpm: 750, redline: 6500, maxLean: 0.065, offroadFactor: 0.6, cylinders: 8, frontWeight: 0.55, cgHeight: 0.56,
    trackWidth: 1.68, driveBias: 0.45, brakeBias: 0.66, tire: { mu: 1.28, bLong: 14.5, bLat: 11.5, cLong: 1.62, cLat: 1.48, e: 1.0 },
    hoodCamera: [0, 1.18, 1.14], cockpitCamera: [0.34, 1.1, 0.14],
  }),
  car({
    id: 'suv', name: 'Hochsitz S', kind: 'car', vehicleClass: 'SUV', price: 27000, requiredStars: 12, ps: 340,
    tagline: 'Großer SUV mit Allrad und viel Gewicht. Liegt satt, ist aber kein Kurvenräuber.',
    maxSpeed: 68, accel: 10.0, brake: 25.5, mass: 2200, torquePeak: 450, grip: 7.0,
    modelFile: 'luxury-suv.glb', renderFile: 'luxury-suv.png', lengthM: 4.96, driveLabel: 'Allrad', gearboxLabel: '8-Gang',
    steerMax: 0.46, steerRate: 2.8, steerReturn: 4.1, steerHighSpeedFactor: 0.17, driftGrip: 1.25, wheelBase: 2.95, wheelRadius: 0.39,
    gears: 8, idleRpm: 800, redline: 6200, maxLean: 0.075, offroadFactor: 0.8, cylinders: 6, frontWeight: 0.56, cgHeight: 0.74,
    trackWidth: 1.68, driveBias: 0.5, brakeBias: 0.64, tire: { mu: 1.26, bLong: 14, bLat: 11, cLong: 1.62, cLat: 1.46, e: 1.0 },
    hoodCamera: [0, 1.46, 1.1], cockpitCamera: [0.35, 1.36, 0.16],
  }),
  car({
    id: 'van', name: 'Kasten 9', kind: 'car', vehicleClass: 'Van', price: 14000, ps: 190,
    tagline: 'Geräumiger Transporter mit Heckantrieb. Hoch, schwer und überraschend handlich.',
    maxSpeed: 58, accel: 8.8, brake: 24, mass: 1900, torquePeak: 340, grip: 6.8,
    modelFile: 'van-vito.glb', renderFile: 'van-vito.png', lengthM: 4.76, driveLabel: 'Heck', gearboxLabel: '6-Gang',
    steerMax: 0.49, steerRate: 3.0, steerReturn: 4.4, steerHighSpeedFactor: 0.2, driftGrip: 1.3, wheelBase: 3.2, wheelRadius: 0.35,
    gears: 6, idleRpm: 800, redline: 5400, maxLean: 0.085, offroadFactor: 0.72, cylinders: 4, frontWeight: 0.53, cgHeight: 0.78,
    trackWidth: 1.72, driveBias: 0.02, brakeBias: 0.68, tire: { mu: 1.22, bLong: 14, bLat: 11, cLong: 1.6, cLat: 1.46, e: 1.0 },
    hoodCamera: [0, 1.48, 1.0], cockpitCamera: [0.36, 1.42, 0.2],
    modelRotY: -Math.PI / 2,
    wheelNames: { fl: 'roue_avg', fr: 'roue_avd', rl: 'roue_arg', rr: 'roue_ard' },
    paintMaterials: ['Body'],
  }),
];

export const VEHICLE_IDS: VehicleId[] = VEHICLES.map((v) => v.id);
export const DEFAULT_VEHICLE_ID: VehicleId = 'rally';

export function getVehicle(id: VehicleId): VehicleSpec {
  return VEHICLES.find((v) => v.id === id) ?? VEHICLES[0]!;
}

export function soundProfileFor(spec: VehicleSpec): VehicleSoundProfile {
  return CLASS_SOUND[spec.vehicleClass] ?? CLASS_SOUND.Kleinwagen;
}

export function parseVehicleId(raw: string | null | undefined, fallback: VehicleId = DEFAULT_VEHICLE_ID): VehicleId {
  if (raw && (VEHICLE_IDS as string[]).includes(raw)) return raw as VehicleId;
  return fallback;
}

export function cycleVehicle(id: VehicleId, direction = 1): VehicleId {
  const index = VEHICLE_IDS.indexOf(id);
  const safeIndex = index < 0 ? 0 : index;
  const count = VEHICLE_IDS.length;
  return VEHICLE_IDS[(((safeIndex + direction) % count) + count) % count]!;
}

export function formatSpeedKmh(speedMs: number): number {
  return Math.round(Math.abs(speedMs) * 3.6);
}

export function formatTopSpeed(spec: VehicleSpec): string {
  return `${Math.round(spec.maxSpeed * 3.6)} km/h`;
}

export function parseMoodId(raw: string | null | undefined, fallback: MoodId = 'day'): MoodId {
  return raw === 'day' || raw === 'evening' || raw === 'night' || raw === 'rain' ? raw : fallback;
}

export function vehicleModelUrl(spec: VehicleSpec, lod = false): string {
  return `${VOLLGAS_ASSET_BASE}/models/${lod ? spec.lodFile : spec.modelFile}`;
}

export function vehicleRenderUrl(spec: VehicleSpec): string {
  return `${VOLLGAS_ASSET_BASE}/renders/${spec.renderFile}`;
}

export function formatLength(spec: VehicleSpec): string {
  return `${spec.lengthM.toFixed(2).replace('.', ',')} m`;
}

export function formatWeight(spec: VehicleSpec): string {
  return `${spec.mass.toLocaleString('de-DE')} kg`;
}
