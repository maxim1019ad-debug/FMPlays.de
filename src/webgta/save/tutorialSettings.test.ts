import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_HUD_COLOR_SCHEME,
  SAVE_KEY,
  SaveManager,
  createDefaultSave,
  sanitizeSave,
  type StorageLike,
} from './SaveManager.ts';
import { TUTORIAL_TOTAL_STEPS } from '../tutorial/tutorialLogic.ts';
import { WEBGTA_VERSION } from '../ui/content.ts';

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

test('Version ist auf v9.11 erhöht (+0,1 auf v9.10)', () => {
  assert.equal(WEBGTA_VERSION, 'v9.11');
});

test('Tutorial-Fortschritt: neuer Stand startet offen, alter Stand ohne Feld startet ohne Tutorial', () => {
  const fresh = createDefaultSave(1000);
  assert.equal(fresh.tutorial.completed, false);
  assert.equal(fresh.tutorial.step, 0);
  assert.equal(fresh.tutorial.bonusGranted, false);
  assert.deepEqual(fresh.tutorial.hintsSeen, []);
  assert.equal(fresh.tutorial.welcomeDone, false);
  assert.equal(fresh.tutorial.helpSeen, false);

  // Alter Spielstand (Version 3, ohne tutorial-Feld) → Tutorial gilt als erledigt.
  const old = sanitizeSave({ version: 3, player: { cash: 900 } });
  assert.equal(old.tutorial.completed, true);
  assert.equal(old.tutorial.step, TUTORIAL_TOTAL_STEPS);
  assert.equal(old.player.cash, 900);

  // Kaputte Tutorial-Daten werden bereinigt.
  const broken = sanitizeSave({ version: 3, tutorial: { completed: 'ja', step: -5, bonusGranted: 'x' } });
  assert.equal(broken.tutorial.completed, false);
  assert.equal(broken.tutorial.step, 0);
  assert.equal(broken.tutorial.bonusGranted, false);
});

test('Tutorial-Fortschritt wird gespeichert und wieder geladen (additiv)', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  manager.updateTutorial({ step: 2, completed: false });
  manager.save('manual');

  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.status, 'ok');
  assert.equal(reloaded.state.tutorial.step, 2);
  assert.equal(reloaded.state.tutorial.completed, false);

  // Abschluss setzt Schritt auf Ende, Bonus-Vermerk bleibt erhalten.
  reloaded.updateTutorial({ step: 99, completed: true, bonusGranted: true });
  assert.equal(reloaded.state.tutorial.step, TUTORIAL_TOTAL_STEPS);
  assert.equal(reloaded.state.tutorial.completed, true);
  assert.equal(reloaded.state.tutorial.bonusGranted, true);
  reloaded.updateTutorial({ step: 2 });
  assert.equal(reloaded.state.tutorial.step, TUTORIAL_TOTAL_STEPS, 'erledigtes Tutorial springt nicht zurück');
  reloaded.save('manual');
  const again = new SaveManager({ storage, browserTimer: false });
  assert.equal(again.state.tutorial.completed, true);
  assert.equal(again.state.tutorial.bonusGranted, true);
});

test('HUD-Farbschema: Standard, Speichern/Laden und Bereinigung ungültiger Werte', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.state.settings.hudColorScheme, DEFAULT_HUD_COLOR_SCHEME);
  assert.equal(manager.state.settings.hudColorScheme, 'standard');

  manager.updateSettings({ hudColorScheme: 'contrast' });
  manager.save('settings');
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.settings.hudColorScheme, 'contrast');

  reloaded.updateSettings({ hudColorScheme: 'regenbogen' as never });
  assert.equal(reloaded.state.settings.hudColorScheme, 'contrast', 'ungültiger Wert wird ignoriert');
  assert.equal(sanitizeSave({ settings: { hudColorScheme: 'neon' } }).settings.hudColorScheme, 'standard');
  assert.equal(sanitizeSave({ version: 3, settings: { preset: 'high' } }).settings.hudColorScheme, 'standard');
});

test('Einstellungen bleiben erhalten: Musik, Effekte, Stimmen, Empfindlichkeit, Invertierung', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  manager.updateSettings({
    musicVolume: 0.2,
    sfxVolume: 0.3,
    voiceVolume: 0.4,
    steeringSensitivity: 'high',
    lookSensitivity: 'low',
    invertY: true,
    hudColorScheme: 'light',
  });
  manager.save('settings');
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.settings.musicVolume, 0.2);
  assert.equal(reloaded.state.settings.sfxVolume, 0.3);
  assert.equal(reloaded.state.settings.voiceVolume, 0.4);
  assert.equal(reloaded.state.settings.steeringSensitivity, 'high');
  assert.equal(reloaded.state.settings.lookSensitivity, 'low');
  assert.equal(reloaded.state.settings.invertY, true);
  assert.equal(reloaded.state.settings.hudColorScheme, 'light');
});

test('Alles zurücksetzen setzt nur Einstellungen zurück, Spielstand und Tutorial bleiben', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  manager.updatePlayer({ cash: 4321 });
  manager.updateTutorial({ step: 2, bonusGranted: true });
  manager.updateSettings({
    preset: 'ultra',
    volume: 0.2,
    musicVolume: 0.1,
    sfxVolume: 0.15,
    voiceVolume: 0.25,
    steeringSensitivity: 'high',
    lookSensitivity: 'high',
    invertY: true,
    hudColorScheme: 'light',
    touchControls: 'on',
    aimAssist: false,
  });
  const defaults = manager.resetSettings();
  assert.equal(defaults.preset, 'medium');
  assert.equal(defaults.volume, 0.7);
  assert.equal(defaults.steeringSensitivity, 'normal');
  assert.equal(defaults.lookSensitivity, 'normal');
  assert.equal(defaults.invertY, false);
  assert.equal(defaults.hudColorScheme, 'standard');
  assert.equal(defaults.touchControls, 'auto');
  assert.equal(defaults.aimAssist, true);
  assert.equal(defaults.musicVolume, 0.45);
  assert.equal(defaults.sfxVolume, 0.85);
  assert.equal(defaults.voiceVolume, 0.8);
  assert.equal(defaults.hintsEnabled, true);
  assert.equal(manager.state.player.cash, 4321, 'Bargeld bleibt erhalten');
  assert.equal(manager.state.tutorial.step, 2, 'Tutorial-Fortschritt bleibt erhalten');

  manager.save('settings');
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.settings.hudColorScheme, 'standard');
  assert.equal(reloaded.state.player.cash, 4321);
});

test('Neues Spiel behält Einstellungen, setzt aber das Tutorial auf Schritt 0 zurück', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  manager.updateSettings({ hudColorScheme: 'contrast', invertY: true });
  manager.updateTutorial({ completed: true, step: TUTORIAL_TOTAL_STEPS, bonusGranted: true });
  manager.resetProgress();
  assert.equal(manager.state.settings.hudColorScheme, 'contrast');
  assert.equal(manager.state.settings.invertY, true);
  assert.equal(manager.state.tutorial.completed, false);
  assert.equal(manager.state.tutorial.step, 0);
  assert.equal(manager.state.tutorial.bonusGranted, false);
  manager.save('manual');
  const loaded = manager.reload();
  assert.equal(loaded.status, 'ok');
  assert.equal(storage.getItem(SAVE_KEY) !== null, true);
});
