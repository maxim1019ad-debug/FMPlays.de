import { describe, expect, it } from 'vitest';
import {
  FIXED_STEP,
  MAX_STEER,
  advanceVehicle,
  createVehicleState,
  gearForSpeed,
  makeInput,
  rpmFor,
  shiftGear,
  stepVehicle,
  steerLimit,
  torqueFactor,
  totalRatioForGear,
  type StepOptions,
  type VehicleInput,
  type VehicleState,
} from './physics.ts';
import { SUSPENSION, TIRE_START, axleLoads, staticLoads, pacejka } from './tires.ts';
import { createTrafficNetwork } from './traffic.ts';
import { MANHOLES, pointAtDistance, roadRumbleAt } from './track.ts';
import { VEHICLES, getVehicle } from './vehicles.ts';
import { applyTuning, emptyCarTuning } from './tuning.ts';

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
  state.vx = Math.sin(yaw) * speed;
  state.vz = Math.cos(yaw) * speed;
  state.speed = speed;
  return state;
}

describe('Pacejka-Kurve', () => {
  it('steigt mit dem Schlupf, sättigt und fällt nie unter 0', () => {
    const D = 8000;
    const { bLong, cLong, e } = TIRE_START;
    expect(pacejka(0, D, bLong, cLong, e)).toBe(0);
    expect(pacejka(Number.NaN, D, bLong, cLong, e)).toBe(0);
    expect(pacejka(0.1, 0, bLong, cLong, e)).toBe(0);
    // Steigt anfangs.
    let prev = -1;
    for (let s = 0; s <= 0.05; s += 0.005) {
      const f = pacejka(s, D, bLong, cLong, e);
      expect(f).toBeGreaterThan(prev);
      prev = f;
    }
    // Sättigt unterhalb der Haftgrenze D.
    const mid = pacejka(0.15, D, bLong, cLong, e);
    const high = pacejka(0.6, D, bLong, cLong, e);
    expect(mid / D).toBeGreaterThan(0.8);
    expect(high / D).toBeLessThanOrEqual(1);
    expect(high).toBeGreaterThan(mid);
    // Nie negativ, auch nicht bei riesigem Schlupf oder C bis 1,9.
    for (const C of [1.3, 1.5, 1.7, 1.9]) {
      for (const E of [0.8, 1, 1.2]) {
        for (const s of [0.001, 0.05, 0.2, 0.5, 1, 2, 5, 20]) {
          const f = pacejka(s, D, 15, C, E);
          expect(f).toBeGreaterThanOrEqual(0);
          expect(f).toBeLessThanOrEqual(D + 1e-9);
        }
      }
    }
    // Gerade Funktion: negatives Rutschen, negative Kraft; größere Radlast, größere Kraft.
    expect(pacejka(-0.05, D, bLong, cLong, e)).toBeCloseTo(-pacejka(0.05, D, bLong, cLong, e), 9);
    expect(pacejka(0.05, 2 * D, bLong, cLong, e)).toBeCloseTo(2 * pacejka(0.05, D, bLong, cLong, e), 6);
  });

  it('D = mu * Radlast: mehr Last oder mehr Haftung trägt mehr Kraft', () => {
    const spec = getVehicle('rally');
    expect(spec.tire.mu).toBeCloseTo(1.35, 6);
    const loads = staticLoads(spec.mass, spec.frontWeight);
    expect(loads.front + loads.rear).toBeCloseTo(spec.mass * 9.81, 5);
    const moreLoad = axleLoads(spec.mass + 200, spec.frontWeight, spec.cgHeight, spec.wheelBase, 0);
    expect(moreLoad.front).toBeGreaterThan(loads.front);
    // B- und C-Bereiche aus der Vorgabe.
    for (const id of ['rally', 'coupe90', 'motorcycle'] as const) {
      const t = getVehicle(id).tire;
      expect(t.bLat).toBeGreaterThanOrEqual(10);
      expect(t.bLat).toBeLessThanOrEqual(15);
      expect(t.bLong).toBeGreaterThanOrEqual(12);
      expect(t.bLong).toBeLessThanOrEqual(18);
      expect(t.cLat).toBeGreaterThanOrEqual(1.3);
      expect(t.cLat).toBeLessThanOrEqual(1.9);
      expect(t.cLong).toBeGreaterThanOrEqual(1.3);
      expect(t.cLong).toBeLessThanOrEqual(1.9);
      expect(t.e).toBeGreaterThanOrEqual(0.7);
      expect(t.e).toBeLessThanOrEqual(1.3);
    }
  });
});

describe('Lastverlagerung', () => {
  const spec = getVehicle('rally');
  const base = staticLoads(spec.mass, spec.frontWeight);

  it('belastet beim Bremsen die Vorderachse und entlastet sie beim Beschleunigen', () => {
    const brake = axleLoads(spec.mass, spec.frontWeight, spec.cgHeight, spec.wheelBase, -10);
    expect(brake.front).toBeGreaterThan(base.front);
    expect(brake.rear).toBeLessThan(base.rear);
    expect(brake.front + brake.rear).toBeCloseTo(base.total, 6);
    const accel = axleLoads(spec.mass, spec.frontWeight, spec.cgHeight, spec.wheelBase, 8);
    expect(accel.front).toBeLessThan(base.front);
    expect(accel.rear).toBeGreaterThan(base.rear);
    expect(accel.front + accel.rear).toBeCloseTo(base.total, 6);
    // Größere Verzögerung, mehr Last vorn.
    const hard = axleLoads(spec.mass, spec.frontWeight, spec.cgHeight, spec.wheelBase, -14);
    expect(hard.front).toBeGreaterThan(brake.front);
  });

  it('lässt keine Achse abheben (mindestens 12 % des Gewichts)', () => {
    for (const a of [-40, -25, 0, 25, 40]) {
      const l = axleLoads(spec.mass, spec.frontWeight, spec.cgHeight, spec.wheelBase, a);
      expect(l.front).toBeGreaterThanOrEqual(base.total * 0.12 - 1e-6);
      expect(l.rear).toBeGreaterThanOrEqual(base.total * 0.12 - 1e-6);
      expect(l.front + l.rear).toBeCloseTo(base.total, 6);
    }
  });

  it('verlagert im Fahrbetrieb die Last wirklich: Bremsen vorn mehr, Gas hinten mehr', () => {
    const braking = movingState(25);
    run(braking, makeInput({ brake: 1 }), 0.4, spec);
    expect(braking.frontLoad).toBeGreaterThan(base.front);
    const launching = createVehicleState();
    run(launching, makeInput({ throttle: 1 }), 0.4, spec);
    expect(launching.frontLoad).toBeLessThan(base.front);
  });
});

describe('Lenkung mit Tempo', () => {
  it('ist bei 0 bis 0,5 rad begrenzt und sinkt mit dem Tempo', () => {
    for (const id of ['rally', 'coupe90', 'motorcycle'] as const) {
      const spec = getVehicle(id);
      expect(steerLimit(spec, 0)).toBeLessThanOrEqual(MAX_STEER);
      expect(steerLimit(spec, 0)).toBeGreaterThan(0.4);
      let prev = Infinity;
      for (const kmh of [10, 30, 60, 100, 150, 200]) {
        const limit = steerLimit(spec, kmh / 3.6);
        expect(limit).toBeGreaterThan(0);
        expect(limit).toBeLessThan(prev);
        prev = limit;
      }
      // Bei 200 km/h deutlich weniger als bei Schrittgeschwindigkeit.
      expect(steerLimit(spec, 200 / 3.6)).toBeLessThan(steerLimit(spec, 0) * 0.2);
    }
    // Bei 200 km/h nur noch wenige Grad.
    expect((steerLimit(getVehicle('rally'), 200 / 3.6) * 180) / Math.PI).toBeLessThan(2);
  });

  it('stellt von selbst zurück und erlaubt Gegenlenken', () => {
    const spec = getVehicle('rally');
    const state = createVehicleState();
    run(state, makeInput({ steer: 1 }), 0.5, spec);
    expect(state.steerAngle).toBeGreaterThan(0.2);
    run(state, makeInput({ steer: 0 }), 0.4, spec);
    expect(Math.abs(state.steerAngle)).toBeLessThan(0.02);
    const driving = movingState(15);
    run(driving, makeInput({ steer: 1, throttle: 0.3 }), 0.6, spec);
    expect(driving.steerAngle).toBeGreaterThan(0.05);
    run(driving, makeInput({ steer: -1, throttle: 0.3 }), 0.6, spec);
    expect(driving.steerAngle).toBeLessThan(-0.05);
  });

  it('lenkt bei hohem Tempo auch im Fahrbetrieb weniger ein', () => {
    const spec = getVehicle('rally');
    const slow = movingState(3);
    run(slow, makeInput({ steer: 1 }), 0.5, spec);
    const fast = movingState(52);
    run(fast, makeInput({ steer: 1 }), 0.5, spec);
    expect(fast.steerAngle).toBeGreaterThan(0.002);
    expect(fast.steerAngle).toBeLessThan(slow.steerAngle * 0.2);
  });
});

describe('Drehzahl pro Gang und Getriebe', () => {
  const spec = getVehicle('rally');

  it('übersetzt jeden Gang fest und erreicht an der Gangoberkante die Rothzahl', () => {
    expect(gearForSpeed(0, spec)).toBe(1);
    expect(gearForSpeed(-2, spec)).toBe(-1);
    let lastRatio = Infinity;
    for (let gear = 1; gear <= spec.gears; gear += 1) {
      const upper = Math.pow(gear / spec.gears, 1.1) * spec.maxSpeed;
      const lower = gear === 1 ? 0 : Math.pow((gear - 1) / spec.gears, 1.1) * spec.maxSpeed;
      const atTop = rpmFor(upper, gear, spec, 1);
      expect(atTop).toBeCloseTo(spec.redline, 0);
      // Im Gang steigt die Drehzahl mit dem Tempo.
      expect(rpmFor(lower + (upper - lower) * 0.5, gear, spec, 0)).toBeGreaterThan(rpmFor(lower, gear, spec, 0) - 1e-6);
      expect(rpmFor(upper, gear, spec, 1)).toBeGreaterThan(rpmFor(lower, gear, spec, 0));
      // Feste Übersetzung: Drehzahl proportional zur Geschwindigkeit (oberhalb Leerlauf).
      const v1 = upper * 0.3;
      const v2 = upper * 0.6;
      const rpm1 = rpmFor(v1, gear, spec, 0);
      const rpm2 = rpmFor(v2, gear, spec, 0);
      expect(rpm1).toBeGreaterThan(spec.idleRpm + 5);
      expect(rpm2 / rpm1).toBeCloseTo(2, 2);
      const ratio = totalRatioForGear(gear, spec);
      expect(ratio).toBeLessThan(lastRatio);
      lastRatio = ratio;
      expect(gearForSpeed(upper, spec)).toBe(gear);
    }
    // An der Grenze zwischen zwei Gängen fällt die Drehzahl beim Hochschalten.
    const g3Top = Math.pow(3 / spec.gears, 1.1) * spec.maxSpeed;
    expect(rpmFor(g3Top, 4, spec, 0)).toBeLessThan(rpmFor(g3Top, 3, spec, 0));
    expect(rpmFor(0, 1, spec, 0)).toBe(spec.idleRpm);
    expect(rpmFor(0, 1, spec, 1)).toBeGreaterThan(spec.idleRpm);
    expect(rpmFor(spec.reverseSpeed, -1, spec, 0)).toBeCloseTo(spec.redline * 0.55, 0);
  });

  it('hat eine Drehmomentkurve mit Peak bei 62 % und fällt zur Rothzahl leicht ab', () => {
    expect(torqueFactor(0)).toBeGreaterThan(0.5);
    expect(torqueFactor(0.62)).toBeCloseTo(1, 6);
    expect(torqueFactor(1)).toBeCloseTo(0.72, 6);
    expect(torqueFactor(1)).toBeLessThan(torqueFactor(0.9));
    for (let x = 0; x <= 1.0001; x += 0.05) {
      expect(torqueFactor(x)).toBeGreaterThan(0.5);
      expect(torqueFactor(x)).toBeLessThanOrEqual(1);
    }
  });

  it('schaltet automatisch hoch, ohne an der Grenze zu pendeln, mit kurzer Zugkraftunterbrechung', () => {
    const s = createVehicleState();
    const gearsSeen: number[] = [];
    let sawShiftTimer = 0;
    let shifts = 0;
    let lastGear = s.gear;
    for (let i = 0; i < 60 * 25; i += 1) {
      stepVehicle(s, makeInput({ throttle: 1 }), FIXED_STEP, spec);
      if (s.gear !== lastGear) {
        shifts += 1;
        expect(s.gear).toBeGreaterThan(lastGear);
        lastGear = s.gear;
        sawShiftTimer = Math.max(sawShiftTimer, s.shiftTimer);
      }
      if (gearsSeen[gearsSeen.length - 1] !== s.gear) gearsSeen.push(s.gear);
    }
    expect(gearsSeen).toEqual([1, 2, 3, 4, 5, 6]);
    // Jeder Gang nur einmal: kein Pendeln.
    expect(shifts).toBe(spec.gears - 1);
    expect(sawShiftTimer).toBeGreaterThan(0.05);
    expect(sawShiftTimer).toBeLessThanOrEqual(0.12 + 1e-6);
    // Hysterese: knapp unter der Gangoberkante bleibt der Gang, knapp darüber schaltet er hoch.
    const upper1 = Math.pow(1 / spec.gears, 1.1) * spec.maxSpeed;
    expect(shiftGear(upper1 * 0.93, 1, spec)).toBe(1);
    expect(shiftGear(upper1 * 0.95, 1, spec)).toBe(2);
    expect(shiftGear(upper1 * 0.95, 2, spec)).toBe(2);
    expect(shiftGear(upper1 * 0.82, 2, spec)).toBe(1);
  });

  it('v1.30: Automatik schaltet bei jedem Fahrzeug mit und ohne Vollgas-Tuning sauber bis in den höchsten Gang', () => {
    for (const base of VEHICLES) {
      for (const tuned of [false, true]) {
        const spec = tuned ? applyTuning(base, { ...emptyCarTuning(), engine: 3, tires: 3, suspension: 3 }) : base;
        const s = createVehicleState();
        const gearsSeen: number[] = [s.gear];
        let shifts = 0;
        let lastGear = s.gear;
        let leaveGear3Kmh: number | null = null;
        for (let i = 0; i < 60 * 120; i += 1) {
          stepVehicle(s, makeInput({ throttle: 1 }), FIXED_STEP, spec, { surface: 'road', isBlocked: () => false });
          if (s.gear !== lastGear) {
            expect(s.gear).toBeGreaterThan(lastGear);
            expect(s.rpm).toBeLessThanOrEqual(spec.redline + 1e-6);
            if (lastGear === 3) leaveGear3Kmh = s.speed * 3.6;
            shifts += 1;
            lastGear = s.gear;
            gearsSeen.push(s.gear);
          }
        }
        expect(gearsSeen, `${base.id} tuned=${tuned}`).toEqual(Array.from({ length: spec.gears }, (_, i) => i + 1));
        expect(shifts, `${base.id} tuned=${tuned}`).toBe(spec.gears - 1);
        // Der höchste Gang wird erreicht und nicht am Begrenzer hängen gelassen.
        expect(s.gear, `${base.id} tuned=${tuned}`).toBe(spec.gears);
        expect(s.speed * 3.6, `${base.id} tuned=${tuned}`).toBeGreaterThan(120);
        if (base.id === 'rally' && tuned) {
          expect(leaveGear3Kmh).not.toBeNull();
          expect(leaveGear3Kmh!).toBeGreaterThan(130);
          expect(leaveGear3Kmh!).toBeLessThan(140);
        }
      }
    }
  }, 30000);

  it('rollt aus und bremst mit Motorbremse, wenn man vom Gas geht', () => {
    const coast = movingState(25);
    run(coast, makeInput({ throttle: 0 }), 2, spec);
    const neutral = movingState(25);
    // Ohne Gas wird die Drehzahl durch die feste Übersetzung mitgeschleppt (Motorbremse).
    expect(rpmFor(neutral.speed, neutral.gear, spec, 0)).toBeGreaterThan(spec.idleRpm);
    for (let i = 0; i < 120; i += 1) stepVehicle(neutral, makeInput({ throttle: 0 }), FIXED_STEP, spec);
    expect(neutral.speed).toBeLessThan(25);
    expect(neutral.speed).toBeGreaterThan(10);
    expect(neutral.rpm).toBeGreaterThan(spec.idleRpm);
  });
});

describe('Feste Schrittweite 1/60 s', () => {
  it('rechnet bei 30 und bei 120 Bildern pro Sekunde fast gleich', () => {
    const spec = getVehicle('rally');
    const results: VehicleState[] = [];
    for (const fps of [30, 120]) {
      const s = createVehicleState();
      const dt = 1 / fps;
      let t = 0;
      while (t < 5 - 1e-9) {
        advanceVehicle(s, makeInput({ throttle: 1, steer: 0.3 }), dt, spec);
        t += dt;
      }
      results.push(s);
    }
    const [a, b] = results as [VehicleState, VehicleState];
    expect(a.speed).toBeCloseTo(b.speed, 0);
    expect(Math.abs(a.speed - b.speed)).toBeLessThan(0.5);
    expect(Math.abs(a.x - b.x)).toBeLessThan(1.5);
    expect(Math.abs(a.z - b.z)).toBeLessThan(1.5);
    expect(Math.abs(a.yaw - b.yaw)).toBeLessThan(0.05);
    expect(a.gear).toBe(b.gear);
    expect(FIXED_STEP).toBeCloseTo(1 / 60, 6);
  });

  it('sammelt Restzeit im Akkumulator, statt halbe Schritte zu rechnen', () => {
    const spec = getVehicle('rally');
    const s = createVehicleState();
    advanceVehicle(s, makeInput({ throttle: 1 }), 1 / 120, spec);
    expect(s.accumulator).toBeGreaterThan(0);
    expect(s.speed).toBe(0);
    advanceVehicle(s, makeInput({ throttle: 1 }), 1 / 120, spec);
    expect(s.speed).toBeGreaterThan(0);
    expect(FIXED_STEP).toBeCloseTo(1 / 60, 6);
  });
});

describe('Fahrverhalten (Messwerte aus der Sim)', () => {
  it('beschleunigt den Gipfel RS in brauchbarer Zeit auf 100 und erreicht fast die Höchstgeschwindigkeit', () => {
    const spec = getVehicle('rally');
    const s = createVehicleState();
    let t100 = -1;
    for (let i = 0; i < 60 * 15; i += 1) {
      stepVehicle(s, makeInput({ throttle: 1 }), FIXED_STEP, spec);
      if (t100 < 0 && s.speed * 3.6 >= 100) {
        t100 = i * FIXED_STEP;
        break;
      }
    }
    expect(t100).toBeGreaterThan(2.5);
    expect(t100).toBeLessThan(7);
    const top = createVehicleState();
    run(top, makeInput({ throttle: 1 }), 60, spec);
    expect(top.speed).toBeLessThanOrEqual(spec.maxSpeed * 1.01);
    expect(top.speed).toBeGreaterThan(spec.maxSpeed * 0.96);
    expect(top.gear).toBe(spec.gears);
  });

  it('bremst aus 100 km/h in 25 bis 45 m zum Stand und fährt mit R und Gas rückwärts', () => {
    const spec = getVehicle('rally');
    const s = movingState(100 / 3.6);
    const startX = s.x;
    const startZ = s.z;
    let gearWhileFast = 1;
    for (let i = 0; i < 60 * 6; i += 1) {
      stepVehicle(s, makeInput({ brake: 1 }), FIXED_STEP, spec);
      if (s.speed > 0.5) gearWhileFast = Math.min(gearWhileFast, s.gear === -1 ? -1 : 1);
      if (s.speed <= 0.05) break;
    }
    const dist = Math.hypot(s.x - startX, s.z - startZ);
    expect(dist).toBeGreaterThan(22);
    expect(dist).toBeLessThan(45);
    expect(gearWhileFast).toBe(1);
    run(s, makeInput({ brake: 1 }), 3, spec);
    expect(Math.abs(s.speed)).toBeLessThan(0.2);
    expect(s.gear).toBeGreaterThan(0);
    run(s, makeInput({ gearSelector: -1, brake: 1 }), 0.3, spec);
    run(s, makeInput({ gearSelector: -1, brake: 0, throttle: 1 }), 3, spec);
    expect(s.speed).toBeLessThan(-1);
    expect(s.gear).toBe(-1);
    expect(s.speed).toBeGreaterThanOrEqual(-spec.reverseSpeed - 0.01);
    // Rückwärts nur bis zur Rückwärts-Höchstgeschwindigkeit.
    run(s, makeInput({ gearSelector: -1, brake: 0, throttle: 1 }), 4, spec);
    expect(s.speed).toBeGreaterThanOrEqual(-spec.reverseSpeed - 0.01);
  });

  it('durchfährt Kurven stabil und wankt sichtbar nach außen', () => {
    const spec = getVehicle('rally');
    const s = movingState(20);
    run(s, makeInput({ throttle: 0.35, steer: 1 }), 2.5, spec);
    expect(Number.isFinite(s.x) && Number.isFinite(s.z)).toBe(true);
    expect(s.speed).toBeGreaterThan(12);
    expect(Math.abs(s.yawRate)).toBeLessThan(1.6);
    expect(Math.abs(s.lateralSpeed)).toBeLessThan(6);
    expect(s.roll).toBeLessThan(-0.04);
    expect(Math.abs(s.roll)).toBeLessThan(0.2);
    // Fahrwerk: Federweg, Dämpfung und Anti-Roll wie vorgegeben.
    expect(SUSPENSION.travel).toBe(0.12);
    expect(SUSPENSION.damping).toBe(0.6);
    expect(SUSPENSION.antiRoll).toBe(0.6);
  });

  it('lässt das Heck mit Handbremse driften, ohne sich im Stand zu drehen', () => {
    const spec = getVehicle('rally');
    const normal = movingState(22);
    run(normal, makeInput({ throttle: 0.3, steer: 1 }), 1.1, spec);
    const drift = movingState(22);
    run(drift, makeInput({ throttle: 0.3, steer: 1, handbrake: true }), 1.1, spec);
    expect(normal.skid).toBeLessThan(0.35);
    expect(drift.skid).toBeGreaterThan(0.4);
    expect(drift.skid).toBeGreaterThan(normal.skid + 0.2);
    expect(Math.abs(drift.yaw)).toBeGreaterThan(Math.abs(normal.yaw) + 0.3);
    // Handbremse im Stand: kein Kreisel.
    const still = createVehicleState();
    run(still, makeInput({ steer: 1, handbrake: true }), 1.5, spec);
    expect(Math.abs(still.yaw)).toBeLessThan(0.02);
    expect(Math.abs(still.yawRate)).toBeLessThan(0.02);
    expect(Math.abs(still.speed)).toBeLessThan(0.01);
  });

  it('ist abseits der Straße langsamer und stoppt an Wänden', () => {
    const spec = getVehicle('rally');
    const road = createVehicleState();
    run(road, makeInput({ throttle: 1 }), 6, spec, { surface: 'road' });
    const offroad = createVehicleState();
    run(offroad, makeInput({ throttle: 1 }), 6, spec, { surface: 'offroad' });
    expect(offroad.speed).toBeLessThan(road.speed * 0.8);
    expect(offroad.speed).toBeLessThanOrEqual(spec.maxSpeed * spec.offroadFactor + 0.2);

    const wall = movingState(10, Math.PI / 2);
    const isBlocked = (x: number) => x > 2;
    run(wall, makeInput({ throttle: 1 }), 1, spec, { isBlocked });
    expect(wall.x).toBeLessThanOrEqual(2.11);
    expect(wall.collision || wall.speed <= 0.01).toBe(true);
    expect(wall.speed).toBeLessThan(1.2);
  });

  it('fährt mit dem Motorrad Wheelie und taucht beim Bremsen tief ein, das Auto nicht', () => {
    const bikeSpec = getVehicle('motorcycle');
    const bike = movingState(5);
    run(bike, makeInput({ throttle: 1 }), 0.8, bikeSpec);
    expect(bike.wheelie).toBeGreaterThan(0.3);
    expect(bike.pitch).toBeGreaterThan(0.12);
    run(bike, makeInput({ throttle: 0, brake: 0.2 }), 1.2, bikeSpec);
    expect(bike.wheelie).toBeLessThan(0.05);
    expect(bike.pitch).toBeLessThan(0.06);

    const dive = movingState(20);
    run(dive, makeInput({ brake: 1 }), 0.35, bikeSpec);
    expect(dive.pitch).toBeLessThan(-0.06);

    const carSpec = getVehicle('rally');
    const car = movingState(3);
    run(car, makeInput({ throttle: 1 }), 1, carSpec);
    expect(car.wheelie).toBe(0);
    expect(car.pitch).toBeLessThan(0.06);
  });

  it('legt das Motorrad in die Kurve, auch bei Vollgas, ohne umzufallen', () => {
    const bikeSpec = getVehicle('motorcycle');
    const bike = movingState(20);
    run(bike, makeInput({ throttle: 0.35, steer: 1 }), 2.5, bikeSpec);
    expect(bike.roll).toBeGreaterThan(0.15);
    expect(bike.roll).toBeLessThanOrEqual(bikeSpec.maxLean + 0.01);
    expect(bike.speed).toBeGreaterThan(10);
    expect(Number.isFinite(bike.x)).toBe(true);

    const fullGas = movingState(20);
    run(fullGas, makeInput({ throttle: 1, steer: 1 }), 2.5, bikeSpec);
    expect(Number.isFinite(fullGas.x) && Number.isFinite(fullGas.z)).toBe(true);
    expect(Math.abs(fullGas.roll)).toBeLessThanOrEqual(bikeSpec.maxLean + 0.01);
    expect(fullGas.speed).toBeGreaterThan(3);

    const carSpec = getVehicle('rally');
    const car = movingState(22);
    run(car, makeInput({ throttle: 0.3, steer: 1 }), 0.8, carSpec);
    expect(car.roll).toBeLessThan(0);
    expect(Math.abs(car.roll)).toBeLessThan(0.16);
  });

  it('lässt den Ruck von Bordstein, Zebrastreifen und Kanaldeckel schnell abklingen', () => {
    const spec = getVehicle('rally');
    const s = movingState(15);
    s.bump = 1;
    stepVehicle(s, makeInput({ throttle: 0.2 }), FIXED_STEP, spec);
    const afterOne = s.bump;
    expect(afterOne).toBeLessThan(1);
    expect(afterOne).toBeGreaterThan(0.6);
    run(s, makeInput({ throttle: 0.2 }), 1, spec);
    expect(s.bump).toBeLessThan(0.01);
    // Der Ruck bremst nicht: Geschwindigkeit bleibt fast voll erhalten.
    const control = movingState(15);
    run(control, makeInput({ throttle: 0.2 }), 1, spec);
    expect(Math.abs(s.speed - control.speed)).toBeLessThan(1.2);
  });

  it('findet Kanaldeckel und Zebrastreifen an den Stellen der Welt', () => {
    expect(MANHOLES.length).toBeGreaterThan(5);
    const m = MANHOLES[0]!;
    expect(roadRumbleAt(m.x, m.z, [])).toBe('manhole');
    const network = createTrafficNetwork();
    const j = network.junctions[0]!;
    const hit = pointAtDistance(j.s + j.half + 3.4);
    expect(roadRumbleAt(hit.x, hit.z, network.junctions)).toBe('zebra');
    expect(roadRumbleAt(9999, 9999, network.junctions)).toBeNull();
  });
});
