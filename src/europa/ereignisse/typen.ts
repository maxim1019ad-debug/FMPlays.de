// Europa-Krone – Datentypen der Zufallsereignisse (ohne DOM, ohne Netz).

export type EreignisArt =
  | 'grippewelle'
  | 'duerre'
  | 'wintersturm'
  | 'aufstand'
  | 'goldfund'
  | 'guterHandelstag'
  | 'erdbeben'
  | 'fluechtlingsstrom'
  | 'technikdurchbruch'
  | 'unwetter'
  | 'militaerparade'
  | 'hungersnot';

export const EREIGNIS_ARTEN: readonly EreignisArt[] = [
  'grippewelle',
  'duerre',
  'wintersturm',
  'aufstand',
  'goldfund',
  'guterHandelstag',
  'erdbeben',
  'fluechtlingsstrom',
  'technikdurchbruch',
  'unwetter',
  'militaerparade',
  'hungersnot',
];

export interface AktivesEreignis {
  /** Fortlaufende Id (nextId). */
  id: string;
  art: EreignisArt;
  nationId: string;
  startTick: number;
  /** Letzter Tag, an dem die Folge wirkt (einschliesslich). */
  endTick: number;
  /** Stadt bei Aufstand oder Erdbeben. */
  cityId?: string;
  /** Bei Technikdurchbruch: die verbilligte Technik. */
  techId?: string;
  /** Bei Aufstand: fester Wurf 0..1 fuer die Rueckgabe der Stadt. */
  wurf?: number;
}

/** Spielstand-Teil fuer Ereignisse (additiv; alte Spielstaende haben das Feld nicht). */
export interface EreignisStand {
  /** Laufende Folgen (hoechstens MAX_AKTIVE_EREIGNISSE). */
  aktiv: AktivesEreignis[];
  /** Ab diesem Tag wird wieder ein Ereignis gewuerfelt. */
  naechsterTick: number;
  /** Art des zuletzt gestarteten Ereignisses (verhindert Wiederholung direkt danach). */
  letzteArt: EreignisArt | null;
  /** Wie viele Ereignisse insgesamt gestartet wurden. */
  zaehler: number;
}
