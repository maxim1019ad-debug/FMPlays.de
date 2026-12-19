import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import { getRoadGraph } from '../world/roadGraph';
import { findNodeRoute, getPoliceConfig, pickLaneSpawn, steeringToTarget, wrapAngle } from './policeAI';
import { WantedSystem, WANTED_COOLDOWN_SECONDS, starsForHeat } from './wanted';

test('Sterne folgen den Hitze-Schwellen', () => {
  assert.equal(starsForHeat(0), 0);
  assert.equal(starsForHeat(9.9), 0);
  assert.equal(starsForHeat(10), 1);
  assert.equal(starsForHeat(25), 2);
  assert.equal(starsForHeat(49.9), 2);
  assert.equal(starsForHeat(50), 3);
  assert.equal(starsForHeat(77.9), 3);
  assert.equal(starsForHeat(78), 4);
  assert.equal(starsForHeat(95.9), 4);
  assert.equal(starsForHeat(96), 5);
  assert.equal(starsForHeat(100), 5);
});

test('Fahndung: Hitze steigt, kühlt nur ohne Sicht und nach Ruhezeit', () => {
  const bus = new EventBus<WebGtaEvents>();
  const events: Array<{ level: number; heat: number; inPursuit: boolean }> = [];
  bus.on('onWantedChange', (event) => events.push({ level: event.level, heat: event.heat, inPursuit: event.inPursuit }));
  const wanted = new WantedSystem(bus);

  wanted.addHeat(30, 'Test');
  assert.equal(wanted.level, 2);
  assert.equal(wanted.inPursuit, true);
  assert.equal(wanted.getState().heat, 30);
  assert.ok(wanted.getState().cooldownAt >= WANTED_COOLDOWN_SECONDS);
  assert.ok(events.length >= 1);
  assert.equal(events[events.length - 1]!.level, 2);

  // Innerhalb der Ruhezeit passiert nichts.
  wanted.update(2, false);
  assert.equal(wanted.heat, 30);

  // In Sicht kühlt nichts ab, auch nach Ablauf der Ruhezeit.
  for (let i = 0; i < 100; i += 1) wanted.update(0.1, true);
  assert.equal(wanted.heat, 30);

  // Ohne Sicht und nach Ruhezeit sinkt die Hitze langsam.
  for (let i = 0; i < (WANTED_COOLDOWN_SECONDS + 4) * 10; i += 1) wanted.update(0.1, false);
  assert.ok(wanted.heat < 30);
  assert.ok(wanted.heat > 0);
});

test('Fahndung: Reset und Save-Adapter', () => {
  const bus = new EventBus<WebGtaEvents>();
  const wanted = new WantedSystem(bus);
  wanted.addHeat(98, 'Schwer');
  assert.equal(wanted.level, 5);
  const saved = wanted.adapter.save();
  assert.ok(saved.heat === 98);

  wanted.reset('Verhaftet');
  assert.equal(wanted.heat, 0);
  assert.equal(wanted.level, 0);
  assert.equal(wanted.inPursuit, false);
  const last = wanted.getState();
  assert.deepEqual(last, { heat: 0, cooldownAt: 0 });

  wanted.adapter.load(saved);
  assert.equal(wanted.level, 5);
  assert.equal(wanted.getSaveData().heat, 98);
});

test('Fahndung: addHeat deckelt bei 100', () => {
  const wanted = new WantedSystem();
  wanted.addHeat(150, 'Test');
  assert.equal(wanted.heat, 100);
  assert.equal(wanted.level, 5);
});

test('Fahndung: neues Verbrechen bei 100 Hitze setzt die Ruhezeit neu', () => {
  const wanted = new WantedSystem();
  wanted.addHeat(100, 'Voll');
  wanted.update(5, false);
  assert.equal(wanted.heat, 100);
  wanted.addHeat(5, 'Nochmal');
  assert.ok(Math.abs(wanted.cooldownAt - (wanted.time + WANTED_COOLDOWN_SECONDS)) < 1e-6);
  wanted.update(2, false);
  assert.equal(wanted.heat, 100);
});

test('Fahndung: bei Hitze 0 wird die Ruhezeit zurueckgesetzt', () => {
  const wanted = new WantedSystem();
  wanted.addHeat(10, 'Leicht');
  for (let i = 0; i < 200; i += 1) wanted.update(0.1, false);
  assert.equal(wanted.heat, 0);
  assert.equal(wanted.level, 0);
  assert.equal(wanted.cooldownAt, 0);
});

test('Polizei-Konfiguration: Low hat weniger Einheiten', () => {
  const low = getPoliceConfig('low');
  const high = getPoliceConfig('high');
  assert.equal(low.carsByLevel.length, 6);
  assert.ok(low.carsByLevel[5]! < high.carsByLevel[5]!);
  assert.ok(low.officersByLevel[5]! < high.officersByLevel[5]!);
  assert.ok(low.thinkInterval > high.thinkInterval);
  assert.equal(low.simple, true);
  assert.equal(high.simple, false);
});

test('Straßengraph: Route und Spawnpunkt', () => {
  const graph = getRoadGraph();
  assert.ok(graph.nodes.length > 1);
  const from = graph.nodes[0]!;
  const to = graph.nodes[graph.nodes.length - 1]!;
  const route = findNodeRoute(graph, from.id, to.id);
  assert.ok(route.length >= 2);
  assert.equal(route[0], from.id);
  assert.equal(route[route.length - 1], to.id);
  assert.deepEqual(findNodeRoute(graph, from.id, from.id), [from.id]);

  const spawn = pickLaneSpawn(graph, 0, 0, 40, 90, () => 0.5);
  assert.ok(spawn);
  const dist = Math.hypot(spawn!.x, spawn!.z);
  assert.ok(dist >= 40 - 10 && dist <= 90 + 10, `Abstand ${dist}`);
});

test('Lenkhilfe und Winkel-Faltung', () => {
  assert.ok(Math.abs(wrapAngle(3 * Math.PI) - Math.PI) < 1e-9);
  assert.equal(wrapAngle(Number.POSITIVE_INFINITY), 0);
  assert.equal(wrapAngle(Number.NaN), 0);
  // Ziel direkt voraus (+Z) → kein Lenkausschlag.
  const straight = steeringToTarget(0, 0, 0, 0, 10);
  assert.ok(Math.abs(straight.steer) < 1e-9);
  // Ziel rechts (+X bei heading 0? rechts = -X): Ziel bei -X → positiver Lenkwinkel.
  const right = steeringToTarget(0, 0, 0, -10, 0);
  assert.ok(right.steer > 0);
});
