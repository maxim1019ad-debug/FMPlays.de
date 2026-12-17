import type { GtaRadioStation, GtaVehicleSoundProfile } from '../data/gtaFm';

/**
 * WebAudio-Sounds für GTA FM:
 * - Stadt-Atmosphäre (Verkehrsrauschen, ferne Autos), Schritte, Interaktionen, Radio-Jingles.
 * - BMR 336i: kerniger Reihensechszylinder mit Gangwechseln und Auspuff-Fehlzündungen.
 * - Volt E: leises, futuristisches E-Motor-Surren mit Rekuperations-Brummen.
 * - MX 450 (Motocross): röhriger Einzylinder-Thumper mit kurzen Gängen und Pops.
 * - Reifenquietschen beim Driften/Bremsen, Bremsen-Quietschen, Crashs, Renn-Signale.
 * Alles läuft über einen Master-Gain, damit Lautstärke- und Mute-Schalter sofort greifen.
 */

interface EngineNodes {
  profile: GtaVehicleSoundProfile;
  osc: OscillatorNode;
  oscGain: GainNode;
  osc2: OscillatorNode;
  osc2Gain: GainNode;
  sub: OscillatorNode;
  subGain: GainNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  intakeSrc: AudioBufferSourceNode | null;
  intakeFilter: BiquadFilterNode | null;
  intakeGain: GainNode | null;
  tireSrc: AudioBufferSourceNode | null;
  tireFilter: BiquadFilterNode | null;
  tireGain: GainNode | null;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

export class GtaFmAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceSources: Array<AudioBufferSourceNode | OscillatorNode> = [];
  private ambienceLfos: OscillatorNode[] = [];
  private noiseBuffer: AudioBuffer | null = null;
  private ambienceTimer: number | null = null;
  private volume = 0.85;
  private muted = false;
  private ambienceStarted = false;
  private disposed = false;
  private engineNodes: EngineNodes | null = null;
  private lastCrashAt = 0;
  private lastPopAt = 0;
  private lastSqueakAt = 0;
  private prevThrottle = 0;
  private prevBrake = 0;
  private prevRpm = 0;
  private lastGearIndex = 0;

  get isUnlocked(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.85));
    this.applyMasterGain();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGain();
  }

  private applyMasterGain(): void {
    if (!this.masterGain || !this.ctx) return;
    const target = this.muted ? 0 : this.volume * 0.9;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
  }

  unlock(): void {
    if (typeof window === 'undefined' || this.disposed) return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume * 0.9;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (!this.ambienceStarted) this.startAmbience();
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Slightly brown-tinted noise sounds warmer for city rumble.
      last = (last + 0.02 * white) / 1.02;
      data[i] = white * 0.55 + last * 3.2;
    }
    return buffer;
  }

  private startAmbience(): void {
    const ctx = this.ctx;
    const buffer = this.noiseBuffer;
    if (!ctx || !buffer || !this.masterGain || this.ambienceStarted) return;
    this.ambienceStarted = true;
    this.ambienceGain = ctx.createGain();
    this.ambienceGain.gain.value = 0.16;
    this.ambienceGain.connect(this.masterGain);

    // Traffic rumble
    const rumble = ctx.createBufferSource();
    rumble.buffer = buffer;
    rumble.loop = true;
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 320;
    rumbleFilter.Q.value = 0.6;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.55;
    rumble.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(this.ambienceGain);
    rumble.start();

    // Distant city air
    const air = ctx.createBufferSource();
    air.buffer = buffer;
    air.loop = true;
    air.playbackRate.value = 1.4;
    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 980;
    airFilter.Q.value = 0.7;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.12;
    air.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(this.ambienceGain);
    air.start();

    // Slow breathing LFO on the air layer so the city feels alive.
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.11;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.05;
    lfo.connect(lfoGain);
    lfoGain.connect(airGain.gain);
    lfo.start();

    // Low synth drone for the night-city mood
    const drone = ctx.createOscillator();
    drone.type = 'sawtooth';
    drone.frequency.value = 55;
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 180;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.045;
    drone.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(this.ambienceGain);
    drone.start();

    this.ambienceSources = [rumble, air, drone];
    this.ambienceLfos = [lfo];

    // Occasional distant car pass-by
    const schedulePassBy = () => {
      if (this.disposed || !this.ctx) return;
      this.playCarPassBy();
      this.ambienceTimer = window.setTimeout(schedulePassBy, 4200 + Math.random() * 4200);
    };
    this.ambienceTimer = window.setTimeout(schedulePassBy, 2500);
  }

  private playCarPassBy(): void {
    const ctx = this.ctx;
    const buffer = this.noiseBuffer;
    if (!ctx || !buffer || !this.ambienceGain || this.muted) return;
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.1;
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(720, now + 0.7);
    filter.frequency.exponentialRampToValueAtTime(220, now + 1.5);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.24, now + 0.55);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.7);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ambienceGain);
    src.start(now);
    src.stop(now + 1.8);
  }

  stopAmbience(): void {
    if (this.ambienceTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.ambienceTimer);
      this.ambienceTimer = null;
    }
    for (const src of this.ambienceSources) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
      src.disconnect();
    }
    for (const lfo of this.ambienceLfos) {
      try {
        lfo.stop();
      } catch {
        // already stopped
      }
      lfo.disconnect();
    }
    this.ambienceSources = [];
    this.ambienceLfos = [];
    this.ambienceGain?.disconnect();
    this.ambienceGain = null;
    this.ambienceStarted = false;
  }

  /**
   * Motorsound-Kette starten:
   * - inline6: Reihensechszylinder (2 Sägezähne + Sub), Ansaugrauschen, Tiefpass.
   * - electric: E-Motor (Sinus-Grundton + Dreieck-Oberton + Sub), Inverter-Fiepen, Tiefpass.
   * - single: Einzylinder-Thumper (Sägezahn + Rechteck-Oberton + Sub), röhriger Tiefpass.
   * Alle haben einen Reifen-/Bremsen-Rauschzweig.
   */
  startEngine(profile: GtaVehicleSoundProfile = 'inline6'): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master) return;
    if (ctx.state !== 'running' && ctx.state !== 'suspended') return;
    if (this.engineNodes) {
      if (this.engineNodes.profile === profile) return;
      this.stopEngine(true);
    }

    const legacy = profile === 'inline6';
    const single = profile === 'single';
    const osc = ctx.createOscillator();
    osc.type = legacy || single ? 'sawtooth' : 'sine';
    osc.frequency.value = legacy ? 42 : single ? 55 : 160;
    const oscGain = ctx.createGain();
    oscGain.gain.value = 1;

    const osc2 = ctx.createOscillator();
    osc2.type = legacy ? 'sawtooth' : single ? 'square' : 'triangle';
    osc2.frequency.value = legacy ? 84 : single ? 110 : 400;
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = legacy ? 0.24 : single ? 0.3 : 0.16;

    const sub = ctx.createOscillator();
    sub.type = legacy ? 'square' : 'sine';
    sub.frequency.value = legacy ? 21 : single ? 27 : 48;
    const subGain = ctx.createGain();
    subGain.gain.value = legacy ? 0.42 : single ? 0.38 : 0.2;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = legacy ? 420 : single ? 640 : 2200;
    filter.Q.value = legacy ? 1.1 : single ? 1.5 : 2.2;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    osc.connect(oscGain);
    oscGain.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    osc.start();
    osc2.start();
    sub.start();

    let intakeSrc: AudioBufferSourceNode | null = null;
    let intakeFilter: BiquadFilterNode | null = null;
    let intakeGain: GainNode | null = null;
    if (this.noiseBuffer) {
      intakeSrc = ctx.createBufferSource();
      intakeSrc.buffer = this.noiseBuffer;
      intakeSrc.loop = true;
      intakeFilter = ctx.createBiquadFilter();
      intakeFilter.type = 'bandpass';
      intakeFilter.frequency.value = legacy ? 520 : single ? 780 : 2400;
      intakeFilter.Q.value = legacy ? 0.7 : single ? 1.1 : 3.2;
      intakeGain = ctx.createGain();
      intakeGain.gain.value = 0.0001;
      intakeSrc.connect(intakeFilter);
      intakeFilter.connect(intakeGain);
      intakeGain.connect(master);
      intakeSrc.start();
    }

    let tireSrc: AudioBufferSourceNode | null = null;
    let tireFilter: BiquadFilterNode | null = null;
    let tireGain: GainNode | null = null;
    if (this.noiseBuffer) {
      tireSrc = ctx.createBufferSource();
      tireSrc.buffer = this.noiseBuffer;
      tireSrc.loop = true;
      tireFilter = ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1400;
      tireFilter.Q.value = 1.1;
      tireGain = ctx.createGain();
      tireGain.gain.value = 0.0001;
      tireSrc.connect(tireFilter);
      tireFilter.connect(tireGain);
      tireGain.connect(master);
      tireSrc.start();
    }

    this.lastGearIndex = 0;
    this.prevRpm = 0;
    this.prevThrottle = 0;
    this.prevBrake = 0;
    this.engineNodes = {
      profile,
      osc,
      oscGain,
      osc2,
      osc2Gain,
      sub,
      subGain,
      filter,
      gain,
      intakeSrc,
      intakeFilter,
      intakeGain,
      tireSrc,
      tireFilter,
      tireGain,
    };
  }

  stopEngine(immediate = false): void {
    const nodes = this.engineNodes;
    if (!nodes) return;
    this.engineNodes = null;
    const ctx = this.ctx;
    const now = ctx ? ctx.currentTime : 0;
    const release = immediate ? 0.04 : 0.32;
    try {
      if (ctx) {
        nodes.gain.gain.cancelScheduledValues(now);
        nodes.gain.gain.setTargetAtTime(0.0001, now, 0.04);
        nodes.intakeGain?.gain.setTargetAtTime(0.0001, now, 0.04);
        nodes.tireGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      }
      const stopAt = now + release;
      nodes.osc.stop(stopAt);
      nodes.osc2.stop(stopAt);
      nodes.sub.stop(stopAt);
      nodes.intakeSrc?.stop(stopAt);
      nodes.tireSrc?.stop(stopAt);
    } catch {
      // schon gestoppt
    }
    const cleanup = () => {
      nodes.osc.disconnect();
      nodes.oscGain.disconnect();
      nodes.osc2.disconnect();
      nodes.osc2Gain.disconnect();
      nodes.sub.disconnect();
      nodes.subGain.disconnect();
      nodes.filter.disconnect();
      nodes.gain.disconnect();
      nodes.intakeSrc?.disconnect();
      nodes.intakeFilter?.disconnect();
      nodes.intakeGain?.disconnect();
      nodes.tireSrc?.disconnect();
      nodes.tireFilter?.disconnect();
      nodes.tireGain?.disconnect();
    };
    if (immediate || typeof window === 'undefined') cleanup();
    else window.setTimeout(cleanup, 420);
  }

  /**
   * Motorsound aktualisieren. `profile` wählt zwischen Verbrenner (BMR 336i)
   * und Elektro (Volt E); ein Profilwechsel startet die Soundkette neu.
   */
  updateEngine(params: {
    speedKmh: number;
    throttle: number;
    brake: number;
    slip: number;
    gear: 'D' | 'R' | 'N';
    profile?: GtaVehicleSoundProfile;
  }): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted) {
      this.prevThrottle = clamp01(params.throttle);
      this.prevBrake = clamp01(params.brake);
      return;
    }
    const profile = params.profile ?? this.engineNodes?.profile ?? 'inline6';
    if (!this.engineNodes || this.engineNodes.profile !== profile) {
      this.startEngine(profile);
    }
    const nodes = this.engineNodes;
    if (!nodes) return;

    const speed = Math.max(0, Number.isFinite(params.speedKmh) ? params.speedKmh : 0);
    const throttle = clamp01(params.throttle);
    const brake = clamp01(params.brake);
    const slip = clamp01(params.slip);
    const now = ctx.currentTime;

    if (profile === 'inline6') {
      // Reihensechszylinder: 5-Gang-Simulation, 3 Zündungen pro Umdrehung.
      const gearBases = [0, 35, 70, 110, 150];
      const gearSpans = [35, 35, 40, 40, 60];
      let gearIndex = 0;
      for (let i = 0; i < gearBases.length; i++) {
        if (speed >= gearBases[i]) gearIndex = i;
      }
      const gearNorm = clamp01((speed - gearBases[gearIndex]) / gearSpans[gearIndex]);
      const idleRpm = 850;
      const redline = 6600;
      const rpm =
        params.gear === 'R'
          ? 1400 + speed * 55
          : idleRpm + gearNorm * (redline - idleRpm) + throttle * 260;
      const firingHz = (rpm / 60) * 3;

      nodes.osc.frequency.setTargetAtTime(firingHz, now, 0.07);
      nodes.osc2.frequency.setTargetAtTime(firingHz * 2.01, now, 0.07);
      nodes.sub.frequency.setTargetAtTime(firingHz * 0.5, now, 0.07);
      nodes.filter.frequency.setTargetAtTime(380 + rpm * 0.24 + throttle * 700, now, 0.08);
      nodes.oscGain.gain.setTargetAtTime(1, now, 0.05);
      nodes.osc2Gain.gain.setTargetAtTime(0.18 + throttle * 0.22, now, 0.08);
      nodes.subGain.gain.setTargetAtTime(0.32 + throttle * 0.18, now, 0.08);
      const load = clamp01(gearNorm * 0.75 + throttle * 0.35);
      nodes.gain.gain.setTargetAtTime(
        Math.min(0.22, 0.045 + load * 0.09 + (throttle > 0.1 ? 0.02 : 0)),
        now,
        0.08,
      );

      if (nodes.intakeGain && nodes.intakeFilter) {
        nodes.intakeFilter.frequency.setTargetAtTime(430 + rpm * 0.14, now, 0.1);
        nodes.intakeGain.gain.setTargetAtTime(
          Math.min(0.09, 0.008 + throttle * 0.055 + gearNorm * 0.02),
          now,
          0.08,
        );
      }

      // Schalten: Gang hoch -> kurzer Auspuff-Pop. Abtouren -> Fehlzündung.
      if (gearIndex > this.lastGearIndex && throttle > 0.2 && speed > 20 && now - this.lastPopAt > 0.25) {
        this.playExhaustPop(0.55);
      } else if (
        this.prevThrottle > 0.45 &&
        throttle < 0.08 &&
        this.prevRpm > 3600 &&
        now - this.lastPopAt > 0.35
      ) {
        this.playExhaustPop(0.7);
      }
      this.lastGearIndex = gearIndex;
      this.prevRpm = rpm;
    } else if (profile === 'single') {
      // Einzylinder-Thumper: kurze Gänge, hohe Drehzahl, röhriger Sound mit Pops.
      const gearBases = [0, 22, 45, 70, 95];
      const gearSpans = [22, 23, 25, 25, 35];
      let gearIndex = 0;
      for (let i = 0; i < gearBases.length; i++) {
        if (speed >= gearBases[i]) gearIndex = i;
      }
      const gearNorm = clamp01((speed - gearBases[gearIndex]) / gearSpans[gearIndex]);
      const idleRpm = 1500;
      const redline = 9500;
      const rpm =
        params.gear === 'R'
          ? 2200 + speed * 70
          : idleRpm + gearNorm * (redline - idleRpm) + throttle * 420;
      // Viertakt-Einzylinder zündet einmal pro zwei Umdrehungen.
      const firingHz = (rpm / 60) * 0.5;

      nodes.osc.frequency.setTargetAtTime(firingHz, now, 0.05);
      nodes.osc2.frequency.setTargetAtTime(firingHz * 2.02, now, 0.05);
      nodes.sub.frequency.setTargetAtTime(firingHz * 0.5, now, 0.05);
      nodes.filter.frequency.setTargetAtTime(520 + rpm * 0.16 + throttle * 900, now, 0.07);
      nodes.oscGain.gain.setTargetAtTime(1, now, 0.04);
      nodes.osc2Gain.gain.setTargetAtTime(0.28 + throttle * 0.26, now, 0.07);
      nodes.subGain.gain.setTargetAtTime(0.36 + throttle * 0.2, now, 0.07);
      const load = clamp01(gearNorm * 0.7 + throttle * 0.4);
      nodes.gain.gain.setTargetAtTime(
        Math.min(0.24, 0.06 + load * 0.1 + (throttle > 0.1 ? 0.025 : 0)),
        now,
        0.07,
      );

      if (nodes.intakeGain && nodes.intakeFilter) {
        nodes.intakeFilter.frequency.setTargetAtTime(620 + rpm * 0.12, now, 0.09);
        nodes.intakeGain.gain.setTargetAtTime(
          Math.min(0.1, 0.01 + throttle * 0.06 + gearNorm * 0.02),
          now,
          0.07,
        );
      }

      // Schalten: kurzer Pop. Gas weg bei hoher Drehzahl: Fehlzündung (Knallen).
      if (gearIndex > this.lastGearIndex && throttle > 0.2 && speed > 12 && now - this.lastPopAt > 0.22) {
        this.playExhaustPop(0.7);
      } else if (
        this.prevThrottle > 0.45 &&
        throttle < 0.08 &&
        this.prevRpm > 4500 &&
        now - this.lastPopAt > 0.3
      ) {
        this.playExhaustPop(0.85);
      }
      this.lastGearIndex = gearIndex;
      this.prevRpm = rpm;
    } else {
      // Elektro: weiches, hohes Motor-Surren, das mit Tempo und Last ansteigt.
      const speedNorm = clamp01(speed / 200);
      const motorHz = 130 + speedNorm * 760 + throttle * 180;
      nodes.osc.frequency.setTargetAtTime(motorHz, now, 0.06);
      nodes.osc2.frequency.setTargetAtTime(motorHz * 2.52, now, 0.06);
      const regen = brake > 0.05 && speed > 2 ? brake : 0;
      nodes.sub.frequency.setTargetAtTime(46 + speedNorm * 70 + regen * 26, now, 0.08);
      nodes.filter.frequency.setTargetAtTime(1500 + throttle * 1500 + speedNorm * 800, now, 0.08);
      nodes.oscGain.gain.setTargetAtTime(1, now, 0.05);
      nodes.osc2Gain.gain.setTargetAtTime(0.07 + throttle * 0.2, now, 0.1);
      nodes.subGain.gain.setTargetAtTime(0.14 + regen * 0.3 + speedNorm * 0.1, now, 0.1);
      const accelTone = throttle * (0.35 + speedNorm * 0.65);
      nodes.gain.gain.setTargetAtTime(
        Math.min(0.085, 0.012 + accelTone * 0.055 + speedNorm * 0.016),
        now,
        0.08,
      );
      if (nodes.intakeGain && nodes.intakeFilter) {
        nodes.intakeFilter.frequency.setTargetAtTime(1700 + speedNorm * 2600 + throttle * 700, now, 0.08);
        nodes.intakeGain.gain.setTargetAtTime(
          Math.min(0.035, 0.003 + throttle * 0.022 * (0.3 + speedNorm)),
          now,
          0.08,
        );
      }
      this.prevRpm = motorHz;
    }

    // Reifenquietschen bei Drift und harten Bremsungen.
    if (nodes.tireGain && nodes.tireFilter && nodes.tireSrc) {
      const hardBrake = brake > 0.25 && speed > 6 ? 0.32 : 0;
      const squeal = clamp01(slip * 1.15 + hardBrake + Math.min(0.12, speed / 900));
      nodes.tireFilter.Q.setTargetAtTime(1.2 + slip * 2.2, now, 0.08);
      nodes.tireGain.gain.setTargetAtTime(Math.min(0.22, squeal * 0.17), now, 0.05);
      nodes.tireFilter.frequency.setTargetAtTime(1150 + speed * 9 + slip * 1400, now, 0.08);
      nodes.tireSrc.playbackRate.setTargetAtTime(0.8 + speed / 150 + slip * 0.25, now, 0.1);
    }

    // Kurzes Bremsen-Quietschen beim ersten kräftigen Bremsen.
    if (brake > 0.3 && this.prevBrake <= 0.15 && speed > 18 && now - this.lastSqueakAt > 0.9) {
      this.lastSqueakAt = now;
      this.tone(2100, 1500, 0.16, 'triangle', 0.035);
      this.tone(3100, 2400, 0.13, 'sine', 0.02);
    }

    this.prevThrottle = throttle;
    this.prevBrake = brake;
  }

  /** Auspuff-Fehlzündung / Schalt-Pop des BMR 336i. */
  playExhaustPop(intensity = 0.6): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    const buffer = this.noiseBuffer;
    if (!ctx || !master || !buffer || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    if (now - this.lastPopAt < 0.12) return;
    this.lastPopAt = now;
    const level = clamp01(intensity);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(240 + Math.random() * 140, now);
    filter.Q.value = 0.9;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.2 * level, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(now, Math.random() * 1.4, 0.13);
    this.tone(110, 55, 0.09, 'square', 0.08 * level);
  }

  /** Kurzes Aufprallgeräusch (Noise-Burst + tiefer Thump + Blech-Klirren) bei Kollisionen. */
  playCrash(intensity = 1): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    const buffer = this.noiseBuffer;
    if (!ctx || !master || !buffer || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    if (now - this.lastCrashAt < 0.18) return;
    this.lastCrashAt = now;
    const clamped = Math.max(0.15, Math.min(1, intensity));
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1900, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.25);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.min(0.5, 0.18 + clamped * 0.32), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(now, Math.random() * 1.2, 0.32);
    this.tone(95, 38, 0.22, 'sine', Math.min(0.3, 0.12 + clamped * 0.16));
    if (clamped > 0.45) {
      this.tone(520, 310, 0.14, 'triangle', Math.min(0.08, clamped * 0.07));
    }
  }

  playFootstep(sprinting = false): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    // Noise tap (asphalt scuff)
    const buffer = this.noiseBuffer;
    if (buffer) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = sprinting ? 1300 : 900;
      filter.Q.value = 1.2;
      const gain = ctx.createGain();
      const vol = sprinting ? 0.19 : 0.12;
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain!);
      src.start(now, Math.random() * 1.2, 0.1);
    }
    this.tone(sprinting ? 95 : 78, 45, 0.09, 'sine', sprinting ? 0.2 : 0.14);
  }

  playInteract(): void {
    if (this.muted) return;
    this.tone(660, 880, 0.1, 'triangle', 0.16);
  }

  playSpotDiscovered(): void {
    if (this.muted) return;
    this.tone(523.25, 659.25, 0.12, 'triangle', 0.16);
    window.setTimeout(() => this.tone(659.25, 783.99, 0.14, 'sine', 0.14), 90);
    window.setTimeout(() => this.tone(783.99, 1046.5, 0.2, 'sine', 0.12), 180);
  }

  playMissionAccept(): void {
    if (this.muted) return;
    this.tone(392, 392, 0.08, 'square', 0.08);
    window.setTimeout(() => this.tone(587.33, 783.99, 0.22, 'triangle', 0.15), 100);
  }

  playDenied(): void {
    if (this.muted) return;
    this.tone(200, 120, 0.16, 'sawtooth', 0.12);
  }

  playRadioTune(station: GtaRadioStation): void {
    if (this.muted) return;
    station.notes.forEach((note, index) => {
      window.setTimeout(() => {
        this.tone(note, note * 1.01, 0.16, 'triangle', 0.15);
        this.tone(note * 2, note * 2, 0.1, 'sine', 0.05);
      }, index * 110);
    });
  }

  playUnlockChime(): void {
    if (this.muted) return;
    this.tone(440, 660, 0.12, 'sine', 0.12);
  }

  /** Countdown-Piep (3-2-1) oder langes GO-Signal für das Speedway-Rennen. */
  playRaceBeep(final = false): void {
    if (this.muted) return;
    if (final) {
      this.tone(880, 1320, 0.32, 'square', 0.12);
      this.tone(1320, 1760, 0.3, 'triangle', 0.1);
    } else {
      this.tone(520, 520, 0.14, 'square', 0.1);
    }
  }

  /** Kurzer Checkpoint-Blip während des Rennens. */
  playRaceCheckpoint(): void {
    if (this.muted) return;
    this.tone(988, 1319, 0.12, 'triangle', 0.12);
  }

  /** Kleine Ziel-Fanfare nach der letzten Runde. */
  playRaceFinish(): void {
    if (this.muted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((note, index) => {
      window.setTimeout(() => {
        this.tone(note, note * 1.01, 0.2, 'triangle', 0.14);
        this.tone(note * 2, note * 2, 0.14, 'sine', 0.05);
      }, index * 110);
    });
  }

  /** Kurzes Doppel-Blip, wenn ein Paket an der Kurierfahrt-Haltestelle abgegeben wurde. */
  playDeliveryStop(): void {
    if (this.muted) return;
    this.tone(783.99, 987.77, 0.11, 'triangle', 0.13);
    window.setTimeout(() => this.tone(987.77, 1174.66, 0.14, 'sine', 0.11), 90);
  }

  /** Fanfare nach der letzten Lieferung der Kurierfahrt. */
  playDeliveryComplete(): void {
    if (this.muted) return;
    const notes = [659.25, 783.99, 987.77, 1318.51];
    notes.forEach((note, index) => {
      window.setTimeout(() => {
        this.tone(note, note * 1.01, 0.22, 'triangle', 0.14);
        this.tone(note * 2, note * 2, 0.15, 'sine', 0.05);
      }, index * 120);
    });
  }

  /** Tiefer Fehlton, wenn das Zeitlimit der Kurierfahrt abgelaufen ist. */
  playDeliveryFailed(): void {
    if (this.muted) return;
    this.tone(330, 196, 0.28, 'sawtooth', 0.1);
    window.setTimeout(() => this.tone(196, 130.81, 0.34, 'triangle', 0.12), 220);
  }

  private tone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
  ): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  dispose(): void {
    this.disposed = true;
    this.stopEngine(true);
    this.stopAmbience();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.noiseBuffer = null;
  }
}
