// Koordinaten-Umrechnung und Treffer-Erkennung für "Europa-Krone".

export interface MapView {
  lonMin: number;
  lonMax: number;
  latMin: number;
  latMax: number;
  /** Stauchung der Längengrade (cos der mittleren Breite). */
  k: number;
}

export type Point = [number, number];

/** Geografische Länge/Breite -> Weltkoordinaten (x nach rechts, y nach unten). */
export function lonLatToWorld(lon: number, lat: number, mapView: MapView): Point {
  return [(lon - mapView.lonMin) * mapView.k, mapView.latMax - lat];
}

/** Weltkoordinaten -> geografische Länge/Breite. */
export function worldToLonLat(x: number, y: number, mapView: MapView): Point {
  return [x / mapView.k + mapView.lonMin, mapView.latMax - y];
}

/** Weltkoordinaten-Bereich der Karte. */
export function worldBounds(mapView: MapView): {minX: number; minY: number; maxX: number; maxY: number} {
  return {
    minX: 0,
    minY: 0,
    maxX: (mapView.lonMax - mapView.lonMin) * mapView.k,
    maxY: mapView.latMax - mapView.latMin,
  };
}

/** Strahlen-Test: liegt der Punkt in dem Ring? */
export function pointInRing(x: number, y: number, ring: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Wandelt einen SVG-Pfad ("M x yL x yZ...") in Ringe aus Punkten um. */
export function parsePath(path: string): Point[][] {
  const rings: Point[][] = [];
  for (const part of path.split('Z')) {
    const nums = part.match(/-?\d+(?:\.\d+)?/g);
    if (!nums || nums.length < 6) continue;
    const ring: Point[] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
      ring.push([Number(nums[i]), Number(nums[i + 1])]);
    }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}

/** Trifft der Weltpunkt einen der Ringe des Pfads? */
export function hitTestRings(rings: Point[][], wx: number, wy: number): boolean {
  for (const ring of rings) {
    if (pointInRing(wx, wy, ring)) return true;
  }
  return false;
}

/**
 * Trifft der Weltpunkt ein Land? Die Länder werden in Array-Reihenfolge gezeichnet,
 * darum prüfen wir von hinten nach vorne (kleine Länder liegen oben).
 * Die Ringe werden pro Pfad zwischengespeichert.
 */
export function hitTestCountry<T extends {id: string; path: string}>(
  countries: T[],
  wx: number,
  wy: number,
  cache?: Map<string, Point[][]>,
): T | null {
  for (let i = countries.length - 1; i >= 0; i--) {
    const country = countries[i];
    let rings = cache?.get(country.id);
    if (!rings) {
      rings = parsePath(country.path);
      cache?.set(country.id, rings);
    }
    if (hitTestRings(rings, wx, wy)) return country;
  }
  return null;
}
