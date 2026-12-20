import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DISTRICTS,
  DISTRICT_IDS,
  INTERSECTIONS,
  LANDMARKS,
  LANDMARK_COLLIDERS,
  POIS,
  ROADS,
  WORLD_HALF,
  blockIndexOfPoint,
  chunkOfPoint,
  districtAt,
  getBlockPlan,
  getBlockPlansInChunk,
  getGroundHeight,
  getMarkingsInChunk,
  getRoadRectsInChunk,
  horizontalSpan,
  isOnRoad,
  roadWidthAt,
  verticalSpan,
} from './cityPlan';
import { isInWorldBounds } from '../rural/ruralPlan';
import { getRoadGraph } from './roadGraph';
import { getMinimapData } from './minimapData';
import { INTERIORS, doorExitPosition, interiorSpawn, type InteriorId } from '../gameplay/interiorData';
import { getInteriorNpcsFor } from '../npc/interiorNpcData';
import { NPCS } from '../npc/npcData';
import { planRoute } from '../nav/routePlan';
import { placeAt, selectAmbientPlan, SOUND_PLACE_LABEL } from '../audio/soundscape';
import { SaveManager, SAVE_KEY } from '../save/SaveManager';

const NEW_DISTRICTS = ['altstadt', 'wohnpark', 'neonstrip'] as const;
const NEW_INTERIORS: readonly InteriorId[] = ['restaurant', 'policeStation', 'gasStation', 'casino', 'cinema'];
const NEW_LANDMARKS = ['kronenturm', 'lindenstadion', 'neonrad'] as const;
const NEW_POIS = ['marktplatz-altstadt', 'kronenturm', 'lindenpark', 'lindenstadion', 'neonrad', 'casino-neon-bay', 'lichtspielhaus'];

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

test('Neue Stadtteile: 3 Außenbezirke mit Namen, Fläche und eigener Farbe in Stadtplan und Minimap', () => {
  assert.equal(DISTRICT_IDS.length, 8);
  const data = getMinimapData();
  const fills = new Set(data.districts.map((d) => d.fill));
  assert.equal(fills.size, 8, 'jeder Stadtteil hat eine eigene Kartenfarbe');
  for (const id of NEW_DISTRICTS) {
    const def = DISTRICTS[id];
    assert.ok(def.name.length > 3 && def.tagline.length > 3, `${id}: Name/Slogan`);
    assert.equal(data.districtAt(def.bounds.x0 + 1, def.bounds.z0 + 1).id, id);
    const md = data.districts.find((d) => d.id === id);
    assert.ok(md && md.name === def.name, `${id}: Name in Minimap`);
    assert.ok(md!.x1 > md!.x0 && md!.z1 > md!.z0, `${id}: Fläche`);
  }
  assert.equal(districtAt(-1100, -500), 'land');
  assert.equal(districtAt(-40, -680), 'altstadt');
  assert.equal(districtAt(-680, -40), 'wohnpark');
  assert.equal(districtAt(680, -120), 'neonstrip');
  // Außenbezirke liegen im Außenband und überlappen die Innenstadt nicht.
  for (const id of NEW_DISTRICTS) {
    const b = DISTRICTS[id].bounds;
    assert.ok(b.x0 < -560 || b.x1 > 560 || b.z0 < -560, `${id}: im Außenband`);
    assert.ok(b.x0 >= -WORLD_HALF && b.x1 <= WORLD_HALF && b.z0 >= -WORLD_HALF && b.z1 <= WORLD_HALF);
  }
  // Landregion liegt westlich außerhalb der alten 1600-m-Karte.
  assert.ok(DISTRICTS.land.bounds.x0 < -WORLD_HALF);
});

test('Neue Straßen: Achsen, Kreuzungen, Straßenbelag und Fußgängerüberwege in den Außenbezirken', () => {
  assert.equal(verticalSpan(640)?.to, 560);
  assert.equal(verticalSpan(640)?.width, 8);
  assert.equal(horizontalSpan(-640)?.from, -WORLD_HALF);
  assert.equal(horizontalSpan(640), null, 'kein Ost-West-Ring südlich der Ringautobahn');
  assert.equal(roadWidthAt(560), 20);
  assert.equal(verticalSpan(560)?.width, 20);
  const names = new Set(ROADS.map((r) => r.name));
  for (const name of ['Nordwall', 'Kronenring', 'Westwall', 'Lindenallee', 'Neon-Strip-Allee', 'Ostufer-Allee']) {
    assert.ok(names.has(name), `Straßenname ${name}`);
  }
  // Kreuzungen im Außenband
  assert.ok(INTERSECTIONS.some((p) => p.x === 640 && p.z === -640));
  assert.ok(INTERSECTIONS.some((p) => p.x === -640 && p.z === 0));
  assert.ok(INTERSECTIONS.some((p) => p.x === 640 && p.z === -160));
  // Straßen- und Markierungsgeometrie in je einem Chunk pro neuem Stadtteil.
  for (const [x, z] of [[0, -680], [-680, 0], [680, -120]] as const) {
    const { cx, cz } = chunkOfPoint(x, z);
    assert.ok(getRoadRectsInChunk(cx, cz).length > 0, `Straßenfläche im Chunk um (${x},${z})`);
    const markings = getMarkingsInChunk(cx, cz);
    assert.ok(markings.length > 0, `Markierungen im Chunk um (${x},${z})`);
  }
  // Fußgängerüberweg an der Kreuzung im Neon Strip (640 / -160)
  assert.ok(getMarkingsInChunk(chunkOfPoint(640, -160).cx, chunkOfPoint(640, -160).cz).length > 0);
  assert.equal(isOnRoad(640, 0), true);
  assert.equal(isOnRoad(605, -420), false);
});

test('Neue Blöcke: Marktplatz, Parkteich, Baustelle, Wahrzeichen- und Geschäftsblöcke werden geplant', () => {
  const marketPlan = getBlockPlan(9, 1);
  assert.equal(marketPlan.kind, 'market');
  assert.ok(marketPlan.monument, 'Brunnen auf dem Marktplatz');
  assert.ok(marketPlan.buildings.length === 0, 'Marktplatz ohne Häuser (Stände baut der Chunk-Builder)');
  const pondPlan = getBlockPlan(1, 9);
  assert.equal(pondPlan.kind, 'parkPond');
  assert.ok(pondPlan.pond && pondPlan.pond.rx >= 8 && pondPlan.pond.rz >= 8, 'Teich im Lindenpark');
  assert.ok(pondPlan.monument, 'Brunnen im Teich');
  assert.ok(pondPlan.buildings.length === 0, 'Parkblock ohne Häuser');
  for (const [bx, bz] of [[11, 1], [1, 5], [18, 4]] as const) {
    const plan = getBlockPlan(bx, bz);
    assert.equal(plan.kind, 'open', `Block ${bx},${bz}`);
    assert.equal(plan.buildings.length, 0, `Block ${bx},${bz}: frei für Wahrzeichen`);
  }
  for (const [bx, bz] of [[13, 1], [1, 12], [18, 6]] as const) {
    const plan = getBlockPlan(bx, bz);
    assert.equal(plan.kind, 'construction', `Block ${bx},${bz}`);
    assert.equal(plan.construction, true, `Block ${bx},${bz}: Baustelle geplant`);
    assert.equal(plan.buildings.length, 0, `Block ${bx},${bz}: Baustelle ohne Gebäude`);
  }
  for (const [bx, bz, name] of [
    [7, 1, 'Restaurant Krone & Kelle'],
    [12, 1, 'Polizeiwache Altstadt'],
    [1, 10, 'Tankstelle Lindenhof'],
    [18, 8, 'Casino Neon Bay'],
    [18, 10, 'Lichtspielhaus'],
  ] as const) {
    const plan = getBlockPlan(bx, bz);
    assert.equal(plan.buildings.length, 1, `Block ${bx},${bz}: ein Wahrzeichen-Gebäude`);
    assert.equal(plan.buildings[0]!.name, name, `Block ${bx},${bz}: Name`);
  }
  // Jeder neue Innenraum liegt in dem Block, dessen Gebäude er benutzt.
  for (const id of NEW_INTERIORS) {
    const def = INTERIORS.find((i) => i.id === id)!;
    const { bx, bz } = blockIndexOfPoint(def.doorX, def.doorZ);
    assert.equal(getBlockPlan(bx, bz).district, def.id === 'gasStation' ? 'wohnpark' : id === 'casino' || id === 'cinema' ? 'neonstrip' : 'altstadt');
  }
  // Chunkpläne für je einen Chunk in den neuen Stadtteilen enthalten Häuser.
  for (const [x, z] of [[0, -680], [-680, 0], [680, -120]] as const) {
    const { cx, cz } = chunkOfPoint(x, z);
    const plans = getBlockPlansInChunk(cx, cz);
    assert.ok(plans.length > 0, `Blockpläne im Chunk um (${x},${z})`);
    assert.ok(plans.some((p) => p.buildings.length > 0), `Gebäude im Chunk um (${x},${z})`);
  }
  // Alle Außenblöcke außer dem Park erzeugen Boden auf Gehwegniveau.
  assert.equal(getGroundHeight(680, -120), 0.16);
  assert.equal(getGroundHeight(-680, 40), 0.16);
});

test('Neue Wahrzeichen: 3 Wahrzeichen mit eigenem Kollider und Karten-POI', () => {
  for (const id of NEW_LANDMARKS) {
    const lm = LANDMARKS.find((l) => l.id === id);
    assert.ok(lm, `Wahrzeichen ${id}`);
    const col = LANDMARK_COLLIDERS.find((c) => c.id === id);
    assert.ok(col, `Kollider ${id}`);
    assert.ok(col!.height >= 17, `${id}: Höhe`);
    assert.ok(col!.x1 - col!.x0 >= 9 && col!.z1 - col!.z0 >= 9, `${id}: Kollisionsfläche`);
    assert.ok(lm!.x > col!.x0 && lm!.x < col!.x1 && lm!.z > col!.z0 && lm!.z < col!.z1, `${id}: Kollider um Position`);
    assert.ok(INTERSECTIONS.length > 0);
  }
  const data = getMinimapData();
  for (const id of NEW_LANDMARKS) {
    assert.ok(data.landmarks.some((l) => l.id === id), `Minimap-Wahrzeichen ${id}`);
  }
  assert.ok(data.landmarks.some((l) => l.kind === 'ferris'), 'Riesenrad in Minimap');
});

test('Minimap und POIs: neue Orte und Straßen erscheinen mit Namen', () => {
  const data = getMinimapData();
  for (const id of NEW_POIS) {
    const poi = data.pois.find((p) => p.id === id);
    assert.ok(poi, `POI ${id}`);
    assert.ok(poi!.name.length > 2, `POI-Name ${id}`);
    assert.ok(data.colors.poi[poi!.kind], `POI-Farbe ${poi!.kind}`);
    assert.ok(isInWorldBounds(poi!.x, poi!.z), `${id}: in der erweiterten Welt`);
    assert.equal(isOnRoad(poi!.x, poi!.z), false, `${id}: nicht auf der Fahrbahn`);
  }
  assert.ok(data.pois.length >= 15);
  assert.ok(data.roads.some((r) => r.name === 'Neon-Strip-Allee'));
  assert.ok(data.areas.some((a) => a.kind === 'park' && a.x0 < -560), 'Park im Lindenpark auf der Karte');
  assert.ok(data.areas.some((a) => a.kind === 'plaza' && a.z1 < -560), 'Marktplatz in der Altstadt auf der Karte');
  // Jeder neue Stadtteil-POI ist über die Karte findbar.
  assert.equal(data.nearestPoi(-40, -680, 30)?.id, 'marktplatz-altstadt');
  assert.equal(data.nearestPoi(680, -120, 30)?.id, 'casino-neon-bay');
});

test('Navi erreicht Ziele in allen neuen Stadtteilen über neue Straßen', () => {
  const graph = getRoadGraph();
  assert.ok(graph.nodeById.has('n_640_-640'), 'Kreuzung Nordwall/Neon-Strip-Allee');
  assert.ok(graph.nodes.some((n) => Math.abs(n.x + 640) < 1 && Math.abs(n.z + 640) < 1), 'Kreuzung Lindenallee/Westwall');
  assert.ok(graph.edges.some((e) => e.roadName === 'Neon-Strip-Allee'), 'Kanten auf der Neon-Strip-Allee');
  assert.ok(graph.edges.some((e) => e.roadName === 'Lindenallee'), 'Kanten auf der Lindenallee');
  assert.ok(graph.edges.some((e) => e.roadName === 'Nordwall'), 'Kanten auf dem Nordwall');
  const targets = [
    { name: 'Marktplatz Altstadt', x: -40, z: -680 },
    { name: 'Kronenturm', x: 120, z: -680 },
    { name: 'Lindenpark', x: -680, z: -40 },
    { name: 'Lindenstadion', x: -680, z: -360 },
    { name: 'Riesenrad', x: 680, z: -440 },
    { name: 'Casino Neon Bay', x: 646, z: -120 },
    { name: 'Lichtspielhaus', x: 646, z: 40 },
  ];
  const from = { x: 9.2, z: -88 };
  for (const target of targets) {
    const route = planRoute(from, target);
    assert.ok(route.points.length >= 3, `${target.name}: Route mit Straßenpunkten`);
    assert.ok(route.distanceM > 300, `${target.name}: realistische Distanz (${route.distanceM.toFixed(0)} m)`);
    const last = route.points[route.points.length - 1]!;
    assert.ok(Math.hypot(last.x - target.x, last.z - target.z) < 2, `${target.name}: Ziel erreicht`);
    // Ein Zwischenpunkt muss im Außenband (neue Straßen) liegen.
    assert.ok(route.points.some((p) => Math.abs(p.x) > 560 || p.z < -560), `${target.name}: führt über neue Straßen`);
  }
});

test('Stadt-Innenräume: Türen und Ausgänge liegen auf begehbarem Boden, nicht auf der Fahrbahn (v7.3)', () => {
  for (const def of INTERIORS) {
    if (def.district.startsWith('Land')) continue; // Landgebäude: eigene Prüfung in ruralPlan.test.ts
    assert.equal(isOnRoad(def.doorX, def.doorZ), false, `${def.id}: Tür nicht auf der Fahrbahn`);
    assert.ok(getGroundHeight(def.doorX, def.doorZ) > 0.01, `${def.id}: Tür auf begehbarem Boden`);
    const exit = doorExitPosition(def);
    assert.equal(isOnRoad(exit.x, exit.z), false, `${def.id}: Ausgang nicht auf der Fahrbahn`);
    assert.ok(getGroundHeight(exit.x, exit.z) > 0.01, `${def.id}: Ausgang auf begehbarem Boden`);
  }
});

test('Neue Innenräume: 5 begehbare Orte mit Türen auf dem Gehweg, freiem Ausgang und NPC-Dialogen', () => {
  for (const id of NEW_INTERIORS) {
    const def = INTERIORS.find((i) => i.id === id);
    assert.ok(def, `Innenraum ${id}`);
    assert.ok(def!.name.length > 3 && def!.accent.startsWith('#'), `${id}: Name/Akzent`);
    assert.equal(isOnRoad(def!.doorX, def!.doorZ), false, `${id}: Tür nicht auf der Fahrbahn`);
    assert.ok(getGroundHeight(def!.doorX, def!.doorZ) > 0.1, `${id}: Tür auf begehbarem Boden`);
    const exit = doorExitPosition(def!);
    assert.equal(isOnRoad(exit.x, exit.z), false, `${id}: Ausgang nicht auf der Fahrbahn`);
    const spawn = interiorSpawn(def!);
    assert.ok(Math.abs(spawn.x) < def!.width / 2 && Math.abs(spawn.z) < def!.depth / 2, `${id}: Spawn im Raum`);
    const npcs = getInteriorNpcsFor(id);
    assert.ok(npcs.length >= 2, `${id}: mindestens 2 NPCs`);
    for (const npc of npcs) {
      assert.ok(Math.abs(npc.x) < def!.width / 2 - 0.5 && Math.abs(npc.z) < def!.depth / 2 - 0.5, `${npc.id}: im Raum`);
      const nodes = Object.keys(npc.dialogue.nodes);
      assert.ok(nodes.length >= 4, `${npc.id}: Dialogknoten`);
      for (const key of nodes) {
        const node = npc.dialogue.nodes[key as keyof typeof npc.dialogue.nodes];
        if (!node) continue;
        assert.ok(node.text.length >= 20, `${npc.id}.${key}: Text`);
        assert.ok(node.options.length >= 2 && node.options.length <= 3, `${npc.id}.${key}: Optionen`);
      }
    }
  }
  const themes = new Set(INTERIORS.map((i) => i.theme));
  assert.equal(themes.size, INTERIORS.length, 'jedes Gebäude hat ein eigenes Thema');
});

test('Neue Straßen-NPCs und Sound-Ortslogik für die Außenbezirke', () => {
  for (const id of ['frieda', 'hendrik', 'vince']) {
    const npc = NPCS.find((n) => n.id === id);
    assert.ok(npc, `NPC ${id}`);
    assert.ok(npc!.block[0] >= 0 && npc!.block[0] <= 19 && npc!.block[1] >= 0 && npc!.block[1] <= 19);
  }
  assert.equal(placeAt(-40, -680), 'altstadt');
  assert.equal(placeAt(-680, -40), 'wohnpark');
  assert.equal(placeAt(660, -200), 'neonstrip');
  assert.equal(placeAt(0, 0, 'restaurant'), 'restaurant');
  assert.equal(placeAt(0, 0, 'policeStation'), 'police');
  assert.equal(placeAt(0, 0, 'gasStation'), 'gas');
  assert.equal(placeAt(0, 0, 'casino'), 'casino');
  assert.equal(placeAt(0, 0, 'cinema'), 'cinema');
  for (const place of ['altstadt', 'wohnpark', 'neonstrip', 'restaurant', 'police', 'gas', 'casino', 'cinema'] as const) {
    assert.ok(SOUND_PLACE_LABEL[place].length > 2, `Label ${place}`);
  }
  const strip = selectAmbientPlan({ x: 660, z: -200, hours: 22, nightFactor: 0.8, rain: 0 });
  assert.ok(strip.layers.length > 0);
  assert.equal(strip.music, 'kiez');
  const park = selectAmbientPlan({ x: -680, z: -40, hours: 12, nightFactor: 0, rain: 0 });
  assert.ok(park.layers.includes('quiet_air'));
  const casino = selectAmbientPlan({ x: 0, z: 0, hours: 22, nightFactor: 0.8, rain: 0, interior: 'casino' });
  assert.ok(casino.layers.includes('pub_music'));
  assert.equal(casino.layers.includes('city_night'), false, 'Innenraum ohne Stadt-Ambience');
});

test('Save: Position und Fahndung in den neuen Stadtteilen bleiben erhalten', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, now: () => 1234, browserTimer: false });
  manager.updatePlayer({ x: 648, z: -118, cash: 999, health: 85, armor: 25 });
  manager.updateWanted({ level: 2, heat: 0.3, inPursuit: false });
  assert.equal(manager.save('manual'), true);
  const raw = storage.getItem(SAVE_KEY);
  assert.ok(raw);
  const second = new SaveManager({ storage, now: () => 1234, browserTimer: false });
  assert.equal(second.status, 'ok');
  assert.equal(second.state.player.x, 648);
  assert.equal(second.state.player.z, -118);
  assert.equal(districtAt(second.state.player.x, second.state.player.z), 'neonstrip');
  assert.equal(second.state.wanted.level, 2);
  assert.ok(POIS.some((p) => p.id === 'casino-neon-bay'));
});
