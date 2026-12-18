import assert from 'node:assert/strict';
import test from 'node:test';
import { boxFromCenter, isCircleFree, resolveHorizontal, type HorizontalMoveResult } from './collision.ts';
import { PLAYER_TUNING } from './playerConfig.ts';
import { PlayerController } from './PlayerController.ts';
import { findVaultTarget, type VaultTuning } from './vault.ts';
import { createDefaultSave, sanitizeSave, SAVE_KEY } from '../save/SaveManager.ts';

const idleInput = { moveX: 0, moveZ: 0, sprint: false, jumpPressed: false, crouchHeld: false, aimHeld: false };

function walkInput(overrides: Partial<typeof idleInput> = {}): typeof idleInput {
  return { moveX: 0, moveZ: 1, sprint: false, jumpPressed: false, crouchHeld: false, aimHeld: false, ...overrides };
}

test('Ausdauer: Sprinten senkt sie, leer beendet den Sprint, Gehen/Stehen regeneriert', () => {
  const controller = new PlayerController({
    bus: null,
    colliders: [],
    spawn: { x: 0, y: 0, z: 0, yaw: 0 },
  });
  // Sprinten verbraucht Ausdauer und ist schneller als Gehen.
  for (let i = 0; i < 8; i += 1) controller.update(0.05, walkInput({ sprint: true }), 0);
  assert.equal(controller.sprinting, true);
  assert.ok(controller.stamina < PLAYER_TUNING.maxStamina, 'Ausdauer muss sinken');
  const sprintSpeed = Math.hypot(controller.velocity.x, controller.velocity.z);
  assert.ok(sprintSpeed > PLAYER_TUNING.walkSpeed + 1, `Sprint ist schneller als Gehen (${sprintSpeed})`);

  // Ausdauer bis zur Mindestschwelle leerlaufen lassen.
  for (let i = 0; i < 400 && controller.sprinting; i += 1) {
    controller.update(0.05, walkInput({ sprint: true }), 0);
  }
  assert.ok(controller.stamina <= PLAYER_TUNING.minStaminaToSprint + 1e-6, 'Ausdauer sinkt bis zur Mindestschwelle');
  assert.equal(controller.sprinting, false, 'leere Ausdauer beendet den Sprint');
  assert.equal(controller.exhausted, true, 'leere Ausdauer sperrt den Sprint');
  // Ein paar Schritte ohne Sprint: Geschwindigkeit sinkt auf Gehtempo.
  for (let i = 0; i < 2; i += 1) controller.update(0.05, walkInput(), 0);
  const exhaustedSpeed = Math.hypot(controller.velocity.x, controller.velocity.z);
  assert.ok(exhaustedSpeed < PLAYER_TUNING.walkSpeed + 0.3, `ohne Ausdauer auf Gehtempo (${exhaustedSpeed})`);

  // Mit Sprinttaste: gesperrt, bis die Ausdauer über die Erholungsschwelle steigt.
  let recoveredAt = -1;
  for (let i = 0; i < 200; i += 1) {
    controller.update(0.05, walkInput({ sprint: true }), 0);
    if (controller.exhausted) {
      assert.equal(controller.sprinting, false, 'gesperrt bis zur Erholungsschwelle');
    } else if (controller.sprinting) {
      recoveredAt = controller.stamina;
      break;
    }
  }
  assert.ok(recoveredAt >= PLAYER_TUNING.staminaRecoverThreshold - 1, 'Sprint erst nach Erholung wieder frei');

  // Stehen regeneriert ebenfalls (nach kurzer Verzögerung).
  const before = controller.stamina;
  for (let i = 0; i < 40; i += 1) controller.update(0.05, idleInput, 0);
  assert.ok(controller.stamina > before, 'Stehen regeneriert Ausdauer');
});

test('Springen: kein Doppelsprung in der Luft, Landung setzt zurück', () => {
  const controller = new PlayerController({
    bus: null,
    colliders: [],
    spawn: { x: 0, y: 0, z: 0, yaw: 0 },
  });
  controller.update(0.016, { ...idleInput, jumpPressed: true }, 0);
  assert.equal(controller.grounded, false);
  assert.ok(controller.velocity.y > 0);
  const vyAfterJump = controller.velocity.y;
  controller.update(0.05, idleInput, 0);
  const vyMidAir = controller.velocity.y;
  assert.ok(vyMidAir < vyAfterJump, 'Schwerkraft bremst den Sprung');
  // Zweiter Sprung in der Luft darf nichts auslösen.
  controller.update(0.016, { ...idleInput, jumpPressed: true }, 0);
  assert.ok(controller.velocity.y < vyMidAir, 'kein Doppelsprung in der Luft');
  // Landen.
  for (let i = 0; i < 80; i += 1) controller.update(0.05, idleInput, 0);
  assert.equal(controller.grounded, true);
  assert.ok(Math.abs(controller.position.y) < 1e-6);
});

test('Vault-Erkennung: Höhe, Tiefe, Winkel und freier Landepunkt', () => {
  const tuning: VaultTuning = { ...PLAYER_TUNING.vault, reach: 2.0 };
  const base = { x: 0, y: 0, z: 0, radius: PLAYER_TUNING.radius, standHeight: PLAYER_TUNING.standHeight, stepHeight: PLAYER_TUNING.stepHeight, tuning };

  // Niedrige Mauer direkt vor dem Spieler (1,0 m hoch) -> überkletterbar.
  const lowWall = boxFromCenter(0, 0.5, -1.2, 6, 1.0, 0.4);
  const ok = findVaultTarget({ ...base, dirX: 0, dirZ: -1, boxes: [lowWall] });
  assert.ok(ok, 'niedrige Mauer muss überkletterbar sein');
  assert.ok(ok!.landingZ < -1.4, 'Landepunkt liegt hinter der Mauer');
  assert.equal(ok!.topY, 1.0);
  assert.ok(Math.abs(ok!.landingY) < 1e-6);

  // Zu hoch (2,0 m) -> kein Vault.
  const highWall = boxFromCenter(0, 1.0, -1.2, 6, 2.0, 0.4);
  assert.equal(findVaultTarget({ ...base, dirX: 0, dirZ: -1, boxes: [highWall] }), null);

  // Zu niedrig (0,2 m, nur eine Stufe) -> kein Vault.
  const step = boxFromCenter(0, 0.1, -1.2, 6, 0.2, 0.4);
  assert.equal(findVaultTarget({ ...base, dirX: 0, dirZ: -1, boxes: [step] }), null);

  // Winkel: 30° schräg zur Fläche okay, 75° (fast seitlich) nicht.
  const shallow = Math.sin(Math.PI / 6);
  const shallowZ = -Math.cos(Math.PI / 6);
  const okAngle = findVaultTarget({ ...base, dirX: shallow, dirZ: shallowZ, boxes: [lowWall] });
  assert.ok(okAngle, '30° Anlaufwinkel muss gehen');
  const steep = Math.sin((75 * Math.PI) / 180);
  const steepZ = -Math.cos((75 * Math.PI) / 180);
  assert.equal(findVaultTarget({ ...base, dirX: steep, dirZ: steepZ, boxes: [lowWall] }), null, '75° ist zu schräg');

  // Landepunkt hinter der Mauer durch eine zweite Wand blockiert -> kein Vault.
  const behind = boxFromCenter(0, 1, -1.75, 6, 2.0, 0.2);
  assert.equal(findVaultTarget({ ...base, dirX: 0, dirZ: -1, boxes: [lowWall, behind] }), null);

  // Zu tiefes Hindernis (Autobreite > maxDepth) -> kein Vault.
  const veryDeep = boxFromCenter(0, 0.5, -2.5, 6, 1.0, 3.0);
  const narrowTuning = { ...tuning, maxDepth: 1.0 };
  assert.equal(findVaultTarget({ ...base, tuning: narrowTuning, dirX: 0, dirZ: -1, boxes: [veryDeep] }), null);
});

test('Vault im Controller: Sprung gegen die Mauer klettert darüber und bleibt nicht stecken', () => {
  const wall = boxFromCenter(0, 0.5, -1.5, 6, 1.0, 0.4); // Front bei z = -1.3
  const controller = new PlayerController({
    bus: null,
    colliders: [wall],
    spawn: { x: 0, y: 0, z: -0.9, yaw: Math.PI },
  });
  controller.update(0.016, walkInput({ jumpPressed: true }), Math.PI);
  assert.equal(controller.vaulting, true, 'Sprung gegen die Mauer startet den Vault');
  let maxY = 0;
  for (let i = 0; i < 40; i += 1) {
    controller.update(0.05, idleInput, Math.PI);
    maxY = Math.max(maxY, controller.position.y);
  }
  assert.equal(controller.vaulting, false);
  assert.equal(controller.grounded, true);
  assert.ok(maxY > 1.0, `Vault-Bogen muss über die Mauer reichen (maxY=${maxY})`);
  assert.ok(controller.position.z < -1.8, `hinter der Mauer gelandet (z=${controller.position.z})`);
  // Landepunkt ist frei (nicht in der Mauer).
  assert.equal(
    isCircleFree(controller.position.x, controller.position.z, controller.position.y, PLAYER_TUNING.standHeight, PLAYER_TUNING.radius, [wall], PLAYER_TUNING.stepHeight),
    true,
  );
});

test('Duck-Kollision: geduckt passt der Spieler unter ein niedriges Hindernis, stehend nicht', () => {
  const overhang = boxFromCenter(0, 1.7, 0, 4, 1.0, 4); // Unterkante y = 1,2
  const out: HorizontalMoveResult = { x: 0, z: 0, blocked: false };
  resolveHorizontal(0, 0, 0, PLAYER_TUNING.radius, PLAYER_TUNING.standHeight, PLAYER_TUNING.stepHeight, [overhang], out);
  assert.equal(out.blocked, true, 'stehend stößt der Spieler an');
  resolveHorizontal(0, 0, 0, PLAYER_TUNING.radius, PLAYER_TUNING.crouchHeight, PLAYER_TUNING.stepHeight, [overhang], out);
  assert.equal(out.blocked, false, 'geduckt passt der Spieler durch');
  assert.equal(isCircleFree(0, 0, 0, PLAYER_TUNING.standHeight, PLAYER_TUNING.radius, [overhang], PLAYER_TUNING.stepHeight), false);
  assert.equal(isCircleFree(0, 0, 0, PLAYER_TUNING.crouchHeight, PLAYER_TUNING.radius, [overhang], PLAYER_TUNING.stepHeight), true);

  // Controller: geduckt laufen, unter dem Hindernis nicht aufstehen, draußen aufstehen.
  const controller = new PlayerController({
    bus: null,
    colliders: [overhang],
    spawn: { x: -1.2, y: 0, z: 0, yaw: 0 },
  });
  controller.update(0.05, { ...idleInput, crouchHeld: true, moveX: 1 }, 0);
  assert.equal(controller.crouching, true);
  assert.ok(Math.hypot(controller.velocity.x, controller.velocity.z) <= PLAYER_TUNING.crouchSpeed + 0.2);

  const under = new PlayerController({
    bus: null,
    colliders: [overhang],
    spawn: { x: 0, y: 0, z: 0, yaw: 0 },
  });
  under.update(0.05, { ...idleInput, crouchHeld: true }, 0);
  assert.equal(under.crouching, true);
  // Loslassen unter dem Hindernis: bleibt geduckt (kein Platz zum Aufstehen).
  under.update(0.05, idleInput, 0);
  assert.equal(under.crouching, true, 'unter dem Hindernis bleibt der Spieler geduckt');
  // Ducken senkt die Wahrnehmung.
  assert.ok(under.stealthFactor < 1, 'Ducken senkt den Wahrnehmungsfaktor');
});

test('Speichern bleibt kompatibel: alter nebelhafen.save.v1 ohne crouchMode lädt weiter', () => {
  const old = createDefaultSave(1000);
  delete (old.settings as Partial<typeof old.settings>).crouchMode;
  old.player.cash = 777;
  const loaded = sanitizeSave(old);
  assert.equal(loaded.player.cash, 777);
  assert.equal(loaded.settings.crouchMode, 'hold');
  const withToggle = sanitizeSave({ ...old, settings: { ...old.settings, crouchMode: 'toggle' } });
  assert.equal(withToggle.settings.crouchMode, 'toggle');
  assert.equal(SAVE_KEY, 'nebelhafen.save.v1');
});
