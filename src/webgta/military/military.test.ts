import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FLARE_CHARGES_MAX,
  MILITARY_GROUND_SPECS,
  MILITARY_HELI_SPEC,
  MILITARY_OFFERS,
  MILITARY_WEAPONS,
  WeaponAmmoState,
  blastDamageAt,
  createDefaultMilitarySave,
  damageAfterArmor,
  getMilitaryOffer,
  normalizeAngle,
  rotateTurretToward,
  sanitizeMilitarySave,
  turretLocalYaw,
  wantedHeatForWeapon,
  wantedStarsAfterShot,
} from './militaryData.ts';
import { VEHICLE_SPECS, getVehicleSpec } from '../vehicle/vehicleData.ts';
import { resolveVehicleProfile } from '../vehicle/vehicleClasses.ts';
import { VehiclePhysics } from '../vehicle/VehiclePhysics.ts';
import { sanitizeSave, createDefaultSave, SAVE_KEY } from '../save/SaveManager.ts';
import { WEBGTA_VERSION } from '../ui/content.ts';

test('Militärfahrzeuge sind in der Fahrzeugliste und haben passende Profile', () => {
  for (const id of ['rhino', 'wolf', 'mule']) {
    const spec = getVehicleSpec(id);
    assert.equal(spec.id, id);
    assert.equal(spec.classId, 'military');
    assert.equal(spec.glb, '', 'kein externes GLB nötig (Code-Modell)');
    assert.ok(spec.maxHealth >= 400);
  }
  assert.equal(resolveVehicleProfile({ id: 'rhino', classId: 'military', profileId: 'tank' }).id, 'tank');
  assert.equal(resolveVehicleProfile({ classId: 'military' }).id, 'offroad');
  assert.equal(MILITARY_HELI_SPEC.kind, 'heli');
  assert.equal(MILITARY_HELI_SPEC.name, 'Falke AH');
});

test('Panzer: Kettenantrieb langsam, Turm dreht zum Ziel mit begrenzter Rate', () => {
  const tank = MILITARY_GROUND_SPECS.rhino;
  assert.equal(tank.militaryKind, 'tank');
  assert.ok(tank.maxSpeed <= 16, 'Panzer ist langsam');
  assert.ok(tank.accel <= 6, 'Panzer beschleunigt träge');
  assert.ok(tank.steering < 1);
  // Turm dreht auf kürzestem Weg zu einem Ziel rechts neben dem Rumpf.
  let yaw = 0;
  yaw = rotateTurretToward(yaw, Math.PI / 2, 1.35, 0.5);
  assert.ok(Math.abs(yaw - 0.675) < 1e-6);
  // Über mehrere Schritte erreicht er das Ziel exakt (kein Überschwingen).
  for (let i = 0; i < 20; i += 1) yaw = rotateTurretToward(yaw, Math.PI / 2, 1.35, 0.2);
  assert.ok(Math.abs(normalizeAngle(yaw - Math.PI / 2)) < 1e-6);
  // Kürzester Weg über die -PI/+-PI-Grenze.
  const wrapped = rotateTurretToward(3.0, -3.0, 2, 0.5);
  assert.ok(Math.abs(normalizeAngle(wrapped - (-3.0))) < 0.05, 'dreht über die kurze Seite');
  // Lokaler Turmwinkel relativ zum Rumpf.
  assert.ok(Math.abs(turretLocalYaw(1.0, 1.5) - 0.5) < 1e-9);
  assert.ok(Math.abs(normalizeAngle(turretLocalYaw(0.2, -3.0) - 3.0831853)) < 1e-4);
});

test('Panzerkanone: Nachladezeit, Munition begrenzt, kein Dauerfeuer', () => {
  const spec = MILITARY_WEAPONS.tankCannon;
  const ammo = new WeaponAmmoState(spec);
  assert.equal(ammo.ammo, spec.ammoMax);
  assert.equal(ammo.trigger(), true);
  assert.equal(ammo.ammo, spec.ammoMax - 1);
  assert.equal(ammo.reloading, true);
  // Sofort nochmal abdrücken: blockiert durch Nachladen.
  assert.equal(ammo.trigger(), false);
  ammo.step(spec.reloadSec * 0.5);
  assert.equal(ammo.trigger(), false);
  assert.ok(ammo.reloadProgress > 0.4 && ammo.reloadProgress < 0.6);
  ammo.step(spec.reloadSec);
  assert.equal(ammo.reloading, false);
  assert.equal(ammo.trigger(), true);
  // Munition leer: kein Schuss mehr möglich, erst Nachschub füllt auf.
  ammo.refill();
  for (let i = 0; i < spec.ammoMax; i += 1) {
    ammo.step(spec.reloadSec + 0.01);
    assert.equal(ammo.trigger(), true, `Schuss ${i + 1}`);
  }
  ammo.step(spec.reloadSec + 0.01);
  assert.equal(ammo.ammo, 0);
  assert.equal(ammo.trigger(), false);
  ammo.resupply();
  assert.equal(ammo.ammo, spec.ammoMax);
});

test('MG: Gurt mit Pause zwischen Schüssen und Nachladen danach', () => {
  const spec = MILITARY_WEAPONS.jeepMg;
  const ammo = new WeaponAmmoState(spec);
  assert.equal(ammo.trigger(), true);
  assert.equal(ammo.ammo, spec.ammoMax - 1);
  assert.equal(ammo.reloading, false, 'Nachladen erst nach dem Gurt');
  let extra = 0;
  for (let i = 0; i < 20; i += 1) {
    if (ammo.stepBurst(0.1)) extra += 1;
  }
  assert.equal(extra, spec.shotsPerTrigger - 1, 'restliche Kugeln des Gurts');
  assert.equal(ammo.reloading, true);
  assert.equal(ammo.trigger(), false);
  ammo.step(spec.reloadSec + 0.01);
  assert.equal(ammo.trigger(), true);
});

test('Explosionsschaden fällt mit Entfernung ab und endet am Radius', () => {
  const max = 190;
  const radius = 11;
  assert.equal(blastDamageAt(0, radius, max), max);
  const half = blastDamageAt(radius * 0.5, radius, max);
  assert.ok(half > 0 && half < max * 0.7);
  const near = blastDamageAt(radius * 0.2, radius, max);
  assert.ok(near > half);
  assert.equal(blastDamageAt(radius, radius, max), 0);
  assert.equal(blastDamageAt(radius + 5, radius, max), 0);
  // Rakete und Kanone unterscheiden sich, beide haben Flächenschaden.
  assert.ok(MILITARY_WEAPONS.heliRockets.blastRadius > 5);
  assert.ok(MILITARY_WEAPONS.tankCannon.blastRadius > MILITARY_WEAPONS.jeepMg.blastRadius);
});

test('Panzerung: normale Kugeln richten an Panzerfahrzeugen kaum Schaden an', () => {
  const tank = new VehiclePhysics(getVehicleSpec('rhino'));
  assert.equal(tank.health, 1600);
  tank.applyDamage(100);
  const afterBullets = tank.health;
  assert.ok(1600 - afterBullets <= 15, '100 Schaden werden stark reduziert');
  assert.equal(tank.destroyed, false);
  // Jeep ist robuster als ein normales Auto, aber schwächer als der Panzer.
  assert.ok(damageAfterArmor(100, MILITARY_GROUND_SPECS.wolf.armor) > damageAfterArmor(100, MILITARY_GROUND_SPECS.rhino.armor));
  assert.equal(damageAfterArmor(100, undefined), 100);
  assert.equal(damageAfterArmor(100, 1), 100);
  // Ein ungepanzertes Auto nimmt vollen Schaden.
  const sedan = new VehiclePhysics(getVehicleSpec('kestrel240'));
  sedan.applyDamage(50);
  assert.equal(sedan.health, getVehicleSpec('kestrel240').maxHealth - 50);
  // Viele Treffer zerstören den Panzer irgendwann trotzdem.
  for (let i = 0; i < 200; i += 1) tank.applyDamage(100);
  assert.equal(tank.destroyed, true);
});

test('Fahndung durch Militärwaffen: bis 5 Sterne, Hitze begrenzt', () => {
  assert.ok(wantedHeatForWeapon('tankCannon', 0) >= 20);
  let heat = 0;
  for (let i = 0; i < 4; i += 1) heat = wantedHeatForWeapon('tankCannon', heat);
  assert.equal(heat, 100);
  assert.equal(wantedStarsAfterShot(0, 'tankCannon'), 2);
  assert.equal(wantedStarsAfterShot(80, 'tankCannon'), 5);
  assert.equal(wantedStarsAfterShot(95, 'jeepMg'), 5);
  assert.equal(wantedStarsAfterShot(0, 'jeepMg'), 0);
  assert.ok(MILITARY_WEAPONS.heliRockets.heat >= 15);
  assert.ok(FLARE_CHARGES_MAX >= 2);
});

test('Angebote: Panzer, Hubschrauber, Jeep, LKW mit Kauf und Miete + Hinweis', () => {
  const ids = MILITARY_OFFERS.map((offer) => offer.id).sort();
  assert.deepEqual(ids, ['falkeAH', 'mule', 'rhino', 'wolf']);
  for (const offer of MILITARY_OFFERS) {
    assert.ok(offer.price >= 5000, `${offer.id} ist teuer`);
    assert.ok(offer.rentPrice > 0 && offer.rentPrice < offer.price);
    assert.ok(offer.description.length > 5);
  }
  assert.equal(getMilitaryOffer('rhino')?.kind, 'ground');
  assert.equal(getMilitaryOffer('falkeAH')?.kind, 'air');
  assert.equal(getMilitaryOffer('gibt-es-nicht'), null);
  // Militärfahrzeuge sind keine Autohaus-Angebote, aber in der Fahrzeugliste.
  assert.ok(VEHICLE_SPECS.rhino && VEHICLE_SPECS.wolf && VEHICLE_SPECS.mule);
});

test('Save: military additiv, alte Stände ohne Feld laden weiter', () => {
  const oldSave = createDefaultSave(1000);
  const raw = JSON.parse(JSON.stringify(oldSave)) as Record<string, unknown>;
  delete raw.military;
  delete raw.citylife;
  const migrated = sanitizeSave(raw);
  assert.deepEqual(migrated.military, createDefaultMilitarySave());
  assert.equal(migrated.military.heliOwned, false);
  // Eigene Werte werden bereinigt übernommen.
  const withMil = sanitizeMilitarySave({ heliOwned: true, shotsFired: -5, explosions: 12.7, purchases: 'x', rentals: 2 });
  assert.deepEqual(withMil, { heliOwned: true, shotsFired: 0, explosions: 13, purchases: 0, rentals: 2 });
  assert.equal(SAVE_KEY, 'nebelhafen.save.v1');
});

test('Version und Flug-Spec des Kampfhubschraubers', () => {
  assert.match(WEBGTA_VERSION, /^v\d+\.\d+$/);
  const [major, minor] = WEBGTA_VERSION.slice(1).split('.').map(Number);
  assert.ok(major > 3 || (major === 3 && minor >= 4), `Version muss mindestens v3.4 sein: ${WEBGTA_VERSION}`);
  assert.ok(MILITARY_HELI_SPEC.maxHealth >= 400);
  assert.ok(MILITARY_HELI_SPEC.yawRate > 1);
  assert.equal(MILITARY_HELI_SPEC.waterCapable, false);
});
