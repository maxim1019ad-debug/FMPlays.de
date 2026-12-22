// Europa-Krone – Hintergrundmusik komplett im Browser (Web Audio, keine Dateien).
// Zwei ruhige/treibende Stuecke werden aus kurzen Toenen (Oszillatoren) laufend
// zusammengesetzt. Beim Wechsel blendet die alte Schicht aus und die neue ein.
// Die Bausteine sind ohne DOM testbar (schmale Audio-Schnittstelle).
import type {AudioKontextLike, OszillatorLike, VerstaerkerLike, Wellenform} from './toene';
import type {HintergrundStueck, MusikLage} from './lage';
import {tempoFaktor, tonhoeheFaktor} from './lage';

export interface MusikNote {
  /** Start im Stueck in Schlagen (Beats) ab Schleifenanfang. */
  startBeat: number;
  dauerBeats: number;
  /** Frequenz in Hertz bei Ruhelage. */
  freq: number;
  /** Relative Lautstaerke 0..1 innerhalb der Musik. */
  pegel: number;
  wellenform: Wellenform;
}

export interface MusikStueckDefinition {
  art: HintergrundStueck;
  /** Ruhetempo in Schlagen pro Minute. */
  bpm: number;
  /** Schleifenlaenge in Schlagen. */
  laengeBeats: number;
  noten: MusikNote[];
  /** Wie weit im Voraus (Sekunden) Noten geplant werden. */
  vorlauf: number;
}

/** Hoechstens so viele Musiknoten klingen gleichzeitig (plus zwei Bus-Verstaerker). */
export const MAX_MUSIK_NOTEN = 5;
/** Ueberblendzeit beim Stueckwechsel in Sekunden. */
export const UEBERBLEND_ZEIT = 1;
/** Verstaerker-Pegel der Musik bei Lautstaerke 100 (Musik bleibt im Hintergrund). */
export const MUSIK_MEISTER_PEGEL = 0.7;

/** MIDI-Note -> Hertz. */
export function midiFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// --- Stueck 1: Karte/Planen, ruhig und langsam (62 bpm, 4 Takte zu 4 Schlaegen) ---
// Akkorde: D-Moll, B-Dur, F-Dur, C-Dur. Sanfte Flaeche, einzelne leise Melodietoene.
const KARTE_TAKTE: {grund: number; akkord: number[]}[] = [
  {grund: 38, akkord: [62, 65, 69]}, // D-Moll
  {grund: 34, akkord: [58, 62, 65]}, // B-Dur
  {grund: 41, akkord: [57, 60, 65]}, // F-Dur
  {grund: 36, akkord: [60, 64, 67]}, // C-Dur
];
// Melodie: (Beat im Takt, MIDI-Note) je Takt, luftig und wiederholend.
const KARTE_MELODIE: [number, number][][] = [
  [[1, 74], [2.5, 69]],
  [[0.5, 70], [2, 74]],
  [[1, 72], [3, 69]],
  [[0.5, 67], [2, 72]],
];

function karteNoten(): MusikNote[] {
  const noten: MusikNote[] = [];
  KARTE_TAKTE.forEach((takt, i) => {
    const basis = i * 4;
    for (const midi of takt.akkord) {
      noten.push({startBeat: basis, dauerBeats: 4, freq: midiFreq(midi), pegel: 0.1, wellenform: 'sine'});
    }
    noten.push({startBeat: basis, dauerBeats: 2.5, freq: midiFreq(takt.grund + 12), pegel: 0.15, wellenform: 'triangle'});
    noten.push({startBeat: basis + 2.5, dauerBeats: 1.5, freq: midiFreq(takt.grund + 12), pegel: 0.11, wellenform: 'triangle'});
    for (const [beat, midi] of KARTE_MELODIE[i]) {
      noten.push({startBeat: basis + beat, dauerBeats: 1.2, freq: midiFreq(midi), pegel: 0.09, wellenform: 'sine'});
    }
  });
  return noten;
}

// --- Stueck 2: Laufen/3D, treibender (100 bpm, 4 Takte zu 4 Schlaegen) ---
// Akkorde: A-Moll, F-Dur, C-Dur, G-Dur. Pulsierender Bass und schnelle Arpeggios.
const LAUF_TAKTE: {grund: number; akkord: number[]}[] = [
  {grund: 45, akkord: [57, 60, 64]}, // A-Moll
  {grund: 41, akkord: [53, 57, 60]}, // F-Dur
  {grund: 48, akkord: [55, 60, 64]}, // C-Dur
  {grund: 43, akkord: [55, 59, 62]}, // G-Dur
];

function laufNoten(): MusikNote[] {
  const noten: MusikNote[] = [];
  LAUF_TAKTE.forEach((takt, i) => {
    const basis = i * 4;
    // Bass: Achtel-Puls, Grundton und Oktave im Wechsel.
    for (let s = 0; s < 8; s += 1) {
      const midi = takt.grund + (s % 4 === 3 ? 12 : 0);
      noten.push({startBeat: basis + s * 0.5, dauerBeats: 0.45, freq: midiFreq(midi), pegel: s % 2 === 0 ? 0.19 : 0.13, wellenform: 'triangle'});
    }
    // Arpeggio: Akkordtoene als Achtel, leicht versetzt.
    const folge = [0, 1, 2, 1, 0, 2, 1, 2];
    for (let s = 0; s < 8; s += 1) {
      const midi = takt.akkord[folge[s]] + 12;
      noten.push({startBeat: basis + s * 0.5, dauerBeats: 0.4, freq: midiFreq(midi), pegel: 0.07, wellenform: 'sine'});
    }
    // Leiser Paukenschlag auf Schlag 1 und 3.
    noten.push({startBeat: basis, dauerBeats: 0.3, freq: midiFreq(takt.grund + 12), pegel: 0.1, wellenform: 'sine'});
    noten.push({startBeat: basis + 2, dauerBeats: 0.3, freq: midiFreq(takt.grund + 12), pegel: 0.08, wellenform: 'sine'});
  });
  return noten;
}

export const MUSIK_STUECKE: Record<HintergrundStueck, MusikStueckDefinition> = {
  karte: {art: 'karte', bpm: 62, laengeBeats: 16, noten: karteNoten(), vorlauf: 0.35},
  lauf: {art: 'lauf', bpm: 100, laengeBeats: 16, noten: laufNoten(), vorlauf: 0.35},
};

/** Anzahl Noten, die in einem Vorlauffenster starten (fuer Tests und Uebersicht). */
export function notenImFenster(stueck: HintergrundStueck, vonBeat: number, bisBeat: number): MusikNote[] {
  return MUSIK_STUECKE[stueck].noten.filter((n) => n.startBeat >= vonBeat && n.startBeat < bisBeat);
}

// --- Kurze Musik bei Sieg und Niederlage (einmalig, etwa 2,5 s) -------------

export interface JingleDefinition {
  art: 'sieg' | 'niederlage';
  dauer: number;
  noten: MusikNote[];
}

function jingleNoten(art: 'sieg' | 'niederlage'): MusikNote[] {
  if (art === 'sieg') {
    // Aufsteigender Dreiklang, dann ein heller Schlussakkord.
    const folge: [number, number, number][] = [
      [0, 60, 0.4],
      [0.38, 64, 0.4],
      [0.76, 67, 0.4],
      [1.14, 72, 0.7],
    ];
    const noten: MusikNote[] = folge.map(([start, midi, dauer]) => ({
      startBeat: start,
      dauerBeats: dauer,
      freq: midiFreq(midi),
      pegel: 0.22,
      wellenform: 'triangle' as Wellenform,
    }));
    for (const midi of [60, 64, 67, 72]) {
      noten.push({startBeat: 1.86, dauerBeats: 0.85, freq: midiFreq(midi), pegel: 0.13, wellenform: 'sine'});
    }
    return noten;
  }
  // Niederlage: absteigende, dunkle Linie in Moll.
  const folge: [number, number, number][] = [
    [0, 69, 0.5],
    [0.45, 65, 0.5],
    [0.9, 62, 0.5],
    [1.35, 57, 0.6],
    [1.95, 45, 0.9],
  ];
  const noten: MusikNote[] = folge.map(([start, midi, dauer]) => ({
    startBeat: start,
    dauerBeats: dauer,
    freq: midiFreq(midi),
    pegel: 0.2,
    wellenform: 'triangle' as Wellenform,
  }));
  noten.push({startBeat: 1.95, dauerBeats: 0.95, freq: midiFreq(45), pegel: 0.14, wellenform: 'sine'});
  noten.push({startBeat: 1.95, dauerBeats: 0.95, freq: midiFreq(33), pegel: 0.12, wellenform: 'sine'});
  return noten;
}

export const JINGLES: Record<'sieg' | 'niederlage', JingleDefinition> = {
  sieg: {art: 'sieg', dauer: 2.75, noten: jingleNoten('sieg')},
  niederlage: {art: 'niederlage', dauer: 2.95, noten: jingleNoten('niederlage')},
};

export interface MusikOptionen {
  kontext: () => AudioKontextLike | null;
  maxNoten?: number;
  ueberblendZeit?: number;
  meisterPegel?: number;
}

/**
 * Spielt die Hintergrundmusik. Der Takt kommt von aussen (tick()), damit es keinen
 * eigenen Timer gibt und die Musik bei Tab-Wechsel einfach stehen bleibt.
 */
export class MusikBaustein {
  private readonly kontextErzeuger: () => AudioKontextLike | null;
  private readonly maxNoten: number;
  private readonly ueberblendZeit: number;
  private readonly meisterPegel: number;
  private kontext: AudioKontextLike | null = null;
  private kontextGeprueft = false;

  private stueck: HintergrundStueck = 'karte';
  private lage: MusikLage = 'frieden';
  private pegel = 0;
  private laeuft = false;
  private ausgang: VerstaerkerLike | null = null;
  private busse: [VerstaerkerLike, VerstaerkerLike] | null = null;
  private aktiverBus = 0;
  private loopPos = 0;
  private naechsteZeit = 0;
  private notenEnden: number[] = [];
  private notenOszillatoren: {oszillator: OszillatorLike; ende: number}[] = [];
  private gespielt = 0;
  private wechsel = 0;

  constructor(optionen: MusikOptionen) {
    this.kontextErzeuger = optionen.kontext;
    this.maxNoten = optionen.maxNoten ?? MAX_MUSIK_NOTEN;
    this.ueberblendZeit = optionen.ueberblendZeit ?? UEBERBLEND_ZEIT;
    this.meisterPegel = optionen.meisterPegel ?? MUSIK_MEISTER_PEGEL;
  }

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

  aktuellesStueck(): HintergrundStueck {
    return this.stueck;
  }

  aktuelleLage(): MusikLage {
    return this.lage;
  }

  istAktiv(): boolean {
    return this.laeuft;
  }

  /** Bisher gestartete Musiknoten (fuer Tests). */
  gespielteNoten(): number {
    return this.gespielt;
  }

  /** Wie viele Musiknoten gerade klingen (0..maxNoten). */
  aktiveNoten(): number {
    const ctx = this.kontext;
    if (!ctx) return 0;
    this.raeumeAuf(ctx.currentTime);
    return this.notenEnden.length;
  }

  private raeumeAuf(jetzt: number): void {
    this.notenEnden = this.notenEnden.filter((ende) => ende > jetzt);
    this.notenOszillatoren = this.notenOszillatoren.filter((eintrag) => eintrag.ende > jetzt);
  }

  /** Stoppt alle klingenden Musiknoten spaetestens nach der angegebenen Zeit. */
  private stoppeNoten(nachSekunden: number): void {
    const ctx = this.kontext;
    const jetzt = ctx ? ctx.currentTime : 0;
    for (const eintrag of this.notenOszillatoren) {
      try {
        eintrag.oszillator.stop(jetzt + nachSekunden);
      } catch {
        // Note ist schon vorbei.
      }
    }
    this.notenOszillatoren = [];
    this.notenEnden = [];
  }

  /** Anzahl Stueckwechsel (fuer Tests). */
  wechselAnzahl(): number {
    return this.wechsel;
  }

  /** Regler 0..1 (0 = aus, 0.25 = 25 Prozent). */
  setzeLautstaerke(pegel: number): void {
    const sauber = Number.isFinite(pegel) ? Math.max(0, Math.min(1, pegel)) : 0;
    this.pegel = sauber;
    if (!this.ausgang || !this.laeuft) return;
    const ctx = this.kontext;
    if (!ctx) return;
    const ziel = Math.max(0.0001, sauber * this.meisterPegel);
    const jetzt = ctx.currentTime;
    const g = this.ausgang.gain;
    g.setValueAtTime(Math.max(0.0001, g.value), jetzt);
    g.linearRampToValueAtTime(ziel, jetzt + 0.15);
  }

  setzeLage(lage: MusikLage): void {
    this.lage = lage;
  }

  /** Wechselt weich das Stueck (Karte <-> Laufen). */
  setzeStueck(stueck: HintergrundStueck): void {
    if (stueck === this.stueck) return;
    this.stueck = stueck;
    if (!this.laeuft || !this.busse) return;
    const ctx = this.kontext;
    if (!ctx) return;
    this.wechsel += 1;
    const jetzt = ctx.currentTime;
    const alt = this.busse[this.aktiverBus];
    const neu = this.busse[1 - this.aktiverBus];
    // Alte Schicht ausblenden, neue einblenden: kein Knacken.
    alt.gain.setValueAtTime(Math.max(0.0001, alt.gain.value), jetzt);
    alt.gain.linearRampToValueAtTime(0.0001, jetzt + this.ueberblendZeit);
    neu.gain.setValueAtTime(0.0001, jetzt);
    neu.gain.linearRampToValueAtTime(1, jetzt + this.ueberblendZeit);
    this.aktiverBus = 1 - this.aktiverBus;
    // Alte Noten klingen nur noch bis zum Ende der Ueberblendung, dann sind sie weg.
    this.stoppeNoten(this.ueberblendZeit + 0.05);
    this.loopPos = 0;
    this.naechsteZeit = jetzt + 0.05;
  }

  /** Startet (oder setzt fort) die Musik, wenn Ton an, Regler > 0 und Kontext laeuft. */
  starte(): boolean {
    if (this.pegel <= 0) return false;
    const ctx = this.kontextHolen();
    if (!ctx || ctx.state !== 'running') return false;
    if (this.laeuft) return true;
    try {
      if (!this.ausgang) {
        this.ausgang = ctx.createGain();
        this.ausgang.connect(ctx.destination);
      }
      if (!this.busse) {
        const a = ctx.createGain();
        const b = ctx.createGain();
        a.connect(this.ausgang);
        b.connect(this.ausgang);
        this.busse = [a, b];
      }
      const jetzt = ctx.currentTime;
      const ziel = Math.max(0.0001, this.pegel * this.meisterPegel);
      this.ausgang.gain.setValueAtTime(0.0001, jetzt);
      this.ausgang.gain.linearRampToValueAtTime(ziel, jetzt + 0.9);
      const alterBus = this.aktiverBus;
      this.busse[alterBus].gain.setValueAtTime(0.0001, jetzt);
      this.busse[alterBus].gain.linearRampToValueAtTime(1, jetzt + 0.9);
      this.busse[1 - alterBus].gain.setValueAtTime(0.0001, jetzt);
      this.aktiverBus = alterBus;
      this.loopPos = 0;
      this.naechsteZeit = jetzt + 0.1;
      this.notenEnden = [];
      this.notenOszillatoren = [];
      this.laeuft = true;
      this.tick();
      return true;
    } catch {
      this.laeuft = false;
      return false;
    }
  }

  /** Blendet die Musik aus und haelt an (Ton aus, Tab weg, Spielende). */
  stoppe(): void {
    if (!this.laeuft) return;
    this.laeuft = false;
    const ctx = this.kontext;
    if (ctx && this.ausgang) {
      try {
        const jetzt = ctx.currentTime;
        this.ausgang.gain.setValueAtTime(Math.max(0.0001, this.ausgang.gain.value), jetzt);
        this.ausgang.gain.linearRampToValueAtTime(0.0001, jetzt + 0.25);
      } catch {
        // Schon gestoppt: einfach still bleiben.
      }
    }
    this.stoppeNoten(0.3);
  }

  /** Plant die Noten der naechsten Sekundenbruchteile. Regelmaessig aufrufen. */
  tick(): void {
    if (!this.laeuft || this.pegel <= 0) return;
    const ctx = this.kontext;
    if (!ctx || ctx.state !== 'running' || !this.busse) return;
    const bus = this.busse[this.aktiverBus];
    const def = MUSIK_STUECKE[this.stueck];
    const beatDur = 60 / (def.bpm * tempoFaktor(this.lage));
    const jetzt = ctx.currentTime;
    if (this.naechsteZeit < jetzt) this.naechsteZeit = jetzt + 0.05;
    const schritt = 0.5;
    // Hoechstens 64 Schritte je Aufruf, damit ein spaeter Aufruf nicht endlos plant.
    let schritte = 0;
    while (this.naechsteZeit < jetzt + def.vorlauf && schritte < 64) {
      schritte += 1;
      const von = this.loopPos;
      const bis = von + schritt;
      for (const note of def.noten) {
        if (note.startBeat >= von && note.startBeat < bis) {
          const start = this.naechsteZeit + (note.startBeat - von) * beatDur;
          this.spieleNote(ctx, bus, note, start, beatDur);
        }
      }
      this.loopPos = bis;
      this.naechsteZeit += schritt * beatDur;
      if (this.loopPos >= def.laengeBeats - 1e-6) this.loopPos = 0;
    }
  }

  private spieleNote(
    ctx: AudioKontextLike,
    bus: VerstaerkerLike,
    note: MusikNote,
    start: number,
    beatDur: number,
  ): void {
    this.raeumeAuf(ctx.currentTime);
    if (this.notenEnden.length >= this.maxNoten) return;
    try {
      const oszillator: OszillatorLike = ctx.createOscillator();
      const verstaerker: VerstaerkerLike = ctx.createGain();
      oszillator.type = note.wellenform;
      const freq = Math.max(20, note.freq * tonhoeheFaktor(this.lage));
      oszillator.frequency.setValueAtTime(freq, start);
      const dauer = Math.max(0.12, note.dauerBeats * beatDur);
      const anstieg = Math.min(0.12, dauer * 0.25);
      const spitze = Math.max(0.0002, Math.min(1, note.pegel));
      verstaerker.gain.setValueAtTime(0.0001, start);
      verstaerker.gain.linearRampToValueAtTime(spitze, start + anstieg);
      verstaerker.gain.exponentialRampToValueAtTime(0.0001, start + dauer);
      oszillator.connect(verstaerker);
      verstaerker.connect(bus);
      oszillator.start(start);
      oszillator.stop(start + dauer + 0.05);
      this.notenEnden.push(start + dauer);
      this.notenOszillatoren.push({oszillator, ende: start + dauer + 0.05});
      this.gespielt += 1;
    } catch {
      // Einzelne Note fehlgeschlagen: Musik laeuft ohne sie weiter.
    }
  }
}

/**
 * Spielt eine kurze Sieg- oder Niederlage-Musik einmalig ab.
 * Nutzt den Musik-Pegel (pegel 0..1) und denselben Audio-Kontext.
 */
export function spieleJingle(ctx: AudioKontextLike, art: 'sieg' | 'niederlage', pegel: number): boolean {
  if (!Number.isFinite(pegel) || pegel <= 0) return false;
  if (ctx.state !== 'running') return false;
  const def = JINGLES[art];
  if (!def) return false;
  try {
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(Math.max(0.0001, pegel * MUSIK_MEISTER_PEGEL), ctx.currentTime);
    bus.connect(ctx.destination);
    const start = ctx.currentTime + 0.05;
    for (const note of def.noten) {
      const oszillator = ctx.createOscillator();
      const verstaerker = ctx.createGain();
      oszillator.type = note.wellenform;
      oszillator.frequency.setValueAtTime(note.freq, start + note.startBeat);
      const dauer = Math.max(0.08, note.dauerBeats);
      const anstieg = Math.min(0.04, dauer * 0.25);
      const spitze = Math.max(0.0002, Math.min(1, note.pegel));
      verstaerker.gain.setValueAtTime(0.0001, start + note.startBeat);
      verstaerker.gain.linearRampToValueAtTime(spitze, start + note.startBeat + anstieg);
      verstaerker.gain.exponentialRampToValueAtTime(0.0001, start + note.startBeat + dauer);
      oszillator.connect(verstaerker);
      verstaerker.connect(bus);
      oszillator.start(start + note.startBeat);
      oszillator.stop(start + note.startBeat + dauer + 0.05);
    }
    return true;
  } catch {
    return false;
  }
}

