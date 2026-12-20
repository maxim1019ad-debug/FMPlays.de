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
import {
  LAND_MIN_X,
  RURAL_BUILDINGS,
  RURAL_LANDMARKS,
  RURAL_LAKE,
  RURAL_ROADS,
  nodePoint,
  ruralMinimapAreas,
} from '../rural/ruralPlan';
import {
  OUTSKIRTS_LANDMARKS,
  outskirtsMinimapAreas,
  outskirtsMinimapRoads,
} from '../outskirts/mountainPlan';
import { countrysideMinimapBuildings } from '../rural/countrysidePlan';
import { AIRPORT } from '../airport/airportPlan';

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
  /** Besondere Darstellung (Tunnel gestrichelt, Bergstraße, Schotterpiste). */
  style?: 'tunnel' | 'mountain' | 'track';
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
  kind: 'park' | 'beachPark' | 'forest' | 'plaza' | 'field' | 'meadow' | 'water' | 'beach' | 'mountain';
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
  /** Wasserflächen der Landregion (Kiefernsee) als Ellipsen. */
  waterBodies?: { x: number; z: number; rx: number; rz: number; color: string }[];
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
  rural: '#d9c8a3',
  track: '#a8906a',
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
  for (const b of RURAL_BUILDINGS) {
    if (b.kind === 'canopy') continue;
    buildings.push({ x: b.x, z: b.z, w: b.w, d: b.d, kind: `rural-${b.kind}` });
  }
  for (const b of countrysideMinimapBuildings()) buildings.push(b);
  for (const area of ruralMinimapAreas()) areas.push({ x0: area.x0, z0: area.z0, x1: area.x1, z1: area.z1, kind: area.kind });
  for (const area of outskirtsMinimapAreas()) areas.push({ ...area });
  const landmarks = [
    ...LANDMARKS.map((lm) => ({ id: lm.id, kind: lm.kind as string, x: lm.x, z: lm.z })),
    { id: 'ferris-wheel-strand', kind: 'ferris', x: 430, z: 672 },
    // Weihnachts-Update (v3.6): geschmückte Bäume auf Marktplatz und Dorfplatz.
    { id: 'weihnachtsbaum-altstadt', kind: 'tree', x: -41.5, z: -700.5 },
    { id: 'weihnachtsbaum-dorf', kind: 'tree', x: -1124, z: -482 },
    ...RURAL_LANDMARKS.map((lm) => ({ id: lm.id, kind: lm.kind, x: lm.x, z: lm.z })),
    ...OUTSKIRTS_LANDMARKS.map((lm) => ({ id: lm.id, kind: lm.kind, x: lm.x, z: lm.z })),
  ];
  // Landstraßen als Liniensegmente für die Karte.
  for (const road of RURAL_ROADS) {
    const kind = road.surface === 'asphalt' ? 'rural' : 'track';
    const color = ROAD_COLORS[kind];
    for (let i = 0; i < road.nodes.length - 1; i += 1) {
      const a = nodePoint(road.nodes[i]!);
      const b = nodePoint(road.nodes[i + 1]!);
      roads.push({
        id: `rural-${road.id}-${i}`,
        name: road.name,
        kind: kind as RoadKind,
        axis: Math.abs(b.x - a.x) >= Math.abs(b.z - a.z) ? 'x' : 'z',
        x0: a.x,
        z0: a.z,
        x1: b.x,
        z1: b.z,
        width: road.width,
        color,
      });
    }
  }

  // Berggebiet: Tunnel, Bergstraße und Schotterpiste für Minimap/Handy-Karte/Pause-Karte.
  for (const road of outskirtsMinimapRoads()) {
    roads.push({
      id: road.id,
      name: road.name,
      kind: road.kind,
      axis: Math.abs(road.x1 - road.x0) >= Math.abs(road.z1 - road.z0) ? 'x' : 'z',
      x0: road.x0,
      z0: road.z0,
      x1: road.x1,
      z1: road.z1,
      width: road.width,
      color: road.style === 'tunnel' ? '#ffd27a' : road.style === 'mountain' ? '#f0b95c' : ROAD_COLORS.track,
      style: road.style,
    });
  }

  // Regionalflughafen (ab v3.7): Zufahrt, Bahn, Gebäude und Fläche für Minimap/Pause-Karte.
  roads.push({
    id: 'airport-runway',
    name: 'Bahn 09/27',
    kind: 'rural',
    axis: 'x',
    x0: AIRPORT.runway.x0,
    z0: (AIRPORT.runway.z0 + AIRPORT.runway.z1) / 2,
    x1: AIRPORT.runway.x1,
    z1: (AIRPORT.runway.z0 + AIRPORT.runway.z1) / 2,
    width: 22,
    color: '#aab4be',
  });
  roads.push({
    id: 'airport-access',
    name: 'Flughafenzufahrt',
    kind: 'collector',
    axis: 'x',
    x0: AIRPORT.accessRoad.x0,
    z0: AIRPORT.accessRoad.z,
    x1: AIRPORT.accessRoad.x1,
    z1: AIRPORT.accessRoad.z,
    width: 10,
    color: ROAD_COLORS.collector,
  });
  areas.push({ x0: AIRPORT.minX, z0: AIRPORT.minZ, x1: AIRPORT.maxX, z1: AIRPORT.maxZ, kind: 'plaza' });
  buildings.push({ x: (AIRPORT.terminal.x0 + AIRPORT.terminal.x1) / 2, z: (AIRPORT.terminal.z0 + AIRPORT.terminal.z1) / 2, w: 60, d: 26, kind: 'airport-terminal' });
  buildings.push({ x: (AIRPORT.hangar.x0 + AIRPORT.hangar.x1) / 2, z: (AIRPORT.hangar.z0 + AIRPORT.hangar.z1) / 2, w: 70, d: 40, kind: 'airport-hangar' });
  buildings.push({ x: AIRPORT.tower.x, z: AIRPORT.tower.z, w: 8, d: 8, kind: 'airport-tower' });
  landmarks.push({ id: 'airport-tower', kind: 'airport', x: AIRPORT.tower.x, z: AIRPORT.tower.z });

  return {
    world: {
      size: WORLD_SIZE,
      half: WORLD_HALF,
      minX: LAND_MIN_X,
      minZ: -WORLD_HALF,
      maxX: AIRPORT.maxX,
      maxZ: WORLD_HALF,
      waterlineZ: WATERLINE_Z,
    },
    districts,
    roads,
    water: {
      x0: LAND_MIN_X,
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
    waterBodies: [{ x: RURAL_LAKE.x, z: RURAL_LAKE.z, rx: RURAL_LAKE.rx, rz: RURAL_LAKE.rz, color: '#2a7fae' }],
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
        airport: '#35d7ff',
        industry: '#ff8a3d',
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
