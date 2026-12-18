import type { AudioEngine } from '../core/AudioEngine';

/**
 * Prozedurales Autoradio: 3 fiktive Sender, komplett per Web-Audio-Synthese erzeugt.
 * Jeder Sender ist ein 16-Schritt-Sequencer (4 Takte = 64 Schritte Schleife) mit
 * Bass, Drums, Akkorden und Melodie. Die Planung läuft über die AudioContext-Zeit
 * (Lookahead ~0,14 s), nicht über Timer – dadurch bleibt der Takt auch bei
 * Frameschwankungen stabil. Alle Noten laufen über den Musik-Bus der AudioEngine
 * (Radio-Lautstärke) und damit über den Master-Kompressor.
 *
 * Sender (fiktiv, keine echten Marken oder Songs):
 *   1. Neonwelle 98.6   – Synthwave / Elektro (Arpeggios, Pad, treibender Bass)
 *   2. Hafenloft 87.9   – Lo-Fi / Hip-Hop (geswingte Beats, weiche Akkorde)
 *   3. Stahl & Strom 104.5 – Rock / Synth-Gitarren (Powerchords, Riff, treibende Drums)
 */

export type RadioStyle = 'synthwave' | 'lofi' | 'rock';

export interface RadioChord {
  /** Grundton als MIDI-Note (tiefe Lage für Bass). */
  readonly root: number;
  /** Akkordtöne als Halbton-Offsets vom Grundton. */
  readonly tones: readonly number[];
}

export interface RadioStationDef {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly bpm: number;
  readonly style: RadioStyle;
  /** Swing-Anteil auf ungeraden 16teln (0 = gerade). */
  readonly swing: number;
  /** 4 Akkorde, einer pro Takt. */
  readonly chords: readonly RadioChord[];
  /** 16 Schritte: Halbton-Offset vom Akkord-Grundton oder -1 (Pause). */
  readonly bass: readonly number[];
  /** 16 Schritte: Index in chord.tones oder -1 (Pause). */
  readonly arp: readonly number[];
  /** 32 Schritte (2 Takte): absolute MIDI-Note oder -1 (Pause). */
  readonly lead: readonly number[];
  readonly kick: readonly number[];
  readonly snare: readonly number[];
  readonly hat: readonly number[];
}

export const RADIO_STATIONS: readonly RadioStationDef[] = [
  {
    id: 'neonwelle',
    name: 'Neonwelle 98.6',
    tagline: 'Synthwave & Elektro',
    bpm: 112,
    style: 'synthwave',
    swing: 0,
    chords: [
      { root: 45, tones: [0, 3, 7, 12] }, // Am
      { root: 41, tones: [0, 4, 7, 12] }, // F
      { root: 48, tones: [0, 4, 7, 12] }, // C
      { root: 43, tones: [0, 4, 7, 12] }, // G
    ],
    bass: [0, -1, 0, -1, 0, -1, 12, -1, 0, -1, 0, -1, 0, -1, 7, -1],
    arp: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0, 1, 2, 3],
    lead: [
      69, -1, -1, 72, -1, -1, 76, -1, 74, -1, -1, 72, -1, -1, 69, -1,
      65, -1, -1, 69, -1, -1, 72, -1, 71, -1, -1, 74, -1, -1, 71, -1,
    ],
    kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
  },
  {
    id: 'hafenloft',
    name: 'Hafenloft 87.9',
    tagline: 'Lo-Fi & Hip-Hop',
    bpm: 84,
    style: 'lofi',
    swing: 0.22,
    chords: [
      { root: 41, tones: [0, 4, 7, 11] }, // Fmaj7
      { root: 38, tones: [0, 3, 7, 10] }, // Dm7
      { root: 43, tones: [0, 3, 7, 10] }, // Gm7
      { root: 36, tones: [0, 4, 7, 10] }, // C7
    ],
    bass: [0, -1, -1, 0, -1, -1, 7, -1, 0, -1, -1, 0, -1, -1, 7, -1],
    arp: [0, -1, -1, 2, -1, -1, 1, -1, 3, -1, -1, 2, -1, -1, 1, -1],
    lead: [
      72, -1, -1, -1, -1, -1, 69, -1, 67, -1, -1, -1, -1, -1, 65, -1,
      69, -1, -1, -1, -1, -1, 72, -1, 74, -1, -1, 72, -1, -1, 69, -1,
    ],
    kick: [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
  },
  {
    id: 'stahlstrom',
    name: 'Stahl & Strom 104.5',
    tagline: 'Rock & Synth-Gitarren',
    bpm: 132,
    style: 'rock',
    swing: 0,
    chords: [
      { root: 40, tones: [0, 7, 12] }, // Em (Powerchord)
      { root: 36, tones: [0, 7, 12] }, // C
      { root: 43, tones: [0, 7, 12] }, // G
      { root: 38, tones: [0, 7, 12] }, // D
    ],
    bass: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 7, 7],
    arp: [0, 1, 2, -1, 0, 1, 2, -1, 0, 1, 2, -1, 0, 1, 2, -1],
    lead: [
      64, -1, 67, -1, 69, -1, 67, -1, 64, -1, 67, -1, 71, -1, 69, -1,
      64, -1, 67, -1, 69, -1, 72, -1, 71, -1, 69, -1, 67, -1, 64, -1,
    ],
    kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
  },
];

/** -1 = Radio aus, 0..2 = Sender. R schaltet weiter: aus → 1 → 2 → 3 → aus. */
export function nextRadioStation(current: number): number {
  if (current < 0) return 0;
  if (current >= RADIO_STATIONS.length - 1) return -1;
  return current + 1;
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const STEPS_PER_BAR = 16;
const BARS_PER_LOOP = 4;
const LOOP_STEPS = STEPS_PER_BAR * BARS_PER_LOOP;
const LOOKAHEAD_SEC = 0.14;

export class RadioAudio {
  private readonly audio: AudioEngine;
  private ctx: AudioContext | null = null;
  private radioGain: GainNode | null = null;
  private stationIndex = -1;
  private muted = false;
  private inVehicle = false;
  private stepIndex = 0;
  private nextStepTime = 0;
  private lastGainTarget = -1;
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

  /** Radio an/aus je nach Fahrzeug (aussteigen = leiser/pausiert). */
  setInVehicle(inVehicle: boolean): void {
    if (this.inVehicle === inVehicle) return;
    this.inVehicle = inVehicle;
    if (!inVehicle) this.nextStepTime = 0;
  }

  /** R: aus → Sender 1 → 2 → 3 → aus. Liefert den neuen Sender-Index (-1 = aus). */
  cycleStation(): number {
    this.stationIndex = nextRadioStation(this.stationIndex);
    this.stepIndex = 0;
    this.nextStepTime = 0;
    return this.stationIndex;
  }

  /** M: Radio stumm/an. Liefert den neuen Stumm-Zustand. */
  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  /** Jeden Frame aufrufen (aus dem GameLoop). Plant fällige Schritte ein. */
  update(_dt: number): void {
    if (this.disposed) return;
    const ctx = this.audio.audioContext;
    const musicBus = this.audio.musicBusNode;
    if (!ctx || !musicBus) return;
    if (!this.radioGain) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(musicBus);
      this.radioGain = gain;
      this.ctx = ctx;
    }
    const now = ctx.currentTime;
    const audible = this.inVehicle && this.stationIndex >= 0 && !this.muted;
    const target = audible ? 1 : 0;
    if (target !== this.lastGainTarget) {
      this.lastGainTarget = target;
      this.radioGain.gain.setTargetAtTime(target, now, 0.07);
    }
    if (!audible) {
      this.nextStepTime = 0;
      return;
    }
    const station = RADIO_STATIONS[this.stationIndex];
    if (!station) return;
    const stepDur = 60 / station.bpm / 4;
    if (this.nextStepTime === 0 || this.nextStepTime < now - 0.25) {
      this.nextStepTime = now + 0.06;
    }
    let guard = 0;
    while (this.nextStepTime < now + LOOKAHEAD_SEC && guard < 8) {
      this.scheduleStep(station, this.stepIndex, this.nextStepTime, stepDur);
      this.stepIndex = (this.stepIndex + 1) % LOOP_STEPS;
      this.nextStepTime += stepDur;
      guard += 1;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.inVehicle = false;
    this.stationIndex = -1;
    this.nextStepTime = 0;
    if (this.radioGain) {
      try {
        this.radioGain.disconnect();
      } catch {
        // Node war schon getrennt.
      }
      this.radioGain = null;
    }
    this.ctx = null;
  }

  // ------------------------------------------------------------ Sequencer

  private scheduleStep(station: RadioStationDef, step: number, time: number, stepDur: number): void {
    const bar = Math.floor(step / STEPS_PER_BAR);
    const s = step % STEPS_PER_BAR;
    const chord = station.chords[bar % station.chords.length];
    if (!chord) return;
    // Swing: ungerade 16tel etwas nach hinten schieben.
    const t = station.swing > 0 && s % 2 === 1 ? time + stepDur * station.swing : time;

    if (station.kick[s]) this.playKick(t, station.style);
    if (station.snare[s]) this.playSnare(t, station.style);
    if (station.hat[s]) this.playHat(t, station.style);

    const bassOffset = station.bass[s] ?? -1;
    if (bassOffset >= 0) {
      this.playBass(t, chord.root + bassOffset, stepDur * (station.style === 'lofi' ? 1.7 : 0.9), station.style);
    }

    const arpIndex = station.arp[s] ?? -1;
    if (arpIndex >= 0) {
      const tone = chord.tones[arpIndex % chord.tones.length] ?? 0;
      this.playArp(t, chord.root + 12 + tone, stepDur * 0.9, station.style);
    }

    // Akkorde: Pad bei Taktbeginn (Synthwave/Lo-Fi), Powerchord-Stöße bei Rock.
    if (s === 0) {
      if (station.style === 'rock') {
        this.playPowerChord(t, chord, stepDur * 3.2);
        this.playPowerChord(t + stepDur * 8, chord, stepDur * 3.2);
      } else {
        this.playPad(t, chord, stepDur * STEPS_PER_BAR * 0.96, station.style);
      }
    }

    const leadNote = station.lead[step % station.lead.length] ?? -1;
    if (leadNote >= 0) {
      this.playLead(t, leadNote, stepDur * 2.2, station.style);
    }
  }

  // ------------------------------------------------------------ Stimmen

  private playKick(t: number, style: RadioStyle): void {
    const ctx = this.ctx;
    const dest = this.radioGain;
    if (!ctx || !dest) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const peak = style === 'lofi' ? 0.42 : style === 'rock' ? 0.5 : 0.46;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(style === 'lofi' ? 120 : 145, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.12);
    gain.gain.setValueAtTime(peak, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    osc.connect(gain).connect(dest);
    osc.start(t);
    osc.stop(t + 0.19);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  private playSnare(t: number, style: RadioStyle): void {
    const ctx = this.ctx;
    const dest = this.radioGain;
    const noise = this.audio.noiseBufferData;
    if (!ctx || !dest) return;
    const peak = style === 'lofi' ? 0.14 : 0.19;
    if (noise) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = style === 'lofi' ? 1300 : 1900;
      filter.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(peak, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (style === 'lofi' ? 0.16 : 0.12));
      src.connect(filter).connect(gain).connect(dest);
      src.start(t, Math.random() * 1.2, 0.2);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(style === 'lofi' ? 170 : 195, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.07);
    gain.gain.setValueAtTime(peak * 0.55, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(gain).connect(dest);
    osc.start(t);
    osc.stop(t + 0.1);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  private playHat(t: number, style: RadioStyle): void {
    const ctx = this.ctx;
    const dest = this.radioGain;
    const noise = this.audio.noiseBufferData;
    if (!ctx || !dest || !noise) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = style === 'lofi' ? 5200 : 7000;
    const gain = ctx.createGain();
    const peak = style === 'lofi' ? 0.045 : 0.06;
    gain.gain.setValueAtTime(peak, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    src.connect(filter).connect(gain).connect(dest);
    src.start(t, Math.random() * 1.5, 0.07);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  private playBass(t: number, midi: number, duration: number, style: RadioStyle): void {
    const ctx = this.ctx;
    const dest = this.radioGain;
    if (!ctx || !dest) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const freq = midiToFreq(midi);
    osc.type = style === 'lofi' ? 'triangle' : style === 'rock' ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(freq, t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(style === 'rock' ? 900 : style === 'lofi' ? 420 : 620, t);
    filter.Q.value = 1.1;
    const peak = style === 'rock' ? 0.17 : style === 'lofi' ? 0.2 : 0.16;
    const attack = style === 'lofi' ? 0.03 : 0.008;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + attack);
    gain.gain.setValueAtTime(peak, t + Math.max(attack, duration * 0.7));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(filter).connect(gain).connect(dest);
    osc.start(t);
    osc.stop(t + duration + 0.03);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  private playArp(t: number, midi: number, duration: number, style: RadioStyle): void {
    const ctx = this.ctx;
    const dest = this.radioGain;
    if (!ctx || !dest) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = style === 'lofi' ? 'triangle' : 'square';
    osc.frequency.setValueAtTime(midiToFreq(midi), t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(style === 'lofi' ? 1500 : 2400, t);
    const peak = style === 'lofi' ? 0.04 : 0.055;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(filter).connect(gain).connect(dest);
    osc.start(t);
    osc.stop(t + duration + 0.02);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  private playPad(t: number, chord: RadioChord, duration: number, style: RadioStyle): void {
    const ctx = this.ctx;
    const dest = this.radioGain;
    if (!ctx || !dest) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = style === 'lofi' ? 900 : 1400;
    filter.Q.value = 0.6;
    const busGain = ctx.createGain();
    const peak = style === 'lofi' ? 0.032 : 0.026;
    busGain.gain.setValueAtTime(0.0001, t);
    busGain.gain.linearRampToValueAtTime(peak, t + 0.09);
    busGain.gain.setValueAtTime(peak, t + Math.max(0.1, duration - 0.25));
    busGain.gain.linearRampToValueAtTime(0.0001, t + duration);
    filter.connect(busGain).connect(dest);

    const oscs: OscillatorNode[] = [];
    for (const tone of chord.tones) {
      const osc = ctx.createOscillator();
      osc.type = style === 'lofi' ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(chord.root + 12 + tone), t);
      osc.detune.value = (oscs.length % 2 === 0 ? 1 : -1) * 4;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + duration + 0.05);
      oscs.push(osc);
    }
    const last = oscs[oscs.length - 1];
    if (last) {
      last.onended = () => {
        for (const osc of oscs) osc.disconnect();
        filter.disconnect();
        busGain.disconnect();
      };
    }
  }

  private playPowerChord(t: number, chord: RadioChord, duration: number): void {
    const ctx = this.ctx;
    const dest = this.radioGain;
    if (!ctx || !dest) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2100, t);
    filter.frequency.exponentialRampToValueAtTime(900, t + duration);
    filter.Q.value = 1.4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.05, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    filter.connect(gain).connect(dest);

    const oscs: OscillatorNode[] = [];
    for (const tone of chord.tones) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(chord.root + 12 + tone), t);
      osc.detune.value = (oscs.length % 2 === 0 ? 1 : -1) * 6;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + duration + 0.03);
      oscs.push(osc);
    }
    const last = oscs[oscs.length - 1];
    if (last) {
      last.onended = () => {
        for (const osc of oscs) osc.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }
  }

  private playLead(t: number, midi: number, duration: number, style: RadioStyle): void {
    const ctx = this.ctx;
    const dest = this.radioGain;
    if (!ctx || !dest) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = style === 'lofi' ? 'triangle' : style === 'rock' ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(midiToFreq(midi), t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(style === 'rock' ? 2600 : 2200, t);
    const peak = style === 'lofi' ? 0.05 : 0.06;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    gain.gain.setValueAtTime(peak, t + Math.max(0.02, duration * 0.65));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(filter).connect(gain).connect(dest);
    osc.start(t);
    osc.stop(t + duration + 0.03);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }
}
