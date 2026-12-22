import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FAHNE_SEGMENTE,
  HAUPTSTADT_TURM_HOEHE,
  fahneWelle,
  hauptstadtFlagge,
  hausAnzahl,
  hindernisseAusStaedten,
  stadtBauteile,
  stadtRadius,
  stadtStufe,
  turmAnzahl,
  turmHoehe,
  type StadtBauteil,
} from './staedteBau.ts';
import {EUROPA_MAP} from '../lib/mapData.ts';
import {landFarbe} from './welt.ts';

test('Städte: Häuserzahl wächst mit der Stufe von Dorf bis Großstadt', () => {
  for (let s = 2; s <= 10; s++) {
    assert.ok(hausAnzahl(s) > hausAnzahl(s - 1), `Stufe ${s} muss mehr Häuser haben als ${s - 1}`);
  }
  assert.ok(hausAnzahl(1) >= 1 && hausAnzahl(1) <= 3);
  assert.ok(hausAnzahl(10) >= 25 && hausAnzahl(10) <= 40);
  // Begrenzung auf 1 bis 10.
  assert.equal(hausAnzahl(0), hausAnzahl(1));
  assert.equal(hausAnzahl(99), hausAnzahl(10));
  assert.equal(stadtStufe({einwohner: 500}), 1);
  assert.equal(stadtStufe({einwohner: 15_000_000}), 10);
  assert.equal(stadtStufe({einwohner: 500, stufe: 7}), 7);
  for (let s = 2; s <= 10; s++) assert.ok(stadtRadius(s) > stadtRadius(s - 1));
});

test('Städte: Hauptstadt hat hohen Turm und Fahne in Landesfarbe', () => {
  const hauptstadt = {
    id: 'h1',
    name: 'Hauptort',
    lat: 52.5,
    lon: 13.4,
    einwohner: 3_000_000,
    landId: 'DE',
    farbe: null,
    stufe: 8,
    capital: true,
  };
  const teile = stadtBauteile(hauptstadt);
  const fahnen = teile.filter((t) => t.art === 'fahne');
  assert.equal(fahnen.length, 1);
  assert.equal(fahnen[0].farbe, landFarbe('DE'));
  assert.ok(turmHoehe(8, true) >= HAUPTSTADT_TURM_HOEHE);
  assert.ok(turmHoehe(8, true) > turmHoehe(8, false));
  assert.ok(hindernisseAusStaedten([hauptstadt], () => ({x: 0, z: 0})).length > 0);
  const hoechstes = Math.max(...teile.filter((t) => t.art === 'koerper').map((t: StadtBauteil) => t.y + t.h));
  assert.ok(hoechstes >= HAUPTSTADT_TURM_HOEHE);

  const normal = {...hauptstadt, id: 'n1', capital: false, stufe: 4, einwohner: 50_000};
  assert.equal(stadtBauteile(normal).filter((t) => t.art === 'fahne').length, 0);
  assert.equal(hauptstadtFlagge('FR'), landFarbe('FR'));
  assert.ok(turmAnzahl(10) > turmAnzahl(5));
  assert.equal(turmAnzahl(1), 0);
});

test('Städte v4.0: große Städte bekommen eine Fahne in Landesfarbe (Einwohnerzahl der Karte)', () => {
  const gross = {id: 'g1', name: 'Grossort', lat: 50, lon: 10, einwohner: 3_000_000, landId: 'FR', farbe: null, stufe: 8, capital: false};
  const klein = {...gross, id: 'g2', stufe: 7, einwohner: 200_000};
  const grossFahnen = stadtBauteile(gross).filter((t) => t.art === 'fahne');
  assert.equal(grossFahnen.length, 1);
  assert.equal(grossFahnen[0].farbe, landFarbe('FR'));
  assert.equal(stadtBauteile(klein).filter((t) => t.art === 'fahne').length, 0);
  // Die Bevölkerungszahl im Spielstand wächst; für die Flagge zählt die feste Einwohnerzahl der Karte.
  const mitSpielstand = {...gross, stufe: 1, einwohner: 9_000_000};
  assert.equal(stadtBauteile(mitSpielstand, false, 200_000).filter((t) => t.art === 'fahne').length, 0);
  assert.equal(stadtBauteile(mitSpielstand, false, 2_000_000).filter((t) => t.art === 'fahne').length, 1);
  // Flaggen gesamt: alle Hauptstädte plus große Städte (Stufe aus der Einwohnerzahl 8 oder mehr) = 50 bis 150.
  const alle = EUROPA_MAP.cities;
  const anzahl = alle.filter((c) => c.capital || stadtStufe({einwohner: c.pop}) >= 8).length;
  assert.ok(anzahl >= 50 && anzahl <= 150, `Flaggen: ${anzahl}`);
});

test('Städte: Fahne wellt leicht und bleibt billig (wenige Eckpunkte)', () => {
  assert.ok(FAHNE_SEGMENTE >= 3 && FAHNE_SEGMENTE <= 6);
  assert.equal(fahneWelle(0, 1.7), 0);
  for (const t of [0, 0.5, 1.3, 4.2]) {
    for (const u of [0.25, 0.5, 0.75, 1]) {
      const w = fahneWelle(u, t);
      assert.ok(Number.isFinite(w) && Math.abs(w) <= 0.18, `Welle zu stark: ${w}`);
    }
  }
  assert.notEqual(fahneWelle(0.6, 0.2), fahneWelle(0.6, 1.1));
  // Hauptstadt-Turm ist niedriger und schlanker als früher.
  const hauptstadt = {id: 'h2', name: 'Hauptort', lat: 52.5, lon: 13.4, einwohner: 3_000_000, landId: 'DE', farbe: null, stufe: 8, capital: true};
  const teile = stadtBauteile(hauptstadt);
  const turm = teile.find((t) => t.art === 'koerper' && t.dx === 0 && t.dz === 0);
  assert.ok(turm);
  assert.ok(turm!.w <= 0.65 && turm!.d <= 0.65, `Turm zu breit: ${turm!.w}`);
  assert.ok(turmHoehe(8, true) < 8, `Turm zu hoch: ${turmHoehe(8, true)}`);
  const fahne = teile.find((t) => t.art === 'fahne');
  assert.ok(fahne && fahne.w <= 1.3 && fahne.h <= 0.8);
});

test('Städte: Bauteile sind deterministisch', () => {
  const stadt = {id: 'x', name: 'Xort', lat: 50, lon: 10, einwohner: 200_000, landId: 'FR', farbe: null, stufe: 6};
  assert.deepEqual(stadtBauteile(stadt), stadtBauteile(stadt));
});
