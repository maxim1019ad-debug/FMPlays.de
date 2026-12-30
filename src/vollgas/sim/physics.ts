import type { VehicleSpec } from './vehicles.ts';

export type SurfaceKind = 'road' | 'kerb' | 'offroad';

/** Eingabe für ein Fahrzeug: Gas, Bremse, Lenkung (-1 links, +1 rechts), Handbremse. */
export interface VehicleInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
}

export interface VehiclePose {
  x: number;
  z: number;
  yaw: number;
}

export interface VehicleState extends VehiclePose {
  vx: number;
  vz: number;
  /** Aktueller Lenkeinschlag in Radiant, positiv = rechts. */
  steerAngle: number;
  /** Vorwärtsgeschwindigkeit in m/s (negativ = rückwärts). */
  speed: number;
  /** Quergeschwindigkeit in m/s (positiv = nach rechts). */
  lateralSpeed: number;
  yawRate: number;
  /** Radstellung in Radiant für die Optik. */
  wheelSpin: number;
  rpm: number;
  /** -1 = Rückwärtsgang, 1..gears = Vorwärtsgänge. */
  gear: number;
  /** 0..1: wie stark die Reifen rutschen/quietschen. */
  skid: number;
  /** 0..1: Wheelie-Stärke (nur Motorrad). */
  wheelie: number;
  /** Neigung um die Querachse in Radiant, positiv = Nase hoch. */
  pitch: number;
  /** Schräglage um die Längsachse in Radiant, positiv = nach rechts geneigt. */
  roll: number;
  surface: SurfaceKind;
  collision: boolean;
  accelLong: number;
}

export interface StepOptions {
  surface?: SurfaceKind;
  /** true, wenn an dieser Stelle eine Wand, ein Haus oder die Weltgrenze steht. */
  isBlocked?: (x: number, z: number) => boolean;
}

const GRAVITY = 9.81;
const GEAR_EXP = 1.1;
const FIXED_STEP = 1 / 120;
const MAX_STEPS_PER_FRAME = 8;

const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));

const moveToward = (current: number, target: number, maxDelta: number): number => {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
};

export function makeInput(partial: Partial<VehicleInput> = {}): VehicleInput {
  return { throttle: 0, brake: 0, steer: 0, handbrake: false, ...partial };
}

export function createVehicleState(pose: VehiclePose = { x: 0, z: 0, yaw: 0 }): VehicleState {
  return {
    x: pose.x,
    z: pose.z,
    yaw: pose.yaw,
    vx: 0,
    vz: 0,
    steerAngle: 0,
    speed: 0,
    lateralSpeed: 0,
    yawRate: 0,
    wheelSpin: 0,
    rpm: 900,
    gear: 1,
    skid: 0,
    wheelie: 0,
    pitch: 0,
    roll: 0,
    surface: 'road',
    collision: false,
    accelLong: 0,
  };
}

export function resetVehicleState(state: VehicleState, pose: VehiclePose, spec: VehicleSpec): VehicleState {
  const fresh = createVehicleState(pose);
  fresh.rpm = spec.idleRpm;
  fresh.gear = gearForSpeed(0, spec);
  Object.assign(state, fresh);
  return state;
}

/** Gang anhand der Geschwindigkeit: -1 = R, sonst 1..gears. */
export function gearForSpeed(speed: number, spec: VehicleSpec): number {
  if (speed < -0.4) return -1;
  const ratio = clamp(Math.abs(speed) / spec.maxSpeed, 0, 1);
  for (let gear = 1; gear <= spec.gears; gear += 1) {
    if (ratio <= Math.pow(gear / spec.gears, GEAR_EXP) + 1e-9) return gear;
  }
  return spec.gears;
}

/** Motordrehzahl für HUD und Sound. */
export function rpmFor(speed: number, gear: number, spec: VehicleSpec, throttle = 0): number {
  const idle = spec.idleRpm;
  const redline = spec.redline;
  if (gear < 0) {
    const frac = clamp(Math.abs(speed) / Math.max(spec.reverseSpeed, 0.1), 0, 1);
    return idle + (redline * 0.55 - idle) * frac;
  }
  const safeGear = clamp(gear, 1, spec.gears);
  const lower = Math.pow((safeGear - 1) / spec.gears, GEAR_EXP) * spec.maxSpeed;
  const upper = Math.pow(safeGear / spec.gears, GEAR_EXP) * spec.maxSpeed;
  const frac = clamp((Math.max(speed, 0) - lower) / Math.max(upper - lower, 0.1), 0, 1);
  const rev = clamp(frac + (1 - frac) * clamp(throttle, 0, 1) * 0.38, 0, 1);
  return clamp(idle + (redline - idle) * rev, idle, redline);
}

/** Ein Physikschritt. dt sollte klein sein (Engine nutzt feste 1/120 s). */
export function stepVehicle(
  state: VehicleState,
  input: VehicleInput,
  dt: number,
  spec: VehicleSpec,
  options: StepOptions = {},
): VehicleState {
  const step = clamp(dt, 0, 0.05);
  if (step <= 0) return state;

  const surface = options.surface ?? 'road';
  const throttle = clamp(input.throttle, 0, 1);
  const brake = clamp(input.brake, 0, 1);
  const steerIn = clamp(input.steer, -1, 1);
  const handbrake = Boolean(input.handbrake);
  const prevSpeed = state.speed;

  const fx = Math.sin(state.yaw);
  const fz = Math.cos(state.yaw);
  const rx = -fz;
  const rz = fx;
  let vf = state.vx * fx + state.vz * fz;
  let vlat = state.vx * rx + state.vz * rz;
  const absVf = Math.abs(vf);
  const ratio = clamp(absVf / spec.maxSpeed, 0, 1);

  // Lenkeinschlag: bei hohem Tempo kleiner, Aufbau und Rücklauf verschieden schnell.
  const speedSteer = 1 - (1 - spec.steerHighSpeedFactor) * Math.pow(ratio, 0.7);
  const targetSteer = steerIn * spec.steerMax * speedSteer;
  const sameDirection = Math.sign(targetSteer) === Math.sign(state.steerAngle) || state.steerAngle === 0;
  const growing = Math.abs(targetSteer) > Math.abs(state.steerAngle) && sameDirection;
  state.steerAngle = moveToward(state.steerAngle, targetSteer, (growing ? spec.steerRate : spec.steerReturn) * step);

  // Wheelie: Motorrad hebt bei viel Gas im unteren und mittleren Drehzahlbereich ab.
  let wheelieTarget = 0;
  if (spec.wheeliePower > 0 && !handbrake) {
    const band = clamp(1 - vf / (spec.maxSpeed * 0.45), 0, 1);
    if (throttle > 0.5 && vf > 0.5 && brake < 0.1) {
      wheelieTarget = clamp(spec.wheeliePower * throttle * band, 0, 1);
    }
  }
  state.wheelie = moveToward(state.wheelie, wheelieTarget, (wheelieTarget > state.wheelie ? 1.5 : 2.2) * step);

  // Längskräfte
  const gripMul = surface === 'offroad' ? 0.7 : surface === 'kerb' ? 0.93 : 1;
  const accelMul = surface === 'offroad' ? 0.62 : surface === 'kerb' ? 0.92 : 1;
  const topSpeed = spec.maxSpeed * (surface === 'offroad' ? spec.offroadFactor : surface === 'kerb' ? 0.97 : 1);
  const wheelieLoss = state.wheelie > 0.25 ? 0.78 : 1;
  let accel = 0;
  if (throttle > 0) {
    if (vf < -0.5) {
      accel += throttle * spec.brake * 0.8 * gripMul;
    } else {
      const curve = 1 - 0.62 * Math.pow(clamp(vf / topSpeed, 0, 1), 1.4);
      accel += throttle * spec.accel * accelMul * curve * wheelieLoss;
    }
  }
  if (brake > 0) {
    if (vf > 0.4) accel -= brake * spec.brake * gripMul;
    else if (vf > -spec.reverseSpeed) accel -= brake * spec.accel * 0.5 * accelMul;
  }
  if (handbrake && absVf > 0.01) {
    accel -= Math.sign(vf) * Math.min(absVf / step, spec.brake * 0.3);
  }
  if (throttle === 0 && brake === 0) {
    accel -= Math.sign(vf) * Math.min(absVf / step, 0.9);
  }
  vf += accel * step;
  const dragRate = surface === 'offroad' ? 0.75 : surface === 'kerb' ? 0.2 : 0.035;
  vf *= Math.exp(-dragRate * step);
  if (throttle === 0 && brake === 0 && Math.abs(vf) < 0.06) vf = 0;
  if (vf > topSpeed) vf = moveToward(vf, topSpeed, 12 * step);
  if (vf < -spec.reverseSpeed) vf = -spec.reverseSpeed;

  // Gieren: kinematisch über den Radstand, begrenzt durch den verfügbaren Seitengrip.
  const steerGain = 1 - state.wheelie * 0.65;
  const rawYawRate = -(vf / spec.wheelBase) * Math.tan(state.steerAngle) * steerGain;
  // Max. Querbeschleunigung in m/s²: auf der Straße rund 0,96 g, mit Handbremse darf das Heck weiter pendeln.
  const aLatMax = surface === 'offroad' ? 5.4 : handbrake ? 12.5 : 9.4 * gripMul;
  const maxYaw = aLatMax / Math.max(Math.abs(vf), 4.5);
  let yawTarget = clamp(rawYawRate, -maxYaw, maxYaw);
  if (handbrake && absVf > 4) yawTarget *= 1.25;
  state.yawRate += (yawTarget - state.yawRate) * (1 - Math.exp(-14 * step));
  if (absVf < 0.2) state.yawRate *= Math.exp(-10 * step);

  // Quergrip: Handbremse lädt zum Driften ein.
  const gripRate = handbrake ? spec.driftGrip : spec.grip * gripMul;
  vlat *= Math.exp(-gripRate * step);

  let vx = vf * fx + vlat * rx;
  let vz = vf * fz + vlat * rz;
  state.yaw += state.yawRate * step;

  let nx = state.x + vx * step;
  let nz = state.z + vz * step;
  state.collision = false;
  if (options.isBlocked && options.isBlocked(nx, nz)) {
    state.collision = true;
    if (!options.isBlocked(nx, state.z)) {
      nz = state.z;
      vx *= 0.65;
      vz *= 0.65;
    } else if (!options.isBlocked(state.x, nz)) {
      nx = state.x;
      vx *= 0.65;
      vz *= 0.65;
    } else {
      nx = state.x;
      nz = state.z;
      vx = -vx * 0.12;
      vz = -vz * 0.12;
      state.yawRate = 0;
    }
  }
  state.x = nx;
  state.z = nz;

  const nfx = Math.sin(state.yaw);
  const nfz = Math.cos(state.yaw);
  const nrx = -nfz;
  const nrz = nfx;
  state.vx = vx;
  state.vz = vz;
  state.speed = vx * nfx + vz * nfz;
  state.lateralSpeed = vx * nrx + vz * nrz;
  state.surface = surface;
  state.accelLong = (state.speed - prevSpeed) / step;

  state.wheelSpin += (state.speed / spec.wheelRadius) * step;

  // Reifenrutschen für Rauch, Staub und Quietschen.
  const slip = Math.abs(state.lateralSpeed);
  const lockSkid = handbrake && Math.abs(state.speed) > 2.5 ? 0.8 : 0;
  const targetSkid = Math.max(lockSkid, clamp((slip - 0.9) / 3.6, 0, 1));
  state.skid = moveToward(state.skid, targetSkid, (targetSkid > state.skid ? 6 : 3) * step);

  // Schräglage: Motorrad legt sich in die Kurve, Auto neigt sich leicht nach außen.
  const latAccel = state.speed * state.yawRate;
  if (spec.kind === 'motorcycle') {
    const leanAmount = clamp(Math.atan2(Math.abs(latAccel), GRAVITY * 1.15), 0, spec.maxLean);
    const leanTarget = -Math.sign(latAccel) * leanAmount;
    state.roll += (leanTarget - state.roll) * (1 - Math.exp(-8 * step));
  } else {
    const rollTarget = clamp(latAccel * 0.0024, -spec.maxLean, spec.maxLean);
    state.roll += (rollTarget - state.roll) * (1 - Math.exp(-7 * step));
  }
  const squat = clamp(state.accelLong * 0.0032, -0.04, 0.028);
  state.pitch = state.wheelie * 0.38 + squat;

  // Gang und Drehzahl
  state.gear = gearForSpeed(state.speed, spec);
  let targetRpm = rpmFor(state.speed, state.gear, spec, throttle);
  if (state.gear > 0) targetRpm = clamp(targetRpm + state.wheelie * 1400, spec.idleRpm, spec.redline);
  state.rpm += (targetRpm - state.rpm) * (1 - Math.exp(-8 * step));

  return state;
}

/** Führt mehrere feste Teilschritte aus, damit die Physik bei jedem Bild gleich bleibt. */
export function advanceVehicle(
  state: VehicleState,
  input: VehicleInput,
  dt: number,
  spec: VehicleSpec,
  options: StepOptions | ((nextX: number, nextZ: number) => StepOptions) = {},
): VehicleState {
  let remaining = clamp(dt, 0, 0.12);
  let steps = 0;
  while (remaining > 1e-6 && steps < MAX_STEPS_PER_FRAME) {
    const step = Math.min(FIXED_STEP, remaining);
    const probeX = state.x + state.vx * step;
    const probeZ = state.z + state.vz * step;
    const opts = typeof options === 'function' ? options(probeX, probeZ) : options;
    stepVehicle(state, input, step, spec, opts);
    remaining -= step;
    steps += 1;
  }
  return state;
}
