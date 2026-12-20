import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FESTIVAL_EVENT_IDS,
  FESTIVAL_RIVALS,
  FISHING_RIVALS,
  FISHING_WINDOW_END_HOUR,
  FISHING_WINDOW_HOURS,
  FISHING_WINDOW_START_HOUR,
  RACE_CHAMPIONSHIP_PRIZES,
  RACE_CHAMPIONSHIP_ROUNDS,
  RACE_CHAMPIONSHIP_ROUNDS_COUNT,
  RACE_CHAMPIONSHIP_RIVALS,
  RACE_TROPHY_ID,
  SHOOTING_FINAL_PRIZES,
  SHOOTING_RIVALS,
  SHOOTING_ROUNDS_COUNT,
  SHOOTING_ROUND_REWARDS,
  TOURNAMENT_ORDER,
  TOURNAMENT_POINTS,
  TOURNAMENT_SEASON_DAYS,
  TOURNAMENT_VENUES,
  applyFestivalContestResult,
  applyRaceChampionshipResult,
  applyShootingRound,
  cancelTournament,
  championshipRoundAvailability,
  createDefaultTournamentsSave,
  dayInTournamentSeason,
  festivalContestPlace,
  festivalRivalTimeLeft,
  fishingRanking,
  fishingRivalBestFish,
  fishingWindowForSeason,
  gameDayForSeasonDay,
  nextChampionshipRound,
  nextFestivalForAnnual,
  pointsForTournamentPlace,
  raceChampionshipPrize,
  raceRoundOrder,
  recordFishingTournamentCatch,
  registerTournament,
  sanitizeTournamentsSave,
  seasonLabel,
  settleFishingTournament,
  shootingFinalPrize,
  shootingRivalScore,
  shootingRoundReward,
  shootingRoundScore,
  simulatedRaceAiOrder,
  tournamentSeasonOfDay,
  type TournamentsSave,
} from './tournamentData.ts';
import { RACE_TRACK_DEFS, RACE_TRACK_ORDER } from '../races/raceData.ts';
import { SAVE_KEY, SAVE_VERSION, SaveManager, createDefaultSave, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';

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

function fresh(): TournamentsSave {
  return createDefaultTournamentsSave();
}

/* ------------------------------------------------------------------ Punkte & Tabelle */

test('Punkte für Platzierungen: 10-8-6-4-2-1, danach 0', () => {
  assert.deepEqual([...TOURNAMENT_POINTS], [10, 8, 6, 4, 2, 1]);
  for (let place = 1; place <= 6; place += 1) {
    assert.equal(pointsForTournamentPlace(place), TOURNAMENT_POINTS[place - 1]);
  }
  assert.equal(pointsForTournamentPlace(0), 0);
  assert.equal(pointsForTournamentPlace(7), 0);
  assert.equal(pointsForTournamentPlace(Number.NaN), 0);
});

test('Tabelle: Punkte, Siege und Podien sortieren korrekt', () => {
  const register = registerTournament(fresh(), 'rennmeisterschaft', 0);
  assert.equal(register.ok, true);
  let save = register.save;
  // Runde 0: Spieler Platz 3 (6 Pkt)
  const r0 = applyRaceChampionshipResult(save, 0, RACE_CHAMPIONSHIP_ROUNDS[0]!.trackId, 3, 120.5);
  assert.equal(r0.ok, true);
  assert.equal(r0.points, 6);
  save = r0.save;
  const standings = r0.state.standings;
  assert.equal(standings.length, 6);
  assert.equal(standings.reduce((sum, row) => sum + row.points, 0), 10 + 8 + 6 + 4 + 2 + 1);
  const sorted = [...standings].sort((a, b) => b.points - a.points);
  assert.deepEqual(standings.map((row) => row.id), sorted.map((row) => row.id));
});

/* ------------------------------------------------------------------ Saison */

test('Saison: 20 Spieltage, Tag 1–20 = Saison 0, danach neue Saison', () => {
  assert.equal(TOURNAMENT_SEASON_DAYS, 20);
  assert.equal(tournamentSeasonOfDay(1), 0);
  assert.equal(tournamentSeasonOfDay(20), 0);
  assert.equal(tournamentSeasonOfDay(21), 1);
  assert.equal(dayInTournamentSeason(21), 1);
  assert.equal(dayInTournamentSeason(20), 20);
  assert.equal(gameDayForSeasonDay(0, 1), 1);
  assert.equal(gameDayForSeasonDay(1, 1), 21);
  assert.equal(gameDayForSeasonDay(1, 10), 30);
  assert.equal(seasonLabel(0), 'Saison 1');
  assert.equal(seasonLabel(2), 'Saison 3');
});

/* ------------------------------------------------------------------ Gegner */

test('Gegner: eigenes Können, deterministisch und unterscheidbar', () => {
  for (const list of [RACE_CHAMPIONSHIP_RIVALS, SHOOTING_RIVALS, FISHING_RIVALS, FESTIVAL_RIVALS]) {
    assert.equal(list.length, 5);
    assert.equal(new Set(list.map((r) => r.id)).size, 5);
    assert.equal(new Set(list.map((r) => r.name)).size, 5);
    assert.equal(new Set(list.map((r) => r.skill)).size, 5, 'jeder Gegner hat ein eigenes Können');
    for (const rival of list) assert.ok(rival.skill > 0.5 && rival.skill <= 1);
  }
  for (const rival of RACE_CHAMPIONSHIP_RIVALS) {
    assert.ok(rival.specId, 'Renngegner hat ein Fahrzeug');
  }
  // Gleiche Saison = gleiche Reihenfolge; Rennwertung enthält den Spieler auf seinem Platz.
  assert.deepEqual(simulatedRaceAiOrder(0, 0).map((r) => r.id), simulatedRaceAiOrder(0, 0).map((r) => r.id));
  const order = raceRoundOrder(0, 0, 2);
  assert.equal(order.length, 6);
  assert.equal(order.find((entry) => entry.isPlayer)?.place, 2);
  assert.deepEqual(order.map((entry) => entry.place), [1, 2, 3, 4, 5, 6]);
  // Schieß-Gegner: gleiche Saison/Runde = gleicher Score, Stärkere treffen im Mittel besser.
  for (const rival of SHOOTING_RIVALS) {
    assert.equal(shootingRivalScore(0, 1, rival), shootingRivalScore(0, 1, rival));
    assert.ok(shootingRivalScore(0, 1, rival) > 20);
  }
  // Angel-Gegner: schwerer Fisch bleibt in gültigem Bereich.
  for (const rival of FISHING_RIVALS) {
    const fish = fishingRivalBestFish(0, rival);
    assert.ok(fish.kg > 0.3 && fish.kg < 20);
    assert.ok(fish.cm > 10);
  }
  // Fest-Gegner: Zeitrest plausibel.
  for (const rival of FESTIVAL_RIVALS) {
    for (const id of FESTIVAL_EVENT_IDS) {
      const left = festivalRivalTimeLeft(1, id, rival);
      assert.ok(left >= 4 && left <= 48);
    }
  }
});

/* ------------------------------------------------------------------ Renn-Meisterschaft */

test('Renn-Meisterschaft: 8 Rennen über mehrere Spieltage, Punkte und Meisterpokal', () => {
  assert.equal(RACE_CHAMPIONSHIP_ROUNDS_COUNT, 8);
  assert.equal(RACE_CHAMPIONSHIP_ROUNDS.length, 8);
  const days = RACE_CHAMPIONSHIP_ROUNDS.map((round) => round.seasonDay);
  assert.equal(new Set(days).size, 8, 'jedes Rennen an einem eigenen Spieltag');
  assert.deepEqual([...days].sort((a, b) => a - b), days);
  for (let i = 1; i < days.length; i += 1) assert.ok(days[i]! > days[i - 1]!);
  for (const round of RACE_CHAMPIONSHIP_ROUNDS) {
    assert.ok(round.trackId in RACE_TRACK_DEFS, `Strecke ${round.trackId} existiert`);
    assert.ok(round.startHour >= 0 && round.startHour < 24);
  }
  for (const id of RACE_TRACK_ORDER) {
    assert.ok(RACE_CHAMPIONSHIP_ROUNDS.some((round) => round.trackId === id), `Strecke ${id} kommt vor`);
  }

  // Anmeldung kostenlos, ohne Anmeldung kein Ergebnis.
  const noReg = applyRaceChampionshipResult(fresh(), 0, RACE_CHAMPIONSHIP_ROUNDS[0]!.trackId, 1, 100);
  assert.equal(noReg.ok, false);

  let save = registerTournament(fresh(), 'rennmeisterschaft', 0).save;
  // Vor Starttag/Startzeit gesperrt, am Starttag ab 18 Uhr offen.
  const before = championshipRoundAvailability(save.racing!, 0, 1, 12);
  assert.equal(before, 'locked');
  const open = championshipRoundAvailability(save.racing!, 0, 1, 18.5);
  assert.equal(open, 'open');
  // Falsche Strecke wird nicht gebucht.
  const wrongTrack = applyRaceChampionshipResult(save, 0, 'altstadt', 1, 90);
  assert.equal(wrongTrack.ok, false);

  let last: ReturnType<typeof applyRaceChampionshipResult> | null = null;
  for (let i = 0; i < RACE_CHAMPIONSHIP_ROUNDS_COUNT; i += 1) {
    const round = nextChampionshipRound(save.racing!);
    assert.ok(round, `Runde ${i + 1} offen`);
    assert.equal(round!.index, i);
    const result = applyRaceChampionshipResult(save, 0, round!.trackId, 1, 90 + i);
    assert.equal(result.ok, true);
    assert.equal(result.points, 10);
    save = result.save;
    last = result;
  }
  assert.ok(last);
  assert.equal(last!.done, true);
  assert.equal(last!.playerPlace, 1);
  assert.equal(last!.prize, RACE_CHAMPIONSHIP_PRIZES[0]);
  assert.equal(last!.cash, 2500);
  assert.equal(last!.newTrophy, true);
  assert.ok(save.trophies.includes(RACE_TROPHY_ID));
  assert.equal(save.racing!.done, true);
  assert.equal(save.racing!.standings.find((row) => row.isPlayer)?.points, 80);
  assert.equal(save.totalEarned, 2500);
  assert.equal(nextChampionshipRound(save.racing!), null);

  // Gleiche Saison: keine erneute Anmeldung; nächste Saison: wiederholbar.
  const again = registerTournament(save, 'rennmeisterschaft', 0);
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'done');
  const nextSeason = registerTournament(save, 'rennmeisterschaft', 1);
  assert.equal(nextSeason.ok, true);
  assert.equal(nextSeason.state.season, 1);
  assert.equal(nextSeason.state.registered, true);
  assert.equal(nextSeason.state.results.length, 0);
  assert.ok(nextSeason.save.trophies.includes(RACE_TROPHY_ID), 'Pokal bleibt erhalten');
});

test('Abbruch ohne Strafe: Anmeldung wird gelöscht, kein Geldverlust, erneute Anmeldung möglich', () => {
  let save = registerTournament(fresh(), 'rennmeisterschaft', 0).save;
  save = applyRaceChampionshipResult(save, 0, RACE_CHAMPIONSHIP_ROUNDS[0]!.trackId, 2, 95).save;
  const before = save.totalEarned;
  const cancelled = cancelTournament(save, 'rennmeisterschaft', 0);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.save.totalEarned, before, 'keine Strafe');
  assert.equal(cancelled.save.racing!.registered, false);
  assert.equal(cancelled.save.racing!.results.length, 0);
  const reRegister = registerTournament(cancelled.save, 'rennmeisterschaft', 0);
  assert.equal(reRegister.ok, true);
  assert.equal(reRegister.state.results.length, 0);
  // Abbrechen ohne Anmeldung liefert sauber false.
  assert.equal(cancelTournament(fresh(), 'angelturnier', 0).ok, false);
});

/* ------------------------------------------------------------------ Schießwettbewerb */

test('Schießwettbewerb: 5 Durchgänge, kleine Prämien pro Durchgang, großer Preis am Ende', () => {
  assert.equal(SHOOTING_ROUNDS_COUNT, 5);
  const perfect = shootingRoundScore({ hits: 8, shots: 8, timeSec: 5, completed: true });
  const slower = shootingRoundScore({ hits: 8, shots: 8, timeSec: 20, completed: true });
  const missed = shootingRoundScore({ hits: 2, shots: 8, timeSec: 20, completed: false });
  assert.ok(perfect > slower && slower > missed, 'Zeit und Treffer zählen');
  assert.ok(shootingFinalPrize(1) > shootingRoundReward(1), 'großer Preis am Ende ist größer');
  assert.ok(shootingRoundReward(1) > shootingRoundReward(6) && shootingRoundReward(6) > 0);

  let save = registerTournament(fresh(), 'schiesswettbewerb', 0).save;
  let last: ReturnType<typeof applyShootingRound> | null = null;
  let roundRewards = 0;
  for (let i = 0; i < SHOOTING_ROUNDS_COUNT; i += 1) {
    const result = applyShootingRound(save, 0, { hits: 8, shots: 8, timeSec: 5, completed: true });
    assert.equal(result.ok, true);
    assert.equal(result.round, i);
    assert.ok(result.result);
    assert.ok(result.result!.reward > 0);
    roundRewards += result.result!.reward;
    save = result.save;
    last = result;
  }
  assert.ok(last);
  assert.equal(last!.done, true);
  assert.equal(last!.playerPlace, 1);
  assert.equal(last!.prize, SHOOTING_FINAL_PRIZES[0]);
  assert.equal(last!.cash, last!.result!.reward + 700);
  assert.equal(save.shooting!.results.length, 5);
  assert.equal(save.totalEarned, roundRewards + 700);
  assert.equal(save.shooting!.standings.find((row) => row.isPlayer)?.points, 50);
  // Nach 5 Durchgängen kein weiterer Durchgang in derselben Saison.
  const extra = applyShootingRound(save, 0, { hits: 8, shots: 8, timeSec: 5, completed: true });
  assert.equal(extra.ok, false);
  // Nächste Saison wiederholbar.
  const next = registerTournament(save, 'schiesswettbewerb', 1);
  assert.equal(next.ok, true);
  assert.equal(next.state.results.length, 0);
});

/* ------------------------------------------------------------------ Angel-Turnier */

test('Angel-Turnier: ein Spieltag, genau 3 Stunden Fenster, größter und schwerster Fisch gewinnt', () => {
  assert.equal(FISHING_WINDOW_HOURS, 3);
  assert.equal(FISHING_WINDOW_END_HOUR - FISHING_WINDOW_START_HOUR, 3);
  const window = fishingWindowForSeason(0);
  assert.equal(window.day, 10);
  assert.equal(window.endHour - window.startHour, 3);
  assert.deepEqual(fishingWindowForSeason(1), { day: 30, startHour: window.startHour, endHour: window.endHour });

  let save = registerTournament(fresh(), 'angelturnier', 0).save;
  const state = save.fishing!;
  // Außerhalb des Fensters zählt kein Fang.
  const beforeWindow = recordFishingTournamentCatch(save, 0, { name: 'Hecht', kg: 10, cm: 90 }, state.day, state.startHour - 1);
  assert.equal(beforeWindow.ok, false);
  const afterWindow = recordFishingTournamentCatch(save, 0, { name: 'Hecht', kg: 10, cm: 90 }, state.day, state.endHour);
  assert.equal(afterWindow.ok, false);
  const wrongDay = recordFishingTournamentCatch(save, 0, { name: 'Hecht', kg: 10, cm: 90 }, state.day + 1, state.startHour + 1);
  assert.equal(wrongDay.ok, false);

  // Im Fenster: nur der bessere Fisch bleibt als bester stehen.
  const c1 = recordFishingTournamentCatch(save, 0, { name: 'Barsch', kg: 1.2, cm: 30 }, state.day, state.startHour + 0.5);
  assert.equal(c1.ok, true);
  assert.equal(c1.improved, true);
  save = c1.save;
  const c2 = recordFishingTournamentCatch(save, 0, { name: 'Rotfeder', kg: 0.8, cm: 32 }, state.day, state.startHour + 1);
  assert.equal(c2.ok, true);
  assert.equal(c2.improved, false);
  save = c2.save;
  assert.equal(save.fishing!.bestFish!.name, 'Barsch');
  assert.equal(save.fishing!.catches, 2);
  const c3 = recordFishingTournamentCatch(save, 0, { name: 'Wels', kg: 12, cm: 110 }, state.day, state.startHour + 2);
  assert.equal(c3.ok, true);
  assert.equal(c3.improved, true);
  save = c3.save;
  assert.equal(save.fishing!.bestFish!.name, 'Wels');

  // Vor Fensterende noch keine Wertung.
  const tooEarly = settleFishingTournament(save, 0, state.day, state.startHour + 2.5);
  assert.equal(tooEarly.settled, false);
  // Nach Fensterende: Wertung gegen die anderen Angler.
  const settled = settleFishingTournament(save, 0, state.day, state.endHour);
  assert.equal(settled.settled, true);
  assert.equal(settled.playerPlace, 1);
  assert.equal(settled.prize, 500);
  assert.equal(settled.cash, 500);
  assert.equal(settled.save.fishing!.done, true);
  assert.equal(settled.save.totalEarned, 500);

  // Ohne Fang: Platz 6, keine Prämie.
  let empty = registerTournament(fresh(), 'angelturnier', 0).save;
  const emptySettled = settleFishingTournament(empty, 0, 10, 17);
  assert.equal(emptySettled.settled, true);
  assert.equal(emptySettled.playerPlace, 6);
  assert.equal(emptySettled.prize, 0);
  assert.equal(emptySettled.cash, 0);

  // Rangliste: schwererer Fisch steht weiter oben.
  const ranking = fishingRanking(0, { name: 'Wels', kg: 12, cm: 110 });
  assert.equal(ranking[0]!.isPlayer, true);
  for (let i = 1; i < ranking.length; i += 1) {
    assert.ok((ranking[i - 1]!.fish?.kg ?? 0) >= (ranking[i]!.fish?.kg ?? 0));
  }

  // Nächste Saison wiederholbar.
  const next = registerTournament(settled.save, 'angelturnier', 1);
  assert.equal(next.ok, true);
  assert.equal(next.state.day, 30);
  assert.equal(next.state.bestFish, null);
});

/* ------------------------------------------------------------------ Fest-Jahreswertung */

test('Fest-Jahreswertung: fünf Fest-Wettbewerbe mit gemeinsamen Punkten und Jahresprämie', () => {
  assert.equal(FESTIVAL_EVENT_IDS.length, 5);
  assert.equal(nextFestivalForAnnual(null, 0), 'fruehlingsfest');
  // Platzierung hängt vom Zeitrest ab: mehr Zeit übrig = besserer Platz.
  const fast = festivalContestPlace(0, 'fruehlingsfest', 45);
  const slow = festivalContestPlace(0, 'fruehlingsfest', 1);
  assert.ok(fast <= slow);

  let save = registerTournament(fresh(), 'festwertung', 0).save;
  let last: ReturnType<typeof applyFestivalContestResult> | null = null;
  for (let i = 0; i < FESTIVAL_EVENT_IDS.length; i += 1) {
    const festivalId = nextFestivalForAnnual(save.festivals, 0);
    assert.equal(festivalId, FESTIVAL_EVENT_IDS[i]);
    const result = applyFestivalContestResult(save, 0, festivalId!, 50);
    assert.equal(result.ok, true);
    assert.ok(result.points >= 1 && result.points <= 10);
    save = result.save;
    last = result;
  }
  assert.ok(last);
  assert.equal(last!.done, true);
  assert.equal(save.festivals!.results.length, 5);
  assert.equal(nextFestivalForAnnual(save.festivals, 0), null);
  // Doppeltes Fest in derselben Saison zählt nicht noch einmal.
  const duplicate = applyFestivalContestResult(save, 0, 'fruehlingsfest', 50);
  assert.equal(duplicate.ok, false);
  // Jedes Fest verteilt zusammen 31 Punkte (10+8+6+4+2+1).
  assert.equal(
    save.festivals!.standings.reduce((sum, row) => sum + row.points, 0),
    5 * TOURNAMENT_POINTS.reduce((sum, value) => sum + value, 0),
  );
  assert.equal(save.festivals!.standings.length, 6);
  assert.ok(typeof save.festivals!.playerPlace === 'number');
  // Nächste Saison wiederholbar.
  const next = registerTournament(save, 'festwertung', 1);
  assert.equal(next.ok, true);
  assert.equal(next.state.results.length, 0);
  assert.equal(nextFestivalForAnnual(next.state, 1), 'fruehlingsfest');
});

/* ------------------------------------------------------------------ Prämien (Balancing) */

test('Prämien lohnen sich, sind aber kein Geldsprinter', () => {
  for (const value of [...RACE_CHAMPIONSHIP_PRIZES, ...SHOOTING_FINAL_PRIZES, ...SHOOTING_ROUND_REWARDS]) {
    assert.ok(Number.isFinite(value) && value > 0);
  }
  assert.ok(raceChampionshipPrize(1) > raceChampionshipPrize(3));
  assert.ok(raceChampionshipPrize(1) <= 2500, 'Meisterprämie bleibt gedeckelt');
  const maxShooting = SHOOTING_ROUND_REWARDS[0]! * SHOOTING_ROUNDS_COUNT + SHOOTING_FINAL_PRIZES[0]!;
  assert.ok(maxShooting <= 1200, 'Schießen bleibt im Rahmen');
  const maxSeason = RACE_CHAMPIONSHIP_PRIZES[0]! + maxShooting + 500 + 800;
  assert.ok(maxSeason <= 6000, `Gesamtprämien einer Saison (${maxSeason} $) bleiben kein Geldsprinter`);
  assert.ok(maxSeason >= 3500, 'Prämien lohnen sich');
  assert.equal(TOURNAMENT_ORDER.length, 4);
  for (const id of TOURNAMENT_ORDER) {
    const venue = TOURNAMENT_VENUES[id];
    assert.ok(venue.title.length > 3 && venue.description.length > 10);
    assert.ok(Number.isFinite(venue.x) && Number.isFinite(venue.z));
  }
});

/* ------------------------------------------------------------------ Spielstand */

test('Spielstand: tournaments ist additiv, bereinigt und überlebt Speichern/Laden', () => {
  const defaults = createDefaultSave(1000);
  assert.ok(defaults.tournaments);
  assert.deepEqual(defaults.tournaments, createDefaultTournamentsSave());
  assert.equal(SAVE_VERSION, 3);

  // Alte Stände ohne tournaments-Feld bekommen Standardwerte.
  const old = sanitizeSave({ version: SAVE_VERSION, player: { cash: 123 } });
  assert.deepEqual(old.tournaments, createDefaultTournamentsSave());

  // Manipulierte Werte werden bereinigt.
  const dirty = sanitizeTournamentsSave({
    racing: {
      season: -5,
      registered: 'ja',
      results: [{ round: 99, place: 999, timeSec: 'x' }, { round: 0, trackId: 'altstadt', place: 2, timeSec: -4 }],
      standings: [{ id: 'player', points: -50 }, { id: 'unknown', points: 999 }],
      trophy: true,
    },
    shooting: { season: 0, registered: true, results: [{ round: 0, hits: 999, shots: -3, place: 99 }] },
    fishing: { season: 0, registered: true, day: -1, bestFish: { name: 'X', kg: -3, cm: 5 }, catches: -9 },
    festivals: { season: 0, results: [{ festivalId: 'quatsch', place: 1 }, { festivalId: 'eierlauf', place: 1 }] },
    trophies: ['falscher-pokal', RACE_TROPHY_ID, RACE_TROPHY_ID],
    totalEarned: -100,
  });
  assert.equal(dirty.racing!.season, 0);
  assert.equal(dirty.racing!.registered, false);
  assert.equal(dirty.racing!.results.length, 1);
  assert.equal(dirty.racing!.results[0]!.place, 2);
  assert.ok(dirty.racing!.results[0]!.timeSec >= 0);
  assert.equal(dirty.racing!.standings.length, 6);
  assert.ok(dirty.racing!.standings.find((row) => row.id === 'player')!.points >= 0);
  assert.equal(dirty.shooting!.results.length, 1);
  assert.ok(dirty.shooting!.results[0]!.hits <= 100);
  assert.equal(dirty.fishing!.bestFish, null);
  assert.ok(dirty.fishing!.catches >= 0);
  assert.equal(dirty.festivals!.results.length, 0, 'unbekannte Fest-IDs fliegen raus');
  assert.deepEqual(dirty.trophies, [RACE_TROPHY_ID]);
  assert.equal(dirty.totalEarned, 0);

  // SaveManager speichert Turnierstand und lädt ihn wieder.
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  const registered = registerTournament(manager.state.tournaments, 'schiesswettbewerb', 0);
  manager.updateTournaments(registered.save);
  const shot = applyShootingRound(manager.state.tournaments, 0, { hits: 8, shots: 8, timeSec: 6, completed: true });
  manager.updateTournaments(shot.save);
  manager.save('manual');
  assert.ok(storage.getItem(SAVE_KEY));
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.tournaments.shooting?.results.length, 1);
  assert.equal(reloaded.state.tournaments.shooting?.registered, true);
  assert.equal(reloaded.state.tournaments.totalEarned, shot.cash);

  // Vollständiger Champion-Stand überlebt Sanitize mit Pokal.
  let champion = registerTournament(fresh(), 'rennmeisterschaft', 0).save;
  for (const round of RACE_CHAMPIONSHIP_ROUNDS) {
    champion = applyRaceChampionshipResult(champion, 0, round.trackId, round.index === 3 ? 4 : 1, 90).save;
  }
  const clean = sanitizeTournamentsSave(champion);
  assert.equal(clean.racing!.done, true);
  assert.equal(clean.racing!.results.length, 8);
  assert.ok(clean.trophies.includes(RACE_TROPHY_ID));
});
