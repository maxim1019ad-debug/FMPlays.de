import assert from 'node:assert/strict';
import test from 'node:test';
import { VehiclePhysics } from '../vehicle/VehiclePhysics';
import { getVehicleSpec } from '../vehicle/vehicleData';
import {
  TIRE_BIT,
  findTireHit,
  flatTireAccelMul,
  flatTireCount,
  flatTirePull,
  flatTireRollingDrag,
  flatTireTopSpeedMul,
  tireWorldPosition,
  type TireTarget,
} from '../vehicle/tires';
import { WantedSystem } from './wanted';
import {
  FAST_ESCAPE_COOL_MUL,
  HELI_FROM_LEVEL,
  HELI_SIGHT_HEAT_RATE,
  SIGHT_HEAT_RATE,
  planEvade,
  unitSeesPlayer,
  type EvadeInput,
} from './evade';
import {
  OFFICER_RUN_SPEED,
  OFFICER_SPRINT_SPEED,
  accumulateBustedTimer,
  chooseDetour,
  shouldDeployOfficer,
  shouldOfficerShoot,
  stepOfficerMovement,
} from './onFoot';
import { getPoliceConfig } from './policeAI';

// ------------------------------------------------------------ Reifen platt schießen

test('Reifen: Weltpositionen liegen vorn/hinten und links/rechts richtig', () => {
  const spec = getVehicleSpec('precinct9');
  const pose = { x: 100, z: 50, heading: 0, spec };
  const fl = tireWorldPosition(pose, 'fl');
  const fr = tireWorldPosition(pose, 'fr');
  const rl = tireWorldPosition(pose, 'rl');
  assert.ok(fl.z > pose.z && rl.z < pose.z, 'vorn = +Z, hinten = -Z');
  assert.ok(fl.x > pose.x && fr.x < pose.x, 'fl links (+X), fr rechts (-X) bei heading 0');
  assert.ok(rl.x > pose.x && fr.x < pose.x);
  assert.ok(fl.y > 0.2 && fl.y < 0.8, 'Reifen liegt auf Radhöhe');
  // Drehung um 90°: vorn zeigt jetzt nach +X
  const turned = tireWorldPosition({ ...pose, heading: Math.PI / 2 }, 'fl');
  assert.ok(turned.x > pose.x + 1, 'vorn dreht mit der Blickrichtung');
});

test('Reifen: Kugel-Treffer erkennt den nächsten heilen Reifen und ignoriert platte', () => {
  const spec = getVehicleSpec('precinct9');
  const target: TireTarget = { index: 3, pose: { x: 0, z: 0, heading: 0, spec }, flatMask: 0 };
  const fl = tireWorldPosition(target.pose, 'fl');
  // Schuss von vorn (+Z) auf die linke Fahrzeugseite, knapp über dem Boden.
  const hit = findTireHit(fl.x, fl.y, 12, 0, 0, -1, [target], 60);
  assert.ok(hit, 'Treffer auf Vorderreifen');
  assert.equal(hit!.tire, 'fl');
  assert.equal(hit!.index, 3);
  // Eintritt in die Reifenkugel (Radius 0,46): t = Abstand − Radius auf der Z-Achse.
  assert.ok(hit!.t > 12 - fl.z - 0.5 && hit!.t < 12 - fl.z - 0.4, `t=${hit!.t.toFixed(3)}`);

  // Vorbeischuss auf der anderen Seite trifft nicht.
  const miss = findTireHit(-fl.x * 1.8, 3, 12, 0, 0, -1, [target], 60);
  assert.equal(miss, null);

  // Platte Reifen zählen nicht mehr: der Strahl geht weiter zum Hinterreifen.
  target.flatMask = TIRE_BIT.fl;
  const next = findTireHit(fl.x, fl.y, 12, 0, 0, -1, [target], 60);
  assert.ok(next);
  assert.equal(next!.tire, 'rl');

  // Alle Reifen platt → kein Treffer mehr.
  target.flatMask = 15;
  assert.equal(findTireHit(fl.x, fl.y, 12, 0, 0, -1, [target], 60), null);

  // Reichweite wird beachtet.
  target.flatMask = 0;
  assert.equal(findTireHit(fl.x, fl.y, 12, 0, 0, -1, [target], 5), null);
});

test('Reifen: Plattfuß-Faktoren (Tempo, Antrieb, Zug, Rollwiderstand)', () => {
  assert.equal(flatTireCount(0), 0);
  assert.equal(flatTireCount(TIRE_BIT.fl | TIRE_BIT.rr), 2);
  assert.equal(flatTireCount(15), 4);
  assert.equal(flatTireTopSpeedMul(0), 1);
  assert.ok(flatTireTopSpeedMul(TIRE_BIT.fl) < 1);
  assert.ok(flatTireTopSpeedMul(TIRE_BIT.fl | TIRE_BIT.fr) < flatTireTopSpeedMul(TIRE_BIT.fl));
  assert.ok(flatTireTopSpeedMul(15) >= 0.4);
  assert.equal(flatTireAccelMul(0), 1);
  assert.ok(flatTireAccelMul(TIRE_BIT.rl) < 1);
  assert.equal(flatTirePull(0), 0);
  assert.ok(flatTirePull(TIRE_BIT.fr) > 0, 'rechter Reifen platt → Zug nach rechts');
  assert.ok(flatTirePull(TIRE_BIT.rr) > 0);
  assert.ok(flatTirePull(TIRE_BIT.fl) < 0, 'linker Reifen platt → Zug nach links');
  assert.ok(flatTirePull(TIRE_BIT.rl) < 0);
  assert.equal(flatTirePull(TIRE_BIT.fl | TIRE_BIT.fr), 0, 'beide Seiten → kein Seitenzug');
  assert.ok(flatTireRollingDrag(TIRE_BIT.fl) > 0);
});

function driveStraight(p: VehiclePhysics, seconds: number): void {
  const dt = 1 / 60;
  const input = { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false };
  for (let i = 0; i < Math.round(seconds / dt); i += 1) {
    p.step(dt, input, [], { wetness: 0, surface: 'asphalt' });
  }
}

test('Fahrphysik: Platte Reifen machen das Auto langsamer', () => {
  const spec = getVehicleSpec('kestrel240');
  const healthy = new VehiclePhysics(spec);
  healthy.reset(0, 0, 0);
  const flat = new VehiclePhysics(spec);
  flat.reset(0, 0, 0);
  assert.equal(flat.punctureTire('fl'), true);
  assert.equal(flat.punctureTire('fl'), false, 'doppelt platt geht nur einmal');
  flat.punctureTire('fr');
  assert.equal(flat.flatTireCount, 2);

  driveStraight(healthy, 4);
  driveStraight(flat, 4);
  assert.ok(healthy.speed > 10, `gesund fährt (${healthy.speed.toFixed(1)} m/s)`);
  assert.ok(flat.speed < healthy.speed * 0.85, `platt ${flat.speed.toFixed(1)} < gesund ${healthy.speed.toFixed(1)}`);
  assert.ok(flat.z < healthy.z, 'kommt mit platten Reifen langsamer voran');

  flat.reset(0, 0, 0);
  assert.equal(flat.tireMask, 0);
  assert.equal(flat.flatTireCount, 0);
});

test('Fahrphysik: Einseitig platter Reifen zieht zur Seite', () => {
  const spec = getVehicleSpec('kestrel240');
  const healthy = new VehiclePhysics(spec);
  healthy.reset(0, 0, 0);
  driveStraight(healthy, 3);
  assert.ok(Math.abs(healthy.heading) < 1e-6, 'gesund fährt geradeaus');

  const pulled = new VehiclePhysics(spec);
  pulled.reset(0, 0, 0);
  pulled.punctureTire('fr');
  driveStraight(pulled, 3);
  // Zug nach rechts = negativer Heading-Winkel (rechts = -X bei heading 0).
  assert.ok(pulled.heading < -0.02, `zieht nach rechts (heading ${pulled.heading.toFixed(3)})`);
  assert.ok(pulled.x < -0.05, 'läuft seitlich nach rechts weg');
});

// ------------------------------------------------------------ Fahndung: Sichtkontakt & Flucht

test('Fahndung: Sichtkontakt erhöht Hitze nur mit Rate und kann Sterne bringen', () => {
  const wanted = new WantedSystem();
  wanted.addHeat(9, 'Start');
  assert.equal(wanted.level, 0);
  // Ohne Option bleibt Sicht ohne Hitze-Änderung (altes Verhalten).
  for (let i = 0; i < 20; i += 1) wanted.update(0.1, true);
  assert.equal(wanted.heat, 9);
  // Mit Sichtrate steigt die Hitze langsam und erreicht 1 Stern.
  for (let i = 0; i < 40; i += 1) wanted.update(0.1, true, 'Sichtkontakt', { sightHeatRate: SIGHT_HEAT_RATE });
  assert.ok(wanted.heat > 9 + 1.5, `Hitze steigt (${wanted.heat.toFixed(2)})`);
  assert.ok(wanted.heat < 20, 'aber langsam, nicht sofort viele Sterne');
  assert.equal(wanted.level, 1);
  // Sichtkontakt deckelt bei 100 und springt nicht schneller als die Rate.
  for (let i = 0; i < 4000; i += 1) wanted.update(0.1, true, '', { sightHeatRate: SIGHT_HEAT_RATE });
  assert.equal(wanted.heat, 100);
  assert.equal(wanted.level, 5);
});

test('Fahndung: Heli hält die Ruhezeit fest, schnelle Flucht kühlt schneller', () => {
  const held = new WantedSystem();
  held.addHeat(70, 'Jagd');
  for (let i = 0; i < 300; i += 1) held.update(0.1, false, 'Heli', { holdCooldown: true });
  assert.equal(held.heat, 70, 'Heli verhindert Abkühlen');

  const fast = new WantedSystem();
  fast.addHeat(70, 'Jagd');
  for (let i = 0; i < 80; i += 1) fast.update(0.1, false, 'Flucht', { coolRateMul: FAST_ESCAPE_COOL_MUL });
  const normal = new WantedSystem();
  normal.addHeat(70, 'Jagd');
  for (let i = 0; i < 80; i += 1) normal.update(0.1, false);
  assert.ok(fast.heat < normal.heat - 3, `schnelle Flucht kühlt schneller (${fast.heat.toFixed(1)} < ${normal.heat.toFixed(1)})`);
});

const baseEvade: EvadeInput = {
  level: 2,
  inSight: false,
  heliActive: false,
  heliSeesPlayer: false,
  playerOnFoot: false,
  playerSpeed: 28,
  nearestPursuerDist: 90,
  hidden: false,
};

test('Flucht: schnelles Wegfahren ohne Heli funktioniert', () => {
  const plan = planEvade(baseEvade);
  assert.equal(plan.fastEscape, true);
  assert.equal(plan.holdCooldown, false);
  assert.equal(plan.inSightForWanted, false);
  assert.ok(plan.coolRateMul > 1);
});

test('Flucht: zu langsam, zu nah oder in Sicht → kein schneller Escape', () => {
  assert.equal(planEvade({ ...baseEvade, playerSpeed: 8 }).fastEscape, false);
  assert.equal(planEvade({ ...baseEvade, nearestPursuerDist: 25 }).fastEscape, false);
  assert.equal(planEvade({ ...baseEvade, inSight: true }).fastEscape, false);
  assert.equal(planEvade({ ...baseEvade, playerOnFoot: true, playerSpeed: 7 }).fastEscape, false);
});

test('Flucht: Mit Heli (ab 4 Sternen) hilft schnelles Wegfahren nichts mehr', () => {
  const input: EvadeInput = {
    ...baseEvade,
    level: HELI_FROM_LEVEL,
    heliActive: true,
    heliSeesPlayer: true,
  };
  const plan = planEvade(input);
  assert.equal(plan.heliHolds, true);
  assert.equal(plan.fastEscape, false, 'schnelles Fahren bringt nichts, solange der Heli sieht');
  assert.equal(plan.holdCooldown, true, 'Fahndung bleibt oben');
  assert.equal(plan.inSightForWanted, true);
  assert.equal(plan.sightHeatRate, HELI_SIGHT_HEAT_RATE);

  // Untertauchen (Gebäude/Deckung) oder Heli verliert die Sicht → Suche sinkt wieder.
  const hidden = planEvade({ ...input, hidden: true, heliSeesPlayer: false });
  assert.equal(hidden.heliHolds, false);
  assert.equal(hidden.holdCooldown, false);
  assert.equal(hidden.sightHeatRate, 0);
});

test('Flucht: Sichtkontakt am Boden erhöht die Fahndung', () => {
  const plan = planEvade({ ...baseEvade, inSight: true, playerOnFoot: true, playerSpeed: 3 });
  assert.equal(plan.inSightForWanted, true);
  assert.ok(plan.sightHeatRate > 0);
  assert.equal(plan.fastEscape, false);
});

test('Sichtkegel: vorne in Reichweite sichtbar, hinten außerhalb Nahbereich nicht', () => {
  const unit = { x: 0, z: 0, heading: 0, halfAngle: 0.9, range: 30, closeRange: 7 };
  assert.equal(unitSeesPlayer(unit, 0, 20), true, 'direkt vorne');
  assert.equal(unitSeesPlayer(unit, 0, 40), false, 'zu weit');
  assert.equal(unitSeesPlayer(unit, 0, -15), false, 'hinten außer Nahbereich');
  assert.equal(unitSeesPlayer(unit, 0, -4), true, 'hinten ganz nah');
  assert.equal(unitSeesPlayer(unit, 30, 0), false, 'seitlich außerhalb des Kegels');
  // Ducken (stealth 0.6) verkürzt die Sichtweite.
  assert.equal(unitSeesPlayer(unit, 0, 20, 0.6), false);
  assert.equal(unitSeesPlayer(unit, 0, 10, 0.6), true);
});

// ------------------------------------------------------------ Polizisten zu Fuß

test('Aussteigen: nur wenn das Auto steht und der Spieler in der Nähe ist', () => {
  const base = { crew: 2, carSpeed: 0, dist: 18, playerOnFoot: true, playerFleeing: false };
  assert.equal(shouldDeployOfficer(base), true);
  assert.equal(shouldDeployOfficer({ ...base, crew: 0 }), false);
  assert.equal(shouldDeployOfficer({ ...base, carSpeed: 12 }), false, 'kein Sprung bei Tempo 12');
  assert.equal(shouldDeployOfficer({ ...base, dist: 45 }), false, 'zu weit weg');
  // Spieler im Auto: nur wenn das Polizeiauto steht und nah ist (oder der Spieler flieht).
  assert.equal(shouldDeployOfficer({ ...base, playerOnFoot: false, dist: 30, playerFleeing: false }), false);
  assert.equal(shouldDeployOfficer({ ...base, playerOnFoot: false, dist: 10, playerFleeing: false }), true);
  assert.equal(shouldDeployOfficer({ ...base, playerOnFoot: false, dist: 16, playerFleeing: true }), true);
});

test('Beamte: sprinten kurz, laufen sonst und erholen sich', () => {
  const sprint = stepOfficerMovement(12, 1, false, 0.1);
  assert.equal(sprint.sprinting, true);
  assert.equal(sprint.speed, OFFICER_SPRINT_SPEED);
  assert.ok(sprint.stamina < 1);
  const run = stepOfficerMovement(30, 1, false, 0.1);
  assert.equal(run.sprinting, false, 'auf weiter Distanz nur laufen');
  assert.equal(run.speed, OFFICER_RUN_SPEED);
  // Ausdauer leer → kein Sprint mehr, läuft weiter.
  const exhausted = stepOfficerMovement(12, 0.05, false, 0.1);
  assert.equal(exhausted.sprinting, false);
  // Erholung: nach Sprint steigt die Ausdauer beim Laufen wieder.
  const recover = stepOfficerMovement(30, 0.3, false, 0.5);
  assert.ok(recover.stamina > 0.3);
  // Einfache KI (Low) ist etwas langsamer.
  assert.ok(stepOfficerMovement(30, 1, true, 0.1).speed < OFFICER_RUN_SPEED);
});

test('Beamte schießen erst ab höherer Fahndung', () => {
  assert.equal(shouldOfficerShoot(1, 10), false, '1 Stern: nur jagen/verhaften');
  assert.equal(shouldOfficerShoot(2, 10), true);
  assert.equal(shouldOfficerShoot(4, 16), true);
  assert.equal(shouldOfficerShoot(4, 2), false, 'auf Tuchfühlung nicht schießen');
  assert.equal(shouldOfficerShoot(4, 30), false, 'außer Reichweite');
});

test('Beamte weichen an Ecken seitlich aus', () => {
  // Ziel geradeaus (+Z), links frei, rechts blockiert → Ausweichrichtung nach links (+X).
  const left = chooseDetour(0, 1, true, false);
  assert.ok(left.x > 0.9 && Math.abs(left.z) < 0.01);
  const right = chooseDetour(0, 1, false, true);
  assert.ok(right.x < -0.9 && Math.abs(right.z) < 0.01);
  // Senkrecht zur Zielrichtung (kein Vorwärts-Schub in die Wand).
  assert.ok(Math.abs(left.x * 0 + left.z * 1) < 1e-9);
});

test('Busted: Beamter bei Fuß stellt den Spieler fest (Timer läuft hoch)', () => {
  // Spieler steht still, Beamter kommt in Reichweite → nach 2,5 s verhaftet.
  let timer = 0;
  for (let i = 0; i < 30; i += 1) timer = accumulateBustedTimer(timer, 0.1, true, true, true);
  assert.ok(timer >= 2.5 - 1e-6, `Timer voll (${timer.toFixed(2)})`);
  // Spieler rennt weg (nicht mehr langsam) → Timer sinkt wieder.
  const decayed = accumulateBustedTimer(timer, 0.5, true, true, false);
  assert.ok(decayed < timer);
  // Beamter außer Reichweite → sinkt.
  assert.ok(accumulateBustedTimer(timer, 0.5, true, false, true) < timer);
  // Keine Fahndung/Tod → schneller Abbau.
  assert.equal(accumulateBustedTimer(timer, 1, false, true, true), timer - 2);
});

test('Polizei-Konfiguration: Heli ab 4 Sternen, Crew je Auto vorhanden', () => {
  for (const preset of ['low', 'medium', 'high']) {
    const cfg = getPoliceConfig(preset);
    assert.equal(cfg.heliFromLevel, 4, `${preset}: Heli ab 4 Sternen`);
    assert.equal(cfg.crewPerCar.length, 6);
    assert.ok(cfg.crewPerCar[1]! >= 1, `${preset}: ab 1 Stern steigt ein Beamter aus`);
    assert.ok(cfg.crewPerCar[5]! >= 2, `${preset}: ab 5 Sternen zwei je Auto`);
    assert.ok(cfg.maxOfficers >= 6);
  }
});
