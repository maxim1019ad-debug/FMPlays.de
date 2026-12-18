/**
 * Fahrzeugklassen für Web GTA: 14 Profile mit eigenen Fahrwerten (ohne Three/DOM, testbar).
 * Die Spec eines Fahrzeugs liefert die Basiswerte; das Klassenprofil gewichtet sie
 * (Leistung, Spitze, Grip, Federung, Bremsen, Lenkung, Sound-Tonhöhe).
 */

export type VehicleProfileId =
  | 'compact'
  | 'sedan'
  | 'wagon'
  | 'coupe'
  | 'sport'
  | 'hyper'
  | 'classic'
  | 'muscle'
  | 'suv'
  | 'offroad'
  | 'pickup'
  | 'van'
  | 'taxi'
  | 'stretch';

export interface VehicleClassProfile {
  id: VehicleProfileId;
  label: string;
  /** Leergewicht in kg (auch für NPC-Fahrzeuge). */
  mass: number;
  /** Faktor auf die Motorbeschleunigung. */
  powerMul: number;
  /** Faktor auf die Höchstgeschwindigkeit. */
  topSpeedMul: number;
  /** Faktor auf den Quergrip (kleiner = rutschiger). */
  gripMul: number;
  /** Federungskomfort 0.7 (hart) .. 1.3 (weich); dämpft Bordstein-Stöße. */
  suspension: number;
  /** Faktor auf die Bremskraft. */
  brakeMul: number;
  /** Faktor auf Lenkwinkel und Einlenkverhalten. */
  steerMul: number;
  /** Tonhöhe des Motorsounds (1 = neutral). */
  engineTone: number;
  /** Anzahl Gänge des Automatikgetriebes. */
  gearCount: number;
  /** Faktor auf das Ausbrechen (Drift). */
  driftFactor: number;
  /** Zusatzgrip auf Schotter/Sand/Gras (Offroader stark, Sportwagen schwach). */
  offRoadGrip: number;
  description: string;
}

export const VEHICLE_CLASS_PROFILES: Readonly<Record<VehicleProfileId, VehicleClassProfile>> = {
  compact: {
    id: 'compact',
    label: 'Kompakt',
    mass: 1050,
    powerMul: 0.82,
    topSpeedMul: 0.86,
    gripMul: 1.06,
    suspension: 0.95,
    brakeMul: 0.95,
    steerMul: 1.12,
    engineTone: 1.15,
    gearCount: 5,
    driftFactor: 0.95,
    offRoadGrip: 1.05,
    description: 'Leicht und wendig, mäßige Leistung',
  },
  sedan: {
    id: 'sedan',
    label: 'Limousine',
    mass: 1400,
    powerMul: 1,
    topSpeedMul: 1,
    gripMul: 1.02,
    suspension: 1,
    brakeMul: 1,
    steerMul: 1,
    engineTone: 1,
    gearCount: 5,
    driftFactor: 1,
    offRoadGrip: 1,
    description: 'Allrounder, ausgewogen',
  },
  wagon: {
    id: 'wagon',
    label: 'Kombi',
    mass: 1550,
    powerMul: 0.94,
    topSpeedMul: 0.96,
    gripMul: 1,
    suspension: 0.95,
    brakeMul: 1.02,
    steerMul: 0.97,
    engineTone: 0.98,
    gearCount: 5,
    driftFactor: 1.02,
    offRoadGrip: 1.05,
    description: 'Schwerer Familienwagen, gutmütig',
  },
  coupe: {
    id: 'coupe',
    label: 'Coupé',
    mass: 1350,
    powerMul: 1.08,
    topSpeedMul: 1.08,
    gripMul: 0.97,
    suspension: 0.9,
    brakeMul: 1.08,
    steerMul: 1.04,
    engineTone: 1.08,
    gearCount: 6,
    driftFactor: 1.15,
    offRoadGrip: 0.95,
    description: 'Sportlich straff, leichtfüßig',
  },
  sport: {
    id: 'sport',
    label: 'Sport',
    mass: 1250,
    powerMul: 1.18,
    topSpeedMul: 1.2,
    gripMul: 0.92,
    suspension: 0.82,
    brakeMul: 1.15,
    steerMul: 1.08,
    engineTone: 1.25,
    gearCount: 6,
    driftFactor: 1.25,
    offRoadGrip: 0.9,
    description: 'Schnell und direkt, Heck bricht leichter aus',
  },
  hyper: {
    id: 'hyper',
    label: 'Hyper',
    mass: 1150,
    powerMul: 1.35,
    topSpeedMul: 1.38,
    gripMul: 0.86,
    suspension: 0.78,
    brakeMul: 1.22,
    steerMul: 1.12,
    engineTone: 1.45,
    gearCount: 7,
    driftFactor: 1.35,
    offRoadGrip: 0.85,
    description: 'Extrem schnell, sehr rutschig auf nasser oder loser Fahrbahn',
  },
  classic: {
    id: 'classic',
    label: 'Klassiker',
    mass: 1200,
    powerMul: 0.85,
    topSpeedMul: 0.84,
    gripMul: 0.88,
    suspension: 0.7,
    brakeMul: 0.9,
    steerMul: 0.9,
    engineTone: 0.85,
    gearCount: 4,
    driftFactor: 1.2,
    offRoadGrip: 0.9,
    description: 'Weiches Fahrwerk, altmodische Bremsen, kerniger Sound',
  },
  muscle: {
    id: 'muscle',
    label: 'Muscle',
    mass: 1600,
    powerMul: 1.12,
    topSpeedMul: 1.05,
    gripMul: 0.9,
    suspension: 0.85,
    brakeMul: 0.95,
    steerMul: 0.96,
    engineTone: 0.8,
    gearCount: 4,
    driftFactor: 1.5,
    offRoadGrip: 0.9,
    description: 'Viel Drehmoment, tiefes Brummen, driftfreudig',
  },
  suv: {
    id: 'suv',
    label: 'SUV',
    mass: 2150,
    powerMul: 0.88,
    topSpeedMul: 0.88,
    gripMul: 1,
    suspension: 1.15,
    brakeMul: 1,
    steerMul: 0.92,
    engineTone: 0.72,
    gearCount: 5,
    driftFactor: 0.92,
    offRoadGrip: 1.15,
    description: 'Hoch und schwer, komfortabel auf losem Boden',
  },
  offroad: {
    id: 'offroad',
    label: 'Offroad',
    mass: 2300,
    powerMul: 0.85,
    topSpeedMul: 0.84,
    gripMul: 1.02,
    suspension: 1.3,
    brakeMul: 1.05,
    steerMul: 0.95,
    engineTone: 0.68,
    gearCount: 5,
    driftFactor: 1,
    offRoadGrip: 1.55,
    description: 'Stark auf Schotter, Sand und Gras, lange Federwege',
  },
  pickup: {
    id: 'pickup',
    label: 'Pickup',
    mass: 1950,
    powerMul: 0.9,
    topSpeedMul: 0.9,
    gripMul: 0.97,
    suspension: 1.1,
    brakeMul: 0.98,
    steerMul: 0.92,
    engineTone: 0.75,
    gearCount: 5,
    driftFactor: 1.05,
    offRoadGrip: 1.3,
    description: 'Nutzfahrzeug mit Heckantrieb, gut auf Schotter',
  },
  van: {
    id: 'van',
    label: 'Van',
    mass: 2200,
    powerMul: 0.78,
    topSpeedMul: 0.8,
    gripMul: 0.96,
    suspension: 1.2,
    brakeMul: 0.92,
    steerMul: 0.85,
    engineTone: 0.78,
    gearCount: 4,
    driftFactor: 0.9,
    offRoadGrip: 1.05,
    description: 'Schwer und träge, lange Bremswege',
  },
  taxi: {
    id: 'taxi',
    label: 'Taxi',
    mass: 1500,
    powerMul: 0.96,
    topSpeedMul: 0.95,
    gripMul: 1.02,
    suspension: 0.95,
    brakeMul: 1.04,
    steerMul: 1,
    engineTone: 0.95,
    gearCount: 5,
    driftFactor: 1.02,
    offRoadGrip: 1,
    description: 'Zäher Stadtwagen mit guten Bremsen',
  },
  stretch: {
    id: 'stretch',
    label: 'Stretch-Limousine',
    mass: 2600,
    powerMul: 0.72,
    topSpeedMul: 0.78,
    gripMul: 0.9,
    suspension: 1.25,
    brakeMul: 1,
    steerMul: 0.78,
    engineTone: 0.72,
    gearCount: 5,
    driftFactor: 1.05,
    offRoadGrip: 0.95,
    description: 'Sehr lang, sehr schwer, gemütlich und träge',
  },
};

export const VEHICLE_PROFILE_IDS: readonly VehicleProfileId[] = Object.keys(
  VEHICLE_CLASS_PROFILES,
) as VehicleProfileId[];

export function getVehicleProfile(id: VehicleProfileId): VehicleClassProfile {
  return VEHICLE_CLASS_PROFILES[id] ?? VEHICLE_CLASS_PROFILES.sedan;
}

export function isVehicleProfileId(value: unknown): value is VehicleProfileId {
  return typeof value === 'string' && value in VEHICLE_CLASS_PROFILES;
}

/** Fahrzeug-Spec-Teil, der für die Einordnung gebraucht wird. */
export interface ProfileSubject {
  id?: string;
  classId?: string;
  profileId?: VehicleProfileId;
}

const SPEC_ID_FALLBACK: Readonly<Record<string, VehicleProfileId>> = {
  kestrel240: 'sedan',
  viperaRS: 'sport',
  bronto440: 'muscle',
  terraHauler: 'suv',
  cityCab90: 'taxi',
  precinct9: 'sedan',
  neonVan: 'van',
};

const CLASS_ID_FALLBACK: Readonly<Record<string, VehicleProfileId>> = {
  compact: 'compact',
  sedan: 'sedan',
  wagon: 'wagon',
  coupe: 'coupe',
  sport: 'sport',
  hyper: 'hyper',
  classic: 'classic',
  muscle: 'muscle',
  suv: 'suv',
  offroad: 'offroad',
  pickup: 'pickup',
  van: 'van',
  taxi: 'taxi',
  stretch: 'stretch',
  police: 'sedan',
};

/** Ordnet jedes Fahrzeug einem Klassenprofil zu ( explizit, sonst über ID/Klasse, sonst Limousine). */
export function resolveVehicleProfile(subject: ProfileSubject): VehicleClassProfile {
  if (subject.profileId && subject.profileId in VEHICLE_CLASS_PROFILES) {
    return VEHICLE_CLASS_PROFILES[subject.profileId];
  }
  if (subject.id && SPEC_ID_FALLBACK[subject.id]) {
    return VEHICLE_CLASS_PROFILES[SPEC_ID_FALLBACK[subject.id]!];
  }
  if (subject.classId && CLASS_ID_FALLBACK[subject.classId]) {
    return VEHICLE_CLASS_PROFILES[CLASS_ID_FALLBACK[subject.classId]!];
  }
  return VEHICLE_CLASS_PROFILES.sedan;
}

/** Klassenprofil für eine NPC-Verkehrsart. */
export function profileForTrafficKind(kind: string): VehicleClassProfile {
  switch (kind) {
    case 'sedan':
      return VEHICLE_CLASS_PROFILES.sedan;
    case 'taxi':
      return VEHICLE_CLASS_PROFILES.taxi;
    case 'suv':
      return VEHICLE_CLASS_PROFILES.suv;
    case 'sport':
      return VEHICLE_CLASS_PROFILES.sport;
    case 'van':
      return VEHICLE_CLASS_PROFILES.van;
    case 'truck':
      return VEHICLE_CLASS_PROFILES.pickup;
    default:
      return VEHICLE_CLASS_PROFILES.sedan;
  }
}
