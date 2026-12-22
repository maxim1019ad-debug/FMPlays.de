import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KAMERA_MAX_ABSTAND,
  KAMERA_MINDEST_ABSTAND,
  KAMERA_NAH_MIN_ABSTAND,
  begrenzeKameraPosition,
  begrenzeAbstandNah,
  halteKameraAbstand,
  halteMindestAbstand,
  kameraPositionNah,
  zoomMitRadNah,
  type KameraHindernis,
} from './kamera.ts';

test('Kamera: Nah-Zoom geht bis 3,5 m und bleibt begrenzt', () => {
  assert.ok(KAMERA_NAH_MIN_ABSTAND >= 2 && KAMERA_NAH_MIN_ABSTAND <= 6);
  let d = 24;
  for (let i = 0; i < 200; i++) d = zoomMitRadNah(d, -120);
  assert.equal(d, KAMERA_NAH_MIN_ABSTAND);
  for (let i = 0; i < 200; i++) d = zoomMitRadNah(d, 120);
  assert.equal(d, KAMERA_MAX_ABSTAND);
  assert.equal(begrenzeAbstandNah(Number.NaN), 24);
  const pos = kameraPositionNah({x: 0, y: 1.4, z: 0}, {yaw: 0, neigung: 0.7, abstand: 4});
  assert.ok(Math.hypot(pos.x, pos.y - 1.4, pos.z) < 5);
});

test('Kamera: bleibt frei von Bergen und Häusern', () => {
  const ziel = {x: 0, y: 1.4, z: 0};
  const kamera = {x: 0, y: 6, z: 10};
  const berg: KameraHindernis = {x: 0, z: 5, r: 2, h: 20};
  const frei = begrenzeKameraPosition(ziel, kamera, []);
  assert.deepEqual(frei, kamera);

  const begrenzt = begrenzeKameraPosition(ziel, kamera, [berg]);
  // Kamera steht vor dem Berg (näher am Ziel), nicht mehr darin.
  assert.ok(begrenzt.z < 10);
  const dist = Math.hypot(begrenzt.x - berg.x, begrenzt.z - berg.z);
  assert.ok(dist >= berg.r - 0.01, 'Kamera steckt im Berg');
});

test('Kamera: bleibt über dem Boden (Geländehöhe)', () => {
  const ziel = {x: 0, y: 1.4, z: 0};
  const kamera = {x: 0, y: 0.2, z: 8};
  const begrenzt = begrenzeKameraPosition(ziel, kamera, [], () => 3);
  assert.ok(begrenzt.y >= 3.7 - 0.001);
});

test('Kamera: Mindestabstand hält die Kamera frei und zieht sanft nach', () => {
  assert.ok(KAMERA_MINDEST_ABSTAND >= 5 && KAMERA_MINDEST_ABSTAND <= 12);
  const ziel = {x: 0, y: 1.4, z: 0};
  const nah = halteMindestAbstand(ziel, {x: 0, y: 3, z: 2});
  assert.ok(Math.hypot(nah.x - ziel.x, nah.y - ziel.y, nah.z - ziel.z) >= KAMERA_MINDEST_ABSTAND - 0.001);
  const weit = {x: 0, y: 8, z: 20};
  assert.deepEqual(halteMindestAbstand(ziel, weit), weit);

  // Turm direkt zwischen Figur und Kamera: Kamera klebt nicht am Ziel und steckt nicht im Turm.
  const turm: KameraHindernis = {x: 0, z: 2, r: 0.5, h: 6};
  const roh = {x: 0, y: 12, z: 15};
  const frei = halteKameraAbstand(ziel, roh, [turm], undefined);
  const abstandZiel = Math.hypot(frei.x - ziel.x, frei.y - ziel.y, frei.z - ziel.z);
  assert.ok(abstandZiel >= KAMERA_MINDEST_ABSTAND - 0.01, `Abstand nur ${abstandZiel}`);
  const abstandTurm = Math.hypot(frei.x - turm.x, frei.z - turm.z);
  const imTurm = abstandTurm < turm.r - 0.05 && frei.y < turm.h;
  assert.equal(imTurm, false, 'Kamera steckt im Turm');
});
