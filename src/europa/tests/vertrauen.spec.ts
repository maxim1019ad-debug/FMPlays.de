import {describe, expect, it} from 'vitest';
import {applyCommand, deserializeGame, serializeGame, stepTick} from '../core/state';
import {createTestGame} from '../core/testFixture';
import {cityIncomeMitVertrauen, nationIncome, nationManpowerGain} from '../core/economy';
import {
  BASE_INCOME,
  MANPOWER_BASE_PER_CITY,
  MANPOWER_PER_CITY_LEVEL,
  MANPOWER_POP_DIVISOR,
  cityIncome,
} from '../core/balance';
import type {CityState, GameState} from '../core/types';
import {bedingungErfuellt, ensureEreignisse, starteEreignis} from '../ereignisse';
import {erobereStadt} from '../game/eroberung';
import {unitBuildOffers} from '../game/uiModel';
import {
  VERTRAUEN_EROBERT,
  VERTRAUEN_MACHT_MIN,
  VERTRAUEN_REKRUTIERUNG_MIN,
  VERTRAUEN_START,
  tagVertrauen,
  vertrauenFaktor,
  vertrauenMachtBonus,
} from '../game/vertrauen';

/** Schaltet die automatische Ereignisplanung ab, damit Tests nur ihre eigenen Regeln sehen. */
function ohneEreignisse(game: GameState): GameState {
  ensureEreignisse(game).naechsterTick = 999_999;
  return game;
}

function stadtBasis(city: CityState): number {
  return MANPOWER_BASE_PER_CITY + MANPOWER_PER_CITY_LEVEL * city.level + Math.floor(city.population / MANPOWER_POP_DIVISOR);
}

describe('Vertrauen: Startwerte und Tagesaenderung', () => {
  it('jede Stadt startet mit Vertrauen 70 und normalen Steuern', () => {
    const game = createTestGame();
    expect(VERTRAUEN_START).toBe(70);
    for (const city of Object.values(game.cities)) {
      expect(city.vertrauen).toBe(70);
      expect(city.steuer).toBe('normal');
    }
  });

  it('Frieden mit Verteidigung >= 3 bringt +1, sonst 0, Krieg bringt -1', () => {
    const game = ohneEreignisse(createTestGame());
    const berlin = game.cities.berlin;

    berlin.defense = 3;
    berlin.vertrauen = 50;
    expect(tagVertrauen(game, berlin)).toBe(1);
    stepTick(game);
    expect(berlin.vertrauen).toBe(51);

    berlin.defense = 2;
    berlin.vertrauen = 50;
    expect(tagVertrauen(game, berlin)).toBe(0);
    stepTick(game);
    expect(berlin.vertrauen).toBe(50);

    berlin.defense = 3;
    berlin.vertrauen = 50;
    game.relations['DE|FR'].status = 'war';
    expect(tagVertrauen(game, berlin)).toBe(-1);
    stepTick(game);
    expect(berlin.vertrauen).toBe(49);
  });

  it('juengst erobert bringt -2 in den ersten 5 Tagen, danach nicht mehr', () => {
    const game = ohneEreignisse(createTestGame());
    const lyon = game.cities.lyon;
    game.tick = 10;
    game.wirtschaft!.occupation.lyon = {nationId: 'DE', capturedTick: 10};
    lyon.ownerId = 'DE';
    lyon.vertrauen = 40;
    lyon.defense = 3;

    // Frieden +1, juengst erobert -2 = -1.
    game.tick = 11;
    expect(tagVertrauen(game, lyon)).toBe(-1);
    game.tick = 15; // Tag 5 nach der Eroberung
    expect(tagVertrauen(game, lyon)).toBe(-1);
    game.tick = 16; // Tag 6: keine Eroberungsstrafe mehr
    expect(tagVertrauen(game, lyon)).toBe(1);

    // Krieg: kein +1, dafuer -1, zusammen mit -2 = -3.
    game.tick = 12;
    game.relations['DE|FR'].status = 'war';
    expect(tagVertrauen(game, lyon)).toBe(-3);
  });

  it('nach einer Eroberung startet die Stadt mit 40', () => {
    const game = ohneEreignisse(createTestGame());
    expect(erobereStadt(game, 'lyon', 'DE', {infantry: 3}, 'FR')).not.toBeNull();
    expect(game.cities.lyon.vertrauen).toBe(VERTRAUEN_EROBERT);
    expect(game.cities.lyon.vertrauen).toBe(40);
    expect(game.cities.lyon.steuer).toBe('normal');
  });

  it('Grenzen 0 und 100 werden nie ueber- oder unterschritten', () => {
    const game = ohneEreignisse(createTestGame());
    const berlin = game.cities.berlin;
    berlin.defense = 3;
    berlin.vertrauen = 100;
    stepTick(game);
    expect(berlin.vertrauen).toBe(100);

    berlin.vertrauen = 0;
    game.relations['DE|FR'].status = 'war';
    stepTick(game);
    expect(berlin.vertrauen).toBe(0);
    game.relations['DE|FR'].status = 'peace';
    berlin.vertrauen = 100;
    stepTick(game);
    expect(berlin.vertrauen).toBe(100);
  });
});

describe('Vertrauen: Steuerknoepfe', () => {
  it('hoch senkt das Vertrauen um 6 und bringt mehr Geld, niedrig gibt +4 und weniger Geld', () => {
    const game = ohneEreignisse(createTestGame());
    const berlin = game.cities.berlin;
    berlin.vertrauen = 70;
    berlin.steuer = 'normal';
    const normalEinkommen = nationIncome(game, 'DE');

    expect(applyCommand(game, 'p1', {type: 'setSteuer', cityId: 'berlin', stufe: 'hoch'}).ok).toBe(true);
    expect(berlin.steuer).toBe('hoch');
    expect(berlin.vertrauen).toBe(64);
    const hochEinkommen = nationIncome(game, 'DE');
    expect(hochEinkommen).toBeGreaterThan(normalEinkommen);

    // Gleiche Stufe nochmal: nichts aendert sich.
    expect(applyCommand(game, 'p1', {type: 'setSteuer', cityId: 'berlin', stufe: 'hoch'}).ok).toBe(true);
    expect(berlin.vertrauen).toBe(64);

    expect(applyCommand(game, 'p1', {type: 'setSteuer', cityId: 'berlin', stufe: 'normal'}).ok).toBe(true);
    expect(berlin.steuer).toBe('normal');
    expect(berlin.vertrauen).toBe(70);
    expect(nationIncome(game, 'DE')).toBe(normalEinkommen);

    expect(applyCommand(game, 'p1', {type: 'setSteuer', cityId: 'berlin', stufe: 'niedrig'}).ok).toBe(true);
    expect(berlin.steuer).toBe('niedrig');
    expect(berlin.vertrauen).toBe(74);
    const niedrigEinkommen = nationIncome(game, 'DE');
    expect(niedrigEinkommen).toBeLessThan(normalEinkommen);
  });

  it('Steuerfaktor wirkt je Stadt auf das Einkommen, Grenzen gelten auch hier', () => {
    const game = ohneEreignisse(createTestGame());
    const berlin = game.cities.berlin;
    berlin.vertrauen = 70;
    berlin.steuer = 'hoch';
    const hoch = cityIncomeMitVertrauen(game, berlin);
    berlin.steuer = 'normal';
    const normal = cityIncomeMitVertrauen(game, berlin);
    berlin.steuer = 'niedrig';
    const niedrig = cityIncomeMitVertrauen(game, berlin);
    expect(normal).toBe(Math.floor(cityIncome(berlin.level) * vertrauenFaktor(70)));
    expect(hoch).toBe(Math.floor(cityIncome(berlin.level) * vertrauenFaktor(70) * 1.3));
    expect(niedrig).toBe(Math.floor(cityIncome(berlin.level) * vertrauenFaktor(70) * 0.7));
    expect(hoch).toBeGreaterThan(normal);
    expect(niedrig).toBeLessThan(normal);

    // Fremde Stadt: abgelehnt.
    expect(applyCommand(game, 'p1', {type: 'setSteuer', cityId: 'paris', stufe: 'hoch'}).ok).toBe(false);
    expect(game.cities.paris.steuer).toBe('normal');

    // Grenzen 100 und 0.
    berlin.steuer = 'normal';
    berlin.vertrauen = 98;
    expect(applyCommand(game, 'p1', {type: 'setSteuer', cityId: 'berlin', stufe: 'niedrig'}).ok).toBe(true);
    expect(berlin.vertrauen).toBe(100);
    expect(applyCommand(game, 'p1', {type: 'setSteuer', cityId: 'berlin', stufe: 'normal'}).ok).toBe(true);
    expect(berlin.vertrauen).toBe(96);
    berlin.vertrauen = 3;
    expect(applyCommand(game, 'p1', {type: 'setSteuer', cityId: 'berlin', stufe: 'hoch'}).ok).toBe(true);
    expect(berlin.vertrauen).toBe(0);
  });
});

describe('Vertrauen: Wirkung auf Einkommen, Rekrutierung und Macht', () => {
  it('Einkommen mal (0,6 + Vertrauen/250)', () => {
    const game = ohneEreignisse(createTestGame());
    const berlin = game.cities.berlin;
    expect(vertrauenFaktor(0)).toBe(0.6);
    expect(vertrauenFaktor(100)).toBe(1);
    expect(vertrauenFaktor(70)).toBeCloseTo(0.88, 10);

    berlin.vertrauen = 0;
    expect(cityIncomeMitVertrauen(game, berlin)).toBe(Math.floor(cityIncome(berlin.level) * 0.6));
    berlin.vertrauen = 100;
    expect(cityIncomeMitVertrauen(game, berlin)).toBe(cityIncome(berlin.level));
    berlin.vertrauen = 70;
    expect(cityIncomeMitVertrauen(game, berlin)).toBe(Math.floor(cityIncome(berlin.level) * (0.6 + 70 / 250)));
    // Nation: Grundwert bleibt, Staedte zaehlen mit Faktor.
    game.cities.hamburg.vertrauen = 70;
    expect(nationIncome(game, 'DE')).toBe(
      BASE_INCOME +
        Math.floor(cityIncome(berlin.level) * vertrauenFaktor(70)) +
        Math.floor((cityIncome(game.cities.hamburg.level) + 4) * vertrauenFaktor(70)),
    );
  });

  it('Rekrutierung mal (0,6 + Vertrauen/250), unter 25 kein Rekrutieren', () => {
    const game = ohneEreignisse(createTestGame());
    const nation = game.nations.DE;
    const berlin = game.cities.berlin;
    const hamburg = game.cities.hamburg;
    nation.money = 10000;
    nation.manpower = 100000;

    berlin.vertrauen = 100;
    hamburg.vertrauen = 100;
    expect(nationManpowerGain(game, 'DE')).toBe(stadtBasis(berlin) + stadtBasis(hamburg));

    berlin.vertrauen = 70;
    expect(nationManpowerGain(game, 'DE')).toBe(
      Math.floor(stadtBasis(berlin) * vertrauenFaktor(70)) + stadtBasis(hamburg),
    );

    // Unter 25: kein Beitrag zur Rekrutierung und Bau gesperrt.
    berlin.vertrauen = VERTRAUEN_REKRUTIERUNG_MIN - 1;
    expect(nationManpowerGain(game, 'DE')).toBe(stadtBasis(hamburg));
    const blockiert = applyCommand(game, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'infantry'});
    expect(blockiert.ok).toBe(false);
    expect(blockiert.reason).toContain('Vertrauen');
    const angebot = unitBuildOffers(nation, berlin)[0];
    expect(angebot.missingTrust).toBe(true);
    expect(angebot.enabled).toBe(false);
    expect(angebot.reason).toContain('Vertrauen');

    // Genau 25: Rekrutierung wieder erlaubt und in der Anzeige frei.
    berlin.vertrauen = VERTRAUEN_REKRUTIERUNG_MIN;
    expect(applyCommand(game, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'infantry'}).ok).toBe(true);
    const frei = unitBuildOffers(nation, berlin)[0];
    expect(frei.missingTrust).toBe(false);
    expect(frei.enabled).toBe(true);
  });

  it('ab 85 Vertrauen gibt es +1 Macht je Tag und Stadt', () => {
    const game = ohneEreignisse(createTestGame());
    const berlin = game.cities.berlin;
    const hamburg = game.cities.hamburg;
    berlin.vertrauen = VERTRAUEN_MACHT_MIN - 1;
    hamburg.vertrauen = 50;
    expect(vertrauenMachtBonus(game, 'DE')).toBe(0);

    berlin.vertrauen = VERTRAUEN_MACHT_MIN;
    expect(vertrauenMachtBonus(game, 'DE')).toBe(1);
    hamburg.vertrauen = 90;
    expect(vertrauenMachtBonus(game, 'DE')).toBe(2);

    berlin.vertrauen = 85;
    hamburg.vertrauen = 50;
    game.nations.DE.politicalPower = 100;
    stepTick(game);
    // Grundmacht 1 + Vertrauensbonus 1 = 2.
    expect(game.nations.DE.politicalPower).toBe(102);
  });
});

describe('Vertrauen: Aufstand und alter Spielstand', () => {
  it('Aufstand feuert nur in eroberter Stadt unter 30, nicht bei 30 oder in eigener Stadt', () => {
    const game = ohneEreignisse(createTestGame());
    const lyon = game.cities.lyon;
    lyon.ownerId = 'DE'; // eroberte Stadt, Ursprung Frankreich
    lyon.vertrauen = 30;
    expect(bedingungErfuellt(game, 'aufstand', 'DE', 'lyon')).toBe(false);
    expect(starteEreignis(game, 'aufstand', 'DE', {cityId: 'lyon'})).toBeNull();

    lyon.vertrauen = 29;
    expect(bedingungErfuellt(game, 'aufstand', 'DE', 'lyon')).toBe(true);
    expect(starteEreignis(game, 'aufstand', 'DE', {cityId: 'lyon', wurf: 0.9})).not.toBeNull();

    // Eigene Stadt bleibt aussen vor, auch bei 0 Vertrauen.
    game.cities.berlin.vertrauen = 0;
    expect(bedingungErfuellt(game, 'aufstand', 'DE', 'berlin')).toBe(false);

    // Frisch erobert (Start 40): noch kein Aufstand.
    const frisch = ohneEreignisse(createTestGame());
    expect(erobereStadt(frisch, 'lyon', 'DE', {infantry: 3}, 'FR')).not.toBeNull();
    expect(frisch.cities.lyon.vertrauen).toBe(40);
    expect(bedingungErfuellt(frisch, 'aufstand', 'DE', 'lyon')).toBe(false);
  });

  it('alter Spielstand ohne Vertrauen laedt mit 70 und normalen Steuern', () => {
    const game = createTestGame();
    game.cities.berlin.vertrauen = 33;
    game.cities.berlin.steuer = 'niedrig';
    const roh = JSON.parse(serializeGame(game));
    delete roh.cities.berlin.vertrauen;
    delete roh.cities.berlin.steuer;
    delete roh.cities.paris.vertrauen;
    delete roh.cities.paris.steuer;
    roh.cities.hamburg.vertrauen = 150;
    roh.cities.hamburg.steuer = 'quatsch';
    roh.cities.lyon.vertrauen = -5;
    const alt = deserializeGame(JSON.stringify(roh));
    expect(alt.cities.berlin.vertrauen).toBe(70);
    expect(alt.cities.berlin.steuer).toBe('normal');
    expect(alt.cities.paris.vertrauen).toBe(70);
    expect(alt.cities.paris.steuer).toBe('normal');
    expect(alt.cities.hamburg.vertrauen).toBe(100);
    expect(alt.cities.hamburg.steuer).toBe('normal');
    expect(alt.cities.lyon.vertrauen).toBe(0);

    // Gespeicherte Werte bleiben erhalten.
    const geladen = deserializeGame(serializeGame(game));
    expect(geladen.cities.berlin.vertrauen).toBe(33);
    expect(geladen.cities.berlin.steuer).toBe('niedrig');
  });
});
