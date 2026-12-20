import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents, WeaponId } from '../core/events.ts';
import {
  AMMO_PICKUP_AMOUNTS,
  WEAPONS,
  WEAPON_ORDER,
  QUICK_SLOTS,
  canStealthTakedown,
  isBehindTarget,
  isGun,
  isMelee,
  isThrowable,
  meleeComboDamage,
  usesAmmo,
} from './playerConfig.ts';
import {
  EQUIPMENT,
  effectiveAimZoom,
  effectiveMagazineSize,
  effectiveMaxReserve,
  effectivePickupAmount,
  effectiveRecoil,
  effectiveSpreadMultiplier,
  hasSilencer,
  mitigateIncomingDamage,
  upgradePrice,
} from './equipment.ts';
import {
  blastDamageAt,
  computeThrowArc,
  fuseAfterImpact,
  launchVelocity,
} from './Throwables.ts';
import { sanitizeSave } from '../save/SaveManager.ts';
import { evaluatePurchase, getShopOptions, type ShopContext } from '../gameplay/shopData.ts';

const ALL_IDS: WeaponId[] = [
  'fists', 'pistol', 'smg', 'shotgun', 'knife', 'bat',
  'revolver', 'rifle', 'sniper', 'molotov', 'grenade', 'flashbang',
  'smoke', 'pdw', 'carbine', 'magnum', 'mp', 'doublebarrel', 'marksman',
];

test('Waffenprofile: alle 19 Waffen haben ein vollständiges, eigenes Profil', () => {
  assert.deepEqual([...WEAPON_ORDER], ALL_IDS);
  assert.deepEqual([...QUICK_SLOTS], ['fists', 'pistol', 'smg', 'shotgun']);
  const seen = new Set<string>();
  for (const id of ALL_IDS) {
    const def = WEAPONS[id];
    assert.ok(def, `${id}: fehlt`);
    assert.ok(def.name.length >= 3, `${id}: Name fehlt`);
    assert.ok(def.description.length >= 10, `${id}: Beschreibung fehlt`);
    if (isThrowable(id)) assert.ok(def.damage >= 0, `${id}: Schaden`);
    else assert.ok(def.damage > 0, `${id}: Schaden`);
    assert.ok(def.range > 0, `${id}: Reichweite`);
    assert.ok(def.fireInterval > 0, `${id}: Feuerrate`);
    assert.ok(def.ammoType.length >= 2, `${id}: Munitionstyp`);
    if (isGun(id)) assert.ok(def.reloadTime > 0, `${id}: Nachladezeit`);
    else assert.ok(def.reloadTime >= 0, `${id}: Nachladezeit`);
    const sig = `${def.kind}|${def.damage}|${def.fireInterval}|${def.spreadHip}|${def.magazineSize}|${def.reloadTime}|${def.recoilPitch}|${def.range}|${def.ammoType}|${def.blastRadius ?? 0}|${def.blastDamage ?? 0}|${def.blindSeconds ?? 0}|${def.pellets}|${def.automatic}`;
    assert.ok(!seen.has(sig), `${id}: Profil doppelt`);
    seen.add(sig);
  }
  // Schrotflinte: viele Kugeln, SMG: automatisch, Sniper: starkes Zielfernrohr, Revolver: Trommel.
  assert.ok(WEAPONS.shotgun.pellets > 1);
  assert.ok(WEAPONS.smg.automatic);
  assert.ok(WEAPONS.sniper.aimZoom > WEAPONS.pistol.aimZoom);
  assert.ok(WEAPONS.revolver.magazineSize <= 8);
  assert.ok(WEAPONS.rifle.damage > WEAPONS.smg.damage);
  // Wurfwaffen und Nahkampf sind korrekt einsortiert.
  for (const id of ['molotov', 'grenade', 'flashbang', 'smoke'] as const) assert.ok(isThrowable(id));
  for (const id of ['fists', 'knife', 'bat'] as const) assert.ok(isMelee(id));
  assert.ok(isGun('sniper') && isGun('shotgun'));
  assert.ok(!usesAmmo('knife') && !usesAmmo('bat') && usesAmmo('rifle'));
  assert.ok((WEAPONS.molotov.blastRadius ?? 0) > 0 && (WEAPONS.grenade.blastDamage ?? 0) > 0);
  assert.ok((WEAPONS.flashbang.blindSeconds ?? 0) > 0 && (WEAPONS.flashbang.blastRadius ?? 0) > 0);
  assert.ok((WEAPONS.smoke.smokeSeconds ?? 0) > 0 && (WEAPONS.smoke.blastRadius ?? 0) > 0);
  assert.ok(WEAPONS.pdw.automatic && WEAPONS.pdw.fireInterval < WEAPONS.smg.fireInterval);
  assert.ok(!WEAPONS.carbine.automatic && WEAPONS.carbine.damage > WEAPONS.pistol.damage);
  for (const id of ALL_IDS) {
    assert.ok(typeof AMMO_PICKUP_AMOUNTS[id] === 'number' && AMMO_PICKUP_AMOUNTS[id] >= 0, `${id}: Aufsammelmenge`);
  }
});

test('Nahkampf: Kombo-Finisher und Stealth-Takedown nur von hinten mit Messer', () => {
  const bat = WEAPONS.bat;
  assert.equal(meleeComboDamage(bat, 0, false), bat.damage);
  assert.ok(meleeComboDamage(bat, 2, true) > bat.damage, 'Finisher muss stärker sein');
  // Blickrichtungen gleich = Angreifer schaut dem Ziel in den Rücken.
  assert.ok(isBehindTarget(Math.PI, Math.PI), 'Angreifer hinter dem Ziel');
  assert.ok(!isBehindTarget(0, Math.PI), 'Angreifer vor dem Ziel');
  const behind = { facingYaw: Math.PI, aware: false, alive: true };
  const facingMe = { facingYaw: Math.PI, aware: false, alive: true };
  assert.ok(canStealthTakedown('knife', Math.PI, behind));
  assert.ok(!canStealthTakedown('knife', 0, facingMe));
  assert.ok(!canStealthTakedown('bat', Math.PI, behind), 'Nur das Messer kann Takedown');
  assert.ok(!canStealthTakedown('knife', Math.PI, { ...behind, aware: true }), 'Waches Ziel nicht');
  assert.ok(!canStealthTakedown('knife', Math.PI, { ...behind, alive: false }), 'Totes Ziel nicht');
});

test('Munition und Magazine: Upgrades und Taschen verändern Magazin, Reserve und Rückstoß', () => {
  const rifle = WEAPONS.rifle;
  const empty = { equipment: [], upgrades: {} };
  const withMag = { equipment: [], upgrades: { rifle: ['mag'] as const } };
  assert.equal(effectiveMagazineSize(rifle, empty), rifle.magazineSize);
  assert.ok(effectiveMagazineSize(rifle, withMag) > rifle.magazineSize);

  const thomas = { equipment: ['ammoBelt', 'ammoPouch'] as const, upgrades: {} };
  assert.ok(effectiveMaxReserve(rifle, thomas) > effectiveMaxReserve(rifle, empty));
  assert.ok(effectivePickupAmount('pistol', 6, { equipment: ['ammoPouch'], upgrades: {} }) > 6);

  const withGrip = { equipment: [], upgrades: { rifle: ['grip'] as const } };
  const r0 = effectiveRecoil(rifle, empty);
  const r1 = effectiveRecoil(rifle, withGrip);
  assert.ok(Math.abs(r1.pitch) < Math.abs(r0.pitch), 'Griff senkt Rückstoß');
  assert.ok(effectiveSpreadMultiplier('rifle', withGrip) < 1, 'Griff senkt Streuung');
  assert.ok(effectiveAimZoom(WEAPONS.sniper, { equipment: [], upgrades: { sniper: ['scope'] } }) >= WEAPONS.sniper.aimZoom);
  assert.ok(hasSilencer({ equipment: [], upgrades: { pistol: ['silencer'] } }, 'pistol'));
  assert.ok(!hasSilencer(empty, 'pistol'));
});

test('Ausrüstung: Weste, Helm, Preise und Schadensmilderung', () => {
  assert.ok(EQUIPMENT.vest.price > 0 && EQUIPMENT.helmet.price > 0);
  assert.ok(EQUIPMENT.nightVision.price > EQUIPMENT.flashlight.price);
  const full = mitigateIncomingDamage(20, ['helmet']);
  assert.ok(Math.abs(full.amount - 16) < 1e-9);
  assert.ok(Math.abs(full.absorbed - 4) < 1e-9);
  const none = mitigateIncomingDamage(20, []);
  assert.equal(none.amount, 20);
  assert.equal(none.absorbed, 0);
  assert.ok(mitigateIncomingDamage(1, ['helmet']).amount >= 1, 'Nie unter 1 Schaden');
  assert.ok(upgradePrice('rifle', 'silencer') > 0);
});

test('Wurfwaffen: Bogen, Einschlag und Explosionsschaden', () => {
  const v = launchVelocity({ x: 0, y: 0, z: 1 });
  assert.ok(v.z > 0 && v.y > 0, 'Wurf geht nach vorn und leicht nach oben');
  const arc = computeThrowArc({ x: 0, y: 1.5, z: 0 }, v);
  assert.ok(arc.length >= 3, 'Bogen hat Punkte');
  assert.ok(arc[arc.length - 1]!.z > 2, 'Bogen fliegt nach vorn');
  assert.ok(arc.some((p) => p.y > 1.5), 'Bogen steigt an');
  for (let i = 1; i < arc.length; i += 1) assert.ok(arc[i]!.z >= arc[i - 1]!.z - 1e-6, 'Bogen fällt nicht zurück');
  assert.equal(blastDamageAt(80, 5, 0), 80);
  assert.ok(blastDamageAt(80, 5, 2.5) < 80 && blastDamageAt(80, 5, 2.5) > 0);
  assert.equal(blastDamageAt(80, 5, 6), 0);
  assert.equal(fuseAfterImpact('molotov', 1.1), 0, 'Molotow zerbricht sofort');
  assert.ok(fuseAfterImpact('grenade', 0.7) > 0);
});

test('Shop: Waffen, Munition, Upgrades und Rüstung kaufen', () => {
  const ammo = {} as Record<WeaponId, { magazine: number; reserve: number }>;
  for (const id of ALL_IDS) {
    ammo[id] = { magazine: 0, reserve: 0 };
  }
  const ctx = (over: Partial<ShopContext> = {}): ShopContext => ({
    cash: 5000,
    health: 100,
    maxHealth: 100,
    vehicle: null,
    wantedHeat: 0,
    weaponId: 'pistol',
    owned: ['fists', 'pistol'],
    ammo,
    ...over,
  });

  const opts = getShopOptions('weaponShop', ctx());
  for (const id of ['knife', 'bat', 'revolver', 'rifle', 'sniper', 'molotov', 'grenade', 'flashbang', 'smoke', 'pdw', 'carbine', 'magnum', 'mp', 'doublebarrel', 'marksman'] as const) {
    const opt = opts.find((o) => o.id === `buy:${id}`);
    assert.ok(opt, `Kaufoption fehlt: ${id}`);
    assert.ok(opt.enabled, `Kaufoption deaktiviert: ${id}`);
  }
  for (const id of ['vest', 'helmet', 'ammoBelt', 'ammoPouch', 'flashlight', 'nightVision'] as const) {
    assert.ok(opts.some((o) => o.id === `equip:${id}`), `Ausrüstung fehlt: ${id}`);
  }
  const withRifle = ctx({ owned: ['fists', 'pistol', 'rifle'] });
  const rifleOpts = getShopOptions('weaponShop', withRifle);
  assert.ok(rifleOpts.some((o) => o.id === 'upgrade:rifle:scope'));
  assert.ok(rifleOpts.some((o) => o.id === 'upgrade:pistol:silencer'));
  assert.ok(rifleOpts.some((o) => o.id === 'ammo:rifle'));

  const buyRifle = evaluatePurchase('weaponShop', 'buy:rifle', ctx());
  assert.ok(buyRifle.ok);
  if (buyRifle.ok) {
    assert.ok(buyRifle.effect.owned?.includes('rifle'));
    assert.ok(buyRifle.effect.cashDelta < 0);
  }
  const buyVest = evaluatePurchase('weaponShop', 'equip:vest', ctx({ cash: 400 }));
  assert.ok(buyVest.ok);
  if (buyVest.ok) {
    assert.deepEqual(buyVest.effect.equipment, ['vest']);
    assert.equal(buyVest.effect.armor, 100);
  }
  const buyUpgrade = evaluatePurchase('weaponShop', 'upgrade:rifle:scope', ctx({ owned: ['fists', 'pistol', 'rifle'] }));
  assert.ok(buyUpgrade.ok);
  if (buyUpgrade.ok) assert.deepEqual(buyUpgrade.effect.upgrade, { weaponId: 'rifle', upgrade: 'scope' });
  const poor = evaluatePurchase('weaponShop', 'buy:sniper', ctx({ cash: 10 }));
  assert.ok(!poor.ok, 'Zu wenig Geld muss ablehnen');
  const buyAmmo = evaluatePurchase('weaponShop', 'ammo:smg', ctx({ cash: 100, owned: ['fists', 'pistol', 'smg'] }));
  assert.ok(buyAmmo.ok);
});

test('Save: nebelhafen.save.v1 bleibt additiv ladbar, Ausrüstung wird sauber übernommen', () => {
  const oldSave = {
    version: 2,
    savedAt: 123,
    player: { x: 1, y: 0.16, z: 2, yaw: 0, cash: 250, health: 100, armor: 40 },
    weapons: {
      active: 'pistol',
      owned: ['fists', 'pistol', 'smg'],
      slots: { pistol: { magazine: 12, reserve: 24 }, smg: { magazine: 30, reserve: 60 } },
    },
  };
  const loaded = sanitizeSave(oldSave);
  assert.equal(loaded.player.cash, 250);
  assert.deepEqual(loaded.weapons.owned, ['fists', 'pistol', 'smg']);
  assert.deepEqual(loaded.equipment.owned, []);
  assert.deepEqual(loaded.equipment.upgrades, {});
  for (const id of ALL_IDS) assert.ok(loaded.weapons.slots[id], `Slot fehlt: ${id}`);

  const newer = sanitizeSave({
    ...oldSave,
    equipment: { owned: ['vest', 'helmet', 'quatsch', 'nightVision'], upgrades: { rifle: ['scope', 'mag', 'falsch'], pistol: ['silencer'] } },
  });
  assert.deepEqual(newer.equipment.owned, ['vest', 'helmet', 'nightVision']);
  assert.deepEqual(newer.equipment.upgrades.rifle, ['scope', 'mag']);
  assert.deepEqual(newer.equipment.upgrades.pistol, ['silencer']);

  // EventBus bleibt typkompatibel (nur zur Sicherheit, ungenutzt erlaubt).
  assert.ok(new EventBus<WebGtaEvents>());
});
