import type { AudioEngine } from '../core/AudioEngine';

/**
 * Umgebungsgeräusche (Ambience), komplett synthetisch aus dem Rauschpuffer:
 * - Stadtrauschen: leises, tiefes Verkehrs-/Stadtbett (immer an)
 * - Wind: Bandpass-Rauschen, steigt mit dem Tempo
 * - Regen: helles Rauschen, wenn das Regen-System (renderer.rain) aktiv ist
 * - Meer: tiefes Rauschen mit langsamem Wellen-LFO in Strandnähe (Distanz zur Wasserlinie)
 *
 * Alle Pegel werden geglättet (setTargetAtTime) und nur bei nennenswerter Änderung
 * geschrieben, damit im Frame keine überflüssigen Automatisierungsaufrufe entstehen.
 */

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export class AmbientAudio {
  private readonly audio: AudioEngine;
  private ctx: AudioContext | null = null;
  private built = false;
  private disposed = false;

  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private seaGain: GainNode | null = null;
  private seaLfo: OscillatorNode | null = null;

  private sources: AudioBufferSourceNode[] = [];
  private nodes: AudioNode[] = [];

  private lastWind = -1;
  private lastRain = -1;
  private lastSea = -1;

  constructor(audio: AudioEngine) {
    this.audio = audio;
  }

  get isBuilt(): boolean {
    return this.built;
  }

  /** Baut den Graph beim ersten Aufruf, sobald der AudioContext läuft. */
  private ensureBuilt(): boolean {
    if (this.built) return true;
    if (this.disposed) return false;
    const ctx = this.audio.audioContext;
    const bus = this.audio.ambienceBusNode;
    const noise = this.audio.noiseBufferData;
    if (!ctx || !bus || !noise) return false;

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
    cityGain.gain.value = 0.05;
    citySrc.connect(cityFilter).connect(cityGain).connect(bus);

    // Wind: Bandpass, steigt mit dem Tempo.
    const windSrc = makeNoise(0.4, 1);
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 520;
    windFilter.Q.value = 0.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windFilter).connect(windGain).connect(bus);

    // Regen: helles Rauschen.
    const rainSrc = makeNoise(0.9, 1.4);
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1600;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rainSrc.connect(rainFilter).connect(rainGain).connect(bus);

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
    seaSrc.connect(seaFilter).connect(seaGain).connect(seaSwell).connect(bus);

    this.windGain = windGain;
    this.rainGain = rainGain;
    this.seaGain = seaGain;
    this.seaLfo = seaLfo;
    this.nodes = [cityFilter, cityGain, windFilter, windGain, rainFilter, rainGain, seaFilter, seaGain, seaSwell, seaLfoGain];
    this.ctx = ctx;
    this.built = true;
    return true;
  }

  /**
   * Jeden Frame aufrufen.
   * @param speed Fahrzeugtempo in m/s (0 zu Fuss)
   * @param rain Regenstärke 0..1 (renderer.rain.currentIntensity)
   * @param waterDistance Abstand zur Wasserlinie in Metern (0 = am Wasser)
   */
  update(_dt: number, speed: number, rain: number, waterDistance: number): void {
    if (this.disposed) return;
    if (!this.ensureBuilt()) return;
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;

    const wind = Math.pow(clamp((speed - 7) / 32, 0, 1), 1.4);
    const rainLevel = clamp(rain, 0, 1);
    const sea = clamp(1 - Math.max(0, waterDistance) / 140, 0, 1) * 0.9;

    if (this.windGain && Math.abs(wind - this.lastWind) > 0.01) {
      this.lastWind = wind;
      this.windGain.gain.setTargetAtTime(wind * 0.16, now, 0.25);
    }
    if (this.rainGain && Math.abs(rainLevel - this.lastRain) > 0.01) {
      this.lastRain = rainLevel;
      this.rainGain.gain.setTargetAtTime(rainLevel * 0.14, now, 0.3);
    }
    if (this.seaGain && Math.abs(sea - this.lastSea) > 0.01) {
      this.lastSea = sea;
      this.seaGain.gain.setTargetAtTime(sea * 0.13, now, 0.6);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.built = false;
    for (const src of this.sources) {
      try {
        src.stop();
      } catch {
        // Quelle war schon gestoppt.
      }
      src.disconnect();
    }
    this.sources = [];
    try {
      this.seaLfo?.stop();
    } catch {
      // LFO war schon gestoppt.
    }
    for (const node of this.nodes) node.disconnect();
    this.nodes = [];
    this.windGain = null;
    this.rainGain = null;
    this.seaGain = null;
    this.seaLfo = null;
    this.ctx = null;
  }
}
