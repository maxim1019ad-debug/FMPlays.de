import * as THREE from 'three';
import {describe, expect, it} from 'vitest';
import {EUROPA_MAP} from '../lib/mapData';
import {parsePath} from '../lib/geo';
import {
  BRETT_GRENZE_M,
  BRETT_KUESTEN_SAUM_M,
  BRETT_MASSE,
  BRETT_OBEN_TINTE,
  BRETT_TEXTUR_BREITE,
  BRETT_TOENUNG_DECKUNG,
  baueBrett,
  brettObenFarbe,
  erstelleBrettTextur,
  type BrettLand,
} from '../world/brett';
import {kartenEinheitZuWelt, landPaletteFarbe} from '../world/welt';

function flaechen(): BrettLand[] {
  return EUROPA_MAP.countries.map((land) => {
    const ringe = parsePath(land.path)
      .filter((teile) => teile.length >= 3)
      .map((teile) => teile.map(([ex, ey]) => kartenEinheitZuWelt(ex, ey)));
    return {id: land.id, name: land.name, farbe: landPaletteFarbe(land.id), pfad: land.path, ringe};
  });
}

describe('Brett v4.0 (gemalte Karte im Wasser)', () => {
  it('Maße liegen in der Vorgabe', () => {
    expect(BRETT_TEXTUR_BREITE).toBe(2048);
    expect(BRETT_TOENUNG_DECKUNG).toBeGreaterThan(0.8);
    expect(BRETT_TOENUNG_DECKUNG).toBeLessThanOrEqual(1);
    expect(BRETT_KUESTEN_SAUM_M).toBeGreaterThanOrEqual(2);
    expect(BRETT_KUESTEN_SAUM_M).toBeLessThanOrEqual(3);
    expect(BRETT_GRENZE_M).toBeGreaterThan(0.5);
    expect(BRETT_GRENZE_M).toBeLessThanOrEqual(4);
    expect(BRETT_OBEN_TINTE).toBeGreaterThan(0);
    expect(BRETT_OBEN_TINTE).toBeLessThan(0.4);
    expect(BRETT_MASSE.BRETT_NAME_FAKTOR).toBeLessThan(1);
  });

  it('Landesfarbe tönt die hellen Kacheln nur leicht', () => {
    const land = new THREE.Color('#cc3344');
    const oben = brettObenFarbe(land);
    const hell = new THREE.Color('#f2f3f5');
    // Zwischen heller Kachel und Landesfarbe, näher an hell.
    expect(oben.r).toBeLessThan(hell.r);
    expect(oben.r).toBeGreaterThan(land.r);
    expect(oben.g).toBeGreaterThan(land.g);
  });

  it('verschmilzt alle Länder zu DREI Netzen (Oberseiten, Seitenwände, Kanten)', () => {
    const liste = flaechen();
    expect(liste.length).toBe(EUROPA_MAP.countries.length);
    const brett = baueBrett(liste);
    expect(brett.anzahlKloetze).toBeGreaterThanOrEqual(liste.length);
    expect(brett.dreiecke).toBeGreaterThan(1000);
    // Drei Netze mit je einem Zeichenaufruf: Index vorhanden, Eckpunkte > 0.
    for (const geo of [brett.oben, brett.seiten, brett.kante]) {
      expect(geo.getAttribute('position').count).toBeGreaterThan(0);
      expect(geo.getAttribute('color')).toBeTruthy();
      expect(geo.getIndex()?.count ?? 0).toBeGreaterThan(0);
    }
    // Oberseite hat Kachel-UVs (1 Kachel = 2 m im Shader/Material), Seitenwände nicht nötig.
    expect(brett.oben.getAttribute('uv')).toBeTruthy();
    // Alle Ecken der Oberseite liegen auf Y = 0 (flaches Brett).
    const pos = brett.oben.getAttribute('position');
    for (let i = 0; i < pos.count; i++) expect(pos.getY(i)).toBeCloseTo(0, 5);
  });

  it('Oberseiten tragen die leichte Landestönung als Vertexfarbe', () => {
    const land: BrettLand = {
      id: 'XX',
      name: 'Testland',
      farbe: '#3366cc',
      pfad: 'M 10 10 L 40 10 L 40 30 L 10 30 Z',
      ringe: [[
        {x: -5, z: -5},
        {x: 5, z: -5},
        {x: 5, z: 5},
        {x: -5, z: 5},
      ]],
    };
    const brett = baueBrett([land]);
    const col = brett.oben.getAttribute('color');
    expect(col).toBeTruthy();
    const soll = brettObenFarbe(new THREE.Color('#3366cc'));
    expect(col.getX(0)).toBeCloseTo(soll.r, 4);
    expect(col.getY(0)).toBeCloseTo(soll.g, 4);
    expect(col.getZ(0)).toBeCloseTo(soll.b, 4);
  });

  it('Bildspeicher und 2D-Zeichnung brauchen DOM (in Node null)', () => {
    expect(erstelleBrettTextur(flaechen())).toBeNull();
  });
});
