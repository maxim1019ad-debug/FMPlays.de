import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { VfxSystem } from '../vfx/VfxSystem.ts';
import {
  applyAimAssistDirection,
  computeAimAssist,
  pickAimAssistTarget,
} from './aimAssist.ts';
import { CombatSystem } from './CombatSystem.ts';
import { boxFromCenter } from './collision.ts';
import { TargetRegistry, type DamageTarget } from './targets.ts';

function makeTarget(id: string, x: number, y: number, z: number, radius = 0.5): DamageTarget {
  return {
    id,
    kind: 'npc',
    health: 100,
    maxHealth: 100,
    alive: true,
    center: new THREE.Vector3(x, y, z),
    radius,
  };
}

test('Zielhilfe waehlt das Ziel mit dem kleinsten Winkelabstand', () => {
  const origin = new THREE.Vector3(0, 1.6, 0);
  const forward = new THREE.Vector3(0, 0, 1);
  const near = makeTarget('near', 0.4, 1.6, 10);
  const far = makeTarget('far', 2.5, 1.6, 10);
  const hit = pickAimAssistTarget(origin, forward, [far, near], [], 50, 0.3);
  assert.ok(hit);
  assert.equal(hit.target.id, 'near');
  assert.ok(hit.angle < 0.1);
});

test('Zielhilfe ignoriert tote Ziele, Ziele ausserhalb des Kegels und Ziele hinter Waenden', () => {
  const origin = new THREE.Vector3(0, 1.6, 0);
  const forward = new THREE.Vector3(0, 0, 1);
  const dead = makeTarget('dead', 0, 1.6, 8);
  dead.alive = false;
  const outside = makeTarget('outside', 8, 1.6, 8);
  const behindWall = makeTarget('behindWall', 0, 1.6, 12);
  const wall = boxFromCenter(0, 2, 6, 8, 4, 0.5);
  assert.equal(pickAimAssistTarget(origin, forward, [dead, outside], [], 50, 0.2), null);
  assert.equal(pickAimAssistTarget(origin, forward, [behindWall], [wall], 50, 0.2), null);
  // Ohne Wand wird dasselbe Ziel gefunden.
  const free = pickAimAssistTarget(origin, forward, [behindWall], [], 50, 0.2);
  assert.ok(free);
  assert.equal(free.target.id, 'behindWall');
});

test('Zielhilfe: Ziel dicht an einer Wand (Wand knapp hinter der Zielmitte) bleibt waehlbar', () => {
  const origin = new THREE.Vector3(0, 1.6, 0);
  const forward = new THREE.Vector3(0, 0, 1);
  const target = makeTarget('nearWall', 0, 1.6, 10);
  // Wand beginnt bei z = 9,65 (0,35 m vor der Zielmitte); das Ziel ragt noch davor.
  const wall = boxFromCenter(0, 2, 9.8, 8, 4, 0.3);
  const hit = pickAimAssistTarget(origin, forward, [target], [wall], 50, 0.2);
  assert.ok(hit, 'Wand direkt am Ziel darf die Zielhilfe nicht blockieren');
  assert.equal(hit.target.id, 'nearWall');
});

test('Zielhilfe: Touch staerker als Maus, abschaltbar, kein Vollauto-Aim', () => {
  const origin = new THREE.Vector3(0, 1.6, 0);
  const forward = new THREE.Vector3(0, 0, 1);
  const target = makeTarget('npc', 0.5, 1.6, 10);
  const touch = computeAimAssist(origin, forward, [target], [], {
    enabled: true,
    touch: true,
    aiming: true,
    firing: false,
  });
  const mouse = computeAimAssist(origin, forward, [target], [], {
    enabled: true,
    touch: false,
    aiming: true,
    firing: false,
  });
  const off = computeAimAssist(origin, forward, [target], [], {
    enabled: false,
    touch: true,
    aiming: true,
    firing: true,
  });
  assert.ok(touch);
  assert.ok(mouse);
  assert.equal(off, null);
  assert.ok(touch.strength > mouse.strength, 'Touch muss staerker ziehen als Maus');
  assert.ok(touch.strength <= 0.6, 'Zielhilfe darf kein Vollauto-Aim sein');
  assert.ok(mouse.strength <= 0.25, 'Maus bleibt dezent');

  // Richtung wird nur teilweise gezogen, nicht komplett auf das Ziel gesetzt.
  const out = new THREE.Vector3();
  applyAimAssistDirection(forward, origin, target.center, touch.strength, out);
  assert.ok(out.z > 0.99);
  assert.ok(out.x > 0 && out.x < 0.2, 'Richtung wird sanft angezogen, nicht voll gesperrt');
});

test('Kampfsystem: Zielhilfe laesst einen knapp daneben liegenden Schuss treffen', () => {
  const registry = new TargetRegistry(null);
  registry.register(makeTarget('npc', 0, 1.6, 10, 0.5));
  const vfx = {
    spawnMuzzleFlash: () => undefined,
    spawnSmoke: () => undefined,
    spawnTracer: () => undefined,
    spawnSpark: () => undefined,
    spawnShell: () => undefined,
    spawnBulletHole: () => undefined,
  } as unknown as VfxSystem;
  const combat = new CombatSystem({
    bus: null,
    targets: registry,
    vfx,
    audio: null,
    boxes: [],
    callbacks: {
      onRecoil: () => undefined,
      onWeaponKick: () => undefined,
      onHitMarker: () => undefined,
    },
  });
  combat.equip('pistol');
  const angle = 0.06;
  const forward = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
  const eye = new THREE.Vector3(0, 1.6, 0);
  const ctx = {
    eye,
    forward,
    right: new THREE.Vector3(1, 0, 0),
    up: new THREE.Vector3(0, 1, 0),
    muzzle: new THREE.Vector3(0.2, 1.5, 0.4),
    moveFactor: 0,
  };
  const input = {
    fireHeld: false,
    firePressed: true,
    aimHeld: true,
    reloadPressed: false,
    weaponSlot: 0,
    nextWeaponPressed: false,
    wheel: 0,
  };
  // Ohne Zielhilfe: Schuss geht knapp vorbei.
  combat.update(0.016, input, ctx);
  assert.equal(registry.get('npc')!.health, 100);
  // Mit Touch-Zielhilfe: Schuss trifft.
  const assist = computeAimAssist(eye, forward, registry.getTargets(), [], {
    enabled: true,
    touch: true,
    aiming: true,
    firing: true,
  });
  assert.ok(assist);
  for (let i = 0; i < 5; i += 1) {
    combat.update(0.05, input, { ...ctx, aimAssist: { point: assist.point, strength: assist.strength } });
  }
  assert.ok(registry.get('npc')!.health < 100, 'Zielhilfe muss den Schuss treffen lassen');
});
