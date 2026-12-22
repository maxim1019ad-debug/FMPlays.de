// Europa-Krone – Tests fuer Gefechte v4.3 (reine Auswertung, Kampfdarstellung, Schild-Bevorzugung).
import {describe, expect, it} from 'vitest';
import {applyCommand, stepTick} from '../core/state';
import {createTestGame} from '../core/testFixture';
import {gefechteImTick, gefechtsVorzustand, type GefechtEintrag} from '../game/gefechte';
import {GEFECHTS_TON, neueEreignisseSeit, tonFuerEreignisse} from '../audio/ereignisse';
import {TON_ARTEN} from '../audio/toene';
import {
  GEFECHT_ANLAUF_M,
  GEFECHT_ANLAUF_MS,
  GEFECHT_DAUER_MS,
  GEFECHT_ERGEBNIS_MS,
  GEFECHT_TREFFER_M,
  MAX_WOLKEN,
  WOLKE_LEBEN_MS,
  anlaufFortschritt,
  kaempferPositionen,
  verteidigerVersatzZ,
  wolkeGroesse,
  wolkenAktiv,
  wolkenEntstanden,
} from '../world/gefecht3d';
import {waehleSichtbareLabels, type LabelKandidat} from '../world/staedteLabels';
import type {GameEvent, GameState, UnitCount} from '../core/types';

function kandidat(index: number, wichtigkeit: number, x: number): LabelKandidat {
  return {index, x, y: 300, links: 0, rechts: 80, hoehe: 24, wichtigkeit};
}

/** Krieg Deutschland–Frankreich mit Angriff von Berlin auf Paris (0 Tage Rest). */
function angriffLage(angreifer: UnitCount, verteidiger: UnitCount, angreiferLand: 'DE' | 'FR' = 'DE'): GameState {
  const game = createTestGame();
  game.nations.DE.money = 10000;
  game.nations.DE.manpower = 100000;
  expect(applyCommand(game, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok).toBe(true);
  game.cities.berlin.units = {...(angreiferLand === 'DE' ? angreifer : verteidiger)};
  game.cities.paris.units = {...(angreiferLand === 'DE' ? verteidiger : angreifer)};
  game.missions.push({
    id: 'm-test',
    nationId: angreiferLand,
    kind: 'attack',
    fromCityId: angreiferLand === 'DE' ? 'berlin' : 'paris',
    toCityId: angreiferLand === 'DE' ? 'paris' : 'berlin',
    units: {...angreifer},
    ticksLeft: 1,
    totalTicks: 1,
  });
  return game;
}

function tickMitGefechten(game: GameState, humanNationId: string): GefechtEintrag[] {
  const vorher = gefechtsVorzustand(game, humanNationId);
  const letztes = game.events[game.events.length - 1];
  stepTick(game);
  const ereignisse = neueEreignisseSeit(game.events, letztes);
  return gefechteImTick(game, humanNationId, vorher, ereignisse);
}

describe('Gefechte v4.3: Auswertung nach dem Tick', () => {
  it('ohne eigene Angriffe und ohne fremde Angriffe gibt es keine Gefechte', () => {
    const state = createTestGame();
    const vorher = gefechtsVorzustand(state, 'DE');
    stepTick(state);
    expect(gefechteImTick(state, 'DE', vorher, [])).toEqual([]);
    expect(gefechteImTick(state, null, vorher, [])).toEqual([]);
  });

  it('eigener Angriff gewinnt: Kampf, Eroberung, Toene Angriff + Treffer + Eroberung', () => {
    const game = angriffLage({infantry: 30}, {infantry: 1});
    const gefechte = tickMitGefechten(game, 'DE');
    expect(game.cities.paris.ownerId).toBe('DE');
    const g = gefechte.find((e) => e.cityId === 'paris')!;
    expect(g).toMatchObject({
      seite: 'eigen',
      angreiferId: 'DE',
      verteidigerId: 'FR',
      kampf: true,
      erobert: true,
      besitzerNachher: 'DE',
      schlachtLaeuft: false,
    });
    expect(g.toene).toEqual(['angriff', 'treffer', 'eroberung']);
    // Die Schluessel passen auf vorhandene Tonarten (Eroberung = Glocke, kein neuer Ton).
    for (const ton of g.toene) expect(TON_ARTEN).toContain(GEFECHTS_TON[ton]);
    expect(GEFECHTS_TON.eroberung).toBe('glocke');
  });

  it('eigener Angriff wird abgewehrt: Stadt bleibt, Kampf, Toene Angriff + Treffer + Verlust', () => {
    const game = angriffLage({infantry: 1}, {infantry: 40});
    const gefechte = tickMitGefechten(game, 'DE');
    expect(game.cities.paris.ownerId).toBe('FR');
    const g = gefechte.find((e) => e.cityId === 'paris')!;
    expect(g.kampf).toBe(true);
    expect(g.erobert).toBe(false);
    expect(g.besitzerNachher).toBe('FR');
    expect(g.toene).toEqual(['angriff', 'treffer', 'verlust']);
  });

  it('eigener Angriff ohne Verteidiger: Stadt faellt sofort, kein Kampf, Toene Angriff + Eroberung', () => {
    const game = angriffLage({infantry: 10}, {});
    const gefechte = tickMitGefechten(game, 'DE');
    expect(game.cities.paris.ownerId).toBe('DE');
    const g = gefechte.find((e) => e.cityId === 'paris')!;
    expect(g.kampf).toBe(false);
    expect(g.erobert).toBe(true);
    expect(g.toene).toEqual(['angriff', 'eroberung']);
  });

  it('eigene Schlacht laeuft weiter (Runde 2): Kampf, noch kein Ergebnis-Ton; die entscheidende Runde bringt die Eroberung', () => {
    const game = angriffLage({infantry: 30}, {infantry: 1});
    const erste = tickMitGefechten(game, 'DE');
    expect(erste.find((e) => e.cityId === 'paris')).toBeDefined();
    // Zweite Runde von Hand: die Schlacht laeuft weiter, die Stadt bleibt vorerst beim Verteidiger.
    game.battles.push({
      id: 'b-weiter',
      cityId: 'lyon',
      attackerId: 'DE',
      defenderId: 'FR',
      attackerUnits: {infantry: 10},
      defenderUnits: {infantry: 4},
      attackerMults: {infantry: 1, tank: 1, artillery: 1, aircraft: 1, battleship: 1},
      defenderMults: {infantry: 1, tank: 1, artillery: 1, aircraft: 1, battleship: 1},
      attackerCarry: 0,
      defenderCarry: 0,
      round: 1,
      startTick: game.tick - 1,
    });
    const vorher = gefechtsVorzustand(game, 'DE');
    expect(vorher.eigeneSchlachten).toContain('lyon');
    const laeuft = game.battles.find((b) => b.id === 'b-weiter')!;
        const letztes = game.events[game.events.length - 1];
    stepTick(game);
    const weiter = gefechteImTick(game, 'DE', vorher, neueEreignisseSeit(game.events, letztes)).find((e) => e.cityId === 'lyon')!;
    expect(weiter.kampf).toBe(true);
    expect(weiter.erobert).toBe(false);
    expect(weiter.schlachtLaeuft).toBe(true);
    expect(weiter.toene).toEqual(['treffer']);
  });

  it('fremder Angriff auf unsere Stadt: Verlust, Kampf, Toene Angriff + Treffer + Verlust', () => {
    const game = angriffLage({infantry: 30}, {infantry: 1}, 'FR');
    const gefechte = tickMitGefechten(game, 'DE');
    expect(game.cities.berlin.ownerId).toBe('FR');
    const g = gefechte.find((e) => e.cityId === 'berlin')!;
    expect(g).toMatchObject({
      seite: 'fremd',
      angreiferId: 'FR',
      verteidigerId: 'DE',
      kampf: true,
      erobert: true,
      besitzerNachher: 'FR',
    });
    expect(g.toene).toEqual(['angriff', 'treffer', 'verlust']);
  });
});

describe('Gefecht-Darstellung v4.3: Anlauf, Staub, Dauer', () => {
  it('Verteidiger laufen von Norden an und treffen nach GEFECHT_ANLAUF_MS ein', () => {
    expect(anlaufFortschritt(0)).toBe(0);
    expect(anlaufFortschritt(GEFECHT_ANLAUF_MS)).toBe(1);
    expect(anlaufFortschritt(GEFECHT_ANLAUF_MS / 2)).toBeCloseTo(0.5, 5);
    expect(verteidigerVersatzZ(0)).toBeCloseTo(-GEFECHT_ANLAUF_M, 5);
    expect(verteidigerVersatzZ(GEFECHT_ANLAUF_MS)).toBeCloseTo(-GEFECHT_TREFFER_M, 5);
    // 4 Angreifer an der Stadtmitte, 4 Verteidiger kommen von Norden (negatives z).
    const pos = kaempferPositionen(0);
    expect(pos).toHaveLength(8);
    expect(pos.filter((p) => p.seite === 0)).toHaveLength(4);
    expect(pos.filter((p) => p.seite === 1)).toHaveLength(4);
    for (const p of pos.filter((q) => q.seite === 0)) expect(Math.abs(p.dz)).toBeLessThan(0.2);
    for (const p of pos.filter((q) => q.seite === 1)) expect(p.dz).toBeLessThan(-1.5);
    const treffer = kaempferPositionen(GEFECHT_ANLAUF_MS);
    for (const p of treffer.filter((q) => q.seite === 1)) expect(p.dz).toBeLessThan(-0.2);
  });

  it('Staubwolken: hoechstens MAX_WOLKEN = 20, jede vergeht wieder, am Ende ist nichts mehr da', () => {
    expect(MAX_WOLKEN).toBe(20);
    expect(wolkenEntstanden(0)).toBe(0);
    let maximum = 0;
    for (let t = 0; t <= GEFECHT_DAUER_MS + 100; t += 10) {
      const anzahl = wolkenAktiv(t);
      expect(anzahl).toBeLessThanOrEqual(MAX_WOLKEN);
      expect(wolkenEntstanden(t)).toBeLessThanOrEqual(MAX_WOLKEN);
      maximum = Math.max(maximum, anzahl);
    }
    expect(maximum).toBeGreaterThan(3);
    expect(wolkeGroesse(-1)).toBe(0);
    expect(wolkeGroesse(0)).toBeGreaterThan(0);
    expect(wolkeGroesse(WOLKE_LEBEN_MS)).toBe(0);
    expect(wolkenAktiv(GEFECHT_DAUER_MS)).toBe(0);
    // Das Gefecht ist nach 1 bis 2 s vorbei; das Ergebnis kommt vorher.
    expect(GEFECHT_ERGEBNIS_MS).toBeGreaterThan(GEFECHT_ANLAUF_MS);
    expect(GEFECHT_DAUER_MS).toBeGreaterThanOrEqual(1000);
    expect(GEFECHT_DAUER_MS).toBeLessThanOrEqual(2000);
  });
});

describe('Ereignis-Toene v4.3: Verlust fuer den Verteidiger', () => {
  it('Eroberung unserer Stadt klingt als Verlust, eigene Eroberung als Glocke', () => {
    const verloren: GameEvent[] = [
      {tick: 1, type: 'capture', text: 'Polen erobert Berlin von Deutschland.', actorId: 'PL', targetId: 'DE'},
    ];
    expect(tonFuerEreignisse(verloren, 'DE')).toEqual(['verlust']);
    const eigene: GameEvent[] = [
      {tick: 1, type: 'capture', text: 'Deutschland erobert Posen von Polen.', actorId: 'DE', targetId: 'PL'},
    ];
    expect(tonFuerEreignisse(eigene, 'DE')).toEqual(['glocke']);
  });
});

describe('Schild-Bevorzugung v4.3: Stadt im Gefecht wird zuerst gesetzt', () => {
  it('ohne Bevorzugung gewinnt das wichtigere Schild, mit Bevorzugung die Gefechts-Stadt', () => {
    const kandidaten = [kandidat(1, 9, 100), kandidat(5, 1, 100)];
    expect(waehleSichtbareLabels(kandidaten, {links: 0, rechts: 400, oben: 0, unten: 600}, 1)).toEqual([1]);
    expect(waehleSichtbareLabels(kandidaten, {links: 0, rechts: 400, oben: 0, unten: 600}, 1, undefined, new Set([5]))).toEqual([5]);
  });
});
