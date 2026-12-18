import assert from 'node:assert/strict';
import test from 'node:test';
import { PerfMeter, summarizeFrameTimes } from './PerfMeter.ts';

test('summarizeFrameTimes: Mittelwert, p95, Max und FPS', () => {
  const empty = summarizeFrameTimes([]);
  assert.deepEqual(empty, { avg: 0, p95: 0, max: 0, fps: 0 });

  const samples = Array.from({ length: 100 }, (_, i) => (i === 99 ? 50 : 10));
  const summary = summarizeFrameTimes(samples);
  assert.ok(Math.abs(summary.avg - 10.4) < 1e-9);
  assert.equal(summary.p95, 10);
  assert.equal(summary.max, 50);
  assert.ok(Math.abs(summary.fps - 1000 / 10.4) < 1e-9);
});

test('PerfMeter erfasst Frames, Renderer-Statistik und Auflösungsskalierung', () => {
  const meter = new PerfMeter(4);
  let now = 1000;
  for (let i = 0; i < 6; i += 1) {
    meter.sample(
      now,
      { calls: 12 + i, triangles: 100000 + i * 1000, points: 4, lines: 2 },
      { geometries: 40, textures: 15 },
      { renderScale: 0.8, pixelRatio: 1.2, width: 1280, height: 720 },
    );
    now += 20;
  }
  const snap = meter.snapshot();
  assert.equal(snap.frames, 5);
  assert.ok(snap.fps > 45 && snap.fps < 55, `fps=${snap.fps}`);
  assert.ok(snap.frameMsAvg > 19 && snap.frameMsAvg < 21);
  assert.equal(snap.drawCalls, 17);
  assert.equal(snap.triangles, 105000);
  assert.equal(snap.geometries, 40);
  assert.equal(snap.textures, 15);
  assert.equal(snap.renderScale, 0.8);
  assert.equal(snap.pixelRatio, 1.2);
  assert.deepEqual(snap.viewport, { width: 1280, height: 720 });

  // Sehr lange Pausen (Tab-Wechsel) werden verworfen, nicht als Frame gezählt.
  meter.sample(now + 10000);
  assert.equal(meter.snapshot().frames, 5);

  meter.reset();
  assert.equal(meter.snapshot().frames, 0);
});
