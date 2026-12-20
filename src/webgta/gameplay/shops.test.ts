import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../core/EventBus.ts';
import type { WeaponId, WebGtaEvents } from '../core/events.ts';
import { CombatSystem } from '../player/CombatSystem.ts';
import { TargetRegistry } from '../player/targets.ts';
import type { VfxSystem } from '../vfx/VfxSystem.ts';
import { SaveManager, type StorageLike } from '../save/SaveManager.ts';
import {
  AMMO_PRICES,
  HOTDOG_PRICE,
  PAINT_COLORS,
  REPAINT_PRICE,
  SHOPS,
  WEAPON_PRICES,
  evaluatePurchase,
  getShopOptions,
  nextPaintColor,
  repaintHeatAfter,
  repairPrice,
  type ShopContext,
} from './shopData.ts';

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

function baseContext(overrides: Partial<ShopContext> = {}): ShopContext {
  return {
    cash: 500,
    health: 100,
    maxHealth: 100,
    vehicle: { health: 100, maxHealth: 100, color: PAINT_COLORS[0]! },
    wantedHeat: 0,
    weaponId: 'pistol',
    owned: ['fists', 'pistol'],
    ammo: {
      fists: { magazine: 0, reserve: 0 },
      pistol: { magazine: 12, reserve: 24 },
      smg: { magazine: 30, reserve: 120 },
      shotgun: { magazine: 6, reserve: 24 },
      knife: { magazine: 0, reserve: 0 },
      bat: { magazine: 0, reserve: 0 },
      revolver: { magazine: 6, reserve: 18 },
      rifle: { magazine: 30, reserve: 90 },
      sniper: { magazine: 5, reserve: 15 },
      molotov: { magazine: 0, reserve: 0 },
      grenade: { magazine: 0, reserve: 0 },
      flashbang: { magazine: 0, reserve: 0 },
      smoke: { magazine: 0, reserve: 0 },
      pdw: { magazine: 24, reserve: 96 },
      carbine: { magazine: 12, reserve: 48 },
      magnum: { magazine: 8, reserve: 24 },
      mp: { magazine: 20, reserve: 80 },
      doublebarrel: { magazine: 2, reserve: 16 },
      marksman: { magazine: 10, reserve: 30 },
    },
    ...overrides,
  };
}

test('Laeden liegen in der Stadt und Preise passen zu den Missionen', () => {
  assert.equal(SHOPS.length, 3);
  const ids = SHOPS.map((shop) => shop.id);
  assert.deepEqual(ids, ['workshop', 'weaponShop', 'foodStand']);
  // 1–2 Missionen (300–800 $) reichen für Reparatur + Munition + SMG (Startgeld 300 $).
  const worstCase = 150 + AMMO_PRICES.pistol + (WEAPON_PRICES.smg ?? 0);
  assert.ok(worstCase <= 800, `Worst Case ${worstCase} $ muss in 2 Missionen passen`);
  assert.ok(worstCase > 500, 'Startgeld reicht nicht für alles auf einmal');
  assert.equal(HOTDOG_PRICE, 15);
  assert.equal(REPAINT_PRICE, 100);
});

test('Reparaturpreis steigt mit dem Schaden (50–150 $)', () => {
  assert.equal(repairPrice(100, 100), 0);
  assert.equal(repairPrice(99, 100), 51);
  assert.equal(repairPrice(50, 100), 100);
  assert.equal(repairPrice(1, 100), 149);
  assert.equal(repairPrice(0, 100), 150);
  assert.equal(repairPrice(Number.NaN, 100), 0);
});

test('Umlackieren senkt die Fahndung nur unter 78 Hitze um einen Stern', () => {
  assert.equal(repaintHeatAfter(55), 25); // 3★ → 2★
  assert.equal(repaintHeatAfter(48), 10); // 2★ → 1★
  assert.equal(repaintHeatAfter(30), 10); // 2★ → 1★
  assert.equal(repaintHeatAfter(12), 0); // 1★ → 0★
  assert.equal(repaintHeatAfter(5), 5); // kein Stern, bleibt
  assert.equal(repaintHeatAfter(78), 78); // Grenze (4★): keine Senkung
  assert.equal(repaintHeatAfter(90), 90);
});

test('Lackfarben wechseln zyklisch', () => {
  const first = PAINT_COLORS[0]!;
  const second = PAINT_COLORS[1]!;
  assert.equal(nextPaintColor(first), second);
  assert.equal(nextPaintColor(PAINT_COLORS[PAINT_COLORS.length - 1]!), first);
  assert.equal(nextPaintColor(0x123456), first);
});

test('Werkstatt: reparieren zieht Geld ab und setzt Auto auf 100 %', () => {
  const ctx = baseContext({ cash: 300, vehicle: { health: 40, maxHealth: 100, color: PAINT_COLORS[0]! } });
  const options = getShopOptions('workshop', ctx);
  const repair = options.find((option) => option.id === 'repair');
  assert.ok(repair?.enabled);
  assert.equal(repair?.price, 110);
  const result = evaluatePurchase('workshop', 'repair', ctx);
  assert.ok(result.ok);
  if (!result.ok) return;
  assert.equal(result.effect.cashDelta, -110);
  assert.equal(result.effect.vehicleHealth, 100);
  assert.equal(result.effect.sound, 'repair');
});

test('Werkstatt: zu wenig Geld und heiles Auto werden abgelehnt', () => {
  const poor = baseContext({ cash: 20, vehicle: { health: 10, maxHealth: 100, color: PAINT_COLORS[0]! } });
  const poorResult = evaluatePurchase('workshop', 'repair', poor);
  assert.equal(poorResult.ok, false);
  if (!poorResult.ok) assert.equal(poorResult.message, 'Zu wenig Geld');

  const healthy = baseContext();
  const healthyOptions = getShopOptions('workshop', healthy);
  const repair = healthyOptions.find((option) => option.id === 'repair');
  assert.equal(repair?.enabled, false);
  const healthyResult = evaluatePurchase('workshop', 'repair', healthy);
  assert.equal(healthyResult.ok, false);

  const noCar = baseContext({ vehicle: null });
  const noCarResult = evaluatePurchase('workshop', 'repaint', noCar);
  assert.equal(noCarResult.ok, false);
});

test('Werkstatt: umlackieren kostet 100 $, wechselt Farbe und senkt Fahndung', () => {
  const ctx = baseContext({ cash: 200, wantedHeat: 30, vehicle: { health: 80, maxHealth: 100, color: PAINT_COLORS[0]! } });
  const result = evaluatePurchase('workshop', 'repaint', ctx);
  assert.ok(result.ok);
  if (!result.ok) return;
  assert.equal(result.effect.cashDelta, -100);
  assert.equal(result.effect.vehicleColor, PAINT_COLORS[1]);
  assert.equal(result.effect.wantedHeat, 10);
  assert.equal(result.effect.sound, 'spray');

  const hot = baseContext({ cash: 200, wantedHeat: 70 });
  const hotResult = evaluatePurchase('workshop', 'repaint', hot);
  assert.ok(hotResult.ok);
  if (!hotResult.ok) return;
  assert.equal(hotResult.effect.wantedHeat, 25); // 3★ → 2★

  const tooHot = baseContext({ cash: 200, wantedHeat: 85 });
  const tooHotResult = evaluatePurchase('workshop', 'repaint', tooHot);
  assert.ok(tooHotResult.ok);
  if (!tooHotResult.ok) return;
  assert.equal(tooHotResult.effect.wantedHeat, 85); // 4★+: keine Senkung
});

test('Waffenladen: Munition kaufen fuellt das Reserve-Magazin auf', () => {
  const ctx = baseContext({ cash: 100, weaponId: 'pistol' });
  const options = getShopOptions('weaponShop', ctx);
  const ammo = options.find((option) => option.id === 'ammo');
  assert.ok(ammo?.enabled);
  assert.equal(ammo?.price, 20);
  const result = evaluatePurchase('weaponShop', 'ammo', ctx);
  assert.ok(result.ok);
  if (!result.ok) return;
  assert.equal(result.effect.cashDelta, -20);
  assert.deepEqual(result.effect.ammo, { weaponId: 'pistol', magazine: 12, reserve: 36 });

  // Volle Reserve → nicht kaufbar.
  const full = baseContext({ ammo: { ...baseContext().ammo, pistol: { magazine: 12, reserve: 120 } } });
  const fullOptions = getShopOptions('weaponShop', full);
  assert.equal(fullOptions.find((option) => option.id === 'ammo')?.enabled, false);
  assert.equal(evaluatePurchase('weaponShop', 'ammo', full).ok, false);

  // Fäuste → keine Munition.
  const fists = baseContext({ weaponId: 'fists' });
  assert.equal(getShopOptions('weaponShop', fists).find((option) => option.id === 'ammo')?.enabled, false);
});

test('Waffenladen: Vesper MK-2 und Bellwether 12 kaufen (genug / zu wenig Geld)', () => {
  const ctx = baseContext({ cash: 500 });
  const options = getShopOptions('weaponShop', ctx);
  assert.ok(options.some((option) => option.id === 'buySmg'));
  assert.ok(options.some((option) => option.id === 'buyShotgun'));

  const smg = evaluatePurchase('weaponShop', 'buySmg', ctx);
  assert.ok(smg.ok);
  if (!smg.ok) return;
  assert.equal(smg.effect.cashDelta, -380);
  assert.deepEqual(smg.effect.owned, ['fists', 'pistol', 'smg']);
  assert.deepEqual(smg.effect.ammo, { weaponId: 'smg', magazine: 30, reserve: 120 });
  assert.equal(smg.effect.equip, 'smg');

  const shotgun = evaluatePurchase('weaponShop', 'buyShotgun', ctx);
  assert.equal(shotgun.ok, false);
  if (!shotgun.ok) assert.equal(shotgun.message, 'Zu wenig Geld');

  const rich = baseContext({ cash: 650 });
  const bought = evaluatePurchase('weaponShop', 'buyShotgun', rich);
  assert.ok(bought.ok);
  if (!bought.ok) return;
  assert.equal(bought.effect.cashDelta, -650);
  assert.ok(bought.effect.owned?.includes('shotgun'));

  // Bereits im Besitz → Option verschwindet.
  const owned = baseContext({ owned: ['fists', 'pistol', 'smg', 'shotgun'] });
  const ownedOptions = getShopOptions('weaponShop', owned);
  assert.ok(!ownedOptions.some((option) => option.id === 'buySmg'));
  assert.ok(!ownedOptions.some((option) => option.id === 'buyShotgun'));
});

test('Imbiss: heilt nur bei Schaden, sonst "schon satt"', () => {
  const full = baseContext({ health: 100 });
  const fullOptions = getShopOptions('foodStand', full);
  assert.equal(fullOptions[0]?.enabled, false);
  assert.equal(fullOptions[0]?.reason, 'schon satt');
  const fullResult = evaluatePurchase('foodStand', 'eat', full);
  assert.equal(fullResult.ok, false);
  if (!fullResult.ok) assert.equal(fullResult.message, 'schon satt');

  const hurt = baseContext({ health: 35, cash: 20 });
  const result = evaluatePurchase('foodStand', 'eat', hurt);
  assert.ok(result.ok);
  if (!result.ok) return;
  assert.equal(result.effect.cashDelta, -15);
  assert.equal(result.effect.health, 65);
  assert.equal(result.effect.sound, 'eat');

  const broke = baseContext({ health: 35, cash: 10 });
  const brokeResult = evaluatePurchase('foodStand', 'eat', broke);
  assert.equal(brokeResult.ok, false);
  if (!brokeResult.ok) assert.equal(brokeResult.message, 'Zu wenig Geld');
});

test('Kauf-Spielstand: Geld, Waffen, Munition, Auto-Farbe und Fahndung ueberleben Speichern/Laden', () => {
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  save.updatePlayer({ cash: 150, health: 100 });
  save.updateWeapons({ owned: ['fists', 'pistol', 'smg'], active: 'smg' });
  save.setWeaponSlot('smg', 30, 120);
  save.updateVehicle({
    id: 'kestrel240_1',
    name: 'Kestrel 240',
    health: 100,
    x: 12,
    y: 0,
    z: -4,
    heading: 0.5,
    color: PAINT_COLORS[1],
  });
  save.updateWanted({ level: 1, heat: 0.1, inPursuit: true });
  assert.equal(save.save('manual'), true);

  const loaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(loaded.status, 'ok');
  assert.equal(loaded.state.player.cash, 150);
  assert.deepEqual(loaded.state.weapons.owned, ['fists', 'pistol', 'smg']);
  assert.equal(loaded.state.weapons.active, 'smg');
  assert.equal(loaded.state.weapons.slots.smg.reserve, 120);
  assert.equal(loaded.state.vehicle.health, 100);
  assert.equal(loaded.state.vehicle.color, PAINT_COLORS[1]);
  assert.equal(loaded.state.wanted.level, 1);
  assert.equal(loaded.state.wanted.heat, 0.1);
});

test('Kampfsystem: nicht gekaufte Waffen lassen sich nicht ausruesten', () => {
  const bus = new EventBus<WebGtaEvents>();
  const combat = new CombatSystem({
    bus,
    targets: new TargetRegistry(bus),
    vfx: {} as VfxSystem,
    audio: null,
    boxes: [],
    callbacks: { onRecoil: () => undefined, onWeaponKick: () => undefined, onHitMarker: () => undefined },
  });
  combat.setOwned(['fists', 'pistol']);
  combat.equip('smg');
  assert.equal(combat.weaponId, 'pistol');
  combat.equip('shotgun');
  assert.equal(combat.weaponId, 'pistol');
  combat.equip('fists');
  assert.equal(combat.weaponId, 'fists');

  combat.setOwned(['fists', 'pistol', 'smg']);
  combat.equip('smg');
  assert.equal(combat.weaponId, 'smg');

  // Waffe aus dem Besitz entfernen → Rückfall auf Fäuste.
  const owned: WeaponId[] = ['fists', 'pistol'];
  combat.setOwned(owned);
  assert.equal(combat.weaponId, 'fists');
});
