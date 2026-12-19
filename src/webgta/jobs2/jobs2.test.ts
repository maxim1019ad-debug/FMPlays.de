import assert from 'node:assert/strict';
import test from 'node:test';
import { isOnRoad } from '../world/cityPlan.ts';
import {
  FAHRDIENST_RIDE_BASE,
  FAHRDIENST_RIDES,
  FAHRDIENST_SPECIAL_RIDE,
  FAHRDIENST_CHAIN_BONUS,
  FAHRDIENST_SPECIAL_BONUS,
  FEUERWEHR_SCENES,
  FISCHER_DELIVERIES,
  FISCHER_SPOTS,
  JOBS2_DEFS,
  JOBS2_ORDER,
  RETTUNG_CPR_BEATS,
  RETTUNG_PATIENTS,
  RETTUNG_HOSPITAL,
  createDefaultJobs2Save,
  fahrdienstTip,
  isJobs2JobId,
  jobs2PayMultiplier,
  jobs2PhoneJobList,
  jobs2RankLabel,
  rettungBeatCenter,
  sanitizeJobs2Save,
  type Jobs2JobProgress,
} from './jobs2Data.ts';
import { Jobs2Engine, type Jobs2Signal, type Jobs2TickContext } from './jobs2Engine.ts';
import { SaveManager, createDefaultSave, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { computeMenuStats } from '../gameplay/achievementsData.ts';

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

function ctx(patch: Partial<Jobs2TickContext> = {}): Jobs2TickContext {
  return {
    x: 0,
    z: 0,
    speed: 0,
    inVehicle: true,
    inJobVehicle: true,
    vehicleDestroyed: false,
    playerDead: false,
    wantedLevel: 0,
    crashed: false,
    tap: false,
    interacting: false,
    ...patch,
  };
}

function fixedRandom(value: number): () => number {
  return () => value;
}

function completeFahrdienst(engine: Jobs2Engine, out: Jobs2Signal[] = []): void {
  const info = engine.getActiveInfo()!;
  const special = info.special;
  const rides = special ? [...FAHRDIENST_RIDES, FAHRDIENST_SPECIAL_RIDE] : FAHRDIENST_RIDES;
  for (const ride of rides) {
    for (let t = 0; t < 20 && engine.getActiveInfo()?.stage === 'pickup'; t += 1) {
      engine.tick(0.1, ctx({ x: ride.pickup.x, z: ride.pickup.z, speed: 0 }), out);
    }
    assert.equal(engine.getActiveInfo()?.stage, 'dropoff');
    engine.tick(ride.timeLimitSec * 0.05, ctx({ x: ride.drop.x, z: ride.drop.z, speed: 0 }), out);
  }
}

function completeRettung(engine: Jobs2Engine, out: Jobs2Signal[] = []): void {
  const patient = RETTUNG_PATIENTS[engine.getDebugPatientIndex()];
  for (let t = 0; t < 20 && engine.getActiveInfo()?.stage === 'toPatient'; t += 1) {
    engine.tick(0.1, ctx({ x: patient.x, z: patient.z, speed: 0 }), out);
  }
  assert.equal(engine.getActiveInfo()?.stage, 'cpr');
  // 4 Takte exakt treffen (erster Takt bei 0,9 s, danach alle 1,0 s).
  let elapsed = 0;
  for (let beat = 0; beat < RETTUNG_CPR_BEATS; beat += 1) {
    const target = rettungBeatCenter(beat);
    const step = target - elapsed - 0.02;
    if (step > 0) {
      engine.tick(step, ctx({ x: patient.x, z: patient.z, speed: 0 }), out);
      elapsed += step;
    }
    engine.tick(0.04, ctx({ x: patient.x, z: patient.z, speed: 0, tap: true }), out);
    elapsed += 0.04;
  }
  if (engine.getActiveInfo()?.stage === 'cpr') {
    engine.tick(0.4, ctx({ x: patient.x, z: patient.z }), out);
  }
  assert.equal(engine.getActiveInfo()?.stage, 'deliver');
  engine.tick(0.1, ctx({ x: RETTUNG_HOSPITAL.x, z: RETTUNG_HOSPITAL.z }), out);
}

test('Jobs Runde 2: Definitionen, Startorte und Straßenlage', () => {
  assert.deepEqual([...JOBS2_ORDER], ['fahrdienst', 'rettung', 'feuerwehr', 'fischer']);
  for (const id of JOBS2_ORDER) {
    const def = JOBS2_DEFS[id];
    assert.ok(def.title.length > 0 && def.description.length > 0, `${id} Texte`);
    assert.ok(def.baseReward > 0, `${id} Lohn`);
    assert.ok(def.start.radius >= 6);
    assert.ok(isJobs2JobId(id));
    assert.ok(isOnRoad(def.start.x, def.start.z), `${id} Start liegt auf der Straße`);
  }
  for (const ride of [...FAHRDIENST_RIDES, FAHRDIENST_SPECIAL_RIDE]) {
    assert.ok(isOnRoad(ride.pickup.x, ride.pickup.z));
    assert.ok(isOnRoad(ride.drop.x, ride.drop.z));
  }
  for (const p of RETTUNG_PATIENTS) assert.ok(isOnRoad(p.x, p.z));
  assert.ok(isOnRoad(RETTUNG_HOSPITAL.x, RETTUNG_HOSPITAL.z));
  for (const s of FISCHER_SPOTS) assert.ok(isOnRoad(s.x, s.z), `Fischer-Spot ${s.label}`);
  for (const d of FISCHER_DELIVERIES) assert.ok(isOnRoad(d.x, d.z), `Fischer-Ziel ${d.label}`);
  for (const sc of FEUERWEHR_SCENES) assert.ok(isOnRoad(sc.x, sc.z), `Feuerwehr-Szene ${sc.id}`);
  // Stufen & Lohn
  assert.deepEqual([1, 2, 3].map((t) => jobs2PayMultiplier(t)), [1, 1.3, 1.6]);
  assert.ok(jobs2PayMultiplier(2) > jobs2PayMultiplier(1));
  assert.ok(jobs2RankLabel(1, 0).includes('Stufe 1'));
  assert.ok(jobs2RankLabel(2, 1).includes('Zertifikat'));
  assert.ok(!isJobs2JobId('taxi'));
});

test('Fahrdienst: Annahme, Start, Trinkgeld ohne Unfall, Kette, Erfolg, Lohn und Wiederholung', () => {
  const engine = new Jobs2Engine(fixedRandom(0.99)); // kein Streik/Sturm
  const out: Jobs2Signal[] = [];
  assert.equal(engine.start('fahrdienst'), true);
  assert.equal(engine.start('rettung'), false, 'kein zweiter Job gleichzeitig');
  assert.equal(engine.isActive, true);
  assert.equal(engine.getStatus('fahrdienst'), 'active');
  assert.equal(engine.getActiveInfo()?.special, null);
  assert.equal(engine.getTarget()?.label, FAHRDIENST_RIDES[0]!.pickup.label);

  const rides = FAHRDIENST_RIDES;
  let expected = 0;
  for (let i = 0; i < rides.length; i += 1) {
    const ride = rides[i]!;
    // Zu schnell -> kein Einsammeln.
    engine.tick(1, ctx({ x: ride.pickup.x, z: ride.pickup.z, speed: 8 }), out);
    assert.equal(engine.getActiveInfo()?.stage, 'pickup');
    for (let t = 0; t < 20 && engine.getActiveInfo()?.stage === 'pickup'; t += 1) {
      engine.tick(0.1, ctx({ x: ride.pickup.x, z: ride.pickup.z, speed: 0 }), out);
    }
    assert.equal(engine.getActiveInfo()?.stage, 'dropoff');
    // Ohne Unfall, Restzeit 70 % -> Trinkgeld.
    const used = ride.timeLimitSec * 0.3;
    engine.tick(used, ctx({ x: ride.drop.x, z: ride.drop.z, speed: 0 }), out);
    expected += FAHRDIENST_RIDE_BASE + fahrdienstTip(ride.timeLimitSec - used, ride.timeLimitSec, 0);
    if (i < rides.length - 1) {
      assert.equal(engine.getActiveInfo()?.stage, 'pickup');
      assert.equal(engine.getActiveInfo()?.step, i + 1);
    }
  }
  const done = out.find((s) => s.type === 'completed');
  assert.ok(done && done.type === 'completed');
  if (done && done.type === 'completed') {
    assert.equal(done.reward, expected + FAHRDIENST_CHAIN_BONUS);
    assert.ok(done.reward > FAHRDIENST_CHAIN_BONUS, 'Lohn inkl. Kettenbonus');
    assert.equal(done.completedCount, 1);
    assert.equal(done.tierUp, false);
    assert.ok(done.detail.includes('Fahrten'));
  }
  assert.equal(engine.lastReward, expected + FAHRDIENST_CHAIN_BONUS);
  assert.equal(engine.getStatus('fahrdienst'), 'completed');
  assert.equal(engine.getCompletedCount('fahrdienst'), 1);
  // Wiederholbar
  assert.equal(engine.start('fahrdienst'), true);
  assert.equal(engine.getCompletedCount('fahrdienst'), 1);
  // Trinkgeld: schneller = mehr, Unfälle ziehen ab, ganz ohne Restzeit 0.
  assert.equal(fahrdienstTip(10, 80), 0);
  assert.ok(fahrdienstTip(70, 80, 0) > fahrdienstTip(45, 80, 0));
  assert.ok(fahrdienstTip(70, 80, 1) < fahrdienstTip(70, 80, 0));
});

test('Fahrdienst: Unfall mindert Trinkgeld, Streik/Sturm bringt Extra-Fahrt und Bonus', () => {
  const engine = new Jobs2Engine(fixedRandom(0.99));
  const out: Jobs2Signal[] = [];
  engine.start('fahrdienst', { special: 'storm' });
  const info = engine.getActiveInfo()!;
  assert.equal(info.special, 'storm');
  assert.ok(info.message.includes('Sturmlage'));
  // 1 Unfall während der ersten Fahrt
  const ride = FAHRDIENST_RIDES[0]!;
  for (let t = 0; t < 20 && engine.getActiveInfo()?.stage === 'pickup'; t += 1) {
    engine.tick(0.1, ctx({ x: ride.pickup.x, z: ride.pickup.z, speed: 0 }), out);
  }
  engine.tick(0.1, ctx({ x: 0, z: 0, speed: 20, crashed: true }), out);
  engine.tick(ride.timeLimitSec * 0.08, ctx({ x: ride.drop.x, z: ride.drop.z, speed: 0 }), out);
  assert.ok(out.some((s) => s.type === 'progress' && s.message.includes('Trinkgeld')));
  // Restliche Fahrten (2 normale + Extra-Fahrt) sauber abschließen
  const rides = [...FAHRDIENST_RIDES, FAHRDIENST_SPECIAL_RIDE];
  for (let i = 1; i < rides.length; i += 1) {
    const r = rides[i]!;
    for (let t = 0; t < 20 && engine.getActiveInfo()?.stage === 'pickup'; t += 1) {
      engine.tick(0.1, ctx({ x: r.pickup.x, z: r.pickup.z, speed: 0 }), out);
    }
    engine.tick(r.timeLimitSec * 0.05, ctx({ x: r.drop.x, z: r.drop.z, speed: 0 }), out);
  }
  const done = out.find((s) => s.type === 'completed');
  assert.ok(done && done.type === 'completed');
  if (done && done.type === 'completed') {
    assert.ok(done.detail.includes('4 Fahrten'));
    assert.ok(done.detail.includes('Sturmbonus'));
    assert.ok(done.detail.includes('Unfall'));
    assert.ok(done.reward > FAHRDIENST_RIDE_BASE * 4 + FAHRDIENST_CHAIN_BONUS);
    void FAHRDIENST_SPECIAL_BONUS;
  }
  assert.equal(engine.getCompletedCount('fahrdienst'), 1);
});

test('Fahrdienst: Fehlschlag (Zeit, Aussteigen, Tod, Fahndung, Fahrzeug zerstört) und Abbruch', () => {
  const engine = new Jobs2Engine(fixedRandom(0.99));
  const out: Jobs2Signal[] = [];
  // Zeit abgelaufen
  engine.start('fahrdienst');
  const ride = FAHRDIENST_RIDES[0]!;
  for (let t = 0; t < 20 && engine.getActiveInfo()?.stage === 'pickup'; t += 1) {
    engine.tick(0.1, ctx({ x: ride.pickup.x, z: ride.pickup.z, speed: 0 }), out);
  }
  engine.tick(ride.timeLimitSec + 1, ctx({ x: 999, z: 999 }), out);
  assert.equal(engine.lastFailReason, 'timeout');
  let failed = out.find((s) => s.type === 'failed');
  assert.ok(failed && failed.type === 'failed' && failed.message === 'Zeit abgelaufen');
  assert.equal(engine.getStatus('fahrdienst'), 'open');
  // Aussteigen
  out.length = 0;
  engine.start('fahrdienst');
  engine.tick(0.1, ctx({ inJobVehicle: false }), out);
  assert.equal(engine.lastFailReason, 'vehicle_left');
  // Tod
  engine.start('fahrdienst');
  engine.tick(0.1, ctx({ playerDead: true }), out);
  assert.equal(engine.lastFailReason, 'wasted');
  // Fahndung
  engine.start('fahrdienst');
  engine.tick(0.1, ctx({ wantedLevel: 1 }), out);
  assert.equal(engine.lastFailReason, 'wanted');
  // Fahrzeug zerstört
  engine.start('fahrdienst');
  engine.tick(0.1, ctx({ vehicleDestroyed: true }), out);
  assert.equal(engine.lastFailReason, 'vehicle_destroyed');
  // Abbruch jederzeit
  engine.start('fahrdienst');
  assert.equal(engine.cancel(), 'fahrdienst');
  assert.equal(engine.isActive, false);
  assert.equal(engine.lastReward, 0);
  assert.equal(engine.getStatus('fahrdienst'), 'open');
  assert.equal(engine.getCompletedCount('fahrdienst'), 0);
});

test('Job-Stufen: Zertifikat nach 3 Erfolgen, höherer Lohn, Meister-Zertifikat', () => {
  const engine = new Jobs2Engine(fixedRandom(0.99));
  const out: Jobs2Signal[] = [];
  const rewards: number[] = [];
  for (let run = 1; run <= 7; run += 1) {
    out.length = 0;
    engine.start('fahrdienst', { special: null });
    completeFahrdienst(engine, out);
    const done = out.find((s) => s.type === 'completed');
    assert.ok(done && done.type === 'completed');
    if (done && done.type === 'completed') {
      rewards.push(done.reward);
      if (run === 3) {
        assert.equal(done.tierUp, true);
        assert.equal(done.newTier, 2);
        assert.equal(done.certificateEarned, true);
        assert.equal(done.newCertificate, 1);
        assert.ok(done.message.includes('Zertifikat'));
      }
      if (run === 6) {
        assert.equal(done.tierUp, true);
        assert.equal(done.newTier, 3);
        assert.equal(done.newCertificate, 2);
      }
      if (run === 7) {
        assert.equal(done.certificateEarned, false);
      }
    }
    const p = engine.getProgress('fahrdienst');
    if (run === 1) assert.equal(p.tier, 1);
    if (run === 3) {
      assert.equal(p.tier, 2);
      assert.equal(p.certificates, 1);
      assert.equal(p.tierProgress, 0);
    }
    if (run === 6) {
      assert.equal(p.tier, 3);
      assert.equal(p.certificates, 2);
    }
  }
  assert.ok(rewards[3]! > rewards[0]!, 'Stufe 2 zahlt mehr als Stufe 1');
  assert.ok(rewards[6]! > rewards[3]!, 'Stufe 3 zahlt mehr als Stufe 2');
  // 9. Erfolg: Meister-Zertifikat (drittes Zertifikat)
  out.length = 0;
  engine.start('fahrdienst', { special: null });
  completeFahrdienst(engine, out);
  engine.start('fahrdienst', { special: null });
  completeFahrdienst(engine, out);
  const finalProgress = engine.getProgress('fahrdienst');
  assert.equal(finalProgress.certificates, 3);
  assert.equal(finalProgress.tier, 3);
  assert.equal(engine.getCompletedCount('fahrdienst'), 9);
  assert.equal(engine.getRankLabel('fahrdienst'), 'Stufe 3 · Meister (Zertifikat)');
});

test('Rettungsdienst: Patient abholen, EKG-Rhythmus treffen, ins Krankenhaus, Lohn', () => {
  const engine = new Jobs2Engine(fixedRandom(0.99));
  const out: Jobs2Signal[] = [];
  assert.equal(engine.start('rettung'), true);
  assert.equal(engine.getActiveInfo()?.stage, 'toPatient');
  assert.equal(engine.getTarget()?.label, RETTUNG_PATIENTS[0]!.label);
  // Zu schnell am Patienten -> noch nicht dort
  const patient = RETTUNG_PATIENTS[0]!;
  engine.tick(1, ctx({ x: patient.x, z: patient.z, speed: 10 }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'toPatient');
  completeRettung(engine, out);
  assert.equal(engine.getStatus('rettung'), 'completed');
  const done = out.find((s) => s.type === 'completed');
  assert.ok(done && done.type === 'completed');
  if (done && done.type === 'completed') {
    assert.ok(done.reward > 220, 'Basis + Stabilitäts- und Zeitbonus');
    assert.ok(done.detail.includes('4/4 Takte'));
  }
  assert.equal(engine.getCompletedCount('rettung'), 1);
  // Wiederholbar, nächster Patient
  assert.equal(engine.start('rettung'), true);
  assert.equal(engine.getTarget()?.label, RETTUNG_PATIENTS[1]!.label);
  engine.cancel();
});

test('Rettungsdienst: Fehlschlag durch verpassten Rhythmus und Zeit, Abbruch', () => {
  const engine = new Jobs2Engine(fixedRandom(0.99));
  const out: Jobs2Signal[] = [];
  engine.start('rettung');
  const patient = RETTUNG_PATIENTS[0]!;
  for (let t = 0; t < 20 && engine.getActiveInfo()?.stage === 'toPatient'; t += 1) {
    engine.tick(0.1, ctx({ x: patient.x, z: patient.z, speed: 0 }), out);
  }
  assert.equal(engine.getActiveInfo()?.stage, 'cpr');
  // Keinen Takt tippen -> nach 3 verpassten Takten Patient verloren
  for (let t = 0; t < 60 && engine.isActive; t += 1) {
    engine.tick(0.1, ctx({ x: patient.x, z: patient.z, speed: 0 }), out);
  }
  assert.equal(engine.lastFailReason, 'patient_lost');
  let failed = out.find((s) => s.type === 'failed');
  assert.ok(failed && failed.type === 'failed' && failed.message.includes('Patient'));
  // Zeit abgelaufen
  out.length = 0;
  engine.start('rettung');
  engine.tick(200, ctx({ x: 0, z: 0 }), out);
  assert.equal(engine.lastFailReason, 'timeout');
  // Aussteigen
  engine.start('rettung');
  engine.tick(0.1, ctx({ inJobVehicle: false }), out);
  assert.equal(engine.lastFailReason, 'vehicle_left');
  // Abbruch
  engine.start('rettung');
  assert.equal(engine.cancel(), 'rettung');
  assert.equal(engine.isActive, false);
  assert.equal(engine.getCompletedCount('rettung'), 0);
});

test('Feuerwehr: Brandstelle anfahren, löschen, Hindernis räumen, Person retten, Ausbreitung', () => {
  const engine = new Jobs2Engine(fixedRandom(0.99));
  const out: Jobs2Signal[] = [];
  assert.equal(engine.start('feuerwehr'), true);
  const scene = FEUERWEHR_SCENES[0]!;
  assert.equal(engine.getActiveInfo()?.stage, 'drive');
  assert.equal(engine.getInitialFires().length, scene.fires);
  assert.equal(engine.getTarget()?.label, scene.label);
  // Anfahren
  engine.tick(0.1, ctx({ x: scene.x, z: scene.z, speed: 0 }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'extinguish');
  // Ausbreitung nach spreadSec, wenn nicht gelöscht
  for (let t = 0; t < scene.spreadSec * 10 + 2; t += 1) {
    engine.tick(0.1, ctx({ x: scene.x, z: scene.z, speed: 0, firesRemaining: 1 }), out);
  }
  const spread = out.find((s) => s.type === 'spread');
  assert.ok(spread && spread.type === 'spread');
  assert.equal(engine.getDebugSpreadCount(), 1);
  // Alle Brände gelöscht -> Hindernis räumen
  out.length = 0;
  engine.tick(0.1, ctx({ x: scene.x, z: scene.z, speed: 0, firesRemaining: 0 }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'clear');
  const obs = { x: scene.x + scene.obstacleDx, z: scene.z + scene.obstacleDz };
  // Ohne Halten passiert nichts
  engine.tick(1, ctx({ x: obs.x, z: obs.z, inJobVehicle: false, interacting: false }), out);
  assert.equal(engine.getActiveInfo()?.stage, 'clear');
  // Mit Halten (Aussteigen erlaubt)
  for (let t = 0; t < 20 && engine.getActiveInfo()?.stage === 'clear'; t += 1) {
    engine.tick(0.1, ctx({ x: obs.x, z: obs.z, inJobVehicle: false, interacting: true }), out);
  }
  assert.equal(engine.getActiveInfo()?.stage, 'rescue');
  const rescue = { x: scene.x + scene.rescueDx, z: scene.z + scene.rescueDz };
  for (let t = 0; t < 20 && engine.getActiveInfo()?.stage === 'rescue'; t += 1) {
    engine.tick(0.1, ctx({ x: rescue.x, z: rescue.z, inJobVehicle: false, interacting: true }), out);
  }
  assert.equal(engine.getStatus('feuerwehr'), 'completed');
  const done = out.find((s) => s.type === 'completed');
  assert.ok(done && done.type === 'completed');
  if (done && done.type === 'completed') {
    assert.ok(done.reward >= 180, 'Basislohn');
    assert.ok(done.detail.includes('Person gerettet'));
    assert.ok(done.detail.includes('Ausbreitung'));
  }
  // Zweiter Lauf: Dorfplatz-Szene
  assert.equal(engine.start('feuerwehr'), true);
  assert.equal(engine.getTarget()?.label, FEUERWEHR_SCENES[1]!.label);
  engine.cancel();
});

test('Feuerwehr: Fehlschlag bei Zeit/Ausbreitung und Aussteigen während der Fahrt', () => {
  const engine = new Jobs2Engine(fixedRandom(0.99));
  const out: Jobs2Signal[] = [];
  // Aussteigen während Anfahrt
  engine.start('feuerwehr');
  engine.tick(0.1, ctx({ inJobVehicle: false }), out);
  assert.equal(engine.lastFailReason, 'vehicle_left');
  // Ausbreitung + Zeit abgelaufen -> fire_spread
  out.length = 0;
  engine.start('feuerwehr');
  const scene = FEUERWEHR_SCENES[0]!;
  engine.tick(0.1, ctx({ x: scene.x, z: scene.z }), out);
  engine.tick(scene.spreadSec + 0.5, ctx({ x: scene.x, z: scene.z, firesRemaining: 1 }), out);
  assert.ok(out.some((s) => s.type === 'spread'));
  engine.tick(200, ctx({ x: scene.x, z: scene.z, firesRemaining: 1 }), out);
  assert.equal(engine.lastFailReason, 'fire_spread');
  // Zeit ohne Ausbreitung -> timeout
  engine.start('feuerwehr');
  engine.tick(200, ctx({ x: 0, z: 0 }), out);
  assert.equal(engine.lastFailReason, 'timeout');
  // Abbruch
  engine.start('feuerwehr');
  assert.equal(engine.cancel(), 'feuerwehr');
  assert.equal(engine.getCompletedCount('feuerwehr'), 0);
});

test('Fischer: Netze/Kisten sammeln, Schmugglerfund, Lieferung an Kneipe/Hofladen, Fehlschlag, Abbruch', () => {
  // rng = 0.2 -> Schmugglerfund (unter 35 %), kein Fehlschlag
  const engine = new Jobs2Engine(fixedRandom(0.2));
  const out: Jobs2Signal[] = [];
  assert.equal(engine.start('fischer'), true);
  assert.equal(engine.getActiveInfo()?.smuggler, true);
  assert.equal(engine.getTarget()?.label, FISCHER_SPOTS[0]!.label);
  for (let i = 0; i < FISCHER_SPOTS.length; i += 1) {
    const spot = FISCHER_SPOTS[i]!;
    // Zu schnell -> nichts
    engine.tick(1, ctx({ x: spot.x, z: spot.z, speed: 20 }), out);
    assert.equal(engine.getActiveInfo()?.step, i);
    for (let t = 0; t < 20 && engine.getActiveInfo()?.step === i; t += 1) {
      engine.tick(0.1, ctx({ x: spot.x, z: spot.z, speed: 0 }), out);
    }
  }
  assert.equal(engine.getActiveInfo()?.stage, 'deliver');
  assert.equal(engine.getActiveInfo()?.smugglerFound, true);
  assert.ok(out.some((s) => s.type === 'progress' && s.message.includes('Schmugglerfund')));
  const delivery = FISCHER_DELIVERIES[0]!;
  engine.tick(0.1, ctx({ x: delivery.x, z: delivery.z, speed: 0 }), out);
  assert.equal(engine.getStatus('fischer'), 'completed');
  const done = out.find((s) => s.type === 'completed');
  assert.ok(done && done.type === 'completed');
  if (done && done.type === 'completed') {
    assert.ok(done.detail.includes('Schmugglerfund'));
    assert.ok(done.detail.includes(delivery.label));
    assert.ok(done.reward > 150 + 90);
  }
  // Zweiter Lauf: andere Lieferstelle (Dorfkneipe) durch Wechsel der Lieferziele
  engine.start('fischer');
  for (const spot of FISCHER_SPOTS) {
    for (let t = 0; t < 20 && engine.getActiveInfo()?.step !== FISCHER_SPOTS.indexOf(spot) + 1; t += 1) {
      engine.tick(0.1, ctx({ x: spot.x, z: spot.z, speed: 0 }), out);
    }
  }
  assert.equal(engine.getActiveInfo()?.stage, 'deliver');
  assert.equal(engine.getTarget()?.label, FISCHER_DELIVERIES[1]!.label, 'zweiter Lauf -> Dorfkneipe');
  engine.cancel();
  // Kein Schmugglerfund bei rng 0.9
  const engine2 = new Jobs2Engine(fixedRandom(0.9));
  engine2.start('fischer');
  assert.equal(engine2.getActiveInfo()?.smuggler, false);
  // Zeit abgelaufen
  engine2.tick(400, ctx({ x: 0, z: 0 }), out);
  assert.equal(engine2.lastFailReason, 'timeout');
  // Aussteigen & Abbruch
  engine2.start('fischer');
  engine2.tick(0.1, ctx({ inJobVehicle: false }), out);
  assert.equal(engine2.lastFailReason, 'vehicle_left');
  engine2.start('fischer');
  assert.equal(engine2.cancel(), 'fischer');
  assert.equal(engine2.getCompletedCount('fischer'), 0);
});

test('Save-Migration: jobs2 additiv unter nebelhafen.save.v1, alte Stände laden weiter, Sanitize', () => {
  assert.deepEqual(sanitizeJobs2Save(undefined), createDefaultJobs2Save());
  assert.deepEqual(sanitizeJobs2Save({}), createDefaultJobs2Save());
  const cleaned = sanitizeJobs2Save({
    jobs: {
      fahrdienst: { completed: -5, tier: 99, tierProgress: 99, certificates: 9 },
      rettung: { completed: 4, certificates: 1, tierProgress: 2 },
      feuerwehr: 'kaputt',
      fischer: { completed: 2.4, tierProgress: 1, certificates: 0 },
      unbekannt: { completed: 99 },
    },
  });
  assert.equal(cleaned.jobs.fahrdienst.completed, 0);
  assert.equal(cleaned.jobs.fahrdienst.certificates, 3);
  assert.equal(cleaned.jobs.fahrdienst.tier, 3);
  assert.equal(cleaned.jobs.rettung.completed, 4);
  assert.equal(cleaned.jobs.rettung.tier, 2);
  assert.equal(cleaned.jobs.rettung.tierProgress, 2);
  assert.deepEqual(cleaned.jobs.feuerwehr, { completed: 0, tier: 1, tierProgress: 0, certificates: 0 });
  assert.equal(cleaned.jobs.fischer.completed, 2);

  // Alter Stand ohne jobs2 (und ohne neue Stats) lädt weiter.
  const old = createDefaultSave(1000) as unknown as Record<string, unknown>;
  delete old.jobs2;
  const migrated = sanitizeSave(old);
  assert.deepEqual(migrated.jobs2, createDefaultJobs2Save());

  // Speichern & Laden über SaveManager
  const progress: Jobs2JobProgress = { completed: 3, tier: 2, tierProgress: 0, certificates: 1 };
  const save = createDefaultSave(2000);
  save.jobs2.jobs.fahrdienst = progress;
  save.jobs2.jobs.fischer = { completed: 1, tier: 1, tierProgress: 1, certificates: 0 };
  const storage2 = new MemoryStorage();
  const manager2 = new SaveManager({ storage: storage2, browserTimer: false });
  manager2.updateJobs2(save.jobs2);
  manager2.save('manual');
  const raw = JSON.parse(storage2.getItem('nebelhafen.save.v1') ?? '{}') as Record<string, unknown>;
  assert.ok(raw.jobs2, 'jobs2 im Save');
  const reloaded = new SaveManager({ storage: storage2, browserTimer: false });
  assert.equal(reloaded.status, 'ok');
  assert.equal(reloaded.state.jobs2.jobs.fahrdienst.completed, 3);
  assert.equal(reloaded.state.jobs2.jobs.fahrdienst.tier, 2);
  assert.equal(reloaded.state.jobs2.jobs.fahrdienst.certificates, 1);
  assert.equal(reloaded.state.jobs2.jobs.fischer.tierProgress, 1);
  // Neues Spiel (resetGarage) setzt jobs2 zurück
  reloaded.resetGarage();
  assert.deepEqual(reloaded.state.jobs2, createDefaultJobs2Save());
});

test('Handy-Jobs-Liste und Pausen-Statistik enthalten die neuen Jobs', () => {
  const save = createDefaultSave(3000);
  save.jobs2.jobs.fahrdienst = { completed: 3, tier: 2, tierProgress: 0, certificates: 1 };
  save.jobs2.jobs.rettung = { completed: 1, tier: 1, tierProgress: 1, certificates: 0 };
  const list = jobs2PhoneJobList(save.jobs2, 'rettung');
  assert.equal(list.length, 4);
  const fahr = list.find((j) => j.id === 'j2-fahrdienst')!;
  assert.equal(fahr.title, 'Fahrdienst');
  assert.equal(fahr.status, 'completed');
  assert.equal(fahr.completedCount, 3);
  assert.ok(fahr.tagline.includes('Stufe 2'));
  assert.ok(fahr.tagline.includes('Zertifikat'));
  assert.ok(fahr.rewardLabel.includes(String(Math.round(JOBS2_DEFS.fahrdienst.baseReward * 1.3))));
  const rettung = list.find((j) => j.id === 'j2-rettung')!;
  assert.equal(rettung.status, 'active');
  const feuer = list.find((j) => j.id === 'j2-feuerwehr')!;
  assert.equal(feuer.status, 'open');
  assert.equal(feuer.completedCount, 0);
  // Ohne Save: Standardwerte
  assert.equal(jobs2PhoneJobList(null).length, 4);
  // Statistik
  const stats = computeMenuStats(save);
  assert.equal(stats.jobCertificates, 1);
  assert.equal(stats.jobs2Completed, 4);
  assert.equal(stats.jobsCompleted, 0, 'bestehendes Feld bleibt unverändert');
});
