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

/** Ein Gebirge als weicher, niedriger Hügel in Grad (Länge/Breite) mit Gipfelhöhe in Welteinheiten. */
interface MountainRange {
  lon: number;
  lat: number;
  rx: number;
  ry: number;
  peak: number;
}

/**
 * Echte Gebirge Europas, v0.7 absichtlich niedrig und breit, damit man
 * überall hochlaufen kann. Nur hier entsteht Fels und Schnee.
 */
const MOUNTAINS: MountainRange[] = [
  { lon: 10.0, lat: 46.5, rx: 5.6, ry: 1.2, peak: 1.1 }, // Alpen
  { lon: 7.4, lat: 46.0, rx: 1.8, ry: 0.8, peak: 0.85 }, // Westalpen
  { lon: 13.2, lat: 47.0, rx: 2.4, ry: 0.7, peak: 0.7 }, // Ostalpen
  { lon: -0.3, lat: 42.8, rx: 3.2, ry: 0.7, peak: 0.7 }, // Pyrenäen
  { lon: 8.6, lat: 62.5, rx: 2.6, ry: 5.2, peak: 0.8 }, // Skanden
  { lon: 6.4, lat: 60.3, rx: 1.8, ry: 1.6, peak: 0.5 }, // Süd-Norwegen
  { lon: 24.0, lat: 47.4, rx: 3.8, ry: 1.2, peak: 0.75 }, // Karpaten
  { lon: 24.8, lat: 45.6, rx: 2.2, ry: 0.9, peak: 0.55 }, // Südkarpaten
  { lon: -4.5, lat: 57.0, rx: 1.4, ry: 1.1, peak: 0.45 }, // Highlands
  { lon: 12.9, lat: 43.0, rx: 1.0, ry: 2.8, peak: 0.55 }, // Apennin
  { lon: 17.6, lat: 43.8, rx: 2.6, ry: 0.9, peak: 0.5 }, // Dinariden
  { lon: 24.8, lat: 42.8, rx: 1.8, ry: 0.7, peak: 0.45 }, // Balkan
  { lon: -4.4, lat: 43.0, rx: 2.2, ry: 0.5, peak: 0.45 }, // Kantabrien
  { lon: -3.6, lat: 40.6, rx: 3.0, ry: 1.5, peak: 0.3 }, // Meseta
  { lon: 2.9, lat: 45.0, rx: 1.7, ry: 1.4, peak: 0.35 }, // Zentralmassiv
  { lon: 35.0, lat: 39.2, rx: 4.8, ry: 1.2, peak: 0.55 }, // Anatolien
  { lon: 43.4, lat: 42.9, rx: 1.6, ry: 0.9, peak: 0.75 }, // Kaukasus
];

/**
 * Radius der Grenzlinie in Unterzellen: je ein Block auf jeder Seite der
 * Grenze, also immer 2 Blöcke breit, auf jeder Grafikstufe (auch niedrig).
 * Auf niedriger Stufe sind das 2 Blöcke à 2 Welteinheiten, das ist schön dick.
 */
export function borderBandRadius(subSize: number): number {
  void subSize;
  return 1;
}

/** Fels und Schnee gibt es nur dort, wo ein echtes Gebirge steht. */
const ROCK_THRESHOLD = 0.62;
const SNOW_THRESHOLD = 0.98;

/** Grundhöhe des flachen Landes über dem Wasser. */
const BASE_LAND = 0.36;
/** Höhe des Sandstrands direkt am Meer. */
const BEACH_HEIGHT = 0.3;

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

/**
 * Sanfte Geländehöhe an einem Ort auf Land: flache Ebenen, weiche Hügel
 * und nur in echten Gebirgen etwas höhere, breite Berge.
 */
export function rawLandHeight(x: number, z: number): number {
  const { lon, lat } = worldXZToLonLat(x, z);
  const mountain = mountainHeight(lon, lat);
  const hills = fbm(x * 0.09 + 31.7, z * 0.09 - 12.3);
  return BASE_LAND + hills * 0.14 + mountain;
}

/**
 * Baut das feine Höhenraster für alle Unterzellen. Jede Rasterzelle wird in
 * res × res Unterzellen geteilt. Meer liegt auf Wasserhöhe, Küstenzellen
 * bekommen einen flachen Sandstrand mit weichem Übergang ins Land. Höhen
 * werden geglättet, damit keine steilen Klötze entstehen.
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

  const seaAt = (sc: number, sr: number): boolean => {
    if (sc < 0 || sc >= subCols || sr < 0 || sr >= subRows) return true;
    return cellCodes[Math.floor(sr / res) * cols + Math.floor(sc / res)] == null;
  };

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
      const x = ((sc + 0.5) / res) * CELL_SIZE - (cols * CELL_SIZE) / 2;
      const z = ((sr + 0.5) / res) * CELL_SIZE - (rows * CELL_SIZE) / 2;
      heights[index] = rawLandHeight(x, z);
    }
  }

  // Höhen glätten (nur Land), damit benachbarte Blöcke weich ineinander laufen.
  for (let pass = 0; pass < 2; pass += 1) {
    const copy = heights.slice();
    for (let sr = 0; sr < subRows; sr += 1) {
      for (let sc = 0; sc < subCols; sc += 1) {
        const index = sr * subCols + sc;
        if (!codes[index]) continue;
        let sum = copy[index]! * 2;
        let n = 2;
        for (let dr = -1; dr <= 1; dr += 1) {
          for (let dc = -1; dc <= 1; dc += 1) {
            if (dc === 0 && dr === 0) continue;
            const nc = sc + dc;
            const nr = sr + dr;
            if (nc < 0 || nc >= subCols || nr < 0 || nr >= subRows) continue;
            const ni = nr * subCols + nc;
            if (!codes[ni]) continue;
            sum += copy[ni]!;
            n += 1;
          }
        }
        heights[index] = sum / n;
      }
    }
  }

  // Abstand jeder Land-Unterzelle zum Meer in Unterzellen (BFS über Land).
  const seaDistance = new Int32Array(subCols * subRows).fill(-1);
  const queue: number[] = [];
  for (let sr = 0; sr < subRows; sr += 1) {
    for (let sc = 0; sc < subCols; sc += 1) {
      const index = sr * subCols + sc;
      if (!codes[index]) continue;
      if (seaAt(sc - 1, sr) || seaAt(sc + 1, sr) || seaAt(sc, sr - 1) || seaAt(sc, sr + 1)) {
        seaDistance[index] = 1;
        queue.push(index);
      }
    }
  }
  for (let head = 0; head < queue.length; head += 1) {
    const idx = queue[head]!;
    const sc = idx % subCols;
    const sr = Math.floor(idx / subCols);
    const next = seaDistance[idx]! + 1;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nc = sc + dc;
      const nr = sr + dr;
      if (nc < 0 || nc >= subCols || nr < 0 || nr >= subRows) continue;
      const ni = nr * subCols + nc;
      if (!codes[ni] || seaDistance[ni] !== -1) continue;
      seaDistance[ni] = next;
      queue.push(ni);
    }
  }

  // Küsten glätten und Geländearten bestimmen.
  for (let sr = 0; sr < subRows; sr += 1) {
    for (let sc = 0; sc < subCols; sc += 1) {
      const index = sr * subCols + sc;
      const code = codes[index];
      if (!code) continue;
      const x = ((sc + 0.5) / res) * CELL_SIZE - (cols * CELL_SIZE) / 2;
      const z = ((sr + 0.5) / res) * CELL_SIZE - (rows * CELL_SIZE) / 2;
      const { lon, lat } = worldXZToLonLat(x, z);
      const mountain = mountainHeight(lon, lat);

      const dist = Math.max(1, seaDistance[index] ?? 1);
      const coast = dist === 1;
      let height = heights[index]!;
      // Weicher Übergang vom Strand ins Landesinnere: pro Unterzelle höchstens 0.16 hoch.
      const coastCap = BEACH_HEIGHT + (dist - 1) * 0.16;
      if (height > coastCap) height = coastCap;
      if (coast) height = BEACH_HEIGHT + valueNoise(x * 1.7 + 3.3, z * 1.7 + 8.1) * 0.03;

      let biome: BiomeId = BIOME.plain;
      if (coast) {
        biome = mountain < 0.5 ? BIOME.beach : mountain > ROCK_THRESHOLD ? BIOME.rock : BIOME.hill;
      } else if (mountain > SNOW_THRESHOLD) biome = BIOME.snow;
      else if (mountain > ROCK_THRESHOLD) biome = BIOME.rock;
      else if (height > 0.52) biome = BIOME.hill;
      else biome = forestOrPlain(x, z);
      heights[index] = Math.max(WATER_LEVEL + 0.12, Math.min(1.9, height));
      biomes[index] = biome;
    }
  }

  return { res, subCols, subRows, heights, biomes, codes };
}

function forestOrPlain(x: number, z: number): BiomeId {
  const forest = fbm(x * 0.21 + 11.4, z * 0.21 - 6.8);
  return forest > 0.56 ? BIOME.forest : BIOME.plain;
}
