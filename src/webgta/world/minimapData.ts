import {
  DISTRICTS,
  DISTRICT_IDS,
  LANDMARKS,
  PIERS,
  POIS,
  ROADS,
  STUNT_RAMPS,
  WATERLINE_Z,
  WORLD_HALF,
  WORLD_SIZE,
  districtAt,
  getBlockPlan,
  type PoiKind,
  type PointOfInterest,
  type RoadKind,
} from './cityPlan';

export type { PoiKind, PointOfInterest };

/**
 * Aufbereitete Minimap-Daten für den HUD-Chat:
 * - Strassenverlauf (Linien mit Breite, Klasse und Namen)
 * - Distrikt-Flächen und -Farben
 * - Wasser, Stege, Rampen
 * - Wichtige Orte (POIs) mit Namen, Art und Distrikt
 * Alles in Weltkoordinaten (Meter), Ursprung in der Mitte, X = Ost, Z = Süd.
 */

export interface MinimapRoad {
  id: string;
  name: string;
  kind: RoadKind;
  axis: 'x' | 'z';
  /** Linie von (x0,z0) nach (x1,z1). */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Fahrbahnbreite in Metern. */
  width: number;
  /** Farbe für die Karte (Hex). */
  color: string;
}

export interface MinimapDistrict {
  id: string;
  name: string;
  tagline: string;
  /** Rechteck in Weltkoordinaten. */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Flächenfarbe und Akzentfarbe (Hex). */
  fill: string;
  accent: string;
}

export interface MinimapWater {
  /** Wasserfläche südlich der Wasserlinie. */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  color: string;
  /** Sandstrand-Band (nur Ostseite). */
  beach: { x0: number; z0: number; x1: number; z1: number; color: string } | null;
}

export interface MinimapBuilding {
  x: number;
  z: number;
  w: number;
  d: number;
  /** Gebäudetyp (z. B. skyscraper-a, house-b, container). */
  kind: string;
}

export interface MinimapArea {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  kind: 'park' | 'beachPark' | 'forest' | 'plaza';
}

export interface MinimapData {
  world: { size: number; half: number; minX: number; minZ: number; maxX: number; maxZ: number; waterlineZ: number };
  districts: MinimapDistrict[];
  roads: MinimapRoad[];
  water: MinimapWater;
  piers: { x: number; z0: number; z1: number; halfWidth: number }[];
  ramps: { id: string; x: number; z: number; yaw: number; length: number; width: number }[];
  pois: PointOfInterest[];
  /** Gebäude-Blöcke für das vorgerenderte Stadtbild der Minimap. */
  buildings: MinimapBuilding[];
  /** Grünflächen/Parks/Plätze für das vorgerenderte Stadtbild. */
  areas: MinimapArea[];
  /** Markante Wahrzeichen (Kräne, Leuchtturm, Rettungstürme, Riesenrad). */
  landmarks: { id: string; kind: string; x: number; z: number }[];
  colors: {
    background: string;
    roadRing: string;
    roadArterial: string;
    roadCollector: string;
    water: string;
    sand: string;
    poi: Record<PoiKind, string>;
  };
  /** Farbe des Distrikts an einer Weltposition (für Spieler-/Fahrzeug-Marker). */
  districtAt(x: number, z: number): MinimapDistrict;
  /** Nächster POI zu einer Position (innerhalb maxDistance). */
  nearestPoi(x: number, z: number, maxDistance?: number): PointOfInterest | null;
}

const ROAD_COLORS: Record<RoadKind, string> = {
  ring: '#f2b13c',
  arterial: '#e8e6dd',
  collector: '#9aa3ad',
};

export function buildMinimapData(): MinimapData {
  const districts: MinimapDistrict[] = DISTRICT_IDS.map((id) => {
    const def = DISTRICTS[id];
    return {
      id,
      name: def.name,
      tagline: def.tagline,
      x0: def.bounds.x0,
      z0: def.bounds.z0,
      x1: def.bounds.x1,
      z1: def.bounds.z1,
      fill: def.mapFill,
      accent: def.accent,
    };
  });
  const districtById = new Map(districts.map((d) => [d.id, d]));

  const roads: MinimapRoad[] = ROADS.map((road) => {
    const horizontal = road.axis === 'x';
    return {
      id: road.id,
      name: road.name,
      kind: road.kind,
      axis: road.axis,
      x0: horizontal ? road.from : road.coord,
      z0: horizontal ? road.coord : road.from,
      x1: horizontal ? road.to : road.coord,
      z1: horizontal ? road.coord : road.to,
      width: road.width,
      color: ROAD_COLORS[road.kind],
    };
  });

  // Gebäude, Container und Grünflächen aus den Blockplänen (einmalig, deterministisch).
  const buildings: MinimapBuilding[] = [];
  const areas: MinimapArea[] = [];
  for (let bx = 0; bx < 20; bx += 1) {
    for (let bz = 0; bz < 20; bz += 1) {
      const plan = getBlockPlan(bx, bz);
      for (const b of plan.buildings) buildings.push({ x: b.x, z: b.z, w: b.w, d: b.d, kind: b.key });
      for (const c of plan.containers) buildings.push({ x: c.x, z: c.z, w: 6.1, d: 2.5, kind: 'container' });
      if (plan.kind === 'park' || plan.kind === 'beachPark' || plan.kind === 'forest' || plan.kind === 'plaza' || plan.kind === 'parkPond' || plan.kind === 'market') {
        const areaKind = plan.kind === 'parkPond' ? 'park' : plan.kind === 'market' ? 'plaza' : plan.kind;
        areas.push({ x0: plan.lot.x0, z0: plan.lot.z0, x1: plan.lot.x1, z1: plan.lot.z1, kind: areaKind });
      }
    }
  }
  const landmarks = [
    ...LANDMARKS.map((lm) => ({ id: lm.id, kind: lm.kind as string, x: lm.x, z: lm.z })),
    { id: 'ferris-wheel-strand', kind: 'ferris', x: 430, z: 672 },
  ];

  return {
    world: {
      size: WORLD_SIZE,
      half: WORLD_HALF,
      minX: -WORLD_HALF,
      minZ: -WORLD_HALF,
      maxX: WORLD_HALF,
      maxZ: WORLD_HALF,
      waterlineZ: WATERLINE_Z,
    },
    districts,
    roads,
    water: {
      x0: -WORLD_HALF,
      z0: WATERLINE_Z,
      x1: WORLD_HALF,
      z1: 790,
      color: '#174c63',
      beach: { x0: 0, z0: 660, x1: WORLD_HALF, z1: WATERLINE_Z, color: '#d9c58f' },
    },
    piers: PIERS.map((p) => ({ ...p })),
    ramps: STUNT_RAMPS.map((r) => ({ id: r.id, x: r.x, z: r.z, yaw: r.yaw, length: r.length, width: r.width })),
    pois: POIS.map((p) => ({ ...p })),
    buildings,
    areas,
    landmarks,
    colors: {
      background: '#0d1520',
      roadRing: ROAD_COLORS.ring,
      roadArterial: ROAD_COLORS.arterial,
      roadCollector: ROAD_COLORS.collector,
      water: '#174c63',
      sand: '#d9c58f',
      poi: {
        center: '#ffffff',
        hospital: '#ff5d6c',
        police: '#4f8cff',
        rescue: '#ff9b3d',
        park: '#6fd36f',
        beach: '#2ee6c5',
        harbor: '#ffb347',
        landmark: '#ffd27a',
        stunt: '#ff5fd2',
        market: '#ffb86b',
        fun: '#ff6fd0',
      },
    },
    districtAt(x: number, z: number): MinimapDistrict {
      return districtById.get(districtAt(x, z))!;
    },
    nearestPoi(x: number, z: number, maxDistance = Infinity): PointOfInterest | null {
      let best: PointOfInterest | null = null;
      let bestDist = maxDistance;
      for (const poi of POIS) {
        const d = Math.hypot(poi.x - x, poi.z - z);
        if (d <= bestDist) {
          bestDist = d;
          best = poi;
        }
      }
      return best;
    },
  };
}

let cached: MinimapData | null = null;

/** Liefert die (einmalig gebauten) Minimap-Daten. */
export function getMinimapData(): MinimapData {
  if (!cached) cached = buildMinimapData();
  return cached;
}
