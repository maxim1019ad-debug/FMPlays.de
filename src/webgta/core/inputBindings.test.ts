import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_BINDINGS,
  INPUT_ACTIONS,
  InputManager,
  actionsForCode,
  isTouchCapable,
} from './InputManager.ts';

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
  assert.deepEqual(actionsForCode('KeyX'), ['vehicleAction']);
});

test('virtuelle Eingabe puffert kurze Touch-Taps bis endFrame', () => {
  const target = new EventTarget();
  const input = new InputManager(target, { pointerLockElement: null });

  // Tap zwischen zwei Frames: down + up, bevor das Spiel aktualisiert.
  input.setVirtualAction('enterVehicle', 'touch-action-1', true);
  assert.equal(input.isDown('enterVehicle'), true);
  input.setVirtualAction('enterVehicle', 'touch-action-1', false);
  assert.equal(input.isDown('enterVehicle'), false);
  assert.equal(input.wasPressed('enterVehicle'), true, 'Tap darf nicht vor dem Frame verloren gehen');
  assert.equal(input.wasReleased('enterVehicle'), true);

  input.endFrame();
  assert.equal(input.wasPressed('enterVehicle'), false);
  assert.equal(input.wasReleased('enterVehicle'), false);

  // Zweiter kurzer Tap auf dieselbe Aktion im nächsten Frame wirkt wieder.
  input.setVirtualAction('reload', 'touch-reload-1', true);
  input.setVirtualAction('reload', 'touch-reload-1', false);
  assert.equal(input.wasPressed('reload'), true);
  input.endFrame();
  input.setVirtualAction('reload', 'touch-reload-1', true);
  input.setVirtualAction('reload', 'touch-reload-1', false);
  assert.equal(input.wasPressed('reload'), true);

  // Mehrere Quellen auf derselben Aktion: erst los, wenn alle loslassen.
  input.setVirtualAction('fire', 'finger-1', true);
  input.endFrame();
  input.setVirtualAction('fire', 'finger-2', true);
  input.setVirtualAction('fire', 'finger-1', false);
  assert.equal(input.isDown('fire'), true);
  assert.equal(input.wasPressed('fire'), false, 'zweite Quelle löst kein zweites wasPressed aus');
  input.setVirtualAction('fire', 'finger-2', false);
  assert.equal(input.isDown('fire'), false);
  assert.equal(input.wasReleased('fire'), true);
  input.dispose();
});

test('Touch-Erkennung nutzt auch groben Zeiger und Touchpunkte, nicht nur mobilen UA', () => {
  assert.equal(isTouchCapable({ mobile: true }), true);
  assert.equal(isTouchCapable({ coarsePointer: true }), true);
  assert.equal(isTouchCapable({ maxTouchPoints: 1 }), true);
  assert.equal(isTouchCapable({ mobile: false, coarsePointer: false, maxTouchPoints: 0 }), false);
  assert.equal(isTouchCapable({}), false);
});

test('actionsForCode berücksichtigt eigene Bindings', () => {
  const custom = { forward: ['KeyI'], jump: ['KeyJ'] };
  assert.deepEqual(actionsForCode('KeyI', custom), ['forward']);
  assert.deepEqual(actionsForCode('KeyW', custom), []);
  // Nicht überschriebene Aktionen fallen auf die Standardbelegung zurück.
  assert.deepEqual(actionsForCode('Mouse0', custom), ['fire']);
});
