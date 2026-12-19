import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SAVE_KEY,
  SAVE_VERSION,
  SaveManager,
  createDefaultSave,
  migrateSave,
  sanitizeSave,
  type StorageLike,
} from './SaveManager.ts';
import { createDefaultStoryState, migrateStorySave } from '../story/storyState.ts';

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

test('SAVE_VERSION ist 3 und neue Spielstände enthalten Story-Zustand und Nebenmissionen', () => {
  assert.equal(SAVE_VERSION, 3);
  const save = createDefaultSave(123);
  assert.equal(save.version, 3);
  assert.deepEqual(save.story, createDefaultStoryState());
  assert.equal(save.garage.owned.includes('kestrel240'), true);
  assert.equal(save.sideMissions.lastPlayed, null);
  assert.equal(Object.keys(save.sideMissions.completed).length, 11);
});

test('Migration v1 → v2 erhält garage, tuning, carView und unbekannte Felder', () => {
  const storage = new MemoryStorage();
  const v1 = {
    version: 1,
    savedAt: 1000,
    player: { x: 10, y: 0, z: -5, heading: 1, health: 80, armor: 20, cash: 1234, stamina: 70 },
    weapons: { active: 'pistol', owned: ['fists', 'pistol'], slots: {} },
    wanted: { level: 1, heat: 0.2, inPursuit: false },
    vehicle: { id: 'kestrel240_1', name: 'Kestrel 240', health: 90, x: 10, y: 0, z: -5, heading: 1, color: 0x112233 },
    time: { hours: 20, day: 2 },
    missions: { completed: ['delivery', 'heist'], failed: [], active: null, checkpointIndex: 0, timeLeftSec: 0 },
    pickups: { collected: ['p1'] },
    stats: { playTimeSec: 50, distanceM: 900, shotsFired: 3, missionsCompleted: 2 },
    settings: {
      preset: 'high',
      volume: 0.5,
      touchControls: 'auto',
      aimAssist: true,
      steeringSensitivity: 'normal',
      lookSensitivity: 'low',
      carCameraDistance: 'far',
      carView: 'interior',
      joystickMode: 'analog',
      vibration: true,
    },
    weather: { kind: 'rain', auto: false },
    achievements: { firstJob: true },
    garage: {
      owned: ['kestrel240', 'viperaRS'],
      tuning: {
        kestrel240: { color: 0x00ff00, spoiler: 'sport' },
      },
      lackierereiNotiz: 'behalten',
    },
    customModData: { version: 7, flags: ['a', 'b'] },
  };
  storage.setItem(SAVE_KEY, JSON.stringify(v1));

  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.status, 'ok');
  const loaded = manager.state;
  assert.equal(loaded.version, 3);
  // Bekannte Felder bleiben erhalten.
  assert.equal(loaded.settings.carView, 'interior');
  assert.equal(loaded.settings.lookSensitivity, 'low');
  assert.equal(loaded.garage.owned.includes('viperaRS'), true);
  assert.equal(loaded.garage.owned.includes('kestrel240'), true);
  assert.equal(loaded.garage.tuning.kestrel240?.color, 0x00ff00);
  assert.equal((loaded.garage as unknown as Record<string, unknown>).lackierereiNotiz, 'behalten');
  assert.equal(loaded.weather.kind, 'rain');
  assert.equal(loaded.weather.auto, false);
  assert.equal(loaded.achievements.firstJob, true);
  assert.equal(loaded.player.cash, 1234);
  // Unbekannte Felder überleben die Migration.
  assert.deepEqual((loaded as unknown as Record<string, unknown>).customModData, {
    version: 7,
    flags: ['a', 'b'],
  });
  // Erledigte Missionen werden als erledigte Beats übernommen.
  assert.equal(loaded.story.completedBeats.includes('ch1-mission-delivery'), true);
  assert.equal(loaded.story.completedBeats.includes('ch2-mission-heist'), true);
  assert.equal(loaded.story.completedBeats.includes('ch2-mission-shadow'), false);
  assert.equal(loaded.story.finished, false);

  // Speichern schreibt Version 3 und behält unbekannte Felder auch danach.
  manager.save('manual');
  const raw = JSON.parse(storage.getItem(SAVE_KEY) ?? '{}') as Record<string, unknown>;
  assert.equal(raw.version, 3);
  assert.deepEqual(raw.customModData, { version: 7, flags: ['a', 'b'] });
  assert.ok(raw.story);
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.status, 'ok');
  assert.equal(reloaded.state.garage.owned.includes('viperaRS'), true);
  assert.equal(reloaded.state.settings.carView, 'interior');
  assert.equal(reloaded.state.story.completedBeats.includes('ch1-mission-delivery'), true);
});

test('Migration eines v1-Stands mit laufendem Cursor auf erledigter Mission rückt weiter', () => {
  const story = migrateStorySave(
    { chapterIndex: 0, beatIndex: 3, completedBeats: [], started: true },
    ['delivery'],
  );
  // beatIndex 3 = ch1-mission-delivery; da erledigt, zeigt der Cursor auf den Beat danach.
  assert.ok(story.completedBeats.includes('ch1-mission-delivery'));
  assert.equal(story.chapterIndex, 0);
  assert.equal(story.beatIndex, 4);
});

test('migrateSave gibt bei unbekannter Version null zurück; v2 wird auf v3 migriert', () => {
  assert.equal(migrateSave(null), null);
  assert.equal(migrateSave('kaputt'), null);
  assert.equal(migrateSave({ version: 42 }), null);
  assert.equal(migrateSave({ version: 0 }), null);
  const v2 = { version: 2, foo: 'bar', story: createDefaultStoryState() };
  const migrated = migrateSave(v2);
  assert.ok(migrated);
  assert.equal(migrated!.version, 3);
  assert.equal(migrated!.foo, 'bar');
  assert.ok(migrated!.story);
  assert.ok(migrated!.sideMissions);
  // v2 mit vorhandenen Nebenmissions-Zählern behält diese.
  const withSide = migrateSave({
    version: 2,
    sideMissions: { completed: { 'kurier-nacht': 2 }, lastPlayed: 'kurier-nacht' },
  });
  assert.ok(withSide);
  assert.equal(withSide!.version, 3);
  assert.equal((withSide!.sideMissions as { completed: Record<string, number> }).completed['kurier-nacht'], 2);
});

test('sanitizeSave behält unbekannte Felder und repariert den Story-Zustand', () => {
  const state = sanitizeSave({
    version: 3,
    player: { cash: 77 },
    missions: { completed: ['shadow'] },
    story: { chapterIndex: 9, completedBeats: ['ch1-card', 'quatsch'], zusatz: true },
    geheimFeld: { tief: [1, 2, 3] },
  });
  assert.equal((state as unknown as Record<string, unknown>).geheimFeld !== undefined, true);
  assert.equal((state.story as unknown as Record<string, unknown>).zusatz, true);
  assert.equal(state.story.completedBeats.includes('ch1-card'), true);
  assert.equal(state.story.completedBeats.includes('quatsch'), false);
  assert.equal(state.story.completedBeats.includes('ch2-mission-shadow'), true);
  assert.equal(state.player.cash, 77);
});

test('v2-Spielstand mit Story wird geladen; unbekannte Version startet weiterhin neu', () => {
  const storage = new MemoryStorage();
  const save = createDefaultSave(5000);
  save.story.started = true;
  save.story.completedBeats = ['ch1-card'];
  save.story.chapterIndex = 0;
  save.story.beatIndex = 1;
  save.story.decisions = { kalle: 'decken' };
  save.story.endingsSeen = ['nachtfalter'];
  storage.setItem(SAVE_KEY, JSON.stringify(save));
  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.status, 'ok');
  assert.equal(manager.state.story.started, true);
  assert.deepEqual(manager.state.story.decisions, { kalle: 'decken' });
  assert.deepEqual(manager.state.story.endingsSeen, ['nachtfalter']);
  assert.equal(manager.state.story.beatIndex, 1);

  const oldStorage = new MemoryStorage();
  oldStorage.setItem(SAVE_KEY, JSON.stringify({ version: 99, player: { cash: 5 } }));
  const old = new SaveManager({ storage: oldStorage, browserTimer: false });
  assert.equal(old.status, 'version');
  assert.equal(old.state.player.cash, 500);
});

test('v2.9-Spielstand (Kapitel 1-3, altes Story-Feld) lädt weiter und bekommt Kapitel-4-6-Felder additiv', () => {
  const storage = new MemoryStorage();
  const oldStory = {
    started: false,
    finished: true,
    chapterIndex: 3,
    beatIndex: 0,
    completedBeats: ['ch1-card', 'ch3-decision-finale', 'ch3-ending'],
    decisions: { kalle: 'verpfeifen', finale: 'aussage' },
    ending: 'kronzeuge',
    endingsSeen: ['kronzeuge'],
    attempts: {},
    skippedMissions: [],
  };
  storage.setItem(
    SAVE_KEY,
    JSON.stringify({
      version: 2,
      savedAt: 123,
      player: { cash: 4321 },
      missions: { completed: ['delivery', 'shadow', 'heist', 'race', 'escape'] },
      story: oldStory,
    }),
  );
  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.status, 'ok');
  const story = manager.state.story;
  // Alte beendete Stände (6 Kapitel) bleiben erhalten und können Kapitel 7/8 weiterspielen.
  assert.equal(story.finished, false);
  assert.equal(story.started, true);
  assert.equal(story.ending, 'kronzeuge');
  assert.deepEqual(story.endingsSeen, ['kronzeuge']);
  assert.equal(story.completedBeats.includes('ch4-card'), false);
  assert.deepEqual(story.completedStoryMissions, []);
  assert.deepEqual(story.skippedStoryMissions, []);
  assert.deepEqual(story.chapterTimesSec, {});
  assert.equal(story.replayChapterIndex, null);
  assert.equal(story.replayBeatIndex, 0);
  // Gültige Beats bleiben erhalten, der entfernte ch3-ending wird sauber verworfen.
  assert.equal(story.completedBeats.includes('ch1-card'), true);
  assert.equal(story.completedBeats.includes('ch3-ending'), false);
  assert.equal(manager.state.player.cash, 4321);
});
