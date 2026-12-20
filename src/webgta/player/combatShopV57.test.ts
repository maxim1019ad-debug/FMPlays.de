import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents, WeaponId } from '../core/events.ts';
import { CombatSystem } from './CombatSystem.ts';
import { TargetRegistry } from './targets.ts';
import type { VfxSystem } from '../vfx/VfxSystem.ts';
import { SaveManager, sanitizeSave } from '../save/SaveManager.ts';
import {
  VEST_ARMOR,
  armorCapacity,
  equippedVest,
  mitigateIncomingDamage,
  vestRepairPrice,
} from './equipment.ts';
import { applyArmorFirst } from './Survival.ts';
import { evaluatePurchase, getShopOptions, VEST_PRICES, type ShopContext } from '../gameplay/shopData.ts';
import {
  applyRangeResult,
  countRangeHit,
  countRangeShot,
  createDefaultShootingRangeSave,
  finishShootingRange,
  formatRangeAccuracy,
  formatRangeTime,
  registerRangeShot,
  sanitizeShootingRangeSave,
  startShootingRange,
  updateShootingRange,
} from './shootingRange.ts';
import { WEAPON_ORDER } from './playerConfig.ts';


class MemoryStorage {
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

function fakeVfx(): VfxSystem {
  const noop = (): void => undefined;
  return {
    spawnSmoke: noop,
    spawnMuzzleFlash: noop,
    spawnSpark: noop,
    spawnTracer: noop,
    spawnBulletHole: noop,
    spawnShell: noop,
    spawnExplosion: noop,
    spawnFire: noop,
  } as unknown as VfxSystem;
}

function shopCtx(over: Partial<ShopContext> = {}): ShopContext {
  const ammo = {} as Record<WeaponId, { magazine: number; reserve: number }>;
  for (const id of WEAPON_ORDER) ammo[id] = { magazine: 0, reserve: 0 };
  ammo.pistol = { magazine: 12, reserve: 24 };
  return {
    cash: 2000,
    health: 100,
    maxHealth: 100,
    vehicle: null,
    wantedHeat: 0,
    weaponId: 'pistol',
    owned: ['fists', 'pistol'],
    ammo,
    ...over,
  };
}

test('Waffenladen: Kauf mit Preis, Bestätigungslogik und klarer Meldung ohne Geld', () => {
  const ctx = shopCtx({ cash: 1000 });
  const options = getShopOptions('weaponShop', ctx);
  const sniper = options.find((o) => o.id === 'buy:sniper');
  assert.ok(sniper?.enabled, 'Scharfschütze muss kaufbar sein');
  assert.equal(sniper?.price, 1500);
  const rifle = options.find((o) => o.id === 'buy:rifle');
  assert.ok(rifle?.enabled && rifle.price > 0);
  // Preis wird erst bei Bestätigung abgebucht (evaluatePurchase = Bestätigungsschritt).
  const bought = evaluatePurchase('weaponShop', 'buy:rifle', ctx);
  assert.ok(bought.ok);
  if (bought.ok) {
    assert.equal(bought.effect.cashDelta, -rifle!.price);
    assert.ok(bought.effect.owned?.includes('rifle'));
    assert.equal(bought.effect.ammo?.weaponId, 'rifle');
    assert.ok((bought.effect.ammo?.reserve ?? 0) > 0);
  }
  const poor = evaluatePurchase('weaponShop', 'buy:sniper', shopCtx({ cash: 100 }));
  assert.equal(poor.ok, false);
  if (!poor.ok) assert.equal(poor.message, 'Zu wenig Geld');
  // Reine Anzeige-Optionen sind deaktiviert, wenn das Magazin voll ist.
  const full = shopCtx({ ammo: { ...shopCtx().ammo, pistol: { magazine: 12, reserve: 120 } } });
  assert.equal(getShopOptions('weaponShop', full).find((o) => o.id === 'ammo')?.enabled, false);
});

test('Munition: Schuss verbraucht Magazin, Nachladen nimmt Reserve, Spielstand speichert Vorrat', () => {
  const bus = new EventBus<WebGtaEvents>();
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 100, browserTimer: false });
  save.attachToBus(bus);
  save.updateWeapons({ owned: ['fists', 'pistol'], active: 'pistol' });
  save.setWeaponSlot('pistol', 12, 24);

  const targets = new TargetRegistry(bus);
  const combat = new CombatSystem({
    bus,
    targets,
    vfx: fakeVfx(),
    audio: null,
    boxes: [],
    callbacks: { onRecoil: () => undefined, onWeaponKick: () => undefined, onHitMarker: () => undefined },
  });
  combat.setOwned(['fists', 'pistol']);
  combat.equip('pistol');
  combat.setAmmo('pistol', 2, 24);

  const ctx = {
    eye: new THREE.Vector3(0, 1.5, 0),
    forward: new THREE.Vector3(0, 0, -1),
    right: new THREE.Vector3(1, 0, 0),
    up: new THREE.Vector3(0, 1, 0),
    muzzle: new THREE.Vector3(0, 1.4, -0.4),
    moveFactor: 0,
  };
  const shoot = (): void => {
    combat.update(0.2, {
      fireHeld: false,
      firePressed: true,
      aimHeld: false,
      reloadPressed: false,
      weaponSlot: 0,
      nextWeaponPressed: false,
      wheel: 0,
    }, ctx);
  };
  shoot();
  assert.equal(combat.getAmmo('pistol').magazine, 1, 'Schuss verbraucht 1 Patrone');
  assert.equal(save.state.weapons.slots.pistol.magazine, 1, 'Spielstand folgt dem Schuss');

  // Magazin leer → Nachladen aus der Reserve (12 aus 24).
  combat.setAmmo('pistol', 0, 24);
  combat.update(0.05, {
    fireHeld: false,
    firePressed: false,
    aimHeld: false,
    reloadPressed: true,
    weaponSlot: 0,
    nextWeaponPressed: false,
    wheel: 0,
  }, ctx);
  assert.ok(combat.isReloading);
  for (let i = 0; i < 40; i += 1) {
    combat.update(0.05, {
      fireHeld: false,
      firePressed: false,
      aimHeld: false,
      reloadPressed: false,
      weaponSlot: 0,
      nextWeaponPressed: false,
      wheel: 0,
    }, ctx);
  }
  assert.equal(combat.getAmmo('pistol').magazine, 12);
  assert.equal(combat.getAmmo('pistol').reserve, 12);
  assert.equal(save.state.weapons.slots.pistol.reserve, 12, 'Nachladen aktualisiert den Spielstand');

  // Nachkaufen im Laden füllt Reserve auf und zieht Geld ab.
  const ctxShop = shopCtx({
    cash: 200,
    owned: ['fists', 'pistol'],
    ammo: { ...shopCtx().ammo, pistol: { magazine: 12, reserve: 12 } },
  });
  const buyAmmo = evaluatePurchase('weaponShop', 'ammo', ctxShop);
  assert.ok(buyAmmo.ok);
  if (buyAmmo.ok) {
    assert.equal(buyAmmo.effect.ammo?.reserve, 24);
    assert.equal(buyAmmo.effect.cashDelta, -20);
  }

  // Neustart: Munition bleibt erhalten.
  assert.equal(save.save('manual'), true);
  const loaded = new SaveManager({ storage, now: () => 999, browserTimer: false });
  assert.equal(loaded.state.weapons.slots.pistol.magazine, 12);
  assert.equal(loaded.state.weapons.slots.pistol.reserve, 12);
});

test('Schutzweste: zwei Stufen, Schadensminderung, kaputt, Reparatur oder Neukauf', () => {
  assert.equal(VEST_ARMOR.vest, 100);
  assert.equal(VEST_ARMOR.vest2, 150);
  assert.ok(VEST_PRICES.vest2 > VEST_PRICES.vest);
  assert.equal(armorCapacity([]), 0);
  assert.equal(armorCapacity(['vest']), 100);
  assert.equal(armorCapacity(['vest', 'vest2']), 150);
  assert.equal(equippedVest(['vest', 'vest2']), 'vest2');

  // Kauf Stufe 1 und Stufe 2 über den Laden.
  const first = evaluatePurchase('weaponShop', 'equip:vest', shopCtx({ cash: 300 }));
  assert.ok(first.ok);
  if (first.ok) {
    assert.deepEqual(first.effect.equipment, ['vest']);
    assert.equal(first.effect.armor, 100);
    assert.equal(first.effect.cashDelta, -250);
  }
  const second = evaluatePurchase('weaponShop', 'equip:vest2', shopCtx({ cash: 600, equipment: ['vest'], armor: 0 }));
  assert.ok(second.ok);
  if (second.ok) {
    assert.deepEqual(second.effect.equipment, ['vest', 'vest2']);
    assert.equal(second.effect.armor, 150);
    assert.equal(second.effect.cashDelta, -VEST_PRICES.vest2);
  }

  // Schaden: Weste fängt ab, schwere Weste nimmt zusätzlich 10 % (solange aktiv).
  const hitLight = applyArmorFirst(100, 30, 50);
  assert.equal(hitLight.armor, 0);
  assert.equal(hitLight.health, 80);
  const heavy = mitigateIncomingDamage(50, ['vest2'], true);
  assert.ok(heavy.amount < 50 && heavy.amount > 0);
  assert.equal(mitigateIncomingDamage(50, ['vest2'], false).amount, 50, 'Kaputte Weste schützt nicht mehr');

  // Kaputte Weste: Reparatur und Neukauf angeboten, Reparatur billiger.
  const broken = shopCtx({ cash: 600, equipment: ['vest'], armor: 0 });
  const options = getShopOptions('weaponShop', broken);
  const repair = options.find((o) => o.id === 'repair:vest');
  const renew = options.find((o) => o.id === 'renew:vest');
  assert.ok(repair?.enabled && renew?.enabled);
  assert.equal(repair?.price, vestRepairPrice(['vest'], 0));
  assert.ok(repair!.price < VEST_PRICES.vest);
  const repaired = evaluatePurchase('weaponShop', 'repair:vest', broken);
  assert.ok(repaired.ok);
  if (repaired.ok) {
    assert.equal(repaired.effect.armor, 100);
    assert.equal(repaired.effect.cashDelta, -repair!.price);
  }
  const poorRepair = evaluatePurchase('weaponShop', 'repair:vest', shopCtx({ cash: 5, equipment: ['vest'], armor: 0 }));
  assert.equal(poorRepair.ok, false);
  if (!poorRepair.ok) assert.equal(poorRepair.message, 'Zu wenig Geld');
  const renewed = evaluatePurchase('weaponShop', 'renew:vest', broken);
  assert.ok(renewed.ok);
  if (renewed.ok) assert.equal(renewed.effect.armor, 100);

  // Schwere Weste: Reparatur auf 150.
  const heavyBroken = shopCtx({ cash: 900, equipment: ['vest', 'vest2'], armor: 0 });
  const heavyRepair = evaluatePurchase('weaponShop', 'repair:vest2', heavyBroken);
  assert.ok(heavyRepair.ok);
  if (heavyRepair.ok) assert.equal(heavyRepair.effect.armor, 150);
  // Volle Weste → keine Reparatur mehr nötig.
  const fullVest = shopCtx({ equipment: ['vest'], armor: 100 });
  assert.ok(!getShopOptions('weaponShop', fullVest).some((o) => o.id === 'repair:vest'));

  // Spielstand: schwere Weste und 150 Schildpunkte überleben Speichern/Laden.
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 100, browserTimer: false });
  save.updateEquipment({ owned: ['vest', 'vest2'] });
  save.updatePlayer({ armor: 150 });
  assert.equal(save.save('manual'), true);
  const loaded = new SaveManager({ storage, now: () => 200, browserTimer: false });
  assert.deepEqual(loaded.state.equipment.owned, ['vest', 'vest2']);
  assert.equal(loaded.state.player.armor, 150);
  assert.equal(sanitizeSave({ player: { armor: 999 } }).player.armor, 150);
});

test('Schießstand: Ziele, Zeit, Trefferquote, Belohnung und Bestzeit im Spielstand', () => {
  const state = startShootingRange();
  assert.equal(state.active, true);
  assert.equal(state.hitsNeeded, 8);
  assert.equal(state.timeLimit, 30);
  countRangeShot(state);
  countRangeHit(state);
  countRangeShot(state); // Fehlschuss
  countRangeShot(state);
  countRangeHit(state);
  assert.equal(state.shots, 3);
  assert.equal(state.hits, 2);
  assert.ok(Math.abs(state.accuracy - 2 / 3) < 1e-9);
  assert.equal(formatRangeAccuracy(state.accuracy), '67 %');

  // 6 weitere Treffer in 10 Sekunden → geschafft, Belohnung > 0.
  updateShootingRange(state, 10);
  for (let i = 0; i < 6; i += 1) {
    countRangeShot(state);
    countRangeHit(state);
  }
  assert.equal(state.finished, true);
  assert.equal(state.completed, true);
  assert.equal(state.reason, 'completed');
  assert.ok(state.reward >= 50, `Belohnung zu niedrig: ${state.reward}`);

  const save0 = createDefaultShootingRangeSave();
  const first = applyRangeResult(save0, state);
  assert.equal(first.newBest, true);
  assert.equal(first.cash, state.reward);
  assert.equal(first.save.bestTimeSec, state.finishTimeSec);
  assert.equal(first.save.runs, 1);
  assert.equal(first.save.earned, state.reward);
  assert.equal(formatRangeTime(first.save.bestTimeSec), `${state.finishTimeSec.toFixed(1)} s`);

  // Langsamere Runde: Bestzeit bleibt, Bestquote wird verbessert, Geld kommt dazu.
  const slower = startShootingRange();
  updateShootingRange(slower, 12);
  for (let i = 0; i < 8; i += 1) registerRangeShot(slower, true);
  assert.equal(slower.completed, true);
  const second = applyRangeResult(first.save, slower);
  assert.equal(second.newBest, false);
  assert.equal(second.save.bestTimeSec, first.save.bestTimeSec);
  assert.equal(second.save.bestAccuracy, 1);
  assert.equal(second.save.runs, 2);
  assert.equal(second.save.earned, first.save.earned + slower.reward);

  // Zeitablauf: nicht geschafft, Trostprämie anteilig, keine neue Bestzeit.
  const timeout = startShootingRange();
  for (let i = 0; i < 4; i += 1) registerRangeShot(timeout, true);
  updateShootingRange(timeout, 31);
  assert.equal(timeout.finished, true);
  assert.equal(timeout.completed, false);
  assert.equal(timeout.reason, 'timeout');
  assert.ok(timeout.reward > 0 && timeout.reward < 50);
  const third = applyRangeResult(second.save, timeout);
  assert.equal(third.newBest, false);
  assert.equal(third.save.bestTimeSec, first.save.bestTimeSec);

  // Abbruch gibt kein Geld und keine Bestzeit.
  const aborted = startShootingRange();
  registerRangeShot(aborted, true);
  finishShootingRange(aborted, 'aborted');
  assert.equal(aborted.reward, 0);
  assert.equal(applyRangeResult(second.save, aborted).newBest, false);

  // Save-Roundtrip mit Bestzeit.
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 100, browserTimer: false });
  save.updateShootingRange(first.save);
  assert.equal(save.save('manual'), true);
  const loaded = new SaveManager({ storage, now: () => 200, browserTimer: false });
  assert.equal(loaded.state.shootingRange.bestTimeSec, first.save.bestTimeSec);
  assert.equal(loaded.state.shootingRange.bestAccuracy, first.save.bestAccuracy);
  assert.equal(loaded.state.shootingRange.runs, 1);
  // Alte Spielstände ohne Schießstand bleiben gültig.
  const legacy = sanitizeSave({ version: 3, savedAt: 1, player: { x: 0, y: 0, z: 0, cash: 10 } });
  assert.deepEqual(legacy.shootingRange, createDefaultShootingRangeSave());
  assert.equal(sanitizeShootingRangeSave({ bestTimeSec: -5, runs: 'x' }).bestTimeSec, null);
});
