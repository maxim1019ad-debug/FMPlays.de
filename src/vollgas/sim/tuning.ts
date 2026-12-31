import { getVehicle, type VehicleId, type VehicleSpec } from './vehicles.ts';
import { createVehicleState, makeInput, stepVehicle } from './physics.ts';

/**
 * Vollgas v0.9: Werkstatt und Tuning (reine Logik, ohne Three.js).
 * Tuning wirkt auf die echten Physikwerte: Drehmoment (Motor), Reifen-Haftung (Reifen),
 * Höchstgeschwindigkeit (Getriebe) und Bremskraft-Faktor (Bremsen). Lack ist nur Optik.
 */

export const TUNING_STORAGE_KEY = 'fmplays_vollgas_tuning_v1';
export const TUNING_MAX_LEVEL = 3;
export const PAINT_COST = 1200;

export type TuningCategory = 'engine' | 'tires' | 'gearbox' | 'brakes';
export const TUNING_CATEGORIES: TuningCategory[] = ['engine', 'tires', 'gearbox', 'brakes'];

export const TUNING_LABEL: Record<TuningCategory, string> = {
  engine: 'Motor',
  tires: 'Reifen',
  gearbox: 'Getriebe',
  brakes: 'Bremsen',
};

export const TUNING_DESC: Record<TuningCategory, string> = {
  engine: 'Mehr Leistung und bessere Beschleunigung',
  tires: 'Mehr Grip und kürzerer Bremsweg',
  gearbox: 'Höhere Endgeschwindigkeit',
  brakes: 'Bessere Verzögerung',
};

/** Kosten je Stufe (Index = Stufe vor dem Kauf, 0 bis 2). Steigen pro Stufe. */
export const TUNING_COSTS: Record<TuningCategory, readonly number[]> = {
  engine: [2500, 5000, 9000],
  tires: [1800, 3600, 6500],
  gearbox: [2200, 4400, 7800],
  brakes: [1500, 3000, 5500],
};

/** Wirkung je Stufe auf die Physikwerte. */
export const TUNING_EFFECT = {
  /** Motor: Drehmoment +14 % je Stufe. */
  engineTorque: 0.14,
  /** Motor: angezeigte PS +12 % je Stufe, Beschleunigungswert +10 % je Stufe. */
  enginePs: 0.12,
  engineAccel: 0.1,
  /** Reifen: Reibwert mu +7 % je Stufe. */
  tiresMu: 0.07,
  /** Getriebe: Höchstgeschwindigkeit +6 % je Stufe. */
  gearboxTop: 0.06,
  /** Bremsen: Bremskraft-Faktor +12 % je Stufe. */
  brakesBoost: 0.12,
} as const;

export interface PaintOption {
  id: string;
  name: string;
  color: number;
}

/** Lackpalette: freie Farbwahl, kostet einmal pro Wahl. */
export const PAINT_PALETTE: PaintOption[] = [
  { id: 'rubin', name: 'Rubinrot', color: 0xb3261e },
  { id: 'bernstein', name: 'Bernstein', color: 0xf2c230 },
  { id: 'ozean', name: 'Ozeanblau', color: 0x1f6f9c },
  { id: 'wald', name: 'Waldgrün', color: 0x2f6b45 },
  { id: 'nacht', name: 'Nachtschwarz', color: 0x1b1e26 },
  { id: 'perle', name: 'Perlweiß', color: 0xe8e6df },
  { id: 'violett', name: 'Violett', color: 0x6a3fa0 },
  { id: 'kupfer', name: 'Kupfer', color: 0xb46a35 },
];

export function paintOption(color: number | null | undefined): PaintOption | null {
  if (color === null || color === undefined) return null;
  return PAINT_PALETTE.find((p) => p.color === color) ?? null;
}

export interface CarTuning {
  engine: number;
  tires: number;
  gearbox: number;
  brakes: number;
  /** Gewählte Lackfarbe (Hex) oder null für die Serienfarbe. */
  paint: number | null;
}

export type TuningStore = Record<string, CarTuning>;

export function emptyCarTuning(): CarTuning {
  return { engine: 0, tires: 0, gearbox: 0, brakes: 0, paint: null };
}

export function emptyTuning(): TuningStore {
  return {};
}

export function tuningFor(store: TuningStore, id: VehicleId): CarTuning {
  const raw = store[id];
  if (!raw) return emptyCarTuning();
  return {
    engine: clampLevel(raw.engine),
    tires: clampLevel(raw.tires),
    gearbox: clampLevel(raw.gearbox),
    brakes: clampLevel(raw.brakes),
    paint: typeof raw.paint === 'number' && Number.isFinite(raw.paint) ? raw.paint : null,
  };
}

function clampLevel(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(TUNING_MAX_LEVEL, n);
}

/** Liest den Tuning-Speicher; kaputte Daten ergeben leere Stände. Jedes Auto hat seinen eigenen Stand. */
export function parseTuning(raw: string | null | undefined): TuningStore {
  if (!raw) return emptyTuning();
  try {
    const data = JSON.parse(raw) as { cars?: unknown };
    const cars = data?.cars;
    if (!cars || typeof cars !== 'object') return emptyTuning();
    const store: TuningStore = {};
    for (const [id, value] of Object.entries(cars as Record<string, unknown>)) {
      const spec = getVehicle(id as VehicleId);
      if (spec.id !== id || !value || typeof value !== 'object') continue;
      const v = value as Record<string, unknown>;
      store[id] = {
        engine: clampLevel(v.engine),
        tires: clampLevel(v.tires),
        gearbox: clampLevel(v.gearbox),
        brakes: clampLevel(v.brakes),
        paint: typeof v.paint === 'number' && Number.isFinite(v.paint) ? v.paint : null,
      };
    }
    return store;
  } catch {
    return emptyTuning();
  }
}

export function serializeTuning(store: TuningStore): string {
  const cars: Record<string, CarTuning> = {};
  for (const [id, value] of Object.entries(store)) {
    const spec = getVehicle(id as VehicleId);
    if (spec.id !== id) continue;
    cars[id] = tuningFor(store, id as VehicleId);
  }
  return JSON.stringify({ v: 1, cars });
}

/** Kosten der nächsten Stufe oder null, wenn die Stufe schon maximal ist. */
export function upgradeCost(category: TuningCategory, currentLevel: number): number | null {
  const level = clampLevel(currentLevel);
  if (level >= TUNING_MAX_LEVEL) return null;
  return TUNING_COSTS[category][level] ?? null;
}

export type UpgradeResult =
  | { ok: true; store: TuningStore; money: number; cost: number; level: number }
  | { ok: false; reason: 'max' | 'not-enough-money' | 'unknown'; shortfall: number; cost: number };

function withCar(store: TuningStore, id: VehicleId, car: CarTuning): TuningStore {
  return { ...store, [id]: car };
}

/** Kauft die nächste Stufe einer Kategorie für ein Auto. Zieht das Geld nur bei Erfolg ab. */
export function buyUpgrade(store: TuningStore, vehicleId: VehicleId, category: TuningCategory, money: number): UpgradeResult {
  if (!TUNING_CATEGORIES.includes(category)) return { ok: false, reason: 'unknown', shortfall: 0, cost: 0 };
  const spec = getVehicle(vehicleId);
  if (spec.id !== vehicleId) return { ok: false, reason: 'unknown', shortfall: 0, cost: 0 };
  const car = tuningFor(store, vehicleId);
  const level = car[category];
  const cost = upgradeCost(category, level);
  if (cost === null) return { ok: false, reason: 'max', shortfall: 0, cost: 0 };
  const funds = Math.max(0, Math.floor(Number.isFinite(money) ? money : 0));
  if (funds < cost) return { ok: false, reason: 'not-enough-money', shortfall: cost - funds, cost };
  const next: CarTuning = { ...car, [category]: level + 1 };
  return { ok: true, store: withCar(store, vehicleId, next), money: funds - cost, cost, level: level + 1 };
}

export type PaintResult =
  | { ok: true; store: TuningStore; money: number; cost: number; paint: number }
  | { ok: false; reason: 'same' | 'not-enough-money' | 'unknown'; shortfall: number; cost: number };

/** Kauft eine Lackfarbe (kostet einmal pro Wahl). */
export function buyPaint(store: TuningStore, vehicleId: VehicleId, color: number, money: number): PaintResult {
  const spec = getVehicle(vehicleId);
  if (spec.id !== vehicleId) return { ok: false, reason: 'unknown', shortfall: 0, cost: 0 };
  if (!PAINT_PALETTE.some((p) => p.color === color)) return { ok: false, reason: 'unknown', shortfall: 0, cost: 0 };
  const car = tuningFor(store, vehicleId);
  if (car.paint === color) return { ok: false, reason: 'same', shortfall: 0, cost: 0 };
  const funds = Math.max(0, Math.floor(Number.isFinite(money) ? money : 0));
  if (funds < PAINT_COST) return { ok: false, reason: 'not-enough-money', shortfall: PAINT_COST - funds, cost: PAINT_COST };
  return { ok: true, store: withCar(store, vehicleId, { ...car, paint: color }), money: funds - PAINT_COST, cost: PAINT_COST, paint: color };
}

/** Setzt den Lack zurück auf die Serienfarbe (kostenlos, z.B. für Tests/Verwaltung). */
export function resetPaint(store: TuningStore, vehicleId: VehicleId): TuningStore {
  const spec = getVehicle(vehicleId);
  if (spec.id !== vehicleId) return store;
  const car = tuningFor(store, vehicleId);
  if (car.paint === null) return store;
  return withCar(store, vehicleId, { ...car, paint: null });
}

/** Wendet den Tuning-Stand eines Autos auf seine Fahrwerte an (reine Kopie, Original bleibt unverändert). */
export function applyTuning(spec: VehicleSpec, tuning: CarTuning | undefined): VehicleSpec {
  const car = tuning ?? emptyCarTuning();
  const engine = clampLevel(car.engine);
  const tires = clampLevel(car.tires);
  const gearbox = clampLevel(car.gearbox);
  const brakes = clampLevel(car.brakes);
  const tuned: VehicleSpec = {
    ...spec,
    tire: { ...spec.tire },
    torquePeak: spec.torquePeak * (1 + TUNING_EFFECT.engineTorque * engine),
    ps: Math.round(spec.ps * (1 + TUNING_EFFECT.enginePs * engine)),
    accel: spec.accel * (1 + TUNING_EFFECT.engineAccel * engine),
    redline: spec.redline + engine * 250,
    maxSpeed: spec.maxSpeed * (1 + TUNING_EFFECT.gearboxTop * gearbox),
    grip: spec.grip * (1 + TUNING_EFFECT.tiresMu * tires),
    brake: spec.brake * (1 + TUNING_EFFECT.brakesBoost * brakes),
    brakeBoost: 1 + TUNING_EFFECT.brakesBoost * brakes,
    paint: car.paint ?? spec.paint,
  };
  tuned.tire.mu = spec.tire.mu * (1 + TUNING_EFFECT.tiresMu * tires);
  return tuned;
}

/** Getunte Fahrwerte eines Autos aus dem Speicher. */
export function tunedSpecFor(store: TuningStore, id: VehicleId): VehicleSpec {
  return applyTuning(getVehicle(id), tuningFor(store, id));
}

/** 0 bis 100 km/h in Sekunden, aus der echten Physik simuliert (Vollgas, trockene Straße). */
export function estimateZeroToHundred(spec: VehicleSpec): number {
  const state = createVehicleState();
  const input = makeInput({ throttle: 1 });
  const opts = { surface: 'road' as const, isBlocked: () => false };
  const target = 100 / 3.6;
  const dt = 1 / 60;
  for (let i = 0; i < 60 * 20; i += 1) {
    stepVehicle(state, input, dt, spec, opts);
    if (state.speed >= target) return Math.round((i + 1) * dt * 100) / 100;
  }
  return 20;
}

/** Bremsweg aus 100 km/h in Metern, aus der echten Physik simuliert. */
export function estimateBrakingDistance(spec: VehicleSpec): number {
  const state = createVehicleState();
  state.speed = 100 / 3.6;
  state.vz = state.speed;
  const input = makeInput({ brake: 1 });
  const opts = { surface: 'road' as const, isBlocked: () => false };
  const dt = 1 / 60;
  let dist = 0;
  for (let i = 0; i < 60 * 12; i += 1) {
    const px = state.x;
    const pz = state.z;
    stepVehicle(state, input, dt, spec, opts);
    dist += Math.hypot(state.x - px, state.z - pz);
    if (state.speed <= 0.5) break;
  }
  return Math.round(dist * 10) / 10;
}

export interface TunedStats {
  base: VehicleSpec;
  tuned: VehicleSpec;
  zeroBase: number;
  zeroTuned: number;
  brakingBase: number;
  brakingTuned: number;
}

/** Vergleich vorher/nachher für Garage und Werkstatt. */
export function statsFor(store: TuningStore, id: VehicleId): TunedStats {
  const base = getVehicle(id);
  const tuned = tunedSpecFor(store, id);
  return {
    base,
    tuned,
    zeroBase: estimateZeroToHundred(base),
    zeroTuned: estimateZeroToHundred(tuned),
    brakingBase: estimateBrakingDistance(base),
    brakingTuned: estimateBrakingDistance(tuned),
  };
}
