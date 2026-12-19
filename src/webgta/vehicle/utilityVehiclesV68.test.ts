import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveManager, type StorageLike } from '../save/SaveManager.ts';
import { evaluateAutohausAction, getAutohausActions } from '../gameplay/interiorData.ts';
import { canDriveByVehicle } from '../player/driveBy.ts';
import { VEHICLE_OFFERS, vehiclePrice } from './tuning.ts';
import { VEHICLE_SPECS, getVehicleSpec } from './vehicleData.ts';
import { IDLE_INPUT, VehiclePhysics, type VehicleInputState } from './VehiclePhysics.ts';
import { resolveVehicleProfile } from './vehicleClasses.ts';
import {
  BUCKET_GRAB_MIN_LIFT,
  BUCKET_MAX_CAR_MASS,
  BUCKET_SPEED,
  BUNNY_HOP_MAX_HEIGHT,
  bucketCarryPoint,
  canBoardPassengers,
  canScoopObject,
  canSmashLightProps,
  stepBucketLift,
} from './attachments.ts';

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

const gas: VehicleInputState = { ...IDLE_INPUT, throttle: 1 };
const coast: VehicleInputState = { ...IDLE_INPUT };

function drive(p: VehiclePhysics, input: VehicleInputState, seconds: number, step = 1 / 60): void {
  const steps = Math.round(seconds / step);
  for (let i = 0; i < steps; i += 1) p.step(step, input, []);
}

test('Roller & Fahrrad: Werte, kein Drive-by, Bunny-Hop mit Landung', () => {
  const roller = getVehicleSpec('cityRoller');
  assert.ok(roller.maxSpeed <= 25, 'Roller bleibt langsam');
  assert.ok(roller.steering >= 1.1, 'Roller ist wendig');
  assert.ok(roller.halfLength <= 1 && roller.halfWidth <= 0.4, 'Roller ist klein');
  const rollerOffer = VEHICLE_OFFERS.find((offer) => offer.specId === 'cityRoller');
  assert.ok(rollerOffer && rollerOffer.price <= 1000, 'Roller ist günstig');

  const bike = getVehicleSpec('stadtrad');
  assert.equal(bike.category, 'bicycle');
  assert.equal(bike.pedal, true);
  assert.ok(bike.mass < roller.mass);
  assert.equal(canDriveByVehicle(bike.category ?? null), false, 'Fahrrad ohne Drive-by');
  assert.equal(canDriveByVehicle(roller.category ?? null), false, 'Roller ohne Drive-by');
  assert.equal(resolveVehicleProfile(bike).family, 'bicycle');

  const bicycle = new VehiclePhysics(bike);
  bicycle.reset(0, 0, 0);
  drive(bicycle, gas, 1.5);
  const before = bicycle.speed;
  assert.ok(before > 1, `Fahrrad beschleunigt: ${before}`);
  assert.equal(bicycle.hop(), true);
  assert.equal(bicycle.bunnyHopActive, true);
  assert.ok(bicycle.vy > 0);
  let maxY = 0;
  for (let i = 0; i < 120; i += 1) {
    bicycle.step(1 / 60, coast, []);
    maxY = Math.max(maxY, bicycle.y);
  }
  assert.ok(maxY > 0.3 && maxY <= BUNNY_HOP_MAX_HEIGHT + 0.1, `Hop-Höhe: ${maxY}`);
  assert.equal(bicycle.bunnyHopActive, false, 'Fahrrad landet wieder');
  assert.equal(bicycle.y, 0);
  // Kein Hop für Autos.
  const car = new VehiclePhysics(getVehicleSpec('kestrel240'));
  car.reset(0, 0, 0);
  assert.equal(car.hop(), false);
});

test('Sattelzug: Kuppeln/Abkuppeln, Auflieger bleibt stehen, Masse und Deko-Schaden', () => {
  const truck = new VehiclePhysics(getVehicleSpec('sattelzug'));
  truck.reset(0, 0, 0);
  drive(truck, gas, 2);
  assert.equal(truck.trailerCoupled, true);
  assert.ok(truck.triggerAction(), 'Abkuppeln klappt');
  assert.equal(truck.trailerCoupled, false);
  const parked = { x: truck.trailerPose.x, z: truck.trailerPose.z, heading: truck.trailerPose.heading };
  drive(truck, gas, 3);
  assert.ok(Math.abs(truck.trailerPose.x - parked.x) < 1e-9, 'Auflieger bleibt stehen (x)');
  assert.ok(Math.abs(truck.trailerPose.z - parked.z) < 1e-9, 'Auflieger bleibt stehen (z)');
  assert.ok(Math.abs(truck.trailerPose.heading - parked.heading) < 1e-9, 'Auflieger bleibt stehen (Kurs)');
  // Zurück zur Sattelkupplung: Ankuppeln klappt wieder.
  truck.reset(0, 0, 0);
  truck.trailerCoupled = false;
  const trailerSpec = getVehicleSpec('semiTrailer');
  truck.trailerPose.x = 0;
  truck.trailerPose.z = -trailerSpec.halfLength - 1;
  truck.trailerPose.heading = 0;
  truck.x = 0;
  truck.z = truck.trailerPose.z + trailerSpec.halfLength + truck.spec.halfLength;
  assert.ok(truck.triggerAction(), 'Ankuppeln klappt');
  assert.equal(truck.trailerCoupled, true);

  // Sehr hohe Masse, langer Bremsweg und Deko-Schaden.
  assert.ok(truck.spec.mass >= 8000);
  assert.ok(truck.spec.mass > getVehicleSpec('kestrel240').mass * 5);
  assert.ok(canSmashLightProps(truck.spec));
  assert.ok(canSmashLightProps(getVehicleSpec('kastenLkw')));
  assert.ok(canSmashLightProps(getVehicleSpec('stadtbus')));
  assert.equal(canSmashLightProps(getVehicleSpec('kestrel240')), false);
});

test('Radlader: Schaufel stufenlos heben/senken, langsam aber stark, nimmt Autos/Kisten auf', () => {
  const spec = getVehicleSpec('radlader');
  assert.equal(spec.hasBucket, true);
  assert.equal(spec.profileId, 'wheelLoader');
  assert.equal(resolveVehicleProfile(spec).id, 'wheelLoader');
  assert.ok(spec.maxSpeed < getVehicleSpec('kestrel240').maxSpeed, 'Radlader ist langsam');
  assert.ok(spec.mass > getVehicleSpec('terraHauler').mass, 'Radlader ist schwer/stark');
  assert.ok(vehiclePrice('radlader') !== null, 'Radlader im Autohaus');

  const loader = new VehiclePhysics(spec);
  loader.reset(0, 0, 0);
  // Halbe Sekunde halten → Schaufel steht zwischen unten und oben (stufenlos).
  const half = Math.round(0.5 * 60);
  for (let i = 0; i < half; i += 1) loader.step(1 / 60, { ...coast, bucketHold: true }, []);
  assert.ok(loader.lift > 0.2 && loader.lift < 0.4, `Zwischenwert: ${loader.lift}`);
  drive(loader, { ...coast, bucketHold: true }, 2);
  assert.ok(loader.lift > 0.99, `Schaufel oben: ${loader.lift}`);
  assert.equal(loader.triggerAction(), true);
  assert.match(loader.lastActionMessage, /Schaufel/i);
  drive(loader, coast, 3);
  assert.ok(loader.lift < 0.01, `Schaufel unten: ${loader.lift}`);
  assert.ok(stepBucketLift(0.5, 0.05, true) > 0.5);
  assert.ok(Math.abs(stepBucketLift(0.5, 0.05, true) - (0.5 + BUCKET_SPEED * 0.05)) < 1e-9);

  // Aufnehmen: Auto/Kiste nur bei gehobener Schaufel in Reichweite.
  assert.equal(canScoopObject(0, 1, 1200), false);
  assert.equal(canScoopObject(BUCKET_GRAB_MIN_LIFT, 2, 1200), true);
  assert.equal(canScoopObject(0.5, 9, 1200), false);
  assert.equal(canScoopObject(0.5, 2, BUCKET_MAX_CAR_MASS + 1), false);
  const low = bucketCarryPoint(0, 0, 0, spec.halfLength, 0);
  const high = bucketCarryPoint(0, 0, 0, spec.halfLength, 1);
  assert.ok(high.y > low.y + 1.5, 'Schaufel hebt den Tragepunkt');
  assert.ok(low.z > spec.halfLength, 'Tragepunkt liegt vor dem Radlader');
});

test('Bus & Kasten-LKW: Bus nimmt Fahrgäste auf, schwere Fahrzeuge räumen Deko um', () => {
  const bus = new VehiclePhysics(getVehicleSpec('stadtbus'));
  bus.reset(0, 0, 0);
  assert.equal(canBoardPassengers(bus.spec, 0, false), false, 'Türen zu = kein Einsteigen');
  assert.equal(canBoardPassengers(bus.spec, 0, true), true);
  assert.equal(canBoardPassengers(bus.spec, 8, true), false, 'nur im Stand');
  assert.equal(bus.triggerAction(), true);
  assert.equal(bus.doorsOpen, true);
  const seats = bus.spec.seats ?? 0;
  assert.ok(seats >= 40);
  for (let i = 0; i < seats; i += 1) assert.equal(bus.boardPassenger(), true);
  assert.equal(bus.boardPassenger(), false, 'Bus ist voll');
  assert.equal(bus.passengers, seats);
  const lkw = getVehicleSpec('kastenLkw');
  assert.ok(canSmashLightProps(lkw));
  assert.ok(lkw.mass >= 6000);
});

test('Save: Radlader kaufen, speichern, laden und im Autohaus kaufen', () => {
  const offer = VEHICLE_OFFERS.find((candidate) => candidate.specId === 'radlader');
  assert.ok(offer && offer.price > 0);
  assert.ok(!VEHICLE_SPECS.radlader.name.match(/Mercedes|Volvo|Caterpillar|Komatsu|Liebherr|CAT/i), 'kein Markenname');
  const rich = getAutohausActions({ cash: 20000, owned: [] });
  assert.ok(rich.find((action) => action.id === 'buy:radlader')?.enabled);
  const buy = evaluateAutohausAction('buy:radlader', { cash: 20000, owned: [] });
  assert.equal(buy.ok, true);
  assert.equal(buy.ok && buy.effect.addOwned, 'radlader');

  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  save.addOwnedVehicle('radlader');
  save.addOwnedVehicle('cityRoller');
  save.addOwnedVehicle('stadtrad');
  assert.equal(save.save('manual'), true);
  const loaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(loaded.status, 'ok');
  for (const id of ['radlader', 'cityRoller', 'stadtrad']) {
    assert.ok(loaded.state.garage.owned.includes(id), `${id} fehlt nach dem Laden`);
  }
});
