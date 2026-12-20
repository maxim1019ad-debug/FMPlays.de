import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTAINER_CRANES,
  CONTAINER_RAID,
  FACTORY_JOB,
  FABRIK,
  FORKLIFT_TASK,
  INDUSTRY_BOUNDS,
  INDUSTRY_JOB_IDS,
  INDUSTRY_MAP_MARKERS,
  INDUSTRY_NAME,
  INDUSTRY_U2_STATION,
  INDUSTRY_NAV_TARGETS,
  LAGER_A,
  LAGER_B,
  RAID_ESCAPE,
  ContainerRaidEngine,
  FactoryShiftEngine,
  ForkliftTaskEngine,
  applyIndustryResult,
  cranePose,
  createDefaultIndustrySave,
  guardPose,
  industryCooldownDays,
  industrySearchEntries,
  industryVisibleAt,
  isIndustryJobAvailable,
  isShiftChangeAt,
  sanitizeIndustrySave,
  shiftChangeWorkerCount,
  smokeIntensity,
  yardForkliftPose,
  type IndustrySignal,
  type IndustryTickContext,
} from './industryPlan';
import { DISTRICTS, DISTRICT_IDS, POIS, districtAt } from '../world/cityPlan';
import { TRAIN_LINES } from '../train/trainRoute';
import { defaultMapFilters, MAP_FILTER_DEFS } from '../ui/mapFilters';

const IDLE: IndustryTickContext = { x: 0, z: 0, inForklift: false, speed: 0, playerDead: false };

function run(engine: { tick: (dt: number, ctx: IndustryTickContext, out: IndustrySignal[]) => void }, dt: number, ctx: IndustryTickContext, times = 1): IndustrySignal[] {
  const out: IndustrySignal[] = [];
  for (let i = 0; i < times; i += 1) engine.tick(dt, ctx, out);
  return out;
}

test('Industriegebiet Ost: eigener Distrikt mit Grenzen 320..560 und eigener Kartenfarbe', () => {
  assert.ok(DISTRICT_IDS.includes('industrie'));
  assert.equal(DISTRICTS.industrie.name, INDUSTRY_NAME);
  assert.equal(INDUSTRY_NAME, 'Industriegebiet Ost');
  assert.deepEqual({ ...INDUSTRY_BOUNDS }, { x0: 320, z0: 320, x1: 560, z1: 560 });
  // Innen: alle 9 Blöcke.
  assert.equal(districtAt(331, 331), 'industrie');
  assert.equal(districtAt(440, 440), 'industrie');
  assert.equal(districtAt(559, 559), 'industrie');
  // Außen: Nachbarstadtteile bleiben unverändert.
  assert.equal(districtAt(319, 440), 'beach');
  assert.equal(districtAt(440, 319), 'beach');
  assert.equal(districtAt(440, 561), 'beach');
  assert.notEqual(districtAt(561, 440), 'industrie');
  assert.equal(districtAt(100, 100), 'beach');
  const fills = new Set(DISTRICT_IDS.map((id) => DISTRICTS[id].mapFill));
  assert.equal(fills.size, DISTRICT_IDS.length, 'jeder Stadtteil hat eine eigene Kartenfarbe');
  const industryPois = POIS.filter((p) => p.district === 'industrie');
  assert.ok(industryPois.length >= 8, 'POIs für Fabrik, Lager, Containerhof, Tanklager, Büro, Parkplatz, Schrott');
  assert.ok(
    industryPois.every((p) => p.id === 'u2-industrie-ost' || (p.x >= 320 && p.x < 560 && p.z >= 320 && p.z < 560)),
    'POIs liegen im Stadtteil (U2 an der Stadtteilgrenze)',
  );
});

test('U2: zusätzliche Station Industrie Ost auf dem Rundkurs', () => {
  const u2 = TRAIN_LINES.find((line) => line.id === 'U2');
  assert.ok(u2, 'U2 vorhanden');
  const station = u2.route.stations.find((s) => s.name === 'Industrie Ost');
  assert.ok(station, 'Station Industrie Ost vorhanden');
  assert.ok(Math.hypot(station.x - INDUSTRY_U2_STATION.x, station.z - INDUSTRY_U2_STATION.z) < 0.01);
  assert.equal(u2.route.stations.length, 7);
  // Station liegt am Rand des Industriegebiets, nicht mitten in einem Block.
  assert.equal(districtAt(station.x, station.z), 'beach');
  assert.ok(Math.hypot(station.x - INDUSTRY_BOUNDS.x0, station.z - INDUSTRY_BOUNDS.z0) < 20);
});

test('Karte: eigener Filterpunkt, Marker für Job und Halle, Such- und Navigationsziele', () => {
  const def = MAP_FILTER_DEFS.find((entry) => entry.id === 'industrie');
  assert.ok(def, 'Filter Industrie vorhanden');
  assert.equal(def.label, 'Industrie');
  assert.equal(def.icon, '⚙');
  assert.equal(defaultMapFilters().industrie, true);
  assert.ok(INDUSTRY_MAP_MARKERS.length >= 8);
  assert.ok(INDUSTRY_MAP_MARKERS.every((m) => m.category === 'industrie'), 'alle Marker hängen am Filter Industrie');
  assert.ok(INDUSTRY_MAP_MARKERS.some((m) => m.label.toLowerCase().includes('schichtarbeiter')), 'Marker für den Fabrik-Job');
  assert.ok(INDUSTRY_MAP_MARKERS.some((m) => m.label.startsWith('Fabrikhalle')), 'Marker für die Fabrikhalle');
  const entries = industrySearchEntries();
  assert.equal(entries.length, INDUSTRY_MAP_MARKERS.length);
  assert.ok(entries.every((e) => e.category === 'industrie'));
  assert.ok(INDUSTRY_NAV_TARGETS.some((t) => t.id === 'fabrik') && INDUSTRY_NAV_TARGETS.some((t) => t.id === 'u2'));
});

test('Performance: auf Niedrig nur in der Nähe sichtbar, sonst eigener Chunk-Radius', () => {
  assert.equal(industryVisibleAt(0, 'low'), true);
  assert.equal(industryVisibleAt(180, 'low'), true);
  assert.equal(industryVisibleAt(300, 'low'), false);
  assert.equal(industryVisibleAt(400, 'low'), false);
  assert.equal(industryVisibleAt(400, 'high'), true);
  assert.equal(industryVisibleAt(520, 'medium'), true);
  assert.equal(industryVisibleAt(700, 'high'), false);
});

test('Leben: Schichtwechsel, Rauch, Gabelstapler, Kräne und Wachen bewegen sich', () => {
  assert.equal(isShiftChangeAt(6), true);
  assert.equal(isShiftChangeAt(14), true);
  assert.equal(isShiftChangeAt(22), true);
  assert.equal(isShiftChangeAt(10), false);
  assert.ok(shiftChangeWorkerCount(6) > 0);
  assert.equal(shiftChangeWorkerCount(10), 0);
  assert.ok(smokeIntensity(8) > 0);
  const forkA = yardForkliftPose(0);
  const forkB = yardForkliftPose(12);
  assert.ok(Math.hypot(forkA.x - forkB.x, forkA.z - forkB.z) > 0.5, 'Gabelstapler fährt');
  assert.ok(CONTAINER_CRANES.length >= 1);
  assert.notEqual(cranePose(0, 0).x, cranePose(0, 8).x);
  const guardA = guardPose(0, 0);
  const guardB = guardPose(0, 5);
  assert.ok(Math.hypot(guardA.x - guardB.x, guardA.z - guardB.z) > 0.3, 'Wache läuft');
});

test('Job Schichtarbeiter: drei Stationen, Erfolg mit Schnellbonus, Zeitlimit schlägt fehl', () => {
  const engine = new FactoryShiftEngine();
  assert.equal(engine.start(), true);
  assert.equal(engine.start(), false, 'kein Doppelstart');
  const signals: IndustrySignal[] = [];
  for (const station of FACTORY_JOB.stations) {
    engine.tick(station.holdSec + 0.1, { ...IDLE, x: station.x, z: station.z }, signals);
  }
  const success = signals.find((s) => s.type === 'success');
  assert.ok(success, 'Schicht erfolgreich');
  assert.equal(success.jobId, 'fabrik-schicht');
  assert.equal(success.pay, FACTORY_JOB.pay);
  assert.equal(engine.isActive, false);

  const slow = new FactoryShiftEngine();
  slow.start();
  const timeout = run(slow, FACTORY_JOB.timeLimitSec + 1, IDLE, 1);
  assert.equal(timeout.at(-1)?.type, 'fail');

  const dead = new FactoryShiftEngine();
  dead.start();
  const deadSignals = run(dead, 0.1, { ...IDLE, playerDead: true });
  assert.equal(deadSignals.at(-1)?.type, 'fail');
});

test('Container-Überfall: Beute an drei Containern, Alarm mit Hitze, Flucht bringt Beute', () => {
  const engine = new ContainerRaidEngine();
  assert.equal(engine.start(), true);
  const signals: IndustrySignal[] = [];
  for (const spot of CONTAINER_RAID.lootSpots) {
    engine.tick(spot.holdSec + 0.1, { ...IDLE, x: spot.x, z: spot.z }, signals);
  }
  const alarm = signals.find((s) => s.type === 'alarm');
  assert.ok(alarm, 'Alarm nach der Beute');
  assert.equal(alarm!.heat, CONTAINER_RAID.heat);
  assert.equal(engine.getInfo()!.phase, 'escape');
  engine.tick(0.5, { ...IDLE, x: RAID_ESCAPE.x, z: RAID_ESCAPE.z }, signals);
  const success = signals.find((s) => s.type === 'success');
  assert.ok(success, 'Flucht erfolgreich');
  assert.equal(success!.pay, CONTAINER_RAID.loot);
  assert.equal(engine.isActive, false);
});

test('Container-Überfall: Flucht ohne Fluchtpunkt läuft ab und schlägt fehl', () => {
  const engine = new ContainerRaidEngine();
  engine.start();
  const signals: IndustrySignal[] = [];
  for (const spot of CONTAINER_RAID.lootSpots) {
    engine.tick(spot.holdSec + 0.1, { ...IDLE, x: spot.x, z: spot.z }, signals);
  }
  engine.tick(CONTAINER_RAID.escapeTimeSec + 1, IDLE, signals);
  const fail = signals.find((s) => s.type === 'fail');
  assert.ok(fail, 'Flucht fehlgeschlagen');
  assert.equal(engine.isActive, false);
});

test('Gabelstapler-Aufgabe: drei Kisten aufnehmen und abladen, nur im Gabelstapler', () => {
  const engine = new ForkliftTaskEngine();
  assert.equal(engine.start(), true);
  // Ohne Gabelstapler passiert nichts.
  const idleSignals = run(engine, 2, { ...IDLE, x: FORKLIFT_TASK.crates[0]!.x, z: FORKLIFT_TASK.crates[0]!.z });
  assert.equal(idleSignals.length, 0);
  assert.equal(engine.getInfo()!.carrying, false);
  const signals: IndustrySignal[] = [];
  for (const crate of FORKLIFT_TASK.crates) {
    engine.tick(1.2, { ...IDLE, inForklift: true, x: crate.x, z: crate.z }, signals);
    assert.equal(engine.getInfo()!.carrying, true);
    engine.tick(1.2, { ...IDLE, inForklift: true, x: FORKLIFT_TASK.drop.x, z: FORKLIFT_TASK.drop.z }, signals);
  }
  const success = signals.find((s) => s.type === 'success');
  assert.ok(success, 'Aufgabe erfolgreich');
  assert.equal(success.pay, FORKLIFT_TASK.pay);
  assert.equal(engine.isActive, false);
  const slow = new ForkliftTaskEngine();
  slow.start();
  const timeout = run(slow, FORKLIFT_TASK.timeLimitSec + 1, { ...IDLE, inForklift: true });
  assert.equal(timeout.at(-1)?.type, 'fail');
});

test('Save: Standard, Bereinigung, Ergebnis und Abklingzeit', () => {
  const fresh = createDefaultIndustrySave();
  for (const id of INDUSTRY_JOB_IDS) {
    assert.equal(fresh.jobs[id].completed, 0);
    assert.equal(isIndustryJobAvailable(id, fresh, 3), true);
  }
  const dirty = sanitizeIndustrySave({
    jobs: { 'container-raub': { completed: -5, failed: 'x', lastCompletedDay: 'nope', bestPay: -10, totalEarned: 1e99 } },
    totalCompleted: -3,
  });
  assert.equal(dirty.jobs['container-raub'].completed, 0);
  assert.equal(dirty.jobs['container-raub'].bestPay, 0);
  assert.equal(dirty.totalCompleted, 0);

  const won = applyIndustryResult(fresh, 'container-raub', { success: true, pay: CONTAINER_RAID.loot }, 4);
  assert.equal(won.jobs['container-raub'].completed, 1);
  assert.equal(won.jobs['container-raub'].bestPay, CONTAINER_RAID.loot);
  assert.equal(won.totalCompleted, 1);
  assert.equal(industryCooldownDays('container-raub', won, 4), 2);
  assert.equal(isIndustryJobAvailable('container-raub', won, 5), false);
  assert.equal(isIndustryJobAvailable('container-raub', won, 6), true);

  const failed = applyIndustryResult(won, 'fabrik-schicht', { success: false, pay: 999 }, 4);
  assert.equal(failed.jobs['fabrik-schicht'].failed, 1);
  assert.equal(failed.jobs['fabrik-schicht'].completed, 0);
  assert.equal(failed.totalFailed, 1);
  assert.equal(failed.jobs['fabrik-schicht'].totalEarned, 0);
  // Fabrik-Schicht hat keine Abklingzeit.
  assert.equal(isIndustryJobAvailable('fabrik-schicht', failed, 4), true);

  const forklift = applyIndustryResult(fresh, 'kisten-gabelstapler', { success: true, pay: FORKLIFT_TASK.pay }, 2);
  assert.equal(forklift.jobs['kisten-gabelstapler'].totalEarned, FORKLIFT_TASK.pay);
  assert.equal(isIndustryJobAvailable('kisten-gabelstapler', forklift, 2), false);
  assert.equal(isIndustryJobAvailable('kisten-gabelstapler', forklift, 3), true);
});

test('Gebäude: Fabrikhalle, zwei Lagerhallen und Marker liegen in den Grundstücken', () => {
  for (const building of [FABRIK, LAGER_A, LAGER_B]) {
    assert.ok(building.x - building.w / 2 >= 320 && building.x + building.w / 2 <= 560);
    assert.ok(building.z - building.d / 2 >= 320 && building.z + building.d / 2 <= 560);
  }
  assert.ok(FABRIK.w * FABRIK.d > LAGER_A.w * LAGER_A.d, 'Fabrikhalle ist die größte Halle');
});
