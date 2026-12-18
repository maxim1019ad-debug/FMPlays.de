import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ThirdPersonCamera as VehicleCamera } from '../render/camera.ts';
import { boxFromCenter } from './collision.ts';
import { ThirdPersonCamera } from './ThirdPersonCamera.ts';

function makeCamera(): THREE.PerspectiveCamera {
  return new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 1000);
}

test('Fusskamera: Wand hinter dem Spieler verkuerzt die Distanz und clippt nicht', () => {
  const cam = new ThirdPersonCamera(makeCamera());
  cam.setYaw(0); // Blick nach +Z, Kamera liegt bei -Z
  const wall = boxFromCenter(0, 2.5, -2.1, 10, 5, 0.2);
  for (let i = 0; i < 30; i += 1) {
    cam.update(0.016, 0, 0, 0, false, false, false, [wall]);
  }
  assert.ok(cam.camera.position.z > -2.0, 'Kamera darf nicht in die Wand ragen');
  assert.ok(cam.camera.position.z < -1.0, 'Kamera bleibt hinter dem Spieler');
  // Ohne Wand steht die Kamera weiter hinten.
  const free = new ThirdPersonCamera(makeCamera());
  free.setYaw(0);
  for (let i = 0; i < 30; i += 1) free.update(0.016, 0, 0, 0, false, false, false, []);
  assert.ok(free.camera.position.z < cam.camera.position.z - 1);
});

test('Fusskamera: Wand direkt hinter dem Spieler wird nicht durchdrungen, Zielpunkt bleibt an der Wand', () => {
  const cam = new ThirdPersonCamera(makeCamera());
  cam.setYaw(0); // Blick nach +Z, Kamera liegt bei -Z
  const wall = boxFromCenter(0, 2.5, -0.15, 10, 5, 0.2); // Vorderkante bei z = -0.05
  for (let i = 0; i < 10; i += 1) cam.update(0.016, 0, 0, 0, false, false, false, [wall]);
  assert.ok(cam.camera.position.z > -0.25, 'Kamera darf nicht in die nahe Wand ragen');

  const outAim = new THREE.Vector3();
  const behind = new THREE.Vector3();
  const free = new ThirdPersonCamera(makeCamera());
  free.setYaw(0);
  free.update(0.016, 0, 0, 0, false, false, false, []);
  free.getAimPoint(outAim, 50, []);
  free.getAimPoint(behind, 50, [{ minX: -10, maxX: 10, minY: -5, maxY: 5, minZ: 2, maxZ: 2.4 }]);
  assert.ok(outAim.z > 40, 'Ohne Wand reicht der Zielpunkt weit nach vorn');
  assert.ok(behind.z < 2.5, 'Mit Wand stoppt der Zielpunkt an der Wand statt dahinter');
});

test('Fusskamera: Schulterwechsel beim Zielen ist weich und FOV bekommt Sprint-Kick', () => {
  const cam = new ThirdPersonCamera(makeCamera());
  cam.setYaw(0);
  cam.update(0.016, 0, 0, 0, false, false, false, []);
  const hipX = cam.camera.position.x;
  cam.update(0.016, 0, 0, 0, false, true, false, []);
  const firstAimX = cam.camera.position.x;
  for (let i = 0; i < 40; i += 1) cam.update(0.016, 0, 0, 0, false, true, false, []);
  const settledAimX = cam.camera.position.x;
  assert.ok(Math.abs(firstAimX) > Math.abs(hipX), 'Schulter bewegt sich beim Zielen');
  assert.ok(
    Math.abs(settledAimX) > Math.abs(firstAimX) + 0.02,
    'Schulterwechsel laeuft weich statt zu springen',
  );
  assert.ok(cam.camera.fov < 62, 'FOV zoomt beim Zielen');

  const sprint = new ThirdPersonCamera(makeCamera());
  sprint.setYaw(0);
  for (let i = 0; i < 20; i += 1) sprint.update(0.016, 0, 0, 0, false, false, true, []);
  assert.ok(sprint.camera.fov > 62, 'FOV steigt beim Sprinten');
});

test('Fahrkamera: Stadt-Boxen verhindern Clipping durch Waende', () => {
  const cam = new VehicleCamera(makeCamera());
  const wall = { minX: -10, maxX: 10, minZ: -2.2, maxZ: -2, minY: -5, maxY: 50 };
  cam.setCollisionBoxes([wall]);
  const focus = new THREE.Vector3(0, 0, 0);
  for (let i = 0; i < 40; i += 1) {
    cam.update(0.016, focus, {
      heading: 0,
      speed: 0,
      maxSpeed: 30,
      driving: true,
      sprint: false,
      nitro: false,
    });
  }
  assert.ok(cam.getCamera().position.z > -2.0, 'Fahrkamera darf nicht in die Wand ragen');

  // Nitro erhoeht den FOV sichtbar.
  const fast = new VehicleCamera(makeCamera());
  for (let i = 0; i < 60; i += 1) {
    fast.update(0.016, focus, {
      heading: 0,
      speed: 30,
      maxSpeed: 30,
      driving: true,
      sprint: false,
      nitro: true,
    });
  }
  assert.ok(fast.getCamera().fov > 70, 'Nitro erhoeht den FOV');
});
