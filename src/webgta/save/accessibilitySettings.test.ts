import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_BINDINGS,
  InputManager,
  type InputAction,
} from '../core/InputManager.ts';
import { MAP_FILTER_DEFS } from '../ui/mapFilters.ts';
import {
  DEFAULT_BRIGHTNESS,
  DEFAULT_FOV,
  DEFAULT_FPS_LIMIT,
  DEFAULT_HUD_SCALE,
  DEFAULT_MOUSE_SENSITIVITY,
  DEFAULT_SUBTITLE_SCALE,
  DEFAULT_TOUCH_BUTTON_OFFSET,
  DEFAULT_TOUCH_BUTTON_SCALE,
  DEFAULT_TOUCH_SENSITIVITY,
  clampHudScale,
  formatKeyBinding,
  formatKeyCode,
  fpsLimitValue,
  hudScaleCss,
  resolveKeyBindings,
  sanitizeKeyBindings,
  withKeyBinding,
} from './gameSettings.ts';
import {
  SAVE_KEY,
  SaveManager,
  createDefaultSave,
  sanitizeSave,
  type SettingsSave,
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

test('Anpassungs-Einstellungen: Standardwerte sind additiv und sinnvoll', () => {
  const settings = createDefaultSave(0).settings;
  assert.equal(settings.fov, DEFAULT_FOV);
  assert.equal(settings.brightness, DEFAULT_BRIGHTNESS);
  assert.equal(settings.antialias, true);
  assert.equal(settings.fpsLimit, DEFAULT_FPS_LIMIT);
  assert.equal(settings.showFps, false);
  assert.equal(settings.mouseSensitivity, DEFAULT_MOUSE_SENSITIVITY);
  assert.equal(settings.touchSensitivity, DEFAULT_TOUCH_SENSITIVITY);
  assert.deepEqual(settings.keyBindings, {});
  assert.equal(settings.touchButtonScale, DEFAULT_TOUCH_BUTTON_SCALE);
  assert.equal(settings.touchButtonOffset, DEFAULT_TOUCH_BUTTON_OFFSET);
  assert.equal(settings.leftHanded, false);
  assert.equal(settings.muteAll, false);
  assert.equal(settings.subtitles, true);
  assert.equal(settings.subtitleScale, DEFAULT_SUBTITLE_SCALE);
  assert.equal(settings.hudScale, DEFAULT_HUD_SCALE);
  assert.equal(settings.colorblindMode, false);
  assert.equal(settings.hudTextContrast, false);
});

test('Anpassungs-Einstellungen werden gespeichert und wieder geladen', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  const patch: Partial<SettingsSave> = {
    fov: 92,
    brightness: 1.25,
    antialias: false,
    fpsLimit: '30',
    showFps: true,
    mouseSensitivity: 1.4,
    touchSensitivity: 0.7,
    keyBindings: { forward: ['KeyI'], jump: ['KeyJ'] },
    touchButtonScale: 1.3,
    touchButtonOffset: 45,
    leftHanded: true,
    muteAll: true,
    subtitles: false,
    subtitleScale: 1.4,
    hudScale: 1.25,
    colorblindMode: true,
    hudTextContrast: true,
  };
  manager.updateSettings(patch);
  manager.save('settings');
  const raw = JSON.parse(storage.getItem(SAVE_KEY) ?? '{}') as { version: number };
  assert.equal(raw.version, 3, 'Spielstand-Version bleibt kompatibel');

  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.status, 'ok');
  const s = reloaded.state.settings;
  assert.equal(s.fov, 92);
  assert.equal(s.brightness, 1.25);
  assert.equal(s.antialias, false);
  assert.equal(s.fpsLimit, '30');
  assert.equal(s.showFps, true);
  assert.equal(s.mouseSensitivity, 1.4);
  assert.equal(s.touchSensitivity, 0.7);
  assert.deepEqual(s.keyBindings, { forward: ['KeyI'], jump: ['KeyJ'] });
  assert.equal(s.touchButtonScale, 1.3);
  assert.equal(s.touchButtonOffset, 45);
  assert.equal(s.leftHanded, true);
  assert.equal(s.muteAll, true);
  assert.equal(s.subtitles, false);
  assert.equal(s.subtitleScale, 1.4);
  assert.equal(s.hudScale, 1.25);
  assert.equal(s.colorblindMode, true);
  assert.equal(s.hudTextContrast, true);
});

test('Alle Einstellungen zurücksetzen stellt auch die neuen Felder auf Standard', () => {
  const manager = new SaveManager({ storage: new MemoryStorage(), browserTimer: false });
  manager.updateSettings({ fov: 100, hudScale: 1.5, muteAll: true, keyBindings: { forward: ['KeyI'] } });
  const defaults = manager.resetSettings();
  assert.equal(defaults.fov, DEFAULT_FOV);
  assert.equal(defaults.hudScale, DEFAULT_HUD_SCALE);
  assert.equal(defaults.muteAll, false);
  assert.deepEqual(defaults.keyBindings, {});
});

test('Alter Spielstand ohne neue Felder lädt weiter und bekommt Standardwerte', () => {
  const storage = new MemoryStorage();
  storage.setItem(
    SAVE_KEY,
    JSON.stringify({
      version: 1,
      player: { x: 3, cash: 777 },
      settings: { preset: 'high', volume: 0.4, aimAssist: false, lookSensitivity: 'low' },
    }),
  );
  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.status, 'ok');
  assert.equal(manager.state.player.cash, 777);
  const s = manager.state.settings;
  // Alte Werte bleiben erhalten.
  assert.equal(s.preset, 'high');
  assert.equal(s.aimAssist, false);
  assert.equal(s.lookSensitivity, 'low');
  // Neue Felder kommen additiv mit Standardwerten dazu.
  assert.equal(s.fov, DEFAULT_FOV);
  assert.equal(s.brightness, DEFAULT_BRIGHTNESS);
  assert.equal(s.antialias, true);
  assert.equal(s.fpsLimit, DEFAULT_FPS_LIMIT);
  assert.equal(s.showFps, false);
  assert.equal(s.mouseSensitivity, DEFAULT_MOUSE_SENSITIVITY);
  assert.equal(s.touchSensitivity, DEFAULT_TOUCH_SENSITIVITY);
  assert.deepEqual(s.keyBindings, {});
  assert.equal(s.leftHanded, false);
  assert.equal(s.muteAll, false);
  assert.equal(s.subtitles, true);
  assert.equal(s.hudScale, DEFAULT_HUD_SCALE);
  assert.equal(s.colorblindMode, false);
  assert.equal(s.hudTextContrast, false);
});

test('Ungültige neue Einstellungen werden bereinigt und begrenzt', () => {
  const bad = sanitizeSave({
    settings: {
      fov: 500,
      brightness: -3,
      antialias: 'nein',
      fpsLimit: '120',
      showFps: 'ja',
      mouseSensitivity: 99,
      touchSensitivity: 0,
      touchButtonScale: 9,
      touchButtonOffset: -20,
      leftHanded: 1,
      muteAll: 'nein',
      subtitles: 0,
      subtitleScale: 99,
      hudScale: 0.1,
      colorblindMode: 'an',
      hudTextContrast: 'ja',
      keyBindings: { forward: ['KeyI', '', 'KeyI', 42], unbekannt: ['KeyQ'], jump: 'KeyJ' },
    },
  });
  assert.equal(bad.settings.fov, 100);
  assert.equal(bad.settings.brightness, 0.7);
  assert.equal(bad.settings.antialias, true);
  assert.equal(bad.settings.fpsLimit, DEFAULT_FPS_LIMIT);
  assert.equal(bad.settings.showFps, false);
  assert.equal(bad.settings.mouseSensitivity, 2);
  assert.equal(bad.settings.touchSensitivity, 0.5);
  assert.equal(bad.settings.touchButtonScale, 1.5);
  assert.equal(bad.settings.touchButtonOffset, 0);
  assert.equal(bad.settings.leftHanded, false);
  assert.equal(bad.settings.muteAll, false);
  assert.equal(bad.settings.subtitles, true);
  assert.equal(bad.settings.subtitleScale, 1.6);
  assert.equal(bad.settings.hudScale, 0.75);
  assert.equal(bad.settings.colorblindMode, false);
  assert.equal(bad.settings.hudTextContrast, false);
  assert.deepEqual(bad.settings.keyBindings, { forward: ['KeyI'], jump: ['KeyJ'] });
});

test('Bildrate: 30/60/aus wird auf das Spielschleifen-Limit abgebildet', () => {
  assert.equal(fpsLimitValue('30'), 30);
  assert.equal(fpsLimitValue('60'), 60);
  assert.equal(fpsLimitValue('off'), 0);
  assert.equal(fpsLimitValue(undefined), 60);
});

test('Tastenbelegung: eigene Tasten, Zurücksetzen und ungültige Einträge', () => {
  assert.deepEqual(sanitizeKeyBindings(null), {});
  assert.deepEqual(sanitizeKeyBindings({ foo: ['KeyX'] }), {});
  assert.deepEqual(sanitizeKeyBindings({ forward: ['KeyI', 'KeyI', ''] }), { forward: ['KeyI'] });
  const changed = withKeyBinding({}, 'forward', 'KeyI');
  assert.deepEqual(changed, { forward: ['KeyI'] });
  const resolved = resolveKeyBindings(changed);
  assert.deepEqual(resolved.forward, ['KeyI']);
  assert.deepEqual(resolved.jump, [...DEFAULT_BINDINGS.jump]);
  // Zurücksetzen (leere Karte) ergibt wieder die Standardbelegung.
  assert.deepEqual(resolveKeyBindings({}).forward, [...DEFAULT_BINDINGS.forward]);
  assert.equal(formatKeyCode('KeyW'), 'W');
  assert.equal(formatKeyCode('Space'), 'Leertaste');
  assert.equal(formatKeyCode('Mouse2'), 'Rechtsklick');
  assert.equal(formatKeyBinding(['KeyW', 'ArrowUp']), 'W / ↑');
});

test('Tastenbelegung wirkt im InputManager (eigene Taste löst Aktion aus)', () => {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const target = {
    addEventListener(type: string, listener: (event: unknown) => void): void {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener(type: string, listener: (event: unknown) => void): void {
      listeners.get(type)?.delete(listener);
    },
  } as unknown as EventTarget;
  const input = new InputManager(target, { pointerLockElement: null });
  const resolved = resolveKeyBindings({ interact: ['KeyT'] });
  for (const [action, codes] of Object.entries(resolved)) {
    input.setBinding(action as InputAction, codes);
  }
  const fire = (code: string): void => {
    const event = { code, repeat: false, preventDefault() {}, preventDefaultKeys: false };
    for (const listener of listeners.get('keydown') ?? []) listener(event);
  };
  fire('KeyT');
  assert.equal(input.wasPressed('interact'), true);
  assert.equal(input.wasPressed('enterVehicle'), false);
  input.endFrame();
  fire('KeyE');
  assert.equal(input.wasPressed('interact'), false, 'alte Standardtaste gilt nicht mehr');
  input.dispose();
});

test('Zielhilfe: Einstellung wird gehalten und beim Laden/zurücksetzen beachtet', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.state.settings.aimAssist, true);
  manager.updateSettings({ aimAssist: false });
  manager.save('settings');
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.settings.aimAssist, false);
  reloaded.updateSettings({ aimAssist: 'ja' as never });
  assert.equal(reloaded.state.settings.aimAssist, false, 'ungültiger Wert ändert die Zielhilfe nicht');
  assert.equal(reloaded.resetSettings().aimAssist, true);
});

test('HUD-Skalierung: begrenzt auf 0,75..1,5 und als CSS-Wert nutzbar', () => {
  assert.equal(clampHudScale(1.25), 1.25);
  assert.equal(clampHudScale('groß'), 1);
  assert.equal(clampHudScale(99), 1.5);
  assert.equal(clampHudScale(0.1), 0.75);
  assert.equal(hudScaleCss(2), '1.5');
  assert.equal(hudScaleCss(0.5), '0.75');
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  manager.updateSettings({ hudScale: 1.3 });
  manager.save('settings');
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.settings.hudScale, 1.3);
});

test('Farbenblind-Modus: Kartensymbole unterscheiden sich in der Form, nicht nur der Farbe', () => {
  const icons = MAP_FILTER_DEFS.map((def) => def.icon);
  assert.equal(new Set(icons).size, icons.length, 'jedes Filter-Symbol ist ein eigenes Zeichen');
  const shapes = MAP_FILTER_DEFS.map((def) => def.colorblindShape);
  assert.equal(new Set(shapes).size, shapes.length, 'jede Filter-Kategorie hat eine eigene Form');
  const colors = MAP_FILTER_DEFS.map((def) => def.colorblindColor);
  assert.ok(new Set(colors).size >= 6, 'eigene Farbenblind-Palette mit gut trennbaren Farben');
});
