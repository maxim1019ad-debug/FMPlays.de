import assert from 'node:assert/strict';
import test from 'node:test';
import type { DriverState } from './protocol.ts';
import {
  InterpolationBuffer,
  TELEPORT_SNAP_DISTANCE_M,
  angleDelta,
  lerpAngle,
} from './remotePlayers.ts';

function state(x: number, z: number, h = 0, s = 0): DriverState {
  return { x, z, h, s, inCar: true, model: 'kestrel240', color: 0x2f6f7a };
}

test('Interpolation: zwischen zwei Paketen wird linear bzw. im kürzesten Winkel interpoliert', () => {
  const buffer = new InterpolationBuffer();
  buffer.push(state(0, 0, 0, 10), 0);
  buffer.push(state(10, 20, Math.PI / 2, 20), 100);
  const mid = buffer.sample(150, 100); // Zielzeit 50 ms → Mitte
  assert.ok(mid);
  assert.equal(mid.x, 5);
  assert.equal(mid.z, 10);
  assert.ok(Math.abs(mid.h - Math.PI / 4) < 1e-6);
  assert.equal(mid.s, 15);
});

test('Winkel: 350° nach 10° läuft über 0° (nicht rückwärts über 180°)', () => {
  const from = (350 * Math.PI) / 180;
  const to = (10 * Math.PI) / 180;
  const delta = angleDelta(from, to);
  assert.ok(Math.abs(delta - (20 * Math.PI) / 180) < 1e-6);
  const mid = lerpAngle(from, to, 0.5);
  assert.ok(Math.abs(angleDelta(0, mid)) < 1e-6, 'Mitte muss bei 0° liegen');
});

test('Puffer klemmt auf den letzten Stand, wenn keine neuen Pakete kommen', () => {
  const buffer = new InterpolationBuffer();
  buffer.push(state(1, 1), 1000);
  const late = buffer.sample(5000, 100);
  assert.equal(late?.x, 1);
});

test('Teleport: großer Sprung wird gesnappt statt über die halbe Karte interpoliert', () => {
  const buffer = new InterpolationBuffer();
  buffer.push(state(0, 0), 0);
  buffer.push(state(1, 0), 100);
  buffer.push(state(TELEPORT_SNAP_DISTANCE_M + 500, 400), 200);
  assert.equal(buffer.snapped, true);
  assert.equal(buffer.size, 1);
  // Direkt nach dem Sprung: kein Zwischenwert auf halber Strecke.
  const early = buffer.sample(250, 100);
  assert.equal(early?.x, TELEPORT_SNAP_DISTANCE_M + 500);
  assert.equal(early?.z, 400);
});

test('Lange Paketlücke: alter Stand wird verworfen, neuer Stand snappt', () => {
  const buffer = new InterpolationBuffer();
  buffer.push(state(0, 0), 0);
  buffer.push(state(2, 0), 100);
  buffer.push(state(4, 0), 5000); // > 1,2 s Lücke
  assert.equal(buffer.snapped, true);
  assert.equal(buffer.sample(5100, 100)?.x, 4);
});

test('clear leert den Puffer vollständig', () => {
  const buffer = new InterpolationBuffer();
  buffer.push(state(0, 0), 0);
  buffer.clear();
  assert.equal(buffer.size, 0);
  assert.equal(buffer.sample(100, 100), null);
});
