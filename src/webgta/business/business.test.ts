import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveManager, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { INTERIOR_BY_ID } from '../gameplay/interiorData.ts';
import {
  BUSINESS_DEFS,
  BUSINESS_ORDER,
  businessDoor,
  businessForInterior,
  buyBusiness,
  collectAllBusinesses,
  collectBusiness,
  completeBusinessTask,
  createDefaultBusinessSave,
  dailyFullIncome,
  dailyIncome,
  getBusinessView,
  isBusinessId,
  MAX_BUSINESS_LEVEL,
  nextUpgradeCost,
  sanitizeBusinessSave,
  syncBusinessDays,
  totalPendingBusinessIncome,
  upgradeBusiness,
  type BusinessSave,
} from './businessData.ts';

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

test('Firmen: sechs kaufbare Betriebe mit Preis, Lage, Innenraum/Tresen und Aufgabe', () => {
  assert.equal(BUSINESS_ORDER.length, 6);
  assert.deepEqual([...BUSINESS_ORDER].sort(), ['imbiss', 'kiosk', 'nachtclub', 'pfandleihe', 'waschanlage', 'werkstatt']);
  const interiors = new Set<string>();
  for (const id of BUSINESS_ORDER) {
    const def = BUSINESS_DEFS[id];
    assert.ok(isBusinessId(id));
    assert.ok(def.price > 0, `${id}: Kaufpreis`);
    assert.ok(def.income.length === 3, `${id}: drei Ausbaustufen`);
    assert.ok(def.income[0]! < def.income[1]! && def.income[1]! < def.income[2]!, `${id}: mehr Ertrag je Stufe`);
    assert.ok(def.upgradeCosts[0]! > 0 && def.upgradeCosts[1]! > 0, `${id}: Ausbaukosten`);
    assert.ok(def.task.durationSec >= 10 && def.task.durationSec <= 20, `${id}: Aufgabe 10–20 s`);
    assert.ok(def.task.label.length > 0);
    const interior = INTERIOR_BY_ID[def.interior];
    assert.ok(interior, `${id}: Innenraum fehlt`);
    assert.ok(Math.abs(def.station.x) < interior.width / 2 && Math.abs(def.station.z) < interior.depth / 2, `${id}: Tresen im Raum`);
    assert.equal(businessForInterior(def.interior), id);
    interiors.add(def.interior);
    const door = businessDoor(id);
    assert.equal(door.x, interior.doorX);
    assert.equal(door.z, interior.doorZ);
    assert.ok(def.district.length > 0);
  }
  assert.equal(interiors.size, 6, 'jeder Betrieb hat einen eigenen Innenraum');
  const kinds = new Set(BUSINESS_ORDER.map((id) => BUSINESS_DEFS[id].kindLabel));
  assert.equal(kinds.size, 6);
  for (const kind of ['Kiosk', 'Imbiss', 'Waschanlage', 'Werkstatt', 'Pfandleihe', 'Nachtclub']) {
    assert.ok(kinds.has(kind), `${kind} fehlt`);
  }
});

test('Firmen: Kauf zieht Geld ab, nur einmal, und nicht ohne Geld', () => {
  const start = createDefaultBusinessSave();
  const poor = buyBusiness(start, 'kiosk', 1, 100);
  assert.equal(poor.ok, false);
  assert.equal(poor.cashDelta, 0);
  assert.equal(poor.save.businesses.kiosk.owned, false);

  const bought = buyBusiness(start, 'kiosk', 1, 5000);
  assert.equal(bought.ok, true);
  assert.equal(bought.cashDelta, -BUSINESS_DEFS.kiosk.price);
  assert.equal(bought.save.businesses.kiosk.owned, true);
  assert.equal(bought.save.businesses.kiosk.level, 1);
  // Alter Stand bleibt unverändert (rein).
  assert.equal(start.businesses.kiosk.owned, false);

  const again = buyBusiness(bought.save, 'kiosk', 1, 99999);
  assert.equal(again.ok, false);
  assert.equal(again.cashDelta, 0);

  // Alle sechs Betriebe sind kaufbar.
  let save = createDefaultBusinessSave();
  for (const id of BUSINESS_ORDER) {
    const result = buyBusiness(save, id, 1, 1e6);
    assert.equal(result.ok, true, `${id} kaufbar`);
    save = result.save;
  }
  assert.equal(BUSINESS_ORDER.filter((id) => save.businesses[id].owned).length, 6);
});

test('Firmen: Ausbau in zwei Stufen erhöht den Tagesertrag und kostet Geld', () => {
  const bought = buyBusiness(createDefaultBusinessSave(), 'imbiss', 1, 10000);
  let save = bought.save;
  const baseIncome = dailyFullIncome('imbiss', 1);
  assert.equal(baseIncome, BUSINESS_DEFS.imbiss.income[0]);

  const poor = upgradeBusiness(save, 'imbiss', 1, 100);
  assert.equal(poor.ok, false);
  assert.equal(poor.cashDelta, 0);
  assert.equal(poor.save.businesses.imbiss.level, 1);

  const up1 = upgradeBusiness(save, 'imbiss', 1, 10000);
  assert.equal(up1.ok, true);
  assert.equal(up1.cashDelta, -BUSINESS_DEFS.imbiss.upgradeCosts[0]);
  assert.equal(up1.save.businesses.imbiss.level, 2);
  assert.equal(dailyFullIncome('imbiss', 2), BUSINESS_DEFS.imbiss.income[1]);
  assert.ok(dailyFullIncome('imbiss', 2) > baseIncome);
  save = up1.save;

  const up2 = upgradeBusiness(save, 'imbiss', 1, 10000);
  assert.equal(up2.ok, true);
  assert.equal(up2.cashDelta, -BUSINESS_DEFS.imbiss.upgradeCosts[1]);
  assert.equal(up2.save.businesses.imbiss.level, MAX_BUSINESS_LEVEL);
  assert.equal(dailyFullIncome('imbiss', 3), BUSINESS_DEFS.imbiss.income[2]);
  save = up2.save;

  const maxed = upgradeBusiness(save, 'imbiss', 1, 1e6);
  assert.equal(maxed.ok, false);
  assert.equal(nextUpgradeCost('imbiss', 3), null);
  assert.equal(save.businesses.imbiss.level, 3);

  // Nicht gekaufte Betriebe lassen sich nicht ausbauen.
  const unowned = upgradeBusiness(createDefaultBusinessSave(), 'nachtclub', 1, 1e6);
  assert.equal(unowned.ok, false);
});

test('Firmen: Tagesertrag je Tag und Stufe, Aufgabe gibt vollen Ertrag, sonst weniger', () => {
  // Kein Betrieb → nichts.
  const empty = syncBusinessDays(createDefaultBusinessSave(), 5);
  assert.equal(totalPendingBusinessIncome(empty), 0);

  let save = buyBusiness(createDefaultBusinessSave(), 'kiosk', 1, 5000).save;
  // Tag 1 abgeschlossen (ohne Aufgabe): nur der verminderte Betrag.
  const afterDay1 = syncBusinessDays(save, 2);
  assert.equal(afterDay1.lastSettledDay, 1);
  const reduced = dailyIncome('kiosk', 1, false);
  assert.equal(reduced, Math.round(dailyFullIncome('kiosk', 1) * 0.4));
  assert.ok(reduced < dailyFullIncome('kiosk', 1));
  assert.equal(afterDay1.businesses.kiosk.pending, reduced);
  save = afterDay1;

  // Tag 2: Aufgabe erledigt → voller Tagesertrag.
  const task = completeBusinessTask(save, 'kiosk', 2);
  assert.equal(task.ok, true);
  assert.equal(task.save.businesses.kiosk.lastTaskDay, 2);
  save = syncBusinessDays(task.save, 3);
  assert.equal(save.businesses.kiosk.pending, reduced + dailyFullIncome('kiosk', 1));

  // Aufgabe nur einmal pro Tag.
  const twice = completeBusinessTask(save, 'kiosk', 2);
  assert.equal(twice.ok, false);
  const nextDay = completeBusinessTask(save, 'kiosk', 3);
  assert.equal(nextDay.ok, true);

  // Mehrere Tage auf einmal (z. B. Schlafen): Tag 3 mit Aufgabe, Tag 4 ohne.
  const jumped = syncBusinessDays(nextDay.save, 5);
  const expected =
    reduced + dailyFullIncome('kiosk', 1) + dailyFullIncome('kiosk', 1) + reduced;
  assert.equal(jumped.businesses.kiosk.pending, expected);
  assert.equal(jumped.lastSettledDay, 4);

  // Ausbau vor Tageswechsel: der Tag zählt mit neuer Stufe.
  let upgraded = buyBusiness(createDefaultBusinessSave(), 'nachtclub', 1, 50000).save;
  upgraded = upgradeBusiness(upgraded, 'nachtclub', 1, 50000).save;
  assert.equal(upgraded.businesses.nachtclub.level, 2);
  const closed = syncBusinessDays(upgraded, 2);
  assert.equal(closed.businesses.nachtclub.pending, dailyIncome('nachtclub', 2, false));
});

test('Firmen: Einnahmen werden nicht still gutgeschrieben, sondern beim Abholen ausgezahlt', () => {
  let save = buyBusiness(createDefaultBusinessSave(), 'waschanlage', 1, 10000).save;
  save = completeBusinessTask(save, 'waschanlage', 1).save;
  save = syncBusinessDays(save, 2);
  const pending = save.businesses.waschanlage.pending;
  assert.equal(pending, dailyFullIncome('waschanlage', 1));
  // Abholen zahlt genau den offenen Betrag aus und setzt ihn auf 0.
  const collected = collectBusiness(save, 'waschanlage', 2);
  assert.equal(collected.ok, true);
  assert.equal(collected.cashDelta, pending);
  assert.equal(collected.save.businesses.waschanlage.pending, 0);
  // Zweites Abholen am selben Tag bringt nichts.
  const again = collectBusiness(collected.save, 'waschanlage', 2);
  assert.equal(again.ok, false);
  assert.equal(again.cashDelta, 0);
  // Nicht gekaufte Betriebe zahlen nichts aus.
  const unowned = collectBusiness(createDefaultBusinessSave(), 'kiosk', 2);
  assert.equal(unowned.ok, false);
  assert.equal(unowned.cashDelta, 0);
});

test('Firmen: alle offenen Einnahmen auf einmal abholen', () => {
  let save = createDefaultBusinessSave();
  save = buyBusiness(save, 'kiosk', 1, 10000).save;
  save = buyBusiness(save, 'imbiss', 1, 10000).save;
  save = completeBusinessTask(save, 'kiosk', 1).save;
  save = syncBusinessDays(save, 2);
  const expected = dailyFullIncome('kiosk', 1) + dailyIncome('imbiss', 1, false);
  assert.equal(totalPendingBusinessIncome(save), expected);
  const all = collectAllBusinesses(save, 2);
  assert.equal(all.ok, true);
  assert.equal(all.cashDelta, expected);
  assert.equal(totalPendingBusinessIncome(all.save), 0);
  assert.equal(collectAllBusinesses(all.save, 2).ok, false);
});

test('Firmen: Save additiv – alte Spielstände laden weiter, Firmen bleiben erhalten', () => {
  // Alter Spielstand ohne businesses-Feld.
  const oldRaw = { version: 3, time: { hours: 12, day: 7 }, player: { cash: 2500 } };
  const sanitized = sanitizeSave(oldRaw);
  assert.equal(sanitized.businesses.businesses.kiosk.owned, false);
  assert.equal(totalPendingBusinessIncome(sanitized.businesses), 0);
  assert.equal(sanitized.player.cash, 2500);
  // Unbekannte/kaputte Firmen-Daten werden bereinigt.
  const broken = sanitizeBusinessSave({
    lastSettledDay: -5,
    businesses: {
      kiosk: { owned: true, level: 99, pending: 500, lastTaskDay: 3, totalEarned: 500 },
      imbiss: { owned: false, level: 3, pending: 800 },
    },
  });
  assert.equal(broken.lastSettledDay, 0);
  assert.equal(broken.businesses.kiosk.level, 3);
  assert.equal(broken.businesses.kiosk.pending, 500);
  assert.equal(broken.businesses.imbiss.level, 1);
  assert.equal(broken.businesses.imbiss.pending, 0);
  assert.equal(broken.businesses.nachtclub.owned, false);

  // Voller Speichern/Laden-Durchlauf mit SaveManager.
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  manager.resetProgress();
  let state: BusinessSave = manager.state.businesses;
  state = buyBusiness(state, 'pfandleihe', 1, 50000).save;
  state = upgradeBusiness(state, 'pfandleihe', 1, 50000).save;
  state = completeBusinessTask(state, 'pfandleihe', 1).save;
  state = syncBusinessDays(state, 2);
  manager.updateBusinesses(state);
  manager.save('manual');

  const reloaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  const loaded = reloaded.reload();
  assert.equal(loaded.status, 'ok');
  assert.equal(loaded.state.businesses.businesses.pfandleihe.owned, true);
  assert.equal(loaded.state.businesses.businesses.pfandleihe.level, 2);
  assert.equal(loaded.state.businesses.businesses.pfandleihe.lastTaskDay, 1);
  assert.equal(loaded.state.businesses.businesses.pfandleihe.pending, dailyFullIncome('pfandleihe', 2));
  assert.equal(loaded.state.businesses.lastSettledDay, 1);
  // Ansicht nach dem Laden stimmt.
  const view = getBusinessView(loaded.state.businesses, 'pfandleihe', 2);
  assert.equal(view.owned, true);
  assert.equal(view.pending, dailyFullIncome('pfandleihe', 2));
  // Neues Spiel setzt Firmen zurück.
  reloaded.resetGarage();
  assert.equal(reloaded.state.businesses.businesses.pfandleihe.owned, false);
  assert.equal(totalPendingBusinessIncome(reloaded.state.businesses), 0);
});

test('Firmen: kompletter Ablauf Tag 1 kaufen, Aufgabe, Tag 2 abholen, ausbauen', () => {
  const day1Cash = 10000;
  const bought = buyBusiness(createDefaultBusinessSave(), 'werkstatt', 1, day1Cash);
  assert.equal(bought.ok, true);
  const cashAfterBuy = day1Cash + bought.cashDelta;
  const task = completeBusinessTask(bought.save, 'werkstatt', 1);
  assert.equal(task.ok, true);
  const day2 = syncBusinessDays(task.save, 2);
  assert.equal(day2.businesses.werkstatt.pending, dailyFullIncome('werkstatt', 1));
  const collected = collectBusiness(day2, 'werkstatt', 2);
  assert.equal(collected.ok, true);
  const cashAfterCollect = cashAfterBuy + collected.cashDelta;
  assert.equal(cashAfterCollect, day1Cash - BUSINESS_DEFS.werkstatt.price + dailyFullIncome('werkstatt', 1));
  const upgraded = upgradeBusiness(collected.save, 'werkstatt', 2, cashAfterCollect);
  assert.equal(upgraded.ok, true);
  assert.equal(upgraded.save.businesses.werkstatt.level, 2);
  assert.ok(getBusinessView(upgraded.save, 'werkstatt', 2).maxLevel === false);
});
