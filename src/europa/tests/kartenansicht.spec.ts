import {describe, expect, it} from 'vitest';
import {
  KARTE_FOV,
  KARTE_RAND,
  KARTE_ZOOM_MAX,
  KARTE_ZOOM_MIN,
  begrenzeKartenMitte,
  begrenzeKartenZoom,
  kartenKameraHoehe,
  kartenSichtGroesse,
} from '../world/kartenansicht';
import {weltMasse} from '../world/welt';

describe('Kartenansicht "Karte" v4.0 (ganze Karte von oben)', () => {
  const masse = weltMasse();
  const breite = masse.breite;
  const tiefe = masse.tiefe;

  it('Zoom zwischen ganz raus (1) und halb nah (2,4), Blickwinkel 50°', () => {
    expect(KARTE_ZOOM_MIN).toBe(1);
    expect(KARTE_ZOOM_MAX).toBeGreaterThan(2);
    expect(KARTE_ZOOM_MAX).toBeLessThanOrEqual(3);
    expect(KARTE_FOV).toBe(50);
    expect(begrenzeKartenZoom(0.2)).toBe(1);
    expect(begrenzeKartenZoom(99)).toBe(KARTE_ZOOM_MAX);
    expect(begrenzeKartenZoom(NaN)).toBe(1);
    expect(begrenzeKartenZoom(1.7)).toBeCloseTo(1.7, 6);
  });

  it('bei Zoom 1 passt die ganze Karte (mit Rand) ins Bild, Hoch- und Querformat', () => {
    for (const [w, h] of [
      [390, 844],
      [844, 390],
      [320, 568],
      [1280, 720],
    ]) {
      const hoehe = kartenKameraHoehe(w, h, breite, tiefe, 1);
      const sicht = kartenSichtGroesse(w, h, hoehe);
      expect(sicht.breite).toBeGreaterThanOrEqual(breite);
      expect(sicht.tiefe).toBeGreaterThanOrEqual(tiefe);
      // Nicht unnötig weit weg: der Rand (1,06) wird eingehalten.
      const knapp = Math.min(sicht.breite / breite, sicht.tiefe / tiefe);
      expect(knapp).toBeLessThanOrEqual(KARTE_RAND + 1e-6);
      // Kamerahöhe passt zu FOV und Sichtgröße.
      expect(sicht.tiefe).toBeCloseTo(2 * Math.tan((KARTE_FOV * Math.PI) / 360) * hoehe, 6);
    }
  });

  it('bei Zoom 2,4 ist die Karte etwa halb nah (Sicht etwa 44 % der Breite)', () => {
    const hoehe1 = kartenKameraHoehe(390, 844, breite, tiefe, 1);
    const hoehe24 = kartenKameraHoehe(390, 844, breite, tiefe, KARTE_ZOOM_MAX);
    expect(hoehe1 / hoehe24).toBeCloseTo(KARTE_ZOOM_MAX, 6);
    const sicht = kartenSichtGroesse(390, 844, hoehe24);
    const anteil = Math.min(sicht.breite / breite, sicht.tiefe / tiefe);
    expect(anteil).toBeGreaterThan(0.3);
    expect(anteil).toBeLessThan(0.55);
  });

  it('Kartenmitte wird so begrenzt, dass das Brett nicht aus dem Bild wandert', () => {
    // Ganz raus: kein Spielraum, Mitte bleibt in der Kartenmitte.
    const hoehe = kartenKameraHoehe(390, 844, breite, tiefe, 1);
    const sicht = kartenSichtGroesse(390, 844, hoehe);
    expect(begrenzeKartenMitte(500, -400, sicht.breite, sicht.tiefe, masse.halbBreite, masse.halbTiefe)).toEqual({x: 0, z: 0});
    // Halb nah: Mitte darf wandern, aber nur bis der Rand erreicht ist.
    const hoeheNah = kartenKameraHoehe(390, 844, breite, tiefe, 2);
    const sichtNah = kartenSichtGroesse(390, 844, hoeheNah);
    const maxX = masse.halbBreite - sichtNah.breite / 2;
    const maxZ = masse.halbTiefe - sichtNah.tiefe / 2;
    expect(maxX).toBeGreaterThan(0);
    const mitte = begrenzeKartenMitte(1e9, -1e9, sichtNah.breite, sichtNah.tiefe, masse.halbBreite, masse.halbTiefe);
    expect(mitte.x).toBeCloseTo(maxX, 6);
    expect(mitte.z).toBeCloseTo(maxZ > 0 ? -maxZ : 0, 6);
    expect(begrenzeKartenMitte(NaN, NaN, sichtNah.breite, sichtNah.tiefe, masse.halbBreite, masse.halbTiefe)).toEqual({x: 0, z: 0});
  });
});
