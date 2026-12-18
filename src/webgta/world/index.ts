/**
 * Öffentliche Schnittstelle der Web-GTA-Welt (Phase 3).
 *
 *   import { World, getRoadGraph, getMinimapData, DISTRICTS, POIS } from './world';
 *
 *   const world = await World.create({ scene: renderer.scene, textures: renderer.textures, preset: 'medium' });
 *   world.update(dt, elapsedSeconds, focusX, focusZ);
 *   world.setPreset('low');            // Chunk-Sichtweite wechseln
 *   world.dispose();
 *
 * Kollision:   world.colliders.queryAABB / queryCircle / queryPoint / resolveCircle (nur AABB-Kästen)
 * Straßen:     world.graph (nodes, edges, lanes mit Waypoints/Haltelinien, SIGNAL_TIMING, getSignalPhase)
 * Ampeln:      world.update(...) schaltet die Lampen sichtbar (rot/gelb/grün) je Achse
 * Props:       world.ram(x, z, dirX, dirZ, strength, radius) oder world.props.hitAt / hit / hitCollider
 * Minimap:     world.minimap (Strassen, Distrikt-Farben, Wasser, Stege, Rampen, POIs)
 * Bodenhöhe:   world.getGroundHeight(x, z), world.getRampHeight(x, z)
 */

export { World } from './world';
export type { WorldOptions, WorldState } from './world';

export {
  ARTERIAL_COORDS,
  ARTERIAL_WIDTH,
  BLOCK_SIZE,
  CHUNKS_PER_SIDE,
  CHUNK_SIZE,
  COLLECTOR_COORDS,
  COLLECTOR_WIDTH,
  DISTRICTS,
  DISTRICT_IDS,
  GRID_COORDS,
  MARKING_WHITE,
  MARKING_YELLOW,
  PIERS,
  PLAYER_SPAWN,
  POIS,
  PROMENADE_END_Z,
  PROMENADE_START_Z,
  RING_COORD,
  RING_ROAD_NAME,
  RING_WIDTH,
  ROADS,
  SIDEWALK_HEIGHT,
  SIDEWALK_WIDTH,
  STUNT_RAMPS,
  WATERLINE_Z,
  WATER_LEVEL,
  WORLD_HALF,
  WORLD_SIZE,
  blockBounds,
  blockIndexOfPoint,
  chunkBounds,
  chunkCenter,
  chunkIndexFromCoord,
  chunkKey,
  chunkOfPoint,
  clipRect,
  districtAt,
  getBlockPlan,
  getBlockPlansInChunk,
  getGroundHeight,
  getMarkingsInChunk,
  getRampHeight,
  getRoadRectsInChunk,
  isOnPier,
  isOnRoad,
  isSignalizedIntersection,
  roadKindAt,
  roadWidthAt,
  type BlockKind,
  type BlockPlan,
  type BuildingSpec,
  type DistrictDef,
  type DistrictId,
  type MarkingQuad,
  type PierDef,
  type PoiKind,
  type PointOfInterest,
  type RoadDef,
  type StuntRamp,
} from './cityPlan';

export {
  SIGNAL_TIMING,
  findNearestNode,
  getOutgoingLanes,
  getRoadGraph,
  getSignalGroupColor,
  getSignalPhase,
  nodeIdAt,
  type Lane,
  type RoadEdge,
  type RoadGraph,
  type RoadGraphNode,
  type SignalPhase,
  type SignalPhaseName,
} from './roadGraph';

export { ColliderWorld } from './colliders';
export { buildMinimapData, getMinimapData, type MinimapData } from './minimapData';
export { ChunkStreamer } from './streamer';
export { DestructiblePropSystem, PropLibrary, type DestructibleKind, type DestructibleProp, type PropStats } from './props';
export type { Aabb, ColliderBox, ColliderKind, Rect, RoadAxis, RoadKind, SignalColor, SignalGroup, Vec2 } from './types';
