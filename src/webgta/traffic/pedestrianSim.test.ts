import assert from 'node:assert/strict';
import test from 'node:test';
import { PedestrianSim } from './pedestrianSim';
import { TRAFFIC_PRESETS, type TrafficPresetConfig } from './trafficTypes';

const SPAWN_CFG: TrafficPresetConfig = {
  ...TRAFFIC_PRESETS.low,
  maxPeds: 8,
  pedSpawnMin: 0,
  pedSpawnMax: 5000,
  pedDespawn: 10000,
};

function spawnSomePed(): { sim: PedestrianSim; idx: number; x: number; z: number } {
  const sim = new PedestrianSim(7);
  for (let i = 0; i < 40; i += 1) sim.update(0.05, 0, 0, SPAWN_CFG, [], null, null);
  const idx = sim.peds.findIndex((p) => p.active);
  assert.ok(idx >= 0, 'kein Fußgänger gespawnt');
  const ped = sim.peds[idx]!;
  return { sim, idx, x: ped.x, z: ped.z };
}

function stopSpawning(sim: PedestrianSim, x: number, z: number): void {
  // Limit auf aktuelle Anzahl setzen: es wird nicht mehr nachgespawnt, aber auch niemand entfernt.
  sim.setLimit(sim.activePeds, x, z);
}

test('Tödlich getroffener Fußgänger steht nicht mit 0 HP wieder auf', () => {
  const { sim, idx, x, z } = spawnSomePed();
  stopSpawning(sim, x, z);
  const ped = sim.peds[idx]!;
  const originalId = ped.id;
  sim.damagePedestrian(ped, 200, 1, 0, 'test');
  assert.equal(ped.state, 'down');
  assert.equal(ped.health, 0);
  // Über die Liegezeit hinaus simulieren.
  for (let i = 0; i < 400; i += 1) sim.update(0.05, x, z, SPAWN_CFG, [], null, null);
  const samePed = ped.active && ped.id === originalId;
  assert.equal(samePed, false, 'toter Fußgänger wurde wieder aktiv');
});

test('Leicht getroffener Fußgänger steht nach der Liegezeit wieder auf', () => {
  const { sim, idx, x, z } = spawnSomePed();
  stopSpawning(sim, x, z);
  const ped = sim.peds[idx]!;
  sim.damagePedestrian(ped, 20, 1, 0, 'test');
  assert.equal(ped.state, 'down');
  assert.ok(ped.health > 0);
  for (let i = 0; i < 400; i += 1) sim.update(0.05, x, z, SPAWN_CFG, [], null, null);
  assert.equal(ped.active, true, 'lebender Fußgänger ist verschwunden');
  assert.notEqual(ped.state, 'down', 'lebender Fußgänger bleibt liegen');
});
