// Typen und Schnittstelle fuer den Mehrspieler-Teil von "Europa-Krone".
// Reine Typen, keine Logik. Der Supabase-Client wird immer hineingegeben.

import type { Command, GameState } from '../core/types.ts';
import type { Zufall } from '../net/raumcode.ts';
import type { NetzStatusQuelle } from '../net/roomClient.ts';
import type {
  Befehl,
  BefehlDaten,
  EuropaSupabaseClient,
  VerbindungsStatus,
} from '../net/types.ts';

/** Ein Mensch im Raum, wie ihn die Lobby anzeigt. */
export interface SpielerInfo {
  id: string;
  name: string;
  /** Land in Kleinbuchstaben (z. B. "de"), oder null. */
  landId: string | null;
  istKi: boolean;
  verbunden: boolean;
  istHost: boolean;
  istIch: boolean;
}

/** Befehl, wie ihn die Seite schickt: Spiellogik-Befehl (type) oder Netzbefehl (typ). */
export type BefehlEingabe = Command | BefehlDaten;

/** Aktueller Spielstand inklusive Netz-Metadaten. */
export interface MehrspielerStand {
  raumId: string;
  raumCode: string;
  /** Version des gespeicherten Stands (zaehlt bei jedem Speichern hoch). */
  version: number;
  /** Aktuelle Runde (= state.tick). */
  tick: number;
  spielstand: GameState;
  hostSpielerId: string | null;
  aktualisiertAm: number;
}

export type StandHandler = (stand: MehrspielerStand) => void;
export type SpielerHandler = (spieler: SpielerInfo[]) => void;
export type FehlerHandler = (fehler: Error) => void;

export interface MehrspielerOptionen {
  client: EuropaSupabaseClient;
  spielerName: string;
  /** Land in Kleinbuchstaben (z. B. "de"). */
  landId: string;
  /** Ohne raumcode wird ein neuer Raum angelegt, mit raumcode wird beigetreten. */
  raumcode?: string;
  /** Schrittweite des Host-Ticks in ms (Standard 1000). */
  tickMs?: number;
  /** Uhr in ms (injizierbar fuer Tests). */
  jetzt?: () => number;
  /** Zufall 0..1 fuer den Raumcode (injizierbar fuer Tests). */
  zufall?: Zufall;
  /** Frist ohne Lebenszeichen, Standard 15 s. */
  hostTimeoutMs?: number;
  /** Abstand fuer Herzschlag und Host-Pruefung in ms (Standard 3000). */
  herzschlagMs?: number;
  /** Quelle fuer Online/Offline (Standard: window, falls vorhanden). */
  netzStatusQuelle?: NetzStatusQuelle;
  /** false = keine eigenen Timer (fuer Tests); dann tickJetzt/wartungJetzt rufen. */
  taktAutomatisch?: boolean;
}

export interface MehrspielerSession {
  /** 6-stelliger Raumcode. */
  raumcode(): string;
  /** Interne Raum-ID. */
  raumId(): string;
  /** Eigene Spieler-ID im Raum (bleibt beim Reconnect gleich). */
  spielerId(): string;
  /** Eigenes Land in Kleinbuchstaben (z. B. "de"). */
  meinLand(): string;
  /** Alle Menschen im Raum (KI-Laender stehen im Spielstand). */
  spielerListe(): SpielerInfo[];
  /** Ist der eigene Spieler gerade der eingetragene Host? */
  istHost(): boolean;
  /** Letzter bekannter Spielstand (null, solange keiner gespeichert ist). */
  aktuellerStand(): MehrspielerStand | null;
  verbindungsStatus(): VerbindungsStatus;
  /** Link-Form "#/raum/CODE". */
  raumLink(): string;
  /** Startet Herzschlag, Host-Pruefung und (als Host) den Tick. */
  starte(): Promise<void>;
  /** Beendet Timer und Kanaele; als Host wird der Host weitergegeben. */
  beende(): Promise<void>;
  /** Sendet einen Befehl fuer die aktuelle Runde. */
  befehlSenden(befehl: BefehlEingabe): Promise<Befehl>;
  /** Nur Host: sperrt den Raum fuer neue Spieler (Status "laeuft"). */
  spielStarten(): Promise<void>;
  /** Ein Host-Tick sofort (fuer Tests oder manuellen Takt). */
  tickJetzt(): Promise<void>;
  /** Herzschlag, Spielerliste, Host-Wechsel-Pruefung und Stand-Abgleich sofort. */
  wartungJetzt(): Promise<void>;
  aufStand(handler: StandHandler): () => void;
  aufSpieler(handler: SpielerHandler): () => void;
  aufFehler(handler: FehlerHandler): () => void;
}
