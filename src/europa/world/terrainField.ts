import { CELL_SIZE, CENTER_LAT, CENTER_LON, GRID_COLS, GRID_ROWS, WATER_LEVEL } from '../shared/constants.ts';

/** Geländearten für die Farbgebung. */
export const BIOME = {
  plain: 0,
  hill: 1,
  forest: 2,
  beach: 3,
  rock: 4,
  snow: 5,
} as const;

export type BiomeId = (typeof BIOME)[keyof typeof BIOME];

export interface SubTerrain {
  /** Unterzellen pro Rasterzelle. */
  res: number;
  /** Breite und Höhe in Unterzellen. */
  subCols: number;
  subRows: number;
  /** Oberkante des Geländes je Unterzelle (Welt-Einheiten). Meer = Wasserhöhe. */
  heights: Float32Array;
  /** Geländeart je Unterzelle. */
  biomes: Uint8Array;
  /** Ländercode je Unterzelle oder null für Meer. */
  codes: Array<string | null>;
}

/** Ein Gebirge als weicher Hügel in Grad (Länge/Breite) mit Gipfelhöhe in Welteinheiten. */
interface MountainRange {
  lon: number;
  lat: number;
  rx: number;
  ry: number;
  peak: number;
}

const MOUNTAINS: MountainRange[] = [
  { lon: 10.0, lat: 46.55, rx: 5.4, ry: 1.25, peak: 3.9 }, // Alpen
  { lon: 7.4, lat: 46.2, rx: 1.6, ry: 0.8, peak: 2.2 }, // Westalpen
  { lon: 13.2, lat: 47.1, rx: 2.2, ry: 0.7, peak: 2.0 }, // Ostalpen
  { lon: -0.3, lat: 42.8, rx: 3.0, ry: 0.75, peak: 2.1 }, // Pyrenäen
  { lon: 8.6, lat: 62.3, rx: 2.4, ry: 5.4, peak: 2.5 }, // Skanden
  { lon: 6.4, lat: 60.3, rx: 1.8, ry: 1.6, peak: 1.7 }, // Süd-Norwegen
  { lon: -4.4, lat: 43.0, rx: 2.4, ry: 0.5, peak: 1.3 }, // Kantabrien
  { lon: -3.6, lat: 40.6, rx: 3.0, ry: 1.6, peak: 0.9 }, // Meseta
  { lon: -0.6, lat: 37.2, rx: 1.8, ry: 0.9, peak: 1.0 }, // Andalusien
  { lon: 12.9, lat: 43.0, rx: 1.1, ry: 2.9, peak: 1.9 }, // Apennin
  { lon: 24.0, lat: 47.4, rx: 3.8, ry: 1.3, peak: 2.4 }, // Karpaten
  { lon: 24.8, lat: 45.6, rx: 2.2, ry: 1.0, peak: 1.9 }, // Südkarpaten
  { lon: 17.6, lat: 43.8, rx: 2.6, ry: 0.9, peak: 1.8 }, // Dinariden
  { lon: 24.8, lat: 42.8, rx: 1.8, ry: 0.7, peak: 1.7 }, // Balkan
  { lon: 34.0, lat: 39.2, rx: 5.2, ry: 1.4, peak: 2.1 }, // Anatolien
  { lon: 43.4, lat: 42.9, rx: 1.6, ry: 0.9, peak: 2.6 }, // Kaukasus
  { lon: -4.5, lat: 57.0, rx: 1.4, ry: 1.1, peak: 1.1 }, // Highlands
  { lon: -3.6, lat: 53.1, rx: 0.8, ry: 0.8, peak: 0.7 }, // Wales
  { lon: 2.9, lat: 45.0, rx: 1.7, ry: 1.5, peak: 0.9 }, // Zentralmassiv
  { lon: 44.0, lat: 60.0, rx: 1.0, ry: 6.0, peak: 1.0 }, // Ural
  { lon: 14.7, lat: 37.7, rx: 0.8, ry: 0.6, peak: 0.9 }, // Ätna
  { lon: 24.0, lat: 35.3, rx: 1.6, ry: 0.4, peak: 0.9 }, // Kreta
];

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Weiches Wert-Rauschen 0..1 an Weltkoordinaten. */
export function valueNoise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const tx = smooth(x - xi);
  const tz = smooth(z - zi);
  const a = hash2(xi, zi);
  const b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1);
  const d = hash2(xi + 1, zi + 1);
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}

/** Mehrere Rauschschichten 0..1. */
export function fbm(x: number, z: number): number {
  return valueNoise(x, z) * 0.6 + valueNoise(x * 2.1 + 7.3, z * 2.1 - 4.1) * 0.28 + valueNoise(x * 4.3 - 2.7, z * 4.3 + 9.4) * 0.12;
}

export function lonLatToWorldXZ(lon: number, lat: number): { x: number; z: number } {
  return { x: (lon - CENTER_LON) * CELL_SIZE, z: (CENTER_LAT - lat) * CELL_SIZE };
}

export function worldXZToLonLat(x: number, z: number): { lon: number; lat: number } {
  return { lon: x / CELL_SIZE + CENTER_LON, lat: CENTER_LAT - z / CELL_SIZE };
}

/** Höhe der Gebirge an einem Ort (0 = kein Gebirge). */
export function mountainHeight(lon: number, lat: number): number {
  let best = 0;
  for (const range of MOUNTAINS) {
    const dx = (lon - range.lon) / range.rx;
    const dy = (lat - range.lat) / range.ry;
    const g = Math.exp(-(dx * dx + dy * dy));
    const value = g * range.peak;
    if (value > best) best = value;
  }
  return best;
}

/** Geländehöhe an einem Ort auf Land (ohne Küstenabflachung). */
export function rawLandHeight(x: number, z: number): number {
  const { lon, lat } = worldXZToLonLat(x, z);
  const mountain = mountainHeight(lon, lat);
  const hills = fbm(x * 0.13 + 31.7, z * 0.13 - 12.3);
  const ridge = valueNoise(x * 0.29 + 5.1, z * 0.29 + 8.9);
  const ridgeBoost = ridge > 0.62 ? (ridge - 0.62) * 1.5 : 0;
  // Unter Grundhöhe anheben, damit Berge auch am Rand weich auslaufen.
  const lifted = Math.sqrt(Math.max(0, mountain) / 3.9) * 3.9;
  return 0.58 + hills * 0.52 + ridgeBoost + lifted;
}

/**
 * Baut das feine Höhenraster für alle Unterzellen. Jede Rasterzelle wird in
 * res × res Unterzellen geteilt. Meer liegt auf Wasserhöhe, Küstenzellen
 * bekommen einen flachen Sandstreifen, hohe Lagen Fels und Schnee.
 */
export function buildSubTerrain(
  cellCodes: Array<string | null>,
  cols: number = GRID_COLS,
  rows: number = GRID_ROWS,
  res: number,
): SubTerrain {
  const subCols = cols * res;
  const subRows = rows * res;
  const heights = new Float32Array(subCols * subRows);
  const biomes = new Uint8Array(subCols * subRows);
  const codes: Array<string | null> = new Array(subCols * subRows).fill(null);

  for (let sr = 0; sr < subRows; sr += 1) {
    const row = Math.floor(sr / res);
    for (let sc = 0; sc < subCols; sc += 1) {
      const col = Math.floor(sc / res);
      const index = sr * subCols + sc;
      const code = cellCodes[row * cols + col] ?? null;
      codes[index] = code;
      if (!code) {
        heights[index] = WATER_LEVEL;
        biomes[index] = BIOME.beach;
        continue;
      }
      // Weltmitte der Unterzelle.
      const x = ((sc + 0.5) / res) * CELL_SIZE - (cols * CELL_SIZE) / 2;
      const z = ((sr + 0.5) / res) * CELL_SIZE - (rows * CELL_SIZE) / 2;
      const { lon, lat } = worldXZToLonLat(x, z);
      const mountain = mountainHeight(lon, lat);
      let height = rawLandHeight(x, z);

      // Küste: Nachbar-Unterzelle (4 Richtungen) im Meer?
      let coastal = false;
      if (sc === 0 || codes[index] === null) coastal = false;
      const seaAt = (nc: number, nr: number): boolean => {
        if (nc < 0 || nc >= subCols || nr < 0 || nr >= subRows) return true;
        return cellCodes[Math.floor(nr / res) * cols + Math.floor(nc / res)] == null;
      };
      if (seaAt(sc - 1, sr) || seaAt(sc + 1, sr) || seaAt(sc, sr - 1) || seaAt(sc, sr + 1)) coastal = true;

      let biome: BiomeId = BIOME.plain;
      if (coastal && mountain < 1.05) {
        height = 0.42 + valueNoise(x * 1.7 + 3.3, z * 1.7 + 8.1) * 0.06;
        biome = BIOME.beach;
      } else if (height > 3.45) {
        biome = BIOME.snow;
      } else if (mountain > 1.05 || height > 2.35) {
        biome = BIOME.rock;
      } else if (height > 1.28) {
        biome = BIOME.hill;
      } else {
        const forest = fbm(x * 0.21 + 11.4, z * 0.21 - 6.8);
        biome = forest > 0.55 ? BIOME.forest : BIOME.plain;
      }
      if (height < 0.3) height = 0.3;
      heights[index] = height;
      biomes[index] = biome;
    }
  }

  return { res, subCols, subRows, heights, biomes, codes };
}
