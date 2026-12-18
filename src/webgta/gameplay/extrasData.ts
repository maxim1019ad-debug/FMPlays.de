import type { DistrictId } from '../world/types';

/**
 * Reine Daten und Logik der wiederholbaren Nebenjobs im freien Spiel:
 * - Taxi-Job "Nachtfahrt" am Taxistand in Neon Heights
 * - Sammelobjekte "Kiezpakete" in allen vier Distrikten
 * Ohne Three/DOM, dadurch deterministisch testbar.
 */

/* ------------------------------------------------------------------ Taxi-Job */

export type TaxiFailReason =
  | 'timeout'
  | 'vehicle_destroyed'
  | 'vehicle_exited'
  | 'busted'
  | 'wasted'
  | 'cancelled';

export const TAXI_FAIL_TEXTS: Readonly<Record<TaxiFailReason, string>> = {
  timeout: 'Zeit abgelaufen',
  vehicle_destroyed: 'Taxi zerstört',
  vehicle_exited: 'Taxi verlassen',
  busted: 'Verhaftet',
  wasted: 'Ausgeschieden',
  cancelled: 'Abgebrochen',
};

/** Fahrzeug-Spec des Taxis (City Cab 90). */
export const TAXI_VEHICLE_SPEC_ID = 'cityCab90';
export const TAXI_DESTINATION_RADIUS = 9;
export const TAXI_MIN_TIME_SEC = 60;
export const TAXI_MAX_TIME_SEC = 90;

export interface TaxiStandDef {
  name: string;
  district: string;
  /** Gehwegpunkt in Neon Heights, an dem der Nähe-Hinweis erscheint. */
  x: number;
  z: number;
  /** Parkposition des City Cab 90 am Straßenrand. */
  vehicleX: number;
  vehicleZ: number;
  vehicleHeading: number;
  radius: number;
  /** 3D-Marker-Farbe (Hex), bewusst nicht gelb wie Missionen. */
  color: number;
  /** Minimap-Farbe (Hex). */
  accent: string;
}

/** Taxistand Neon Heights: Gehweg an der Kesselgasse (x = -240), Höhe z = -360. */
export const TAXI_STAND: TaxiStandDef = {
  name: 'Taxistand Neon Heights',
  district: 'Neon Heights',
  x: -234,
  z: -360,
  vehicleX: -241.5,
  vehicleZ: -360,
  vehicleHeading: 0,
  radius: 9,
  color: 0x35e8c9,
  accent: '#35e8c9',
};

export interface TaxiDestination {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
}

export const TAXI_DESTINATIONS: readonly TaxiDestination[] = [
  { id: 'hotel', label: 'Grand Lagoon Hotel', x: 280, z: 320, radius: TAXI_DESTINATION_RADIUS },
  { id: 'hafen', label: 'Hafenkai Eisenkai', x: -240, z: 540, radius: TAXI_DESTINATION_RADIUS },
  { id: 'park', label: 'Aurora Park', x: 280, z: -320, radius: TAXI_DESTINATION_RADIUS },
  { id: 'revier', label: 'Revier 1 Neon Heights', x: -120, z: -160, radius: TAXI_DESTINATION_RADIUS },
  { id: 'markt', label: 'Marktweg Palmenhain', x: 400, z: -120, radius: TAXI_DESTINATION_RADIUS },
  { id: 'lagune', label: 'Lagunenstraße', x: 240, z: 460, radius: TAXI_DESTINATION_RADIUS },
  { id: 'werft', label: 'Werftweg Eisenkai', x: -80, z: 300, radius: TAXI_DESTINATION_RADIUS },
];

/** Zeitlimit für eine Fahrt: 60–90 s, abhängig von der Strecke ab dem Taxistand. */
export function taxiTimeLimit(distanceM: number): number {
  if (!Number.isFinite(distanceM) || distanceM <= 0) return TAXI_MIN_TIME_SEC;
  const seconds = Math.ceil(distanceM / 8.5);
  return Math.max(TAXI_MIN_TIME_SEC, Math.min(TAXI_MAX_TIME_SEC, seconds));
}

export interface TaxiReward {
  base: number;
  timeBonus: number;
  tip: number;
  calmBonus: number;
  total: number;
}

/**
 * Belohnung einer Nachtfahrt: Grundgeld nach Strecke, Zeitbonus nach Restzeit,
 * Trinkgeld bei schneller Fahrt (mindestens 40 % Restzeit) und ruhige Fahrt ohne Unfall.
 */
export function taxiJobReward(
  distanceM: number,
  timeLeftSec: number,
  timeLimitSec: number,
  crashes: number,
): TaxiReward {
  const dist = Number.isFinite(distanceM) ? Math.max(0, distanceM) : 0;
  const limit = Number.isFinite(timeLimitSec) && timeLimitSec > 0 ? timeLimitSec : 1;
  const left = Number.isFinite(timeLeftSec) ? Math.max(0, timeLeftSec) : 0;
  const frac = Math.max(0, Math.min(1, left / limit));
  const base = 120 + Math.round(Math.min(1, dist / 1200) * 80);
  const timeBonus = Math.round(frac * 50);
  const tip = frac >= 0.4 ? Math.round(Math.max(0, Math.min(1, (frac - 0.4) / 0.5)) * 40) : 0;
  const calmBonus = crashes <= 0 ? 25 : 0;
  return { base, timeBonus, tip, calmBonus, total: base + timeBonus + tip + calmBonus };
}

export type TaxiTickResult = 'none' | 'arrived' | 'timeout';

/** Zustandsmaschine einer Taxifahrt (starten, ticken, Unfall zählen, beenden). */
export class TaxiJob {
  private state: 'idle' | 'active' = 'idle';
  private currentIndex = -1;
  private lastIndex = -1;
  timeLeftSec = 0;
  timeLimitSec = 0;
  distanceM = 0;
  crashes = 0;

  get active(): boolean {
    return this.state === 'active';
  }

  get destinationIndex(): number {
    return this.currentIndex;
  }

  get destination(): TaxiDestination | null {
    return this.currentIndex >= 0 ? (TAXI_DESTINATIONS[this.currentIndex] ?? null) : null;
  }

  /** Startet die nächste Fahrt zum nächsten Ziel in der Runde. */
  start(standX: number, standZ: number): TaxiDestination | null {
    if (this.state === 'active') return null;
    const next = TAXI_DESTINATIONS.length > 0 ? (this.lastIndex + 1) % TAXI_DESTINATIONS.length : -1;
    if (next < 0) return null;
    this.currentIndex = next;
    this.lastIndex = next;
    const dest = TAXI_DESTINATIONS[next]!;
    const dist = Math.hypot(dest.x - standX, dest.z - standZ);
    this.distanceM = dist;
    this.timeLimitSec = taxiTimeLimit(dist);
    this.timeLeftSec = this.timeLimitSec;
    this.crashes = 0;
    this.state = 'active';
    return dest;
  }

  /** Zählt einen Unfall (nur während der Fahrt, ruhige Fahrt verliert den Bonus). */
  noteCrash(amount = 1): void {
    if (this.state !== 'active') return;
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.crashes += 1;
  }

  /** Takt der Simulation; gibt 'arrived' oder 'timeout' zurück und beendet die Fahrt. */
  tick(dt: number, x: number, z: number): TaxiTickResult {
    if (this.state !== 'active') return 'none';
    if (!Number.isFinite(dt) || dt <= 0) return 'none';
    const dest = TAXI_DESTINATIONS[this.currentIndex];
    if (!dest) {
      this.state = 'idle';
      return 'none';
    }
    if (Number.isFinite(x) && Number.isFinite(z)) {
      const dx = x - dest.x;
      const dz = z - dest.z;
      if (dx * dx + dz * dz <= dest.radius * dest.radius) {
        this.state = 'idle';
        return 'arrived';
      }
    }
    this.timeLeftSec -= dt;
    if (this.timeLeftSec <= 0) {
      this.timeLeftSec = 0;
      this.state = 'idle';
      return 'timeout';
    }
    return 'none';
  }

  /** Bricht die Fahrt ab (z. B. Verhaftung, Unfall, Mission startet). */
  cancel(): void {
    this.state = 'idle';
  }

  /** Setzt die Fahrt komplett zurück (Neustart / neues Spiel). */
  reset(): void {
    this.state = 'idle';
    this.currentIndex = -1;
    this.lastIndex = -1;
    this.timeLeftSec = 0;
    this.timeLimitSec = 0;
    this.distanceM = 0;
    this.crashes = 0;
  }
}

/* ------------------------------------------------------------------ Kiezpakete */

export interface KiezpaketDef {
  id: string;
  district: DistrictId;
  /** Feste, erreichbare Position in Metern (Gehweg, Promenade, Pier, Strand). */
  x: number;
  z: number;
}

export const KIEZPAKET_REWARD = 25;
export const KIEZPAKET_ALL_REWARD = 500;
/** Einsammelradius zu Fuß (Nähekontakt). */
export const KIEZPAKET_PICKUP_RADIUS = 1.8;
/** Etwas größerer Radius im Auto. */
export const KIEZPAKET_VEHICLE_RADIUS = 3;
/** Pakete erscheinen auf der Minimap nur in diesem Umkreis. */
export const KIEZPAKET_MINIMAP_RANGE = 60;
export const KIEZPAKET_SAVE_PREFIX = 'kiezpaket-';

/**
 * 25 feste Pakete (deterministisch, ohne Zufall):
 * 7 Neon Heights, 6 Palmenhain, 7 Eisenkai, 5 Lagunenbucht.
 * Alle liegen auf Gehwegen (6 m neben Seitenstraßen, 9 m neben Hauptstraßen),
 * auf dem Hafenpier, der Promenade oder dem Sandstrand – nie in Gebäuden
 * und nie auf der Ringautobahn.
 */
export const KIEZPAKETE: readonly KiezpaketDef[] = [
  // Neon Heights (Nordwest)
  { id: 'kiezpaket-01', district: 'downtown', x: -234, z: -280 },
  { id: 'kiezpaket-02', district: 'downtown', x: -246, z: -200 },
  { id: 'kiezpaket-03', district: 'downtown', x: -151, z: -140 },
  { id: 'kiezpaket-04', district: 'downtown', x: -169, z: -220 },
  { id: 'kiezpaket-05', district: 'downtown', x: -260, z: -74 },
  { id: 'kiezpaket-06', district: 'downtown', x: -86, z: -340 },
  { id: 'kiezpaket-07', district: 'downtown', x: -311, z: -280 },
  // Palmenhain (Nordost)
  { id: 'kiezpaket-08', district: 'residential', x: 86, z: -280 },
  { id: 'kiezpaket-09', district: 'residential', x: 74, z: -140 },
  { id: 'kiezpaket-10', district: 'residential', x: 169, z: -200 },
  { id: 'kiezpaket-11', district: 'residential', x: 246, z: -300 },
  { id: 'kiezpaket-12', district: 'residential', x: 394, z: -220 },
  { id: 'kiezpaket-13', district: 'residential', x: 329, z: -360 },
  // Eisenkai (Südwest)
  { id: 'kiezpaket-14', district: 'industrial', x: -234, z: 120 },
  { id: 'kiezpaket-15', district: 'industrial', x: -246, z: 300 },
  { id: 'kiezpaket-16', district: 'industrial', x: -151, z: 220 },
  { id: 'kiezpaket-17', district: 'industrial', x: -86, z: 380 },
  { id: 'kiezpaket-18', district: 'industrial', x: -394, z: 180 },
  { id: 'kiezpaket-19', district: 'industrial', x: -311, z: 460 },
  { id: 'kiezpaket-20', district: 'industrial', x: -240, z: 690 },
  // Lagunenbucht (Südost)
  { id: 'kiezpaket-21', district: 'beach', x: 86, z: 200 },
  { id: 'kiezpaket-22', district: 'beach', x: 246, z: 340 },
  { id: 'kiezpaket-23', district: 'beach', x: 394, z: 260 },
  { id: 'kiezpaket-24', district: 'beach', x: 151, z: 420 },
  { id: 'kiezpaket-25', district: 'beach', x: 280, z: 686 },
];

export const KIEZPAKET_COUNT = KIEZPAKETE.length;

const KIEZPAKET_IDS: ReadonlySet<string> = new Set(KIEZPAKETE.map((p) => p.id));

export function isValidKiezpaketId(id: string): boolean {
  return KIEZPAKET_IDS.has(id);
}

/** Zählt gültige, eindeutige Paket-IDs in einer Gespeicherten-Liste. */
export function countCollectedKiezpakete(collected: readonly string[]): number {
  const seen = new Set<string>();
  for (const id of collected) {
    if (KIEZPAKET_IDS.has(id)) seen.add(id);
  }
  return seen.size;
}

export function isKiezpaketNear(
  paketX: number,
  paketZ: number,
  px: number,
  pz: number,
  range: number = KIEZPAKET_MINIMAP_RANGE,
): boolean {
  const dx = paketX - px;
  const dz = paketZ - pz;
  return dx * dx + dz * dz <= range * range;
}

export type KiezpaketCollectResult =
  | { ok: false }
  | { ok: true; id: string; count: number; total: number; allDone: boolean; cash: number };

/** Reiner Sammel-Zustand (verhindert Doppel-Einsammeln, gibt Belohnung zurück). */
export class KiezpaketeState {
  private readonly collected = new Set<string>();

  syncFromSave(ids: readonly string[]): void {
    this.collected.clear();
    for (const id of ids) {
      if (KIEZPAKET_IDS.has(id)) this.collected.add(id);
    }
  }

  has(id: string): boolean {
    return this.collected.has(id);
  }

  get count(): number {
    return this.collected.size;
  }

  get total(): number {
    return KIEZPAKET_COUNT;
  }

  allCollected(): boolean {
    return this.collected.size >= KIEZPAKET_COUNT;
  }

  collect(id: string): KiezpaketCollectResult {
    if (!KIEZPAKET_IDS.has(id) || this.collected.has(id)) return { ok: false };
    this.collected.add(id);
    const allDone = this.collected.size >= KIEZPAKET_COUNT;
    return {
      ok: true,
      id,
      count: this.collected.size,
      total: KIEZPAKET_COUNT,
      allDone,
      cash: KIEZPAKET_REWARD + (allDone ? KIEZPAKET_ALL_REWARD : 0),
    };
  }
}
