import assert from 'node:assert/strict';
import test from 'node:test';
import { getRoadGraph } from '../world/roadGraph';
import { LaneNavigator } from './laneNav';
import { CarSim } from './trafficSim';
import { TRAFFIC_CAR_SPECS, type TrafficEventSink } from './trafficTypes';
import {
  BUS_STOPS,
  BUS_STOP_DWELL_SEC,
  CONSTRUCTION_CYCLE_SEC,
  CONSTRUCTION_SITES,
  activeConstructionSite,
  breakdownDuration,
  breakdownReward,
  busStopPassengers,
  collisionCausesBreakdown,
  constructionAheadGap,
  constructionBlocksPoint,
  constructionSiteOrigin,
  evadeDecision,
  findBusStopAhead,
  followingGap,
  isBusKind,
  rushHourInfo,
  rushSpawnLimit,
  shouldBreakdown,
  shouldPoliceRespond,
} from './trafficLife';

test('Ausweichen: schnelle Autos lösen Ausweichen und Bremsen aus, langsame nicht', () => {
  // Langsames Auto weit weg: kein Ausweichen.
  const slow = evadeDecision({ forward: 18, lateral: 0.4, closingSpeed: 3, otherSpeed: 3 });
  assert.equal(slow.dodge, 0);
  assert.equal(slow.brake, false);
  assert.equal(slow.urgency, 0);

  // Schnelles Auto frontal vor mir: nach rechts ausweichen (positiv).
  const fast = evadeDecision({ forward: 9, lateral: 0.1, closingSpeed: 12, otherSpeed: 14 });
  assert.ok(fast.dodge > 0, `dodge ${fast.dodge}`);
  assert.ok(fast.urgency > 0);

  // Schnelles Auto kommt von rechts: nach links ausweichen.
  const right = evadeDecision({ forward: 8, lateral: 2.2, closingSpeed: 10, otherSpeed: 12 });
  assert.ok(right.dodge < 0, `dodge ${right.dodge}`);

  // Sehr nah: bremsen.
  const close = evadeDecision({ forward: 2.5, lateral: 0, closingSpeed: 16, otherSpeed: 16 });
  assert.equal(close.brake, true);

  // Zu weit weg oder seitlich vorbei: kein Ausweichen.
  assert.equal(evadeDecision({ forward: 30, lateral: 0, closingSpeed: 14, otherSpeed: 16 }).dodge, 0);
  assert.equal(evadeDecision({ forward: 6, lateral: 4.5, closingSpeed: 14, otherSpeed: 16 }).dodge, 0);
});

test('Stau: Stoßzeiten erhöhen die Dichte, senken das Tempo und verkürzen den Abstand', () => {
  const night = rushHourInfo(2.5);
  const normal = rushHourInfo(12);
  const morning = rushHourInfo(8);
  const evening = rushHourInfo(17.5);
  assert.equal(normal.rush, false);
  assert.equal(morning.rush, true);
  assert.equal(evening.rush, true);
  assert.ok(morning.densityMul > normal.densityMul + 0.15, 'morgens mehr Autos');
  assert.ok(evening.densityMul > normal.densityMul + 0.15, 'abends mehr Autos');
  assert.ok(morning.speedMul < normal.speedMul, 'morgens langsamer');
  assert.ok(evening.speedMul < normal.speedMul, 'abends langsamer');
  assert.ok(night.densityMul < normal.densityMul, 'nachts weniger Autos');
  assert.ok(rushSpawnLimit(20, morning) > 20);
  assert.ok(rushSpawnLimit(18, morning) <= 52);
  assert.ok(followingGap(true) < followingGap(false), 'in der Stoßzeit dichter auffahren');
});

test('Unfall und Panne: selten liegenbleiben, Polizei nur bei zu schnell oder gerammt', () => {
  assert.equal(shouldBreakdown(0.05, false), true);
  assert.equal(shouldBreakdown(0.8, false), false);
  assert.equal(shouldBreakdown(0.35, true), true);
  const dur = breakdownDuration(0.5);
  assert.ok(dur >= 26 && dur <= 50, `Dauer ${dur}`);
  assert.equal(breakdownDuration(0), 26);
  assert.equal(breakdownDuration(1), 50);

  // Harter Rempler kann das NPC-Auto liegenbleiben lassen, sanfter nicht.
  assert.equal(collisionCausesBreakdown(1.2, 0), false);
  assert.equal(collisionCausesBreakdown(6, 0.2), true);
  assert.equal(collisionCausesBreakdown(6, 0.99), false);

  // Polizei: zu schnell ODER gerammt (starker Aufprall).
  assert.equal(shouldPoliceRespond({ playerSpeed: 8, impact: 1.0 }), false);
  assert.equal(shouldPoliceRespond({ playerSpeed: 8, impact: 2.0 }), false);
  assert.equal(shouldPoliceRespond({ playerSpeed: 17, impact: 2.0 }), true, 'zu schnell');
  assert.equal(shouldPoliceRespond({ playerSpeed: 8, impact: 4.0 }), true, 'gerammt');
  assert.equal(shouldPoliceRespond({ playerSpeed: 25, impact: 0.2 }), false, 'nur Parkrempler');

  // Abschleppprämie: größere Autos bringen mehr, gerundet auf 5 $.
  const small = breakdownReward(1000);
  const big = breakdownReward(4000);
  assert.ok(small >= 80 && big > small && big <= 170);
  assert.equal(big % 5, 0);
});

test('Baustelle: zwei Stellen wechseln sich ab, nur eine Richtung ist gesperrt (Umleitung)', () => {
  assert.equal(CONSTRUCTION_SITES.length, 2);
  const a = activeConstructionSite(10);
  const b = activeConstructionSite(10 + 80 + 12 + 10);
  const pause = activeConstructionSite(84);
  assert.ok(a, 'Baustelle A aktiv');
  assert.ok(b, 'Baustelle B aktiv');
  assert.notEqual(a!.id, b!.id, 'Baustellen wechseln');
  assert.equal(pause, null, 'kurze Pause beim Wechsel');
  assert.equal(activeConstructionSite(CONSTRUCTION_CYCLE_SEC + 10)!.id, a!.id, 'Zyklus wiederholt sich');

  const site = CONSTRUCTION_SITES[0]!; // Kronenallee (Nord-Süd, x = 0)
  const origin = constructionSiteOrigin(site);
  // Gesperrte Fahrspur (Westseite, +z-Richtung) ist blockiert …
  assert.equal(constructionBlocksPoint(site, -2, -240), true);
  assert.equal(constructionBlocksPoint(site, -6, -240), true);
  // … die Gegenrichtung (Ostseite) bleibt frei = Umleitung.
  assert.equal(constructionBlocksPoint(site, 2, -240), false);
  assert.equal(constructionBlocksPoint(site, 6, -240), false);
  // Umleitung: Auto auf gesperrter Spur sieht die Baustelle voraus, Gegenrichtung nicht.
  const gapBlocked = constructionAheadGap(site, -2, -280, 0, 1, 2.2, 38);
  assert.ok(gapBlocked < 38 && gapBlocked > 0, `gap ${gapBlocked}`);
  const gapFree = constructionAheadGap(site, 2, -280, 0, 1, 2.2, 38);
  assert.equal(gapFree, Infinity);
  // Baustelle liegt an einer Hauptstraße, visuell auf der gesperrten Seite.
  assert.ok(origin.x < site.roadCoord + 1 || origin.z < site.roadCoord + 1);
});

test('Bushaltestelle: Busse finden die Haltestelle voraus und wechseln Fahrgäste', () => {
  assert.equal(isBusKind('bus'), true);
  assert.equal(isBusKind('midibus'), true);
  assert.equal(isBusKind('sedan'), false);
  assert.ok(BUS_STOPS.length >= 6);
  const stop = BUS_STOPS[0]!;
  // Bus 14 m vor der Haltestelle auf derselben Spur und Richtung.
  const found = findBusStopAhead(stop.x, stop.z - 14, 0, 1, -1, 0, 20);
  assert.ok(found);
  assert.equal(found!.stop.id, stop.id);
  assert.ok(found!.forward > 13 && found!.forward < 15);
  // Gegenrichtung oder zu weit weg: keine Haltestelle.
  assert.equal(findBusStopAhead(stop.x, stop.z - 14, 0, -1, 1, 0, 20), null);
  assert.equal(findBusStopAhead(stop.x, stop.z - 60, 0, 1, -1, 0, 20), null);
  // Fahrgastwechsel: nicht negativ, mindestens ein Aus-/Einsteiger über mehrere Stopps.
  let anyAlight = false;
  let anyBoard = false;
  for (let i = 0; i < BUS_STOPS.length; i += 1) {
    for (let trip = 1; trip <= 8; trip += 1) {
      const swap = busStopPassengers(i, trip);
      assert.ok(swap.alighted >= 0 && swap.alighted <= 3);
      assert.ok(swap.boarded >= 0 && swap.boarded <= 2);
      if (swap.alighted > 0) anyAlight = true;
      if (swap.boarded > 0) anyBoard = true;
    }
  }
  assert.ok(anyAlight && anyBoard, 'Fahrgäste steigen aus und ein');
  assert.ok(BUS_STOP_DWELL_SEC >= 3 && BUS_STOP_DWELL_SEC <= 6);
});

test('CarSim: Panne bleibt liegen, Fahrer steigt aus, Abschleppen bringt Geld', () => {
  const graph = getRoadGraph();
  const nav = new LaneNavigator(graph);
  const events: Array<{ alighted: number; boarded: number; stopId: string }> = [];
  const sink: TrafficEventSink = {
    carCollision: () => {},
    carDamage: () => {},
    carExplode: () => {},
    carHonk: () => {},
    pedHit: () => {},
    busStop: (_carId, stopId, _x, _z, alighted, boarded) => {
      events.push({ stopId, alighted, boarded });
    },
  };
  const sim = new CarSim(graph, nav, 99, sink);
  sim.setLimit(30, 0, 0);
  sim.setTimeOfDay(12);
  // Ein paar Autos spawnen lassen.
  const cfg = {
    maxCars: 30,
    maxPeds: 0,
    carSpawnMin: 40,
    carSpawnMax: 120,
    carDespawn: 150,
    pedSpawnMin: 20,
    pedSpawnMax: 40,
    pedDespawn: 60,
    carFarLod: 40,
    pedDrawDistance: 40,
    shadows: false,
  };
  let t = 0;
  for (let i = 0; i < 600 && sim.activeCars < 6; i += 1) {
    sim.update(0.05, t, 0, 0, cfg, null, { x: 0, z: 0 }, []);
    t += 0.05;
  }
  assert.ok(sim.activeCars > 0, 'Autos vorhanden');
  const car = sim.cars.find((c) => c.active && c.state === 'drive')!;
  assert.ok(car);
  sim.forceBreakdown(car, 30);
  assert.equal(car.state, 'broken');
  assert.equal(car.driverOut, true);
  // Ausrollen lassen: Auto bleibt liegen, Fahrer bleibt draußen.
  for (let i = 0; i < 40 && !(car.speed < 0.5); i += 1) {
    sim.update(0.05, t, car.x, car.z, cfg, null, null, []);
    t += 0.05;
  }
  assert.equal(car.state, 'broken');
  assert.ok(car.speed < 0.5, 'Auto steht');
  assert.equal(sim.hasBrokenCarNear(car.x, car.z, 7), true);
  const towed = sim.towBrokenVehicleNear(car.x, car.z, 7.5);
  assert.ok(towed, 'abgeschleppt');
  assert.ok(towed!.reward >= 80, `Prämie ${towed!.reward}`);
  assert.equal(car.active, false, 'Auto verschwindet aus dem Verkehr');
  assert.equal(sim.hasBrokenCarNear(car.x, car.z, 7), false);
});

test('CarSim: Bus hält an der Haltestelle an und lässt Fahrgäste wechseln', () => {
  const graph = getRoadGraph();
  const nav = new LaneNavigator(graph);
  const events: Array<{ stopId: string; alighted: number; boarded: number }> = [];
  const sink: TrafficEventSink = {
    carCollision: () => {},
    carDamage: () => {},
    carExplode: () => {},
    carHonk: () => {},
    pedHit: () => {},
    busStop: (_carId, stopId, _x, _z, alighted, boarded) => {
      events.push({ stopId, alighted, boarded });
    },
  };
  const sim = new CarSim(graph, nav, 7, sink);
  sim.setLimit(0, 0, 0);
  // Spur suchen, die auf die Haltestelle zuführt (Richtung +z auf der Kronenallee).
  const stop = BUS_STOPS[0]!;
  let lane = null as (typeof nav.lanes)[number] | null;
  let stopS = 0;
  for (const candidate of nav.lanes) {
    if (candidate.dir.z < 0.9 || Math.abs(candidate.dir.x) > 0.1) continue;
    const len = nav.getLaneLength(candidate);
    // Nächsten Punkt zur Haltestelle bestimmen.
    let best = Infinity;
    let bestS = 0;
    for (let s = 1; s < len - 1; s += 1) {
      const start = candidate.waypoints[0]!;
      const px = start.x + candidate.dir.x * s;
      const pz = start.z + candidate.dir.z * s;
      const d = Math.hypot(px - stop.x, pz - stop.z);
      if (d < best) {
        best = d;
        bestS = s;
      }
    }
    if (best < 1.5 && bestS > 16) {
      lane = candidate;
      stopS = bestS;
      break;
    }
  }
  assert.ok(lane, 'Spur an der Haltestelle gefunden');
  const car = sim.cars[0]!;
  car.active = true;
  car.id = 'test-bus';
  car.kind = 'bus';
  car.spec = TRAFFIC_CAR_SPECS.bus;
  car.health = car.spec.maxHealth;
  car.maxHealth = car.spec.maxHealth;
  car.lane = lane;
  car.laneS = stopS - 14;
  car.laneLen = nav.getLaneLength(lane);
  car.state = 'drive';
  car.speed = 7;
  car.speedFactor = 1;
  car.heading = Math.atan2(lane.dir.x, lane.dir.z);
  car.aiTimer = 0;
  car.busCooldown = 0;
  (sim as unknown as { activeCount: number }).activeCount = 1;
  const cfg = {
    maxCars: 0,
    maxPeds: 0,
    carSpawnMin: 200,
    carSpawnMax: 240,
    carDespawn: 400,
    pedSpawnMin: 20,
    pedSpawnMax: 40,
    pedDespawn: 60,
    carFarLod: 40,
    pedDrawDistance: 40,
    shadows: false,
  };
  let t = 0;
  let sawDwell = false;
  for (let i = 0; i < 260 && events.length === 0; i += 1) {
    sim.update(0.05, t, car.x, car.z, cfg, null, null, []);
    t += 0.05;
    if (car.busDwell > 0) sawDwell = true;
  }
  assert.equal(events.length, 1, 'ein Haltestellen-Event');
  assert.equal(events[0]!.stopId, stop.id);
  assert.ok(sawDwell || car.busDwell > 0, 'Bus hält und wartet');
  const dwell = car.busDwell;
  assert.ok(dwell > 0 && dwell <= BUS_STOP_DWELL_SEC);
});
