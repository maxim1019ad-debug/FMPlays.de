import { VOLLGAS_ASSET_BASE } from '../shared/constants.ts';
import type { TireConfig } from './tires.ts';

export type VehicleId = 'rally' | 'coupe90' | 'motorcycle';
export type VehicleKind = 'car' | 'motorcycle';
export type MoodId = 'day' | 'evening';

export interface VehicleSpec {
  id: VehicleId;
  /** Eigener Name, kein echtes Fabrikat. */
  name: string;
  kind: VehicleKind;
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
}

export const VEHICLES: VehicleSpec[] = [
  {
    id: 'rally',
    name: 'Gipfel RS',
    kind: 'car',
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
    id: 'coupe90',
    name: 'Keil 90',
    kind: 'car',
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
    id: 'motorcycle',
    name: 'Café 650',
    kind: 'motorcycle',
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
];

export const VEHICLE_IDS: VehicleId[] = VEHICLES.map((v) => v.id);
export const DEFAULT_VEHICLE_ID: VehicleId = 'rally';

export function getVehicle(id: VehicleId): VehicleSpec {
  return VEHICLES.find((v) => v.id === id) ?? VEHICLES[0]!;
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
  return raw === 'day' || raw === 'evening' ? raw : fallback;
}

export function vehicleModelUrl(spec: VehicleSpec): string {
  return `${VOLLGAS_ASSET_BASE}/models/${spec.modelFile}`;
}
