// Europa-Krone – kurze Tipps nach dem Einstieg.
// Hoechstens 12 Tipps pro Partie, keiner doppelt, alle 3 bis 5 Spieltage einer.
// Reine Logik ohne DOM.
import type {TutorialStand} from './stand';

export interface Tipp {
  id: string;
  text: string;
}

export const MAX_TIPPS = 12;

export const TIPPS: readonly Tipp[] = [
  {id: 'ausbau', text: 'Mehr Ausbaustufen bringen mehr Geld pro Tag.'},
  {id: 'gemischt', text: 'Ein gemischter Verband gewinnt im Feld.'},
  {id: 'frieden', text: 'Frieden spart Geld und Truppen.'},
  {id: 'verteidigung', text: 'Verteidigung kostet wenig und schützt deine Stadt.'},
  {id: 'forschung', text: 'Forschung bringt dauerhaft Vorteile.'},
  {id: 'hauptstadt', text: 'Halt deine Hauptstadt im Blick: Sie bringt am meisten.'},
  {id: 'schutz', text: 'Eroberte Städte brauchen Truppen als Schutz.'},
  {id: 'krieg', text: 'Krieg kostet Politik-Macht. Überlege ihn dir gut.'},
  {id: 'buendnis', text: 'Ein Bündnis hält dir den Rücken frei.'},
  {id: 'auftraege', text: 'Bauaufträge laufen weiter, auch wenn du woanders bist.'},
  {id: 'ziele', text: 'Im Aufgaben-Panel siehst du deine nächsten Ziele.'},
  {id: 'karte', text: 'Mit zwei Fingern oder dem Mausrad zoomst du die Karte.'},
];

/** Abstand in Spieltagen bis zum naechsten Tipp: 3, 4, 5, 3, 4, 5 ... */
export function tippAbstand(anzahlGezeigt: number): number {
  return 3 + (anzahlGezeigt % 3);
}

function tippText(id: string): string | null {
  return TIPPS.find((tipp) => tipp.id === id)?.text ?? null;
}

/**
 * Prueft fuer diesen Spieltag (tick + 1), ob ein neuer Tipp faellig ist.
 * Gibt einen neuen Stand zurueck; der alte bleibt unveraendert.
 */
export function tippsAktualisieren(stand: TutorialStand, tag: number): TutorialStand {
  if (!stand.fertig) return stand;
  if (stand.tippIds.length >= MAX_TIPPS) return stand;
  if (tag < stand.naechsterTippTag) return stand;
  const naechster = TIPPS.find((tipp) => !stand.tippIds.includes(tipp.id));
  if (!naechster) return stand;
  const tippIds = [...stand.tippIds, naechster.id];
  return {
    ...stand,
    tippIds,
    aktuellerTippId: naechster.id,
    tippBisTag: tag + 1,
    naechsterTippTag: tag + tippAbstand(tippIds.length),
  };
}

/** Text des Tipps, der an diesem Spieltag sichtbar ist, sonst null. */
export function tippFuerTag(stand: TutorialStand, tag: number): string | null {
  if (!stand.fertig || !stand.aktuellerTippId) return null;
  if (tag > stand.tippBisTag) return null;
  return tippText(stand.aktuellerTippId);
}
