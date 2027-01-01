import { describe, expect, it } from 'vitest';
import {
  MP_RACE_COUNTDOWN_MS,
  MP_RACE_LAP_OPTIONS,
  MP_RACE_TRACKS,
  allMembersReady,
  currentRaceLap,
  formatRaceGap,
  formatRaceTime,
  getMpRaceTrack,
  isMpRaceRouteId,
  isRacerReady,
  normalizeMpRaceLaps,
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
