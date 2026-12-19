import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONTROLS_BOARD_DESKTOP,
  CONTROLS_BOARD_TOUCH,
  controlsBoardFor,
  controlsBoardLabel,
} from './controlsBoardData.ts';

test('Steuerungstafel hat getrennte Inhalte für Desktop und Handy', () => {
  const desktopText = JSON.stringify(CONTROLS_BOARD_DESKTOP);
  const touchText = JSON.stringify(CONTROLS_BOARD_TOUCH);
  assert.notEqual(desktopText, touchText);
  assert.match(desktopText, /W A S D/);
  assert.match(desktopText, /Leertaste/);
  assert.match(desktopText, /F/);
  assert.match(desktopText, /ESC/);
  assert.match(touchText, /Joystick/);
  assert.match(touchText, /Sprung/);
  assert.match(touchText, /EIN\/AUS/);
  assert.match(touchText, /Knopf „Handy“/);
  assert.equal(controlsBoardFor(false), CONTROLS_BOARD_DESKTOP);
  assert.equal(controlsBoardFor(true), CONTROLS_BOARD_TOUCH);
  assert.notEqual(controlsBoardLabel(false), controlsBoardLabel(true));
  for (const group of [...CONTROLS_BOARD_DESKTOP, ...CONTROLS_BOARD_TOUCH]) {
    assert.ok(group.rows.length > 0);
    for (const [action, keys] of group.rows) {
      assert.ok(action.length > 0 && keys.length > 0);
    }
  }
});
