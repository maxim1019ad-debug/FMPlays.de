import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAMERA_MAX_PITCH,
  CAMERA_MIN_PITCH,
  CAMERA_MIN_DISTANCE,
  PLAYER_RUN_SPEED,
  PLAYER_SPEED,
} from '../shared/constants.ts';
import type { PlayerState, TerrainSampler } from '../shared/types.ts';
import { cameraPose, createCameraState, turnCamera } from './cameraRig.ts';
import { moveDirection, shortestAngle, stepPlayer } from './movement.ts';

/** Flaches Land von -10 bis 10, sonst Meer. */
const flatLand: TerrainSampler = {
  heightAt: (x, z) => (Math.abs(x) <= 10 && Math.abs(z) <= 10 ? 1 : 0.12),
  isLandAt: (x, z) => Math.abs(x) <= 10 && Math.abs(z) <= 10,
};

const start: PlayerState = { x: 0, y: 1, z: 0, yaw: 0, moving: false };

test('Bewegungsrichtung hängt von der Kamera ab', () => {
  // Kamera-Yaw 0: Kamera schaut nach -Z, vorwärts ist -Z.
  const fwd = moveDirection({ forward: 1, right: 0 }, 0);
  assert.ok(Math.abs(fwd.x) < 1e-9 && Math.abs(fwd.z + 1) < 1e-9);
  assert.equal(fwd.amount, 1);

  // Yaw -PI/2: Kamera schaut nach +X.
  const right = moveDirection({ forward: 1, right: 0 }, -Math.PI / 2);
  assert.ok(Math.abs(right.x - 1) < 1e-9 && Math.abs(right.z) < 1e-9);

  // Diagonale wird auf 1 begrenzt.
  const diag = moveDirection({ forward: 1, right: 1 }, 0);
  assert.ok(Math.abs(diag.amount - 1) < 1e-9);
});

test('Spieler läuft mit voller Geschwindigkeit nach Norden und schaut dorthin', () => {
  const next = stepPlayer(start, { forward: 1, right: 0 }, 0, 1, flatLand);
  assert.ok(Math.abs(next.z - -PLAYER_SPEED) < 1e-6);
  assert.equal(next.x, 0);
  assert.equal(next.moving, true);
  assert.ok(Math.abs(Math.abs(next.yaw) - Math.PI) < 1e-6);
});

test('Spieler bleibt auf Land und rutscht an der Küste entlang', () => {
  // An der Ostkante (x = 9.8), schräg nach Osten und Norden laufen.
  const edge: PlayerState = { x: 9.8, y: 1, z: 0, yaw: Math.PI, moving: false };
  const next = stepPlayer(edge, { forward: 1, right: 1 }, 0, 0.5, flatLand);
  assert.ok(flatLand.isLandAt(next.x, next.z), 'Spieler darf nicht im Meer landen');
  assert.ok(next.x <= 10);
  assert.ok(next.z < edge.z, 'Spieler gleitet nach Norden weiter');
});

test('Vor dem Meer steht der Spieler still', () => {
  const edge: PlayerState = { x: 9.9, y: 1, z: 0, yaw: 0, moving: false };
  const next = stepPlayer(edge, { forward: 0, right: 1 }, 0, 0.5, flatLand);
  assert.equal(next.x, edge.x);
  assert.equal(next.z, edge.z);
  assert.equal(next.moving, false);
});

test('Höhe folgt dem Gelände sanft', () => {
  const step = stepPlayer({ ...start, y: 1.5 }, { forward: 0, right: 0 }, 0, 0.016, flatLand);
  assert.ok(step.y < 1.5 && step.y > 1, 'Höhe nähert sich dem Boden');
});

test('Kamera dreht und bleibt in Pitch-Grenzen', () => {
  const cam = createCameraState();
  const turned = turnCamera(cam, 100, 0, 0.005);
  assert.ok(turned.yaw < cam.yaw, 'Ziehen nach rechts dreht die Kamera');
  const up = turnCamera(cam, 0, -100000, 0.005);
  assert.equal(up.pitch, CAMERA_MIN_PITCH);
  const down = turnCamera(cam, 0, 100000, 0.005);
  assert.equal(down.pitch, CAMERA_MAX_PITCH);
});

test('Kamera steht hinter dem Spieler und über dem Gelände', () => {
  const cam = createCameraState();
  const pose = cameraPose(cam, { x: 0, y: 15, z: 0 }, { heightAt: () => 10, isLandAt: () => true });
  assert.ok(pose.z > 0, 'Kamera liegt hinter dem Spieler (+Z)');
  assert.ok(pose.y >= 10.9, 'Kamera bleibt über dem Gelände');
  assert.equal(shortestAngle(0.1, 0.1), 0);
});

test('Rennen ist schneller als Laufen', () => {
  const walk = stepPlayer(start, { forward: 1, right: 0 }, 0, 0.5, flatLand);
  const run = stepPlayer(start, { forward: 1, right: 0, sprint: true }, 0, 0.5, flatLand);
  assert.ok(Math.abs(start.z - walk.z - PLAYER_SPEED * 0.5) < 1e-6);
  assert.ok(Math.abs(start.z - run.z - PLAYER_RUN_SPEED * 0.5) < 1e-6);
  assert.ok(run.z < walk.z, 'Rennen bringt mehr Strecke');
});

test('Springen hebt ab und landet wieder auf dem Boden', () => {
  const jump = stepPlayer(start, { forward: 0, right: 0, jump: true }, 0, 0.05, flatLand);
  assert.equal(jump.grounded, false);
  assert.ok(jump.y > 1, 'Spieler ist in der Luft');
  let air = jump;
  let landed = false;
  for (let i = 0; i < 120; i += 1) {
    air = stepPlayer(air, { forward: 0, right: 0 }, 0, 0.016, flatLand);
    if (air.grounded) {
      landed = true;
      break;
    }
  }
  assert.equal(landed, true, 'Spieler landet wieder');
  assert.ok(Math.abs(air.y - 1) < 1e-6, 'Landung auf dem Boden');
});

test('Spieler sinkt nicht in den Boden ein, wenn es bergauf geht', () => {
  // Boden steigt nach Norden um 0.3 pro Meter (unter der Stufengrenze).
  const slope: TerrainSampler = {
    heightAt: (x, z) => (Math.abs(x) <= 10 && Math.abs(z) <= 10 ? 1 - z * 0.3 : 0.12),
    isLandAt: (x, z) => Math.abs(x) <= 10 && Math.abs(z) <= 10,
  };
  const next = stepPlayer({ ...start, z: 2 }, { forward: 1, right: 0 }, 0, 0.1, slope);
  const ground = slope.heightAt(next.x, next.z);
  assert.ok(next.y >= ground - 1e-9, 'Füße bleiben auf dem Boden');
});

test('Steiler Hang wird nicht hochgelaufen', () => {
  // Ab z < 0 geht es plötzlich steil hoch.
  const cliff: TerrainSampler = {
    heightAt: (x, z) => (Math.abs(x) <= 10 && Math.abs(z) <= 10 ? (z < 0 ? 2.2 : 1) : 0.12),
    isLandAt: (x, z) => Math.abs(x) <= 10 && Math.abs(z) <= 10,
  };
  const before: PlayerState = { x: 0, y: 1, z: 0.2, yaw: Math.PI, moving: false };
  const next = stepPlayer(before, { forward: 1, right: 0 }, 0, 0.2, cliff);
  assert.ok(next.z >= 0, 'Spieler bleibt vor der Steilwand stehen');
  assert.ok(next.y <= 1.3, 'Spieler wird nicht auf die Klippe teleportiert');
});

test('Hindernis blockiert, seitlich gleitet der Spieler weiter', () => {
  const collision = { blocked: (x: number, z: number) => Math.abs(x) < 0.8 && Math.abs(z) < 2 };
  // Breite Wand nach Norden: gerade rein laufen wird gestoppt.
  const wall = { blocked: (x: number, z: number) => Math.abs(x) < 5 && z > -3 && z < 0 };
  const straight = stepPlayer({ ...start, x: 0, z: 0.5 }, { forward: 1, right: 0 }, 0, 0.2, flatLand, wall);
  assert.equal(straight.z, 0.5, 'wird von der Wand gestoppt');
  const slide = stepPlayer({ ...start, x: 0, z: 0.5 }, { forward: 1, right: 1 }, 0, 0.2, flatLand, wall);
  assert.ok(slide.x > 0, 'gleitet zur Seite weg');
  assert.equal(collision.blocked(0, 0), true);
  // Vor einem einzelnen Baum (schmal) weicht der Spieler schräg aus.
  const tree = { blocked: (x: number, z: number) => Math.abs(x) < 0.8 && Math.abs(z) < 2 };
  const around = stepPlayer({ ...start, x: 0, z: 2.5 }, { forward: 1, right: 0 }, 0, 0.2, flatLand, tree);
  assert.ok(around.z < 2.5 && Math.abs(around.x) > 0.01, 'weicht dem Baum aus');
});

test('Aus einem Hindernis kann der Spieler herauslaufen', () => {
  const collision = { blocked: (x: number, z: number) => z > -0.5 };
  const stuck: PlayerState = { x: 0, y: 1, z: 0.2, yaw: 0, moving: false };
  const free = stepPlayer(stuck, { forward: 1, right: 0 }, 0, 0.1, flatLand, collision);
  assert.ok(free.z < stuck.z, 'Spieler läuft aus dem Hindernis heraus');
});

test('Wasser bleibt begehbar', () => {
  const water: TerrainSampler = {
    heightAt: () => 0.12,
    isLandAt: () => true,
  };
  const next = stepPlayer({ x: 0, y: 0.12, z: 0, yaw: 0, moving: false }, { forward: 1, right: 0 }, 0, 0.2, water);
  assert.ok(next.z < 0, 'Spieler läuft aufs Wasser');
  assert.ok(Math.abs(next.y - 0.12) < 1e-6);
});

test('Kamera rückt bei Berg oder Haus im Weg näher heran', () => {
  const cam = createCameraState();
  // Bergwand direkt hinter dem Spieler.
  const wall: TerrainSampler = {
    heightAt: (_x, z) => (z > 3 ? 20 : 1),
    isLandAt: () => true,
  };
  const pose = cameraPose(cam, { x: 0, y: 1, z: 0 }, wall);
  assert.ok(pose.z < cam.distance * 0.5, 'Kamera bleibt vor der Wand');
  assert.ok(Math.hypot(pose.x, pose.z - 0) <= CAMERA_MIN_DISTANCE + 0.01 || pose.z < 3.5);
  assert.ok(pose.y > wall.heightAt(pose.x, pose.z), 'Kamera steckt nicht im Berg');

  const houseBlocked = (x: number, _y: number, z: number) => z > 4;
  const housePose = cameraPose(cam, { x: 0, y: 1, z: 0 }, flatLand, houseBlocked);
  assert.ok(housePose.z < 4, 'Kamera bleibt vor dem Haus');
  assert.ok(Math.hypot(housePose.x, housePose.z) >= CAMERA_MIN_DISTANCE - 0.01);
});
