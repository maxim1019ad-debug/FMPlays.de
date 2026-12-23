import * as THREE from 'three';
import {describe, expect, it} from 'vitest';
import {EUROPA_MAP} from '../lib/mapData';
import {parsePath} from '../lib/geo';
import {
  BRETT_GRENZE_M,
  BRETT_GRENZE_Y,
  BRETT_WAND_FARBE,
  baueBrett,
  brettObenFarbe,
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

describe('Brett v5.5 (flache Länderfarben und schmale Grenzen)', () => {
  it('Maße: schmale Grenze, tiefe Lage knapp über dem Boden, Sandstein-Wandfarbe', () => {
    // Schmal und scharf statt dickem schwarzem Saum (früher 2,6 m).
    expect(BRETT_GRENZE_M).toBeGreaterThan(0.15);
    expect(BRETT_GRENZE_M).toBeLessThanOrEqual(0.6);
    expect(BRETT_GRENZE_Y).toBeGreaterThan(0);
    expect(BRETT_GRENZE_Y).toBeLessThan(0.1);
    expect(BRETT_WAND_FARBE).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('Landesfarbe ist die klare, flache Farbe selbst (ohne helle Tönung)', () => {
    const land = new THREE.Color('#cc3344');
    const oben = brettObenFarbe(land);
    expect(oben.r).toBeCloseTo(land.r, 6);
    expect(oben.g).toBeCloseTo(land.g, 6);
    expect(oben.b).toBeCloseTo(land.b, 6);
  });

  it('verschmilzt alle Länder zu Netzen (Oberseiten, Seitenwände, Kanten, Grenzen)', () => {
    const liste = flaechen();
    expect(liste.length).toBe(EUROPA_MAP.countries.length);
    const brett = baueBrett(liste);
    expect(brett.anzahlKloetze).toBeGreaterThanOrEqual(liste.length);
    expect(brett.dreiecke).toBeGreaterThan(1000);
    // Netze mit Index: Eckpunkte > 0.
    for (const geo of [brett.oben, brett.seiten, brett.kante, brett.grenzen]) {
      expect(geo.getAttribute('position').count).toBeGreaterThan(0);
      expect(geo.getIndex()?.count ?? 0).toBeGreaterThan(0);
    }
    // Oberseite und Seiten tragen Vertexfarben, die Grenze ist ein schmales Band.
    expect(brett.oben.getAttribute('color')).toBeTruthy();
    expect(brett.seiten.getAttribute('color')).toBeTruthy();
    expect(brett.oben.getAttribute('uv')).toBeTruthy();
    // Alle Ecken der Oberseite liegen auf Y = 0 (flaches Brett).
    const pos = brett.oben.getAttribute('position');
    for (let i = 0; i < pos.count; i++) expect(pos.getY(i)).toBeCloseTo(0, 5);
    // Die Grenzlinie liegt knapp über dem Boden und ist nur wenige Zentimeter dick.
    const gpos = brett.grenzen.getAttribute('position');
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < gpos.count; i++) {
      minY = Math.min(minY, gpos.getY(i));
      maxY = Math.max(maxY, gpos.getY(i));
    }
    expect(minY).toBeCloseTo(BRETT_GRENZE_Y, 5);
    expect(maxY).toBeCloseTo(BRETT_GRENZE_Y, 5);
  });

  it('Oberseiten tragen die klare Landesfarbe als Vertexfarbe', () => {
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
    const soll = new THREE.Color('#3366cc');
    expect(col.getX(0)).toBeCloseTo(soll.r, 4);
    expect(col.getY(0)).toBeCloseTo(soll.g, 4);
    expect(col.getZ(0)).toBeCloseTo(soll.b, 4);
  });

  it('Grenzband ist schmal (42 cm breit) um den Umriss eines Quadrats', () => {
    const land: BrettLand = {
      id: 'XX',
      name: 'Testland',
      farbe: '#3366cc',
      pfad: 'M 10 10 L 40 10 L 40 30 L 10 30 Z',
      ringe: [[
        {x: -10, z: -10},
        {x: 10, z: -10},
        {x: 10, z: 10},
        {x: -10, z: 10},
      ]],
    };
    const brett = baueBrett([land]);
    const pos = brett.grenzen.getAttribute('position');
    // Kante 1 (z = -10): Band reicht von -10 - 0,21 bis -10 + 0,21.
    const zs: number[] = [];
    for (let i = 0; i < 4; i++) zs.push(pos.getZ(i));
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(BRETT_GRENZE_M, 4);
  });
});
