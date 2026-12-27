import assert from 'node:assert/strict';
import test from 'node:test';
import { createCollisionWorld, findFreeSpot, type Collider } from './collision.ts';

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

test('Baum blockiert kreisförmig', () => {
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
