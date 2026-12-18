/**
 * Eigener Sound für Boote, Flugzeuge und Helikopter.
 * Nutzt die vorhandenen CC0-Aufnahmen (aircraft_heli.mp3, aircraft_plane.mp3, engine_car_2.mp3)
 * als Schleifen und baut zusätzlich eine kleine Synthese (Boat-Motor, Wind, Rotor-Wummern),
 * damit der Sound auch ohne geladene Dateien funktioniert.
 * Startet erst nach der ersten Nutzer-Geste (Browser-Autoplay-Regel).
 */

export type AirWaterSoundKind = 'boat' | 'sail' | 'jetski' | 'plane' | 'heli' | 'none';

export interface AirWaterSoundState {
  kind: AirWaterSoundKind;
  /** 0..1 Gas / Kollektiv / Zyklik. */
  power: number;
  /** 0..1 Tempo. */
  speed: number;
  /** 0..1 Rotordrehzahl (Heli). */
  rotor: number;
  /** 0..1 Wind/Turbulenz. */
  wind: number;
  /** true = gedämpft (Pause/Menü). */
  muted: boolean;
}

const SAMPLE_FILES: Record<'heli' | 'plane' | 'engine', string> = {
  heli: '/assets/webgta/audio/aircraft_heli.mp3',
  plane: '/assets/webgta/audio/aircraft_plane.mp3',
  engine: '/assets/webgta/audio/engine_car_2.mp3',
};

export class AirWaterAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private samples: Partial<Record<'heli' | 'plane' | 'engine', AudioBuffer>> = {};
  private samplesRequested = false;

  private boatOsc: OscillatorNode | null = null;
  private boatGain: GainNode | null = null;
  private boatFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private rotorOsc: OscillatorNode | null = null;
  private rotorGain: GainNode | null = null;

  private sampleSource: AudioBufferSourceNode | null = null;
  private sampleGain: GainNode | null = null;
  private sampleKind: 'heli' | 'plane' | 'engine' | null = null;

  private started = false;
  private disposed = false;
  private readonly onGesture = (): void => {
    void this.unlock();
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.onGesture, { capture: true });
      window.addEventListener('keydown', this.onGesture, { capture: true });
    }
  }

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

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
    void this.loadSamples();
    return this.ctx.state === 'running';
  }

  private buildGraph(ctx: AudioContext): void {
    const master = ctx.createGain();
    master.gain.value = 0.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 5;
    master.connect(comp).connect(ctx.destination);
    this.master = master;

    // Rauschpuffer für Wind
    const len = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;

    // Bootsmotor (Sägezahn, tief)
    const boatOsc = ctx.createOscillator();
    boatOsc.type = 'sawtooth';
    boatOsc.frequency.value = 55;
    const boatFilter = ctx.createBiquadFilter();
    boatFilter.type = 'lowpass';
    boatFilter.frequency.value = 420;
    const boatGain = ctx.createGain();
    boatGain.gain.value = 0;
    boatOsc.connect(boatFilter).connect(boatGain).connect(master);
    boatOsc.start();
    this.boatOsc = boatOsc;
    this.boatFilter = boatFilter;
    this.boatGain = boatGain;

    // Rotor-Wummern (Heli)
    const rotorOsc = ctx.createOscillator();
    rotorOsc.type = 'triangle';
    rotorOsc.frequency.value = 22;
    const rotorGain = ctx.createGain();
    rotorGain.gain.value = 0;
    rotorOsc.connect(rotorGain).connect(master);
    rotorOsc.start();
    this.rotorOsc = rotorOsc;
    this.rotorGain = rotorGain;

    // Wind (gefiltertes Rauschen)
    const wind = ctx.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.7;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(master);
    wind.start();
    this.windFilter = windFilter;
    this.windGain = windGain;

    // Schleife für echte Aufnahmen (Heli/Flugzeug/Motor)
    const sampleGain = ctx.createGain();
    sampleGain.gain.value = 0;
    sampleGain.connect(master);
    this.sampleGain = sampleGain;
    this.started = true;
  }

  private async loadSamples(): Promise<void> {
    if (this.samplesRequested || !this.ctx) return;
    this.samplesRequested = true;
    const ctx = this.ctx;
    for (const key of Object.keys(SAMPLE_FILES) as Array<'heli' | 'plane' | 'engine'>) {
      try {
        const response = await fetch(SAMPLE_FILES[key]);
        if (!response.ok) continue;
        const array = await response.arrayBuffer();
        const decoded = await ctx.decodeAudioData(array);
        this.samples[key] = decoded;
      } catch {
        // Ohne Aufnahme bleibt die Synthese.
      }
    }
  }

  private ensureSampleLoop(kind: 'heli' | 'plane' | 'engine' | null): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.sampleGain) return;
    if (kind === this.sampleKind) return;
    if (this.sampleSource) {
      try {
        this.sampleSource.stop();
      } catch {
        // schon gestoppt
      }
      this.sampleSource.disconnect();
      this.sampleSource = null;
    }
    this.sampleKind = kind;
    if (!kind) return;
    const buffer = this.samples[kind];
    if (!buffer) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(this.sampleGain);
    try {
      source.start();
    } catch {
      // Kontext noch nicht bereit
    }
    this.sampleSource = source;
  }

  update(state: AirWaterSoundState): void {
    if (this.disposed || !this.ctx || !this.started) return;
    const t = this.ctx.currentTime;
    const mute = state.muted ? 0 : 1;
    const power = Math.max(0, Math.min(1, state.power));
    const speed = Math.max(0, Math.min(1, state.speed));
    const rotor = Math.max(0, Math.min(1, state.rotor));
    const wind = Math.max(0, Math.min(1, state.wind));

    // Bootsmotor nur bei Motorboot/Jetski
    const boatOn = state.kind === 'boat' || state.kind === 'jetski';
    if (this.boatOsc && this.boatGain && this.boatFilter) {
      const base = state.kind === 'jetski' ? 78 : 46;
      this.boatOsc.frequency.setTargetAtTime(base + power * 70 + speed * 55, t, 0.12);
      this.boatFilter.frequency.setTargetAtTime(260 + power * 900 + speed * 600, t, 0.15);
      const gain = boatOn ? (0.1 + power * 0.2 + speed * 0.08) * mute : 0;
      this.boatGain.gain.setTargetAtTime(gain, t, 0.12);
    }

    // Rotor
    if (this.rotorOsc && this.rotorGain) {
      const heli = state.kind === 'heli';
      this.rotorOsc.frequency.setTargetAtTime(14 + rotor * 20, t, 0.2);
      this.rotorGain.gain.setTargetAtTime(heli ? (0.05 + rotor * 0.18) * mute : 0, t, 0.15);
    }

    // Wind (Flügel/Rotor/offenes Boot)
    if (this.windGain && this.windFilter) {
      const air = state.kind === 'plane' || state.kind === 'heli';
      const target = air ? wind * 0.22 * mute : (state.kind === 'boat' || state.kind === 'jetski' ? speed * 0.06 * mute : 0);
      this.windGain.gain.setTargetAtTime(target, t, 0.2);
      this.windFilter.frequency.setTargetAtTime(air ? 520 + wind * 900 : 700, t, 0.2);
    }

    // Echte Aufnahmen: Heli, Flugzeug, Motorboot
    const wantKind: 'heli' | 'plane' | 'engine' | null =
      state.kind === 'heli' ? 'heli' : state.kind === 'plane' ? 'plane' : boatOn ? 'engine' : null;
    this.ensureSampleLoop(wantKind);
    if (this.sampleSource && this.sampleGain) {
      const rate =
        wantKind === 'plane'
          ? 0.85 + power * 0.45
          : wantKind === 'heli'
            ? 0.9 + rotor * 0.25
            : 0.8 + power * 0.55 + speed * 0.2;
      this.sampleSource.playbackRate.setTargetAtTime(rate, t, 0.15);
      const gain =
        wantKind === 'plane'
          ? (0.05 + power * 0.2 + speed * 0.08) * mute
          : wantKind === 'heli'
            ? (0.04 + rotor * 0.16 + power * 0.05) * mute
            : (0.06 + power * 0.16 + speed * 0.06) * mute;
      this.sampleGain.gain.setTargetAtTime(gain, t, 0.15);
    }
  }

  /** Spielt einen kurzen Aufprall (Landung/Aufsetzen). */
  playThud(strength = 0.6): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.started) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.22);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.02, Math.min(0.5, strength * 0.35)), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('pointerdown', this.onGesture, { capture: true });
    window.removeEventListener('keydown', this.onGesture, { capture: true });
    try {
      this.sampleSource?.stop();
      this.boatOsc?.stop();
      this.rotorOsc?.stop();
    } catch {
      // schon gestoppt
    }
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}
