import { describe, expect, it } from 'vitest';
import {
  BERG_JUNCTION,
  BERG_LOOKOUTS,
  BERG_ROAD_HALF,
  BERG_ROUTE,
  BERG_TUNNEL,
  BERG_TUNNEL_S,
  bergBlocked,
  bergGradeAt,
  bergHeightAt,
  bergNearest,
  bergPoseAt,
  bergSurfaceAt,
  inBergLookoutBay,
  inBergReserved,
} from './berg.ts';
import { surfaceAt } from './track.ts';
import { FIXED_STEP, createVehicleState, makeInput, stepVehicle, type StepOptions } from './physics.ts';
import { getVehicle } from './vehicles.ts';

function run(state: ReturnType<typeof createVehicleState>, input: ReturnType<typeof makeInput>, seconds: number, options: StepOptions = {}) {
  const spec = getVehicle('rally');
  const steps = Math.round(seconds / FIXED_STEP);
  for (let i = 0; i < steps; i += 1) stepVehicle(state, input, FIXED_STEP, spec, options);
  return state;
}

describe('Bergstrecke v1.21', () => {
  it('ist ein geschlossener Rundkurs mit Länge, Steigung und Gefälle bis etwa 14 %', () => {
    const pts = BERG_ROUTE.points;
    expect(pts.length).toBeGreaterThan(400);
    expect(BERG_ROUTE.length).toBeGreaterThan(1600);
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    expect(Math.hypot(first.x - last.x, first.z - last.z)).toBeLessThan(6);
    // Anschluss an die Landstrasse im Nordwesten.
    expect(Math.hypot(first.x - BERG_JUNCTION.x, first.z - BERG_JUNCTION.z)).toBeLessThan(1);
    const ys = pts.map((p) => p.y);
    const top = Math.max(...ys);
    expect(top).toBeGreaterThan(60);
    expect(Math.min(...ys)).toBeCloseTo(0, 1);
    const maxUp = Math.max(...pts.map((p) => p.grade));
    const maxDown = Math.min(...pts.map((p) => p.grade));
    expect(maxUp).toBeGreaterThan(0.1);
    expect(maxUp).toBeLessThanOrEqual(0.145);
    expect(maxDown).toBeLessThan(-0.1);
    expect(maxDown).toBeGreaterThanOrEqual(-0.145);
    // Steigung wirkt in Fahrtrichtung, nicht quer.
    const p = bergPoseAt(400);
    expect(bergGradeAt(p.x, p.z, p.yaw)).toBeGreaterThan(0.02);
    expect(Math.abs(bergGradeAt(p.x, p.z, p.yaw + Math.PI / 2))).toBeLessThan(0.03);
    expect(bergHeightAt(p.x, p.z)).toBeCloseTo(p.y, 1);
  });

  it('hat neun echte Serpentinen mit Kehrenradius 12–18 m', () => {
    const pts = BERG_ROUTE.points;
    const n = pts.length;
    const sharp: boolean[] = [];
    for (let i = 0; i < n; i += 1) {
      const a = pts[(i - 1 + n) % n]!;
      const b = pts[(i + 1) % n]!;
      const cur = pts[i]!;
      const yawA = Math.atan2(cur.x - a.x, cur.z - a.z);
      const yawB = Math.atan2(b.x - cur.x, b.z - cur.z);
      let turn = yawB - yawA;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      const ds = (Math.hypot(cur.x - a.x, cur.z - a.z) + Math.hypot(b.x - cur.x, b.z - cur.z)) / 2;
      const radius = Math.abs(turn) > 1e-4 ? ds / Math.abs(turn) : Infinity;
      sharp.push(Math.abs(turn) > 0.14 && radius >= 12 && radius <= 18);
    }
    // Zusammenhängende scharfe Abschnitte zaehlen.
    let hairpins = 0;
    let inRun = false;
    for (let i = 0; i < n; i += 1) {
      if (sharp[i] && !inRun) {
        hairpins += 1;
        inRun = true;
      } else if (!sharp[i] && inRun) {
        // Kurze Luecken (1–2 Punkte) gehoeren noch zur selben Kehre.
        const next = sharp[(i + 1) % n] || sharp[(i + 2) % n];
        if (!next) inRun = false;
      }
    }
    expect(hairpins).toBeGreaterThanOrEqual(9);
  });

  it('Tunnel ist rund 120 m lang und liegt auf der Route', () => {
    const len = BERG_TUNNEL_S.end - BERG_TUNNEL_S.start;
    expect(len).toBeGreaterThan(114);
    expect(len).toBeLessThan(126);
    expect(BERG_TUNNEL.length).toBe(120);
    const mid = bergPoseAt((BERG_TUNNEL_S.start + BERG_TUNNEL_S.end) / 2);
    expect(mid.x).toBeGreaterThan(-460);
    expect(mid.x).toBeLessThan(-330);
    expect(Math.abs(mid.z + 310)).toBeLessThan(1);
    expect(mid.y).toBeGreaterThan(60);
  });

  it('hat zwei Aussichtspunkte mit Parkbucht und Gelaender', () => {
    expect(BERG_LOOKOUTS).toHaveLength(2);
    for (const l of BERG_LOOKOUTS) {
      expect(l.radius).toBeGreaterThan(8);
      expect(l.y).toBeGreaterThan(20);
      expect(inBergLookoutBay(l.x, l.z)).toBe(true);
      expect(bergSurfaceAt(l.x, l.z)).toBe('road');
      expect(bergBlocked(l.x, l.z)).toBe(false);
      const road = bergNearest(l.roadX, l.roadZ);
      expect(road.dist).toBeLessThan(1);
    }
  });

  it('Kollision sperrt Felswand, Gelaender und Tunnelwaende, laesst Fahrbahn und Anschluss frei', () => {
    for (const s of [200, 500, 900, (BERG_TUNNEL_S.start + BERG_TUNNEL_S.end) / 2, 1400]) {
      const c = bergPoseAt(s);
      expect(bergBlocked(c.x, c.z)).toBe(false);
      expect(bergSurfaceAt(c.x, c.z)).toBe('road');
      expect(surfaceAt(c.x, c.z)).toBe('road');
      const left = bergPoseAt(s, -(BERG_ROAD_HALF + 2.0));
      const right = bergPoseAt(s, BERG_ROAD_HALF + 2.0);
      expect(bergBlocked(left.x, left.z)).toBe(true);
      expect(bergBlocked(right.x, right.z)).toBe(true);
      // Knapp ausserhalb des Korridors ist wieder frei (Haenge/Wiese).
      const far = bergPoseAt(s, 10.5);
      expect(bergBlocked(far.x, far.z)).toBe(false);
    }
    // Anschluss an der Landstrasse bleibt offen.
    expect(bergBlocked(BERG_JUNCTION.x, BERG_JUNCTION.z)).toBe(false);
    expect(inBergReserved(-430, -310)).toBe(true);
    expect(inBergReserved(100, 100)).toBe(false);
  });

  it('Hoehenprofil wirkt in der Physik: bergauf langsamer, bergab schneller, laengerer Bremsweg', () => {
    const flat = run(createVehicleState(), makeInput({ throttle: 1 }), 4);
    const up = run(createVehicleState(), makeInput({ throttle: 1 }), 4, { grade: 0.12 });
    const down = run(createVehicleState(), makeInput({ throttle: 1 }), 4, { grade: -0.12 });
    expect(up.speed).toBeLessThan(flat.speed * 0.88);
    expect(down.speed).toBeGreaterThan(flat.speed * 1.03);
    expect(up.speed * 3.6).toBeGreaterThan(10);

    const brakeState = (grade: number) => {
      const st = createVehicleState({ x: 0, z: 0, yaw: 0 });
      st.vz = 20;
      st.speed = 20;
      run(st, makeInput({ brake: 1 }), 1.2, { grade });
      return st.speed;
    };
    const brakeFlat = brakeState(0);
    const brakeDown = brakeState(-0.12);
    expect(brakeDown).toBeGreaterThan(brakeFlat + 0.8);
  });
});
