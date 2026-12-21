// Europa-Krone – Datentypen der KI-Laender (reine Logik, ohne DOM und Netzwerk).
import type {Command, GameState} from '../core/types';

/** Staerke-Stufen der KI: schwach, mittel, stark. */
export type KIStaerke = 'schwach' | 'mittel' | 'stark';

/** Persoenlichkeit der KI: vorsichtig, gierig, freundlich, hinterhaeltig. */
export type KIPersoenlichkeit = 'vorsichtig' | 'gierig' | 'freundlich' | 'hinterhaeltig';

export const KI_STAERKEN: readonly KIStaerke[] = ['schwach', 'mittel', 'stark'];
export const KI_PERSOENLICHKEITEN: readonly KIPersoenlichkeit[] = [
  'vorsichtig',
  'gierig',
  'freundlich',
  'hinterhaeltig',
];

/** Vollstaendiges KI-Profil eines Landes. */
export interface KIProfil {
  staerke: KIStaerke;
  persoenlichkeit: KIPersoenlichkeit;
}

/** KI-Einstellungen im Spielstand: je Nation ein Profil (Schluessel = Nationen-/Land-Id). */
export interface KISpielstand {
  profile: Record<string, KIProfil>;
}

// Der Spielstand bekommt ein optionales Zusatzfeld "ki". serializeGame (core/state.ts)
// kopiert alle Felder des Zustands, deserializeGame behaelt unbekannte Felder.
// So wird die KI-Konfiguration ohne Aenderung der bestehenden Speicherstruktur mitgespeichert.
declare module '../core/types' {
  interface GameState {
    /** Optionale KI-Profile je Nation; serializeGame speichert sie automatisch mit. */
    ki?: KISpielstand;
  }
}

/** Optionen fuer kiZug und die Zeitpruefung. */
export interface KIOptionen {
  /** Seed fuer den deterministischen Zufallsgenerator (Zahl oder Text). Standard: 1. */
  seed?: number | string;
  /** Eigener Zufallsgenerator (Werte 0..1); ueberschreibt den Seed-Generator. */
  zufall?: () => number;
  /** Profil fuer dieses Land; ueberschreibt das Profil aus dem Spielstand. */
  profil?: KIProfil;
  /** Stufe fuer dieses Land; ueberschreibt die Stufe aus Profil/Spielstand. */
  staerke?: KIStaerke;
  /** Optionaler frueherer/spaeterer erster Tick fuer Kriegserklaerungen. */
  ersteKriegTick?: number;
  /** Zeitbudget in Millisekunden; Standard 3. */
  zeitbudgetMs?: number;
  /** Uhr fuer die Messung (nur fuer Tests); Standard performance.now. */
  uhr?: () => number;
}

/** Ein KI-Befehl ist derselbe Befehlstyp wie beim Menschen. */
export type Befehl = Command;

/** Ergebnis eines KI-Zugs mit Messung. */
export interface KIZeitErgebnis {
  befehle: Befehl[];
  dauerMs: number;
  budgetMs: number;
  ueberBudget: boolean;
  meldung: string | null;
}

/** Uebersicht fuer die Oberflaeche: Stufe und Persoenlichkeit je Land. */
export interface KIAnzeige {
  landId: string;
  name: string;
  staerke: KIStaerke;
  persoenlichkeit: KIPersoenlichkeit;
  istMensch: boolean;
}

/** Ergebnis der Zeitpruefung fuer ein Land. */
export interface KIZeitPruefung {
  ok: boolean;
  dauerMs: number;
  budgetMs: number;
  meldung: string | null;
}

/** Ergebnis der Zeitpruefung ueber alle KI-Laender eines Spielstands. */
export interface KIZeitUebersicht {
  ok: boolean;
  budgetMs: number;
  maxDauerMs: number;
  ueberBudget: {landId: string; dauerMs: number; meldung: string}[];
}

/** Schwierigkeitswahl beim Spielstart. */
export type KIStaerkeWahl =
  | {art: 'alle'; staerke: KIStaerke}
  | {art: 'gemischt'}
  | {art: 'einzeln'; profile: Record<string, KIProfil>};
