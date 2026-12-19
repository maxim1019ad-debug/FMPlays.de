/**
 * Routenplanung mit U-Bahn (ohne Three/DOM, testbar):
 * Vergleicht die Straßenroute mit einer ÖPNV-Route (Gehen → Warten → U-Bahn → Gehen)
 * und nutzt die U-Bahn nur, wenn sie klar schneller ist.
 */
import { planRoute } from '../nav/routePlan';
import type { NavRoute, RoutePoint } from '../nav/navTypes';
import type { RoadGraph } from '../world/roadGraph';
import { getRoadGraph } from '../world/roadGraph';
import { forwardDistance, routePoint, TRAIN_LINES, type TrainLineId } from './trainRoute';
import { TRAIN_HEADWAY_SEC } from './trainService';

export const TRANSIT_WALK_SPEED = 4.8;
/** Effektives Reisetempo inkl. Beschleunigen/Bremsen. */
export const TRANSIT_RIDE_SPEED = 16;
export const TRANSIT_DWELL_SEC = 5;
export const TRANSIT_WALK_FACTOR = 1.25;

export interface TransitPlanOptions {
  inVehicle?: boolean;
  headwaySec?: number;
  walkSpeed?: number;
}

export interface TransitPlanResult {
  route: NavRoute;
  transitUsed: boolean;
  lineId?: TrainLineId;
  boardStation?: string;
  alightStation?: string;
  transitSec?: number;
}

interface Candidate {
  lineId: TrainLineId;
  boardName: string;
  alightName: string;
  points: RoutePoint[];
  distanceM: number;
  durationSec: number;
}

function walkTime(meters: number, walkSpeed: number): number {
  return (meters * TRANSIT_WALK_FACTOR) / walkSpeed;
}

function makeTransitCandidate(
  line: (typeof TRAIN_LINES)[number],
  boardIdx: number,
  alightIdx: number,
  from: RoutePoint,
  to: RoutePoint,
  waitSec: number,
  walkSpeed: number,
): Candidate {
  const stations = line.route.stations;
  const board = stations[boardIdx]!;
  const alight = stations[alightIdx]!;
  const fwd = forwardDistance(line.route.length, board.s, alight.s);
  const direction: 1 | -1 = fwd <= line.route.length - fwd ? 1 : -1;
  const arc = direction === 1 ? fwd : line.route.length - fwd;
  // Anzahl angefahrener Stationen bis einschließlich Ziel.
  const stopCount = direction === 1
    ? (alightIdx - boardIdx + stations.length) % stations.length
    : (boardIdx - alightIdx + stations.length) % stations.length;
  const dwells = Math.max(0, stopCount - 1);
  const rideSec = arc / TRANSIT_RIDE_SPEED + dwells * TRANSIT_DWELL_SEC;
  const walkFrom = Math.hypot(from.x - board.x, from.z - board.z);
  const walkTo = Math.hypot(to.x - alight.x, to.z - alight.z);
  const durationSec = walkTime(walkFrom, walkSpeed) + waitSec + rideSec + walkTime(walkTo, walkSpeed);
  const distanceM = walkFrom * TRANSIT_WALK_FACTOR + arc + walkTo * TRANSIT_WALK_FACTOR;

  const points: RoutePoint[] = [{ x: from.x, z: from.z }];
  const push = (x: number, z: number): void => {
    const last = points[points.length - 1]!;
    if (Math.hypot(last.x - x, last.z - z) >= 0.5) points.push({ x, z });
  };
  push(board.x, board.z);
  const stepM = 25;
  const segs = Math.max(1, Math.ceil(arc / stepM));
  for (let i = 1; i < segs; i += 1) {
    const p = routePoint(line.route, board.s + direction * (i / segs) * arc);
    push(p.x, p.z);
  }
  push(alight.x, alight.z);
  push(to.x, to.z);

  return {
    lineId: line.id,
    boardName: board.name,
    alightName: alight.name,
    points,
    distanceM,
    durationSec,
  };
}

export function planRouteWithTransit(
  from: RoutePoint,
  to: RoutePoint,
  graph: RoadGraph = getRoadGraph(),
  options: TransitPlanOptions = {},
): TransitPlanResult {
  const base = planRoute(from, to, graph);
  const straight = Math.hypot(to.x - from.x, to.z - from.z);
  if (straight < 320) return { route: base, transitUsed: false };
  const walkSpeed = options.walkSpeed ?? TRANSIT_WALK_SPEED;
  const headway = options.headwaySec ?? TRAIN_HEADWAY_SEC;
  const waitSec = headway / 2;

  let best: Candidate | null = null;
  for (const line of TRAIN_LINES) {
    const stations = line.route.stations;
    for (let b = 0; b < stations.length; b += 1) {
      for (let a = 0; a < stations.length; a += 1) {
        if (a === b) continue;
        const candidate = makeTransitCandidate(line, b, a, from, to, waitSec, walkSpeed);
        if (!best || candidate.durationSec < best.durationSec) best = candidate;
      }
    }
  }

  const baselineSec = options.inVehicle === true ? base.durationSec : base.walkSec;
  const threshold = options.inVehicle === true ? 0.75 : 0.9;
  if (!best || best.durationSec >= baselineSec * threshold) {
    return { route: base, transitUsed: false };
  }

  const route: NavRoute = {
    points: best.points,
    distanceM: best.distanceM,
    straightM: base.straightM,
    durationSec: best.durationSec,
    walkSec: best.distanceM / walkSpeed,
  };
  return {
    route,
    transitUsed: true,
    lineId: best.lineId,
    boardStation: best.boardName,
    alightStation: best.alightName,
    transitSec: best.durationSec,
  };
}
