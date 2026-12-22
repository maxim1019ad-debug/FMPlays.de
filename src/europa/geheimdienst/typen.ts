// Europa-Krone – Geheimdienst: Datentypen und Balance-Zahlen (ohne DOM).
import type {UnitCount} from '../core/types';

export type GeheimdienstAktion = 'ausspaehen' | 'sabotage' | 'aufhetzen' | 'bestechen';
export type SabotageZiel = 'verteidigung' | 'betrieb';

export const GEHEIMDIENST_AKTIONEN: readonly GeheimdienstAktion[] = [
  'ausspaehen',
  'sabotage',
  'aufhetzen',
  'bestechen',
];

export const AKTION_NAME: Record<GeheimdienstAktion, string> = {
  ausspaehen: 'Ausspähen',
  sabotage: 'Sabotage',
  aufhetzen: 'Aufhetzen',
  bestechen: 'Bestechen',
};

export const AKTION_BESCHREIBUNG: Record<GeheimdienstAktion, string> = {
  ausspaehen: 'Zeigt Truppen und Verteidigung einer fremden Stadt, 10 Tage sichtbar.',
  sabotage: 'Senkt die Verteidigung oder zerstört einen Betrieb für einige Tage.',
  aufhetzen: 'Senkt das Vertrauen zwischen zwei anderen Ländern.',
  bestechen: 'Kauft eine kleine Stadt, wenn das Land schwach und der Ruf hoch genug ist.',
};

export interface GeheimdienstKosten {
  geld: number;
  macht: number;
  tage: number;
}

/** Grundkosten und Dauer je Aktion. Bestechen kostet zusaetzlich nach Stadtgroesse. */
export const AKTION_KOSTEN: Record<GeheimdienstAktion, GeheimdienstKosten> = {
  ausspaehen: {geld: 80, macht: 5, tage: 2},
  sabotage: {geld: 180, macht: 15, tage: 3},
  aufhetzen: {geld: 150, macht: 20, tage: 3},
  bestechen: {geld: 0, macht: 20, tage: 4},
};

/** Aufklaerungsbericht bleibt so viele Tage sichtbar. */
export const AUFKLAERUNG_TICKS = 10;
/** Sabotage-Schaden wirkt so viele Tage. */
export const SABOTAGE_SCHADEN_TICKS = 5;

/** Aufhetzen senkt das Vertrauen zwischen den beiden Laendern so stark. */
export const AUFHETZEN_VERTRAUEN = 20;
/** Ab diesem Vertrauen kann Aufhetzen einen Krieg ausloesen. */
export const AUFHETZEN_KRIEG_SCHWELLE = 10;

/** Bestechung: Ruf des Kaeufers muss mindestens so hoch sein (0..100). */
export const BESTECHUNG_RUF_MIN = 60;
/** Bestechung: das Ziel-Land hat hoechstens so viele Staedte. */
export const BESTECHUNG_MAX_STAEDTE_ZIEL = 3;
/** Bestechung: die Stadt hat hoechstens diese Stufe. */
export const BESTECHUNG_MAX_STADT_STUFE = 3;
/** Bestechung: die Stadt hat hoechstens so viele Einwohner. */
export const BESTECHUNG_MAX_EINWOHNER = 600_000;

/** Entdeckung: Grundchance je Aktion (0..1). */
export const ENTDECKUNG_BASIS: Record<GeheimdienstAktion, number> = {
  ausspaehen: 0.2,
  sabotage: 0.35,
  aufhetzen: 0.25,
  bestechen: 0.15,
};

/** Entdeckung: so viel zusaetzliche Chance, wenn der Ruf unter 40 liegt. */
export const ENTDECKUNG_ZUSATZ_SCHLECHTER_RUF = 0.1;
/** Entdeckung: ab diesem Ruf gilt der Ruf als schlecht. */
export const SCHLECHTER_RUF_GRENZE = 40;
/** Entdeckung: hoechste moegliche Entdeckungschance. */
export const ENTDECKUNG_MAX = 0.9;

/** Entdeckung: so viel Vertrauen verliert das Opfer zum Taeter. */
export const STRAFE_OPFER_VERTRAUEN = 15;
/** Entdeckung: so viel Vertrauen verlieren andere Laender zum Taeter. */
export const STRAFE_ANDERE_VERTRAUEN = 5;
/** Entdeckung: so wahrscheinlich erklaert ein KI-Opfer dem Taeter den Krieg. */
export const OPFER_KRIEG_CHANCE = 0.5;

export interface GeheimdienstAuftrag {
  id: string;
  /** Auftraggeber (Nation). */
  nationId: string;
  aktion: GeheimdienstAktion;
  /** Opfer-Land (bei Aufhetzen: erstes Land). */
  zielNationId: string;
  /** Aufhetzen: zweites Land. */
  zielNationB?: string;
  /** Ausspaehen/Sabotage/Bestechen: Zielstadt. */
  zielStadtId?: string;
  /** Sabotage: Verteidigung oder Betrieb. */
  sabotageZiel?: SabotageZiel;
  ticksLeft: number;
  totalTicks: number;
  kostenGeld: number;
  kostenMacht: number;
}

export interface AufklaerungsBericht {
  stadtId: string;
  stadtName: string;
  /** Auftraggeber, der den Bericht sehen darf. */
  nationId: string;
  besitzerName: string;
  truppen: UnitCount;
  verteidigung: number;
  tick: number;
  /** Sichtbar bis einschliesslich diesem Tick. */
  bisTick: number;
}

export interface StadtSchaden {
  id: string;
  stadtId: string;
  /** Verursacher (fuer Hinweise). */
  nationId: string;
  besitzerId: string;
  art: SabotageZiel;
  /** Ursprungswert, der nach Ablauf wiederhergestellt wird. */
  original: number;
  bisTick: number;
}

export interface GeheimdienstState {
  auftraege: GeheimdienstAuftrag[];
  berichte: AufklaerungsBericht[];
  schaeden: StadtSchaden[];
  /** Tick der letzten KI-Aktion (damit die KI selten handelt). */
  letzteKiAktionTick: number;
}

/** Ziel einer Geheimdienst-Aktion. */
export interface GeheimdienstZiel {
  /** Ziel-Land (Opfer). */
  nationId: string;
  /** Aufhetzen: zweites Land. */
  nationB?: string;
  /** Stadt im Ziel-Land. */
  cityId?: string;
  /** Sabotage: Art des Schadens (Standard: Verteidigung). */
  sabotageZiel?: SabotageZiel;
}

export interface GeheimdienstMoeglichkeit {
  enabled: boolean;
  reason: string | null;
  kostenGeld: number;
  kostenMacht: number;
  tage: number;
}

// Der Spielstand bekommt ein optionales Feld "geheimdienst". serializeGame kopiert
// alle Felder, deserializeGame behaelt unbekannte Felder. Alte Staende ohne das Feld
// starten mit leerem Geheimdienst.
declare module '../core/types' {
  interface GameState {
    geheimdienst?: GeheimdienstState;
  }
}
