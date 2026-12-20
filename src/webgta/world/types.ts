/** Gemeinsame, Three-unabhängige Datentypen der Web-GTA-Welt. */

export type DistrictId =
  | 'downtown'
  | 'residential'
  | 'industrial'
  | 'beach'
  | 'altstadt'
  | 'wohnpark'
  | 'neonstrip'
  | 'industrie'
  | 'land';

/** 'x' = Straße verläuft entlang der X-Achse (Ost-West), 'z' = entlang der Z-Achse (Nord-Süd). */
export type RoadAxis = 'x' | 'z';

export type RoadKind = 'ring' | 'arterial' | 'collector' | 'rural' | 'track';

export type SignalGroup = 'ns' | 'ew';

export type SignalColor = 'red' | 'yellow' | 'green';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** Achsenparalleler, dicker Kollisionskasten. */
export interface Aabb {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export type ColliderKind = 'building' | 'curb' | 'wall' | 'prop' | 'boundary' | 'ramp';

export interface ColliderBox extends Aabb {
  id: string;
  kind: ColliderKind;
  /** Chunk, dem der Kollider gehört (für Entladen). */
  owner: string;
  active: boolean;
}
