import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import type { Lane, RoadGraph } from '../world/roadGraph';

/**
 * Reine KI-Hilfsfunktionen und Einheitenkonfiguration der Polizei (ohne Three/DOM),
 * damit Routenplanung und Preset-Stufen testbar bleiben.
 */

export interface PoliceUnitConfig {
  /** Bewegliche Polizeiautos je Sternstufe (Index 0..5). */
  carsByLevel: readonly number[];
  /** Beamte zu Fuss je Sternstufe. */
  officersByLevel: readonly number[];
  /** Strassensperren je Sternstufe (je Sperre 2 stehende Autos + Absperrung). */
  roadblocksByLevel: readonly number[];
  /** Wie oft ein Polizeiauto neu denkt (Sekunden, gestaffelt). */
  thinkInterval: number;
  /** Ab dieser Entfernung darf die Polizei den Spieler sehen (Hitze kühlt dann nicht). */
  sightRange: number;
  /** Ab dieser Entfernung zur Spielerposition wird direkt gesteuert statt über den Strassengraph. */
  directRange: number;
  /** Schussintervall zu Fuss. */
  officerFireInterval: number;
  /** Max. Autos im Pool (beweglich + Strassensperre). */
  maxCars: number;
  maxOfficers: number;
  maxBarriers: number;
  /** Beamte, die je Streifenwagen aussteigen können (Index 0..5). */
  crewPerCar: readonly number[];
  /** Ab dieser Sternstufe kommt der Polizeihelikopter. */
  heliFromLevel: number;
  /** Einfache KI auf Low: langsameres Denken, kürzere Sicht, weniger Einheiten. */
  simple: boolean;
}

const FULL_CONFIG: PoliceUnitConfig = {
  carsByLevel: [1, 2, 3, 4, 6, 8],
  officersByLevel: [0, 0, 1, 2, 3, 4],
  roadblocksByLevel: [0, 0, 0, 0, 1, 2],
  thinkInterval: 0.14,
  sightRange: 38,
  directRange: 28,
  officerFireInterval: 1.05,
  maxCars: 10,
  maxOfficers: 10,
  maxBarriers: 4,
  crewPerCar: [0, 1, 1, 2, 2, 2],
  heliFromLevel: 4,
  simple: false,
};

const LOW_CONFIG: PoliceUnitConfig = {
  carsByLevel: [1, 1, 2, 2, 3, 4],
  officersByLevel: [0, 0, 1, 1, 2, 3],
  roadblocksByLevel: [0, 0, 0, 0, 1, 1],
  thinkInterval: 0.28,
  sightRange: 30,
  directRange: 16,
  officerFireInterval: 1.7,
  maxCars: 6,
  maxOfficers: 6,
  maxBarriers: 2,
  crewPerCar: [0, 1, 1, 1, 2, 2],
  heliFromLevel: 4,
  simple: true,
};

const MEDIUM_CONFIG: PoliceUnitConfig = {
  // Medium liegt bewusst zwischen Low und High (vorher identisch mit High außer thinkInterval):
  // weniger Autos/Beamte/Sperren und etwas kürzere Sicht als High, aber klar mehr als Low.
  carsByLevel: [1, 1, 2, 3, 5, 6],
  officersByLevel: [0, 0, 1, 2, 3, 4],
  roadblocksByLevel: [0, 0, 0, 0, 1, 1],
  thinkInterval: 0.18,
  sightRange: 34,
  directRange: 22,
  officerFireInterval: 1.35,
  maxCars: 8,
  maxOfficers: 8,
  maxBarriers: 3,
  crewPerCar: [0, 1, 1, 2, 2, 2],
  heliFromLevel: 4,
  simple: false,
};

export function getPoliceConfig(preset: GraphicsPresetName | string): PoliceUnitConfig {
  if (preset === 'low') return LOW_CONFIG;
  if (preset === 'medium') return MEDIUM_CONFIG;
  return FULL_CONFIG;
}

/** Kürzester Weg über die Kreuzungen des Strassengraphs (BFS, ungerichtet). */
export function findNodeRoute(graph: RoadGraph, fromNodeId: string, toNodeId: string): string[] {
  if (fromNodeId === toNodeId) return [fromNodeId];
  if (!graph.nodeById.has(fromNodeId) || !graph.nodeById.has(toNodeId)) return [];
  const prev = new Map<string, string>();
  const queue: string[] = [fromNodeId];
  prev.set(fromNodeId, fromNodeId);
  let head = 0;
  while (head < queue.length) {
    const currentId = queue[head]!;
    head += 1;
    const node = graph.nodeById.get(currentId);
    if (!node) continue;
    for (let i = 0; i < node.edgeIds.length; i += 1) {
      const edge = graph.edgeById.get(node.edgeIds[i]!);
      if (!edge) continue;
      const nextId = edge.from === currentId ? edge.to : edge.from;
      if (prev.has(nextId)) continue;
      prev.set(nextId, currentId);
      if (nextId === toNodeId) {
        const path: string[] = [toNodeId];
        let cursor = toNodeId;
        while (cursor !== fromNodeId) {
          const parent = prev.get(cursor);
          if (!parent) return [];
          cursor = parent;
          path.push(cursor);
        }
        path.reverse();
        return path;
      }
      queue.push(nextId);
    }
  }
  return [];
}

export interface SpawnPoint {
  x: number;
  z: number;
  heading: number;
}

export interface AvoidPoint {
  x: number;
  z: number;
}

/**
 * Sucht einen Startpunkt auf einer Fahrspur im Abstand [minDist..maxDist] zu (px, pz).
 * Vermeidet Punkte, die zu nah an anderen Einheiten liegen. Nutzt einen übergebenen Zufallsgenerator.
 */
export function pickLaneSpawn(
  graph: RoadGraph,
  px: number,
  pz: number,
  minDist: number,
  maxDist: number,
  random: () => number = Math.random,
  avoid: readonly AvoidPoint[] = [],
  avoidDist = 11,
): SpawnPoint | null {
  if (graph.edges.length === 0) return null;
  const minSq = minDist * minDist;
  const maxSq = maxDist * maxDist;
  const avoidSq = avoidDist * avoidDist;
  for (let attempt = 0; attempt < 90; attempt += 1) {
    const edge = graph.edges[Math.floor(random() * graph.edges.length) % graph.edges.length];
    if (!edge || edge.lanes.length === 0) continue;
    const lane = edge.lanes[Math.floor(random() * edge.lanes.length) % edge.lanes.length]!;
    const a = lane.waypoints[0]!;
    const b = lane.waypoints[lane.waypoints.length - 1]!;
    const t = 0.12 + random() * 0.76;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    const dx = x - px;
    const dz = z - pz;
    const distSq = dx * dx + dz * dz;
    if (distSq < minSq || distSq > maxSq) continue;
    let blocked = false;
    for (let i = 0; i < avoid.length; i += 1) {
      const other = avoid[i]!;
      const ox = x - other.x;
      const oz = z - other.z;
      if (ox * ox + oz * oz < avoidSq) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    return { x, z, heading: Math.atan2(lane.dir.x, lane.dir.z) };
  }
  // Fallback: Knoten im Abstand, sonst erster Knoten.
  let best: SpawnPoint | null = null;
  let bestDiff = Infinity;
  for (let i = 0; i < graph.nodes.length; i += 1) {
    const node = graph.nodes[i]!;
    const dx = node.x - px;
    const dz = node.z - pz;
    const distSq = dx * dx + dz * dz;
    if (distSq < minSq || distSq > maxSq) continue;
    const diff = Math.abs(distSq - (minDist + maxDist) * 0.5 * ((minDist + maxDist) * 0.5));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = { x: node.x + 3, z: node.z, heading: 0 };
    }
  }
  if (best) return best;
  const node = graph.nodes[0];
  return node ? { x: node.x + 3, z: node.z, heading: 0 } : null;
}

/**
 * Sucht eine Straßensperre bevorzugt auf der Fluchtroute VOR dem Spieler: Kandidat auf einer
 * Fahrspur im Abstand [minDist..maxDist], dessen Richtung vom Spieler aus gesehen mindestens
 * `minAlign` mit der Fahrtrichtung (dirX, dirZ) übereinstimmt. Wählt den am besten
 * ausgerichteten Kandidaten. Fällt auf die zufällige Auswahl zurück, wenn nichts passt.
 */
export function pickAheadLaneSpawn(
  graph: RoadGraph,
  px: number,
  pz: number,
  dirX: number,
  dirZ: number,
  minDist: number,
  maxDist: number,
  random: () => number = Math.random,
  avoid: readonly AvoidPoint[] = [],
  avoidDist = 11,
  minAlign = 0.5,
): SpawnPoint | null {
  const dirLen = Math.hypot(dirX, dirZ);
  if (dirLen < 0.001 || graph.edges.length === 0) {
    return pickLaneSpawn(graph, px, pz, minDist, maxDist, random, avoid, avoidDist);
  }
  const ux = dirX / dirLen;
  const uz = dirZ / dirLen;
  const minSq = minDist * minDist;
  const maxSq = maxDist * maxDist;
  const avoidSq = avoidDist * avoidDist;
  let best: SpawnPoint | null = null;
  let bestScore = -Infinity;
  // Feste, ausreichende Stichprobe: bei gleich vielen Versuchen gewinnt der beste Winkel.
  const attempts = Math.min(180, Math.max(60, graph.edges.length * 2));
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const edge = graph.edges[Math.floor(random() * graph.edges.length) % graph.edges.length];
    if (!edge || edge.lanes.length === 0) continue;
    const lane = edge.lanes[Math.floor(random() * edge.lanes.length) % edge.lanes.length]!;
    const a = lane.waypoints[0]!;
    const b = lane.waypoints[lane.waypoints.length - 1]!;
    const t = 0.12 + random() * 0.76;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    const dx = x - px;
    const dz = z - pz;
    const distSq = dx * dx + dz * dz;
    if (distSq < minSq || distSq > maxSq) continue;
    const dist = Math.sqrt(distSq);
    const align = (dx * ux + dz * uz) / dist;
    if (align < minAlign) continue;
    let blocked = false;
    for (let i = 0; i < avoid.length; i += 1) {
      const other = avoid[i]!;
      const ox = x - other.x;
      const oz = z - other.z;
      if (ox * ox + oz * oz < avoidSq) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    // Bester Winkel gewinnt; bei Gleichstand der nähere Punkt.
    const score = align - dist / (maxDist * 20);
    if (score > bestScore) {
      bestScore = score;
      best = { x, z, heading: Math.atan2(lane.dir.x, lane.dir.z) };
    }
  }
  if (best) return best;
  return pickLaneSpawn(graph, px, pz, minDist, maxDist, random, avoid, avoidDist);
}

/** Faltet einen Winkel auf [-PI, PI]. */
export function wrapAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

/** Lenkausschlag (-1..1) für ein Ziel relativ zur Fahrzeugposition/-blickrichtung. */
export function steeringToTarget(
  heading: number,
  x: number,
  z: number,
  targetX: number,
  targetZ: number,
): { steer: number; error: number; dist: number } {
  const dx = targetX - x;
  const dz = targetZ - z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.001) return { steer: 0, error: 0, dist: 0 };
  const desired = Math.atan2(dx, dz);
  const error = wrapAngle(desired - heading);
  // Positiver Lenkwinkel dreht das Fahrzeug in negative Heading-Richtung (siehe VehiclePhysics).
  const steer = Math.max(-1, Math.min(1, -error * 2.2));
  return { steer, error, dist };
}

/** Nächste Fahrspur an einem Knoten für Patrouille (bevorzugt geradeaus, kein Wenden). */
export function pickNextLane(
  graph: RoadGraph,
  nodeId: string,
  incomingDirX: number,
  incomingDirZ: number,
  random: () => number = Math.random,
): Lane | null {
  const node = graph.nodeById.get(nodeId);
  if (!node) return null;
  const candidates: { lane: Lane; weight: number }[] = [];
  for (let i = 0; i < node.edgeIds.length; i += 1) {
    const edge = graph.edgeById.get(node.edgeIds[i]!);
    if (!edge) continue;
    const lanes = edge.from === nodeId ? edge.lanesForward : edge.lanesBackward;
    for (let j = 0; j < lanes.length; j += 1) {
      const lane = lanes[j]!;
      const dot = lane.dir.x * incomingDirX + lane.dir.z * incomingDirZ;
      if (dot < -0.9 && node.edgeIds.length > 1) continue; // Wenden vermeiden
      const weight = dot > 0.9 ? 4 : dot > -0.1 ? 2 : 1;
      candidates.push({ lane, weight });
    }
  }
  if (candidates.length === 0) return null;
  let total = 0;
  for (let i = 0; i < candidates.length; i += 1) total += candidates[i]!.weight;
  let pick = random() * total;
  for (let i = 0; i < candidates.length; i += 1) {
    pick -= candidates[i]!.weight;
    if (pick <= 0) return candidates[i]!.lane;
  }
  return candidates[0]!.lane;
}
