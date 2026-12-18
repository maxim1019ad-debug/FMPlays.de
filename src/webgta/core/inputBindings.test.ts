import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_BINDINGS, INPUT_ACTIONS, actionsForCode } from './InputManager.ts';

test('Standardbelegung deckt alle Kernaktionen ab', () => {
  for (const required of [
    'forward',
    'backward',
    'left',
    'right',
    'sprint',
    'jump',
    'crouch',
    'interact',
    'enterVehicle',
    'handbrake',
    'reload',
    'fire',
    'aim',
    'weapon1',
    'weapon2',
    'weapon3',
    'weapon4',
  ] as const) {
    assert.ok(INPUT_ACTIONS.includes(required), `${required} fehlt`);
    assert.ok((DEFAULT_BINDINGS[required] ?? []).length > 0, `${required} hat keine Taste`);
  }
});

test('actionsForCode löst Mehrfachbelegungen korrekt auf', () => {
  assert.deepEqual(actionsForCode('KeyW'), ['forward']);
  assert.deepEqual(actionsForCode('KeyE'), ['interact']);
  assert.deepEqual(actionsForCode('KeyF'), ['enterVehicle']);
  // Space ist zu Fuß Sprung und im Auto Handbremse.
  const space = actionsForCode('Space');
  assert.ok(space.includes('jump'));
  assert.ok(space.includes('handbrake'));
  assert.deepEqual(actionsForCode('Mouse0'), ['fire']);
  assert.deepEqual(actionsForCode('Digit3'), ['weapon3']);
  assert.deepEqual(actionsForCode('KeyX'), []);
});

test('actionsForCode berücksichtigt eigene Bindings', () => {
  const custom = { forward: ['KeyI'], jump: ['KeyJ'] };
  assert.deepEqual(actionsForCode('KeyI', custom), ['forward']);
  assert.deepEqual(actionsForCode('KeyW', custom), []);
  // Nicht überschriebene Aktionen fallen auf die Standardbelegung zurück.
  assert.deepEqual(actionsForCode('Mouse0', custom), ['fire']);
});
