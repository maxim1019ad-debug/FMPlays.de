import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HiddenPackagesState,
  PACKAGES,
  PACKAGE_COUNT,
  PACKAGE_MILESTONES,
  RACE_ROUTES,
  ROBBERY_TARGETS,
  advanceCheckpoints,
  computeStuntScore,
  countFullSpins,
  createDefaultCityLifeSave,
  milestoneForCount,
  nextEventDelay,
  pickEventKind,
  pickRaceRoute,
  robberyOutcome,
  sanitizeCityLifeSave,
  transporterAvailable,
} from './cityLifeData.ts';
import { sanitizeSave } from '../save/SaveManager.ts';

test('20 versteckte Pakete: 16 in der Stadt, 4 in Innenräumen, eindeutige IDs', () => {
  assert.equal(PACKAGE_COUNT, 20);
  assert.equal(PACKAGES.length, 20);
  assert.equal(new Set(PACKAGES.map((p) => p.id)).size, 20);
  const interior = PACKAGES.filter((p) => p.interiorId !== null);
  assert.equal(interior.length, 4);
  assert.equal(PACKAGES.filter((p) => p.interiorId === null).length, 16);
  // Koordinaten sind endlich und im Stadtgebiet bzw. lokal im Raum.
  for (const p of PACKAGES) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z), p.id);
    if (p.interiorId === null) {
      assert.ok(Math.abs(p.x) <= 800 && Math.abs(p.z) <= 800, `${p.id} außerhalb der Karte`);
    } else {
      assert.ok(Math.abs(p.x) <= 10 && Math.abs(p.z) <= 6, `${p.id} außerhalb des Raums`);
    }
  }
});

test('Paket-Fortschritt: einmalig einsammeln und Meilensteine bei 5/10/15/20', () => {
  const state = new HiddenPackagesState();
  assert.equal(state.count, 0);
  assert.equal(state.total, 20);
  const milestones: number[] = [];
  for (let i = 0; i < 20; i += 1) {
    const def = PACKAGES[i]!;
    const result = state.collect(def.id);
    assert.equal(result.ok, true);
    assert.equal(result.count, i + 1);
    if (result.milestone) milestones.push(result.milestone.count);
    // Doppelt einsammeln ist nicht möglich.
    assert.equal(state.collect(def.id).ok, false);
  }
  assert.deepEqual(milestones, [5, 10, 15, 20]);
  assert.equal(state.allCollected(), true);
  assert.equal(state.collect('gibt-es-nicht').ok, false);
  assert.equal(milestoneForCount(7), null);
  // Meilenstein-Belohnungen: Geld, Rüstung, Munition, besonderes Fahrzeug.
  assert.ok(PACKAGE_MILESTONES.every((m) => m.cash > 0));
  assert.ok(PACKAGE_MILESTONES.some((m) => m.armor > 0));
  assert.ok(PACKAGE_MILESTONES.some((m) => m.ammo));
  assert.equal(PACKAGE_MILESTONES.find((m) => m.count === 20)?.vehicle, 'falkeGP');
  // Sync aus dem Save stellt den Stand wieder her.
  const restored = new HiddenPackagesState();
  restored.syncFromSave(['pkg-01', 'pkg-02', 'unbekannt']);
  assert.equal(restored.count, 2);
  assert.equal(restored.has('pkg-01'), true);
  assert.equal(restored.has('pkg-03'), false);
});

test('Stunt-Punkte: Weite, Höhe, Drehung und saubere Landung', () => {
  const short = computeStuntScore({ distanceM: 5, maxHeightM: 1, spinDegrees: 0, airTimeSec: 0.4, cleanLanding: true });
  const long = computeStuntScore({ distanceM: 30, maxHeightM: 3, spinDegrees: 0, airTimeSec: 1.2, cleanLanding: true });
  assert.ok(long.points > short.points);
  assert.ok(long.money > short.money);
  assert.ok(long.money <= 500);
  // Volle Drehung gibt Bonus, unvollständige Drehung nicht.
  const spin = computeStuntScore({ distanceM: 20, maxHeightM: 2, spinDegrees: 360, airTimeSec: 0.9, cleanLanding: true });
  const noSpin = computeStuntScore({ distanceM: 20, maxHeightM: 2, spinDegrees: 180, airTimeSec: 0.9, cleanLanding: true });
  assert.equal(spin.spins, 1);
  assert.equal(noSpin.spins, 0);
  assert.ok(spin.points > noSpin.points);
  assert.equal(countFullSpins(0), 0);
  assert.equal(countFullSpins(320), 0);
  assert.equal(countFullSpins(335), 1);
  assert.equal(countFullSpins(-720), 2);
  // Unsaubere Landung bringt weniger Punkte, aber nie negative Werte.
  const clean = computeStuntScore({ distanceM: 20, maxHeightM: 2, spinDegrees: 0, airTimeSec: 1, cleanLanding: true });
  const rough = computeStuntScore({ distanceM: 20, maxHeightM: 2, spinDegrees: 0, airTimeSec: 1, cleanLanding: false });
  assert.ok(rough.points < clean.points);
  const broken = computeStuntScore({ distanceM: 0, maxHeightM: 0, spinDegrees: 0, airTimeSec: 0, cleanLanding: false });
  assert.equal(broken.points, 0);
  assert.equal(broken.money, 0);
  assert.equal(clean.rating, 'C');
});

test('Event-Auswahl: ab 2 Sternen illegal möglich, friedlich nur mit Glück, Transporter einmal pro Tag', () => {
  // Feste Zufallsfolge: erst hoch (friedlich unwahrscheinlich), dann niedrig.
  const high = () => 0.99;
  const low = () => 0.01;
  // Ohne Auto, ohne Fahndung, Transporter schon benutzt: mit Pech kein Event.
  assert.equal(pickEventKind({ wantedLevel: 0, inVehicle: false, transporterUsedToday: true, rng: high }), null);
  // Mit 2 Sternen ist der Ladenüberfall immer möglich.
  const robbery = pickEventKind({ wantedLevel: 2, inVehicle: false, transporterUsedToday: true, rng: high });
  assert.equal(robbery, 'storeRobbery');
  // Im Auto kommt das Straßenrennen vor.
  const withCar = pickEventKind({ wantedLevel: 0, inVehicle: true, transporterUsedToday: true, rng: low });
  assert.ok(withCar === 'streetRace' || withCar === 'storeRobbery');
  // Transporter nur, wenn heute noch nicht benutzt.
  assert.equal(transporterAvailable(0, 1), true);
  assert.equal(transporterAvailable(3, 3), false);
  assert.equal(transporterAvailable(3, 4), true);
  const kinds = new Set<string | null>();
  for (let i = 0; i < 40; i += 1) {
    kinds.add(pickEventKind({ wantedLevel: 2, inVehicle: true, transporterUsedToday: false, rng: () => (i % 10) / 10 }));
  }
  assert.ok(kinds.has('streetRace'));
  assert.ok(kinds.has('storeRobbery'));
  assert.ok(kinds.has('cashTransporter'));
  // Abstand zwischen Events liegt im Zeitfenster.
  for (let i = 0; i <= 10; i += 1) {
    const delay = nextEventDelay(() => i / 10);
    assert.ok(delay >= 90 && delay <= 150, `delay ${delay}`);
  }
});

test('Ladenüberfall: Erfolg, Flucht und Spieler-Ausfall', () => {
  assert.equal(robberyOutcome(3, 40, false), 'active');
  assert.equal(robberyOutcome(0, 40, false), 'success');
  assert.equal(robberyOutcome(2, 0, false), 'escaped');
  assert.equal(robberyOutcome(3, 40, true), 'player_down');
  assert.equal(ROBBERY_TARGETS.length, 3);
  for (const target of ROBBERY_TARGETS) {
    assert.ok(target.name.length > 3);
    assert.ok(Math.abs(target.x) <= 800 && Math.abs(target.z) <= 800);
  }
});

test('Straßenrennen: 3–4 Checkpoints, Reihenfolge und Ziel', () => {
  assert.ok(RACE_ROUTES.length >= 3);
  for (const route of RACE_ROUTES) {
    assert.ok(route.checkpoints.length >= 3 && route.checkpoints.length <= 4, route.id);
    assert.ok(route.timeLimitSec >= 45);
  }
  const route = RACE_ROUTES[0]!;
  const first = route.checkpoints[0]!;
  // Weit weg: kein Treffer.
  let progress = advanceCheckpoints(route.checkpoints, 0, first.x + 100, first.z + 100);
  assert.equal(progress.hit, false);
  assert.equal(progress.index, 0);
  // Am ersten Checkpoint: Treffer, weiter mit Index 1.
  progress = advanceCheckpoints(route.checkpoints, 0, first.x + 2, first.z - 2);
  assert.equal(progress.hit, true);
  assert.equal(progress.index, 1);
  assert.equal(progress.finished, false);
  // Am letzten Checkpoint: Ziel erreicht.
  const last = route.checkpoints[route.checkpoints.length - 1]!;
  progress = advanceCheckpoints(route.checkpoints, route.checkpoints.length - 1, last.x, last.z);
  assert.equal(progress.hit, true);
  assert.equal(progress.finished, true);
  // Route wird nach Nähe gewählt.
  const beach = RACE_ROUTES.find((r) => r.id === 'beach')!;
  assert.equal(pickRaceRoute(280, 320).id, beach.id);
});

test('Save: citylife additiv, alte Spielstände ohne citylife laden weiter', () => {
  const fresh = createDefaultCityLifeSave();
  assert.deepEqual(fresh.packages, []);
  assert.equal(fresh.stuntBestScore, 0);
  assert.equal(fresh.transporterDay, 0);
  // Altes Save ohne citylife-Feld.
  const legacy = sanitizeSave({ version: 2, player: { cash: 1234 } });
  assert.deepEqual(legacy.citylife, fresh);
  assert.equal(legacy.player.cash, 1234);
  // Ungültige Werte werden bereinigt.
  const cleaned = sanitizeCityLifeSave({
    packages: ['pkg-01', 'pkg-01', 'pkg-99', 42],
    milestones: [5, 7, 5],
    stuntBestScore: -10,
    stuntBestDistance: 'x',
    transporterDay: 3.4,
  });
  assert.deepEqual(cleaned.packages, ['pkg-01']);
  assert.deepEqual(cleaned.milestones, [5]);
  assert.equal(cleaned.stuntBestScore, 0);
  assert.equal(cleaned.stuntBestDistance, 0);
  assert.equal(cleaned.transporterDay, 3);
  const saved = sanitizeSave({ version: 2, citylife: { packages: ['pkg-01', 'pkg-02'], milestones: [5], stuntBestScore: 640, transporterDay: 2 } });
  assert.deepEqual(saved.citylife.packages, ['pkg-01', 'pkg-02']);
  assert.equal(saved.citylife.stuntBestScore, 640);
  assert.equal(saved.citylife.transporterDay, 2);
});
