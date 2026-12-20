import assert from 'node:assert/strict';
import test from 'node:test';
import { VehiclePhysics, computeRpm, type VehicleInputState } from './VehiclePhysics';
import { VEHICLE_SPECS, getVehicleSpec } from './vehicleData';

const DT = 1 / 60;

function drive(physics: VehiclePhysics, input: VehicleInputState, seconds: number, colliders = [] as never[]): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i += 1) physics.step(DT, input, colliders);
}

const gas: VehicleInputState = { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false };
const coast: VehicleInputState = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };

test('Fahrzeugdaten: 47 Fahrzeuge in 19 Klassen, fiktive Namen', () => {
  const specs = Object.values(VEHICLE_SPECS);
  assert.equal(specs.length, 47);
  assert.ok(new Set(specs.map((s) => s.classId)).size >= 19);
  const classes = new Set(specs.map((s) => s.classId));
  for (const id of [
    'sedan', 'sport', 'muscle', 'suv', 'taxi', 'police',
    'bike', 'bicycle', 'pickup', 'truck', 'bus', 'coach', 'construction', 'military', 'train',
  ]) {
    assert.ok(classes.has(id as never), `Klasse ${id} fehlt`);
  }
  for (const spec of specs) {
    assert.ok(spec.name.length > 0);
    assert.ok(spec.maxSpeed > 10);
  }
});

test('Gas beschleunigt, Rollwiderstand bremst bis auf 0', () => {
  const p = new VehiclePhysics(getVehicleSpec('kestrel240'));
  p.reset(0, 0, 0);
  drive(p, gas, 2);
  assert.ok(p.speed > 10, `zu langsam: ${p.speed}`);
  assert.ok(p.z > 5);
  drive(p, coast, 15);
  assert.ok(p.speed < 0.05, `rollt noch: ${p.speed}`);
});

test('Im Stand dreht das Auto nicht, beim Fahren schon', () => {
  const p = new VehiclePhysics(getVehicleSpec('kestrel240'));
  p.reset(0, 0, 0);
  const steer: VehicleInputState = { throttle: 0, brake: 0, steer: 1, handbrake: false, nitro: false };
  drive(p, steer, 1);
  assert.equal(p.heading, 0);
  drive(p, gas, 1.5);
  const before = p.heading;
  drive(p, { ...gas, steer: 1 }, 0.8);
  assert.ok(Math.abs(p.heading - before) > 0.1, 'Lenkung ändert den Kurs nicht');
});

test('Handbremse erzeugt mehr Drift als normaler Grip', () => {
  const normal = new VehiclePhysics(getVehicleSpec('bronto440'));
  const drift = new VehiclePhysics(getVehicleSpec('bronto440'));
  normal.reset(0, 0, 0);
  drift.reset(0, 0, 0);
  drive(normal, gas, 2.5);
  drive(drift, gas, 2.5);
  drive(normal, { ...gas, steer: 1 }, 0.7);
  drive(drift, { ...gas, steer: 1, handbrake: true }, 0.7);
  assert.ok(drift.drifting, 'Handbremse sollte driften');
  assert.ok(Math.abs(drift.vLat) > Math.abs(normal.vLat), 'Drift hat nicht mehr Quergeschwindigkeit');
});

test('Nitro verbraucht Tank und lädt nach', () => {
  const p = new VehiclePhysics(getVehicleSpec('viperaRS'));
  p.reset(0, 0, 0);
  drive(p, gas, 1);
  drive(p, { ...gas, nitro: true }, 1);
  assert.ok(p.nitro < 0.85, 'Nitro wurde nicht verbraucht');
  const before = p.nitro;
  drive(p, coast, 1);
  assert.ok(p.nitro > before, 'Nitro lädt nicht nach');
});

test('Rückwärtsgang ist langsamer als vorwärts', () => {
  const p = new VehiclePhysics(getVehicleSpec('kestrel240'));
  p.reset(0, 0, 0);
  const reverse: VehicleInputState = { throttle: 0, brake: 1, steer: 0, handbrake: false, nitro: false };
  drive(p, reverse, 4);
  assert.ok(p.vLong < -1, 'fährt nicht rückwärts');
  assert.ok(Math.abs(p.vLong) < 12, 'Rückwärts zu schnell');
});

test('Kollision gegen Stadt-Box begrenzt Geschwindigkeit und verursacht Schaden', () => {
  const p = new VehiclePhysics(getVehicleSpec('kestrel240'));
  p.reset(0, 0, 0);
  const wall = [{ minX: -10, maxX: 10, minZ: 20, maxZ: 22 }];
  let impacts = 0;
  for (let i = 0; i < 360; i += 1) {
    p.step(DT, gas, wall);
    impacts += p.impacts.length;
    assert.ok(p.z < 20, `durch Wand gefahren: z=${p.z}`);
  }
  assert.ok(impacts > 0, 'kein Aufprall gemeldet');
  assert.ok(p.health < getVehicleSpec('kestrel240').maxHealth, 'kein Schaden');
});

test('0 HP löst Explosion aus und stoppt das Auto', () => {
  const p = new VehiclePhysics(getVehicleSpec('terraHauler'));
  p.reset(0, 0, 0);
  drive(p, gas, 1);
  p.applyDamage(999);
  assert.ok(p.destroyed);
  assert.equal(p.health, 0);
  drive(p, gas, 0.5);
  assert.ok(p.speed < 1, 'Wrack fährt weiter');
});

test('Überlappende Box (Bordstein): Auto wird nur so weit hinausgeschoben, nicht katapultiert', () => {
  const p = new VehiclePhysics(getVehicleSpec('kestrel240'));
  p.reset(0, 3, 0);
  const curb = [{ minX: -50, maxX: 50, minZ: 0, maxZ: 10 }];
  p.step(DT, coast, curb);
  // Drei überlappende Kreise schieben nacheinander aus der Box (z ≈ -1,99) – nicht drei
  // volle Penetrationen mit veralteten Koordinaten (alt: z ≈ -6,15).
  assert.ok(p.z < 0, `nicht aus der Box geschoben: z=${p.z}`);
  assert.ok(p.z > -3, `zu weit katapultiert: z=${p.z}`);
});

test('NaN-Schaden und ungültige Schrittweite lassen den Zustand heil', () => {
  const p = new VehiclePhysics(getVehicleSpec('kestrel240'));
  p.reset(0, 0, 0);
  p.applyDamage(Number.NaN);
  assert.ok(Number.isFinite(p.health), 'health wurde NaN');
  assert.equal(p.health, getVehicleSpec('kestrel240').maxHealth);
  p.step(Number.NaN, gas, []);
  assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z), 'Position wurde NaN');
});

test('Drehzahl steigt mit Gang und Tempo', () => {
  const low = computeRpm(0, 40, 5, 0);
  const high = computeRpm(39, 40, 5, 1);
  assert.ok(low.rpm < 1000);
  assert.ok(high.rpm > 4000);
  assert.ok(high.gear >= low.gear);
});
