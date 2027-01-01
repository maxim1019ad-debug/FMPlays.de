import { describe, expect, it } from 'vitest';
import {
  STUNTPARK_BOUNDS,
  STUNTPARK_CONTAINER,
  STUNTPARK_LANDINGS,
  STUNTPARK_RAMPS,
  classifyLanding,
  getStuntRamp,
  inStuntReserved,
  simulateJump,
  stepFlight,
  stuntSurfaceAt,
  stuntSurfaceHeightAt,
  takeoffVelocity,
} from './stuntpark.ts';
import { MISSIONS, MissionRun, applyMissionResult, emptyProgress, getMission } from './missions.ts';
import { surfaceAt } from './track.ts';

describe('Stuntpark v1.22', () => {
  it('hat drei grosse Schanzen mit 1,5 m, 3 m und 5 m Absprunghoehe und Containerstapel', () => {
    const park = STUNTPARK_RAMPS.filter((r) => r.inPark);
    expect(park.map((r) => r.id)).toEqual(['small', 'medium', 'large']);
    expect(getStuntRamp('small').height).toBeCloseTo(1.5, 2);
    expect(getStuntRamp('medium').height).toBeCloseTo(3.0, 2);
    expect(getStuntRamp('large').height).toBeCloseTo(5.0, 2);
    expect(STUNTPARK_LANDINGS.length).toBe(2);
    expect(STUNTPARK_CONTAINER.height).toBeGreaterThan(5);
    for (const r of park) {
      expect(inStuntReserved(r.x, r.z)).toBe(true);
      expect(r.length).toBeGreaterThanOrEqual(8);
    }
  });

  it('Schanzen haben eine steigende Hoehe und der Park ist Asphalt', () => {
    const r = getStuntRamp('large');
    expect(stuntSurfaceHeightAt(r.lowX, r.lowZ)).toBeCloseTo(0, 1);
    expect(stuntSurfaceHeightAt(r.x, r.z)).toBeCloseTo(r.height / 2, 1);
    expect(stuntSurfaceHeightAt(r.x + r.tx * (r.length / 2 - 0.05), r.z + r.tz * (r.length / 2 - 0.05))).toBeGreaterThan(4.5);
    expect(stuntSurfaceHeightAt(STUNTPARK_BOUNDS.minX + 2, -60)).toBe(0);
    expect(stuntSurfaceAt(370, -60)).toBe('road');
    expect(surfaceAt(370, -60)).toBe('road');
    expect(stuntSurfaceHeightAt(STUNTPARK_LANDINGS[0]!.x + 0.1, STUNTPARK_LANDINGS[0]!.z)).toBeGreaterThan(0.5);
  });

  it('Flugphase: Wurfparabel mit Luftwiderstand, weite Sprünge von der grossen Schanze', () => {
    const large = getStuntRamp('large');
    const slow = simulateJump(large, 14);
    const mid = simulateJump(large, 20);
    const fast = simulateJump(large, 26);
    expect(slow.distance).toBeGreaterThan(15);
    expect(mid.distance).toBeGreaterThan(30);
    expect(fast.distance).toBeGreaterThan(mid.distance);
    expect(mid.flightTime).toBeGreaterThan(1.7);
    expect(mid.peak).toBeGreaterThan(6.5);
    // Container wird bei mittlerem Tempo ueberflogen, bei langsamem nicht.
    expect(mid.peak).toBeGreaterThan(STUNTPARK_CONTAINER.height);
    // Luftwiderstand bremst: ohne Drag waere die Weite groesser.
    const v = takeoffVelocity(20, large);
    let b = { x: 0, z: 0, y: 5, vx: v.vx, vz: v.vz, vy: v.vy, yaw: large.yaw };
    const vx0 = b.vx;
    b = stepFlight(b, 0.05, 0);
    expect(Math.abs(b.vx)).toBeLessThan(Math.abs(vx0));
    expect(b.vy).toBeLessThan(v.vy);
    // Luftausrichtung dreht den Wagen, ohne die Flugbahn zu verbiegen.
    const straight = stepFlight(b, 0.05, 0);
    const turned = stepFlight(b, 0.05, -1);
    expect(turned.yaw).toBeGreaterThan(straight.yaw);
    expect(turned.vx).toBeCloseTo(straight.vx, 6);
  });

  it('Landung: sauber, schief oder zu hart', () => {
    expect(classifyLanding({ yawError: 0.05, roll: 0.02, descent: 0.5, speed: 20 }).clean).toBe(true);
    const skew = classifyLanding({ yawError: 0.5, roll: 0.02, descent: 0.5, speed: 20 });
    expect(skew.skew).toBe(true);
    expect(skew.clean).toBe(false);
    const hard = classifyLanding({ yawError: 0.05, roll: 0.02, descent: 0.5, speed: 33 });
    expect(hard.hard).toBe(true);
    expect(hard.clean).toBe(false);
    const steep = classifyLanding({ yawError: 0.05, roll: 0.02, descent: 1.2, speed: 20 });
    expect(steep.hard).toBe(true);
    expect(classifyLanding({ yawError: 0.05, roll: 0.02, descent: 0.5, speed: 20, contact: true }).clean).toBe(false);
  });

  it('drei Stunt-Auftraege, Bestwerte und Passkurier sind da', () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(expect.arrayContaining(['schanzensprung', 'luftshow', 'container-rampe', 'kurier-pass']));
    expect(MISSIONS.length).toBe(21);
    const schanze = getMission('schanzensprung')!;
    expect(schanze.stuntMode).toBe('distance');
    expect(schanze.rampId).toBe('large');
    const run = new MissionRun();
    run.start(schanze, false);
    // Falsche Schanze zaehlt nicht.
    run.reportJump({ distance: 50, yawError: 0.1, roll: 0.02, rampId: 'medium', flightTime: 1.8, clean: true, hard: false });
    expect(run.status).toBe('running');
    run.reportJump({ distance: 35.8, yawError: 0.1, roll: 0.02, rampId: 'large', flightTime: 1.97, clean: true, hard: false, contact: false });
    const res = run.takeResult()!;
    expect(res.success).toBe(true);
    expect(res.stars).toBe(2);
    expect(res.distance).toBeCloseTo(35.8, 1);
    const applied = applyMissionResult(emptyProgress(), schanze, res);
    expect(applied.reward).toBe(1500);
    expect(applied.progress.best.schanzensprung!.distance).toBeCloseTo(35.8, 1);

    const luft = getMission('luftshow')!;
    const air = new MissionRun();
    air.start(luft, false);
    // Zu kurze Flugzeit ist Fehlschlag.
    air.reportJump({ distance: 12, yawError: 0.1, roll: 0.02, rampId: 'small', flightTime: 0.8, clean: true, hard: false });
    expect(air.takeResult()!.success).toBe(false);
    expect(air.takeResult()).toBeNull();
    const air2 = new MissionRun();
    air2.start(luft, false);
    air2.reportJump({ distance: 30, yawError: 0.1, roll: 0.02, rampId: 'medium', flightTime: 1.6, clean: true, hard: false });
    air2.reportJump({ distance: 40, yawError: 0.1, roll: 0.02, rampId: 'large', flightTime: 1.9, clean: true, hard: false });
    expect(air2.status).toBe('running');
    air2.reportJump({ distance: 42, yawError: 0.1, roll: 0.02, rampId: 'large', flightTime: 2.0, clean: true, hard: false });
    const airRes = air2.takeResult()!;
    expect(airRes.success).toBe(true);
    expect(airRes.points).toBeGreaterThan(70);
    expect(airRes.stars).toBeGreaterThanOrEqual(2);
    const airApplied = applyMissionResult(emptyProgress(), luft, airRes);
    expect(airApplied.progress.best.luftshow!.points).toBe(airRes.points);
    // Schiefe Landung beendet die Luftshow sofort.
    const airBad = new MissionRun();
    airBad.start(luft, false);
    airBad.reportJump({ distance: 30, yawError: 0.6, roll: 0.02, rampId: 'medium', flightTime: 1.6, clean: false, hard: false });
    expect(airBad.takeResult()!.success).toBe(false);

    const container = getMission('container-rampe')!;
    const c = new MissionRun();
    c.start(container, false);
    c.reportJump({ distance: 35, yawError: 0.1, roll: 0.02, rampId: 'large', flightTime: 1.9, clean: true, hard: false, contact: false, clearedContainer: false });
    expect(c.takeResult()!.success).toBe(false);
    const c2 = new MissionRun();
    c2.start(container, false);
    c2.reportJump({ distance: 35, yawError: 0.1, roll: 0.02, rampId: 'large', flightTime: 1.9, clean: true, hard: false, contact: true, clearedContainer: false });
    const hit = c2.takeResult()!;
    expect(hit.success).toBe(false);
    expect(hit.reason).toContain('Container');
    const c3 = new MissionRun();
    c3.start(container, false);
    c3.reportJump({ distance: 40, yawError: 0.1, roll: 0.02, rampId: 'large', flightTime: 2.0, clean: true, hard: false, contact: false, clearedContainer: true });
    expect(c3.takeResult()!.success).toBe(true);
  });

  it('Passkurier: vier Lieferpunkte auf der Passstrasse, leichter Auftrag', () => {
    const def = getMission('kurier-pass')!;
    expect(def.type).toBe('courier');
    expect(def.level).toBe('leicht');
    expect(def.requiredStars).toBe(0);
    expect(def.checkpoints).toHaveLength(4);
    expect(def.reward).toBeLessThanOrEqual(800);
    for (const cp of def.checkpoints!) expect(surfaceAt(cp.x, cp.z)).toBe('road');
    const run = new MissionRun();
    run.start(def, false);
    for (const cp of def.checkpoints!) run.update({ x: cp.x, z: cp.z, yaw: 0, speed: 10, lateralSpeed: 0, skid: 0, crashed: false }, 15);
    const res = run.takeResult()!;
    expect(res.success).toBe(true);
    expect(res.reward).toBeGreaterThan(0);
    expect(applyMissionResult(emptyProgress(), def, res).progress.best['kurier-pass']!.time).toBeGreaterThan(0);
  });
});
