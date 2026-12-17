import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GTA_BARRIERS,
  GTA_BLOCK_BOUNDS,
  GTA_CAMERA_MODES,
  GTA_CITY_ROAD_MAX_Z,
  GTA_COLLIDERS,
  GTA_CONNECTORS,
  GTA_DELIVERY_STOPS,
  GTA_DELIVERY_TIME_LIMIT_SEC,
  GTA_DRIFT_YARD,
  GTA_PARKING_BAY_DEPTH,
  GTA_PARKING_BAYS,
  GTA_PHYSICS_WORLD,
  GTA_PROPS,
  GTA_RACE_CHECKPOINTS,
  GTA_RACE_COUNTDOWN_SEC,
  GTA_RACE_LAPS,
  GTA_RACE_START_GRID,
  GTA_RACE_TOTAL_CHECKPOINTS,
  GTA_RADIO_STATIONS,
  GTA_ROAD_HALF_WIDTH,
  GTA_ROAD_Z,
  GTA_SOUTH_ZONE,
  GTA_SPEEDWAY,
  GTA_SPAWN,
  GTA_SPOTS,
  GTA_TEST_VEHICLE_SPAWN,
  GTA_TRACK_GATES,
  GTA_VEHICLES,
  collidesAtGta,
  computeGtaCameraPosition,
  createGtaDeliveryState,
  createGtaRaceState,
  createGtaTrackState,
  createInitialGtaPlayerState,
  createInitialGtaProgress,
  createInitialGtaTestVehicleState,
  formatGtaDeliveryTime,
  formatGtaLapTime,
  getGtaDeliveryStop,
  getGtaGraphicsProfile,
  getGtaGroundHeight,
  getGtaParkingBayRect,
  getGtaRaceCheckpointGate,
  getGtaTestVehicleCollider,
  getGtaVehicleSpec,
  getNearestGtaSpot,
  interactWithGtaSpot,
  isInGtaParkingBay,
  isNearGtaTestVehicle,
  isPlausibleGtaRaceResult,
  normalizeGtaCameraMode,
  normalizeGtaLeaderboardEntries,
  normalizeGtaProgress,
  normalizeGtaVehicleId,
  resolveGtaQualityTier,
  sortGtaLeaderboardEntries,
  startGtaDelivery,
  startGtaRace,
  stepGtaDelivery,
  stepGtaPlayer,
  stepGtaRace,
  stepGtaTrackLap,
} from '../data/gtaFm';
import { GTA_TEST_CAR_CONFIG, stepVehicle } from './gtaFmPhysics.ts';
import { isGtaFmAdmin } from '../utils/portalLogic';

function baseInput(overrides: Partial<Parameters<typeof stepGtaPlayer>[1]> = {}) {
  return {
    forward: false,
    back: false,
    left: false,
    right: false,
    sprint: false,
    cameraYaw: 0,
    ...overrides,
  };
}

test('GTA FM Etappe 1 spawns on a free street tile and all spots are reachable (not inside colliders)', () => {
  assert.equal(collidesAtGta(GTA_SPAWN.x, GTA_SPAWN.z), false);
  assert.equal(GTA_SPOTS.length, 5);
  for (const spot of GTA_SPOTS) {
    assert.equal(
      collidesAtGta(spot.x, spot.z),
      false,
      `Spot ${spot.id} must not sit inside a collider`,
    );
    assert.equal(getNearestGtaSpot(spot.x, spot.z)?.id, spot.id);
  }
});

test('player walks forward relative to camera, sprints faster and stops smoothly', () => {
  let state = createInitialGtaPlayerState();
  const startZ = state.z;

  for (let i = 0; i < 30; i++) {
    state = stepGtaPlayer(state, baseInput({ forward: true }), 1 / 30);
  }
  assert.ok(state.z < startZ - 2, `Expected player to move toward -Z, got z=${state.z}`);
  assert.equal(state.moving, true);
  assert.equal(state.sprinting, false);

  let walker = createInitialGtaPlayerState();
  let sprinter = createInitialGtaPlayerState();
  for (let i = 0; i < 45; i++) {
    walker = stepGtaPlayer(walker, baseInput({ forward: true }), 1 / 30);
    sprinter = stepGtaPlayer(sprinter, baseInput({ forward: true, sprint: true }), 1 / 30);
  }
  assert.ok(sprinter.z < walker.z - 1.5, 'Shift sprint should cover more distance than walking');
  assert.equal(sprinter.sprinting, true);

  for (let i = 0; i < 60; i++) {
    sprinter = stepGtaPlayer(sprinter, baseInput(), 1 / 30);
  }
  assert.ok(Math.hypot(sprinter.vx, sprinter.vz) < 0.05, 'Player should come to rest without input');
});

test('player collides with buildings and cannot leave the city block bounds', () => {
  let blocked = { ...createInitialGtaPlayerState(), x: -16, z: 9.5, vx: 0, vz: 0 };
  for (let i = 0; i < 60; i++) {
    blocked = stepGtaPlayer(blocked, baseInput({ back: true }), 1 / 30);
  }
  // Building "fm-garage" starts at z = 11 (minus player radius 0.45), so player must stay south of it.
  assert.ok(blocked.z < 10.65, `Expected collision with garage wall, got z=${blocked.z}`);

  let edge = { ...createInitialGtaPlayerState(), x: 0, z: GTA_BLOCK_BOUNDS.maxZ - 1, vx: 0, vz: 0 };
  for (let i = 0; i < 90; i++) {
    edge = stepGtaPlayer(edge, baseInput({ back: true }), 1 / 30);
  }
  assert.ok(edge.z <= GTA_BLOCK_BOUNDS.maxZ - 0.4, `Expected bounds clamp, got z=${edge.z}`);
});

test('GTA FM interactions mark spots visited, start first mission and cycle radio stations', () => {
  let progress = createInitialGtaProgress();
  const garage = GTA_SPOTS.find((s) => s.kind === 'garage')!;
  const mission = GTA_SPOTS.find((s) => s.kind === 'mission')!;
  const radio = GTA_SPOTS.find((s) => s.kind === 'radio')!;

  const first = interactWithGtaSpot(garage, progress);
  assert.equal(first.firstVisit, true);
  assert.deepEqual(first.progress.visitedSpotIds, ['garage']);
  const repeat = interactWithGtaSpot(garage, first.progress);
  assert.equal(repeat.firstVisit, false);
  assert.equal(repeat.progress.visitedSpotIds.length, 1);

  progress = repeat.progress;
  const missionResult = interactWithGtaSpot(mission, progress);
  assert.equal(missionResult.progress.activeMissionId, 'first-contact');

  progress = missionResult.progress;
  const radioResult = interactWithGtaSpot(radio, progress);
  assert.equal(radioResult.progress.radioStationIndex, 1);
  assert.equal(radioResult.radioStation?.id, GTA_RADIO_STATIONS[1].id);
  const radioAgain = interactWithGtaSpot(radio, radioResult.progress);
  assert.equal(radioAgain.progress.radioStationIndex, 2);

  const wrapped = interactWithGtaSpot(radio, { ...radioAgain.progress, radioStationIndex: 2 });
  assert.equal(wrapped.progress.radioStationIndex, 0);

  const normalized = normalizeGtaProgress({
    visitedSpotIds: ['garage', 'garage', 'unknown-spot'],
    activeMissionId: 'first-contact',
    radioStationIndex: 99,
  });
  assert.deepEqual(normalized.visitedSpotIds, ['garage']);
  assert.equal(normalized.radioStationIndex, GTA_RADIO_STATIONS.length - 1);
});

test('GTA FM quality profiles scale effects from low-spec to high cleanly', () => {
  assert.equal(resolveGtaQualityTier('low', false), 'low');
  assert.equal(resolveGtaQualityTier('high', true), 'low');
  assert.equal(resolveGtaQualityTier('medium', false), 'normal');
  assert.equal(resolveGtaQualityTier('high', false), 'high');
  assert.equal(resolveGtaQualityTier('ultra', false), 'high');

  const low = getGtaGraphicsProfile('low', false);
  const normal = getGtaGraphicsProfile('medium', false);
  const high = getGtaGraphicsProfile('high', false);

  assert.equal(low.bloom, false);
  assert.equal(low.shadows, false);
  assert.equal(low.atmosphereParticles, false);
  assert.equal(low.skylineDensity, 0);
  assert.equal(normal.shadows, true);
  assert.equal(normal.bloom, false);
  assert.equal(normal.atmosphereParticles, true);
  assert.equal(normal.pixelRatioCap > low.pixelRatioCap, true);
  assert.equal(high.bloom, true);
  assert.equal(high.atmosphereParticles, true);
  assert.ok(high.bloomStrength > 0);
  assert.equal(high.shadowMapSize > normal.shadowMapSize, true);
  assert.equal(high.environmentIntensity > normal.environmentIntensity, true);
  assert.equal(normal.environmentIntensity > low.environmentIntensity, true);
});

test('GTA FM test vehicle spawns free, is solid on foot and drives on the street', () => {
  const vehicle = createInitialGtaTestVehicleState();
  assert.equal(vehicle.x, GTA_TEST_VEHICLE_SPAWN.x);
  assert.equal(vehicle.z, GTA_TEST_VEHICLE_SPAWN.z);
  assert.equal(vehicle.onGround, true);
  assert.ok(Math.abs(vehicle.y - GTA_PHYSICS_WORLD.groundHeightAt(vehicle.x, vehicle.z)) < 1e-6);
  assert.equal(getGtaGroundHeight(0, 0), 0.02);
  assert.equal(getGtaGroundHeight(8, 12), 0.18);
  assert.equal(getGtaGroundHeight(0, 12), 0.02);

  for (const collider of GTA_PHYSICS_WORLD.colliders) {
    for (const offset of GTA_TEST_CAR_CONFIG.collisionOffsets) {
      const px = vehicle.x + Math.sin(vehicle.yaw) * offset;
      const pz = vehicle.z + Math.cos(vehicle.yaw) * offset;
      const cx = Math.max(collider.minX, Math.min(collider.maxX, px));
      const cz = Math.max(collider.minZ, Math.min(collider.maxZ, pz));
      assert.ok(
        Math.hypot(px - cx, pz - cz) >= GTA_TEST_CAR_CONFIG.collisionRadius - 0.01,
        `Test vehicle spawn overlaps ${collider.id}`,
      );
    }
  }

  assert.equal(collidesAtGta(vehicle.x, vehicle.z), false);
  assert.equal(collidesAtGta(vehicle.x, vehicle.z, [getGtaTestVehicleCollider(vehicle)]), true);
  assert.equal(collidesAtGta(GTA_SPAWN.x, GTA_SPAWN.z, [getGtaTestVehicleCollider(vehicle)]), false);
  assert.equal(isNearGtaTestVehicle(GTA_SPAWN.x, GTA_SPAWN.z, vehicle), false);
  assert.equal(isNearGtaTestVehicle(vehicle.x, vehicle.z + 2.2, vehicle), true);
  assert.equal(isInGtaParkingBay(vehicle.x, vehicle.z), true, 'Gratis-BMR steht in der Parkbucht');

  let driven = vehicle;
  for (let i = 0; i < 90; i++) {
    driven = stepVehicle(driven, { throttle: 1 }, 1 / 60, GTA_TEST_CAR_CONFIG, GTA_PHYSICS_WORLD);
  }
  assert.ok(driven.x < vehicle.x - 5, 'test vehicle should drive west along the street');
  assert.equal(driven.collided, false);
});

test('GTA FM admin gate only accepts verified server admin accounts', () => {
  assert.equal(isGtaFmAdmin(null), false);
  assert.equal(isGtaFmAdmin(undefined), false);
  assert.equal(
    isGtaFmAdmin({ id: 'usr_1', role: 'player', banned: false, signatureValid: true }),
    false,
  );
  assert.equal(
    isGtaFmAdmin({ id: 'usr_2', role: 'streamer', banned: false, signatureValid: true }),
    false,
  );
  assert.equal(
    isGtaFmAdmin({ id: 'usr_3', role: 'admin', banned: false, signatureValid: true }),
    true,
  );
  assert.equal(
    isGtaFmAdmin({ id: 'usr_4', role: 'admin', banned: true, signatureValid: true }),
    false,
  );
  assert.equal(
    isGtaFmAdmin({ id: 'usr_5', role: 'admin', banned: false, signatureValid: false }),
    false,
  );
  assert.equal(
    isGtaFmAdmin({ id: 'usr_6', role: 'admin', banned: false }),
    false,
  );
  assert.equal(
    isGtaFmAdmin({ id: 'local_deadbeef', role: 'admin', banned: false, signatureValid: true }),
    false,
  );
});

test('third-person camera orbits behind the player target at fixed distance', () => {
  const target = { x: 4, y: 1.7, z: 8 };
  const cam = computeGtaCameraPosition(target, 0, 0.3, 7);
  assert.ok(cam.z > target.z, 'Camera with yaw 0 sits behind (+Z) of the player');
  assert.ok(cam.y > target.y);
  const dx = cam.x - target.x;
  const dz = cam.z - target.z;
  const horizontal = Math.hypot(dx, dz);
  assert.ok(Math.abs(horizontal - Math.cos(0.3) * 7) < 1e-6);
});

test('parking bays on x=0 and z=0 keep the lanes free for NPC traffic', () => {
  assert.ok(GTA_PARKING_BAYS.length >= 9);
  const rects = GTA_PARKING_BAYS.map((bay) => ({ bay, rect: getGtaParkingBayRect(bay) }));
  for (const { bay, rect } of rects) {
    assert.equal(bay.roadCoord, 0, `${bay.id} liegt an der Straße x=0 oder z=0`);
    const nearEdge =
      bay.orientation === 'vertical'
        ? Math.min(Math.abs(rect.minX), Math.abs(rect.maxX))
        : Math.min(Math.abs(rect.minZ), Math.abs(rect.maxZ));
    const farEdge =
      bay.orientation === 'vertical'
        ? Math.max(Math.abs(rect.minX), Math.abs(rect.maxX))
        : Math.max(Math.abs(rect.minZ), Math.abs(rect.maxZ));
    assert.ok(nearEdge >= GTA_ROAD_HALF_WIDTH - 1e-6, `${bay.id} beginnt erst hinter dem Fahrbahnrand`);
    assert.ok(farEdge <= GTA_ROAD_HALF_WIDTH + GTA_PARKING_BAY_DEPTH + 1e-6);
    assert.equal(
      getGtaGroundHeight((rect.minX + rect.maxX) / 2, (rect.minZ + rect.maxZ) / 2),
      0.02,
      `${bay.id} liegt auf Straßenniveau`,
    );
  }
  // Buchten überlappen sich nicht (gemeinsame Kanten sind erlaubt).
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i].rect;
      const b = rects[j].rect;
      const overlapX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
      const overlapZ = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
      assert.equal(overlapX > 1e-6 && overlapZ > 1e-6, false, `${rects[i].bay.id} überlappt ${rects[j].bay.id}`);
    }
  }
  // Jedes parkende Auto steht vollständig in einer Bucht.
  const parkedCars = GTA_PROPS.filter((prop) => prop.kind === 'car');
  assert.equal(parkedCars.length, 9);
  for (const car of parkedCars) {
    const collider = GTA_COLLIDERS.find((entry) => entry.id === car.id);
    assert.ok(collider, `${car.id} hat einen Kollider`);
    const insideBay = rects.some(
      ({ rect }) =>
        collider.minX >= rect.minX - 1e-6 &&
        collider.maxX <= rect.maxX + 1e-6 &&
        collider.minZ >= rect.minZ - 1e-6 &&
        collider.maxZ <= rect.maxZ + 1e-6,
    );
    assert.equal(insideBay, true, `${car.id} muss vollständig in einer Parkbucht stehen`);
  }
  assert.equal(isInGtaParkingBay(GTA_TEST_VEHICLE_SPAWN.x, GTA_TEST_VEHICLE_SPAWN.z), true);
  assert.equal(getGtaGroundHeight(GTA_TEST_VEHICLE_SPAWN.x, GTA_TEST_VEHICLE_SPAWN.z), 0.02);
});

test('south zone adds drift yard, speedway and barriers with free access lanes', () => {
  assert.equal(GTA_BLOCK_BOUNDS.maxZ, GTA_SOUTH_ZONE.maxZ);
  assert.ok(GTA_ROAD_Z.includes(132));
  assert.equal(GTA_CITY_ROAD_MAX_Z, 132);
  assert.equal(GTA_CONNECTORS.length, 2);
  assert.ok(GTA_BARRIERS.some((b) => b.kind === 'tire'));
  assert.ok(GTA_BARRIERS.some((b) => b.kind === 'guardrail'));
  assert.ok(GTA_BARRIERS.some((b) => b.kind === 'concrete'));

  // Bodenhöhen: Drift-Gelände, Speedway und Zufahrten liegen auf Asphalt (0,02 m).
  assert.equal(getGtaGroundHeight(GTA_DRIFT_YARD.minX + 10, GTA_DRIFT_YARD.minZ + 10), 0.02);
  assert.equal(getGtaGroundHeight(GTA_SPEEDWAY.startLine.x, GTA_SPEEDWAY.startLine.z), 0.02);
  assert.equal(getGtaGroundHeight(GTA_SPEEDWAY.outer.minX + 4.2, 168), 0.02);
  assert.equal(getGtaGroundHeight(-40, 140), 0.02, 'Drift-Zufahrt ist Asphalt');
  assert.equal(getGtaGroundHeight(64, 140), 0.02, 'Speedway-Zufahrt ist Asphalt');
  assert.equal(getGtaGroundHeight(30, 138), 0.18, 'Gehweg neben der Südachse bleibt erhöht');

  // Zufahrten sind mittig frei (Reifenwälle/Leitplanken haben Lücken).
  for (const connector of GTA_CONNECTORS) {
    const cx = (connector.minX + connector.maxX) / 2;
    for (let z = 137; z <= 146.5; z += 1.5) {
      assert.equal(
        collidesAtGta(cx, z, GTA_COLLIDERS, 1.0),
        false,
        `Zufahrt ${connector.id} muss bei z=${z} frei sein`,
      );
    }
  }
  // Auf der Strecke selbst ist die Einfahrt (Nordgerade) frei, das Infield blockiert.
  assert.equal(collidesAtGta(64, 148, GTA_COLLIDERS, 1.0), false);
  assert.equal(collidesAtGta(-40, 152, GTA_COLLIDERS, 1.0), false);
  assert.equal(collidesAtGta((GTA_DRIFT_YARD.minX + GTA_DRIFT_YARD.maxX) / 2, 170, GTA_COLLIDERS, 1.0), false);
  assert.equal(collidesAtGta(-60, 147.5), true, 'Reifenwall blockiert');
  assert.equal(collidesAtGta(30, 168), true, 'Infield-Barriere blockiert');
  assert.equal(collidesAtGta(30, 148), false, 'Speedway-Asphalt ist frei');

  // Beide Fahrzeuge passen am Spawn und kollidieren nicht mit der neuen Zone.
  for (const spec of GTA_VEHICLES) {
    for (const collider of GTA_PHYSICS_WORLD.colliders) {
      for (const offset of spec.config.collisionOffsets) {
        const px = GTA_TEST_VEHICLE_SPAWN.x + Math.sin(GTA_TEST_VEHICLE_SPAWN.yaw) * offset;
        const pz = GTA_TEST_VEHICLE_SPAWN.z + Math.cos(GTA_TEST_VEHICLE_SPAWN.yaw) * offset;
        const cx = Math.max(collider.minX, Math.min(collider.maxX, px));
        const cz = Math.max(collider.minZ, Math.min(collider.maxZ, pz));
        assert.ok(
          Math.hypot(px - cx, pz - cz) >= spec.config.collisionRadius - 0.01,
          `${spec.id} spawn overlaps ${collider.id}`,
        );
      }
    }
  }
});

test('vehicle catalog offers E36-class BMR, Tesla-style EV and motocross bike with distinct sound and physics', () => {
  assert.equal(GTA_VEHICLES.length, 3);
  const bmr = getGtaVehicleSpec('bmr336i');
  const tesla = getGtaVehicleSpec('tesla');
  const motocross = getGtaVehicleSpec('motocross');
  assert.equal(bmr.name, 'BMR 336i');
  assert.equal(bmr.soundProfile, 'inline6');
  assert.equal(bmr.modelKey, 'player');
  assert.equal(bmr.kind, 'car');
  assert.equal(tesla.soundProfile, 'electric');
  assert.equal(tesla.modelKey, 'player-tesla');
  assert.equal(tesla.kind, 'car');
  assert.match(tesla.modelLabel, /Tesla/i);
  assert.match(bmr.modelLabel, /E36/i);
  assert.equal(motocross.soundProfile, 'single');
  assert.equal(motocross.modelKey, 'player-motocross');
  assert.equal(motocross.kind, 'bike');
  assert.match(motocross.modelLabel, /Motocross/i);
  assert.ok(motocross.config.mass < bmr.config.mass, 'bike is much lighter than the cars');
  assert.ok(motocross.config.maxForwardSpeed < bmr.config.maxForwardSpeed);
  assert.ok(motocross.config.maxSteeringAngle > bmr.config.maxSteeringAngle);
  assert.ok(tesla.config.engineAcceleration > bmr.config.engineAcceleration);
  assert.ok(tesla.config.lateralGrip > bmr.config.lateralGrip);
  assert.ok((tesla.config.engineBraking ?? 0) > (bmr.config.engineBraking ?? 0));
  assert.equal(normalizeGtaVehicleId('tesla'), 'tesla');
  assert.equal(normalizeGtaVehicleId('bmr336i'), 'bmr336i');
  assert.equal(normalizeGtaVehicleId('motocross'), 'motocross');
  assert.equal(normalizeGtaVehicleId('hack'), 'bmr336i');
  assert.equal(getGtaVehicleSpec('unbekannt').id, 'bmr336i');
  assert.equal(GTA_CAMERA_MODES.length, 3);
  assert.equal(normalizeGtaCameraMode('hood'), 'hood');
  assert.equal(normalizeGtaCameraMode('far'), 'far');
  assert.equal(normalizeGtaCameraMode('quatsch'), 'chase');
});

test('speedway lap logic counts gates in order and remembers the best lap', () => {
  assert.equal(GTA_TRACK_GATES.length, 4);
  let state = createGtaTrackState();
  const passGate = (index: number, time: number, reverse = false) => {
    const gate = GTA_TRACK_GATES[index];
    const dir = reverse ? -1 : 1;
    state = stepGtaTrackLap(
      state,
      { x: gate.x, z: gate.z, vx: gate.dirX * 10 * dir, vz: gate.dirZ * 10 * dir },
      time,
    );
  };

  // Falsche Richtung und falsche Reihenfolge starten keine Runde.
  passGate(0, 1, true);
  assert.equal(state.lapActive, false);
  passGate(1, 1.5);
  assert.equal(state.lapActive, false);
  assert.equal(state.nextGateIndex, 0);

  // Runde 1: Start bei t=2, Ziel bei t=22 (20 s).
  passGate(0, 2);
  assert.equal(state.lapActive, true);
  assert.equal(state.nextGateIndex, 1);
  passGate(1, 6);
  passGate(2, 10);
  passGate(3, 14);
  assert.equal(state.nextGateIndex, 0);
  assert.equal(state.lapCount, 0);
  passGate(0, 22);
  assert.equal(state.lapCount, 1);
  assert.equal(state.lastLapTime, 20);
  assert.equal(state.bestLapTime, 20);
  assert.equal(state.nextGateIndex, 1);

  // Runde 2: schneller (15 s) -> neue Bestzeit.
  passGate(1, 25);
  passGate(2, 28);
  passGate(3, 31);
  passGate(0, 37);
  assert.equal(state.lapCount, 2);
  assert.equal(state.lastLapTime, 15);
  assert.equal(state.bestLapTime, 15);

  // Runde 3: langsamer -> Bestzeit bleibt.
  passGate(1, 42);
  passGate(2, 48);
  passGate(3, 54);
  passGate(0, 60);
  assert.equal(state.lapCount, 3);
  assert.equal(state.bestLapTime, 15);

  assert.equal(formatGtaLapTime(15), '00:15.00');
  assert.equal(formatGtaLapTime(72.345), '01:12.35');
  assert.equal(formatGtaLapTime(null), '--:--.--');
  assert.equal(createGtaTrackState(12.5).bestLapTime, 12.5);
});

test('speedway checkpoint race runs countdown, gates in order and finishes after two laps', () => {
  assert.equal(GTA_RACE_LAPS, 2);
  assert.equal(GTA_RACE_TOTAL_CHECKPOINTS, 8);
  assert.deepEqual(GTA_RACE_CHECKPOINTS, [1, 2, 3, 0, 1, 2, 3, 0]);
  // Startaufstellung liegt frei auf der Nordgeraden vor der Startlinie.
  assert.equal(collidesAtGta(GTA_RACE_START_GRID.x, GTA_RACE_START_GRID.z, GTA_COLLIDERS, 0.6), false);
  assert.equal(getGtaGroundHeight(GTA_RACE_START_GRID.x, GTA_RACE_START_GRID.z), 0.02);

  // Außerhalb eines Rennens passiert nichts.
  const idle = createGtaRaceState();
  assert.equal(idle.phase, 'idle');
  assert.equal(getGtaRaceCheckpointGate(idle), null);
  const idleStep = stepGtaRace(idle, { x: 64, z: 148, vx: 10, vz: 0 }, 0.05);
  assert.equal(idleStep.state.phase, 'idle');
  assert.equal(idleStep.events.checkpointPassed, false);

  let race = startGtaRace('motocross');
  assert.equal(race.phase, 'countdown');
  assert.equal(race.countdown, GTA_RACE_COUNTDOWN_SEC);
  assert.equal(getGtaRaceCheckpointGate(race)?.index, 1);

  // Countdown läuft ab: Ticks 2, 1, 0 (GO).
  const ticks: number[] = [];
  let goEvents = 0;
  for (let i = 0; i < 300 && race.phase === 'countdown'; i++) {
    const res = stepGtaRace(race, { x: GTA_RACE_START_GRID.x, z: GTA_RACE_START_GRID.z, vx: 0, vz: 0 }, 1 / 60);
    race = res.state;
    if (res.events.countdownTick !== null) ticks.push(res.events.countdownTick);
    if (res.events.go) goEvents += 1;
  }
  assert.equal(race.phase, 'racing');
  assert.equal(goEvents, 1);
  assert.deepEqual(ticks, [2, 1, 0]);
  assert.equal(race.elapsed, 0);

  const advance = (seconds: number) => {
    const steps = Math.round(seconds / 0.05);
    for (let i = 0; i < steps; i++) {
      race = stepGtaRace(race, { x: 0, z: 0, vx: 0, vz: 0 }, 0.05).state;
    }
  };
  const passGate = (index: number, reverse = false) => {
    const gate = GTA_TRACK_GATES[index];
    const dir = reverse ? -1 : 1;
    const res = stepGtaRace(
      race,
      { x: gate.x, z: gate.z, vx: gate.dirX * 12 * dir, vz: gate.dirZ * 12 * dir },
      0.05,
    );
    race = res.state;
    return res.events;
  };

  // Falsche Reihenfolge und falsche Richtung zählen nicht.
  assert.equal(passGate(2).checkpointPassed, false);
  assert.equal(passGate(1, true).checkpointPassed, false);
  assert.equal(race.checkpointIndex, 0);

  // Runde 1: K1 → K2 → K3 → Start/Ziel.
  advance(10);
  assert.equal(passGate(1).checkpointPassed, true);
  assert.equal(race.checkpointIndex, 1);
  assert.equal(race.lap, 1);
  advance(8);
  assert.equal(passGate(2).checkpointPassed, true);
  advance(8);
  assert.equal(passGate(3).checkpointPassed, true);
  advance(8);
  const lap1 = passGate(0);
  assert.equal(lap1.checkpointPassed, true);
  assert.equal(lap1.lapCompleted, true);
  assert.equal(lap1.finished, false);
  assert.equal(race.checkpointIndex, 4);
  assert.equal(race.lap, 2);
  assert.ok(race.lastLapTime !== null && race.lastLapTime > 30);
  assert.equal(race.bestLapTime, race.lastLapTime);
  assert.equal(getGtaRaceCheckpointGate(race)?.index, 1);

  // Runde 2: schneller → neue Bestrunde, danach Ziel.
  advance(6);
  passGate(1);
  advance(6);
  passGate(2);
  advance(6);
  passGate(3);
  advance(6);
  const finish = passGate(0);
  assert.equal(finish.finished, true);
  assert.equal(finish.lapCompleted, true);
  assert.equal(race.phase, 'finished');
  assert.equal(race.lap, GTA_RACE_LAPS);
  assert.equal(race.checkpointIndex, GTA_RACE_TOTAL_CHECKPOINTS);
  assert.ok(race.totalTime !== null && race.totalTime > 50);
  assert.ok(race.lastLapTime !== null && race.bestLapTime !== null);
  assert.ok(race.bestLapTime <= race.lastLapTime);
  assert.equal(getGtaRaceCheckpointGate(race), null);

  // Nach dem Ziel bleibt der Zustand stehen.
  const afterFinish = stepGtaRace(race, { x: 64, z: 148, vx: 10, vz: 0 }, 0.05);
  assert.equal(afterFinish.state.phase, 'finished');
  assert.equal(afterFinish.events.checkpointPassed, false);
});

test('race leaderboard validates, sorts and normalizes entries', () => {
  assert.equal(isPlausibleGtaRaceResult({ totalMs: 45_000, bestLapMs: 21_000, laps: 2 }), true);
  assert.equal(isPlausibleGtaRaceResult({ totalMs: 45_000, bestLapMs: null, laps: 2 }), true);
  assert.equal(isPlausibleGtaRaceResult({ totalMs: 5_000, bestLapMs: 2_000, laps: 2 }), false);
  assert.equal(isPlausibleGtaRaceResult({ totalMs: 45_000, bestLapMs: 21_000, laps: 1 }), false);
  assert.equal(isPlausibleGtaRaceResult({ totalMs: 45_000, bestLapMs: 50_000, laps: 2 }), false);
  assert.equal(isPlausibleGtaRaceResult({ totalMs: 45_000.5, bestLapMs: 21_000, laps: 2 }), false);
  assert.equal(isPlausibleGtaRaceResult({ totalMs: 20 * 60 * 1000, bestLapMs: 21_000, laps: 2 }), false);

  const entries = normalizeGtaLeaderboardEntries([
    { id: 'b', username: 'Zoe', vehicleId: 'tesla', totalMs: 48_000, bestLapMs: 23_000, createdAt: 2 },
    { id: 'a', username: 'Max', vehicleId: 'motocross', totalMs: 44_000, bestLapMs: 21_000, createdAt: 3 },
    { id: 'c', username: 'Alt', vehicleId: 'bmr336i', totalMs: 44_000, bestLapMs: null, createdAt: 1 },
    { id: 'bad', username: 'Cheat', vehicleId: 'tesla', totalMs: 100, bestLapMs: null, createdAt: 4 },
    { id: 'bad2', username: 'Cheat2', vehicleId: 'tesla', totalMs: 50_000, bestLapMs: 60_000, createdAt: 5 },
  ]);
  assert.deepEqual(entries.map((entry) => entry.id), ['c', 'a', 'b']);
  assert.equal(entries[1].vehicleId, 'motocross');
  assert.equal(entries[0].bestLapMs, null);
  assert.equal(normalizeGtaLeaderboardEntries('quatsch').length, 0);
  assert.equal(normalizeGtaLeaderboardEntries(null).length, 0);
  assert.equal(sortGtaLeaderboardEntries(entries)[0].id, 'c');
  // Unbekannte Fahrzeug-IDs fallen auf den BMR 336i zurück, Username wird begrenzt.
  const fallback = normalizeGtaLeaderboardEntries([
    { username: '  EinSehrLangerBenutzernameDerGekuerztWird  ', vehicleId: 'ufo', totalMs: 50_000, bestLapMs: 24_000, createdAt: 9 },
  ]);
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].vehicleId, 'bmr336i');
  assert.ok(fallback[0].username.length <= 24);
});

test('delivery mission runs timer, counts stops in order and finishes or fails', () => {
  assert.equal(GTA_DELIVERY_STOPS.length, 3);
  for (const stop of GTA_DELIVERY_STOPS) {
    assert.equal(
      collidesAtGta(stop.x, stop.z, GTA_COLLIDERS, 1.0),
      false,
      `stop ${stop.id} must be reachable by car`,
    );
    assert.equal(getGtaGroundHeight(stop.x, stop.z), 0.02);
  }
  const missionSpot = GTA_SPOTS.find((s) => s.kind === 'mission')!;
  assert.equal(missionSpot.prompt, 'Kurierfahrt annehmen');

  const idle = createGtaDeliveryState();
  assert.equal(idle.phase, 'idle');
  assert.equal(getGtaDeliveryStop(idle), null);
  const idleStep = stepGtaDelivery(idle, { x: GTA_DELIVERY_STOPS[0].x, z: GTA_DELIVERY_STOPS[0].z }, 0.05);
  assert.equal(idleStep.state.phase, 'idle');
  assert.equal(idleStep.events.stopReached, false);

  let state = startGtaDelivery();
  assert.equal(state.phase, 'active');
  assert.equal(state.remaining, GTA_DELIVERY_TIME_LIMIT_SEC);
  assert.equal(getGtaDeliveryStop(state)?.id, GTA_DELIVERY_STOPS[0].id);

  // Am Kontakt-HQ warten: Timer läuft, der erste Stopp zählt noch nicht.
  const nearHq = { x: missionSpot.x, z: missionSpot.z };
  for (let i = 0; i < 20; i++) state = stepGtaDelivery(state, nearHq, 0.05).state;
  assert.equal(state.phase, 'active');
  assert.equal(state.stopIndex, 0);
  assert.ok(Math.abs(state.remaining - (GTA_DELIVERY_TIME_LIMIT_SEC - 1)) < 1e-6);
  assert.ok(state.elapsed > 0.99 && state.elapsed < 1.01);

  // Falscher Stopp (Hafen ausgelassen, direkt zur East Mall) zählt nicht.
  const wrongStop = stepGtaDelivery(state, { x: GTA_DELIVERY_STOPS[1].x, z: GTA_DELIVERY_STOPS[1].z }, 0.05);
  assert.equal(wrongStop.events.stopReached, false);
  state = wrongStop.state;

  const reach = (index: number) => {
    const stop = GTA_DELIVERY_STOPS[index];
    for (let i = 0; i < 10; i++) {
      const res = stepGtaDelivery(state, { x: stop.x, z: stop.z }, 0.05);
      state = res.state;
      if (res.events.stopReached) {
        // Derselbe Radius zählt nicht doppelt.
        const again = stepGtaDelivery(state, { x: stop.x, z: stop.z }, 0.05);
        assert.equal(again.events.stopReached, false, `stop ${stop.id} must only count once`);
        state = again.state;
        return res.events;
      }
    }
    return null;
  };
  const first = reach(0);
  assert.ok(first && first.stopReached && !first.finished);
  assert.equal(state.stopIndex, 1);
  assert.equal(getGtaDeliveryStop(state)?.id, GTA_DELIVERY_STOPS[1].id);
  const second = reach(1);
  assert.ok(second && second.stopReached && !second.finished);
  assert.equal(state.stopIndex, 2);
  const third = reach(2);
  assert.ok(third && third.stopReached && third.finished);
  assert.equal(state.phase, 'finished');
  assert.equal(state.stopIndex, GTA_DELIVERY_STOPS.length);
  assert.ok(state.totalTime !== null && state.totalTime > 0);
  assert.equal(getGtaDeliveryStop(state), null);

  const afterFinish = stepGtaDelivery(state, { x: GTA_DELIVERY_STOPS[2].x, z: GTA_DELIVERY_STOPS[2].z }, 0.05);
  assert.equal(afterFinish.state.phase, 'finished');
  assert.equal(afterFinish.events.stopReached, false);

  // Zeit abgelaufen → failed.
  let failed = startGtaDelivery();
  let failedEvent = false;
  for (let i = 0; i < 40 * 60 && !failedEvent; i++) {
    const res = stepGtaDelivery(failed, nearHq, 0.1);
    failed = res.state;
    failedEvent = res.events.failed;
  }
  assert.equal(failedEvent, true);
  assert.equal(failed.phase, 'failed');
  assert.equal(failed.remaining, 0);
  assert.equal(failed.totalTime, null);
  assert.equal(getGtaDeliveryStop(failed), null);

  assert.equal(formatGtaDeliveryTime(65230), '01:05.23');
  assert.equal(formatGtaDeliveryTime(null), '--:--.--');
});
