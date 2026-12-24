import {describe, expect, it} from 'vitest';
import {
  BEWEGUNGS_SCHILDER_MAX,
  rechteckeUeberlappen,
  waehleBewegungsSchilder,
  type SchildKandidat,
} from '../world/bewegungsSchilder';

const flaeche = {breite: 390, hoehe: 844, randOben: 64, randUnten: 96};

function k(id: string, x: number, y: number, wichtigkeit: number): SchildKandidat {
  return {id, x, y, breitePx: 102, hoehePx: 34, wichtigkeit};
}

describe('Bewegungs-Schilder v5.16 (viele Bewegungen lesbar halten)', () => {
  it('waehlt wichtigste zuerst und laesst Schilder ohne Ueberlappung', () => {
    const kandidaten = [k('klein', 100, 400, 10), k('gross', 100, 405, 1000), k('weit', 300, 400, 500)];
    const plaetze = waehleBewegungsSchilder(kandidaten, flaeche);
    expect(plaetze.map((p) => p.id)).toEqual(['gross', 'weit']);
    for (let a = 0; a < plaetze.length; a++) {
      for (let b = a + 1; b < plaetze.length; b++) {
        expect(rechteckeUeberlappen(plaetze[a], plaetze[b])).toBe(false);
      }
    }
  });

  it('blendet Schilder ausserhalb des Bildes und hinter HUD-Raendern aus', () => {
    const plaetze = waehleBewegungsSchilder(
      [k('links', 20, 400, 100), k('rechts', 380, 400, 90), k('oben', 195, 80, 80), k('unten', 195, 820, 70), k('mitte', 195, 400, 60)],
      flaeche,
    );
    expect(plaetze.map((p) => p.id)).toEqual(['mitte']);
  });

  it('begrenzt die Anzahl und ist deterministisch', () => {
    const viele: SchildKandidat[] = [];
    for (let i = 0; i < 80; i++) {
      viele.push(k(`b${i}`, 60 + (i % 8) * 38, 120 + Math.floor(i / 8) * 44, 100 - i));
    }
    const plaetze = waehleBewegungsSchilder(viele, flaeche);
    expect(plaetze.length).toBeGreaterThan(0);
    expect(plaetze.length).toBeLessThanOrEqual(BEWEGUNGS_SCHILDER_MAX);
    expect(waehleBewegungsSchilder(viele, flaeche).map((p) => p.id)).toEqual(plaetze.map((p) => p.id));
    // Jedes Schild liegt im Bild und ueberlappt keins.
    for (let a = 0; a < plaetze.length; a++) {
      expect(plaetze[a].links).toBeGreaterThanOrEqual(2);
      expect(plaetze[a].rechts).toBeLessThanOrEqual(flaeche.breite - 2);
      expect(plaetze[a].oben).toBeGreaterThanOrEqual(flaeche.randOben);
      expect(plaetze[a].unten).toBeLessThanOrEqual(flaeche.hoehe - flaeche.randUnten);
      for (let b = a + 1; b < plaetze.length; b++) expect(rechteckeUeberlappen(plaetze[a], plaetze[b])).toBe(false);
    }
  });

  it('Unsinn wird uebersprungen', () => {
    expect(waehleBewegungsSchilder([], flaeche)).toEqual([]);
    expect(waehleBewegungsSchilder([{id: 'x', x: NaN, y: 100, breitePx: 100, hoehePx: 30, wichtigkeit: 1}], flaeche)).toEqual([]);
  });
});
