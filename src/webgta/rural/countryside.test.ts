import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BLAST_COST,
  BIRD_FLEE_RADIUS,
  COUNTRYSIDE_ACTIONS,
  COUNTRYSIDE_BIRDS,
  COUNTRYSIDE_BUILDINGS,
  COUNTRYSIDE_COWS,
  COUNTRYSIDE_DEER,
  COUNTRYSIDE_PEOPLE,
  COUNTRYSIDE_ROADS,
  COUNTRYSIDE_SITES,
  DEER_FLEE_RADIUS,
  LAKE_LOOP,
  REGIONAL_GOODS,
  applyCamperStay,
  applyPicnic,
  applyQuarryBlast,
  applyQuarryTheft,
  buyRegionalGood,
  countrysideMapMarkers,
  countrysidePhotoMotifAt,
  countrysideSearchEntries,
  countrysideVisibleAt,
  createBirdState,
  createDeerState,
  createDefaultCountrysideState,
  isDailyActionAvailable,
  planCamperNight,
  stepBird,
  stepDeer,
} from './countrysidePlan';
import {
  LAND_MAX_X,
  LAND_MIN_X,
  LAND_MIN_Z,
  RURAL_CRATES,
  RURAL_NODES,
  RURAL_ROADS,
  isInWorldBounds,
  ruralBuildingColliders,
  ruralGroundHeight,
  ruralTreePositions,
} from './ruralPlan';
import { MAP_FILTER_DEFS, defaultMapFilters, searchMapEntries } from '../ui/mapFilters';
import { getMinimapData } from '../world/minimapData';
import { getRoadGraph } from '../world/roadGraph';
import { createDefaultSave, sanitizeCountrysideSave, sanitizeSave } from '../save/SaveManager';

test('Umland: alle neuen Orte und Wege liegen im Land und sind befahrbar', () => {
  const kinds = new Set(COUNTRYSIDE_SITES.map((s) => s.kind));
  for (const kind of ['farm', 'sawmill', 'tower', 'campsite', 'gasstation', 'cabin', 'quarry', 'windfarm', 'chapel']) {
    assert.ok(kinds.has(kind as never), `Ort ${kind} vorhanden`);
  }
  for (const site of COUNTRYSIDE_SITES) {
    assert.ok(isInWorldBounds(site.x, site.z), `${site.id} in der Welt`);
    assert.ok(site.x < LAND_MAX_X && site.x > LAND_MIN_X && site.z > LAND_MIN_Z, `${site.id} im Land`);
    assert.ok(ruralGroundHeight(site.x, site.z) > -0.2, `${site.id} auf begehbarem Boden`);
    assert.ok(site.name.length > 3 && site.description.length > 8, `${site.id} hat Name und Text`);
  }
  // Wege: Feldwege, Waldpfad für Motorrad/Quad, Schotter zum Steinbruch, Seerundweg mit Bänken/Grillplatz.
  for (const extra of COUNTRYSIDE_ROADS) {
    const road = RURAL_ROADS.find((r) => r.id === extra.id);
    assert.ok(road, `Weg ${extra.id} in RURAL_ROADS`);
    assert.equal(road!.surface, 'gravel', `${extra.id} ist Schotter/Naturweg`);
    for (const nodeId of road!.nodes) assert.ok(RURAL_NODES[nodeId], `${extra.id}: Knoten ${nodeId}`);
  }
  const waldpfad = RURAL_ROADS.find((r) => r.id === 'waldpfad')!;
  assert.ok(waldpfad.width <= 3.2, 'Waldpfad ist schmal genug für Motorrad/Quad');
  assert.ok(waldpfad.nodes.includes('wp3'), 'Waldpfad führt zur Waldhütte');
  const seerund = RURAL_ROADS.find((r) => r.id === 'seerundweg')!;
  assert.ok(seerund.nodes.includes('l1') && seerund.nodes.includes('srE') && seerund.nodes.includes('srS') && seerund.nodes.includes('srW'), 'Rundweg um den See');
  assert.ok(LAKE_LOOP.length >= 4, 'Rundweg-Punkte vorhanden');
  const quarryRoad = RURAL_ROADS.find((r) => r.id === 'quarry-weg')!;
  assert.ok(quarryRoad.nodes.includes('q3'), 'Schotterstrecke endet am Steinbruch');
  // Straßengraph und Minimap kennen die neuen Wege.
  const graph = getRoadGraph();
  for (const extra of COUNTRYSIDE_ROADS) {
    assert.ok(graph.edges.some((e) => e.roadId === extra.id), `Graph enthält ${extra.id}`);
  }
  const map = getMinimapData();
  for (const name of ['Feldweg', 'Waldpfad', 'Seerundweg', 'Steinbruchweg']) {
    assert.ok(map.roads.some((r) => r.name === name), `Minimap zeigt ${name}`);
  }
  assert.ok(map.buildings.some((b) => b.kind === 'rural-saegewerk'), 'Sägewerk auf der Minimap');
  assert.ok(map.buildings.some((b) => b.kind === 'rural-steinbruch'), 'Steinbruch auf der Minimap');
  // Bäume stehen nicht auf den neuen Orten/Aktionspunkten.
  const trees = ruralTreePositions(5000);
  for (const site of COUNTRYSIDE_SITES) {
    if (site.kind === 'farm' || site.kind === 'chapel' || site.kind === 'windfarm') continue;
    const inside = trees.filter((t) => Math.hypot(t.x - site.x, t.z - site.z) < 6);
    assert.equal(inside.length, 0, `${site.id}: keine Bäume mitten im Ort`);
  }
  // Gebäude und Kisten kollidieren nicht mit den neuen Orten.
  const colliders = ruralBuildingColliders();
  for (const b of COUNTRYSIDE_BUILDINGS) {
    assert.ok(isInWorldBounds(b.x, b.z), `${b.id} in der Welt`);
    for (const crate of RURAL_CRATES) {
      const inside = Math.abs(crate.x - b.x) < b.w / 2 + 1 && Math.abs(crate.z - b.z) < b.d / 2 + 1;
      assert.equal(inside, false, `${b.id} überschneidet ${crate.id}`);
    }
    for (const col of colliders) {
      const overlap = Math.abs(b.x - (col.x0 + col.x1) / 2) < (b.w + col.x1 - col.x0) / 2 && Math.abs(b.z - (col.z0 + col.z1) / 2) < (b.d + col.z1 - col.z0) / 2;
      assert.equal(overlap, false, `${b.id} überschneidet ${col.id}`);
    }
  }
});

test('Umland: eigene Kartenkategorie, Marker und Suche inkl. Aussichtspunkte', () => {
  const def = MAP_FILTER_DEFS.find((entry) => entry.id === 'umland');
  assert.ok(def, 'Filter Umland vorhanden');
  assert.equal(def!.label, 'Umland');
  assert.equal(defaultMapFilters().umland, true);
  // Jedes Filter-Symbol und jede Farbenblind-Form bleibt eindeutig.
  assert.equal(new Set(MAP_FILTER_DEFS.map((entry) => entry.icon)).size, MAP_FILTER_DEFS.length);
  assert.equal(new Set(MAP_FILTER_DEFS.map((entry) => entry.colorblindShape)).size, MAP_FILTER_DEFS.length);

  const markers = countrysideMapMarkers();
  assert.ok(markers.length >= COUNTRYSIDE_SITES.length, 'alle Orte als Marker');
  assert.ok(markers.every((m) => m.category === 'umland'), 'alle Marker am Filter Umland');
  for (const site of COUNTRYSIDE_SITES) {
    assert.ok(markers.some((m) => m.label === site.name), `Marker für ${site.name}`);
  }
  const entries = countrysideSearchEntries();
  assert.ok(entries.every((e) => e.category === 'umland'), 'Suche hängt am Filter Umland');
  const tower = entries.find((e) => /Aussichtsturm/i.test(e.label));
  assert.ok(tower, 'Aussichtsturm in der Suche');
  assert.match(tower!.sublabel ?? '', /Aussichtspunkt/);
  assert.ok(searchMapEntries(entries, 'aussichtsturm').length >= 1, 'Suche findet den Turm');
  assert.ok(entries.some((e) => /Grillplatz/i.test(e.label)), 'Grillplatz in der Suche');
  assert.ok(entries.some((e) => /Windräder/i.test(e.label)), 'Windräder in der Suche');
});

test('Umland: Hofladen-Zugang, regionale Waren und Save', () => {
  assert.ok(REGIONAL_GOODS.length >= 4, 'mehrere regionale Waren');
  assert.ok(REGIONAL_GOODS.every((g) => g.price > 0 && g.name.length > 2), 'Waren mit Preis und Name');
  const shop = COUNTRYSIDE_ACTIONS.find((a) => a.action === 'shop');
  assert.ok(shop, 'Hofladen-Aktion vorhanden');
  const farm = COUNTRYSIDE_SITES.find((s) => s.kind === 'farm')!;
  assert.ok(Math.hypot(shop!.x - farm.x, shop!.z - farm.z) < 30, 'Hofladen-Stand am Bauernhof');
  assert.ok(isInWorldBounds(shop!.x, shop!.z) && ruralGroundHeight(shop!.x, shop!.z) > 0.01, 'Hofladen-Stand begehbar');
  for (const col of ruralBuildingColliders()) {
    const inside: boolean = shop!.x > col.x0 - 0.5 && shop!.x < col.x1 + 0.5 && shop!.z > col.z0 - 0.5 && shop!.z < col.z1 + 0.5;
    assert.equal(inside, false, 'Hofladen-Stand nicht in einem Gebäude');
  }
  const base = createDefaultCountrysideState();
  const good = REGIONAL_GOODS[0]!;
  const bought = buyRegionalGood(base, good.id, 100);
  assert.equal(bought.ok, true);
  assert.equal(bought.cash, 100 - good.price);
  assert.equal(bought.state.shopPurchases, 1);
  assert.equal(bought.state.goods[good.id], 1);
  assert.equal(base.shopPurchases, 0, 'Original bleibt unverändert');
  const broke = buyRegionalGood(base, good.id, good.price - 1);
  assert.equal(broke.ok, false);
  assert.equal(broke.reason, 'cash');
  assert.equal(broke.state.shopPurchases, 0);
  assert.equal(buyRegionalGood(base, 'quatsch', 100).ok, false);
});

test('Umland: Übernachtung im Wohnmobil (Zeit vorspulen + Heilung, Save)', () => {
  assert.deepEqual(planCamperNight(21, 1), { hours: 5, day: 2, sleptHours: 8 });
  assert.deepEqual(planCamperNight(12, 3), { hours: 20, day: 3, sleptHours: 8 });
  assert.deepEqual(planCamperNight(23.5, 2), { hours: 7.5, day: 3, sleptHours: 8 });
  const stay = applyCamperStay(createDefaultCountrysideState(), 21, 4);
  assert.equal(stay.ok, true);
  assert.equal(stay.state.stays, 1);
  assert.equal(stay.state.lastStayDay, 4);
  assert.equal(stay.plan!.hours, 5);
  const stayAction = COUNTRYSIDE_ACTIONS.find((a) => a.action === 'stay')!;
  const camp = COUNTRYSIDE_SITES.find((s) => s.kind === 'campsite')!;
  assert.ok(Math.hypot(stayAction.x - camp.x, stayAction.z - camp.z) < camp.radius, 'Stellplatz-Aktion am Stellplatz');
  assert.ok(isInWorldBounds(stayAction.x, stayAction.z), 'Stellplatz in der Welt');
});

test('Umland: Rehe und Vögel laufen/fliegen weg, Kühe und Menschen sind da', () => {
  assert.ok(COUNTRYSIDE_DEER.length >= 3, 'mehrere Rehe');
  const def = COUNTRYSIDE_DEER[0]!;
  let state = createDeerState(def);
  assert.equal(state.x, def.homeX);
  // Weit weg: Reh bleibt am Platz.
  state = stepDeer(state, def, 0.1, def.homeX + 100, def.homeZ);
  assert.equal(state.didFlee, false);
  assert.ok(Math.hypot(state.x - def.homeX, state.z - def.homeZ) < 0.5, 'Reh bleibt, wenn niemand kommt');
  // Spieler kommt näher als DEER_FLEE_RADIUS: Reh läuft weg.
  const startDist = DEER_FLEE_RADIUS * 0.5;
  const px = def.homeX + startDist;
  const pz = def.homeZ;
  state = stepDeer(state, def, 0.1, px, pz);
  assert.equal(state.didFlee, true, 'Reh flieht');
  assert.equal(state.fleeing, true);
  assert.ok(Math.hypot(state.x - px, state.z - pz) > startDist, 'Abstand zum Spieler wächst');
  assert.ok(state.x < def.homeX, 'Reh läuft vom Spieler weg');
  // Weit weg: Reh beruhigt sich und kehrt zurück.
  for (let i = 0; i < 400; i += 1) state = stepDeer(state, def, 0.1, def.homeX + 300, def.homeZ + 300);
  assert.equal(state.fleeing, false);
  assert.ok(Math.hypot(state.x - def.homeX, state.z - def.homeZ) < 1.5, 'Reh kehrt zu seinem Platz zurück');

  // Vögel: auffliegen, wenn der Spieler kommt.
  assert.ok(COUNTRYSIDE_BIRDS.length >= 8, 'Vögel vorhanden');
  const birdDef = COUNTRYSIDE_BIRDS[0]!;
  let bird = createBirdState(birdDef);
  const birdFar = stepBird(bird, birdDef, 0.1, birdDef.x + 200, birdDef.z + 200);
  assert.equal(birdFar.scared, false);
  bird = stepBird(bird, birdDef, 0.1, birdFar.x + BIRD_FLEE_RADIUS * 0.4, birdFar.z);
  assert.equal(bird.scared, true, 'Vogel erschrickt');
  assert.ok(bird.y > birdFar.y, 'Vogel steigt auf');

  // Kühe auf der Weide, Menschen (Bauern, Spaziergänger, Radfahrer, Jäger).
  assert.ok(COUNTRYSIDE_COWS.length >= 3, 'Kühe auf der Weide');
  for (const cow of COUNTRYSIDE_COWS) {
    assert.ok(isInWorldBounds(cow.x, cow.z), `${cow.id} in der Welt`);
    assert.ok(ruralGroundHeight(cow.x, cow.z) > -0.05, `${cow.id} auf der Wiese`);
  }
  const kinds = new Set(COUNTRYSIDE_PEOPLE.map((p) => p.kind));
  for (const kind of ['farmer', 'walker', 'cyclist', 'hunter'] as const) assert.ok(kinds.has(kind), `Person ${kind} vorhanden`);
  for (const person of COUNTRYSIDE_PEOPLE) {
    assert.ok(person.points.length >= 2, `${person.id} hat Wegpunkte`);
    for (const p of person.points) assert.ok(isInWorldBounds(p.x, p.z), `${person.id} Wegpunkt in der Welt`);
  }
  for (const action of COUNTRYSIDE_ACTIONS) {
    assert.ok(isInWorldBounds(action.x, action.z), `${action.id} in der Welt`);
    assert.ok(action.radius > 0 && action.hint.length > 8, `${action.id} mit Radius und Hinweis`);
  }
});

test('Umland: Foto-Motiv Aussichtsturm, Picknick, Steinbruch und Sichtbarkeit', () => {
  const tower = COUNTRYSIDE_SITES.find((s) => s.kind === 'tower')!;
  assert.equal(tower.viewpoint, true);
  assert.ok(tower.photoMotif && tower.photoMotif.length > 5, 'Foto-Motiv am Turm');
  assert.equal(countrysidePhotoMotifAt(tower.x, tower.z), tower.photoMotif);
  assert.equal(countrysidePhotoMotifAt(tower.x + 5, tower.z - 4), tower.photoMotif);
  assert.equal(countrysidePhotoMotifAt(tower.x + 80, tower.z), null, 'zu weit weg kein Motiv');
  assert.equal(countrysidePhotoMotifAt(Number.NaN, tower.z), null);

  // Picknick-Bonus: einmal pro Spieltag, ab dem nächsten Tag wieder.
  let state = createDefaultCountrysideState();
  const first = applyPicnic(state, 3, 100);
  assert.equal(first.ok, true);
  assert.equal(first.cash, 100 + 35);
  assert.equal(first.heal, 20);
  state = first.state;
  const second = applyPicnic(state, 3, first.cash);
  assert.equal(second.ok, false);
  assert.equal(second.cash, first.cash);
  assert.equal(applyPicnic(state, 4, 100).ok, true);
  assert.equal(isDailyActionAvailable(state.lastGrillDay, 4), true);

  // Steinbruch: Sprengstoff kostet 30 $, bringt 3 Gestein; Diebstahl bringt Geld + kleinen Fahndungsreiz.
  const blast = applyQuarryBlast(state, 5, 100);
  assert.equal(blast.ok, true);
  assert.equal(blast.stone, 3);
  assert.equal(blast.cash, 100 - BLAST_COST + 60);
  assert.equal(blast.state.goods.gestein, 3);
  assert.equal(applyQuarryBlast(blast.state, 5, 100).ok, false, 'einmal pro Tag');
  assert.equal(applyQuarryBlast(blast.state, 6, 10).reason, 'cash', 'zu wenig Geld für Sprengstoff');
  const theft = applyQuarryTheft(blast.state, 5, 100);
  assert.equal(theft.ok, true);
  assert.equal(theft.cash, 190);
  assert.ok(theft.heat > 0, 'kleiner Fahndungsreiz');
  assert.equal(applyQuarryTheft(theft.state, 5, 100).ok, false, 'einmal pro Tag');
  assert.ok(COUNTRYSIDE_ACTIONS.some((a) => a.action === 'blast') && COUNTRYSIDE_ACTIONS.some((a) => a.action === 'theft'));

  // Bildrate: auf Niedrig nur in der Nähe, sonst weiter.
  assert.equal(countrysideVisibleAt(100, 'low'), true);
  assert.equal(countrysideVisibleAt(300, 'low'), false);
  assert.equal(countrysideVisibleAt(300, 'medium'), true);
  assert.equal(countrysideVisibleAt(Number.NaN, 'high'), false);
});

test('Umland: Save bleibt abwärtskompatibel und speichert Waren, Übernachtungen, Turm', () => {
  const fresh = createDefaultSave(1000);
  assert.deepEqual(fresh.countryside, createDefaultCountrysideState());
  // Alter Spielstand ohne countryside-Feld lädt weiter und bekommt Standardwerte.
  const old = { ...fresh } as Record<string, unknown>;
  delete old.countryside;
  const loadedOld = sanitizeSave(JSON.parse(JSON.stringify(old)));
  assert.deepEqual(loadedOld.countryside, createDefaultCountrysideState());
  assert.equal(loadedOld.player.cash, fresh.player.cash);
  // Ungültige Waren und Werte werden bereinigt.
  const dirty = sanitizeCountrysideSave({
    goods: { brot: 2, quatsch: 5, kaese: -3, eier: 1.9 },
    shopPurchases: -5,
    stays: 2,
    lastStayDay: 4,
    towerVisits: 3,
  });
  assert.deepEqual(dirty.goods, { brot: 2, eier: 1 });
  assert.equal(dirty.shopPurchases, 0);
  assert.equal(dirty.stays, 2);
  assert.equal(dirty.towerVisits, 3);
  // Speichern → Laden erhält gekaufte Waren, Übernachtung und Turmbesuche.
  const saved = sanitizeSave({
    ...fresh,
    countryside: {
      ...fresh.countryside,
      goods: { honig: 2, gestein: 3 },
      shopPurchases: 2,
      stays: 1,
      lastStayDay: 4,
      towerVisits: 1,
    },
  });
  assert.deepEqual(saved.countryside.goods, { honig: 2, gestein: 3 });
  assert.equal(saved.countryside.stays, 1);
  assert.equal(saved.countryside.towerVisits, 1);
});
