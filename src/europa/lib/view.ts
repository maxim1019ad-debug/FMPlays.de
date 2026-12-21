// Karten-Ansicht für "Europa-Krone": Umrechnung Bildschirm <-> Welt, Zoom, Verschieben, Begrenzung.
// Reine Rechenfunktionen ohne DOM, damit sie leicht testbar sind.

export interface Size {
  width: number;
  height: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Bildschirm = Welt * scale + (tx, ty) */
export interface ViewState {
  scale: number;
  tx: number;
  ty: number;
}

export const ZERO_INSETS: Insets = {top: 0, right: 0, bottom: 0, left: 0};

/** Maximaler Zoom im Vergleich zur Startansicht (Ganz-Europa-Ansicht). */
export const MAX_ZOOM_FACTOR = 18;

function usableSize(size: Size, insets: Insets): Size {
  return {
    width: Math.max(1, size.width - insets.left - insets.right),
    height: Math.max(1, size.height - insets.top - insets.bottom),
  };
}

/** Startansicht: die ganze Welt (Europa) gut sichtbar im freien Bereich zwischen den Leisten. */
export function fitView(size: Size, bounds: Bounds, insets: Insets = ZERO_INSETS, padding = 0.02): ViewState {
  const usable = usableSize(size, insets);
  const worldW = bounds.maxX - bounds.minX;
  const worldH = bounds.maxY - bounds.minY;
  const scale =
    Math.min(usable.width / worldW, usable.height / worldH) * Math.max(0.1, 1 - padding * 2);
  const tx = insets.left + (usable.width - worldW * scale) / 2 - bounds.minX * scale;
  const ty = insets.top + (usable.height - worldH * scale) / 2 - bounds.minY * scale;
  return {scale, tx, ty};
}

/** Erlaubter Zoom-Bereich: nicht weiter heraus als die Startansicht, höchstens MAX_ZOOM_FACTOR Mal hinein. */
export function zoomLimits(
  size: Size,
  bounds: Bounds,
  insets: Insets = ZERO_INSETS,
): {min: number; max: number} {
  const min = fitView(size, bounds, insets).scale;
  return {min, max: min * MAX_ZOOM_FACTOR};
}

/** Begrenzt Zoom und Verschiebung so, dass die Karte nicht aus dem erlaubten Bereich läuft. */
export function clampView(
  view: ViewState,
  size: Size,
  bounds: Bounds,
  insets: Insets = ZERO_INSETS,
): ViewState {
  const {min, max} = zoomLimits(size, bounds, insets);
  const scale = Math.min(max, Math.max(min, view.scale));
  const usable = usableSize(size, insets);
  const worldW = (bounds.maxX - bounds.minX) * scale;
  const worldH = (bounds.maxY - bounds.minY) * scale;

  let tx: number;
  if (worldW <= usable.width) {
    tx = insets.left + (usable.width - worldW) / 2 - bounds.minX * scale;
  } else {
    const minTx = size.width - insets.right - bounds.maxX * scale;
    const maxTx = insets.left - bounds.minX * scale;
    tx = Math.min(maxTx, Math.max(minTx, view.tx));
  }

  let ty: number;
  if (worldH <= usable.height) {
    ty = insets.top + (usable.height - worldH) / 2 - bounds.minY * scale;
  } else {
    const minTy = size.height - insets.bottom - bounds.maxY * scale;
    const maxTy = insets.top - bounds.minY * scale;
    ty = Math.min(maxTy, Math.max(minTy, view.ty));
  }

  return {scale, tx, ty};
}

export function worldToScreen(view: ViewState, wx: number, wy: number): [number, number] {
  return [wx * view.scale + view.tx, wy * view.scale + view.ty];
}

export function screenToWorld(view: ViewState, sx: number, sy: number): [number, number] {
  return [(sx - view.tx) / view.scale, (sy - view.ty) / view.scale];
}

/** Zoomt um einen Faktor, wobei der Punkt (sx, sy) unter dem Mauszeiger/Finger stehen bleibt. */
export function zoomAt(
  view: ViewState,
  factor: number,
  sx: number,
  sy: number,
  size: Size,
  bounds: Bounds,
  insets: Insets = ZERO_INSETS,
): ViewState {
  const {min, max} = zoomLimits(size, bounds, insets);
  const scale = Math.min(max, Math.max(min, view.scale * factor));
  const [wx, wy] = screenToWorld(view, sx, sy);
  const next: ViewState = {scale, tx: sx - wx * scale, ty: sy - wy * scale};
  return clampView(next, size, bounds, insets);
}

/** Verschiebt die Karte um (dx, dy) Bildschirm-Pixel und begrenzt das Ergebnis. */
export function panBy(
  view: ViewState,
  dx: number,
  dy: number,
  size: Size,
  bounds: Bounds,
  insets: Insets = ZERO_INSETS,
): ViewState {
  return clampView({scale: view.scale, tx: view.tx + dx, ty: view.ty + dy}, size, bounds, insets);
}
