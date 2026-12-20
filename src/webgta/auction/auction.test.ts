import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveManager, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { VEHICLE_SPECS } from '../vehicle/vehicleData.ts';
import { applyConditionToSpec, conditionPerformanceFactor, describeVehicleCondition, formatMileage, sanitizeVehicleCondition, usedCarPriceFactor } from '../vehicle/condition.ts';
import { garageSellPrice, sanitizeGaragesSave } from '../gameplay/garageData.ts';
import { computeCarOffer } from '../fence/fenceData.ts';
import {
  AUCTION_CYCLE_DAYS,
  AUCTION_LOT_COUNT,
  AUCTION_MIN_INCREMENT,
  AUCTION_RIVAL_COUNT,
  TITLE_PAPERS_PRICE,
  applyTitlePapers,
  auctionCycleForDay,
  auctionLotsForDay,
  buildAuctionLots,
  createAuctionSession,
  createDefaultAuctionSave,
  daysUntilNextAuction,
  nextPlayerBid,
  placePlayerBid,
  recordAuctionWin,
  sanitizeAuctionSave,
  tickAuction,
  usedCarSaleValue,
} from './auctionData.ts';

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

test('Auktion: alle 3 Spieltage 6 neue Gebrauchtwagen mit Zustand, km, Tuning und Papieren', () => {
  assert.equal(AUCTION_CYCLE_DAYS, 3);
  assert.equal(AUCTION_LOT_COUNT, 6);
  assert.equal(auctionCycleForDay(1), 0);
  assert.equal(auctionCycleForDay(3), 0);
  assert.equal(auctionCycleForDay(4), 1);
  assert.equal(auctionCycleForDay(6), 1);
  assert.equal(daysUntilNextAuction(1), 3);
  assert.equal(daysUntilNextAuction(3), 1);

  const lots = auctionLotsForDay(1);
  assert.equal(lots.length, 6);
  assert.equal(new Set(lots.map((lot) => lot.specId)).size, 6, 'sechs verschiedene Autos');
  for (const lot of lots) {
    assert.ok(VEHICLE_SPECS[lot.specId], `${lot.specId} existiert`);
    assert.ok(lot.condition >= 30 && lot.condition <= 100);
    assert.ok(lot.mileage >= 10_000);
    assert.ok(lot.startPrice > 0 && lot.startPrice < lot.estimate, 'Startgebot liegt unter Schätzwert');
    assert.equal(lot.tuning.engine >= 0 && lot.tuning.engine <= 2, true);
    assert.equal(typeof lot.papers, 'boolean');
    assert.ok(lot.conditionLabel.includes('%'));
  }
  assert.notEqual(buildAuctionLots(0)[0]!.specId, buildAuctionLots(1)[0]!.specId);
  assert.equal(auctionLotsForDay(3)[0]!.id, auctionLotsForDay(1)[0]!.id, 'gleicher Zyklus = gleiche Angebote');
  assert.notEqual(auctionLotsForDay(4)[0]!.id, auctionLotsForDay(1)[0]!.id, 'neuer Zyklus = neue Angebote');

  const withPapers = lots.find((lot) => lot.papers);
  const withoutPapers = lots.find((lot) => !lot.papers);
  assert.ok(withPapers || withoutPapers);
  // Über mehrere Zyklen kommen Papiere und unterschiedliche Zustände vor.
  const all = Array.from({ length: 6 }, (_, cycle) => buildAuctionLots(cycle)).flat();
  assert.ok(all.some((lot) => lot.papers), 'mindestens ein Angebot mit Kfz-Brief');
  assert.ok(all.some((lot) => lot.condition < 70), 'auch schlechtere Zustände');
});

test('Auktion: Ablauf mit drei KI-Bietern, Gebote und Ende nach kurzer Zeit', () => {
  const lot = auctionLotsForDay(1)[0]!;
  const session = createAuctionSession(lot);
  assert.equal(session.status, 'running');
  assert.equal(session.rivals.length, AUCTION_RIVAL_COUNT);
  assert.equal(session.currentBid, lot.startPrice);
  assert.equal(session.highest, 'start');
  assert.ok(session.timeLeft > 5 && session.timeLeft <= 30);

  // Drei Bieter ziehen von selbst mit (deterministisch mit niedrigem Rollwert).
  let current = session;
  let rivalBids = 0;
  for (let i = 0; i < 12 && rivalBids < 3; i += 1) {
    const tick = tickAuction(current, 1.5, () => 0.05);
    current = tick.session;
    if (tick.rivalBid) rivalBids += 1;
    if (current.status !== 'running') break;
  }
  assert.ok(rivalBids >= 1, 'mindestens ein Rivale bietet mit');
  assert.ok(current.currentBid > lot.startPrice, 'Gebot ist gestiegen');
  assert.notEqual(current.highest, 'start');

  // Spieler bietet über alle Budgets und gewinnt, wenn die Zeit abläuft.
  const maxBudget = Math.max(...current.rivals.map((rival) => rival.budget));
  const highBid = nextPlayerBid(current, maxBudget - current.currentBid + 500);
  const placed = placePlayerBid(current, highBid, highBid + 1000);
  assert.equal(placed.ok, true);
  assert.equal(placed.session.highest, 'player');
  assert.equal(placed.session.playerCommitted, highBid);
  assert.ok(placed.session.timeLeft <= 20);
  const tooMuch = placePlayerBid(placed.session, highBid + 100, 99999);
  assert.equal(tooMuch.ok, false, 'nicht gegen sich selbst bieten');
  const poor = placePlayerBid(createAuctionSession(lot), AUCTION_MIN_INCREMENT + lot.startPrice, 1);
  assert.equal(poor.ok, false, 'zu wenig Bargeld');

  let after = placed.session;
  for (let i = 0; i < 60 && after.status === 'running'; i += 1) {
    after = tickAuction(after, 1, () => 0.05).session;
  }
  assert.equal(after.status, 'won');
  assert.equal(after.highest, 'player');
  assert.equal(after.playerCommitted, highBid);
});

test('Auktion: Verlust wenn Rivale Höchstbieter bleibt, Rivalen steigen bei Budget aus', () => {
  const lot = auctionLotsForDay(2)[1]!;
  let session = createAuctionSession(lot);
  // Spieler bietet knapp über Start, dann ziehen Rivalen darüber.
  session = placePlayerBid(session, lot.startPrice + AUCTION_MIN_INCREMENT, 10_000).session;
  for (let i = 0; i < 8 && session.highest === 'player'; i += 1) {
    session = tickAuction(session, 2, () => 0.05).session;
  }
  assert.notEqual(session.highest, 'player');
  while (session.status === 'running') session = tickAuction(session, 5, () => 0.05).session;
  assert.equal(session.status, 'lost');
  assert.equal(session.playerCommitted, 0);
});

test('Auktion: Gewinn verbucht Auto am Hof, bucht Preis ab und Kfz-Brief erhöht den Wert', () => {
  const lot = auctionLotsForDay(1)[2]!;
  let session = createAuctionSession(lot);
  const price = Math.max(...session.rivals.map((r) => r.budget)) + 500;
  session = placePlayerBid(session, price, price).session;
  for (let i = 0; i < 40 && session.status === 'running'; i += 1) session = tickAuction(session, 1, () => 0.9).session;
  assert.equal(session.status, 'won');

  const cashStart = 10_000;
  const win = recordAuctionWin(createDefaultAuctionSave(), lot, session.currentBid);
  assert.equal(win.ok, true);
  assert.ok(win.car);
  const cashAfter = cashStart - session.currentBid;
  assert.equal(cashAfter, cashStart - price, 'Preis wird abgebucht');
  assert.equal(win.save.wonCount, 1);
  assert.equal(win.save.spent, price);
  assert.equal(win.save.cars.length, 1);
  assert.equal(win.car!.specId, lot.specId);
  assert.equal(win.car!.condition, lot.condition);
  assert.equal(win.car!.mileage, lot.mileage);
  assert.equal(win.car!.papers, lot.papers);

  // Kfz-Brief nachtragen kostet Geld und erhöht den Verkaufswert um 25 %.
  const plain = sanitizeAuctionSave({
    cars: [{ ...win.car!, uid: 'plain', papers: false }],
    wonCount: 1,
  });
  const before = usedCarSaleValue(lot.specId, { percent: lot.condition, mileage: lot.mileage, papers: false });
  const upgraded = applyTitlePapers(plain, 'plain', 5000);
  assert.equal(upgraded.ok, true);
  assert.equal(upgraded.cost, TITLE_PAPERS_PRICE);
  assert.equal(upgraded.save.cars[0]!.papers, true);
  const after = usedCarSaleValue(lot.specId, { percent: lot.condition, mileage: lot.mileage, papers: true });
  assert.ok(after > before, 'Kfz-Brief erhöht den Verkaufswert');
  assert.ok(Math.abs(after - Math.round((before * 1.25) / 10) * 10) <= 10);
  assert.equal(applyTitlePapers(upgraded.save, 'plain', 5000).ok, false, 'nicht doppelt kaufen');
  assert.equal(applyTitlePapers(plain, 'plain', 10).ok, false, 'zu wenig Bargeld');

  // Papiere wirken auch beim Hehler (+25 %) und in der Garage.
  const usedSpec = VEHICLE_SPECS[lot.specId]!;
  const statsSum = usedSpec.stats.speed + usedSpec.stats.acceleration + usedSpec.stats.handling;
  const fencePlain = computeCarOffer({ maxHealth: usedSpec.maxHealth, health: usedSpec.maxHealth, wantedLevel: 0, statsSum });
  const fencePapers = computeCarOffer({ maxHealth: usedSpec.maxHealth, health: usedSpec.maxHealth, wantedLevel: 0, statsSum, papers: true });
  assert.equal(fencePapers.titleFactor, 1.25);
  assert.ok(fencePapers.price > fencePlain.price);
  const cleanGarage = sanitizeGaragesSave(
    { owned: ['hafen-garage'], stored: { 'hafen-garage': [{ uid: 'a', specId: lot.specId, condition: 60, mileage: 100000, papers: false, health: 100, maxHealth: 100, color: 0, tuning: {} }] } },
    [lot.specId],
  );
  const storedPlain = cleanGarage.stored['hafen-garage']![0]!;
  const storedPapers = { ...storedPlain, papers: true };
  assert.ok(garageSellPrice(storedPapers) > garageSellPrice(storedPlain), 'Kfz-Brief erhöht Garagen-Verkaufswert');
  assert.ok(garageSellPrice(storedPlain) < garageSellPrice({ specId: lot.specId }), 'schlechter Zustand senkt den Preis');
});

test('Gebrauchtwagen-Zustand kommt im Fahrzeugsystem an (Leistung, Preis, Anzeige)', () => {
  const spec = VEHICLE_SPECS.kestrel240!;
  const fresh = applyConditionToSpec(spec, { percent: 100 });
  const worn = applyConditionToSpec(spec, { percent: 40 });
  assert.equal(fresh.maxSpeed, spec.maxSpeed);
  assert.ok(worn.maxSpeed < spec.maxSpeed);
  assert.ok(worn.accel < spec.accel);
  assert.ok(worn.grip < spec.grip);
  assert.ok(worn.stats.speed < spec.stats.speed);
  assert.ok(conditionPerformanceFactor(40) < conditionPerformanceFactor(90));
  assert.ok(usedCarPriceFactor({ percent: 40, mileage: 150_000, papers: false }) < usedCarPriceFactor({ percent: 90, mileage: 20_000, papers: false }));
  assert.ok(usedCarPriceFactor({ percent: 80, mileage: 50_000, papers: true }) > usedCarPriceFactor({ percent: 80, mileage: 50_000, papers: false }));
  assert.equal(formatMileage(142300), '142.300 km');
  const label = describeVehicleCondition({ percent: 80, mileage: 142300, papers: true });
  assert.match(label, /80 %/);
  assert.match(label, /142\.300 km/);
  assert.match(label, /Kfz-Brief/);
  assert.deepEqual(sanitizeVehicleCondition({ percent: 500, mileage: -3, papers: 'ja' }), { percent: 100, mileage: 0, papers: false });
});

test('Auktion & Werkstatt: Save additiv, alte Stände lesbar, Update-Methoden und Reset', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false, now: () => 1000 });
  const lot = auctionLotsForDay(1)[0]!;
  const win = recordAuctionWin(manager.state.auction, lot, 1500);
  manager.updateAuction(win.save);
  manager.addOwnedVehicle(lot.specId);
  manager.updateWorkshopBusiness({ ...manager.state.workshopBusiness, owned: true, level: 2, employeeHired: true, pending: 340 });
  manager.save('manual');

  const reloaded = new SaveManager({ storage, browserTimer: false, now: () => 2000 });
  assert.equal(reloaded.state.auction.wonCount, 1);
  assert.equal(reloaded.state.auction.cars[0]!.specId, lot.specId);
  assert.equal(reloaded.state.auction.cars[0]!.condition, lot.condition);
  assert.equal(reloaded.state.workshopBusiness.owned, true);
  assert.equal(reloaded.state.workshopBusiness.level, 2);
  assert.equal(reloaded.state.workshopBusiness.employeeHired, true);
  assert.equal(reloaded.state.workshopBusiness.pending, 340);
  assert.ok(reloaded.state.garage.owned.includes(lot.specId));

  // Alter Stand (Version 3, ohne auction/workshopBusiness) bleibt lesbar.
  const old = sanitizeSave({ version: 3, player: { cash: 777 } });
  assert.equal(old.player.cash, 777);
  assert.deepEqual(old.auction, createDefaultAuctionSave());
  assert.equal(old.workshopBusiness.owned, false);

  // Kaputte Auktionsdaten werden bereinigt.
  const cleaned = sanitizeAuctionSave({
    lastCycle: -9,
    wonCount: -5,
    cars: [
      { uid: 'x', specId: 'gibt-es-nicht', condition: 50 },
      { uid: 'ok', specId: 'kestrel240', condition: 999, mileage: -5, papers: 'ja', price: -10 },
      { uid: 'ok', specId: 'kestrel240', condition: 10 },
    ],
  });
  assert.equal(cleaned.lastCycle, -1);
  assert.equal(cleaned.cars.length, 1);
  assert.equal(cleaned.cars[0]!.condition, 100);
  assert.equal(cleaned.cars[0]!.mileage, 0);
  assert.equal(cleaned.cars[0]!.papers, false);

  // Neues Spiel setzt Auktion und Werkstatt zurück.
  reloaded.resetGarage();
  assert.deepEqual(reloaded.state.auction, createDefaultAuctionSave());
  assert.equal(reloaded.state.workshopBusiness.owned, false);
});
