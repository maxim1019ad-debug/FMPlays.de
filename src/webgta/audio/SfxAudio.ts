import type { AudioEngine } from '../core/AudioEngine';
import { getSample, preloadSamples, startBuffer, type SampleName } from './SampleLibrary';

/**
 * Zusätzliche Einmal-Effekte: echte Aufnahmen aus /assets/webgta/audio/ für
 * Schritte, Nachladen, Hülse, Treffer, Autotür, Kassensound und Missions-Jingles.
 * Ist eine Datei nicht geladen, greift die bisherige Web-Audio-Synthese.
 * Sprung, Landung, leeres Magazin und Nitro bleiben synthetisch.
 */

export type FootstepSurface = 'asphalt' | 'concrete' | 'grass' | 'sand' | 'water' | 'hard' | 'soft';

/** Erste geladene Aufnahme gewinnt; fehlt sie, greift die nächste bzw. Synthese. */
const FOOTSTEP_SAMPLES: Readonly<Record<FootstepSurface, readonly SampleName[]>> = {
  asphalt: ['footstep_asphalt', 'footstep_concrete'],
  concrete: ['footstep_concrete'],
  hard: ['footstep_concrete'],
  grass: ['footstep_grass'],
  soft: ['footstep_grass'],
  sand: ['footstep_sand'],
  water: ['footstep_water'],
};

const FOOTSTEP_PRELOAD: readonly SampleName[] = [
  'footstep_concrete',
  'footstep_grass',
  'footstep_sand',
  'footstep_asphalt',
  'footstep_water',
];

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
  water: { filter: 'bandpass', baseFreq: 780, jitter: 320, q: 0.7, peak: 0.11, attack: 0.008, duration: 0.2 },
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

  /** Schritt zu Fuss auf Asphalt, Beton, Gras, Sand oder Wasser, Tempo-abhängig. */
  playFootstep(surface: FootstepSurface, intensity = 1): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    const level = clamp(intensity, 0.3, 1.2);
    preloadSamples(ctx, FOOTSTEP_PRELOAD);
    const candidates = FOOTSTEP_SAMPLES[surface] ?? FOOTSTEP_SAMPLES.concrete;
    for (const sampleKey of candidates) {
      const sample = getSample(ctx, sampleKey);
      if (!sample) continue;
      const stepLen = Math.min(0.42, sample.duration);
      const span = Math.max(0.05, sample.duration - stepLen);
      const offset = Math.random() * span;
      startBuffer(ctx, sample, bus, {
        offset,
        duration: stepLen,
        gain: level * (surface === 'water' ? 0.65 : 0.55),
        playbackRate: surface === 'water' ? 0.96 + Math.random() * 0.08 : 0.94 + Math.random() * 0.12,
      });
      return;
    }
    const noise = this.noise;
    if (!noise) return;
    const now = ctx.currentTime;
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

  /** Sprung: eigene kurze Aufnahme, sonst kurzer Luftzug. */
  playJump(): void {
    if (this.playRecorded(['jump'], 0.62)) return;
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

  /** Landung: eigene Aufnahme (Aufprall), Stärke 0..1; sonst Synthese. */
  playLand(intensity = 0.6): void {
    const ctx = this.ctx;
    const bus = this.bus;
    const noise = this.noise;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    const level = clamp(intensity, 0.2, 1);
    if (this.playRecorded(['land'], 0.55 + level * 0.35)) return;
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

  /** Nachladen: echte Magazin-Aufnahme, sonst zwei metallische Klicks. */
  playReloadClick(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    preloadSamples(ctx, ['reload', 'shell_casing', 'hit_marker', 'door_open', 'door_close', 'cash', 'mission_success', 'mission_fail']);
    const sample = getSample(ctx, 'reload');
    if (sample) {
      startBuffer(ctx, sample, bus, { gain: 0.75 });
      return;
    }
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

  /** Hülse auf dem Boden: echte Klirr-Aufnahme, leicht verzögert; sonst Synthese. */
  playShellDrop(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    const delay = 0.32 + Math.random() * 0.22;
    preloadSamples(ctx, ['shell_casing']);
    const sample = getSample(ctx, 'shell_casing');
    if (sample) {
      const takeLen = Math.min(1.2, sample.duration);
      const span = Math.max(0.05, sample.duration - takeLen);
      startBuffer(ctx, sample, bus, {
        time: now + delay,
        offset: Math.random() * span,
        duration: takeLen,
        gain: 0.6,
        playbackRate: 0.95 + Math.random() * 0.1,
      });
      return;
    }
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

  /** Treffer-Feedback: echte Hitmarker-Aufnahme, sonst kurzer heller Tick. */
  playHitMarker(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    preloadSamples(ctx, ['hit_marker']);
    const sample = getSample(ctx, 'hit_marker');
    if (sample) {
      startBuffer(ctx, sample, bus, { gain: 0.6 });
      return;
    }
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

  /** Autotür: echte Aufnahme für öffnen/schließen, sonst Synthese. */
  playDoor(open: boolean): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    preloadSamples(ctx, ['door_open', 'door_close']);
    const sample = getSample(ctx, open ? 'door_open' : 'door_close');
    if (sample) {
      startBuffer(ctx, sample, bus, { gain: 0.75 });
      return;
    }
    const noise = this.noise;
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

  /** Eigene Aufnahme aus /assets/webgta/audio/ abspielen; false = nicht geladen (Fallback). */
  private playRecorded(names: readonly SampleName[], gain = 0.7, rateJitter = 0.04): boolean {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return false;
    preloadSamples(ctx, names as SampleName[]);
    for (const name of names) {
      const sample = getSample(ctx, name);
      if (!sample) continue;
      startBuffer(ctx, sample, bus, {
        gain,
        playbackRate: 1 + (Math.random() * 2 - 1) * rateJitter,
      });
      return true;
    }
    return false;
  }

  /** Sprint-Antritt (eigener kurzer Atem-/Windstoß). */
  playSprint(): void {
    this.playRecorded(['sprint_burst'], 0.5);
  }

  /** Ducken/Schleichen: kurzes Absenken/Rascheln. */
  playCrouch(down = true): void {
    this.playRecorded(['crouch'], down ? 0.45 : 0.32, 0.08);
  }

  /** Vaulten/Klettern über ein Hindernis. */
  playVault(): void {
    this.playRecorded(['vault'], 0.58);
  }

  /** Waffe ziehen/wechseln: Metall-Klick und Gleiten. */
  playWeaponDraw(): void {
    this.playRecorded(['weapon_draw'], 0.55);
  }

  /** Handy-Vibration (kurz, dreifach). */
  playPhoneVibrate(): void {
    this.playRecorded(['phone_vibrate'], 0.62);
  }

  /** Handy-Klingeln. */
  playPhoneRing(): void {
    this.playRecorded(['phone_ring'], 0.55);
  }

  /** Medkit benutzen: Reißverschluss, Sprühnebel, kurzer Bestätigungston. */
  playMedkit(): void {
    this.playRecorded(['medkit'], 0.6);
  }

  /** Fallschirm öffnet sich (Segel + Stoff-Flattern). */
  playParachuteOpen(): void {
    this.playRecorded(['parachute_open'], 0.72);
  }

  /** Fallschirm-Landung (Aufprall + Stoff). */
  playParachuteLand(): void {
    this.playRecorded(['parachute_land'], 0.64);
  }

  /** Gebäudetür (eigene Aufnahme), getrennt von der Autotür. */
  playBuildingDoor(open: boolean): void {
    const ok = this.playRecorded([open ? 'door_building_open' : 'door_building_close'], 0.68);
    if (!ok) this.playDoor(open);
  }

  /** Aufzug-Ding (Etage erreicht). */
  playElevatorDing(): void {
    this.playRecorded(['elevator_ding'], 0.62, 0.01);
  }

  /** Aufzugstür öffnet/schließt. */
  playElevatorDoor(): void {
    this.playRecorded(['elevator_door'], 0.55, 0.02);
  }

  /** Aufzug kommt an: erst Ding, kurz darauf die Tür. */
  playElevatorArrive(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    preloadSamples(ctx, ['elevator_ding', 'elevator_door']);
    const ding = getSample(ctx, 'elevator_ding');
    const door = getSample(ctx, 'elevator_door');
    const now = ctx.currentTime;
    if (ding) startBuffer(ctx, ding, bus, { time: now, gain: 0.62 });
    if (door) startBuffer(ctx, door, bus, { time: now + 0.35, gain: 0.5 });
  }

  /** Bremsen (kurzes Quietschen/Schleifen) für scharfe Bremsmanöver. */
  playBrake(intensity = 1): void {
    this.playRecorded(['car_brake'], clamp(0.45 + intensity * 0.3, 0.4, 0.8), 0.03);
  }

  /** Ladenkasse: Scan-Blip, Schublade, Münzen. */
  playCheckout(): void {
    if (!this.playRecorded(['checkout'], 0.72)) this.playCash();
  }

  /** Werkstatt: Schraubendreher-Ratsche. */
  playToolScrew(): void {
    this.playRecorded(['tool_screw'], 0.5, 0.08);
  }

  /** Werkstatt: Schlagschrauber. */
  playToolImpact(): void {
    this.playRecorded(['tool_impact'], 0.46, 0.06);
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

  /** Geldschein/Kassensound bei Belohnung: echte „Cha-Ching“-Aufnahme, sonst Synthese. */
  playCash(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    preloadSamples(ctx, ['cash']);
    const sample = getSample(ctx, 'cash');
    if (sample) {
      startBuffer(ctx, sample, bus, { gain: 0.75 });
      return;
    }
    const noise = this.noise;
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

  /** Jingle bei Missionserfolg: echte Aufnahme, sonst aufsteigender Dreiklang. */
  playMissionSuccess(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    preloadSamples(ctx, ['mission_success', 'mission_fail']);
    const sample = getSample(ctx, 'mission_success');
    if (sample) {
      startBuffer(ctx, sample, bus, { gain: 0.8 });
      return;
    }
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

  /** Jingle bei Fehlschlag/Abbruch: echte Aufnahme, sonst absteigende Moll-Töne. */
  playMissionFail(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    preloadSamples(ctx, ['mission_success', 'mission_fail']);
    const sample = getSample(ctx, 'mission_fail');
    if (sample) {
      startBuffer(ctx, sample, bus, { gain: 0.8 });
      return;
    }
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
