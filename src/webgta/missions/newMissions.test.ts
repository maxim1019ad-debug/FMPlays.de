import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import { SaveManager, type StorageLike } from '../save/SaveManager';
import { getRoadGraph, nodeIdAt } from '../world/roadGraph';
import { getBlockPlan, getGroundHeight, isOnRoad, roadWidthAt } from '../world/cityPlan';
import { MissionCore, type MissionSignal, type MissionSnapshot } from './MissionCore';
import { findNodeRoute } from './navigation';
import {
  HEIST_CAR_X,
  HEIST_CAR_Z,
  HEIST_GARAGE_RADIUS,
  HEIST_GARAGE_X,
  HEIST_GARAGE_Z,
  HEIST_REWARD,
  HEIST_START_HEAT,
  HEIST_TIME_LIMIT_SEC,
  MISSION_DEFS,
  MISSION_FAIL_TEXTS,
  MISSION_ORDER,
  MISSION_START_RADIUS,
  SHADOW_DEST_X,
  SHADOW_DEST_Z,
  SHADOW_FAR_GRACE_SEC,
  SHADOW_FINISH_RADIUS,
  SHADOW_HOLD_SEC,
  SHADOW_LEASH_DIST,
  SHADOW_REWARD,
  SHADOW_ROUTE_FROM_X,
  SHADOW_ROUTE_FROM_Z,
  SHADOW_TARGET_SPEED,
  SHADOW_TARGET_START_X,
  SHADOW_TARGET_START_Z,
  SHADOW_TIME_LIMIT_SEC,
  distance2D,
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

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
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

test('Schattenfahrt-Start liegt auf freier Fläche (keine Bordstein-Kollider, kein Gebäude)', () => {
  const start = MISSION_DEFS.shadow.start;
  assert.equal(start.x, -156);
  assert.equal(start.z, -236);
  assert.ok(isOnRoad(start.x, start.z), 'Start bleibt auf der Fahrbahn');
  assert.ok(getGroundHeight(start.x, start.z) >= 0, 'Start nicht im Wasser/unter Grund');
  assert.ok(Math.hypot(start.x - -160, start.z - -240) < MISSION_START_RADIUS, 'nahe an der alten Kreuzung');

  const R = 0.4;
  const hits: string[] = [];
  const bxC = Math.floor((start.x + 800) / 80);
  const bzC = Math.floor((start.z + 800) / 80);
  for (let bx = bxC - 1; bx <= bxC + 1; bx += 1) {
    for (let bz = bzC - 1; bz <= bzC + 1; bz += 1) {
      const p = getBlockPlan(bx, bz);
      const b = p.bounds;
      const lot = p.lot;
      const curbBoxes: Array<[string, number, number, number, number]> = [];
      if (lot.x0 > b.x0 + 0.05 && roadWidthAt(b.x0) > 0) curbBoxes.push(['W', b.x0, b.z0, b.x0 + 0.3, b.z1]);
      if (lot.x1 < b.x1 - 0.05 && roadWidthAt(b.x1) > 0) curbBoxes.push(['E', b.x1 - 0.3, b.z0, b.x1, b.z1]);
      if (lot.z0 > b.z0 + 0.05 && roadWidthAt(b.z0) > 0) curbBoxes.push(['N', b.x0, b.z0, b.x1, b.z0 + 0.3]);
      if (lot.z1 < b.z1 - 0.05 && roadWidthAt(b.z1) > 0) curbBoxes.push(['S', b.x0, b.z1 - 0.3, b.x1, b.z1]);
      for (const [name, x0, z0, x1, z1] of curbBoxes) {
        if (start.x + R >= x0 && start.x - R <= x1 && start.z + R >= z0 && start.z - R <= z1) {
          hits.push(`curb ${bx},${bz} ${name}`);
        }
      }
      const inLot =
        start.x > lot.x0 && start.x < lot.x1 && start.z > lot.z0 && start.z < lot.z1;
      if (inLot) hits.push(`lot ${bx},${bz}`);
    }
  }
  assert.deepEqual(hits, [], `Startpunkt trifft Kollider/Gebäudefläche: ${hits.join(', ')}`);
});

test('Schattenfahrt & Heisse Ware: Definitionen, Belohnungen und Startorte auf der Straße', () => {
  assert.ok(MISSION_ORDER.includes('shadow') && MISSION_ORDER.includes('heist'));
  const shadow = MISSION_DEFS.shadow;
  const heist = MISSION_DEFS.heist;
  assert.equal(shadow.title, 'Schattenfahrt');
  assert.equal(heist.title, 'Heisse Ware');
  assert.equal(shadow.reward, 700);
  assert.equal(heist.reward, 750);
  assert.equal(shadow.reward, SHADOW_REWARD);
  assert.equal(heist.reward, HEIST_REWARD);
  assert.equal(shadow.timeLimitSec, SHADOW_TIME_LIMIT_SEC);
  assert.equal(heist.timeLimitSec, HEIST_TIME_LIMIT_SEC);
  assert.ok(shadow.timeLimitSec >= 120 && shadow.timeLimitSec <= 150);
  assert.ok(heist.timeLimitSec >= 120 && heist.timeLimitSec <= 150);
  assert.equal(shadow.start.radius, MISSION_START_RADIUS);
  assert.equal(heist.start.radius, MISSION_START_RADIUS);
  assert.equal(shadow.checkpoints.length, 1);
  assert.equal(heist.checkpoints.length, 1);
  assert.equal(shadow.checkpoints[0]!.finish, true);
  assert.equal(heist.checkpoints[0]!.finish, true);

  // Startorte, Autos und Ziele liegen auf Fahrbahnen (nicht in Gebäuden) und sind mit dem Auto erreichbar.
  assert.ok(isOnRoad(shadow.start.x, shadow.start.z), 'Schattenfahrt-Start auf der Straße');
  assert.ok(isOnRoad(SHADOW_TARGET_START_X, SHADOW_TARGET_START_Z), 'Zielwagen-Start auf der Straße');
  assert.ok(isOnRoad(SHADOW_DEST_X, SHADOW_DEST_Z), 'Schattenfahrt-Ziel auf der Straße');
  assert.ok(isOnRoad(heist.start.x, heist.start.z), 'Heisse-Ware-Start auf der Straße');
  assert.ok(isOnRoad(HEIST_CAR_X, HEIST_CAR_Z), 'Vipera-Standort auf der Straße');
  assert.ok(isOnRoad(HEIST_GARAGE_X, HEIST_GARAGE_Z), 'Garage-Ziel auf der Straße');
  assert.equal(HEIST_GARAGE_RADIUS, 8);
  assert.equal(SHADOW_FINISH_RADIUS, 8);

  // Startmarker liegen weit auseinander (keine Doppelbelegung von E/Markern).
  for (let i = 0; i < MISSION_ORDER.length; i += 1) {
    for (let j = i + 1; j < MISSION_ORDER.length; j += 1) {
      const a = MISSION_DEFS[MISSION_ORDER[i]!].start;
      const b = MISSION_DEFS[MISSION_ORDER[j]!].start;
      const dist = distance2D(a.x, a.z, b.x, b.z);
      assert.ok(dist > 20, `${MISSION_ORDER[i]} und ${MISSION_ORDER[j]} liegen zu nah (${dist} m)`);
    }
  }

  // Schattenfahrt: Zielroute über den Straßengraph ~60–90 s bei mittlerem Tempo.
  const graph = getRoadGraph();
  const route = findNodeRoute(
    graph,
    nodeIdAt(SHADOW_ROUTE_FROM_X, SHADOW_ROUTE_FROM_Z),
    nodeIdAt(SHADOW_DEST_X, SHADOW_DEST_Z),
  );
  assert.ok(route.length >= 2, 'Route gefunden');
  let routeLen = 0;
  for (let i = 0; i < route.length - 1; i += 1) {
    const a = graph.nodeById.get(route[i]!)!;
    const b = graph.nodeById.get(route[i + 1]!)!;
    routeLen += Math.hypot(b.x - a.x, b.z - a.z);
  }
  routeLen += Math.hypot(SHADOW_TARGET_START_X - SHADOW_ROUTE_FROM_X, SHADOW_TARGET_START_Z - SHADOW_ROUTE_FROM_Z);
  const driveSec = routeLen / SHADOW_TARGET_SPEED;
  assert.ok(driveSec >= 60 && driveSec <= 95, `Fahrzeit Zielwagen ${driveSec.toFixed(1)} s`);
  assert.ok(SHADOW_TIME_LIMIT_SEC - driveSec >= 30, 'Zeitlimit hat Luft für den Spieler');

  // Heisse Ware: Strecke zum Ziel braucht bei normalem Tempo deutlich weniger als das Limit.
  const heistRoute = findNodeRoute(
    graph,
    nodeIdAt(-240, 480),
    nodeIdAt(HEIST_GARAGE_X, HEIST_GARAGE_Z),
  );
  let heistLen = Math.hypot(HEIST_CAR_X + 240, HEIST_CAR_Z - 480);
  for (let i = 0; i < heistRoute.length - 1; i += 1) {
    const a = graph.nodeById.get(heistRoute[i]!)!;
    const b = graph.nodeById.get(heistRoute[i + 1]!)!;
    heistLen += Math.hypot(b.x - a.x, b.z - a.z);
  }
  const heistDriveSec = heistLen / 14;
  assert.ok(heistDriveSec < HEIST_TIME_LIMIT_SEC * 0.6, `Heisse Ware Fahrzeit ${heistDriveSec.toFixed(1)} s`);

  // Fahndung beim Einsteigen: 1–2 Sterne.
  assert.equal(starsForHeat(HEIST_START_HEAT), 2);
  assert.equal(MISSION_FAIL_TEXTS.escaped, 'Ziel entwischt');
});

test('Schattenfahrt: Abstand halten, Ziel entwischt, Zielauto stellen', () => {
  const core = new MissionCore();
  assert.equal(core.start('shadow'), true);
  assert.equal(core.getStatus('shadow'), 'active');
  // Kein gleichzeitiger Start einer anderen Mission.
  assert.equal(core.start('heist'), false);
  assert.equal(core.start('race'), false);
  const out: MissionSignal[] = [];

  // Weit weg, aber noch innerhalb der 6-s-Toleranz → noch kein Fehlschlag.
  const farX = SHADOW_DEST_X + SHADOW_LEASH_DIST + 20;
  core.tick(2, snap({ x: farX, z: 0, targetX: SHADOW_DEST_X, targetZ: 0, targetStopped: false }), out);
  assert.equal(core.isActive, true);
  assert.ok(core.shadowFarSec > 0);
  // Wieder nah dran → Puffer baut sich ab.
  core.tick(1, snap({ x: SHADOW_DEST_X - 10, z: 0, targetX: SHADOW_DEST_X, targetZ: 0, targetStopped: false }), out);
  assert.ok(core.shadowFarSec < 2);

  // Dauerhaft > 35 m → nach 6 s „Ziel entwischt“.
  out.length = 0;
  core.tick(SHADOW_FAR_GRACE_SEC + 0.5, snap({ x: farX, z: 0, targetX: SHADOW_DEST_X, targetZ: 0, targetStopped: false }), out);
  assert.equal(core.getStatus('shadow'), 'failed');
  assert.equal(core.lastFailReason, 'escaped');
  const failed = out.find((s) => s.type === 'failed');
  assert.ok(failed && failed.type === 'failed');
  if (failed && failed.type === 'failed') assert.equal(failed.message, 'Ziel entwischt');
  assert.equal(core.activeId, null);

  // Neustart nach Fehlschlag: Zielwagen stoppt am Ziel, Spieler muss 3 s nah bleiben.
  assert.equal(core.start('shadow'), true);
  assert.equal(core.shadowFarSec, 0);
  assert.equal(core.shadowHoldSec, 0);
  const stoppedSnap = (dist: number): MissionSnapshot =>
    snap({ x: SHADOW_DEST_X + dist, z: SHADOW_DEST_Z, targetX: SHADOW_DEST_X, targetZ: SHADOW_DEST_Z, targetStopped: true });
  out.length = 0;
  core.tick(1, stoppedSnap(20), out);
  assert.equal(core.isActive, true, 'Zu weit weg vom gestoppten Auto');
  core.tick(SHADOW_HOLD_SEC - 0.5, stoppedSnap(4), out);
  assert.equal(core.isActive, true, 'Noch keine 3 s');
  core.tick(1, stoppedSnap(4), out);
  assert.equal(core.getStatus('shadow'), 'completed');
  assert.equal(core.lastReward, SHADOW_REWARD);
  const completed = out.find((s) => s.type === 'completed');
  assert.ok(completed && completed.type === 'completed');
  if (completed && completed.type === 'completed') {
    assert.equal(completed.reward, 700);
    assert.ok(completed.message.includes('Zielauto gestellt'));
  }
  // Läuft nicht weiter & Belohnung nur einmal: weitere Ticks erzeugen nichts.
  out.length = 0;
  core.tick(1, stoppedSnap(0), out);
  assert.equal(out.length, 0);
  assert.equal(core.lastReward, SHADOW_REWARD);

  // Wiederholbar und alternativ: Zielauto stoppen (HP 0 / gerammt) → sofort erfolgreich.
  assert.equal(core.start('shadow'), true);
  out.length = 0;
  core.tick(0.2, snap({ x: 0, z: 0, targetX: 50, targetZ: 0, targetStopped: true, targetDestroyed: true }), out);
  assert.equal(core.getStatus('shadow'), 'completed');
  assert.equal(core.lastReward, SHADOW_REWARD);
  const rammed = out.find((s) => s.type === 'completed');
  assert.ok(rammed && rammed.type === 'completed');
  if (rammed && rammed.type === 'completed') assert.ok(rammed.message.includes('Zielauto gestoppt'));

  // Zeitlimit schlägt fehl.
  assert.equal(core.start('shadow'), true);
  core.tick(SHADOW_TIME_LIMIT_SEC + 1, snap({ x: 0, z: 0, targetX: SHADOW_TARGET_START_X, targetZ: SHADOW_TARGET_START_Z }), out);
  assert.equal(core.getStatus('shadow'), 'failed');
  assert.equal(core.lastFailReason, 'timeout');
});

test('Heisse Ware: Einsteigen, Garage, falsches Auto, Zerstörung und Zeitlimit', () => {
  const core = new MissionCore();
  assert.equal(core.start('heist'), true);
  assert.equal(core.start('shadow'), false, 'Kein gleichzeitiger Start');
  const out: MissionSignal[] = [];

  // Am Zielort, aber nicht im Vipera RS (falsches Auto / zu Fuß) → passiert nichts.
  core.tick(0.5, snap({ x: HEIST_GARAGE_X, z: HEIST_GARAGE_Z, heistCarEntered: false }), out);
  assert.equal(core.isActive, true);
  assert.equal(out.length, 0);

  // Drin, aber noch nicht an der Garage → läuft weiter.
  core.tick(0.5, snap({ x: 0, z: 0, heistCarEntered: true }), out);
  assert.equal(core.isActive, true);

  // Garage erreicht → Fahndung endet (im System) und Mission erfüllt.
  out.length = 0;
  core.tick(0.5, snap({ x: HEIST_GARAGE_X + 5, z: HEIST_GARAGE_Z - 5, heistCarEntered: true }), out);
  assert.equal(core.getStatus('heist'), 'completed');
  assert.equal(core.lastReward, HEIST_REWARD);
  const completed = out.find((s) => s.type === 'completed');
  assert.ok(completed && completed.type === 'completed');
  if (completed && completed.type === 'completed') {
    assert.equal(completed.reward, 750);
    assert.ok(completed.message.includes('Garage'));
  }
  // Kein Nachlauf, Belohnung nur einmal.
  out.length = 0;
  core.tick(1, snap({ x: HEIST_GARAGE_X, z: HEIST_GARAGE_Z, heistCarEntered: true }), out);
  assert.equal(out.length, 0);
  assert.equal(core.lastReward, HEIST_REWARD);

  // Wiederholbar; Auto zerstört → Fehlschlag „Fahrzeug zerstört“.
  assert.equal(core.start('heist'), true);
  out.length = 0;
  core.tick(0.2, snap({ x: 0, z: 0, heistCarDestroyed: true }), out);
  assert.equal(core.getStatus('heist'), 'failed');
  assert.equal(core.lastFailReason, 'vehicle_destroyed');
  assert.equal(MISSION_FAIL_TEXTS[core.lastFailReason], 'Fahrzeug zerstört');

  // Verhaftung → Fehlschlag.
  assert.equal(core.start('heist'), true);
  out.length = 0;
  core.failActive('busted', out);
  assert.equal(core.getStatus('heist'), 'failed');
  assert.equal(core.lastFailReason, 'busted');

  // Zeitlimit → Fehlschlag.
  assert.equal(core.start('heist'), true);
  out.length = 0;
  core.tick(HEIST_TIME_LIMIT_SEC + 1, snap({ x: HEIST_CAR_X, z: HEIST_CAR_Z }), out);
  assert.equal(core.getStatus('heist'), 'failed');
  assert.equal(core.lastFailReason, 'timeout');

  // Wiederholbar nach Fehlschlag, Abbruch stellt den vorherigen Zustand (erledigt) wieder her.
  assert.equal(core.start('heist'), true);
  assert.equal(core.getStatus('heist'), 'active');
  assert.equal(core.cancelActive(), 'heist');
  assert.equal(core.getStatus('heist'), 'completed');
  assert.equal(core.isActive, false);
  // Frischer Zustand: Abbruch lässt eine offene Mission offen.
  core.reset([]);
  assert.equal(core.start('heist'), true);
  assert.equal(core.cancelActive(), 'heist');
  assert.equal(core.getStatus('heist'), 'open');
});

test('Heisse Ware: Zerstörung eines anderen Autos beendet die Mission nicht', () => {
  const core = new MissionCore();
  assert.equal(core.start('heist'), true);
  const out: MissionSignal[] = [];
  // Spieler fährt ein anderes Auto, das zerstört wird – der Vipera RS ist noch intakt.
  core.tick(0.2, snap({ heistCarEntered: false, vehicleDestroyed: true, heistCarDestroyed: false }), out);
  assert.equal(core.isActive, true, 'Heisse Ware läuft weiter, solange der Vipera RS lebt');
  assert.equal(core.getStatus('heist'), 'active');
  // Wird der Vipera RS zerstört (auch ohne besetzt zu sein), scheitert die Mission.
  out.length = 0;
  core.tick(0.2, snap({ heistCarEntered: false, vehicleDestroyed: false, heistCarDestroyed: true }), out);
  assert.equal(core.getStatus('heist'), 'failed');
  assert.equal(core.lastFailReason, 'vehicle_destroyed');
});

test('Neue Missionen: erledigt/Statistik im Spielstand, Wiederherstellung nach Neuladen', () => {
  const storage = new MemoryStorage();
  const bus = new EventBus<WebGtaEvents>();
  const manager = new SaveManager({ storage, browserTimer: false, now: () => 1000 });
  const off = manager.attachToBus(bus);

  for (const missionId of ['shadow', 'heist'] as const) {
    const def = MISSION_DEFS[missionId];
    bus.emit('onMissionUpdate', {
      missionId,
      status: 'started',
      checkpointIndex: 0,
      checkpointTotal: def.checkpoints.length,
      timeLeftSec: def.timeLimitSec,
      message: def.briefing,
    });
    assert.equal(manager.state.missions.active, missionId);
    bus.emit('onMissionUpdate', {
      missionId,
      status: 'completed',
      checkpointIndex: def.checkpoints.length,
      checkpointTotal: def.checkpoints.length,
      timeLeftSec: null,
      message: def.title,
    });
  }
  // Fehlschlag wird ebenfalls gespeichert.
  bus.emit('onMissionUpdate', {
    missionId: 'heist',
    status: 'failed',
    checkpointIndex: 0,
    checkpointTotal: 1,
    timeLeftSec: null,
    message: 'Zeit abgelaufen',
  });

  assert.deepEqual(manager.state.missions.completed, ['shadow', 'heist']);
  assert.ok(manager.state.missions.failed.includes('heist'));
  assert.equal(manager.state.missions.active, null);
  assert.equal(manager.state.stats.missionsCompleted, 2);

  // Neu laden: erledigte Missionen bleiben erledigt, Missionen sind wiederholbar.
  const reloaded = new SaveManager({ storage, browserTimer: false, now: () => 2000 });
  assert.equal(reloaded.status, 'ok');
  const core = new MissionCore();
  core.reset(reloaded.state.missions.completed);
  assert.equal(core.getStatus('shadow'), 'completed');
  assert.equal(core.getStatus('heist'), 'completed');
  assert.equal(core.getStatus('race'), 'open');
  assert.equal(core.start('shadow'), true, 'Erledigte Mission ist wiederholbar');
  assert.equal(core.cancelActive(), 'shadow');
  assert.equal(core.getStatus('shadow'), 'completed');

  // Neue Missionen erscheinen auch in der offiziellen Reihenfolge und zählen zur Statistik.
  assert.equal(reloaded.state.stats.missionsCompleted, 2);
  off();
  manager.dispose();
});
