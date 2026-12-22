import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KAMERA_ABSTAND_HOCH,
  KAMERA_ABSTAND_QUER,
  KAMERA_FOV_HOCH,
  KAMERA_FOV_QUER,
  KAMERA_MAX_ABSTAND,
  KAMERA_MINDEST_ABSTAND,
  KAMERA_MIN_ABSTAND,
  begrenzeKameraPosition,
  halteMindestAbstand,
  kameraPosition,
  kameraZiel,
  zoomMitRad,
  type KameraHindernis,
} from './kamera.ts';

test('Kamera v3.9: 5 m Abstand, 70°/82° Blickwinkel, Zoom 3,2 bis 8,5 m', () => {
  assert.equal(KAMERA_ABSTAND_QUER, 5);
  assert.ok(KAMERA_ABSTAND_HOCH >= 4.5 && KAMERA_ABSTAND_HOCH <= 5.5);
  assert.equal(KAMERA_FOV_QUER, 70);
  assert.ok(KAMERA_FOV_HOCH >= 80 && KAMERA_FOV_HOCH <= 85);
  let d = 5;
  for (let i = 0; i < 200; i++) d = zoomMitRad(d, -120);
  assert.equal(d, KAMERA_MIN_ABSTAND);
  for (let i = 0; i < 200; i++) d = zoomMitRad(d, 120);
  assert.equal(d, KAMERA_MAX_ABSTAND);
  const ziel = kameraZiel({x: 0, y: 0, z: 0});
  const pos = kameraPosition(ziel, {yaw: 0, neigung: 0.2, abstand: 5});
  assert.ok(Math.abs(Math.hypot(pos.x - ziel.x, pos.y - ziel.y, pos.z - ziel.z) - 5) < 0.01);
});

test('Kamera: bleibt frei von Bergen und Häusern', () => {
  const ziel = {x: 0, y: 1, z: 0};
  const kamera = {x: 0, y: 2, z: 5};
  const berg: KameraHindernis = {x: 0, z: 2, r: 0.6, h: 6};
  const frei = begrenzeKameraPosition(ziel, kamera, []);
  assert.deepEqual(frei, kamera);

  const begrenzt = begrenzeKameraPosition(ziel, kamera, [berg]);
  // Kamera steht vor dem Berg (näher am Ziel), nicht mehr darin.
  assert.ok(begrenzt.z < 2);
  const dist = Math.hypot(begrenzt.x - berg.x, begrenzt.z - berg.z);
  assert.ok(dist >= berg.r - 0.01, 'Kamera steckt im Berg');
});

test('Kamera: bleibt über dem Boden (Geländehöhe)', () => {
  const ziel = {x: 0, y: 1, z: 0};
  const kamera = {x: 0, y: 0.2, z: 4};
  const begrenzt = begrenzeKameraPosition(ziel, kamera, [], () => 3);
  assert.ok(begrenzt.y >= 3.35 - 0.001);
});

test('Kamera: Mindestabstand 1,2 m wird gehalten, freie Kamera bleibt unverändert', () => {
  assert.ok(KAMERA_MINDEST_ABSTAND >= 1 && KAMERA_MINDEST_ABSTAND <= 2);
  const ziel = {x: 0, y: 1, z: 0};
  const nah = halteMindestAbstand(ziel, {x: 0, y: 1, z: 0.2});
  assert.ok(Math.hypot(nah.x - ziel.x, nah.y - ziel.y, nah.z - ziel.z) >= KAMERA_MINDEST_ABSTAND - 0.001);
  const weit = {x: 0, y: 2, z: 5};
  assert.deepEqual(halteMindestAbstand(ziel, weit), weit);
});
