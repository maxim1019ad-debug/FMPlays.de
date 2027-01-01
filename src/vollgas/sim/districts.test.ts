import { describe, expect, it } from 'vitest';
import {
  ALTSTADT_FOUNTAIN,
  ALTSTADT_GATE,
  ALTSTADT_PED_LOOP,
  ALTSTADT_SQUARE,
  ALTSTADT_TRAFFIC_LOOP,
  CONTAINER_SIZE,
  DISTRICTS,
  DISTRICT_SEGMENTS,
  HAFEN_CONTAINERS,
  HAFEN_PED_LOOP,
  HAFEN_QUAY,
  HAFEN_TRAFFIC_LOOP,
  HAFEN_WATER,
  districtAt,
  districtSurfaceAt,
  inDistrict,
} from './districts.ts';
import { DISTRICT_ROADS, nearestOnTrack, surfaceAt } from './track.ts';
import { MISSIONS, MissionRun, getMission, missionStartPose } from './missions.ts';
import { createTrafficNetwork, TrafficSystem } from './traffic.ts';
import { PedestrianSystem, createPedRoutes, isOnSidewalk } from './pedestrians.ts';
import { WORLD_RADIUS } from '../shared/constants.ts';
import { startPose } from './track.ts';

describe('Viertel-Daten', () => {
  it('hat Hafen und Altstadt als eigene Flächen innerhalb der Welt', () => {
    expect(DISTRICTS.map((d) => d.id)).toEqual(['hafen', 'altstadt']);
    expect(new Set(DISTRICTS.map((d) => d.name))).toEqual(new Set(['Hafen', 'Altstadt']));
    expect(new Set(DISTRICTS.map((d) => d.color)).size).toBe(2);
    for (const d of DISTRICTS) {
      for (const [x, z] of [[d.minX, d.minZ], [d.minX, d.maxZ], [d.maxX, d.minZ], [d.maxX, d.maxZ]] as const) {
        expect(Math.hypot(x, z)).toBeLessThan(WORLD_RADIUS);
      }
      expect(d.maxX - d.minX).toBeGreaterThan(80);
      expect(d.maxZ - d.minZ).toBeGreaterThan(80);
    }
    expect(districtAt(300, 120)).toBe('hafen');
    expect(districtAt(-320, 10)).toBe('altstadt');
    expect(districtAt(0, 0)).toBeNull();
  });

  it('Hafen hat Container, Kai, Wasser und genug verschiedene Farben', () => {
    expect(HAFEN_CONTAINERS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(HAFEN_CONTAINERS.map((c) => c.color)).size).toBeGreaterThanOrEqual(5);
    expect(Math.max(...HAFEN_CONTAINERS.map((c) => c.levels))).toBeGreaterThanOrEqual(3);
    expect(HAFEN_CONTAINERS.every((c) => inDistrict('hafen', c.x, c.z))).toBe(true);
    expect(HAFEN_WATER.minX).toBeGreaterThan(HAFEN_QUAY.minX);
    expect(HAFEN_QUAY.maxX).toBeLessThanOrEqual(HAFEN_WATER.minX + 0.01);
    expect(CONTAINER_SIZE.w).toBeGreaterThan(CONTAINER_SIZE.d);
    expect(districtSurfaceAt(300, 128)).toBe('road');
    expect(districtSurfaceAt(340, 128)).toBeNull();
  });

  it('Altstadt hat enge Gassen, Platz mit Brunnen und Torbogen', () => {
    const lanes = DISTRICT_SEGMENTS.filter((s) => s.district === 'altstadt');
    expect(lanes.length).toBeGreaterThanOrEqual(6);
    expect(lanes.every((s) => s.halfWidth <= 3.2)).toBe(true);
    expect(ALTSTADT_SQUARE.radius).toBeGreaterThan(10);
    expect(ALTSTADT_FOUNTAIN.x).toBe(ALTSTADT_SQUARE.x);
    expect(districtSurfaceAt(ALTSTADT_SQUARE.x + 6, ALTSTADT_SQUARE.z)).toBe('road');
    expect(districtSurfaceAt(-294, 0)).toBe('road');
    expect(districtSurfaceAt(-294, 90)).toBeNull();
    expect(ALTSTADT_GATE.opening).toBeGreaterThanOrEqual(7);
    expect(ALTSTADT_GATE.along).toBeLessThan(DISTRICT_ROADS.find((r) => r.id === 'altstadt')!.length);
  });
});

describe('Anschluss ans Straßennetz', () => {
  it('beide Zufahrten starten auf der Runde und enden im Viertel', () => {
    expect(DISTRICT_ROADS.map((r) => r.id)).toEqual(['hafen', 'altstadt']);
    for (const road of DISTRICT_ROADS) {
      const hit = nearestOnTrack(road.x, road.z);
      expect(hit.dist).toBeLessThan(0.01);
      const endX = road.x + road.dx * road.length;
      const endZ = road.z + road.dz * road.length;
      expect(inDistrict(road.id, endX, endZ)).toBe(true);
      // Auf der Zufahrt ist es Straße, nicht Gelände.
      const midX = road.x + road.dx * (road.halfWidth + 12);
      const midZ = road.z + road.dz * (road.halfWidth + 12);
      expect(surfaceAt(midX, midZ)).toBe('road');
    }
  });

  it('Straßen in den Vierteln sind befahrbar, Wasser nicht', () => {
    // Hafenrundkurs: alle vier Seiten und die Mittelstraße.
    for (const [x, z] of [[292, 88], [322, 128], [280, 170], [272, 110], [300, 128]] as const) {
      expect(surfaceAt(x, z)).toBe('road');
    }
    expect(surfaceAt(350, 120)).not.toBe('road');
    // Altstadt: Gassen und Platz.
    for (const [x, z] of [[-294, 40], [-370, -20], [-330, -48], [-350, 66], [-322, 12], [-332, -4]] as const) {
      expect(surfaceAt(x, z)).toBe('road');
    }
  });
});

describe('Neue Aufträge nur in den neuen Vierteln', () => {
  const newIds = ['hafenrundkurs', 'kai-zeitrennen', 'gassen-sprint'] as const;

  it('drei neue Rennen sind im Auftragsmenü und spielen in Hafen oder Altstadt', () => {
    for (const id of newIds) {
      const m = getMission(id)!;
      expect(m).toBeTruthy();
      expect(m.type).toBe('race');
      expect(m.checkpoints).toBeTruthy();
      expect(m.start).toBeTruthy();
      const district = id === 'gassen-sprint' ? 'altstadt' : 'hafen';
      expect(inDistrict(district, m.start!.x, m.start!.z)).toBe(true);
      for (const cp of m.checkpoints!) expect(inDistrict(district, cp.x, cp.z)).toBe(true);
      // Startplatz ist frei und liegt auf Straße.
      expect(surfaceAt(m.start!.x, m.start!.z)).toBe('road');
      for (const cp of m.checkpoints!) expect(surfaceAt(cp.x, cp.z)).toBe('road');
    }
    expect(MISSIONS.filter((m) => m.checkpoints).map((m) => m.id)).toEqual([...newIds, 'kurierhatz', 'kurier-pass']);
  });

  it('Hafenrundkurs und Gassen-Sprint lassen sich durch die Checkpoints gewinnen', () => {
    for (const id of ['hafenrundkurs', 'gassen-sprint'] as const) {
      const def = getMission(id)!;
      const run = new MissionRun();
      run.start(def, false);
      const start = missionStartPose(def);
      expect(start).toEqual(def.start);
      let result = null;
      let passed = 0;
      for (const cp of def.checkpoints!) {
        for (let i = 0; i < 10 && !result; i += 1) {
          const hit = run.update({ x: cp.x, z: cp.z, yaw: 0, speed: 15, lateralSpeed: 0, skid: 0, crashed: false }, 0.1);
          if (hit) passed += 1;
          result = run.takeResult();
        }
      }
      expect(passed).toBe(def.checkpoints!.length);
      expect(result).not.toBeNull();
      expect(result!.success).toBe(true);
      expect(result!.stars).toBeGreaterThanOrEqual(1);
      expect(run.update({ x: start.x, z: start.z, yaw: 0, speed: 0, lateralSpeed: 0, skid: 0, crashed: false }, 0.05)).toBe(false);
    }
  });
});

describe('Verkehr und Fußgänger in den neuen Vierteln', () => {
  it('Bots fahren auf den Viertel-Runden im Hafen und in der Altstadt', () => {
    for (const loop of [HAFEN_TRAFFIC_LOOP, ALTSTADT_TRAFFIC_LOOP]) {
      expect(loop.length).toBeGreaterThan(12);
      expect(loop[0]).toEqual(loop[loop.length - 1]);
    }
    const net = createTrafficNetwork();
    expect(net.loopById.has('districtHafen')).toBe(true);
    expect(net.loopById.has('districtAltstadt')).toBe(true);
    const traffic = new TrafficSystem(net, startPose());
    const harbor = traffic.bots.filter((b) => b.loopId === 'districtHafen');
    const alt = traffic.bots.filter((b) => b.loopId === 'districtAltstadt');
    expect(harbor.length).toBe(3);
    expect(alt.length).toBe(2);
    const startPositions = traffic.bots.map((b) => ({ x: b.x, z: b.z }));
    const player = { x: 9999, z: 9999, vx: 0, vz: 0 };
    for (let i = 0; i < 60; i += 1) traffic.update(0.1, i * 0.1, player);
    for (const b of [...harbor, ...alt]) {
      const district = b.loopId === 'districtHafen' ? 'hafen' : 'altstadt';
      expect(inDistrict(district, b.x, b.z)).toBe(true);
      const before = startPositions[b.id]!;
      expect(Math.hypot(b.x - before.x, b.z - before.z)).toBeGreaterThan(1);
    }
  });

  it('Fußgänger laufen am Kai und um den Altstadt-Brunnen', () => {
    const net = createTrafficNetwork();
    const routes = createPedRoutes(net);
    expect(routes.routes.some((r) => r.id === 'district-hafen-quay')).toBe(true);
    expect(routes.routes.some((r) => r.id === 'district-altstadt-markt')).toBe(true);
    expect(HAFEN_PED_LOOP.length).toBeGreaterThanOrEqual(4);
    expect(ALTSTADT_PED_LOOP.length).toBeGreaterThanOrEqual(8);
    const peds = new PedestrianSystem(net);
    const harborPeds = peds.peds.filter((p) => p.routeId === 'district-hafen-quay');
    const altPeds = peds.peds.filter((p) => p.routeId === 'district-altstadt-markt');
    expect(harborPeds.length).toBe(3);
    expect(altPeds.length).toBe(3);
    const before = harborPeds.map((p) => ({ x: p.x, z: p.z }));
    for (let i = 0; i < 80; i += 1) peds.update(0.1, i * 0.1);
    harborPeds.forEach((p, i) => {
      expect(isOnSidewalk(p.x, p.z, p.routeId)).toBe(true);
      expect(Math.hypot(p.x - before[i]!.x, p.z - before[i]!.z)).toBeGreaterThan(0.5);
    });
    for (const p of altPeds) {
      expect(isOnSidewalk(p.x, p.z, p.routeId)).toBe(true);
      expect(inDistrict('altstadt', p.x, p.z)).toBe(true);
    }
  });
});
