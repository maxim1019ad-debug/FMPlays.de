// Attrappe fuer den Supabase-Client (nur fuer Tests).
// Haelt Tabellen und Kanaele im Speicher, bildet die RPC-Funktionen aus
// supabase/europa.sql nach und liefert Broadcast/Presence ohne echtes Netz.

import type {
  DbAntwort,
  EuropaSupabaseClient,
  RealtimeBroadcastNachricht,
  RealtimeKanal,
} from './types.ts';

type Zeile = Record<string, unknown>;

export interface FakeWeltOptionen {
  jetzt?: () => number;
}

class FakeKanal implements RealtimeKanal {
  readonly name: string;
  readonly config: Record<string, unknown>;
  readonly key: string;
  private readonly welt: FakeWelt;
  private handlers: Array<{ typ: string; event: string; cb: (payload: Record<string, unknown>) => void }> = [];
  private statusCb: ((status: string, fehler?: unknown) => void) | null = null;
  private subscribed = false;
  private readonly self: boolean;

  constructor(
    welt: FakeWelt,
    name: string,
    options?: { config?: { private?: boolean; broadcast?: { self?: boolean }; presence?: { key?: string } } },
  ) {
    this.welt = welt;
    this.name = name;
    this.config = (options?.config ?? {}) as Record<string, unknown>;
    this.key = options?.config?.presence?.key ?? Math.random().toString(36).slice(2);
    this.self = options?.config?.broadcast?.self === true;
  }

  on(
    type: 'broadcast' | 'presence' | 'postgres_changes',
    filter: Record<string, unknown>,
    callback: (payload: Record<string, unknown>) => void,
  ): RealtimeKanal {
    this.handlers.push({ typ: type, event: String(filter.event ?? ''), cb: callback });
    return this;
  }

  subscribe(callback?: (status: string, fehler?: unknown) => void): RealtimeKanal {
    this.statusCb = callback ?? null;
    this.subscribed = true;
    this.welt.kanalAnmelden(this);
    if (this.statusCb) this.statusCb('SUBSCRIBED');
    return this;
  }

  track(payload: Record<string, unknown>): PromiseLike<unknown> {
    this.welt.presenceSetzen(this.name, this.key, payload);
    return Promise.resolve('ok');
  }

  presenceState(): Record<string, Zeile[]> {
    return this.welt.presenceLesen(this.name);
  }

  send(nachricht: RealtimeBroadcastNachricht): PromiseLike<unknown> {
    this.welt.broadcastSenden(this, nachricht);
    return Promise.resolve('ok');
  }

  unsubscribe(): PromiseLike<unknown> {
    if (!this.subscribed) return Promise.resolve('ok');
    this.subscribed = false;
    this.welt.presenceEntfernen(this.name, this.key);
    this.welt.kanalAbmelden(this);
    if (this.statusCb) this.statusCb('CLOSED');
    return Promise.resolve('ok');
  }

  // --- von der Welt aufgerufen ---

  empfangeBroadcast(nachricht: RealtimeBroadcastNachricht): void {
    if (!this.subscribed) return;
    for (const h of this.handlers) {
      if (h.typ === 'broadcast' && h.event === nachricht.event) {
        h.cb({ type: nachricht.type, event: nachricht.event, payload: nachricht.payload });
      }
    }
  }

  empfangePresenceSync(): void {
    if (!this.subscribed) return;
    for (const h of this.handlers) {
      if (h.typ === 'presence' && h.event === 'sync') {
        h.cb({ event: 'sync' });
      }
    }
  }

  istAbonniert(): boolean {
    return this.subscribed;
  }

  erlaubtEigenenBroadcast(): boolean {
    return this.self;
  }
}

class FakeAbfrage implements PromiseLike<DbAntwort<unknown>> {
  private readonly welt: FakeWelt;
  private readonly tabelle: string;
  private aktion: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
  private werte: Zeile | Zeile[] | null = null;
  private bedingungen: Array<(zeile: Zeile) => boolean> = [];
  private sortierung: Array<{ spalte: string; aufsteigend: boolean }> = [];
  private limitAnzahl: number | null = null;
  private modus: 'many' | 'single' | 'maybeSingle' = 'many';

  constructor(welt: FakeWelt, tabelle: string) {
    this.welt = welt;
    this.tabelle = tabelle;
  }

  select(_columns?: string): FakeAbfrage {
    // Nach insert/update bleibt die Aktion erhalten; select liefert die Zeilen zurueck.
    if (this.aktion === 'select') this.aktion = 'select';
    return this;
  }

  insert(values: Zeile | Zeile[]): FakeAbfrage {
    this.aktion = 'insert';
    this.werte = values;
    return this;
  }

  update(values: Zeile): FakeAbfrage {
    this.aktion = 'update';
    this.werte = values;
    return this;
  }

  upsert(values: Zeile | Zeile[]): FakeAbfrage {
    this.aktion = 'upsert';
    this.werte = values;
    return this;
  }

  delete(): FakeAbfrage {
    this.aktion = 'delete';
    return this;
  }

  eq(spalte: string, wert: unknown): FakeAbfrage {
    this.bedingungen.push((z) => z[spalte] === wert);
    return this;
  }

  neq(spalte: string, wert: unknown): FakeAbfrage {
    this.bedingungen.push((z) => z[spalte] !== wert);
    return this;
  }

  gt(spalte: string, wert: unknown): FakeAbfrage {
    this.bedingungen.push((z) => Number(z[spalte]) > Number(wert));
    return this;
  }

  gte(spalte: string, wert: unknown): FakeAbfrage {
    this.bedingungen.push((z) => Number(z[spalte]) >= Number(wert));
    return this;
  }

  lt(spalte: string, wert: unknown): FakeAbfrage {
    this.bedingungen.push((z) => Number(z[spalte]) < Number(wert));
    return this;
  }

  is(spalte: string, wert: null | boolean): FakeAbfrage {
    this.bedingungen.push((z) => (z[spalte] ?? null) === wert);
    return this;
  }

  in(spalte: string, werte: unknown[]): FakeAbfrage {
    this.bedingungen.push((z) => werte.includes(z[spalte]));
    return this;
  }

  order(spalte: string, options?: { ascending?: boolean }): FakeAbfrage {
    this.sortierung.push({ spalte, aufsteigend: options?.ascending !== false });
    return this;
  }

  limit(anzahl: number): FakeAbfrage {
    this.limitAnzahl = anzahl;
    return this;
  }

  single(): FakeAbfrage {
    this.modus = 'single';
    return this;
  }

  maybeSingle(): FakeAbfrage {
    this.modus = 'maybeSingle';
    return this;
  }

  then<TErgebnis1 = DbAntwort<unknown>, TErgebnis2 = never>(
    onfulfilled?: ((wert: DbAntwort<unknown>) => TErgebnis1 | PromiseLike<TErgebnis1>) | null,
    onrejected?: ((grund: unknown) => TErgebnis2 | PromiseLike<TErgebnis2>) | null,
  ): PromiseLike<TErgebnis1 | TErgebnis2> {
    return this.ausfuehren().then(onfulfilled ?? undefined, onrejected ?? undefined);
  }

  private treffer(): Zeile[] {
    const zeilen = this.welt.tabelleLesen(this.tabelle);
    return zeilen.filter((z) => this.bedingungen.every((b) => b(z)));
  }

  private ausfuehren(): Promise<DbAntwort<unknown>> {
    const jetztIso = this.welt.jetztIso();
    let ergebnis: Zeile[] = [];
    let fehler: { message: string; code?: string } | null = null;

    if (this.aktion === 'select') {
      ergebnis = this.treffer();
    } else if (this.aktion === 'insert') {
      const neu: Zeile[] = [];
      for (const w of Array.isArray(this.werte) ? this.werte : [this.werte ?? {}]) {
        if (this.tabelle === 'europa_saves' && this.welt.saves.some((z) => z.raum === w.raum)) {
          fehler = { code: '23505', message: 'duplicate key value violates unique constraint "europa_saves_pkey"' };
          break;
        }
        if (this.tabelle === 'europa_rooms' && w.code !== undefined && this.welt.rooms.some((z) => z.code === w.code)) {
          fehler = { code: '23505', message: 'duplicate key value violates unique constraint "europa_rooms_code_key"' };
          break;
        }
        neu.push(this.welt.zeileAnlegen(this.tabelle, w, jetztIso));
      }
      ergebnis = neu;
    } else if (this.aktion === 'update') {
      const treffer = this.treffer();
      for (const z of treffer) Object.assign(z, this.werte ?? {});
      ergebnis = treffer;
    } else if (this.aktion === 'delete') {
      const treffer = this.treffer();
      this.welt.zeilenLoeschen(this.tabelle, treffer);
      ergebnis = treffer;
    }

    if (this.aktion === 'select' || this.aktion === 'update') {
      const sortierung = this.sortierung;
      if (sortierung.length > 0) {
        ergebnis = ergebnis.slice().sort((a, b) => {
          for (const s of sortierung) {
            const x = a[s.spalte];
            const y = b[s.spalte];
            if (x === y) continue;
            const vergleich = (x as number | string) < (y as number | string) ? -1 : 1;
            return s.aufsteigend ? vergleich : -vergleich;
          }
          return 0;
        });
      }
      if (this.limitAnzahl !== null) ergebnis = ergebnis.slice(0, this.limitAnzahl);
    }

    let daten: unknown = ergebnis;
    if (this.modus === 'single') {
      if (ergebnis.length === 1) {
        daten = ergebnis[0];
      } else {
        daten = null;
        fehler = { message: 'expected 1 row', code: 'PGRST116' };
      }
    } else if (this.modus === 'maybeSingle') {
      daten = ergebnis[0] ?? null;
    }

    return Promise.resolve({ data: daten as never, error: fehler });
  }
}

/** Gemeinsame In-Memory-Welt fuer mehrere Attrappen-Clients (ein "Supabase-Projekt"). */
export class FakeWelt {
  rooms: Zeile[] = [];
  players: Zeile[] = [];
  commands: Zeile[] = [];
  saves: Zeile[] = [];
  readonly kanaele: FakeKanal[] = [];
  private readonly presenceJeKanal = new Map<string, Record<string, Zeile[]>>();
  private readonly jetzt: () => number;
  private naechsteSpielerNr = 1;
  private naechsteBefehlNr = 1;

  constructor(optionen: FakeWeltOptionen = {}) {
    this.jetzt = optionen.jetzt ?? (() => Date.now());
  }

  jetztIso(): string {
    return new Date(this.jetzt()).toISOString();
  }

  neueNutzerId(): string {
    const nr = this.naechsteSpielerNr;
    this.naechsteSpielerNr += 1;
    return `nutzer-${nr}`;
  }

  // --- Tabellen ---

  tabelleLesen(tabelle: string): Zeile[] {
    if (tabelle === 'europa_rooms') return this.rooms;
    if (tabelle === 'europa_players') return this.players;
    if (tabelle === 'europa_commands') return this.commands;
    if (tabelle === 'europa_saves') return this.saves;
    throw new Error(`Unbekannte Tabelle: ${tabelle}`);
  }

  zeilenLoeschen(tabelle: string, treffer: Zeile[]): void {
    const liste = this.tabelleLesen(tabelle);
    for (const z of treffer) {
      const index = liste.indexOf(z);
      if (index >= 0) liste.splice(index, 1);
    }
  }

  zeileAnlegen(tabelle: string, werte: Zeile, jetztIso: string): Zeile {
    const zeile: Zeile = { ...werte };
    if (tabelle === 'europa_rooms') {
      zeile.id = zeile.id ?? `raum-${this.rooms.length + 1}-${Math.random().toString(36).slice(2, 8)}`;
      zeile.host_spieler_id = zeile.host_spieler_id ?? null;
      zeile.status = zeile.status ?? 'wartend';
      zeile.erstellt_am = zeile.erstellt_am ?? jetztIso;
      zeile.spielerzahl = zeile.spielerzahl ?? 0;
    } else if (tabelle === 'europa_players') {
      zeile.id = zeile.id ?? `spieler-${this.players.length + 1}-${Math.random().toString(36).slice(2, 8)}`;
      zeile.land_id = zeile.land_id ?? null;
      zeile.ist_ki = zeile.ist_ki ?? false;
      zeile.verbunden = zeile.verbunden ?? true;
      zeile.letzter_kontakt = zeile.letzter_kontakt ?? jetztIso;
      zeile.beigetreten_am = zeile.beigetreten_am ?? jetztIso;
    } else if (tabelle === 'europa_commands') {
      zeile.id = this.naechsteBefehlNr;
      this.naechsteBefehlNr += 1;
      zeile.erstellt_am = zeile.erstellt_am ?? jetztIso;
    } else if (tabelle === 'europa_saves') {
      zeile.aktualisiert_am = zeile.aktualisiert_am ?? jetztIso;
    }
    this.tabelleLesen(tabelle).push(zeile);
    return zeile;
  }

  // --- Test-Helfer ---

  /** Alle Befehle eines Raums (in Eingabereihenfolge). */
  befehleFuerRaum(raumId: string): Zeile[] {
    return this.commands.filter((c) => c.raum === raumId).slice();
  }

  /** Zuletzt gespeicherter Stand eines Raums (Rohdaten, oder null). */
  letzterStandFuerRaum(raumId: string): Zeile | null {
    const treffer = this.saves.filter((s) => s.raum === raumId);
    return treffer.length > 0 ? treffer[treffer.length - 1]! : null;
  }

  // --- Realtime ---

  kanalAnmelden(kanal: FakeKanal): void {
    this.kanaele.push(kanal);
  }

  kanalAbmelden(kanal: FakeKanal): void {
    const index = this.kanaele.indexOf(kanal);
    if (index >= 0) this.kanaele.splice(index, 1);
    // Presence der anderen im selben Kanal aktualisieren.
    this.presenceMelden(kanal.name, kanal);
  }

  broadcastSenden(absender: FakeKanal, nachricht: RealtimeBroadcastNachricht): void {
    for (const kanal of this.kanaele.slice()) {
      if (kanal.name !== absender.name || !kanal.istAbonniert()) continue;
      if (kanal === absender && !absender.erlaubtEigenenBroadcast()) continue;
      kanal.empfangeBroadcast(nachricht);
    }
  }

  presenceSetzen(name: string, key: string, payload: Record<string, unknown>): void {
    const zustand = this.presenceJeKanal.get(name) ?? {};
    zustand[key] = [{ ...payload, presence_ref: key }];
    this.presenceJeKanal.set(name, zustand);
    this.presenceMelden(name);
  }

  presenceEntfernen(name: string, key: string): void {
    const zustand = this.presenceJeKanal.get(name);
    if (zustand) delete zustand[key];
  }

  presenceLesen(name: string): Record<string, Zeile[]> {
    return this.presenceJeKanal.get(name) ?? {};
  }

  /** Alle abonnierten Kanaele mit diesem Namen bekommen ein neues Presence-Sync. */
  presenceMelden(name: string, ausser?: FakeKanal): void {
    for (const kanal of this.kanaele.slice()) {
      if (kanal.name !== name || kanal === ausser || !kanal.istAbonniert()) continue;
      kanal.empfangePresenceSync();
    }
  }

  // --- RPC-Funktionen wie in supabase/europa.sql ---

  rpc(fn: string, args: Record<string, unknown> | undefined, nutzerId: string | null): DbAntwort<unknown> {
    const a = args ?? {};
    if (fn === 'europa_raum_anlegen') return this.rpcRaumAnlegen(String(a.p_code ?? ''), String(a.p_name ?? ''), (a.p_land_id as string | null | undefined) ?? null, nutzerId);
    if (fn === 'europa_raum_beitreten') return this.rpcRaumBeitreten(String(a.p_code ?? ''), String(a.p_name ?? ''), (a.p_land_id as string | null | undefined) ?? null, nutzerId);
    if (fn === 'europa_raum_finden') {
      const code = String(a.p_code ?? '').trim().toUpperCase();
      const raum = this.rooms.find((r) => r.code === code);
      return {
        data: raum
          ? [{ id: raum.id, code: raum.code, host_spieler_id: raum.host_spieler_id, status: raum.status, erstellt_am: raum.erstellt_am, spielerzahl: raum.spielerzahl }]
          : [],
        error: null,
      };
    }
    return { data: null, error: { message: `Unbekannte Funktion: ${fn}`, code: 'PGRST202' } };
  }

  private fehler(code: string, message: string): DbAntwort<unknown> {
    return { data: null, error: { code, message } };
  }

  private spielerzahlAktualisieren(raumId: unknown, jetztIso: string): void {
    const raum = this.rooms.find((r) => r.id === raumId);
    if (!raum) return;
    raum.spielerzahl = this.players.filter((p) => p.raum === raumId).length;
    raum.aktualisiert_am = jetztIso;
  }

  private rpcRaumAnlegen(codeRoh: string, nameRoh: string, landId: string | null, nutzerId: string | null): DbAntwort<unknown> {
    const code = codeRoh.trim().toUpperCase();
    const name = nameRoh.trim();
    if (!nutzerId) return this.fehler('EUR07', 'Anmeldung fehlt');
    if (!/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(code)) return this.fehler('EUR06', 'Raumcode hat falsches Format');
    if (name.length < 1 || name.length > 24) return this.fehler('EUR05', 'Name ungueltig');
    if (landId !== null && !/^[a-z]{2}$/.test(landId)) return this.fehler('EUR08', 'Land ungueltig');
    if (this.rooms.some((r) => r.code === code)) return this.fehler('EUR09', 'Raumcode ist schon vergeben');

    const jetztIso = this.jetztIso();
    const raum = this.zeileAnlegen('europa_rooms', { code, spielerzahl: 0 }, jetztIso);
    const spieler = this.zeileAnlegen('europa_players', { raum: raum.id, user_id: nutzerId, name, land_id: landId }, jetztIso);
    raum.host_spieler_id = spieler.id;
    this.spielerzahlAktualisieren(raum.id, jetztIso);
    return { data: { raum: { ...raum }, spieler: { ...spieler } }, error: null };
  }

  private rpcRaumBeitreten(codeRoh: string, nameRoh: string, landId: string | null, nutzerId: string | null): DbAntwort<unknown> {
    const code = codeRoh.trim().toUpperCase();
    const name = nameRoh.trim();
    if (!nutzerId) return this.fehler('EUR07', 'Anmeldung fehlt');
    if (name.length < 1 || name.length > 24) return this.fehler('EUR05', 'Name ungueltig');
    if (landId !== null && !/^[a-z]{2}$/.test(landId)) return this.fehler('EUR08', 'Land ungueltig');

    const jetztIso = this.jetztIso();
    const raum = this.rooms.find((r) => r.code === code);
    if (!raum) return this.fehler('EUR01', 'Raum nicht gefunden');

    const vorhanden = this.players.find((p) => p.raum === raum.id && p.user_id === nutzerId);
    let spieler: Zeile;
    let neu = true;
    if (vorhanden) {
      neu = false;
      if (landId !== null && landId !== vorhanden.land_id && this.players.some((p) => p.raum === raum.id && p.land_id === landId && p.id !== vorhanden.id)) {
        return this.fehler('EUR04', 'Land ist schon belegt');
      }
      vorhanden.name = name;
      if (landId !== null) vorhanden.land_id = landId;
      vorhanden.verbunden = true;
      vorhanden.letzter_kontakt = jetztIso;
      spieler = vorhanden;
    } else {
      if (raum.status !== 'wartend') return this.fehler('EUR03', 'Raum ist nicht mehr offen');
      if (this.players.filter((p) => p.raum === raum.id).length >= 14) return this.fehler('EUR02', 'Raum ist voll');
      if (landId !== null && this.players.some((p) => p.raum === raum.id && p.land_id === landId)) {
        return this.fehler('EUR04', 'Land ist schon belegt');
      }
      spieler = this.zeileAnlegen('europa_players', { raum: raum.id, user_id: nutzerId, name, land_id: landId }, jetztIso);
    }
    this.spielerzahlAktualisieren(raum.id, jetztIso);
    return { data: { raum: { ...raum }, spieler: { ...spieler }, wiederverbunden: !neu }, error: null };
  }
}

export interface FakeClient extends EuropaSupabaseClient {
  aktuellerNutzer(): string | null;
  kanalAnzahl(): number;
  /** Nur fuer Tests: zuletzt gespeicherter Stand des Raums (Rohdaten). */
  standFuerRaum(raumId: string): Record<string, unknown> | null;
}

/** Erzeugt einen Attrappen-Client fuer einen Nutzer (oder mit fester Nutzer-ID). */
export function fakeClient(welt: FakeWelt, optionen: { userId?: string; mitGetSession?: boolean } = {}): FakeClient {
  let nutzerId: string | null = null;
  const client: FakeClient = {
    auth: {
      signInAnonymously() {
        nutzerId = optionen.userId ?? welt.neueNutzerId();
        return Promise.resolve({ data: { user: { id: nutzerId } }, error: null });
      },
      getSession() {
        return Promise.resolve({ data: { session: optionen.mitGetSession && nutzerId ? { user: { id: nutzerId } } : null }, error: null });
      },
    },
    from(tabelle: string) {
      return new FakeAbfrage(welt, tabelle);
    },
    rpc(fn: string, args?: Record<string, unknown>) {
      return Promise.resolve(welt.rpc(fn, args, nutzerId));
    },
    channel(name: string, options?: { config?: Record<string, unknown> }) {
      return new FakeKanal(welt, name, options as never);
    },
    removeChannel(kanal: RealtimeKanal) {
      const index = welt.kanaele.indexOf(kanal as FakeKanal);
      if (index >= 0) welt.kanaele.splice(index, 1);
      return Promise.resolve('ok');
    },
    aktuellerNutzer: () => nutzerId,
    kanalAnzahl: () => welt.kanaele.length,
    standFuerRaum: (raumId: string) => welt.letzterStandFuerRaum(raumId),
  };
  return client;
}
