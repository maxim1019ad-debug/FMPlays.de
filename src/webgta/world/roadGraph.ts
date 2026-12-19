import {
  ALL_ROAD_COORDS,
  GRID_COORDS,
  ROADS,
  crossingsForRoad,
  horizontalSpan,
  isSignalizedIntersection,
  verticalSpan,
  type RoadDef,
} from './cityPlan';
import { RURAL_NODES, ruralGraphEdges } from '../rural/ruralPlan';
import { outskirtsGraphEdges, outskirtsGraphNodes } from '../outskirts/mountainPlan';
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
  return ALL_ROAD_COORDS.length;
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
  const coords = ALL_ROAD_COORDS;
  // Knoten = alle echten Kreuzungen (Innenstadt + Außenband der neuen Stadtteile).
  for (let ix = 0; ix < coords.length; ix += 1) {
    const gx = coords[ix]!;
    const vs = verticalSpan(gx);
    if (!vs) continue;
    for (let iz = 0; iz < coords.length; iz += 1) {
      const gz = coords[iz]!;
      const hs = horizontalSpan(gz);
      if (!hs) continue;
      if (gz < vs.from - 0.01 || gz > vs.to + 0.01) continue;
      if (gx < hs.from - 0.01 || gx > hs.to + 0.01) continue;
      const node: RoadGraphNode = {
        id: nodeIdAt(gx, gz),
        index: ix * coords.length + iz,
        x: gx,
        z: gz,
        signalized: isSignalizedIntersection(gx, gz),
        offset: offsetForNode(ix, iz),
        edgeIds: [],
        halfWidthX: vs.width / 2,
        halfWidthZ: hs.width / 2,
      };
      nodes.push(node);
      nodeById.set(node.id, node);
    }
  }
  void n;

  const edges: RoadEdge[] = [];
  const edgeById = new Map<string, RoadEdge>();

  for (const road of ROADS) {
    const crossings = crossingsForRoad(road);
    for (let ci = 0; ci < crossings.length - 1; ci += 1) {
      const a = crossings[ci]!;
      const b = crossings[ci + 1]!;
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

      // Kanten-IDs der Innenstadt bleiben wie bisher (Index in GRID_COORDS), Außenband nutzt „n…“.
      const gridIndex = GRID_COORDS.indexOf(a);
      const idx = gridIndex >= 0 ? `${gridIndex}` : `n${coords.indexOf(a)}`;
      const id = `${road.id}:${idx}`;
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

  appendRuralEdges(nodes, nodeById, edges, edgeById);
  appendOutskirtsEdges(nodes, nodeById, edges, edgeById);

  return { nodes, edges, nodeById, edgeById };
}

/**
 * Hängt das Landstraßennetz (Kiefernbrunn) an den Stadtgraph an.
 * Kanten sind gerade Abschnitte zwischen Knoten; Ampeln gibt es auf dem Land nicht.
 * Navi/A* und Tests nutzen den erweiterten Graphen automatisch mit.
 */
function appendRuralEdges(
  nodes: RoadGraphNode[],
  nodeById: Map<string, RoadGraphNode>,
  edges: RoadEdge[],
  edgeById: Map<string, RoadEdge>,
): void {
  for (const [id, point] of Object.entries(RURAL_NODES)) {
    if (nodeById.has(id)) continue;
    const node: RoadGraphNode = {
      id,
      index: nodes.length,
      x: point.x,
      z: point.z,
      signalized: false,
      offset: 0,
      edgeIds: [],
      halfWidthX: 5,
      halfWidthZ: 5,
    };
    nodes.push(node);
    nodeById.set(id, node);
  }

  const makeLanes = (
    edgeId: string,
    def: ReturnType<typeof ruralGraphEdges>[number],
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    fromId: string,
    toId: string,
    kind: RoadKind,
    index: number,
    suffix: string,
  ): Lane[] => {
    const dx = toX - fromX;
    const dz = toZ - fromZ;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return [];
    const dir = { x: dx / len, z: dz / len };
    // Rechtsversatz: Fahrt +Z → rechts ist -X, Fahrt +X → rechts ist +Z.
    const rightX = -dir.z;
    const rightZ = dir.x;
    const offset = def.width / 4;
    const sx = fromX + rightX * offset;
    const sz = fromZ + rightZ * offset;
    const ex = toX + rightX * offset;
    const ez = toZ + rightZ * offset;
    const axis: RoadAxis = Math.abs(dx) >= Math.abs(dz) ? 'x' : 'z';
    return [
      {
        id: `${edgeId}:${suffix}0`,
        edgeId,
        index,
        waypoints: [
          { x: sx, z: sz },
          { x: (sx + ex) / 2, z: (sz + ez) / 2 },
          { x: ex, z: ez },
        ],
        dir,
        lateralOffset: offset,
        speedLimit: def.speedLimit,
        stopLine: null,
        stopNodeId: toId,
        fromNodeId: fromId,
        signalGroup: axis === 'x' ? 'ew' : 'ns',
        signalized: false,
        roadName: def.roadName,
        kind,
      },
    ];
  };

  for (const def of ruralGraphEdges()) {
    const fromNode = nodeById.get(def.from);
    const toNode = nodeById.get(def.to);
    if (!fromNode || !toNode || edgeById.has(def.id)) continue;
    const kind: RoadKind = def.surface === 'asphalt' ? 'rural' : 'track';
    const axis: RoadAxis = Math.abs(def.toX - def.fromX) >= Math.abs(def.toZ - def.fromZ) ? 'x' : 'z';
    const lanesForward = makeLanes(def.id, def, def.fromX, def.fromZ, def.toX, def.toZ, def.from, def.to, kind, 0, 'f');
    const lanesBackward = makeLanes(def.id, def, def.toX, def.toZ, def.fromX, def.fromZ, def.to, def.from, kind, 1, 'b');
    if (lanesForward.length === 0 || lanesBackward.length === 0) continue;
    const edge: RoadEdge = {
      id: def.id,
      from: def.from,
      to: def.to,
      axis,
      roadId: def.roadId,
      roadName: def.roadName,
      kind,
      coord: axis === 'x' ? (def.fromZ + def.toZ) / 2 : (def.fromX + def.toX) / 2,
      length: Math.hypot(def.toX - def.fromX, def.toZ - def.fromZ),
      width: def.width,
      lanesPerDirection: 1,
      speedLimit: def.speedLimit,
      lanesForward,
      lanesBackward,
      lanes: [...lanesForward, ...lanesBackward],
    };
    edges.push(edge);
    edgeById.set(edge.id, edge);
    fromNode.edgeIds.push(edge.id);
    toNode.edgeIds.push(edge.id);
  }
}

/**
 * Hängt das Berggebiet (Bergtunnel, Bergstraße, Schotterpiste) an den Stadtgraph an.
 * Tunnelkante startet an der Stadtkreuzung n_720_-160; Berg- und Pistenkanten sind
 * gerade Abschnitte ohne Ampeln, damit A* und Navi die Route durch den Tunnel rechnen.
 */
function appendOutskirtsEdges(
  nodes: RoadGraphNode[],
  nodeById: Map<string, RoadGraphNode>,
  edges: RoadEdge[],
  edgeById: Map<string, RoadEdge>,
): void {
  for (const point of outskirtsGraphNodes()) {
    if (nodeById.has(point.id)) continue;
    const node: RoadGraphNode = {
      id: point.id,
      index: nodes.length,
      x: point.x,
      z: point.z,
      signalized: false,
      offset: 0,
      edgeIds: [],
      halfWidthX: 4,
      halfWidthZ: 4,
    };
    nodes.push(node);
    nodeById.set(node.id, node);
  }

  for (const def of outskirtsGraphEdges()) {
    const fromNode = nodeById.get(def.from);
    const toNode = nodeById.get(def.to);
    if (!fromNode || !toNode || edgeById.has(def.id)) continue;
    const dx = def.toX - def.fromX;
    const dz = def.toZ - def.fromZ;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) continue;
    const dir = { x: dx / len, z: dz / len };
    const rightX = -dir.z;
    const rightZ = dir.x;
    const offset = Math.max(1.4, def.width / 4);
    const sx = def.fromX + rightX * offset;
    const sz = def.fromZ + rightZ * offset;
    const ex = def.toX + rightX * offset;
    const ez = def.toZ + rightZ * offset;
    const axis: RoadAxis = Math.abs(dx) >= Math.abs(dz) ? 'x' : 'z';
    const kind: RoadKind = def.surface === 'asphalt' ? 'rural' : 'track';
    const bx = def.fromX - rightX * offset;
    const bz = def.fromZ - rightZ * offset;
    const exb = def.toX - rightX * offset;
    const ezb = def.toZ - rightZ * offset;
    const forward: Lane = {
      id: `${def.id}:f0`,
      edgeId: def.id,
      index: 0,
      waypoints: [
        { x: sx, z: sz },
        { x: (sx + ex) / 2, z: (sz + ez) / 2 },
        { x: ex, z: ez },
      ],
      dir,
      lateralOffset: offset,
      speedLimit: def.speedLimit,
      stopLine: null,
      stopNodeId: def.to,
      fromNodeId: def.from,
      signalGroup: axis === 'x' ? 'ew' : 'ns',
      signalized: false,
      roadName: def.roadName,
      kind,
    };
    const backward: Lane = {
      id: `${def.id}:b0`,
      edgeId: def.id,
      index: 1,
      waypoints: [
        { x: exb, z: ezb },
        { x: (exb + bx) / 2, z: (ezb + bz) / 2 },
        { x: bx, z: bz },
      ],
      dir: { x: -dir.x, z: -dir.z },
      lateralOffset: offset,
      speedLimit: def.speedLimit,
      stopLine: null,
      stopNodeId: def.from,
      fromNodeId: def.to,
      signalGroup: axis === 'x' ? 'ew' : 'ns',
      signalized: false,
      roadName: def.roadName,
      kind,
    };
    const edge: RoadEdge = {
      id: def.id,
      from: def.from,
      to: def.to,
      axis,
      roadId: def.roadId,
      roadName: def.roadName,
      kind,
      coord: axis === 'x' ? (def.fromZ + def.toZ) / 2 : (def.fromX + def.toX) / 2,
      length: len,
      width: def.width,
      lanesPerDirection: 1,
      speedLimit: def.speedLimit,
      lanesForward: [forward],
      lanesBackward: [backward],
      lanes: [forward, backward],
    };
    edges.push(edge);
    edgeById.set(edge.id, edge);
    fromNode.edgeIds.push(edge.id);
    toNode.edgeIds.push(edge.id);
  }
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
