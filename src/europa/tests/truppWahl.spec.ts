import {describe, expect, it} from 'vitest';
import type {GameState, UnitCount} from '../core/types';
import {createRelation, relationKey} from '../core/diplomacy';
import {getLandNeighbors} from '../data/adjacency';
import {
  TRUPP_FREMD_HINWEIS,
  truppAnzahl,
  truppEinheitWaehlen,
  truppQuelleWaehlen,
  truppStartErlaubt,
  type TruppQuelle,
} from '../game/truppWahl';
import {baueGleichfarbenGrenzen, GLEICHFARBEN_GRENZE_Y, type BrettLand} from '../world/brett';
import {gleichfarbigeNachbarn} from '../world/landFarben';
import {TRUPP_GRUPPE_MAX, truppFiguren, truppGruppeVersatz} from '../world/staedteTruppen';

function mockState(): GameState {
  const state = {
    tick: 0,
    nations: {
      FR: {id: 'FR', name: 'Frankreich', active: true},
      DE: {id: 'DE', name: 'Deutschland', active: true},
      IT: {id: 'IT', name: 'Italien', active: true},
      ES: {id: 'ES', name: 'Spanien', active: false},
    },
    relations: {},
    cities: {
      paris: {id: 'paris', ownerId: 'FR'},
      lyon: {id: 'lyon', ownerId: 'FR'},
      berlin: {id: 'berlin', ownerId: 'DE'},
      rom: {id: 'rom', ownerId: 'IT'},
    },
  } as unknown as GameState;
  const buendnis = createRelation('FR', 'IT');
  buendnis.status = 'allied';
  state.relations[relationKey('FR', 'IT')] = buendnis;
  return state;
}

describe('Truppwahl v7.5 (nur eigenes/verbuendetes Land, Anzahl, Art)', () => {
  it('Start nur im eigenen oder verbuendeten Land erlaubt, fremdes Land nicht', () => {
    const state = mockState();
    expect(truppStartErlaubt(state, 'FR', 'FR')).toBe(true);
    expect(truppStartErlaubt(state, 'FR', 'IT')).toBe(true);
    expect(truppStartErlaubt(state, 'FR', 'DE')).toBe(false);
    expect(truppStartErlaubt(state, 'FR', null)).toBe(false);
    expect(truppStartErlaubt(state, 'FR', 'ES')).toBe(false);
  });

  it('Quelle: angetippte eigene Stadt, sonst naechste eigene Stadt im Land oder Verbuendetenland', () => {
    const state = mockState();
    const eigene: TruppQuelle[] = [
      {id: 'paris', countryId: 'FR', x: 0, z: 0},
      {id: 'lyon', countryId: 'FR', x: 10, z: 0},
    ];
    const fremd = truppQuelleWaehlen(state, 'FR', 'DE', null, eigene, {x: 0, z: 0});
    expect(fremd).toEqual({ok: false, reason: TRUPP_FREMD_HINWEIS});
    expect(TRUPP_FREMD_HINWEIS).toBe('Nur im eigenen oder verbündeten Land möglich');
    expect(truppQuelleWaehlen(state, 'FR', 'FR', 'lyon', eigene, {x: 0, z: 0})).toEqual({ok: true, fromCityId: 'lyon'});
    expect(truppQuelleWaehlen(state, 'FR', 'FR', null, eigene, {x: 8, z: 0})).toEqual({ok: true, fromCityId: 'lyon'});
    expect(truppQuelleWaehlen(state, 'FR', 'FR', null, eigene, {x: 1, z: 0})).toEqual({ok: true, fromCityId: 'paris'});
    // Verbuendetes Land: naechste eigene Stadt zum Tipp-Punkt.
    expect(truppQuelleWaehlen(state, 'FR', 'IT', null, eigene, {x: 9, z: 0})).toEqual({ok: true, fromCityId: 'lyon'});
    // Ohne eigene Stadt kein Start.
    expect(truppQuelleWaehlen(state, 'FR', 'FR', null, [], {x: 0, z: 0}).ok).toBe(false);
  });

  it('Anzahl bleibt zwischen 1 und Bestand (0 ohne Bestand)', () => {
    expect(truppAnzahl(5, 99)).toBe(5);
    expect(truppAnzahl(5, 0)).toBe(1);
    expect(truppAnzahl(5, -3)).toBe(1);
    expect(truppAnzahl(5, 3.4)).toBe(3);
    expect(truppAnzahl(5, Number.NaN)).toBe(1);
    expect(truppAnzahl(0, 4)).toBe(0);
    expect(truppAnzahl(-2, 1)).toBe(0);
  });

  it('Einheitenart: Wunsch wenn Bestand da, sonst erste Art mit Bestand', () => {
    const city = {units: {infantry: 0, tank: 4, artillery: 2} as UnitCount};
    expect(truppEinheitWaehlen(city, 'artillery')).toEqual({unit: 'artillery', max: 2});
    expect(truppEinheitWaehlen(city, 'infantry')).toEqual({unit: 'tank', max: 4});
    expect(truppEinheitWaehlen(city)).toEqual({unit: 'tank', max: 4});
    expect(truppEinheitWaehlen({units: {} as UnitCount}, 'tank')).toEqual({unit: 'tank', max: 0});
  });
});

describe('Trupp-Gruppen v7.5 (eine Figur-Gruppe je Stadt statt vieler Figuren)', () => {
  it('hoechstens 3 Figuren je Trupp-Symbol', () => {
    expect(TRUPP_GRUPPE_MAX).toBe(3);
    expect(truppFiguren({infantry: 50}, true)).toEqual(['infantry']);
    const alle = truppFiguren({infantry: 10, tank: 5, artillery: 3, aircraft: 2, battleship: 1}, true);
    expect(alle.length).toBe(3);
    expect(new Set(alle).size).toBe(3);
    expect(truppFiguren({infantry: 50}, false)).toEqual([]);
    expect(truppFiguren({}, true).length).toBe(1);
    expect(truppGruppeVersatz(0)).toEqual([]);
    expect(truppGruppeVersatz(1).length).toBe(1);
    expect(truppGruppeVersatz(2).length).toBe(2);
    expect(truppGruppeVersatz(3).length).toBe(3);
    expect(truppGruppeVersatz(99).length).toBe(3);
  });
});

describe('Gleichfarbige Nachbarn v7.5 (helle, gestrichelte Trennlinie)', () => {
  it('erkennt Nachbarlaender mit gleichem Besitzer', () => {
    const nachbar = getLandNeighbors('de').find((n) => n.toLowerCase() !== 'de');
    expect(nachbar).toBeTruthy();
    const n = nachbar!.toUpperCase();
    const markiert = gleichfarbigeNachbarn({
      DE: {besitzer: 'FR'},
      [n]: {besitzer: 'FR'},
    });
    expect(markiert).toContain('DE');
    expect(markiert).toContain(n);
    const getrennt = gleichfarbigeNachbarn({
      DE: {besitzer: 'FR'},
      [n]: {besitzer: 'DE'},
    });
    expect(getrennt).not.toContain('DE');
    expect(getrennt).not.toContain(n);
    expect(gleichfarbigeNachbarn({DE: {besitzer: null}})).toEqual([]);
  });

  it('baut gestrichelte Linien nur fuer markierte Laender, oberhalb des Eroberer-Rands', () => {
    const ring = [
      {x: 0, z: 0},
      {x: 6, z: 0},
      {x: 6, z: 4},
      {x: 0, z: 4},
    ];
    const land: BrettLand = {id: 'DE', name: 'Deutschland', farbe: '#fff', pfad: '', ringe: [ring]};
    const geo = baueGleichfarbenGrenzen([land], new Set(['DE']));
    const pos = geo.getAttribute('position');
    expect(pos.count).toBeGreaterThan(0);
    for (let i = 0; i < pos.count; i++) expect(pos.getY(i)).toBeCloseTo(GLEICHFARBEN_GRENZE_Y);
    const index = geo.getIndex();
    expect(index).not.toBeNull();
    expect(index!.count % 6).toBe(0);
    expect(GLEICHFARBEN_GRENZE_Y).toBeGreaterThan(0.052);
    const leer = baueGleichfarbenGrenzen([land], new Set());
    expect(leer.getAttribute('position').count).toBe(0);
    geo.dispose();
    leer.dispose();
  });
});
