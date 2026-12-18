import assert from 'node:assert/strict';
import test from 'node:test';
import { forwardDistance, nearestRouteS, routePoint } from './trainRoute.ts';
import { TRAIN_DWELL_SEC, TrainSim } from './trainSim.ts';
import { createTrainRoute } from './trainRoute.ts';

test('U-Bahn-Strecke: geschlossener Rundkurs mit 4 Stationen auf der Spline', () => {
  const route = createTrainRoute();
  assert.equal(route.stations.length, 4);
  // Länge: 4 Geraden + 2πr (Rechteck mit abgerundeten Ecken, ±600 m, r = 60).
  assert.ok(Math.abs(route.length - (4 * route.straight + 2 * Math.PI * route.radius)) < 1e-6);
  assert.ok(route.length > 4500 && route.length < 4900, `Länge: ${route.length}`);

  // Spline ist geschlossen und stetig: Ende = Anfang.
  const p0 = routePoint(route, 0);
  const pEnd = routePoint(route, route.length);
  assert.ok(Math.hypot(p0.x - pEnd.x, p0.z - pEnd.z) < 0.01);
  // Negative/überlange s werden modulo geführt.
  const pm = routePoint(route, -10);
  const pp = routePoint(route, route.length - 10);
  assert.ok(Math.hypot(pm.x - pp.x, pm.z - pp.z) < 0.01);

  // Jede Station liegt auf dem Kurs (Norden, Osten, Süden, Westen) und hat ihre Bogenlänge.
  const names = route.stations.map((s) => s.name);
  assert.deepEqual(names, ['Nordbahnhof', 'Ostbahnhof', 'Südbahnhof', 'Westbahnhof']);
  for (const station of route.stations) {
    const p = routePoint(route, station.s);
    assert.ok(Math.hypot(p.x - station.x, p.z - station.z) < 0.6, `${station.name} liegt nicht auf der Schiene`);
    assert.ok(Math.abs(nearestRouteS(route, station.x, station.z) - station.s) < 1);
  }
  assert.equal(forwardDistance(100, 80, 60), 80);
  assert.equal(forwardDistance(100, 80, 20), 40);
});

test('U-Bahn-Simulation: hält an jeder Station, Türen offen, Ein-/Aussteigen nur dort', () => {
  const route = createTrainRoute();
  const sim = new TrainSim(route);
  const first = route.stations[0]!;

  // Startet mit offenen Türen an Station 1 (Spieler kann sofort einsteigen).
  assert.equal(sim.doorsOpen, true);
  assert.equal(sim.speed, 0);
  assert.equal(sim.dwell, TRAIN_DWELL_SEC);
  assert.ok(sim.boardableStation(first.x, first.z), 'Einstieg an Station 0 muss gehen');
  assert.ok(sim.boardableStation(first.x + 8, first.z), 'Einstieg in Bahnsteignähe muss gehen');
  assert.equal(sim.boardableStation(0, 0), null, 'Fern der Station kein Einstieg');
  assert.equal(sim.canExitAtStation(), true);

  // Abfahrt nach Haltezeit: Zug beschleunigt und rollt (s wächst).
  const s0 = sim.s;
  for (let i = 0; i < 60 * (TRAIN_DWELL_SEC + 1); i += 1) sim.update(1 / 60);
  assert.equal(sim.doorsOpen, false);
  assert.ok(sim.speed > 1.5, `Zug fährt nicht an: ${sim.speed}`);
  assert.ok(sim.s !== s0);
  assert.equal(sim.boardableStation(first.x, first.z), null, 'Während der Fahrt kein Einstieg');
  assert.equal(sim.canExitAtStation(), false);

  // Fährt bis zur nächsten Station und hält dort mit offenen Türen.
  let arrived = false;
  let maxSpeed = 0;
  for (let i = 0; i < 60 * 240 && !arrived; i += 1) {
    sim.update(1 / 60);
    maxSpeed = Math.max(maxSpeed, sim.speed);
    if (sim.stationIndex === 1 && sim.doorsOpen && sim.speed === 0) arrived = true;
  }
  assert.equal(arrived, true, 'Zug hat Station 1 nicht erreicht');
  assert.ok(maxSpeed > 12, `Zug zu langsam: ${maxSpeed}`);
  const second = route.stations[1]!;
  assert.ok(sim.boardableStation(second.x, second.z), 'Einstieg an Station 1');
  assert.equal(sim.canExitAtStation(), true);
  const events = sim.takeEvents();
  assert.ok(events.some((e) => e.type === 'arrive' && e.station.id === second.id), 'Ankunftsereignis fehlt');
  assert.ok(events.some((e) => e.type === 'depart' && e.station.id === first.id), 'Abfahrtsereignis fehlt');

  // Rundfahrt: erreicht innerhalb von 8 Minuten alle 4 Stationen und bleibt nie stehen.
  const visited = new Set<number>([sim.stationIndex]);
  for (let i = 0; i < 60 * 480; i += 1) {
    sim.update(1 / 60);
    if (sim.doorsOpen) visited.add(sim.stationIndex);
    // Sanity: begrenzte Geschwindigkeit, kein Sprung.
    assert.ok(sim.speed <= 17.5, `zu schnell: ${sim.speed}`);
  }
  assert.equal(visited.size, 4, `nur ${visited.size} Stationen erreicht`);
});
