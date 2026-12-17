import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GTA_BMR336I_CONFIG,
  GTA_MOTOCROSS_CONFIG,
  GTA_TESLA_CONFIG,
  GTA_TEST_CAR_CONFIG,
  createVehicleState,
  getDriveCameraRig,
  getLocalVelocity,
  getVehicleSpeedKmh,
  normalizeVehicleInput,
  shortestAngleDelta,
  smoothChaseCamera,
  stepVehicle,
  type PhysicsWorld,
  type VehicleConfig,
  type VehicleInput,
  type VehicleState,
} from './gtaFmPhysics.ts';

const openWorld: PhysicsWorld = {
  colliders: [],
  bounds: { minX: -300, maxX: 300, minZ: -300, maxZ: 300 },
  groundHeightAt: () => 0,
};

function drive(
  state: VehicleState,
  input: Partial<VehicleInput>,
  seconds: number,
  world: PhysicsWorld = openWorld,
  dt = 1 / 60,
): VehicleState {
  let next = state;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    next = stepVehicle(next, input, dt, GTA_TEST_CAR_CONFIG, world);
  }
  return next;
}

test('vehicle accelerates with inertia, coasts when releasing gas and brakes much faster', () => {
  let car = createVehicleState(0, 0, 0, 0);
  car = drive(car, { throttle: 1 }, 2);
  const accelerated = getVehicleSpeedKmh(car);
  assert.ok(accelerated > 35, `expected > 35 km/h after 2s, got ${accelerated.toFixed(1)}`);
  assert.equal(car.gear, 'D');
  assert.equal(car.onGround, true);

  const coasting = drive(car, {}, 0.35);
  assert.ok(getVehicleSpeedKmh(coasting) > accelerated * 0.65, 'inertia should carry the car after lifting off');

  const braking = drive(car, { brake: 1 }, 0.35);
  assert.ok(
    getVehicleSpeedKmh(braking) < getVehicleSpeedKmh(coasting) - 8,
    'braking should slow the car clearly faster than coasting',
  );

  let brakingCar = braking;
  let stoppedAtSomePoint = false;
  let crossedIntoReverse = false;
  for (let i = 0; i < 150; i++) {
    brakingCar = stepVehicle(brakingCar, { brake: 1 }, 1 / 60, GTA_TEST_CAR_CONFIG, openWorld);
    if (Math.abs(brakingCar.speedForward) < 0.4) stoppedAtSomePoint = true;
    if (brakingCar.speedForward < -2) crossedIntoReverse = true;
  }
  assert.equal(stoppedAtSomePoint, true, 'braking should bring the car to a stop');
  assert.equal(crossedIntoReverse, true, 'holding brake at standstill should reverse');
  assert.equal(brakingCar.gear, 'R');

  const rollingOut = drive(createVehicleState(0, 0, 0, 0), { throttle: 1 }, 1.2);
  const rested = drive(rollingOut, {}, 20);
  assert.ok(Math.abs(rested.speedForward) < 0.3, 'rolling resistance and drag should stop an unpowered car');

  let fast = createVehicleState(0, 0, 0, 0);
  fast = drive(fast, { throttle: 1 }, 8);
  assert.ok(fast.speedForward <= GTA_TEST_CAR_CONFIG.maxForwardSpeed + 0.01);
  assert.ok(fast.speedForward > 20, 'car should reach a realistic city top speed');
  assert.ok(Number.isFinite(fast.x) && Number.isFinite(fast.z));
});

test('steering corners the car with grip, and handbrake induces a stable drift', () => {
  let car = createVehicleState(0, 0, 0, 0);
  car = drive(car, { throttle: 1 }, 1.4);
  let steered = car;
  for (let i = 0; i < 90; i++) {
    steered = stepVehicle(steered, { throttle: 0.7, steer: 1 }, 1 / 60, GTA_TEST_CAR_CONFIG, openWorld);
  }
  assert.ok(steered.yaw > 0.35, `positive steer should turn left (yaw=${steered.yaw.toFixed(2)})`);
  assert.ok(steered.x > 0.5, 'turning left should move the car toward +X');
  assert.ok(Number.isFinite(steered.yawRate) && Math.abs(steered.yawRate) < 3);
  assert.equal(steered.onGround, true);
  assert.ok(steered.slip < 0.85, 'normal cornering should stay mostly within grip');

  let drift = car;
  let maxDriftSlip = 0;
  for (let i = 0; i < 40; i++) {
    drift = stepVehicle(drift, { throttle: 0.3, steer: 1, handbrake: true }, 1 / 60, GTA_TEST_CAR_CONFIG, openWorld);
    maxDriftSlip = Math.max(maxDriftSlip, drift.slip);
  }
  const driftLocal = getLocalVelocity(drift);
  assert.ok(
    Math.abs(driftLocal.lateral) > 0.3,
    `handbrake should make the rear slide sideways (lateral=${driftLocal.lateral.toFixed(2)})`,
  );
  assert.ok(maxDriftSlip > 0.03 && maxDriftSlip <= 1);
  assert.ok(drift.slip > steered.slip, 'handbrake drift should slip more than normal cornering');

  // Ohne Geschwindigkeit darf Lenken das Auto nicht im Stand drehen.
  let stationary = createVehicleState(0, 0, 0, 0);
  stationary = drive(stationary, { steer: 1 }, 1);
  assert.ok(Math.abs(stationary.yaw) < 0.02);
});

test('gravity pulls airborne cars down, landing settles them, curbs change ground height', () => {
  let air = createVehicleState(0, 0, 0, 5);
  air = { ...air, onGround: false };
  let landed = false;
  for (let i = 0; i < 120; i++) {
    air = stepVehicle(air, {}, 1 / 60, GTA_TEST_CAR_CONFIG, openWorld);
    if (air.landed) landed = true;
    if (air.onGround) break;
  }
  assert.equal(landed, true);
  assert.equal(air.onGround, true);
  assert.ok(Math.abs(air.y) < 0.01);
  assert.equal(air.vy, 0);

  const curbWorld: PhysicsWorld = {
    ...openWorld,
    groundHeightAt: (x) => (x > 3 && x < 9 ? 0.18 : 0),
  };
  let curbCar = createVehicleState(0, 0, Math.PI / 2, 0); // fährt Richtung +X
  let climbedCurb = false;
  let wasAirborne = false;
  for (let i = 0; i < 180; i++) {
    curbCar = stepVehicle(curbCar, { throttle: 1 }, 1 / 60, GTA_TEST_CAR_CONFIG, curbWorld);
    if (curbCar.x > 3.5 && curbCar.x < 8.5 && Math.abs(curbCar.y - 0.18) < 0.01) climbedCurb = true;
    if (climbedCurb && !curbCar.onGround) wasAirborne = true;
    if (climbedCurb && curbCar.landed) break;
  }
  assert.equal(climbedCurb, true, 'car should climb the curb at speed and rest on 0.18 m');
  assert.equal(wasAirborne, true, 'leaving the curb should make the car airborne briefly');
  assert.ok(Math.abs(curbCar.y) < 0.01 && curbCar.onGround, 'gravity should land the car back on the road');
});

test('collisions stop the car at walls, prevent tunnelling and respect map bounds', () => {
  const wallWorld: PhysicsWorld = {
    ...openWorld,
    colliders: [
      { id: 'wall', minX: -6, maxX: 6, minZ: 10, maxZ: 12, height: 8 },
    ],
  };
  let car = createVehicleState(0, 0, 0, 0);
  let hit = false;
  for (let i = 0; i < 180; i++) {
    car = stepVehicle(car, { throttle: 1 }, 1 / 60, GTA_TEST_CAR_CONFIG, wallWorld);
    if (car.collided) hit = true;
  }
  const frontLimit = 10 - GTA_TEST_CAR_CONFIG.collisionOffsets[1] - GTA_TEST_CAR_CONFIG.collisionRadius;
  assert.equal(hit, true);
  assert.ok(car.z <= frontLimit + 0.05, `car must not pass through wall (z=${car.z.toFixed(2)})`);
  assert.ok(Number.isFinite(car.vz) && Math.abs(car.vz) < 6);

  // Hohe Geschwindigkeit + großer Zeitschritt dürfen nicht durch die Wand tunneln.
  let fast = { ...createVehicleState(0, 0, 0, 0), vz: 30, vx: 0 };
  for (let i = 0; i < 40; i++) {
    fast = stepVehicle(fast, { throttle: 1 }, 0.05, GTA_TEST_CAR_CONFIG, wallWorld);
  }
  assert.ok(fast.z <= frontLimit + 0.05, `no tunnelling allowed (z=${fast.z.toFixed(2)})`);

  // Schräger Aufprall: Geschwindigkeit bleibt endlich, kein Hängenbleiben in der Wand.
  const probesStayOutsideWall = (state: VehicleState) => {
    for (const offset of GTA_TEST_CAR_CONFIG.collisionOffsets) {
      const px = state.x + Math.sin(state.yaw) * offset;
      const pz = state.z + Math.cos(state.yaw) * offset;
      const cx = Math.max(-6, Math.min(6, px));
      const cz = Math.max(10, Math.min(12, pz));
      const distance = Math.hypot(px - cx, pz - cz);
      assert.ok(
        distance >= GTA_TEST_CAR_CONFIG.collisionRadius - 0.06,
        `probe must stay outside wall (dist=${distance.toFixed(2)}, z=${pz.toFixed(2)})`,
      );
    }
  };
  probesStayOutsideWall(car);

  let slanted = createVehicleState(-3, 0, 0.35, 0);
  for (let i = 0; i < 120; i++) {
    slanted = stepVehicle(slanted, { throttle: 1 }, 1 / 60, GTA_TEST_CAR_CONFIG, wallWorld);
  }
  assert.ok(Number.isFinite(slanted.x) && Number.isFinite(slanted.z));
  probesStayOutsideWall(slanted);

  // Karten-Grenzen
  const smallWorld: PhysicsWorld = {
    ...openWorld,
    bounds: { minX: -80, maxX: 80, minZ: -80, maxZ: 80 },
  };
  let edge = createVehicleState(78, 0, Math.PI / 2, 0);
  for (let i = 0; i < 120; i++) {
    edge = stepVehicle(edge, { throttle: 1 }, 1 / 60, GTA_TEST_CAR_CONFIG, smallWorld);
  }
  assert.ok(edge.x <= smallWorld.bounds.maxX - GTA_TEST_CAR_CONFIG.collisionRadius + 0.01);
  assert.equal(edge.collided, true);
});

test('physics stays stable under large timesteps and mixed inputs', () => {
  const smallWorld: PhysicsWorld = {
    ...openWorld,
    bounds: { minX: -80, maxX: 80, minZ: -80, maxZ: 80 },
  };
  let car = createVehicleState(0, 0, 0.4, 0);
  const inputs: Array<Partial<VehicleInput>> = [
    { throttle: 1, steer: 1 },
    { throttle: 1, brake: 1, steer: -1, handbrake: true },
    { throttle: 0, brake: 1, steer: 1 },
    { throttle: 1, steer: 0, handbrake: true },
    {},
  ];
  for (let i = 0; i < 200; i++) {
    car = stepVehicle(car, inputs[i % inputs.length], 0.1, GTA_TEST_CAR_CONFIG, smallWorld);
    assert.ok(Number.isFinite(car.x) && Number.isFinite(car.z) && Number.isFinite(car.yaw));
    assert.ok(Number.isFinite(car.vx) && Number.isFinite(car.vz) && Number.isFinite(car.yawRate));
    assert.ok(Math.abs(car.yaw) <= Math.PI + 1e-6);
    assert.ok(Math.abs(car.vy) < 60);
  }
  assert.deepEqual(normalizeVehicleInput({ throttle: 5, brake: -2, steer: 9 }), {
    throttle: 1,
    brake: 0,
    steer: 1,
    handbrake: false,
  });
});

test('chase camera smoothing is framerate independent, converges and never sinks below the floor', () => {
  let pose = { x: 0, y: 0.2, z: 0 };
  const desired = { x: 10, y: 4, z: -6 };
  for (let i = 0; i < 180; i++) {
    pose = smoothChaseCamera(pose, desired, 1 / 60, { damping: 9, minHeight: 1.2 });
  }
  assert.ok(Math.abs(pose.x - desired.x) < 0.05);
  assert.ok(Math.abs(pose.y - desired.y) < 0.05);
  assert.ok(Math.abs(pose.z - desired.z) < 0.05);
  const low = smoothChaseCamera({ x: 0, y: 0.1, z: 0 }, { x: 0, y: 0.1, z: 0 }, 1 / 60, { minHeight: 1.15 });
  assert.ok(low.y >= 1.15);

  const a = smoothChaseCamera({ x: 0, y: 2, z: 0 }, { x: 8, y: 2, z: 0 }, 1 / 30);
  const b1 = smoothChaseCamera({ x: 0, y: 2, z: 0 }, { x: 8, y: 2, z: 0 }, 1 / 60);
  const b2 = smoothChaseCamera(b1, { x: 8, y: 2, z: 0 }, 1 / 60);
  assert.ok(Math.abs(a.x - b2.x) < 1e-6, 'one 30fps step should match two 60fps steps');

  assert.ok(Math.abs(shortestAngleDelta(3.1, -3.1) - (Math.PI * 2 - 6.2)) < 1e-6);
});

test('Tesla-style EV has instant torque and more grip than the E36 drift car', () => {
  const step = (state: VehicleState, input: Partial<VehicleInput>, config: VehicleConfig, steps: number) => {
    let next = state;
    for (let i = 0; i < steps; i++) {
      next = stepVehicle(next, input, 1 / 60, config, openWorld);
    }
    return next;
  };
  const timeTo100 = (config: VehicleConfig) => {
    let car = createVehicleState(0, 0, 0, 0);
    for (let i = 0; i < 600; i++) {
      car = stepVehicle(car, { throttle: 1 }, 1 / 60, config, openWorld);
      if (getVehicleSpeedKmh(car) >= 100) return i / 60;
    }
    return Infinity;
  };
  const e36To100 = timeTo100(GTA_BMR336I_CONFIG);
  const teslaTo100 = timeTo100(GTA_TESLA_CONFIG);
  assert.ok(Number.isFinite(e36To100) && Number.isFinite(teslaTo100));
  assert.ok(teslaTo100 < e36To100 - 0.6, `Tesla should launch harder (${teslaTo100.toFixed(2)}s vs ${e36To100.toFixed(2)}s)`);

  const e36After2s = step(createVehicleState(0, 0, 0, 0), { throttle: 1 }, GTA_BMR336I_CONFIG, 120);
  const teslaAfter2s = step(createVehicleState(0, 0, 0, 0), { throttle: 1 }, GTA_TESLA_CONFIG, 120);
  assert.ok(getVehicleSpeedKmh(teslaAfter2s) > getVehicleSpeedKmh(e36After2s) + 20);

  // Gleiche Eingangsgeschwindigkeit, Handbremse + Lenken: der E36 schliddert deutlich stärker.
  const driftLateral = (config: VehicleConfig) => {
    let car: VehicleState = { ...createVehicleState(0, 0, 0, 0), vz: 18, speedForward: 18 };
    let maxLateral = 0;
    for (let i = 0; i < 45; i++) {
      car = stepVehicle(car, { throttle: 0.4, steer: 1, handbrake: true }, 1 / 60, config, openWorld);
      maxLateral = Math.max(maxLateral, Math.abs(getLocalVelocity(car).lateral));
    }
    return maxLateral;
  };
  const e36Drift = driftLateral(GTA_BMR336I_CONFIG);
  const teslaDrift = driftLateral(GTA_TESLA_CONFIG);
  assert.ok(e36Drift > teslaDrift * 1.15, `E36 should drift more (${e36Drift.toFixed(2)} vs ${teslaDrift.toFixed(2)})`);

  // Rekuperation: Der Tesla segelt ohne Gas schneller ab als der BMR.
  const coastDown = (config: VehicleConfig) => {
    let car: VehicleState = { ...createVehicleState(0, 0, 0, 0), vz: 28, speedForward: 28 };
    car = step(car, {}, config, 60);
    return getVehicleSpeedKmh(car);
  };
  assert.ok(coastDown(GTA_TESLA_CONFIG) < coastDown(GTA_BMR336I_CONFIG) - 3);

  // Top-Speed: Elektro-Limousine zieht oben raus weiter als der E36-Klassiker.
  const longWorld: PhysicsWorld = {
    ...openWorld,
    bounds: { minX: -2000, maxX: 2000, minZ: -2000, maxZ: 2000 },
  };
  const topSpeed = (config: VehicleConfig) => {
    let car = createVehicleState(0, 0, 0, 0);
    for (let i = 0; i < 480; i++) car = stepVehicle(car, { throttle: 1 }, 1 / 60, config, longWorld);
    return getVehicleSpeedKmh(car);
  };
  assert.ok(topSpeed(GTA_TESLA_CONFIG) > topSpeed(GTA_BMR336I_CONFIG) + 15);
  assert.ok(getVehicleSpeedKmh(e36After2s) > 55);
});

test('motocross bike is light and agile with lower top speed than the cars', () => {
  const longWorld: PhysicsWorld = {
    ...openWorld,
    bounds: { minX: -2000, maxX: 2000, minZ: -2000, maxZ: 2000 },
  };
  const run = (config: VehicleConfig, steps: number, input: Partial<VehicleInput> = { throttle: 1 }) => {
    let car = createVehicleState(0, 0, 0, 0);
    for (let i = 0; i < steps; i++) car = stepVehicle(car, input, 1 / 60, config, longWorld);
    return car;
  };
  const bike2s = run(GTA_MOTOCROSS_CONFIG, 120);
  const e362s = run(GTA_BMR336I_CONFIG, 120);
  assert.ok(
    getVehicleSpeedKmh(bike2s) > getVehicleSpeedKmh(e362s),
    `bike should launch faster than the E36 (${getVehicleSpeedKmh(bike2s).toFixed(1)} vs ${getVehicleSpeedKmh(e362s).toFixed(1)})`,
  );
  const bikeTop = getVehicleSpeedKmh(run(GTA_MOTOCROSS_CONFIG, 600));
  const teslaTop = getVehicleSpeedKmh(run(GTA_TESLA_CONFIG, 600));
  assert.ok(
    bikeTop < teslaTop - 20,
    `bike top speed (${bikeTop.toFixed(1)}) should be clearly lower than Tesla (${teslaTop.toFixed(1)})`,
  );
  assert.ok(bikeTop > 110, `bike should still reach highway speed (${bikeTop.toFixed(1)})`);

  // Agiler: bei gleicher Geschwindigkeit dreht das Motorrad deutlich stärker ein.
  const turn = (config: VehicleConfig) => {
    let car: VehicleState = { ...createVehicleState(0, 0, 0, 0), vz: 15, speedForward: 15 };
    for (let i = 0; i < 60; i++) {
      car = stepVehicle(car, { throttle: 0.3, steer: 1 }, 1 / 60, config, longWorld);
    }
    return Math.abs(car.yaw);
  };
  assert.ok(
    turn(GTA_MOTOCROSS_CONFIG) > turn(GTA_BMR336I_CONFIG),
    'bike should turn tighter than the E36',
  );

  // Motorrad-Kamera: näher dran, Helm-Kamera sitzt vorne auf Kopfhöhe.
  const bikeChase = getDriveCameraRig('chase', 60, 0, 'bike');
  const carChase = getDriveCameraRig('chase', 60, 0, 'car');
  assert.ok(bikeChase.distance < carChase.distance);
  assert.equal(bikeChase.hideVehicle, false);
  const helmet = getDriveCameraRig('hood', 80, 0, 'bike');
  assert.equal(helmet.hideVehicle, true);
  assert.ok(helmet.forwardOffset < 0.5 && helmet.height > 1.3);
  assert.ok(getDriveCameraRig('far', 60, 0, 'bike').distance < getDriveCameraRig('far', 60, 0, 'car').distance);
});

test('drive camera rigs scale dynamically with speed and drift for all views', () => {
  const slow = getDriveCameraRig('chase', 0, 0);
  const fast = getDriveCameraRig('chase', 160, 0.8);
  assert.ok(fast.distance > slow.distance + 2, 'chase cam pulls back with speed and drift');
  assert.ok(fast.fov > slow.fov);
  assert.equal(slow.hideVehicle, false);

  const far = getDriveCameraRig('far', 60, 0);
  const chase = getDriveCameraRig('chase', 60, 0);
  assert.ok(far.distance > chase.distance);
  assert.ok(far.damping < chase.damping, 'far cam follows softer than chase cam');

  const hood = getDriveCameraRig('hood', 100, 0.5);
  assert.equal(hood.hideVehicle, true);
  assert.ok(hood.forwardOffset > 0.5 && hood.height > 0.8);
  assert.ok(hood.distance === 0);
  assert.ok(getDriveCameraRig('hood', 200, 0).fov > getDriveCameraRig('hood', 0, 0).fov);
});
