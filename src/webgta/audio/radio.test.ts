import assert from 'node:assert/strict';
import test from 'node:test';
import { AudioEngine } from '../core/AudioEngine';
import { SaveManager, type StorageLike } from '../save/SaveManager';
import { ensureSamples } from './SampleLibrary';
import {
  RADIO_STATIONS,
  RadioAudio,
  TALK_ITEM_SECONDS,
  isTalkStation,
  nextRadioStation,
} from './RadioAudio';
import {
  NEWS_ITEMS,
  pickNewsItem,
  radioTargetLevel,
  radioWantedFactor,
  weatherNewsText,
} from './radioNews';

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
  start(): void {}
  stop(): void {}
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
  constructor(private readonly log: FakeBufferSource[]) {
    super();
  }
  start(): void {
    this.started = true;
    this.log.push(this);
  }
  stop(): void {}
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
  sources: FakeBufferSource[] = [];
  createGain(): FakeGain {
    return new FakeGain();
  }
  createOscillator(): FakeOscillator {
    return new FakeOscillator();
  }
  createBiquadFilter(): FakeFilter {
    return new FakeFilter();
  }
  createBufferSource(): FakeBufferSource {
    return new FakeBufferSource(this.sources);
  }
  createWaveShaper(): FakeWaveShaper {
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
  ): Promise<AudioBuffer> {
    const buffer = {
      duration: 12,
      length: 12 * this.sampleRate,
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

async function loadRadioSamples(ctx: FakeContext): Promise<void> {
  const g = globalThis as unknown as { window?: unknown; fetch?: unknown };
  const prevWindow = g.window;
  const prevFetch = g.fetch;
  g.window = { AudioContext: FakeContext };
  g.fetch = async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(64) });
  try {
    await ensureSamples(ctx as unknown as AudioContext, [
      'radio_neon_1',
      'radio_neon_2',
      'radio_neon_3',
      'radio_rock_1',
      'radio_rock_2',
      'radio_rock_3',
    ]);
  } finally {
    g.window = prevWindow;
    g.fetch = prevFetch;
  }
}

class MemoryStorage implements StorageLike {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

/* ------------------------------------------------------------------ Senderwechsel */

test('Radio: drei fiktive Sender (Pop, Rock, Nachrichten) mit 2–3 Stücken und klarer Reihenfolge', () => {
  assert.equal(RADIO_STATIONS.length, 3);
  assert.equal(nextRadioStation(-1), 0);
  assert.equal(nextRadioStation(0), 1);
  assert.equal(nextRadioStation(1), 2);
  assert.equal(nextRadioStation(2), -1);
  assert.deepEqual(
    RADIO_STATIONS.map((s) => s.kind),
    ['music', 'talk', 'music'],
  );
  assert.ok(RADIO_STATIONS.some((s) => s.name.includes('Pop') || s.tagline.includes('Pop')), 'Pop-Sender');
  assert.ok(RADIO_STATIONS.some((s) => s.tagline.includes('Rock')), 'Rock-Sender');
  const talk = RADIO_STATIONS.find((s) => isTalkStation(s));
  assert.ok(talk, 'Nachrichten-/Labersender');
  assert.ok(talk!.tagline.includes('Nachrichten'));
  for (const station of RADIO_STATIONS) {
    const tracks = station.tracks ?? [];
    assert.ok(tracks.length >= 2 && tracks.length <= 3, `${station.name}: 2–3 Stücke`);
    assert.equal(new Set(tracks.map((t) => t.id)).size, tracks.length, 'eindeutige Titel');
    for (const track of tracks) assert.ok(track.title.length > 0);
  }
});

/* ------------------------------------------------------------------ Titelablauf */

test('Radio: Titel eines Senders wechseln nach dem Ende und beginnen danach von vorn', async () => {
  const { engine, ctx } = await createEngine();
  await loadRadioSamples(ctx);
  const radio = new RadioAudio(engine);
  radio.setInVehicle(true);
  assert.equal(radio.cycleStation(), 0);
  ctx.currentTime = 0.1;
  radio.update(0.016);
  const neon = RADIO_STATIONS[0]!;
  const titles = neon.tracks!.map((t) => t.title);
  assert.equal(radio.currentTrackTitle, titles[0]);
  // Titel-Aufnahmen erkennen: kein Loop (Tuning-Rauschen loopt dagegen).
  const musicSources = () => ctx.sources.filter((s) => s.started && s.loop === false);
  assert.equal(musicSources().length, 1, 'erster Titel als Aufnahme');
  for (let i = 1; i < titles.length; i += 1) {
    ctx.currentTime += 0.2;
    musicSources()[musicSources().length - 1]!.onended?.();
    radio.update(0.016);
    assert.equal(radio.currentTrackTitle, titles[i], `Titel ${i + 1} nach Titelende`);
  }
  // Nach dem letzten Titel: wieder der erste.
  ctx.currentTime += 0.2;
  musicSources()[musicSources().length - 1]!.onended?.();
  radio.update(0.016);
  assert.equal(radio.currentTrackTitle, titles[0], 'nach 3 Titeln von vorn');
  // Rock-Sender hat eigene Titel.
  const musicBeforeRock = musicSources().length;
  assert.equal(radio.setStation(2), 2);
  ctx.currentTime += 0.1;
  radio.update(0.016);
  assert.equal(radio.currentTrackTitle, RADIO_STATIONS[2]!.tracks![0]!.title);
  assert.equal(musicSources().length, musicBeforeRock + 1, 'Rock-Aufnahme startet');
  radio.dispose();
  engine.dispose();
});

/* ------------------------------------------------------------------ Nachrichtenauswahl */

test('Radio-Nachrichten: Meldungen wechseln ohne Wiederholung, Wetter folgt der Lage', () => {
  const topics = new Set<string>();
  let previous = '';
  const seen = new Set<string>();
  for (let step = 0; step < NEWS_ITEMS.length * 2; step += 1) {
    const item = pickNewsItem(step, { weatherKind: 'rain' });
    assert.notEqual(item.id, previous, 'keine Meldung doppelt hintereinander');
    assert.ok(item.headline.length > 0 && item.text.length > 10);
    previous = item.id;
    topics.add(item.topic);
    seen.add(item.id);
  }
  assert.equal(seen.size, NEWS_ITEMS.length, 'alle Meldungen kommen im Umlauf vor');
  assert.ok(topics.has('weather'), 'Wetter von heute');
  assert.ok(topics.has('accident'), 'Unfall auf der Kronenallee');
  assert.ok(topics.has('heist'), 'Heist in der Altstadt');
  assert.ok(topics.has('race'), 'Rennen am Hafen');
  const accident = NEWS_ITEMS.find((n) => n.topic === 'accident')!;
  assert.ok(accident.headline.includes('Kronenallee'));
  const heist = NEWS_ITEMS.find((n) => n.topic === 'heist')!;
  assert.ok(heist.headline.includes('Altstadt'));
  const race = NEWS_ITEMS.find((n) => n.topic === 'race')!;
  assert.ok(race.headline.includes('Hafen'));

  // Wettertext passt sich der Wetterlage an.
  const rainy = pickNewsItem(0, { weatherKind: 'rain' });
  const snowy = pickNewsItem(0, { weatherKind: 'snow' });
  assert.equal(rainy.topic, 'weather');
  assert.ok(rainy.text.includes('regnet'));
  assert.ok(snowy.text.includes('schneit'));
  assert.notEqual(weatherNewsText('rain'), weatherNewsText('clear'));
  assert.ok(weatherNewsText('fog').includes('Nebel'));
});

test('Radio-Nachrichten: Labersender zeigt Untertitel, wechselt Meldungen und nutzt Sprachausgabe wenn vorhanden', async () => {
  const { engine, ctx } = await createEngine();
  const spoken: string[] = [];
  let cancels = 0;
  const g = globalThis as unknown as {
    speechSynthesis?: unknown;
    SpeechSynthesisUtterance?: unknown;
  };
  const prevSynth = g.speechSynthesis;
  const prevUtter = g.SpeechSynthesisUtterance;
  class FakeUtterance {
    lang = '';
    rate = 1;
    pitch = 1;
    volume = 1;
    constructor(public text: string) {}
  }
  g.speechSynthesis = {
    speak: (u: { text: string }) => spoken.push(u.text),
    cancel: () => {
      cancels += 1;
    },
  };
  g.SpeechSynthesisUtterance = FakeUtterance;
  try {
    const radio = new RadioAudio(engine);
    radio.setInVehicle(true);
    radio.setWeatherKind('rain');
    assert.equal(radio.setStation(1), 1);
    assert.ok(isTalkStation(RADIO_STATIONS[1]));
    ctx.currentTime = 0.1;
    radio.update(0.016);
    const firstSub = radio.currentSubtitle ?? '';
    assert.ok(firstSub.includes('regnet'), 'Untertitel zeigt Wetter von heute');
    assert.equal(radio.currentTrackTitle, pickNewsItem(0, { weatherKind: 'rain' }).headline);
    assert.equal(spoken[0], firstSub, 'Ansage spricht den Untertitel');
    // Nach Ablauf der Meldungsdauer kommt die nächste Meldung.
    radio.update(TALK_ITEM_SECONDS + 0.1);
    const secondSub = radio.currentSubtitle ?? '';
    assert.ok(secondSub.length > 10);
    assert.notEqual(secondSub, firstSub, 'nächste Meldung im Labersender');
    assert.notEqual(radio.currentTrackTitle, firstSub);
    // Aussteigen: Radio aus, Untertitel weg, Ansage abgebrochen.
    const cancelsBefore = cancels;
    radio.setInVehicle(false);
    radio.update(0.016);
    assert.equal(radio.currentSubtitle, null, 'kein Untertitel beim Aussteigen');
    assert.ok(cancels > cancelsBefore, 'Sprachausgabe abgebrochen');
    radio.dispose();
    engine.dispose();
  } finally {
    g.speechSynthesis = prevSynth;
    g.SpeechSynthesisUtterance = prevUtter;
  }
});

/* ------------------------------------------------------------------ Lautstärke / Fahndung */

test('Radio-Lautstärke: getrennt von Effekten, aus beim Aussteigen, bei Fahndung leiser bzw. aus', async () => {
  const { engine, ctx } = await createEngine();
  engine.setMixLevels({ sfx: 0.8, radio: 0.25, ambience: 0.5, music: 0.4, voice: 0.7 });
  assert.equal(engine.musicBusNode?.gain.value, 0.25, 'Radio-Bus hat eigene Lautstärke');
  assert.equal(engine.sfxBusNode?.gain.value, 0.8, 'Effekt-Bus bleibt unabhängig');

  assert.equal(radioWantedFactor(0), 1);
  assert.ok(radioWantedFactor(1) < 1 && radioWantedFactor(1) > 0, '1 Stern leiser');
  assert.ok(radioWantedFactor(2) < radioWantedFactor(0));
  assert.equal(radioWantedFactor(3), 0, 'ab 3 Sternen aus');
  assert.equal(radioWantedFactor(5), 0);
  assert.equal(radioTargetLevel({ inVehicle: false, muted: false, paused: false, wantedLevel: 0 }), 0);
  assert.equal(radioTargetLevel({ inVehicle: true, muted: true, paused: false, wantedLevel: 0 }), 0);
  assert.equal(radioTargetLevel({ inVehicle: true, muted: false, paused: false, wantedLevel: 0 }), 1);
  assert.ok(radioTargetLevel({ inVehicle: true, muted: false, paused: false, wantedLevel: 2 }) < 0.5);
  assert.equal(radioTargetLevel({ inVehicle: true, muted: false, paused: false, wantedLevel: 3 }), 0);

  const radio = new RadioAudio(engine);
  radio.setInVehicle(true);
  assert.equal(radio.cycleStation(), 0);
  ctx.currentTime = 0.1;
  radio.update(0.016);
  const gain = () =>
    (radio as unknown as { radioGain: { gain: FakeParam } }).radioGain.gain.value;
  assert.equal(gain(), 1, 'volle Radiolautstärke ohne Fahndung');
  radio.setWantedLevel(2);
  ctx.currentTime += 0.1;
  radio.update(0.016);
  assert.ok(gain() > 0 && gain() < 0.5, 'bei 1–2 Sternen leiser');
  radio.setWantedLevel(4);
  ctx.currentTime += 0.1;
  const before = ctx.sources.length;
  radio.update(0.016);
  assert.equal(gain(), 0, 'ab 3 Sternen aus');
  assert.equal(ctx.sources.length, before, 'keine neuen Klänge bei Fahndung');
  radio.setWantedLevel(0);
  ctx.currentTime += 0.1;
  radio.update(0.016);
  assert.equal(gain(), 1, 'nach Fahndung wieder volle Lautstärke');
  radio.setInVehicle(false);
  ctx.currentTime += 0.1;
  radio.update(0.016);
  assert.equal(gain(), 0, 'Aussteigen schaltet das Radio aus');
  radio.dispose();
  engine.dispose();
});

/* ------------------------------------------------------------------ Save */

test('Radio-Save: Radiosender, Stumm und Radio-Lautstärke bleiben erhalten und werden bereinigt', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.state.settings.radioVolume, 0.6);
  assert.deepEqual(manager.state.phone.radio, { stationIndex: -1, muted: false });

  manager.updateSettings({ radioVolume: 0.3, sfxVolume: 0.9 });
  manager.updatePhone({ radio: { stationIndex: 2, muted: true } });
  manager.save('manual');

  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.settings.radioVolume, 0.3);
  assert.equal(reloaded.state.settings.sfxVolume, 0.9);
  assert.deepEqual(reloaded.state.phone.radio, { stationIndex: 2, muted: true });

  // Ungültige Sender werden auf „aus“ gesetzt, Lautstärke begrenzt.
  reloaded.updatePhone({ radio: { stationIndex: 99, muted: false } });
  assert.equal(reloaded.state.phone.radio.stationIndex, -1);
  reloaded.updateSettings({ radioVolume: 5, sfxVolume: -1 });
  assert.equal(reloaded.state.settings.radioVolume, 1);
  assert.equal(reloaded.state.settings.sfxVolume, 0);
  // Alte Stände ohne Radio-Felder laden mit Standardwerten.
  storage.setItem('nebelhafen.save.v1', JSON.stringify({ version: 2, settings: { volume: 0.4 } }));
  const old = new SaveManager({ storage, browserTimer: false });
  assert.equal(old.state.settings.radioVolume, 0.6);
  assert.deepEqual(old.state.phone.radio, { stationIndex: -1, muted: false });
});
