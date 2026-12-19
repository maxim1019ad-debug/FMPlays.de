import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultCollectionSave, collectItem, type CollectionSave } from '../collections/collectionData.ts';
import {
  SAVE_KEY,
  SaveManager,
  createDefaultSave,
  sanitizeSave,
  type StorageLike,
} from '../save/SaveManager.ts';
import {
  COLLECTIBLE_SELL_PRICES,
  OFFER_DEFS,
  OFFER_BY_ID,
  SALE_RISK_BASE_CHANCE,
  SALE_RISK_WINDOW_SEC,
  TRANSPORTER_LOOT_PRICE,
  addTransporterLoot,
  carConditionRatio,
  collectibleSaleOffer,
  computeCarOffer,
  createDefaultFenceSave,
  inCarSaleBay,
  listSellableCollectibles,
  offerBoughtToday,
  offerOwned,
  offersForDay,
  purchaseOffer,
  recordCarSale,
  rollSaleRisk,
  saleRiskChance,
  sanitizeFenceSave,
  sellCollectible,
  sellTransporterLoot,
  type OfferId,
} from './fenceData.ts';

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

function findDayWith(id: OfferId): number {
  for (let day = 1; day <= 60; day += 1) {
    if (offersForDay(day).some((offer) => offer.id === id)) return day;
  }
  throw new Error(`Angebot ${id} nie gefunden`);
}

function findDayWithout(id: OfferId): number {
  for (let day = 1; day <= 60; day += 1) {
    if (!offersForDay(day).some((offer) => offer.id === id)) return day;
  }
  throw new Error(`Angebot ${id} immer gefunden`);
}

/* ---------------------------------------------------------------- Ankauf & Preislogik */

test('Ankauf: Preis sinkt mit Schaden und Fahndung, Topzustand ohne Fahndung bringt am meisten', () => {
  const base = { maxHealth: 120, statsSum: 9 };
  const perfect = computeCarOffer({ ...base, health: 120, wantedLevel: 0 });
  const damaged = computeCarOffer({ ...base, health: 50, wantedLevel: 0 });
  const wreck = computeCarOffer({ ...base, health: 10, wantedLevel: 0 });
  const wanted1 = computeCarOffer({ ...base, health: 120, wantedLevel: 1 });
  const wanted4 = computeCarOffer({ ...base, health: 120, wantedLevel: 4 });

  assert.ok(perfect.price > damaged.price, 'weniger Schaden = besserer Preis');
  assert.ok(damaged.price > wreck.price, 'Preis sinkt weiter bei mehr Schaden');
  assert.ok(perfect.price > wanted1.price, 'Fahndung senkt den Preis');
  assert.ok(wanted1.price > wanted4.price, 'mehr Fahndung = schlechterer Preis');
  assert.equal(perfect.conditionPct, 100);
  assert.equal(perfect.wantedLabel, 'keine Fahndung');
  assert.match(wanted4.wantedLabel, /4 ★ Fahndung/);
  assert.ok(perfect.breakdown.some((line) => line.includes('Zustand')));
  assert.ok(perfect.breakdown.some((line) => line.includes('Fahndung')));
  assert.equal(perfect.price % 10, 0, 'Preis ist auf 10 $ gerundet');

  // Zustandsquote wird begrenzt.
  assert.equal(carConditionRatio(500, 100), 1);
  assert.equal(carConditionRatio(-5, 100), 0);
  assert.equal(carConditionRatio(50, 0), 0);
});

test('Ankauf: Gefälschter Fahrzeugbrief gibt +25 % und wird beim Verkauf verbraucht', () => {
  const input = { maxHealth: 100, statsSum: 6, health: 100, wantedLevel: 0 };
  const normal = computeCarOffer(input);
  const withTitle = computeCarOffer({ ...input, cleanTitle: true });
  assert.equal(withTitle.titleFactor, 1.25);
  assert.ok(withTitle.price > normal.price);
  assert.ok(withTitle.breakdown.some((line) => line.includes('Fahrzeugbrief')));
  assert.ok(Math.abs(withTitle.price - Math.round((normal.price * 1.25) / 10) * 10) <= 10);

  const before = sanitizeFenceSave({ ...createDefaultFenceSave(), cleanTitle: true });
  const afterNormal = recordCarSale(before, 3000, false);
  assert.equal(afterNormal.cleanTitle, true, 'ohne Brief-Nutzung bleibt der Brief');
  const afterTitle = recordCarSale(before, 3750, true);
  assert.equal(afterTitle.cleanTitle, false, 'Brief wird verbraucht');
  assert.equal(afterTitle.carsSold, 1);
  assert.equal(afterTitle.saleCount, 1);
  assert.equal(afterTitle.totalEarned, 3750);

  // Verkaufsfläche Halle/Vorplatz Eisenkai
  assert.equal(inCarSaleBay(-190, 202), true);
  assert.equal(inCarSaleBay(-175, 190), true);
  assert.equal(inCarSaleBay(0, 0), false);
});

/* ---------------------------------------------------------------- Tagesangebote */

test('Tagesangebote: 2 bis 3 wechselnde, gültige Artikel pro Spieltag – deterministisch', () => {
  const seen = new Set<OfferId>();
  for (let day = 1; day <= 20; day += 1) {
    const offers = offersForDay(day);
    assert.ok(offers.length >= 2 && offers.length <= 3, `Tag ${day}: ${offers.length} Angebote`);
    const ids = offers.map((offer) => offer.id);
    assert.equal(new Set(ids).size, ids.length, 'keine doppelten Artikel');
    assert.deepEqual(offersForDay(day).map((o) => o.id), ids, 'gleicher Tag = gleiche Angebote');
    for (const offer of offers) {
      assert.ok(offer.price > 0);
      assert.ok(offer.name.length > 0);
      seen.add(offer.id);
    }
  }
  assert.equal(seen.size, OFFER_DEFS.length, 'über mehrere Tage erscheinen alle Artikel');
  const day1 = offersForDay(1).map((o) => o.id).join(',');
  const day2 = offersForDay(2).map((o) => o.id).join(',');
  assert.notEqual(day1, day2, 'Angebote wechseln von Tag zu Tag');
});

test('Schwarzmarkt-Kauf: Bestätigung nötig, Bargeld geprüft, einmal pro Tag, Einmal-Artikel bleiben', () => {
  const papersDay = findDayWith('fakePapers');
  const papersOtherDay = findDayWithout('fakePapers');
  const def = OFFER_BY_ID.fakePapers;
  const fresh = createDefaultFenceSave();

  assert.equal(purchaseOffer(fresh, 'fakePapers', papersOtherDay, 5000).ok, false, 'nicht im Tagesangebot');
  assert.equal(purchaseOffer(fresh, 'fakePapers', papersDay, def.price - 1).ok, false, 'zu wenig Bargeld');
  const bought = purchaseOffer(fresh, 'fakePapers', papersDay, 5000);
  assert.equal(bought.ok, true);
  assert.equal(bought.cost, def.price);
  assert.equal(bought.save.offerBuys.length, 1);
  assert.equal(offerBoughtToday(bought.save, 'fakePapers', papersDay), true);
  assert.equal(purchaseOffer(bought.save, 'fakePapers', papersDay, 5000).ok, false, 'nur einmal pro Tag');

  // Dietrich ist einmalig dauerhaft.
  const lockDay = findDayWith('lockpick');
  const lock = purchaseOffer(fresh, 'lockpick', lockDay, 9999);
  assert.equal(lock.ok, true);
  assert.equal(lock.save.hasLockpick, true);
  assert.equal(offerOwned(lock.save, 'lockpick'), true);
  const nextLockDay = findDayWith('lockpick') + 20;
  let anotherLockDay = nextLockDay;
  for (let day = lockDay + 1; day <= 80; day += 1) {
    if (offersForDay(day).some((offer) => offer.id === 'lockpick')) {
      anotherLockDay = day;
      break;
    }
  }
  if (anotherLockDay !== nextLockDay || offersForDay(anotherLockDay).some((offer) => offer.id === 'lockpick')) {
    const again = purchaseOffer(lock.save, 'lockpick', anotherLockDay, 9999);
    assert.equal(again.ok, false, 'Dietrich nicht erneut kaufbar');
  }

  // Fahrzeugbrief einmalig, Ersatzreifen nur mit platten Reifen.
  const titleDay = findDayWith('cleanTitle');
  const title = purchaseOffer(fresh, 'cleanTitle', titleDay, 9999);
  assert.equal(title.ok, true);
  assert.equal(title.save.cleanTitle, true);
  assert.equal(purchaseOffer(title.save, 'cleanTitle', titleDay, 9999).ok, false);

  const tireDay = findDayWith('spareTires');
  assert.equal(purchaseOffer(fresh, 'spareTires', tireDay, 9999, { flatTires: 0 }).ok, false);
  const tire = purchaseOffer(fresh, 'spareTires', tireDay, 9999, { flatTires: 1 });
  assert.equal(tire.ok, true);
  assert.equal(tire.save.transporterLoot, 0);
});

/* ---------------------------------------------------------------- Warenverkauf */

test('Waren: Sammelobjekte verkaufen zeigt klar, was es kostet; Fortschritt sinkt; kein Doppelverkauf', () => {
  let collections: CollectionSave = createDefaultCollectionSave();
  for (const id of ['pk-1', 'pk-2', 'pc-1']) {
    const result = collectItem(collections, id);
    collections = result.save;
  }
  const fresh = createDefaultFenceSave();
  const offer = collectibleSaleOffer(fresh, collections, 'pk-1');
  assert.ok(offer);
  assert.equal(offer!.price, COLLECTIBLE_SELL_PRICES.packages);
  assert.match(offer!.costLabel, /Kostet 1\/10 Fortschritt/);
  assert.match(offer!.costLabel, /1\.000 \$/);
  assert.match(offer!.costLabel, /Volle Sammlung/);
  assert.equal(listSellableCollectibles(fresh, collections).length, 3);

  const sold = sellCollectible(fresh, collections, 'pk-1');
  assert.equal(sold.ok, true);
  assert.equal(sold.price, COLLECTIBLE_SELL_PRICES.packages);
  assert.equal(sold.collections.found.includes('pk-1'), false, 'Objekt verlässt die Sammlung');
  assert.deepEqual(sold.save.soldCollectibles, ['pk-1']);
  assert.equal(sold.save.saleCount, 1);
  assert.equal(sold.save.totalEarned, sold.price);
  assert.equal(listSellableCollectibles(sold.save, sold.collections).length, 2);

  // Verkaufte Objekte bleiben dauerhaft weg und lassen sich nicht erneut verkaufen.
  assert.equal(sellCollectible(sold.save, sold.collections, 'pk-1').ok, false);
  assert.equal(collectibleSaleOffer(sold.save, sold.collections, 'pk-1'), null);

  // Bei bereits erhaltener Gruppenbelohnung sinkt nur der Zähler.
  const claimed = sanitizeSave({
    version: 3,
    collections: { ...sold.collections, groupRewards: ['packages'] },
    fence: sold.save,
  });
  const claimedOffer = collectibleSaleOffer(claimed.fence, claimed.collections, 'pk-2');
  assert.ok(claimedOffer);
  assert.match(claimedOffer!.costLabel, /schon erhalten/);
});

test('Waren: Transporter-Beute (Geldkoffer) wird zu Geld, leere Beute wird abgelehnt', () => {
  const empty = createDefaultFenceSave();
  const none = sellTransporterLoot(empty);
  assert.equal(none.ok, false);

  let fence = addTransporterLoot(empty);
  fence = addTransporterLoot(fence);
  assert.equal(fence.transporterLoot, 2);
  const sold = sellTransporterLoot(fence);
  assert.equal(sold.ok, true);
  assert.equal(sold.price, TRANSPORTER_LOOT_PRICE);
  assert.equal(sold.save.transporterLoot, 1);
  assert.equal(sold.save.saleCount, 1);
  assert.equal(sold.save.totalEarned, TRANSPORTER_LOOT_PRICE);
});

/* ---------------------------------------------------------------- Risiko */

test('Risiko: kleine Chance nach Verkauf, Dietrich halbiert sie, Roll ist deterministisch', () => {
  assert.equal(SALE_RISK_WINDOW_SEC > 0, true);
  assert.ok(SALE_RISK_BASE_CHANCE > 0 && SALE_RISK_BASE_CHANCE <= 0.25);
  assert.equal(saleRiskChance(false), SALE_RISK_BASE_CHANCE);
  assert.equal(saleRiskChance(true), SALE_RISK_BASE_CHANCE * 0.5);
  assert.equal(rollSaleRisk(() => 0.1, false), true);
  assert.equal(rollSaleRisk(() => 0.1, true), false, 'Dietrich senkt die Chance');
  assert.equal(rollSaleRisk(() => 0.5, false), false);
  assert.equal(rollSaleRisk(() => 0.9, true), false);
  assert.equal(rollSaleRisk(() => Number.NaN, false), false);
});

/* ---------------------------------------------------------------- Spielstand */

test('Save: Standard enthält fence, updateFence speichert, alte Stände ohne fence bleiben lesbar', () => {
  const fresh = createDefaultSave(1000);
  assert.deepEqual(fresh.fence, createDefaultFenceSave());

  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  manager.updateFence({
    transporterLoot: 2,
    soldCollectibles: ['pk-1', 'pk-2'],
    offerBuys: [{ id: 'lockpick', day: 3 }],
    hasLockpick: true,
    cleanTitle: true,
    saleCount: 4,
    carsSold: 1,
    totalEarned: 5100,
  });
  manager.save('manual');
  const raw = JSON.parse(storage.getItem(SAVE_KEY) ?? '{}') as { fence?: unknown };
  assert.ok(raw.fence, 'fence wird mitgespeichert');

  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.fence.transporterLoot, 2);
  assert.deepEqual(reloaded.state.fence.soldCollectibles, ['pk-1', 'pk-2']);
  assert.equal(reloaded.state.fence.hasLockpick, true);
  assert.equal(reloaded.state.fence.cleanTitle, true);
  assert.equal(reloaded.state.fence.carsSold, 1);
  assert.equal(reloaded.state.fence.totalEarned, 5100);

  // Alter Stand (Version 3, ohne fence) bleibt lesbar und startet mit leerem Hehler-Bestand.
  const old = sanitizeSave({ version: 3, player: { cash: 900 } });
  assert.deepEqual(old.fence, createDefaultFenceSave());
  assert.equal(old.player.cash, 900);

  // Bereinigung: ungültige Werte werden gefiltert/gekappt.
  const cleaned = sanitizeFenceSave({
    transporterLoot: -5,
    soldCollectibles: ['pk-1', 'pk-1', 'unbekannt', 7],
    offerBuys: [{ id: 'fakePapers', day: 2 }, { id: 'fakePapers', day: 2 }, { id: 'quatsch', day: 3 }],
    hasLockpick: 'ja',
    saleCount: 3.7,
    totalEarned: -100,
  });
  assert.equal(cleaned.transporterLoot, 0);
  assert.deepEqual(cleaned.soldCollectibles, ['pk-1']);
  assert.deepEqual(cleaned.offerBuys, [{ id: 'fakePapers', day: 2 }]);
  assert.equal(cleaned.hasLockpick, false);
  assert.equal(cleaned.saleCount, 4);
  assert.equal(cleaned.totalEarned, 0);
});
