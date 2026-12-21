// Typen fuer das Mehrspieler-Netz von "Europa-Krone".
// Die Datenbank (Supabase/Postgres, siehe supabase/europa.sql) nutzt deutsche
// Spaltennamen; hier sind die JS-Typen in camelCase beschrieben.

import type { FehlerCode } from './fehlerCodes.ts';

export type { FehlerCode } from './fehlerCodes.ts';

// --- Datenbank-Zeilen (so kommen sie aus Supabase) --------------------------

export type RaumStatus = 'wartend' | 'laeuft' | 'beendet';

export interface RaumZeile {
  id: string;
  code: string;
  host_spieler_id: string | null;
  status: RaumStatus;
  erstellt_am: string;
  aktualisiert_am?: string;
  spielerzahl: number;
}

export interface SpielerZeile {
  id: string;
  raum: string;
  user_id: string | null;
  name: string;
  land_id: string | null;
  ist_ki: boolean;
  verbunden: boolean;
  letzter_kontakt: string;
  beigetreten_am: string;
}

export interface BefehlZeile {
  id: number;
  raum: string;
  spieler: string;
  runde: number;
  befehl: Record<string, unknown>;
  erstellt_am: string;
}

export interface SpielstandZeile {
  raum: string;
  spielstand: Record<string, unknown>;
  version: number;
  aktualisiert_am: string;
}

// --- Fachliche Typen (camelCase) ---------------------------------------------

export interface Raum {
  id: string;
  code: string;
  hostSpielerId: string | null;
  status: RaumStatus;
  erstelltAm: number;
  spielerzahl: number;
}

export interface Spieler {
  id: string;
  raumId: string;
  userId: string | null;
  name: string;
  landId: string | null;
  istKi: boolean;
  verbunden: boolean;
  letzterKontakt: number;
  beigetretenAm: number;
}

/** Inhalt eines Befehls: mindestens typ, optional weitere Felder. */
export interface BefehlDaten {
  typ: string;
  [feld: string]: unknown;
}

/**
 * Befehl, wie er in der Datenbank liegt. Das jsonb-Feld enthaelt
 * { spielId, typ, ...daten }.
 */
export interface Befehl {
  id: number | null;
  raumId: string;
  spielerId: string;
  runde: number;
  spielId: string;
  typ: string;
  daten: Record<string, unknown>;
  erstelltAm: number;
}

export interface Spielstand {
  raumId: string;
  spielstand: Record<string, unknown>;
  version: number;
  aktualisiertAm: number;
}

export interface RaumAnlegenEingabe {
  name: string;
  landId?: string | null;
}

export interface RaumBeitretenEingabe {
  code: string;
  name: string;
  landId?: string | null;
}

export interface RaumBeitrittErgebnis {
  raum: Raum;
  spieler: Spieler;
  /** true, wenn der Nutzer schon im Raum war und nur neu verbunden wurde. */
  wiederverbunden: boolean;
}

export interface BefehlSendenEingabe {
  raumId: string;
  spielerId: string;
  runde: number;
  spielId: string;
  befehl: BefehlDaten;
}

export interface SpielstandSpeichernErgebnis {
  version: number;
  aktualisiertAm: number;
}

export interface HostWechselErgebnis {
  erfolgreich: boolean;
  bisherigerHostId: string | null;
  neuerHostId: string | null;
  grund: 'uebernommen' | 'host_aktiv' | 'nicht_berechtigt' | 'niemand_verfuegbar' | 'konflikt' | 'kein_host_wechsel_noetig';
}

export interface ReconnectErgebnis {
  spieler: Spieler;
  spielstand: Spielstand | null;
}

// --- Netz-Ereignisse ---------------------------------------------------------

export type VerbindungsStatus = 'online' | 'offline' | 'verbinde';

export type NetzEreignis =
  | { art: 'befehl'; raumId: string; befehl: Befehl }
  | { art: 'stand'; raumId: string; version: number; aktualisiertAm: number; spielstand?: Record<string, unknown> }
  | { art: 'host'; raumId: string; hostSpielerId: string | null }
  | { art: 'spieler'; raumId: string; onlineSpielerIds: string[] }
  | { art: 'verbindung'; status: VerbindungsStatus };

export type NetzEreignisListener = (ereignis: NetzEreignis) => void;

// --- Grenzen (muessen zu supabase/europa.sql passen) -------------------------

export const MAX_SPIELER = 14;
export const MAX_NAME_LAENGE = 24;
export const BEFEHL_MAX_BYTES = 4096;
export const SPIELSTAND_MAX_BYTES = 262144;
export const BEFEHLE_MAX_ABHOLEN = 1000;
/** Name des privaten Realtime-Kanals je Raum. */
export function kanalName(raumCode: string): string {
  return `europa:raum:${String(raumCode).toUpperCase()}`;
}

// --- Fehler -------------------------------------------------------------------

export const FEHLER_TEXTE: Record<FehlerCode, string> = {
  CODE_UNGUELTIG: 'Der Raumcode ist ungueltig. Er hat 6 Zeichen ohne 0, O, 1, I und L.',
  CODE_BELEGT: 'Dieser Raumcode ist schon vergeben. Bitte nochmal versuchen.',
  RAUM_NICHT_GEFUNDEN: 'Es gibt keinen Raum mit diesem Code.',
  RAUM_VOLL: 'Der Raum ist voll (hoechstens 14 Spieler).',
  RAUM_NICHT_OFFEN: 'Der Raum ist nicht mehr offen. Nur Mitspieler koennen sich neu verbinden.',
  NAME_UNGUELTIG: 'Der Name muss 1 bis 24 Zeichen haben.',
  LAND_BELEGT: 'Dieses Land ist im Raum schon vergeben.',
  LAND_UNGUELTIG: 'Das Land ist ungueltig.',
  NICHT_ANGEMELDET: 'Die Anmeldung fehlt. Bitte Seite neu laden.',
  NICHT_IM_RAUM: 'Du bist nicht in diesem Raum.',
  NICHT_HOST: 'Nur der Host darf den Spielstand speichern oder den Host wechseln.',
  VERSION_KONFLIKT: 'Der Spielstand wurde inzwischen woanders gespeichert. Bitte neu laden.',
  SPIELSTAND_UNGUELTIG: 'Der Spielstand ist ungueltig oder zu gross.',
  BEFEHL_UNGUELTIG: 'Der Befehl ist ungueltig oder zu gross.',
  NETZWERK: 'Netzwerkfehler. Bitte erneut versuchen.',
};

/** Fehler mit maschinenlesbarem Code und deutscher Meldung. */
export class NetzFehler extends Error {
  readonly code: FehlerCode;
  readonly ursache?: unknown;

  constructor(code: FehlerCode, detail?: string, ursache?: unknown) {
    super(detail ? `${FEHLER_TEXTE[code]} (${detail})` : FEHLER_TEXTE[code]);
    this.name = 'NetzFehler';
    this.code = code;
    this.ursache = ursache;
  }
}

// --- Minimaler Supabase-Client (injizierbar, ohne Paketabhaengigkeit) --------
// Der echte Client aus @supabase/supabase-js passt strukturell (notfalls mit
// Typumwandlung uebergeben). Fuer Tests gibt es eine Attrappe.

export interface DbFehler {
  message?: string;
  code?: string;
  details?: string;
  hint?: string;
}

export interface DbAntwort<T = unknown> {
  data: T | null;
  error: DbFehler | null;
}

export interface DbAbfrage<T = unknown> extends PromiseLike<DbAntwort<T>> {
  select(columns?: string): DbAbfrage<T>;
  insert(values: Record<string, unknown> | Record<string, unknown>[]): DbAbfrage<T>;
  update(values: Record<string, unknown>): DbAbfrage<T>;
  upsert(values: Record<string, unknown>, options?: Record<string, unknown>): DbAbfrage<T>;
  delete(): DbAbfrage<T>;
  eq(column: string, value: unknown): DbAbfrage<T>;
  neq(column: string, value: unknown): DbAbfrage<T>;
  gt(column: string, value: unknown): DbAbfrage<T>;
  gte(column: string, value: unknown): DbAbfrage<T>;
  lt(column: string, value: unknown): DbAbfrage<T>;
  is(column: string, value: null | boolean): DbAbfrage<T>;
  in(column: string, values: unknown[]): DbAbfrage<T>;
  order(column: string, options?: { ascending?: boolean }): DbAbfrage<T>;
  limit(count: number): DbAbfrage<T>;
  single(): DbAbfrage<T>;
  maybeSingle(): DbAbfrage<T>;
}

export interface RealtimeBroadcastNachricht {
  type: 'broadcast' | 'presence';
  event: string;
  payload: Record<string, unknown>;
}

export interface RealtimeKanal {
  on(
    type: 'broadcast' | 'presence' | 'postgres_changes',
    filter: Record<string, unknown>,
    callback: (payload: Record<string, unknown>) => void,
  ): RealtimeKanal;
  subscribe(callback?: (status: string, fehler?: unknown) => void): RealtimeKanal;
  track(payload: Record<string, unknown>): PromiseLike<unknown>;
  untrack?(): PromiseLike<unknown>;
  presenceState?(): Record<string, unknown[]>;
  send(nachricht: RealtimeBroadcastNachricht): PromiseLike<unknown>;
  unsubscribe(): PromiseLike<unknown> | void;
}

export interface EuropaSupabaseClient {
  auth: {
    signInAnonymously(): PromiseLike<DbAntwort<{ user: { id: string } | null; session?: unknown }>>;
    getSession?(): PromiseLike<DbAntwort<{ session: { user: { id: string } } | null }>>;
    getUser?(): PromiseLike<DbAntwort<{ user: { id: string } | null }>>;
    onAuthStateChange?(callback: (event: string, session: unknown) => void): { data: { subscription: { unsubscribe(): void } } };
  };
  from(table: string): DbAbfrage<unknown>;
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<DbAntwort<unknown>>;
  channel(
    name: string,
    options?: { config?: { private?: boolean; broadcast?: { ack?: boolean; self?: boolean }; presence?: { key?: string } } },
  ): RealtimeKanal;
  removeChannel?(channel: RealtimeKanal): PromiseLike<unknown>;
}
