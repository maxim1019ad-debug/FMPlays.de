/**
 * Web-Audio-Engine für Web GTA: 100 % prozedurale Synthese, keine Audiodateien.
 * Alle Stimmen (Motor, Reifen, Sirene) sind live steuerbar; Einmal-Effekte werden
 * mit Oszillatoren/Rauschpuffern und Hüllkurven erzeugt und räumen sich selbst auf.
 */

export type GunSoundKind = 'pistol' | 'smg' | 'shotgun';
export type SirenKind = 'wail' | 'yelp';

export interface EngineVoice {
  /** rpm: 700..9000, load: 0..1 (Gaspedal), dt: Sekunden seit letztem Update. */
  setState(rpm: number, load: number, dt: number): void;
  /** Motor aus (Fahrzeug verlassen/explodiert). */
  stop(): void;
}

export interface TireVoice {
  /** slip: 0..1 (Driftstärke), speed: m/s. */
  setState(slip: number, speed: number): void;
  stop(): void;
}

export interface SirenVoice {
  /** proximity: 0 (weit weg) .. 1 (direkt am Spieler), closingSpeed: m/s (positiv = nähert sich). */
  setState(proximity: number, closingSpeed: number): void;
  setKind(kind: SirenKind): void;
  stop(): void;
}

export interface AmbienceVoice {
  /** rain: 0..1, wind: 0..1 */
  setLevels(rain: number, wind: number): void;
  stop(): void;
}

const NOISE_SECONDS = 2;
const SPEED_OF_SOUND = 343;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * NOISE_SECONDS);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function createDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(samples);
  const k = amount;
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private distortionCurve: Float32Array<ArrayBuffer> | null = null;
  private volume = 0.7;
  private radioVolume = 0.55;
  private sfxVolume = 0.9;
  private muted = false;
  private disposed = false;
  private readonly activeVoices = new Set<{ stop(): void }>();

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  get contextState(): AudioContextState | 'uninitialized' {
    return this.ctx?.state ?? 'uninitialized';
  }

  /**
   * Muss aus einer Nutzer-Geste (Klick/Taste) aufgerufen werden.
   * Erstellt den AudioContext beim ersten Mal und setzt ihn fort.
   */
  async unlock(): Promise<boolean> {
    if (this.disposed) return false;
    if (!this.ctx) {
      const Ctor =
        typeof window !== 'undefined'
          ? window.AudioContext ??
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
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

  /** Tab-Wechsel: AudioContext sauber anhalten (alle Klänge pausieren). */
  suspend(): void {
    if (this.disposed || !this.ctx) return;
    if (this.ctx.state !== 'running') return;
    try {
      void this.ctx.suspend().catch(() => {
        // Kontext konnte nicht angehalten werden.
      });
    } catch {
      // suspend() ist in sehr alten Browsern evtl. nicht vorhanden.
    }
  }

  /** Nach Tab-Wechsel: AudioContext wieder fortsetzen. */
  resume(): void {
    if (this.disposed || !this.ctx) return;
    if (this.ctx.state !== 'suspended') return;
    try {
      void this.ctx.resume().catch(() => {
        // Fortsetzen braucht evtl. eine neue Nutzer-Geste.
      });
    } catch {
      // resume() ist in sehr alten Browsern evtl. nicht vorhanden.
    }
  }

  setVolume(volume: number): void {
    this.volume = clamp(volume, 0, 1);
    this.applyMasterGain();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGain();
  }

  get isMuted(): boolean {
    return this.muted;
  }

  // ---------------------------------------------------------------- Zugriff für Audio-Module

  /** Laufender AudioContext (null vor unlock()). */
  get audioContext(): AudioContext | null {
    return this.ctx;
  }

  /** Bus für Radio/Musik (Radio-Lautstärke). */
  get musicBusNode(): GainNode | null {
    return this.musicBus;
  }

  /** Bus für Einmal-Effekte (Schritte, Hupe, Türen, Waffen). */
  get sfxBusNode(): GainNode | null {
    return this.sfxBus;
  }

  /** Bus für Umgebungsgeräusche (Stadt, Wind, Regen, Meer). */
  get ambienceBusNode(): GainNode | null {
    return this.ambienceBus;
  }

  /** 2-s-Rauschpuffer für Synthese (null vor unlock()). */
  get noiseBufferData(): AudioBuffer | null {
    return this.noiseBuffer;
  }

  /** Radio-/Musik-Pegel 0..1 (zusätzlich zum Master). */
  setRadioVolume(volume: number): void {
    this.radioVolume = clamp(volume, 0, 1);
    this.applyBusGains();
  }

  /** Effekt-Pegel 0..1 (zusätzlich zum Master). */
  setSfxVolume(volume: number): void {
    this.sfxVolume = clamp(volume, 0, 1);
    this.applyBusGains();
  }

  // ---------------------------------------------------------------- Einmal-Effekte

  playUiClick(pitch = 880): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.6, now + 0.06);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(gain).connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.1);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  playPickup(): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    [660, 990].forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const start = now + index * 0.07;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain).connect(bus);
      osc.start(start);
      osc.stop(start + 0.18);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    });
  }

  playHurt(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.22);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.24, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    osc.connect(filter).connect(gain).connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.32);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  playImpact(strength = 1, metal = false): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const amount = clamp(strength, 0.1, 2);
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = metal ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(metal ? 2600 : 520 + amount * 300, now);
    filter.Q.setValueAtTime(metal ? 6 : 0.8, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.28 * amount, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (metal ? 0.22 : 0.16));
    source.connect(filter).connect(gain).connect(this.sfxBus);
    source.start(now, Math.random() * 1.5, 0.3);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    if (!metal) {
      const thump = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(110, now);
      thump.frequency.exponentialRampToValueAtTime(45, now + 0.12);
      thumpGain.gain.setValueAtTime(0.22 * amount, now);
      thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      thump.connect(thumpGain).connect(this.sfxBus);
      thump.start(now);
      thump.stop(now + 0.16);
      thump.onended = () => {
        thump.disconnect();
        thumpGain.disconnect();
      };
    }
  }

  playGunshot(kind: GunSoundKind = 'pistol'): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const config = {
      pistol: { noiseGain: 0.5, duration: 0.16, cutoff: 2600, thump: 150, thumpGain: 0.32 },
      smg: { noiseGain: 0.38, duration: 0.11, cutoff: 3200, thump: 190, thumpGain: 0.2 },
      shotgun: { noiseGain: 0.7, duration: 0.34, cutoff: 1400, thump: 90, thumpGain: 0.45 },
    }[kind];

    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(config.cutoff, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(180, config.cutoff * 0.18), now + config.duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(config.noiseGain, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + config.duration);
    source.connect(filter).connect(gain).connect(this.sfxBus);
    source.start(now, Math.random() * 1.4, config.duration + 0.05);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };

    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(config.thump, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + config.duration * 0.8);
    thumpGain.gain.setValueAtTime(config.thumpGain, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + config.duration);
    thump.connect(thumpGain).connect(this.sfxBus);
    thump.start(now);
    thump.stop(now + config.duration + 0.02);
    thump.onended = () => {
      thump.disconnect();
      thumpGain.disconnect();
    };
  }

  playExplosion(scale = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const size = clamp(scale, 0.4, 2);
    const duration = 1.1 * size;

    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(70, now + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.85 * size, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter).connect(gain).connect(this.sfxBus);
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
    sub.frequency.setValueAtTime(80, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + duration * 0.7);
    subGain.gain.setValueAtTime(0.7 * size, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.8);
    sub.connect(subGain).connect(this.sfxBus);
    sub.start(now);
    sub.stop(now + duration * 0.85);
    sub.onended = () => {
      sub.disconnect();
      subGain.disconnect();
    };
  }

  playWantedAlert(level: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    const pulses = clamp(Math.round(level), 1, 5);
    for (let i = 0; i < pulses; i += 1) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + i * 0.16;
      osc.type = 'square';
      osc.frequency.setValueAtTime(720, start);
      osc.frequency.setValueAtTime(960, start + 0.07);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.09, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      osc.connect(gain).connect(this.sfxBus);
      osc.start(start);
      osc.stop(start + 0.15);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    }
  }

  // ---------------------------------------------------------------- Dauerhafte Stimmen

  /** Motorstimme: zwei Oszillatoren + Verzerrer + Tiefpass, live nach RPM und Last. */
  createEngineVoice(): EngineVoice | null {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return null;
    if (!this.distortionCurve) this.distortionCurve = createDistortionCurve(18);

    const oscMain = ctx.createOscillator();
    const oscSub = ctx.createOscillator();
    const subGain = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    oscMain.type = 'sawtooth';
    oscSub.type = 'square';
    oscMain.frequency.value = 55;
    oscSub.frequency.value = 27.5;
    subGain.gain.value = 0.5;
    shaper.curve = this.distortionCurve;
    shaper.oversample = '2x';
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    filter.Q.value = 1.4;
    gain.gain.value = 0;

    oscMain.connect(shaper);
    oscSub.connect(subGain).connect(shaper);
    shaper.connect(filter).connect(gain).connect(this.sfxBus);
    oscMain.start();
    oscSub.start();

    let stopped = false;
    const voice: EngineVoice = {
      setState: (rpm, load, dt) => {
        if (stopped) return;
        const safeRpm = clamp(rpm, 650, 9000);
        const safeLoad = clamp(load, 0, 1);
        const now = ctx.currentTime;
        const baseFreq = safeRpm / 30;
        const smoothing = Math.max(0.012, Math.min(0.12, dt * 0.6));
        oscMain.frequency.setTargetAtTime(baseFreq, now, smoothing);
        oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, smoothing);
        filter.frequency.setTargetAtTime(380 + safeLoad * 2100 + safeRpm * 0.09, now, 0.05);
        gain.gain.setTargetAtTime(0.035 + safeLoad * 0.085 + (safeRpm / 9000) * 0.02, now, 0.06);
      },
      stop: () => {
        if (stopped) return;
        stopped = true;
        this.activeVoices.delete(voice);
        const now = ctx.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0, now, 0.05);
        try {
          oscMain.stop(now + 0.35);
          oscSub.stop(now + 0.35);
        } catch {
          // Oszillator war schon gestoppt.
        }
        window.setTimeout(() => {
          oscMain.disconnect();
          oscSub.disconnect();
          subGain.disconnect();
          shaper.disconnect();
          filter.disconnect();
          gain.disconnect();
        }, 420);
      },
    };
    this.activeVoices.add(voice);
    return voice;
  }

  /** Reifenquietschen: gefiltertes Rauschen mit schmalem Bandpass, gesteuert über Schlupf. */
  createTireVoice(): TireVoice | null {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noiseBuffer) return null;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1150;
    filter.Q.value = 5.5;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(this.sfxBus);
    source.start();

    let stopped = false;
    const voice: TireVoice = {
      setState: (slip, speed) => {
        if (stopped) return;
        const now = ctx.currentTime;
        const amount = clamp(slip, 0, 1) * clamp(speed / 12, 0, 1);
        filter.frequency.setTargetAtTime(900 + amount * 650, now, 0.05);
        gain.gain.setTargetAtTime(amount * 0.22, now, 0.04);
      },
      stop: () => {
        if (stopped) return;
        stopped = true;
        this.activeVoices.delete(voice);
        const now = ctx.currentTime;
        gain.gain.setTargetAtTime(0, now, 0.04);
        try {
          source.stop(now + 0.25);
        } catch {
          // Quelle war schon gestoppt.
        }
        window.setTimeout(() => {
          source.disconnect();
          filter.disconnect();
          gain.disconnect();
        }, 300);
      },
    };
    this.activeVoices.add(voice);
    return voice;
  }

  /**
   * Sirene: Wail (auf- und abschwellend) oder Yelp (schneller Wechsel).
   * Nähe steuert Lautstärke und Stereo-Pan, die Annäherungsgeschwindigkeit die Tonhöhe
   * (Doppler-ähnlicher Effekt).
   */
  createSirenVoice(kind: SirenKind = 'wail'): SirenVoice | null {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return null;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();

    osc.type = 'triangle';
    osc.frequency.value = 820;
    lfo.type = kind === 'yelp' ? 'square' : 'sine';
    lfo.frequency.value = kind === 'yelp' ? 4.5 : 0.55;
    lfoGain.gain.value = kind === 'yelp' ? 250 : 300;
    lfo.connect(lfoGain).connect(osc.frequency);
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    filter.Q.value = 1.2;
    gain.gain.value = 0;
    panner.pan.value = 0;

    osc.connect(filter).connect(gain).connect(panner).connect(this.sfxBus);
    osc.start();
    lfo.start();

    let stopped = false;
    let currentKind = kind;
    const voice: SirenVoice = {
      setState: (proximity, closingSpeed) => {
        if (stopped) return;
        const now = ctx.currentTime;
        const prox = clamp(proximity, 0, 1);
        // Doppler-ähnlich: Annäherung erhöht die Tonhöhe, Entfernung senkt sie leicht.
        const doppler = 1 + clamp(closingSpeed / SPEED_OF_SOUND, -0.12, 0.18);
        osc.detune.setTargetAtTime((doppler - 1) * 1200, now, 0.08);
        gain.gain.setTargetAtTime(0.001 + prox * prox * 0.16, now, 0.08);
        panner.pan.setTargetAtTime(clamp(closingSpeed / 25, -0.8, 0.8) * (1 - prox), now, 0.1);
      },
      setKind: (nextKind) => {
        if (stopped || nextKind === currentKind) return;
        currentKind = nextKind;
        const now = ctx.currentTime;
        lfo.type = nextKind === 'yelp' ? 'square' : 'sine';
        lfo.frequency.setTargetAtTime(nextKind === 'yelp' ? 4.5 : 0.55, now, 0.05);
        lfoGain.gain.setTargetAtTime(nextKind === 'yelp' ? 250 : 300, now, 0.05);
      },
      stop: () => {
        if (stopped) return;
        stopped = true;
        this.activeVoices.delete(voice);
        const now = ctx.currentTime;
        gain.gain.setTargetAtTime(0, now, 0.06);
        try {
          osc.stop(now + 0.3);
          lfo.stop(now + 0.3);
        } catch {
          // Oszillatoren waren schon gestoppt.
        }
        window.setTimeout(() => {
          osc.disconnect();
          lfo.disconnect();
          lfoGain.disconnect();
          filter.disconnect();
          gain.disconnect();
          panner.disconnect();
        }, 360);
      },
    };
    this.activeVoices.add(voice);
    return voice;
  }

  /** Wind- und Regenbett (Ambience). */
  createAmbience(): AmbienceVoice | null {
    const ctx = this.ctx;
    if (!ctx || !this.ambienceBus || !this.noiseBuffer) return null;

    const windSource = ctx.createBufferSource();
    windSource.buffer = this.noiseBuffer;
    windSource.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 380;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter).connect(windGain).connect(this.ambienceBus);
    windSource.start();

    const rainSource = ctx.createBufferSource();
    rainSource.buffer = this.noiseBuffer;
    rainSource.loop = true;
    rainSource.playbackRate.value = 1.3;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1400;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rainSource.connect(rainFilter).connect(rainGain).connect(this.ambienceBus);
    rainSource.start(0, 0.7);

    let stopped = false;
    const voice: AmbienceVoice = {
      setLevels: (rain, wind) => {
        if (stopped) return;
        const now = ctx.currentTime;
        const safeRain = clamp(rain, 0, 1);
        const safeWind = clamp(wind, 0, 1);
        rainGain.gain.setTargetAtTime(safeRain * 0.16, now, 0.25);
        windGain.gain.setTargetAtTime(0.008 + safeWind * 0.07, now, 0.35);
      },
      stop: () => {
        if (stopped) return;
        stopped = true;
        this.activeVoices.delete(voice);
        const now = ctx.currentTime;
        rainGain.gain.setTargetAtTime(0, now, 0.1);
        windGain.gain.setTargetAtTime(0, now, 0.1);
        try {
          windSource.stop(now + 0.5);
          rainSource.stop(now + 0.5);
        } catch {
          // Quellen waren schon gestoppt.
        }
        window.setTimeout(() => {
          windSource.disconnect();
          windFilter.disconnect();
          windGain.disconnect();
          rainSource.disconnect();
          rainFilter.disconnect();
          rainGain.disconnect();
        }, 560);
      },
    };
    this.activeVoices.add(voice);
    return voice;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const voice of Array.from(this.activeVoices)) {
      try {
        voice.stop();
      } catch {
        // Stimme war bereits gestoppt.
      }
    }
    this.activeVoices.clear();
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.ambienceBus = null;
    this.noiseBuffer = null;
    if (ctx) {
      void ctx.close().catch(() => {
        // Kontext war bereits geschlossen.
      });
    }
  }

  private buildGraph(ctx: AudioContext): void {
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 24;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.18;
    this.master.connect(compressor).connect(ctx.destination);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfxVolume;
    this.sfxBus.connect(this.master);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.radioVolume;
    this.musicBus.connect(this.master);

    this.ambienceBus = ctx.createGain();
    this.ambienceBus.gain.value = 0.9;
    this.ambienceBus.connect(this.master);

    this.noiseBuffer = createNoiseBuffer(ctx);
    this.distortionCurve = createDistortionCurve(18);
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.master) return;
    const target = this.muted ? 0 : this.volume;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
  }

  private applyBusGains(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.musicBus?.gain.setTargetAtTime(this.radioVolume, now, 0.03);
    this.sfxBus?.gain.setTargetAtTime(this.sfxVolume, now, 0.03);
  }
}
