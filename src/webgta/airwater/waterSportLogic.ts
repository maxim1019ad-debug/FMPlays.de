/**
 * Reine Logik für den Wasser-Spielteil (ab v9.11), ohne Three/DOM – vollständig testbar:
 * Miete/Kauf, Angeln vom Boot, Schmuggel-Auftrag, Schnellboot-Rennen mit drei Gegnern,
 * Tauchen mit Sauerstoff, Anlegen am Steg und Wasserschutzpolizei.
 */
import type { BoatId } from './airwaterData';
import {
  BOAT_FISHING_BITE_WINDOW,
  BOAT_FISHING_WAIT_MAX,
  BOAT_FISHING_WAIT_MIN,
  BOAT_FISH_ORDER,
  BOAT_FISH_SPECIES,
  BOAT_RENTAL_PRICES,
  DIVE_SITE,
  RENTAL_BOAT_IDS,
  SMUGGLE,
  SPEEDBOAT_RACE,
  isInHarborWater,
  type BoatFishDef,
  type BoatFishId,
  type BoatRaceCheckpoint,
  type DiveItemDef,
} from './waterSportData';

/* ------------------------------------------------------------------ Spielstand-Typen */

export interface WaterSportSaveLike {
  ownedBoats: string[];
  rentedUntil: Record<string, number>;
  boatFishCaught: number;
  boatFishBestKg: number;
  boatFishEarned: number;
  smuggled: number;
  smugglingEarned: number;
  boatRaceWins: number;
  boatRaceBestSec: number | null;
  wreckParts: string[];
  diveCount: number;
  diveRewardClaimed: boolean;
  policeBoatChases: number;
}

/* ------------------------------------------------------------------ Miete & Kauf */

export function isRentalBoatId(value: unknown): value is BoatId {
  return typeof value === 'string' && (RENTAL_BOAT_IDS as readonly string[]).includes(value);
}

/** Darf das Boot an einem Spieltag benutzt werden? (kostenlose Boote sind immer frei) */
export function boatUsable(save: WaterSportSaveLike, boatId: BoatId, day: number): boolean {
  if (!isRentalBoatId(boatId)) return true;
  if (save.ownedBoats.includes(boatId)) return true;
  const until = save.rentedUntil[boatId];
  return typeof until === 'number' && Number.isFinite(until) && day <= until;
}

export interface BoatPurchaseResult {
  ok: boolean;
  save: WaterSportSaveLike;
  cost: number;
  message: string;
}

export function rentBoat(save: WaterSportSaveLike, boatId: BoatId, day: number, cash: number): BoatPurchaseResult {
  if (!isRentalBoatId(boatId)) {
    return { ok: false, save, cost: 0, message: 'Dieses Boot steht nicht im Verleih.' };
  }
  const price = BOAT_RENTAL_PRICES[boatId];
  if (boatUsable(save, boatId, day)) {
    return { ok: false, save, cost: 0, message: 'Dieses Boot hast du schon (gemietet oder gekauft).' };
  }
  if (!Number.isFinite(cash) || cash < price.rent) {
    return { ok: false, save, cost: 0, message: `Zu wenig Geld – die Miete kostet $${price.rent}.` };
  }
  const next: WaterSportSaveLike = {
    ...save,
    rentedUntil: { ...save.rentedUntil, [boatId]: Math.floor(day) + 1 },
  };
  return { ok: true, save: next, cost: price.rent, message: `Boot für einen Tag gemietet (−$${price.rent}).` };
}

export function buyBoat(save: WaterSportSaveLike, boatId: BoatId, cash: number): BoatPurchaseResult {
  if (!isRentalBoatId(boatId)) {
    return { ok: false, save, cost: 0, message: 'Dieses Boot steht nicht im Verkauf.' };
  }
  const price = BOAT_RENTAL_PRICES[boatId];
  if (save.ownedBoats.includes(boatId)) {
    return { ok: false, save, cost: 0, message: 'Dieses Boot gehört dir schon.' };
  }
  if (!Number.isFinite(cash) || cash < price.buy) {
    return { ok: false, save, cost: 0, message: `Zu wenig Geld – der Kauf kostet $${price.buy}.` };
  }
  const owned = save.ownedBoats.includes(boatId) ? save.ownedBoats : [...save.ownedBoats, boatId];
  return {
    ok: true,
    save: { ...save, ownedBoats: owned },
    cost: price.buy,
    message: `Boot gekauft (−$${price.buy}).`,
  };
}

/* ------------------------------------------------------------------ Angeln vom Boot */

export interface BoatFishCatch {
  species: BoatFishId;
  name: string;
  kg: number;
  cm: number;
  price: number;
  hour: number;
  weather: string;
}

function timeSlot(hour: number): 'morgen' | 'tag' | 'abend' | 'nacht' {
  const h = ((Number.isFinite(hour) ? hour : 12) % 24 + 24) % 24;
  if (h >= 5 && h < 11) return 'morgen';
  if (h >= 11 && h < 17) return 'tag';
  if (h >= 17 && h < 22) return 'abend';
  return 'nacht';
}

function weatherGroup(kind: string): 'sonne' | 'regen' | 'schnee' {
  const k = (kind || '').toLowerCase();
  if (k.includes('rain') || k.includes('thunder') || k.includes('storm')) return 'regen';
  if (k.includes('snow')) return 'schnee';
  return 'sonne';
}

export function pickBoatFish(hour: number, weatherKind: string, rng: () => number = Math.random): BoatFishDef {
  const slot = timeSlot(hour);
  const group = weatherGroup(weatherKind);
  let candidates = BOAT_FISH_ORDER.map((id) => BOAT_FISH_SPECIES[id]).filter(
    (def) => (def.time === 'any' || def.time.includes(slot)) && (def.weather === 'any' || def.weather.includes(group)),
  );
  if (candidates.length === 0) {
    candidates = BOAT_FISH_ORDER.map((id) => BOAT_FISH_SPECIES[id]).filter((def) => def.time === 'any' || def.time.includes(slot));
  }
  if (candidates.length === 0) candidates = [BOAT_FISH_SPECIES.hering];
  const total = candidates.reduce((sum, def) => sum + def.weight, 0);
  let roll = rng() * total;
  for (const def of candidates) {
    roll -= def.weight;
    if (roll <= 0) return def;
  }
  return candidates[candidates.length - 1]!;
}

export function rollBoatCatch(
  def: BoatFishDef,
  hour: number,
  weatherKind: string,
  rng: () => number = Math.random,
): BoatFishCatch {
  const t = Math.pow(Math.max(0, Math.min(1, rng())), 1.4);
  const kg = Math.round((def.minKg + (def.maxKg - def.minKg) * t) * 100) / 100;
  const jitter = 0.88 + rng() * 0.24;
  const cm = Math.max(8, Math.round((kg * def.cmPerKg * jitter + 10) * 10) / 10);
  const price = Math.max(4, Math.round(kg * def.pricePerKg));
  return { species: def.id, name: def.name, kg, cm, price, hour, weather: weatherKind };
}

export type BoatFishingPhase = 'idle' | 'waiting' | 'bite' | 'caught' | 'missed';

/** Angelrunde vom Boot: auswerfen, warten, im Biss-Fenster ziehen. */
export class BoatFishingRound {
  phase: BoatFishingPhase = 'idle';
  waitLeft = 0;
  biteLeft = 0;
  hooked: BoatFishCatch | null = null;
  private hour = 12;
  private weather = 'clear';

  cast(hour: number, weatherKind: string, rng: () => number = Math.random): boolean {
    if (this.phase === 'waiting' || this.phase === 'bite') return false;
    this.hour = hour;
    this.weather = weatherKind;
    this.waitLeft = BOAT_FISHING_WAIT_MIN + rng() * (BOAT_FISHING_WAIT_MAX - BOAT_FISHING_WAIT_MIN);
    this.biteLeft = 0;
    this.hooked = null;
    this.phase = 'waiting';
    return true;
  }

  tick(dt: number): 'none' | 'bite' | 'escaped' {
    const step = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.25));
    if (this.phase === 'waiting') {
      this.waitLeft -= step;
      if (this.waitLeft <= 0) {
        this.waitLeft = 0;
        this.phase = 'bite';
        this.biteLeft = BOAT_FISHING_BITE_WINDOW;
        return 'bite';
      }
      return 'none';
    }
    if (this.phase === 'bite') {
      this.biteLeft -= step;
      if (this.biteLeft <= 0) {
        this.biteLeft = 0;
        this.phase = 'missed';
        this.hooked = null;
        return 'escaped';
      }
    }
    return 'none';
  }

  reel(rng: () => number = Math.random): { result: 'caught' | 'missed' | 'tooEarly' | 'idle'; fish?: BoatFishCatch } {
    if (this.phase === 'waiting') {
      this.phase = 'idle';
      return { result: 'tooEarly' };
    }
    if (this.phase === 'bite') {
      const def = pickBoatFish(this.hour, this.weather, rng);
      const fish = rollBoatCatch(def, this.hour, this.weather, rng);
      this.hooked = fish;
      this.phase = 'caught';
      return { result: 'caught', fish };
    }
    if (this.phase === 'missed') {
      this.phase = 'idle';
      return { result: 'missed' };
    }
    this.phase = 'idle';
    return { result: 'idle' };
  }

  reset(): void {
    this.phase = 'idle';
    this.waitLeft = 0;
    this.biteLeft = 0;
    this.hooked = null;
  }
}

/** Trägt einen Boot-Fang in den Spielstand ein (rein, mutiert nicht). */
export function recordBoatCatch(save: WaterSportSaveLike, fish: BoatFishCatch): WaterSportSaveLike {
  return {
    ...save,
    boatFishCaught: save.boatFishCaught + 1,
    boatFishBestKg: Math.max(save.boatFishBestKg, fish.kg),
    boatFishEarned: save.boatFishEarned + fish.price,
  };
}

/* ------------------------------------------------------------------ Schmuggel-Auftrag */

export type SmuggleStatus = 'idle' | 'carrying' | 'done' | 'failed';

export class SmugglingRun {
  status: SmuggleStatus = 'idle';
  timeLeft: number = SMUGGLE.timeLimitSec;

  start(): boolean {
    if (this.status === 'carrying') return false;
    this.status = 'carrying';
    this.timeLeft = SMUGGLE.timeLimitSec;
    return true;
  }

  /** Läuft die Zeit: 'expired', wenn die Fracht nicht rechtzeitig ankommt. */
  tick(dt: number): 'expired' | null {
    if (this.status !== 'carrying') return null;
    this.timeLeft = Math.max(0, this.timeLeft - Math.max(0, Number.isFinite(dt) ? dt : 0));
    if (this.timeLeft <= 0) {
      this.status = 'failed';
      return 'expired';
    }
    return null;
  }

  /** Abliefern an der Übergabestelle; liefert die Belohnung oder 0. */
  deliver(): number {
    if (this.status !== 'carrying') return 0;
    this.status = 'done';
    return SMUGGLE.reward;
  }

  reset(): void {
    this.status = 'idle';
    this.timeLeft = SMUGGLE.timeLimitSec;
  }
}

export function recordSmuggle(save: WaterSportSaveLike): WaterSportSaveLike {
  return {
    ...save,
    smuggled: save.smuggled + 1,
    smugglingEarned: save.smugglingEarned + SMUGGLE.reward,
  };
}

/* ------------------------------------------------------------------ Schnellboot-Rennen */

export type BoatRaceStatus = 'idle' | 'countdown' | 'running' | 'finished' | 'failed';

export interface RaceOpponentState {
  id: string;
  name: string;
  color: number;
  speed: number;
  /** Zurückgelegte Strecke in Metern. */
  distance: number;
  finishedAt: number | null;
}

export interface BoatRaceStepResult {
  passedCheckpoint: boolean;
  finished: boolean;
  failed: boolean;
  rank: number;
  reward: number;
}

function courseLength(checkpoints: readonly BoatRaceCheckpoint[]): number {
  let total = 0;
  for (let i = 1; i < checkpoints.length; i += 1) {
    total += Math.hypot(checkpoints[i]!.x - checkpoints[i - 1]!.x, checkpoints[i]!.z - checkpoints[i - 1]!.z);
  }
  return total;
}

export const SPEEDBOAT_RACE_LENGTH = courseLength(SPEEDBOAT_RACE.checkpoints);

/**
 * Rennen mit dem Schnellboot gegen drei Gegner:
 * - Countdown 3 s, dann laufen Strecke, Zeit und Gegner.
 * - Spieler muss die Checkpoints in Reihenfolge passieren.
 * - Rang = 1 + Gegner, die vor dem Spieler ins Ziel kamen.
 */
export class SpeedboatRace {
  status: BoatRaceStatus = 'idle';
  countdown = 0;
  elapsedSec = 0;
  timeLeft: number = SPEEDBOAT_RACE.timeLimitSec;
  nextIndex = 0;
  finishTime: number | null = null;
  rank = 0;
  reward = 0;
  readonly opponents: RaceOpponentState[];

  constructor() {
    this.opponents = SPEEDBOAT_RACE.opponents.map((o) => ({
      id: o.id,
      name: o.name,
      color: o.color,
      speed: o.speed,
      distance: 0,
      finishedAt: null,
    }));
  }

  get totalCheckpoints(): number {
    return SPEEDBOAT_RACE.checkpoints.length;
  }

  start(): boolean {
    if (this.status === 'countdown' || this.status === 'running') return false;
    this.status = 'countdown';
    this.countdown = SPEEDBOAT_RACE.countdownSec;
    this.elapsedSec = 0;
    this.timeLeft = SPEEDBOAT_RACE.timeLimitSec;
    this.nextIndex = 0;
    this.finishTime = null;
    this.rank = 0;
    this.reward = 0;
    for (const o of this.opponents) {
      o.distance = 0;
      o.finishedAt = null;
    }
    return true;
  }

  cancel(): void {
    this.status = 'idle';
    this.countdown = 0;
    this.nextIndex = 0;
    this.finishTime = null;
  }

  step(dt: number, playerX: number, playerZ: number): BoatRaceStepResult {
    const res: BoatRaceStepResult = { passedCheckpoint: false, finished: false, failed: false, rank: 0, reward: 0 };
    const safeDt = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.1));
    if (this.status === 'countdown') {
      this.countdown = Math.max(0, this.countdown - safeDt);
      if (this.countdown <= 0) this.status = 'running';
      return res;
    }
    if (this.status !== 'running') return res;

    this.elapsedSec += safeDt;
    this.timeLeft = Math.max(0, SPEEDBOAT_RACE.timeLimitSec - this.elapsedSec);
    for (const o of this.opponents) {
      if (o.finishedAt !== null) continue;
      o.distance += o.speed * safeDt;
      if (o.distance >= SPEEDBOAT_RACE_LENGTH) {
        o.distance = SPEEDBOAT_RACE_LENGTH;
        o.finishedAt = this.elapsedSec;
      }
    }

    const cp = SPEEDBOAT_RACE.checkpoints[this.nextIndex];
    if (cp && Math.hypot(playerX - cp.x, playerZ - cp.z) <= cp.radius) {
      this.nextIndex += 1;
      res.passedCheckpoint = true;
      if (this.nextIndex >= SPEEDBOAT_RACE.checkpoints.length) {
        res.finished = true;
        this.finishTime = this.elapsedSec;
        this.status = 'finished';
        this.rank = 1 + this.opponents.filter((o) => o.finishedAt !== null && o.finishedAt < this.finishTime!).length;
        this.reward =
          this.rank === 1 ? SPEEDBOAT_RACE.reward : this.rank === 2 ? SPEEDBOAT_RACE.secondReward : this.rank === 3 ? SPEEDBOAT_RACE.thirdReward : 0;
        res.rank = this.rank;
        res.reward = this.reward;
        return res;
      }
    }

    if (this.elapsedSec >= SPEEDBOAT_RACE.timeLimitSec) {
      this.status = 'failed';
      res.failed = true;
    }
    return res;
  }

  /** Aktueller Rang während des Rennens (1 = vorn). */
  liveRank(playerX: number, playerZ: number): number {
    const cp = SPEEDBOAT_RACE.checkpoints[Math.min(this.nextIndex, SPEEDBOAT_RACE.checkpoints.length - 1)]!;
    const start = SPEEDBOAT_RACE.checkpoints[0]!;
    // Grobe Spielerstrecke: bereits passierte Checkpoints + Abstand zum nächsten.
    let passed = 0;
    for (let i = 1; i < Math.min(this.nextIndex, SPEEDBOAT_RACE.checkpoints.length); i += 1) {
      passed += Math.hypot(
        SPEEDBOAT_RACE.checkpoints[i]!.x - SPEEDBOAT_RACE.checkpoints[i - 1]!.x,
        SPEEDBOAT_RACE.checkpoints[i]!.z - SPEEDBOAT_RACE.checkpoints[i - 1]!.z,
      );
    }
    const segStart = this.nextIndex === 0 ? start : SPEEDBOAT_RACE.checkpoints[this.nextIndex - 1]!;
    const segEnd = cp;
    const segLen = Math.hypot(segEnd.x - segStart.x, segEnd.z - segStart.z) || 1;
    const remaining = Math.min(segLen, Math.hypot(playerX - segEnd.x, playerZ - segEnd.z));
    const progress = passed + Math.max(0, segLen - remaining);
    return 1 + this.opponents.filter((o) => o.finishedAt !== null || o.distance > progress).length;
  }

  /** Position eines Gegners auf der Strecke (für die Darstellung). */
  opponentPose(index: number): { x: number; z: number; heading: number } | null {
    const o = this.opponents[index];
    if (!o) return null;
    const cps = SPEEDBOAT_RACE.checkpoints;
    let dist = o.distance;
    for (let i = 1; i < cps.length; i += 1) {
      const a = cps[i - 1]!;
      const b = cps[i]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      if (dist <= len || i === cps.length - 1) {
        const t = Math.min(1, dist / len);
        return {
          x: a.x + (b.x - a.x) * t,
          z: a.z + (b.z - a.z) * t,
          heading: Math.atan2(b.x - a.x, b.z - a.z),
        };
      }
      dist -= len;
    }
    const first = cps[0]!;
    return { x: first.x, z: first.z, heading: 0 };
  }
}

/** Trägt ein Rennen in den Spielstand ein (rein, mutiert nicht). */
export function recordSpeedboatRace(save: WaterSportSaveLike, won: boolean, finishTime: number | null): WaterSportSaveLike {
  return {
    ...save,
    boatRaceWins: save.boatRaceWins + (won ? 1 : 0),
    boatRaceBestSec:
      finishTime === null
        ? save.boatRaceBestSec
        : save.boatRaceBestSec === null
          ? finishTime
          : Math.min(save.boatRaceBestSec, finishTime),
  };
}

/* ------------------------------------------------------------------ Tauchen */

export class DiveSession {
  active = false;
  oxygen: number = DIVE_SITE.oxygenMax;
  collected: string[] = [];
  /** true, wenn der Sauerstoff ausging und automatisch aufgetaucht wurde. */
  surfacedByOxygen = false;
  private readonly alreadyCollected: ReadonlySet<string>;

  constructor(alreadyCollected: readonly string[] = []) {
    this.alreadyCollected = new Set(alreadyCollected);
  }

  start(): boolean {
    if (this.active) return false;
    this.active = true;
    this.oxygen = DIVE_SITE.oxygenMax;
    this.collected = [];
    this.surfacedByOxygen = false;
    return true;
  }

  /** Verfügbare Ausrüstungsteile (noch nicht geborgen). */
  remainingItems(): DiveItemDef[] {
    return DIVE_SITE.items.filter((item) => !this.alreadyCollected.has(item.id) && !this.collected.includes(item.id));
  }

  step(dt: number): 'oxygen' | null {
    if (!this.active) return null;
    const step = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.25));
    this.oxygen = Math.max(0, this.oxygen - DIVE_SITE.oxygenDrainPerSec * step);
    if (this.oxygen <= 0) {
      this.active = false;
      this.surfacedByOxygen = true;
      return 'oxygen';
    }
    return null;
  }

  /**
   * Ein Teil bergen: kostet Sauerstoff für die Bergungszeit.
   * Liefert false, wenn nicht aktiv, schon geborgen oder kein Sauerstoff mehr.
   */
  collect(itemId: string): boolean {
    if (!this.active || this.oxygen <= 0 || this.collected.includes(itemId) || this.alreadyCollected.has(itemId)) {
      return false;
    }
    const item = DIVE_SITE.items.find((entry) => entry.id === itemId);
    if (!item) return false;
    this.collected.push(itemId);
    this.oxygen = Math.max(0, this.oxygen - item.collectSec * DIVE_SITE.oxygenDrainPerSec);
    if (this.oxygen <= 0) {
      this.active = false;
      this.surfacedByOxygen = true;
    }
    return true;
  }

  surface(): void {
    this.active = false;
  }
}

/** Trägt geborgene Wrackteile/Kiste ein; Belohnung einmalig, wenn alle Teile geborgen sind. */
export function recordDiveItems(
  save: WaterSportSaveLike,
  items: readonly string[],
): { save: WaterSportSaveLike; reward: number; allFound: boolean } {
  const set = new Set(save.wreckParts);
  for (const id of items) {
    if (DIVE_SITE.items.some((item) => item.id === id)) set.add(id);
  }
  const allFound = DIVE_SITE.items.every((item) => set.has(item.id));
  const reward = allFound && !save.diveRewardClaimed ? DIVE_SITE.reward : 0;
  return {
    save: {
      ...save,
      wreckParts: [...set],
      diveCount: save.diveCount + 1,
      diveRewardClaimed: save.diveRewardClaimed || allFound,
    },
    reward,
    allFound,
  };
}

/* ------------------------------------------------------------------ Anlegen am Steg */

export interface DockDef {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
}

/** Anlegen: langsam in der Nähe eines Stegs/Anlegers. */
export function dockingAt(
  x: number,
  z: number,
  speed: number,
  docks: readonly DockDef[],
): { docked: boolean; dock: DockDef | null } {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return { docked: false, dock: null };
  if (Math.abs(Number.isFinite(speed) ? speed : 0) > 2.6) return { docked: false, dock: null };
  let best: DockDef | null = null;
  let bestDist = Infinity;
  for (const dock of docks) {
    const d = Math.hypot(x - dock.x, z - dock.z);
    if (d <= dock.radius && d < bestDist) {
      best = dock;
      bestDist = d;
    }
  }
  return { docked: best !== null, dock: best };
}

/* ------------------------------------------------------------------ Wasserschutzpolizei */

/** Verfolgt die Wasserschutzpolizei? Nur bei Fahndung, im Boot und im Hafenbereich. */
export function shouldWaterPoliceChase(wantedLevel: number, inBoat: boolean, x: number, z: number): boolean {
  const level = Number.isFinite(wantedLevel) ? Math.floor(wantedLevel) : 0;
  return level >= 1 && inBoat && isInHarborWater(x, z);
}

export interface WaterPolicePose {
  x: number;
  z: number;
  heading: number;
  speed: number;
}

/** Einfache Verfolgung: Polizeiboot dreht zum Ziel und fährt hinterher. */
export function stepWaterPoliceBoat(
  pose: WaterPolicePose,
  targetX: number,
  targetZ: number,
  dt: number,
  maxSpeed: number,
  turnRate: number,
): WaterPolicePose {
  const step = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.1));
  const dx = targetX - pose.x;
  const dz = targetZ - pose.z;
  const dist = Math.hypot(dx, dz);
  const desired = Math.atan2(dx, dz);
  let diff = desired - pose.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const turn = Math.max(-turnRate * step, Math.min(turnRate * step, diff));
  const heading = pose.heading + turn;
  const targetSpeed = dist > 7 ? maxSpeed * Math.max(0.35, Math.min(1, dist / 30)) : Math.max(0, dist - 4) * 1.2;
  const speed = pose.speed + (targetSpeed - pose.speed) * Math.min(1, step * 1.6);
  return {
    x: pose.x + Math.sin(heading) * speed * step,
    z: pose.z + Math.cos(heading) * speed * step,
    heading,
    speed,
  };
}
