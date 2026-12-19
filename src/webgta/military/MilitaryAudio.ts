/**
 * Synthetische Militär-Sounds (Kanone, Rakete, MG, Flares, Nachladen) auf dem
 * vorhandenen AudioContext der AudioEngine (keine neuen Asset-Dateien).
 */
import type { AudioEngine } from '../core/AudioEngine';

export class MilitaryAudio {
  private readonly engine: AudioEngine;
  private disposed = false;

  constructor(engine: AudioEngine) {
    this.engine = engine;
  }

  private get ctx(): AudioContext | null {
    return this.disposed ? null : this.engine.audioContext;
  }

  private get bus(): GainNode | null {
    return this.disposed ? null : this.engine.sfxBusNode;
  }

  private get noise(): AudioBuffer | null {
    return this.disposed ? null : this.engine.noiseBufferData;
  }

  private noiseBurst(duration: number, cutoff: number, gain: number, sweepTo?: number): void {
    const ctx = this.ctx;
    const bus = this.bus;
    const noise = this.noise;
    if (!ctx || !bus || !noise) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, now);
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), now + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    src.connect(filter).connect(g).connect(bus);
    src.start(now, Math.random() * 0.4, duration + 0.05);
    src.stop(now + duration + 0.06);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      g.disconnect();
    };
  }

  private tone(freqStart: number, freqEnd: number, duration: number, gain: number, type: OscillatorType = 'sine'): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(g).connect(bus);
    osc.start(now);
    osc.stop(now + duration + 0.02);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
  }

  /** Schwerer Kanonenschuss: tiefer Bauch + Druckwelle. */
  playCannon(): void {
    this.tone(95, 32, 0.5, 0.85, 'sine');
    this.noiseBurst(0.55, 900, 0.75, 120);
    this.tone(160, 48, 0.18, 0.35, 'triangle');
  }

  /** Raketenstart: Zischen mit steigender Tonhöhe. */
  playRocket(): void {
    this.noiseBurst(0.7, 600, 0.55, 3200);
    this.tone(240, 620, 0.35, 0.18, 'sawtooth');
  }

  /** Bord-/Dach-MG: kurzer, trockener Knall. */
  playMg(): void {
    this.noiseBurst(0.075, 2400, 0.4, 700);
    this.tone(180, 70, 0.06, 0.22, 'square');
  }

  /** Täuschkörper: helles Zischen. */
  playFlare(): void {
    this.noiseBurst(0.45, 5200, 0.28, 1800);
  }

  /** Nachladen: mechanisches Klicken. */
  playReload(): void {
    this.tone(420, 260, 0.05, 0.16, 'square');
    this.noiseBurst(0.06, 1800, 0.16);
  }

  dispose(): void {
    this.disposed = true;
  }
}
