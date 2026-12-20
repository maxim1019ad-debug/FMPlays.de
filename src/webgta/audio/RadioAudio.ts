import type { AudioEngine } from '../core/AudioEngine';
import { getSample, preloadSamples, type SampleName } from './SampleLibrary';
import {
  cancelRadioSpeech,
  pickNewsItem,
  radioTargetLevel,
  radioWantedFactor,
  speakRadioNews,
} from './radioNews';

/**
 * Autoradio: 3 fiktive Sender. Bevorzugt echte Musikschleifen aus
 * /assets/webgta/audio/ (2-3 Titel je Sender, CC0-Aufnahmen) mit Crossfade beim
 * Senderwechsel; der bisherige prozedurale Sequencer bleibt als Fallback aktiv,
 * wenn eine Audiodatei nicht geladen werden kann. Auch die Startmenü-Musik ist
 * eine echte Aufnahme (Fallback: Synthwave-Sequencer).
 *
 * Fallback-Beschreibung des Sequencers: 3 fiktive Sender, per Web-Audio-Synthese erzeugt.
 * Jeder Sender besteht aus mehreren Abschnitten (Sections) mit eigenen Akkorden,
 * Bass-, Gitarren-/Pad-/Melodie-Patterns und Drum-Patterns. Die Abschnitte wechseln
 * automatisch (A → B → A → …), damit die Musik abwechslungsreich bleibt.
 *
 * Geplant wird über die AudioContext-Zeit (Lookahead-Scheduler), nicht über Timer.
 * Beim Senderwechsel laufen zwei Decks mit 1,2 s Crossfade; dazu ein kurzes
 * Tuning-/Rauschgeräusch. Alle Stimmen hängen am Radio-Bus der AudioEngine
 * (Radio-Lautstärke → Master → Kompressor).
 *
 * Sender (fiktiv, keine echten Marken oder Songs):
 *   1. Neonwelle 98.6       – Pop (Synthwave: Bass-Line, Arpeggio, Pad, Kick/Snare/Hat), 3 Titel
 *   2. Hafenlotse 87.9      – Nachrichten & Stadtgeflüster (Labersender): WebAudio-Bett,
 *                             abwechselnde Meldungen mit Untertitel und kurzer Sprachansage
 *   3. Stahl & Strom 104.5  – Rock (verzerrte Gitarren-Riffs per Waveshaper, Bass, Drums), 3 Titel
 *
 * Jeder Musik-Sender wechselt nach dem Ende eines Titels zum nächsten (2–3 Stücke,
 * danach von vorn). Der Nachrichtensender wechselt seine Meldungen im Takt der Sendung.
 */

export type RadioStyle = 'synthwave' | 'lofi' | 'rock';
export type RadioKind = 'music' | 'talk';

export interface RadioTrackDef {
  readonly id: string;
  readonly title: string;
  /** Optionale echte Aufnahme; fehlt sie, spielt der Sequencer den Stil. */
  readonly sample?: SampleName;
}

export interface RadioChord {
  /** Grundton als MIDI-Note (tiefe Lage für Bass). */
  readonly root: number;
  /** Akkordtöne als Halbton-Offsets vom Grundton. */
  readonly tones: readonly number[];
}

export interface RadioSectionDef {
  readonly id: string;
  /** Akkorde, ein Akkord pro Takt; die Anzahl bestimmt die Takte des Abschnitts. */
  readonly chords: readonly RadioChord[];
  /** Pattern-Arrays: 16 Schritte (ein Takt) oder Vielfache (32/64) für längere Figuren. */
  readonly kick: readonly number[];
  readonly snare: readonly number[];
  readonly hat: readonly number[];
  readonly openHat?: readonly number[];
  /** Bass: Halbton-Offset vom Akkord-Grundton oder -1 (Pause). */
  readonly bass: readonly number[];
  /** Arpeggio: Index in chord.tones oder -1. */
  readonly arp?: readonly number[];
  /** Melodie: absolute MIDI-Note oder -1. */
  readonly lead?: readonly number[];
  /** Pad durchgehend pro Takt (Synthwave). */
  readonly pad?: boolean;
  /** E-Piano-Akzent-Schritte pro Takt (Lo-Fi), 1 = Akkord anschlagen. */
  readonly keys?: readonly number[];
  /** Rock-Riff: Halbton-Offset vom Akkord-Grundton oder -1. */
  readonly guitar?: readonly number[];
  /** Powerchord-Schläge (1 = Schlag) für die verzerrte Gitarre. */
  readonly guitarChords?: readonly number[];
  /** Crash-Becken am ersten Schritt des Abschnitts. */
  readonly startCrash?: boolean;
}

export interface RadioStationDef {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly bpm: number;
  readonly style: RadioStyle;
  /** Musik-Sender oder Nachrichten-/Labersender. */
  readonly kind?: RadioKind;
  /** 2–3 Stücke (Musik) bzw. Sendungsbausteine (Nachrichten), die abwechseln. */
  readonly tracks?: readonly RadioTrackDef[];
  /** Swing-Anteil auf ungeraden 16teln (0 = gerade). */
  readonly swing: number;
  readonly sections: readonly RadioSectionDef[];
}

export const RADIO_STATIONS: readonly RadioStationDef[] = [
  {
    id: 'neonwelle',
    name: 'Neonwelle 98.6',
    tagline: 'Pop & Synthwave',
    bpm: 112,
    style: 'synthwave',
    kind: 'music',
    tracks: [
      { id: 'neon-bucht', title: 'Neon über der Bucht', sample: 'radio_neon_1' },
      { id: 'letzte-bahn', title: 'Letzte Bahn nach Haus', sample: 'radio_neon_2' },
      { id: 'sommer-block', title: 'Sommer ohne Schlaf', sample: 'radio_neon_3' },
    ],
    swing: 0,
    sections: [
      {
        id: 'cruise',
        chords: [
          { root: 45, tones: [0, 3, 7, 12] }, // Am
          { root: 41, tones: [0, 4, 7, 12] }, // F
          { root: 48, tones: [0, 4, 7, 12] }, // C
          { root: 43, tones: [0, 4, 7, 12] }, // G
        ],
        kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
        snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
        hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
        bass: [0, -1, 12, -1, 0, -1, 12, -1, 0, -1, 12, -1, 0, -1, 7, -1],
        arp: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0, 1, 2, 3],
        pad: true,
        lead: [
          76, -1, -1, 72, -1, -1, 76, -1, 79, -1, -1, 76, -1, -1, 72, -1,
          72, -1, -1, 69, -1, -1, 72, -1, 74, -1, -1, 72, -1, -1, 69, -1,
          76, -1, -1, 79, -1, -1, 83, -1, 81, -1, -1, 79, -1, -1, 76, -1,
          74, -1, -1, 71, -1, -1, 74, -1, 76, -1, -1, 74, -1, -1, 71, -1,
        ],
      },
      {
        id: 'neon-drive',
        chords: [
          { root: 41, tones: [0, 4, 7, 12] }, // F
          { root: 43, tones: [0, 4, 7, 12] }, // G
          { root: 45, tones: [0, 3, 7, 12] }, // Am
          { root: 48, tones: [0, 4, 7, 12] }, // C
        ],
        kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1],
        snare: [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1],
        hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
        openHat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
        bass: [0, -1, 0, 12, -1, 0, -1, 12, 0, -1, 0, 12, -1, 0, 7, -1],
        arp: [2, 1, 0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0, -1],
        pad: true,
        startCrash: true,
        lead: [
          81, -1, -1, -1, 79, -1, 76, -1, 72, -1, -1, 76, -1, -1, 79, -1,
          79, -1, -1, -1, 83, -1, 79, -1, 74, -1, -1, 79, -1, -1, 83, -1,
          84, -1, -1, 83, -1, 81, -1, 79, 76, -1, -1, 79, -1, -1, 81, -1,
          79, -1, -1, 76, -1, -1, 72, -1, 76, -1, -1, 79, -1, -1, 84, -1,
        ],
      },
    ],
  },
  {
    id: 'hafenlotse',
    name: 'Hafenlotse 87.9',
    tagline: 'Nachrichten & Stadtgeflüster',
    bpm: 84,
    style: 'lofi',
    kind: 'talk',
    tracks: [
      { id: 'nachrichten', title: 'Nachrichten' },
      { id: 'wetter-verkehr', title: 'Wetter & Verkehr' },
      { id: 'gefluester', title: 'Stadtgeflüster' },
    ],
    swing: 0.22,
    sections: [
      {
        id: 'rainy-window',
        chords: [
          { root: 41, tones: [0, 4, 7, 11] }, // Fmaj7
          { root: 38, tones: [0, 3, 7, 10] }, // Dm7
          { root: 43, tones: [0, 3, 7, 10] }, // Gm7
          { root: 36, tones: [0, 4, 7, 10] }, // C7
        ],
        kick: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
        snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
        hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
        bass: [0, -1, -1, 0, -1, -1, 7, -1, 0, -1, -1, 0, -1, -1, 7, -1],
        arp: [0, -1, -1, 2, -1, -1, 1, -1, 3, -1, -1, 2, -1, -1, 1, -1],
        keys: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
        lead: [
          72, -1, -1, -1, -1, -1, 69, -1, 67, -1, -1, -1, -1, -1, 65, -1,
          69, -1, -1, -1, -1, -1, 72, -1, 74, -1, -1, 72, -1, -1, 69, -1,
          70, -1, -1, -1, -1, -1, 74, -1, 72, -1, -1, -1, -1, -1, 70, -1,
          67, -1, -1, -1, -1, -1, 72, -1, 70, -1, -1, 67, -1, -1, 64, -1,
        ],
      },
      {
        id: 'late-night',
        chords: [
          { root: 38, tones: [0, 3, 7, 10] }, // Dm7
          { root: 43, tones: [0, 4, 7, 10] }, // G7
          { root: 36, tones: [0, 4, 7, 11] }, // Cmaj7
          { root: 45, tones: [0, 3, 7, 10] }, // Am7
        ],
        kick: [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0],
        snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
        hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1],
        openHat: [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0],
        bass: [0, -1, -1, 0, -1, 12, -1, -1, 0, -1, -1, 0, -1, -1, 7, -1],
        arp: [0, -1, -1, 2, -1, -1, 3, -1, 2, -1, -1, 1, -1, -1, 0, -1],
        keys: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0],
        startCrash: true,
        lead: [
          74, -1, -1, -1, 72, -1, 69, -1, -1, -1, 67, -1, -1, -1, 69, -1,
          71, -1, -1, -1, 74, -1, 71, -1, -1, -1, 69, -1, -1, -1, 67, -1,
          72, -1, -1, -1, 76, -1, 74, -1, -1, -1, 72, -1, -1, -1, 67, -1,
          69, -1, -1, -1, 72, -1, 71, -1, -1, -1, 69, -1, -1, -1, 64, -1,
        ],
      },
    ],
  },
  {
    id: 'stahlstrom',
    name: 'Stahl & Strom 104.5',
    tagline: 'Rock & Gitarren',
    bpm: 132,
    style: 'rock',
    kind: 'music',
    tracks: [
      { id: 'blech-benzin', title: 'Blech und Benzin', sample: 'radio_rock_1' },
      { id: 'nachtfahrt', title: 'Nachtfahrt', sample: 'radio_rock_2' },
      { id: 'kronen-stahl', title: 'Kronen aus Stahl', sample: 'radio_rock_3' },
    ],
    swing: 0,
    sections: [
      {
        id: 'main-riff',
        chords: [
          { root: 40, tones: [0, 7, 12] }, // Em
          { root: 36, tones: [0, 7, 12] }, // C
          { root: 43, tones: [0, 7, 12] }, // G
          { root: 38, tones: [0, 7, 12] }, // D
        ],
        kick: [1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0],
        snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
        hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
        bass: [0, -1, 0, -1, 0, -1, 0, -1, 0, -1, 0, -1, 0, -1, 7, -1],
        guitarChords: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
        guitar: [-1, 12, 12, 19, 12, 12, 19, 12, 24, 12, 19, 12, -1, 12, 19, 12],
        startCrash: true,
      },
      {
        id: 'chorus-riff',
        chords: [
          { root: 36, tones: [0, 7, 12] }, // C
          { root: 38, tones: [0, 7, 12] }, // D
          { root: 40, tones: [0, 7, 12] }, // Em
          { root: 43, tones: [0, 7, 12] }, // G
        ],
        kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
        snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0],
        hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
        openHat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
        bass: [0, -1, 0, -1, 0, -1, 0, -1, 0, -1, 0, -1, 0, -1, 7, -1],
        guitarChords: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
        guitar: [-1, 19, 24, 24, 19, 24, -1, 19, -1, 24, 19, 24, 12, 19, 24, -1],
        startCrash: true,
        lead: [
          76, -1, -1, 72, -1, 74, -1, -1, 72, -1, -1, 67, -1, 69, -1, -1,
          74, -1, -1, 71, -1, 69, -1, -1, 71, -1, 74, -1, -1, -1, 69, -1,
          76, -1, -1, 74, -1, 71, -1, -1, 69, -1, -1, 67, -1, 64, -1, -1,
          74, -1, -1, 71, -1, 67, -1, -1, 69, -1, 71, -1, -1, -1, 74, -1,
        ],
      },
    ],
  },
];

/** -1 = Radio aus, 0..2 = Sender. R schaltet weiter: aus → 1 → 2 → 3 → aus. */
export function nextRadioStation(current: number): number {
  if (current < 0) return 0;
  if (current >= RADIO_STATIONS.length - 1) return -1;
  return current + 1;
}

const STEPS_PER_BAR = 16;
const LOOKAHEAD_SEC = 0.12;
/** Crossfade beim Senderwechsel in Sekunden (1–2 s). */
export const RADIO_CROSSFADE_SEC = 1.2;
const NORMAL_FADE_IN = 0.45;
const RADIO_LEVEL_FADE = 0.18;
const MENU_FADE_IN = 0.8;
const MENU_FADE_OUT = 0.6;
const MENU_LEVEL = 0.36;

const MENU_TRACK_SAMPLE: SampleName = 'menu_music';
const ALL_RADIO_SAMPLES: readonly SampleName[] = [
  MENU_TRACK_SAMPLE,
  ...RADIO_STATIONS.flatMap((station) =>
    (station.tracks ?? [])
      .map((track) => track.sample)
      .filter((sample): sample is SampleName => sample !== undefined),
  ),
];

/** Dauer einer Nachrichten-Meldung im Labersender (Sekunden). */
export const TALK_ITEM_SECONDS = 10;

/** Sender ist ein Nachrichten-/Labersender. */
export function isTalkStation(station: RadioStationDef | undefined): boolean {
  return station?.kind === 'talk';
}

/** Position eines Schritts in der Abschnittsfolge eines Senders. */
export interface RadioSectionPosition {
  readonly sectionIndex: number;
  readonly section: RadioSectionDef;
  readonly barInSection: number;
  readonly stepInBar: number;
}

/** Anzahl Takte einer kompletten Senderfolge (alle Abschnitte einmal). */
export function stationLoopBars(station: RadioStationDef): number {
  let bars = 0;
  for (const section of station.sections) bars += Math.max(1, section.chords.length);
  return bars;
}

/** Reine Funktion: welcher Abschnitt/Takt/Schritt gehört zu einem globalen Schritt? */
export function sectionPositionAtStep(station: RadioStationDef, step: number): RadioSectionPosition {
  const loopBars = Math.max(1, stationLoopBars(station));
  const barGlobal = ((Math.floor(step / STEPS_PER_BAR) % loopBars) + loopBars) % loopBars;
  const stepInBar = ((step % STEPS_PER_BAR) + STEPS_PER_BAR) % STEPS_PER_BAR;
  let acc = 0;
  for (let i = 0; i < station.sections.length; i += 1) {
    const section = station.sections[i]!;
    const bars = Math.max(1, section.chords.length);
    if (barGlobal < acc + bars) {
      return { sectionIndex: i, section, barInSection: barGlobal - acc, stepInBar };
    }
    acc += bars;
  }
  const fallback = station.sections[station.sections.length - 1]!;
  return { sectionIndex: Math.max(0, station.sections.length - 1), section: fallback, barInSection: 0, stepInBar };
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(samples);
  const k = amount;
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

interface RadioDeck {
  stationIndex: number;
  /** Ziel-Bus (Radio- oder Menü-Gain). */
  output: GainNode;
  /** Ein-/Ausblend-Gain dieses Decks. */
  gain: GainNode;
  /** Nächster globaler Schritt im Sender-Loop. */
  step: number;
  /** AudioContext-Zeit des nächsten Schritts (0 = pausiert). */
  nextStepTime: number;
  /** Wenn gesetzt: Deck blendet aus und wird nach dieser Zeit entfernt. */
  fadingUntil: number | null;
  isMenu: boolean;
  bedSources: AudioBufferSourceNode[];
  bedNodes: AudioNode[];
}

interface TrackDeck {
  stationIndex: number;
  gain: GainNode;
  source: AudioBufferSourceNode;
  fadingUntil: number | null;
  isMenu: boolean;
  ended: boolean;
}

export class RadioAudio {
  private readonly audio: AudioEngine;
  private ctx: AudioContext | null = null;
  private radioGain: GainNode | null = null;
  private menuGain: GainNode | null = null;
  private stationIndex = -1;
  private muted = false;
  private inVehicle = false;
  private menuRequested = false;
  private paused = false;
  private lowQuality = false;
  private decks: RadioDeck[] = [];
  private menuDeck: RadioDeck | null = null;
  private trackDecks: TrackDeck[] = [];
  private menuTrack: TrackDeck | null = null;
  private stationTrackCursor: Record<string, number> = {};
  private currentTitleValue: string | null = null;
  private currentSubtitleValue: string | null = null;
  private talkStep = 0;
  private talkTimer = 0;
  private talkItemId: string | null = null;
  private speechActive = false;
  private weatherKind = 'clear';
  private festivalHeadline = '';
  private wantedLevel = 0;
  private lastRadioLevel = -1;
  private lastMenuLevel = -1;
  private lastTuningTime = -999;
  private rockCurve: Float32Array<ArrayBuffer> | null = null;
  private voiceEnds: number[] = [];
  private disposed = false;

  constructor(audio: AudioEngine) {
    this.audio = audio;
  }

  get currentStationIndex(): number {
    return this.stationIndex;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isInVehicle(): boolean {
    return this.inVehicle;
  }

  get stationName(): string | null {
    const station = RADIO_STATIONS[this.stationIndex];
    return station ? station.name : null;
  }

  /** Aktueller Titel (Musik) bzw. aktuelle Meldung (Nachrichten) für das HUD. */
  get currentTrackTitle(): string | null {
    return this.currentTitleValue;
  }

  /** Untertitel der laufenden Nachrichten-Meldung (nur Labersender). */
  get currentSubtitle(): string | null {
    return this.currentSubtitleValue;
  }

  /** Wetterlage für das Wetter von heute im Nachrichtensender. */
  setWeatherKind(kind: string): void {
    this.weatherKind = kind || 'clear';
  }

  /** Jahreszeit-Fest (ab v9.1): eine wechselnde Zeile im Nachrichtensender. */
  setFestivalHeadline(headline: string | null | undefined): void {
    const next = (headline ?? '').trim();
    if (next === this.festivalHeadline) return;
    this.festivalHeadline = next;
    this.talkItemId = null;
    this.talkTimer = 0;
  }

  /** Fahndungsstufe 0..5: ab 1 Stern leiser, ab 3 Sternen aus. */
  setWantedLevel(level: number): void {
    this.wantedLevel = Number.isFinite(level) ? Math.max(0, Math.min(5, Math.round(level))) : 0;
  }

  /** Menü-Musik aktiv (Startmenue/Pause ohne laufendes Radio). */
  get isMenuMusicActive(): boolean {
    return this.menuDeck !== null;
  }

  /** Radio an/aus je nach Fahrzeug (aussteigen = leiser/pausiert, wenn man weggeht). */
  setInVehicle(inVehicle: boolean): void {
    this.inVehicle = inVehicle;
  }

  /** Früher: leises Weiterlaufen in Autonähe. Jetzt ist das Radio beim Aussteigen aus. */
  setNearVehicle(_near: boolean): void {
    // Absichtlich ohne Wirkung: Aussteigen schaltet das Radio aus.
  }

  /** Startmenü oder Pause ohne Radio: leiser Synthwave-Loop. */
  setMenuMode(active: boolean): void {
    this.menuRequested = active;
  }

  /** Pause: laufendes Radio wird abgesenkt. */
  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  /** Low-End-Gerät: kleineres Stimmen-Budget. */
  setLowQuality(low: boolean): void {
    this.lowQuality = low;
  }

  /** R: aus → Sender 1 → 2 → 3 → aus. Liefert den neuen Sender-Index (-1 = aus). */
  cycleStation(): number {
    if (this.disposed) return this.stationIndex;
    return this.setStation(nextRadioStation(this.stationIndex));
  }

  /** Sender direkt wählen (-1 = Radio aus, 0..2 = Sender). Liefert den neuen Sender-Index. */
  setStation(index: number): number {
    if (this.disposed) return this.stationIndex;
    const safe = Number.isFinite(index) ? Math.round(index) : -1;
    const next = safe < 0 ? -1 : Math.min(RADIO_STATIONS.length - 1, safe);
    if (next === this.stationIndex) return this.stationIndex;
    this.stationIndex = next;
    cancelRadioSpeech();
    this.speechActive = false;
    this.currentSubtitleValue = null;
    this.currentTitleValue = null;
    this.talkTimer = 0;
    this.talkItemId = null;
    if (next >= 0) {
      const nextDef = RADIO_STATIONS[next];
      if (isTalkStation(nextDef)) this.currentTitleValue = nextDef?.tagline ?? null;
    }
    const ctx = this.ctx ?? this.audio.audioContext;
    const radioGain = this.radioGain;
    if (ctx && radioGain && ctx.state === 'running') {
      const now = ctx.currentTime;
      const oldDecks = this.decks;
      this.decks = [];
      for (const deck of oldDecks) {
        const fade = deck.fadingUntil === null ? RADIO_CROSSFADE_SEC : 0.25;
        this.fadeOutDeck(deck, now, fade);
        this.decks.push(deck);
      }
      for (const track of this.trackDecks) {
        if (track.fadingUntil === null) this.fadeOutTrackDeck(track, now, RADIO_CROSSFADE_SEC);
      }
      const audible =
        this.stationIndex >= 0 && !this.muted && this.inVehicle && radioWantedFactor(this.wantedLevel) > 0;
      if (audible && this.stationIndex >= 0) {
        const station = RADIO_STATIONS[this.stationIndex];
        if (station) {
          const started = this.startTrackDeck(ctx, station, radioGain, now + 0.04, RADIO_CROSSFADE_SEC, false);
          if (!started) {
            this.decks.push(this.createDeck(ctx, station, radioGain, now + 0.04, RADIO_CROSSFADE_SEC, 0, false));
          }
        }
        this.playTuning(now, radioGain);
      }
    }
    return this.stationIndex;
  }

  /** M: Radio stumm/an. Liefert den neuen Stumm-Zustand. */
  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  /** Radio direkt stumm oder an schalten. Liefert den neuen Stumm-Zustand. */
  setMuted(muted: boolean): boolean {
    this.muted = muted === true;
    return this.muted;
  }

  /** Jeden Frame aufrufen (aus dem GameLoop bzw. dem Scheduler-Pump). Plant fällige Schritte ein. */
  update(dt: number): void {
    if (this.disposed) return;
    const ctx = this.audio.audioContext;
    const musicBus = this.audio.musicBusNode;
    if (!ctx || !musicBus) return;
    if (!this.ctx) {
      this.buildBusses(ctx, musicBus);
    }
    const radioGain = this.radioGain;
    const menuGain = this.menuGain;
    if (!radioGain || !menuGain) return;
    if (ctx.state !== 'running') return;
    preloadSamples(ctx, ALL_RADIO_SAMPLES);
    const now = ctx.currentTime;
    this.pruneVoices(now);

    // --- Pegel: Radio (Fahrzeug / Nähe / Pause) und Menü-Musik
    const stationActive = this.stationIndex >= 0 && !this.muted;
    // Aussteigen = aus; bei Fahndung leiser bzw. ab 3 Sternen aus.
    const radioTarget = stationActive
      ? radioTargetLevel({
          inVehicle: this.inVehicle,
          muted: this.muted,
          paused: this.paused,
          wantedLevel: this.wantedLevel,
        })
      : 0;
    if (Math.abs(radioTarget - this.lastRadioLevel) > 0.004) {
      this.lastRadioLevel = radioTarget;
      radioGain.gain.setTargetAtTime(radioTarget, now, RADIO_LEVEL_FADE);
    }
    const menuTarget = this.menuRequested ? MENU_LEVEL : 0;
    if (Math.abs(menuTarget - this.lastMenuLevel) > 0.004) {
      this.lastMenuLevel = menuTarget;
      menuGain.gain.setTargetAtTime(menuTarget, now, 0.25);
    }

    // --- Radio-Decks: echte Aufnahme bevorzugen, sonst prozeduralen Sequencer
    const radioSchedule =
      stationActive && this.inVehicle && radioWantedFactor(this.wantedLevel) > 0;
    if (radioSchedule) {
      const primary = this.decks.find((deck) => deck.fadingUntil === null);
      const primaryTrack = this.trackDecks.find(
        (track) => !track.isMenu && track.fadingUntil === null && !track.ended,
      );
      if (!primary && !primaryTrack && this.stationIndex >= 0) {
        const station = RADIO_STATIONS[this.stationIndex];
        if (station) {
          const started = this.startTrackDeck(ctx, station, radioGain, now + 0.05, NORMAL_FADE_IN, false);
          if (!started) {
            this.decks.push(this.createDeck(ctx, station, radioGain, now + 0.05, NORMAL_FADE_IN, 0, false));
          }
        }
      }
    }
    for (let i = this.trackDecks.length - 1; i >= 0; i -= 1) {
      const track = this.trackDecks[i]!;
      if (track.fadingUntil !== null && now >= track.fadingUntil) {
        this.destroyTrackDeck(track);
        this.trackDecks.splice(i, 1);
      } else if (track.ended && !track.isMenu && track.fadingUntil === null) {
        // Titel zu Ende: nächster Titel desselben Senders startet unten.
        this.destroyTrackDeck(track);
        this.trackDecks.splice(i, 1);
      }
    }
    for (let i = this.decks.length - 1; i >= 0; i -= 1) {
      const deck = this.decks[i]!;
      const isFading = deck.fadingUntil !== null;
      if (isFading && now >= (deck.fadingUntil ?? 0)) {
        this.destroyDeck(deck);
        this.decks.splice(i, 1);
        continue;
      }
      if (!radioSchedule) {
        // Stumm oder außer Reichweite: sauber pausieren (Schritt bleibt erhalten).
        deck.nextStepTime = 0;
        continue;
      }
      if (!isFading || now < (deck.fadingUntil ?? 0)) {
        this.scheduleDeck(ctx, deck, now);
      }
    }

    // --- Nachrichten-/Labersender: abwechselnde Meldungen mit Untertitel + Ansage
    const talkActive =
      stationActive && this.inVehicle && !this.paused && radioWantedFactor(this.wantedLevel) > 0;
    this.updateTalk(talkActive, dt);

    // --- Menü-Musik (Startmenü bzw. Pause ohne Radio): echte Aufnahme, sonst Sequencer
    if (this.menuRequested) {
      if (!this.menuTrack && !this.menuDeck) {
        this.menuTrack = this.startMenuTrackDeck(ctx, menuGain, now + 0.05, MENU_FADE_IN);
      }
      if (this.menuTrack && this.menuTrack.fadingUntil !== null) {
        this.menuTrack.gain.gain.cancelScheduledValues(now);
        this.menuTrack.gain.gain.setTargetAtTime(1, now, 0.15);
        this.menuTrack.fadingUntil = null;
      }
      if (!this.menuTrack && !this.menuDeck) {
        const station = RADIO_STATIONS[0];
        if (station) {
          this.menuDeck = this.createDeck(ctx, station, menuGain, now + 0.05, MENU_FADE_IN, 0, true);
        }
      }
      if (this.menuDeck && !this.menuTrack) {
        if (this.menuDeck.fadingUntil !== null) {
          this.menuDeck.gain.gain.cancelScheduledValues(now);
          this.menuDeck.gain.gain.setTargetAtTime(1, now, 0.15);
          this.menuDeck.fadingUntil = null;
        }
        this.scheduleDeck(ctx, this.menuDeck, now);
      }
    } else {
      if (this.menuTrack) {
        if (this.menuTrack.fadingUntil === null) this.fadeOutTrackDeck(this.menuTrack, now, MENU_FADE_OUT);
        else if (now >= (this.menuTrack.fadingUntil ?? 0)) {
          this.destroyTrackDeck(this.menuTrack);
          this.menuTrack = null;
        }
      }
      if (this.menuDeck) {
        const deck = this.menuDeck;
        deck.nextStepTime = 0;
        if (deck.fadingUntil === null) {
          this.fadeOutDeck(deck, now, MENU_FADE_OUT);
        } else if (now >= (deck.fadingUntil ?? 0)) {
          this.destroyDeck(deck);
          this.menuDeck = null;
        }
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.inVehicle = false;
    this.menuRequested = false;
    cancelRadioSpeech();
    this.speechActive = false;
    this.currentSubtitleValue = null;
    this.currentTitleValue = null;
    this.talkItemId = null;
    this.talkTimer = 0;
    this.stationIndex = -1;
    for (const deck of this.decks) this.destroyDeck(deck);
    this.decks = [];
    if (this.menuDeck) {
      this.destroyDeck(this.menuDeck);
      this.menuDeck = null;
    }
    for (const track of this.trackDecks) this.destroyTrackDeck(track);
    this.trackDecks = [];
    if (this.menuTrack) {
      this.destroyTrackDeck(this.menuTrack);
      this.menuTrack = null;
    }
    for (const node of [this.radioGain, this.menuGain]) {
      if (!node) continue;
      try {
        node.disconnect();
      } catch {
        // Node war schon getrennt.
      }
    }
    this.radioGain = null;
    this.menuGain = null;
    this.voiceEnds = [];
    this.ctx = null;
  }

  // ------------------------------------------------------------ Echte Musikschleifen

  /** Startet eine echte Musikschleife für den Sender; null = Datei fehlt (Fallback Sequencer). */
  private startTrackDeck(
    ctx: AudioContext,
    station: RadioStationDef,
    output: GainNode,
    startTime: number,
    fadeIn: number,
    isMenu: boolean,
  ): TrackDeck | null {
    // Nachrichten-/Labersender laufen über den Sequencer plus Ansage, nicht über Musikdateien.
    if (isTalkStation(station)) return null;
    const tracks = (station.tracks ?? []).filter((track) => track.sample !== undefined);
    if (tracks.length === 0) return null;
    const cursor = this.stationTrackCursor[station.id] ?? 0;
    const pick = ((cursor % tracks.length) + tracks.length) % tracks.length;
    const trackDef = tracks[pick]!;
    const buffer = trackDef.sample ? getSample(ctx, trackDef.sample) : null;
    if (!buffer) return null;
    this.stationTrackCursor[station.id] = pick + 1;
    if (!isMenu) this.currentTitleValue = trackDef.title;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(1, startTime + Math.max(0.05, fadeIn));
    gain.connect(output);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    // Kein Loop: nach dem Titelende wechselt der Sender zum nächsten Stück.
    source.loop = false;
    source.connect(gain);
    source.start(startTime);
    const track: TrackDeck = {
      stationIndex: RADIO_STATIONS.indexOf(station),
      gain,
      source,
      fadingUntil: null,
      isMenu,
      ended: false,
    };
    source.onended = () => {
      track.ended = true;
    };
    this.trackDecks.push(track);
    return track;
  }

  /** Nachrichten-/Labersender: Meldungen abwechseln, Untertitel setzen, kurz ansagen. */
  private updateTalk(active: boolean, dt: number): void {
    const station = RADIO_STATIONS[this.stationIndex];
    if (!isTalkStation(station)) return;
    if (!active) {
      this.talkTimer = 0;
      this.talkItemId = null;
      this.currentSubtitleValue = null;
      if (this.speechActive) {
        this.speechActive = false;
        cancelRadioSpeech();
      }
      return;
    }
    this.talkTimer -= Math.max(0, Number.isFinite(dt) ? dt : 0);
    if (this.talkItemId === null || this.talkTimer <= 0) {
      const item = pickNewsItem(this.talkStep, { weatherKind: this.weatherKind, festivalHeadline: this.festivalHeadline });
      this.talkStep += 1;
      this.talkItemId = item.id;
      this.talkTimer = TALK_ITEM_SECONDS;
      this.currentTitleValue = item.headline;
      this.currentSubtitleValue = item.text;
      this.speechActive = speakRadioNews(item.text);
    }
  }

  private startMenuTrackDeck(ctx: AudioContext, output: GainNode, startTime: number, fadeIn: number): TrackDeck | null {
    const buffer = getSample(ctx, MENU_TRACK_SAMPLE);
    if (!buffer) return null;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(1, startTime + Math.max(0.05, fadeIn));
    gain.connect(output);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start(startTime);
    this.menuTrack = { stationIndex: 0, gain, source, fadingUntil: null, isMenu: true, ended: false };
    return this.menuTrack;
  }

  private fadeOutTrackDeck(track: TrackDeck, now: number, fadeSec: number): void {
    if (track.fadingUntil !== null) return;
    const fade = Math.max(0.05, fadeSec);
    const end = now + fade;
    track.fadingUntil = end;
    try {
      track.gain.gain.cancelScheduledValues(now);
      track.gain.gain.setTargetAtTime(0.0001, now, Math.max(0.02, fade / 3));
      track.gain.gain.linearRampToValueAtTime(0.0001, end);
    } catch {
      // Parameter waren schon automatisiert.
    }
  }

  private destroyTrackDeck(track: TrackDeck): void {
    try {
      track.source.stop();
    } catch {
      // Quelle war schon gestoppt.
    }
    try {
      track.source.disconnect();
    } catch {
      // Node war schon getrennt.
    }
    try {
      track.gain.disconnect();
    } catch {
      // Node war schon getrennt.
    }
  }

  // ------------------------------------------------------------ Buss & Decks

  private buildBusses(ctx: AudioContext, musicBus: GainNode): void {
    const radioGain = ctx.createGain();
    radioGain.gain.value = 0;
    radioGain.connect(musicBus);
    const menuGain = ctx.createGain();
    menuGain.gain.value = 0;
    menuGain.connect(musicBus);
    this.radioGain = radioGain;
    this.menuGain = menuGain;
    this.ctx = ctx;
    this.lastRadioLevel = 0;
    this.lastMenuLevel = 0;
  }

  private createDeck(
    ctx: AudioContext,
    station: RadioStationDef,
    output: GainNode,
    startTime: number,
    fadeIn: number,
    initialStep: number,
    isMenu: boolean,
  ): RadioDeck {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(1, startTime + fadeIn);
    gain.connect(output);
    const stationIndex = RADIO_STATIONS.indexOf(station);
    const deck: RadioDeck = {
      stationIndex,
      output,
      gain,
      step: initialStep,
      nextStepTime: startTime,
      fadingUntil: null,
      isMenu,
      bedSources: [],
      bedNodes: [],
    };
    if (!isMenu && !isTalkStation(station)) {
      // Sequencer-Fallback für Musik: Titel trotzdem der Reihe nach durchzählen.
      const tracks = station.tracks ?? [];
      if (tracks.length > 0) {
        const cursor = this.stationTrackCursor[station.id] ?? 0;
        const pick = ((cursor % tracks.length) + tracks.length) % tracks.length;
        this.stationTrackCursor[station.id] = pick + 1;
        this.currentTitleValue = tracks[pick]!.title;
      }
    }
    if (station.style === 'lofi') this.startVinylBed(ctx, deck, startTime);
    return deck;
  }

  /** Sanftes Vinyl-Rauschen für den Lo-Fi-Sender. */
  private startVinylBed(ctx: AudioContext, deck: RadioDeck, startTime: number): void {
    const noise = this.audio.noiseBufferData;
    if (!noise) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1700;
    filter.Q.value = 0.4;
    const gain = ctx.createGain();
    gain.gain.value = 0.018;
    src.connect(filter).connect(gain).connect(deck.gain);
    src.start(startTime, Math.random() * 1.5);
    deck.bedSources.push(src);
    deck.bedNodes.push(filter, gain);
  }

  private fadeOutDeck(deck: RadioDeck, now: number, fadeSec: number): void {
    if (deck.fadingUntil !== null) return;
    const end = now + Math.max(0.05, fadeSec);
    deck.fadingUntil = end;
    try {
      deck.gain.gain.cancelScheduledValues(now);
      deck.gain.gain.setTargetAtTime(0.0001, now, Math.max(0.02, fadeSec / 3));
      deck.gain.gain.linearRampToValueAtTime(0.0001, end);
    } catch {
      // Parameter waren schon automatisiert.
    }
  }

  private destroyDeck(deck: RadioDeck): void {
    for (const src of deck.bedSources) {
      try {
        src.stop();
      } catch {
        // Quelle war schon gestoppt.
      }
      try {
        src.disconnect();
      } catch {
        // Node war schon getrennt.
      }
    }
    for (const node of deck.bedNodes) {
      try {
        node.disconnect();
      } catch {
        // Node war schon getrennt.
      }
    }
    try {
      deck.gain.disconnect();
    } catch {
      // Node war schon getrennt.
    }
    deck.bedSources = [];
    deck.bedNodes = [];
  }

  private scheduleDeck(ctx: AudioContext, deck: RadioDeck, now: number): void {
    const station = RADIO_STATIONS[deck.stationIndex];
    if (!station) return;
    const stepDur = 60 / station.bpm / 4;
    if (deck.nextStepTime === 0 || deck.nextStepTime < now - 0.25) {
      deck.nextStepTime = now + 0.05;
    }
    const until = Math.min(now + LOOKAHEAD_SEC, deck.fadingUntil ?? Number.POSITIVE_INFINITY);
    let guard = 0;
    while (deck.nextStepTime < until && guard < 8) {
      this.scheduleStep(deck, station, deck.step, deck.nextStepTime, stepDur);
      deck.step += 1;
      deck.nextStepTime += stepDur;
      guard += 1;
    }
    void ctx;
  }

  // ------------------------------------------------------------ Sequencer

  private scheduleStep(
    deck: RadioDeck,
    station: RadioStationDef,
    step: number,
    time: number,
    stepDur: number,
  ): void {
    const pos = sectionPositionAtStep(station, step);
    const section = pos.section;
    const s = pos.stepInBar;
    const chord = section.chords[pos.barInSection % section.chords.length];
    if (!chord) return;
    const dest = deck.gain;
    // Swing: ungerade 16tel etwas nach hinten schieben.
    const t = station.swing > 0 && s % 2 === 1 ? time + stepDur * station.swing : time;
    const pi = pos.barInSection * STEPS_PER_BAR + s;
    const pick = (pattern?: readonly number[]): number => {
      if (!pattern || pattern.length === 0) return -1;
      return pattern[pi % pattern.length] ?? -1;
    };

    if (pos.barInSection === 0 && s === 0 && section.startCrash) this.playCrash(t, dest);

    // Drums
    const openHit = pick(section.openHat);
    if (openHit > 0) this.playHat(t, station.style, dest, true);
    else if (pick(section.hat) > 0) this.playHat(t, station.style, dest, false);
    if (pick(section.kick) > 0) this.playKick(t, station.style, dest);
    if (pick(section.snare) > 0) this.playSnare(t, station.style, dest);

    // Bass
    const bassOffset = pick(section.bass);
    if (bassOffset >= 0) {
      const dur = stepDur * (station.style === 'lofi' ? 2.4 : 1.4);
      this.playBass(t, chord.root + bassOffset, dur, station.style, dest);
    }

    // Akkorde: Pad (Synthwave), E-Piano (Lo-Fi), Powerchords (Rock)
    if (section.pad && s === 0) {
      this.playPad(t, chord, stepDur * STEPS_PER_BAR * 0.96, dest);
    }
    if (section.keys && pick(section.keys) > 0) {
      this.playKeys(t, chord, stepDur * 6.5, dest);
    }
    if (section.guitarChords && pick(section.guitarChords) > 0) {
      this.playGuitar(t, chord.root + 12, stepDur * 2.2, dest, true, 0.05);
    } else if (section.guitar) {
      const riffOffset = pick(section.guitar);
      if (riffOffset >= 0) {
        this.playGuitar(t, chord.root + riffOffset, stepDur * 1.15, dest, false, 0.05);
      }
    }

    // Arpeggio
    if (section.arp) {
      const arpIndex = pick(section.arp);
      if (arpIndex >= 0) {
        const tone = chord.tones[arpIndex % chord.tones.length] ?? 0;
        this.playArp(t, chord.root + 12 + tone, stepDur * 0.95, station.style, dest);
      }
    }

    // Melodie
    if (section.lead) {
      const leadNote = pick(section.lead);
      if (leadNote >= 0) {
        this.playLead(t, leadNote, stepDur * 2.3, station.style, dest);
      }
    }
  }

  // ------------------------------------------------------------ Stimmen-Budget

  private pruneVoices(now: number): void {
    if (this.voiceEnds.length === 0) return;
    this.voiceEnds = this.voiceEnds.filter((end) => end > now - 0.02);
  }

  private reserveMany(time: number, end: number, essential: boolean, count: number): number {
    const soft = this.lowQuality ? 8 : 20;
    const hard = this.lowQuality ? 13 : 30;
    let active = 0;
    for (const e of this.voiceEnds) {
      if (e > time - 0.02) active += 1;
    }
    let reserved = 0;
    for (let i = 0; i < count; i += 1) {
      if (active >= hard) break;
      if (!essential && active >= soft) break;
      this.voiceEnds.push(end);
      active += 1;
      reserved += 1;
    }
    return reserved;
  }

  private reserveOne(time: number, end: number, essential: boolean): boolean {
    return this.reserveMany(time, end, essential, 1) === 1;
  }

  private disconnectLater(nodes: AudioNode[], last: AudioScheduledSourceNode): void {
    last.onended = () => {
      for (const node of nodes) {
        try {
          node.disconnect();
        } catch {
          // Node war schon getrennt.
        }
      }
    };
  }

  // ------------------------------------------------------------ Stimmen

  private playKick(t: number, style: RadioStyle, dest: GainNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const dur = style === 'lofi' ? 0.24 : 0.17;
    if (!this.reserveOne(t, t + dur, true)) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const peak = style === 'lofi' ? 0.36 : 0.44;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(style === 'lofi' ? 122 : 150, t);
    osc.frequency.exponentialRampToValueAtTime(style === 'lofi' ? 46 : 43, t + dur * 0.8);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    this.disconnectLater([osc, gain], osc);
  }

  private playSnare(t: number, style: RadioStyle, dest: GainNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const noise = this.audio.noiseBufferData;
    const dur = style === 'lofi' ? 0.18 : style === 'rock' ? 0.16 : 0.13;
    if (!this.reserveOne(t, t + dur, true)) return;
    const nodes: AudioNode[] = [];
    let last: AudioScheduledSourceNode | null = null;
    if (noise) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = style === 'lofi' ? 1250 : style === 'rock' ? 2100 : 1800;
      filter.Q.value = 0.8;
      const gain = ctx.createGain();
      const peak = style === 'lofi' ? 0.1 : style === 'rock' ? 0.17 : 0.14;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(peak, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filter).connect(gain).connect(dest);
      src.start(t, Math.random() * 1.2, dur + 0.02);
      nodes.push(src, filter, gain);
      last = src;
    }
    const osc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(style === 'lofi' ? 170 : 200, t);
    osc.frequency.exponentialRampToValueAtTime(108, t + 0.07);
    bodyGain.gain.setValueAtTime(0.0001, t);
    bodyGain.gain.exponentialRampToValueAtTime(style === 'lofi' ? 0.08 : 0.1, t + 0.005);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(bodyGain).connect(dest);
    osc.start(t);
    osc.stop(t + 0.11);
    if (!last) {
      last = osc;
      nodes.push(osc, bodyGain);
    } else {
      this.disconnectLater([osc, bodyGain], osc);
    }
    this.disconnectLater(nodes, last);
  }

  private playHat(t: number, style: RadioStyle, dest: GainNode, open: boolean): void {
    const ctx = this.ctx;
    const noise = this.audio.noiseBufferData;
    if (!ctx || !noise) return;
    const dur = open ? 0.17 : 0.05;
    if (!this.reserveOne(t, t + dur, true)) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = open ? (style === 'lofi' ? 4200 : 6500) : style === 'lofi' ? 5000 : 7200;
    const gain = ctx.createGain();
    const peak = (style === 'lofi' ? 0.026 : 0.042) * (open ? 0.8 : 1);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(dest);
    src.start(t, Math.random() * 1.6, dur + 0.02);
    this.disconnectLater([src, filter, gain], src);
  }

  private playCrash(t: number, dest: GainNode): void {
    const ctx = this.ctx;
    const noise = this.audio.noiseBufferData;
    if (!ctx || !noise) return;
    const dur = 0.6;
    if (!this.reserveOne(t, t + dur, false)) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 4200;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.045, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(dest);
    src.start(t, Math.random(), dur + 0.02);
    this.disconnectLater([src, filter, gain], src);
  }

  private playBass(t: number, midi: number, duration: number, style: RadioStyle, dest: GainNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.reserveOne(t, t + duration, true)) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = style === 'lofi' ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(midiToFreq(midi), t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(style === 'lofi' ? 360 : style === 'rock' ? 850 : 620, t);
    filter.Q.value = style === 'lofi' ? 0.7 : 1.1;
    const peak = style === 'rock' ? 0.15 : style === 'lofi' ? 0.19 : 0.15;
    const attack = style === 'lofi' ? 0.025 : 0.008;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + attack);
    gain.gain.setValueAtTime(peak, t + Math.max(attack, duration * 0.72));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(filter).connect(gain).connect(dest);
    osc.start(t);
    osc.stop(t + duration + 0.03);
    this.disconnectLater([osc, filter, gain], osc);
  }

  private playArp(t: number, midi: number, duration: number, style: RadioStyle, dest: GainNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.reserveOne(t, t + duration, false)) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = style === 'lofi' ? 'triangle' : style === 'synthwave' ? 'square' : 'sawtooth';
    osc.frequency.setValueAtTime(midiToFreq(midi), t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(style === 'lofi' ? 1400 : style === 'rock' ? 1900 : 2500, t);
    const peak = style === 'lofi' ? 0.032 : style === 'rock' ? 0.034 : 0.04;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(filter).connect(gain).connect(dest);
    osc.start(t);
    osc.stop(t + duration + 0.02);
    this.disconnectLater([osc, filter, gain], osc);
  }

  /** Synthwave-Pad: weiche, leicht verstimmte Sägezahn-Akkorde über einen Takt. */
  private playPad(t: number, chord: RadioChord, duration: number, dest: GainNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const count = this.reserveMany(t, t + duration, false, chord.tones.length);
    if (count <= 0) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1350;
    filter.Q.value = 0.6;
    const busGain = ctx.createGain();
    const peak = 0.022;
    busGain.gain.setValueAtTime(0.0001, t);
    busGain.gain.linearRampToValueAtTime(peak, t + 0.14);
    busGain.gain.setValueAtTime(peak, t + Math.max(0.15, duration - 0.28));
    busGain.gain.linearRampToValueAtTime(0.0001, t + duration);
    filter.connect(busGain).connect(dest);
    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < count; i += 1) {
      const tone = chord.tones[i] ?? 0;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(chord.root + 12 + tone), t);
      osc.detune.value = (i % 2 === 0 ? 1 : -1) * 5;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + duration + 0.04);
      oscs.push(osc);
    }
    const last = oscs[oscs.length - 1];
    if (last) this.disconnectLater([...oscs, filter, busGain], last);
  }

  /** Lo-Fi E-Piano: warme Dreieck-Akkorde mit weichem Anschlag und langem Ausklang. */
  private playKeys(t: number, chord: RadioChord, duration: number, dest: GainNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const count = this.reserveMany(t, t + duration, false, chord.tones.length);
    if (count <= 0) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1150;
    filter.Q.value = 0.5;
    const busGain = ctx.createGain();
    const peak = 0.03;
    busGain.gain.setValueAtTime(0.0001, t);
    busGain.gain.linearRampToValueAtTime(peak, t + 0.025);
    busGain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    filter.connect(busGain).connect(dest);
    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < count; i += 1) {
      const tone = chord.tones[i] ?? 0;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(chord.root + 12 + tone), t);
      osc.detune.value = (i % 2 === 0 ? 1 : -1) * 4;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + duration + 0.04);
      oscs.push(osc);
    }
    const last = oscs[oscs.length - 1];
    if (last) this.disconnectLater([...oscs, filter, busGain], last);
  }

  /** Verzerrte Rock-Gitarre über Waveshaper (Einzelnote oder Powerchord). */
  private playGuitar(
    t: number,
    midi: number,
    duration: number,
    dest: GainNode,
    powerChord: boolean,
    peak: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const voices = powerChord ? 2 : 1;
    const count = this.reserveMany(t, t + duration, true, voices);
    if (count <= 0) return;
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.getRockCurve();
    shaper.oversample = '2x';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(powerChord ? 2400 : 2700, t);
    filter.frequency.exponentialRampToValueAtTime(powerChord ? 1300 : 1500, t + duration);
    filter.Q.value = 1.2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    gain.gain.setValueAtTime(peak, t + Math.max(0.01, duration * 0.55));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    shaper.connect(filter).connect(gain).connect(dest);
    const oscs: OscillatorNode[] = [];
    const offsets = powerChord ? [0, 7] : [0];
    for (let i = 0; i < count; i += 1) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(midi + (offsets[i] ?? 0)), t);
      osc.detune.value = i === 0 ? 3 : -3;
      osc.connect(shaper);
      osc.start(t);
      osc.stop(t + duration + 0.03);
      oscs.push(osc);
    }
    const last = oscs[oscs.length - 1];
    if (last) this.disconnectLater([...oscs, shaper, filter, gain], last);
  }

  private playLead(t: number, midi: number, duration: number, style: RadioStyle, dest: GainNode): void {
    if (style === 'rock') {
      this.playGuitar(t, midi, duration * 0.85, dest, false, 0.042);
      return;
    }
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.reserveOne(t, t + duration, false)) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = style === 'lofi' ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(midiToFreq(midi), t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(style === 'lofi' ? 1700 : 2500, t);
    const peak = style === 'lofi' ? 0.034 : 0.042;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    gain.gain.setValueAtTime(peak, t + Math.max(0.02, duration * 0.65));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(filter).connect(gain).connect(dest);
    osc.start(t);
    osc.stop(t + duration + 0.03);
    this.disconnectLater([osc, filter, gain], osc);
  }

  // ------------------------------------------------------------ Tuning & Hilfen

  /** Kurzes Sendersuch-/Tuning-Rauschen mit leiser Tonhöhen-Andeutung. */
  private playTuning(t: number, dest: GainNode): void {
    const ctx = this.ctx;
    const noise = this.audio.noiseBufferData;
    if (!ctx || !noise) return;
    if (t - this.lastTuningTime < 0.12) return;
    this.lastTuningTime = t;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.1;
    filter.frequency.setValueAtTime(700, t);
    filter.frequency.exponentialRampToValueAtTime(2300, t + 0.18);
    filter.frequency.exponentialRampToValueAtTime(1100, t + 0.42);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.075, t + 0.03);
    gain.gain.setValueAtTime(0.075, t + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    src.connect(filter).connect(gain).connect(dest);
    src.start(t, Math.random());
    src.stop(t + 0.55);
    this.disconnectLater([src, filter, gain], src);

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1250, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.28);
    oscGain.gain.setValueAtTime(0.0001, t);
    oscGain.gain.exponentialRampToValueAtTime(0.022, t + 0.04);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    osc.connect(oscGain).connect(dest);
    osc.start(t);
    osc.stop(t + 0.34);
    this.disconnectLater([osc, oscGain], osc);
  }

  private getRockCurve(): Float32Array<ArrayBuffer> {
    if (!this.rockCurve) this.rockCurve = makeDistortionCurve(26);
    return this.rockCurve;
  }
}
