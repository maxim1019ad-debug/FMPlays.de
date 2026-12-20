import assert from 'node:assert/strict';
import test from 'node:test';
import { getAutohausActions, evaluateAutohausAction } from '../gameplay/interiorData.ts';
import {
  COUPLE_RANGE,
  PEDAL_RECOVER_THRESHOLD,
  canCoupleTrailer,
  stepPedalStamina,
  stepTrailerPose,
  twoWheelerLean,
} from './attachments.ts';
import { VEHICLE_OFFERS } from './tuning.ts';
import { VEHICLE_SPECS, getVehicleSpec } from './vehicleData.ts';
import { IDLE_INPUT, VehiclePhysics, type VehicleInputState } from './VehiclePhysics.ts';
import { resolveVehicleProfile } from './vehicleClasses.ts';

const gas: VehicleInputState = { ...IDLE_INPUT, throttle: 1 };
const coast: VehicleInputState = { ...IDLE_INPUT };

function drive(p: VehiclePhysics, input: VehicleInputState, seconds: number, step = 1 / 60): void {
  const steps = Math.round(seconds / step);
  for (let i = 0; i < steps; i += 1) p.step(step, input, []);
}

const NEW_SPECS = [
  'falkeGP',
  'roadRebel',
  'trailHog',
  'cityRoller',
  'stadtrad',
  'kastenLkw',
  'sattelzug',
  'semiTrailer',
  'stadtbus',
  'reisebus',
  'pickup90',
  'muellwagen',
  'kipplaster',
  'traktor',
  'gabelstapler',
  'ubahn',
] as const;

test('Neue Fahrzeuge: 16 Specs mit gültigem Profil, Kategorie und GLB', () => {
  for (const id of NEW_SPECS) {
    const spec = VEHICLE_SPECS[id];
    assert.ok(spec, `${id} fehlt`);
    assert.ok(spec.glb.endsWith('.glb'), `${id} ohne GLB`);
    assert.ok(spec.profileId && resolveVehicleProfile(spec).id === spec.profileId, `${id} Profil ungültig`);
    assert.ok(spec.maxSpeed > 5 && spec.mass > 50, `${id} Werte`);
    assert.ok(spec.category && spec.category !== 'car', `${id} Kategorie fehlt`);
  }
  assert.equal(getVehicleSpec('falkeGP').category, 'bike');
  assert.equal(getVehicleSpec('stadtrad').category, 'bicycle');
  assert.equal(getVehicleSpec('sattelzug').category, 'truck');
  assert.equal(getVehicleSpec('gabelstapler').category, 'construction');
  assert.equal(getVehicleSpec('ubahn').category, 'train');
  // Schwere Fahrzeuge sind schwerer und haben Busse viele Plätze.
  assert.ok(getVehicleSpec('sattelzug').mass > getVehicleSpec('kastenLkw').mass);
  assert.ok(getVehicleSpec('kastenLkw').mass > getVehicleSpec('kestrel240').mass);
  assert.ok((getVehicleSpec('stadtbus').seats ?? 0) >= 40);
  assert.ok((getVehicleSpec('reisebus').seats ?? 0) > (getVehicleSpec('stadtbus').seats ?? 0));
  assert.ok((getVehicleSpec('pickup90').seats ?? 0) >= 2);
});

test('Autohaus: alle 14 neuen Kauf-Fahrzeuge mit Preis, Auflieger/U-Bahn nicht kaufbar', () => {
  const buyable = NEW_SPECS.filter((id) => id !== 'semiTrailer' && id !== 'ubahn');
  for (const id of buyable) {
    const offer = VEHICLE_OFFERS.find((o) => o.specId === id);
    assert.ok(offer, `${id} fehlt im Autohaus`);
    assert.ok(offer.price > 0, `${id} ohne Preis`);
  }
  assert.equal(VEHICLE_OFFERS.length, 46);
  assert.ok(!VEHICLE_OFFERS.some((o) => o.specId === 'semiTrailer' || o.specId === 'ubahn'));

  const rich = getAutohausActions({ cash: 20000, owned: [] });
  for (const id of buyable) {
    const action = rich.find((a) => a.id === `buy:${id}`);
    assert.ok(action && action.enabled, `${id} nicht kaufbar`);
  }
  assert.ok(!rich.some((a) => a.specId === 'ubahn' || a.specId === 'semiTrailer'));

  const poor = evaluateAutohausAction('buy:falkeGP', { cash: 100, owned: [] });
  assert.equal(poor.ok, false);
  const bought = evaluateAutohausAction('buy:falkeGP', { cash: 5000, owned: [] });
  assert.equal(bought.ok, true);
  assert.equal(bought.effect?.addOwned, 'falkeGP');
  assert.equal(bought.effect?.cashDelta, -3800);
  const bus = evaluateAutohausAction('buy:stadtbus', { cash: 8000, owned: [] });
  assert.equal(bus.ok, true);
});

test('Zweirad: Schräglage in Kurven, schneller Antritt, aufrecht im Stand', () => {
  // Reine Lean-Funktion: rechts lenken → negativ (rotation.z), schneller = stärker, Stand = 0.
  assert.equal(twoWheelerLean(1, 0, 0.4), 0);
  assert.ok(twoWheelerLean(1, 12, 0.4) < -0.2);
  assert.ok(twoWheelerLean(-1, 12, 0.4) > 0.2);
  assert.ok(Math.abs(twoWheelerLean(1, 12, 0.46)) > Math.abs(twoWheelerLean(1, 12, 0.28)));

  const bike = new VehiclePhysics(getVehicleSpec('falkeGP'));
  bike.reset(0, 0, 0);
  drive(bike, gas, 1);
  assert.ok(bike.speed > 12, `Superbike träge: ${bike.speed}`);
  // Vergleich mit Limousine: Bike beschleunigt deutlich schneller.
  const car = new VehiclePhysics(getVehicleSpec('kestrel240'));
  car.reset(0, 0, 0);
  drive(car, gas, 1);
  assert.ok(bike.speed > car.speed * 1.15, `Bike ${bike.speed} vs Auto ${car.speed}`);

  drive(bike, { ...gas, steer: 1 }, 1);
  assert.ok(Math.abs(bike.lean) > 0.05, `keine Schräglage: ${bike.lean}`);
  assert.ok(bike.lean < 0, 'Rechtskurve muss nach rechts neigen');
  drive(bike, coast, 6);
  assert.ok(Math.abs(bike.lean) < 0.02, `Lean klingt nicht ab: ${bike.lean}`);

  // Jedes Zweirad hat ein eigenes Profil.
  for (const id of ['falkeGP', 'roadRebel', 'trailHog', 'cityRoller', 'stadtrad']) {
    const p = new VehiclePhysics(getVehicleSpec(id));
    assert.equal(p.isTwoWheeler, true, `${id} nicht als Zweirad erkannt`);
    assert.equal(p.lean, 0);
  }
});

test('Fahrrad: Ausdauer beim Treten, Erholung beim Rollen, blockiert bei leerer Ausdauer', () => {
  const state = { stamina: 1, exhausted: false };
  const pedaling = stepPedalStamina(state, 1, 1);
  assert.equal(pedaling.pedaling, true);
  assert.ok(state.stamina < 1 && state.stamina > 0.9, `Verbrauch: ${state.stamina}`);

  // Leer treten → erschöpft, kein Antrieb.
  state.stamina = 0.001;
  const empty = stepPedalStamina(state, 0.1, 1);
  assert.equal(empty.justExhausted, true);
  assert.equal(empty.powerScale, 0);
  assert.equal(state.exhausted, true);
  assert.equal(state.stamina, 0);

  // Erholung unter Schwelle: noch gesperrt.
  const recovering = stepPedalStamina(state, 1, 1);
  assert.equal(recovering.pedaling, false);
  assert.equal(state.exhausted, true);
  assert.ok(state.stamina > 0);

  // Weit genug erholt: wieder treten möglich.
  for (let i = 0; i < 60; i += 1) stepPedalStamina(state, 0.5, 0);
  assert.ok(state.stamina >= PEDAL_RECOVER_THRESHOLD);
  assert.equal(state.exhausted, false);
  const again = stepPedalStamina(state, 0.2, 1);
  assert.equal(again.pedaling, true);

  // In der Fahrphysik: Dauer-Gas macht müde, Rollen erholt wieder.
  const bike = new VehiclePhysics(getVehicleSpec('stadtrad'));
  bike.reset(0, 0, 0);
  assert.equal(bike.isBicycle, true);
  drive(bike, gas, 18.3);
  assert.equal(bike.pedalExhausted, true, 'Fahrrad müsste nach gut 18 s Gas außer Puste sein');
  assert.ok(bike.pedalStamina < 0.05);
  const slowStart = bike.speed;
  assert.ok(slowStart > 0.5, 'Fahrrad soll nach Antritt rollen');
  drive(bike, coast, 6);
  assert.equal(bike.pedalExhausted, false, 'Ausdauer müsste sich beim Rollen erholen');
  assert.ok(bike.pedalStamina > PEDAL_RECOVER_THRESHOLD);
});

test('Sattelzug: Auflieger folgt der Sattelkupplung, Abkuppeln und Ankuppeln', () => {
  const pose = { x: 0, z: -4, heading: 0 };
  stepTrailerPose(pose, 0, 0, 4);
  assert.ok(Math.abs(pose.x) < 1e-6);
  assert.ok(Math.abs(pose.z + 4) < 1e-6);
  stepTrailerPose(pose, 3, 4, 5);
  assert.ok(Math.hypot(pose.x - 3, pose.z - 4) - 5 < 0.01);
  assert.equal(canCoupleTrailer(pose, 3, 4), true);
  assert.equal(canCoupleTrailer(pose, 3 + COUPLE_RANGE + 2, 4), false);

  const truck = new VehiclePhysics(getVehicleSpec('sattelzug'));
  truck.reset(0, 0, 0);
  assert.equal(truck.trailerCoupled, true);
  drive(truck, gas, 3);
  // Auflieger blieb angehängt und liegt hinter der Zugmaschine.
  const hitchDist = Math.hypot(truck.x - truck.trailerPose.x, truck.z - truck.trailerPose.z);
  assert.ok(hitchDist > 2, `Auflieger folgt nicht: ${hitchDist}`);
  assert.ok(truck.trailerPose.z < truck.z, 'Auflieger muss hinter der Zugmaschine liegen');

  assert.equal(truck.triggerAction(), true);
  assert.equal(truck.trailerCoupled, false);
  assert.match(truck.lastActionMessage, /abgekuppelt/i);
  drive(truck, gas, 4);
  // Weit weg: Ankuppeln schlägt fehl.
  assert.equal(truck.triggerAction(), false);
  assert.match(truck.lastActionMessage, /zu weit/i);

  // Zurück zum Auflieger setzen → Ankuppeln klappt.
  const trailerSpec = getVehicleSpec('semiTrailer');
  truck.reset(0, 0, 0);
  truck.trailerCoupled = false;
  truck.trailerPose.x = 0;
  truck.trailerPose.z = -trailerSpec.halfLength - 1;
  truck.trailerPose.heading = 0;
  // Sattelkupplung liegt bei heading 0 bei z = z - halfLength → Zugmaschine passend davor setzen.
  truck.x = 0;
  truck.z = truck.trailerPose.z + trailerSpec.halfLength + truck.spec.halfLength;
  assert.equal(truck.triggerAction(), true);
  assert.equal(truck.trailerCoupled, true);
  assert.match(truck.lastActionMessage, /angekuppelt/i);

  // Auflieger selbst hat keine Sonderaktion.
  const trailer = new VehiclePhysics(trailerSpec);
  assert.equal(trailer.isTrailer, true);
  assert.equal(trailer.triggerAction(), false);

  // Zugmaschine hat ein Sattelzug-Profil.
  assert.equal(resolveVehicleProfile(truck.spec).id, 'semi');
});

test('Baustelle & Busse: Gabelhub, Kippmulde, Bustüren und Nutzfahrzeug-Logik', () => {
  const forklift = new VehiclePhysics(getVehicleSpec('gabelstapler'));
  forklift.reset(0, 0, 0);
  assert.ok(forklift.actionHint.length > 0);
  assert.equal(forklift.triggerAction(), true);
  assert.equal(forklift.liftTarget, 1);
  drive(forklift, coast, 4);
  assert.ok(forklift.lift > 0.95, `Gabel hebt nicht: ${forklift.lift}`);
  forklift.triggerAction();
  drive(forklift, coast, 4);
  assert.ok(forklift.lift < 0.05, `Gabel senkt nicht: ${forklift.lift}`);

  const dumper = new VehiclePhysics(getVehicleSpec('kipplaster'));
  dumper.reset(0, 0, 0);
  assert.equal(dumper.triggerAction(), true);
  assert.equal(dumper.bedTiltTarget, 1);
  drive(dumper, coast, 4);
  assert.ok(dumper.bedTilt > 0.95, `Mulde kippt nicht: ${dumper.bedTilt}`);

  const bus = new VehiclePhysics(getVehicleSpec('stadtbus'));
  bus.reset(0, 0, 0);
  assert.equal(bus.doorsOpen, false);
  assert.equal(bus.triggerAction(), true);
  assert.equal(bus.doorsOpen, true);
  assert.match(bus.lastActionMessage, /geöffnet/i);
  bus.triggerAction();
  assert.equal(bus.doorsOpen, false);

  // LKW/Bus sind träger als ein Auto, erreichen aber Tempo.
  const lkw = new VehiclePhysics(getVehicleSpec('kastenLkw'));
  lkw.reset(0, 0, 0);
  const auto = new VehiclePhysics(getVehicleSpec('kestrel240'));
  auto.reset(0, 0, 0);
  drive(lkw, gas, 3);
  drive(auto, gas, 3);
  assert.ok(lkw.speed > 5 && lkw.speed < auto.speed, `LKW ${lkw.speed} vs Auto ${auto.speed}`);
  for (const id of ['kastenLkw', 'sattelzug', 'stadtbus', 'reisebus', 'muellwagen', 'kipplaster', 'pickup90', 'traktor']) {
    const spec = getVehicleSpec(id);
    assert.ok(spec.halfLength > 1.5 && spec.halfWidth > 0.7, `${id} Abmessungen`);
  }
  // Müllwagen und Traktor haben Sonderaktion-freie Profile, aber eigene Klasse.
  assert.equal(resolveVehicleProfile(getVehicleSpec('muellwagen')).id, 'garbage');
  assert.equal(resolveVehicleProfile(getVehicleSpec('traktor')).id, 'tractor');
  assert.equal(resolveVehicleProfile(getVehicleSpec('pickup90')).id, 'pickup');
});
