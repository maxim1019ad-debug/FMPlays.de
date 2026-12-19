/**
 * Reiner Plan für das Berggebiet östlich der Stadt (ohne Three/DOM, testbar).
 *
 * - Bergtunnel durch einen Berg am östlichen Stadtrand (x = 800 … 925, z = -160).
 * - Bergstraße mit Serpentinen und zwei Aussichtspunkten über der Stadt.
 * - Schotterpiste ins Gelände mit Sprüngen und einer Hütte am Ende.
 */
import type { DistrictId, RoadKind, Vec2 } from '../world/types';

export type OutskirtsPoiKind = 'landmark' | 'fun' | 'stunt';

export const OUTSKIRTS_MIN_X = 800;
export const OUTSKIRTS_MAX_X = 1240;
export const OUTSKIRTS_MIN_Z = -620;
export const OUTSKIRTS_MAX_Z = 420;

/** Bergtunnel: gerade Ost-West-Achse bei z = -160. */
export const TUNNEL = {
  x0: 800,
  x1: 925,
  z: -160,
  halfWidth: 5.5,
  wallHeight: 5.6,
  curbWidth: 0.7,
  approachWestX: 796,
  approachEastX: 980,
  portalWidth: 16,
} as const;

/** Bergrücken (Gauß-Kamm) um den Tunnel. */
export const MOUNTAIN_RIDGE = { x: 845, z: -160, rx: 90, rz: 170, height: 40 } as const;

/** Bergstraße (Serpentinen), Breite in Metern. */
export const MOUNTAIN_ROAD_WIDTH = 6.4;

export interface OutskirtsRoadPoint {
  x: number;
  z: number;
  y: number;
}

/** Bergstraße: Start am Tunnelausgang, Serpentinen hinauf zu zwei Aussichtspunkten. */
export const MOUNTAIN_ROAD: readonly OutskirtsRoadPoint[] = [
  { x: 975, z: -160, y: 0.8 },
  { x: 992, z: -125, y: 2.0 },
  { x: 980, z: -88, y: 3.5 },
  { x: 945, z: -70, y: 5.2 },
  { x: 915, z: -82, y: 7.2 },
  { x: 905, z: -112, y: 9.5 },
  { x: 925, z: -138, y: 11.8 },
  { x: 955, z: -128, y: 14.0 },
  { x: 950, z: -90, y: 16.2 },
  { x: 920, z: -62, y: 18.4 },
  { x: 888, z: -72, y: 20.5 },
  { x: 868, z: -96, y: 22.5 },
  { x: 855, z: -125, y: 24.5 },
  { x: 835, z: -142, y: 27.0 },
  { x: 822, z: -132, y: 29.0 },
  { x: 818, z: -100, y: 31.5 },
] as const;

const MOUNTAIN_ROAD_NODE_IDS = MOUNTAIN_ROAD.map((_, i) => `b${i}`);

export interface OutskirtsViewpointDef {
  id: string;
  name: string;
  x: number;
  z: number;
  y: number;
  benchX: number;
  benchZ: number;
  /** Drehung der Bank in Radiant (Blickrichtung zur Stadt = -X). */
  yaw: number;
  binocularX: number;
  binocularZ: number;
  /** Blickziel der Fernglas-Szene (Stadt). */
  lookAtX: number;
  lookAtZ: number;
  photoMotif: string;
  description: string;
}

/** Zwei Aussichtspunkte über der Stadt am Westhang des Berges. */
export const VIEWPOINTS: readonly OutskirtsViewpointDef[] = [
  {
    id: 'stadtblick',
    name: 'Aussichtspunkt Stadtblick',
    x: 814,
    z: -134,
    y: 29.0,
    benchX: 819,
    benchZ: -132,
    yaw: Math.PI / 2,
    binocularX: 810,
    binocularZ: -137,
    lookAtX: 0,
    lookAtZ: -70,
    photoMotif: 'Stadtblick über Neon Bay',
    description: 'Bank und Fernglas hoch über der Stadt mit Blick auf die Skyline.',
  },
  {
    id: 'adlerwarte',
    name: 'Aussichtspunkt Adlerwarte',
    x: 810,
    z: -97,
    y: 31.5,
    benchX: 815,
    benchZ: -95,
    yaw: Math.PI / 2,
    binocularX: 806,
    binocularZ: -100,
    lookAtX: 40,
    lookAtZ: -40,
    photoMotif: 'Skyline-Panorama von der Adlerwarte',
    description: 'Höchster Punkt der Bergstraße mit weitem Blick über die Stadt und die Bucht.',
  },
];

/** Schotterpiste: Start am Tunnelausgang, führt ins östliche Gelände zur Hütte. */
export const GRAVEL_TRACK_WIDTH = 5.2;

export const GRAVEL_TRACK: readonly OutskirtsRoadPoint[] = [
  { x: 975, z: -160, y: 0.04 },
  { x: 1000, z: -135, y: 0.04 },
  { x: 1020, z: -90, y: 0.04 },
  { x: 1060, z: -60, y: 0.04 },
  { x: 1110, z: -40, y: 0.04 },
  { x: 1155, z: -10, y: 0.04 },
  { x: 1165, z: 40, y: 0.04 },
  { x: 1130, z: 80, y: 0.04 },
  { x: 1080, z: 75, y: 0.04 },
  { x: 1040, z: 110, y: 0.04 },
  { x: 1040, z: 160, y: 0.04 },
  { x: 1075, z: 200, y: 0.04 },
  { x: 1075, z: 250, y: 0.04 },
  { x: 1040, z: 300, y: 0.04 },
  { x: 1040, z: 332, y: 0.04 },
] as const;

export interface OutskirtsRampDef {
  id: string;
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
  height: number;
}

/** Sprungrampen auf den geraden Abschnitten der Schotterpiste. */
export const OUTSKIRTS_RAMPS: readonly OutskirtsRampDef[] = [
  { id: 'sprung-piste-1', x: 1160, z: 15, yaw: -Math.PI / 2, length: 9, width: 5.4, height: 1.7 },
  { id: 'sprung-piste-2', x: 1040, z: 135, yaw: -Math.PI / 2, length: 9, width: 5.4, height: 1.9 },
  { id: 'sprung-piste-3', x: 1075, z: 225, yaw: -Math.PI / 2, length: 9, width: 5.4, height: 2.1 },
] as const;

/** Blockhütte am Ende der Schotterpiste. */
export const HUT = { id: 'blockhuette', name: 'Blockhütte am Berg', x: 1040, z: 346, w: 7.2, d: 5.4, h: 4.2 } as const;

/* ------------------------------------------------------------------ Höhen */

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Roher Bergrücken ohne Tunnel-Einschnitt und ohne Straßen-Anpassung. */
export function mountainRidgeHeight(x: number, z: number): number {
  const dx = (x - MOUNTAIN_RIDGE.x) / MOUNTAIN_RIDGE.rx;
  const dz = (z - MOUNTAIN_RIDGE.z) / MOUNTAIN_RIDGE.rz;
  return MOUNTAIN_RIDGE.height * Math.exp(-2.2 * dx * dx - 0.7 * dz * dz);
}

export function isInOutskirtsRegion(x: number, z: number): boolean {
  return x >= OUTSKIRTS_MIN_X && x <= OUTSKIRTS_MAX_X && z >= OUTSKIRTS_MIN_Z && z <= OUTSKIRTS_MAX_Z;
}

/** true, wenn (x, z) im Bergtunnel (inkl. Portalbereich) liegt. */
export function isInOutskirtsTunnel(x: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  return x >= TUNNEL.x0 - 1.5 && x <= TUNNEL.x1 + 1.5 && Math.abs(z - TUNNEL.z) <= TUNNEL.halfWidth;
}

export interface PolylineNearest {
  dist: number;
  y: number;
  t: number;
  segIndex: number;
}

function nearestOnPolyline(points: readonly OutskirtsRoadPoint[], x: number, z: number): PolylineNearest {
  let best: PolylineNearest = { dist: Infinity, y: points[0]?.y ?? 0, t: 0, segIndex: 0 };
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 0 ? clamp(((x - a.x) * dx + (z - a.z) * dz) / lenSq, 0, 1) : 0;
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const dist = Math.hypot(x - px, z - pz);
    if (dist < best.dist) {
      best = { dist, y: lerp(a.y, b.y, t), t, segIndex: i };
    }
  }
  return best;
}

/** Nächster Punkt auf der Bergstraße (Abstand, Höhe). */
export function nearestMountainRoad(x: number, z: number): PolylineNearest {
  return nearestOnPolyline(MOUNTAIN_ROAD, x, z);
}

/** Nächster Punkt auf der Schotterpiste. */
export function nearestGravelTrack(x: number, z: number): PolylineNearest {
  return nearestOnPolyline(GRAVEL_TRACK, x, z);
}

const ROAD_BLEND = 11;
const TRACK_BLEND = 5;

/** Bodenhöhe im Berggebiet (Tunnel 0, Bergstraße folgt der Steigung, Gelände = Bergrücken). */
export function outskirtsGroundHeight(x: number, z: number): number {
  if (isInOutskirtsTunnel(x, z)) return 0;
  // Tunnelzufahrt / Vorplätze an den Portalen flach.
  if (x >= TUNNEL.approachWestX && x <= TUNNEL.approachEastX && Math.abs(z - TUNNEL.z) <= TUNNEL.halfWidth + 1.5) {
    return 0;
  }
  // Aussichtspunkte: kleine ebene Plattform.
  for (const vp of VIEWPOINTS) {
    if (Math.hypot(x - vp.x, z - vp.z) <= 8) return vp.y;
  }
  // Hüttenplatz flach.
  if (Math.hypot(x - HUT.x, z - HUT.z) <= 11) return 0.04;

  const base = Math.max(0.02, mountainRidgeHeight(x, z));
  const road = nearestMountainRoad(x, z);
  const roadEdge = MOUNTAIN_ROAD_WIDTH / 2;
  if (road.dist <= roadEdge) return road.y + 0.02;
  if (road.dist <= roadEdge + ROAD_BLEND) {
    const t = (road.dist - roadEdge) / ROAD_BLEND;
    const smooth = t * t * (3 - 2 * t);
    return lerp(road.y + 0.02, base, smooth);
  }
  const track = nearestGravelTrack(x, z);
  const trackEdge = GRAVEL_TRACK_WIDTH / 2;
  if (track.dist <= trackEdge + TRACK_BLEND) {
    const t = track.dist <= trackEdge ? 0 : (track.dist - trackEdge) / TRACK_BLEND;
    const smooth = t * t * (3 - 2 * t);
    return lerp(0.04, base, smooth);
  }
  return base;
}

/** Untergrund im Berggebiet für die Fahrphysik. */
export function outskirtsSurfaceAt(x: number, z: number): 'asphalt' | 'gravel' | 'grass' {
  if (isInOutskirtsTunnel(x, z)) return 'asphalt';
  if (x >= TUNNEL.approachWestX && x <= TUNNEL.approachEastX && Math.abs(z - TUNNEL.z) <= TUNNEL.halfWidth + 0.5) {
    return 'asphalt';
  }
  for (const vp of VIEWPOINTS) {
    if (Math.hypot(x - vp.x, z - vp.z) <= 8) return 'asphalt';
  }
  if (nearestMountainRoad(x, z).dist <= MOUNTAIN_ROAD_WIDTH / 2 + 0.8) return 'asphalt';
  if (nearestGravelTrack(x, z).dist <= GRAVEL_TRACK_WIDTH / 2 + 0.8) return 'gravel';
  return 'grass';
}

/** Foto-Motiv für die Handy-Kamera an (x, z) oder null. */
export function photoMotifAt(x: number, z: number): string | null {
  let best: OutskirtsViewpointDef | null = null;
  let bestDist = 16;
  for (const vp of VIEWPOINTS) {
    const d = Math.hypot(x - vp.x, z - vp.z);
    if (d < bestDist) {
      bestDist = d;
      best = vp;
    }
  }
  return best ? best.photoMotif : null;
}

/* ------------------------------------------------------------------ Karte / POIs */

export interface OutskirtsPoiDef {
  id: string;
  name: string;
  kind: OutskirtsPoiKind;
  district: DistrictId;
  x: number;
  z: number;
  description: string;
}

export const OUTSKIRTS_POIS: readonly OutskirtsPoiDef[] = [
  {
    id: 'bergtunnel',
    name: 'Bergtunnel Kiefernberg',
    kind: 'landmark',
    district: 'neonstrip',
    x: 865,
    z: -160,
    description: 'Straßentunnel durch den Berg am östlichen Stadtrand, in beide Richtungen befahrbar.',
  },
  {
    id: 'aussichtspunkt-stadtblick',
    name: 'Aussichtspunkt Stadtblick',
    kind: 'landmark',
    district: 'neonstrip',
    x: 814,
    z: -134,
    description: 'Bank, Fernglas (E/AKTION) und Foto-Motiv mit Blick über Neon Bay.',
  },
  {
    id: 'aussichtspunkt-adlerwarte',
    name: 'Aussichtspunkt Adlerwarte',
    kind: 'landmark',
    district: 'neonstrip',
    x: 810,
    z: -97,
    description: 'Höchster Aussichtspunkt der Bergstraße mit Blick auf Skyline und Bucht.',
  },
  {
    id: 'blockhuette-am-berg',
    name: 'Blockhütte am Berg',
    kind: 'fun',
    district: 'beach',
    x: HUT.x,
    z: HUT.z,
    description: 'Ziel der Schotterpiste mit Sprüngen – gut fürs Quad.',
  },
  ...OUTSKIRTS_RAMPS.map((ramp, i) => ({
    id: `sprung-piste-${i + 1}`,
    name: `Sprung ${i + 1} Schotterpiste`,
    kind: 'stunt' as OutskirtsPoiKind,
    district: 'beach' as DistrictId,
    x: ramp.x,
    z: ramp.z,
    description: 'Sprungrampe auf der Schotterpiste ins Gelände.',
  })),
];

export const OUTSKIRTS_LANDMARKS: readonly { id: string; kind: string; x: number; z: number }[] = [
  { id: 'aussichtspunkt-stadtblick', kind: 'viewpoint', x: 814, z: -134 },
  { id: 'aussichtspunkt-adlerwarte', kind: 'viewpoint', x: 810, z: -97 },
  { id: 'blockhuette-am-berg', kind: 'hut', x: HUT.x, z: HUT.z },
];

/** Zusätzliche Kartenflächen (Berg, Hügel). */
export function outskirtsMinimapAreas(): { x0: number; z0: number; x1: number; z1: number; kind: 'mountain' }[] {
  return [{ x0: 800, z0: -330, x1: 990, z1: 10, kind: 'mountain' }];
}

export interface OutskirtsMinimapRoad {
  id: string;
  name: string;
  kind: RoadKind;
  style: 'tunnel' | 'mountain' | 'track';
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  width: number;
}

/** Straßenstücke für Minimap/Handy-Karte/Pause-Karte. */
export function outskirtsMinimapRoads(): OutskirtsMinimapRoad[] {
  const out: OutskirtsMinimapRoad[] = [];
  // Tunnel durch den Berg (gestrichelt) + kurze östliche Zufahrt.
  out.push({ id: 'tunnel-berg', name: 'Bergtunnel', kind: 'arterial', style: 'tunnel', x0: 800, z0: TUNNEL.z, x1: 925, z1: TUNNEL.z, width: 10 });
  out.push({ id: 'tunnel-zufahrt-ost', name: 'Bergtunnel Zufahrt', kind: 'collector', style: 'mountain', x0: 925, z0: TUNNEL.z, x1: 975, z1: TUNNEL.z, width: 8 });
  for (let i = 0; i < MOUNTAIN_ROAD.length - 1; i += 1) {
    const a = MOUNTAIN_ROAD[i]!;
    const b = MOUNTAIN_ROAD[i + 1]!;
    out.push({
      id: `bergstrasse-${i}`,
      name: 'Bergstraße',
      kind: 'rural',
      style: 'mountain',
      x0: a.x,
      z0: a.z,
      x1: b.x,
      z1: b.z,
      width: MOUNTAIN_ROAD_WIDTH,
    });
  }
  for (let i = 0; i < GRAVEL_TRACK.length - 1; i += 1) {
    const a = GRAVEL_TRACK[i]!;
    const b = GRAVEL_TRACK[i + 1]!;
    out.push({
      id: `schotterpiste-${i}`,
      name: 'Schotterpiste',
      kind: 'track',
      style: 'track',
      x0: a.x,
      z0: a.z,
      x1: b.x,
      z1: b.z,
      width: GRAVEL_TRACK_WIDTH,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ Straßengraph */

export interface OutskirtsGraphNodeDef {
  id: string;
  x: number;
  z: number;
}

export interface OutskirtsGraphEdgeDef {
  id: string;
  from: string;
  to: string;
  roadId: string;
  roadName: string;
  surface: 'asphalt' | 'gravel';
  width: number;
  speedLimit: number;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
}

export function outskirtsGraphNodes(): OutskirtsGraphNodeDef[] {
  const nodes: OutskirtsGraphNodeDef[] = [];
  MOUNTAIN_ROAD.forEach((p, i) => nodes.push({ id: MOUNTAIN_ROAD_NODE_IDS[i]!, x: p.x, z: p.z }));
  GRAVEL_TRACK.forEach((p, i) => {
    if (i === 0) return;
    nodes.push({ id: `g${i}`, x: p.x, z: p.z });
  });
  return nodes;
}

export function outskirtsGraphEdges(): OutskirtsGraphEdgeDef[] {
  const out: OutskirtsGraphEdgeDef[] = [];
  const first = MOUNTAIN_ROAD[0]!;
  // Tunnelkante: von der Stadtkreuzung (720, -160) durch den Tunnel bis zum Ausgang (b0).
  out.push({
    id: 'outskirts:bergtunnel',
    from: 'n_720_-160',
    to: MOUNTAIN_ROAD_NODE_IDS[0]!,
    roadId: 'bergtunnel',
    roadName: 'Bergtunnel',
    surface: 'asphalt',
    width: 10,
    speedLimit: 20,
    fromX: 720,
    fromZ: TUNNEL.z,
    toX: first.x,
    toZ: first.z,
  });
  for (let i = 0; i < MOUNTAIN_ROAD.length - 1; i += 1) {
    const a = MOUNTAIN_ROAD[i]!;
    const b = MOUNTAIN_ROAD[i + 1]!;
    out.push({
      id: `outskirts:bergstrasse:${i}`,
      from: MOUNTAIN_ROAD_NODE_IDS[i]!,
      to: MOUNTAIN_ROAD_NODE_IDS[i + 1]!,
      roadId: 'bergstrasse',
      roadName: 'Bergstraße',
      surface: 'asphalt',
      width: MOUNTAIN_ROAD_WIDTH,
      speedLimit: 11,
      fromX: a.x,
      fromZ: a.z,
      toX: b.x,
      toZ: b.z,
    });
  }
  for (let i = 0; i < GRAVEL_TRACK.length - 1; i += 1) {
    const a = GRAVEL_TRACK[i]!;
    const b = GRAVEL_TRACK[i + 1]!;
    const fromId = i === 0 ? MOUNTAIN_ROAD_NODE_IDS[0]! : `g${i}`;
    const toId = `g${i + 1}`;
    out.push({
      id: `outskirts:schotterpiste:${i}`,
      from: fromId,
      to: toId,
      roadId: 'schotterpiste',
      roadName: 'Schotterpiste',
      surface: 'gravel',
      width: GRAVEL_TRACK_WIDTH,
      speedLimit: 8,
      fromX: a.x,
      fromZ: a.z,
      toX: b.x,
      toZ: b.z,
    });
  }
  return out;
}

/** Punkt, an dem die Route durch den Tunnel führt (für Tests/Debug). */
export const TUNNEL_ROUTE_POINT: Vec2 = { x: (TUNNEL.x0 + TUNNEL.x1) / 2, z: TUNNEL.z };
