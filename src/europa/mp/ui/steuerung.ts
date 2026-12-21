// Ablaufsteuerung der Mehrspieler-Oberflaeche (ohne DOM).
// Formular -> Lobby -> Raum. Haelt die Sitzung, hoert auf Stand/Spieler/Fehler
// und gibt der Anzeige einen schnappschussfaehigen Zustand.

import { lobbyRaumFinden } from '../lobby.ts';
import { erstelleMehrspielerSession } from '../session.ts';
import type {
  BefehlEingabe,
  MehrspielerOptionen,
  MehrspielerSession,
  MehrspielerStand,
  SpielerInfo,
} from '../typen.ts';
import { raumcodeAusLink } from '../../net/raumcode.ts';
import type { EuropaSupabaseClient, RaumStatus, VerbindungsStatus } from '../../net/types.ts';
import {
  mpFehlerText,
  mpGespeichertLesen,
  mpGespeichertSchreiben,
  mpLandPruefen,
  mpLinkVoll,
  mpNamePruefen,
  mpRaumcodePruefen,
  type MpSpeicher,
} from './helfer.ts';

export type MpAnsicht = 'aus' | 'formular' | 'lobby' | 'raum';

export interface MpZustand {
  ansicht: MpAnsicht;
  konfiguriert: boolean;
  konfigMeldung: string | null;
  name: string;
  land: string;
  raumcodeEingabe: string;
  beschaeftigt: boolean;
  fehler: string | null;
  hinweis: string | null;
  code: string | null;
  link: string | null;
  status: RaumStatus | null;
  binHost: boolean;
  ichId: string;
  meinLand: string;
  spieler: SpielerInfo[];
  verbindung: VerbindungsStatus;
  stand: MehrspielerStand | null;
}

export interface MpSteuerungOptionen {
  client?: EuropaSupabaseClient | null;
  konfigMeldung?: string | null;
  erstelleSession?: (optionen: MehrspielerOptionen) => Promise<MehrspielerSession>;
  /** Zusatzoptionen fuer die Sitzung (z. B. taktAutomatisch: false in Tests). */
  sessionExtra?: Partial<MehrspielerOptionen>;
  speicher?: MpSpeicher | null;
  jetzt?: () => number;
  zufall?: () => number;
  /** Abstand fuer Status-Abgleich in ms; 0 schaltet den Takt ab (Tests). */
  intervallMs?: number;
  basisUrl?: () => string | undefined;
  /** Wird gerufen, wenn ein Raum betreten (Code) oder verlassen (null) wird. */
  onRaumcode?: (code: string | null) => void;
}

export interface MpSteuerung {
  zustand(): MpZustand;
  aufZustand(handler: (zustand: MpZustand) => void): () => void;
  formularOeffnen(): void;
  schliessen(): Promise<void>;
  nameSetzen(name: string): void;
  landSetzen(land: string): void;
  raumcodeEingabeSetzen(code: string): void;
  hinweisSetzen(text: string | null): void;
  raumAnlegen(): Promise<void>;
  raumBeitreten(): Promise<void>;
  /** Oeffnet einen Raum-Link (#/raum/CODE): direkt beitreten oder Formular mit Code zeigen. */
  oeffneRaumLink(link: string): Promise<void>;
  /** Prueft den Start-Hash der Seite. */
  starteMitHash(hash: string): Promise<void>;
  spielStarten(): Promise<void>;
  verlassen(): Promise<void>;
  befehlSenden(befehl: BefehlEingabe): Promise<boolean>;
  reconnect(): Promise<void>;
  /** Liest Verbindung, Spielerliste, Host-Flag, Stand und Raumstatus neu. */
  aktualisiere(): Promise<void>;
}

const STANDARD_INTERVALL_MS = 2500;

class SteuerungImpl implements MpSteuerung {
  private readonly client: EuropaSupabaseClient | null;
  private readonly erstelleSession: (optionen: MehrspielerOptionen) => Promise<MehrspielerSession>;
  private readonly sessionExtra: Partial<MehrspielerOptionen>;
  private readonly speicher: MpSpeicher | null;
  private readonly jetzt?: () => number;
  private readonly zufall?: () => number;
  private readonly intervallMs: number;
  private readonly basisUrl?: () => string | undefined;
  private readonly onRaumcode?: (code: string | null) => void;

  private z: MpZustand;
  private readonly listener = new Set<(zustand: MpZustand) => void>();
  private session: MehrspielerSession | null = null;
  private abmelder: Array<() => void> = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private taktLaeuft = false;

  constructor(optionen: MpSteuerungOptionen) {
    this.client = optionen.client ?? null;
    this.erstelleSession = optionen.erstelleSession ?? erstelleMehrspielerSession;
    this.sessionExtra = optionen.sessionExtra ?? {};
    this.speicher = optionen.speicher ?? null;
    this.jetzt = optionen.jetzt;
    this.zufall = optionen.zufall;
    this.intervallMs = optionen.intervallMs ?? STANDARD_INTERVALL_MS;
    this.basisUrl = optionen.basisUrl;
    this.onRaumcode = optionen.onRaumcode;

    const gespeichert = mpGespeichertLesen(this.speicher);
    const konfiguriert = this.client !== null;
    this.z = {
      ansicht: 'aus',
      konfiguriert,
      konfigMeldung: konfiguriert ? null : optionen.konfigMeldung ?? 'Mehrspieler ist gerade nicht verfügbar.',
      name: gespeichert.name,
      land: mpLandPruefen(gespeichert.land).ok ? gespeichert.land : 'de',
      raumcodeEingabe: '',
      beschaeftigt: false,
      fehler: null,
      hinweis: null,
      code: null,
      link: null,
      status: null,
      binHost: false,
      ichId: '',
      meinLand: '',
      spieler: [],
      verbindung: 'offline',
      stand: null,
    };
  }

  // --- Zustand ---------------------------------------------------------------

  zustand(): MpZustand {
    return { ...this.z, spieler: this.z.spieler.map((p) => ({ ...p })) };
  }

  aufZustand(handler: (zustand: MpZustand) => void): () => void {
    this.listener.add(handler);
    return () => this.listener.delete(handler);
  }

  private aendern(patch: Partial<MpZustand>): void {
    this.z = { ...this.z, ...patch };
    for (const handler of Array.from(this.listener)) {
      try {
        handler(this.zustand());
      } catch {
        // Ein kaputter Zuhoerer stoert den Ablauf nicht.
      }
    }
  }

  private fehlerSetzen(text: string | null, extra: Partial<MpZustand> = {}): void {
    this.aendern({ ...extra, fehler: text, beschaeftigt: false });
  }

  // --- Formular --------------------------------------------------------------

  formularOeffnen(): void {
    if (!this.z.konfiguriert) {
      this.fehlerSetzen(this.z.konfigMeldung ?? 'Mehrspieler ist gerade nicht verfügbar.');
      return;
    }
    this.aendern({ ansicht: 'formular', fehler: null, hinweis: null });
  }

  async schliessen(): Promise<void> {
    await this.trennen();
    this.aendern({
      ansicht: 'aus',
      code: null,
      link: null,
      status: null,
      spieler: [],
      stand: null,
      beschaeftigt: false,
      fehler: null,
      hinweis: null,
    });
    this.onRaumcode?.(null);
  }

  nameSetzen(name: string): void {
    this.aendern({ name: name.slice(0, 24), fehler: null });
  }

  landSetzen(land: string): void {
    this.aendern({ land: land.toLowerCase(), fehler: null });
  }

  raumcodeEingabeSetzen(code: string): void {
    this.aendern({ raumcodeEingabe: code.toUpperCase(), fehler: null });
  }

  hinweisSetzen(text: string | null): void {
    this.aendern({ hinweis: text });
  }

  // --- Raum anlegen / beitreten ----------------------------------------------

  async raumAnlegen(): Promise<void> {
    if (this.z.beschaeftigt) return;
    if (!this.konfiguriertPruefen()) return;
    const name = mpNamePruefen(this.z.name);
    if (!name.ok) return this.fehlerSetzen(name.meldung);
    const land = mpLandPruefen(this.z.land);
    if (!land.ok) return this.fehlerSetzen(land.meldung);
    this.aendern({ beschaeftigt: true, fehler: null, hinweis: null });
    await this.verbinde(name.wert, land.wert, undefined);
  }

  async raumBeitreten(): Promise<void> {
    if (this.z.beschaeftigt) return;
    if (!this.konfiguriertPruefen()) return;
    const code = mpRaumcodePruefen(this.z.raumcodeEingabe);
    if (!code) {
      return this.fehlerSetzen('Der Raumcode ist ungültig. Er hat 6 Zeichen, z. B. ABC234.');
    }
    const name = mpNamePruefen(this.z.name);
    if (!name.ok) return this.fehlerSetzen(name.meldung);
    const land = mpLandPruefen(this.z.land);
    if (!land.ok) return this.fehlerSetzen(land.meldung);
    this.aendern({ raumcodeEingabe: code, beschaeftigt: true, fehler: null, hinweis: null });
    await this.verbinde(name.wert, land.wert, code);
  }

  async oeffneRaumLink(link: string): Promise<void> {
    const code = raumcodeAusLink(link);
    if (!code) return;
    if (this.session && this.z.code === code && (this.z.ansicht === 'lobby' || this.z.ansicht === 'raum')) {
      return;
    }
    if (this.z.ansicht !== 'aus') await this.trennen();
    if (!this.konfiguriertPruefen()) return;

    const gespeichert = mpGespeichertLesen(this.speicher);
    const name = mpNamePruefen(gespeichert.name);
    const land = mpLandPruefen(gespeichert.land);
    this.aendern({
      raumcodeEingabe: code,
      code: null,
      link: null,
      status: null,
      spieler: [],
      stand: null,
      fehler: null,
      hinweis: null,
    });
    if (name.ok && land.ok) {
      this.aendern({ beschaeftigt: true, ansicht: 'lobby' });
      await this.verbinde(name.wert, land.wert, code);
      return;
    }
    this.aendern({
      ansicht: 'formular',
      beschaeftigt: false,
      hinweis: 'Du bist über einen Raum-Link da. Gib Name und Land ein und tritt bei.',
    });
  }

  async starteMitHash(hash: string): Promise<void> {
    const code = raumcodeAusLink(hash);
    if (!code) return;
    await this.oeffneRaumLink(hash);
  }

  private konfiguriertPruefen(): boolean {
    if (this.z.konfiguriert && this.client) return true;
    this.fehlerSetzen(this.z.konfigMeldung ?? 'Mehrspieler ist gerade nicht verfügbar.');
    return false;
  }

  private async verbinde(name: string, land: string, raumcode: string | undefined): Promise<void> {
    const client = this.client;
    if (!client) {
      this.fehlerSetzen(this.z.konfigMeldung ?? 'Mehrspieler ist gerade nicht verfügbar.', {
        ansicht: 'formular',
      });
      return;
    }
    await this.trennen();
    let session: MehrspielerSession | null = null;
    try {
      const optionen: MehrspielerOptionen = {
        ...this.sessionExtra,
        client,
        spielerName: name,
        landId: land,
        raumcode,
        jetzt: this.jetzt,
        zufall: this.zufall,
      };
      session = await this.erstelleSession(optionen);
      this.session = session;
      this.abmelder.push(session.aufStand((stand) => this.standEmpfangen(stand)));
      this.abmelder.push(session.aufSpieler((spieler) => this.spielerEmpfangen(spieler)));
      this.abmelder.push(session.aufFehler((fehler) => this.fehlerEmpfangen(fehler)));
      await session.starte();
      if (this.session !== session) return;

      mpGespeichertSchreiben(this.speicher, name, land);
      const code = session.raumcode();
      this.z = {
        ...this.z,
        ansicht: 'lobby',
        name,
        land,
        raumcodeEingabe: code,
        beschaeftigt: false,
        fehler: null,
        hinweis: null,
        code,
        link: mpLinkVoll(code, this.basisUrl?.()),
        status: 'wartend',
        binHost: session.istHost(),
        ichId: session.spielerId(),
        meinLand: session.meinLand(),
        spieler: session.spielerListe(),
        verbindung: session.verbindungsStatus(),
        stand: session.aktuellerStand(),
      };
      this.onRaumcode?.(code);
      this.taktStarten();
      this.melden();
      void this.aktualisiere();
    } catch (fehler) {
      if (session) {
        for (const ab of this.abmelder.splice(0)) {
          try {
            ab();
          } catch {
            // egal
          }
        }
        try {
          await session.beende();
        } catch {
          // egal
        }
        if (this.session === session) this.session = null;
      }
      this.taktStoppen();
      this.fehlerSetzen(mpFehlerText(fehler), {
        ansicht: 'formular',
        code: null,
        link: null,
        status: null,
        spieler: [],
        stand: null,
        binHost: false,
        ichId: '',
        meinLand: '',
      });
    }
  }

  private standEmpfangen(stand: MehrspielerStand): void {
    if (!this.session) return;
    this.aendern({
      stand,
      binHost: this.session.istHost(),
      meinLand: this.session.meinLand(),
    });
  }

  private spielerEmpfangen(spieler: SpielerInfo[]): void {
    if (!this.session) return;
    const patch: Partial<MpZustand> = {
      spieler,
      binHost: this.session.istHost(),
      ichId: this.session.spielerId(),
    };
    if (this.z.ansicht === 'lobby' && this.z.status === 'laeuft') patch.ansicht = 'raum';
    this.aendern(patch);
  }

  private fehlerEmpfangen(fehler: Error): void {
    if (!this.session) return;
    this.aendern({ fehler: mpFehlerText(fehler) });
  }

  private melden(): void {
    for (const handler of Array.from(this.listener)) {
      try {
        handler(this.zustand());
      } catch {
        // egal
      }
    }
  }

  // --- Lobby / Raum ----------------------------------------------------------

  async spielStarten(): Promise<void> {
    const session = this.session;
    if (!session) return;
    if (!session.istHost()) {
      this.fehlerSetzen('Nur der Host kann das Spiel starten.');
      return;
    }
    this.aendern({ beschaeftigt: true, fehler: null, hinweis: null });
    try {
      await session.spielStarten();
      if (this.session !== session) return;
      this.aendern({ beschaeftigt: false, status: 'laeuft', ansicht: 'raum' });
    } catch (fehler) {
      this.fehlerSetzen(mpFehlerText(fehler));
    }
  }

  async verlassen(): Promise<void> {
    this.aendern({ beschaeftigt: true, fehler: null });
    await this.trennen();
    this.aendern({
      ansicht: 'aus',
      code: null,
      link: null,
      status: null,
      spieler: [],
      stand: null,
      binHost: false,
      ichId: '',
      meinLand: '',
      beschaeftigt: false,
      fehler: null,
      hinweis: null,
    });
    this.onRaumcode?.(null);
  }

  private async trennen(): Promise<void> {
    this.taktStoppen();
    const session = this.session;
    this.session = null;
    for (const ab of this.abmelder.splice(0)) {
      try {
        ab();
      } catch {
        // egal
      }
    }
    if (!session) return;
    try {
      await session.beende();
    } catch {
      // Ein Fehler beim Verlassen soll die Oberflaeche nicht blockieren.
    }
  }

  async befehlSenden(befehl: BefehlEingabe): Promise<boolean> {
    const session = this.session;
    if (!session) {
      this.aendern({ fehler: 'Du bist nicht in einem Raum.' });
      return false;
    }
    try {
      await session.befehlSenden(befehl);
      if (this.session === session) this.aendern({ fehler: null });
      return true;
    } catch (fehler) {
      if (this.session === session) this.aendern({ fehler: mpFehlerText(fehler) });
      return false;
    }
  }

  async reconnect(): Promise<void> {
    const session = this.session;
    if (!session) return;
    this.aendern({ beschaeftigt: true, fehler: null, hinweis: null });
    try {
      await session.wartungJetzt();
      if (this.session !== session) return;
      this.zustandUebernehmen(session);
      this.aendern({
        beschaeftigt: false,
        stand: session.aktuellerStand(),
        verbindung: session.verbindungsStatus(),
        spieler: session.spielerListe(),
        binHost: session.istHost(),
        ichId: session.spielerId(),
        meinLand: session.meinLand(),
        hinweis: 'Verbindung geprüft.',
      });
    } catch (fehler) {
      this.fehlerSetzen(mpFehlerText(fehler));
    }
    if (this.session === session) void this.aktualisiere();
  }

  private zustandUebernehmen(session: MehrspielerSession): void {
    const stand = session.aktuellerStand();
    if (stand && stand.version > (this.z.stand?.version ?? -1)) this.z.stand = stand;
  }

  async aktualisiere(): Promise<void> {
    const session = this.session;
    if (!session || this.taktLaeuft) return;
    this.taktLaeuft = true;
    try {
      const baseline = this.z.stand;
      const aktuell = session.aktuellerStand();
      const stand = aktuell && (!baseline || aktuell.version >= baseline.version) ? aktuell : baseline;
      const patch: Partial<MpZustand> = {
        spieler: session.spielerListe(),
        binHost: session.istHost(),
        ichId: session.spielerId(),
        meinLand: session.meinLand(),
        verbindung: session.verbindungsStatus(),
        stand: stand ?? null,
      };
      let status: RaumStatus | null = this.z.status;
      const code = this.z.code ?? session.raumcode();
      if (this.client && code) {
        try {
          const info = await lobbyRaumFinden(this.client, code);
          if (info) status = info.status;
        } catch {
          // Raumstatus ist Zusatz; Fehler nicht als Fehler anzeigen.
        }
      }
      if (this.session !== session) return;
      patch.status = status;
      if (this.z.ansicht === 'lobby' && status === 'laeuft') patch.ansicht = 'raum';
      this.aendern(patch);
    } finally {
      this.taktLaeuft = false;
    }
  }

  // --- Takt ------------------------------------------------------------------

  private taktStarten(): void {
    this.taktStoppen();
    if (this.intervallMs <= 0) return;
    this.timer = setInterval(() => {
      void this.aktualisiere();
    }, this.intervallMs);
  }

  private taktStoppen(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

/** Erzeugt die Ablaufsteuerung der Mehrspieler-Oberflaeche. */
export function erstelleMpSteuerung(optionen: MpSteuerungOptionen = {}): MpSteuerung {
  return new SteuerungImpl(optionen);
}
