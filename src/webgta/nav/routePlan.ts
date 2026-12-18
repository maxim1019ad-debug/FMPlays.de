import type { RoadEdge, RoadGraph, RoadGraphNode } from '../world/roadGraph';
import { getRoadGraph } from '../world/roadGraph';
import type { NavInstruction, NavRoute, NavTurnDirection, RoutePoint } from './navTypes';

/**
 * Routenberechnung über den vorhandenen Straßengraphen (A* über Kreuzungen).
 * Reine Funktionen ohne Three/DOM – für Navi, Minimap, große Karte und Tests.
 */

const MIN_SPEED = 6;
/** Fallback-Tempo für die Heuristik (schnellste Straße im Netz). */
const MAX_SPEED = 34;
const WALK_SPEED = 4.8;
const WALK_SPRINT_SPEED = 6.2;

interface EdgeSnap {
  edge: RoadEdge;
  point: RoutePoint;
  dist: number;
  a: RoadGraphNode;
  b: RoadGraphNode;
}

function projectOnEdge(edge: RoadEdge, graph: RoadGraph, x: number, z: number): EdgeSnap | null {
  const a = graph.nodeById.get(edge.from);
  const b = graph.nodeById.get(edge.to);
  if (!a || !b) return null;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  let t = lenSq > 0 ? ((x - a.x) * dx + (z - a.z) * dz) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  const px = a.x + dx * t;
  const pz = a.z + dz * t;
  return { edge, point: { x: px, z: pz }, dist: Math.hypot(x - px, z - pz), a, b };
}

/** Nächster Punkt auf dem Straßennetz zu einer Position. */
export function nearestRoadSnap(graph: RoadGraph, x: number, z: number): EdgeSnap | null {
  let best: EdgeSnap | null = null;
  for (const edge of graph.edges) {
    const snap = projectOnEdge(edge, graph, x, z);
    if (!snap) continue;
    if (!best || snap.dist < best.dist) best = snap;
  }
  return best;
}

interface AStarResult {
  nodes: string[];
  cost: number;
}

function edgeTravelTime(edge: RoadEdge): number {
  return edge.length / Math.max(MIN_SPEED, edge.speedLimit);
}

/** A* über die Kreuzungen; Kantenkosten = Fahrzeit (Länge / Tempolimit). */
function aStar(graph: RoadGraph, fromId: string, toId: string): AStarResult | null {
  if (fromId === toId) return { nodes: [fromId], cost: 0 };
  const start = graph.nodeById.get(fromId);
  const goal = graph.nodeById.get(toId);
  if (!start || !goal) return null;

  const gScore = new Map<string, number>();
  const cameFrom = new Map<string, string>();
  const open = new Set<string>([fromId]);
  const h = (node: RoadGraphNode): number => Math.hypot(node.x - goal.x, node.z - goal.z) / MAX_SPEED;
  const fScore = new Map<string, number>();
  gScore.set(fromId, 0);
  fScore.set(fromId, h(start));

  while (open.size > 0) {
    let currentId: string | null = null;
    let currentF = Infinity;
    for (const id of open) {
      const f = fScore.get(id) ?? Infinity;
      if (f < currentF) {
        currentF = f;
        currentId = id;
      }
    }
    if (currentId === null) break;
    if (currentId === toId) {
      const nodes: string[] = [toId];
      let cursor = toId;
      while (cursor !== fromId) {
        const parent = cameFrom.get(cursor);
        if (!parent) return null;
        cursor = parent;
        nodes.push(cursor);
      }
      nodes.reverse();
      return { nodes, cost: gScore.get(toId) ?? 0 };
    }
    open.delete(currentId);
    const node = graph.nodeById.get(currentId);
    if (!node) continue;
    const currentG = gScore.get(currentId) ?? Infinity;
    for (const edgeId of node.edgeIds) {
      const edge = graph.edgeById.get(edgeId);
      if (!edge) continue;
      const nextId = edge.from === currentId ? edge.to : edge.from;
      const nextNode = graph.nodeById.get(nextId);
      if (!nextNode) continue;
      const tentative = currentG + edgeTravelTime(edge);
      if (tentative >= (gScore.get(nextId) ?? Infinity)) continue;
      cameFrom.set(nextId, currentId);
      gScore.set(nextId, tentative);
      fScore.set(nextId, tentative + h(nextNode));
      open.add(nextId);
    }
  }
  return null;
}

function dedupePoints(points: readonly RoutePoint[]): RoutePoint[] {
  const out: RoutePoint[] = [];
  for (const point of points) {
    const last = out[out.length - 1];
    if (last && Math.hypot(last.x - point.x, last.z - point.z) < 0.5) continue;
    out.push({ x: point.x, z: point.z });
  }
  if (out.length === 0 && points.length > 0) out.push({ ...points[0]! });
  return out;
}

function polylineLength(points: readonly RoutePoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z);
  }
  return total;
}

function straightRoute(from: RoutePoint, to: RoutePoint): NavRoute {
  const straight = Math.hypot(to.x - from.x, to.z - from.z);
  return {
    points: straight > 0.5 ? [{ ...from }, { ...to }] : [{ ...from }],
    distanceM: straight,
    straightM: straight,
    durationSec: straight / 12,
    walkSec: straight / WALK_SPEED,
  };
}

/**
 * Plant eine Route entlang des Straßennetzes von `from` nach `to`.
 * Start und Ziel werden auf die nächste Straße projiziert; dazwischen läuft A* über Kreuzungen.
 */
export function planRoute(
  from: RoutePoint,
  to: RoutePoint,
  graph: RoadGraph = getRoadGraph(),
): NavRoute {
  const straight = Math.hypot(to.x - from.x, to.z - from.z);
  if (straight < 1) {
    return { points: [{ ...from }], distanceM: 0, straightM: straight, durationSec: 0, walkSec: 0 };
  }
  const startSnap = nearestRoadSnap(graph, from.x, from.z);
  const goalSnap = nearestRoadSnap(graph, to.x, to.z);
  if (!startSnap || !goalSnap) return straightRoute(from, to);

  // Gleiche Straßenkante: direkt auf der Straße entlang (kein Umweg über die Kreuzung).
  if (startSnap.edge.id === goalSnap.edge.id) {
    const points = dedupePoints([from, startSnap.point, goalSnap.point, to]);
    const distanceM = polylineLength(points);
    const speed = Math.max(MIN_SPEED, startSnap.edge.speedLimit);
    const roadPart = Math.hypot(
      goalSnap.point.x - startSnap.point.x,
      goalSnap.point.z - startSnap.point.z,
    );
    const connectorPart = Math.max(0, distanceM - roadPart);
    const durationSec = roadPart / speed + connectorPart / Math.min(speed, 10);
    return {
      points,
      distanceM,
      straightM: straight,
      durationSec,
      walkSec: distanceM / WALK_SPEED,
    };
  }

  let best: { points: RoutePoint[]; cost: number } | null = null;
  const startOptions = [startSnap.a, startSnap.b];
  const goalOptions = [goalSnap.a, goalSnap.b];
  for (const startNode of startOptions) {
    for (const goalNode of goalOptions) {
      const result = aStar(graph, startNode.id, goalNode.id);
      if (!result) continue;
      const startConnector = Math.hypot(startSnap.point.x - startNode.x, startSnap.point.z - startNode.z);
      const goalConnector = Math.hypot(goalSnap.point.x - goalNode.x, goalSnap.point.z - goalNode.z);
      const connectorSpeed = Math.max(MIN_SPEED, Math.min(startSnap.edge.speedLimit, goalSnap.edge.speedLimit));
      const cost = result.cost + (startConnector + goalConnector) / connectorSpeed;
      if (best && cost >= best.cost) continue;
      const nodePoints: RoutePoint[] = [];
      for (const id of result.nodes) {
        const node = graph.nodeById.get(id);
        if (node) nodePoints.push({ x: node.x, z: node.z });
      }
      best = {
        cost,
        points: dedupePoints([from, startSnap.point, ...nodePoints, goalSnap.point, to]),
      };
    }
  }

  if (!best) return straightRoute(from, to);
  const distanceM = polylineLength(best.points);
  return {
    points: best.points,
    distanceM,
    straightM: straight,
    durationSec: best.cost,
    walkSec: distanceM / WALK_SPEED,
  };
}

function wrapAngle(angle: number): number {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

function directionFromDelta(delta: number): NavTurnDirection {
  const abs = Math.abs(delta);
  if (abs < Math.PI * 0.22) return 'geradeaus';
  if (abs > Math.PI * 0.78) return 'wenden';
  // heading 0 = +z (Süd); +x (Ost) liegt dann links → positiver Winkel = links.
  return delta > 0 ? 'links' : 'rechts';
}

export function turnText(direction: NavTurnDirection): string {
  switch (direction) {
    case 'links':
      return 'dann links';
    case 'rechts':
      return 'dann rechts';
    case 'wenden':
      return 'dann wenden';
    case 'ziel':
      return 'Ziel erreicht';
    default:
      return 'geradeaus';
  }
}

/**
 * Nächste Abbiegung relativ zur Blickrichtung. Sucht den nächsten Routenpunkt,
 * der mindestens `lookahead` Meter entfernt ist, und vergleicht dessen Peilung mit `heading`.
 */
export function getNextInstruction(
  points: readonly RoutePoint[],
  x: number,
  z: number,
  heading: number,
  lookahead = 14,
): NavInstruction {
  if (points.length === 0) {
    return { direction: 'ziel', distanceM: 0, text: turnText('ziel') };
  }
  const target = points[points.length - 1]!;
  const remaining = Math.hypot(target.x - x, target.z - z);
  if (remaining < 5 || points.length === 1) {
    return { direction: 'ziel', distanceM: remaining, text: turnText('ziel') };
  }

  // Nächsten Punkt suchen: erster Punkt, der mindestens `lookahead` Meter entfernt ist.
  let next: RoutePoint = target;
  let nextDist = remaining;
  for (const point of points) {
    const d = Math.hypot(point.x - x, point.z - z);
    if (d >= lookahead) {
      next = point;
      nextDist = d;
      break;
    }
  }
  const delta = wrapAngle(Math.atan2(next.x - x, next.z - z) - heading);
  const direction = directionFromDelta(delta);
  return { direction, distanceM: nextDist, text: turnText(direction) };
}

/** Entfernung lesbar formatieren: „320 m“ bzw. „1,2 km“. */
export function formatDistance(meters: number): string {
  const value = Number.isFinite(meters) ? Math.max(0, meters) : 0;
  if (value < 1000) return `${Math.round(value)} m`;
  return `${(value / 1000).toFixed(1).replace('.', ',')} km`;
}

/** Fahrtzeit-Schätzung lesbar formatieren: „~40 s“ bzw. „~2 min“. */
export function formatEta(seconds: number): string {
  const value = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  if (value < 60) return `~${Math.max(5, Math.round(value / 5) * 5)} s`;
  return `~${Math.max(1, Math.round(value / 60))} min`;
}

/** Gehzeit-Schätzung (mit Sprint-Anteil) lesbar formatieren. */
export function formatWalkEta(seconds: number): string {
  const value = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  if (value <= 0) return '';
  const sec = value / ((WALK_SPEED + WALK_SPRINT_SPEED) / WALK_SPEED / 1.15);
  if (sec < 60) return `~${Math.max(5, Math.round(sec / 5) * 5)} s`;
  return `~${Math.max(1, Math.round(sec / 60))} min`;
}
