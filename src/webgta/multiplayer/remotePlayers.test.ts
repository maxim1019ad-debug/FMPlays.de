import assert from 'node:assert/strict';
import test from 'node:test';
import type { DriverState } from './protocol.ts';
import { InterpolationBuffer, angleDelta, lerpAngle } from './remotePlayers.ts';

function state(x: number, z: number, h: number, s: number): DriverState {
  return { x, z, h, s, inCar: true, model: 'kestrel240', color: 0x2f6f7a };
}

test('angleDelta und lerpAngle nehmen den kürzesten Weg über ±π', () => {
  assert.ok(Math.abs(angleDelta(Math.PI - 0.1, -Math.PI + 0.1) - 0.2) < 1e-9);
  const half = lerpAngle(3.0, -3.0, 0.5);
  assert.ok(Math.abs(Math.abs(half) - Math.PI) < 0.02);
});

test('Interpolation puffert 100 ms und interpoliert linear', () => {
  const buffer = new InterpolationBuffer();
  assert.equal(buffer.sample(1000, 100), null);
  buffer.push(state(0, 0, 0, 10), 1000);
  buffer.push(state(10, 20, 1, 20), 1100);
  // now = 1150, delay 100 → Zielzeit 1050 → Mitte zwischen beiden Paketen.
  const mid = buffer.sample(1150, 100);
  assert.ok(mid);
  assert.ok(Math.abs(mid.x - 5) < 1e-6);
  assert.ok(Math.abs(mid.z - 10) < 1e-6);
  assert.ok(Math.abs(mid.h - 0.5) < 1e-6);
  assert.ok(Math.abs(mid.s - 15) < 1e-6);

  // Vor dem ersten Paket → erster Stand, nach dem letzten → letzter Stand.
  const early = buffer.sample(1050, 100);
  assert.equal(early?.x, 0);
  const late = buffer.sample(1500, 100);
  assert.equal(late?.x, 10);
});

test('Interpolation begrenzt alte Pakete und verträgt gleiche Zeitstempel', () => {
  const buffer = new InterpolationBuffer(4);
  for (let i = 0; i < 10; i += 1) {
    buffer.push(state(i, 0, 0, 0), 1000 + i * 50);
  }
  assert.ok(buffer.size <= 4);
  assert.equal(buffer.latestTime, 1450);
  buffer.push(state(99, 0, 0, 0), 1450);
  assert.equal(buffer.sample(1550, 0)?.x, 99);
});
