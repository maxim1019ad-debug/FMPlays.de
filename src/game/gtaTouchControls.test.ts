import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOUCH_JOYSTICK_DEADZONE,
  computeJoystickVector,
  mapJoystickToDrive,
  mapJoystickToWalk,
} from './gtaTouchControls.ts';

test('joystick vector stays inside the unit circle and respects deadzone', () => {
  const centered = computeJoystickVector(2, -3, 40);
  assert.equal(centered.active, false);
  assert.equal(centered.magnitude, 0);
  assert.equal(TOUCH_JOYSTICK_DEADZONE > 0, true);

  const clamped = computeJoystickVector(120, 0, 40);
  assert.equal(clamped.active, true);
  assert.ok(Math.abs(Math.hypot(clamped.x, clamped.y) - 1) < 1e-6);
  assert.ok(clamped.x > 0.99);
  assert.ok(Math.abs(clamped.y) < 1e-6);

  // Bildschirm-Y zählt nach unten, Joystick-Y nach oben.
  const up = computeJoystickVector(0, -20, 40);
  assert.equal(up.active, true);
  assert.ok(up.y > 0.49 && up.y < 0.51);
  const down = computeJoystickVector(0, 20, 40);
  assert.ok(down.y < -0.49 && down.y > -0.51);
});

test('joystick maps to vehicle throttle, brake and steering with correct sign', () => {
  const idle = mapJoystickToDrive(computeJoystickVector(0, 0, 40));
  assert.deepEqual(idle, { throttle: 0, brake: 0, steer: 0 });

  const gasLeft = mapJoystickToDrive(computeJoystickVector(-14, -28, 40));
  assert.ok(gasLeft.throttle > 0.6);
  assert.equal(gasLeft.brake, 0);
  assert.ok(gasLeft.steer > 0.3, 'pushing left must steer left (positive steer)');

  const reverseRight = mapJoystickToDrive(computeJoystickVector(28, 14, 40));
  assert.equal(reverseRight.throttle, 0);
  assert.ok(reverseRight.brake > 0.3);
  assert.ok(reverseRight.steer < -0.6, 'pushing right must steer right (negative steer)');
});

test('joystick maps to walking directions and sprint at full deflection', () => {
  const idle = mapJoystickToWalk(computeJoystickVector(0, 0, 40));
  assert.deepEqual(idle, { forward: false, back: false, left: false, right: false, sprint: false });

  const forward = mapJoystickToWalk(computeJoystickVector(0, -12, 40));
  assert.equal(forward.forward, true);
  assert.equal(forward.back, false);
  assert.equal(forward.left, false);
  assert.equal(forward.right, false);
  assert.equal(forward.sprint, false);

  const forwardLeftFull = mapJoystickToWalk(computeJoystickVector(-29, -29, 40));
  assert.equal(forwardLeftFull.forward, true);
  assert.equal(forwardLeftFull.left, true);
  assert.equal(forwardLeftFull.sprint, true);

  const backRight = mapJoystickToWalk(computeJoystickVector(20, 20, 40));
  assert.equal(backRight.back, true);
  assert.equal(backRight.right, true);
});
