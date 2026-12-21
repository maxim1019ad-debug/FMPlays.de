import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getRoadGraph } from '../world/roadGraph.ts';
import { shouldOfficerShoot } from './onFoot.ts';
import { prisonSentenceSec, PRISON_SENTENCE_SEC } from './justice.ts';
import {
  CUSTODY_CUFF_SEC,
  CUSTODY_TALK_SEC,
  COURT_WARRANT_COST,
  FIXED_CAMERAS,
  IDLE_CUSTODY,
  IDLE_TRAFFIC_STOP,
  LAWYER_CALL_COST,
  LAWYER_HEAT_REDUCTION,
  LAWYER_WAIT_SEC,
  WARRANT_DAYS,
  activeCameras,
  addFine,
  cameraFine,
  cameraTriggers,
  clearWarrantAtCourt,
  createDefaultDailyPoliceSave,
  custodyLine,
  issueWarrant,
  lawyerOffer,
  mobileCameraForDay,
  payFine,
  resolveTrafficStop,
  sanitizeDailyPoliceSave,
  shouldIssueWarrant,
  speedLimitAt,
  startLawyerCall,
  startTrafficStop,
  stepCustody,
  stepTrafficStop,
  tickLawyer,
  trafficStopFine,
  trafficStopReason,
  warrantActive,
  warrantDaysLeft,
  warrantSightFactors,
} from './dailyPolice.ts';
import { createDefaultSave, sanitizeSave } from '../save/SaveManager.ts';

// ------------------------------------------------------------ Start-Reihenfolge
test('Start-Reihenfolge: Spieluhr ist vor dem Polizei-Alltag angelegt (kein ReferenceError beim Boot)', () => {
  const source = readFileSync(new URL('../main.ts', import.meta.url), 'utf8');
  const clockDecl = source.indexOf('let elapsedSeconds = 0;');
  const dailyPolice = source.indexOf('new DailyPoliceSystem({');
  assert.ok(clockDecl > 0, 'Spieluhr wird deklariert');
  assert.ok(dailyPolice > 0, 'DailyPoliceSystem wird erzeugt');
  assert.ok(clockDecl < dailyPolice, 'Spieluhr muss vor DailyPoliceSystem stehen (Konstruktor liest getDay)');
});

// ------------------------------------------------------------ Verkehrskontrolle

test('Verkehrskontrolle: erkennt zu schnell, ohne Licht bei Nacht und beschädigtes Auto', () => {
  const base = { speed: 15, limit: 14, nightFactor: 0, lightsOn: true, healthFrac: 1 };
  assert.equal(trafficStopReason(base), null);
  // Über Toleranz (14 + 4,5 m/s = 66 km/h) → zu schnell.
  assert.equal(trafficStopReason({ ...base, speed: 19.6 }), 'speeding');
  assert.equal(trafficStopReason({ ...base, speed: 18.4 }), null);
  // Nacht + Licht aus → Kontrolle, tagsüber nicht.
  assert.equal(trafficStopReason({ ...base, nightFactor: 0.8, lightsOn: false }), 'no_lights');
  assert.equal(trafficStopReason({ ...base, nightFactor: 0.2, lightsOn: false }), null);
  assert.equal(trafficStopReason({ ...base, nightFactor: 0.8, lightsOn: true }), null);
  // Beschädigtes Auto (unter 50 %).
  assert.equal(trafficStopReason({ ...base, healthFrac: 0.4 }), 'damaged');
  assert.equal(trafficStopReason({ ...base, healthFrac: 0.6 }), null);
  // Bußgelder sind plausibel und auf 5 $ gerundet.
  assert.equal(trafficStopFine('no_lights'), 35);
  assert.equal(trafficStopFine('damaged'), 45);
  const speeding = trafficStopFine('speeding', 20, 14);
  assert.ok(speeding >= 40 && speeding % 5 === 0);
});

test('Verkehrskontrolle: Anhalten → Gespräch → zahlen oder abhauen', () => {
  const started = startTrafficStop('speeding', 21, 14);
  assert.equal(started.phase, 'pull_over');
  assert.ok(started.fine > 0);
  assert.match(started.dialog, /Verkehrskontrolle/);
  let state = started;
  // Weiterfahren mit Tempo 20: nach 4 s gilt Flucht.
  for (let i = 0; i < 16; i += 1) {
    const r = stepTrafficStop(state, { dt: 0.25, speed: 20, patrolNear: false });
    state = r.state;
    if (i < 15) assert.equal(r.event, 'none');
    else assert.equal(r.event, 'fled');
  }
  assert.equal(state.phase, 'done');

  // Neu starten: anhalten → Gespräch nach Stehzeit, Gespräch beginnt nur in Streifennähe (oder nach 5 s).
  state = startTrafficStop('no_lights', 0, 14);
  let event = 'none';
  for (let i = 0; i < 8; i += 1) {
    const r = stepTrafficStop(state, { dt: 0.25, speed: 0, patrolNear: true });
    state = r.state;
    event = r.event;
    if (event === 'conversation') break;
  }
  assert.equal(event, 'conversation');
  assert.equal(state.phase, 'conversation');

  // Strafe zahlen beendet das Gespräch; Abhauen kostet nichts, löst aber Fahndung aus (im System).
  const paid = resolveTrafficStop(state, 'pay');
  assert.equal(paid.state.phase, 'done');
  assert.equal(paid.fine, state.fine);
  assert.equal(paid.fled, false);
  const fled = resolveTrafficStop(state, 'flee');
  assert.equal(fled.fled, true);
  assert.equal(fled.fine, 0);
  // Außerhalb des Gesprächs passiert nichts.
  assert.deepEqual(resolveTrafficStop(started, 'pay').state, started);
  assert.equal(IDLE_TRAFFIC_STOP.phase, 'none');
});

// ------------------------------------------------------------ Blitzer

test('Blitzer: 3 feste Kameras, mobiler Blitzer wechselt je Spieltag, blitzt nur bei zu schnell', () => {
  assert.equal(FIXED_CAMERAS.length, 3);
  assert.equal(activeCameras(1).length, 4);
  const day1 = mobileCameraForDay(1);
  const day2 = mobileCameraForDay(2);
  assert.equal(day1.id, 'blitzer-mobil');
  assert.equal(day1.fixed, false);
  assert.notDeepEqual({ x: day1.x, z: day1.z }, { x: day2.x, z: day2.z });
  // Nach 4 Spieltagen wieder beim ersten Standort.
  assert.deepEqual(mobileCameraForDay(5), day1);

  const cam = FIXED_CAMERAS[0]!;
  // 30 m/s auf Arterial (Limit 16) direkt an der Kamera → Blitz.
  assert.equal(cameraTriggers(cam, cam.x + 3, cam.z + 2, 30, 16), true);
  // Zu langsam → kein Blitz.
  assert.equal(cameraTriggers(cam, cam.x, cam.z, 17, 16), false);
  // Zu weit weg → kein Blitz.
  assert.equal(cameraTriggers(cam, cam.x + 40, cam.z, 30, 16), false);
  const fine = cameraFine(30, 16);
  assert.ok(fine > 0 && fine % 5 === 0);

  // Bußgeld per Post: Eintrag anlegen und bezahlen.
  let daily = createDefaultDailyPoliceSave();
  daily = addFine(daily, {
    id: 'fine-test',
    kind: 'camera',
    reason: 'Kronenallee: 50 km/h zu schnell',
    amount: fine,
    day: 1,
    at: 10,
    paid: false,
  });
  assert.equal(daily.fines.length, 1);
  // Zu wenig Bargeld → nicht bezahlbar.
  assert.equal(payFine(daily, 'fine-test', fine - 1).ok, false);
  const paid = payFine(daily, 'fine-test', fine + 100);
  assert.equal(paid.ok, true);
  assert.equal(paid.cost, fine);
  assert.equal(paid.cash, 100);
  assert.equal(paid.save.fines[0]!.paid, true);
  // Zweimal bezahlen geht nicht.
  assert.equal(payFine(paid.save, 'fine-test', 1000).ok, false);
});

// ------------------------------------------------------------ Haftbefehl

test('Haftbefehl: ab 3 Sternen nach erfolgreicher Flucht 3 Spieltage aktiv, schneller erkannt', () => {
  assert.equal(shouldIssueWarrant(3, 0), true);
  assert.equal(shouldIssueWarrant(5, 0), true);
  assert.equal(shouldIssueWarrant(2, 0), false, 'unter 3 Sternen kein Haftbefehl');
  assert.equal(shouldIssueWarrant(3, 1), false, 'nur bei erfolgreicher Flucht (Sterne 0)');
  const w = issueWarrant(4);
  assert.equal(w.expiresDay, 4 + WARRANT_DAYS);
  assert.equal(warrantActive(w, 4), true);
  assert.equal(warrantActive(w, 7), true);
  assert.equal(warrantDaysLeft(w, 4), WARRANT_DAYS + 1);
  assert.equal(warrantActive(w, 8), false, 'nach Ablauf nicht mehr aktiv');
  assert.equal(warrantActive(null, 4), false);

  // Polizisten erkennen dich mit Haftbefehl schneller (mehr Sichtweite, weniger Tarnung).
  const normal = warrantSightFactors(false);
  const wanted = warrantSightFactors(true);
  assert.equal(normal.rangeMul, 1);
  assert.ok(wanted.rangeMul > 1);
  assert.ok(wanted.stealthMul < 1);

  // Gericht: Haftbefehl gegen Geld löschen.
  assert.equal(clearWarrantAtCourt(w, 4, COURT_WARRANT_COST - 1).ok, false);
  const cleared = clearWarrantAtCourt(w, 4, COURT_WARRANT_COST + 50);
  assert.equal(cleared.ok, true);
  assert.equal(cleared.cost, COURT_WARRANT_COST);
  assert.equal(cleared.warrant, null);
  // Ohne aktiven Haftbefehl nichts zu tun.
  assert.equal(clearWarrantAtCourt(null, 4, 5000).ok, false);
});

// ------------------------------------------------------------ Anwalt

test('Anwalt: Anruf kostet Geld, wirkt nach Wartezeit auf Haftbefehl oder Fahndung', () => {
  const w = issueWarrant(2);
  // Mit Haftbefehl hat der Anwalt den Haftbefehl als Ziel.
  const offerWarrant = lawyerOffer(w, 2, 80);
  assert.equal(offerWarrant?.target, 'warrant');
  assert.equal(offerWarrant?.cost, LAWYER_CALL_COST);
  // Ohne Haftbefehl, aber mit Fahndung → Fahndung senken.
  const offerWanted = lawyerOffer(null, 2, 40);
  assert.equal(offerWanted?.target, 'wanted');
  // Weder noch → kein Angebot.
  assert.equal(lawyerOffer(null, 2, 0), null);

  // Zu wenig Geld → Anruf scheitert, kein Geld weg.
  const poor = startLawyerCall(null, offerWarrant, 100, LAWYER_CALL_COST - 1);
  assert.equal(poor.ok, false);
  assert.equal(poor.cash, LAWYER_CALL_COST - 1);
  assert.equal(poor.pending, null);

  // Anruf bezahlt, Wartezeit läuft.
  const started = startLawyerCall(null, offerWarrant, 100, 500);
  assert.equal(started.ok, true);
  assert.equal(started.cash, 500 - LAWYER_CALL_COST);
  assert.equal(started.pending?.readyAt, 100 + LAWYER_WAIT_SEC);
  assert.equal(started.pending?.target, 'warrant');
  // Zweiter Anruf während der Wartezeit nicht möglich.
  assert.equal(startLawyerCall(started.pending, offerWarrant, 110, 500).ok, false);

  // Vor Ablauf passiert nichts, danach wird der Haftbefehl gekippt.
  const early = tickLawyer(started.pending, 100 + LAWYER_WAIT_SEC - 1);
  assert.equal(early.event, 'none');
  assert.ok(early.pending);
  const done = tickLawyer(started.pending, 100 + LAWYER_WAIT_SEC);
  assert.equal(done.event, 'warrant_cleared');
  assert.equal(done.pending, null);

  // Fahndung: Anwalt senkt die Hitze.
  const wantedStart = startLawyerCall(null, offerWanted, 50, 300);
  const reduced = tickLawyer(wantedStart.pending, 50 + LAWYER_WAIT_SEC);
  assert.equal(reduced.event, 'wanted_reduced');
  assert.equal(reduced.heatReduction, LAWYER_HEAT_REDUCTION);
  assert.ok(LAWYER_HEAT_REDUCTION > 0);
});

// ------------------------------------------------------------ Festnahme statt Schuss

test('Festnahme statt Schuss: 0–1 Sterne Ansprache + Handschellen, erst ab 2 Sternen Schüsse', () => {
  // Schießen erst ab 2 Sternen (bestehende Regel, hier mitgeprüft).
  assert.equal(shouldOfficerShoot(0, 10), false);
  assert.equal(shouldOfficerShoot(1, 10), false, '1 Stern: festnehmen statt schießen');
  assert.equal(shouldOfficerShoot(2, 10), true);
  assert.equal(shouldOfficerShoot(3, 8), true);

  // Ablauf: Ansprechen → Handschellen → Festnahme.
  let state = IDLE_CUSTODY;
  let r = stepCustody(state, { dt: 0.25, level: 1, near: true, slow: true });
  assert.equal(r.event, 'talk');
  assert.equal(r.state.phase, 'talk');
  assert.match(custodyLine('talk'), /Hände hoch/);
  state = r.state;
  // Ansprache läuft, bevor die Handschellen klicken.
  const talkSteps = Math.ceil(CUSTODY_TALK_SEC / 0.25);
  for (let i = 0; i < talkSteps - 1; i += 1) {
    r = stepCustody(state, { dt: 0.25, level: 1, near: true, slow: true });
    state = r.state;
    assert.equal(state.phase, 'talk');
  }
  r = stepCustody(state, { dt: 0.25, level: 1, near: true, slow: true });
  assert.equal(r.event, 'cuff');
  state = r.state;
  assert.equal(state.phase, 'cuff');
  assert.match(custodyLine('cuff'), /Handschellen/);
  const cuffSteps = Math.ceil(CUSTODY_CUFF_SEC / 0.25);
  let arrested = false;
  for (let i = 0; i < cuffSteps; i += 1) {
    r = stepCustody(state, { dt: 0.25, level: 1, near: true, slow: true });
    state = r.state;
    if (r.event === 'arrest') arrested = true;
  }
  assert.equal(arrested, true, 'Festnahme nach Handschellen');
  assert.equal(state.phase, 'arrest');

  // Ab 2 Sternen bricht die Festnahme ab (Polizei schießt).
  const breakState = stepCustody(IDLE_CUSTODY, { dt: 0.25, level: 2, near: true, slow: true });
  assert.equal(breakState.event, 'none');
  assert.equal(breakState.state.phase, 'none');
  // Weglaufen bricht ab.
  let running: import('./dailyPolice.ts').CustodyState = { phase: 'talk', timer: 1 };
  for (let i = 0; i < 20; i += 1) {
    running = stepCustody(running, { dt: 0.25, level: 1, near: true, slow: false }).state;
  }
  assert.equal(running.phase, 'none');

  // Kurze Strafe im Gefängnis bei 1 Stern (Ausbruch bleibt der bestehende Ablauf).
  assert.equal(prisonSentenceSec(1), PRISON_SENTENCE_SEC[1]);
  assert.ok(prisonSentenceSec(1) <= 28);
  assert.ok(prisonSentenceSec(3) > prisonSentenceSec(1));
});

// ------------------------------------------------------------ Spielstand & Tempolimit

test('Spielstand: justice.daily ist additiv, alte Stände laden weiter, neue Daten werden bereinigt', () => {
  const fresh = createDefaultSave();
  assert.deepEqual(fresh.justice.daily, createDefaultDailyPoliceSave());
  assert.equal(fresh.justice.daily.warrant, null);
  assert.equal(fresh.justice.daily.fines.length, 0);

  // Alter Stand ohne justice → Standardwerte.
  const legacy = sanitizeSave({ version: 3, player: { cash: 900 } });
  assert.equal(legacy.player.cash, 900);
  assert.equal(legacy.justice.daily.fines.length, 0);
  assert.equal(legacy.justice.daily.warrant, null);
  assert.equal(legacy.justice.daily.stats.cameraFlashes, 0);

  // Neuer Stand mit Haftbefehl, Anwalt und Bußgeld bleibt lesbar.
  const raw = {
    fines: [
      { id: 'f1', kind: 'camera', reason: 'Blitzer', amount: 60, day: 2, at: 5, paid: false },
      { id: 'f1', kind: 'camera', reason: 'Doppelt', amount: 60, day: 2, at: 5, paid: false },
      { id: '', kind: 'camera', reason: 'Kaputt', amount: 60, day: 2, at: 5, paid: false },
    ],
    warrant: { issuedDay: 2, expiresDay: 5, reason: 'Flucht' },
    lawyer: { startedAt: 100, readyAt: 125, cost: 150, target: 'warrant' },
    stats: { trafficStops: 3, cameraFlashes: 'nein', warrants: 1 },
  };
  const clean = sanitizeDailyPoliceSave(raw);
  assert.equal(clean.fines.length, 1);
  assert.equal(clean.fines[0]!.id, 'f1');
  assert.equal(clean.warrant?.expiresDay, 5);
  assert.equal(clean.lawyer?.target, 'warrant');
  assert.equal(clean.lawyer?.readyAt, 125);
  assert.equal(clean.stats.trafficStops, 3);
  assert.equal(clean.stats.cameraFlashes, 0);
  assert.equal(clean.stats.warrants, 1);

  // Über die Save-Struktur geladen (sanitizeSave).
  const loaded = sanitizeSave({ version: 3, justice: { daily: raw } });
  assert.equal(loaded.justice.daily.fines.length, 1);
  assert.equal(loaded.justice.daily.warrant?.reason, 'Flucht');
});

test('Tempolimit: nächste Straße liefert ihr Limit, sonst Standard', () => {
  const graph = getRoadGraph();
  const edge = graph.edges.find((e) => e.lanes.length > 0) ?? graph.edges[0]!;
  const a = graph.nodeById.get(edge.from)!;
  const b = graph.nodeById.get(edge.to)!;
  const mx = (a.x + b.x) / 2;
  const mz = (a.z + b.z) / 2;
  assert.equal(speedLimitAt(graph, mx, mz, 14), edge.speedLimit);
  // Weit draußen → Standardwert.
  assert.equal(speedLimitAt(graph, 5000, 5000, 14), 14);
});
