/**
 * Eigene Firmen (ab v5.4): sechs kaufbare Betriebe in Neon Bay.
 * Reine Daten und Logik ohne Three/DOM – dadurch deterministisch testbar.
 *
 * - Kauf, zwei Ausbaustufen, fester Tagesertrag je Betrieb/Stufe
 * - Tageswechsel wie im Spiel (Tag = elapsedSeconds / 1200 + 1, Schlafen zählt weiter)
 * - Einnahmen werden nicht still gutgeschrieben: der Tagesertrag landet als
 *   "offen" im Spielstand und wird beim Betreten des Betriebs oder über die
 *   Firmen-Übersicht abgeholt.
 * - Kleine Tagesaufgabe je Betrieb (10–16 s): wer sie an dem Tag erledigt,
 *   bekommt den vollen Tagesertrag, sonst nur einen kleineren Betrag.
 * - Additiver Save unter `businesses` (alte Spielstände laden weiter).
 */
import { INTERIOR_BY_ID, type InteriorId } from '../gameplay/interiorData.ts';

export type BusinessId = 'kiosk' | 'imbiss' | 'waschanlage' | 'werkstatt' | 'pfandleihe' | 'nachtclub';
export type BusinessTaskKind = 'restock' | 'serve' | 'register';

export const BUSINESS_ORDER: readonly BusinessId[] = [
  'kiosk',
  'imbiss',
  'waschanlage',
  'werkstatt',
  'pfandleihe',
  'nachtclub',
];

/** Ohne erledigte Tagesaufgabe gibt es nur diesen Anteil des Tagesertrags. */
export const NO_TASK_FACTOR = 0.4;
/** Ausbaustufen: 1 = Grundstufe, 2 = Ausbau 1, 3 = Ausbau 2 (zwei Ausbauten). */
export const MAX_BUSINESS_LEVEL = 3;

export interface BusinessDef {
  id: BusinessId;
  /** Kurzer Betriebstyp (Kiosk, Imbiss, …). */
  kindLabel: string;
  name: string;
  interior: InteriorId;
  district: string;
  /** Fester Interaktionspunkt (Firmen-Tresen) im Innenraum, relativ zur Raummitte. */
  station: { x: number; z: number };
  /** Kaufpreis in $. */
  price: number;
  /** Kosten für Ausbau Stufe 1 → 2 und 2 → 3. */
  upgradeCosts: readonly [number, number];
  /** Voller Tagesertrag je Ausbaustufe (Index 0 = Stufe 1). */
  income: readonly [number, number, number];
  task: {
    kind: BusinessTaskKind;
    label: string;
    durationSec: number;
  };
  color: string;
}

export const BUSINESS_DEFS: Readonly<Record<BusinessId, BusinessDef>> = {
  kiosk: {
    id: 'kiosk',
    kindLabel: 'Kiosk',
    name: 'Kiosk Späti Palmenhain',
    interior: 'shop247',
    district: 'Palmenhain',
    station: { x: 0, z: 1.2 },
    price: 1200,
    upgradeCosts: [800, 1500],
    income: [120, 180, 260],
    task: { kind: 'restock', label: 'Waren auffüllen', durationSec: 10 },
    color: '#7dffb2',
  },
  imbiss: {
    id: 'imbiss',
    kindLabel: 'Imbiss',
    name: 'Imbiss Kuestenwurst',
    interior: 'foodStand',
    district: 'Lagunenbucht',
    station: { x: -1.2, z: 0.5 },
    price: 2200,
    upgradeCosts: [1200, 2200],
    income: [200, 300, 440],
    task: { kind: 'serve', label: 'Kunden bedienen', durationSec: 12 },
    color: '#ff6fb5',
  },
  waschanlage: {
    id: 'waschanlage',
    kindLabel: 'Waschanlage',
    name: 'Waschanlage Lindenhof',
    interior: 'gasStation',
    district: 'Lindenpark',
    station: { x: 0, z: 1.2 },
    price: 3500,
    upgradeCosts: [1800, 3200],
    income: [280, 420, 600],
    task: { kind: 'serve', label: 'Kunden bedienen (Auto waschen)', durationSec: 14 },
    color: '#35d7ff',
  },
  werkstatt: {
    id: 'werkstatt',
    kindLabel: 'Werkstatt',
    name: 'Werkstatt Schrauberei Kalle',
    interior: 'workshop',
    district: 'Eisenkai',
    station: { x: 0, z: 0.4 },
    price: 5500,
    upgradeCosts: [2800, 5000],
    income: [400, 620, 880],
    task: { kind: 'register', label: 'Kasse leeren', durationSec: 10 },
    color: '#ff8a3d',
  },
  pfandleihe: {
    id: 'pfandleihe',
    kindLabel: 'Pfandleihe',
    name: 'Pfandleihe Alte Münze',
    interior: 'billiardClub',
    district: 'Altstadt · Kronenviertel',
    station: { x: 0.8, z: 0.5 },
    price: 7500,
    upgradeCosts: [3500, 6000],
    income: [520, 780, 1100],
    task: { kind: 'restock', label: 'Waren auffüllen', durationSec: 14 },
    color: '#2fbf71',
  },
  nachtclub: {
    id: 'nachtclub',
    kindLabel: 'Nachtclub',
    name: 'Nachtclub Casino Neon Bay',
    interior: 'casino',
    district: 'Neon Strip · Vergnügungsmeile',
    station: { x: 4.4, z: 0 },
    price: 12000,
    upgradeCosts: [5000, 9000],
    income: [750, 1150, 1700],
    task: { kind: 'register', label: 'Kasse leeren', durationSec: 16 },
    color: '#ffd23f',
  },
};

export function isBusinessId(value: unknown): value is BusinessId {
  return typeof value === 'string' && (BUSINESS_ORDER as readonly string[]).includes(value);
}

const interiorToBusiness = new Map<InteriorId, BusinessId>();
for (const id of BUSINESS_ORDER) {
  interiorToBusiness.set(BUSINESS_DEFS[id].interior, id);
}

/** Welcher Betrieb liegt in diesem Innenraum (null = keiner)? */
export function businessForInterior(interiorId: InteriorId | null | undefined): BusinessId | null {
  if (!interiorId) return null;
  return interiorToBusiness.get(interiorId) ?? null;
}

/** Türposition (Lage in der Stadt) eines Betriebs. */
export function businessDoor(id: BusinessId): { x: number; z: number; district: string; name: string } {
  const def = BUSINESS_DEFS[id];
  const interior = INTERIOR_BY_ID[def.interior];
  return { x: interior.doorX, z: interior.doorZ, district: def.district, name: def.name };
}

/** Voller Tagesertrag je Ausbaustufe (Stufe 1..3). */
export function dailyFullIncome(id: BusinessId, level: number): number {
  const def = BUSINESS_DEFS[id];
  const index = Math.max(0, Math.min(def.income.length - 1, Math.round(level) - 1));
  return def.income[index]!;
}

/** Tagesertrag: voll bei erledigter Aufgabe, sonst nur ein kleinerer Teil. */
export function dailyIncome(id: BusinessId, level: number, taskDone: boolean): number {
  const full = dailyFullIncome(id, level);
  return taskDone ? full : Math.round(full * NO_TASK_FACTOR);
}

/** Kosten für den nächsten Ausbau (null = schon maximal ausgebaut). */
export function nextUpgradeCost(id: BusinessId, level: number): number | null {
  const def = BUSINESS_DEFS[id];
  if (level >= MAX_BUSINESS_LEVEL) return null;
  return def.upgradeCosts[Math.max(0, level - 1)] ?? null;
}

/* ------------------------------------------------------------------ Spielstand (additiv) */

export interface BusinessOwnedState {
  owned: boolean;
  /** Ausbaustufe 1..3. */
  level: number;
  /** Spieltag, an dem die Aufgabe zuletzt erledigt wurde (0 = nie). */
  lastTaskDay: number;
  /** Offener, noch nicht abgeholter Tagesertrag in $. */
  pending: number;
  /** Insgesamt aufgelaufener Ertrag dieses Betriebs in $. */
  totalEarned: number;
}

export interface BusinessSave {
  /** Letzter abgerechneter Spieltag (0 = noch nie abgerechnet). */
  lastSettledDay: number;
  businesses: Record<BusinessId, BusinessOwnedState>;
  totalEarned: number;
  tasksDone: number;
}

function defaultBusinessState(): BusinessOwnedState {
  return { owned: false, level: 1, lastTaskDay: 0, pending: 0, totalEarned: 0 };
}

export function createDefaultBusinessSave(): BusinessSave {
  const businesses = {} as Record<BusinessId, BusinessOwnedState>;
  for (const id of BUSINESS_ORDER) businesses[id] = defaultBusinessState();
  return { lastSettledDay: 0, businesses, totalEarned: 0, tasksDone: 0 };
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.round(Math.min(max, Math.max(min, value)));
}

export function sanitizeBusinessSave(raw: unknown): BusinessSave {
  const base = createDefaultBusinessSave();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return base;
  const source = raw as Record<string, unknown>;
  const list = source.businesses;
  const businessesRaw =
    typeof list === 'object' && list !== null && !Array.isArray(list)
      ? (list as Record<string, unknown>)
      : {};
  for (const id of BUSINESS_ORDER) {
    const entryRaw = businessesRaw[id];
    const entry =
      typeof entryRaw === 'object' && entryRaw !== null && !Array.isArray(entryRaw)
        ? (entryRaw as Record<string, unknown>)
        : {};
    const def = BUSINESS_DEFS[id];
    const owned = entry.owned === true;
    base.businesses[id] = {
      owned,
      level: owned ? clampInt(entry.level, 1, 1, MAX_BUSINESS_LEVEL) : 1,
      lastTaskDay: owned ? clampInt(entry.lastTaskDay, 0, 0, 1000000) : 0,
      pending: owned
        ? clampInt(entry.pending, 0, 0, Math.round(def.income[2]! * 1000))
        : 0,
      totalEarned: owned ? clampInt(entry.totalEarned, 0, 0, 1e12) : 0,
    };
  }
  base.lastSettledDay = clampInt(source.lastSettledDay, 0, 0, 1000000);
  base.totalEarned = clampInt(source.totalEarned, 0, 0, 1e12);
  base.tasksDone = clampInt(source.tasksDone, 0, 0, 1e9);
  return base;
}

function cloneSave(save: BusinessSave): BusinessSave {
  return JSON.parse(JSON.stringify(save)) as BusinessSave;
}

/**
 * Rechnet alle abgeschlossenen Spieltage seit dem letzten Stand ab.
 * Tag D wird abgerechnet, sobald Tag D+1 erreicht ist (Tageswechsel).
 * Die Aufgabe zählt für den Tag, an dem sie erledigt wurde (`lastTaskDay`).
 */
export function syncBusinessDays(save: BusinessSave, currentDay: number): BusinessSave {
  const next = cloneSave(save);
  const day = Math.max(1, Math.floor(Number.isFinite(currentDay) ? currentDay : 1));
  // Uhr zurückgesprungen (Neustart/älterer Stand): nicht in die Zukunft abrechnen.
  if (next.lastSettledDay > day - 1) {
    next.lastSettledDay = day - 1;
    return next;
  }
  // Gekaufte Betriebe verdienen erst ab dem Kauftag (owned ist vorher false).
  while (next.lastSettledDay < day - 1) {
    next.lastSettledDay += 1;
    const closedDay = next.lastSettledDay;
    for (const id of BUSINESS_ORDER) {
      const state = next.businesses[id];
      if (!state.owned) continue;
      const amount = dailyIncome(id, state.level, state.lastTaskDay === closedDay);
      state.pending = Math.min(1e9, state.pending + amount);
      state.totalEarned = Math.min(1e12, state.totalEarned + amount);
      next.totalEarned = Math.min(1e12, next.totalEarned + amount);
    }
  }
  return next;
}

export interface BusinessActionResult {
  ok: boolean;
  message: string;
  /** Geldänderung für den Spieler (negativ = Kosten, positiv = Einnahme). */
  cashDelta: number;
  save: BusinessSave;
}

function fail(save: BusinessSave, message: string): BusinessActionResult {
  return { ok: false, message, cashDelta: 0, save };
}

/** Betrieb kaufen. */
export function buyBusiness(
  save: BusinessSave,
  id: BusinessId,
  currentDay: number,
  cash: number,
): BusinessActionResult {
  const def = BUSINESS_DEFS[id];
  if (!def) return fail(save, 'Unbekannter Betrieb');
  const next = syncBusinessDays(save, Math.max(1, Math.floor(currentDay)));
  const state = next.businesses[id];
  if (state.owned) return fail(next, `${def.name} ist schon in deinem Besitz`);
  if (!Number.isFinite(cash) || cash < def.price) return fail(next, 'Zu wenig Geld');
  state.owned = true;
  state.level = 1;
  state.lastTaskDay = 0;
  state.pending = 0;
  return {
    ok: true,
    message: `${def.name} gekauft (${def.price} $) – Einnahmen ab dem nächsten Tageswechsel`,
    cashDelta: -def.price,
    save: next,
  };
}

/** Betrieb eine Ausbaustufe erweitern (max. Stufe 3). */
export function upgradeBusiness(
  save: BusinessSave,
  id: BusinessId,
  currentDay: number,
  cash: number,
): BusinessActionResult {
  const def = BUSINESS_DEFS[id];
  if (!def) return fail(save, 'Unbekannter Betrieb');
  const next = syncBusinessDays(save, Math.max(1, Math.floor(currentDay)));
  const state = next.businesses[id];
  if (!state.owned) return fail(next, `${def.name} gehört dir noch nicht`);
  const cost = nextUpgradeCost(id, state.level);
  if (cost === null) return fail(next, `${def.name} ist maximal ausgebaut`);
  if (!Number.isFinite(cash) || cash < cost) return fail(next, 'Zu wenig Geld');
  state.level += 1;
  const income = dailyFullIncome(id, state.level);
  return {
    ok: true,
    message: `${def.name}: Ausbaustufe ${state.level} (${cost} $) – voller Tagesertrag ${income} $`,
    cashDelta: -cost,
    save: next,
  };
}

/** Offenen Tagesertrag eines Betriebs abholen. */
export function collectBusiness(
  save: BusinessSave,
  id: BusinessId,
  currentDay: number,
): BusinessActionResult {
  const def = BUSINESS_DEFS[id];
  if (!def) return fail(save, 'Unbekannter Betrieb');
  const next = syncBusinessDays(save, Math.max(1, Math.floor(currentDay)));
  const state = next.businesses[id];
  if (!state.owned) return fail(next, `${def.name} gehört dir noch nicht`);
  const amount = Math.round(state.pending);
  if (amount <= 0) return fail(next, `${def.name}: nichts abzuholen – Einnahmen kommen beim Tageswechsel dazu`);
  state.pending = 0;
  return {
    ok: true,
    message: `${def.name}: ${amount} $ Tagesertrag abgeholt`,
    cashDelta: amount,
    save: next,
  };
}

/** Offene Tageserträge aller Betriebe auf einmal abholen. */
export function collectAllBusinesses(
  save: BusinessSave,
  currentDay: number,
): BusinessActionResult {
  const next = syncBusinessDays(save, Math.max(1, Math.floor(currentDay)));
  let total = 0;
  let count = 0;
  for (const id of BUSINESS_ORDER) {
    const state = next.businesses[id];
    if (!state.owned) continue;
    const amount = Math.round(state.pending);
    if (amount <= 0) continue;
    state.pending = 0;
    total += amount;
    count += 1;
  }
  if (count <= 0) return fail(next, 'Nirgends etwas abzuholen – Einnahmen kommen beim Tageswechsel dazu');
  return {
    ok: true,
    message: `${count} ${count === 1 ? 'Betrieb' : 'Betriebe'}: ${total} $ Tagesertrag abgeholt`,
    cashDelta: total,
    save: next,
  };
}

/** Tagesaufgabe abschließen (einmal pro Spieltag und Betrieb). */
export function completeBusinessTask(
  save: BusinessSave,
  id: BusinessId,
  currentDay: number,
): BusinessActionResult {
  const def = BUSINESS_DEFS[id];
  if (!def) return fail(save, 'Unbekannter Betrieb');
  const day = Math.max(1, Math.floor(currentDay));
  const next = syncBusinessDays(save, day);
  const state = next.businesses[id];
  if (!state.owned) return fail(next, `${def.name} gehört dir noch nicht`);
  if (state.lastTaskDay === day) return fail(next, `Aufgabe heute schon erledigt (${def.task.label})`);
  state.lastTaskDay = day;
  next.tasksDone += 1;
  return {
    ok: true,
    message: `Aufgabe erledigt: ${def.task.label} – voller Tagesertrag für Tag ${day}`,
    cashDelta: 0,
    save: next,
  };
}

export function isTaskDoneToday(save: BusinessSave, id: BusinessId, currentDay: number): boolean {
  return save.businesses[id].lastTaskDay === Math.max(1, Math.floor(currentDay));
}

export interface BusinessView {
  def: BusinessDef;
  state: BusinessOwnedState;
  owned: boolean;
  level: number;
  maxLevel: boolean;
  price: number;
  upgradeCost: number | null;
  dailyFull: number;
  dailyReduced: number;
  taskDoneToday: boolean;
  pending: number;
}

export function getBusinessView(save: BusinessSave, id: BusinessId, currentDay: number): BusinessView {
  const def = BUSINESS_DEFS[id];
  const state = save.businesses[id] ?? defaultBusinessState();
  const day = Math.max(1, Math.floor(currentDay));
  return {
    def,
    state,
    owned: state.owned,
    level: state.level,
    maxLevel: state.level >= MAX_BUSINESS_LEVEL,
    price: def.price,
    upgradeCost: nextUpgradeCost(id, state.level),
    dailyFull: dailyFullIncome(id, state.level),
    dailyReduced: dailyIncome(id, state.level, false),
    taskDoneToday: state.lastTaskDay === day,
    pending: Math.round(state.pending),
  };
}

/** Gesamter offener Betrag über alle Betriebe. */
export function totalPendingBusinessIncome(save: BusinessSave): number {
  let total = 0;
  for (const id of BUSINESS_ORDER) total += Math.round(save.businesses[id]?.pending ?? 0);
  return total;
}
