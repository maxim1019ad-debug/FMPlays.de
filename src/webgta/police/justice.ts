/**
 * Justiz-Logik (rein rechnerisch, ohne Three/DOM):
 * - Verhaftung (Busted) hängt von Sternen und Situation ab (bewaffnet, Widerstand, Fahrzeug).
 * - Gefängnis im Polizeipräsidium: kurze Szene (Ausweis abgeben, Ausrüstung konfisziert),
 *   dann Haft-Timer oder Ausbruch (Lüftungsschacht) bzw. Wächter bestechen.
 * - Nach verbüßter Strafe: frei, Geldstrafe wird fällig, Fahndung ist beendet.
 */

export type EscapeMethod = 'vent' | 'bribe';
export type PrisonPhase = 'scene' | 'cell';
export type PrisonEvent =
  | 'sceneDone'
  | 'releasedServed'
  | 'escapedVent'
  | 'releasedBribe'
  | null;

export interface PrisonState {
  active: boolean;
  level: number;
  phase: PrisonPhase;
  /** Dauer der kurzen Verhaftungsszene (Sekunden). */
  sceneSec: number;
  /** Verbleibende Szene in Sekunden. */
  sceneLeft: number;
  sentenceSec: number;
  remainingSec: number;
  fine: number;
  bribeCost: number;
  escape: { method: EscapeMethod; progressSec: number; durationSec: number } | null;
}

export interface BustedContext {
  /** Fahndungsstufe 1..5. */
  level: number;
  /** Spieler hat eine Schusswaffe in der Hand. */
  armed: boolean;
  /** Spieler hat Widerstand geleistet (auf Polizei geschossen/geschlagen, geflohen). */
  resisted: boolean;
  /** Spieler sitzt im Fahrzeug. */
  inVehicle: boolean;
}

/** Haftdauer je Sternstufe in Sekunden (Index 0..5). */
export const PRISON_SENTENCE_SEC: readonly number[] = [0, 20, 28, 36, 44, 52];
/** Geldstrafe je Sternstufe (Index 0..5). */
export const PRISON_FINE: readonly number[] = [0, 150, 300, 500, 750, 1000];
/** Dauer des Ausbruchs durch den Lüftungsschacht in Sekunden. */
export const VENT_ESCAPE_SEC = 4;
/** Dauer der kurzen Szene (Ausweis abgeben, Ausrüstung weg). */
export const PRISON_SCENE_SEC = 2.4;
/** Grunddauer bis zur Verhaftung (Busted-Timer). */
export const BUSTED_BASE_SEC = 2.5;

function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.max(1, Math.min(5, Math.round(level)));
}

/**
 * Wie lange dauert es, bis ein Spieler verhaftet wird?
 * Bewaffnet (Waffe in der Hand) und Widerstand verlängern die Szene (Polizei fordert auf),
 * im Fahrzeug dauert es etwas länger als zu Fuß.
 */
export function bustedDurationSec(ctx: BustedContext): number {
  const level = clampLevel(ctx.level);
  let duration = BUSTED_BASE_SEC + (level >= 3 ? 0.4 : 0);
  if (ctx.armed) duration += 1.2;
  if (ctx.resisted) duration += 1.4;
  if (ctx.inVehicle) duration += 0.4;
  return Math.round(duration * 100) / 100;
}

export function prisonSentenceSec(level: number): number {
  return PRISON_SENTENCE_SEC[clampLevel(level)] ?? 20;
}

export function prisonFine(level: number): number {
  return PRISON_FINE[clampLevel(level)] ?? 150;
}

export function prisonBribeCost(level: number): number {
  const fine = prisonFine(level);
  return Math.max(100, Math.round((fine * 0.6) / 50) * 50);
}

/** Legt einen neuen Gefängnis-Zustand an (startet mit der kurzen Szene). */
export function startPrison(level: number): PrisonState {
  const lvl = clampLevel(level);
  return {
    active: true,
    level: lvl,
    phase: 'scene',
    sceneSec: PRISON_SCENE_SEC,
    sceneLeft: PRISON_SCENE_SEC,
    sentenceSec: prisonSentenceSec(lvl),
    remainingSec: prisonSentenceSec(lvl),
    fine: prisonFine(lvl),
    bribeCost: prisonBribeCost(lvl),
    escape: null,
  };
}

/** Ein Tick im Gefängnis: Szene → Zelle → Timer/Ausbruch. */
export function tickPrison(state: PrisonState, dt: number): { state: PrisonState; event: PrisonEvent } {
  if (!state.active) return { state, event: null };
  const step = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.25));
  if (step <= 0) return { state, event: null };
  const next: PrisonState = { ...state, escape: state.escape ? { ...state.escape } : null };
  if (next.phase === 'scene') {
    next.sceneLeft = Math.max(0, next.sceneLeft - step);
    if (next.sceneLeft <= 0) {
      next.phase = 'cell';
      return { state: next, event: 'sceneDone' };
    }
    return { state: next, event: null };
  }
  if (next.escape) {
    next.escape.progressSec += step;
    if (next.escape.progressSec >= next.escape.durationSec) {
      next.active = false;
      next.escape = null;
      return { state: next, event: 'escapedVent' };
    }
    return { state: next, event: null };
  }
  next.remainingSec = Math.max(0, next.remainingSec - step);
  if (next.remainingSec <= 0) {
    next.active = false;
    return { state: next, event: 'releasedServed' };
  }
  return { state: next, event: null };
}

/**
 * Ausbruch starten: Lüftungsschacht (dauert VENT_ESCAPE_SEC) oder Wächter bestechen
 * (sofort frei, kostet bribeCost). Nur in der Zelle möglich.
 */
export function beginEscape(
  state: PrisonState,
  method: EscapeMethod,
  cash: number,
): { state: PrisonState; ok: boolean; event: PrisonEvent; cost: number } {
  if (!state.active || state.phase !== 'cell' || state.escape) {
    return { state, ok: false, event: null, cost: 0 };
  }
  if (method === 'vent') {
    const next: PrisonState = {
      ...state,
      escape: { method: 'vent', progressSec: 0, durationSec: VENT_ESCAPE_SEC },
    };
    return { state: next, ok: true, event: null, cost: 0 };
  }
  const safeCash = Number.isFinite(cash) ? cash : 0;
  if (safeCash < state.bribeCost) return { state, ok: false, event: null, cost: 0 };
  const next: PrisonState = { ...state, active: false, escape: null };
  return { state: next, ok: true, event: 'releasedBribe', cost: state.bribeCost };
}

/** Formatiert den Haft-Timer als MM:SS. */
export function formatPrisonTimer(seconds: number): string {
  const total = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
