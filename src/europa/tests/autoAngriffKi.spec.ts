import {afterEach, describe, expect, it} from 'vitest';
import {applyCommand, stepTick} from '../core/state';
import {createTestGame} from '../core/testFixture';
import {totalUnits} from '../core/balance';
import {autoAngriffLage, setzeAutoAngriff, setzeLandwegPruefer} from '../game/autoAngriff';
import {ladeSpielstand, speichereSpielstand} from '../game/speicher';
import type {StorageLike} from '../game/storage';

function kriegMit(game: ReturnType<typeof createTestGame>, zielId: string): void {
  const result = applyCommand(game, 'p1', {type: 'declareWar', targetNationId: zielId});
  expect(result.ok).toBe(true);
}

/** KI-Laender arm machen, damit sie nicht dazwischenfunken. */
function kiLaenderArmMachen(game: ReturnType<typeof createTestGame>): void {
  for (const id of ['FR', 'PL']) {
    const nation = game.nations[id];
    if (!nation) continue;
    nation.money = 0;
    nation.manpower = 0;
  }
}

function angriffeAus(game: ReturnType<typeof createTestGame>) {
  return game.missions.filter((mission) => mission.nationId === 'DE' && mission.kind === 'attack');
}

afterEach(() => {
  setzeLandwegPruefer(null);
});

describe('Auto-Angriff KI: gesammelt angreifen und nachschieben (v6.9)', () => {
  it('schickt eine gebündelte Streitmacht mit Verteidigungsreserve statt einzelner Trupps', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    kiLaenderArmMachen(game);
    game.cities.berlin.units = {infantry: 80};
    game.cities.paris.units = {infantry: 1};
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Trupp', {infantry: 80}, true).ok).toBe(true);

    stepTick(game);
    const angriffe = angriffeAus(game);
    expect(angriffe).toHaveLength(1);
    // 15 % Reserve bleiben in Berlin (12), der Rest fährt gesammelt los (68).
    expect(angriffe[0].units).toEqual({infantry: 68});
    expect(game.cities.berlin.units).toEqual({infantry: 12});
  });

  it('lässt immer mindestens eine Einheit zur Verteidigung in der Stadt und schickt nie die letzte los', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    kiLaenderArmMachen(game);
    game.cities.berlin.units = {infantry: 3};
    game.cities.paris.units = {};
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Trupp', {infantry: 3}, true).ok).toBe(true);
    stepTick(game);
    expect(angriffeAus(game)[0].units).toEqual({infantry: 2});
    expect(game.cities.berlin.units).toEqual({infantry: 1});

    // Mit nur einer Einheit bleibt sie in der Stadt, statt allein loszuziehen.
    game.missions = [];
    game.cities.berlin.units = {infantry: 1};
    setzeAutoAngriff(game, 'DE', 'berlin', 'Trupp', {infantry: 1}, true);
    stepTick(game);
    expect(angriffeAus(game)).toHaveLength(0);
  });

  it('schiebt nach einem gewonnenen Angriff automatisch den nächsten Angriff aus derselben Stadt nach', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    kriegMit(game, 'PL');
    kiLaenderArmMachen(game);
    game.cities.berlin.units = {infantry: 80};
    game.cities.paris.units = {infantry: 1};
    game.cities.warschau.units = {infantry: 1};
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Trupp', {infantry: 80}, true).ok).toBe(true);

    const geseheneAngriffe = new Set<string>();
    let beideErobert = false;
    for (let i = 0; i < 8; i += 1) {
      stepTick(game);
      for (const mission of game.missions) {
        if (mission.nationId === 'DE' && mission.kind === 'attack') geseheneAngriffe.add(mission.id);
      }
      if (game.cities.paris.ownerId === 'DE' && game.cities.warschau.ownerId === 'DE') {
        beideErobert = true;
        break;
      }
    }
    // Beide Nachbarstädte wurden nacheinander von derselben Stadt (Berlin) aus erobert.
    expect(beideErobert).toBe(true);
    expect(geseheneAngriffe.size).toBeGreaterThanOrEqual(2);
    expect(game.cities.berlin.units.infantry ?? 0).toBeGreaterThan(0);
  });

  it('beachtet die Landweg-Regel: ohne Landweg wird ein anderes Ziel gesucht', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    kriegMit(game, 'PL');
    kiLaenderArmMachen(game);
    game.cities.berlin.units = {infantry: 60};
    game.cities.paris.units = {infantry: 1};
    game.cities.warschau.units = {infantry: 5};
    // Paris ist nur über See erreichbar, Warschau über Land.
    setzeLandwegPruefer((von, nach) => !(von === 'berlin' && nach === 'paris'));
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Trupp', {infantry: 60}, true).ok).toBe(true);

    stepTick(game);
    const angriffe = angriffeAus(game);
    expect(angriffe).toHaveLength(1);
    expect(angriffe[0].toCityId).toBe('warschau');
    expect(game.cities.paris.ownerId).toBe('FR');
  });

  it('greift nicht über See an und meldet, wenn kein Ziel über Land erreichbar ist', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    kriegMit(game, 'PL');
    kiLaenderArmMachen(game);
    game.cities.berlin.units = {infantry: 60};
    game.cities.paris.units = {infantry: 1};
    game.cities.warschau.units = {infantry: 1};
    setzeLandwegPruefer(() => false);
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Trupp', {infantry: 60}, true).ok).toBe(true);

    const lage = autoAngriffLage(game, 'DE')[0];
    expect(lage.ziel).toBeNull();
    expect(lage.grund).toMatch(/Land/);
    stepTick(game);
    expect(angriffeAus(game)).toHaveLength(0);
  });
});

describe('Gruppen-Auto-Angriff: Gruppen greifen gebündelt mit gleichem Ziel an (v6.9)', () => {
  it('schickt zwei Gruppen aus derselben Stadt als eine gemeinsame Streitmacht los', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    kiLaenderArmMachen(game);
    game.cities.berlin.units = {infantry: 30, tank: 10};
    game.cities.paris.units = {infantry: 1};
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Gruppe A', {infantry: 10}, true).ok).toBe(true);
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Gruppe B', {tank: 5}, true).ok).toBe(true);

    const lage = autoAngriffLage(game, 'DE');
    expect(lage).toHaveLength(2);
    expect(lage.every((eintrag) => eintrag.ziel?.toCityId === 'paris')).toBe(true);

    stepTick(game);
    const angriffe = angriffeAus(game);
    expect(angriffe).toHaveLength(1);
    expect(angriffe[0].toCityId).toBe('paris');
    expect(angriffe[0].units).toEqual({infantry: 10, tank: 5});
    // Der Rest bleibt zur Verteidigung in Berlin.
    expect(game.cities.berlin.units).toEqual({infantry: 20, tank: 5});
  });

  it('bündelt Trupp- und Gruppen-Schalter einer Stadt zu einem Angriff', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    kiLaenderArmMachen(game);
    game.cities.berlin.units = {infantry: 30};
    game.cities.paris.units = {infantry: 1};
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Trupp', {infantry: 30}, true).ok).toBe(true);
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Nordgruppe', {infantry: 10}, true).ok).toBe(true);

    stepTick(game);
    const angriffe = angriffeAus(game);
    expect(angriffe).toHaveLength(1);
    expect(angriffe[0].units).toEqual({infantry: 26});
  });
});

describe('Auto-Angriff Schalter überleben Speichern und Laden (v6.9)', () => {
  it('behält Trupp und Gruppe samt Einheiten und wirkt nach dem Laden weiter', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    kiLaenderArmMachen(game);
    game.cities.berlin.units = {infantry: 40};
    game.cities.paris.units = {infantry: 2};
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Trupp', {infantry: 40}, true).ok).toBe(true);
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Nordgruppe', {infantry: 15}, true).ok).toBe(true);

    const daten = new Map<string, string>();
    const storage: StorageLike = {
      getItem: (key) => daten.get(key) ?? null,
      setItem: (key, value) => {
        daten.set(key, value);
      },
      removeItem: (key) => {
        daten.delete(key);
      },
    };
    expect(speichereSpielstand(storage, game, 'p1')).toBe(true);
    const geladen = ladeSpielstand(storage, 'p1');
    expect(geladen.status).toBe('ok');
    if (geladen.status !== 'ok') return;

    const lage = autoAngriffLage(geladen.state, 'DE');
    expect(lage.map((eintrag) => eintrag.name)).toEqual(['Trupp', 'Nordgruppe']);
    const gruppe = lage.find((eintrag) => eintrag.name === 'Nordgruppe');
    expect(gruppe).toMatchObject({cityId: 'berlin', anzahl: 15});
    expect(gruppe!.units).toEqual({infantry: 15});
    expect(lage.every((eintrag) => eintrag.ziel?.toCityId === 'paris')).toBe(true);

    // Der Schalter wirkt nach dem Laden weiter: ein Tick schickt die gebündelte Streitmacht.
    stepTick(geladen.state);
    const angriffe = angriffeAus(geladen.state);
    expect(angriffe).toHaveLength(1);
    expect(totalUnits(angriffe[0].units)).toBeGreaterThan(0);
  });
});
