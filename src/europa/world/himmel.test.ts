import assert from 'node:assert/strict';
import test from 'node:test';
import {HIMMEL_WOLKEN_MAX, KARTEN_LICHT, lokaleStunde, sonneFuerStunde, tagesLicht, wolkenX} from './himmel.ts';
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

test('Himmel v4.4: Tageslauf des Lichts – Morgen warm, Mittag hell und neutral, Abend warm und dunkler, am Tageswechsel gleich', () => {
  const morgen = tagesLicht(0);
  const mittag = tagesLicht(0.25);
  const abend = tagesLicht(0.5);
  const mitte2 = tagesLicht(0.75);
  // Helligkeit: Mittag am hellsten, Abend am dunkelsten.
  assert.ok(mittag.sonneStaerke > morgen.sonneStaerke);
  assert.ok(morgen.sonneStaerke > abend.sonneStaerke);
  assert.ok(mittag.himmelStaerke > abend.himmelStaerke);
  // Farbe: Morgen und Abend sind warm (mehr Rot als Blau), Mittag ist neutraler.
  const rot = (hex: string) => parseInt(hex.slice(1, 3), 16);
  const blau = (hex: string) => parseInt(hex.slice(5, 7), 16);
  assert.ok(rot(morgen.lichtFarbe) - blau(morgen.lichtFarbe) > rot(mittag.lichtFarbe) - blau(mittag.lichtFarbe));
  assert.ok(rot(abend.lichtFarbe) - blau(abend.lichtFarbe) > rot(mittag.lichtFarbe) - blau(mittag.lichtFarbe));
  // Schatten blaeulich getoent (mehr Blau als Rot).
  for (const s of [morgen, mittag, abend]) assert.ok(blau(s.schattenFarbe) > rot(s.schattenFarbe));
  // Zweite Tageshaelfte laeuft zurueck, am Tageswechsel kein Sprung.
  assert.deepEqual(mitte2, mittag);
  assert.deepEqual(tagesLicht(1), morgen);
  assert.deepEqual(tagesLicht(0.5), tagesLicht(0.5));
  // Dazwischen liegt eine Mischung (langsame Aenderung, nicht hart umgeschaltet).
  const viertel = tagesLicht(0.125);
  assert.notDeepEqual(viertel.lichtFarbe, morgen.lichtFarbe);
  assert.notDeepEqual(viertel.lichtFarbe, mittag.lichtFarbe);
  // v5.6: Himmel bei allen Tageszeiten klar hellblau (Blau deutlich vor Rot), kein beiger Dunst.
  for (const s of [morgen, mittag, abend, KARTEN_LICHT]) {
    assert.ok(blau(s.horizontFarbe) - rot(s.horizontFarbe) >= 40, `Horizont nicht blau: ${s.horizontFarbe}`);
    assert.ok(blau(s.zenitFarbe) - rot(s.zenitFarbe) >= 60, `Zenit nicht blau: ${s.zenitFarbe}`);
  }
  // Kartenansicht: ruhiges, neutrales Licht.
  assert.equal(KARTEN_LICHT.sonneStaerke, 1.0);
  assert.equal(KARTEN_LICHT.himmelStaerke, 1.0);
  // Hoechstens 8 flache Wolkenflaechen.
  assert.ok(HIMMEL_WOLKEN_MAX <= 8);
  assert.equal(HIMMEL_WOLKEN_MAX, 8);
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
