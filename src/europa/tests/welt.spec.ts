import {describe, expect, it} from 'vitest';
import {EUROPA_MAP} from '../lib/mapData';
import {
  WELT_SKALA,
  begrenzeAufKarte,
  landFarbe,
  landPaletteFarbe,
  lonLatZuWelt,
  nachbarLaender,
  normalisiereLandId,
  pruefeFarbe,
  startPunktFuerLand,
  weltMasse,
  weltZuLonLat,
  zeichneKarte,
} from '../world/welt';

describe('Weltkoordinaten', () => {
  it('rechnet Länge/Breite hin und zurück um', () => {
    for (const [lon, lat] of [
      [13.405, 52.52],
      [-9.1393, 38.7223],
      [24.9384, 60.1699],
      [37.6173, 55.7558],
    ]) {
      const p = lonLatZuWelt(lon, lat);
      const zurueck = weltZuLonLat(p.x, p.z);
      expect(zurueck.lon).toBeCloseTo(lon, 6);
      expect(zurueck.lat).toBeCloseTo(lat, 6);
    }
  });

  it('Norden liegt bei -z, Osten bei +x, Kartenmitte bei 0/0', () => {
    const {lonMin, lonMax, latMin, latMax} = EUROPA_MAP.view;
    const mitte = lonLatZuWelt((lonMin + lonMax) / 2, (latMin + latMax) / 2);
    expect(mitte.x).toBeCloseTo(0, 6);
    expect(mitte.z).toBeCloseTo(0, 6);
    const nord = lonLatZuWelt((lonMin + lonMax) / 2, latMax);
    const sued = lonLatZuWelt((lonMin + lonMax) / 2, latMin);
    expect(nord.z).toBeLessThan(sued.z);
    const ost = lonLatZuWelt(lonMax, (latMin + latMax) / 2);
    expect(ost.x).toBeGreaterThan(0);
  });

  it('Kartenfläche hat das richtige Verhältnis und realistische Größe', () => {
    const masse = weltMasse();
    const {lonMin, lonMax, latMin, latMax, k} = EUROPA_MAP.view;
    expect(masse.breite).toBeCloseTo((lonMax - lonMin) * k * WELT_SKALA, 6);
    expect(masse.tiefe).toBeCloseTo((latMax - latMin) * WELT_SKALA, 6);
    // Ein Grad Breite entspricht 20 m, ein Längengrad entsprechend weniger.
    expect(masse.tiefe / (latMax - latMin)).toBeCloseTo(WELT_SKALA, 6);
    expect(masse.breite).toBeGreaterThan(900);
    expect(masse.tiefe).toBeGreaterThan(900);
  });

  it('begrenzt Punkte auf die Kartenfläche', () => {
    const {halbBreite, halbTiefe} = weltMasse();
    const p = begrenzeAufKarte(99999, -99999, 1);
    expect(p.x).toBeCloseTo(halbBreite - 1, 6);
    expect(p.z).toBeCloseTo(-(halbTiefe - 1), 6);
  });
});

describe('Länder-Hilfen', () => {
  it('normalisiert Land-IDs', () => {
    expect(normalisiereLandId('de')).toBe('DE');
    expect(normalisiereLandId(' Fr ')).toBe('FR');
  });

  it('kennt Farben und Nachbarn', () => {
    expect(landFarbe('DE')).toBe(EUROPA_MAP.countries.find((c) => c.id === 'DE')?.color);
    expect(landFarbe('XX')).toBe('#2f7bd6');
    expect(landPaletteFarbe('DE')).toMatch(/^#[0-9a-f]{6}$/);
    expect(landPaletteFarbe('FR')).not.toBe(landPaletteFarbe('DE'));
    expect(pruefeFarbe('#123456')).toBe('#123456');
    expect(pruefeFarbe('rot')).toBe('#2f7bd6');
    expect(nachbarLaender('de')).toContain('FR');
    expect(nachbarLaender('de')).not.toContain('DE');
    expect(nachbarLaender('is')).toEqual([]);
  });

  it('findet die Hauptstadt eines Landes als Startpunkt', () => {
    const berlin = startPunktFuerLand('DE');
    expect(berlin.lat).toBeCloseTo(52.52, 1);
    expect(berlin.lon).toBeCloseTo(13.405, 1);
    const unbekannt = startPunktFuerLand('XX');
    const {latMin, latMax, lonMin, lonMax} = EUROPA_MAP.view;
    expect(unbekannt.lat).toBeCloseTo((latMin + latMax) / 2, 6);
    expect(unbekannt.lon).toBeCloseTo((lonMin + lonMax) / 2, 6);
  });
});

describe('Kartenmalerei (mit Attrappe für Canvas)', () => {
  it('malt Wasser, graue Nachbarn, alle Länder und das eigene Land in seiner Farbe', () => {
    const fills: string[] = [];
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      lineJoin: '',
      lineCap: '',
      save() {},
      restore() {},
      setTransform() {},
      fillRect() {
        fills.push(String(this.fillStyle));
      },
      fill() {
        fills.push(String(this.fillStyle));
      },
      stroke() {},
    };
    const original = (globalThis as {Path2D?: unknown}).Path2D;
    // Node kennt Path2D nicht: einfache Attrappe, die den Pfadtext merkt.
    (globalThis as {Path2D?: unknown}).Path2D = class {
      constructor(public d: string) {}
    };
    try {
      zeichneKarte(ctx as unknown as CanvasRenderingContext2D, 512, 470, {landId: 'DE', farbe: '#123456'});
    } finally {
      (globalThis as {Path2D?: unknown}).Path2D = original;
    }
    expect(fills[0]).toBe('#2378c4'); // Wasser
    expect(fills).toContain('#123456'); // eigenes Land
    expect(fills).toContain('#8d939c'); // graue Nachbarn
    // 1 Wasser + je Nachbarland außerhalb der Karte und je Land der Karte eine Füllung.
    expect(fills.length).toBe(1 + EUROPA_MAP.neighbors.length + EUROPA_MAP.countries.length);
  });
});
