// Europa-Krone – feste Regeln der zwölf Zufallsereignisse: Titel, Dauer und Wirkung.
import type {EreignisArt} from './typen';

/** Hoechstens so viele Folgen wirken gleichzeitig. */
export const MAX_AKTIVE_EREIGNISSE = 3;
/** Abstand zwischen zwei Ereignissen in Tagen. */
export const MIN_ABSTAND_TAGE = 8;
export const MAX_ABSTAND_TAGE = 14;

export const GRIFFWELLE_FAKTOR_PCT = 60;
export const FLUCHT_FAKTOR_PCT = 150;
export const DUERRE_EINKOMMEN_PCT = 25;
export const UNWETTER_HAFEN_PCT = 50;
export const HUNGERSNOT_EINKOMMEN_PCT = 30;
export const AUFSTAND_VERTEIDIGUNG_MINUS = 2;
export const AUFSTAND_RUECKGABE_SCHWELLE = 0.5;
export const PARADE_MACHT_PRO_TAG = 2;
export const TECHNIK_RABATT_PCT = 30;
export const FLUCHT_BEVOELKERUNG_PCT = 5;
export const WINTERSTURM_ZUSATZ_TAGE = 1;
export const GOLDFUND_MIN = 150;
export const GOLDFUND_MAX = 300;
export const HANDELSTAG_PRO_ROUTE = 25;
export const HANDELSTAG_MAX = 200;
export const AUFSTAND_MAX_VERTRAUEN = 35;
export const HUNGERSNOT_MAX_GELD = 300;

export interface EreignisDefinition {
  art: EreignisArt;
  titel: string;
  /** Kurze Wirkung fuer Meldung und Anzeige. */
  wirkung: string;
  /** Dauer in Tagen; 0 = einmalige Wirkung. */
  dauer: number;
  sofort: boolean;
}

export const EREIGNIS_DEFINITIONEN: Record<EreignisArt, EreignisDefinition> = {
  grippewelle: {
    art: 'grippewelle',
    titel: 'Grippewelle',
    wirkung: 'Truppen wachsen 40 % langsamer',
    dauer: 4,
    sofort: false,
  },
  duerre: {
    art: 'duerre',
    titel: 'Große Dürre',
    wirkung: 'Betriebe bringen 25 % weniger ein',
    dauer: 5,
    sofort: false,
  },
  wintersturm: {
    art: 'wintersturm',
    titel: 'Wintersturm',
    wirkung: 'Züge und Angriffe dauern 1 Tag länger',
    dauer: 4,
    sofort: false,
  },
  aufstand: {
    art: 'aufstand',
    titel: 'Aufstand',
    wirkung: 'Verteidigung sinkt, vielleicht kehrt die Stadt zurück',
    dauer: 3,
    sofort: false,
  },
  goldfund: {
    art: 'goldfund',
    titel: 'Goldfund',
    wirkung: 'Einmalig Geld',
    dauer: 0,
    sofort: true,
  },
  guterHandelstag: {
    art: 'guterHandelstag',
    titel: 'Guter Handelstag',
    wirkung: 'Handelsrouten bringen einmalig Geld',
    dauer: 0,
    sofort: true,
  },
  erdbeben: {
    art: 'erdbeben',
    titel: 'Erdbeben',
    wirkung: 'Stadtstufe sinkt um 1',
    dauer: 0,
    sofort: true,
  },
  fluechtlingsstrom: {
    art: 'fluechtlingsstrom',
    titel: 'Flüchtlingsstrom',
    wirkung: '5 % weniger Einwohner, dafür mehr Truppen',
    dauer: 3,
    sofort: false,
  },
  technikdurchbruch: {
    art: 'technikdurchbruch',
    titel: 'Technikdurchbruch',
    wirkung: 'Eine Technik kostet 30 % weniger',
    dauer: 5,
    sofort: false,
  },
  unwetter: {
    art: 'unwetter',
    titel: 'Unwetter auf See',
    wirkung: 'Häfen bringen 50 % weniger ein',
    dauer: 4,
    sofort: false,
  },
  militaerparade: {
    art: 'militaerparade',
    titel: 'Militärparade',
    wirkung: '+2 Macht pro Tag',
    dauer: 3,
    sofort: false,
  },
  hungersnot: {
    art: 'hungersnot',
    titel: 'Hungersnot',
    wirkung: 'Erträge sinken um 30 %',
    dauer: 4,
    sofort: false,
  },
};

export function ereignisDefinition(art: EreignisArt): EreignisDefinition {
  return EREIGNIS_DEFINITIONEN[art];
}

export function ereignisTitel(art: EreignisArt): string {
  return EREIGNIS_DEFINITIONEN[art].titel;
}
