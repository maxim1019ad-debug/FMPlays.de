import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from './EventBus.ts';

interface TestEvents {
  onDamage: { targetId: string; amount: number };
  onWantedChange: { level: number };
  [key: string]: unknown;
}

test('EventBus liefert Payloads an alle Listener und erlaubt Abmelden', () => {
  const bus = new EventBus<TestEvents>();
  const seen: Array<{ targetId: string; amount: number }> = [];
  const unsubscribe = bus.on('onDamage', (payload) => seen.push(payload));
  assert.equal(bus.listenerCount('onDamage'), 1);

  bus.emit('onDamage', { targetId: 'npc-1', amount: 25 });
  unsubscribe();
  bus.emit('onDamage', { targetId: 'npc-1', amount: 50 });

  assert.deepEqual(seen, [{ targetId: 'npc-1', amount: 25 }]);
  assert.equal(bus.listenerCount('onDamage'), 0);
});

test('EventBus once feuert genau einmal und off entfernt gezielt', () => {
  const bus = new EventBus<TestEvents>();
  let onceCount = 0;
  let normalCount = 0;
  bus.once('onWantedChange', () => {
    onceCount += 1;
  });
  const handler = (): void => {
    normalCount += 1;
  };
  bus.on('onWantedChange', handler);

  bus.emit('onWantedChange', { level: 1 });
  bus.emit('onWantedChange', { level: 2 });
  bus.emit('onWantedChange', { level: 3 });
  assert.equal(onceCount, 1);
  assert.equal(normalCount, 3);

  bus.off('onWantedChange', handler);
  bus.emit('onWantedChange', { level: 4 });
  assert.equal(normalCount, 3);
  assert.equal(bus.listenerCount('onWantedChange'), 0);
});

test('EventBus isoliert Fehler eines Listeners und meldet sie', () => {
  const errors: string[] = [];
  const bus = new EventBus<TestEvents>((event, error) => {
    errors.push(`${String(event)}:${error instanceof Error ? error.message : String(error)}`);
  });
  const received: number[] = [];
  bus.on('onWantedChange', () => {
    throw new Error('kaputt');
  });
  bus.on('onWantedChange', (payload) => received.push(payload.level));

  bus.emit('onWantedChange', { level: 3 });
  assert.deepEqual(received, [3]);
  assert.equal(errors.length, 1);
  assert.match(errors[0]!, /onWantedChange:kaputt/);
});

test('EventBus erlaubt Ab-/Anmelden während emit und clear', () => {
  const bus = new EventBus<TestEvents>();
  const calls: string[] = [];
  const late = (): void => {
    calls.push('late');
  };
  const first = (): void => {
    calls.push('first');
    bus.off('onWantedChange', first);
    bus.on('onWantedChange', late);
  };
  const second = (): void => {
    calls.push('second');
  };
  bus.on('onWantedChange', first);
  bus.on('onWantedChange', second);

  bus.emit('onWantedChange', { level: 1 });
  assert.deepEqual(calls, ['first', 'second']);
  bus.emit('onWantedChange', { level: 2 });
  assert.deepEqual(calls, ['first', 'second', 'second', 'late']);

  bus.clear('onWantedChange');
  assert.equal(bus.listenerCount('onWantedChange'), 0);
  bus.emit('onWantedChange', { level: 9 });
  assert.equal(calls.length, 4);
});
