/**
 * Web GTA – Industriegebiet Ost (v8.8).
 * Reine Daten und Logik ohne Three/DOM: Lage, Gebäude, Leben (Schichtwechsel, Gabelstapler,
 * Kräne, Rauch, Wachen), Jobs (Schichtarbeiter, Container-Überfall, Gabelstapler-Aufgabe),
 * Spielstand und Kartenmarker.
 *
 * Lage: Südost-Ecke der Innenstadt (Blöcke bx/bz 14–16, x 320..560, z 320..560).
 * Anbindung: Ringautobahn / Südallee vom Hafenkai, U2-Station „Industrie Ost“ an der
 * Südost-Ecke der U2-Innenlinie (308,3 / 308,3).
 */
import type { DistrictId, Rect } from '../world/types';
import type { MapFilterId, MapSearchEntry } from '../ui/mapFilters';

export const INDUSTRY_DISTRICT_ID: DistrictId = 'industrie';
export const INDUSTRY_NAME = 'Industriegebiet Ost';
export const INDUSTRY_TAGLINE = 'Fabrikhalle, Lagerhallen, Containerhof, Tanklager und Schrottplatz';

/** Fläche des Stadtteils (3×3 Blöcke à 80 m). */
export const INDUSTRY_BOUNDS: Rect = { x0: 320, z0: 320, x1: 560, z1: 560 };
export const INDUSTRY_CENTER = { x: 440, z: 440 } as const;

/** Chunks (160 m), die den Stadtteil abdecken: 7,7 · 8,7 · 7,8 · 8,8. */
export const INDUSTRY_CHUNK_KEYS: readonly string[] = ['7,7', '8,7', '7,8', '8,8'];

/** Auf Niedrig nur laden, wenn der Spieler in der Nähe ist (wie die anderen Stadtteile). */
export function industryChunkRadiusFor(preset: string): number {
  return preset === 'low' ? 1 : 2;
}

/** Soll der Stadtteil bei dieser Entfernung zum Spieler gebaut/gezeigt werden? */
export function industryVisibleAt(distanceM: number, preset: string): boolean {
  if (!Number.isFinite(distanceM)) return false;
  return distanceM <= (preset === 'low' ? 260 : 560);
}

/* ------------------------------------------------------------------ Orte & Maße */

export interface IndustryRect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface IndustryBuildingDef {
  id: string;
  name: string;
  /** Südwest-Ecke und Größe (X × Z), Höhe, Drehung. */
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Offene Seiten (für begehbare Hallen). */
  openSides: readonly ('north' | 'south' | 'east' | 'west')[];
  /** Türbreite in Metern auf der offenen Südseite. */
  doorWidth: number;
  enterable: boolean;
  color: number;
}

export const FABRIK: IndustryBuildingDef = {
  id: 'fabrikhalle',
  name: 'Fabrikhalle',
  x: 361.5,
  z: 358,
  w: 52,
  d: 36,
  h: 7.5,
  openSides: ['south'],
  doorWidth: 8,
  enterable: true,
  color: 0x8a7f72,
};

export const LAGER_A: IndustryBuildingDef = {
  id: 'lagerhalle-a',
  name: 'Lagerhalle A (leer, offen)',
  x: 440,
  z: 359,
  w: 46,
  d: 30,
  h: 6.4,
  openSides: ['south'],
  doorWidth: 40,
  enterable: true,
  color: 0x7d838a,
};

export const LAGER_B: IndustryBuildingDef = {
  id: 'lagerhalle-b',
  name: 'Lagerhalle B (Kisten)',
  x: 361.5,
  z: 440,
  w: 46,
  d: 30,
  h: 6.4,
  openSides: ['south'],
  doorWidth: 8,
  enterable: true,
  color: 0x8a7f72,
};

export const INDUSTRY_BUILDINGS: readonly IndustryBuildingDef[] = [FABRIK, LAGER_A, LAGER_B];

/** Tore/Ausgänge der Hallen (Südseite). */
export const FABRIK_GATE = { x: FABRIK.x, z: FABRIK.z + FABRIK.d / 2 } as const;
export const LAGER_B_GATE = { x: LAGER_B.x, z: LAGER_B.z + LAGER_B.d / 2 } as const;

/** Maschinen und Förderband in der Fabrikhalle (begehbar, mit Kollidern). */
export interface IndustryPropDef {
  id: string;
  label: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  color: number;
}

export const FABRIK_MACHINES: readonly IndustryPropDef[] = [
  { id: 'maschine-1', label: 'Stanze 1', x: 344, z: 348, w: 5.2, d: 2.6, h: 3.4, color: 0x3f4a55 },
  { id: 'maschine-2', label: 'Presse 2', x: 361.5, z: 347.5, w: 5.2, d: 2.6, h: 3.8, color: 0x4a535e },
  { id: 'maschine-3', label: 'Walze 3', x: 379, z: 348, w: 5.2, d: 2.6, h: 3.2, color: 0x3f4a55 },
];

/** Förderband: läuft entlang X bei z = 368, Bandhöhe 0,95 m. */
export const FOERDERBAND = { x0: 344, x1: 380, z: 368, width: 1.6, height: 0.95 } as const;

export const FABRIK_CHIMNEYS: readonly { x: number; z: number; height: number }[] = [
  { x: 338.5, z: 343.5, height: 18 },
  { x: 384.5, z: 343.5, height: 20 },
];

/** Kisten in Lagerhalle B. */
export const LAGER_B_CRATES: readonly { x: number; z: number; stack: number }[] = [
  { x: 349, z: 430, stack: 3 },
  { x: 361.5, z: 430, stack: 4 },
  { x: 374, z: 430, stack: 2 },
  { x: 346, z: 450, stack: 2 },
  { x: 377, z: 450, stack: 3 },
];

/** Bürocontainer auf dem Werksparkplatz. */
export const BUERO_CONTAINER = { x: 518, z: 338.5, w: 9, d: 3.2, h: 3.0 } as const;

/** Werksparkplatz: Transporter und LKW (nur Darstellung + Kollider). */
export interface IndustryParkedVehicle {
  id: string;
  kind: 'van' | 'truck';
  x: number;
  z: number;
  yaw: number;
}

export const PARKPLATZ_VEHICLES: readonly IndustryParkedVehicle[] = [
  { id: 'van-1', kind: 'van', x: 503, z: 362, yaw: 0 },
  { id: 'van-2', kind: 'van', x: 509, z: 362, yaw: 0 },
  { id: 'truck-1', kind: 'truck', x: 526, z: 368, yaw: 0 },
  { id: 'truck-2', kind: 'truck', x: 526, z: 384, yaw: 0 },
];

/** Containerhof: stapelbare Container (Höhe je Lage 2,6 m). */
export interface IndustryContainerDef {
  x: number;
  z: number;
  yaw: number;
  stack: number;
  color: number;
}

export const CONTAINER_STACKS: readonly IndustryContainerDef[] = [
  { x: 416, z: 420, yaw: 0, stack: 2, color: 0xb5522e },
  { x: 424, z: 420, yaw: 0, stack: 1, color: 0x2e6f8a },
  { x: 432, z: 420, yaw: 0, stack: 3, color: 0x9a8f6a },
  { x: 440, z: 420, yaw: 0, stack: 2, color: 0x7a3030 },
  { x: 448, z: 420, yaw: 0, stack: 1, color: 0x4f6a4a },
  { x: 416, z: 456, yaw: 0, stack: 1, color: 0x8a8f96 },
  { x: 424, z: 456, yaw: 0, stack: 2, color: 0x2e6f8a },
  { x: 432, z: 456, yaw: 0, stack: 2, color: 0xb5522e },
  { x: 440, z: 456, yaw: 0, stack: 1, color: 0x9a8f6a },
  { x: 448, z: 456, yaw: 0, stack: 3, color: 0x4f6a4a },
];

/** Klettertreppe aus Kisten am Containerhof (Stufen 0,65 m). */
export const CONTAINER_STEPS: readonly { x: number; z: number; w: number; d: number; top: number }[] = [
  { x: 453.5, z: 446, w: 3, d: 3, top: 0.75 },
  { x: 453.5, z: 449.5, w: 3, d: 3, top: 1.6 },
  { x: 453.5, z: 453, w: 3, d: 3, top: 2.6 },
];

/** Container-Kräne (Portal über dem Containerhof, Trolley fährt entlang X). */
export const CONTAINER_CRANES: readonly { id: string; z: number; x0: number; x1: number; phase: number }[] = [
  { id: 'kran-1', z: 438, x0: 410, x1: 462, phase: 0 },
  { id: 'kran-2', z: 444, x0: 412, x1: 464, phase: 1.9 },
];

/** Tanklager: 4 Tanks im umzäunten Bereich mit Tor auf der Westseite. */
export const TANKLAGER_TANKS: readonly { x: number; z: number; r: number; h: number }[] = [
  { x: 508, z: 424, r: 4.2, h: 9 },
  { x: 526, z: 424, r: 4.2, h: 9 },
  { x: 508, z: 452, r: 4.2, h: 8 },
  { x: 526, z: 452, r: 4.2, h: 8 },
];

/** Zaun (Absperrung) des Tanklagers: Rechteck mit Tor an der Westseite. */
export const TANKLAGER_FENCE = { x0: 497, z0: 413, x1: 540, z1: 466, gateZ0: 435, gateZ1: 445 } as const;

/** Schrottplatz: Schrotthaufen und Schrottautos (nur Darstellung + Kollider). */
export const SCHROTT_PILES: readonly { id: string; x: number; z: number; w: number; d: number; h: number; color: number }[] = [
  { id: 'schrott-1', x: 345, z: 506, w: 12, d: 9, h: 3.1, color: 0x6e6660 },
  { id: 'schrott-2', x: 361, z: 520, w: 14, d: 10, h: 4.4, color: 0x7a6a58 },
  { id: 'schrott-3', x: 376, z: 534, w: 11, d: 8, h: 2.6, color: 0x5f6468 },
  { id: 'schrott-4', x: 346, z: 533, w: 9, d: 7, h: 2.1, color: 0x6a5a4a },
  { id: 'schrott-5', x: 505, z: 510, w: 13, d: 9, h: 3.0, color: 0x6e6660 },
  { id: 'schrott-6', x: 526, z: 530, w: 14, d: 10, h: 4.1, color: 0x7a6a58 },
];

/** Ladehof (Block 15,16): Gabelstapler-Aufgabe. */
export const LADEHOF = {
  forkliftStart: { x: 452, z: 532, yaw: -Math.PI / 2 },
  crates: [
    { x: 424, z: 500, label: 'Kiste 1' },
    { x: 424, z: 512, label: 'Kiste 2' },
    { x: 424, z: 524, label: 'Kiste 3' },
  ],
  drop: { x: 460, z: 502, w: 11, d: 5, h: 1.2, label: 'Laderampe Fabrik' },
} as const;

export const INDUSTRY_START_MARKERS = {
  fabrikJob: { x: 361.5, z: 384, radius: 5.5, label: 'Vorarbeiter Fabrikhalle' },
  containerRaid: { x: 416, z: 425, radius: 4.2, label: 'Containerhof' },
  forkliftTask: { x: 448, z: 530, radius: 6.5, label: 'Gabelstapler Ladehof' },
} as const;

/** U2-Station „Industrie Ost“ (auf dem Südost-Bogen der U2-Innenlinie, Radius 40, halbe Kante 320). */
const U2_CORNER = 280 + 40 * Math.SQRT1_2;
export const INDUSTRY_U2_STATION = {
  id: 'industrie-ost',
  name: 'Industrie Ost',
  x: Math.round(U2_CORNER * 1000) / 1000,
  z: Math.round(U2_CORNER * 1000) / 1000,
} as const;

/** Fluchtpunkt des Container-Überfalls: Ringautobahn-Ecke Richtung Hafenkai. */
export const RAID_ESCAPE = { x: 322, z: 556, radius: 14, label: 'Flucht Richtung Hafenkai' } as const;

export const INDUSTRY_STREET_LABEL = 'Südallee · Zufahrt Hafenkai';

/* ------------------------------------------------------------------ Leben */

/** Feste Schichtwechsel: 6:00, 14:00, 22:00. */
export const SHIFT_CHANGE_HOURS: readonly number[] = [6, 14, 22];
/** Vor-/Nachlauf um den Schichtwechsel in Stunden (15 min davor/danach). */
export const SHIFT_CHANGE_WINDOW = 0.25;

function hourDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 24;
  return Math.min(d, 24 - d);
}

/** Läuft gerade ein Schichtwechsel (Arbeiter zu Fuß zur Fabrik)? */
export function isShiftChangeAt(hours: number): boolean {
  if (!Number.isFinite(hours)) return false;
  const h = ((hours % 24) + 24) % 24;
  return SHIFT_CHANGE_HOURS.some((change) => hourDistance(h, change) <= SHIFT_CHANGE_WINDOW);
}

export type WorkShift = 'frueh' | 'spaet' | 'nacht';

/** Aktuelle Werksschicht zu einer Uhrzeit (6–14 früh, 14–22 spät, sonst nacht). */
export function workShiftAt(hours: number): WorkShift {
  const h = ((Number.isFinite(hours) ? hours : 12) % 24 + 24) % 24;
  if (h >= 6 && h < 14) return 'frueh';
  if (h >= 14 && h < 22) return 'spaet';
  return 'nacht';
}

export function isNightShift(hours: number): boolean {
  return workShiftAt(hours) === 'nacht';
}

/** Anzahl Arbeiter im Schichtwechsel (0 außerhalb des Fensters). */
export function shiftChangeWorkerCount(hours: number): number {
  return isShiftChangeAt(hours) ? 10 : 0;
}

export function shiftLabel(shift: WorkShift): string {
  if (shift === 'frueh') return 'Frühschicht';
  if (shift === 'spaet') return 'Spätschicht';
  return 'Nachtschicht';
}

/** Rauchstärke der Schornsteine: tagsüber voll, nachts schwach. */
export function smokeIntensity(hours: number): number {
  const h = ((Number.isFinite(hours) ? hours : 12) % 24 + 24) % 24;
  if (h >= 5 && h < 23) return 1;
  return 0.45;
}

/** Arbeiter im Schichtwechsel: laufen zu Fuß von der U2-Station zum Fabriktor. */
export const WORKER_PATH = {
  from: { x: 314.5, z: 314.5 },
  to: { x: FABRIK_GATE.x, z: FABRIK_GATE.z + 2 },
} as const;

export interface WalkerPose {
  x: number;
  z: number;
  walking: boolean;
  heading: number;
}

/** Position eines Schichtwechsel-Arbeiters (t = Spielzeit in s, index 0..9). */
export function shiftWorkerPose(index: number, t: number): WalkerPose {
  const count = 10;
  const lane = (index % 3) * 1.3 - 1.3;
  const offset = (index / count + t * 0.012) % 1;
  // 0..0.85: von der U2-Station zum Tor, 0.85..1: Pause am Tor.
  const walking = offset < 0.85;
  const u = walking ? offset / 0.85 : 1;
  const dx = WORKER_PATH.to.x - WORKER_PATH.from.x;
  const dz = WORKER_PATH.to.z - WORKER_PATH.from.z;
  const len = Math.hypot(dx, dz) || 1;
  const px = -dz / len;
  const pz = dx / len;
  return {
    x: WORKER_PATH.from.x + dx * u + px * lane,
    z: WORKER_PATH.from.z + dz * u + pz * lane,
    walking,
    heading: Math.atan2(dx, dz),
  };
}

/** Wachen (nachts in leeren Hallen): Rundgang in Fabrikhalle und Lagerhalle A. */
export const GUARD_PATROLS: readonly { x: number; z: number; halfW: number; halfD: number; color: number }[] = [
  { x: FABRIK.x, z: FABRIK.z, halfW: 20, halfD: 12, color: 0x2a3440 },
  { x: FABRIK.x, z: FABRIK.z, halfW: 20, halfD: 12, color: 0x2a3440 },
  { x: LAGER_A.x, z: LAGER_A.z, halfW: 18, halfD: 10, color: 0x20262e },
];

export function guardPose(index: number, t: number): WalkerPose {
  const patrol = GUARD_PATROLS[index % GUARD_PATROLS.length]!;
  const speed = 0.055 + (index % 2) * 0.008;
  const phase = (t * speed + index * 0.37) % 1;
  const perimeter = 4;
  const q = phase * perimeter;
  const side = Math.floor(q) % 4;
  const f = q - Math.floor(q);
  let lx = 0;
  let lz = 0;
  if (side === 0) {
    lx = -patrol.halfW + f * patrol.halfW * 2;
    lz = -patrol.halfD;
  } else if (side === 1) {
    lx = patrol.halfW;
    lz = -patrol.halfD + f * patrol.halfD * 2;
  } else if (side === 2) {
    lx = patrol.halfW - f * patrol.halfW * 2;
    lz = patrol.halfD;
  } else {
    lx = -patrol.halfW;
    lz = patrol.halfD - f * patrol.halfD * 2;
  }
  const nextPhase = (phase + 0.002) % 1;
  const q2 = nextPhase * perimeter;
  const side2 = Math.floor(q2) % 4;
  const f2 = q2 - Math.floor(q2);
  let lx2 = lx;
  let lz2 = lz;
  if (side2 === 0) {
    lx2 = -patrol.halfW + f2 * patrol.halfW * 2;
    lz2 = -patrol.halfD;
  } else if (side2 === 1) {
    lx2 = patrol.halfW;
    lz2 = -patrol.halfD + f2 * patrol.halfD * 2;
  } else if (side2 === 2) {
    lx2 = patrol.halfW - f2 * patrol.halfW * 2;
    lz2 = patrol.halfD;
  } else {
    lx2 = -patrol.halfW;
    lz2 = patrol.halfD - f2 * patrol.halfD * 2;
  }
  return {
    x: patrol.x + lx,
    z: patrol.z + lz,
    walking: true,
    heading: Math.atan2(lx2 - lx, lz2 - lz),
  };
}

/** Gabelstapler im Containerhof (fährt Kisten zwischen zwei Stapeln hin und her). */
export function yardForkliftPose(t: number): { x: number; z: number; heading: number; carrying: boolean } {
  const period = 34;
  const phase = ((t % period) + period) % period;
  const x0 = 463;
  const x1 = 414;
  const z = 466;
  if (phase < 13) {
    return { x: x0 + ((x1 - x0) * phase) / 13, z, heading: -Math.PI / 2, carrying: true };
  }
  if (phase < 16) return { x: x1, z, heading: -Math.PI / 2, carrying: false };
  if (phase < 29) {
    return { x: x1 + ((x0 - x1) * (phase - 16)) / 13, z, heading: Math.PI / 2, carrying: false };
  }
  return { x: x0, z, heading: Math.PI / 2, carrying: false };
}

/** Container-Kran: Trolley-Position entlang X und Hakenhöhe. */
export function cranePose(craneIndex: number, t: number): { x: number; hookY: number; carrying: boolean } {
  const crane = CONTAINER_CRANES[craneIndex % CONTAINER_CRANES.length]!;
  const period = 40;
  const phase = ((t + crane.phase) % period + period) % period;
  const x = crane.x0 + (crane.x1 - crane.x0) * (0.5 - 0.5 * Math.cos((phase / period) * Math.PI * 2));
  // Haken fährt periodisch ab: 0..10 % heben/ablassen, sonst oben.
  const cycle = phase % 20;
  let hookY = 8.6;
  if (cycle < 3) hookY = 8.6 - (cycle / 3) * 5.4;
  else if (cycle < 6) hookY = 3.2 + ((cycle - 3) / 3) * 5.4;
  return { x, hookY, carrying: cycle >= 3 && cycle < 14 };
}

/* ------------------------------------------------------------------ Jobs & Balance */

export interface FactoryShiftStation {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  holdSec: number;
}

export const FACTORY_JOB = {
  id: 'fabrik-schicht' as const,
  title: 'Schichtarbeiter',
  tagline: 'Eine Schicht in der Fabrikhalle: Maschine starten, Band prüfen, Kisten stempeln',
  start: INDUSTRY_START_MARKERS.fabrikJob,
  timeLimitSec: 240,
  basePay: 180,
  fastBonus: 60,
  fastBonusSec: 150,
  pay: 240,
  stations: [
    { id: 'maschine', label: 'Maschine 1 starten', x: 344, z: 351.5, radius: 3.4, holdSec: 1.6 },
    { id: 'band', label: 'Förderband prüfen', x: 362, z: 362.5, radius: 3.4, holdSec: 1.6 },
    { id: 'stempel', label: 'Kisten stempeln', x: 378, z: 362.5, radius: 3.4, holdSec: 1.6 },
  ] as readonly FactoryShiftStation[],
  cooldownDays: 0,
} as const;

export const CONTAINER_RAID = {
  id: 'container-raub' as const,
  title: 'Container-Überfall',
  tagline: 'Drei Container im Containerhof knacken, Beute sichern und Richtung Hafenkai fliehen',
  start: INDUSTRY_START_MARKERS.containerRaid,
  lootSpots: [
    { id: 'container-a', label: 'Container A', x: 416, z: 423.8, radius: 3.0, holdSec: 2.2, share: 400 },
    { id: 'container-b', label: 'Container B', x: 440, z: 423.8, radius: 3.0, holdSec: 2.2, share: 400 },
    { id: 'container-c', label: 'Container C', x: 432, z: 459.8, radius: 3.0, holdSec: 2.2, share: 300 },
  ] as const,
  loot: 1100,
  heat: 25,
  escape: RAID_ESCAPE,
  escapeTimeSec: 90,
  cooldownDays: 2,
  alarmDelaySec: 0,
} as const;

export const FORKLIFT_TASK = {
  id: 'kisten-gabelstapler' as const,
  title: 'Kisten mit dem Gabelstapler',
  tagline: 'Drei Kisten im Ladehof mit dem Gabelstapler verladen',
  start: INDUSTRY_START_MARKERS.forkliftTask,
  forklift: LADEHOF.forkliftStart,
  vehicleId: 'gabelstapler',
  vehicleName: 'Gabelstapler',
  crates: LADEHOF.crates,
  drop: LADEHOF.drop,
  timeLimitSec: 300,
  basePay: 180,
  fastBonus: 40,
  fastBonusSec: 180,
  pay: 220,
  cooldownDays: 1,
} as const;

export type IndustryJobId = 'fabrik-schicht' | 'container-raub' | 'kisten-gabelstapler';
export const INDUSTRY_JOB_IDS: readonly IndustryJobId[] = ['fabrik-schicht', 'container-raub', 'kisten-gabelstapler'];

export interface IndustrySignal {
  type: 'objective' | 'progress' | 'alarm' | 'success' | 'fail';
  message: string;
  /** Auszahlungsbetrag bei success. */
  pay?: number;
  /** Neue Fahndungshitze (0..100) bei alarm. */
  heat?: number;
  jobId: IndustryJobId;
}

export interface IndustryTickContext {
  x: number;
  z: number;
  /** Spieler sitzt im Gabelstapler (nur Gabelstapler-Aufgabe). */
  inForklift: boolean;
  speed: number;
  playerDead: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/* ---------------- Schichtarbeiter (Fabrik) */

export interface FactoryShiftState {
  active: boolean;
  stationIndex: number;
  holdSec: number;
  elapsedSec: number;
  message: string;
}

export class FactoryShiftEngine {
  private active = false;
  private stationIndex = 0;
  private holdSec = 0;
  private elapsedSec = 0;
  private message = '';

  get isActive(): boolean {
    return this.active;
  }

  start(): boolean {
    if (this.active) return false;
    this.active = true;
    this.stationIndex = 0;
    this.holdSec = 0;
    this.elapsedSec = 0;
    this.message = `Maschine 1 starten – ${FACTORY_JOB.stations[0]!.label}`;
    return true;
  }

  cancel(): void {
    this.active = false;
    this.holdSec = 0;
  }

  tick(dt: number, ctx: IndustryTickContext, out: IndustrySignal[]): void {
    if (!this.active) return;
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.elapsedSec += step;
    if (ctx.playerDead) {
      this.active = false;
      out.push({ type: 'fail', message: 'Schicht abgebrochen – Spieler bewusstlos.', jobId: 'fabrik-schicht' });
      return;
    }
    if (this.elapsedSec >= FACTORY_JOB.timeLimitSec) {
      this.active = false;
      out.push({ type: 'fail', message: 'Feierabend – die Schichtzeit ist abgelaufen.', jobId: 'fabrik-schicht' });
      return;
    }
    const station = FACTORY_JOB.stations[this.stationIndex];
    if (!station) return;
    const dist = Math.hypot(ctx.x - station.x, ctx.z - station.z);
    if (dist <= station.radius) {
      this.holdSec += step;
      if (this.holdSec >= station.holdSec) {
        this.holdSec = 0;
        this.stationIndex += 1;
        if (this.stationIndex >= FACTORY_JOB.stations.length) {
          const fast = this.elapsedSec <= FACTORY_JOB.fastBonusSec;
          const pay = FACTORY_JOB.basePay + (fast ? FACTORY_JOB.fastBonus : 0);
          this.active = false;
          this.message = 'Schicht erledigt.';
          out.push({
            type: 'success',
            message: fast ? `Schicht geschafft! Schnellbonus: ${pay} $` : `Schicht geschafft: ${pay} $`,
            pay,
            jobId: 'fabrik-schicht',
          });
        } else {
          const next = FACTORY_JOB.stations[this.stationIndex]!;
          this.message = `${next.label}`;
          out.push({ type: 'objective', message: `Nächster Schritt: ${next.label}`, jobId: 'fabrik-schicht' });
        }
      }
    } else if (this.holdSec > 0) {
      this.holdSec = 0;
    }
  }

  getInfo(): {
    stationLabel: string;
    message: string;
    progressFrac: number;
    timeLeftSec: number;
    holdSec: number;
    holdNeed: number;
    stationIndex: number;
    target: { x: number; z: number; label: string } | null;
  } | null {
    if (!this.active) return null;
    const station = FACTORY_JOB.stations[this.stationIndex] ?? null;
    return {
      stationLabel: station?.label ?? '',
      message: this.message,
      progressFrac: clamp((this.stationIndex + (station ? this.holdSec / station.holdSec : 0)) / FACTORY_JOB.stations.length, 0, 1),
      timeLeftSec: Math.max(0, FACTORY_JOB.timeLimitSec - this.elapsedSec),
      holdSec: this.holdSec,
      holdNeed: station?.holdSec ?? 0,
      stationIndex: this.stationIndex,
      target: station ? { x: station.x, z: station.z, label: station.label } : null,
    };
  }
}

/* ---------------- Container-Überfall */

export interface ContainerRaidState {
  active: boolean;
  phase: 'loot' | 'escape';
  lootIndex: number;
  looted: number;
  holdSec: number;
  elapsedSec: number;
  escapeLeftSec: number;
  message: string;
}

export class ContainerRaidEngine {
  private active = false;
  private phase: 'loot' | 'escape' = 'loot';
  private lootIndex = 0;
  private looted = 0;
  private holdSec = 0;
  private elapsedSec = 0;
  private escapeLeftSec = 0;
  private message = '';
  private alarmsFired = false;

  get isActive(): boolean {
    return this.active;
  }

  start(): boolean {
    if (this.active) return false;
    this.active = true;
    this.phase = 'loot';
    this.lootIndex = 0;
    this.looted = 0;
    this.holdSec = 0;
    this.elapsedSec = 0;
    this.escapeLeftSec = CONTAINER_RAID.escapeTimeSec;
    this.alarmsFired = false;
    this.message = `Container A knacken (0/${CONTAINER_RAID.lootSpots.length})`;
    return true;
  }

  cancel(): void {
    this.active = false;
    this.holdSec = 0;
  }

  tick(dt: number, ctx: IndustryTickContext, out: IndustrySignal[]): void {
    if (!this.active) return;
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.elapsedSec += step;
    if (ctx.playerDead) {
      this.active = false;
      out.push({ type: 'fail', message: 'Überfall fehlgeschlagen – Spieler bewusstlos.', jobId: 'container-raub' });
      return;
    }
    if (this.phase === 'loot') {
      const spot = CONTAINER_RAID.lootSpots[this.lootIndex];
      if (!spot) return;
      const dist = Math.hypot(ctx.x - spot.x, ctx.z - spot.z);
      if (dist <= spot.radius) {
        this.holdSec += step;
        if (this.holdSec >= spot.holdSec) {
          this.holdSec = 0;
          this.looted += 1;
          this.lootIndex += 1;
          if (this.lootIndex >= CONTAINER_RAID.lootSpots.length) {
            this.phase = 'escape';
            this.message = 'Alarm! Fliehe Richtung Hafenkai.';
            out.push({ type: 'objective', message: 'Beute gesichert – Alarm! Fliehe zum Fluchtpunkt Richtung Hafenkai.', jobId: 'container-raub' });
            if (!this.alarmsFired) {
              this.alarmsFired = true;
              out.push({ type: 'alarm', message: 'Alarm im Containerhof – die Polizei wird gerufen!', heat: CONTAINER_RAID.heat, jobId: 'container-raub' });
            }
          } else {
            const next = CONTAINER_RAID.lootSpots[this.lootIndex]!;
            this.message = `${next.label} knacken (${this.looted}/${CONTAINER_RAID.lootSpots.length})`;
            out.push({ type: 'progress', message: `Beute ${this.looted}/${CONTAINER_RAID.lootSpots.length} – weiter zu ${next.label}.`, jobId: 'container-raub' });
          }
        }
      } else if (this.holdSec > 0) {
        this.holdSec = 0;
      }
      return;
    }
    this.escapeLeftSec = Math.max(0, this.escapeLeftSec - step);
    const escapeDist = Math.hypot(ctx.x - CONTAINER_RAID.escape.x, ctx.z - CONTAINER_RAID.escape.z);
    if (escapeDist <= CONTAINER_RAID.escape.radius) {
      this.active = false;
      out.push({
        type: 'success',
        message: `Entkommen! Beute: ${CONTAINER_RAID.loot} $`,
        pay: CONTAINER_RAID.loot,
        jobId: 'container-raub',
      });
      return;
    }
    if (this.escapeLeftSec <= 0) {
      this.active = false;
      out.push({ type: 'fail', message: 'Flucht fehlgeschlagen – die Polizei hat das Gelände abgeriegelt.', jobId: 'container-raub' });
    }
  }

  getInfo(): {
    phase: 'loot' | 'escape';
    message: string;
    progressFrac: number;
    timeLeftSec: number;
    holdSec: number;
    holdNeed: number;
    target: { x: number; z: number; label: string } | null;
  } | null {
    if (!this.active) return null;
    if (this.phase === 'loot') {
      const spot = CONTAINER_RAID.lootSpots[this.lootIndex];
      return {
        phase: 'loot',
        message: this.message,
        progressFrac: clamp((this.looted + (spot ? this.holdSec / spot.holdSec : 0)) / CONTAINER_RAID.lootSpots.length, 0, 1),
        timeLeftSec: 0,
        holdSec: this.holdSec,
        holdNeed: spot?.holdSec ?? 0,
        target: spot ? { x: spot.x, z: spot.z, label: spot.label } : null,
      };
    }
    return {
      phase: 'escape',
      message: `${this.message} (${Math.ceil(this.escapeLeftSec)} s)`,
      progressFrac: clamp(this.escapeLeftSec / CONTAINER_RAID.escapeTimeSec, 0, 1),
      timeLeftSec: this.escapeLeftSec,
      holdSec: 0,
      holdNeed: 0,
      target: { x: CONTAINER_RAID.escape.x, z: CONTAINER_RAID.escape.z, label: CONTAINER_RAID.escape.label },
    };
  }
}

/* ---------------- Kisten-Aufgabe mit Gabelstapler */

export interface ForkliftTaskState {
  active: boolean;
  crateIndex: number;
  delivered: number;
  carrying: boolean;
  holdSec: number;
  elapsedSec: number;
  message: string;
}

export class ForkliftTaskEngine {
  private active = false;
  private crateIndex = 0;
  private delivered = 0;
  private carrying = false;
  private holdSec = 0;
  private elapsedSec = 0;
  private message = '';

  get isActive(): boolean {
    return this.active;
  }

  start(): boolean {
    if (this.active) return false;
    this.active = true;
    this.crateIndex = 0;
    this.delivered = 0;
    this.carrying = false;
    this.holdSec = 0;
    this.elapsedSec = 0;
    this.message = 'Kiste 1 mit dem Gabelstapler aufnehmen';
    return true;
  }

  cancel(): void {
    this.active = false;
    this.holdSec = 0;
    this.carrying = false;
  }

  tick(dt: number, ctx: IndustryTickContext, out: IndustrySignal[]): void {
    if (!this.active) return;
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.elapsedSec += step;
    if (ctx.playerDead) {
      this.active = false;
      out.push({ type: 'fail', message: 'Aufgabe abgebrochen – Spieler bewusstlos.', jobId: 'kisten-gabelstapler' });
      return;
    }
    if (this.elapsedSec >= FORKLIFT_TASK.timeLimitSec) {
      this.active = false;
      out.push({ type: 'fail', message: 'Zeit abgelaufen – die Kisten stehen noch im Ladehof.', jobId: 'kisten-gabelstapler' });
      return;
    }
    if (!ctx.inForklift) {
      this.holdSec = 0;
      return;
    }
    if (!this.carrying) {
      const crate = FORKLIFT_TASK.crates[this.crateIndex];
      if (!crate) return;
      const dist = Math.hypot(ctx.x - crate.x, ctx.z - crate.z);
      if (dist <= 4.2 && Math.abs(ctx.speed) <= 1.4) {
        this.holdSec += step;
        if (this.holdSec >= 1.0) {
          this.holdSec = 0;
          this.carrying = true;
          this.message = `${crate.label} aufgeladen – zur Laderampe Fabrik fahren`;
          out.push({ type: 'objective', message: `${crate.label} aufgeladen. Jetzt zur Laderampe Fabrik.`, jobId: 'kisten-gabelstapler' });
        }
      } else if (this.holdSec > 0) {
        this.holdSec = 0;
      }
      return;
    }
    const drop = FORKLIFT_TASK.drop;
    const dist = Math.hypot(ctx.x - drop.x, ctx.z - drop.z);
    if (dist <= 4.8 && Math.abs(ctx.speed) <= 1.4) {
      this.holdSec += step;
      if (this.holdSec >= 1.0) {
        this.holdSec = 0;
        this.carrying = false;
        this.delivered += 1;
        this.crateIndex += 1;
        if (this.crateIndex >= FORKLIFT_TASK.crates.length) {
          const fast = this.elapsedSec <= FORKLIFT_TASK.fastBonusSec;
          const pay = FORKLIFT_TASK.basePay + (fast ? FORKLIFT_TASK.fastBonus : 0);
          this.active = false;
          this.message = 'Alle Kisten verladen.';
          out.push({
            type: 'success',
            message: fast ? `Kisten verladen! Schnellbonus: ${pay} $` : `Kisten verladen: ${pay} $`,
            pay,
            jobId: 'kisten-gabelstapler',
          });
        } else {
          const next = FORKLIFT_TASK.crates[this.crateIndex]!;
          this.message = `Kiste ${this.crateIndex + 1} mit dem Gabelstapler aufnehmen`;
          out.push({ type: 'progress', message: `${this.delivered}/${FORKLIFT_TASK.crates.length} Kisten verladen – weiter zu ${next.label}.`, jobId: 'kisten-gabelstapler' });
        }
      }
    } else if (this.holdSec > 0) {
      this.holdSec = 0;
    }
  }

  getInfo(): {
    message: string;
    progressFrac: number;
    timeLeftSec: number;
    holdSec: number;
    holdNeed: number;
    carrying: boolean;
    delivered: number;
    target: { x: number; z: number; label: string } | null;
  } | null {
    if (!this.active) return null;
    const target = this.carrying
      ? { x: FORKLIFT_TASK.drop.x, z: FORKLIFT_TASK.drop.z, label: FORKLIFT_TASK.drop.label }
      : (() => {
          const crate = FORKLIFT_TASK.crates[this.crateIndex];
          return crate ? { x: crate.x, z: crate.z, label: crate.label } : null;
        })();
    return {
      message: this.message,
      progressFrac: clamp(this.delivered / FORKLIFT_TASK.crates.length, 0, 1),
      timeLeftSec: Math.max(0, FORKLIFT_TASK.timeLimitSec - this.elapsedSec),
      holdSec: this.holdSec,
      holdNeed: 1.0,
      carrying: this.carrying,
      delivered: this.delivered,
      target,
    };
  }
}

/* ------------------------------------------------------------------ Spielstand (additiv) */

export interface IndustryRecord {
  completed: number;
  failed: number;
  lastCompletedDay: number;
  bestPay: number;
  totalEarned: number;
}

export interface IndustrySave {
  jobs: Record<IndustryJobId, IndustryRecord>;
  totalCompleted: number;
  totalFailed: number;
}

export function createDefaultIndustryRecord(): IndustryRecord {
  return { completed: 0, failed: 0, lastCompletedDay: -999, bestPay: 0, totalEarned: 0 };
}

export function createDefaultIndustrySave(): IndustrySave {
  return {
    jobs: {
      'fabrik-schicht': createDefaultIndustryRecord(),
      'container-raub': createDefaultIndustryRecord(),
      'kisten-gabelstapler': createDefaultIndustryRecord(),
    },
    totalCompleted: 0,
    totalFailed: 0,
  };
}

function asRecord(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeIndustrySave(raw: unknown): IndustrySave {
  const source = asRecord(raw);
  const jobsRaw = asRecord(source.jobs);
  const jobs = {} as Record<IndustryJobId, IndustryRecord>;
  for (const id of INDUSTRY_JOB_IDS) {
    const entry = asRecord(jobsRaw[id]);
    jobs[id] = {
      completed: Math.round(clampNumber(entry.completed, 0, 0, 1e6)),
      failed: Math.round(clampNumber(entry.failed, 0, 0, 1e6)),
      lastCompletedDay: Math.round(clampNumber(entry.lastCompletedDay, -999, -999, 1e9)),
      bestPay: Math.round(clampNumber(entry.bestPay, 0, 0, 1e9)),
      totalEarned: Math.round(clampNumber(entry.totalEarned, 0, 0, 1e12)),
    };
  }
  const derivedCompleted = INDUSTRY_JOB_IDS.reduce((sum, id) => sum + jobs[id].completed, 0);
  const derivedFailed = INDUSTRY_JOB_IDS.reduce((sum, id) => sum + jobs[id].failed, 0);
  return {
    jobs,
    totalCompleted: Math.max(derivedCompleted, Math.round(clampNumber(source.totalCompleted, derivedCompleted, 0, 1e6))),
    totalFailed: Math.max(derivedFailed, Math.round(clampNumber(source.totalFailed, derivedFailed, 0, 1e6))),
  };
}

export function industryRecord(save: IndustrySave | undefined | null, id: IndustryJobId): IndustryRecord {
  return save?.jobs?.[id] ?? createDefaultIndustryRecord();
}

export function industryCooldownDays(id: IndustryJobId, save: IndustrySave | undefined | null, day: number): number {
  const cooldown = id === 'container-raub' ? CONTAINER_RAID.cooldownDays : id === 'kisten-gabelstapler' ? FORKLIFT_TASK.cooldownDays : 0;
  if (cooldown <= 0) return 0;
  const rec = industryRecord(save, id);
  if (rec.completed <= 0) return 0;
  const safeDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const elapsed = safeDay - rec.lastCompletedDay;
  if (elapsed >= cooldown) return 0;
  return Math.max(0, cooldown - elapsed);
}

export function isIndustryJobAvailable(id: IndustryJobId, save: IndustrySave | undefined | null, day: number): boolean {
  return industryCooldownDays(id, save, day) === 0;
}

/** Schreibt das Ergebnis eines Industrie-Jobs additiv in den Spielstand. */
export function applyIndustryResult(
  save: IndustrySave,
  id: IndustryJobId,
  result: { success: boolean; pay: number },
  day: number,
): IndustrySave {
  const current = industryRecord(save, id);
  const safeDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const pay = result.success ? Math.max(0, Math.round(Number.isFinite(result.pay) ? result.pay : 0)) : 0;
  const next: IndustryRecord = result.success
    ? {
        completed: current.completed + 1,
        failed: current.failed,
        lastCompletedDay: safeDay,
        bestPay: Math.max(current.bestPay, pay),
        totalEarned: current.totalEarned + pay,
      }
    : { ...current, failed: current.failed + 1 };
  return {
    jobs: { ...save.jobs, [id]: next },
    totalCompleted: save.totalCompleted + (result.success ? 1 : 0),
    totalFailed: save.totalFailed + (result.success ? 0 : 1),
  };
}

/* ------------------------------------------------------------------ Karte & Handy */

export interface IndustryMapMarker {
  id: string;
  x: number;
  z: number;
  color: string;
  label: string;
  sublabel: string;
  icon: string;
  category: MapFilterId;
}

/** Eigene Industrie-Marker (Filter „Industrie“): Job, Halle, Containerhof, Tanklager, Schrott. */
export const INDUSTRY_MAP_MARKERS: readonly IndustryMapMarker[] = [
  { id: 'ind-fabrik-job', x: FACTORY_JOB.start.x, z: FACTORY_JOB.start.z, color: '#ffb347', label: 'Fabrikhalle · Schichtarbeiter-Job', sublabel: 'Industrie · Job', icon: '⚙', category: 'industrie' },
  { id: 'ind-fabrikhalle', x: FABRIK.x, z: FABRIK.z, color: '#ff8a3d', label: 'Fabrikhalle', sublabel: 'Industrie · Halle', icon: '⚙', category: 'industrie' },
  { id: 'ind-lagerhalle-a', x: LAGER_A.x, z: LAGER_A.z, color: '#9aa3ad', label: 'Lagerhalle A (leer)', sublabel: 'Industrie · Lager', icon: '▣', category: 'industrie' },
  { id: 'ind-lagerhalle-b', x: LAGER_B.x, z: LAGER_B.z, color: '#b58a5a', label: 'Lagerhalle B (Kisten)', sublabel: 'Industrie · Lager', icon: '▣', category: 'industrie' },
  { id: 'ind-containerhof', x: 432, z: 438, color: '#e0543a', label: 'Containerhof · Überfall', sublabel: 'Industrie · Überfall', icon: '▤', category: 'industrie' },
  { id: 'ind-tanklager', x: 517, z: 438, color: '#ffd23f', label: 'Tanklager', sublabel: 'Industrie · Absperrung', icon: '⬢', category: 'industrie' },
  { id: 'ind-buero', x: BUERO_CONTAINER.x, z: BUERO_CONTAINER.z, color: '#5ad1ff', label: 'Bürocontainer', sublabel: 'Industrie · Büro', icon: '▣', category: 'industrie' },
  { id: 'ind-parkplatz', x: 515, z: 374, color: '#8aa0b8', label: 'Werksparkplatz', sublabel: 'Industrie · Parkplatz', icon: 'P', category: 'industrie' },
  { id: 'ind-schrottplatz', x: 361, z: 520, color: '#8a6a5a', label: 'Schrottplatz', sublabel: 'Industrie · Schrott', icon: '♻', category: 'industrie' },
  { id: 'ind-ladehof', x: 440, z: 516, color: '#5cffa8', label: 'Ladehof · Gabelstapler-Aufgabe', sublabel: 'Industrie · Job', icon: '⚙', category: 'industrie' },
  { id: 'ind-u2', x: INDUSTRY_U2_STATION.x, z: INDUSTRY_U2_STATION.z, color: '#4be3ff', label: 'U2 Industrie Ost', sublabel: 'U-Bahn · U2', icon: 'U', category: 'industrie' },
];

/** Such- und Navigationseinträge für Minimap, große Karte, Pause-Karte und Handy-Karte. */
export function industrySearchEntries(): MapSearchEntry[] {
  return INDUSTRY_MAP_MARKERS.map((m) => ({
    label: m.label,
    x: m.x,
    z: m.z,
    category: 'industrie' as MapFilterId,
    icon: m.icon,
    color: m.color,
    sublabel: m.sublabel,
  }));
}

/** Navigationsziele des Stadtteils (für Doku/Tests/Debug). */
export const INDUSTRY_NAV_TARGETS: readonly { id: string; label: string; x: number; z: number }[] = [
  { id: 'fabrik', label: 'Fabrikhalle', x: FACTORY_JOB.start.x, z: FACTORY_JOB.start.z },
  { id: 'containerhof', label: 'Containerhof', x: CONTAINER_RAID.start.x, z: CONTAINER_RAID.start.z },
  { id: 'tanklager', label: 'Tanklager', x: 497, z: 440 },
  { id: 'ladehof', label: 'Ladehof Gabelstapler', x: FORKLIFT_TASK.start.x, z: FORKLIFT_TASK.start.z },
  { id: 'schrottplatz', label: 'Schrottplatz', x: 361, z: 520 },
  { id: 'u2', label: 'U2 Industrie Ost', x: INDUSTRY_U2_STATION.x, z: INDUSTRY_U2_STATION.z },
];

/** Alle begehbaren Punkte frei von Kollidern? (für Tests) */
export function industryContainersHeightAt(x: number, z: number): number {
  for (const c of CONTAINER_STACKS) {
    if (Math.abs(x - c.x) <= 3.05 && Math.abs(z - c.z) <= 1.25) return c.stack * 2.6;
  }
  return 0;
}

export function pointInRect(x: number, z: number, r: IndustryRect, margin = 0): boolean {
  return x >= r.x0 - margin && x <= r.x1 + margin && z >= r.z0 - margin && z <= r.z1 + margin;
}
