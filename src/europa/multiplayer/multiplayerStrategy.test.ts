import assert from 'node:assert/strict';
import test from 'node:test';
import { createEuropeGrid } from '../world/grid.ts';
import { buildAdjacency, resolveCombat } from '../strategy/strategyState.ts';
import { bunkerFor } from '../strategy/bunkers.ts';
import {
  applyMultiplayerAction,
  createMultiplayerStrategy,
  gatherFor,
  MP_START_TROOPS,
  multiplayerWinner,
  orderMultiplayerMove,
  storeInBunkerFor,
  syncPlayersInStrategy,
  takeFromBunkerFor,
  tickMultiplayer,
  type MpPlayerSeed,
} from './mpStrategy.ts';

const grid = createEuropeGrid();
const adjacency = buildAdjacency(grid);

function seeds(): MpPlayerSeed[] {
  return [
    { id: 'p-anna', name: 'Anna', color: '#fbbf24', slot: 0 },
    { id: 'p-ben', name: 'Ben', color: '#38bdf8', slot: 1 },
  ];
}

function labels(): Record<string, string> {
  return { 'p-anna': 'Anna', 'p-ben': 'Ben' };
}

test('Jeder Spieler bekommt sein eigenes Startland', () => {
  const state = createMultiplayerStrategy(grid, seeds());
  assert.equal(state.countries.G!.owner, 'p-anna');
  assert.equal(state.countries.F!.owner, 'p-ben');
  assert.equal(state.countries.G!.troops, MP_START_TROOPS);
  assert.equal(state.countries.F!.troops, MP_START_TROOPS);
  // Neutrales Land bleibt neutral.
  assert.equal(state.countries.P!.owner, 'P');
  assert.ok(state.countries.P!.troops > 0);
});

test('Spieler teilen Truppen: eigenes Nachbarland oder Verschieben', () => {
  const state = createMultiplayerStrategy(grid, seeds());
  // Deutschland -> Frankreich ist eigene Meinung von Ben? Nein: F gehört Ben.
  // Für Anna: G -> C (Tschechien) ist neutral, also Angriff. Für Verschieben brauchen wir zwei eigene Länder.
  state.countries.C!.owner = 'p-anna';
  state.countries.C!.troops = 2;
  const before = state.countries.G!.troops;
  const outcome = orderMultiplayerMove(state, 'p-anna', 'G', 'C', 3, adjacency, grid, labels());
  assert.equal(outcome.ok, true);
  assert.equal(outcome.kind, 'move');
  assert.equal(state.countries.G!.troops, before - 3);
  assert.equal(state.countries.C!.troops, 5);
  // Fremdes Land darf nicht bewegt werden.
  const denied = orderMultiplayerMove(state, 'p-anna', 'F', 'G', 1, adjacency, grid, labels());
  assert.equal(denied.ok, false);
});

test('Kampf zwischen Spielern nutzt die bestehenden Regeln ohne Bunker', () => {
  const state = createMultiplayerStrategy(grid, seeds());
  // Ben greift Annas Deutschland an: Frankreich (F) grenzt an Deutschland (G).
  state.countries.G!.troops = 4;
  state.countries.G!.bunkerTroops = 0;
  state.countries.F!.troops = 10;
  const outcome = orderMultiplayerMove(state, 'p-ben', 'F', 'G', 8, adjacency, grid, labels());
  assert.equal(outcome.ok, true);
  assert.equal(outcome.kind, 'attack');
  assert.equal(outcome.conquered, true);
  assert.equal(state.countries.G!.owner, 'p-ben');
  // Erwartung nach bestehender Formel: 8 Angreifer gegen 4 Verteidiger -> 4 übrig.
  assert.equal(state.countries.G!.troops, 4);
  assert.equal(state.countries.F!.troops, 2);
});

test('Kampf zwischen Spielern mit Bunker: Bunker-Truppen verteidigen mit Schutz', () => {
  const state = createMultiplayerStrategy(grid, seeds());
  // Schweiz (W) hat hohen Schutz; wir geben sie Anna und lassen Ben angreifen.
  state.countries.W!.owner = 'p-anna';
  state.countries.W!.troops = 2;
  state.countries.W!.bunkerTroops = 6;
  state.countries.A!.owner = 'p-ben';
  state.countries.A!.troops = 9;
  const protection = bunkerFor('W').protection;
  const expected = resolveCombat(7, 2, 6, protection);
  const outcome = orderMultiplayerMove(state, 'p-ben', 'A', 'W', 7, adjacency, grid, labels());
  assert.equal(outcome.ok, true);
  assert.equal(outcome.attackerWins, expected.attackerWins);
  if (expected.attackerWins) {
    assert.equal(state.countries.W!.owner, 'p-ben');
    assert.equal(state.countries.W!.troops, expected.attackerRemaining);
    assert.equal(state.countries.W!.bunkerTroops, 0);
  } else {
    assert.equal(state.countries.W!.owner, 'p-anna');
    assert.equal(state.countries.W!.troops, expected.defenderRemaining);
    assert.equal(state.countries.W!.bunkerTroops, expected.defenderBunkerRemaining);
  }
});

test('Angriff scheitert an stärkerem Bunker und Verteidiger behält Land', () => {
  const state = createMultiplayerStrategy(grid, seeds());
  state.countries.W!.owner = 'p-anna';
  state.countries.W!.troops = 5;
  state.countries.W!.bunkerTroops = 10;
  state.countries.A!.owner = 'p-ben';
  state.countries.A!.troops = 8;
  const outcome = orderMultiplayerMove(state, 'p-ben', 'A', 'W', 6, adjacency, grid, labels());
  assert.equal(outcome.ok, true);
  assert.equal(outcome.attackerWins, false);
  assert.equal(state.countries.W!.owner, 'p-anna');
  assert.equal(state.countries.A!.troops, 2);
  assert.ok((state.countries.W!.bunkerTroops ?? 0) >= 1);
});

test('Bunker ein- und auslagern nur im eigenen Land', () => {
  const state = createMultiplayerStrategy(grid, seeds());
  const denied = storeInBunkerFor(state, 'p-anna', 'F', grid);
  assert.equal(denied.ok, false);
  const inBunker = storeInBunkerFor(state, 'p-anna', 'G', grid, 4);
  assert.equal(inBunker.ok, true);
  assert.equal(state.countries.G!.troops, MP_START_TROOPS - 4);
  assert.equal(state.countries.G!.bunkerTroops, 4);
  const out = takeFromBunkerFor(state, 'p-anna', 'G', grid);
  assert.equal(out.ok, true);
  assert.equal(state.countries.G!.troops, MP_START_TROOPS);
  assert.equal(state.countries.G!.bunkerTroops, 0);
});

test('Sammeln zieht Truppen aus eigenen Nachbarländern zusammen', () => {
  const state = createMultiplayerStrategy(grid, seeds());
  // Anna besitzt G und C (Nachbarn).
  state.countries.C!.owner = 'p-anna';
  state.countries.C!.troops = 6;
  state.countries.G!.troops = 4;
  const outcome = gatherFor(state, 'p-anna', 'G', adjacency, grid);
  assert.equal(outcome.ok, true);
  assert.equal(state.countries.G!.troops, 7);
  assert.equal(state.countries.C!.troops, 3);
});

test('Aktion eines fremden Spielers auf ein Land wird abgelehnt', () => {
  const state = createMultiplayerStrategy(grid, seeds());
  const outcome = applyMultiplayerAction(state, 'p-ben', { kind: 'move', source: 'G', target: 'F', amount: 1 }, adjacency, grid, labels());
  assert.equal(outcome.ok, false);
  assert.match(outcome.message, /gehört dir nicht/);
});

test('Spielerliste ändern: neuer Spieler bekommt Startland, ehemaliger wird neutral', () => {
  const state = createMultiplayerStrategy(grid, seeds());
  state.countries.P!.owner = 'p-ben';
  state.countries.P!.troops = 7;
  const changed = syncPlayersInStrategy(state, grid, [
    { id: 'p-anna', name: 'Anna', color: '#fbbf24', slot: 0 },
    { id: 'p-cem', name: 'Cem', color: '#fb7185', slot: 2 },
  ]);
  assert.equal(changed, true);
  assert.equal(state.countries.G!.owner, 'p-anna');
  // Cem bekommt Platz 2 = Polen (P), das vorher Ben gehörte.
  assert.equal(state.countries.P!.owner, 'p-cem');
  assert.equal(state.countries.P!.troops, MP_START_TROOPS);
  // Frankreich war Bens Land und wird neutral.
  assert.equal(state.countries.F!.owner, 'F');
  assert.equal(state.countries.F!.controlled, false);
});

test('Verstärkung im Takt und Gewinner-Erkennung', () => {
  const state = createMultiplayerStrategy(grid, seeds());
  state.reinforceTimer = 0.01;
  const before = state.countries.G!.troops;
  const tick = tickMultiplayer(state, 0.05);
  assert.equal(tick.reinforced, true);
  assert.equal(state.countries.G!.troops, Math.min(30, before + 1));
  assert.equal(multiplayerWinner(state, seeds()), null);
  for (const country of Object.values(state.countries)) country.owner = 'p-anna';
  assert.equal(multiplayerWinner(state, seeds())?.id, 'p-anna');
});
