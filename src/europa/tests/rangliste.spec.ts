import {describe, expect, it} from 'vitest';
import {createGame} from '../core/state';
import type {GameSetup, GameState} from '../core/types';
import {nationIncome} from '../core/economy';
import {staedteAnzahl, truppenAnzahl} from '../game/spielende';
import {testSetup} from '../core/testFixture';
import {rangWert, rangliste} from '../game/rangliste';

function neuesSpiel(): GameState {
  return createGame(testSetup());
}

function vieleLaender(anzahl: number): GameSetup {
  const countries = Array.from({length: anzahl}, (_, index) => ({
    id: `L${index + 1}`,
    name: `Land ${String(index + 1).padStart(2, '0')}`,
    color: '#334455',
    cities: [{id: `stadt-${index + 1}`, name: `Stadt ${index + 1}`, population: 100000 + index * 1000}],
  }));
  return {
    countries,
    players: countries.map((country, index) => ({
      id: `p${index + 1}`,
      name: index === 0 ? 'Mensch' : `Bot ${index + 1}`,
      kind: index === 0 ? ('human' as const) : ('ai' as const),
      countryId: country.id,
    })),
  };
}

describe('Weltlage / Rangliste (rangliste.ts)', () => {
  it('funktioniert mit genau einer Nation', () => {
    const state = neuesSpiel();
    delete state.nations.FR;
    delete state.nations.PL;
    const lage = rangliste(state, 'DE');
    expect(lage.eintraege).toHaveLength(1);
    expect(lage.sichtbar).toHaveLength(1);
    expect(lage.eigene?.nationId).toBe('DE');
    expect(lage.eigene?.platz).toBe(1);
    expect(lage.eigene?.staedte).toBe(staedteAnzahl(state, 'DE'));
    expect(lage.eigene?.staedte).toBe(2);
    expect(lage.eigene?.truppen).toBe(truppenAnzahl(state, 'DE'));
    expect(lage.eigene?.einkommen).toBe(nationIncome(state, 'DE'));
    expect(lage.eigene?.verhaeltnis).toBe(1);
    expect(lage.kriege).toEqual([]);
    expect(lage.warnungen).toEqual([]);
  });

  it('zeigt bei vielen Nationen die ersten 10 plus die eigene Nation', () => {
    const state = createGame(vieleLaender(16));
    const lage = rangliste(state, 'L16');
    expect(lage.eintraege).toHaveLength(16);
    expect(lage.sichtbar).toHaveLength(11);
    expect(lage.sichtbar.slice(0, 10).map((eintrag) => eintrag.platz)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(lage.sichtbar.some((eintrag) => eintrag.nationId === 'L16')).toBe(true);
    expect(lage.eigene?.nationId).toBe('L16');
    // Absteigend sortiert.
    for (let i = 1; i < lage.eintraege.length; i++) {
      expect(lage.eintraege[i - 1].wert).toBeGreaterThanOrEqual(lage.eintraege[i].wert);
    }
    // Eigene Nation ist auch enthalten, wenn sie unter den ersten 10 steht.
    const obenId = lage.eintraege[0].nationId;
    const oben = rangliste(state, obenId);
    expect(oben.sichtbar).toHaveLength(10);
    expect(oben.sichtbar.filter((eintrag) => eintrag.nationId === obenId)).toHaveLength(1);
  });

  it('sortiert Gleichstand nach Name, ohne Warnungen, und haelt die eigene Nation auch ohne Staedte', () => {
    // Drei voellig gleiche Laender: gleiche Staedte, Truppen und kein Hafen/Flughafen.
    const gleich = createGame({
      countries: [
        {id: 'AA', name: 'Alpha', color: '#111111', cities: [{id: 'a1', name: 'A1', population: 100000}]},
        {id: 'BB', name: 'Beta', color: '#222222', cities: [{id: 'b1', name: 'B1', population: 100000}]},
        {id: 'CC', name: 'Gamma', color: '#333333', cities: [{id: 'c1', name: 'C1', population: 100000}]},
      ],
      players: [
        {id: 'p1', name: 'Anna', kind: 'human', countryId: 'BB'},
        {id: 'p2', name: 'Bot 1', kind: 'ai', countryId: 'AA'},
        {id: 'p3', name: 'Bot 2', kind: 'ai', countryId: 'CC'},
      ],
    });
    const lage = rangliste(gleich, 'BB');
    expect(lage.eintraege).toHaveLength(3);
    expect(lage.eintraege.every((eintrag) => eintrag.wert === lage.eintraege[0].wert)).toBe(true);
    // Gleiche Werte: Reihenfolge nach Name.
    expect(lage.eintraege.map((eintrag) => eintrag.name)).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(lage.eintraege.map((eintrag) => eintrag.platz)).toEqual([1, 2, 3]);
    expect(lage.eigene?.platz).toBe(2);
    expect(lage.warnungen).toEqual([]);

    // Eigene Nation verliert alle Staedte: bleibt in der Liste, andere Nationen fuehren.
    const state = neuesSpiel();
    for (const city of Object.values(state.cities)) {
      if (city.ownerId === 'DE') city.ownerId = 'FR';
    }
    const ohne = rangliste(state, 'DE');
    expect(ohne.eigene?.nationId).toBe('DE');
    expect(ohne.eigene?.staedte).toBe(0);
    expect(ohne.sichtbar.some((eintrag) => eintrag.nationId === 'DE')).toBe(true);
    expect(ohne.eigene?.platz).toBe(3);
  });

  it('liefert je Nation die Werte aus dem Spielstand', () => {
    const state = neuesSpiel();
    state.cities.berlin.units = {infantry: 10, tank: 4};
    state.cities.hamburg.units = {infantry: 5};
    state.nations.DE.politicalPower = 77;
    state.nations.FR.color = '#123456';
    state.relations['DE|FR'] = {...state.relations['DE|FR'], status: 'allied'};
    state.relations['DE|PL'] = {...state.relations['DE|PL'], status: 'war'};
    const lage = rangliste(state, 'DE');
    for (const eintrag of lage.eintraege) {
      expect(eintrag.staedte).toBe(staedteAnzahl(state, eintrag.nationId));
      expect(eintrag.truppen).toBe(truppenAnzahl(state, eintrag.nationId));
      expect(eintrag.einkommen).toBe(nationIncome(state, eintrag.nationId));
      expect(eintrag.macht).toBe(Math.floor(state.nations[eintrag.nationId].politicalPower));
      expect(eintrag.wert).toBe(rangWert(eintrag.staedte, eintrag.truppen, eintrag.einkommen));
    }
    const de = lage.eintraege.find((eintrag) => eintrag.nationId === 'DE');
    expect(de?.truppen).toBe(19);
    expect(de?.macht).toBe(77);
    expect(de?.buendnispartner).toEqual(['Frankreich']);
    expect(de?.imKrieg).toBe(true);
    expect(de?.kriegsGegner).toEqual(['PL']);
    expect(de?.verhaeltnis).toBe(1);
    const pl = lage.eintraege.find((eintrag) => eintrag.nationId === 'PL');
    expect(pl?.verhaeltnis).toBeCloseTo((pl?.wert ?? 0) / (de?.wert ?? 1), 6);
  });

  it('listet Kriege mit eigener Nation zuerst', () => {
    const state = neuesSpiel();
    state.relations['FR|PL'] = {...state.relations['FR|PL'], status: 'war'};
    state.relations['DE|PL'] = {...state.relations['DE|PL'], status: 'war'};
    const lage = rangliste(state, 'DE');
    expect(lage.kriege).toHaveLength(2);
    expect(lage.kriege[0].eigene).toBe(true);
    expect(lage.kriege[0].aId).toBe('DE');
    expect(lage.kriege[0].bId).toBe('PL');
    expect(lage.kriege[1].eigene).toBe(false);
    expect(lage.kriege[1].aId).toBe('FR');
    expect(lage.kriege[1].bId).toBe('PL');
  });

  it('meldet Angriff, Krieg und doppelt so starke Nachbarn, hoechstens 3 Hinweise', () => {
    const state = neuesSpiel();
    state.relations['DE|FR'] = {...state.relations['DE|FR'], status: 'war'};
    state.battles.push({
      id: 'b1',
      cityId: 'berlin',
      attackerId: 'FR',
      defenderId: 'DE',
      attackerUnits: {infantry: 1},
      defenderUnits: {infantry: 1},
      attackerMults: {infantry: 1, tank: 1, artillery: 1, aircraft: 1, battleship: 1},
      defenderMults: {infantry: 1, tank: 1, artillery: 1, aircraft: 1, battleship: 1},
      attackerCarry: 0,
      defenderCarry: 0,
      round: 1,
      startTick: state.tick,
    });
    state.cities.paris.units = {infantry: 45};
    state.cities.lyon.units = {infantry: 25};
    // Polen ist Nachbar (Berlin-Warschau) und hat mehr als doppelt so viele Truppen.
    state.cities.warschau.units = {infantry: 70};
    state.cities.danzig.units = {};
    const lage = rangliste(state, 'DE');
    expect(lage.warnungen.length).toBeLessThanOrEqual(3);
    const texte = lage.warnungen.map((warnung) => warnung.text);
    expect(texte).toContain('Frankreich hat dich angegriffen.');
    expect(texte).toContain('Nachbar Polen hat 2x deine Truppen.');
    expect(texte.some((text) => text.startsWith('Frankreich hat dich angegriffen'))).toBe(true);
    // Frankreich ist kein direkter Nachbar (Berlin-Paris schon): eigener Kriegshinweis bleibt.
    expect(lage.warnungen[0].nationId).toBe('FR');
  });
});
