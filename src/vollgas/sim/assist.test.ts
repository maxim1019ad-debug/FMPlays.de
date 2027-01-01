import { describe, expect, it } from 'vitest';
import { applySteeringAssist, createAssistCache, type AssistCache } from './assist.ts';
import { createVehicleState, makeInput } from './physics.ts';
import { getVehicle } from './vehicles.ts';

const spec = getVehicle('rally');

function wallBeyondX(limit: number, max = 60): (x: number, z: number) => boolean {
  return (x, _z) => x > limit && x < max;
}

function runFrames(state: ReturnType<typeof createVehicleState>, cache: AssistCache, blocked: (x: number, z: number) => boolean, frames: number) {
  let calls = 0;
  let lastCalls = 0;
  let lastOut = makeInput();
  const ctx = { isBlocked: (x: number, z: number) => { calls += 1; lastCalls += 1; return blocked(x, z); }, cache };
  for (let i = 0; i < frames; i += 1) {
    lastCalls = 0;
    lastOut = applySteeringAssist(makeInput({ throttle: 1 }), state, spec, ctx, 1 / 60);
  }
  return { calls, lastCalls, lastOut };
}

describe('Lenkhilfe-Sensorcache (v1.18)', () => {
  it('macht höchstens 2 Kollisionsabfragen pro Bild (bei Schrittgeschwindigkeit 1)', () => {
    const state = createVehicleState({ x: 0, z: 0, yaw: Math.PI / 2 });
    state.speed = 15;
    const cache = createAssistCache();
    let calls = 0;
    const ctx = { isBlocked: (_x: number, _z: number) => { calls += 1; return false; } };
    for (let i = 0; i < 40; i += 1) {
      calls = 0;
      applySteeringAssist(makeInput({ steer: 0.2 }), state, spec, { ...ctx, cache }, 1 / 60);
      expect(calls).toBeGreaterThanOrEqual(1);
      expect(calls).toBeLessThanOrEqual(2);
    }
    // Langsam: nur eine Sonde pro Bild.
    state.speed = 1;
    for (let i = 0; i < 20; i += 1) {
      calls = 0;
      applySteeringAssist(makeInput({ throttle: 1 }), state, spec, { ...ctx, cache }, 1 / 60);
      expect(calls).toBe(1);
    }
    expect(cache.queries).toBe(40 * 2 + 20);
  });

  it('bremst und lenkt vor einer Wand genauso wie die alte Logik', () => {
    const state = createVehicleState({ x: 0, z: 0, yaw: Math.PI / 2 });
    state.speed = 15;
    state.vx = 15;
    const wall = wallBeyondX(6);
    // Kein Eingriff ohne Wand.
    const free = runFrames(state, createAssistCache(), () => false, 20);
    expect(free.lastOut.steer).toBe(0);
    expect(free.lastOut.brake).toBe(0);
    expect(free.lastCalls).toBeLessThanOrEqual(2);

    // Wand bei x > 6: mittlere Sonde (6,9 m) und ferne Sonde schlagen an, Seite rechts ist frei.
    const cache = createAssistCache();
    const near = runFrames(state, cache, wall, 12);
    expect(near.lastCalls).toBeLessThanOrEqual(2);
    expect(near.lastOut.steer).toBeGreaterThan(0.5);
    expect(near.lastOut.brake).toBeGreaterThanOrEqual(0.34);
    expect(near.lastOut.brake).toBeLessThan(0.5);
    // Nah an der Wand (x > 2,5): starke Bremse wie bisher (center < 4,4).
    const close = runFrames(state, createAssistCache(), wallBeyondX(2.5), 12);
    expect(close.lastOut.brake).toBeGreaterThanOrEqual(0.89);
  });

  it('bremst im Rückwärtsgang nicht gegen die Wand (freies Zurücksetzen)', () => {
    const state = createVehicleState({ x: 0, z: 0, yaw: Math.PI / 2 });
    state.speed = 0.1;
    const cache = createAssistCache();
    const ctx = { isBlocked: (x: number, _z: number) => x > 2.5, cache };
    let out = makeInput({ throttle: 1, gearSelector: -1 });
    for (let i = 0; i < 14; i += 1) out = applySteeringAssist(out, state, spec, ctx, 1 / 60);
    expect(out.brake).toBe(0);
    expect(out.throttle).toBe(1);
    expect(out.steer).toBe(0);
    // Vorwärts bremst dieselbe Wand weiterhin.
    const fwdCtx = { ...ctx, cache: createAssistCache() };
    let fwd = makeInput({ throttle: 1 });
    for (let i = 0; i < 14; i += 1) fwd = applySteeringAssist(fwd, state, spec, fwdCtx, 1 / 60);
    expect(fwd.brake).toBeGreaterThanOrEqual(0.89);
  });

  it('verwirft alte Sonden nach einem Teleport', () => {
    const state = createVehicleState({ x: 0, z: 0, yaw: Math.PI / 2 });
    state.speed = 15;
    const cache = createAssistCache();
    const wall = wallBeyondX(6);
    runFrames(state, cache, wall, 12);
    expect(cache.centerMid || cache.centerFar).toBe(true);
    state.x = 100;
    state.z = 0;
    const out = runFrames(state, cache, wall, 1);
    expect(cache.centerMid).toBe(false);
    expect(cache.centerFar).toBe(false);
    expect(out.lastOut.steer).toBe(0);
    expect(out.lastOut.brake).toBe(0);
  });
});
