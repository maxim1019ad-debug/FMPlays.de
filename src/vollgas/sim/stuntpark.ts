/**
 * Vollgas v1.22: Stuntpark, Sprungschanzen und Flugphase.
 * Reine Daten und Rechenlogik ohne Three.js, damit Physik, Auftraege, Karte und Tests
 * dieselben Schanzen, Landeflaechen und Flugregeln nutzen.
 */


export type StuntRampId = 'small' | 'medium' | 'large' | 'old';
export type StuntMode = 'distance' | 'airshow' | 'container';

export interface StuntRamp {
  id: StuntRampId;
  label: string;
  /** Mitte der Schanze (x, z). */
  x: number;
  z: number;
  /** Fahrtrichtung der Schanze: yaw = 0 zeigt nach +Z, yaw = PI/2 nach +X. */
  yaw: number;
  length: number;
  width: number;
  height: number;
  /** Einheitsvektoren fuer Laengs- und Querrichtung. */
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  /** Unterkante (Anfang) der Schanze in Weltkoordinaten. */
  lowX: number;
  lowZ: number;
  /** Park-Schanze? (die alte Schanze an der Stadtrunde zaehlt nicht zum Park) */
  inPark: boolean;
}

export interface LandingRamp {
  x: number;
  z: number;
  length: number;
  width: number;
  height: number;
}

export interface StuntParkArea {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Asphaltflaeche des Stuntparks oestlich der Stadt. */
export const STUNTPARK_BOUNDS: StuntParkArea = { minX: 258, maxX: 482, minZ: -130, maxZ: 10 };
/** Zufahrt vom oestlichen Stadtring auf den Parkplatz. */
export const STUNTPARK_ENTRANCE: StuntParkArea = { minX: 190, maxX: 260, minZ: -75, maxZ: -43 };

/** Containerstapel auf der grossen Schanze (zwei Container uebereinander). */
export const STUNTPARK_CONTAINER = { x: 361, z: -34, halfX: 1.5, halfZ: 3.2, height: 5.18 } as const;

function makeRamp(
  id: StuntRampId,
  label: string,
  x: number,
  z: number,
  yaw: number,
  length: number,
  width: number,
  height: number,
  inPark: boolean,
): StuntRamp {
  const tx = Math.sin(yaw);
  const tz = Math.cos(yaw);
  const nx = -tz;
  const nz = tx;
  return {
    id,
    label,
    x,
    z,
    yaw,
    length,
    width,
    height,
    tx,
    tz,
    nx,
    nz,
    lowX: x - tx * (length / 2),
    lowZ: z - tz * (length / 2),
    inPark,
  };
}

const EAST = Math.PI / 2;
// Alte Schanze an der Stadtrunde (identisch mit STUNT_RAMP in missions.ts).
const oldPoint = { x: 64.0232266992022, z: 173.27522847308975 };
const oldYaw = 1.6281391767836433;

/** Drei grosse Schanzen im Park (klein 1,5 m, mittel 3 m, gross 5 m) plus alte Schanze. */
export const STUNTPARK_RAMPS: readonly StuntRamp[] = [
  makeRamp('small', 'Kleine Schanze', 310, -104, EAST, 9, 4.6, 1.5, true),
  makeRamp('medium', 'Mittlere Schanze', 318, -70, EAST, 11, 5.0, 3.0, true),
  makeRamp('large', 'Grosse Schanze', 332, -34, EAST, 15, 6.0, 5.0, true),
  makeRamp('old', 'Schanze Stadtrand', oldPoint.x, oldPoint.z, oldYaw, 5.2, 3.8, 1.05, false),
];

/** Doppelte Landung an der mittleren Schanze: zwei abfallende Landerampen. */
export const STUNTPARK_LANDINGS: readonly LandingRamp[] = [
  { x: 356, z: -70, length: 12, width: 6.2, height: 0.8 },
  { x: 382, z: -70, length: 14, width: 6.2, height: 1.0 },
];

export function getStuntRamp(id: StuntRampId): StuntRamp {
  return STUNTPARK_RAMPS.find((r) => r.id === id) ?? STUNTPARK_RAMPS[0]!;
}

function inArea(a: StuntParkArea, x: number, z: number, margin = 0): boolean {
  return x >= a.minX - margin && x <= a.maxX + margin && z >= a.minZ - margin && z <= a.maxZ + margin;
}

/** Parkflaeche inklusive Zufahrt (fuer Reservierung von Gebaeuden, Baeumen und Streuobjekten). */
export function inStuntReserved(x: number, z: number, margin = 0): boolean {
  return inArea(STUNTPARK_BOUNDS, x, z, margin) || inArea(STUNTPARK_ENTRANCE, x, z, margin);
}

/** Liegt der Punkt auf Asphalt oder Beton des Stuntparks? */
export function stuntSurfaceAt(x: number, z: number): 'road' | null {
  return inStuntReserved(x, z, 0.5) ? 'road' : null;
}

/** Hoehe der Schanzen und Landerampen an einem Punkt (0 ausserhalb). */
export function stuntSurfaceHeightAt(x: number, z: number): number {
  let best = 0;
  for (const r of STUNTPARK_RAMPS) {
    const dx = x - r.lowX;
    const dz = z - r.lowZ;
    const along = dx * r.tx + dz * r.tz;
    const lat = dx * r.nx + dz * r.nz;
    if (along < 0 || along > r.length || Math.abs(lat) > r.width / 2) continue;
    const h = (r.height * along) / r.length;
    if (h > best) best = h;
  }
  for (const l of STUNTPARK_LANDINGS) {
    const dx = x - l.x;
    const dz = z - l.z;
    if (dx < 0 || dx > l.length || Math.abs(dz) > l.width / 2) continue;
    const h = l.height * (1 - dx / l.length);
    if (h > best) best = h;
  }
  return best;
}

// ---------- Flugphase ----------

export const AIR_GRAVITY = 9.81;
/** Luftwiderstand (quadratisch): kleine Verzoegerung, damit die Weite mit dem Tempo waechst. */
export const AIR_DRAG = 0.0022;
/** Leichte Ausrichtung in der Luft (Radiant pro Sekunde). */
export const AIR_YAW_RATE = 0.85;
/** Mindesttempo fuer einen Absprung (m/s). */
export const MIN_TAKEOFF_SPEED = 8;
/** Aufsetzwinkel bis ~50 Grad und Tempo bis 29 m/s sind sauber. */
export const SAFE_DESCENT = 0.88;
export const SAFE_LANDING_SPEED = 29;
export const SAFE_YAW_ERROR = 0.32;
export const SAFE_ROLL = 0.28;

export interface FlightBody {
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  yaw: number;
}

/** Ein Flugschritt: Wurfparabel mit Luftwiderstand und leichter Ausrichtung ueber die Lenkung. */
export function stepFlight(b: FlightBody, dt: number, steer: number): FlightBody {
  const step = Math.max(0, Math.min(0.05, dt));
  if (step <= 0) return b;
  const speed = Math.hypot(b.vx, b.vy, b.vz);
  const drag = AIR_DRAG * speed;
  const vx = b.vx - (b.vx * drag) * step;
  const vz = b.vz - (b.vz * drag) * step;
  const vy = b.vy - (AIR_GRAVITY + b.vy * drag) * step;
  // Lenkung: links (steer -1) dreht den Wagen nach links (+yaw), rechts nach rechts.
  const yaw = b.yaw - Math.max(-1, Math.min(1, steer)) * AIR_YAW_RATE * step;
  return {
    x: b.x + vx * step,
    z: b.z + vz * step,
    y: b.y + vy * step,
    vx,
    vz,
    vy,
    yaw,
  };
}

/** Absprunggeschwindigkeit aus Tempo, Steigungswinkel der Schanze und Blickrichtung. */
export function takeoffVelocity(speed: number, ramp: StuntRamp): { vx: number; vz: number; vy: number } {
  const sinSlope = ramp.height / Math.hypot(ramp.length, ramp.height);
  const cosSlope = ramp.length / Math.hypot(ramp.length, ramp.height);
  const fwd = Math.max(0, speed);
  return {
    vx: Math.sin(ramp.yaw) * fwd * cosSlope,
    vz: Math.cos(ramp.yaw) * fwd * cosSlope,
    vy: fwd * sinSlope + 0.8,
  };
}

export interface LandingInput {
  /** Winkel zwischen Fahrzeug und Bewegungsrichtung (Radiant). */
  yawError: number;
  /** Schraeglage in Radiant. */
  roll: number;
  /** Aufsetzwinkel: atan2(-vy, horizontales Tempo). */
  descent: number;
  /** Tempo beim Aufsetzen (m/s). */
  speed: number;
  /** Container beruehrt? */
  contact?: boolean;
}

export interface LandingGrade {
  skew: boolean;
  hard: boolean;
  clean: boolean;
}

/** Bewertet die Landung: schief (Winkel/Schraeglage), zu hart (Tempo/Aufsetzwinkel) oder sauber. */
export function classifyLanding(input: LandingInput): LandingGrade {
  const skew = Math.abs(input.yawError) > SAFE_YAW_ERROR || Math.abs(input.roll) > SAFE_ROLL;
  const hard = input.descent > SAFE_DESCENT || input.speed > SAFE_LANDING_SPEED;
  const clean = !skew && !hard && input.contact !== true;
  return { skew, hard, clean };
}

/** Flugdauer und Weite fuer Tests und Vorschau (ohne Kollision). */
export function simulateJump(ramp: StuntRamp, speed: number, startY?: number, dt = 1 / 120): { distance: number; flightTime: number; peak: number } {
  const y0 = startY ?? ramp.height;
  const v = takeoffVelocity(speed, ramp);
  let b: FlightBody = { x: ramp.x + ramp.tx * (ramp.length / 2), z: ramp.z + ramp.tz * (ramp.length / 2), y: y0, vx: v.vx, vz: v.vz, vy: v.vy, yaw: ramp.yaw };
  const startX = b.x;
  const startZ = b.z;
  let peak = y0;
  let t = 0;
  for (let i = 0; i < 1200; i += 1) {
    b = stepFlight(b, dt, 0);
    t += dt;
    if (b.y > peak) peak = b.y;
    if (b.y <= 0 && b.vy < 0) break;
  }
  return { distance: Math.hypot(b.x - startX, b.z - startZ), flightTime: t, peak };
}
