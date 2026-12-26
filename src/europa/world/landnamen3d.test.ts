import assert from 'node:assert/strict';
import test from 'node:test';
import {EUROPA_MAP} from '../lib/mapData.ts';
import {parsePath} from '../lib/geo.ts';
import {LANDNAME_ATLAS, LANDNAME_KLEIN_MIN_HOEHE, LANDNAME_MAX_HOEHE, landnamePlatz, landnamenPlaetze} from './landnamen3d.ts';
import {WELT_SKALA, weltMasse} from './welt.ts';

const laender = EUROPA_MAP.countries.map((l) => ({id: l.id, name: l.name, pfad: l.path}));

test('Ländernamen v7.1: gemeinsamer 2048er-Atlas für alle Namen', () => {
  assert.equal(LANDNAME_ATLAS.spalten * LANDNAME_ATLAS.zelleBreite, 2048);
  assert.equal(LANDNAME_ATLAS.zeilen * LANDNAME_ATLAS.zelleHoehe, 2048);
  assert.ok(LANDNAME_ATLAS.spalten * LANDNAME_ATLAS.zeilen >= laender.length);
});

test('Ländernamen v5.12: große, gerade Namen für die meisten Länder', () => {
  const plaetze = landnamenPlaetze(laender);
  assert.ok(plaetze.length >= 38, `nur ${plaetze.length} Namen`);
  assert.ok(plaetze.length <= LANDNAME_ATLAS.spalten * LANDNAME_ATLAS.zeilen);
  const ids = new Set(plaetze.map((p) => p.id));
  for (const id of ['DE', 'FR', 'ES', 'IT', 'PL', 'SE', 'NO', 'FI', 'UA', 'RU', 'TR', 'GB']) {
    assert.ok(ids.has(id), `kein Name für ${id}`);
  }
  // v5.2: Auch die Zwergstaaten haben einen Namen.
  for (const id of ['AD', 'MC', 'LI', 'SM', 'VA', 'MT']) {
    assert.ok(ids.has(id), `kein Name für Zwergstaat ${id}`);
  }
  // Zellen sind eindeutig.
  assert.equal(new Set(plaetze.map((p) => p.zelle)).size, plaetze.length);
});

test('Ländernamen v5.12: Namen sind groß, gerade und liegen im Land (nicht im Meer)', () => {
  const {halbBreite, halbTiefe} = weltMasse();
  const platzDE = landnamePlatz(laender.find((l) => l.id === 'DE')!, 0);
  assert.ok(platzDE);
  assert.equal(platzDE.text, 'DEUTSCHLAND');
  // v5.7: dichter Maßstab (6 m je Breitengrad) – die Namen sind kleiner, aber weiter groß.
  assert.ok(platzDE.hoeheBuchstabe >= 2.5, `DE nur ${platzDE.hoeheBuchstabe} m hoch`);
  // v5.12: alle Namen liegen gerade und flach (kein Bogen) wie "DEUTSCHLAND".
  assert.equal(platzDE.bogen, 0);
  assert.ok(platzDE.breite > 30);
  // Leserichtung ist entweder West->Ost oder Süd->Nord, nie schräg.
  for (const r of [platzDE.richtung, landnamePlatz(laender.find((l) => l.id === 'NO')!, 1)!.richtung]) {
    assert.ok((r.x === 1 && r.z === 0) || (r.x === 0 && r.z === -1));
  }
  const platzNO = landnamePlatz(laender.find((l) => l.id === 'NO')!, 1);
  assert.ok(platzNO && platzNO.hoeheBuchstabe >= 1.5);

  for (const p of landnamenPlaetze(laender)) {
    assert.equal(p.bogen, 0, `${p.id}: Bogen ${p.bogen}`);
    assert.ok(p.hoeheBuchstabe >= LANDNAME_KLEIN_MIN_HOEHE && p.hoeheBuchstabe <= LANDNAME_MAX_HOEHE, `${p.id}: Höhe ${p.hoeheBuchstabe}`);
    assert.ok(p.text.length >= 3, `${p.id}: ${p.text}`);
    assert.ok(Math.abs(p.cx) <= halbBreite && Math.abs(p.cz) <= halbTiefe, `${p.id}: außerhalb der Karte`);
    assert.ok(p.breite > 0 && p.hoehe > 0);
    assert.ok(Math.abs(Math.hypot(p.richtung.x, p.richtung.z) - 1) < 1e-6);
    assert.ok(Math.abs(Math.hypot(p.oben.x, p.oben.z) - 1) < 1e-6);
    assert.ok(p.richtung.x * p.oben.x + p.richtung.z * p.oben.z === 0);
  }
  // Text ohne Leerzeichen und in Großbuchstaben.
  for (const p of landnamenPlaetze(laender)) {
    assert.ok(!/\s/.test(p.text), `${p.id}: Leerzeichen in "${p.text}"`);
    assert.equal(p.text, p.text.toUpperCase());
  }
  void parsePath;
  void WELT_SKALA;
});
