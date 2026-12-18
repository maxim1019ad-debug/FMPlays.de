import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SAVE_KEY,
  SAVE_VERSION,
  SaveManager,
  sanitizeSave,
  type StorageLike,
} from '../save/SaveManager.ts';
import {
  SAFEHOUSES,
  SAFEHOUSE_BY_ID,
  SAFEHOUSE_IDS,
  advanceTimeForSleep,
  evaluateSafehouseEnter,
  evaluateSafehousePurchase,
  findNearbySafehouse,
  getSafehouseOverview,
  isSafehouseId,
  safehouseExitPosition,
  safehouseInteriorSpawn,
  type SafehouseId,
} from './safehouseData.ts';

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

test('Safehouses: mindestens 3 Wohnungen in verschiedenen Vierteln und Preisklassen', () => {
  assert.ok(SAFEHOUSES.length >= 3);
  assert.equal(new Set(SAFEHOUSES.map((def) => def.id)).size, SAFEHOUSES.length);
  assert.equal(new Set(SAFEHOUSES.map((def) => def.district)).size >= 3, true, 'verschiedene Viertel');
  assert.equal(new Set(SAFEHOUSES.map((def) => def.priceClass)).size, 3, 'guenstig, mittel, Penthouse');
  const prices = SAFEHOUSES.map((def) => def.price).sort((a, b) => a - b);
  assert.ok(prices[0]! < prices[1]! && prices[1]! < prices[2]!, 'Preisklassen steigen');
  for (const def of SAFEHOUSES) {
    assert.ok(def.name.length > 0 && def.shortName.length > 0 && def.district.length > 0);
    assert.ok(def.width >= 8 && def.depth >= 7 && def.height >= 2.8);
    assert.ok(def.radius >= 3);
  }
  assert.equal(SAFEHOUSE_BY_ID['bude-eisenkai'].priceClass, 'budget');
  assert.equal(SAFEHOUSE_BY_ID['wohnung-lagune'].priceClass, 'seaview');
  assert.equal(SAFEHOUSE_BY_ID['penthouse-heights'].priceClass, 'penthouse');
});

test('Wohnungstür: in Reichweite finden, Position vor der Tür und Startpunkt im Raum', () => {
  for (const def of SAFEHOUSES) {
    const near = findNearbySafehouse(def.doorX + 0.5, def.doorZ);
    assert.equal(near?.id, def.id);
    assert.equal(findNearbySafehouse(def.doorX + 40, def.doorZ), null);
    const exit = safehouseExitPosition(def);
    assert.ok(Math.hypot(exit.x - def.doorX, exit.z - def.doorZ) <= 1.5);
    assert.equal(exit.yaw, def.doorYaw);
    const spawn = safehouseInteriorSpawn(def);
    assert.ok(Math.abs(spawn.x) < def.width / 2);
    assert.ok(spawn.z < def.depth / 2 && spawn.z > -def.depth / 2);
  }
});

test('Kaufen: Geld abziehen, nur einmal kaufbar, zu wenig Geld blockiert', () => {
  const def = SAFEHOUSE_BY_ID['bude-eisenkai'];
  const ok = evaluateSafehousePurchase(def.id, { cash: 2000, owned: [] });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.cashDelta, -def.price);
    assert.equal(ok.id, def.id);
  }

  const poor = evaluateSafehousePurchase(def.id, { cash: def.price - 1, owned: [] });
  assert.equal(poor.ok, false);
  if (!poor.ok) assert.equal(poor.reason, 'poor');

  const owned = evaluateSafehousePurchase(def.id, { cash: 99999, owned: [def.id] });
  assert.equal(owned.ok, false);
  if (!owned.ok) assert.equal(owned.reason, 'owned');

  const unknown = evaluateSafehousePurchase('schloss', { cash: 99999, owned: [] });
  assert.equal(unknown.ok, false);
  if (!unknown.ok) assert.equal(unknown.reason, 'unknown');
});

test('Betreten/Verlassen: nur gekaufte Wohnung, nicht doppelt betreten', () => {
  const id: SafehouseId = 'wohnung-lagune';
  assert.equal(evaluateSafehouseEnter(id, { owned: [], inside: false }).ok, false);
  assert.equal(evaluateSafehouseEnter(id, { owned: [id], inside: false }).ok, true);
  const already = evaluateSafehouseEnter(id, { owned: [id], inside: true });
  assert.equal(already.ok, false);
  if (!already.ok) assert.equal(already.reason, 'already-inside');
  // Nach dem Verlassen (inside false) ist Betreten wieder erlaubt.
  assert.equal(evaluateSafehouseEnter(id, { owned: [id], inside: false }).ok, true);
  assert.equal(evaluateSafehouseEnter('gibts-nicht', { owned: [id, 'gibts-nicht' as SafehouseId], inside: false }).ok, false);
});

test('Schlafen spult die Zeit vor und zaehlt bei Mitternacht den Tag hoch', () => {
  const evening = advanceTimeForSleep(21.5, 1, 8);
  assert.equal(evening.hours, 5.5);
  assert.equal(evening.day, 2);
  const noon = advanceTimeForSleep(10, 3, 8);
  assert.equal(noon.hours, 18);
  assert.equal(noon.day, 3);
  assert.equal(advanceTimeForSleep(25, 1).hours, advanceTimeForSleep(1, 1).hours);
});

test('Safehouse-Speichern: Kauf und letzte Wohnung bleiben erhalten, Panels-Übersicht stimmt', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  manager.resetProgress();
  manager.updatePlayer({ cash: 6000 });
  manager.addOwnedSafehouse('bude-eisenkai');
  manager.addOwnedSafehouse('wohnung-lagune');
  assert.equal(manager.addOwnedSafehouse('wohnung-lagune'), false, 'nur einmal kaufbar');
  assert.deepEqual(manager.state.safehouses.owned, ['bude-eisenkai', 'wohnung-lagune']);
  assert.equal(manager.lastSafehouse, 'wohnung-lagune');
  assert.equal(manager.ownsSafehouse('penthouse-heights'), false);
  manager.save('safehouse');

  const reloaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(reloaded.status, 'ok');
  assert.deepEqual(reloaded.state.safehouses.owned, ['bude-eisenkai', 'wohnung-lagune']);
  assert.equal(reloaded.state.safehouses.last, 'wohnung-lagune');

  const overview = getSafehouseOverview(reloaded.state.safehouses.owned, reloaded.state.safehouses.last);
  assert.equal(overview.length, SAFEHOUSES.length);
  const lastItem = overview.find((item) => item.id === 'wohnung-lagune')!;
  assert.equal(lastItem.owned, true);
  assert.equal(lastItem.last, true);
  assert.ok(lastItem.hint.includes('Betreten'));
  const openItem = overview.find((item) => item.id === 'penthouse-heights')!;
  assert.equal(openItem.owned, false);
  assert.ok(openItem.hint.includes(String(SAFEHOUSE_BY_ID['penthouse-heights'].price)));

  // Letzte Wohnung darf nur gesetzt werden, wenn sie im Besitz ist.
  reloaded.setLastSafehouse('penthouse-heights');
  assert.equal(reloaded.state.safehouses.last, 'wohnung-lagune');
  reloaded.setLastSafehouse('bude-eisenkai');
  assert.equal(reloaded.lastSafehouse, 'bude-eisenkai');
});

test('Migration: alter nebelhafen.save.v1 ohne safehouses laedt weiter, neue Felder sind additiv', () => {
  const storage = new MemoryStorage();
  const legacyV1 = {
    version: 1,
    savedAt: 123,
    player: { x: 5, y: 0, z: -3, heading: 0.5, health: 70, armor: 10, cash: 2500, stamina: 80 },
    time: { hours: 12, day: 2 },
    garage: { owned: ['kestrel240'], tuning: {} },
    story: { chapterIndex: 0, beatIndex: 0, completedBeats: [], started: false },
  };
  storage.setItem(SAVE_KEY, JSON.stringify(legacyV1));
  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.status, 'ok');
  assert.equal(manager.state.version, SAVE_VERSION);
  assert.equal(manager.state.player.cash, 2500);
  assert.deepEqual(manager.state.safehouses, { owned: [], last: null });
  assert.equal(manager.lastSafehouse, null);

  // Kaputte/ fremde Wohnungsdaten werden bereinigt.
  const sanitized = sanitizeSave({
    version: 2,
    safehouses: { owned: ['bude-eisenkai', 'quatsch', 'bude-eisenkai'], last: 'penthouse-heights' },
  });
  assert.deepEqual(sanitized.safehouses, { owned: ['bude-eisenkai'], last: null });
  const fixedLast = sanitizeSave({
    version: 2,
    safehouses: { owned: ['bude-eisenkai', 'wohnung-lagune'], last: 'wohnung-lagune', extra: true },
  });
  assert.deepEqual(fixedLast.safehouses.owned, ['bude-eisenkai', 'wohnung-lagune']);
  assert.equal(fixedLast.safehouses.last, 'wohnung-lagune');

  assert.equal(SAFEHOUSE_IDS.every((id) => isSafehouseId(id)), true);
  assert.equal(isSafehouseId('quatsch'), false);
  // v1-Datei bleibt unter demselben Schluessel gespeichert.
  manager.save('safehouse');
  const raw = JSON.parse(storage.getItem(SAVE_KEY)!) as { safehouses?: unknown };
  assert.ok(raw.safehouses);
});
