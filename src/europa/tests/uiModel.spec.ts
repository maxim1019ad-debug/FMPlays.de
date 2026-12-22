import {describe, expect, it} from 'vitest';
import {
  CITY_INCOME,
  CITY_UPGRADE_MANPOWER_COST,
  DEFENSE_UPGRADE_COST,
  UNIT_DEFS,
  cityDefenseBonusPct,
  cityUpgradeCost,
  defenseUpgradeCost,
} from '../core/balance';
import {createGame} from '../core/state';
import type {GameState} from '../core/types';
import {HUMAN_PLAYER_ID, buildGameSetup} from '../game/setup';
import {
  PLAYER_COLOR,
  buildNationColors,
  citySummary,
  cityUpgradeOffer,
  defenseUpgradeOffer,
  formatNumber,
  unitBuildOffers,
} from '../game/uiModel';

function germanyGame(): GameState {
  return createGame(buildGameSetup('DE'));
}

describe('Stadtpanel-Angebote (uiModel)', () => {
  it('Ausbau: Kosten und Freigabe richten sich nach balance.ts', () => {
    const game = germanyGame();
    const nation = game.nations.DE;
    const berlin = game.cities[nation.capitalCityId];
    expect(berlin.level).toBe(1);

    const start = cityUpgradeOffer(nation, berlin);
    expect(start.cost).toBe(cityUpgradeCost(1));
    expect(start.cost).toBe(240);
    expect(start.manpowerCost).toBe(CITY_UPGRADE_MANPOWER_COST);
    expect(start.enabled).toBe(true);

    // Zu wenig Geld: Knopf gesperrt mit Begruendung.
    nation.money = 239;
    const poor = cityUpgradeOffer(nation, berlin);
    expect(poor.enabled).toBe(false);
    expect(poor.missingMoney).toBe(true);
    expect(poor.reason).toContain('Nicht genug Geld');

    // Zu wenig Mannstaerke: ebenfalls gesperrt.
    nation.money = 600;
    nation.manpower = 199;
    const weak = cityUpgradeOffer(nation, berlin);
    expect(weak.enabled).toBe(false);
    expect(weak.missingManpower).toBe(true);
    expect(weak.reason).toContain('Mannstärke');

    // Maximalstufe: kein Preis mehr.
    berlin.level = 10;
    const max = cityUpgradeOffer(nation, berlin);
    expect(max.atMax).toBe(true);
    expect(max.cost).toBeNull();
    expect(max.enabled).toBe(false);
  });

  it('Verteidigung: Kosten und Freigabe', () => {
    const game = germanyGame();
    const nation = game.nations.DE;
    const berlin = game.cities[nation.capitalCityId];
    const offer = defenseUpgradeOffer(nation, berlin);
    expect(offer.cost).toBe(defenseUpgradeCost(berlin.defense));
    expect(offer.cost).toBe(DEFENSE_UPGRADE_COST[2]);
    expect(offer.enabled).toBe(true);

    nation.money = 10;
    const poor = defenseUpgradeOffer(nation, berlin);
    expect(poor.enabled).toBe(false);
    expect(poor.reason).toContain('Nicht genug Geld');

    nation.money = 5000;
    berlin.defense = 10;
    const max = defenseUpgradeOffer(nation, berlin);
    expect(max.atMax).toBe(true);
    expect(max.enabled).toBe(false);
  });

  it('Truppen bauen: alle 5 Einheiten mit Kosten und Bauzeit aus balance.ts', () => {
    const game = germanyGame();
    const nation = game.nations.DE;
    const berlin = game.cities[nation.capitalCityId];
    // Berlin (Hauptstadt, Flughafen) ist kein Kuestenort: fuer den Test Hafen annehmen.
    expect(berlin.harbor).toBe(false);
    expect(berlin.airport).toBe(true);
    berlin.harbor = true;
    const offers = unitBuildOffers(nation, berlin);
    expect(offers.map((o) => o.unit)).toEqual(['infantry', 'tank', 'artillery', 'aircraft', 'battleship']);
    for (const offer of offers) {
      const def = UNIT_DEFS[offer.unit];
      expect(offer.name).toBe(def.name);
      expect(offer.money).toBe(def.money);
      expect(offer.manpower).toBe(def.manpower);
      expect(offer.ticks).toBe(def.buildTicks);
      expect(offer.enabled).toBe(true);
      expect(offer.reason).toBeNull();
    }
    expect(offers.find((o) => o.unit === 'infantry')).toMatchObject({money: 50, manpower: 1000, ticks: 2});
    expect(offers.find((o) => o.unit === 'battleship')).toMatchObject({money: 400, manpower: 1500, ticks: 6});
  });

  it('Schlachtschiff nur mit Hafen: Berlin gesperrt mit Grund, Hamburg baut es', () => {
    const game = germanyGame();
    const nation = game.nations.DE;
    nation.money = 10000;
    nation.manpower = 100000;
    const berlin = game.cities[nation.capitalCityId];
    expect(berlin.harbor).toBe(false);
    const berlinShip = unitBuildOffers(nation, berlin).find((o) => o.unit === 'battleship');
    expect(berlinShip).toMatchObject({enabled: false, missingHarbor: true});
    expect(berlinShip?.reason).toContain('Hafen');
    const hamburg = game.cities.c55;
    expect(hamburg.name).toBe('Hamburg');
    expect(hamburg.harbor).toBe(true);
    const hamburgShip = unitBuildOffers(nation, hamburg).find((o) => o.unit === 'battleship');
    expect(hamburgShip).toMatchObject({enabled: true, missingHarbor: false});
  });

  it('Truppen bauen: gesperrt bei zu wenig Geld, fehlendem Hafen oder Flughafen', () => {
    const game = germanyGame();
    const nation = game.nations.DE;
    const berlin = game.cities[nation.capitalCityId];
    berlin.harbor = true;

    nation.money = 10;
    const poor = unitBuildOffers(nation, berlin);
    expect(poor.every((offer) => !offer.enabled && offer.missingMoney)).toBe(true);

    nation.money = 10000;
    nation.manpower = 100000;
    berlin.harbor = false;
    berlin.airport = false;
    const limited = unitBuildOffers(nation, berlin);
    const battleship = limited.find((o) => o.unit === 'battleship');
    const aircraft = limited.find((o) => o.unit === 'aircraft');
    expect(battleship).toMatchObject({enabled: false, missingHarbor: true});
    expect(battleship?.reason).toContain('Hafen');
    expect(aircraft).toMatchObject({enabled: false, missingAirport: true});
    expect(aircraft?.reason).toContain('Flughafen');
    // Infanterie braucht weder Hafen noch Flughafen.
    expect(limited.find((o) => o.unit === 'infantry')?.enabled).toBe(true);
  });

  it('Binnenland ohne Hafen: Schlachtschiff gesperrt (z. B. Wien)', () => {
    const game = createGame(buildGameSetup('AT'));
    const nation = game.nations.AT;
    const vienna = game.cities[nation.capitalCityId];
    expect(vienna.harbor).toBe(false);
    const battleship = unitBuildOffers(nation, vienna).find((o) => o.unit === 'battleship');
    expect(battleship?.enabled).toBe(false);
    expect(battleship?.missingHarbor).toBe(true);
  });

  it('Stadtübersicht: Einkommen und Verteidigungsbonus', () => {
    const game = germanyGame();
    const berlin = game.cities[game.nations.DE.capitalCityId];
    const summary = citySummary(berlin);
    expect(summary.income).toBe(CITY_INCOME[berlin.level - 1]);
    expect(summary.defenseBonusPct).toBe(cityDefenseBonusPct(berlin.defense, berlin.level));
  });

  it('Farben: Spieler ist gold, alle 46 KI-Länder haben eigene Farben', () => {
    const game = germanyGame();
    const ids = Object.keys(game.nations);
    const colors = buildNationColors(ids, 'DE');
    expect(colors.DE).toBe(PLAYER_COLOR);
    expect(new Set(Object.values(colors)).size).toBe(47);
    for (const id of ids) {
      expect(colors[id]).toMatch(/^#[0-9a-f]{6}$/);
      if (id !== 'DE') expect(colors[id]).not.toBe(PLAYER_COLOR);
    }
    // Deterministisch: gleiche Eingabe, gleiche Farben.
    expect(buildNationColors(ids, 'DE')).toEqual(colors);
    // Andere Spielerwahl: anderes Land wird gold.
    const colorsFr = buildNationColors(ids, 'FR');
    expect(colorsFr.FR).toBe(PLAYER_COLOR);
    expect(colorsFr.DE).not.toBe(PLAYER_COLOR);
  });

  it('formatNumber schreibt deutsche Tausenderpunkte', () => {
    expect(formatNumber(2000)).toBe('2.000');
    expect(formatNumber(3406000)).toBe('3.406.000');
    expect(formatNumber(600)).toBe('600');
    expect(HUMAN_PLAYER_ID).toBe('p-human');
  });
});
