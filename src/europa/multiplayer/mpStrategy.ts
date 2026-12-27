import type { CountryCode, StrategyCountryState } from '../shared/types.ts';
import type { EuropeGrid } from '../world/grid.ts';
import { bunkerFor } from '../strategy/bunkers.ts';
import {
  pushEvent,
  resolveCombat,
  STRATEGY_MAX_TROOPS,
  type ActionOutcome,
  type AdjacencyMap,
  type StrategyState,
} from '../strategy/strategyState.ts';
import { HOME_COUNTRIES_BY_SLOT, MAX_ROOM_PLAYERS } from './roomLogic.ts';

/**
 * Baustein F (v0.7): Strategie-Regeln für mehrere Spieler.
 * Jeder Spieler besitzt ein eigenes Startland (owner = Spieler-ID).
 * Angriffe nutzen die bestehenden Kampfregeln inklusive Bunker aus strategy/.
 */

export const MP_START_TROOPS = 12;
export const MP_NEUTRAL_TROOPS = 3;
export const MP_REINFORCE_INTERVAL_SEC = 6;
export const MP_REINFORCE_GAIN = 1;
export const MP_DURATION_SEC = 600;

export interface MpPlayerSeed {
  id: string;
  name: string;
  color: string;
  slot: number;
}

export type MpActionKind = 'move' | 'gather' | 'bunkerIn' | 'bunkerOut';

export interface MpAction {
  kind: MpActionKind;
  source: CountryCode;
  target: CountryCode | null;
  amount?: number;
}

/** Startet einen Spielstand: jeder Spieler bekommt sein Startland, der Rest ist neutral. */
export function createMultiplayerStrategy(
  grid: EuropeGrid,
  players: MpPlayerSeed[],
  seed = 20261228,
): StrategyState {
  const codes = Object.keys(grid.countries).sort();
  const countries: Record<CountryCode, StrategyCountryState> = {};
  const aiTimers: Record<CountryCode, number> = {};
  const bySlot = [...players].sort((a, b) => a.slot - b.slot).slice(0, MAX_ROOM_PLAYERS);
  const homeByCountry: Record<string, MpPlayerSeed> = {};
  for (const player of bySlot) {
    const home = HOME_COUNTRIES_BY_SLOT[player.slot % HOME_COUNTRIES_BY_SLOT.length]!;
    if (grid.countries[home] && !homeByCountry[home]) homeByCountry[home] = player;
  }
  const startOrder = Object.keys(homeByCountry);
  codes.forEach((code, index) => {
    const owner = homeByCountry[code];
    if (owner) {
      countries[code] = {
        country: code,
        owner: owner.id,
        troops: MP_START_TROOPS,
        controlled: true,
        bunkerTroops: 0,
      };
    } else {
      // Neutrale Länder halten wenig Truppen; Nachbarn der Startländer etwas mehr.
      const nearStart = (startOrder.length > 0 ? startOrder : ['G']).some((home) =>
        areNeighborsByGrid(grid, home, code),
      );
      const base = nearStart ? MP_NEUTRAL_TROOPS + 1 : MP_NEUTRAL_TROOPS;
      const jitter = ((seed + index * 7) % 3 === 0 ? 1 : 0);
      countries[code] = {
        country: code,
        owner: code,
        troops: base + jitter,
        controlled: false,
        bunkerTroops: 0,
      };
    }
    aiTimers[code] = 0;
  });
  return {
    countries,
    elapsedSec: 0,
    durationSec: MP_DURATION_SEC,
    goalCountries: codes.length,
    status: 'running',
    reinforceTimer: MP_REINFORCE_INTERVAL_SEC,
    aiTimers,
    events: [],
  };
}

function areNeighborsByGrid(grid: EuropeGrid, a: CountryCode, b: CountryCode): boolean {
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      if (grid.cellAt(col, row).code !== a) continue;
      const dirs: Array<[number, number]> = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [dc, dr] of dirs) {
        if (grid.cellAt(col + dc, row + dr).code === b) return true;
      }
    }
  }
  return false;
}

/**
 * Bringt den Spielstand auf die aktuelle Spielerliste:
 * neue Spieler bekommen ihr Startland, ehemalige Spieler werden neutral.
 * Gibt true zurück, wenn sich etwas geändert hat.
 */
export function syncPlayersInStrategy(
  state: StrategyState,
  grid: EuropeGrid,
  players: MpPlayerSeed[],
): boolean {
  let changed = false;
  const ids = new Set(players.map((player) => player.id));
  const bySlot = [...players].sort((a, b) => a.slot - b.slot).slice(0, MAX_ROOM_PLAYERS);
  const homeOf = new Map<string, string>();
  for (const player of bySlot) {
    homeOf.set(player.id, HOME_COUNTRIES_BY_SLOT[player.slot % HOME_COUNTRIES_BY_SLOT.length]!);
  }
  // Ehemalige Spieler: ihr Land wird neutral (Bezeichnung = Ländercode).
  for (const [code, country] of Object.entries(state.countries)) {
    const ownerId = country.owner;
    if (ownerId.length > 1 && !ids.has(ownerId) && grid.countries[ownerId] === undefined) {
      const stillHome = [...homeOf.values()].includes(code);
      if (!stillHome) {
        country.owner = code;
        country.controlled = false;
        changed = true;
      } else {
        // Kein neuer Spieler auf dem Platz: neutral lassen, damit das Land frei wird.
        country.owner = code;
        country.controlled = false;
        changed = true;
      }
    }
  }
  for (const player of bySlot) {
    const home = homeOf.get(player.id)!;
    if (!grid.countries[home]) continue;
    const current = state.countries[home];
    if (!current) continue;
    if (current.owner !== player.id) {
      current.owner = player.id;
      current.controlled = true;
      current.troops = MP_START_TROOPS;
      current.bunkerTroops = 0;
      changed = true;
    }
  }
  return changed;
}

export function ownerLabel(
  owner: CountryCode,
  grid: EuropeGrid,
  names: Record<string, string>,
): string {
  return names[owner] ?? grid.countries[owner]?.name ?? owner;
}

export function ownerHex(
  owner: CountryCode,
  grid: EuropeGrid,
  colors: Record<string, string>,
): string {
  return colors[owner] ?? grid.countries[owner]?.color ?? '#38bdf8';
}

function countryName(grid: EuropeGrid, code: CountryCode): string {
  return grid.countries[code]?.name ?? code;
}

/** Truppen von source nach target: eigenes Land verschieben, fremdes Land angreifen. */
export function orderMultiplayerMove(
  state: StrategyState,
  actorId: string,
  source: CountryCode,
  target: CountryCode,
  amount: number,
  adjacency: AdjacencyMap,
  grid: EuropeGrid,
  labels: Record<string, string>,
): ActionOutcome {
  const src = state.countries[source];
  const dst = state.countries[target];
  if (!src || !dst) return { ok: false, message: 'Unbekanntes Land.' };
  if (source === target || !(adjacency[source] ?? []).includes(target)) {
    return { ok: false, message: 'Das Ziel ist kein Nachbarland.' };
  }
  if (src.owner !== actorId) return { ok: false, message: 'Dieses Land gehört dir nicht.' };
  const count = Math.floor(amount);
  if (!Number.isFinite(count) || count < 1) return { ok: false, message: 'Wähle mindestens 1 Truppe.' };
  if (count > src.troops) return { ok: false, message: 'Nicht genug Truppen in diesem Land.' };

  const actorName = ownerLabel(actorId, grid, labels);
  const targetName = countryName(grid, target);

  if (dst.owner === actorId) {
    src.troops -= count;
    dst.troops += count;
    const text = `${actorName} verschiebt ${count} Truppen nach ${targetName}.`;
    pushEvent(state, text, 'player');
    return { ok: true, message: text, kind: 'move', moved: count, source, target };
  }

  const defenderOwner = dst.owner;
  const defenderName = ownerLabel(defenderOwner, grid, labels);
  src.troops -= count;
  const bunkerSpec = bunkerFor(target);
  const combat = resolveCombat(count, dst.troops, dst.bunkerTroops ?? 0, bunkerSpec.protection);
  const hadBunker = (dst.bunkerTroops ?? 0) > 0;
  let text: string;
  if (combat.attackerWins) {
    dst.owner = actorId;
    dst.controlled = true;
    dst.troops = combat.attackerRemaining;
    dst.bunkerTroops = 0;
    text = `${actorName} erobert ${targetName} von ${defenderName} (${combat.attackerRemaining} Truppen übrig).`;
  } else {
    dst.troops = combat.defenderRemaining;
    dst.bunkerTroops = combat.defenderBunkerRemaining ?? 0;
    const left = dst.troops + dst.bunkerTroops;
    text = `${actorName} greift ${targetName} an und scheitert${hadBunker ? ' am Bunker' : ''} (${left} Verteidiger übrig).`;
  }
  pushEvent(state, text, 'player');
  return {
    ok: true,
    message: text,
    kind: 'attack',
    conquered: combat.attackerWins,
    attackerWins: combat.attackerWins,
    source,
    target,
  };
}

export function storeInBunkerFor(
  state: StrategyState,
  actorId: string,
  code: CountryCode,
  grid: EuropeGrid,
  amount?: number,
): ActionOutcome {
  const country = state.countries[code];
  if (!country) return { ok: false, message: 'Unbekanntes Land.' };
  if (country.owner !== actorId) return { ok: false, message: 'Dieses Land gehört dir nicht.' };
  if (country.troops < 1) return { ok: false, message: 'Keine Truppen zum Einbunkern.' };
  const wanted = amount === undefined ? Math.max(1, Math.floor(country.troops / 2)) : Math.floor(amount);
  const count = Math.max(1, Math.min(country.troops, wanted));
  country.troops -= count;
  country.bunkerTroops = (country.bunkerTroops ?? 0) + count;
  const text = `${count} Truppen in ${countryName(grid, code)} in den Bunker gebracht.`;
  pushEvent(state, text, 'player');
  return { ok: true, message: text, kind: 'bunker', moved: count, source: code, target: code };
}

export function takeFromBunkerFor(
  state: StrategyState,
  actorId: string,
  code: CountryCode,
  grid: EuropeGrid,
  amount?: number,
): ActionOutcome {
  const country = state.countries[code];
  if (!country) return { ok: false, message: 'Unbekanntes Land.' };
  if (country.owner !== actorId) return { ok: false, message: 'Dieses Land gehört dir nicht.' };
  const inBunker = country.bunkerTroops ?? 0;
  if (inBunker < 1) return { ok: false, message: 'Der Bunker ist leer.' };
  const wanted = amount === undefined ? inBunker : Math.floor(amount);
  const count = Math.max(1, Math.min(inBunker, wanted));
  country.bunkerTroops = inBunker - count;
  country.troops += count;
  const text = `${count} Truppen in ${countryName(grid, code)} aus dem Bunker geholt.`;
  pushEvent(state, text, 'player');
  return { ok: true, message: text, kind: 'bunker', moved: count, source: code, target: code };
}

export function gatherFor(
  state: StrategyState,
  actorId: string,
  code: CountryCode,
  adjacency: AdjacencyMap,
  grid: EuropeGrid,
): ActionOutcome {
  const home = state.countries[code];
  if (!home || home.owner !== actorId) return { ok: false, message: 'Wähle zuerst ein eigenes Land.' };
  let moved = 0;
  for (const neighbor of adjacency[code] ?? []) {
    const n = state.countries[neighbor];
    if (!n || n.owner !== actorId || n.troops < 2) continue;
    const send = Math.floor(n.troops / 2);
    if (send < 1) continue;
    n.troops -= send;
    home.troops = Math.min(STRATEGY_MAX_TROOPS + 20, home.troops + send);
    moved += send;
  }
  if (moved === 0) return { ok: false, message: 'Keine Truppen in eigenen Nachbarländern.' };
  const text = `${moved} Truppen in ${countryName(grid, code)} gesammelt.`;
  pushEvent(state, text, 'player');
  return { ok: true, message: text, kind: 'gather', moved };
}

/** Aktion eines Spielers ausführen (nur der Host ruft das auf). */
export function applyMultiplayerAction(
  state: StrategyState,
  actorId: string,
  action: MpAction,
  adjacency: AdjacencyMap,
  grid: EuropeGrid,
  labels: Record<string, string>,
): ActionOutcome {
  switch (action.kind) {
    case 'move':
      if (!action.target) return { ok: false, message: 'Kein Ziel gewählt.' };
      return orderMultiplayerMove(state, actorId, action.source, action.target, action.amount ?? 1, adjacency, grid, labels);
    case 'gather':
      return gatherFor(state, actorId, action.source, adjacency, grid);
    case 'bunkerIn':
      return storeInBunkerFor(state, actorId, action.source, grid, action.amount);
    case 'bunkerOut':
      return takeFromBunkerFor(state, actorId, action.source, grid, action.amount);
    default:
      return { ok: false, message: 'Unbekannte Aktion.' };
  }
}

/** Verstärkung im Takt: jedes Land bekommt +1 Truppe, höchstens bis zum Maximum. */
export function tickMultiplayer(state: StrategyState, dt: number): { reinforced: boolean } {
  if (!(dt > 0)) return { reinforced: false };
  state.elapsedSec += dt;
  state.reinforceTimer -= dt;
  let reinforced = false;
  while (state.reinforceTimer <= 0) {
    state.reinforceTimer += MP_REINFORCE_INTERVAL_SEC;
    for (const country of Object.values(state.countries)) {
      country.troops = Math.min(STRATEGY_MAX_TROOPS, country.troops + MP_REINFORCE_GAIN);
    }
    reinforced = true;
  }
  return { reinforced };
}

/** Gewinner: ein Spieler besitzt alle Länder (sonst null). */
export function multiplayerWinner(state: StrategyState, players: MpPlayerSeed[]): MpPlayerSeed | null {
  for (const player of players) {
    const ownsAll = Object.values(state.countries).every((country) => country.owner === player.id);
    if (ownsAll) return player;
  }
  return null;
}
