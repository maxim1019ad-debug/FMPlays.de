// Europa-Krone – Klangkulisse beim Laufen: leises Wind- und Meerrauschen.
// Erzeugt aus Zufallsrauschen im Browser (Web Audio, keine Dateien).
// Es klingen hoechstens drei Knoten gleichzeitig (Rauschquelle, Filter, Verstaerker).
import type {AudioKontextLike, AudioKnotenLike, VerstaerkerLike} from './toene';

export interface RauschQuelleLike {
  buffer: unknown;
  loop: boolean;
  connect(ziel: unknown): unknown;
  disconnect?(): void;
  start(zeit?: number): void;
  stop(zeit?: number): void;
}

export interface FilterLike {
  type: string;
  frequency: {value: number};
  Q?: {value: number};
  connect(ziel: unknown): unknown;
  disconnect?(): void;
}

export interface KulisseKontextLike extends AudioKontextLike {
  createBuffer?(kanaele: number, laenge: number, abtastrate: number): {getChannelData(k: number): Float32Array};
  createBufferSource?(): RauschQuelleLike;
  createBiquadFilter?(): FilterLike;
}

export interface KulisseOptionen {
  kontext: () => KulisseKontextLike | null;
  maxPegel?: number;
}

/** Hoechstens so viele Knoten erzeugt die Kulisse (Quelle + Filter + Verstaerker). */
export const KULISSE_KNOTEN = 3;
export const KULISSE_MEISTER_PEGEL = 0.35;

/**
 * Leises Wind-/Meerrauschen. Laeuft nur, wenn sie soll und der Audio-Kontext laeuft.
 * Fehlt Web Audio oder eine Funktion, bleibt es still und es gibt keinen Fehler.
 */
export class KulisseBaustein {
  private readonly kontextErzeuger: () => KulisseKontextLike | null;
  private readonly maxPegel: number;
  private kontext: KulisseKontextLike | null = null;
  private kontextGeprueft = false;
  private quelle: RauschQuelleLike | null = null;
  private filter: FilterLike | null = null;
  private verstaerker: VerstaerkerLike | null = null;
  private laeuft = false;
  private pegel = 0;
  private erzeugteKnoten = 0;

  constructor(optionen: KulisseOptionen) {
    this.kontextErzeuger = optionen.kontext;
    this.maxPegel = optionen.maxPegel ?? KULISSE_MEISTER_PEGEL;
  }

  kontextHolen(): KulisseKontextLike | null {
    if (this.kontext) return this.kontext;
    if (this.kontextGeprueft) return null;
    this.kontextGeprueft = true;
    try {
      this.kontext = this.kontextErzeuger();
    } catch {
      this.kontext = null;
    }
    return this.kontext;
  }

  istAktiv(): boolean {
    return this.laeuft;
  }

  /** Bisher erzeugte Knoten (fuer Tests: hoechstens eine Handvoll). */
  knotenAnzahl(): number {
    return this.erzeugteKnoten;
  }

  /** an = Kulisse soll klingen, pegel 0..1 (Effekt-Lautstaerke). */
  setzeAn(an: boolean, pegel: number): void {
    const sauber = Number.isFinite(pegel) ? Math.max(0, Math.min(1, pegel)) : 0;
    this.pegel = sauber;
    if (!an || sauber <= 0) {
      this.stoppe();
      return;
    }
    if (this.laeuft) {
      this.setzePegel();
      return;
    }
    this.starte();
  }

  private starte(): void {
    const ctx = this.kontextHolen();
    if (!ctx || ctx.state !== 'running') return;
    if (typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') return;
    try {
      const puffer = ctx.createBuffer(1, 44100 * 2, 44100);
      const daten = puffer.getChannelData(0);
      // Weiches Rauschen: gefilterte Zufallswerte, damit es nach Wind/Meer klingt.
      let letzter = 0;
      for (let i = 0; i < daten.length; i += 1) {
        const weiss = Math.random() * 2 - 1;
        letzter = letzter * 0.94 + weiss * 0.06;
        daten[i] = letzter;
      }
      const quelle = ctx.createBufferSource();
      quelle.buffer = puffer;
      quelle.loop = true;
      let ziel: AudioKnotenLike = ctx.destination;
      let filter: FilterLike | null = null;
      if (typeof ctx.createBiquadFilter === 'function') {
        filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 480;
        if (filter.Q) filter.Q.value = 0.6;
        filter.connect(ctx.destination);
        ziel = filter;
      }
      const verstaerker = ctx.createGain();
      const jetzt = ctx.currentTime;
      verstaerker.gain.setValueAtTime(0.0001, jetzt);
      verstaerker.gain.linearRampToValueAtTime(this.zielPegel(), jetzt + 1.4);
      quelle.connect(verstaerker);
      verstaerker.connect(ziel);
      quelle.start(jetzt);
      this.quelle = quelle;
      this.filter = filter;
      this.verstaerker = verstaerker;
      this.laeuft = true;
      this.erzeugteKnoten = KULISSE_KNOTEN;
    } catch {
      this.laeuft = false;
    }
  }

  private setzePegel(): void {
    const ctx = this.kontext;
    if (!ctx || !this.verstaerker || ctx.state !== 'running') return;
    try {
      const jetzt = ctx.currentTime;
      this.verstaerker.gain.setValueAtTime(Math.max(0.0001, this.verstaerker.gain.value), jetzt);
      this.verstaerker.gain.linearRampToValueAtTime(this.zielPegel(), jetzt + 0.4);
    } catch {
      // Ignorieren: Kulisse bleibt dann einfach auf dem alten Pegel.
    }
  }

  private zielPegel(): number {
    return Math.max(0.0001, this.pegel * this.maxPegel);
  }

  stoppe(): void {
    if (!this.laeuft) return;
    this.laeuft = false;
    const ctx = this.kontext;
    const quelle = this.quelle;
    const verstaerker = this.verstaerker;
    this.quelle = null;
    this.filter = null;
    this.verstaerker = null;
    if (!ctx || !verstaerker || !quelle) return;
    try {
      const jetzt = ctx.currentTime;
      verstaerker.gain.setValueAtTime(Math.max(0.0001, verstaerker.gain.value), jetzt);
      verstaerker.gain.linearRampToValueAtTime(0.0001, jetzt + 0.4);
      quelle.stop(jetzt + 0.45);
    } catch {
      // Quelle schon gestoppt: still bleiben.
    }
  }
}
