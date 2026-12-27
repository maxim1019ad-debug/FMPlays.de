import assert from 'node:assert/strict';
import test from 'node:test';
import { CAMERA_MAX_PITCH, CAMERA_MIN_PITCH, PLAYER_SPEED } from '../shared/constants.ts';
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
