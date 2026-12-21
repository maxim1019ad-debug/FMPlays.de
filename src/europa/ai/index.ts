// Europa-Krone – oeffentliche Schnittstelle der KI-Laender.
// Reine Logik im Browser: kein DOM, kein Netzwerk, keine externen Dienste.
import type {CommandResult, GameState} from '../core/types';
import {applyCommand} from '../core/state';
import type {
  Befehl,
  KIOptionen,
  KIPersoenlichkeit,
  KIProfil,
  KIStaerke,
  KIZeitErgebnis,
  KIZeitPruefung,
  KIZeitUebersicht,
} from './typen';
import {
  istKiStaerke,
  istKIPersoenlichkeit,
  regelnFuer,
  standardPersoenlichkeit,
} from './staerken';
import {zufallsgenerator} from './zufall';
import {erzeugeKontext} from './bot';
import {planeZug} from './zuege';

export * from './typen';
export * from './staerken';
export * from './zufall';
export {
  eigeneStaedte,
  relationZwischen,
  istGrenzstadt,
  angriffskraft,
  stadtVerteidigungskraft,
  nationGesamtkraft,
  waehleTruppen,
  truppenGesamt,
  erzeugeKontext,
} from './bot';

/** Zeitbudget je Land und Tick in Millisekunden. */
export const KI_ZEITBUDGET_MS = 3;

function jetztMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

/** Profil eines Landes: Optionen schlagen das gespeicherte Profil, sonst mittel + Standard-Persoenlichkeit. */
export function kiProfilFuerLand(spielstand: GameState, landId: string, optionen: KIOptionen = {}): KIProfil {
  const gespeichert = spielstand.ki?.profile?.[landId];
  const basis = optionen.profil ?? gespeichert;
  const staerke: KIStaerke =
    optionen.staerke && istKiStaerke(optionen.staerke)
      ? optionen.staerke
      : basis && istKiStaerke(basis.staerke)
        ? basis.staerke
        : 'mittel';
  const persoenlichkeit: KIPersoenlichkeit =
    basis && istKIPersoenlichkeit(basis.persoenlichkeit)
      ? basis.persoenlichkeit
      : standardPersoenlichkeit(landId, optionen.seed ?? 1);
  return {staerke, persoenlichkeit};
}

/**
 * Ein KI-Zug fuer ein Land und einen Tick: reine Funktion, deterministisch ueber Seed,
 * veraendert den Spielstand nicht. Die Befehle fuehrt der Aufrufer mit applyCommand aus.
 */
export function kiZug(spielstand: GameState, landId: string, optionen: KIOptionen = {}): Befehl[] {
  return kiZugMitZeit(spielstand, landId, optionen).befehle;
}

/** Wie kiZug, misst zusaetzlich die Dauer und meldet eine Ueberschreitung des Zeitbudgets. */
export function kiZugMitZeit(spielstand: GameState, landId: string, optionen: KIOptionen = {}): KIZeitErgebnis {
  const budgetMs = optionen.zeitbudgetMs ?? KI_ZEITBUDGET_MS;
  const uhr = optionen.uhr ?? jetztMs;
  const start = uhr();
  let befehle: Befehl[] = [];
  const nation = spielstand.nations[landId];
  if (nation && nation.active && !spielstand.winnerId) {
    const profil = kiProfilFuerLand(spielstand, landId, optionen);
    const basisRegeln = regelnFuer(profil);
    const regeln =
      optionen.ersteKriegTick !== undefined
        ? {...basisRegeln, ersteKriegTick: optionen.ersteKriegTick}
        : basisRegeln;
    const rng = optionen.zufall ?? zufallsgenerator(optionen.seed ?? 1, spielstand.tick, landId);
    const kontext = erzeugeKontext(spielstand, landId, profil, regeln, rng);
    befehle = planeZug(kontext);
  }
  const dauerMs = Math.max(0, uhr() - start);
  const ueberBudget = dauerMs > budgetMs;
  const meldung = ueberBudget
    ? `KI-Zug fuer ${landId} brauchte ${dauerMs.toFixed(2)} ms (Budget ${budgetMs} ms).`
    : null;
  return {befehle, dauerMs, budgetMs, ueberBudget, meldung};
}

/** Prueft das Zeitbudget eines Landes und meldet, wenn der Zug zu lange dauert. */
export function pruefeZeitbudget(spielstand: GameState, landId: string, optionen: KIOptionen = {}): KIZeitPruefung {
  const ergebnis = kiZugMitZeit(spielstand, landId, optionen);
  return {ok: !ergebnis.ueberBudget, dauerMs: ergebnis.dauerMs, budgetMs: ergebnis.budgetMs, meldung: ergebnis.meldung};
}

/** Prueft das Zeitbudget fuer alle aktiven KI-Laender eines Spielstands. */
export function alleZeitenPruefen(spielstand: GameState, optionen: KIOptionen = {}): KIZeitUebersicht {
  const budgetMs = optionen.zeitbudgetMs ?? KI_ZEITBUDGET_MS;
  const ueberBudget: {landId: string; dauerMs: number; meldung: string}[] = [];
  let maxDauerMs = 0;
  for (const landId of Object.keys(spielstand.nations).sort()) {
    const nation = spielstand.nations[landId];
    if (!nation || !nation.active) continue;
    if (spielstand.players[nation.playerId]?.kind === 'human') continue;
    const ergebnis = kiZugMitZeit(spielstand, landId, optionen);
    if (ergebnis.dauerMs > maxDauerMs) maxDauerMs = ergebnis.dauerMs;
    if (ergebnis.ueberBudget) {
      ueberBudget.push({landId, dauerMs: ergebnis.dauerMs, meldung: ergebnis.meldung ?? ''});
    }
  }
  return {ok: ueberBudget.length === 0, budgetMs, maxDauerMs, ueberBudget};
}

/** Fuehrt geplante Befehle ueber dieselben Regeln wie beim Menschen aus (applyCommand). */
export function befehleAusfuehren(spielstand: GameState, landId: string, befehle: readonly Befehl[]): CommandResult[] {
  const nation = spielstand.nations[landId];
  if (!nation) {
    return befehle.map(() => ({ok: false, reason: 'Unbekannte Nation.'}));
  }
  return befehle.map((befehl) => applyCommand(spielstand, nation.playerId, befehl));
}

/** Plant und fuehrt einen KI-Zug fuer ein Land aus; liefert die geplanten Befehle. */
export function kiZugAusfuehren(spielstand: GameState, landId: string, optionen: KIOptionen = {}): Befehl[] {
  const befehle = kiZug(spielstand, landId, optionen);
  befehleAusfuehren(spielstand, landId, befehle);
  return befehle;
}

/** Laesst alle KI-Laender (ohne die menschliche Nation) je einen Zug machen. */
export function alleKiZuege(
  spielstand: GameState,
  menschlicheNationId?: string,
  optionen: KIOptionen = {},
): Record<string, Befehl[]> {
  const ergebnis: Record<string, Befehl[]> = {};
  if (spielstand.winnerId) return ergebnis;
  for (const landId of Object.keys(spielstand.nations).sort()) {
    if (landId === menschlicheNationId) continue;
    const nation = spielstand.nations[landId];
    if (!nation || !nation.active) continue;
    if (spielstand.players[nation.playerId]?.kind === 'human') continue;
    ergebnis[landId] = kiZugAusfuehren(spielstand, landId, optionen);
  }
  return ergebnis;
}

