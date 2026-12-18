import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyDeadzone,
  combinePlayerMove,
  normalizeStick,
  shapeSteerInput,
} from './analogInput.ts';
import { InputManager } from './InputManager.ts';

test('Joystick: halbe und volle Auslenkung liefern analoge Werte (-1..+1)', () => {
  const halfLeft = normalizeStick(-50, 0, 100);
  assert.ok(Math.abs(halfLeft.x - -0.5) < 1e-9, `halbe Auslenkung: ${halfLeft.x}`);
  assert.equal(halfLeft.y, 0);
  assert.ok(Math.abs(halfLeft.magnitude - 0.5) < 1e-9);

  const fullLeft = normalizeStick(-250, 0, 100);
  assert.equal(fullLeft.x, -1, 'volle Auslenkung wird auf -1 begrenzt');
  assert.equal(fullLeft.magnitude, 1);

  const up = normalizeStick(0, -100, 100);
  assert.equal(up.y, 1, 'oben ist positiv (vorwärts)');
  const down = normalizeStick(0, 100, 100);
  assert.equal(down.y, -1, 'unten ist negativ (Bremse/rückwärts)');

  const diagonal = normalizeStick(200, -200, 100);
  assert.ok(Math.abs(diagonal.magnitude - 1) < 1e-9);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-9, 'Diagonale bleibt im Einheitskreis');
  assert.ok(diagonal.x > 0.7 && diagonal.y > 0.7);

  const center = normalizeStick(0, 0, 100);
  assert.deepEqual(center, { x: 0, y: 0, magnitude: 0 });
});

test('Joystick: Deadzone und Lenkkennlinie (sanft bei klein, voll bei groß)', () => {
  assert.equal(applyDeadzone(0.05, 0.08), 0);
  assert.ok(applyDeadzone(1, 0.08) === 1);
  assert.ok(applyDeadzone(-1, 0.08) === -1);

  const low = shapeSteerInput(0.5, 0);
  const high = shapeSteerInput(0.5, 1);
  assert.ok(low > 0 && low < 0.5, `halbe Auslenkung lenkt sanft: ${low}`);
  assert.equal(shapeSteerInput(1, 1), 1, 'volle Auslenkung = voller Einschlag');
  assert.equal(shapeSteerInput(-1, 1), -1);
  assert.ok(low > high, 'bei sehr niedrigem Tempo mehr Einschlag (Lenkhilfe)');
  assert.equal(shapeSteerInput(-0.5, 0.5), -shapeSteerInput(0.5, 0.5));
});

test('Fußbewegung: leicht = gehen, weit = sprinten, 360° und Tastatur digital', () => {
  // Tastatur allein bleibt wie bisher: volle Richtung, Sprint nur über Sprint-Taste.
  const keyForward = combinePlayerMove(0, 1, 0, 0);
  assert.deepEqual(keyForward, { x: 0, z: 1, sprint: false });
  const keyDiag = combinePlayerMove(1, 1, 0, 0);
  assert.ok(Math.abs(Math.hypot(keyDiag.x, keyDiag.z) - 1) < 1e-9);

  // Joystick halb nach vorn: langsameres Gehen, kein Sprint.
  const half = combinePlayerMove(0, 0, 0, 0.5);
  assert.ok(Math.abs(half.z - 0.5) < 1e-9);
  assert.equal(half.sprint, false);

  // Joystick voll nach hinten/seitlich: 360° mit voller Stärke.
  const back = combinePlayerMove(0, 0, 0, -1);
  assert.equal(back.z, -1);
  assert.equal(back.sprint, true);
  const side = combinePlayerMove(0, 0, 0.8, 0.5);
  assert.ok(Math.abs(Math.hypot(side.x, side.z) - Math.hypot(0.8, 0.5)) < 1e-9);

  // Joystick voll + Tastatur wird auf Einheitslänge begrenzt.
  const both = combinePlayerMove(1, 0, 1, 0);
  assert.ok(Math.abs(Math.hypot(both.x, both.z) - 1) < 1e-9);
});

test('InputManager liefert virtuelle Achsen analog, begrenzt und setzt sie zurück', () => {
  const input = new InputManager(new EventTarget(), { pointerLockElement: null });
  input.setVirtualAxes(-0.5, 0.75);
  assert.deepEqual(input.getVirtualAxes(), { x: -0.5, y: 0.75 });
  input.setVirtualAxes(-9, 9);
  assert.deepEqual(input.getVirtualAxes(), { x: -1, y: 1 });
  input.setVirtualAxes(Number.NaN, 2);
  assert.deepEqual(input.getVirtualAxes(), { x: 0, y: 1 });

  // Achsen erzeugen keine digitalen Richtungsaktionen mehr.
  assert.equal(input.isDown('left'), false);
  assert.equal(input.isDown('forward'), false);

  input.resetState();
  assert.deepEqual(input.getVirtualAxes(), { x: 0, y: 0 });

  input.setEnabled(false);
  input.setVirtualAxes(0.5, 0.5);
  assert.deepEqual(input.getVirtualAxes(), { x: 0, y: 0 }, 'deaktiviert → neutrale Achsen');
  input.dispose();
});
