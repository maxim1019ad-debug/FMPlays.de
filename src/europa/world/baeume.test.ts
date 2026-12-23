import assert from 'node:assert/strict';
import test from 'node:test';
import {BAEUME_MOBIL, BAEUME_PC, verteileBaeume} from './baeume.ts';
import {staedteAusKarte} from './staedteMathe.ts';
import {lonLatZuWelt, weltMasse} from './welt.ts';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('Bäume: Zielmenge 500 bis 1500 (Spec v4.0), Handy 600 und PC 900 (v5.7: kleiner und lockerer)', () => {
  assert.ok(BAEUME_MOBIL >= 500 && BAEUME_MOBIL <= 1500);
  assert.ok(BAEUME_PC >= 500 && BAEUME_PC <= 1500);
  assert.equal(BAEUME_MOBIL, 600);
  assert.equal(BAEUME_PC, 900);
  assert.ok(BAEUME_MOBIL < BAEUME_PC);
});

test('Bäume: verteilt rund um Städte, an der Küste und im Landesinneren', () => {
  const masse = weltMasse();
  const staedte = staedteAusKarte().map((s) => lonLatZuWelt(s.lon, s.lat));
  // Halbe Karte ist Land (x < 0), die Kante x = 0 ist Küste.
  const istLand = (x: number) => x < 0;
  const baeume = verteileBaeume({
    anzahl: BAEUME_MOBIL,
    staedte,
    istLand,
    halbBreite: masse.halbBreite,
    halbTiefe: masse.halbTiefe,
    rng: rng(20261221),
  });
  assert.equal(baeume.length, BAEUME_MOBIL);
  for (const b of baeume) {
    assert.ok(istLand(b.x), `Baum im Wasser bei ${b.x}/${b.z}`);
    assert.ok(b.hoehe >= 0.9 && b.hoehe <= 1.5);
  }
  const anKueste = baeume.filter((b) => b.x > -3.5).length;
  assert.ok(anKueste > 10, `zu wenige Küstenbäume: ${anKueste}`);
  let naheStadt = 0;
  for (const b of baeume) {
    if (staedte.some((s) => Math.hypot(s.x - b.x, s.z - b.z) < 9.5)) naheStadt += 1;
  }
  assert.ok(naheStadt > 100, `zu wenige Bäume um Städte: ${naheStadt}`);
});

test('Bäume: nur Land und mindestens 2,4 m Abstand zu Städten', () => {
  const staedte = [{x: 0, z: 0}, {x: 30, z: 30}];
  const baeume = verteileBaeume({
    anzahl: 300,
    staedte,
    istLand: () => true,
    halbBreite: 100,
    halbTiefe: 100,
    rng: rng(7),
  });
  assert.equal(baeume.length, 300);
  for (const b of baeume) {
    for (const s of staedte) {
      assert.ok(Math.hypot(b.x - s.x, b.z - s.z) >= 2.4, `zu nah an Stadt: ${b.x}/${b.z}`);
    }
  }
});
