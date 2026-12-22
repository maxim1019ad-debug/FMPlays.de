import assert from 'node:assert/strict';
import test from 'node:test';
import {EUROPA_MAP} from '../lib/mapData.ts';
import {erstelleLandPruefer, weltMasse} from './welt.ts';
import {
  GEWAESSER_Y,
  KARTEN_FJORDE,
  KARTEN_FLUESSE,
  KARTEN_SEEN,
  baueGewaesserNetz,
  gewaesserUebersicht,
  glaetteLinie,
  seeRing,
} from './gewaesser.ts';

test('Gewässer v5.0: Flüsse, Seen und Fjorde für Skandinavien, Alpen und Osteuropa', () => {
  const u = gewaesserUebersicht();
  assert.ok(KARTEN_FLUESSE.length >= 30, `nur ${KARTEN_FLUESSE.length} Flüsse`);
  assert.ok(KARTEN_SEEN.length >= 24, `nur ${KARTEN_SEEN.length} Seen`);
  assert.ok(KARTEN_FJORDE.length >= 5, `nur ${KARTEN_FJORDE.length} Fjorde`);
  // Skandinavien
  for (const name of ['Glomma', 'Göta älv', 'Dalälven', 'Torne älv']) assert.ok(u.fluesse.includes(name), name);
  for (const name of ['Vänern', 'Vättern', 'Mälaren', 'Saimaa']) assert.ok(u.seen.includes(name), name);
  assert.ok(u.fjorde.includes('Sognefjord'));
  // Alpen
  for (const name of ['Rhein', 'Rhone', 'Inn', 'Po', 'Donau']) assert.ok(u.fluesse.includes(name), name);
  for (const name of ['Genfersee', 'Bodensee', 'Gardasee']) assert.ok(u.seen.includes(name), name);
  // Osteuropa
  for (const name of ['Wolga', 'Dnepr', 'Don', 'Weichsel', 'Oder', 'Düna']) assert.ok(u.fluesse.includes(name), name);
  for (const name of ['Ladogasee', 'Onegasee', 'Peipussee']) assert.ok(u.seen.includes(name), name);
});

test('Gewässer v5.0: alle Punkte liegen auf der Karte, Linien werden geglättet', () => {
  const {lonMin, lonMax, latMin, latMax} = EUROPA_MAP.view;
  const pruefe = (punkte: readonly [number, number][], was: string): void => {
    for (const [lon, lat] of punkte) {
      assert.ok(lon >= lonMin && lon <= lonMax, `${was}: Länge ${lon}`);
      assert.ok(lat >= latMin && lat <= latMax, `${was}: Breite ${lat}`);
    }
  };
  for (const f of KARTEN_FLUESSE) pruefe(f.punkte, f.name);
  for (const f of KARTEN_FJORDE) pruefe(f.punkte, f.name);
  for (const s of KARTEN_SEEN) {
    assert.ok(s.lon >= lonMin && s.lon <= lonMax, s.name);
    assert.ok(s.lat >= latMin && s.lat <= latMax, s.name);
    assert.ok(s.rx > 0 && s.ry > 0, s.name);
  }
  const roh = [{x: 0, z: 0}, {x: 30, z: 10}, {x: 60, z: 0}, {x: 90, z: 12}];
  const glatt = glaetteLinie(roh, 3);
  assert.ok(glatt.length > roh.length * 3);
  assert.deepEqual(glatt[0], roh[0]);
  assert.deepEqual(glatt[glatt.length - 1], roh[roh.length - 1]);
});

test('Gewässer v5.0: ein Netz mit Flüssen, Seen und Fjorden liegt dicht über dem Boden', () => {
  const netz = baueGewaesserNetz();
  assert.ok(netz.dreiecke > 2000, `nur ${netz.dreiecke} Dreiecke`);
  assert.ok(netz.fluesse >= 30);
  assert.ok(netz.seen >= 20);
  assert.ok(netz.fjorde >= 5);
  const pos = netz.geo.getAttribute('position');
  const uv = netz.geo.getAttribute('uv');
  assert.ok(pos.count > 1000);
  assert.equal(uv.count, pos.count);
  for (let i = 0; i < pos.count; i++) assert.equal(pos.getY(i), 0);
  assert.ok(netz.geo.getIndex()?.count ?? 0 > 6000);
  // Höhe liegt über dem Bodenbild (0,035 m) und unter dem Stadtschild.
  assert.ok(GEWAESSER_Y > 0.035 && GEWAESSER_Y < 0.2);
  // See-Ring liegt in der Nähe der Mitte (innerhalb der Karte).
  const masse = weltMasse();
  const ring = seeRing(KARTEN_SEEN[0]);
  assert.ok(ring.length >= 16);
  for (const p of ring) {
    assert.ok(Math.abs(p.x) <= masse.halbBreite && Math.abs(p.z) <= masse.halbTiefe);
  }
});

test('Gewässer v5.0: Flüsse werden mit Landprüfer auf Landstücke begrenzt', () => {
  // Halbe Karte Land (x < 0), halbe Karte Wasser (x >= 0).
  const istLand = (x: number) => x < 0;
  const netz = baueGewaesserNetz(istLand);
  assert.ok(netz.dreiecke > 200);
  assert.ok(netz.fluesse > 0 && netz.fluesse < KARTEN_FLUESSE.length);
  assert.equal(typeof erstelleLandPruefer, 'function');
});
