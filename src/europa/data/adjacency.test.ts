import assert from 'node:assert/strict';
import test from 'node:test';
import { COUNTRIES } from './countries.ts';
import {
  ISLAND_COUNTRIES,
  LAND_BORDERS,
  OUTSIDE_BORDERS,
  SEA_ROUTES,
  getAllNeighbors,
  getLandNeighbors,
  getOutsideNeighbors,
  getSeaNeighbors,
  hasLandBorder,
  isIsland,
} from './adjacency.ts';

const IDS = new Set(COUNTRIES.map((c) => c.iso2));

test('Landgrenzen sind symmetrisch und widerspruchsfrei', () => {
  for (const [a, list] of Object.entries(LAND_BORDERS)) {
    assert.ok(IDS.has(a), `unbekanntes Land: ${a}`);
    assert.equal(new Set(list).size, list.length, `${a}: doppelte Nachbarn`);
    for (const b of list) {
      assert.ok(IDS.has(b), `${a}: Nachbar ${b} existiert nicht`);
      assert.notEqual(a, b, `${a}: grenzt an sich selbst`);
      assert.ok(hasLandBorder(b, a), `${b} fehlt die Gegenrichtung zu ${a}`);
      assert.ok(getLandNeighbors(b).includes(a), `${b}: Gegenrichtung fehlt (${a})`);
    }
  }
});

test('jedes Land hat Nachbarn (Land oder See), Inseln nur See', () => {
  for (const c of COUNTRIES) {
    const all = getAllNeighbors(c.iso2);
    assert.ok(all.length > 0, `${c.iso2}: keine Nachbarn`);
    if (isIsland(c.iso2)) {
      assert.deepEqual(getLandNeighbors(c.iso2), [], `${c.iso2}: Insel mit Landgrenze`);
      assert.ok(getSeaNeighbors(c.iso2).length > 0, `${c.iso2}: Insel ohne Seeweg`);
    } else {
      assert.ok(getLandNeighbors(c.iso2).length > 0, `${c.iso2}: keine Landgrenze`);
    }
  }
});

test('Seewege sind gültig und nur für Inseln eingetragen', () => {
  for (const [a, list] of Object.entries(SEA_ROUTES)) {
    assert.ok(IDS.has(a), `unbekannt: ${a}`);
    assert.ok(isIsland(a), `${a} ist keine Insel, hat aber Seewege`);
    assert.equal(new Set(list).size, list.length, `${a}: doppelte Seewege`);
    for (const b of list) {
      assert.ok(IDS.has(b), `${a}: Seeweg zu unbekanntem Land ${b}`);
      assert.notEqual(a, b, `${a}: Seeweg zu sich selbst`);
      assert.ok(!getLandNeighbors(a).includes(b), `${a}: ${b} ist schon Landnachbar`);
    }
  }
  for (const c of ISLAND_COUNTRIES) {
    assert.ok(SEA_ROUTES[c]?.length > 0, `${c}: keine Seewege eingetragen`);
  }
});

test('Russland (inkl. Kaliningrad) und Türkei haben die richtigen Grenzen', () => {
  const ru = getLandNeighbors('ru');
  for (const n of ['pl', 'lt', 'fi', 'no', 'ee', 'lv', 'ua', 'by']) {
    assert.ok(ru.includes(n), `Russland fehlt ${n}`);
    assert.ok(hasLandBorder(n, 'ru'), `${n} fehlt Russland`);
  }
  const tr = getLandNeighbors('tr');
  assert.deepEqual([...tr].sort(), ['bg', 'gr']);
  assert.ok(getOutsideNeighbors('tr').length > 0, 'Türkei: Nachbarn ausserhalb fehlen');
  assert.ok(getOutsideNeighbors('ru').length > 0, 'Russland: Nachbarn ausserhalb fehlen');
});

test('Nachbarn ausserhalb Europas sind getrennt und überschneiden sich nicht', () => {
  for (const [a, list] of Object.entries(OUTSIDE_BORDERS)) {
    assert.ok(IDS.has(a), `unbekannt: ${a}`);
    assert.equal(new Set(list).size, list.length, `${a}: doppelte Einträge`);
    for (const b of list) {
      assert.match(b, /^[a-z]{2}$/, `${a}: ungültiger Code ${b}`);
      assert.notEqual(a, b, `${a}: ausserhalb von sich selbst`);
      assert.ok(!IDS.has(b), `${a}: ${b} ist Teil der Europa-Karte, gehört nicht nach aussen`);
      assert.ok(!getLandNeighbors(a).includes(b), `${a}: ${b} doppelt (Land + aussen)`);
    }
  }
});
