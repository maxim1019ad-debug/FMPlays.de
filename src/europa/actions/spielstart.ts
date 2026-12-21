// Europa-Krone – Schwierigkeitswahl beim Spielstart (KI-Stärke) und Anzeige der KI-Stufen.
// Reine Logik ohne DOM; nutzt die Profile aus src/europa/ai.
import type {GameState} from '../core/types';
import {
  kiProfilFuerSpielstart,
  kiStaerkenAnzeigen,
  type KIAnzeige,
  type KIProfil,
  type KIStaerke,
  type KIStaerkeWahl,
} from '../ai';

export type Schwierigkeit = 'mittel' | 'gemischt' | 'stark';

export interface SchwierigkeitOption {
  id: Schwierigkeit;
  label: string;
  beschreibung: string;
}

export const SCHWIERIGKEITEN: readonly SchwierigkeitOption[] = [
  {id: 'mittel', label: 'Alle mittel', beschreibung: 'Alle KI-Länder spielen auf mittlerer Stufe.'},
  {id: 'gemischt', label: 'Zufällig gemischt', beschreibung: 'KI-Länder starten auf leichter, mittlerer und starker Stufe.'},
  {id: 'stark', label: 'Alle stark', beschreibung: 'Alle KI-Länder forschen, bauen und greifen stark an.'},
];

export function istSchwierigkeit(wert: unknown): wert is Schwierigkeit {
  return wert === 'mittel' || wert === 'gemischt' || wert === 'stark';
}

/** Übersetzt die Schwierigkeitswahl in die KI-Wahl aus src/europa/ai. */
export function kiWahlFuerSchwierigkeit(schwierigkeit: Schwierigkeit): KIStaerkeWahl {
  if (schwierigkeit === 'gemischt') return {art: 'gemischt'};
  return {art: 'alle', staerke: schwierigkeit};
}

/** Setzt beim Spielstart die KI-Profile für alle Länder nach der Schwierigkeit. */
export function schwierigkeitAnwenden(
  state: GameState,
  schwierigkeit: Schwierigkeit,
  seed: number | string = 1,
): Record<string, KIProfil> {
  return kiProfilFuerSpielstart(state, kiWahlFuerSchwierigkeit(schwierigkeit), seed);
}

/** KI-Stufe und Persönlichkeit je Land für die Anzeige (Index = Land-Id). */
export function kiAnzeigeJeLand(state: GameState, seed: number | string = 1): Record<string, KIAnzeige> {
  const result: Record<string, KIAnzeige> = {};
  for (const eintrag of kiStaerkenAnzeigen(state, {seed})) {
    result[eintrag.landId] = eintrag;
  }
  return result;
}

/** Kleine Stufenanzeige für ein KI-Land, z.B. "KI: mittel"; leer für den Menschen. */
export function kiStufeText(anzeige: KIAnzeige | undefined): string {
  if (!anzeige || anzeige.istMensch) return '';
  return `KI: ${staerkeName(anzeige.staerke)}`;
}

export function staerkeName(staerke: KIStaerke): string {
  if (staerke === 'schwach') return 'leicht';
  if (staerke === 'stark') return 'stark';
  return 'mittel';
}
