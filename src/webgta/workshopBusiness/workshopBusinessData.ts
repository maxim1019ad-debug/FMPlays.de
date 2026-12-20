/**
 * Werkstatt als eigener Betrieb (v7.5), rein und ohne Three/DOM.
 * - Werkstatt kaufen, in zwei Stufen ausbauen (mehr Plätze, mehr Verdienst).
 * - Angestellter einstellen: bringt pro Spieltag Einnahmen (offen abholbar).
 * - Autos reparieren, tunen und lackieren gegen Geld (Preise je Ausbaustufe).
 * - Additiver Save unter `workshopBusiness` (alte Stände laden weiter).
 */
import {
  BRAKE_STAGES,
  ENGINE_STAGES,
  PAINT_FINISHES,
  PAINT_TONES,
  TURBO_STAGES,
  paintPrice,
  type PaintFinish,
  type VehicleTuning,
} from '../vehicle/tuning.ts';

export const WORKSHOP_BUSINESS = {
  name: 'Werkstatt Meisterbetrieb Hafenkai',
  shortLabel: 'Werkstatt Hafenkai',
  district: 'Hafenkai · Eisenkai',
  price: 4200,
  upgradeCosts: [2400, 4200] as const,
  /** Tagesertrag des Angestellten je Ausbaustufe (mit Angestellten). */
  employeeIncome: [220, 340, 480] as const,
  employeeHireCost: 1200,
  maxLevel: 3,
  /** Mehr Stellplätze je Ausbaustufe. */
  bays: [1, 2, 3] as const,
  color: '#ff8a3d',
} as const;

export const WORKSHOP_LEVEL_LABELS: readonly string[] = [
  'Einzelwerkstatt (1 Platz)',
  'Meisterbetrieb (2 Plätze)',
  'Großwerkstatt (3 Plätze)',
];

export interface WorkshopBusinessSave {
  owned: boolean;
  /** Ausbaustufe 1..3. */
  level: number;
  employeeHired: boolean;
  lastSettledDay: number;
  pending: number;
  totalEarned: number;
  servicesDone: number;
  totalServiceSpent: number;
}

export function createDefaultWorkshopBusinessSave(): WorkshopBusinessSave {
  return {
    owned: false,
    level: 1,
    employeeHired: false,
    lastSettledDay: 0,
    pending: 0,
    totalEarned: 0,
    servicesDone: 0,
    totalServiceSpent: 0,
  };
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.round(Math.min(max, Math.max(min, n)));
}

export function sanitizeWorkshopBusinessSave(raw: unknown): WorkshopBusinessSave {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return createDefaultWorkshopBusinessSave();
  const r = raw as Record<string, unknown>;
  const owned = r.owned === true;
  const level = owned ? clampInt(r.level, 1, 1, WORKSHOP_BUSINESS.maxLevel) : 1;
  const employeeHired = owned && r.employeeHired === true;
  return {
    owned,
    level,
    employeeHired,
    lastSettledDay: owned ? clampInt(r.lastSettledDay, 0, 0, 1_000_000) : 0,
    pending: owned && employeeHired ? clampInt(r.pending, 0, 0, 1_000_000_000) : 0,
    totalEarned: owned ? clampInt(r.totalEarned, 0, 0, 1e12) : 0,
    servicesDone: owned ? clampInt(r.servicesDone, 0, 0, 1_000_000) : 0,
    totalServiceSpent: owned ? clampInt(r.totalServiceSpent, 0, 0, 1e12) : 0,
  };
}

export function workshopBays(level: number): number {
  const index = Math.max(0, Math.min(WORKSHOP_BUSINESS.bays.length - 1, Math.round(level) - 1));
  return WORKSHOP_BUSINESS.bays[index]!;
}

export function dailyEmployeeIncome(level: number): number {
  const index = Math.max(0, Math.min(WORKSHOP_BUSINESS.employeeIncome.length - 1, Math.round(level) - 1));
  return WORKSHOP_BUSINESS.employeeIncome[index]!;
}

export function workshopUpgradeCost(level: number): number | null {
  if (level >= WORKSHOP_BUSINESS.maxLevel) return null;
  return WORKSHOP_BUSINESS.upgradeCosts[Math.max(0, level - 1)] ?? null;
}

export interface WorkshopBusinessResult {
  ok: boolean;
  message: string;
  cashDelta: number;
  save: WorkshopBusinessSave;
}

function fail(save: WorkshopBusinessSave, message: string): WorkshopBusinessResult {
  return { ok: false, message, cashDelta: 0, save };
}

function clone(save: WorkshopBusinessSave): WorkshopBusinessSave {
  return JSON.parse(JSON.stringify(save)) as WorkshopBusinessSave;
}

/** Tageswechsel: Angestellter bringt pro abgeschlossenem Spieltag Einnahmen. */
export function syncWorkshopBusinessDays(save: WorkshopBusinessSave, currentDay: number): WorkshopBusinessSave {
  const next = clone(save);
  const day = Math.max(1, Math.floor(Number.isFinite(currentDay) ? currentDay : 1));
  if (next.lastSettledDay > day - 1) {
    next.lastSettledDay = day - 1;
    return next;
  }
  while (next.lastSettledDay < day - 1) {
    next.lastSettledDay += 1;
    if (!next.owned || !next.employeeHired) continue;
    const amount = dailyEmployeeIncome(next.level);
    next.pending = Math.min(1_000_000_000, next.pending + amount);
    next.totalEarned = Math.min(1e12, next.totalEarned + amount);
  }
  return next;
}

export function buyWorkshopBusiness(
  save: WorkshopBusinessSave,
  day: number,
  cash: number,
): WorkshopBusinessResult {
  const next = syncWorkshopBusinessDays(save, day);
  if (next.owned) return fail(next, 'Die Werkstatt gehört dir schon.');
  if (!Number.isFinite(cash) || cash < WORKSHOP_BUSINESS.price) {
    return fail(next, `Zu wenig Geld (${WORKSHOP_BUSINESS.price} $ nötig).`);
  }
  next.owned = true;
  next.level = 1;
  next.employeeHired = false;
  next.pending = 0;
  next.lastSettledDay = Math.max(0, Math.floor(day) - 1);
  return {
    ok: true,
    message: `Werkstatt Hafenkai gekauft (${WORKSHOP_BUSINESS.price} $) – jetzt reparieren, tunen und lackieren.`,
    cashDelta: -WORKSHOP_BUSINESS.price,
    save: sanitizeWorkshopBusinessSave(next),
  };
}

export function upgradeWorkshopBusiness(
  save: WorkshopBusinessSave,
  day: number,
  cash: number,
): WorkshopBusinessResult {
  const next = syncWorkshopBusinessDays(save, day);
  if (!next.owned) return fail(next, 'Die Werkstatt gehört dir noch nicht.');
  const cost = workshopUpgradeCost(next.level);
  if (cost === null) return fail(next, 'Die Werkstatt ist maximal ausgebaut.');
  if (!Number.isFinite(cash) || cash < cost) return fail(next, `Zu wenig Geld (${cost} $ nötig).`);
  next.level += 1;
  return {
    ok: true,
    message: `${WORKSHOP_BUSINESS.name}: Stufe ${next.level} (${cost} $) – ${workshopBays(next.level)} Plätze, Angestellter bringt ${dailyEmployeeIncome(next.level)} $ pro Spieltag.`,
    cashDelta: -cost,
    save: sanitizeWorkshopBusinessSave(next),
  };
}

export function hireWorkshopEmployee(
  save: WorkshopBusinessSave,
  day: number,
  cash: number,
): WorkshopBusinessResult {
  const next = syncWorkshopBusinessDays(save, day);
  if (!next.owned) return fail(next, 'Kauf zuerst die Werkstatt.');
  if (next.employeeHired) return fail(next, 'Der Angestellte arbeitet schon bei dir.');
  const cost = WORKSHOP_BUSINESS.employeeHireCost;
  if (!Number.isFinite(cash) || cash < cost) return fail(next, `Zu wenig Geld (${cost} $ nötig).`);
  next.employeeHired = true;
  return {
    ok: true,
    message: `Angestellter eingestellt (${cost} $) – bringt ${dailyEmployeeIncome(next.level)} $ pro Spieltag.`,
    cashDelta: -cost,
    save: sanitizeWorkshopBusinessSave(next),
  };
}

export function collectWorkshopIncome(
  save: WorkshopBusinessSave,
  currentDay: number,
): WorkshopBusinessResult {
  const next = syncWorkshopBusinessDays(save, currentDay);
  if (!next.owned) return fail(next, 'Die Werkstatt gehört dir noch nicht.');
  if (!next.employeeHired) return fail(next, 'Stell zuerst einen Angestellten ein.');
  const amount = Math.round(next.pending);
  if (amount <= 0) return fail(next, 'Nichts abzuholen – Einnahmen kommen beim Tageswechsel dazu.');
  next.pending = 0;
  return {
    ok: true,
    message: `Werkstatt-Einnahmen abgeholt: +${amount} $.`,
    cashDelta: amount,
    save: sanitizeWorkshopBusinessSave(next),
  };
}

/* ------------------------------------------------------------------ Leistungen */

export type WorkshopServiceRequest =
  | { kind: 'repair'; health: number; maxHealth: number }
  | { kind: 'tune'; part: 'engine' | 'turbo' | 'brakes'; tuning: VehicleTuning }
  | { kind: 'paint'; tuning: VehicleTuning; finish?: PaintFinish; toneId?: string };

export interface WorkshopServiceResult {
  ok: boolean;
  message: string;
  cost: number;
  save: WorkshopBusinessSave;
  /** Neue Werte (nur für die angeforderte Leistung gesetzt). */
  repairTo?: number;
  tuning?: VehicleTuning;
}

function levelDiscount(level: number): number {
  return 1 - Math.min(0.2, (Math.max(1, level) - 1) * 0.1);
}

/** Reparaturkosten: anteilig zum fehlenden Zustand, mit Rabatt je Ausbaustufe. */
export function repairServiceCost(health: number, maxHealth: number, level: number): number {
  const max = Math.max(1, Number.isFinite(maxHealth) ? maxHealth : 1);
  const missing = Math.max(0, Math.min(1, 1 - (Number.isFinite(health) ? health : 0) / max));
  if (missing <= 0.002) return 0;
  const raw = Math.max(40, missing * 420) * levelDiscount(level);
  return Math.max(30, Math.round(raw / 5) * 5);
}

export function tuneServiceCost(part: 'engine' | 'turbo' | 'brakes', tuning: VehicleTuning, level: number): { nextLevel: number; cost: number } | null {
  if (part === 'engine') {
    const next = Math.min(ENGINE_STAGES.length - 1, (tuning.engine ?? 0) + 1);
    if (next === (tuning.engine ?? 0)) return null;
    return { nextLevel: next, cost: Math.round((ENGINE_STAGES[next]!.price * levelDiscount(level)) / 5) * 5 };
  }
  if (part === 'turbo') {
    const next = Math.min(TURBO_STAGES.length - 1, (tuning.turbo ?? 0) + 1);
    if (next === (tuning.turbo ?? 0)) return null;
    return { nextLevel: next, cost: Math.round((TURBO_STAGES[next]!.price * levelDiscount(level)) / 5) * 5 };
  }
  const next = Math.min(BRAKE_STAGES.length - 1, (tuning.brakes ?? 0) + 1);
  if (next === (tuning.brakes ?? 0)) return null;
  return { nextLevel: next, cost: Math.round((BRAKE_STAGES[next]!.price * levelDiscount(level)) / 5) * 5 };
}

export function paintServiceCost(finish: PaintFinish, level: number): number {
  return Math.max(40, Math.round((paintPrice(finish) + 120) * levelDiscount(level) / 5) * 5);
}

export function evaluateWorkshopService(
  save: WorkshopBusinessSave,
  request: WorkshopServiceRequest,
  cash: number,
): WorkshopServiceResult {
  const clean = sanitizeWorkshopBusinessSave(save);
  if (!clean.owned) {
    return { ok: false, message: 'Kauf zuerst die Werkstatt Hafenkai.', cost: 0, save: clean };
  }
  if (!Number.isFinite(cash)) cash = 0;

  if (request.kind === 'repair') {
    const cost = repairServiceCost(request.health, request.maxHealth, clean.level);
    if (cost <= 0) return { ok: false, message: 'Das Auto ist schon voll repariert.', cost: 0, save: clean };
    if (cash < cost) return { ok: false, message: `Zu wenig Geld (${cost} $ nötig).`, cost: 0, save: clean };
    clean.servicesDone += 1;
    clean.totalServiceSpent += cost;
    return {
      ok: true,
      message: `Auto repariert (${cost} $).`,
      cost,
      save: clean,
      repairTo: Math.max(1, Math.round(request.maxHealth)),
    };
  }

  if (request.kind === 'tune') {
    const price = tuneServiceCost(request.part, request.tuning, clean.level);
    if (!price) return { ok: false, message: 'Diese Tuningstufe ist schon eingebaut.', cost: 0, save: clean };
    if (cash < price.cost) return { ok: false, message: `Zu wenig Geld (${price.cost} $ nötig).`, cost: 0, save: clean };
    const tuning: VehicleTuning = { ...request.tuning, [request.part]: price.nextLevel };
    clean.servicesDone += 1;
    clean.totalServiceSpent += price.cost;
    return {
      ok: true,
      message: `${request.part === 'engine' ? 'Motor' : request.part === 'turbo' ? 'Turbo' : 'Bremsen'} auf Stufe ${price.nextLevel} (${price.cost} $).`,
      cost: price.cost,
      save: clean,
      tuning,
    };
  }

  const finish: PaintFinish = request.finish ?? request.tuning.finish ?? 'gloss';
  if (!PAINT_FINISHES.some((entry) => entry.id === finish)) {
    return { ok: false, message: 'Unbekannte Lackart.', cost: 0, save: clean };
  }
  const tone = request.toneId ? PAINT_TONES.find((entry) => entry.id === request.toneId) : null;
  const cost = paintServiceCost(finish, clean.level);
  if (cash < cost) return { ok: false, message: `Zu wenig Geld (${cost} $ nötig).`, cost: 0, save: clean };
  const tuning: VehicleTuning = {
    ...request.tuning,
    finish,
    color: tone ? tone.hex : request.tuning.color,
  };
  clean.servicesDone += 1;
  clean.totalServiceSpent += cost;
  return {
    ok: true,
    message: `Auto lackiert (${finish === 'matte' ? 'Matt' : finish === 'metallic' ? 'Metallic' : 'Glanz'}${tone ? ` · ${tone.name}` : ''}, ${cost} $).`,
    cost,
    save: clean,
    tuning,
  };
}

export interface WorkshopBusinessView {
  owned: boolean;
  level: number;
  maxLevel: boolean;
  bays: number;
  employeeHired: boolean;
  upgradeCost: number | null;
  employeeIncome: number;
  pending: number;
  totalEarned: number;
  servicesDone: number;
}

export function getWorkshopBusinessView(save: WorkshopBusinessSave, currentDay: number): WorkshopBusinessView {
  const synced = syncWorkshopBusinessDays(sanitizeWorkshopBusinessSave(save), currentDay);
  return {
    owned: synced.owned,
    level: synced.level,
    maxLevel: synced.level >= WORKSHOP_BUSINESS.maxLevel,
    bays: workshopBays(synced.level),
    employeeHired: synced.employeeHired,
    upgradeCost: workshopUpgradeCost(synced.level),
    employeeIncome: synced.employeeHired ? dailyEmployeeIncome(synced.level) : 0,
    pending: synced.employeeHired ? Math.round(synced.pending) : 0,
    totalEarned: synced.totalEarned,
    servicesDone: synced.servicesDone,
  };
}
