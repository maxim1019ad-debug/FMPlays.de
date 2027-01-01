import { describe, expect, it } from 'vitest';
import {
  CHALLENGE_STORAGE_KEY,
  DAILY_CHALLENGES,
  applyCleanLanding,
  applyMissionChallenge,
  challengeProgress,
  dailyChallengeFor,
  emptyChallengeStore,
  isChallengeDone,
  normalizeChallenge,
  parseChallengeStore,
  previousDateKey,
  sameChallenge,
  serializeChallengeStore,
} from './challenges.ts';
import { getMission } from './missions.ts';

describe('Tages-Challenge', () => {
  it('wählt jeden Tag genau eine feste Challenge', () => {
    expect(CHALLENGE_STORAGE_KEY).toBe('fmplays_vollgas_challenge_v1');
    expect(new Set(DAILY_CHALLENGES.map((c) => c.id)).size).toBe(DAILY_CHALLENGES.length);
    expect(dailyChallengeFor('2027-01-01').id).toBe('schanzen-clean');
    expect(dailyChallengeFor('2027-01-02').id).toBe('passkurier-90');
    expect(dailyChallengeFor('2027-01-03').id).toBe('clean-landings-3');
    expect(dailyChallengeFor('2027-01-04').id).toBe('rennen-clean');
    expect(dailyChallengeFor('2027-01-05').id).toBe('schanzen-clean');
    expect(dailyChallengeFor('2027-01-01').id).toBe(dailyChallengeFor('2027-01-01').id);
    expect(previousDateKey('2027-03-01')).toBe('2027-02-28');
    expect(previousDateKey('2028-03-01')).toBe('2028-02-29');
  });

  it('erledigt die Passkurier-Challenge nur unter 90 Sekunden', () => {
    const today = '2027-01-02';
    const mission = getMission('kurier-pass')!;
    const slow = applyMissionChallenge(emptyChallengeStore(today), today, mission, {
      missionId: mission.id, success: true, stars: 3, timeUsed: 90,
    });
    expect(slow.completed).toBe(false);
    expect(slow.reward).toBe(0);
    expect(slow.store.lastDoneDate).toBeNull();

    const fast = applyMissionChallenge(slow.store, today, mission, {
      missionId: mission.id, success: true, stars: 3, timeUsed: 81.2,
    });
    expect(fast.completed).toBe(true);
    expect(fast.reward).toBe(700);
    expect(fast.store.lastDoneDate).toBe(today);
    expect(fast.store.streak).toBe(1);
    expect(isChallengeDone(fast.store, today)).toBe(true);

    // Kein doppeltes Bonusgeld am selben Tag.
    const again = applyMissionChallenge(fast.store, today, mission, {
      missionId: mission.id, success: true, stars: 3, timeUsed: 70,
    });
    expect(again.completed).toBe(false);
    expect(again.reward).toBe(0);
    expect(again.store).toEqual(fast.store);
  });

  it('zählt drei saubere Landungen und zahlt einmal', () => {
    const today = '2027-01-03';
    let store = emptyChallengeStore(today);
    expect(challengeProgress(dailyChallengeFor(today), store, today)).toEqual({ current: 0, target: 3 });

    const one = applyCleanLanding(store, today);
    expect(one.completed).toBe(false);
    store = one.store;
    const two = applyCleanLanding(store, today);
    expect(two.completed).toBe(false);
    expect(challengeProgress(dailyChallengeFor(today), two.store, today)).toEqual({ current: 2, target: 3 });
    const three = applyCleanLanding(two.store, today);
    expect(three.completed).toBe(true);
    expect(three.reward).toBe(500);
    expect(three.store.lastDoneDate).toBe(today);
    expect(challengeProgress(dailyChallengeFor(today), three.store, today)).toEqual({ current: 3, target: 3 });

    const four = applyCleanLanding(three.store, today);
    expect(four.completed).toBe(false);
    expect(four.reward).toBe(0);
    // An einem Tag mit anderer Challenge zählen saubere Landungen nicht.
    const otherDay = applyCleanLanding(emptyChallengeStore('2027-01-01'), '2027-01-01');
    expect(otherDay.completed).toBe(false);
    expect(otherDay.store.cleanLandings).toBe(0);
  });

  it('verlangt für das Rennen null Wandkorrekturen', () => {
    const today = '2027-01-04';
    const race = getMission('passjagd')!;
    expect(race.type).toBe('rennen');
    const touched = applyMissionChallenge(emptyChallengeStore(today), today, race, {
      missionId: race.id, success: true, stars: 3, timeUsed: 170, place: 1, wallCorrections: 1,
    });
    expect(touched.completed).toBe(false);
    const clean = applyMissionChallenge(touched.store, today, race, {
      missionId: race.id, success: true, stars: 3, timeUsed: 170, place: 1, wallCorrections: 0,
    });
    expect(clean.completed).toBe(true);
    expect(clean.reward).toBe(650);
    // Ein anderer Auftragstyp erfüllt die Rennen-Challenge nicht.
    const other = applyMissionChallenge(emptyChallengeStore(today), today, getMission('rundkurs')!, {
      missionId: 'rundkurs', success: true, stars: 3, timeUsed: 17, wallCorrections: 0,
    });
    expect(other.completed).toBe(false);
  });

  it('erledigt den Schanzensprung nur bei Erfolg', () => {
    const today = '2027-01-01';
    const mission = getMission('schanzensprung')!;
    const failed = applyMissionChallenge(emptyChallengeStore(today), today, mission, {
      missionId: mission.id, success: false, stars: 0, reason: 'Schief gelandet',
    });
    expect(failed.completed).toBe(false);
    const success = applyMissionChallenge(failed.store, today, mission, {
      missionId: mission.id, success: true, stars: 3, distance: 60.6,
    });
    expect(success.completed).toBe(true);
    expect(success.reward).toBe(450);
    expect(success.store.streak).toBe(1);
  });
});

describe('Serie der Tages-Challenge', () => {
  const schanze = getMission('schanzensprung')!;
  const kurier = getMission('kurier-pass')!;

  it('zählt an aufeinanderfolgenden Tagen hoch', () => {
    const day1 = '2027-01-01';
    const day2 = '2027-01-02';
    const first = applyMissionChallenge(emptyChallengeStore(day1), day1, schanze, { missionId: schanze.id, success: true, stars: 3 });
    expect(first.store.streak).toBe(1);
    // Am nächsten Tag ist die Serie noch intakt, bevor die Challenge erledigt ist.
    const morning = normalizeChallenge(first.store, day2);
    expect(morning.streak).toBe(1);
    expect(morning.lastDoneDate).toBe(day1);
    expect(morning.cleanLandings).toBe(0);
    const second = applyMissionChallenge(first.store, day2, kurier, { missionId: kurier.id, success: true, stars: 3, timeUsed: 80 });
    expect(second.completed).toBe(true);
    expect(second.store.streak).toBe(2);
    expect(second.store.lastDoneDate).toBe(day2);
  });

  it('reißt bei einem Tag Pause und startet dann wieder bei 1', () => {
    const day1 = '2027-01-01';
    const day2 = '2027-01-02';
    const day4 = '2027-01-04';
    const first = applyMissionChallenge(emptyChallengeStore(day1), day1, schanze, { missionId: schanze.id, success: true, stars: 3 });
    const second = applyMissionChallenge(first.store, day2, kurier, { missionId: kurier.id, success: true, stars: 3, timeUsed: 80 });
    expect(second.store.streak).toBe(2);
    // Tag 3 ist Pause: Serie reißt.
    const missed = normalizeChallenge(second.store, '2027-01-03');
    expect(missed.streak).toBe(2);
    const afterGap = normalizeChallenge(second.store, day4);
    expect(afterGap.streak).toBe(0);
    expect(afterGap.lastDoneDate).toBeNull();
    const race = getMission('passjagd')!;
    const restart = applyMissionChallenge(second.store, day4, race, { missionId: race.id, success: true, stars: 3, timeUsed: 170, place: 1, wallCorrections: 0 });
    expect(restart.completed).toBe(true);
    expect(restart.store.streak).toBe(1);
  });

  it('speichert und liest stabil, Müll fällt sicher zurück', () => {
    const today = '2027-01-03';
    const raw = serializeChallengeStore({ lastDoneDate: '2027-01-02', streak: 4, todayDate: today, cleanLandings: 2 });
    expect(parseChallengeStore(raw, today)).toEqual({ lastDoneDate: '2027-01-02', streak: 4, todayDate: today, cleanLandings: 2 });
    expect(parseChallengeStore(null, today)).toEqual(emptyChallengeStore(today));
    expect(parseChallengeStore('kein json', today)).toEqual(emptyChallengeStore(today));
    expect(parseChallengeStore('{"lastDoneDate":"2027-01-01","streak":9,"todayDate":"2027-01-02","cleanLandings":99}', today)).toEqual({
      lastDoneDate: null,
      streak: 0,
      todayDate: today,
      cleanLandings: 0,
    });
    const weird = parseChallengeStore('{"lastDoneDate":7,"streak":-4,"todayDate":[],"cleanLandings":"viel"}', today);
    expect(weird).toEqual(emptyChallengeStore(today));
    expect(sameChallenge(weird, emptyChallengeStore(today))).toBe(true);
  });
});
