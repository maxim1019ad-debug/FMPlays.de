import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  CHUNKS_PER_SIDE,
  CHUNK_SIZE,
  DISTRICTS,
  DISTRICT_IDS,
  GRID_COORDS,
  POIS,
  ROADS,
  STUNT_RAMPS,
  WATERLINE_Z,
  WORLD_SIZE,
  chunkBounds,
  chunkIndexFromCoord,
  districtAt,
  getBlockPlansInChunk,
  getGroundHeight,
  getMarkingsInChunk,
  getRampHeight,
  getRoadRectsInChunk,
  roadWidthAt,
} from './cityPlan';
import { ColliderWorld } from './colliders';
import { getMinimapData } from './minimapData';
import { DestructiblePropSystem, PropLibrary } from './props';
import { SIGNAL_TIMING, getOutgoingLanes, getRoadGraph, getSignalGroupColor, getSignalPhase } from './roadGraph';
import { ChunkStreamer } from './streamer';
import { AssetLibrary } from './assets';

test('Stadtplan: 1600 m, 9 Distrikte (4 alt + 3 neu + Industriegebiet + Land), Raster und Ringautobahn', () => {
  assert.equal(WORLD_SIZE, 1600);
  assert.equal(CHUNK_SIZE * CHUNKS_PER_SIDE, 1600);
  assert.equal(DISTRICT_IDS.length, 9);
  assert.notEqual(DISTRICTS.downtown.mapFill, DISTRICTS.beach.mapFill);
  assert.equal(districtAt(-100, -100), 'downtown');
  assert.equal(districtAt(100, -100), 'residential');
  assert.equal(districtAt(-100, 100), 'industrial');
  assert.equal(districtAt(100, 100), 'beach');
  // Neue Stadtteile im Außenband: Nord = Altstadt, West = Lindenpark, Ost = Neon Strip.
  assert.equal(districtAt(0, -700), 'altstadt');
  assert.equal(districtAt(-700, 0), 'wohnpark');
  assert.equal(districtAt(700, -100), 'neonstrip');
  // Landregion westlich der Stadt.
  assert.equal(districtAt(-1100, -500), 'land');
  assert.equal(districtAt(-1000, 600), 'land');
  assert.equal(roadWidthAt(640), 8);
  assert.equal(roadWidthAt(-720), 8);
  // Ringautobahn (20 m) und Hauptstraßen (14 m) / Seitenstraßen (8 m)
  assert.equal(roadWidthAt(560), 20);
  assert.equal(roadWidthAt(0), 14);
  assert.equal(roadWidthAt(80), 8);
  assert.equal(roadWidthAt(40), 0);
  const rings = ROADS.filter((r) => r.kind === 'ring');
  assert.equal(rings.length, 4);
  assert.ok(ROADS.every((r) => r.halfWidth === r.width / 2));
});

test('Stadtplan: Blöcke sind deterministisch, Gebäude stehen im Grundstück und nicht in Rampen', () => {
  for (let cx = 0; cx < 10; cx += 1) {
    for (let cz = 0; cz < 10; cz += 1) {
      const a = getBlockPlansInChunk(cx, cz);
      const b = getBlockPlansInChunk(cx, cz);
      assert.equal(a.length, 4);
      assert.deepEqual(
        a.map((p) => p.buildings.map((x) => `${x.key}@${x.x.toFixed(2)},${x.z.toFixed(2)}`)),
        b.map((p) => p.buildings.map((x) => `${x.key}@${x.x.toFixed(2)},${x.z.toFixed(2)}`)),
      );
      for (const plan of a) {
        // Blöcke überlappen den Chunk, in dem sie liegen.
        const bounds = chunkBounds(cx, cz);
        assert.ok(plan.bounds.x1 > bounds.x0 && plan.bounds.x0 < bounds.x1);
        for (const building of plan.buildings) {
          assert.ok(building.x - building.w / 2 >= plan.bounds.x0 - 0.01);
          assert.ok(building.x + building.w / 2 <= plan.bounds.x1 + 0.01);
          assert.ok(building.z - building.d / 2 >= plan.bounds.z0 - 0.01);
          assert.ok(building.z + building.d / 2 <= plan.bounds.z1 + 0.01);
          assert.ok(building.h > 0 && building.w > 0 && building.d > 0);
          for (const ramp of plan.ramps) {
            const overlapX = Math.abs(building.x - ramp.x) < building.w / 2 + ramp.length / 2;
            const overlapZ = Math.abs(building.z - ramp.z) < building.d / 2 + ramp.width / 2;
            assert.equal(overlapX && overlapZ, false, 'Gebäude darf nicht in einer Rampe stehen');
          }
        }
      }
    }
  }
  // Landmarken aus dem Inhalte-Plan stehen auf ihren Blöcken
  const names = new Set<string>();
  for (let bx = 0; bx < 20; bx += 1) {
    for (let bz = 0; bz < 20; bz += 1) {
      const plan = getBlockPlansInChunk(Math.floor(bx / 2), Math.floor(bz / 2)).find((p) => p.bx === bx && p.bz === bz);
      for (const b of plan?.buildings ?? []) if (b.name) names.add(b.name);
    }
  }
  for (const landmark of ['Neon Medical Center', 'Revier 1 – Neon Heights', 'Grand Lagoon Hotel', 'Rettungswache Lagune']) {
    assert.ok(names.has(landmark), `Landmarke ${landmark} fehlt`);
  }
});

test('Stadtplan: Straßenflächen und Markierungen je Chunk', () => {
  const rects = getRoadRectsInChunk(5, 5);
  assert.ok(rects.length >= 2);
  const bounds = chunkBounds(5, 5);
  for (const r of rects) {
    assert.ok(r.x0 >= bounds.x0 - 0.01 && r.x1 <= bounds.x1 + 0.01);
    assert.ok(r.z0 >= bounds.z0 - 0.01 && r.z1 <= bounds.z1 + 0.01);
  }
  const marks = getMarkingsInChunk(5, 5);
  assert.ok(marks.length > 20, 'Chunk an der Innenstadt braucht Linien, Haltelinien und Zebrastreifen');
  for (const m of marks) {
    assert.ok(m.sx > 0 && m.sz > 0);
    assert.ok(m.x >= bounds.x0 - 1 && m.x <= bounds.x1 + 1);
    assert.ok(m.z >= bounds.z0 - 1 && m.z <= bounds.z1 + 1);
  }
  // Jeder Chunk mit Kreuzung im Inneren hat Markierungen
  let withMarks = 0;
  for (let cx = 0; cx < 10; cx += 1) {
    for (let cz = 0; cz < 10; cz += 1) {
      if (getMarkingsInChunk(cx, cz).length > 0) withMarks += 1;
    }
  }
  assert.ok(withMarks >= 60);
});

test('Straßengraph: Knoten, Kanten, Spuren mit Waypoints, Haltelinien und Ampeln', () => {
  const graph = getRoadGraph();
  assert.ok(graph.nodes.length > GRID_COORDS.length * GRID_COORDS.length, 'Knoten inkl. Außenband');
  assert.ok(graph.nodeById.has('n_640_-400'), 'Kreuzung im neuen Stadtteil');
  assert.ok(graph.edges.length > 300);
  // Jede Kante hat Spuren in beide Richtungen mit 3 Waypoints
  for (const edge of graph.edges) {
    assert.ok(edge.lanesForward.length >= 1 && edge.lanesBackward.length >= 1);
    assert.equal(edge.lanesForward.length, edge.lanesBackward.length);
    for (const lane of edge.lanes) {
      assert.equal(lane.waypoints.length, 3);
      // Waypoints laufen in Fahrtrichtung und unterscheiden sich
      const start = lane.waypoints[0]!;
      const end = lane.waypoints[2]!;
      const isRural = edge.kind === 'rural' || edge.kind === 'track';
      if (!isRural) {
        assert.ok(Math.hypot(end.x - start.x, end.z - start.z) > 30);
        assert.equal(lane.signalGroup, edge.axis === 'x' ? 'ew' : 'ns');
        if (edge.kind !== 'collector') assert.ok(lane.stopLine !== null, 'Haltelinie an ampelgeregelter Kreuzung');
      }
      // Spuren derselben Richtung liegen seitlich versetzt
    }
    const offsets = edge.lanesForward.map((l) => l.lateralOffset);
    if (offsets.length === 2) assert.notEqual(offsets[0], offsets[1]);
    // Rings und Hauptstraßen haben 2 Spuren je Richtung, Seitenstraßen und Landwege 1
    assert.equal(edge.lanesForward.length, edge.kind === 'collector' || edge.kind === 'rural' || edge.kind === 'track' ? 1 : 2);
  }
  // Knoten mit Ampel haben Signalgruppen, Seitenstraße × Seitenstraße nicht
  const nodeSignal = graph.nodeById.get('n_0_0')!;
  assert.equal(nodeSignal.signalized, true);
  const minor = graph.nodeById.get('n_-400_-400')!;
  assert.equal(minor.signalized, false);
  assert.equal(getSignalPhase(minor, 3).phase, 'none');
  // Ampeln: NS grün → gelb → rot, EW komplementär
  const base = SIGNAL_TIMING.cycle - nodeSignal.offset;
  assert.equal(getSignalPhase(nodeSignal, base + 1).ns, 'green');
  assert.equal(getSignalPhase(nodeSignal, base + 1).ew, 'red');
  assert.equal(getSignalPhase(nodeSignal, base + SIGNAL_TIMING.green + 0.5).ns, 'yellow');
  assert.equal(getSignalPhase(nodeSignal, base + SIGNAL_TIMING.green + SIGNAL_TIMING.yellow + 0.5).ew, 'green');
  assert.equal(getSignalGroupColor(nodeSignal, 'ew', base + SIGNAL_TIMING.cycle - 0.5), 'yellow');
  // Alle 20 s wiederholt sich der Zustand
  assert.deepEqual(getSignalPhase(nodeSignal, base + 2), getSignalPhase(nodeSignal, base + 2 + SIGNAL_TIMING.cycle));
  // Ausgehende Spuren: geradeaus wird bevorzugt
  const edge = graph.edgeById.get('arterial-z-0:7')!; // Neon Bay Boulevard Richtung Süden/Süden (0,0) → (0,80)
  const lane = edge.lanesForward[0]!;
  const out = getOutgoingLanes(edge.to, lane.dir, graph);
  assert.ok(out.length > 0);
  assert.equal(out[0]!.dir.z, 1);
  assert.equal(out[0]!.edgeId.startsWith('arterial-z-0'), true);
});

test('Kollisionswelt: Kästen abfragen, deaktivieren, Eigentümer entladen, Kreis auflösen', () => {
  const world = new ColliderWorld(32);
  const id = world.add({ minX: -2, maxX: 2, minY: 0, maxY: 10, minZ: -2, maxZ: 2 }, 'building', 'chunkA');
  world.add({ minX: 20, maxX: 22, minY: 0, maxY: 1, minZ: 20, maxZ: 22 }, 'curb', 'chunkB');
  assert.equal(world.size, 2);
  assert.equal(world.queryPoint(0, 1, 0)?.id, id);
  assert.equal(world.queryPoint(5, 1, 0), null);
  assert.equal(world.queryCircle(2.5, 0, 1).length, 1);
  assert.equal(world.queryAABB(-100, -100, 100, 100, 'curb').length, 1);
  // Kreis wird aus dem Kasten geschoben
  const resolved = world.resolveCircle(2.2, 0, 0.5);
  assert.ok(resolved.x >= 2.5 - 1e-6);
  assert.equal(resolved.hits.length, 1);
  // Deaktivieren
  world.setActive(id, false);
  assert.equal(world.queryPoint(0, 1, 0), null);
  world.setActive(id, true);
  assert.equal(world.queryPoint(0, 1, 0)?.id, id);
  // Entladen nach Eigentümer
  assert.equal(world.removeByOwner('chunkA'), 1);
  assert.equal(world.size, 1);
  assert.equal(world.queryPoint(0, 1, 0), null);
});

test('Chunk-Streamer: lädt im Radius, entlädt außerhalb und ruft dispose()', () => {
  const built: string[] = [];
  const disposed: string[] = [];
  const streamer = new ChunkStreamer<{ key: string }>({
    build: (cx, cz) => {
      const key = `${cx},${cz}`;
      built.push(key);
      return { key };
    },
    dispose: (chunk) => disposed.push(chunk.key),
  });
  streamer.update(0, 0, 1, 9, 999);
  // Volles 3×3-Quadrat inklusive der vier diagonalen Chunks (wichtig für Low).
  assert.equal(streamer.loadedCount, 9);
  for (const dx of [-1, 0, 1]) {
    for (const dz of [-1, 0, 1]) assert.equal(streamer.has(5 + dx, 5 + dz), true, `Chunk ${5 + dx},${5 + dz} fehlt`);
  }
  // Fokus weit nach Osten schieben → alte Chunks werden entladen
  streamer.update(700, -700, 1, 9, 999);
  assert.equal(streamer.loadedCount, 4); // 2×2-Ecke oben rechts (reduziert durch Weltrand)
  assert.equal(streamer.has(9, 0), true);
  assert.equal(streamer.has(5, 5), false);
  assert.equal(disposed.length, 9);
  // Budget: nur ein Chunk pro Aufruf
  built.length = 0;
  streamer.update(0, 0, 1, 9, 1);
  assert.equal(built.length, 1);
  streamer.disposeAll();
  assert.equal(streamer.loadedCount, 0);
  assert.equal(disposed.length > 0, true);
});

test('Minimap-Daten: Straßen, Distrikt-Farben und wichtige Orte', () => {
  const data = getMinimapData();
  assert.equal(data.districts.length, 9);
  assert.ok(data.roads.length >= 30);
  assert.ok(data.roads.every((r) => r.width > 0 && r.color.startsWith('#')));
  assert.equal(data.world.size, 1600);
  assert.ok(data.pois.length >= 8);
  assert.ok(data.pois.every((p) => p.name.length > 2 && data.colors.poi[p.kind]));
  assert.equal(data.districtAt(-1, -1).id, 'downtown');
  assert.equal(data.districtAt(300, 300).id, 'beach');
  const nearest = data.nearestPoi(280, 285, 30);
  assert.equal(nearest?.id, 'grand-lagoon-hotel');
  assert.equal(data.nearestPoi(-700, -700, 30), null);
  assert.equal(POIS.length, data.pois.length);
});

test('Bodenhöhe: Straße 0, Gehweg 0.16, Strand fällt ab, Rampe steigt', () => {
  assert.equal(getGroundHeight(0, 300), 0); // Neon Bay Boulevard
  assert.equal(getGroundHeight(20, 20), 0.16); // Blockplattform
  assert.ok(getGroundHeight(300, 700) < 0.05); // Sandstrand
  assert.ok(getGroundHeight(300, 760) < -0.3); // Wasser
  const ramp = STUNT_RAMPS[0]!;
  assert.ok((getRampHeight(ramp.x, ramp.z) ?? 0) > 1);
  assert.ok(getGroundHeight(ramp.x, ramp.z) > 1);
  assert.equal(getRampHeight(-700, -700), null);
});

test('Ampel-Chunk-Besitz: jede signalisierte Kreuzung gehört genau einem Chunk', () => {
  const seen = new Set<string>();
  for (let cx = 0; cx < 10; cx += 1) {
    for (let cz = 0; cz < 10; cz += 1) {
      for (const gx of GRID_COORDS) {
        if (chunkIndexFromCoord(gx) !== cx) continue;
        for (const gz of GRID_COORDS) {
          if (chunkIndexFromCoord(gz) !== cz) continue;
          const key = `${gx},${gz}`;
          assert.equal(seen.has(key), false);
          seen.add(key);
        }
      }
    }
  }
  assert.equal(seen.size, GRID_COORDS.length * GRID_COORDS.length);
});

test('Zerstörbare Props: Rammstoß lässt Laterne umfallen, Kollider wechselt, Zustand bleibt stabil', () => {
  const colliders = new ColliderWorld(32);
  const assets = new AssetLibrary(); // keine GLBs geladen → prozedurale Fallbacks
  const library = new PropLibrary(assets);
  const system = new DestructiblePropSystem(colliders, library);
  const visual = library.visuals.get('lamp')!;
  assert.ok(visual.geometry.getAttribute('position').count > 0);
  const mesh = new THREE.InstancedMesh(visual.geometry, visual.material, 1);
  mesh.setMatrixAt(0, new THREE.Matrix4());
  const prop = system.addStanding('lamp', 10, 20, 0, 0.16, 'chunkX', mesh, 0);
  assert.equal(system.stats().standing, 1);
  assert.equal(colliders.queryPoint(10, 2, 20)?.kind, 'prop');

  // Zu schwacher Stoß ändert nichts
  assert.equal(system.hit(prop.id, 1, 0, 0.1), false);
  assert.equal(prop.state, 'standing');

  // Rammstoß aus dem queryCircle-Umfeld
  assert.equal(system.hitAt(9, 20, 2, 1, 0, 8), 1);
  assert.equal(prop.state, 'falling');
  assert.equal(colliders.queryPoint(10, 2, 20), null, 'stehender Kollider ist deaktiviert');
  assert.equal(system.hit(prop.id, 1, 0, 8), false, 'fallendes Prop reagiert nicht doppelt');

  for (let i = 0; i < 400; i += 1) system.update(1 / 60);
  assert.equal(prop.state, 'fallen');
  assert.ok(prop.theta > 1.3);
  // Liegender Kollider existiert und blockiert tief, aber nicht hoch
  assert.ok(prop.fallenColliderId);
  assert.ok(colliders.queryPoint(10 + 4, 0.3, 20)?.kind === 'prop');
  assert.equal(colliders.queryPoint(10 + 4, 3, 20), null);
  // Mesh liegt (Position bleibt an der Basis, Rotation gekippt)
  assert.ok(prop.mesh);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(prop.mesh!.quaternion);
  assert.ok(up.x > 0.85, 'Laterne liegt in Stoßrichtung (+X)');

  // Chunk entladen räumt Props und Kollider auf
  system.removeByOwner('chunkX');
  colliders.removeByOwner('chunkX');
  assert.equal(system.propCount, 0);
  assert.equal(colliders.size, 0);
  system.dispose();
  library.dispose();
  assert.equal(WATERLINE_Z, 720);
});

test('Terrain: neuer Stadtteil im Außenband liegt auf Gehwegniveau, alter Südrand bleibt flach', () => {
  assert.equal(getGroundHeight(-700, -700), 0.16);
  assert.equal(districtAt(-700, -700), 'altstadt');
  assert.equal(getGroundHeight(-700, 600), 0.02);
  assert.equal(districtAt(-700, 600), 'industrial');
  assert.equal(getGroundHeight(680, -440), 0.16);
});
