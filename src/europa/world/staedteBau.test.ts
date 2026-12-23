import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hausAnzahl,
  hindernisseAusStaedten,
  stadtBauteile,
  stadtHoehe,
  stadtRadius,
  stadtStufe,
  type StadtBauteil,
} from './staedteBau.ts';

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

test('Städte v5.5: schlichte Städte – nur kleine Häuser, keine Türme und keine Fahnen', () => {
  for (let s = 1; s <= 10; s++) {
    const id = 't' + s;
    const stadt = {id, name: 'Ort' + s, lat: 50, lon: 10, einwohner: 200_000, landId: 'FR', farbe: null, stufe: s, capital: false};
    const teile = stadtBauteile(stadt);
    const haeuser = teile.filter((t) => t.art === 'koerper');
    const daecher = teile.filter((t) => t.art === 'dach');
    assert.equal(haeuser.length, hausAnzahl(s), `Stufe ${s}: Häuserzahl bleibt wie sie ist`);
    assert.equal(daecher.length, hausAnzahl(s), `Stufe ${s}: ein Dach je Haus`);
    // Keine Türme: alle Häuser sind niedrig (unter 2,2 m), keine hohen Säulen.
    for (const t of haeuser) {
      assert.ok(t.h < 2.2, `Stufe ${s}: Haus zu hoch (${t.h})`);
      assert.ok(t.w <= 0.9 && t.d <= 0.9);
    }
    // Das Namensschild hängt nicht mehr an einem hohen Turm.
    assert.ok(stadtHoehe(stadt) < 2.5);
  }
});

test('Städte v5.5: Hauptstadt hat dieselben schlichten Häuser und keine Sonderbauten', () => {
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
  const arten = new Set(teile.map((t: StadtBauteil) => t.art));
  assert.deepEqual([...arten].sort(), ['dach', 'koerper']);
  assert.equal(teile.filter((t) => t.art === 'koerper').length, hausAnzahl(8));
  assert.ok(hindernisseAusStaedten([hauptstadt], () => ({x: 0, z: 0})).length > 0);
  // Jedes Hindernis ist niedrig (nur Häuser, keine Türme).
  for (const h of hindernisseAusStaedten([hauptstadt], () => ({x: 0, z: 0}))) {
    assert.ok(h.h < 2.5, `Hindernis zu hoch: ${h.h}`);
  }
});

test('Städte: Bauteile sind deterministisch', () => {
  const stadt = {id: 'x', name: 'Xort', lat: 50, lon: 10, einwohner: 200_000, landId: 'FR', farbe: null, stufe: 6};
  assert.deepEqual(stadtBauteile(stadt), stadtBauteile(stadt));
});
