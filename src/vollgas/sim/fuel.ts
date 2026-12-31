/**
 * Vollgas v1.10: Tank, Verbrauch, Tankstellen und Kilometer-Prämie.
 * Reine Logik ohne Three.js, damit HUD, Engine, Karte und Tests dieselben Werte nutzen.
 */
import { VEHICLE_IDS, getVehicle, type VehicleId, type VehicleSpec } from './vehicles.ts';

export const FUEL_STORAGE_KEY = 'fmplays_vollgas_fuel_v1';
/** Prämiensatz: 100 € pro gefahrenem Kilometer (nur vorwärts, selbst gefahren). */
export const KM_REWARD_EURO = 100;
export const KM_REWARD_METERS = 1000;

export interface FuelProfile {
  /** Tankvolumen in Litern. */
  capacity: number;
  /** Normverbrauch in L/100 km (Mischung). */
  base: number;
  /** Leerlaufverbrauch in L/h. */
  idle: number;
}

const PROFILES: Record<VehicleId, FuelProfile> = {
  rally: { capacity: 45, base: 5.8, idle: 0.58 },
  floh: { capacity: 35, base: 4.6, idle: 0.5 },
  motorcycle: { capacity: 14, base: 2.8, idle: 0.32 },
  coupe90: { capacity: 55, base: 9.8, idle: 0.72 },
  bison: { capacity: 65, base: 12.5, idle: 0.82 },
  pfeil: { capacity: 60, base: 13.5, idle: 0.8 },
  keks: { capacity: 50, base: 5.2, idle: 0.52 },
  summ: { capacity: 38, base: 4.6, idle: 0.46 },
  lore: { capacity: 75, base: 10.5, idle: 0.7 },
  brocken: { capacity: 80, base: 12.8, idle: 0.85 },
  vulkan: { capacity: 65, base: 14.0, idle: 0.85 },
  sturm: { capacity: 16, base: 3.1, idle: 0.34 },
  blitz: { capacity: 65, base: 15.5, idle: 0.9 },
  sedan: { capacity: 60, base: 7.0, idle: 0.62 },
  limo: { capacity: 70, base: 8.0, idle: 0.66 },
  suv: { capacity: 75, base: 11.5, idle: 0.8 },
  van: { capacity: 70, base: 9.5, idle: 0.68 },
};

export function fuelProfile(spec: VehicleSpec): FuelProfile {
  return PROFILES[spec.id] ?? PROFILES.rally;
}

/** Verbrauch in Litern pro Stunde bei Tempo (m/s) und Gaspedal (0..1). */
export function fuelRateLph(spec: VehicleSpec, speedMs: number, throttle: number): number {
  const p = fuelProfile(spec);
  const v = Math.max(0, speedMs);
  const thr = Math.min(1, Math.max(0, throttle));
  // Standgas + Last + Luftwiderstand. Bei 120 km/h konstant ist der Verbrauch je km
  // niedriger als bei Stop-and-go in der Stadt, weil dort viel Standgas und Beschleunigung anfallen.
  return p.idle + p.base * (0.06 + 0.22 * thr + 0.03 * v);
}

/** Verbrauch für einen Zeitschritt in Litern. */
export function fuelUsedLiters(spec: VehicleSpec, speedMs: number, throttle: number, dt: number): number {
  return fuelRateLph(spec, speedMs, throttle) * Math.max(0, dt) / 3600;
}

/** Geschätzte Reichweite in km bei vollem Tank bzw. Restmenge (Mischverbrauch ~1,12 × Norm). */
export function rangeKm(spec: VehicleSpec, liters: number): number {
  const p = fuelProfile(spec);
  return Math.max(0, (Math.max(0, liters) / (p.base * 1.12)) * 100);
}

export function fuelPercent(spec: VehicleSpec, liters: number): number {
  return Math.min(100, Math.max(0, (liters / fuelProfile(spec).capacity) * 100));
}

export const LOW_FUEL_FRACTION = 15;
export const EMPTY_FUEL_LITERS = 0.02;

export function isFuelLow(spec: VehicleSpec, liters: number): boolean {
  return fuelPercent(spec, liters) <= LOW_FUEL_FRACTION + 1e-6;
}

export function isFuelEmpty(liters: number): boolean {
  return liters <= EMPTY_FUEL_LITERS;
}

// ---------- Tankstellen ----------

export interface FuelStation {
  id: string;
  name: string;
  /** Hofmitte (x, z). */
  x: number;
  z: number;
  /** Drehung des Hofs (0 = Schaufenster/Tankstelle schaut nach +z). */
  rot: number;
  /** Radius, in dem das Tanken-Panel aufgeht. */
  radius: number;
  /** Grundpreis in €/L, leicht schwankend je Station. */
  priceBase: number;
  /** Phasenversatz für die Preisschwankung. */
  phase: number;
  /** Zufahrt vom Hof zur Straße (Mittelpunktlinie). */
  access: ReadonlyArray<{ x: number; z: number }>;
}

export const FUEL_STATIONS: readonly FuelStation[] = [
  {
    id: 'nord',
    name: 'Rast Nord',
    x: 128,
    z: 152,
    rot: 0.227,
    radius: 17,
    priceBase: 1.699,
    phase: 0.2,
    access: [{ x: 128, z: 159 }, { x: 130, z: 164 }, { x: 131, z: 169 }],
  },
  {
    id: 'sued',
    name: 'Rast Süd',
    x: 30,
    z: -203,
    rot: -0.13,
    radius: 17,
    priceBase: 1.739,
    phase: 1.7,
    access: [{ x: 30, z: -193 }, { x: 28, z: -183 }, { x: 27, z: -177 }],
  },
  {
    id: 'ost',
    name: 'Rast Ost',
    x: 404,
    z: 252,
    rot: -0.094,
    radius: 18,
    priceBase: 1.759,
    phase: 2.6,
    access: [{ x: 404, z: 264 }, { x: 402, z: 275 }, { x: 400, z: 285 }],
  },
  {
    id: 'west',
    name: 'Rast West',
    x: -470,
    z: 42,
    rot: 3.077,
    radius: 18,
    priceBase: 1.719,
    phase: 3.4,
    access: [{ x: -470, z: 30 }, { x: -469, z: 20 }, { x: -468, z: 11 }],
  },
  {
    id: 'dorf',
    name: 'Dorfrast',
    x: 320,
    z: 548,
    rot: -2.134,
    radius: 17,
    priceBase: 1.779,
    phase: 4.3,
    access: [{ x: 312, z: 543 }, { x: 304, z: 538 }, { x: 298, z: 534 }],
  },
];

export function getFuelStation(id: string): FuelStation | null {
  return FUEL_STATIONS.find((s) => s.id === id) ?? null;
}

/** Aktueller Literpreis: Grundpreis je Station plus kleine gemeinsame Schwankung. */
export function stationPrice(station: FuelStation, seconds: number): number {
  const wave = 0.025 * Math.sin(seconds / 53 + station.phase);
  return Math.max(1.4, Math.min(2.2, station.priceBase + wave));
}

export function formatPrice(price: number): string {
  return price.toFixed(3).replace('.', ',');
}

/** Wie viel Liter bis voll und was kostet das (auf ganze Euro aufgerundet)? */
export function refuelPlan(spec: VehicleSpec, liters: number, pricePerLiter: number): { liters: number; cost: number } {
  const cap = fuelProfile(spec).capacity;
  const missing = Math.max(0, cap - Math.max(0, liters));
  const rounded = Math.round(missing * 10) / 10;
  const litersToFill = rounded > 0.04 ? Math.min(missing, rounded) : 0;
  return { liters: litersToFill, cost: litersToFill > 0.04 ? Math.ceil(litersToFill * pricePerLiter - 1e-9) : 0 };
}

export interface StationNearInfo {
  id: string;
  name: string;
  price: number;
  distance: number;
  near: boolean;
  radius: number;
}

export function stationNear(x: number, z: number, seconds: number): StationNearInfo | null {
  let best: { st: FuelStation; distance: number } | null = null;
  for (const st of FUEL_STATIONS) {
    const d = Math.hypot(st.x - x, st.z - z);
    if (!best || d < best.distance) best = { st, distance: d };
  }
  if (!best) return null;
  return {
    id: best.st.id,
    name: best.st.name,
    price: stationPrice(best.st, seconds),
    distance: Math.round(best.distance * 10) / 10,
    near: best.distance <= best.st.radius,
    radius: best.st.radius,
  };
}

// ---------- Tankstand und Kilometer pro Fahrzeug ----------

export interface VehicleFuelEntry {
  /** Tankinhalt in Litern. */
  liters: number;
  /** Gesamt gefahrene Strecke in Metern. */
  kmMeters: number;
}

export interface FuelStore {
  vehicles: Partial<Record<VehicleId, VehicleFuelEntry>>;
}

export function emptyFuelStore(): FuelStore {
  return { vehicles: {} };
}

function defaultEntry(id: VehicleId): VehicleFuelEntry {
  return { liters: fuelProfile(getVehicle(id)).capacity, kmMeters: 0 };
}

export function fuelEntry(store: FuelStore, spec: VehicleSpec): VehicleFuelEntry {
  const raw = store.vehicles[spec.id];
  if (!raw) return defaultEntry(spec.id);
  const cap = fuelProfile(spec).capacity;
  return {
    liters: Math.min(cap, Math.max(0, Number.isFinite(raw.liters) ? raw.liters : cap)),
    kmMeters: Math.max(0, Number.isFinite(raw.kmMeters) ? raw.kmMeters : 0),
  };
}

export function withFuelEntry(store: FuelStore, id: VehicleId, entry: VehicleFuelEntry): FuelStore {
  return { vehicles: { ...store.vehicles, [id]: { liters: Math.max(0, entry.liters), kmMeters: Math.max(0, entry.kmMeters) } } };
}

export function setFuelLiters(store: FuelStore, spec: VehicleSpec, liters: number): FuelStore {
  const cur = fuelEntry(store, spec);
  const cap = fuelProfile(spec).capacity;
  return withFuelEntry(store, spec.id, { ...cur, liters: Math.min(cap, Math.max(0, liters)) });
}

export function addFuelKm(store: FuelStore, spec: VehicleSpec, meters: number): FuelStore {
  const cur = fuelEntry(store, spec);
  return withFuelEntry(store, spec.id, { ...cur, kmMeters: cur.kmMeters + Math.max(0, meters) });
}

export function parseFuelStore(raw: string | null): FuelStore {
  if (!raw) return emptyFuelStore();
  try {
    const data = JSON.parse(raw) as { vehicles?: Record<string, unknown> };
    const store = emptyFuelStore();
    if (!data || typeof data !== 'object' || !data.vehicles || typeof data.vehicles !== 'object') return store;
    for (const [key, value] of Object.entries(data.vehicles)) {
      if (!(VEHICLE_IDS as readonly string[]).includes(key) || !value || typeof value !== 'object') continue;
      const id = key as VehicleId;
      const v = value as { l?: unknown; km?: unknown };
      const cap = fuelProfile(getVehicle(id)).capacity;
      const liters = typeof v.l === 'number' && Number.isFinite(v.l) ? Math.min(cap, Math.max(0, v.l)) : cap;
      const km = typeof v.km === 'number' && Number.isFinite(v.km) ? Math.max(0, v.km) : 0;
      store.vehicles[id] = { liters, kmMeters: km };
    }
    return store;
  } catch {
    return emptyFuelStore();
  }
}

export function serializeFuelStore(store: FuelStore): string {
  const vehicles: Record<string, { l: number; km: number }> = {};
  for (const [id, entry] of Object.entries(store.vehicles)) {
    if (!entry) continue;
    vehicles[id] = { l: Math.round(entry.liters * 100) / 100, km: Math.round(entry.kmMeters * 10) / 10 };
  }
  return JSON.stringify({ v: 1, vehicles });
}
