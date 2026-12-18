import assert from 'node:assert/strict';
import test from 'node:test';
import { underwaterCutoffHz } from '../core/AudioEngine.ts';
import { WATER_LEVEL } from '../world/cityPlan.ts';
import { PlayerController } from './PlayerController.ts';
import {
  WATER_TUNING,
  isHeadUnderwater,
  isWaterAt,
  stepOxygen,
  swimTargetFeetY,
} from './water.ts';

function input(overrides: Partial<Parameters<PlayerController['update']>[1]> = {}) {
  return {
    moveX: 0,
    moveZ: 0,
    sprint: false,
    jumpPressed: false,
    crouchHeld: false,
    aimHeld: false,
    coverPressed: false,
    ...overrides,
  };
}

const groundAt = (x: number, z: number): number => {
  void x;
  return z > WATER_TUNING.waterlineZ ? WATER_LEVEL : 0.16;
};

test('Wasserflaeche: Lagunenbucht und Hafen liegen im Wasser, Land nicht', () => {
  assert.equal(isWaterAt(300, 760), true, 'Lagunenbucht');
  assert.equal(isWaterAt(-300, 760), true, 'Hafen Eisenkai');
  assert.equal(isWaterAt(300, 700), false, 'Strand/Promenade');
  assert.equal(isWaterAt(-300, 700), false, 'Kai');
  assert.equal(isWaterAt(-700, -700), false, 'Stadt');
  assert.equal(isWaterAt(900, 760), false, 'ausserhalb der Welt');
  assert.equal(WATER_TUNING.surfaceY, WATER_LEVEL);
});

test('Sauerstoff: unter Wasser verbrauchen, an der Oberflaeche auffuellen, bei 0 Schaden', () => {
  let oxygen = WATER_TUNING.oxygenMax;
  let damage = 0;
  for (let i = 0; i < 10; i += 1) {
    const res = stepOxygen(oxygen, true, 0.1);
    oxygen = res.oxygen;
    damage += res.damage;
  }
  assert.ok(oxygen < WATER_TUNING.oxygenMax, 'Sauerstoff sinkt beim Tauchen');
  assert.ok(Math.abs(oxygen - (WATER_TUNING.oxygenMax - WATER_TUNING.oxygenDrain)) < 1e-6);
  assert.equal(damage, 0);

  const empty = stepOxygen(0, true, 0.1);
  assert.equal(empty.oxygen, 0);
  assert.ok(empty.damage > 0, 'bei 0 Sauerstoff gibt es Schaden');

  let refill = 20;
  for (let i = 0; i < 10; i += 1) refill = stepOxygen(refill, false, 0.1).oxygen;
  assert.ok(refill > 20 + WATER_TUNING.oxygenRefill * 0.5, 'Sauerstoff fuellt sich an der Oberflaeche auf');
});

test('Schwimmhoehen: an der Oberflaeche bleibt der Kopf ueber Wasser, beim Tauchen darunter', () => {
  const surfaceFeet = swimTargetFeetY(false);
  const diveFeet = swimTargetFeetY(true);
  assert.ok(surfaceFeet > diveFeet);
  assert.equal(isHeadUnderwater(surfaceFeet, 1.62), false);
  assert.equal(isHeadUnderwater(diveFeet, 1.62), true);
});

test('Controller: schwimmt, geht nicht unter, verbraucht Ausdauer', () => {
  const controller = new PlayerController({
    bus: null,
    colliders: [],
    spawn: { x: 300, y: WATER_LEVEL - 1.5, z: 730, yaw: 0 },
    groundHeight: groundAt,
  });
  // Am Wasser treiben (ohne Eingabe): bleibt an der Oberflaeche.
  for (let i = 0; i < 40; i += 1) controller.update(0.05, input(), 0);
  assert.equal(controller.inWater, true);
  assert.equal(controller.grounded, false);
  assert.ok(Math.abs(controller.position.y - swimTargetFeetY(false)) < 0.05, 'schwimmt an der Oberflaeche');
  assert.equal(controller.underwater, false);
  assert.equal(controller.oxygen, WATER_TUNING.oxygenMax);

  // Schwimmen nach +Z (Kamera 0 = +Z): Ausdauer sinkt, Hoehe bleibt.
  const staminaBefore = controller.stamina;
  for (let i = 0; i < 20; i += 1) controller.update(0.05, input({ moveZ: 1 }), 0);
  assert.ok(controller.stamina < staminaBefore, 'Ausdauer wird beim Schwimmen verbraucht');
  assert.ok(controller.position.z > 730.5, 'Spieler schwimmt vorwaerts');
  assert.ok(controller.position.y > WATER_LEVEL - 1.7, 'geht nicht unter');

  // Weit draussen in tiefem Wasser bleibt er ueber lange Zeit an der Oberflaeche.
  for (let i = 0; i < 200; i += 1) controller.update(0.05, input(), 0);
  assert.ok(controller.position.y > WATER_LEVEL - 1.6);
  assert.equal(controller.dead, false);
});

test('Controller: Tauchen verbraucht Sauerstoff, bei 0 Sauerstoff Schaden bis zum Auftauchen', () => {
  const controller = new PlayerController({
    bus: null,
    colliders: [],
    spawn: { x: 300, y: WATER_LEVEL - 1.5, z: 750, yaw: 0 },
    groundHeight: groundAt,
  });
  // C/Strg halten = abtauchen.
  for (let i = 0; i < 40; i += 1) controller.update(0.05, input({ crouchHeld: true }), 0);
  assert.equal(controller.inWater, true);
  assert.equal(controller.diving, true);
  assert.equal(controller.underwater, true);
  assert.ok(controller.oxygen < WATER_TUNING.oxygenMax, 'Sauerstoff sinkt unter Wasser');
  assert.ok(controller.position.y < WATER_LEVEL - 2.0, 'Spieler ist abgetaucht');

  // Sauerstoff leer: Schaden setzt ein.
  controller.oxygen = 0;
  const healthBefore = controller.health;
  for (let i = 0; i < 60; i += 1) controller.update(0.05, input({ crouchHeld: true }), 0);
  assert.ok(controller.health < healthBefore, 'bei 0 Sauerstoff nimmt der Spieler Schaden');

  // Auftauchen: Sauerstoff fuellt sich wieder, kein weiterer Schaden.
  for (let i = 0; i < 80; i += 1) controller.update(0.05, input(), 0);
  assert.equal(controller.underwater, false);
  assert.ok(controller.oxygen > 60, 'Sauerstoff fuellt sich beim Auftauchen auf');
  const healthAfterSurface = controller.health;
  for (let i = 0; i < 40; i += 1) controller.update(0.05, input(), 0);
  assert.equal(controller.health, healthAfterSurface, 'ueber Wasser kein Erstickungsschaden');
});

test('Controller: an Land klettern an Ufer/Kante', () => {
  // Schwimmt knapp vor der Wasserlinie (z = 720.9) und zieht nach Norden (-Z) an Land.
  const controller = new PlayerController({
    bus: null,
    colliders: [],
    spawn: { x: 300, y: WATER_LEVEL - 1.5, z: 720.9, yaw: Math.PI },
    groundHeight: groundAt,
  });
  controller.update(0.05, input({ moveZ: 1 }), Math.PI);
  assert.equal(controller.inWater, false, 'klettert an der Kante heraus');
  assert.ok(controller.position.z < 720.3, 'steht an Land');
  assert.ok(controller.position.y >= 0.15, 'wird auf die Kante gehoben');
  assert.equal(controller.grounded, true);
});

test('Controller: Teleport setzt Deckung und Wasserzustand zurueck', () => {
  const controller = new PlayerController({
    bus: null,
    colliders: [],
    spawn: { x: 300, y: WATER_LEVEL - 1.5, z: 750, yaw: 0 },
    groundHeight: groundAt,
  });
  for (let i = 0; i < 30; i += 1) controller.update(0.05, input({ crouchHeld: true }), 0);
  assert.equal(controller.underwater, true);
  controller.teleport(-24, 0.16, 10, 0);
  assert.equal(controller.inWater, false);
  assert.equal(controller.underwater, false);
  assert.equal(controller.oxygen, WATER_TUNING.oxygenMax);
});

test('Unterwasser-Sound: Lowpass-Grenzfrequenz wird zum Tauchen hin deutlich gedaempft', () => {
  assert.ok(Math.abs(underwaterCutoffHz(0) - 20000) < 1e-6);
  const under = underwaterCutoffHz(1);
  assert.ok(under > 200 && under < 1000, `Grenzfrequenz unter Wasser (${under} Hz)`);
  assert.ok(underwaterCutoffHz(0.5) < underwaterCutoffHz(0) && underwaterCutoffHz(0.5) > under);
});
