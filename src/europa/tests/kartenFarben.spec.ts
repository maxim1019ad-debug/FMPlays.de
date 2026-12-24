import {describe, expect, it} from 'vitest';
import {EUROPA_MAP} from '../lib/mapData';
import {getLandNeighbors} from '../data/adjacency';
import {
  NACHBAR_FARBABSTAND,
  buildNationColors,
  farbtonAbstand,
  hexFarbton,
} from '../game/uiModel';
import {LAND_PALETTE, landPaletteFarbe} from '../world/welt';
import {besitzFuerLaender, kartenFarbe} from '../world/landFarben';

/** Alle Landnachbar-Paare (jedes Paar einmal, Großbuchstaben). */
function nachbarPaare(): [string, string][] {
  const ids = new Set(EUROPA_MAP.countries.map((c) => c.id));
  const paare: [string, string][] = [];
  for (const land of EUROPA_MAP.countries) {
    for (const n of getLandNeighbors(land.id.toLowerCase())) {
      const u = n.toUpperCase();
      if (ids.has(u) && land.id < u) paare.push([land.id, u]);
    }
  }
  return paare;
}

describe('Kartenfarben v5.16 (Nachbarn und eroberte Gebiete klar unterscheidbar)', () => {
  it('Kartenpalette hat 12 verschiedene Farben, Nachbarn bekommen nie dieselbe', () => {
    expect(new Set(LAND_PALETTE).size).toBe(LAND_PALETTE.length);
    expect(LAND_PALETTE.length).toBeGreaterThanOrEqual(8);
    const paare = nachbarPaare();
    expect(paare.length).toBeGreaterThan(50);
    for (const [a, b] of paare) {
      expect(landPaletteFarbe(a), `${a}/${b}`).not.toBe(landPaletteFarbe(b));
    }
  });

  it('Nationenfarben: alle 47 verschieden, Nachbarn mit klarem Farbtonabstand', () => {
    const ids = EUROPA_MAP.countries.map((c) => c.id);
    for (const spieler of ['DE', 'FR', 'PL']) {
      const farben = buildNationColors(ids, spieler);
      expect(new Set(Object.values(farben)).size).toBe(ids.length);
      for (const [a, b] of nachbarPaare()) {
        expect(farben[a], `${a}/${b}`).not.toBe(farben[b]);
        const abstand = farbtonAbstand(hexFarbton(farben[a]), hexFarbton(farben[b]));
        expect(abstand, `${a}/${b}: ${farben[a]} vs ${farben[b]}`).toBeGreaterThanOrEqual(NACHBAR_FARBABSTAND);
      }
    }
  });

  it('erobertes Land nimmt die Farbe des Eroberers an und ist als erobert markiert', () => {
    const farben = {DE: '#ffd45c', FR: '#3355cc', PL: '#cc3355'};
    const staedte = [
      {countryId: 'DE', ownerId: 'DE', istHauptstadt: true},
      {countryId: 'FR', ownerId: 'DE', istHauptstadt: true},
      {countryId: 'FR', ownerId: 'FR'},
      {countryId: 'PL', ownerId: 'PL', istHauptstadt: true},
    ];
    const besitz = besitzFuerLaender(['DE', 'FR', 'PL', 'IT'], staedte, farben);
    // Deutschland: eigen, unveraendert.
    expect(besitz.DE).toMatchObject({besitzer: 'DE', farbe: kartenFarbe(farben.DE), erobert: false});
    // Frankreich: Hauptstadt Paris gehoert Deutschland -> Erobererfarbe, Muster an.
    expect(besitz.FR).toMatchObject({besitzer: 'DE', farbe: kartenFarbe(farben.DE), erobert: true});
    expect(besitz.FR.farbe).not.toBe(besitz.PL.farbe);
    // Polen: eigen.
    expect(besitz.PL).toMatchObject({besitzer: 'PL', erobert: false});
    // Italien ohne Staedte: Kartenfarbe, kein Besitzer.
    expect(besitz.IT).toMatchObject({besitzer: null, erobert: false, farbe: landPaletteFarbe('IT')});
    // Erobererfarbe ist heller als die reine Nationenfarbe, aber klar verschieden.
    expect(kartenFarbe('#000000')).not.toBe('#000000');
    expect(kartenFarbe('#ffd45c')).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('ohne Hauptstadt entscheidet die Mehrheit der Staedte', () => {
    const farben = {DE: '#ffd45c', FR: '#3355cc'};
    const staedte = [
      {countryId: 'FR', ownerId: 'FR'},
      {countryId: 'FR', ownerId: 'FR'},
      {countryId: 'FR', ownerId: 'DE'},
    ];
    expect(besitzFuerLaender(['FR'], staedte, farben).FR).toMatchObject({besitzer: 'FR', erobert: false});
    staedte.push({countryId: 'FR', ownerId: 'DE'});
    // Gleichstand 2:2 -> alphabetisch ("DE" vor "FR").
    expect(besitzFuerLaender(['FR'], staedte, farben).FR).toMatchObject({besitzer: 'DE', erobert: true});
  });

  it('ohne bekannte Nationenfarbe bleibt die Kartenfarbe', () => {
    const besitz = besitzFuerLaender(['DE'], [{countryId: 'DE', ownerId: 'DE', istHauptstadt: true}], {});
    expect(besitz.DE).toMatchObject({besitzer: 'DE', erobert: false, farbe: landPaletteFarbe('DE')});
  });
});
