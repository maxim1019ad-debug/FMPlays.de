import assert from 'node:assert/strict';
import test from 'node:test';
import { getRoadGraph, nodeIdAt } from '../world/roadGraph';
import { isOnRoad } from '../world/cityPlan';
import { MissionCore, type MissionSignal, type MissionSnapshot } from './MissionCore';
import { findNodeRoute } from './navigation';
import {
  DELIVERY_MAX_REWARD,
  DELIVERY_MIN_REWARD,
  ESCAPE_REWARD,
  ESCAPE_START_HEAT,
  MISSION_DEFS,
  MISSION_FAIL_TEXTS,
  MISSION_ORDER,
  MISSION_START_RADIUS,
  RACE_FIELD_SIZE,
  RACE_OPPONENT_COUNT,
  RACE_REWARDS,
  deliveryRewardForCondition,
  distance2D,
  isMissionId,
  raceRewardForPlace,
  steerToward,
  wrapAngle,
} from './types';
import { starsForHeat } from '../police/wanted';

const IDLE: MissionSnapshot = {
  x: 0,
  z: 0,
  wantedLevel: 0,
  vehicleActive: true,
  vehicleHealthFrac: 1,
  vehicleDestroyed: false,
  playerDead: false,
};

function snap(patch: Partial<MissionSnapshot>): MissionSnapshot {
  return { ...IDLE, ...patch };
}

test('fünf Missionen mit deutschen Namen, Regeln und fairer Belohnung', () => {
  assert.deepEqual([...MISSION_ORDER], ['race', 'escape', 'delivery', 'shadow', 'heist']);
  const race = MISSION_DEFS.race;
  const escape = MISSION_DEFS.escape;
  const delivery = MISSION_DEFS.delivery;
  assert.equal(race.title, 'Küstenjagd');
  assert.equal(escape.title, 'Schmutzige Fracht');
  assert.equal(delivery.title, 'Nachtkurier');
  for (const id of MISSION_ORDER) {
    const def = MISSION_DEFS[id];
    assert.ok(def.title.length > 0 && def.description.length > 0);
    assert.equal(def.start.radius, MISSION_START_RADIUS);
    assert.ok(def.timeLimitSec >= 60 && def.timeLimitSec <= 200, `${id} Zeitlimit`);
    assert.ok(def.reward >= 300 && def.reward <= 800, `${id} Belohnung`);
  }
  // Rennen: 6–8 Checkpoints, 3–5 Gegner, Strecke über mehrere Distrikte.
  assert.ok(race.checkpoints.length >= 6 && race.checkpoints.length <= 8);
  assert.ok(RACE_OPPONENT_COUNT >= 3 && RACE_OPPONENT_COUNT <= 5);
  assert.ok(RACE_FIELD_SIZE === RACE_OPPONENT_COUNT + 1);
  assert.ok(race.checkpoints[race.checkpoints.length - 1]!.finish === true);
  const xs = race.checkpoints.map((c) => c.x);
  const zs = race.checkpoints.map((c) => c.z);
  assert.ok(Math.min(...xs) < 0 && Math.max(...xs) > 0, 'Rennen führt über Ost und West');
  assert.ok(Math.min(...zs) < 0 && Math.max(...zs) > 0, 'Rennen führt über Nord und Süd');
  assert.ok(race.checkpoints.some((c) => Math.abs(c.x) === 560 || Math.abs(c.z) === 560), 'Ringautobahn');
  // Flucht: drei Sterne Start, Ziel-Tarnort.
  assert.equal(starsForHeat(ESCAPE_START_HEAT), 3);
  assert.equal(escape.checkpoints.length, 1);
  assert.equal(escape.reward, ESCAPE_REWARD);
  // Lieferung: Ziel mit Paketbedingung.
  assert.ok(delivery.checkpoints.length >= 1);
  assert.ok(deliveryRewardForCondition(100) === DELIVERY_MAX_REWARD);
  assert.ok(deliveryRewardForCondition(0) === DELIVERY_MIN_REWARD);
});

test('Hilfsfunktionen: Abstände, Winkel, Lenkung, Belohnungen', () => {
  assert.equal(distance2D(0, 0, 3, 4), 5);
  assert.ok(Math.abs(wrapAngle(3 * Math.PI) - Math.PI) < 1e-9);
  assert.ok(Math.abs(wrapAngle(-3 * Math.PI) + Math.PI) < 1e-9);
  const steer = steerToward(0, 0, 0, 1, 1);
  assert.ok(steer.steer < 0, 'Ziel rechts → negativer Lenkwinkel');
  assert.ok(Math.abs(steer.error - Math.PI / 4) < 1e-9);
  assert.equal(raceRewardForPlace(1), RACE_REWARDS[0]);
  assert.equal(raceRewardForPlace(2), 650);
  assert.equal(raceRewardForPlace(3), 500);
  // Ziel der Lieferung muss auf der Straße vor dem Hotel liegen (nicht im Gebäude).
  const deliveryCheckpoints = MISSION_DEFS.delivery.checkpoints;
  const deliveryFinish = deliveryCheckpoints[deliveryCheckpoints.length - 1]!;
  assert.equal(deliveryFinish.finish, true);
  assert.ok(isOnRoad(deliveryFinish.x, deliveryFinish.z), 'Lieferziel liegt nicht auf der Straße');
  assert.equal(raceRewardForPlace(4), 0);
  assert.equal(raceRewardForPlace(5), 0);
  assert.equal(deliveryRewardForCondition(50), 400);
  assert.equal(deliveryRewardForCondition(150), DELIVERY_MAX_REWARD);
  assert.equal(deliveryRewardForCondition(-5), DELIVERY_MIN_REWARD);
  assert.ok(isMissionId('race') && !isMissionId('unknown'));
  assert.equal(MISSION_FAIL_TEXTS.timeout, 'Zeit abgelaufen');
  assert.equal(MISSION_FAIL_TEXTS.vehicle_destroyed, 'Fahrzeug zerstört');
  assert.equal(MISSION_FAIL_TEXTS.busted, 'Verhaftet');
});

test('Zustände: offen → aktiv → geschafft, wiederholbar, Start blockiert', () => {
  const core = new MissionCore();
  assert.equal(core.getStatus('race'), 'open');
  assert.equal(core.isActive, false);
  assert.equal(core.start('race'), true);
  assert.equal(core.getStatus('race'), 'active');
  // Während einer aktiven Mission kann keine zweite starten.
  assert.equal(core.start('delivery'), false);
  assert.equal(core.activeId, 'race');

  // Alle Checkpoints der Reihe nach erreichen.
  const race = MISSION_DEFS.race;
  const out: MissionSignal[] = [];
  core.racePlace = 1;
  for (const cp of race.checkpoints) {
    out.length = 0;
    core.tick(0.5, snap({ x: cp.x, z: cp.z }), out);
  }
  assert.equal(core.getStatus('race'), 'completed');
  assert.equal(core.isActive, false);
  assert.equal(core.lastReward, 800);
  assert.ok(out.some((s) => s.type === 'completed'));

  // Wiederholbar: erneut starten.
  assert.equal(core.start('race'), true);
  assert.equal(core.getStatus('race'), 'active');
  assert.equal(core.start('delivery'), false);
});

test('Rennen: Checkpoints, Platzierung und Preisgeld', () => {
  const race = MISSION_DEFS.race;
  const finishIndex = race.checkpoints.length - 1;
  for (const [place, expected] of [
    [1, 800],
    [2, 650],
    [3, 500],
    [4, 0],
    [5, 0],
  ] as const) {
    const core = new MissionCore();
    core.start('race');
    core.racePlace = place;
    const out: MissionSignal[] = [];
    // Nacheinander alle Checkpoints abfahren.
    for (let i = 0; i < race.checkpoints.length; i += 1) {
      const cp = race.checkpoints[i]!;
      out.length = 0;
      core.tick(0.016, snap({ x: cp.x, z: cp.z }), out);
      if (i < finishIndex) {
        assert.equal(core.isActive, true);
        assert.equal(out.length, 1);
        assert.equal(out[0]!.type, 'checkpoint');
        assert.equal(core.checkpointIndex, i + 1);
        assert.equal(core.getTargetCheckpoint()?.label, race.checkpoints[i + 1]!.label);
      } else {
        assert.equal(core.isActive, false);
        assert.equal(core.getStatus('race'), 'completed');
        assert.equal(core.lastReward, expected);
        const completed = out.find((s) => s.type === 'completed');
        assert.ok(completed && completed.type === 'completed');
        if (completed && completed.type === 'completed') {
          assert.equal(completed.reward, expected);
          assert.ok(completed.message.includes(`Platz ${place}`));
        }
      }
    }
  }
});

test('Fehlschlag: Zeit abgelaufen und Fahrzeug zerstört', () => {
  const core = new MissionCore();
  core.start('race');
  const out: MissionSignal[] = [];
  core.tick(MISSION_DEFS.race.timeLimitSec + 1, snap({ x: 999, z: 999 }), out);
  assert.equal(core.getStatus('race'), 'failed');
  assert.equal(core.lastFailReason, 'timeout');
  const timeout = out[0];
  assert.ok(timeout && timeout.type === 'failed');
  if (timeout && timeout.type === 'failed') assert.equal(timeout.message, 'Zeit abgelaufen');

  // Neustart nach Fehlschlag.
  assert.equal(core.start('race'), true);
  out.length = 0;
  core.tick(0.5, snap({ x: 999, z: 999, vehicleActive: true, vehicleDestroyed: true }), out);
  assert.equal(core.getStatus('race'), 'failed');
  assert.equal(core.lastFailReason, 'vehicle_destroyed');
  assert.equal(MISSION_FAIL_TEXTS[core.lastFailReason], 'Fahrzeug zerstört');
});

test('Flucht: Tarnort erreichen und Fahndung auf 0 abkühlen', () => {
  const escape = MISSION_DEFS.escape;
  const hideout = escape.checkpoints[0]!;
  const core = new MissionCore();
  core.start('escape');
  const out: MissionSignal[] = [];

  // Weit weg: passiert nichts.
  core.tick(0.5, snap({ x: hideout.x + 80, z: hideout.z, wantedLevel: 3 }), out);
  assert.equal(core.reachedHideout, false);
  assert.equal(core.isActive, true);

  // Tarnort erreicht, aber Fahndung läuft noch → Checkpoint, nicht geschafft.
  core.tick(0.5, snap({ x: hideout.x, z: hideout.z, wantedLevel: 3 }), out);
  assert.equal(core.reachedHideout, true);
  assert.equal(core.isActive, true);
  assert.equal(out[out.length - 1]!.type, 'checkpoint');
  assert.equal(core.checkpointIndex, 1);

  // Fahndung abgeklungen → geschafft.
  out.length = 0;
  core.tick(0.5, snap({ x: hideout.x, z: hideout.z, wantedLevel: 0 }), out);
  assert.equal(core.isActive, false);
  assert.equal(core.getStatus('escape'), 'completed');
  assert.equal(core.lastReward, ESCAPE_REWARD);
  assert.equal(out[0]!.type, 'completed');
});

test('Flucht: Verhaftung und Zeitlimit schlagen fehl', () => {
  const core = new MissionCore();
  core.start('escape');
  const out: MissionSignal[] = [];
  assert.equal(core.failActive('busted', out), true);
  assert.equal(core.getStatus('escape'), 'failed');
  const sig = out[0]!;
  assert.ok(sig.type === 'failed');
  if (sig.type === 'failed') {
    assert.equal(sig.reason, 'busted');
    assert.equal(sig.message, 'Verhaftet');
  }
  // Nach Fehlschlag kein zweites Fehlschlagen.
  out.length = 0;
  assert.equal(core.failActive('busted', out), false);
  assert.equal(out.length, 0);

  // Zeitlimit.
  core.start('escape');
  core.tick(MISSION_DEFS.escape.timeLimitSec + 1, snap({ wantedLevel: 3 }), out);
  assert.equal(core.lastFailReason, 'timeout');
  assert.equal(core.getStatus('escape'), 'failed');
});

test('Lieferung: Paketzustand, Belohnung, Schaden und Fehlschläge', () => {
  const delivery = MISSION_DEFS.delivery;
  const core = new MissionCore();
  core.start('delivery');
  assert.equal(core.packageCondition, 100);
  const out: MissionSignal[] = [];

  // Crash senkt den Paketzustand.
  core.applyCrash(15);
  assert.ok(core.packageCondition < 100 && core.packageCondition > 70);
  const conditionAfterCrash = core.packageCondition;

  // Durch die Checkpoints fahren.
  for (let i = 0; i < delivery.checkpoints.length; i += 1) {
    const cp = delivery.checkpoints[i]!;
    out.length = 0;
    core.tick(0.1, snap({ x: cp.x, z: cp.z }), out);
  }
  assert.equal(core.getStatus('delivery'), 'completed');
  const expectedReward = deliveryRewardForCondition(conditionAfterCrash);
  assert.equal(core.lastReward, expectedReward);
  assert.ok(expectedReward >= DELIVERY_MIN_REWARD && expectedReward <= DELIVERY_MAX_REWARD);
  const completed = out.find((s) => s.type === 'completed');
  assert.ok(completed !== undefined);
});

test('Lieferung: Paket zerstört, Auto unter 30 % HP und Zeit abgelaufen', () => {
  const core = new MissionCore();
  const out: MissionSignal[] = [];

  core.start('delivery');
  core.applyCrash(1000);
  assert.equal(core.packageCondition, 0);
  core.tick(0.1, snap({ x: 0, z: 0 }), out);
  assert.equal(core.lastFailReason, 'package_destroyed');
  assert.equal(MISSION_FAIL_TEXTS.package_destroyed, 'Paket zerstört');

  core.start('delivery');
  out.length = 0;
  core.tick(0.1, snap({ x: 0, z: 0, vehicleHealthFrac: 0.29 }), out);
  assert.equal(core.lastFailReason, 'vehicle_damaged');
  assert.equal(core.getStatus('delivery'), 'failed');

  core.start('delivery');
  core.tick(0.1, snap({ x: 0, z: 0, vehicleHealthFrac: 0.31 }), out);
  assert.equal(core.isActive, true, '31 % Auto-HP ist noch in Ordnung');

  core.tick(MISSION_DEFS.delivery.timeLimitSec + 1, snap({ x: 0, z: 0 }), out);
  assert.equal(core.lastFailReason, 'timeout');
});

test('Nachtkurier und Rennen: zu Fuß kein Checkpoint-Fortschritt (Auto-HP-Grenze nicht umgehbar)', () => {
  const delivery = MISSION_DEFS.delivery;
  const core = new MissionCore();
  core.start('delivery');
  const out: MissionSignal[] = [];
  const finish = delivery.checkpoints[delivery.checkpoints.length - 1]!;
  core.tick(0.1, snap({ x: finish.x, z: finish.z, vehicleActive: false }), out);
  assert.equal(core.isActive, true, 'Lieferung darf zu Fuß nicht abgeschlossen werden');
  assert.equal(core.checkpointIndex, 0);
  for (const cp of delivery.checkpoints) {
    core.tick(0.1, snap({ x: cp.x, z: cp.z, vehicleActive: false }), out);
  }
  assert.equal(core.checkpointIndex, 0, 'zu Fuß zählt kein Checkpoint');
  assert.equal(core.isActive, true);
  for (const cp of delivery.checkpoints) {
    core.tick(0.1, snap({ x: cp.x, z: cp.z, vehicleActive: true }), out);
  }
  assert.equal(core.getStatus('delivery'), 'completed');

  const race = new MissionCore();
  race.start('race');
  out.length = 0;
  const raceCp = MISSION_DEFS.race.checkpoints[0]!;
  race.tick(0.1, snap({ x: raceCp.x, z: raceCp.z, vehicleActive: false }), out);
  assert.equal(race.checkpointIndex, 0, 'Rennen: Checkpoint zählt nur im Fahrzeug');
  assert.equal(race.isActive, true);
  race.tick(0.1, snap({ x: raceCp.x, z: raceCp.z, vehicleActive: true }), out);
  assert.equal(race.checkpointIndex, 1);
});

test('Timer steht nach einem Fehlschlag still und die Mission bleibt wiederholbar', () => {
  const core = new MissionCore();
  const race = MISSION_DEFS.race;
  assert.equal(core.start('race'), true);
  const out: MissionSignal[] = [];
  core.tick(10, snap({ x: 999, z: 999 }), out);
  assert.ok(core.timeLeftSec > 0);
  core.tick(race.timeLimitSec + 1, snap({ x: 999, z: 999 }), out);
  assert.equal(core.isActive, false);
  assert.equal(core.getStatus('race'), 'failed');
  assert.equal(core.timeLeftSec, 0, 'Timer steht nach dem Fehlschlag auf 0');
  core.tick(5, snap({ x: 999, z: 999 }), out);
  assert.equal(core.timeLeftSec, 0, 'Timer läuft nach dem Fehlschlag nicht weiter');
  assert.equal(core.start('race'), true);
  assert.equal(core.timeLeftSec, race.timeLimitSec, 'Neustart setzt den Timer zurück');
});

test('Spielstand stellt erledigte und offene Missionen wieder her', () => {
  const core = new MissionCore();
  core.reset(['race', 'escape', 'unbekannt']);
  assert.equal(core.getStatus('race'), 'completed');
  assert.equal(core.getStatus('escape'), 'completed');
  assert.equal(core.getStatus('delivery'), 'open');
  assert.deepEqual(core.getCompletedIds(), ['race', 'escape']);
  assert.equal(core.isActive, false);

  // Eine erledigte Mission ist trotzdem wiederholbar.
  assert.equal(core.start('race'), true);
  assert.equal(core.getStatus('race'), 'active');
  // Abbruch stellt den vorherigen Zustand wieder her.
  assert.equal(core.cancelActive(), 'race');
  assert.equal(core.getStatus('race'), 'completed');
  assert.equal(core.isActive, false);
  // Offene Mission abbgebrochen bleibt offen.
  core.start('delivery');
  assert.equal(core.cancelActive(), 'delivery');
  assert.equal(core.getStatus('delivery'), 'open');

  // Reset mit leerer Liste → alles offen.
  core.reset([]);
  for (const id of MISSION_ORDER) assert.equal(core.getStatus(id), 'open');
});

test('Aktive Mission nach „Weiter“ wiederherstellen: Timer, Checkpoint, Paket, Tarnort', () => {
  // Lieferung mit Checkpoint 1, Restzeit und Paketzustand.
  const delivery = new MissionCore();
  assert.equal(
    delivery.restoreActive('delivery', { checkpointIndex: 1, timeLeftSec: 42, packageCondition: 70 }),
    true,
  );
  assert.equal(delivery.isActive, true);
  assert.equal(delivery.getStatus('delivery'), 'active');
  assert.equal(delivery.timeLeftSec, 42);
  assert.equal(delivery.checkpointIndex, 1);
  assert.equal(delivery.packageCondition, 70);
  assert.equal(delivery.getTargetCheckpoint()?.label, 'Lagunenallee');
  const out: MissionSignal[] = [];
  delivery.tick(1, snap({ x: 0, z: 0 }), out);
  assert.equal(delivery.timeLeftSec, 41, 'Timer läuft nach Wiederherstellung weiter');

  // Fehlende Restzeit fällt auf das volle Zeitlimit zurück.
  const race = new MissionCore();
  race.restoreActive('race', { checkpointIndex: 0, timeLeftSec: 0 });
  assert.equal(race.timeLeftSec, MISSION_DEFS.race.timeLimitSec);

  // Flucht mit erreichtem Tarnort: Fahndung abklingen und abschließen.
  const escape = new MissionCore();
  escape.restoreActive('escape', { checkpointIndex: 1, timeLeftSec: 30 });
  assert.equal(escape.reachedHideout, true);
  assert.equal(escape.checkpointIndex, 1);
  out.length = 0;
  escape.tick(0.5, snap({ wantedLevel: 0 }), out);
  assert.equal(escape.getStatus('escape'), 'completed');
  assert.equal(escape.lastReward, ESCAPE_REWARD);

  // Zweite aktive Mission kann nicht gleichzeitig wiederhergestellt werden.
  const busy = new MissionCore();
  busy.start('race');
  assert.equal(busy.restoreActive('delivery', { checkpointIndex: 0 }), false);
});

test('Gegner-Route über den Straßengraph findet einen Weg', () => {
  const graph = getRoadGraph();
  const route = findNodeRoute(graph, nodeIdAt(320, 400), nodeIdAt(-320, 480));
  assert.ok(route.length >= 2);
  assert.equal(route[0], nodeIdAt(320, 400));
  assert.equal(route[route.length - 1], nodeIdAt(-320, 480));
  // Jede aufeinanderfolgende Knoten sind über eine Kante verbunden.
  for (let i = 0; i < route.length - 1; i += 1) {
    const a = graph.nodeById.get(route[i]!);
    assert.ok(a);
    const connected = a!.edgeIds.some((edgeId) => {
      const edge = graph.edgeById.get(edgeId)!;
      return (edge.from === a!.id && edge.to === route[i + 1]) || (edge.to === a!.id && edge.from === route[i + 1]);
    });
    assert.ok(connected, `Kante ${route[i]} → ${route[i + 1]}`);
  }
});
