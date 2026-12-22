import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KAMERA_MAX_ABSTAND,
  KAMERA_NAH_MIN_ABSTAND,
  begrenzeKameraPosition,
  begrenzeAbstandNah,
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
