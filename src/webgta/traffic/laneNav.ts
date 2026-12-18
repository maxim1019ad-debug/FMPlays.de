import { getOutgoingLanes, type Lane, type RoadGraph } from '../world/roadGraph';

/**
 * Vorberechnete Spurnavigation auf dem Straßengraph (keine Graphsuche im Frame).
 * Für jede Spur werden die bevorzugten Folge-Spuren (getOutgoingLanes: geradeaus zuerst)
 * als feste Kubische-Bézier-Verbindung durch die Kreuzung abgelegt.
 */

export interface LaneConnection {
  /** Folgespur nach der Kreuzung. */
  next: Lane;
  /** Startpunkt (Ende der aktuellen Spur / Haltelinie). */
  p0x: number;
  p0z: number;
  p1x: number;
  p1z: number;
  p2x: number;
  p2z: number;
  p3x: number;
  p3z: number;
  /** Länge der Verbindungskurve in Metern. */
  length: number;
  /** dot(richtungAlt, richtungNeu): 1 = geradeaus, 0 = 90°-Kurve, -1 = Wende. */
  turnCos: number;
  /** +1 = rechts, -1 = links, 0 = geradeaus. */
  turnSign: -1 | 0 | 1;
}

export interface Point2 {
  x: number;
  z: number;
}

export function laneLength(lane: Lane): number {
  const first = lane.waypoints[0]!;
  const last = lane.waypoints[lane.waypoints.length - 1]!;
  return Math.hypot(last.x - first.x, last.z - first.z);
}

export function bezierPos(c: LaneConnection, u: number, out: Point2): void {
  const t = u < 0 ? 0 : u > 1 ? 1 : u;
  const inv = 1 - t;
  const a = inv * inv * inv;
  const b = 3 * inv * inv * t;
  const d = 3 * inv * t * t;
  const e = t * t * t;
  out.x = a * c.p0x + b * c.p1x + d * c.p2x + e * c.p3x;
  out.z = a * c.p0z + b * c.p1z + d * c.p2z + e * c.p3z;
}

export function bezierTangent(c: LaneConnection, u: number, out: Point2): void {
  const t = u < 0 ? 0 : u > 1 ? 1 : u;
  const inv = 1 - t;
  const a = 3 * inv * inv;
  const b = 6 * inv * t;
  const d = 3 * t * t;
  out.x = a * (c.p1x - c.p0x) + b * (c.p2x - c.p1x) + d * (c.p3x - c.p2x);
  out.z = a * (c.p1z - c.p0z) + b * (c.p2z - c.p1z) + d * (c.p3z - c.p2z);
}

function createConnection(from: Lane, next: Lane): LaneConnection {
  const a = from.waypoints[from.waypoints.length - 1]!;
  const b = next.waypoints[0]!;
  const dot = from.dir.x * next.dir.x + from.dir.z * next.dir.z;
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  const straight = dot > 0.9;
  // 90°-Kurven wie Kreisbögen (Kontrollpunkt ~0,39·Distanz), damit sich
  // entgegengesetzte Linksabbieger nicht in der Kreuzungsmitte überlappen.
  const k = straight ? dist / 3 : Math.min(10, Math.max(2.5, dist * 0.39));
  const conn: LaneConnection = {
    next,
    p0x: a.x,
    p0z: a.z,
    p1x: a.x + from.dir.x * k,
    p1z: a.z + from.dir.z * k,
    p2x: b.x - next.dir.x * k,
    p2z: b.z - next.dir.z * k,
    p3x: b.x,
    p3z: b.z,
    length: 0,
    turnCos: dot,
    turnSign: 0,
  };
  const cross = from.dir.x * next.dir.z - from.dir.z * next.dir.x;
  conn.turnSign = straight ? 0 : cross >= 0 ? 1 : -1;
  // Länge mit 8 Segmenten annähern.
  let length = 0;
  let px = conn.p0x;
  let pz = conn.p0z;
  const tmp: Point2 = { x: 0, z: 0 };
  for (let i = 1; i <= 8; i += 1) {
    bezierPos(conn, i / 8, tmp);
    length += Math.hypot(tmp.x - px, tmp.z - pz);
    px = tmp.x;
    pz = tmp.z;
  }
  conn.length = Math.max(0.5, length);
  return conn;
}

const MAX_CANDIDATES = 4;

export class LaneNavigator {
  readonly graph: RoadGraph;
  readonly lanes: Lane[] = [];
  private readonly lengths = new Map<string, number>();
  private readonly connections = new Map<string, LaneConnection[]>();

  constructor(graph: RoadGraph) {
    this.graph = graph;
    for (const edge of graph.edges) {
      for (const lane of edge.lanes) {
        this.lanes.push(lane);
        this.lengths.set(lane.id, laneLength(lane));
      }
    }
    // Verbindungen einmalig vorberechnen – im Frame wird nur noch nachgeschlagen.
    for (const lane of this.lanes) {
      const outgoing = getOutgoingLanes(lane.stopNodeId, lane.dir, graph);
      const list: LaneConnection[] = [];
      const seen = new Set<string>();
      // Kandidaten nach Richtungskategorie gruppieren und je Kategorie die gleiche
      // Spurlage bevorzugen (kein Zusammenlaufen paralleler Spuren in dieselbe Zielspur).
      const buckets: Lane[][] = [[], [], [], []];
      for (const next of outgoing) {
        if (next.id === lane.id) continue; // Wenden vermeiden
        const dot = lane.dir.x * next.dir.x + lane.dir.z * next.dir.z;
        const cat = dot > 0.9 ? 0 : dot > -0.1 ? 1 : dot > -0.9 ? 2 : 3;
        buckets[cat]!.push(next);
      }
      const preferred: Lane[] = [];
      // Wenden (Kategorie 3) nur, wenn es keine andere Möglichkeit gibt.
      const hasOther = buckets[0]!.length + buckets[1]!.length + buckets[2]!.length > 0;
      for (let cat = 0; cat < 4; cat += 1) {
        if (cat === 3 && hasOther) continue;
        const bucket = buckets[cat]!;
        if (bucket.length === 0) continue;
        const sameOffset = bucket.filter((next) => Math.abs(next.lateralOffset - lane.lateralOffset) < 0.05);
        const source = sameOffset.length > 0 ? sameOffset : bucket;
        // Pro Kategorie höchstens eine Zielspur, damit kein Stau durch parallele Spuren entsteht.
        preferred.push(source[0]!);
      }
      for (const next of preferred) {
        if (seen.has(next.id)) continue;
        seen.add(next.id);
        list.push(createConnection(lane, next));
        if (list.length >= MAX_CANDIDATES) break;
      }
      this.connections.set(lane.id, list);
    }
  }

  getLaneLength(lane: Lane): number {
    return this.lengths.get(lane.id) ?? laneLength(lane);
  }

  getConnections(lane: Lane): readonly LaneConnection[] {
    return this.connections.get(lane.id) ?? EMPTY_CONNECTIONS;
  }

  /** Position auf einer Spur (s ab Spuranfang, extraLateral in Metern nach rechts). */
  lanePoint(lane: Lane, s: number, extraLateral: number, out: Point2): void {
    const start = lane.waypoints[0]!;
    // rechts = (-dir.z, dir.x)
    const rx = -lane.dir.z;
    const rz = lane.dir.x;
    out.x = start.x + lane.dir.x * s + rx * extraLateral;
    out.z = start.z + lane.dir.z * s + rz * extraLateral;
  }
}

const EMPTY_CONNECTIONS: readonly LaneConnection[] = [];
