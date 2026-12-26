// Europa-Krone – Ton-Baustein ohne DOM: erzeugt alle Geraeusche mit der Web Audio API.
// Kein Download, keine Dateien: jeder Ton besteht aus wenigen kurzen Toenen (Oszillatoren).
// Der Baustein arbeitet auf einer schmalen Audio-Schnittstelle, damit er ohne Browser testbar ist.
import {normalisiereLautstaerke, STANDARD_LAUTSTAERKE} from './einstellungen';

export type TonArt =
  | 'klick'
  | 'stadt'
  | 'truppen'
  | 'angriff'
  | 'krieg'
  | 'frieden'
  | 'forschung'
  | 'baustelle'
  | 'tag'
  | 'fehler'
  | 'muenzen'
  | 'glocke'
  | 'treffer'
  | 'verlust'
  | 'angebot'
  | 'kauf';

export const TON_ARTEN: readonly TonArt[] = [
  'klick',
  'stadt',
  'truppen',
  'angriff',
  'krieg',
  'frieden',
  'forschung',
  'baustelle',
  'tag',
  'fehler',
  'muenzen',
  'glocke',
  'treffer',
  'verlust',
  'angebot',
  'kauf',
];

export type Wellenform = 'sine' | 'triangle' | 'square' | 'sawtooth';

export interface TonNote {
  /** Startfrequenz in Hertz. */
  freq: number;
  /** Endfrequenz (gleitend), sonst konstant. */
  freqEnde?: number;
  /** Startzeit in Sekunden ab Tonbeginn. */
  start: number;
  /** Laenge in Sekunden. */
  dauer: number;
  wellenform: Wellenform;
  /** Relative Lautstaerke 0..1. */
  pegel: number;
}

export interface TonDefinition {
  art: TonArt;
  noten: TonNote[];
  /** Gesamtlaenge in Sekunden (immer unter 0,6 s). */
  dauer: number;
  /** Mindestabstand in Millisekunden, bevor derselbe Ton erneut klingt. */
  mindestabstandMs: number;
}

/** Hoechstens so viele Toene klingen gleichzeitig; weitere werden verworfen. */
export const MAX_GLEICHZEITIG = 3;
/** Obergrenze fuer einen einzelnen Ton in Sekunden. */
export const MAX_TON_DAUER = 0.6;
/** Verstaerker-Pegel bei Lautstaerke 100 (Geraeusche bleiben bewusst leise). */
export const MEISTER_PEGEL = 0.4;

/**
 * Alle Geraeusche: kurz (unter 0,6 s), leise und ohne scharfe Kante.
 * Tiefe Toene fuer Krieg und Angriff, freundliche aufsteigende Toene fuer Frieden und Forschung.
 */
export const TON_DEFINITIONEN: Record<TonArt, TonDefinition> = {
  klick: {
    art: 'klick',
    dauer: 0.04,
    mindestabstandMs: 70,
    noten: [{freq: 820, freqEnde: 640, start: 0, dauer: 0.04, wellenform: 'sine', pegel: 0.14}],
  },
  stadt: {
    art: 'stadt',
    dauer: 0.15,
    mindestabstandMs: 90,
    noten: [
      {freq: 660, start: 0, dauer: 0.07, wellenform: 'triangle', pegel: 0.3},
      {freq: 880, start: 0.07, dauer: 0.08, wellenform: 'triangle', pegel: 0.3},
    ],
  },
  // Truppen marschieren: leises, dumpfes Klopfen (zwei kurze Schlaege).
  truppen: {
    art: 'truppen',
    dauer: 0.22,
    mindestabstandMs: 200,
    noten: [
      {freq: 175, freqEnde: 120, start: 0, dauer: 0.07, wellenform: 'sine', pegel: 0.24},
      {freq: 150, freqEnde: 105, start: 0.09, dauer: 0.08, wellenform: 'sine', pegel: 0.2},
    ],
  },
  // Angriff = Kriegstrommel: zwei dumpfe Schlaege kurz hintereinander.
  angriff: {
    art: 'angriff',
    dauer: 0.38,
    mindestabstandMs: 180,
    noten: [
      {freq: 150, freqEnde: 52, start: 0, dauer: 0.16, wellenform: 'sine', pegel: 0.72},
      {freq: 95, freqEnde: 45, start: 0, dauer: 0.14, wellenform: 'triangle', pegel: 0.3},
      {freq: 135, freqEnde: 48, start: 0.17, dauer: 0.19, wellenform: 'sine', pegel: 0.56},
    ],
  },
  krieg: {
    art: 'krieg',
    dauer: 0.52,
    mindestabstandMs: 300,
    noten: [
      {freq: 110, freqEnde: 82, start: 0, dauer: 0.5, wellenform: 'sine', pegel: 0.62},
      {freq: 55, freqEnde: 48, start: 0, dauer: 0.48, wellenform: 'triangle', pegel: 0.34},
    ],
  },
  frieden: {
    art: 'frieden',
    dauer: 0.38,
    mindestabstandMs: 220,
    noten: [
      {freq: 523.25, start: 0, dauer: 0.14, wellenform: 'sine', pegel: 0.38},
      {freq: 659.25, start: 0.14, dauer: 0.22, wellenform: 'sine', pegel: 0.38},
    ],
  },
  forschung: {
    art: 'forschung',
    dauer: 0.38,
    mindestabstandMs: 220,
    noten: [
      {freq: 659.25, start: 0, dauer: 0.09, wellenform: 'triangle', pegel: 0.3},
      {freq: 783.99, start: 0.09, dauer: 0.09, wellenform: 'triangle', pegel: 0.3},
      {freq: 1046.5, start: 0.18, dauer: 0.19, wellenform: 'triangle', pegel: 0.32},
    ],
  },
  baustelle: {
    art: 'baustelle',
    dauer: 0.34,
    mindestabstandMs: 220,
    noten: [
      {freq: 392, start: 0, dauer: 0.08, wellenform: 'triangle', pegel: 0.32},
      {freq: 293.66, start: 0.08, dauer: 0.08, wellenform: 'triangle', pegel: 0.28},
      {freq: 587.33, start: 0.16, dauer: 0.16, wellenform: 'triangle', pegel: 0.32},
    ],
  },
  tag: {
    art: 'tag',
    dauer: 0.05,
    mindestabstandMs: 900,
    noten: [{freq: 440, start: 0, dauer: 0.05, wellenform: 'sine', pegel: 0.05}],
  },
  fehler: {
    art: 'fehler',
    dauer: 0.2,
    mindestabstandMs: 150,
    noten: [
      {freq: 196, freqEnde: 155, start: 0, dauer: 0.18, wellenform: 'sine', pegel: 0.34},
      {freq: 147, freqEnde: 130, start: 0, dauer: 0.16, wellenform: 'triangle', pegel: 0.16},
    ],
  },
  // Muenzklirren: drei kurze, helle Toene aufsteigend.
  muenzen: {
    art: 'muenzen',
    dauer: 0.3,
    mindestabstandMs: 250,
    noten: [
      {freq: 1318.5, start: 0, dauer: 0.08, wellenform: 'sine', pegel: 0.2},
      {freq: 1568, start: 0.06, dauer: 0.09, wellenform: 'sine', pegel: 0.18},
      {freq: 1760, start: 0.13, dauer: 0.14, wellenform: 'sine', pegel: 0.16},
    ],
  },
  // Glocke bei Eroberung: Grundton mit zwei hellen Obertoenen, laengstens 0,58 s.
  glocke: {
    art: 'glocke',
    dauer: 0.58,
    mindestabstandMs: 350,
    noten: [
      {freq: 523.25, start: 0, dauer: 0.56, wellenform: 'sine', pegel: 0.42},
      {freq: 1046.5, start: 0, dauer: 0.4, wellenform: 'sine', pegel: 0.16},
      {freq: 1568, start: 0, dauer: 0.26, wellenform: 'triangle', pegel: 0.08},
    ],
  },
  // Treffer im Gefecht (v4.3): kurzer, dumpfer Schlag beim Aufeinandertreffen.
  treffer: {
    art: 'treffer',
    dauer: 0.22,
    mindestabstandMs: 140,
    noten: [
      {freq: 230, freqEnde: 90, start: 0, dauer: 0.16, wellenform: 'triangle', pegel: 0.6},
      {freq: 110, freqEnde: 60, start: 0, dauer: 0.2, wellenform: 'sine', pegel: 0.32},
    ],
  },
  // Verlust (v4.3): zwei dunkle, absteigende Toene, leiser als die Eroberungsglocke.
  verlust: {
    art: 'verlust',
    dauer: 0.5,
    mindestabstandMs: 300,
    noten: [
      {freq: 329.63, freqEnde: 311.13, start: 0, dauer: 0.22, wellenform: 'triangle', pegel: 0.34},
      {freq: 246.94, freqEnde: 196, start: 0.2, dauer: 0.3, wellenform: 'sine', pegel: 0.32},
    ],
  },
  // Angebot kommt (v7.9): zwei freundliche, aufsteigende Toene.
  angebot: {
    art: 'angebot',
    dauer: 0.3,
    mindestabstandMs: 300,
    noten: [
      {freq: 587.33, start: 0, dauer: 0.12, wellenform: 'sine', pegel: 0.28},
      {freq: 880, start: 0.13, dauer: 0.16, wellenform: 'sine', pegel: 0.25},
    ],
  },
  // Level-/Shop-Kauf (v7.9): drei kurze, aufsteigende Toene.
  kauf: {
    art: 'kauf',
    dauer: 0.32,
    mindestabstandMs: 240,
    noten: [
      {freq: 523.25, start: 0, dauer: 0.08, wellenform: 'triangle', pegel: 0.26},
      {freq: 659.25, start: 0.08, dauer: 0.08, wellenform: 'triangle', pegel: 0.27},
      {freq: 783.99, start: 0.16, dauer: 0.15, wellenform: 'triangle', pegel: 0.28},
    ],
  },
};

// --- Schmale Audio-Schnittstelle (Web Audio API + Fake fuer Tests) -----------

export interface AudioParamLike {
  value: number;
  setValueAtTime(wert: number, zeit: number): void;
  linearRampToValueAtTime(wert: number, zeit: number): void;
  exponentialRampToValueAtTime(wert: number, zeit: number): void;
}

export interface AudioKnotenLike {
  connect(ziel: AudioKnotenLike): unknown;
  disconnect?(): void;
}

export interface OszillatorLike extends AudioKnotenLike {
  type: string;
  frequency: AudioParamLike;
  start(zeit?: number): void;
  stop(zeit?: number): void;
  onended: (() => void) | null;
}

export interface VerstaerkerLike extends AudioKnotenLike {
  gain: AudioParamLike;
}

export interface AudioKontextLike {
  /** 'running' = darf klingen, 'suspended' = wartet auf die erste Beruehrung. */
  state: string;
  currentTime: number;
  destination: AudioKnotenLike;
  createOscillator(): OszillatorLike;
  createGain(): VerstaerkerLike;
  resume?(): Promise<void>;
  suspend?(): Promise<void>;
}

export interface TonBausteinOptionen {
  /** Liefert den Audio-Kontext (null, wenn Web Audio fehlt). Wird erst beim ersten Ton aufgerufen. */
  kontext: () => AudioKontextLike | null;
  /** Uhr in Millisekunden fuer die Mindestabstaende; Standard: performance.now. */
  jetzt?: () => number;
  /** Verstaerker-Pegel bei Lautstaerke 100. */
  meisterPegel?: number;
}

function standardUhr(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') return performance.now();
  return Date.now();
}

/**
 * Spielt kurze Toene ab. Ohne laufenden Audio-Kontext (Browser-Regel: erst nach der
 * ersten Beruehrung) oder bei ausgeschaltetem Ton passiert nichts.
 */
export class TonBaustein {
  private readonly kontextErzeuger: () => AudioKontextLike | null;
  private readonly jetzt: () => number;
  private readonly meisterPegel: number;
  private kontext: AudioKontextLike | null = null;
  private kontextGeprueft = false;
  private an = true;
  private lautstaerke = STANDARD_LAUTSTAERKE;
  /** Endzeit (in Kontext-Sekunden) jeder klingenden Stimme. */
  private stimmen: number[] = [];
  private letzterTon = new Map<TonArt, number>();
  private gespielt = 0;

  constructor(optionen: TonBausteinOptionen) {
    this.kontextErzeuger = optionen.kontext;
    this.jetzt = optionen.jetzt ?? standardUhr;
    this.meisterPegel = optionen.meisterPegel ?? MEISTER_PEGEL;
  }

  setzeAn(an: boolean): void {
    this.an = Boolean(an);
  }

  istAn(): boolean {
    return this.an;
  }

  setzeLautstaerke(wert: number): void {
    this.lautstaerke = normalisiereLautstaerke(wert);
  }

  holeLautstaerke(): number {
    return this.lautstaerke;
  }

  /** Liefert den Audio-Kontext und legt ihn beim ersten Aufruf an. */
  kontextHolen(): AudioKontextLike | null {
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

  /** Wie viele Toene gerade klingen (0..MAX_GLEICHZEITIG). */
  aktiveAnzahl(): number {
    const ctx = this.kontext;
    if (!ctx) return 0;
    const zeit = ctx.currentTime;
    this.stimmen = this.stimmen.filter((ende) => ende > zeit);
    return this.stimmen.length;
  }

  /** Bisher tatsaechlich gestartete Toene (fuer Tests). */
  gespielteAnzahl(): number {
    return this.gespielt;
  }

  /**
   * Spielt einen Ton, wenn Ton an, Lautstaerke > 0, der Audio-Kontext laeuft, der
   * Mindestabstand vorbei ist und weniger als MAX_GLEICHZEITIG Toene klingen.
   * true = Ton wurde gestartet.
   */
  spielen(art: TonArt): boolean {
    if (!this.an || this.lautstaerke <= 0) return false;
    const definition = TON_DEFINITIONEN[art];
    if (!definition) return false;
    const jetztMs = this.jetzt();
    const letzter = this.letzterTon.get(art);
    if (letzter !== undefined && jetztMs - letzter < definition.mindestabstandMs) return false;
    const ctx = this.kontextHolen();
    if (!ctx || ctx.state !== 'running') return false;

    const start = ctx.currentTime;
    this.stimmen = this.stimmen.filter((ende) => ende > start);
    if (this.stimmen.length >= MAX_GLEICHZEITIG) return false;

    const meister = (this.lautstaerke / 100) * this.meisterPegel;
    if (meister <= 0) return false;

    for (const note of definition.noten) {
      const tonStart = start + note.start;
      const tonEnde = tonStart + Math.max(0.01, note.dauer);
      const oszillator = ctx.createOscillator();
      const verstaerker = ctx.createGain();
      oszillator.type = note.wellenform;
      oszillator.frequency.setValueAtTime(note.freq, tonStart);
      if (note.freqEnde !== undefined && note.freqEnde !== note.freq) {
        oszillator.frequency.exponentialRampToValueAtTime(Math.max(1, note.freqEnde), tonEnde);
      }
      const spitze = Math.max(0.0002, Math.min(1, note.pegel * meister));
      const anstieg = Math.max(0.004, Math.min(0.03, note.dauer * 0.25));
      verstaerker.gain.setValueAtTime(0.0001, tonStart);
      verstaerker.gain.linearRampToValueAtTime(spitze, tonStart + anstieg);
      verstaerker.gain.exponentialRampToValueAtTime(0.0001, tonEnde);
      oszillator.connect(verstaerker);
      verstaerker.connect(ctx.destination);
      oszillator.start(tonStart);
      oszillator.stop(tonEnde + 0.02);
    }

    this.stimmen.push(start + definition.dauer);
    this.letzterTon.set(art, jetztMs);
    this.gespielt += 1;
    return true;
  }
}
