import { GRID_COORDS, ROADS, isSignalizedIntersection, roadWidthAt, type RoadDef } from './cityPlan';
import type { RoadAxis, RoadKind, SignalColor, SignalGroup, Vec2 } from './types';

/**
 * Straßengraph für Verkehr, Polizei und Missionen.
 * Knoten = Kreuzungen, Kanten = Straßenabschnitte zwischen zwei Kreuzungen,
 * Spuren = Waypoint-Ketten mit Haltelinie und Ampelgruppe. Reine Daten, ohne Three/DOM.
 */

export const SIGNAL_TIMING = {
  /** Dauer Grünphase je Achse in Sekunden. */
  green: 8,
  /** Dauer Gelbphase in Sekunden. */
  yellow: 2,
  /** Gesamtzyklus in Sekunden (NS: grün 0..8, gelb 8..10, rot 10..20; EW: rot 0..10, grün 10..18, gelb 18..20). */
  cycle: 20,
} as const;

export type SignalPhaseName = 'nsGreen' | 'nsYellow' | 'ewGreen' | 'ewYellow' | 'none';

export interface SignalPhase {
  phase: SignalPhaseName;
  ns: SignalColor;
  ew: SignalColor;
  /** Restzeit der aktuellen Phase in Sekunden. */
  remaining: number;
}

export interface Lane {
  id: string;
  edgeId: string;
  index: number;
  /** Startpunkt (kurz hinter der Kreuzung am Kantenanfang), Stop-/Endpunkt und Zwischenpunkte. */
  waypoints: Vec2[];
  dir: Vec2;
  lateralOffset: number;
  speedLimit: number;
  /** Haltelinie am Ende der Spur (nur bei ampelgeregelter Zielkreuzung). */
  stopLine: { x: number; z: number } | null;
  /** Knoten, an dem die Spur endet. */
  stopNodeId: string;
  fromNodeId: string;
  signalGroup: SignalGroup;
  signalized: boolean;
  roadName: string;
  kind: RoadKind;
}

export interface RoadGraphNode {
  id: string;
  index: number;
  x: number;
  z: number;
  signalized: boolean;
  /** Phasenversatz der Ampel in Sekunden. */
  offset: number;
  /** Angrenzende Kanten-IDs (ein- und ausgehend). */
  edgeIds: string[];
  /** Halbe Breite der querenden Straßen (Ausdehnung der Kreuzungsfläche). */
  halfWidthX: number;
  halfWidthZ: number;
}

export interface RoadEdge {
  id: string;
  from: string;
  to: string;
  axis: RoadAxis;
  roadId: string;
  roadName: string;
  kind: RoadKind;
  coord: number;
  length: number;
  width: number;
  lanesPerDirection: number;
  speedLimit: number;
  /** Spuren in Richtung from → to (steigende Koordinate). */
  lanesForward: Lane[];
  /** Spuren in Richtung to → from (fallende Koordinate). */
  lanesBackward: Lane[];
  /** Alle Spuren (forward + backward) für einfache Iteration. */
  lanes: Lane[];
}

export interface RoadGraph {
  nodes: RoadGraphNode[];
  edges: RoadEdge[];
  nodeById: Map<string, RoadGraphNode>;
  edgeById: Map<string, RoadEdge>;
}

export function nodeIdAt(gx: number, gz: number): string {
  return `n_${gx}_${gz}`;
}

function nodesPerAxis(): number {
  return GRID_COORDS.length;
}

function offsetForNode(gxIndex: number, gzIndex: number): number {
  // Deterministischer Versatz, damit die Ampeln entlang der Straßen wellenartig schalten.
  const raw = (gxIndex * 3 + gzIndex * 5) % 5;
  return raw * (SIGNAL_TIMING.cycle / 5) * 0.6;
}

function buildLanes(
  edgeId: string,
  road: RoadDef,
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  fromHalfAlong: number,
  toHalfAlong: number,
  fromId: string,
  toId: string,
  laneIndexStart: number,
  laneSuffix: string,
): Lane[] {
  const lanes: Lane[] = [];
  const dirX = Math.sign(toX - fromX);
  const dirZ = Math.sign(toZ - fromZ);
  const perpendicularOffsetSign = road.axis === 'x' ? dirX : dirZ; // Rechtsverkehr: +x → +z, -x → -z, +z → -x, -z → +x
  const laneWidth = road.laneWidth;
  const stopNodeSignalized = isSignalizedIntersection(
    Math.round(toX / 80) * 80,
    Math.round(toZ / 80) * 80,
  );
  const startGap = fromHalfAlong + 0.5;
  const endGap = toHalfAlong + 0.8;

  for (let i = 0; i < road.lanesPerDirection; i += 1) {
    const offset = (i + 0.5) * laneWidth;
    // Seitenversatz in Weltkoordinaten:
    //  axis 'x': Fahrt +x → rechts ist +z; Fahrt -x → rechts ist -z.
    //  axis 'z': Fahrt +z → rechts ist -x; Fahrt -z → rechts ist +x.
    let lx = 0;
    let lz = 0;
    if (road.axis === 'x') {
      lx = 0;
      lz = perpendicularOffsetSign * offset;
    } else {
      lx = -perpendicularOffsetSign * offset;
      lz = 0;
    }

    const total = Math.hypot(toX - fromX, toZ - fromZ);
    const startT = startGap / total;
    const endT = 1 - endGap / total;
    const sx = fromX + (toX - fromX) * startT + lx;
    const sz = fromZ + (toZ - fromZ) * startT + lz;
    const ex = fromX + (toX - fromX) * endT + lx;
    const ez = fromZ + (toZ - fromZ) * endT + lz;
    const mx = (sx + ex) / 2;
    const mz = (sz + ez) / 2;
    lanes.push({
      id: `${edgeId}:${laneSuffix}${i}`,
      edgeId,
      index: laneIndexStart + i,
      waypoints: [
        { x: sx, z: sz },
        { x: mx, z: mz },
        { x: ex, z: ez },
      ],
      dir: { x: dirX, z: dirZ },
      lateralOffset: offset,
      speedLimit: road.speedLimit,
      stopLine: stopNodeSignalized ? { x: ex, z: ez } : null,
      stopNodeId: toId,
      fromNodeId: fromId,
      signalGroup: road.axis === 'x' ? 'ew' : 'ns',
      signalized: stopNodeSignalized,
      roadName: road.name,
      kind: road.kind,
    });
  }
  return lanes;
}

function buildRoadGraph(): RoadGraph {
  const nodes: RoadGraphNode[] = [];
  const nodeById = new Map<string, RoadGraphNode>();
  const n = nodesPerAxis();
  for (let ix = 0; ix < n; ix += 1) {
    const gx = GRID_COORDS[ix]!;
    for (let iz = 0; iz < n; iz += 1) {
      const gz = GRID_COORDS[iz]!;
      const node: RoadGraphNode = {
        id: nodeIdAt(gx, gz),
        index: ix * n + iz,
        x: gx,
        z: gz,
        signalized: isSignalizedIntersection(gx, gz),
        offset: offsetForNode(ix, iz),
        edgeIds: [],
        halfWidthX: roadWidthAt(gx) / 2,
        halfWidthZ: roadWidthAt(gz) / 2,
      };
      nodes.push(node);
      nodeById.set(node.id, node);
    }
  }

  const edges: RoadEdge[] = [];
  const edgeById = new Map<string, RoadEdge>();

  for (const road of ROADS) {
    for (let i = 0; i < n - 1; i += 1) {
      const a = GRID_COORDS[i]!;
      const b = GRID_COORDS[i + 1]!;
      if (a < road.from - 0.01 || b > road.to + 0.01) continue;
      const fromX = road.axis === 'x' ? a : road.coord;
      const fromZ = road.axis === 'x' ? road.coord : a;
      const toX = road.axis === 'x' ? b : road.coord;
      const toZ = road.axis === 'x' ? road.coord : b;
      const fromId = nodeIdAt(fromX, fromZ);
      const toId = nodeIdAt(toX, toZ);
      const fromNode = nodeById.get(fromId);
      const toNode = nodeById.get(toId);
      if (!fromNode || !toNode) continue;

      const fromHalfAlong = road.axis === 'x' ? fromNode.halfWidthX : fromNode.halfWidthZ;
      const toHalfAlong = road.axis === 'x' ? toNode.halfWidthX : toNode.halfWidthZ;

      const id = `${road.id}:${i}`;
      const lanesForward = buildLanes(id, road, fromX, fromZ, toX, toZ, fromHalfAlong, toHalfAlong, fromId, toId, 0, 'f');
      const lanesBackward = buildLanes(id, road, toX, toZ, fromX, fromZ, toHalfAlong, fromHalfAlong, toId, fromId, road.lanesPerDirection, 'b');
      const edge: RoadEdge = {
        id,
        from: fromId,
        to: toId,
        axis: road.axis,
        roadId: road.id,
        roadName: road.name,
        kind: road.kind,
        coord: road.coord,
        length: Math.hypot(toX - fromX, toZ - fromZ),
        width: road.width,
        lanesPerDirection: road.lanesPerDirection,
        speedLimit: road.speedLimit,
        lanesForward,
        lanesBackward,
        lanes: [...lanesForward, ...lanesBackward],
      };
      edges.push(edge);
      edgeById.set(id, edge);
      fromNode.edgeIds.push(id);
      toNode.edgeIds.push(id);
    }
  }

  return { nodes, edges, nodeById, edgeById };
}

let cachedGraph: RoadGraph | null = null;

/** Liefert den (einmalig gebauten) Straßengraph. */
export function getRoadGraph(): RoadGraph {
  if (!cachedGraph) cachedGraph = buildRoadGraph();
  return cachedGraph;
}

/* ------------------------------------------------------------------ Ampeln */

/** Ampelzustand einer Achsengruppe an einem Knoten zur Zeit `timeSeconds` (mit Phasenversatz). */
export function getSignalGroupColor(node: RoadGraphNode, group: SignalGroup, timeSeconds: number): SignalColor {
  if (!node.signalized) return 'green';
  const { green, yellow, cycle } = SIGNAL_TIMING;
  const t = (((timeSeconds + node.offset) % cycle) + cycle) % cycle;
  if (group === 'ns') {
    if (t < green) return 'green';
    if (t < green + yellow) return 'yellow';
    return 'red';
  }
  const ewStart = green + yellow;
  if (t < ewStart) return 'red';
  if (t < ewStart + green) return 'green';
  return 'yellow';
}

/** Vollständiger Ampelzustand eines Knotens (beide Achsen, Phase, Restzeit). */
export function getSignalPhase(node: RoadGraphNode, timeSeconds: number): SignalPhase {
  if (!node.signalized) {
    return { phase: 'none', ns: 'green', ew: 'green', remaining: 0 };
  }
  const { green, yellow, cycle } = SIGNAL_TIMING;
  const t = (((timeSeconds + node.offset) % cycle) + cycle) % cycle;
  const ewStart = green + yellow;
  if (t < green) return { phase: 'nsGreen', ns: 'green', ew: 'red', remaining: green - t };
  if (t < ewStart) return { phase: 'nsYellow', ns: 'yellow', ew: 'red', remaining: ewStart - t };
  if (t < ewStart + green) return { phase: 'ewGreen', ns: 'red', ew: 'green', remaining: ewStart + green - t };
  return { phase: 'ewYellow', ns: 'red', ew: 'yellow', remaining: cycle - t };
}

/** Anzahl der gleichzeitig gültigen Grün-/Gelb-/Rot-Zustände – praktisch für Chunk-Signaturen. */
export function signalColorCode(color: SignalColor): number {
  return color === 'red' ? 0 : color === 'yellow' ? 1 : 2;
}

/**
 * Nächste Kante für einen Fahrer, der von `fromNodeId` kommt und in Richtung `heading` (Winkel um Y,
 * 0 = +Z? nein: Richtungsvektor) weiterfahren will – geradeaus bevorzugt, sonst rechts, links, umkehren.
 * Liefert alle Kandidaten-Spuren sortiert nach Vorzug.
 */
export function getOutgoingLanes(nodeId: string, incomingDir: Vec2, graph: RoadGraph = getRoadGraph()): Lane[] {
  const node = graph.nodeById.get(nodeId);
  if (!node) return [];
  const candidates: { lane: Lane; score: number }[] = [];
  for (const edgeId of node.edgeIds) {
    const edge = graph.edgeById.get(edgeId);
    if (!edge) continue;
    const outgoing = edge.from === nodeId ? edge.lanesForward : edge.lanesBackward;
    for (const lane of outgoing) {
      const dot = lane.dir.x * incomingDir.x + lane.dir.z * incomingDir.z;
      // geradeaus (1) > rechts (0) > links (-1) > umkehren (-2)
      let score: number;
      if (dot > 0.9) score = 3;
      else if (dot > -0.1) score = 2;
      else if (dot > -0.9) score = 1;
      else score = 0;
      score += edge.kind === 'ring' ? 0.25 : edge.kind === 'arterial' ? 0.15 : 0;
      candidates.push({ lane, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates.map((c) => c.lane);
}

/** Nächster Knoten zu einer Position (für Debug/Polizei/Routenplanung). */
export function findNearestNode(x: number, z: number, graph: RoadGraph = getRoadGraph()): RoadGraphNode {
  let best = graph.nodes[0]!;
  let bestDist = Infinity;
  for (const node of graph.nodes) {
    const d = (node.x - x) * (node.x - x) + (node.z - z) * (node.z - z);
    if (d < bestDist) {
      bestDist = d;
      best = node;
    }
  }
  return best;
}
