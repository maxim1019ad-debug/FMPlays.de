import type { VehicleSpec } from './vehicles.ts';
import { GRAVITY, SUSPENSION, axleLoads, pacejka, springStep } from './tires.ts';
import { gripFactor } from './weather.ts';

export type SurfaceKind = 'road' | 'kerb' | 'offroad';

/** Eingabe für ein Fahrzeug: Gas, Bremse, Lenkung (-1 links, +1 rechts), Handbremse. */
export interface VehicleInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  /** Gangwahl: 'D' = Automatik vorwaerts, -1 = R, 0 = N (Leerlauf), 1..6 = fester manueller Gang. */
  gearSelector?: number | 'D';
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
  /** Federungsgeschwindigkeiten für Wanken und Nicken. */
  rollVel: number;
  pitchVel: number;
  /** Restzeit der Zugkraftunterbrechung beim Gangwechsel in Sekunden. */
  shiftTimer: number;
  /** Kurzer Ruck von Bordstein, Zebrastreifen oder Kanaldeckel (0..1, klingt ab). */
  bump: number;
  /** Akkumulator der festen Schrittweite 1/60 s. */
  accumulator: number;
  /** Radlasten vorn/hinten in Newton (für Anzeige und Tests). */
  frontLoad: number;
  rearLoad: number;
}

export interface StepOptions {
  surface?: SurfaceKind;
  /** Nasse Fahrbahn (Regen): weniger Haftung, längerer Bremsweg, leichteres Rutschen. */
  wet?: boolean;
  /** true, wenn an dieser Stelle eine Wand, ein Haus oder die Weltgrenze steht. */
  isBlocked?: (x: number, z: number) => boolean;
  /** v1.21: Steigung in Fahrtrichtung (positiv = bergauf, z. B. 0.12 fuer 12 %). */
  grade?: number;
}

/** Feste Physik-Schrittweite: 1/60 s. */
export const FIXED_STEP = 1 / 60;
/** Höchstens so viele Schritte pro Bild (0,1 s), damit ein Hänger nicht nachsimuliert. */
const MAX_STEPS_PER_FRAME = 6;
const GEAR_EXP = 1.1;
/** Maximaler Lenkwinkel in Radiant. */
export const MAX_STEER = 0.5;
const DRIVE_EFFICIENCY = 0.9;
const ROLL_RESIST = 0.014;
const SHIFT_TIME = 0.12;
const REVERSE_SHIFT_TIME = 0.2;

const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));

const moveToward = (current: number, target: number, maxDelta: number): number => {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
};

export function makeInput(partial: Partial<VehicleInput> = {}): VehicleInput {
  return { throttle: 0, brake: 0, steer: 0, handbrake: false, gearSelector: 'D', ...partial };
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
    rollVel: 0,
    pitchVel: 0,
    shiftTimer: 0,
    bump: 0,
    accumulator: 0,
    frontLoad: 0,
    rearLoad: 0,
  };
}

export function resetVehicleState(state: VehicleState, pose: VehiclePose, spec: VehicleSpec): VehicleState {
  const fresh = createVehicleState(pose);
  fresh.rpm = spec.idleRpm;
  fresh.gear = gearForSpeed(0, spec);
  const loads = axleLoads(spec.mass, spec.frontWeight, spec.cgHeight, spec.wheelBase, 0);
  fresh.frontLoad = loads.front;
  fresh.rearLoad = loads.rear;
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

/**
 * Gangwechsel mit Hysterese: hochschalten knapp über der Gangoberkante, runterschalten
 * erst deutlich darunter. Verhindert Pendeln zwischen zwei Gängen an der Grenze.
 */
export function shiftGear(speed: number, current: number, spec: VehicleSpec): number {
  if (speed < -0.4) return -1;
  let gear = clamp(Math.floor(current), 1, spec.gears);
  const upperOf = (g: number) => Math.pow(g / spec.gears, GEAR_EXP) * spec.maxSpeed;
  // v1.30: Frueh hochschalten (94 % der Gangoberkante, rund 136 km/h im dritten Gang
  // beim voll getunten Gipfel GT), damit die Automatik nicht am Drehzahlbegrenzer haengt.
  // Runterschalten erst deutlich tiefer (84 %), damit die Gaenge nicht springen.
  while (gear < spec.gears && speed > upperOf(gear) * 0.94 && upperOf(gear) > 0.5) gear += 1;
  while (gear > 1 && speed < upperOf(gear - 1) * 0.84) gear -= 1;
  return gear;
}

/** Meter pro Motorumdrehung. */
function perRpm(spec: VehicleSpec): number {
  return (2 * Math.PI * spec.wheelRadius) / 60;
}

/**
 * Gesamtübersetzung eines Gangs: Drehzahl = Radgeschwindigkeit * Übersetzung / (2*pi*R/60).
 * Oberkante des Gangs (aus gearForSpeed) fällt auf die Rothzahl.
 */
export function totalRatioForGear(gear: number, spec: VehicleSpec): number {
  const unit = perRpm(spec);
  if (gear === 0) return 1;
  if (gear < 0) return (0.55 * spec.redline * unit) / Math.max(spec.reverseSpeed, 0.5);
  const safeGear = clamp(Math.floor(gear), 1, spec.gears);
  const upper = Math.pow(safeGear / spec.gears, GEAR_EXP) * spec.maxSpeed;
  return (spec.redline * unit) / Math.max(upper, 0.5);
}

/** Normiertes Motordrehmoment über Drehzahl (0 = Leerlauf, 1 = Rothzahl). */
export function torqueFactor(rpmNorm: number): number {
  const x = clamp(rpmNorm, 0, 1);
  const peak = 0.62;
  if (x < peak) return 0.62 + 0.38 * Math.sin((x / peak) * Math.PI * 0.5);
  const t = (x - peak) / (1 - peak);
  return 1 - 0.28 * t * t;
}

/** Motordrehzahl für HUD und Sound: feste Übersetzung je Gang, Kupplung hebt im Stand auf Launch-Drehzahl. */
export function rpmFor(speed: number, gear: number, spec: VehicleSpec, throttle = 0): number {
  const idle = spec.idleRpm;
  const redline = spec.redline;
  if (gear === 0) return idle + clamp(throttle, 0, 1) * 0.35 * (redline - idle);
  if (gear < 0) {
    const frac = clamp(Math.abs(speed) / Math.max(spec.reverseSpeed, 0.1), 0, 1);
    return idle + (redline * 0.55 - idle) * frac;
  }
  const unit = perRpm(spec);
  const rolling = (Math.max(speed, 0) * totalRatioForGear(gear, spec)) / unit;
  const launch = idle + clamp(throttle, 0, 1) * 0.34 * (redline - idle);
  return clamp(Math.max(rolling, launch), idle, redline);
}

/** Lenkeinschlag bei einem Tempo: mit Tempo deutlich kleiner, bei 200 km/h nur noch wenige Grad. */
export function steerLimit(spec: VehicleSpec, speedMs: number): number {
  const v = Math.abs(speedMs);
  const ratio = clamp(v / spec.maxSpeed, 0, 1);
  const speedSteer = 1 - (1 - spec.steerHighSpeedFactor) * Math.pow(ratio, 0.7);
  const base = Math.min(spec.steerMax, MAX_STEER);
  // Kinematische Grenze: langsam darf voll gelenkt werden (enge 90-Grad-Kurven),
  // mit steigendem Tempo wird die Querbeschleunigung sanft auf 66 % zurückgenommen
  // (v1.16: voller Lenkeinschlag bei 130 km/h schießt nicht mehr über).
  const highSpeedT = clamp((v - 10) / 28, 0, 1);
  const highSpeedEase = highSpeedT * highSpeedT * (3 - 2 * highSpeedT);
  const latDesign = spec.tire.mu * GRAVITY * 0.55 * (1 - 0.34 * highSpeedEase);
  const kinLimit = (spec.wheelBase * latDesign) / Math.max(v * v, 1.2);
  return Math.min(base * speedSteer, base, kinLimit);
}

/** Luftwiderstandsfaktor so, dass volle Leistung im höchsten Gang genau die Höchstgeschwindigkeit ergibt. */
function aeroFactor(spec: VehicleSpec): number {
  const ratioTop = totalRatioForGear(spec.gears, spec);
  const torqueTop = spec.vehicleClass === 'Elektro' ? 1 : torqueFactor(1);
  const forceTop = (spec.torquePeak * torqueTop * DRIVE_EFFICIENCY * ratioTop) / spec.wheelRadius;
  const roll = spec.mass * GRAVITY * ROLL_RESIST;
  const excess = Math.max(0.1, forceTop - roll);
  return Math.max(0.02, excess / Math.max(1, spec.maxSpeed * spec.maxSpeed));
}

/** Ein Physikschritt mit der festen Schrittweite 1/60 s (Tests dürfen kleiner laufen). */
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
  const g = GRAVITY;
  const mass = spec.mass;
  const tire = spec.tire;
  // Handling pro Klasse: Kleinwagen stabil und gutmuetig, staerkere Klassen mehr Grip und stabileres Heck.
  const cls = spec.vehicleClass;
  const isEV = cls === 'Elektro';
  const classGrip = spec.kind === 'motorcycle' ? 1.0 : cls === 'Kleinwagen' ? 1.02 : cls === 'Limousine' ? 1.07 : cls === 'Sportwagen' ? 1.14 : cls === 'SUV' || cls === 'Geländewagen' ? 1.06 : cls === 'Elektro' ? 1.05 : 1.03;
  const baseStability = spec.kind === 'motorcycle' ? 0.7 : cls === 'Kleinwagen' ? 1.7 : cls === 'Limousine' ? 1.45 : cls === 'Sportwagen' ? 1.35 : cls === 'SUV' || cls === 'Geländewagen' ? 1.5 : cls === 'Elektro' ? 1.4 : 1.3;
  // v1.25: Fahrwerk-Tuning wirkt auf Dämpfung, Wanken und Hochtempo-Stabilität.
  const chassisDamping = Math.max(0.2, spec.chassisDamping ?? 1);
  const chassisAntiRoll = Math.max(0.2, spec.chassisAntiRoll ?? 1);
  const highSpeedStability = Math.max(0.2, spec.highSpeedStability ?? 1);
  const highSpeedAmount = clamp(Math.abs(state.speed) / 30, 0, 1);
  const stability = baseStability * (1 + (highSpeedStability - 1) * highSpeedAmount);

  const fx = Math.sin(state.yaw);
  const fz = Math.cos(state.yaw);
  const rx = -fz;
  const rz = fx;
  let vf = state.vx * fx + state.vz * fz;
  let vlat = state.vx * rx + state.vz * rz;
  const absVf = Math.abs(vf);
  const dirVf = absVf > 0.05 ? Math.sign(vf) : 0;

  // ---------- Lenkung: mit Tempo kleiner, Aufbau/Rücklauf, Gegenlenken möglich ----------
  const targetSteer = steerIn * steerLimit(spec, vf);
  const sameDir = Math.sign(targetSteer) === Math.sign(state.steerAngle) || state.steerAngle === 0;
  const growing = Math.abs(targetSteer) > Math.abs(state.steerAngle) && sameDir;
  state.steerAngle = moveToward(state.steerAngle, targetSteer, (growing ? spec.steerRate : spec.steerReturn) * step);
  const delta = state.steerAngle;
  const cosD = Math.cos(delta);
  const sinD = Math.sin(delta);

  // ---------- Wheelie (nur Motorrad) ----------
  let wheelieTarget = 0;
  if (spec.wheeliePower > 0 && (state.gear === 1 || (state.wheelie > 0.2 && state.gear > 0)) && !handbrake && throttle > 0.5 && vf > 0.5 && brake < 0.1) {
    const band = clamp(1 - vf / (spec.maxSpeed * 0.45), 0, 1);
    // Uebermaessiges Gas hebt das Vorderrad weiter, bis das Motorrad ueberschlaegt.
    const over = state.wheelie > 0.68 && throttle > 0.88 ? 0.28 : 0;
    wheelieTarget = clamp(spec.wheeliePower * throttle * band + over, 0, 1);
  }
  state.wheelie = moveToward(state.wheelie, wheelieTarget, (wheelieTarget > state.wheelie ? 1.5 : 2.2) * step);
  // Balance: Bei zu viel Gas kippt das Motorrad ueber den Kipppunkt, Vorderrad knallt runter.
  if (state.wheelie >= 0.995 && throttle > 0.9 && vf > 3) {
    state.wheelie = Math.max(0.08, state.wheelie - 3.2 * step);
    state.pitchVel -= 1.4 * step;
  }

  // ---------- Gang: Automatik, Rückwärtsgang erst bei Stillstand ----------
  const prevGear = state.gear;
  const selector = input.gearSelector ?? 'D';
  let gear: number;
  if (selector === 'D') {
    // Automatik vorwaerts. R wird nur ueber die R-Taste gewaehlt, nie durch Bremsen.
    gear = shiftGear(Math.max(vf, 0), state.gear > 0 ? state.gear : 1, spec);
    if (state.gear < 0 && vf > 0.3) gear = 0;
  } else if (selector === 0) {
    gear = 0;
  } else if (selector < 0) {
    // Rueckwaertsgang erst, wenn das Auto fast steht; sonst neutral bremsen lassen.
    gear = vf > 0.6 ? 0 : -1;
  } else {
    gear = clamp(Math.floor(selector), 1, spec.gears);
  }
  if (gear !== state.gear) {
    state.gear = gear;
    // Elektro: ein Gang, kein Schaltmoment, volle Kraft bleibt sofort an.
    if (!isEV) {
      const duration = gear > 0 && prevGear > 0 ? SHIFT_TIME : REVERSE_SHIFT_TIME;
      state.shiftTimer = Math.max(state.shiftTimer, duration);
    }
  }
  if (state.shiftTimer > 0) state.shiftTimer = Math.max(0, state.shiftTimer - step);

  // ---------- Radlasten (mit Lastverlagerung aus dem letzten Schritt) ----------
  const load = axleLoads(mass, spec.frontWeight, spec.cgHeight, spec.wheelBase, state.accelLong);
  state.frontLoad = load.front;
  state.rearLoad = load.rear;
  const surfaceMu = (surface === 'offroad' ? 0.62 : surface === 'kerb' ? 0.93 : 1) * gripFactor(options.wet === true);
  const mu = tire.mu * classGrip * surfaceMu;
  const frontGrip = 1 - state.wheelie * 0.88;
  const Df = mu * load.front * frontGrip;
  // ABS-artig: hinten bleibt beim Bremsen mindestens 30 % Last fuer stabile Seitenfuehrung.
  const rearSafe = Math.max(load.rear, load.total * 0.3);
  // v1.16: Handbremse nimmt dem Heck Grip (0.45 statt 0.5), damit der Wagen
  // auch mit Tastatur quer kommt und nicht nur geradeaus bremst.
  const Dr = mu * rearSafe * (handbrake ? 0.45 : 1);
  const aDist = spec.wheelBase * (1 - spec.frontWeight);
  const bDist = spec.wheelBase * spec.frontWeight;
  const Iz = Math.max(1, mass * aDist * bDist);

  // ---------- Antrieb und Bremsen ----------
  const rpmNorm = clamp((state.rpm - spec.idleRpm) / Math.max(1, spec.redline - spec.idleRpm), 0, 1);
  const gearRatio = state.gear === 0 ? 1 : state.gear < 0 ? totalRatioForGear(-1, spec) : totalRatioForGear(Math.max(gear, 1), spec);
  const torqueNorm = isEV ? 1 : torqueFactor(rpmNorm);
  const engineForce = (spec.torquePeak * torqueNorm * DRIVE_EFFICIENCY * gearRatio) / spec.wheelRadius;
  let driveForce = 0;
  let brakeFront = 0;
  let brakeRear = 0;
  const brakeMax = mu * load.total * (spec.brakeBoost ?? 1);
  if (state.gear < 0) {
    // Rueckwaertsgang: Gas faehrt rueckwaerts, Bremse bremst.
    if (throttle > 0.01 && state.shiftTimer <= 0 && vf > -spec.reverseSpeed * 0.98) driveForce = -throttle * Math.min(engineForce, brakeMax * 0.85);
  } else if (state.gear > 0) {
    if (throttle > 0.01 && state.shiftTimer <= 0) {
      driveForce = throttle * engineForce;
      driveForce = Math.min(driveForce, brakeMax * 0.95);
      const top = spec.maxSpeed * (surface === 'offroad' ? spec.offroadFactor : 1);
      if (vf > top) driveForce *= clamp(1 - (vf - top) / 2, 0, 1);
    }
  }
  // ABS: Bremse nie ueber die Haftgrenze treiben, damit die Raeder nicht blockieren und das Auto gerade bleibt.
  if (brake > 0.01 && Math.abs(vf) > 0.05) {
    const demand = brake * brakeMax * 1.35;
    const boost = spec.brakeBoost ?? 1;
    brakeFront = Math.min(demand * spec.brakeBias, Df * Math.min(0.995, 0.9 * boost));
    brakeRear = Math.min(demand * (1 - spec.brakeBias), Dr * Math.min(0.95, 0.84 * boost));
  }
  // v1.16: Handbremse bremst nicht mehr künstlich (vorher brakeMax * 1.2), damit das Tempo fuer Driftpunkte bleibt.

  const frontDemand = driveForce * spec.driveBias - dirVf * brakeFront;
  const rearDemand = driveForce * (1 - spec.driveBias) - dirVf * brakeRear;

  // ---------- Querkräfte über Schräglaufwinkel (Pacejka-lite) ----------
  const vfSafe = Math.max(absVf, 0.8);
  // v1.16: Reifen greifen schon ab Schrittgeschwindigkeit voll (vorher erst ab 10 m/s);
  // sonst war der Wendekreis bei 20-35 km/h real rund 35 m statt der berechneten 10-19 m.
  const lowBlend = clamp(absVf / 3, 0, 1);
  const vLatF = vlat - aDist * state.yawRate;
  const vLatR = vlat + bDist * state.yawRate;
  const vLongW = vf * cosD + vLatF * sinD;
  const vLatW = -vf * sinD + vLatF * cosD;
  const slipF = vLatW / Math.max(Math.abs(vLongW), 0.8);
  const slipR = vLatR / vfSafe;
  const FyfW = -pacejka(slipF, Df * lowBlend, tire.bLat, tire.cLat, tire.e);
  const Fyr = -pacejka(slipR, Dr * lowBlend, tire.bLat, tire.cLat, tire.e);

  // ---------- Längskräfte je Achse, begrenzt durch die Reibungsellipse ----------
  const ellipse = (D: number, Fy: number): number => Math.sqrt(Math.max(0, D * D - Math.min(D * D, Fy * Fy)));
  const availF = ellipse(Df, FyfW);
  const availR = ellipse(Dr, Fyr);
  // Längsschlupf so, dass die Pacejka-Kurve bei kleiner Anforderung linear mit der Anforderung steigt
  // (Anfangssteigung D*B*C) und nahe der Haftgrenze sättigt.
  const longStiff = Math.max(1, tire.bLong * tire.cLong);
  const longSlip = (demand: number, D: number): number => (D > 1 ? clamp(demand / (D * longStiff), -0.6, 0.6) : 0);
  const FxF = clamp(pacejka(longSlip(frontDemand, Df), Df, tire.bLong, tire.cLong, tire.e), -availF, availF);
  const FxR = clamp(pacejka(longSlip(rearDemand, Dr), Dr, tire.bLong, tire.cLong, tire.e), -availR, availR);

  // Roll- und Luftwiderstand.
  const aero = aeroFactor(spec);
  const rollResist = surface === 'offroad' ? mass * g * 0.11 : mass * g * ROLL_RESIST;
  const rollForce = -clamp(vf / 0.6, -1, 1) * rollResist;
  const dragForce = -aero * vf * absVf;

  // Kraft des Vorderrads steht schräg: Anteil in Längs- und Querrichtung.
  const FfLat = FyfW * cosD;
  const FfLong = -FyfW * sinD;
  // Elektro: sanfte Rekuperations-Bremse beim Gaswegnehmen (fühlt sich wie Motorbremse an).
  const regenForce = isEV && state.gear > 0 && throttle < 0.03 && brake < 0.03 && vf > 1.2 ? -clamp(vf / 5, 0, 1) * mass * g * 0.04 : 0;
  // v1.21: Bergsteigung als Gewichtskraft langs der Fahrbahn: bergauf weniger Schub, bergab mehr Tempo,
  // und die Bremse muss zusaetzlich gegen das Gefaelle arbeiten.
  const grade = clamp(options.grade ?? 0, -0.2, 0.2);
  const slopeForce = -mass * g * grade;
  const F_long = FxF + FxR + FfLong + rollForce + dragForce + regenForce + slopeForce;
  const F_lat = FfLat + Fyr;

  // ---------- Integration von Längs-, Quer- und Gierbewegung ----------
  const yawTorque = -aDist * FfLat + bDist * Fyr;
  state.yawRate += (yawTorque / Iz) * step;
  vf += (F_long / mass - vlat * state.yawRate) * step;
  vlat += (F_lat / mass + vf * state.yawRate) * step;
  // v1.16: Handbremse laesst das Heck bis ca. 33 Grad Querwinkel driften; danach
  // bleibt der Winkel stehen und das Tempo erhalten – so ist Driften mit Tastatur beherrschbar.
  if (handbrake) {
    const total = Math.hypot(vf, vlat);
    if (total > 4 && Math.abs(vf) > 0.1) {
      const slipNow = Math.atan2(vlat, Math.abs(vf));
      const maxSlip = 0.58;
      if (Math.abs(slipNow) > maxSlip) {
        const fwdSign = Math.sign(vf);
        vf = fwdSign * total * Math.cos(maxSlip);
        vlat = Math.sign(slipNow) * total * Math.sin(maxSlip);
      }
    }
  }
  // Stabilitaetsregelung: Bremen geradeaus darf nicht auskeilen, Heck bleibt pro Klasse ruhiger.
  if (!handbrake && absVf > 1) {
    const brakeStab = brake * (1 - Math.min(0.85, Math.abs(steerIn) * 0.8));
    const damp = (0.35 + (stability - 1) * 0.9) * step;
    state.yawRate *= Math.exp(-damp);
    if (brakeStab > 0) {
      state.yawRate *= Math.exp(-stability * 3.2 * brakeStab * step);
      vlat *= Math.exp(-(stability > 1.4 ? 2.6 : 1.6) * brakeStab * step);
    }
  } else if (handbrake && absVf > 1) {
    // v1.16: Handbremse laesst das Heck driften, ohne dass der Wagen sofort ausbricht.
    state.yawRate *= Math.exp(-1.5 * step);
  }

  // Bei Schrittgeschwindigkeit kinematisch lenken (Parken, Rangieren) und Gieren beruhigen.
  if (absVf < 3) {
    const kin = -(vf / spec.wheelBase) * Math.tan(delta) * (1 - state.wheelie * 0.65);
    const blend = 1 - absVf / 3;
    state.yawRate += (kin - state.yawRate) * (1 - Math.exp(-10 * blend * step));
    vlat *= Math.exp(-6 * blend * step);
  }
  if (absVf < 0.2 && throttle === 0 && brake === 0) {
    state.yawRate *= Math.exp(-8 * step);
    vlat *= Math.exp(-8 * step);
  }
  if (handbrake && absVf < 1.2) {
    // Handbremse im Stand: kein Kreisel auf der Stelle.
    state.yawRate *= Math.exp(-12 * step);
  }

  // Rückwärts begrenzen.
  if (vf < -spec.reverseSpeed) vf = -spec.reverseSpeed;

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

  // ---------- Rutschen für Rauch, Staub und Quietschen ----------
  const latSlipRatio = Math.abs(vlat) / Math.max(absVf, 2);
  const skidLat = clamp((latSlipRatio - 0.12) / 0.33, 0, 1);
  const driveExcess = state.gear < 0 ? 0 : clamp((Math.max(0, driveForce) / Math.max(brakeMax, 1) - 1) * 0.9, 0, 1);
  const brakeExcess = clamp((brake * (state.gear >= 0 ? 1.5 : 0) - 1) * 0.7, 0, 1) * (absVf > 3 ? 1 : 0);
  const lockSkid = handbrake && absVf > 2.5 ? 0.8 : 0;
  const targetSkid = Math.max(lockSkid, Math.max(skidLat, Math.max(driveExcess, brakeExcess)));
  state.skid = moveToward(state.skid, targetSkid, (targetSkid > state.skid ? 6 : 3) * step);

  // ---------- Wanken, Nicken, Schräglage ----------
  const latAccel = F_lat / mass;
  const aLongNow = state.accelLong;
  if (spec.kind === 'motorcycle') {
    const leanAmt = clamp(Math.atan2(Math.abs(latAccel), g * 1.15), 0, spec.maxLean);
    const leanTarget = Math.sign(latAccel) * leanAmt;
    state.roll += (leanTarget - state.roll) * (1 - Math.exp(-8 * step));
    state.rollVel = 0;
    const dive = clamp(-aLongNow * 0.009, 0, 0.11) * (vf > 1 ? 1 : 0);
    const squat = clamp(aLongNow * 0.002, 0, 0.02);
    const pitchTarget = state.wheelie * 0.58 - dive + squat;
    const res = springStep(state.pitch, state.pitchVel, pitchTarget, step, SUSPENSION.omegaPitch, SUSPENSION.damping);
    state.pitch = clamp(res.value, -0.14, 0.62);
    state.pitchVel = res.velocity;
  } else {
    const halfTrack = Math.max(0.5, spec.trackWidth / 2);
    const antiRoll = Math.min(0.95, SUSPENSION.antiRoll * chassisAntiRoll);
    const maxRoll = Math.atan(SUSPENSION.travel / halfTrack) * (1 - antiRoll * 0.5);
    const rollTarget = -Math.sign(latAccel) * maxRoll * clamp(Math.abs(latAccel) / (g * tire.mu * 0.85), 0, 1);
    const damping = SUSPENSION.damping * chassisDamping;
    const rollRes = springStep(state.roll, state.rollVel, rollTarget, step, SUSPENSION.omegaRoll, damping);
    state.roll = clamp(rollRes.value, -maxRoll * 1.25, maxRoll * 1.25);
    state.rollVel = rollRes.velocity;
    const maxPitch = (SUSPENSION.travel / spec.wheelBase) * 1.1;
    const pitchTarget = clamp(aLongNow * 0.0035, -maxPitch, maxPitch * 0.8);
    const pitchRes = springStep(state.pitch, state.pitchVel, pitchTarget, step, SUSPENSION.omegaPitch, damping);
    state.pitch = clamp(pitchRes.value, -maxPitch * 1.3, maxPitch * 1.2);
    state.pitchVel = pitchRes.velocity;
  }

  // ---------- Ruck von Bordstein, Zebrastreifen oder Kanaldeckel ----------
  if (state.bump > 0.001) state.bump *= Math.exp(-7 * step);
  else state.bump = 0;

  // ---------- Drehzahl ----------
  let targetRpm = rpmFor(state.speed, state.gear, spec, throttle);
  if (state.gear > 0 && state.wheelie > 0) targetRpm = clamp(targetRpm + state.wheelie * 1400, spec.idleRpm, spec.redline);
  state.rpm += (targetRpm - state.rpm) * (1 - Math.exp(-10 * step));

  return state;
}

/**
 * Führt die Physik mit fester Schrittweite 1/60 s über einen Akkumulator aus.
 * Egal ob 30 oder 120 Bilder pro Sekunde ankommen: es werden ganze 1/60-Schritte gerechnet,
 * der Rest bleibt im Akkumulator.
 */
export function advanceVehicle(
  state: VehicleState,
  input: VehicleInput,
  dt: number,
  spec: VehicleSpec,
  options: StepOptions | ((nextX: number, nextZ: number) => StepOptions) = {},
): VehicleState {
  state.accumulator += clamp(dt, 0, 0.1);
  let steps = 0;
  while (state.accumulator >= FIXED_STEP - 1e-9 && steps < MAX_STEPS_PER_FRAME) {
    const probeX = state.x + state.vx * FIXED_STEP;
    const probeZ = state.z + state.vz * FIXED_STEP;
    const opts = typeof options === 'function' ? options(probeX, probeZ) : options;
    stepVehicle(state, input, FIXED_STEP, spec, opts);
    state.accumulator -= FIXED_STEP;
    steps += 1;
  }
  // Nach einem langen Hänger nicht mehrere Sekunden nachholen.
  if (state.accumulator > FIXED_STEP) state.accumulator = 0;
  return state;
}
