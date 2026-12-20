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

const WIDE_CFG: TrafficPresetConfig = {
  ...SPAWN_CFG,
  maxPeds: 110,
};

function run(sim: PedestrianSim, seconds: number, fx: number, fz: number, cfg: TrafficPresetConfig = WIDE_CFG): void {
  const steps = Math.ceil(seconds / 0.05);
  for (let i = 0; i < steps; i += 1) sim.update(0.05, fx, fz, cfg, [], null, null);
}

test('Tagesablauf: mittags viele Leute, nachts weniger und mehr Betrunkene', () => {
  const day = new PedestrianSim(11);
  day.setTimeOfDay(12.5);
  run(day, 12, 0, 0);
  const night = new PedestrianSim(11);
  night.setTimeOfDay(2);
  run(night, 12, 0, 0);
  const dayActive = day.peds.filter((p) => p.active).length;
  const nightActive = night.peds.filter((p) => p.active).length;
  assert.ok(dayActive > 20, `mittags zu wenige: ${dayActive}`);
  assert.ok(nightActive > 0, 'nachts ganz leer');
  assert.ok(nightActive < dayActive, `nachts (${nightActive}) nicht weniger als mittags (${dayActive})`);
  const nightDrunk = night.peds.filter((p) => p.active && p.drunk).length;
  assert.ok(nightDrunk > 0, 'nachts keine Betrunkenen');
  assert.ok(night.effectiveLimit < day.effectiveLimit);
});

test('Gruppen: Paare, Familien mit Kinderwagen, Hund, Jogger und Radfahrer entstehen', () => {
  const sim = new PedestrianSim(23);
  sim.setTimeOfDay(13);
  run(sim, 14, 0, 0);
  const active = sim.peds.filter((p) => p.active);
  const kinds = new Set(active.map((p) => p.kind));
  for (const kind of ['single', 'couple', 'family', 'dog', 'jogger', 'cyclist']) {
    assert.ok(kinds.has(kind as never), `Gruppenart fehlt: ${kind}`);
  }
  assert.ok(active.some((p) => p.hasStroller), 'kein Kinderwagen');
  assert.ok(active.some((p) => p.isChild && p.sizeMul < 1), 'kein Kind mit kleinerer Größe');
  assert.ok(active.some((p) => p.hasDog), 'kein Hund');
  assert.ok(active.some((p) => p.hasBike), 'kein Fahrrad');
  const groups = new Map<number, number>();
  for (const p of active) groups.set(p.groupId, (groups.get(p.groupId) ?? 0) + 1);
  assert.ok([...groups.values()].some((n) => n >= 2), 'keine Mehr-Personen-Gruppe');
});

test('Haus-/Ladenbesuch: Person geht hinein, verschwindet und kommt wieder heraus', () => {
  const { sim, idx, x, z } = spawnSomePed();
  stopSpawning(sim, x, z);
  const ped = sim.peds[idx]!;
  assert.equal(sim.sendToBuilding(ped), true);
  assert.equal(ped.state, 'enter');
  const stateOf = (): string => ped.state;
  let sawInside = false;
  let sawBack = false;
  for (let i = 0; i < 4000; i += 1) {
    sim.update(0.05, x, z, SPAWN_CFG, [], null, null);
    if (stateOf() === 'inside') sawInside = true;
    if (sawInside && stateOf() === 'walk') {
      sawBack = true;
      break;
    }
  }
  assert.equal(sawInside, true, 'Person ist nicht im Haus verschwunden');
  assert.equal(sawBack, true, 'Person ist nicht wieder herausgekommen');
});

test('Reaktionen: Hupe erschreckt, Unfall erzeugt Flucht und Schaulustige mit Handy', () => {
  const { sim, idx, x, z } = spawnSomePed();
  stopSpawning(sim, x, z);
  const ped = sim.peds[idx]!;
  let startled = false;
  for (let attempt = 0; attempt < 8 && !startled; attempt += 1) {
    sim.onHonk(ped.x, ped.z);
    if (ped.state === 'flee') startled = true;
  }
  assert.equal(startled, true, 'Hupe erschreckt Fußgänger nicht');

  // Unfall in der Nähe: Ring von Personen um den Unfallort.
  const sim2 = new PedestrianSim(31);
  sim2.setTimeOfDay(13);
  run(sim2, 8, 0, 0);
  const peds = sim2.peds.filter((p) => p.active).slice(0, 12);
  assert.ok(peds.length >= 6);
  const cx = peds[0]!.x;
  const cz = peds[0]!.z;
  let film = false;
  let gawkOrFlee = false;
  for (let attempt = 0; attempt < 6 && !film; attempt += 1) {
    peds.forEach((p, i) => {
      p.state = 'walk';
      p.pose = 'none';
      p.hasPhone = true;
      p.x = cx + 15 + (i % 4) * 3;
      p.z = cz + 10 + Math.floor(i / 4) * 4;
      p.speed = p.baseSpeed;
    });
    sim2.sceneAccident(cx, cz);
    if (peds.some((p) => p.state === 'gawk' || p.state === 'flee')) gawkOrFlee = true;
    if (peds.some((p) => p.state === 'gawk' && p.pose === 'film')) film = true;
  }
  assert.equal(gawkOrFlee, true, 'keine Reaktion auf Unfall');
  assert.equal(film, true, 'niemand filmt mit dem Handy');
});

test('Reaktionen: Zeuge ruft bei Straftat in Sichtweite die Polizei', () => {
  const sim = new PedestrianSim(41);
  sim.setTimeOfDay(13);
  run(sim, 8, 0, 0);
  const peds = sim.peds.filter((p) => p.active).slice(0, 10);
  assert.ok(peds.length >= 4);
  const cx = peds[0]!.x;
  const cz = peds[0]!.z;
  peds.forEach((p, i) => {
    p.state = 'walk';
    p.pose = 'none';
    p.callingPolice = false;
    p.x = cx + 8 + (i % 5) * 3;
    p.z = cz + 6 + Math.floor(i / 5) * 4;
    p.speed = p.baseSpeed;
  });
  let calls = 0;
  sim.setPoliceCallHandler(() => {
    calls += 1;
  });
  sim.crimeAt(cx, cz);
  assert.ok(calls >= 1, 'kein Zeuge ruft die Polizei');
  assert.ok(peds.some((p) => p.callingPolice && p.pose === 'phone'), 'kein telefonierender Zeuge');
  assert.ok(peds.some((p) => p.state === 'flee'), 'niemand flüchtet');
});

test('Bus-/Bahnfahrgast: läuft zur Haltestelle, wartet und steigt ein', () => {
  const { sim, idx, x, z } = spawnSomePed();
  stopSpawning(sim, x, z);
  const ped = sim.peds[idx]!;
  // Index 0 in TRANSIT_STOPS ist die erste Bushaltestelle.
  assert.equal(sim.sendToTransit(ped, 0), true);
  let waiting = false;
  for (let i = 0; i < 4000; i += 1) {
    sim.update(0.05, ped.x, ped.z, SPAWN_CFG, [], null, null);
    if (ped.waitingForTransit) {
      waiting = true;
      break;
    }
  }
  assert.equal(waiting, true, 'Fahrgast hat die Haltestelle nicht erreicht');
  const boarded = sim.boardAt(ped.x, ped.z, 7);
  assert.equal(boarded, ped.id, 'wartender Fahrgast steigt nicht ein');
  assert.equal(ped.active, false);
});
