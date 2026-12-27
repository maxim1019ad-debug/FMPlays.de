import assert from 'node:assert/strict';
import test from 'node:test';
import { InputState } from './inputState.ts';

test('WASD und Pfeiltasten bewegen in die richtige Richtung', () => {
  const input = new InputState();
  input.setKey('KeyW', true);
  assert.deepEqual(input.readMove(), { forward: 1, right: 0 });
  input.setKey('KeyW', false);
  input.setKey('ArrowDown', true);
  input.setKey('ArrowLeft', true);
  const move = input.readMove();
  assert.ok(move.forward < 0 && move.right < 0, 'rückwärts und links');
  assert.ok(Math.abs(Math.hypot(move.forward, move.right) - 1) < 1e-9, 'Diagonale wird auf Länge 1 begrenzt');
});

test('Joystick und Tasten werden addiert und begrenzt', () => {
  const input = new InputState();
  input.setJoystick(0.5, 0.75);
  const move = input.readMove();
  assert.deepEqual(move, { forward: 0.75, right: 0.5 });

  input.setJoystick(5, 5);
  const full = input.readMove();
  assert.ok(Math.hypot(full.forward, full.right) <= 1.0000001);

  input.resetJoystick();
  input.setKey('KeyD', true);
  assert.deepEqual(input.readMove(), { forward: 0, right: 1 });
});

test('Blick-Zug wird gesammelt und beim Auslesen zurückgesetzt', () => {
  const input = new InputState();
  input.addLook(4, -2);
  input.addLook(1, 3);
  assert.deepEqual(input.consumeLook(), { dx: 5, dy: 1 });
  assert.deepEqual(input.consumeLook(), { dx: 0, dy: 0 });
});

test('reset leert Tasten, Joystick und Blick', () => {
  const input = new InputState();
  input.setKey('KeyW', true);
  input.setJoystick(1, 1);
  input.addLook(10, 10);
  input.reset();
  assert.equal(input.isPressed('KeyW'), false);
  assert.deepEqual(input.readMove(), { forward: 0, right: 0 });
  assert.deepEqual(input.consumeLook(), { dx: 0, dy: 0 });
});
