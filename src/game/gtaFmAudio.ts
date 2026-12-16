import type { GtaRadioStation } from '../data/gtaFm';

/**
 * WebAudio-Sounds für GTA FM (Etappe 1):
 * Stadt-Atmosphäre (Verkehrsrauschen, ferne Autos), Schritte, Interaktionen, Radio-Jingles.
 * Alles läuft über einen Master-Gain, damit Lautstärke- und Mute-Schalter sofort greifen.
 */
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
    this.stopAmbience();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.noiseBuffer = null;
  }
}
