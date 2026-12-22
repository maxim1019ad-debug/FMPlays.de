// Europa-Krone – Wirkung laufender Ereignisse auf Einkommen, Truppen, Macht, Bewegung und Forschung.
// Reine Lesefunktionen auf dem Spielstand; die Ereignisse selbst verwaltet ereignisse.ts.
import type {GameState} from '../core/types';
import type {AktivesEreignis, EreignisArt} from './typen';
import {
  DUERRE_EINKOMMEN_PCT,
  FLUCHT_FAKTOR_PCT,
  GRIFFWELLE_FAKTOR_PCT,
  HUNGERSNOT_EINKOMMEN_PCT,
  PARADE_MACHT_PRO_TAG,
  TECHNIK_RABATT_PCT,
  UNWETTER_HAFEN_PCT,
  WINTERSTURM_ZUSATZ_TAGE,
} from './definitionen';

/** Laufende Folge einer Nation zu einer Art (nur solange sie heute noch wirkt). */
export function aktiveFolge(state: GameState, nationId: string, art: EreignisArt): AktivesEreignis | undefined {
  const aktiv = state.ereignisse?.aktiv;
  if (!aktiv) return undefined;
  return aktiv.find((eintrag) => eintrag.nationId === nationId && eintrag.art === art && eintrag.endTick >= state.tick);
}

export function hatFolge(state: GameState, nationId: string, art: EreignisArt): boolean {
  return aktiveFolge(state, nationId, art) !== undefined;
}

/**
 * Passt das Staedte-Einkommen (inkl. Hafen) an die laufenden Ereignisse an.
 * Duerre trifft die Betriebe (Staedte ohne Hafen), Unwetter die Hafen, Hungersnot den ganzen Ertrag.
 */
export function einkommensAnpassung(state: GameState, nationId: string, staedteSumme: number, hafenAnteil: number): number {
  let summe = staedteSumme;
  if (hatFolge(state, nationId, 'duerre')) {
    summe -= Math.floor((Math.max(0, staedteSumme - hafenAnteil) * DUERRE_EINKOMMEN_PCT) / 100);
  }
  if (hatFolge(state, nationId, 'unwetter')) {
    summe -= Math.floor((hafenAnteil * UNWETTER_HAFEN_PCT) / 100);
  }
  if (hatFolge(state, nationId, 'hungersnot')) {
    summe -= Math.floor((staedteSumme * HUNGERSNOT_EINKOMMEN_PCT) / 100);
  }
  return Math.max(0, summe);
}

/** Faktor in Prozent fuer den Mannstaerke-Zuwachs (100 = normal). */
export function manpowerFaktor(state: GameState, nationId: string): number {
  let pct = 100;
  if (hatFolge(state, nationId, 'grippewelle')) pct = Math.floor((pct * GRIFFWELLE_FAKTOR_PCT) / 100);
  if (hatFolge(state, nationId, 'fluechtlingsstrom')) pct = Math.floor((pct * FLUCHT_FAKTOR_PCT) / 100);
  return pct;
}

/** Zusaetzliche politische Macht pro Tag (Militaerparade). */
export function ereignisMachtBonus(state: GameState, nationId: string): number {
  return hatFolge(state, nationId, 'militaerparade') ? PARADE_MACHT_PRO_TAG : 0;
}

/** Zusaetzliche Tage fuer Truppenzuege und Angriffe (Wintersturm). */
export function bewegungsZusatz(state: GameState, nationId: string): number {
  return hatFolge(state, nationId, 'wintersturm') ? WINTERSTURM_ZUSATZ_TAGE : 0;
}

/** Rabatt in Prozent auf eine Technik (Technikdurchbruch), 0 = kein Rabatt. */
export function forschungsRabatt(state: GameState, nationId: string, techId: string): number {
  const folge = aktiveFolge(state, nationId, 'technikdurchbruch');
  return folge && folge.techId === techId ? TECHNIK_RABATT_PCT : 0;
}

/** Tatsaechliche Kosten einer Technik inkl. Ereignis-Rabatt. */
export function technikKosten(state: GameState, nationId: string, techId: string, basisKosten: number): number {
  const rabatt = forschungsRabatt(state, nationId, techId);
  if (rabatt <= 0) return basisKosten;
  return Math.max(1, Math.ceil((basisKosten * (100 - rabatt)) / 100));
}
