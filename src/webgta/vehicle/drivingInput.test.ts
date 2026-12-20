import assert from 'node:assert/strict';
import test from 'node:test';
import { DrivingInputProcessor, type RawDrivingInput } from './drivingInput.ts';
import { VehiclePhysics, type VehicleInputState } from './VehiclePhysics.ts';
import { getVehicleSpec } from './vehicleData.ts';

const DT = 1 / 60;

function raw(overrides: Partial<RawDrivingInput> = {}): RawDrivingInput {
  return {
    forward: false,
    backward: false,
    left: false,
    right: false,
    stickX: 0,
    stickY: 0,
    handbrake: false,
    nitro: false,
    ...overrides,
  };
}

function run(processor: DrivingInputProcessor, input: RawDrivingInput, seconds: number, speed = 0, maxSpeed = 40): VehicleInputState {
  const steps = Math.max(1, Math.round(seconds / DT));
  let last = processor.update(DT, input, speed, maxSpeed);
  for (let i = 1; i < steps; i += 1) last = processor.update(DT, input, speed, maxSpeed);
  return last;
}

test('Auto-Joystick: halb links lenkt sanft, voll links voller Einschlag', () => {
  const half = new DrivingInputProcessor();
  // Direkt nach dem Antippen noch nicht gesprungen (geglättet).
  const first = half.update(DT, raw({ stickX: -0.5 }), 10, 40);
  assert.ok(first.steer < 0 && first.steer > -0.4, `Startwert sanft: ${first.steer}`);
  const steady = run(half, raw({ stickX: -0.5 }), 1.0, 10, 40);
  assert.ok(steady.steer < -0.2 && steady.steer > -0.6, `halbe Auslenkung: ${steady.steer}`);

  const full = new DrivingInputProcessor();
  const steadyFull = run(full, raw({ stickX: -1 }), 1.0, 10, 40);
  assert.ok(steadyFull.steer < -0.9, `volle Auslenkung: ${steadyFull.steer}`);
  assert.ok(Math.abs(steadyFull.steer) > Math.abs(steady.steer) * 1.8, 'voll deutlich stärker als halb');

  const right = new DrivingInputProcessor();
  assert.ok(run(right, raw({ stickX: 1 }), 1.0, 0, 40).steer > 0.9, 'rechts positiv');
});

test('Auto-Joystick: Loslassen federt zur Mitte zurück, kein Sprung bei Gegenlenken', () => {
  const p = new DrivingInputProcessor();
  const held = run(p, raw({ stickX: 1 }), 1.0, 10, 40);
  assert.ok(held.steer > 0.9);
  const shortlyAfterRelease = p.update(DT, raw(), 10, 40);
  assert.ok(shortlyAfterRelease.steer > 0.7, 'nicht sofort 0 (weiches Gegenlenken)');
  const later = run(p, raw(), 1.6, 10, 40);
  assert.equal(later.steer, 0, 'Lenkung kehrt in die Mitte zurück');

  // Fingerwechsel / Richtungswechsel: weich statt Sprung.
  const q = new DrivingInputProcessor();
  run(q, raw({ stickX: 1 }), 1.0, 10, 40);
  const counter = q.update(DT, raw({ stickX: -1 }), 10, 40);
  assert.ok(counter.steer > -0.2, `kein Sprung beim Gegenlenken: ${counter.steer}`);
  assert.ok(run(q, raw({ stickX: -1 }), 1.0, 10, 40).steer < -0.9);

  // Reset (z. B. Aussteigen) setzt sofort neutral.
  p.reset();
  assert.equal(p.steer, 0);
  assert.equal(p.throttle, 0);
});

test('Auto-Joystick: oben = dosierbares Gas, unten = Bremse, Knöpfe bleiben voll', () => {
  const throttle = new DrivingInputProcessor();
  const halfGas = run(throttle, raw({ stickY: 0.5 }), 1.0, 10, 40);
  assert.ok(halfGas.throttle > 0.25 && halfGas.throttle < 0.6, `halbes Gas dosiert: ${halfGas.throttle}`);
  assert.equal(halfGas.brake, 0);
  const fullGas = run(throttle, raw({ stickY: 1 }), 0.9, 10, 40);
  assert.ok(fullGas.throttle > 0.99, 'voll nach oben = Vollgas');

  const brake = new DrivingInputProcessor();
  const halfBrake = run(brake, raw({ stickY: -0.5 }), 1.0, 10, 40);
  assert.ok(halfBrake.brake > 0.25 && halfBrake.brake < 0.6, `halbe Bremse dosiert: ${halfBrake.brake}`);
  assert.equal(halfBrake.throttle, 0);

  // Gas-/Bremse-Knopf baut weich auf (v8.8: kein ruckartiger Vollgasstart) und erreicht voll.
  const button = new DrivingInputProcessor();
  const firstGas = button.update(DT, raw({ forward: true }), 0, 40);
  assert.ok(firstGas.throttle > 0.05 && firstGas.throttle < 1, `Gas-Knopf weich: ${firstGas.throttle}`);
  assert.ok(run(button, raw({ forward: true }), 0.9, 0, 40).throttle > 0.99, 'Gas-Knopf erreicht voll');
  const buttonBrake = new DrivingInputProcessor();
  const firstBrake = buttonBrake.update(DT, raw({ backward: true }), 0, 40);
  assert.ok(firstBrake.brake > 0.05 && firstBrake.brake < 1, `Brems-Knopf weich: ${firstBrake.brake}`);
  assert.ok(run(buttonBrake, raw({ backward: true }), 0.9, 0, 40).brake > 0.99, 'Brems-Knopf erreicht voll');

  // Gas-Knopf + Joystick nach oben: bleibt voll.
  const both = new DrivingInputProcessor();
  assert.ok(run(both, raw({ forward: true, stickY: 0.3 }), 0.9, 0, 40).throttle > 0.99);

  // Gegenspiel: Gas-Knopf + Joystick nach unten hebt sich teilweise auf.
  const conflict = new DrivingInputProcessor();
  const mixed = run(conflict, raw({ forward: true, stickY: -0.5 }), 0.9, 0, 40);
  assert.ok(mixed.throttle > 0 && mixed.throttle < 1 && mixed.brake === 0, 'gegenläufige Eingaben werden verrechnet');
});

test('Auto-Tastatur bleibt digital: A/D lenken voll, W/S Gas und Bremse, Handbremse/Nitro', () => {
  const p = new DrivingInputProcessor();
  const right = run(p, raw({ right: true }), 1.0, 10, 40);
  assert.ok(right.steer > 0.95, 'Taste D = voller Rechtsanschlag');
  const left = run(p, raw({ left: true }), 1.0, 10, 40);
  assert.ok(left.steer < -0.95, 'Taste A = voller Linksanschlag');
  const none = run(p, raw(), 1.0, 10, 40);
  assert.ok(Math.abs(none.steer) < 0.02, `Lenkung kehrt zur Mitte zurück: ${none.steer}`);

  const gas = run(p, raw({ forward: true, handbrake: true, nitro: true }), 0.9, 0, 40);
  assert.ok(gas.throttle > 0.99);
  assert.equal(gas.brake, 0);
  assert.equal(gas.handbrake, true);
  assert.equal(gas.nitro, true);
  const reverse = run(p, raw({ backward: true }), 0.9, 0, 40);
  assert.ok(reverse.brake > 0.99);
  assert.equal(reverse.throttle, 0);
});

test('Vollgas aus dem Stand (v8.8): Gas baut weich auf, danach identisch zu direktem Vollgas', () => {
  const p = new DrivingInputProcessor();
  const first = p.update(DT, raw({ forward: true }), 0, 40);
  assert.ok(first.throttle > 0.05 && first.throttle < 1, `Gas baut weich auf: ${first.throttle}`);
  const settled = run(p, raw({ forward: true }), 0.9, 0, 40);
  assert.ok(settled.throttle > 0.99, 'nach kurzer Rampe voll');

  // Ab hier verhält sich die Eingabe wie direkter Vollgas-Input.
  const spec = getVehicleSpec('kestrel240');
  const viaProcessor = new VehiclePhysics(spec);
  const direct = new VehiclePhysics(spec);
  viaProcessor.reset(0, 0, 0);
  direct.reset(0, 0, 0);
  const directGas: VehicleInputState = { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false };
  for (let i = 0; i < 60; i += 1) p.update(DT, raw({ forward: true }), 0, spec.maxSpeed);
  for (let i = 0; i < 120; i += 1) {
    viaProcessor.step(DT, p.update(DT, raw({ forward: true }), viaProcessor.speed, spec.maxSpeed), []);
    direct.step(DT, directGas, []);
  }
  assert.ok(Math.abs(viaProcessor.z - direct.z) < 1e-6);
  assert.ok(Math.abs(viaProcessor.speed - direct.speed) < 1e-6);
});

test('Lenk-Empfindlichkeit und Joystick-Modus wirken auf die Eingabe', () => {
  const soft = new DrivingInputProcessor();
  soft.setSensitivity('low');
  const direct = new DrivingInputProcessor();
  direct.setSensitivity('high');
  const softHold = run(soft, raw({ stickX: 1 }), 1.0, 0, 40);
  const directHold = run(direct, raw({ stickX: 1 }), 1.0, 0, 40);
  assert.ok(softHold.steer > 0.6 && softHold.steer < 0.8, `sanfte Lenkung: ${softHold.steer}`);
  assert.ok(directHold.steer > 0.99, `direkte Lenkung: ${directHold.steer}`);

  // Digital: halbe Auslenkung zählt nicht, volle wird zu 1/0.
  const digital = new DrivingInputProcessor();
  digital.setJoystickMode('digital');
  assert.equal(run(digital, raw({ stickX: 0.3 }), 0.5, 0, 40).steer, 0, 'unter Schwelle kein Lenkeinschlag');
  assert.ok(run(digital, raw({ stickX: 0.7 }), 1.0, 0, 40).steer > 0.99, 'über Schwelle voller Einschlag');
  assert.equal(digital.getJoystickMode(), 'digital');
  assert.equal(digital.getSensitivity(), 'normal');
});

test('Dosiertes Joystick-Gas beschleunigt langsamer als Vollgas', () => {
  const spec = getVehicleSpec('kestrel240');
  const half = new VehiclePhysics(spec);
  const full = new VehiclePhysics(spec);
  half.reset(0, 0, 0);
  full.reset(0, 0, 0);
  const pHalf = new DrivingInputProcessor();
  const pFull = new DrivingInputProcessor();
  for (let i = 0; i < 120; i += 1) {
    half.step(DT, pHalf.update(DT, raw({ stickY: 0.5 }), half.speed, spec.maxSpeed), []);
    full.step(DT, pFull.update(DT, raw({ forward: true }), full.speed, spec.maxSpeed), []);
  }
  assert.ok(half.speed > 1, 'halbes Gas fährt an');
  assert.ok(half.speed < full.speed * 0.75, `halbes Gas langsamer: ${half.speed} vs ${full.speed}`);
});
