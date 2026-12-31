import type { VehicleState } from '../sim/physics.ts';
import { soundProfileFor, type VehicleKind, type VehicleSpec } from '../sim/vehicles.ts';
import { VOLLGAS_ASSET_BASE } from '../shared/constants.ts';

/**
 * Motorsound und Fahrgeräusche aus echten, lokal liegenden Aufnahmen (public/vollgas/audio).
 * Der Graph wird mit WebAudio gebaut: drei Motorschleifen (Equal-Power überblendet, Rate = Drehzahl / Schleifendrehzahl),
 * Tiefpass je nach Gas, Schalt-Duck, Knallen beim Lupfer, Reifen, Asphalt, Wind und leise Stadt-Umgebung.
 * Reine Rechenfunktionen (Rate-Grenzen, Wind-Kurve, Gewichte, Pegel) stehen oben und sind ohne AudioContext testbar.
 */

// ---------- Loop-Punkte (hier justieren, falls eine Schleife nach dem Hörtest wandert) ----------
export const AUDIO_LOOP = {
  fadeMs: 40,
  /** Schleifendrehzahlen (U/min), auf die sich die Wiedergaberate bezieht. */
  carLoopRpm: { idle: 900, mid: 3400, high: 6000 },
  motoLoopRpm: { idle: 1300, mid: 3800, high: 6200 },
  /** Schnittpunkte der Equal-Power-Überblendung (Anteil der Drehzahl-Spanne 0..1). */
  idleUntil: 0.45,
  midFrom: 0.5,
  highFrom: 0.55,
} as const;

export const AUDIO_FILES = {
  car: { idle: 'engine-idle.mp3', mid: 'engine-mid.mp3', high: 'engine-high.mp3' },
  motorcycle: { idle: 'moto-idle.mp3', mid: 'moto-mid.mp3', high: 'moto-high.mp3' },
  shift: 'shift.mp3',
  popsCar: ['backfire-car-1.mp3', 'backfire-car-2.mp3', 'backfire-car-3.mp3'],
  popsMoto: ['backfire-moto-1.mp3', 'backfire-moto-2.mp3', 'backfire-moto-3.mp3'],
  squeal: 'tire-squeal.mp3',
  drift: 'drift-squeal.mp3',
  peel: 'tire-peel.mp3',
  road: 'road-loop.mp3',
  wind: 'wind-loop.mp3',
  city: 'city-loop.mp3',
} as const;

export const AUDIO_LEVEL = {
  master: 0.34,
  reverb: 0.12,
  engineIdle: 0.14,
  engineFull: 0.58,
  engineCoast: 0.4,
  shiftLevel: 0.15,
  shiftCutoff: 1400,
  shiftMs: 70,
  cutoffOnMin: 6200,
  cutoffOnMax: 8000,
  cutoffOff: 1900,
  popChance: 0.6,
  popRpm: 0.55,
  popLevelMin: 0.22,
  popLevelMax: 0.42,
  popRateMin: 0.85,
  popRateMax: 1.15,
  squealMinSkid: 0.18,
  squealFullSkid: 0.55,
  squealMinKmh: 10,
  squealMax: 0.24,
  driftMinKmh: 40,
  driftMinSkid: 0.3,
  driftMax: 0.2,
  roadMax: 0.08,
  roadAtKmh: 160,
  windFromKmh: 80,
  windSpanKmh: 120,
  /** v1.17: Wind lauter (0,34 statt 0,22), damit er ab 120 km/h hörbar ist. */
  windMax: 0.34,
  windExponent: 1.1,
  city: 0.05,
  /** Regenrauschen (WebAudio-Rauschen, keine Datei) und nassere Reifen. */
  rain: 0.1,
  rainRoadBoost: 1.3,
  peelMax: 0.22,
  /** Sirene der Polizei (WebAudio, keine Datei); v1.17: 0,42 und mit hörbarem Grundpegel auch bei 200 m. */
  siren: 0.42,
  /** Aufprall (WebAudio, keine Datei): kurzer Rumms aus Rauschen und tiefem Ton. */
  impact: 0.7,
  /** Elektroauto (v1.13): leises Summen/Pfeifen aus WebAudio, deutlich leiser als Verbrenner. */
  evIdle: 0.02,
  evCoast: 0.045,
  evFull: 0.11,
} as const;

/** Wiedergaberate = Drehzahl / Schleifendrehzahl, hart begrenzt auf 0,80 bis 1,25. */
export function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.min(1.25, Math.max(0.8, rate));
}

export function loopRate(rpm: number, loopRpm: number): number {
  if (!(loopRpm > 0)) return 1;
  return clampRate(rpm / loopRpm);
}

/** Windpegel: 0 bis 80 km/h null, darüber 0,34 * ((v - 80) / 120)^1,1, gedeckelt bei 200 km/h. */
export function windLevel(kmh: number): number {
  const v = Math.max(0, kmh);
  if (v <= AUDIO_LEVEL.windFromKmh) return 0;
  const x = Math.min(1, (v - AUDIO_LEVEL.windFromKmh) / AUDIO_LEVEL.windSpanKmh);
  return AUDIO_LEVEL.windMax * Math.pow(x, AUDIO_LEVEL.windExponent);
}

/**
 * Polizeisirene nach Abstand (Meter): v1.17 schwillt hörbar an, bleibt aber auch bei 240 m
 * mit einem Grundpegel von 18 % hörbar (vorher fiel sie bei 200 m auf 0,7 % ab).
 * 3 m ≈ 0,41, 30 m ≈ 0,35, 200 m ≈ 0,10 (bei AUDIO_LEVEL.siren = 0,42).
 */
export function sirenLevelFor(distance: number): number {
  if (!Number.isFinite(distance) || distance >= 240) return 0;
  const near = Math.max(0, Math.min(1, 1 - Math.max(0, distance) / 240));
  return AUDIO_LEVEL.siren * (0.18 + 0.82 * Math.pow(near, 1.6));
}

/** Sirenen-Tiefpass nach Abstand: nah klar (2 kHz), fern dumpfer (ca. 1 kHz). */
export function sirenCutoffFor(distance: number): number {
  if (!Number.isFinite(distance)) return 1000;
  const near = Math.max(0, Math.min(1, 1 - Math.max(0, distance) / 240));
  return 850 + 1150 * near;
}

/** Drei Motorschichten equal-power überblendet: Leerlauf bis 45 %, Mitte ab 50 %, hoch ab 55 %. */
export function engineLayerWeights(rpmNorm: number): { idle: number; mid: number; high: number } {
  const x = Math.min(1, Math.max(0, Number.isFinite(rpmNorm) ? rpmNorm : 0));
  const { idleUntil, midFrom, highFrom } = AUDIO_LOOP;
  if (x <= idleUntil) return { idle: 1, mid: 0, high: 0 };
  if (x < midFrom) {
    const t = (x - idleUntil) / (midFrom - idleUntil);
    return { idle: Math.cos((t * Math.PI) / 2), mid: Math.sin((t * Math.PI) / 2), high: 0 };
  }
  if (x < highFrom) {
    const t = (x - midFrom) / (highFrom - midFrom);
    return { idle: 0, mid: Math.cos((t * Math.PI) / 2), high: Math.sin((t * Math.PI) / 2) };
  }
  return { idle: 0, mid: 0, high: 1 };
}

/** Motorpegel: Standgas 0,14, Gas 1,0, Gas weg 0,65 (ab Standgas linear auf 0,14). */
export function engineLevel(throttle: number, rpmNorm: number): number {
  if (throttle > 0.05) return AUDIO_LEVEL.engineFull;
  const x = Math.min(1, Math.max(0, rpmNorm));
  return AUDIO_LEVEL.engineIdle + (AUDIO_LEVEL.engineCoast - AUDIO_LEVEL.engineIdle) * x;
}

/** Elektro-Summen: Standgas 0,02, Gas 0,11, Gas weg 0,045 (immer leiser als Verbrenner). */
export function electricLevel(throttle: number, rpmNorm: number): number {
  if (throttle > 0.05) return AUDIO_LEVEL.evFull;
  const x = Math.min(1, Math.max(0, rpmNorm));
  return AUDIO_LEVEL.evIdle + (AUDIO_LEVEL.evCoast - AUDIO_LEVEL.evIdle) * x;
}

/** Tiefpass: Gas 6,2 bis 8 kHz (je nach Drehzahl), Gas weg 1,9 kHz. */
export function engineCutoff(throttle: number, rpmNorm: number): number {
  if (throttle > 0.05) {
    const x = Math.min(1, Math.max(0, rpmNorm));
    return AUDIO_LEVEL.cutoffOnMin + (AUDIO_LEVEL.cutoffOnMax - AUDIO_LEVEL.cutoffOnMin) * x;
  }
  return AUDIO_LEVEL.cutoffOff;
}

/** Reifenquietschen: ab 18 % Schlupf, voll ab 55 %, erst ab 10 km/h, max 0,38. */
export function squealLevel(skid: number, kmh: number): number {
  if (kmh < AUDIO_LEVEL.squealMinKmh) return 0;
  const x = (Math.min(1, Math.max(0, skid)) - AUDIO_LEVEL.squealMinSkid) / (AUDIO_LEVEL.squealFullSkid - AUDIO_LEVEL.squealMinSkid);
  return AUDIO_LEVEL.squealMax * Math.min(1, Math.max(0, x));
}

/** Drift: ab 40 km/h und mit Querschlupf, max 0,30. */
export function driftLevel(skid: number, kmh: number): number {
  if (kmh < AUDIO_LEVEL.driftMinKmh) return 0;
  const x = (Math.min(1, Math.max(0, skid)) - AUDIO_LEVEL.driftMinSkid) / (AUDIO_LEVEL.squealFullSkid - AUDIO_LEVEL.driftMinSkid);
  return AUDIO_LEVEL.driftMax * Math.min(1, Math.max(0, x));
}

/** Asphalt-Rollen: max 0,12 bei 160 km/h. */
export function roadLevel(kmh: number): number {
  return AUDIO_LEVEL.roadMax * Math.min(1, Math.max(0, kmh / AUDIO_LEVEL.roadAtKmh));
}

/** Knallen bei etwa 60 % der Lupfer oberhalb 55 % Drehzahl. */
export function shouldBackfire(prevThrottle: number, throttle: number, rpmNorm: number, rand: number): boolean {
  return prevThrottle > 0.5 && throttle < 0.2 && rpmNorm > AUDIO_LEVEL.popRpm && rand < AUDIO_LEVEL.popChance;
}

/** Ein Knall: Anzahl (1 bis 3), Pegel (0,22 bis 0,42) und Rate (0,85 bis 1,15) aus zwei Zufallszahlen. */
export function backfireParams(randA: number, randB: number, randC: number): { count: number; level: number; rate: number } {
  const a = Math.min(1, Math.max(0, randA));
  const b = Math.min(1, Math.max(0, randB));
  const c = Math.min(1, Math.max(0, randC));
  return {
    count: 1 + Math.min(2, Math.floor(a * 3)),
    level: AUDIO_LEVEL.popLevelMin + (AUDIO_LEVEL.popLevelMax - AUDIO_LEVEL.popLevelMin) * b,
    rate: AUDIO_LEVEL.popRateMin + (AUDIO_LEVEL.popRateMax - AUDIO_LEVEL.popRateMin) * c,
  };
}

export interface AudioDebugInfo {
  started: boolean;
  ctxState: string;
  buffersLoaded: number;
  buffersTotal: number;
  loadMs: number;
  muted: boolean;
  engineSet: VehicleKind;
  rate: number;
  weights: { idle: number; mid: number; high: number };
  engineLevel: number;
  cutoffHz: number;
  shifting: boolean;
  electric: boolean;
  wind: number;
  road: number;
  squeal: number;
  drift: number;
  city: number;
  siren: number;
  backfires: number;
  lastImpact: number;
  /** Gemessener Ausschlag (RMS) an den Ausgängen: echter Klang am Graph-Ende, nicht nur Sollwert. */
  rms: { master: number; engine: number; squeal: number; wind: number; siren: number };
}

interface LoopSet {
  idle: AudioBufferSourceNode | null;
  mid: AudioBufferSourceNode | null;
  high: AudioBufferSourceNode | null;
  gains: { idle: GainNode; mid: GainNode; high: GainNode } | null;
}

function allFileNames(): string[] {
  const names: string[] = [];
  for (const set of [AUDIO_FILES.car, AUDIO_FILES.motorcycle]) names.push(set.idle, set.mid, set.high);
  names.push(AUDIO_FILES.shift, ...AUDIO_FILES.popsCar, ...AUDIO_FILES.popsMoto);
  names.push(AUDIO_FILES.squeal, AUDIO_FILES.drift, AUDIO_FILES.peel, AUDIO_FILES.road, AUDIO_FILES.wind, AUDIO_FILES.city);
  return names;
}

export class VollgasAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private mix: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loadPromise: Promise<void> | null = null;
  private loadMs = 0;
  private bufferTotal = allFileNames().length;

  private engineSet: VehicleKind = 'car';
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private evGain: GainNode | null = null;
  private evOsc: OscillatorNode[] = [];
  private sets: Record<VehicleKind, LoopSet> = {
    car: { idle: null, mid: null, high: null, gains: null },
    motorcycle: { idle: null, mid: null, high: null, gains: null },
  };
  private squealGain: GainNode | null = null;
  private driftGain: GainNode | null = null;
  private roadGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private cityGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private rainOn = false;
  private sirenGain: GainNode | null = null;
  private sirenFilter: BiquadFilterNode | null = null;
  private sirenOsc: OscillatorNode[] = [];
  private sirenPhase = 0;
  private sirenLevel = 0;
  private lastImpact = 0;
  private impactBuffer: AudioBuffer | null = null;
  private analysers: { master?: AnalyserNode; engine?: AnalyserNode; squeal?: AnalyserNode; wind?: AnalyserNode; siren?: AnalyserNode } = {};

  private muted = false;
  private volume = 1;
  private started = false;
  private disposed = false;
  private built = false;
  private prevThrottle = 0;
  private prevGear = 1;
  private peelCooldown = 0;
  private impactCooldown = 0;
  private shiftUntil = 0;
  private backfireCount = 0;
  private last: {
    rate: number;
    weights: { idle: number; mid: number; high: number };
    engineLevel: number;
    cutoffHz: number;
    shifting: boolean;
    electric: boolean;
    wind: number;
    road: number;
    squeal: number;
    drift: number;
  } = {
    rate: 1,
    weights: { idle: 1, mid: 0, high: 0 },
    engineLevel: 0,
    cutoffHz: AUDIO_LEVEL.cutoffOff,
    shifting: false,
    electric: false,
    wind: 0,
    road: 0,
    squeal: 0,
    drift: 0,
  };

  /** Baut den Audio-Graphen und lädt die Aufnahmen. Muss aus einer Nutzeraktion (Start-Knopf) kommen. */
  start(): void {
    if (this.started || this.disposed) {
      this.resumeContext();
      return;
    }
    if (typeof window === 'undefined') return;
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      const ctx = new Ctor();
      this.ctx = ctx;
      this.started = true;
      // In derselben Berührung fortsetzen (Handy-Regel).
      this.resumeContext();

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : AUDIO_LEVEL.master * this.volume;
      master.connect(ctx.destination);
      this.master = master;
      this.analysers.master = ctx.createAnalyser();
      this.analysers.master.fftSize = 2048;
      master.connect(this.analysers.master);

      const mix = ctx.createGain();
      mix.gain.value = 1;
      mix.connect(master);
      this.mix = mix;

      // Polizeisirene: zwei Wechseltöne über Tiefpass, Lautstärke folgt dem Abstand.
      const sirenGain = ctx.createGain();
      sirenGain.gain.value = 0;
      sirenGain.connect(mix);
      const sirenFilter = ctx.createBiquadFilter();
      sirenFilter.type = 'lowpass';
      sirenFilter.frequency.value = 1900;
      sirenFilter.connect(sirenGain);
      this.sirenFilter = sirenFilter;
      this.analysers.siren = ctx.createAnalyser();
      this.analysers.siren.fftSize = 2048;
      sirenGain.connect(this.analysers.siren);
      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 640;
      const oscB = ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = 960;
      const gainA = ctx.createGain();
      gainA.gain.value = 0.5;
      const gainB = ctx.createGain();
      gainB.gain.value = 0.42;
      oscA.connect(gainA);
      oscB.connect(gainB);
      gainA.connect(sirenFilter);
      gainB.connect(sirenFilter);
      oscA.start();
      oscB.start();
      this.sirenGain = sirenGain;
      this.sirenOsc = [oscA, oscB];

      // Kleiner Hall (0,12 Anteil): kurzer selbst erzeugter Impuls aus abklingendem Rauschen.
      const irLen = Math.floor(ctx.sampleRate * 1.4);
      const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (let c = 0; c < 2; c += 1) {
        const data = ir.getChannelData(c);
        let lp = 0;
        for (let i = 0; i < irLen; i += 1) {
          const t = i / irLen;
          const env = Math.pow(1 - t, 2.6);
          lp = lp * 0.72 + (Math.random() * 2 - 1) * 0.28;
          data[i] = lp * env;
        }
      }
      const reverb = ctx.createConvolver();
      reverb.buffer = ir;
      const wet = ctx.createGain();
      wet.gain.value = AUDIO_LEVEL.reverb;
      mix.connect(reverb);
      reverb.connect(wet);
      wet.connect(master);

      const t0 = performance.now();
      this.loadPromise = this.loadBuffers(ctx).then(() => {
        if (this.disposed || !this.ctx) return;
        this.loadMs = Math.round(performance.now() - t0);
        this.buildGraph(ctx);
      });
    } catch (error) {
      console.warn('[Vollgas] Audio nicht verfügbar:', error);
      this.ctx = null;
      this.started = false;
    }
  }

  private resumeContext(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const p = ctx.resume() as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => undefined);
    } catch {
      // Kontext lässt sich gerade nicht fortsetzen.
    }
  }

  private async loadBuffers(ctx: AudioContext): Promise<void> {
    const names = allFileNames();
    await Promise.all(
      names.map(async (name) => {
        try {
          const res = await fetch(`${VOLLGAS_ASSET_BASE}/audio/${name}`);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.arrayBuffer();
          const buf = await ctx.decodeAudioData(data);
          this.buffers.set(name, buf);
        } catch (error) {
          console.warn(`[Vollgas] Audio-Datei fehlt: ${name}`, error);
        }
      }),
    );
  }

  private loopSource(name: string, loop = true): AudioBufferSourceNode | null {
    const ctx = this.ctx;
    const buf = this.buffers.get(name);
    if (!ctx || !buf) return null;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = loop;
    src.start();
    return src;
  }

  private buildGraph(ctx: AudioContext): void {
    if (!this.mix || this.built) return;
    this.built = true;
    for (const kind of ['car', 'motorcycle'] as VehicleKind[]) {
      const files = AUDIO_FILES[kind];
      const gains = { idle: ctx.createGain(), mid: ctx.createGain(), high: ctx.createGain() };
      gains.idle.gain.value = 0;
      gains.mid.gain.value = 0;
      gains.high.gain.value = 0;
      const idle = this.loopSource(files.idle);
      const mid = this.loopSource(files.mid);
      const high = this.loopSource(files.high);
      idle?.connect(gains.idle);
      mid?.connect(gains.mid);
      high?.connect(gains.high);
      this.sets[kind] = { idle, mid, high, gains };
    }
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = AUDIO_LEVEL.cutoffOff;
    filter.Q.value = 0.7;
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    filter.connect(engineGain);
    engineGain.connect(this.mix);
    for (const kind of ['car', 'motorcycle'] as VehicleKind[]) {
      const g = this.sets[kind].gains;
      if (!g) continue;
      g.idle.connect(filter);
      g.mid.connect(filter);
      g.high.connect(filter);
    }
    this.engineFilter = filter;
    this.engineGain = engineGain;
    this.analysers.engine = ctx.createAnalyser();
    this.analysers.engine.fftSize = 2048;
    engineGain.connect(this.analysers.engine);

    // Aufprall-Rauschen (v1.17): kurzer Rumms aus weißem Rauschen, keine Datei.
    try {
      const len = Math.floor(ctx.sampleRate * 0.45);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      this.impactBuffer = buf;
    } catch {
      // Aufprall ist optional.
    }

    // Elektro-Summen (v1.13): zwei leise Oszillatoren über Tiefpass, kein Download nötig.
    try {
      const evGain = ctx.createGain();
      evGain.gain.value = 0;
      const evFilter = ctx.createBiquadFilter();
      evFilter.type = 'lowpass';
      evFilter.frequency.value = 780;
      const hum = ctx.createOscillator();
      hum.type = 'triangle';
      hum.frequency.value = 70;
      const whine = ctx.createOscillator();
      whine.type = 'sine';
      whine.frequency.value = 210;
      const humGain = ctx.createGain();
      humGain.gain.value = 0.62;
      const whineGain = ctx.createGain();
      whineGain.gain.value = 0.38;
      hum.connect(humGain);
      whine.connect(whineGain);
      humGain.connect(evFilter);
      whineGain.connect(evFilter);
      evFilter.connect(evGain);
      evGain.connect(this.mix);
      hum.start();
      whine.start();
      this.evGain = evGain;
      this.evOsc = [hum, whine];
    } catch {
      // Elektro-Summen ist optional.
    }

    const loopBus = (name: string, gainValue: number): GainNode | null => {
      const src = this.loopSource(name);
      if (!src) return null;
      const g = ctx.createGain();
      g.gain.value = gainValue;
      src.connect(g);
      g.connect(this.mix!);
      return g;
    };
    this.squealGain = loopBus(AUDIO_FILES.squeal, 0);
    this.driftGain = loopBus(AUDIO_FILES.drift, 0);
    this.roadGain = loopBus(AUDIO_FILES.road, 0);
    this.windGain = loopBus(AUDIO_FILES.wind, 0);
    this.cityGain = loopBus(AUDIO_FILES.city, AUDIO_LEVEL.city);
    if (this.squealGain) {
      this.analysers.squeal = ctx.createAnalyser();
      this.analysers.squeal.fftSize = 2048;
      this.squealGain.connect(this.analysers.squeal);
    }
    if (this.windGain) {
      this.analysers.wind = ctx.createAnalyser();
      this.analysers.wind.fftSize = 2048;
      this.windGain.connect(this.analysers.wind);
    }

    // Regenrauschen: gefiltertes Zufallsrauschen als Schleife, kein Download nötig.
    try {
      const len = Math.floor(ctx.sampleRate * 2);
      const noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 850;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 6200;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(hp);
      hp.connect(lp);
      lp.connect(g);
      g.connect(this.mix);
      src.start();
      this.rainGain = g;
    } catch {
      // Regenrauschen ist optional.
    }
  }

  /** Regen an/aus (Bildet den Regenklang und nassere Reifen ab). */
  setRain(on: boolean): void {
    this.rainOn = on;
  }

  /** Donner: tiefes, langes Grollen aus gefiltertem Rauschen (kein Download). */
  thunder(): void {
    const ctx = this.ctx;
    if (!ctx || !this.started || this.disposed || this.muted || !this.mix) return;
    try {
      const len = Math.floor(ctx.sampleRate * 2.6);
      const buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch += 1) {
        const data = buf.getChannelData(ch);
        let last = 0;
        for (let i = 0; i < len; i += 1) {
          const white = Math.random() * 2 - 1;
          last = last * 0.96 + white * 0.04;
          data[i] = last * (1 - i / len) * 4.2;
        }
      }
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 150;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(0.9, now + 0.22);
      g.gain.exponentialRampToValueAtTime(0.001, now + 2.5);
      src.connect(lp);
      lp.connect(g);
      g.connect(this.mix);
      src.start(now);
      src.stop(now + 2.6);
      src.onended = () => {
        try {
          src.disconnect();
          lp.disconnect();
          g.disconnect();
        } catch {
          // schon getrennt.
        }
      };
    } catch {
      // Donner konnte nicht starten.
    }
  }

  private playOneShot(name: string, level: number, rate: number, when = 0): void {
    const ctx = this.ctx;
    const buf = this.buffers.get(name);
    if (!ctx || !buf || !this.mix) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = clampRate(rate);
      const g = ctx.createGain();
      g.gain.value = level;
      src.connect(g);
      g.connect(this.mix);
      src.onended = () => {
        try {
          src.disconnect();
          g.disconnect();
        } catch {
          // schon getrennt.
        }
      };
      src.start(ctx.currentTime + when);
    } catch {
      // Einzelner Ton konnte nicht starten.
    }
  }

  /**
   * Aufprall (v1.17): kurzer Rumms aus tiefem Ton und gefiltertem Rauschen, keine Datei.
   * strength 0..1 (aus dem Tempo vor dem Einschlag), kurze Schonzeit gegen Dauerfeuer.
   */
  impact(strength: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.mix || !this.started || this.disposed || this.impactCooldown > 0) return;
    const s = Math.min(1, Math.max(0.1, Number.isFinite(strength) ? strength : 0.5));
    this.impactCooldown = 0.22;
    this.lastImpact = AUDIO_LEVEL.impact * s;
    try {
      const now = ctx.currentTime;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(this.lastImpact, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      g.connect(this.mix);
      // Tiefer Aufprallton.
      const thump = ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(95, now);
      thump.frequency.exponentialRampToValueAtTime(42, now + 0.22);
      thump.connect(g);
      thump.start(now);
      thump.stop(now + 0.36);
      // Rauschen für das Scheppern.
      if (this.impactBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.impactBuffer;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 700 + s * 900;
        src.connect(lp);
        lp.connect(g);
        src.start(now);
        src.stop(now + 0.36);
        src.onended = () => {
          try {
            src.disconnect();
            lp.disconnect();
            g.disconnect();
          } catch {
            // schon getrennt.
          }
        };
      }
      thump.onended = () => {
        try {
          thump.disconnect();
        } catch {
          // schon getrennt.
        }
      };
    } catch {
      // Aufprall konnte nicht starten.
    }
  }

  /** Kurzer, leiser Rollruck von Bordstein, Zebrastreifen oder Kanaldeckel (aus der Asphalt-Schleife). */
  bump(strength: number): void {
    const ctx = this.ctx;
    const buf = this.buffers.get(AUDIO_FILES.road);
    if (!ctx || !buf || !this.mix || !this.started || this.disposed) return;
    const s = Math.min(1, Math.max(0.1, strength));
    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.playbackRate.value = 0.7 + s * 0.3;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 320 + s * 260;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(0.15 * s, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      src.connect(lp);
      lp.connect(g);
      g.connect(this.mix);
      src.start(now);
      src.stop(now + 0.26);
      src.onended = () => {
        try {
          src.disconnect();
          lp.disconnect();
          g.disconnect();
        } catch {
          // schon getrennt.
        }
      };
    } catch {
      // Ruck konnte nicht starten.
    }
  }

  /** Kurzer Ton für einen erreichten Checkpoint (WebAudio, keine Datei). */
  blip(): void {
    this.tone(880, 'sine', 0.09, 0.09, 0.09);
  }

  /** Erfolgs- oder Fehlschlag-Ton am Auftragsende, mit WebAudio erzeugt. */
  chime(success: boolean): void {
    if (success) {
      this.tone(523.25, 'triangle', 0.14, 0, 0.3);
      this.tone(659.25, 'triangle', 0.14, 0.09, 0.3);
      this.tone(783.99, 'triangle', 0.16, 0.18, 0.36);
    } else {
      this.tone(392, 'sawtooth', 0.09, 0, 0.24);
      this.tone(311.13, 'sawtooth', 0.09, 0.11, 0.24);
      this.tone(233.08, 'sawtooth', 0.09, 0.22, 0.3);
    }
  }

  private tone(freq: number, type: OscillatorType, level: number, delay: number, length: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.started || this.disposed || this.muted || !this.mix) return;
    try {
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(level, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + length);
      osc.connect(g);
      g.connect(this.mix);
      osc.start(t0);
      osc.stop(t0 + length + 0.02);
      osc.onended = () => {
        try {
          osc.disconnect();
          g.disconnect();
        } catch {
          // schon getrennt.
        }
      };
    } catch {
      // Ton konnte nicht starten.
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    const ctx = this.ctx;
    if (ctx && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : AUDIO_LEVEL.master * this.volume, ctx.currentTime, 0.03);
    }
  }

  /** Lautstaerke 0..1, wirkt sofort und wird in den Einstellungen gespeichert. */
  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 1));
    const ctx = this.ctx;
    if (ctx && this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : AUDIO_LEVEL.master * this.volume, ctx.currentTime, 0.03);
    }
  }

  setPaused(paused: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (paused) {
      try {
        const p = ctx.suspend() as Promise<void> | undefined;
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      } catch {
        // ignorieren
      }
    } else {
      this.resumeContext();
    }
  }

  /** Aktualisiert Tonhöhe, Filter und Pegel aus dem Fahrzustand. */
  update(state: VehicleState, spec: VehicleSpec, throttle: number, paused: boolean, dt: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.started || this.disposed) return;
    if (this.impactCooldown > 0) this.impactCooldown = Math.max(0, this.impactCooldown - dt);
    const rpmNorm = Math.min(1, Math.max(0, (state.rpm - spec.idleRpm) / Math.max(1, spec.redline - spec.idleRpm)));
    const kmh = Math.abs(state.speed) * 3.6;
    // Eigener Grundsound und Pitch je Fahrzeugklasse (Kleinwagen, Sportwagen, Muscle, Motorrad, Elektro).
    const profile = soundProfileFor(spec);
    const isElectric = profile.electric === true;
    const soundSet = profile.set;
    const loopRpm = soundSet === 'motorcycle' ? AUDIO_LOOP.motoLoopRpm : AUDIO_LOOP.carLoopRpm;
    const weights = isElectric ? { idle: 0, mid: 0, high: 0 } : engineLayerWeights(rpmNorm);
    const rates = {
      idle: loopRate(state.rpm, loopRpm.idle) * profile.pitch,
      mid: loopRate(state.rpm, loopRpm.mid) * profile.pitch,
      high: loopRate(state.rpm, loopRpm.high) * profile.pitch,
    };
    const level = paused ? 0 : isElectric ? electricLevel(throttle, rpmNorm) : engineLevel(throttle, rpmNorm);
    // Weicher mischen: Tiefpass deckeln, damit hohe Drehzahlen nicht kreischen.
    const cutoff = isElectric ? 900 : Math.min(6500, engineCutoff(throttle, rpmNorm) * profile.brightness);
    const wind = paused ? 0 : windLevel(kmh);
    const road = paused ? 0 : roadLevel(kmh);
    const squeal = paused ? 0 : squealLevel(state.skid, kmh);
    const drift = paused ? 0 : driftLevel(state.skid, kmh);

    this.last = { rate: rates.high, weights, engineLevel: level, cutoffHz: cutoff, shifting: false, electric: isElectric, wind, road, squeal, drift };

    // Umschalten Auto <-> Motorrad: alte Schleifen leiser, neue an ihren Platz.
    if (soundSet !== this.engineSet) {
      const prev = this.sets[this.engineSet];
      if (prev.gains) {
        for (const k of ['idle', 'mid', 'high'] as const) prev.gains[k].gain.setTargetAtTime(0, ctx.currentTime, 0.04);
      }
      this.engineSet = soundSet;
    }

    const active = this.sets[soundSet];
    if (ctx.state === 'running' && this.built && active.gains) {
      const now = ctx.currentTime;
      const smooth = 0.035;
      // Wiedergaberate (nur leicht setzen, wenn sie sich merklich ändert).
      const setRate = (src: AudioBufferSourceNode | null, rate: number) => {
        if (src) src.playbackRate.setTargetAtTime(rate, now, 0.03);
      };
      setRate(active.idle, rates.idle);
      setRate(active.mid, rates.mid);
      setRate(active.high, rates.high);
      if (isElectric) {
        // Keine Motorsamples: nur das leise elektrische Summen.
        active.gains.idle.gain.setTargetAtTime(0, now, smooth);
        active.gains.mid.gain.setTargetAtTime(0, now, smooth);
        active.gains.high.gain.setTargetAtTime(0, now, smooth);
        this.engineGain?.gain.setTargetAtTime(0, now, smooth);
        this.shiftUntil = 0;
        this.last.shifting = false;
        if (this.evGain) this.evGain.gain.setTargetAtTime(this.last.engineLevel, now, 0.06);
        if (this.evOsc.length >= 2) {
          const humHz = 58 + rpmNorm * 150;
          this.evOsc[0]!.frequency.setTargetAtTime(humHz, now, 0.05);
          this.evOsc[1]!.frequency.setTargetAtTime(humHz * 3.1, now, 0.05);
        }
      } else {
        this.evGain?.gain.setTargetAtTime(0, now, smooth);
        active.gains.idle.gain.setTargetAtTime(weights.idle, now, smooth);
        active.gains.mid.gain.setTargetAtTime(weights.mid, now, smooth);
        active.gains.high.gain.setTargetAtTime(weights.high, now, smooth);

        // Knallen beim Lupfer.
        if (!paused && shouldBackfire(this.prevThrottle, throttle, rpmNorm, Math.random())) {
          const p = backfireParams(Math.random(), Math.random(), Math.random());
          const pool = soundSet === 'motorcycle' ? AUDIO_FILES.popsMoto : AUDIO_FILES.popsCar;
          for (let i = 0; i < p.count; i += 1) {
            const name = pool[Math.floor(Math.random() * pool.length)] ?? pool[0]!;
            this.playOneShot(name, p.level, p.rate * (0.97 + Math.random() * 0.06), i * (0.085 + Math.random() * 0.05));
            this.backfireCount += 1;
          }
        }

        // Schalten: 70 ms bei Pegel 0,15 und 1,4 kHz, dazu ein kurzer Schalt-Schnipsel.
        if (paused) {
          this.shiftUntil = 0;
        } else if (state.gear !== this.prevGear && state.gear > 0 && this.prevGear > 0) {
          this.shiftUntil = now + AUDIO_LEVEL.shiftMs / 1000;
          this.playOneShot(AUDIO_FILES.shift, AUDIO_LEVEL.shiftLevel, 1);
        }
        const shifting = now < this.shiftUntil;
        this.last.shifting = shifting;
        if (this.last.shifting) {
          this.last.engineLevel = AUDIO_LEVEL.shiftLevel;
          this.last.cutoffHz = AUDIO_LEVEL.shiftCutoff;
        }
        this.engineGain?.gain.setTargetAtTime(this.last.engineLevel, now, shifting ? 0.012 : 0.04);
        this.engineFilter?.frequency.setTargetAtTime(this.last.cutoffHz, now, shifting ? 0.012 : 0.04);

        // Burnout: starker Gasstoß aus dem Stand.
        if (!paused) {
          if (kmh < 3 && throttle > 0.85 && this.peelCooldown <= 0) {
            this.playOneShot(AUDIO_FILES.peel, AUDIO_LEVEL.peelMax, 1);
            this.peelCooldown = 2.2;
          }
          this.peelCooldown = Math.max(0, this.peelCooldown - dt);
        }
      }

      this.squealGain?.gain.setTargetAtTime(squeal, now, 0.05);
      this.driftGain?.gain.setTargetAtTime(drift, now, 0.06);
      this.roadGain?.gain.setTargetAtTime(road * (this.rainOn ? AUDIO_LEVEL.rainRoadBoost : 1), now, 0.08);
      this.windGain?.gain.setTargetAtTime(wind, now, 0.08);
      this.cityGain?.gain.setTargetAtTime(paused ? 0 : AUDIO_LEVEL.city, now, 0.2);
      this.rainGain?.gain.setTargetAtTime(paused ? 0 : this.rainOn ? AUDIO_LEVEL.rain : 0, now, 0.25);
    } else if (ctx.state !== 'running') {
      // Im Pausenmenü bleibt der Graph stehen; Werte nicht weiter hochzählen.
    }

    this.prevThrottle = paused ? 0 : throttle;
    this.prevGear = state.gear;
  }

  /** Steuert die Polizeisirene: schwillt beim Näherkommen hörbar an, bleibt auch fern hörbar. */
  setSiren(active: boolean, distance: number | null, paused: boolean, dt: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.started || this.disposed || !this.sirenGain) return;
    this.sirenPhase += dt;
    const target = active && distance !== null && !paused ? sirenLevelFor(distance) : 0;
    this.sirenLevel += (target - this.sirenLevel) * Math.min(1, dt * 9);
    const now = ctx.currentTime;
    this.sirenGain.gain.setTargetAtTime(Math.max(0.0001, this.sirenLevel), now, 0.05);
    if (this.sirenFilter) {
      this.sirenFilter.frequency.setTargetAtTime(active && distance !== null ? sirenCutoffFor(distance) : 1900, now, 0.08);
    }
    if (this.sirenOsc.length >= 2) {
      // Auf- und abschwellender Zweiklang.
      const wail = 0.5 + 0.5 * Math.sin(this.sirenPhase * 5.6);
      this.sirenOsc[0]!.frequency.setTargetAtTime(560 + wail * 190, now, 0.05);
      this.sirenOsc[1]!.frequency.setTargetAtTime(860 + wail * 220, now, 0.05);
    }
  }

  private rmsOf(analyser: AnalyserNode | undefined): number {
    if (!analyser) return 0;
    try {
      const data = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) sum += data[i]! * data[i]!;
      return Math.round(Math.sqrt(sum / data.length) * 10000) / 10000;
    } catch {
      return 0;
    }
  }

  /** Messwerte für die Entwicklungsanzeige; ohne AudioContext alles null/0. */
  debug(): AudioDebugInfo {
    const ctx = this.ctx;
    return {
      started: this.started,
      ctxState: ctx ? ctx.state : 'kein Kontext',
      buffersLoaded: this.buffers.size,
      buffersTotal: this.bufferTotal,
      loadMs: this.loadMs,
      muted: this.muted,
      engineSet: this.engineSet,
      rate: Math.round(this.last.rate * 1000) / 1000,
      weights: {
        idle: Math.round(this.last.weights.idle * 1000) / 1000,
        mid: Math.round(this.last.weights.mid * 1000) / 1000,
        high: Math.round(this.last.weights.high * 1000) / 1000,
      },
      engineLevel: Math.round(this.last.engineLevel * 1000) / 1000,
      cutoffHz: Math.round(this.last.cutoffHz),
      shifting: this.last.shifting,
      electric: this.last.electric,
      wind: Math.round(this.last.wind * 1000) / 1000,
      road: Math.round(this.last.road * 1000) / 1000,
      squeal: Math.round(this.last.squeal * 1000) / 1000,
      drift: Math.round(this.last.drift * 1000) / 1000,
      city: ctx && this.built && ctx.state === 'running' ? AUDIO_LEVEL.city : 0,
      siren: Math.round(this.sirenLevel * 1000) / 1000,
      backfires: this.backfireCount,
      lastImpact: Math.round(this.lastImpact * 1000) / 1000,
      rms: {
        master: ctx && ctx.state === 'running' ? this.rmsOf(this.analysers.master) : 0,
        engine: ctx && ctx.state === 'running' ? this.rmsOf(this.analysers.engine) : 0,
        squeal: ctx && ctx.state === 'running' ? this.rmsOf(this.analysers.squeal) : 0,
        wind: ctx && this.built && ctx.state === 'running' ? this.rmsOf(this.analysers.wind) : 0,
        siren: ctx && ctx.state === 'running' ? this.rmsOf(this.analysers.siren) : 0,
      },
    };
  }

  dispose(): void {
    this.disposed = true;
    try {
      for (const kind of ['car', 'motorcycle'] as VehicleKind[]) {
        const s = this.sets[kind];
        for (const src of [s.idle, s.mid, s.high]) {
          try {
            src?.stop();
          } catch {
            // lief nicht.
          }
        }
      }
      for (const osc of this.sirenOsc) {
        try {
          osc.stop();
        } catch {
          // lief nicht.
        }
      }
      this.sirenOsc = [];
      const ctx = this.ctx;
      if (ctx) {
        const p = ctx.close() as Promise<void> | undefined;
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      }
    } catch {
      // Kontext war schon zu.
    }
    this.ctx = null;
    this.started = false;
    this.built = false;
  }
}
