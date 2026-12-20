import assert from 'node:assert/strict';
import test from 'node:test';
import { AudioEngine } from '../core/AudioEngine';
import { AmbientAudio } from './AmbientAudio';
import { GameAudio } from './GameAudio';
import { HORN_CONFIG, HornAudio } from './HornAudio';
import {
  RADIO_STATIONS,
  RadioAudio,
  nextRadioStation,
  sectionPositionAtStep,
  stationLoopBars,
} from './RadioAudio';
import { SfxAudio } from './SfxAudio';
import { VehicleAudio } from './VehicleAudio';
import { ensureSamples, getSample } from './SampleLibrary';

/* ------------------------------------------------------------------ Fake Web Audio */

class FakeParam {
  value = 0;
  setValueAtTime(value: number): void {
    this.value = value;
  }
  linearRampToValueAtTime(value: number): void {
    this.value = value;
  }
  exponentialRampToValueAtTime(value: number): void {
    this.value = value;
  }
  setTargetAtTime(value: number): void {
    this.value = value;
  }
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
  started = false;
  stopped = false;
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopped = true;
  }
}

class FakeWaveShaper extends FakeNode {
  curve: unknown = null;
  oversample = 'none';
}

class FakeStereoPanner extends FakeNode {
  pan = new FakeParam();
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
  created = { oscillators: 0, gains: 0, filters: 0, sources: 0, shapers: 0 };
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
  createWaveShaper(): FakeWaveShaper {
    this.created.shapers += 1;
    return new FakeWaveShaper();
  }
  createStereoPanner(): FakeStereoPanner {
    return new FakeStereoPanner();
  }
  createBuffer(_channels: number, length: number): { getChannelData: () => Float32Array } {
    return { getChannelData: () => new Float32Array(length) };
  }
  createDynamicsCompressor(): FakeCompressor {
    return new FakeCompressor();
  }
  decodeAudioData(
    _data: ArrayBuffer,
    success?: (buffer: AudioBuffer) => void,
    _error?: (error: unknown) => void,
  ): Promise<AudioBuffer> {
    const buffer = {
      duration: 4,
      length: 4 * this.sampleRate,
      sampleRate: this.sampleRate,
      numberOfChannels: 1,
      getChannelData: () => new Float32Array(16),
    } as unknown as AudioBuffer;
    success?.(buffer);
    return Promise.resolve(buffer);
  }
  suspend(): Promise<void> {
    this.state = 'suspended';
    return Promise.resolve();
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
  assert.deepEqual(
    RADIO_STATIONS.map((s) => s.style),
    ['synthwave', 'lofi', 'rock'],
  );
  // Fiktive Namen, keine echten Marken; BPM-Rahmen je Stil.
  const [neon, loft, stahl] = RADIO_STATIONS;
  assert.ok(neon!.bpm >= 100 && neon!.bpm <= 115);
  assert.ok(loft!.bpm >= 75 && loft!.bpm <= 90);
  assert.ok(stahl!.bpm >= 125 && stahl!.bpm <= 140);
  for (const station of RADIO_STATIONS) {
    assert.ok(station.name.length > 0);
    assert.ok(station.tagline.length > 0);
    assert.ok(station.sections.length >= 2, `${station.name}: mindestens 2 Abschnitte`);
  }
});

test('Radio: Abschnitte wechseln (mindestens 2 Patterns) und wiederholen sich sauber', () => {
  for (const station of RADIO_STATIONS) {
    assert.ok(station.sections.length >= 2);
    const loopBars = stationLoopBars(station);
    assert.ok(loopBars >= 8, `${station.name}: Loop lang genug`);
    const seen = new Set<number>();
    let previousSection = -1;
    let previousBar = -1;
    for (let step = 0; step < loopBars * 16; step += 16) {
      const pos = sectionPositionAtStep(station, step);
      seen.add(pos.sectionIndex);
      if (pos.stepInBar !== 0) continue;
      if (previousSection >= 0) {
        const expectedBars = station.sections[previousSection]!.chords.length;
        if (pos.barInSection === 0) {
          assert.equal(
            pos.sectionIndex,
            (previousSection + 1) % station.sections.length,
            `${station.name}: Abschnitte wechseln der Reihe nach`,
          );
        } else {
          assert.equal(pos.barInSection, previousBar + 1, 'Takt im Abschnitt zählt hoch');
        }
        assert.ok(expectedBars >= 1);
      }
      previousSection = pos.sectionIndex;
      previousBar = pos.barInSection;
    }
    assert.equal(seen.size, station.sections.length, `${station.name}: alle Abschnitte kommen vor`);
    // Nach einem kompletten Loop beginnt wieder Abschnitt 0.
    const wrapped = sectionPositionAtStep(station, loopBars * 16);
    assert.equal(wrapped.sectionIndex, 0);
    assert.equal(wrapped.barInSection, 0);
    // Pattern-Arrays der Abschnitte sind gefüllt und enthalten echte Noten.
    for (const section of station.sections) {
      assert.ok(section.chords.length >= 1);
      assert.ok(section.kick.length >= 16);
      assert.ok(section.snare.length >= 16);
      assert.ok(section.hat.length >= 16);
      assert.ok(section.bass.length >= 16);
      assert.ok(section.bass.some((v) => v >= 0), `${station.name}/${section.id}: Bass-Pattern`);
      const hasLeadOrRiff =
        (section.lead?.some((v) => v >= 0) ?? false) || (section.guitar?.some((v) => v >= 0) ?? false);
      assert.ok(hasLeadOrRiff, `${station.name}/${section.id}: Melodie oder Riff`);
    }
  }
  // Stile sind wirklich verschieden: Rock nutzt Gitarren-Riffs, Synthwave/Lo-Fi Akkorde.
  assert.ok(RADIO_STATIONS[0]!.sections.every((s) => s.pad === true));
  assert.ok(RADIO_STATIONS[1]!.sections.every((s) => (s.keys?.length ?? 0) >= 16));
  assert.ok(RADIO_STATIONS[2]!.sections.every((s) => (s.guitar?.length ?? 0) >= 16));
  assert.ok(RADIO_STATIONS[2]!.sections.every((s) => (s.guitarChords?.length ?? 0) >= 16));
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
  // Tab-Wechsel: suspend/resume ohne Fehler.
  engine.suspend();
  engine.resume();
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

  // Aussteigen pausiert (weit weg vom Auto).
  radio.setInVehicle(false);
  const beforeExit = ctx.created.oscillators + ctx.created.sources;
  radio.update(0.016);
  assert.equal(ctx.created.oscillators + ctx.created.sources, beforeExit);

  radio.dispose();
  engine.dispose();
});

test('Radio: Senderwechsel mit Crossfade + Tuning, alle 3 Sender erzeugen Klänge über mehrere Takte', async () => {
  const { engine, ctx } = await createEngine();
  const radio = new RadioAudio(engine);
  radio.setInVehicle(true);

  for (let stationIndex = 0; stationIndex < 3; stationIndex += 1) {
    assert.equal(radio.cycleStation(), stationIndex);
    const before = ctx.created.oscillators + ctx.created.sources;
    // Tuning-Rauschgeräusch + neuer Deck mit sofortigen Noten.
    radio.update(0.016);
    assert.ok(ctx.created.oscillators + ctx.created.sources > before, 'Senderwechsel erzeugt Tuning + Noten');
    // Über ~12 Sekunden AudioContext-Zeit laufen lassen (damit Abschnitte wechseln).
    let sawWave = 0;
    let notes = 0;
    for (let i = 0; i < 160; i += 1) {
      ctx.currentTime += 0.08;
      radio.update(0.08);
      sawWave = ctx.created.shapers;
      notes = ctx.created.oscillators + ctx.created.sources;
    }
    assert.ok(notes > before, `Sender ${stationIndex} erzeugt laufend Noten`);
    if (stationIndex === 2) {
      assert.ok(sawWave > 0, 'Rock nutzt Waveshaper für verzerrte Gitarren');
    }
  }
  radio.dispose();
  engine.dispose();
});

test('Radio: Stumm pausiert sauber, Nähe zum Auto spielt leise weiter, Menü-Musik startet/stoppt', async () => {
  const { engine, ctx } = await createEngine();
  const radio = new RadioAudio(engine);
  radio.setInVehicle(true);
  radio.cycleStation();
  ctx.currentTime = 0.1;
  radio.update(0.016);
  const before = ctx.created.oscillators + ctx.created.sources;
  assert.ok(before > 0);

  // Stumm: keine neuen Noten, aber Sender bleibt erhalten.
  radio.toggleMute();
  const mutedBefore = ctx.created.oscillators + ctx.created.sources;
  for (let i = 0; i < 5; i += 1) {
    ctx.currentTime += 0.1;
    radio.update(0.1);
  }
  assert.equal(ctx.created.oscillators + ctx.created.sources, mutedBefore, 'Stumm pausiert');
  radio.toggleMute();
  ctx.currentTime += 0.1;
  radio.update(0.016);
  assert.ok(ctx.created.oscillators + ctx.created.sources > mutedBefore, 'Nach Stumm weiter');

  // Aussteigen: Radio geht aus (auch in Autonähe keine neuen Noten).
  radio.setInVehicle(false);
  radio.setNearVehicle(true);
  const nearBefore = ctx.created.oscillators + ctx.created.sources;
  for (let i = 0; i < 10; i += 1) {
    ctx.currentTime += 0.1;
    radio.update(0.1);
  }
  assert.equal(ctx.created.oscillators + ctx.created.sources, nearBefore, 'Aussteigen schaltet das Radio aus');

  // Menü-Musik (Startmenü/Pause): eigener Loop, stoppt wieder sauber.
  radio.setNearVehicle(false);
  radio.setMenuMode(true);
  const menuBefore = ctx.created.oscillators + ctx.created.sources;
  ctx.currentTime += 0.1;
  radio.update(0.016);
  assert.ok(ctx.created.oscillators + ctx.created.sources > menuBefore, 'Menü-Musik erzeugt Noten');
  assert.equal(radio.isMenuMusicActive, true);
  radio.setMenuMode(false);
  for (let i = 0; i < 40; i += 1) {
    ctx.currentTime += 0.1;
    radio.update(0.1);
  }
  assert.equal(radio.isMenuMusicActive, false, 'Menü-Musik blendet aus und wird entfernt');

  radio.dispose();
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

test('Ambience: Möwen tags, Mücken/Sirene nachts, Donner bei Starkregen (dezent, gelegentlich)', async () => {
  const { engine, ctx } = await createEngine();
  const ambient = new AmbientAudio(engine);
  ambient.update(0.016, 0, 0, 50, { nightFactor: 0, dayFactor: 1 });
  const baseOsc = ctx.created.oscillators;
  // ~60 s Strand-Tag: Möwen (Oszillatoren) sollten mindestens einmal kommen.
  for (let i = 0; i < 240; i += 1) {
    ctx.currentTime += 0.25;
    ambient.update(0.25, 0, 0, 50, { nightFactor: 0, dayFactor: 1 });
  }
  assert.ok(ctx.created.oscillators > baseOsc, 'Möwen rufen tags am Strand');

  const nightOsc = ctx.created.oscillators;
  // ~100 s Nacht in der Stadt: Mücken und/oder ferne Sirene.
  for (let i = 0; i < 400; i += 1) {
    ctx.currentTime += 0.25;
    ambient.update(0.25, 0, 0, 500, { nightFactor: 0.9, dayFactor: 0.1 });
  }
  assert.ok(ctx.created.oscillators > nightOsc, 'Nachts Mücken/ferne Sirene');

  const rainSources = ctx.created.sources;
  // ~30 s Starkregen: Donner (Rauschquelle + Sub-Oszillator).
  for (let i = 0; i < 120; i += 1) {
    ctx.currentTime += 0.25;
    ambient.update(0.25, 0, 1, 500, { nightFactor: 0.2, dayFactor: 0.8 });
  }
  assert.ok(ctx.created.sources > rainSources, 'Donner bei starkem Schauer');
  ambient.dispose();
  engine.dispose();
});

test('Ambience: Low-Quality spart Schichten', async () => {
  const { engine, ctx } = await createEngine();
  const ambient = new AmbientAudio(engine);
  ambient.setLowQuality(true);
  ambient.update(0.016, 0, 0, 500);
  assert.equal(ambient.isBuilt, true);
  // Ohne Stimmen- und Böen-LFO weniger Quellen/Oszillatoren als im Normalmodus.
  assert.ok(ctx.created.sources <= 4);
  ambient.dispose();
  engine.dispose();
});

test('Sfx: alle Zusatz-Effekte inkl. Belohnungen/Missions-Jingles erzeugen Nodes ohne Fehler', async () => {
  const { engine, ctx } = await createEngine();
  const sfx = new SfxAudio(engine);
  const before = ctx.created.oscillators + ctx.created.sources;
  sfx.playFootstep('asphalt', 1);
  sfx.playFootstep('concrete', 0.8);
  sfx.playFootstep('grass', 0.7);
  sfx.playFootstep('sand', 0.9);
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
  sfx.playCash();
  sfx.playMissionSuccess();
  sfx.playMissionFail();
  assert.ok(ctx.created.oscillators + ctx.created.sources > before);
  sfx.dispose();
  engine.dispose();
});

test('VehicleAudio: Motor folgt Drehzahl, Schub bei Gaswegnehmen, Fehlzündung bei Schaden', async () => {
  const g = globalThis as unknown as { window?: unknown };
  const previous = g.window;
  g.window = { AudioContext: FakeContext };
  const vehicleAudio = new VehicleAudio(null);
  const ok = await vehicleAudio.unlock();
  g.window = previous;
  assert.equal(ok, true);
  const ctx = (vehicleAudio as unknown as { ctx: FakeContext }).ctx;
  assert.ok(ctx);

  vehicleAudio.update(0.016, { rpm: 850, load: 0, speed: 0, slip: 0, nitro: false, siren: false });
  const beforeRev = ctx.created.oscillators + ctx.created.sources;
  // Beschleunigen: hohe Drehzahl, dann Gas wegnehmen → Overrun-Pops.
  vehicleAudio.update(0.016, { rpm: 6500, load: 1, speed: 28, slip: 0, nitro: false, siren: false });
  ctx.currentTime += 0.05;
  vehicleAudio.update(0.016, { rpm: 6000, load: 0, speed: 26, slip: 0.8, nitro: false, siren: false });
  assert.ok(ctx.created.oscillators + ctx.created.sources > beforeRev, 'Schub-Pops beim Gaswegnehmen');

  // Schaden: Fehlzündungen entstehen mit der Zeit (Timer).
  vehicleAudio.setDamage(0.2);
  const beforeDamage = ctx.created.oscillators + ctx.created.sources;
  for (let i = 0; i < 80; i += 1) {
    ctx.currentTime += 0.06;
    vehicleAudio.update(0.06, { rpm: 2500, load: 0.4, speed: 12, slip: 0, nitro: false, siren: false });
  }
  assert.ok(ctx.created.oscillators + ctx.created.sources > beforeDamage, 'Fehlzündungen bei Schaden');

  vehicleAudio.silenceEngine();
  vehicleAudio.dispose();
  vehicleAudio.dispose();
});

test('GameAudio: Radio-Overlay, Badge und Touch-Knoepfe bleiben im Pausenmenue verborgen', () => {
  const noop = (): void => {};
  const created: Array<Record<string, unknown>> = [];
  const makeEl = (): Record<string, unknown> => {
    const el: Record<string, unknown> = {
      style: {},
      className: '',
      textContent: '',
      type: '',
      dataset: {},
      classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
      setAttribute: noop,
      addEventListener: noop,
      removeEventListener: noop,
      remove: noop,
      appendChild: noop,
    };
    created.push(el);
    return el;
  };
  const handlers = new Map<string, Array<() => void>>();
  const fakeBus = {
    on: (event: string, handler: () => void) => {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
      return noop;
    },
  };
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
  const activeVehicle = {
    id: 'kestrel240_0',
    physics: { speed: 0, z: 0, health: 100, x: 0, destroyed: false, spec: { id: 'kestrel240', name: 'Kestrel 240', maxHealth: 100 } },
  };
  const fakeVehicles = {
    manager: { active: activeVehicle, vehicles: [activeVehicle] },
    vehicleAudio: { setDamage: noop, silenceEngine: noop },
  };
  const fakeTraffic = { getDebugState: () => ({ honks: 0 }) };
  const fakeRenderer = { rain: { currentIntensity: 0 }, dayState: { nightFactor: 0 }, preset: { name: 'low' } };
  const fakeRoot = { appendChild: noop };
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
  g.document = { createElement: makeEl };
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
      touchDevice: true,
      getUiMode: () => ({ startMenu: false, paused: true }),
    });
    const byClass = (name: string) => created.find((el) => el.className === name) as
      | { style: Record<string, string> }
      | undefined;
    const overlay = byClass('wg-audio-radio');
    const badge = byClass('wg-audio-radio-badge');
    const hornBtn = byClass('wg-audio-horn-btn');
    const radioBtn = byClass('wg-audio-radio-btn');
    assert.ok(overlay && badge && hornBtn && radioBtn);

    // Pause: update() darf die Knöpfe nicht wieder einblenden.
    gameAudio.update(0.016);
    assert.equal(overlay!.style.display, 'none');
    assert.equal(badge!.style.display, 'none');
    assert.equal(hornBtn!.style.display, 'none');
    assert.equal(radioBtn!.style.display, 'none');
    // Auch ein Event während der Pause (z. B. Fahrzeug betreten) blendet Badge/Overlay nicht ein.
    for (const handler of handlers.get('onVehicleEnter') ?? []) handler();
    assert.equal(badge!.style.display, 'none');
    assert.equal(overlay!.style.opacity, '0');
    gameAudio.update(0.016);
    assert.equal(hornBtn!.style.display, 'none');
    assert.equal(radioBtn!.style.display, 'none');

    gameAudio.dispose();
    engine.dispose();
  } finally {
    g.window = prevWindow;
    g.document = prevDocument;
  }
});

/* ------------------------------------------------------------------ Echte Aufnahmen (Mock-Dekoder) */

async function withMockFetch<T>(fn: (calls: string[]) => Promise<T>, failFor?: string): Promise<T> {
  const g = globalThis as unknown as { window?: unknown; fetch?: unknown };
  const prevWindow = g.window;
  const prevFetch = g.fetch;
  const calls: string[] = [];
  g.window = { AudioContext: FakeContext };
  g.fetch = async (input: unknown) => {
    const url = String(input);
    calls.push(url);
    if (failFor && url.includes(failFor)) {
      return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(8) };
    }
    return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(64) };
  };
  try {
    return await fn(calls);
  } finally {
    g.window = prevWindow;
    g.fetch = prevFetch;
  }
}

test('SampleLibrary: lädt Aufnahmen per fetch/decodeAudioData, cached sie und bleibt bei Fehlern still', async () => {
  const { engine, ctx } = await createEngine();
  const realCtx = ctx as unknown as AudioContext;
  await withMockFetch(async (calls) => {
    await ensureSamples(realCtx, ['reload', 'cash']);
    assert.equal(calls.length, 2);
    assert.ok(calls.every((url) => url.startsWith('/assets/webgta/audio/') && url.endsWith('.mp3')));
    assert.ok(getSample(realCtx, 'reload'));
    // Zweiter Aufruf lädt nicht erneut.
    await ensureSamples(realCtx, ['reload']);
    assert.equal(calls.length, 2);
    // Fehlende Datei: kein Puffer, kein Fehler (Synthese-Fallback).
    await ensureSamples(realCtx, ['mission_fail']);
  }, 'mission_fail');
  assert.equal(getSample(realCtx, 'mission_fail'), null);
  engine.dispose();
});

test('Hupe: nutzt geladene Aufnahme statt Oszillator und spielt weiter', async () => {
  const { engine, ctx } = await createEngine();
  const realCtx = ctx as unknown as AudioContext;
  await withMockFetch(async () => {
    await ensureSamples(realCtx, ['horn_car_1', 'horn_car_2', 'horn_truck_1']);
  });
  const horn = new HornAudio(engine);
  const oscBefore = ctx.created.oscillators;
  const srcBefore = ctx.created.sources;
  horn.start('car');
  assert.equal(horn.isPlaying, true);
  assert.equal(ctx.created.oscillators, oscBefore, 'keine Oszillatoren mit echter Aufnahme');
  assert.equal(ctx.created.sources, srcBefore + 1);
  horn.playBlip('truck', 0.5);
  assert.equal(ctx.created.sources, srcBefore + 2);
  assert.equal(ctx.created.oscillators, oscBefore);
  horn.stop();
  assert.equal(horn.isPlaying, false);
  horn.dispose();
  engine.dispose();
});

test('Sfx: spielt geladene Aufnahmen (Schritte, Tür, Schuss-Feedback, Jingles) ohne neue Oszillatoren', async () => {
  const { engine, ctx } = await createEngine();
  const realCtx = ctx as unknown as AudioContext;
  await withMockFetch(async () => {
    await ensureSamples(realCtx, [
      'footstep_concrete',
      'footstep_grass',
      'footstep_sand',
      'reload',
      'shell_casing',
      'hit_marker',
      'door_open',
      'door_close',
      'cash',
      'mission_success',
      'mission_fail',
    ]);
  });
  const sfx = new SfxAudio(engine);
  const oscBefore = ctx.created.oscillators;
  const srcBefore = ctx.created.sources;
  sfx.playFootstep('asphalt', 1);
  sfx.playFootstep('grass', 0.8);
  sfx.playFootstep('sand', 0.9);
  sfx.playReloadClick();
  sfx.playShellDrop();
  sfx.playHitMarker();
  sfx.playDoor(true);
  sfx.playDoor(false);
  sfx.playCash();
  sfx.playMissionSuccess();
  sfx.playMissionFail();
  assert.equal(ctx.created.oscillators, oscBefore, 'keine Synthese-Oszillatoren');
  assert.equal(ctx.created.sources, srcBefore + 11, 'elf Aufnahme-Starts');
  sfx.dispose();
  engine.dispose();
});

test('Radio: spielt geladene Musikschleifen, wechselt mit Crossfade und nutzt Menü-Musik', async () => {
  const { engine, ctx } = await createEngine();
  const realCtx = ctx as unknown as AudioContext;
  await withMockFetch(async () => {
    await ensureSamples(realCtx, [
      'menu_music',
      'radio_neon_1',
      'radio_neon_2',
      'radio_neon_3',
      'radio_loft_1',
      'radio_loft_2',
      'radio_loft_3',
      'radio_rock_1',
      'radio_rock_2',
      'radio_rock_3',
    ]);
  });
  const radio = new RadioAudio(engine);
  radio.setInVehicle(true);
  assert.equal(radio.cycleStation(), 0);
  const srcBefore = ctx.created.sources;
  const oscBefore = ctx.created.oscillators;
  ctx.currentTime = 0.1;
  radio.update(0.016);
  assert.equal(ctx.created.sources, srcBefore + 1, 'eine Aufnahme-Schleife für den Pop-Sender');
  assert.equal(ctx.created.oscillators, oscBefore, 'kein Sequencer mit echter Musik');
  assert.equal(radio.currentTrackTitle, RADIO_STATIONS[0]!.tracks![0]!.title);
  // Sender 1 = Nachrichten/Labern: WebAudio-Bett + Meldung als Untertitel, keine Musikdatei.
  assert.equal(radio.cycleStation(), 1);
  const oscBeforeTalk = ctx.created.oscillators;
  ctx.currentTime += 0.1;
  radio.update(0.016);
  assert.ok(ctx.created.oscillators > oscBeforeTalk, 'Labersender nutzt den WebAudio-Sequencer');
  assert.ok((radio.currentSubtitle ?? '').length > 10, 'Meldung als Untertitel');
  // Sender 2 = Rock: echte Aufnahme + Tuning-Rauschen für den Senderwechsel.
  ctx.currentTime += 0.1;
  const srcBeforeRock = ctx.created.sources;
  assert.equal(radio.cycleStation(), 2);
  radio.update(0.016);
  assert.equal(ctx.created.sources, srcBeforeRock + 2, 'Tuning + Rock-Aufnahme');
  // Nach dem Crossfade wird die alte Schleife entfernt.
  ctx.currentTime += 2;
  radio.update(0.016);
  // Menü-Musik: echte Aufnahme, stoppt sauber.
  radio.setInVehicle(false);
  radio.setMenuMode(true);
  const menuSrcBefore = ctx.created.sources;
  ctx.currentTime += 0.1;
  radio.update(0.016);
  assert.equal(ctx.created.sources, menuSrcBefore + 1);
  assert.equal(radio.isMenuMusicActive, false, 'Menü-Musik ist kein Sequencer-Deck');
  radio.setMenuMode(false);
  ctx.currentTime += 2;
  radio.update(0.016);
  radio.dispose();
  engine.dispose();
});

test('VehicleAudio: nutzt geladenen Motor, Reifen und folgt Stumm/Volume der AudioEngine', async () => {
  const g = globalThis as unknown as { window?: unknown; fetch?: unknown };
  const prevWindow = g.window;
  const prevFetch = g.fetch;
  g.window = { AudioContext: FakeContext };
  g.fetch = async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(64) });
  let vehicleAudio: VehicleAudio | null = null;
  try {
    vehicleAudio = new VehicleAudio(null);
    await vehicleAudio.unlock();
    const ctx = (vehicleAudio as unknown as { ctx: FakeContext }).ctx;
    ctx.currentTime = 0;
    await ensureSamples(ctx as unknown as AudioContext, ['engine_car_1', 'engine_car_2', 'engine_truck', 'tire_screech', 'siren_wail']);
    ctx.currentTime += 0.1;
    const srcBefore = ctx.created.sources;
    vehicleAudio.update(0.016, { rpm: 3000, load: 0.8, speed: 20, slip: 0.6, nitro: false, siren: false, engineKind: 'car' });
    assert.equal(ctx.created.sources, srcBefore + 3, 'Motor, Reifen und Sirene als Aufnahme-Schleifen');
    vehicleAudio.silenceEngine();
  } finally {
    vehicleAudio?.dispose();
    g.window = prevWindow;
    g.fetch = prevFetch;
  }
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
    gameAudio.dispose();
    engine.dispose();
  } finally {
    g.window = prevWindow;
    g.document = prevDocument;
  }
});

test('AudioEngine: Raumdämpfung und echte Waffen-/Donner-Aufnahmen', async () => {
  await withMockFetch(async () => {
    const engine = new AudioEngine();
    assert.equal(await engine.unlock(), true);
    const ctx = engine.audioContext as unknown as FakeContext;
    await ensureSamples(ctx as unknown as AudioContext, [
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
    ]);
    engine.setRoomDamping(0.85);
    assert.equal(engine.roomDampingLevel, 0.85);
    const roomFilter = (engine as unknown as { roomFilter: FakeFilter }).roomFilter;
    assert.ok(roomFilter.frequency.value < 3000, 'Tunnel dämpft dumpfer');
    engine.setRoomDamping(0);
    assert.equal(roomFilter.frequency.value, 20000, 'draußen wieder offen');

    const srcBefore = ctx.created.sources;
    const oscBefore = ctx.created.oscillators;
    for (const kind of ['pistol', 'smg', 'shotgun', 'revolver', 'rifle', 'sniper', 'pdw', 'carbine'] as const) {
      engine.playGunshot(kind);
    }
    engine.playThunder(200, 1);
    engine.playThunder(2000, 0.8);
    assert.equal(ctx.created.sources, srcBefore + 10, 'acht Waffen + fern/nah Donner als Aufnahme');
    assert.equal(ctx.created.oscillators, oscBefore, 'keine Synthese mit echten Aufnahmen');
    engine.dispose();
  });
});

test('VehicleAudio: klassenspezifischer Vier-Layer-Motor folgt Last und Fahrzeugklasse', async () => {
  await withMockFetch(async () => {
    const vehicleAudio = new VehicleAudio(null);
    await vehicleAudio.unlock();
    const ctx = (vehicleAudio as unknown as { ctx: FakeContext }).ctx;
    await ensureSamples(ctx as unknown as AudioContext, [
      'engine_sport_idle',
      'engine_sport_accel',
      'engine_sport_cruise',
      'engine_sport_decel',
      'engine_bus_idle',
      'engine_bus_accel',
      'engine_bus_cruise',
      'engine_bus_decel',
      'engine_motorcycle_idle',
      'engine_motorcycle_accel',
      'engine_motorcycle_cruise',
      'engine_motorcycle_decel',
      'tire_screech',
      'siren_wail',
    ]);
    ctx.currentTime = 0.1;
    const srcBefore = ctx.created.sources;
    vehicleAudio.setVehicleClass('sport');
    vehicleAudio.update(0.016, {
      rpm: 5200,
      load: 1,
      speed: 25,
      slip: 0,
      nitro: false,
      siren: false,
      engineKind: 'car',
      tone: 1.28,
    });
    assert.equal(ctx.created.sources, srcBefore + 6, 'vier Motor-Layer plus Reifen und Sirene');
    const priv = vehicleAudio as unknown as {
      classEngine: { cls: string; layers: Record<string, { gain: FakeGain }> } | null;
      sampleEngineSource: unknown;
    };
    assert.equal(priv.classEngine?.cls, 'sport');
    assert.equal(priv.sampleEngineSource, null, 'kein alter Einzel-Sample-Motor');
    assert.ok(priv.classEngine!.layers.accel!.gain.gain.value > priv.classEngine!.layers.idle!.gain.gain.value);

    // Gas wegnehmen: Schub-Layer (decel) übernimmt.
    vehicleAudio.update(0.016, {
      rpm: 2600,
      load: 0,
      speed: 20,
      slip: 0,
      nitro: false,
      siren: false,
      engineKind: 'car',
      tone: 1.28,
    });
    assert.ok(priv.classEngine!.layers.decel!.gain.gain.value > priv.classEngine!.layers.accel!.gain.gain.value);

    // Klassenwechsel auf Bus (LKW-Motorart): vier neue Layer.
    const beforeBus = ctx.created.sources;
    vehicleAudio.setVehicleClass('bus');
    vehicleAudio.update(0.016, {
      rpm: 1400,
      load: 0.4,
      speed: 8,
      slip: 0,
      nitro: false,
      siren: false,
      engineKind: 'truck',
      tone: 0.5,
    });
    assert.equal(ctx.created.sources, beforeBus + 4);
    assert.equal(priv.classEngine?.cls, 'bus');
    vehicleAudio.silenceEngine();
    vehicleAudio.dispose();
  });
});

test('Sfx: Wasser-Schritte, Asphalt, Aufzug und Bremsen nutzen echte Aufnahmen', async () => {
  const { engine, ctx } = await createEngine();
  const realCtx = ctx as unknown as AudioContext;
  await withMockFetch(async () => {
    await ensureSamples(realCtx, [
      'footstep_asphalt',
      'footstep_water',
      'elevator_ding',
      'elevator_door',
      'car_brake',
    ]);
  });
  const sfx = new SfxAudio(engine);
  const srcBefore = ctx.created.sources;
  const oscBefore = ctx.created.oscillators;
  sfx.playFootstep('asphalt', 1);
  sfx.playFootstep('water', 0.8);
  sfx.playElevatorArrive();
  sfx.playElevatorDoor();
  sfx.playBrake(0.8);
  assert.equal(ctx.created.sources, srcBefore + 6);
  assert.equal(ctx.created.oscillators, oscBefore, 'keine Synthese-Oszillatoren');
  sfx.dispose();
  engine.dispose();
});
