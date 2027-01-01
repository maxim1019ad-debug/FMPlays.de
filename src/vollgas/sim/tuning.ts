import { getVehicle, type VehicleId, type VehicleSpec } from './vehicles.ts';
import { createVehicleState, makeInput, stepVehicle } from './physics.ts';

/**
 * Vollgas v1.25: Werkstatt und Tuning (reine Logik, ohne Three.js).
 * Tuning wirkt auf die echten Physikwerte: Motor (Leistung, Höchsttempo, Beschleunigung),
 * Reifen (Grip, Bremsweg), Fahrwerk (Dämpfung, Wanken, Hochtempo-Stabilität). Lack ist Optik.
 */

export const TUNING_STORAGE_KEY = 'fmplays_vollgas_tuning_v1';
export const TUNING_MAX_LEVEL = 3;
export const PAINT_COST = 1200;

export type TuningCategory = 'engine' | 'tires' | 'suspension';
export const TUNING_CATEGORIES: TuningCategory[] = ['engine', 'tires', 'suspension'];

export const TUNING_LABEL: Record<TuningCategory, string> = {
  engine: 'Motor',
  tires: 'Reifen',
  suspension: 'Fahrwerk',
};

export const TUNING_DESC: Record<TuningCategory, string> = {
  engine: 'Mehr Leistung: +8 % / +16 % / +25 % Höchsttempo und Beschleunigung',
  tires: 'Mehr Grip in Kurven und kürzerer Bremsweg',
  suspension: 'Weniger Aufschaukeln, stabiler bei hohem Tempo',
};

/** Kosten je Stufe (Index = Stufe vor dem Kauf, 0 bis 2). Steigen pro Stufe. */
export const TUNING_COSTS: Record<TuningCategory, readonly number[]> = {
  engine: [2500, 5000, 9000],
  tires: [1800, 3600, 6500],
  suspension: [2000, 4000, 7200],
};

/** Motor-Bonus je Stufe: exakt +8 % / +16 % / +25 % (Stufe 0 bis 3). */
export const ENGINE_BONUS = [0, 0.08, 0.16, 0.25] as const;

/** Wirkung je Stufe auf die Physikwerte. */
export const TUNING_EFFECT = {
  /** Reifen: Reibwert mu +6 % je Stufe. */
  tiresMu: 0.06,
  /** Reifen: Bremskraft-Faktor +10 % je Stufe. */
  tiresBrake: 0.1,
  /** Fahrwerk: Dämpfung +12 % je Stufe. */
  suspensionDamping: 0.12,
  /** Fahrwerk: Anti-Roll +12 % je Stufe (weniger Wanken). */
  suspensionAntiRoll: 0.12,
  /** Fahrwerk: Hochtempo-Stabilität +10 % je Stufe (ruhigeres Heck). */
  suspensionHighSpeed: 0.1,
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
  suspension: number;
  /** Gewählte Lackfarbe (Hex) oder null für die Serienfarbe. */
  paint: number | null;
}

export type TuningStore = Record<string, CarTuning>;

export function emptyCarTuning(): CarTuning {
  return { engine: 0, tires: 0, suspension: 0, paint: null };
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
    suspension: clampLevel(raw.suspension),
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
      // v1.25: alte Stände (Getriebe/Bremsen) wandern in Motor/Reifen, jeweils das höhere Level.
      const engine = Math.max(clampLevel(v.engine), clampLevel(v.gearbox));
      const tires = Math.max(clampLevel(v.tires), clampLevel(v.brakes));
      store[id] = {
        engine,
        tires,
        suspension: clampLevel(v.suspension),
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
  return JSON.stringify({ v: 2, cars });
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

/** Hat dieses Auto irgendeinen Umbau oder Lack? */
export function hasAnyTuning(car: CarTuning): boolean {
  return car.engine + car.tires + car.suspension > 0 || car.paint !== null;
}

/** Kurzer Werkstatt-Zustand für Fahrzeug-Panels. */
export function tuningSummary(car: CarTuning): string {
  if (!hasAnyTuning(car)) return 'Serie';
  const parts = [
    `Motor ${car.engine}/${TUNING_MAX_LEVEL}`,
    `Reifen ${car.tires}/${TUNING_MAX_LEVEL}`,
    `Fahrwerk ${car.suspension}/${TUNING_MAX_LEVEL}`,
  ];
  const paint = paintOption(car.paint);
  if (paint) parts.push(`Lack ${paint.name}`);
  return parts.join(' · ');
}

/** Wendet den Tuning-Stand eines Autos auf seine Fahrwerte an (reine Kopie, Original bleibt unverändert). */
export function applyTuning(spec: VehicleSpec, tuning: CarTuning | undefined): VehicleSpec {
  const car = tuning ?? emptyCarTuning();
  const engine = clampLevel(car.engine);
  const tires = clampLevel(car.tires);
  const suspension = clampLevel(car.suspension);
  const engineBonus = ENGINE_BONUS[engine] ?? 0;
  const tuned: VehicleSpec = {
    ...spec,
    tire: { ...spec.tire },
    torquePeak: spec.torquePeak * (1 + engineBonus),
    ps: Math.round(spec.ps * (1 + engineBonus)),
    accel: spec.accel * (1 + engineBonus),
    redline: spec.redline * (1 + engineBonus),
    maxSpeed: spec.maxSpeed * (1 + engineBonus),
    grip: spec.grip * (1 + TUNING_EFFECT.tiresMu * tires),
    brake: spec.brake * (1 + TUNING_EFFECT.tiresBrake * tires),
    brakeBoost: 1 + TUNING_EFFECT.tiresBrake * tires,
    chassisDamping: 1 + TUNING_EFFECT.suspensionDamping * suspension,
    chassisAntiRoll: 1 + TUNING_EFFECT.suspensionAntiRoll * suspension,
    highSpeedStability: 1 + TUNING_EFFECT.suspensionHighSpeed * suspension,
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

/** Seitenneigung (Wankwinkel) bei 80 km/h und vollem Lenkeinschlag in Grad, maximaler Wert. */
export function estimateRollPeak(spec: VehicleSpec): number {
  const state = createVehicleState();
  state.speed = 80 / 3.6;
  state.vz = state.speed;
  const input = makeInput({ throttle: 0.3, steer: 1 });
  const opts = { surface: 'road' as const, isBlocked: () => false };
  const dt = 1 / 60;
  let peak = 0;
  for (let i = 0; i < 60 * 3; i += 1) {
    stepVehicle(state, input, dt, spec, opts);
    peak = Math.max(peak, Math.abs(state.roll));
  }
  return Math.round(((peak * 180) / Math.PI) * 100) / 100;
}

/** Wie ruhig das Heck bei 130 km/h nach einem Lenkstoß bleibt: Gierrate in Grad/s nach 0,7 s (kleiner = stabiler). */
export function estimateHighSpeedYaw(spec: VehicleSpec): number {
  const state = createVehicleState();
  state.speed = 130 / 3.6;
  state.vz = state.speed;
  state.yawRate = 0.7;
  const input = makeInput({ throttle: 0.25 });
  const opts = { surface: 'road' as const, isBlocked: () => false };
  const dt = 1 / 60;
  for (let i = 0; i < 42; i += 1) {
    stepVehicle(state, input, dt, spec, opts);
  }
  return Math.round((Math.abs(state.yawRate) * 180) / Math.PI);
}

export interface TunedStats {
  base: VehicleSpec;
  tuned: VehicleSpec;
  zeroBase: number;
  zeroTuned: number;
  brakingBase: number;
  brakingTuned: number;
  rollBase: number;
  rollTuned: number;
  yawBase: number;
  yawTuned: number;
}

/** Vergleich vorher/nachher für Garage und Werkstatt. */
export function statsFor(store: TuningStore, id: VehicleId): TunedStats {
  const base = getVehicle(id);
  const tuned = tunedSpecFor(store, id);
  const car = tuningFor(store, id);
  const suspOnly = applyTuning(base, { ...emptyCarTuning(), suspension: car.suspension });
  return {
    base,
    tuned,
    zeroBase: estimateZeroToHundred(base),
    zeroTuned: estimateZeroToHundred(tuned),
    brakingBase: estimateBrakingDistance(base),
    brakingTuned: estimateBrakingDistance(tuned),
    rollBase: estimateRollPeak(base),
    rollTuned: estimateRollPeak(suspOnly),
    yawBase: estimateHighSpeedYaw(base),
    yawTuned: estimateHighSpeedYaw(suspOnly),
  };
}
