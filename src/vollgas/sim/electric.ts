/**
 * Vollgas v1.13: Elektroautos, Akku, Rekuperation und Ladestationen.
 * Reine Logik ohne Three.js, damit HUD, Engine, Karte und Tests dieselben Werte nutzen.
 */
import { VEHICLE_IDS, getVehicle, type VehicleId, type VehicleSpec } from './vehicles.ts';

export const ELECTRIC_STORAGE_KEY = 'fmplays_vollgas_electric_v1';
/** Ab diesem Akkustand (%) erscheint die Warnung. */
export const LOW_BATTERY_PERCENT = 15;
/** Bei so wenig Restenergie gilt der Akku als leer (kWh). */
export const EMPTY_BATTERY_KWH = 0.05;

export interface ElectricProfile {
  /** Akkugröße in kWh. */
  capacityKwh: number;
  /** Normverbrauch in kWh/100 km. */
  baseKwhPer100: number;
}

const PROFILES: Partial<Record<VehicleId, ElectricProfile>> = {
  keks: { capacityKwh: 18, baseKwhPer100: 17.5 },
  summ: { capacityKwh: 12, baseKwhPer100: 14.2 },
};

export function isElectricSpec(spec: VehicleSpec): boolean {
  return spec.vehicleClass === 'Elektro';
}

export function electricProfile(spec: VehicleSpec): ElectricProfile | null {
  if (!isElectricSpec(spec)) return null;
  return PROFILES[spec.id] ?? null;
}

/** Aktueller Verbrauch in kWh/100 km bei Tempo (m/s) und Gaspedal (0..1). */
export function electricConsumptionKwh100(spec: VehicleSpec, speedMs: number, throttle: number): number {
  const prof = electricProfile(spec);
  if (!prof) return 0;
  const v = Math.max(0, speedMs);
  if (v < 1) return prof.baseKwhPer100;
  const thr = Math.min(1, Math.max(0, throttle));
  return prof.baseKwhPer100 * (0.55 + 0.35 * thr + 0.012 * v);
}

/** Verbrauch für einen Zeitschritt in kWh. */
export function electricUsedKwh(spec: VehicleSpec, speedMs: number, throttle: number, dt: number): number {
  const v = Math.max(0, speedMs);
  const rate = electricConsumptionKwh100(spec, speedMs, throttle);
  return (rate * v * Math.max(0, dt)) / 100000;
}

/** Rekuperationsleistung in kW: Gas weg = sanftes Bremsen, Bremse = mehr. */
export function electricRegenKw(speedMs: number, throttle: number, brake: number): number {
  const v = Math.max(0, speedMs);
  if (v < 1.2) return 0;
  const speedFactor = Math.min(1, v / 10);
  let kw = 0;
  if (throttle < 0.05) kw += 16;
  if (brake > 0.03 && throttle < 0.05) kw += 36 * Math.min(1, brake);
  return kw * speedFactor;
}

/** Zurückgewonnene Energie für einen Zeitschritt in kWh. */
export function electricRegenKwh(spec: VehicleSpec, speedMs: number, throttle: number, brake: number, dt: number): number {
  const km = electricRegenKw(speedMs, throttle, brake);
  const prof = electricProfile(spec);
  if (!prof || km <= 0) return 0;
  return Math.min(prof.capacityKwh, (km * Math.max(0, dt)) / 3600);
}

/** Geschätzte Restreichweite in km bei aktuellem/normiertem Verbrauch. */
export function batteryRangeKm(spec: VehicleSpec, kwh: number, consumptionKwh100?: number): number {
  const prof = electricProfile(spec);
  if (!prof) return 0;
  const rate = Math.max(3, consumptionKwh100 && consumptionKwh100 > 0 ? consumptionKwh100 : prof.baseKwhPer100);
  return Math.max(0, (Math.max(0, kwh) / rate) * 100);
}

export function batteryPercent(spec: VehicleSpec, kwh: number): number {
  const prof = electricProfile(spec);
  if (!prof) return 0;
  return Math.min(100, Math.max(0, (kwh / prof.capacityKwh) * 100));
}

export function isBatteryLow(spec: VehicleSpec, kwh: number): boolean {
  return batteryPercent(spec, kwh) <= LOW_BATTERY_PERCENT + 1e-6;
}

export function isBatteryEmpty(kwh: number): boolean {
  return kwh <= EMPTY_BATTERY_KWH;
}

// ---------- Ladestationen ----------

export interface ChargingStation {
  id: string;
  name: string;
  /** Hofmitte (x, z). */
  x: number;
  z: number;
  /** Drehung des Hofs (0 = Front/Schild schaut nach +z). */
  rot: number;
  /** Radius, in dem das Laden-Panel aufgeht. */
  radius: number;
  /** Preis in €/kWh. */
  pricePerKwh: number;
  /** Ladeleistung in kWh pro Sekunde (Spielzeit). */
  kwhPerSec: number;
  access: ReadonlyArray<{ x: number; z: number }>;
}

export const CHARGING_STATIONS: readonly ChargingStation[] = [
  {
    id: 'stadt',
    name: 'Stadtlader',
    x: 165,
    z: 145.5,
    rot: 0.227,
    radius: 15,
    pricePerKwh: 1.6,
    kwhPerSec: 3.2,
    access: [{ x: 168, z: 155 }, { x: 166, z: 163 }, { x: 162, z: 170 }],
  },
  {
    id: 'autobahn',
    name: 'Raststrom Ost',
    x: 444,
    z: 255.8,
    rot: -0.094,
    radius: 15,
    pricePerKwh: 1.75,
    kwhPerSec: 3.8,
    access: [{ x: 444, z: 265 }, { x: 446, z: 275 }, { x: 450, z: 285 }],
  },
  {
    id: 'dorf',
    name: 'Dorfstrom',
    x: 298.7,
    z: 581.8,
    rot: -2.134,
    radius: 15,
    pricePerKwh: 1.5,
    kwhPerSec: 2.8,
    access: [{ x: 289, z: 576 }, { x: 282, z: 568 }, { x: 276, z: 560 }],
  },
];

export function getChargingStation(id: string): ChargingStation | null {
  return CHARGING_STATIONS.find((s) => s.id === id) ?? null;
}

export interface ChargingStationNearInfo {
  id: string;
  name: string;
  pricePerKwh: number;
  kwhPerSec: number;
  distance: number;
  near: boolean;
  radius: number;
}

export function chargingStationNear(x: number, z: number): ChargingStationNearInfo | null {
  let best: { st: ChargingStation; distance: number } | null = null;
  for (const st of CHARGING_STATIONS) {
    const d = Math.hypot(st.x - x, st.z - z);
    if (!best || d < best.distance) best = { st, distance: d };
  }
  if (!best) return null;
  return {
    id: best.st.id,
    name: best.st.name,
    pricePerKwh: best.st.pricePerKwh,
    kwhPerSec: best.st.kwhPerSec,
    distance: Math.round(best.distance * 10) / 10,
    near: best.distance <= best.st.radius,
    radius: best.st.radius,
  };
}

/** Was eine Ladung kostet (20–40 €) und wie lange sie dauert (2,5–12 s). */
export function chargePlan(
  spec: VehicleSpec,
  kwh: number,
  pricePerKwh: number,
  kwhPerSec: number,
): { kwh: number; cost: number; durationSec: number } {
  const prof = electricProfile(spec);
  if (!prof) return { kwh: 0, cost: 0, durationSec: 0 };
  const missing = Math.max(0, prof.capacityKwh - Math.max(0, kwh));
  const rounded = Math.round(missing * 10) / 10;
  const kwhToFill = rounded > 0.1 ? Math.min(missing, rounded) : 0;
  if (kwhToFill <= 0) return { kwh: 0, cost: 0, durationSec: 0 };
  const cost = Math.max(20, Math.min(40, Math.round(kwhToFill * pricePerKwh)));
  const durationSec = Math.max(2.5, Math.min(12, kwhToFill / Math.max(1, kwhPerSec)));
  return { kwh: kwhToFill, cost, durationSec };
}

// ---------- Akkustand pro Fahrzeug ----------

export interface BatteryEntry {
  kwh: number;
}

export interface ElectricStore {
  vehicles: Partial<Record<VehicleId, BatteryEntry>>;
}

export function emptyElectricStore(): ElectricStore {
  return { vehicles: {} };
}

export function batteryEntry(store: ElectricStore, spec: VehicleSpec): BatteryEntry {
  const prof = electricProfile(spec);
  const cap = prof?.capacityKwh ?? 0;
  const raw = store.vehicles[spec.id];
  if (!raw) return { kwh: cap };
  return { kwh: Math.min(cap, Math.max(0, Number.isFinite(raw.kwh) ? raw.kwh : cap)) };
}

export function setBatteryKwh(store: ElectricStore, spec: VehicleSpec, kwh: number): ElectricStore {
  const prof = electricProfile(spec);
  const cap = prof?.capacityKwh ?? 0;
  return { vehicles: { ...store.vehicles, [spec.id]: { kwh: Math.min(cap, Math.max(0, kwh)) } } };
}

export function parseElectricStore(raw: string | null): ElectricStore {
  if (!raw) return emptyElectricStore();
  try {
    const data = JSON.parse(raw) as { vehicles?: Record<string, unknown> };
    const store = emptyElectricStore();
    if (!data || typeof data !== 'object' || !data.vehicles || typeof data.vehicles !== 'object') return store;
    for (const [key, value] of Object.entries(data.vehicles)) {
      if (!(VEHICLE_IDS as readonly string[]).includes(key) || !value || typeof value !== 'object') continue;
      const id = key as VehicleId;
      const spec = getVehicle(id);
      const prof = electricProfile(spec);
      if (!prof) continue;
      const v = value as { k?: unknown };
      const kwh = typeof v.k === 'number' && Number.isFinite(v.k) ? Math.min(prof.capacityKwh, Math.max(0, v.k)) : prof.capacityKwh;
      store.vehicles[id] = { kwh };
    }
    return store;
  } catch {
    return emptyElectricStore();
  }
}

export function serializeElectricStore(store: ElectricStore): string {
  const vehicles: Record<string, { k: number }> = {};
  for (const [id, entry] of Object.entries(store.vehicles)) {
    if (!entry) continue;
    vehicles[id] = { k: Math.round(entry.kwh * 100) / 100 };
  }
  return JSON.stringify({ v: 1, vehicles });
}
