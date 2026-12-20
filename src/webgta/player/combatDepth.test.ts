import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents, WeaponId } from '../core/events.ts';
import { CombatSystem } from './CombatSystem.ts';
import { boxFromCenter, firstWallHit, resolveWallPass, segmentBlocked, type WorldBox } from './collision.ts';
import { COVER_TUNING, coverExposureMultiplier } from './cover.ts';
import {
  BODY_DAMAGE_MULTIPLIER,
  HEADSHOT_DAMAGE_MULTIPLIER,
  THIN_WALL_MAX_THICKNESS,
  WEAPONS,
  WEAPON_ORDER,
  computeSpreadAngle,
} from './playerConfig.ts';
import { TargetRegistry, type DamageTarget } from './targets.ts';
import type { VfxSystem } from '../vfx/VfxSystem.ts';
import { effectiveRecoil, WEAPON_BASE_PRICES } from './equipment.ts';
import { evaluatePurchase, getShopOptions, type ShopContext } from '../gameplay/shopData.ts';
import {
  maxSimultaneousShooters,
  shouldAdvanceOnReload,
  shouldCallPoliceBackup,
} from '../police/tactics.ts';
import {
  GANG_BURST_SHOTS,
  findCoverSpot,
  gangMayFire,
  gangShouldAdvanceOnReload,
  maxGangShooters,
  registerGangShot,
  shouldCallGangBackup,
  tickGangBurst,
  type GangBurstState,
} from '../gangs/gangTactics.ts';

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

function makeTarget(id: string, x: number, y: number, z: number, radius = 0.7, head?: { y: number; r: number }): DamageTarget {
  const target: DamageTarget = {
    id,
    kind: 'npc',
    health: 500,
    maxHealth: 500,
    alive: true,
    center: new THREE.Vector3(x, y, z),
    radius,
  };
  if (head) {
    target.headCenter = new THREE.Vector3(x, head.y, z);
    target.headRadius = head.r;
  }
  return target;
}

function makeCombat(boxes: WorldBox[] = [], onRecoil?: (pitch: number, yaw: number) => void) {
  const bus = new EventBus<WebGtaEvents>();
  const targets = new TargetRegistry(bus);
  const combat = new CombatSystem({
    bus,
    targets,
    vfx: fakeVfx(),
    audio: null,
    boxes,
    callbacks: {
      onRecoil: (pitch, yaw) => onRecoil?.(pitch, yaw),
      onWeaponKick: () => undefined,
      onHitMarker: () => undefined,
    },
  });
  return { combat, targets };
}

function frame(eyeY = 1.6) {
  return {
    eye: new THREE.Vector3(0, eyeY, 0),
    forward: new THREE.Vector3(0, 0, 1),
    right: new THREE.Vector3(1, 0, 0),
    up: new THREE.Vector3(0, 1, 0),
    muzzle: new THREE.Vector3(0, 1.5, 0.4),
    moveFactor: 0,
  };
}

function input(over: Partial<Parameters<CombatSystem['update']>[1]> = {}) {
  return {
    fireHeld: false,
    firePressed: true,
    aimHeld: true,
    reloadPressed: false,
    weaponSlot: 0,
    nextWeaponPressed: false,
    wheel: 0,
    ...over,
  };
}

function warm(combat: CombatSystem, f = frame()): void {
  for (let i = 0; i < 3; i += 1) combat.update(0.05, input({ firePressed: false }), f);
}

test('Kopf- und Körpertreffer: Kopftreffer machen mehr Schaden als Körpertreffer', () => {
  assert.ok(HEADSHOT_DAMAGE_MULTIPLIER > BODY_DAMAGE_MULTIPLIER);
  assert.equal(BODY_DAMAGE_MULTIPLIER, 1);

  // Kopftreffer: Auge auf Kopfhöhe, Ziel mit Kopfkreis.
  const head = makeCombat();
  head.targets.register(makeTarget('npc', 0, 1.0, 12, 0.7, { y: 1.6, r: 0.2 }));
  head.combat.setOwned(['fists', 'sniper']);
  head.combat.equip('sniper');
  warm(head.combat);
  head.combat.update(0.016, input(), frame(1.6));
  const headDamage = 500 - head.targets.get('npc')!.health;

  // Körpertreffer: gleiches Ziel, Auge tiefer (kein Kopfkreis getroffen).
  const body = makeCombat();
  body.targets.register(makeTarget('npc', 0, 1.0, 12, 0.7, { y: 1.6, r: 0.2 }));
  body.combat.setOwned(['fists', 'sniper']);
  body.combat.equip('sniper');
  warm(body.combat);
  body.combat.update(0.016, input(), frame(0.9));
  const bodyDamage = 500 - body.targets.get('npc')!.health;

  assert.ok(bodyDamage > 0, 'Körpertreffer muss treffen');
  assert.ok(headDamage > bodyDamage, 'Kopftreffer macht mehr Schaden');
  const ratio = headDamage / bodyDamage;
  assert.ok(Math.abs(ratio - HEADSHOT_DAMAGE_MULTIPLIER) < 0.05, `Verhältnis ~1,8 (war ${ratio.toFixed(2)})`);
});

test('Sichtlinie: Wände, Mauern und Autos blockieren den Strahl wirklich', () => {
  const wall = boxFromCenter(0, 1.5, 6, 10, 3, 0.4);
  assert.equal(segmentBlocked(0, 1.2, 0, 0, 1.2, 10, [wall]), true, 'Wand blockiert');
  assert.equal(segmentBlocked(0, 1.2, 0, 12, 1.2, 10, [wall]), false, 'Seitlich vorbei ist frei');
  assert.equal(segmentBlocked(0, 1.2, 0, 0, 1.2, 4, [wall]), false, 'Ziel vor der Wand ist sichtbar');
  // Auto als Deckung blockiert ebenfalls.
  const car = boxFromCenter(0, 0.7, 5, 1.9, 1.4, 4.4);
  assert.equal(segmentBlocked(0, 1.0, 0, 0, 1.0, 10, [car]), true);
});

test('Deckung schützt: blind fast voll gedeckt, gezielt halb, frei gar nicht', () => {
  assert.equal(coverExposureMultiplier('none'), 1);
  assert.ok(coverExposureMultiplier('blind') < coverExposureMultiplier('aim'));
  assert.ok(coverExposureMultiplier('aim') < coverExposureMultiplier('none'));
  assert.equal(coverExposureMultiplier('blind'), COVER_TUNING.exposureBlind);
  assert.equal(coverExposureMultiplier('aim'), COVER_TUNING.exposureAim);
});

test('Durchschlag: nur große Kaliber kommen durch dünne Wände, dicke Wände stoppen alle', () => {
  const thin: WorldBox = { minX: -6, maxX: 6, minY: 0, maxY: 4, minZ: 9.9, maxZ: 10.2 };
  const thick: WorldBox = { minX: -6, maxX: 6, minY: 0, maxY: 4, minZ: 9.9, maxZ: 12.4 };
  const hit = firstWallHit(0, 1.6, 0, 0, 0, 1, [thin], 100);
  assert.ok(hit && Math.abs(hit.thickness - 0.3) < 1e-6 && Math.abs(hit.t - 9.9) < 1e-6);

  // Reine Regel: dünne Wand wird mit erlaubtem Durchschlag passiert, dicke nie.
  const pen = resolveWallPass(0, 1.6, 0, 0, 0, 1, [thin], 100, THIN_WALL_MAX_THICKNESS);
  assert.equal(pen.penetrated, true);
  assert.equal(pen.hitWall, false);
  const blocked = resolveWallPass(0, 1.6, 0, 0, 0, 1, [thin], 100, 0);
  assert.equal(blocked.penetrated, false);
  assert.equal(blocked.hitWall, true);
  assert.ok(Math.abs(blocked.hitT - 9.9) < 1e-6);
  const thickPen = resolveWallPass(0, 1.6, 0, 0, 0, 1, [thick], 100, THIN_WALL_MAX_THICKNESS);
  assert.equal(thickPen.penetrated, false, 'Dicke Wand stoppt auch große Kaliber');

  // Kampfsystem: Scharfschütze durchschlägt dünne Wand mit Schadensabzug.
  const sniper = makeCombat([thin]);
  sniper.targets.register(makeTarget('behind', 0, 1.6, 14, 0.6));
  sniper.combat.setOwned(['fists', 'sniper']);
  sniper.combat.equip('sniper');
  warm(sniper.combat);
  sniper.combat.update(0.016, input(), frame());
  const sniperDamage = 500 - sniper.targets.get('behind')!.health;
  assert.ok(sniperDamage > 0, 'Sniper trifft durch die dünne Wand');
  assert.ok(
    Math.abs(sniperDamage - WEAPONS.sniper.damage * (WEAPONS.sniper.penetration ?? 0)) < 0.5,
    `Schaden nach Wand = Schaden × Durchschlag (war ${sniperDamage})`,
  );

  // Pistole (kleines Kaliber) kommt nicht durch.
  const pistol = makeCombat([thin]);
  pistol.targets.register(makeTarget('behind', 0, 1.6, 14, 0.6));
  pistol.combat.setOwned(['fists', 'pistol']);
  pistol.combat.equip('pistol');
  warm(pistol.combat);
  pistol.combat.update(0.016, input(), frame());
  assert.equal(pistol.targets.get('behind')!.health, 500, 'Pistole darf dünne Wand nicht durchschlagen');

  // Scharfschütze kommt nicht durch die dicke Wand.
  const thickShot = makeCombat([thick]);
  thickShot.targets.register(makeTarget('behind', 0, 1.6, 16, 0.6));
  thickShot.combat.setOwned(['fists', 'sniper']);
  thickShot.combat.equip('sniper');
  warm(thickShot.combat);
  thickShot.combat.update(0.016, input(), frame());
  assert.equal(thickShot.targets.get('behind')!.health, 500, 'Dicke Wand blockiert auch den Sniper');

  // Nur große Kaliber haben Durchschlag.
  for (const id of ['sniper', 'marksman', 'rifle', 'carbine', 'revolver', 'magnum'] as const) {
    assert.ok((WEAPONS[id].penetration ?? 0) > 0, `${id}: großes Kaliber muss durchschlagen`);
  }
  for (const id of ['pistol', 'smg', 'pdw', 'mp', 'shotgun', 'doublebarrel'] as const) {
    assert.ok(!((WEAPONS[id].penetration ?? 0) > 0), `${id}: kleines Kaliber darf nicht durchschlagen`);
  }
});

test('Rückstoß und Streuung: Waffe steigt, Dauerfeuer streut stärker', () => {
  const recoils: Array<{ pitch: number; yaw: number }> = [];
  const { combat } = makeCombat([], (pitch, yaw) => recoils.push({ pitch, yaw }));
  combat.setOwned(['fists', 'smg']);
  combat.equip('smg');
  // Waffenwechsel-Abklingzeit (0,12 s) abwarten.
  for (let i = 0; i < 3; i += 1) combat.update(0.05, input({ firePressed: false }), frame());
  combat.update(0.05, input({ firePressed: false, fireHeld: true, aimHeld: false }), frame());
  assert.equal(recoils.length, 1);
  assert.ok(recoils[0]!.pitch > 0, 'Rückstoß geht nach oben');
  const bloomAfterOne = combat.getHudState().spreadBloom;
  assert.ok(bloomAfterOne > 0, 'Erster Schuss baut Streuung auf');
  // Dauerfeuer: weitere Schüsse erhöhen die Streuung.
  for (let i = 0; i < 6; i += 1) {
    combat.update(0.1, input({ firePressed: false, fireHeld: true, aimHeld: false }), frame());
  }
  assert.ok(combat.getHudState().spreadBloom > bloomAfterOne, 'Dauerfeuer streut stärker');
  // Streuungswinkel wächst mit Bloom; Zielen verkleinert ihn.
  const smg = WEAPONS.smg;
  assert.ok(computeSpreadAngle(smg, false, 2, 0) > computeSpreadAngle(smg, false, 0, 0));
  assert.ok(computeSpreadAngle(smg, true, 0, 0) < computeSpreadAngle(smg, false, 0, 0));
  // Griff-Upgrade senkt Rückstoß.
  const plain = effectiveRecoil(WEAPONS.rifle, { equipment: [], upgrades: {} });
  const grip = effectiveRecoil(WEAPONS.rifle, { equipment: [], upgrades: { rifle: ['grip'] } });
  assert.ok(plain.pitch > 0 && grip.pitch < plain.pitch);
  // Schnellfeuer-Waffen haben Rückstoß, Schrot/Sniper deutlich mehr als die Pistole.
  assert.ok(WEAPONS.shotgun.recoilPitch > WEAPONS.pistol.recoilPitch);
  assert.ok(WEAPONS.marksman.recoilPitch > WEAPONS.pistol.recoilPitch);
});

test('Nachladen: blockiert das Feuern, zeigt Fortschritt und füllt das Magazin aus der Reserve', () => {
  const { combat } = makeCombat();
  combat.setOwned(['fists', 'mp']);
  combat.equip('mp');
  const mp = WEAPONS.mp;
  combat.setAmmo('mp', 3, 40);
  const f = frame();
  // Ein Schuss verbraucht Munition (erst Waffenwechsel-Abklingzeit abwarten).
  for (let i = 0; i < 3; i += 1) combat.update(0.05, input({ firePressed: false }), f);
  combat.update(0.05, input({ firePressed: false, fireHeld: true }), f);
  assert.equal(combat.getAmmo('mp').magazine, 2);
  // Nachladen starten.
  combat.update(0.016, input({ firePressed: false, fireHeld: false, reloadPressed: true }), f);
  assert.equal(combat.isReloading, true);
  const hud = combat.getHudState();
  assert.ok(hud.reloading && hud.reloadProgress >= 0 && hud.reloadProgress < 1);
  // Während des Nachladens wird nicht geschossen (Magazin bleibt gleich).
  for (let i = 0; i < 5; i += 1) {
    combat.update(0.05, input({ firePressed: false, fireHeld: true }), f);
  }
  assert.equal(combat.getAmmo('mp').magazine, 2, 'Kein Schuss während des Nachladens');
  // Nach Ablauf der Nachladezeit ist das Magazin voll.
  for (let i = 0; i < 60; i += 1) {
    combat.update(0.05, input({ firePressed: false, fireHeld: false }), f);
  }
  assert.equal(combat.isReloading, false);
  assert.equal(combat.getAmmo('mp').magazine, mp.magazineSize);
  assert.equal(combat.getAmmo('mp').reserve, 40 - (mp.magazineSize - 2));
});

test('Neue Waffen: vier neue Profile (Pistole, MP, Schrot, Gewehr) mit eigenen Werten', () => {
  const all: WeaponId[] = [
    'fists', 'pistol', 'smg', 'shotgun', 'knife', 'bat', 'revolver', 'rifle', 'sniper',
    'molotov', 'grenade', 'flashbang', 'smoke', 'pdw', 'carbine',
    'magnum', 'mp', 'doublebarrel', 'marksman',
  ];
  assert.deepEqual([...WEAPON_ORDER], all);
  for (const id of ['magnum', 'mp', 'doublebarrel', 'marksman'] as const) {
    const def = WEAPONS[id];
    assert.ok(def.name.length >= 3 && def.description.length >= 10, `${id}: Profil unvollständig`);
    assert.ok(def.damage > 0 && def.range > 0 && def.reloadTime > 0 && def.magazineSize > 0, `${id}: Werte fehlen`);
    assert.ok(def.fireInterval > 0 && def.recoilPitch > 0, `${id}: Rückstoß/Feuerrate fehlen`);
  }
  // Donner .45: Pistole mit mehr Schaden als die Kestrel, kleineres Magazin, kein Automatikfeuer.
  assert.equal(WEAPONS.magnum.automatic, false);
  assert.ok(WEAPONS.magnum.damage > WEAPONS.pistol.damage);
  assert.ok(WEAPONS.magnum.magazineSize < WEAPONS.pistol.magazineSize);
  // Borke MP-9: Maschinenpistole, automatisch, mehr Schaden pro Schuss als die Vesper, langsamer.
  assert.ok(WEAPONS.mp.automatic);
  assert.ok(WEAPONS.mp.damage > WEAPONS.smg.damage);
  assert.ok(WEAPONS.mp.fireInterval > WEAPONS.smg.fireInterval);
  assert.ok(WEAPONS.mp.spreadHip < WEAPONS.smg.spreadHip);
  // Kiefer 12: Doppellauf-Schrot, viele Kugeln, winziges Magazin, kurze Reichweite.
  assert.ok(WEAPONS.doublebarrel.pellets > WEAPONS.shotgun.pellets);
  assert.equal(WEAPONS.doublebarrel.magazineSize, 2);
  assert.ok(WEAPONS.doublebarrel.range < WEAPONS.shotgun.range);
  // Reiher M-14: halbautomatisches Gewehr, stärker als der Karabiner, weiter, mit Zielzoom.
  assert.equal(WEAPONS.marksman.automatic, false);
  assert.ok(WEAPONS.marksman.damage > WEAPONS.carbine.damage);
  assert.ok(WEAPONS.marksman.damage < WEAPONS.sniper.damage);
  assert.ok(WEAPONS.marksman.range > WEAPONS.rifle.range);
  assert.ok(WEAPONS.marksman.aimZoom > WEAPONS.carbine.aimZoom);
  // Alle 19 Profile bleiben eindeutig.
  const sigs = new Set(WEAPON_ORDER.map((id) => {
    const d = WEAPONS[id];
    return `${d.kind}|${d.damage}|${d.fireInterval}|${d.magazineSize}|${d.range}|${d.ammoType}|${d.spreadHip}|${d.recoilPitch}|${d.blastRadius ?? 0}|${d.blastDamage ?? 0}|${d.blindSeconds ?? 0}|${d.pellets}|${d.automatic}`;
  }));
  assert.equal(sigs.size, WEAPON_ORDER.length);
});

test('Waffenladen: Preise angepasst, neue Waffen kaufbar, Munition bestellbar', () => {
  // Angepasste Preise (Stand v8.4).
  assert.equal(WEAPON_BASE_PRICES.pistol, 180);
  assert.equal(WEAPON_BASE_PRICES.smg, 380);
  assert.equal(WEAPON_BASE_PRICES.shotgun, 650);
  assert.equal(WEAPON_BASE_PRICES.carbine, 820);
  assert.equal(WEAPON_BASE_PRICES.sniper, 1500);
  assert.equal(WEAPON_BASE_PRICES.magnum, 430);
  assert.equal(WEAPON_BASE_PRICES.mp, 500);
  assert.equal(WEAPON_BASE_PRICES.doublebarrel, 560);
  assert.equal(WEAPON_BASE_PRICES.marksman, 1200);
  assert.ok(WEAPON_BASE_PRICES.sniper > WEAPON_BASE_PRICES.marksman);
  assert.ok(WEAPON_BASE_PRICES.marksman > WEAPON_BASE_PRICES.rifle);
  assert.ok(WEAPON_BASE_PRICES.doublebarrel < WEAPON_BASE_PRICES.shotgun, 'Kurzwaffe ist günstiger als die Schrotflinte');
  assert.ok(WEAPON_BASE_PRICES.magnum > WEAPON_BASE_PRICES.pistol);
  assert.ok(WEAPON_BASE_PRICES.pdw > WEAPON_BASE_PRICES.smg);

  const ammo = {} as Record<WeaponId, { magazine: number; reserve: number }>;
  for (const id of WEAPON_ORDER) ammo[id] = { magazine: 0, reserve: 0 };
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
  const options = getShopOptions('weaponShop', ctx());
  for (const id of ['magnum', 'mp', 'doublebarrel', 'marksman'] as const) {
    const opt = options.find((o) => o.id === `buy:${id}`);
    assert.ok(opt?.enabled, `Kaufoption fehlt: ${id}`);
    assert.equal(opt!.price, WEAPON_BASE_PRICES[id]);
    const bought = evaluatePurchase('weaponShop', `buy:${id}`, ctx());
    assert.ok(bought.ok, `${id}: Kauf muss klappen`);
    if (bought.ok) {
      assert.ok(bought.effect.owned?.includes(id));
      assert.equal(bought.effect.cashDelta, -WEAPON_BASE_PRICES[id]);
      assert.equal(bought.effect.ammo?.magazine, WEAPONS[id].magazineSize);
    }
  }
  // Preis der bestehenden Waffen im Laden folgt der neuen Tabelle (keine alten Sonderpreise).
  const fresh = getShopOptions('weaponShop', ctx({ owned: ['fists'] }));
  assert.equal(fresh.find((o) => o.id === 'buy:pistol')?.price, 180);
  assert.equal(fresh.find((o) => o.id === 'buySmg')?.price, 380);
  assert.equal(fresh.find((o) => o.id === 'buyShotgun')?.price, 650);
  assert.equal(fresh.find((o) => o.id === 'buy:sniper')?.price, 1500);
  // Munition für die neuen Waffen kaufbar.
  const withNew = ctx({ owned: ['fists', 'pistol', 'mp', 'marksman'], ammo: { ...ammo, mp: { magazine: 20, reserve: 0 }, marksman: { magazine: 10, reserve: 0 } } });
  const ammoOptions = getShopOptions('weaponShop', withNew);
  assert.ok(ammoOptions.some((o) => o.id === 'ammo:mp' && o.enabled));
  assert.ok(ammoOptions.some((o) => o.id === 'ammo:marksman' && o.enabled));
});

test('Polizei-KI: rückt bei Nachladen vor, begrenzt gleichzeitige Schützen, ruft Verstärkung', () => {
  assert.ok(maxSimultaneousShooters('low') < maxSimultaneousShooters('high'));
  assert.equal(maxSimultaneousShooters('low'), 2);
  assert.equal(shouldAdvanceOnReload(12, true), true);
  assert.equal(shouldAdvanceOnReload(12, false), false);
  assert.equal(shouldAdvanceOnReload(60, true), false, 'Zu weit weg kein Vorstoß');
  assert.equal(shouldAdvanceOnReload(1.5, true), false, 'Nicht auf Tuchfühlung');
  assert.equal(shouldCallPoliceBackup(2, 1, false, 0), true);
  assert.equal(shouldCallPoliceBackup(1, 1, false, 0), false, 'Erst ab 2 Sternen');
  assert.equal(shouldCallPoliceBackup(2, 0, false, 0), false, 'Ohne Beamte zu Fuß kein Ruf');
  assert.equal(shouldCallPoliceBackup(2, 2, true, 0), false, 'Backup-Streife schon unterwegs');
  assert.equal(shouldCallPoliceBackup(2, 2, false, 5), false, 'Abklingzeit läuft noch');
});

test('Banden-KI: Feuerstöße, Deckung hinter Mauer, Vorstoß beim Nachladen und Verstärkung', () => {
  // Feuerstoß: 3 Schüsse, dann Pause.
  const burst: GangBurstState = { shots: 0, pauseTimer: 0 };
  assert.equal(gangMayFire(burst, true), true);
  assert.equal(gangMayFire(burst, false), false, 'Ohne Sichtlinie kein Schuss');
  for (let i = 0; i < GANG_BURST_SHOTS; i += 1) registerGangShot(burst, () => 0.5);
  assert.equal(gangMayFire(burst, true), false, 'Nach dem Feuerstoß Pause');
  assert.ok(burst.pauseTimer > 1);
  tickGangBurst(burst, burst.pauseTimer + 0.1);
  assert.equal(gangMayFire(burst, true), true, 'Nach der Pause wieder bereit');
  assert.ok(maxGangShooters(true) < maxGangShooters(false));
  assert.equal(gangShouldAdvanceOnReload(12, 9, true), true);
  assert.equal(gangShouldAdvanceOnReload(12, 9, false), false);
  assert.equal(gangShouldAdvanceOnReload(4, 9, true), false, 'Schon nah genug');
  assert.equal(shouldCallGangBackup(1, 4, 0), true);
  assert.equal(shouldCallGangBackup(4, 4, 0), false, 'Gruppe voll');
  assert.equal(shouldCallGangBackup(1, 4, 5), false, 'Abklingzeit läuft');
  assert.equal(shouldCallGangBackup(0, 4, 0), false);

  // Deckung: Mauer zwischen Mitglied (x=2) und Spieler (x=10) → Punkt hinter der Mauer beim Mitglied.
  const wall: WorldBox = { minX: 4, maxX: 5, minY: 0, maxY: 3, minZ: -4, maxZ: 4 };
  const spot = findCoverSpot([wall], 2, 0, 0, 10, 0, 14, 0.5);
  assert.ok(spot, 'Deckung an der Mauer muss gefunden werden');
  assert.ok(spot!.x < 4, 'Deckungspunkt liegt auf der dem Spieler abgewandten Seite');
  assert.ok(segmentBlocked(spot!.x, 1.2, spot!.z, 10, 1.2, 0, [wall]), 'Mauer liegt zwischen Deckung und Spieler');
  // Zu niedrige Kiste (Bordstein) ist keine Deckung.
  const curb: WorldBox = { minX: 4, maxX: 5, minY: 0, maxY: 0.4, minZ: -4, maxZ: 4 };
  assert.equal(findCoverSpot([curb], 2, 0, 0, 10, 0, 14, 0.5), null);
  // Keine Box in der Nähe → keine Deckung.
  assert.equal(findCoverSpot([], 2, 0, 0, 10, 0, 14, 0.5), null);
});
