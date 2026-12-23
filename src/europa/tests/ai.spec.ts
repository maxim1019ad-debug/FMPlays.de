import {describe, expect, it} from 'vitest';
import {CITY_UPGRADE_MANPOWER_COST, START_MONEY, UNIT_TYPES, totalUnits} from '../core/balance';
import {createGame, serializeGame, stepTick} from '../core/state';
import type {GameState} from '../core/types';
import {runAiTurn} from '../game/ai';
import {buildGameSetup} from '../game/setup';

function newGame(country = 'DE'): GameState {
  return createGame(buildGameSetup(country));
}

function playTicks(state: GameState, ticks: number, humanNation: string): void {
  for (let i = 0; i < ticks; i++) {
    stepTick(state);
    runAiTurn(state, humanNation);
  }
}

describe('KI-Zug (runAiTurn)', () => {
  it('lässt die menschliche Nation in Ruhe', () => {
    const game = newGame('DE');
    // Vor dem KI-Kriegsstarttag (mittel: Tag 6) bleibt die menschliche Nation unangetastet.
    for (let i = 0; i < 5; i++) {
      stepTick(game);
      runAiTurn(game, 'DE');
    }
    const germany = game.nations.DE;
    // Kein einziger Bauauftrag, keine Ausgaben der menschlichen Nation (nur Einkommen).
    expect(game.builds.filter((order) => order.nationId === 'DE')).toHaveLength(0);
    expect(game.events.filter((event) => event.actorId === 'DE' && event.type !== 'economy')).toHaveLength(0);
    const ownCities = Object.values(game.cities).filter((city) => city.ownerId === 'DE');
    expect(ownCities).toHaveLength(19);
    const units = ownCities.reduce((sum, city) => sum + totalUnits(city.units), 0);
    expect(units).toBe(30);
    // Geld ist nur durch das eigene Einkommen gestiegen.
    expect(germany.money).toBeGreaterThan(START_MONEY);
    expect(germany.manpower).toBeGreaterThan(2000);
  });

  it('KI baut Einheiten und entwickelt Städte weiter', () => {
    const game = newGame('DE');
    playTicks(game, 25, 'DE');
    // KI-Bau wird je Land und Tag zusammengefasst ("N Länder rekrutieren/aus") oder bleibt einzeln.
    const aiBuildEvents = game.events.filter(
      (event) => event.type === 'build' && event.actorId !== 'DE' && /baut \d+ .* in |^\d+ Länder rekrutieren\.$/.test(event.text),
    );
    expect(aiBuildEvents.length).toBeGreaterThan(5);
    const aiUpgrades = game.events.filter(
      (event) => event.type === 'build' && event.actorId !== 'DE' && /baut .* auf Stufe \d+ aus|^\d+ Länder bauen aus\.$/.test(event.text),
    );
    expect(aiUpgrades.length).toBeGreaterThan(0);
    // KI gibt Geld aus: irgendeine KI-Nation hat weniger Geld als ein reiner Einkommens-Sparer.
    const aiNations = Object.values(game.nations).filter((n) => n.id !== 'DE' && n.active);
    const spent = aiNations.some((nation) => nation.money < START_MONEY + 10 * nation.id.length);
    expect(spent).toBe(true);
    // Bauaufträge der KI laufen und werden fertig (Einheiten kommen an).
    for (const order of game.builds) {
      expect(order.nationId, 'KI baut nie für den Spieler').not.toBe('DE');
      expect(order.ticksLeft).toBeGreaterThan(0);
      expect(order.ticksLeft).toBeLessThanOrEqual(order.totalTicks);
    }
  });

  it('KI hat eine Schonzeit: vor Tag 5 bleibt der Spieler in Frieden', () => {
    const game = newGame('DE');
    playTicks(game, 4, 'DE');
    const humanWars = Object.values(game.relations).filter(
      (relation) => (relation.a === 'DE' || relation.b === 'DE') && (relation.status === 'war' || relation.warStartTick !== null),
    );
    expect(humanWars).toHaveLength(0);
    expect(Object.values(game.cities).filter((city) => city.ownerId === 'DE')).toHaveLength(19);
  });

  it('KI erklärt nach einiger Zeit Krieg, kämpft und erobert Städte', () => {
    const game = newGame('DE');
    // Ereignisse waehrend der Partie mitschreiben: die Liste ist auf 1000 Eintraege begrenzt.
    const gesehen = new Set<string>();
    for (let i = 0; i < 80; i++) {
      stepTick(game);
      runAiTurn(game, 'DE');
      for (const event of game.events) {
        if (event.tick === game.tick) gesehen.add(event.type);
      }
    }
    expect(game.tick).toBe(80);
    // Irgendein Krieg wurde begonnen (der Spieler erklärt nie selbst Krieg).
    const warsStarted = Object.values(game.relations).filter((relation) => relation.warStartTick !== null);
    expect(warsStarted.length).toBeGreaterThan(0);
    // Es gab Kämpfe und mindestens eine Stadt hat den Besitzer gewechselt.
    expect(gesehen.has('combat')).toBe(true);
    const captured = Object.values(game.cities).filter((city) => city.ownerId !== city.countryId);
    expect(captured.length).toBeGreaterThan(0);
    // Der Spieler hat nichts davon selbst ausgelöst: seine Städte wurden nur von KI erobert.
    expect(game.events.some((event) => event.type === 'war' && event.actorId === 'DE')).toBe(false);
  });

  it('ist deterministisch: zwei gleiche Partien laufen gleich', () => {
    const a = newGame('FR');
    const b = newGame('FR');
    playTicks(a, 40, 'FR');
    playTicks(b, 40, 'FR');
    expect(serializeGame(a)).toBe(serializeGame(b));
  });

  it('ist schnell: 60 Ticks mit 46 KI-Nationen brauchen nur wenige Millisekunden je Tick', () => {
    // Zwei Durchlaeufe, der schnellere zaehlt: so fallen kurze Lastspitzen (parallele Tests) nicht ins Gewicht.
    let bester = Infinity;
    let game = newGame('DE');
    for (let lauf = 0; lauf < 2; lauf++) {
      game = newGame('DE');
      const started = performance.now();
      playTicks(game, 60, 'DE');
      bester = Math.min(bester, (performance.now() - started) / 60);
    }
    // Grosszuegige Grenze fuer langsame Rechner; durch die KI-Kriegsregeln ab Tag 5
    // entstehen mehr Kriege, Kaempfe und Ereignisse als frueher.
    expect(bester).toBeLessThan(40);
    const cityCount = Object.keys(game.cities).length;
    expect(cityCount).toBe(327);
  });

  it('macht nach Spielende nichts mehr', () => {
    const game = newGame('PL');
    game.winnerId = 'PL';
    const before = serializeGame(game);
    runAiTurn(game, 'PL');
    expect(serializeGame(game)).toBe(before);
  });

  it('Einheiten aus balance.ts sind im Spiel nutzbar (Infanterie wird gebaut)', () => {
    const game = newGame('DE');
    playTicks(game, 15, 'DE');
    expect(UNIT_TYPES).toContain('infantry');
    expect(CITY_UPGRADE_MANPOWER_COST).toBeGreaterThan(0);
    const done = game.events.filter(
      (event) => event.type === 'build' && /stellt 1 |^\d+ Länder rekrutieren\.$/.test(event.text) && event.actorId !== 'DE',
    );
    expect(done.length).toBeGreaterThan(0);
  });
});
