import type { AudioEngine } from '../core/AudioEngine';
import { getSample, preloadSamples, startBuffer, type SampleName } from './SampleLibrary';

/**
 * Umgebungsgeräusche (Ambience): echte Aufnahmen aus /assets/webgta/audio/
 * für Stadt (Tag/Nacht), Meer, Wind, Regen, Donner, Möwen, ferne Sirene und
 * gelegentlichen Polizeifunk. Als Fallback (Datei lädt nicht) dienen die
 * bisherigen Rauschpuffer-/Oszillator-Schichten. Mückensummen bleibt synthetisch.
 *
 * Alle Dauerpegel werden geglättet (setTargetAtTime) und nur bei nennenswerter
 * Änderung geschrieben. Einmal-Ereignisse sind selten und leise, damit nichts nervt.
 */

const AMBIENT_SAMPLES: readonly SampleName[] = [
  'city_day',
  'city_night',
  'sea',
  'wind',
  'rain',
  'thunder',
  'seagulls',
  'lake_water',
  'siren_wail',
  'police_radio',
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export interface AmbientEnvironment {
  /** 0 = Tag, 1 = Nacht (renderer.dayState.nightFactor). */
  nightFactor?: number;
  /** 0..1 Tagesanteil; Standard aus nightFactor abgeleitet. */
  dayFactor?: number;
  /** Abstand zum Kiefernsee in Metern (0 = am See). */
  lakeDistance?: number;
}

export class AmbientAudio {
  private readonly audio: AudioEngine;
  private ctx: AudioContext | null = null;
  private built = false;
  private disposed = false;
  private lowQuality = false;

  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private seaGain: GainNode | null = null;
  private cityVoicesGain: GainNode | null = null;
  private cityGain: GainNode | null = null;

  private sources: AudioBufferSourceNode[] = [];
  private oscillators: OscillatorNode[] = [];
  private nodes: AudioNode[] = [];

  // Sample-Schichten (echte Aufnahmen); null = noch nicht geladen bzw. Fallback.
  private sampleBuilt = false;
  private sampleSources: AudioBufferSourceNode[] = [];
  private sampleWindGain: GainNode | null = null;
  private sampleRainGain: GainNode | null = null;
  private sampleSeaGain: GainNode | null = null;
  private sampleCityDayGain: GainNode | null = null;
  private sampleCityNightGain: GainNode | null = null;
  private sampleLakeGain: GainNode | null = null;
  private lastSampleWind = -1;
  private lastSampleRain = -1;
  private lastSampleSea = -1;
  private lastSampleLake = -1;
  private lastSampleCityDay = -1;
  private lastSampleCityNight = -1;

  private lastWind = -1;
  private lastRain = -1;
  private lastSea = -1;
  private lastVoices = -1;
  private lastWindFreq = -1;

  private seagullTimer = randomBetween(5, 12);
  private mosquitoTimer = randomBetween(8, 18);
  private sirenTimer = randomBetween(25, 45);
  private thunderTimer = randomBetween(6, 14);
  private radioChatterTimer = randomBetween(75, 160);

  constructor(audio: AudioEngine) {
    this.audio = audio;
  }

  get isBuilt(): boolean {
    return this.built;
  }

  /** Low-End-Gerät: weniger Schichten und seltenere Einmal-Ereignisse. */
  setLowQuality(low: boolean): void {
    this.lowQuality = low;
  }

  /** Baut den Graph beim ersten Aufruf, sobald der AudioContext läuft. */
  private ensureBuilt(): boolean {
    if (this.built) return true;
    if (this.disposed) return false;
    const ctx = this.audio.audioContext;
    const bus = this.audio.ambienceBusNode;
    const noise = this.audio.noiseBufferData;
    if (!ctx || !bus || !noise) return false;
    preloadSamples(ctx, AMBIENT_SAMPLES);

    const makeNoise = (offset: number, playbackRate: number): AudioBufferSourceNode => {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      src.playbackRate.value = playbackRate;
      src.start(0, offset);
      this.sources.push(src);
      return src;
    };

    // Stadtrauschen: tiefes Dauerräuschen.
    const citySrc = makeNoise(0, 0.85);
    const cityFilter = ctx.createBiquadFilter();
    cityFilter.type = 'lowpass';
    cityFilter.frequency.value = 240;
    cityFilter.Q.value = 0.5;
    const cityGain = ctx.createGain();
    cityGain.gain.value = 0.045;
    citySrc.connect(cityFilter).connect(cityGain).connect(bus);

    const extraNodes: AudioNode[] = [];
    let voicesGain: GainNode | null = null;

    // Entfernte Stimmen: Bandpass-Rauschen, langsam schwenkend (leises Stadtgemurmel).
    if (!this.lowQuality) {
      const voiceSrc = makeNoise(0.62, 0.7);
      const voiceFilter = ctx.createBiquadFilter();
      voiceFilter.type = 'bandpass';
      voiceFilter.frequency.value = 520;
      voiceFilter.Q.value = 0.9;
      const voiceLayerGain = ctx.createGain();
      voiceLayerGain.gain.value = 0;
      const voiceLfo = ctx.createOscillator();
      voiceLfo.type = 'sine';
      voiceLfo.frequency.value = 0.13;
      const voiceLfoDepth = ctx.createGain();
      voiceLfoDepth.gain.value = 0.008;
      voiceLfo.connect(voiceLfoDepth).connect(voiceLayerGain.gain);
      voiceLfo.start();
      this.oscillators.push(voiceLfo);
      voiceSrc.connect(voiceFilter).connect(voiceLayerGain).connect(bus);
      voicesGain = voiceLayerGain;
      extraNodes.push(voiceFilter, voiceLayerGain, voiceLfoDepth);
    }

    // Wind: Bandpass, steigt mit dem Tempo, langsame Böen per LFO.
    const windSrc = makeNoise(0.4, 1);
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 520;
    windFilter.Q.value = 0.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.012;
    windSrc.connect(windFilter).connect(windGain).connect(bus);
    extraNodes.push(windFilter, windGain);
    if (!this.lowQuality) {
      const gustLfo = ctx.createOscillator();
      gustLfo.type = 'sine';
      gustLfo.frequency.value = 0.07;
      const gustDepth = ctx.createGain();
      gustDepth.gain.value = 0.012;
      gustLfo.connect(gustDepth).connect(windGain.gain);
      gustLfo.start();
      this.oscillators.push(gustLfo);
      extraNodes.push(gustDepth);
    }

    // Regen: helles Rauschen.
    const rainSrc = makeNoise(0.9, 1.4);
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1500;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rainSrc.connect(rainFilter).connect(rainGain).connect(bus);
    extraNodes.push(rainFilter, rainGain);

    // Meer: tiefes Rauschen mit langsamem Wellen-LFO.
    const seaSrc = makeNoise(1.3, 0.6);
    const seaFilter = ctx.createBiquadFilter();
    seaFilter.type = 'lowpass';
    seaFilter.frequency.value = 480;
    seaFilter.Q.value = 0.4;
    const seaGain = ctx.createGain();
    seaGain.gain.value = 0;
    const seaSwell = ctx.createGain();
    seaSwell.gain.value = 0.7;
    const seaLfo = ctx.createOscillator();
    seaLfo.type = 'sine';
    seaLfo.frequency.value = 0.11;
    const seaLfoGain = ctx.createGain();
    seaLfoGain.gain.value = 0.3;
    seaLfo.connect(seaLfoGain).connect(seaSwell.gain);
    seaLfo.start();
    this.oscillators.push(seaLfo);
    seaSrc.connect(seaFilter).connect(seaGain).connect(seaSwell).connect(bus);
    extraNodes.push(seaFilter, seaGain, seaSwell, seaLfoGain);

    this.windGain = windGain;
    this.windFilter = windFilter;
    this.rainGain = rainGain;
    this.seaGain = seaGain;
    this.cityVoicesGain = voicesGain;
    this.cityGain = cityGain;
    this.nodes = [cityFilter, cityGain, ...extraNodes];
    this.ctx = ctx;
    this.built = true;
    return true;
  }

  /**
   * Jeden Frame aufrufen.
   * @param dt Sekunden seit dem letzten Aufruf
   * @param speed Fahrzeugtempo in m/s (0 zu Fuss)
   * @param rain Regenstärke 0..1 (renderer.rain.currentIntensity)
   * @param waterDistance Abstand zur Wasserlinie in Metern (0 = am Wasser)
   * @param env Tages/Nacht-Faktoren für Möwen/Mücken/ferne Sirene
   */
  update(dt: number, speed: number, rain: number, waterDistance: number, env?: AmbientEnvironment): void {
    if (this.disposed) return;
    if (!this.ensureBuilt()) return;
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.25);
    const nightFactor = clamp(env?.nightFactor ?? 0, 0, 1);
    const dayFactor = clamp(env?.dayFactor ?? 1 - nightFactor, 0, 1);

    const wind = Math.pow(clamp((speed - 7) / 32, 0, 1), 1.4);
    const rainLevel = clamp(rain, 0, 1);
    const sea = clamp(1 - Math.max(0, waterDistance) / 140, 0, 1) * 0.9;
    const lakeDistance = Math.max(0, env?.lakeDistance ?? 999);
    const lake = clamp(1 - lakeDistance / 140, 0, 1) * 0.85;
    // 1 = mitten in der Stadt (weit weg vom Wasser), 0 = direkt am Strand.
    const cityProximity = clamp((waterDistance - 80) / 180, 0, 1);
    const voices = (0.012 + nightFactor * 0.012) * cityProximity * (1 - rainLevel * 0.4);

    const bus = this.audio.ambienceBusNode;
    if (!bus) return;
    // Echte Aufnahmen bevorzugen; Synthese-Schichten dienen nur als Fallback.
    this.ensureSampleLayers(ctx, bus, now);
    if (this.sampleBuilt) {
      this.updateSampleLevels(now, wind, rainLevel, sea, lake, cityProximity, nightFactor, dayFactor);
    } else {
      if (this.windGain && Math.abs(wind - this.lastWind) > 0.01) {
        this.lastWind = wind;
        this.windGain.gain.setTargetAtTime(0.012 + wind * 0.16, now, 0.3);
      }
      if (this.windFilter) {
        const targetFreq = 480 + wind * 900;
        if (Math.abs(targetFreq - this.lastWindFreq) > 20) {
          this.lastWindFreq = targetFreq;
          this.windFilter.frequency.setTargetAtTime(targetFreq, now, 0.4);
        }
      }
      if (this.rainGain && Math.abs(rainLevel - this.lastRain) > 0.01) {
        this.lastRain = rainLevel;
        this.rainGain.gain.setTargetAtTime(rainLevel * 0.14, now, 0.3);
      }
      if (this.seaGain && Math.abs(sea - this.lastSea) > 0.01) {
        this.lastSea = sea;
        this.seaGain.gain.setTargetAtTime(sea * 0.13, now, 0.6);
      }
      if (this.cityVoicesGain && Math.abs(voices - this.lastVoices) > 0.002) {
        this.lastVoices = voices;
        this.cityVoicesGain.gain.setTargetAtTime(voices, now, 0.8);
      }
    }

    if (step <= 0) return;

    // --- Möwen am Strand (tags, nahe Wasser, kein starker Regen)
    this.seagullTimer -= step;
    if (this.seagullTimer <= 0) {
      this.seagullTimer = this.lowQuality ? randomBetween(16, 32) : randomBetween(7, 18);
      if (bus && waterDistance < 220 && dayFactor > 0.35 && rainLevel < 0.55) {
        this.playSeagulls(bus, now);
      }
    }

    // --- Mücken in ruhiger Nacht
    this.mosquitoTimer -= step;
    if (this.mosquitoTimer <= 0) {
      this.mosquitoTimer = this.lowQuality ? randomBetween(20, 40) : randomBetween(9, 22);
      if (bus && !this.lowQuality && nightFactor > 0.55 && rainLevel < 0.35 && speed < 4) {
        this.playMosquito(bus, now);
      }
    }

    // --- Ferne Sirene in der Stadt
    this.sirenTimer -= step;
    if (this.sirenTimer <= 0) {
      this.sirenTimer = this.lowQuality ? randomBetween(70, 120) : randomBetween(30, 65);
      if (bus && !this.lowQuality && cityProximity > 0.5 && rainLevel < 0.75) {
        this.playDistantSiren(bus, now);
      }
    }

    // --- Donner bei starkem Schauer
    if (rainLevel > 0.7) {
      this.thunderTimer -= step;
      if (this.thunderTimer <= 0) {
        this.thunderTimer = this.lowQuality ? randomBetween(14, 28) : randomBetween(7, 18);
        if (bus) this.playThunder(bus, now, rainLevel);
      }
    } else {
      this.thunderTimer = Math.max(this.thunderTimer, randomBetween(4, 9));
    }

    // --- Polizeifunk (selten, nur nachts/abends in der Stadt und ohne starken Regen)
    this.radioChatterTimer -= step;
    if (this.radioChatterTimer <= 0) {
      this.radioChatterTimer = this.lowQuality ? randomBetween(180, 320) : randomBetween(90, 190);
      if (bus && !this.lowQuality && cityProximity > 0.5 && nightFactor > 0.3 && rainLevel < 0.7) {
        const radio = getSample(ctx, 'police_radio');
        if (radio) {
          const speakLen = Math.min(3.4, radio.duration);
          startBuffer(ctx, radio, bus, {
            time: now + 0.1,
            offset: Math.random() * Math.max(0.1, radio.duration - speakLen),
            duration: speakLen,
            gain: 0.16,
            playbackRate: 0.97 + Math.random() * 0.06,
          });
        }
      }
    }
  }

  // ------------------------------------------------------------ Sample-Schichten

  /** Baut die Sample-Endlosschleifen, sobald die Dateien dekodiert sind. */
  private ensureSampleLayers(ctx: AudioContext, bus: GainNode, now: number): void {
    if (this.sampleBuilt) return;
    const entries: Array<[SampleName, 'wind' | 'rain' | 'sea' | 'lake_water' | 'city_day' | 'city_night']> = [
      ['wind', 'wind'],
      ['rain', 'rain'],
      ['sea', 'sea'],
      ['lake_water', 'lake_water'],
      ['city_day', 'city_day'],
      ['city_night', 'city_night'],
    ];
    let found = false;
    for (const [name, role] of entries) {
      const buffer = getSample(ctx, name);
      if (!buffer) continue;
      found = true;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(bus);
      src.start(now, Math.random() * Math.max(0.01, buffer.duration - 0.5));
      this.sampleSources.push(src);
      this.nodes.push(gain);
      if (role === 'wind') this.sampleWindGain = gain;
      else if (role === 'rain') this.sampleRainGain = gain;
      else if (role === 'sea') this.sampleSeaGain = gain;
      else if (role === 'lake_water') this.sampleLakeGain = gain;
      else if (role === 'city_day') this.sampleCityDayGain = gain;
      else this.sampleCityNightGain = gain;
    }
    if (!found) return;
    this.sampleBuilt = true;
    // Synthese-Betten stumm schalten (nur noch Sample-Schichten).
    for (const synthGain of [this.windGain, this.rainGain, this.seaGain, this.cityGain, this.cityVoicesGain]) {
      if (!synthGain) continue;
      try {
        synthGain.gain.cancelScheduledValues(now);
        synthGain.gain.setTargetAtTime(0, now, 0.2);
      } catch {
        // Parameter waren schon automatisiert.
      }
    }
  }

  private updateSampleLevels(
    now: number,
    wind: number,
    rainLevel: number,
    sea: number,
    lake: number,
    cityProximity: number,
    nightFactor: number,
    dayFactor: number,
  ): void {
    const cityBase = cityProximity * (1 - rainLevel * 0.4);
    const windLevel = 0.02 + wind * 0.2;
    const rainLevelTarget = rainLevel * 0.18;
    const seaLevel = sea * 0.2;
    const lakeLevel = lake * 0.19;
    const cityDayLevel = cityBase * (0.03 + dayFactor * 0.045);
    const cityNightLevel = cityBase * (0.025 + nightFactor * 0.03);
    if (this.sampleWindGain && Math.abs(windLevel - this.lastSampleWind) > 0.005) {
      this.lastSampleWind = windLevel;
      this.sampleWindGain.gain.setTargetAtTime(windLevel, now, 0.3);
    }
    if (this.sampleRainGain && Math.abs(rainLevelTarget - this.lastSampleRain) > 0.005) {
      this.lastSampleRain = rainLevelTarget;
      this.sampleRainGain.gain.setTargetAtTime(rainLevelTarget, now, 0.3);
    }
    if (this.sampleSeaGain && Math.abs(seaLevel - this.lastSampleSea) > 0.005) {
      this.lastSampleSea = seaLevel;
      this.sampleSeaGain.gain.setTargetAtTime(seaLevel, now, 0.6);
    }
    if (this.sampleLakeGain && Math.abs(lakeLevel - this.lastSampleLake) > 0.005) {
      this.lastSampleLake = lakeLevel;
      this.sampleLakeGain.gain.setTargetAtTime(lakeLevel, now, 0.6);
    }
    if (this.sampleCityDayGain && Math.abs(cityDayLevel - this.lastSampleCityDay) > 0.002) {
      this.lastSampleCityDay = cityDayLevel;
      this.sampleCityDayGain.gain.setTargetAtTime(cityDayLevel, now, 0.8);
    }
    if (this.sampleCityNightGain && Math.abs(cityNightLevel - this.lastSampleCityNight) > 0.002) {
      this.lastSampleCityNight = cityNightLevel;
      this.sampleCityNightGain.gain.setTargetAtTime(cityNightLevel, now, 0.8);
    }
  }

  // ------------------------------------------------------------ Einmal-Ereignisse

  private playSeagulls(bus: GainNode, now: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const sample = getSample(ctx, 'seagulls');
    if (sample) {
      const len = Math.min(4.5, sample.duration);
      startBuffer(ctx, sample, bus, {
        time: now,
        offset: Math.random() * Math.max(0.05, sample.duration - len),
        duration: len,
        gain: 0.28,
        playbackRate: 0.96 + Math.random() * 0.08,
      });
      return;
    }
    const noise = this.audio.noiseBufferData;
    if (!noise) return;
    const cries = Math.random() < 0.5 ? 2 : 3;
    const basePitch = randomBetween(1350, 1750);
    for (let i = 0; i < cries; i += 1) {
      const t = now + i * randomBetween(0.2, 0.28);
      const dur = randomBetween(0.16, 0.22);
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(basePitch * randomBetween(0.92, 1.06), t);
      osc.frequency.exponentialRampToValueAtTime(basePitch * 0.62, t + dur);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1500;
      filter.Q.value = 2.4;
      const gain = ctx.createGain();
      const peak = 0.016 * randomBetween(0.7, 1);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(peak, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(filter).connect(gain).connect(bus);
      osc.start(t);
      osc.stop(t + dur + 0.02);
      osc.onended = () => {
        osc.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }
  }

  private playMosquito(bus: GainNode, now: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const vibrato = ctx.createOscillator();
    const vibratoDepth = ctx.createGain();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const base = randomBetween(4600, 5400);
    osc.frequency.setValueAtTime(base, now);
    vibrato.type = 'sine';
    vibrato.frequency.value = randomBetween(5.5, 8);
    vibratoDepth.gain.value = 140;
    vibrato.connect(vibratoDepth).connect(osc.frequency);
    const dur = randomBetween(1.1, 1.8);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.007, now + 0.25);
    gain.gain.setValueAtTime(0.007, now + dur - 0.35);
    gain.gain.linearRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain).connect(bus);
    osc.start(now);
    vibrato.start(now);
    osc.stop(now + dur + 0.02);
    vibrato.stop(now + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      vibrato.disconnect();
      vibratoDepth.disconnect();
      gain.disconnect();
    };
  }

  private playDistantSiren(bus: GainNode, now: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const sample = getSample(ctx, 'siren_wail');
    if (sample) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 850;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.045, now + 0.7);
      gain.gain.setValueAtTime(0.045, now + 2.5);
      gain.gain.linearRampToValueAtTime(0.0001, now + 3.4);
      const src = ctx.createBufferSource();
      src.buffer = sample;
      src.connect(filter).connect(gain).connect(bus);
      src.start(now, 0, 3.4);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
      return;
    }
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 740;
    lfo.type = 'sine';
    lfo.frequency.value = 0.55;
    lfoGain.gain.value = 210;
    lfo.connect(lfoGain).connect(osc.frequency);
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const dur = 3.4;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.014, now + 0.7);
    gain.gain.setValueAtTime(0.014, now + dur - 0.9);
    gain.gain.linearRampToValueAtTime(0.0001, now + dur);
    osc.connect(filter).connect(gain).connect(bus);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      lfo.disconnect();
      lfoGain.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  private playThunder(bus: GainNode, now: number, rainLevel: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const sample = getSample(ctx, 'thunder');
    if (sample) {
      startBuffer(ctx, sample, bus, {
        time: now,
        gain: 0.55 * clamp(rainLevel, 0.7, 1),
        playbackRate: this.lowQuality ? 1.08 : 1,
      });
      return;
    }
    const noise = this.audio.noiseBufferData;
    if (!noise) return;
    const dur = this.lowQuality ? 2.2 : 3.4;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(70, now + dur);
    filter.Q.value = 0.6;
    const gain = ctx.createGain();
    const peak = (this.lowQuality ? 0.18 : 0.26) * clamp(rainLevel, 0.7, 1);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter).connect(gain).connect(bus);
    src.start(now, Math.random());
    src.stop(now + dur + 0.05);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(58, now);
    sub.frequency.exponentialRampToValueAtTime(30, now + dur * 0.7);
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.exponentialRampToValueAtTime(0.1 * clamp(rainLevel, 0.7, 1), now + 0.2);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.75);
    sub.connect(subGain).connect(bus);
    sub.start(now);
    sub.stop(now + dur * 0.8);
    sub.onended = () => {
      sub.disconnect();
      subGain.disconnect();
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.built = false;
    for (const src of [...this.sources, ...this.sampleSources]) {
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
    this.sources = [];
    this.sampleSources = [];
    this.sampleBuilt = false;
    this.sampleWindGain = null;
    this.sampleRainGain = null;
    this.sampleSeaGain = null;
    this.sampleLakeGain = null;
    this.sampleCityDayGain = null;
    this.sampleCityNightGain = null;
    this.cityGain = null;
    for (const osc of this.oscillators) {
      try {
        osc.stop();
      } catch {
        // Oszillator war schon gestoppt.
      }
      try {
        osc.disconnect();
      } catch {
        // Node war schon getrennt.
      }
    }
    this.oscillators = [];
    for (const node of this.nodes) {
      try {
        node.disconnect();
      } catch {
        // Node war schon getrennt.
      }
    }
    this.nodes = [];
    this.windGain = null;
    this.windFilter = null;
    this.rainGain = null;
    this.seaGain = null;
    this.cityVoicesGain = null;
    this.ctx = null;
  }
}
