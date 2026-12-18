import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ThirdPersonCamera as VehicleCamera } from './camera.ts';
import { ThirdPersonCamera } from '../player/ThirdPersonCamera.ts';

function makeCamera(): THREE.PerspectiveCamera {
  return new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 1000);
}

test('Fusskamera: Invertieren Y dreht die vertikale Blickrichtung, Damping zieht sanft nach', () => {
  const normal = new ThirdPersonCamera(makeCamera());
  const inverted = new ThirdPersonCamera(makeCamera());
  normal.setYaw(0);
  inverted.setYaw(0);
  inverted.setInvertY(true);
  normal.addLook(0, 100);
  inverted.addLook(0, 100);
  assert.equal(inverted.invertY, true);
  assert.ok(normal.pitch < -0.16, 'Normal: Maus runter schaut runter');
  assert.ok(inverted.pitch > -0.16, 'Invertiert: Maus runter schaut hoch');

  // Damping: Blick nach addLook erst nach update weich nachgezogen.
  const cam = new ThirdPersonCamera(makeCamera());
  cam.setYaw(0);
  cam.update(0.016, 0, 0, 0, false, false, false, []);
  const before = new THREE.Vector3();
  const after = new THREE.Vector3();
  cam.getForward(before);
  cam.addLook(200, 0);
  cam.getForward(after);
  assert.ok(Math.abs(after.x - before.x) < 0.001, 'Blick springt nicht sofort');
  for (let i = 0; i < 30; i += 1) cam.update(0.016, 0, 0, 0, false, false, false, []);
  cam.getForward(after);
  assert.ok(Math.abs(after.x - before.x) > 0.1, 'Blick folgt gedämpft');
});

test('Fusskamera: Schulterwechsel und Scharfschuetzen-Zielzoom', () => {
  const right = new ThirdPersonCamera(makeCamera());
  right.setYaw(0);
  for (let i = 0; i < 40; i += 1) right.update(0.016, 0, 0, 0, false, true, false, []);
  const rightX = right.camera.position.x;
  // Blick nach +Z: rechte Schulter liegt bei −X.
  assert.ok(rightX < -0.2, 'Standard: rechte Schulter');
  right.setShoulderSide(-1);
  for (let i = 0; i < 40; i += 1) right.update(0.016, 0, 0, 0, false, true, false, []);
  assert.ok(right.camera.position.x > 0, 'Schulterwechsel nach links');

  const scope = new ThirdPersonCamera(makeCamera());
  scope.setYaw(0);
  scope.setAimZoom(4);
  for (let i = 0; i < 80; i += 1) scope.update(0.016, 0, 0, 0, false, true, false, []);
  assert.ok(scope.camera.fov < 25, `Scharfschuetzen-Zoom: FOV ${scope.camera.fov}`);
});

test('Fahrkamera: Rueckzentrierung einstellbar (Aus haelt den Blick, Normal zentriert)', () => {
  const run = (strength: number): number => {
    const cam = new VehicleCamera(makeCamera());
    cam.setRecenterStrength(strength);
    const focus = new THREE.Vector3(0, 0, 0);
    const opts = { heading: 0, speed: 20, maxSpeed: 30, driving: true, sprint: false, nitro: false };
    cam.update(0.016, focus, opts);
    cam.addLookDelta(300, 0);
    for (let i = 0; i < 120; i += 1) cam.update(0.016, focus, opts);
    const p = cam.getCamera().position;
    return Math.abs(Math.atan2(p.x, -p.z));
  };
  const off = run(0);
  const normal = run(1);
  const strong = run(1.6);
  assert.ok(off > 0.3, 'Aus: Kamera bleibt seitlich');
  assert.ok(normal < off, 'Normal: Kamera zentriert zurueck');
  assert.ok(strong < normal, 'Stark: zentriert schneller');
});

test('Fahrkamera: Kino-Kamera schwenkt selbst, Shake an/aus wirkt', () => {
  const cam = new VehicleCamera(makeCamera());
  const focus = new THREE.Vector3(0, 0, 0);
  const opts = { heading: 0, speed: 15, maxSpeed: 30, driving: true, sprint: false, nitro: false, cinematic: true };
  for (let i = 0; i < 120; i += 1) cam.update(0.016, focus, opts);
  const a = cam.getCamera().position.clone();
  for (let i = 0; i < 120; i += 1) cam.update(0.016, focus, opts);
  const b = cam.getCamera().position.clone();
  assert.ok(a.distanceTo(b) > 0.2, 'Kino-Kamera schwenkt');

  // Shake: gleicher Zustand mit/ohne Wackeln, Unfall-Impuls erzeugt Unterschied.
  const steady = new VehicleCamera(makeCamera());
  const shaken = new VehicleCamera(makeCamera());
  const driveOpts = { heading: 0, speed: 15, maxSpeed: 30, driving: true, sprint: false, nitro: false };
  steady.setShakeEnabled(false);
  for (let i = 0; i < 30; i += 1) {
    steady.update(0.016, focus, driveOpts);
    shaken.update(0.016, focus, driveOpts);
  }
  const pSteady = steady.getCamera().position.clone();
  const pShaken = shaken.getCamera().position.clone();
  assert.ok(pSteady.distanceTo(pShaken) > 0.0005, 'Shake wackelt bei Tempo');
  // Mit deaktiviertem Shake bleibt auch ein Unfall-Impuls ohne Wirkung.
  const offA = new VehicleCamera(makeCamera());
  const offB = new VehicleCamera(makeCamera());
  offA.setShakeEnabled(false);
  offB.setShakeEnabled(false);
  for (let i = 0; i < 60; i += 1) {
    offA.update(0.016, focus, driveOpts);
    offB.update(0.016, focus, driveOpts);
  }
  offA.addImpactShake(1.2);
  offA.update(0.016, focus, driveOpts);
  offB.update(0.016, focus, driveOpts);
  assert.ok(
    offA.getCamera().position.distanceTo(offB.getCamera().position) < 0.001,
    'Shake aus: Unfall-Impuls erzeugt keinen Offset',
  );
});
