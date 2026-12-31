import { KERB_HEIGHT, KERB_WIDTH, ROAD_HALF_WIDTH } from '../shared/constants.ts';
import { nearestOnTrack, SIDE_ROADS } from './track.ts';
import { ALTSTADT_PED_LOOP, ALTSTADT_SQUARE, HAFEN_PED_LOOP, HAFEN_QUAY } from './districts.ts';
import {
  cycleAt,
  junctionOffset,
  RING_WALK_LAT,
  RING_ZEBRA_BACK,
  sidePoint,
  trackPoint,
  ZEBRA_ALONG,
  type TrafficNetwork,
} from './traffic.ts';

/**
 * Fußgänger auf den Gehwegen: laufen, an der Ampel warten, bei Fußgänger-Grün
 * über den Zebrastreifen gehen. Reine Logik ohne Three.js, damit sie testbar ist.
 */

export type PedState = 'walking' | 'waiting' | 'crossing';

export interface PedEdge {
  type: 'walk' | 'cross';
  /** Kreuzung, deren Fußgängerampel die Querung steuert. */
  junction: number;
  length: number;
}

export interface PedRoute {
  id: string;
  /** Eckpunkte; Kante i geht von points[i] zu points[(i + 1) % n]. */
  points: Array<{ x: number; z: number }>;
  edges: PedEdge[];
  length: number;
}

export interface Ped {
  id: number;
  routeId: string;
  route: PedRoute;
  edgeIndex: number;
  edgeDist: number;
  state: PedState;
  x: number;
  z: number;
  y: number;
  yaw: number;
  /** Eigene Gehgeschwindigkeit (m/s). */
  walkSpeed: number;
  crossSpeed: number;
  /** Figur (Index in die GLB-Liste) und Farbvariante. */
  charIndex: number;
  scale: number;
  /** Wie oft diese Figur schon über die Straße ging. */
  crossings: number;
  /** Kleine Startverzögerung (s) nach Beginn von Fußgänger-Grün, damit nicht alle gleichzeitig losgehen. */
  startDelay: number;
}

export const PED_WALK_SPEED = 1.25;
// Querung muss in die Fußgänger-Grünphase passen (13 s abzüglich Anlauf-Fenster).
export const PED_CROSS_SPEED = 1.65;

/** Länge der Querung auf Nebenstraßen (Gehwegmitte links bis Gehwegmitte rechts). */
export function sideCrossHalf(roadIndex: number): number {
  const road = SIDE_ROADS[roadIndex]!;
  return road.halfWidth + road.sidewalk / 2;
}

/** Hauptstraßen-Querung an Kreuzung j (Zebrastreifen vor und hinter der Kreuzung). */
function mainZebraRoute(junctionIndex: number, s: number, half: number): PedRoute {
  const back = half + RING_ZEBRA_BACK;
  const sMinus = s - back;
  const sPlus = s + back;
  const lat = RING_WALK_LAT;
  const a0 = trackPoint(sMinus, lat);
  const a1 = trackPoint(sPlus, lat);
  const b1 = trackPoint(sPlus, -lat);
  const b0 = trackPoint(sMinus, -lat);
  const points = [a0, a1, b1, b0];
  const rawTypes: Array<'walk' | 'cross'> = ['walk', 'cross', 'walk', 'cross'];
  const edges: PedEdge[] = [];
  let total = 0;
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i]!;
    const q = points[(i + 1) % points.length]!;
    const length = Math.hypot(q.x - p.x, q.z - p.z);
    edges.push({ type: rawTypes[i]!, junction: junctionIndex, length });
    total += length;
  }
  return { id: `main-zebra-${junctionIndex}`, points, edges, length: total };
}

/** Querung über die Allee (Zebrastreifen am Anfang der Allee) mit Hin- und Rückweg auf beiden Gehwegen. */
function sideZebraRoute(roadIndex: number, junctionIndex: number): PedRoute {
  const road = SIDE_ROADS[roadIndex]!;
  const lat = road.halfWidth + road.sidewalk / 2;
  const alongStart = ZEBRA_ALONG;
  const walkLen = 34;
  const a0 = sidePoint(road, alongStart, lat);
  const a1 = sidePoint(road, alongStart + walkLen, lat);
  const b0 = sidePoint(road, alongStart, -lat);
  const b1 = sidePoint(road, alongStart + walkLen, -lat);
  // Hin und zurück auf derselben Seite, dann über den Zebrastreifen zur anderen Seite.
  const points = [a0, a1, a0, b0, b1, b0];
  const rawTypes: Array<'walk' | 'cross'> = ['walk', 'walk', 'cross', 'walk', 'walk', 'cross'];
  const edges: PedEdge[] = [];
  let total = 0;
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i]!;
    const q = points[(i + 1) % points.length]!;
    const length = Math.hypot(q.x - p.x, q.z - p.z);
    edges.push({ type: rawTypes[i]!, junction: junctionIndex, length });
    total += length;
  }
  return { id: `side-zebra-${road.id}`, points, edges, length: total };
}

/** Reine Gehweg-Runde ohne Querung (Hafen-Kai, Altstadt-Platz). */
function walkLoopRoute(id: string, loop: ReadonlyArray<readonly [number, number]>): PedRoute {
  const points = loop.map(([x, z]) => ({ x, z }));
  const edges: PedEdge[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p = points[i]!;
    const q = points[i + 1]!;
    const length = Math.hypot(q.x - p.x, q.z - p.z);
    edges.push({ type: 'walk', junction: -1, length });
    total += length;
  }
  // Letzter Punkt ist der Startpunkt (geschlossen): Kante zurück entfällt.
  points.pop();
  return { id, points, edges, length: total };
}

export interface PedRoutes {
  routes: PedRoute[];
}

/** Baut Fußgänger-Runden an zwei Kreuzungen (Allee und Oststraße) plus Hafen-Kai und Altstadt-Platz. */
export function createPedRoutes(network: TrafficNetwork): PedRoutes {
  const routes: PedRoute[] = [];
  for (const roadId of ['allee', 'ost']) {
    const roadIndex = SIDE_ROADS.findIndex((r) => r.id === roadId);
    const junction = network.junctions.find((j) => j.road.id === roadId);
    if (roadIndex < 0 || !junction) continue;
    routes.push(sideZebraRoute(roadIndex, junction.index));
    routes.push(mainZebraRoute(junction.index, junction.s, junction.half));
  }
  routes.push(walkLoopRoute('district-hafen-quay', HAFEN_PED_LOOP));
  routes.push(walkLoopRoute('district-altstadt-markt', ALTSTADT_PED_LOOP));
  return { routes };
}

/** Darf an dieser Querung gerade losgegangen werden? */
export function canStartCrossing(network: TrafficNetwork, timeSec: number, junctionIndex: number): boolean {
  const cyc = cycleAt(timeSec, junctionOffset(junctionIndex));
  return cyc.ped && cyc.pedCanStart;
}

export class PedestrianSystem {
  readonly network: TrafficNetwork;
  readonly routes: PedRoutes;
  readonly peds: Ped[] = [];
  /** Zähler für Tests und Bericht. */
  completedCrossings = 0;

  constructor(network: TrafficNetwork, seed = 4242) {
    this.network = network;
    this.routes = createPedRoutes(network);
    this.spawn(seed);
  }

  private spawn(seed: number): void {
    let s = seed >>> 0 || 1;
    const rnd = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const sideRoute = this.routes.routes.find((r) => r.id === 'side-zebra-allee')!;
    const mainRoute = this.routes.routes.find((r) => r.id.startsWith('main-zebra-') && r.id.endsWith('0'))!;
    const ostSide = this.routes.routes.find((r) => r.id === 'side-zebra-ost')!;
    const ostMain = this.routes.routes.find((r) => r.id.startsWith('main-zebra-') && !r.id.endsWith('0'))!;
    const place = (route: PedRoute, edgeIndex: number, edgeDist: number, charIndex: number): void => {
      const ped: Ped = {
        id: this.peds.length,
        routeId: route.id,
        route,
        edgeIndex,
        edgeDist,
        state: 'walking',
        x: 0,
        z: 0,
        y: KERB_HEIGHT,
        yaw: 0,
        walkSpeed: PED_WALK_SPEED * (0.86 + rnd() * 0.28),
        crossSpeed: PED_CROSS_SPEED * (1.03 + rnd() * 0.25),
        charIndex,
        scale: 2.1 + rnd() * 0.18,
        crossings: 0,
        startDelay: rnd() * 0.34,
      };
      // Start nur auf Gehweg-Kanten (eine Querung beginnt immer am Bordstein).
      if (route.edges[ped.edgeIndex]!.type === 'cross') {
        ped.edgeIndex = (ped.edgeIndex + 1) % route.edges.length;
        ped.edgeDist = 0;
      }
      ped.edgeDist = Math.min(ped.edgeDist, Math.max(0, route.edges[ped.edgeIndex]!.length - 0.2));
      this.placePed(ped);
      this.peds.push(ped);
    };
    // Allee: 4 Figuren auf dem Gehweg, 3 an der Hauptstraße (Kanten 0, 3 bzw. 0, 2 sind Gehwege).
    for (const d of [2, 9, 16]) place(sideRoute, 0, d, this.peds.length % 6);
    place(sideRoute, 3, 12, 5);
    for (const d of [1.5, 7]) place(mainRoute, 0, d, this.peds.length % 6);
    place(mainRoute, 2, 12, this.peds.length % 6);
    // Oststraße: 2 Figuren auf dem Gehweg, 3 an der Hauptstraße.
    for (const d of [6, 20]) place(ostSide, 0, d, this.peds.length % 6);
    for (const d of [3, 9]) place(ostMain, 2, d, this.peds.length % 6);
    place(ostMain, 0, 5, this.peds.length % 6);
    // Hafen: 3 Figuren am Kai (Gehweg am Wasser).
    const quay = this.routes.routes.find((r) => r.id === 'district-hafen-quay')!;
    for (const [edge, d] of [[1, 12], [1, 44], [3, 26]] as const) place(quay, edge, d, this.peds.length % 6);
    // Altstadt: 3 Figuren rund um den Brunnen.
    const markt = this.routes.routes.find((r) => r.id === 'district-altstadt-markt')!;
    for (const [edge, d] of [[0, 2], [4, 2], [8, 2]] as const) place(markt, edge, d, this.peds.length % 6);
  }

  private placePed(ped: Ped): void {
    const route = ped.route;
    const edge = route.edges[ped.edgeIndex]!;
    const p = route.points[ped.edgeIndex]!;
    const q = route.points[(ped.edgeIndex + 1) % route.points.length]!;
    const t = edge.length > 0 ? Math.min(1, Math.max(0, ped.edgeDist / edge.length)) : 0;
    ped.x = p.x + (q.x - p.x) * t;
    ped.z = p.z + (q.z - p.z) * t;
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const len = Math.hypot(dx, dz) || 1;
    ped.yaw = Math.atan2(dx / len, dz / len);
    if (edge.type === 'walk') {
      ped.y = KERB_HEIGHT;
    } else {
      // Am Bordstein steht die Figur auf dem Gehweg, auf der Fahrbahn auf Straßenhöhe.
      const toEnd = Math.min(ped.edgeDist, edge.length - ped.edgeDist);
      const ramp = Math.min(1, Math.max(0, toEnd / 0.7));
      ped.y = KERB_HEIGHT * (1 - ramp);
    }
  }

  /** Ein Simulationsschritt für alle Figuren. */
  update(dt: number, time: number): void {
    if (dt <= 0) return;
    for (const ped of this.peds) {
      const edge = ped.route.edges[ped.edgeIndex]!;
      if (ped.state === 'waiting') {
        // Losgehen nur am Anfang der Fußgänger-Grünphase, jede Figur mit eigener kleiner Verzögerung.
        const cyc = cycleAt(time, junctionOffset(edge.junction));
        if (cyc.ped && cyc.tIn >= ped.startDelay && cyc.tIn < ped.startDelay + 0.22) {
          ped.state = 'crossing';
        }
      } else {
        const speed = ped.state === 'crossing' ? ped.crossSpeed : ped.walkSpeed;
        ped.edgeDist += speed * dt;
        if (ped.edgeDist >= edge.length) {
          const wasCross = edge.type === 'cross';
          ped.edgeDist -= edge.length;
          const n = ped.route.edges.length;
          ped.edgeIndex = (ped.edgeIndex + 1) % n;
          if (wasCross) {
            ped.crossings += 1;
            this.completedCrossings += 1;
          }
          const next = ped.route.edges[ped.edgeIndex]!;
          if (next.type === 'cross') {
            ped.state = 'waiting';
            ped.edgeDist = 0;
          } else {
            ped.state = 'walking';
          }
        }
      }
      this.placePed(ped);
    }
  }

  debug(): Array<{ id: number; state: PedState; route: string; edge: number; x: number; z: number; crossings: number }> {
    return this.peds.map((p) => ({
      id: p.id,
      state: p.state,
      route: p.routeId,
      edge: p.edgeIndex,
      x: Math.round(p.x * 10) / 10,
      z: Math.round(p.z * 10) / 10,
      crossings: p.crossings,
    }));
  }
}

/** Prüft, ob eine Figur beim Laufen auf dem Gehweg bleibt (nicht auf der Fahrbahn). */
export function isOnSidewalk(x: number, z: number, routeId: string): boolean {
  if (routeId.startsWith('main-zebra')) {
    const hit = nearestOnTrack(x, z);
    return hit.dist >= ROAD_HALF_WIDTH + KERB_WIDTH * 0.25;
  }
  if (routeId === 'district-hafen-quay') {
    return x >= HAFEN_QUAY.minX && x <= HAFEN_QUAY.maxX && z >= HAFEN_QUAY.minZ && z <= HAFEN_QUAY.maxZ;
  }
  if (routeId === 'district-altstadt-markt') {
    const d = Math.hypot(x - ALTSTADT_SQUARE.x, z - ALTSTADT_SQUARE.z);
    return Math.abs(d - 10.0) <= 1.6;
  }
  // Nebenstraße: Gehwegmitte liegt bei halfWidth + sidewalk / 2.
  const roadId = routeId.replace('side-zebra-', '');
  const road = SIDE_ROADS.find((r) => r.id === roadId) ?? SIDE_ROADS[0]!;
  const rx = x - road.x;
  const rz = z - road.z;
  const lateral = Math.abs(rx * -road.dz + rz * road.dx);
  return lateral >= road.halfWidth + road.sidewalk * 0.25;
}
