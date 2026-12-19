import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveManager, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { INTERIOR_BY_ID, doorExitPosition } from '../gameplay/interiorData.ts';
import { getInteriorNpcsFor } from '../npc/interiorNpcData.ts';
import { getGroundHeight, isOnRoad } from '../world/cityPlan.ts';
import {
  CLOTHING_ITEMS,
  CLOTHING_SLOT_ORDER,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_SLOT_COUNT,
  applyOutfitSlot,
  buyOrEquipClothing,
  buyOrEquipHairColor,
  buyOrEquipHairStyle,
  clearOutfitSlot,
  createDefaultWardrobeSave,
  currentLook,
  equipClothing,
  itemsForSlot,
  legacyLookColors,
  resolveLookColors,
  sanitizeWardrobeSave,
  saveOutfitSlot,
} from './clothingData.ts';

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

test('Katalog: alle fünf Kategorien mit mehreren Farben, Preise 20–400 $, keine Marken/Logos', () => {
  for (const slot of CLOTHING_SLOT_ORDER) {
    const items = itemsForSlot(slot);
    assert.ok(items.length >= 4, `${slot}: mehrere Teile`);
    const colors = new Set(items.map((item) => item.color));
    assert.ok(colors.size >= 4, `${slot}: mehrere Farben`);
    for (const item of items) {
      assert.equal(item.slot, slot);
      assert.ok(item.price >= 20 && item.price <= 400, `${item.id}: Preis ${item.price}`);
      assert.ok(item.name.length > 2);
      assert.equal(/logo|marke|nike|adidas|puma|gucci|zara|h&m/i.test(item.name), false, `${item.id}: kein Markenname`);
    }
  }
  assert.ok(CLOTHING_ITEMS.some((item) => item.price === 400), 'teuerstes Teil 400 $');
  assert.ok(HAIR_STYLES.length >= 4);
  assert.ok(HAIR_COLORS.length >= 4);
  for (const style of HAIR_STYLES) assert.ok(style.price >= 30 && style.price <= 200, `${style.id}: Preis`);
  for (const color of HAIR_COLORS) assert.ok(color.price >= 30 && color.price <= 200, `${color.id}: Preis`);
  assert.ok(HAIR_STYLES.some((s) => s.price === 30));
  assert.ok(HAIR_STYLES.some((s) => s.price > 100));
});

test('Kauf: erst nach Bestätigung, zieht Geld ab, legt ins Eigentum und zieht sofort an', () => {
  const start = createDefaultWardrobeSave();
  assert.equal(start.owned.includes('top-black'), false);
  const unconfirmed = buyOrEquipClothing(start, 'top-black', 500, false);
  assert.equal(unconfirmed.ok, false);
  assert.equal(unconfirmed.cashDelta, 0);
  assert.equal(unconfirmed.wardrobe.owned.includes('top-black'), false);

  const poor = buyOrEquipClothing(start, 'jacket-black', 100, true);
  assert.equal(poor.ok, false);
  assert.equal(poor.message, 'Zu wenig Geld');

  const bought = buyOrEquipClothing(start, 'top-black', 500, true);
  assert.equal(bought.ok, true);
  assert.equal(bought.cashDelta, -55);
  assert.ok(bought.wardrobe.owned.includes('top-black'));
  assert.equal(bought.wardrobe.equipped.top, 'top-black');
  assert.equal(bought.wardrobe.custom, true);
  assert.equal(start.owned.includes('top-black'), false, 'Original bleibt unverändert');
  // Erneutes Kaufen kostet nichts und zieht nur an.
  const again = buyOrEquipClothing(bought.wardrobe, 'top-black', 445, true);
  assert.equal(again.ok, true);
  assert.equal(again.cashDelta, 0);
  assert.equal(again.equippedOnly, true);
});

test('Anziehen: nur gekaufte Teile, Jacke/Hut auch ablegbar, Look wird in Farben übersetzt', () => {
  let wardrobe = createDefaultWardrobeSave();
  assert.equal(equipClothing(wardrobe, 'hat-beanie-grey'), wardrobe, 'nicht gekauftes Teil wird ignoriert');
  wardrobe = buyOrEquipClothing(wardrobe, 'hat-beanie-grey', 1000).wardrobe;
  assert.equal(wardrobe.equipped.hat, 'hat-beanie-grey');
  wardrobe = equipClothing(wardrobe, null, 'hat');
  assert.equal(wardrobe.equipped.hat, null);
  wardrobe = buyOrEquipClothing(wardrobe, 'jacket-red', 1000).wardrobe;
  assert.equal(wardrobe.equipped.jacket, 'jacket-red');
  wardrobe = buyOrEquipClothing(wardrobe, 'shoes-brown', 1000).wardrobe;
  const colors = resolveLookColors(currentLook(wardrobe));
  assert.equal(colors.jacket, 0x9e2a2a);
  assert.equal(colors.hat, null);
  assert.equal(colors.hatStyle, null);
  assert.equal(colors.shoes, 0x6b4423);
  assert.equal(colors.shoeStyle, 'boot');
  const legacy = legacyLookColors({ top: 0x1f6f78, topDark: 0x164f57, pants: 0x232a36, cap: 0xc4553f });
  assert.equal(legacy.jacket, null);
  assert.equal(legacy.hat, 0xc4553f);
});

test('Friseur: Haarschnitt und Haarfarbe mit Bestätigung und Preis 30–200 $', () => {
  const start = createDefaultWardrobeSave();
  const unconfirmed = buyOrEquipHairStyle(start, 'mohawk', 500, false);
  assert.equal(unconfirmed.ok, false);
  assert.equal(unconfirmed.wardrobe.hairStyle, 'short');

  const cut = buyOrEquipHairStyle(start, 'mohawk', 500, true);
  assert.equal(cut.ok, true);
  assert.equal(cut.cashDelta, -120);
  assert.equal(cut.wardrobe.hairStyle, 'mohawk');
  assert.ok(cut.wardrobe.ownedHairStyles.includes('mohawk'));

  const poor = buyOrEquipHairColor(cut.wardrobe, 'pink', 10, true);
  assert.equal(poor.ok, false);
  const dye = buyOrEquipHairColor(cut.wardrobe, 'pink', 380, true);
  assert.equal(dye.ok, true);
  assert.equal(dye.cashDelta, -160);
  assert.equal(dye.wardrobe.hairColor, 'pink');
  assert.equal(resolveLookColors(currentLook(dye.wardrobe)).hairStyle, 'mohawk');
  assert.equal(resolveLookColors(currentLook(dye.wardrobe)).hairColor, 0xd94f9a);
});

test('Outfits: drei Plätze speichern, schnell wechseln und löschen', () => {
  let wardrobe = createDefaultWardrobeSave();
  wardrobe = buyOrEquipClothing(wardrobe, 'top-red', 1000).wardrobe;
  wardrobe = buyOrEquipClothing(wardrobe, 'jacket-denim', 1000).wardrobe;
  assert.equal(OUTFIT_SLOT_COUNT, 3);
  const saved = saveOutfitSlot(wardrobe, 1);
  assert.equal(saved.ok, true);
  wardrobe = saved.wardrobe;
  assert.equal(wardrobe.slots[1]?.top, 'top-red');
  assert.equal(wardrobe.slots[1]?.jacket, 'jacket-denim');

  // Anderen Look anziehen, dann Platz 1 wieder anwenden.
  wardrobe = buyOrEquipClothing(wardrobe, 'top-white', 1000).wardrobe;
  wardrobe = equipClothing(wardrobe, null, 'jacket');
  wardrobe = buyOrEquipHairStyle(wardrobe, 'long', 1000).wardrobe;
  const applied = applyOutfitSlot(wardrobe, 1);
  assert.equal(applied.ok, true);
  assert.equal(applied.wardrobe.equipped.top, 'top-red');
  assert.equal(applied.wardrobe.equipped.jacket, 'jacket-denim');
  assert.equal(applied.wardrobe.hairStyle, 'short');

  const empty = applyOutfitSlot(wardrobe, 0);
  assert.equal(empty.ok, false);
  assert.equal(clearOutfitSlot(wardrobe, 1).slots[1], null);
  // Platz 2 bleibt getrennt speicherbar.
  const second = saveOutfitSlot(applied.wardrobe, 2);
  assert.equal(second.wardrobe.slots[2]?.top, 'top-red');
});

test('Save: Kleidung, Frisur und Outfits bleiben nach Neuladen erhalten', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  manager.resetProgress();
  let wardrobe = manager.state.appearance.wardrobe;
  assert.equal(wardrobe.custom, false);
  wardrobe = buyOrEquipClothing(wardrobe, 'jacket-green', 1000).wardrobe;
  wardrobe = buyOrEquipClothing(wardrobe, 'pants-khaki', 1000).wardrobe;
  wardrobe = buyOrEquipHairStyle(wardrobe, 'bun', 1000).wardrobe;
  wardrobe = saveOutfitSlot(wardrobe, 0).wardrobe;
  manager.updateWardrobe(wardrobe);
  manager.updatePlayer({ cash: 1234 });
  manager.save('manual');

  const reloaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  const loaded = reloaded.reload();
  assert.equal(loaded.status, 'ok');
  const w = loaded.state.appearance.wardrobe;
  assert.equal(w.custom, true);
  assert.ok(w.owned.includes('jacket-green'));
  assert.ok(w.owned.includes('pants-khaki'));
  assert.equal(w.equipped.jacket, 'jacket-green');
  assert.equal(w.equipped.pants, 'pants-khaki');
  assert.equal(w.hairStyle, 'bun');
  assert.equal(w.slots[0]?.jacket, 'jacket-green');
  assert.equal(loaded.state.player.cash, 1234);
});

test('Neue Läden: Bekleidung und Friseur sind begehbare Gebäude mit Tür auf dem Gehweg und Verkäufer', () => {
  const clothing = INTERIOR_BY_ID.clothingShop;
  const barber = INTERIOR_BY_ID.barberShop;
  assert.equal(clothing.appearanceShop, 'clothing');
  assert.equal(barber.appearanceShop, 'barber');
  for (const def of [clothing, barber]) {
    assert.ok(def.shopId === undefined && def.minigame === undefined, `${def.id}: eigener Laden-Typ`);
    assert.equal(isOnRoad(def.doorX, def.doorZ), false, `${def.id}: Tür nicht auf der Fahrbahn`);
    assert.ok(getGroundHeight(def.doorX, def.doorZ) > 0.1, `${def.id}: Tür auf begehbarem Boden`);
    const exit = doorExitPosition(def);
    assert.equal(isOnRoad(exit.x, exit.z), false, `${def.id}: Ausgang nicht auf der Fahrbahn`);
    assert.ok(def.npcName.length > 2 && def.npcRole.length > 2, `${def.id}: Verkäufer fehlt`);
    assert.ok(getInteriorNpcsFor(def.id).length >= 1, `${def.id}: Innenraum-NPC fehlt`);
  }
});

test('Save additiv: alter Stand ohne Kleiderschrank bleibt lesbar und bekommt die Grundgarderobe', () => {
  const old = sanitizeSave({
    version: 3,
    player: { cash: 777 },
    appearance: { outfit: 'neon', unlockedOutfits: ['neon'] },
  });
  assert.equal(old.appearance.outfit, 'neon');
  assert.equal(old.appearance.wardrobe.custom, false);
  assert.deepEqual(old.appearance.wardrobe.owned.slice(0, 4), ['top-teal', 'pants-dark', 'shoes-white', 'hat-cap-red']);
  assert.equal(old.appearance.wardrobe.slots.length, 3);
  assert.equal(old.player.cash, 777);

  // Kaputte/ fremde Einträge werden bereinigt.
  const dirty = sanitizeWardrobeSave({
    owned: ['top-black', 'quatsch', 'hat-cap-blue', 'top-black'],
    equipped: { top: 'pants-dark', pants: 'pants-dark', shoes: 'quatsch', jacket: 'top-black', hat: 'hat-cap-blue' },
    hairStyle: 'unbekannt',
    hairColor: 'pink',
    custom: true,
    slots: [{ top: 'top-black', pants: 'pants-dark', shoes: 'shoes-white', jacket: null, hat: null, hairStyle: 'short', hairColor: 'dark' }, 'kaputt'],
  });
  assert.deepEqual(dirty.owned, ['top-teal', 'pants-dark', 'shoes-white', 'hat-cap-red', 'top-black', 'hat-cap-blue']);
  assert.equal(dirty.equipped.top, 'top-teal', 'falsche Kategorie fällt auf Standard zurück');
  assert.equal(dirty.equipped.jacket, null, 'nicht gekaufte Jacke fällt weg');
  assert.equal(dirty.equipped.hat, 'hat-cap-blue');
  assert.equal(dirty.hairStyle, 'short');
  assert.equal(dirty.hairColor, 'dark', 'nicht gekaufte Farbe fällt zurück');
  assert.equal(dirty.slots[0]?.top, 'top-black');
  assert.equal(dirty.slots[1], null);
});
