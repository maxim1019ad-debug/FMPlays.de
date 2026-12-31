import { describe, expect, it } from 'vitest';
import { KERB_WIDTH, ROAD_HALF_WIDTH } from '../shared/constants.ts';
import {
  PLAZA,
  SIDE_ROADS,
  TRACK_CONTROL_POINTS,
  TRACK_PATH,
  inPlaza,
  isWithinWorld,
  nearSideRoad,
  nearestOnTrack,
  pointAtDistance,
  respawnPose,
  sideRoadLateral,
  startPose,
  surfaceAt,
} from './track.ts';

describe('Strecke', () => {
  it('ist eine geschlossene Runde mit vielen Stützpunkten', () => {
    expect(TRACK_PATH.points.length).toBe(TRACK_CONTROL_POINTS.length * 20);
    expect(TRACK_PATH.length).toBeGreaterThan(900);
    expect(TRACK_PATH.length).toBeLessThan(2500);
    const tangentsOk = TRACK_PATH.points.every((p) => Math.abs(Math.hypot(p.tx, p.tz) - 1) < 1e-6);
    expect(tangentsOk).toBe(true);
    const normalsOk = TRACK_PATH.points.every((p) => Math.abs(p.tx * p.nx + p.tz * p.nz) < 1e-6);
    expect(normalsOk).toBe(true);
  });

  it('erkennt Straße, Bordstein und Gelände', () => {
    const hit = pointAtDistance(250);
    expect(nearestOnTrack(hit.x, hit.z).dist).toBeLessThan(0.05);
    expect(surfaceAt(hit.x, hit.z)).toBe('road');
    expect(surfaceAt(hit.x + hit.nx * (ROAD_HALF_WIDTH - 0.5), hit.z + hit.nz * (ROAD_HALF_WIDTH - 0.5))).toBe('road');
    const kerbOffset = ROAD_HALF_WIDTH + KERB_WIDTH * 0.5;
    expect(surfaceAt(hit.x + hit.nx * kerbOffset, hit.z + hit.nz * kerbOffset)).toBe('kerb');
    const farOffset = ROAD_HALF_WIDTH + KERB_WIDTH + 8;
    expect(surfaceAt(hit.x + hit.nx * farOffset, hit.z + hit.nz * farOffset)).toBe('offroad');
  });

  it('gibt Versatz mit Vorzeichen zurück', () => {
    const hit = pointAtDistance(400);
    const right = nearestOnTrack(hit.x + hit.nx * 5, hit.z + hit.nz * 5);
    const left = nearestOnTrack(hit.x - hit.nx * 5, hit.z - hit.nz * 5);
    expect(right.lateral).toBeGreaterThan(4);
    expect(left.lateral).toBeLessThan(-4);
    expect(right.dist).toBeCloseTo(5, 1);
    expect(left.dist).toBeCloseTo(5, 1);
  });

  it('setzt Start und Zurücksetzen auf die Fahrbahn', () => {
    const start = startPose();
    expect(surfaceAt(start.x, start.z)).toBe('road');
    const startHit = nearestOnTrack(start.x, start.z);
    const ahead = { x: start.x + Math.sin(start.yaw) * 4, z: start.z + Math.cos(start.yaw) * 4 };
    const hit = nearestOnTrack(ahead.x, ahead.z);
    expect(Math.abs(hit.s - (startHit.s + 4))).toBeLessThan(1.2);
    expect(Math.abs(hit.lateral)).toBeLessThan(ROAD_HALF_WIDTH);

    const respawn = respawnPose(0, 0);
    expect(surfaceAt(respawn.x, respawn.z)).toBe('road');
    const respawnHit = nearestOnTrack(respawn.x, respawn.z);
    expect(respawnHit.dist).toBeLessThan(4);
    const near = pointAtDistance(900);
    const respawn2 = respawnPose(near.x + near.nx * 40, near.z + near.nz * 40);
    expect(surfaceAt(respawn2.x, respawn2.z)).toBe('road');
    expect(Math.abs(Math.sin(respawn2.yaw) * near.tx + Math.cos(respawn2.yaw) * near.tz)).toBeGreaterThan(0.9);
  });

  it('läuft an den Streckenenden rund', () => {
    const a = pointAtDistance(1);
    const b = pointAtDistance(TRACK_PATH.length + 1);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.01);
    const c = pointAtDistance(-1);
    const d = pointAtDistance(TRACK_PATH.length - 1);
    expect(Math.hypot(c.x - d.x, c.z - d.z)).toBeLessThan(0.01);
  });

  it('hat drei Nebenstraßen mit Kreuzungen auf der Runde', () => {
    expect(SIDE_ROADS.map((r) => r.id)).toEqual(['allee', 'ost', 'diagonal']);
    for (const road of SIDE_ROADS) {
      expect(Math.hypot(road.dx, road.dz)).toBeCloseTo(1, 5);
      const hit = pointAtDistance(road.s);
      expect(Math.hypot(hit.x - road.x, hit.z - road.z)).toBeLessThan(4);
      const endX = road.x + road.dx * (road.length - 2);
      const endZ = road.z + road.dz * (road.length - 2);
      expect(surfaceAt(endX, endZ)).toBe('road');
      const midLateral = road.halfWidth + road.sidewalk * 0.5;
      const sideX = endX - road.dz * midLateral;
      const sideZ = endZ + road.dx * midLateral;
      expect(surfaceAt(sideX, sideZ)).toBe('kerb');
      expect(nearSideRoad(endX, endZ, 2)).toBe(true);
    }
  });

  it('kennt den Platz am Ende der Allee', () => {
    expect(surfaceAt(PLAZA.x, PLAZA.z)).toBe('road');
    expect(surfaceAt(PLAZA.x + PLAZA.radius - 1, PLAZA.z)).toBe('road');
    expect(inPlaza(PLAZA.x, PLAZA.z, 3)).toBe(true);
    expect(inPlaza(PLAZA.x + PLAZA.radius + 12, PLAZA.z)).toBe(false);
    const allee = SIDE_ROADS[0]!;
    const endX = allee.x + allee.dx * (allee.length - 1);
    const endZ = allee.z + allee.dz * (allee.length - 1);
    expect(sideRoadLateral(endX, endZ, allee).lateral).toBeLessThan(0.01);
    // Die Allee endet direkt am Platz.
    expect(Math.hypot(endX - PLAZA.x, endZ - PLAZA.z)).toBeLessThan(PLAZA.radius + 6);
  });

  it('kennt die Weltgrenze', () => {
    expect(isWithinWorld(0, 0)).toBe(true);
    expect(isWithinWorld(300, 100)).toBe(true);
    expect(isWithinWorld(900, 0)).toBe(true);
    expect(isWithinWorld(1200, 0)).toBe(false);
    expect(isWithinWorld(-1200, -1200)).toBe(false);
  });
});
