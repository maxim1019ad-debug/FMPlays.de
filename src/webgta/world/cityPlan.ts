import { mulberry32 } from '../gfx/noise';
import type { DistrictId, Rect, RoadAxis, RoadKind, Vec2 } from './types';
import { airportGroundHeight, isOnAirport } from '../airport/airportPlan';
import {
  LAND_MAX_X,
  RURAL_POIS,
  RURAL_STUNT_RAMPS,
  isOnRuralRoad,
  ruralBuildingColliders,
  ruralGroundHeight,
} from '../rural/ruralPlan';
import {
  OUTSKIRTS_POIS,
  OUTSKIRTS_RAMPS,
  outskirtsGroundHeight,
  outskirtsSurfaceAt,
} from '../outskirts/mountainPlan';
import {
  BUERO_CONTAINER,
  CONTAINER_RAID,
  FACTORY_JOB,
  INDUSTRY_BOUNDS,
  INDUSTRY_NAME,
  INDUSTRY_TAGLINE,
  INDUSTRY_U2_STATION,
  LADEHOF,
  LAGER_A,
  LAGER_B,
  TANKLAGER_TANKS,
} from '../industry/industryPlan';

export type { DistrictId, Rect, RoadAxis, RoadKind, SignalColor, SignalGroup, Vec2 } from './types';

/**
 * Reiner Stadtplan von "Neon Bay" (ohne Three/DOM, dadurch testbar).
 * Welt: 1600 × 1600 m, Ursprung in der Mitte, X = Ost, Z = Süd.
 *
 * 4 Distrikte um die Mitte (Grenzen x = 0 und z = 0):
 *   Nordwest  Downtown "Neon Heights"      (Wolkenkratzer, Neon)
 *   Nordost   Wohnviertel "Palmenhain"     (Häuser, Gärten, Parks)
 *   Südwest   Industrie/Hafen "Eisenkai"   (Hallen, Container, Kaianlagen)
 *   Südost    Strand/Park "Lagunenbucht"   (Promenade, Sand, Palmen)
 *
 * Straßenraster: Alle 80 m eine Straße. Hauptstraßen (14 m, 4 Spuren) alle 160 m,
 * Seitenstraßen (8 m, 2 Spuren) dazwischen, Ringautobahn (20 m, 4 Spuren) bei ±560.
 * Südlich von z = 720 liegt die Bucht (Wasser), südlich von z = 640 der Strand / Kai.
 */

export const WORLD_HALF = 800;
export const WORLD_SIZE = 1600;
export const CHUNK_SIZE = 160;
export const CHUNKS_PER_SIDE = 10;
export const BLOCK_SIZE = 80;
export const RING_COORD = 560;
export const RING_WIDTH = 20;
export const ARTERIAL_WIDTH = 14;
export const COLLECTOR_WIDTH = 8;
export const SIDEWALK_WIDTH = 4;
export const SIDEWALK_HEIGHT = 0.16;
export const OUTER_GROUND_HEIGHT = 0.02;
export const WATER_LEVEL = -0.35;
export const WATERLINE_Z = 720;
export const PROMENADE_START_Z = 640;
export const PROMENADE_END_Z = 660;
export const SANDBAR_END_Z = 724;
export const CROSS_PAD = 4.8;

export const ARTERIAL_COORDS: readonly number[] = [-480, -320, -160, 0, 160, 320, 480];
export const COLLECTOR_COORDS: readonly number[] = [-400, -240, -80, 80, 240, 400];
/** Alle Straßen-Koordinaten inkl. Ringautobahn, sortiert. */
export const GRID_COORDS: readonly number[] = [
  -560, -480, -400, -320, -240, -160, -80, 0, 80, 160, 240, 320, 400, 480, 560,
];

/* ------------------------------------------------------------------ Distrikte */

export interface DistrictDef {
  id: DistrictId;
  name: string;
  tagline: string;
  bounds: Rect;
  /** Farbe für die Minimap (Fläche, Akzent, Straßen). */
  mapFill: string;
  accent: string;
  /** Three-Hex für Fallback-Gebäude / Boden. */
  fallbackBuilding: number;
}

export const DISTRICTS: Readonly<Record<DistrictId, DistrictDef>> = {
  downtown: {
    id: 'downtown',
    name: 'Neon Heights',
    tagline: 'Wolkenkratzer, Bürotürme und Neonlicht',
    bounds: { x0: -560, z0: -560, x1: 0, z1: 0 },
    mapFill: '#1d3a5c',
    accent: '#35d7ff',
    fallbackBuilding: 0x33475f,
  },
  residential: {
    id: 'residential',
    name: 'Palmenhain',
    tagline: 'Wohnviertel mit Gärten, Parks und ruhigen Straßen',
    bounds: { x0: 0, z0: -560, x1: 560, z1: 0 },
    mapFill: '#3f6e48',
    accent: '#ffd27a',
    fallbackBuilding: 0xc9a07a,
  },
  industrial: {
    id: 'industrial',
    name: 'Eisenkai',
    tagline: 'Fabrikhallen, Container, Kaianlagen und Kräne',
    bounds: { x0: -560, z0: 0, x1: 0, z1: 560 },
    mapFill: '#6b4a35',
    accent: '#ff8a3d',
    fallbackBuilding: 0x8a8078,
  },
  beach: {
    id: 'beach',
    name: 'Lagunenbucht',
    tagline: 'Strand, Parks und Palmenpromenade',
    bounds: { x0: 0, z0: 0, x1: 560, z1: 560 },
    mapFill: '#2a9db0',
    accent: '#2ee6c5',
    fallbackBuilding: 0xe8dcc0,
  },
  altstadt: {
    id: 'altstadt',
    name: 'Altstadt Kronenviertel',
    tagline: 'Geschäftsviertel mit Hochhäusern, Marktplatz und Altstadthäusern',
    bounds: { x0: -800, z0: -800, x1: 800, z1: -560 },
    mapFill: '#6b4f3a',
    accent: '#ffc76b',
    fallbackBuilding: 0xb08a6a,
  },
  wohnpark: {
    id: 'wohnpark',
    name: 'Lindenpark',
    tagline: 'Wohnviertel mit Reihenhäusern, Stadtpark und Stadion',
    bounds: { x0: -800, z0: -560, x1: -560, z1: 560 },
    mapFill: '#4d7a4e',
    accent: '#b6e388',
    fallbackBuilding: 0xc9b18a,
  },
  neonstrip: {
    id: 'neonstrip',
    name: 'Neon Strip',
    tagline: 'Vergnügungsmeile mit Casino, Kino und Riesenrad',
    bounds: { x0: 560, z0: -560, x1: 800, z1: 560 },
    mapFill: '#4a2a6b',
    accent: '#ff5fd2',
    fallbackBuilding: 0x6a4a8a,
  },
  industrie: {
    id: 'industrie',
    name: INDUSTRY_NAME,
    tagline: INDUSTRY_TAGLINE,
    bounds: INDUSTRY_BOUNDS,
    mapFill: '#5a4a44',
    accent: '#ff8a3d',
    fallbackBuilding: 0x8a8078,
  },
  land: {
    id: 'land',
    name: 'Landkreis Kiefernbrunn',
    tagline: 'Dorf, Bauernhof, Kiefernsee, Aussichtshügel und Klippenküste',
    bounds: { x0: -1500, z0: -800, x1: -800, z1: 800 },
    mapFill: '#3f5f36',
    accent: '#cfe38a',
    fallbackBuilding: 0xc9b18a,
  },
};

export const DISTRICT_IDS: readonly DistrictId[] = [
  'downtown',
  'residential',
  'industrial',
  'beach',
  'altstadt',
  'wohnpark',
  'neonstrip',
  'industrie',
  'land',
];

/** Stadtteil an einer Weltposition (Innenstadt ±560, Außenband: Nord = Altstadt, West = Lindenpark, Ost = Neon Strip). */
export function districtAt(x: number, z: number): DistrictId {
  if (x < LAND_MAX_X) return 'land';
  if (z < -RING_COORD) return 'altstadt';
  if (x < -RING_COORD) return z >= RING_COORD ? 'industrial' : 'wohnpark';
  if (x > RING_COORD) return z >= RING_COORD ? 'beach' : 'neonstrip';
  // Industriegebiet Ost (v8.8): Südost-Ecke der Innenstadt, Blöcke 14–16 × 14–16.
  if (x >= 320 && x < 560 && z >= 320 && z < 560) return 'industrie';
  if (x < 0) return z < 0 ? 'downtown' : 'industrial';
  return z < 0 ? 'residential' : 'beach';
}

/* ------------------------------------------------------------------ Straßen */

export interface RoadDef {
  id: string;
  name: string;
  /** 'x' = verläuft entlang X (Ost-West) bei z = coord; 'z' = entlang Z (Nord-Süd) bei x = coord. */
  axis: RoadAxis;
  coord: number;
  width: number;
  halfWidth: number;
  kind: RoadKind;
  lanesPerDirection: number;
  laneWidth: number;
  /** Geschwindigkeitsrichtwert in m/s (für Verkehr/KI). */
  speedLimit: number;
  from: number;
  to: number;
}

const ROAD_NAMES_X: Readonly<Record<number, string>> = {
  [-480]: 'Nordkai-Allee',
  [-400]: 'Lindenweg',
  [-320]: 'Wolkenstraße',
  [-240]: 'Amselgasse',
  [-160]: 'Skyline-Allee',
  [-80]: 'Kleeweg',
  0: 'Kronenallee',
  80: 'Sonnenweg',
  160: 'Südboulevard',
  240: 'Ufergasse',
  320: 'Lagunenallee',
  400: 'Muschelweg',
  480: 'Südallee',
};

const ROAD_NAMES_Z: Readonly<Record<number, string>> = {
  [-480]: 'Westufer-Allee',
  [-400]: 'Feldrain',
  [-320]: 'Schmiedestraße',
  [-240]: 'Kesselgasse',
  [-160]: 'Kranstraße',
  [-80]: 'Werftweg',
  0: 'Neon Bay Boulevard',
  80: 'Marktweg',
  160: 'Palmenallee',
  240: 'Gartenstraße',
  320: 'Lagunenstraße',
  400: 'Dünenweg',
  480: 'Ostkai-Allee',
};

export const RING_ROAD_NAME = 'Ringautobahn A1';

/** Zusätzliche Rasterlinien im Außenband (neue Stadtteile): x = ±640/720 (Nord-Süd), z = -640/-720 (Ost-West). */
export const EXTRA_ROAD_COORDS: readonly number[] = [-720, -640, 640, 720];
const ROAD_NAMES_X_EXT: Readonly<Record<number, string>> = {
  [-720]: 'Nordwall',
  [-640]: 'Kronenring',
};
const ROAD_NAMES_Z_EXT: Readonly<Record<number, string>> = {
  [-720]: 'Westwall',
  [-640]: 'Lindenallee',
  640: 'Neon-Strip-Allee',
  720: 'Ostufer-Allee',
};

function kindAtCoord(coord: number): RoadKind | null {
  if (Math.abs(coord) === RING_COORD) return 'ring';
  if (ARTERIAL_COORDS.includes(coord)) return 'arterial';
  if (COLLECTOR_COORDS.includes(coord)) return 'collector';
  return null;
}

/** Straßenart der Nord-Süd-Straße bei x = coord (inkl. Außenband). */
function verticalKindAt(coord: number): RoadKind | null {
  if (Math.abs(coord) === 640 || Math.abs(coord) === 720) return 'collector';
  return kindAtCoord(coord);
}

/** Straßenart der Ost-West-Straße bei z = coord (Außenband nur im Norden: z = -640/-720). */
function horizontalKindAt(coord: number): RoadKind | null {
  if (coord === -720 || coord === -640) return 'collector';
  return kindAtCoord(coord);
}

function roadWidthForKind(kind: RoadKind): number {
  if (kind === 'ring') return RING_WIDTH;
  if (kind === 'arterial') return ARTERIAL_WIDTH;
  return COLLECTOR_WIDTH;
}

export interface RoadSpan {
  from: number;
  to: number;
  width: number;
  kind: RoadKind;
}

/** Verlauf der Nord-Süd-Straße bei x (Außenband bis z = 560). */
export function verticalSpan(x: number): RoadSpan | null {
  const kind = verticalKindAt(x);
  if (!kind) return null;
  return { from: -WORLD_HALF, to: RING_COORD, width: roadWidthForKind(kind), kind };
}

/** Verlauf der Ost-West-Straße bei z (Außenband nur nördlich, x bis ±800). */
export function horizontalSpan(z: number): RoadSpan | null {
  const kind = horizontalKindAt(z);
  if (!kind) return null;
  return { from: -WORLD_HALF, to: WORLD_HALF, width: roadWidthForKind(kind), kind };
}

export function verticalRoadWidthAt(x: number): number {
  return verticalSpan(x)?.width ?? 0;
}

export function horizontalRoadWidthAt(z: number): number {
  return horizontalSpan(z)?.width ?? 0;
}

/** Breite der Straße auf der Rasterlinie `coord` (Maximum aus Nord-Süd- und Ost-West-Achse; 0 = keine Straße). */
export function roadWidthAt(coord: number): number {
  return Math.max(verticalRoadWidthAt(coord), horizontalRoadWidthAt(coord));
}

export function roadKindAt(coord: number): RoadKind | null {
  return verticalKindAt(coord) ?? horizontalKindAt(coord);
}

function buildRoads(): RoadDef[] {
  const roads: RoadDef[] = [];
  const add = (axis: RoadAxis, coord: number, kind: RoadKind, from: number, to: number): void => {
    const width = roadWidthForKind(kind);
    const lanesPerDirection = kind === 'collector' ? 1 : 2;
    const name =
      kind === 'ring'
        ? RING_ROAD_NAME
        : axis === 'x'
          ? ROAD_NAMES_X[coord] ?? ROAD_NAMES_X_EXT[coord] ?? 'Seitenstraße'
          : ROAD_NAMES_Z[coord] ?? ROAD_NAMES_Z_EXT[coord] ?? 'Seitenstraße';
    roads.push({
      id: `${kind}-${axis}-${coord}`,
      name,
      axis,
      coord,
      width,
      halfWidth: width / 2,
      kind,
      lanesPerDirection,
      laneWidth: width / 2 / lanesPerDirection,
      speedLimit: kind === 'ring' ? 27 : kind === 'arterial' ? 16 : 11,
      from,
      to,
    });
  };
  const gridInner = [...ARTERIAL_COORDS, ...COLLECTOR_COORDS].sort((a, b) => a - b);
  for (const coord of gridInner) {
    const kind = kindAtCoord(coord);
    if (!kind) continue;
    // Nord-Süd-Straßen laufen bis in die Altstadt (z = -800), Ost-West-Straßen bis an den West-/Ostrand.
    add('z', coord, kind, -WORLD_HALF, RING_COORD);
    add('x', coord, kind, -WORLD_HALF, WORLD_HALF);
  }
  for (const coord of [-720, -640]) {
    add('x', coord, 'collector', -WORLD_HALF, WORLD_HALF);
    add('z', coord, 'collector', -WORLD_HALF, RING_COORD);
  }
  for (const coord of [640, 720]) {
    add('z', coord, 'collector', -WORLD_HALF, RING_COORD);
  }
  add('z', RING_COORD, 'ring', -WORLD_HALF, RING_COORD);
  add('z', -RING_COORD, 'ring', -WORLD_HALF, RING_COORD);
  add('x', RING_COORD, 'ring', -WORLD_HALF, WORLD_HALF);
  add('x', -RING_COORD, 'ring', -WORLD_HALF, WORLD_HALF);
  return roads;
}

export const ROADS: readonly RoadDef[] = buildRoads();

/** Alle Straßen-Koordinaten beider Achsen inkl. Außenband, sortiert. */
export const ALL_ROAD_COORDS: readonly number[] = [...new Set([...GRID_COORDS, ...EXTRA_ROAD_COORDS])].sort((a, b) => a - b);

/** Alle echten Kreuzungen (Schnittpunkte zweier Straßenachsen inkl. Außenband). */
export const INTERSECTIONS: readonly Vec2[] = (() => {
  const out: Vec2[] = [];
  for (const x of ALL_ROAD_COORDS) {
    const vs = verticalSpan(x);
    if (!vs) continue;
    for (const z of ALL_ROAD_COORDS) {
      const hs = horizontalSpan(z);
      if (!hs) continue;
      if (z < vs.from - 0.01 || z > vs.to + 0.01) continue;
      if (x < hs.from - 0.01 || x > hs.to + 0.01) continue;
      out.push({ x, z });
    }
  }
  return out;
})();

/** Koordinaten der Kreuzungen entlang einer Straße (sortiert). */
export function crossingsForRoad(road: RoadDef): number[] {
  const out: number[] = [];
  if (road.axis === 'x') {
    for (const x of ALL_ROAD_COORDS) {
      const vs = verticalSpan(x);
      if (!vs) continue;
      if (road.coord < vs.from - 0.01 || road.coord > vs.to + 0.01) continue;
      if (x < road.from - 0.01 || x > road.to + 0.01) continue;
      out.push(x);
    }
  } else {
    for (const z of ALL_ROAD_COORDS) {
      const hs = horizontalSpan(z);
      if (!hs) continue;
      if (road.coord < hs.from - 0.01 || road.coord > hs.to + 0.01) continue;
      if (z < road.from - 0.01 || z > road.to + 0.01) continue;
      out.push(z);
    }
  }
  return out.sort((a, b) => a - b);
}

/* ------------------------------------------------------------------ Chunks & Blöcke */

export function clampChunkIndex(index: number): number {
  return Math.max(0, Math.min(CHUNKS_PER_SIDE - 1, index));
}

export function chunkIndexFromCoord(coord: number): number {
  return clampChunkIndex(Math.floor((coord + WORLD_HALF) / CHUNK_SIZE));
}

export function chunkCenter(index: number): number {
  return -WORLD_HALF + CHUNK_SIZE * index + CHUNK_SIZE / 2;
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function chunkBounds(cx: number, cz: number): Rect {
  const x0 = -WORLD_HALF + cx * CHUNK_SIZE;
  const z0 = -WORLD_HALF + cz * CHUNK_SIZE;
  return { x0, z0, x1: x0 + CHUNK_SIZE, z1: z0 + CHUNK_SIZE };
}

export function chunkOfPoint(x: number, z: number): { cx: number; cz: number } {
  return { cx: chunkIndexFromCoord(x), cz: chunkIndexFromCoord(z) };
}

export function blockBounds(bx: number, bz: number): Rect {
  const x0 = -WORLD_HALF + bx * BLOCK_SIZE;
  const z0 = -WORLD_HALF + bz * BLOCK_SIZE;
  return { x0, z0, x1: x0 + BLOCK_SIZE, z1: z0 + BLOCK_SIZE };
}

export function blockIndexOfPoint(x: number, z: number): { bx: number; bz: number } {
  return {
    bx: Math.max(0, Math.min(19, Math.floor((x + WORLD_HALF) / BLOCK_SIZE))),
    bz: Math.max(0, Math.min(19, Math.floor((z + WORLD_HALF) / BLOCK_SIZE))),
  };
}

export function isRingEdge(coord: number): boolean {
  return Math.abs(Math.abs(coord) - RING_COORD) < 0.01;
}

/** Clip eines Rechtecks auf ein anderes; null, wenn keine Fläche bleibt. */
export function clipRect(rect: Rect, clip: Rect): Rect | null {
  const x0 = Math.max(rect.x0, clip.x0);
  const z0 = Math.max(rect.z0, clip.z0);
  const x1 = Math.min(rect.x1, clip.x1);
  const z1 = Math.min(rect.z1, clip.z1);
  if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return null;
  return { x0, z0, x1, z1 };
}

/** Straßenflächen (Asphalt), die den Chunk schneiden. */
export function getRoadRectsInChunk(cx: number, cz: number): Rect[] {
  const bounds = chunkBounds(cx, cz);
  const rects: Rect[] = [];
  for (const road of ROADS) {
    const base: Rect =
      road.axis === 'x'
        ? { x0: road.from, x1: road.to, z0: road.coord - road.halfWidth, z1: road.coord + road.halfWidth }
        : { x0: road.coord - road.halfWidth, x1: road.coord + road.halfWidth, z0: road.from, z1: road.to };
    const clipped = clipRect(base, bounds);
    if (clipped) rects.push(clipped);
  }
  return rects;
}

/* ------------------------------------------------------------------ Fahrbahnmarkierungen */

export interface MarkingQuad {
  x: number;
  z: number;
  sx: number;
  sz: number;
  color: number;
  /** Optionale Drehung um Y (Radiant), z. B. für Abbiegepfeile. */
  yaw?: number;
}

export const MARKING_WHITE = 0xf1f0e6;
export const MARKING_YELLOW = 0xf0c232;
/** Busspur-Farbe auf Hauptstraßen (gedecktes Terrakotta, hebt sich vom Asphalt ab). */
export const MARKING_BUS = 0x7a3a2c;

function pushMarking(rect: Rect, color: number, clip: Rect, out: MarkingQuad[], yaw = 0): void {
  const c = clipRect(rect, clip);
  if (!c) return;
  if (yaw === 0) {
    out.push({ x: (c.x0 + c.x1) / 2, z: (c.z0 + c.z1) / 2, sx: c.x1 - c.x0, sz: c.z1 - c.z0, color });
  } else {
    out.push({ x: (c.x0 + c.x1) / 2, z: (c.z0 + c.z1) / 2, sx: c.x1 - c.x0, sz: c.z1 - c.z0, color, yaw });
  }
}

/**
 * Abbiege-/Geradeauspfeil auf der Fahrbahn: Schaft + zwei schräge Kopfstreben.
 * `axis` ist die Fahrtrichtung (x = Ost/West, z = Nord/Süd), `dir` das Vorzeichen.
 */
function addLaneArrow(
  axis: RoadAxis,
  dir: 1 | -1,
  x: number,
  z: number,
  clip: Rect,
  out: MarkingQuad[],
): void {
  const shaftLen = 2.4;
  const halfW = 0.17;
  const headLen = 1.15;
  const headOff = 0.36;
  if (axis === 'x') {
    pushMarking({ x0: x - shaftLen / 2, x1: x + shaftLen / 2, z0: z - halfW, z1: z + halfW }, MARKING_WHITE, clip, out);
    const tip = x + dir * (shaftLen / 2);
    for (const side of [-1, 1]) {
      pushMarking(
        { x0: tip - headLen / 2, x1: tip + headLen / 2, z0: z + side * headOff - halfW, z1: z + side * headOff + halfW },
        MARKING_WHITE,
        clip,
        out,
        side * dir * (Math.PI / 4),
      );
    }
  } else {
    pushMarking({ x0: x - halfW, x1: x + halfW, z0: z - shaftLen / 2, z1: z + shaftLen / 2 }, MARKING_WHITE, clip, out);
    const tip = z + dir * (shaftLen / 2);
    for (const side of [-1, 1]) {
      pushMarking(
        { x0: x + side * headOff - halfW, x1: x + side * headOff + halfW, z0: tip - headLen / 2, z1: tip + headLen / 2 },
        MARKING_WHITE,
        clip,
        out,
        -side * dir * (Math.PI / 4),
      );
    }
  }
}

function addDashedLine(
  axis: RoadAxis,
  lineCoord: number,
  from: number,
  to: number,
  period: number,
  dashLen: number,
  width: number,
  color: number,
  clip: Rect,
  out: MarkingQuad[],
): void {
  const first = Math.ceil(from / period) * period;
  for (let p = first; p < to; p += period) {
    const d0 = Math.max(from, p);
    const d1 = Math.min(to, p + dashLen);
    if (d1 - d0 < 0.15) continue;
    if (axis === 'x') {
      pushMarking({ x0: d0, x1: d1, z0: lineCoord - width / 2, z1: lineCoord + width / 2 }, color, clip, out);
    } else {
      pushMarking({ x0: lineCoord - width / 2, x1: lineCoord + width / 2, z0: d0, z1: d1 }, color, clip, out);
    }
  }
}

/** Ist das Straßenkreuz an (x, z) ampelgeregelt? (Seitenstraße × Seitenstraße ohne Ampel.) */
export function isSignalizedIntersection(gx: number, gz: number): boolean {
  const v = verticalSpan(gx);
  const h = horizontalSpan(gz);
  if (!v || !h) return false;
  if (gz < v.from - 0.01 || gz > v.to + 0.01) return false;
  if (gx < h.from - 0.01 || gx > h.to + 0.01) return false;
  return !(v.kind === 'collector' && h.kind === 'collector');
}

/**
 * Alle Markierungen (Linien, Haltelinien, Zebrastreifen), die in diesem Chunk liegen.
 * Jede Markierung wird auf den Chunk geclippt, damit beim Streamen nichts hin- und herspringt.
 */
export function getMarkingsInChunk(cx: number, cz: number): MarkingQuad[] {
  const clip = chunkBounds(cx, cz);
  const out: MarkingQuad[] = [];

  for (const road of ROADS) {
    if (road.axis === 'x') {
      if (road.coord + road.halfWidth < clip.z0 || road.coord - road.halfWidth > clip.z1) continue;
    } else if (road.coord + road.halfWidth < clip.x0 || road.coord - road.halfWidth > clip.x1) {
      continue;
    }
    const crossings = crossingsForRoad(road);
    for (let i = 0; i < crossings.length - 1; i += 1) {
      const a = crossings[i]!;
      const b = crossings[i + 1]!;
      const crossHalfA = (road.axis === 'x' ? verticalRoadWidthAt(a) : horizontalRoadWidthAt(a)) / 2;
      const crossHalfB = (road.axis === 'x' ? verticalRoadWidthAt(b) : horizontalRoadWidthAt(b)) / 2;
      const zoneStart = a + crossHalfA + CROSS_PAD;
      const zoneEnd = b - crossHalfB - CROSS_PAD;
      if (zoneEnd - zoneStart < 3) continue;
      const lineCoord = road.coord;
      // Grob vorsortieren, damit nicht jeder Chunk alle 30 Straßen komplett durchrechnet.
      if (road.axis === 'x') {
        if (zoneEnd < clip.x0 || zoneStart > clip.x1) continue;
      } else if (zoneEnd < clip.z0 || zoneStart > clip.z1) {
        continue;
      }

      if (road.kind === 'collector') {
        addDashedLine(road.axis, lineCoord, zoneStart, zoneEnd, 5, 2.2, 0.14, MARKING_WHITE, clip, out);
      } else {
        for (const off of [-0.18, 0.18]) {
          if (road.axis === 'x') {
            pushMarking(
              { x0: zoneStart, x1: zoneEnd, z0: lineCoord + off - 0.06, z1: lineCoord + off + 0.06 },
              MARKING_YELLOW,
              clip,
              out,
            );
          } else {
            pushMarking(
              { x0: lineCoord + off - 0.06, x1: lineCoord + off + 0.06, z0: zoneStart, z1: zoneEnd },
              MARKING_YELLOW,
              clip,
              out,
            );
          }
        }
      }

      if (road.lanesPerDirection >= 2) {
        const offset = road.halfWidth / road.lanesPerDirection;
        for (const sign of [-1, 1]) {
          addDashedLine(road.axis, lineCoord + sign * offset, zoneStart, zoneEnd, 7, 2.6, 0.13, MARKING_WHITE, clip, out);
        }
      }
      // Busspur auf Hauptstraßen: äußere Spur je Richtung farbig hinterlegt.
      if (road.kind === 'arterial') {
        const laneW = road.halfWidth / road.lanesPerDirection;
        for (const sign of [-1, 1]) {
          const off = sign * (road.halfWidth - laneW / 2);
          if (road.axis === 'x') {
            pushMarking({ x0: zoneStart, x1: zoneEnd, z0: lineCoord + off - 1.5, z1: lineCoord + off + 1.5 }, MARKING_BUS, clip, out);
          } else {
            pushMarking({ x0: lineCoord + off - 1.5, x1: lineCoord + off + 1.5, z0: zoneStart, z1: zoneEnd }, MARKING_BUS, clip, out);
          }
        }
      }
    }
  }

  // Kreuzungen: Haltelinien + Zebrastreifen (pro Intersection einmal, auf den Chunk geclippt).
  for (const inter of INTERSECTIONS) {
    const gx = inter.x;
    const gz = inter.z;
    if (gx < clip.x0 - 20 || gx > clip.x1 + 20 || gz < clip.z0 - 20 || gz > clip.z1 + 20) continue;
    {
      if (!isSignalizedIntersection(gx, gz)) continue;
      const hx = verticalRoadWidthAt(gx) / 2;
      const hz = horizontalRoadWidthAt(gz) / 2;

      // Ost-Zufahrt (Verkehr fährt nach Westen): Haltelinie + Zebra östlich der Kreuzung.
      for (const sign of [-1, 1]) {
        // Haltelinie
        pushMarking(
          sign > 0
            ? { x0: gx + hx + 0.8, x1: gx + hx + 1.3, z0: gz - hz + 0.3, z1: gz - 0.3 }
            : { x0: gx - hx - 1.3, x1: gx - hx - 0.8, z0: gz + 0.3, z1: gz + hz - 0.3 },
          MARKING_WHITE,
          clip,
          out,
        );
        // Zebrastreifen (Streifen quer zur Fahrbahn, 2,4 m lang in Fahrtrichtung)
        const bandX0 = sign > 0 ? gx + hx + 2.0 : gx - hx - 4.4;
        const bandX1 = bandX0 + 2.4;
        for (let z = gz - hz + 0.7; z + 0.55 <= gz + hz - 0.7; z += 1.15) {
          pushMarking({ x0: bandX0, x1: bandX1, z0: z, z1: z + 0.55 }, MARKING_WHITE, clip, out);
        }
        // Haltelinie Nord/Süd
        pushMarking(
          sign > 0
            ? { x0: gx - hx + 0.3, x1: gx - 0.3, z0: gz + hz + 0.8, z1: gz + hz + 1.3 }
            : { x0: gx + 0.3, x1: gx + hx - 0.3, z0: gz - hz - 1.3, z1: gz - hz - 0.8 },
          MARKING_WHITE,
          clip,
          out,
        );
        const bandZ0 = sign > 0 ? gz + hz + 2.0 : gz - hz - 4.4;
        const bandZ1 = bandZ0 + 2.4;
        for (let x = gx - hx + 0.7; x + 0.55 <= gx + hx - 0.7; x += 1.15) {
          pushMarking({ x0: x, x1: x + 0.55, z0: bandZ0, z1: bandZ1 }, MARKING_WHITE, clip, out);
        }
      }

      // Abbiege-/Geradeauspfeile vor der Haltelinie (alle signalisierten Zufahrten).
      const arrowGap = 7.6;
      for (const axis of ['x', 'z'] as const) {
        const roadWidth = axis === 'x' ? horizontalRoadWidthAt(gz) : verticalRoadWidthAt(gx);
        if (roadWidth <= 0) continue;
        const kind = axis === 'x' ? horizontalSpan(gz)?.kind ?? null : verticalSpan(gx)?.kind ?? null;
        const lanes = kind === 'collector' ? 1 : 2;
        const laneW = roadWidth / 2 / lanes;
        for (const dir of [1, -1] as const) {
          for (let lane = 0; lane < lanes; lane += 1) {
            const lateral = laneW * (lane + 0.5);
            if (axis === 'x') {
              const ax = dir > 0 ? gx - hx - arrowGap : gx + hx + arrowGap;
              const az = gz + dir * lateral;
              if (ax < clip.x0 - 3 || ax > clip.x1 + 3) continue;
              addLaneArrow('x', dir, ax, az, clip, out);
            } else {
              const az = dir > 0 ? gz - hz - arrowGap : gz + hz + arrowGap;
              const ax = gx - dir * lateral;
              if (az < clip.z0 - 3 || az > clip.z1 + 3) continue;
              addLaneArrow('z', dir, ax, az, clip, out);
            }
          }
        }
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ Wichtige Orte (Minimap / Missionen) */

export type PoiKind = 'center' | 'hospital' | 'police' | 'rescue' | 'park' | 'beach' | 'harbor' | 'landmark' | 'stunt' | 'market' | 'fun' | 'airport' | 'industry';

export interface PointOfInterest {
  id: string;
  name: string;
  kind: PoiKind;
  district: DistrictId;
  x: number;
  z: number;
  description: string;
}

/** Industriegebiet Ost (v8.8): Fabrik, Lager, Containerhof, Tanklager, Schrott, Büro, Parkplatz. */
const INDUSTRY_POIS: readonly PointOfInterest[] = [
  { id: 'fabrikhalle-ost', name: 'Fabrikhalle Industriegebiet Ost', kind: 'industry', district: 'industrie', x: FACTORY_JOB.start.x, z: FACTORY_JOB.start.z, description: 'Begehbare Fabrikhalle mit Maschinen und Förderband. Schichtarbeiter-Job am Tor.' },
  { id: 'lagerhalle-a', name: 'Lagerhalle A', kind: 'industry', district: 'industrie', x: LAGER_A.x, z: LAGER_A.z, description: 'Offene, leere Lagerhalle – nachts mit Wachen.' },
  { id: 'lagerhalle-b', name: 'Lagerhalle B', kind: 'industry', district: 'industrie', x: LAGER_B.x, z: LAGER_B.z, description: 'Lagerhalle mit Kistenstapeln.' },
  { id: 'containerhof-ost', name: 'Containerhof', kind: 'industry', district: 'industrie', x: CONTAINER_RAID.start.x, z: CONTAINER_RAID.start.z, description: 'Stapelbare Container zum Klettern, zwei Kräne und Überfall-Ziel.' },
  { id: 'tanklager-ost', name: 'Tanklager', kind: 'industry', district: 'industrie', x: TANKLAGER_TANKS[0]!.x, z: TANKLAGER_TANKS[0]!.z, description: 'Vier Tanks im abgesperrten Bereich mit Tor an der Westseite.' },
  { id: 'buero-container-ost', name: 'Bürocontainer', kind: 'industry', district: 'industrie', x: BUERO_CONTAINER.x, z: BUERO_CONTAINER.z, description: 'Werksbüro am Werksparkplatz.' },
  { id: 'werksparkplatz-ost', name: 'Werksparkplatz', kind: 'industry', district: 'industrie', x: 515, z: 374, description: 'Parkplatz mit Transportern und LKW.' },
  { id: 'schrottplatz-ost', name: 'Schrottplatz', kind: 'industry', district: 'industrie', x: 361, z: 520, description: 'Schrottplatz am Südrand des Industriegebiets.' },
  { id: 'ladehof-ost', name: 'Ladehof', kind: 'industry', district: 'industrie', x: LADEHOF.drop.x, z: LADEHOF.drop.z, description: 'Laderampe und Kisten für die Gabelstapler-Aufgabe.' },
  { id: 'u2-industrie-ost', name: 'U2 Industrie Ost', kind: 'industry', district: 'industrie', x: INDUSTRY_U2_STATION.x, z: INDUSTRY_U2_STATION.z, description: 'Neue U2-Station am Industriegebiet Ost.' },
];

export const POIS: readonly PointOfInterest[] = [
  {
    id: 'flughafen-neonbay-regional',
    name: 'Flughafen Neon Bay Regional',
    kind: 'airport',
    district: 'beach',
    x: 990,
    z: 560,
    description: 'Regionalflughafen im Südosten mit Bahn 09/27, Terminal, Hangar und Flugschule.',
  },
  {
    id: 'neon-zentrum',
    name: 'Neon Bay Zentrum',
    kind: 'center',
    district: 'downtown',
    x: 0,
    z: 0,
    description: 'Zentrale Kreuzung von Neon Bay Boulevard und Kronenallee.',
  },
  {
    id: 'neon-medical',
    name: 'Neon Medical Center',
    kind: 'hospital',
    district: 'downtown',
    x: -280,
    z: -280,
    description: 'Klinik in Neon Heights. Respawn nach „Wasted“.',
  },
  {
    id: 'revier-1',
    name: 'Revier 1 – Neon Heights',
    kind: 'police',
    district: 'downtown',
    x: -120,
    z: -120,
    description: 'Polizeihauptwache im Zentrum von Neon Heights.',
  },
  {
    id: 'hafenwache',
    name: 'Polizei Hafenwache',
    kind: 'police',
    district: 'industrial',
    x: -280,
    z: 200,
    description: 'Wache am Rand des Hafengeländes Eisenkai.',
  },
  {
    id: 'rettungswache',
    name: 'Rettungswache Lagune',
    kind: 'rescue',
    district: 'beach',
    x: 200,
    z: 200,
    description: 'Rettungswache und Feuerwehr in der Lagunenbucht.',
  },
  {
    id: 'grand-lagoon-hotel',
    name: 'Grand Lagoon Hotel',
    kind: 'landmark',
    district: 'beach',
    x: 280,
    z: 280,
    description: 'Hochhaus-Hotel mit Blick über die Lagune.',
  },
  {
    id: 'aurora-park',
    name: 'Aurora Park',
    kind: 'park',
    district: 'residential',
    x: 280,
    z: -280,
    description: 'Stadtpark in Palmenhain.',
  },
  {
    id: 'lagunenstrand',
    name: 'Lagunenstrand',
    kind: 'beach',
    district: 'beach',
    x: 280,
    z: 655,
    description: 'Promenade, Sandstrand und Bucht im Süden.',
  },
  {
    id: 'hafenkai',
    name: 'Hafenkai Eisenkai',
    kind: 'harbor',
    district: 'industrial',
    x: -240,
    z: 700,
    description: 'Containerterminal mit Stegen in der Bucht.',
  },
  {
    id: 'stunt-eisenkai',
    name: 'Stunt-Rampe Eisenkai',
    kind: 'stunt',
    district: 'industrial',
    x: -360,
    z: 360,
    description: 'Sprungschanze im Industriehof.',
  },
  {
    id: 'stunt-lagune',
    name: 'Stunt-Rampe Lagune',
    kind: 'stunt',
    district: 'beach',
    x: 200,
    z: 440,
    description: 'Sprungschanze am Parkplatz nahe der Promenade.',
  },
  {
    id: 'stunt-ost',
    name: 'Stunt-Rampe Ostkai',
    kind: 'stunt',
    district: 'beach',
    x: 360,
    z: 200,
    description: 'Sprungschanze am Parkplatz an der Lagunenstraße.',
  },
  {
    id: 'stunt-altstadt',
    name: 'Stunt-Rampe Altstadt',
    kind: 'stunt',
    district: 'altstadt',
    x: 280,
    z: -680,
    description: 'Sprungschanze an der Baustelle im Kronenviertel.',
  },
  {
    id: 'stunt-lindenpark',
    name: 'Stunt-Rampe Lindenpark',
    kind: 'stunt',
    district: 'wohnpark',
    x: -680,
    z: 200,
    description: 'Sprungschanze an der Baustelle in Lindenpark.',
  },
  {
    id: 'stunt-neonstrip',
    name: 'Stunt-Rampe Neon Strip',
    kind: 'stunt',
    district: 'neonstrip',
    x: 680,
    z: -280,
    description: 'Sprungschanze an der Baustelle am Neon Strip.',
  },
  {
    id: 'marktplatz-altstadt',
    name: 'Marktplatz Altstadt',
    kind: 'market',
    district: 'altstadt',
    x: -40,
    z: -680,
    description: 'Marktplatz im Kronenviertel mit Brunnen, Ständen und Altstadthäusern.',
  },
  {
    id: 'weihnachtsmarkt-altstadt',
    name: 'Weihnachtsmarkt Altstadt',
    kind: 'fun',
    district: 'altstadt',
    x: -41.5,
    z: -680,
    description: 'Weihnachtsmarkt mit Holzbuden, großem Baum, Glühwein, Geschenken und Weihnachtsmann (v3.6).',
  },
  {
    id: 'kronenturm',
    name: 'Kronenturm – Aussichtsturm',
    kind: 'landmark',
    district: 'altstadt',
    x: 120,
    z: -680,
    description: 'Aussichtsturm im Kronenviertel mit Blick über ganz Neon Bay.',
  },
  {
    id: 'lindenpark',
    name: 'Lindenpark mit Teich',
    kind: 'park',
    district: 'wohnpark',
    x: -680,
    z: -40,
    description: 'Stadtpark in Lindenpark mit Teich, Brunnen und Reihenhäusern ringsum.',
  },
  {
    id: 'lindenstadion',
    name: 'Lindenstadion',
    kind: 'landmark',
    district: 'wohnpark',
    x: -680,
    z: -360,
    description: 'Fußballstadion im Wohnviertel Lindenpark.',
  },
  {
    id: 'neonrad',
    name: 'Neonrad – Riesenrad',
    kind: 'fun',
    district: 'neonstrip',
    x: 680,
    z: -440,
    description: 'Leuchtendes Riesenrad am Anfang der Vergnügungsmeile Neon Strip.',
  },
  {
    id: 'casino-neon-bay',
    name: 'Casino Neon Bay',
    kind: 'fun',
    district: 'neonstrip',
    x: 680,
    z: -120,
    description: 'Spielbank an der Neon-Strip-Allee.',
  },
  {
    id: 'lichtspielhaus',
    name: 'Lichtspielhaus – altes Kino',
    kind: 'fun',
    district: 'neonstrip',
    x: 680,
    z: 40,
    description: 'Traditionskino an der Vergnügungsmeile mit begehbarem Foyer.',
  },
  {
    id: 'neon-bowl',
    name: 'Neon Bowl',
    kind: 'fun',
    district: 'neonstrip',
    x: 646,
    z: -200,
    description: 'Bowling-Bahn an der Neon-Strip-Allee mit drei Bahnen und Rekordliste (ab v4.4).',
  },
  {
    id: 'pixel-palast',
    name: 'Pixel-Palast Spielhalle',
    kind: 'fun',
    district: 'neonstrip',
    x: 646,
    z: 120,
    description: 'Kleine Spielhalle mit Ufo-Automat und Highscore-Liste (ab v4.4).',
  },
  {
    id: 'billiardclub-alte-muenze',
    name: 'Billiardclub Alte Münze',
    kind: 'fun',
    district: 'altstadt',
    x: -169,
    z: -600,
    description: 'Billardclub in der Altstadt mit zwei Tischen (ab v4.4).',
  },
  ...INDUSTRY_POIS,
  ...RURAL_POIS,
  ...OUTSKIRTS_POIS,
];

/* ------------------------------------------------------------------ Stunt-Rampen */

export interface StuntRamp {
  id: string;
  x: number;
  z: number;
  /** Drehung um Y; lokal +X ist die Auffahrtrichtung. */
  yaw: number;
  length: number;
  width: number;
  height: number;
}

export const STUNT_RAMPS: readonly StuntRamp[] = [
  { id: 'stunt-eisenkai', x: -360, z: 360, yaw: -Math.PI / 2, length: 10, width: 7, height: 2.4 },
  { id: 'stunt-lagune', x: 200, z: 440, yaw: 0, length: 10, width: 7, height: 2.4 },
  { id: 'stunt-ost', x: 360, z: 200, yaw: Math.PI / 2, length: 10, width: 7, height: 2.4 },
  // v3.1: je eine Rampe in Altstadt, Lindenpark und Neon Strip (Baustellen-Blöcke).
  { id: 'stunt-altstadt', x: 280, z: -680, yaw: 0, length: 10, width: 7, height: 2.4 },
  { id: 'stunt-lindenpark', x: -680, z: 200, yaw: Math.PI / 2, length: 10, width: 7, height: 2.4 },
  { id: 'stunt-neonstrip', x: 680, z: -280, yaw: Math.PI, length: 10, width: 7, height: 2.4 },
  ...RURAL_STUNT_RAMPS,
  ...OUTSKIRTS_RAMPS,
];

const RAMP_BY_BLOCK: Readonly<Record<string, StuntRamp>> = (() => {
  const map: Record<string, StuntRamp> = {};
  for (const ramp of STUNT_RAMPS) {
    const { bx, bz } = blockIndexOfPoint(ramp.x, ramp.z);
    map[`${bx},${bz}`] = ramp;
  }
  return map;
})();

/** Höhe der Rampe an (x, z) oder null, wenn der Punkt nicht auf einer Rampe liegt. */
export interface RampLocalPoint {
  /** 0 = Rampe Anfang (flach), 1 = Sprungkante. */
  t: number;
  /** Höhe der Rampenoberseite an diesem Punkt. */
  height: number;
  lx: number;
  lz: number;
}

/**
 * Rechnet einen Weltpunkt in das lokale Rampenraster um. Lokal +X ist die Auffahrtrichtung,
 * die Drehung entspricht genau geo.addRamp/THREE.Object3D (x = lx*cos + lz*sin, z = -lx*sin + lz*cos).
 * Hinweis: Die frühere Version nutzte die umgekehrte Drehrichtung und spiegelte damit die
 * Rampe an der XZ-Ebene – Fahrzeuge und Spieler liefen neben der sichtbaren Rampe ins Leere.
 */
export function rampLocalPoint(ramp: StuntRamp, x: number, z: number): RampLocalPoint | null {
  const dx = x - ramp.x;
  const dz = z - ramp.z;
  const cos = Math.cos(ramp.yaw);
  const sin = Math.sin(ramp.yaw);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  if (Math.abs(lx) > ramp.length / 2 || Math.abs(lz) > ramp.width / 2) return null;
  const t = (lx + ramp.length / 2) / ramp.length;
  return { t, height: Math.max(0, t) * ramp.height, lx, lz };
}

export function getRampHeight(x: number, z: number): number | null {
  for (const ramp of STUNT_RAMPS) {
    const local = rampLocalPoint(ramp, x, z);
    if (local) return local.height;
  }
  return null;
}

/* ------------------------------------------------------------------ Hindernisse für Flug-/Helikopter-Kollision */

interface ObstacleBox {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  top: number;
}

let obstacleCache: ObstacleBox[] | null = null;

/** Alle festen Gebäude-Kästen (Stadtblöcke + Land) als einfache Hindernisliste. */
function obstacleBoxes(): ObstacleBox[] {
  if (obstacleCache) return obstacleCache;
  const list: ObstacleBox[] = [];
  for (let bx = 0; bx < 20; bx += 1) {
    for (let bz = 0; bz < 20; bz += 1) {
      const plan = getBlockPlan(bx, bz);
      const baseY = plan.outer && plan.bounds.z0 >= 560 ? 0.04 : SIDEWALK_HEIGHT;
      for (const b of plan.buildings) {
        list.push({
          x0: b.x - b.w / 2,
          x1: b.x + b.w / 2,
          z0: b.z - b.d / 2,
          z1: b.z + b.d / 2,
          top: baseY + b.h,
        });
      }
    }
  }
  for (const c of ruralBuildingColliders()) {
    const cx = (c.x0 + c.x1) / 2;
    const cz = (c.z0 + c.z1) / 2;
    list.push({ x0: c.x0, x1: c.x1, z0: c.z0, z1: c.z1, top: Math.max(0, ruralGroundHeight(cx, cz)) + c.h });
  }
  obstacleCache = list;
  return list;
}

/** Höchste Gebäude-Oberkante an (x, z) in Metern oder 0, wenn dort frei ist (für Heli-Kollision). */
export function cityObstacleTopAt(x: number, z: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  let top = 0;
  for (const box of obstacleBoxes()) {
    if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) continue;
    if (box.top > top) top = box.top;
  }
  return top;
}

/* ------------------------------------------------------------------ Stege (Hafen) */

export interface PierDef {
  x: number;
  z0: number;
  z1: number;
  halfWidth: number;
}

export const PIERS: readonly PierDef[] = [
  { x: -80, z0: PROMENADE_START_Z, z1: 776, halfWidth: 6 },
  { x: -240, z0: PROMENADE_START_Z, z1: 784, halfWidth: 7 },
  { x: -400, z0: PROMENADE_START_Z, z1: 770, halfWidth: 6 },
];

/* ------------------------------------------------------------------ Wahrzeichen (Kollider) */

export type LandmarkKind = 'crane' | 'lighthouse' | 'lifeguard' | 'observation' | 'stadium' | 'ferris';

export interface LandmarkDef {
  id: string;
  kind: LandmarkKind;
  x: number;
  z: number;
  yaw: number;
}

/** Zusätzliche markante Bauwerke (nur Darstellung + passender Kollider, keine POI-Verschiebung). */
export const LANDMARKS: readonly LandmarkDef[] = [
  { id: 'crane-eisenkai', kind: 'crane', x: -320, z: 688, yaw: 0.16 },
  { id: 'crane-kai-mitte', kind: 'crane', x: -160, z: 690, yaw: -0.12 },
  { id: 'crane-kai-west', kind: 'crane', x: -480, z: 688, yaw: 0.08 },
  { id: 'lighthouse', kind: 'lighthouse', x: 520, z: 702, yaw: 0 },
  { id: 'lifeguard-west', kind: 'lifeguard', x: 120, z: 690, yaw: 0 },
  { id: 'lifeguard-ost', kind: 'lifeguard', x: 440, z: 690, yaw: 0 },
  // Neue Wahrzeichen der Außenbezirke (Altstadt, Lindenpark, Neon Strip).
  { id: 'kronenturm', kind: 'observation', x: 120, z: -680, yaw: 0 },
  { id: 'lindenstadion', kind: 'stadium', x: -680, z: -360, yaw: 0 },
  { id: 'neonrad', kind: 'ferris', x: 680, z: -440, yaw: 0 },
];

export interface LandmarkColliderDef {
  id: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  height: number;
}

/** Feste Kollider der Wahrzeichen (müssen zur Darstellung in buildings.ts passen). */
export const LANDMARK_COLLIDERS: readonly LandmarkColliderDef[] = LANDMARKS.map((lm) => {
  const half =
    lm.kind === 'crane' ? 5.2 : lm.kind === 'lighthouse' ? 3.2 : lm.kind === 'observation' ? 4.5 : lm.kind === 'stadium' ? 29 : lm.kind === 'ferris' ? 9 : 1.8;
  const halfZ = lm.kind === 'crane' ? 4.7 : lm.kind === 'stadium' ? 23 : lm.kind === 'ferris' ? 4.5 : half;
  const height =
    lm.kind === 'crane' ? 20 : lm.kind === 'lighthouse' ? 22 : lm.kind === 'observation' ? 46 : lm.kind === 'stadium' ? 17 : lm.kind === 'ferris' ? 38 : 4.5;
  // Rettungsturm: Rampe reicht 3,4 m nach Süden (+Z).
  const z0 = lm.kind === 'lifeguard' ? lm.z - 2.2 : lm.z - halfZ;
  const z1 = lm.kind === 'lifeguard' ? lm.z + 3.6 : lm.z + halfZ;
  return { id: lm.id, x0: lm.x - half, x1: lm.x + half, z0, z1, height };
});

export function isOnPier(x: number, z: number): boolean {
  if (z < PROMENADE_START_Z || z > 790) return false;
  for (const pier of PIERS) {
    if (Math.abs(x - pier.x) <= pier.halfWidth && z <= pier.z1) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ Bodenhöhe */

/** Ist (x, z) auf einer Fahrbahn (nicht Gehweg/Block)? */
export function isOnRoad(x: number, z: number): boolean {
  if (x < LAND_MAX_X) return isOnRuralRoad(x, z);
  if (x > WORLD_HALF && z < PROMENADE_START_Z) return outskirtsSurfaceAt(x, z) === 'asphalt';
  const gx = Math.round(x / 80) * 80;
  const gz = Math.round(z / 80) * 80;
  const vs = verticalSpan(gx);
  if (vs && z >= vs.from - 0.25 && z <= vs.to + 0.25 && Math.abs(x - gx) <= vs.width / 2 + 0.25) return true;
  const hs = horizontalSpan(gz);
  if (hs && x >= hs.from - 0.25 && x <= hs.to + 0.25 && Math.abs(z - gz) <= hs.width / 2 + 0.25) return true;
  return false;
}

/**
 * Einfache Bodenhöhe für Fahrzeuge/Spieler: Straßen 0, Gehweg/Blockplattform 0.16,
 * Außenbezirk 0.02, Promenade/Kai 0.16, Strand abfallend, Wasser negativ, Stege 0.12, Rampen schräg.
 */
export function getGroundHeight(x: number, z: number): number {
  const ramp = getRampHeight(x, z);
  if (ramp !== null) return ramp;
  // Regionalflughafen östlich der Stadt (ab v3.7): eigene Slab-/Bahn-Höhe.
  if (isOnAirport(x, z)) return airportGroundHeight(x, z);
  // Berggebiet östlich der Stadt (Bergtunnel, Bergstraße, Schotterpiste).
  if (x > WORLD_HALF && z < PROMENADE_START_Z) return outskirtsGroundHeight(x, z);
  if (x < LAND_MAX_X) return ruralGroundHeight(x, z);
  if (isOnPier(x, z)) return 0.12;
  if (z >= PROMENADE_START_Z) {
    if (x >= 0) {
      if (z <= PROMENADE_END_Z) return SIDEWALK_HEIGHT;
      if (z <= WATERLINE_Z) {
        const t = (z - PROMENADE_END_Z) / (WATERLINE_Z - PROMENADE_END_Z);
        return 0.05 + t * (WATER_LEVEL - 0.03 - 0.05);
      }
      return WATER_LEVEL;
    }
    if (z <= WATERLINE_Z) return SIDEWALK_HEIGHT;
    return WATER_LEVEL;
  }
  if (isOnRoad(x, z)) return 0;
  if (Math.abs(x) <= RING_COORD && Math.abs(z) <= RING_COORD) return SIDEWALK_HEIGHT;
  // Außenband der neuen Stadtteile (Altstadt, Lindenpark, Neon Strip) liegt auf Gehwegniveau.
  if (z < RING_COORD) return SIDEWALK_HEIGHT;
  return OUTER_GROUND_HEIGHT;
}

/* ------------------------------------------------------------------ Blockpläne */

export type BlockKind =
  | 'towers'
  | 'commercial'
  | 'plaza'
  | 'parking'
  | 'houses'
  | 'park'
  | 'warehouse'
  | 'containers'
  | 'yard'
  | 'beachLow'
  | 'beachPark'
  | 'promenade'
  | 'harborYard'
  | 'harborQuay'
  | 'forest'
  | 'businessPark'
  | 'oldTown'
  | 'rowHouses'
  | 'neonBlock'
  | 'market'
  | 'parkPond'
  | 'open'
  | 'construction';

export type LotSurface = 'concrete' | 'grass' | 'sand' | 'asphalt' | 'none';

export interface BuildingSpec {
  key: string;
  x: number;
  z: number;
  /** Footprint in Metern (X- und Z-Ausdehnung). */
  w: number;
  d: number;
  h: number;
  yaw: number;
  name?: string;
}

export interface VegetationSpec {
  key: string;
  x: number;
  z: number;
  /** Zielhöhe in Metern. */
  height: number;
  yaw: number;
}

export interface ContainerSpec {
  x: number;
  z: number;
  yaw: number;
  stack: number;
  color: number;
}

export interface BenchSpec {
  x: number;
  z: number;
  yaw: number;
}

export interface FenceSpec {
  x: number;
  z: number;
  yaw: number;
}

export interface VehicleBarrierSpec {
  /** Parkende Fahrzeuge (nur Daten für Fahrzeug-Chat: Position + Yaw). */
  x: number;
  z: number;
  yaw: number;
}

export interface BlockPlan {
  bx: number;
  bz: number;
  key: string;
  kind: BlockKind;
  district: DistrictId;
  bounds: Rect;
  lot: Rect;
  surface: LotSurface;
  buildings: BuildingSpec[];
  vegetation: VegetationSpec[];
  containers: ContainerSpec[];
  benches: BenchSpec[];
  parkingLines: { x: number; z: number; sx: number; sz: number }[];
  lamps: { x: number; z: number; yaw: number }[];
  trash: { x: number; z: number; yaw: number; kind: 'trashcan' | 'dumpster' }[];
  fences: FenceSpec[];
  ramps: StuntRamp[];
  monument: { x: number; z: number; size: number; height: number } | null;
  /** Teich in einem Park (Lindenpark) oder null. */
  pond: { x: number; z: number; rx: number; rz: number } | null;
  /** Baustelle mit Absperrung (Straßenleben). */
  construction: boolean;
  parkingSpots: VehicleBarrierSpec[];
  /** true, wenn dieser Block im Außenband (außerhalb des Rings) liegt. */
  outer: boolean;
}

interface ForcedBlock {
  kind: BlockKind;
  landmark?: { name: string; model: string; height: number };
}

const FORCED_BLOCKS: Readonly<Record<string, ForcedBlock>> = {
  '9,9': { kind: 'plaza' },
  '10,9': { kind: 'park' },
  '9,10': { kind: 'containers' },
  '10,10': { kind: 'plaza' },
  '6,6': { kind: 'commercial', landmark: { name: 'Neon Medical Center', model: 'commercial-e', height: 42 } },
  '8,8': { kind: 'commercial', landmark: { name: 'Revier 1 – Neon Heights', model: 'commercial-f', height: 34 } },
  '13,6': { kind: 'park' },
  '6,12': { kind: 'warehouse', landmark: { name: 'Polizei Hafenwache', model: 'commercial-f', height: 16 } },
  '12,12': { kind: 'commercial', landmark: { name: 'Rettungswache Lagune', model: 'commercial-b', height: 17 } },
  '13,13': { kind: 'commercial', landmark: { name: 'Grand Lagoon Hotel', model: 'commercial-g', height: 74 } },
  '5,14': { kind: 'yard' },
  '12,15': { kind: 'parking' },
  '14,12': { kind: 'parking' },
  // ---- Altstadt Kronenviertel (Nordband) ----
  '9,1': { kind: 'market' },
  '10,1': { kind: 'towers' },
  '11,1': { kind: 'open' },
  '7,1': { kind: 'commercial', landmark: { name: 'Restaurant Krone & Kelle', model: 'commercial-b', height: 14 } },
  '12,1': { kind: 'commercial', landmark: { name: 'Polizeiwache Altstadt', model: 'commercial-f', height: 22 } },
  '8,0': { kind: 'commercial', landmark: { name: 'Kontorhaus Kronenviertel', model: 'commercial-e', height: 40 } },
  '13,1': { kind: 'construction' },
  // ---- Lindenpark (Westband) ----
  '1,9': { kind: 'parkPond' },
  '1,5': { kind: 'open' },
  '1,10': { kind: 'commercial', landmark: { name: 'Tankstelle Lindenhof', model: 'commercial-a', height: 9 } },
  '1,12': { kind: 'construction' },
  // ---- Neon Strip (Ostband) ----
  '18,4': { kind: 'open' },
  '18,8': { kind: 'commercial', landmark: { name: 'Casino Neon Bay', model: 'commercial-g', height: 34 } },
  '18,10': { kind: 'commercial', landmark: { name: 'Lichtspielhaus', model: 'commercial-b', height: 17 } },
  '18,6': { kind: 'construction' },
  // ---- Industriegebiet Ost (v8.8): 9 freie Blöcke für die eigene Industrie-Bebauung ----
  '14,14': { kind: 'open' },
  '15,14': { kind: 'open' },
  '16,14': { kind: 'open' },
  '14,15': { kind: 'open' },
  '15,15': { kind: 'open' },
  '16,15': { kind: 'open' },
  '14,16': { kind: 'open' },
  '15,16': { kind: 'open' },
  '16,16': { kind: 'open' },
};

const TOWER_MODELS = ['skyscraper-a', 'skyscraper-b', 'skyscraper-c'];
const MIDRISE_MODELS = [
  'commercial-a',
  'commercial-b',
  'commercial-c',
  'commercial-d',
  'commercial-e',
  'commercial-f',
  'commercial-g',
  'commercial-h',
];
const LOW_SHOP_MODELS = ['commercial-a', 'commercial-b', 'commercial-c', 'commercial-d'];
const HOUSE_MODELS = [
  'house-a',
  'house-b',
  'house-c',
  'house-d',
  'house-e',
  'house-f',
  'house-g',
  'house-h',
  'house-i',
  'house-j',
];
// Lagunenbucht: Villen, Strandhaus auf Stelzen und Mid-Century-Haus statt Reihenhäusern aus dem Wohnviertel.
const BEACH_MODELS = ['house-h', 'house-i', 'house-j', 'house-k', 'house-l', 'commercial-a', 'commercial-b'];
const INDUSTRIAL_MODELS = ['industrial-a', 'industrial-b', 'industrial-c', 'industrial-d', 'industrial-e', 'industrial-f'];

const CONTAINER_COLORS = [0xb5522e, 0x2e6f8a, 0x9a8f6a, 0x7a3030, 0x4f6a4a, 0x8a8f96];

function blockLot(bounds: Rect): { lot: Rect; sides: { west: boolean; east: boolean; north: boolean; south: boolean; roadHalf: { west: number; east: number; north: number; south: number } } } {
  const spansZ = (vs: RoadSpan | null): boolean => !!vs && vs.from <= bounds.z0 + 0.01 && vs.to >= bounds.z1 - 0.01;
  const spansX = (hs: RoadSpan | null): boolean => !!hs && hs.from <= bounds.x0 + 0.01 && hs.to >= bounds.x1 - 0.01;
  const westSpan = spansZ(verticalSpan(bounds.x0)) ? verticalSpan(bounds.x0) : null;
  const eastSpan = spansZ(verticalSpan(bounds.x1)) ? verticalSpan(bounds.x1) : null;
  const northSpan = spansX(horizontalSpan(bounds.z0)) ? horizontalSpan(bounds.z0) : null;
  const southSpan = spansX(horizontalSpan(bounds.z1)) ? horizontalSpan(bounds.z1) : null;
  const westHalf = westSpan ? westSpan.width / 2 : 0;
  const eastHalf = eastSpan ? eastSpan.width / 2 : 0;
  const northHalf = northSpan ? northSpan.width / 2 : 0;
  const southHalf = southSpan ? southSpan.width / 2 : 0;
  const w = westHalf > 0 ? westHalf + SIDEWALK_WIDTH : 0;
  const e = eastHalf > 0 ? eastHalf + SIDEWALK_WIDTH : 0;
  const n = northHalf > 0 ? northHalf + SIDEWALK_WIDTH : 0;
  const s = southHalf > 0 ? southHalf + SIDEWALK_WIDTH : 0;
  return {
    lot: { x0: bounds.x0 + w, x1: bounds.x1 - e, z0: bounds.z0 + n, z1: bounds.z1 - s },
    sides: { west: w > 0, east: e > 0, north: n > 0, south: s > 0, roadHalf: { west: westHalf, east: eastHalf, north: northHalf, south: southHalf } },
  };
}

function subdivide(lot: Rect, nx: number, nz: number, gap: number): Rect[] {
  const cells: Rect[] = [];
  const cw = (lot.x1 - lot.x0) / nx;
  const ch = (lot.z1 - lot.z0) / nz;
  for (let ix = 0; ix < nx; ix += 1) {
    for (let iz = 0; iz < nz; iz += 1) {
      const x0 = lot.x0 + ix * cw + gap / 2;
      const x1 = lot.x0 + (ix + 1) * cw - gap / 2;
      const z0 = lot.z0 + iz * ch + gap / 2;
      const z1 = lot.z0 + (iz + 1) * ch - gap / 2;
      cells.push({ x0, z0, x1, z1 });
    }
  }
  return cells;
}

function placeInCell(
  cell: Rect,
  key: string,
  height: number,
  fill: number,
  rng: () => number,
  name?: string,
): BuildingSpec {
  const cw = cell.x1 - cell.x0;
  const cd = cell.z1 - cell.z0;
  const w = Math.max(4, cw * fill);
  const d = Math.max(4, cd * fill);
  const maxJx = Math.max(0, (cw - w) / 2);
  const maxJz = Math.max(0, (cd - d) / 2);
  const x = (cell.x0 + cell.x1) / 2 + (rng() * 2 - 1) * maxJx * 0.7;
  const z = (cell.z0 + cell.z1) / 2 + (rng() * 2 - 1) * maxJz * 0.7;
  const spec: BuildingSpec = { key, x, z, w, d, h: height, yaw: rng() < 0.5 ? 0 : Math.PI };
  if (name) spec.name = name;
  return spec;
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
}

function buildingRect(b: BuildingSpec, margin = 0): Rect {
  const hw = b.w / 2 + margin;
  const hd = b.d / 2 + margin;
  return { x0: b.x - hw, x1: b.x + hw, z0: b.z - hd, z1: b.z + hd };
}

function containerRect(c: ContainerSpec, margin = 0): Rect {
  const hw = 3.1 + margin;
  const hd = 1.3 + margin;
  return { x0: c.x - hw, x1: c.x + hw, z0: c.z - hd, z1: c.z + hd };
}

function rampRect(ramp: StuntRamp, margin = 0): Rect {
  // Rampen sind achsenparallel (yaw ist ein Vielfaches von 90°).
  const alongX = Math.abs(Math.cos(ramp.yaw)) > 0.5;
  const hx = (alongX ? ramp.length : ramp.width) / 2 + margin;
  const hz = (alongX ? ramp.width : ramp.length) / 2 + margin;
  return { x0: ramp.x - hx, x1: ramp.x + hx, z0: ramp.z - hz, z1: ramp.z + hz };
}

function seedForBlock(bx: number, bz: number): number {
  return ((bx + 17) * 73856093) ^ ((bz + 31) * 19349663) ^ 0x9e3779b9;
}

function outerKind(district: DistrictId, bx: number, bz: number, rng: () => number): BlockKind {
  // Südband: z >= 560 (Blockreihe 17..19)
  if (bz >= 17) {
    if (bx >= 10) return bz === 17 ? 'beachPark' : 'promenade';
    return bz === 17 ? 'harborYard' : 'harborQuay';
  }
  const r = rng();
  if (district === 'altstadt') {
    if (r < 0.32) return 'towers';
    if (r < 0.56) return 'commercial';
    if (r < 0.86) return 'oldTown';
    if (r < 0.94) return 'parking';
    return 'plaza';
  }
  if (district === 'wohnpark') {
    if (r < 0.5) return 'rowHouses';
    if (r < 0.72) return 'houses';
    if (r < 0.9) return 'park';
    if (r < 0.95) return 'parking';
    return 'commercial';
  }
  if (district === 'neonstrip') {
    if (r < 0.46) return 'neonBlock';
    if (r < 0.68) return 'commercial';
    if (r < 0.86) return 'parking';
    if (r < 0.95) return 'plaza';
    return 'construction';
  }
  if (district === 'residential') return 'forest';
  if (district === 'beach') return 'beachPark';
  if (district === 'industrial') return 'harborYard';
  return 'businessPark';
}

function insideKind(district: DistrictId, rng: () => number): BlockKind {
  const r = rng();
  if (district === 'downtown') {
    if (r < 0.68) return 'towers';
    if (r < 0.84) return 'commercial';
    if (r < 0.93) return 'plaza';
    return 'parking';
  }
  if (district === 'residential') {
    if (r < 0.66) return 'houses';
    if (r < 0.85) return 'park';
    if (r < 0.93) return 'parking';
    return 'commercial';
  }
  if (district === 'industrial') {
    if (r < 0.52) return 'warehouse';
    if (r < 0.74) return 'containers';
    if (r < 0.93) return 'yard';
    return 'parking';
  }
  if (r < 0.46) return 'beachLow';
  if (r < 0.76) return 'beachPark';
  if (r < 0.9) return 'parking';
  return 'commercial';
}

function surfaceForKind(kind: BlockKind, district: DistrictId): LotSurface {
  switch (kind) {
    case 'towers':
    case 'commercial':
    case 'plaza':
    case 'oldTown':
    case 'neonBlock':
    case 'market':
    case 'open':
      return 'concrete';
    case 'construction':
      return 'none';
    case 'parking':
    case 'warehouse':
    case 'containers':
      return 'asphalt';
    case 'yard':
    case 'harborQuay':
      return 'concrete';
    case 'houses':
    case 'rowHouses':
    case 'park':
    case 'parkPond':
    case 'beachPark':
    case 'forest':
    case 'businessPark':
      return district === 'beach' ? 'sand' : 'grass';
    case 'beachLow':
      return 'grass';
    case 'harborYard':
      return 'concrete';
    case 'promenade':
      return 'none';
    default:
      return 'concrete';
  }
}

/**
 * Erzeugt den deterministischen Plan für einen 80-m-Block (Gebäude, Vegetation, Container,
 * Ampeln/Laternen-Standorte, Laternen, Mülltonnen, Zäune, Parkbuchten, Rampe).
 */
export function getBlockPlan(bx: number, bz: number): BlockPlan {
  const bounds = blockBounds(bx, bz);
  const cx = (bounds.x0 + bounds.x1) / 2;
  const cz = (bounds.z0 + bounds.z1) / 2;
  const district = districtAt(cx, cz);
  const { lot, sides } = blockLot(bounds);
  const outer = bx < 3 || bx > 16 || bz < 3 || bz > 16;
  const key = `${bx},${bz}`;
  const rng = mulberry32(seedForBlock(bx, bz));
  const forced = FORCED_BLOCKS[key];
  const kind: BlockKind = forced ? forced.kind : outer ? outerKind(district, bx, bz, rng) : insideKind(district, rng);

  const plan: BlockPlan = {
    bx,
    bz,
    key,
    kind,
    district,
    bounds,
    lot,
    surface: surfaceForKind(kind, district),
    buildings: [],
    vegetation: [],
    containers: [],
    benches: [],
    parkingLines: [],
    lamps: [],
    trash: [],
    fences: [],
    ramps: [],
    monument: null,
    pond: null,
    construction: kind === 'construction',
    parkingSpots: [],
    outer,
  };

  if (kind === 'promenade' || kind === 'harborQuay') {
    // Promenade und Kai werden im Chunk-Builder als Band aufgebaut; nur Möblierung hier.
    if (kind === 'promenade') {
      for (let x = bounds.x0 + 10; x < bounds.x1 - 4; x += 22) {
        plan.vegetation.push({ key: 'tree_palm', x: x + (rng() - 0.5) * 3, z: 650 + (rng() - 0.5) * 1.6, height: 8.5 + rng() * 2.5, yaw: rng() * Math.PI * 2 });
      }
      for (let x = bounds.x0 + 18; x < bounds.x1 - 8; x += 40) {
        plan.benches.push({ x, z: 643.2, yaw: 0 });
      }
    }
    return plan;
  }

  const ramp = RAMP_BY_BLOCK[key];
  if (ramp) plan.ramps.push(ramp);

  const blocked: Rect[] = plan.ramps.map((r) => rampRect(r, 2.5));

  const addBuilding = (spec: BuildingSpec): void => {
    plan.buildings.push(spec);
    blocked.push(buildingRect(spec, 1.2));
  };

  const lotW = lot.x1 - lot.x0;
  const lotD = lot.z1 - lot.z0;

  // ---- Gebäude je Blocktyp
  if (forced?.landmark) {
    const lm = forced.landmark;
    const size = Math.min(lotW, lotD);
    const w = size * 0.72;
    const d = size * 0.66;
    addBuilding({ key: lm.model, x: (lot.x0 + lot.x1) / 2, z: (lot.z0 + lot.z1) / 2 - 2, w, d, h: lm.height, yaw: 0, name: lm.name });
  } else if (kind === 'towers') {
    const cells = subdivide(lot, 2, 2, 3.5);
    for (const cell of cells) {
      if (rng() < 0.12) continue;
      if (rng() < 0.62) {
        const model = TOWER_MODELS[Math.floor(rng() * TOWER_MODELS.length)]!;
        addBuilding(placeInCell(cell, model, 58 + rng() * 88, 0.86, rng));
      } else {
        const model = MIDRISE_MODELS[4 + Math.floor(rng() * 4)]!;
        addBuilding(placeInCell(cell, model, 22 + rng() * 26, 0.86, rng));
      }
    }
  } else if (kind === 'commercial') {
    const cells = subdivide(lot, rng() < 0.5 ? 2 : 1, rng() < 0.5 ? 1 : 2, 3.5);
    for (const cell of cells) {
      const model = MIDRISE_MODELS[Math.floor(rng() * MIDRISE_MODELS.length)]!;
      addBuilding(placeInCell(cell, model, 12 + rng() * 24, 0.86, rng));
    }
  } else if (kind === 'houses') {
    const cells = subdivide(lot, 2, 2, 3);
    const skip = Math.floor(rng() * 4);
    cells.forEach((cell, index) => {
      if (index === skip) return;
      const model = HOUSE_MODELS[Math.floor(rng() * HOUSE_MODELS.length)]!;
      addBuilding(placeInCell(cell, model, 7 + rng() * 4.5, 0.78, rng));
    });
  } else if (kind === 'oldTown') {
    // Altstadthäuser mit Läden im Erdgeschoss (Geschäftshäuser + Giebelhäuser).
    const cells = subdivide(lot, 2, 2, 2.2);
    const models = ['commercial-a', 'commercial-b', 'commercial-c', 'commercial-d', 'house-a', 'house-b', 'house-c', 'house-d'];
    cells.forEach((cell, index) => {
      if (index === 3 && rng() < 0.6) return;
      const model = models[Math.floor(rng() * models.length)]!;
      addBuilding(placeInCell(cell, model, 8 + rng() * 9, 0.86, rng));
    });
  } else if (kind === 'rowHouses') {
    // Reihenhäuser: zwei Reihen mit je vier schmalen Häusern.
    const cells = subdivide(lot, 2, 4, 1.4);
    for (const cell of cells) {
      const model = HOUSE_MODELS[Math.floor(rng() * HOUSE_MODELS.length)]!;
      addBuilding(placeInCell(cell, model, 6.5 + rng() * 3.5, 0.9, rng));
    }
  } else if (kind === 'neonBlock') {
    // Vergnügungsmeile: dichte Häuser mit viel Neon (Schilder setzt der Chunk-Builder).
    const cells = subdivide(lot, 2, 2, 2.6);
    for (const cell of cells) {
      if (rng() < 0.1) continue;
      const model = MIDRISE_MODELS[Math.floor(rng() * MIDRISE_MODELS.length)]!;
      addBuilding(placeInCell(cell, model, 13 + rng() * 24, 0.88, rng));
    }
  } else if (kind === 'market') {
    // Marktplatz: offene Fläche mit Brunnen (Stände setzt der Chunk-Builder).
    const cxLot = (lot.x0 + lot.x1) / 2;
    const czLot = (lot.z0 + lot.z1) / 2;
    plan.monument = { x: cxLot, z: czLot, size: 4.2, height: 5.2 };
    blocked.push({ x0: cxLot - 4, x1: cxLot + 4, z0: czLot - 4, z1: czLot + 4 });
  } else if (kind === 'parkPond') {
    // Lindenpark: Teich in der Mitte, Brunnen im Teich.
    const cxLot = (lot.x0 + lot.x1) / 2;
    const czLot = (lot.z0 + lot.z1) / 2;
    plan.pond = { x: cxLot, z: czLot, rx: Math.min(15, lotW * 0.3), rz: Math.min(12, lotD * 0.28) };
    blocked.push({ x0: cxLot - plan.pond.rx - 2, x1: cxLot + plan.pond.rx + 2, z0: czLot - plan.pond.rz - 2, z1: czLot + plan.pond.rz + 2 });
    plan.monument = { x: cxLot, z: czLot, size: 2.8, height: 3.4 };
  } else if (kind === 'open') {
    // Freie Fläche für Wahrzeichen (Aussichtsturm, Stadion, Riesenrad).
  } else if (kind === 'construction') {
    // Baustelle: nur Absperrung und Material, kein Gebäude.
  } else if (kind === 'parking') {
    if (!ramp && rng() < 0.6) {
      const cells = subdivide(lot, 2, 2, 3);
      const cell = cells[Math.floor(rng() * cells.length)]!;
      const model = LOW_SHOP_MODELS[Math.floor(rng() * LOW_SHOP_MODELS.length)]!;
      addBuilding(placeInCell(cell, model, 8 + rng() * 6, 0.72, rng));
    }
    // Parkbuchten: Buchten entlang des Nordrands (oder Südrands, wenn Rampe im Norden).
    const stripeRows = plan.ramps.length > 0 && plan.ramps[0]!.z < (lot.z0 + lot.z1) / 2 ? [lot.z1 - 6.2] : [lot.z0 + 1.2];
    for (const rowZ of stripeRows) {
      for (let x = lot.x0 + 3; x <= lot.x1 - 3; x += 2.8) {
        if (plan.ramps.some((r) => rectsOverlap({ x0: x - 0.1, x1: x + 0.1, z0: rowZ, z1: rowZ + 5 }, rampRect(r, 1.5)))) continue;
        plan.parkingLines.push({ x, z: rowZ + 2.5, sx: 0.12, sz: 5 });
        if (rng() < 0.5) {
          plan.parkingSpots.push({ x: x + 1.4, z: rowZ + 2.6, yaw: Math.PI / 2 });
        }
      }
    }
  } else if (kind === 'warehouse') {
    const cells = subdivide(lot, 2, 2, 3.5);
    const main = { ...cells[0]!, x1: (cells[0]!.x1 + cells[1]!.x1) / 2 };
    const model = INDUSTRIAL_MODELS[Math.floor(rng() * INDUSTRIAL_MODELS.length)]!;
    addBuilding(placeInCell(main, model, 11 + rng() * 7, 0.9, rng));
    const specialRoll = rng();
    if (specialRoll < 0.4) {
      addBuilding(placeInCell(cells[3]!, 'tank', 9 + rng() * 2, 0.62, rng));
    } else if (specialRoll < 0.68) {
      addBuilding(placeInCell(cells[3]!, 'chimney', 26 + rng() * 8, 0.42, rng));
    } else if (specialRoll < 0.84) {
      addBuilding(placeInCell(cells[3]!, 'water-tower', 22 + rng() * 6, 0.4, rng));
    }
  } else if (kind === 'beachLow') {
    const cells = subdivide(lot, 2, 2, 3.5);
    const count = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < count; i += 1) {
      const cell = cells[(i + Math.floor(rng() * 2)) % 4]!;
      const model = BEACH_MODELS[Math.floor(rng() * BEACH_MODELS.length)]!;
      addBuilding(placeInCell(cell, model, 7 + rng() * 9, 0.78, rng));
    }
  } else if (kind === 'businessPark') {
    const cells = subdivide(lot, 2, 1, 4);
    const count = 1 + Math.floor(rng() * 2);
    for (let i = 0; i < count; i += 1) {
      const model = LOW_SHOP_MODELS[Math.floor(rng() * LOW_SHOP_MODELS.length)]!;
      addBuilding(placeInCell(cells[i]!, model, 10 + rng() * 10, 0.82, rng));
    }
    for (let x = lot.x0 + 4; x <= lot.x1 - 3; x += 2.8) {
      plan.parkingLines.push({ x, z: lot.z1 - 5.5, sx: 0.12, sz: 5 });
    }
  } else if (kind === 'yard' || kind === 'harborYard') {
    if (kind === 'yard' || rng() < 0.5) {
      const cells = subdivide(lot, 2, 2, 3.5);
      const cellIndex = plan.ramps.length > 0 ? 0 : Math.floor(rng() * 4);
      const model = INDUSTRIAL_MODELS[Math.floor(rng() * INDUSTRIAL_MODELS.length)]!;
      addBuilding(placeInCell(cells[cellIndex]!, model, 9 + rng() * 7, 0.8, rng));
    }
  }

  // ---- Container (gestapelt)
  const addContainers = (count: number, rows: number, startFrac: number, endFrac: number): void => {
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 8) {
      guard += 1;
      const colCount = Math.max(1, Math.floor((lotW * (endFrac - startFrac)) / 7));
      const col = Math.floor(rng() * colCount);
      const row = Math.floor(rng() * rows);
      const x = lot.x0 + lotW * startFrac + (col + 0.5) * ((lotW * (endFrac - startFrac)) / colCount);
      const z = lot.z0 + 3.4 + row * 3.5 + rng() * 0.5;
      const candidate: ContainerSpec = {
        x,
        z,
        yaw: 0,
        stack: 1 + Math.floor(rng() * 3),
        color: CONTAINER_COLORS[Math.floor(rng() * CONTAINER_COLORS.length)]!,
      };
      const rect = containerRect(candidate, 0.6);
      if (rect.x0 < lot.x0 + 1 || rect.x1 > lot.x1 - 1 || rect.z0 < lot.z0 + 1 || rect.z1 > lot.z1 - 1) continue;
      if (blocked.some((b) => rectsOverlap(b, rect))) continue;
      if (plan.containers.some((c) => rectsOverlap(containerRect(c, 0.3), rect))) continue;
      plan.containers.push(candidate);
      blocked.push(rect);
      placed += 1;
    }
  };

  if (kind === 'containers') {
    addContainers(10 + Math.floor(rng() * 4), 9, 0.08, 0.92);
  } else if (kind === 'yard') {
    addContainers(5 + Math.floor(rng() * 4), 5, 0.08, 0.92);
  } else if (kind === 'harborYard') {
    addContainers(5 + Math.floor(rng() * 4), 6, 0.08, 0.92);
  } else if (kind === 'warehouse') {
    addContainers(2 + Math.floor(rng() * 3), 4, 0.08, 0.5);
  }

  // ---- Vegetation (mit Kollisionsprüfung gegen Gebäude, Container, Rampe)
  const addVegetation = (count: number, keys: string[], minH: number, maxH: number, pad = 1.6, area: Rect = lot): void => {
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 10) {
      guard += 1;
      const x = area.x0 + 2 + rng() * Math.max(1, area.x1 - area.x0 - 4);
      const z = area.z0 + 2 + rng() * Math.max(1, area.z1 - area.z0 - 4);
      const rect: Rect = { x0: x - pad, x1: x + pad, z0: z - pad, z1: z + pad };
      if (blocked.some((b) => rectsOverlap(b, rect))) continue;
      if (plan.vegetation.some((v) => Math.abs(v.x - x) < 2.2 && Math.abs(v.z - z) < 2.2)) continue;
      plan.vegetation.push({
        key: keys[Math.floor(rng() * keys.length)]!,
        x,
        z,
        height: minH + rng() * (maxH - minH),
        yaw: rng() * Math.PI * 2,
      });
      placed += 1;
    }
  };

  const leafy = ['tree_default', 'tree_oak', 'tree_detailed', 'tree_detailed'];
  if (kind === 'parkPond') {
    addVegetation(8, leafy, 6.5, 10, 1.8);
    addVegetation(3, ['tree_palm', 'tree_palmTall'], 7.5, 10.5, 1.8);
    addVegetation(5, ['bush'], 1.0, 1.6, 1.0);
    const cxLot = (lot.x0 + lot.x1) / 2;
    const czLot = (lot.z0 + lot.z1) / 2;
    plan.benches.push(
      { x: cxLot - 14, z: czLot + 13, yaw: 0 },
      { x: cxLot + 14, z: czLot - 13, yaw: Math.PI },
      { x: cxLot + 14, z: czLot + 13, yaw: Math.PI },
    );
  } else if (kind === 'market') {
    addVegetation(3, leafy, 6, 8.5, 1.8);
    const cxLot = (lot.x0 + lot.x1) / 2;
    const czLot = (lot.z0 + lot.z1) / 2;
    plan.benches.push(
      { x: cxLot - 12, z: czLot - 12, yaw: 0 },
      { x: cxLot + 12, z: czLot + 12, yaw: Math.PI },
    );
  } else if (kind === 'rowHouses') {
    addVegetation(3, leafy, 5.5, 8.5, 1.4);
  } else if (kind === 'oldTown') {
    addVegetation(2, leafy, 5.5, 8, 1.5);
  } else if (kind === 'neonBlock') {
    if (rng() < 0.4) addVegetation(1, ['tree_palm'], 7, 9, 1.5);
  } else if (kind === 'park' || kind === 'beachPark') {
    if (district === 'beach' || kind === 'beachPark') {
      addVegetation(6, ['tree_palm', 'tree_palmTall'], 7.5, 11, 1.8);
      addVegetation(2, leafy, 6, 9, 1.8);
    } else {
      addVegetation(9, leafy, 6.5, 10, 1.8);
      addVegetation(3, ['tree_small', 'tree_cone'], 4, 6, 1.5);
    }
    addVegetation(5, ['bush'], 1.0, 1.6, 1.0);
    const cxLot = (lot.x0 + lot.x1) / 2;
    const czLot = (lot.z0 + lot.z1) / 2;
    plan.benches.push({ x: cxLot - 8, z: czLot + 2, yaw: 0 }, { x: cxLot + 8, z: czLot - 2, yaw: 0 });
  } else if (kind === 'plaza') {
    addVegetation(5, leafy, 6, 9, 1.8);
    addVegetation(2, ['bush'], 1, 1.4, 1.0);
    const cxLot = (lot.x0 + lot.x1) / 2;
    const czLot = (lot.z0 + lot.z1) / 2;
    plan.monument = { x: cxLot, z: czLot, size: 5.2, height: 6.5 };
    blocked.push({ x0: cxLot - 4, x1: cxLot + 4, z0: czLot - 4, z1: czLot + 4 });
    plan.benches.push(
      { x: cxLot - 9, z: czLot - 9, yaw: 0 },
      { x: cxLot + 9, z: czLot + 9, yaw: Math.PI },
      { x: cxLot - 9, z: czLot + 9, yaw: 0 },
      { x: cxLot + 9, z: czLot - 9, yaw: Math.PI },
    );
  } else if (kind === 'houses' || kind === 'beachLow') {
    addVegetation(2, district === 'beach' ? ['tree_palm'] : leafy, 5.5, 8.5, 1.5);
    addVegetation(1, ['bush'], 1.0, 1.5, 0.9);
  } else if (kind === 'forest') {
    addVegetation(14, ['tree_pineA', 'tree_pineB', 'tree_pineTall'], 8, 13, 1.6, lot);
    addVegetation(5, leafy, 6.5, 10, 1.6, lot);
    addVegetation(3, ['rock'], 1.2, 2.4, 1.4, lot);
  } else if (kind === 'businessPark') {
    addVegetation(4, leafy, 6, 9, 1.6);
  } else if (kind === 'harborYard' && rng() < 0.3) {
    addVegetation(3, ['tree_palm'], 7, 10, 1.6);
  } else if (kind === 'towers' || kind === 'commercial') {
    if (rng() < 0.5) addVegetation(2, leafy, 6, 8.5, 1.6);
  }

  // ---- Straßenmöbel: Laternen, Mülltonnen, Zäune
  const vehicleLampSpots: { x: number; z: number }[] = [];
  if (sides.west) vehicleLampSpots.push({ x: bounds.x0 + sides.roadHalf.west + 1.3, z: bounds.z0 + 18 + rng() * 44 });
  if (sides.east) vehicleLampSpots.push({ x: bounds.x1 - sides.roadHalf.east - 1.3, z: bounds.z0 + 18 + rng() * 44 });
  if (sides.north) vehicleLampSpots.push({ x: bounds.x0 + 18 + rng() * 44, z: bounds.z0 + sides.roadHalf.north + 1.3 });
  if (sides.south) vehicleLampSpots.push({ x: bounds.x0 + 18 + rng() * 44, z: bounds.z1 - sides.roadHalf.south - 1.3 });
  // Pro Block höchstens zwei Laternen (eine auf der West/Ost-Seite, eine auf Nord/Süd).
  const nsSpots = vehicleLampSpots.filter((s) => Math.abs(s.x - bounds.x0) < 12 || Math.abs(s.x - bounds.x1) < 12);
  const ewSpots = vehicleLampSpots.filter((s) => !nsSpots.includes(s));
  const chosen: { x: number; z: number }[] = [];
  if (nsSpots.length > 0) chosen.push(nsSpots[Math.floor(rng() * nsSpots.length)]!);
  if (ewSpots.length > 0) chosen.push(ewSpots[Math.floor(rng() * ewSpots.length)]!);
  if (chosen.length === 0 && vehicleLampSpots.length > 0) chosen.push(vehicleLampSpots[0]!);
  for (const spot of chosen) {
    const toVerticalRoad = Math.min(Math.abs(spot.x - bounds.x0), Math.abs(spot.x - bounds.x1)) < 12;
    plan.lamps.push({ x: spot.x, z: spot.z, yaw: toVerticalRoad ? (spot.x < (bounds.x0 + bounds.x1) / 2 ? 0 : Math.PI) : spot.z < (bounds.z0 + bounds.z1) / 2 ? Math.PI / 2 : -Math.PI / 2 });
  }

  const industrialKinds: BlockKind[] = ['warehouse', 'containers', 'yard', 'harborYard'];
  if (industrialKinds.includes(kind)) {
    plan.trash.push({ x: lot.x0 + 1.6, z: lot.z0 + 1.6, yaw: rng() * Math.PI, kind: 'dumpster' });
  } else if (kind !== 'forest') {
    plan.trash.push({ x: lot.x0 + 1.4, z: lot.z0 + 1.4, yaw: rng() * Math.PI, kind: 'trashcan' });
  }

  const addFenceRun = (edge: 'west' | 'north' | 'east' | 'south', gate: boolean): void => {
    const seg = 3.2;
    if (edge === 'west' || edge === 'east') {
      const x = edge === 'west' ? lot.x0 + 0.2 : lot.x1 - 0.2;
      const midZ = (lot.z0 + lot.z1) / 2;
      for (let z = lot.z0 + 1.6; z <= lot.z1 - 1.6; z += seg) {
        if (gate && Math.abs(z - midZ) < 4.8) continue;
        plan.fences.push({ x, z, yaw: Math.PI / 2 });
      }
    } else {
      const z = edge === 'north' ? lot.z0 + 0.2 : lot.z1 - 0.2;
      const midX = (lot.x0 + lot.x1) / 2;
      for (let x = lot.x0 + 1.6; x <= lot.x1 - 1.6; x += seg) {
        if (gate && Math.abs(x - midX) < 4.8) continue;
        plan.fences.push({ x, z, yaw: 0 });
      }
    }
  };

  if (kind === 'construction') {
    // Baustelle: Absperrgitter rundum, mittig offen für Fahrzeuge.
    plan.fences.push({ x: (lot.x0 + lot.x1) / 2, z: lot.z0 + 0.5, yaw: 0 });
    plan.fences.push({ x: (lot.x0 + lot.x1) / 2, z: lot.z1 - 0.5, yaw: 0 });
    plan.trash.push({ x: lot.x0 + 1.6, z: lot.z0 + 1.6, yaw: rng() * Math.PI, kind: 'dumpster' });
  } else if (kind === 'containers' || kind === 'yard' || kind === 'harborYard') {
    addFenceRun(rng() < 0.5 ? 'west' : 'north', true);
  } else if (kind === 'warehouse') {
    addFenceRun('south', true);
  } else if (kind === 'park' || kind === 'beachPark') {
    addFenceRun(rng() < 0.5 ? 'east' : 'south', false);
  } else if (kind === 'forest' && rng() < 0.5) {
    addFenceRun('south', false);
  }

  return plan;
}

/** Alle Blockpläne, deren Blockfläche den Chunk schneidet (4 Stück pro Chunk). */
export function getBlockPlansInChunk(cx: number, cz: number): BlockPlan[] {
  const bounds = chunkBounds(cx, cz);
  const bx0 = Math.floor((bounds.x0 + WORLD_HALF) / BLOCK_SIZE);
  const bz0 = Math.floor((bounds.z0 + WORLD_HALF) / BLOCK_SIZE);
  const plans: BlockPlan[] = [];
  for (let dx = 0; dx < 2; dx += 1) {
    for (let dz = 0; dz < 2; dz += 1) {
      const bx = bx0 + dx;
      const bz = bz0 + dz;
      if (bx < 0 || bx >= 20 || bz < 0 || bz >= 20) continue;
      plans.push(getBlockPlan(bx, bz));
    }
  }
  return plans;
}

/** Startposition (Spieler/Fahrzeug) an der zentralen Kreuzung, leicht abseits der Fahrbahn. */
export const PLAYER_SPAWN: Vec2 = { x: 9.2, z: -88 };
