import {describe, expect, it} from 'vitest';
import {cityDefenseBonusPct} from '../core/balance';
import {applyCommand, createGame} from '../core/state';
import {buildGameSetup, HUMAN_PLAYER_ID} from '../game/setup';
import {angriffVorschau, kriegsstrafeLage, stadtVerteidigung} from '../game/kriegslage';

function deSpiel() {
  return createGame(buildGameSetup('DE'));
}

describe('Kriegslage v7.6 (Verteidigung sichtbar, Kriegsstrafe, Angriffschance)', () => {
  it('Stadtverteidigung zeigt Einheiten, Basis-Bonus, Shop-Bonus und Staerke', () => {
    const state = deSpiel();
    const basis = stadtVerteidigung(state, 'DE', 'c51');
    expect(basis).not.toBeNull();
    expect(basis!.anzahl).toBe(12);
    expect(basis!.einheiten).toEqual({infantry: 12});
    expect(basis!.basisPct).toBe(cityDefenseBonusPct(state.cities.c51.defense, state.cities.c51.level));
    expect(basis!.techPct).toBe(0);
    expect(basis!.gesamtPct).toBe(basis!.basisPct);
    expect(basis!.staerke).toBeGreaterThan(0);

    // Shop-Verteidigung (+15 %) erhoeht Bonus und Staerke im Stadtpanel und im Kampf.
    state.nations.DE.technologies.push('shopVerteidigung');
    const mitShop = stadtVerteidigung(state, 'DE', 'c51')!;
    expect(mitShop.techPct).toBe(15);
    expect(mitShop.gesamtPct).toBe(basis!.basisPct + 15);
    expect(mitShop.staerke).toBeGreaterThan(basis!.staerke);

    // Mehr Einheiten erhoehen die Staerke.
    state.cities.c51.units = {infantry: 13};
    const mehr = stadtVerteidigung(state, 'DE', 'c51')!;
    expect(mehr.anzahl).toBe(13);
    expect(mehr.staerke).toBeGreaterThan(mitShop.staerke);
    expect(stadtVerteidigung(state, 'DE', 'gibt-es-nicht')).toBeNull();
  });

  it('Kriegsstrafe: erster Krieg gratis, jeder weitere senkt das Einkommen', () => {
    const state = deSpiel();
    state.nations.DE.politicalPower = 300;
    const offen = kriegsstrafeLage(state, 'DE', 'FR');
    expect(offen.kriege).toBe(0);
    expect(offen.jetztPct).toBe(0);
    expect(offen.nachPct).toBe(0);
    expect(offen.text).toContain('erste Krieg ist gratis');

    expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'declareWar', targetNationId: 'FR'}).ok).toBe(true);
    const imKrieg = kriegsstrafeLage(state, 'DE', 'FR');
    expect(imKrieg.kriege).toBe(1);
    expect(imKrieg.jetztPct).toBe(0);
    expect(imKrieg.nachPct).toBe(0);

    const zweiter = kriegsstrafeLage(state, 'DE', 'PL');
    expect(zweiter.kriege).toBe(1);
    expect(zweiter.jetztPct).toBe(0);
    expect(zweiter.nachPct).toBe(20);
    expect(zweiter.text).toContain('20 %');

    expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'declareWar', targetNationId: 'PL'}).ok).toBe(true);
    const danach = kriegsstrafeLage(state, 'DE', 'PL');
    expect(danach.kriege).toBe(2);
    expect(danach.jetztPct).toBe(20);
    expect(danach.text).toContain('20 %');
  });

  it('Angriffsvorschau nennt beste Nachbarstadt und Verhaeltnis inkl. Verteidigungs-Bonus', () => {
    const state = deSpiel();
    state.cities.c326.units = {infantry: 12}; // Dresden an Tschechien
    const vorschau = angriffVorschau(state, 'DE', 'CZ');
    expect(vorschau).not.toBeNull();
    expect(vorschau!.fromCityId).toBe('c326');
    expect(vorschau!.toCityId).toBe('c185'); // Liberec
    expect(vorschau!.anzahl).toBe(12);
    expect(vorschau!.meineStaerke).toBeGreaterThan(0);
    expect(vorschau!.gegnerStaerke).toBeGreaterThan(0);
    expect(typeof vorschau!.verhaeltnisText).toBe('string');

    // Verteidigungs-Bonus der Zielstadt erhoeht die Gegenstaerke.
    state.nations.CZ.technologies.push('shopVerteidigung');
    const mitBonus = angriffVorschau(state, 'DE', 'CZ')!;
    expect(mitBonus.gegnerStaerke).toBeGreaterThan(vorschau!.gegnerStaerke);
    expect(angriffVorschau(state, 'DE', 'XX')).toBeNull();
  });
});
