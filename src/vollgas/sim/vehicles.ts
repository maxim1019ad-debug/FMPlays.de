import { VOLLGAS_ASSET_BASE } from '../shared/constants.ts';
import type { TireConfig } from './tires.ts';

export type VehicleId =
  | 'rally'
  | 'coupe90'
  | 'motorcycle'
  | 'floh'
  | 'bison'
  | 'pfeil'
  | 'keks'
  | 'lore'
  | 'brocken'
  | 'vulkan'
  | 'sturm'
  | 'blitz';
export type VehicleKind = 'car' | 'motorcycle';
export type VehicleClass = 'Kleinwagen' | 'Sportwagen' | 'Muscle' | 'Motorrad' | 'Pickup' | 'SUV' | 'Hypercar';
/** Zusatz-Karosserie aus dem Baukasten (Aufbau, Dachkorb, Spoiler, Verkleidung). */
export type BodyKitId = 'pickup' | 'suv' | 'muscle' | 'hyper' | 'bike2';
export type MoodId = 'day' | 'evening' | 'night' | 'rain';

/** Klang je Fahrzeugklasse: welcher Aufnahme-Satz, welche Tonhöhe (Pitch) und wie hell der Filter ist. */
export interface VehicleSoundProfile {
  /** Aufnahme-Satz in audio.ts (Auto-Schleifen oder Motorrad-Schleifen). */
  set: VehicleKind;
  /** Tonhöhen-Faktor auf alle Schleifen (0,8 bis 1,25). */
  pitch: number;
  /** Filter-Faktor auf den Tiefpass (kleiner = dumpfer, größer = heller). */
  brightness: number;
}

export const CLASS_SOUND: Record<VehicleClass, VehicleSoundProfile> = {
  Kleinwagen: { set: 'car', pitch: 0.94, brightness: 0.92 },
  Sportwagen: { set: 'car', pitch: 1.16, brightness: 1.14 },
  Muscle: { set: 'car', pitch: 0.8, brightness: 0.74 },
  Motorrad: { set: 'motorcycle', pitch: 1.0, brightness: 1.0 },
  Pickup: { set: 'car', pitch: 0.86, brightness: 0.8 },
  SUV: { set: 'car', pitch: 0.9, brightness: 0.86 },
  Hypercar: { set: 'car', pitch: 1.24, brightness: 1.22 },
};

export interface VehicleSpec {
  id: VehicleId;
  /** Eigener Name, kein echtes Fabrikat. */
  name: string;
  kind: VehicleKind;
  /** Fahrzeugklasse für Händler, Garage und Motorsound. */
  vehicleClass: VehicleClass;
  /** Preis in Euro; 0 = Startfahrzeug, gehört immer. */
  price: number;
  /** Leistung in PS (Anzeige im Händler). */
  ps: number;
  tagline: string;
  /** Höchstgeschwindigkeit in m/s. */
  maxSpeed: number;
  /** Beschleunigung in m/s². */
  accel: number;
  /** Bremsverzögerung in m/s². */
  brake: number;
  /** Rückwärtsgeschwindigkeit in m/s. */
  reverseSpeed: number;
  /** Maximaler Lenkeinschlag in Radiant. */
  steerMax: number;
  /** Wie schnell der Lenkeinschlag aufgebaut wird (rad/s). */
  steerRate: number;
  /** Wie schnell der Lenkeinschlag zurückgeht (rad/s). */
  steerReturn: number;
  /** Restfaktor des Lenkeinschlags bei Höchstgeschwindigkeit. */
  steerHighSpeedFactor: number;
  /** Seitengrip (Abklingen der Quergeschwindigkeit pro Sekunde). */
  grip: number;
  /** Seitengrip bei angezogener Handbremse (Drift). */
  driftGrip: number;
  wheelBase: number;
  wheelRadius: number;
  gears: number;
  idleRpm: number;
  redline: number;
  /** 0 = kein Wheelie; > 0 = wie stark das Motorrad am Gas hängt. */
  wheeliePower: number;
  /** Maximale Schräglage in Radiant. */
  maxLean: number;
  /** Faktor der Höchstgeschwindigkeit abseits der Straße. */
  offroadFactor: number;
  cylinders: number;
  /** Modell unter public/vollgas/models. */
  modelFile: string;
  /** Namenspräfix der Knoten im GLB. */
  nodePrefix: string;
  /** Fahrzeugmasse in kg (mit Fahrer). */
  mass: number;
  /** Ruhender Gewichtsanteil vorn (0..1). */
  frontWeight: number;
  /** Schwerpunkthöhe in m (für Lastverlagerung). */
  cgHeight: number;
  /** Spurbreite in m (für Wanken und Schräglage). */
  trackWidth: number;
  /** Spitzen-Drehmoment des Motors in Nm. */
  torquePeak: number;
  /** Anteil des Antriebs auf der Vorderachse (0 = Heckantrieb, 0.5 = Allrad, 1 = Front). */
  driveBias: number;
  /** Bremskraftanteil vorn (0..1). */
  brakeBias: number;
  /** Reifenparameter (Pacejka-lite). */
  tire: TireConfig;
  /** Kamera auf der Motorhaube (lokal: x rechts, y hoch, z vorn). */
  hoodCamera: [number, number, number];
  /** Kamera im Cockpit (lokal). */
  cockpitCamera: [number, number, number];
  /** Optionale Lackfarbe für Modelle, die mehrfach verwendet werden. */
  paint?: number;
  /** Optionale Modell-Skalierung [längs, hoch, quer] für eigene Silhouette. */
  visualScale?: [number, number, number];
  /** Bremskraft-Faktor (Standard 1); kommt aus dem Bremsen-Tuning. */
  brakeBoost?: number;
  /** Zusätzliche Karosserieteile aus dem Baukasten (Pickup-Ladefläche, SUV-Dachkorb usw.). */
  bodyKit?: BodyKitId;
}

export const VEHICLES: VehicleSpec[] = [
  {
    id: 'rally',
    name: 'Gipfel RS',
    kind: 'car',
    vehicleClass: 'Kleinwagen',
    price: 0,
    ps: 130,
    tagline: 'Rally-Hatchback mit Flügel, Allrad-Feeling und viel Grip.',
    maxSpeed: 69,
    accel: 9.6,
    brake: 27,
    reverseSpeed: 11,
    steerMax: 0.5,
    steerRate: 3.2,
    steerReturn: 4.6,
    steerHighSpeedFactor: 0.17,
    grip: 7.2,
    driftGrip: 1.5,
    wheelBase: 2.52,
    wheelRadius: 0.34,
    gears: 6,
    idleRpm: 900,
    redline: 7200,
    wheeliePower: 0,
    maxLean: 0.055,
    offroadFactor: 0.74,
    mass: 1220,
    frontWeight: 0.58,
    cgHeight: 0.52,
    trackWidth: 1.54,
    torquePeak: 320,
    driveBias: 0.5,
    brakeBias: 0.64,
    tire: { mu: 1.35, bLong: 16, bLat: 13, cLong: 1.62, cLat: 1.52, e: 1.0 },
    cylinders: 4,
    modelFile: 'rally.glb',
    nodePrefix: 'rally-car',
    hoodCamera: [0, 1.28, 1.05],
    cockpitCamera: [0.34, 1.16, 0.15],
  },
  {
    id: 'floh',
    name: 'Floh 1.2',
    kind: 'car',
    vehicleClass: 'Kleinwagen',
    price: 950,
    ps: 75,
    tagline: 'Leichter Stadtfloh. Klein, wendig, billig im Unterhalt, kein Rennwagen.',
    maxSpeed: 49.5,
    accel: 7.2,
    brake: 23,
    reverseSpeed: 10,
    steerMax: 0.54,
    steerRate: 3.5,
    steerReturn: 5.0,
    steerHighSpeedFactor: 0.22,
    grip: 7.6,
    driftGrip: 1.6,
    wheelBase: 2.38,
    wheelRadius: 0.3,
    gears: 5,
    idleRpm: 850,
    redline: 6000,
    wheeliePower: 0,
    maxLean: 0.065,
    offroadFactor: 0.7,
    mass: 960,
    frontWeight: 0.62,
    cgHeight: 0.56,
    trackWidth: 1.42,
    torquePeak: 150,
    driveBias: 1,
    brakeBias: 0.7,
    tire: { mu: 1.24, bLong: 15, bLat: 12, cLong: 1.6, cLat: 1.5, e: 1.0 },
    cylinders: 3,
    modelFile: 'rally.glb',
    nodePrefix: 'rally-car',
    hoodCamera: [0, 1.2, 0.98],
    cockpitCamera: [0.32, 1.1, 0.14],
    paint: 0x9cb07a,
    visualScale: [0.95, 0.96, 0.95],
  },
  {
    id: 'motorcycle',
    name: 'Café 650',
    kind: 'motorcycle',
    vehicleClass: 'Motorrad',
    price: 3000,
    ps: 88,
    tagline: 'Leichter Café-Racer. Am Gas hängt das Vorderrad gern in der Luft.',
    maxSpeed: 61,
    accel: 11.6,
    brake: 24,
    reverseSpeed: 3.5,
    steerMax: 0.5,
    steerRate: 3.9,
    steerReturn: 5.6,
    steerHighSpeedFactor: 0.2,
    grip: 6.4,
    driftGrip: 1.7,
    wheelBase: 1.42,
    wheelRadius: 0.31,
    gears: 6,
    idleRpm: 1300,
    redline: 8800,
    wheeliePower: 0.92,
    maxLean: 0.62,
    offroadFactor: 0.66,
    mass: 220,
    frontWeight: 0.48,
    cgHeight: 0.62,
    trackWidth: 0.7,
    torquePeak: 85,
    driveBias: 0,
    brakeBias: 0.85,
    tire: { mu: 1.35, bLong: 17, bLat: 14, cLong: 1.55, cLat: 1.45, e: 1.0 },
    cylinders: 2,
    modelFile: 'motorcycle.glb',
    nodePrefix: 'motorcycle',
    hoodCamera: [0, 1.42, 0.42],
    cockpitCamera: [0, 1.68, 0.24],
  },
  {
    id: 'coupe90',
    name: 'Keil 90',
    kind: 'car',
    vehicleClass: 'Sportwagen',
    price: 6500,
    ps: 280,
    tagline: 'Flaches Sport-Coupé aus den Neunzigern, schnell auf der Geraden.',
    maxSpeed: 79,
    accel: 10.7,
    brake: 28.5,
    reverseSpeed: 11,
    steerMax: 0.48,
    steerRate: 3.4,
    steerReturn: 4.9,
    steerHighSpeedFactor: 0.15,
    grip: 8.1,
    driftGrip: 1.35,
    wheelBase: 2.54,
    wheelRadius: 0.31,
    gears: 6,
    idleRpm: 950,
    redline: 7600,
    wheeliePower: 0,
    maxLean: 0.05,
    offroadFactor: 0.64,
    mass: 1180,
    frontWeight: 0.53,
    cgHeight: 0.48,
    trackWidth: 1.5,
    torquePeak: 300,
    driveBias: 0.12,
    brakeBias: 0.62,
    tire: { mu: 1.38, bLong: 15, bLat: 12, cLong: 1.65, cLat: 1.5, e: 1.0 },
    cylinders: 6,
    modelFile: 'coupe90.glb',
    nodePrefix: '1990s-sports-car',
    hoodCamera: [0, 1.02, 0.95],
    cockpitCamera: [0.33, 0.95, 0.05],
  },
  {
    id: 'bison',
    name: 'Bison V8',
    kind: 'car',
    vehicleClass: 'Muscle',
    price: 12000,
    ps: 430,
    tagline: 'Breiter Muskelpaket-Coupé mit V8-Brummen. Schiebt gewaltig, will aber geradeaus.',
    maxSpeed: 74,
    accel: 13.2,
    brake: 26,
    reverseSpeed: 11,
    steerMax: 0.46,
    steerRate: 3.0,
    steerReturn: 4.3,
    steerHighSpeedFactor: 0.14,
    grip: 6.3,
    driftGrip: 1.15,
    wheelBase: 2.62,
    wheelRadius: 0.335,
    gears: 5,
    idleRpm: 750,
    redline: 6400,
    wheeliePower: 0,
    maxLean: 0.075,
    offroadFactor: 0.56,
    mass: 1580,
    frontWeight: 0.56,
    cgHeight: 0.55,
    trackWidth: 1.62,
    torquePeak: 560,
    driveBias: 0.04,
    brakeBias: 0.6,
    tire: { mu: 1.28, bLong: 15, bLat: 11, cLong: 1.68, cLat: 1.48, e: 1.0 },
    cylinders: 8,
    modelFile: 'coupe90.glb',
    nodePrefix: '1990s-sports-car',
    hoodCamera: [0, 1.04, 0.98],
    cockpitCamera: [0.34, 0.97, 0.05],
    paint: 0x8c1f1a,
    visualScale: [1.05, 1.03, 1.04],
  },
  {
    id: 'pfeil',
    name: 'Pfeil GT',
    kind: 'car',
    vehicleClass: 'Sportwagen',
    price: 25000,
    ps: 620,
    tagline: 'Der König der Runde: flach, leicht, brutal schnell und teuer.',
    maxSpeed: 93,
    accel: 14.4,
    brake: 31,
    reverseSpeed: 11,
    steerMax: 0.47,
    steerRate: 3.6,
    steerReturn: 5.1,
    steerHighSpeedFactor: 0.13,
    grip: 9.0,
    driftGrip: 1.25,
    wheelBase: 2.6,
    wheelRadius: 0.31,
    gears: 7,
    idleRpm: 1000,
    redline: 8400,
    wheeliePower: 0,
    maxLean: 0.045,
    offroadFactor: 0.58,
    mass: 1320,
    frontWeight: 0.48,
    cgHeight: 0.44,
    trackWidth: 1.58,
    torquePeak: 640,
    driveBias: 0.08,
    brakeBias: 0.6,
    tire: { mu: 1.46, bLong: 16, bLat: 13, cLong: 1.68, cLat: 1.54, e: 1.0 },
    cylinders: 8,
    modelFile: 'coupe90.glb',
    nodePrefix: '1990s-sports-car',
    hoodCamera: [0, 0.98, 0.94],
    cockpitCamera: [0.32, 0.9, 0.05],
    paint: 0xf2c230,
    visualScale: [1.02, 0.94, 1.04],
  },
  {
    id: 'keks',
    name: 'Keks 1.0',
    kind: 'car',
    vehicleClass: 'Kleinwagen',
    price: 12000,
    ps: 105,
    tagline: 'Günstiger Stadtwagen mit wenig Durst. Braucht Anlauf, rollt aber zuverlässig.',
    maxSpeed: 52.8,
    accel: 8.0,
    brake: 22,
    reverseSpeed: 10,
    steerMax: 0.53,
    steerRate: 3.4,
    steerReturn: 4.8,
    steerHighSpeedFactor: 0.2,
    grip: 7.4,
    driftGrip: 1.6,
    wheelBase: 2.4,
    wheelRadius: 0.3,
    gears: 5,
    idleRpm: 850,
    redline: 6200,
    wheeliePower: 0,
    maxLean: 0.06,
    offroadFactor: 0.72,
    mass: 1020,
    frontWeight: 0.62,
    cgHeight: 0.56,
    trackWidth: 1.42,
    torquePeak: 170,
    driveBias: 1,
    brakeBias: 0.7,
    tire: { mu: 1.26, bLong: 15, bLat: 12, cLong: 1.6, cLat: 1.5, e: 1.0 },
    cylinders: 3,
    modelFile: 'rally.glb',
    nodePrefix: 'rally-car',
    hoodCamera: [0, 1.2, 0.98],
    cockpitCamera: [0.32, 1.1, 0.14],
    paint: 0x3f7fa6,
    visualScale: [0.88, 0.92, 0.9],
  },
  {
    id: 'lore',
    name: 'Lore 4x4',
    kind: 'car',
    vehicleClass: 'Pickup',
    price: 18000,
    ps: 210,
    tagline: 'Robuster Pickup mit Pritsche und Allrad. Schwer, zäh, nimmt Schotter gelassen.',
    maxSpeed: 54.2,
    accel: 9.2,
    brake: 23.5,
    reverseSpeed: 10,
    steerMax: 0.47,
    steerRate: 2.9,
    steerReturn: 4.2,
    steerHighSpeedFactor: 0.18,
    grip: 6.6,
    driftGrip: 1.3,
    wheelBase: 3.05,
    wheelRadius: 0.37,
    gears: 6,
    idleRpm: 800,
    redline: 5600,
    wheeliePower: 0,
    maxLean: 0.08,
    offroadFactor: 0.84,
    mass: 1950,
    frontWeight: 0.56,
    cgHeight: 0.68,
    trackWidth: 1.62,
    torquePeak: 400,
    driveBias: 0.55,
    brakeBias: 0.62,
    tire: { mu: 1.24, bLong: 14, bLat: 11, cLong: 1.62, cLat: 1.46, e: 1.0 },
    cylinders: 4,
    modelFile: 'rally.glb',
    nodePrefix: 'rally-car',
    hoodCamera: [0, 1.36, 1.05],
    cockpitCamera: [0.34, 1.26, 0.16],
    paint: 0x2f5d4a,
    visualScale: [1.08, 1.08, 1.3],
    bodyKit: 'pickup',
  },
  {
    id: 'brocken',
    name: 'Brocken 4x4',
    kind: 'car',
    vehicleClass: 'SUV',
    price: 26000,
    ps: 300,
    tagline: 'Großer SUV mit Dachkorb und viel Gewicht. Liegt satt, ist aber kein Kurvenräuber.',
    maxSpeed: 61.1,
    accel: 10.2,
    brake: 25,
    reverseSpeed: 10,
    steerMax: 0.46,
    steerRate: 2.8,
    steerReturn: 4.0,
    steerHighSpeedFactor: 0.17,
    grip: 6.9,
    driftGrip: 1.25,
    wheelBase: 2.9,
    wheelRadius: 0.38,
    gears: 6,
    idleRpm: 800,
    redline: 6200,
    wheeliePower: 0,
    maxLean: 0.075,
    offroadFactor: 0.82,
    mass: 2250,
    frontWeight: 0.55,
    cgHeight: 0.72,
    trackWidth: 1.66,
    torquePeak: 520,
    driveBias: 0.5,
    brakeBias: 0.64,
    tire: { mu: 1.28, bLong: 14.5, bLat: 11.5, cLong: 1.62, cLat: 1.48, e: 1.0 },
    cylinders: 6,
    modelFile: 'rally.glb',
    nodePrefix: 'rally-car',
    hoodCamera: [0, 1.46, 1.08],
    cockpitCamera: [0.35, 1.36, 0.16],
    paint: 0x5c6066,
    visualScale: [1.12, 1.24, 1.14],
    bodyKit: 'suv',
  },
  {
    id: 'vulkan',
    name: 'Vulkan 427',
    kind: 'car',
    vehicleClass: 'Muscle',
    price: 34000,
    ps: 520,
    tagline: 'Dicker V8 mit Hutze auf der Haube. Brutal geradeaus, giftig in engen Kurven.',
    maxSpeed: 80.6,
    accel: 14.5,
    brake: 27,
    reverseSpeed: 11,
    steerMax: 0.45,
    steerRate: 2.9,
    steerReturn: 4.1,
    steerHighSpeedFactor: 0.14,
    grip: 6.1,
    driftGrip: 1.05,
    wheelBase: 2.72,
    wheelRadius: 0.35,
    gears: 5,
    idleRpm: 750,
    redline: 6600,
    wheeliePower: 0,
    maxLean: 0.08,
    offroadFactor: 0.5,
    mass: 1680,
    frontWeight: 0.58,
    cgHeight: 0.54,
    trackWidth: 1.64,
    torquePeak: 690,
    driveBias: 0.03,
    brakeBias: 0.6,
    tire: { mu: 1.3, bLong: 15, bLat: 11, cLong: 1.66, cLat: 1.46, e: 1.0 },
    cylinders: 8,
    modelFile: 'coupe90.glb',
    nodePrefix: '1990s-sports-car',
    hoodCamera: [0, 1.05, 0.98],
    cockpitCamera: [0.34, 0.98, 0.05],
    paint: 0x1f2f6b,
    visualScale: [1.08, 1.04, 1.1],
    bodyKit: 'muscle',
  },
  {
    id: 'sturm',
    name: 'Sturm 900',
    kind: 'motorcycle',
    vehicleClass: 'Motorrad',
    price: 22000,
    ps: 150,
    tagline: 'Großes Naked-Bike mit Verkleidung und viel Drehmoment untenherum.',
    maxSpeed: 79.2,
    accel: 14.8,
    brake: 26,
    reverseSpeed: 3.5,
    steerMax: 0.49,
    steerRate: 3.8,
    steerReturn: 5.4,
    steerHighSpeedFactor: 0.19,
    grip: 6.5,
    driftGrip: 1.65,
    wheelBase: 1.46,
    wheelRadius: 0.32,
    gears: 6,
    idleRpm: 1400,
    redline: 9200,
    wheeliePower: 0.88,
    maxLean: 0.58,
    offroadFactor: 0.68,
    mass: 235,
    frontWeight: 0.5,
    cgHeight: 0.64,
    trackWidth: 0.72,
    torquePeak: 122,
    driveBias: 0,
    brakeBias: 0.85,
    tire: { mu: 1.38, bLong: 17.5, bLat: 14.2, cLong: 1.56, cLat: 1.46, e: 1.0 },
    cylinders: 3,
    modelFile: 'motorcycle.glb',
    nodePrefix: 'motorcycle',
    hoodCamera: [0, 1.44, 0.44],
    cockpitCamera: [0, 1.7, 0.26],
    paint: 0x8d96a3,
    visualScale: [1.0, 1.04, 1.04],
    bodyKit: 'bike2',
  },
  {
    id: 'blitz',
    name: 'Blitz 1200',
    kind: 'car',
    vehicleClass: 'Hypercar',
    price: 60000,
    ps: 1100,
    tagline: 'Das Endziel: flach, breit, riesiger Heckflügel und unmenschlicher Schub.',
    maxSpeed: 105.5,
    accel: 17.5,
    brake: 34,
    reverseSpeed: 11,
    steerMax: 0.46,
    steerRate: 3.5,
    steerReturn: 5.0,
    steerHighSpeedFactor: 0.12,
    grip: 9.6,
    driftGrip: 1.15,
    wheelBase: 2.72,
    wheelRadius: 0.32,
    gears: 7,
    idleRpm: 1000,
    redline: 8800,
    wheeliePower: 0,
    maxLean: 0.042,
    offroadFactor: 0.5,
    mass: 1420,
    frontWeight: 0.45,
    cgHeight: 0.42,
    trackWidth: 1.66,
    torquePeak: 980,
    driveBias: 0.12,
    brakeBias: 0.6,
    tire: { mu: 1.5, bLong: 16.5, bLat: 13.5, cLong: 1.7, cLat: 1.56, e: 1.0 },
    cylinders: 10,
    modelFile: 'coupe90.glb',
    nodePrefix: '1990s-sports-car',
    hoodCamera: [0, 0.94, 0.95],
    cockpitCamera: [0.32, 0.88, 0.05],
    paint: 0x0f8f8f,
    visualScale: [1.12, 0.86, 1.18],
    bodyKit: 'hyper',
  },
];

export const VEHICLE_IDS: VehicleId[] = VEHICLES.map((v) => v.id);
export const DEFAULT_VEHICLE_ID: VehicleId = 'rally';

export function getVehicle(id: VehicleId): VehicleSpec {
  return VEHICLES.find((v) => v.id === id) ?? VEHICLES[0]!;
}

/** Klangprofil des Fahrzeugs (aus seiner Klasse). */
export function soundProfileFor(spec: VehicleSpec): VehicleSoundProfile {
  return CLASS_SOUND[spec.vehicleClass] ?? CLASS_SOUND.Kleinwagen;
}

/** Liest eine gespeicherte Fahrzeug-ID und fällt bei Unsinn auf das Standardfahrzeug zurück. */
export function parseVehicleId(raw: string | null | undefined, fallback: VehicleId = DEFAULT_VEHICLE_ID): VehicleId {
  if (raw && (VEHICLE_IDS as string[]).includes(raw)) return raw as VehicleId;
  return fallback;
}

/** Nächstes Fahrzeug in der Liste (richtung +1 oder -1, mit Umlauf). */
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

export function vehicleModelUrl(spec: VehicleSpec): string {
  return `${VOLLGAS_ASSET_BASE}/models/${spec.modelFile}`;
}
