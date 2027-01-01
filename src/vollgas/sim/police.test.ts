import { describe, expect, it } from 'vitest';
import {
  CAUGHT_AFTER,
  HELI_LIGHT_RADIUS,
  POLICE_FINES,
  POLICE_LEVEL_HEAT,
  PoliceSystem,
  SIGHT_RANGE,
  blockadeCountFor,
  chaseCountFor,
  defaultPatrolRoutes,
  evadeGrace,
  levelForHeat,
  nearestRouteS,
  routeSample,
  routeTotal,
  type PatrolRoute,
  type PoliceUpdateInput,
} from './police.ts';

const ROUTE: PatrolRoute = {
  id: 'test',
  name: 'Testrunde',
  points: [
    { x: 54, z: 0 },
    { x: 27, z: 46.8 },
    { x: -27, z: 46.8 },
    { x: -54, z: 0 },
    { x: -27, z: -46.8 },
    { x: 27, z: -46.8 },
  ],
  closed: true,
};

function makeSystem(mobile = false): PoliceSystem {
  return new PoliceSystem({ routes: [ROUTE, { ...ROUTE, id: 'test2' }], mobile, seed: 7 });
}

function step(sys: PoliceSystem, t: number, p: Partial<PoliceUpdateInput> = {}, inf: PoliceUpdateInput['infractions'] = {}): ReturnType<PoliceSystem['update']> {
  return sys.update({
    x: p.x ?? 0,
    z: p.z ?? 0,
    yaw: p.yaw ?? 0,
    speed: p.speed ?? 0,
    vx: p.vx ?? 0,
    vz: p.vz ?? 0,
    dt: p.dt ?? 0.05,
    time: t,
    infractions: inf,
    isBlocked: p.isBlocked ?? (() => false),
  });
}

describe('Polizei-Stufen', () => {
  it('Schwellen und Strafen steigen von Stufe 1 bis 5', () => {
    expect(POLICE_LEVEL_HEAT[0]).toBe(0);
    for (let i = 1; i <= 5; i += 1) expect(POLICE_LEVEL_HEAT[i]!).toBeGreaterThan(POLICE_LEVEL_HEAT[i - 1]!);
    expect(levelForHeat(0)).toBe(0);
    expect(levelForHeat(POLICE_LEVEL_HEAT[1]! - 0.1)).toBe(0);
    expect(levelForHeat(POLICE_LEVEL_HEAT[1]!)).toBe(1);
    expect(levelForHeat(POLICE_LEVEL_HEAT[5]!)).toBe(5);
    expect(levelForHeat(100)).toBe(5);
    for (let i = 1; i <= 5; i += 1) expect(POLICE_FINES[i]!).toBeGreaterThan(POLICE_FINES[i - 1]!);
  });

  it('Stufe 1–5 fordert langsam mehr Fahrzeuge, ab 4 Sperren, ab 5 Hubschrauber', () => {
    expect(chaseCountFor(0, false)).toBe(0);
    expect(chaseCountFor(1, false)).toBe(1);
    expect(chaseCountFor(2, false)).toBe(2);
    expect(chaseCountFor(3, false)).toBe(3);
    expect(chaseCountFor(4, false)).toBe(4);
    expect(chaseCountFor(5, false)).toBe(5);
    // Am Handy weniger Fahrzeuge.
    expect(chaseCountFor(5, true)).toBeLessThan(chaseCountFor(5, false));
    expect(blockadeCountFor(3, false)).toBe(0);
    expect(blockadeCountFor(4, false)).toBe(1);
    expect(blockadeCountFor(5, false)).toBe(2);
    expect(blockadeCountFor(5, true)).toBe(1);

    const sys = makeSystem();
    let t = 0;
    // Zu schnelles Fahren: Wärme steigt langsam, Stufe 1 kommt nach ca. 1,5 s.
    for (let i = 0; i < 60; i += 1) {
      t += 0.05;
      step(sys, t, {}, { speeding: true });
    }
    expect(sys.level).toBe(1);
    expect(sys.cars.filter((c) => c.mode === 'chase').length).toBe(1);
    expect(sys.hud().message).toContain('Polizei');

    for (const lvl of [2, 3, 4, 5]) {
      sys.devSetLevel(lvl);
      t += 0.05;
      const events = step(sys, t);
      expect(events).toBeDefined();
      sys.messageUntil = 1e9;
      expect(sys.hud().message).toBeTruthy();
      expect(sys.level).toBe(lvl);
      expect(sys.cars.filter((c) => c.mode === 'chase').length).toBe(chaseCountFor(lvl, false));
      if (lvl === 4) {
        expect(sys.cars.filter((c) => c.mode === 'blockade').length).toBeGreaterThanOrEqual(1);
        expect(sys.spikes.length).toBeGreaterThanOrEqual(1);
        expect(sys.heli.active).toBe(false);
      }
      if (lvl === 5) {
        expect(sys.heli.active).toBe(true);
        expect(sys.hud().helicopter).toBe(true);
      }
    }
  });

  it('v1.28: setRaceSuspended stoppt Einheiten und Kollisionen, Fahndung bleibt, danach normale Streifen', () => {
    const sys = makeSystem();
    sys.devSetLevel(4);
    let t = 0.05;
    step(sys, t);
    const before = { level: sys.level, heat: sys.heat };
    const patrolBefore = sys.cars.filter((c) => c.mode === 'patrol').length;
    const activeBefore = sys.cars.filter((c) => c.mode !== 'idle').length;
    expect(activeBefore).toBeGreaterThan(0);
    expect(sys.spikes.length).toBeGreaterThan(0);
    expect(sys.blocksAt(sys.cars[0]!.x, sys.cars[0]!.z)).toBe(true);

    sys.setRaceSuspended(true);
    expect(sys.suspendedForRace).toBe(true);
    expect(sys.cars.every((c) => c.mode === 'idle')).toBe(true);
    expect(sys.spikes).toHaveLength(0);
    expect(sys.heli.active).toBe(false);
    expect(sys.blocksAt(sys.cars[0]!.x, sys.cars[0]!.z)).toBe(false);
    const frozen = sys.cars.map((c) => ({ x: c.x, z: c.z }));

    t += 0.1;
    const events = step(sys, t, { speed: 25, x: 0, z: 0 }, { speeding: true, crash: true, hitPolice: true, redLight: true });
    expect(events).toEqual([]);
    expect(sys.level).toBe(before.level);
    expect(sys.heat).toBe(before.heat);
    expect(sys.cars.map((c) => ({ x: c.x, z: c.z }))).toEqual(frozen);

    sys.setRaceSuspended(false);
    expect(sys.suspendedForRace).toBe(false);
    expect(sys.cars.filter((c) => c.mode === 'patrol').length).toBeGreaterThanOrEqual(patrolBefore);
    expect(sys.level).toBe(before.level);
    t += 0.05;
    step(sys, t);
    expect(sys.cars.filter((c) => c.mode === 'chase').length).toBe(chaseCountFor(before.level, false));
    expect(sys.cars.filter((c) => c.mode === 'patrol').length).toBeGreaterThanOrEqual(1);
  });

  it('v1.34: Mehrspieler-Rennen blendet die Fahndung aus und stellt sie danach wieder her', () => {
    const sys = makeSystem();
    sys.devSetLevel(4);
    let t = 0.05;
    step(sys, t);
    const before = sys.captureWantedState();
    expect(before.level).toBe(4);
    expect(sys.hud().level).toBe(4);

    sys.setRaceSuspended(true);
    sys.hideWantedForRace();
    expect(sys.hud().level).toBe(0);
    expect(sys.hud().heat).toBe(0);
    expect(sys.hud().message).toBeNull();
    for (let i = 0; i < 20; i += 1) {
      t += 0.05;
      const events = step(sys, t, { speed: 25, x: 0, z: 0 }, { speeding: true, crash: true, hitPolice: true });
      expect(events).toEqual([]);
    }
    expect(sys.level).toBe(0);

    sys.setRaceSuspended(false);
    sys.restoreWantedState(before);
    expect(sys.hud().level).toBe(4);
    expect(sys.heat).toBeCloseTo(before.heat, 5);
    t += 0.05;
    step(sys, t);
    expect(sys.cars.filter((c) => c.mode === 'chase').length).toBe(chaseCountFor(4, false));

    sys.setRaceSuspended(true);
    sys.hideWantedForRace();
    sys.setRaceSuspended(false);
    sys.restoreWantedState({ level: 0, heat: 0 });
    expect(sys.hud().level).toBe(0);
  });

  it('Handy hat weniger Einheiten als der PC', () => {
    const desk = makeSystem(false);
    const mob = makeSystem(true);
    expect(mob.cars.length).toBeLessThan(desk.cars.length);
    mob.devSetLevel(5);
    step(mob, 0.05);
    expect(mob.cars.filter((c) => c.mode === 'chase').length).toBe(chaseCountFor(5, true));
    expect(mob.cars.filter((c) => c.mode === 'patrol').length).toBeGreaterThanOrEqual(1);
  });

  it('Patrouillen sind auf allen Routen unterwegs', () => {
    const routes = defaultPatrolRoutes();
    const ids = routes.map((r) => r.id);
    expect(ids).toContain('stadt');
    expect(ids).toContain('autobahn');
    expect(ids).toContain('dorf');
    const sys = new PoliceSystem({ routes, mobile: false });
    expect(sys.cars.length).toBeGreaterThanOrEqual(7);
    const used = new Set(sys.cars.filter((c) => c.mode === 'patrol').map((c) => sys.routes[c.routeIndex]!.id));
    expect(used.has('stadt')).toBe(true);
    expect(used.has('autobahn')).toBe(true);
    expect(used.has('dorf')).toBe(true);
    // Streifen bewegen sich.
    const before = sys.cars.map((c) => `${c.x.toFixed(1)},${c.z.toFixed(1)}`);
    for (let i = 0; i < 10; i += 1) step(sys, i * 0.05);
    const after = sys.cars.map((c) => `${c.x.toFixed(1)},${c.z.toFixed(1)}`);
    expect(after.some((v, i) => v !== before[i])).toBe(true);
  });

  it('Strecken: geschlossen läuft um, offen klemmt', () => {
    expect(routeTotal(ROUTE)).toBeCloseTo(324, 0);
    const a = routeSample(ROUTE, 0);
    const b = routeSample(ROUTE, routeTotal(ROUTE));
    expect(b.x).toBeCloseTo(a.x, 3);
    expect(b.z).toBeCloseTo(a.z, 3);
    const open: PatrolRoute = { id: 'o', name: 'offen', points: [{ x: 0, z: 0 }, { x: 0, z: 10 }], closed: false };
    expect(routeSample(open, 50).z).toBeCloseTo(10, 5);
    expect(routeSample(open, -50).z).toBeCloseTo(0, 5);
    expect(nearestRouteS(open, 2, 8)).toBeCloseTo(8, 5);
  });
});

describe('Polizei-Verhalten', () => {
  it('Verfolger fahren nicht durch Wände und bleiben endlich', () => {
    const sys = makeSystem();
    // Wand bei x = 100; alle Streifen starten innerhalb, Spieler steht knapp davor.
    const blocked = (x: number, _z: number): boolean => x > 100;
    sys.devSetLevel(3);
    let t = 0;
    for (let i = 0; i < 240; i += 1) {
      t += 0.05;
      step(sys, t, { x: 95, z: 0, yaw: Math.PI / 2, isBlocked: blocked });
      for (const car of sys.cars) {
        expect(Number.isFinite(car.x)).toBe(true);
        expect(Number.isFinite(car.z)).toBe(true);
        expect(Number.isFinite(car.speed)).toBe(true);
        if (car.mode !== 'idle') {
          expect(car.x).toBeLessThanOrEqual(98.5);
        }
      }
    }
    // Polizeiautos sind für den Spieler fest.
    const car = sys.cars.find((c) => c.mode !== 'idle')!;
    expect(sys.blocksAt(car.x, car.z)).toBe(true);
    expect(sys.blocksAt(car.x + 40, car.z)).toBe(false);
  });

  it('Wegfahren hilft: außer Sicht sinkt die Stufe und irgendwann ist man frei', () => {
    const sys = makeSystem();
    sys.devSetLevel(2);
    step(sys, 0.05, { x: 0, z: 0 });
    expect(sys.level).toBe(2);
    expect(sys.cars.filter((c) => c.mode === 'chase').length).toBe(2);
    let t = 0.05;
    let freed = false;
    for (let i = 0; i < 400; i += 1) {
      t += 0.05;
      const ev = step(sys, t, { x: 700, z: 700, yaw: 0.8, speed: 20, vx: 8, vz: 8 });
      if (ev.some((e) => e.type === 'freed')) freed = true;
      if (sys.level === 0) break;
    }
    expect(freed).toBe(true);
    expect(sys.level).toBe(0);
    expect(sys.heat).toBe(0);
    expect(sys.cars.filter((c) => c.mode === 'chase').length).toBe(0);
    expect(sys.cars.filter((c) => c.mode === 'blockade').length).toBe(0);
    expect(sys.cars.filter((c) => c.mode === 'patrol').length).toBe(sys.maxPatrol);
    expect(sys.spikes.length).toBe(0);
    expect(sys.hud().message).toContain('frei');
    expect(evadeGrace(1)).toBeLessThan(evadeGrace(4));
  });

  it('Stufe 5: Hubschrauber sieht weiter; erst außerhalb des Lichts fällt die Stufe', () => {
    const sys = makeSystem();
    sys.devSetLevel(5);
    let t = 0;
    // Spieler steht still: Licht bleibt auf ihm, nichts sinkt.
    // (Verfolger fern halten, damit sie ihn nicht festnehmen – hier zählt nur der Hubschrauber.)
    for (let i = 0; i < 200; i += 1) {
      t += 0.05;
      for (const c of sys.cars) {
        if (c.mode === 'chase') {
          c.x = 320;
          c.z = 0;
        }
      }
      step(sys, t, { x: 0, z: 0, yaw: 0 });
    }
    expect(sys.level).toBe(5);
    expect(sys.heli.active).toBe(true);
    expect(sys.heli.seesPlayer).toBe(true);
    expect(sys.unseen).toBe(0);
    expect(sys.heat).toBeGreaterThanOrEqual(POLICE_LEVEL_HEAT[5]!);
    // Jetzt schnell und weit weg: Licht fällt zurück, Stufe 5 fällt erst danach.
    let dropped = false;
    let px = 0;
    let pz = 0;
    let sawHeliOut = false;
    for (let i = 0; i < 400; i += 1) {
      t += 0.05;
      px += 55 * 0.05; // 55 m/s in +x
      for (const c of sys.cars) {
        if (c.mode === 'chase') {
          c.x = -400;
          c.z = -400;
        }
      }
      const ev = step(sys, t, { x: px, z: pz, yaw: Math.PI / 2, speed: 55, vx: 55, vz: 0 });
      if (!sys.heli.seesPlayer && sys.heli.active) sawHeliOut = true;
      expect(Math.hypot(px - sys.heli.lightX, pz - sys.heli.lightZ) <= HELI_LIGHT_RADIUS + 2 || sys.unseen > 0 || sawHeliOut).toBe(true);
      if (sys.level < 5) {
        dropped = true;
        expect(ev.some((e) => e.type === 'deescalate')).toBe(true);
        break;
      }
    }
    expect(sawHeliOut).toBe(true);
    expect(dropped).toBe(true);
    expect(sys.level).toBeLessThan(5);
    expect(sys.heli.active).toBe(false);
  });

  it('Stufe 5: mit 150 km/h auf freier Strecke kommt man Stufe für Stufe bis 0 frei', () => {
    const sys = makeSystem();
    sys.devSetLevel(5);
    let t = 0;
    let px = 0;
    let pz = 0;
    let busted = false;
    let freed = false;
    const drops: number[] = [];
    let last = sys.level;
    for (let i = 0; i < 600 && sys.level > 0; i += 1) {
      t += 0.05;
      px += 42 * 0.05; // 151,2 km/h in +x
      const ev = step(sys, t, { x: px, z: pz, yaw: Math.PI / 2, speed: 42, vx: 42, vz: 0 });
      if (ev.some((e) => e.type === 'caught')) busted = true;
      if (ev.some((e) => e.type === 'freed')) freed = true;
      if (sys.level !== last) {
        drops.push(sys.level);
        last = sys.level;
      }
    }
    expect(busted).toBe(false);
    expect(sys.level).toBe(0);
    expect(drops).toEqual([4, 3, 2, 1, 0]);
    expect(freed).toBe(true);
    expect(sys.heat).toBe(0);
  });

  it('Erwischt: lange direkt dahinter gibt Strafe und beendet die Fahndung', () => {
    const sys = makeSystem();
    sys.devSetLevel(1);
    step(sys, 0.05, { x: 0, z: 0 });
    const car = sys.cars.find((c) => c.mode === 'chase')!;
    expect(car).toBeTruthy();
    let t = 0.05;
    let caught: { fine?: number; level: number } | null = null;
    for (let i = 0; i < 100 && !caught; i += 1) {
      t += 0.05;
      // Verfolger klebt direkt hinter dem Spieler (yaw 0 = vorwärts +z).
      car.x = 0;
      car.z = -3.0;
      car.yaw = 0;
      car.speed = 10;
      const ev = step(sys, t, { x: 0, z: 0, yaw: 0 });
      const c = ev.find((e) => e.type === 'caught');
      if (c) caught = { fine: c.fine, level: c.level };
    }
    expect(caught).not.toBeNull();
    expect(caught!.level).toBe(1);
    expect(caught!.fine).toBe(POLICE_FINES[1]);
    expect(sys.level).toBe(0);
    expect(sys.heat).toBe(0);
    expect(CAUGHT_AFTER).toBeGreaterThan(1);
    // Danach ist man frei: keine Verfolger mehr.
    expect(sys.cars.filter((c) => c.mode === 'chase').length).toBe(0);
  });

  it('Sicht: nur in der Nähe gesehen, weiter weg nicht', () => {
    const sys = makeSystem();
    sys.devSetLevel(1);
    // Alle Fahrzeuge weit weg: keine Sicht in diesem Bild.
    for (const c of sys.cars) {
      c.x = 500;
      c.z = 0;
    }
    step(sys, 0.05, { x: 0, z: 0 });
    expect(sys.seen).toBe(false);
    // Ein Verfolger direkt in der Nähe: gesehen.
    const chase = sys.cars.find((c) => c.mode === 'chase')!;
    chase.x = 10;
    chase.z = 0;
    step(sys, 0.1, { x: 0, z: 0 });
    expect(sys.seen).toBe(true);
    expect(sys.unseen).toBe(0);
  });
});
