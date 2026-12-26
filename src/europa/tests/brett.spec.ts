import * as THREE from 'three';
import {describe, expect, it} from 'vitest';
import {EUROPA_MAP} from '../lib/mapData';
import {parsePath} from '../lib/geo';
import {
  BRETT_GRENZE_KARTE_M,
  BRETT_GRENZE_M,
  BRETT_GRENZE_Y,
  EROBERT_RAND_M,
  EROBERT_RAND_Y,
  baueBrett,
  baueErobertRaender,
  brettObenFarbe,
  setzeLandFarben,
  type BrettLand,
} from '../world/brett';
import {SEITEN_FAKTOR, kantenFarbe} from '../world/plattformen';
import {MIN_INSEL_FLAECHE_M2, filtereKleineRinge, kartenEinheitZuWelt, landPaletteFarbe} from '../world/welt';

function flaechen(): BrettLand[] {
  return EUROPA_MAP.countries.map((land) => {
    const ringe = parsePath(land.path)
      .filter((teile) => teile.length >= 3)
      .map((teile) => teile.map(([ex, ey]) => kartenEinheitZuWelt(ex, ey)));
    return {id: land.id, name: land.name, farbe: landPaletteFarbe(land.id), pfad: land.path, ringe};
  });
}

describe('Brett v5.5 (flache Länderfarben und schmale Grenzen)', () => {
  it('v7.2: Maße: Lauf-Grenzband schlanker, Karten-Grenzband dick und schwarz, flache Lage', () => {
    // v8.1: kraeftigere Binnengrenzen (vorher 0,9 m / 2,4 m), weiterhin nur zwischen Laendern.
    expect(BRETT_GRENZE_M).toBeGreaterThanOrEqual(1.4);
    expect(BRETT_GRENZE_M).toBeLessThanOrEqual(2);
    expect(BRETT_GRENZE_KARTE_M).toBeGreaterThanOrEqual(4);
    expect(BRETT_GRENZE_KARTE_M).toBeLessThanOrEqual(6);
    expect(BRETT_GRENZE_KARTE_M).toBeGreaterThan(BRETT_GRENZE_M * 2);
    expect(BRETT_GRENZE_Y).toBeGreaterThan(0);
    expect(BRETT_GRENZE_Y).toBeLessThan(0.1);
  });

  it('v8.0: schwarze Linie nur an Grenzen zwischen Ländern, nicht an der Küste (keine schwarzen Zacken)', () => {
    const quadrat = (id: string, x0: number, x1: number): BrettLand => ({
      id,
      name: id,
      farbe: '#3366cc',
      pfad: '',
      ringe: [[
        {x: x0, z: -5},
        {x: x1, z: -5},
        {x: x1, z: 5},
        {x: x0, z: 5},
      ]],
    });
    // Ein einzelnes Land: überall Küste, also keine schwarze Grenzlinie.
    const allein = baueBrett([quadrat('AA', -5, 5)]);
    expect(allein.grenzen.getAttribute('position').count).toBe(0);
    // Zwei Länder mit gemeinsamer Kante bei x = 0: dort entsteht die Grenzlinie.
    const zwei = baueBrett([quadrat('AA', -5, 0), quadrat('BB', 0, 5)]);
    const pos = zwei.grenzen.getAttribute('position');
    expect(pos.count).toBeGreaterThan(0);
    for (let i = 0; i < pos.count; i++) {
      expect(Math.abs(pos.getX(i))).toBeLessThan(1.2);
    }
  });

  it('v5.6: Küste in Landesfarbe – Seiten dunkler, Kante dünn und nur leicht aufgehellt (kein Sandrand)', () => {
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
    const soll = new THREE.Color('#3366cc');
    // Seitenwand: Landesfarbe mal Bandton (28 % dunkler), nicht Sandstein.
    const seite = brett.seiten.getAttribute('color');
    expect(seite.getX(0)).toBeCloseTo(soll.r * SEITEN_FAKTOR, 4);
    expect(seite.getY(0)).toBeCloseTo(soll.g * SEITEN_FAKTOR, 4);
    expect(seite.getZ(0)).toBeCloseTo(soll.b * SEITEN_FAKTOR, 4);
    // Kante: leichte Aufhellung der Landesfarbe, nicht beige-weiß.
    const kanteSoll = kantenFarbe(soll);
    const kante = brett.kante.getAttribute('color');
    expect(kante.getX(0)).toBeCloseTo(kanteSoll.r, 4);
    expect(kante.getY(0)).toBeCloseTo(kanteSoll.g, 4);
    expect(kante.getZ(0)).toBeCloseTo(kanteSoll.b, 4);
    expect(kanteSoll.b).toBeGreaterThan(kanteSoll.r);
  });

  it('v5.7: winzige Insel-Reste werden weggefiltert, der größte Ring eines Landes bleibt', () => {
    expect(MIN_INSEL_FLAECHE_M2).toBeGreaterThanOrEqual(1);
    expect(MIN_INSEL_FLAECHE_M2).toBeLessThanOrEqual(3);
    const quadrat = (cx: number, cz: number, kante: number) => [
      {x: cx - kante / 2, z: cz - kante / 2},
      {x: cx + kante / 2, z: cz - kante / 2},
      {x: cx + kante / 2, z: cz + kante / 2},
      {x: cx - kante / 2, z: cz + kante / 2},
    ];
    const gross = quadrat(0, 0, 6); // 36 m²
    const winzig = quadrat(40, 0, 1); // 1 m² (unter der Schwelle)
    const mittel = quadrat(0, 40, 3); // 9 m²
    expect(filtereKleineRinge([gross, winzig, mittel])).toEqual([gross, mittel]);
    // Ein Zwergstaat mit nur einem winzigen Ring bleibt trotzdem erhalten.
    expect(filtereKleineRinge([winzig])).toEqual([winzig]);
    // Der größte Ring bleibt auch dann, wenn alle Ringe klein sind.
    expect(filtereKleineRinge([winzig, quadrat(10, 10, 0.5)])).toEqual([winzig]);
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
    for (const geo of [brett.oben, brett.seiten, brett.kante, brett.grenzen, brett.grenzenDick]) {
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

  it('v7.2: Grenzbaender fuer Lauf- und Kartenansicht haben verschiedene Breiten', () => {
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
    // v8.0: Die schwarze Linie liegt nur an der Grenze zwischen zwei Ländern (hier x = 10).
    const nachbar: BrettLand = {...land, id: 'YY', ringe: [[
      {x: 10, z: -10},
      {x: 30, z: -10},
      {x: 30, z: 10},
      {x: 10, z: 10},
    ]]}
    const brett = baueBrett([land, nachbar]);
    const pos = brett.grenzen.getAttribute('position');
    const xs: number[] = [];
    for (let i = 0; i < 4; i++) xs.push(pos.getX(i));
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(BRETT_GRENZE_M, 4);
    // Kartenansicht: deutlich dickeres Band (2,4 m).
    const dickPos = brett.grenzenDick.getAttribute('position');
    const dxs: number[] = [];
    for (let i = 0; i < 4; i++) dxs.push(dickPos.getX(i));
    expect(Math.max(...dxs) - Math.min(...dxs)).toBeCloseTo(BRETT_GRENZE_KARTE_M, 4);
    expect(BRETT_GRENZE_KARTE_M).toBeGreaterThan(BRETT_GRENZE_M);
  });
});


describe('Brett v5.16 (Erobererfarbe, Muster-Merkmal, heller Rand)', () => {
  function zweiLaender(): BrettLand[] {
    const quadrat = (id: string, farbe: string, x0: number) => ({
      id,
      name: id,
      farbe,
      pfad: 'M 0 0 L 1 0 L 1 1 Z',
      ringe: [[
        {x: x0, z: -5},
        {x: x0 + 10, z: -5},
        {x: x0 + 10, z: 5},
        {x: x0, z: 5},
      ]],
    });
    return [quadrat('AA', '#f2a6ab', 0), quadrat('BB', '#9bd3a8', 20)];
  }

  it('faerbt nur das gewaehlte Land um und setzt das Erobert-Merkmal', () => {
    const liste = zweiLaender();
    const brett = baueBrett(liste);
    const oben = brett.oben.getAttribute('color')!;
    const erobert = brett.oben.getAttribute('aErobert')!;
    const bereichA = brett.bereiche.oben.AA;
    const bereichB = brett.bereiche.oben.BB;
    expect(bereichA.anzahl).toBeGreaterThan(0);
    expect(bereichB.anzahl).toBeGreaterThan(0);
    const aVorher = oben.getX(bereichA.start);
    const bVorher = oben.getX(bereichB.start);
    expect(erobert.getX(bereichA.start)).toBe(0);

    const geaendert = setzeLandFarben(brett, {BB: {farbe: '#3366cc', erobert: true}});
    expect(geaendert).toBe(true);
    const soll = new THREE.Color('#3366cc');
    for (let i = bereichB.start; i < bereichB.start + bereichB.anzahl; i++) {
      expect(oben.getX(i)).toBeCloseTo(soll.r, 4);
      expect(oben.getY(i)).toBeCloseTo(soll.g, 4);
      expect(oben.getZ(i)).toBeCloseTo(soll.b, 4);
      expect(erobert.getX(i)).toBe(1);
    }
    // Das andere Land bleibt unberuehrt (Farbe und Merkmal 0).
    expect(oben.getX(bereichA.start)).toBeCloseTo(aVorher, 6);
    expect(erobert.getX(bereichA.start)).toBe(0);
    // Seitenwand: Ton mal neue Farbe (dunkler), Kante: aufgehellte Farbe.
    const seiten = brett.seiten.getAttribute('color')!;
    const sB = brett.bereiche.seiten.BB;
    const ton = brett.seitenTon[sB.start];
    expect(seiten.getX(sB.start)).toBeCloseTo(ton * soll.r, 4);
    expect(seiten.getX(sB.start)).toBeLessThan(soll.r);
    const kante = brett.kante.getAttribute('color')!;
    const kB = brett.bereiche.kante.BB;
    expect(kante.getX(kB.start)).toBeGreaterThan(soll.r);
    // Unsinnige Farben werden ignoriert.
    expect(setzeLandFarben(brett, {BB: {farbe: 'rot', erobert: true}})).toBe(false);
  });

  it('baut einen hellen Rand nur um eroberte Gebiete', () => {
    const liste = zweiLaender();
    expect(EROBERT_RAND_M).toBeTruthy;
    const leer = baueErobertRaender(liste, new Set<string>());
    expect(leer.getAttribute('position').count).toBe(0);
    const rand = baueErobertRaender(liste, new Set(['BB']));
    const pos = rand.getAttribute('position');
    expect(pos.count).toBeGreaterThan(0);
    let maxZ = -Infinity;
    let minX = Infinity;
    for (let i = 0; i < pos.count; i++) {
      expect(pos.getY(i)).toBeCloseTo(EROBERT_RAND_Y, 5);
      maxZ = Math.max(maxZ, pos.getZ(i));
      minX = Math.min(minX, pos.getX(i));
    }
    // Rand liegt um das zweite Land (x 20..30), nicht um das erste (x 0..10).
    expect(minX).toBeGreaterThan(15);
    expect(maxZ).toBeGreaterThan(5);
    expect(EROBERT_RAND_M).toBeGreaterThanOrEqual(0.3);
  });
});
