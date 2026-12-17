import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GTA_BARRIERS,
  GTA_BLOCK_BOUNDS,
  GTA_CAMERA_MODES,
  GTA_CITY_ROAD_MAX_Z,
  GTA_COLLIDERS,
  GTA_CONNECTORS,
  GTA_DRIFT_YARD,
  GTA_PHYSICS_WORLD,
  GTA_RADIO_STATIONS,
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
  createGtaTrackState,
  createInitialGtaPlayerState,
  createInitialGtaProgress,
  createInitialGtaTestVehicleState,
  formatGtaLapTime,
  getGtaGraphicsProfile,
  getGtaGroundHeight,
  getGtaTestVehicleCollider,
  getGtaVehicleSpec,
  getNearestGtaSpot,
  interactWithGtaSpot,
  isNearGtaTestVehicle,
  normalizeGtaCameraMode,
  normalizeGtaProgress,
  normalizeGtaVehicleId,
  resolveGtaQualityTier,
  stepGtaPlayer,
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
  assert.equal(low.rain, false);
  assert.equal(low.skylineDensity, 0);
  assert.equal(normal.shadows, true);
  assert.equal(normal.bloom, false);
  assert.equal(normal.pixelRatioCap > low.pixelRatioCap, true);
  assert.equal(high.bloom, true);
  assert.equal(high.rain, true);
  assert.ok(high.bloomStrength > 0);
  assert.equal(high.shadowMapSize > normal.shadowMapSize, true);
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

test('vehicle catalog offers E36-class BMR and Tesla-style EV with distinct sound and physics', () => {
  assert.equal(GTA_VEHICLES.length, 2);
  const bmr = getGtaVehicleSpec('bmr336i');
  const tesla = getGtaVehicleSpec('tesla');
  assert.equal(bmr.name, 'BMR 336i');
  assert.equal(bmr.soundProfile, 'inline6');
  assert.equal(bmr.modelKey, 'player');
  assert.equal(tesla.soundProfile, 'electric');
  assert.equal(tesla.modelKey, 'player-tesla');
  assert.match(tesla.modelLabel, /Tesla/i);
  assert.match(bmr.modelLabel, /E36/i);
  assert.ok(tesla.config.engineAcceleration > bmr.config.engineAcceleration);
  assert.ok(tesla.config.lateralGrip > bmr.config.lateralGrip);
  assert.ok((tesla.config.engineBraking ?? 0) > (bmr.config.engineBraking ?? 0));
  assert.equal(normalizeGtaVehicleId('tesla'), 'tesla');
  assert.equal(normalizeGtaVehicleId('bmr336i'), 'bmr336i');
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
