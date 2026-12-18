import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_TRAVEL_STEP_M, activePlayTimeDelta, travelDelta } from './playStats.ts';
import { SaveManager, type StorageLike } from './SaveManager.ts';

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

test('travelDelta zählt normale Bewegung, ignoriert ersten Frame und Teleports', () => {
  assert.equal(travelDelta(null, null, 10, 10), 0);
  assert.equal(travelDelta(0, 0, 3, 4), 5);
  assert.equal(travelDelta(0, 0, MAX_TRAVEL_STEP_M, 0), MAX_TRAVEL_STEP_M);
  assert.equal(travelDelta(0, 0, MAX_TRAVEL_STEP_M + 0.01, 0), 0);
  assert.equal(travelDelta(0, 0, Number.NaN, 0), 0);
  assert.equal(travelDelta(Number.POSITIVE_INFINITY, 0, 1, 1), 0);
});

test('activePlayTimeDelta zählt nur positive, endliche Frame-Zeiten', () => {
  assert.equal(activePlayTimeDelta(0), 0);
  assert.equal(activePlayTimeDelta(-1), 0);
  assert.equal(activePlayTimeDelta(Number.NaN), 0);
  assert.equal(activePlayTimeDelta(0.016), 0.016);
  assert.equal(activePlayTimeDelta(5), 1);
});

test('Statistik Distanz/Spielzeit wird gespeichert und nach Neuladen fortgeschrieben', () => {
  const storage = new MemoryStorage();
  const first = new SaveManager({ storage, browserTimer: false });
  assert.equal(first.state.stats.distanceM, 0);
  assert.equal(first.state.stats.playTimeSec, 0);
  first.updateStats({ distanceM: 123.4, playTimeSec: 42.5 });
  first.save('pause');

  const second = new SaveManager({ storage, browserTimer: false });
  assert.equal(second.status, 'ok');
  assert.equal(second.state.stats.distanceM, 123.4);
  assert.equal(second.state.stats.playTimeSec, 42.5);

  // Nach Neuladen weiterzählen (nicht zurücksetzen).
  second.updateStats({
    distanceM: second.state.stats.distanceM + 50,
    playTimeSec: second.state.stats.playTimeSec + 10,
  });
  assert.equal(second.state.stats.distanceM, 173.4);
  assert.equal(second.state.stats.playTimeSec, 52.5);
});
