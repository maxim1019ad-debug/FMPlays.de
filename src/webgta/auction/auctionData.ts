/**
 * Auktionshaus am Hafenkai (v7.5), rein und ohne Three/DOM.
 * - Alle 3 Spieltage 6 Gebrauchtwagen-Angebote (Zustand, Kilometerstand, Tuning, Papiere).
 * - Mitbieten gegen drei computergesteuerte Bieter; Auktion endet nach kurzer Zeit.
 * - Gewinn: Auto am Hof + Abbuchung des Preises.
 * - Additiver Save unter `auction` (alte Stände laden weiter).
 */
import { PAINT_TONES, defaultTuning, sanitizeTuning, vehiclePrice, type VehicleTuning } from '../vehicle/tuning.ts';
import { VEHICLE_OFFERS } from '../vehicle/tuning.ts';
import {
  DEFAULT_VEHICLE_CONDITION,
  TITLE_PAPERS_BONUS,
  describeVehicleCondition,
  sanitizeVehicleCondition,
  usedCarPriceFactor,
  type VehicleCondition,
} from '../vehicle/condition.ts';

/* ------------------------------------------------------------------ Ort */

export const AUCTION_LOCATION = {
  x: -280,
  z: 605,
  interactX: -280,
  interactZ: 600.6,
  interactRadius: 4.2,
  markerX: -280,
  markerZ: 605,
  color: '#ffd23f',
  label: 'Auktionshaus Hafenkai',
  shortLabel: 'Auktion Hafenkai',
  name: 'Auktionator Bernd Kessler',
  role: 'Auktionator',
} as const;

/** Begehbare Halle (offen nach Süden) am Hafenkai. */
export const AUCTION_HALL = {
  x0: -288,
  x1: -272,
  z0: 600,
  z1: 612,
  height: 4.6,
  doorX0: -284,
  doorX1: -276,
} as const;

export const AUCTION_COUNTER = { x0: -283, x1: -277, z0: 604.2, z1: 604.9, height: 1.1 } as const;
export const AUCTION_NPC = { x: -280, z: 606 } as const;
export const AUCTION_BOARD = { x: -280, z: 611.75, width: 6.4, height: 2.2 } as const;
/** Hof: hier stehen gewonnene Autos. */
export const AUCTION_YARD = { x: -280, z: 593, radius: 9 } as const;

export const AUCTION_GREETINGS: readonly string[] = [
  'Willkommen im Auktionshaus Hafenkai. Sechs Wagen, drei Bieter, ein Hammer.',
  'Jeden dritten Spieltag stehen sechs neue Gebrauchtwagen an der Tafel.',
  'Zustand, Kilometer und Papiere stehen dabei – billig heißt nicht umsonst.',
];

/* ------------------------------------------------------------------ Spielstand (additiv) */

export interface AuctionOwnedCar {
  uid: string;
  specId: string;
  name: string;
  condition: number;
  mileage: number;
  papers: boolean;
  tuning: VehicleTuning;
  price: number;
  wonAtCycle: number;
  delivered: boolean;
}

export interface AuctionSave {
  /** Zuletzt abgeschlossener Auktionszyklus (jeder Zyklus = 3 Spieltage). */
  lastCycle: number;
  /** Gewonnene Autos (Hof/Bestand). */
  cars: AuctionOwnedCar[];
  wonCount: number;
  spent: number;
  totalValue: number;
}

export function createDefaultAuctionSave(): AuctionSave {
  return { lastCycle: -1, cars: [], wonCount: 0, spent: 0, totalValue: 0 };
}

function asRecord(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.round(Math.min(max, Math.max(min, n)));
}

export function sanitizeAuctionSave(raw: unknown): AuctionSave {
  const source = asRecord(raw);
  const out = createDefaultAuctionSave();
  out.lastCycle = clampInt(source.lastCycle, -1, -1, 1_000_000);
  if (Array.isArray(source.cars)) {
    for (const entry of source.cars) {
      const r = asRecord(entry);
      const specId = typeof r.specId === 'string' ? r.specId : '';
      if (!specId || !vehiclePrice(specId)) continue;
      const uid = typeof r.uid === 'string' && r.uid.length > 0 ? r.uid.slice(0, 80) : `auction_${specId}`;
      if (out.cars.some((car) => car.uid === uid)) continue;
      const cond = sanitizeVehicleCondition({
        percent: r.condition,
        mileage: r.mileage,
        papers: r.papers,
      });
      out.cars.push({
        uid,
        specId,
        name: typeof r.name === 'string' && r.name.length > 0 ? r.name.slice(0, 80) : specId,
        condition: cond.percent,
        mileage: cond.mileage,
        papers: cond.papers,
        tuning: sanitizeTuning(r.tuning),
        price: clampInt(r.price, 0, 0, 1_000_000),
        wonAtCycle: clampInt(r.wonAtCycle, 0, 0, 1_000_000),
        delivered: r.delivered === true,
      });
      if (out.cars.length >= 120) break;
    }
  }
  out.wonCount = clampInt(source.wonCount, out.cars.length, 0, 1_000_000);
  out.spent = clampInt(source.spent, 0, 0, 1e12);
  out.totalValue = clampInt(source.totalValue, 0, 0, 1e12);
  return out;
}

/* ------------------------------------------------------------------ Runden & Angebote */

export const AUCTION_CYCLE_DAYS = 3;
export const AUCTION_LOT_COUNT = 6;
export const AUCTION_RIVAL_COUNT = 3;
export const AUCTION_DURATION_SEC = 20;
export const AUCTION_EXTEND_SEC = 4;
export const AUCTION_MIN_INCREMENT = 50;
export const TITLE_PAPERS_PRICE = 700;

/** Auktionszyklus: Spieltag 1–3 = Zyklus 0, 4–6 = Zyklus 1, … */
export function auctionCycleForDay(day: number): number {
  const safe = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  return Math.floor((safe - 1) / AUCTION_CYCLE_DAYS);
}

export function dayForAuctionCycle(cycle: number): number {
  return Math.max(0, Math.floor(cycle)) * AUCTION_CYCLE_DAYS + 1;
}

export function daysUntilNextAuction(day: number): number {
  const safe = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const next = (auctionCycleForDay(safe) + 1) * AUCTION_CYCLE_DAYS + 1;
  return next - safe;
}

function seededRng(seed: number): () => number {
  let state = (Math.imul(seed >>> 0, 2654435761) + 0x9e3779b9) >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1389565245) >>> 0;
    return state / 4294967296;
  };
}

/** Fahrzeuge, die bei der Auktion auftauchen dürfen (keine Militärware). */
export const AUCTION_SPEC_POOL: readonly string[] = VEHICLE_OFFERS.filter(
  // Keine Militärware und keine nur zur Laufzeit registrierten Specs (neonVan fehlt in VEHICLE_SPECS).
  (offer) => !['wolf', 'mule', 'rhino', 'neonVan'].includes(offer.specId),
).map((offer) => offer.specId);

export interface AuctionLot {
  id: string;
  cycle: number;
  index: number;
  specId: string;
  name: string;
  classLabel: string;
  condition: number;
  mileage: number;
  papers: boolean;
  tuning: VehicleTuning;
  /** Schätzwert (Zustand, Laufleistung, Tuning, Papiere). */
  estimate: number;
  /** Startgebot der Auktion. */
  startPrice: number;
  conditionLabel: string;
}

/** Erzeugt die 6 Angebote eines Zyklus deterministisch aus der Fahrzeugliste. */
export function buildAuctionLots(cycle: number): AuctionLot[] {
  const safeCycle = Math.max(0, Math.floor(Number.isFinite(cycle) ? cycle : 0));
  const rng = seededRng(0xa0c710 + safeCycle * 7919);
  const pool = [...AUCTION_SPEC_POOL];
  const lots: AuctionLot[] = [];
  for (let i = 0; i < AUCTION_LOT_COUNT && pool.length > 0; i += 1) {
    const pick = Math.floor(rng() * pool.length);
    const specId = pool.splice(pick, 1)[0]!;
    const offer = VEHICLE_OFFERS.find((candidate) => candidate.specId === specId)!;
    const condition = Math.round(35 + rng() * 60); // 35..95 %
    const mileage = Math.round((20_000 + rng() * 165_000) / 100) * 100;
    const papers = rng() < 0.34;
    const tuning = defaultTuning();
    tuning.engine = Math.floor(rng() * 3); // 0..2
    tuning.turbo = Math.floor(rng() * 2); // 0..1
    tuning.brakes = Math.floor(rng() * 2);
    tuning.tires = rng() < 0.35 ? 'sport' : 'standard';
    tuning.finish = rng() < 0.25 ? 'matte' : rng() < 0.5 ? 'metallic' : 'gloss';
    if (rng() < 0.6) tuning.color = PAINT_TONES[Math.floor(rng() * PAINT_TONES.length)]!.hex;
    const base = vehiclePrice(specId) ?? 1500;
    const cond: VehicleCondition = { percent: condition, mileage, papers };
    const factor = usedCarPriceFactor(cond);
    const tuningValue = tuning.engine * 250 + tuning.turbo * 300 + tuning.brakes * 220 + (tuning.tires === 'sport' ? 140 : 0) + (tuning.color !== null ? 100 : 0);
    const estimate = Math.max(250, Math.round((base * factor + tuningValue) / 10) * 10);
    const startPrice = Math.max(150, Math.round((estimate * 0.55) / 10) * 10);
    lots.push({
      id: `lot-${safeCycle}-${i + 1}`,
      cycle: safeCycle,
      index: i,
      specId,
      name: offer.name,
      classLabel: offer.classLabel,
      condition,
      mileage,
      papers,
      tuning,
      estimate,
      startPrice,
      conditionLabel: describeVehicleCondition(cond),
    });
  }
  return lots;
}

export function auctionLotsForDay(day: number): AuctionLot[] {
  return buildAuctionLots(auctionCycleForDay(day));
}

/* ------------------------------------------------------------------ Bieter & Auktion */

export interface RivalBidder {
  id: string;
  name: string;
  budget: number;
  active: boolean;
  nextBidIn: number;
  bids: number;
}

export type AuctionHighest = 'start' | 'player' | 'rival0' | 'rival1' | 'rival2';

export type AuctionStatus = 'idle' | 'running' | 'ended' | 'won' | 'lost';

export interface AuctionSession {
  lot: AuctionLot;
  status: AuctionStatus;
  currentBid: number;
  highest: AuctionHighest;
  /** Eigener Höchststand reserviert den Betrag (wird beim Gewinn abgebucht). */
  playerCommitted: number;
  timeLeft: number;
  rivals: RivalBidder[];
  log: string[];
}

const RIVAL_NAMES = ['Händlerin Vera Kolb', 'Sammler Tom Brack', 'Schrauber Ali Demir'] as const;

function rivalId(index: number): AuctionHighest {
  return `rival${index}` as AuctionHighest;
}

export function createAuctionSession(lot: AuctionLot, rng: () => number = Math.random): AuctionSession {
  const cycleRng = seededRng(0x5150 + lot.cycle * 131 + lot.index * 17);
  const rivals: RivalBidder[] = [];
  for (let i = 0; i < AUCTION_RIVAL_COUNT; i += 1) {
    const mult = 1.55 + cycleRng() * 1.9; // Budget 1,55×–3,45× des Startgebots
    rivals.push({
      id: `rival_${i}`,
      name: RIVAL_NAMES[i] ?? `Bieter ${i + 1}`,
      budget: Math.max(lot.startPrice + AUCTION_MIN_INCREMENT, Math.round((lot.startPrice * mult) / 10) * 10),
      active: true,
      nextBidIn: 0.8 + i * 0.7 + cycleRng() * 1.2,
      bids: 0,
    });
  }
  // rng wird für spätere Rivalen-Entscheidungen mitgenutzt, damit Tests deterministisch bleiben.
  void rng;
  return {
    lot,
    status: 'running',
    currentBid: lot.startPrice,
    highest: 'start',
    playerCommitted: 0,
    timeLeft: AUCTION_DURATION_SEC,
    rivals,
    log: [`Auktion startet: ${lot.name} ab $${lot.startPrice}.`],
  };
}

export interface BidResult {
  ok: boolean;
  reason: string;
  session: AuctionSession;
}

/** Spieler bietet (Betrag mindestens aktuelles Gebot + Schritt; nie gegen sich selbst). */
export function placePlayerBid(
  session: AuctionSession,
  amount: number,
  cash: number,
): BidResult {
  if (session.status !== 'running') return { ok: false, reason: 'Auktion ist beendet.', session };
  if (session.highest === 'player') return { ok: false, reason: 'Du bist schon Höchstbieter.', session };
  const min = session.currentBid + AUCTION_MIN_INCREMENT;
  const bid = Math.max(min, Math.round(Number.isFinite(amount) ? amount : min));
  if (bid < min) return { ok: false, reason: `Mindestgebot $${min}.`, session };
  if (!Number.isFinite(cash) || cash < bid) return { ok: false, reason: `Zu wenig Bargeld (${bid} $ nötig).`, session };
  const next: AuctionSession = {
    ...session,
    currentBid: bid,
    highest: 'player',
    playerCommitted: bid,
    timeLeft: Math.min(AUCTION_DURATION_SEC, session.timeLeft + AUCTION_EXTEND_SEC),
    rivals: session.rivals.map((rival) => ({ ...rival, nextBidIn: Math.max(rival.nextBidIn, 0.5) })),
    log: [...session.log.slice(-5), `Du bietest $${bid}.`],
  };
  return { ok: true, reason: '', session: next };
}

export interface AuctionTickResult {
  session: AuctionSession;
  /** true, wenn in diesem Schritt ein Rivale geboten hat. */
  rivalBid: boolean;
}

/** Ein Zeitschritt der Auktion: Rivalen ziehen mit und am Ende fällt der Hammer. */
export function tickAuction(session: AuctionSession, dt: number, rng: () => number = Math.random): AuctionTickResult {
  if (session.status !== 'running') return { session, rivalBid: false };
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  let rivals = session.rivals.map((rival) => ({ ...rival, nextBidIn: rival.nextBidIn - step }));
  let timeLeft = session.timeLeft - step;
  let currentBid = session.currentBid;
  let highest = session.highest;
  let playerCommitted = session.playerCommitted;
  let rivalBid = false;
  const log = [...session.log];
  let changed = false;

  // Höchstens ein Rivalengebot pro Tick, damit die Auktion nachvollziehbar bleibt.
  // Rivalen bieten auch gegen den Spieler mit, solange Budget und Zeit reichen.
  const readyIndex = rivals.findIndex((rival, index) => rival.active && rival.nextBidIn <= 0 && rivalId(index) !== highest);
  if (readyIndex >= 0) {
    const rival = rivals[readyIndex]!;
    const next = currentBid + AUCTION_MIN_INCREMENT;
    const decision = rng();
    if (next <= rival.budget && decision < 0.86) {
      currentBid = next;
      highest = rivalId(readyIndex);
      playerCommitted = 0;
      rivalBid = true;
      rivals = rivals.map((entry, index) =>
        index === readyIndex
          ? { ...entry, bids: entry.bids + 1, nextBidIn: 1.1 + rng() * 1.8 }
          : entry,
      );
      log.push(`${rival.name} bietet $${next}.`);
      changed = true;
    } else if (next > rival.budget) {
      rivals = rivals.map((entry, index) => (index === readyIndex ? { ...entry, active: false } : entry));
      log.push(`${rival.name} steigt aus (Budget $${rival.budget}).`);
      changed = true;
    } else {
      rivals = rivals.map((entry, index) => (index === readyIndex ? { ...entry, nextBidIn: 0.7 + rng() * 0.9 } : entry));
      changed = true;
    }
  }
  if (changed) { /* Log wurde oben ergänzt. */ }
  if (timeLeft <= 0 && highest !== 'player') {
    // Letzte Chance für einen aktiven Rivalen, falls die Zeit ablief.
    timeLeft = 0;
    return {
      session: {
        ...session,
        status: 'lost',
        currentBid,
        highest,
        playerCommitted,
        timeLeft,
        rivals,
        log: [...log.slice(-5), 'Hammer gefallen – Auto geht an einen anderen Bieter.'],
      },
      rivalBid,
    };
  }
  if (timeLeft <= 0) {
    return {
      session: {
        ...session,
        status: 'won',
        currentBid,
        highest,
        playerCommitted,
        timeLeft: 0,
        rivals,
        log: [...log.slice(-5), `Hammer gefallen – du gewinnst ${session.lot.name} für $${playerCommitted}.`],
      },
      rivalBid,
    };
  }
  return {
    session: {
      ...session,
      currentBid,
      highest,
      playerCommitted,
      timeLeft,
      rivals,
      log: log.slice(-5),
    },
    rivalBid,
  };
}

/** Schnelles Vorgebieten: nächstes sinnvolles Gebot (mind. Schritt, auf 10 $ gerundet). */
export function nextPlayerBid(session: AuctionSession, increment: number): number {
  const step = Math.max(AUCTION_MIN_INCREMENT, Math.round(Number.isFinite(increment) ? increment : AUCTION_MIN_INCREMENT));
  return Math.ceil((session.currentBid + step) / 10) * 10;
}

/* ------------------------------------------------------------------ Gewinn verbuchen */

export function auctionCarToCondition(car: Pick<AuctionOwnedCar, 'condition' | 'mileage' | 'papers'>): VehicleCondition {
  return sanitizeVehicleCondition({ percent: car.condition, mileage: car.mileage, papers: car.papers });
}

export interface AuctionWinResult {
  ok: boolean;
  reason: string;
  price: number;
  car: AuctionOwnedCar | null;
  save: AuctionSave;
}

/** Gewinn in den Spielstand eintragen (ohne Geldabzug – der Aufrufer bucht ab). */
export function recordAuctionWin(save: AuctionSave, lot: AuctionLot, price: number): AuctionWinResult {
  const clean = sanitizeAuctionSave(save);
  const safePrice = Math.max(0, Math.round(Number.isFinite(price) ? price : lot.startPrice));
  const car: AuctionOwnedCar = {
    uid: `auction_${lot.cycle}_${lot.index}_${clean.cars.length}`,
    specId: lot.specId,
    name: lot.name,
    condition: lot.condition,
    mileage: lot.mileage,
    papers: lot.papers,
    tuning: sanitizeTuning(lot.tuning),
    price: safePrice,
    wonAtCycle: lot.cycle,
    delivered: true,
  };
  clean.cars.push(car);
  if (clean.cars.length > 120) clean.cars = clean.cars.slice(clean.cars.length - 120);
  clean.lastCycle = Math.max(clean.lastCycle, lot.cycle);
  clean.wonCount += 1;
  clean.spent += safePrice;
  clean.totalValue += lot.estimate;
  return { ok: true, reason: '', price: safePrice, car, save: sanitizeAuctionSave(clean) };
}

/** Kfz-Brief + Papiere für ein gewonnenes Auto nachtragen (erhöht den Verkaufswert um 25 %). */
export function applyTitlePapers(
  save: AuctionSave,
  uid: string,
  cash: number,
): { ok: boolean; reason: string; cost: number; save: AuctionSave } {
  const clean = sanitizeAuctionSave(save);
  const car = clean.cars.find((entry) => entry.uid === uid);
  if (!car) return { ok: false, reason: 'Auto nicht gefunden.', cost: 0, save: clean };
  if (car.papers) return { ok: false, reason: 'Kfz-Brief ist schon vorhanden.', cost: 0, save: clean };
  if (!Number.isFinite(cash) || cash < TITLE_PAPERS_PRICE) {
    return { ok: false, reason: `Zu wenig Bargeld (${TITLE_PAPERS_PRICE} $ nötig).`, cost: 0, save: clean };
  }
  car.papers = true;
  return { ok: true, reason: '', cost: TITLE_PAPERS_PRICE, save: sanitizeAuctionSave(clean) };
}

/** Verkaufswert eines Gebrauchtwagens (Basis, Zustand, Kilometer, Papiere). */
export function usedCarSaleValue(specId: string, condition: Partial<VehicleCondition> | undefined): number {
  const base = vehiclePrice(specId) ?? 1000;
  const clean = sanitizeVehicleCondition(condition ?? DEFAULT_VEHICLE_CONDITION);
  const value = base * usedCarPriceFactor(clean);
  return Math.max(50, Math.round(value / 10) * 10);
}

export { TITLE_PAPERS_BONUS };
