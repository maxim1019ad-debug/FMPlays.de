import type { VehicleState } from '../sim/physics.ts';
import type { VehicleSpec } from '../sim/vehicles.ts';

/**
 * Motorensound, Reifenquietschen, Wind und Umgebung werden komplett im Browser
 * mit WebAudio erzeugt (keine Musikdateien, keine fremden Aufnahmen).
 */
export class VollgasAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private oscMain: OscillatorNode | null = null;
  private oscHigh: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private squealGain: GainNode | null = null;
  private squealFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private humGain: GainNode | null = null;
  private muted = false;
  private started = false;
  private disposed = false;
  private time = 0;

  /** Erzeugt den Audio-Graphen. Muss aus einer Nutzeraktion (Start-Knopf) kommen. */
  start(): void {
    if (this.started || this.disposed) {
      void this.ctx?.resume();
      return;
    }
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      const ctx = new Ctor();
      this.ctx = ctx;
      this.started = true;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.9;
      master.connect(ctx.destination);
      this.master = master;

      // Rauschquelle (2 Sekunden weißes Rauschen, in Schleife)
      const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const noiseData = noiseBuffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < noiseData.length; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.04 * white) / 1.04;
        noiseData[i] = white * 0.6 + last * 2.2;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;
      noise.start();

      // Motor: zwei Oszillatoren + Sub, weich verzerrt, tiefpassgefiltert.
      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.03;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 900;
      engineFilter.Q.value = 0.8;

      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(512);
      for (let i = 0; i < curve.length; i += 1) {
        const x = (i / (curve.length - 1)) * 2 - 1;
        curve[i] = Math.tanh(x * 2.4) * 0.85;
      }
      shaper.curve = curve;
      shaper.oversample = '2x';

      const mix = ctx.createGain();
      mix.gain.value = 0.5;

      const oscMain = ctx.createOscillator();
      oscMain.type = 'sawtooth';
      oscMain.frequency.value = 45;
      const oscHigh = ctx.createOscillator();
      oscHigh.type = 'square';
      oscHigh.frequency.value = 90;
      const highGain = ctx.createGain();
      highGain.gain.value = 0.32;
      const oscSub = ctx.createOscillator();
      oscSub.type = 'triangle';
      oscSub.frequency.value = 22;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.75;

      oscMain.connect(mix);
      oscHigh.connect(highGain);
      highGain.connect(mix);
      mix.connect(shaper);
      shaper.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      oscSub.connect(subGain);
      subGain.connect(engineGain);
      oscMain.start();
      oscHigh.start();
      oscSub.start();

      // Reifenquietschen: schmalbandiges Rauschen.
      const squealFilter = ctx.createBiquadFilter();
      squealFilter.type = 'bandpass';
      squealFilter.frequency.value = 1500;
      squealFilter.Q.value = 4.5;
      const squealGain = ctx.createGain();
      squealGain.gain.value = 0;
      noise.connect(squealFilter);
      squealFilter.connect(squealGain);
      squealGain.connect(master);

      // Wind und Fahrtrauschen.
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 420;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      noise.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);

      // Ruhige Umgebung (Stadtgrundton).
      const humFilter = ctx.createBiquadFilter();
      humFilter.type = 'lowpass';
      humFilter.frequency.value = 180;
      const humGain = ctx.createGain();
      humGain.gain.value = 0.03;
      noise.connect(humFilter);
      humFilter.connect(humGain);
      humGain.connect(master);

      this.engineGain = engineGain;
      this.engineFilter = engineFilter;
      this.oscMain = oscMain;
      this.oscHigh = oscHigh;
      this.oscSub = oscSub;
      this.squealGain = squealGain;
      this.squealFilter = squealFilter;
      this.windGain = windGain;
      this.windFilter = windFilter;
      this.humGain = humGain;

      void ctx.resume();
    } catch (error) {
      console.warn('[Vollgas] Audio nicht verfügbar:', error);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.05);
    }
  }

  setPaused(paused: boolean): void {
    if (!this.ctx) return;
    if (paused) {
      void this.ctx.suspend();
    } else {
      void this.ctx.resume();
    }
  }

  /** Aktualisiert Tonhöhe und Lautstärke aus dem Fahrzustand. */
  update(state: VehicleState, spec: VehicleSpec, throttle: number, paused: boolean, dt: number): void {
    if (!this.ctx || !this.started || this.disposed) return;
    if (this.ctx.state !== 'running') return;
    this.time += dt;
    const now = this.ctx.currentTime;
    const smooth = 0.045;
    const rpmNorm = Math.min(1, Math.max(0, (state.rpm - spec.idleRpm) / Math.max(1, spec.redline - spec.idleRpm)));
    const speedNorm = Math.min(1, Math.abs(state.speed) / spec.maxSpeed);

    // Zündfrequenz: Umdrehungen pro Sekunde mal halbe Zylinderzahl.
    const firing = Math.max(16, (state.rpm / 60) * (spec.cylinders / 2));
    const rev = paused ? 0 : rpmNorm;
    const freqMain = firing * (paused ? 0.4 : 1);
    this.oscMain?.frequency.setTargetAtTime(freqMain, now, 0.03);
    this.oscHigh?.frequency.setTargetAtTime(freqMain * 2.005, now, 0.03);
    this.oscSub?.frequency.setTargetAtTime(freqMain * 0.5, now, 0.03);

    const load = paused ? 0 : throttle;
    const engineLevel = paused ? 0.02 : 0.03 + load * 0.075 + rev * 0.05;
    this.engineGain?.gain.setTargetAtTime(engineLevel, now, smooth);
    const cutoff = 520 + load * 1300 + rev * 2200 + (spec.kind === 'motorcycle' ? 500 : 0);
    this.engineFilter?.frequency.setTargetAtTime(cutoff, now, smooth);

    const squealLevel = paused ? 0 : state.skid * (state.surface === 'offroad' ? 0.035 : 0.1);
    this.squealGain?.gain.setTargetAtTime(squealLevel, now, 0.05);
    this.squealFilter?.frequency.setTargetAtTime(1350 + Math.sin(this.time * 11) * 190 + rev * 300, now, 0.04);

    const windLevel = paused ? 0 : Math.pow(speedNorm, 1.5) * 0.075;
    this.windGain?.gain.setTargetAtTime(windLevel, now, 0.08);
    this.windFilter?.frequency.setTargetAtTime(320 + speedNorm * 780, now, 0.08);
    this.humGain?.gain.setTargetAtTime(paused ? 0.012 : 0.026, now, 0.2);
  }

  dispose(): void {
    this.disposed = true;
    try {
      this.oscMain?.stop();
      this.oscHigh?.stop();
      this.oscSub?.stop();
      void this.ctx?.close();
    } catch {
      // Kontext war schon zu.
    }
    this.ctx = null;
    this.started = false;
  }
}
