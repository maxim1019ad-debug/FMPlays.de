import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { buildCollisionFromWorld, createCollisionWorld, findFreeSpot, type Collider } from './collision.ts';

/** Baut eine kleine Welt mit einem Haus und einem Baum als InstancedMeshes. */
function sampleWorld(): THREE.Group {
  const group = new THREE.Group();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const houses = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), 1);
  houses.name = 'city-walls';
  const mHouse = new THREE.Matrix4().compose(
    new THREE.Vector3(0, 0.5, 0),
    new THREE.Quaternion(),
    new THREE.Vector3(1.2, 1, 1.2),
  );
  houses.setMatrixAt(0, mHouse);
  const trees = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), 1);
  trees.name = 'tree-trunks';
  const mTree = new THREE.Matrix4().compose(
    new THREE.Vector3(6, 0.5, 0),
    new THREE.Quaternion(),
    new THREE.Vector3(0.13, 1, 0.13),
  );
  trees.setMatrixAt(0, mTree);
  group.add(houses, trees);
  return group;
}

const players = createCollisionWorld([]);

test('Ohne Hindernisse ist der Weg frei', () => {
  assert.equal(players.blocked(0, 0), false);
  assert.equal(players.count, 0);
});

test('Haus blockiert den Spieler, auch wenn es um 90 Grad gedreht ist', () => {
  const house: Collider = { x: 2, z: 0, halfX: 0.4, halfZ: 0.2, rotY: Math.PI / 2, top: 1.5 };
  const world = createCollisionWorld([house]);
  // Längsseite liegt nach der Drehung entlang Z.
  assert.equal(world.blocked(2, 0.25), true, 'in der Längsseite');
  assert.equal(world.blocked(2.3, 0.25), true, 'am Rand der Längsseite');
  assert.equal(world.blocked(2.3, 8), false, 'weit weg');
  // Kamera wird nur unterhalb der Hausoberkante geblockt.
  assert.equal(world.cameraBlocked(2, 0.5, 0), true);
  assert.equal(world.cameraBlocked(2, 4, 0), false, 'über dem Dach');
});

test('Baum blockiert nicht mehr: man kann durch Bäume laufen (v0.7)', () => {
  const world = buildCollisionFromWorld(sampleWorld());
  assert.equal(world.blocked(6, 0), false, 'durch den Baum laufen ist frei');
  assert.equal(world.blocked(6.2, 0.1), false);
  assert.equal(world.cameraBlocked(6, 1, 0), false, 'Kamera wird vom Baum nicht geblockt');
  // Das Haus bleibt fest.
  assert.equal(world.blocked(0, 0), true, 'Haus blockiert weiter');
  assert.equal(world.blocked(6, 5), false);
});

test('Runde Hindernisse blockieren kreisförmig (allgemeine Kollision)', () => {
  const tree: Collider = { x: -3, z: -3, halfX: 0.3, halfZ: 0.3, rotY: 0, top: 2.5 };
  const world = createCollisionWorld([tree]);
  assert.equal(world.blocked(-3, -3), true);
  assert.equal(world.blocked(-3 + 0.5, -3), true, 'Spieler-Radius zählt mit');
  assert.equal(world.blocked(-3 + 1.5, -3), false);
});

test('Startplatz weicht einem Haus aus und bleibt auf Land', () => {
  const house: Collider = { x: 0, z: 0, halfX: 0.8, halfZ: 0.8, rotY: 0, top: 1.5 };
  const world = createCollisionWorld([house]);
  const terrain = {
    heightAt: () => 1,
    isLandAt: (x: number, z: number) => Math.abs(x) <= 10 && Math.abs(z) <= 10,
    landAt: (x: number, z: number) => Math.abs(x) <= 10 && Math.abs(z) <= 10,
  };
  const spot = findFreeSpot({ x: 0, z: 0 }, terrain, world);
  assert.equal(world.blocked(spot.x, spot.z), false, 'Startplatz ist frei');
  assert.equal(terrain.landAt(spot.x, spot.z), true);
  assert.ok(Math.hypot(spot.x, spot.z) < 3, 'Startplatz ist nicht weit weg');
});
