import type { GameModeId, PowerUpKind } from '../data/maps';

export type LaneIndex = -1 | 0 | 1;

export type ObstacleKind =
  | 'train'
  | 'barrier-low'
  | 'barrier-high'
  | 'barrier-launch'
  | 'ramp'
  | 'ice-rail';

export interface ObstacleSpec {
  id: number;
  kind: ObstacleKind;
  lane: LaneIndex;
  z: number;
  width: number;
  height: number;
  depth: number;
  minY: number;
  /** Extra oncoming speed in m/s (+Z toward runner). 0 = parked/static */
  speedOffset: number;
  /** Optional shared train-set identifier for coupled multi-car trains */
  setId?: number;
  /** True if this car was tagged with fresh graffiti at run start */
  hasGraffiti?: boolean;
  /** True if this is the front lead car facing the runner (carIndex === 0) */
  isLeadCar?: boolean;
  /** True if this is the trailing rear car */
  isEndCar?: boolean;
  /** Position index within the coupled train set (0 = lead) */
  carIndex?: number;
  /** Total number of cars in this coupled train set */
  totalCars?: number;
}

export interface CoinSpec {
  id: number;
  lane: LaneIndex;
  y: number;
  z: number;
  collected: boolean;
  /** Optional speed offset so coins ride smoothly on moving train roofs */
  speedOffset?: number;
  /** Marked true once counted as dodged or hit in No-Coin modes */
  resolved?: boolean;
}

export type PickupKind = PowerUpKind | 'key' | 'mystery-box';

export interface PowerUpSpec {
  id: number;
  kind: PickupKind;
  lane: LaneIndex;
  y: number;
  z: number;
  collected: boolean;
  /** Optional speed offset so pickups can ride on moving train roofs */
  speedOffset?: number;
}

export interface LiveEventsConfig {
  turboPhase: boolean;
  doubleCoins: boolean;
  nightMode: boolean;
  moreTrains: boolean;
  blizzardActive?: boolean;
}

export const DEFAULT_LIVE_EVENTS: LiveEventsConfig = {
  turboPhase: false,
  doubleCoins: false,
  nightMode: false,
  moreTrains: false,
  blizzardActive: false,
};

export interface RunnerPhysicsState {
  targetLane: LaneIndex;
  x: number;
  y: number;
  vy: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  slideTimer: number;
  speed: number;
  distance: number;
  score: number;
  coinsCollected: number;
  keysCollected: number;
  stumbleTimer: number;
  stumbleGraceTimer: number;
  reviveShieldTimer: number;
  guardDistance: number;
  introTimer: number;
  jetpackTimer: number;
  jetpackVariant: 'none' | 'short' | 'long';
  jetpackMaxTimer: number;
  magnetTimer: number;
  sneakersTimer: number;
  multiplierTimer: number;
  hoverboardCooldownTimer: number;
  iceBoostTimer: number;
  coinMistakes: number;
  coinsDodged: number;
  cleanStreak: number;
  bestCleanStreak: number;
}

export const LANE_WIDTH = 2.8;
export const LANE_X: Record<LaneIndex, number> = {
  '-1': -LANE_WIDTH,
  '0': 0,
  '1': LANE_WIDTH,
};

export const TRAIN_TOP_Y = 2.9;
export const TRAIN_DEPTH = 6.2;
export const RAMP_DEPTH = 4.2;
export const JETPACK_CRUISE_Y = 7.2;

export const BASE_RUN_SPEED = 16.0;
export const MAX_RUN_SPEED = 36.0;
export const SPEED_RAMP_PER_SEC = 0.25;

export const SPEED_RUSH_BASE_SPEED = 24.0;
export const SPEED_RUSH_MAX_SPEED = 42.0;
export const SPEED_RUSH_RAMP_PER_SEC = 0.48;

export const ICE_BOOST_DURATION = 2.4;

export const JUMP_VELOCITY = 14.2;
export const SUPER_JUMP_VELOCITY = 19.2;
export const LAUNCH_BARRIER_VELOCITY = 19.8;
export const VAULT_BARRIER_VELOCITY = 16.0;
export const GRAVITY = 35.0;
export const SLIDE_DURATION = 0.72;
export const JUMP_BUFFER_DURATION = 0.18;
export const COYOTE_DURATION = 0.13;
export const HOVERBOARD_COOLDOWN_DURATION = 5.0;

export const STUMBLE_DURATION = 4.5;
export const STUMBLE_GRACE_DURATION = 0.75;
export const GUARD_NORMAL_DISTANCE = 6.8;
export const GUARD_CLOSE_DISTANCE = 1.35;
export const INTRO_SEQUENCE_DURATION = 1.65;

export const PLAYER_HALF_WIDTH = 0.36;
export const PLAYER_HALF_DEPTH = 0.36;
export const PLAYER_STAND_HEIGHT = 1.72;
export const PLAYER_SLIDE_HEIGHT = 0.84;

export const COIN_SCORE_BONUS = 25;
export const COIN_PICKUP_RADIUS = 1.05;
export const POWERUP_PICKUP_RADIUS = 1.2;

export const DEFAULT_TRACK_CURVE_STRENGTH = 0.0022;

export function getTrackCurveOffsetX(
  z: number,
  curveStrength = DEFAULT_TRACK_CURVE_STRENGTH,
): number {
  if (z >= 0 || curveStrength <= 0) return 0;
  const dist = Math.min(240, -z);
  return -curveStrength * dist * dist;
}

export function getTrackCurveAngle(
  z: number,
  curveStrength = DEFAULT_TRACK_CURVE_STRENGTH,
): number {
  if (z >= 0 || curveStrength <= 0) return 0;
  const dist = Math.min(240, -z);
  const slope = 2 * curveStrength * dist;
  return Math.atan(slope);
}

export function createSeededRng(seed: number): () => number {
  let a = (seed >>> 0) || 1337;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createInitialRunnerState(
  initialSpeed = BASE_RUN_SPEED,
  withIntro = true,
  initialLane: LaneIndex = 0,
): RunnerPhysicsState {
  return {
    targetLane: initialLane,
    x: laneToX(initialLane),
    y: 0,
    vy: 0,
    grounded: true,
    coyoteTimer: COYOTE_DURATION,
    jumpBufferTimer: 0,
    slideTimer: 0,
    speed: initialSpeed,
    distance: 0,
    score: 0,
    coinsCollected: 0,
    keysCollected: 0,
    stumbleTimer: 0,
    stumbleGraceTimer: 0,
    reviveShieldTimer: 0,
    guardDistance: withIntro ? GUARD_CLOSE_DISTANCE + 0.25 : GUARD_NORMAL_DISTANCE,
    introTimer: withIntro ? INTRO_SEQUENCE_DURATION : 0,
    jetpackTimer: 0,
    jetpackVariant: 'none',
    jetpackMaxTimer: 0,
    magnetTimer: 0,
    sneakersTimer: 0,
    multiplierTimer: 0,
    hoverboardCooldownTimer: 0,
    iceBoostTimer: 0,
    coinMistakes: 0,
    coinsDodged: 0,
    cleanStreak: 0,
    bestCleanStreak: 0,
  };
}

export function laneToX(lane: LaneIndex): number {
  return LANE_X[lane];
}

export function shiftLane(current: LaneIndex, delta: -1 | 1): LaneIndex {
  const next = current + delta;
  if (next < -1) return -1;
  if (next > 1) return 1;
  return next as LaneIndex;
}

export function isPlayerActivelySliding(
  state: Pick<RunnerPhysicsState, 'slideTimer' | 'jetpackTimer' | 'grounded' | 'y'>,
): boolean {
  return state.slideTimer > 0 && state.jetpackTimer <= 0 && (state.grounded || state.y < 0.35);
}

export function triggerJump(state: RunnerPhysicsState): RunnerPhysicsState {
  if (state.jetpackTimer > 0) return state;
  return {
    ...state,
    jumpBufferTimer: JUMP_BUFFER_DURATION,
  };
}

export function triggerSlide(state: RunnerPhysicsState): RunnerPhysicsState {
  if (state.jetpackTimer > 0) return state;
  // Crisp fast-fall slam when airborne above current support surface; otherwise roll/slide smoothly even on train roofs!
  if (!state.grounded) {
    return {
      ...state,
      vy: Math.min(state.vy, -26.0),
      slideTimer: SLIDE_DURATION,
    };
  }
  return {
    ...state,
    slideTimer: SLIDE_DURATION,
  };
}

/**
 * Computes the highest walkable surface (ground = 0, ramp slope, or train roof)
 * underneath the runner at their current X and Z=0.
 */
export function computeSupportHeight(
  state: Pick<RunnerPhysicsState, 'x' | 'y' | 'vy'>,
  obstacles: readonly ObstacleSpec[],
): number {
  let supportY = 0;
  for (const obs of obstacles) {
    if (obs.kind !== 'ramp' && obs.kind !== 'train') continue;
    const ox = laneToX(obs.lane);
    const halfW = obs.width * 0.5 + 0.38;
    if (Math.abs(state.x - ox) > halfW) continue;

    const halfD = obs.depth * 0.5 + 0.36;
    if (Math.abs(obs.z) > halfD) continue;

    if (obs.kind === 'ramp') {
      const frontZ = obs.z + obs.depth * 0.5;
      const t = Math.min(1, Math.max(0, frontZ / Math.max(0.5, obs.depth)));
      const rampY = obs.minY + t * TRAIN_TOP_Y;
      // Ramp is a solid wedge underneath: never let the runner sink below rampY,
      // and snap cleanly when climbing or descending onto the slope.
      if (state.y <= rampY + 0.85 && (state.vy <= 4.5 || state.y <= rampY + 0.05)) {
        supportY = Math.max(supportY, rampY);
      }
    } else if (obs.kind === 'train') {
      const topY = obs.minY + obs.height;
      if (state.y >= topY - 0.72 && (state.vy <= 2.2 || state.y <= topY + 0.02)) {
        supportY = Math.max(supportY, topY);
      }
    }
  }
  return supportY;
}

export interface StepPhysicsOptions {
  supportY?: number;
  modeId?: GameModeId;
  fixedSpeed?: number | null;
  maxSpeedLimit?: number | null;
  jumpMultiplier?: number;
  laneResponsiveness?: number;
  turboActive?: boolean;
}

export function stepRunnerPhysics(
  state: RunnerPhysicsState,
  dt: number,
  options: StepPhysicsOptions = {},
): RunnerPhysicsState {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  if (safeDt === 0) return state;

  const supportY = options.supportY ?? 0;
  const isSpeedRush = options.modeId === 'speed-rush';

  let {
    targetLane,
    x,
    y,
    vy,
    grounded,
    coyoteTimer,
    jumpBufferTimer,
    slideTimer,
    speed,
    distance,
    score,
    coinsCollected,
    keysCollected,
    stumbleTimer,
    stumbleGraceTimer,
    reviveShieldTimer,
    guardDistance,
    introTimer,
    jetpackTimer,
    jetpackVariant,
    jetpackMaxTimer,
    magnetTimer,
    sneakersTimer,
    multiplierTimer,
    hoverboardCooldownTimer,
    iceBoostTimer,
    coinMistakes,
    coinsDodged,
    cleanStreak,
    bestCleanStreak,
  } = state;

  jetpackTimer = Math.max(0, jetpackTimer - safeDt);
  if (jetpackTimer === 0) {
    jetpackVariant = 'none';
    jetpackMaxTimer = 0;
  }
  magnetTimer = Math.max(0, magnetTimer - safeDt);
  sneakersTimer = Math.max(0, sneakersTimer - safeDt);
  multiplierTimer = Math.max(0, multiplierTimer - safeDt);
  hoverboardCooldownTimer = Math.max(0, hoverboardCooldownTimer - safeDt);
  iceBoostTimer = Math.max(0, iceBoostTimer - safeDt);
  introTimer = Math.max(0, introTimer - safeDt);
  stumbleTimer = Math.max(0, stumbleTimer - safeDt);
  stumbleGraceTimer = Math.max(0, stumbleGraceTimer - safeDt);
  reviveShieldTimer = Math.max(0, reviveShieldTimer - safeDt);

  const desiredGuardDist =
    introTimer > 0
      ? GUARD_CLOSE_DISTANCE + 0.25 + (1 - introTimer / INTRO_SEQUENCE_DURATION) * 1.4
      : stumbleTimer > 0
        ? GUARD_CLOSE_DISTANCE
        : GUARD_NORMAL_DISTANCE;
  guardDistance += (desiredGuardDist - guardDistance) * (1 - Math.exp(-3.4 * safeDt));

  const modeBase = isSpeedRush ? SPEED_RUSH_BASE_SPEED : BASE_RUN_SPEED;
  const modeMax = isSpeedRush ? SPEED_RUSH_MAX_SPEED : MAX_RUN_SPEED;
  const modeRamp = isSpeedRush ? SPEED_RUSH_RAMP_PER_SEC : SPEED_RAMP_PER_SEC;

  const speedCap =
    options.maxSpeedLimit && options.maxSpeedLimit > 0
      ? Math.min(modeMax, options.maxSpeedLimit)
      : modeMax;

  const turboMul = options.turboActive ? 1.15 : 1.0;

  if (options.fixedSpeed && options.fixedSpeed > 0) {
    const target = Math.min(options.fixedSpeed * turboMul, speedCap);
    speed += (target - speed) * (1 - Math.exp(-6 * safeDt));
  } else {
    const targetRampSpeed = Math.min(
      speedCap,
      (modeBase + (distance / (isSpeedRush ? 11 : 15)) * modeRamp) * turboMul,
    );
    if (speed < targetRampSpeed) {
      speed = Math.min(targetRampSpeed, speed + 5.2 * safeDt);
    } else if (speed > speedCap) {
      speed = Math.max(speedCap, speed - 4.5 * safeDt);
    } else {
      speed = Math.min(speedCap, speed + modeRamp * safeDt);
    }
  }

  const jetpackSpeedMul =
    jetpackTimer > 0 ? (jetpackVariant === 'long' ? 1.42 : 1.32) : 1;
  const iceBoostAdd = iceBoostTimer > 0 ? 5.8 : 0;
  const effectiveSpeed = Math.min(46.0, speed * jetpackSpeedMul + iceBoostAdd);

  // Smooth, direct interpolated lane transition (roll-tilt computed visually in Engine)
  const resp = Math.max(0.75, Math.min(1.6, options.laneResponsiveness ?? 1.0));
  const targetX = laneToX(targetLane);
  const lerpAlpha = 1 - Math.exp(-22 * resp * safeDt);
  x = x + (targetX - x) * lerpAlpha;
  if (Math.abs(targetX - x) < 0.005) {
    x = targetX;
  }

  coyoteTimer = grounded ? COYOTE_DURATION : Math.max(0, coyoteTimer - safeDt);
  jumpBufferTimer = Math.max(0, jumpBufferTimer - safeDt);
  slideTimer = Math.max(0, slideTimer - safeDt);

  if (jetpackTimer > 0) {
    const climbAlpha = 1 - Math.exp(-6.0 * safeDt);
    y = y + (JETPACK_CRUISE_Y - y) * climbAlpha;
    vy = 0;
    grounded = false;
    coyoteTimer = 0;
    jumpBufferTimer = 0;
    slideTimer = 0;
  } else {
    const jumpMul =
      options.jumpMultiplier && options.jumpMultiplier > 0 ? options.jumpMultiplier : 1.0;
    if (jumpBufferTimer > 0 && (grounded || coyoteTimer > 0)) {
      const baseJumpVel = sneakersTimer > 0 ? SUPER_JUMP_VELOCITY : JUMP_VELOCITY;
      const isOnRamp = supportY > 0.05 && supportY < TRAIN_TOP_Y - 0.05;
      const slopeClimbRate = effectiveSpeed * (TRAIN_TOP_Y / RAMP_DEPTH);
      const rampJumpVel = Math.min(20.5, slopeClimbRate * 0.72 + 5.5);
      vy = isOnRamp ? Math.max(baseJumpVel * jumpMul, rampJumpVel) : baseJumpVel * jumpMul;
      grounded = false;
      coyoteTimer = 0;
      jumpBufferTimer = 0;
      slideTimer = 0;
    }

    if (grounded && y > supportY + 0.12) {
      grounded = false;
      coyoteTimer = COYOTE_DURATION;
    }

    if (!grounded) {
      vy -= GRAVITY * safeDt;
      y += vy * safeDt;
      if (y <= supportY) {
        y = supportY;
        vy = 0;
        grounded = true;
        coyoteTimer = COYOTE_DURATION;
      }
    } else {
      y = supportY;
      vy = 0;
    }
  }

  const deltaDist = effectiveSpeed * safeDt;
  const scoreMul = multiplierTimer > 0 ? 2 : 1;
  distance += deltaDist;
  score += deltaDist * 10 * scoreMul;

  return {
    targetLane,
    x,
    y,
    vy,
    grounded,
    coyoteTimer,
    jumpBufferTimer,
    slideTimer,
    speed,
    distance,
    score,
    coinsCollected,
    keysCollected,
    stumbleTimer,
    stumbleGraceTimer,
    reviveShieldTimer,
    guardDistance,
    introTimer,
    jetpackTimer,
    jetpackVariant,
    jetpackMaxTimer,
    magnetTimer,
    sneakersTimer,
    multiplierTimer,
    hoverboardCooldownTimer,
    iceBoostTimer,
    coinMistakes,
    coinsDodged,
    cleanStreak,
    bestCleanStreak,
  };
}

export type SideShiftResult =
  | { kind: 'moved'; state: RunnerPhysicsState }
  | { kind: 'wall-stumble'; state: RunnerPhysicsState }
  | { kind: 'side-stumble'; state: RunnerPhysicsState }
  | { kind: 'caught'; state: RunnerPhysicsState };

export function tryShiftLaneWithStumble(
  state: RunnerPhysicsState,
  delta: -1 | 1,
  obstacles: readonly ObstacleSpec[],
): SideShiftResult {
  const nextLaneRaw = state.targetLane + delta;

  if (nextLaneRaw < -1 || nextLaneRaw > 1) {
    if (state.jetpackTimer > 0 || state.reviveShieldTimer > 0) {
      return { kind: 'moved', state };
    }
    if (state.stumbleTimer > 0 && state.stumbleGraceTimer <= 0) {
      return {
        kind: 'caught',
        state: {
          ...state,
          guardDistance: 0.4,
        },
      };
    }
    return {
      kind: 'wall-stumble',
      state: {
        ...state,
        stumbleTimer: STUMBLE_DURATION,
        stumbleGraceTimer:
          state.stumbleTimer > 0 ? state.stumbleGraceTimer : STUMBLE_GRACE_DURATION,
        guardDistance: GUARD_CLOSE_DISTANCE,
        speed: Math.max(12.5, state.speed * 0.86),
      },
    };
  }

  const nextLane = nextLaneRaw as LaneIndex;

  if (state.jetpackTimer <= 0 && state.reviveShieldTimer <= 0) {
    const isSliding = isPlayerActivelySliding(state);
    const pMinY = state.y;
    const pMaxY = state.y + (isSliding ? PLAYER_SLIDE_HEIGHT : PLAYER_STAND_HEIGHT);

    for (const obs of obstacles) {
      if (obs.lane !== nextLane) continue;
      if (obs.kind === 'ramp' || obs.kind === 'barrier-launch' || obs.kind === 'ice-rail') continue;

      const halfD = obs.depth * 0.5;
      const isAlongside = obs.z + halfD > -0.22 && obs.z - halfD < 0.48;
      if (!isAlongside) continue;

      const obsTop = obs.minY + obs.height;
      if (obs.kind === 'train') {
        if (pMinY >= obsTop - 0.55) continue;
        const steppingOntoCoupledRamp = obstacles.some(
          (r) =>
            r.kind === 'ramp' &&
            r.lane === nextLane &&
            obs.z < r.z &&
            r.z + r.depth * 0.5 > -0.36 &&
            r.z - r.depth * 0.5 < 0.36,
        );
        if (steppingOntoCoupledRamp) continue;
      }
      if (pMaxY <= obs.minY + 0.12 || pMinY >= obsTop - 0.14) continue;

      if (state.stumbleTimer > 0 && state.stumbleGraceTimer <= 0) {
        return {
          kind: 'caught',
          state: {
            ...state,
            guardDistance: 0.4,
          },
        };
      }

      return {
        kind: 'side-stumble',
        state: {
          ...state,
          stumbleTimer: STUMBLE_DURATION,
          stumbleGraceTimer:
            state.stumbleTimer > 0 ? state.stumbleGraceTimer : STUMBLE_GRACE_DURATION,
          guardDistance: GUARD_CLOSE_DISTANCE,
          speed: Math.max(12.5, state.speed * 0.82),
        },
      };
    }
  }

  return {
    kind: 'moved',
    state: {
      ...state,
      targetLane: nextLane,
    },
  };
}

export function getPlayerHitbox(state: RunnerPhysicsState): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
} {
  const isSliding = isPlayerActivelySliding(state);
  const height = isSliding ? PLAYER_SLIDE_HEIGHT : PLAYER_STAND_HEIGHT;
  return {
    minX: state.x - PLAYER_HALF_WIDTH,
    maxX: state.x + PLAYER_HALF_WIDTH,
    minY: state.y,
    maxY: state.y + height,
    minZ: -PLAYER_HALF_DEPTH,
    maxZ: PLAYER_HALF_DEPTH,
  };
}

export type ObstacleHitOutcome =
  | 'none'
  | 'crash'
  | 'vault-air'
  | 'launch-air'
  | 'ice-boost'
  | 'stumble'
  | 'roof-step';

export function evaluateObstacleHit(
  playerState: RunnerPhysicsState,
  obstacle: ObstacleSpec,
  forgivingMargin = 0.11,
  allObstacles?: readonly ObstacleSpec[],
): ObstacleHitOutcome {
  if (playerState.jetpackTimer > 0) return 'none';
  if (
    playerState.reviveShieldTimer > 0 &&
    obstacle.kind !== 'barrier-launch' &&
    obstacle.kind !== 'ice-rail'
  ) {
    return 'none';
  }
  if (obstacle.kind === 'ramp') return 'none';

  const p = getPlayerHitbox(playerState);
  const ox = laneToX(obstacle.lane);
  const halfW = Math.max(0.1, obstacle.width * 0.5 - forgivingMargin);
  const halfD = Math.max(0.1, obstacle.depth * 0.5 - forgivingMargin);

  const oMinX = ox - halfW;
  const oMaxX = ox + halfW;
  const oMinY = obstacle.minY + forgivingMargin * 0.5;
  const oMaxY = obstacle.minY + obstacle.height - forgivingMargin * 0.5;
  const oMinZ = obstacle.z - halfD;
  const oMaxZ = obstacle.z + halfD;

  const overlaps =
    p.minX < oMaxX &&
    p.maxX > oMinX &&
    p.minY < oMaxY &&
    p.maxY > oMinY &&
    p.minZ < oMaxZ &&
    p.maxZ > oMinZ;

  if (!overlaps) return 'none';

  if (obstacle.kind === 'ice-rail') {
    return 'ice-boost';
  }

  if (obstacle.kind === 'barrier-launch') {
    return 'launch-air';
  }

  if (obstacle.kind === 'train') {
    const trainTop = obstacle.minY + obstacle.height;
    if (playerState.y >= trainTop - 0.68) {
      return 'none';
    }
    if (allObstacles && allObstacles.length > 0) {
      const trainFrontZ = obstacle.z + obstacle.depth * 0.5;
      if (trainFrontZ >= -1.5) {
        const hasCoupledRamp = allObstacles.some((obs) => {
          if (obs.kind !== 'ramp' || obs.lane !== obstacle.lane) return false;
          const rampTopZ = obs.z - obs.depth * 0.5;
          const rampBottomZ = obs.z + obs.depth * 0.5;
          const leadsToTrain =
            obs.z > obstacle.z && Math.abs(rampTopZ - trainFrontZ) <= 1.25;
          if (!leadsToTrain) return false;
          const nearRampZ = rampTopZ <= 1.35 && rampBottomZ >= -0.65;
          return nearRampZ || playerState.y >= 0.18 || playerState.vy > 0;
        });
        if (hasCoupledRamp) {
          return 'roof-step';
        }
      }
    }
    return 'crash';
  }

  if (obstacle.kind === 'barrier-low') {
    if (playerState.y >= obstacle.height - 0.38 && playerState.vy <= 3.0) {
      return 'vault-air';
    }
    const edgeOverlap = Math.min(Math.abs(p.maxX - oMinX), Math.abs(oMaxX - p.minX));
    if (edgeOverlap < 0.24 && playerState.stumbleTimer <= 0) {
      return 'stumble';
    }
  }

  return 'crash';
}

export function checkObstacleCollision(
  playerState: RunnerPhysicsState,
  obstacle: ObstacleSpec,
  forgivingMargin = 0.11,
): boolean {
  return evaluateObstacleHit(playerState, obstacle, forgivingMargin) === 'crash';
}

export function checkCoinPickup(
  playerState: RunnerPhysicsState,
  coin: CoinSpec,
): boolean {
  if (coin.collected) return false;
  const cx = laneToX(coin.lane);
  const dx = playerState.x - cx;
  const sliding = isPlayerActivelySliding(playerState);
  const playerCenterY = playerState.y + (sliding ? 0.45 : 0.9);
  const dy = playerCenterY - coin.y;
  const dz = coin.z;
  const distSq = dx * dx + dy * dy + dz * dz;
  return distSq <= COIN_PICKUP_RADIUS * COIN_PICKUP_RADIUS;
}

export function checkPowerUpPickup(
  playerState: RunnerPhysicsState,
  powerUp: PowerUpSpec,
): boolean {
  if (powerUp.collected) return false;
  const px = laneToX(powerUp.lane);
  const dx = playerState.x - px;
  const playerCenterY = playerState.y + 0.95;
  const dy = playerCenterY - powerUp.y;
  const dz = powerUp.z;
  const distSq = dx * dx + dy * dy + dz * dz;
  return distSq <= POWERUP_PICKUP_RADIUS * POWERUP_PICKUP_RADIUS;
}

export function stepObstacleZ(
  obstacle: Pick<ObstacleSpec, 'z' | 'speedOffset'>,
  playerSpeed: number,
  dt: number,
): number {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  return obstacle.z + (playerSpeed + obstacle.speedOffset) * safeDt;
}

export function createObstacleSpec(
  id: number,
  kind: ObstacleKind,
  lane: LaneIndex,
  z: number,
  speedOffset = 0,
  setId?: number,
  isLeadCar = true,
  isEndCar = true,
  carIndex = 0,
  totalCars = 1,
  minYOverride?: number,
): ObstacleSpec {
  if (kind === 'train') {
    return {
      id,
      kind,
      lane,
      z,
      width: 2.04,
      height: TRAIN_TOP_Y,
      depth: TRAIN_DEPTH,
      minY: 0,
      speedOffset,
      setId,
      isLeadCar,
      isEndCar,
      carIndex,
      totalCars,
    };
  }
  if (kind === 'ramp') {
    return {
      id,
      kind,
      lane,
      z,
      width: 2.05,
      height: TRAIN_TOP_Y,
      depth: RAMP_DEPTH,
      minY: 0,
      speedOffset: 0,
    };
  }
  if (kind === 'ice-rail') {
    return {
      id,
      kind,
      lane,
      z,
      width: 1.55,
      height: 0.45,
      depth: 7.5,
      minY: 0,
      speedOffset: 0,
    };
  }
  if (kind === 'barrier-high') {
    return {
      id,
      kind,
      lane,
      z,
      width: 2.15,
      height: 1.7,
      depth: 0.85,
      minY: minYOverride ?? 1.05,
      speedOffset: 0,
    };
  }
  if (kind === 'barrier-launch') {
    return {
      id,
      kind,
      lane,
      z,
      width: 2.15,
      height: 1.15,
      depth: 1.4,
      minY: 0,
      speedOffset: 0,
    };
  }
  return {
    id,
    kind,
    lane,
    z,
    width: 2.15,
    height: 1.08,
    depth: 0.85,
    minY: 0,
    speedOffset: 0,
  };
}

export interface GeneratedWave {
  obstacles: ObstacleSpec[];
  coins: CoinSpec[];
  powerUps: PowerUpSpec[];
  nextZOffset: number;
  nextId: number;
}

const ALL_LANES: LaneIndex[] = [-1, 0, 1];
const CLASSIC_POWERUPS: PowerUpKind[] = [
  'jetpack-short',
  'jetpack-long',
  'magnet',
  'sneakers',
  'multiplier',
];
const NOCOIN_POWERUPS: PowerUpKind[] = [
  'jetpack-short',
  'jetpack-long',
  'sneakers',
  'multiplier',
];

export type TrainDensity = 'normal' | 'high' | 'chaos';

export interface GenerateWaveOptions {
  mode?: GameModeId;
  isWinterMap?: boolean;
  trainDepth?: number;
  trainDensity?: TrainDensity;
  moreTrainsEvent?: boolean;
  spawnRateMultiplier?: number;
}

function pickTrainCarCount(
  rng: () => number,
  density: TrainDensity,
  isStart: boolean,
): number {
  if (isStart) return 2;
  const roll = rng();
  if (density === 'chaos') {
    if (roll < 0.24) return rng() < 0.5 ? 1 : 2;
    if (roll < 0.54) return rng() < 0.5 ? 3 : 4;
    return rng() < 0.5 ? 5 : 6;
  }
  if (density === 'high') {
    if (roll < 0.28) return rng() < 0.55 ? 2 : 1;
    if (roll < 0.66) return rng() < 0.55 ? 3 : 4;
    return rng() < 0.55 ? 5 : 6;
  }
  if (roll < 0.34) return rng() < 0.55 ? 2 : 1;
  if (roll < 0.72) return rng() < 0.6 ? 3 : 4;
  return rng() < 0.55 ? 5 : 6;
}

export function generateTrackWave(
  spawnZ: number,
  distanceTraveled: number,
  startId: number,
  rng: () => number = Math.random,
  options: GenerateWaveOptions = {},
): GeneratedWave {
  const mode = options.mode ?? 'classic';
  const trainDepth = options.trainDepth ?? TRAIN_DEPTH;
  const effectiveDensity: TrainDensity = options.moreTrainsEvent
    ? options.trainDensity === 'chaos'
      ? 'chaos'
      : 'high'
    : options.trainDensity ?? 'high';
  const spawnRateMul = Math.max(0.6, Math.min(2.0, options.spawnRateMultiplier ?? 1.0));

  let nextId = startId;
  const obstacles: ObstacleSpec[] = [];
  const coins: CoinSpec[] = [];
  const powerUps: PowerUpSpec[] = [];

  const difficulty = Math.min(1, Math.max(0, distanceTraveled / 620));

  const lanes: LaneIndex[] =
    startId === 1
      ? rng() < 0.5
        ? [0, -1, 1]
        : [0, 1, -1]
      : [...ALL_LANES];
  if (startId !== 1) {
    for (let i = lanes.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }
  }

  const safeLane = lanes[0];
  let hasMovingTrain = false;
  let longestSetDepth = 0;

  // === NO-COIN MODE PATTERNS ===
  if (mode === 'no-coin' && startId > 1 && rng() < 0.58) {
    const drillRoll = rng();

    if (drillRoll < 0.34) {
      const trapLaneA = lanes[1];
      const trapLaneB = lanes[2];
      for (let r = 0; r < 3; r++) {
        const cz = spawnZ - r * 2.2;
        coins.push({ id: nextId++, lane: trapLaneA, y: 0.85, z: cz, collected: false });
        coins.push({ id: nextId++, lane: trapLaneB, y: 0.85, z: cz, collected: false });
      }
      obstacles.push(createObstacleSpec(nextId++, 'barrier-low', safeLane, spawnZ - 3.0));
    } else if (drillRoll < 0.68) {
      const setLen = pickTrainCarCount(rng, effectiveDensity, false);
      const setId = nextId++;
      const rampLane = lanes[0];
      obstacles.push(createObstacleSpec(nextId++, 'ramp', rampLane, spawnZ));
      const firstTrainZ = spawnZ - RAMP_DEPTH * 0.5 - trainDepth * 0.5 + 0.14;
      for (let c = 0; c < setLen; c++) {
        const spec = createObstacleSpec(
          nextId++,
          'train',
          rampLane,
          firstTrainZ - c * (trainDepth + 0.28),
          0,
          setId,
          c === 0,
          c === setLen - 1,
          c,
          setLen,
        );
        spec.depth = trainDepth;
        obstacles.push(spec);
      }
      // Roof roll challenge on longer parked train!
      if (setLen >= 3 && rng() < 0.65) {
        obstacles.push(
          createObstacleSpec(
            nextId++,
            'barrier-high',
            rampLane,
            firstTrainZ - Math.floor(setLen / 2) * (trainDepth + 0.28),
            0,
            undefined,
            true,
            true,
            0,
            1,
            TRAIN_TOP_Y + 1.05,
          ),
        );
      }
      longestSetDepth = setLen * (trainDepth + 0.28) + RAMP_DEPTH;
      for (const baitLane of [lanes[1], lanes[2]]) {
        for (let k = 0; k < 4; k++) {
          coins.push({
            id: nextId++,
            lane: baitLane,
            y: 0.85,
            z: spawnZ - 2 - k * 2.4,
            collected: false,
          });
        }
      }
      const mvLen = pickTrainCarCount(rng, effectiveDensity, false);
      const mvSetId = nextId++;
      for (let c = 0; c < mvLen; c++) {
        const mvSpec = createObstacleSpec(
          nextId++,
          'train',
          lanes[2],
          spawnZ - 18 - c * (trainDepth + 0.28),
          9.5,
          mvSetId,
          c === 0,
          c === mvLen - 1,
          c,
          mvLen,
        );
        mvSpec.depth = trainDepth;
        obstacles.push(mvSpec);
      }
      hasMovingTrain = true;
      longestSetDepth = Math.max(longestSetDepth, mvLen * (trainDepth + 0.28) + 12);
    } else {
      for (let step = 0; step < 3; step++) {
        const blockedA = ALL_LANES[(step + 1) % 3];
        const blockedB = ALL_LANES[(step + 2) % 3];
        const cz = spawnZ - step * 4.5;
        coins.push({ id: nextId++, lane: blockedA, y: 0.85, z: cz, collected: false });
        coins.push({ id: nextId++, lane: blockedB, y: 0.85, z: cz, collected: false });
      }
      obstacles.push(createObstacleSpec(nextId++, 'barrier-high', lanes[0], spawnZ - 4.5));
    }

    if (options.isWinterMap && rng() < 0.45) {
      obstacles.push(createObstacleSpec(nextId++, 'ice-rail', safeLane, spawnZ + 2.0));
    }

    if (startId > 1 && rng() < 0.24 * spawnRateMul) {
      const pKind = NOCOIN_POWERUPS[Math.floor(rng() * NOCOIN_POWERUPS.length)];
      powerUps.push({
        id: nextId++,
        kind: pKind,
        lane: safeLane,
        y: 0.95,
        z: spawnZ + 2.6,
        collected: false,
      });
    }

    const baseSpacing = hasMovingTrain
      ? Math.max(30, longestSetDepth + 16)
      : Math.max(24, longestSetDepth + 12);
    return {
      obstacles,
      coins,
      powerUps,
      nextZOffset: (baseSpacing + rng() * 4) / Math.max(0.75, Math.min(1.4, spawnRateMul)),
      nextId,
    };
  }

  // === CLASSIC, LAST RUNNER & SPEED-RUSH WAVE PATTERNS ===
  const roll = startId === 1 ? 0.1 : rng();

  if (roll < 0.56) {
    const movingChance =
      startId === 1
        ? 1.0
        : effectiveDensity === 'chaos'
          ? 0.88
          : effectiveDensity === 'high'
            ? 0.78
            : 0.68;

    const laneCount =
      startId === 1
        ? 1
        : effectiveDensity === 'chaos'
          ? (rng() < 0.84 ? 2 : 1)
          : rng() < 0.68 + difficulty * 0.24
            ? 2
            : 1;

    for (let i = 1; i <= laneCount; i++) {
      const isMoving = startId === 1 ? true : rng() < movingChance;
      const speedOffset = isMoving ? 8.2 + rng() * 4.8 : 0;
      const carCount = pickTrainCarCount(rng, effectiveDensity, startId === 1);
      const setId = nextId++;
      const leadZ = isMoving ? spawnZ - 16 - rng() * 6 : spawnZ - 2.0;
      if (isMoving) hasMovingTrain = true;

      const addRampToParked = !isMoving && rng() < 0.42;
      if (addRampToParked) {
        obstacles.push(
          createObstacleSpec(
            nextId++,
            'ramp',
            lanes[i],
            leadZ + trainDepth * 0.5 + RAMP_DEPTH * 0.5 - 0.14,
          ),
        );
      }

      for (let c = 0; c < carCount; c++) {
        const spec = createObstacleSpec(
          nextId++,
          'train',
          lanes[i],
          leadZ - c * (trainDepth + 0.28),
          speedOffset,
          setId,
          c === 0,
          c === carCount - 1,
          c,
          carCount,
        );
        spec.depth = trainDepth;
        obstacles.push(spec);
      }

      // Spawn coins (and sometimes a mystery box!) right on top of parked & moving train roofs!
      if (rng() < 0.72) {
        const coinTotal = Math.min(carCount * 2, 6);
        for (let k = 0; k < coinTotal; k++) {
          coins.push({
            id: nextId++,
            lane: lanes[i],
            y: TRAIN_TOP_Y + 0.65,
            z: leadZ + 1.0 - k * 2.2,
            collected: false,
            speedOffset,
          });
        }
      }

      if (!isMoving && carCount >= 3 && addRampToParked && rng() < 0.55) {
        obstacles.push(
          createObstacleSpec(
            nextId++,
            'barrier-high',
            lanes[i],
            leadZ - Math.floor(carCount / 2) * (trainDepth + 0.28),
            0,
            undefined,
            true,
            true,
            0,
            1,
            TRAIN_TOP_Y + 1.05,
          ),
        );
      }

      longestSetDepth = Math.max(
        longestSetDepth,
        carCount * (trainDepth + 0.28) + (addRampToParked ? RAMP_DEPTH : 0),
      );
    }

    if (startId === 1) {
      obstacles.push(createObstacleSpec(nextId++, 'barrier-low', lanes[2], spawnZ + 2.0));
    }

    for (let c = 0; c < 5; c++) {
      coins.push({
        id: nextId++,
        lane: safeLane,
        y: 0.85,
        z: spawnZ + 3.5 - c * 2.5,
        collected: false,
      });
    }
  } else if (roll < 0.78) {
    const primaryLane = lanes[1];
    const isLaunchBarricade = rng() < 0.42;
    obstacles.push(
      createObstacleSpec(
        nextId++,
        isLaunchBarricade ? 'barrier-launch' : 'barrier-low',
        primaryLane,
        spawnZ,
      ),
    );

    if (isLaunchBarricade) {
      const airArcZ = [-2.5, -5.0, -7.5, -10.0, -12.5];
      const airArcY = [2.6, 4.1, 4.9, 4.3, 3.3];
      for (let i = 0; i < airArcZ.length; i++) {
        coins.push({
          id: nextId++,
          lane: primaryLane,
          y: airArcY[i],
          z: spawnZ + airArcZ[i],
          collected: false,
        });
      }
      const landingCars = rng() < 0.45 ? 2 : rng() < 0.75 ? 4 : 5;
      const setId = nextId++;
      for (let c = 0; c < landingCars; c++) {
        const spec = createObstacleSpec(
          nextId++,
          'train',
          primaryLane,
          spawnZ - 9.0 - c * (trainDepth + 0.28),
          0,
          setId,
          c === 0,
          c === landingCars - 1,
          c,
          landingCars,
        );
        spec.depth = trainDepth;
        obstacles.push(spec);
      }
      longestSetDepth = Math.max(longestSetDepth, landingCars * (trainDepth + 0.28) + 8);
    } else {
      const arcZ = [-2.2, -1.1, 0, 1.1, 2.2];
      const arcY = [1.0, 1.85, 2.25, 1.85, 1.0];
      for (let i = 0; i < arcZ.length; i++) {
        coins.push({
          id: nextId++,
          lane: primaryLane,
          y: arcY[i],
          z: spawnZ + arcZ[i],
          collected: false,
        });
      }
    }

    const isMoving = rng() < (effectiveDensity === 'chaos' ? 0.92 : 0.82);
    const speedOffset = isMoving ? 8.5 + rng() * 4.5 : 0;
    if (isMoving) hasMovingTrain = true;
    const carCount = pickTrainCarCount(rng, effectiveDensity, false);
    const setId = nextId++;
    const leadZ = isMoving ? spawnZ - 19 : spawnZ - 2.5;
    for (let c = 0; c < carCount; c++) {
      const spec = createObstacleSpec(
        nextId++,
        'train',
        lanes[2],
        leadZ - c * (trainDepth + 0.28),
        speedOffset,
        setId,
        c === 0,
        c === carCount - 1,
        c,
        carCount,
      );
      spec.depth = trainDepth;
      obstacles.push(spec);
    }
    longestSetDepth = Math.max(longestSetDepth, carCount * (trainDepth + 0.28));

    for (let c = 0; c < 3; c++) {
      coins.push({
        id: nextId++,
        lane: safeLane,
        y: 0.85,
        z: spawnZ + 2.0 - c * 2.4,
        collected: false,
      });
    }
  } else {
    const rampLane = lanes[0];
    const carCount = pickTrainCarCount(rng, effectiveDensity, false);
    const setId = nextId++;
    obstacles.push(createObstacleSpec(nextId++, 'ramp', rampLane, spawnZ));

    const firstTrainZ = spawnZ - RAMP_DEPTH * 0.5 - trainDepth * 0.5 + 0.14;
    for (let c = 0; c < carCount; c++) {
      const spec = createObstacleSpec(
        nextId++,
        'train',
        rampLane,
        firstTrainZ - c * (trainDepth + 0.28),
        0,
        setId,
        c === 0,
        c === carCount - 1,
        c,
        carCount,
      );
      spec.depth = trainDepth;
      obstacles.push(spec);
    }
    longestSetDepth = RAMP_DEPTH + carCount * (trainDepth + 0.28);

    // Spawn elevated barrier-high on long train roofs so players roll on roofs!
    if (carCount >= 3 && rng() < 0.72) {
      obstacles.push(
        createObstacleSpec(
          nextId++,
          'barrier-high',
          rampLane,
          firstTrainZ - Math.floor(carCount / 2) * (trainDepth + 0.28),
          0,
          undefined,
          true,
          true,
          0,
          1,
          TRAIN_TOP_Y + 1.05,
        ),
      );
    }

    for (let c = 0; c < carCount * 3; c++) {
      coins.push({
        id: nextId++,
        lane: rampLane,
        y: TRAIN_TOP_Y + 0.65,
        z: firstTrainZ + 1.5 - c * 2.1,
        collected: false,
      });
    }

    if (rng() < 0.4) {
      powerUps.push({
        id: nextId++,
        kind: rng() < 0.4 ? 'mystery-box' : 'sneakers',
        lane: rampLane,
        y: TRAIN_TOP_Y + 0.85,
        z: firstTrainZ - (carCount - 1) * (trainDepth + 0.28),
        collected: false,
      });
    }

    const sideCarCount = pickTrainCarCount(rng, effectiveDensity, false);
    const isMoving = rng() < 0.78;
    const speedOffset = isMoving ? 9.0 + rng() * 3.8 : 0;
    if (isMoving) hasMovingTrain = true;
    const sideSetId = nextId++;
    const sideZ = isMoving ? spawnZ - 20 : spawnZ - 2.0;
    for (let c = 0; c < sideCarCount; c++) {
      const spec = createObstacleSpec(
        nextId++,
        'train',
        lanes[1],
        sideZ - c * (trainDepth + 0.28),
        speedOffset,
        sideSetId,
        c === 0,
        c === sideCarCount - 1,
        c,
        sideCarCount,
      );
      spec.depth = trainDepth;
      obstacles.push(spec);
    }
    longestSetDepth = Math.max(longestSetDepth, sideCarCount * (trainDepth + 0.28));
  }

  // Winter Ice-Rail booster strips (primarily Winter Wonderland, rare elsewhere)
  if ((options.isWinterMap && rng() < 0.42) || rng() < 0.1) {
    obstacles.push(createObstacleSpec(nextId++, 'ice-rail', safeLane, spawnZ - 6.0));
  }

  // Power-Up, Key, or Winter Mystery Gift Box spawn
  const powerUpChance = Math.min(0.92, (startId === 1 ? 0.85 : 0.44) * spawnRateMul);
  if (rng() < powerUpChance) {
    const mysteryRoll = options.isWinterMap ? 0.28 : 0.14;
    const rollKey = startId > 2 && mode !== 'last-runner' && rng() < 0.14;
    const pool = mode === 'no-coin' ? NOCOIN_POWERUPS : CLASSIC_POWERUPS;
    const pKind: PickupKind = rollKey
      ? 'key'
      : rng() < mysteryRoll
        ? 'mystery-box'
        : pool[Math.floor(rng() * pool.length)];
    powerUps.push({
      id: nextId++,
      kind: pKind,
      lane: safeLane,
      y: 0.9,
      z: spawnZ + (startId === 1 ? 5.5 : 4.2),
      collected: false,
    });
  }

  const baseSpacing = hasMovingTrain
    ? Math.max(30, longestSetDepth + 15) - difficulty * 3.0
    : Math.max(24, longestSetDepth + 10) - difficulty * 2.5;
  const spacing = Math.max(18, (baseSpacing + rng() * 4.0) / Math.max(0.75, Math.min(1.45, spawnRateMul)));
  return {
    obstacles,
    coins,
    powerUps,
    nextZOffset: spacing,
    nextId,
  };
}

export function filterClearedObstacles(
  obstacles: readonly ObstacleSpec[],
  minZ = -54,
  maxZ = 16,
): { kept: ObstacleSpec[]; removedIds: Set<number> } {
  const condemnedSetIds = new Set<number>();
  const removedIds = new Set<number>();

  for (const obs of obstacles) {
    if (obs.kind === 'ice-rail') continue;
    const halfD = obs.depth * 0.5;
    const obsMinZ = obs.z - halfD;
    const obsMaxZ = obs.z + halfD;
    if (obsMaxZ >= minZ && obsMinZ <= maxZ) {
      removedIds.add(obs.id);
      if (obs.setId !== undefined) {
        condemnedSetIds.add(obs.setId);
      }
    }
  }

  const kept: ObstacleSpec[] = [];
  for (const obs of obstacles) {
    if (removedIds.has(obs.id) || (obs.setId !== undefined && condemnedSetIds.has(obs.setId))) {
      removedIds.add(obs.id);
    } else {
      kept.push(obs);
    }
  }

  return { kept, removedIds };
}

export function filterClearedCoins(
  coins: readonly CoinSpec[],
  minZ = -34,
  maxZ = 12,
): { kept: CoinSpec[]; removedIds: Set<number> } {
  const removedIds = new Set<number>();
  const kept: CoinSpec[] = [];
  for (const coin of coins) {
    if (coin.z >= minZ && coin.z <= maxZ) {
      removedIds.add(coin.id);
    } else {
      kept.push(coin);
    }
  }
  return { kept, removedIds };
}
