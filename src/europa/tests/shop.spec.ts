import {describe, expect, it} from 'vitest';
import {createTestGame} from '../core/testFixture';
import {deserializeGame, serializeGame} from '../core/state';
import {startResearch} from '../core/economy';
import {MAX_POLITICAL_POWER, START_MONEY, unitAttackMultiplier, unitBuildTicks} from '../core/balance';
import {nationIncome} from '../core/economy';
import {defenseMultsFor} from '../core/combat';
import {forschungsLage, forschungMoeglichkeit} from '../actions/forschung';
import {meldungsStufe} from '../game/meldungen';
import {SHOP_ANGEBOTE, kaufeShopAngebot, shopLage} from '../shop/shop';

describe('Shop v7.4', () => {
  it('zeigt alle fünf Angebote und sperrt Käufe bei zu wenig Gold', () => {
    const game = createTestGame();
    const nation = game.nations.DE;
    nation.money = START_MONEY;
    const lage = shopLage(game, 'DE');
    expect(lage.karten).toHaveLength(SHOP_ANGEBOTE.length);
    expect(lage.karten.map((k) => k.id)).toEqual(['wirtschaft', 'angriff', 'rekrutierung', 'verteidigung', 'macht']);
    // Startgeld reicht nicht für den ersten Kauf (erste Käufe erst nach ein paar Tagen).
    for (const karte of lage.karten) {
      expect(karte.preis, karte.id).toBeGreaterThan(START_MONEY);
      expect(karte.genugGeld, karte.id).toBe(false);
      expect(karte.grund, karte.id).toBe('zu wenig Gold');
    }
    const vorher = nation.money;
    const eventsVorher = game.events.length;
    const kauf = kaufeShopAngebot(game, 'DE', 'wirtschaft');
    expect(kauf.ok).toBe(false);
    expect(kauf.reason).toContain('Zu wenig Gold');
    expect(nation.money).toBe(vorher);
    expect(nation.technologies).toHaveLength(0);
    expect(game.events).toHaveLength(eventsVorher);
  });

  it('Wirtschafts-Ausbau kostet Gold, erhoeht das Einkommen und meldet den Kauf', () => {
    const game = createTestGame();
    const nation = game.nations.DE;
    nation.money = 1000;
    const einkommenVorher = nationIncome(game, 'DE');
    const kauf = kaufeShopAngebot(game, 'DE', 'wirtschaft');
    expect(kauf.ok).toBe(true);
    expect(kauf.preis).toBe(800);
    expect(nation.money).toBe(200);
    expect(nation.technologies).toEqual(['shopWirtschaft']);
    expect(nationIncome(game, 'DE')).toBeGreaterThan(einkommenVorher);
    expect(nationIncome(game, 'DE')).toBe(Math.floor((einkommenVorher * 112) / 100));
    const event = game.events[game.events.length - 1];
    expect(event.type).toBe('economy');
    expect(event.text).toBe('Shop: Wirtschafts-Ausbau Stufe 1 gekauft (+12 % Gold pro Tag).');
    expect(meldungsStufe(event, 'DE')).toBe('wichtig');
    // Zweite Stufe kostet mehr.
    const lage = shopLage(game, 'DE');
    const karte = lage.karten.find((k) => k.id === 'wirtschaft')!;
    expect(karte.stufe).toBe(1);
    expect(karte.preis).toBe(1300);
  });

  it('Angriff, Rekrutierung und Verteidigung wirken sofort im Spielstand', () => {
    const game = createTestGame();
    const nation = game.nations.DE;
    nation.money = 5000;
    const angriffVorher = unitAttackMultiplier(nation.technologies, 'infantry');
    const bauVorher = unitBuildTicks(nation.technologies, 'battleship');
    const stadt = game.cities.berlin;
    const verteidigungVorher = defenseMultsFor(nation.technologies, stadt).infantry;

    expect(kaufeShopAngebot(game, 'DE', 'angriff').ok).toBe(true);
    expect(kaufeShopAngebot(game, 'DE', 'rekrutierung').ok).toBe(true);
    expect(kaufeShopAngebot(game, 'DE', 'verteidigung').ok).toBe(true);

    expect(unitAttackMultiplier(nation.technologies, 'infantry')).toBeCloseTo(angriffVorher * 1.1, 5);
    expect(unitBuildTicks(nation.technologies, 'battleship')).toBeLessThan(bauVorher);
    expect(defenseMultsFor(nation.technologies, stadt).infantry).toBeCloseTo(verteidigungVorher + 0.15, 5);
    expect(nation.technologies).toEqual(['shopAngriff', 'shopRekrutierung', 'shopVerteidigung']);
  });

  it('Gold gegen Macht ist einmalig und bringt sofort politische Macht', () => {
    const game = createTestGame();
    const nation = game.nations.DE;
    nation.money = 2000;
    nation.politicalPower = 100;
    const kauf = kaufeShopAngebot(game, 'DE', 'macht');
    expect(kauf.ok).toBe(true);
    expect(nation.money).toBe(1300);
    expect(nation.politicalPower).toBe(150);
    expect(nation.technologies).toEqual(['shopGoldMacht']);
    const nochmal = kaufeShopAngebot(game, 'DE', 'macht');
    expect(nochmal.ok).toBe(false);
    expect(nochmal.reason).toBe('Schon gekauft.');
    expect(nation.politicalPower).toBe(150);
    // Volle Macht wird nicht ueberschritten und nicht verkauft.
    const game2 = createTestGame();
    const nation2 = game2.nations.DE;
    nation2.money = 2000;
    nation2.politicalPower = MAX_POLITICAL_POWER;
    const kauf2 = kaufeShopAngebot(game2, 'DE', 'macht');
    expect(kauf2.ok).toBe(false);
    expect(nation2.money).toBe(2000);
    expect(nation2.politicalPower).toBe(MAX_POLITICAL_POWER);
  });

  it('Kaeufe ueberstehen Speichern und Laden', () => {
    const game = createTestGame();
    const nation = game.nations.DE;
    nation.money = 6000;
    nation.politicalPower = 100;
    expect(kaufeShopAngebot(game, 'DE', 'wirtschaft').ok).toBe(true);
    expect(kaufeShopAngebot(game, 'DE', 'wirtschaft').ok).toBe(true);
    expect(kaufeShopAngebot(game, 'DE', 'angriff').ok).toBe(true);
    expect(kaufeShopAngebot(game, 'DE', 'macht').ok).toBe(true);
    const geldNachher = nation.money;
    const geladen = deserializeGame(serializeGame(game));
    const nationGeladen = geladen.nations.DE;
    expect(nationGeladen.money).toBe(geldNachher);
    expect(nationGeladen.politicalPower).toBe(150);
    expect(nationGeladen.technologies).toEqual(['shopWirtschaft', 'shopWirtschaft', 'shopAngriff', 'shopGoldMacht']);
    const lage = shopLage(geladen, 'DE');
    expect(lage.karten.find((k) => k.id === 'wirtschaft')!.stufe).toBe(2);
    expect(lage.karten.find((k) => k.id === 'wirtschaft')!.preis).toBe(2100);
    expect(lage.karten.find((k) => k.id === 'macht')!.ausgebaut).toBe(true);
    expect(nationIncome(geladen, 'DE')).toBe(nationIncome(game, 'DE'));
  });

  it('Shop-Angebote tauchen nicht im Forschungs-Panel auf', () => {
    const game = createTestGame();
    const nation = game.nations.DE;
    nation.money = 5000;
    expect(kaufeShopAngebot(game, 'DE', 'wirtschaft').ok).toBe(true);
    const lage = forschungsLage(game, 'DE');
    expect(lage.techniken.some((t) => t.techId === 'shopWirtschaft')).toBe(false);
    expect(lage.erforscht).not.toContain('Wirtschafts-Ausbau');
    expect(forschungMoeglichkeit(game, 'DE', 'shopWirtschaft').enabled).toBe(false);
    const start = startResearch(game, 'DE', 'shopWirtschaft');
    expect(start.ok).toBe(false);
  });

  it('Preise: alle Stufen zusammen sind erst spaet in der Partie bezahlbar', () => {
    const gesamt = SHOP_ANGEBOTE.reduce((summe, angebot) => summe + angebot.preise.reduce((a, b) => a + b, 0), 0);
    expect(gesamt).toBeGreaterThan(20000);
    // Guenstigster Einstieg ab Tag 5-10 realistisch, nicht am ersten Tag.
    const kleinsterPreis = Math.min(...SHOP_ANGEBOTE.map((a) => a.preise[0]));
    expect(kleinsterPreis).toBeGreaterThanOrEqual(700);
    expect(kleinsterPreis).toBeLessThanOrEqual(900);
  });
});
