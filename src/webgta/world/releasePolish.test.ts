import assert from 'node:assert/strict';
import test from 'node:test';
import { STUNT_RAMPS, cityObstacleTopAt, getBlockPlan, getRampHeight, rampLocalPoint } from './cityPlan.ts';
import { AIRCRAFT_SPECS } from '../airwater/airwaterData.ts';
import { HeliPhysics, type FlightEnv, type FlightInput } from '../airwater/flightPhysics.ts';

const IDLE_FLIGHT: FlightInput = {
  forward: 0,
  backward: 0,
  leftRight: 0,
  up: 0,
  down: 0,
  stickY: 0,
  handbrake: false,
  altitudeHold: false,
  trimUp: false,
  trimDown: false,
};

test('Stunt-Rampen: Höhe folgt der sichtbaren Rampe (auch bei gedrehter Auffahrtrichtung)', () => {
  const lagune = STUNT_RAMPS.find((r) => r.id === 'stunt-lagune')!;
  assert.equal(lagune.yaw, 0);
  // Auffahrt in +X: Ende bei x + length/2 ist hoch, Anfang bei x - length/2 flach.
  assert.ok(Math.abs((getRampHeight(lagune.x + 4.5, lagune.z) ?? -1) - (4.5 / lagune.length + 0.5) * lagune.height) < 1e-6);
  assert.ok((getRampHeight(lagune.x - 4.5, lagune.z) ?? 1) < 0.2);
  assert.equal(getRampHeight(lagune.x, lagune.z + lagune.width / 2 + 0.5), null);

  // yaw = +90°: lokal +X zeigt nach Norden (−Z). Das Ende liegt bei z − length/2, nicht bei z + length/2.
  const ost = STUNT_RAMPS.find((r) => r.id === 'stunt-ost')!;
  assert.equal(ost.yaw, Math.PI / 2);
  const atEnd = rampLocalPoint(ost, ost.x, ost.z - 4.5);
  assert.ok(atEnd && atEnd.t > 0.9, 'Punkt am Nordende liegt auf der Rampe');
  assert.ok((getRampHeight(ost.x, ost.z - 4.5) ?? 0) > 2, 'Nordende ist die hohe Sprungkante');
  assert.ok((getRampHeight(ost.x, ost.z + 4.5) ?? 1) < 0.2, 'Südende ist flach');
  // Seitlich versetzte Punkte dürfen nicht als Rampe zählen (früher gespiegelte Zone).
  assert.equal(getRampHeight(ost.x + ost.width / 2 + 0.5, ost.z), null);
  assert.ok(rampLocalPoint(ost, ost.x + 1.5, ost.z - 2) !== null);
});

test('Helikopter-Kollision: Gebäudewände blockieren, Dächer fangen den Heli ab', () => {
  const spec = AIRCRAFT_SPECS.heli;
  const inBox = (x: number, z: number) => x >= 0 && x <= 10 && z >= 0 && z <= 10;
  const env: FlightEnv = {
    groundAt: () => 0,
    waterAt: () => false,
    buildingTopAt: (x, z) => (inBox(x, z) ? 30 : 0),
    timeSec: 0,
  };

  // Seitlicher Flug gegen die Hauswand: Heli bleibt draußen und nimmt Schaden.
  const heli = new HeliPhysics(spec);
  heli.reset(-1.5, 5, 5, Math.PI / 2);
  heli.grounded = false;
  heli.vx = 16;
  heli.vz = 0;
  heli.collective = 0.5;
  let maxX = heli.x;
  for (let i = 0; i < 180; i += 1) {
    heli.step(1 / 60, { ...IDLE_FLIGHT, forward: 1, altitudeHold: true }, { ...env, timeSec: i / 60 });
    maxX = Math.max(maxX, heli.x);
  }
  assert.ok(maxX < 0.5, `Heli fliegt nicht durch die Wand (max x=${maxX.toFixed(2)})`);
  assert.ok(heli.health < spec.maxHealth, 'Wandtreffer kostet Leben');

  // Über dem Dach schweben und sinken: Heli wird auf Dachhöhe abgefangen.
  const above = new HeliPhysics(spec);
  above.reset(5, 40, 5, 0);
  above.grounded = false;
  above.collective = 0.4;
  for (let i = 0; i < 360; i += 1) {
    above.step(1 / 60, { ...IDLE_FLIGHT, down: 1 }, { ...env, timeSec: i / 60 });
  }
  assert.ok(above.y >= 30.8, `Heli sinkt nicht ins Gebäude (y=${above.y.toFixed(2)})`);
});

test('Hindernis-Höhen: Gebäude liefern Oberkante, freie Fläche 0', () => {
  // Irgendein Stadtblock mit Gebäude: dessen Oberkante muss erkannt werden.
  let b = undefined as ReturnType<typeof getBlockPlan>['buildings'][number] | undefined;
  for (let bx = 0; bx < 20 && !b; bx += 1) {
    for (let bz = 0; bz < 20 && !b; bz += 1) {
      const plan = getBlockPlan(bx, bz);
      if (plan.buildings.length > 0) b = plan.buildings[0];
    }
  }
  assert.ok(b, 'mindestens ein Stadtblock hat ein Gebäude');
  const top = cityObstacleTopAt(b!.x, b!.z);
  assert.ok(top > 0 && top >= b!.h, `Gebäudehöhe plausibel (${top})`);
  // Land-Gebäude (Hofladen) ist ebenfalls erfasst.
  assert.ok(cityObstacleTopAt(-992, -692) >= 7.4, 'Hofladen als Hindernis');
  // Weit außerhalb der Welt ist frei.
  assert.equal(cityObstacleTopAt(5000, 5000), 0);
  assert.equal(cityObstacleTopAt(-5000, -5000), 0);
});
