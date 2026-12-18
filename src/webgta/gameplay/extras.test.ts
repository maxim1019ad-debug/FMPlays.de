import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveManager, type StorageLike } from '../save/SaveManager.ts';
import {
  KIEZPAKETE,
  KIEZPAKET_ALL_REWARD,
  KIEZPAKET_COUNT,
  KIEZPAKET_MINIMAP_RANGE,
  KIEZPAKET_REWARD,
  KiezpaketeState,
  TAXI_DESTINATIONS,
  TAXI_MAX_TIME_SEC,
  TAXI_MIN_TIME_SEC,
  TAXI_STAND,
  TaxiJob,
  countCollectedKiezpakete,
  isKiezpaketNear,
  taxiJobReward,
  taxiTimeLimit,
} from './extrasData.ts';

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

test('Taxistand liegt in Neon Heights und Ziele sind in der Stadt', () => {
  assert.ok(TAXI_STAND.x < 0 && TAXI_STAND.x > -560, 'x in Neon Heights');
  assert.ok(TAXI_STAND.z < 0 && TAXI_STAND.z > -560, 'z in Neon Heights');
  assert.ok(TAXI_DESTINATIONS.length >= 6);
  for (const dest of TAXI_DESTINATIONS) {
    assert.ok(Math.abs(dest.x) <= 560 && Math.abs(dest.z) <= 700, `${dest.id} in der Welt`);
    assert.ok(dest.radius >= 8, `${dest.id} großzügiger Radius`);
  }
});

test('Zeitlimit liegt zwischen 60 und 90 Sekunden', () => {
  assert.equal(taxiTimeLimit(100), TAXI_MIN_TIME_SEC);
  assert.equal(taxiTimeLimit(99999), TAXI_MAX_TIME_SEC);
  for (const dest of TAXI_DESTINATIONS) {
    const limit = taxiTimeLimit(Math.hypot(dest.x - TAXI_STAND.x, dest.z - TAXI_STAND.z));
    assert.ok(limit >= TAXI_MIN_TIME_SEC && limit <= TAXI_MAX_TIME_SEC);
  }
});

test('Taxi-Job Ablauf: starten, Ziel erreichen, Belohnung', () => {
  const job = new TaxiJob();
  assert.equal(job.active, false);
  const dest = job.start(TAXI_STAND.x, TAXI_STAND.z);
  assert.ok(dest);
  assert.equal(job.active, true);
  assert.equal(job.destination?.id, dest.id);
  // Zweiter Start während der Fahrt wird abgelehnt.
  assert.equal(job.start(TAXI_STAND.x, TAXI_STAND.z), null);

  // Weit weg: läuft weiter.
  assert.equal(job.tick(1, dest.x + 100, dest.z + 100), 'none');
  assert.ok(job.timeLeftSec < job.timeLimitSec);

  // Ruhige Fahrt ohne Unfall.
  assert.equal(job.tick(1, dest.x + dest.radius - 0.5, dest.z), 'arrived');
  assert.equal(job.active, false);
  const reward = taxiJobReward(job.distanceM, job.timeLeftSec, job.timeLimitSec, job.crashes);
  assert.ok(reward.base >= 120 && reward.base <= 200, `Grundgeld ${reward.base}`);
  assert.ok(reward.tip > 0, 'Trinkgeld bei schneller Fahrt');
  assert.equal(reward.calmBonus, 25, 'Bonus für ruhige Fahrt');
  assert.equal(reward.total, reward.base + reward.timeBonus + reward.tip + reward.calmBonus);
  assert.ok(reward.total >= 120 && reward.total <= 350);
});

test('Taxi-Job: nächstes Ziel wechselt (wiederholbar)', () => {
  const job = new TaxiJob();
  const first = job.start(TAXI_STAND.x, TAXI_STAND.z);
  assert.ok(first);
  job.tick(0.1, first.x, first.z);
  const second = job.start(TAXI_STAND.x, TAXI_STAND.z);
  assert.ok(second);
  assert.notEqual(second.id, first.id);
  assert.equal(second.id, TAXI_DESTINATIONS[(TAXI_DESTINATIONS.indexOf(first) + 1) % TAXI_DESTINATIONS.length]!.id);
});

test('Taxi-Job: Zeitablauf ergibt timeout', () => {
  const job = new TaxiJob();
  const dest = job.start(TAXI_STAND.x, TAXI_STAND.z);
  assert.ok(dest);
  let result: string = 'none';
  let guard = 0;
  while (result === 'none' && guard < 500) {
    guard += 1;
    result = job.tick(1, dest.x + 500, dest.z + 500);
  }
  assert.equal(result, 'timeout');
  assert.equal(job.active, false);
  assert.equal(job.timeLeftSec, 0);
});

test('Taxi-Job: Belohnung sinkt bei langsamer Fahrt und Unfällen', () => {
  const fast = taxiJobReward(600, 55, 70, 0);
  const slow = taxiJobReward(600, 5, 70, 0);
  assert.ok(fast.total > slow.total);
  assert.equal(slow.tip, 0, 'kein Trinkgeld bei knapper Zeit');
  const crash = taxiJobReward(600, 55, 70, 2);
  assert.equal(crash.calmBonus, 0);
  assert.equal(fast.calmBonus, 25);
  assert.equal(fast.base, crash.base);
});

test('Kiezpakete: 25 feste Pakete in allen vier Distrikten', () => {
  assert.equal(KIEZPAKET_COUNT, 25);
  assert.equal(KIEZPAKETE.length, KIEZPAKET_COUNT);
  const districts = new Set(KIEZPAKETE.map((p) => p.district));
  assert.deepEqual([...districts].sort(), ['beach', 'downtown', 'industrial', 'residential']);
  const ids = new Set(KIEZPAKETE.map((p) => p.id));
  assert.equal(ids.size, KIEZPAKET_COUNT, 'IDs eindeutig');
  for (const p of KIEZPAKETE) {
    assert.ok(Math.abs(p.x) <= 560 && Math.abs(p.z) <= 700, `${p.id} in der Welt`);
    assert.ok(!(Math.abs(Math.abs(p.x) - 560) < 12 || Math.abs(Math.abs(p.z) - 560) < 12), `${p.id} nicht auf der Ringautobahn`);
  }
});

test('Kiezpakete: Einsammeln gibt 25 $, kein Doppel-Einsammeln, alle = +500 $', () => {
  const state = new KiezpaketeState();
  const first = KIEZPAKETE[0]!;
  const collected = state.collect(first.id);
  assert.ok(collected.ok);
  if (!collected.ok) return;
  assert.equal(collected.cash, KIEZPAKET_REWARD);
  assert.equal(collected.count, 1);
  assert.equal(collected.allDone, false);
  assert.equal(state.collect(first.id).ok, false, 'kein Doppel-Einsammeln');
  assert.equal(state.collect('unbekannt').ok, false);

  for (let i = 1; i < KIEZPAKETE.length; i += 1) {
    const result = state.collect(KIEZPAKETE[i]!.id);
    assert.ok(result.ok);
    if (!result.ok) return;
    if (i === KIEZPAKETE.length - 1) {
      assert.equal(result.allDone, true);
      assert.equal(result.cash, KIEZPAKET_REWARD + KIEZPAKET_ALL_REWARD);
    } else {
      assert.equal(result.allDone, false);
      assert.equal(result.cash, KIEZPAKET_REWARD);
    }
  }
  assert.equal(state.count, KIEZPAKET_COUNT);
  assert.equal(state.allCollected(), true);
});

test('Kiezpakete: Nähe für Minimap (60 m)', () => {
  assert.equal(isKiezpaketNear(0, 0, 59, 0), true);
  assert.equal(isKiezpaketNear(0, 0, 60, 0), true);
  assert.equal(isKiezpaketNear(0, 0, 61, 0), false);
  assert.equal(KIEZPAKET_MINIMAP_RANGE, 60);
  assert.equal(countCollectedKiezpakete([KIEZPAKETE[0]!.id, KIEZPAKETE[0]!.id, 'x']), 1);
});

test('Kiezpakete & Taxi-Statistik überleben Speichern und Laden', () => {
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  save.addCollectedPickup(KIEZPAKETE[0]!.id);
  save.addCollectedPickup(KIEZPAKETE[1]!.id);
  save.addCollectedPickup(KIEZPAKETE[1]!.id);
  save.updateStats({ taxiJobs: 3 });
  assert.equal(save.save('manual'), true);

  const loaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(loaded.status, 'ok');
  assert.deepEqual(loaded.state.pickups.collected, [KIEZPAKETE[0]!.id, KIEZPAKETE[1]!.id]);
  assert.equal(loaded.state.stats.taxiJobs, 3);

  // Nach Neuladen erscheinen gesammelte Pakete nicht wieder.
  const state = new KiezpaketeState();
  state.syncFromSave(loaded.state.pickups.collected);
  assert.equal(state.has(KIEZPAKETE[0]!.id), true);
  assert.equal(state.has(KIEZPAKETE[2]!.id), false);
  assert.equal(state.collect(KIEZPAKETE[0]!.id).ok, false);
  assert.equal(state.count, 2);

  // Standard-Save hat 0 Taxifahrten.
  const fresh = new SaveManager({ storage: new MemoryStorage(), now: () => 0, browserTimer: false });
  assert.equal(fresh.state.stats.taxiJobs, 0);
});
