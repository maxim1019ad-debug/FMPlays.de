import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMERGENCY_ARRIVE_RADIUS,
  EMERGENCY_DRIVE_SPEED,
  EMERGENCY_REWARD,
  EMERGENCY_STATIONS,
  FIRE_AUTO_BURNOUT_SEC,
  FIRE_SPRAY_POWER,
  createFire,
  canDispatch,
  emergencyReward,
  isValidEmergencyNumber,
  nearestEmergencyStation,
  needsParamedic,
  paramedicHeal,
  serviceForNumber,
  stepEmergencyDrive,
  stepFire,
  waterPowerAt,
} from './emergencyLogic.ts';

test('Notrufnummern: 110 → Polizei, 112 → Feuerwehr/Notdienst', () => {
  assert.equal(serviceForNumber('110'), 'police');
  assert.equal(serviceForNumber('112'), 'fire');
  assert.equal(serviceForNumber(' 112 '), 'fire');
  assert.equal(serviceForNumber('911'), null);
  assert.equal(isValidEmergencyNumber('110'), true);
  assert.equal(isValidEmergencyNumber('112'), true);
  assert.equal(isValidEmergencyNumber('123'), false);
});

test('Feuer: brennt, wird mit Wasser gelöscht und erlischt sonst von selbst', () => {
  let car = createFire(1, 'car', 10, 0, 20);
  assert.equal(car.active, true);
  assert.ok(car.health > 0);
  // Ohne Wasser brennt es weiter.
  car = stepFire(car, 1, 0);
  assert.equal(car.active, true);
  assert.ok(car.age >= 1);

  // Mit Wasser sinkt die Gesundheit und das Feuer erlischt.
  let trash = createFire(2, 'trash', 0, 0, 0);
  let guard = 0;
  while (trash.active && guard < 100) {
    trash = stepFire(trash, 0.25, FIRE_SPRAY_POWER);
    guard += 1;
  }
  assert.equal(trash.active, false, 'Mülltonne gelöscht');
  assert.equal(trash.health, 0);
  assert.ok(guard < 30, 'Löschen dauert nur wenige Sekunden');

  // Gebäudebrand braucht länger als ein Autobrand.
  const carStart = createFire(3, 'car', 0, 0, 0);
  const building = createFire(4, 'building', 0, 0, 0);
  assert.ok(building.maxHealth > carStart.maxHealth);

  // Ohne Löschen erlischt ein Feuer nach der Auto-Ausbrand-Zeit.
  let old = createFire(5, 'trash', 0, 0, 0);
  old = { ...old, age: FIRE_AUTO_BURNOUT_SEC.trash - 0.1 };
  old = stepFire(old, 0.2, 0);
  assert.equal(old.active, false);
});

test('Wasserleistung sinkt mit der Entfernung und ist außerhalb der Reichweite 0', () => {
  const near = waterPowerAt(1, 40);
  const far = waterPowerAt(12, 40);
  assert.ok(near > far);
  assert.equal(waterPowerAt(30, 40), 0);
  assert.equal(waterPowerAt(Number.NaN, 40), 0);
});

test('Sanitäter: heilen nur bei Verletzung, mit fester Rate', () => {
  assert.equal(needsParamedic(100), false);
  assert.equal(needsParamedic(99), true);
  assert.equal(needsParamedic(40), true);
  assert.ok(Math.abs(paramedicHeal(0.25) - 4) < 1e-6);
  assert.equal(paramedicHeal(0), 0);
  assert.equal(paramedicHeal(-1), 0);
  // Sehr große Frames werden begrenzt (max. 0,25 s pro Tick).
  assert.ok(paramedicHeal(5) <= 4 + 1e-6);
});

test('Einsatz-Belohnung nur, wenn der Spieler das Einsatzfahrzeug gefahren hat', () => {
  assert.equal(emergencyReward('fire', true), EMERGENCY_REWARD.fire);
  assert.equal(emergencyReward('ambulance', true), EMERGENCY_REWARD.ambulance);
  assert.equal(emergencyReward('fire', false), 0);
  assert.equal(emergencyReward('police', true), 0);
  assert.equal(canDispatch(100, 90), true);
  assert.equal(canDispatch(95, 90), false);
  assert.equal(canDispatch(0, Number.NaN), true);
});

test('Notdienste starten an ihrer Wache bzw. am Krankenhaus (nicht am Einsatzort)', () => {
  assert.ok(EMERGENCY_STATIONS.length >= 4);
  const fire = nearestEmergencyStation('fire', -900, 400);
  assert.equal(fire.id, 'rettungswache');
  assert.deepEqual([fire.x, fire.z], [200, 200]);
  const ambulance = nearestEmergencyStation('ambulance', 900, 500);
  assert.equal(ambulance.id, 'neon-medical');
  assert.deepEqual([ambulance.x, ambulance.z], [-280, -280]);
  // Polizei: je nach Einsatzort die nächstgelegene Wache.
  assert.equal(nearestEmergencyStation('police', -100, -100).id, 'revier-1');
  assert.equal(nearestEmergencyStation('police', -400, 400).id, 'hafenwache');
});

test('Einsatzfahrzeug fährt vom Startpunkt mit fester Geschwindigkeit zum Einsatzort', () => {
  const target = { x: 260, z: 200 };
  let pose = { x: 200, z: 200, heading: 0 };
  let steps = 0;
  let arrived = false;
  while (!arrived && steps < 500) {
    const next = stepEmergencyDrive(pose, target, 0.1);
    pose = { x: next.x, z: next.z, heading: next.heading };
    arrived = next.arrived;
    steps += 1;
  }
  assert.equal(arrived, true);
  // 60 m bei 15 m/s bis auf 7 m heran: ca. 3,5 s.
  assert.ok(steps >= 30 && steps <= 40, `Schritte: ${steps}`);
  assert.ok(Math.hypot(pose.x - target.x, pose.z - target.z) <= EMERGENCY_ARRIVE_RADIUS + 0.01);
  assert.ok(Math.abs(pose.heading - Math.PI / 2) < 1e-6);
  // Kein Überschießen bei großen Zeitschritten.
  const jump = stepEmergencyDrive({ x: 200, z: 200, heading: 0 }, target, 100);
  assert.equal(jump.arrived, true);
  assert.ok(Math.hypot(jump.x - target.x, jump.z - target.z) <= EMERGENCY_ARRIVE_RADIUS + 0.01);
  assert.equal(EMERGENCY_DRIVE_SPEED, 15);
});
