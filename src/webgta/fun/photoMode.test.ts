import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { boxFromCenter, type WorldBox } from '../player/collision.ts';
import {
  PHOTO_MAX_DISTANCE,
  PHOTO_MAX_PITCH,
  PHOTO_MIN_ABOVE_GROUND,
  PHOTO_MIN_DISTANCE,
  PHOTO_MIN_PITCH,
  PhotoMode,
} from './photoMode.ts';

function makeCamera(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.15, 500);
  camera.position.set(1, 3, 5);
  camera.quaternion.setFromEuler(new THREE.Euler(0.1, 0.2, 0.3));
  camera.fov = 62;
  camera.updateProjectionMatrix();
  return camera;
}

test('Fotomodus: aktiviert, blendet UI aus und stellt beim Beenden alles zurueck', () => {
  const camera = makeCamera();
  const savedPos = camera.position.clone();
  const savedQuat = camera.quaternion.clone();
  const focus = new THREE.Vector3(0, 1.5, 0);
  let uiVisible = true;
  const events: boolean[] = [];
  const mode = new PhotoMode({
    camera,
    getFocus: () => focus,
    getBoxes: () => [],
    getGroundHeight: () => 0,
    onStateChange: (active) => {
      uiVisible = !active;
      events.push(active);
    },
  });

  assert.equal(mode.active, false);
  assert.equal(mode.enter(), true);
  assert.equal(mode.active, true);
  assert.equal(uiVisible, false, 'HUD/UI muss im Fotomodus ausgeblendet sein');
  assert.equal(mode.enter(), false, 'zweites Aktivieren ist wirkungslos');
  assert.equal(camera.fov, 55, 'Fotomodus nutzt ruhiges Standard-Sichtfeld');

  mode.rotate(140, 45);
  mode.zoom(-3);
  mode.update();
  assert.ok(camera.position.distanceTo(savedPos) > 0.1, 'Kamera bewegt sich beim Drehen/Zoomen');

  assert.equal(mode.exit(), true);
  assert.equal(mode.active, false);
  assert.equal(uiVisible, true, 'HUD/UI muss nach dem Beenden wieder sichtbar sein');
  assert.ok(camera.position.distanceTo(savedPos) < 1e-9, 'Kameraposition wiederhergestellt');
  assert.ok(Math.abs(savedQuat.dot(camera.quaternion)) > 1 - 1e-9, 'Kameraausrichtung wiederhergestellt');
  assert.equal(camera.fov, 62, 'FOV wiederhergestellt');
  assert.deepEqual(events, [true, false]);
  assert.equal(mode.exit(), false, 'zweites Beenden ist wirkungslos');
});

test('Fotomodus: Zoom und Neigung bleiben in ihren Grenzen', () => {
  const camera = makeCamera();
  const focus = new THREE.Vector3(0, 1.5, 0);
  const mode = new PhotoMode({ camera, getFocus: () => focus, getBoxes: () => [], getGroundHeight: () => 0 });
  mode.enter();
  mode.zoom(-100);
  assert.equal(mode.distance, PHOTO_MIN_DISTANCE);
  mode.zoom(100);
  assert.equal(mode.distance, PHOTO_MAX_DISTANCE);
  mode.rotate(0, 100000);
  assert.equal(mode.pitch, PHOTO_MAX_PITCH);
  mode.rotate(0, -100000);
  assert.equal(mode.pitch, PHOTO_MIN_PITCH);
  mode.zoomByFactor(4);
  assert.equal(mode.distance, PHOTO_MAX_DISTANCE / 4);
  mode.zoomByFactor(100);
  assert.equal(mode.distance, PHOTO_MIN_DISTANCE);
  mode.exit();
  // Außerhalb des Fotomodus ändert sich nichts.
  mode.rotate(500, 500);
  mode.zoom(5);
  assert.equal(mode.distance, PHOTO_MIN_DISTANCE);
});

test('Fotomodus: Kamera clippt nicht durch Waende und bleibt ueber dem Grund', () => {
  const camera = makeCamera();
  const focus = new THREE.Vector3(0, 1.5, 0);
  const wall = boxFromCenter(0, 3, -3, 6, 6, 0.5);
  const boxes: WorldBox[] = [wall];
  const mode = new PhotoMode({
    camera,
    getFocus: () => focus,
    getBoxes: () => boxes,
    getGroundHeight: () => 0,
  });
  mode.enter();
  mode.yaw = Math.PI;
  mode.pitch = 0.2;
  mode.distance = 10;
  mode.update();
  assert.ok(camera.position.z > wall.minZ, 'Kamera darf nicht hinter/ in der Wand stecken');
  assert.ok(Math.hypot(camera.position.x - focus.x, camera.position.z - focus.z) < 4);
  // Blickpunkt bleibt im Ziel.
  const toFocus = focus.clone().sub(camera.position).normalize();
  const viewDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  assert.ok(viewDir.dot(toFocus) > 0.999, 'Kamera schaut auf den Blickpunkt');

  // Boden: stark nach unten geneigte Kamera wird über den Grund gehoben.
  mode.yaw = 0;
  mode.pitch = PHOTO_MIN_PITCH;
  mode.distance = 12;
  const groundY = 5;
  const groundMode = new PhotoMode({
    camera,
    getFocus: () => focus,
    getBoxes: () => [],
    getGroundHeight: () => groundY,
  });
  groundMode.enter();
  groundMode.pitch = PHOTO_MIN_PITCH;
  groundMode.distance = 12;
  groundMode.update();
  assert.ok(camera.position.y >= groundY + PHOTO_MIN_ABOVE_GROUND - 1e-9);
  groundMode.exit();
  mode.exit();
});
