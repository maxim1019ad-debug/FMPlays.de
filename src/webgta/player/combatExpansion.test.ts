import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents, WeaponId } from '../core/events.ts';
import { CombatSystem } from './CombatSystem.ts';
import { TargetRegistry } from './targets.ts';
import {
  WEAPONS,
  WEAPON_ORDER,
  computeSpreadAngle,
  createInitialWeaponStates,
} from './playerConfig.ts';
import {
  effectiveAimZoom,
  effectiveMagazineSize,
  effectiveMaxReserve,
  upgradePrice,
} from './equipment.ts';
import {
  DRIVE_BY_DAMAGE_MULTIPLIER,
  DRIVE_BY_WEAPONS,
  canDriveByVehicle,
  canDriveByWeapon,
  driveByAimDirection,
  driveBySpreadAngle,
  firstDriveByWeapon,
  nextDriveByWeapon,
  pickDriveByTarget,
} from './driveBy.ts';
import { COVER_TUNING, coverSpreadMultiplier } from './cover.ts';
import { damageFlashStrength, relativeDamageAngle } from './damageIndicator.ts';
import { fuseAfterImpact, Throwables } from './Throwables.ts';
import { sanitizeSave } from '../save/SaveManager.ts';
import { AMMO_PRICES, evaluatePurchase, getShopOptions, type ShopContext } from '../gameplay/shopData.ts';
import {
  OFFICER_BURST_PAUSE_SEC,
  OFFICER_BURST_SHOTS,
  carDriveByDamage,
  flankDirection,
  officerMayFire,
  registerOfficerShot,
  shouldCarDriveBy,
  tickOfficerBurst,
  type BurstState,
} from '../police/tactics.ts';
import type { VfxSystem } from '../vfx/VfxSystem.ts';

/** Minimaler VFX-Ersatz: zeichnet nur auf, was aufgerufen wurde. */
function fakeVfx(): VfxSystem & { calls: string[] } {
  const calls: string[] = [];
  const record = (name: string) => () => {
    calls.push(name);
  };
  const vfx = {
    calls,
    spawnSmoke: record('smoke'),
    spawnMuzzleFlash: record('muzzle'),
    spawnSpark: record('spark'),
    spawnTracer: record('tracer'),
    spawnBulletHole: record('hole'),
    spawnShell: record('shell'),
    spawnExplosion: record('explosion'),
    spawnFire: record('fire'),
  };
  return vfx as unknown as VfxSystem & { calls: string[] };
}

interface TestTarget {
  id: string;
  kind: 'npc';
  health: number;
  maxHealth: number;
  alive: boolean;
  center: THREE.Vector3;
  radius: number;
}

function addTarget(registry: TargetRegistry, id: string, x: number, y: number, z: number): TestTarget {
  const target: TestTarget = {
    id,
    kind: 'npc',
    health: 100,
    maxHealth: 100,
    alive: true,
    center: new THREE.Vector3(x, y, z),
    radius: 0.7,
  };
  registry.register(target);
  return target;
}

function makeCombat(vfx = fakeVfx()) {
  const bus = new EventBus<WebGtaEvents>();
  const targets = new TargetRegistry(bus);
  const combat = new CombatSystem({
    bus,
    targets,
    vfx,
    audio: null,
    boxes: [],
    callbacks: {
      onRecoil: () => undefined,
      onWeaponKick: () => undefined,
      onHitMarker: () => undefined,
    },
  });
  return { bus, targets, combat, vfx };
}

test('Neue Waffen: PDW, Karabiner und Rauchgranate haben eigene Profile und Balance', () => {
  for (const id of ['pdw', 'carbine', 'smoke'] as const) {
    assert.ok(WEAPON_ORDER.includes(id), `${id} fehlt in WEAPON_ORDER`);
    assert.ok(WEAPONS[id], `${id}: Profil fehlt`);
  }
  // Wespe P-9: schneller als die Vesper, weniger Schaden und Rückstoß, mobiles Magazin.
  assert.ok(WEAPONS.pdw.automatic);
  assert.ok(WEAPONS.pdw.fireInterval < WEAPONS.smg.fireInterval, 'PDW muss schneller feuern');
  assert.ok(WEAPONS.pdw.damage < WEAPONS.smg.damage, 'PDW macht pro Schuss weniger Schaden');
  assert.ok(WEAPONS.pdw.recoilPitch < WEAPONS.smg.recoilPitch, 'PDW hat weniger Rückstoß');
  assert.ok(WEAPONS.pdw.spreadHip < WEAPONS.smg.spreadHip, 'PDW streut aus der Hüfte weniger');
  assert.ok(WEAPONS.pdw.reloadTime < WEAPONS.smg.reloadTime, 'PDW lädt schneller nach');
  assert.ok(WEAPONS.pdw.range < WEAPONS.rifle.range);
  // Luchs K-5: halbautomatisch, stärker als Pistole, präziser als Sturmgewehr, Magazin kleiner.
  assert.equal(WEAPONS.carbine.automatic, false);
  assert.ok(WEAPONS.carbine.damage > WEAPONS.pistol.damage);
  assert.ok(WEAPONS.carbine.damage < WEAPONS.sniper.damage);
  assert.ok(WEAPONS.carbine.spreadAim < WEAPONS.rifle.spreadAim);
  assert.ok(WEAPONS.carbine.magazineSize < WEAPONS.rifle.magazineSize);
  // Rauchgranate: kein Schaden, aber Radius und Dauer.
  assert.equal(WEAPONS.smoke.kind, 'throwable');
  assert.equal(WEAPONS.smoke.blastDamage, 0);
  assert.ok((WEAPONS.smoke.smokeSeconds ?? 0) >= 5);
  assert.ok((WEAPONS.smoke.blastRadius ?? 0) >= 5);
  assert.ok(fuseAfterImpact('smoke', 1.1) > 0, 'Rauchgranate zündet nach Aufprall kurz später');
  // Bestehende Balance bleibt unangetastet.
  assert.equal(WEAPONS.pistol.damage, 22);
  assert.equal(WEAPONS.shotgun.pellets, 8);
  assert.equal(WEAPONS.sniper.damage, 140);
  assert.equal(WEAPONS.rifle.damage, 26);
  // Alle 15 Profile bleiben eindeutig.
  const sigs = new Set(
    WEAPON_ORDER.map((id) => {
      const d = WEAPONS[id];
      return `${d.kind}|${d.damage}|${d.fireInterval}|${d.magazineSize}|${d.range}|${d.ammoType}|${d.blastRadius ?? 0}|${d.blastDamage ?? 0}|${d.smokeSeconds ?? 0}|${d.blindSeconds ?? 0}`;
    }),
  );
  assert.equal(sigs.size, WEAPON_ORDER.length);
});

test('Munition & Zielzoom: neue Waffen laden korrekt, Scharfschütze zoomt per Visier', () => {
  const states = createInitialWeaponStates();
  assert.equal(states.pdw.magazine, WEAPONS.pdw.magazineSize);
  assert.equal(states.carbine.magazine, WEAPONS.carbine.magazineSize);
  assert.equal(states.smoke.magazine, 0);
  assert.ok(states.smoke.reserve > 0);
  const empty = { equipment: [], upgrades: {} };
  assert.ok(effectiveMaxReserve(WEAPONS.pdw, empty) > 0);
  assert.ok(effectiveMagazineSize(WEAPONS.carbine, { equipment: [], upgrades: { carbine: ['mag'] } }) > WEAPONS.carbine.magazineSize);

  // Zielfernrohr: Rechte Maustaste / Zielknopf zoomt (Sniper 4×, mit Visier-Upgrade 8×).
  assert.equal(effectiveAimZoom(WEAPONS.sniper, empty), 4);
  assert.equal(effectiveAimZoom(WEAPONS.sniper, { equipment: [], upgrades: { sniper: ['scope'] } }), 8);
  assert.ok(effectiveAimZoom(WEAPONS.carbine, empty) > 1, 'Karabiner zoomt beim Zielen');
  assert.ok(effectiveAimZoom(WEAPONS.carbine, empty) < effectiveAimZoom(WEAPONS.sniper, empty));
  assert.ok(upgradePrice('pdw', 'scope') > 0);

  // Streuung: Zielen verringert die Streuung, Bewegen erhöht sie.
  for (const id of ['pdw', 'carbine'] as const) {
    const hip = computeSpreadAngle(WEAPONS[id], false, 0, 0);
    const aim = computeSpreadAngle(WEAPONS[id], true, 0, 0);
    const moving = computeSpreadAngle(WEAPONS[id], false, 0, 1);
    assert.ok(aim < hip, `${id}: Zielen senkt Streuung`);
    assert.ok(moving > hip, `${id}: Bewegung erhöht Streuung`);
  }
});

test('Ammu-Shop: neue Waffen, Munition und Preise kaufbar', () => {
  const all: WeaponId[] = ['fists', 'pistol', 'smg', 'shotgun', 'knife', 'bat', 'revolver', 'rifle', 'sniper', 'molotov', 'grenade', 'flashbang', 'smoke', 'pdw', 'carbine', 'magnum', 'mp', 'doublebarrel', 'marksman'];
  const ammo = {} as Record<WeaponId, { magazine: number; reserve: number }>;
  for (const id of all) ammo[id] = { magazine: 0, reserve: 0 };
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
  for (const id of ['smoke', 'pdw', 'carbine'] as const) {
    const opt = options.find((o) => o.id === `buy:${id}`);
    assert.ok(opt && opt.enabled, `Kauf fehlt: ${id}`);
    assert.ok(opt.price > 0, `${id}: Preis fehlt`);
  }
  assert.ok((options.find((o) => o.id === 'buy:pdw')?.price ?? 0) > (options.find((o) => o.id === 'buy:smg')?.price ?? 0));
  assert.ok((options.find((o) => o.id === 'buy:carbine')?.price ?? 0) < (options.find((o) => o.id === 'buy:sniper')?.price ?? 0));
  assert.ok(AMMO_PRICES.smoke > 0 && AMMO_PRICES.pdw > 0 && AMMO_PRICES.carbine > 0);

  const buyPdw = evaluatePurchase('weaponShop', 'buy:pdw', ctx());
  assert.ok(buyPdw.ok);
  if (buyPdw.ok) {
    assert.ok(buyPdw.effect.owned?.includes('pdw'));
    assert.equal(buyPdw.effect.ammo?.weaponId, 'pdw');
    assert.equal(buyPdw.effect.ammo?.magazine, WEAPONS.pdw.magazineSize);
    assert.equal(buyPdw.effect.equip, 'pdw');
  }
  const buySmoke = evaluatePurchase('weaponShop', 'buy:smoke', ctx());
  assert.ok(buySmoke.ok);
  if (buySmoke.ok) assert.equal(buySmoke.effect.ammo?.reserve, 3, 'Wurfwaffen kommen mit 3 Stück');
  const buyCarbine = evaluatePurchase('weaponShop', 'buy:carbine', ctx({ cash: 200 }));
  assert.ok(!buyCarbine.ok, 'Zu wenig Geld muss ablehnen');
  const buyAmmo = evaluatePurchase('weaponShop', 'ammo:pdw', ctx({ owned: ['fists', 'pistol', 'pdw'] }));
  assert.ok(buyAmmo.ok);
});

test('Save-Migration: nebelhafen.save.v1 lädt weiter, neue Waffen-Slots kommen additiv dazu', () => {
  const oldSave = {
    version: 2,
    savedAt: 5,
    player: { x: 1, y: 0.16, z: 2, heading: 0, cash: 250, health: 100, armor: 40 },
    weapons: { active: 'pistol', owned: ['fists', 'pistol', 'smg'], slots: { pistol: { magazine: 12, reserve: 24 } } },
  };
  const loaded = sanitizeSave(oldSave);
  assert.deepEqual(loaded.weapons.owned, ['fists', 'pistol', 'smg']);
  assert.equal(loaded.weapons.slots.pdw.reserve, 96);
  assert.equal(loaded.weapons.slots.carbine.magazine, 12);
  assert.equal(loaded.weapons.slots.smoke.reserve, 2);
  assert.ok(!loaded.weapons.owned.includes('pdw'));

  const withNew = sanitizeSave({
    ...oldSave,
    weapons: {
      active: 'pdw',
      owned: ['fists', 'pistol', 'pdw', 'carbine', 'smoke', 'unfug'],
      slots: { pdw: { magazine: 20, reserve: 50 }, carbine: { magazine: 10, reserve: 30 }, smoke: { magazine: 0, reserve: 4 } },
    },
  });
  assert.deepEqual(withNew.weapons.owned, ['fists', 'pistol', 'pdw', 'carbine', 'smoke']);
  assert.equal(withNew.weapons.active, 'pdw');
  assert.equal(withNew.weapons.slots.pdw.magazine, 20);
  assert.equal(withNew.weapons.slots.carbine.reserve, 30);
  assert.equal(withNew.weapons.slots.smoke.reserve, 4);
});

test('Drive-by: nur Pistole/Revolver/SMG/PDW in Autos, nicht Schrotflinte/Sniper/Boot/Flugzeug', () => {
  assert.deepEqual([...DRIVE_BY_WEAPONS], ['pistol', 'revolver', 'smg', 'pdw']);
  for (const id of ['pistol', 'revolver', 'smg', 'pdw'] as const) assert.ok(canDriveByWeapon(id), `${id} muss erlaubt sein`);
  for (const id of ['fists', 'knife', 'bat', 'shotgun', 'rifle', 'sniper', 'molotov', 'grenade', 'flashbang', 'smoke', 'carbine'] as const) {
    assert.ok(!canDriveByWeapon(id), `${id} darf kein Drive-by sein`);
  }
  for (const cat of ['car', 'pickup', 'truck', 'bus', 'construction', undefined, null]) {
    assert.ok(canDriveByVehicle(cat), `${String(cat)} muss Drive-by erlauben`);
  }
  for (const cat of ['bike', 'bicycle', 'trailer', 'train', 'boat', 'aircraft', 'heli', 'plane']) {
    assert.ok(!canDriveByVehicle(cat), `${String(cat)} darf kein Drive-by erlauben`);
  }
  assert.equal(nextDriveByWeapon(['fists', 'pistol', 'shotgun', 'pdw'], 'pistol'), 'pdw');
  assert.equal(nextDriveByWeapon(['fists', 'pistol', 'shotgun', 'pdw'], 'pdw'), 'pistol');
  assert.equal(nextDriveByWeapon(['fists', 'shotgun'], 'shotgun'), null);
  assert.equal(firstDriveByWeapon(['fists', 'shotgun', 'smg']), 'smg');
  // Streuung steigt mit Tempo.
  assert.ok(driveBySpreadAngle('smg', 20, false) > driveBySpreadAngle('smg', 0, false));
  assert.ok(driveBySpreadAngle('smg', 0, true) < driveBySpreadAngle('smg', 0, false));
  // Richtung: zum Ziel oder in Fahrtrichtung.
  const toTarget = driveByAimDirection({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 5 }, { x: 1, y: 0, z: 0 });
  assert.ok(Math.abs(toTarget.z - 1) < 1e-6);
  const straight = driveByAimDirection({ x: 0, y: 0, z: 0 }, null, { x: 0, y: 0, z: 2 });
  assert.ok(Math.abs(straight.z - 1) < 1e-6);
});

test('Drive-by: Munitionsverbrauch, Treffer, Auto-Ziel und Beschränkungen im Kampfsystem', () => {
  const { combat, targets } = makeCombat();
  combat.setOwned(['fists', 'pistol', 'smg', 'shotgun', 'sniper']);
  combat.equip('pistol');
  combat.setAmmo('pistol', 5, 24);
  const target = addTarget(targets, 't1', 8, 1, 4);

  // Auto-Ziel findet das Ziel rechts vor dem Auto.
  const eye = new THREE.Vector3(0, 1.15, 0);
  const forward = new THREE.Vector3(0, 0, 1);
  const right = new THREE.Vector3(1, 0, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const muzzle = new THREE.Vector3(1.2, 1, 0);
  const picked = pickDriveByTarget(eye, forward, targets.getTargets(), []);
  assert.ok(picked, 'Auto-Ziel muss das Ziel finden');
  assert.equal(picked?.target.id, 't1');

  const ctx = {
    eye,
    forward,
    right,
    up,
    muzzle,
    speed: 6,
    vehicleAllowed: true,
    aimPoint: picked!.point,
  };
  // Pistole ist halbautomatisch: feuerPressed löst einen Schuss aus.
  assert.equal(
    combat.updateDriveBy(0.016, { firePressed: true, fireHeld: true, aimHeld: false, reloadPressed: false, nextWeaponPressed: false, wheel: 0 }, ctx),
    true,
  );
  assert.equal(combat.getAmmo('pistol').magazine, 4, 'Drive-by verbraucht eigene Munition');
  assert.ok(target.health < 100, 'Drive-by muss das Ziel treffen');
  assert.ok(target.health >= 100 - WEAPONS.pistol.damage * DRIVE_BY_DAMAGE_MULTIPLIER, 'Schaden mit Drive-by-Faktor');

  // Abklingzeit: direkt danach kein zweiter Schuss.
  assert.equal(
    combat.updateDriveBy(0.01, { firePressed: true, fireHeld: true, aimHeld: false, reloadPressed: false, nextWeaponPressed: false, wheel: 0 }, ctx),
    false,
  );

  // Schrotflinte ist im Fahrzeug gesperrt.
  combat.equip('shotgun');
  combat.setAmmo('shotgun', 6, 12);
  assert.equal(
    combat.updateDriveBy(1, { firePressed: true, fireHeld: true, aimHeld: false, reloadPressed: false, nextWeaponPressed: false, wheel: 0 }, ctx),
    false,
  );
  assert.equal(combat.getAmmo('shotgun').magazine, 6, 'gesperrte Waffe darf keine Munition verbrauchen');

  // Erlaubte Waffe, aber Fahrzeug nicht erlaubt (z. B. Boot): kein Schuss.
  combat.equip('pistol');
  assert.equal(
    combat.updateDriveBy(1, { firePressed: true, fireHeld: true, aimHeld: false, reloadPressed: false, nextWeaponPressed: false, wheel: 0 }, { ...ctx, vehicleAllowed: false }),
    false,
  );
  assert.equal(combat.getAmmo('pistol').magazine, 4);

  // Waffe wechseln im Auto springt nur zwischen erlaubten Waffen.
  combat.equip('pistol');
  combat.updateDriveBy(0.01, { firePressed: false, fireHeld: false, aimHeld: false, reloadPressed: false, nextWeaponPressed: true, wheel: 0 }, ctx);
  assert.equal(combat.weaponId, 'smg', 'Weiterwechseln überspringt Schrotflinte und Scharfschütze');
});

test('Nachladen: Ereignis für den sichtbaren Balken und volle Magazinauffüllung', () => {
  const { bus, combat } = makeCombat();
  combat.setOwned(['fists', 'pistol', 'shotgun', 'pdw']);
  combat.equip('pistol');
  combat.setAmmo('pistol', 2, 24);
  const events: Array<{ reloading: boolean; durationSec: number }> = [];
  bus.on('onReload', (e) => events.push({ reloading: e.reloading, durationSec: e.durationSec }));
  const frame = {
    eye: new THREE.Vector3(0, 1.6, 0),
    forward: new THREE.Vector3(0, 0, 1),
    right: new THREE.Vector3(1, 0, 0),
    up: new THREE.Vector3(0, 1, 0),
    muzzle: new THREE.Vector3(0.2, 1.4, 0.4),
    moveFactor: 0,
  };
  const input = { fireHeld: false, firePressed: false, aimHeld: false, reloadPressed: true, weaponSlot: 0, nextWeaponPressed: false, wheel: 0 };
  combat.update(0.016, input, frame);
  assert.equal(combat.isReloading, true);
  assert.equal(events.length, 1);
  assert.equal(events[0]!.reloading, true);
  assert.equal(events[0]!.durationSec, WEAPONS.pistol.reloadTime);
  // Nach Ablauf der Nachladezeit ist das Magazin voll und das Ende wird gemeldet.
  for (let i = 0; i < 40; i += 1) combat.update(0.05, { ...input, reloadPressed: false }, frame);
  assert.equal(combat.isReloading, false);
  assert.equal(combat.getAmmo('pistol').magazine, WEAPONS.pistol.magazineSize);
  assert.equal(combat.getAmmo('pistol').reserve, 24 - (WEAPONS.pistol.magazineSize - 2));
  assert.ok(events.some((e) => e.reloading === false), 'Ende des Nachladens muss gemeldet werden');
});

test('Deckung & Schadensindikator: Streuung in Deckung und Pfeilrichtung', () => {
  assert.ok(coverSpreadMultiplier('blind') > coverSpreadMultiplier('aim'));
  assert.ok(coverSpreadMultiplier('aim') > coverSpreadMultiplier('none'));
  assert.ok(COVER_TUNING.peekOffset > 0 && COVER_TUNING.lowHeight > COVER_TUNING.minHeight);
  // Angreifer rechts vom Spieler, Spieler schaut nach +Z → Pfeil zeigt nach rechts (+90°).
  const angle = relativeDamageAngle(5, 0, 0, 0, 0);
  assert.ok(angle !== null && Math.abs(angle! - Math.PI / 2) < 1e-6);
  // Angreifer hinter dem Spieler → 180°.
  const back = relativeDamageAngle(0, -3, 0, 0, 0);
  assert.ok(back !== null && Math.abs(Math.abs(back!) - Math.PI) < 1e-6);
  assert.equal(relativeDamageAngle(0, 0, 0, 0, 0), null, 'kein Pfeil ohne Richtung');
  assert.ok(damageFlashStrength(1) >= 0.25);
  assert.ok(damageFlashStrength(60) > damageFlashStrength(5));
  assert.ok(damageFlashStrength(10000) <= 0.9, 'Vignette bleibt begrenzt');
});

test('Rauchgranate: Wolke zündet, blockiert Sichtlinie und verschwindet wieder', () => {
  const vfx = fakeVfx();
  const targets = new TargetRegistry(null);
  const throwables = new Throwables({ audio: null, vfx, targets, boxes: [] });
  assert.equal(throwables.throwWeapon('smoke', { x: 0.5, y: 1.5, z: 0 }, { x: 0, y: 0, z: 1 }), true);
  assert.equal(throwables.activeCount, 1);
  assert.equal(throwables.smokeZoneCount, 0, 'Rauch kommt erst nach der kurzen Zündung');
  let smoked = false;
  for (let i = 0; i < 120; i += 1) {
    throwables.update(0.05, { onSmoke: () => { smoked = true; } });
  }
  assert.equal(smoked, true, 'Rauch-Callback muss feuern');
  assert.equal(throwables.smokeZoneCount, 1);
  // Die Wolke landete in Flugrichtung (+Z) hinter dem Wurfpunkt.
  const zoneX = 0.5;
  let landZ = -1;
  for (let z = 1; z <= 30; z += 0.5) {
    if (throwables.smokeBlockedAt(zoneX, z)) {
      landZ = z;
      break;
    }
  }
  assert.ok(landZ > 2 && landZ <= 26, `Wolke muss in Flugrichtung landen (landZ=${landZ})`);
  // Sichtlinie durch die Wolke ist blockiert, weit daneben nicht.
  assert.equal(throwables.smokeBlocksLine(zoneX, landZ - 8, zoneX, landZ + 8), true);
  assert.equal(throwables.smokeBlocksLine(60, 0, 60, 15), false);
  // Nach Ablauf der Rauchdauer ist die Wolke weg.
  for (let i = 0; i < 200; i += 1) throwables.update(0.05);
  assert.equal(throwables.smokeZoneCount, 0);
  throwables.dispose();
});

test('NPC-Taktik: Feuerpause, Rauch blockiert Schüsse, Flankieren und Polizei-Drive-by', () => {
  const burst: BurstState = { shots: 0, pauseTimer: 0 };
  assert.equal(officerMayFire(burst, false), true);
  assert.equal(officerMayFire(burst, true), false, 'Rauch blockiert Schüsse');
  for (let i = 0; i < OFFICER_BURST_SHOTS - 1; i += 1) registerOfficerShot(burst, () => 0.5);
  assert.equal(officerMayFire(burst, false), true);
  registerOfficerShot(burst, () => 0.5);
  assert.equal(officerMayFire(burst, false), false, 'Nach dem Feuerstoß folgt eine Pause');
  assert.ok(burst.pauseTimer >= OFFICER_BURST_PAUSE_SEC);
  tickOfficerBurst(burst, OFFICER_BURST_PAUSE_SEC + 1);
  assert.equal(officerMayFire(burst, false), true, 'Nach der Pause darf wieder geschossen werden');

  // Flankieren: Index 0 und 1 laufen in entgegengesetzte Querrichtungen, auf kurze Distanz direkt.
  const near = flankDirection(0, 10, 0, 10, 7);
  const other = flankDirection(0, 10, 1, 10, 7);
  assert.ok(Math.abs(near.x - other.x) > 0.1, 'Zwei Beamte flankieren entgegengesetzt');
  assert.ok(near.z > 0 && other.z > 0, 'Flanken bleibt vorwärts zum Ziel');
  const close = flankDirection(0, 10, 1, 4, 7);
  assert.equal(close.x, 0);
  assert.ok(Math.abs(close.z - 1) < 1e-6);

  // Polizeiauto schießt nur im Fahrzeug, ab 2 Sternen, in Bewegung und nicht durch Rauch.
  const base = { level: 2, onFoot: false, dist: 10, carSpeed: 10, blockedBySmoke: false, cooldown: 0 };
  assert.equal(shouldCarDriveBy(base), true);
  assert.equal(shouldCarDriveBy({ ...base, onFoot: true }), false);
  assert.equal(shouldCarDriveBy({ ...base, level: 1 }), false);
  assert.equal(shouldCarDriveBy({ ...base, blockedBySmoke: true }), false);
  assert.equal(shouldCarDriveBy({ ...base, cooldown: 0.5 }), false);
  assert.equal(shouldCarDriveBy({ ...base, dist: 30 }), false);
  assert.equal(shouldCarDriveBy({ ...base, carSpeed: 0 }), false);
  const dmg = carDriveByDamage(() => 0.5);
  assert.ok(dmg >= 3 && dmg <= 6);
});
