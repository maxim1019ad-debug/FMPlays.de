// Europa-Krone – Typen der echten KI: feste Aktionsliste und Lagebericht.
import type {UnitCount, UnitType} from '../core/types';

export type AktionName =
  | 'ausbauen'
  | 'verteidigung'
  | 'einheit'
  | 'angriff'
  | 'frieden'
  | 'buendnis'
  | 'abwarten';

/** Eine gewaehlte Aktion. Genau diese Felder sind erlaubt. */
export type Aktion =
  | {aktion: 'ausbauen'; stadt: string}
  | {aktion: 'verteidigung'; stadt: string}
  | {aktion: 'einheit'; stadt: string; typ: UnitType}
  | {aktion: 'angriff'; von: string; ziel: string; typ: UnitType}
  | {aktion: 'frieden'; ziel: string}
  | {aktion: 'buendnis'; ziel: string}
  | {aktion: 'abwarten'};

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
  hinweise: string[];
}
