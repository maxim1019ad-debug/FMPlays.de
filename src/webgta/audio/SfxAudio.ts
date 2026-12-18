import type { AudioEngine } from '../core/AudioEngine';

/**
 * Zusätzliche Einmal-Effekte per Web-Audio-Synthese (ergänzt die vorhandenen
 * Schüsse/Aufprall/Explosion/Sirene in AudioEngine und VehicleAudio, ohne sie zu doppeln):
 * Schritte (Asphalt/Gras), Sprung/Landung, Nachlade-Klick, leeres Magazin,
 * Hülse auf dem Boden, Treffer-Feedback, Autotür auf/zu, Nitro-Zündung.
 * Alle Effekte hängen am SFX-Bus der AudioEngine (Master-Gain + Kompressor).
 */

export type FootstepSurface = 'hard' | 'soft';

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

  /** Schritt zu Fuss: hart (Asphalt/Beton) oder weich (Gras/Sand), Tempo-abhängig. */
  playFootstep(surface: FootstepSurface, intensity = 1): void {
    const ctx = this.ctx;
    const bus = this.bus;
    const noise = this.noise;
    if (!ctx || !bus || !noise) return;
    const now = ctx.currentTime;
    const level = clamp(intensity, 0.3, 1.2);
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = surface === 'soft' ? 'lowpass' : 'bandpass';
    filter.frequency.value =
      surface === 'soft' ? 380 + Math.random() * 140 : 1000 + Math.random() * 600;
    filter.Q.value = surface === 'soft' ? 0.7 : 1.1;
    const gain = ctx.createGain();
    const peak = (surface === 'soft' ? 0.085 : 0.12) * level;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (surface === 'soft' ? 0.12 : 0.09));
    src.connect(filter).connect(gain).connect(bus);
    src.start(now, Math.random() * 1.5, 0.15);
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

  dispose(): void {
    this.disposed = true;
  }
}
