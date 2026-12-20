import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import {
  LEGACY_SETTINGS_KEY,
  LEGACY_WEATHER_KEY,
  SAVE_KEY,
  SAVE_VERSION,
  SaveManager,
  createDefaultSave,
  heatToSave,
  sanitizeSave,
  type StorageLike,
} from './SaveManager.ts';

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

test('Startwerte enthalten alle Felder des Speicherformats', () => {
  const save = createDefaultSave(1000);
  assert.equal(save.version, SAVE_VERSION);
  assert.equal(save.savedAt, 1000);
  for (const key of [
    'version',
    'savedAt',
    'player',
    'weapons',
    'wanted',
    'vehicle',
    'time',
    'missions',
    'pickups',
    'stats',
    'settings',
  ]) {
    assert.ok(key in save, `Feld ${key} fehlt`);
  }
  assert.equal(save.player.health, 100);
  assert.equal(save.player.cash, 300);
  assert.equal(save.weapons.active, 'fists');
  assert.equal(save.wanted.level, 0);
  assert.equal(save.time.day, 1);
});

test('Speichern und Laden erhält Werte unter nebelhafen.save.v1', () => {
  const storage = new MemoryStorage();
  let clock = 5000;
  const manager = new SaveManager({ storage, now: () => clock, browserTimer: false });
  assert.equal(SAVE_KEY, 'nebelhafen.save.v1');
  assert.equal(manager.status, 'missing');

  manager.updatePlayer({ x: 12.5, z: -8, cash: 12345, health: 80, armor: 40 });
  manager.updateWeapons({ owned: ['fists', 'pistol', 'smg'], active: 'smg' });
  manager.setWeaponSlot('smg', 25, 60);
  manager.updateWanted({ level: 3, heat: 0.5, inPursuit: true });
  manager.updateVehicle({ id: 'car-7', name: 'Kurier Kombi', health: 90, x: 3, y: 0, z: 4, heading: 1 });
  manager.updateTime({ hours: 21.5, day: 2 });
  manager.updateMissions({
    active: 'hafen-kurier',
    checkpointIndex: 1,
    timeLeftSec: 77,
    packageCondition: 64,
  });
  manager.addCollectedPickup('pickup-1');
  manager.updateStats({ shotsFired: 5 });
  manager.updateSettings({ preset: 'high', volume: 0.4, touchControls: 'on' });

  clock = 9000;
  assert.equal(manager.save('manual'), true);
  const raw = storage.getItem(SAVE_KEY);
  assert.ok(raw);
  const parsed = JSON.parse(raw) as { savedAt: number; version: number };
  assert.equal(parsed.savedAt, 9000);
  assert.equal(parsed.version, SAVE_VERSION);
  // Preset wird zusätzlich für die Engine gespiegelt.
  assert.deepEqual(JSON.parse(storage.getItem(LEGACY_SETTINGS_KEY) ?? '{}'), { preset: 'high' });

  const second = new SaveManager({ storage, now: () => clock, browserTimer: false });
  assert.equal(second.status, 'ok');
  assert.equal(second.hasSave(), true);
  const loaded = second.state;
  assert.equal(loaded.player.x, 12.5);
  assert.equal(loaded.player.cash, 12345);
  assert.equal(loaded.weapons.active, 'smg');
  assert.equal(loaded.weapons.slots.smg.reserve, 60);
  assert.equal(loaded.wanted.level, 3);
  assert.equal(loaded.vehicle.name, 'Kurier Kombi');
  assert.equal(loaded.time.hours, 21.5);
  assert.equal(loaded.missions.active, 'hafen-kurier');
  assert.equal(loaded.missions.checkpointIndex, 1);
  assert.equal(loaded.missions.timeLeftSec, 77);
  assert.equal(loaded.missions.packageCondition, 64);
  assert.deepEqual(loaded.pickups.collected, ['pickup-1']);
  assert.equal(loaded.stats.shotsFired, 5);
  assert.equal(loaded.settings.volume, 0.4);
  assert.equal(loaded.settings.touchControls, 'on');
});

test('sanitizeSave füllt fehlende Felder und korrigiert ungültige Werte', () => {
  const state = sanitizeSave({
    player: { health: 999, cash: -50, x: 'kaputt' },
    weapons: { active: 'laser', owned: ['pistol', 'unbekannt'], slots: { pistol: { magazine: -3 } } },
    wanted: { level: 99 },
    time: { hours: 30 },
    settings: { preset: 'extrem', volume: 5 },
  });
  assert.equal(state.player.health, 100);
  assert.equal(state.player.cash, 0);
  assert.equal(state.player.x, 0);
  assert.equal(state.weapons.active, 'fists');
  assert.ok(state.weapons.owned.includes('fists'));
  assert.ok(!state.weapons.owned.includes('unbekannt' as never));
  assert.equal(state.weapons.slots.pistol.magazine, 0);
  assert.equal(state.weapons.slots.smg.magazine, 30);
  assert.equal(state.wanted.level, 5);
  assert.equal(state.time.hours, 0);
  assert.equal(state.settings.preset, 'medium');
  assert.equal(state.settings.volume, 1);
  assert.deepEqual(state.missions.completed, []);
});

test('Grafikstufen: Ultra wird gespeichert/geladen, alte und ungültige Werte migrieren sauber', () => {
  // Neu: Ultra ist gültig und bleibt im Spielstand erhalten.
  const ultra = sanitizeSave({ settings: { preset: 'ultra', volume: 0.6 } });
  assert.equal(ultra.settings.preset, 'ultra');
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  manager.updateSettings({ preset: 'ultra' });
  manager.save('settings');
  const raw = JSON.parse(storage.getItem(SAVE_KEY) ?? '{}') as { settings?: { preset?: string } };
  assert.equal(raw.settings?.preset, 'ultra');
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.status, 'ok');
  assert.equal(reloaded.state.settings.preset, 'ultra');
  assert.deepEqual(JSON.parse(storage.getItem(LEGACY_SETTINGS_KEY) ?? '{}'), { preset: 'ultra' });

  // Alter Spielstand (nebelhafen.save.v1) mit low/medium/high lädt weiter.
  for (const preset of ['low', 'medium', 'high'] as const) {
    const oldStorage = new MemoryStorage();
    oldStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, settings: { preset, volume: 0.5 } }));
    const old = new SaveManager({ storage: oldStorage, browserTimer: false });
    assert.equal(old.status, 'ok');
    assert.equal(old.state.settings.preset, preset);
  }
  // Unbekannter Wert fällt auf den Geräte-Standard zurück.
  const bad = sanitizeSave({ settings: { preset: '8k' } }, { preset: 'high' });
  assert.equal(bad.settings.preset, 'high');
  assert.equal(sanitizeSave({ settings: { preset: '8k' } }).settings.preset, 'medium');
});

test('Defektes JSON und unbekannte Version starten sauber neu', () => {
  const corruptStorage = new MemoryStorage();
  corruptStorage.setItem(SAVE_KEY, '{ das ist kein json');
  const corrupt = new SaveManager({ storage: corruptStorage, browserTimer: false });
  assert.equal(corrupt.status, 'corrupt');
  assert.equal(corrupt.hasSave(), false);
  assert.equal(corrupt.state.player.cash, 300);
  // Beschädigter Spielstand bleibt liegen und wird zusätzlich gesichert (v9.10).
  assert.equal(corruptStorage.getItem(SAVE_KEY), '{ das ist kein json');
  assert.equal(corrupt.hasCorruptBackup(), true);

  const oldStorage = new MemoryStorage();
  oldStorage.setItem(SAVE_KEY, JSON.stringify({ version: 42, player: { cash: 999999 } }));
  const old = new SaveManager({ storage: oldStorage, browserTimer: false });
  assert.equal(old.status, 'version');
  assert.equal(old.state.player.cash, 300);
  assert.equal(oldStorage.getItem(SAVE_KEY), null);
});

test('EventBus-Anbindung pflegt Spielstand und speichert nach Missionen', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  const bus = new EventBus<WebGtaEvents>();
  const off = manager.attachToBus(bus);

  bus.emit('onPlayerStatsChange', { health: 70, armor: 25, stamina: 80, cash: 900 });
  bus.emit('onWeaponChange', { weaponId: 'pistol', ammoInMagazine: 7, reserveAmmo: 24 });
  bus.emit('onWantedChange', { level: 2, previousLevel: 0, heat: 0.4, inPursuit: true, reason: 'test' });
  bus.emit('onTimeChange', { hours: 19.25, phase: 'dusk', nightFactor: 0.6, day: 3 });
  bus.emit('onMissionUpdate', {
    missionId: 'm1',
    status: 'started',
    checkpointIndex: 0,
    checkpointTotal: 3,
    timeLeftSec: 120,
    message: 'Start',
  });
  bus.emit('onMissionUpdate', {
    missionId: 'm1',
    status: 'completed',
    checkpointIndex: 3,
    checkpointTotal: 3,
    timeLeftSec: 40,
    message: 'Fertig',
  });

  assert.equal(manager.state.player.cash, 900);
  assert.equal(manager.state.player.armor, 25);
  assert.equal(manager.state.weapons.active, 'pistol');
  assert.equal(manager.state.weapons.slots.pistol.magazine, 7);
  assert.equal(manager.state.wanted.level, 2);
  assert.equal(manager.state.time.day, 3);
  assert.deepEqual(manager.state.missions.completed, ['m1']);
  assert.equal(manager.state.missions.active, null);
  assert.equal(manager.state.stats.missionsCompleted, 1);
  // Nach Mission wurde automatisch gespeichert.
  const stored = storage.getItem(SAVE_KEY);
  assert.ok(stored);
  assert.ok((JSON.parse(stored) as { missions: { completed: string[] } }).missions.completed.includes('m1'));

  off();
  bus.emit('onPlayerStatsChange', { health: 50, armor: 0, stamina: 10, cash: 1 });
  assert.equal(manager.state.player.cash, 900);
});

test('Wetter liegt im Spielstand und wird wiederhergestellt; alter Schlüssel wird einmalig übernommen', () => {
  const storage = new MemoryStorage();
  // Alter Stand: kein weather-Feld, dafür der frühere eigene Schlüssel.
  const oldSave = createDefaultSave(1000) as unknown as Record<string, unknown>;
  delete oldSave.weather;
  storage.setItem(SAVE_KEY, JSON.stringify(oldSave));
  storage.setItem(LEGACY_WEATHER_KEY, JSON.stringify({ kind: 'rain', auto: false }));

  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.status, 'ok');
  assert.equal(manager.state.weather.kind, 'rain');
  assert.equal(manager.state.weather.auto, false);
  assert.equal(storage.getItem(LEGACY_WEATHER_KEY), null, 'alter Schlüssel wird entfernt');

  manager.updateWeather({ kind: 'cloudy', auto: true });
  manager.save('manual');
  const raw = JSON.parse(storage.getItem(SAVE_KEY) ?? '{}') as { weather?: { kind: string; auto: boolean; season: string } };
  assert.deepEqual(raw.weather, { kind: 'cloudy', auto: true, season: 'spring' });

  // Ein zweiter alter Schlüssel darf das gespeicherte Wetter nicht mehr überschreiben.
  storage.setItem(LEGACY_WEATHER_KEY, JSON.stringify({ kind: 'rain', auto: true }));
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.weather.kind, 'cloudy');
  assert.equal(reloaded.state.weather.auto, true);
  assert.equal(storage.getItem(LEGACY_WEATHER_KEY), null);
});

test('Neue Einstellungen: Lenkung, Joystick, Vibration werden gespeichert und fehlende Felder aufgefüllt', () => {
  const touchDefault = createDefaultSave(0, { vibration: true });
  assert.equal(touchDefault.settings.vibration, true);
  assert.equal(touchDefault.settings.steeringSensitivity, 'normal');
  assert.equal(touchDefault.settings.joystickMode, 'analog');
  assert.equal(createDefaultSave(0).settings.vibration, false, 'Desktop-Standard aus');

  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false, defaultSettings: { vibration: true } });
  assert.equal(manager.state.settings.vibration, true);
  manager.updateSettings({ steeringSensitivity: 'low', joystickMode: 'digital', vibration: false });
  manager.save('manual');

  const reloaded = new SaveManager({ storage, browserTimer: false, defaultSettings: { vibration: true } });
  assert.equal(reloaded.state.settings.steeringSensitivity, 'low');
  assert.equal(reloaded.state.settings.joystickMode, 'digital');
  assert.equal(reloaded.state.settings.vibration, false);

  // Altes Save ohne neue Felder: Startwerte (Vibration je Gerät) statt undefined.
  const old = sanitizeSave({ settings: { preset: 'high', volume: 0.5 } }, { vibration: true });
  assert.equal(old.settings.vibration, true);
  assert.equal(old.settings.steeringSensitivity, 'normal');
  assert.equal(old.settings.joystickMode, 'analog');
  assert.equal(old.weather.kind, 'clear');
  const bad = sanitizeSave({ settings: { steeringSensitivity: 'extrem', joystickMode: 'gyro', vibration: 'ja' }, weather: { kind: 'sturm', auto: 'nein' } });
  assert.equal(bad.settings.steeringSensitivity, 'normal');
  assert.equal(bad.settings.joystickMode, 'analog');
  assert.equal(bad.settings.vibration, false);
  assert.equal(bad.weather.kind, 'clear');
  assert.equal(bad.weather.auto, true);
});

test('Kamera-Einstellungen: Empfindlichkeit und Auto-Kamera werden gespeichert und fehlende Felder aufgefüllt', () => {
  const defaults = createDefaultSave(0);
  assert.equal(defaults.settings.lookSensitivity, 'normal');
  assert.equal(defaults.settings.carCameraDistance, 'medium');

  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  manager.updateSettings({ lookSensitivity: 'low', carCameraDistance: 'far' });
  manager.save('settings');

  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.settings.lookSensitivity, 'low');
  assert.equal(reloaded.state.settings.carCameraDistance, 'far');

  manager.updateSettings({ lookSensitivity: 'high', carCameraDistance: 'near' });
  manager.save('settings');
  const reloaded2 = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded2.state.settings.lookSensitivity, 'high');
  assert.equal(reloaded2.state.settings.carCameraDistance, 'near');

  // Altes Save ohne die neuen Felder: Standardwerte statt undefined.
  const old = sanitizeSave({ settings: { preset: 'high', volume: 0.5 } });
  assert.equal(old.settings.lookSensitivity, 'normal');
  assert.equal(old.settings.carCameraDistance, 'medium');
  const bad = sanitizeSave({ settings: { lookSensitivity: 'extrem', carCameraDistance: 'riesig' } });
  assert.equal(bad.settings.lookSensitivity, 'normal');
  assert.equal(bad.settings.carCameraDistance, 'medium');
  // Ungültige Patches werden ignoriert.
  const patched = new SaveManager({ storage: new MemoryStorage(), browserTimer: false });
  patched.updateSettings({ lookSensitivity: 'low', carCameraDistance: 'far' });
  patched.updateSettings({ lookSensitivity: 'ultra' as never, carCameraDistance: 'gross' as never });
  assert.equal(patched.state.settings.lookSensitivity, 'low');
  assert.equal(patched.state.settings.carCameraDistance, 'far');
});

test('Schattenfahrt-Zielzustand bleibt über Speichern und Laden erhalten', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  manager.updateMissions({
    active: 'shadow',
    timeLeftSec: 88,
    shadowTargetX: -90.5,
    shadowTargetZ: -240,
    shadowTargetHeading: 1.57,
    shadowTargetArrived: false,
  });
  manager.save('pause');
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.missions.active, 'shadow');
  assert.equal(reloaded.state.missions.shadowTargetX, -90.5);
  assert.equal(reloaded.state.missions.shadowTargetZ, -240);
  assert.equal(reloaded.state.missions.shadowTargetHeading, 1.57);
  assert.equal(reloaded.state.missions.shadowTargetArrived, false);
});

test('Hitze aus dem Event (0..100) wird für den Spielstand korrekt auf 0..1 normalisiert', () => {
  assert.equal(heatToSave(0), 0);
  assert.equal(heatToSave(0.5), 0.005, 'kleine Hitze darf nicht als 50 % gespeichert werden');
  assert.equal(heatToSave(50), 0.5);
  assert.equal(heatToSave(100), 1);
  assert.equal(heatToSave(250), 1, 'auf 1 begrenzt');
  assert.equal(heatToSave(-5), 0);
  assert.equal(heatToSave(Number.NaN), 0);

  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  const bus = new EventBus<WebGtaEvents>();
  const off = manager.attachToBus(bus);
  // Repro: 1x zu schnell fahren -> Event mit Hitze 0,5 (0..100), 0 Sterne.
  bus.emit('onWantedChange', { level: 0, previousLevel: 0, heat: 0.5, inPursuit: false, reason: 'Speeding' });
  assert.ok(Math.abs(manager.state.wanted.heat - 0.005) < 1e-9);
  manager.save('manual');
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.wanted.level, 0);
  assert.equal(reloaded.state.wanted.heat, 0.005);
  assert.equal(reloaded.state.wanted.inPursuit, false);

  // Volle Hitze bleibt voll; 50 Hitze wird 0,5.
  bus.emit('onWantedChange', { level: 3, previousLevel: 0, heat: 50, inPursuit: true, reason: 'test' });
  assert.equal(manager.state.wanted.heat, 0.5);
  bus.emit('onWantedChange', { level: 5, previousLevel: 3, heat: 100, inPursuit: true, reason: 'test' });
  assert.equal(manager.state.wanted.heat, 1);
  off();
});

test('missions.failed wird bei Abschluss und Neustart bereinigt', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  const bus = new EventBus<WebGtaEvents>();
  const off = manager.attachToBus(bus);
  const missionEvent = (status: 'started' | 'failed' | 'completed') => ({
    missionId: 'shadow',
    status,
    checkpointIndex: 0,
    checkpointTotal: 1,
    timeLeftSec: 60,
    message: status,
  });

  bus.emit('onMissionUpdate', missionEvent('failed'));
  assert.deepEqual(manager.state.missions.failed, ['shadow']);
  // Neustart räumt den Fehlschlag auf.
  bus.emit('onMissionUpdate', missionEvent('started'));
  assert.deepEqual(manager.state.missions.failed, []);
  assert.equal(manager.state.missions.active, 'shadow');

  // Fehlschlag, danach direkt erledigt (z. B. Ziel erreicht): kein failed-Eintrag mehr.
  bus.emit('onMissionUpdate', missionEvent('failed'));
  assert.deepEqual(manager.state.missions.failed, ['shadow']);
  bus.emit('onMissionUpdate', missionEvent('completed'));
  assert.deepEqual(manager.state.missions.failed, []);
  assert.deepEqual(manager.state.missions.completed, ['shadow']);
  const stored = JSON.parse(storage.getItem(SAVE_KEY) ?? '{}') as {
    missions: { failed: string[]; completed: string[] };
  };
  assert.deepEqual(stored.missions.failed, []);
  assert.deepEqual(stored.missions.completed, ['shadow']);

  // Alter Spielstand mit widersprüchlichem failed-Eintrag wird beim Laden bereinigt.
  const cleaned = sanitizeSave({
    missions: { completed: ['shadow'], failed: ['shadow', 'heist'] },
  });
  assert.deepEqual(cleaned.missions.failed, ['heist']);
  off();
});

test('Fahrzeug-Ansicht (innen/außen) wird gespeichert und alte Spielstände laden weiter', () => {
  const defaults = createDefaultSave(0);
  assert.equal(defaults.settings.carView, 'exterior');

  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  manager.updateSettings({ carView: 'interior' });
  manager.save('settings');

  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.settings.carView, 'interior');

  manager.updateSettings({ carView: 'exterior' });
  manager.save('settings');
  const reloaded2 = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded2.state.settings.carView, 'exterior');

  // Altes Save ohne carView: Standardwert „außen“ statt undefined.
  const old = sanitizeSave({ settings: { preset: 'high', volume: 0.5 } });
  assert.equal(old.settings.carView, 'exterior');
  const bad = sanitizeSave({ settings: { carView: 'dach' } });
  assert.equal(bad.settings.carView, 'exterior');
  // Ungültige Patches werden ignoriert.
  const patched = new SaveManager({ storage: new MemoryStorage(), browserTimer: false });
  patched.updateSettings({ carView: 'interior' });
  patched.updateSettings({ carView: 'seite' as never });
  assert.equal(patched.state.settings.carView, 'interior');
});

test('resetProgress löscht Fortschritt, behält aber Einstellungen', () => {
  const manager = new SaveManager({ storage: new MemoryStorage(), browserTimer: false });
  manager.updateSettings({ preset: 'low', volume: 0.25, touchControls: 'off' });
  manager.updatePlayer({ cash: 5000 });
  manager.updateMissions({ completed: ['m1'] });
  manager.resetProgress();
  assert.equal(manager.state.player.cash, 300);
  assert.deepEqual(manager.state.missions.completed, []);
  assert.equal(manager.state.settings.preset, 'low');
  assert.equal(manager.state.settings.volume, 0.25);
  assert.equal(manager.state.settings.touchControls, 'off');
});
