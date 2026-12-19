import type { AudioEngine } from '../core/AudioEngine';
import { getSample, preloadSamples, type SampleName } from './SampleLibrary';
import {
  ENGINE_CLASS_GAIN,
  ENGINE_LOAD_STATES,
  ENGINE_SOUND_CLASSES,
  engineLayerPlaybackRate,
  engineLayerSample,
  engineLayerWeights,
  type EngineLoadState,
  type EngineSoundClass,
} from './urbanAudioLogic';

const CLASS_ENGINE_PRELOAD: readonly SampleName[] = ENGINE_SOUND_CLASSES.flatMap((cls) =>
  ENGINE_LOAD_STATES.map((state) => engineLayerSample(cls, state)),
);

interface ClassEngineLayer {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
}

interface ClassEngineGraph {
  cls: EngineSoundClass;
  layers: Record<EngineLoadState, ClassEngineLayer>;
}

/**
 * Motorsound & Fahrgeräusche für das Fahrzeugmodul.
 * Eigener Web-Audio-Graph (startet erst nach der ersten Nutzer-Eingabe):
 * - Motor: echte Motoraufnahme als Schleife, Drehzahl über playbackRate (Auto/LKW-Varianten)
 * - Reifenquietschen: echte Quatsch-Aufnahme, Pegel über Schlupf/Tempo
 * - Sirene: echte Sirenen-Schleife
 * - Aufprall / Explosion: Rauschburst + Sub-Thump (nutzt vorhandene AudioEngine, wenn aktiv)
 * Laden die Dateien nicht, bleiben die bisherigen Oszillator-/Rausch-Graphen als Fallback aktiv.
 */

interface EngineUpdate {
  rpm: number;
  load: number;
  speed: number;
  slip: number;
  nitro: boolean;
  siren: boolean;
  /** Fahrzeugart für die Motor-Variante (Standard: Auto). */
  engineKind?: 'car' | 'truck' | 'bike' | 'none';
  /** Tonhöhe aus dem Fahrzeugklassen-Profil (1 = neutral). */
  tone?: number;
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
  private oscHarm: OscillatorNode | null = null;
  private lopeOsc: OscillatorNode | null = null;
  private lopeGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private engineNoiseGain: GainNode | null = null;
  private loopSources: AudioBufferSourceNode[] = [];

  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  // Motorzustand für Lastwechsel (Schub bei Gaswegnehmen) und Fehlzündungen bei Schaden.
  private prevLoad = 0;
  private damage = 0;
  private misfireTimer = 1.2;
  private burbleCooldown = 0;

  private sirenOsc: OscillatorNode | null = null;
  private sirenLfo: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;

  // Echte Aufnahmen (werden nach dem Laden eingeblendet; Synthese dient als Fallback).
  private sampleEngineSource: AudioBufferSourceNode | null = null;
  private sampleEngineFilter: BiquadFilterNode | null = null;
  private sampleEngineGain: GainNode | null = null;
  private sampleEngineKind: 'car' | 'truck' | 'bike' | 'none' | null = null;
  private sampleTireSource: AudioBufferSourceNode | null = null;
  private sampleTireGain: GainNode | null = null;
  private sampleSirenSource: AudioBufferSourceNode | null = null;
  private sampleSirenGain: GainNode | null = null;

  // Klassenspezifischer Motor (vier Layer: Standgas, Beschleunigen, Dahinrollen, Gaswegnehmen).
  private requestedClass: EngineSoundClass | null = null;
  private classEngine: ClassEngineGraph | null = null;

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
    if (this.ctx.state === 'running') {
      preloadSamples(this.ctx, [
        'engine_car_1',
        'engine_car_2',
        'engine_truck',
        'tire_screech',
        'siren_wail',
        ...CLASS_ENGINE_PRELOAD,
      ]);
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
    const oscHarm = ctx.createOscillator();
    oscMain.type = 'sawtooth';
    oscSub.type = 'square';
    oscHarm.type = 'sawtooth';
    oscMain.frequency.value = 55;
    oscSub.frequency.value = 27.5;
    oscHarm.frequency.value = 110;

    const mainGain = ctx.createGain();
    mainGain.gain.value = 0.6;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.42;
    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.16;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    filter.Q.value = 1.15;

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;

    // Leichtes Motor-Lope (Pulsieren) für das tiefe Brummen im Stand.
    const lopeOsc = ctx.createOscillator();
    lopeOsc.type = 'sine';
    lopeOsc.frequency.value = 14;
    const lopeGain = ctx.createGain();
    lopeGain.gain.value = 0.006;
    lopeOsc.connect(lopeGain).connect(engineGain.gain);

    // Rauschbett für Ansaug-/Auspuffgeräusch
    const engineNoise = ctx.createBufferSource();
    engineNoise.buffer = buffer;
    engineNoise.loop = true;
    const engineNoiseFilter = ctx.createBiquadFilter();
    engineNoiseFilter.type = 'bandpass';
    engineNoiseFilter.frequency.value = 220;
    engineNoiseFilter.Q.value = 0.7;
    const engineNoiseGain = ctx.createGain();
    engineNoiseGain.gain.value = 0.06;

    oscMain.connect(mainGain).connect(filter);
    oscSub.connect(subGain).connect(filter);
    oscHarm.connect(harmGain).connect(filter);
    engineNoise.connect(engineNoiseFilter).connect(engineNoiseGain).connect(filter);
    filter.connect(engineGain).connect(master);

    oscMain.start();
    oscSub.start();
    oscHarm.start();
    lopeOsc.start();
    engineNoise.start();
    this.loopSources.push(engineNoise);

    this.oscMain = oscMain;
    this.oscSub = oscSub;
    this.oscHarm = oscHarm;
    this.lopeOsc = lopeOsc;
    this.lopeGain = lopeGain;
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
    this.loopSources.push(tireSource);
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

  /** Schaden melden: 1 = intakt, 0 = stark beschädigt (Fehlzündungen). */
  setDamage(healthRatio: number): void {
    this.damage = clamp(1 - (Number.isFinite(healthRatio) ? healthRatio : 1), 0, 1);
  }

  /** Fahrzeugklasse für den klassenspezifischen Motor setzen (null = alter Modus). */
  setVehicleClass(cls: EngineSoundClass | null): void {
    if (this.requestedClass === cls) return;
    this.requestedClass = cls;
  }

  /** Kurzes Schaltgeräusch (Getriebe-Klack + kurzer Drehzahl-Einbruch) über die vorhandenen Puffer. */
  playShift(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.started || this.disposed) return;
    const now = ctx.currentTime;
    const buffer = this.noiseBuffer;
    if (buffer) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 320;
      filter.Q.value = 1.6;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      source.connect(filter).connect(gain).connect(master);
      source.start(now);
      source.stop(now + 0.13);
    }
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.09);
    const thump = ctx.createGain();
    thump.gain.setValueAtTime(0.0001, now);
    thump.gain.exponentialRampToValueAtTime(0.09, now + 0.01);
    thump.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(thump).connect(master);
    osc.start(now);
    osc.stop(now + 0.12);
    // Kurzer Einbruch des Motorpegels wie beim Kuppeln.
    this.engineGain?.gain.setTargetAtTime(0.01, now, 0.015);
    this.sampleEngineGain?.gain.setTargetAtTime(0.05, now, 0.015);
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
    const damaged = this.damage > 0.45;

    // Lautstärke/Stumm aus der AudioEngine (Save-Einstellung bzw. M-Taste) übernehmen.
    if (this.master) {
      const engineVolume = this.audioEngine ? (this.audioEngine.isMuted ? 0 : this.audioEngine.volumeLevel) : 0.7;
      this.master.gain.setTargetAtTime(0.75 * clamp(engineVolume, 0, 1), now, 0.03);
    }

    const classEngineActive = this.syncSampleLayers(ctx, now, state, rpm, load, slip, speed);
    const silent = (state.engineKind ?? 'car') === 'none';
    const sampleEngine = classEngineActive || this.sampleEngineSource !== null || silent;
    const sampleTire = this.sampleTireSource !== null;
    const sampleSiren = this.sampleSirenSource !== null;

    if (!sampleEngine && this.oscMain && this.oscSub && this.engineFilter && this.engineGain) {
      const tone = clamp(state.tone ?? 1, 0.5, 1.8);
      const baseFreq = (rpm / 30) * tone;
      // Bei Schaden läuft der Motor unrund (leichte Drehzahl-Schwankung).
      const jitter = damaged ? (Math.random() - 0.5) * baseFreq * 0.05 * this.damage : 0;
      this.oscMain.frequency.setTargetAtTime(Math.max(10, baseFreq + jitter), now, 0.025);
      this.oscSub.frequency.setTargetAtTime(Math.max(5, baseFreq * 0.5 + jitter * 0.5), now, 0.025);
      this.oscHarm?.frequency.setTargetAtTime(Math.max(20, baseFreq * 2 + jitter * 2), now, 0.025);
      this.lopeOsc?.frequency.setTargetAtTime(clamp(baseFreq * 0.5, 8, 90), now, 0.05);
      this.lopeGain?.gain.setTargetAtTime(0.004 + load * 0.007, now, 0.08);
      const cutoff = 260 + load * 1550 + rpm * 0.13 + (state.nitro ? 750 : 0) + (damaged ? 180 : 0);
      this.engineFilter.frequency.setTargetAtTime(Math.min(5200, cutoff), now, 0.04);
      const targetGain =
        0.05 + load * 0.085 + (rpm / 7800) * 0.028 + (state.nitro ? 0.03 : 0) + this.damage * 0.015;
      this.engineGain.gain.setTargetAtTime(targetGain, now, 0.05);
    }
    if (!sampleEngine && this.engineNoiseGain) {
      this.engineNoiseGain.gain.setTargetAtTime(
        0.04 + load * 0.11 + (state.nitro ? 0.06 : 0) + this.damage * 0.03,
        now,
        0.05,
      );
    }
    if (sampleEngine) {
      this.engineGain?.gain.setTargetAtTime(0, now, 0.05);
      this.engineNoiseGain?.gain.setTargetAtTime(0, now, 0.05);
    }

    // Schub bei Gaswegnehmen: kurzes Auspuff-Brabbeln (Overrun).
    this.burbleCooldown = Math.max(0, this.burbleCooldown - safeDt);
    if (this.prevLoad > 0.55 && load < 0.2 && rpm > 2200 && this.burbleCooldown <= 0 && this.master) {
      this.burbleCooldown = 1.3;
      this.playOverrunBurbles(now, this.master);
    }
    this.prevLoad = load;

    // Fehlzündungen bei starkem Schaden (unregelmäßige Pops).
    if (damaged && this.master) {
      this.misfireTimer -= safeDt;
      if (this.misfireTimer <= 0 && (load > 0.1 || rpm > 1000)) {
        this.misfireTimer = (1.3 - this.damage * 0.7) * (0.55 + Math.random() * 0.9);
        this.playMisfire(now, this.damage, this.master);
      }
    } else {
      this.misfireTimer = Math.min(this.misfireTimer, 1.4);
    }

    if (!sampleTire && this.tireFilter && this.tireGain) {
      const amount = clamp(slip * clamp(speed / 9, 0, 1), 0, 1);
      this.tireFilter.frequency.setTargetAtTime(950 + amount * 950, now, 0.05);
      this.tireGain.gain.setTargetAtTime(amount * 0.26, now, 0.04);
    }
    if (sampleTire) this.tireGain?.gain.setTargetAtTime(0, now, 0.04);

    if (!sampleSiren && this.sirenGain && this.sirenLfo) {
      this.sirenLfo.frequency.setTargetAtTime(0.65 + clamp(speed / 60, 0, 0.6), now, 0.2);
      this.sirenGain.gain.setTargetAtTime(state.siren ? 0.07 : 0, now, 0.12);
    }
    if (sampleSiren) this.sirenGain?.gain.setTargetAtTime(0, now, 0.12);
  }

  /** Blendet die echten Aufnahmen ein, sobald sie geladen sind (sonst bleibt Synthese). */
  private syncSampleLayers(
    ctx: AudioContext,
    now: number,
    state: EngineUpdate,
    rpm: number,
    load: number,
    slip: number,
    speed: number,
  ): boolean {
    const master = this.master;
    if (!master) return false;
    const kind: 'car' | 'truck' | 'bike' | 'none' = state.engineKind ?? 'car';
    const classEngineActive = this.syncClassEngine(ctx, now, state, rpm, load, speed);
    if (classEngineActive) {
      // Klassenspezifischer Motor läuft: alten Einzel-Sample-Motor und Synthese-Block stumm halten.
      if (this.sampleEngineSource) {
        this.stopSampleNode(this.sampleEngineSource);
        this.sampleEngineSource.disconnect();
        this.sampleEngineFilter?.disconnect();
        this.sampleEngineGain?.disconnect();
        this.sampleEngineSource = null;
        this.sampleEngineFilter = null;
        this.sampleEngineGain = null;
      }
      this.sampleEngineKind = null;
      this.engineGain?.gain.setTargetAtTime(0, now, 0.05);
      this.engineNoiseGain?.gain.setTargetAtTime(0, now, 0.05);
      if (this.oscMain && this.oscSub && this.engineFilter && this.engineGain) this.engineGain.gain.setTargetAtTime(0, now, 0.05);
    } else if (this.sampleEngineKind !== kind) {
      const carA = getSample(ctx, 'engine_car_1');
      const carB = getSample(ctx, 'engine_car_2');
      if (kind === 'none') {
        // Fahrrad: kein Motor, nur Reifenrollen (kein Sample-Layer).
        this.stopSampleNode(this.sampleEngineSource);
        this.sampleEngineSource?.disconnect();
        this.sampleEngineFilter?.disconnect();
        this.sampleEngineGain?.disconnect();
        this.sampleEngineSource = null;
        this.sampleEngineFilter = null;
        this.sampleEngineGain = null;
        this.sampleEngineKind = kind;
      } else {
        // Motorrad nutzt die Auto-Aufnahme mit hoher Tonhöhe; LKW/Bus die LKW-Aufnahme.
        const buffer =
          kind === 'truck'
            ? getSample(ctx, 'engine_truck')
            : Math.random() < 0.5
              ? carA ?? carB
              : carB ?? carA;
        if (buffer) {
          this.stopSampleNode(this.sampleEngineSource);
          this.sampleEngineSource?.disconnect();
          this.sampleEngineFilter?.disconnect();
          this.sampleEngineGain?.disconnect();
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 900;
          filter.Q.value = 0.7;
          const gain = ctx.createGain();
          gain.gain.value = 0;
          source.connect(filter).connect(gain).connect(master);
          source.start(now);
          this.sampleEngineSource = source;
          this.sampleEngineFilter = filter;
          this.sampleEngineGain = gain;
          this.sampleEngineKind = kind;
        }
      }
    }
    if (classEngineActive) {
      // Klassenspezifischer Motor wird in syncClassEngine geregelt.
    } else if (kind === 'none') {
      this.sampleEngineGain?.gain.setTargetAtTime(0, now, 0.05);
    } else if (this.sampleEngineSource && this.sampleEngineGain) {
      const tone = clamp(state.tone ?? 1, 0.5, 2.4);
      const rate = clamp((rpm / 1900) * tone, 0.55, 4.2);
      this.sampleEngineSource.playbackRate.setTargetAtTime(rate, now, 0.05);
      this.sampleEngineFilter?.frequency.setTargetAtTime(380 + load * 1700 + rpm * 0.1 + (state.nitro ? 500 : 0), now, 0.05);
      this.sampleEngineGain.gain.setTargetAtTime(
        0.34 + load * 0.22 + (rpm / 7800) * 0.1 + (state.nitro ? 0.08 : 0),
        now,
        0.05,
      );
    }

    if (!this.sampleTireSource) {
      const tireBuffer = getSample(ctx, 'tire_screech');
      if (tireBuffer) {
        const source = ctx.createBufferSource();
        source.buffer = tireBuffer;
        source.loop = true;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        source.connect(gain).connect(master);
        source.start(now);
        this.sampleTireSource = source;
        this.sampleTireGain = gain;
      }
    }
    if (this.sampleTireSource && this.sampleTireGain) {
      const amount = clamp(slip * clamp(speed / 9, 0, 1), 0, 1);
      this.sampleTireSource.playbackRate.setTargetAtTime(0.9 + amount * 0.2, now, 0.05);
      this.sampleTireGain.gain.setTargetAtTime(amount * 0.5, now, 0.04);
    }

    if (!this.sampleSirenSource) {
      const sirenBuffer = getSample(ctx, 'siren_wail');
      if (sirenBuffer) {
        const source = ctx.createBufferSource();
        source.buffer = sirenBuffer;
        source.loop = true;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        source.connect(gain).connect(master);
        source.start(now);
        this.sampleSirenSource = source;
        this.sampleSirenGain = gain;
      }
    }
    if (this.sampleSirenSource && this.sampleSirenGain) {
      this.sampleSirenSource.playbackRate.setTargetAtTime(0.95 + clamp(speed / 90, 0, 0.15), now, 0.2);
      this.sampleSirenGain.gain.setTargetAtTime(state.siren ? 0.22 : 0, now, 0.12);
    }
    return classEngineActive;
  }

  /** Baut/aktualisiert den vierlagigen Klassenmotor; true = er übernimmt den Motorsound. */
  private syncClassEngine(
    ctx: AudioContext,
    now: number,
    state: EngineUpdate,
    rpm: number,
    load: number,
    speed: number,
  ): boolean {
    const master = this.master;
    const cls = this.requestedClass;
    const kind: 'car' | 'truck' | 'bike' | 'none' = state.engineKind ?? 'car';
    if (!master || !cls || kind === 'none' || (kind === 'truck' && cls !== 'bus')) {
      this.destroyClassEngine();
      return false;
    }
    if (!this.classEngine || this.classEngine.cls !== cls) {
      this.destroyClassEngine();
      const buffers = ENGINE_LOAD_STATES.map((st) => ({ st, buffer: getSample(ctx, engineLayerSample(cls, st)) }));
      if (buffers.some((entry) => !entry.buffer)) {
        preloadSamples(ctx, ENGINE_LOAD_STATES.map((st) => engineLayerSample(cls, st)));
        return false;
      }
      const layers = {} as Record<EngineLoadState, ClassEngineLayer>;
      for (const { st, buffer } of buffers) {
        const source = ctx.createBufferSource();
        source.buffer = buffer!;
        source.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 900;
        filter.Q.value = 0.7;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        source.connect(filter).connect(gain).connect(master);
        source.start(now, Math.random() * Math.max(0.01, buffer!.duration - 0.2));
        layers[st] = { source, filter, gain };
      }
      this.classEngine = { cls, layers };
    }
    const graph = this.classEngine;
    if (!graph) return false;
    const weights = engineLayerWeights(rpm, load, speed, this.prevLoad);
    const tone = state.tone ?? 1;
    const gainScale = ENGINE_CLASS_GAIN[cls] * (1 + (state.nitro ? 0.18 : 0));
    const cutoff = clamp(420 + load * 1800 + rpm * 0.13 + (state.nitro ? 450 : 0), 500, 6500);
    for (const st of ENGINE_LOAD_STATES) {
      const layer = graph.layers[st];
      layer.source.playbackRate.setTargetAtTime(engineLayerPlaybackRate(st, rpm, tone), now, 0.05);
      layer.filter.frequency.setTargetAtTime(cutoff, now, 0.05);
      layer.gain.gain.setTargetAtTime(weights[st] * gainScale, now, 0.06);
    }
    return true;
  }

  private destroyClassEngine(): void {
    const graph = this.classEngine;
    if (!graph) return;
    this.classEngine = null;
    for (const st of ENGINE_LOAD_STATES) {
      const layer = graph.layers[st];
      this.stopSampleNode(layer.source);
      try {
        layer.source.disconnect();
        layer.filter.disconnect();
        layer.gain.disconnect();
      } catch {
        // Nodes waren schon getrennt.
      }
    }
    // Beim Zurückfallen auf den alten Modus muss das Einzel-Sample neu aufgebaut werden.
    this.sampleEngineKind = null;
  }

  private stopSampleNode(source: AudioBufferSourceNode | null): void {
    if (!source) return;
    try {
      source.stop();
    } catch {
      // Quelle war schon gestoppt.
    }
  }

  /** Auspuff-Pops beim Gaswegnehmen. */
  private playOverrunBurbles(now: number, master: GainNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const count = 3;
    for (let i = 0; i < count; i += 1) {
      const t = now + 0.04 + i * (0.09 + Math.random() * 0.05);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(82 - i * 7, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.09);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.06, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      osc.connect(gain).connect(master);
      osc.start(t);
      osc.stop(t + 0.13);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    }
  }

  /** Fehlzündung: kurzer, trockener Knall aus dem Motorraum. */
  private playMisfire(now: number, damage: number, master: GainNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const strength = clamp(damage, 0.45, 1);
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, now);
      filter.frequency.exponentialRampToValueAtTime(150, now + 0.1);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.11 * strength, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
      src.connect(filter).connect(gain).connect(master);
      src.start(now, Math.random() * 1.5, 0.16);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }
    const pop = ctx.createOscillator();
    const popGain = ctx.createGain();
    pop.type = 'triangle';
    pop.frequency.setValueAtTime(74, now);
    pop.frequency.exponentialRampToValueAtTime(34, now + 0.09);
    popGain.gain.setValueAtTime(0.0001, now);
    popGain.gain.exponentialRampToValueAtTime(0.08 * strength, now + 0.004);
    popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    pop.connect(popGain).connect(master);
    pop.start(now);
    pop.stop(now + 0.14);
    pop.onended = () => {
      pop.disconnect();
      popGain.disconnect();
    };
  }

  /** Motor aus (z. B. Fahrzeug explodiert / verlassen). */
  silenceEngine(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, now, 0.12);
    this.tireGain?.gain.setTargetAtTime(0, now, 0.08);
    this.sirenGain?.gain.setTargetAtTime(0, now, 0.15);
    this.sampleEngineGain?.gain.setTargetAtTime(0, now, 0.12);
    this.sampleTireGain?.gain.setTargetAtTime(0, now, 0.08);
    this.sampleSirenGain?.gain.setTargetAtTime(0, now, 0.15);
    this.silenceClassEngine(now);
  }

  private silenceClassEngine(now: number): void {
    const graph = this.classEngine;
    if (!graph) return;
    for (const st of ENGINE_LOAD_STATES) {
      graph.layers[st].gain.gain.setTargetAtTime(0, now, 0.12);
    }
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
    this.destroyClassEngine();
    this.requestedClass = null;
    for (const osc of [this.oscMain, this.oscSub, this.oscHarm, this.lopeOsc, this.sirenOsc, this.sirenLfo]) {
      try {
        osc?.stop();
      } catch {
        // Oszillatoren waren bereits gestoppt.
      }
      try {
        osc?.disconnect();
      } catch {
        // Node war schon getrennt.
      }
    }
    for (const src of this.loopSources) {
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
    this.loopSources = [];
    for (const src of [this.sampleEngineSource, this.sampleTireSource, this.sampleSirenSource]) {
      this.stopSampleNode(src);
      try {
        src?.disconnect();
      } catch {
        // Node war schon getrennt.
      }
    }
    this.sampleEngineSource = null;
    this.sampleEngineFilter = null;
    this.sampleEngineGain = null;
    this.sampleEngineKind = null;
    this.sampleTireSource = null;
    this.sampleTireGain = null;
    this.sampleSirenSource = null;
    this.sampleSirenGain = null;
    this.oscMain = null;
    this.oscSub = null;
    this.oscHarm = null;
    this.lopeOsc = null;
    this.lopeGain = null;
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
