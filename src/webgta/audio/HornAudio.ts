import type { AudioEngine } from '../core/AudioEngine';

/**
 * Zweiklang-Hupe per Web-Audio-Synthese (keine Audiodateien).
 * - Auto: ca. 400 + 500 Hz, leicht gegeneinander verstimmt, Tiefpass, weiche Hülle.
 * - LKW: tiefer (ca. 290 + 365 Hz), stärker gefiltert, etwas längerer Angriff.
 * `start()` hält den Ton, `stop()` blendet ihn kurz aus. `playBlip()` ist ein kurzer
 * entfernter Hupfer für die Verkehrs-KI (Honk-Zähler).
 */

export type HornKind = 'car' | 'truck';

export interface HornConfig {
  readonly freqA: number;
  readonly freqB: number;
  readonly detuneA: number;
  readonly detuneB: number;
  readonly filterHz: number;
  readonly gain: number;
  readonly attack: number;
  readonly release: number;
}

export const HORN_CONFIG: Readonly<Record<HornKind, HornConfig>> = {
  car: {
    freqA: 400,
    freqB: 500,
    detuneA: 5,
    detuneB: -4,
    filterHz: 1900,
    gain: 0.15,
    attack: 0.018,
    release: 0.09,
  },
  truck: {
    freqA: 290,
    freqB: 365,
    detuneA: 4,
    detuneB: -5,
    filterHz: 1150,
    gain: 0.19,
    attack: 0.03,
    release: 0.12,
  },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export class HornAudio {
  private readonly audio: AudioEngine;
  private oscA: OscillatorNode | null = null;
  private oscB: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  private playing = false;
  private disposed = false;

  constructor(audio: AudioEngine) {
    this.audio = audio;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  /** Hupe halten (aus einer Nutzer-Geste oder solange die Taste gedrückt ist). */
  start(kind: HornKind = 'car'): void {
    if (this.disposed || this.playing) return;
    const ctx = this.audio.audioContext;
    const bus = this.audio.sfxBusNode;
    if (!ctx || !bus) return;
    const cfg = HORN_CONFIG[kind];
    const now = ctx.currentTime;

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    oscA.type = 'sawtooth';
    oscB.type = 'sawtooth';
    oscA.frequency.value = cfg.freqA;
    oscB.frequency.value = cfg.freqB;
    oscA.detune.value = cfg.detuneA;
    oscB.detune.value = cfg.detuneB;

    filter.type = 'lowpass';
    filter.frequency.value = cfg.filterHz;
    filter.Q.value = 0.9;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(cfg.gain, now + cfg.attack);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain).connect(bus);
    oscA.start(now);
    oscB.start(now);

    this.oscA = oscA;
    this.oscB = oscB;
    this.filter = filter;
    this.gain = gain;
    this.playing = true;
  }

  /** Hupe loslassen (kurze Ausblendung, dann Nodes freigeben). */
  stop(): void {
    if (!this.playing) return;
    this.playing = false;
    const ctx = this.audio.audioContext;
    const oscA = this.oscA;
    const oscB = this.oscB;
    const filter = this.filter;
    const gain = this.gain;
    this.oscA = null;
    this.oscB = null;
    this.filter = null;
    this.gain = null;
    if (!ctx || !oscA || !oscB || !filter || !gain) return;
    const now = ctx.currentTime;
    const release = 0.1;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0.0001, now, release / 3);
      oscA.stop(now + release + 0.05);
      oscB.stop(now + release + 0.05);
    } catch {
      // Oszillatoren waren schon gestoppt.
    }
    const cleanup = (): void => {
      oscA.disconnect();
      oscB.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    oscA.onended = cleanup;
  }

  /** Kurzer, entfernter Hupfer (z. B. Verkehrs-KI). */
  playBlip(kind: HornKind = 'car', volume = 0.5): void {
    if (this.disposed) return;
    const ctx = this.audio.audioContext;
    const bus = this.audio.sfxBusNode;
    if (!ctx || !bus) return;
    const cfg = HORN_CONFIG[kind];
    const now = ctx.currentTime;
    const level = clamp(volume, 0, 1) * 0.07;
    const duration = 0.16;

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    oscA.type = 'sawtooth';
    oscB.type = 'sawtooth';
    oscA.frequency.value = cfg.freqA;
    oscB.frequency.value = cfg.freqB;
    oscA.detune.value = cfg.detuneA;
    oscB.detune.value = cfg.detuneB;
    filter.type = 'lowpass';
    filter.frequency.value = cfg.filterHz * 0.55;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(level, now + 0.015);
    gain.gain.setValueAtTime(level, now + duration - 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain).connect(bus);
    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + duration + 0.02);
    oscB.stop(now + duration + 0.02);
    oscA.onended = () => {
      oscA.disconnect();
      oscB.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
  }
}
