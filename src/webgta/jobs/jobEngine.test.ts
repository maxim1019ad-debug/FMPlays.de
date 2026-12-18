import assert from 'node:assert/strict';
import test from 'node:test';
import { isOnRoad } from '../world/cityPlan.ts';
import {
  BURGLARY_ALARM_HEAT,
  BURGLARY_REWARD,
  BURGLARY_SPOTS,
  BURGLARY_STEALTH_BONUS,
  COURIER_DEPOT,
  COURIER_STOPS,
  HEIST_ALARM_HEAT,
  HEIST_REWARD,
  HEIST_SPOTS,
  HEIST_STAGES,
  HEIST_UNLOCK_VEHICLE,
  JOB_DEFS,
  JOB_ORDER,
  RACE_COUNTDOWN_SEC,
  RACE_DEFS,
  RACE_PLACE_REWARDS,
  TAXI_RIDES,
  TAXI_RIDE_COUNT,
  TOW_CAR_SPOT,
  TOW_SHOP_SPOT,
  createDefaultJobsSave,
  formatJobTime,
  isJobId,
  isJobNightHour,
  isRaceJob,
  pickJobVehicleId,
  raceRewardForPlace,
  sanitizeJobsSave,
  taxiTip,
} from './jobTypes.ts';
import { JobEngine, type JobSignal, type JobTickContext } from './jobEngine.ts';

function ctx(patch: Partial<JobTickContext> = {}): JobTickContext {
  return {
    x: 0,
    z: 0,
    speed: 0,
    vehicleActive: true,
    inJobVehicle: true,
    vehicleDestroyed: false,
    playerDead: false,
    wantedLevel: 0,
    isNight: true,
    crouching: false,
    racePlace: 1,
    heistCarEntered: false,
    heistCarDestroyed: false,
    ...patch,
  };
}

test('Job-Definitionen: alle Jobs, Startorte auf der Straße und klare Belohnungen', () => {
  assert.deepEqual([...JOB_ORDER], [
    'taxi',
    'courier',
    'tow',
    'burglary',
    'race-city',
    'race-harbor',
    'race-kiez',
    'heist-neon',
  ]);
  for (const id of JOB_ORDER) {
    const def = JOB_DEFS[id];
    assert.ok(def.title.length > 0 && def.description.length > 0, `${id} Texte`);
    assert.ok(def.reward > 0, `${id} Belohnung`);
    assert.ok(isJobId(id));
    assert.ok(isOnRoad(def.start.x, def.start.z), `${id} Start liegt auf der Straße`);
    assert.ok(def.start.radius >= 6);
  }
  assert.ok(isRaceJob('race-city') && !isRaceJob('taxi'));
  assert.equal(raceRewardForPlace('race-city', 1), RACE_PLACE_REWARDS[0]);
  assert.equal(raceRewardForPlace('race-city', 2), 750);
  assert.equal(raceRewardForPlace('race-city', 3), 500);
  assert.equal(raceRewardForPlace('race-city', 4), 0);
  assert.equal(raceRewardForPlace('taxi', 1), 0);
  // Checkpoints der Rennen liegen auf Straßen.
  for (const id of ['race-city', 'race-harbor', 'race-kiez'] as const) {
    assert.ok(RACE_DEFS[id]!.checkpoints.length >= 6, `${id} Checkpoints`);
    for (const cp of RACE_DEFS[id]!.checkpoints) assert.ok(isOnRoad(cp.x, cp.z), `${id} CP ${cp.label}`);
  }
  // Taxi-Kette: 5 Fahrten, Pickup und Ziel auf Straßen.
  assert.equal(TAXI_RIDE_COUNT, 5);
  for (const ride of TAXI_RIDES) {
    assert.ok(isOnRoad(ride.pickup.x, ride.pickup.z));
    assert.ok(isOnRoad(ride.drop.x, ride.drop.z));
  }
  assert.ok(isOnRoad(COURIER_DEPOT.x, COURIER_DEPOT.z));
  for (const stop of COURIER_STOPS) assert.ok(isOnRoad(stop.x, stop.z));
  assert.ok(isOnRoad(TOW_CAR_SPOT.x, TOW_CAR_SPOT.z));
  assert.ok(isOnRoad(TOW_SHOP_SPOT.x, TOW_SHOP_SPOT.z));
  assert.ok(isOnRoad(HEIST_SPOTS.bank.x, HEIST_SPOTS.bank.z));
  assert.ok(isOnRoad(HEIST_SPOTS.getawayCar.x, HEIST_SPOTS.getawayCar.z));
  assert.ok(isOnRoad(HEIST_SPOTS.disguise.x, HEIST_SPOTS.disguise.z));
  assert.ok(isOnRoad(HEIST_SPOTS.tool.x, HEIST_SPOTS.tool.z));
  assert.ok(isOnRoad(HEIST_SPOTS.handover.x, HEIST_SPOTS.handover.z));
});

test('Fahrzeugwahl: neue Zweiräder/LKW werden bevorzugt, sonst Ersatzfahrzeug', () => {
  const base = [
    { id: 'kestrel240', name: 'Kestrel 240' },
    { id: 'viperaRS', name: 'Vipera RS' },
    { id: 'cityCab90', name: 'City Cab 90' },
    { id: 'terraHauler', name: 'Terra Hauler' },
    { id: 'bronto440', name: 'Bronto 440' },
  ];
  assert.equal(pickJobVehicleId('taxi', base), 'cityCab90');
  assert.equal(pickJobVehicleId('tow', base), 'terraHauler');
  assert.equal(pickJobVehicleId('race', base), 'viperaRS');
  assert.equal(pickJobVehicleId('courier', base), 'kestrel240');
  // Andere Chats ergänzen Motorrad/Roller und LKW → diese werden automatisch gewählt.
  const extended = [...base, { id: 'neonScooter', name: 'Neon Roller' }, { id: 'haulerLkw', name: 'LKW Abschlepper' }];
  assert.equal(pickJobVehicleId('courier', extended), 'neonScooter');
  assert.equal(pickJobVehicleId('tow', extended), 'haulerLkw');
  const withBike = [{ id: 'bikeCity', name: 'City Bike' }, ...base];
  assert.equal(pickJobVehicleId('courier', withBike), 'bikeCity');
});

test('Taxi-Job: 5 Fahrten mit Anhalten, Einsammeln, Trinkgeld und Kettenbonus', () => {
  const engine = new JobEngine();
  assert.equal(engine.start('taxi'), true);
  assert.equal(engine.start('courier'), false, 'kein zweiter Job gleichzeitig');
  assert.equal(engine.getStatus('taxi'), 'active');
  const out: JobSignal[] = [];
  let totalReward = 0;

  for (let i = 0; i < TAXI_RIDE_COUNT; i += 1) {
    const ride = TAXI_RIDES[i]!;
    // Ohne Anhalten (zu schnell) passiert nichts.
    out.length = 0;
    engine.tick(1, ctx({ x: ride.pickup.x, z: ride.pickup.z, speed: 8 }), out);
    assert.equal(engine.getActiveInfo()?.stage, 'pickup', 'zu schnell = kein Einsammeln');
    // Anhalten und warten.
    for (let t = 0; t < 20 && engine.getActiveInfo()?.stage === 'pickup'; t += 1) {
      engine.tick(0.1, ctx({ x: ride.pickup.x, z: ride.pickup.z, speed: 0 }), out);
    }
    assert.equal(engine.getActiveInfo()?.stage, 'dropoff', `Fahrt ${i + 1}: Fahrgast eingestiegen`);
    // Zum Ziel fahren – Restzeit knapp über 40 % → kleines Trinkgeld, aber Erfolg.
    engine.tick(ride.timeLimitSec * 0.3, ctx({ x: ride.drop.x, z: ride.drop.z, speed: 0 }), out);
    const info = engine.getActiveInfo();
    if (i < TAXI_RIDE_COUNT - 1) {
      assert.ok(info, 'Kette läuft weiter');
      assert.equal(info.stage, 'pickup');
      assert.equal(info.step, i + 1);
    } else {
      assert.equal(engine.isActive, false);
      assert.equal(engine.getStatus('taxi'), 'completed');
    }
    totalReward += 70 + taxiTip(ride.timeLimitSec * 0.7, ride.timeLimitSec);
  }
  const completed = out.find((s) => s.type === 'completed');
  assert.ok(completed && completed.type === 'completed');
  if (completed && completed.type === 'completed') {
    assert.equal(completed.reward, totalReward + 250, 'inkl. Kettenbonus');
    assert.ok(completed.reward > 600);
  }
  assert.equal(engine.lastReward, totalReward + 250);
  assert.equal(engine.getCompletedCount('taxi'), 1);
  // Trinkgeld steigt mit Restzeit.
  assert.equal(taxiTip(10, 80), 0);
  assert.ok(taxiTip(70, 80) > taxiTip(45, 80));
});

test('Taxi-Job: Zeit abgelaufen, Aussteigen, Tod und Fahndung schlagen fehl; Abbruch', () => {
  const engine = new JobEngine();
  const out: JobSignal[] = [];

  // Zeit abgelaufen im Dropoff.
  engine.start('taxi');
  const ride = TAXI_RIDES[0]!;
  for (let t = 0; t < 15; t += 1) engine.tick(0.1, ctx({ x: ride.pickup.x, z: ride.pickup.z }), out);
  engine.tick(ride.timeLimitSec + 1, ctx({ x: 999, z: 999 }), out);
  assert.equal(engine.getStatus('taxi'), 'open');
  assert.equal(engine.lastFailReason, 'timeout');
  let failed = out.find((s) => s.type === 'failed');
  assert.ok(failed && failed.type === 'failed' && failed.message === 'Zeit abgelaufen');

  // Aussteigen.
  out.length = 0;
  engine.start('taxi');
  engine.tick(0.1, ctx({ inJobVehicle: false }), out);
  assert.equal(engine.lastFailReason, 'vehicle_left');

  // Tod.
  out.length = 0;
  engine.start('taxi');
  engine.tick(0.1, ctx({ playerDead: true }), out);
  assert.equal(engine.lastFailReason, 'wasted');

  // Fahndung.
  out.length = 0;
  engine.start('taxi');
  engine.tick(0.1, ctx({ wantedLevel: 1 }), out);
  assert.equal(engine.lastFailReason, 'wanted');

  // Abbruch stellt den Zustand wieder her und gibt keine Belohnung.
  engine.start('taxi');
  assert.equal(engine.cancel(), 'taxi');
  assert.equal(engine.isActive, false);
  assert.equal(engine.getStatus('taxi'), 'open');
  assert.equal(engine.lastReward, 0);
});

test('Kurierjob: Pakete abholen, ausliefern, Zeit abgelaufen', () => {
  const engine = new JobEngine();
  const out: JobSignal[] = [];
  assert.equal(engine.start('courier'), true);
  assert.equal(engine.getTarget()?.label, COURIER_DEPOT.label);

  for (let i = 0; i < COURIER_STOPS.length; i += 1) {
    const stop = COURIER_STOPS[i]!;
    // Paket am Depot holen.
    for (let t = 0; t < 15; t += 1) engine.tick(0.1, ctx({ x: COURIER_DEPOT.x, z: COURIER_DEPOT.z }), out);
    assert.equal(engine.getActiveInfo()?.stage, 'deliver');
    // Ausliefern.
    engine.tick(1, ctx({ x: stop.x, z: stop.z }), out);
    if (i < COURIER_STOPS.length - 1) assert.equal(engine.getActiveInfo()?.stage, 'pickup');
  }
  assert.equal(engine.getStatus('courier'), 'completed');
  const done = out.find((s) => s.type === 'completed');
  assert.ok(done && done.type === 'completed' && done.reward >= COURIER_STOPS.length * 110);

  // Zeit abgelaufen.
  engine.start('courier');
  out.length = 0;
  engine.tick(JOB_DEFS.courier.timeLimitSec + 1, ctx({ x: COURIER_DEPOT.x, z: COURIER_DEPOT.z }), out);
  assert.equal(engine.lastFailReason, 'timeout');
  assert.equal(engine.getStatus('courier'), 'completed', 'erledigter Job bleibt erledigt');
});

test('Abschleppjob: anhalten, ankuppeln, zur Werkstatt bringen', () => {
  const engine = new JobEngine();
  const out: JobSignal[] = [];
  engine.start('tow');
  // Zu schnell am Pannenauto → kein Ankuppeln.
  engine.tick(1, ctx({ x: TOW_CAR_SPOT.x, z: TOW_CAR_SPOT.z, speed: 10 }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'hookup');
  for (let t = 0; t < 25; t += 1) engine.tick(0.1, ctx({ x: TOW_CAR_SPOT.x, z: TOW_CAR_SPOT.z, speed: 0 }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'deliver');
  engine.tick(0.5, ctx({ x: TOW_SHOP_SPOT.x, z: TOW_SHOP_SPOT.z }), out);
  assert.equal(engine.getStatus('tow'), 'completed');
  assert.equal(engine.lastReward, JOB_DEFS.tow.reward);
  const done = out.find((s) => s.type === 'completed');
  assert.ok(done && done.type === 'completed' && done.reward === 450);
});

test('Einbruch: nur nachts, schleichen, Beute, Flucht mit und ohne Alarm', () => {
  const engine = new JobEngine();
  const out: JobSignal[] = [];
  assert.equal(isJobNightHour(22), true);
  assert.equal(isJobNightHour(2), true);
  assert.equal(isJobNightHour(12), false);
  assert.equal(engine.start('burglary', { isNight: false }), false, 'tagsüber kein Start');
  assert.equal(engine.start('burglary', { isNight: true }), true);
  const door = BURGLARY_SPOTS.door;
  const fence = BURGLARY_SPOTS.fence;

  // Ohne Ducken steigt das Misstrauen → Alarm nach 2,5 s.
  engine.tick(0.5, ctx({ x: door.x, z: door.z, crouching: false, vehicleActive: false }), out);
  assert.equal(engine.getActiveInfo()?.alarmTriggered, false);
  engine.tick(2.5, ctx({ x: door.x, z: door.z, crouching: false, vehicleActive: false }), out);
  const alarm = out.find((s) => s.type === 'alarm');
  assert.ok(alarm && alarm.type === 'alarm' && alarm.heat === BURGLARY_ALARM_HEAT);
  assert.equal(engine.getTarget()?.label, door.label);

  // Geduckt schleichen und Beute nehmen.
  out.length = 0;
  engine.cancel();
  engine.start('burglary', { isNight: true });
  for (let t = 0; t < 20 && engine.getActiveInfo()?.stage === 'sneak'; t += 1) {
    engine.tick(0.1, ctx({ x: door.x, z: door.z, crouching: true, vehicleActive: false }), out);
  }
  assert.equal(engine.getActiveInfo()?.stage, 'loot');
  for (let t = 0; t < 35 && engine.getActiveInfo()?.stage === 'loot'; t += 1) {
    engine.tick(0.1, ctx({ x: door.x, z: door.z, crouching: true, vehicleActive: false }), out);
  }
  assert.equal(engine.getActiveInfo()?.stage, 'escape');
  assert.equal(engine.getActiveInfo()?.alarmTriggered, false, 'geduckt bleibt unentdeckt');
  engine.tick(0.1, ctx({ x: fence.x, z: fence.z, vehicleActive: false }), out);
  assert.equal(engine.getStatus('burglary'), 'completed');
  assert.equal(engine.lastReward, BURGLARY_REWARD + BURGLARY_STEALTH_BONUS);

  // Zeit abgelaufen.
  engine.start('burglary', { isNight: true });
  out.length = 0;
  engine.tick(JOB_DEFS.burglary.timeLimitSec + 1, ctx({ x: 0, z: 0 }), out);
  assert.equal(engine.lastFailReason, 'timeout');
});

test('Rennen: Startampel, Checkpoints, Platzierung, Belohnung, Bestzeit', () => {
  const engine = new JobEngine();
  const out: JobSignal[] = [];
  const id = 'race-city';
  const race = RACE_DEFS[id]!;
  assert.equal(engine.start(id), true);
  assert.equal(engine.getActiveInfo()?.stage, 'countdown');
  // Während der Ampel zählt kein Checkpoint.
  engine.tick(1, ctx({ x: race.checkpoints[0]!.x, z: race.checkpoints[0]!.z }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'countdown');
  engine.tick(RACE_COUNTDOWN_SEC, ctx({ x: 0, z: 0, racePlace: 1 }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'running');

  // Platz 2 mit 42,5 s → $750 und Bestzeit.
  for (let i = 0; i < race.checkpoints.length; i += 1) {
    const cp = race.checkpoints[i]!;
    out.length = 0;
    engine.tick(1, ctx({ x: cp.x, z: cp.z, racePlace: 2 }), out);
  }
  // Restzeit künstlich: insgesamt ~6 s gefahren.
  const completed = out.find((s) => s.type === 'completed');
  assert.ok(completed && completed.type === 'completed');
  if (completed && completed.type === 'completed') {
    assert.equal(completed.reward, 750);
    assert.ok(completed.message.includes('Platz 2'));
    assert.equal(completed.newBest, true);
    assert.ok(completed.raceTimeSec && completed.raceTimeSec > 0);
    assert.equal(engine.getBestTime(id), completed.raceTimeSec);
  }
  assert.equal(engine.getStatus(id), 'completed');

  // Zweiter Lauf: Platz 1 schneller → neue Bestzeit; Platz 4 → kein Geld.
  engine.start(id);
  engine.tick(RACE_COUNTDOWN_SEC, ctx(), out);
  const faster = 0.2;
  for (const cp of race.checkpoints) {
    out.length = 0;
    engine.tick(faster, ctx({ x: cp.x, z: cp.z, racePlace: 1 }), out);
  }
  const done2 = out.find((s) => s.type === 'completed');
  assert.ok(done2 && done2.type === 'completed' && done2.reward === 1000 && done2.newBest === true);
  const best = engine.getBestTime(id)!;
  assert.ok(best < 5);

  engine.start(id);
  engine.tick(RACE_COUNTDOWN_SEC, ctx(), out);
  for (const cp of race.checkpoints) {
    out.length = 0;
    engine.tick(2, ctx({ x: cp.x, z: cp.z, racePlace: 4 }), out);
  }
  const done3 = out.find((s) => s.type === 'completed');
  assert.ok(done3 && done3.type === 'completed' && done3.reward === 0 && done3.newBest === false);
  assert.equal(engine.getBestTime(id), best, 'langsamere Zeit überschreibt Bestzeit nicht');

  // Zeit abgelaufen.
  engine.start(id);
  out.length = 0;
  engine.tick(RACE_COUNTDOWN_SEC, ctx(), out);
  engine.tick(JOB_DEFS[id].timeLimitSec + 1, ctx({ x: 0, z: 0 }), out);
  assert.equal(engine.lastFailReason, 'timeout');
  assert.equal(formatJobTime(125.2), '2:06');
});

test('Heist Neon-Bank: alle 7 Abschnitte bis zur Übergabe mit Alarm, Beute und Belohnung', () => {
  const engine = new JobEngine();
  const out: JobSignal[] = [];
  assert.equal(engine.start('heist-neon'), true);
  assert.equal(engine.getActiveInfo()?.stage, HEIST_STAGES[0]);
  assert.equal(HEIST_STAGES.length, 7);

  // 1. Fluchtauto besorgen und zur Bank bringen.
  engine.tick(1, ctx({ x: HEIST_SPOTS.getawayCar.x, z: HEIST_SPOTS.getawayCar.z, heistCarEntered: false }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'getaway');
  engine.tick(1, ctx({ x: HEIST_SPOTS.bank.x, z: HEIST_SPOTS.bank.z, heistCarEntered: true }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'disguise');

  // 2. Verkleidung.
  for (let t = 0; t < 20; t += 1) engine.tick(0.1, ctx({ x: HEIST_SPOTS.disguise.x, z: HEIST_SPOTS.disguise.z }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'tool');

  // 3. Werkzeug.
  for (let t = 0; t < 20; t += 1) engine.tick(0.1, ctx({ x: HEIST_SPOTS.tool.x, z: HEIST_SPOTS.tool.z }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'plan');

  // 4. Planung am Ort (3 s) → Alarm.
  out.length = 0;
  for (let t = 0; t < 35; t += 1) engine.tick(0.1, ctx({ x: HEIST_SPOTS.bank.x, z: HEIST_SPOTS.bank.z }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'loot');
  const alarm = out.find((s) => s.type === 'alarm');
  assert.ok(alarm && alarm.type === 'alarm' && alarm.heat === HEIST_ALARM_HEAT);
  assert.equal(engine.getActiveInfo()?.alarmTriggered, true);

  // 5. Beute (4 s).
  for (let t = 0; t < 45; t += 1) engine.tick(0.1, ctx({ x: HEIST_SPOTS.bank.x, z: HEIST_SPOTS.bank.z, wantedLevel: 4 }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'escape');

  // 6./7. Flucht mit Fahndung und Übergabe an Kontakt (2 s).
  engine.tick(0.1, ctx({ x: HEIST_SPOTS.handover.x, z: HEIST_SPOTS.handover.z, wantedLevel: 4 }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'handover');
  for (let t = 0; t < 25; t += 1) engine.tick(0.1, ctx({ x: HEIST_SPOTS.handover.x, z: HEIST_SPOTS.handover.z, wantedLevel: 4 }), out);
  assert.equal(engine.isActive, false);
  assert.equal(engine.getStatus('heist-neon'), 'completed');
  const done = out.find((s) => s.type === 'completed');
  assert.ok(done && done.type === 'completed');
  if (done && done.type === 'completed') {
    assert.equal(done.reward, HEIST_REWARD);
    assert.equal(done.unlockedVehicle, HEIST_UNLOCK_VEHICLE);
    assert.ok(done.message.includes('Beute übergeben'));
  }
  assert.equal(engine.getCompletedCount('heist-neon'), 1, 'wiederholbar');
  assert.equal(engine.start('heist-neon'), true, 'Heist ist wiederholbar');
  assert.equal(engine.cancel(), 'heist-neon');
  assert.equal(engine.getStatus('heist-neon'), 'completed');
});

test('Heist Neon-Bank: Fehlschläge (Zeit, Tod, Fahndung vor Alarm, Fluchtauto zerstört)', () => {
  const engine = new JobEngine();
  const out: JobSignal[] = [];

  // Fahndung in der Vorbereitung.
  engine.start('heist-neon');
  engine.tick(0.1, ctx({ wantedLevel: 2 }), out);
  assert.equal(engine.lastFailReason, 'wanted');

  // Fluchtauto zerstört.
  engine.start('heist-neon');
  engine.tick(0.1, ctx({ heistCarDestroyed: true }), out);
  assert.equal(engine.lastFailReason, 'vehicle_destroyed');

  // Tod.
  engine.start('heist-neon');
  engine.tick(0.1, ctx({ playerDead: true }), out);
  assert.equal(engine.lastFailReason, 'wasted');

  // Zeit abgelaufen.
  engine.start('heist-neon');
  engine.tick(JOB_DEFS['heist-neon'].timeLimitSec + 1, ctx(), out);
  assert.equal(engine.lastFailReason, 'timeout');
});

test('Spielstand: jobs additiv, alte Saves ohne jobs laden weiter, aktive Mission wird wiederhergestellt', () => {
  assert.deepEqual(sanitizeJobsSave(undefined), createDefaultJobsSave());
  assert.deepEqual(sanitizeJobsSave({}), createDefaultJobsSave());

  const engine = new JobEngine();
  // Fortschritt erzeugen: Rennen abschließen, Heist bis zur Planung, Taxi-aktiver Job.
  const id = 'race-kiez';
  engine.start(id);
  engine.tick(RACE_COUNTDOWN_SEC, ctx(), new Array<JobSignal>());
  for (const cp of RACE_DEFS[id]!.checkpoints) {
    const out: JobSignal[] = [];
    engine.tick(0.5, ctx({ x: cp.x, z: cp.z, racePlace: 3 }), out);
  }
  const best = engine.getBestTime(id)!;
  const saved = engine.serialize();
  assert.equal(saved.completed[id], 1);
  assert.equal(saved.bestTimes[id], best);

  // Heist mitten in der Vorbereitung speichern.
  engine.start('heist-neon');
  engine.tick(0.1, ctx(), []);
  engine.tick(1, ctx({ x: HEIST_SPOTS.bank.x, z: HEIST_SPOTS.bank.z, heistCarEntered: true }), []);
  assert.equal(engine.getActiveInfo()?.stage, 'disguise');
  const midSave = sanitizeJobsSave(engine.serialize());
  assert.equal(midSave.active?.id, 'heist-neon');
  assert.equal(midSave.active?.stage, 'disguise');

  const restored = new JobEngine();
  restored.restore({ version: 999, unknownField: true, ...midSave });
  assert.equal(restored.getStatus(id), 'completed');
  assert.equal(restored.getCompletedCount(id), 1);
  assert.equal(restored.getBestTime(id), best);
  assert.equal(restored.isActive, true);
  assert.equal(restored.activeId, 'heist-neon');
  assert.equal(restored.getActiveInfo()?.stage, 'disguise');

  // Aktives Rennen wird an der Startampel wiederhergestellt.
  const raceEngine = new JobEngine();
  raceEngine.start('race-harbor');
  const raceSave = sanitizeJobsSave(raceEngine.serialize());
  const restoredRace = new JobEngine();
  restoredRace.restore(raceSave);
  assert.equal(restoredRace.activeId, 'race-harbor');
  assert.equal(restoredRace.getActiveInfo()?.stage, 'countdown');
  assert.equal(restoredRace.getActiveInfo()?.raceCountdown, RACE_COUNTDOWN_SEC);

  // Unbekannte Job-IDs und kaputte Werte werden bereinigt.
  const cleaned = sanitizeJobsSave({
    completed: { taxi: -5, race: 99, courier: 2, hacker: 7 },
    bestTimes: { 'race-city': -1, 'race-kiez': 12.345, taxi: 3 },
    active: { id: 'unbekannt', stage: 'x' },
  });
  assert.deepEqual(cleaned.completed, { courier: 2 });
  assert.deepEqual(cleaned.bestTimes, { 'race-kiez': 12.35 });
  assert.equal(cleaned.active, null);
});
