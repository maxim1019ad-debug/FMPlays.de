import assert from 'node:assert/strict';
import test from 'node:test';
import { SAVE_KEY, SaveManager, type StorageLike } from '../save/SaveManager';

function memoryStorage(initial?: Record<string, string>): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

test('Neuer Spielstand enthält leere NPC-Listen', () => {
  const storage = memoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  assert.deepEqual(save.state.npcs, { met: [], completed: [], gifts: [] });
});

test('Gesprochene NPCs, erledigte Dialoge und Tipps werden gespeichert und geladen', () => {
  const storage = memoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  assert.equal(save.markNpcMet('rico'), true);
  assert.equal(save.markNpcMet('rico'), false);
  assert.equal(save.markNpcCompleted('rico'), true);
  assert.equal(save.markNpcGift('rico'), true);
  assert.equal(save.hasNpcGift('rico'), true);
  assert.equal(save.hasMetNpc('rico'), true);
  assert.equal(save.markNpcMet('unbekannter-npc'), false);
  assert.equal(save.markNpcGift('unbekannter-npc'), false);
  assert.equal(save.save('manual'), true);

  const raw = JSON.parse(storage.data.get(SAVE_KEY)!) as { npcs?: unknown; version?: number };
  assert.equal(raw.version, 2);
  assert.deepEqual(raw.npcs, { met: ['rico'], completed: ['rico'], gifts: ['rico'] });

  const again = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(again.status, 'ok');
  assert.deepEqual(again.state.npcs, { met: ['rico'], completed: ['rico'], gifts: ['rico'] });
});

test('Alter Spielstand (Version 1, ohne npcs) lädt weiter und bekommt leere NPC-Listen', () => {
  const oldSave = {
    version: 1,
    savedAt: 500,
    player: { x: 12, z: -34, heading: 0.5, health: 80, armor: 10, cash: 777, stamina: 90 },
    missions: { completed: ['delivery'], failed: [], active: null },
    settings: { preset: 'low' },
  };
  const storage = memoryStorage({ [SAVE_KEY]: JSON.stringify(oldSave) });
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  assert.equal(save.status, 'ok');
  assert.equal(save.state.version, 2);
  assert.equal(save.state.player.cash, 777);
  assert.deepEqual(save.state.npcs, { met: [], completed: [], gifts: [] });
});

test('Spielstand Version 2 ohne npcs-Feld und mit unbekannten NPC-IDs wird bereinigt', () => {
  const raw = {
    version: 2,
    savedAt: 123,
    npcs: { met: ['lena', 'quatsch', 'lena'], completed: ['fynn'], gifts: ['rosie', 42, 'abc'] },
  };
  const storage = memoryStorage({ [SAVE_KEY]: JSON.stringify(raw) });
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  assert.equal(save.status, 'ok');
  assert.deepEqual(save.state.npcs.met, ['lena']);
  assert.deepEqual(save.state.npcs.completed, ['fynn']);
  assert.deepEqual(save.state.npcs.gifts, ['rosie']);

  const storage2 = memoryStorage({ [SAVE_KEY]: JSON.stringify({ version: 2, savedAt: 5 }) });
  const save2 = new SaveManager({ storage: storage2, now: () => 1000, browserTimer: false });
  assert.deepEqual(save2.state.npcs, { met: [], completed: [], gifts: [] });
});

test('Neustart setzt NPC-Fortschritt zurück', () => {
  const storage = memoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  save.markNpcMet('mara');
  save.markNpcGift('mara');
  save.resetProgress();
  assert.deepEqual(save.state.npcs, { met: [], completed: [], gifts: [] });
});
