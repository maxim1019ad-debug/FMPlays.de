import { describe, expect, it } from 'vitest';
import {
  FIXED_STEP,
  createVehicleState,
  gearForSpeed,
  makeInput,
  resetVehicleState,
  rpmFor,
  stepVehicle,
  type StepOptions,
  type VehicleInput,
  type VehicleState,
} from './physics.ts';
import { getVehicle } from './vehicles.ts';

function run(
  state: VehicleState,
  input: VehicleInput,
  seconds: number,
  spec: ReturnType<typeof getVehicle>,
  options: StepOptions = {},
): VehicleState {
  const steps = Math.round(seconds / FIXED_STEP);
  for (let i = 0; i < steps; i += 1) stepVehicle(state, input, FIXED_STEP, spec, options);
  return state;
}

function movingState(speed: number, yaw = 0): VehicleState {
  const state = createVehicleState({ x: 0, z: 0, yaw });
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  state.vx = fx * speed;
  state.vz = fz * speed;
  state.speed = speed;
  return state;
}

describe('Fahrphysik', () => {
  it('beschleunigt und bleibt unter der Höchstgeschwindigkeit', () => {
    const spec = getVehicle('rally');
    const state = createVehicleState();
    run(state, makeInput({ throttle: 1 }), 3, spec);
    expect(state.speed * 3.6).toBeGreaterThan(50);
    run(state, makeInput({ throttle: 1 }), 45, spec);
    expect(state.speed).toBeLessThanOrEqual(spec.maxSpeed * 1.01);
    expect(state.speed).toBeGreaterThan(spec.maxSpeed * 0.96);
    expect(state.gear).toBe(spec.gears);
  });

  it('bremst aus Tempo herunter, bleibt im Stand stehen und fährt mit R und Gas rückwärts', () => {
    const spec = getVehicle('coupe90');
    const state = movingState(30);
    run(state, makeInput({ brake: 1 }), 1.2, spec);
    expect(state.speed).toBeLessThan(18);
    expect(state.speed).toBeGreaterThan(0);
    expect(state.gear).toBeGreaterThan(0);
    run(state, makeInput({ brake: 1 }), 4, spec);
    // Bremse im Stand wählt keinen Rückwärtsgang mehr.
    expect(Math.abs(state.speed)).toBeLessThan(0.2);
    expect(state.gear).toBeGreaterThan(0);
    run(state, makeInput({ gearSelector: -1, brake: 1 }), 0.3, spec);
    expect(state.gear).toBe(-1);
    run(state, makeInput({ gearSelector: -1, brake: 0, throttle: 1 }), 2.5, spec);
    expect(state.speed).toBeLessThan(-1);
    expect(state.gear).toBe(-1);
    expect(state.rpm).toBeGreaterThan(spec.idleRpm);
    expect(state.speed).toBeGreaterThanOrEqual(-spec.reverseSpeed - 0.01);
    // D wählt wieder den Vorwärtsgang.
    run(state, makeInput({ gearSelector: 'D' }), 0.4, spec);
    expect(state.gear).toBeGreaterThan(0);
  });

  it('rollt ohne Gas und Bremse langsam aus', () => {
    const spec = getVehicle('rally');
    const state = movingState(20);
    run(state, makeInput(), 6, spec);
    expect(state.speed).toBeLessThan(20);
    expect(state.speed).toBeGreaterThan(0);
    expect(Math.abs(state.yaw)).toBeLessThan(1e-6);
  });

  it('lenkt rechts und links richtig herum', () => {
    const spec = getVehicle('rally');
    const right = movingState(15);
    run(right, makeInput({ throttle: 0.4, steer: 1 }), 0.8, spec);
    // Blick nach +Z: rechts ist -X, also negatives Gieren.
    expect(right.yaw).toBeLessThan(-0.05);
    expect(right.x).toBeLessThan(0);

    const left = movingState(15);
    run(left, makeInput({ throttle: 0.4, steer: -1 }), 0.8, spec);
    expect(left.yaw).toBeGreaterThan(0.05);
    expect(left.x).toBeGreaterThan(0);
  });

  it('nimmt bei hohem Tempo weniger Lenkeinschlag', () => {
    const spec = getVehicle('rally');
    const slow = movingState(3);
    run(slow, makeInput({ steer: 1 }), 0.5, spec);
    const fast = movingState(52);
    run(fast, makeInput({ steer: 1 }), 0.5, spec);
    expect(fast.steerAngle).toBeGreaterThan(0.002);
    expect(fast.steerAngle).toBeLessThan(slow.steerAngle * 0.2);
  });

  it('lässt das Heck mit Handbremse driften', () => {
    const spec = getVehicle('rally');
    const normal = movingState(22);
    run(normal, makeInput({ steer: 1, throttle: 0.3 }), 1.1, spec);
    const drift = movingState(22);
    run(drift, makeInput({ steer: 1, throttle: 0.3, handbrake: true }), 1.1, spec);
    expect(normal.skid).toBeLessThan(0.35);
    expect(drift.skid).toBeGreaterThan(0.4);
    expect(Math.abs(drift.yaw)).toBeGreaterThan(Math.abs(normal.yaw));
  });

  it('ist auf Sand und Gras deutlich langsamer', () => {
    const spec = getVehicle('rally');
    const road = createVehicleState();
    run(road, makeInput({ throttle: 1 }), 6, spec, { surface: 'road' });
    const offroad = createVehicleState();
    run(offroad, makeInput({ throttle: 1 }), 6, spec, { surface: 'offroad' });
    expect(offroad.speed).toBeLessThan(road.speed * 0.8);
    expect(offroad.speed).toBeLessThanOrEqual(spec.maxSpeed * spec.offroadFactor + 0.2);
  });

  it('stoppt an Häusern und Wänden', () => {
    const spec = getVehicle('rally');
    const state = movingState(10, Math.PI / 2);
    const isBlocked = (x: number) => x > 2;
    run(state, makeInput({ throttle: 1 }), 1, spec, { isBlocked });
    expect(state.x).toBeLessThanOrEqual(2.11);
    expect(state.collision || state.speed <= 0.01).toBe(true);
    expect(state.speed).toBeLessThan(1.2);
  });

  it('macht mit dem Motorrad einen Wheelie, mit dem Auto nicht', () => {
    const bikeSpec = getVehicle('motorcycle');
    const bike = movingState(5);
    run(bike, makeInput({ throttle: 1 }), 0.8, bikeSpec);
    expect(bike.wheelie).toBeGreaterThan(0.3);
    expect(bike.pitch).toBeGreaterThan(0.12);
    run(bike, makeInput({ throttle: 0, brake: 0.2 }), 1.2, bikeSpec);
    expect(bike.wheelie).toBeLessThan(0.05);
    expect(bike.pitch).toBeLessThan(0.06);

    const carSpec = getVehicle('rally');
    const car = movingState(3);
    run(car, makeInput({ throttle: 1 }), 1, carSpec);
    expect(car.wheelie).toBe(0);
    expect(car.pitch).toBeLessThan(0.06);
  });

  it('legt das Motorrad in die Kurve und neigt das Auto nach außen', () => {
    const bikeSpec = getVehicle('motorcycle');
    const bike = movingState(22);
    run(bike, makeInput({ throttle: 0.3, steer: 1 }), 0.8, bikeSpec);
    expect(bike.roll).toBeGreaterThan(0.1);

    const carSpec = getVehicle('rally');
    const car = movingState(22);
    run(car, makeInput({ throttle: 0.3, steer: 1 }), 0.8, carSpec);
    expect(car.roll).toBeLessThan(0);
    expect(Math.abs(car.roll)).toBeLessThan(0.16);
  });

  it('schaltet automatisch hoch und runter', () => {
    const spec = getVehicle('rally');
    const state = createVehicleState();
    const seen: number[] = [];
    for (let i = 0; i < 1500; i += 1) {
      stepVehicle(state, makeInput({ throttle: 1 }), FIXED_STEP, spec);
      if (seen[seen.length - 1] !== state.gear) seen.push(state.gear);
    }
    expect(seen[0]).toBe(1);
    for (let i = 1; i < seen.length; i += 1) expect(seen[i]!).toBeGreaterThan(seen[i - 1]!);
    expect(seen[seen.length - 1]).toBe(spec.gears);
  });
});

describe('Gang- und Drehzahlberechnung', () => {
  const spec = getVehicle('rally');

  it('ordnet Geschwindigkeiten den Gängen zu', () => {
    expect(gearForSpeed(0, spec)).toBe(1);
    expect(gearForSpeed(-2, spec)).toBe(-1);
    let last = 1;
    for (let kmh = 0; kmh <= 280; kmh += 5) {
      const gear = gearForSpeed(kmh / 3.6, spec);
      expect(gear).toBeGreaterThanOrEqual(last);
      expect(gear).toBeLessThanOrEqual(spec.gears);
      last = gear;
    }
    expect(gearForSpeed(spec.maxSpeed, spec)).toBe(spec.gears);
  });

  it('hält die Drehzahl im gültigen Bereich', () => {
    for (let gear = 1; gear <= spec.gears; gear += 1) {
      const lower = Math.pow((gear - 1) / spec.gears, 1.1) * spec.maxSpeed;
      const upper = Math.pow(gear / spec.gears, 1.1) * spec.maxSpeed;
      const low = rpmFor(lower, gear, spec, 1);
      const high = rpmFor(upper, gear, spec, 1);
      expect(low).toBeGreaterThanOrEqual(spec.idleRpm);
      expect(high).toBeLessThanOrEqual(spec.redline);
      expect(high).toBeGreaterThan(low);
    }
    expect(rpmFor(0, 1, spec, 0)).toBe(spec.idleRpm);
    expect(rpmFor(0, 1, spec, 1)).toBeGreaterThan(spec.idleRpm);
  });
});

describe('Zurücksetzen', () => {
  it('setzt Position, Tempo und Drehzahl zurück', () => {
    const spec = getVehicle('motorcycle');
    const state = createVehicleState();
    run(state, makeInput({ throttle: 1, steer: 1 }), 2, spec);
    expect(Math.abs(state.speed)).toBeGreaterThan(1);
    resetVehicleState(state, { x: 12, z: -4, yaw: 0.5 }, spec);
    expect(state.x).toBe(12);
    expect(state.z).toBe(-4);
    expect(state.yaw).toBe(0.5);
    expect(state.speed).toBe(0);
    expect(state.vx).toBe(0);
    expect(state.vz).toBe(0);
    expect(state.rpm).toBe(spec.idleRpm);
    expect(state.gear).toBe(1);
    expect(state.wheelie).toBe(0);
    expect(state.steerAngle).toBe(0);
    expect(state.accumulator).toBe(0);
    expect(state.bump).toBe(0);
  });
});
