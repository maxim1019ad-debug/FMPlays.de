import {describe, expect, it} from 'vitest';
import {
  START_INFANTRY_UNITS,
  START_MANPOWER,
  START_MONEY,
  START_POLITICAL_POWER,
  totalUnits,
} from '../core/balance';
import {createGame, deserializeGame, serializeGame, stepTick} from '../core/state';
import {
  HUMAN_PLAYER_ID,
  LANDLOCKED_COUNTRIES,
  buildCityGraph,
  buildGameSetup,
  countCityGraphComponents,
  sortedCountryCities,
} from '../game/setup';
import {EUROPA_MAP} from '../lib/mapData';

const graph = buildCityGraph();

describe('Städtenetz (buildCityGraph)', () => {
  it('verbindet alle 317 Städte zu einer zusammenhängenden Karte', () => {
    expect(EUROPA_MAP.cities).toHaveLength(317);
    expect(countCityGraphComponents(EUROPA_MAP, graph)).toBe(1);
  });

  it('ist symmetrisch, ohne Selbstbezug und jede Stadt hat Nachbarn', () => {
    for (const city of EUROPA_MAP.cities) {
      const list = graph[city.id];
      expect(list, city.name).toBeDefined();
      expect(list.length, city.name).toBeGreaterThanOrEqual(1);
      expect(list, city.name).not.toContain(city.id);
      for (const other of list) {
        expect(graph[other], `${city.name} -> ${other}`).toContain(city.id);
        expect(cityById(other), other).toBeDefined();
      }
    }
  });

  it('verbindet Inseln über See mit dem Festland (z. B. Großbritannien, Irland, Island)', () => {
    const countryOf = (id: string) => cityById(id)?.country;
    const hasEdgeTo = (from: string, to: string) =>
      EUROPA_MAP.cities.some(
        (city) => city.country === from && graph[city.id].some((id) => countryOf(id) === to),
      );
    expect(hasEdgeTo('GB', 'IE')).toBe(true);
    expect(hasEdgeTo('GB', 'FR')).toBe(true);
    expect(hasEdgeTo('IE', 'GB')).toBe(true);
    expect(hasEdgeTo('IS', 'NO') || hasEdgeTo('IS', 'GB') || hasEdgeTo('IS', 'DK') || hasEdgeTo('IS', 'IE')).toBe(true);
    expect(hasEdgeTo('CY', 'TR') || hasEdgeTo('CY', 'GR')).toBe(true);
    expect(hasEdgeTo('MT', 'IT') || hasEdgeTo('MT', 'GR')).toBe(true);
  });

  it('verbindet Nachbarländer über die Landgrenze (z. B. Deutschland und Frankreich)', () => {
    const germanNeighbors = EUROPA_MAP.cities
      .filter((c) => c.country === 'DE')
      .flatMap((c) => graph[c.id].map((id) => cityById(id)?.country));
    expect(germanNeighbors).toContain('FR');
    expect(germanNeighbors).toContain('PL');
  });
});

function cityById(id: string) {
  return EUROPA_MAP.cities.find((c) => c.id === id);
}
describe('Spielkonfiguration (buildGameSetup)', () => {
  it('baut 47 Länder mit allen 317 Städten und genau einem menschlichen Spieler', () => {
    const setup = buildGameSetup('DE');
    expect(setup.countries).toHaveLength(47);
    expect(setup.players).toHaveLength(47);
    const human = setup.players.filter((p) => p.kind === 'human');
    expect(human).toHaveLength(1);
    expect(human[0]).toMatchObject({id: HUMAN_PLAYER_ID, countryId: 'DE'});
    expect(setup.players.filter((p) => p.kind === 'ai')).toHaveLength(46);
    const allCities = setup.countries.flatMap((c) => c.cities);
    expect(allCities).toHaveLength(317);
    expect(new Set(allCities.map((c) => c.id)).size).toBe(317);
  });

  it('stellt die Hauptstadt als erste Stadt jedes Landes auf', () => {
    const setup = buildGameSetup('FR');
    for (const country of setup.countries) {
      const mapCities = sortedCountryCities(EUROPA_MAP, country.id);
      expect(mapCities[0].capital, country.name).toBe(true);
      expect(country.id, 'Reihenfolge der Städte').toBeTruthy();
      expect(mapCities.map((c) => c.id)).toEqual(country.cities.map((c) => c.id));
    }
  });

  it('Häfen nur an Küste und Flughäfen nur in den größten Städten', () => {
    const setup = buildGameSetup('DE');
    for (const country of setup.countries) {
      country.cities.forEach((city, index) => {
        if (LANDLOCKED_COUNTRIES.has(country.id)) {
          expect(city.harbor, `${country.name}: ${city.name}`).toBe(false);
        } else {
          expect(city.harbor, `${country.name}: ${city.name}`).toBe(index < 3);
        }
        expect(city.airport, `${country.name}: ${city.name}`).toBe(index < 2);
        expect(city.neighbors).toEqual(graph[city.id]);
      });
    }
    // Beispiele: Deutschland (Küste) hat Häfen, Österreich (Binnenland) nicht.
    const germany = setup.countries.find((c) => c.id === 'DE');
    const austria = setup.countries.find((c) => c.id === 'AT');
    expect(germany?.cities.filter((c) => c.harbor).length).toBe(3);
    expect(austria?.cities.every((c) => !c.harbor)).toBe(true);
  });

  it('wirft bei unbekanntem Land einen Fehler', () => {
    expect(() => buildGameSetup('XX')).toThrow(/Unbekanntes Land/);
  });

  it('startet mit createGame eine gültige Partie für Deutschland', () => {
    const game = createGame(buildGameSetup('DE'));
    expect(Object.keys(game.nations)).toHaveLength(47);
    expect(Object.keys(game.cities)).toHaveLength(317);
    expect(game.playerNation[HUMAN_PLAYER_ID]).toBe('DE');
    const germany = game.nations.DE;
    expect(germany.money).toBe(START_MONEY);
    expect(germany.manpower).toBe(START_MANPOWER);
    expect(germany.politicalPower).toBe(START_POLITICAL_POWER);
    expect(germany.active).toBe(true);
    // Jede Nation startet mit 30 Infanterie-Einheiten.
    for (const nation of Object.values(game.nations)) {
      const units = Object.values(game.cities)
        .filter((city) => city.ownerId === nation.id)
        .reduce((sum, city) => sum + totalUnits(city.units), 0);
      expect(units, nation.name).toBe(START_INFANTRY_UNITS);
    }
    // Beziehungen: alle 47*46/2 = 1081 Paare beginnen in Frieden.
    expect(Object.keys(game.relations)).toHaveLength((47 * 46) / 2);
  });

  it('funktioniert auch für Insel- und Kleinstaaten (Island, Vatikanstadt)', () => {
    for (const code of ['IS', 'VA', 'MT', 'RU']) {
      const game = createGame(buildGameSetup(code));
      expect(game.playerNation[HUMAN_PLAYER_ID]).toBe(code);
      expect(Object.keys(game.cities)).toHaveLength(317);
    }
  });

  it('läuft 5 Ticks und übersteht Speichern und Laden', () => {
    const game = createGame(buildGameSetup('DE'));
    for (let i = 0; i < 5; i++) stepTick(game);
    expect(game.tick).toBe(5);
    expect(game.nations.DE.money).toBeGreaterThan(START_MONEY);
    const restored = deserializeGame(serializeGame(game));
    expect(restored.tick).toBe(5);
    expect(restored.nations.DE.money).toBe(game.nations.DE.money);
    expect(Object.keys(restored.cities)).toHaveLength(317);
  });
});
