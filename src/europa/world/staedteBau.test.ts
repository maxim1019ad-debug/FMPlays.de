import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HAUPTSTADT_TURM_HOEHE,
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

  const normal = {...hauptstadt, id: 'n1', capital: false, stufe: 1, einwohner: 50_000};
  assert.equal(stadtBauteile(normal).filter((t) => t.art === 'fahne').length, 0);
  assert.equal(hauptstadtFlagge('FR'), landFarbe('FR'));
});

test('Städte v4.1: je Stufe mehr – 1 Turm bei Stufe 1-2, 2 Türme + Flagge bei Stufe 3-4, 3 Türme ab Stufe 5', () => {
  assert.equal(turmAnzahl(1), 1);
  assert.equal(turmAnzahl(2), 1);
  assert.equal(turmAnzahl(3), 2);
  assert.equal(turmAnzahl(4), 2);
  assert.equal(turmAnzahl(5), 3);
  assert.equal(turmAnzahl(10), 3);
  for (let s = 1; s <= 10; s++) {
    const id = 't' + s;
    const stadt = {id, name: 'Ort' + s, lat: 50, lon: 10, einwohner: 200_000, landId: 'FR', farbe: null, stufe: s, capital: false};
    const teile = stadtBauteile(stadt);
    const haeuser = teile.filter((t) => t.art === 'koerper' && !t.turm).length;
    const tuerme = teile.filter((t) => t.art === 'koerper' && t.turm).length;
    const fahnen = teile.filter((t) => t.art === 'fahne');
    assert.equal(haeuser, hausAnzahl(s), `Stufe ${s}: Häuserzahl bleibt wie sie ist`);
    assert.equal(tuerme, turmAnzahl(s), `Stufe ${s}: Türme`);
    if (s <= 2) assert.equal(fahnen.length, 0, `Stufe ${s}: keine Flagge`);
    else {
      assert.equal(fahnen.length, 1, `Stufe ${s}: eine Flagge`);
      assert.equal(fahnen[0].farbe, landFarbe('FR'));
    }
    // Fahne steht auf einem Turm (nicht auf einem Haus).
    if (s >= 3) {
      const turmHoehen = teile.filter((t) => t.art === 'koerper' && t.turm).map((t) => t.y + t.h);
      assert.ok(fahnen[0].y <= Math.max(...turmHoehen) + 0.5, `Stufe ${s}: Fahne über dem höchsten Turm`);
    }
  }
});

test('Städte v4.1: Flaggen stehen still (keine Wellen-Funktion mehr) und der Hauptstadt-Turm ist schlank', () => {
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
