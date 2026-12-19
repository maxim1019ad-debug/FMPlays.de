import type { AudioEngine } from '../core/AudioEngine';
import { LAND_MAX_X, RURAL_LAKE, RURAL_LAKE as LAKE } from './ruralPlan';

/**
 * Land-Ambience für den Landkreis Kiefernbrunn (Vögel, Wind, Wasser, Grillen nachts).
 * Nutzt denselben AudioContext und Ambience-Bus wie die Stadt-Geräusche (Lautstärke-Einstellung
 * wirkt automatisch). Auf niedriger Qualität seltener/leiser, keine zusätzlichen Quellen.
 */
export class RuralAmbience {
  private readonly audio: AudioEngine;
  private built = false;
  private disposed = false;
  private windGain: GainNode | null = null;
  private waterGain: GainNode | null = null;
  private cricketGain: GainNode | null = null;
  private sources: AudioBufferSourceNode[] = [];
  private oscillators: OscillatorNode[] = [];
  private nodes: AudioNode[] = [];
  private birdTimer = 2.5;
  private lastRural = -1;
  private lastWater = -1;
  private lastNight = -1;

  constructor(audio: AudioEngine) {
    this.audio = audio;
  }

  private makeNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const existing = this.audio.noiseBufferData;
    if (existing) return existing;
    const len = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
    return buffer;
  }

  private build(ctx: AudioContext, bus: AudioNode): void {
    try {
      const noise = this.makeNoiseBuffer(ctx);
      // Wind: tiefpassgefiltertes Rauschen.
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noise;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 360;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windFilter).connect(windGain).connect(bus);
      windSrc.start();
      this.sources.push(windSrc);
      this.nodes.push(windFilter, windGain);
      this.windGain = windGain;

      // Wasser: bandpassgefiltertes Rauschen (See/Küste).
      const waterSrc = ctx.createBufferSource();
      waterSrc.buffer = noise;
      waterSrc.loop = true;
      const waterFilter = ctx.createBiquadFilter();
      waterFilter.type = 'bandpass';
      waterFilter.frequency.value = 900;
      waterFilter.Q.value = 0.7;
      const waterGain = ctx.createGain();
      waterGain.gain.value = 0;
      waterSrc.connect(waterFilter).connect(waterGain).connect(bus);
      waterSrc.start();
      this.sources.push(waterSrc);
      this.nodes.push(waterFilter, waterGain);
      this.waterGain = waterGain;

      // Grillen (Nacht): hoher Ton, per LFO gepulst.
      const cricketOsc = ctx.createOscillator();
      cricketOsc.type = 'triangle';
      cricketOsc.frequency.value = 4200;
      const cricketLfo = ctx.createOscillator();
      cricketLfo.type = 'square';
      cricketLfo.frequency.value = 22;
      const cricketLfoGain = ctx.createGain();
      cricketLfoGain.gain.value = 0.5;
      const cricketGain = ctx.createGain();
      cricketGain.gain.value = 0;
      cricketLfo.connect(cricketLfoGain).connect(cricketGain.gain);
      cricketOsc.connect(cricketGain).connect(bus);
      cricketOsc.start();
      cricketLfo.start();
      this.oscillators.push(cricketOsc, cricketLfo);
      this.nodes.push(cricketLfoGain, cricketGain);
      this.cricketGain = cricketGain;

      this.built = true;
    } catch {
      // Ohne AudioContext (z. B. Testumgebung) bleibt die Ambience einfach aus.
      this.built = false;
    }
  }

  private chirp(ctx: AudioContext, bus: AudioNode): void {
    try {
      const now = ctx.currentTime;
      const base = 1900 + Math.random() * 900;
      const notes = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < notes; i += 1) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const gain = ctx.createGain();
        const t0 = now + i * 0.13;
        osc.frequency.setValueAtTime(base * (1 + i * 0.06), t0);
        osc.frequency.exponentialRampToValueAtTime(base * 1.35, t0 + 0.08);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.05, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);
        osc.connect(gain).connect(bus);
        osc.start(t0);
        osc.stop(t0 + 0.12);
      }
    } catch {
      /* ignorieren */
    }
  }

  update(dt: number, x: number, z: number, nightFactor: number, lowQuality: boolean): void {
    if (this.disposed) return;
    const ctx = this.audio.audioContext;
    const bus = this.audio.ambienceBusNode;
    if (!ctx || !bus) return;
    if (!this.built) this.build(ctx, bus);
    if (!this.built) return;

    // 1 auf dem Land, weicher Übergang am Stadtrand.
    const rural = Math.max(0, Math.min(1, (-620 - x) / 180));
    const lakeDist = Math.hypot(x - LAKE.x, z - LAKE.z);
    const coast = z > 600 && x < LAND_MAX_X + 60 ? 1 : 0;
    const water = Math.max(
      Math.max(0, Math.min(1, 1 - lakeDist / 150)),
      coast * Math.max(0, Math.min(1, (z - 600) / 80)),
    ) * rural;
    const night = Math.max(0, Math.min(1, nightFactor));
    const now = ctx.currentTime;

    if (this.windGain && Math.abs(rural - this.lastRural) > 0.02) {
      this.lastRural = rural;
      this.windGain.gain.setTargetAtTime(rural * (lowQuality ? 0.1 : 0.16), now, 0.4);
    }
    if (this.waterGain && Math.abs(water - this.lastWater) > 0.02) {
      this.lastWater = water;
      this.waterGain.gain.setTargetAtTime(water * (lowQuality ? 0.1 : 0.17), now, 0.4);
    }
    if (this.cricketGain && Math.abs(night - this.lastNight) > 0.05) {
      this.lastNight = night;
      this.cricketGain.gain.setTargetAtTime(rural * night * (lowQuality ? 0.012 : 0.03), now, 0.6);
    }

    // Vogelrufe am Tag (nicht auf niedriger Qualität).
    if (!lowQuality && rural > 0.3 && night < 0.45) {
      this.birdTimer -= dt;
      if (this.birdTimer <= 0) {
        this.birdTimer = 1.6 + Math.random() * 3.4;
        this.chirp(ctx, bus);
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const src of this.sources) {
      try {
        src.stop();
      } catch {
        /* ignorieren */
      }
      src.disconnect();
    }
    for (const osc of this.oscillators) {
      try {
        osc.stop();
      } catch {
        /* ignorieren */
      }
      osc.disconnect();
    }
    for (const node of this.nodes) node.disconnect();
    this.sources = [];
    this.oscillators = [];
    this.nodes = [];
    void RURAL_LAKE;
  }
}
