// Europa-Krone – Typen der echten KI: feste Aktionsliste und Lagebericht.
import type {UnitCount, UnitType} from '../core/types';

export type AktionName = 'rekrutieren' | 'angreifen' | 'verteidigen' | 'frieden' | 'buendnis' | 'nichts';

/** Eine gewaehlte Aktion. Genau diese Felder sind erlaubt; begruendung ist optional (max. 200 Zeichen). */
export type Aktion =
  | {aktion: 'rekrutieren'; stadt: string; typ: UnitType; anzahl: number; begruendung?: string}
  | {aktion: 'angreifen'; von: string; ziel: string; typ: UnitType; anzahl: number; begruendung?: string}
  | {aktion: 'verteidigen'; stadt: string; begruendung?: string}
  | {aktion: 'frieden'; ziel: string; begruendung?: string}
  | {aktion: 'buendnis'; ziel: string; begruendung?: string}
  | {aktion: 'nichts'; begruendung?: string};

/** Hoechstlaenge der Begruendung in Zeichen. */
export const BEGRUENDUNG_MAX_ZEICHEN = 200;

export interface LageStadt {
  id: string;
  name: string;
  stufe: number;
  verteidigung: number;
  truppen: number;
  einheiten: UnitCount;
  hauptstadt: boolean;
  grenzstadt: boolean;
  ausbauKosten: number | null;
  verteidigungKosten: number | null;
}

export interface LageNachbar {
  landId: string;
  name: string;
  status: 'krieg' | 'frieden' | 'buendnis';
  truppen: number;
  macht: number;
  staedte: number;
  angrenzendeEigeneStaedte: string[];
}

export interface LageKampf {
  stadtId: string;
  stadtName: string;
  angreiferId: string;
  angreifer: string;
  verteidigerId: string;
  verteidiger: string;
  angreiferTruppen: number;
  verteidigerTruppen: number;
}

/** Ein Nachbar, der gerade schwach wirkt und angegriffen werden koennte. */
export interface LageSchwach {
  landId: string;
  name: string;
  vonStadtId: string;
  vonStadtName: string;
  zielStadtId: string;
  zielStadtName: string;
  /** Kampfkraft, die aus der eigenen Stadt verfuegbar waere. */
  eigeneKraft: number;
  /** Verteidigungskraft der Zielstadt. */
  zielKraft: number;
  /** true = schon im Krieg, false = Frieden (Kriegserklaerung noetig). */
  krieg: boolean;
}

/** Kurzer Lagebericht, den die echte KI als JSON bekommt. */
export interface Lagebericht {
  spiel: string;
  tick: number;
  landId: string;
  name: string;
  geld: number;
  mannstaerke: number;
  politischeMacht: number;
  macht: number;
  truppen: number;
  eigeneStaedte: LageStadt[];
  nachbarn: LageNachbar[];
  kriegsgegner: string[];
  kaempfe: LageKampf[];
  schwach: LageSchwach[];
  hinweise: string[];
}
