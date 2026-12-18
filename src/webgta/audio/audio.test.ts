import assert from 'node:assert/strict';
import test from 'node:test';
import { AudioEngine } from '../core/AudioEngine';
import { AmbientAudio } from './AmbientAudio';
import { GameAudio } from './GameAudio';
import { HORN_CONFIG, HornAudio } from './HornAudio';
import { RADIO_STATIONS, RadioAudio, nextRadioStation } from './RadioAudio';
import { SfxAudio } from './SfxAudio';

/* ------------------------------------------------------------------ Fake Web Audio */

class FakeParam {
  value = 0;
  setValueAtTime(): void {}
  linearRampToValueAtTime(): void {}
  exponentialRampToValueAtTime(): void {}
  setTargetAtTime(): void {}
  cancelScheduledValues(): void {}
}

class FakeNode {
  connect<T>(dest: T): T {
    return dest;
  }
  disconnect(): void {}
}

class FakeOscillator extends FakeNode {
  type = 'sine';
  frequency = new FakeParam();
  detune = new FakeParam();
  onended: (() => void) | null = null;
  started = false;
  stopped = false;
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopped = true;
  }
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
}

class FakeBufferSource extends FakeNode {
  buffer: unknown = null;
  loop = false;
  playbackRate = new FakeParam();
  onended: (() => void) | null = null;
  start(): void {}
  stop(): void {}
}

class FakeCompressor extends FakeNode {
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
}

class FakeContext {
  state: AudioContextState = 'running';
  currentTime = 0;
  sampleRate = 48000;
  destination = new FakeNode();
  created = { oscillators: 0, gains: 0, filters: 0, sources: 0 };
  createGain(): FakeGain {
    this.created.gains += 1;
    return new FakeGain();
  }
  createOscillator(): FakeOscillator {
    this.created.oscillators += 1;
    return new FakeOscillator();
  }
  createBiquadFilter(): FakeFilter {
    this.created.filters += 1;
    return new FakeFilter();
  }
  createBufferSource(): FakeBufferSource {
    this.created.sources += 1;
    return new FakeBufferSource();
  }
  createBuffer(_channels: number, length: number): { getChannelData: () => Float32Array } {
    return { getChannelData: () => new Float32Array(length) };
  }
  createDynamicsCompressor(): FakeCompressor {
    return new FakeCompressor();
  }
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.state = 'closed';
    return Promise.resolve();
  }
}

async function createEngine(): Promise<{ engine: AudioEngine; ctx: FakeContext }> {
  const g = globalThis as unknown as { window?: unknown };
  const previous = g.window;
  g.window = { AudioContext: FakeContext };
  const engine = new AudioEngine();
  const ok = await engine.unlock();
  g.window = previous;
  assert.equal(ok, true);
  const ctx = engine.audioContext as unknown as FakeContext;
  assert.ok(ctx);
  return { engine, ctx };
}

/* ------------------------------------------------------------------ Tests */

test('Radio: Sender-Reihenfolge aus → 1 → 2 → 3 → aus', () => {
  assert.equal(RADIO_STATIONS.length, 3);
  let index = -1;
  index = nextRadioStation(index);
  assert.equal(index, 0);
  index = nextRadioStation(index);
  assert.equal(index, 1);
  index = nextRadioStation(index);
  assert.equal(index, 2);
  index = nextRadioStation(index);
  assert.equal(index, -1);
  // Fiktive Namen, keine echten Marken.
  for (const station of RADIO_STATIONS) {
    assert.ok(station.name.length > 0);
    assert.equal(station.chords.length, 4);
    assert.equal(station.bass.length, 16);
    assert.equal(station.arp.length, 16);
    assert.equal(station.lead.length, 32);
    assert.equal(station.kick.length, 16);
    assert.equal(station.snare.length, 16);
    assert.equal(station.hat.length, 16);
  }
});

test('Hupe: Konfiguration für Auto und LKW', () => {
  assert.ok(HORN_CONFIG.car.freqA >= 380 && HORN_CONFIG.car.freqA <= 420);
  assert.ok(HORN_CONFIG.car.freqB >= 480 && HORN_CONFIG.car.freqB <= 520);
  assert.ok(HORN_CONFIG.truck.freqA < HORN_CONFIG.car.freqA);
  assert.ok(HORN_CONFIG.truck.freqB < HORN_CONFIG.car.freqB);
  assert.ok(HORN_CONFIG.truck.filterHz < HORN_CONFIG.car.filterHz);
});

test('AudioEngine: Master, Radio- und Effekt-Pegel werden gesetzt', async () => {
  const { engine } = await createEngine();
  assert.equal(engine.ready, true);
  engine.setVolume(0.5);
  engine.setRadioVolume(0.4);
  engine.setSfxVolume(0.8);
  engine.setMuted(true);
  engine.setMuted(false);
  assert.equal(engine.isMuted, false);
  assert.ok(engine.musicBusNode);
  assert.ok(engine.sfxBusNode);
  assert.ok(engine.ambienceBusNode);
  assert.ok(engine.noiseBufferData);
  engine.dispose();
});

test('Hupe: startet, hält und stoppt die Oszillatoren', async () => {
  const { engine, ctx } = await createEngine();
  const horn = new HornAudio(engine);
  const before = ctx.created.oscillators;
  horn.start('car');
  assert.equal(horn.isPlaying, true);
  assert.equal(ctx.created.oscillators - before, 2);
  horn.start('truck');
  assert.equal(ctx.created.oscillators - before, 2, 'zweiter start() erzeugt keine neuen Nodes');
  horn.stop();
  assert.equal(horn.isPlaying, false);
  horn.playBlip('truck', 0.5);
  assert.equal(ctx.created.oscillators - before, 4);
  horn.dispose();
  engine.dispose();
});

test('Radio: Schalter wechselt Sender, Sequencer erzeugt Nodes, aussteigen pausiert', async () => {
  const { engine, ctx } = await createEngine();
  const radio = new RadioAudio(engine);
  assert.equal(radio.currentStationIndex, -1);

  // Ohne Fahrzeug bleibt das Radio still (keine Noten).
  radio.update(0.016);
  const silentNodes = ctx.created.oscillators + ctx.created.sources;

  radio.setInVehicle(true);
  assert.equal(radio.cycleStation(), 0);
  assert.equal(radio.stationName, RADIO_STATIONS[0]!.name);
  radio.update(0.016);
  const afterFirst = ctx.created.oscillators + ctx.created.sources;
  assert.ok(afterFirst > silentNodes, 'Sender 1 erzeugt Noten');

  // Sender weiter: 1 → 2 → 3 → aus.
  assert.equal(radio.cycleStation(), 1);
  radio.update(0.016);
  assert.equal(radio.cycleStation(), 2);
  radio.update(0.016);
  assert.equal(radio.cycleStation(), -1);
  assert.equal(radio.stationName, null);

  // Stumm schaltet die Wiedergabe ab.
  radio.cycleStation();
  radio.toggleMute();
  assert.equal(radio.isMuted, true);
  const beforeMuted = ctx.created.oscillators + ctx.created.sources;
  radio.update(0.016);
  assert.equal(ctx.created.oscillators + ctx.created.sources, beforeMuted);
  radio.toggleMute();

  // Aussteigen pausiert.
  radio.setInVehicle(false);
  const beforeExit = ctx.created.oscillators + ctx.created.sources;
  radio.update(0.016);
  assert.equal(ctx.created.oscillators + ctx.created.sources, beforeExit);

  radio.dispose();
  engine.dispose();
});

test('Ambience: baut Stadt/Wind/Regen/Meer und reagiert auf Regen und Tempo', async () => {
  const { engine, ctx } = await createEngine();
  const ambient = new AmbientAudio(engine);
  ambient.update(0.016, 0, 0, 500);
  assert.equal(ambient.isBuilt, true);
  assert.ok(ctx.created.sources >= 4, 'vier Rauschquellen');
  const before = ctx.created.sources + ctx.created.oscillators;
  ambient.update(0.016, 30, 1, 0);
  assert.equal(ctx.created.sources + ctx.created.oscillators, before, 'keine neuen Nodes im Frame');
  ambient.dispose();
  engine.dispose();
});

test('Sfx: alle Zusatz-Effekte erzeugen Nodes ohne Fehler', async () => {
  const { engine, ctx } = await createEngine();
  const sfx = new SfxAudio(engine);
  const before = ctx.created.oscillators + ctx.created.sources;
  sfx.playFootstep('hard', 1);
  sfx.playFootstep('soft', 0.6);
  sfx.playJump();
  sfx.playLand(0.8);
  sfx.playReloadClick();
  sfx.playEmptyClick();
  sfx.playShellDrop();
  sfx.playHitMarker();
  sfx.playDoor(true);
  sfx.playDoor(false);
  sfx.playNitroIgnite();
  assert.ok(ctx.created.oscillators + ctx.created.sources > before);
  sfx.dispose();
  engine.dispose();
});

test('GameAudio: Konstruktor und dispose ohne AudioContext (vor unlock) fehlerfrei', () => {
  // Minimal-Attrappen: GameAudio darf vor der ersten Nutzer-Geste nichts anfassen.
  const noop = (): void => {};
  const fakeBus = { on: () => noop };
  const fakeInput = { isEnabled: false, isDown: () => false, wasPressed: () => false };
  const fakePlayer = {
    controller: {
      position: { x: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      grounded: true,
      dead: false,
      sprinting: false,
    },
    combat: { isReloading: false, getHudState: () => ({ magazine: 0, reserve: 0 }) },
  };
  const fakeVehicles = { manager: { active: null } };
  const fakeTraffic = { getDebugState: () => ({ honks: 0 }) };
  const fakeRenderer = { rain: { currentIntensity: 0 } };
  const fakeRoot = {
    appendChild: () => undefined,
  };
  const fakeWindow = {
    addEventListener: noop,
    removeEventListener: noop,
    setTimeout: () => 0,
    clearTimeout: noop,
  };
  const g = globalThis as unknown as { window?: unknown; document?: unknown };
  const prevWindow = g.window;
  const prevDocument = g.document;
  g.window = fakeWindow;
  g.document = {
    createElement: () => ({
      style: {},
      classList: { add: noop, remove: noop },
      setAttribute: noop,
      addEventListener: noop,
      removeEventListener: noop,
      remove: noop,
      textContent: '',
    }),
  };
  try {
    const engine = new AudioEngine();
    const gameAudio = new GameAudio({
      audio: engine,
      input: fakeInput as never,
      bus: fakeBus as never,
      player: fakePlayer as never,
      vehicles: fakeVehicles as never,
      traffic: fakeTraffic as never,
      renderer: fakeRenderer as never,
      root: fakeRoot as never,
      touchDevice: false,
    });
    gameAudio.update(0.016);
    gameAudio.dispose();
    engine.dispose();
  } finally {
    g.window = prevWindow;
    g.document = prevDocument;
  }
});
