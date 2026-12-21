import {describe, expect, it} from 'vitest';
import {
  CITY_HIT_RADIUS_PX,
  type Point as GeoPoint,
  cityRadiusPx,
  hitTestCity,
  hitTestCountry,
  hitTestRings,
  lonLatToWorld,
  parsePath,
  pointInRing,
  worldBounds,
  worldToLonLat,
  type Point,
} from '../lib/geo';
import {EUROPA_MAP, EUROPA_MAP_VIEW} from '../lib/mapData';
import {fitView, worldToScreen, zoomAt} from '../lib/view';

const mapView = EUROPA_MAP_VIEW;
const bounds = worldBounds(mapView);
const size = {width: 390, height: 844};
const insets = {top: 110, right: 8, bottom: 96, left: 8};
const startView = fitView(size, bounds, insets);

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

describe('Städte antipen (hitTestCity)', () => {
  const city = (id: string) => {
    const c = EUROPA_MAP.cities.find((x) => x.id === id);
    if (!c) throw new Error(`Stadt fehlt: ${id}`);
    return c;
  };
  const screenOf = (lon: number, lat: number) => {
    const [wx, wy] = worldOf(lon, lat);
    return worldToScreen(startView, wx, wy);
  };

  it('wandelt Welt- und Geodaten hin und zurück um', () => {
    const [wx, wy] = worldOf(13.4, 52.5);
    const [lon, lat] = worldToLonLat(wx, wy, mapView);
    expect(lon).toBeCloseTo(13.4, 6);
    expect(lat).toBeCloseTo(52.5, 6);
  });

  it('trifft eine Stadt, wenn man genau darauf tippt', () => {
    const berlin = city(EUROPA_MAP.cities.find((c) => c.name === 'Berlin')?.id ?? '');
    const [sx, sy] = screenOf(berlin.lon, berlin.lat);
    const [wx, wy] = [(sx - startView.tx) / startView.scale, (sy - startView.ty) / startView.scale];
    const found = hitTestCity(EUROPA_MAP.cities, wx, wy, startView, mapView);
    expect(found?.name).toBe('Berlin');
  });

  it('hat eine Mindest-Trefferfläche von 16 Pixeln, auch bei kleinen Städten', () => {
    // Eine kleine, allein liegende Stadt suchen (mindestens 45 Pixel Abstand zu allen anderen).
    const screenPositions = EUROPA_MAP.cities.map((c) => ({c, p: screenOf(c.lon, c.lat)}));
    const candidate = screenPositions.find(
      ({c, p}) =>
        cityRadiusPx(c.pop) < 4 &&
        screenPositions.every(({c: other, p: q}) => other.id === c.id || Math.hypot(q[0] - p[0], q[1] - p[1]) > 45),
    );
    expect(candidate, 'einsame kleine Stadt').toBeDefined();
    if (!candidate) return;
    const small = city(candidate.c.id);
    expect(cityRadiusPx(small.pop)).toBeLessThan(4);
    const [cx, cy] = screenOf(small.lon, small.lat);
    const near = [(cx + 14 - startView.tx) / startView.scale, (cy - startView.ty) / startView.scale] as const;
    const far = [(cx - 60 - startView.tx) / startView.scale, (cy - startView.ty) / startView.scale] as const;
    expect(hitTestCity(EUROPA_MAP.cities, near[0], near[1], startView, mapView)?.id).toBe(small.id);
    expect(hitTestCity(EUROPA_MAP.cities, far[0], far[1], startView, mapView)).toBeNull();
    expect(CITY_HIT_RADIUS_PX).toBeGreaterThanOrEqual(14);
  });

  it('größere Städte haben größere Punkte', () => {
    expect(cityRadiusPx(3_400_000)).toBeGreaterThan(cityRadiusPx(100_000));
    expect(cityRadiusPx(832)).toBeGreaterThanOrEqual(2);
    expect(cityRadiusPx(30_000_000)).toBeLessThanOrEqual(7.5);
  });

  it('trifft die Stadt auch nach dem Hineinzoomen noch', () => {
    const paris = EUROPA_MAP.cities.find((c) => c.name === 'Paris');
    if (!paris) throw new Error('Paris fehlt');
    const zoomed = zoomAt(startView, 4, 195, 420, size, bounds, insets);
    const [wx, wy] = worldOf(paris.lon, paris.lat);
    const [sx, sy] = worldToScreen(zoomed, wx, wy);
    const tapped = [(sx + 10 - zoomed.tx) / zoomed.scale, (sy - zoomed.ty) / zoomed.scale] as const;
    expect(hitTestCity(EUROPA_MAP.cities, tapped[0], tapped[1], zoomed, mapView)?.name).toBe('Paris');
  });

  it('tippt man aufs Meer, wird keine Stadt gefunden', () => {
    const [wx, wy] = worldOf(-20, 45);
    expect(hitTestCity(EUROPA_MAP.cities, wx, wy, startView, mapView)).toBeNull();
    const [sx, sy] = worldToScreen(startView, wx, wy);
    expect(sx).toBeGreaterThanOrEqual(0);
    expect(sy).toBeGreaterThanOrEqual(0);
  });
});
