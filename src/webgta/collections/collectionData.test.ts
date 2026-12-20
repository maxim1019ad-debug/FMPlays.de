import assert from 'node:assert/strict';
import test from 'node:test';
import { SAVE_KEY, SaveManager, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { INTERIOR_BY_ID } from '../gameplay/interiorData.ts';
import { blockIndexOfPoint, getBlockPlan, getGroundHeight, SIDEWALK_HEIGHT } from '../world/cityPlan.ts';
import {
  COLLECTION_AREAS,
  COLLECTION_GROUPS,
  COLLECTION_GROUP_SIZE,
  COLLECTION_ITEMS,
  COLLECTION_TOTAL,
  COLLECT_RADIUS_FOOT,
  FULL_COLLECTION_REWARD,
  MAX_ALBUM_PHOTO_CHARS,
  PHOTO_ALBUM_REWARD,
  PHOTO_MOTIF_TOTAL,
  PHOTO_MOTIFS,
  PHOTO_REWARD_CASH,
  canCollectItem,
  collectItem,
  createDefaultCollectionSave,
  detectPhotoMotif,
  formatCollectionHud,
  getCollectionMapAreas,
  getCollectionProgress,
  isNightHour,
  itemRestY,
  registerPhoto,
  sanitizeCollectionSave,
  type CollectionGroupId,
  type CollectionSave,
} from './collectionData.ts';

class MemoryStorage implements StorageLike {
  readonly map = new Map<string, string>();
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

function collectGroup(save: CollectionSave, group: CollectionGroupId): CollectionSave {
  let next = save;
  for (const item of COLLECTION_ITEMS.filter((entry) => entry.group === group)) {
    next = collectItem(next, item.id).save;
  }
  return next;
}

test('60 Objekte in 6 Gruppen zu 10, verteilt auf Stadt, Tunnel, Berg, Strand und Gebäude', () => {
  assert.equal(COLLECTION_TOTAL, 60);
  assert.equal(COLLECTION_ITEMS.length, 60);
  assert.equal(COLLECTION_GROUPS.length, 6);
  assert.equal(COLLECTION_GROUP_SIZE, 10);
  const ids = new Set(COLLECTION_ITEMS.map((item) => item.id));
  assert.equal(ids.size, 60, 'IDs sind eindeutig');
  for (const group of COLLECTION_GROUPS) {
    const items = COLLECTION_ITEMS.filter((item) => item.group === group.id);
    assert.equal(items.length, 10, `${group.name} hat 10 Objekte`);
    assert.ok(group.reward.cash || group.reward.vehicleId || group.reward.outfitId, `${group.name} hat eine Belohnung`);
  }
  const roof = COLLECTION_ITEMS.filter((item) => item.kind === 'roof');
  const tunnel = COLLECTION_ITEMS.filter((item) => item.kind === 'tunnel');
  const mountain = COLLECTION_ITEMS.filter((item) => item.kind === 'mountain');
  const beach = COLLECTION_ITEMS.filter((item) => item.kind === 'beach');
  const interior = COLLECTION_ITEMS.filter((item) => item.kind === 'interior');
  assert.equal(roof.length, 0, 'keine unerreichbaren Dach-Objekte (v7.3: auf den Boden verlegt)');
  assert.ok(tunnel.length >= 2, 'Objekte im Bergtunnel');
  assert.ok(mountain.length >= 3, 'Objekte am Berg/an der Bergstraße');
  assert.ok(beach.length >= 5, 'Objekte am Strand/Hafenkai');
  assert.ok(interior.length >= 8, 'Objekte in Gebäuden');
  // Jedes Gebiet der Sammelansicht hat mindestens ein Objekt.
  for (const area of COLLECTION_AREAS) {
    assert.ok(COLLECTION_ITEMS.some((item) => item.area === area.id), `Gebiet ${area.label} hat Objekte`);
  }
});

test('Lage der Objekte ist gültig: Boden frei von Gebäuden, Dächer über echten Gebäuden, Innenräume in den Raumgrenzen', () => {
  for (const item of COLLECTION_ITEMS) {
    assert.ok(item.name.length > 0 && item.place.length > 0);
    if (item.kind === 'roof') {
      assert.ok(item.roof, `${item.id} hat Dachdaten`);
      const plan = getBlockPlan(item.roof!.bx, item.roof!.bz);
      const building = plan.buildings[item.roof!.index];
      assert.ok(building, `${item.id}: Gebäude existiert`);
      assert.ok(Math.abs(item.x - building!.x) < 0.001 && Math.abs(item.z - building!.z) < 0.001);
      const baseY = plan.outer && plan.bounds.z0 >= 560 ? 0.04 : SIDEWALK_HEIGHT;
      assert.ok(Math.abs((item.y ?? 0) - (baseY + building!.h + 1.1)) < 0.001, `${item.id}: Dachhöhe`);
      assert.ok(itemRestY(item, getGroundHeight) > getGroundHeight(item.x, item.z) + 5, `${item.id}: liegt wirklich auf dem Dach`);
    } else if (item.interiorId) {
      const def = INTERIOR_BY_ID[item.interiorId];
      assert.ok(def, `${item.id}: Innenraum existiert`);
      assert.ok(Math.abs(item.x) <= def.width / 2 - 1, `${item.id}: x im Raum`);
      assert.ok(Math.abs(item.z) <= def.depth / 2 - 1, `${item.id}: z im Raum`);
    } else {
      assert.equal(item.y, null);
      // Straßen/Gehwege/Strand: nicht auf dem Wasser (z <= 720) und in der Karte.
      assert.ok(item.x >= -800 && item.x <= 1240, `${item.id}: x in der Karte`);
      assert.ok(item.z >= -800 && item.z <= 720, `${item.id}: z in der Karte`);
      // Kein Bodenobjekt in einem Gebäude (dort wäre es ohne Dachzugang/Helikopter unerreichbar).
      const { bx, bz } = blockIndexOfPoint(item.x, item.z);
      const plan = getBlockPlan(bx, bz);
      for (const b of plan.buildings) {
        const inside = Math.abs(item.x - b.x) < b.w / 2 + 0.5 && Math.abs(item.z - b.z) < b.d / 2 + 0.5;
        assert.equal(inside, false, `${item.id}: liegt nicht in Gebäude ${b.key}`);
      }
    }
  }
});

test('Einsammeln: einmalig, unbekannte IDs werden ignoriert, Nähe/Drüberlaufen zählt', () => {
  let save = createDefaultCollectionSave();
  const first = collectItem(save, 'pk-1');
  assert.equal(first.collected?.id, 'pk-1');
  assert.equal(first.already, false);
  assert.deepEqual(first.save.found, ['pk-1']);
  const again = collectItem(first.save, 'pk-1');
  assert.equal(again.already, true);
  assert.deepEqual(again.rewards, []);
  assert.deepEqual(again.save.found, ['pk-1']);
  const unknown = collectItem(first.save, 'gibt-es-nicht');
  assert.equal(unknown.collected, null);
  assert.deepEqual(unknown.save.found, ['pk-1']);

  // Ein Bodenobjekt zählt nur in der Nähe und auf gleicher Höhe (nicht von unten am Dach).
  const ground = COLLECTION_ITEMS.find((item) => item.id === 'pk-1')!;
  const groundY = getGroundHeight(ground.x, ground.z);
  assert.equal(canCollectItem(ground, { x: ground.x + 1, y: groundY, z: ground.z }, { radius: COLLECT_RADIUS_FOOT, groundHeight: getGroundHeight }), true);
  assert.equal(canCollectItem(ground, { x: ground.x + 8, y: groundY, z: ground.z }, { radius: COLLECT_RADIUS_FOOT, groundHeight: getGroundHeight }), false);
  // Höhentoleranz weiterhin für hoch gelegene Objekte (z. B. künftige Dach-Funde):
  const elevated = { ...ground, roof: { bx: 8, bz: 4, index: 3 }, y: groundY + 6 };
  assert.equal(canCollectItem(elevated, { x: elevated.x, y: elevated.y - 1.0, z: elevated.z }, { radius: COLLECT_RADIUS_FOOT, groundHeight: getGroundHeight }), true);
  assert.equal(canCollectItem(elevated, { x: elevated.x, y: groundY, z: elevated.z }, { radius: COLLECT_RADIUS_FOOT, groundHeight: getGroundHeight }), false, 'hoch gelegenes Objekt zählt nicht von unten');
  // Innenraum zählt nur im richtigen Raum.
  const inside = COLLECTION_ITEMS.find((item) => item.interiorId === 'lobby')!;
  assert.equal(canCollectItem(inside, { x: inside.x, y: 0, z: inside.z }, { radius: COLLECT_RADIUS_FOOT, interiorId: 'lobby', groundHeight: getGroundHeight }), true);
  assert.equal(canCollectItem(inside, { x: inside.x, y: 0, z: inside.z }, { radius: COLLECT_RADIUS_FOOT, interiorId: 'casino', groundHeight: getGroundHeight }), false);
  assert.equal(canCollectItem(inside, { x: inside.x, y: 0, z: inside.z }, { radius: COLLECT_RADIUS_FOOT, interiorId: null, groundHeight: getGroundHeight }), false);

  save = createDefaultCollectionSave();
  assert.equal(formatCollectionHud(save), 'Sammlung 0/60 · Album 0/12');
  save = collectItem(save, 'pk-1').save;
  assert.equal(formatCollectionHud(save), 'Sammlung 1/60 · Album 0/12');
});

test('Fortschritt je Gruppe und gesamt', () => {
  let save = createDefaultCollectionSave();
  const empty = getCollectionProgress(save);
  assert.equal(empty.found, 0);
  assert.equal(empty.total, 60);
  assert.equal(empty.photosFound, 0);
  assert.equal(empty.photosTotal, PHOTO_MOTIF_TOTAL);
  assert.equal(empty.groups.length, 6);
  assert.ok(empty.groups.every((group) => group.found === 0 && !group.done && !group.rewardClaimed));
  for (const item of COLLECTION_ITEMS.filter((entry) => entry.group === 'charms').slice(0, 4)) {
    save = collectItem(save, item.id).save;
  }
  const partial = getCollectionProgress(save);
  assert.equal(partial.found, 4);
  const charms = partial.groups.find((group) => group.id === 'charms')!;
  assert.equal(charms.found, 4);
  assert.equal(charms.total, 10);
  assert.equal(charms.done, false);
  save = collectGroup(save, 'charms');
  const done = getCollectionProgress(save);
  const charmsDone = done.groups.find((group) => group.id === 'charms')!;
  assert.equal(charmsDone.found, 10);
  assert.equal(charmsDone.done, true);
  assert.equal(charmsDone.rewardClaimed, true);
  assert.equal(done.found, 10);
});

test('Belohnungen: je Gruppe und für die volle Sammlung genau einmal', () => {
  // Pakete: 1.000 $.
  let result = collectGroup(createDefaultCollectionSave(), 'packages');
  let last = collectItem(result, 'pk-1');
  assert.equal(last.already, true);
  // Kompletter Durchlauf aller Gruppen mit Belohnungsprüfung.
  let save = createDefaultCollectionSave();
  const allRewards: Array<{ kind: string; amount?: number; vehicleId?: string; outfitId?: string }> = [];
  let groupRewardCount = 0;
  let fullRewardCount = 0;
  for (const item of COLLECTION_ITEMS) {
    const step = collectItem(save, item.id);
    save = step.save;
    allRewards.push(...step.rewards);
    if (step.completedGroups.length > 0) groupRewardCount += step.completedGroups.length;
    if (step.completedFull) fullRewardCount += 1;
  }
  assert.equal(groupRewardCount, 6);
  assert.equal(fullRewardCount, 1);
  // Pakete: 400 $, Postkarten 500 $, Glücksbringer 600 $, Schallplatten 800 $.
  const cashRewards = allRewards.filter((reward) => reward.kind === 'cash').map((reward) => reward.amount);
  assert.ok(cashRewards.includes(400));
  assert.ok(cashRewards.includes(500));
  assert.ok(cashRewards.includes(600));
  assert.ok(cashRewards.includes(800));
  // Werkzeugteile -> Sandfloh 400, Alte Münzen -> Komet RS.
  const vehicles = allRewards.filter((reward) => reward.kind === 'vehicle').map((reward) => reward.vehicleId);
  assert.ok(vehicles.includes('sandfloh400'));
  assert.ok(vehicles.includes('kometRS'));
  // Volle Sammlung: 5.000 $ + Outfit König.
  assert.equal(FULL_COLLECTION_REWARD.cash, 5000);
  assert.equal(FULL_COLLECTION_REWARD.outfitId, 'koenig');
  assert.equal(cashRewards.filter((amount) => amount === 5000).length, 1);
  assert.equal(allRewards.filter((reward) => reward.kind === 'outfit' && reward.outfitId === 'koenig').length, 1);
  // Keine Belohnung doppelt nach erneutem Einsammeln.
  const repeat = collectItem(save, 'pk-1');
  assert.equal(repeat.already, true);
  assert.deepEqual(repeat.rewards, []);
  const progress = getCollectionProgress(save);
  assert.equal(progress.found, 60);
  assert.equal(progress.groups.every((group) => group.done && group.rewardClaimed), true);
  assert.equal(progress.fullRewardClaimed, true);

  // Einzelne Gruppe isoliert: Werkzeugteile geben das Fahrzeug genau einmal.
  let tools = createDefaultCollectionSave();
  let vehicleEvents = 0;
  for (const item of COLLECTION_ITEMS.filter((entry) => entry.group === 'tools')) {
    const step = collectItem(tools, item.id);
    tools = step.save;
    vehicleEvents += step.rewards.filter((reward) => reward.kind === 'vehicle' && reward.vehicleId === 'sandfloh400').length;
  }
  assert.equal(vehicleEvents, 1);
  assert.deepEqual(tools.groupRewards, ['tools']);
  // Pakete isoliert: 400 $ genau einmal.
  let packages = createDefaultCollectionSave();
  let cashEvents = 0;
  for (const item of COLLECTION_ITEMS.filter((entry) => entry.group === 'packages')) {
    const step = collectItem(packages, item.id);
    packages = step.save;
    cashEvents += step.rewards.filter((reward) => reward.kind === 'cash' && reward.amount === 400).length;
  }
  assert.equal(cashEvents, 1);
  // Unbekannte ID ändert nichts.
  assert.equal(collectItem(packages, 'nope').rewards.length, 0);
  // Last-Result-Test oben still genutzt:
  last = collectItem(packages, 'pk-1');
  assert.equal(last.rewards.length, 0);
});

test('Foto-Erkennung: 12 Motive, Nähe zählt, Neon Strip nur bei Nacht, drinnen nicht', () => {
  assert.equal(PHOTO_MOTIF_TOTAL, 12);
  assert.equal(PHOTO_MOTIFS.length, 12);
  const ids = new Set(PHOTO_MOTIFS.map((motif) => motif.id));
  assert.equal(ids.size, 12);
  // Aussichtspunkte, Hafen, Tunnel, Strand, Neon Strip bei Nacht sind vertreten.
  for (const id of ['stadtblick', 'adlerwarte', 'hafenkai', 'containerterminal', 'bergtunnel', 'lagunenstrand', 'leuchtturm', 'neonstrip-nacht']) {
    assert.ok(ids.has(id), `Motiv ${id} fehlt`);
  }
  const atViewpoint = detectPhotoMotif(814, -134, 12);
  assert.equal(atViewpoint.motif?.id, 'stadtblick');
  const atTunnel = detectPhotoMotif(865, -160, 12);
  assert.equal(atTunnel.motif?.id, 'bergtunnel');
  const atHarbor = detectPhotoMotif(-240, 690, 12);
  assert.equal(atHarbor.motif?.id, 'hafenkai');
  const atBeach = detectPhotoMotif(280, 690, 12);
  assert.equal(atBeach.motif?.id, 'lagunenstrand');
  // Neon Strip bei Nacht: tagsüber verpasst, nachts erkannt.
  const day = detectPhotoMotif(680, -120, 12);
  assert.equal(day.motif, null);
  assert.equal(day.wrongTime?.id, 'neonstrip-nacht');
  assert.equal(detectPhotoMotif(680, -120, 21).motif?.id, 'neonstrip-nacht');
  assert.equal(detectPhotoMotif(680, -120, 4.5).motif?.id, 'neonstrip-nacht');
  assert.equal(detectPhotoMotif(680, -120, 5).motif, null);
  assert.equal(isNightHour(20), true);
  assert.equal(isNightHour(19.9), false);
  // Zu weit weg, drinnen oder ungültige Position: kein Motiv.
  assert.equal(detectPhotoMotif(0, 400, 12).motif, null);
  assert.equal(detectPhotoMotif(814, -134, 12, { inside: true }).motif, null);
  assert.equal(detectPhotoMotif(Number.NaN, -134, 12).motif, null);
});

test('Foto-Album: Eintrag, 120 $ je Motiv, Extra-Belohnung für alle 12 genau einmal', () => {
  const data = 'data:image/jpeg;base64,AAAA';
  let save = createDefaultCollectionSave();
  const first = registerPhoto(save, 'stadtblick', data, 1000);
  assert.equal(first.status, 'new');
  assert.equal(first.rewards.length, 1);
  assert.equal(first.rewards[0]!.kind, 'cash');
  assert.equal(first.rewards[0]!.amount, PHOTO_REWARD_CASH);
  save = first.save;
  assert.equal(save.photoAlbum.length, 1);
  assert.equal(save.photoAlbum[0]!.data, data);
  assert.equal(formatCollectionHud(save), 'Sammlung 0/60 · Album 1/12');
  const again = registerPhoto(save, 'stadtblick', data, 2000);
  assert.equal(again.status, 'already');
  assert.deepEqual(again.rewards, []);
  assert.equal(again.save.photoAlbum.length, 1);
  assert.equal(registerPhoto(save, 'unbekannt', data, 3000).status, 'invalid');

  let rewards: Array<{ kind: string; amount?: number; vehicleId?: string }> = [];
  let albumComplete = false;
  for (const motif of PHOTO_MOTIFS) {
    if (motif.id === 'stadtblick') continue;
    const step = registerPhoto(save, motif.id, null, 5000);
    save = step.save;
    rewards = rewards.concat(step.rewards);
    if (step.albumComplete) albumComplete = true;
  }
  assert.equal(albumComplete, true);
  assert.equal(save.photoAlbum.length, 12);
  assert.equal(save.albumReward, true);
  assert.equal(rewards.filter((reward) => reward.kind === 'cash' && reward.amount === PHOTO_REWARD_CASH).length, 11);
  assert.equal(rewards.filter((reward) => reward.kind === 'cash' && reward.amount === PHOTO_ALBUM_REWARD.cash).length, 1);
  assert.equal(rewards.filter((reward) => reward.kind === 'vehicle' && reward.vehicleId === PHOTO_ALBUM_REWARD.vehicleId).length, 1);
  const progress = getCollectionProgress(save);
  assert.equal(progress.photosFound, 12);
  assert.equal(progress.albumRewardClaimed, true);
  assert.ok(progress.photos.every((photo) => photo.found));

  // Ungültige/zu große Bilddaten werden verworfen, Einträge bleiben gültig.
  const dirty = sanitizeCollectionSave({ photoAlbum: [{ motifId: 'stadtblick', at: 10, data: 'x'.repeat(MAX_ALBUM_PHOTO_CHARS + 1) }, { motifId: 'quatsch', at: 10, data }], photoRewards: ['quatsch', 'stadtblick'] });
  assert.equal(dirty.photoAlbum.length, 1);
  assert.equal(dirty.photoAlbum[0]!.data, null);
  assert.deepEqual(dirty.photoRewards, ['stadtblick']);
});

test('Sammelansicht: grobe Gebiete mit offenen Objekten, fertige Gebiete verschwinden, zuschaltbar', () => {
  let save = createDefaultCollectionSave();
  const areas = getCollectionMapAreas(save);
  assert.equal(areas.length, COLLECTION_AREAS.length);
  assert.equal(areas.reduce((sum, area) => sum + area.remaining, 0), 60);
  assert.equal(areas.reduce((sum, area) => sum + area.total, 0), 60);
  // Lindenpark hat genau 2 Objekte; nach dem Einsammeln verschwindet das Gebiet.
  const wohnparkItems = COLLECTION_ITEMS.filter((item) => item.area === 'wohnpark');
  assert.equal(wohnparkItems.length, 2);
  for (const item of wohnparkItems) save = collectItem(save, item.id).save;
  const after = getCollectionMapAreas(save);
  assert.equal(after.some((area) => area.id === 'wohnpark'), false);
  assert.equal(after.reduce((sum, area) => sum + area.remaining, 0), 58);
  // Die Bereiche zeigen nur Gebiete (Mitte + Radius), keine Objektkoordinaten.
  for (const area of after) {
    assert.ok(area.radius >= 200, 'grobe Gebiete statt genauer Stelle');
    assert.equal('items' in area, false);
  }
  // Zuschalten wird im Save gemerkt.
  assert.equal(save.mapView, false);
  save = { ...save, mapView: true };
  assert.equal(sanitizeCollectionSave(save).mapView, true);
});

test('Save: additiv, alte Stände bleiben lesbar, Roundtrip mit Sammlung und Album', () => {
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 5000, browserTimer: false });
  // Alter Stand ohne collections bleibt lesbar und startet mit leerer Sammlung.
  const old = save.getSnapshot() as unknown as Record<string, unknown>;
  delete old.collections;
  storage.setItem(SAVE_KEY, JSON.stringify(old));
  const loadedOld = new SaveManager({ storage, now: () => 6000, browserTimer: false });
  assert.equal(loadedOld.status, 'ok');
  assert.deepEqual(loadedOld.state.collections, createDefaultCollectionSave());
  assert.equal(loadedOld.state.version, 3);
  // Unbekannte Felder bleiben erhalten.
  const withExtra = sanitizeSave({ ...old, collections: undefined, meineDaten: { bleibt: true } });
  assert.deepEqual((withExtra as unknown as { meineDaten: { bleibt: boolean } }).meineDaten, { bleibt: true });
  // Einsammeln + Foto speichern und neu laden.
  let data: CollectionSave = createDefaultCollectionSave();
  data = collectItem(data, 'pk-1').save;
  data = collectItem(data, 'pc-2').save;
  data = registerPhoto(data, 'bergtunnel', 'data:image/jpeg;base64,BBBB', 7000).save;
  data = { ...data, mapView: true };
  save.setCollections(data);
  save.save('auto');
  const reloaded = new SaveManager({ storage, now: () => 8000, browserTimer: false });
  assert.equal(reloaded.status, 'ok');
  assert.deepEqual(reloaded.state.collections.found, ['pk-1', 'pc-2']);
  assert.equal(reloaded.state.collections.photoAlbum[0]!.motifId, 'bergtunnel');
  assert.equal(reloaded.state.collections.photoAlbum[0]!.data, 'data:image/jpeg;base64,BBBB');
  assert.equal(reloaded.state.collections.mapView, true);
  // Bereinigung: ungültige IDs, Doppelte und falsche Typen werden verworfen.
  const cleaned = sanitizeCollectionSave({ found: ['pk-1', 'pk-1', 'quatsch', 5], groupRewards: ['packages', 'packages', 'nein'], fullReward: 'ja' });
  assert.deepEqual(cleaned.found, ['pk-1']);
  assert.deepEqual(cleaned.groupRewards, ['packages']);
  assert.equal(cleaned.fullReward, false);
  // Neues Spiel/Garage-Reset leert die Sammlung.
  reloaded.resetGarage();
  assert.deepEqual(reloaded.state.collections, createDefaultCollectionSave());
});
