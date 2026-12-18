import assert from 'node:assert/strict';
import test from 'node:test';
import { getRoadGraph } from '../world/roadGraph';
import {
  formatDistance,
  formatEta,
  getNextInstruction,
  nearestRoadSnap,
  planRoute,
} from './routePlan';

test('Route über das Straßennetz: A* liefert echte Straßenroute, keine Luftlinie', () => {
  const graph = getRoadGraph();
  const from = { x: -160, z: -80 };
  const to = { x: 280, z: 320 };
  const route = planRoute(from, to, graph);
  const straight = Math.hypot(to.x - from.x, to.z - from.z);

  assert.ok(route.points.length >= 3, 'Route hat Zwischenpunkte auf Straßen');
  assert.ok(route.distanceM >= straight - 0.5, 'Straßenlänge ist mindestens die Luftlinie');
  assert.ok(route.distanceM > straight, 'Route verläuft nicht nur gerade');
  // Start und Ziel liegen an den Enden der Route.
  const first = route.points[0]!;
  const last = route.points[route.points.length - 1]!;
  assert.ok(Math.hypot(first.x - from.x, first.z - from.z) < 0.01);
  assert.ok(Math.hypot(last.x - to.x, last.z - to.z) < 0.01);
  // Jeder Zwischenpunkt (außer Start/Ziel) liegt auf einer Straße (Kreuzung oder Straßenpunkt).
  for (let i = 1; i < route.points.length - 1; i += 1) {
    const p = route.points[i]!;
    const snap = nearestRoadSnap(graph, p.x, p.z);
    assert.ok(snap && snap.dist < 0.6, `Punkt ${i} (${p.x}, ${p.z}) liegt nicht auf einer Straße`);
  }
  // Fahrtzeit positiv und plausibel (nicht schneller als 34 m/s).
  assert.ok(route.durationSec > route.distanceM / 34);
  assert.ok(route.durationSec < route.distanceM / 3);
  assert.ok(route.walkSec > route.durationSec, 'Gehzeit ist länger als Fahrtzeit');
  // Einzelne Abschnitte sind achsparallel (Straßenraster).
  for (let i = 1; i < route.points.length - 1; i += 1) {
    const a = route.points[i]!;
    const b = route.points[i + 1]!;
    const dx = Math.abs(a.x - b.x);
    const dz = Math.abs(a.z - b.z);
    assert.ok(dx < 0.6 || dz < 0.6, `Abschnitt ${i} folgt keiner Straße`);
  }
});

test('Route auf derselben Straße bleibt auf der Straße und wiederholt sich nicht', () => {
  const graph = getRoadGraph();
  const route = planRoute({ x: -120, z: 320 }, { x: 200, z: 320 }, graph);
  assert.ok(route.distanceM >= 319 && route.distanceM <= 330, `Länge ${route.distanceM}`);
  assert.ok(route.points.every((p) => Math.abs(p.z - 320) < 0.6));
});

test('Kurze Strecke und identischer Punkt liefern gültige Routen', () => {
  const graph = getRoadGraph();
  const same = planRoute({ x: 0, z: 0 }, { x: 0, z: 0 }, graph);
  assert.equal(same.distanceM, 0);
  assert.equal(same.durationSec, 0);
  const near = planRoute({ x: 0, z: 0 }, { x: 0, z: 10 }, graph);
  assert.ok(near.distanceM >= 9.5 && near.distanceM <= 11);
});

test('Nächste Abbiegung: links, rechts, geradeaus und Ziel', () => {
  // heading 0 = +z; +x liegt links.
  const left = getNextInstruction([{ x: 0, z: 0 }, { x: 20, z: 0 }], 0, 0, 0);
  assert.equal(left.direction, 'links');
  assert.equal(left.text, 'dann links');
  const right = getNextInstruction([{ x: 0, z: 0 }, { x: -20, z: 0 }], 0, 0, 0);
  assert.equal(right.direction, 'rechts');
  assert.equal(right.text, 'dann rechts');
  const straight = getNextInstruction([{ x: 0, z: 0 }, { x: 0, z: 30 }], 0, 0, 0);
  assert.equal(straight.direction, 'geradeaus');
  const arrived = getNextInstruction([{ x: 1, z: 2 }], 0, 0, 0);
  assert.equal(arrived.direction, 'ziel');
  assert.equal(arrived.text, 'Ziel erreicht');
});

test('Entfernung und Fahrtzeit werden lesbar formatiert', () => {
  assert.equal(formatDistance(0), '0 m');
  assert.equal(formatDistance(319.6), '320 m');
  assert.equal(formatDistance(1234), '1,2 km');
  assert.equal(formatEta(10), '~10 s');
  assert.equal(formatEta(42), '~40 s');
  assert.equal(formatEta(130), '~2 min');
  assert.equal(formatEta(Number.NaN), '~5 s');
});
