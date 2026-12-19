import type { AudioEngine, SirenVoice } from '../core/AudioEngine';
import { getSample, preloadSamples, type SampleName } from './SampleLibrary';
import {
  layerAnchor,
  selectAmbientPlan,
  spatialAudio,
  sirenProximity,
  type AmbientLayerId,
  type SoundscapeInput,
  type SoundscapePlan,
} from './soundscape';

/**
 * Stadt-Sound überall: 3D-nahe Ortsklänge (Hafen, Lagune, Baustelle, Kiez/Markt,
 * U-Bahn, Flugzeuge/Helikopter, Stimmen, Werkstatt, Café, Kneipe, Laden) mit
 * vereinfachtem Distanz-/Panorama-Raumsound. Die Kern-Ambience (Stadt Tag/Nacht,
 * Wind, Regen, Donner, Meer, Möwen) bleibt in AmbientAudio.
 */

export interface SoundscapeTrafficCar {
  x: number;
  z: number;
  speed: number;
  active: boolean;
  state: string;
  vx?: number;
  vz?: number;
}

export interface SoundscapePoliceInfo {
  inPursuit: boolean;
  level: number;
  /** Entfernung zum nächsten Einsatzfahrzeug in Metern (Infinity = keins). */
  sirenDistance: number;
  heliActive: boolean;
  heliX: number;
  heliZ: number;
}

export interface SoundscapeState {
  listenerX: number;
  listenerZ: number;
  listenerYaw: number;
  hours: number;
  nightFactor: number;
  rain: number;
  interiorId: SoundscapeInput['interior'];
  inSafehouse: boolean;
  inVehicle: boolean;
  lowQuality: boolean;
  musicEnabled: boolean;
  /** true = Spieler fährt in der U-Bahn / im Tunnel. */
  inTunnel?: boolean;
  activeVehicleSpeed: number;
  activeFlatTireMask: number;
  trafficCars: readonly SoundscapeTrafficCar[];
  police: SoundscapePoliceInfo | null;
}

interface LoopDef {
  sample: SampleName;
  gain: number;
  range: number;
  positional: boolean;
}

/** Dauerhafte Orts-Schleifen (nur die neuen Layer; Kern-Layer macht AmbientAudio). */
const LOOP_DEFS: Partial<Record<AmbientLayerId, LoopDef>> = {
  harbor_crane: { sample: 'harbor_crane', gain: 0.36, range: 230, positional: true },
  harbor_water: { sample: 'lagoon_waves', gain: 0.16, range: 210, positional: true },
  lagoon_waves: { sample: 'lagoon_waves', gain: 0.34, range: 190, positional: true },
  construction: { sample: 'construction', gain: 0.3, range: 160, positional: true },
  pub_music: { sample: 'pub_music', gain: 0.34, range: 145, positional: true },
  market: { sample: 'market', gain: 0.3, range: 120, positional: true },
  subway: { sample: 'subway', gain: 0.22, range: 160, positional: true },
  quiet_air: { sample: 'wind', gain: 0.1, range: 0, positional: false },
  workshop_motor: { sample: 'workshop_motor', gain: 0.34, range: 0, positional: false },
  cafe_murmur: { sample: 'cafe_murmur', gain: 0.36, range: 0, positional: false },
  bar_crowd: { sample: 'bar_crowd', gain: 0.38, range: 0, positional: false },
  store_hum: { sample: 'wind', gain: 0.06, range: 0, positional: false },
  lobby_hum: { sample: 'wind', gain: 0.07, range: 0, positional: false },
  city_crowd: { sample: 'city_crowd', gain: 0.24, range: 0, positional: false },
  park_birds: { sample: 'park_birds', gain: 0.24, range: 0, positional: false },
};

const VOICE_SAMPLES: readonly SampleName[] = ['voices_1', 'voices_2', 'voices_3', 'voices_4'];
const LAUGH_SAMPLES: readonly SampleName[] = ['laugh_1', 'laugh_2'];
const PASS_SAMPLES: readonly SampleName[] = ['traffic_pass_1', 'traffic_pass_2'];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}
function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

interface LoopNode {
  src: AudioBufferSourceNode;
  gain: GainNode;
  pan: StereoPannerNode;
  lastGain: number;
  lastPan: number;
  started: boolean;
}

export class CitySoundscape {
  private readonly audio: AudioEngine;
  private ctx: AudioContext | null = null;
  private output: GainNode | null = null;
  private sfxOutput: GainNode | null = null;
  private loops = new Map<AmbientLayerId, LoopNode>();
  private heliLoop: LoopNode | null = null;
  private flatLoop: LoopNode | null = null;
  private siren: SirenVoice | null = null;
  private sirenKind: 'wail' | 'yelp' = 'wail';
  private ducked = false;
  private disposed = false;
  private activeOneShots = 0;
  private maxOneShots = 10;

  private passTimer = rand(2, 4.5);
  private planeTimer = rand(18, 35);
  private voiceTimer = rand(1.2, 3);
  private laughTimer = rand(8, 16);
  private toolTimer = rand(2, 4);
  private cupTimer = rand(5, 10);
  private checkoutTimer = rand(7, 13);

  constructor(audio: AudioEngine) {
    this.audio = audio;
  }

  /** Grafikstufen-Stimmenbudget: begrenzt gleichzeitige Einmal-Stimmen. */
  setVoiceBudget(maxOneShots: number): void {
    this.maxOneShots = Math.max(1, Math.round(maxOneShots));
  }

  /** Start-/Pausenmenü: Stadtklänge und Sirene weich absenken. */
  setDucked(ducked: boolean): void {
    if (this.ducked === ducked) return;
    this.ducked = ducked;
    this.applyDuck();
  }

  private applyDuck(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const level = this.ducked ? 0 : 1;
    this.output?.gain.setTargetAtTime(level, now, 0.25);
    this.sfxOutput?.gain.setTargetAtTime(level, now, 0.25);
    if (this.ducked) {
      this.stopSiren();
    }
  }

  private ensureGraph(): boolean {
    if (this.disposed) return false;
    const ctx = this.audio.audioContext;
    const ambience = this.audio.ambienceBusNode;
    const sfx = this.audio.sfxBusNode;
    if (!ctx || !ambience || !sfx) return false;
    if (this.ctx !== ctx) {
      // AudioContext wurde neu erstellt: alte Knoten liegen im alten Context.
      this.ctx = ctx;
      this.loops = new Map();
      this.heliLoop = null;
      this.flatLoop = null;
      this.siren = null;
      this.output = ctx.createGain();
      this.output.gain.value = this.ducked ? 0 : 1;
      this.output.connect(ambience);
      this.sfxOutput = ctx.createGain();
      this.sfxOutput.gain.value = this.ducked ? 0 : 1;
      this.sfxOutput.connect(sfx);
    }
    return this.output !== null && this.sfxOutput !== null;
  }

  /** Jeden Frame im laufenden Spiel aufrufen. */
  update(dt: number, state: SoundscapeState, planArg?: SoundscapePlan): void {
    if (this.disposed) return;
    if (!this.ensureGraph()) return;
    const ctx = this.ctx;
    const output = this.output;
    const sfxOutput = this.sfxOutput;
    if (!ctx || !output || !sfxOutput || ctx.state !== 'running') return;
    const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.2);
    const inside = state.interiorId !== null || state.inSafehouse;
    const tunnel = state.inTunnel === true;
    const basePlan =
      planArg ??
      selectAmbientPlan({
        x: state.listenerX,
        z: state.listenerZ,
        hours: state.hours,
        nightFactor: state.nightFactor,
        rain: state.rain,
        interior: state.interiorId,
        inSafehouse: state.inSafehouse,
        lowQuality: state.lowQuality,
        musicEnabled: state.musicEnabled,
      });
    // Im Tunnel / in der U-Bahn läuft immer die U-Bahn-Schleife, sonst nichts von draußen.
    const plan: SoundscapePlan = tunnel
      ? { ...basePlan, layers: basePlan.layers.includes('subway') ? basePlan.layers : [...basePlan.layers, 'subway'] }
      : basePlan;

    this.updateLoops(plan, state, inside, tunnel);
    this.updateHeliLoop(state, inside || tunnel);
    this.updateFlatTireLoop(state, sfxOutput);
    this.updateSiren(state, inside || tunnel);

    // Im Tunnel nur die dumpfe U-Bahn-Schleife, keine Außen-Ereignisse (Autos, Stimmen, Lachen …).
    if (step <= 0 || tunnel) return;
    const nightQuiet = 1 + clamp(state.nightFactor, 0, 1) * 0.9 + clamp(state.rain, 0, 1) * 0.5;
    const eventFactor = (state.lowQuality ? 1.7 : 1) * nightQuiet;
    const interiorish = inside || tunnel;
    const density = plan.voiceDensity;

    // --- Vorbeifahrende Autos (Verkehr) mit Distanz/Panorama
    if (!interiorish) {
      this.passTimer -= step;
      if (this.passTimer <= 0) {
        this.passTimer = rand(2.4, 5.2) * eventFactor;
        const car = this.nearestPassingCar(state);
        if (car) {
          const speedGain = clamp(car.speed / 16, 0.35, 1);
          this.playSpatial(pick(PASS_SAMPLES), car.x, car.z, state, 62, 0.62 * speedGain, output);
        }
      }
    } else {
      this.passTimer = Math.max(this.passTimer, 1.5);
    }

    // --- Flugzeug über der Stadt (nur tagsüber/Innenstadt, selten)
    if (!interiorish && plan.layers.includes('aircraft')) {
      this.planeTimer -= step;
      if (this.planeTimer <= 0) {
        this.planeTimer = rand(30, 62) * eventFactor;
        const sx = state.listenerX + rand(-90, 90);
        const sz = state.listenerZ + rand(-120, 120);
        this.playSpatial('aircraft_plane', sx, sz, state, 260, 0.34, output);
      }
    } else {
      this.planeTimer = Math.max(this.planeTimer, 8);
    }

    // --- Ambiente Stimmen (mehrere kurze Dateien, leise an Gruppen/Plätzen)
    if (plan.layers.includes('voices')) {
      this.voiceTimer -= step;
      if (this.voiceTimer <= 0) {
        this.voiceTimer = rand(1.8, 4.9) / Math.max(0.25, density) * eventFactor;
        const sample = pick(VOICE_SAMPLES);
        if (interiorish) {
          this.playNonPositional(sample, 0.18 + density * 0.14, output, rand(-0.45, 0.45), rand(0.92, 1.08));
        } else {
          const ang = rand(0, Math.PI * 2);
          const dist = rand(5, 13);
          this.playSpatial(
            sample,
            state.listenerX + Math.cos(ang) * dist,
            state.listenerZ + Math.sin(ang) * dist,
            state,
            28,
            0.34 + density * 0.3,
            output,
          );
        }
      }
    }

    // --- Lachen in Gruppen
    if (plan.layers.includes('laughs')) {
      this.laughTimer -= step;
      if (this.laughTimer <= 0) {
        this.laughTimer = rand(9, 19) * eventFactor;
        if (interiorish) this.playNonPositional(pick(LAUGH_SAMPLES), 0.24, output, rand(-0.5, 0.5));
        else {
          const ang = rand(0, Math.PI * 2);
          const dist = rand(7, 15);
          this.playSpatial(
            pick(LAUGH_SAMPLES),
            state.listenerX + Math.cos(ang) * dist,
            state.listenerZ + Math.sin(ang) * dist,
            state,
            30,
            0.42,
            output,
          );
        }
      }
    }

    // --- Werkstatt: Schrauben, Schlagschrauber
    if (plan.layers.includes('tool_screw') || plan.layers.includes('tool_impact')) {
      this.toolTimer -= step;
      if (this.toolTimer <= 0) {
        this.toolTimer = rand(2.2, 4.8) * eventFactor;
        const sample: SampleName = Math.random() < 0.5 ? 'tool_screw' : 'tool_impact';
        this.playNonPositional(sample, 0.34, output, rand(-0.55, 0.55), rand(0.94, 1.06));
      }
    }

    // --- Café: Tassen/Klatschen; Laden/Markt: Kasse
    if (plan.layers.includes('cafe_cups')) {
      this.cupTimer -= step;
      if (this.cupTimer <= 0) {
        this.cupTimer = rand(5.5, 10.5) * eventFactor;
        this.playNonPositional('cafe_cups', 0.3, output, rand(-0.5, 0.5));
      }
    }
    if (plan.layers.includes('checkout')) {
      this.checkoutTimer -= step;
      if (this.checkoutTimer <= 0) {
        this.checkoutTimer = rand(7, 14) * eventFactor;
        const anchor = layerAnchor('checkout', state.listenerX, state.listenerZ);
        if (interiorish) this.playNonPositional('checkout', 0.3, output, rand(-0.35, 0.35));
        else this.playSpatial('checkout', anchor.x, anchor.z, state, 70, 0.34, output);
      }
    }
  }

  private nearestPassingCar(state: SoundscapeState): SoundscapeTrafficCar | null {
    let best: SoundscapeTrafficCar | null = null;
    let bestD = 58;
    for (const car of state.trafficCars) {
      if (!car.active || car.state === 'wreck' || car.speed < 4) continue;
      const d = Math.hypot(car.x - state.listenerX, car.z - state.listenerZ);
      if (d < bestD) {
        best = car;
        bestD = d;
      }
    }
    return best;
  }

  private updateLoops(plan: SoundscapePlan, state: SoundscapeState, inside: boolean, tunnel = false): void {
    const ctx = this.ctx;
    const output = this.output;
    if (!ctx || !output) return;
    const now = ctx.currentTime;
    const lowScale = state.lowQuality ? 0.85 : 1;

    // Nicht mehr gewünschte Schleifen ausblenden.
    for (const [layer, node] of this.loops) {
      if (!plan.layers.includes(layer) || !LOOP_DEFS[layer]) {
        this.setLoopLevel(node, 0, 0, now);
      }
    }

    for (const layer of plan.layers) {
      const def = LOOP_DEFS[layer];
      if (!def) continue;
      let node = this.loops.get(layer) ?? null;
      if (!node) {
        preloadSamples(ctx, [def.sample]);
        const buffer = getSample(ctx, def.sample);
        if (!buffer) continue;
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        const pan = ctx.createStereoPanner();
        pan.pan.value = 0;
        src.connect(gain).connect(pan).connect(output);
        src.start(now, Math.random() * Math.max(0.01, buffer.duration - 0.4));
        node = { src, gain, pan, lastGain: -1, lastPan: 99, started: true };
        this.loops.set(layer, node);
      }
      let targetGain = def.gain * lowScale;
      let targetPan = 0;
      if (tunnel) {
        // Im Tunnel: dumpfe U-Bahn-Schleife, alle Außengeräusche aus.
        targetGain = layer === 'subway' ? def.gain * 1.9 : 0;
      } else {
        if (def.positional && !inside) {
          const anchor = layerAnchor(layer, state.listenerX, state.listenerZ);
          const mix = spatialAudio(
            anchor.x,
            anchor.z,
            state.listenerX,
            state.listenerZ,
            state.listenerYaw,
            def.range,
          );
          targetGain *= mix.gain;
          targetPan = mix.pan;
        }
        // Im Gebäude sind nur die Innenraum-Schleifen aktiv (kein Hafen/Kiez von draußen).
        if (inside && (def.positional || layer === 'subway' || layer === 'market' || layer === 'city_crowd' || layer === 'park_birds')) {
          targetGain = 0;
        }
        // Menschenmenge: nachts und bei Regen deutlich leiser.
        if (layer === 'city_crowd') {
          targetGain *= (1 - clamp(state.nightFactor, 0, 1) * 0.55) * (1 - clamp(state.rain, 0, 1) * 0.45);
        }
        // Parkvögel: nur tagsüber und bei Trockenheit.
        if (layer === 'park_birds') {
          const night = clamp(state.nightFactor, 0, 1);
          const rain = clamp(state.rain, 0, 1);
          targetGain *= Math.max(0, 1 - night * 0.9) * Math.max(0, 1 - rain * 1.1);
        }
      }
      this.setLoopLevel(node, targetGain, targetPan, now);
    }
  }

  private setLoopLevel(node: LoopNode, gain: number, pan: number, now: number): void {
    if (Math.abs(gain - node.lastGain) > 0.004) {
      node.lastGain = gain;
      node.gain.gain.setTargetAtTime(Math.max(0, gain), now, 0.35);
    }
    if (Math.abs(pan - node.lastPan) > 0.02) {
      node.lastPan = pan;
      node.pan.pan.setTargetAtTime(clamp(pan, -0.9, 0.9), now, 0.25);
    }
  }

  private updateHeliLoop(state: SoundscapeState, inside: boolean): void {
    const ctx = this.ctx;
    const output = this.output;
    if (!ctx || !output) return;
    const now = ctx.currentTime;
    const police = state.police;
    const heliActive = police?.heliActive === true && !inside;
    if (!heliActive) {
      if (this.heliLoop) this.setLoopLevel(this.heliLoop, 0, 0, now);
      return;
    }
    let node = this.heliLoop;
    if (!node) {
      preloadSamples(ctx, ['aircraft_heli']);
      const buffer = getSample(ctx, 'aircraft_heli');
      if (!buffer) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = ctx.createStereoPanner();
      src.connect(gain).connect(pan).connect(output);
      src.start(now, Math.random() * Math.max(0.01, buffer.duration - 0.4));
      node = { src, gain, pan, lastGain: -1, lastPan: 99, started: true };
      this.heliLoop = node;
    }
    const px = police?.heliX ?? state.listenerX;
    const pz = police?.heliZ ?? state.listenerZ;
    const mix = spatialAudio(px, pz, state.listenerX, state.listenerZ, state.listenerYaw, 260);
    const gain = mix.gain * (state.lowQuality ? 0.42 : 0.62);
    this.setLoopLevel(node, gain, mix.pan, now);
  }

  private updateFlatTireLoop(state: SoundscapeState, sfxOutput: GainNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const wanted =
      state.activeFlatTireMask !== 0 && Math.abs(state.activeVehicleSpeed) > 1.5;
    const target = wanted
      ? clamp(Math.abs(state.activeVehicleSpeed) / 14, 0.2, 1) * (state.lowQuality ? 0.34 : 0.46)
      : 0;
    if (!this.flatLoop) {
      if (target <= 0) return;
      preloadSamples(ctx, ['flat_tire']);
      const buffer = getSample(ctx, 'flat_tire');
      if (!buffer) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = ctx.createStereoPanner();
      src.connect(gain).connect(pan).connect(sfxOutput);
      src.start(now, Math.random() * Math.max(0.01, buffer.duration - 0.4));
      this.flatLoop = { src, gain, pan, lastGain: -1, lastPan: 99, started: true };
    }
    this.setLoopLevel(this.flatLoop, target, 0, now);
  }

  private updateSiren(state: SoundscapeState, inside: boolean): void {
    const police = state.police;
    const wanted = police?.inPursuit === true && !inside && !this.ducked;
    if (!wanted || !police) {
      this.stopSiren();
      return;
    }
    const kind: 'wail' | 'yelp' = police.level >= 3 ? 'yelp' : 'wail';
    if (!this.siren) {
      this.siren = this.audio.createSirenVoice(kind);
      this.sirenKind = kind;
    }
    if (!this.siren) return;
    if (this.sirenKind !== kind) {
      this.siren.setKind(kind);
      this.sirenKind = kind;
    }
    const fallbackDistance = Math.max(18, 100 - police.level * 14);
    const dist = Number.isFinite(police.sirenDistance) ? police.sirenDistance : fallbackDistance;
    // Näher = lauter; leise im Hintergrund auch bei weiter Entfernung.
    const proximity = sirenProximity(dist, 230);
    this.siren.setState(0.04 + proximity * 0.92, 0);
  }

  private stopSiren(): void {
    if (!this.siren) return;
    this.siren.stop();
    this.siren = null;
  }

  private playSpatial(
    sampleName: SampleName,
    sourceX: number,
    sourceZ: number,
    state: SoundscapeState,
    range: number,
    volume: number,
    destination: AudioNode,
  ): void {
    const mix = spatialAudio(
      sourceX,
      sourceZ,
      state.listenerX,
      state.listenerZ,
      state.listenerYaw,
      range,
    );
    if (mix.gain <= 0.015) return;
    this.playNonPositional(sampleName, volume * mix.gain, destination, mix.pan, rand(0.94, 1.06));
  }

  private playNonPositional(
    sampleName: SampleName,
    gain: number,
    destination: AudioNode,
    pan: number,
    rate = 1,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.activeOneShots >= this.maxOneShots) return;
    preloadSamples(ctx, [sampleName]);
    const sample = getSample(ctx, sampleName);
    if (!sample) return;
    this.activeOneShots += 1;
    const src = ctx.createBufferSource();
    src.buffer = sample;
    src.playbackRate.value = rate;
    const gainNode = ctx.createGain();
    gainNode.gain.value = Math.max(0.001, gain);
    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp(pan, -0.9, 0.9);
    src.connect(gainNode).connect(panner).connect(destination);
    src.start(ctx.currentTime, Math.random() * Math.max(0.01, sample.duration - 0.15));
    src.onended = () => {
      this.activeOneShots = Math.max(0, this.activeOneShots - 1);
      try {
        src.disconnect();
        gainNode.disconnect();
        panner.disconnect();
      } catch {
        // Nodes waren schon getrennt.
      }
    };
  }

  /** Für Tests/Debug: aktuelle Schleifen-Layer. */
  get activeLoopLayers(): AmbientLayerId[] {
    return [...this.loops.keys()];
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopSiren();
    const all: LoopNode[] = [...this.loops.values()];
    if (this.heliLoop) all.push(this.heliLoop);
    if (this.flatLoop) all.push(this.flatLoop);
    for (const node of all) {
      try {
        node.src.stop();
      } catch {
        // Quelle war schon gestoppt.
      }
      try {
        node.src.disconnect();
        node.gain.disconnect();
        node.pan.disconnect();
      } catch {
        // Nodes waren schon getrennt.
      }
    }
    this.loops.clear();
    this.heliLoop = null;
    this.flatLoop = null;
    try {
      this.output?.disconnect();
      this.sfxOutput?.disconnect();
    } catch {
      // Nodes waren schon getrennt.
    }
    this.output = null;
    this.sfxOutput = null;
    this.ctx = null;
    this.activeOneShots = 0;
  }
}

