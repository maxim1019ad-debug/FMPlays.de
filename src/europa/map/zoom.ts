// Zoom auf ein Land / eine Stadt für die 2D-Karte von "Europa-Krone".
// Reine Rechenfunktionen (ohne DOM), die die Grenzen aus lib/view einhalten.
import type {Bounds, Insets, Size, ViewState} from '../lib/view';
import {clampView, fitView, zoomAt, zoomLimits} from '../lib/view';
import {parsePath, type Point} from '../lib/geo';

/** Umschließendes Rechteck eines Landes aus seinen Pfad-Ringen. */
export function bereichAusRingen(ringe: readonly (readonly Point[])[]): Bounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const ring of ringe) {
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  return {minX, minY, maxX, maxY};
}

/** Bereich eines Landes direkt aus seinem SVG-Pfad. */
export function landBereich(pfad: string): Bounds | null {
  return bereichAusRingen(parsePath(pfad));
}

/**
 * Zielansicht für Doppeltipp "aufs Land zoomen": das Land mittig im freien Bereich,
 * mindestens `mindestFaktor` Mal größer als jetzt, aber nie über die Zoomgrenzen hinaus.
 * Bei sehr großen Ländern (breiter als der Bildschirm) wird die aktuelle Zoomstufe
 * mindestens um den Mindestfaktor erhöht und die Karte per clampView begrenzt.
 */
export function ansichtAufBereich(
  bereich: Bounds,
  size: Size,
  bounds: Bounds,
  insets: Insets = {top: 0, right: 0, bottom: 0, left: 0},
  aktuell?: ViewState,
  padding = 0.08,
  mindestFaktor = 1.6,
): ViewState {
  const limits = zoomLimits(size, bounds, insets);
  const basis = aktuell ?? fitView(size, bounds, insets);
  const breite = Math.max(1e-6, bereich.maxX - bereich.minX);
  const hoehe = Math.max(1e-6, bereich.maxY - bereich.minY);
  const nutzbarBreite = Math.max(1, size.width - insets.left - insets.right);
  const nutzbarHoehe = Math.max(1, size.height - insets.top - insets.bottom);
  const passend = Math.min(nutzbarBreite / breite, nutzbarHoehe / hoehe) * Math.max(0.1, 1 - padding * 2);
  const scale = Math.min(limits.max, Math.max(limits.min, passend, basis.scale * mindestFaktor));
  const cx = insets.left + nutzbarBreite / 2;
  const cy = insets.top + nutzbarHoehe / 2;
  const mx = (bereich.minX + bereich.maxX) / 2;
  const my = (bereich.minY + bereich.maxY) / 2;
  return clampView({scale, tx: cx - mx * scale, ty: cy - my * scale}, size, bounds, insets);
}

/** Zielansicht für einen Tipp aufs Wasser / ohne Land: normaler Zoom um den Punkt. */
export function ansichtAufPunkt(
  view: ViewState,
  sx: number,
  sy: number,
  size: Size,
  bounds: Bounds,
  insets: Insets = {top: 0, right: 0, bottom: 0, left: 0},
  faktor = 1.8,
): ViewState {
  return zoomAt(view, faktor, sx, sy, size, bounds, insets);
}

/** Zielansicht für die Stadtsuche: Stadt mittig, Zoomstufe mindestens `zielSkala` (begrenzt). */
export function ansichtAufStadt(
  stadt: Point,
  size: Size,
  bounds: Bounds,
  insets: Insets = {top: 0, right: 0, bottom: 0, left: 0},
  aktuell?: ViewState,
  zielSkala?: number,
): ViewState {
  const limits = zoomLimits(size, bounds, insets);
  const basis = aktuell ?? fitView(size, bounds, insets);
  // Standard: deutlich näher heran (etwa 5-fache Startansicht), aber nie kleiner als jetzt.
  const wunsch = zielSkala ?? Math.max(limits.min * 5, basis.scale);
  const scale = Math.min(limits.max, Math.max(limits.min, wunsch, basis.scale * 1.15));
  const cx = insets.left + Math.max(1, size.width - insets.left - insets.right) / 2;
  const cy = insets.top + Math.max(1, size.height - insets.top - insets.bottom) / 2;
  return clampView({scale, tx: cx - stadt[0] * scale, ty: cy - stadt[1] * scale}, size, bounds, insets);
}
