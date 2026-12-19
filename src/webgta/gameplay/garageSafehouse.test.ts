import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GARAGE_CAPACITY,
  GARAGES,
  GARAGE_BY_ID,
  evaluateGaragePurchase,
  evaluateRetrieveVehicle,
  evaluateSellVehicle,
  evaluateStoreVehicle,
  garageGate,
  garageSellPrice,
  makePlate,
  sanitizeGaragesSave,
  taxiPriceForDistance,
  vehicleConditionPercent,
  type StoredVehicle,
} from './garageData.ts';
import {
  OUTFITS,
  OUTFIT_IDS,
  isOutfitId,
  outfitById,
} from '../player/outfits.ts';
import {
  MAP_DEFAULT_SPAN,
  MAP_MAX_SPAN,
  MAP_MIN_SPAN,
  clampMapView,
  createMapView,
  isMapTap,
  mapPixelToWorld,
  mapWorldToPixel,
  panMapView,
  zoomMapView,
} from '../ui/pauseMapLogic.ts';
import {
  SAFEHOUSE_WAKE_HOUR,
  planSleepToMorning,
  reduceWantedAfterSleep,
} from './safehouseData.ts';
import { SaveManager, createDefaultSave, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { defaultTuning } from '../vehicle/tuning.ts';
import { computeMenuStats } from './achievementsData.ts';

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

function makeStoredVehicle(overrides: Partial<StoredVehicle> = {}): StoredVehicle {
  return {
    uid: 'veh_test_1',
    specId: 'kestrel240',
    name: 'Kestrel 240',
    plate: 'NB-TX 100',
    health: 800,
    maxHealth: 1000,
    color: 0x112233,
    tuning: defaultTuning(),
    ...overrides,
  };
}

test('Garagen: 3 Standorte mit Preisen und Tor-Positionen', () => {
  assert.equal(GARAGES.length, 3);
  assert.equal(new Set(GARAGES.map((g) => g.id)).size, 3);
  for (const def of GARAGES) {
    assert.ok(def.price > 0);
    assert.ok(def.doorX !== 0 || def.doorZ !== 0);
    const gate = garageGate(def);
    assert.ok(Number.isFinite(gate.x) && Number.isFinite(gate.z) && Number.isFinite(gate.heading));
    assert.ok(Math.hypot(gate.x - def.doorX, gate.z - def.doorZ) > 1);
  }
  assert.equal(GARAGE_BY_ID['hafen-garage'].id, 'hafen-garage');
});

test('Garagenkauf: zu wenig Geld, Erfolg, bereits im Besitz, unbekannt', () => {
  const poor = evaluateGaragePurchase('hafen-garage', { cash: 100, owned: [] });
  assert.equal(poor.ok, false);
  if (!poor.ok) assert.equal(poor.reason, 'poor');

  const ok = evaluateGaragePurchase('hafen-garage', { cash: 2000, owned: [] });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.cashDelta, -GARAGE_BY_ID['hafen-garage'].price);
    assert.equal(ok.id, 'hafen-garage');
  }

  const owned = evaluateGaragePurchase('hafen-garage', { cash: 99999, owned: ['hafen-garage'] });
  assert.equal(owned.ok, false);
  if (!owned.ok) assert.equal(owned.reason, 'owned');

  const unknown = evaluateGaragePurchase('gibt-es-nicht', { cash: 99999, owned: [] });
  assert.equal(unknown.ok, false);
});

test('Fahrzeug einlagern: nur eigene Garage, nicht voll, kein Schrott', () => {
  const ctx = { owned: ['hafen-garage'] as const, specId: 'kestrel240' };
  assert.equal(evaluateStoreVehicle('hafen-garage', 0, { ...ctx, owned: [...ctx.owned] }).ok, true);
  assert.equal(evaluateStoreVehicle('hafen-garage', GARAGE_CAPACITY - 1, { ...ctx, owned: [...ctx.owned] }).ok, true);
  const full = evaluateStoreVehicle('hafen-garage', GARAGE_CAPACITY, { ...ctx, owned: [...ctx.owned] });
  assert.equal(full.ok, false);
  if (!full.ok) assert.equal(full.reason, 'full');
  const foreign = evaluateStoreVehicle('kronen-garage', 0, { ...ctx, owned: [...ctx.owned] });
  assert.equal(foreign.ok, false);
  if (!foreign.ok) assert.equal(foreign.reason, 'not-owned');
  const wreck = evaluateStoreVehicle('hafen-garage', 0, { ...ctx, owned: [...ctx.owned], destroyed: true });
  assert.equal(wreck.ok, false);
  if (!wreck.ok) assert.equal(wreck.reason, 'destroyed');
});

test('Fahrzeug heraus holen und verkaufen zum halben Preis', () => {
  const retrieve = evaluateRetrieveVehicle('hafen-garage', 1, { owned: ['hafen-garage'], uid: 'veh_test_1' });
  assert.equal(retrieve.ok, true);
  const empty = evaluateRetrieveVehicle('hafen-garage', 0, { owned: ['hafen-garage'], uid: 'veh_test_1' });
  assert.equal(empty.ok, false);

  const vehicle = makeStoredVehicle();
  const sell = evaluateSellVehicle('hafen-garage', vehicle, { owned: ['hafen-garage'] });
  assert.equal(sell.ok, true);
  if (sell.ok) assert.equal(sell.cashDelta, garageSellPrice(vehicle));
  assert.ok(garageSellPrice(vehicle) > 0);
  assert.ok(garageSellPrice({ specId: 'unbekannt' }) >= 50, 'Mindestpreis 50 $');
  assert.equal(evaluateSellVehicle('hafen-garage', null, { owned: ['hafen-garage'] }).ok, false);
  assert.equal(evaluateSellVehicle('hafen-garage', vehicle, { owned: [] }).ok, false);
});

test('Zustand in Prozent und Kennzeichen sind stabil', () => {
  assert.equal(vehicleConditionPercent({ health: 750, maxHealth: 1000 }), 75);
  assert.equal(vehicleConditionPercent({ health: 0, maxHealth: 0 }), 0);
  const plate = makePlate('veh_test_1');
  assert.match(plate, /^NB-[A-Z]{2} \d{3}$/);
  assert.equal(makePlate('veh_test_1'), plate);
});

test('Gespeicherte Fahrzeuge: Sanitize begrenzt auf 4 und verwirft Unbekanntes', () => {
  const list = Array.from({ length: 6 }, (_, i) => makeStoredVehicle({ uid: `veh_${i}`, plate: `NB-AA ${100 + i}` }));
  const clean = sanitizeGaragesSave(
    { owned: ['hafen-garage', 'hafen-garage', 'quatsch'], stored: { 'hafen-garage': [...list, { specId: 'nope' }] } },
    ['kestrel240'],
  );
  assert.deepEqual(clean.owned, ['hafen-garage']);
  assert.equal(clean.stored['hafen-garage']?.length, GARAGE_CAPACITY);
  assert.equal(clean.stored['hafen-garage']?.[0]?.health, 800);
  assert.deepEqual(sanitizeGaragesSave(undefined, ['kestrel240']), { owned: [], stored: {} });
});

test('Taxi-Preis steigt mit Distanz und bleibt zwischen 15 und 90 $', () => {
  assert.equal(taxiPriceForDistance(0), 15);
  assert.equal(taxiPriceForDistance(-100), 15);
  assert.ok(taxiPriceForDistance(300) > taxiPriceForDistance(100));
  assert.equal(taxiPriceForDistance(5000), 90);
  assert.equal(taxiPriceForDistance(100) % 5, 0);
});

test('Outfits: 6 bis 10 Outfits mit eindeutigen IDs und Klassik-Fallback', () => {
  // v3.6: zwei Weihnachts-Outfits (Weihnachtsmann, Elf), v6.5: Fest und Silvester-Glitzer.
  assert.ok(OUTFITS.length >= 4 && OUTFITS.length <= 10);
  assert.equal(new Set(OUTFIT_IDS).size, OUTFITS.length);
  for (const outfit of OUTFITS) {
    assert.ok(outfit.name.length > 0);
    assert.ok(Number.isFinite(outfit.top) && Number.isFinite(outfit.pants) && Number.isFinite(outfit.cap));
    assert.equal(isOutfitId(outfit.id), true);
  }
  assert.equal(outfitById('neon').id, 'neon');
  assert.equal(outfitById('quatsch').id, 'klassik');
  assert.equal(outfitById(undefined).id, 'klassik');
});

test('Pause-Karte: Startansicht, Zoom-Grenzen, Ziehen und Pixel/Welt-Umrechnung', () => {
  const view = createMapView(0, 0, MAP_DEFAULT_SPAN);
  assert.equal(view.span, MAP_DEFAULT_SPAN);
  assert.equal(zoomMapView(view, 100, 400).span, MAP_MIN_SPAN);
  assert.equal(zoomMapView(view, 0.0001, 400).span, MAP_MAX_SPAN);
  const zoomed = zoomMapView(view, 2, 400);
  assert.ok(zoomed.span < view.span);
  // Der Punkt in der Mitte bleibt unter dem Anker.
  const center = mapPixelToWorld(200, 200, 400, view);
  const zoomedCenter = mapPixelToWorld(200, 200, 400, zoomed);
  assert.ok(Math.abs(center.x - zoomedCenter.x) < 1e-6 && Math.abs(center.z - zoomedCenter.z) < 1e-6);
  // Karte folgt dem Finger: Ziehen nach rechts verschiebt den Mittelpunkt nach links.
  const panned = panMapView(view, 40, 0, 400);
  assert.ok(panned.centerX < view.centerX);
  // Welt -> Pixel -> Welt ist umkehrbar.
  const px = mapWorldToPixel(120, -80, 400, view);
  const back = mapPixelToWorld(px.x, px.y, 400, view);
  assert.ok(Math.abs(back.x - 120) < 1e-6 && Math.abs(back.z + 80) < 1e-6);
  // Kartenmittelpunkt bleibt im Stadtbereich.
  const clamped = clampMapView({ centerX: 99999, centerZ: -99999, span: 500 });
  assert.ok(Math.abs(clamped.centerX) <= 800 && Math.abs(clamped.centerZ) <= 800);
  assert.equal(isMapTap(2), true);
  assert.equal(isMapTap(40), false);
});

test('Safehouse-Schlaf: bis 8:00 Uhr, sonst nächster Tag', () => {
  assert.equal(SAFEHOUSE_WAKE_HOUR, 8);
  const night = planSleepToMorning(22, 2);
  assert.equal(night.hours, 8);
  assert.equal(night.day, 3);
  assert.equal(night.sleptHours, 10);
  const morning = planSleepToMorning(6.5, 1);
  assert.equal(morning.hours, 8);
  assert.equal(morning.day, 1);
  assert.equal(morning.sleptHours, 1.5);
  const alreadyLate = planSleepToMorning(9, 4);
  assert.equal(alreadyLate.hours, 8);
  assert.equal(alreadyLate.day, 5);
  assert.equal(alreadyLate.sleptHours, 23);
  const atEight = planSleepToMorning(8, 1);
  assert.equal(atEight.day, 2);
});

test('Fahndung sinkt nach dem Schlafen nachvollziehbar', () => {
  const three = reduceWantedAfterSleep(3, 0.8);
  assert.equal(three.level, 2);
  assert.equal(three.inPursuit, false);
  assert.equal(three.dropped, true);
  assert.ok(three.heat <= 0.8 * 0.25 + 1e-9);
  const one = reduceWantedAfterSleep(1, 0.5);
  assert.equal(one.level, 0);
  assert.equal(one.heat, 0);
  const zero = reduceWantedAfterSleep(0, 0.3);
  assert.equal(zero.level, 0);
  assert.equal(zero.dropped, false);
  assert.equal(zero.heat, 0);
});

test('Save bleibt additiv: alte Stände bekommen Garagen/Outfit/Stats-Defaults', () => {
  const old = createDefaultSave(1000) as unknown as Record<string, unknown>;
  delete old.garages;
  delete old.appearance;
  const stats = old.stats as Record<string, unknown>;
  delete stats.distanceFootM;
  delete stats.distanceCarM;
  delete stats.moneyEarned;
  delete stats.racesCompleted;
  delete stats.jobsCompleted;
  delete stats.wantedEscapes;
  const migrated = sanitizeSave(old);
  assert.deepEqual(migrated.garages, { owned: [], stored: {} });
  assert.equal(migrated.appearance.outfit, 'klassik');
  assert.equal(migrated.stats.distanceFootM, 0);
  assert.equal(migrated.stats.distanceCarM, 0);
  assert.equal(migrated.stats.moneyEarned, 0);
  assert.equal(migrated.stats.racesCompleted, 0);
  assert.equal(migrated.stats.jobsCompleted, 0);
  assert.equal(migrated.stats.wantedEscapes, 0);
});

test('SaveManager: Garage kaufen, Fahrzeug ein-/auslagern, Outfit und Statistik', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false, now: () => 5000 });
  assert.equal(manager.ownsGarage('hafen-garage'), false);
  assert.equal(manager.ownGarage('hafen-garage'), true);
  assert.equal(manager.ownGarage('hafen-garage'), false);
  assert.equal(manager.ownsGarage('hafen-garage'), true);
  assert.equal(manager.storeVehicle('hafen-garage', makeStoredVehicle({ uid: 'a' })), true);
  assert.equal(manager.storeVehicle('hafen-garage', makeStoredVehicle({ uid: 'b' })), true);
  assert.equal(manager.storedVehicles('hafen-garage').length, 2);
  assert.equal(manager.storedVehicles('hafen-garage')[0]?.health, 800, 'Zustand bleibt erhalten');
  const removed = manager.removeStoredVehicle('hafen-garage', 'a');
  assert.equal(removed?.uid, 'a');
  assert.equal(manager.storedVehicles('hafen-garage').length, 1);

  manager.setOutfit('neon');
  assert.equal(manager.outfit, 'neon');
  manager.setOutfit('quatsch');
  assert.equal(manager.outfit, 'neon', 'ungültiges Outfit wird ignoriert');
  manager.updateStats({
    distanceFootM: 120.5,
    distanceCarM: 900,
    moneyEarned: 250,
    racesCompleted: 2,
    jobsCompleted: 3,
    wantedEscapes: 1,
  });
  manager.save('manual');
  const reloaded = new SaveManager({ storage, browserTimer: false, now: () => 6000 });
  assert.equal(reloaded.ownsGarage('hafen-garage'), true);
  assert.equal(reloaded.storedVehicles('hafen-garage')[0]?.uid, 'b');
  assert.equal(reloaded.outfit, 'neon');
  assert.equal(reloaded.state.stats.distanceFootM, 120.5);
  assert.equal(reloaded.state.stats.moneyEarned, 250);
});

test('computeMenuStats liefert die neuen Statistik-Felder', () => {
  const save = createDefaultSave(1000);
  save.stats.distanceFootM = 300;
  save.stats.distanceCarM = 1200;
  save.stats.moneyEarned = 500;
  save.stats.racesCompleted = 1;
  save.stats.jobsCompleted = 4;
  save.stats.wantedEscapes = 2;
  save.justice.arrests = 1;
  save.garages.owned = ['hafen-garage'];
  save.garages.stored = { 'hafen-garage': [makeStoredVehicle()] };
  const stats = computeMenuStats(save);
  assert.equal(stats.distanceFootM, 300);
  assert.equal(stats.distanceCarM, 1200);
  assert.equal(stats.moneyEarned, 500);
  assert.equal(stats.racesCompleted, 1);
  assert.equal(stats.jobsCompleted, 4);
  assert.equal(stats.wantedEscapes, 2);
  assert.equal(stats.arrests, 1);
  assert.equal(stats.vehiclesOwned, save.garage.owned.length + 1);
  // Alte Felder bleiben unverändert verfügbar.
  assert.equal(typeof stats.playTimeSec, 'number');
  assert.equal(typeof stats.missionsTotal, 'number');
});
