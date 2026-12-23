import assert from 'node:assert/strict';
import test from 'node:test';
import {
  flussBaender,
  fluesseAlsWelten,
  reliefHoehe,
  terrainY,
  verteileRelief,
  GEBIRGSZUEGE,
} from './gelaende.ts';
import {weltMasse} from './welt.ts';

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

test('Gelände: Berge und Hügel liegen auf Land und nicht in Städten', () => {
  const masse = weltMasse();
  const staedte = Array.from({length: 40}, (_, i) => ({x: -200 + i * 8, z: -150 + (i % 9) * 30}));
  const istLand = (x: number, _z: number) => x < 100;
  const punkte = verteileRelief({
    staedte,
    istLand,
    halbBreite: masse.halbBreite,
    halbTiefe: masse.halbTiefe,
    rng: rng(42),
  });
  assert.ok(punkte.length > 80, `zu wenige Reliefpunkte: ${punkte.length}`);
  assert.ok(punkte.some((p) => p.art === 'berg'));
  assert.ok(punkte.some((p) => p.art === 'huegel'));
  for (const p of punkte) {
    assert.ok(istLand(p.x, p.z), 'Reliefpunkt im Wasser');
    for (const s of staedte) {
      assert.ok(Math.hypot(s.x - p.x, s.z - p.z) >= 2.8 + p.radius, 'Reliefpunkt zu nah an Stadt');
    }
    assert.ok(p.radius > 0 && p.hoehe > 0);
  }
  const namen = GEBIRGSZUEGE.map((g) => g.name).join(' ');
  for (const n of ['Alpen', 'Pyrenäen', 'Karpaten', 'Skanden']) assert.ok(namen.includes(n));
});

test('Gelände: Höhe ist am Gipfel am größten und am Fuß null', () => {
  const punkte = [{x: 10, z: 20, hoehe: 12, radius: 6, art: 'berg' as const}];
  assert.equal(reliefHoehe(10, 20, punkte), 12);
  assert.ok(reliefHoehe(13, 20, punkte) > 0 && reliefHoehe(13, 20, punkte) < 12);
  assert.equal(reliefHoehe(16.5, 20, punkte), 0);
  assert.equal(reliefHoehe(200, -50, punkte), 0);
});

test('Flüsse: Linienzüge und Bänder werden erzeugt', () => {
  const fluesse = fluesseAlsWelten();
  assert.ok(fluesse.length >= 8);
  assert.ok(fluesse.some((f) => f.name === 'Rhein'));
  const baender = flussBaender();
  assert.ok(baender.length > 0 && baender.length % 6 === 0);
});

test('v5.8: terrainY ist die einzige Geländehöhe und passt zu reliefHoehe', () => {
  const punkte = [
    {x: 10, z: 20, radius: 6, hoehe: 2.4, art: 'huegel' as const},
    {x: 40, z: 20, radius: 8, hoehe: 3.2, art: 'berg' as const},
  ];
  assert.equal(terrainY(10, 20, punkte), 2.4);
  assert.ok(Math.abs(terrainY(13, 20, punkte) - 1.2) < 1e-9);
  assert.equal(terrainY(16.5, 20, punkte), 0);
  assert.equal(terrainY(-100, 50, punkte), 0);
  for (const [x, z] of [[10, 20], [12.5, 22], [40, 20], [44, 24], [0, 0]] as [number, number][]) {
    assert.equal(terrainY(x, z, punkte), reliefHoehe(x, z, punkte));
  }
});
