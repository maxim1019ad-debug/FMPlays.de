import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aimFovTarget,
  driveFovTarget,
  isLookTouchZone,
  nextCarCameraMode,
  recenterAzimuth,
  recenterStrengthFactor,
  shakeIntensity,
  shakeOffset,
  springArmDistance,
} from './cameraLogic.ts';
import { boxFromCenter } from '../player/collision.ts';

test('Spring-Arm: Wand hinter der Kamera verkuerzt den Abstand, freie Sicht bleibt voll', () => {
  const boxes = [boxFromCenter(0, 2.5, -2.1, 10, 5, 0.2)];
  const free = springArmDistance({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 0, z: -1 }, 4.4, []);
  assert.equal(free, 4.4);
  const blocked = springArmDistance({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 0, z: -1 }, 4.4, boxes);
  assert.ok(blocked < 2.0 && blocked > 1.6, `Spring-Arm stoppt vor der Wand: ${blocked}`);
  // Sehr nahe Wand: Mindestabstand bleibt erhalten.
  const near = springArmDistance(
    { x: 0, y: 1.5, z: 0 },
    { x: 0, y: 0, z: -1 },
    4.4,
    [boxFromCenter(0, 2.5, -0.1, 10, 5, 0.2)],
  );
  assert.ok(near >= 0.8, 'Mindestabstand 0,8 m');
});

test('FOV steigt mit Tempo und Nitro', () => {
  const slow = driveFovTarget(62, 0, 40);
  const mid = driveFovTarget(62, 20, 40);
  const fast = driveFovTarget(62, 40, 40);
  const nitro = driveFovTarget(62, 40, 40, true);
  assert.equal(slow, 62);
  assert.ok(mid > slow && fast > mid, 'FOV steigt mit Tempo');
  assert.ok(nitro > fast + 5, 'Nitro erhoeht den FOV zusaetzlich');
});

test('Ziel-Zoom: Scharfschuetzen-Zielfernrohr zoomt stark, normale ADS dezent', () => {
  assert.equal(aimFovTarget(62, 1), 48);
  assert.equal(aimFovTarget(62, 4), 15.5);
  assert.ok(aimFovTarget(62, 4) < aimFovTarget(62, 1.25));
});

test('Rueckzentrierung: dreht sanft hinter das Auto, Staerke 0 = aus, Stark schneller', () => {
  assert.equal(recenterStrengthFactor('off'), 0);
  assert.equal(recenterStrengthFactor('normal'), 1);
  assert.ok(recenterStrengthFactor('high') > recenterStrengthFactor('low'));
  const behind = Math.PI;
  const start = behind + 1.2;
  assert.equal(recenterAzimuth(start, behind, 0.1, 20, 0), start, 'Aus dreht nicht');
  const low = recenterAzimuth(start, behind, 0.05, 20, recenterStrengthFactor('low'));
  const normal = recenterAzimuth(start, behind, 0.05, 20, recenterStrengthFactor('normal'));
  const high = recenterAzimuth(start, behind, 0.05, 20, recenterStrengthFactor('high'));
  assert.ok(Math.abs(normal - behind) < Math.abs(start - behind), 'Normal zentriert');
  assert.ok(Math.abs(high - behind) < Math.abs(normal - behind), 'Stark zentriert schneller');
  assert.ok(Math.abs(low - behind) > Math.abs(normal - behind), 'Niedrig zentriert langsamer');
});

test('Kamera-Shake: Staerke nimmt mit Tempo/Unfall zu, Offset ist deterministisch', () => {
  assert.ok(shakeIntensity(30, 30, 0) > shakeIntensity(10, 30, 0));
  assert.ok(shakeIntensity(0, 30, 0.8) > shakeIntensity(0, 30, 0));
  assert.deepEqual(shakeOffset(0, 1.2), { x: 0, y: 0, z: 0 });
  const a = shakeOffset(0.2, 1.234, 3);
  const b = shakeOffset(0.2, 1.234, 3);
  assert.deepEqual(a, b);
  assert.ok(Math.abs(a.x) <= 0.2 && Math.abs(a.y) <= 0.16);
});

test('Kamera-Zyklus: Nah → Mittel → Fern → Ego → Kino → Nah', () => {
  assert.equal(nextCarCameraMode('near'), 'medium');
  assert.equal(nextCarCameraMode('medium'), 'far');
  assert.equal(nextCarCameraMode('far'), 'ego');
  assert.equal(nextCarCameraMode('ego'), 'cinematic');
  assert.equal(nextCarCameraMode('cinematic'), 'near');
});

test('Touch-Blickzone ist die rechte Bildschirmhaelfte', () => {
  assert.equal(isLookTouchZone(200, 390), true);
  assert.equal(isLookTouchZone(194, 390), false);
  assert.equal(isLookTouchZone(10, 390), false);
  assert.equal(isLookTouchZone(500, 844), true);
});
