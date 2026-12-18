import type { RoadGraph } from '../world/roadGraph';

/**
 * Kürzester Weg über die Kreuzungen des Straßengraphs (BFS, ungerichtet).
 * Reine Funktion ohne Three/DOM – für Gegner-KI und Tests.
 */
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
