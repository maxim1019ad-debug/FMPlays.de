import {describe, expect, it} from 'vitest';
import {
  type Point as GeoPoint,
  hitTestCountry,
  hitTestRings,
  lonLatToWorld,
  parsePath,
  pointInRing,
  worldToLonLat,
  type Point,
} from '../lib/geo';
import {EUROPA_MAP, EUROPA_MAP_VIEW} from '../lib/mapData';

const mapView = EUROPA_MAP_VIEW;

function worldOf(lon: number, lat: number): Point {
  return lonLatToWorld(lon, lat, mapView);
}

describe('Punkt in Ring', () => {
  const square: Point[] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];

  it('erkennt Punkte innerhalb und außerhalb', () => {
    expect(pointInRing(5, 5, square)).toBe(true);
    expect(pointInRing(0.5, 9.5, square)).toBe(true);
    expect(pointInRing(15, 5, square)).toBe(false);
    expect(pointInRing(5, -1, square)).toBe(false);
  });

  it('parst SVG-Pfade mit mehreren Ringen', () => {
    const rings = parsePath('M0 0L10 0L10 10L0 10ZM20 20L30 20L30 30Z');
    expect(rings).toHaveLength(2);
    expect(rings[0]).toEqual(square);
    expect(hitTestRings(rings, 25, 25)).toBe(true);
    expect(hitTestRings(rings, 15, 15)).toBe(false);
  });

  it('wandelt Welt- und Geodaten hin und zurück um', () => {
    const [wx, wy] = worldOf(13.4, 52.5);
    const [lon, lat] = worldToLonLat(wx, wy, mapView);
    expect(lon).toBeCloseTo(13.4, 6);
    expect(lat).toBeCloseTo(52.5, 6);
  });
});

describe('Länder antipen (hitTestCountry)', () => {
  const hit = (lon: number, lat: number) => {
    const [wx, wy] = worldOf(lon, lat);
    return hitTestCountry(EUROPA_MAP.countries, wx, wy);
  };

  it('findet Deutschland, Frankreich und Russland an typischen Punkten', () => {
    expect(hit(10.4, 51.2)?.id).toBe('DE');
    expect(hit(2.3, 46.6)?.id).toBe('FR');
    expect(hit(37.6, 55.7)?.id).toBe('RU');
    expect(hit(-8.2, 39.6)?.id).toBe('PT');
    expect(hit(31.2, 49.0)?.id).toBe('UA');
    expect(hit(27.6, 53.7)?.id).toBe('BY');
    expect(hit(14.0, 64.9)?.id).toBe('NO');
    expect(hit(35.0, 39.0)?.id).toBe('TR');
  });

  it('kleine Länder liegen oben und werden zuerst getroffen', () => {
    expect(hit(12.435, 41.902)?.id).toBe('VA');
    expect(hit(7.42, 43.745)?.id).toBe('MC');
    expect(hit(12.46, 43.94)?.id).toBe('SM');
    expect(hit(20.9, 42.6)?.id).toBe('XK');
  });

  it('trifft im Meer und außerhalb der Karte kein Land', () => {
    expect(hit(-20, 45)).toBeNull();
    expect(hit(5, 35)).toBeNull();
    expect(hit(-20, 30)).toBeNull();
  });

  /** Sicherer Punkt innerhalb eines Landes: Schwerpunkt des größten Rings, sonst Raster-Suche. */
  function interiorPoint(path: string): GeoPoint {
    const rings = parsePath(path).slice().sort((a, b) => ringSize(b) - ringSize(a));
    const ring = rings[0];
    let cx = 0;
    let cy = 0;
    let area = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const cross = a[0] * b[1] - b[0] * a[1];
      area += cross;
      cx += (a[0] + b[0]) * cross;
      cy += (a[1] + b[1]) * cross;
    }
    if (Math.abs(area) > 1e-12) {
      const px = cx / (3 * area);
      const py = cy / (3 * area);
      if (pointInRing(px, py, ring)) return [px, py];
    }
    const xs = ring.map((p) => p[0]);
    const ys = ring.map((p) => p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    for (let gy = 1; gy < 40; gy++) {
      for (let gx = 1; gx < 40; gx++) {
        const px = minX + ((maxX - minX) * gx) / 40;
        const py = minY + ((maxY - minY) * gy) / 40;
        if (pointInRing(px, py, ring)) return [px, py];
      }
    }
    throw new Error('kein innerer Punkt gefunden');
  }

  function ringSize(ring: GeoPoint[]): number {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [x, y] of ring) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    return (maxX - minX) * (maxY - minY);
  }

  it('jedes Land ist an einem inneren Punkt antippbar und liefert sich selbst', () => {
    const cache = new Map<string, Point[][]>();
    for (const country of EUROPA_MAP.countries) {
      const [wx, wy] = interiorPoint(country.path);
      const found = hitTestCountry(EUROPA_MAP.countries, wx, wy, cache);
      expect(found?.id, country.name).toBe(country.id);
      // Der Punkt liegt wirklich im eigenen Pfad.
      expect(hitTestRings(cache.get(country.id) ?? [], wx, wy), country.name).toBe(true);
    }
  });
});
