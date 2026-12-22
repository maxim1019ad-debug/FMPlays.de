import assert from 'node:assert/strict';
import test from 'node:test';
import {biomArt, biomFarbe, biomGewichte} from './biome.ts';
import {REGION_LINIEN} from './regionen.ts';
import {EUROPA_MAP} from '../lib/mapData.ts';

test('Biome v5.0: Schnee, Sand, Wiese und Steppe sind unterscheidbar', () => {
  // Schnee: Nordschweden, Alpen, Island.
  assert.equal(biomArt(18.0, 67.0), 'schnee');
  assert.equal(biomArt(10.0, 46.8), 'schnee');
  assert.equal(biomArt(-18.5, 65.0), 'schnee');
  // Sand: Spanien, Süditalien, Griechenland.
  assert.equal(biomArt(-3.7, 40.4), 'sand');
  assert.equal(biomArt(16.5, 40.6), 'sand');
  assert.equal(biomArt(23.7, 38.0), 'sand');
  // Wiese: Deutschland, Frankreich, Polen.
  assert.equal(biomArt(10.4, 51.2), 'wiese');
  assert.equal(biomArt(2.3, 48.9), 'wiese');
  assert.equal(biomArt(19.5, 52.2), 'wiese');
  // Steppe: Ukraine, Südrussland.
  assert.equal(biomArt(31.2, 49.5), 'steppe');
  assert.equal(biomArt(40.0, 48.0), 'steppe');
  // Gewichte summieren sich immer auf 1.
  for (const [lon, lat] of [[10, 50], [18, 67], [-3.7, 40.4], [31, 49.5], [10, 46.8]]) {
    const g = biomGewichte(lon, lat);
    const summe = g.schnee + g.sand + g.wiese + g.steppe;
    assert.ok(Math.abs(summe - 1) < 1e-6, `${lon}/${lat}: ${summe}`);
  }
  // Farben liegen in der Nähe der jeweiligen Biomfarbe (Schnee hell, Wiese grün, Sand warm).
  const schnee = biomFarbe(18, 67);
  const wiese = biomFarbe(10.4, 51.2);
  const sand = biomFarbe(-3.7, 40.4);
  assert.ok(schnee.r > 200 && schnee.g > 200 && schnee.b > 220);
  assert.ok(wiese.g > wiese.b + 30);
  assert.ok(sand.r > sand.b + 40);
});

test('Regionslinien v5.0: viele dünne Linien in Europa, alle mit bekanntem Land', () => {
  assert.ok(REGION_LINIEN.length >= 30, `nur ${REGION_LINIEN.length} Regionslinien`);
  const ids = new Set(EUROPA_MAP.countries.map((c) => c.id));
  for (const linie of REGION_LINIEN) {
    assert.ok(ids.has(linie.landId), `unbekanntes Land: ${linie.landId}`);
    assert.ok(linie.punkte.length >= 2);
    for (const [lon, lat] of linie.punkte) {
      assert.ok(lon >= EUROPA_MAP.view.lonMin && lon <= EUROPA_MAP.view.lonMax, `${lon}`);
      assert.ok(lat >= EUROPA_MAP.view.latMin && lat <= EUROPA_MAP.view.latMax, `${lat}`);
    }
  }
});
