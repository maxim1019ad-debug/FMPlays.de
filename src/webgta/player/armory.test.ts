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
  EQUIPMENT,
  UPGRADE_ORDER,
  VEST_ARMOR,
  WEAPON_UPGRADES,
  armorCapacity,
  effectiveAimAssistMultiplier,
  effectiveAimZoom,
  effectiveMagazineSize,
  effectiveMaxReserve,
  effectivePenetration,
  effectiveRange,
  effectiveRecoil,
  effectiveReloadTime,
  effectiveSpreadMultiplier,
  hasCamo,
  mitigateIncomingDamage,
  upgradeAvailable,
  weaponNoiseFactor,
  type EquipmentId,
  type Loadout,
  type WeaponUpgradeId,
} from './equipment.ts';
import {
  assignWeaponSlot,
  attachmentCatalog,
  attachmentEffectText,
  buyAttachment,
  buyEquipment,
  cleanWeaponSlots,
  defaultWeaponSlots,
  equipmentCatalog,
  sellWeapon,
  weaponEffectLines,
  weaponSellPrice,
} from './armory.ts';
import {
  RANGE_EXERCISES,
  RANGE_EXERCISE_ORDER,
  applyRangeResult,
  bestRangeTimeFor,
  createDefaultShootingRangeSave,
  finishShootingRange,
  rangeExerciseNeedsAmmo,
  rangeHitQualifies,
  registerRangeShot,
  sanitizeShootingRangeSave,
  startShootingRange,
  updateShootingRange,
} from './shootingRange.ts';
import { WEAPONS } from './playerConfig.ts';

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

const EMPTY: Loadout = { equipment: [], upgrades: {} };

function loadout(upgrades: Partial<Record<WeaponId, WeaponUpgradeId[]>>, equipment: EquipmentId[] = []): Loadout {
  return { equipment, upgrades };
}

test('Anbauteile: Wirkung in Zahlen (Visier, Griff, Lauf, Magazin, Schalldämpfer, Tarnfarbe)', () => {
  assert.deepEqual([...UPGRADE_ORDER], ['scope', 'grip', 'barrel', 'mag', 'silencer', 'camo']);
  for (const id of UPGRADE_ORDER) {
    assert.ok(WEAPON_UPGRADES[id].name.length > 0);
    assert.ok(WEAPON_UPGRADES[id].priceFactor > 0);
  }
  const rifle = WEAPONS.rifle;
  const scoped = loadout({ rifle: ['scope'] });
  const gripped = loadout({ rifle: ['grip'] });
  const barrelled = loadout({ rifle: ['barrel'] });
  const magged = loadout({ rifle: ['mag'] });
  const silenced = loadout({ rifle: ['silencer'] });
  const camo = loadout({ rifle: ['camo'] });

  // Visier: mehr Zoom und 25 % mehr Zielhilfe.
  assert.equal(effectiveAimAssistMultiplier('rifle', EMPTY), 1);
  assert.equal(effectiveAimAssistMultiplier('rifle', scoped), 1.25);
  assert.ok(effectiveAimZoom(rifle, scoped) > effectiveAimZoom(rifle, EMPTY));
  assert.equal(effectiveAimZoom(WEAPONS.sniper, loadout({ sniper: ['scope'] })), 8);

  // Griff: weniger Rückstoß und Streuung.
  assert.ok(effectiveRecoil(rifle, gripped).pitch < effectiveRecoil(rifle, EMPTY).pitch);
  assert.equal(effectiveSpreadMultiplier('rifle', gripped), 0.8);

  // Lauf: mehr Reichweite und Durchschlag beim großen Kaliber.
  assert.ok(effectiveRange(rifle, barrelled) > effectiveRange(rifle, EMPTY));
  assert.ok(effectivePenetration(rifle, barrelled) > effectivePenetration(rifle, EMPTY));
  assert.equal(effectivePenetration(WEAPONS.pistol, loadout({ pistol: ['barrel'] })), 0, 'Kleines Kaliber durchschlägt auch mit Lauf nicht');

  // Magazin: mehr Patronen, längeres Nachladen.
  assert.ok(effectiveMagazineSize(rifle, magged) > effectiveMagazineSize(rifle, EMPTY));
  assert.ok(effectiveMaxReserve(rifle, magged) > effectiveMaxReserve(rifle, EMPTY));
  assert.ok(effectiveReloadTime(rifle, magged) > effectiveReloadTime(rifle, EMPTY));

  // Schalldämpfer: 65 % weniger Polizei-Aufmerksamkeit.
  assert.equal(weaponNoiseFactor('rifle', EMPTY), 1);
  assert.ok(Math.abs(weaponNoiseFactor('rifle', silenced) - 0.35) < 1e-9);

  // Tarnfarbe: nur Optik, alle Zahlen bleiben gleich.
  assert.ok(hasCamo(camo, 'rifle'));
  assert.equal(effectiveRange(rifle, camo), effectiveRange(rifle, EMPTY));
  assert.equal(effectiveMagazineSize(rifle, camo), effectiveMagazineSize(rifle, EMPTY));
  const baseLines = weaponEffectLines('rifle', EMPTY);
  const camoLines = weaponEffectLines('rifle', camo);
  for (const line of baseLines) {
    const camoLine = camoLines.find((entry) => entry.id === line.id);
    assert.ok(camoLine, `Zeile fehlt: ${line.id}`);
    if (line.id === 'camo') continue;
    assert.equal(camoLine!.value, line.value, `Tarnfarbe darf ${line.id} nicht ändern`);
  }
  assert.match(camoLines.find((line) => line.id === 'camo')!.value, /nur Optik/);

  // Anzeige: konkrete Zahlen je Anbauteil.
  assert.match(attachmentEffectText('rifle', 'scope', EMPTY), /Zielhilfe \+25 %/);
  assert.match(attachmentEffectText('rifle', 'grip', EMPTY), /Rückstoß .*→.*Streuung −20 %/);
  assert.match(attachmentEffectText('rifle', 'barrel', EMPTY), /Reichweite .*→.*Durchschlag/);
  assert.match(attachmentEffectText('rifle', 'mag', EMPTY), /Magazin \d+ → \d+, Reserve \d+ → \d+, Nachladen .*→.* s/);
  assert.match(attachmentEffectText('rifle', 'silencer', EMPTY), /−65 %/);
  assert.match(attachmentEffectText('rifle', 'camo', EMPTY), /Nur Optik/);
  const magLine = weaponEffectLines('rifle', magged).find((line) => line.id === 'reload')!;
  assert.equal(magLine.modified, true);

  // Katalog und Kauf.
  const catalog = attachmentCatalog('pistol', EMPTY, ['fists', 'pistol']);
  // Pistole ist Schusswaffe: Visier, Griff, Lauf, Magazin, Schalldämpfer, Tarnfarbe.
  assert.equal(catalog.length, 6);
  for (const item of catalog) assert.ok(item.price > 0 && item.effect.length > 0);
  const meleeCatalog = attachmentCatalog('knife', EMPTY, ['fists', 'knife']);
  assert.deepEqual(meleeCatalog.map((item) => item.id), ['camo']);
  assert.equal(upgradeAvailable('knife', 'scope'), false);

  const poor = buyAttachment(10, ['fists', 'pistol'], {}, 'pistol', 'scope');
  assert.equal(poor.ok, false);
  if (!poor.ok) assert.equal(poor.message, 'Zu wenig Geld');
  const bought = buyAttachment(500, ['fists', 'pistol'], {}, 'pistol', 'scope');
  assert.ok(bought.ok);
  if (bought.ok) {
    assert.equal(bought.cashDelta, -catalog.find((item) => item.id === 'scope')!.price);
    assert.deepEqual(bought.upgrades.pistol, ['scope']);
    assert.match(bought.message, /Visier für Kestrel 9 angebaut/);
  }
  const again = buyAttachment(500, ['fists', 'pistol'], { pistol: ['scope'] }, 'pistol', 'scope');
  assert.equal(again.ok, false);
  if (!again.ok) assert.equal(again.message, 'Schon angebaut');
});

test('Ausrüsten: zwei Waffenplätze, Auswahl per Taste 1/2 und Speicherbereinigung', () => {
  assert.deepEqual(defaultWeaponSlots(['fists', 'pistol', 'smg', 'shotgun']), ['pistol', 'smg']);
  assert.deepEqual(defaultWeaponSlots(['fists']), [null, null]);
  assert.deepEqual(cleanWeaponSlots(undefined, ['fists', 'pistol', 'rifle']), ['pistol', 'rifle']);
  assert.deepEqual(cleanWeaponSlots(['rifle', 'rifle'], ['fists', 'pistol', 'rifle']), ['rifle', null]);
  assert.deepEqual(cleanWeaponSlots(['rifle', 'sniper'], ['fists', 'pistol', 'rifle']), ['rifle', null]);
  assert.deepEqual(cleanWeaponSlots(['fists', 'pistol'], ['fists', 'pistol']), [null, 'pistol']);

  const owned: WeaponId[] = ['fists', 'pistol', 'smg', 'rifle'];
  let slots = assignWeaponSlot([null, null], owned, 0, 'rifle');
  slots = assignWeaponSlot(slots, owned, 1, 'pistol');
  assert.deepEqual(slots, ['rifle', 'pistol']);
  // Waffe in den anderen Platz legen: wird verschoben, nicht doppelt.
  slots = assignWeaponSlot(slots, owned, 1, 'rifle');
  assert.deepEqual(slots, [null, 'rifle']);
  // Nicht besessene Waffe wird ignoriert.
  assert.deepEqual(assignWeaponSlot(['rifle', null], owned, 1, 'sniper'), ['rifle', null]);
  // Platz leeren.
  assert.deepEqual(assignWeaponSlot(['rifle', 'pistol'], owned, 0, null), [null, 'pistol']);

  // Kampfsystem: Taste 1/2 nutzt die Waffenplätze.
  const bus = new EventBus<WebGtaEvents>();
  const combat = new CombatSystem({
    bus,
    targets: new TargetRegistry(bus),
    vfx: fakeVfx(),
    audio: null,
    boxes: [],
    callbacks: { onRecoil: () => undefined, onWeaponKick: () => undefined, onHitMarker: () => undefined },
  });
  combat.setOwned(owned);
  combat.setWeaponSlots(['rifle', 'pistol']);
  const ctx = {
    eye: new THREE.Vector3(0, 1.5, 0),
    forward: new THREE.Vector3(0, 0, -1),
    right: new THREE.Vector3(1, 0, 0),
    up: new THREE.Vector3(0, 1, 0),
    muzzle: new THREE.Vector3(0, 1.4, -0.4),
    moveFactor: 0,
  };
  const press = (weaponSlot: number): void => {
    combat.update(0.05, {
      fireHeld: false,
      firePressed: false,
      aimHeld: false,
      reloadPressed: false,
      weaponSlot,
      nextWeaponPressed: false,
      wheel: 0,
    }, ctx);
  };
  press(1);
  assert.equal(combat.weaponId, 'rifle', 'Platz 1 = Sturmgewehr');
  press(2);
  assert.equal(combat.weaponId, 'pistol', 'Platz 2 = Pistole');
  // Ohne eigene Plätze bleibt der alte Schnellplatz 1 = Fäuste.
  combat.setWeaponSlots([null, null]);
  combat.equip('pistol');
  press(1);
  assert.equal(combat.weaponId, 'fists');
});

test('Waffenkammer: Verkauf bringt Geld, entfernt Anbauteile und leert den Platz', () => {
  const base = weaponSellPrice('pistol');
  assert.equal(base, Math.round(180 * 0.55));
  const withScope = weaponSellPrice('pistol', { pistol: ['scope'] });
  assert.ok(withScope > base, 'Anbauteile erhöhen den Verkaufspreis');
  assert.equal(weaponSellPrice('fists'), 0);

  const sold = sellWeapon({
    owned: ['fists', 'pistol', 'rifle'],
    upgrades: { pistol: ['scope'], rifle: ['scope'] },
    slots: ['pistol', 'rifle'],
    active: 'pistol',
    weaponId: 'pistol',
  });
  assert.ok(sold.ok);
  assert.equal(sold.cashDelta, withScope);
  assert.deepEqual(sold.owned, ['fists', 'rifle']);
  assert.equal(sold.upgrades.pistol, undefined);
  assert.deepEqual(sold.upgrades.rifle, ['scope']);
  assert.deepEqual(sold.slots, [null, 'rifle']);
  assert.equal(sold.active, 'fists', 'Verkaufte aktive Waffe fällt auf Fäuste zurück');

  assert.equal(sellWeapon({ owned: ['fists', 'pistol'], upgrades: {}, slots: ['pistol', null], active: 'pistol', weaponId: 'fists' }).ok, false);
  assert.equal(sellWeapon({ owned: ['fists', 'pistol'], upgrades: {}, slots: ['pistol', null], active: 'pistol', weaponId: 'rifle' }).ok, false);

  // Spielstand: Verkauf + Anbauteile + Plätze überleben Speichern und Laden.
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 100, browserTimer: false });
  save.updateWeapons({ owned: ['fists', 'pistol', 'rifle'], active: 'pistol' });
  save.updateEquipment({
    upgrades: { rifle: ['barrel', 'camo'] },
    weaponSlots: ['pistol', 'rifle'],
  });
  assert.equal(save.save('manual'), true);
  const loaded = new SaveManager({ storage, now: () => 200, browserTimer: false });
  assert.deepEqual(loaded.state.equipment.weaponSlots, ['pistol', 'rifle']);
  assert.deepEqual(loaded.state.equipment.upgrades.rifle, ['barrel', 'camo']);
  // Verkauf im geladenen Stand.
  const result = sellWeapon({
    owned: loaded.state.weapons.owned,
    upgrades: loaded.state.equipment.upgrades,
    slots: loaded.state.equipment.weaponSlots,
    active: loaded.state.weapons.active,
    weaponId: 'rifle',
  });
  assert.ok(result.ok);
  loaded.updateEquipment({ upgrades: result.upgrades, weaponSlots: result.slots });
  loaded.updateWeapons({ owned: result.owned, active: result.active });
  assert.deepEqual(loaded.state.equipment.weaponSlots, ['pistol', null]);
  assert.equal(loaded.state.equipment.upgrades.rifle, undefined);
  assert.deepEqual(loaded.state.weapons.owned, ['fists', 'pistol']);
});

test('Ausrüstung: Weste mit Stufen, Helm und Munitionstaschen kaufen und schützen', () => {
  assert.equal(VEST_ARMOR.vest, 100);
  assert.equal(VEST_ARMOR.vest2, 150);
  const rows = equipmentCatalog([], 0);
  assert.deepEqual(rows.map((row) => row.id), ['vest', 'vest2', 'helmet', 'ammoBelt', 'ammoPouch']);
  assert.equal(rows.find((row) => row.id === 'vest')!.price, EQUIPMENT.vest.price);
  assert.match(rows.find((row) => row.id === 'helmet')!.effect, /20 %/);

  const poor = buyEquipment(10, [], 'vest');
  assert.equal(poor.ok, false);
  const vest = buyEquipment(400, [], 'vest');
  assert.ok(vest.ok);
  if (vest.ok) {
    assert.deepEqual(vest.equipment, ['vest']);
    assert.equal(vest.armor, 100);
    assert.equal(vest.cashDelta, -250);
  }
  const heavy = buyEquipment(900, ['vest', 'helmet'], 'vest2');
  assert.ok(heavy.ok);
  if (heavy.ok) {
    assert.equal(heavy.armor, 150);
    assert.deepEqual(heavy.equipment, ['vest', 'helmet', 'vest2']);
  }
  const helmet = buyEquipment(500, ['vest'], 'helmet');
  assert.ok(helmet.ok);
  if (helmet.ok) {
    assert.equal(helmet.armor, undefined);
    assert.deepEqual(helmet.equipment, ['vest', 'helmet']);
  }
  const bags = buyEquipment(500, [], 'ammoBelt');
  assert.ok(bags.ok);
  assert.equal(buyEquipment(500, ['ammoBelt'], 'ammoBelt').ok, false, 'Nicht doppelt kaufen');

  // Schutz: Helm −20 %, schwere aktive Weste zusätzlich 10 %.
  assert.ok(Math.abs(mitigateIncomingDamage(50, ['helmet']).amount - 40) < 1e-9);
  assert.ok(Math.abs(mitigateIncomingDamage(50, ['helmet', 'vest2'], true).amount - 36) < 1e-9);
  assert.equal(mitigateIncomingDamage(50, ['vest2'], false).amount, 50);
  assert.equal(armorCapacity(['vest', 'vest2']), 150);
  const gearRows = equipmentCatalog(['vest', 'helmet'], 150);
  assert.match(gearRows.find((row) => row.id === 'vest')!.effect, /Schild 150\/100/);

  // Spielstand: Ausrüstung + Schild bleiben erhalten.
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 100, browserTimer: false });
  save.updateEquipment({ owned: ['vest', 'vest2', 'helmet', 'ammoPouch'] });
  save.updatePlayer({ armor: 150 });
  assert.equal(save.save('manual'), true);
  const loaded = new SaveManager({ storage, now: () => 200, browserTimer: false });
  assert.deepEqual(loaded.state.equipment.owned, ['vest', 'vest2', 'helmet', 'ammoPouch']);
  assert.equal(loaded.state.player.armor, 150);
});

test('Schießstand: fünf Übungen mit unterschiedlichen Zielen und Bestzeiten', () => {
  assert.deepEqual([...RANGE_EXERCISE_ORDER], ['precision', 'speed', 'moving', 'penetration', 'melee']);
  const names = RANGE_EXERCISE_ORDER.map((id) => RANGE_EXERCISES[id].name);
  assert.deepEqual(names, ['Präzision', 'Schnelle Ziele', 'Bewegliche Ziele', 'Durchschlag', 'Nahkampf']);
  assert.ok(RANGE_EXERCISES.speed.respawnSec < RANGE_EXERCISES.precision.respawnSec);
  assert.ok(RANGE_EXERCISES.moving.moveAmplitude > 0);
  assert.equal(RANGE_EXERCISES.moving.moveAmplitude > 0, true);
  assert.ok(RANGE_EXERCISES.melee.hitsNeeded > 0 && RANGE_EXERCISES.penetration.hitsNeeded > 0);
  assert.equal(rangeExerciseNeedsAmmo('melee'), false);
  assert.equal(rangeExerciseNeedsAmmo('precision'), true);
  assert.equal(rangeExerciseNeedsAmmo('penetration'), true);
  assert.equal(rangeExerciseNeedsAmmo('moving'), true);

  // Treffer zählen nur mit passender Waffe.
  assert.equal(rangeHitQualifies('penetration', { kind: 'hitscan', penetration: 0.3 }), true);
  assert.equal(rangeHitQualifies('penetration', { kind: 'hitscan', penetration: 0 }), false);
  assert.equal(rangeHitQualifies('melee', { kind: 'melee', penetration: 0 }), true);
  assert.equal(rangeHitQualifies('melee', { kind: 'hitscan', penetration: 0.3 }), false);
  assert.equal(rangeHitQualifies('precision', { kind: 'hitscan', penetration: 0 }), true);
  assert.equal(rangeHitQualifies('precision', { kind: 'melee', penetration: 0 }), false);
  assert.equal(rangeHitQualifies('speed', { kind: 'hitscan', penetration: 0 }), true);

  // Standard-Übung bleibt Präzision (8 Treffer, 30 s).
  const precision = startShootingRange();
  assert.equal(precision.exercise, 'precision');
  assert.equal(precision.hitsNeeded, 8);
  assert.equal(precision.timeLimit, 30);

  // Bewegliche Ziele: 8 Treffer in 25 s, eigene Bestzeit.
  const moving = startShootingRange('moving');
  assert.equal(moving.timeLimit, 25);
  updateShootingRange(moving, 8);
  for (let i = 0; i < moving.hitsNeeded; i += 1) registerRangeShot(moving, true);
  assert.equal(moving.completed, true);
  const save0 = createDefaultShootingRangeSave();
  const first = applyRangeResult(save0, moving);
  assert.equal(first.newBest, true);
  assert.equal((first.save.bestTimes ?? {}).moving, moving.finishTimeSec);
  assert.equal(bestRangeTimeFor(first.save, 'moving'), moving.finishTimeSec);
  assert.equal(bestRangeTimeFor(first.save, 'speed'), null);

  // Schnelle Ziele: eigene Bestzeit, verdrängt die Bewegt-Bestzeit nicht.
  const speed = startShootingRange('speed');
  updateShootingRange(speed, 5);
  for (let i = 0; i < speed.hitsNeeded; i += 1) registerRangeShot(speed, true);
  assert.equal(speed.completed, true);
  const second = applyRangeResult(first.save, speed);
  assert.equal(second.newBest, true);
  assert.equal((second.save.bestTimes ?? {}).speed, speed.finishTimeSec);
  assert.equal((second.save.bestTimes ?? {}).moving, moving.finishTimeSec);

  // Langsamere Runde derselben Übung verbessert die Bestzeit nicht.
  const slower = startShootingRange('speed');
  updateShootingRange(slower, 9);
  for (let i = 0; i < slower.hitsNeeded; i += 1) registerRangeShot(slower, true);
  const third = applyRangeResult(second.save, slower);
  assert.equal(third.newBest, false);
  assert.equal((third.save.bestTimes ?? {}).speed, speed.finishTimeSec);

  // Durchschlag und Nahkampf: eigene Übungen mit Belohnung.
  for (const id of ['penetration', 'melee'] as const) {
    const run = startShootingRange(id);
    assert.equal(run.exercise, id);
    assert.equal(run.hitsNeeded, RANGE_EXERCISES[id].hitsNeeded);
    updateShootingRange(run, 4);
    for (let i = 0; i < run.hitsNeeded; i += 1) registerRangeShot(run, true);
    assert.equal(run.completed, true);
    assert.ok(run.reward > 0);
    const res = applyRangeResult(third.save, run);
    assert.equal((res.save.bestTimes ?? {})[id], run.finishTimeSec);
  }

  // Abbruch und Zeitablauf: keine Bestzeit, kein Geld bei Abbruch.
  const aborted = startShootingRange('melee');
  registerRangeShot(aborted, true);
  finishShootingRange(aborted, 'aborted');
  assert.equal(aborted.reward, 0);
  assert.equal(applyRangeResult(first.save, aborted).newBest, false);

  // Save: Bestzeiten je Übung überleben Speichern/Laden.
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 100, browserTimer: false });
  save.updateShootingRange(third.save);
  assert.equal(save.save('manual'), true);
  const loaded = new SaveManager({ storage, now: () => 200, browserTimer: false });
  assert.equal((loaded.state.shootingRange.bestTimes ?? {}).moving, moving.finishTimeSec);
  assert.equal((loaded.state.shootingRange.bestTimes ?? {}).speed, speed.finishTimeSec);
  assert.equal(loaded.state.shootingRange.bestTimeSec, third.save.bestTimeSec);

  // Alte Spielstände: leere Bestzeiten, ungültige Werte werden verworfen.
  const legacy = sanitizeSave({ version: 3, savedAt: 1, player: { x: 0, y: 0, z: 0, cash: 10 } });
  assert.deepEqual(legacy.shootingRange, createDefaultShootingRangeSave());
  const cleaned = sanitizeShootingRangeSave({ bestTimes: { moving: 12.34, speed: -3, melee: 999, quatsch: 5 } });
  assert.deepEqual(cleaned.bestTimes, { moving: 12.3 });
});

test('Save: Waffenplätze, Anbauteile und Ausrüstung bleiben additiv erhalten', () => {
  // Alter Stand ohne neue Felder bekommt zwei Waffenplätze aus dem Besitz.
  const old = sanitizeSave({
    version: 2,
    savedAt: 1,
    weapons: { owned: ['fists', 'pistol', 'rifle'], active: 'pistol' },
  });
  assert.deepEqual(old.equipment.weaponSlots, ['pistol', 'rifle']);
  assert.deepEqual(old.equipment.owned, []);
  assert.deepEqual(old.equipment.upgrades, {});

  // Neue Felder werden bereinigt (nicht besessene Waffen, falsche Anbauteile).
  const clean = sanitizeSave({
    weapons: { owned: ['fists', 'pistol'], active: 'pistol' },
    equipment: {
      owned: ['helmet', 'ammoBelt', 'quatsch'],
      upgrades: { pistol: ['barrel', 'camo', 'falsch'], rifle: ['scope'] },
      weaponSlots: ['rifle', 'pistol'],
    },
  });
  assert.deepEqual(clean.equipment.owned, ['helmet', 'ammoBelt']);
  assert.deepEqual(clean.equipment.upgrades, { pistol: ['barrel', 'camo'], rifle: ['scope'] });
  assert.deepEqual(clean.equipment.weaponSlots, [null, 'pistol']);
});

test('Kampfsystem: Lauf, Magazin, Schalldämpfer und Visier wirken im Schuss', () => {
  const bus = new EventBus<WebGtaEvents>();
  const events: WebGtaEvents['onWeaponFire'][] = [];
  bus.on('onWeaponFire', (event) => events.push(event));
  const combat = new CombatSystem({
    bus,
    targets: new TargetRegistry(bus),
    vfx: fakeVfx(),
    audio: null,
    boxes: [],
    callbacks: { onRecoil: () => undefined, onWeaponKick: () => undefined, onHitMarker: () => undefined },
  });
  combat.setOwned(['fists', 'rifle']);
  combat.setLoadout(loadout({ rifle: ['barrel', 'mag', 'silencer', 'scope'] }));
  const numbers = combat.getEffectNumbers('rifle');
  assert.equal(numbers.silenced, true);
  assert.ok(numbers.range > WEAPONS.rifle.range);
  assert.ok(numbers.penetration > (WEAPONS.rifle.penetration ?? 0));
  assert.ok(numbers.reloadTime > WEAPONS.rifle.reloadTime);
  assert.equal(combat.effectiveMagazineSize('rifle'), effectiveMagazineSize(WEAPONS.rifle, loadout({ rifle: ['mag'] })));
  assert.equal(combat.getAimZoom('rifle'), effectiveAimZoom(WEAPONS.rifle, loadout({ rifle: ['scope'] })));

  combat.equip('rifle');
  combat.setAmmo('rifle', 30, 90);
  const ctx = {
    eye: new THREE.Vector3(0, 1.5, 0),
    forward: new THREE.Vector3(0, 0, -1),
    right: new THREE.Vector3(1, 0, 0),
    up: new THREE.Vector3(0, 1, 0),
    muzzle: new THREE.Vector3(0, 1.4, -0.4),
    moveFactor: 0,
  };
  for (let i = 0; i < 4; i += 1) {
    combat.update(0.05, {
      fireHeld: true,
      firePressed: true,
      aimHeld: true,
      reloadPressed: false,
      weaponSlot: 0,
      nextWeaponPressed: false,
      wheel: 0,
    }, ctx);
  }
  assert.ok(events.length >= 1, 'Schuss muss abgegeben worden sein');
  assert.equal(events[0]!.silenced, true, 'Schalldämpfer wird an Polizei/Zeugen gemeldet');
  assert.equal(combat.getHudState().scoped, true, 'Visier zeigt beim Zielen das Zielbild');
});
