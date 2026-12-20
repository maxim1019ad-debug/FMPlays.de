/**
 * Gebrauchtwagen-Zustand (v7.5): Zustand, Kilometerstand und Kfz-Brief/Papiere.
 * Rein, ohne Three/DOM – wirkt in Physik/Spec, Preis, Garage und Anzeige.
 */
import type { VehicleSpec } from './vehicleData.ts';

export interface VehicleCondition {
  /** Zustand in Prozent (0..100). */
  percent: number;
  /** Kilometerstand (km). */
  mileage: number;
  /** Echter Kfz-Brief/Papiere vorhanden (erhöht den Verkaufswert um 25 %). */
  papers: boolean;
}

export const DEFAULT_VEHICLE_CONDITION: Readonly<VehicleCondition> = {
  percent: 100,
  mileage: 0,
  papers: false,
};

/** Aufschlag mit Kfz-Brief/Papieren (gilt bei Hehler, Garage und Auktion). */
export const TITLE_PAPERS_BONUS = 1.25;

function clamp(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeVehicleCondition(raw: unknown): VehicleCondition {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ...DEFAULT_VEHICLE_CONDITION };
  const r = raw as Record<string, unknown>;
  return {
    percent: Math.round(clamp(r.percent, 100, 0, 100)),
    mileage: Math.round(clamp(r.mileage, 0, 0, 1_000_000)),
    papers: r.papers === true,
  };
}

/** Leistungsfaktor aus dem Zustand: 100 % = 1,0; 0 % = 0,6. */
export function conditionPerformanceFactor(percent: number): number {
  const p = clamp(percent, 100, 0, 100) / 100;
  return 0.6 + 0.4 * p;
}

/** Zustand als kurzer Text. */
export function conditionLabel(percent: number): string {
  const p = clamp(percent, 100, 0, 100);
  if (p >= 90) return 'Topzustand';
  if (p >= 70) return 'gut';
  if (p >= 45) return 'gebraucht';
  if (p >= 20) return 'stark beschädigt';
  return 'Schrott';
}

export function formatMileage(km: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(km) ? km : 0));
  return `${safe.toLocaleString('de-DE')} km`;
}

/** Preisfaktor aus Zustand, Laufleistung und Papieren (für Gebrauchtwagen). */
export function usedCarPriceFactor(condition: Pick<VehicleCondition, 'percent' | 'mileage' | 'papers'>): number {
  const p = clamp(condition.percent, 100, 0, 100) / 100;
  const conditionFactor = 0.35 + 0.65 * p;
  const mileageFactor = Math.min(1, Math.max(0.68, 1 - Math.max(0, condition.mileage) / 400_000));
  const papersFactor = condition.papers ? TITLE_PAPERS_BONUS : 1;
  return conditionFactor * mileageFactor * papersFactor;
}

/** Wendet den Zustand auf die Fahrzeug-Spec an (Leistung, Bremsen, Grip, Anzeige). */
export function applyConditionToSpec<T extends VehicleSpec>(spec: T, condition: Pick<VehicleCondition, 'percent'>): T {
  const factor = conditionPerformanceFactor(condition.percent);
  return {
    ...spec,
    maxSpeed: spec.maxSpeed * factor,
    accel: spec.accel * factor,
    brake: spec.brake * (0.82 + 0.18 * factor),
    grip: spec.grip * (0.85 + 0.15 * factor),
    stats: {
      speed: Math.max(1, Math.round(spec.stats.speed * factor * 10) / 10),
      acceleration: Math.max(1, Math.round(spec.stats.acceleration * factor * 10) / 10),
      handling: Math.max(1, Math.round(spec.stats.handling * (0.85 + 0.15 * factor) * 10) / 10),
    },
  };
}

/** Kurze Anzeige für Menüs/Listen: "78 % (gut) · 142.300 km · Kfz-Brief". */
export function describeVehicleCondition(condition: Partial<VehicleCondition> | undefined): string {
  const clean = sanitizeVehicleCondition(condition);
  const parts = [`${clean.percent} % (${conditionLabel(clean.percent)})`, formatMileage(clean.mileage)];
  if (clean.papers) parts.push('Kfz-Brief dabei');
  return parts.join(' · ');
}
