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

export interface GridCityHit {
  city: CityDef;
  distance: number;
}

/** Reine Karte von Europa: Raster, Länder, Städte und Umrechnung in Weltkoordinaten. */
export interface EuropeGrid {
  cols: number;
  rows: number;
  cellSize: number;
  landCellCount: number;
  countries: Record<CountryCode, CountryDef>;
  cities: CityDef[];
  cellAt(col: number, row: number): CellInfo;
  inBounds(x: number, z: number): boolean;
  isLandAt(x: number, z: number): boolean;
  heightAt(x: number, z: number): number;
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
  let landCellCount = 0;
  for (let row = 0; row < GRID_ROWS; row += 1) {
    const line = EUROPE_ROWS[row] ?? '';
    for (let col = 0; col < GRID_COLS; col += 1) {
      const raw = line[col] ?? SEA;
      const country = raw !== SEA ? countries[raw] : undefined;
      if (country) landCellCount += 1;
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

  return {
    cols: GRID_COLS,
    rows: GRID_ROWS,
    cellSize: CELL_SIZE,
    landCellCount,
    countries,
    cities: CITIES,
    cellAt,
    inBounds,
    isLandAt: (x, z) => cellAtWorld(x, z).code !== null,
    heightAt: (x, z) => cellAtWorld(x, z).height,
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
