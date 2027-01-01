import { KERB_WIDTH, ROAD_HALF_WIDTH, WORLD_RADIUS } from '../shared/constants.ts';
import { highwayRespawnPose, onHighway, onHighwayLink } from './highway.ts';
import type { SurfaceKind, VehiclePose } from './physics.ts';
import { districtSurfaceAt, nearDistrictRoad } from './districts.ts';
import { bergSurfaceAt } from './berg.ts';
import { stuntSurfaceAt } from './stuntpark.ts';

export interface TrackPoint {
  x: number;
  z: number;
  /** Tangente in Fahrtrichtung (normiert). */
  tx: number;
  tz: number;
  /** Rechte Normale in Fahrtrichtung (normiert). */
  nx: number;
  nz: number;
  /** Bogenlänge ab Start. */
  s: number;
}

export interface TrackPath {
  points: TrackPoint[];
  length: number;
}

export interface TrackHit {
  /** Abstand zur Streckenmitte in Metern. */
  dist: number;
  /** Vorzeichenbehafteter Versatz: positiv = rechts der Fahrtrichtung. */
  lateral: number;
  s: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  index: number;
}

/** Kontrollpunkte der geschlossenen Stadtrand-Runde (x nach Osten, z nach Süden). */
export const TRACK_CONTROL_POINTS: ReadonlyArray<readonly [number, number]> = [
  [-150, 160],
  [-40, 172],
  [80, 172],
  [170, 150],
  [226, 86],
  [230, 8],
  [178, -52],
  [104, -68],
  [58, -104],
  [40, -168],
  [-26, -200],
  [-118, -182],
  [-196, -122],
  [-232, -34],
  [-212, 68],
  [-186, 122],
];

const SAMPLES_PER_SEGMENT = 20;
const START_NEAR: readonly [number, number] = [-42, 172];
const RESPAWN_LANE = 3.2;

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function buildTrackPath(control: ReadonlyArray<readonly [number, number]>): TrackPath {
  const count = control.length;
  const raw: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < count; i += 1) {
    const p0 = control[(i - 1 + count) % count]!;
    const p1 = control[i]!;
    const p2 = control[(i + 1) % count]!;
    const p3 = control[(i + 2) % count]!;
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j += 1) {
      const t = j / SAMPLES_PER_SEGMENT;
      raw.push({ x: catmullRom(p0[0], p1[0], p2[0], p3[0], t), z: catmullRom(p0[1], p1[1], p2[1], p3[1], t) });
    }
  }
  const total = raw.length;
  const points: TrackPoint[] = [];
  let s = 0;
  for (let i = 0; i < total; i += 1) {
    const prev = raw[(i - 1 + total) % total]!;
    const cur = raw[i]!;
    const next = raw[(i + 1) % total]!;
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    // Rechte Normale in Fahrtrichtung: bei Blick nach +Z zeigt sie nach -X.
    const nx = -tz;
    const nz = tx;
    if (i > 0) {
      const last = raw[i - 1]!;
      s += Math.hypot(cur.x - last.x, cur.z - last.z);
    }
    points.push({ x: cur.x, z: cur.z, tx, tz, nx, nz, s });
  }
  const lastPoint = points[total - 1]!;
  const firstPoint = points[0]!;
  const length = lastPoint.s + Math.hypot(firstPoint.x - lastPoint.x, firstPoint.z - lastPoint.z);
  return { points, length };
}

export const TRACK_PATH: TrackPath = buildTrackPath(TRACK_CONTROL_POINTS);

/** Nächstgelegener Punkt auf der Strecke (projiziert auf alle Segmente). */
export function nearestOnTrack(x: number, z: number, path: TrackPath = TRACK_PATH): TrackHit {
  const pts = path.points;
  const count = pts.length;
  let bestDistSq = Infinity;
  let best: TrackHit | null = null;
  for (let i = 0; i < count; i += 1) {
    const a = pts[i]!;
    const b = pts[(i + 1) % count]!;
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz || 1;
    let t = ((x - a.x) * abx + (z - a.z) * abz) / lenSq;
    t = Math.min(1, Math.max(0, t));
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const dx = x - px;
    const dz = z - pz;
    const distSq = dx * dx + dz * dz;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      const segLen = Math.sqrt(lenSq);
      const tx = abx / segLen;
      const tz = abz / segLen;
      const nx = -tz;
      const nz = tx;
      const segS = a.s + (b.s >= a.s ? b.s - a.s : path.length - a.s) * t;
      best = {
        dist: Math.sqrt(distSq),
        lateral: dx * nx + dz * nz,
        s: segS,
        x: px,
        z: pz,
        tx,
        tz,
        nx,
        nz,
        index: i,
      };
    }
  }
  return best!;
}

/** Nebenstraßen, die von der Runde in die Stadt führen (Start auf der Streckenmitte). */
export interface SideRoad {
  id: 'allee' | 'ost' | 'diagonal';
  name: string;
  /** Kreuzung auf der Hauptstrecke. */
  x: number;
  z: number;
  /** Richtung in die Stadt hinein (normiert). */
  dx: number;
  dz: number;
  /** Länge ab Kreuzung bis zum Ende (Meter). */
  length: number;
  halfWidth: number;
  sidewalk: number;
  /** Bogenlänge der Kreuzung auf der Hauptstrecke. */
  s: number;
}

/** Zentraler Platz, an dem Allee und Diagonalstraße enden (v1.16: größer für den Drift-Platz). */
export const PLAZA = { x: -58, z: 20, radius: 31 } as const;

/**
 * Autohändler "Kurvenwerk" an der Nordgeraden (südlich der Straße, außerhalb der Runde).
 * Gebäude Mitte (x, z), Hof davor zur Straße hin, door = Eingang für Marker und Nähe.
 */
export const DEALER = {
  name: 'Kurvenwerk',
  x: 36,
  z: 201,
  w: 26,
  d: 10,
  courtX: 36,
  courtZ: 188.5,
  courtW: 28,
  courtD: 15,
  doorX: 36,
  doorZ: 195.2,
} as const;

/**
 * Werkstatt „Kurvenwerk“ (v1.25) westlich vom Autohaus an der Nordgeraden.
 * Gebäude Mitte (x, z), Hof davor zur Straße, door = Rolltor/Nähepunkt.
 */
export const WORKSHOP = {
  name: 'Werkstatt Kurvenwerk',
  x: 6,
  z: 199,
  w: 20,
  d: 12,
  courtX: 6,
  courtZ: 188,
  courtW: 22,
  courtD: 12,
  doorX: 6,
  doorZ: 193,
} as const;

/** Ab diesem Abstand zum Rolltor öffnet E (und der Handy-Knopf) die Werkstatt. */
export const WORKSHOP_NEAR_RADIUS = 9.5;

function sideRoad(
  id: SideRoad['id'],
  name: string,
  x: number,
  z: number,
  dx: number,
  dz: number,
  length: number,
  halfWidth: number,
  sidewalk: number,
): SideRoad {
  const len = Math.hypot(dx, dz) || 1;
  return { id, name, x, z, dx: dx / len, dz: dz / len, length, halfWidth, sidewalk, s: nearestOnTrack(x, z).s };
}

export const SIDE_ROADS: readonly SideRoad[] = [
  sideRoad('allee', 'Allee', -58, 171.1, 0, -1, 120.0, 4.6, 2.4),
  sideRoad('ost', 'Oststraße', 234.3, 29.6, -0.992, -0.125, 152, 4.2, 2.2),
  sideRoad('diagonal', 'Diagonalstraße', -203.1, -112.1, 0.7395, 0.6732, 164.5, 4.2, 2.2),
];

/** Zufahrt zu einem neuen Viertel (Hafen oder Altstadt), beginnt auf der Runde. */
export interface DistrictRoad {
  id: 'hafen' | 'altstadt';
  name: string;
  /** Kreuzung auf der Hauptstrecke (Mitte). */
  x: number;
  z: number;
  /** Richtung vom Ring in das Viertel (normiert). */
  dx: number;
  dz: number;
  /** Länge ab Ringmitte bis zum Viertel (Meter). */
  length: number;
  halfWidth: number;
  sidewalk: number;
  /** Bogenlänge der Kreuzung auf der Hauptstrecke. */
  s: number;
}

function districtRoad(id: DistrictRoad['id'], name: string, nearX: number, nearZ: number, toX: number, toZ: number, halfWidth: number, sidewalk: number): DistrictRoad {
  const hit = nearestOnTrack(nearX, nearZ);
  const dx = toX - hit.x;
  const dz = toZ - hit.z;
  const length = Math.hypot(dx, dz);
  return { id, name, x: hit.x, z: hit.z, dx: dx / length, dz: dz / length, length, halfWidth, sidewalk, s: hit.s };
}

/** Zufahrtsstraßen: vom Ring zuerst in den Hafen, dann in die Altstadt. */
export const DISTRICT_ROADS: readonly DistrictRoad[] = [
  districtRoad('hafen', 'Hafenzufahrt', 228.5, 55, 322, 128, 4.2, 2.0),
  districtRoad('altstadt', 'Altstadtgasse', -228.5, -2, -294, 4, 3.4, 1.4),
];

export type AnyRoad = SideRoad | DistrictRoad;
export const ALL_ROADS: readonly AnyRoad[] = [...SIDE_ROADS, ...DISTRICT_ROADS];

/** Abstand eines Punktes zur nächsten Nebenstraße (quer, 0 wenn außerhalb der Länge). */
export function sideRoadLateral(x: number, z: number, road: AnyRoad): { along: number; lateral: number } {
  const rx = x - road.x;
  const rz = z - road.z;
  const along = rx * road.dx + rz * road.dz;
  const lateral = Math.abs(rx * -road.dz + rz * road.dx);
  return { along, lateral };
}

/** true, wenn der Punkt im Korridor einer Nebenstraße liegt (mit Zusatzabstand margin). */
export function nearSideRoad(x: number, z: number, margin = 0): boolean {
  for (const road of ALL_ROADS) {
    const { along, lateral } = sideRoadLateral(x, z, road);
    if (along < -margin || along > road.length + margin) continue;
    if (lateral <= road.halfWidth + road.sidewalk + margin) return true;
  }
  if (nearDistrictRoad(x, z, margin)) return true;
  return false;
}

/** true, wenn der Punkt im Platz oder in dessen Randbereich liegt. */
export function inPlaza(x: number, z: number, margin = 0): boolean {
  const dx = x - PLAZA.x;
  const dz = z - PLAZA.z;
  const r = PLAZA.radius + margin;
  return dx * dx + dz * dz <= r * r;
}

/** Untergrund an einer Stelle: Straße, Bordstein oder Gelände. */
export function surfaceAt(x: number, z: number, path: TrackPath = TRACK_PATH): SurfaceKind {
  if (onHighway(x, z) || onHighwayLink(x, z)) return 'road';
  const hit = nearestOnTrack(x, z, path);
  if (hit.dist <= ROAD_HALF_WIDTH) return 'road';
  if (inPlaza(x, z)) return 'road';
  if (bergSurfaceAt(x, z)) return 'road';
  if (stuntSurfaceAt(x, z)) return 'road';
  const district = districtSurfaceAt(x, z);
  if (district) return district;
  for (const road of ALL_ROADS) {
    const { along, lateral } = sideRoadLateral(x, z, road);
    if (along < ROAD_HALF_WIDTH - 0.5 || along > road.length) continue;
    if (lateral <= road.halfWidth) return 'road';
    if (lateral <= road.halfWidth + road.sidewalk) return 'kerb';
  }
  if (hit.dist <= ROAD_HALF_WIDTH + KERB_WIDTH) return 'kerb';
  return 'offroad';
}

export function isWithinWorld(x: number, z: number): boolean {
  return x * x + z * z <= WORLD_RADIUS * WORLD_RADIUS;
}

// ---------- Ruck-Auslöser: Kanaldeckel und Zebrastreifen (Bordstein kommt über surfaceAt) ----------

/** Zebrastreifen auf der Runde: Abstand hinter dem Kreuzungsrand (wie in traffic.ts). */
const RING_ZEBRA_BACK = 3.4;
/** Zebrastreifen auf Nebenstraßen: Abstand von der Kreuzungsmitte (wie in traffic.ts). */
const SIDE_ZEBRA_ALONG = ROAD_HALF_WIDTH + KERB_WIDTH + 4.2;

/** Kanaldeckel auf der Runde und auf den Nebenstraßen (fest, damit Anzeige und Ruck übereinstimmen). */
export const MANHOLES: ReadonlyArray<{ x: number; z: number }> = (() => {
  const list: Array<{ x: number; z: number }> = [];
  let i = 0;
  for (let s = 26; s < TRACK_PATH.length - 10; s += 41.5) {
    const p = pointAtDistance(s);
    const lat = (i % 2 === 0 ? 1 : -1) * (2.5 + ((i * 7) % 17) / 10);
    list.push({ x: p.x + p.nx * lat, z: p.z + p.nz * lat });
    i += 1;
  }
  for (const road of ALL_ROADS) {
    for (let k = 0; k < 2; k += 1) {
      const along = ROAD_HALF_WIDTH + 14 + k * 46;
      if (along > road.length - 6) continue;
      const lat = (k % 2 === 0 ? 1 : -1) * road.halfWidth * 0.45;
      list.push({ x: road.x + road.dx * along - road.dz * lat, z: road.z + road.dz * along + road.dx * lat });
    }
  }
  return list;
})();

export interface ZebraJunction {
  s: number;
  half: number;
}

export type RumbleKind = 'zebra' | 'manhole';

/**
 * Was an dieser Stelle einen kurzen Ruck auslöst: Zebrastreifen oder Kanaldeckel.
 * Bordsteinkanten erkennt die Engine über den Wechsel von surfaceAt auf 'kerb'.
 */
export function roadRumbleAt(x: number, z: number, junctions: ReadonlyArray<ZebraJunction>): RumbleKind | null {
  for (let i = 0; i < MANHOLES.length; i += 1) {
    const m = MANHOLES[i]!;
    const dx = x - m.x;
    const dz = z - m.z;
    if (dx * dx + dz * dz < 0.45 * 0.45) return 'manhole';
  }
  const hit = nearestOnTrack(x, z);
  if (hit.dist <= ROAD_HALF_WIDTH) {
    for (let i = 0; i < junctions.length; i += 1) {
      const j = junctions[i]!;
      if (Math.abs(hit.s - (j.s - (j.half + RING_ZEBRA_BACK))) <= 1.5) return 'zebra';
      if (Math.abs(hit.s - (j.s + (j.half + RING_ZEBRA_BACK))) <= 1.5) return 'zebra';
    }
  }
  for (const road of ALL_ROADS) {
    const { along, lateral } = sideRoadLateral(x, z, road);
    if (lateral <= road.halfWidth && Math.abs(along - SIDE_ZEBRA_ALONG) <= 1.5) return 'zebra';
  }
  return null;
}

function lanePose(hit: TrackHit, lane = RESPAWN_LANE): VehiclePose {
  return {
    x: hit.x + hit.nx * lane,
    z: hit.z + hit.nz * lane,
    yaw: Math.atan2(hit.tx, hit.tz),
  };
}

/** Startplatz in der rechten Fahrspur auf der nördlichen Geraden. */
export function startPose(path: TrackPath = TRACK_PATH): VehiclePose {
  const hit = nearestOnTrack(START_NEAR[0], START_NEAR[1], path);
  return lanePose(hit);
}

/** Zurücksetzen: zurück auf die rechte Fahrspur, in Fahrtrichtung der Strecke. */
export function respawnPose(x: number, z: number, path: TrackPath = TRACK_PATH): VehiclePose {
  const hw = highwayRespawnPose(x, z);
  if (hw) return hw;
  return lanePose(nearestOnTrack(x, z, path));
}

/** Punkt auf der Strecke bei Bogenlänge s (für Laternen, Markierungen usw.). */
export function pointAtDistance(s: number, path: TrackPath = TRACK_PATH): TrackHit {
  const wrapped = ((s % path.length) + path.length) % path.length;
  const pts = path.points;
  let lo = 0;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid]!.s <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  const a = pts[lo]!;
  const b = pts[(lo + 1) % pts.length]!;
  const segLen = b.s >= a.s ? b.s - a.s : path.length - a.s;
  const t = segLen > 0 ? Math.min(1, Math.max(0, (wrapped - a.s) / segLen)) : 0;
  const x = a.x + (b.x - a.x) * t;
  const z = a.z + (b.z - a.z) * t;
  return {
    dist: 0,
    lateral: 0,
    s: wrapped,
    x,
    z,
    tx: a.tx,
    tz: a.tz,
    nx: a.nx,
    nz: a.nz,
    index: lo,
  };
}
