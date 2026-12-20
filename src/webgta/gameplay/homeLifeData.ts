import {
  SAFEHOUSE_BY_ID,
  SAFEHOUSE_IDS,
  type SafehouseDef,
  type SafehouseId,
} from './safehouseData';
import {
  FURNITURE_BY_TYPE,
  canPlaceFurniture,
  type FurnitureItem,
} from './furnitureData';

/**
 * Alltag in der Wohnung (ab v9.3): Miete, Mahnung, Umzug mit Kisten,
 * Möbelfunktionen, Nachbar-Ereignisse, Einbruch und Alarmanlage.
 * Reine Daten und Logik ohne Three/DOM, damit testbar.
 */

// ------------------------------------------------------------ Miete

/** Miete je Spieltag in Dollar (passend zu Kaufpreis und Wohnungsgröße). */
export const RENT_PER_DAY: Readonly<Record<SafehouseId, number>> = {
  'bude-eisenkai': 18,
  'wohnung-lagune': 55,
  'penthouse-heights': 140,
};

export function rentFor(id: SafehouseId): number {
  return RENT_PER_DAY[id] ?? 0;
}

/** Wohnfläche in Quadratmetern (Breite × Tiefe). */
export function safehouseArea(def: Pick<SafehouseDef, 'width' | 'depth'>): number {
  return Math.round(def.width * def.depth);
}

export interface RentEntry {
  /** Letzter Spieltag, für den die Miete abgerechnet wurde. */
  day: number;
  status: 'ok' | 'mahnung';
  /** Letzter Spieltag vor dem Rauswurf (nur bei Mahnung). */
  lastDay: number | null;
  /** Anzahl offener Miettage. */
  overdue: number;
}

export interface HomeLifeSave {
  /** Mietstand je Wohnung (nur im Besitz befindliche Wohnungen). */
  rent: Partial<Record<SafehouseId, RentEntry>>;
  /** Wohnungen mit eingebauter Alarmanlage. */
  alarm: SafehouseId[];
  /** Restzeit des Tempo-Bonus durch Kaffee/Tee in Sekunden. */
  buffSec: number;
  /** Letzter Spieltag mit Nachbar-Ereignis. */
  lastEventDay: number;
  /** Anzahl erledigter Nachbar-Hilfen. */
  helpDone: number;
  /** Letzter Spieltag mit Einbruch (Abklingzeit). */
  burglaryDay: number;
}

export function createDefaultHomeLifeSave(): HomeLifeSave {
  return { rent: {}, alarm: [], buffSec: 0, lastEventDay: 0, helpDone: 0, burglaryDay: 0 };
}

export function sanitizeHomeLifeSave(raw: unknown): HomeLifeSave {
  const src = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const rent: Partial<Record<SafehouseId, RentEntry>> = {};
  const rentRaw = typeof src.rent === 'object' && src.rent !== null ? (src.rent as Record<string, unknown>) : {};
  for (const id of SAFEHOUSE_IDS) {
    const entry = rentRaw[id];
    if (typeof entry !== 'object' || entry === null) continue;
    const rec = entry as Record<string, unknown>;
    const day = Number.isFinite(rec.day) ? Math.max(1, Math.round(rec.day as number)) : 1;
    const status = rec.status === 'mahnung' ? 'mahnung' : 'ok';
    const lastDay =
      status === 'mahnung' && Number.isFinite(rec.lastDay)
        ? Math.max(day, Math.round(rec.lastDay as number))
        : null;
    const overdue = Number.isFinite(rec.overdue) ? Math.max(0, Math.min(30, Math.round(rec.overdue as number))) : 0;
    rent[id] = { day, status, lastDay, overdue };
  }
  const alarm: SafehouseId[] = [];
  if (Array.isArray(src.alarm)) {
    for (const item of src.alarm) {
      if (typeof item === 'string' && (SAFEHOUSE_IDS as readonly string[]).includes(item) && !alarm.includes(item as SafehouseId)) {
        alarm.push(item as SafehouseId);
      }
    }
  }
  const num = (value: unknown, max: number): number =>
    Number.isFinite(value) ? Math.max(0, Math.min(max, value as number)) : 0;
  return {
    rent,
    alarm,
    buffSec: num(src.buffSec, 600),
    lastEventDay: Math.round(num(src.lastEventDay, 1e6)),
    helpDone: Math.round(num(src.helpDone, 1e5)),
    burglaryDay: Math.round(num(src.burglaryDay, 1e6)),
  };
}

/** Neue Wohnung (oder alter Spielstand) startet ohne offene Miete; erste Abbuchung am nächsten Tag. */
export function registerRent(save: HomeLifeSave, id: SafehouseId, day: number): HomeLifeSave {
  if (save.rent[id]) return save;
  return { ...save, rent: { ...save.rent, [id]: { day: Math.max(1, Math.round(day)), status: 'ok', lastDay: null, overdue: 0 } } };
}

export type RentEvent =
  | { type: 'paid'; id: SafehouseId; amount: number }
  | { type: 'mahnung'; id: SafehouseId; amount: number; lastDay: number; again: boolean }
  | { type: 'evicted'; id: SafehouseId; amount: number };

export interface RentSettlement {
  cash: number;
  owned: SafehouseId[];
  save: HomeLifeSave;
  events: RentEvent[];
}

/**
 * Tagesabrechnung der Miete für alle Wohnungen im Besitz.
 * Nicht bezahlte Miete führt nicht sofort zum Rauswurf: erst Mahnung,
 * dann ein letzter Spieltag. Erst danach wird die Wohnung geräumt.
 */
export function settleRentDay(
  save: HomeLifeSave,
  owned: readonly SafehouseId[],
  cash: number,
  day: number,
): RentSettlement {
  const safeDay = Math.max(1, Math.round(day));
  let nextCash = Number.isFinite(cash) ? Math.max(0, Math.floor(cash)) : 0;
  const nextOwned = [...owned];
  const nextRent: Partial<Record<SafehouseId, RentEntry>> = {};
  const events: RentEvent[] = [];

  for (const id of SAFEHOUSE_IDS) {
    if (!nextOwned.includes(id)) continue;
    const rent = rentFor(id);
    const prev = save.rent[id];
    if (!prev) {
      nextRent[id] = { day: safeDay, status: 'ok', lastDay: null, overdue: 0 };
      continue;
    }
    if (prev.day >= safeDay) {
      nextRent[id] = prev;
      continue;
    }
    // Letzter Spieltag überschritten: Rauswurf.
    if (prev.status === 'mahnung' && prev.lastDay !== null && safeDay > prev.lastDay) {
      events.push({ type: 'evicted', id, amount: rent * Math.max(1, prev.overdue) });
      const index = nextOwned.indexOf(id);
      if (index >= 0) nextOwned.splice(index, 1);
      continue;
    }
    if (nextCash >= rent) {
      nextCash -= rent;
      nextRent[id] = { day: safeDay, status: 'ok', lastDay: null, overdue: 0 };
      events.push({ type: 'paid', id, amount: rent });
    } else if (prev.status === 'mahnung') {
      nextRent[id] = { day: safeDay, status: 'mahnung', lastDay: prev.lastDay ?? safeDay + 1, overdue: prev.overdue + 1 };
      events.push({ type: 'mahnung', id, amount: rent, lastDay: nextRent[id]!.lastDay ?? safeDay + 1, again: true });
    } else {
      const lastDay = safeDay + 1;
      nextRent[id] = { day: safeDay, status: 'mahnung', lastDay, overdue: 1 };
      events.push({ type: 'mahnung', id, amount: rent, lastDay, again: false });
    }
  }
  return { cash: nextCash, owned: nextOwned, save: { ...save, rent: nextRent }, events };
}

export type PayRentResult =
  | { ok: true; cash: number; save: HomeLifeSave; amount: number; message: string }
  | { ok: false; reason: 'unknown' | 'not-owned' | 'nothing-due' | 'poor'; message: string };

/** Offene Miete (Mahnung) manuell zahlen. */
export function payRent(
  save: HomeLifeSave,
  id: string,
  owned: readonly SafehouseId[],
  cash: number,
  day: number,
): PayRentResult {
  if (!(SAFEHOUSE_IDS as readonly string[]).includes(id)) {
    return { ok: false, reason: 'unknown', message: 'Unbekannte Wohnung' };
  }
  const houseId = id as SafehouseId;
  if (!owned.includes(houseId)) return { ok: false, reason: 'not-owned', message: 'Wohnung ist nicht in deinem Besitz' };
  const entry = save.rent[houseId];
  if (!entry || entry.status !== 'mahnung') {
    return { ok: false, reason: 'nothing-due', message: 'Keine offene Miete' };
  }
  const rent = rentFor(houseId);
  const safeCash = Number.isFinite(cash) ? Math.max(0, Math.floor(cash)) : 0;
  if (safeCash < rent) {
    return { ok: false, reason: 'poor', message: `Zu wenig Geld (${rent - safeCash} $ fehlen)` };
  }
  const next: HomeLifeSave = {
    ...save,
    rent: {
      ...save.rent,
      [houseId]: { day: Math.max(entry.day, Math.round(day)), status: 'ok', lastDay: null, overdue: 0 },
    },
  };
  return {
    ok: true,
    cash: safeCash - rent,
    save: next,
    amount: rent,
    message: `Miete für ${SAFEHOUSE_BY_ID[houseId].name} bezahlt (−${rent} $)`,
  };
}

// ------------------------------------------------------------ Möbelwert und Umzug

/** Möbelwert einer Wohnung (Neupreise der platzierten Möbel). */
export function furnitureValue(items: readonly FurnitureItem[]): number {
  let total = 0;
  for (const item of items) {
    const def = FURNITURE_BY_TYPE[item.type];
    if (def) total += def.price;
  }
  return total;
}

/** Verkaufswert gebrauchter Möbel (50 % des Neupreises). */
export const FURNITURE_RESALE_RATE = 0.5;
export function furnitureResaleValue(items: readonly FurnitureItem[]): number {
  return Math.floor(furnitureValue(items) * FURNITURE_RESALE_RATE);
}

/** So viele Möbelstücke passen in eine Umzugskiste. */
export const FURNITURE_PER_BOX = 4;
export function boxesForItems(count: number): number {
  const safe = Number.isFinite(count) ? Math.max(0, Math.round(count)) : 0;
  return Math.max(1, Math.ceil(safe / FURNITURE_PER_BOX));
}

export const MOVE_BASE_COST = 70;
export const MOVE_COST_PER_BOX = 22;

/** Umzugskosten: Grundpreis plus Kosten je Kiste. */
export function movingCostFor(count: number): number {
  return MOVE_BASE_COST + boxesForItems(count) * MOVE_COST_PER_BOX;
}

export type MovePlanResult =
  | {
      ok: true;
      from: SafehouseId;
      to: SafehouseId;
      boxes: number;
      cost: number;
      cashDelta: number;
      newFromLayout: FurnitureItem[];
      newToLayout: FurnitureItem[];
      kept: FurnitureItem[];
      sold: FurnitureItem[];
      soldValue: number;
      message: string;
    }
  | { ok: false; reason: 'unknown' | 'not-owned' | 'same' | 'poor'; message: string };

/**
 * Umzug zwischen zwei eigenen Wohnungen planen: alle Möbel werden in Kisten
 * gepackt und in die neue Wohnung gestellt. Was nicht passt, wird verkauft.
 */
export function planMove(
  from: string,
  to: string,
  fromItems: readonly FurnitureItem[],
  cash: number,
  owned: readonly SafehouseId[],
): MovePlanResult {
  if (!(SAFEHOUSE_IDS as readonly string[]).includes(from) || !(SAFEHOUSE_IDS as readonly string[]).includes(to)) {
    return { ok: false, reason: 'unknown', message: 'Unbekannte Wohnung' };
  }
  const fromId = from as SafehouseId;
  const toId = to as SafehouseId;
  if (fromId === toId) return { ok: false, reason: 'same', message: 'Das ist schon deine Wohnung' };
  if (!owned.includes(fromId) || !owned.includes(toId)) {
    return { ok: false, reason: 'not-owned', message: 'Beide Wohnungen müssen dir gehören' };
  }
  const boxes = boxesForItems(fromItems.length);
  const cost = movingCostFor(fromItems.length);
  const safeCash = Number.isFinite(cash) ? Math.max(0, Math.floor(cash)) : 0;
  if (safeCash < cost) {
    return { ok: false, reason: 'poor', message: `Zu wenig Geld für den Umzug (${cost - safeCash} $ fehlen)` };
  }
  const toRoom = SAFEHOUSE_BY_ID[toId];
  const kept: FurnitureItem[] = [];
  const sold: FurnitureItem[] = [];
  const usedIds = new Set<string>();
  for (const item of fromItems) {
    let id = item.id;
    if (usedIds.has(id)) {
      let n = 2;
      while (usedIds.has(`${item.id}-${n}`)) n += 1;
      id = `${item.id}-${n}`;
    }
    const candidate: FurnitureItem = { ...item, id };
    if (canPlaceFurniture(toRoom, kept, candidate)) {
      usedIds.add(id);
      kept.push(candidate);
    } else {
      sold.push(item);
    }
  }
  const soldValue = furnitureResaleValue(sold);
  const cashDelta = -cost + soldValue;
  const soldText = sold.length > 0 ? ` · ${sold.length} Teil(e) verkauft (+${soldValue} $)` : '';
  return {
    ok: true,
    from: fromId,
    to: toId,
    boxes,
    cost,
    cashDelta,
    newFromLayout: [],
    newToLayout: kept,
    kept,
    sold,
    soldValue,
    message: `Umzug nach ${toRoom.name}: ${boxes} Kiste(n), ${cost} $${soldText}`,
  };
}

// ------------------------------------------------------------ Möbelfunktionen

/** Heilung durch Wasser am Waschbecken. */
export const SINK_HEAL = 5;
/** Heilung durch Duschen. */
export const SHOWER_HEAL = 15;
/** Heilung durch eine Mahlzeit aus dem Kühlschrank. */
export const FRIDGE_HEAL = 35;

/** Tempo-Bonus: Wasserkocher (Tee) und Kaffeemaschine. */
export const KETTLE_BUFF_SECONDS = 120;
export const COFFEE_BUFF_SECONDS = 240;
export const MAX_BUFF_SECONDS = 300;
export const COFFEE_SPEED_BONUS = 0.08;

export function applyFurnitureHeal(health: number, amount: number): { health: number; healed: number } {
  const safe = Number.isFinite(health) ? Math.max(0, Math.min(100, health)) : 0;
  const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const healed = Math.max(0, Math.min(safeAmount, 100 - safe));
  return { health: safe + healed, healed };
}

export type DrinkKind = 'kettle' | 'coffee';

/** Heißes Getränk trinken: setzt den Tempo-Bonus (nicht darunter, gedeckelt). */
export function applyDrinkBuff(currentSec: number, kind: DrinkKind): { buffSec: number; seconds: number; message: string } {
  const base = Number.isFinite(currentSec) ? Math.max(0, currentSec) : 0;
  const seconds = kind === 'coffee' ? COFFEE_BUFF_SECONDS : KETTLE_BUFF_SECONDS;
  const buffSec = Math.min(MAX_BUFF_SECONDS, Math.max(base, seconds));
  const label = kind === 'coffee' ? 'Kaffee' : 'Tee';
  return {
    buffSec,
    seconds,
    message: `${label} getrunken: +${Math.round(COFFEE_SPEED_BONUS * 100)} % Tempo für ${Math.round(buffSec)} s`,
  };
}

export function tickBuff(currentSec: number, dt: number): number {
  const base = Number.isFinite(currentSec) ? Math.max(0, currentSec) : 0;
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  return Math.max(0, base - step);
}

export function buffSpeedMultiplier(currentSec: number): number {
  return Number.isFinite(currentSec) && currentSec > 0 ? 1 + COFFEE_SPEED_BONUS : 1;
}

// ------------------------------------------------------------ Sicherheit

/** Preis der Alarmanlage je Wohnung. */
export const ALARM_PRICE = 350;

export function hasAlarm(save: HomeLifeSave, id: SafehouseId): boolean {
  return save.alarm.includes(id);
}

export function buyAlarm(
  save: HomeLifeSave,
  id: string,
  owned: readonly SafehouseId[],
  cash: number,
): { ok: true; save: HomeLifeSave; cash: number; message: string } | { ok: false; message: string } {
  if (!(SAFEHOUSE_IDS as readonly string[]).includes(id)) return { ok: false, message: 'Unbekannte Wohnung' };
  const houseId = id as SafehouseId;
  if (!owned.includes(houseId)) return { ok: false, message: 'Wohnung ist nicht in deinem Besitz' };
  if (save.alarm.includes(houseId)) return { ok: false, message: 'Alarmanlage ist schon eingebaut' };
  const safeCash = Number.isFinite(cash) ? Math.max(0, Math.floor(cash)) : 0;
  if (safeCash < ALARM_PRICE) return { ok: false, message: `Zu wenig Geld (${ALARM_PRICE - safeCash} $ fehlen)` };
  return {
    ok: true,
    save: { ...save, alarm: [...save.alarm, houseId] },
    cash: safeCash - ALARM_PRICE,
    message: `Alarmanlage für ${SAFEHOUSE_BY_ID[houseId].name} eingebaut (−${ALARM_PRICE} $)`,
  };
}

/** Einbruch beim Spieler zu Hause: verliert etwas Bargeld, nicht das ganze Hab und Gut. */
export interface BurglaryResult {
  loss: number;
  alarmTriggered: boolean;
  heat: number;
  neighborCallsPolice: boolean;
  message: string;
}

export const BURGLARY_RATE = 0.1;
export const BURGLARY_RATE_ALARM = 0.04;
export const BURGLARY_MIN = 20;
export const BURGLARY_MAX = 250;
export const BURGLARY_MIN_ALARM = 10;
export const BURGLARY_MAX_ALARM = 90;

export function resolveBurglary(cash: number, alarmInstalled: boolean): BurglaryResult {
  const safeCash = Number.isFinite(cash) ? Math.max(0, Math.floor(cash)) : 0;
  const rate = alarmInstalled ? BURGLARY_RATE_ALARM : BURGLARY_RATE;
  const min = alarmInstalled ? BURGLARY_MIN_ALARM : BURGLARY_MIN;
  const max = alarmInstalled ? BURGLARY_MAX_ALARM : BURGLARY_MAX;
  const raw = Math.round(safeCash * rate);
  const loss = Math.min(safeCash, Math.min(max, Math.max(safeCash > 0 ? min : 0, raw)));
  const alarmTriggered = alarmInstalled;
  const heat = alarmInstalled ? 12 : 0;
  const message = alarmInstalled
    ? `Einbruch vereitelt die Alarmanlage: nur ${loss} $ gestohlen. Die Nachbarin ruft die Polizei.`
    : `Einbruch in deiner Abwesenheit: ${loss} $ gestohlen. Eine Nachbarin hat die Polizei gerufen.`;
  return { loss, alarmTriggered, heat, neighborCallsPolice: true, message };
}

/** Deterministischer Einbruch-Wurf je Spieltag (ca. 20 %, nicht an Tag 1, Abklingzeit 3 Tage). */
export function rollBurglaryDay(day: number, save: HomeLifeSave, seed = 0): boolean {
  const safeDay = Math.max(1, Math.round(day));
  if (safeDay <= 1) return false;
  if (save.burglaryDay > 0 && safeDay - save.burglaryDay < 3) return false;
  const hash = Math.abs((Math.imul(safeDay, 2654435761) ^ Math.imul(seed + 1, 40503)) >>> 0);
  return hash % 5 === 0;
}

/** Tür aufbrechen: teure Wohnungen haben eine Alarmanlage, die Nachbarn hören es. */
export function breakInAlarm(def: SafehouseDef): boolean {
  return def.priceClass !== 'budget';
}

export function breakInHeat(def: SafehouseDef): number {
  return breakInAlarm(def) ? 15 : 0;
}

/** Dauer des Aufbrechens in Sekunden. */
export const BREAK_IN_SECONDS = 4;

// ------------------------------------------------------------ Nachbarn

export const NEIGHBOR_NAMES: readonly string[] = [
  'Frau Yilmaz',
  'Herr Kowalski',
  'Nachbarin Lena',
  'Herr Brandt',
  'Frau Okafor',
];

export type NeighborEventKind = 'knock' | 'noise' | 'help' | 'festival';

export interface NeighborHelpTask {
  title: string;
  description: string;
  /** Ziel relativ zur Wohnungstür (Meter). */
  offsetX: number;
  offsetZ: number;
  radius: number;
  reward: number;
}

export interface NeighborEventDef {
  kind: NeighborEventKind;
  neighbor: string;
  title: string;
  text: string;
  help?: NeighborHelpTask;
}

export const NEIGHBOR_HELP_RADIUS = 3;
export const FESTIVAL_HEAL = 15;
export const FESTIVAL_MIN_DAY = 3;

function hash32(a: number, b: number): number {
  return Math.abs((Math.imul(a, 2654435761) ^ Math.imul(b + 7, 40503)) >>> 0);
}

export function neighborNameFor(day: number): string {
  const index = hash32(Math.max(1, Math.round(day)), 3) % NEIGHBOR_NAMES.length;
  return NEIGHBOR_NAMES[index]!;
}

/** Kleine Hilfe-Aufgabe: Nachbar bittet um Hilfe, Belohnung wächst leicht mit dem Tag. */
export function helpTaskFor(day: number, def: SafehouseDef): NeighborHelpTask {
  const safeDay = Math.max(1, Math.round(day));
  const variant = hash32(safeDay, 11) % 3;
  const side = def.doorYaw >= 0 ? 1 : -1;
  const tasks: ReadonlyArray<{ title: string; description: string; offsetX: number; offsetZ: number }> = [
    { title: 'Einkaufstasche hochtragen', description: 'Trage die Einkaufstasche zur Haustür.', offsetX: 0, offsetZ: 0 },
    { title: 'Briefkasten klemmt', description: 'Hilf am Briefkasten neben der Tür.', offsetX: side * 2, offsetZ: 1.5 },
    { title: 'Paket annehmen', description: 'Hol das Paket am Hofeingang ab.', offsetX: -side * 1.5, offsetZ: 2.5 },
  ];
  const picked = tasks[variant]!;
  return {
    ...picked,
    radius: NEIGHBOR_HELP_RADIUS,
    reward: 20 + (safeDay % 3) * 5,
  };
}

/** Nachbarschaftsfest im Hof: alle 3 Spieltage, nachmittags bis abends. */
export function isFestivalTime(day: number, hours: number): boolean {
  const safeDay = Math.max(1, Math.round(day));
  const safeHours = Number.isFinite(hours) ? ((hours % 24) + 24) % 24 : 0;
  return safeDay >= FESTIVAL_MIN_DAY && safeDay % 3 === 0 && safeHours >= 14 && safeHours < 20;
}

/** Hof des Hauses: Punkt vor der Tür, etwas seitlich versetzt. */
export function festivalSpot(def: SafehouseDef): { x: number; z: number } {
  return { x: def.doorX + Math.sin(def.doorYaw) * 6 + 4, z: def.doorZ + Math.cos(def.doorYaw) * 6 - 3 };
}

export interface NeighborContext {
  tvOn: boolean;
  seed?: number;
}

/**
 * Ereignis für einen Besuch an der eigenen Wohnungstür wählen.
 * - Lärm (TV laut nach 22 Uhr): Beschwerde.
 * - Festtag im Zeitfenster: Nachbarschaftsfest im Hof.
 * - Sonst: Hilfe-Aufgabe oder ein kurzer Klopfbesuch (abwechselnd, deterministisch).
 */
export function pickNeighborEvent(
  day: number,
  hours: number,
  ctx: NeighborContext,
  def?: SafehouseDef,
): NeighborEventDef | null {
  const safeDay = Math.max(1, Math.round(day));
  const safeHours = Number.isFinite(hours) ? ((hours % 24) + 24) % 24 : 0;
  const neighbor = neighborNameFor(safeDay);
  if (ctx.tvOn && (safeHours >= 22 || safeHours < 6)) {
    return {
      kind: 'noise',
      neighbor,
      title: `${neighbor} beschwert sich über den Lärm`,
      text: `${neighbor} klopft: Der Fernseher ist nachts zu laut. Mach ihn leiser, sonst ruft sie die Polizei.`,
    };
  }
  if (isFestivalTime(safeDay, safeHours)) {
    return {
      kind: 'festival',
      neighbor,
      title: 'Nachbarschaftsfest im Hof',
      text: `${neighbor} lädt zum Nachbarschaftsfest im Hof ein: Essen, Musik und gute Laune.`,
    };
  }
  const r = hash32(safeDay, (ctx.seed ?? 0) + 17);
  if (r % 2 === 0 && def) {
    const help = helpTaskFor(safeDay, def);
    return {
      kind: 'help',
      neighbor,
      title: `${neighbor} bittet um Hilfe`,
      text: `${help.title}: ${help.description}`,
      help,
    };
  }
  const lines = [
    'Alles ruhig im Haus? Schönen Tag noch!',
    'Wenn du etwas brauchst, klingel einfach bei mir.',
    'Die Heizung läuft wieder – danke fürs Bescheid sagen.',
  ];
  return {
    kind: 'knock',
    neighbor,
    title: `${neighbor} klopft`,
    text: lines[hash32(safeDay, 29) % lines.length]!,
  };
}

/** Belohnung für eine erledigte Nachbar-Hilfe. */
export function completeNeighborHelp(save: HomeLifeSave, _reward: number): HomeLifeSave {
  return { ...save, helpDone: save.helpDone + 1 };
}

/** Beschreibung der Wohnung für Handy und Pausenmenü. */
export interface ApartmentSummary {
  id: SafehouseId;
  name: string;
  district: string;
  areaSqm: number;
  rentPerDay: number;
  furnitureCount: number;
  furnitureValue: number;
  resaleValue: number;
  alarm: boolean;
  rentStatus: 'ok' | 'mahnung';
  lastDay: number | null;
  home: boolean;
}

export function summarizeApartments(
  owned: readonly SafehouseId[],
  last: SafehouseId | null,
  layouts: Partial<Record<SafehouseId, readonly FurnitureItem[]>>,
  save: HomeLifeSave,
): ApartmentSummary[] {
  return SAFEHOUSE_IDS.filter((id) => owned.includes(id)).map((id) => {
    const def = SAFEHOUSE_BY_ID[id];
    const items = layouts[id] ?? [];
    const entry = save.rent[id];
    return {
      id,
      name: def.name,
      district: def.district,
      areaSqm: safehouseArea(def),
      rentPerDay: rentFor(id),
      furnitureCount: items.length,
      furnitureValue: furnitureValue(items),
      resaleValue: furnitureResaleValue(items),
      alarm: hasAlarm(save, id),
      rentStatus: entry?.status === 'mahnung' ? 'mahnung' : 'ok',
      lastDay: entry?.status === 'mahnung' ? entry.lastDay : null,
      home: id === last,
    };
  });
}
