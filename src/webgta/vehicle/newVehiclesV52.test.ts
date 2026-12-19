import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveManager, type StorageLike } from '../save/SaveManager.ts';
import { evaluateAutohausAction, getAutohausActions } from '../gameplay/interiorData.ts';
import { evaluateWorkshopAction, getWorkshopActions, workshopEffectText, type WorkshopContext } from '../gameplay/workshopData.ts';
import { VEHICLE_OFFERS, computePerformance, defaultTuning, vehiclePrice } from './tuning.ts';
import { VEHICLE_SPECS, getVehicleSpec } from './vehicleData.ts';
import { IDLE_INPUT, VehiclePhysics } from './VehiclePhysics.ts';
import { resolveVehicleProfile, profileForTrafficKind } from './vehicleClasses.ts';
import { TRAFFIC_CAR_KINDS, TRAFFIC_CAR_SPECS, TRAFFIC_CAR_WEIGHTS } from '../traffic/trafficTypes.ts';
import { canDriveByVehicle } from '../player/driveBy.ts';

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

const NEW_IDS = [
  'flitzer130',
  'fernweh240',
  'kompass280',
  'nomade300',
  'kolibri45',
  'kometRS',
  'phantomX',
  'vulkan460',
  'rabe600',
  'sandfloh400',
] as const;

const NEW_BY_CLASS: Record<string, string> = {
  flitzer130: 'compact',
  fernweh240: 'wagon',
  kompass280: 'pickup',
  nomade300: 'van',
  kolibri45: 'bus',
  kometRS: 'sport',
  phantomX: 'hyper',
  vulkan460: 'muscle',
  rabe600: 'superbike',
  sandfloh400: 'offroad',
};

test('v5.2: zehn neue Fahrzeuge mit eigenen Werten, Preis und Aussehen', () => {
  const seenValues = new Set<string>();
  for (const id of NEW_IDS) {
    const spec = getVehicleSpec(id);
    assert.ok(spec.name.length > 0, `${id} ohne Namen`);
    assert.equal(spec.glb, '', `${id} soll aus dem Baukasten (Code-Geometrie) kommen`);
    assert.equal(spec.profileId, NEW_BY_CLASS[id], `${id} Profil`);
    assert.equal(resolveVehicleProfile(spec).id, NEW_BY_CLASS[id], `${id} Profil aufgelöst`);
    assert.ok(spec.maxSpeed >= 25 && spec.maxSpeed <= 70, `${id} maxSpeed`);
    assert.ok(spec.grip >= 5 && spec.grip <= 11, `${id} Grip`);
    assert.ok(spec.brake >= 14 && spec.brake <= 32, `${id} Bremse`);
    assert.ok(spec.mass >= 150 && spec.mass <= 8000, `${id} Gewicht`);
    seenValues.add(`${spec.maxSpeed}|${spec.grip}|${spec.brake}|${spec.mass}`);
    const offer = VEHICLE_OFFERS.find((candidate) => candidate.specId === id);
    assert.ok(offer, `${id} fehlt im Autohaus`);
    assert.ok(offer.price >= 900 && offer.price <= 7000, `${id} Preis`);
    assert.equal(vehiclePrice(id), offer.price);
  }
  assert.equal(seenValues.size, NEW_IDS.length, 'Werte sollen sich unterscheiden');
  assert.equal(getVehicleSpec('rabe600').category, 'bike');
  assert.equal(getVehicleSpec('rabe600').bikeStyle, 'upright');
  assert.equal(getVehicleSpec('sandfloh400').classId, 'quad');
  assert.ok((getVehicleSpec('kolibri45').seats ?? 0) >= 20);
  assert.ok(getVehicleSpec('phantomX').maxSpeed > getVehicleSpec('kometRS').maxSpeed);
  assert.ok(getVehicleSpec('vulkan460').driftFactor > getVehicleSpec('kompass280').driftFactor);
});

test('v5.2: neue Fahrzeuge stehen im Verkehr und haben Verkehrs-Steckbriefe', () => {
  const kinds = ['citycar', 'estate', 'offroadPickup', 'camperVan', 'midibus', 'trackSport', 'superSport', 'muscleGT', 'motorcycle', 'quad'] as const;
  for (const kind of kinds) {
    assert.ok(TRAFFIC_CAR_KINDS.includes(kind), `${kind} fehlt im Verkehr`);
    const spec = TRAFFIC_CAR_SPECS[kind];
    assert.ok(spec.length > 1.5 && spec.colors.length >= 3, `${kind} Verkehrsdaten`);
    assert.ok(profileForTrafficKind(kind).id.length > 0, `${kind} Profil`);
  }
  assert.equal(TRAFFIC_CAR_WEIGHTS.length, TRAFFIC_CAR_KINDS.length);
  const sum = TRAFFIC_CAR_WEIGHTS.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 0.001, `Summe ${sum}`);
  assert.ok(profileForTrafficKind('superSport').id === 'hyper');
  assert.ok(profileForTrafficKind('offroadPickup').id === 'pickup');
});

test('v5.2: Kauf im Autohaus zieht Geld, legt das Auto in die Garage und speichert', () => {
  const rich = getAutohausActions({ cash: 50000, owned: [] });
  for (const id of NEW_IDS) {
    const action = rich.find((candidate) => candidate.id === `buy:${id}`);
    assert.ok(action && action.enabled, `${id} nicht kaufbar`);
  }
  const poor = evaluateAutohausAction('buy:phantomX', { cash: 100, owned: [] });
  assert.equal(poor.ok, false);
  const bought = evaluateAutohausAction('buy:flitzer130', { cash: 2000, owned: [] });
  assert.equal(bought.ok, true);
  if (!bought.ok) return;
  assert.equal(bought.effect.cashDelta, -950);
  assert.equal(bought.effect.addOwned, 'flitzer130');

  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  save.updatePlayer({ cash: 2000 });
  save.addOwnedVehicle('flitzer130');
  save.removeOwnedVehicle('kestrel240');
  save.save('manual');
  const loaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(loaded.status, 'ok');
  assert.ok(loaded.state.garage.owned.includes('flitzer130'));
  assert.equal(loaded.state.player.cash, 2000);
});

test('v5.2: Motorrad kippt, ist wendiger und stürzt bei Vollbremsung; kein Drive-by', () => {
  const bike = getVehicleSpec('rabe600');
  const car = getVehicleSpec('flitzer130');
  assert.ok(bike.steering > car.steering, 'Motorrad soll enger lenken');
  assert.ok(bike.wheelBase < car.wheelBase, 'Motorrad hat kürzeren Radstand');

  const p = new VehiclePhysics(bike);
  assert.equal(p.isMotorcycle, true);
  assert.equal(p.isTwoWheeler, true);
  p.reset(0, 0, 0);
  for (let i = 0; i < 90; i += 1) p.step(1 / 60, { ...IDLE_INPUT, throttle: 1 }, []);
  assert.ok(p.speed > 12, `Motorrad beschleunigt nicht: ${p.speed}`);
  for (let i = 0; i < 45; i += 1) p.step(1 / 60, { ...IDLE_INPUT, throttle: 0.4, steer: 1 }, []);
  assert.ok(p.lean < -0.08, `Motorrad kippt nicht in die Kurve: ${p.lean}`);

  // Wendekreis: bei gleicher Eingabe dreht das Motorrad stärker als der Kleinwagen.
  const turn = (spec: typeof bike) => {
    const v = new VehiclePhysics(spec);
    v.reset(0, 0, 0);
    for (let i = 0; i < 40; i += 1) v.step(1 / 60, { ...IDLE_INPUT, throttle: 1 }, []);
    const startHeading = v.heading;
    for (let i = 0; i < 60; i += 1) v.step(1 / 60, { ...IDLE_INPUT, throttle: 0.2, steer: 1 }, []);
    return Math.abs(v.heading - startHeading);
  };
  assert.ok(turn(bike) > turn(car) * 1.1, `Motorrad muss enger wenden: ${turn(bike)} vs ${turn(car)}`);

  // Sturz bei Vollbremsung aus Tempo.
  const fast = new VehiclePhysics(bike);
  fast.reset(0, 0, 0);
  for (let i = 0; i < 180; i += 1) fast.step(1 / 60, { ...IDLE_INPUT, throttle: 1 }, []);
  assert.ok(fast.speed > 18, `zu langsam für Sturztest: ${fast.speed}`);
  let crashed = false;
  for (let i = 0; i < 60; i += 1) {
    fast.step(1 / 60, { ...IDLE_INPUT, brake: 1 }, []);
    if (fast.justCrashed) crashed = true;
  }
  assert.equal(crashed, true, 'Vollbremsung soll Sturz auslösen');
  assert.equal(fast.crashed || fast.crashTimer < 1.6, true);
  // Sanftes Bremsen stürzt nicht.
  const gentle = new VehiclePhysics(bike);
  gentle.reset(0, 0, 0);
  for (let i = 0; i < 120; i += 1) gentle.step(1 / 60, { ...IDLE_INPUT, throttle: 1 }, []);
  for (let i = 0; i < 60; i += 1) gentle.step(1 / 60, { ...IDLE_INPUT, brake: 0.4 }, []);
  assert.equal(gentle.justCrashed, false);

  // Kein Drive-by mit dem Motorrad (auch nicht mit Beifahrer).
  assert.equal(canDriveByVehicle(bike.category ?? null), false);
  assert.equal(bike.seats, 1);
  assert.ok(VEHICLE_SPECS.rabe600);
});

test('v5.2: Teile-Shop – Effekt in Worten, Preis, Kauf erst nach Bestätigung (reine Prüfung)', () => {
  const ctx: WorkshopContext = {
    cash: 5000,
    vehicle: {
      specId: 'rabe600',
      name: 'Rabe 600',
      health: 52,
      maxHealth: 52,
      color: 0x2b3a5c,
      tuning: defaultTuning(),
    },
    ownedVehicles: ['kestrel240', 'rabe600'],
    currentSpecId: 'rabe600',
    wantedHeat: 0,
  };
  assert.equal(workshopEffectText('engine', 'engine:1'), '+8 % Leistung · +10 km/h Spitze');
  assert.match(workshopEffectText('tires', 'tires:sport'), /\+18 % Grip/);
  assert.match(workshopEffectText('brakes', 'brakes:2'), /\+32 % Bremskraft/);
  assert.match(workshopEffectText('suspension', 'suspension:2'), /tiefer/);
  assert.match(workshopEffectText('suspension', 'suspension:2'), /härter/);
  assert.match(workshopEffectText('spoiler', 'spoiler:gt'), /GT-Flügel/);
  assert.match(workshopEffectText('windows', 'tint:dark'), /94 % abgedunkelt/);
  assert.match(workshopEffectText('exhaust', 'exhaust:2'), /\+4 % Leistung/);
  for (const action of getWorkshopActions('engine', ctx)) {
    if (action.enabled) assert.ok(workshopEffectText('engine', action.id).length > 0);
  }

  // Prüfung verändert nichts am Geld – erst die Bestätigung (applyWorkshopEffect) bucht.
  const before = ctx.cash;
  const buy = evaluateWorkshopAction('engine', 'engine:1', ctx);
  assert.ok(buy.ok);
  if (buy.ok) {
    assert.equal(buy.effect.cashDelta, -250);
    assert.equal(buy.effect.tuning?.engine, 1);
  }
  assert.equal(ctx.cash, before);
  const perfStock = computePerformance(defaultTuning(), getVehicleSpec('rabe600').maxSpeed);
  const perfTuned = computePerformance({ ...defaultTuning(), engine: 1, tires: 'sport', brakes: 1, suspension: 1 }, getVehicleSpec('rabe600').maxSpeed);
  assert.ok(perfTuned.accelMul > perfStock.accelMul);
  assert.ok(perfTuned.gripMul > perfStock.gripMul);
  assert.ok(perfTuned.brakeMul > perfStock.brakeMul);
});

test('v5.2: getuntes neues Fahrzeug bleibt im Spielstand und ist wieder abholbar', () => {
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  save.addOwnedVehicle('kometRS');
  const tuning = { ...defaultTuning(), engine: 3, tires: 'sport' as const, brakes: 2, suspension: 2, spoiler: 'gt' as const, exhaust: 2, color: 0xff5a1f };
  save.setVehicleTuning('kometRS', tuning);
  assert.equal(save.save('manual'), true);

  const loaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(loaded.status, 'ok');
  assert.ok(loaded.state.garage.owned.includes('kometRS'));
  const back = loaded.state.garage.tuning.kometRS!;
  assert.equal(back.engine, 3);
  assert.equal(back.tires, 'sport');
  assert.equal(back.brakes, 2);
  assert.equal(back.suspension, 2);
  assert.equal(back.spoiler, 'gt');
  assert.equal(back.exhaust, 2);
  assert.equal(back.color, 0xff5a1f);
  // Leistung wirkt auch nach dem Laden.
  const perf = computePerformance(back, getVehicleSpec('kometRS').maxSpeed);
  assert.ok(perf.accelMul > 1.25 && perf.accelMul <= 1.35);
  assert.ok(perf.gripMul > 1.2);
  assert.ok(perf.bodyRollMul < 0.7);
});
