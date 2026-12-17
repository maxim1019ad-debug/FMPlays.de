import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GTA_BLOCK_BOUNDS,
  GTA_CITY_ROAD_MAX_Z,
  GTA_COLLIDERS,
  GTA_PARKING_BAYS,
  GTA_PROPS,
  GTA_ROAD_HALF_WIDTH,
  GTA_ROAD_X,
  GTA_ROAD_Z,
  GTA_TEST_VEHICLE_SPAWN,
  collidesAtGta,
  getGtaGroundHeight,
  getGtaParkingBayRect,
  isInGtaParkingBay,
} from '../data/gtaFm';
import {
  GTA_TRAFFIC_ROUTES,
  GTA_TRAFFIC_SEEDS,
  GTA_TRAFFIC_STOP_DISTANCE,
  createGtaTrafficCars,
  getGtaTrafficColliders,
  stepGtaTraffic,
  type GtaTrafficRoute,
} from './gtaTraffic.ts';

test('traffic routes stay on the Neon Bay road network and respect lanes', () => {
  assert.equal(GTA_TRAFFIC_ROUTES.length, 6);
  assert.equal(createGtaTrafficCars().length, GTA_TRAFFIC_SEEDS.length);
  assert.equal(createGtaTrafficCars(4).length, 4);
  assert.equal(createGtaTrafficCars(0).length, 0);
  assert.equal(createGtaTrafficCars(99).length, GTA_TRAFFIC_SEEDS.length);

  // Die Innenringe befahren die Straßen x = 0 und z = 0 in beide Richtungen.
  const innerRoutes = GTA_TRAFFIC_ROUTES.filter((route) => route.id.startsWith('inner-'));
  assert.equal(innerRoutes.length, 4);
  const usesStreet = (route: GtaTrafficRoute, axis: 'x' | 'z', coord: number) =>
    route.waypoints.some((point, index) => {
      const next = route.waypoints[(index + 1) % route.waypoints.length];
      const fixed = axis === 'x' ? point.x : point.z;
      const edgeFixed = axis === 'x' ? next.x : next.z;
      return Math.abs(fixed - edgeFixed) < 1e-6 && Math.abs(fixed - coord) <= GTA_ROAD_HALF_WIDTH;
    });
  for (const route of innerRoutes) {
    assert.equal(usesStreet(route, 'x', 0), true, `${route.id} fährt auf der Straße x=0`);
    assert.equal(usesStreet(route, 'z', 0), true, `${route.id} fährt auf der Straße z=0`);
  }
  for (const count of [6, 9, 12]) {
    const routes = new Set(createGtaTrafficCars(count).map((car) => car.routeIndex));
    assert.equal(routes.size, 6, `${count} Autos decken alle sechs Ringe ab`);
  }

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
      // Rechte Fahrspur: exakt 2 m neben der Straßenmitte.
      const onLaneCenter = (value: number, lines: readonly number[]) =>
        lines.some((line) => Math.abs(Math.abs(value - line) - 2) < 1e-6);
      if (Math.abs(a.x - b.x) < 1e-6) {
        assert.equal(onLaneCenter(a.x, GTA_ROAD_X), true, `${route.id} edge ${i} not 2 m beside road x`);
      } else {
        assert.equal(onLaneCenter(a.z, GTA_ROAD_Z), true, `${route.id} edge ${i} not 2 m beside road z`);
      }
    }
  }
});

test('parking bays keep every traffic lane on x=0 and z=0 free', () => {
  // Jedes parkende Auto steht vollständig in einer Parkbucht außerhalb der Fahrbahn.
  const parkedCars = GTA_PROPS.filter((prop) => prop.kind === 'car');
  assert.ok(parkedCars.length >= 9);
  for (const car of parkedCars) {
    const collider = GTA_COLLIDERS.find((entry) => entry.id === car.id);
    assert.ok(collider, `${car.id} has a collider`);
    const bay = GTA_PARKING_BAYS.find((entry) => {
      const rect = getGtaParkingBayRect(entry);
      return (
        collider.minX >= rect.minX - 1e-6 &&
        collider.maxX <= rect.maxX + 1e-6 &&
        collider.minZ >= rect.minZ - 1e-6 &&
        collider.maxZ <= rect.maxZ + 1e-6
      );
    });
    assert.ok(bay, `${car.id} must be fully inside a parking bay`);
    assert.equal(bay!.roadCoord, 0, 'parking bays sit on x=0 or z=0');
    assert.equal(getGtaGroundHeight(car.x, car.z), 0.02, `${car.id} stands on asphalt`);
  }
  // Parkbuchten beginnen erst am Fahrbahnrand (4,2 m), die Spuren (2 m) bleiben frei.
  for (const bay of GTA_PARKING_BAYS) {
    const rect = getGtaParkingBayRect(bay);
    const nearEdge =
      bay.orientation === 'vertical'
        ? Math.min(Math.abs(rect.minX), Math.abs(rect.maxX))
        : Math.min(Math.abs(rect.minZ), Math.abs(rect.maxZ));
    assert.ok(nearEdge >= GTA_ROAD_HALF_WIDTH - 1e-6, `${bay.id} must start at the road edge`);
    assert.equal(
      getGtaGroundHeight((rect.minX + rect.maxX) / 2, (rect.minZ + rect.maxZ) / 2),
      0.02,
    );
  }
  // Das Gratis-Auto steht in einer Parkbucht, nicht auf der Fahrspur.
  assert.equal(isInGtaParkingBay(GTA_TEST_VEHICLE_SPAWN.x, GTA_TEST_VEHICLE_SPAWN.z), true);
  // Jede Spur entlang aller Ringe ist für Verkehrsautos (Radius 1 m) frei.
  for (const route of GTA_TRAFFIC_ROUTES) {
    for (let i = 0; i < route.waypoints.length; i++) {
      const a = route.waypoints[i];
      const b = route.waypoints[(i + 1) % route.waypoints.length];
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = a.x + (b.x - a.x) * t;
        const z = a.z + (b.z - a.z) * t;
        assert.equal(
          collidesAtGta(x, z, GTA_COLLIDERS, 1.0),
          false,
          `${route.id} lane blocked at ${x.toFixed(1)},${z.toFixed(1)}`,
        );
      }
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

  // Gefahrene Strecke je Auto messen (die Innenringe sind nur ~300 m lang,
  // nach 120 s kann ein Auto wieder nahe am Startpunkt sein).
  const travelled = cars.map(() => 0);
  const previous = cars.map((car) => ({ x: car.x, z: car.z }));
  const dt = 1 / 30;
  for (let i = 0; i < 30 * 120; i++) {
    cars = stepGtaTraffic(cars, dt);
    cars.forEach((car, index) => {
      travelled[index] += Math.hypot(car.x - previous[index].x, car.z - previous[index].z);
      previous[index] = { x: car.x, z: car.z };
    });
  }
  cars.forEach((car, index) => {
    assert.ok(
      travelled[index] > 300,
      `${car.id} should keep driving around its ring (drove ${travelled[index].toFixed(1)} m)`,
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
