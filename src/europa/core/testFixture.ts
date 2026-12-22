// Gemeinsame Test-Vorlage für die Europa-Krone-Logik (kleine Beispiel-Länderliste).

import type {GameSetup, GameState, UnitCount} from './types';
import {COMBAT_MIN_DAMAGE, COMBAT_ROUND_FACTOR, UNIT_TYPES, emptyUnits, totalUnits} from './balance';
import type {UnitMults} from './combat';
import {combatRound, powerOf, type BattleContext} from './combat';
import {createGame, stepTick} from './state';

/**
 * Drei Test-Länder:
 *  Deutschland (DE): Berlin (Flughafen), Hamburg (Hafen)
 *  Frankreich (FR): Paris (Flughafen), Lyon
 *  Polen (PL): Warschau, Danzig (Hafen)
 * Landwege: Berlin-Hamburg, Berlin-Paris, Paris-Lyon, Berlin-Warschau, Warschau-Danzig.
 */
export function testSetup(): GameSetup {
  return {
    countries: [
      {
        id: 'DE',
        name: 'Deutschland',
        color: '#333333',
        cities: [
          {id: 'berlin', name: 'Berlin', population: 3700000, airport: true, neighbors: ['hamburg', 'paris', 'warschau']},
          {id: 'hamburg', name: 'Hamburg', population: 1900000, harbor: true, neighbors: ['berlin']},
        ],
      },
      {
        id: 'FR',
        name: 'Frankreich',
        color: '#2255aa',
        cities: [
          {id: 'paris', name: 'Paris', population: 2100000, airport: true, neighbors: ['berlin', 'lyon']},
          {id: 'lyon', name: 'Lyon', population: 520000, neighbors: ['paris']},
        ],
      },
      {
        id: 'PL',
        name: 'Polen',
        color: '#cc3344',
        cities: [
          {id: 'warschau', name: 'Warschau', population: 1800000, neighbors: ['berlin', 'danzig']},
          {id: 'danzig', name: 'Danzig', population: 470000, harbor: true, neighbors: ['warschau']},
        ],
      },
    ],
    players: [
      {id: 'p1', name: 'Anna', kind: 'human', countryId: 'DE'},
      {id: 'p2', name: 'Bot Frankreich', kind: 'ai', countryId: 'FR'},
      {id: 'p3', name: 'Bot Polen', kind: 'ai', countryId: 'PL'},
    ],
  };
}

export function createTestGame(): GameState {
  return createGame(testSetup());
}

export function runTicks(state: GameState, count: number): void {
  for (let i = 0; i < count; i++) {
    stepTick(state);
  }
}

export function unitMults(value: number): UnitMults {
  return {infantry: value, tank: value, artillery: value, aircraft: value, battleship: value};
}

export interface FightResult {
  attackerLeft: UnitCount;
  defenderLeft: UnitCount;
  rounds: number;
}

/** Kämpft eine Schlacht bis eine Seite leer ist (deterministisch, wie im Spiel). */
export function fight(
  attacker: UnitCount,
  defender: UnitCount,
  attackerMult: number,
  defenderMult: number,
  context: BattleContext = {},
): FightResult {
  const attackerUnits: UnitCount = {...attacker};
  const defenderUnits: UnitCount = {...defender};
  const attackerMults = unitMults(attackerMult);
  const defenderMults = unitMults(defenderMult);
  let attackerCarry = 0;
  let defenderCarry = 0;
  let rounds = 0;
  while (totalUnits(attackerUnits) > 0 && totalUnits(defenderUnits) > 0 && rounds < 500) {
    const result = combatRound(attackerUnits, defenderUnits, attackerMults, defenderMults, attackerCarry, defenderCarry, context);
    // Die Schleife nutzt die Rückgabe der Runde (gleiche Logik wie stepBattles).
    for (const type of UNIT_TYPES) {
      if (result.attackerLeft[type] !== undefined) {
        attackerUnits[type] = result.attackerLeft[type];
      } else {
        delete attackerUnits[type];
      }
      if (result.defenderLeft[type] !== undefined) {
        defenderUnits[type] = result.defenderLeft[type];
      } else {
        delete defenderUnits[type];
      }
    }
    attackerCarry = result.attackerCarry;
    defenderCarry = result.defenderCarry;
    rounds += 1;
  }
  return {attackerLeft: attackerUnits, defenderLeft: defenderUnits, rounds};
}

/** Nur zur Kontrolle in Tests: Kampfkraft mit Multiplikator 1. */
export function plainPower(units: UnitCount): number {
  return powerOf(units, unitMults(1));
}

export {COMBAT_MIN_DAMAGE, COMBAT_ROUND_FACTOR, emptyUnits};
