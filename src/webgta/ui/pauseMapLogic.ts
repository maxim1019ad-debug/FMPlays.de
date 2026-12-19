/**
 * Reine Rechenlogik für die große Pause-Karte (Ziehen, Zoomen, Tap → Weltkoordinate).
 * Ohne DOM/Three, damit testbar. Koordinaten wie in Minimap:
 *   px = size/2 + (x - centerX) * size/span
 *   py = size/2 + (z - centerZ) * size/span
 */

export interface PauseMapView {
  centerX: number;
  centerZ: number;
  /** Sichtbarer Ausschnitt in Metern (klein = weit hineingezoomt). */
  span: number;
}

export const MAP_WORLD_HALF = 800;
export const MAP_MIN_SPAN = 240;
export const MAP_MAX_SPAN = 1600;
export const MAP_DEFAULT_SPAN = 900;
/** Maximale Bewegung in Pixeln, die noch als Tap (Wegpunkt) zählt. */
export const MAP_TAP_SLOP_PX = 9;

export function clampMapSpan(span: number): number {
  if (!Number.isFinite(span)) return MAP_DEFAULT_SPAN;
  return Math.max(MAP_MIN_SPAN, Math.min(MAP_MAX_SPAN, span));
}

export function clampMapView(view: PauseMapView): PauseMapView {
  const span = clampMapSpan(view.span);
  const limit = MAP_WORLD_HALF;
  const centerX = Number.isFinite(view.centerX) ? Math.max(-limit, Math.min(limit, view.centerX)) : 0;
  const centerZ = Number.isFinite(view.centerZ) ? Math.max(-limit, Math.min(limit, view.centerZ)) : 0;
  return { centerX, centerZ, span };
}

export function createMapView(centerX = 0, centerZ = 0, span = MAP_DEFAULT_SPAN): PauseMapView {
  return clampMapView({ centerX, centerZ, span });
}

/** Ziehen um (dxPx, dyPx) Pixel: Karte folgt dem Finger, Mittelpunkt wandert entgegengesetzt. */
export function panMapView(view: PauseMapView, dxPx: number, dyPx: number, size: number): PauseMapView {
  const safeSize = size > 0 ? size : 1;
  const perPx = view.span / safeSize;
  return clampMapView({
    centerX: view.centerX - dxPx * perPx,
    centerZ: view.centerZ - dyPx * perPx,
    span: view.span,
  });
}

/** Zoom um Faktor (>1 = näher heran). Der Punkt unter `anchor` (Pixel) bleibt stehen. */
export function zoomMapView(
  view: PauseMapView,
  factor: number,
  size: number,
  anchorPx?: { x: number; y: number },
): PauseMapView {
  if (!Number.isFinite(factor) || factor <= 0) return view;
  const nextSpan = clampMapSpan(view.span / factor);
  const safeSize = size > 0 ? size : 1;
  const anchor = anchorPx ?? { x: safeSize / 2, y: safeSize / 2 };
  const before = mapPixelToWorld(anchor.x, anchor.y, safeSize, view);
  // Nach dem Zoom soll derselbe Weltpunkt wieder unter dem Anker liegen.
  const cx = before.x - ((anchor.x - safeSize / 2) * nextSpan) / safeSize;
  const cz = before.z - ((anchor.y - safeSize / 2) * nextSpan) / safeSize;
  return clampMapView({ centerX: cx, centerZ: cz, span: nextSpan });
}

export function mapPixelToWorld(px: number, py: number, size: number, view: PauseMapView): { x: number; z: number } {
  const safeSize = size > 0 ? size : 1;
  return {
    x: view.centerX + ((px - safeSize / 2) * view.span) / safeSize,
    z: view.centerZ + ((py - safeSize / 2) * view.span) / safeSize,
  };
}

export function mapWorldToPixel(x: number, z: number, size: number, view: PauseMapView): { x: number; y: number } {
  const safeSize = size > 0 ? size : 1;
  return {
    x: safeSize / 2 + ((x - view.centerX) * safeSize) / view.span,
    y: safeSize / 2 + ((z - view.centerZ) * safeSize) / view.span,
  };
}

export function isMapTap(movedPx: number): boolean {
  return !(movedPx > MAP_TAP_SLOP_PX);
}
