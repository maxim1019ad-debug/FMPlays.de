/**
 * Vollgas v1.26: Schaden, Folgen und Reparatur (reine Logik, ohne Three.js).
 * Zustand 100 % -> 0 %, Schaden je Aufprall, Leistungs-/Lenkverlust, Motorstottern und Reparatur.
 */
import { getVehicle, type VehicleId, type VehicleSpec } from './vehicles.ts';

export const DAMAGE_STORAGE_KEY = 'fmplays_vollgas_damage_v1';
/** Reparatur kostet 40 € pro fehlendem Prozentpunkt. */
export const REPAIR_COST_PER_PERCENT = 40;
/** Unter 15 km/h Aufprallgeschwindigkeit gibt es keinen Schaden. */
export const DAMAGE_MIN_IMPACT_KMH = 15;

export type ImpactKind = 'wall' | 'traffic' | 'police' | 'landing';

/** Schadensfaktor je Aufprallart: Wand am härtesten, Auto-Kontakt am leichtesten. */
export const IMPACT_DAMAGE_FACTOR: Record<ImpactKind, number> = {
  wall: 0.9,
  traffic: 0.7,
  police: 0.8,
  landing: 0.85,
};

/** Zustand je Fahrzeug (0..100); fehlende Einträge bedeuten 100 %. */
export type DamageStore = Record<string, number>;

export function emptyDamageStore(): DamageStore {
  return {};
}

function clampCondition(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 100;
  return Math.min(100, Math.max(0, n));
}

export function conditionFor(store: DamageStore, id: VehicleId): number {
  const raw = store[id];
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 100;
  return clampCondition(raw);
}

function withCondition(store: DamageStore, id: VehicleId, condition: number): DamageStore {
  const next: DamageStore = { ...store };
  const c = clampCondition(condition);
  if (c >= 100) delete next[id];
  else next[id] = c;
  return next;
}

/** Liest den Schadensspeicher; kaputte oder fremde Einträge werden ignoriert. */
export function parseDamageStore(raw: string | null | undefined): DamageStore {
  if (!raw) return emptyDamageStore();
  try {
    const data = JSON.parse(raw) as { cars?: unknown };
    const cars = data?.cars;
    if (!cars || typeof cars !== 'object') return emptyDamageStore();
    const store: DamageStore = {};
    for (const [id, value] of Object.entries(cars as Record<string, unknown>)) {
      const spec = getVehicle(id as VehicleId);
      if (spec.id !== id || typeof value !== 'number' || !Number.isFinite(value)) continue;
      const c = clampCondition(value);
      if (c < 100) store[id] = c;
    }
    return store;
  } catch {
    return emptyDamageStore();
  }
}

export function serializeDamageStore(store: DamageStore): string {
  const cars: Record<string, number> = {};
  for (const [id, value] of Object.entries(store)) {
    const spec = getVehicle(id as VehicleId);
    if (spec.id !== id) continue;
    const c = clampCondition(value);
    if (c < 100) cars[id] = c;
  }
  return JSON.stringify({ v: 1, cars });
}

/** Schaden in Prozentpunkten für einen Aufprall; 0 unter 15 km/h. */
export function damageForImpact(impactKmh: number, kind: ImpactKind): number {
  if (!Number.isFinite(impactKmh) || impactKmh <= DAMAGE_MIN_IMPACT_KMH) return 0;
  const factor = IMPACT_DAMAGE_FACTOR[kind] ?? IMPACT_DAMAGE_FACTOR.wall;
  return Math.max(1, Math.round((impactKmh - DAMAGE_MIN_IMPACT_KMH) * factor));
}

export interface ImpactResult {
  store: DamageStore;
  condition: number;
  damage: number;
  impactKmh: number;
  kind: ImpactKind;
}

/** Zieht Schaden vom Zustand eines Fahrzeugs ab (nie unter 0). */
export function applyImpactDamage(store: DamageStore, id: VehicleId, impactKmh: number, kind: ImpactKind): ImpactResult {
  const spec = getVehicle(id);
  if (spec.id !== id) return { store, condition: 100, damage: 0, impactKmh, kind };
  const damage = damageForImpact(impactKmh, kind);
  const before = conditionFor(store, id);
  if (damage <= 0 || before <= 0) return { store, condition: before, damage: 0, impactKmh, kind };
  const after = Math.max(0, before - damage);
  return {
    store: withCondition(store, id, after),
    condition: after,
    damage: before - after,
    impactKmh,
    kind,
  };
}

export interface RepairQuote {
  cost: number;
  missingPercent: number;
}

/** Reparaturpreis aus dem aktuellen Zustand. */
export function repairQuote(condition: number): RepairQuote {
  const c = clampCondition(condition);
  const missingPercent = 100 - c;
  return { cost: missingPercent * REPAIR_COST_PER_PERCENT, missingPercent };
}

export type RepairResult =
  | { ok: true; store: DamageStore; money: number; cost: number }
  | { ok: false; reason: 'not-needed' | 'not-enough-money' | 'unknown'; shortfall: number; cost: number };

/** Repariert ein Fahrzeug auf 100 %, zieht das Geld nur bei Erfolg ab. */
export function repairVehicle(store: DamageStore, id: VehicleId, money: number): RepairResult {
  const spec = getVehicle(id);
  if (spec.id !== id) return { ok: false, reason: 'unknown', shortfall: 0, cost: 0 };
  const quote = repairQuote(conditionFor(store, id));
  if (quote.missingPercent <= 0) return { ok: false, reason: 'not-needed', shortfall: 0, cost: 0 };
  const funds = Math.max(0, Math.floor(Number.isFinite(money) ? money : 0));
  if (funds < quote.cost) {
    return { ok: false, reason: 'not-enough-money', shortfall: quote.cost - funds, cost: quote.cost };
  }
  return {
    ok: true,
    store: withCondition(store, id, 100),
    money: funds - quote.cost,
    cost: quote.cost,
  };
}

export type DamageLevel = 'none' | 'light' | 'heavy' | 'critical' | 'dead';

export interface DamageModifiers {
  level: DamageLevel;
  /** Faktor auf Motorleistung/Drehmoment und Beschleunigung. */
  powerFactor: number;
  /** Faktor auf Höchstgeschwindigkeit. */
  maxSpeedFactor: number;
  /** Faktor auf den maximalen Lenkwinkel. */
  steerFactor: number;
  /** Qualmdichte am Heck (0 = kein Qualm). */
  smoke: number;
  /** Motor kann bei zu viel Gas ausgehen. */
  stall: boolean;
}

/** Folgen nach Schwellen: ab 80 % nichts, unter 80 leicht, unter 50 stark, unter 25 Qualm, unter 10 Stottern. */
export function damageLevel(condition: number): DamageLevel {
  const c = clampCondition(condition);
  if (c >= 80) return 'none';
  if (c >= 50) return 'light';
  if (c >= 25) return 'heavy';
  if (c >= 10) return 'critical';
  return 'dead';
}

export function damageModifiers(condition: number): DamageModifiers {
  const c = clampCondition(condition);
  const level = damageLevel(c);
  const smoke = c < 25 ? Math.min(2, 0.75 + ((25 - c) / 25) * 1.25) : 0;
  if (level === 'none') {
    return { level, powerFactor: 1, maxSpeedFactor: 1, steerFactor: 1, smoke: 0, stall: false };
  }
  if (level === 'light') {
    return { level, powerFactor: 0.88, maxSpeedFactor: 0.95, steerFactor: 0.9, smoke: 0, stall: false };
  }
  if (level === 'heavy') {
    return { level, powerFactor: 0.62, maxSpeedFactor: 0.62, steerFactor: 0.62, smoke: 0, stall: false };
  }
  if (level === 'critical') {
    return { level, powerFactor: 0.48, maxSpeedFactor: 0.5, steerFactor: 0.55, smoke, stall: false };
  }
  return { level, powerFactor: 0.32, maxSpeedFactor: 0.4, steerFactor: 0.5, smoke, stall: true };
}

/** Wendet den Zustand auf die Fahrwerte an (reine Kopie; bei 80 %+ unverändert). */
export function applyDamageToSpec(spec: VehicleSpec, condition: number): VehicleSpec {
  const mods = damageModifiers(condition);
  if (mods.level === 'none') return spec;
  return {
    ...spec,
    tire: { ...spec.tire },
    torquePeak: spec.torquePeak * mods.powerFactor,
    accel: spec.accel * mods.powerFactor,
    maxSpeed: spec.maxSpeed * mods.maxSpeedFactor,
    steerMax: spec.steerMax * mods.steerFactor,
    ps: Math.round(spec.ps * mods.powerFactor),
  };
}

export interface StallState {
  cutoff: boolean;
  releaseTime: number;
  stutterTime: number;
}

export function initialStallState(): StallState {
  return { cutoff: false, releaseTime: 0, stutterTime: 0 };
}

export interface StallStep {
  state: StallState;
  /** Tatsächlich angenommener Gaspedalwert (0 = Motor aus). */
  throttle: number;
  cutoff: boolean;
  stuttering: boolean;
}

/**
 * Motorstottern unter 10 % Zustand: bei mehr als 55 % Gas stottert der Motor und geht nach 0,7 s aus.
 * Im Aus-Zustand rollt das Auto aus (Gas 0); erst wenn das Gas unter 25 % fällt, startet er nach 0,35 s wieder.
 */
export function stepStallState(prev: StallState, condition: number, throttle: number, dt: number): StallStep {
  const c = clampCondition(condition);
  const step = Math.max(0, dt);
  const thr = Math.min(1, Math.max(0, throttle));
  if (c >= 10) {
    return { state: initialStallState(), throttle: thr, cutoff: false, stuttering: false };
  }
  if (prev.cutoff) {
    const releaseTime = thr <= 0.25 ? prev.releaseTime + step : 0;
    if (releaseTime >= 0.35) {
      return { state: initialStallState(), throttle: thr, cutoff: false, stuttering: false };
    }
    return { state: { cutoff: true, releaseTime, stutterTime: 0 }, throttle: 0, cutoff: true, stuttering: false };
  }
  if (thr > 0.55) {
    const stutterTime = prev.stutterTime + step;
    if (stutterTime >= 0.7) {
      return { state: { cutoff: true, releaseTime: 0, stutterTime: 0 }, throttle: 0, cutoff: true, stuttering: false };
    }
    return { state: { cutoff: false, releaseTime: 0, stutterTime }, throttle: thr * 0.55, cutoff: false, stuttering: true };
  }
  return {
    state: { cutoff: false, releaseTime: 0, stutterTime: Math.max(0, prev.stutterTime - step * 0.5) },
    throttle: thr,
    cutoff: false,
    stuttering: false,
  };
}
