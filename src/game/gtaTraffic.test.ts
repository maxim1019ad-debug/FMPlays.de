import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GTA_BLOCK_BOUNDS,
  GTA_CITY_ROAD_MAX_Z,
  GTA_COLLIDERS,
  GTA_ROAD_HALF_WIDTH,
  GTA_ROAD_X,
  GTA_ROAD_Z,
  collidesAtGta,
} from '../data/gtaFm';
import {
  GTA_TRAFFIC_ROUTES,
  GTA_TRAFFIC_SEEDS,
  GTA_TRAFFIC_STOP_DISTANCE,
  createGtaTrafficCars,
  getGtaTrafficColliders,
  stepGtaTraffic,
} from './gtaTraffic.ts';

test('traffic routes stay on the Neon Bay road network and respect lanes', () => {
  assert.equal(GTA_TRAFFIC_ROUTES.length, 2);
  assert.equal(createGtaTrafficCars().length, GTA_TRAFFIC_SEEDS.length);
  assert.equal(createGtaTrafficCars(4).length, 4);
  assert.equal(createGtaTrafficCars(0).length, 0);
  assert.equal(createGtaTrafficCars(99).length, GTA_TRAFFIC_SEEDS.length);

  const onRoad = (x: number, z: number) => {
    const nearHorizontal = GTA_ROAD_Z.some((rz) => Math.abs(z - rz) <= GTA_ROAD_HALF_WIDTH);
    const nearVertical =
      z <= GTA_CITY_ROAD_MAX_Z + GTA_ROAD_HALF_WIDTH &&
      GTA_ROAD_X.some((rx) => Math.abs(x - rx) <= GTA_ROAD_HALF_WIDTH);
    return nearHorizontal || nearVertical;
  };

  for (const route of GTA_TRAFFIC_ROUTES) {
    assert.ok(route.waypoints.length >= 4);
    for (const point of route.waypoints) {
      assert.equal(onRoad(point.x, point.z), true, `${route.id} waypoint ${point.x},${point.z} off road`);
    }
    // Jede Kante verläuft achsparallel auf einer Straße (Spur 2 m neben der Mitte).
    for (let i = 0; i < route.waypoints.length; i++) {
      const a = route.waypoints[i];
      const b = route.waypoints[(i + 1) % route.waypoints.length];
      const axisAligned = Math.abs(a.x - b.x) < 1e-6 || Math.abs(a.z - b.z) < 1e-6;
      assert.equal(axisAligned, true, `${route.id} edge ${i} is not axis aligned`);
      assert.ok(Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > 20, 'edges are long straight roads');
    }
  }
});

test('traffic cars spawn on free lanes, keep moving and stay inside the city bounds', () => {
  let cars = createGtaTrafficCars();
  // Startaufstellung: keine zwei Autos überlappen, keiner steht in einem Kollider.
  for (const car of cars) {
    assert.equal(collidesAtGta(car.x, car.z, GTA_COLLIDERS, 1.0), false, `${car.id} spawn blocked`);
    for (const other of cars) {
      if (other.id === car.id) continue;
      assert.ok(Math.hypot(car.x - other.x, car.z - other.z) > 5, `${car.id} overlaps ${other.id}`);
    }
  }

  const startPositions = cars.map((car) => ({ x: car.x, z: car.z }));
  const dt = 1 / 30;
  for (let i = 0; i < 30 * 120; i++) {
    cars = stepGtaTraffic(cars, dt);
  }
  cars.forEach((car, index) => {
    assert.ok(
      Math.hypot(car.x - startPositions[index].x, car.z - startPositions[index].z) > 30,
      `${car.id} should have driven around the ring`,
    );
    assert.ok(car.x >= GTA_BLOCK_BOUNDS.minX && car.x <= GTA_BLOCK_BOUNDS.maxX);
    assert.ok(car.z >= GTA_BLOCK_BOUNDS.minZ && car.z <= GTA_BLOCK_BOUNDS.maxZ);
    assert.ok(car.speed > 0.5, `${car.id} should keep moving on a free ring`);
    // Auf der Fahrbahn bleiben (nicht auf den Gehweg oder in Gebäude fahren).
    assert.equal(collidesAtGta(car.x, car.z, GTA_COLLIDERS, 0.9), false, `${car.id} left the road`);
  });
});

test('traffic brakes behind the player and never drives through obstacles', () => {
  let cars = createGtaTrafficCars();
  const car = cars[0];
  // Hindernis 14 m vor dem Auto auf der eigenen Spur platzieren.
  const fx = Math.sin(car.yaw);
  const fz = Math.cos(car.yaw);
  const obstacle = { x: car.x + fx * 14, z: car.z + fz * 14, radius: 1.3 };

  let stoppedDistance = Infinity;
  for (let i = 0; i < 30 * 15; i++) {
    cars = stepGtaTraffic(cars, 1 / 30, [obstacle]);
    const moved = cars[0];
    const distance = Math.hypot(obstacle.x - moved.x, obstacle.z - moved.z);
    stoppedDistance = Math.min(stoppedDistance, distance);
  }
  assert.equal(cars[0].blocked, true);
  assert.ok(cars[0].speed < 0.5, `traffic should stop behind obstacle, speed=${cars[0].speed}`);
  assert.ok(
    stoppedDistance >= GTA_TRAFFIC_STOP_DISTANCE + 1.3 - 0.5,
    `traffic must keep a safety gap, got ${stoppedDistance}`,
  );

  // Seitenabstand: ein Hindernis auf der Gegenfahrbahn wird ignoriert.
  let sideCars = createGtaTrafficCars();
  const sideCar = sideCars[0];
  const sideObstacle = {
    x: sideCar.x - Math.cos(sideCar.yaw) * 4,
    z: sideCar.z + Math.sin(sideCar.yaw) * 4,
    radius: 1.3,
  };
  for (let i = 0; i < 60; i++) {
    sideCars = stepGtaTraffic(sideCars, 1 / 30, [sideObstacle]);
  }
  assert.ok(sideCars[0].speed > 4, 'opposite lane obstacle should not block traffic');

  // Kollider passen zur Ausrichtung.
  const colliders = getGtaTrafficColliders(cars);
  assert.equal(colliders.length, cars.length);
  for (const collider of colliders) {
    assert.ok(collider.maxX > collider.minX && collider.maxZ > collider.minZ);
    assert.ok(collider.height > 1);
  }
});

test('dt is clamped and steps are pure (input cars stay unchanged)', () => {
  const cars = createGtaTrafficCars(2);
  const snapshot = JSON.stringify(cars);
  const moved = stepGtaTraffic(cars, 5);
  assert.equal(JSON.stringify(cars), snapshot, 'input cars must not be mutated');
  assert.notEqual(moved[0].x, cars[0].x);
  const same = stepGtaTraffic(cars, 0);
  assert.deepEqual(same.map((c) => c.x), cars.map((c) => c.x));
});
