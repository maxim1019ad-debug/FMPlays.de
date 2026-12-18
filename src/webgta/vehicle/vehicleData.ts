/**
 * Fahrzeugdaten für Web GTA: fiktive Namen, 6 Fahrzeuge in 5 Klassen.
 * Alle Werte sind reine Daten (ohne Three-Abhängigkeit) und damit testbar.
 */

import type { VehicleProfileId } from './vehicleClasses';

export type VehicleClassId = 'sedan' | 'sport' | 'muscle' | 'suv' | 'taxi' | 'police';

export interface VehicleSpec {
  id: string;
  name: string;
  classId: VehicleClassId;
  classLabel: string;
  /** Fahrzeugklasse für Fahrphysik/Sound (siehe vehicleClasses.ts). */
  profileId?: VehicleProfileId;
  /** Pfad zum CC0-GLB unter public/ (leer = nur prozeduraler Bau). */
  glb: string;
  /** Lackfarbe der Karosserie (einfärbbar). */
  bodyColor: number;
  /** Ziel-Länge in Metern; GLB-Modelle werden darauf skaliert. */
  length: number;
  /** Physikmaße (Halbbreite, Halblänge). */
  halfWidth: number;
  halfLength: number;
  height: number;
  wheelBase: number;
  /** Antriebs-/Fahrwerkswerte. */
  maxSpeed: number; // m/s
  reverseSpeed: number; // m/s
  accel: number; // m/s²
  brake: number; // m/s²
  rolling: number; // m/s² Rollwiderstand
  drag: number; // 1/s luftwiderstandartige Dämpfung
  grip: number; // 1/s Quergrip
  steering: number; // Faktor auf den Lenkwinkel
  driftFactor: number; // >1 = stärkeres Ausbrechen (Muscle)
  mass: number;
  maxHealth: number;
  gearCount: number;
  /** Startwert für die Tonhöhe des Motors. */
  engineTone: number;
  hasLightbar: boolean;
  hasRoofSign: boolean;
  /** Beschleunigung auf 0..100 km/h (nur Anzeige/Debug). */
  stats: { speed: number; acceleration: number; handling: number };
}

export const VEHICLE_SPECS: Readonly<Record<string, VehicleSpec>> = {
  kestrel240: {
    id: 'kestrel240',
    profileId: 'sedan',
    name: 'Kestrel 240',
    classId: 'sedan',
    classLabel: '90er-Limousine',
    glb: '/assets/webgta/vehicles/grab3d/1990s-sedan.glb',
    bodyColor: 0x2f6f7a,
    length: 4.68,
    halfWidth: 0.98,
    halfLength: 2.35,
    height: 1.5,
    wheelBase: 2.78,
    maxSpeed: 40,
    reverseSpeed: 9,
    accel: 11.5,
    brake: 22,
    rolling: 1.4,
    drag: 0.018,
    grip: 8.2,
    steering: 1,
    driftFactor: 1.05,
    mass: 1400,
    maxHealth: 100,
    gearCount: 5,
    engineTone: 1,
    hasLightbar: false,
    hasRoofSign: false,
    stats: { speed: 3, acceleration: 3, handling: 3 },
  },
  viperaRS: {
    id: 'viperaRS',
    profileId: 'sport',
    name: 'Vipera RS',
    classId: 'sport',
    classLabel: 'Sportwagen',
    glb: '/assets/webgta/vehicles/grab3d/1990s-sports-car.glb',
    bodyColor: 0xc41f2b,
    length: 4.42,
    halfWidth: 0.95,
    halfLength: 2.22,
    height: 1.23,
    wheelBase: 2.54,
    maxSpeed: 58,
    reverseSpeed: 10,
    accel: 17.5,
    brake: 27,
    rolling: 1.3,
    drag: 0.014,
    grip: 9.4,
    steering: 1.08,
    driftFactor: 1.12,
    mass: 1250,
    maxHealth: 90,
    gearCount: 6,
    engineTone: 1.28,
    hasLightbar: false,
    hasRoofSign: false,
    stats: { speed: 5, acceleration: 5, handling: 4 },
  },
  bronto440: {
    id: 'bronto440',
    profileId: 'muscle',
    name: 'Bronto 440',
    classId: 'muscle',
    classLabel: 'Muscle Car',
    glb: '/assets/webgta/vehicles/grab3d/muscle-car.glb',
    bodyColor: 0xe0661a,
    length: 4.6,
    halfWidth: 1.0,
    halfLength: 2.3,
    height: 1.22,
    wheelBase: 2.72,
    maxSpeed: 50,
    reverseSpeed: 9,
    accel: 14.5,
    brake: 20,
    rolling: 1.5,
    drag: 0.016,
    grip: 5.8,
    steering: 1.02,
    driftFactor: 1.55,
    mass: 1580,
    maxHealth: 105,
    gearCount: 4,
    engineTone: 0.82,
    hasLightbar: false,
    hasRoofSign: false,
    stats: { speed: 4, acceleration: 4, handling: 2 },
  },
  terraHauler: {
    id: 'terraHauler',
    profileId: 'suv',
    name: 'Terra Hauler',
    classId: 'suv',
    classLabel: 'SUV',
    glb: '/assets/webgta/vehicles/grab3d/1990s-suv.glb',
    bodyColor: 0x2e4a35,
    length: 4.44,
    halfWidth: 0.98,
    halfLength: 2.22,
    height: 1.9,
    wheelBase: 2.6,
    maxSpeed: 38,
    reverseSpeed: 8,
    accel: 9.5,
    brake: 19,
    rolling: 1.6,
    drag: 0.022,
    grip: 9.6,
    steering: 0.9,
    driftFactor: 0.9,
    mass: 2150,
    maxHealth: 140,
    gearCount: 4,
    engineTone: 0.7,
    hasLightbar: false,
    hasRoofSign: false,
    stats: { speed: 2, acceleration: 2, handling: 3 },
  },
  cityCab90: {
    id: 'cityCab90',
    profileId: 'taxi',
    name: 'City Cab 90',
    classId: 'taxi',
    classLabel: 'Taxi',
    glb: '/assets/webgta/vehicles/grab3d/1990s-taxi.glb',
    bodyColor: 0xf2b705,
    length: 4.83,
    halfWidth: 0.99,
    halfLength: 2.4,
    height: 1.75,
    wheelBase: 2.9,
    maxSpeed: 41,
    reverseSpeed: 9,
    accel: 11,
    brake: 21,
    rolling: 1.4,
    drag: 0.018,
    grip: 8.4,
    steering: 1,
    driftFactor: 1.05,
    mass: 1500,
    maxHealth: 110,
    gearCount: 5,
    engineTone: 0.95,
    hasLightbar: false,
    hasRoofSign: true,
    stats: { speed: 3, acceleration: 3, handling: 3 },
  },
  precinct9: {
    id: 'precinct9',
    profileId: 'sedan',
    name: 'Precinct 9',
    classId: 'police',
    classLabel: 'Polizeiauto',
    glb: '/assets/webgta/vehicles/grab3d/1990s-police-car.glb',
    bodyColor: 0x1c2f5e,
    length: 5.08,
    halfWidth: 1.0,
    halfLength: 2.5,
    height: 1.82,
    wheelBase: 2.96,
    maxSpeed: 49,
    reverseSpeed: 9,
    accel: 14,
    brake: 24,
    rolling: 1.4,
    drag: 0.016,
    grip: 8.6,
    steering: 1.02,
    driftFactor: 1.15,
    mass: 1700,
    maxHealth: 130,
    gearCount: 5,
    engineTone: 1.05,
    hasLightbar: true,
    hasRoofSign: false,
    stats: { speed: 4, acceleration: 4, handling: 4 },
  },
};

export const VEHICLE_SPEC_LIST: readonly VehicleSpec[] = Object.values(VEHICLE_SPECS);

/** Reihenfolge für die Vorschau-Szene (Startauto zuerst). */
export const SHOWCASE_VEHICLE_IDS: readonly string[] = [
  'kestrel240',
  'viperaRS',
  'bronto440',
  'terraHauler',
  'cityCab90',
  'precinct9',
];

export const START_VEHICLE_ID = 'kestrel240';

export function getVehicleSpec(id: string): VehicleSpec {
  const spec = VEHICLE_SPECS[id];
  if (!spec) {
    throw new Error(`Unbekanntes Fahrzeug: ${id}`);
  }
  return spec;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Bewegt value mit begrenzter Rate auf target zu (kein Überschwingen). */
export function moveToward(value: number, target: number, maxDelta: number): number {
  if (Math.abs(target - value) <= maxDelta) return target;
  return value + Math.sign(target - value) * maxDelta;
}
