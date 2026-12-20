/**
 * Alltag mit der Polizei (rein rechnerisch, ohne Three/DOM):
 * - Verkehrskontrollen (zu schnell, ohne Licht bei Nacht, beschädigtes Auto)
 * - Blitzer (feste Kameras + mobiler Blitzer, der je Spieltag den Ort wechselt)
 * - Haftbefehl nach Flucht ab 3 Sternen (bleibt ein paar Spieltage)
 * - Anwalt (Anruf über das Handy, kostet Geld, Wartezeit) und Gericht
 * - Festnahme bei 0–1 Sternen (Ansprechen, Handschellen) statt Schießen
 *
 * Alle Regeln sind deterministisch und ohne Spielstand-Nebenwirkungen testbar.
 */

import type { RoadGraph } from '../world/roadGraph';

// ------------------------------------------------------------ Verkehrskontrolle

export type TrafficStopReason = 'speeding' | 'no_lights' | 'damaged';
export type TrafficStopPhase = 'none' | 'pull_over' | 'conversation' | 'done';
export type TrafficStopChoice = 'pay' | 'flee';

/** Zuschlag über dem Tempolimit (m/s), ab dem eine Kontrolle auslöst (~16 km/h). */
export const SPEEDING_TOLERANCE = 4.5;
/** Ab dieser Nachtstärke gilt Nacht (Scheinwerfer nötig). */
export const NIGHT_LIGHTS_FACTOR = 0.5;
/** Unter diesem Anteil der maximalen Gesundheit gilt ein Auto als beschädigt. */
export const DAMAGED_HEALTH_FRAC = 0.5;
/** So lange muss der Spieler stehen, bis das Gespräch beginnt. */
export const STOP_STAND_SEC = 1.5;
/** Längste Fahrt nach dem Anhaltesignal, bevor Flucht gilt. */
export const STOP_FLEE_MOVE_SEC = 4;
/** Ab diesem Tempo (m/s) gilt weiterfahren nach dem Anhalten als Flucht. */
export const STOP_FLEE_SPEED = 12;

export interface TrafficStopInput {
  speed: number;
  limit: number;
  nightFactor: number;
  lightsOn: boolean;
  healthFrac: number;
}

export interface TrafficStopState {
  phase: TrafficStopPhase;
  reason: TrafficStopReason | null;
  fine: number;
  stoppedSec: number;
  runSec: number;
  /** Zu schnell gefahrene km/h (nur Anzeige). */
  overKmh: number;
  /** Kurzer Gesprächssatz des Beamten. */
  dialog: string;
}

export const IDLE_TRAFFIC_STOP: TrafficStopState = Object.freeze({
  phase: 'none',
  reason: null,
  fine: 0,
  stoppedSec: 0,
  runSec: 0,
  overKmh: 0,
  dialog: '',
});

/** Liegt ein Verkehrsverstoß vor, der eine Kontrolle auslöst? */
export function trafficStopReason(input: TrafficStopInput): TrafficStopReason | null {
  if (!Number.isFinite(input.speed)) return null;
  const speed = Math.max(0, input.speed);
  if (input.healthFrac <= DAMAGED_HEALTH_FRAC) return 'damaged';
  if (input.nightFactor >= NIGHT_LIGHTS_FACTOR && !input.lightsOn) return 'no_lights';
  if (speed > Math.max(0, input.limit) + SPEEDING_TOLERANCE) return 'speeding';
  return null;
}

/** Bußgeld einer Verkehrskontrolle (Bargeld, auf 5 $ gerundet). */
export function trafficStopFine(reason: TrafficStopReason, speed = 0, limit = 14): number {
  if (reason === 'no_lights') return 35;
  if (reason === 'damaged') return 45;
  const tooFast = Math.max(0, speed - limit - SPEEDING_TOLERANCE);
  return Math.min(180, Math.round((40 + tooFast * 6) / 5) * 5);
}

export function trafficStopDialog(reason: TrafficStopReason, fine: number, overKmh = 0): string {
  if (reason === 'speeding') {
    return `Guten Tag, Verkehrskontrolle. Sie waren ${Math.max(1, Math.round(overKmh))} km/h zu schnell. Das kostet $${fine}.`;
  }
  if (reason === 'no_lights') {
    return `Guten Abend, Verkehrskontrolle. Sie fahren ohne Licht. Das kostet $${fine}.`;
  }
  return `Guten Tag, Verkehrskontrolle. Ihr Fahrzeug ist stark beschädigt. Das kostet $${fine}.`;
}

export function startTrafficStop(reason: TrafficStopReason, speed = 0, limit = 14): TrafficStopState {
  const overKmh = reason === 'speeding' ? Math.max(0, (speed - limit) * 3.6) : 0;
  const fine = trafficStopFine(reason, speed, limit);
  return {
    phase: 'pull_over',
    reason,
    fine,
    stoppedSec: 0,
    runSec: 0,
    overKmh,
    dialog: trafficStopDialog(reason, fine, overKmh),
  };
}

export interface TrafficStopStepInput {
  dt: number;
  speed: number;
  /** Ein Streifenwagen ist in Sichtweite (≤ 18 m). */
  patrolNear: boolean;
}

export type TrafficStopStepEvent = 'none' | 'conversation' | 'fled' | 'done';

/** Ein Schritt der Verkehrskontrolle vor dem Gespräch (Anhalten oder Flucht). */
export function stepTrafficStop(
  state: TrafficStopState,
  input: TrafficStopStepInput,
): { state: TrafficStopState; event: TrafficStopStepEvent } {
  const step = Math.max(0, Math.min(Number.isFinite(input.dt) ? input.dt : 0, 0.25));
  if (state.phase !== 'pull_over' || step <= 0) return { state, event: 'none' };
  const speed = Math.max(0, Number.isFinite(input.speed) ? input.speed : 0);
  if (speed > STOP_FLEE_SPEED) {
    const runSec = state.runSec + step;
    if (runSec >= STOP_FLEE_MOVE_SEC) {
      return { state: { ...state, phase: 'done', runSec }, event: 'fled' };
    }
    return { state: { ...state, runSec, stoppedSec: 0 }, event: 'none' };
  }
  if (speed < 0.8) {
    const stoppedSec = state.stoppedSec + step;
    if (stoppedSec >= STOP_STAND_SEC && (input.patrolNear || stoppedSec >= 5)) {
      return { state: { ...state, phase: 'conversation', stoppedSec }, event: 'conversation' };
    }
    return { state: { ...state, stoppedSec, runSec: 0 }, event: 'none' };
  }
  return { state: { ...state, runSec: 0 }, event: 'none' };
}

export function resolveTrafficStop(state: TrafficStopState, choice: TrafficStopChoice): { state: TrafficStopState; fled: boolean; fine: number } {
  if (state.phase !== 'conversation') return { state, fled: false, fine: 0 };
  return {
    state: { ...state, phase: 'done' },
    fled: choice === 'flee',
    fine: choice === 'pay' ? state.fine : 0,
  };
}

// ------------------------------------------------------------ Blitzer

export interface SpeedCamera {
  id: string;
  label: string;
  x: number;
  z: number;
  fixed: boolean;
}

export const FIXED_CAMERAS: readonly SpeedCamera[] = [
  { id: 'blitzer-kronenallee', label: 'Kronenallee (Neon Heights)', x: 160, z: -160, fixed: true },
  { id: 'blitzer-hafenstrasse', label: 'Hafenstraße (Eisenkai)', x: -320, z: 160, fixed: true },
  { id: 'blitzer-palmenallee', label: 'Palmenallee (Palmenhain)', x: 0, z: 320, fixed: true },
];

const MOBILE_CAMERA_SPOTS: ReadonlyArray<{ x: number; z: number; label: string }> = [
  { x: -160, z: 80, label: 'Altstadt' },
  { x: 320, z: -240, label: 'Palmenhain' },
  { x: -480, z: -160, label: 'Neon Heights' },
  { x: 480, z: 160, label: 'Lagune' },
];

/** Der mobile Blitzer wechselt mit dem Spieltag den Standort (deterministisch). */
export function mobileCameraForDay(day: number): SpeedCamera {
  const safeDay = Math.max(1, Math.round(Number.isFinite(day) ? day : 1));
  const index = (safeDay - 1) % MOBILE_CAMERA_SPOTS.length;
  const spot = MOBILE_CAMERA_SPOTS[index]!;
  return { id: 'blitzer-mobil', label: `Mobiler Blitzer (${spot.label})`, x: spot.x, z: spot.z, fixed: false };
}

export function activeCameras(day: number): SpeedCamera[] {
  return [...FIXED_CAMERAS, mobileCameraForDay(day)];
}

/** Auslösungsradius eines Blitzers in Metern. */
export const CAMERA_RADIUS = 11;

/** Blitzt die Kamera? Nur bei klarem Tempoverstoß innerhalb des Radius. */
export function cameraTriggers(camera: SpeedCamera, x: number, z: number, speed: number, limit: number): boolean {
  if (!Number.isFinite(speed) || speed <= Math.max(0, limit) + SPEEDING_TOLERANCE) return false;
  const dx = x - camera.x;
  const dz = z - camera.z;
  return dx * dx + dz * dz <= CAMERA_RADIUS * CAMERA_RADIUS;
}

export function cameraFine(speed: number, limit: number): number {
  const tooFast = Math.max(1, speed - limit - SPEEDING_TOLERANCE);
  return Math.min(220, Math.round((30 + tooFast * 7) / 5) * 5);
}

export interface FineEntry {
  id: string;
  kind: 'camera' | 'stop';
  reason: string;
  amount: number;
  day: number;
  at: number;
  paid: boolean;
}

export const MAX_FINES = 25;

// ------------------------------------------------------------ Haftbefehl

export interface WarrantState {
  issuedDay: number;
  expiresDay: number;
  reason: string;
}

/** So viele Spieltage bleibt ein Haftbefehl aktiv. */
export const WARRANT_DAYS = 3;
export const WARRANT_MIN_LEVEL = 3;
/** Gericht: Geldstrafe, um den Haftbefehl sofort loszuwerden. */
export const COURT_WARRANT_COST = 600;

export function shouldIssueWarrant(previousLevel: number, nextLevel: number): boolean {
  return previousLevel >= WARRANT_MIN_LEVEL && nextLevel === 0;
}

export function issueWarrant(day: number, reason = 'Flucht vor hoher Fahndung'): WarrantState {
  const safeDay = Math.max(1, Math.round(Number.isFinite(day) ? day : 1));
  return { issuedDay: safeDay, expiresDay: safeDay + WARRANT_DAYS, reason };
}

export function warrantActive(warrant: WarrantState | null | undefined, day: number): boolean {
  if (!warrant) return false;
  const safeDay = Math.max(1, Math.round(Number.isFinite(day) ? day : 1));
  return safeDay <= warrant.expiresDay && safeDay >= warrant.issuedDay;
}

export function warrantDaysLeft(warrant: WarrantState | null | undefined, day: number): number {
  if (!warrant) return 0;
  const safeDay = Math.max(1, Math.round(Number.isFinite(day) ? day : 1));
  return Math.max(0, warrant.expiresDay - safeDay + 1);
}

/** Mit aktivem Haftbefehl erkennen Polizisten dich schneller (Sichtweite ×, Tarnung ×). */
export function warrantSightFactors(active: boolean): { rangeMul: number; stealthMul: number } {
  return active ? { rangeMul: 1.3, stealthMul: 0.65 } : { rangeMul: 1, stealthMul: 1 };
}

export function clearWarrantAtCourt(
  warrant: WarrantState | null | undefined,
  day: number,
  cash: number,
): { ok: boolean; cost: number; warrant: WarrantState | null } {
  if (!warrantActive(warrant, day)) return { ok: false, cost: 0, warrant: warrant ?? null };
  const safeCash = Number.isFinite(cash) ? cash : 0;
  if (safeCash < COURT_WARRANT_COST) return { ok: false, cost: COURT_WARRANT_COST, warrant: warrant ?? null };
  return { ok: true, cost: COURT_WARRANT_COST, warrant: null };
}

// ------------------------------------------------------------ Anwalt

export type LawyerTarget = 'warrant' | 'wanted';

export interface LawyerPending {
  startedAt: number;
  readyAt: number;
  cost: number;
  target: LawyerTarget;
}

export const LAWYER_CALL_COST = 150;
/** Wartezeit nach dem Anruf, bis der Anwalt wirkt (Spielsekunden). */
export const LAWYER_WAIT_SEC = 25;
/** So viel Fahndungshitze nimmt der Anwalt weg (0..100). */
export const LAWYER_HEAT_REDUCTION = 45;

export interface LawyerOffer {
  target: LawyerTarget;
  cost: number;
  label: string;
}

/** Was kann der Anwalt gerade tun? Haftbefehl geht vor Fahndung. */
export function lawyerOffer(warrant: WarrantState | null | undefined, day: number, heat: number): LawyerOffer | null {
  if (warrantActive(warrant, day)) {
    return { target: 'warrant', cost: LAWYER_CALL_COST, label: 'Haftbefehl mit Anwalt angreifen' };
  }
  if (Number.isFinite(heat) && heat > 0) {
    return { target: 'wanted', cost: LAWYER_CALL_COST, label: 'Anwalt gegen die Fahndung einschalten' };
  }
  return null;
}

export function startLawyerCall(
  pending: LawyerPending | null,
  offer: LawyerOffer | null,
  clock: number,
  cash: number,
): { ok: boolean; cash: number; pending: LawyerPending | null; reason?: string } {
  if (pending) return { ok: false, cash, pending, reason: 'Anwalt ist schon unterwegs.' };
  if (!offer) return { ok: false, cash, pending: null, reason: 'Kein Haftbefehl und keine Fahndung aktiv.' };
  const safeCash = Number.isFinite(cash) ? cash : 0;
  if (safeCash < offer.cost) return { ok: false, cash, pending: null, reason: `Zu wenig Geld (${offer.cost} $ nötig).` };
  const now = Number.isFinite(clock) ? clock : 0;
  return {
    ok: true,
    cash: safeCash - offer.cost,
    pending: { startedAt: now, readyAt: now + LAWYER_WAIT_SEC, cost: offer.cost, target: offer.target },
  };
}

export interface LawyerTickResult {
  pending: LawyerPending | null;
  event: 'none' | 'warrant_cleared' | 'wanted_reduced';
  heatReduction: number;
}

/** Lässt die Wartezeit des Anwalts laufen; bei Ablauf wirkt er einmal. */
export function tickLawyer(pending: LawyerPending | null, clock: number): LawyerTickResult {
  if (!pending) return { pending: null, event: 'none', heatReduction: 0 };
  const now = Number.isFinite(clock) ? clock : 0;
  if (now < pending.readyAt) return { pending, event: 'none', heatReduction: 0 };
  if (pending.target === 'warrant') return { pending: null, event: 'warrant_cleared', heatReduction: 0 };
  return { pending: null, event: 'wanted_reduced', heatReduction: LAWYER_HEAT_REDUCTION };
}

// ------------------------------------------------------------ Festnahme (0–1 Sterne)

export type CustodyPhase = 'none' | 'talk' | 'cuff' | 'arrest';

export interface CustodyState {
  phase: CustodyPhase;
  timer: number;
}

export const IDLE_CUSTODY: CustodyState = Object.freeze({ phase: 'none', timer: 0 });
/** Dauer der Ansprache („Bleib stehen! Hände hoch!“). */
export const CUSTODY_TALK_SEC = 2.2;
/** Dauer bis zum Klicken der Handschellen. */
export const CUSTODY_CUFF_SEC = 1.4;
/** Ab dieser Fahndungsstufe wird geschossen statt festgenommen. */
export const CUSTODY_MAX_LEVEL = 1;

export type CustodyEvent = 'none' | 'talk' | 'cuff' | 'arrest';

export interface CustodyInput {
  dt: number;
  level: number;
  /** Ein Beamter ist nah genug (≤ 4 m). */
  near: boolean;
  /** Spieler ist langsam (zu Fuß < 2,5 m/s, im Auto < 1,5 m/s). */
  slow: boolean;
}

export function custodyLine(phase: CustodyPhase): string {
  if (phase === 'talk') return 'Beamter: „Bleib stehen! Hände hoch!“';
  if (phase === 'cuff') return 'Handschellen klicken – du wirst festgenommen.';
  return '';
}

/**
 * Schritt der Festnahme bei 0–1 Sternen: Ansprechen → Handschellen → Festnahme.
 * Ab 2 Sternen oder wenn der Spieler entkommt, bricht der Ablauf ab (Polizei schießt dann).
 */
export function stepCustody(state: CustodyState, input: CustodyInput): { state: CustodyState; event: CustodyEvent } {
  const step = Math.max(0, Math.min(Number.isFinite(input.dt) ? input.dt : 0, 0.25));
  if (step <= 0) return { state, event: 'none' };
  const eligible = input.level <= CUSTODY_MAX_LEVEL && input.level >= 1 && input.near && input.slow;
  if (!eligible) {
    if (state.phase === 'none') return { state, event: 'none' };
    // Entkommen: Timer läuft ab (ab 2 Sternen schneller), damit nichts hängen bleibt.
    const decay = input.level > CUSTODY_MAX_LEVEL ? 4 : 1;
    const next = Math.max(0, state.timer - step * decay);
    if (next <= 0) return { state: IDLE_CUSTODY, event: 'none' };
    return { state: { ...state, timer: next }, event: 'none' };
  }
  if (state.phase === 'none') {
    return { state: { phase: 'talk', timer: 0 }, event: 'talk' };
  }
  if (state.phase === 'talk') {
    const timer = state.timer + step;
    if (timer >= CUSTODY_TALK_SEC) return { state: { phase: 'cuff', timer: 0 }, event: 'cuff' };
    return { state: { phase: 'talk', timer }, event: 'none' };
  }
  if (state.phase === 'cuff') {
    const timer = state.timer + step;
    if (timer >= CUSTODY_CUFF_SEC) return { state: { phase: 'arrest', timer }, event: 'arrest' };
    return { state: { phase: 'cuff', timer }, event: 'none' };
  }
  return { state, event: 'none' };
}

// ------------------------------------------------------------ Spielstand (additiv)

export interface DailyPoliceStats {
  trafficStops: number;
  trafficPaid: number;
  trafficFled: number;
  cameraFlashes: number;
  lawyerCalls: number;
  warrants: number;
  warrantsCleared: number;
  arrestsLowStar: number;
}

export interface DailyPoliceSave {
  fines: FineEntry[];
  warrant: WarrantState | null;
  lawyer: LawyerPending | null;
  stats: DailyPoliceStats;
}

export function createDefaultDailyPoliceSave(): DailyPoliceSave {
  return {
    fines: [],
    warrant: null,
    lawyer: null,
    stats: {
      trafficStops: 0,
      trafficPaid: 0,
      trafficFled: 0,
      cameraFlashes: 0,
      lawyerCalls: 0,
      warrants: 0,
      warrantsCleared: 0,
      arrestsLowStar: 0,
    },
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(min, Math.min(max, n));
}

function int(value: unknown, fallback: number, min: number, max: number): number {
  return Math.round(num(value, fallback, min, max));
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

/** Bereinigt den Alltag-Polizei-Teil; alte Spielstände ohne Feld bekommen Standardwerte. */
export function sanitizeDailyPoliceSave(raw: unknown): DailyPoliceSave {
  const out = createDefaultDailyPoliceSave();
  const source = asRecord(raw);

  if (Array.isArray(source.fines)) {
    const seen = new Set<string>();
    for (const item of source.fines) {
      const row = asRecord(item);
      const id = text(row.id, 80);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.fines.push({
        id,
        kind: row.kind === 'stop' ? 'stop' : 'camera',
        reason: text(row.reason, 120) || 'Bußgeld',
        amount: int(row.amount, 0, 0, 5000),
        day: int(row.day, 1, 1, 1e6),
        at: num(row.at, 0, 0, 1e12),
        paid: row.paid === true,
      });
      if (out.fines.length >= MAX_FINES) break;
    }
  }

  const warrantRaw = asRecord(source.warrant);
  if (source.warrant !== null && source.warrant !== undefined && typeof source.warrant === 'object') {
    const issuedDay = int(warrantRaw.issuedDay, 1, 1, 1e6);
    const expiresDay = int(warrantRaw.expiresDay, issuedDay + WARRANT_DAYS, issuedDay, issuedDay + 30);
    out.warrant = { issuedDay, expiresDay, reason: text(warrantRaw.reason, 120) || 'Haftbefehl' };
  }

  const lawyerRaw = asRecord(source.lawyer);
  if (source.lawyer !== null && source.lawyer !== undefined && typeof source.lawyer === 'object') {
    const startedAt = num(lawyerRaw.startedAt, 0, 0, 1e12);
    out.lawyer = {
      startedAt,
      readyAt: num(lawyerRaw.readyAt, startedAt + LAWYER_WAIT_SEC, startedAt, startedAt + 3600),
      cost: int(lawyerRaw.cost, LAWYER_CALL_COST, 0, 100000),
      target: lawyerRaw.target === 'wanted' ? 'wanted' : 'warrant',
    };
  }

  const statsRaw = asRecord(source.stats);
  out.stats = {
    trafficStops: int(statsRaw.trafficStops, 0, 0, 1e6),
    trafficPaid: int(statsRaw.trafficPaid, 0, 0, 1e6),
    trafficFled: int(statsRaw.trafficFled, 0, 0, 1e6),
    cameraFlashes: int(statsRaw.cameraFlashes, 0, 0, 1e6),
    lawyerCalls: int(statsRaw.lawyerCalls, 0, 0, 1e6),
    warrants: int(statsRaw.warrants, 0, 0, 1e6),
    warrantsCleared: int(statsRaw.warrantsCleared, 0, 0, 1e6),
    arrestsLowStar: int(statsRaw.arrestsLowStar, 0, 0, 1e6),
  };
  return out;
}

export function addFine(save: DailyPoliceSave, entry: FineEntry): DailyPoliceSave {
  const fines = [entry, ...save.fines].slice(0, MAX_FINES);
  return { ...save, fines };
}

export function payFine(save: DailyPoliceSave, fineId: string, cash: number): { save: DailyPoliceSave; ok: boolean; cost: number; cash: number } {
  const fine = save.fines.find((entry) => entry.id === fineId);
  if (!fine || fine.paid) return { save, ok: false, cost: 0, cash };
  const safeCash = Number.isFinite(cash) ? cash : 0;
  if (safeCash < fine.amount) return { save, ok: false, cost: fine.amount, cash };
  const fines = save.fines.map((entry) => (entry.id === fineId ? { ...entry, paid: true } : entry));
  return { save: { ...save, fines }, ok: true, cost: fine.amount, cash: safeCash - fine.amount };
}

// ------------------------------------------------------------ Tempolimit

/**
 * Tempolimit (m/s) der nächsten Straße am Punkt. Fällt auf `fallback` zurück,
 * wenn keine Kante in Reichweite ist.
 */
export function speedLimitAt(graph: RoadGraph, x: number, z: number, fallback = 14): number {
  let best = Infinity;
  let limit = fallback;
  for (const edge of graph.edges) {
    const a = graph.nodeById.get(edge.from);
    const b = graph.nodeById.get(edge.to);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    if (lenSq <= 0.0001) continue;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lenSq));
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) {
      best = d;
      limit = edge.speedLimit;
    }
  }
  return best <= 30 ? limit : fallback;
}
