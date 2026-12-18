/**
 * Reifen-Schaden (Plattfuß) – rein rechnerisch, ohne Three/DOM, damit es testbar ist.
 * Bit-Maske: fl = 1, fr = 2, rl = 4, rr = 8 (Reihenfolge wie in VehicleRig: fl x=+track, fr x=-track,
 * vorn = +wheelBase/2, hinten = -wheelBase/2).
 */

export type TireId = 'fl' | 'fr' | 'rl' | 'rr';

export const TIRE_IDS: readonly TireId[] = ['fl', 'fr', 'rl', 'rr'];
export const TIRE_BIT: Readonly<Record<TireId, number>> = { fl: 1, fr: 2, rl: 4, rr: 8 };
export const TIRE_RADIUS = 0.46;

export interface TireSpecLike {
  wheelBase: number;
  halfWidth: number;
}

export interface TirePose {
  x: number;
  z: number;
  heading: number;
  spec: TireSpecLike;
}

export interface TireWorldPos {
  x: number;
  y: number;
  z: number;
}

export interface TireHit {
  index: number;
  tire: TireId;
  bit: number;
  t: number;
  x: number;
  y: number;
  z: number;
}

export interface TireTarget {
  index: number;
  pose: TirePose;
  /** Bereits platte Reifen (Bit-Maske). */
  flatMask: number;
}

/** Lokale Radposition (x rechts/links, y Höhe, z vorn/hinten) relativ zur Fahrzeugmitte. */
export function tireLocalPosition(spec: TireSpecLike, tire: TireId): TireWorldPos {
  const track = Math.max(0.4, spec.halfWidth - 0.1);
  const axle = Math.max(0.6, spec.wheelBase * 0.5);
  const front = tire === 'fl' || tire === 'fr';
  const left = tire === 'fl' || tire === 'rl';
  return { x: left ? track : -track, y: TIRE_RADIUS, z: front ? axle : -axle };
}

/** Weltposition eines Reifens (gleiche Drehrichtung wie VehicleRig.localToWorld). */
export function tireWorldPosition(pose: TirePose, tire: TireId): TireWorldPos {
  const local = tireLocalPosition(pose.spec, tire);
  const sinH = Math.sin(pose.heading);
  const cosH = Math.cos(pose.heading);
  return {
    x: pose.x + local.x * cosH + local.z * sinH,
    y: local.y,
    z: pose.z - local.x * sinH + local.z * cosH,
  };
}

/** Strahl gegen eine Kugel um den Reifen; liefert t (>= 0) oder -1. */
export function raySphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  maxT: number,
): number {
  const mx = ox - cx;
  const my = oy - cy;
  const mz = oz - cz;
  const b = mx * dx + my * dy + mz * dz;
  const c = mx * mx + my * my + mz * mz - radius * radius;
  if (c > 0 && b > 0) return -1;
  const disc = b * b - c;
  if (disc < 0) return -1;
  let t = -b - Math.sqrt(disc);
  if (t < 0) t = 0;
  if (t > maxT) return -1;
  return t;
}

/**
 * Sucht den nächsten Reifen-Treffer eines Schusses (Richtung muss normalisiert sein).
 * Platte Reifen zählen nicht mehr.
 */
export function findTireHit(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  targets: readonly TireTarget[],
  maxDist = 60,
  radius = TIRE_RADIUS,
): TireHit | null {
  const len = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(len) || len < 1e-6 || !Number.isFinite(maxDist) || maxDist <= 0) return null;
  const nx = dx / len;
  const ny = dy / len;
  const nz = dz / len;
  let best: TireHit | null = null;
  for (let i = 0; i < targets.length; i += 1) {
    const target = targets[i]!;
    for (let tIdx = 0; tIdx < TIRE_IDS.length; tIdx += 1) {
      const tire = TIRE_IDS[tIdx]!;
      const bit = TIRE_BIT[tire];
      if ((target.flatMask & bit) !== 0) continue;
      const pos = tireWorldPosition(target.pose, tire);
      const t = raySphere(ox, oy, oz, nx, ny, nz, pos.x, pos.y, pos.z, radius, maxDist);
      if (t < 0) continue;
      if (best && t >= best.t) continue;
      best = {
        index: target.index,
        tire,
        bit,
        t,
        x: ox + nx * t,
        y: oy + ny * t,
        z: oz + nz * t,
      };
    }
  }
  return best;
}

/** Anzahl platter Reifen (0..4). */
export function flatTireCount(mask: number): number {
  let count = 0;
  let m = mask & 15;
  while (m !== 0) {
    count += m & 1;
    m >>= 1;
  }
  return count;
}

/** Höchstgeschwindigkeits-Faktor: 1 Reifen 0,78 · 2 → 0,6 · 3 → 0,5 · 4 → 0,42. */
export function flatTireTopSpeedMul(mask: number): number {
  const count = flatTireCount(mask);
  if (count === 0) return 1;
  return Math.max(0.42, 1 - 0.21 * count);
}

/** Beschleunigungs-Faktor: 1 Reifen 0,82 · 2 → 0,68 · 3 → 0,56 · 4 → 0,46. */
export function flatTireAccelMul(mask: number): number {
  const count = flatTireCount(mask);
  if (count === 0) return 1;
  return Math.max(0.46, 1 - 0.17 * count);
}

/**
 * Seitenzug: positiv = zieht nach rechts, negativ = nach links, 0 = ausgeglichen.
 * Rechte Reifen platt (fr/rr) → Zug nach rechts (+), linke → nach links (−).
 */
export function flatTirePull(mask: number): number {
  const right = ((mask & TIRE_BIT.fr) !== 0 ? 1 : 0) + ((mask & TIRE_BIT.rr) !== 0 ? 1 : 0);
  const left = ((mask & TIRE_BIT.fl) !== 0 ? 1 : 0) + ((mask & TIRE_BIT.rl) !== 0 ? 1 : 0);
  return (right - left) * 0.5;
}

/** Zusätzlicher Rollwiderstand durch plattes Gummi (m/s²). */
export function flatTireRollingDrag(mask: number): number {
  return flatTireCount(mask) * 0.85;
}
