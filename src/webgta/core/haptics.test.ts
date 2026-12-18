import assert from 'node:assert/strict';
import test from 'node:test';
import { Haptics } from './haptics.ts';

test('Haptics: ausgeschaltet, ohne Unterstützung und im Dauerfeuer wird nicht vibriert', () => {
  let clock = 1000;
  const calls: Array<number | number[]> = [];
  const haptics = new Haptics({
    now: () => clock,
    vibrate: (pattern) => {
      calls.push(pattern);
      return true;
    },
  });

  // Standard aus → ignoriert alle Ereignisse.
  assert.equal(haptics.trigger('crash'), false);
  assert.equal(calls.length, 0);

  haptics.setEnabled(true);
  assert.equal(haptics.trigger('crash'), true);
  assert.deepEqual(calls, [70]);

  // Dauerfeuer: gleiche Art im Mindestabstand wird unterdrückt.
  clock += 100;
  assert.equal(haptics.trigger('crash'), false);
  clock += 400;
  assert.equal(haptics.trigger('crash'), true);

  // Verhaftung und Erfolg mit eigenen Mustern.
  clock += 500;
  assert.equal(haptics.trigger('busted'), true);
  clock += 500;
  assert.equal(haptics.trigger('success'), true);
  assert.deepEqual(calls.slice(-2), [
    [120, 60, 180],
    [50, 40, 70],
  ]);

  // Gerät ohne Vibration: trigger meldet false, kein Fehler.
  const unsupported = new Haptics({ now: () => clock, vibrate: () => false });
  unsupported.setEnabled(true);
  assert.equal(unsupported.trigger('crash'), false);

  // Ausschalten stoppt eine laufende Vibration (vibrate(0)).
  haptics.setEnabled(false);
  assert.equal(calls[calls.length - 1], 0);
});
