import assert from 'node:assert/strict';
import test from 'node:test';
import {lokaleStunde, sonneFuerStunde, wolkenX} from './himmel.ts';
import {findeSchiffsrouten, schiffPosition} from './schiffe.ts';

test('Himmel: Sonne steht mittags höher als morgens, nachts ist es dunkel', () => {
  const morgen = sonneFuerStunde(8);
  const mittag = sonneFuerStunde(13);
  const abend = sonneFuerStunde(19);
  assert.ok(mittag.hoeheGrad > morgen.hoeheGrad);
  assert.ok(mittag.hoeheGrad > abend.hoeheGrad);
  assert.ok(mittag.richtung.y > 0.7);
  // Morgens scheint die Sonne eher von Osten (+x), abends von Westen (-x).
  assert.ok(morgen.richtung.x > 0);
  assert.ok(abend.richtung.x < 0);
  assert.ok(mittag.staerke > abend.staerke);
  const nacht = sonneFuerStunde(2);
  assert.equal(nacht.nacht, true);
  assert.ok(nacht.staerke < mittag.staerke);
  assert.ok(nacht.hoeheGrad < 0);
  // Stunde 24 ist wie Stunde 0.
  assert.deepEqual(sonneFuerStunde(24), sonneFuerStunde(0));
  assert.equal(typeof lokaleStunde(new Date(2026, 0, 1, 15, 30)), 'number');
});

test('Himmel: Wolken ziehen und kommen am Rand wieder herein', () => {
  const a = wolkenX(0, 0, 2, 500);
  const b = wolkenX(0, 10, 2, 500);
  assert.ok(b > a);
  const weit = wolkenX(0, 100000, 2, 500);
  assert.ok(weit >= -540 && weit <= 540);
});

test('Schiffe: Routen liegen auf dem Wasser und Schiffe fahren hin und zurück', () => {
  // Halbe Karte Land (x < 0), halbe Karte Wasser (x >= 0): Städte an der Küste bei x = -1 und x = 1.
  const staedte = [
    {x: -1, z: -80, einwohner: 500_000},
    {x: 1, z: -60, einwohner: 900_000},
    {x: -1, z: 40, einwohner: 400_000},
    {x: 1, z: 60, einwohner: 700_000},
    {x: -300, z: 0, einwohner: 2_000_000},
  ];
  const istLand = (x: number) => x < 0;
  let seed = 7;
  const rng = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const routen = findeSchiffsrouten({staedte, istLand, maxAnzahl: 4, rng});
  assert.ok(routen.length >= 1);
  for (const r of routen) {
    for (let i = 0; i <= 10; i++) {
      const s = i / 10;
      const x = r.von.x + (r.nach.x - r.von.x) * s;
      assert.ok(x >= 0, 'Route verläuft über Land');
    }
  }
  const r = routen[0];
  const p0 = schiffPosition(r, 0);
  for (let t = 0; t <= 10; t += 0.25) {
    const p = schiffPosition(r, t);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.yaw));
  }
  assert.ok(Number.isFinite(p0.x));
});
