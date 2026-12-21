// Mehrspieler-Sitzung fuer "Europa-Krone" (ohne UI).
//
// Aufgabe:
// - Raum anlegen oder beitreten (ueber src/europa/net/roomClient.ts).
// - Host-Autoritaet: nur der Host rechnet stepTick mit fester Schrittweite
//   (tickMs, Standard 1000 ms) und speichert den Stand (Version +1).
// - Gaeste senden nur Befehle und uebernehmen den Stand des Hosts.
// - Host-Wechsel nach 15 s ohne Lebenszeichen (Logik aus hostLock.ts).
// - Reconnect behaelt die Spieler-ID und laedt den Stand neu.
// - Befehle werden je Runde nur einmal angewendet; alte Befehle nicht erneut.
// - KI-Laender (Laender ohne menschlichen Spieler) laufen auf dem Host ueber
//   die vorhandene KI aus src/europa/game/ai.ts (nur importiert, nicht geaendert).

import { getCountry } from '../data/countries.ts';
import { runAiTurn } from '../game/ai.ts';
import { buildGameSetup } from '../game/setup.ts';
import {
  applyCommand,
  createGame,
  deserializeGame,
  stepTick,
} from '../core/state.ts';
import type { Command, GameState, NationState, PlayerSetup } from '../core/types.ts';
import {
  HOST_HERZSCHLAG_MS,
  HOST_TIMEOUT_MS,
  hostUebernahmePruefen,
  type HostSpielerSicht,
} from '../net/hostLock.ts';
import { raumLinkBauen } from '../net/raumcode.ts';
import { createRoomClient, type RoomClient } from '../net/roomClient.ts';
import {
  NetzFehler,
  type Befehl,
  type BefehlDaten,
  type NetzEreignis,
  type Spieler,
  type Spielstand,
  type VerbindungsStatus,
} from '../net/types.ts';
import { lobbyStatusSetzen, spielerInfosBauen } from './lobby.ts';
import type {
  BefehlEingabe,
  FehlerHandler,
  MehrspielerOptionen,
  MehrspielerSession,
  MehrspielerStand,
  SpielerHandler,
  SpielerInfo,
  StandHandler,
} from './typen.ts';

const STANDARD_TICK_MS = 1000;

/** Platzhalter-Spieler-ID, mit der die KI menschliche Nationen ueberspringt. */
const KI_SPERRE = '__ki_mensch_sperre__';

function kiSpielerId(countryId: string): string {
  return `ai-${countryId.toLowerCase()}`;
}

const HUELLE_FORMAT = 'europa-krone-mp-v1';

function stromAus(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

async function sammleBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const leser = stream.getReader();
  const teile: Uint8Array[] = [];
  let gesamt = 0;
  for (;;) {
    const { done, value } = await leser.read();
    if (done) break;
    if (value) {
      teile.push(value);
      gesamt += value.length;
    }
  }
  const ergebnis = new Uint8Array(gesamt);
  let pos = 0;
  for (const teil of teile) {
    ergebnis.set(teil, pos);
    pos += teil.length;
  }
  return ergebnis;
}

function bytesZuBase64(bytes: Uint8Array): string {
  let roh = '';
  const schritt = 0x8000;
  for (let i = 0; i < bytes.length; i += schritt) {
    roh += String.fromCharCode(...bytes.subarray(i, i + schritt));
  }
  return btoa(roh);
}

function base64ZuBytes(text: string): Uint8Array {
  const roh = atob(text);
  const bytes = new Uint8Array(roh.length);
  for (let i = 0; i < roh.length; i += 1) bytes[i] = roh.charCodeAt(i);
  return bytes;
}

/**
 * Der Spielstand (47 Laender, 317 Staedte) ist als JSON groesser als die
 * 256-KB-Grenze der Tabelle europa_saves. Deshalb wird er vor dem Speichern
 * gzip-komprimiert und als Base64 in ein jsonb-Objekt gelegt. Das Schema bleibt
 * unveraendert; kleine oder fremde Staende werden weiter im Klartext gelesen.
 */
async function standVerpacken(state: GameState): Promise<Record<string, unknown>> {
  const json = JSON.stringify(state);
  if (typeof CompressionStream === 'undefined') {
    return JSON.parse(json) as Record<string, unknown>;
  }
  const strom = stromAus(new TextEncoder().encode(json)).pipeThrough(
    new CompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>,
  );
  const gepackt = await sammleBytes(strom);
  return { format: HUELLE_FORMAT, komprimierung: 'gzip-base64', daten: bytesZuBase64(gepackt) };
}

async function standEntpacken(roh: Record<string, unknown>): Promise<GameState> {
  if (
    roh.format === HUELLE_FORMAT &&
    roh.komprimierung === 'gzip-base64' &&
    typeof roh.daten === 'string'
  ) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Dieser Browser kann den komprimierten Spielstand nicht lesen.');
    }
    const strom = stromAus(base64ZuBytes(roh.daten)).pipeThrough(
      new DecompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>,
    );
    const bytes = await sammleBytes(strom);
    return deserializeGame(new TextDecoder().decode(bytes));
  }
  return deserializeGame(JSON.stringify(roh));
}

/** Baut den Start-Spielstand: alle 47 Laender, Menschen aus dem Raum, Rest KI. */
function spielErzeugen(humans: readonly Spieler[], fallbackLand: string): GameState {
  const basisLand =
    humans
      .map((p) => (p.landId ? p.landId.toUpperCase() : ''))
      .find((id) => id.length === 2 && getCountry(id) !== undefined) ??
    fallbackLand.toUpperCase();
  const basis = buildGameSetup(basisLand);
  const nachLand = new Map<string, Spieler>();
  for (const mensch of humans) {
    if (mensch.landId) nachLand.set(mensch.landId.toUpperCase(), mensch);
  }
  const spieler: PlayerSetup[] = basis.countries.map((country) => {
    const mensch = nachLand.get(country.id.toUpperCase());
    if (mensch) {
      return { id: mensch.id, name: mensch.name, kind: 'human', countryId: country.id };
    }
    return {
      id: kiSpielerId(country.id),
      name: `${country.name} (KI)`,
      kind: 'ai',
      countryId: country.id,
    };
  });
  return createGame({ countries: basis.countries, players: spieler });
}

/**
 * Nimmt einen spaet beigetretenen Menschen in den laufenden Spielstand auf.
 * Das KI-Land wird zum Menschen-Land (gleiche Nation, gleiche Staedte).
 */
function spielerInSpielAufnehmen(state: GameState, spieler: Spieler): boolean {
  if (state.players[spieler.id]) return false;
  const land = spieler.landId ? spieler.landId.toUpperCase() : '';
  if (!land) return false;
  const nation = state.nations[land];
  if (!nation) return false;
  const bisher = state.players[nation.playerId];
  if (bisher && bisher.kind === 'human') return false;
  delete state.players[nation.playerId];
  delete state.playerNation[nation.playerId];
  state.players[spieler.id] = { id: spieler.id, name: spieler.name, kind: 'human', nationId: land };
  state.playerNation[spieler.id] = land;
  nation.playerId = spieler.id;
  return true;
}

/**
 * KI-Zuege nur fuer KI-Laender.
 * game/ai.ts fuehrt runAiTurn(state, eineMenschNation) fuer ALLE anderen Nationen
 * aus. Damit mehrere Menschen im Raum nicht von der KI gespielt werden, bekommen
 * die menschlichen Nationen fuer die Dauer des Zuges eine Spieler-ID, die nicht
 * im Spielstand vorkommt; applyCommand lehnt sie dann ab. Die Nation bleibt aktiv,
 * damit die KI sie weiter als Ziel kennt. Danach wird alles zurueckgesetzt.
 */
function kiZuegeAusfuehren(state: GameState): void {
  const gesichert: Array<{ nation: NationState; playerId: string }> = [];
  for (const nation of Object.values(state.nations)) {
    const player = state.players[nation.playerId];
    if (player && player.kind === 'human') {
      gesichert.push({ nation, playerId: nation.playerId });
      nation.playerId = KI_SPERRE;
    }
  }
  try {
    runAiTurn(state, '');
  } finally {
    for (const eintrag of gesichert) eintrag.nation.playerId = eintrag.playerId;
  }
}

function befehlDatenAus(eingabe: BefehlEingabe): { typ: string; daten: Record<string, unknown> } {
  if (!eingabe || typeof eingabe !== 'object' || Array.isArray(eingabe)) {
    throw new NetzFehler('BEFEHL_UNGUELTIG', 'kein Objekt');
  }
  const alsNetz = eingabe as BefehlDaten;
  if (typeof alsNetz.typ === 'string') {
    const { typ, ...daten } = alsNetz;
    return { typ, daten };
  }
  const alsSpiel = eingabe as Command & Record<string, unknown>;
  if (typeof alsSpiel.type === 'string') {
    const { type, ...daten } = alsSpiel;
    return { typ: type, daten };
  }
  throw new NetzFehler('BEFEHL_UNGUELTIG', 'typ');
}

function kernBefehlAus(befehl: Befehl): Command {
  return { ...befehl.daten, type: befehl.typ } as unknown as Command;
}

class MehrspielerSessionImpl implements MehrspielerSession {
  private readonly client: MehrspielerOptionen['client'];
  private readonly room: RoomClient;
  private readonly jetzt: () => number;
  private readonly tickMs: number;
  private readonly herzschlagMs: number;
  private readonly hostTimeoutMs: number;
  private readonly taktAutomatisch: boolean;
  private readonly spielerName: string;
  private readonly startLand: string;
  private readonly startCode?: string;
  private spielId = '';

  private raumIdWert = '';
  private raumCodeWert = '';
  private eigenerSpieler: Spieler | null = null;
  private hostSpielerId: string | null = null;
  private spieler: Spieler[] = [];
  private spielerInfos: SpielerInfo[] = [];
  private stand: MehrspielerStand | null = null;
  private verbindung: VerbindungsStatus = 'online';

  private gestartet = false;
  private beendet = false;
  private tickLaeuft = false;
  private reconnectLaeuft = false;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private wartungTimer: ReturnType<typeof setInterval> | null = null;
  private readonly gesehen = new Set<string>();
  private readonly abmelder: Array<() => void> = [];

  private readonly standListener = new Set<StandHandler>();
  private readonly spielerListener = new Set<SpielerHandler>();
  private readonly fehlerListener = new Set<FehlerHandler>();

  constructor(optionen: MehrspielerOptionen) {
    this.client = optionen.client;
    this.jetzt = optionen.jetzt ?? (() => Date.now());
    this.tickMs = optionen.tickMs && optionen.tickMs > 0 ? optionen.tickMs : STANDARD_TICK_MS;
    this.herzschlagMs = optionen.herzschlagMs && optionen.herzschlagMs > 0 ? optionen.herzschlagMs : HOST_HERZSCHLAG_MS;
    this.hostTimeoutMs = optionen.hostTimeoutMs ?? HOST_TIMEOUT_MS;
    this.taktAutomatisch = optionen.taktAutomatisch !== false;
    this.spielerName = optionen.spielerName;
    this.startLand = String(optionen.landId ?? '').trim().toLowerCase();
    this.startCode = optionen.raumcode ? String(optionen.raumcode).trim() : undefined;
    this.room = createRoomClient({
      client: optionen.client,
      jetzt: this.jetzt,
      zufall: optionen.zufall,
      hostTimeoutMs: this.hostTimeoutMs,
      netzStatusQuelle: optionen.netzStatusQuelle,
    });
  }

  // --- Aufbau ---------------------------------------------------------------

  async initialisieren(): Promise<void> {
    let beitritt;
    if (this.startCode) {
      beitritt = await this.room.raumBeitreten({
        code: this.startCode,
        name: this.spielerName,
        landId: this.startLand,
      });
    } else {
      beitritt = await this.room.raumAnlegen({ name: this.spielerName, landId: this.startLand });
    }
    this.raumIdWert = beitritt.raum.id;
    this.raumCodeWert = beitritt.raum.code;
    this.eigenerSpieler = beitritt.spieler;
    this.hostSpielerId = beitritt.raum.hostSpielerId;
    this.spielId = `spiel-${beitritt.raum.code}`;

    this.abmelder.push(this.room.aufEreignis((ereignis) => this.ereignisBehandeln(ereignis)));
    await this.aktualisiereSpielerListe();
    // Schon vorhandenen Stand laden (Wiederverbindung / spaeter Beitritt).
    if (this.istHost()) {
      const geladen = await this.room.spielstandLaden(this.raumIdWert);
      if (geladen) await this.standUebernehmen(geladen);
    } else {
      await this.standLaden();
    }
  }

  // --- Oeffentliche Abfragen -------------------------------------------------

  raumcode(): string {
    return this.raumCodeWert;
  }

  raumId(): string {
    return this.raumIdWert;
  }

  spielerId(): string {
    return this.eigenerSpieler?.id ?? '';
  }

  meinLand(): string {
    return this.eigenerSpieler?.landId ?? this.startLand;
  }

  spielerListe(): SpielerInfo[] {
    return this.spielerInfos.map((p) => ({ ...p }));
  }

  istHost(): boolean {
    return this.hostSpielerId !== null && this.hostSpielerId === this.eigenerSpieler?.id;
  }

  aktuellerStand(): MehrspielerStand | null {
    return this.stand;
  }

  verbindungsStatus(): VerbindungsStatus {
    return this.verbindung;
  }

  raumLink(): string {
    return raumLinkBauen(this.raumCodeWert);
  }

  // --- Zuhoerer --------------------------------------------------------------

  aufStand(handler: StandHandler): () => void {
    this.standListener.add(handler);
    return () => this.standListener.delete(handler);
  }

  aufSpieler(handler: SpielerHandler): () => void {
    this.spielerListener.add(handler);
    return () => this.spielerListener.delete(handler);
  }

  aufFehler(handler: FehlerHandler): () => void {
    this.fehlerListener.add(handler);
    return () => this.fehlerListener.delete(handler);
  }

  // --- Lebenszyklus ----------------------------------------------------------

  async starte(): Promise<void> {
    if (this.gestartet || this.beendet) return;
    this.gestartet = true;

    this.abmelder.push(
      this.room.verbindungUeberwachen((status) => this.verbindungGeaendert(status)),
    );

    await this.aktualisiereSpielerListe();
    if (this.istHost()) {
      await this.hostRolleUebernehmen();
    } else {
      await this.standLaden();
      this.wartungTimerStarten();
    }
  }

  async beende(): Promise<void> {
    if (this.beendet) return;
    this.beendet = true;
    this.timerStoppen();
    for (const abmelden of this.abmelder.splice(0)) {
      try {
        abmelden();
      } catch {
        // egal
      }
    }
    try {
      await this.room.raumVerlassen();
    } catch (fehler) {
      this.fehlerMelden(fehler);
    }
  }

  async spielStarten(): Promise<void> {
    if (!this.istHost()) throw new NetzFehler('NICHT_HOST');
    await lobbyStatusSetzen(this.client, this.raumIdWert, 'laeuft');
  }

  // --- Befehle ---------------------------------------------------------------

  async befehlSenden(befehl: BefehlEingabe): Promise<Befehl> {
    if (!this.eigenerSpieler) throw new NetzFehler('NICHT_IM_RAUM');
    const { typ, daten } = befehlDatenAus(befehl);
    const runde = this.stand?.tick ?? 0;
    return this.room.befehlSenden({
      raumId: this.raumIdWert,
      spielerId: this.eigenerSpieler.id,
      runde,
      spielId: this.spielId,
      befehl: { typ, ...daten },
    });
  }

  // --- Host-Takt -------------------------------------------------------------

  async tickJetzt(): Promise<void> {
    if (this.beendet || !this.gestartet || !this.istHost() || this.tickLaeuft) return;
    this.tickLaeuft = true;
    try {
      if (!this.stand) await this.hostStandVorbereiten();
      if (!this.stand || !this.istHost()) return;

      await this.aktualisiereSpielerListe();
      const state = this.stand.spielstand;
      for (const mensch of this.spieler) {
        if (!mensch.istKi) spielerInSpielAufnehmen(state, mensch);
      }

      await this.befehleAnwenden();
      stepTick(state);
      kiZuegeAusfuehren(state);
      await this.standSpeichern();
    } catch (fehler) {
      this.fehlerMelden(fehler);
    } finally {
      this.tickLaeuft = false;
    }
  }

  private async hostStandVorbereiten(): Promise<void> {
    const geladen = await this.room.spielstandLaden(this.raumIdWert);
    if (geladen) {
      await this.standUebernehmen(geladen);
      return;
    }
    if (this.spieler.length === 0) await this.aktualisiereSpielerListe();
    const state = spielErzeugen(this.spieler, this.startLand);
    try {
      const paket = await standVerpacken(state);
      const ergebnis = await this.room.spielstandSpeichern(this.raumIdWert, paket, 0);
      this.stand = {
        raumId: this.raumIdWert,
        raumCode: this.raumCodeWert,
        version: ergebnis.version,
        tick: state.tick,
        spielstand: state,
        hostSpielerId: this.hostSpielerId,
        aktualisiertAm: ergebnis.aktualisiertAm,
      };
      this.standMelden();
    } catch (fehler) {
      if (fehler instanceof NetzFehler && fehler.code === 'VERSION_KONFLIKT') {
        await this.standLaden();
        return;
      }
      throw fehler;
    }
  }

  private async standSpeichern(): Promise<void> {
    if (!this.stand) return;
    const state = this.stand.spielstand;
    const version = this.stand.version;
    try {
      const paket = await standVerpacken(state);
      const ergebnis = await this.room.spielstandSpeichern(this.raumIdWert, paket, version);
      this.stand = {
        ...this.stand,
        version: ergebnis.version,
        tick: state.tick,
        aktualisiertAm: ergebnis.aktualisiertAm,
        hostSpielerId: this.hostSpielerId,
      };
      this.standMelden();
    } catch (fehler) {
      if (fehler instanceof NetzFehler) {
        if (fehler.code === 'VERSION_KONFLIKT') {
          await this.standLaden();
          return;
        }
        if (fehler.code === 'NICHT_HOST') {
          this.hostRolleVerlieren();
          return;
        }
      }
      throw fehler;
    }
  }

  private befehlSchluessel(befehl: Befehl): string {
    if (befehl.id !== null && befehl.id !== undefined) return `id:${befehl.id}`;
    return `sig:${befehl.spielerId}|${befehl.runde}|${befehl.typ}|${JSON.stringify(befehl.daten)}|${befehl.erstelltAm}`;
  }

  private async befehleAnwenden(): Promise<void> {
    if (!this.stand) return;
    const state = this.stand.spielstand;
    const runde = state.tick;
    const befehle = await this.room.befehleAbRunde(this.raumIdWert, runde, this.spielId);
    const menschenIds = new Set(this.spieler.filter((p) => !p.istKi).map((p) => p.id));
    for (const befehl of befehle) {
      const schluessel = this.befehlSchluessel(befehl);
      if (this.gesehen.has(schluessel)) continue;
      if (befehl.runde > runde) continue; // Befehl fuer eine spaetere Runde: spaeter holen
      this.gesehen.add(schluessel);
      if (befehl.runde < runde) continue; // alte Runde: nicht mehr ausfuehren
      if (!menschenIds.has(befehl.spielerId)) continue;
      applyCommand(state, befehl.spielerId, kernBefehlAus(befehl));
    }
  }

  // --- Host-Rolle ------------------------------------------------------------

  private async hostRolleUebernehmen(): Promise<void> {
    if (this.beendet || !this.eigenerSpieler) return;
    this.hostSpielerId = this.eigenerSpieler.id;
    this.hostTimerStoppen();
    this.gesehen.clear();
    this.spielerInfosMelden();

    await this.aktualisiereSpielerListe();
    const geladen = await this.room.spielstandLaden(this.raumIdWert);
    if (geladen) {
      await this.standUebernehmen(geladen);
      for (const mensch of this.spieler) {
        if (!mensch.istKi) spielerInSpielAufnehmen(this.stand!.spielstand, mensch);
      }
    } else {
      await this.hostStandVorbereiten();
    }
    this.tickTimerStarten();
    this.wartungTimerStarten();
  }

  private hostRolleVerlieren(): void {
    this.hostTimerStoppen();
    if (this.hostSpielerId === this.eigenerSpieler?.id) this.hostSpielerId = null;
    this.spielerInfosMelden();
  }

  private async hostWechselPruefen(): Promise<void> {
    if (this.beendet || !this.eigenerSpieler || this.istHost()) return;
    if (this.spieler.length === 0) return;
    const sicht: HostSpielerSicht[] = this.spieler.map((p) => ({
      id: p.id,
      verbunden: p.verbunden,
      istKi: p.istKi,
      beigetretenAm: p.beigetretenAm,
      letzterKontakt: p.letzterKontakt,
      name: p.name,
    }));
    const aktuellerHostId = this.hostSpielerId ?? this.room.raum?.hostSpielerId ?? null;
    const pruefung = hostUebernahmePruefen({
      spieler: sicht,
      aktuellerHostId,
      ichId: this.eigenerSpieler.id,
      jetzt: this.jetzt(),
      timeoutMs: this.hostTimeoutMs,
    });
    if (!pruefung.uebernehmen) return;

    const ergebnis = await this.room.hostWechselVorschlagen();
    if (ergebnis.erfolgreich && ergebnis.neuerHostId === this.eigenerSpieler.id) {
      await this.hostRolleUebernehmen();
      return;
    }
    if (!ergebnis.erfolgreich && ergebnis.grund === 'host_aktiv' && ergebnis.bisherigerHostId) {
      this.hostSpielerId = ergebnis.bisherigerHostId;
      this.spielerInfosMelden();
    }
  }

  // --- Stand und Spielerliste ------------------------------------------------

  private async standUebernehmen(geladen: Spielstand): Promise<void> {
    const state = await standEntpacken(geladen.spielstand);
    this.stand = {
      raumId: this.raumIdWert,
      raumCode: this.raumCodeWert,
      version: geladen.version,
      tick: state.tick,
      spielstand: state,
      hostSpielerId: this.hostSpielerId,
      aktualisiertAm: geladen.aktualisiertAm,
    };
    this.standMelden();
  }

  private async standLaden(auchGleicheVersion = false): Promise<void> {
    const geladen = await this.room.spielstandLaden(this.raumIdWert);
    if (!geladen) return;
    if (!auchGleicheVersion && this.stand && geladen.version <= this.stand.version) return;
    await this.standUebernehmen(geladen);
  }

  private async aktualisiereSpielerListe(): Promise<void> {
    const liste = await this.room.spielerListe(this.raumIdWert);
    this.spieler = liste;
    const eigen = liste.find((p) => p.id === this.eigenerSpieler?.id);
    if (eigen) this.eigenerSpieler = eigen;
    if (!this.hostSpielerId) {
      this.hostSpielerId = this.room.raum?.hostSpielerId ?? null;
    }
    this.spielerInfosMelden();
  }

  private spielerInfosMelden(): void {
    const infos = spielerInfosBauen(
      this.spieler,
      this.eigenerSpieler?.id ?? null,
      this.hostSpielerId,
    );
    if (JSON.stringify(infos) === JSON.stringify(this.spielerInfos)) return;
    this.spielerInfos = infos;
    for (const handler of Array.from(this.spielerListener)) {
      try {
        handler(infos.map((p) => ({ ...p })));
      } catch {
        // Ein kaputter Zuhoerer stoert den Ablauf nicht.
      }
    }
  }

  private standMelden(): void {
    if (!this.stand) return;
    for (const handler of Array.from(this.standListener)) {
      try {
        handler(this.stand);
      } catch {
        // Ein kaputter Zuhoerer stoert den Ablauf nicht.
      }
    }
  }

  // --- Ereignisse, Verbindung, Reconnect ------------------------------------

  private ereignisBehandeln(ereignis: NetzEreignis): void {
    if (this.beendet) return;
    if (ereignis.art === 'stand') {
      if (!this.istHost()) {
        void this.standLaden().catch((fehler) => this.fehlerMelden(fehler));
      }
      return;
    }
    if (ereignis.art === 'host') {
      this.hostSpielerId = ereignis.hostSpielerId;
      this.spielerInfosMelden();
      if (this.istHost() && this.gestartet) {
        void this.hostRolleUebernehmen().catch((fehler) => this.fehlerMelden(fehler));
      } else if (!this.istHost()) {
        this.hostTimerStoppen();
      }
      return;
    }
    if (ereignis.art === 'spieler') {
      void this.aktualisiereSpielerListe().catch((fehler) => this.fehlerMelden(fehler));
    }
  }

  private verbindungGeaendert(status: VerbindungsStatus): void {
    if (this.beendet) return;
    const vorher = this.verbindung;
    this.verbindung = status;
    if (status === 'offline') {
      this.timerStoppen();
    } else if (status === 'online' && vorher === 'offline') {
      void this.reconnectAusfuehren();
    }
  }

  private async reconnectAusfuehren(): Promise<void> {
    if (this.beendet || !this.gestartet || this.reconnectLaeuft) return;
    this.reconnectLaeuft = true;
    try {
      const ergebnis = await this.room.neuVerbinden();
      this.eigenerSpieler = ergebnis.spieler;
      if (this.room.raum) {
        this.raumIdWert = this.room.raum.id;
        this.raumCodeWert = this.room.raum.code;
        this.hostSpielerId = this.room.raum.hostSpielerId;
      }
      this.verbindung = 'online';
      if (ergebnis.spielstand) await this.standUebernehmen(ergebnis.spielstand);
      else await this.standLaden(true);
      await this.aktualisiereSpielerListe();
      if (this.istHost()) {
        this.hostTimerStoppen();
        this.tickTimerStarten();
        this.wartungTimerStarten();
      } else {
        this.wartungTimerStarten();
        await this.standLaden();
      }
    } catch (fehler) {
      this.fehlerMelden(fehler);
    } finally {
      this.reconnectLaeuft = false;
    }
  }

  // --- Wartung (Herzschlag, Host-Wechsel, Stand-Abgleich) --------------------

  async wartungJetzt(): Promise<void> {
    if (this.beendet || !this.gestartet) return;
    if (this.verbindung === 'offline' || this.room.verbindungsStatus === 'offline') {
      await this.reconnectAusfuehren();
      return;
    }
    try {
      await this.room.herzschlag();
    } catch (fehler) {
      this.fehlerMelden(fehler);
      await this.reconnectAusfuehren();
      return;
    }
    try {
      await this.aktualisiereSpielerListe();
      if (this.istHost()) {
        const nochHost = await this.room.hostPruefen();
        if (!nochHost) this.hostRolleVerlieren();
      } else {
        await this.standLaden();
        await this.hostWechselPruefen();
      }
    } catch (fehler) {
      this.fehlerMelden(fehler);
    }
  }

  // --- Timer ----------------------------------------------------------------

  private tickTimerStarten(): void {
    if (!this.taktAutomatisch || this.tickTimer) return;
    this.tickTimer = setInterval(() => {
      void this.tickJetzt();
    }, this.tickMs);
  }

  private wartungTimerStarten(): void {
    if (!this.taktAutomatisch || this.wartungTimer) return;
    this.wartungTimer = setInterval(() => {
      void this.wartungJetzt();
    }, this.herzschlagMs);
  }

  private hostTimerStoppen(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private timerStoppen(): void {
    this.hostTimerStoppen();
    if (this.wartungTimer) {
      clearInterval(this.wartungTimer);
      this.wartungTimer = null;
    }
  }

  private fehlerMelden(fehler: unknown): void {
    const error = fehler instanceof Error ? fehler : new Error(String(fehler));
    for (const handler of Array.from(this.fehlerListener)) {
      try {
        handler(error);
      } catch {
        // egal
      }
    }
  }
}

/** Erzeugt eine Mehrspieler-Sitzung: ohne raumcode neuer Raum, mit raumcode Beitritt. */
export async function erstelleMehrspielerSession(
  optionen: MehrspielerOptionen,
): Promise<MehrspielerSession> {
  const session = new MehrspielerSessionImpl(optionen);
  await session.initialisieren();
  return session;
}
