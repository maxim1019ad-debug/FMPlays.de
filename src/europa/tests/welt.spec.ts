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
  istAufKartenFlaeche,
  schliesseLandLuecken,
  startPunktFuerLand,
  weltMasse,
  weltZuLonLat,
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
    // Ein Grad Breite entspricht 6 m (v5.7: dichter Maßstab), ein Längengrad entsprechend weniger.
    expect(masse.tiefe / (latMax - latMin)).toBeCloseTo(WELT_SKALA, 6);
    expect(masse.breite).toBeGreaterThan(280);
    expect(masse.tiefe).toBeGreaterThan(280);
  });

  it('begrenzt Punkte auf die Kartenfläche', () => {
    const {halbBreite, halbTiefe} = weltMasse();
    const p = begrenzeAufKarte(99999, -99999, 1);
    expect(p.x).toBeCloseTo(halbBreite - 1, 6);
    expect(p.z).toBeCloseTo(-(halbTiefe - 1), 6);
  });

  it('v8.0: nur der äußere Kartenrand blockt, Wasser in der Karte ist erlaubt', () => {
    const {halbBreite, halbTiefe} = weltMasse();
    expect(istAufKartenFlaeche(0, 0)).toBe(true);
    // Mitten im Atlantik (Wasser) ist erlaubt.
    expect(istAufKartenFlaeche(-halbBreite * 0.8, 0)).toBe(true);
    expect(istAufKartenFlaeche(halbBreite - 0.5, 0)).toBe(false);
    expect(istAufKartenFlaeche(-(halbBreite - 0.5), 0)).toBe(false);
    expect(istAufKartenFlaeche(0, halbTiefe - 0.5)).toBe(false);
    expect(istAufKartenFlaeche(0, -(halbTiefe - 0.5))).toBe(false);
    expect(istAufKartenFlaeche(Number.NaN, 0)).toBe(false);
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

  it('schließt schmale Lücken zwischen zwei Ländern (v5.16)', () => {
    const b = 9;
    const h = 3;
    // Land links (x 0..2), 2 Pixel Lücke (x 3, 4), Land rechts (x 5..8).
    const land = new Uint8Array(b * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) land[y * b + x] = x <= 2 || x >= 5 ? 1 : 0;
    const zu = schliesseLandLuecken(land, b, h);
    for (let y = 0; y < h; y++) {
      expect(zu[y * b + 3]).toBe(1);
      expect(zu[y * b + 4]).toBe(1);
      expect(zu[y * b + 0]).toBe(1);
      expect(zu[y * b + 8]).toBe(1);
    }
    // Eingabe bleibt unverändert.
    expect(land[0 * b + 3]).toBe(0);
  });

  it('lässt breitere Lücken, offenes Wasser und die Küste unverändert (v5.16)', () => {
    const b = 14;
    const h = 5;
    // Land x 0..2, 3 Pixel Lücke (x 3..5), Land x 6..8, offenes Wasser x 9..13.
    const land = new Uint8Array(b * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) land[y * b + x] = x <= 2 || (x >= 6 && x <= 8) ? 1 : 0;
    const zu = schliesseLandLuecken(land, b, h);
    for (let y = 0; y < h; y++) {
      expect(zu[y * b + 4]).toBe(0);
      // Offenes Wasser und Küste (ab x = 8) bleiben wie vorher, das Land wächst nicht ins Meer.
      for (let x = 8; x < b; x++) expect(zu[y * b + x]).toBe(land[y * b + x]);
      for (let x = 0; x < b; x++) if (land[y * b + x] === 1) expect(zu[y * b + x]).toBe(1);
    }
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
