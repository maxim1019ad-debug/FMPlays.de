import type { AudioEngine } from '../core/AudioEngine';

/**
 * Zusätzliche Einmal-Effekte per Web-Audio-Synthese (ergänzt die vorhandenen
 * Schüsse/Aufprall/Explosion/Sirene in AudioEngine und VehicleAudio, ohne sie zu doppeln):
 * Schritte (Asphalt/Gras), Sprung/Landung, Nachlade-Klick, leeres Magazin,
 * Hülse auf dem Boden, Treffer-Feedback, Autotür auf/zu, Nitro-Zündung.
 * Alle Effekte hängen am SFX-Bus der AudioEngine (Master-Gain + Kompressor).
 */

export type FootstepSurface = 'asphalt' | 'concrete' | 'grass' | 'sand' | 'hard' | 'soft';

interface FootstepProfile {
  readonly filter: BiquadFilterType;
  readonly baseFreq: number;
  readonly jitter: number;
  readonly q: number;
  readonly peak: number;
  readonly attack: number;
  readonly duration: number;
}

const FOOTSTEP_PROFILES: Readonly<Record<FootstepSurface, FootstepProfile>> = {
  asphalt: { filter: 'bandpass', baseFreq: 950, jitter: 420, q: 1.0, peak: 0.105, attack: 0.006, duration: 0.085 },
  concrete: { filter: 'bandpass', baseFreq: 1750, jitter: 650, q: 1.5, peak: 0.09, attack: 0.004, duration: 0.065 },
  grass: { filter: 'lowpass', baseFreq: 340, jitter: 120, q: 0.7, peak: 0.075, attack: 0.014, duration: 0.14 },
  sand: { filter: 'bandpass', baseFreq: 640, jitter: 240, q: 0.6, peak: 0.08, attack: 0.012, duration: 0.13 },
  hard: { filter: 'bandpass', baseFreq: 1150, jitter: 520, q: 1.1, peak: 0.11, attack: 0.006, duration: 0.085 },
  soft: { filter: 'lowpass', baseFreq: 380, jitter: 140, q: 0.7, peak: 0.085, attack: 0.008, duration: 0.12 },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export class SfxAudio {
  private readonly audio: AudioEngine;
  private disposed = false;

  constructor(audio: AudioEngine) {
    this.audio = audio;
  }

  private get ctx(): AudioContext | null {
    return this.disposed ? null : this.audio.audioContext;
  }

  private get bus(): GainNode | null {
    return this.disposed ? null : this.audio.sfxBusNode;
  }

  private get noise(): AudioBuffer | null {
    return this.disposed ? null : this.audio.noiseBufferData;
  }

  /** Schritt zu Fuss auf Asphalt, Beton, Gras oder Sand, Tempo-abhängig. */
  playFootstep(surface: FootstepSurface, intensity = 1): void {
    const ctx = this.ctx;
    const bus = this.bus;
    const noise = this.noise;
    if (!ctx || !bus || !noise) return;
    const now = ctx.currentTime;
    const level = clamp(intensity, 0.3, 1.2);
    const profile = FOOTSTEP_PROFILES[surface] ?? FOOTSTEP_PROFILES.asphalt;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = profile.filter;
    filter.frequency.value = profile.baseFreq + Math.random() * profile.jitter;
    filter.Q.value = profile.q;
    const gain = ctx.createGain();
    const peak = profile.peak * level;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + profile.attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + profile.duration);
    src.connect(filter).connect(gain).connect(bus);
    src.start(now, Math.random() * 1.5, profile.duration + 0.04);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  /** Sprung: kurzer Luftzug. */
  playJump(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    const noise = this.noise;
    if (!ctx || !bus || !noise) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(900, now + 0.14);
    filter.Q.value = 0.9;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.07, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    src.connect(filter).connect(gain).connect(bus);
    src.start(now, Math.random() * 1.4, 0.2);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  /** Landung: dumpfer Aufprall, Stärke 0..1. */
  playLand(intensity = 0.6): void {
    const ctx = this.ctx;
    const bus = this.bus;
    const noise = this.noise;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    const level = clamp(intensity, 0.2, 1);
    if (noise) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.13 * level, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      src.connect(filter).connect(gain).connect(bus);
      src.start(now, Math.random() * 1.5, 0.15);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(95, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    thumpGain.gain.setValueAtTime(0.16 * level, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    thump.connect(thumpGain).connect(bus);
    thump.start(now);
    thump.stop(now + 0.15);
    thump.onended = () => {
      thump.disconnect();
      thumpGain.disconnect();
    };
  }

  /** Nachladen: Magazin raus/rein (zwei metallische Klicks). */
  playReloadClick(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    this.click(now, 2400, 0.11, 0.035);
    this.click(now + 0.16, 1700, 0.13, 0.04);
    this.click(now + 0.3, 2900, 0.08, 0.03);
  }

  /** Leeres Magazin: trockener, hoher Klick. */
  playEmptyClick(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.click(ctx.currentTime, 3200, 0.1, 0.025);
  }

  /** Hülse auf dem Boden: kurzes metallisches Klirren, leicht verzögert. */
  playShellDrop(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    const delay = 0.32 + Math.random() * 0.22;
    for (let i = 0; i < 2; i += 1) {
      const t = now + delay + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const freq = 2500 + Math.random() * 900 - i * 500;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, t + 0.09);
      const peak = i === 0 ? 0.035 : 0.02;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(peak, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      osc.connect(gain).connect(bus);
      osc.start(t);
      osc.stop(t + 0.15);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    }
  }

  /** Treffer-Feedback: kurzer heller Tick (Hitmarker). */
  playHitMarker(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1500, now);
    osc.frequency.exponentialRampToValueAtTime(1900, now + 0.04);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    osc.connect(gain).connect(bus);
    osc.start(now);
    osc.stop(now + 0.07);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  /** Autotür: öffnen (leichter Klick) oder schließen (dumpfer Schlag + Riegel). */
  playDoor(open: boolean): void {
    const ctx = this.ctx;
    const bus = this.bus;
    const noise = this.noise;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    if (noise) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = open ? 700 : 420;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(open ? 0.06 : 0.11, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      src.connect(filter).connect(gain).connect(bus);
      src.start(now, Math.random() * 1.5, 0.15);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(open ? 120 : 85, now);
    thump.frequency.exponentialRampToValueAtTime(open ? 70 : 45, now + 0.1);
    thumpGain.gain.setValueAtTime(open ? 0.08 : 0.14, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    thump.connect(thumpGain).connect(bus);
    thump.start(now);
    thump.stop(now + 0.14);
    thump.onended = () => {
      thump.disconnect();
      thumpGain.disconnect();
    };
    if (!open) this.click(now + 0.05, 1900, 0.06, 0.025);
  }

  /** Nitro-Zündung: Druckstoß + aufsteigendes Zischen. */
  playNitroIgnite(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    const noise = this.noise;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    if (noise) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(320, now);
      filter.frequency.exponentialRampToValueAtTime(2400, now + 0.32);
      filter.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.2, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
      src.connect(filter).connect(gain).connect(bus);
      src.start(now, Math.random());
      src.stop(now + 0.6);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(95, now);
    boom.frequency.exponentialRampToValueAtTime(38, now + 0.22);
    boomGain.gain.setValueAtTime(0.22, now);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    boom.connect(boomGain).connect(bus);
    boom.start(now);
    boom.stop(now + 0.28);
    boom.onended = () => {
      boom.disconnect();
      boomGain.disconnect();
    };
  }

  /** Kurzer Klick aus gefiltertem Rauschen + Rechteck-Blips. */
  private click(time: number, freq: number, level: number, duration: number): void {
    const ctx = this.ctx;
    const bus = this.bus;
    const noise = this.noise;
    if (!ctx || !bus) return;
    if (noise) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = freq;
      filter.Q.value = 4;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(level, time + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
      src.connect(filter).connect(gain).connect(bus);
      src.start(time, Math.random() * 1.5, duration + 0.03);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq * 0.35, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.2, time + duration);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(level * 0.45, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    osc.connect(gain).connect(bus);
    osc.start(time);
    osc.stop(time + duration + 0.02);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  /** Geldschein/Kassensound bei Belohnung: kurzes helles „Cha-Ching“. */
  playCash(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    const noise = this.noise;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    const notes = [1318.5, 1760];
    notes.forEach((freq, index) => {
      const t = now + index * 0.075;
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc2.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc2.frequency.setValueAtTime(freq * 2, t);
      const peak = index === 0 ? 0.075 : 0.06;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(peak, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      osc.connect(gain);
      osc2.connect(gain);
      gain.connect(bus);
      osc.start(t);
      osc2.start(t);
      osc.stop(t + 0.28);
      osc2.stop(t + 0.28);
      osc.onended = () => {
        osc.disconnect();
        osc2.disconnect();
        gain.disconnect();
      };
    });
    if (noise) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 3200;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.03, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      src.connect(filter).connect(gain).connect(bus);
      src.start(now, Math.random(), 0.2);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }
  }

  /** Kurzer Jingle bei Missionserfolg (aufsteigender Dreiklang). */
  playMissionSuccess(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    const notes: ReadonlyArray<readonly [number, number, number]> = [
      [523.25, 0, 0.34],
      [659.25, 0.11, 0.34],
      [783.99, 0.22, 0.42],
      [1046.5, 0.34, 0.6],
    ];
    for (const [freq, offset, dur] of notes) {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc2.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc2.frequency.setValueAtTime(freq * 1.5, t);
      filter.type = 'lowpass';
      filter.frequency.value = 2600;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.07, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain).connect(bus);
      osc.start(t);
      osc2.start(t);
      osc.stop(t + dur + 0.02);
      osc2.stop(t + dur + 0.02);
      osc.onended = () => {
        osc.disconnect();
        osc2.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }
  }

  /** Kurzer Jingle bei Fehlschlag/Abbruch (absteigende Moll-Töne). */
  playMissionFail(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    const notes: ReadonlyArray<readonly [number, number]> = [
      [392, 0],
      [311.13, 0.16],
      [261.63, 0.32],
    ];
    for (const [freq, offset] of notes) {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.94, t + 0.3);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, t);
      filter.frequency.exponentialRampToValueAtTime(450, t + 0.3);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.075, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
      osc.connect(filter).connect(gain).connect(bus);
      osc.start(t);
      osc.stop(t + 0.4);
      osc.onended = () => {
        osc.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }
  }

  dispose(): void {
    this.disposed = true;
  }
}
