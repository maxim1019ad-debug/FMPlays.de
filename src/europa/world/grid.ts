import {
  CELL_SIZE,
  CENTER_LAT,
  CENTER_LON,
  DEFAULT_LAND_HEIGHT,
  GRID_COLS,
  GRID_ROWS,
  WATER_LEVEL,
  WORLD_HALF_DEPTH,
  WORLD_HALF_WIDTH,
} from '../shared/constants.ts';
import type { CellInfo, CityDef, CountryCode, CountryDef, RegionInfo, Vec2 } from '../shared/types.ts';
import { CITIES, COUNTRIES, EUROPE_ROWS, SEA } from './europeGrid.ts';
import { buildSubTerrain, type SubTerrain } from './terrainField.ts';

export interface GridCityHit {
  city: CityDef;
  distance: number;
}

/** Reine Karte von Europa: Raster, Länder, Städte, Gelände und Umrechnung in Weltkoordinaten. */
export interface EuropeGrid {
  cols: number;
  rows: number;
  cellSize: number;
  landCellCount: number;
  countries: Record<CountryCode, CountryDef>;
  cities: CityDef[];
  /** Auflösung des Geländes: Unterzellen pro Rasterzelle. */
  resolution: number;
  subCols: number;
  subRows: number;
  /** Kantenlänge einer Unterzelle in Welt-Einheiten. */
  subSize: number;
  cellAt(col: number, row: number): CellInfo;
  inBounds(x: number, z: number): boolean;
  /**
   * Begehbar? Land und Wasser (schwimmbar) sind begehbar, nur außerhalb der
   * Karte ist gesperrt. Für die reine Landabfrage gibt es landAt().
   */
  isLandAt(x: number, z: number): boolean;
  /** Echtes Land (kein Wasser). */
  landAt(x: number, z: number): boolean;
  /** Oberkante des Geländes an dieser Stelle, Meer liegt auf Wasserhöhe. */
  heightAt(x: number, z: number): number;
  /** Geländeart der Unterzelle an dieser Stelle (BIOME-Wert). */
  biomeAt(x: number, z: number): number;
  /** Setzt die Feinheit des Geländes (1 = grob, 4 = fein). */
  setResolution(res: number): void;
  /** Unterzelle an Weltposition, oder null außerhalb der Karte. */
  subCellAt(x: number, z: number): { sc: number; sr: number } | null;
  /** Weltmitte einer Unterzelle. */
  subCenter(sc: number, sr: number): Vec2;
  /** Ländercode der Unterzelle oder null für Meer. */
  subCodeAt(sc: number, sr: number): CountryCode | null;
  /** Höhe einer Unterzelle. */
  subHeightAt(sc: number, sr: number): number;
  /** Geländeart einer Unterzelle. */
  subBiomeAt(sc: number, sr: number): number;
  /** Wasserstand in Rasterzellen: Abstand zum nächsten Land, 0..8. */
  waterDepthCells(): Float32Array;
  countryAt(x: number, z: number): CountryDef | null;
  cityDefsOf(country: CountryCode): CityDef[];
  nearestCity(x: number, z: number, maxDistance: number): GridCityHit | null;
  labelAnchor(country: CountryCode): Vec2 | null;
  lonLatToWorld(lon: number, lat: number): Vec2;
  worldToLonLat(x: number, z: number): { lon: number; lat: number };
  colRowToWorld(col: number, row: number): Vec2;
  worldToColRow(x: number, z: number): { col: number; row: number };
  regionAt(x: number, z: number, nearDistance?: number): RegionInfo;
}

const EMPTY_CELL: Omit<CellInfo, 'col' | 'row'> = { code: null, height: WATER_LEVEL };

export function createEuropeGrid(): EuropeGrid {
  const countries: Record<CountryCode, CountryDef> = {};
  for (const country of COUNTRIES) countries[country.code] = country;

  const cells: CellInfo[] = [];
  const cellCodes: Array<CountryCode | null> = [];
  let landCellCount = 0;
  for (let row = 0; row < GRID_ROWS; row += 1) {
    const line = EUROPE_ROWS[row] ?? '';
    for (let col = 0; col < GRID_COLS; col += 1) {
      const raw = line[col] ?? SEA;
      const country = raw !== SEA ? countries[raw] : undefined;
      if (country) landCellCount += 1;
      cellCodes.push(country ? country.code : null);
      cells.push({
        col,
        row,
        code: country ? country.code : null,
        height: country ? country.height : WATER_LEVEL,
      });
    }
  }

  const cellIndex = (col: number, row: number) => row * GRID_COLS + col;
  const worldOfCity = (city: CityDef): Vec2 => lonLatToWorld(city.lon, city.lat);
  const cityWorld = new Map<CityDef, Vec2>(CITIES.map((city) => [city, worldOfCity(city)]));

  // Mittelpunkt je Land für die Beschriftung (Durchschnitt aller Zellen).
  const sums = new Map<CountryCode, { x: number; z: number; n: number }>();
  for (let row = 0; row < GRID_ROWS; row += 1) {
    for (let col = 0; col < GRID_COLS; col += 1) {
      const cell = cells[cellIndex(col, row)]!;
      if (!cell.code) continue;
      const p = colRowToWorld(col, row);
      const sum = sums.get(cell.code) ?? { x: 0, z: 0, n: 0 };
      sum.x += p.x;
      sum.z += p.z;
      sum.n += 1;
      sums.set(cell.code, sum);
    }
  }

  function colRowToWorld(col: number, row: number): Vec2 {
    return {
      x: (col + 0.5) * CELL_SIZE - WORLD_HALF_WIDTH,
      z: (row + 0.5) * CELL_SIZE - WORLD_HALF_DEPTH,
    };
  }

  function worldToColRow(x: number, z: number): { col: number; row: number } {
    return {
      col: Math.floor((x + WORLD_HALF_WIDTH) / CELL_SIZE),
      row: Math.floor((z + WORLD_HALF_DEPTH) / CELL_SIZE),
    };
  }

  function lonLatToWorld(lon: number, lat: number): Vec2 {
    return {
      x: (lon - CENTER_LON) * CELL_SIZE,
      z: (CENTER_LAT - lat) * CELL_SIZE,
    };
  }

  function worldToLonLat(x: number, z: number): { lon: number; lat: number } {
    return {
      lon: x / CELL_SIZE + CENTER_LON,
      lat: CENTER_LAT - z / CELL_SIZE,
    };
  }

  function inBounds(x: number, z: number): boolean {
    return (
      x >= -WORLD_HALF_WIDTH &&
      x < WORLD_HALF_WIDTH &&
      z >= -WORLD_HALF_DEPTH &&
      z < WORLD_HALF_DEPTH
    );
  }

  function cellAt(col: number, row: number): CellInfo {
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) {
      return { col, row, ...EMPTY_CELL };
    }
    return cells[cellIndex(col, row)]!;
  }

  function cellAtWorld(x: number, z: number): CellInfo {
    if (!inBounds(x, z)) return { col: -1, row: -1, ...EMPTY_CELL };
    const { col, row } = worldToColRow(x, z);
    return cells[cellIndex(col, row)]!;
  }

  // Feines Geländenetz, das mit der Qualitätsstufe neu gebaut wird.
  let sub: SubTerrain = buildSubTerrain(cellCodes, GRID_COLS, GRID_ROWS, 2);

  function setResolution(res: number): void {
    const next = Math.max(1, Math.min(6, Math.round(res)));
    if (next === sub.res) return;
    sub = buildSubTerrain(cellCodes, GRID_COLS, GRID_ROWS, next);
  }

  function subCellAt(x: number, z: number): { sc: number; sr: number } | null {
    if (!inBounds(x, z)) return null;
    const size = CELL_SIZE / sub.res;
    const sc = Math.min(sub.subCols - 1, Math.max(0, Math.floor((x + WORLD_HALF_WIDTH) / size)));
    const sr = Math.min(sub.subRows - 1, Math.max(0, Math.floor((z + WORLD_HALF_DEPTH) / size)));
    return { sc, sr };
  }

  function subCenter(sc: number, sr: number): Vec2 {
    const size = CELL_SIZE / sub.res;
    return {
      x: (sc + 0.5) * size - WORLD_HALF_WIDTH,
      z: (sr + 0.5) * size - WORLD_HALF_DEPTH,
    };
  }

  const subIndex = (sc: number, sr: number) => sr * sub.subCols + sc;

  function subCodeAt(sc: number, sr: number): CountryCode | null {
    if (sc < 0 || sc >= sub.subCols || sr < 0 || sr >= sub.subRows) return null;
    return sub.codes[subIndex(sc, sr)] ?? null;
  }

  function subHeightAt(sc: number, sr: number): number {
    if (sc < 0 || sc >= sub.subCols || sr < 0 || sr >= sub.subRows) return WATER_LEVEL;
    return sub.heights[subIndex(sc, sr)]!;
  }

  function subBiomeAt(sc: number, sr: number): number {
    if (sc < 0 || sc >= sub.subCols || sr < 0 || sr >= sub.subRows) return 3;
    return sub.biomes[subIndex(sc, sr)]!;
  }

  function heightAt(x: number, z: number): number {
    const spot = subCellAt(x, z);
    if (!spot) return WATER_LEVEL;
    return sub.heights[subIndex(spot.sc, spot.sr)]!;
  }

  function biomeAt(x: number, z: number): number {
    const spot = subCellAt(x, z);
    if (!spot) return 3;
    return sub.biomes[subIndex(spot.sc, spot.sr)]!;
  }

  // Tiefe des Wassers als Abstand zum Land in Rasterzellen (für die Wasserfarbe).
  let depthCache: Float32Array | null = null;
  function waterDepthCells(): Float32Array {
    if (depthCache) return depthCache;
    const depth = new Float32Array(GRID_COLS * GRID_ROWS);
    for (let i = 0; i < depth.length; i += 1) {
      depth[i] = cellCodes[i] ? 1 : 0;
    }
    // Landzellen sind Start der Suche nach außen.
    let head = 0;
    const order: number[] = [];
    for (let i = 0; i < depth.length; i += 1) if (cellCodes[i]) order.push(i);
    while (head < order.length) {
      const idx = order[head]!;
      head += 1;
      const col = idx % GRID_COLS;
      const row = Math.floor(idx / GRID_COLS);
      const next = depth[idx]!;
      const neighbors: Array<[number, number]> = [
        [col + 1, row],
        [col - 1, row],
        [col, row + 1],
        [col, row - 1],
      ];
      for (const [nc, nr] of neighbors) {
        if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
        const ni = cellIndex(nc, nr);
        if (cellCodes[ni]) continue;
        if (depth[ni] === 0) {
          depth[ni] = Math.min(9, next + 1);
          order.push(ni);
        }
      }
    }
    for (let i = 0; i < depth.length; i += 1) {
      if (!cellCodes[i]) depth[i] = Math.max(1, depth[i]!);
    }
    depthCache = depth;
    return depth;
  }

  return {
    cols: GRID_COLS,
    rows: GRID_ROWS,
    cellSize: CELL_SIZE,
    landCellCount,
    countries,
    cities: CITIES,
    get resolution() {
      return sub.res;
    },
    get subCols() {
      return sub.subCols;
    },
    get subRows() {
      return sub.subRows;
    },
    get subSize() {
      return CELL_SIZE / sub.res;
    },
    cellAt,
    inBounds,
    isLandAt: (x, z) => inBounds(x, z),
    landAt: (x, z) => cellAtWorld(x, z).code !== null,
    heightAt,
    biomeAt,
    setResolution,
    subCellAt,
    subCenter,
    subCodeAt,
    subHeightAt,
    subBiomeAt,
    waterDepthCells,
    countryAt: (x, z) => {
      const code = cellAtWorld(x, z).code;
      return code ? countries[code] ?? null : null;
    },
    cityDefsOf: (country) => CITIES.filter((city) => city.country === country),
    nearestCity: (x, z, maxDistance) => {
      let best: GridCityHit | null = null;
      for (const city of CITIES) {
        const p = cityWorld.get(city)!;
        const distance = Math.hypot(p.x - x, p.z - z);
        if (distance <= maxDistance && (!best || distance < best.distance)) {
          best = { city, distance };
        }
      }
      return best;
    },
    labelAnchor: (country) => {
      const sum = sums.get(country);
      if (!sum || sum.n === 0) return null;
      return { x: sum.x / sum.n, z: sum.z / sum.n };
    },
    lonLatToWorld,
    worldToLonLat,
    colRowToWorld,
    worldToColRow,
    regionAt: (x, z, nearDistance = 4.5) => {
      const country = cellAtWorld(x, z).code;
      const anchorCountry = country ? countries[country] : null;
      const hits = CITIES.map((city) => {
        const p = cityWorld.get(city)!;
        return { city, distance: Math.hypot(p.x - x, p.z - z) };
      }).sort((a, b) => a.distance - b.distance);
      const closest = hits[0];
      const inCity = closest && closest.distance <= 1.4 ? closest.city.name : null;
      const nearCity = closest && closest.distance <= nearDistance ? closest.city.name : null;
      return {
        countryName: anchorCountry?.name ?? 'Meer',
        cityName: inCity,
        nearCityName: inCity ? null : nearCity,
      };
    },
  };
}

/** Standardhöhe für Ländercode (Fallback, falls ein Land fehlt). */
export function countryHeight(grid: EuropeGrid, code: CountryCode): number {
  return grid.countries[code]?.height ?? DEFAULT_LAND_HEIGHT;
}
