import assert from 'node:assert/strict';
import test from 'node:test';
import { SAVE_KEY, SaveManager, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { computeMenuStats } from './achievementsData.ts';
import { getCareerStats } from '../career/careerData.ts';
import { SAFEHOUSE_BY_ID, SAFEHOUSE_IDS, planSleepToMorning } from './safehouseData.ts';
import {
  FURNITURE_DEFS,
  FURNITURE_TYPES,
  KITCHEN_MEAL_HEAL,
  canPlaceFurniture,
  clampFurniturePosition,
  countFurnitureItems,
  countFurnitureTypes,
  createDefaultFurnitureSave,
  defaultFurnitureLayout,
  eatInKitchen,
  findFreeFurnitureSpot,
  getFurnitureDef,
  hasFurniture,
  isInsideRoom,
  moveFurnitureItem,
  orderFurniture,
  removeFurnitureItem,
  rotateFurnitureItem,
  sanitizeFurnitureSave,
  snapFurnitureRotation,
  toggleLampState,
  tvNewsHeadline,
} from './furnitureData.ts';
import { WEBGTA_VERSION } from '../ui/content.ts';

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

test('Möbelkatalog: 19 Arten, mehrere Farben, Preise 40 bis 900 $', () => {
  assert.equal(FURNITURE_DEFS.length, 19);
  assert.deepEqual([...FURNITURE_TYPES].sort(), [
    'bed', 'chair', 'coffeeMachine', 'desk', 'dresser', 'fridge', 'kettle', 'kitchen', 'lamp', 'plant',
    'poster', 'rug', 'shelf', 'shower', 'sink', 'sofa', 'table', 'tv', 'wardrobe',
  ]);
  for (const def of FURNITURE_DEFS) {
    assert.ok(def.colors.length >= 2, `${def.type}: mehrere Farben`);
    assert.ok(def.price >= 40 && def.price <= 900, `${def.type}: Preis im Bereich`);
    assert.ok(def.width > 0 && def.depth > 0 && def.height > 0);
    assert.equal(new Set(def.colors.map((c) => c.id)).size, def.colors.length);
  }
  assert.ok(FURNITURE_DEFS.some((def) => def.price === 40));
  assert.ok(FURNITURE_DEFS.some((def) => def.price === 900));
});

test('Bestellen: Geld abziehen, Möbelstück platzieren, Fehlerfälle blockieren', () => {
  const room = SAFEHOUSE_BY_ID['bude-eisenkai'];
  const start = defaultFurnitureLayout(room.id);
  const result = orderFurniture(room, start, 'sofa', 'blau', 500);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.cashDelta, -320);
  assert.equal(result.price, 320);
  assert.equal(result.item.type, 'sofa');
  assert.equal(result.item.color, 'blau');
  assert.equal(result.items.length, start.length + 1);
  assert.equal(isInsideRoom(room, result.item), true);
  // Keine Kollision mit vorhandenen Möbeln
  assert.equal(canPlaceFurniture(room, start, result.item), true);

  const poor = orderFurniture(room, start, 'kitchen', 'weiss', 100);
  assert.equal(poor.ok, false);
  if (!poor.ok) {
    assert.equal(poor.reason, 'poor');
    assert.equal(poor.message.includes('fehlen'), true);
  }
  const unknown = orderFurniture(room, start, 'raumschiff', 'weiss', 9999);
  assert.equal(unknown.ok, false);
  if (!unknown.ok) assert.equal(unknown.reason, 'unknown');
  const badColor = orderFurniture(room, start, 'table', 'lila', 9999);
  assert.equal(badColor.ok, false);
  if (!badColor.ok) assert.equal(badColor.reason, 'color');
});

test('Platzieren: Wände und Kollisionen werden verhindert', () => {
  const room = SAFEHOUSE_BY_ID['bude-eisenkai'];
  const items = defaultFurnitureLayout(room.id);
  // Außerhalb des Raums: ungültig
  assert.equal(isInsideRoom(room, { type: 'sofa', x: 99, z: 0, rot: 0 }), false);
  assert.equal(isInsideRoom(room, { type: 'sofa', x: 0, z: 99, rot: 0 }), false);
  // Klemmen hält das Möbelstück im Raum
  const clamped = clampFurniturePosition(room, 'bed', 0, 50, -50);
  assert.equal(isInsideRoom(room, { type: 'bed', x: clamped.x, z: clamped.z, rot: 0 }), true);
  // Freie Stelle suchen und platzieren
  const spot = findFreeFurnitureSpot(room, items, 'chair', 'rot');
  assert.ok(spot);
  assert.equal(canPlaceFurniture(room, items, spot!.item), true);
  // Direkt auf ein anderes Möbelstück setzen: blockiert
  const bed = items.find((item) => item.type === 'bed')!;
  const overlap = { id: 'x-1', type: 'table' as const, color: 'eiche', x: bed.x, z: bed.z, rot: 0 };
  assert.equal(canPlaceFurniture(room, items, overlap), false);
  // Teppich blockiert nicht
  const rug = { id: 'x-2', type: 'rug' as const, color: 'grau', x: bed.x, z: bed.z, rot: 0 };
  assert.equal(canPlaceFurniture(room, items, rug), true);
});

test('Verschieben und Drehen: bleibt im Raum, blockiert bei Kollision', () => {
  const room = SAFEHOUSE_BY_ID['wohnung-lagune'];
  const items = defaultFurnitureLayout(room.id);
  const chairSpot = findFreeFurnitureSpot(room, items, 'chair', 'beige')!;
  const withChair = chairSpot.items;
  const chairId = chairSpot.item.id;
  // Verschieben an den Rand wird geklemmt
  const moved = moveFurnitureItem(room, withChair, chairId, 999, 999);
  assert.ok(moved);
  assert.equal(isInsideRoom(room, moved!.item), true);
  // Auf das Bett schieben: blockiert
  const bed = withChair.find((item) => item.type === 'bed')!;
  assert.equal(moveFurnitureItem(room, withChair, chairId, bed.x, bed.z), null);
  // Drehen um 45°-Schritte
  assert.equal(Math.abs(snapFurnitureRotation(Math.PI / 4 + 0.01) - Math.PI / 4) < 1e-9, true);
  const rotated = rotateFurnitureItem(room, withChair, chairId, 1);
  assert.ok(rotated);
  assert.equal(rotated!.item.rot, Math.PI / 4);
  assert.equal(isInsideRoom(room, rotated!.item), true);
  // Lange Bank direkt an der Wand lässt sich nicht in die Wand drehen
  const roomB = SAFEHOUSE_BY_ID['bude-eisenkai'];
  const wallBed = defaultFurnitureLayout(roomB.id).find((item) => item.type === 'bed')!;
  const blockedRot = rotateFurnitureItem(roomB, [wallBed], wallBed.id, 1);
  // an der Wand wird geklemmt oder blockiert – in jedem Fall bleibt alles im Raum
  if (blockedRot) assert.equal(isInsideRoom(roomB, blockedRot.item), true);
  // Entfernen
  assert.equal(removeFurnitureItem(withChair, chairId).some((item) => item.id === chairId), false);
});

test('Speichern: Einrichtung pro Wohnung bleibt erhalten, alte Spielstände laden Standardmöbel', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  manager.resetProgress();
  manager.addOwnedSafehouse('bude-eisenkai');
  manager.addOwnedSafehouse('wohnung-lagune');
  const roomA = SAFEHOUSE_BY_ID['bude-eisenkai'];
  const roomB = SAFEHOUSE_BY_ID['wohnung-lagune'];
  const itemsA = manager.getFurnitureLayout(roomA.id);
  assert.deepEqual(itemsA, defaultFurnitureLayout(roomA.id));
  const ordered = orderFurniture(roomA, itemsA, 'plant', 'oliv', 500);
  assert.equal(ordered.ok, true);
  if (!ordered.ok) return;
  manager.setFurnitureLayout(roomA.id, ordered.items);
  manager.setFurnitureLayout(roomB.id, removeFurnitureItem(defaultFurnitureLayout(roomB.id), 'std-wohnung-lagune-poster'));
  manager.save('safehouse');

  const reloaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(reloaded.status, 'ok');
  assert.equal(reloaded.getFurnitureLayout(roomA.id).length, ordered.items.length);
  assert.ok(reloaded.getFurnitureLayout(roomA.id).some((item) => item.type === 'plant' && item.color === 'oliv'));
  assert.equal(reloaded.getFurnitureLayout(roomB.id).some((item) => item.type === 'poster'), false);
  // Dritte Wohnung blieb unberührt bei den Standardmöbeln
  assert.deepEqual(reloaded.getFurnitureLayout('penthouse-heights'), defaultFurnitureLayout('penthouse-heights'));

  // Alter Spielstand ohne furniture-Feld: Standardmöbel
  const legacy = {
    version: 1,
    savedAt: 1,
    player: { x: 0, y: 0, z: 0, heading: 0, health: 100, armor: 0, cash: 500, stamina: 100 },
    safehouses: { owned: ['bude-eisenkai'], last: 'bude-eisenkai' },
  };
  storage.setItem(SAVE_KEY, JSON.stringify(legacy));
  const old = new SaveManager({ storage, browserTimer: false });
  assert.equal(old.status, 'ok');
  assert.deepEqual(old.state.safehouses, { owned: ['bude-eisenkai'], last: 'bude-eisenkai' });
  assert.deepEqual(old.getFurnitureLayout('bude-eisenkai'), defaultFurnitureLayout('bude-eisenkai'));
  assert.equal(hasFurniture(old.getFurnitureLayout('bude-eisenkai'), 'bed'), true);

  // Kaputte Einrichtung wird bereinigt
  const dirty = sanitizeSave({
    furniture: {
      layouts: {
        'bude-eisenkai': [
          { id: 'ok', type: 'chair', color: 'rot', x: 0, z: 0, rot: 0 },
          { id: 'bad', type: 'quatsch', color: 'rot', x: 0, z: 0, rot: 0 },
          { id: 'far', type: 'lamp', color: 'gibts-nicht', x: 999, z: 999, rot: 2.2 },
        ],
        'wohnung-lagune': 'kaputt',
      },
    },
  });
  const layout = dirty.furniture.layouts['bude-eisenkai'];
  assert.equal(layout.length, 2);
  assert.equal(isInsideRoom(SAFEHOUSE_BY_ID['bude-eisenkai'], layout[1]!), true);
  assert.equal(layout[1]!.color, 'warm');
  assert.deepEqual(dirty.furniture.layouts['wohnung-lagune'], defaultFurnitureLayout('wohnung-lagune'));
  assert.deepEqual(sanitizeFurnitureSave(undefined), createDefaultFurnitureSave());
});

test('Nutzen: Schlafen, Küche essen, TV-Nachrichten, Lampe', () => {
  // Bett: Schlafen bis morgens heilt (bestehende Logik) – Standardbett ist vorhanden
  for (const id of SAFEHOUSE_IDS) {
    assert.equal(hasFurniture(defaultFurnitureLayout(id), 'bed'), true, `${id}: Bett`);
    assert.equal(hasFurniture(defaultFurnitureLayout(id), 'kitchen'), true, `${id}: Küche`);
    assert.equal(hasFurniture(defaultFurnitureLayout(id), 'tv'), true, `${id}: Fernseher`);
    assert.equal(hasFurniture(defaultFurnitureLayout(id), 'lamp'), true, `${id}: Lampe`);
  }
  const sleep = planSleepToMorning(23, 3);
  assert.equal(sleep.hours, 8);
  assert.equal(sleep.day, 4);
  assert.ok(sleep.sleptHours > 0);

  // Küche: heilt bis zu 30 HP, höchstens 100
  const meal = eatInKitchen(55);
  assert.equal(meal.healed, KITCHEN_MEAL_HEAL);
  assert.equal(meal.health, 85);
  const full = eatInKitchen(100);
  assert.equal(full.healed, 0);
  assert.equal(full.health, 100);
  const nearFull = eatInKitchen(90);
  assert.equal(nearFull.healed, 10);
  assert.equal(nearFull.health, 100);

  // TV: Nachricht verweist auf die Fahndung
  assert.match(tvNewsHeadline(0), /Keine offene Fahndung/);
  assert.match(tvNewsHeadline(3), /Fahndung/);
  assert.match(tvNewsHeadline(3), /3 Sterne/);
  assert.match(tvNewsHeadline(1), /1 Stern/);
  assert.equal(tvNewsHeadline(9), tvNewsHeadline(5));

  // Lampe an/aus
  assert.equal(toggleLampState(true), false);
  assert.equal(toggleLampState(false), true);
});

test('Statistik-Zähler: platzierte Möbel und Möbelarten im Pausenmenü', () => {
  const save = new SaveManager({ storage: new MemoryStorage(), browserTimer: false });
  const layouts = save.state.furniture.layouts;
  assert.equal(countFurnitureItems(layouts), SAFEHOUSE_IDS.reduce((sum, id) => sum + defaultFurnitureLayout(id).length, 0));
  assert.ok(countFurnitureTypes(layouts) >= 10);
  const menu = computeMenuStats(save.state);
  assert.equal(menu.furnitureItems, countFurnitureItems(layouts));
  assert.equal(menu.furnitureTypes, countFurnitureTypes(layouts));
  const career = getCareerStats(save.state);
  assert.ok(career.rows.some((row) => row.label === 'Platzierte Möbel'));
  assert.ok(career.rows.some((row) => row.label === 'Möbelarten'));
  assert.equal(getFurnitureDef('sofa').name, 'Sofa');
  assert.equal(WEBGTA_VERSION, 'v9.11');
});
