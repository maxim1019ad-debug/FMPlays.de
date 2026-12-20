import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveManager, type StorageLike } from '../save/SaveManager.ts';
import { PAINT_FINISHES, computePerformance, defaultTuning, sanitizeTuning, VEHICLE_OFFERS } from '../vehicle/tuning.ts';
import { IDLE_INPUT, VehiclePhysics } from '../vehicle/VehiclePhysics.ts';
import { getVehicleSpec } from '../vehicle/vehicleData.ts';
import { PAINT_COLORS } from './shopData.ts';
import {
  WORKSHOP_CATEGORIES,
  evaluateWorkshopAction,
  getWorkshopActions,
  type WorkshopContext,
} from './workshopData.ts';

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

function baseContext(overrides: Partial<WorkshopContext> = {}): WorkshopContext {
  return {
    cash: 2000,
    vehicle: {
      specId: 'kestrel240',
      name: 'Kestrel 240',
      health: 100,
      maxHealth: 100,
      color: PAINT_COLORS[0]!,
      tuning: defaultTuning(),
    },
    ownedVehicles: ['kestrel240'],
    currentSpecId: 'kestrel240',
    wantedHeat: 0,
    ...overrides,
  };
}

function actionFor(ctx: WorkshopContext, category: Parameters<typeof getWorkshopActions>[0], id: string) {
  return getWorkshopActions(category, ctx).find((action) => action.id === id);
}

test('Werkstatt-Katalog: Kategorien, Preise und Auswahl passen zum Auftrag', () => {
  assert.ok(WORKSHOP_CATEGORIES.length >= 10);
  const ctx = baseContext({ cash: 5000, vehicle: { ...baseContext().vehicle!, health: 50, maxHealth: 100, color: 0x123456 } });

  const paint = getWorkshopActions('paint', { ...ctx, vehicle: { ...ctx.vehicle!, tuning: { ...defaultTuning(), finish: 'matte' } } });
  const tones = paint.filter((action) => action.id.startsWith('paint:'));
  const finishes = paint.filter((action) => action.id.startsWith('finish:'));
  assert.ok(tones.length >= 16 && tones.length <= 24, `Farbtöne: ${tones.length}`);
  const finishPrices = PAINT_FINISHES.map((finish) => finish.price).sort((a, b) => a - b);
  assert.deepEqual(finishPrices, [100, 160, 220]);
  for (const finish of finishes) {
    if (finish.enabled) assert.ok(finish.price >= 100 && finish.price <= 250);
  }

  const engine = getWorkshopActions('engine', ctx);
  assert.deepEqual(engine.map((action) => action.price), [0, 250, 650, 1100]);
  const turbo = getWorkshopActions('turbo', ctx);
  assert.deepEqual(turbo.map((action) => action.price), [0, 300, 750]);
  const tires = getWorkshopActions('tires', ctx);
  assert.equal(tires.filter((action) => action.id.startsWith('tires:')).length, 3);
  assert.equal(tires.filter((action) => action.id.startsWith('rims:')).length, 5);
  assert.equal(getWorkshopActions('brakes', ctx).length, 3);
  assert.equal(getWorkshopActions('windows', ctx).length, 3);
  assert.ok(getWorkshopActions('body', ctx).filter((action) => action.id !== 'body:none').length >= 3);
  assert.equal(getWorkshopActions('horn', ctx).length, 3);

  const vehicles = getWorkshopActions('vehicles', ctx);
  assert.equal(vehicles.length, VEHICLE_OFFERS.length);
  assert.equal(VEHICLE_OFFERS.length, 46);
  for (const offer of VEHICLE_OFFERS) assert.ok(offer.price >= 300 && offer.price <= 45000);
  for (const id of ['falkeGP', 'sattelzug', 'stadtbus', 'gabelstapler', 'stadtrad']) {
    assert.ok(VEHICLE_OFFERS.some((offer) => offer.specId === id), `${id} fehlt im Autohaus`);
  }
  // Auflieger und U-Bahn sind keine Kauf-Fahrzeuge.
  assert.ok(!VEHICLE_OFFERS.some((offer) => offer.specId === 'semiTrailer' || offer.specId === 'ubahn'));
});

test('Werkstatt: Motor, Turbo, Bremsen und Reifen liefern die richtige Physik', () => {
  const spec = getVehicleSpec('kestrel240');
  const stock = computePerformance(defaultTuning(), spec.maxSpeed);
  assert.equal(stock.accelMul, 1);
  assert.equal(stock.topSpeedMul, 1);
  assert.equal(stock.gripMul, 1);
  assert.equal(stock.brakeMul, 1);

  const stage3 = computePerformance({ ...defaultTuning(), engine: 3 }, spec.maxSpeed);
  assert.ok(Math.abs(stage3.accelMul - 1.25) < 1e-9);
  // +30 km/h auf die reale Serie-Spitze (1,16 × maxSpeed)
  assert.ok(stage3.topSpeedMul > 1.1 && stage3.topSpeedMul < 1.25);

  const turbo2 = computePerformance({ ...defaultTuning(), turbo: 2 }, spec.maxSpeed);
  assert.ok(turbo2.nitroThrustMul > 1.3);
  assert.ok(turbo2.nitroTopMul > 1.05);
  assert.ok(turbo2.nitroDrainMul < 0.8);
  assert.ok(turbo2.nitroRegenMul > 1.4);
  assert.ok(turbo2.nitroCooldownMul < 0.8);

  const sport = computePerformance({ ...defaultTuning(), tires: 'sport' }, spec.maxSpeed);
  assert.ok(sport.gripMul > 1.1);
  const offroad = computePerformance({ ...defaultTuning(), tires: 'offroad' }, spec.maxSpeed);
  assert.ok(offroad.gripMul > 1.05 && offroad.gripMul < sport.gripMul);

  const brakes2 = computePerformance({ ...defaultTuning(), brakes: 2 }, spec.maxSpeed);
  assert.ok(brakes2.brakeMul > 1.25);
  assert.ok(brakes2.steerMul > 1.1);
});

test('Physik: Motor-Stufe 3 erhöht Beschleunigung und Top-Speed dauerhaft', () => {
  const spec = getVehicleSpec('kestrel240');
  const run = (tuning = defaultTuning(), seconds = 30) => {
    const physics = new VehiclePhysics(spec);
    physics.performance = computePerformance(tuning, spec.maxSpeed);
    physics.reset(0, 0, 0);
    let top = 0;
    for (let i = 0; i < seconds * 60; i += 1) {
      physics.step(1 / 60, { ...IDLE_INPUT, throttle: 1 }, []);
      top = Math.max(top, physics.speed);
    }
    return top;
  };
  const stockTop = run(defaultTuning());
  const stage3Top = run({ ...defaultTuning(), engine: 3 });
  assert.ok(stage3Top > stockTop + 7, `Tuned ${stage3Top} vs Serie ${stockTop}`);
  assert.ok(stage3Top <= stockTop + 30 / 3.6 + 0.3, 'Nicht mehr als +30 km/h');

  const stockEarly = run(defaultTuning(), 3);
  const stage3Early = run({ ...defaultTuning(), engine: 3 }, 3);
  assert.ok(stage3Early > stockEarly * 1.08, `Beschleunigung spürbar: ${stage3Early} vs ${stockEarly}`);
});

test('Physik: Bremsen und Reifen verkürzen den Bremsweg bzw. verbessern den Grip', () => {
  const spec = getVehicleSpec('kestrel240');
  const brakeDistance = (tuning = defaultTuning()) => {
    const physics = new VehiclePhysics(spec);
    physics.performance = computePerformance(tuning, spec.maxSpeed);
    physics.reset(0, 0, 0);
    physics.vz = 25;
    let dist = 0;
    for (let i = 0; i < 600; i += 1) {
      physics.step(1 / 60, { ...IDLE_INPUT, brake: 1 }, []);
      dist += physics.speed / 60;
      if (physics.speed < 0.5) break;
    }
    return dist;
  };
  const stockDist = brakeDistance();
  const tunedDist = brakeDistance({ ...defaultTuning(), brakes: 2 });
  assert.ok(tunedDist < stockDist * 0.85, `Bremsweg ${tunedDist} vs ${stockDist}`);

  const lateralAfter = (tuning = defaultTuning()) => {
    const physics = new VehiclePhysics(spec);
    physics.performance = computePerformance(tuning, spec.maxSpeed);
    physics.reset(0, 0, 0);
    physics.vx = -8;
    physics.vz = 20;
    for (let i = 0; i < 6; i += 1) physics.step(1 / 60, { ...IDLE_INPUT, throttle: 1 }, []);
    return Math.abs(physics.vLat);
  };
  const stockLat = lateralAfter();
  const sportLat = lateralAfter({ ...defaultTuning(), tires: 'sport' });
  assert.ok(sportLat < stockLat, `Grip: ${sportLat} vs ${stockLat}`);
});

test('Werkstatt: Lack, Finish und Fahndungs-Regel bleiben erhalten', () => {
  const ctx = baseContext({ cash: 1000, wantedHeat: 30 });
  const red = evaluateWorkshopAction('paint', `paint:${0x1b4fa8}`, ctx);
  assert.ok(red.ok);
  if (!red.ok) return;
  assert.equal(red.effect.cashDelta, -100); // Glanzlack
  assert.equal(red.effect.tuning?.color, 0x1b4fa8);
  assert.equal(red.effect.wantedHeat, 10); // 2★ → 1★
  assert.equal(red.effect.stat, 'repaint');

  const matteCtx = baseContext({ cash: 1000, vehicle: { ...baseContext().vehicle!, tuning: { ...defaultTuning(), finish: 'gloss' } } });
  const matte = evaluateWorkshopAction('paint', 'finish:matte', matteCtx);
  assert.ok(matte.ok);
  if (!matte.ok) return;
  assert.equal(matte.effect.cashDelta, -160);
  assert.equal(matte.effect.tuning?.finish, 'matte');

  const hot = baseContext({ cash: 1000, wantedHeat: 70 });
  const hotResult = evaluateWorkshopAction('paint', `paint:${0x1b4fa8}`, hot);
  assert.ok(hotResult.ok);
  if (hotResult.ok) assert.equal(hotResult.effect.wantedHeat, 25); // 3★ → 2★

  const tooHot = baseContext({ cash: 1000, wantedHeat: 85 });
  const tooHotResult = evaluateWorkshopAction('paint', `paint:${0x1b4fa8}`, tooHot);
  assert.ok(tooHotResult.ok);
  if (tooHotResult.ok) assert.equal(tooHotResult.effect.wantedHeat, 85); // 4★+: keine Senkung

  const poor = baseContext({ cash: 50 });
  const poorResult = evaluateWorkshopAction('paint', `paint:${0x1b4fa8}`, poor);
  assert.equal(poorResult.ok, false);
  if (!poorResult.ok) assert.equal(poorResult.message, 'Zu wenig Geld');

  // Schon lackierte Farbe ist deaktiviert.
  assert.equal(actionFor(baseContext(), 'paint', `paint:${PAINT_COLORS[0]}`)?.enabled, false);
});

test('Werkstatt: Tuning kaufen zieht den richtigen Preis und verbietet Rückschritt', () => {
  const ctx = baseContext({ cash: 1000 });
  const turbol = evaluateWorkshopAction('turbo', 'turbo:1', ctx);
  assert.ok(turbol.ok);
  if (!turbol.ok) return;
  assert.equal(turbol.effect.cashDelta, -300);
  assert.equal(turbol.effect.tuning?.turbo, 1);

  const turbo2 = evaluateWorkshopAction('turbo', 'turbo:2', ctx);
  assert.ok(turbo2.ok);
  if (turbo2.ok) assert.equal(turbo2.effect.cashDelta, -750);

  const upgraded = baseContext({ cash: 500, vehicle: { ...baseContext().vehicle!, tuning: { ...defaultTuning(), engine: 2 } } });
  const weaker = evaluateWorkshopAction('engine', 'engine:1', upgraded);
  assert.equal(weaker.ok, false);
  const noMoney = evaluateWorkshopAction('engine', 'engine:3', upgraded);
  assert.equal(noMoney.ok, false);
  if (!noMoney.ok) assert.equal(noMoney.message, 'Zu wenig Geld');
  const stage3 = evaluateWorkshopAction('engine', 'engine:3', baseContext({ cash: 1100, vehicle: { ...baseContext().vehicle!, tuning: { ...defaultTuning(), engine: 2 } } }));
  assert.ok(stage3.ok);
  if (stage3.ok) {
    assert.equal(stage3.effect.cashDelta, -1100);
    assert.equal(stage3.effect.tuning?.engine, 3);
  }
});

test('Werkstatt: Felgen, Reifen, Scheiben, Spoiler und Hupe kosten und wirken', () => {
  const ctx = baseContext({ cash: 5000 });
  const expectations: Array<[Parameters<typeof evaluateWorkshopAction>[0], string, number]> = [
    ['tires', 'tires:sport', -220],
    ['tires', 'rims:gold', -180],
    ['windows', 'tint:dark', -160],
    ['body', 'body:wing', -350],
    ['brakes', 'brakes:2', -520],
    ['horn', 'horn:deep', -70],
  ];
  for (const [category, id, cost] of expectations) {
    const result = evaluateWorkshopAction(category, id, ctx);
    assert.ok(result.ok, `${category}/${id}`);
    if (result.ok) assert.equal(result.effect.cashDelta, cost);
  }
  const wing = evaluateWorkshopAction('body', 'body:wing', ctx);
  if (wing.ok) assert.equal(wing.effect.tuning?.bodyKit, 'wing');
  const deep = evaluateWorkshopAction('horn', 'horn:deep', ctx);
  if (deep.ok) assert.equal(deep.effect.tuning?.horn, 'deep');
  // Abmontieren ist kostenlos erlaubt, wenn etwas montiert ist.
  const withWing = baseContext({ vehicle: { ...baseContext().vehicle!, tuning: { ...defaultTuning(), bodyKit: 'wing' } } });
  const removed = evaluateWorkshopAction('body', 'body:none', withWing);
  assert.ok(removed.ok);
  if (removed.ok) assert.equal(removed.effect.cashDelta, 0);
});

test('Werkstatt: Fahrzeuge kaufen und wechseln', () => {
  const rich = baseContext({ cash: 5000 });
  const buy = evaluateWorkshopAction('vehicles', 'buy:viperaRS', rich);
  assert.ok(buy.ok);
  if (!buy.ok) return;
  assert.equal(buy.effect.cashDelta, -4000);
  assert.equal(buy.effect.boughtVehicle, 'viperaRS');
  assert.equal(buy.effect.switchVehicle, 'viperaRS');
  assert.equal((rich.cash = 900, evaluateWorkshopAction('vehicles', 'buy:precinct9', rich).ok), false);

  const owned = baseContext({ ownedVehicles: ['kestrel240', 'viperaRS'], currentSpecId: 'kestrel240' });
  const drive = evaluateWorkshopAction('vehicles', 'drive:viperaRS', owned);
  assert.ok(drive.ok);
  if (drive.ok) {
    assert.equal(drive.effect.cashDelta, 0);
    assert.equal(drive.effect.switchVehicle, 'viperaRS');
  }
  const active = evaluateWorkshopAction('vehicles', 'drive:kestrel240', owned);
  assert.equal(active.ok, false);
  const notOwned = evaluateWorkshopAction('vehicles', 'drive:viperaRS', baseContext());
  assert.equal(notOwned.ok, false);
  // Das aktive Auto kann nicht gekauft werden.
  assert.equal(actionFor(owned, 'vehicles', 'buy:kestrel240'), undefined);
});

test('Garage im Spielstand: Kauf und Tuning überleben Speichern/Laden, alte Saves laden weiter', () => {
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  save.updatePlayer({ cash: 400 });
  save.addOwnedVehicle('viperaRS');
  const tuning = { ...defaultTuning(), engine: 2, turbo: 1, rims: 'gold' as const, color: 0xd7263d, bodyKit: 'wing' as const, horn: 'high' as const };
  save.setVehicleTuning('kestrel240', tuning);
  assert.equal(save.save('manual'), true);

  const loaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(loaded.status, 'ok');
  assert.deepEqual(loaded.state.garage.owned.sort(), ['kestrel240', 'viperaRS']);
  assert.deepEqual(loaded.state.garage.tuning.kestrel240, tuning);
  assert.equal(loaded.state.player.cash, 400);

  // Alter Spielstand ohne garage-Feld: lädt, Startauto ist im Besitz, gespeichertes Auto wird übernommen.
  const legacy = JSON.parse(storage.getItem('nebelhafen.save.v1')!) as Record<string, unknown>;
  delete legacy.garage;
  legacy.vehicle = { id: 'viperaRS_3', name: 'Vipera RS', health: 80, x: 1, y: 0, z: 2, heading: 0, color: 0xc41f2b };
  storage.setItem('nebelhafen.save.v1', JSON.stringify(legacy));
  const old = new SaveManager({ storage, now: () => 3000, browserTimer: false });
  assert.equal(old.status, 'ok');
  assert.ok(old.state.garage.owned.includes('kestrel240'));
  assert.ok(old.state.garage.owned.includes('viperaRS'));
  assert.deepEqual(old.state.garage.tuning, {});
  assert.equal(old.state.vehicle.name, 'Vipera RS');
});

test('Tuning-Sanitizing: kaputte Werte fallen auf Serie zurück', () => {
  const broken = sanitizeTuning({ engine: 99, turbo: -4, finish: 'chrome', rims: 'pink', color: 'rot', tires: 7 });
  const clean = defaultTuning();
  assert.equal(broken.engine, 3);
  assert.equal(broken.turbo, 0);
  assert.equal(broken.finish, clean.finish);
  assert.equal(broken.rims, clean.rims);
  assert.equal(broken.color, null);
  assert.equal(broken.tires, clean.tires);
});
