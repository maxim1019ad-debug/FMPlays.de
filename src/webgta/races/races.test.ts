import assert from 'node:assert/strict';
import test from 'node:test';
import {
  RACE_TOURNAMENT_UNLOCK_NAME,
  RACE_TOURNAMENT_UNLOCK_VEHICLE,
  RACE_TRACK_DEFS,
  RACE_TRACK_ORDER,
  createDefaultRacesSave,
  formatRaceTime,
  sanitizeRacesSave,
} from './raceData.ts';
import {
  RACE_AI_COUNT,
  RACE_TOURNAMENT_POINTS,
  RACE_TOURNAMENT_PRIZES,
  applyRaceResult,
  applyTournamentRace,
  applyTournamentResult,
  buildTrackGeometry,
  computePlayerPlace,
  createRaceState,
  createTournamentState,
  difficultySpeedFactor,
  getRaceResults,
  pointsForPlace,
  racePayout,
  stepRaceClock,
  tournamentNextTrack,
  tournamentPrizeForPlace,
  updatePlayerCheckpoints,
} from './raceCore.ts';
import { VEHICLE_SPECS } from '../vehicle/vehicleData.ts';
import { GRAVEL_TRACK, OUTSKIRTS_RAMPS, TUNNEL_ROUTE_POINT } from '../outskirts/mountainPlan.ts';
import { SAVE_KEY, SaveManager, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { getCareerStats } from '../career/careerData.ts';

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

function distToPolyline(x: number, z: number, pts: readonly { x: number; z: number }[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    let t = lenSq > 0 ? ((x - a.x) * dx + (z - a.z) * dz) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));
    best = Math.min(best, Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)));
  }
  return best;
}

/* ------------------------------------------------------------------ Strecken */

test('Sechs Rennstrecken mit gültigem Verlauf, Checkpoints und Startmarkern', () => {
  assert.equal(RACE_TRACK_ORDER.length, 6);
  assert.equal(new Set(RACE_TRACK_ORDER).size, 6);
  const kinds = RACE_TRACK_ORDER.map((id) => RACE_TRACK_DEFS[id].kind);
  assert.equal(kinds.filter((k) => k === 'Stadtrunde').length, 2, 'zwei Stadtrunden');
  for (const kind of ['Bergstraße', 'Tunnel', 'Strandrunde', 'Schotterpiste'] as const) {
    assert.ok(kinds.includes(kind), `Streckenart fehlt: ${kind}`);
  }
  const seenIds = new Set<string>(['neon-strip', 'altstadt', 'bergstrasse', 'tunnel', 'strand', 'schotter']);
  for (const id of RACE_TRACK_ORDER) {
    const def = RACE_TRACK_DEFS[id];
    assert.equal(seenIds.has(id), true, `${id}: ID`);
    assert.ok(def.name.length > 3 && def.shortName.length > 2, `${id}: Name`);
    assert.ok(def.description.length > 10, `${id}: Beschreibung`);
    assert.ok(def.path.length >= 4, `${id}: Pfadpunkte`);
    const first = def.path[0]!;
    const last = def.path[def.path.length - 1]!;
    assert.ok(Math.hypot(first.x - last.x, first.z - last.z) < 0.01, `${id}: Rundkurs geschlossen`);
    assert.ok(Math.hypot(def.start.x - first.x, def.start.z - first.z) < 0.01, `${id}: Start am Pfadanfang`);
    assert.ok(Number.isFinite(def.start.heading), `${id}: Startrichtung`);
    assert.ok(VEHICLE_SPECS[def.providedVehicleId], `${id}: gestelltes Fahrzeug existiert`);
    assert.ok(def.defaultLaps >= 1 && def.defaultLaps <= def.maxLaps, `${id}: Runden`);
    assert.ok(def.baseReward >= 400, `${id}: Basisbelohnung`);
    assert.ok(def.checkpoints.length >= 4, `${id}: Checkpoints`);
    const lastCp = def.checkpoints[def.checkpoints.length - 1]!;
    assert.equal(lastCp.finish, true, `${id}: letzter Checkpoint ist Ziel`);
    assert.ok(
      Math.hypot(lastCp.x - def.start.x, lastCp.z - def.start.z) < 0.01,
      `${id}: Ziellinie am Start`,
    );
    for (const cp of def.checkpoints) {
      assert.ok(cp.radius >= 8 && cp.radius <= 20, `${id}: Checkpoint-Radius ${cp.radius}`);
      assert.ok(cp.label.length > 2, `${id}: Checkpoint-Label`);
      assert.ok(distToPolyline(cp.x, cp.z, def.path) < 1.5, `${id}: ${cp.label} liegt auf der Strecke`);
    }
    const geo = buildTrackGeometry(def);
    assert.ok(geo.length > 500, `${id}: Streckenlänge ${geo.length}`);
    for (let i = 1; i < geo.checkpointProgress.length; i += 1) {
      assert.ok(
        geo.checkpointProgress[i]! > geo.checkpointProgress[i - 1]!,
        `${id}: Checkpoints in Fahrtrichtung geordnet`,
      );
    }
  }
  // Startmarker liegen nicht aufeinander.
  for (let i = 0; i < RACE_TRACK_ORDER.length; i += 1) {
    for (let j = i + 1; j < RACE_TRACK_ORDER.length; j += 1) {
      const a = RACE_TRACK_DEFS[RACE_TRACK_ORDER[i]!].start;
      const b = RACE_TRACK_DEFS[RACE_TRACK_ORDER[j]!].start;
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 20, `${RACE_TRACK_ORDER[i]} / ${RACE_TRACK_ORDER[j]} zu nah`);
    }
  }
  // Tunnelstrecke führt mitten durch den Bergtunnel, Schotterpiste enthält die Sprungrampen.
  const tunnel = RACE_TRACK_DEFS.tunnel;
  assert.ok(distToPolyline(TUNNEL_ROUTE_POINT.x, TUNNEL_ROUTE_POINT.z, tunnel.path) < 2, 'Tunnelstrecke durch den Tunnel');
  const gravel = RACE_TRACK_DEFS.schotter;
  for (const ramp of OUTSKIRTS_RAMPS) {
    assert.ok(distToPolyline(ramp.x, ramp.z, gravel.path) < 8, `${ramp.id} liegt an der Schotterpiste`);
  }
  assert.ok(gravel.checkpoints.some((cp) => cp.label.includes('Sprung')), 'Schotterpiste hat Sprung-Checkpoints');
  assert.equal(GRAVEL_TRACK.length >= 10, true);
});

/* ------------------------------------------------------------------ Countdown + Checkpoints */

test('Countdown zählt herunter und startet das Rennen, Uhr läuft erst danach', () => {
  const state = createRaceState({ trackId: 'neon-strip', difficulty: 'normal', laps: 2, vehicleChoice: 'provided' });
  assert.equal(state.phase, 'countdown');
  assert.equal(state.competitors.length, 1 + RACE_AI_COUNT);
  assert.equal(stepRaceClock(state, 1), false);
  assert.equal(state.elapsedSec, 0);
  assert.equal(stepRaceClock(state, 1.9), false);
  assert.equal(stepRaceClock(state, 0.2), true);
  assert.equal(state.phase, 'racing');
  stepRaceClock(state, 1.5);
  assert.ok(Math.abs(state.elapsedSec - 1.5) < 1e-6);
});

test('Checkpoints zählen nur in Reihenfolge, Runden und Zwischenzeiten werden erfasst', () => {
  const def = RACE_TRACK_DEFS['neon-strip'];
  const geo = buildTrackGeometry(def);
  const state = createRaceState({ trackId: 'neon-strip', difficulty: 'normal', laps: 2, vehicleChoice: 'provided' });
  stepRaceClock(state, 3.1);

  // Falscher Checkpoint (CP2 statt CP1) zählt nicht.
  const cp1 = def.checkpoints[1]!;
  assert.equal(updatePlayerCheckpoints(state, 'neon-strip', cp1.x, cp1.z, geo), null);
  assert.equal(state.splits.length, 0);

  // Alle Checkpoints einer Runde der Reihe nach.
  for (let i = 0; i < def.checkpoints.length; i += 1) {
    const cp = def.checkpoints[i]!;
    stepRaceClock(state, 2);
    const hit = updatePlayerCheckpoints(state, 'neon-strip', cp.x, cp.z, geo);
    assert.ok(hit, `Checkpoint ${i} muss zählen`);
    assert.equal(hit!.split.label, cp.label);
    if (i === def.checkpoints.length - 1) {
      assert.equal(hit!.lapCompleted, true);
      assert.equal(hit!.finished, false, 'nach Runde 1 noch nicht im Ziel');
    }
  }
  const player = state.competitors.find((c) => c.isPlayer)!;
  assert.equal(player.lap, 1);
  assert.equal(player.nextCheckpoint, 0);
  assert.equal(player.finished, false);
  assert.equal(state.splits.length, def.checkpoints.length);

  // Zweite Runde: Ziellinie beendet das Rennen.
  for (let i = 0; i < def.checkpoints.length; i += 1) {
    const cp = def.checkpoints[i]!;
    stepRaceClock(state, 2);
    const hit = updatePlayerCheckpoints(state, 'neon-strip', cp.x, cp.z, geo);
    if (i === def.checkpoints.length - 1) {
      assert.ok(hit);
      assert.equal(hit!.finished, true);
    }
  }
  assert.equal(player.finished, true);
  assert.equal(player.lap, 2);
  assert.ok((player.finishTimeSec ?? 0) > 0);
  assert.equal(state.splits.length, def.checkpoints.length * 2);
  assert.equal(state.lastSplit?.label, def.checkpoints[def.checkpoints.length - 1]!.label);
  // Nach dem Ziel zählen keine weiteren Treffer.
  const last = def.checkpoints[def.checkpoints.length - 1]!;
  assert.equal(updatePlayerCheckpoints(state, 'neon-strip', last.x, last.z, geo), null);
});

test('Positionsberechnung: Fortschritt, Zielreihenfolge und Platz des Spielers', () => {
  const def = RACE_TRACK_DEFS.strand;
  const geo = buildTrackGeometry(def);
  const state = createRaceState({ trackId: 'strand', difficulty: 'normal', laps: 1, vehicleChoice: 'provided' });
  stepRaceClock(state, 3.1);
  const [player, ...ais] = state.competitors;
  assert.ok(player!.isPlayer);
  // Spieler am ersten Checkpoint, ein KI-Fahrer weiter, einer zurück.
  const cp0 = def.checkpoints[0]!;
  ais[0]!.progressM = geo.checkpointProgress[0]! + 80;
  ais[1]!.progressM = geo.checkpointProgress[0]! - 60;
  for (let i = 2; i < ais.length; i += 1) ais[i]!.progressM = -10;
  const place = computePlayerPlace(state, geo, cp0.x, cp0.z);
  assert.equal(place, 2, 'nur ein KI-Fahrer ist vor dem Spieler');
  assert.equal(state.playerPlace, 2);

  // Ein KI-Fahrer im Ziel schlägt alle laufenden Fahrer.
  ais[1]!.finished = true;
  ais[1]!.finishTimeSec = 42;
  const place2 = computePlayerPlace(state, geo, cp0.x, cp0.z);
  assert.equal(place2, 3);

  // Ergebnisse sind nach Platz sortiert.
  const results = getRaceResults(state, geo, cp0.x, cp0.z);
  assert.equal(results.length, 1 + RACE_AI_COUNT);
  assert.equal(results[0]!.id, 'ai-1', 'Ziel-Fahrer zuerst');
  assert.equal(results[0]!.timeSec, 42);
  assert.equal(results[1]!.name, ais[0]!.name);
  assert.equal(results[2]!.id, 'player');
  assert.deepEqual(results.map((r) => r.place), [1, 2, 3, 4, 5, 6]);
  assert.ok(results.some((r) => r.isPlayer && r.place === place2));
});

/* ------------------------------------------------------------------ Schwierigkeit, Geld, Bestzeit */

test('Drei Schwierigkeiten: faires KI-Tempo und mehr Podiumsgeld auf Schwer', () => {
  assert.ok(difficultySpeedFactor('easy') < difficultySpeedFactor('normal'));
  assert.ok(difficultySpeedFactor('normal') < difficultySpeedFactor('hard'));
  for (const id of RACE_TRACK_ORDER) {
    const easy = racePayout(id, 1, 'easy');
    const normal = racePayout(id, 1, 'normal');
    const hard = racePayout(id, 1, 'hard');
    assert.ok(easy < normal && normal < hard, `${id}: Sieg auf Schwer zahlt mehr`);
    assert.ok(racePayout(id, 2, 'normal') > 0 && racePayout(id, 2, 'normal') < normal, `${id}: Platz 2`);
    assert.ok(racePayout(id, 3, 'normal') > 0 && racePayout(id, 3, 'normal') < racePayout(id, 2, 'normal'), `${id}: Platz 3`);
    assert.equal(racePayout(id, 4, 'hard'), 0, `${id}: ab Platz 4 kein Geld`);
    assert.equal(racePayout(id, 1, 'hard') % 10, 0, `${id}: runde Beträge`);
  }
});

test('Bestzeit: nur schnellere Zeiten verbessern den Eintrag, Podium und Sieg werden gezählt', () => {
  const fresh = createDefaultRacesSave();
  assert.equal(fresh.bestTimesSec['neon-strip'], null);
  const first = applyRaceResult(fresh, 'neon-strip', 82.345, 1, 'normal');
  assert.equal(first.newBest, true);
  assert.equal(first.save.bestTimesSec['neon-strip'], 82.35);
  assert.equal(first.payout, racePayout('neon-strip', 1, 'normal'));
  assert.equal(first.save.wins['neon-strip'], 1);
  assert.equal(first.save.completed['neon-strip'], 1);
  assert.equal(first.save.podiums, 1);
  assert.equal(fresh.bestTimesSec['neon-strip'], null, 'Original bleibt unverändert');

  // Langsamere Zeit löscht die Bestzeit nicht.
  const slower = applyRaceResult(first.save, 'neon-strip', 95, 2, 'normal');
  assert.equal(slower.newBest, false);
  assert.equal(slower.save.bestTimesSec['neon-strip'], 82.35);
  assert.equal(slower.save.completed['neon-strip'], 2);
  assert.equal(slower.save.podiums, 2);
  assert.equal(slower.save.wins['neon-strip'], 1);

  // Schnellere Zeit schlägt die Bestzeit.
  const faster = applyRaceResult(slower.save, 'neon-strip', 79.1, 3, 'hard');
  assert.equal(faster.newBest, true);
  assert.equal(faster.save.bestTimesSec['neon-strip'], 79.1);
  assert.equal(faster.save.completed['neon-strip'], 3);
  assert.equal(faster.save.podiums, 3);

  // Platz 4 gibt kein Podium.
  const fourth = applyRaceResult(faster.save, 'altstadt', 99, 4, 'hard');
  assert.equal(fourth.payout, 0);
  assert.equal(fourth.save.podiums, 3);
  assert.equal(fourth.save.bestTimesSec.altstadt, 99, 'Bestzeit gilt auch ohne Podium');
});

test('Formatierung der Rennzeit', () => {
  assert.equal(formatRaceTime(null), '–');
  assert.equal(formatRaceTime(0), '0:00,00');
  assert.equal(formatRaceTime(82.345), '1:22,35');
  assert.equal(formatRaceTime(600.5), '10:00,50');
});

/* ------------------------------------------------------------------ Turnier */

test('Turnier: Punkte nach Platzierung, Zwischenstand, Reihenfolge und Preisgeld', () => {
  assert.deepEqual(RACE_TOURNAMENT_POINTS, [10, 7, 5, 3, 1, 0]);
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 7].map((p) => pointsForPlace(p)),
    [10, 7, 5, 3, 1, 0, 0],
  );
  assert.ok(tournamentPrizeForPlace(1) > tournamentPrizeForPlace(2));
  assert.ok(tournamentPrizeForPlace(2) > tournamentPrizeForPlace(3));
  assert.equal(tournamentPrizeForPlace(4), 800);
  assert.equal(tournamentPrizeForPlace(6), 200);
  assert.equal(RACE_TOURNAMENT_PRIZES.length, 6);

  let tournament = createTournamentState();
  assert.equal(tournament.trackIds.length, 6);
  assert.equal(tournamentNextTrack(tournament), 'neon-strip');

  const makeResults = (order: string[]) =>
    order.map((id, index) => ({
      place: index + 1,
      id,
      name: id === 'player' ? 'Du' : id,
      isPlayer: id === 'player',
      timeSec: 60 + index,
      finished: true,
    }));
  const ids = ['player', 'ai-0', 'ai-1', 'ai-2', 'ai-3', 'ai-4'];

  // Runde 1: Spieler gewinnt (10 Punkte).
  tournament = applyTournamentRace(tournament, tournamentNextTrack(tournament)!, makeResults(ids));
  assert.equal(tournament.currentIndex, 1);
  assert.equal(tournament.done, false);
  assert.equal(tournamentNextTrack(tournament), 'altstadt');
  assert.equal(tournament.standings[0]!.id, 'player');
  assert.equal(tournament.standings[0]!.points, 10);
  assert.equal(tournament.standings[1]!.points, 7);

  // Runde 2: Spieler wird Zweiter hinter ai-0 (7 Punkte dazu).
  tournament = applyTournamentRace(
    tournament,
    tournamentNextTrack(tournament)!,
    makeResults(['ai-0', 'player', 'ai-1', 'ai-2', 'ai-3', 'ai-4']),
  );
  const playerRow = tournament.standings.find((r) => r.isPlayer)!;
  assert.equal(playerRow.points, 17);
  assert.equal(tournament.standings.find((r) => r.id === 'ai-0')!.points, 17);
  assert.equal(tournament.standings.find((r) => r.id === 'ai-0')!.wins, 1);

  // Restliche Rennen: Spieler gewinnt alle weiteren (Endstand 57 Punkte, Platz 1).
  while (!tournament.done) {
    tournament = applyTournamentRace(tournament, tournamentNextTrack(tournament)!, makeResults(ids));
  }
  assert.equal(tournament.rounds.length, 6);
  assert.equal(tournament.currentIndex, 6);
  assert.equal(tournamentNextTrack(tournament), null);
  assert.equal(tournament.standings[0]!.isPlayer, true);
  assert.equal(tournament.standings[0]!.points, 17 + 4 * 10);

  const applied = applyTournamentResult(createDefaultRacesSave(), tournament);
  assert.equal(applied.playerPlace, 1);
  assert.equal(applied.prize, RACE_TOURNAMENT_PRIZES[0]);
  assert.equal(applied.unlockedVehicle, RACE_TOURNAMENT_UNLOCK_VEHICLE);
  assert.equal(RACE_TOURNAMENT_UNLOCK_NAME, 'Phantom X');
  assert.equal(applied.save.tournamentWins, 1);
  assert.equal(applied.save.tournamentRuns, 1);
  assert.equal(applied.save.tournamentBestPoints, 57);
  assert.equal(applied.save.unlockedVehicle, 'phantomX');

  // Auch eine schlechtere Platzierung bringt Preisgeld und die Freischaltung.
  let second = createTournamentState();
  const lastOrder = ['ai-0', 'ai-1', 'ai-2', 'ai-3', 'ai-4', 'player'];
  while (!second.done) {
    second = applyTournamentRace(second, tournamentNextTrack(second)!, makeResults(lastOrder));
  }
  const thirdApply = applyTournamentResult(createDefaultRacesSave(), second);
  assert.equal(thirdApply.playerPlace, 6);
  assert.equal(thirdApply.prize, 200);
  assert.equal(thirdApply.unlockedVehicle, 'phantomX');
  assert.equal(thirdApply.save.tournamentWins, 0);
});

/* ------------------------------------------------------------------ Spielstand */

test('Spielstand: races additiv, Bereinigung, SaveManager-Roundtrip und Statistik-Bestzeiten', () => {
  const fresh = sanitizeSave({});
  assert.equal(fresh.races.bestTimesSec['neon-strip'], null);
  assert.equal(fresh.races.completed['altstadt'], 0);

  // Alter Stand ohne races-Feld bekommt Standardwerte.
  const old = sanitizeSave({ version: 3, player: { cash: 900 } });
  assert.equal(old.races.bestTimesSec.tunnel, null);
  assert.equal(old.races.podiums, 0);
  assert.equal(old.races.unlockedVehicle, null);

  // Kaputte Werte werden bereinigt.
  const cleaned = sanitizeRacesSave({
    bestTimesSec: { 'neon-strip': -5, altstadt: 123.456, tunnel: 'x' },
    completed: { 'neon-strip': 2.7, altstadt: -3 },
    wins: { 'neon-strip': 11 },
    podiums: -4,
    tournamentBestPoints: 99.9,
    unlockedVehicle: 'phantomX',
  });
  assert.equal(cleaned.bestTimesSec['neon-strip'], null);
  assert.equal(cleaned.bestTimesSec.altstadt, 123.46);
  assert.equal(cleaned.bestTimesSec.tunnel, null);
  assert.equal(cleaned.completed['neon-strip'], 3);
  assert.equal(cleaned.completed.altstadt, 0);
  assert.equal(cleaned.wins['neon-strip'], 11);
  assert.equal(cleaned.podiums, 0);
  assert.equal(cleaned.tournamentBestPoints, 100);
  assert.equal(cleaned.unlockedVehicle, 'phantomX');

  // SaveManager: Update, Speichern, neu laden, Reset.
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false, now: () => 5000 });
  const raced = applyRaceResult(manager.state.races, 'schotter', 64.2, 1, 'hard');
  manager.updateRaces(raced.save);
  manager.save('mission');
  assert.ok(storage.getItem(SAVE_KEY)!.includes('"schotter"'));
  const reloaded = new SaveManager({ storage, browserTimer: false, now: () => 6000 });
  assert.equal(reloaded.state.races.bestTimesSec.schotter, 64.2);
  assert.equal(reloaded.state.races.wins.schotter, 1);
  assert.equal(reloaded.state.races.podiums, 1);

  // Statistik (Karriere-Seite) zeigt jede Bestzeit und die Siege.
  const stats = getCareerStats(manager.state);
  assert.equal(stats.bestRaceTimesSec.schotter, 64.2);
  assert.equal(stats.racesWon, 1);
  const labels = stats.rows.map((row) => row.label);
  for (const id of RACE_TRACK_ORDER) {
    assert.ok(labels.includes(`Bestzeit ${RACE_TRACK_DEFS[id].shortName}`), `Statistik-Zeile fehlt: ${id}`);
  }
  const schotterRow = stats.rows.find((row) => row.label === 'Bestzeit Schotter');
  assert.ok(schotterRow && schotterRow.value.includes('1:04,20'), 'Bestzeit lesbar in der Statistik');

  manager.resetGarage();
  assert.equal(manager.state.races.bestTimesSec.schotter, null);
  assert.equal(manager.state.races.podiums, 0);
});

