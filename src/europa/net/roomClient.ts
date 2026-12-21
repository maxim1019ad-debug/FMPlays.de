// Raum-Zugriff fuer "Europa-Krone" (ohne UI).
//
// Der Supabase-Client wird hineingegeben (injizierbar), damit man mit einer
// Attrappe ohne echtes Netz testen kann. Alle Datenbank-Zugriffe laufen ueber
// supabase/europa.sql (RLS geschuetzt); der Client prueft zusaetzlich vorab.
//
// Aufgaben:
// - anonym anmelden, Raum anlegen (6-stelliger Code), beitreten, verlassen
// - Spielerliste, Befehl senden, Befehle ab Runde X holen
// - Spielstand speichern (nur Host) und laden
// - Host-Wechsel vorschlagen (wer am laengsten dabei ist)
// - Realtime ueber privaten Kanal "europa:raum:CODE" (Broadcast + Presence)
// - Verbindung ueberwachen und Reconnect (Stand neu laden)

import { SQL_FEHLER_ZU_CODE, type FehlerCode } from './fehlerCodes.ts';
import {
  hostAnspruchErlaubt,
  hostUebernahmePruefen,
  naechsterHost,
  HOST_TIMEOUT_MS,
  type HostSpielerSicht,
} from './hostLock.ts';
import { raumcodeErzeugen, raumcodePruefen, raumcodeNormalisieren, type Zufall } from './raumcode.ts';
import {
  BEFEHLE_MAX_ABHOLEN,
  BEFEHL_MAX_BYTES,
  MAX_NAME_LAENGE,
  MAX_SPIELER,
  NetzFehler,
  SPIELSTAND_MAX_BYTES,
  kanalName,
  type Befehl,
  type BefehlDaten,
  type BefehlSendenEingabe,
  type BefehlZeile,
  type DbAntwort,
  type DbFehler,
  type EuropaSupabaseClient,
  type HostWechselErgebnis,
  type NetzEreignis,
  type NetzEreignisListener,
  type Raum,
  type RaumAnlegenEingabe,
  type RaumBeitretenEingabe,
  type RaumBeitrittErgebnis,
  type RaumStatus,
  type RaumZeile,
  type RealtimeKanal,
  type ReconnectErgebnis,
  type Spieler,
  type SpielerZeile,
  type Spielstand,
  type SpielstandSpeichernErgebnis,
  type SpielstandZeile,
  type VerbindungsStatus,
} from './types.ts';

export interface NetzStatusQuelle {
  online(): boolean;
  aufAenderung(handler: (online: boolean) => void): () => void;
}

export interface RoomClientOptionen {
  client: EuropaSupabaseClient;
  /** Uhr in ms (injizierbar fuer Tests). */
  jetzt?: () => number;
  /** Zufall 0..1 fuer den Raumcode (injizierbar fuer Tests). */
  zufall?: Zufall;
  /** Frist ohne Lebenszeichen, Standard 15 s. */
  hostTimeoutMs?: number;
  /** Quelle fuer Online/Offline (Standard: window, falls vorhanden). */
  netzStatusQuelle?: NetzStatusQuelle;
}

const CODE_VERSUCHE = 8;
const LAND_REGEX = /^[a-z]{2}$/;

function byteLaenge(text: string): number {
  return new TextEncoder().encode(text).length;
}

function zeitZuMs(wert: unknown): number {
  if (typeof wert === 'number' && Number.isFinite(wert)) return wert;
  const ms = Date.parse(String(wert ?? ''));
  return Number.isFinite(ms) ? ms : 0;
}

function raumAusZeile(zeile: RaumZeile): Raum {
  const status: RaumStatus = zeile.status === 'laeuft' || zeile.status === 'beendet' ? zeile.status : 'wartend';
  return {
    id: String(zeile.id),
    code: String(zeile.code),
    hostSpielerId: zeile.host_spieler_id ?? null,
    status,
    erstelltAm: zeitZuMs(zeile.erstellt_am),
    spielerzahl: Number(zeile.spielerzahl ?? 0),
  };
}

function spielerAusZeile(zeile: SpielerZeile): Spieler {
  return {
    id: String(zeile.id),
    raumId: String(zeile.raum),
    userId: zeile.user_id ?? null,
    name: String(zeile.name),
    landId: zeile.land_id ?? null,
    istKi: Boolean(zeile.ist_ki),
    verbunden: Boolean(zeile.verbunden),
    letzterKontakt: zeitZuMs(zeile.letzter_kontakt),
    beigetretenAm: zeitZuMs(zeile.beigetreten_am),
  };
}

function befehlAusZeile(zeile: BefehlZeile): Befehl {
  const inhalt = (zeile.befehl ?? {}) as Record<string, unknown>;
  const { spielId, typ, ...daten } = inhalt;
  return {
    id: zeile.id === undefined || zeile.id === null ? null : Number(zeile.id),
    raumId: String(zeile.raum),
    spielerId: String(zeile.spieler),
    runde: Number(zeile.runde),
    spielId: typeof spielId === 'string' ? spielId : '',
    typ: typeof typ === 'string' ? typ : '',
    daten,
    erstelltAm: zeitZuMs(zeile.erstellt_am),
  };
}

function spielstandAusZeile(zeile: SpielstandZeile): Spielstand {
  return {
    raumId: String(zeile.raum),
    spielstand: (zeile.spielstand ?? {}) as Record<string, unknown>,
    version: Number(zeile.version),
    aktualisiertAm: zeitZuMs(zeile.aktualisiert_am),
  };
}

function jsonbEntpacken(wert: unknown): Record<string, unknown> | null {
  if (wert && typeof wert === 'object' && !Array.isArray(wert)) return wert as Record<string, unknown>;
  if (typeof wert === 'string') {
    try {
      const geparst = JSON.parse(wert) as unknown;
      if (geparst && typeof geparst === 'object' && !Array.isArray(geparst)) return geparst as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  return null;
}

/** Wandelt einen Datenbank-/Netzfehler in einen NetzFehler mit Code um. */
export function netzFehlerAusDb(fehler: DbFehler | null | undefined, fallback: FehlerCode = 'NETZWERK'): NetzFehler {
  const code = fehler?.code ? SQL_FEHLER_ZU_CODE[fehler.code] : undefined;
  if (code) return new NetzFehler(code, fehler?.message, fehler);

  const text = String(fehler?.message ?? '').toLowerCase();
  if (text) {
    if (text.includes('voll') && text.includes('14')) return new NetzFehler('RAUM_VOLL', fehler?.message, fehler);
    if (text.includes('nicht gefunden')) return new NetzFehler('RAUM_NICHT_GEFUNDEN', fehler?.message, fehler);
    if (text.includes('nicht mehr offen')) return new NetzFehler('RAUM_NICHT_OFFEN', fehler?.message, fehler);
    if (text.includes('land') && (text.includes('belegt'))) return new NetzFehler('LAND_BELEGT', fehler?.message, fehler);
    if (text.includes('raumcode') && text.includes('vergeben')) return new NetzFehler('CODE_BELEGT', fehler?.message, fehler);
    if (text.includes('raumcode') && text.includes('format')) return new NetzFehler('CODE_UNGUELTIG', fehler?.message, fehler);
  }
  return new NetzFehler(fallback, fehler?.message, fehler);
}

function standardNetzQuelle(): NetzStatusQuelle | undefined {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined;
  return {
    online: () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
    aufAenderung: (handler) => {
      const beiOnline = (): void => handler(true);
      const beiOffline = (): void => handler(false);
      window.addEventListener('online', beiOnline);
      window.addEventListener('offline', beiOffline);
      return () => {
        window.removeEventListener('online', beiOnline);
        window.removeEventListener('offline', beiOffline);
      };
    },
  };
}

export class RoomClient {
  private readonly client: EuropaSupabaseClient;
  private readonly jetzt: () => number;
  private readonly zufall: Zufall;
  private readonly hostTimeoutMs: number;
  private readonly netzQuelle?: NetzStatusQuelle;

  private userId: string | null = null;
  private aktuellerRaum: Raum | null = null;
  private aktuellerSpieler: Spieler | null = null;
  private kanal: RealtimeKanal | null = null;
  private kanalCode: string | null = null;
  private readonly listener = new Set<NetzEreignisListener>();
  private verbindung: VerbindungsStatus = 'offline';

  constructor(optionen: RoomClientOptionen) {
    this.client = optionen.client;
    this.jetzt = optionen.jetzt ?? (() => Date.now());
    this.zufall = optionen.zufall ?? Math.random;
    this.hostTimeoutMs = optionen.hostTimeoutMs ?? HOST_TIMEOUT_MS;
    this.netzQuelle = optionen.netzStatusQuelle ?? standardNetzQuelle();
  }

  // --- Zustand ---------------------------------------------------------------

  get benutzerId(): string | null {
    return this.userId;
  }

  get raum(): Raum | null {
    return this.aktuellerRaum;
  }

  get spieler(): Spieler | null {
    return this.aktuellerSpieler;
  }

  get verbindungsStatus(): VerbindungsStatus {
    return this.verbindung;
  }

  // --- Ereignisse ------------------------------------------------------------

  /** Hoert auf Realtime-/Verbindungs-Ereignisse. Rueckgabe: Abmelde-Funktion. */
  aufEreignis(listener: NetzEreignisListener): () => void {
    this.listener.add(listener);
    return () => this.listener.delete(listener);
  }

  private melde(ereignis: NetzEreignis): void {
    for (const listener of Array.from(this.listener)) {
      try {
        listener(ereignis);
      } catch {
        // Ein kaputter Zuhoerer darf das Netz nicht stoeren.
      }
    }
  }

  private setzeVerbindung(status: VerbindungsStatus): void {
    if (this.verbindung === status) return;
    this.verbindung = status;
    this.melde({ art: 'verbindung', status });
  }

  // --- Anmeldung -------------------------------------------------------------

  /** Sorgt fuer eine anonyme Sitzung und liefert die Nutzer-ID. */
  async anmelden(): Promise<string> {
    if (this.userId) return this.userId;

    if (typeof this.client.auth.getSession === 'function') {
      try {
        const vorhanden = await this.client.auth.getSession();
        const id = vorhanden.data?.session?.user?.id;
        if (id) {
          this.userId = id;
          return id;
        }
      } catch {
        // Keine Sitzung lesbar: unten neu anmelden.
      }
    }

    let antwort: DbAntwort<{ user: { id: string } | null; session?: unknown }>;
    try {
      antwort = await this.client.auth.signInAnonymously();
    } catch (ursache) {
      throw new NetzFehler('NETZWERK', 'Anmeldung nicht erreichbar', ursache);
    }
    if (antwort.error) throw netzFehlerAusDb(antwort.error, 'NICHT_ANGEMELDET');
    const id = antwort.data?.user?.id;
    if (!id) throw new NetzFehler('NICHT_ANGEMELDET');
    this.userId = id;
    return id;
  }

  // --- Raum anlegen / beitreten / verlassen ----------------------------------

  /** Legt einen Raum an, erzeugt einen freien 6-stelligen Code und tritt bei. */
  async raumAnlegen(eingabe: RaumAnlegenEingabe): Promise<RaumBeitrittErgebnis> {
    const name = this.namePruefen(eingabe.name);
    const landId = this.landPruefen(eingabe.landId);
    await this.anmelden();

    let letzterFehler: NetzFehler | null = null;
    for (let versuch = 0; versuch < CODE_VERSUCHE; versuch += 1) {
      const code = raumcodeErzeugen(this.zufall);
      const antwort = await this.client.rpc('europa_raum_anlegen', {
        p_code: code,
        p_name: name,
        p_land_id: landId,
      });
      if (antwort.error) {
        const fehler = netzFehlerAusDb(antwort.error);
        if (fehler.code === 'CODE_BELEGT') {
          letzterFehler = fehler;
          continue;
        }
        throw fehler;
      }
      const ergebnis = this.beitrittLesen(antwort.data, false);
      this.uebernehmeSitzung(ergebnis.raum, ergebnis.spieler);
      this.kanalBetreten();
      return ergebnis;
    }
    throw letzterFehler ?? new NetzFehler('CODE_BELEGT');
  }

  /** Tritt einem Raum per Code bei (oder verbindet einen bekannten Spieler neu). */
  async raumBeitreten(eingabe: RaumBeitretenEingabe): Promise<RaumBeitrittErgebnis> {
    const code = raumcodeNormalisieren(eingabe.code);
    if (!raumcodePruefen(code)) throw new NetzFehler('CODE_UNGUELTIG', String(eingabe.code));
    const name = this.namePruefen(eingabe.name);
    const landId = this.landPruefen(eingabe.landId);
    await this.anmelden();

    const antwort = await this.client.rpc('europa_raum_beitreten', {
      p_code: code,
      p_name: name,
      p_land_id: landId,
    });
    if (antwort.error) throw netzFehlerAusDb(antwort.error);

    const ergebnis = this.beitrittLesen(antwort.data, true);
    this.uebernehmeSitzung(ergebnis.raum, ergebnis.spieler);
    this.kanalBetreten();
    return ergebnis;
  }

  /** Verlaesst den Raum: als Host zuerst den Host weitergeben, dann trennen. */
  async raumVerlassen(): Promise<void> {
    const raum = this.aktuellerRaum;
    const spieler = this.aktuellerSpieler;
    if (!raum || !spieler) {
      this.kanalVerlassen();
      return;
    }

    const jetzt = this.jetzt();
    const antwort = await this.client
      .from('europa_players')
      .update({ verbunden: false, letzter_kontakt: new Date(jetzt).toISOString() })
      .eq('id', spieler.id)
      .eq('raum', raum.id);
    if (antwort.error) throw netzFehlerAusDb(antwort.error);

    if (raum.hostSpielerId === spieler.id) {
      try {
        await this.hostWechselVorschlagen(raum.id, { abgeben: true });
      } catch {
        // Weitergabe ist bestenfalls bemueht; ein anderer Spieler kann nach 15 s uebernehmen.
      }
    }

    this.kanalVerlassen();
    this.aktuellerRaum = null;
    this.aktuellerSpieler = null;
  }

  /** Alle Spieler eines Raums (Standard: eigener Raum), am laengsten dabei zuerst. */
  async spielerListe(raumId?: string): Promise<Spieler[]> {
    const id = raumId ?? this.aktuellerRaum?.id;
    if (!id) throw new NetzFehler('NICHT_IM_RAUM');
    const antwort = await this.client
      .from('europa_players')
      .select('*')
      .eq('raum', id)
      .order('beigetreten_am', { ascending: true })
      .order('id', { ascending: true });
    if (antwort.error) throw netzFehlerAusDb(antwort.error);
    const zeilen = (antwort.data ?? []) as SpielerZeile[];
    return zeilen.map(spielerAusZeile);
  }

  // --- Befehle ---------------------------------------------------------------

  /**
   * Sendet einen Befehl (Runde + Spiele-ID + Inhalt) im eigenen Namen.
   * Der Host darf zusaetzlich fuer KI-Spieler im selben Raum senden.
   */
  async befehlSenden(eingabe: BefehlSendenEingabe): Promise<Befehl> {
    const { raumId, spielerId, runde, spielId, befehl } = eingabe;
    if (!Number.isInteger(runde) || runde < 0 || runde > 1_000_000) {
      throw new NetzFehler('BEFEHL_UNGUELTIG', 'Runde');
    }
    if (!spielId || typeof spielId !== 'string' || spielId.length > 64) {
      throw new NetzFehler('BEFEHL_UNGUELTIG', 'spielId');
    }
    if (!befehl || typeof befehl !== 'object' || Array.isArray(befehl)) {
      throw new NetzFehler('BEFEHL_UNGUELTIG', 'befehl');
    }
    const typ = typeof befehl.typ === 'string' ? befehl.typ.trim() : '';
    if (!typ || typ.length > 40) throw new NetzFehler('BEFEHL_UNGUELTIG', 'typ');

    const inhalt: Record<string, unknown> = { ...befehl, typ, spielId };
    if (byteLaenge(JSON.stringify(inhalt)) > BEFEHL_MAX_BYTES) {
      throw new NetzFehler('BEFEHL_UNGUELTIG', 'zu gross');
    }

    await this.darfFuerSpielerSenden(raumId, spielerId);

    const jetzt = this.jetzt();
    const antwort = await this.client
      .from('europa_commands')
      .insert({
        raum: raumId,
        spieler: spielerId,
        runde,
        befehl: inhalt,
        erstellt_am: new Date(jetzt).toISOString(),
      })
      .select('*')
      .single();
    if (antwort.error) throw netzFehlerAusDb(antwort.error);
    const zeile = antwort.data as BefehlZeile | null;
    if (!zeile) throw new NetzFehler('NETZWERK', 'Befehl nicht gespeichert');
    const gespeichert = befehlAusZeile(zeile);

    await this.broadcast('befehl', { befehl: gespeichert });
    return gespeichert;
  }

  /** Holt alle Befehle ab Runde X (aufsteigend), optional nur einer Spiele-ID. */
  async befehleAbRunde(raumId: string, rundeAb: number, spielId?: string): Promise<Befehl[]> {
    if (!Number.isInteger(rundeAb) || rundeAb < 0) {
      throw new NetzFehler('BEFEHL_UNGUELTIG', 'rundeAb');
    }
    const antwort = await this.client
      .from('europa_commands')
      .select('*')
      .eq('raum', raumId)
      .gte('runde', rundeAb)
      .order('runde', { ascending: true })
      .order('erstellt_am', { ascending: true })
      .order('id', { ascending: true })
      .limit(BEFEHLE_MAX_ABHOLEN);
    if (antwort.error) throw netzFehlerAusDb(antwort.error);
    const zeilen = (antwort.data ?? []) as BefehlZeile[];
    const befehle = zeilen.map(befehlAusZeile);
    return spielId ? befehle.filter((b) => b.spielId === spielId) : befehle;
  }

  // --- Spielstand ------------------------------------------------------------

  /** Ist der eigene Spieler der eingetragene Host des Raums? */
  async hostPruefen(raumId?: string, spielerId?: string): Promise<boolean> {
    const rId = raumId ?? this.aktuellerRaum?.id;
    const sId = spielerId ?? this.aktuellerSpieler?.id;
    if (!rId || !sId) return false;
    const raum = await this.raumLaden(rId);
    return raum !== null && raum.hostSpielerId === sId;
  }

  /**
   * Speichert den Spielstand. Nur der Host darf das; die Datenbank erzwingt es
   * zusaetzlich per RLS. erwarteteVersion = 0 legt den Stand neu an (Version 1),
   * sonst muss die Version passen (optimistisches Sperren, +1).
   */
  async spielstandSpeichern(
    raumId: string,
    spielstand: Record<string, unknown>,
    erwarteteVersion = 0,
  ): Promise<SpielstandSpeichernErgebnis> {
    if (!spielstand || typeof spielstand !== 'object' || Array.isArray(spielstand)) {
      throw new NetzFehler('SPIELSTAND_UNGUELTIG', 'kein Objekt');
    }
    if (!Number.isInteger(erwarteteVersion) || erwarteteVersion < 0) {
      throw new NetzFehler('SPIELSTAND_UNGUELTIG', 'Version');
    }
    if (byteLaenge(JSON.stringify(spielstand)) > SPIELSTAND_MAX_BYTES) {
      throw new NetzFehler('SPIELSTAND_UNGUELTIG', 'zu gross');
    }

    const spieler = this.aktuellerSpieler;
    if (!spieler) throw new NetzFehler('NICHT_IM_RAUM');
    if (!(await this.hostPruefen(raumId, spieler.id))) {
      throw new NetzFehler('NICHT_HOST');
    }

    const jetzt = this.jetzt();
    const aktualisiertAm = new Date(jetzt).toISOString();
    const neueVersion = erwarteteVersion + 1;

    if (erwarteteVersion === 0) {
      const antwort = await this.client
        .from('europa_saves')
        .insert({ raum: raumId, spielstand, version: 1, aktualisiert_am: aktualisiertAm });
      if (antwort.error) {
        if (antwort.error.code === '23505') throw netzFehlerAusDb(antwort.error, 'VERSION_KONFLIKT');
        throw netzFehlerAusDb(antwort.error);
      }
    } else {
      const antwort = await this.client
        .from('europa_saves')
        .update({ spielstand, version: neueVersion, aktualisiert_am: aktualisiertAm })
        .eq('raum', raumId)
        .eq('version', erwarteteVersion)
        .select('*');
      if (antwort.error) throw netzFehlerAusDb(antwort.error);
      const geaendert = Array.isArray(antwort.data) ? antwort.data.length : antwort.data ? 1 : 0;
      if (geaendert === 0) throw new NetzFehler('VERSION_KONFLIKT', `Version ${erwarteteVersion}`);
    }

    await this.broadcast('stand', { version: neueVersion, aktualisiertAm: jetzt });
    return { version: neueVersion, aktualisiertAm: jetzt };
  }

  /** Laedt den Spielstand des Raums (oder null, wenn noch keiner da ist). */
  async spielstandLaden(raumId: string): Promise<Spielstand | null> {
    const antwort = await this.client.from('europa_saves').select('*').eq('raum', raumId).maybeSingle();
    if (antwort.error) throw netzFehlerAusDb(antwort.error);
    const zeile = antwort.data as SpielstandZeile | null;
    return zeile ? spielstandAusZeile(zeile) : null;
  }

  // --- Host-Wechsel ----------------------------------------------------------

  /**
   * Schlaegt einen Host-Wechsel vor: uebernimmt den Host, wenn der bisherige
   * Host seit 15 s stumm ist und ich am laengsten dabei bin. Mit
   * { abgeben: true } gibt der aktuelle Host an den naechsten Kandidaten ab.
   * Der Wechsel ist an die gelesene Host-ID gekoppelt (kein Doppel-Host).
   */
  async hostWechselVorschlagen(
    raumId?: string,
    optionen?: { abgeben?: boolean },
  ): Promise<HostWechselErgebnis> {
    const rId = raumId ?? this.aktuellerRaum?.id;
    const ich = this.aktuellerSpieler;
    if (!rId || !ich) throw new NetzFehler('NICHT_IM_RAUM');

    const jetzt = this.jetzt();
    const raum = await this.raumLaden(rId);
    if (!raum) throw new NetzFehler('RAUM_NICHT_GEFUNDEN');
    const spieler = await this.spielerListe(rId);
    if (!spieler.some((p) => p.id === ich.id)) throw new NetzFehler('NICHT_IM_RAUM');

    const sicht: HostSpielerSicht[] = spieler.map((p) => ({
      id: p.id,
      verbunden: p.verbunden,
      istKi: p.istKi,
      beigetretenAm: p.beigetretenAm,
      letzterKontakt: p.letzterKontakt,
      name: p.name,
    }));

    const bisherigerHostId = raum.hostSpielerId;
    const pruefung = hostUebernahmePruefen({
      spieler: sicht,
      aktuellerHostId: bisherigerHostId,
      ichId: ich.id,
      jetzt,
      timeoutMs: this.hostTimeoutMs,
    });

    let neuerHostId: string | null = null;
    if (pruefung.grund === 'uebernehmen') {
      neuerHostId = pruefung.naechsterHostId;
    } else if (pruefung.grund === 'ich_bin_host' && optionen?.abgeben) {
      neuerHostId = naechsterHost(sicht, bisherigerHostId, jetzt, this.hostTimeoutMs);
    }

    let grund: HostWechselErgebnis['grund'];
    if (pruefung.grund === 'ich_bin_host') {
      grund = optionen?.abgeben ? 'niemand_verfuegbar' : 'kein_host_wechsel_noetig';
    } else if (pruefung.grund === 'uebernehmen' && neuerHostId === null) {
      grund = 'niemand_verfuegbar';
    } else {
      grund = pruefung.grund === 'uebernehmen' ? 'uebernommen' : pruefung.grund;
    }

    const binAbgebenderHost = optionen?.abgeben === true && bisherigerHostId === ich.id;
    const wechselErlaubt =
      neuerHostId !== null &&
      (binAbgebenderHost
        ? bisherigerHostId !== neuerHostId
        : hostAnspruchErlaubt({
            erwarteterHostId: bisherigerHostId,
            gelesenerHostId: raum.hostSpielerId,
            ichId: ich.id,
            naechsterHostId: neuerHostId,
          }));

    if (!wechselErlaubt) {
      // neuerHostId zeigt bei Bedarf den Kandidaten an, der uebernehmen wuerde.
      return { erfolgreich: false, bisherigerHostId, neuerHostId: pruefung.naechsterHostId, grund };
    }

    // CAS: nur aendern, wenn der Host in der Datenbank noch der gelesene ist.
    let abfrage = this.client
      .from('europa_rooms')
      .update({ host_spieler_id: neuerHostId, aktualisiert_am: new Date(jetzt).toISOString() })
      .eq('id', rId);
    abfrage = bisherigerHostId === null ? abfrage.is('host_spieler_id', null) : abfrage.eq('host_spieler_id', bisherigerHostId);
    const antwort = await abfrage.select('*');
    if (antwort.error) {
      // Trigger lehnt ab (z. B. alter Host doch noch aktiv) oder RLS.
      return { erfolgreich: false, bisherigerHostId, neuerHostId, grund: 'konflikt' };
    }
    const geaendert = Array.isArray(antwort.data) ? antwort.data.length : antwort.data ? 1 : 0;
    if (geaendert === 0) {
      return { erfolgreich: false, bisherigerHostId, neuerHostId, grund: 'konflikt' };
    }

    this.aktuellerRaum = { ...raum, hostSpielerId: neuerHostId };
    await this.broadcast('host', { hostSpielerId: neuerHostId });
    return { erfolgreich: true, bisherigerHostId, neuerHostId, grund: 'uebernommen' };
  }

  // --- Lebenszeichen, Verbindung, Reconnect ----------------------------------

  /** Meldet den eigenen Spieler als verbunden und frischt letzter_kontakt auf. */
  async herzschlag(raumId?: string, spielerId?: string): Promise<void> {
    const rId = raumId ?? this.aktuellerRaum?.id;
    const sId = spielerId ?? this.aktuellerSpieler?.id;
    if (!rId || !sId) throw new NetzFehler('NICHT_IM_RAUM');
    const antwort = await this.client
      .from('europa_players')
      .update({ verbunden: true, letzter_kontakt: new Date(this.jetzt()).toISOString() })
      .eq('id', sId)
      .eq('raum', rId);
    if (antwort.error) throw netzFehlerAusDb(antwort.error);
  }

  /** Ueberwacht Online/Offline (Browser-Ereignisse) und meldet den Status. */
  verbindungUeberwachen(listener?: (status: VerbindungsStatus) => void): () => void {
    const abmelden: Array<() => void> = [];
    if (listener) {
      const aus = this.aufEreignis((ereignis) => {
        if (ereignis.art === 'verbindung') listener(ereignis.status);
      });
      abmelden.push(aus);
    }
    if (this.netzQuelle) {
      const quelle = this.netzQuelle;
      const beiAenderung = (online: boolean): void => {
        this.setzeVerbindung(online ? 'online' : 'offline');
      };
      abmelden.push(quelle.aufAenderung(beiAenderung));
      beiAenderung(quelle.online());
    }
    // Der Zuhoerer bekommt den aktuellen Stand sofort gemeldet.
    if (listener) listener(this.verbindung);
    return () => {
      for (const f of abmelden) f();
    };
  }

  /**
   * Reconnect: neu anmelden, Spieler wieder als verbunden melden, Kanal neu
   * oeffnen und den Spielstand frisch laden.
   */
  async neuVerbinden(): Promise<ReconnectErgebnis> {
    const raum = this.aktuellerRaum;
    const spieler = this.aktuellerSpieler;
    if (!raum || !spieler) throw new NetzFehler('NICHT_IM_RAUM');

    await this.anmelden();
    this.setzeVerbindung('verbinde');

    const jetzt = this.jetzt();
    const antwort = await this.client
      .from('europa_players')
      .update({ verbunden: true, letzter_kontakt: new Date(jetzt).toISOString() })
      .eq('id', spieler.id)
      .eq('raum', raum.id)
      .select('*')
      .maybeSingle();
    if (antwort.error) throw netzFehlerAusDb(antwort.error);
    const zeile = antwort.data as SpielerZeile | null;
    const neuerSpieler = zeile ? spielerAusZeile(zeile) : { ...spieler, verbunden: true, letzterKontakt: jetzt };
    this.aktuellerSpieler = neuerSpieler;

    const frischerRaum = await this.raumLaden(raum.id);
    if (frischerRaum) this.aktuellerRaum = frischerRaum;

    this.kanalBetreten();
    const spielstand = await this.spielstandLaden(raum.id);
    this.setzeVerbindung('online');
    return { spieler: neuerSpieler, spielstand };
  }

  // --- Realtime (privater Kanal mit Broadcast + Presence) --------------------

  /**
   * Betritt den privaten Realtime-Kanal "europa:raum:CODE" des aktuellen Raums.
   * Broadcast-Ereignisse: befehl, stand, host. Presence: wer ist online.
   */
  kanalBetreten(): void {
    const raum = this.aktuellerRaum;
    const spieler = this.aktuellerSpieler;
    if (!raum || !spieler) throw new NetzFehler('NICHT_IM_RAUM');
    if (this.kanal && this.kanalCode === raum.code) return;
    this.kanalVerlassen();

    const name = kanalName(raum.code);
    const kanal = this.client.channel(name, {
      config: {
        private: true,
        broadcast: { self: false, ack: true },
        presence: { key: spieler.id },
      },
    });

    kanal.on('broadcast', { event: 'befehl' }, (nutzlast) => {
      const inhalt = jsonbEntpacken(nutzlast?.payload);
      const roh = inhalt?.befehl;
      if (!roh || typeof roh !== 'object') return;
      const b = roh as Partial<Befehl> & { daten?: Record<string, unknown> };
      const befehl: Befehl = {
        id: b.id ?? null,
        raumId: String(b.raumId ?? raum.id),
        spielerId: String(b.spielerId ?? ''),
        runde: Number(b.runde ?? 0),
        spielId: String(b.spielId ?? ''),
        typ: String(b.typ ?? ''),
        daten: (b.daten ?? {}) as Record<string, unknown>,
        erstelltAm: Number(b.erstelltAm ?? this.jetzt()),
      };
      this.melde({ art: 'befehl', raumId: befehl.raumId, befehl });
    });

    kanal.on('broadcast', { event: 'stand' }, (nutzlast) => {
      const inhalt = jsonbEntpacken(nutzlast?.payload);
      if (!inhalt) return;
      const version = Number(inhalt.version ?? 0);
      const aktualisiertAm = Number(inhalt.aktualisiertAm ?? this.jetzt());
      this.melde({ art: 'stand', raumId: raum.id, version, aktualisiertAm });
    });

    kanal.on('broadcast', { event: 'host' }, (nutzlast) => {
      const inhalt = jsonbEntpacken(nutzlast?.payload);
      if (!inhalt) return;
      const hostSpielerId = typeof inhalt.hostSpielerId === 'string' ? inhalt.hostSpielerId : null;
      if (this.aktuellerRaum && this.aktuellerRaum.id === raum.id) {
        this.aktuellerRaum = { ...this.aktuellerRaum, hostSpielerId };
      }
      this.melde({ art: 'host', raumId: raum.id, hostSpielerId });
    });

    kanal.on('presence', { event: 'sync' }, () => {
      const zustand = typeof kanal.presenceState === 'function' ? kanal.presenceState() : {};
      const ids = new Set<string>();
      for (const eintraege of Object.values(zustand ?? {})) {
        for (const eintrag of eintraege ?? []) {
          const meta = eintrag as Record<string, unknown>;
          const id = typeof meta.spielerId === 'string' ? meta.spielerId : null;
          if (id) ids.add(id);
        }
      }
      this.melde({ art: 'spieler', raumId: raum.id, onlineSpielerIds: Array.from(ids) });
    });

    // Vor subscribe setzen: manche Clients melden "SUBSCRIBED" sofort.
    this.kanal = kanal;
    this.kanalCode = raum.code;

    kanal.subscribe((status) => {
      if (this.kanal !== kanal) return;
      if (status === 'SUBSCRIBED') {
        this.setzeVerbindung('online');
        try {
          void Promise.resolve(kanal.track({ spielerId: spieler.id, userId: spieler.userId, name: spieler.name })).catch(() => {});
        } catch {
          // Presence ist Zusatz; Fehler nicht weiterwerfen.
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        this.setzeVerbindung(status === 'CLOSED' ? 'offline' : 'verbinde');
      }
    });
  }

  /** Verlaesst den Realtime-Kanal. */
  kanalVerlassen(): void {
    const kanal = this.kanal;
    this.kanal = null;
    this.kanalCode = null;
    if (!kanal) return;
    try {
      void Promise.resolve(kanal.unsubscribe()).catch(() => {});
    } catch {
      // Kanal war schon zu.
    }
    if (typeof this.client.removeChannel === 'function') {
      try {
        void Promise.resolve(this.client.removeChannel(kanal)).catch(() => {});
      } catch {
        // egal
      }
    }
  }

  private async broadcast(event: 'befehl' | 'stand' | 'host', payload: Record<string, unknown>): Promise<void> {
    const kanal = this.kanal;
    if (!kanal) return;
    try {
      await kanal.send({ type: 'broadcast', event, payload });
    } catch {
      // Broadcast ist nur die schnelle Info; die Wahrheit liegt in der Datenbank.
    }
  }

  // --- Intern ----------------------------------------------------------------

  private async raumLaden(raumId: string): Promise<Raum | null> {
    const antwort = await this.client.from('europa_rooms').select('*').eq('id', raumId).maybeSingle();
    if (antwort.error) throw netzFehlerAusDb(antwort.error);
    const zeile = antwort.data as RaumZeile | null;
    return zeile ? raumAusZeile(zeile) : null;
  }

  private uebernehmeSitzung(raum: Raum, spieler: Spieler): void {
    this.aktuellerRaum = raum;
    this.aktuellerSpieler = spieler;
  }

  private namePruefen(name: string): string {
    const sauber = String(name ?? '').trim();
    if (sauber.length < 1 || sauber.length > MAX_NAME_LAENGE) {
      throw new NetzFehler('NAME_UNGUELTIG');
    }
    return sauber;
  }

  private landPruefen(landId: string | null | undefined): string | null {
    if (landId === null || landId === undefined || landId === '') return null;
    const sauber = String(landId).trim().toLowerCase();
    if (!LAND_REGEX.test(sauber)) throw new NetzFehler('LAND_UNGUELTIG', String(landId));
    return sauber;
  }

  private darfFuerSpielerSenden(raumId: string, spielerId: string): Promise<void> {
    if (this.aktuellerSpieler && spielerId === this.aktuellerSpieler.id) return Promise.resolve();
    return (async () => {
      if (!this.aktuellerSpieler) throw new NetzFehler('NICHT_IM_RAUM');
      const raum = await this.raumLaden(raumId);
      if (!raum || raum.hostSpielerId !== this.aktuellerSpieler.id) {
        throw new NetzFehler('NICHT_IM_RAUM', 'Befehle nur im eigenen Namen');
      }
      const antwort = await this.client
        .from('europa_players')
        .select('*')
        .eq('id', spielerId)
        .eq('raum', raumId)
        .maybeSingle();
      if (antwort.error) throw netzFehlerAusDb(antwort.error);
      const ziel = antwort.data as SpielerZeile | null;
      if (!ziel || !ziel.ist_ki) {
        throw new NetzFehler('NICHT_IM_RAUM', 'Befehle nur im eigenen Namen');
      }
    })();
  }

  private beitrittLesen(daten: unknown, mitWiederverbunden: boolean): RaumBeitrittErgebnis {
    const paket = jsonbEntpacken(daten);
    const raumRoh = paket?.raum as RaumZeile | undefined;
    const spielerRoh = paket?.spieler as SpielerZeile | undefined;
    if (!raumRoh || !spielerRoh) throw new NetzFehler('NETZWERK', 'Antwort unvollstaendig');
    const raum = raumAusZeile(raumRoh);
    if (raum.spielerzahl > MAX_SPIELER) throw new NetzFehler('RAUM_VOLL');
    return {
      raum,
      spieler: spielerAusZeile(spielerRoh),
      wiederverbunden: mitWiederverbunden ? Boolean(paket?.wiederverbunden) : false,
    };
  }
}

/** Fabrik: erzeugt einen RoomClient mit injiziertem Supabase-Client. */
export function createRoomClient(optionen: RoomClientOptionen): RoomClient {
  return new RoomClient(optionen);
}
