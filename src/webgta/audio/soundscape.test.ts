import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  SAVE_KEY,
  SaveManager,
  createDefaultSave,
  sanitizeSave,
  type StorageLike,
} from '../save/SaveManager.ts';
import { SAMPLE_NAMES } from './SampleLibrary.ts';
import {
  DEFAULT_SOUND_SETTINGS,
  placeAt,
  sanitizeSoundSettings,
  selectAmbientPlan,
  selectMusicMood,
  sirenProximity,
  spatialAudio,
} from './soundscape.ts';
import { WEBGTA_VERSION } from '../ui/content.ts';

const ROOT = process.cwd();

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

const BASE = {
  hours: 12,
  nightFactor: 0,
  rain: 0,
  lowQuality: false,
  musicEnabled: true,
};

/* ------------------------------------------------------------------ Ort */

test('Ort: Gebäude, Hafen, Lagune, Kiez, Markt, ruhige Gegend, Innenstadt', () => {
  assert.equal(placeAt(0, 0, 'workshop'), 'workshop');
  assert.equal(placeAt(0, 0, 'cafe'), 'cafe');
  assert.equal(placeAt(0, 0, 'harborBar'), 'bar');
  assert.equal(placeAt(0, 0, 'shop247'), 'store');
  assert.equal(placeAt(0, 0, 'foodStand'), 'store');
  assert.equal(placeAt(0, 0, 'weaponShop'), 'shop');
  assert.equal(placeAt(0, 0, 'lobby'), 'lobby');
  assert.equal(placeAt(0, 0, null, true), 'safehouse');

  assert.equal(placeAt(-240, 700), 'harbor');
  assert.equal(placeAt(280, 655), 'lagoon');
  assert.equal(placeAt(-200, 648), 'kiez');
  assert.equal(placeAt(-200, 620), 'kiez');
  assert.equal(placeAt(20, 10), 'market');
  assert.equal(placeAt(400, -200), 'quiet');
  assert.equal(placeAt(280, -280), 'quiet');
  assert.equal(placeAt(-200, -200), 'downtown');
  assert.equal(placeAt(-360, 260), 'industrial');
  assert.equal(placeAt(9.2, -88), 'downtown');
});

test('Ambience-Auswahl: Ort und Gebäude liefern die richtigen Klänge', () => {
  const harbor = selectAmbientPlan({ ...BASE, x: -240, z: 700 });
  assert.equal(harbor.place, 'harbor');
  assert.ok(harbor.layers.includes('harbor_crane'));
  assert.ok(harbor.layers.includes('harbor_water'));
  assert.ok(harbor.layers.includes('seagulls'));

  const lagoon = selectAmbientPlan({ ...BASE, x: 280, z: 655 });
  assert.equal(lagoon.place, 'lagoon');
  assert.ok(lagoon.layers.includes('lagoon_waves'));
  assert.ok(lagoon.layers.includes('sea'));

  const kiez = selectAmbientPlan({ ...BASE, x: -200, z: 648 });
  assert.equal(kiez.place, 'kiez');
  assert.ok(kiez.layers.includes('pub_music'));
  assert.ok(kiez.layers.includes('voices'));
  assert.ok(kiez.layers.includes('laughs'));

  const market = selectAmbientPlan({ ...BASE, x: 15, z: 8 });
  assert.equal(market.place, 'market');
  assert.ok(market.layers.includes('market'));
  assert.ok(market.layers.includes('checkout'));

  const construction = selectAmbientPlan({ ...BASE, x: -360, z: 260 });
  assert.equal(construction.place, 'industrial');
  assert.ok(construction.layers.includes('construction'));
  assert.ok(construction.layers.includes('subway'));

  const downtown = selectAmbientPlan({ ...BASE, x: -200, z: -200 });
  assert.ok(downtown.layers.includes('subway'));
  assert.ok(downtown.layers.includes('aircraft'));
  assert.ok(downtown.layers.includes('city_crowd'), 'Menschenmenge in der City');

  const quiet = selectAmbientPlan({ ...BASE, x: 400, z: -200 });
  assert.equal(quiet.place, 'quiet');
  assert.ok(quiet.layers.includes('quiet_air'));
  assert.ok(quiet.layers.includes('park_birds'), 'Vögel im Park');
  assert.ok(!quiet.layers.includes('city_crowd'), 'Seitenstraßen ruhiger ohne Menge');
  assert.ok(!quiet.layers.includes('construction'));
  assert.ok(quiet.voiceDensity < downtown.voiceDensity);

  const lake = selectAmbientPlan({ ...BASE, x: -1250, z: -250 });
  assert.equal(lake.place, 'land');
  assert.ok(lake.layers.includes('lake_water'), 'Wasser am Kiefernsee');
  assert.ok(lake.layers.includes('park_birds'));

  const bar = selectAmbientPlan({ ...BASE, x: 0, z: 0, interior: 'harborBar' });
  assert.equal(bar.place, 'bar');
  assert.ok(bar.layers.includes('pub_music'));
  assert.ok(bar.layers.includes('bar_crowd'));
  assert.ok(!bar.layers.includes('city_day'), 'drinnen keine Stadt-Ambience');

  const workshop = selectAmbientPlan({ ...BASE, x: 0, z: 0, interior: 'workshop' });
  assert.equal(workshop.place, 'workshop');
  assert.ok(workshop.layers.includes('workshop_motor'));
  assert.ok(workshop.layers.includes('tool_screw'));
  assert.ok(workshop.layers.includes('tool_impact'));

  const cafe = selectAmbientPlan({ ...BASE, x: 0, z: 0, interior: 'cafe' });
  assert.ok(cafe.layers.includes('cafe_murmur'));
  assert.ok(cafe.layers.includes('cafe_cups'));

  const store = selectAmbientPlan({ ...BASE, x: 0, z: 0, interior: 'shop247' });
  assert.ok(store.layers.includes('store_hum'));
  assert.ok(store.layers.includes('checkout'));
});

test('Tageszeit und Regen ändern die Ambience', () => {
  const day = selectAmbientPlan({ ...BASE, x: 9.2, z: -88, hours: 12, nightFactor: 0 });
  assert.ok(day.layers.includes('city_day'));
  assert.ok(!day.layers.includes('city_night'));

  const night = selectAmbientPlan({ ...BASE, x: 9.2, z: -88, hours: 23, nightFactor: 0.9 });
  assert.ok(night.layers.includes('city_night'));
  assert.ok(!night.layers.includes('city_day'));
  assert.ok(night.voiceDensity < day.voiceDensity, 'nachts ruhiger');

  const rain = selectAmbientPlan({ ...BASE, x: 9.2, z: -88, rain: 0.4 });
  assert.ok(rain.layers.includes('rain'));
  assert.ok(!rain.layers.includes('thunder'));

  const storm = selectAmbientPlan({ ...BASE, x: 9.2, z: -88, rain: 0.9 });
  assert.ok(storm.layers.includes('rain'));
  assert.ok(storm.layers.includes('thunder'));
  assert.ok(storm.voiceDensity < day.voiceDensity, 'bei Sturm weniger Stimmen');
});

test('Musik: Tag, Nacht, Kiez, ruhige Gegend und abschaltbar', () => {
  assert.equal(selectMusicMood('downtown', 12, 0, true), 'day');
  assert.equal(selectMusicMood('downtown', 23, 0.9, true), 'night');
  assert.equal(selectMusicMood('downtown', 21, 0, true), 'night');
  assert.equal(selectMusicMood('kiez', 12, 0, true), 'kiez');
  assert.equal(selectMusicMood('bar', 12, 0, true), 'kiez');
  assert.equal(selectMusicMood('quiet', 12, 0, true), 'quiet');
  assert.equal(selectMusicMood('safehouse', 12, 0, true), 'quiet');
  assert.equal(selectMusicMood('lagoon', 12, 0, true), 'quiet');
  assert.equal(selectMusicMood('downtown', 12, 0, false), null);
  assert.equal(selectMusicMood('kiez', 23, 1, false), null);

  const off = selectAmbientPlan({ ...BASE, x: -200, z: 648, musicEnabled: false });
  assert.equal(off.music, null);
  const on = selectAmbientPlan({ ...BASE, x: -200, z: 648, musicEnabled: true });
  assert.equal(on.music, 'kiez');
  const interior = selectAmbientPlan({ ...BASE, x: 0, z: 0, interior: 'workshop' });
  assert.equal(interior.music, null, 'Werkstatt hat eigene Geräusche statt Musik');
});

test('Niedrige Grafik: weniger gleichzeitige Ambient-Sounds, Ort bleibt erhalten', () => {
  const normal = selectAmbientPlan({ ...BASE, x: -240, z: 700 });
  const low = selectAmbientPlan({ ...BASE, x: -240, z: 700, lowQuality: true });
  assert.ok(normal.layers.length > low.layers.length);
  assert.ok(low.layers.length <= 4, `low hat ${low.layers.length} Layer`);
  assert.equal(low.layers[0], 'harbor_crane');
  assert.equal(low.place, 'harbor');
});

/* ------------------------------------------------------------------ Raumklang */

test('3D-Raumsound: Distanz senkt Lautstärke, Seite bestimmt Panorama', () => {
  // Blick nach +Z (yaw 0): rechts ist +X.
  const right = spatialAudio(15, 0, 0, 0, 0, 60);
  const left = spatialAudio(-15, 0, 0, 0, 0, 60);
  const near = spatialAudio(10, 0, 0, 0, 0, 60);
  const far = spatialAudio(45, 0, 0, 0, 0, 60);
  assert.ok(right.pan > 0.5, `rechts pan=${right.pan}`);
  assert.ok(left.pan < -0.5, `links pan=${left.pan}`);
  assert.ok(near.gain > far.gain);
  assert.ok(far.gain > 0);
  assert.equal(spatialAudio(80, 0, 0, 0, 0, 60).gain, 0);

  // Blick nach +X (yaw π/2): rechts ist -Z, +Z liegt links.
  const turned = spatialAudio(0, 15, 0, 0, Math.PI / 2, 60);
  assert.ok(turned.pan < -0.5, `gedreht pan=${turned.pan}`);

  // Sirene: näher = lauter.
  assert.ok(sirenProximity(20) > sirenProximity(120));
  assert.equal(sirenProximity(500), 0);
  assert.ok(sirenProximity(0) <= 1);
});

/* ------------------------------------------------------------------ Einstellungen */

test('Sound-Einstellungen: Standard, Grenzen und ungültige Werte', () => {
  assert.deepEqual(sanitizeSoundSettings(undefined), DEFAULT_SOUND_SETTINGS);
  assert.deepEqual(sanitizeSoundSettings({}), DEFAULT_SOUND_SETTINGS);
  const clamped = sanitizeSoundSettings({
    sfxVolume: 2,
    ambienceVolume: -1,
    musicVolume: 0.2,
    radioVolume: 'laut',
    voiceVolume: 0.35,
    musicEnabled: false,
  });
  assert.equal(clamped.sfxVolume, 1);
  assert.equal(clamped.ambienceVolume, 0);
  assert.equal(clamped.musicVolume, 0.2);
  assert.equal(clamped.radioVolume, DEFAULT_SOUND_SETTINGS.radioVolume);
  assert.equal(clamped.voiceVolume, 0.35);
  assert.equal(clamped.musicEnabled, false);
  assert.equal(sanitizeSoundSettings({ voiceVolume: 5 }).voiceVolume, 1);

  const defaults = createDefaultSave(10);
  assert.equal(defaults.settings.sfxVolume, DEFAULT_SOUND_SETTINGS.sfxVolume);
  assert.equal(defaults.settings.ambienceVolume, DEFAULT_SOUND_SETTINGS.ambienceVolume);
  assert.equal(defaults.settings.musicVolume, DEFAULT_SOUND_SETTINGS.musicVolume);
  assert.equal(defaults.settings.radioVolume, DEFAULT_SOUND_SETTINGS.radioVolume);
  assert.equal(defaults.settings.voiceVolume, DEFAULT_SOUND_SETTINGS.voiceVolume);
  assert.equal(defaults.settings.musicEnabled, true);
});

test('Save: alter nebelhafen.save.v1 ohne Sound-Felder lädt weiter und bekommt Standards', () => {
  const oldSettings = {
    preset: 'high',
    volume: 0.4,
    touchControls: 'auto',
    aimAssist: true,
    steeringSensitivity: 'normal',
    lookSensitivity: 'normal',
    carCameraDistance: 'medium',
    carView: 'exterior',
    joystickMode: 'analog',
    vibration: true,
  };
  const state = sanitizeSave({ version: 2, settings: oldSettings });
  assert.equal(state.settings.preset, 'high');
  assert.equal(state.settings.volume, 0.4);
  assert.equal(state.settings.sfxVolume, DEFAULT_SOUND_SETTINGS.sfxVolume);
  assert.equal(state.settings.ambienceVolume, DEFAULT_SOUND_SETTINGS.ambienceVolume);
  assert.equal(state.settings.musicVolume, DEFAULT_SOUND_SETTINGS.musicVolume);
  assert.equal(state.settings.radioVolume, DEFAULT_SOUND_SETTINGS.radioVolume);
  assert.equal(state.settings.musicEnabled, true);

  // Voller alter Spielstand im Speicher: Laden bleibt „ok“.
  const storage = new MemoryStorage();
  storage.setItem(
    SAVE_KEY,
    JSON.stringify({ version: 2, savedAt: 123, player: { cash: 777 }, settings: oldSettings }),
  );
  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.status, 'ok');
  assert.equal(manager.state.player.cash, 777);
  assert.equal(manager.state.settings.musicEnabled, true);
});

test('Save: getrennte Lautstärken werden gespeichert, begrenzt und neu geladen', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  manager.updateSettings({
    sfxVolume: 0.25,
    ambienceVolume: 0.55,
    musicVolume: 0.15,
    radioVolume: 0.35,
    voiceVolume: 0.65,
    musicEnabled: false,
  });
  manager.save('settings');
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.status, 'ok');
  assert.equal(reloaded.state.settings.sfxVolume, 0.25);
  assert.equal(reloaded.state.settings.ambienceVolume, 0.55);
  assert.equal(reloaded.state.settings.musicVolume, 0.15);
  assert.equal(reloaded.state.settings.radioVolume, 0.35);
  assert.equal(reloaded.state.settings.voiceVolume, 0.65);
  assert.equal(reloaded.state.settings.musicEnabled, false);

  manager.updateSettings({ sfxVolume: 9, ambienceVolume: -3, musicVolume: 0.5, musicEnabled: true });
  assert.equal(manager.state.settings.sfxVolume, 1);
  assert.equal(manager.state.settings.ambienceVolume, 0);
  assert.equal(manager.state.settings.musicEnabled, true);
});

/* ------------------------------------------------------------------ Dateien/Version */

test('Alle Sample-Namen haben eine Datei unter public/assets/webgta/audio (keine 404)', () => {
  const missing: string[] = [];
  for (const name of SAMPLE_NAMES) {
    const file = path.join(ROOT, 'public', 'assets', 'webgta', 'audio', `${name}.mp3`);
    if (!fs.existsSync(file)) missing.push(name);
  }
  assert.deepEqual(missing, []);
});

test('Version wurde um 0,1 auf mindestens v2.5 erhöht', () => {
  assert.match(WEBGTA_VERSION, /^v\d+\.\d+$/);
  const [major, minor] = WEBGTA_VERSION.slice(1).split('.').map(Number);
  assert.ok(major > 2 || (major === 2 && minor >= 5), `Version zu alt: ${WEBGTA_VERSION}`);
});
