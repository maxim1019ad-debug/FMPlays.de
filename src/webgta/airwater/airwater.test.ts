import test from 'node:test';
import assert from 'node:assert/strict';
import { WATER_LEVEL, getGroundHeight } from '../world/cityPlan.ts';
import {
  AIRCRAFT_SPECS,
  AIRWATER_SPAWNS,
  AIR_RACE,
  BOAT_RACE,
  BOAT_SPECS,
  HELIPADS,
  RUNWAY,
  airwaterGroundHeight,
  boatWaterLevelAt,
  isAircraftId,
  isBoatId,
  isBoatWater,
  isOnRunway,
} from './airwaterData.ts';
import { BoatPhysics, IDLE_BOAT_INPUT, waveHeightAt, waterSurfaceAt } from './boatPhysics.ts';
import { HeliPhysics, IDLE_FLIGHT_INPUT, PlanePhysics, type FlightInput } from './flightPhysics.ts';
import {
  createRaceState,
  formatRaceTime,
  recordRaceCompletion,
  startRace,
  updateRace,
} from './raceLogic.ts';
import { SaveManager, createDefaultSave, sanitizeSave } from '../save/SaveManager.ts';

const WORLD_GROUND = (x: number, z: number): number => getGroundHeight(x, z);
const WATER_AT = (x: number, z: number): boolean => isBoatWater(x, z) && !(getGroundHeight(x, z) > WATER_LEVEL + 0.18);
const PLANE_ENV = { groundAt: (x: number, z: number) => airwaterGroundHeight(x, z, WORLD_GROUND), waterAt: WATER_AT, timeSec: 0 };
const BOAT_ENV = {
  waterAt: isBoatWater,
  groundAt: (x: number, z: number) => airwaterGroundHeight(x, z, WORLD_GROUND),
  timeSec: 0,
};

function stepBoat(boat: BoatPhysics, seconds: number, input = IDLE_BOAT_INPUT, env = BOAT_ENV, dt = 1 / 60): void {
  let t = env.timeSec;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) {
    t += dt;
    boat.step(dt, input, { ...env, timeSec: t });
  }
}

function flight(overrides: Partial<FlightInput> = {}): FlightInput {
  return { ...IDLE_FLIGHT_INPUT, ...overrides };
}

function stepPlane(plane: PlanePhysics, seconds: number, input: FlightInput, env = PLANE_ENV, dt = 1 / 60): void {
  let t = env.timeSec;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) {
    t += dt;
    plane.step(dt, input, { ...env, timeSec: t });
  }
}

// ------------------------------------------------------------------ Daten / Spawns

test('Luft-/Wasser-Daten: Spawns stehen im Wasser bzw. auf Piste/Helipad', () => {
  assert.ok(AIRWATER_SPAWNS.length >= 8);
  for (const spawn of AIRWATER_SPAWNS) {
    if (spawn.kind === 'boat') {
      assert.ok(isBoatId(spawn.specId));
      assert.ok(isBoatWater(spawn.x, spawn.z), `${spawn.id} muss im Wasser liegen`);
      // Nicht im Steg/Hafenkai (See hat einen höheren Wasserstand als das Meer)
      assert.ok(
        airwaterGroundHeight(spawn.x, spawn.z, WORLD_GROUND) <= boatWaterLevelAt(spawn.x, spawn.z) + 0.1,
        `${spawn.id} liegt auf Land`,
      );
    } else {
      assert.ok(isAircraftId(spawn.specId));
      if (spawn.id === 'air-prop-plane') {
        assert.ok(isOnRunway(spawn.x, spawn.z));
        assert.ok(RUNWAY.x1 - RUNWAY.x0 >= 200, 'Piste lang genug zum Starten');
      }
    }
  }
  for (const pad of HELIPADS) {
    assert.ok(airwaterGroundHeight(pad.x, pad.z, WORLD_GROUND) >= 0.16, `${pad.id} liegt auf Boden`);
  }
  assert.equal(AIRCRAFT_SPECS.seaplane.waterCapable, true);
  assert.equal(AIRCRAFT_SPECS.propPlane.waterCapable, false);
  assert.equal(RUNWAY.spawnHeading, Math.PI / 2);
});

// ------------------------------------------------------------------ Boote

test('Boot: Auftrieb – Boot schwimmt auf der Wasseroberfläche und folgt den Wellen', () => {
  const boat = new BoatPhysics(BOAT_SPECS.speedboat);
  boat.reset(-228, 752, 0);
  stepBoat(boat, 2.5);
  const expected = waterSurfaceAt(-228, 752, BOAT_ENV.timeSec + 2.5) - BOAT_SPECS.speedboat.draft * 0.18;
  const wave = waterSurfaceAt(-228, 752, 2.5) - WATER_LEVEL;
  assert.ok(Number.isFinite(boat.y));
  assert.ok(Math.abs(boat.y - expected) < 0.2, `Boot schwimmt nahe der Oberfläche (${boat.y} vs ${expected}, Welle ${wave})`);
  assert.ok(Math.abs(boat.y - (WATER_LEVEL - BOAT_SPECS.speedboat.draft * 0.18)) < 0.5, 'Auftrieb hebt das Boot nicht unter Wasser');
  // Wellen heben und senken das Boot über die Zeit
  let minY = Infinity;
  let maxY = -Infinity;
  let t = 2.5;
  for (let i = 0; i < 600; i += 1) {
    t += 1 / 60;
    boat.step(1 / 60, IDLE_BOAT_INPUT, { ...BOAT_ENV, timeSec: t });
    minY = Math.min(minY, boat.y);
    maxY = Math.max(maxY, boat.y);
  }
  assert.ok(maxY - minY > 0.05, `Wellen bewegen das Boot (${maxY - minY})`);
  assert.ok(waveHeightAt(10, 20, 1) !== waveHeightAt(10, 20, 3));
});

test('Boot: Gas, Neigung in Kurven und Jetski wendiger als Motorboot', () => {
  const boat = new BoatPhysics(BOAT_SPECS.speedboat);
  boat.reset(-228, 752, 0);
  stepBoat(boat, 3, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  assert.ok(boat.speed > 10, `Motorboot beschleunigt (${boat.speed} m/s)`);
  assert.ok(boat.wake > 0.3 && boat.spray > 0.1, 'Kielwasser und Gischt entstehen bei Fahrt');
  const headingBefore = boat.heading;
  stepBoat(boat, 1.2, { throttle: 1, brake: 0, steer: 1, handbrake: false });
  assert.ok(boat.heading < headingBefore - 0.2, 'rechts lenken ändert den Kurs');
  assert.ok(boat.roll > 0.05, `Boot neigt sich in der Kurve (${boat.roll})`);
  assert.equal(boat.banking, true);

  const jetski = new BoatPhysics(BOAT_SPECS.jetski);
  const speedboat = new BoatPhysics(BOAT_SPECS.speedboat);
  jetski.reset(250, 750, 0);
  speedboat.reset(250, 750, 0);
  stepBoat(jetski, 2, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  stepBoat(speedboat, 2, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  stepBoat(jetski, 1, { throttle: 1, brake: 0, steer: 1, handbrake: false });
  stepBoat(speedboat, 1, { throttle: 1, brake: 0, steer: 1, handbrake: false });
  assert.ok(
    Math.abs(jetski.yawRate) > Math.abs(speedboat.yawRate) * 1.3,
    `Jetski ist wendiger (${jetski.yawRate} vs ${speedboat.yawRate})`,
  );
});

test('Boot: Kollision mit Ufer/Hafenmauer – Boot wird gestoppt und nimmt Schaden', () => {
  const boat = new BoatPhysics(BOAT_SPECS.speedboat);
  boat.reset(-200, 734, Math.PI); // Kurs Norden (Richtung Ufer bei z = 720)
  for (let i = 0; i < 360; i += 1) {
    boat.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false }, { ...BOAT_ENV, timeSec: i / 60 });
  }
  assert.ok(boat.z > 720.5, `Boot bleibt vor dem Ufer (${boat.z})`);
  assert.ok(boat.x > -800 && boat.x < 800);
  assert.ok(boat.health < BOAT_SPECS.speedboat.maxHealth, `Aufprall kostet Leben (${boat.health})`);
  // Hafenmauer/Steg: Anleger-Steg bei x = -240 (Boden 0.12 über Wasser)
  assert.ok(airwaterGroundHeight(-240, 752, WORLD_GROUND) > WATER_LEVEL + 0.18);
  const pierBoat = new BoatPhysics(BOAT_SPECS.speedboat);
  pierBoat.reset(-220, 752, -Math.PI / 2); // Kurs Westen zum Steg
  for (let i = 0; i < 300; i += 1) {
    pierBoat.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false }, { ...BOAT_ENV, timeSec: i / 60 });
  }
  assert.ok(pierBoat.x > -233 - 1.2, `Boot fährt nicht durch den Steg (${pierBoat.x})`);
});

// ------------------------------------------------------------------ Flugzeuge

test('Flugzeug: Abheben erst ab Abhebegeschwindigkeit, Steigflug und Höhenanzeige', () => {
  const plane = new PlanePhysics(AIRCRAFT_SPECS.propPlane);
  plane.reset(RUNWAY.spawnX, RUNWAY.y + 0.52, RUNWAY.spawnZ, RUNWAY.spawnHeading);
  // Vollgas, aber nicht ziehen: bleibt am Boden, wird schnell.
  stepPlane(plane, 1, flight({ forward: 1 }));
  assert.equal(plane.onGround, true, 'ohne Ziehen kein Abheben');
  assert.ok(plane.speed < AIRCRAFT_SPECS.propPlane.liftOffSpeed, `noch unter Abhebegeschwindigkeit (${plane.speed})`);
  // Weiter beschleunigen bis über Abhebegeschwindigkeit, dann ziehen.
  stepPlane(plane, 3, flight({ forward: 1 }));
  assert.ok(plane.speed >= AIRCRAFT_SPECS.propPlane.liftOffSpeed, `schnell genug (${plane.speed})`);
  stepPlane(plane, 0.5, flight({ forward: 1, up: 1 }));
  assert.equal(plane.onGround, false, 'abgehoben');
  stepPlane(plane, 3, flight({ forward: 1, up: 1 }));
  assert.ok(plane.y > 3, `Flugzeug steigt (y=${plane.y})`);
  assert.ok(plane.hud.altitudeMsl > 3 && plane.hud.speedKmh > 80, 'HUD liefert Höhe und Tempo');
  // Rollen kurvt ein
  const headingBefore = plane.heading;
  stepPlane(plane, 2, flight({ forward: 1, up: 1, leftRight: 1 }));
  assert.ok(plane.heading < headingBefore - 0.1, 'Rollen erzeugt eine Kurve');
});

test('Flugzeug: sanfte Landung auf dem Boden, harte Landung kostet Leben', () => {
  const plane = new PlanePhysics(AIRCRAFT_SPECS.propPlane);
  plane.reset(0, 12, -679, Math.PI / 2);
  plane.onGround = false;
  plane.speed = 28;
  plane.throttle = 0.1;
  plane.vy = -2;
  // Sanft sinken bis zum Aufsetzen
  let landed = false;
  for (let i = 0; i < 600 && !landed; i += 1) {
    plane.step(1 / 60, flight({ down: 0.4 }), PLANE_ENV);
    if (plane.onGround) landed = true;
  }
  assert.equal(landed, true, 'Flugzeug setzt auf der Piste auf');
  assert.equal(plane.onWater, false);
  assert.ok(Math.abs(plane.y - (RUNWAY.y + 0.52)) < 0.05, 'steht auf dem Fahrwerk');
  assert.equal(plane.health, AIRCRAFT_SPECS.propPlane.maxHealth, 'sanfte Landung ohne Schaden');
  assert.equal(plane.lastLanding, 'ground');
  // Harte Landung aus großer Höhe mit hoher Sinkrate
  const hard = new PlanePhysics(AIRCRAFT_SPECS.propPlane);
  hard.reset(0, 30, -679, Math.PI / 2);
  hard.onGround = false;
  hard.speed = 45;
  hard.vy = -14;
  for (let i = 0; i < 240 && !hard.onGround; i += 1) {
    hard.step(1 / 60, flight({ down: 1 }), PLANE_ENV);
  }
  assert.equal(hard.onGround, true);
  assert.ok(hard.health < AIRCRAFT_SPECS.propPlane.maxHealth, `harte Landung kostet Leben (${hard.health})`);
});

test('Flugzeug: Landung auf Wasser – Wasserflugzeug schwimmt, Propellerflugzeug bricht', () => {
  const waterEnv = { groundAt: () => WATER_LEVEL, waterAt: () => true, timeSec: 0 };
  const seaplane = new PlanePhysics(AIRCRAFT_SPECS.seaplane);
  seaplane.reset(250, 14, 750, 0);
  seaplane.onGround = false;
  seaplane.speed = 26;
  seaplane.throttle = 0.45;
  seaplane.vy = -2;
  let seaLanded = false;
  for (let i = 0; i < 600 && !seaLanded; i += 1) {
    seaplane.step(1 / 60, flight({ down: 0.22 }), waterEnv);
    if (seaplane.onGround) seaLanded = true;
  }
  assert.equal(seaLanded, true, 'Wasserflugzeug landet auf dem Wasser');
  assert.equal(seaLanded && seaplane.onWater, true);
  assert.equal(seaLanded && seaplane.lastLanding, 'water');
  assert.ok(seaLanded && Math.abs(seaLanded ? seaplane.y : 0 - (WATER_LEVEL + 0.42)) < 0.15);
  assert.equal(seaLanded && seaplane.health, AIRCRAFT_SPECS.seaplane.maxHealth, 'sanfte Wasserlandung ohne Schaden');

  const dry = new PlanePhysics(AIRCRAFT_SPECS.propPlane);
  dry.reset(250, 8, 750, 0);
  dry.onGround = false;
  dry.speed = 30;
  dry.vy = -3;
  for (let i = 0; i < 600 && !dry.onGround; i += 1) {
    dry.step(1 / 60, flight({ down: 0.7 }), waterEnv);
  }
  assert.equal(dry.onGround, true);
  assert.equal(dry.onWater, true);
  assert.ok(dry.health < AIRCRAFT_SPECS.propPlane.maxHealth, `Bruchlandung auf Wasser (${dry.health})`);
});

// ------------------------------------------------------------------ Helikopter

test('Helikopter: Start mit Kollektiv, Vorwärtsflug, Höhe halten, Landung', () => {
  const heli = new HeliPhysics(AIRCRAFT_SPECS.heli);
  heli.reset(88, 0.64, -656, Math.PI);
  assert.equal(heli.grounded, true);
  // Rotor läuft hoch, Kollektiv hoch → hebt ab
  let airborne = false;
  for (let i = 0; i < 300 && !airborne; i += 1) {
    heli.step(1 / 60, flight({ up: 1 }), PLANE_ENV);
    if (!heli.grounded) airborne = true;
  }
  assert.equal(airborne, true, 'Heli hebt mit Kollektiv ab');
  const startY = heli.y;
  for (let i = 0; i < 180; i += 1) heli.step(1 / 60, flight({ up: 1 }), PLANE_ENV);
  assert.ok(heli.y > startY + 3, `Heli steigt (${heli.y})`);
  // Kollektiv auf Schwebe, Höhe halten
  for (let i = 0; i < 240; i += 1) heli.step(1 / 60, flight({ altitudeHold: true, up: 1 }), PLANE_ENV);
  const holdY = heli.y;
  for (let i = 0; i < 180; i += 1) heli.step(1 / 60, flight({ altitudeHold: true }), PLANE_ENV);
  assert.ok(Math.abs(heli.y - holdY) < 1.2, `Höhe halten funktioniert (${holdY} → ${heli.y})`);
  assert.equal(heli.altHoldActive, true);
  // Vorwärtsflug
  for (let i = 0; i < 180; i += 1) heli.step(1 / 60, flight({ forward: 1, altitudeHold: true }), PLANE_ENV);
  assert.ok(Math.hypot(heli.vx, heli.vz) > 8, `Heli fliegt vorwärts (${Math.hypot(heli.vx, heli.vz)} m/s)`);
  // Schwenken
  const hBefore = heli.heading;
  for (let i = 0; i < 60; i += 1) heli.step(1 / 60, flight({ leftRight: 1, altitudeHold: true }), PLANE_ENV);
  assert.ok(heli.heading < hBefore - 0.3, 'Heli schwenkt');
  // Sinken und landen
  let landed = false;
  for (let i = 0; i < 900 && !landed; i += 1) {
    heli.step(1 / 60, flight({ down: 1, altitudeHold: false }), PLANE_ENV);
    if (heli.grounded) landed = true;
  }
  assert.equal(landed, true, 'Heli landet wieder');
  assert.equal(heli.vy, 0);
  // Trimmung verschiebt die Schwebe-Schwelle
  heli.trim = 1;
  assert.ok(heli.hoverCollective < 0.5, 'Trimmung senkt die Schwebe-Schwelle');
});

test('Helikopter: harte Landung kostet Leben, Beschädigung führt zum Absturz', () => {
  const heli = new HeliPhysics(AIRCRAFT_SPECS.heli);
  heli.reset(0, 40, 0, 0);
  heli.grounded = false;
  heli.rotor = 1;
  heli.collective = 0;
  heli.vy = -10;
  for (let i = 0; i < 600 && !heli.grounded; i += 1) {
    heli.step(1 / 60, flight({ down: 1 }), { groundAt: () => 0, waterAt: () => false, timeSec: 0 });
  }
  assert.equal(heli.grounded, true);
  assert.ok(heli.health < AIRCRAFT_SPECS.heli.maxHealth, `harte Heli-Landung kostet Leben (${heli.health})`);
  const bad = new HeliPhysics(AIRCRAFT_SPECS.heli);
  bad.reset(0, 30, 0, 0);
  bad.grounded = false;
  bad.rotor = 1;
  bad.applyDamage(999);
  assert.equal(bad.destroyed, true);
  for (let i = 0; i < 400; i += 1) bad.step(1 / 60, flight({}), { groundAt: () => 0, waterAt: () => false, timeSec: 0 });
  assert.equal(bad.grounded, true, 'beschädigter Heli sinkt zu Boden');
});

// ------------------------------------------------------------------ Rennen

test('Checkpoint-Flug: Ringe in Reihenfolge, Belohnung und Bestzeit', () => {
  const state = createRaceState(AIR_RACE);
  assert.equal(state.total, AIR_RACE.checkpoints.length);
  assert.equal(startRace(state).status, 'running');
  // Erster Checkpoint wird gezählt, der zweite noch nicht (Reihenfolge!)
  const cp0 = AIR_RACE.checkpoints[0]!;
  const cp1 = AIR_RACE.checkpoints[1]!;
  let res = updateRace(state, { x: cp1.x, y: cp1.y, z: cp1.z }, 1);
  assert.equal(res.passedCheckpoint, false, 'Reihenfolge wird eingehalten');
  res = updateRace(state, { x: cp0.x, y: cp0.y, z: cp0.z }, 1);
  assert.equal(res.passedCheckpoint, true);
  assert.equal(state.nextIndex, 1);
  assert.equal(res.completed, false);
  // Restliche Ringe
  let reward = 0;
  for (let i = 1; i < AIR_RACE.checkpoints.length; i += 1) {
    const cp = AIR_RACE.checkpoints[i]!;
    const r = updateRace(state, { x: cp.x, y: cp.y, z: cp.z }, 2);
    if (r.completed) reward = r.reward;
  }
  assert.equal(state.status, 'completed');
  assert.equal(reward, AIR_RACE.reward);
  assert.ok(state.elapsedSec > 0);
  // Bestzeit/Sieg im Save-Format
  const rec = recordRaceCompletion(createDefaultSave(0).airwater, 'air', state.elapsedSec);
  assert.equal(rec.airRaceWins, 1);
  assert.equal(rec.airRaceBestSec, state.elapsedSec);
  assert.deepEqual(rec.completed, ['air']);
  const rec2 = recordRaceCompletion(rec, 'air', 10);
  assert.equal(rec2.airRaceWins, 2);
  assert.equal(rec2.airRaceBestSec, 10, 'nur die schnellere Zeit bleibt');
});

test('Bootsrennen: Checkpoints auf dem Wasser, Zeitlimit und Abbruch', () => {
  const state = createRaceState(BOAT_RACE);
  for (const cp of BOAT_RACE.checkpoints) {
    assert.ok(isBoatWater(cp.x, cp.z), `Checkpoint ${cp.x},${cp.z} liegt im Wasser`);
  }
  startRace(state);
  // Alle Checkpoints abfahren
  let completed = false;
  for (const cp of BOAT_RACE.checkpoints) {
    const r = updateRace(state, { x: cp.x, y: 0, z: cp.z }, 5);
    if (r.completed) {
      completed = true;
      assert.equal(r.reward, BOAT_RACE.reward);
    }
  }
  assert.equal(completed, true);
  assert.equal(state.status, 'completed');
  // Zeitlimit: Rennen läuft ab
  const slow = createRaceState(BOAT_RACE);
  startRace(slow);
  const fail = updateRace(slow, { x: 0, y: 0, z: 0 }, BOAT_RACE.timeLimitSec + 1);
  assert.equal(fail.failed, true);
  assert.equal(slow.status, 'failed');
  // Formatierung
  assert.equal(formatRaceTime(65.4), '1:05.4');
});

// ------------------------------------------------------------------ Save

class MemoryStorage {
  private map = new Map<string, string>();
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

test('Save: airwater (Rennergebnisse) wird gespeichert, geladen und ist abwärtskompatibel', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  assert.deepEqual(manager.state.airwater.completed, []);
  assert.equal(manager.state.airwater.boatRaceBestSec, null);
  manager.updateAirwater({ boatRaceWins: 2, boatRaceBestSec: 41.25, completed: ['boat', 'quatsch'] });
  manager.save('airwater');
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.airwater.boatRaceWins, 2);
  assert.equal(reloaded.state.airwater.boatRaceBestSec, 41.25);
  assert.deepEqual(reloaded.state.airwater.completed, ['boat']);

  // Alter Spielstand ohne airwater-Feld lädt weiter und bekommt Standardwerte.
  const old = sanitizeSave({ version: 2, player: { cash: 1234 } });
  assert.equal(old.player.cash, 1234);
  assert.deepEqual(old.airwater.completed, []);
  assert.equal(old.airwater.airRaceWins, 0);
  const broken = sanitizeSave({ airwater: { boatRaceWins: -5, airRaceBestSec: 'x', completed: 'boot' } });
  assert.equal(broken.airwater.boatRaceWins, 0);
  assert.equal(broken.airwater.airRaceBestSec, null);
  assert.deepEqual(broken.airwater.completed, []);
});
