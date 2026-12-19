import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LANDMARKS,
  LANDMARK_COLLIDERS,
  POIS,
  PLAYER_SPAWN,
  WATERLINE_Z,
  WORLD_HALF,
  blockIndexOfPoint,
  getBlockPlan,
  getGroundHeight,
  isOnPier,
  type Rect,
} from './cityPlan';
import { getMinimapData } from './minimapData';
import { isInWorldBounds } from '../rural/ruralPlan';
import { MISSION_DEFS } from '../missions/types';
import { SHOPS } from '../gameplay/shopData';
import { SAFEHOUSES, safehouseExitPosition } from '../gameplay/safehouseData';
import { KIEZPAKETE, TAXI_DESTINATIONS, TAXI_STAND } from '../gameplay/extrasData';
import { PLAYER_START } from '../player/playerConfig';

interface Point {
  name: string;
  x: number;
  z: number;
}

/** Feste Spielpunkte, die begehbar/erreichbar sein müssen. */
function gameplayPoints(): Point[] {
  const points: Point[] = [];
  for (const [id, mission] of Object.entries(MISSION_DEFS)) {
    points.push({ name: `mission:${id}:start`, x: mission.start.x, z: mission.start.z });
    mission.checkpoints.forEach((cp, index) => {
      points.push({ name: `mission:${id}:checkpoint${index}`, x: cp.x, z: cp.z });
    });
  }
  for (const shop of SHOPS) points.push({ name: `shop:${shop.id}`, x: shop.x, z: shop.z });
  points.push({ name: 'taxi:stand', x: TAXI_STAND.x, z: TAXI_STAND.z });
  points.push({ name: 'taxi:car', x: TAXI_STAND.vehicleX, z: TAXI_STAND.vehicleZ });
  for (const dest of TAXI_DESTINATIONS) points.push({ name: `taxi:dest:${dest.id}`, x: dest.x, z: dest.z });
  for (const paket of KIEZPAKETE) points.push({ name: `paket:${paket.id}`, x: paket.x, z: paket.z });
  points.push({ name: 'spawn:world', x: PLAYER_SPAWN.x, z: PLAYER_SPAWN.z });
  points.push({ name: 'spawn:player', x: PLAYER_START.x, z: PLAYER_START.z });
  points.push({ name: 'startcar', x: -24, z: 7.5 });
  for (const def of SAFEHOUSES) {
    points.push({ name: `safehouse:${def.id}:door`, x: def.doorX, z: def.doorZ });
    const exit = safehouseExitPosition(def);
    points.push({ name: `safehouse:${def.id}:exit`, x: exit.x, z: exit.z });
  }
  return points;
}

/** Alle festen Kollisionsflächen eines Blocks (Gebäude, Container, Rampen, Denkmal). */
function solidRectsAt(x: number, z: number): { label: string; rect: Rect }[] {
  const { bx, bz } = blockIndexOfPoint(x, z);
  const plan = getBlockPlan(bx, bz);
  const solids: { label: string; rect: Rect }[] = [];
  for (const b of plan.buildings) {
    solids.push({ label: `building:${b.key}`, rect: { x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2 } });
  }
  for (const c of plan.containers) {
    solids.push({ label: 'container', rect: { x0: c.x - 3.05, x1: c.x + 3.05, z0: c.z - 1.25, z1: c.z + 1.25 } });
  }
  for (const r of plan.ramps) {
    const alongX = Math.abs(Math.cos(r.yaw)) > 0.5;
    const hx = (alongX ? r.length : r.width) / 2;
    const hz = (alongX ? r.width : r.length) / 2;
    solids.push({ label: `ramp:${r.id}`, rect: { x0: r.x - hx, x1: r.x + hx, z0: r.z - hz, z1: r.z + hz } });
  }
  if (plan.monument) {
    const m = plan.monument;
    solids.push({
      label: 'monument',
      rect: { x0: m.x - m.size / 2 - 0.6, x1: m.x + m.size / 2 + 0.6, z0: m.z - m.size / 2 - 0.6, z1: m.z + m.size / 2 + 0.6 },
    });
  }
  for (const lm of LANDMARK_COLLIDERS) {
    if (x >= lm.x0 - 1 && x <= lm.x1 + 1 && z >= lm.z0 - 1 && z <= lm.z1 + 1) {
      solids.push({ label: `landmark:${lm.id}`, rect: { x0: lm.x0, x1: lm.x1, z0: lm.z0, z1: lm.z1 } });
    }
  }
  return solids;
}

function inside(rect: Rect, x: number, z: number, pad = 0.25): boolean {
  return x > rect.x0 - pad && x < rect.x1 + pad && z > rect.z0 - pad && z < rect.z1 + pad;
}

test('POI-Erreichbarkeit: Missionsstart/-ziele, Läden, Taxi, Pakete, Start und Startauto sind frei', () => {
  const points = gameplayPoints();
  assert.ok(points.length >= 55, 'alle festen Spielpunkte werden geprüft');
  for (const point of points) {
    const { name, x, z } = point;
    assert.ok(Math.abs(x) <= WORLD_HALF && Math.abs(z) <= WORLD_HALF, `${name} liegt in der Welt`);
    assert.ok(z < WATERLINE_Z || isOnPier(x, z), `${name} liegt nicht im Wasser`);
    const ground = getGroundHeight(x, z);
    assert.ok(ground > -0.3, `${name} liegt auf begehbarem Boden (Höhe ${ground.toFixed(2)})`);
    for (const solid of solidRectsAt(x, z)) {
      assert.equal(inside(solid.rect, x, z), false, `${name} liegt nicht in ${solid.label}`);
    }
  }
});

test('POI-Erreichbarkeit: Karten-POIs liegen in der Welt und nicht im Wasser', () => {
  for (const poi of POIS) {
    assert.ok(isInWorldBounds(poi.x, poi.z), `${poi.id} in der Welt`);
    assert.ok(poi.z < WATERLINE_Z || isOnPier(poi.x, poi.z), `${poi.id} nicht im Wasser`);
  }
});

test('Wahrzeichen: Kollider passen zu den Wahrzeichen und blockieren keine Spielpunkte', () => {
  assert.equal(LANDMARK_COLLIDERS.length, LANDMARKS.length);
  assert.ok(LANDMARKS.length >= 5, 'mehrere Wahrzeichen (Kräne, Leuchtturm, Rettungstürme)');
  for (const lm of LANDMARKS) {
    const col = LANDMARK_COLLIDERS.find((c) => c.id === lm.id);
    assert.ok(col, `Kollider für ${lm.id}`);
    assert.ok(lm.x > col!.x0 && lm.x < col!.x1 && lm.z > col!.z0 && lm.z < col!.z1);
    assert.ok(col!.height > 2);
  }
  for (const point of gameplayPoints()) {
    for (const col of LANDMARK_COLLIDERS) {
      assert.equal(
        inside({ x0: col.x0, x1: col.x1, z0: col.z0, z1: col.z1 }, point.x, point.z),
        false,
        `${point.name} liegt nicht im Wahrzeichen-Kollider ${col.id}`,
      );
    }
  }
});

test('Minimap-Daten: Gebäude, Grünflächen, Wahrzeichen und Straßen-Hierarchie für das Stadtbild', () => {
  const data = getMinimapData();
  assert.ok(data.buildings.length > 300, 'Gebäude-Blöcke für die Karte');
  assert.ok(data.buildings.some((b) => b.kind.startsWith('skyscraper')), 'Hochhäuser in Neon Heights');
  assert.ok(data.buildings.some((b) => b.kind === 'container'), 'Container in Eisenkai');
  assert.ok(data.areas.length > 10, 'Parks/Plätze');
  assert.ok(data.areas.some((a) => a.kind === 'park'));
  assert.ok(data.areas.some((a) => a.kind === 'plaza'));
  assert.ok(data.landmarks.length >= 5);
  assert.ok(data.landmarks.some((l) => l.kind === 'crane'));
  assert.ok(data.landmarks.some((l) => l.kind === 'lighthouse'));
  assert.ok(data.landmarks.some((l) => l.kind === 'ferris'));
  // Straßen-Hierarchie: Ring breiter als Hauptstraße, Hauptstraße breiter als Nebenstraße.
  const ring = data.roads.find((r) => r.kind === 'ring')!;
  const arterial = data.roads.find((r) => r.kind === 'arterial')!;
  const collector = data.roads.find((r) => r.kind === 'collector')!;
  assert.ok(ring.width > arterial.width && arterial.width > collector.width);
  assert.notEqual(ring.color, arterial.color);
  assert.notEqual(arterial.color, collector.color);
  // Wasser + Strand + Stege vorhanden
  assert.ok(data.water.beach && data.water.beach.x1 === 800);
  assert.equal(data.piers.length, 3);
  // Jedes Gebäude liegt in der Welt
  for (const b of data.buildings) {
    assert.ok(isInWorldBounds(b.x, b.z), `${b.kind} bei ${b.x}/${b.z} in der Welt`);
    assert.ok(b.w > 0 && b.d > 0);
  }
});
