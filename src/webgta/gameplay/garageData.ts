/**
 * Kaufbare, begehbare Garagen in Neon Bay (v3.2).
 * Reine Daten und Logik ohne Three/DOM, damit testbar.
 * Die 3D-/DOM-Umsetzung liegt in garageRooms.ts und Interiors.ts.
 */
import { sanitizeTuning, vehiclePrice, type VehicleTuning } from '../vehicle/tuning';
import { sanitizeVehicleCondition, usedCarPriceFactor, DEFAULT_VEHICLE_CONDITION } from '../vehicle/condition';

export type GarageId = 'hafen-garage' | 'kronen-garage' | 'linden-garage';

export interface GarageDef {
  id: GarageId;
  name: string;
  shortName: string;
  district: string;
  priceLabel: string;
  price: number;
  doorX: number;
  doorZ: number;
  doorYaw: number;
  radius: number;
  color: number;
  accent: string;
  description: string;
  width: number;
  depth: number;
  height: number;
}

/** Maximal so viele Fahrzeuge passen in eine Garage. */
export const GARAGE_CAPACITY = 4;
/** Abstand des Tores / Fahrzeug-Spawnpunkts vor der Garagentür. */
export const GARAGE_GATE_OFFSET = 4.8;

export const GARAGES: readonly GarageDef[] = [
  {
    id: 'hafen-garage',
    name: 'Hafengarage',
    shortName: 'Hafen',
    district: 'Eisenkai',
    priceLabel: 'Günstig',
    price: 900,
    doorX: -234,
    doorZ: 400,
    doorYaw: Math.PI / 2,
    radius: 4.4,
    color: 0xff8a3d,
    accent: '#ff8a3d',
    description: 'Robuste Halle am Hafen mit Tor zur Straße und Platz für vier Autos.',
    width: 16,
    depth: 12,
    height: 4.6,
  },
  {
    id: 'kronen-garage',
    name: 'Kronengarage',
    shortName: 'Kronen',
    district: 'Altstadt Kronenviertel',
    priceLabel: 'Mittel',
    price: 2400,
    doorX: -169.2,
    doorZ: -600,
    doorYaw: Math.PI / 2,
    radius: 4.4,
    color: 0xffd27a,
    accent: '#ffd27a',
    description: 'Alte Steingarage im Kronenviertel – Tor, Werkbank und vier Stellplätze.',
    width: 17,
    depth: 12,
    height: 4.4,
  },
  {
    id: 'linden-garage',
    name: 'Parkgarage Lindenpark',
    shortName: 'Linden',
    district: 'Lindenpark',
    priceLabel: 'Luxus',
    price: 4200,
    doorX: -646.2,
    doorZ: 120,
    doorYaw: Math.PI / 2,
    radius: 4.4,
    color: 0x7dffb2,
    accent: '#7dffb2',
    description: 'Neon beleuchtete Parkgarage am Lindenpark mit vier Autostellplätzen.',
    width: 18,
    depth: 13,
    height: 4.8,
  },
];

export const GARAGE_IDS: readonly GarageId[] = GARAGES.map((def) => def.id);

export const GARAGE_BY_ID: Readonly<Record<GarageId, GarageDef>> = Object.fromEntries(
  GARAGES.map((def) => [def.id, def]),
) as Record<GarageId, GarageDef>;

export function isGarageId(value: unknown): value is GarageId {
  return typeof value === 'string' && (GARAGE_IDS as readonly string[]).includes(value);
}

/** Tor / Fahrzeug-Spawnpunkt vor der Garage. */
export function garageGate(def: GarageDef): { x: number; z: number; heading: number } {
  return {
    x: def.doorX + Math.sin(def.doorYaw) * GARAGE_GATE_OFFSET,
    z: def.doorZ + Math.cos(def.doorYaw) * GARAGE_GATE_OFFSET,
    heading: def.doorYaw,
  };
}

/** Punkt vor dem Tor, an dem der Spieler zu Fuß steht. */
export function garageExitPosition(def: GarageDef): { x: number; z: number; yaw: number } {
  const gate = garageGate(def);
  return { x: gate.x, z: gate.z, yaw: gate.heading };
}

/** Startpunkt im Garagen-Innenraum (an der Tür, Blick in die Halle). */
export function garageInteriorSpawn(def: GarageDef): { x: number; y: number; z: number; yaw: number } {
  return { x: 0, y: 0, z: def.depth / 2 - 1.4, yaw: Math.PI };
}

/** Nächste Garagentür in Reichweite (auch für Fahrzeuge mit größerem Radius). */
export function findNearbyGarage(x: number, z: number, extraRadius = 0): GarageDef | null {
  let best: GarageDef | null = null;
  let bestDist = Infinity;
  for (const def of GARAGES) {
    const dist = Math.hypot(def.doorX - x, def.doorZ - z);
    if (dist <= def.radius + extraRadius && dist < bestDist) {
      best = def;
      bestDist = dist;
    }
  }
  return best;
}

/** In der Garage gespeichertes Fahrzeug (Save, additiv ab v3.2). */
export interface StoredVehicle {
  uid: string;
  specId: string;
  name: string;
  /** Kennzeichen, z. B. "NB-KX 482". */
  plate: string;
  health: number;
  maxHealth: number;
  /** Lackfarbe (Hex, 0 = Werksfarbe). */
  color: number;
  tuning: VehicleTuning;
  /** Gebrauchtwagen-Zustand in Prozent (additiv, v7.5; Standard 100). */
  condition?: number;
  /** Kilometerstand (additiv, v7.5). */
  mileage?: number;
  /** Kfz-Brief/Papiere vorhanden (additiv, v7.5; +25 % Verkaufswert). */
  papers?: boolean;
}

/** Garagen im Spielstand: gekaufte Garagen + gespeicherte Fahrzeuge je Garage. */
export interface GaragesSave {
  owned: GarageId[];
  stored: Record<string, StoredVehicle[]>;
}

export function createDefaultGaragesSave(): GaragesSave {
  return { owned: [], stored: {} };
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/** Bereinigt den Garagen-Teil des Spielstands (alte Saves ohne garages bleiben gültig). */
export function sanitizeGaragesSave(raw: unknown, knownSpecIds: readonly string[]): GaragesSave {
  const source = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const owned: GarageId[] = [];
  if (Array.isArray(source.owned)) {
    for (const item of source.owned) {
      if (isGarageId(item) && !owned.includes(item)) owned.push(item);
    }
  }
  const stored: Record<string, StoredVehicle[]> = {};
  const storedRaw = typeof source.stored === 'object' && source.stored !== null && !Array.isArray(source.stored)
    ? (source.stored as Record<string, unknown>)
    : {};
  for (const garageId of GARAGE_IDS) {
    const list = storedRaw[garageId];
    if (!Array.isArray(list)) continue;
    const out: StoredVehicle[] = [];
    const seenUids = new Set<string>();
    for (const entry of list) {
      const v = sanitizeStoredVehicle(entry, knownSpecIds);
      if (!v || seenUids.has(v.uid)) continue;
      seenUids.add(v.uid);
      out.push(v);
      if (out.length >= GARAGE_CAPACITY) break;
    }
    stored[garageId] = out;
  }
  return { owned, stored };
}

export function sanitizeStoredVehicle(raw: unknown, knownSpecIds: readonly string[]): StoredVehicle | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const specId = typeof r.specId === 'string' ? r.specId : '';
  if (!knownSpecIds.includes(specId)) return null;
  const uid = typeof r.uid === 'string' && r.uid.length > 0 ? r.uid.slice(0, 80) : `veh_${specId}`;
  const maxHealth = clampNumber(r.maxHealth, 1000, 1, 20000);
  const name = typeof r.name === 'string' && r.name.length > 0 ? r.name.slice(0, 80) : specId;
  const plate = typeof r.plate === 'string' && r.plate.length > 0 ? r.plate.slice(0, 20) : makePlate(uid);
  return {
    uid,
    specId,
    name,
    plate,
    health: Math.round(clampNumber(r.health, maxHealth, 1, maxHealth)),
    maxHealth: Math.round(maxHealth),
    color: Math.round(clampNumber(r.color, 0, 0, 0xffffff)),
    tuning: sanitizeTuning(r.tuning),
    condition: sanitizeVehicleCondition({ percent: r.condition, mileage: r.mileage, papers: r.papers }).percent,
    mileage: sanitizeVehicleCondition({ percent: r.condition, mileage: r.mileage, papers: r.papers }).mileage,
    papers: sanitizeVehicleCondition({ percent: r.condition, mileage: r.mileage, papers: r.papers }).papers,
  };
}

/** Deterministisches Kennzeichen aus der Fahrzeug-ID, z. B. "NB-KX 482". */
export function makePlate(uid: string): string {
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i += 1) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const a = letters[hash % letters.length]!;
  const b = letters[Math.floor(hash / letters.length) % letters.length]!;
  const num = String(100 + (Math.floor(hash / 1024) % 900));
  return `NB-${a}${b} ${num}`;
}

export interface GarageContext {
  cash: number;
  owned: readonly GarageId[];
}

export type GaragePurchaseResult =
  | { ok: true; message: string; cashDelta: number; id: GarageId }
  | { ok: false; reason: 'unknown' | 'owned' | 'poor'; message: string };

/** Prüft einen Garagenkauf (wie Wohnungskauf über das Konto/Bargeld). */
export function evaluateGaragePurchase(id: string, ctx: GarageContext): GaragePurchaseResult {
  if (!isGarageId(id)) return { ok: false, reason: 'unknown', message: 'Unbekannte Garage' };
  const def = GARAGE_BY_ID[id];
  if (ctx.owned.includes(id)) return { ok: false, reason: 'owned', message: 'Garage ist schon in deinem Besitz' };
  const cash = Number.isFinite(ctx.cash) ? ctx.cash : 0;
  if (cash < def.price) {
    return { ok: false, reason: 'poor', message: `Zu wenig Geld (${def.price - Math.floor(cash)} $ fehlen)` };
  }
  return { ok: true, message: `${def.name} gekauft (−${def.price} $)`, cashDelta: -def.price, id };
}

export type GarageActionResult =
  | { ok: true; message: string; cashDelta: number }
  | { ok: false; reason: string; message: string };

/** Darf ein Fahrzeug in dieser Garage eingelagert werden? */
export function evaluateStoreVehicle(
  garageId: string,
  storedCount: number,
  ctx: { owned: readonly GarageId[]; specId: string; destroyed?: boolean },
): GarageActionResult {
  if (!isGarageId(garageId)) return { ok: false, reason: 'unknown', message: 'Unbekannte Garage' };
  if (!ctx.owned.includes(garageId)) return { ok: false, reason: 'not-owned', message: 'Garage ist nicht in deinem Besitz' };
  if (ctx.destroyed) return { ok: false, reason: 'destroyed', message: 'Schrottauto kann nicht eingelagert werden' };
  if (!ctx.specId) return { ok: false, reason: 'invalid', message: 'Kein gültiges Fahrzeug' };
  if (storedCount >= GARAGE_CAPACITY) {
    return { ok: false, reason: 'full', message: `Garage ist voll (${GARAGE_CAPACITY}/${GARAGE_CAPACITY})` };
  }
  const def = GARAGE_BY_ID[garageId];
  return { ok: true, message: `Fahrzeug in ${def.name} eingelagert`, cashDelta: 0 };
}

/** Kann das Fahrzeug herausgeholt werden? */
export function evaluateRetrieveVehicle(
  garageId: string,
  storedCount: number,
  ctx: { owned: readonly GarageId[]; uid: string },
): GarageActionResult {
  if (!isGarageId(garageId)) return { ok: false, reason: 'unknown', message: 'Unbekannte Garage' };
  if (!ctx.owned.includes(garageId)) return { ok: false, reason: 'not-owned', message: 'Garage ist nicht in deinem Besitz' };
  if (storedCount <= 0) return { ok: false, reason: 'empty', message: 'Garage ist leer' };
  if (!ctx.uid) return { ok: false, reason: 'invalid', message: 'Fahrzeug nicht gefunden' };
  return { ok: true, message: 'Fahrzeug herausgeholt', cashDelta: 0 };
}

/** Verkaufspreis: halber Kaufpreis (mindestens 50 $); Zustand und Kfz-Brief zählen mit. */
export function garageSellPrice(
  vehicle: Pick<StoredVehicle, 'specId'> & Partial<Pick<StoredVehicle, 'condition' | 'mileage' | 'papers'>>,
): number {
  const base = vehiclePrice(vehicle.specId) ?? 1000;
  const hasUsedInfo = vehicle.condition !== undefined || vehicle.papers === true || (vehicle.mileage ?? 0) > 0;
  if (!hasUsedInfo) return Math.max(50, Math.round(base * 0.5));
  const cond = sanitizeVehicleCondition({
    percent: vehicle.condition ?? DEFAULT_VEHICLE_CONDITION.percent,
    mileage: vehicle.mileage ?? 0,
    papers: vehicle.papers === true,
  });
  // Gebrauchtwagen: halber Kaufpreis × Zustand/Kilometer, Papier +25 %.
  const factor = usedCarPriceFactor({ ...cond, papers: false });
  const papersFactor = cond.papers ? 1.25 : 1;
  return Math.max(50, Math.round((base * 0.5 * factor * papersFactor) / 10) * 10);
}

/** Verkauf eines gespeicherten Fahrzeugs prüfen. */
export function evaluateSellVehicle(
  garageId: string,
  vehicle: StoredVehicle | null,
  ctx: { owned: readonly GarageId[] },
): GarageActionResult {
  if (!isGarageId(garageId)) return { ok: false, reason: 'unknown', message: 'Unbekannte Garage' };
  if (!ctx.owned.includes(garageId)) return { ok: false, reason: 'not-owned', message: 'Garage ist nicht in deinem Besitz' };
  if (!vehicle) return { ok: false, reason: 'invalid', message: 'Fahrzeug nicht gefunden' };
  const price = garageSellPrice(vehicle);
  return { ok: true, message: `${vehicle.name} verkauft (+${price} $)`, cashDelta: price };
}

/** Zustand in Prozent (100 = heil). */
export function vehicleConditionPercent(vehicle: Pick<StoredVehicle, 'health' | 'maxHealth'>): number {
  if (!Number.isFinite(vehicle.health) || !Number.isFinite(vehicle.maxHealth) || vehicle.maxHealth <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((vehicle.health / vehicle.maxHealth) * 100)));
}

/** Taxi-Preis für eine Schnellreise über `distanceM` Meter (15–90 $, in 5er-Schritten). */
export function taxiPriceForDistance(distanceM: number): number {
  const d = Number.isFinite(distanceM) ? Math.max(0, distanceM) : 0;
  return Math.max(15, Math.min(90, Math.round((15 + d * 0.06) / 5) * 5));
}
