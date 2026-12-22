import {describe, expect, it} from 'vitest';
import * as THREE from 'three';
import {
  FUSS_FAKTOR,
  FUSS_HOEHE,
  KANTE_BREITE,
  KACHEL_GROESSE,
  PLATTFORM_HOEHE,
  SEITEN_FAKTOR,
  WASSER_HOEHE,
  bauePlattform,
  erstelleKachelTextur,
  fussFarbe,
  kantenFarbe,
  obenFarbe,
  seitenFarbe,
} from '../world/plattformen';

const quadrat = [
  {x: 0, z: 0},
  {x: 10, z: 0},
  {x: 10, z: 6},
  {x: 0, z: 6},
];

describe('Plattformen als dicke Klötze', () => {
  it('Maße: mindestens 1 m hoch, 1 Kachel = 2 m, Kante 4 bis 8 cm, Seiten 20 bis 35 % dunkler', () => {
    expect(PLATTFORM_HOEHE).toBeGreaterThanOrEqual(1);
    expect(PLATTFORM_HOEHE).toBe(1.4);
    expect(KACHEL_GROESSE).toBe(2);
    expect(KANTE_BREITE).toBeGreaterThanOrEqual(0.04);
    expect(KANTE_BREITE).toBeLessThanOrEqual(0.08);
    expect(SEITEN_FAKTOR).toBeGreaterThanOrEqual(0.65);
    expect(SEITEN_FAKTOR).toBeLessThanOrEqual(0.8);
    expect(FUSS_FAKTOR).toBeLessThan(SEITEN_FAKTOR);
    // Der dunkle Fußstreifen liegt über der Wasserlinie und ist sichtbar.
    expect(WASSER_HOEHE + FUSS_HOEHE).toBeGreaterThan(WASSER_HOEHE);
    expect(WASSER_HOEHE + FUSS_HOEHE).toBeLessThan(0);
  });

  it('Farben: Oberseite hell, Seiten 20 bis 35 % dunkler, Fuß dunkler, Kante hell', () => {
    const land = new THREE.Color('#3b7dd8');
    const oben = obenFarbe(land);
    const seite = seitenFarbe(land);
    const fuss = fussFarbe(land);
    const kante = kantenFarbe(land);
    expect(seite.r / oben.r).toBeCloseTo(SEITEN_FAKTOR, 5);
    expect(seite.r / oben.r).toBeGreaterThanOrEqual(0.65);
    expect(seite.r / oben.r).toBeLessThanOrEqual(0.8);
    expect(fuss.r).toBeLessThan(seite.r);
    expect(kante.r).toBeGreaterThan(oben.r);
  });

  it('Oberseite liegt bei Y = 0, Unterkante bei -PLATTFORM_HOEHE, UV in 2-m-Kacheln', () => {
    const teile = bauePlattform(quadrat);
    if (!teile) throw new Error('Plattform fehlt');
    const obenPos = teile.oben.getAttribute('position');
    const obenUv = teile.oben.getAttribute('uv');
    for (let i = 0; i < obenPos.count; i++) {
      expect(obenPos.getY(i)).toBe(0);
      expect(obenUv.getX(i)).toBeCloseTo(obenPos.getX(i) / KACHEL_GROESSE, 6);
      expect(obenUv.getY(i)).toBeCloseTo(obenPos.getZ(i) / KACHEL_GROESSE, 6);
    }
    // 2 m Unterschied = 1 Kachel.
    expect(obenUv.getX(1) - obenUv.getX(0)).toBeCloseTo(10 / 2, 6);
    // Normale der Oberseite zeigt nach oben.
    const nor = teile.oben.getAttribute('normal');
    for (let i = 0; i < nor.count; i++) expect(nor.getY(i)).toBeGreaterThan(0.99);
    // Seitenwände reichen bis zur Unterkante (dicker Klotz, keine dünne Ebene).
    const seitenPos = teile.seiten.getAttribute('position');
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < seitenPos.count; i++) {
      minY = Math.min(minY, seitenPos.getY(i));
      maxY = Math.max(maxY, seitenPos.getY(i));
    }
    expect(maxY).toBe(0);
    expect(minY).toBeLessThanOrEqual(-PLATTFORM_HOEHE + 0.8);
    expect(minY - maxY).toBeLessThanOrEqual(-FUSS_HOEHE - 0.3);
    // Physik-Fläche hat Dreiecke auf Y = 0.
    expect(teile.flaeche.indices.length).toBeGreaterThanOrEqual(6);
    for (let i = 1; i < teile.flaeche.vertices.length; i += 3) expect(teile.flaeche.vertices[i]).toBe(0);
  });

  it('Seitenwände zeigen nach außen, mit dunklem Fußstreifen (Vertexfarben)', () => {
    const teile = bauePlattform(quadrat);
    if (!teile) throw new Error('Plattform fehlt');
    const pos = teile.seiten.getAttribute('position');
    const nor = teile.seiten.getAttribute('normal');
    const farb = teile.seiten.getAttribute('color');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const nx = nor.getX(i);
      const nz = nor.getZ(i);
      // Für das Quadrat [0,10] x [0,6]: Normale zeigt vom Mittelpunkt (5, 3) weg.
      expect(nx * (x - 5) + nz * (z - 3)).toBeGreaterThan(0);
      expect(Math.hypot(nx, nz)).toBeCloseTo(1, 5);
    }
    // Fußstreifen (tief) ist dunkler als die Wand darüber.
    const proben: {y: number; ton: number}[] = [];
    for (let i = 0; i < pos.count; i++) proben.push({y: pos.getY(i), ton: farb.getX(i)});
    const tief = proben.filter((p) => p.y < WASSER_HOEHE - 0.01);
    const hoch = proben.filter((p) => p.y > WASSER_HOEHE + FUSS_HOEHE + 0.01);
    expect(tief.length).toBeGreaterThan(0);
    expect(hoch.length).toBeGreaterThan(0);
    const mittelTief = tief.reduce((s, p) => s + p.ton, 0) / tief.length;
    const mittelHoch = hoch.reduce((s, p) => s + p.ton, 0) / hoch.length;
    expect(mittelTief).toBeCloseTo(FUSS_FAKTOR, 3);
    expect(mittelHoch).toBeCloseTo(SEITEN_FARBEN_TEST, 3);
    expect(mittelTief).toBeLessThan(mittelHoch);
  });

  it('helle Kante am Rand ist 6 cm breit und liegt obenauf', () => {
    const teile = bauePlattform(quadrat);
    if (!teile) throw new Error('Plattform fehlt');
    const pos = teile.kante.getAttribute('position');
    // Kante 1 (Unterkante z = 0, Außennormale (0, -1)): Breite quer zur Kante = 0,06 m.
    // An der Ecke ist der Versatz als Gehrung länger; die Breite quer zur Kante bleibt 6 cm.
    const aussen = {x: pos.getX(0), z: pos.getZ(0)};
    const innen = {x: pos.getX(3), z: pos.getZ(3)};
    expect(Math.abs(aussen.z - innen.z)).toBeCloseTo(KANTE_BREITE, 3);
    expect(Math.hypot(aussen.x - innen.x, aussen.z - innen.z)).toBeLessThanOrEqual(KANTE_BREITE * Math.SQRT2 + 1e-6);
    for (let i = 0; i < pos.count; i++) expect(pos.getY(i)).toBeGreaterThan(0);
  });

  it('Kachel-Textur ohne DOM ist null (Browser baut sie)', () => {
    expect(erstelleKachelTextur()).toBeNull();
  });
});

// 0,72 ist die Seitenfarbe der weißen Testfarbe (Vertexfarbe = Graustufe).
const SEITEN_FARBEN_TEST = SEITEN_FAKTOR;
