import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STREET_ACTORS,
  STREET_CLUSTERS,
  STREET_LIFE_PRESETS,
  actorActiveAt,
  buildAmbientGuests,
  routineParam,
  sampleRoute,
} from './streetLifeData.ts';

test('Straßenleben-Daten: Cluster und Figuren sind vollständig', () => {
  assert.ok(STREET_CLUSTERS.length >= 10);
  const kinds = new Set(STREET_CLUSTERS.map((c) => c.kind));
  assert.ok(kinds.has('market') && kinds.has('cafe') && kinds.has('newspaper'));
  const ids = new Set(STREET_CLUSTERS.map((c) => c.id));
  assert.equal(ids.size, STREET_CLUSTERS.length, 'Cluster-IDs sind eindeutig');

  const actorKinds = new Set(STREET_ACTORS.map((a) => a.kind));
  for (const kind of ['musician', 'newsSeller', 'dogWalker', 'commuter']) {
    assert.ok(actorKinds.has(kind as never), `${kind} fehlt`);
  }
  const actorIds = new Set(STREET_ACTORS.map((a) => a.id));
  assert.equal(actorIds.size, STREET_ACTORS.length, 'Actor-IDs sind eindeutig');
  for (const cluster of STREET_CLUSTERS) {
    assert.ok(Number.isFinite(cluster.x) && Number.isFinite(cluster.z));
    assert.ok(Math.abs(cluster.x) <= 800 && Math.abs(cluster.z) <= 800, 'Cluster liegen in der Stadt');
  }
  for (const actor of STREET_ACTORS) {
    assert.ok(Number.isFinite(actor.anchor.x) && Number.isFinite(actor.anchor.z));
    if (actor.kind === 'dogWalker' || actor.kind === 'commuter') {
      assert.ok(actor.route.length >= 2, `${actor.id} braucht eine Route`);
    }
  }
});

test('Aktivitätszeiten gelten auch über Mitternacht', () => {
  const musician = STREET_ACTORS.find((a) => a.id === 'musician-neon')!;
  assert.equal(actorActiveAt(musician, 13), true);
  assert.equal(actorActiveAt(musician, 23.5), true);
  assert.equal(actorActiveAt(musician, 2), false);
  const daySeller = STREET_ACTORS.find((a) => a.id === 'news-altstadt')!;
  assert.equal(actorActiveAt(daySeller, 8), true);
  assert.equal(actorActiveAt(daySeller, 21), false);
  const wrap = { ...daySeller, activeHours: [20, 4] as const };
  assert.equal(actorActiveAt(wrap, 22), true);
  assert.equal(actorActiveAt(wrap, 2), true);
  assert.equal(actorActiveAt(wrap, 12), false);
});

test('Routenpunkte und Alltagsrouten sind stetig und bleiben auf der Route', () => {
  const route = [
    { x: 0, z: 0 },
    { x: 10, z: 0 },
    { x: 10, z: 10 },
  ];
  const start = sampleRoute(route, 0)!;
  assert.deepEqual([start.x, start.z], [0, 0]);
  const mid = sampleRoute(route, 0.5)!;
  assert.ok(Math.abs(mid.x - 10) < 1e-6 && Math.abs(mid.z - 0) < 1e-6);
  assert.ok(Math.abs(mid.heading - Math.PI / 2) < 1e-6);
  const end = sampleRoute(route, 1)!;
  assert.ok(Math.abs(end.x - 10) < 1e-6 && Math.abs(end.z - 10) < 1e-6);
  assert.equal(sampleRoute([], 0.5), null);

  // Stetigkeit über leichte Parameteränderungen.
  let prev = sampleRoute(route, 0)!;
  for (let i = 1; i <= 100; i += 1) {
    const cur = sampleRoute(route, i / 100)!;
    assert.ok(Math.hypot(cur.x - prev.x, cur.z - prev.z) < 0.6, 'Route springt nicht');
    prev = cur;
  }

  for (const def of STREET_ACTORS) {
    if (def.route.length === 0) continue;
    for (const hour of [7, 12, 17, 21]) {
      const p = routineParam(def, hour);
      assert.ok(p >= 0 && p <= 1, `${def.id}: Parameter 0..1`);
      const sample = sampleRoute(def.route, p)!;
      let minDist = Infinity;
      for (const pt of def.route) minDist = Math.min(minDist, Math.hypot(sample.x - pt.x, sample.z - pt.z));
      assert.ok(minDist < 1e-6 || minDist <= 30, `${def.id}: Figur bleibt in Routennähe`);
    }
  }
});

test('Qualitätsstufen begrenzen Cluster und Figuren (Handy-freundlich)', () => {
  const names = ['low', 'medium', 'high', 'ultra'] as const;
  let prevClusters = 0;
  let prevActors = 0;
  for (const name of names) {
    const p = STREET_LIFE_PRESETS[name];
    assert.ok(p.maxClusters > 0 && p.maxClusters <= STREET_CLUSTERS.length);
    assert.ok(p.maxActors > 0 && p.maxActors <= STREET_ACTORS.length + 2);
    assert.ok(p.maxClusters >= prevClusters && p.maxActors >= prevActors);
    prevClusters = p.maxClusters;
    prevActors = p.maxActors;
  }
  assert.ok(STREET_LIFE_PRESETS.low.maxActors <= 4, 'Low zeigt nur wenige Figuren');
  assert.ok(STREET_LIFE_PRESETS.low.clusterDistance < STREET_LIFE_PRESETS.high.clusterDistance);
  assert.equal(STREET_LIFE_PRESETS.low.detail, false);
});

test('Zusatzgäste in Läden und Gebäuden bleiben im Raum', () => {
  const cafe = buildAmbientGuests('cafe');
  assert.ok(cafe.length >= 2);
  for (const g of cafe) {
    assert.ok(g.fx > -0.85 && g.fx < 0.85);
    assert.ok(g.fz > -0.55 && g.fz < 0.75);
    assert.ok(g.scale >= 0.85 && g.scale <= 1.05);
  }
  assert.equal(buildAmbientGuests('unbekannterRaum').length, 0);
  assert.deepEqual(buildAmbientGuests('shop247'), buildAmbientGuests('shop247'), 'deterministisch');
});
