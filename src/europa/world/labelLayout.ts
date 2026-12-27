import type { CountryCode, Vec2, Vec3 } from '../shared/types.ts';
import type { EuropeGrid } from './grid.ts';

export type LabelKind = 'country' | 'capital' | 'city';

/** Canvas-Schriftgröße und Schriftschnitt je Beschriftungsart. */
export const LABEL_FONT_PX: Record<LabelKind, number> = { country: 72, capital: 56, city: 56 };
export const LABEL_WEIGHT: Record<LabelKind, number> = { country: 800, capital: 800, city: 700 };

/** Optionale Rangfolge für kleine Städte: höher heißt wichtiger. */
export const CITY_RANKS: Record<string, number> = {
  Hamburg: 3,
  Magdeburg: 2,
  'München': 2,
  Istanbul: 2,
  Kiel: 1,
};

export function cityRank(name: string): number {
  return CITY_RANKS[name] ?? 2;
}

export interface LabelSpec {
  id: string;
  text: string;
  kind: LabelKind;
  rank: number;
  hideable: boolean;
  /** Weltanker: Grundpunkt, von dem aus der Name projiziert wird. */
  position: Vec3;
  /** Verhältnis Breite/Höhe des Canvas-Textes (inklusive Rand). */
  aspect: number;
  /** Canvas-Höhe geteilt durch Schriftgröße. */
  heightRatio: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
  depth: number;
}

export interface LayoutViewport {
  width: number;
  height: number;
}

export interface LayoutObstacle {
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
}

export interface LayoutPlacement {
  id: string;
  visible: boolean;
  /** Mitte des Textes im Bildschirm (CSS-Pixel). */
  cx: number;
  cy: number;
  width: number;
  height: number;
  /** Projizierter Weltanker (Bezug für den Versatz). */
  baseX: number;
  baseY: number;
  depth: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Schriftgröße in CSS-Pixeln: am Handy kleiner, auf dem Desktop größer, nie zu klein. */
export function labelFontPx(kind: LabelKind, viewportWidth: number): number {
  if (kind === 'country') return clamp(viewportWidth * 0.014, 12, 18);
  if (kind === 'capital') return clamp(viewportWidth * 0.012, 11, 14);
  return clamp(viewportWidth * 0.0105, 10, 12.5);
}

/** Schmale oder niedrige Fenster gelten als Handy/kompakt. */
export function isCompactViewport(width: number, height: number): boolean {
  return width < 700 || height < 480;
}

/** Canvas-Größe eines Text-Sprites, identisch in Messung und Zeichnung. */
export function labelCanvasSize(measuredTextWidth: number, fontPx: number): { width: number; height: number } {
  const padX = Math.round(fontPx * 0.6);
  const padY = Math.round(fontPx * 0.4);
  return {
    width: Math.max(4, Math.ceil(measuredTextWidth) + padX * 2),
    height: fontPx + padY * 2,
  };
}

/**
 * Sucht eine Beschriftungszelle für ein Land: möglichst weit im Landesinneren,
 * nahe am Mittelpunkt und nicht am Kartenrand. Für das Startland wird zusätzlich
 * ein Platz gesucht, der nicht auf dem Avatar am Startpunkt liegt.
 */
export function pickCountryLabelAnchor(grid: EuropeGrid, code: CountryCode, avoid?: Vec2): Vec2 | null {
  const cells: Array<{ col: number; row: number; x: number; z: number }> = [];
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      if (grid.cellAt(col, row).code !== code) continue;
      const p = grid.colRowToWorld(col, row);
      cells.push({ col, row, x: p.x, z: p.z });
    }
  }
  if (cells.length === 0) return null;

  const centroid = grid.labelAnchor(code);
  // Abstand zum Meer (Wasser/Kartenrand) und zu fremdem Land getrennt bewerten,
  // damit der Name möglichst im Landesinneren und nicht an der Küste sitzt.
  const insetsOf = (col: number, row: number): { sea: number; land: number } => {
    if (col < 1 || row < 1 || col >= grid.cols - 1 || row >= grid.rows - 1) return { sea: 0, land: 0 };
    let sea = 3;
    let land = 3;
    for (let dr = -3; dr <= 3; dr += 1) {
      for (let dc = -3; dc <= 3; dc += 1) {
        if (dc === 0 && dr === 0) continue;
        const other = grid.cellAt(col + dc, row + dr).code;
        const distance = Math.hypot(dc, dr);
        if (other === null) sea = Math.min(sea, distance);
        else if (other !== code) land = Math.min(land, distance);
      }
    }
    return { sea, land };
  };

  let best: { x: number; z: number; score: number } | null = null;
  for (const cell of cells) {
    const { sea, land } = insetsOf(cell.col, cell.row);
    const centroidDist = centroid ? Math.hypot(cell.x - centroid.x, cell.z - centroid.z) : 0;
    let score: number;
    if (avoid) {
      const spawnDist = Math.hypot(cell.x - avoid.x, cell.z - avoid.z);
      const north = cell.z < avoid.z ? Math.min(avoid.z - cell.z, 4) * 1.2 : 0;
      const lateral = Math.abs(cell.x - avoid.x);
      score = sea * 2.2 + land * 0.6 + Math.min(spawnDist, 6) * 0.5 + north - lateral - centroidDist * 0.15;
    } else {
      score = sea * 2.4 + land * 0.6 - centroidDist * 0.18;
    }
    if (!best || score > best.score) best = { x: cell.x, z: cell.z, score };
  }
  return best ? { x: best.x, z: best.z } : null;
}

export type TextWidthMeasurer = (text: string, fontPx: number, weight: number) => number;

/** Baut die Beschriftungsliste für alle Länder und Städte. */
export function buildLabelSpecs(grid: EuropeGrid, measureWidth: TextWidthMeasurer, spawn?: Vec2): LabelSpec[] {
  const startCountry = spawn ? grid.countryAt(spawn.x, spawn.z)?.code ?? null : null;
  const specs: LabelSpec[] = [];

  for (const country of Object.values(grid.countries)) {
    const avoid = country.code === startCountry ? spawn : undefined;
    const anchor = pickCountryLabelAnchor(grid, country.code, avoid) ?? grid.labelAnchor(country.code);
    if (!anchor) continue;
    const fontPx = LABEL_FONT_PX.country;
    const measured = measureWidth(country.name, fontPx, LABEL_WEIGHT.country);
    const size = labelCanvasSize(measured, fontPx);
    specs.push({
      id: `country:${country.code}`,
      text: country.name,
      kind: 'country',
      rank: 0,
      hideable: false,
      position: { x: anchor.x, y: Math.max(country.height, grid.heightAt(anchor.x, anchor.z)) + 2.4, z: anchor.z },
      aspect: size.width / size.height,
      heightRatio: size.height / fontPx,
    });
  }

  for (const city of grid.cities) {
    const p = grid.lonLatToWorld(city.lon, city.lat);
    const top = grid.heightAt(p.x, p.z);
    const capital = city.kind === 'capital';
    const kind: LabelKind = capital ? 'capital' : 'city';
    const fontPx = LABEL_FONT_PX[kind];
    const measured = measureWidth(city.name, fontPx, LABEL_WEIGHT[kind]);
    const size = labelCanvasSize(measured, fontPx);
    specs.push({
      id: `city:${city.name}`,
      text: city.name,
      kind,
      rank: capital ? 0 : cityRank(city.name),
      hideable: !capital,
      position: { x: p.x, y: top + (capital ? 1.15 : 1.05), z: p.z },
      aspect: size.width / size.height,
      heightRatio: size.height / fontPx,
    });
  }

  return specs;
}

interface Rect {
  x: number;
  y: number;
  hw: number;
  hh: number;
}

interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

type PlaceDirection = 'up' | 'down' | 'left' | 'right';

const KIND_ORDER: Record<LabelKind, number> = { country: 0, capital: 1, city: 2 };

const EPSILON = 0.01;

function overlaps(x: number, y: number, w: number, h: number, r: Rect, gap: number): boolean {
  return (
    Math.abs(x - r.x) < w / 2 + r.hw + gap - EPSILON &&
    Math.abs(y - r.y) < h / 2 + r.hh + gap - EPSILON
  );
}

function firstOverlap(x: number, y: number, w: number, h: number, rects: Rect[], gap: number): Rect | null {
  for (const r of rects) {
    if (overlaps(x, y, w, h, r, gap)) return r;
  }
  return null;
}

/** Schiebt den Namen in eine Richtung, bis er frei ist. Gibt null zurück, wenn der Rand erreicht ist. */
function tryDirection(
  baseX: number,
  baseY: number,
  w: number,
  h: number,
  dir: PlaceDirection,
  rects: Rect[],
  gap: number,
  bounds: Bounds,
): { x: number; y: number } | null {
  let x = clamp(baseX, bounds.minX, bounds.maxX);
  let y = clamp(baseY, bounds.minY, bounds.maxY);
  for (let i = 0; i < 16; i += 1) {
    const hit = firstOverlap(x, y, w, h, rects, gap);
    if (!hit) return { x, y };
    if (dir === 'up') y = hit.y - hit.hh - h / 2 - gap;
    else if (dir === 'down') y = hit.y + hit.hh + h / 2 + gap;
    else if (dir === 'left') x = hit.x - hit.hw - w / 2 - gap;
    else x = hit.x + hit.hw + w / 2 + gap;
    if (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY) return null;
  }
  return null;
}

/**
 * Legt alle Namen in Bildschirmkoordinaten kollisionsfrei aus.
 * Länder zuerst, dann Hauptstädte, dann kleine Städte. Ist kein Platz da,
 * werden kleine Städte ausgeblendet.
 */
export function computeLabelLayout(
  specs: LabelSpec[],
  viewport: LayoutViewport,
  project: (position: Vec3) => ProjectedPoint | null,
  obstacles: LayoutObstacle[] = [],
): Map<string, LayoutPlacement> {
  const vw = viewport.width;
  const vh = viewport.height;
  const compact = isCompactViewport(vw, vh);
  const margin = compact ? 4 : 6;
  const gap = compact ? 2 : 3;
  const results = new Map<string, LayoutPlacement>();

  if (vw < 2 || vh < 2) {
    for (const spec of specs) {
      results.set(spec.id, { id: spec.id, visible: false, cx: 0, cy: 0, width: 0, height: 0, baseX: 0, baseY: 0, depth: 0 });
    }
    return results;
  }

  const ordered = specs
    .map((spec, index) => ({ spec, index }))
    .sort((a, b) => {
      const kindDiff = KIND_ORDER[a.spec.kind] - KIND_ORDER[b.spec.kind];
      if (kindDiff !== 0) return kindDiff;
      if (a.spec.rank !== b.spec.rank) return b.spec.rank - a.spec.rank;
      return a.index - b.index;
    });

  const rects: Rect[] = obstacles.map((o) => ({ x: o.x, y: o.y, hw: o.halfWidth, hh: o.halfHeight }));

  for (const { spec } of ordered) {
    const fontPx = labelFontPx(spec.kind, vw);
    let height = fontPx * spec.heightRatio;
    let width = height * spec.aspect;
    const maxWidth = Math.max(4, vw - margin * 2);
    if (width > maxWidth) {
      const scale = maxWidth / width;
      width *= scale;
      height *= scale;
    }

    const base = project(spec.position);
    const hidden: LayoutPlacement = {
      id: spec.id,
      visible: false,
      cx: 0,
      cy: 0,
      width,
      height,
      baseX: base ? base.x : 0,
      baseY: base ? base.y : 0,
      depth: base ? base.depth : 0,
    };

    if (!base || base.depth <= 0.1) {
      results.set(spec.id, hidden);
      continue;
    }
    if (base.x < 0 || base.x > vw || base.y < 0 || base.y > vh) {
      results.set(spec.id, hidden);
      continue;
    }
    // Am Handy nur Hauptstädte und wichtige Städte zeigen.
    if (compact && spec.kind === 'city' && spec.rank < 2) {
      results.set(spec.id, hidden);
      continue;
    }

    const bounds: Bounds = {
      minX: margin + width / 2,
      maxX: vw - margin - width / 2,
      minY: margin + height / 2,
      maxY: vh - margin - height / 2,
    };
    if (bounds.maxX < bounds.minX || bounds.maxY < bounds.minY) {
      results.set(spec.id, hidden);
      continue;
    }

    const baseCx = clamp(base.x, bounds.minX, bounds.maxX);
    const baseCy = clamp(base.y, bounds.minY, bounds.maxY);
    const directions: PlaceDirection[] = ['up', 'down', 'left', 'right'];

    let chosen: { x: number; y: number } | null = null;
    for (const dir of directions) {
      chosen = tryDirection(baseCx, baseCy, width, height, dir, rects, gap, bounds);
      if (chosen) break;
    }

    if (!chosen) {
      // Letzter Ausweg für feste Namen: freie Stelle im Raster suchen.
      const columns = [baseCx, bounds.minX, bounds.maxX];
      const stepY = Math.max(1, height + gap);
      for (const x of columns) {
        for (let y = bounds.minY; y <= bounds.maxY + EPSILON; y += stepY) {
          if (!firstOverlap(x, y, width, height, rects, gap)) {
            chosen = { x, y };
            break;
          }
        }
        if (chosen) break;
      }
    }

    if (!chosen) {
      if (spec.hideable) {
        results.set(spec.id, hidden);
        continue;
      }
      chosen = { x: baseCx, y: baseCy };
    }

    rects.push({ x: chosen.x, y: chosen.y, hw: width / 2, hh: height / 2 });
    results.set(spec.id, {
      ...hidden,
      visible: true,
      cx: chosen.x,
      cy: chosen.y,
    });
  }

  return results;
}
