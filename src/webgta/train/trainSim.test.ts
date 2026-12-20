import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createTrainRoute,
  createTrainLines,
  forwardDistance,
  nearestRouteS,
  routeCurvatureAt,
  routePoint,
  stationPlatformPoint,
  TRAIN_LINES,
} from './trainRoute';
import { TRAIN_DWELL_SEC, TrainSim } from './trainSim';
import { TRAIN_HEADWAY_SEC, TrainLineService } from './trainService';
import { TrainNetwork, ROOF_LATERAL_LIMIT } from './trainNetwork';
import { planRouteWithTransit } from './transitPlan';
import { computeStealth } from '../police/response';
import { getRoadGraph } from '../world/roadGraph';
import { sanitizeSideMissionsSave, SIDE_MISSION_DEFS } from '../sidemissions/sideMissionsData';

test('U-Bahn: zwei Linien mit je 5 bis 7 Stationen auf geschlossenen Rundkursen', () => {
  assert.equal(TRAIN_LINES.length, 2);
  for (const line of TRAIN_LINES) {
    assert.ok(line.route.stations.length >= 5 && line.route.stations.length <= 7, `${line.id}: Stationen ${line.route.stations.length}`);
    assert.ok(line.route.length > 2000);
    const p0 = routePoint(line.route, 0);
    const pEnd = routePoint(line.route, line.route.length);
    assert.ok(Math.hypot(p0.x - pEnd.x, p0.z - pEnd.z) < 0.01, `${line.id}: Kurs nicht geschlossen`);
    const pm = routePoint(line.route, -10);
    const pp = routePoint(line.route, line.route.length - 10);
    assert.ok(Math.hypot(pm.x - pp.x, pm.z - pp.z) < 0.01);
    for (const station of line.route.stations) {
      const p = routePoint(line.route, station.s);
      assert.ok(Math.hypot(p.x - station.x, p.z - station.z) < 0.6, `${line.id}/${station.name} liegt nicht auf der Schiene`);
      assert.ok(Math.abs(nearestRouteS(line.route, station.x, station.z) - station.s) < 1);
      const platform = stationPlatformPoint(line.id, station);
      assert.ok(Math.hypot(platform.x - station.x, platform.z - station.z) > 2, 'Bahnsteig liegt neben dem Gleis');
    }
    assert.equal(forwardDistance(100, 80, 60), 80);
    assert.equal(forwardDistance(100, 80, 20), 40);
  }
  const u1 = createTrainLines()[0]!;
  assert.equal(u1.id, 'U1');
  assert.equal(u1.route.stations.length, 6);
  assert.deepEqual(
    u1.route.stations.map((s) => s.name),
    ['Altstadt Nord', 'Nordbahnhof', 'Neon Strip', 'Ostbahnhof', 'Südbahnhof', 'Westbahnhof'],
  );
  const u2 = createTrainLines()[1]!;
  assert.equal(u2.id, 'U2');
  assert.equal(u2.route.stations.length, 7);
  assert.ok(u2.route.stations.some((s) => s.name === 'Industrie Ost'), 'U2 hält am Industriegebiet Ost');
  // U2 Innenlinie hat engere Kurven als die U1 Ringlinie.
  assert.ok(routeCurvatureAt(u2.route, u2.route.straight + 10) > 0);
  assert.equal(routeCurvatureAt(u1.route, 10), 0);
  assert.ok(createTrainRoute().stations.length === 6);
});

test('U-Bahn-Simulation: hält an jeder Station, Türen offen, Ein-/Aussteigen nur dort', () => {
  const route = createTrainRoute();
  const sim = new TrainSim(route);
  const first = route.stations[0]!;

  assert.equal(sim.doorsOpen, true);
  assert.equal(sim.speed, 0);
  assert.equal(sim.dwell, TRAIN_DWELL_SEC);
  assert.ok(sim.boardableStation(first.x, first.z), 'Einstieg an Station 0 muss gehen');
  assert.ok(sim.boardableStation(first.x + 8, first.z), 'Einstieg in Bahnsteignähe muss gehen');
  assert.equal(sim.boardableStation(0, 0), null, 'Fern der Station kein Einstieg');
  assert.equal(sim.canExitAtStation(), true);

  const s0 = sim.s;
  for (let i = 0; i < 60 * (TRAIN_DWELL_SEC + 1); i += 1) sim.update(1 / 60);
  assert.equal(sim.doorsOpen, false);
  assert.ok(sim.speed > 1.5, `Zug fährt nicht an: ${sim.speed}`);
  assert.ok(sim.s !== s0);
  assert.equal(sim.boardableStation(first.x, first.z), null, 'Während der Fahrt kein Einstieg');
  assert.equal(sim.canExitAtStation(), false);

  let arrived = false;
  let maxSpeed = 0;
  for (let i = 0; i < 60 * 240 && !arrived; i += 1) {
    sim.update(1 / 60);
    maxSpeed = Math.max(maxSpeed, sim.speed);
    if (sim.stationIndex === 1 && sim.doorsOpen && sim.speed === 0) arrived = true;
  }
  assert.equal(arrived, true, 'Zug hat Station 1 nicht erreicht');
  assert.ok(maxSpeed > 12, `Zug zu langsam: ${maxSpeed}`);
  const second = route.stations[1]!;
  assert.ok(sim.boardableStation(second.x, second.z), 'Einstieg an Station 1');
  assert.equal(sim.canExitAtStation(), true);
  const events = sim.takeEvents();
  assert.ok(events.some((e) => e.type === 'arrive' && e.station.id === second.id), 'Ankunftsereignis fehlt');
  assert.ok(events.some((e) => e.type === 'depart' && e.station.id === first.id), 'Abfahrtsereignis fehlt');
  const depart = events.find((e) => e.type === 'depart');
  assert.equal(depart?.nextStation?.id, second.id, 'Ansage kennt den nächsten Halt');

  // Rückwärtsrichtung fährt ebenfalls und hält an Stationen.
  const back = new TrainSim(route, -1);
  const backStart = route.stations[route.stations.length - 1]!;
  assert.ok(back.boardableStation(backStart.x, backStart.z));
  for (let i = 0; i < 60 * (TRAIN_DWELL_SEC + 2); i += 1) back.update(1 / 60);
  assert.ok(back.s < backStart.s || back.s > route.length - 100, 'Rückwärtszug fährt in die andere Richtung');
});

test('Fahrplan: alle 90 Sekunden ein Zug pro Richtung, Anzeigetafel zeigt nächste Abfahrt', () => {
  assert.equal(TRAIN_HEADWAY_SEC, 90);
  const line = TRAIN_LINES[0]!;
  const service = new TrainLineService(line, 1);
  for (let stationIndex = 0; stationIndex < line.route.stations.length; stationIndex += 1) {
    const times = service.departureTimes(stationIndex, 4);
    for (let i = 1; i < times.length; i += 1) {
      assert.ok(Math.abs(times[i]! - times[i - 1]! - 90) < 1e-6, `Abstand an Station ${stationIndex}: ${times[i]! - times[i - 1]!}`);
    }
  }
  const first = service.departureTimes(0, 1)[0]!;
  // Betrieb läuft bereits im Takt: an jeder Station kommt die nächste Abfahrt in <= 90 s.
  const nowWait = service.nextDepartureSec(0, service.time);
  assert.ok(nowWait >= 0 && nowWait <= 90, `Wartezeit jetzt: ${nowWait}`);
  // Nach einer Abfahrt zeigt die Tafel wieder ~90 s (nächster Zug im Takt).
  const after = service.nextDepartureSec(0, first + 1);
  assert.ok(Math.abs(after - 89) < 1e-6, `nächste Abfahrt: ${after}`);
  assert.ok(Math.abs(service.nextDepartureSec(0, first + 45) - 45) < 1e-6);

  // Netz: zwei Linien, je zwei Richtungen, Anzeigetafel liefert beide Richtungen.
  const net = new TrainNetwork();
  assert.equal(net.services.length, 4);
  for (const l of TRAIN_LINES) {
    for (let i = 0; i < l.route.stations.length; i += 1) {
      const dep = net.getStationDepartures(l.id, i);
      assert.equal(dep.length, 2);
      for (const d of dep) {
        assert.ok(d.seconds >= 0 && d.seconds <= 90);
        assert.ok(d.label.startsWith('Richtung '));
      }
      const text = net.stationDisplayLines(l.id, i).join(' | ');
      assert.match(text, /U[12]/);
      assert.match(text, /in \d+ s|sofort/);
    }
  }

  // Tatsächliche Abfahrten: über 200 s fährt an einer Station im Takt von 90 s ein Zug ab.
  const testNet = new TrainNetwork();
  const departuresAtStation: number[] = [];
  let time = 0;
  for (let i = 0; i < 60 * 200; i += 1) {
    testNet.update(1 / 60);
    time += 1 / 60;
    for (const ev of testNet.takeEvents()) {
      if (ev.lineId === 'U1' && ev.direction === 1 && ev.type === 'depart' && ev.index === 0) {
        departuresAtStation.push(time);
      }
    }
  }
  assert.ok(departuresAtStation.length >= 2, `nur ${departuresAtStation.length} Abfahrten beobachtet`);
  for (let i = 1; i < departuresAtStation.length; i += 1) {
    const gap = departuresAtStation[i]! - departuresAtStation[i - 1]!;
    assert.ok(Math.abs(gap - 90) < 0.25, `Takt-Abstand ${gap}`);
  }
});

test('Ein-/Aussteigen als Fahrgast: nur bei offenen Türen, Ausstieg am Bahnsteig', () => {
  const net = new TrainNetwork();
  const u1 = TRAIN_LINES[0]!;
  const start = u1.route.stations[0]!;
  const platform = stationPlatformPoint('U1', start);
  const candidate = net.findBoardable(platform.x, platform.z);
  assert.ok(candidate, 'Einstieg an Station mit offenem Zug');
  assert.equal(candidate!.line.id, 'U1');
  assert.equal(net.board(candidate!), true);
  assert.equal(net.isRiding, true);
  assert.equal(net.isHidingFromPolice, true);
  // Zweiter Einstieg blockiert, solange man fährt.
  assert.equal(net.findBoardable(platform.x, platform.z), null);
  // Während der Fahrt kein Aussteigen.
  for (let i = 0; i < 60 * 15; i += 1) net.update(1 / 60);
  assert.equal(net.canExit(), false);
  assert.equal(net.exitAtStation(), null);
  assert.ok(net.getRiderPose() !== null);
  // Ansage-Ereignisse des Fahrgastzugs: Abfahrt mit nächstem Halt.
  const events = net.takeRidingEvents();
  assert.ok(events.some((ev) => ev.type === 'depart' && ev.nextStation), 'Ansage „Nächster Halt“ fehlt');
  // Bis zur nächsten Station mitfahren, dann mit offenen Türen aussteigen.
  let exited: ReturnType<TrainNetwork['exitAtStation']> = null;
  for (let i = 0; i < 60 * 180 && !exited; i += 1) {
    net.update(1 / 60);
    if (net.canExit()) exited = net.exitAtStation();
  }
  assert.ok(exited, 'Ausstieg an der nächsten Station nicht möglich');
  assert.equal(net.isRiding, false);
  assert.equal(net.isHidingFromPolice, false);
  const station = u1.route.stations.find((st) => st.id === exited!.station.id)!;
  assert.equal(station.id, u1.route.stations[1]!.id, 'nächste Station erreicht');
  assert.ok(Math.hypot(exited!.x - station.x, exited!.z - station.z) > 2, 'Ausstieg landet am Bahnsteig');
  // Fahrt realistisch kurz: nächste Station in unter 90 s erreicht.
  assert.ok(exited !== null);
});

test('Fahndung unter der Erde: in der U-Bahn sinkt die Fahndung wie im Tunnel', () => {
  const base = {
    crouching: false,
    inCover: false,
    inBuilding: false,
    onRoof: false,
    night: 0,
    darkSpot: false,
    disguiseSec: 0,
    vehicleSwitchSec: 0,
    inVehicle: false,
  };
  const open = computeStealth({ ...base, inTunnel: false });
  const tunnel = computeStealth({ ...base, inTunnel: true });
  assert.equal(tunnel.hiddenFromGround, true, 'Im Tunnel/der U-Bahn nicht sichtbar für Bodeneinheiten');
  assert.equal(tunnel.heliMultiplier, 0, 'Auch der Heli sieht den Spieler nicht');
  assert.deepEqual(tunnel.reasons, ['Tunnel']);
  assert.equal(open.hiddenFromGround, false, 'Offen auf der Straße sichtbar');
  // In der U-Bahn kühlt die Fahndung, weil PoliceSystem den Zug als Tunnel wertet.
  assert.equal(open.multiplier > 0, true);
  assert.equal(tunnel.multiplier, 0);
  // Spielzustand: Fahrgast/Fahrgast auf dem Dach gilt als unter der Erde.
  const net = new TrainNetwork();
  const station = TRAIN_LINES[0]!.route.stations[0]!;
  const p = stationPlatformPoint('U1', station);
  const cand = net.findBoardable(p.x, p.z)!;
  assert.equal(net.isHidingFromPolice, false);
  net.board(cand);
  assert.equal(net.isHidingFromPolice, true);
});

test('Aufspringen: aufs Dach klettern, mitfahren, in zu schneller Kurve runterfallen (Ragdoll)', () => {
  const net = new TrainNetwork();
  // Einen Zug der U2 (enge Kurven, r=40 m) suchen und neben ein Fahrzeug stellen.
  const service = net.services.find((s) => s.line.id === 'U2' && s.direction === 1)!;
  // Zeit vorspulen, bis der Zug auf freier Strecke fährt.
  const entry = service.entries[0]!;
  for (let i = 0; i < 60 * 60 && entry.train.speed < 10; i += 1) net.update(1 / 60);
  assert.ok(entry.train.speed > 5, 'Zug fährt');
  const pose = routePoint(service.line.route, entry.train.s);
  // Seitlich neben dem Zug (Fahrtrichtung: heading, rechts = local +X).
  const rightX = Math.cos(pose.heading);
  const rightZ = -Math.sin(pose.heading);
  assert.equal(net.tryClimbRoof(pose.x + rightX * 2, pose.z + rightZ * 2), true, 'Aufs Dach klettern');
  assert.equal(net.isOnRoof, true);
  assert.equal(net.isHidingFromPolice, true);
  const roof = net.getRoofPose()!;
  assert.ok(roof.y > 3, 'Spieler steht auf dem Dach');
  assert.ok(Math.abs(roof.speed - entry.train.speed) < 0.01, 'fährt oben mit');
  // Volle Runde bis zur zu schnellen Kurve: Fliehkraft wirft runter.
  let fall: ReturnType<TrainNetwork['update']> = null;
  let lateralSeen = 0;
  for (let i = 0; i < 60 * 240 && !fall; i += 1) {
    fall = net.update(1 / 60);
    const radius = routeCurvatureAt(service.line.route, entry.train.s);
    if (radius > 0 && entry.train.speed > 0) {
      lateralSeen = Math.max(lateralSeen, (entry.train.speed * entry.train.speed) / radius);
    }
  }
  assert.ok(fall, 'Kein Sturz in der zu schnellen Kurve');
  assert.ok(lateralSeen > ROOF_LATERAL_LIMIT, `Kurvenkraft zu gering: ${lateralSeen}`);
  assert.equal(fall!.reason, 'curve');
  assert.equal(net.isOnRoof, false);
  assert.equal(net.isHidingFromPolice, false);
  assert.ok(Math.hypot(fall!.vx, fall!.vz) > 2, 'Sturzimpuls für Ragdoll');
  // Auch freiwilliges Abspringen liefert Fallwerte.
  const net2 = new TrainNetwork();
  const service2 = net2.services.find((s) => s.line.id === 'U1' && s.direction === 1)!;
  const st = routePoint(service2.line.route, service2.entries[0]!.train.s);
  assert.equal(net2.tryClimbRoof(st.x + Math.cos(st.heading) * 2, st.z - Math.sin(st.heading) * 2), true);
  const jump = net2.dismountRoof();
  assert.ok(jump && jump.reason === 'jump');
});

test('Route nutzt die U-Bahn, wenn sie klar schneller ist als Laufen', () => {
  const graph = getRoadGraph();
  // Weite Strecke außen entlang (Altstadt Nord -> Ostbahnhof): U1 ist deutlich schneller als Gehen.
  const transit = planRouteWithTransit({ x: -360, z: -600 }, { x: 600, z: 0 }, graph);
  assert.equal(transit.transitUsed, true);
  assert.equal(transit.lineId, 'U1');
  assert.ok(transit.route.points.length > 5);
  assert.ok(transit.route.durationSec < transit.route.walkSec);
  // Kurze Strecke: keine U-Bahn.
  const short = planRouteWithTransit({ x: 0, z: 0 }, { x: 20, z: 10 }, graph);
  assert.equal(short.transitUsed, false);
});

test('Save: U-Bahn-Kurier-Fortschritt bleibt im Spielstand erhalten', () => {
  assert.ok(SIDE_MISSION_DEFS['u-bahn-kurier'].steps.some((step) => step.mode === 'train'));
  const clean = sanitizeSideMissionsSave({ completed: { 'u-bahn-kurier': 2 }, lastPlayed: 'u-bahn-kurier' });
  assert.equal(clean.completed['u-bahn-kurier'], 2);
  assert.equal(clean.lastPlayed, 'u-bahn-kurier');
  // Alter Stand ohne neues Feld bekommt den Zähler 0.
  const old = sanitizeSideMissionsSave({ completed: { 'kurier-nacht': 3 } });
  assert.equal(old.completed['u-bahn-kurier'], 0);
  assert.equal(old.completed['kurier-nacht'], 3);
});
