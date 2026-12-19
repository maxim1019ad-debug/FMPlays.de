import { getSample, preloadSamples, startBuffer, type SampleName } from '../audio/SampleLibrary';
import { roomCutoffHz } from '../audio/urbanAudioLogic';

/**
 * Web-Audio-Engine für Web GTA: nutzt echte Aufnahmen aus /assets/webgta/audio/
 * und fällt nur dann auf Synthese (Oszillatoren/Rauschen) zurück, wenn eine Datei
 * nicht geladen werden kann. Einmal-Effekte räumen sich selbst auf.
 */

export type GunSoundKind = 'pistol' | 'smg' | 'shotgun' | 'revolver' | 'rifle' | 'sniper' | 'pdw' | 'carbine';
export type SirenKind = 'wail' | 'yelp' | 'hilo' | 'pulse';

/** Dauerhafte Rausch-Stimme (Feuer-Knistern, Wasserstrahl). */
export interface NoiseLoopVoice {
  /** level: 0..1 (0 = stumm, wird leise weitergeführt). */
  setLevel(level: number): void;
  stop(): void;
}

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

/** Lowpass-Grenzfrequenz fuer Unterwasser-Daempfung (0 = normal, 1 = voll unter Wasser). */
export function underwaterCutoffHz(amount: number): number {
  const a = clamp(Number.isFinite(amount) ? amount : 0, 0, 1);
  return 20000 * Math.pow(0.026, a);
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
  private underwaterFilter: BiquadFilterNode | null = null;
  private underwaterAmount = 0;
  private roomFilter: BiquadFilterNode | null = null;
  private roomDamping = 0;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private voiceBus: GainNode | null = null;
  private voiceVolume = 0.8;
  private activeVoiceSource: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private readonly voiceBuffers = new Map<string, AudioBuffer>();
  private readonly voicePending = new Map<string, Promise<AudioBuffer | null>>();
  private noiseBuffer: AudioBuffer | null = null;
  private distortionCurve: Float32Array<ArrayBuffer> | null = null;
  private volume = 0.7;
  private radioVolume = 0.6;
  private sfxVolume = 0.85;
  private ambienceVolume = 0.85;
  private musicVolume = 0.45;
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

  /** Aktueller Master-Lautstärkepegel 0..1 (für Module mit eigenem Graph, z. B. Motor). */
  get volumeLevel(): number {
    return this.volume;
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

  /** Eigener Bus für dezente Hintergrundmusik (Musik-Lautstärke, getrennt vom Radio). */
  get backgroundMusicBusNode(): GainNode | null {
    return this.bgmBus;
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

  /** Umgebungs-Pegel 0..1 (zusätzlich zum Master). */
  setAmbienceVolume(volume: number): void {
    this.ambienceVolume = clamp(volume, 0, 1);
    this.applyBusGains();
  }

  /** Hintergrundmusik-Pegel 0..1 (zusätzlich zum Master). */
  setMusicVolume(volume: number): void {
    this.musicVolume = clamp(volume, 0, 1);
    this.applyBusGains();
  }

  /** Stimmen-Pegel 0..1 für echte Sprachaufnahmen (zusätzlich zum Master). */
  setVoiceVolume(volume: number): void {
    this.voiceVolume = clamp(volume, 0, 1);
    this.applyBusGains();
  }

  /**
   * Spielt eine echte Sprachaufnahme (z. B. voice_ida.mp3) über den Stimmen-Bus.
   * Gibt false zurück, wenn Audio (noch) nicht bereit ist oder die Datei fehlt –
   * der Untertitel bleibt dann einfach stehen. Eine neue Stimme stoppt die alte.
   */
  async playVoice(file: string): Promise<boolean> {
    const ctx = this.ctx;
    if (this.disposed || !ctx || !this.voiceBus) return false;
    try {
      if (ctx.state === 'suspended') await ctx.resume();
      if (ctx.state !== 'running') return false;
      let buffer = this.voiceBuffers.get(file) ?? null;
      if (!buffer) {
        let pending = this.voicePending.get(file);
        if (!pending) {
          pending = (async (): Promise<AudioBuffer | null> => {
            try {
              const response = await fetch(`/assets/webgta/audio/${file}`);
              if (!response.ok) return null;
              const data = await response.arrayBuffer();
              const decoded = await new Promise<AudioBuffer>((resolve, reject) => {
                try {
                  const result = ctx.decodeAudioData(data, resolve, reject);
                  if (result && typeof (result as Promise<AudioBuffer>).then === 'function') {
                    (result as Promise<AudioBuffer>).then(resolve, reject);
                  }
                } catch (error) {
                  reject(error);
                }
              });
              this.voiceBuffers.set(file, decoded);
              return decoded;
            } catch {
              return null;
            } finally {
              this.voicePending.delete(file);
            }
          })();
          this.voicePending.set(file, pending);
        }
        buffer = await pending;
      }
      if (!buffer || this.disposed || !this.voiceBus) return false;
      this.stopVoice();
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = 1;
      src.connect(gain).connect(this.voiceBus);
      const active = { src, gain };
      this.activeVoiceSource = active;
      src.onended = () => {
        if (this.activeVoiceSource === active) this.activeVoiceSource = null;
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // Nodes waren bereits getrennt.
        }
      };
      src.start();
      return true;
    } catch {
      return false;
    }
  }

  /** Stoppt die aktuell laufende Sprachaufnahme. */
  stopVoice(): void {
    const active = this.activeVoiceSource;
    if (!active) return;
    this.activeVoiceSource = null;
    try {
      active.src.stop();
    } catch {
      // Quelle war schon gestoppt.
    }
  }

  /** Getrennte Lautstärken auf einmal setzen (aus den Spiel-Einstellungen). */
  setMixLevels(levels: {
    sfx?: number;
    ambience?: number;
    music?: number;
    radio?: number;
    voice?: number;
  }): void {
    if (levels.sfx !== undefined) this.sfxVolume = clamp(levels.sfx, 0, 1);
    if (levels.ambience !== undefined) this.ambienceVolume = clamp(levels.ambience, 0, 1);
    if (levels.music !== undefined) this.musicVolume = clamp(levels.music, 0, 1);
    if (levels.radio !== undefined) this.radioVolume = clamp(levels.radio, 0, 1);
    if (levels.voice !== undefined) this.voiceVolume = clamp(levels.voice, 0, 1);
    this.applyBusGains();
  }

  /** Unterwasser-Daempfung 0 (normal) .. 1 (unter Wasser, dumpfer Lowpass). */
  setUnderwater(amount: number): void {
    const next = clamp(Number.isFinite(amount) ? amount : 0, 0, 1);
    if (Math.abs(next - this.underwaterAmount) < 0.01) return;
    this.underwaterAmount = next;
    this.applyUnderwaterFilter();
  }

  get underwaterLevel(): number {
    return this.underwaterAmount;
  }

  /** Raumdämpfung 0 (draußen) .. 0.9 (Tunnel): Gebäude, Garagen und Tunnel klingen dumpfer. */
  setRoomDamping(amount: number): void {
    const next = clamp(Number.isFinite(amount) ? amount : 0, 0, 1);
    if (Math.abs(next - this.roomDamping) < 0.01) return;
    this.roomDamping = next;
    this.applyRoomFilter();
  }

  get roomDampingLevel(): number {
    return this.roomDamping;
  }

  private applyRoomFilter(): void {
    const ctx = this.ctx;
    const filter = this.roomFilter;
    if (!ctx || !filter) return;
    const now = ctx.currentTime;
    filter.frequency.setTargetAtTime(roomCutoffHz(this.roomDamping), now, 0.12);
  }

  private applyUnderwaterFilter(): void {
    const ctx = this.ctx;
    const filter = this.underwaterFilter;
    if (!ctx || !filter) return;
    const now = ctx.currentTime;
    filter.frequency.setTargetAtTime(underwaterCutoffHz(this.underwaterAmount), now, 0.08);
    filter.Q.setTargetAtTime(0.4 + this.underwaterAmount * 1.2, now, 0.08);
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
    const sample = getSample(ctx, 'pickup');
    if (sample) {
      startBuffer(ctx, sample, bus, { gain: 0.85 });
      return;
    }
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

  /** Werkzeuggeräusch für die Werkstatt (Ratsche/Schlagschrauber, synthetisch). */
  playWorkshopTool(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 4; i += 1) {
      const start = now + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(260 + i * 24, start);
      osc.frequency.exponentialRampToValueAtTime(150, start + 0.045);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.07, start + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.05);
      osc.connect(gain).connect(this.sfxBus);
      osc.start(start);
      osc.stop(start + 0.06);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    }
  }

  /** Pressluft-Zischen (z. B. Lackieren oder Reifenwechsel). */
  playPneumatic(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.frequency.exponentialRampToValueAtTime(900, now + 0.35);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    source.connect(filter).connect(gain).connect(this.sfxBus);
    source.start(now, Math.random() * 1.2, 0.4);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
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
    const SAMPLE_FOR_KIND: Readonly<Record<GunSoundKind, SampleName>> = {
      pistol: 'gun_pistol',
      smg: 'gun_smg',
      shotgun: 'gun_shotgun',
      revolver: 'gun_revolver',
      rifle: 'gun_rifle',
      sniper: 'gun_sniper',
      pdw: 'gun_pdw',
      carbine: 'gun_carbine',
    };
    const sampleKey = SAMPLE_FOR_KIND[kind] ?? 'gun_pistol';
    // Alle Waffen nutzen echte CC0-Aufnahmen; nur wenn sie (noch) fehlen, greift Synthese.
    preloadSamples(ctx, [sampleKey]);
    const sample = getSample(ctx, sampleKey);
    if (sample) {
      startBuffer(ctx, sample, this.sfxBus, { gain: 0.9, playbackRate: 0.97 + Math.random() * 0.06 });
      return;
    }
    const now = ctx.currentTime;
    const config = {
      pistol: { noiseGain: 0.5, duration: 0.16, cutoff: 2600, thump: 150, thumpGain: 0.32 },
      smg: { noiseGain: 0.38, duration: 0.11, cutoff: 3200, thump: 190, thumpGain: 0.2 },
      shotgun: { noiseGain: 0.7, duration: 0.34, cutoff: 1400, thump: 90, thumpGain: 0.45 },
      revolver: { noiseGain: 0.62, duration: 0.26, cutoff: 1900, thump: 110, thumpGain: 0.42 },
      rifle: { noiseGain: 0.46, duration: 0.14, cutoff: 2800, thump: 170, thumpGain: 0.26 },
      sniper: { noiseGain: 0.82, duration: 0.5, cutoff: 1100, thump: 70, thumpGain: 0.5 },
      pdw: { noiseGain: 0.34, duration: 0.09, cutoff: 3500, thump: 210, thumpGain: 0.16 },
      carbine: { noiseGain: 0.55, duration: 0.2, cutoff: 2300, thump: 130, thumpGain: 0.34 },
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

  /** Donner im Gewitter: echte ferne/nahe Aufnahme, sonst gefiltertes Rauschen (verzögert zum Blitz). */
  playThunder(delayMs = 0, strength = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noiseBuffer) return;
    const delay = Math.max(0, delayMs) / 1000;
    const now = ctx.currentTime + delay;
    const size = clamp(strength, 0.35, 1.2);
    // Kurze Verzögerung = naher Einschlag, lange = ferner Donner.
    const near = delay * 1000 < 1100 || size > 1.05;
    preloadSamples(ctx, ['thunder_far', 'thunder_near']);
    const thunderSample = getSample(ctx, near ? 'thunder_near' : 'thunder_far');
    if (thunderSample) {
      startBuffer(ctx, thunderSample, this.sfxBus, {
        time: now,
        gain: (near ? 0.72 : 0.6) * size,
        playbackRate: near ? 0.98 + Math.random() * 0.04 : 0.94 + Math.random() * 0.08,
      });
      return;
    }
    const duration = 2.2 + size * 1.1;

    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(70, now + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.55 * size, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.28 * size, now + duration * 0.45);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter).connect(gain).connect(this.sfxBus);
    source.start(now, Math.random());
    source.stop(now + duration + 0.05);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };

    // Kurzer erster Knall-Akzent (ferner Donner).
    const crackSource = ctx.createBufferSource();
    crackSource.buffer = this.noiseBuffer;
    crackSource.loop = true;
    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(140 + size * 90, now);
    crackFilter.Q.setValueAtTime(0.7, now);
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.0001, now);
    crackGain.gain.exponentialRampToValueAtTime(0.3 * size, now + 0.03);
    crackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    crackSource.connect(crackFilter).connect(crackGain).connect(this.sfxBus);
    crackSource.start(now + 0.01, Math.random());
    crackSource.stop(now + 0.6);
    crackSource.onended = () => {
      crackSource.disconnect();
      crackFilter.disconnect();
      crackGain.disconnect();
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

  /** Motorstimme: echte Motoraufnahme mit Drehzahl-Pitch, sonst Oszillator-Synthese. */
  createEngineVoice(): EngineVoice | null {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return null;
    const sample = getSample(ctx, 'engine_car_1');
    if (sample) {
      const source = ctx.createBufferSource();
      source.buffer = sample;
      source.loop = true;
      source.playbackRate.value = 0.7;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      filter.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(this.sfxBus);
      source.start();
      let stopped = false;
      const voice: EngineVoice = {
        setState: (rpm, load, dt) => {
          if (stopped) return;
          const safeRpm = clamp(rpm, 650, 9000);
          const safeLoad = clamp(load, 0, 1);
          const now = ctx.currentTime;
          const smoothing = Math.max(0.015, Math.min(0.12, dt * 0.6));
          source.playbackRate.setTargetAtTime(clamp(safeRpm / 1800, 0.55, 3.2), now, smoothing);
          filter.frequency.setTargetAtTime(450 + safeLoad * 1800 + safeRpm * 0.1, now, 0.06);
          gain.gain.setTargetAtTime(0.1 + safeLoad * 0.12 + (safeRpm / 9000) * 0.05, now, 0.06);
        },
        stop: () => {
          if (stopped) return;
          stopped = true;
          this.activeVoices.delete(voice);
          const now = ctx.currentTime;
          gain.gain.setTargetAtTime(0, now, 0.05);
          try {
            source.stop(now + 0.35);
          } catch {
            // Quelle war schon gestoppt.
          }
          window.setTimeout(() => {
            source.disconnect();
            filter.disconnect();
            gain.disconnect();
          }, 420);
        },
      };
      this.activeVoices.add(voice);
      return voice;
    }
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

  /** Reifenquietschen: echte Aufnahme per Schlupf gesteuert, sonst Rauschen. */
  createTireVoice(): TireVoice | null {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noiseBuffer) return null;
    const sample = getSample(ctx, 'tire_screech');
    if (sample) {
      const source = ctx.createBufferSource();
      source.buffer = sample;
      source.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(this.sfxBus);
      source.start();
      let stopped = false;
      const voice: TireVoice = {
        setState: (slip, speed) => {
          if (stopped) return;
          const now = ctx.currentTime;
          const amount = clamp(slip, 0, 1) * clamp(speed / 12, 0, 1);
          source.playbackRate.setTargetAtTime(0.92 + amount * 0.16, now, 0.05);
          gain.gain.setTargetAtTime(amount * 0.32, now, 0.04);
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
            gain.disconnect();
          }, 300);
        },
      };
      this.activeVoices.add(voice);
      return voice;
    }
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
    const wailSample = getSample(ctx, 'siren_wail');
    const yelpSample = getSample(ctx, 'siren_yelp');
    if (wailSample || yelpSample) {
      const gain = ctx.createGain();
      const panner = ctx.createStereoPanner();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 4200;
      gain.gain.value = 0;
      panner.pan.value = 0;
      gain.connect(panner).connect(this.sfxBus);
      const SIREN_RATE: Readonly<Record<SirenKind, number>> = { wail: 1, yelp: 1, hilo: 0.84, pulse: 1.14 };
      let baseRate = SIREN_RATE[kind] ?? 1;
      const startSample = (nextKind: SirenKind): AudioBufferSourceNode | null => {
        const sample = nextKind === 'yelp' || nextKind === 'pulse' ? yelpSample ?? wailSample : wailSample ?? yelpSample;
        if (!sample) return null;
        const src = ctx.createBufferSource();
        src.buffer = sample;
        src.loop = true;
        baseRate = SIREN_RATE[nextKind] ?? 1;
        src.playbackRate.value = baseRate;
        src.connect(filter).connect(gain);
        src.start();
        return src;
      };
      let source = startSample(kind);
      let stopped = false;
      let currentKind = kind;
      const voice: SirenVoice = {
        setState: (proximity, closingSpeed) => {
          if (stopped) return;
          const now = ctx.currentTime;
          const prox = clamp(proximity, 0, 1);
          const doppler = 1 + clamp(closingSpeed / SPEED_OF_SOUND, -0.12, 0.18);
          source?.playbackRate.setTargetAtTime(doppler * baseRate, now, 0.08);
          gain.gain.setTargetAtTime(0.001 + prox * prox * 0.42, now, 0.08);
          panner.pan.setTargetAtTime(clamp(closingSpeed / 25, -0.8, 0.8) * (1 - prox), now, 0.1);
        },
        setKind: (nextKind) => {
          if (stopped || nextKind === currentKind) return;
          currentKind = nextKind;
          try {
            source?.stop();
            source?.disconnect();
          } catch {
            // Quelle war schon gestoppt.
          }
          source = startSample(nextKind);
        },
        stop: () => {
          if (stopped) return;
          stopped = true;
          this.activeVoices.delete(voice);
          const now = ctx.currentTime;
          gain.gain.setTargetAtTime(0, now, 0.06);
          try {
            source?.stop(now + 0.3);
          } catch {
            // Quelle war schon gestoppt.
          }
          window.setTimeout(() => {
            source?.disconnect();
            filter.disconnect();
            gain.disconnect();
            panner.disconnect();
          }, 360);
        },
      };
      this.activeVoices.add(voice);
      return voice;
    }
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();

    const synthShape = (nextKind: SirenKind): { type: OscillatorType; freq: number; depth: number } => {
      if (nextKind === 'yelp') return { type: 'square', freq: 4.5, depth: 250 };
      if (nextKind === 'hilo') return { type: 'square', freq: 1.3, depth: 210 };
      if (nextKind === 'pulse') return { type: 'sawtooth', freq: 2.4, depth: 150 };
      return { type: 'sine', freq: 0.55, depth: 300 };
    };
    const shape = synthShape(kind);
    osc.type = 'triangle';
    osc.frequency.value = kind === 'hilo' ? 700 : kind === 'pulse' ? 900 : 820;
    lfo.type = shape.type;
    lfo.frequency.value = shape.freq;
    lfoGain.gain.value = shape.depth;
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
        const nextShape = synthShape(nextKind);
        lfo.type = nextShape.type;
        lfo.frequency.setTargetAtTime(nextShape.freq, now, 0.05);
        lfoGain.gain.setTargetAtTime(nextShape.depth, now, 0.05);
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

  /** Dauerhafte Rausch-Stimme fuer Feuer (Knistern) oder Wasserstrahl. */
  createNoiseLoopVoice(kind: 'fire' | 'water'): NoiseLoopVoice | null {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || !this.sfxBus) return null;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    if (kind === 'fire') {
      filter.type = 'highpass';
      filter.frequency.value = 1600;
      filter.Q.value = 0.7;
    } else {
      filter.type = 'bandpass';
      filter.frequency.value = 2400;
      filter.Q.value = 0.6;
    }
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(this.sfxBus);
    source.start();
    let stopped = false;
    const voice: NoiseLoopVoice = {
      setLevel: (level) => {
        if (stopped) return;
        const now = ctx.currentTime;
        const amount = clamp(level, 0, 1);
        gain.gain.setTargetAtTime(amount * (kind === 'fire' ? 0.16 : 0.12), now, 0.12);
        if (kind === 'fire') {
          // Knistern: Filterfrequenz leicht modulieren.
          filter.frequency.setTargetAtTime(1400 + amount * 900 + Math.random() * 700, now, 0.08);
        }
      },
      stop: () => {
        if (stopped) return;
        stopped = true;
        const now = ctx.currentTime;
        gain.gain.setTargetAtTime(0, now, 0.08);
        try {
          source.stop(now + 0.4);
        } catch {
          // Quelle war schon gestoppt.
        }
        window.setTimeout(() => {
          source.disconnect();
          filter.disconnect();
          gain.disconnect();
        }, 450);
      },
    };
    return voice;
  }

  /** Stachel-Effekt (Reifen platt durch Reifenstachel): kurzer Zisch + Plopp. */
  playSpikeSfx(): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus) return;
    const sample = getSample(ctx, 'flat_tire');
    if (sample) {
      startBuffer(ctx, sample, bus, { gain: 0.85, playbackRate: 1.05 });
      return;
    }
    if (!this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(2600, now);
    filter.frequency.exponentialRampToValueAtTime(700, now + 0.35);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.32, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
    src.connect(filter).connect(gain).connect(bus);
    src.start(now, Math.random() * 1.2, 0.45);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  /** Funk-Stimme (Polizei/SWAT): Aufnahme police_radio, sonst kurze verzerrte Blips. */
  playRadioChatter(level = 1): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus) return;
    const amount = clamp(level, 0.2, 1.4);
    const sample = getSample(ctx, 'police_radio');
    if (sample) {
      startBuffer(ctx, sample, bus, { gain: 0.5 * amount, playbackRate: 0.96 + Math.random() * 0.1 });
      return;
    }
    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1500;
    filter.Q.value = 2.4;
    const gain = ctx.createGain();
    gain.gain.value = 0.09 * amount;
    filter.connect(gain).connect(bus);
    const blips = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < blips; i += 1) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      const start = now + i * 0.075;
      osc.frequency.setValueAtTime(620 + Math.random() * 480, start);
      osc.connect(filter);
      osc.start(start);
      osc.stop(start + 0.055);
      osc.onended = () => osc.disconnect();
    }
    window.setTimeout(() => {
      filter.disconnect();
      gain.disconnect();
    }, blips * 80 + 120);
  }

  /** Tuertknallen (finaler Knall, schwerer als das normale Tuer-Oeffnen). */
  playDoorSlam(): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus) return;
    const sample = getSample(ctx, 'door_close');
    if (sample) {
      startBuffer(ctx, sample, bus, { gain: 0.9, playbackRate: 0.86 });
      return;
    }
    this.playImpact(1.1, false);
  }

  /** Wind- und Regenbett (Ambience). */
  createAmbience(): AmbienceVoice | null {
    const ctx = this.ctx;
    if (!ctx || !this.ambienceBus || !this.noiseBuffer) return null;
    const windSample = getSample(ctx, 'wind');
    const rainSample = getSample(ctx, 'rain');
    if (windSample || rainSample) {
      const windSource = ctx.createBufferSource();
      windSource.buffer = windSample ?? this.noiseBuffer;
      windSource.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = windSample ? 4500 : 380;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSource.connect(windFilter).connect(windGain).connect(this.ambienceBus);
      windSource.start();
      const rainSource = ctx.createBufferSource();
      rainSource.buffer = rainSample ?? this.noiseBuffer;
      rainSource.loop = true;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      rainSource.connect(rainGain).connect(this.ambienceBus);
      rainSource.start();
      let stopped = false;
      const voice: AmbienceVoice = {
        setLevels: (rain, wind) => {
          if (stopped) return;
          const now = ctx.currentTime;
          const safeRain = clamp(rain, 0, 1);
          const safeWind = clamp(wind, 0, 1);
          rainGain.gain.setTargetAtTime(safeRain * 0.35, now, 0.25);
          windGain.gain.setTargetAtTime(0.02 + safeWind * 0.22, now, 0.35);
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
            rainGain.disconnect();
          }, 560);
        },
      };
      this.activeVoices.add(voice);
      return voice;
    }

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
    this.stopVoice();
    this.voiceBuffers.clear();
    this.voicePending.clear();
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.underwaterFilter = null;
    this.roomFilter = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.bgmBus = null;
    this.ambienceBus = null;
    this.voiceBus = null;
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
    // Unterwasser-Filter: normal offen (20 kHz), unter Wasser dumpfer Lowpass.
    this.underwaterFilter = ctx.createBiquadFilter();
    this.underwaterFilter.type = 'lowpass';
    this.underwaterFilter.frequency.value = underwaterCutoffHz(this.underwaterAmount);
    this.underwaterFilter.Q.value = 0.4 + this.underwaterAmount * 1.2;
    // Raum-Filter (Gebäude/Tunnel/Garage): normal offen, nur bei Dämpfung dumpfer.
    this.roomFilter = ctx.createBiquadFilter();
    this.roomFilter.type = 'lowpass';
    this.roomFilter.frequency.value = roomCutoffHz(this.roomDamping);
    this.roomFilter.Q.value = 0.5;
    this.master
      .connect(this.underwaterFilter)
      .connect(this.roomFilter)
      .connect(compressor)
      .connect(ctx.destination);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfxVolume;
    this.sfxBus.connect(this.master);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.radioVolume;
    this.musicBus.connect(this.master);

    this.bgmBus = ctx.createGain();
    this.bgmBus.gain.value = this.musicVolume;
    this.bgmBus.connect(this.master);

    this.ambienceBus = ctx.createGain();
    this.ambienceBus.gain.value = this.ambienceVolume;
    this.ambienceBus.connect(this.master);

    this.voiceBus = ctx.createGain();
    this.voiceBus.gain.value = this.voiceVolume;
    this.voiceBus.connect(this.master);

    this.noiseBuffer = createNoiseBuffer(ctx);
    this.distortionCurve = createDistortionCurve(18);
    preloadSamples(ctx, [
      'pickup',
      'gun_pistol',
      'gun_smg',
      'gun_shotgun',
      'gun_revolver',
      'gun_rifle',
      'gun_sniper',
      'gun_pdw',
      'gun_carbine',
      'thunder_far',
      'thunder_near',
      'engine_car_1',
      'tire_screech',
      'siren_wail',
      'siren_yelp',
      'wind',
      'rain',
    ]);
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
    this.bgmBus?.gain.setTargetAtTime(this.musicVolume, now, 0.03);
    this.sfxBus?.gain.setTargetAtTime(this.sfxVolume, now, 0.03);
    this.ambienceBus?.gain.setTargetAtTime(this.ambienceVolume, now, 0.03);
    this.voiceBus?.gain.setTargetAtTime(this.voiceVolume, now, 0.03);
  }
}
