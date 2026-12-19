/**
 * Reine Daten und Logik für das Stadtleben (v3.3):
 * - Zufallsereignisse: Ladenüberfall, Straßenrennen-Herausforderung, Geldtransporter-Überfall
 * - Stunt-Rampen: Sprung-Punkte und Bestenlisten
 * - 20 versteckte Pakete in der Stadt und in Innenräumen mit Meilensteinen
 * Ohne Three/DOM, dadurch deterministisch testbar.
 */

import { HEHLER_LOCATION } from '../fence/fenceData.ts';

/* ------------------------------------------------------------------ Speicher (additiv) */

export interface CityLifeSave {
  /** IDs der eingesammelten versteckten Pakete (einmalig). */
  packages: string[];
  /** Bereits ausgezahlte Meilensteine (5/10/15/20). */
  milestones: number[];
  /** Persönlicher Stunt-Rekord. */
  stuntBestScore: number;
  stuntBestDistance: number;
  stuntBestSpin: number;
  stuntsLanded: number;
  /** Erfolgreich abgeschlossene / fehlgeschlagene Zufallsereignisse. */
  eventsCompleted: number;
  eventsFailed: number;
  /** Spieltag, an dem der Geldtransporter zuletzt überfallen wurde (0 = nie). */
  transporterDay: number;
}

export function createDefaultCityLifeSave(): CityLifeSave {
  return {
    packages: [],
    milestones: [],
    stuntBestScore: 0,
    stuntBestDistance: 0,
    stuntBestSpin: 0,
    stuntsLanded: 0,
    eventsCompleted: 0,
    eventsFailed: 0,
    transporterDay: 0,
  };
}

function asRecord(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeCityLifeSave(raw: unknown): CityLifeSave {
  const source = asRecord(raw);
  const ids = new Set(PACKAGES.map((p) => p.id));
  const milestoneCounts = PACKAGE_MILESTONES.map((m) => m.count);
  const packages: string[] = [];
  if (Array.isArray(source.packages)) {
    for (const item of source.packages) {
      if (typeof item === 'string' && ids.has(item) && !packages.includes(item)) packages.push(item);
    }
  }
  const milestones: number[] = [];
  if (Array.isArray(source.milestones)) {
    for (const item of source.milestones) {
      if (typeof item === 'number' && milestoneCounts.includes(item) && !milestones.includes(item)) milestones.push(item);
    }
  }
  milestones.sort((a, b) => a - b);
  return {
    packages,
    milestones,
    stuntBestScore: Math.round(clampNumber(source.stuntBestScore, 0, 0, 1e9)),
    stuntBestDistance: Math.round(clampNumber(source.stuntBestDistance, 0, 0, 1e6) * 10) / 10,
    stuntBestSpin: Math.round(clampNumber(source.stuntBestSpin, 0, 0, 1e6)),
    stuntsLanded: Math.round(clampNumber(source.stuntsLanded, 0, 0, 1e6)),
    eventsCompleted: Math.round(clampNumber(source.eventsCompleted, 0, 0, 1e6)),
    eventsFailed: Math.round(clampNumber(source.eventsFailed, 0, 0, 1e6)),
    transporterDay: Math.round(clampNumber(source.transporterDay, 0, 0, 1e6)),
  };
}

/* ------------------------------------------------------------------ Zufallsereignisse */

export type CityEventKind = 'storeRobbery' | 'streetRace' | 'cashTransporter';

export const CITY_EVENT_LABELS: Readonly<Record<CityEventKind, string>> = {
  storeRobbery: 'Ladenüberfall',
  streetRace: 'Straßenrennen-Herausforderung',
  cashTransporter: 'Geldtransporter-Überfall',
};

export const CITY_EVENT_COLORS: Readonly<Record<CityEventKind, string>> = {
  storeRobbery: '#ff5a5a',
  streetRace: '#4be3ff',
  cashTransporter: '#ffb347',
};

/** Erster Event-Check nach Spielstart und Abstand zwischen zwei Events (Sekunden). */
export const EVENT_FIRST_DELAY_SEC = 40;
export const EVENT_MIN_GAP_SEC = 90;
export const EVENT_MAX_GAP_SEC = 150;

/** Nächster Abstand bis zum nächsten Event-Versuch. */
export function nextEventDelay(rng: () => number = Math.random): number {
  const r = clampNumber(rng(), 0, 0, 1);
  return Math.round(EVENT_MIN_GAP_SEC + r * (EVENT_MAX_GAP_SEC - EVENT_MIN_GAP_SEC));
}

export interface EventPickOptions {
  wantedLevel: number;
  inVehicle: boolean;
  transporterUsedToday: boolean;
  rng?: () => number;
}

/**
 * Wählt ein mögliches Zufallsereignis.
 * Ab 2 Sternen Fahndung sind die illegalen Events (Überfall, Transporter) immer möglich;
 * im friedlichen Spiel nur mit etwas Glück – das Straßenrennen geht nur im Auto.
 */
export function pickEventKind(options: EventPickOptions): CityEventKind | null {
  const rng = options.rng ?? Math.random;
  const wanted = Math.max(0, Math.floor(options.wantedLevel));
  const candidates: CityEventKind[] = [];
  // Straßenrennen: nur mit Fahrzeug.
  if (options.inVehicle) candidates.push('streetRace');
  // Ladenüberfall: ab 2 Sternen oder friedlich (50 %).
  if (wanted >= 2 || rng() < 0.5) candidates.push('storeRobbery');
  // Geldtransporter: nur einmal pro Spieltag, ab 2 Sternen oder friedlich (40 %).
  if (!options.transporterUsedToday && (wanted >= 2 || rng() < 0.4)) candidates.push('cashTransporter');
  if (candidates.length === 0) return null;
  const index = Math.min(candidates.length - 1, Math.floor(clampNumber(rng(), 0, 0, 0.999) * candidates.length));
  return candidates[index]!;
}

/* ---- Ladenüberfall ---- */

export interface RobberyTarget {
  id: string;
  name: string;
  /** Marker-/Sammelpunkt vor der Tür (Weltkoordinaten). */
  x: number;
  z: number;
  accent: string;
}

/** Begehbare Läden, die überfallen werden können (Türpositionen aus interiorData). */
export const ROBBERY_TARGETS: readonly RobberyTarget[] = [
  { id: 'gasStation', name: 'Tankstelle Lindenhof', x: -644.9, z: 40, accent: '#ff5a5a' },
  { id: 'shop247', name: '24/7 Späti Palmenhain', x: 40, z: -84.9, accent: '#ff7a3c' },
  { id: 'casino', name: 'Casino Neon Bay', x: 644.9, z: -120, accent: '#ffd23f' },
];

export const ROBBERY_DURATION_SEC = 75;
export const ROBBERY_POLICE_DELAY_SEC = 16;
export const ROBBERY_ROBBER_COUNT = 3;
export const ROBBERY_ROBBER_HEALTH = 60;
export const ROBBERY_REWARD = 850;
export const ROBBERY_LOOT_BONUS = 150;

export type RobberyOutcome = 'active' | 'success' | 'escaped' | 'player_down';

export function robberyOutcome(robbersAlive: number, timeLeftSec: number, playerDown: boolean): RobberyOutcome {
  if (playerDown) return 'player_down';
  if (robbersAlive <= 0) return 'success';
  if (timeLeftSec <= 0) return 'escaped';
  return 'active';
}

/* ---- Straßenrennen-Herausforderung ---- */

export interface RaceCheckpoint {
  x: number;
  z: number;
}

export interface RaceRouteDef {
  id: string;
  name: string;
  timeLimitSec: number;
  checkpoints: readonly RaceCheckpoint[];
}

export const RACE_CHALLENGE_WINDOW_SEC = 22;
export const RACE_CHECKPOINT_RADIUS = 15;
export const RACE_ENTRY_FEE = 150;
export const RACE_REWARD = 700;
export const RACE_RIVAL_SPEED = 21;

/** 4 kurze Rennstrecken über das Straßennetz (Kreuzungspunkte). */
export const RACE_ROUTES: readonly RaceRouteDef[] = [
  {
    id: 'downtown',
    name: 'Neon-Boulevard-Runde',
    timeLimitSec: 70,
    checkpoints: [
      { x: 0, z: -160 },
      { x: -160, z: -160 },
      { x: -160, z: 0 },
      { x: 0, z: 0 },
    ],
  },
  {
    id: 'beach',
    name: 'Lagunen-Runde',
    timeLimitSec: 70,
    checkpoints: [
      { x: 280, z: 320 },
      { x: 400, z: 320 },
      { x: 400, z: 560 },
      { x: 280, z: 560 },
    ],
  },
  {
    id: 'harbor',
    name: 'Hafen-Runde',
    timeLimitSec: 75,
    checkpoints: [
      { x: -240, z: 160 },
      { x: -80, z: 160 },
      { x: -80, z: 480 },
      { x: -240, z: 480 },
    ],
  },
  {
    id: 'altstadt',
    name: 'Altstadt-Runde',
    timeLimitSec: 75,
    checkpoints: [
      { x: -160, z: -720 },
      { x: 160, z: -720 },
      { x: 160, z: -640 },
      { x: -160, z: -640 },
    ],
  },
];

/** Nächstgelegene Rennstrecke zum Spieler (Startpunkt = erster Checkpoint). */
export function pickRaceRoute(x: number, z: number): RaceRouteDef {
  let best = RACE_ROUTES[0]!;
  let bestDist = Infinity;
  for (const route of RACE_ROUTES) {
    const first = route.checkpoints[0]!;
    const d = Math.hypot(first.x - x, first.z - z);
    if (d < bestDist) {
      bestDist = d;
      best = route;
    }
  }
  return best;
}

export interface CheckpointProgress {
  index: number;
  hit: boolean;
  finished: boolean;
}

/** Prüft, ob der aktuelle Checkpoint erreicht wurde (der Reihe nach). */
export function advanceCheckpoints(
  checkpoints: readonly RaceCheckpoint[],
  currentIndex: number,
  x: number,
  z: number,
  radius: number = RACE_CHECKPOINT_RADIUS,
): CheckpointProgress {
  if (currentIndex >= checkpoints.length) return { index: currentIndex, hit: false, finished: true };
  const cp = checkpoints[currentIndex]!;
  if (Math.hypot(cp.x - x, cp.z - z) <= radius) {
    const next = currentIndex + 1;
    return { index: next, hit: true, finished: next >= checkpoints.length };
  }
  return { index: currentIndex, hit: false, finished: false };
}

/* ---- Geldtransporter-Überfall ---- */

export interface RoutePoint {
  x: number;
  z: number;
}

/** Route des Geldtransporters durch die Stadt (Straßenkreuzungen). */
export const TRANSPORTER_ROUTE: readonly RoutePoint[] = [
  { x: -240, z: 480 },
  { x: -80, z: 480 },
  { x: 0, z: 400 },
  { x: 0, z: 160 },
  { x: -160, z: 160 },
  { x: -320, z: 160 },
  { x: -320, z: 480 },
];

/** Hehlerwerkstatt im Hinterhof Eisenkai nimmt die Geldkoffer ab (v6.7). */
export const FENCE_SPOT: RoutePoint & { label: string } = {
  x: HEHLER_LOCATION.x,
  z: HEHLER_LOCATION.z,
  label: HEHLER_LOCATION.label,
};

export const TRANSPORTER_SPEED = 8;
export const TRANSPORTER_DURATION_SEC = 160;
export const TRANSPORTER_DOOR_HP = 100;
export const TRANSPORTER_REWARD = 2500;
export const TRANSPORTER_HEAT = 65;
export const TRANSPORTER_GUARD_DAMAGE = 6;
export const TRANSPORTER_GUARD_RANGE = 18;
export const TRANSPORTER_GUARD_INTERVAL_SEC = 1.4;

/** Darf der Geldtransporter an diesem Spieltag überfallen werden? */
export function transporterAvailable(lastTransporterDay: number, currentDay: number): boolean {
  return Math.round(lastTransporterDay) !== Math.round(currentDay);
}

/* ------------------------------------------------------------------ Stunt-Rampen */

/** Anzeigenamen der Stunt-Rampen (IDs entsprechen STUNT_RAMPS in world/cityPlan.ts). */
export const RAMP_LABELS: Readonly<Record<string, string>> = {
  'stunt-eisenkai': 'Stunt-Rampe Eisenkai',
  'stunt-lagune': 'Stunt-Rampe Lagune',
  'stunt-ost': 'Stunt-Rampe Ostkai',
  'stunt-altstadt': 'Stunt-Rampe Altstadt',
  'stunt-lindenpark': 'Stunt-Rampe Lindenpark',
  'stunt-neonstrip': 'Stunt-Rampe Neon Strip',
};

export const STUNT_GRAVITY = 16;
export const STUNT_MIN_LAUNCH_SPEED = 8;
export const STUNT_SLOWMO_FACTOR = 0.45;
export const STUNT_SLOWMO_MS = 450;
/** Ab dieser Drehung (Grad) zählt eine volle 360°-Drehung (mit Toleranz). */
export const STUNT_SPIN_TOLERANCE_DEG = 30;

export interface StuntResultInput {
  distanceM: number;
  maxHeightM: number;
  spinDegrees: number;
  airTimeSec: number;
  cleanLanding: boolean;
}

export interface StuntResult {
  points: number;
  money: number;
  spins: number;
  rating: 'S' | 'A' | 'B' | 'C';
  clean: boolean;
}

/** Volle 360°-Drehungen in der Luft (mit Toleranz). */
export function countFullSpins(spinDegrees: number): number {
  const deg = Math.abs(Number.isFinite(spinDegrees) ? spinDegrees : 0);
  return Math.floor((deg + STUNT_SPIN_TOLERANCE_DEG) / 360);
}

/** Punkte und Geldbonus für einen Stunt-Sprung nach Weite, Höhe, Drehung und Landung. */
export function computeStuntScore(input: StuntResultInput): StuntResult {
  const distance = Math.max(0, Number.isFinite(input.distanceM) ? input.distanceM : 0);
  const height = Math.max(0, Number.isFinite(input.maxHeightM) ? input.maxHeightM : 0);
  const airTime = Math.max(0, Number.isFinite(input.airTimeSec) ? input.airTimeSec : 0);
  const spins = countFullSpins(input.spinDegrees);
  const clean = input.cleanLanding === true;
  const raw = distance * 3 + height * 25 + spins * 180 + airTime * 20;
  const withBonus = clean ? raw + 100 : raw * 0.6;
  const points = Math.max(0, Math.round(withBonus));
  const money = points <= 0 ? 0 : Math.min(500, Math.max(10, Math.round(points / 12)));
  const rating: StuntResult['rating'] = points >= 700 ? 'S' : points >= 450 ? 'A' : points >= 250 ? 'B' : 'C';
  return { points, money, spins, rating, clean };
}

/* ------------------------------------------------------------------ Versteckte Pakete */

export interface HiddenPackageDef {
  id: string;
  label: string;
  district: string;
  /** Weltkoordinaten (Außenpaket) bzw. lokale Koordinaten im Innenraum. */
  x: number;
  z: number;
  /** Gesetzt = Paket liegt in diesem begehbaren Innenraum (x/z lokal). */
  interiorId: string | null;
}

/**
 * 20 versteckte Pakete: 16 in der Stadt, 4 in begehbaren Innenräumen.
 * Außenpunkte liegen an begehbaren Stellen (bekannte freie Ecken, Türvorplätze, Plätze).
 */
export const PACKAGES: readonly HiddenPackageDef[] = [
  // Neon Heights
  { id: 'pkg-01', label: 'Hinterhof Amselgasse', district: 'downtown', x: -234, z: -280, interiorId: null },
  { id: 'pkg-02', label: 'Nebengasse Skyline-Allee', district: 'downtown', x: -169, z: -220, interiorId: null },
  { id: 'pkg-03', label: 'Ecke Wolkenstraße', district: 'downtown', x: -86, z: -340, interiorId: null },
  { id: 'pkg-04', label: 'Hinterhaus Lindenweg', district: 'downtown', x: -246, z: -200, interiorId: null },
  { id: 'pkg-05', label: 'Parkplatz West', district: 'downtown', x: -260, z: -74, interiorId: null },
  { id: 'pkg-06', label: 'Innenhof Kesselgasse', district: 'downtown', x: -311, z: -280, interiorId: null },
  // Palmenhain
  { id: 'pkg-07', label: 'Aurora-Park Nord', district: 'residential', x: 86, z: -280, interiorId: null },
  { id: 'pkg-08', label: 'Marktweg Ecke', district: 'residential', x: 169, z: -200, interiorId: null },
  { id: 'pkg-09', label: 'Palmenhain Süd', district: 'residential', x: 329, z: -360, interiorId: null },
  // Eisenkai / Hafen
  { id: 'pkg-10', label: 'Werftweg Container', district: 'industrial', x: -234, z: 120, interiorId: null },
  { id: 'pkg-11', label: 'Hafenkai Stegkopf', district: 'industrial', x: -240, z: 690, interiorId: null },
  // Strand / Lagune
  { id: 'pkg-12', label: 'Lagunenpromenade', district: 'beach', x: 151, z: 420, interiorId: null },
  { id: 'pkg-13', label: 'Leuchtturm-Pfad', district: 'beach', x: 280, z: 686, interiorId: null },
  // Altstadt / Lindenpark / Neon Strip
  { id: 'pkg-14', label: 'Marktplatz Altstadt', district: 'altstadt', x: -40, z: -676, interiorId: null },
  { id: 'pkg-15', label: 'Tankstelle Lindenhof', district: 'wohnpark', x: -643, z: 44, interiorId: null },
  { id: 'pkg-16', label: 'Casino-Vorplatz Neon Strip', district: 'neonstrip', x: 643, z: -116, interiorId: null },
  // Innenräume (lokale Koordinaten)
  { id: 'pkg-17', label: 'Tankstelle Lindenhof · Verkaufsraum', district: 'wohnpark', x: -3.5, z: -1.5, interiorId: 'gasStation' },
  { id: 'pkg-18', label: 'Casino Neon Bay · Saal', district: 'neonstrip', x: 4, z: -1.5, interiorId: 'casino' },
  { id: 'pkg-19', label: '24/7 Späti · Regal', district: 'residential', x: -3, z: -1.5, interiorId: 'shop247' },
  { id: 'pkg-20', label: 'Lichtspielhaus · Foyer', district: 'neonstrip', x: 3.5, z: -1.5, interiorId: 'cinema' },
];

export const PACKAGE_COUNT = PACKAGES.length;
export const PACKAGE_PICKUP_RADIUS = 2.4;
export const PACKAGE_VEHICLE_RADIUS = 4.2;

export interface PackageMilestone {
  count: number;
  cash: number;
  armor: number;
  ammo: boolean;
  vehicle: string | null;
  label: string;
}

/** Meilensteine bei 5/10/15/20 Paketen (Geld, Rüstung/Munition, besonderes Fahrzeug). */
export const PACKAGE_MILESTONES: readonly PackageMilestone[] = [
  { count: 5, cash: 500, armor: 0, ammo: false, vehicle: null, label: '5 Pakete: +500 $' },
  { count: 10, cash: 1000, armor: 50, ammo: false, vehicle: null, label: '10 Pakete: +1000 $ und +50 Rüstung' },
  { count: 15, cash: 1500, armor: 0, ammo: true, vehicle: null, label: '15 Pakete: +1500 $ und Munition' },
  { count: 20, cash: 3000, armor: 0, ammo: false, vehicle: 'falkeGP', label: 'Alle 20 Pakete: Falke GP + 3000 $' },
];

export function milestoneForCount(count: number): PackageMilestone | null {
  return PACKAGE_MILESTONES.find((m) => m.count === count) ?? null;
}

export function isValidPackageId(id: string): boolean {
  return PACKAGES.some((p) => p.id === id);
}

export interface PackageCollectResult {
  ok: boolean;
  id?: string;
  count?: number;
  total?: number;
  milestone?: PackageMilestone | null;
}

/** Reiner Sammel-Zustand der 20 versteckten Pakete. */
export class HiddenPackagesState {
  private readonly collected = new Set<string>();

  syncFromSave(ids: readonly string[]): void {
    this.collected.clear();
    for (const id of ids) {
      if (isValidPackageId(id)) this.collected.add(id);
    }
  }

  has(id: string): boolean {
    return this.collected.has(id);
  }

  get count(): number {
    return this.collected.size;
  }

  get total(): number {
    return PACKAGE_COUNT;
  }

  allCollected(): boolean {
    return this.collected.size >= PACKAGE_COUNT;
  }

  /** Einmaliges Einsammeln; liefert den erreichten Meilenstein (oder null). */
  collect(id: string): PackageCollectResult {
    if (!isValidPackageId(id) || this.collected.has(id)) return { ok: false };
    this.collected.add(id);
    return {
      ok: true,
      id,
      count: this.collected.size,
      total: PACKAGE_COUNT,
      milestone: milestoneForCount(this.collected.size),
    };
  }
}
