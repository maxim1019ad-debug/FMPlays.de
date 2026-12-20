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
  | 'stretch'
  | 'superbike'
  | 'chopper'
  | 'enduro'
  | 'scooter'
  | 'bicycle'
  | 'lkw'
  | 'semi'
  | 'bus'
  | 'coach'
  | 'garbage'
  | 'dump'
  | 'tractor'
  | 'forklift'
  | 'wheelLoader'
  | 'sweeper'
  | 'lightbike'
  | 'tank'
  | 'trailer'
  | 'train';

export type VehicleFamily = 'car' | 'bike' | 'bicycle' | 'truck' | 'bus' | 'construction' | 'trailer' | 'train';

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
  /** Grobe Fahrzeugfamilie für Sound/Physik/Rig (Standard: Auto). */
  family?: VehicleFamily;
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
  superbike: {
    id: 'superbike',
    label: 'Superbike',
    mass: 220,
    powerMul: 1.25,
    topSpeedMul: 1.08,
    gripMul: 1.02,
    suspension: 0.78,
    brakeMul: 1.3,
    steerMul: 1.05,
    engineTone: 1.75,
    gearCount: 6,
    driftFactor: 1.0,
    offRoadGrip: 0.8,
    description: 'Sehr leicht, extrem schneller Antritt, kippt in Kurven',
    family: 'bike',
  },
  chopper: {
    id: 'chopper',
    label: 'Chopper',
    mass: 290,
    powerMul: 1.05,
    topSpeedMul: 1.0,
    gripMul: 0.95,
    suspension: 0.85,
    brakeMul: 0.95,
    steerMul: 0.85,
    engineTone: 1.05,
    gearCount: 5,
    driftFactor: 1.1,
    offRoadGrip: 0.8,
    description: 'Langer Radstand, tiefes Brummen, gemütlich',
    family: 'bike',
  },
  enduro: {
    id: 'enduro',
    label: 'Enduro',
    mass: 160,
    powerMul: 1.1,
    topSpeedMul: 0.92,
    gripMul: 1.05,
    suspension: 1.35,
    brakeMul: 1.05,
    steerMul: 1.12,
    engineTone: 1.4,
    gearCount: 5,
    driftFactor: 1.15,
    offRoadGrip: 1.7,
    description: 'Leicht, hohe Federung, stark auf Schotter und Sand',
    family: 'bike',
  },
  scooter: {
    id: 'scooter',
    label: 'Roller',
    mass: 125,
    powerMul: 0.75,
    topSpeedMul: 0.72,
    gripMul: 1.08,
    suspension: 0.95,
    brakeMul: 0.95,
    steerMul: 1.25,
    engineTone: 1.85,
    gearCount: 1,
    driftFactor: 0.85,
    offRoadGrip: 0.85,
    description: 'Wendig für die Stadt, geringe Spitze',
    family: 'bike',
  },
  bicycle: {
    id: 'bicycle',
    label: 'Fahrrad',
    mass: 95,
    powerMul: 0.55,
    topSpeedMul: 0.5,
    gripMul: 1.1,
    suspension: 0.7,
    brakeMul: 0.8,
    steerMul: 1.3,
    engineTone: 1,
    gearCount: 1,
    driftFactor: 0.7,
    offRoadGrip: 1.1,
    description: 'Leise und schmal, Antrieb nur mit Tritt-Ausdauer',
    family: 'bicycle',
  },
  lkw: {
    id: 'lkw',
    label: 'Kasten-LKW',
    mass: 6500,
    powerMul: 0.72,
    topSpeedMul: 0.8,
    gripMul: 0.85,
    suspension: 1.15,
    brakeMul: 0.8,
    steerMul: 0.72,
    engineTone: 0.55,
    gearCount: 5,
    driftFactor: 0.65,
    offRoadGrip: 0.9,
    description: 'Schwerer Kastenwagen, träge aber robust',
    family: 'truck',
  },
  semi: {
    id: 'semi',
    label: 'Sattelzug',
    mass: 9000,
    powerMul: 0.62,
    topSpeedMul: 0.68,
    gripMul: 0.78,
    suspension: 1.05,
    brakeMul: 0.72,
    steerMul: 0.62,
    engineTone: 0.5,
    gearCount: 6,
    driftFactor: 0.5,
    offRoadGrip: 0.7,
    description: 'Schwerster LKW mit Auflieger, sehr langer Bremsweg',
    family: 'truck',
  },
  bus: {
    id: 'bus',
    label: 'Stadtbus',
    mass: 11000,
    powerMul: 0.68,
    topSpeedMul: 0.72,
    gripMul: 0.85,
    suspension: 1.1,
    brakeMul: 0.85,
    steerMul: 0.7,
    engineTone: 0.5,
    gearCount: 5,
    driftFactor: 0.6,
    offRoadGrip: 0.75,
    description: 'Viele Plätze, Türen für Fahrgäste, gemächliches Tempo',
    family: 'bus',
  },
  coach: {
    id: 'coach',
    label: 'Reisebus',
    mass: 13000,
    powerMul: 0.76,
    topSpeedMul: 0.8,
    gripMul: 0.84,
    suspension: 1.2,
    brakeMul: 0.88,
    steerMul: 0.68,
    engineTone: 0.48,
    gearCount: 6,
    driftFactor: 0.6,
    offRoadGrip: 0.72,
    description: 'Doppeldecker mit noch mehr Plätzen und Türen',
    family: 'bus',
  },
  garbage: {
    id: 'garbage',
    label: 'Müllwagen',
    mass: 12000,
    powerMul: 0.62,
    topSpeedMul: 0.66,
    gripMul: 0.82,
    suspension: 1.1,
    brakeMul: 0.78,
    steerMul: 0.66,
    engineTone: 0.52,
    gearCount: 4,
    driftFactor: 0.55,
    offRoadGrip: 0.8,
    description: 'Sehr schwer, langsam, für Entsorgung gebaut',
    family: 'truck',
  },
  dump: {
    id: 'dump',
    label: 'Kipplaster',
    mass: 10000,
    powerMul: 0.68,
    topSpeedMul: 0.7,
    gripMul: 0.84,
    suspension: 1.15,
    brakeMul: 0.8,
    steerMul: 0.68,
    engineTone: 0.52,
    gearCount: 5,
    driftFactor: 0.6,
    offRoadGrip: 0.95,
    description: 'Baustellen-LKW mit kippbarer Mulde',
    family: 'truck',
  },
  tractor: {
    id: 'tractor',
    label: 'Traktor',
    mass: 4500,
    powerMul: 0.85,
    topSpeedMul: 0.55,
    gripMul: 0.95,
    suspension: 1.35,
    brakeMul: 0.85,
    steerMul: 1.15,
    engineTone: 0.65,
    gearCount: 4,
    driftFactor: 0.7,
    offRoadGrip: 1.7,
    description: 'Langsam, stark auf Feld und Schotter, wendig',
    family: 'construction',
  },
  forklift: {
    id: 'forklift',
    label: 'Gabelstapler',
    mass: 3200,
    powerMul: 0.72,
    topSpeedMul: 0.42,
    gripMul: 1.0,
    suspension: 0.85,
    brakeMul: 1.05,
    steerMul: 1.4,
    engineTone: 0.8,
    gearCount: 2,
    driftFactor: 0.7,
    offRoadGrip: 1.0,
    description: 'Klein und extrem wendig, Gabel heben und senken',
    family: 'construction',
  },
  wheelLoader: {
    id: 'wheelLoader',
    label: 'Radlader',
    mass: 8500,
    powerMul: 0.72,
    topSpeedMul: 0.55,
    gripMul: 0.95,
    suspension: 1.15,
    brakeMul: 0.85,
    steerMul: 1.05,
    engineTone: 0.62,
    gearCount: 3,
    driftFactor: 0.55,
    offRoadGrip: 1.35,
    description: 'Langsam und stark, Schaufel hebt Autos und Kisten',
    family: 'construction',
  },
  sweeper: {
    id: 'sweeper',
    label: 'Kehrmaschine',
    mass: 5600,
    powerMul: 0.72,
    topSpeedMul: 0.58,
    gripMul: 0.95,
    suspension: 1.2,
    brakeMul: 0.9,
    steerMul: 1.1,
    engineTone: 0.64,
    gearCount: 4,
    driftFactor: 0.65,
    offRoadGrip: 1.05,
    description: 'Langsam, wendig und robust für die Straßenreinigung',
    family: 'truck',
  },
  lightbike: {
    id: 'lightbike',
    label: 'Leichtkraftrad',
    mass: 150,
    powerMul: 0.9,
    topSpeedMul: 0.82,
    gripMul: 1.05,
    suspension: 0.95,
    brakeMul: 1.05,
    steerMul: 1.14,
    engineTone: 1.5,
    gearCount: 5,
    driftFactor: 1,
    offRoadGrip: 0.9,
    description: 'Leicht und handlich für die Stadt, moderate Leistung',
    family: 'bike',
  },
  trailer: {
    id: 'trailer',
    label: 'Auflieger',
    mass: 7000,
    powerMul: 0,
    topSpeedMul: 0.01,
    gripMul: 1,
    suspension: 1.1,
    brakeMul: 1,
    steerMul: 0.1,
    engineTone: 0.5,
    gearCount: 1,
    driftFactor: 0.3,
    offRoadGrip: 0.6,
    description: 'Wird vom Sattelzug gezogen',
    family: 'trailer',
  },
  tank: {
    id: 'tank',
    label: 'Kampfpanzer',
    mass: 52000,
    powerMul: 0.52,
    topSpeedMul: 0.5,
    gripMul: 0.98,
    suspension: 0.78,
    brakeMul: 0.9,
    steerMul: 0.72,
    engineTone: 0.42,
    gearCount: 3,
    driftFactor: 0.3,
    offRoadGrip: 1.35,
    description: 'Sehr schwer und langsam, Kettenantrieb, kaum aufzuhalten',
    family: 'truck',
  },
  train: {
    id: 'train',
    label: 'U-Bahn',
    mass: 30000,
    powerMul: 0.9,
    topSpeedMul: 1.0,
    gripMul: 1.2,
    suspension: 1,
    brakeMul: 1,
    steerMul: 0.3,
    engineTone: 0.45,
    gearCount: 1,
    driftFactor: 0.2,
    offRoadGrip: 1,
    description: 'Fährt auf der Schiene entlang der Stadt, hält an Stationen',
    family: 'train',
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
  falkeGP: 'superbike',
  roadRebel: 'chopper',
  trailHog: 'enduro',
  cityRoller: 'scooter',
  stadtrad: 'bicycle',
  kastenLkw: 'lkw',
  sattelzug: 'semi',
  semiTrailer: 'trailer',
  stadtbus: 'bus',
  reisebus: 'coach',
  pickup90: 'pickup',
  muellwagen: 'garbage',
  kipplaster: 'dump',
  traktor: 'tractor',
  gabelstapler: 'forklift',
  radlader: 'wheelLoader',
  ubahn: 'train',
  rhino: 'tank',
  wolf: 'offroad',
  mule: 'lkw',
  piratGT: 'sport',
  ranger250: 'pickup',
  kurier300: 'van',
  cityliner: 'bus',
  hornet750: 'superbike',
  flitzer130: 'compact',
  fernweh240: 'wagon',
  kompass280: 'pickup',
  nomade300: 'van',
  kolibri45: 'bus',
  kometRS: 'sport',
  phantomX: 'hyper',
  vulkan460: 'muscle',
  rabe600: 'superbike',
  sandfloh400: 'offroad',
  kleintransporter: 'van',
  pritsche250: 'pickup',
  kehrmaschine: 'sweeper',
  funkTaxi: 'taxi',
  leichtkraft125: 'lightbike',
  donner850: 'superbike',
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
  quad: 'offroad',
  van: 'van',
  taxi: 'taxi',
  stretch: 'stretch',
  police: 'sedan',
  bike: 'superbike',
  bicycle: 'bicycle',
  truck: 'lkw',
  semi: 'semi',
  bus: 'bus',
  coach: 'coach',
  construction: 'tractor',
  forklift: 'forklift',
  military: 'offroad',
  train: 'train',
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
      return VEHICLE_CLASS_PROFILES.lkw;
    case 'pickup':
      return VEHICLE_CLASS_PROFILES.pickup;
    case 'boxtruck':
      return VEHICLE_CLASS_PROFILES.lkw;
    case 'bus':
      return VEHICLE_CLASS_PROFILES.bus;
    case 'coach':
      return VEHICLE_CLASS_PROFILES.coach;
    case 'garbage':
      return VEHICLE_CLASS_PROFILES.garbage;
    case 'tipper':
      return VEHICLE_CLASS_PROFILES.dump;
    case 'tractor':
      return VEHICLE_CLASS_PROFILES.tractor;
    case 'coupe':
      return VEHICLE_CLASS_PROFILES.sport;
    case 'minibus':
      return VEHICLE_CLASS_PROFILES.bus;
    case 'delivery':
      return VEHICLE_CLASS_PROFILES.van;
    case 'citycar':
      return VEHICLE_CLASS_PROFILES.compact;
    case 'estate':
      return VEHICLE_CLASS_PROFILES.wagon;
    case 'offroadPickup':
      return VEHICLE_CLASS_PROFILES.pickup;
    case 'camperVan':
      return VEHICLE_CLASS_PROFILES.van;
    case 'midibus':
      return VEHICLE_CLASS_PROFILES.bus;
    case 'trackSport':
      return VEHICLE_CLASS_PROFILES.sport;
    case 'superSport':
      return VEHICLE_CLASS_PROFILES.hyper;
    case 'muscleGT':
      return VEHICLE_CLASS_PROFILES.muscle;
    case 'motorcycle':
      return VEHICLE_CLASS_PROFILES.superbike;
    case 'quad':
      return VEHICLE_CLASS_PROFILES.offroad;
    case 'transporter':
      return VEHICLE_CLASS_PROFILES.van;
    case 'pickupCargo':
      return VEHICLE_CLASS_PROFILES.pickup;
    case 'sweeper':
      return VEHICLE_CLASS_PROFILES.sweeper;
    case 'taxiSign':
      return VEHICLE_CLASS_PROFILES.taxi;
    case 'lightBike':
      return VEHICLE_CLASS_PROFILES.lightbike;
    case 'tourer':
      return VEHICLE_CLASS_PROFILES.superbike;
    default:
      return VEHICLE_CLASS_PROFILES.sedan;
  }
}
