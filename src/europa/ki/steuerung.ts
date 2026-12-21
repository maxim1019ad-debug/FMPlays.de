// Europa-Krone – Steuerung der echten KI: Schalter, Bremse, Fallback auf den Regel-Bot.
// Anfragen laufen nebenher und blockieren den Tick nie. Ergebnisse gelten fuer den naechsten Tick.
import type {Command, GameState} from '../core/types';
import {pushEvent} from '../core/types';
import {applyCommand} from '../core/state';
import {kiZug} from '../ai';
import {aktionZuBefehlen, beschreibeAktion, parseAktion} from './aktion';
import {brichAlleKiAnfragenAb, echteKiAnbieterZuruecksetzen, frageEchteKi} from './anfrage';
import {ECHTE_KI_MAX_HEISSE, erstelleLagebericht, heisseLaender, lageZuPrompt} from './lage';
import type {Aktion} from './typen';

/** Hoechstens alle 10 Sekunden eine Anfrage je heissem Land. */
export const ECHTE_KI_TAKT_MS = 10_000;
/** Hoechstens 3 Anfragen gleichzeitig. */
export const ECHTE_KI_MAX_GLEICHZEITIG = 3;
/** Kleiner Zufall (0..1000 ms), damit nicht alle Laender im selben Moment fragen. */
export const ECHTE_KI_JITTER_MS = 1_000;
/** So viele Ticks bleibt das Zeichen "Echte KI aktiv" an einem Land stehen. */
export const ECHTE_KI_ZEICHEN_TICKS = 60;
export {ECHTE_KI_MAX_HEISSE};

export interface EchteKiOptionen {
  seed?: number | string;
  /** Fuer Tests: eigene fetch-Funktion statt window.fetch. */
  fetch?: typeof fetch;
  /** Fuer Tests: eigene Uhr in Millisekunden. */
  jetzt?: () => number;
  /** Fuer Tests: eigener Zufallsgenerator (0..1). */
  zufall?: () => number;
  /** Zeitlimit je Anbieter in Millisekunden. */
  timeoutMs?: number;
  /** Hoechstzahl heisser Laender je Tick (3 bis 4). */
  maximumHeisse?: number;
}

export interface EchteKiTickErgebnis {
  /** Ausgefuehrte Befehle je Land. */
  befehle: Record<string, Command[]>;
  /** Wer den Zug gemacht hat: 'echt' = echte KI, 'regel' = Regel-Bot (auch Fallback). */
  quelle: Record<string, 'echt' | 'regel'>;
}

interface LetzteAktion {
  aktion: Aktion;
  tick: number;
}

interface SteuerungsZustand {
  an: boolean;
  generation: number;
  ergebnisse: Map<string, Aktion>;
  letzteAktion: Map<string, LetzteAktion>;
  laufendJeLand: Map<string, Promise<void>>;
  alleLaufend: Set<Promise<void>>;
  naechsteErlaubt: Map<string, number>;
  fetchImpl: typeof fetch | null;
  jetzt: () => number;
  zufall: () => number;
  timeoutMs: number | undefined;
  listener: Set<() => void>;
}

function standardFetch(): typeof fetch | null {
  return typeof fetch === 'function' ? fetch.bind(globalThis) : null;
}

const zustand: SteuerungsZustand = {
  an: true,
  generation: 0,
  ergebnisse: new Map(),
  letzteAktion: new Map(),
  laufendJeLand: new Map(),
  alleLaufend: new Set(),
  naechsteErlaubt: new Map(),
  fetchImpl: standardFetch(),
  jetzt: () => Date.now(),
  zufall: () => Math.random(),
  timeoutMs: undefined,
  listener: new Set(),
};

function melde(): void {
  for (const listener of zustand.listener) {
    try {
      listener();
    } catch {
      // Ein kaputter Listener darf die Steuerung nicht stoeren.
    }
  }
}

/** Schaltet die echte KI an oder aus. Standard: an. Bei "aus" werden laufende Anfragen abgebrochen. */
export function echteKiAn(an: boolean): void {
  const neu = an === true;
  if (zustand.an === neu) return;
  zustand.an = neu;
  zustand.generation += 1;
  if (!neu) {
    brichAlleKiAnfragenAb();
    zustand.ergebnisse.clear();
    zustand.letzteAktion.clear();
    zustand.laufendJeLand.clear();
    zustand.alleLaufend.clear();
  }
  melde();
}

/** Ist die echte KI gerade aktiv? */
export function echteKiAktiv(): boolean {
  return zustand.an;
}

/** Abonniert Aenderungen am Schalter (fuer die Anzeige). Liefert eine Abmelde-Funktion. */
export function echteKiAbonnieren(listener: () => void): () => void {
  zustand.listener.add(listener);
  return () => {
    zustand.listener.delete(listener);
  };
}

/** Setzt den ganzen Zustand zurueck (nur fuer Tests). */
export function echteKiZuruecksetzen(): void {
  zustand.an = true;
  zustand.generation += 1;
  echteKiAnbieterZuruecksetzen();
  zustand.ergebnisse.clear();
  zustand.letzteAktion.clear();
  zustand.laufendJeLand.clear();
  zustand.alleLaufend.clear();
  zustand.naechsteErlaubt.clear();
  zustand.fetchImpl = standardFetch();
  zustand.jetzt = () => Date.now();
  zustand.zufall = () => Math.random();
  zustand.timeoutMs = undefined;
  melde();
}

/** Wartet, bis alle nebenher laufenden Anfragen fertig sind (fuer Tests). */
export async function warteAufEchteKiAnfragen(): Promise<void> {
  while (zustand.alleLaufend.size > 0) {
    await Promise.all([...zustand.alleLaufend]);
  }
}

/**
 * Letzte echte KI-Entscheidung eines Landes, wenn sie hoechstens `maxAlterTicks` her ist
 * und der Schalter an ist. Sonst null. Fuer das kleine Zeichen in Stadt- und Diplomatie-Panel.
 */
export function echteKiZuletzt(
  landId: string,
  tick: number,
  maxAlterTicks: number = ECHTE_KI_ZEICHEN_TICKS,
): Aktion | null {
  if (!zustand.an) return null;
  const eintrag = zustand.letzteAktion.get(landId);
  if (!eintrag) return null;
  if (tick < eintrag.tick || tick - eintrag.tick > maxAlterTicks) return null;
  return eintrag.aktion;
}

function istKiNation(state: GameState, landId: string, menschlicheNationId?: string): boolean {
  if (landId === menschlicheNationId) return false;
  const nation = state.nations[landId];
  if (!nation || !nation.active) return false;
  return state.players[nation.playerId]?.kind !== 'human';
}

/** Prueft auf einer Kopie, ob alle Befehle nacheinander gueltig waeren. */
function befehleGueltig(state: GameState, landId: string, befehle: readonly Command[]): boolean {
  if (befehle.length === 0) return true;
  const nation = state.nations[landId];
  if (!nation || !nation.active) return false;
  let probe: GameState;
  try {
    probe = JSON.parse(JSON.stringify(state)) as GameState;
  } catch {
    return false;
  }
  for (const befehl of befehle) {
    if (!applyCommand(probe, nation.playerId, befehl).ok) return false;
  }
  return true;
}

function befehleAnwenden(state: GameState, landId: string, befehle: readonly Command[]): void {
  const nation = state.nations[landId];
  if (!nation) return;
  for (const befehl of befehle) {
    applyCommand(state, nation.playerId, befehl);
  }
}

function starteAnfrage(state: GameState, landId: string, optionen: EchteKiOptionen): void {
  const nation = state.nations[landId];
  if (!nation) return;
  const generation = zustand.generation;
  const lage = erstelleLagebericht(state, landId);
  const prompt = lageZuPrompt(lage);
  const jetzt = zustand.jetzt();
  const fetchImpl = zustand.fetchImpl;
  zustand.naechsteErlaubt.set(landId, jetzt + ECHTE_KI_TAKT_MS + zustand.zufall() * ECHTE_KI_JITTER_MS);

  if (!fetchImpl) return;
  const lauf = (async () => {
    let aktion: Aktion | null = null;
    try {
      aktion = await frageEchteKi(prompt, {
        fetch: (fetchImpl as typeof fetch),
        timeoutMs: optionen.timeoutMs ?? zustand.timeoutMs,
        jetzt: zustand.jetzt,
      });
    } catch {
      aktion = null;
    }
    if (generation !== zustand.generation || !zustand.an) return;
    if (aktion) zustand.ergebnisse.set(landId, aktion);
    // Bei Ausfall bleibt der Speicher leer; der Regel-Bot macht den naechsten Zug.
  })();

  zustand.laufendJeLand.set(landId, lauf);
  zustand.alleLaufend.add(lauf);
  void lauf.finally(() => {
    zustand.alleLaufend.delete(lauf);
    if (zustand.laufendJeLand.get(landId) === lauf) zustand.laufendJeLand.delete(landId);
  });
}

/**
 * Ein Tick der KI-Auswahl: alle KI-Nationen ohne den Menschen machen je einen Zug.
 * - Regel-Bot aus src/europa/ai ist der Standard fuer alle Laender.
 * - Fuer heisse Laender wird das Ergebnis der echten KI aus dem vorherigen Tick benutzt,
 *   wenn es gueltig ist. Sonst (und bei Ausfall) uebernimmt sofort der Regel-Bot.
 * - Fuer heisse Laender werden nebenher neue Anfragen gestartet (Bremse: 10 s je Land,
 *   hoechstens 3 gleichzeitig, kleiner Zufall). Der Tick wartet nie auf das Netz.
 * Liefert die ausgefuehrten Befehle und die Quelle je Land.
 */
export function echteKiTickInfo(
  state: GameState,
  menschlicheNationId?: string,
  optionen: EchteKiOptionen = {},
): EchteKiTickErgebnis {
  const ergebnis: EchteKiTickErgebnis = {befehle: {}, quelle: {}};
  if (state.winnerId) return ergebnis;

  zustand.fetchImpl = optionen.fetch ?? zustand.fetchImpl ?? standardFetch();
  zustand.jetzt = optionen.jetzt ?? (() => Date.now());
  zustand.zufall = optionen.zufall ?? (() => Math.random());
  zustand.timeoutMs = optionen.timeoutMs ?? zustand.timeoutMs;

  const seed = optionen.seed ?? 1;

  for (const landId of Object.keys(state.nations).sort()) {
    if (!istKiNation(state, landId, menschlicheNationId)) continue;

    // 1. Ergebnis der echten KI aus dem vorherigen Tick versuchen.
    const aktion = zustand.ergebnisse.get(landId);
    if (aktion) {
      zustand.ergebnisse.delete(landId);
      let echtFertig = false;
      try {
        const befehle = aktionZuBefehlen(state, landId, aktion);
        if (befehle !== null && befehleGueltig(state, landId, befehle)) {
          befehleAnwenden(state, landId, befehle);
          ergebnis.befehle[landId] = befehle;
          ergebnis.quelle[landId] = 'echt';
          zustand.letzteAktion.set(landId, {aktion, tick: state.tick});
          const text = beschreibeAktion(state, landId, aktion);
          if (text) {
            const extra: {actorId: string; cityId?: string} = {actorId: landId};
            if (aktion.aktion === 'rekrutieren' || aktion.aktion === 'verteidigen') extra.cityId = aktion.stadt;
            if (aktion.aktion === 'angreifen') extra.cityId = aktion.ziel;
            pushEvent(state, 'info', text, extra);
          }
          echtFertig = true;
        }
      } catch {
        echtFertig = false;
      }
      if (echtFertig) continue;
      // Ungueltige Antwort = Ausfall: unten uebernimmt der Regel-Bot fuer denselben Zug.
    }

    // 2. Regel-Bot aus src/europa/ai (Standard und Fallback).
    let befehle: Command[] = [];
    try {
      befehle = kiZug(state, landId, {seed}) as Command[];
    } catch {
      befehle = [];
    }
    befehleAnwenden(state, landId, befehle);
    ergebnis.befehle[landId] = befehle;
    ergebnis.quelle[landId] = 'regel';
  }

  // 3. Nebenher Anfragen fuer heisse KI-Laender starten.
  if (zustand.an) {
    const maximum = optionen.maximumHeisse ?? ECHTE_KI_MAX_HEISSE;
    const heisse = heisseLaender(state, maximum).filter((landId) => istKiNation(state, landId, menschlicheNationId));
    for (const landId of heisse) {
      if (zustand.laufendJeLand.has(landId)) continue;
      if (zustand.ergebnisse.has(landId)) continue;
      if (zustand.alleLaufend.size >= ECHTE_KI_MAX_GLEICHZEITIG) break;

      const jetzt = zustand.jetzt();
      let erlaubtAb = zustand.naechsteErlaubt.get(landId);
      if (erlaubtAb === undefined) {
        // Erster Start: kleiner Zufall, damit nicht alle Laender gleichzeitig fragen.
        erlaubtAb = jetzt + zustand.zufall() * ECHTE_KI_JITTER_MS;
        zustand.naechsteErlaubt.set(landId, erlaubtAb);
      }
      if (jetzt < erlaubtAb) continue;
      starteAnfrage(state, landId, optionen);
    }
  }

  return ergebnis;
}

/** Wie echteKiTickInfo, liefert aber nur die ausgefuehrten Befehle je Land. */
export function echteKiTick(
  state: GameState,
  menschlicheNationId?: string,
  optionen: EchteKiOptionen = {},
): Record<string, Command[]> {
  return echteKiTickInfo(state, menschlicheNationId, optionen).befehle;
}

export {parseAktion};
export type {Aktion};
