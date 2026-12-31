import { KERB_WIDTH, ROAD_HALF_WIDTH } from '../shared/constants.ts';
import { pointAtDistance, SIDE_ROADS, TRACK_PATH, type SideRoad } from './track.ts';
import { ALTSTADT_TRAFFIC_LOOP, HAFEN_TRAFFIC_LOOP } from './districts.ts';

/**
 * Verkehrsnetz für die Bot-Autos: Fahrspuren entlang der bestehenden Straßen,
 * Abbiege- und Geradeaus-Kurven durch die Kreuzungen, Ampeln und IDM-Folgen.
 * Reine Rechenlogik (kein Three.js), damit alles testbar bleibt.
 */

export type RingDir = 'fwd' | 'bwd';
export type SignalGroup = 'ring' | 'side' | 'ped';
export type SignalState = 'green' | 'yellow' | 'red';
export type PhaseName = 'ringGreen' | 'ringYellow' | 'allRed1' | 'sideGreen' | 'sideYellow' | 'allRed2' | 'pedGreen';
export type LaneKind = 'ring' | 'side' | 'through' | 'turn' | 'merge' | 'uturn';

/** Abstand der Fahrspurmitte von der Straßenmitte auf der Runde. */
export const RING_LANE = 3.9;
/** Zebrastreifen auf Nebenstraßen: Abstand der Querung von der Kreuzungsmitte. */
export const ZEBRA_ALONG = ROAD_HALF_WIDTH + KERB_WIDTH + 4.2;
/** Haltelinie auf Nebenstraßen (vor dem Zebrastreifen); Fahrzeugfront steht hier. */
export const SIDE_STOP_ALONG = ZEBRA_ALONG + 2.4;
/** Abstand des Zebrastreifens vor der Kreuzung auf der Runde. */
export const RING_ZEBRA_BACK = 3.4;
/** Haltelinie auf der Runde: so weit vor dem Kreuzungsrand (vor dem Zebrastreifen). */
export const RING_STOP_BACK = RING_ZEBRA_BACK + 2.4;
/** Gehwegmitte auf der Runde (für Fußgänger). */
export const RING_WALK_LAT = ROAD_HALF_WIDTH + KERB_WIDTH / 2;

export const BOT_LENGTH = 4.3;
export const BOT_HALF = BOT_LENGTH / 2;

export interface IdmParams {
  /** Wunschbeschleunigung (m/s²). */
  a: number;
  /** Komfortable Verzögerung (m/s²). */
  b: number;
  /** Zeitabstand (s). */
  T: number;
  /** Mindestabstand (m). */
  s0: number;
}

export const IDM: IdmParams = { a: 1.7, b: 2.6, T: 1.3, s0: 2.6 };

export const LANE_SPEED: Record<LaneKind, number> = {
  ring: 13.5,
  side: 8.6,
  through: 9.5,
  turn: 6.0,
  merge: 6.6,
  uturn: 4.6,
};

// ---------- Ampeln ----------

export const PHASE_DURATION: Record<PhaseName, number> = {
  ringGreen: 9,
  ringYellow: 2,
  allRed1: 1,
  sideGreen: 5,
  sideYellow: 1.5,
  allRed2: 1,
  pedGreen: 13,
};

const PHASE_ORDER: PhaseName[] = ['ringGreen', 'ringYellow', 'allRed1', 'sideGreen', 'sideYellow', 'allRed2', 'pedGreen'];

export const SIGNAL_PERIOD = PHASE_ORDER.reduce((sum, p) => sum + PHASE_DURATION[p], 0);

export interface CycleState {
  phase: PhaseName;
  /** Sekunden seit Beginn der aktuellen Phase. */
  tIn: number;
  ring: SignalState;
  side: SignalState;
  ped: boolean;
  /** Fußgänger dürfen nur am Anfang der Grünphase losgehen. */
  pedCanStart: boolean;
}

/** Ampelschaltung einer Kreuzung zum Zeitpunkt timeSec (mit Versatz je Kreuzung). */
export function cycleAt(timeSec: number, offsetSec = 0): CycleState {
  const t = (((timeSec + offsetSec) % SIGNAL_PERIOD) + SIGNAL_PERIOD) % SIGNAL_PERIOD;
  let acc = 0;
  let phase: PhaseName = 'ringGreen';
  let tIn = 0;
  for (const p of PHASE_ORDER) {
    const d = PHASE_DURATION[p];
    if (t < acc + d) {
      phase = p;
      tIn = t - acc;
      break;
    }
    acc += d;
  }
  return {
    phase,
    tIn,
    ring: phase === 'ringGreen' ? 'green' : phase === 'ringYellow' ? 'yellow' : 'red',
    side: phase === 'sideGreen' ? 'green' : phase === 'sideYellow' ? 'yellow' : 'red',
    ped: phase === 'pedGreen',
    pedCanStart: phase === 'pedGreen' && tIn < 0.6,
  };
}

/** Versatz der Ampelschaltung je Kreuzung, damit nicht alle gleich schalten. */
export function junctionOffset(junctionIndex: number): number {
  return junctionIndex * 7.1;
}

export function signalAt(network: TrafficNetwork, junctionIndex: number, timeSec: number): CycleState {
  return cycleAt(timeSec, junctionOffset(junctionIndex));
}

// ---------- Spur-Netz ----------

interface Pt {
  x: number;
  z: number;
}

export interface Lane {
  id: string;
  kind: LaneKind;
  xs: number[];
  zs: number[];
  /** Bogenlänge am Punkt i (aufsteigend, ss[0] = 0). */
  ss: number[];
  length: number;
  speed: number;
  /** Kreuzung, an deren Haltelinie die Spur endet (-1 = keine). */
  endJunction: number;
  /** Bogenlänge der Haltelinie (nur wenn endJunction >= 0). */
  stopS: number;
  group: 'ring' | 'side' | null;
  /** Kurve durch eine Kreuzung (Kreuzungsbereich). */
  isConnector: boolean;
  connectorJunction: number;
  /** Spur, in die die Kurve mündet. */
  exitLane: string | null;
}

export interface Loop {
  id: string;
  laneIds: string[];
  lanes: Lane[];
  /** Bogenlänge am Anfang jeder Spur im Loop. */
  cum: number[];
  length: number;
  /** Summe der Spurlängen (ohne Lücken). */
  xs: number[];
  zs: number[];
  ss: number[];
}

export interface Junction {
  index: number;
  roadIndex: number;
  road: SideRoad;
  s: number;
  half: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  /** Ringrichtung, für die die Nebenstraße rechts liegt (Rechtsabbiegen ohne Kreuzen). */
  servedDir: RingDir;
}

export interface TrafficNetwork {
  lanes: Map<string, Lane>;
  loops: Loop[];
  junctions: Junction[];
  loopById: Map<string, Loop>;
}

/** Punkt auf der Runde bei Bogenlänge s, versetzt um lateral (positiv = rechts der Fahrtrichtung). */
export function trackPoint(s: number, lateral: number): Pt {
  const p = pointAtDistance(s);
  return { x: p.x + p.nx * lateral, z: p.z + p.nz * lateral };
}

function trackDir(s: number, dir: RingDir): Pt {
  const p = pointAtDistance(s);
  return dir === 'fwd' ? { x: p.tx, z: p.tz } : { x: -p.tx, z: -p.tz };
}

export function sidePoint(road: SideRoad, along: number, lateral: number): Pt {
  return {
    x: road.x + road.dx * along + -road.dz * lateral,
    z: road.z + road.dz * along + road.dx * lateral,
  };
}

function bezier(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, z: a * p0.z + b * p1.z + c * p2.z + d * p3.z };
}

function makeLane(
  id: string,
  kind: LaneKind,
  pts: Pt[],
  extra: Partial<Pick<Lane, 'endJunction' | 'stopS' | 'group' | 'isConnector' | 'connectorJunction' | 'exitLane' | 'speed'>> = {},
): Lane {
  const xs = pts.map((p) => p.x);
  const zs = pts.map((p) => p.z);
  const ss: number[] = [0];
  for (let i = 1; i < pts.length; i += 1) {
    ss.push(ss[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!));
  }
  const length = ss[ss.length - 1]!;
  return {
    id,
    kind,
    xs,
    zs,
    ss,
    length,
    speed: extra.speed ?? LANE_SPEED[kind],
    endJunction: extra.endJunction ?? -1,
    stopS: extra.stopS ?? 0,
    group: extra.group ?? null,
    isConnector: extra.isConnector ?? false,
    connectorJunction: extra.connectorJunction ?? -1,
    exitLane: extra.exitLane ?? null,
  };
}

/** Punkte entlang der Runde zwischen zwei Bogenlängen (a < b, b darf über den Umlauf gehen). */
function ringPts(sA: number, sB: number, lateral: number, step = 4): Pt[] {
  const total = sB - sA;
  const n = Math.max(2, Math.ceil(total / step));
  const out: Pt[] = [];
  for (let i = 0; i <= n; i += 1) out.push(trackPoint(sA + (total * i) / n, lateral));
  return out;
}

export function createTrafficNetwork(): TrafficNetwork {
  const lanes = new Map<string, Lane>();
  const add = (lane: Lane): Lane => {
    lanes.set(lane.id, lane);
    return lane;
  };
  const trackLen = TRACK_PATH.length;

  // Kreuzungen nach Bogenlänge sortieren.
  const junctions: Junction[] = SIDE_ROADS.map((road, roadIndex) => {
    const p = pointAtDistance(road.s);
    const dot = road.dx * p.nx + road.dz * p.nz;
    const servedDir: RingDir = dot > 0 ? 'fwd' : 'bwd';
    return {
      index: 0,
      roadIndex,
      road,
      s: road.s,
      half: road.halfWidth + 0.5,
      x: road.x,
      z: road.z,
      tx: p.tx,
      tz: p.tz,
      nx: p.nx,
      nz: p.nz,
      servedDir,
    };
  }).sort((a, b) => a.s - b.s);
  junctions.forEach((j, i) => {
    j.index = i;
  });
  const J = (k: number) => junctions[((k % 3) + 3) % 3]!;

  // Ring-Spuren: RF[k] endet an Kreuzung k (Fahrtrichtung fwd), RB[k] endet an Kreuzung k (bwd).
  for (let k = 0; k < 3; k += 1) {
    const prev = J(k - 1);
    const cur = J(k);
    // fwd: Start = Ausgang von Kreuzung k-1, Ende = Eingang von Kreuzung k.
    let sA = prev.s + prev.half;
    let sB = cur.s - cur.half;
    if (sB <= sA) sB += trackLen;
    const rf = add(
      makeLane(`RF${k}`, 'ring', ringPts(sA, sB, RING_LANE), {
        endJunction: k,
        group: 'ring',
      }),
    );
    rf.stopS = rf.length - RING_STOP_BACK;

    // bwd: Start = Ausgang von Kreuzung k+1 (bei s_k+1 - h), Ende = Eingang von Kreuzung k (bei s_k + h).
    const nxt = J(k + 1);
    let bA = nxt.s - nxt.half;
    let bB = cur.s + cur.half;
    if (bB >= bA) bB -= trackLen;
    const rb = add(
      makeLane(`RB${k}`, 'ring', ringPts(bA, bB, -RING_LANE), {
        endJunction: k,
        group: 'ring',
      }),
    );
    rb.stopS = rb.length - RING_STOP_BACK;
  }

  // Geradeaus-Kurven durch die Kreuzung.
  for (let k = 0; k < 3; k += 1) {
    const j = J(k);
    // fwd: von RF[k] (Eingang s-h) nach RF[k+1] (Ausgang s+h).
    add(
      makeLane(`TCF${k}`, 'through', ringPts(j.s - j.half, j.s + j.half, RING_LANE, 2), {
        isConnector: true,
        connectorJunction: k,
        exitLane: `RF${(k + 1) % 3}`,
      }),
    );
    // bwd: von RB[k] (Eingang s+h, fallendes s) nach RB[k-1] (Ausgang s-h).
    add(
      makeLane(`TCB${k}`, 'through', ringPts(j.s + j.half, j.s - j.half, -RING_LANE, 2), {
        isConnector: true,
        connectorJunction: k,
        exitLane: `RB${(k + 2) % 3}`,
      }),
    );
  }

  // Nebenstraßen: Hin- und Rückfahrt, Wende am Ende, Abbiege- und Einfädelkurven.
  for (const j of junctions) {
    const road = j.road;
    const k = j.index;
    const hw = road.halfWidth;
    const lane = hw / 2;
    const turnAlong = road.length - 4.0;
    const r = lane;
    const dirName = j.servedDir;

    // Hinweg (von der Kreuzung in die Stadt).
    const outPts: Pt[] = [];
    {
      const n = Math.max(2, Math.ceil((turnAlong - j.half) / 4));
      for (let i = 0; i <= n; i += 1) outPts.push(sidePoint(road, j.half + ((turnAlong - j.half) * i) / n, lane));
    }
    const sOut = add(makeLane(`SO${k}`, 'side', outPts, { exitLane: null }));

    // Wende am Ende (Halbkreis).
    const utPts: Pt[] = [];
    {
      const n = 10;
      for (let i = 0; i <= n; i += 1) {
        const a = (Math.PI * i) / n;
        utPts.push(sidePoint(road, turnAlong + Math.sin(a) * r, Math.cos(a) * r));
      }
    }
    add(makeLane(`UT${k}`, 'uturn', utPts, { isConnector: true, exitLane: `SI${k}` }));

    // Rückweg bis zur Haltelinie vor dem Zebrastreifen.
    const inPts: Pt[] = [];
    {
      const n = Math.max(2, Math.ceil((turnAlong - SIDE_STOP_ALONG) / 4));
      for (let i = 0; i <= n; i += 1) inPts.push(sidePoint(road, turnAlong - ((turnAlong - SIDE_STOP_ALONG) * i) / n, -lane));
    }
    const sIn = add(
      makeLane(`SI${k}`, 'side', inPts, {
        endJunction: k,
        group: 'side',
      }),
    );
    sIn.stopS = sIn.length;

    // Abbiegekurve von der Ring-Spur in die Nebenstraße (rechts abbiegen).
    {
      const ringEndS = dirName === 'fwd' ? j.s - j.half : j.s + j.half;
      const ringLat = dirName === 'fwd' ? RING_LANE : -RING_LANE;
      const p0 = trackPoint(ringEndS, ringLat);
      const dRing = trackDir(ringEndS, dirName);
      const p3 = sidePoint(road, j.half, lane);
      const dSide = { x: road.dx, z: road.dz };
      const p1 = { x: p0.x + dRing.x * 4.2, z: p0.z + dRing.z * 4.2 };
      const p2 = { x: p3.x - dSide.x * 4.0, z: p3.z - dSide.z * 4.0 };
      const pts: Pt[] = [];
      const n = 10;
      for (let i = 0; i <= n; i += 1) pts.push(bezier(p0, p1, p2, p3, i / n));
      add(makeLane(`TI${k}`, 'turn', pts, { isConnector: true, connectorJunction: k, exitLane: `SO${k}` }));
    }

    // Einfädelkurve von der Nebenstraße auf die Ring-Spur (rechts abbiegen).
    {
      const p0 = sidePoint(road, SIDE_STOP_ALONG, -lane);
      const dSideIn = { x: -road.dx, z: -road.dz };
      const ringStartS = dirName === 'fwd' ? j.s + j.half : j.s - j.half;
      const ringLat = dirName === 'fwd' ? RING_LANE : -RING_LANE;
      const p3 = trackPoint(ringStartS, ringLat);
      const dRing = trackDir(ringStartS, dirName);
      const p1 = { x: p0.x + dSideIn.x * 3.8, z: p0.z + dSideIn.z * 3.8 };
      const p2 = { x: p3.x - dRing.x * 4.6, z: p3.z - dRing.z * 4.6 };
      const pts: Pt[] = [];
      const n = 10;
      for (let i = 0; i <= n; i += 1) pts.push(bezier(p0, p1, p2, p3, i / n));
      const exit = dirName === 'fwd' ? `RF${(k + 1) % 3}` : `RB${(k + 2) % 3}`;
      add(makeLane(`MI${k}`, 'merge', pts, { isConnector: true, connectorJunction: k, exitLane: exit }));
    }
    void sOut;
  }

  // Loops (geschlossene Rundfahrten der Bots).
  const loops: Loop[] = [];
  const buildLoop = (id: string, laneIds: string[]): Loop => {
    const loopLanes = laneIds.map((lid) => {
      const l = lanes.get(lid);
      if (!l) throw new Error(`Spur fehlt: ${lid}`);
      return l;
    });
    // Jede Folgespur muss dort beginnen, wo die vorige endet (kleine Lücke < 0.6 m erlaubt).
    for (let i = 0; i < loopLanes.length; i += 1) {
      const a = loopLanes[i]!;
      const b = loopLanes[(i + 1) % loopLanes.length]!;
      const gap = Math.hypot(a.xs[a.xs.length - 1]! - b.xs[0]!, a.zs[a.zs.length - 1]! - b.zs[0]!);
      if (gap > 0.6) throw new Error(`Loop ${id}: Lücke ${gap.toFixed(2)} m zwischen ${a.id} und ${b.id}`);
    }
    const cum: number[] = [];
    let total = 0;
    for (const l of loopLanes) {
      cum.push(total);
      total += l.length;
    }
    return { id, laneIds, lanes: loopLanes, cum, length: total, xs: [], zs: [], ss: [] };
  };

  loops.push(buildLoop('ringF', ['RF0', 'TCF0', 'RF1', 'TCF1', 'RF2', 'TCF2']));
  loops.push(buildLoop('ringB', ['RB0', 'TCB0', 'RB2', 'TCB2', 'RB1', 'TCB1']));

  for (const j of junctions) {
    const k = j.index;
    if (j.servedDir === 'fwd') {
      const n1 = (k + 1) % 3;
      const n2 = (k + 2) % 3;
      loops.push(
        buildLoop(`side${k}`, [`RF${n1}`, `TCF${n1}`, `RF${n2}`, `TCF${n2}`, `RF${k}`, `TI${k}`, `SO${k}`, `UT${k}`, `SI${k}`, `MI${k}`]),
      );
    } else {
      // bwd: Spuren enden an Kreuzung k in der Reihenfolge ... RB[p], RB[k]; nach MI[k] mündet es in RB[p].
      const p = (k + 2) % 3;
      const p2 = (k + 1) % 3;
      loops.push(
        buildLoop(`side${k}`, [`RB${p}`, `TCB${p}`, `RB${p2}`, `TCB${p2}`, `RB${k}`, `TI${k}`, `SO${k}`, `UT${k}`, `SI${k}`, `MI${k}`]),
      );
    }
  }

  // Viertel-Runden (Hafen und Altstadt): geschlossene Spuren auf den neuen Straßen.
  for (const [id, points, speed] of [
    ['districtHafen', HAFEN_TRAFFIC_LOOP, 8.2],
    ['districtAltstadt', ALTSTADT_TRAFFIC_LOOP, 6.0],
  ] as const) {
    const lane = add(
      makeLane(
        `DL-${id}`,
        'side',
        points.map(([x, z]) => ({ x, z })),
        { speed },
      ),
    );
    loops.push(buildLoop(id, [lane.id]));
  }

  return { lanes, loops, junctions, loopById: new Map(loops.map((l) => [l.id, l])) };
}

// ---------- Geometrie-Helfer ----------

export interface LanePos {
  x: number;
  z: number;
  tx: number;
  tz: number;
}

export function lanePos(lane: Lane, s: number): LanePos {
  const clamped = Math.min(lane.length, Math.max(0, s));
  const n = lane.ss.length;
  let lo = 0;
  let hi = n - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lane.ss[mid]! <= clamped) lo = mid;
    else hi = mid - 1;
  }
  const a = lo;
  const b = Math.min(n - 1, lo + 1);
  const segLen = lane.ss[b]! - lane.ss[a]! || 1;
  const t = (clamped - lane.ss[a]!) / segLen;
  const x = lane.xs[a]! + (lane.xs[b]! - lane.xs[a]!) * t;
  const z = lane.zs[a]! + (lane.zs[b]! - lane.zs[a]!) * t;
  // Tangente aus Nachbarpunkten (glatter an Kurven).
  const a0 = Math.max(0, a - 1);
  const b0 = Math.min(n - 1, b + 1);
  const dx = lane.xs[b0]! - lane.xs[a0]!;
  const dz = lane.zs[b0]! - lane.zs[a0]!;
  const len = Math.hypot(dx, dz) || 1;
  return { x, z, tx: dx / len, tz: dz / len };
}

export interface LoopPos extends LanePos {
  laneIndex: number;
  lane: Lane;
  s: number;
}

export function loopPosAt(loop: Loop, pos: number): LoopPos {
  const wrapped = ((pos % loop.length) + loop.length) % loop.length;
  let laneIndex = loop.lanes.length - 1;
  for (let i = 0; i < loop.lanes.length; i += 1) {
    if (wrapped < loop.cum[i]! + loop.lanes[i]!.length) {
      laneIndex = i;
      break;
    }
  }
  const lane = loop.lanes[laneIndex]!;
  const s = wrapped - loop.cum[laneIndex]!;
  const p = lanePos(lane, s);
  return { ...p, laneIndex, lane, s };
}

export interface ProjectResult {
  /** Abstand entlang der Spur voraus (0 = auf Höhe des Abfragepunkts). */
  ahead: number;
  /** Querabweichung zur Spurmitte (absolut). */
  lateral: number;
  /** Punkt auf der Spur. */
  x: number;
  z: number;
  tx: number;
  tz: number;
}

/** Projiziert einen Punkt auf den Spurabschnitt [fromS, fromS + maxDist] einer Spur. */
export function projectOnLane(lane: Lane, fromS: number, px: number, pz: number, maxDist: number): ProjectResult | null {
  let best: ProjectResult | null = null;
  const n = lane.xs.length;
  for (let i = 0; i < n - 1; i += 1) {
    const s0 = lane.ss[i]!;
    const s1 = lane.ss[i + 1]!;
    if (s1 < fromS) continue;
    if (s0 > fromS + maxDist) break;
    const ax = lane.xs[i]!;
    const az = lane.zs[i]!;
    const bx = lane.xs[i + 1]!;
    const bz = lane.zs[i + 1]!;
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz || 1;
    let t = ((px - ax) * abx + (pz - az) * abz) / lenSq;
    t = Math.min(1, Math.max(0, t));
    const qx = ax + abx * t;
    const qz = az + abz * t;
    const s = s0 + (s1 - s0) * t;
    const ahead = s - fromS;
    if (ahead < 0 || ahead > maxDist) continue;
    const lateral = Math.hypot(px - qx, pz - qz);
    // Nächstgelegener Punkt der Spur zählt (kleinster Querabstand), nicht der früheste Abschnitt.
    if (!best || lateral < best.lateral - 0.01 || (Math.abs(lateral - best.lateral) <= 0.01 && ahead < best.ahead)) {
      const len = Math.sqrt(lenSq);
      best = { ahead, lateral, x: qx, z: qz, tx: abx / len, tz: abz / len };
    }
  }
  return best;
}

// ---------- IDM ----------

/** Freie Beschleunigung nach IDM: a * (1 - (v/v0)^4). */
export function idmFree(v: number, v0: number, p: IdmParams = IDM): number {
  const ratio = v0 > 0.01 ? v / v0 : 0;
  return p.a * (1 - ratio * ratio * ratio * ratio);
}

/**
 * IDM-Beschleunigung mit Vordermann: gap = Abstand Stoßstange zu Stoßstange,
 * vLead = Geschwindigkeit des Vordermanns. Ohne Vordermann (gap = Infinity) nur freie Fahrt.
 */
export function idmAccel(v: number, v0: number, gap: number, vLead: number, p: IdmParams = IDM): number {
  const free = idmFree(v, v0, p);
  if (!Number.isFinite(gap)) return free;
  const dv = v - vLead;
  const sStar = p.s0 + Math.max(0, v * p.T + (v * dv) / (2 * Math.sqrt(p.a * p.b)));
  const g = Math.max(0.1, gap);
  const interaction = -p.a * (sStar / g) * (sStar / g);
  return Math.min(free, free + interaction);
}

// ---------- Bot-System ----------

export type BotVariant = 0 | 1;
export type WaitReason = 'none' | 'signal' | 'junction' | 'leader' | 'player';

export interface Bot {
  id: number;
  loopId: string;
  loop: Loop;
  loopPos: number;
  x: number;
  z: number;
  yaw: number;
  v: number;
  variant: BotVariant;
  color: number;
  blinker: -1 | 0 | 1;
  braking: boolean;
  waiting: WaitReason;
  laneId: string;
  laneIndex: number;
  s: number;
}

export interface PlayerObstacle {
  x: number;
  z: number;
  vx: number;
  vz: number;
}

interface BotSeed {
  loopId: string;
  offset: number;
  color: number;
  variant: BotVariant;
}

const BOT_COLORS = [0x9aa2ab, 0x2f3f57, 0x7d2b2b, 0xb7b4ac, 0x2c4a3a, 0x3b3d42, 0xb98b3c, 0x4a6b8a, 0x8a8f96, 0x5c3b2e];

const PLAYER_HALF = 2.2;
/** Seitlicher Abstand, bis zu dem ein Spieler als Hindernis auf der Spur gilt. */
const PLAYER_CLEARANCE = 2.1;
const LEAD_LOOKAHEAD = 40;
const CLAIM_RANGE = 30;
const EXIT_CLEAR = 9.5;
const FAR_LIMIT = 250;
const RECYCLE_BEHIND = 215;

function makeRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class TrafficSystem {
  readonly network: TrafficNetwork;
  readonly bots: Bot[] = [];
  private tokens: Array<{ botId: number; approachLane: string; connectorLane: string } | null> = [];
  private farTimers: number[] = [];
  private rng: () => number;
  private playerStart: { x: number; z: number };

  constructor(network: TrafficNetwork, playerStart?: { x: number; z: number }, seed = 20261231) {
    this.network = network;
    this.rng = makeRng(seed);
    this.playerStart = playerStart ?? { x: -42, z: 172 };
    this.tokens = network.junctions.map(() => null);
    this.spawnBots();
  }

  private nearestLoopPos(loop: Loop, x: number, z: number): number {
    let bestDist = Infinity;
    let bestPos = 0;
    for (let li = 0; li < loop.lanes.length; li += 1) {
      const lane = loop.lanes[li]!;
      for (let i = 0; i < lane.xs.length - 1; i += 1) {
        const ax = lane.xs[i]!;
        const az = lane.zs[i]!;
        const bx = lane.xs[i + 1]!;
        const bz = lane.zs[i + 1]!;
        const abx = bx - ax;
        const abz = bz - az;
        const lenSq = abx * abx + abz * abz || 1;
        const t = Math.min(1, Math.max(0, ((x - ax) * abx + (z - az) * abz) / lenSq));
        const qx = ax + abx * t;
        const qz = az + abz * t;
        const d = (qx - x) * (qx - x) + (qz - z) * (qz - z);
        if (d < bestDist) {
          bestDist = d;
          bestPos = loop.cum[li]! + lane.ss[i]! + (lane.ss[i + 1]! - lane.ss[i]!) * t;
        }
      }
    }
    return bestPos;
  }

  private spawnBots(): void {
    const net = this.network;
    const seeds: BotSeed[] = [];
    const place = (loopId: string, offsets: number[], colors: number[], variants: BotVariant[]) => {
      const loop = net.loopById.get(loopId)!;
      const base = this.nearestLoopPos(loop, this.playerStart.x, this.playerStart.z);
      offsets.forEach((off, i) => {
        seeds.push({
          loopId,
          offset: (((base + off) % loop.length) + loop.length) % loop.length,
          color: colors[i % colors.length]!,
          variant: variants[i % variants.length]!,
        });
      });
    };
    // Ring in Fahrtrichtung des Spielers: mehrere Autos voraus, eines hinterher.
    place('ringF', [42, 150, 290, -75], [BOT_COLORS[0]!, BOT_COLORS[1]!, BOT_COLORS[2]!, BOT_COLORS[3]!], [0, 1, 0, 0]);
    // Gegenrichtung: Autos kommen auf den Spieler zu.
    place('ringB', [58, 165, 285, -80], [BOT_COLORS[4]!, BOT_COLORS[5]!, BOT_COLORS[6]!, BOT_COLORS[7]!], [0, 0, 1, 0]);
    // Zwei Nebenstraßen-Loops (Allee und die nächste Kreuzung).
    const alleeIdx = net.junctions.find((j) => j.road.id === 'allee')?.index ?? 0;
    place(`side${alleeIdx}`, [48, 236], [BOT_COLORS[8]!, BOT_COLORS[9]!], [0, 1]);
    const diagIdx = net.junctions.find((j) => j.road.id === 'diagonal')?.index ?? 2;
    place(`side${diagIdx}`, [70, 330], [BOT_COLORS[1]!, BOT_COLORS[6]!], [1, 0]);
    // Neue Viertel: Bots fahren im Hafen um die Container und in der Altstadt durch die Gassen.
    place('districtHafen', [38, 168, 305], [BOT_COLORS[2]!, BOT_COLORS[7]!, BOT_COLORS[4]!], [0, 1, 0]);
    place('districtAltstadt', [26, 172], [BOT_COLORS[5]!, BOT_COLORS[3]!], [0, 1]);

    seeds.forEach((seed, i) => {
      const loop = net.loopById.get(seed.loopId)!;
      const p = loopPosAt(loop, seed.offset);
      // Startposition = Fahrzeugmitte; loopPos zeigt auf die Fahrzeugfront.
      this.bots.push({
        id: i,
        loopId: seed.loopId,
        loop,
        loopPos: seed.offset + BOT_HALF,
        x: p.x,
        z: p.z,
        yaw: Math.atan2(p.tx, p.tz),
        v: 0,
        variant: seed.variant,
        color: seed.color,
        blinker: 0,
        braking: false,
        waiting: 'none',
        laneId: p.lane.id,
        laneIndex: p.laneIndex,
        s: p.s,
      });
      this.farTimers.push(0);
    });
    // Startgeschwindigkeit: erlaubte Geschwindigkeit der ersten Spur.
    for (const bot of this.bots) {
      const p = loopPosAt(bot.loop, bot.loopPos);
      bot.v = p.lane.speed * 0.85;
      this.syncPose(bot, p);
    }
  }

  private syncPose(bot: Bot, front: LoopPos): void {
    const center = loopPosAt(bot.loop, bot.loopPos - BOT_HALF);
    bot.x = center.x;
    bot.z = center.z;
    // yaw aus Front- und Mittelpunkt (stabil in engen Kurven).
    const yaw = Math.atan2(front.x - center.x, front.z - center.z);
    bot.yaw = Number.isFinite(yaw) && Math.hypot(front.x - center.x, front.z - center.z) > 0.02 ? yaw : Math.atan2(front.tx, front.tz);
    bot.laneId = front.lane.id;
    bot.laneIndex = front.laneIndex;
    bot.s = front.s;
  }

  /** Ein Simulationsschritt für alle Bots. */
  update(dt: number, time: number, player: PlayerObstacle): void {
    if (dt <= 0) return;
    const net = this.network;
    const bots = this.bots;

    // 1. Tokens freigeben, wenn der Halter die Kreuzung verlassen hat
    //    oder vor der Haltelinie stehen geblieben ist (Rot, Stau, Hindernis).
    for (let j = 0; j < net.junctions.length; j += 1) {
      const t = this.tokens[j];
      if (!t) continue;
      const holder = bots[t.botId]!;
      let release = holder.laneId !== t.approachLane && holder.laneId !== t.connectorLane;
      if (!release && holder.laneId === t.approachLane) {
        const hf = loopPosAt(holder.loop, holder.loopPos);
        const hl = hf.lane;
        if (hl.endJunction === j && hl.stopS - hf.s > 0.5 && holder.v < 0.35) release = true;
      }
      if (release) this.tokens[j] = null;
    }

    // 2. Abstände und Entscheidungen.
    const n = bots.length;
    for (let b = 0; b < n; b += 1) {
      const bot = bots[b]!;
      const front = loopPosAt(bot.loop, bot.loopPos);
      const lane = front.lane;
      const s = front.s;
      const v = bot.v;
      bot.waiting = 'none';

      // Erlaubte Geschwindigkeit: aktuelle Spur und die nächsten Spuren (vor Kurven rechtzeitig bremsen).
      let v0 = lane.speed;
      {
        let distToNext = lane.length - s;
        for (let step = 1; step <= 2; step += 1) {
          const nextLane = bot.loop.lanes[(front.laneIndex + step) % bot.loop.lanes.length]!;
          const allowed = Math.sqrt(nextLane.speed * nextLane.speed + 2 * IDM.b * Math.max(0, distToNext));
          v0 = Math.min(v0, allowed);
          distToNext += nextLane.length;
          if (distToNext > 60) break;
        }
      }

      // Vordermann auf derselben Spur (auch von anderen Loops).
      let gap = Infinity;
      let vLead = 0;
      let blockedBy: WaitReason = 'none';
      for (let o = 0; o < n; o += 1) {
        if (o === b) continue;
        const other = bots[o]!;
        if (other.laneId === lane.id && other.s > s) {
          const g = other.s - BOT_LENGTH - s;
          if (g < gap) {
            gap = g;
            vLead = other.v;
            blockedBy = 'leader';
          }
        } else if (s + LEAD_LOOKAHEAD > lane.length) {
          const nextLane = bot.loop.lanes[(front.laneIndex + 1) % bot.loop.lanes.length]!;
          if (other.laneId === nextLane.id) {
            const g = lane.length - s + other.s - BOT_LENGTH;
            if (g < gap && g < LEAD_LOOKAHEAD) {
              gap = g;
              vLead = other.v;
              blockedBy = 'leader';
            }
          }
        }
      }

      // Spieler als Hindernis (nur wenn er auf meiner Spur vor mir steht/fährt).
      {
        const maxAhead = Math.min(LEAD_LOOKAHEAD, 45);
        let pg = Infinity;
        let pv = 0;
        const proj = projectOnLane(lane, s, player.x, player.z, Math.min(maxAhead, lane.length - s));
        if (proj && proj.lateral < PLAYER_CLEARANCE) {
          pg = proj.ahead - PLAYER_HALF;
          pv = Math.max(0, player.vx * proj.tx + player.vz * proj.tz);
        }
        if (lane.length - s < maxAhead) {
          const nextLane = bot.loop.lanes[(front.laneIndex + 1) % bot.loop.lanes.length]!;
          const proj2 = projectOnLane(nextLane, 0, player.x, player.z, maxAhead - (lane.length - s));
          if (proj2 && proj2.lateral < PLAYER_CLEARANCE) {
            const g = lane.length - s + proj2.ahead - PLAYER_HALF;
            if (g < pg) {
              pg = g;
              pv = Math.max(0, player.vx * proj2.tx + player.vz * proj2.tz);
            }
          }
        }
        if (pg < gap && pg < 40) {
          gap = Math.max(0, pg);
          vLead = pv;
          blockedBy = 'player';
        }
      }

      // Ampel, Kreuzungs-Token und freie Ausfahrt.
      const stopS = lane.stopS;
      if (lane.endJunction >= 0 && s < stopS && stopS - s < 48) {
        const j = lane.endJunction;
        const cyc = signalAt(net, j, time);
        const state = lane.group === 'ring' ? cyc.ring : cyc.side;
        const dist = stopS - s;
        let needStop = false;
        if (state === 'red') {
          needStop = true;
          bot.waiting = 'signal';
        } else if (state === 'yellow') {
          // Gelb: anhalten, wenn es noch bequem geht, sonst weiterfahren.
          const brakeDist = (v * v) / (2 * 3.0) + 1.0;
          if (dist > brakeDist) {
            needStop = true;
            bot.waiting = 'signal';
          }
        }
        if (!needStop) {
          const token = this.tokens[j];
          if (token && token.botId !== bot.id) {
            needStop = true;
            bot.waiting = 'junction';
          } else if (!token) {
            // Nur der vorderste Bot einer Spur beansprucht die Kreuzung.
            if (dist <= CLAIM_RANGE && gap >= dist - 0.5) {
              // Einfahren nur, wenn die Ausfahrt frei ist.
              const nextLane = bot.loop.lanes[(front.laneIndex + 1) % bot.loop.lanes.length]!;
              const exitId = nextLane.exitLane;
              let exitClear = true;
              if (exitId) {
                for (const other of bots) {
                  if (other.id !== bot.id && other.laneId === exitId && other.s < EXIT_CLEAR) {
                    exitClear = false;
                    break;
                  }
                }
              }
              if (exitClear) {
                this.tokens[j] = { botId: bot.id, approachLane: lane.id, connectorLane: nextLane.id };
              } else {
                needStop = true;
                bot.waiting = 'junction';
              }
            }
          }
          // Wenn der Token von einem anderen gehalten wird oder die Ausfahrt blockiert ist, schon früh bremsen.
          const held = this.tokens[j];
          if (held && held.botId !== bot.id) {
            needStop = true;
            bot.waiting = 'junction';
          }
        }
        if (needStop) {
          const g = dist;
          if (g < gap) {
            gap = g;
            vLead = 0;
            if (blockedBy === 'none' || blockedBy === 'leader' || blockedBy === 'player') blockedBy = bot.waiting;
          }
        }
      }

      // Beschleunigung nach IDM.
      const acc = Math.max(-IDM.b * 2.2, Math.min(IDM.a * 1.3, idmAccel(v, v0, Number.isFinite(gap) ? gap : Infinity, vLead)));
      let newV = Math.max(0, v + acc * dt);
      if (newV > v0 && v0 >= 0) newV = Math.min(newV, Math.max(v, v0)); // nie über die erlaubte Geschwindigkeit hinaus beschleunigen
      if (newV < 0.05) newV = 0;
      bot.v = newV;
      bot.braking = acc < -0.4 || newV === 0;
      bot.waiting = blockedBy;
      bot.loopPos = (bot.loopPos + newV * dt) % bot.loop.length;
    }

    // 3. Positionen, Blinker und Aufräumen (weit entfernte Bots hinter den Spieler setzen).
    for (let b = 0; b < n; b += 1) {
      const bot = bots[b]!;
      const front = loopPosAt(bot.loop, bot.loopPos);
      // Blinker: vor Abbiege- und Einfädelkurven rechts, vor der Wende links.
      const nextLane = bot.loop.lanes[(front.laneIndex + 1) % bot.loop.lanes.length]!;
      const distToEnd = front.lane.length - front.s;
      let blink: -1 | 0 | 1 = 0;
      if (nextLane.kind === 'turn' || nextLane.kind === 'merge') {
        if (distToEnd < 24) blink = 1;
      } else if (nextLane.kind === 'uturn') {
        if (distToEnd < 16) blink = -1;
      }
      bot.blinker = blink;
      this.syncPose(bot, front);

      // Recycling: zu weit weg vom Spieler -> hinter ihn auf denselben Loop setzen.
      let dx = bot.x - player.x;
      let dz = bot.z - player.z;
      let dist = Math.hypot(dx, dz);
      if (dist > FAR_LIMIT) {
        this.farTimers[b] = (this.farTimers[b] ?? 0) + dt;
        if (this.farTimers[b]! > 1.5) {
          const playerPos = this.nearestLoopPos(bot.loop, player.x, player.z);
          let target = playerPos - RECYCLE_BEHIND - this.rng() * 25;
          // Nicht auf einen anderen Bot setzen.
          for (let tries = 0; tries < 6; tries += 1) {
            const candidate = ((target % bot.loop.length) + bot.loop.length) % bot.loop.length;
            let free = true;
            for (const other of bots) {
              if (other.id === bot.id || other.loop !== bot.loop) continue;
              const d = Math.abs(other.loopPos - candidate);
              const wrapped = Math.min(d, bot.loop.length - d);
              if (wrapped < 14) {
                free = false;
                break;
              }
            }
            if (free) break;
            target -= 16;
          }
          bot.loopPos = ((target % bot.loop.length) + bot.loop.length) % bot.loop.length;
          bot.v = Math.min(front.lane.speed * 0.8, 9);
          this.farTimers[b] = 0;
          this.syncPose(bot, loopPosAt(bot.loop, bot.loopPos));
          dx = bot.x - player.x;
          dz = bot.z - player.z;
          dist = Math.hypot(dx, dz);
        }
      } else {
        this.farTimers[b] = 0;
      }
      void dist;
    }
  }

  /** Aktuelle Kreuzungs-Tokens (für Tests und Diagnose). */
  tokenInfo(): Array<{ botId: number; lane: string } | null> {
    return this.tokens.map((t) => (t ? { botId: t.botId, lane: t.approachLane } : null));
  }

  /** Ampelschaltungen aller Kreuzungen für die Anzeige. */
  signals(time: number): CycleState[] {
    return this.network.junctions.map((j) => signalAt(this.network, j.index, time));
  }

  debug(time: number): { time: number; signals: unknown[]; bots: unknown[] } {
    return {
      time,
      signals: this.network.junctions.map((j) => {
        const c = signalAt(this.network, j.index, time);
        return { j: j.index, road: j.road.id, phase: c.phase, ring: c.ring, side: c.side, ped: c.ped };
      }),
      bots: this.bots.map((b) => ({
        id: b.id,
        loop: b.loopId,
        lane: b.laneId,
        s: Math.round(b.s * 10) / 10,
        v: Math.round(b.v * 10) / 10,
        x: Math.round(b.x * 10) / 10,
        z: Math.round(b.z * 10) / 10,
        waiting: b.waiting,
        blinker: b.blinker,
      })),
    };
  }
}
