import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ThirdPersonCamera } from '../render/camera';
import { VEHICLE_SPECS } from './vehicleData';
import {
  interiorEyeOffset,
  interiorEyePoint,
  interiorLookYaw,
  shouldRenderInterior,
  steeringWheelAngle,
} from './carView';

test('Innenansicht: Augpunkt sitzt im Auto auf der Fahrerseite und fährt mit', () => {
  for (const spec of Object.values(VEHICLE_SPECS)) {
    const eye = interiorEyePoint(spec, 10, 20, 0);
    // Fahrerseite = +x, Augenhöhe unter dem Dach, leicht vor der Mitte.
    assert.ok(eye.x > 10 && eye.x < 10 + spec.halfWidth, `${spec.name}: x ${eye.x}`);
    assert.ok(eye.y > spec.height * 0.5 && eye.y < spec.height, `${spec.name}: y ${eye.y}`);
    assert.ok(eye.z > 20 - spec.halfLength && eye.z < 20 + spec.halfLength, `${spec.name}: z ${eye.z}`);
  }
  // Bei Drehung um 90° (Blick nach +x) wandert der Augpunkt mit: Fahrerseite zeigt nach −z.
  const spec = VEHICLE_SPECS.kestrel240!;
  const turned = interiorEyePoint(spec, 0, 0, Math.PI / 2);
  assert.ok(Math.abs(turned.x) < spec.halfLength);
  assert.ok(Math.abs(turned.z + spec.halfWidth * 0.42) < 1e-6);
});

test('Innenansicht: Lenkrad dreht mit, Blick folgt der Lenkung dezent', () => {
  assert.equal(steeringWheelAngle(0), 0);
  assert.ok(steeringWheelAngle(0.5) < 0);
  assert.ok(steeringWheelAngle(-0.5) > 0);
  assert.ok(Math.abs(steeringWheelAngle(0.5)) > Math.abs(steeringWheelAngle(0.1)));
  // Begrenzung bei extremen Werten.
  assert.equal(steeringWheelAngle(99), steeringWheelAngle(0.8));

  assert.equal(interiorLookYaw(0), 0);
  assert.ok(interiorLookYaw(0.58) > 0 && interiorLookYaw(0.58) < 0.2);
  assert.ok(interiorLookYaw(-0.58) < 0);
});

test('Innenansicht: nur am Spielerauto und nicht im Fotomodus rendern', () => {
  assert.equal(shouldRenderInterior(true, true, false), true);
  assert.equal(shouldRenderInterior(false, true, false), false);
  assert.equal(shouldRenderInterior(true, false, false), false);
  assert.equal(shouldRenderInterior(true, true, true), false);
});

test('Innenkamera: sitzt im Auto und blickt in Fahrtrichtung', () => {
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 500);
  const rig = new ThirdPersonCamera(camera);
  const spec = VEHICLE_SPECS.kestrel240!;
  const eye = interiorEyePoint(spec, 10, 20, 0);
  const off = interiorEyeOffset(spec);
  for (let i = 0; i < 30; i += 1) {
    rig.updateInterior(1 / 60, 10, 20, 0, {
      eyeX: off.x,
      eyeY: off.y,
      eyeZ: off.z,
      steerNorm: 0,
      roll: 0,
      speed: 0,
      maxSpeed: spec.maxSpeed,
      nitro: false,
    });
  }
  assert.ok(Math.abs(camera.position.x - eye.x) < 1e-6);
  assert.ok(Math.abs(camera.position.y - eye.y) < 1e-6);
  assert.ok(Math.abs(camera.position.z - eye.z) < 1e-6);
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  // Blick nach vorn (+z) mit leichter Neigung nach unten.
  assert.ok(dir.z > 0.95, `dir.z ${dir.z}`);
  assert.ok(dir.y < 0 && dir.y > -0.2, `dir.y ${dir.y}`);

  // Bei Fahrt nach +x (heading π/2) blickt die Kamera nach +x.
  for (let i = 0; i < 30; i += 1) {
    rig.updateInterior(1 / 60, 0, 0, Math.PI / 2, {
      eyeX: off.x,
      eyeY: off.y,
      eyeZ: off.z,
      steerNorm: 0,
      roll: 0,
      speed: 10,
      maxSpeed: spec.maxSpeed,
      nitro: false,
    });
  }
  camera.getWorldDirection(dir);
  assert.ok(dir.x > 0.95, `dir.x ${dir.x}`);

  // Lenkung dreht den Blick dezent, aber nicht stark.
  for (let i = 0; i < 120; i += 1) {
    rig.updateInterior(1 / 60, 0, 0, 0, {
      eyeX: off.x,
      eyeY: off.y,
      eyeZ: off.z,
      steerNorm: 1,
      roll: 0,
      speed: 0,
      maxSpeed: spec.maxSpeed,
      nitro: false,
    });
  }
  camera.getWorldDirection(dir);
  assert.ok(dir.x > 0.05 && dir.x < 0.25, `dir.x bei Lenkung ${dir.x}`);
});
