/**
 * Fahndungsradius und Such-Eskalation (reine Regeln, ohne Three/DOM, testbar):
 * - Suchradius je Sternstufe (Meter) – auf Minimap, großer Karte und Handy sichtbar.
 * - Bleibt die Polizei länger an der Suche oder kommen mehr Einheiten dazu, steigen die
 *   Sterne bis zur Such-Obergrenze (3 Sterne) weiter – außer der Spieler ist gerade
 *   schnell außerhalb des Radius und ungesehen auf der Flucht.
 * - Hat die Polizei den Spieler dabei in Sicht (suchen UND finden), steigt die Fahndung
 *   weiter bis 5 Sterne (v10.4).
 */

/** Suchradius in Metern je Sternstufe (Index 0..5). */
export const SEARCH_RADIUS_BY_LEVEL: readonly number[] = [0, 55, 80, 105, 130, 160];

/** Obergrenze für reine Suche/Einheiten (ohne Sichtkontakt). */
export const SEARCH_ESCALATION_CAP = 3;
/** Obergrenze, solange die Polizei den Spieler bei der Suche in Sicht hat (findet). */
export const SEARCH_ESCALATION_MAX_CAP = 5;
/** So viele Sekunden Suche ohne schnelle Flucht heben die Fahndung um eine Stufe. */
export const SEARCH_ESCALATE_SECONDS = 18;
/** Anhaltender Einheiten-Überhang hebt die Fahndung schneller. */
export const UNIT_ESCALATE_SECONDS = 4.5;
/** Ab dieser aktiven Einheitenzahl gilt ein Stern als „zu viele Einheiten“ (Index = aktueller Stern). */
export const UNIT_ESCALATION_UNITS: readonly number[] = [0, 3, 5, 99, 99, 99];

export function searchRadiusForLevel(level: number): number {
  const safe = Math.max(0, Math.min(5, Math.round(Number.isFinite(level) ? level : 0)));
  return SEARCH_RADIUS_BY_LEVEL[safe] ?? 0;
}

export interface SearchEscalationState {
  /** Sekunden anhaltender Suche seit der letzten Eskalation. */
  searchTimer: number;
  /** Sekunden mit zu vielen Einheiten. */
  unitTimer: number;
}

export function createSearchEscalationState(): SearchEscalationState {
  return { searchTimer: 0, unitTimer: 0 };
}

export interface SearchEscalationInput {
  level: number;
  /** Aktive Bodeneinheiten (verfolgende Autos, Beamte, Motorräder, SWAT). */
  units: number;
  inSight: boolean;
  heliHolds: boolean;
  /** Schnelle Flucht ohne Heli (aus Sicht und Radius). */
  fastEscape: boolean;
  /** Spieler ist außerhalb des Suchradius und ungesehen (kühlt ab). */
  outOfSearchRadius: boolean;
  dt: number;
}

export interface SearchEscalationStep {
  state: SearchEscalationState;
  escalate: boolean;
  reason: 'search' | 'units' | null;
}

export function stepSearchEscalation(
  state: SearchEscalationState,
  input: SearchEscalationInput,
): SearchEscalationStep {
  const dt = Math.max(0, Math.min(Number.isFinite(input.dt) ? input.dt : 0, 0.25));
  const level = Math.round(Number.isFinite(input.level) ? input.level : 0);
  const cap = input.inSight ? SEARCH_ESCALATION_MAX_CAP : SEARCH_ESCALATION_CAP;
  if (level <= 0 || level >= cap) {
    return { state: { searchTimer: 0, unitTimer: 0 }, escalate: false, reason: null };
  }
  // Auf der Flucht nicht hochstufen – sonst könnte man nie entkommen.
  const escaping = input.fastEscape || (input.outOfSearchRadius && !input.inSight && !input.heliHolds);
  if (escaping) {
    return { state: { searchTimer: 0, unitTimer: 0 }, escalate: false, reason: null };
  }

  let searchTimer = state.searchTimer + dt;
  let unitTimer = state.unitTimer;
  const needUnits = UNIT_ESCALATION_UNITS[level] ?? 99;
  if (input.units >= needUnits) unitTimer += dt;
  else unitTimer = 0;

  if (unitTimer >= UNIT_ESCALATE_SECONDS) {
    return { state: { searchTimer: 0, unitTimer: 0 }, escalate: true, reason: 'units' };
  }
  if (searchTimer >= SEARCH_ESCALATE_SECONDS) {
    return { state: { searchTimer: 0, unitTimer: 0 }, escalate: true, reason: 'search' };
  }
  return { state: { searchTimer, unitTimer }, escalate: false, reason: null };
}
