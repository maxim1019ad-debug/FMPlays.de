/**
 * Datenvertrag zwischen Welt-Modul (world/minimapData.ts) und Minimap.
 * Die Struktur ist kompatibel zu `getMinimapData()` / `world.minimap`:
 * Straßen als Linien (x0,z0 → x1,z1) mit Farbe, Distrikte als Rechtecke mit Füllfarbe,
 * dazu Wasser, Stege, Rampen und wichtige Orte (POIs).
 */

export interface MinimapBounds {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export interface MinimapDistrict {
  id: string;
  name: string;
  tagline?: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  fill: string;
  accent: string;
}

export interface MinimapRoad {
  id?: string;
  name?: string;
  kind?: string;
  axis?: 'x' | 'z';
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  width?: number;
  color?: string;
  /** Besondere Darstellung (z. B. 'tunnel' gestrichelt, 'mountain'). */
  style?: string;
}

export interface MinimapBeach {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  color: string;
}

export interface MinimapWater {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  color: string;
  beach?: MinimapBeach | null;
}

export interface MinimapPier {
  x: number;
  z0: number;
  z1: number;
  halfWidth: number;
}

export interface MinimapPoi {
  id?: string;
  name: string;
  kind?: string;
  x: number;
  z: number;
}

export interface MinimapBuilding {
  x: number;
  z: number;
  w: number;
  d: number;
  kind?: string;
}

export interface MinimapArea {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  kind?: string;
}

export interface MinimapData {
  world?: {
    size?: number;
    half?: number;
    minX?: number;
    minZ?: number;
    maxX?: number;
    maxZ?: number;
    waterlineZ?: number;
  };
  districts: readonly MinimapDistrict[];
  roads: readonly MinimapRoad[];
  water?: MinimapWater;
  piers?: readonly MinimapPier[];
  pois?: readonly MinimapPoi[];
  /** Optional: Gebäude-Blöcke für das vorgerenderte Stadtbild. */
  buildings?: readonly MinimapBuilding[];
  /** Optional: Grünflächen/Parks/Plätze. */
  areas?: readonly MinimapArea[];
  /** Optional: markante Wahrzeichen. */
  landmarks?: readonly { id: string; kind: string; x: number; z: number }[];
  /** Optional: Wasserflächen als Ellipsen (z. B. Kiefernsee). */
  waterBodies?: readonly { x: number; z: number; rx: number; rz: number; color?: string }[];
  colors?: {
    background?: string;
    poi?: Readonly<Record<string, string>>;
  };
}

/**
 * Übergabe an die Minimap:
 *   ui.setMinimapData(world.minimap)
 * oder `ui.setMinimapProvider(() => world?.minimap ?? null)`, solange die Welt lädt.
 * Ohne Daten zeichnet die Minimap einen Platzhalter.
 */
export type MinimapDataProvider = () => MinimapData | null;
