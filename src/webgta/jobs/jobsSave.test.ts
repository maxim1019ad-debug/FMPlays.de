import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveManager, SAVE_KEY, type StorageLike } from '../save/SaveManager.ts';
import { createDefaultJobsSave, JOB_DEFS, JOB_ORDER } from './jobTypes.ts';

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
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

test('Save: alter nebelhafen.save.v1 ohne jobs laedt weiter und bekommt Standardwerte', () => {
  const storage = new MemoryStorage();
  // Altes Save (Version 2, vor v2.6) – ohne jobs-Feld.
  storage.setItem(
    SAVE_KEY,
    JSON.stringify({
      version: 2,
      savedAt: 123,
      player: { x: 10, y: 0, z: 20, heading: 0, health: 90, armor: 10, cash: 777, stamina: 80, medkits: 1 },
      missions: { completed: ['race'], failed: [], active: null, checkpointIndex: 0, timeLeftSec: 0, packageCondition: 100 },
      stats: { missionsCompleted: 1 },
    }),
  );
  const manager = new SaveManager({ storage, browserTimer: false, now: () => 1000 });
  const result = manager.load();
  assert.equal(result.status, 'ok');
  assert.equal(result.state.player.cash, 777);
  assert.deepEqual(result.state.jobs, createDefaultJobsSave());
  assert.equal(result.state.jobs.active, null);
  manager.dispose();
});

test('Save: Job-Fortschritt (erledigt, Bestzeiten, aktiver Heist) bleibt unter nebelhafen.save.v1 erhalten', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false, now: () => 1000 });
  manager.updateJobs({
    completed: { 'race-city': 2, taxi: 1, unbekannt: 5 },
    bestTimes: { 'race-city': 62.34, 'race-harbor': 71.5, taxi: 10 },
    active: {
      id: 'heist-neon',
      stage: 'loot',
      step: 0,
      timeLeftSec: 300,
      earned: 0,
      alarmTriggered: true,
      raceElapsedSec: 0,
    },
  });
  assert.equal(manager.save('mission'), true);
  const raw = JSON.parse(storage.getItem(SAVE_KEY)!) as Record<string, unknown>;
  assert.equal(raw.version, 2, 'SAVE_VERSION bleibt 2 (additive Änderung)');
  assert.ok(raw.jobs, 'jobs-Feld wird gespeichert');

  const reloaded = new SaveManager({ storage, browserTimer: false, now: () => 2000 });
  const result = reloaded.reload();
  assert.equal(result.status, 'ok');
  assert.equal(result.state.jobs.completed['race-city'], 2);
  assert.equal(result.state.jobs.completed.taxi, 1);
  assert.equal(result.state.jobs.completed['unbekannt'], undefined);
  assert.equal(result.state.jobs.bestTimes['race-city'], 62.34);
  assert.equal(result.state.jobs.bestTimes['race-harbor'], 71.5);
  assert.equal(result.state.jobs.bestTimes.taxi, undefined, 'nur Rennen speichern Bestzeiten');
  assert.equal(result.state.jobs.active?.id, 'heist-neon');
  assert.equal(result.state.jobs.active?.stage, 'loot');
  assert.equal(result.state.jobs.active?.alarmTriggered, true);
  assert.equal(result.state.jobs.active?.timeLeftSec, 300);
  reloaded.dispose();
  manager.dispose();
});

test('Save: Jobs und Missionen bleiben getrennt (Missionen unverändert)', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false, now: () => 1000 });
  manager.updateJobs({ completed: { taxi: 3 } });
  manager.updateMissions({ completed: ['race', 'escape'] });
  assert.deepEqual(manager.state.missions.completed, ['race', 'escape']);
  assert.deepEqual(manager.state.jobs.completed, { taxi: 3 });
  assert.equal(JOB_ORDER.length, 8);
  for (const id of JOB_ORDER) assert.ok(JOB_DEFS[id].start.label.length > 0);
  manager.dispose();
});
