import assert from 'node:assert/strict';
import test from 'node:test';
import { AIRCRAFT_SPECS } from '../airwater/airwaterData';
import { IDLE_FLIGHT_INPUT, PlanePhysics, type FlightEnv, type FlightInput } from '../airwater/flightPhysics';
import { SAVE_KEY, SaveManager, type StorageLike } from '../save/SaveManager';
import { getGroundHeight } from '../world/cityPlan';
import {
  AIRPORT,
  airportColliders,
  airportGroundHeight,
  airportWaterLevelAt,
  isOnAirport,
  isOnAirportRunway,
  isOnKiefernsee,
} from './airportPlan';
import {
  FLIGHT_CHALLENGES,
  FLIGHT_LESSONS,
  FLIGHT_LESSON_BY_ID,
  PLANE_OFFER_BY_ID,
  aircraftAllowedFor,
  createDefaultAirportSave,
  createFlightActivity,
  evaluatePlanePurchase,
  formatFlightTime,
  planePrice,
  recordChallengeDone,
  recordLessonDone,
  sanitizeAirportSave,
  stepFlightActivity,
  towerMessage,
  type FlightActivityState,
  type FlightPose,
} from './flightSchool';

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

/** Flug-Umgebung für Tests: Bodenhöhe inkl. Flughafen, Wasser nur auf dem Kiefernsee. */
function makeEnv(): FlightEnv {
  return {
    groundAt: (x, z) => getGroundHeight(x, z),
    waterAt: (x, z) => isOnKiefernsee(x, z),
    waterLevelAt: (x, z) => airportWaterLevelAt(x, z) ?? -0.35,
    timeSec: 0,
  };
}

test('Flughafen liegt im Südosten außerhalb des Rings und kollidiert nicht mit Stadt/Land', () => {
  assert.ok(AIRPORT.minX >= 800, 'östlich der Stadtgrenze');
  assert.ok(AIRPORT.minZ >= 400, 'südlicher Stadtrand');
  assert.ok(AIRPORT.maxX <= 1240 && AIRPORT.maxZ <= 720);
  // Zufahrt schließt an die Ringautobahn an (z = 560, Ostausfahrt).
  assert.equal(AIRPORT.accessRoad.z, 560);
  assert.equal(AIRPORT.accessRoad.x0, 800);
  // Bahn liegt komplett auf der Flughafenfläche.
  const r = AIRPORT.runway;
  assert.ok(r.x0 >= AIRPORT.minX && r.x1 <= AIRPORT.maxX && r.z0 >= AIRPORT.minZ && r.z1 <= AIRPORT.maxZ);
  assert.ok(isOnAirportRunway(r.spawnX, r.spawnZ), 'Skylark startet auf der Bahn');
  assert.equal(getGroundHeight(r.spawnX, r.spawnZ), airportGroundHeight(r.spawnX, r.spawnZ));
  // Gebäude stehen nicht auf Bahn/Rollweg/Vorfeld und nicht auf der Zufahrt.
  for (const c of airportColliders()) {
    assert.ok(c.x1 < r.x0 || c.x0 > r.x1 || c.z1 < r.z0 || c.z0 > r.z1, `${c.id} nicht auf der Bahn`);
    assert.ok(c.z1 < AIRPORT.accessRoad.z - AIRPORT.accessRoad.halfWidth || c.z0 > AIRPORT.accessRoad.z + AIRPORT.accessRoad.halfWidth, `${c.id} nicht auf der Zufahrt`);
    assert.ok(isOnAirport((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2), `${c.id} auf der Flughafenfläche`);
  }
  // Terminaltür ist auf der Südseite und liegt nicht in einem Kollider.
  const door = { x: AIRPORT.terminal.doorX, z: AIRPORT.terminal.doorZ };
  assert.ok(isOnAirport(door.x, door.z));
  assert.ok(door.z >= AIRPORT.terminal.z1, 'Tür zeigt nach Süden');
  assert.equal(AIRPORT.terminal.doorX, 990);
});

test('Neue Flugzeuge Skylark und Möwe haben sinnvolle Flugphysik-Grundwerte', () => {
  const skylark = AIRCRAFT_SPECS.skylark;
  const moewe = AIRCRAFT_SPECS.moewe;
  assert.equal(skylark.kind, 'plane');
  assert.equal(skylark.waterCapable, false);
  assert.equal(moewe.kind, 'plane');
  assert.equal(moewe.waterCapable, true);
  assert.equal(PLANE_OFFER_BY_ID.skylark.price, 25000);
  assert.equal(PLANE_OFFER_BY_ID.moewe.price, 32000);
  assert.ok(skylark.liftOffSpeed < skylark.maxSpeed && skylark.stallSpeed < skylark.liftOffSpeed);
  assert.ok(moewe.liftOffSpeed < moewe.maxSpeed && moewe.stallSpeed < moewe.liftOffSpeed);
  // Stall-Gefahr nicht zu streng: Abheben ist schon knapp unter Höchstgeschwindigkeit möglich.
  assert.ok(skylark.liftOffSpeed <= skylark.maxSpeed * 0.45);
  assert.ok(moewe.liftOffSpeed <= moewe.maxSpeed * 0.48);
});

test('Skylark hebt auf Bahn 09/27 ab und landet sanft wieder', () => {
  const spec = AIRCRAFT_SPECS.skylark;
  const plane = new PlanePhysics(spec);
  const env = makeEnv();
  const r = AIRPORT.runway;
  plane.reset(r.spawnX, r.y + 0.52, r.spawnZ, r.spawnHeading);
  const gas: FlightInput = { ...IDLE_FLIGHT_INPUT, forward: 1 };
  // Rollen bis zur Abhebegeschwindigkeit.
  for (let i = 0; i < 600 && plane.speed < spec.liftOffSpeed; i += 1) plane.step(1 / 60, gas, env);
  assert.ok(plane.onGround, 'noch am Boden ohne Ziehen');
  assert.ok(plane.speed >= spec.liftOffSpeed, `schnell genug (${plane.speed.toFixed(1)} m/s)`);
  // Ziehen -> abheben.
  for (let i = 0; i < 30; i += 1) plane.step(1 / 60, { ...gas, up: 1 }, env);
  assert.equal(plane.onGround, false, 'abgehoben');
  assert.ok(plane.y > r.y + 0.6, 'Höhe gewonnen');
  assert.ok(plane.stalled === false || plane.speed > spec.stallSpeed, 'kein Strömungsabriss direkt nach dem Start');
  // Sinkflug und Landung auf der Bahn.
  plane.y = 8;
  plane.vy = 0;
  plane.speed = 30;
  plane.pitch = 0;
  plane.roll = 0;
  plane.x = 1000;
  plane.z = 651;
  const before = plane.health;
  for (let i = 0; i < 900 && !plane.onGround; i += 1) {
    plane.step(1 / 60, { ...IDLE_FLIGHT_INPUT, down: i < 60 ? 1 : 0, backward: plane.speed > 28 ? 1 : 0 }, env);
  }
  assert.equal(plane.onGround, true, 'wieder am Boden');
  assert.equal(plane.destroyed, false);
  assert.ok(plane.health >= before - 40, `Landung nicht zu hart (${plane.health})`);
});

test('Möwe landet und startet auf dem Kiefernsee, Skylark bruchlandet dort', () => {
  const lake = AIRPORT.lake;
  const env = makeEnv();
  const moewe = new PlanePhysics(AIRCRAFT_SPECS.moewe);
  moewe.reset(lake.x, 2.4, lake.z, Math.PI / 2);
  moewe.speed = 20;
  moewe.onGround = false;
  for (let i = 0; i < 300 && !moewe.onGround; i += 1) {
    moewe.step(1 / 60, { ...IDLE_FLIGHT_INPUT, down: i < 30 ? 1 : 0 }, env);
  }
  assert.equal(moewe.onGround, true, 'auf dem See aufgesetzt');
  assert.equal(moewe.onWater, true, 'Wasserlandung erkannt');
  assert.ok(Math.abs(moewe.y - (lake.waterY + 0.42)) < 0.05, `schwimmt auf der Möwe-Höhe (${moewe.y.toFixed(2)})`);
  assert.ok(moewe.health > AIRCRAFT_SPECS.moewe.maxHealth - 45, 'weiche Wasserlandung');
  // Vom See starten (frische Möwe am Westrand des Sees, Kurs nach Osten).
  const start = new PlanePhysics(AIRCRAFT_SPECS.moewe);
  start.reset(lake.x - 55, lake.waterY + 0.42, lake.z, Math.PI / 2);
  const gas: FlightInput = { ...IDLE_FLIGHT_INPUT, forward: 1 };
  for (let i = 0; i < 600 && start.speed < AIRCRAFT_SPECS.moewe.liftOffSpeed; i += 1) start.step(1 / 60, gas, env);
  assert.equal(start.onWater, true, 'rollt auf dem Wasser');
  for (let i = 0; i < 30; i += 1) start.step(1 / 60, { ...gas, up: 1 }, env);
  assert.equal(start.onGround, false, 'vom Kiefernsee abgehoben');

  // Skylark (kein Wasserflugzeug) bruchlandet auf dem See.
  const skylark = new PlanePhysics(AIRCRAFT_SPECS.skylark);
  skylark.reset(lake.x, 2.4, lake.z, Math.PI / 2);
  skylark.speed = 24;
  skylark.onGround = false;
  for (let i = 0; i < 300 && !skylark.onGround; i += 1) {
    skylark.step(1 / 60, { ...IDLE_FLIGHT_INPUT, down: i < 30 ? 1 : 0 }, env);
  }
  assert.equal(skylark.onGround, true);
  assert.ok(skylark.health < AIRCRAFT_SPECS.skylark.maxHealth, 'Bruchlandung kostet Leben');
});

test('Flugschule: 4 Flugstunden und 3 Ring-Herausforderungen mit gültigen Ringen', () => {
  assert.equal(FLIGHT_LESSONS.length, 4);
  assert.equal(FLIGHT_CHALLENGES.length, 3);
  for (const def of [...FLIGHT_LESSONS, ...FLIGHT_CHALLENGES]) {
    assert.ok(def.reward >= 400 && def.timeLimitSec >= 100, def.id);
    assert.ok(def.rings.length >= 3, def.id);
    for (const ring of def.rings) {
      assert.ok(Math.abs(ring.x) <= 1500 && Math.abs(ring.z) <= 800, `${def.id}: Ring in der Welt`);
      assert.ok(ring.y >= 0 && ring.y <= 400, `${def.id}: Ringhöhe plausibel`);
      assert.ok(ring.radius >= 20, `${def.id}: Ring nicht zu klein`);
    }
  }
  assert.equal(FLIGHT_LESSON_BY_ID.frachtflug.aircraft, 'water');
  assert.equal(aircraftAllowedFor('water', 'moewe'), true);
  assert.equal(aircraftAllowedFor('water', 'skylark'), false);
  assert.equal(aircraftAllowedFor('any', 'skylark'), true);
  assert.equal(aircraftAllowedFor('any', 'heli'), false);
});

test('Flugstunde: Ringe in Reihenfolge, Belohnung, Zeitlimit und Lande-Ring', () => {
  const def = FLIGHT_LESSON_BY_ID.platzrunde;
  const state = createFlightActivity('lesson', 'platzrunde') as FlightActivityState;
  assert.ok(state);
  assert.equal(state.total, def.rings.length);
  const pose = (i: number): FlightPose => ({ x: def.rings[i]!.x, y: def.rings[i]!.y, z: def.rings[i]!.z, grounded: false, onWater: false });
  // Falscher Ring zuerst zählt nicht.
  const wrong = stepFlightActivity(state, pose(1), 0.1);
  assert.equal(wrong.passed, false);
  assert.equal(state.nextIndex, 0);
  for (let i = 0; i < def.rings.length; i += 1) {
    const step = stepFlightActivity(state, pose(i), 0.2);
    assert.equal(step.passed, true, `Ring ${i}`);
    if (i < def.rings.length - 1) assert.equal(step.completed, false);
    else {
      assert.equal(step.completed, true);
      assert.equal(step.reward, def.reward);
    }
  }
  assert.equal(state.status, 'completed');

  // Lande-Ring (Notlandung) zählt nur am Boden.
  const landing = createFlightActivity('lesson', 'notlandung') as FlightActivityState;
  const def2 = FLIGHT_LESSON_BY_ID.notlandung;
  for (let i = 0; i < def2.rings.length - 1; i += 1) {
    stepFlightActivity(landing, { x: def2.rings[i]!.x, y: def2.rings[i]!.y, z: def2.rings[i]!.z, grounded: false, onWater: false }, 0.2);
  }
  const last = def2.rings[def2.rings.length - 1]!;
  const airStep = stepFlightActivity(landing, { x: last.x, y: last.y + 8, z: last.z, grounded: false, onWater: false }, 0.2);
  assert.equal(airStep.passed, false, 'in der Luft zählt der Lande-Ring nicht');
  const groundStep = stepFlightActivity(landing, { x: last.x, y: last.y, z: last.z, grounded: true, onWater: false }, 0.2);
  assert.equal(groundStep.completed, true, 'am Boden abgeschlossen');

  // Zeitlimit.
  const slow = createFlightActivity('challenge', 'stadt') as FlightActivityState;
  const fail = stepFlightActivity(slow, { x: 0, y: 300, z: 0, grounded: false, onWater: false }, 500);
  assert.equal(fail.failed, true);
  assert.equal(slow.status, 'failed');
  assert.equal(formatFlightTime(75.4), '1:15');
});

test('Herausforderungen: Rekord wird nur verbessert, nicht verschlechtert', () => {
  let save = createDefaultAirportSave();
  save = recordChallengeDone(save, 'stadt', 82.5);
  assert.equal(save.challengeBest.stadt, 82.5);
  assert.deepEqual(save.challengesDone, ['stadt']);
  save = recordChallengeDone(save, 'stadt', 95);
  assert.equal(save.challengeBest.stadt, 82.5, 'schlechtere Zeit überschreibt Rekord nicht');
  save = recordChallengeDone(save, 'stadt', 70.2);
  assert.equal(save.challengeBest.stadt, 70.2, 'bessere Zeit wird Rekord');
  assert.deepEqual(save.challengesDone, ['stadt']);
});

test('Flugzeugkauf: Preis, 10 % Rabatt nach Platzrunde, Geld und Besitz geprüft', () => {
  const fresh = createDefaultAirportSave();
  assert.equal(planePrice('skylark', fresh), 25000);
  assert.equal(planePrice('moewe', fresh), 32000);
  const poor = evaluatePlanePurchase('skylark', 24999, fresh);
  assert.equal(poor.ok, false);
  const buy = evaluatePlanePurchase('skylark', 26000, fresh);
  assert.equal(buy.ok, true);
  if (buy.ok) {
    assert.equal(buy.price, 25000);
    assert.deepEqual(buy.save.ownedPlanes, ['skylark']);
  }
  const again = evaluatePlanePurchase('skylark', 99999, buy.ok ? buy.save : fresh);
  assert.equal(again.ok, false, 'nicht doppelt kaufbar');

  const trained = recordLessonDone(fresh, 'platzrunde');
  assert.equal(planePrice('skylark', trained), 22500);
  assert.equal(planePrice('moewe', trained), 28800);
  const discountBuy = evaluatePlanePurchase('moewe', 28800, trained);
  assert.equal(discountBuy.ok, true);
  if (discountBuy.ok) assert.equal(discountBuy.price, 28800);
});

test('Tower-Funk liefert Sprüche für Start, Landung und Aufgaben', () => {
  for (const kind of ['takeoffCleared', 'airborne', 'landingCleared', 'touchdown', 'lessonStart', 'lessonDone', 'challengeStart', 'challengeDone', 'fail', 'crash', 'purchase'] as const) {
    const text = towerMessage(kind, 'Skylark');
    assert.ok(text.length > 20, kind);
    assert.ok(/Tower|Fluglehrer/.test(text), `${kind}: Funk-Spruch`);
  }
});

test('Save-Kompatibilität: alter Stand ohne airport lädt, neuer Fortschritt wird gespeichert', () => {
  const oldSave = {
    version: 2,
    savedAt: 500,
    player: { x: 12, z: -34, heading: 0.5, health: 80, armor: 10, cash: 30000, stamina: 90 },
    rural: { discovered: ['kiste-1'] },
  };
  const storage = new MemoryStorage();
  storage.setItem(SAVE_KEY, JSON.stringify(oldSave));
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  assert.equal(save.status, 'ok');
  assert.deepEqual(save.state.airport, createDefaultAirportSave());
  assert.deepEqual(save.state.rural.discovered, ['kiste-1']);
  assert.ok(save.state.airwater && save.state.citylife);
  save.updateAirport({ ownedPlanes: ['skylark'], lessonsDone: ['platzrunde'], challengeBest: { stadt: 81.25 } });
  assert.equal(save.save('manual'), true);
  const raw = JSON.parse(storage.getItem(SAVE_KEY)!) as { airport?: unknown };
  assert.deepEqual(raw.airport, {
    ownedPlanes: ['skylark'],
    lessonsDone: ['platzrunde'],
    challengesDone: [],
    challengeBest: { stadt: 81.25 },
  });
  const again = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(again.status, 'ok');
  assert.deepEqual(again.state.airport.ownedPlanes, ['skylark']);
  assert.equal(again.state.airport.challengeBest.stadt, 81.25);
});

test('Save-Sanitize verwirft unbekannte Flugzeuge, Aufgaben und ungültige Zeiten', () => {
  const clean = sanitizeAirportSave({
    ownedPlanes: ['skylark', 'unbekannt', 'moewe', 'skylark'],
    lessonsDone: ['platzrunde', 'quatsch'],
    challengesDone: ['see', 42],
    challengeBest: { stadt: 90.123, kueste: -5, see: 'schnell', fremd: 10 },
  });
  assert.deepEqual(clean.ownedPlanes, ['skylark', 'moewe']);
  assert.deepEqual(clean.lessonsDone, ['platzrunde']);
  assert.deepEqual(clean.challengesDone, ['see']);
  assert.deepEqual(clean.challengeBest, { stadt: 90.12 });
  assert.deepEqual(sanitizeAirportSave(null), createDefaultAirportSave());
});
