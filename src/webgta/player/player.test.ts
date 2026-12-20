import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { VfxSystem } from '../vfx/VfxSystem.ts';
import { boxFromCenter, findGroundY, rayBox, resolveHorizontal, type HorizontalMoveResult } from './collision.ts';
import {
  WEAPONS,
  WEAPON_ORDER,
  QUICK_SLOTS,
  computeSpreadAngle,
  createInitialWeaponStates,
  DEG_TO_RAD,
  PLAYER_START,
  PLAYER_TUNING,
} from './playerConfig.ts';
import { PlayerController } from './PlayerController.ts';
import { ProjectilePool } from './ProjectilePool.ts';
import { TargetRegistry, type DamageInfo, type DamageTarget } from './targets.ts';

test('Spieler laeuft vom Startpunkt frei los und die Weltgrenze deckt die Stadt ab', () => {
  assert.ok(PLAYER_TUNING.worldLimit >= 780, 'Weltgrenze muss bis an den Stadtrand reichen');
  assert.ok(Math.abs(PLAYER_START.x) < PLAYER_TUNING.worldLimit);
  assert.ok(Math.abs(PLAYER_START.z) < PLAYER_TUNING.worldLimit);
  const controller = new PlayerController({
    bus: null,
    colliders: [],
    spawn: { x: PLAYER_START.x, y: 0.16, z: PLAYER_START.z, yaw: PLAYER_START.yaw },
  });
  const input = {
    moveX: 0,
    moveZ: 1,
    sprint: true,
    jumpPressed: false,
    crouchHeld: false,
    aimHeld: false,
  };
  // Kamera schaut nach -Z, W laeuft in Blickrichtung.
  for (let i = 0; i < 10; i += 1) controller.update(0.05, input, Math.PI);
  assert.ok(controller.position.z < PLAYER_START.z - 1.5, 'Spieler muss sich frei bewegen koennen');
  assert.ok(controller.sprinting, 'Sprinten mit Ausdauer muss aktiv sein');
});

test('Waffenplan: 4 Schnellplätze zuerst (Fäuste, Pistole, SMG, Schrotflinte), danach die neuen Waffen', () => {
  assert.deepEqual(WEAPON_ORDER.slice(0, 4), ['fists', 'pistol', 'smg', 'shotgun']);
  assert.equal(WEAPON_ORDER.length, 19);
  assert.deepEqual(QUICK_SLOTS, ['fists', 'pistol', 'smg', 'shotgun']);
  assert.equal(WEAPONS.fists.slot, 1);
  assert.equal(WEAPONS.pistol.slot, 2);
  assert.equal(WEAPONS.smg.slot, 3);
  assert.equal(WEAPONS.shotgun.slot, 4);
  assert.equal(WEAPONS.fists.kind, 'melee');
  assert.equal(WEAPONS.pistol.kind, 'hitscan');
  assert.equal(WEAPONS.smg.kind, 'projectile');
  assert.equal(WEAPONS.shotgun.kind, 'hitscan');
  assert.ok(WEAPONS.shotgun.pellets > 1);
  assert.ok(WEAPONS.smg.automatic);
  const states = createInitialWeaponStates();
  for (const id of WEAPON_ORDER) {
    const def = WEAPONS[id];
    assert.equal(states[id].magazine, def.magazineSize);
    assert.equal(states[id].reserve, def.startReserve);
  }
});

test('Streuung: Zielen verringert Spread, Bloom erhöht ihn', () => {
  const pistol = WEAPONS.pistol;
  const hip = computeSpreadAngle(pistol, false, 0, 0);
  const aim = computeSpreadAngle(pistol, true, 0, 0);
  const bloom = computeSpreadAngle(pistol, false, 1, 0);
  assert.ok(hip > aim);
  assert.ok(bloom > hip);
  assert.ok(Math.abs(hip - pistol.spreadHip * DEG_TO_RAD) < 1e-9);
  // Fäuste haben keine Streuung.
  assert.equal(computeSpreadAngle(WEAPONS.fists, false, 0, 1), 0);
});

test('Kollision: Strahl gegen Box, Kreis wird herausgeschoben, Stufe ist begehbar', () => {
  const wall = boxFromCenter(0, 5, -5, 4, 10, 2);
  const t = rayBox(0, 1, 0, 0, 0, -1, wall);
  assert.ok(Math.abs(t - 4) < 1e-9);
  assert.equal(rayBox(0, 1, 0, 0, 1, 0, wall), Infinity);

  const out: HorizontalMoveResult = { x: 0, z: 0, blocked: false };
  // Spieler läuft von (0,3) gegen die Wand bei z=-4 (Frontfläche); Radius 0.36.
  resolveHorizontal(0, 0, -3.9, 0.36, 1.8, 0.32, [wall], out);
  assert.ok(out.blocked);
  assert.ok(Math.abs(out.z - -3.64) < 1e-6);
  assert.equal(out.x, 0);

  // Gehwegkante (0.16 hoch) blockiert nicht und wird als Boden erkannt.
  const sidewalk = boxFromCenter(0, 0.08, 0, 10, 0.16, 4);
  resolveHorizontal(0, 0, 0, 0.36, 1.8, 0.32, [sidewalk], out);
  assert.equal(out.blocked, false);
  assert.equal(findGroundY(0, 0, 0, 0.36, 0.32, [sidewalk]), 0.16);
  // Gebäudeoberkante (hoch) ist kein Boden.
  assert.equal(findGroundY(0, 1, 0, 0.36, 0.32, [wall]), 0);
});

test('Spieler faellt bei grossem Zeitschritt nicht durch erhoehte Boeden', () => {
  const platform = boxFromCenter(0, 1, 0, 8, 2, 8); // Oberkante y = 2
  const controller = new PlayerController({
    bus: null,
    colliders: [platform],
    spawn: { x: 0, y: 6, z: 0, yaw: 0 },
  });
  const idle = { moveX: 0, moveZ: 0, sprint: false, jumpPressed: false, crouchHeld: false, aimHeld: false };
  for (let i = 0; i < 40; i += 1) controller.update(0.05, idle, 0);
  assert.equal(controller.grounded, true);
  assert.ok(Math.abs(controller.position.y - 2) < 1e-6, `Spieler landet auf der Plattform (y=${controller.position.y})`);
});

test('Spieler-Schaden: Panzerung faengt ab, Event meldet echten Lebensverlust, NaN wird ignoriert', () => {
  const controller = new PlayerController({
    bus: null,
    colliders: [],
    spawn: { x: 0, y: 0, z: 0, yaw: 0 },
  });
  controller.armor = 50;
  controller.applyDamage(60, 'test');
  assert.equal(controller.armor, 0);
  assert.equal(controller.health, 90);
  controller.applyDamage(Number.NaN, 'test');
  assert.equal(controller.health, 90);
  controller.heal(Number.NaN);
  assert.equal(controller.health, 90);
  controller.addCash(Number.NaN);
  assert.equal(controller.cash, PLAYER_TUNING.startCash);
  // Gespeicherter Tod (0 HP) darf nach dem Laden nicht als lebender Spieler mit 0 HP starten.
  controller.restoreStats({ health: 0, armor: 0, stamina: 50, cash: 10 });
  assert.equal(controller.dead, false);
  assert.ok(controller.health >= 1);
});

test('TargetRegistry: Treffer per Strahl, Schaden über onDamage, Ausschalten', () => {
  const bus = new EventBus<WebGtaEvents>();
  const events: WebGtaEvents['onDamage'][] = [];
  bus.on('onDamage', (payload) => events.push(payload));
  const registry = new TargetRegistry(bus);
  let callbackInfo: DamageInfo | null = null;
  const unregister = registry.register({
    id: 'npc-1',
    kind: 'npc',
    health: 30,
    maxHealth: 30,
    alive: true,
    center: new THREE.Vector3(0, 1, 5),
    radius: 0.5,
    onDamage: (info) => {
      callbackInfo = info;
    },
  });

  const hit = registry.raycast(0, 1, 0, 0, 0, 1, 50);
  assert.ok(hit);
  assert.equal(hit.target.id, 'npc-1');

  const info = registry.applyDamage('npc-1', 12, 'player', { x: 0, y: 1, z: 5 });
  assert.ok(info);
  assert.equal(info.amount, 12);
  assert.equal(info.health, 18);
  assert.equal(events.length, 1);
  assert.equal(events[0]!.targetId, 'npc-1');
  assert.equal(events[0]!.targetKind, 'npc');
  assert.equal(callbackInfo!.killed, false);

  const kill = registry.applyDamage('npc-1', 99, 'player', { x: 0, y: 1, z: 5 });
  assert.equal(kill!.killed, true);
  assert.equal(registry.raycast(0, 1, 0, 0, 0, 1, 50), null, 'totes Ziel wird nicht mehr getroffen');
  assert.equal(registry.applyDamage('npc-1', 10, 'player', { x: 0, y: 1, z: 5 }), null);

  // Nicht-endlicher Schaden darf nichts veraendern.
  registry.register(makeTarget('npc-nan', 0, 1, 5));
  assert.equal(registry.applyDamage('npc-nan', Number.NaN, 'player', { x: 0, y: 1, z: 5 }), null);
  assert.equal(registry.get('npc-nan')!.health, 100);
  registry.unregister('npc-nan');

  unregister();
  assert.equal(registry.count, 0);
});

function makeTarget(id: string, x: number, y: number, z: number): DamageTarget {
  return {
    id,
    kind: 'npc',
    health: 100,
    maxHealth: 100,
    alive: true,
    center: new THREE.Vector3(x, y, z),
    radius: 0.5,
  };
}

test('Projektil-Pool trifft Ziel mit Zwischenstrahl auch bei großem Zeitschritt', () => {
  const registry = new TargetRegistry(null);
  registry.register({
    id: 'npc-2',
    kind: 'npc',
    health: 20,
    maxHealth: 20,
    alive: true,
    center: new THREE.Vector3(0, 1.5, 20),
    radius: 0.6,
  });
  const pool = new ProjectilePool();
  const spawned = pool.spawn({
    x: 0,
    y: 1.5,
    z: 0,
    dx: 0,
    dy: 0,
    dz: 1,
    speed: 150,
    damage: 14,
    range: 100,
    sourceId: 'player',
  });
  assert.equal(spawned, true);
  let targetHits = 0;
  let killedFlag = false;
  const vfx = {
    spawnTracer: () => undefined,
    spawnSpark: () => undefined,
  } as unknown as VfxSystem;
  for (let tick = 0; tick < 3; tick += 1) {
    pool.update(0.05, [], registry, vfx, {
      onTargetHit: (_id, killed) => {
        targetHits += 1;
        killedFlag = killed;
      },
      onImpact: () => undefined,
    });
  }
  assert.equal(targetHits, 1);
  assert.equal(killedFlag, false);
  assert.equal(registry.get('npc-2')!.health, 6);
  assert.equal(pool.activeCount, 0);
  pool.dispose();
});

test('Projektil-Pool prallt an Wand ab und trifft Ziel dahinter nicht', () => {
  const registry = new TargetRegistry(null);
  registry.register({
    id: 'npc-3',
    kind: 'npc',
    health: 20,
    maxHealth: 20,
    alive: true,
    center: new THREE.Vector3(0, 1.5, 20),
    radius: 0.6,
  });
  const wall = boxFromCenter(0, 3, 10, 8, 6, 0.5);
  const pool = new ProjectilePool();
  pool.spawn({
    x: 0,
    y: 1.5,
    z: 0,
    dx: 0,
    dy: 0,
    dz: 1,
    speed: 150,
    damage: 14,
    range: 100,
    sourceId: 'player',
  });
  let wallImpacts = 0;
  const vfx = {
    spawnTracer: () => undefined,
    spawnSpark: () => undefined,
  } as unknown as VfxSystem;
  for (let tick = 0; tick < 2; tick += 1) {
    pool.update(0.05, [wall], registry, vfx, {
      onTargetHit: () => {
        throw new Error('Ziel hinter Wand darf nicht getroffen werden');
      },
      onImpact: (_x, _y, _z, hitTarget) => {
        if (!hitTarget) wallImpacts += 1;
      },
    });
  }
  assert.equal(wallImpacts, 1);
  assert.equal(registry.get('npc-3')!.health, 20);
  pool.dispose();
});
