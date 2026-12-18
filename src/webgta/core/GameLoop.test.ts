import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_FIXED_STEP, GameLoop } from './GameLoop.ts';

test('GameLoop führt feste 1/60-s-Schritte aus und liefert alpha', () => {
  const loop = new GameLoop();
  const fixedSteps: number[] = [];
  const updates: Array<{ dt: number; alpha: number }> = [];
  let renders = 0;
  loop.setCallbacks({
    fixedUpdate: (dt) => fixedSteps.push(dt),
    update: (dt, alpha) => updates.push({ dt, alpha }),
    render: () => {
      renders += 1;
    },
  });

  loop.advance(1 / 30);
  assert.equal(fixedSteps.length, 2);
  assert.ok(Math.abs(fixedSteps[0]! - DEFAULT_FIXED_STEP) < 1e-12);
  assert.ok(Math.abs(loop.simTime - 2 * DEFAULT_FIXED_STEP) < 1e-9);
  assert.equal(renders, 1);
  assert.ok(updates[0]!.alpha >= 0 && updates[0]!.alpha < 1);
  assert.ok(Math.abs(updates[0]!.dt - 1 / 30) < 1e-12);

  loop.advance(1 / 120);
  assert.equal(fixedSteps.length, 2, 'halber Schritt akkumuliert nur');
  assert.ok(updates[1]!.alpha > 0.4 && updates[1]!.alpha < 0.6);
  loop.advance(1 / 120);
  assert.equal(fixedSteps.length, 3, 'zweite Hälfte löst den Schritt aus');
});

test('GameLoop klemmt große Deltas und verhindert eine Schritt-Spirale', () => {
  const loop = new GameLoop();
  let steps = 0;
  loop.setCallbacks({
    fixedUpdate: () => {
      steps += 1;
    },
  });

  // 10 Sekunden Standby dürfen maximal maxFrameDelta (0,1 s) → 5 feste Schritte kosten.
  loop.advance(10);
  assert.equal(steps, 5);
  assert.ok(loop.simTime <= 5 * DEFAULT_FIXED_STEP + 1e-9);

  steps = 0;
  loop.advance(0.1);
  assert.equal(steps, 5);

  // Negatives/ungültiges Delta wird ignoriert.
  steps = 0;
  loop.advance(Number.NaN);
  loop.advance(-1);
  assert.equal(steps, 0);
});

test('GameLoop unterstützt Zeitlupe, Pause und FPS-Messung', () => {
  const loop = new GameLoop();
  let steps = 0;
  loop.setCallbacks({
    fixedUpdate: () => {
      steps += 1;
    },
  });

  loop.timeScale = 0.5;
  for (let i = 0; i < 10; i += 1) loop.advance(1 / 60);
  // In 10 Frames bei halber Geschwindigkeit entstehen 5 feste Schritte.
  assert.equal(steps, 5);
  assert.ok(loop.fps > 55 && loop.fps < 65, `fps=${loop.fps}`);
  assert.ok(loop.frameTimeMs > 15 && loop.frameTimeMs < 18);

  loop.pause();
  loop.advance(1 / 30);
  assert.equal(steps, 5, 'pausiert kommen keine Schritte dazu');
  loop.resume();
  // Bei halber Geschwindigkeit brauchen zwei Frames zusammen einen festen Schritt.
  loop.advance(1 / 60);
  loop.advance(1 / 60);
  assert.ok(steps >= 6, `steps=${steps}`);

  loop.timeScale = -5;
  assert.equal(loop.timeScale, 0);
  loop.advance(1 / 30);
  const afterZeroScale = steps;
  loop.advance(1 / 30);
  assert.equal(steps, afterZeroScale, 'timeScale 0 friert die Simulation ein');
});

test('GameLoop misst FPS aus dem echten Delta, nicht aus dem geklemmten', () => {
  const loop = new GameLoop();
  loop.setCallbacks({});
  // 0,5 s pro Frame = 2 fps; die Simulation darf trotzdem nur maxFrameDelta kosten.
  let steps = 0;
  loop.setCallbacks({ fixedUpdate: () => { steps += 1; } });
  loop.advance(0.5);
  assert.equal(steps, 5, 'Simulation bleibt geklemmt');
  assert.ok(loop.fps < 5, `FPS dürfen nicht auf 10 gedeckelt sein (fps=${loop.fps})`);
  assert.ok(loop.frameTimeMs > 400, `Frame-Zeit zeigt echtes Delta (ms=${loop.frameTimeMs})`);
});

test('GameLoop startet und stoppt mit austauschbarem rAF', () => {
  let now = 0;
  const frames: Array<(timestamp: number) => void> = [];
  let cancelled = 0;
  const loop = new GameLoop({
    now: () => now,
    requestFrame: (callback) => {
      frames.push(callback);
      return frames.length;
    },
    cancelFrame: () => {
      cancelled += 1;
    },
  });
  let steps = 0;
  loop.setCallbacks({
    fixedUpdate: () => {
      steps += 1;
    },
  });

  loop.start();
  assert.equal(loop.isRunning, true);
  assert.equal(frames.length, 1);

  now = 16.67;
  frames.shift()!(16.67);
  assert.equal(steps, 1);
  assert.equal(frames.length, 1, 'nächster Frame ist geplant');

  loop.stop();
  assert.equal(loop.isRunning, false);
  assert.equal(cancelled, 1);
  loop.stop();
  assert.equal(cancelled, 1, 'zweites stop ist ein No-op');
});
