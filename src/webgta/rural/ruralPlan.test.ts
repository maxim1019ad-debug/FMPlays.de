import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LAND_MAX_X,
  LAND_MIN_X,
  LAND_MIN_Z,
  RURAL_ANIMALS,
  RURAL_ATTACHMENTS,
  RURAL_BEACH,
  RURAL_BUILDINGS,
  RURAL_CRATES,
  RURAL_FIELDS,
  RURAL_HILL,
  RURAL_LAKE,
  RURAL_LANDMARKS,
  RURAL_NODES,
  RURAL_PED_PATHS,
  RURAL_PIER,
  RURAL_POIS,
  RURAL_SIGNS,
  RURAL_TRAFFIC,
  buildTrafficLoop,
  isInWorldBounds,
  isOnRuralPier,
  isOnRuralRoad,
  isOnRuralWalkway,
  nodePoint,
  ruralBuildingColliders,
  ruralGroundHeight,
  ruralMinimapAreas,
  ruralSurfaceAt,
  ruralTreePositions,
  ruralTreeTotal,
} from './ruralPlan';
import { getRoadGraph } from '../world/roadGraph';
import { getMinimapData } from '../world/minimapData';
import { getGroundHeight, isOnRoad } from '../world/cityPlan';
import { planRoute } from '../nav/routePlan';
import { INTERIORS, INTERIOR_BY_ID, doorExitPosition } from '../gameplay/interiorData';
import { getInteriorNpcsFor } from '../npc/interiorNpcData';
import { COURIER_STOPS } from '../jobs/jobTypes';
import {
  createDefaultSave,
  sanitizeRuralSave,
  sanitizeSave,
  type GameSave,
} from '../save/SaveManager';

const center = { x: 0, z: 0 };

test('Landregion: Straßenanbindung an Stadtgraph, Dorf und Küste', () => {
  const graph = getRoadGraph();
  for (const att of RURAL_ATTACHMENTS) {
    assert.ok(graph.nodeById.has(att.cityNode), `Stadtknoten ${att.cityNode} existiert`);
    assert.ok(graph.nodeById.has(att.ruralNode), `Landknoten ${att.ruralNode} existiert`);
    const edge = graph.edges.find(
      (e) => (e.from === att.cityNode && e.to === att.ruralNode) || (e.from === att.ruralNode && e.to === att.cityNode),
    );
    assert.ok(edge, `Kante ${att.cityNode} ↔ ${att.ruralNode}`);
  }
  // Jeder Landknoten des Netzes ist im Graphen.
  for (const id of Object.keys(RURAL_NODES)) {
    assert.ok(graph.nodeById.has(id), `Landknoten ${id} im Straßengraph`);
  }
  // Routenplanung Stadt → Dorf und Stadt → Küste funktionieren über die Landstraßen.
  const dorf = nodePoint('r2');
  const kueste = nodePoint('j5');
  const routeDorf = planRoute(center, dorf);
  assert.ok(routeDorf.points.length >= 3, 'Route ins Dorf hat Wegpunkte');
  assert.ok(routeDorf.distanceM > 700, 'Route ins Dorf ist lang genug');
  assert.ok(Math.hypot(routeDorf.points.at(-1)!.x - dorf.x, routeDorf.points.at(-1)!.z - dorf.z) < 40, 'Route endet am Dorf');
  const routeKueste = planRoute(center, kueste);
  assert.ok(routeKueste.distanceM > 900, 'Route zur Küste ist lang genug');
  assert.ok(routeKueste.points.some((p) => p.x < -1000), 'Route führt durch die Landregion');
});

test('Landregion: Untergrund, Höhen und Grenzen', () => {
  assert.ok(isInWorldBounds(-1100, -460), 'Dorf liegt in der Welt');
  assert.ok(!isInWorldBounds(-1600, 0), 'westlich außerhalb');
  assert.ok(!isInWorldBounds(0, 900), 'südlich außerhalb');
  // Landstraße ist Asphalt, Hofweg Schotter, Wiese Gras.
  const aufLandstrasse = nodePoint('r1');
  assert.ok(isOnRuralRoad(aufLandstrasse.x, aufLandstrasse.z));
  assert.equal(ruralSurfaceAt(aufLandstrasse.x, aufLandstrasse.z), 'asphalt');
  assert.equal(isOnRoad(aufLandstrasse.x, aufLandstrasse.z), true);
  const hofweg = RURAL_BUILDINGS.find((b) => b.kind === 'barn')!;
  const hofWegNode = nodePoint('f1');
  assert.ok(isOnRuralRoad(hofWegNode.x, hofWegNode.z), 'Hofwegnode liegt auf dem Weg');
  assert.equal(ruralSurfaceAt(hofWegNode.x, hofWegNode.z), 'gravel');
  const wald = { x: -1300, z: 120 };
  assert.ok(!isOnRuralRoad(wald.x, wald.z), 'Waldpunkt liegt nicht auf einer Straße');
  assert.equal(ruralSurfaceAt(wald.x, wald.z), 'grass');
  // Hügel hebt das Gelände an, See bleibt auf Wasserniveau.
  assert.ok(ruralGroundHeight(RURAL_HILL.x, RURAL_HILL.z) > 6, 'Aussichtshügel ist erhöht');
  assert.ok(ruralGroundHeight(RURAL_LAKE.x + 2, RURAL_LAKE.z) < 0.5, 'See liegt tief');
  assert.ok(getGroundHeight(RURAL_HILL.x, RURAL_HILL.z) > 6, 'Stadt-Höhenfunktion delegiert ans Land');
  assert.equal(isOnRuralPier(RURAL_PIER.x, RURAL_PIER.z1 - 5), true);
  assert.ok(ruralGroundHeight(RURAL_PIER.x, RURAL_PIER.z1 - 5) > 0, 'Steg ist begehbar');
  void hofweg;
});

test('Landregion: Karte, Minimap-Daten und POIs decken das Dorf ab', () => {
  const data = getMinimapData();
  assert.equal(data.world.minX, LAND_MIN_X);
  assert.equal(data.world.size, 1600);
  assert.ok(data.districts.some((d) => d.id === 'land'), 'Distrikt land in Minimap-Daten');
  assert.ok(data.roads.some((r) => r.kind === 'rural'), 'Landstraßen auf der Karte');
  assert.ok(data.roads.some((r) => r.kind === 'track'), 'Schotterwege auf der Karte');
  assert.ok(data.buildings.some((b) => b.kind === 'rural-barn'), 'Scheune/Hofladen auf der Karte');
  assert.ok(data.buildings.some((b) => b.kind === 'rural-chapel'), 'Kapelle auf der Karte');
  assert.ok(data.areas.some((a) => a.kind === 'field'), 'Felder auf der Karte');
  assert.ok(data.areas.some((a) => a.kind === 'beach'), 'Küstenstrand auf der Karte');
  assert.ok(data.landmarks.some((l) => l.id.startsWith('rural') || l.kind === 'church' || l.kind === 'observation'), 'Wahrzeichen im Dorf');
  assert.ok((data.waterBodies ?? []).some((w) => Math.abs(w.x - RURAL_LAKE.x) < 1 && Math.abs(w.z - RURAL_LAKE.z) < 1), 'Kiefernsee als Wasserfläche');
  assert.ok(RURAL_POIS.length >= 6, 'mehrere POIs im Dorf');
  const ids = new Set(RURAL_POIS.map((p) => p.id));
  assert.ok(ids.has('kiefernbrunn'), 'Dorf-POI vorhanden');
  assert.ok(RURAL_POIS.some((p) => p.id === 'aussichtspunkt' || /aussicht/i.test(p.name)), 'Aussichtspunkt als POI');
  for (const lm of RURAL_LANDMARKS) {
    assert.ok(isInWorldBounds(lm.x, lm.z), `Wahrzeichen ${lm.id} in der Welt`);
  }
  const areas = ruralMinimapAreas();
  assert.ok(areas.some((a) => a.kind === 'beach'), 'Strandfläche');
  // Kisten, Schilder und POIs liegen in der Region und nicht in Gebäuden.
  const colliders = ruralBuildingColliders();
  for (const crate of RURAL_CRATES) {
    assert.ok(isInWorldBounds(crate.x, crate.z), `${crate.id} in der Welt`);
    assert.ok(crate.x < LAND_MAX_X, `${crate.id} auf dem Land`);
    for (const col of colliders) {
      const inside = crate.x > col.x0 && crate.x < col.x1 && crate.z > col.z0 && crate.z < col.z1;
      assert.equal(inside, false, `${crate.id} liegt nicht in Gebäude ${col.id}`);
    }
  }
  for (const sign of RURAL_SIGNS) assert.ok(isInWorldBounds(sign.x, sign.z), 'Ortsschild in der Welt');
});

test('Landregion: Innenräume, Türen und NPCs', () => {
  const ids = ['landBarn', 'landInn', 'landRast'] as const;
  for (const id of ids) {
    const def = INTERIOR_BY_ID[id];
    assert.ok(def, `Innenraum ${id} existiert`);
    assert.ok(INTERIORS.includes(def));
    const b = RURAL_BUILDINGS.find((x) => x.door?.interiorId === id);
    assert.ok(b && b.door, `Gebäude zu ${id}`);
    assert.equal(def.doorX, b!.door!.x, `Tür-X von ${id}`);
    assert.equal(def.doorZ, b!.door!.z, `Tür-Z von ${id}`);
    assert.equal(def.doorYaw, b!.door!.yaw, `Tür-Yaw von ${id}`);
    const exit = doorExitPosition(def);
    assert.ok(isInWorldBounds(exit.x, exit.z), `Ausgang von ${id} in der Welt`);
    const npcs = getInteriorNpcsFor(id);
    assert.ok(npcs.length >= 1 && npcs.length <= 2, `${id} hat 1–2 NPCs (${npcs.length})`);
    for (const npc of npcs) {
      assert.ok(npc.name.length > 2, 'NPC hat Namen');
      assert.ok(Object.keys(npc.dialogue.nodes).length >= 4, `${npc.id} hat Dialogknoten`);
    }
  }
  // Jedes Land-Gebäude mit Innenraum hat einen eigenen Kollider.
  const colliders = ruralBuildingColliders();
  for (const b of RURAL_BUILDINGS) {
    if (b.kind === 'canopy') continue;
    assert.ok(colliders.some((c) => c.id === b.id), `Kollider für ${b.id}`);
    assert.ok(isInWorldBounds(b.x, b.z), `Gebäude ${b.id} in der Welt`);
  }
});

test('Landregion: Türen und Ausgänge liegen auf begehbarem Boden, nicht auf der Fahrbahn', () => {
  for (const id of ['landBarn', 'landInn', 'landRast'] as const) {
    const def = INTERIOR_BY_ID[id];
    const exit = doorExitPosition(def);
    assert.equal(isOnRuralRoad(def.doorX, def.doorZ), false, `${id}: Tür nicht auf der Fahrbahn`);
    assert.equal(isOnRuralRoad(exit.x, exit.z), false, `${id}: Ausgang nicht auf der Fahrbahn`);
    assert.ok(ruralGroundHeight(def.doorX, def.doorZ) > 0.01, `${id}: Tür auf begehbarem Boden`);
    assert.ok(ruralGroundHeight(exit.x, exit.z) > 0.01, `${id}: Ausgang auf begehbarem Boden`);
    for (const col of ruralBuildingColliders()) {
      for (const [label, x, z] of [['Tür', def.doorX, def.doorZ], ['Ausgang', exit.x, exit.z]] as const) {
        const inside = x > col.x0 && x < col.x1 && z > col.z0 && z < col.z1;
        assert.equal(inside, false, `${id}: ${label} liegt nicht in ${col.id}`);
      }
    }
  }
  // Die Hofladen-Tür liegt auf dem Gehweg vor der Scheune.
  const barn = INTERIOR_BY_ID.landBarn;
  assert.ok(isOnRuralWalkway(barn.doorX, barn.doorZ), 'Hofladen-Tür auf dem Gehweg');
  assert.ok(ruralGroundHeight(barn.doorX, barn.doorZ) > 0.1, 'Gehweg liegt auf Gehwegniveau');
});

test('Landregion: Bäume, Tiere, Fußgänger und Verkehr bleiben in der Welt', () => {
  const trees = ruralTreePositions(2000);
  assert.equal(trees.length, ruralTreeTotal(), 'Baumliste vollständig');
  assert.ok(trees.length > 400, 'genug Bäume für Wälder');
  let onRoad = 0;
  for (const t of trees) {
    assert.ok(isInWorldBounds(t.x, t.z), 'Baum in der Welt');
    if (isOnRuralRoad(t.x, t.z)) onRoad += 1;
  }
  assert.ok(onRoad < trees.length * 0.05, 'Bäume stehen nicht auf Straßen');
  for (const a of RURAL_ANIMALS) {
    assert.ok(isInWorldBounds(a.x, a.z), `Tier ${a.id} in der Welt`);
    if (a.kind !== 'dog') assert.ok(!isOnRuralRoad(a.x, a.z), `Tier ${a.id} nicht auf der Straße`);
  }
  for (const path of RURAL_PED_PATHS) {
    assert.ok(path.points.length >= 2, `Wanderweg ${path.id} hat Punkte`);
    for (const p of path.points) assert.ok(isInWorldBounds(p.x, p.z), `Fußgängerpunkt ${path.id} in der Welt`);
  }
  assert.ok(RURAL_TRAFFIC.length >= 4, 'Landverkehr vorhanden');
  const loop = buildTrafficLoop();
  assert.ok(loop.samples.length >= 10 && loop.length > 1000, 'Rundkurs für Landverkehr');
  for (const p of loop.samples) assert.ok(isInWorldBounds(p.x, p.z), 'Verkehrsroute in der Welt');
  for (const v of RURAL_TRAFFIC) assert.ok(v.start >= 0 && v.start < 1, 'Startposition auf dem Rundkurs');
  for (const f of RURAL_FIELDS) {
    assert.ok(f.x0 >= LAND_MIN_X && f.z0 >= LAND_MIN_Z && isInWorldBounds(f.x1, f.z1), 'Feld in der Region');
  }
  assert.ok(RURAL_BEACH.x0 >= LAND_MIN_X, 'Strand in der Region');
});

test('Landregion: Spielstand bleibt abwärtskompatibel und speichert Hofkisten', () => {
  // Alter Spielstand (v3.2) ohne rural-Feld lädt weiter und bekommt eine leere Kistenliste.
  const fresh = createDefaultSave(1000);
  const old = { ...fresh } as Partial<GameSave>;
  delete old.rural;
  const loadedOld = sanitizeSave(JSON.parse(JSON.stringify(old)));
  assert.deepEqual(loadedOld.rural.discovered, []);
  assert.equal(loadedOld.version, 3);
  assert.equal(loadedOld.player.cash, fresh.player.cash, 'alte Spielerdaten bleiben erhalten');
  // Neuer Spielstand enthält das Feld.
  assert.deepEqual(fresh.rural.discovered, []);
  // Sanitizing: nur bekannte Kisten-IDs, doppelte werden entfernt, ungültige verworfen.
  const clean = sanitizeRuralSave({ discovered: ['kiste-hof', 'kiste-hof', 'quatsch', 42, 'kiste-steg'] });
  assert.deepEqual(clean.discovered, ['kiste-hof', 'kiste-steg']);
  // Speichern → Laden erhält gesammelte Kisten.
  const saved = sanitizeSave({ ...fresh, rural: { discovered: ['kiste-brunnen'] } });
  assert.deepEqual(saved.rural.discovered, ['kiste-brunnen']);
  // Kisten-IDs sind eindeutig und stimmen mit dem Plan überein.
  const ids = RURAL_CRATES.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.ok(sanitizeRuralSave({ discovered: [id] }).discovered.includes(id), `${id} ist speicherbar`);
});

test('Landregion: Kurierstopp im Dorf ist erreichbar', () => {
  const stop = COURIER_STOPS.find((s) => /kiefernbrunn/i.test(s.label));
  assert.ok(stop, 'Kurierstopp Kiefernbrunn vorhanden');
  assert.ok(isInWorldBounds(stop!.x, stop!.z), 'Kurierstopp in der Welt');
  assert.ok(isOnRoad(stop!.x, stop!.z), 'Kurierstopp liegt an der Straße');
  assert.ok(RURAL_POIS.some((p) => Math.hypot(p.x - stop!.x, p.z - stop!.z) < 120), 'Dorf in der Nähe');
});
