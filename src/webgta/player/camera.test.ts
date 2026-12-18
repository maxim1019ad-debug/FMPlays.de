import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ThirdPersonCamera as VehicleCamera } from '../render/camera.ts';
import { boxFromCenter } from './collision.ts';
import { ThirdPersonCamera } from './ThirdPersonCamera.ts';
import { carCameraDistanceFactor, lookSensitivityFactor } from '../save/SaveManager.ts';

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

test('Kamera-Empfindlichkeit skaliert die Blickgeschwindigkeit (zu Fuss und im Auto)', () => {
  // Faktoren: Niedrig 0,6x, Normal 1x, Hoch 1,5x.
  assert.equal(lookSensitivityFactor('low'), 0.6);
  assert.equal(lookSensitivityFactor('normal'), 1);
  assert.equal(lookSensitivityFactor('high'), 1.5);

  // Zu Fuss: gleicher Wisch dreht bei Hoch weiter als bei Normal, bei Niedrig weniger.
  const turn = (sensitivity: 'low' | 'normal' | 'high'): number => {
    const cam = new ThirdPersonCamera(makeCamera());
    cam.setYaw(0);
    cam.setLookSensitivityScale(lookSensitivityFactor(sensitivity));
    cam.addLook(100, 0);
    return Math.abs(cam.yaw);
  };
  const footLow = turn('low');
  const footNormal = turn('normal');
  const footHigh = turn('high');
  assert.ok(footLow < footNormal && footNormal < footHigh, 'Fusskamera: Empfindlichkeit aendert die Drehung');
  assert.ok(Math.abs(footLow / footNormal - 0.6) < 0.01, `Niedrig ca. 0,6x: ${footLow / footNormal}`);
  assert.ok(Math.abs(footHigh / footNormal - 1.5) < 0.01, `Hoch ca. 1,5x: ${footHigh / footNormal}`);

  // Im Auto: gleicher Wisch dreht bei Hoch weiter als bei Normal, bei Niedrig weniger.
  const carAngle = (sensitivity: 'low' | 'normal' | 'high'): number => {
    const cam = new VehicleCamera(makeCamera());
    cam.setLookSensitivityScale(lookSensitivityFactor(sensitivity));
    cam.addLookDelta(200, 0);
    const focus = new THREE.Vector3(0, 0, 0);
    // Ohne Fahren driftet die Kamera nicht zurueck; Azimut naehert sich dem Zielwert.
    for (let i = 0; i < 200; i += 1) {
      cam.update(0.05, focus, { heading: 0, speed: 0, maxSpeed: 30, driving: false, sprint: false, nitro: false });
    }
    // Kamera-Position aus dem Azimut ableiten: x = sin(azimut) * dist, z = cos(azimut) * dist.
    const p = cam.getCamera().position;
    return Math.atan2(p.x, p.z);
  };
  // Drehung relativ zur Startansicht (PI = Blick nach +Z, Kamera im Ruecken).
  const carTurn = (sensitivity: 'low' | 'normal' | 'high'): number => Math.PI - carAngle(sensitivity);
  const carLow = carTurn('low');
  const carNormal = carTurn('normal');
  const carHigh = carTurn('high');
  assert.ok(carLow < carNormal && carNormal < carHigh, 'Fahrkamera: Empfindlichkeit aendert die Drehung');
  assert.ok(Math.abs(carLow / carNormal - 0.6) < 0.03, `Auto Niedrig ca. 0,6x: ${carLow / carNormal}`);
  assert.ok(Math.abs(carHigh / carNormal - 1.5) < 0.03, `Auto Hoch ca. 1,5x: ${carHigh / carNormal}`);
});

test('Fahrkamera: Abstand im Auto laesst sich in drei Stufen stellen, Kollision bleibt aktiv', () => {
  assert.equal(carCameraDistanceFactor('near'), 0.8);
  assert.equal(carCameraDistanceFactor('medium'), 1);
  assert.equal(carCameraDistanceFactor('far'), 1.3);

  const distanceFor = (distance: 'near' | 'medium' | 'far'): number => {
    const cam = new VehicleCamera(makeCamera());
    cam.setDriveDistanceScale(carCameraDistanceFactor(distance));
    for (let i = 0; i < 3000; i += 1) {
      cam.update(0.016, new THREE.Vector3(0, 0, 0), {
        heading: 0,
        speed: 0,
        maxSpeed: 30,
        driving: true,
        sprint: false,
        nitro: false,
      });
    }
    const p = cam.getCamera().position;
    return Math.hypot(p.x, p.z);
  };
  const near = distanceFor('near');
  const medium = distanceFor('medium');
  const far = distanceFor('far');
  assert.ok(near < medium && medium < far, `Abstand Stufen: ${near}, ${medium}, ${far}`);
  assert.ok(Math.abs(near / medium - 0.8) < 0.02, `Nah ca. 0,8x von Mittel: ${near / medium}`);
  assert.ok(Math.abs(far / medium - 1.3) < 0.02, `Weit ca. 1,3x von Mittel: ${far / medium}`);

  // Wand hinter dem Auto zieht auch bei Weit sofort rein (kein Clipping).
  const cam = new VehicleCamera(makeCamera());
  cam.setDriveDistanceScale(carCameraDistanceFactor('far'));
  cam.setCollisionBoxes([{ minX: -10, maxX: 10, minZ: -3.5, maxZ: -3.3, minY: -5, maxY: 50 }]);
  for (let i = 0; i < 40; i += 1) {
    cam.update(0.016, new THREE.Vector3(0, 0, 0), {
      heading: 0,
      speed: 0,
      maxSpeed: 30,
      driving: true,
      sprint: false,
      nitro: false,
    });
  }
  assert.ok(cam.getCamera().position.z > -3.3, 'Fahrkamera bleibt auch bei Weit vor der Wand');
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
