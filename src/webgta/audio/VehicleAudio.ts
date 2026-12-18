import type { AudioEngine } from '../core/AudioEngine';

/**
 * Motorsound & Fahrgeräusche für das Fahrzeugmodul.
 * Eigener Web-Audio-Graph (startet erst nach der ersten Nutzer-Eingabe):
 * - Motor: zwei Oszillatoren (Sägezahn + Rechteck) + Rauschbett → Tiefpass → Gain
 * - Reifenquietschen: Rauschbett → schmaler Bandpass
 * - Sirene: Dreieck-Oszillator mit LFO (Wail)
 * - Aufprall / Explosion: Rauschburst + Sub-Thump (nutzt vorhandene AudioEngine, wenn aktiv)
 */

interface EngineUpdate {
  rpm: number;
  load: number;
  speed: number;
  slip: number;
  nitro: boolean;
  siren: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export class VehicleAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private oscMain: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private engineNoiseGain: GainNode | null = null;

  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  private sirenOsc: OscillatorNode | null = null;
  private sirenLfo: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;

  private started = false;
  private disposed = false;
  private readonly audioEngine: AudioEngine | null;

  constructor(audioEngine: AudioEngine | null = null) {
    this.audioEngine = audioEngine;
  }

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /** Muss aus einer Nutzer-Geste aufgerufen werden (erste Eingabe). */
  async unlock(): Promise<boolean> {
    if (this.disposed) return false;
    if (!this.ctx) {
      const Ctor =
        typeof window !== 'undefined'
          ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
          : undefined;
      if (!Ctor) return false;
      try {
        this.ctx = new Ctor({ latencyHint: 'interactive' });
      } catch {
        return false;
      }
      this.buildGraph(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        return false;
      }
    }
    return this.ctx.state === 'running';
  }

  private buildGraph(ctx: AudioContext): void {
    const master = ctx.createGain();
    master.gain.value = 0.55;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 20;
    compressor.ratio.value = 5;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.2;
    master.connect(compressor).connect(ctx.destination);
    this.master = master;

    // Rauschpuffer (2 s weißes Rauschen)
    const length = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;

    // ---------------------------------------------------------------- Motor
    const oscMain = ctx.createOscillator();
    const oscSub = ctx.createOscillator();
    oscMain.type = 'sawtooth';
    oscSub.type = 'square';
    oscMain.frequency.value = 55;
    oscSub.frequency.value = 27.5;

    const mainGain = ctx.createGain();
    mainGain.gain.value = 0.6;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.35;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 1.1;

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;

    // Rauschbett für Ansaug-/Auspuffgeräusch
    const engineNoise = ctx.createBufferSource();
    engineNoise.buffer = buffer;
    engineNoise.loop = true;
    const engineNoiseFilter = ctx.createBiquadFilter();
    engineNoiseFilter.type = 'bandpass';
    engineNoiseFilter.frequency.value = 220;
    engineNoiseFilter.Q.value = 0.7;
    const engineNoiseGain = ctx.createGain();
    engineNoiseGain.gain.value = 0.1;

    oscMain.connect(mainGain).connect(filter);
    oscSub.connect(subGain).connect(filter);
    engineNoise.connect(engineNoiseFilter).connect(engineNoiseGain).connect(filter);
    filter.connect(engineGain).connect(master);

    oscMain.start();
    oscSub.start();
    engineNoise.start();

    this.oscMain = oscMain;
    this.oscSub = oscSub;
    this.engineFilter = filter;
    this.engineGain = engineGain;
    this.engineNoiseGain = engineNoiseGain;

    // ---------------------------------------------------------------- Reifen
    const tireSource = ctx.createBufferSource();
    tireSource.buffer = buffer;
    tireSource.loop = true;
    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.value = 1250;
    tireFilter.Q.value = 4.5;
    const tireGain = ctx.createGain();
    tireGain.gain.value = 0;
    tireSource.connect(tireFilter).connect(tireGain).connect(master);
    tireSource.start();
    this.tireFilter = tireFilter;
    this.tireGain = tireGain;

    // ---------------------------------------------------------------- Sirene
    const sirenOsc = ctx.createOscillator();
    sirenOsc.type = 'triangle';
    sirenOsc.frequency.value = 780;
    const sirenLfo = ctx.createOscillator();
    sirenLfo.type = 'sine';
    sirenLfo.frequency.value = 0.7;
    const sirenLfoGain = ctx.createGain();
    sirenLfoGain.gain.value = 260;
    sirenLfo.connect(sirenLfoGain).connect(sirenOsc.frequency);
    const sirenGain = ctx.createGain();
    sirenGain.gain.value = 0;
    sirenOsc.connect(sirenGain).connect(master);
    sirenOsc.start();
    sirenLfo.start();
    this.sirenOsc = sirenOsc;
    this.sirenLfo = sirenLfo;
    this.sirenGain = sirenGain;

    this.started = true;
  }

  /** Wird jeden Frame aufgerufen. */
  update(dt: number, state: EngineUpdate): void {
    const ctx = this.ctx;
    if (!ctx || !this.started || this.disposed) return;
    const now = ctx.currentTime;
    const safeDt = clamp(dt, 0.0001, 0.1);
    const rpm = clamp(Number.isFinite(state.rpm) ? state.rpm : 850, 700, 7800);
    const load = clamp(state.load, 0, 1);
    const slip = clamp(state.slip, 0, 1);
    const speed = Math.max(0, state.speed);

    if (this.oscMain && this.oscSub && this.engineFilter && this.engineGain) {
      const baseFreq = rpm / 30;
      this.oscMain.frequency.setTargetAtTime(baseFreq, now, 0.03);
      this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.03);
      const cutoff = 280 + load * 1500 + rpm * 0.12 + (state.nitro ? 750 : 0);
      this.engineFilter.frequency.setTargetAtTime(Math.min(5200, cutoff), now, 0.04);
      const targetGain = 0.045 + load * 0.075 + (rpm / 7800) * 0.025 + (state.nitro ? 0.03 : 0);
      this.engineGain.gain.setTargetAtTime(targetGain, now, 0.05);
    }
    if (this.engineNoiseGain) {
      this.engineNoiseGain.gain.setTargetAtTime(0.04 + load * 0.11 + (state.nitro ? 0.06 : 0), now, 0.05);
    }

    if (this.tireFilter && this.tireGain) {
      const amount = clamp(slip * clamp(speed / 10, 0, 1), 0, 1);
      this.tireFilter.frequency.setTargetAtTime(1000 + amount * 750, now, 0.05);
      this.tireGain.gain.setTargetAtTime(amount * 0.22, now, 0.04);
    }

    if (this.sirenGain && this.sirenLfo) {
      this.sirenLfo.frequency.setTargetAtTime(0.65 + clamp(speed / 60, 0, 0.6), now, 0.2);
      this.sirenGain.gain.setTargetAtTime(state.siren ? 0.07 : 0, now, 0.12);
    }
    void safeDt;
  }

  /** Motor aus (z. B. Fahrzeug explodiert / verlassen). */
  silenceEngine(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, now, 0.12);
    this.tireGain?.gain.setTargetAtTime(0, now, 0.08);
    this.sirenGain?.gain.setTargetAtTime(0, now, 0.15);
  }

  playImpact(strength: number): void {
    if (this.audioEngine?.ready) {
      this.audioEngine.playImpact(clamp(strength, 0.4, 1.8), true);
      return;
    }
    const ctx = this.ctx;
    const master = this.master;
    const buffer = this.noiseBuffer;
    if (!ctx || !master || !buffer) return;
    const now = ctx.currentTime;
    const amount = clamp(strength, 0.3, 2);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1900, now);
    filter.Q.value = 2.5;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.34 * amount, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    source.connect(filter).connect(gain).connect(master);
    source.start(now, Math.random() * 1.5, 0.25);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(120, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    thumpGain.gain.setValueAtTime(0.28 * amount, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    thump.connect(thumpGain).connect(master);
    thump.start(now);
    thump.stop(now + 0.18);
    thump.onended = () => {
      thump.disconnect();
      thumpGain.disconnect();
    };
  }

  playExplosion(): void {
    if (this.audioEngine?.ready) {
      this.audioEngine.playExplosion(1.1);
      return;
    }
    const ctx = this.ctx;
    const master = this.master;
    const buffer = this.noiseBuffer;
    if (!ctx || !master || !buffer) return;
    const now = ctx.currentTime;
    const duration = 1.25;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2000, now);
    filter.frequency.exponentialRampToValueAtTime(70, now + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.9, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter).connect(gain).connect(master);
    source.start(now, Math.random());
    source.stop(now + duration + 0.05);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(82, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + duration * 0.7);
    subGain.gain.setValueAtTime(0.75, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.8);
    sub.connect(subGain).connect(master);
    sub.start(now);
    sub.stop(now + duration * 0.85);
    sub.onended = () => {
      sub.disconnect();
      subGain.disconnect();
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.started = false;
    try {
      this.oscMain?.stop();
      this.oscSub?.stop();
      this.sirenOsc?.stop();
      this.sirenLfo?.stop();
    } catch {
      // Oszillatoren waren bereits gestoppt.
    }
    this.oscMain = null;
    this.oscSub = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.engineNoiseGain = null;
    this.tireFilter = null;
    this.tireGain = null;
    this.sirenOsc = null;
    this.sirenLfo = null;
    this.sirenGain = null;
    this.master = null;
    this.noiseBuffer = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) {
      void ctx.close().catch(() => {
        // Kontext war bereits geschlossen.
      });
    }
  }
}
