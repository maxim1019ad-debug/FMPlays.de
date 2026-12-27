import assert from 'node:assert/strict';
import test from 'node:test';
import { createRng } from '../ai/figureLogic.ts';
import { createCountryProfile, createCountryProfiles } from '../ai/profiles.ts';
import type { CountryCode } from '../shared/types.ts';
import { createEuropeGrid } from '../world/grid.ts';
import {
  buildAdjacency,
  createInitialStrategyState,
  findLeader,
  gatherTroops,
  orderMove,
  playerCountryCount,
  resolveCombat,
  runAiDecision,
  STRATEGY_GOAL_COUNTRIES,
  STRATEGY_PLAYER,
  STRATEGY_START_TROOPS,
  tickStrategy,
  type StrategyState,
} from './strategyState.ts';

const grid = createEuropeGrid();
const codes = Object.keys(grid.countries);
const profiles = createCountryProfiles(codes);
const adjacency = buildAdjacency(grid);

test('Nachbarländer sind symmetrisch und Deutschland hat Nachbarn', () => {
  for (const code of codes) {
    assert.ok(adjacency[code], `${code}: fehlt`);
    assert.equal(adjacency[code]!.includes(code), false, `${code}: sich selbst als Nachbar`);
    for (const neighbor of adjacency[code]!) {
      assert.ok(adjacency[neighbor]!.includes(code), `${code}/${neighbor}: nicht symmetrisch`);
      assert.notEqual(neighbor, null);
    }
  }
  for (const expected of ['D', 'F', 'P', 'C', 'A', 'H', 'J']) {
    assert.ok(adjacency[STRATEGY_PLAYER]!.includes(expected), `Deutschland soll ${expected} als Nachbarn haben`);
  }
  // Jedes Land mit Nachbarn ist über die Karte erreichbar oder hat zumindest eine Grenze.
  const withNeighbors = codes.filter((code) => adjacency[code]!.length > 0);
  assert.ok(withNeighbors.length >= 33);
});

test('Kampfregel: mehr Truppen gewinnen mit Verlusten, Gleichstand hält der Verteidiger', () => {
  assert.deepEqual(resolveCombat(8, 3), { attackerWins: true, attackerRemaining: 5, defenderRemaining: 0 });
  assert.deepEqual(resolveCombat(5, 5), { attackerWins: false, attackerRemaining: 0, defenderRemaining: 1 });
  assert.deepEqual(resolveCombat(4, 6), { attackerWins: false, attackerRemaining: 0, defenderRemaining: 3 });
  assert.deepEqual(resolveCombat(1, 0), { attackerWins: true, attackerRemaining: 1, defenderRemaining: 0 });
  // Verluste: Gewinner behält die Differenz, Angreifer verliert nie mehr als seine Truppen.
  const win = resolveCombat(10, 7);
  assert.equal(win.attackerWins, true);
  assert.equal(win.attackerRemaining, 3);
  assert.ok(win.attackerRemaining < 10 && win.attackerRemaining > 0);
});

test('Startaufstellung: Deutschland gehört dem Spieler, KI-Länder haben Truppen und Profile', () => {
  const state = createInitialStrategyState(grid, profiles, 123);
  assert.equal(Object.keys(state.countries).length, codes.length);
  for (const code of codes) {
    const country = state.countries[code]!;
    assert.equal(country.country, code);
    assert.equal(country.owner, code);
    assert.equal(country.controlled, code === STRATEGY_PLAYER);
    assert.ok(Number.isInteger(country.troops) && country.troops >= 2);
    if (code === STRATEGY_PLAYER) assert.equal(country.troops, STRATEGY_START_TROOPS);
    else assert.ok(country.troops <= 8);
  }
  assert.equal(playerCountryCount(state), 1);
  assert.equal(state.status, 'running');
  assert.equal(state.goalCountries, STRATEGY_GOAL_COUNTRIES);
});

test('Truppen verschieben, angreifen und erobern folgt den Regeln', () => {
  const state = createInitialStrategyState(grid, profiles, 55);
  state.countries['G']!.troops = 10;
  state.countries['D']!.troops = 4;
  state.countries['P']!.troops = 6;

  // Eigenes Nachbarland: nur verschieben.
  const move = orderMove(state, 'G', 'G', 5, adjacency, grid, true);
  assert.equal(move.ok, false, 'gleiches Land ist kein Ziel');

  // Nachbarland mit eigenem Besitzer: verschieben.
  state.countries['D']!.owner = 'G';
  const shift = orderMove(state, 'G', 'D', 3, adjacency, grid, true);
  assert.equal(shift.ok, true);
  assert.equal(shift.kind, 'move');
  assert.equal(state.countries['G']!.troops, 7);
  assert.equal(state.countries['D']!.troops, 7);

  // Kein Nachbarland: abgelehnt.
  const far = orderMove(state, 'G', 'R', 2, adjacency, grid, true);
  assert.equal(far.ok, false);

  // Nicht genug Truppen: abgelehnt.
  const tooMany = orderMove(state, 'G', 'P', 99, adjacency, grid, true);
  assert.equal(tooMany.ok, false);
  assert.equal(state.countries['G']!.troops, 7);

  // Angriff gewinnen: 7 > 6 → Polen gehört Deutschland, 1 Truppe bleibt.
  const attack = orderMove(state, 'G', 'P', 7, adjacency, grid, true);
  assert.equal(attack.ok, true);
  assert.equal(attack.kind, 'attack');
  assert.equal(attack.attackerWins, true);
  assert.equal(attack.conquered, true);
  assert.equal(state.countries['P']!.owner, 'G');
  assert.equal(state.countries['P']!.controlled, true);
  assert.equal(state.countries['P']!.troops, 1);
  assert.equal(state.countries['G']!.troops, 0);

  // Angriff verlieren: Deutschland (0) gegen Polen (1) mit neuem Besitzer geht nicht,
  // deshalb frisches Nachbarland: Österreich gehört Deutschland mit 5 Truppen, Tschechien 2 Gegner.
  state.countries['A']!.owner = 'G';
  state.countries['A']!.troops = 5;
  state.countries['A']!.controlled = true;
  state.countries['V']!.troops = 1;
  const hold = orderMove(state, 'A', 'V', 2, adjacency, grid, true);
  assert.equal(hold.ok, true);
  assert.equal(hold.attackerWins, true);
  assert.equal(state.countries['V']!.owner, 'G');
  state.countries['C']!.owner = 'C';
  state.countries['C']!.troops = 4;
  state.countries['G']!.owner = 'G';
  state.countries['G']!.troops = 6;
  state.countries['G']!.controlled = true;
  // Deutschland ist nicht mit Tschechien benachbart? Doch. C ist Nachbar von G.
  const lose = orderMove(state, 'G', 'C', 2, adjacency, grid, true);
  assert.equal(lose.ok, true);
  assert.equal(lose.attackerWins, false);
  assert.equal(state.countries['C']!.owner, 'C');
  assert.equal(state.countries['C']!.troops, 3);
  assert.equal(state.countries['G']!.troops, 4);

  // Fremdes Land darf der Spieler nicht befehligen.
  const notOwned = orderMove(state, 'C', 'A', 1, adjacency, grid, true);
  assert.equal(notOwned.ok, false);
});

test('Truppen in einem eigenen Land sammeln: Nachbarn geben die Hälfte ab', () => {
  const state = createInitialStrategyState(grid, profiles, 77);
  state.countries['G']!.troops = 5;
  state.countries['P']!.owner = 'G';
  state.countries['P']!.troops = 5;
  state.countries['C']!.owner = 'G';
  state.countries['C']!.troops = 3;
  state.countries['D']!.owner = 'G';
  state.countries['D']!.troops = 1;

  const outcome = gatherTroops(state, 'G', adjacency, grid);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.moved, 2 + 1);
  assert.equal(state.countries['G']!.troops, 8);
  assert.equal(state.countries['P']!.troops, 3);
  assert.equal(state.countries['C']!.troops, 2);
  assert.equal(state.countries['D']!.troops, 1, 'einzelne Truppe bleibt stehen');

  // Ohne eigene Truppen in Nachbarländern passiert nichts.
  state.countries['G']!.troops = 1;
  state.countries['C']!.troops = 1;
  const empty = gatherTroops(state, 'P', adjacency, grid);
  assert.equal(empty.ok, false);

  // Fremdes Land kann nicht gesammelt werden.
  const foreign = gatherTroops(state, 'F', adjacency, grid);
  assert.equal(foreign.ok, false);
});

test('KI-Profile: leicht greift selten an, profi schnell und aggressiv', () => {
  function trial(difficulty: 'leicht' | 'profi', count: number): { attacks: number; hesitates: number } {
    let attacks = 0;
    let hesitates = 0;
    const profile = createCountryProfile('P', difficulty);
    for (let i = 0; i < count; i += 1) {
      const state = createInitialStrategyState(grid, profiles, 4000 + i);
      // Polen stark, Nachbarn schwach, damit ein Angriff möglich ist.
      state.countries['P']!.troops = 12;
      for (const neighbor of adjacency['P']!) {
        state.countries[neighbor]!.troops = 5;
      }
      const outcome = runAiDecision(state, 'P', profile, adjacency, grid, createRng(9000 + i));
      if (outcome.kind === 'attack') attacks += 1;
      if (outcome.kind === 'hesitate') hesitates += 1;
    }
    return { attacks: attacks / count, hesitates: hesitates / count };
  }
  const leicht = trial('leicht', 200);
  const profi = trial('profi', 200);
  assert.ok(leicht.attacks < 0.2, `leicht soll selten angreifen (${leicht.attacks})`);
  assert.ok(profi.attacks > 0.6, `profi soll oft angreifen (${profi.attacks})`);
  assert.ok(profi.attacks > leicht.attacks * 2);
  assert.ok(leicht.hesitates > profi.hesitates, 'leichte Gegner zögern öfter');
  assert.ok(profi.hesitates < 0.2, 'profi zögert kaum');
});

test('KI prescht auch mal vor: mit viel Mut werden fast alle Truppen geschickt', () => {
  const state = createInitialStrategyState(grid, profiles, 88);
  state.countries['P']!.troops = 12;
  const profile = createCountryProfile('P', 'profi');
  // Erster Wert: kein Zögern. Danach: Vorpreschen ja, keine Zufallsauswahl.
  let call = 0;
  const rng = () => {
    call += 1;
    return call === 1 ? 0.99 : 0;
  };
  const outcome = runAiDecision(state, 'P', profile, adjacency, grid, rng);
  assert.equal(outcome.kind, 'attack');
  assert.equal(outcome.send, 11, 'lässt nur 1 Truppe zu Hause');
});

test('Zeit, Verstärkung und Spielende: Sieg bei Zielzahl, Niederlage bei Zeitablauf', () => {
  const state = createInitialStrategyState(grid, profiles, 200);
  const rng = createRng(5);
  const start = state.countries['G']!.troops;

  // Nach 6 Sekunden gibt es im Spielerland 2 Truppen mehr, in KI-Ländern 1.
  // KI-Züge für diesen Test stilllegen, damit nur die Verstärkung zählt.
  const aiStart = state.countries['P']!.troops;
  for (const code of Object.keys(state.aiTimers)) state.aiTimers[code] = 999;
  tickStrategy(state, 6.05, grid, profiles, adjacency, rng);
  assert.equal(state.countries['G']!.troops, start + 2);
  assert.equal(state.countries['P']!.troops, aiStart + 1, 'KI-Land bekommt Verstärkung');
  assert.ok(state.elapsedSec >= 6);

  // Zeit abgelaufen, Ziel nicht erreicht → Niederlage.
  state.elapsedSec = state.durationSec - 0.01;
  const timeout = tickStrategy(state, 0.1, grid, profiles, adjacency, rng);
  assert.equal(state.status, 'defeat');
  assert.equal(timeout.statusChanged, true);

  // Ziel erreicht → Sieg.
  const winState: StrategyState = createInitialStrategyState(grid, profiles, 201);
  const targetCountries: CountryCode[] = ['D', 'P', 'C', 'A', 'F', 'H', 'J', 'K', 'I'];
  for (const code of targetCountries) {
    winState.countries[code]!.owner = STRATEGY_PLAYER;
    winState.countries[code]!.controlled = true;
  }
  assert.equal(playerCountryCount(winState), STRATEGY_GOAL_COUNTRIES);
  const victory = tickStrategy(winState, 0.1, grid, profiles, adjacency, rng);
  assert.equal(winState.status, 'victory');
  assert.equal(victory.statusChanged, true);

  // Kein Land mehr → Niederlage.
  const loseState = createInitialStrategyState(grid, profiles, 202);
  loseState.countries['G']!.owner = 'P';
  loseState.countries['G']!.controlled = false;
  tickStrategy(loseState, 0.1, grid, profiles, adjacency, rng);
  assert.equal(loseState.status, 'defeat');
});

test('Anzeige des Führenden zählt Länder und Truppen', () => {
  const state = createInitialStrategyState(grid, profiles, 303);
  // Am Anfang führt jedes Land mit 1 Land; Deutschland hat die meisten Truppen.
  const startLeader = findLeader(state, grid);
  assert.equal(startLeader.owner, STRATEGY_PLAYER);
  assert.equal(startLeader.isPlayer, true);
  assert.equal(startLeader.count, 1);

  // Polen erobert zwei Nachbarn und führt damit klar.
  state.countries['P']!.owner = 'P';
  state.countries['G']!.owner = 'P';
  state.countries['C']!.owner = 'P';
  state.countries['P']!.troops = 5;
  const leader = findLeader(state, grid);
  assert.equal(leader.owner, 'P');
  assert.equal(leader.name, 'Polen');
  assert.equal(leader.count, 3);
  assert.equal(leader.isPlayer, false);
});
