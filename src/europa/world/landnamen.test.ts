import assert from 'node:assert/strict';
import test from 'node:test';
import {EUROPA_MAP} from '../lib/mapData.ts';
import {
  LAND_SCHRIFT_FERN_BLASS,
  LAND_SCHRIFT_MAX_HOEHE,
  LAND_SCHRIFT_MAX_BREITE,
  LAND_SCHRIFT_MIN_HOEHE,
  LAND_SCHRIFT_NAH_WEG,
  landSchriftBreite,
  landSchriftDarstellung,
  landSchriftHoehe,
  landSchriftSegmente,
  landSchriftText,
  punktImLand,
  teileLandname,
} from './landnamen.ts';
import {WELT_SKALA, landFlaeche} from './welt.ts';

test('Länderschrift: teilt Namen in 3 bis 5 Buchstaben je Schriftzug', () => {
  assert.deepEqual(teileLandname('DEUTSCHLAND'), ['DEUT', 'SCHL', 'AND']);
  assert.deepEqual(teileLandname('FRANKREICH'), ['FRANK', 'REICH']);
  assert.deepEqual(teileLandname('POLEN'), ['POLEN']);
  for (const land of EUROPA_MAP.countries) {
    const text = landSchriftText(land.id, land.name);
    for (const teil of teileLandname(text)) {
      assert.ok(teil.length >= 3 && teil.length <= 6, `${land.name}: ${teil}`);
      if (text.length !== 6) assert.ok(teil.length <= 5, `${land.name}: ${teil}`);
    }
  }
});

test('Länderschrift: Buchstabenhöhe liegt immer zwischen 5 und 13 m', () => {
  assert.equal(LAND_SCHRIFT_MIN_HOEHE, 5);
  assert.equal(LAND_SCHRIFT_MAX_HOEHE, 13);
  for (const [bw, bh, len] of [[113, 156, 4], [276, 322, 5], [31, 30, 5], [9, 14, 5], [20, 20, 3]]) {
    const h = landSchriftHoehe(bw, bh, len);
    assert.ok(h >= 5 && h <= 13, `${bw}x${bh} / ${len}: ${h}`);
  }
  assert.ok(landSchriftBreite(5, 5) <= LAND_SCHRIFT_MAX_BREITE + 0.5);
});

test('Länderschrift: Schriftgröße und Deckkraft je Kameraabstand', () => {
  const nah = landSchriftDarstellung(LAND_SCHRIFT_NAH_WEG - 1);
  assert.equal(nah.sichtbar, false);
  assert.equal(nah.deckkraft, 0);
  const mittel = landSchriftDarstellung(90);
  const fern = landSchriftDarstellung(LAND_SCHRIFT_FERN_BLASS + 200);
  assert.equal(mittel.sichtbar, true);
  assert.equal(fern.sichtbar, true);
  // Fern: blasser und etwas größer, aber nie unsichtbar.
  assert.ok(fern.deckkraft < mittel.deckkraft);
  assert.ok(fern.deckkraft > 0.1 && mittel.deckkraft < 0.75);
  assert.ok(fern.groesse > mittel.groesse && fern.groesse <= 1.15);
  assert.equal(landSchriftDarstellung(Number.NaN).sichtbar, false);
});

test('Länderschrift: große Länder haben 2 bis 3 Schriftzüge im eigenen Land', () => {
  const gross = ['DE', 'FR', 'ES', 'IT', 'PL', 'GB', 'SE', 'NO', 'UA'];
  for (const id of gross) {
    const land = EUROPA_MAP.countries.find((c) => c.id === id);
    assert.ok(land, id);
    const flaeche = landFlaeche(land.path);
    assert.ok(flaeche, id);
    const segmente = landSchriftSegmente(land.id, land.name, land.path, flaeche);
    const text = landSchriftText(land.id, land.name);
    // Namen mit 5 oder 6 Buchstaben bleiben ein Schriftzug, längere werden geteilt.
    if (text.length >= 7) assert.ok(segmente.length >= 2 && segmente.length <= 3, `${id}: ${segmente.length}`);
    else assert.ok(segmente.length >= 1, `${id}: ${segmente.length}`);
    for (const s of segmente) {
      assert.ok(s.text.length >= 3 && s.text.length <= 5, `${id}: ${s.text}`);
      assert.ok(s.hoehe >= 5 && s.hoehe <= 13, `${id}: Höhe ${s.hoehe}`);
      assert.ok(punktImLand(land.path, s.cx, s.cy), `${id}: ${s.text} liegt nicht im Land`);
    }
    if (segmente.length >= 2) {
      const a = segmente[0];
      const b = segmente[segmente.length - 1];
      const abstand = Math.hypot((a.cx - b.cx) * WELT_SKALA, (a.cy - b.cy) * WELT_SKALA);
      assert.ok(abstand > 8, `${id}: Schriftzüge liegen zu nah beieinander (${abstand})`);
    }
  }
});

test('Länderschrift: alle Schriftzüge liegen im eigenen Land und sind lesbar groß', () => {
  let anzahl = 0;
  for (const land of EUROPA_MAP.countries) {
    for (const s of landSchriftSegmente(land.id, land.name, land.path)) {
      anzahl += 1;
      assert.ok(s.hoehe >= 5 && s.hoehe <= 13, `${land.id}: ${s.hoehe}`);
      assert.ok(punktImLand(land.path, s.cx, s.cy), `${land.id}: ${s.text} außerhalb`);
    }
  }
  assert.ok(anzahl > 60, `nur ${anzahl} Schriftzüge`);
});
