import {describe, expect, it} from 'vitest';
import {applyCommand, stepTick} from '../core/state';
import {createTestGame} from '../core/testFixture';
import {armeLage, bauLage, eigeneStaedte} from '../game/panelModel';

function testGame() {
  const game = createTestGame();
  return {game, nation: game.nations.DE};
}

describe('Bau-Panel (panelModel.bauLage)', () => {
  it('listet eigene Städte mit Hauptstadt zuerst, Stufe und Ausbaukosten', () => {
    const {game} = testGame();
    const lage = bauLage(game, 'DE');
    expect(lage.staedte.map((s) => s.cityId)).toEqual(['berlin', 'hamburg']);
    expect(lage.staedte[0].isCapital).toBe(true);
    expect(lage.staedte[0].level).toBe(1);
    expect(lage.staedte[0].upgrade.cost).toBe(240);
    expect(lage.staedte[0].upgrade.enabled).toBe(true);
    expect(lage.staedte[0].auftraege).toEqual([]);
    expect(lage.auftraegeGesamt).toBe(0);
  });

  it('sperrt den Ausbau bei zu wenig Geld und nennt den Grund', () => {
    const {game, nation} = testGame();
    nation.money = 10;
    const lage = bauLage(game, 'DE');
    expect(lage.staedte[0].upgrade.enabled).toBe(false);
    expect(lage.staedte[0].upgrade.reason).toContain('Nicht genug Geld');
  });

  it('zeigt laufende Baustellen je Einheitentyp mit Restzeit und Fortschritt', () => {
    const {game, nation} = testGame();
    nation.money = 10000;
    nation.manpower = 10000;
    expect(applyCommand(game, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'infantry', count: 2}).ok).toBe(true);
    expect(applyCommand(game, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'tank', count: 1}).ok).toBe(true);
    stepTick(game);
    const lage = bauLage(game, 'DE');
    expect(lage.auftraegeGesamt).toBe(3);
    const auftraege = lage.staedte[0].auftraege;
    expect(auftraege.map((a) => a.unit)).toEqual(['infantry', 'tank']);
    // Infanterie: 2 Ticks Bauzeit, nach 1 Tick noch 1 übrig -> 50 %.
    expect(auftraege[0]).toMatchObject({anzahl: 2, ticksLeft: 1, totalTicks: 2, prozent: 50});
    // Panzer: 3 Ticks Bauzeit, nach 1 Tick noch 2 übrig -> 33 %.
    expect(auftraege[1]).toMatchObject({anzahl: 1, ticksLeft: 2, totalTicks: 3, prozent: 33});
    expect(lage.staedte[1].auftraege).toEqual([]);
  });

  it('meldet keine Stadt, wenn die Nation keine besitzt', () => {
    const {game} = testGame();
    expect(eigeneStaedte(game, 'XX')).toEqual([]);
    expect(bauLage(game, 'XX')).toEqual({staedte: [], auftraegeGesamt: 0});
  });
});

describe('Armee-Panel (panelModel.armeLage)', () => {
  it('schlüsselt Truppen nach Stadt und Einheitentyp auf und summiert sie', () => {
    const {game} = testGame();
    const lage = armeLage(game, 'DE');
    expect(lage.gesamt).toBe(30);
    expect(lage.staedte.map((s) => s.cityId)).toEqual(['berlin', 'hamburg']);
    const einheiten = lage.staedte[0].einheiten;
    expect(einheiten.length).toBeGreaterThan(0);
    expect(einheiten.every((e) => e.anzahl > 0)).toBe(true);
    expect(einheiten.reduce((sum, e) => sum + e.anzahl, 0)).toBe(lage.staedte[0].gesamt);
    expect(lage.staedte.reduce((sum, s) => sum + s.gesamt, 0)).toBe(lage.gesamt);
  });

  it('zeigt Rekrutierung mit Restzeit und die Bauangebote aus uiModel', () => {
    const {game} = testGame();
    expect(applyCommand(game, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'artillery', count: 1}).ok).toBe(true);
    const lage = armeLage(game, 'DE');
    expect(lage.staedte[0].auftraege).toHaveLength(1);
    expect(lage.staedte[0].auftraege[0]).toMatchObject({unit: 'artillery', anzahl: 1, ticksLeft: 3, totalTicks: 3, prozent: 0});
    const offers = lage.staedte[0].offers;
    expect(offers.map((o) => o.unit)).toEqual(['infantry', 'tank', 'artillery', 'aircraft', 'battleship']);
    expect(offers.every((o) => o.ticks > 0 && o.money > 0 && o.manpower > 0)).toBe(true);
  });

  it('sperrt Baubuttons mit Grund bei zu wenig Geld oder fehlendem Hafen', () => {
    const {game, nation} = testGame();
    nation.money = 10;
    const arm = armeLage(game, 'DE').staedte[0];
    expect(arm.offers.every((o) => !o.enabled && Boolean(o.reason))).toBe(true);
    expect(arm.offers.filter((o) => !o.missingHarbor && !o.missingAirport).every((o) => o.missingMoney && o.reason?.includes('Nicht genug Geld'))).toBe(true);
    nation.money = 10000;
    nation.manpower = 100000;
    const hamburg = game.cities.hamburg;
    hamburg.airport = false;
    const stadt = armeLage(game, 'DE').staedte.find((s) => s.cityId === 'hamburg');
    expect(stadt?.offers.find((o) => o.unit === 'aircraft')).toMatchObject({enabled: false, missingAirport: true});
    expect(stadt?.offers.find((o) => o.unit === 'aircraft')?.reason).toContain('Flughafen');
  });
});
