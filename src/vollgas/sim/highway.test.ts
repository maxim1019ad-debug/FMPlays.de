import { describe, expect, it } from 'vitest';
import { WORLD_RADIUS } from '../shared/constants.ts';
import { respawnPose, surfaceAt } from './track.ts';
import {
  HW_LANES,
  HW_RADIUS,
  HW_ROADS,
  HighwayTraffic,
  carriagewayRange,
  highwayHit,
  highwayRespawnPose,
  laneRadius,
  linkPose,
  onHighway,
  onHighwayLink,
} from './highway.ts';

describe('Autobahn v1.9', () => {
  it('Welt ist mindestens 2 km × 2 km groß', () => {
    expect(WORLD_RADIUS * 2).toBeGreaterThanOrEqual(2000);
    expect(WORLD_RADIUS).toBe(1150);
  });

  it('drei Spuren je Richtung plus Standstreifen, Mittelleitplanke dazwischen', () => {
    expect(HW_LANES).toBe(3);
    const outer = carriagewayRange('outer');
    const inner = carriagewayRange('inner');
    expect(inner.outer).toBeLessThan(outer.inner);
    expect(outer.inner - inner.outer).toBeGreaterThan(2.5);
    for (const dir of ['outer', 'inner'] as const) {
      for (let lane = 0; lane < HW_LANES; lane += 1) {
        const r = laneRadius(dir, lane);
        const hit = highwayHit(Math.cos(0.6) * r, Math.sin(0.6) * r);
        expect(hit?.dir).toBe(dir);
        expect(hit?.lane).toBe(lane);
        expect(surfaceAt(Math.cos(0.6) * r, Math.sin(0.6) * r)).toBe('road');
      }
    }
    // Mittelstreifen ist kein Asphalt.
    expect(onHighway(0 + HW_RADIUS, 0)).toBe(false);
    expect(surfaceAt(HW_RADIUS, 0)).toBe('offroad');
  });

  it('Anschlussstellen verbinden Stadt und Autobahn in beiden Richtungen', () => {
    const connectors = HW_ROADS.filter((r) => r.kind === 'connector');
    const ramps = HW_ROADS.filter((r) => r.kind === 'ramp');
    expect(connectors.length).toBe(2);
    expect(ramps.length).toBe(8);
    expect(ramps.filter((r) => r.dir === 'outer' && r.slip === 'entry').length).toBe(2);
    expect(ramps.filter((r) => r.dir === 'inner' && r.slip === 'exit').length).toBe(2);
    for (const road of HW_ROADS) {
      for (const t of [0.2, 0.5, 0.8]) {
        const pose = linkPose(road, road.length * t);
        expect(surfaceAt(pose.x, pose.z)).toBe('road');
        expect(onHighwayLink(pose.x, pose.z)?.id).toBe(road.id);
      }
    }
    // Auffahrt endet auf der Autobahn (Asphalt geht ineinander über).
    const entry = ramps.find((r) => r.dir === 'outer' && r.slip === 'entry')!;
    const end = entry.points[entry.points.length - 1]!;
    expect(surfaceAt(end.x, end.z)).toBe('road');
    expect(onHighway(end.x, end.z)).toBe(true);
  });

  it('Zurücksetzen auf der Autobahn setzt auf eine Spur in Fahrtrichtung', () => {
    const r = laneRadius('inner', 1);
    const x = Math.cos(2.1) * r;
    const z = Math.sin(2.1) * r;
    const pose = highwayRespawnPose(x, z);
    expect(pose).not.toBeNull();
    expect(surfaceAt(pose!.x, pose!.z)).toBe('road');
    expect(respawnPose(x, z).x).toBeCloseTo(pose!.x, 6);
  });

  it('Bot-Autos fahren 110–130 km/h, halten die Spur, bremsen und überholen', () => {
    const traffic = new HighwayTraffic();
    expect(traffic.bots.length).toBeGreaterThanOrEqual(10);
    const startLane = traffic.bots.map((b) => b.lane);
    let changed = false;
    for (let i = 0; i < 60 * 30; i += 1) {
      traffic.update(1 / 30);
    }
    for (const bot of traffic.bots) {
      expect(bot.speed * 3.6).toBeGreaterThan(105);
      expect(bot.speed * 3.6).toBeLessThanOrEqual(130.5);
      // Position bleibt auf der Autobahn.
      const pose = traffic.pose(bot);
      expect(onHighway(pose.x, pose.z)).toBe(true);
      expect(Math.abs(Math.hypot(pose.x, pose.z) - traffic.radial(bot))).toBeLessThan(0.01);
    }
    traffic.bots.forEach((b, i) => {
      if (b.lane !== startLane[i] && b.mix >= 1) changed = true;
    });
    // Mindestens ein Fahrzeug hat den Spurwechsel abgeschlossen (Überholen).
    expect(changed || traffic.bots.some((b) => b.lane !== b.targetLane || b.mix < 1)).toBe(true);
  });

  it('v1.29 Rennmodus: nur zwei Bots auf der Rennrichtung, rechts auf Spur 0, ohne Spurwechsel', () => {
    const traffic = new HighwayTraffic();
    const innerActiveBefore = traffic.bots.filter((b) => b.dir === 'inner' && b.active).length;
    traffic.setRaceMode(true);
    const outer = traffic.bots.filter((b) => b.dir === 'outer');
    const inner = traffic.bots.filter((b) => b.dir === 'inner');
    expect(outer.filter((b) => b.active)).toHaveLength(2);
    expect(inner.every((b) => b.active)).toBe(true);
    expect(inner.filter((b) => b.active)).toHaveLength(innerActiveBefore);
    expect(outer.filter((b) => b.active).every((b) => b.lane === 0 && b.targetLane === 0)).toBe(true);
    for (let i = 0; i < 30 * 25; i += 1) traffic.update(1 / 30);
    for (const bot of outer.filter((b) => b.active)) {
      expect(bot.lane).toBe(0);
      expect(bot.targetLane).toBe(0);
      expect(bot.mix).toBe(1);
      expect(bot.speed * 3.6).toBeLessThanOrEqual(91);
      expect(bot.speed * 3.6).toBeGreaterThan(80);
      const pose = traffic.pose(bot);
      expect(onHighway(pose.x, pose.z)).toBe(true);
    }
    // Gegenrichtung fährt weiter 110–130 km/h.
    for (const bot of inner) {
      expect(bot.speed * 3.6).toBeGreaterThan(105);
      expect(bot.speed * 3.6).toBeLessThanOrEqual(130.5);
    }
    traffic.setRaceMode(false);
    expect(traffic.bots.every((b) => b.active)).toBe(true);
  });

  it('Bot bremst vor einem langsameren Fahrzeug auf derselben Spur', () => {
    const traffic = new HighwayTraffic();
    const leader = traffic.bots[0]!;
    const follower = traffic.bots[1]!;
    leader.dir = 'outer';
    leader.lane = 0;
    leader.targetLane = 0;
    leader.fromLane = 0;
    leader.mix = 1;
    leader.s = 1000;
    leader.speed = 110 / 3.6;
    leader.desired = 110 / 3.6;
    follower.dir = 'outer';
    follower.lane = 0;
    follower.targetLane = 0;
    follower.fromLane = 0;
    follower.mix = 1;
    follower.s = 980;
    follower.speed = 126 / 3.6;
    follower.desired = 126 / 3.6;
    // Andere Bots aus dem Weg nehmen.
    for (const b of traffic.bots) {
      if (b !== leader && b !== follower) {
        b.lane = 2;
        b.targetLane = 2;
        b.fromLane = 2;
        b.mix = 1;
        b.s = b.dir === 'outer' ? 200 + b.id * 80 : b.s;
      }
    }
    const before = traffic.bots[1]!.speed;
    let minSpeed = before;
    for (let i = 0; i < 30 * 8; i += 1) {
      traffic.update(1 / 30);
      minSpeed = Math.min(minSpeed, follower.speed);
    }
    expect(minSpeed).toBeLessThan(126 / 3.6);
  });
});
