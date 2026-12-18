import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SAVE_KEY,
  SaveManager,
  createDefaultSave,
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

test('Kamera-Einstellungen: Standardwerte sind additiv und sinnvoll', () => {
  const save = createDefaultSave(0);
  assert.equal(save.settings.invertY, false);
  assert.equal(save.settings.cameraShake, true);
  assert.equal(save.settings.carCameraMode, 'medium');
  assert.equal(save.settings.carCameraRecenter, 'normal');
});

test('Kamera-Einstellungen werden gespeichert und wieder geladen (nebelhafen.save.v1)', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  manager.updateSettings({
    lookSensitivity: 'high',
    invertY: true,
    cameraShake: false,
    carCameraMode: 'cinematic',
    carCameraRecenter: 'high',
  });
  manager.save('settings');
  assert.ok(storage.getItem(SAVE_KEY), 'Speicherschluessel bleibt nebelhafen.save.v1');

  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.status, 'ok');
  assert.equal(reloaded.state.settings.lookSensitivity, 'high');
  assert.equal(reloaded.state.settings.invertY, true);
  assert.equal(reloaded.state.settings.cameraShake, false);
  assert.equal(reloaded.state.settings.carCameraMode, 'cinematic');
  assert.equal(reloaded.state.settings.carCameraRecenter, 'high');

  // Ego-Modus umschalten und erneut laden.
  manager.reload();
  manager.updateSettings({ carCameraMode: 'ego' });
  manager.save('settings');
  const again = new SaveManager({ storage, browserTimer: false });
  assert.equal(again.state.settings.carCameraMode, 'ego');
});

test('Alter Spielstand (v1, ohne Kamera-Felder) laedt weiter und bekommt Standardwerte', () => {
  const storage = new MemoryStorage();
  storage.setItem(
    SAVE_KEY,
    JSON.stringify({
      version: 1,
      player: { x: 4, z: 5, cash: 900 },
      settings: { preset: 'high', volume: 0.3, touchControls: 'auto', lookSensitivity: 'low' },
    }),
  );
  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.status, 'ok');
  assert.equal(manager.state.player.x, 4);
  assert.equal(manager.state.player.cash, 900);
  assert.equal(manager.state.settings.lookSensitivity, 'low');
  assert.equal(manager.state.settings.invertY, false);
  assert.equal(manager.state.settings.cameraShake, true);
  assert.equal(manager.state.settings.carCameraMode, 'medium');
  assert.equal(manager.state.settings.carCameraRecenter, 'normal');
});

test('Alter Spielstand mit carView innen / Abstand nah leitet carCameraMode ab', () => {
  const inside = sanitizeSave({ version: 2, settings: { carView: 'interior' } });
  assert.equal(inside.settings.carCameraMode, 'ego');
  const near = sanitizeSave({ version: 2, settings: { carCameraDistance: 'near', carView: 'exterior' } });
  assert.equal(near.settings.carCameraMode, 'near');
});

test('Ungueltige Kamera-Einstellungen werden bereinigt', () => {
  const bad = sanitizeSave({
    settings: {
      invertY: 'ja',
      cameraShake: 3,
      carCameraMode: 'drohne',
      carCameraRecenter: 'extreme',
    },
  });
  assert.equal(bad.settings.invertY, false);
  assert.equal(bad.settings.cameraShake, true);
  assert.equal(bad.settings.carCameraMode, 'medium');
  assert.equal(bad.settings.carCameraRecenter, 'normal');

  const manager = new SaveManager({ storage: new MemoryStorage(), browserTimer: false });
  manager.updateSettings({ invertY: 'ja' as never, carCameraMode: 'drohne' as never });
  assert.equal(manager.state.settings.invertY, false);
  assert.equal(manager.state.settings.carCameraMode, 'medium');
});
