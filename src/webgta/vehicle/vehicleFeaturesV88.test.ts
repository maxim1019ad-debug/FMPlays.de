import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { getVehicleSpec, VEHICLE_SPECS } from './vehicleData.ts';
import { VEHICLE_OFFERS, computePerformance, defaultTuning, vehiclePrice } from './tuning.ts';
import { resolveVehicleProfile, profileForTrafficKind, VEHICLE_CLASS_PROFILES } from './vehicleClasses.ts';
import { IDLE_INPUT, VehiclePhysics, type VehicleInputState } from './VehiclePhysics.ts';
import { DrivingInputProcessor, type RawDrivingInput } from './drivingInput.ts';
import { TRAFFIC_CAR_KINDS, TRAFFIC_CAR_SPECS, TRAFFIC_CAR_WEIGHTS } from '../traffic/trafficTypes.ts';
import { evaluateWorkshopAction, type WorkshopContext } from '../gameplay/workshopData.ts';
import { cargoCapacity, VehicleCargo } from './cargo.ts';
import { getAutohausActions, evaluateAutohausAction } from '../gameplay/interiorData.ts';

const DT = 1 / 60;
const gas: VehicleInputState = { ...IDLE_INPUT, throttle: 1 };
const brakeIn: VehicleInputState = { ...IDLE_INPUT, brake: 1 };

function drive(p: VehiclePhysics, input: VehicleInputState, seconds: number, env?: Parameters<VehiclePhysics['step']>[3]): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i += 1) p.step(DT, input, [], env);
}

function raw(overrides: Partial<RawDrivingInput> = {}): RawDrivingInput {
  return { forward: false, backward: false, left: false, right: false, stickX: 0, stickY: 0, handbrake: false, nitro: false, ...overrides };
}

const NEW_IDS = ['kleintransporter', 'pritsche250', 'kehrmaschine', 'funkTaxi', 'leichtkraft125', 'donner850'] as const;

test('v8.8: sechs neue Fahrzeuge – Daten, Preise, Kauf und Verkehr', () => {
  for (const id of NEW_IDS) {
    const spec = getVehicleSpec(id);
    assert.ok(spec.name.length > 0, `${id} ohne Namen`);
    assert.equal(spec.glb, '', `${id} soll aus dem Baukasten kommen`);
    assert.ok(spec.profileId && spec.profileId in VEHICLE_CLASS_PROFILES, `${id} Profil`);
    assert.equal(resolveVehicleProfile(spec).id, spec.profileId);
    const offer = VEHICLE_OFFERS.find((o) => o.specId === id);
    assert.ok(offer, `${id} fehlt im Autohaus`);
    assert.equal(vehiclePrice(id), offer.price);
    assert.ok(offer.price >= 1200 && offer.price <= 7500, `${id} Preis ${offer.price}`);
  }
  // Balancing: Kehrmaschine langsam/schwer, Motorräder klar unterschiedlich stark.
  assert.ok(getVehicleSpec('kehrmaschine').mass > 4000);
  assert.ok(getVehicleSpec('kehrmaschine').maxSpeed < getVehicleSpec('pritsche250').maxSpeed);
  assert.ok(getVehicleSpec('donner850').maxSpeed > getVehicleSpec('leichtkraft125').maxSpeed * 1.4);
  assert.ok(getVehicleSpec('donner850').accel > getVehicleSpec('leichtkraft125').accel);
  assert.equal(getVehicleSpec('funkTaxi').hasRoofSign, true);
  assert.equal(getVehicleSpec('donner850').category, 'bike');
  assert.equal(getVehicleSpec('leichtkraft125').category, 'bike');
  // Reisebus bleibt kaufbar und im Verkehr.
  assert.ok(VEHICLE_OFFERS.some((o) => o.specId === 'reisebus'));
  assert.ok(TRAFFIC_CAR_KINDS.includes('coach'));

  // Jedes neue Fahrzeug ist kaufbar und im Verkehr vorhanden.
  const rich = getAutohausActions({ cash: 100000, owned: [] });
  for (const id of NEW_IDS) {
    assert.ok(rich.some((a) => a.id === `buy:${id}` && a.enabled), `${id} nicht kaufbar`);
    const kind = id === 'kleintransporter' ? 'transporter'
      : id === 'pritsche250' ? 'pickupCargo'
      : id === 'kehrmaschine' ? 'sweeper'
      : id === 'funkTaxi' ? 'taxiSign'
      : id === 'leichtkraft125' ? 'lightBike'
      : 'tourer';
    assert.ok(TRAFFIC_CAR_KINDS.includes(kind as never), `${id} fehlt im Verkehr`);
    assert.ok(TRAFFIC_CAR_SPECS[kind as keyof typeof TRAFFIC_CAR_SPECS].colors.length >= 2, `${kind} Farben`);
    assert.ok(profileForTrafficKind(kind).id.length > 0);
  }
  assert.equal(TRAFFIC_CAR_KINDS.length, TRAFFIC_CAR_WEIGHTS.length);
  const sum = TRAFFIC_CAR_WEIGHTS.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 0.001, `Gewichte Summe ${sum}`);
  const buy = evaluateAutohausAction('buy:pritsche250', { cash: 5000, owned: [] });
  assert.equal(buy.ok, true);
  assert.equal(VEHICLE_SPECS.leichtkraft125.profileId, 'lightbike');
});

test('v8.8: weichere Lenkung, weiches Gas, kräftigeres Bremsen, sauberer Rückwärtsgang', () => {
  // Gas rampt weich auf, kein Vollgas-Sprung im ersten Frame.
  const input = new DrivingInputProcessor();
  const rawGas = raw({ forward: true });
  const first = input.update(DT, rawGas, 0, 40);
  assert.ok(first.throttle > 0.05 && first.throttle < 0.5, `Gas zu hart: ${first.throttle}`);
  let full = first;
  for (let i = 0; i < 60; i += 1) full = input.update(DT, rawGas, 0, 40);
  assert.ok(full.throttle > 0.98, `Gas erreicht nicht voll: ${full.throttle}`);

  // Lenkung folgt weicher als ein direkter Sprung.
  const steer = new DrivingInputProcessor();
  const steerFirst = steer.update(DT, raw({ stickX: 1 }), 10, 40);
  assert.ok(steerFirst.steer < 0.15, `Lenkung springt: ${steerFirst.steer}`);

  // Kein Durchdrehen der Reifen bei normalem Start auf trockenem Asphalt.
  const car = new VehiclePhysics(getVehicleSpec('kestrel240'));
  car.reset(0, 0, 0);
  let tc = false;
  for (let i = 0; i < 120; i += 1) {
    const state = input.update(DT, rawGas, car.speed, car.spec.maxSpeed);
    car.step(DT, state, [], { surface: 'asphalt' });
    if (car.tcActive) tc = true;
  }
  assert.equal(tc, false, 'Reifen drehen beim Start auf Asphalt durch');
  assert.ok(car.speed > 8, `zu langsam: ${car.speed}`);

  // Bremsen: trockener Bremsweg deutlich kürzer als nass, ABS/Quietschen spürbar.
  const distance = (wetness: number): { dist: number; slip: number; abs: boolean } => {
    const p = new VehiclePhysics(getVehicleSpec('kestrel240'));
    p.reset(0, 0, 0);
    p.vz = 25;
    let dist = 0;
    let maxSlip = 0;
    let abs = false;
    for (let i = 0; i < 2400; i += 1) {
      p.step(DT, brakeIn, [], { surface: 'asphalt', wetness });
      dist += p.speed * DT;
      maxSlip = Math.max(maxSlip, p.slip);
      abs = abs || p.absActive;
      if (p.speed < 0.5) break;
    }
    return { dist, slip: maxSlip, abs };
  };
  const dry = distance(0);
  const wet = distance(1);
  assert.ok(dry.abs, 'ABS sollte regeln');
  assert.ok(dry.slip > 0.3, `Bremsen soll Quietschen erzeugen: ${dry.slip}`);
  assert.ok(dry.dist < 55, `Bremsweg zu lang: ${dry.dist}`);
  assert.ok(wet.dist > dry.dist * 1.15, `nass ${wet.dist} vs trocken ${dry.dist}`);

  // Rückwärtsgang: erst stehen bleiben, dann sauber rückwärts rollen.
  const rev = new VehiclePhysics(getVehicleSpec('kestrel240'));
  rev.reset(0, 0, 0);
  rev.vz = 8;
  let minLong = Infinity;
  for (let i = 0; i < 30; i += 1) {
    rev.step(DT, brakeIn, [], { surface: 'asphalt' });
    minLong = Math.min(minLong, rev.vLong);
  }
  assert.ok(minLong > -0.01, `Rückwärtsgang springt beim Bremsen: ${minLong}`);
  drive(rev, brakeIn, 2.5, { surface: 'asphalt' });
  assert.ok(rev.vLong < -1, 'kommt nicht rückwärts in Fahrt');
  assert.equal(rev.gear, -1);
  assert.ok(Math.abs(rev.vLong) < 12, 'Rückwärts zu schnell');
});

test('v8.8: Handbremse driftet auf nasser und verschneiter Straße stärker als trocken', () => {
  const drift = (env: { surface?: 'asphalt'; wetness?: number; snow?: number }): { lat: number; heading: number } => {
    const p = new VehiclePhysics(getVehicleSpec('bronto440'));
    p.reset(0, 0, 0);
    drive(p, gas, 2.5, env);
    const start = p.heading;
    drive(p, { ...gas, steer: 1, handbrake: true }, 0.8, env);
    return { lat: Math.abs(p.vLat), heading: Math.abs(p.heading - start) };
  };
  const dry = drift({ surface: 'asphalt' });
  const wet = drift({ surface: 'asphalt', wetness: 1 });
  const snow = drift({ surface: 'asphalt', snow: 1 });
  assert.ok(wet.lat > dry.lat * 1.05, `nass ${wet.lat} vs trocken ${dry.lat}`);
  assert.ok(snow.lat > dry.lat * 1.05, `Schnee ${snow.lat} vs trocken ${dry.lat}`);
  assert.ok(snow.lat > dry.lat, 'Schnee driftet stärker als trocken');
  assert.ok(wet.heading > 1.5, `nass dreht beim Drift: ${wet.heading}`);
  const p = new VehiclePhysics(getVehicleSpec('bronto440'));
  p.reset(0, 0, 0);
  drive(p, gas, 2.5, { surface: 'asphalt', snow: 1 });
  drive(p, { ...gas, steer: 1, handbrake: true }, 0.5, { surface: 'asphalt', snow: 1 });
  assert.equal(p.drifting, true);
});

test('v8.8: Schaden – Kratzerstufe, Leistungsverlust, Motor aus bei Totalschaden, Reparatur/Abschleppen', () => {
  const spec = getVehicleSpec('kestrel240');
  const healthy = new VehiclePhysics(spec);
  healthy.reset(0, 0, 0);
  drive(healthy, gas, 3, { surface: 'asphalt' });
  assert.equal(healthy.damageTier, 0);
  assert.equal(healthy.engineOn, true);

  const damaged = new VehiclePhysics(spec);
  damaged.reset(0, 0, 0);
  damaged.health = spec.maxHealth * 0.35;
  assert.equal(damaged.damageTier, 2);
  assert.ok(damaged.damagePowerFactor < 0.85 && damaged.damagePowerFactor > 0.5);
  drive(damaged, gas, 3, { surface: 'asphalt' });
  assert.ok(damaged.speed < healthy.speed * 0.92, `Leistungsverlust fehlt: ${damaged.speed} vs ${healthy.speed}`);

  // Totalschaden: Motor aus, Wrack rollt nicht mehr.
  damaged.applyDamage(9999);
  assert.equal(damaged.destroyed, true);
  assert.equal(damaged.engineOn, false);
  assert.equal(damaged.damageTier, 3);
  drive(damaged, gas, 1, { surface: 'asphalt' });
  assert.ok(damaged.speed < 1, 'Wrack fährt trotz Totalschaden');

  // Abschleppen: notdürftig repariert, Motor läuft wieder.
  damaged.recoverFromWreck(0.35);
  assert.equal(damaged.destroyed, false);
  assert.equal(damaged.engineOn, true);
  assert.ok(Math.abs(damaged.health - spec.maxHealth * 0.35) < 0.01);

  // Werkstatt: Reparatur setzt auf 100 % und hebt Totalschaden auf.
  damaged.applyDamage(9999);
  assert.equal(damaged.destroyed, true);
  damaged.repairTo(spec.maxHealth);
  assert.equal(damaged.destroyed, false);
  assert.equal(damaged.health, spec.maxHealth);
  assert.equal(damaged.damageTier, 0);
});

test('v8.8: Ladung – Pick-up und Transporter laden, Ladung rutscht in zu schnellen Kurven raus', () => {
  assert.ok(cargoCapacity(getVehicleSpec('pritsche250')) >= 4);
  assert.ok(cargoCapacity(getVehicleSpec('kleintransporter')) >= 3);
  assert.equal(cargoCapacity(getVehicleSpec('kestrel240')), 0);

  const pure = new VehicleCargo(2);
  assert.equal(pure.load('box'), true);
  assert.equal(pure.load('loot'), true);
  assert.equal(pure.load('box'), false, 'Kapazität überschritten');
  assert.equal(pure.count, 2);
  assert.ok(pure.step(DT, 30, 1, false, 2000) === 1, 'zu schnelle Kurve verliert Ladung');
  assert.equal(pure.droppedLastStep, true);
  assert.equal(pure.count, 1);

  const pickup = new VehiclePhysics(getVehicleSpec('pritsche250'));
  pickup.reset(0, 0, 0);
  assert.equal(pickup.triggerAction(), true, 'Aktion lädt eine Kiste');
  assert.equal(pickup.cargo.count, 1);
  assert.match(pickup.lastActionMessage, /geladen/i);
  assert.equal(pickup.loadCargo('loot'), true);
  assert.equal(pickup.cargo.count, 2);

  // Beladung macht das Auto etwas träger.
  const empty = new VehiclePhysics(getVehicleSpec('pritsche250'));
  empty.reset(0, 0, 0);
  drive(empty, gas, 2.5, { surface: 'asphalt' });
  drive(pickup, gas, 2.5, { surface: 'asphalt' });
  assert.ok(pickup.speed < empty.speed, `Ladung bremst nicht: ${pickup.speed} vs ${empty.speed}`);

  // Sanfte Fahrt verliert keine Ladung, zu schnelle Kurve mit Handbremse schon.
  const careful = new VehiclePhysics(getVehicleSpec('pritsche250'));
  careful.reset(0, 0, 0);
  careful.loadCargo('box');
  careful.loadCargo('loot');
  drive(careful, { ...gas, throttle: 0.3 }, 2, { surface: 'asphalt' });
  drive(careful, { ...IDLE_INPUT, throttle: 0.2, steer: 0.4 }, 0.6, { surface: 'asphalt' });
  assert.equal(careful.cargo.count, 2, 'sanfte Kurve verliert Ladung');

  careful.vz = 24;
  let dropped = false;
  for (let i = 0; i < 90; i += 1) {
    careful.step(DT, { ...IDLE_INPUT, throttle: 0.8, steer: 1, handbrake: true }, [], { surface: 'asphalt' });
    if (careful.cargoDroppedLastStep) dropped = true;
  }
  assert.equal(dropped, true, 'zu schnelle Kurve verliert keine Ladung');
  assert.ok(careful.cargo.count < 2);
  assert.equal(pickup.unloadCargo(), 2);
  assert.equal(pickup.cargo.count, 0);

  // Beim Transporter klappt das Laden ebenso.
  const van = new VehiclePhysics(getVehicleSpec('kleintransporter'));
  van.reset(0, 0, 0);
  assert.equal(van.triggerAction(), true);
  assert.equal(van.cargo.count, 1);
});

test('v8.8: Werkstatt-Tuning wirkt auf die neuen Fahrzeuge', () => {
  for (const id of NEW_IDS) {
    const spec = getVehicleSpec(id);
    const stock = computePerformance(defaultTuning(), spec.maxSpeed);
    const tuned = computePerformance(
      { ...defaultTuning(), engine: 2, turbo: 1, tires: 'sport', brakes: 2, suspension: 2, exhaust: 1, gearbox: 1 },
      spec.maxSpeed,
    );
    assert.ok(tuned.accelMul > stock.accelMul, `${id}: Motorleistung`);
    assert.ok(tuned.topSpeedMul > stock.topSpeedMul, `${id}: Spitze`);
    assert.ok(tuned.gripMul > stock.gripMul, `${id}: Grip`);
    assert.ok(tuned.brakeMul > stock.brakeMul, `${id}: Bremsen`);
    assert.ok(tuned.steerMul > stock.steerMul, `${id}: Lenkung`);
  }

  // Tuning-Kauf für ein neues Fahrzeug (Prüfung bucht erst bei Bestätigung).
  const ctx: WorkshopContext = {
    cash: 4000,
    vehicle: {
      specId: 'pritsche250',
      name: 'Pritsche 250',
      health: 150,
      maxHealth: 150,
      color: 0x9a4b24,
      tuning: defaultTuning(),
    },
    ownedVehicles: ['kestrel240', 'pritsche250'],
    currentSpecId: 'pritsche250',
    wantedHeat: 0,
  };
  const engineBuy = evaluateWorkshopAction('engine', 'engine:1', ctx);
  assert.equal(engineBuy.ok, true);
  if (engineBuy.ok) {
    assert.equal(engineBuy.effect.cashDelta, -250);
    assert.equal(engineBuy.effect.tuning?.engine, 1);
  }
  const repairBuy = evaluateWorkshopAction('repair', 'repair', {
    ...ctx,
    vehicle: { ...ctx.vehicle!, health: 40 },
  });
  assert.equal(repairBuy.ok, true);
  if (repairBuy.ok) {
    assert.equal(repairBuy.effect.vehicleHealth, 150);
    assert.equal(repairBuy.effect.repairTires, true);
  }

  // Tuning wirkt auch in der Physik der neuen Fahrzeuge (Motor Stufe 2 schneller).
  const stockCar = new VehiclePhysics(getVehicleSpec('pritsche250'));
  stockCar.reset(0, 0, 0);
  const tunedCar = new VehiclePhysics(getVehicleSpec('pritsche250'));
  tunedCar.reset(0, 0, 0);
  tunedCar.performance = computePerformance({ ...defaultTuning(), engine: 2 }, tunedCar.spec.maxSpeed);
  drive(stockCar, gas, 3, { surface: 'asphalt' });
  drive(tunedCar, gas, 3, { surface: 'asphalt' });
  assert.ok(tunedCar.speed > stockCar.speed, `Tuning wirkt nicht in Physik: ${tunedCar.speed} vs ${stockCar.speed}`);
});

test('v8.8: Touch-Pedale und Hupe – Quelle enthält Pedale, Größenwahl und Hup-Schutz', () => {
  const touch = readFileSync(new URL('../ui/TouchControls.ts', import.meta.url), 'utf8');
  assert.ok(touch.includes('wg-ctl__pedals'), 'Pedal-Container fehlt');
  assert.ok(touch.includes('wg-ctl__pedal--gas') && touch.includes('wg-ctl__pedal--brake'), 'Gas/Bremse als Pedale');
  assert.ok(touch.includes('cyclePedalSize') && touch.includes('webgta.pedalSize'), 'Pedalgröße wählbar');
  // Gas und Bremse liegen nicht mehr im Button-Raster.
  assert.ok(touch.includes("if (def.id === 'gas' || def.id === 'brake') continue;"), 'Pedale nicht aus dem Raster genommen');
  const css = readFileSync(new URL('../ui/ui.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.wg-ctl__pedals') && css.includes('data-pedal-size="large"'), 'Pedal-CSS fehlt');
  const audio = readFileSync(new URL('../audio/GameAudio.ts', import.meta.url), 'utf8');
  assert.ok(audio.includes('Linke Bildschirmhälfte gehört der Lenkung'), 'Hup-Schutz beim Lenken fehlt');
});
