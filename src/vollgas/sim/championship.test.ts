import { describe, expect, it } from 'vitest';
import {
  CHAMPIONSHIP_STORAGE_KEY,
  LEAGUES,
  LEAGUE_IDS,
  applyLeagueRace,
  canStartLeagueRace,
  championshipRaceMission,
  emptyChampionshipStore,
  leagueLockText,
  leagueProgress,
  leagueStandings,
  leagueUnlocked,
  nextRaceIndex,
  parseChampionshipStore,
  pointsForPlace,
  serializeChampionshipStore,
} from './championship.ts';

describe('Meisterschaften v1.29: Ligen und Freischaltung', () => {
  it('hat vier Ligen mit je drei Rennen auf den vorhandenen Strecken', () => {
    expect(LEAGUE_IDS).toEqual(['stadt', 'hafen', 'berg', 'autobahn']);
    expect(LEAGUES.stadt.route).toBe('stadt');
    expect(LEAGUES.hafen.route).toBe('hafen');
    expect(LEAGUES.berg.route).toBe('berg');
    expect(LEAGUES.autobahn.route).toBe('autobahn');
    expect(LEAGUES.stadt.races).toHaveLength(3);
    expect(LEAGUES.hafen.races).toHaveLength(3);
    expect(LEAGUES.berg.races).toHaveLength(3);
    expect(LEAGUES.autobahn.races).toHaveLength(3);
    for (const id of LEAGUE_IDS) {
      const def = LEAGUES[id];
      expect(def.aiNames).toHaveLength(3);
      expect(def.prize).toBeGreaterThanOrEqual(8000);
      expect(def.races.map((r) => r.index)).toEqual([0, 1, 2]);
      for (const r of def.races) {
        expect(r.laps).toBeGreaterThanOrEqual(1);
        expect(r.name.length).toBeGreaterThan(2);
      }
    }
    expect([LEAGUES.stadt.prize, LEAGUES.hafen.prize, LEAGUES.berg.prize, LEAGUES.autobahn.prize]).toEqual([8000, 12000, 20000, 30000]);
    // Autobahn-Liga: eigenes Thema, eigene KI-Namen, drei Rennen.
    expect(LEAGUES.autobahn.name).toBe('Autobahn-Liga');
    expect(LEAGUES.autobahn.title).toBe('Autobahn-Meister');
    expect(LEAGUES.autobahn.trackName).toBe('Autobahnring');
    expect(LEAGUES.autobahn.races.map((r) => r.name)).toEqual(['Ostring-Sprint', 'Anschlusshatz', 'Ring-Finale']);
    const otherNames = ['stadt', 'hafen', 'berg'].flatMap((id) => [...LEAGUES[id as 'stadt' | 'hafen' | 'berg'].aiNames]);
    for (const name of LEAGUES.autobahn.aiNames) expect(otherNames).not.toContain(name);
  });

  it('schaltet die Ligen über den bestehenden Sternestand frei', () => {
    expect(LEAGUES.stadt.requiredStars).toBe(0);
    expect(LEAGUES.hafen.requiredStars).toBe(8);
    expect(LEAGUES.berg.requiredStars).toBe(24);
    expect(LEAGUES.autobahn.requiredStars).toBe(40);
    expect(leagueUnlocked('stadt', 0)).toBe(true);
    expect(leagueUnlocked('hafen', 7)).toBe(false);
    expect(leagueUnlocked('hafen', 8)).toBe(true);
    expect(leagueUnlocked('berg', 23)).toBe(false);
    expect(leagueUnlocked('berg', 24)).toBe(true);
    expect(leagueUnlocked('autobahn', 39)).toBe(false);
    expect(leagueUnlocked('autobahn', 40)).toBe(true);
    expect(leagueLockText('hafen', 0)).toBe('Ab 8 Sternen – du hast 0');
    expect(leagueLockText('hafen', 8)).toBe('');
    expect(leagueLockText('berg', 8)).toBe('Ab 24 Sternen – du hast 8');
    expect(leagueLockText('berg', 24)).toBe('');
    expect(leagueLockText('autobahn', 33)).toBe('Ab 40 Sternen – du hast 33');
    expect(leagueLockText('autobahn', 40)).toBe('');
  });

  it('vergibt Punkte nach Platzierung: 10, 7, 5, 3, danach 1', () => {
    expect([1, 2, 3, 4, 5, 8].map(pointsForPlace)).toEqual([10, 7, 5, 3, 1, 1]);
  });

  it('baut aus Liga und Rennen einen Engine-Auftrag ohne Eintrag in der Auftragsliste', () => {
    const m = championshipRaceMission('hafen', 1)!;
    expect(m.id).toBe('liga-hafen-2');
    expect(m.type).toBe('rennen');
    expect(m.raceTrack).toBe('hafen');
    expect(m.laps).toBe(LEAGUES.hafen.races[1]!.laps);
    expect(m.raceLevel).toBe('mittel');
    expect(m.reward).toBe(0);
    expect(m.championship).toEqual({ leagueId: 'hafen', raceIndex: 1 });
    expect(championshipRaceMission('stadt', 0)!.raceTrack).toBe('stadt');
    expect(championshipRaceMission('berg', 2)!.raceTrack).toBe('berg');
    const a = championshipRaceMission('autobahn', 1)!;
    expect(a.id).toBe('liga-autobahn-2');
    expect(a.raceTrack).toBe('autobahn');
    expect(a.laps).toBe(1);
    expect(a.name).toBe('Autobahn-Liga · Anschlusshatz');
    expect(a.championship).toEqual({ leagueId: 'autobahn', raceIndex: 1 });
    expect(championshipRaceMission('stadt', 3)).toBeNull();
  });
});

describe('Meisterschaften: Punktewertung, Tabelle und Titel', () => {
  it('erlaubt nur das nächste Rennen und kein Weiterkommen ohne das dritte Rennen', () => {
    let store = emptyChampionshipStore();
    expect(canStartLeagueRace(store, 'stadt', 0, 0)).toBe(true);
    expect(canStartLeagueRace(store, 'stadt', 1, 0)).toBe(false);
    expect(canStartLeagueRace(store, 'stadt', 2, 0)).toBe(false);
    expect(canStartLeagueRace(store, 'hafen', 0, 7)).toBe(false);
    expect(canStartLeagueRace(store, 'hafen', 0, 8)).toBe(true);
    const skip = applyLeagueRace(store, 'stadt', 1, { place: 1, timeUsed: 50, order: [3, 0, 1, 2] });
    expect(skip.ok).toBe(false);
    expect(skip.reason).toBe('locked');
    expect(skip.store).toEqual(store);
    expect(skip.bonus).toBe(0);
    expect(nextRaceIndex('stadt', store)).toBe(0);

    const r0 = applyLeagueRace(store, 'stadt', 0, { place: 1, timeUsed: 50, order: [3, 0, 1, 2] });
    expect(r0.ok).toBe(true);
    expect(r0.completed).toBe(false);
    expect(r0.titleAwarded).toBe(false);
    expect(r0.bonus).toBe(0);
    expect(nextRaceIndex('stadt', r0.store)).toBe(1);
    expect(canStartLeagueRace(r0.store, 'stadt', 1, 0)).toBe(true);
    expect(canStartLeagueRace(r0.store, 'stadt', 2, 0)).toBe(false);
    store = r0.store;

    const r1 = applyLeagueRace(store, 'stadt', 1, { place: 2, timeUsed: 51, order: [0, 3, 1, 2] });
    expect(r1.ok).toBe(true);
    expect(r1.completed).toBe(false);
    expect(r1.titleAwarded).toBe(false);
    expect(r1.bonus).toBe(0);
    expect(r1.store.stadt!.title).toBe(false);
    expect(nextRaceIndex('stadt', r1.store)).toBe(2);
    expect(canStartLeagueRace(r1.store, 'stadt', 2, 0)).toBe(true);
    // Nach drei Rennen ist Schluss; kein viertes Rennen und keine Doppel-Auszahlung.
    const r2 = applyLeagueRace(r1.store, 'stadt', 2, { place: 1, timeUsed: 49, order: [3, 1, 0, 2] });
    expect(r2.ok).toBe(true);
    expect(r2.completed).toBe(true);
    expect(r2.champion).toBe(true);
    expect(r2.titleAwarded).toBe(true);
    expect(r2.bonus).toBe(8000);
    expect(r2.store.stadt!.title).toBe(true);
    expect(canStartLeagueRace(r2.store, 'stadt', 3, 0)).toBe(false);
    const again = applyLeagueRace(r2.store, 'stadt', 2, { place: 1, timeUsed: 40, order: [3, 0, 1, 2] });
    expect(again.ok).toBe(false);
    expect(again.reason).toBe('done');
    expect(again.bonus).toBe(0);
  });

  it('rechnet die Gesamtwertung gegen die KI-Fahrer über alle drei Rennen', () => {
    let store = emptyChampionshipStore();
    // Rennen 1: Spieler 1., dann AI0, AI1, AI2.
    const r1 = applyLeagueRace(store, 'hafen', 0, { place: 1, timeUsed: 50, order: [3, 0, 1, 2] });
    expect(r1.record).toMatchObject({ place: 1, points: 10 });
    expect(r1.standings.map((s) => [s.name, s.points])).toEqual([
      ['Du', 10],
      ['Jens Kessler', 7],
      ['Aylin Demir', 5],
      ['Rico Falk', 3],
    ]);
    store = r1.store;
    // Rennen 2: AI1 gewinnt, Spieler 2., dann AI0, AI2.
    const r2 = applyLeagueRace(store, 'hafen', 1, { place: 2, timeUsed: 51, order: [1, 3, 0, 2] });
    expect(r2.record).toMatchObject({ place: 2, points: 7 });
    expect(r2.standings.map((s) => [s.name, s.points])).toEqual([
      ['Du', 17],
      ['Aylin Demir', 15],
      ['Jens Kessler', 12],
      ['Rico Falk', 6],
    ]);
    store = r2.store;
    // Rennen 3: Spieler 1., AI2 2., AI0 3., AI1 4.
    const r3 = applyLeagueRace(store, 'hafen', 2, { place: 1, timeUsed: 72, order: [3, 2, 0, 1] });
    expect(r3.ok).toBe(true);
    expect(r3.completed).toBe(true);
    expect(r3.champion).toBe(true);
    expect(r3.titleAwarded).toBe(true);
    expect(r3.bonus).toBe(12000);
    expect(r3.totalPoints).toBe(27);
    expect(r3.standings.map((s) => [s.name, s.points, s.racePoints])).toEqual([
      ['Du', 27, [10, 7, 10]],
      ['Aylin Demir', 18, [5, 10, 3]],
      ['Jens Kessler', 17, [7, 5, 5]],
      ['Rico Falk', 13, [3, 3, 7]],
    ]);
    expect(r3.standings.map((s) => s.place)).toEqual([1, 2, 3, 4]);
    store = r3.store;
    expect(leagueProgress(store, 'hafen').title).toBe(true);
    expect(leagueProgress(store, 'hafen').bonusPaid).toBe(true);
    // Stadt-Liga bleibt getrennt und leer.
    expect(leagueStandings('stadt', store).map((s) => s.points)).toEqual([0, 0, 0, 0]);
    expect(store.stadt).toBeUndefined();
  });

  it('zahlt keinen Titel und kein Preisgeld, wenn der Spieler nicht Meister wird', () => {
    let store = emptyChampionshipStore();
    for (let i = 0; i < 3; i += 1) {
      const res = applyLeagueRace(store, 'berg', i, { place: 4, timeUsed: 180 + i, order: [0, 1, 2, 3] });
      expect(res.ok).toBe(true);
      if (i < 2) {
        expect(res.completed).toBe(false);
        expect(res.titleAwarded).toBe(false);
        expect(res.bonus).toBe(0);
      } else {
        expect(res.completed).toBe(true);
        expect(res.champion).toBe(false);
        expect(res.titleAwarded).toBe(false);
        expect(res.bonus).toBe(0);
        expect(res.store.berg!.title).toBe(false);
        expect(res.standings[0]!.isPlayer).toBe(false);
        expect(res.totalPoints).toBe(9);
      }
      store = res.store;
    }
  });

  it('kürt den Autobahn-Meister mit 30.000 € und zahlt nicht doppelt', () => {
    let store = emptyChampionshipStore();
    const r0 = applyLeagueRace(store, 'autobahn', 0, { place: 1, timeUsed: 130, order: [3, 0, 1, 2] });
    expect(r0.ok).toBe(true);
    expect(r0.bonus).toBe(0);
    expect(r0.titleAwarded).toBe(false);
    expect(r0.standings.map((s) => [s.name, s.points])).toEqual([
      ['Du', 10],
      ['Frida Lenz', 7],
      ['Oskar Wendt', 5],
      ['Nele Hartwig', 3],
    ]);
    store = r0.store;
    const r1 = applyLeagueRace(store, 'autobahn', 1, { place: 2, timeUsed: 131, order: [0, 3, 1, 2] });
    store = r1.store;
    expect(r1.bonus).toBe(0);
    expect(r1.standings[0]).toMatchObject({ name: 'Du', points: 17 });
    expect(r1.standings[1]).toMatchObject({ name: 'Frida Lenz', points: 17 });
    const r2 = applyLeagueRace(store, 'autobahn', 2, { place: 1, timeUsed: 129, order: [3, 2, 0, 1] });
    expect(r2.ok).toBe(true);
    expect(r2.completed).toBe(true);
    expect(r2.champion).toBe(true);
    expect(r2.titleAwarded).toBe(true);
    expect(r2.bonus).toBe(30000);
    expect(r2.totalPoints).toBe(27);
    expect(r2.standings.map((s) => [s.name, s.points, s.racePoints])).toEqual([
      ['Du', 27, [10, 7, 10]],
      ['Frida Lenz', 22, [7, 10, 5]],
      ['Nele Hartwig', 13, [3, 3, 7]],
      ['Oskar Wendt', 13, [5, 5, 3]],
    ]);
    store = r2.store;
    expect(leagueProgress(store, 'autobahn').title).toBe(true);
    expect(leagueProgress(store, 'autobahn').bonusPaid).toBe(true);
    const again = applyLeagueRace(store, 'autobahn', 2, { place: 1, timeUsed: 100, order: [3, 0, 1, 2] });
    expect(again.ok).toBe(false);
    expect(again.reason).toBe('done');
    expect(again.bonus).toBe(0);
    // Speicherstand mit alter Drei-Ligen-Struktur bleibt lesbar und ergänzt Autobahn leer.
    const old = parseChampionshipStore(JSON.stringify({ v: 1, leagues: { stadt: { races: [{ place: 1, points: 10, time: 50, order: [3, 0, 1, 2] }, null, null], title: false, bonusPaid: false } } }));
    expect(leagueProgress(old, 'stadt').races[0]!.place).toBe(1);
    expect(leagueProgress(old, 'autobahn')).toEqual({ races: [null, null, null], title: false, bonusPaid: false });
    const round = parseChampionshipStore(serializeChampionshipStore(store));
    expect(leagueProgress(round, 'autobahn')).toEqual(leagueProgress(store, 'autobahn'));
  });

  it('baut aus einem kaputten Auftrag eine gültige Zielreihenfolge', () => {
    const res = applyLeagueRace(emptyChampionshipStore(), 'stadt', 0, { place: 2, timeUsed: 80, order: [1, 1, 1, 1] });
    expect(res.ok).toBe(true);
    expect(res.record!.order).toEqual([0, 3, 1, 2]);
    expect(res.record!.place).toBe(2);
    expect(res.record!.points).toBe(7);
  });
});

describe('Meisterschaften: Speicherung in localStorage', () => {
  it('nutzt einen eigenen Key und überlebt Serialisieren und Parsen', () => {
    expect(CHAMPIONSHIP_STORAGE_KEY).toBe('fmplays_vollgas_championship_v1');
    let store = emptyChampionshipStore();
    store = applyLeagueRace(store, 'stadt', 0, { place: 1, timeUsed: 90.123, order: [3, 0, 1, 2] }).store;
    store = applyLeagueRace(store, 'stadt', 1, { place: 2, timeUsed: 88.5, order: [1, 3, 0, 2] }).store;
    store = applyLeagueRace(store, 'stadt', 2, { place: 1, timeUsed: 87.25, order: [3, 2, 0, 1] }).store;
    const raw = serializeChampionshipStore(store);
    expect(JSON.parse(raw).v).toBe(1);
    const loaded = parseChampionshipStore(raw);
    expect(leagueProgress(loaded, 'stadt')).toEqual(leagueProgress(store, 'stadt'));
    expect(loaded.stadt!.title).toBe(true);
    expect(loaded.stadt!.bonusPaid).toBe(true);
    expect(loaded.stadt!.races.map((r) => r?.points)).toEqual([10, 7, 10]);
    expect(leagueStandings('stadt', loaded)[0]).toMatchObject({ isPlayer: true, points: 27, place: 1 });
    expect(parseChampionshipStore(null)).toEqual({});
    expect(parseChampionshipStore('kein json')).toEqual({});
    expect(parseChampionshipStore('{"leagues":{"gibtsnicht":{},"berg":{"races":[]}}}')).toEqual({});
  });

  it('ignoriert kaputte Einträge, Lücken und Titel ohne drei Rennen', () => {
    const raw = JSON.stringify({
      v: 1,
      leagues: {
        stadt: {
          races: [
            null,
            { place: 1, points: 10, time: 50, order: [3, 0, 1, 2] },
            { place: 1, points: 10, time: 49, order: [3, 0, 1, 2] },
          ],
          title: true,
          bonusPaid: true,
        },
        hafen: {
          races: [
            { place: 9, points: 99, time: 40, order: [3, 0, 1, 2] },
            { place: 2, points: 7, time: 41, order: [0, 1, 2, 3] },
            { place: 1, points: 10, time: 42, order: [3, 0, 1, 2] },
          ],
          title: true,
          bonusPaid: true,
        },
        berg: {
          races: [{ place: 1, points: 10, time: 100, order: [1, 2, 3, 4] }, null, null],
          title: true,
          bonusPaid: true,
        },
      },
    });
    const loaded = parseChampionshipStore(raw);
    // stadt: Lücke bei Rennen 1 → kein Weiterkommen, kein Titel, leerer Fortschritt.
    expect(leagueProgress(loaded, 'stadt')).toEqual({ races: [null, null, null], title: false, bonusPaid: false });
    // hafen: Punkte werden aus der Reihenfolge neu berechnet; Spieler hat 23, KI0 24 → kein Titel trotz Flagge.
    expect(loaded.hafen!.races[0]).toMatchObject({ place: 1, points: 10 });
    expect(loaded.hafen!.races[1]).toMatchObject({ place: 4, points: 3 });
    expect(loaded.hafen!.races[2]).toMatchObject({ place: 1, points: 10 });
    expect(leagueStandings('hafen', loaded).map((s) => [s.name, s.points])).toEqual([
      ['Jens Kessler', 24],
      ['Du', 23],
      ['Aylin Demir', 17],
      ['Rico Falk', 11],
    ]);
    expect(loaded.hafen!.title).toBe(false);
    expect(loaded.hafen!.bonusPaid).toBe(false);
    // berg: ungültige Reihenfolge → ignoriert, kein Titel.
    expect(leagueProgress(loaded, 'berg')).toEqual({ races: [null, null, null], title: false, bonusPaid: false });
  });
});
