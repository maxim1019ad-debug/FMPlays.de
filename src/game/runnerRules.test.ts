import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_RUN_SPEED,
  COIN_SCORE_BONUS,
  DEFAULT_TRACK_CURVE_STRENGTH,
  HOVERBOARD_COOLDOWN_DURATION,
  MAX_RUN_SPEED,
  PLAYER_SLIDE_HEIGHT,
  PLAYER_STAND_HEIGHT,
  RAMP_DEPTH,
  SPEED_RUSH_BASE_SPEED,
  TRAIN_DEPTH,
  TRAIN_TOP_Y,
  checkCoinPickup,
  checkObstacleCollision,
  checkPowerUpPickup,
  computeSupportHeight,
  createInitialRunnerState,
  createObstacleSpec,
  createSeededRng,
  evaluateObstacleHit,
  filterClearedCoins,
  filterClearedObstacles,
  generateTrackWave,
  getPlayerHitbox,
  getTrackCurveAngle,
  getTrackCurveOffsetX,
  isPlayerActivelySliding,
  laneToX,
  shiftLane,
  stepObstacleZ,
  stepRunnerPhysics,
  triggerJump,
  triggerSlide,
  tryShiftLaneWithStumble,
  type RunnerPhysicsState,
} from './runnerRules';

test('lane switching clamps within -1, 0, +1 and maps cleanly to X', () => {
  assert.equal(shiftLane(0, -1), -1);
  assert.equal(shiftLane(-1, -1), -1);
  assert.equal(shiftLane(0, 1), 1);
  assert.equal(shiftLane(1, 1), 1);
  assert.equal(laneToX(0), 0);
  assert.equal(laneToX(-1), -2.8);
  assert.equal(laneToX(1), 2.8);
});

test('smooth lane transition interpolates X toward target lane', () => {
  const initial = createInitialRunnerState();
  const moved = { ...initial, targetLane: 1 as const };
  const stepped = stepRunnerPhysics(moved, 0.03);
  assert.ok(stepped.x > 0 && stepped.x < laneToX(1), `Expected smooth lerp X, got ${stepped.x}`);

  let settled = stepped;
  for (let i = 0; i < 20; i++) {
    settled = stepRunnerPhysics(settled, 0.03);
  }
  assert.equal(settled.x, laneToX(1));
});

test('track curve math bends gently to the left ahead of player and stays 0 at z >= 0', () => {
  assert.equal(getTrackCurveOffsetX(0), 0);
  assert.equal(getTrackCurveOffsetX(5), 0);
  assert.equal(getTrackCurveAngle(0), 0);

  const off50 = getTrackCurveOffsetX(-50, DEFAULT_TRACK_CURVE_STRENGTH);
  const off120 = getTrackCurveOffsetX(-120, DEFAULT_TRACK_CURVE_STRENGTH);
  assert.ok(off50 < 0, `Expected negative X offset (left bend) at z=-50, got ${off50}`);
  assert.ok(off120 < off50, 'Curve should deepen smoothly with distance');

  const ang50 = getTrackCurveAngle(-50, DEFAULT_TRACK_CURVE_STRENGTH);
  const ang120 = getTrackCurveAngle(-120, DEFAULT_TRACK_CURVE_STRENGTH);
  assert.ok(ang50 > 0 && ang120 > ang50, 'Curve yaw angle should increase smoothly');
});

test('jump physics ascends, peaks, and lands back on y = 0', () => {
  let state = createInitialRunnerState();
  state = triggerJump(state);

  let maxY = 0;
  for (let i = 0; i < 60; i++) {
    state = stepRunnerPhysics(state, 1 / 60);
    if (state.y > maxY) maxY = state.y;
  }

  assert.ok(maxY > 2.2, `Expected crisp jump peak > 2.2m, got ${maxY}`);
  assert.equal(state.y, 0);
  assert.equal(state.grounded, true);
});

test('runner climbs ramp onto train roof, rolls/slides on roof, jumps off roof, and falls when train ends', () => {
  const ramp = createObstacleSpec(1, 'ramp', 0, RAMP_DEPTH * 0.1, 0);
  const train = createObstacleSpec(2, 'train', 0, -TRAIN_DEPTH * 0.35, 0);

  const midRamp = createInitialRunnerState();
  const rampSupport = computeSupportHeight(midRamp, [ramp, train]);
  assert.ok(rampSupport > 0.5 && rampSupport <= TRAIN_TOP_Y, `Expected positive ramp height, got ${rampSupport}`);

  const onRoof: RunnerPhysicsState = {
    ...createInitialRunnerState(),
    y: TRAIN_TOP_Y,
    vy: 0,
    grounded: true,
  };
  assert.equal(computeSupportHeight(onRoof, [train]), TRAIN_TOP_Y);
  assert.equal(evaluateObstacleHit(onRoof, train), 'none');

  // Rolling on train roof (y == TRAIN_TOP_Y and grounded) MUST activate slide hitbox!
  const roofSliding = triggerSlide(onRoof);
  assert.equal(isPlayerActivelySliding(roofSliding), true);
  const roofHitbox = getPlayerHitbox(roofSliding);
  assert.ok(
    Math.abs(roofHitbox.maxY - roofHitbox.minY - PLAYER_SLIDE_HEIGHT) < 1e-6 &&
      roofHitbox.maxY < TRAIN_TOP_Y + PLAYER_STAND_HEIGHT,
  );

  // Elevated roof high-barrier clears cleanly when sliding on roof, hits when standing
  const roofHighBarrier = createObstacleSpec(
    3,
    'barrier-high',
    0,
    0,
    0,
    undefined,
    true,
    true,
    0,
    1,
    TRAIN_TOP_Y + 1.05,
  );
  assert.equal(checkObstacleCollision(onRoof, roofHighBarrier), true);
  assert.equal(checkObstacleCollision(roofSliding, roofHighBarrier), false);

  // Jumping from train roof launches higher than TRAIN_TOP_Y
  let jumpedFromRoof = triggerJump(onRoof);
  jumpedFromRoof = stepRunnerPhysics(jumpedFromRoof, 0.05, { supportY: TRAIN_TOP_Y });
  assert.ok(jumpedFromRoof.y > TRAIN_TOP_Y, 'Should jump cleanly upward from train roof');

  // Falling off train end (supportY drops back to 0) triggers gravity descent
  let fallen = onRoof;
  for (let i = 0; i < 40; i++) {
    fallen = stepRunnerPhysics(fallen, 0.05, { supportY: 0 });
  }
  assert.equal(fallen.y, 0);
  assert.equal(fallen.grounded, true);
});

test('speed-rush mode starts faster and ramps higher than classic mode', () => {
  let classic = createInitialRunnerState(BASE_RUN_SPEED);
  let rush = createInitialRunnerState(SPEED_RUSH_BASE_SPEED);
  assert.ok(rush.speed > classic.speed);

  for (let i = 0; i < 60; i++) {
    classic = stepRunnerPhysics(classic, 0.05, { modeId: 'classic' });
    rush = stepRunnerPhysics(rush, 0.05, { modeId: 'speed-rush' });
  }
  assert.ok(rush.speed > classic.speed + 5, `Expected speed-rush (${rush.speed}) > classic (${classic.speed})`);
});

test('speed limit and turboActive option control runner speed accurately', () => {
  let capped = createInitialRunnerState(16);
  for (let i = 0; i < 240; i++) {
    capped = stepRunnerPhysics(capped, 0.05, { maxSpeedLimit: 20 });
  }
  assert.ok(capped.speed <= 20.01, `Expected speed capped at 20, got ${capped.speed}`);

  let normal = createInitialRunnerState(16);
  let turbo = createInitialRunnerState(16);
  for (let i = 0; i < 60; i++) {
    normal = stepRunnerPhysics(normal, 0.05, { turboActive: false });
    turbo = stepRunnerPhysics(turbo, 0.05, { turboActive: true });
  }
  assert.ok(turbo.speed > normal.speed, 'Turbo live event should raise target speed');
});

test('training sandbox options control fixed speed, gravity and jump multiplier', () => {
  let trainingFast = createInitialRunnerState(20);
  for (let i = 0; i < 80; i++) {
    trainingFast = stepRunnerPhysics(trainingFast, 0.05, {
      modeId: 'training',
      fixedSpeed: 40,
    });
  }
  assert.ok(trainingFast.speed > 39.5, `Expected training fixed speed near 40, got ${trainingFast.speed}`);

  let lowGravity = triggerJump(createInitialRunnerState());
  let highGravity = triggerJump(createInitialRunnerState());
  lowGravity = stepRunnerPhysics(lowGravity, 0.05, { gravity: 12 });
  highGravity = stepRunnerPhysics(highGravity, 0.05, { gravity: 70 });
  assert.ok(lowGravity.y > highGravity.y, 'Lower gravity should reach a higher jump arc');

  let normalJump = triggerJump(createInitialRunnerState());
  let boostedJump = triggerJump(createInitialRunnerState());
  normalJump = stepRunnerPhysics(normalJump, 0.05, { jumpMultiplier: 1 });
  boostedJump = stepRunnerPhysics(boostedJump, 0.05, { jumpMultiplier: 1.8 });
  assert.ok(boostedJump.vy > normalJump.vy, 'Jump multiplier should increase launch velocity');
});

test('hoverboard cooldown timer and jetpack variants count down properly', () => {
  let state: RunnerPhysicsState = {
    ...createInitialRunnerState(),
    hoverboardCooldownTimer: HOVERBOARD_COOLDOWN_DURATION,
    jetpackTimer: 12,
    jetpackVariant: 'long',
    jetpackMaxTimer: 12,
  };
  for (let i = 0; i < 20; i++) {
    state = stepRunnerPhysics(state, 0.05);
  }
  assert.ok(state.hoverboardCooldownTimer < HOVERBOARD_COOLDOWN_DURATION);
  assert.ok(state.jetpackTimer < 12 && state.jetpackVariant === 'long');
});

test('runner survives first seconds without input and ramps speed smoothly', () => {
  let state = createInitialRunnerState();
  assert.equal(state.speed, BASE_RUN_SPEED);

  for (let i = 0; i < 120; i++) {
    state = stepRunnerPhysics(state, 1 / 60);
  }

  assert.ok(state.distance > 30);
  assert.ok(state.score > 300);
  assert.ok(state.speed > BASE_RUN_SPEED);
  assert.ok(state.speed <= MAX_RUN_SPEED);
});

test('ice-rail triggers non-fatal ice-boost and barriers evaluate crash/vault/launch accurately', () => {
  const standing = createInitialRunnerState();
  const lowBarrier = createObstacleSpec(1, 'barrier-low', 0, 0);
  const highBarrier = createObstacleSpec(2, 'barrier-high', 0, 0);
  const launchBarrier = createObstacleSpec(3, 'barrier-launch', 0, 0);
  const train = createObstacleSpec(4, 'train', 0, 0);
  const iceRail = createObstacleSpec(5, 'ice-rail', 0, 0);

  assert.equal(evaluateObstacleHit(standing, iceRail), 'ice-boost');
  assert.equal(checkObstacleCollision(standing, iceRail), false);

  assert.equal(checkObstacleCollision(standing, lowBarrier), true);
  assert.equal(checkObstacleCollision(standing, highBarrier), true);
  assert.equal(checkObstacleCollision(standing, train), true);

  assert.equal(evaluateObstacleHit(standing, launchBarrier), 'launch-air');

  const vaultEdge = { ...standing, y: 0.72, vy: -1.0, grounded: false };
  assert.equal(evaluateObstacleHit(vaultEdge, lowBarrier), 'vault-air');

  const jumpingHigh = { ...standing, y: 1.5, grounded: false };
  assert.equal(checkObstacleCollision(jumpingHigh, lowBarrier), false);
  assert.equal(checkObstacleCollision(jumpingHigh, train), true);

  const sliding = triggerSlide(standing);
  assert.equal(checkObstacleCollision(sliding, highBarrier), false);
  assert.equal(checkObstacleCollision(sliding, lowBarrier), true);
});

test('wall and side-swipe stumbles tire player first, then second stumble catches player', () => {
  const leftLane = { ...createInitialRunnerState(), targetLane: -1 as const, x: laneToX(-1) };

  const firstHit = tryShiftLaneWithStumble(leftLane, -1, []);
  assert.equal(firstHit.kind, 'wall-stumble');
  assert.ok(firstHit.state.stumbleTimer > 0);

  const noGrace = { ...firstHit.state, stumbleGraceTimer: 0 };
  const secondHit = tryShiftLaneWithStumble(noGrace, -1, []);
  assert.equal(secondHit.kind, 'caught');

  const center = createInitialRunnerState();
  const sideTrain = createObstacleSpec(9, 'train', 1, 0, 0);
  const sideHit = tryShiftLaneWithStumble(center, 1, [sideTrain]);
  assert.equal(sideHit.kind, 'side-stumble');
  assert.equal(sideHit.state.targetLane, 0);
});

test('coin, mystery-box, and power-up pickups detect proximity cleanly including roof coins', () => {
  const state = createInitialRunnerState();
  const coin = { id: 10, lane: 0 as const, y: 0.85, z: 0.1, collected: false };
  assert.equal(checkCoinPickup(state, coin), true);
  assert.equal(checkCoinPickup(state, { ...coin, collected: true }), false);
  assert.equal(checkCoinPickup(state, { ...coin, lane: 1 as const }), false);
  assert.equal(COIN_SCORE_BONUS, 25);

  const roofState = { ...state, y: TRAIN_TOP_Y };
  const roofCoin = { id: 20, lane: 0 as const, y: TRAIN_TOP_Y + 0.65, z: 0, collected: false, speedOffset: 9 };
  assert.equal(checkCoinPickup(roofState, roofCoin), true);

  const mysteryBox = { id: 14, kind: 'mystery-box' as const, lane: 0 as const, y: 0.9, z: 0.2, collected: false };
  assert.equal(checkPowerUpPickup(state, mysteryBox), true);

  const jetpackShort = { id: 11, kind: 'jetpack-short' as const, lane: 0 as const, y: 1.0, z: 0.2, collected: false };
  const jetpackLong = { id: 13, kind: 'jetpack-long' as const, lane: 0 as const, y: 1.0, z: 0.2, collected: false };
  assert.equal(checkPowerUpPickup(state, jetpackShort), true);
  assert.equal(checkPowerUpPickup(state, jetpackLong), true);
  assert.equal(checkPowerUpPickup(state, { ...jetpackShort, lane: -1 as const }), false);

  const keyPickup = { id: 12, kind: 'key' as const, lane: 0 as const, y: 1.0, z: 0.2, collected: false };
  assert.equal(checkPowerUpPickup(state, keyPickup), true);
});

test('moving trains drive faster toward player than static obstacles', () => {
  const parkedTrain = createObstacleSpec(1, 'train', 0, -50, 0);
  const movingTrain = createObstacleSpec(2, 'train', 1, -50, 11);

  const zParked = stepObstacleZ(parkedTrain, 16, 0.05);
  const zMoving = stepObstacleZ(movingTrain, 16, 0.05);

  assert.ok(zMoving > zParked, 'Driving train should close distance faster than parked train');
});

test('reviveShieldTimer grants temporary crash immunity and shockwave clearing removes full train sets', () => {
  const shielded = { ...createInitialRunnerState(), reviveShieldTimer: 2.2 };
  const frontTrain = createObstacleSpec(101, 'train', 0, 0, 0, 77);
  const trailingTrainInSameSet = createObstacleSpec(102, 'train', 0, -68, 0, 77);
  const barrierInZone = createObstacleSpec(103, 'barrier-low', -1, -20);
  const distantTrain = createObstacleSpec(104, 'train', 1, -95, 0, 88);

  assert.equal(evaluateObstacleHit(shielded, frontTrain), 'none');
  assert.equal(evaluateObstacleHit(shielded, barrierInZone), 'none');

  const stepped = stepRunnerPhysics(shielded, 0.05);
  assert.ok(stepped.reviveShieldTimer < 2.2 && stepped.reviveShieldTimer > 2.1);

  const { kept, removedIds } = filterClearedObstacles(
    [frontTrain, trailingTrainInSameSet, barrierInZone, distantTrain],
    -54,
    16,
  );
  assert.equal(removedIds.has(101), true);
  assert.equal(removedIds.has(102), true);
  assert.equal(removedIds.has(103), true);
  assert.equal(removedIds.has(104), false);
  assert.deepEqual(
    kept.map((o) => o.id),
    [104],
  );

  const coinClear = filterClearedCoins([
    { id: 1, lane: 0, y: 0.85, z: -10, collected: false },
    { id: 2, lane: 0, y: 0.85, z: -60, collected: false },
  ]);
  assert.equal(coinClear.removedIds.has(1), true);
  assert.equal(coinClear.kept.map((c) => c.id).join(','), '2');
});

test('generateTrackWave spawns trains with roof coins, winter ice-rails, and keeps no-coin magnet-free', () => {
  const rngA = createSeededRng(12345);
  const rngB = createSeededRng(12345);

  const waveA = generateTrackWave(-48, 0, 1, rngA, { mode: 'classic', isWinterMap: true });
  const waveB = generateTrackWave(-48, 0, 1, rngB, { mode: 'classic', isWinterMap: true });
  assert.deepEqual(waveA.obstacles, waveB.obstacles);

  assert.ok(
    waveA.obstacles.some((o) => o.kind === 'train' && o.speedOffset > 0),
    'Opening wave should showcase a moving train',
  );

  let sawShort = false;
  let sawLong = false;
  let sawRoofCoin = false;
  let sawIceRail = false;

  for (let i = 0; i < 65; i++) {
    const wave = generateTrackWave(-80, i * 25, i * 100 + 2, rngA, {
      mode: 'classic',
      isWinterMap: true,
      moreTrainsEvent: true,
      trainDensity: 'high',
    });
    const setCounts = new Map<number, number>();
    for (const o of wave.obstacles) {
      if (o.kind === 'train' && o.setId !== undefined) {
        setCounts.set(o.setId, (setCounts.get(o.setId) ?? 0) + 1);
      }
      if (o.kind === 'ice-rail') sawIceRail = true;
    }
    for (const count of setCounts.values()) {
      if (count <= 2) sawShort = true;
      if (count >= 5) sawLong = true;
    }
    if (wave.coins.some((c) => c.y >= TRAIN_TOP_Y)) {
      sawRoofCoin = true;
    }
    const blockedByTrain = new Set(
      wave.obstacles.filter((o) => o.kind === 'train').map((o) => o.lane),
    );
    assert.ok(blockedByTrain.size <= 2, `Wave ${i} blocked all 3 lanes with trains`);
    assert.ok(wave.nextZOffset >= 15, 'Wave spacing should stay playable');
  }
  assert.ok(sawShort, 'Expected short 1-2 car wagons across waves');
  assert.ok(sawLong, 'Expected very long 5-6 car train sets across waves');
  assert.ok(sawRoofCoin, 'Expected coins spawning cleanly on train roofs');
  assert.ok(sawIceRail, 'Expected winter ice-rail boosts in Winter Wonderland waves');

  for (const mode of ['classic', 'no-coin'] as const) {
    for (let seed = 1; seed <= 120; seed++) {
      const generated = generateTrackWave(
        -60,
        seed * 17,
        seed * 100 + 1,
        createSeededRng(seed),
        { mode, isWinterMap: true },
      );
      assert.equal(
        generated.obstacles.some(
          (obstacle) => obstacle.kind.startsWith('barrier-') && obstacle.minY >= TRAIN_TOP_Y,
        ),
        false,
        `Train roofs must not spawn barriers (mode=${mode}, seed=${seed})`,
      );
    }
  }

  for (let i = 0; i < 20; i++) {
    const tWave = generateTrackWave(-60, i * 20 + 25, i * 100 + 1, rngA, {
      mode: 'no-coin',
      isWinterMap: true,
    });
    assert.equal(
      tWave.powerUps.some((p) => p.kind === 'magnet'),
      false,
      'No-Coin mode must never spawn magnets',
    );
  }
});

test('running or jumping anywhere on a train ramp never crashes into the coupled train at low or max speed', () => {
  const simulateRampRun = (speed: number, dt: number, jumpTriggerZ: number | null) => {
    let state = { ...createInitialRunnerState(speed, false, 0), speed };
    const ramp = createObstacleSpec(1, 'ramp', 0, -10, 0);
    const car1Z = -10 - RAMP_DEPTH * 0.5 - TRAIN_DEPTH * 0.5 + 0.14;
    const car2Z = car1Z - (TRAIN_DEPTH + 0.28);
    const obstacles = [
      ramp,
      createObstacleSpec(2, 'train', 0, car1Z, 0, 1, true, false, 0, 2),
      createObstacleSpec(3, 'train', 0, car2Z, 0, 1, false, true, 1, 2),
    ];

    let jumped = false;
    let reachedRoof = false;

    for (let step = 0; step < 120; step++) {
      if (jumpTriggerZ !== null && !jumped && ramp.z >= jumpTriggerZ) {
        state = triggerJump(state);
        jumped = true;
      }

      const supportY = computeSupportHeight(state, obstacles);
      state = stepRunnerPhysics(state, dt, { supportY, fixedSpeed: speed });

      for (const obs of obstacles) {
        obs.z = stepObstacleZ(obs, state.speed, dt);
      }

      const postSupportY = computeSupportHeight(state, obstacles);
      if (state.grounded && postSupportY > state.y) {
        state = { ...state, y: postSupportY };
      } else if (!state.grounded && postSupportY > 0 && state.y < postSupportY) {
        state =
          state.vy <= 0
            ? { ...state, y: postSupportY, vy: 0, grounded: true }
            : { ...state, y: postSupportY };
      }

      for (const obs of obstacles) {
        const outcome = evaluateObstacleHit(state, obs, 0.11, obstacles);
        assert.notEqual(
          outcome,
          'crash',
          `Unexpected crash at speed=${speed}, dt=${dt}, jumpTriggerZ=${jumpTriggerZ}, rampZ=${ramp.z.toFixed(2)}, y=${state.y.toFixed(2)}, vy=${state.vy.toFixed(2)}`,
        );
        if (outcome === 'roof-step') {
          const top = obs.minY + obs.height;
          state = {
            ...state,
            y: Math.max(state.y, top),
            vy: state.vy > 0 ? Math.max(4.5, Math.min(state.vy * 0.65, 11.5)) : 0,
            grounded: state.vy <= 0,
          };
        }
      }

      if (state.y >= TRAIN_TOP_Y - 0.05) {
        reachedRoof = true;
      }
    }

    assert.equal(reachedRoof, true, `Expected runner to reach train roof (speed=${speed}, jump=${jumpTriggerZ})`);
  };

  // Walking straight up the ramp at normal, high, and low-FPS high speed
  simulateRampRun(16, 1 / 60, null);
  simulateRampRun(36, 0.05, null);
  simulateRampRun(42, 0.05, null);

  // Jumping BEFORE ramp, AT bottom of ramp, IN middle of ramp, and NEAR top of ramp
  for (const speed of [16, 28, 38]) {
    for (const jumpZ of [-3.5, -1.8, -0.4, 0.9, 1.7]) {
      simulateRampRun(speed, 1 / 60, jumpZ);
      simulateRampRun(speed, 0.033, jumpZ);
    }
  }
});

test('side-shifting onto a ramp does not false-stumble on its coupled train, while un-ramped trains still crash', () => {
  const ramp = createObstacleSpec(1, 'ramp', 1, 1.7, 0);
  const trainBehindRamp = createObstacleSpec(2, 'train', 1, 1.7 - RAMP_DEPTH * 0.5 - TRAIN_DEPTH * 0.5 + 0.14, 0);
  const centerRunner = createInitialRunnerState();

  const shiftResult = tryShiftLaneWithStumble(centerRunner, 1, [ramp, trainBehindRamp]);
  assert.equal(shiftResult.kind, 'moved');
  assert.equal(shiftResult.state.targetLane, 1);

  const unrampedTrain = createObstacleSpec(3, 'train', 0, 0, 0);
  assert.equal(evaluateObstacleHit(centerRunner, unrampedTrain, 0.11, [unrampedTrain]), 'crash');
});

