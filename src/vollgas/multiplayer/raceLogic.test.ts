import { describe, expect, it } from 'vitest';
import {
  MP_RACE_COUNTDOWN_MS,
  MP_RACE_LAP_OPTIONS,
  MP_RACE_TRACKS,
  allMembersReady,
  chooseSpectatorIds,
  countdownSecondsLeft,
  currentRaceLap,
  formatRaceGap,
  formatRaceTime,
  getMpRaceTrack,
  isMpRaceRouteId,
  isRacerReady,
  isSpectatorForRace,
  normalizeMpRaceLaps,
  parseRaceStatePayload,
  placeForFinish,
  raceGapToWinner,
  sortRaceStandings,
  type RaceTelemetry,
} from './raceLogic.ts';

function racer(partial: Partial<RaceTelemetry> & { id: string; name: string }): RaceTelemetry {
  return {
    lap: 1,
    laps: 2,
    progress: 0,
    finished: false,
    finishTimeMs: null,
    place: null,
    ...partial,
  };
}

describe('v1.33 Startbereitschaft', () => {
  it('kennt die drei vorhandenen Rennstrecken und Runden 1 bis 3', () => {
    expect(MP_RACE_TRACKS.map((t) => t.id)).toEqual(['altstadt', 'hafen', 'stadt']);
    expect(MP_RACE_TRACKS.map((t) => t.name)).toEqual(['Altstadt-Gassen', 'Hafenrunde', 'Stadtstrecke']);
    expect(MP_RACE_TRACKS.map((t) => t.defaultLaps)).toEqual([2, 3, 1]);
    expect([...MP_RACE_LAP_OPTIONS]).toEqual([1, 2, 3]);
    expect(MP_RACE_COUNTDOWN_MS).toBe(3200);
    expect(getMpRaceTrack('hafen')?.name).toBe('Hafenrunde');
    expect(isMpRaceRouteId('stadt')).toBe(true);
    expect(isMpRaceRouteId('berg')).toBe(false);
    expect(getMpRaceTrack('berg')).toBeNull();
    expect(normalizeMpRaceLaps(9)).toBe(3);
    expect(normalizeMpRaceLaps(0)).toBe(1);
    expect(normalizeMpRaceLaps('2', 3)).toBe(2);
    expect(normalizeMpRaceLaps('kaputt', 3)).toBe(3);
  });

  it('startet erst, wenn alle Fahrer im Raum bereit sind', () => {
    expect(allMembersReady(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(allMembersReady(['a', 'b'], ['a'])).toBe(false);
    expect(allMembersReady(['a', 'b'], ['a', 'b', 'alt'])).toBe(true);
    expect(allMembersReady([], [])).toBe(false);
    expect(isRacerReady(['a', 'b'], 'b')).toBe(true);
    expect(isRacerReady(['a'], 'b')).toBe(false);
  });
});

describe('v1.33 Platzierung und Runden', () => {
  it('sortiert während des Rennens nach Fortschritt und danach nach Zielzeit', () => {
    const racers = [
      racer({ id: 'd', name: 'Dana', progress: 120, lap: 1, laps: 2 }),
      racer({ id: 'b', name: 'Ben', progress: 340, lap: 2, laps: 2 }),
      racer({ id: 'a', name: 'Anna', progress: 999, lap: 2, laps: 2, finished: true, finishTimeMs: 61_000 }),
      racer({ id: 'c', name: 'Cem', progress: 999, lap: 2, laps: 2, finished: true, finishTimeMs: 58_500 }),
    ];
    const standings = sortRaceStandings(racers);
    expect(standings.map((r) => r.id)).toEqual(['c', 'a', 'b', 'd']);
    expect(standings.map((r) => r.place)).toEqual([1, 2, 3, 4]);
    expect(standings[0]!.place).toBe(1);
  });

  it('zeigt die aktuelle Runde gedeckelt und korrekt an', () => {
    expect(currentRaceLap(0, 3)).toBe(1);
    expect(currentRaceLap(1, 3)).toBe(2);
    expect(currentRaceLap(2, 3)).toBe(3);
    expect(currentRaceLap(3, 3)).toBe(3);
    expect(currentRaceLap(-2, 2)).toBe(1);
    expect(currentRaceLap(5, 1)).toBe(1);
  });
});

describe('v1.33 Ergebnis, Zeiten und Abstände', () => {
  it('formatiert Zeiten und Abstände deutsch und lesbar', () => {
    expect(formatRaceTime(12_340)).toBe('12,34 s');
    expect(formatRaceTime(62_350)).toBe('1:02,35');
    expect(formatRaceTime(0)).toBe('0,00 s');
    expect(formatRaceTime(null)).toBe('–');
    expect(formatRaceGap(0)).toBe('—');
    expect(formatRaceGap(1_230)).toBe('+1,23 s');
    expect(formatRaceGap(61_000)).toBe('+1:01,00');
    expect(raceGapToWinner(60_000, 61_230)).toBe(1_230);
    expect(raceGapToWinner(60_000, 60_000)).toBe(0);
    expect(raceGapToWinner(null, 61_000)).toBeNull();
    expect(raceGapToWinner(60_000, null)).toBeNull();
  });

  it('liefert für die Ergebnisliste Platz, Zeit und Abstand zum Sieger', () => {
    const racers = [
      racer({ id: 'a', name: 'Anna', progress: 900, laps: 1, finished: true, finishTimeMs: 72_000 }),
      racer({ id: 'b', name: 'Ben', progress: 700, laps: 1, finished: true, finishTimeMs: 70_250 }),
      racer({ id: 'c', name: 'Cem', progress: 500, laps: 1, finished: false }),
    ];
    const standings = sortRaceStandings(racers);
    const winnerTime = standings[0]!.finishTimeMs;
    expect(standings.map((r) => [r.place, r.name])).toEqual([
      [1, 'Ben'],
      [2, 'Anna'],
      [3, 'Cem'],
    ]);
    expect(formatRaceTime(standings[1]!.finishTimeMs)).toBe('1:12,00');
    expect(formatRaceGap(raceGapToWinner(winnerTime, standings[1]!.finishTimeMs))).toBe('+1,75 s');
    expect(formatRaceGap(raceGapToWinner(winnerTime, standings[2]!.finishTimeMs))).toBe('–');
  });
});

describe('v1.34 Späte Beitritte und Nachsynchronisation', () => {
  it('macht späte Beitritte zu Zuschauern und lässt sie nicht mitfahren', () => {
    expect(isSpectatorForRace(['a', 'b'], 'c', 'running')).toBe(true);
    expect(isSpectatorForRace(['a', 'b'], 'c', 'countdown')).toBe(true);
    expect(isSpectatorForRace(['a', 'b'], 'c', 'lobby')).toBe(false);
    expect(isSpectatorForRace(['a', 'b'], 'b', 'running')).toBe(false);
    expect(chooseSpectatorIds(['a', 'b'], ['a', 'b', 'c'], 'running')).toEqual(['c']);
    expect(chooseSpectatorIds(['a', 'b'], ['a', 'b', 'c'], 'lobby')).toEqual([]);
  });

  it('rechnet Countdown-Restzeit und prüft den Sync-Zustand der Spielleitung', () => {
    expect(countdownSecondsLeft(10_000, 8_500)).toBe(1.5);
    expect(countdownSecondsLeft(10_000, 12_000)).toBe(0.5);
    expect(countdownSecondsLeft(null, 5_000)).toBe(3.2);
    expect(countdownSecondsLeft(null, 5_000, 2_000)).toBe(2);
    const state = parseRaceStatePayload({
      raceId: 'r1',
      routeId: 'hafen',
      laps: 2,
      phase: 'running',
      readyIds: ['a'],
      participantIds: ['a', 'b'],
      spectatorIds: ['c'],
      countdownEndsAt: 10_000,
      countdownRemainingMs: 1_200,
      startedAt: 7_000,
      racers: [
        { id: 'a', name: 'Anna', lap: 2, laps: 99, progress: 999, finished: true, finishTimeMs: 25_000, place: 1 },
        { id: 'b', name: 'Ben', lap: 'x', progress: 120, finished: false, place: 'x' },
        { id: '', lap: 1 },
      ],
    });
    expect(state).not.toBeNull();
    expect(state!.phase).toBe('running');
    expect(state!.laps).toBe(2);
    expect(state!.participantIds).toEqual(['a', 'b']);
    expect(state!.spectatorIds).toEqual(['c']);
    expect(state!.countdownRemainingMs).toBe(1_200);
    expect(isSpectatorForRace(state!.participantIds, 'a', state!.phase)).toBe(false);
    expect(isSpectatorForRace(state!.participantIds, 'c', state!.phase)).toBe(true);
    expect(state!.racers).toHaveLength(2);
    expect(state!.racers[0]).toMatchObject({ id: 'a', lap: 2, finished: true, finishTimeMs: 25_000, place: 1 });
    expect(state!.racers[1]).toMatchObject({ id: 'b', lap: 1, progress: 120, finished: false, place: null });
    expect(parseRaceStatePayload({ raceId: '', routeId: 'stadt', phase: 'running' })).toBeNull();
    expect(parseRaceStatePayload({ raceId: 'r1', routeId: 'berg', phase: 'running' })).toBeNull();
    expect(parseRaceStatePayload(null)).toBeNull();
  });
});

describe('v1.34 Platz in der Datenbank', () => {
  it('berechnet den Platz beim Ziel und sortiert nach gespeichertem Platz', () => {
    const racers = [
      racer({ id: 'a', name: 'Anna', finished: true, finishTimeMs: 25_000, place: 1 }),
      racer({ id: 'b', name: 'Ben' }),
    ];
    expect(placeForFinish(racers, 'b', 25_400)).toBe(2);
    expect(placeForFinish(racers, 'b', 24_900)).toBe(1);
    expect(placeForFinish(racers, 'c', 26_000)).toBe(2);
    const reloaded = [
      racer({ id: 'x', name: 'X', finished: true, finishTimeMs: 20_000, place: 2 }),
      racer({ id: 'y', name: 'Y', finished: true, finishTimeMs: 21_000, place: 1 }),
    ];
    const standings = sortRaceStandings(reloaded);
    expect(standings.map((r) => r.id)).toEqual(['y', 'x']);
    expect(standings.map((r) => r.place)).toEqual([1, 2]);
  });
});
