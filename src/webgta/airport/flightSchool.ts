/**
 * Flugschule, Flugaufträge, Ring-Herausforderungen, Flugzeug-Shop und Tower-Funk
 * (reine Daten/Logik, ohne Three/DOM, testbar).
 *
 * Der Fortschritt liegt additiv im Save unter `airport` (alte Stände laden weiter).
 */
import { AIRCRAFT_SPECS, type AircraftId } from '../airwater/airwaterData';

export type FlightLessonId = 'platzrunde' | 'rundflug' | 'frachtflug' | 'notlandung';
export type FlightChallengeId = 'stadt' | 'kueste' | 'see';
export type PlaneShopId = 'skylark' | 'moewe';

export interface FlightRing {
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Lande-Ziel: zählt nur, wenn das Flugzeug am Boden bzw. auf dem Wasser aufgesetzt hat. */
  land?: boolean;
}

export type AircraftRequirement = 'any' | 'water';

export interface FlightLessonDef {
  id: FlightLessonId;
  title: string;
  description: string;
  reward: number;
  timeLimitSec: number;
  aircraft: AircraftRequirement;
  rings: readonly FlightRing[];
}

export interface FlightChallengeDef {
  id: FlightChallengeId;
  title: string;
  description: string;
  reward: number;
  timeLimitSec: number;
  aircraft: AircraftRequirement;
  rings: readonly FlightRing[];
}

export const FLIGHT_LESSONS: readonly FlightLessonDef[] = [
  {
    id: 'platzrunde',
    title: 'Platzrunde',
    description: 'Starte auf der Bahn 09/27 und fliege die vier Ringe rund um den Flughafen ab.',
    reward: 450,
    timeLimitSec: 150,
    aircraft: 'any',
    rings: [
      { x: 960, y: 30, z: 651, radius: 26 },
      { x: 1065, y: 44, z: 596, radius: 26 },
      { x: 990, y: 42, z: 520, radius: 26 },
      { x: 878, y: 34, z: 590, radius: 26 },
      { x: 930, y: 26, z: 648, radius: 24 },
    ],
  },
  {
    id: 'rundflug',
    title: 'Rundflug über Stadt und Dorf',
    description: 'Fliege von Neon Bay Regional über die Skyline und das Dorf Kiefernbrunn und zurück.',
    reward: 750,
    timeLimitSec: 240,
    aircraft: 'any',
    rings: [
      { x: 780, y: 60, z: 500, radius: 30 },
      { x: 300, y: 78, z: 300, radius: 32 },
      { x: 0, y: 86, z: 0, radius: 34 },
      { x: -520, y: 70, z: -300, radius: 32 },
      { x: -980, y: 58, z: -430, radius: 30 },
      { x: -1200, y: 46, z: -250, radius: 30 },
      { x: -700, y: 60, z: 260, radius: 32 },
      { x: 400, y: 70, z: 560, radius: 32 },
    ],
  },
  {
    id: 'frachtflug',
    title: 'Frachtflug zum Kiefernsee',
    description: 'Bring die Fracht mit der Möwe (Wasserflugzeug) zum Kiefernsee und lande auf dem Wasser.',
    reward: 900,
    timeLimitSec: 240,
    aircraft: 'water',
    rings: [
      { x: 800, y: 40, z: 560, radius: 28 },
      { x: 200, y: 70, z: 200, radius: 32 },
      { x: -500, y: 60, z: -100, radius: 32 },
      { x: -1050, y: 40, z: -250, radius: 30 },
      { x: -1250, y: 0.6, z: -250, radius: 44, land: true },
    ],
  },
  {
    id: 'notlandung',
    title: 'Notlande-Übung',
    description: 'Sinkflug über den Rollweg und saubere Landung auf der Bahn 09/27.',
    reward: 600,
    timeLimitSec: 150,
    aircraft: 'any',
    rings: [
      { x: 1010, y: 24, z: 651, radius: 28 },
      { x: 1080, y: 10, z: 651, radius: 26 },
      { x: 1118, y: 1.2, z: 651, radius: 36, land: true },
    ],
  },
];

export const FLIGHT_CHALLENGES: readonly FlightChallengeDef[] = [
  {
    id: 'stadt',
    title: 'Stadtrunde',
    description: 'Sechs Ringe über den Dächern von Neon Bay – schnell und tief.',
    reward: 500,
    timeLimitSec: 130,
    aircraft: 'any',
    rings: [
      { x: 800, y: 55, z: 540, radius: 30 },
      { x: 420, y: 75, z: 260, radius: 32 },
      { x: 0, y: 85, z: -120, radius: 34 },
      { x: -360, y: 75, z: 180, radius: 32 },
      { x: 60, y: 70, z: 560, radius: 32 },
      { x: 720, y: 50, z: 600, radius: 30 },
    ],
  },
  {
    id: 'kueste',
    title: 'Küstenflug',
    description: 'Sechs Ringe an der Lagunenküste entlang bis zur Westküste.',
    reward: 550,
    timeLimitSec: 130,
    aircraft: 'any',
    rings: [
      { x: 700, y: 40, z: 640, radius: 30 },
      { x: 400, y: 44, z: 688, radius: 30 },
      { x: 100, y: 40, z: 690, radius: 30 },
      { x: -250, y: 44, z: 688, radius: 30 },
      { x: -560, y: 50, z: 620, radius: 30 },
      { x: -720, y: 60, z: 420, radius: 32 },
    ],
  },
  {
    id: 'see',
    title: 'Seenflug',
    description: 'Acht Ringe quer über die Stadt zum Kiefernsee und zurück.',
    reward: 650,
    timeLimitSec: 160,
    aircraft: 'any',
    rings: [
      { x: 700, y: 48, z: 520, radius: 30 },
      { x: 200, y: 64, z: 200, radius: 32 },
      { x: -450, y: 60, z: -80, radius: 32 },
      { x: -1000, y: 48, z: -240, radius: 30 },
      { x: -1250, y: 26, z: -250, radius: 32 },
      { x: -900, y: 40, z: -450, radius: 30 },
      { x: -300, y: 55, z: -350, radius: 32 },
      { x: 500, y: 55, z: 80, radius: 34 },
    ],
  },
];

export const FLIGHT_LESSON_BY_ID: Readonly<Record<FlightLessonId, FlightLessonDef>> = Object.fromEntries(
  FLIGHT_LESSONS.map((def) => [def.id, def]),
) as Record<FlightLessonId, FlightLessonDef>;

export const FLIGHT_CHALLENGE_BY_ID: Readonly<Record<FlightChallengeId, FlightChallengeDef>> = Object.fromEntries(
  FLIGHT_CHALLENGES.map((def) => [def.id, def]),
) as Record<FlightChallengeId, FlightChallengeDef>;

/* ------------------------------------------------------------------ Flugzeuge im Hangar */

export interface PlaneOffer {
  id: PlaneShopId;
  specId: AircraftId;
  name: string;
  classLabel: string;
  price: number;
  detail: string;
}

export const PLANE_OFFERS: readonly PlaneOffer[] = [
  {
    id: 'skylark',
    specId: 'skylark',
    name: 'Skylark',
    classLabel: 'Propellerflugzeug · 2 Sitze',
    price: 25000,
    detail: 'Wendiger 2-Sitzer für Platzrunden und Rundflüge. Startet auf der Bahn 09/27.',
  },
  {
    id: 'moewe',
    specId: 'moewe',
    name: 'Möwe',
    classLabel: 'Pontonflugzeug',
    price: 32000,
    detail: 'Wasserflugzeug mit zwei Schwimmern. Startet und landet auch auf dem Kiefernsee.',
  },
];

export const PLANE_OFFER_BY_ID: Readonly<Record<PlaneShopId, PlaneOffer>> = Object.fromEntries(
  PLANE_OFFERS.map((offer) => [offer.id, offer]),
) as Record<PlaneShopId, PlaneOffer>;

/** Rabatt auf Flugzeuge, sobald die Platzrunde geschafft ist (10 %). */
export const FLIGHT_SCHOOL_DISCOUNT = 0.1;
export const DISCOUNT_LESSON: FlightLessonId = 'platzrunde';

export function isPlaneOfferId(value: unknown): value is PlaneShopId {
  return typeof value === 'string' && value in PLANE_OFFER_BY_ID;
}

export function isFlightLessonId(value: unknown): value is FlightLessonId {
  return typeof value === 'string' && value in FLIGHT_LESSON_BY_ID;
}

export function isFlightChallengeId(value: unknown): value is FlightChallengeId {
  return typeof value === 'string' && value in FLIGHT_CHALLENGE_BY_ID;
}

/* ------------------------------------------------------------------ Save (additiv) */

export interface AirportSave {
  /** Gekaufte Flugzeuge (Skylark, Möwe). */
  ownedPlanes: PlaneShopId[];
  /** Abgeschlossene Flugstunden. */
  lessonsDone: FlightLessonId[];
  /** Abgeschlossene Ring-Herausforderungen. */
  challengesDone: FlightChallengeId[];
  /** Bestzeiten der Herausforderungen in Sekunden (nur gültige Zeiten > 0). */
  challengeBest: Record<string, number>;
}

export function createDefaultAirportSave(): AirportSave {
  return { ownedPlanes: [], lessonsDone: [], challengesDone: [], challengeBest: {} };
}

function cleanList<T extends string>(raw: unknown, isKnown: (value: unknown) => value is T, max: number): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  for (const item of raw) {
    if (isKnown(item) && !out.includes(item)) out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

export function sanitizeAirportSave(raw: unknown): AirportSave {
  const base = createDefaultAirportSave();
  if (!raw || typeof raw !== 'object') return base;
  const rec = raw as Record<string, unknown>;
  const challengeBest: Record<string, number> = {};
  if (rec.challengeBest && typeof rec.challengeBest === 'object') {
    for (const [key, value] of Object.entries(rec.challengeBest as Record<string, unknown>)) {
      if (isFlightChallengeId(key) && typeof value === 'number' && Number.isFinite(value) && value > 0) {
        challengeBest[key] = Math.round(value * 100) / 100;
      }
    }
  }
  return {
    ownedPlanes: cleanList(rec.ownedPlanes, isPlaneOfferId, PLANE_OFFERS.length),
    lessonsDone: cleanList(rec.lessonsDone, isFlightLessonId, FLIGHT_LESSONS.length),
    challengesDone: cleanList(rec.challengesDone, isFlightChallengeId, FLIGHT_CHALLENGES.length),
    challengeBest,
  };
}

/** Preis eines Flugzeugs (mit 10 % Rabatt nach der Platzrunde). */
export function planePrice(id: PlaneShopId, save: AirportSave): number {
  const offer = PLANE_OFFER_BY_ID[id];
  const discount = save.lessonsDone.includes(DISCOUNT_LESSON) ? FLIGHT_SCHOOL_DISCOUNT : 0;
  return Math.round(offer.price * (1 - discount));
}

export type PlaneBuyResult =
  | { ok: true; price: number; save: AirportSave; message: string }
  | { ok: false; message: string };

/** Prüft einen Flugzeugkauf (Geld, Besitz) und liefert den neuen Save-Stand (rein). */
export function evaluatePlanePurchase(id: PlaneShopId, cash: number, save: AirportSave): PlaneBuyResult {
  const offer = PLANE_OFFER_BY_ID[id];
  if (save.ownedPlanes.includes(id)) return { ok: false, message: `${offer.name} ist schon im Hangar.` };
  const price = planePrice(id, save);
  if (!Number.isFinite(cash) || cash < price) {
    return { ok: false, message: `Zu wenig Geld für ${offer.name} (${price} $ nötig).` };
  }
  const next: AirportSave = { ...save, ownedPlanes: [...save.ownedPlanes, id] };
  return {
    ok: true,
    price,
    save: next,
    message: `${offer.name} gekauft (−${price} $) – steht am Flughafen bereit.`,
  };
}

export function recordLessonDone(save: AirportSave, id: FlightLessonId): AirportSave {
  if (save.lessonsDone.includes(id)) return save;
  return { ...save, lessonsDone: [...save.lessonsDone, id] };
}

export function recordChallengeDone(save: AirportSave, id: FlightChallengeId, elapsedSec: number): AirportSave {
  const elapsed = Math.round(Math.max(0.01, elapsedSec) * 100) / 100;
  const best = save.challengeBest[id];
  const nextBest = best === undefined ? elapsed : Math.min(best, elapsed);
  return {
    ...save,
    challengesDone: save.challengesDone.includes(id) ? save.challengesDone : [...save.challengesDone, id],
    challengeBest: { ...save.challengeBest, [id]: nextBest },
  };
}

/* ------------------------------------------------------------------ Flug-Aktivität (Lektion/Herausforderung) */

export type FlightActivityKind = 'lesson' | 'challenge';
export type FlightActivityStatus = 'running' | 'completed' | 'failed';

export interface FlightActivityDef {
  id: FlightLessonId | FlightChallengeId;
  title: string;
  reward: number;
  timeLimitSec: number;
  aircraft: AircraftRequirement;
  rings: readonly FlightRing[];
}

export interface FlightActivityState {
  kind: FlightActivityKind;
  id: string;
  title: string;
  status: FlightActivityStatus;
  nextIndex: number;
  total: number;
  elapsedSec: number;
  timeLeftSec: number;
  reward: number;
}

export interface FlightPose {
  x: number;
  y: number;
  z: number;
  grounded: boolean;
  onWater: boolean;
}

export interface FlightActivityStep {
  passed: boolean;
  completed: boolean;
  failed: boolean;
  reward: number;
}

export function getFlightActivityDef(kind: FlightActivityKind, id: string): FlightActivityDef | null {
  if (kind === 'lesson') return isFlightLessonId(id) ? FLIGHT_LESSON_BY_ID[id] : null;
  return isFlightChallengeId(id) ? FLIGHT_CHALLENGE_BY_ID[id] : null;
}

/** Darf dieses Flugzeug die Aufgabe fliegen? (Wasserflugzeug für Frachtflug zum See) */
export function aircraftAllowedFor(requirement: AircraftRequirement, specId: string): boolean {
  if (requirement === 'any') return specId in AIRCRAFT_SPECS && specId !== 'heli';
  const spec = AIRCRAFT_SPECS[specId as AircraftId];
  return !!spec && spec.kind === 'plane' && spec.waterCapable;
}

export function createFlightActivity(kind: FlightActivityKind, id: string): FlightActivityState | null {
  const def = getFlightActivityDef(kind, id);
  if (!def) return null;
  return {
    kind,
    id: def.id,
    title: def.title,
    status: 'running',
    nextIndex: 0,
    total: def.rings.length,
    elapsedSec: 0,
    timeLeftSec: def.timeLimitSec,
    reward: def.reward,
  };
}

/** Ein Schritt: prüft den nächsten Ring (3D-Abstand, Lande-Ring nur am Boden/Wasser) und das Zeitlimit. */
export function stepFlightActivity(state: FlightActivityState, pose: FlightPose, dt: number): FlightActivityStep {
  const result: FlightActivityStep = { passed: false, completed: false, failed: false, reward: 0 };
  if (state.status !== 'running') return result;
  const def = getFlightActivityDef(state.kind, state.id);
  if (!def) {
    state.status = 'failed';
    result.failed = true;
    return result;
  }
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  state.elapsedSec += safeDt;
  state.timeLeftSec = Math.max(0, def.timeLimitSec - state.elapsedSec);

  if (state.nextIndex < def.rings.length) {
    const ring = def.rings[state.nextIndex]!;
    const dist = Math.hypot(pose.x - ring.x, pose.y - ring.y, pose.z - ring.z);
    const horizontal = Math.hypot(pose.x - ring.x, pose.z - ring.z);
    const hit = ring.land
      ? (pose.grounded || pose.onWater) && horizontal <= ring.radius
      : dist <= ring.radius;
    if (hit) {
      result.passed = true;
      state.nextIndex += 1;
      if (state.nextIndex >= def.rings.length) {
        state.status = 'completed';
        result.completed = true;
        result.reward = def.reward;
      }
    }
  }

  if (!result.completed && def.timeLimitSec > 0 && state.elapsedSec >= def.timeLimitSec) {
    state.status = 'failed';
    result.failed = true;
  }
  return result;
}

/** Verbleibende Zeit als mm:ss. */
export function formatFlightTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ Tower-Funk */

export type TowerRadioKind =
  | 'takeoffCleared'
  | 'airborne'
  | 'landingCleared'
  | 'touchdown'
  | 'lessonStart'
  | 'lessonDone'
  | 'challengeStart'
  | 'challengeDone'
  | 'fail'
  | 'crash'
  | 'purchase';

export function towerMessage(kind: TowerRadioKind, detail?: string): string {
  const suffix = detail ? ` ${detail}` : '';
  switch (kind) {
    case 'takeoffCleared':
      return `Tower: „Bahn 09/27, Start frei. Voller Schub, bei ${'26'} m/s Leertaste ziehen.“`;
    case 'airborne':
      return 'Tower: „Guten Flug! Kurs 090, Höhe halten unter 500 m.“';
    case 'landingCleared':
      return 'Tower: „Bahn 09/27, Landung frei. Schub raus, sanft aufsetzen.“';
    case 'touchdown':
      return `Tower: „Sauber aufgesetzt. Willkommen zurück in Neon Bay.“${suffix}`;
    case 'lessonStart':
      return `Fluglehrer: „Flugstunde ${detail ?? ''} gestartet – folge den Ringen.“`;
    case 'lessonDone':
      return `Fluglehrer: „Flugstunde ${detail ?? ''} bestanden!“`;
    case 'challengeStart':
      return `Tower: „Herausforderung ${detail ?? ''} läuft – die Uhr tickt!“`;
    case 'challengeDone':
      return `Tower: „Herausforderung ${detail ?? ''} geschafft! Neuer Rekord möglich.“${suffix}`;
    case 'fail':
      return 'Tower: „Zeit abgelaufen – Aufgabe nicht geschafft. Neuer Versuch über den Fluglehrer.“';
    case 'crash':
      return 'Tower: „Mayday! Die Maschine ist abgestürzt und wird am Flughafen neu bereitgestellt.“';
    case 'purchase':
      return `Tower: „${detail ?? 'Flugzeug'} ist gekauft – viel Spaß am Flughafen Neon Bay Regional.“`;
  }
}
