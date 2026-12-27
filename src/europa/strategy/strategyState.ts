import { createRng, type RandomSource } from '../ai/figureLogic.ts';
import { strategyTendencies, type AiCountryBehaviorProfile } from '../ai/profiles.ts';
import type { CountryCode, StrategyCountryState } from '../shared/types.ts';
import type { EuropeGrid } from '../world/grid.ts';
import { bunkerFor, bunkerProtectionPercent } from './bunkers.ts';

/** Baustein D: reine Spielregeln für den Strategie-Modus (ohne Three.js und DOM). */

export const STRATEGY_PLAYER: CountryCode = 'G';
export const STRATEGY_GOAL_COUNTRIES = 10;
export const STRATEGY_DURATION_SEC = 180;
export const STRATEGY_REINFORCE_INTERVAL_SEC = 6;
export const STRATEGY_START_TROOPS = 14;
export const STRATEGY_MAX_TROOPS = 30;
export const STRATEGY_MAX_EVENTS = 6;

export type StrategyStatus = 'running' | 'victory' | 'defeat';
export type StrategyEventKind = 'player' | 'ai' | 'info';

export interface StrategyEvent {
  text: string;
  atSec: number;
  kind: StrategyEventKind;
}

/** Kompletter Spielstand des Strategie-Modus. */
export interface StrategyState {
  countries: Record<CountryCode, StrategyCountryState>;
  elapsedSec: number;
  durationSec: number;
  goalCountries: number;
  status: StrategyStatus;
  reinforceTimer: number;
  /** Countdown je KI-Land bis zur nächsten Entscheidung (Sekunden). */
  aiTimers: Record<CountryCode, number>;
  events: StrategyEvent[];
}

/** Nachbarländer je Land (nur echte Landgrenzen im Raster). */
export type AdjacencyMap = Record<CountryCode, CountryCode[]>;

export interface ActionOutcome {
  ok: boolean;
  message: string;
  kind?: 'move' | 'attack' | 'gather' | 'bunker';
  moved?: number;
  conquered?: boolean;
  attackerWins?: boolean;
  source?: CountryCode;
  target?: CountryCode;
}

export interface CombatResult {
  attackerWins: boolean;
  attackerRemaining: number;
  defenderRemaining: number;
  /** Nur gesetzt, wenn Bunker-Truppen im Spiel sind. */
  defenderBunkerRemaining?: number;
}

export interface LeaderInfo {
  owner: CountryCode;
  name: string;
  color: string;
  count: number;
  troops: number;
  isPlayer: boolean;
}

export interface AiDecisionOutcome {
  acted: boolean;
  kind: 'attack' | 'gather' | 'bunker' | 'hesitate' | 'idle';
  source?: CountryCode;
  target?: CountryCode;
  send?: number;
}

export interface StrategyTickResult {
  reinforced: boolean;
  aiActions: number;
  statusChanged: boolean;
}

/** Liest aus dem Raster alle Landnachbarn je Land. */
export function buildAdjacency(grid: EuropeGrid): AdjacencyMap {
  const sets: Record<CountryCode, Set<CountryCode>> = {};
  for (const code of Object.keys(grid.countries)) sets[code] = new Set();
  const dirs: Array<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const code = grid.cellAt(col, row).code;
      if (!code) continue;
      for (const [dc, dr] of dirs) {
        const other = grid.cellAt(col + dc, row + dr).code;
        if (other && other !== code) sets[code]?.add(other);
      }
    }
  }
  const adjacency: AdjacencyMap = {};
  for (const code of Object.keys(sets)) {
    adjacency[code] = [...sets[code]!].sort();
  }
  return adjacency;
}

/** Starttruppen eines KI-Landes: stärkere Profile starten mit etwas mehr. */
function initialTroops(profile: AiCountryBehaviorProfile, rng: RandomSource): number {
  const base = 3 + Math.round((profile.aggression + profile.expansion) * 1.8);
  return Math.max(2, Math.min(8, base + Math.floor(rng() * 2)));
}

export function createInitialStrategyState(
  grid: EuropeGrid,
  profiles: Record<CountryCode, AiCountryBehaviorProfile>,
  seed = 20261228,
): StrategyState {
  const rng = createRng(seed);
  const codes = Object.keys(grid.countries).sort();
  const countries: Record<CountryCode, StrategyCountryState> = {};
  const aiTimers: Record<CountryCode, number> = {};
  for (const code of codes) {
    const isPlayer = code === STRATEGY_PLAYER;
    const profile = profiles[code];
    countries[code] = {
      country: code,
      owner: code,
      troops: isPlayer ? STRATEGY_START_TROOPS : initialTroops(profile ?? {
        country: code,
        difficulty: 'normal',
      } as AiCountryBehaviorProfile, rng),
      controlled: isPlayer,
      bunkerTroops: 0,
    };
    if (!isPlayer && profile) {
      const span = Math.max(0.2, profile.decisionMaxSec - profile.decisionMinSec);
      aiTimers[code] = profile.decisionMinSec + rng() * span;
    } else if (!isPlayer) {
      aiTimers[code] = 4;
    }
  }
  return {
    countries,
    elapsedSec: 0,
    durationSec: STRATEGY_DURATION_SEC,
    goalCountries: STRATEGY_GOAL_COUNTRIES,
    status: 'running',
    reinforceTimer: STRATEGY_REINFORCE_INTERVAL_SEC,
    aiTimers,
    events: [],
  };
}

export function pushEvent(state: StrategyState, text: string, kind: StrategyEventKind): void {
  state.events.push({ text, atSec: state.elapsedSec, kind });
  if (state.events.length > STRATEGY_MAX_EVENTS) {
    state.events.splice(0, state.events.length - STRATEGY_MAX_EVENTS);
  }
}

/**
 * Einfache Kampfregel: Mehr Truppen gewinnen, die Verlierer werden aufgerieben,
 * der Sieger behält die Differenz. Bei Gleichstand hält der Verteidiger mit 1 Truppe.
 * Ohne Bunker-Truppen läuft alles wie bisher.
 *
 * Mit Bunker: erst verteidigen die normalen Truppen, dann die Bunker-Truppen.
 * Jede Bunker-Truppe zählt (1 + protection)-mal, der Angreifer braucht also
 * deutlich mehr Truppen und verliert mehr; übrige Bunker-Truppen überleben
 * einen gescheiterten Angriff.
 */
export function resolveCombat(
  attackers: number,
  defenders: number,
  bunkerTroops = 0,
  protection = 0,
): CombatResult {
  const a = Math.max(1, Math.floor(attackers));
  const d = Math.max(0, Math.floor(defenders));
  const b = Math.max(0, Math.floor(bunkerTroops));
  const p = Math.max(0, Math.min(0.9, protection));
  if (b <= 0) {
    if (a > d) {
      return { attackerWins: true, attackerRemaining: Math.max(1, a - d), defenderRemaining: 0 };
    }
    return { attackerWins: false, attackerRemaining: 0, defenderRemaining: Math.max(1, d - a + 1) };
  }
  // Normale Truppen verteidigen zuerst.
  if (a <= d) {
    return {
      attackerWins: false,
      attackerRemaining: 0,
      defenderRemaining: Math.max(1, d - a + 1),
      defenderBunkerRemaining: b,
    };
  }
  const left = a - d;
  const bunkerStrength = b * (1 + p);
  if (left > bunkerStrength) {
    return {
      attackerWins: true,
      attackerRemaining: Math.max(1, Math.ceil(left - bunkerStrength)),
      defenderRemaining: 0,
      defenderBunkerRemaining: 0,
    };
  }
  // Angreifer bricht am Bunker: er fällt ganz, der Bunker verliert weniger.
  const bunkerLeft = Math.max(1, Math.ceil(b - left / (1 + p)));
  return {
    attackerWins: false,
    attackerRemaining: 0,
    defenderRemaining: 0,
    defenderBunkerRemaining: Math.min(b, bunkerLeft),
  };
}

/** Wirksame Verteidigungskraft eines Landes inklusive Bunker (für KI-Anzeige). */
export function defenseStrength(country: StrategyCountryState): number {
  const spec = bunkerFor(country.country);
  return country.troops + (country.bunkerTroops ?? 0) * (1 + spec.protection);
}

export function ownedCountries(state: StrategyState, owner: CountryCode): CountryCode[] {
  return Object.keys(state.countries).filter((code) => state.countries[code]?.owner === owner);
}

export function playerCountryCount(state: StrategyState, owner: CountryCode = STRATEGY_PLAYER): number {
  return ownedCountries(state, owner).length;
}

export function troopTotal(state: StrategyState, owner: CountryCode): number {
  let total = 0;
  for (const country of Object.values(state.countries)) {
    if (country.owner === owner) total += country.troops;
  }
  return total;
}

/** Wer gerade führt: meiste Länder, bei Gleichstand mehr Truppen. */
export function findLeader(
  state: StrategyState,
  grid: EuropeGrid,
  localOwner: CountryCode = STRATEGY_PLAYER,
): LeaderInfo {
  const owners = new Set<CountryCode>();
  for (const country of Object.values(state.countries)) owners.add(country.owner);
  let best: LeaderInfo | null = null;
  for (const owner of owners) {
    const count = ownedCountries(state, owner).length;
    const info: LeaderInfo = {
      owner,
      name: grid.countries[owner]?.name ?? owner,
      color: owner === localOwner ? '#fbbf24' : grid.countries[owner]?.color ?? '#38bdf8',
      count,
      troops: troopTotal(state, owner),
      isPlayer: owner === localOwner,
    };
    if (!best) {
      best = info;
      continue;
    }
    if (info.count !== best.count) {
      if (info.count > best.count) best = info;
    } else if (info.troops !== best.troops) {
      if (info.troops > best.troops) best = info;
    } else if (info.isPlayer && !best.isPlayer) {
      best = info;
    } else if (!info.isPlayer && !best.isPlayer && info.owner < best.owner) {
      best = info;
    }
  }
  return best ?? {
    owner: localOwner,
    name: grid.countries[localOwner]?.name ?? localOwner,
    color: '#fbbf24',
    count: 0,
    troops: 0,
    isPlayer: true,
  };
}

/** Prüft Sieg (Zielzahl Länder) und Niederlage (kein Land mehr). */
export function updateStatus(state: StrategyState, grid: EuropeGrid): void {
  if (state.status !== 'running') return;
  const count = playerCountryCount(state);
  if (count >= state.goalCountries) {
    state.status = 'victory';
    const leader = findLeader(state, grid);
    pushEvent(state, `Sieg! Du hältst ${count} Länder.`, 'player');
    if (!leader.isPlayer) {
      pushEvent(state, `${leader.name} hat ${leader.count} Länder.`, 'info');
    }
  } else if (count === 0) {
    state.status = 'defeat';
    pushEvent(state, 'Niederlage. Du hast kein Land mehr.', 'ai');
  }
}

function countryName(grid: EuropeGrid, code: CountryCode): string {
  return grid.countries[code]?.name ?? code;
}

/**
 * Truppen von source nach target schicken (eigenes Land = verschieben,
 * fremdes Land = Angriff). Gilt für Spieler und KI.
 */
export function orderMove(
  state: StrategyState,
  source: CountryCode,
  target: CountryCode,
  amount: number,
  adjacency: AdjacencyMap,
  grid: EuropeGrid,
  byPlayer: boolean,
): ActionOutcome {
  if (state.status !== 'running') {
    return { ok: false, message: 'Die Partie ist beendet.' };
  }
  const src = state.countries[source];
  const dst = state.countries[target];
  if (!src || !dst) return { ok: false, message: 'Unbekanntes Land.' };
  if (source === target || !(adjacency[source] ?? []).includes(target)) {
    return { ok: false, message: 'Das Ziel ist kein Nachbarland.' };
  }
  const attacker = src.owner;
  if (byPlayer && attacker !== STRATEGY_PLAYER) {
    return { ok: false, message: 'Dieses Land gehört dir nicht.' };
  }
  const count = Math.floor(amount);
  if (!Number.isFinite(count) || count < 1) {
    return { ok: false, message: 'Wähle mindestens 1 Truppe.' };
  }
  if (count > src.troops) {
    return { ok: false, message: 'Nicht genug Truppen in diesem Land.' };
  }

  // Eigenes Land: nur verschieben.
  if (dst.owner === attacker) {
    src.troops -= count;
    dst.troops += count;
    const text = byPlayer
      ? `${count} Truppen nach ${countryName(grid, target)} verschoben.`
      : `${countryName(grid, attacker)} verschiebt Truppen nach ${countryName(grid, target)}.`;
    if (byPlayer) pushEvent(state, text, 'player');
    return {
      ok: true,
      message: text,
      kind: 'move',
      moved: count,
      source,
      target,
    };
  }

  // Kampf.
  const defenderOwner = dst.owner;
  const attackerName = countryName(grid, attacker);
  const targetName = countryName(grid, target);
  const defenderName = countryName(grid, defenderOwner);
  src.troops -= count;
  const bunkerSpec = bunkerFor(target);
  const combat = resolveCombat(count, dst.troops, dst.bunkerTroops ?? 0, bunkerSpec.protection);
  const involvesPlayer = attacker === STRATEGY_PLAYER || defenderOwner === STRATEGY_PLAYER;
  const hadBunkerTroops = (dst.bunkerTroops ?? 0) > 0;

  let text: string;
  let kind: StrategyEventKind = attacker === STRATEGY_PLAYER ? 'player' : 'ai';
  if (combat.attackerWins) {
    dst.owner = attacker;
    dst.controlled = attacker === STRATEGY_PLAYER;
    dst.troops = combat.attackerRemaining;
    dst.bunkerTroops = 0;
    if (attacker === STRATEGY_PLAYER) {
      text = `${attackerName} erobert ${targetName} (${combat.attackerRemaining} Truppen übrig).`;
    } else if (defenderOwner === STRATEGY_PLAYER) {
      text = `${attackerName} erobert dein ${targetName} (${combat.attackerRemaining} Truppen).`;
    } else {
      text = `${attackerName} erobert ${targetName} von ${defenderName}.`;
    }
  } else {
    dst.troops = combat.defenderRemaining;
    dst.bunkerTroops = combat.defenderBunkerRemaining ?? 0;
    const bunkerLeft = dst.bunkerTroops;
    const defenderLeft = dst.troops + bunkerLeft;
    const bunkerNote = hadBunkerTroops ? `, ${bunkerLeft} im Bunker` : '';
    if (attacker === STRATEGY_PLAYER) {
      text = `Angriff auf ${targetName} scheitert (${defenderLeft} Verteidiger übrig${bunkerNote}).`;
    } else if (defenderOwner === STRATEGY_PLAYER) {
      text = `${attackerName} greift dein ${targetName} an und scheitert (${defenderLeft} übrig${bunkerNote}).`;
    } else {
      text = `${attackerName} greift ${targetName} an und scheitert${hadBunkerTroops ? ' am Bunker' : ''}.`;
    }
  }

  // KI-gegen-KI-Meldungen nur gedrosselt, damit die Anzeige nicht flutet.
  let shouldLog = true;
  if (!involvesPlayer) {
    const lastAi = [...state.events].reverse().find((event) => event.kind === 'ai');
    if (lastAi && state.elapsedSec - lastAi.atSec < 2.5) shouldLog = false;
  }
  if (shouldLog) pushEvent(state, text, kind);

  updateStatus(state, grid);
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

/**
 * Truppen in den Bunker eines eigenen Landes stecken (Standard: die Hälfte,
 * mindestens 1). Bunker-Truppen verteidigen nur und greifen nicht mit an.
 */
export function storeInBunker(
  state: StrategyState,
  code: CountryCode,
  amount?: number,
  grid?: EuropeGrid,
  byPlayer = true,
): ActionOutcome {
  if (state.status !== 'running') return { ok: false, message: 'Die Partie ist beendet.' };
  const country = state.countries[code];
  if (!country) return { ok: false, message: 'Unbekanntes Land.' };
  if (byPlayer && country.owner !== STRATEGY_PLAYER) {
    return { ok: false, message: 'Dieses Land gehört dir nicht.' };
  }
  const troops = Math.max(0, country.troops);
  if (troops < 1) return { ok: false, message: 'Keine Truppen zum Einbunkern.' };
  const wanted = amount === undefined ? Math.max(1, Math.floor(troops / 2)) : Math.floor(amount);
  const count = Math.max(1, Math.min(troops, wanted));
  country.troops -= count;
  country.bunkerTroops = (country.bunkerTroops ?? 0) + count;
  const name = grid ? countryName(grid, code) : code;
  const text = `${count} Truppen in ${name} in den Bunker gebracht (Schutz ${bunkerProtectionPercent(code)} %).`;
  if (byPlayer) pushEvent(state, text, 'player');
  return { ok: true, message: text, kind: 'bunker', moved: count, source: code, target: code };
}

/** Truppen aus dem Bunker zurück auf normale Verteidigung holen (Standard: alle). */
export function takeFromBunker(
  state: StrategyState,
  code: CountryCode,
  amount?: number,
  grid?: EuropeGrid,
  byPlayer = true,
): ActionOutcome {
  if (state.status !== 'running') return { ok: false, message: 'Die Partie ist beendet.' };
  const country = state.countries[code];
  if (!country) return { ok: false, message: 'Unbekanntes Land.' };
  if (byPlayer && country.owner !== STRATEGY_PLAYER) {
    return { ok: false, message: 'Dieses Land gehört dir nicht.' };
  }
  const inBunker = country.bunkerTroops ?? 0;
  if (inBunker < 1) return { ok: false, message: 'Der Bunker ist leer.' };
  const wanted = amount === undefined ? inBunker : Math.floor(amount);
  const count = Math.max(1, Math.min(inBunker, wanted));
  country.bunkerTroops = inBunker - count;
  country.troops += count;
  const name = grid ? countryName(grid, code) : code;
  const text = `${count} Truppen in ${name} aus dem Bunker geholt.`;
  if (byPlayer) pushEvent(state, text, 'player');
  return { ok: true, message: text, kind: 'bunker', moved: count, source: code, target: code };
}

/** Truppen aus eigenen Nachbarländern in einem eigenen Land sammeln. */
export function gatherTroops(
  state: StrategyState,
  code: CountryCode,
  adjacency: AdjacencyMap,
  grid: EuropeGrid,
): ActionOutcome {
  if (state.status !== 'running') {
    return { ok: false, message: 'Die Partie ist beendet.' };
  }
  const home = state.countries[code];
  if (!home || home.owner !== STRATEGY_PLAYER) {
    return { ok: false, message: 'Wähle zuerst ein eigenes Land.' };
  }
  let moved = 0;
  for (const neighbor of adjacency[code] ?? []) {
    const n = state.countries[neighbor];
    if (!n || n.owner !== STRATEGY_PLAYER || n.troops < 2) continue;
    const send = Math.floor(n.troops / 2);
    if (send < 1) continue;
    n.troops -= send;
    home.troops = Math.min(STRATEGY_MAX_TROOPS + 20, home.troops + send);
    moved += send;
  }
  if (moved === 0) {
    return { ok: false, message: 'Keine Truppen in eigenen Nachbarländern.' };
  }
  const text = `${moved} Truppen in ${countryName(grid, code)} gesammelt.`;
  pushEvent(state, text, 'player');
  return { ok: true, message: text, kind: 'gather', moved };
}

/**
 * Eine KI-Entscheidung. Profile und strategyTendencies bestimmen Angriffslust,
 * Vorsicht und Tempo. Kleine Pausen (Zögern) und ein gelegentliches Vorpreschen
 * machen das Verhalten menschlich.
 */
export function runAiDecision(
  state: StrategyState,
  owner: CountryCode,
  profile: AiCountryBehaviorProfile,
  adjacency: AdjacencyMap,
  grid: EuropeGrid,
  rng: RandomSource,
): AiDecisionOutcome {
  if (state.status !== 'running') return { acted: false, kind: 'idle' };
  const owned = ownedCountries(state, owner);
  if (owned.length === 0) return { acted: false, kind: 'idle' };
  const tendencies = strategyTendencies(profile);

  // Zögern: vorsichtige und leichte Gegner lassen öfter einen Zug aus.
  const hesitation = Math.min(0.85, profile.pauseChance * (1.15 - tendencies.attack * 0.65));
  if (rng() < hesitation) return { acted: false, kind: 'hesitate' };

  // Vorsichtige Profile stecken Truppen in Bunker, aggressive lassen sie draußen.
  if (tendencies.defend >= 0.5) {
    const borderCountries = owned.filter((code) => {
      const src = state.countries[code];
      if (!src || src.troops < 2) return false;
      return (adjacency[code] ?? []).some((neighbor) => state.countries[neighbor]?.owner !== owner);
    });
    if (borderCountries.length > 0 && rng() < tendencies.defend * 0.5) {
      const pick = borderCountries[Math.floor(rng() * borderCountries.length)] ?? borderCountries[0]!;
      const outcome = storeInBunker(state, pick, undefined, grid, false);
      if (outcome.ok) {
        return { acted: true, kind: 'bunker', source: pick, target: pick, send: outcome.moved };
      }
    }
  }

  interface Candidate {
    source: CountryCode;
    target: CountryCode;
    send: number;
    margin: number;
    push: boolean;
  }
  const candidates: Candidate[] = [];
  for (const source of owned) {
    const src = state.countries[source];
    if (!src || src.troops < 2) continue;
    for (const target of adjacency[source] ?? []) {
      const dst = state.countries[target];
      if (!dst || dst.owner === owner) continue;
      const maxSend = src.troops - 1;
      if (maxSend < 1) continue;
      const push = rng() < tendencies.attack * 0.16;
      const wanted = Math.round(src.troops * (0.45 + tendencies.attack * 0.35));
      const send = push ? maxSend : Math.max(1, Math.min(maxSend, wanted));
      const needed = defenseStrength(dst) * (1 + tendencies.defend * 0.7);
      const bold = push && send > defenseStrength(dst);
      if (!bold && send <= needed) continue;
      candidates.push({ source, target, send, margin: send - defenseStrength(dst), push });
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.margin - a.margin);
    let pick = candidates[0]!;
    // Leichte Gegner wählen öfter einen schwächeren Angriff, Profis den besten.
    if (rng() < profile.errorChance) {
      pick = candidates[Math.floor(rng() * candidates.length)] ?? pick;
    }
    const outcome = orderMove(state, pick.source, pick.target, pick.send, adjacency, grid, false);
    return outcome.ok
      ? { acted: true, kind: 'attack', source: pick.source, target: pick.target, send: pick.send }
      : { acted: false, kind: 'idle' };
  }

  // Kein Angriff möglich: vorsichtige Länder ziehen Truppen an die Grenze zusammen.
  if (rng() < tendencies.defend * 0.55) {
    let best: { from: CountryCode; to: CountryCode; send: number } | null = null;
    for (const to of owned) {
      const dst = state.countries[to];
      if (!dst) continue;
      const border = (adjacency[to] ?? []).some((c) => state.countries[c]?.owner !== owner);
      if (!border) continue;
      for (const from of adjacency[to] ?? []) {
        const src = state.countries[from];
        if (!src || src.owner !== owner || src.troops < 3) continue;
        const send = Math.max(1, Math.floor(src.troops / 2));
        if (!best || send > best.send) best = { from, to, send };
      }
    }
    if (best) {
      const outcome = orderMove(state, best.from, best.to, best.send, adjacency, grid, false);
      if (outcome.ok) {
        return { acted: true, kind: 'gather', source: best.from, target: best.to, send: best.send };
      }
    }
  }
  return { acted: false, kind: 'idle' };
}

/** Ein Zeitschritt des Strategie-Modus: Verstärkung, KI-Züge, Zeitlimit. */
export function tickStrategy(
  state: StrategyState,
  dt: number,
  grid: EuropeGrid,
  profiles: Record<CountryCode, AiCountryBehaviorProfile>,
  adjacency: AdjacencyMap,
  rng: RandomSource,
): StrategyTickResult {
  const result: StrategyTickResult = { reinforced: false, aiActions: 0, statusChanged: false };
  if (state.status !== 'running' || !(dt > 0)) return result;
  state.elapsedSec += dt;

  state.reinforceTimer -= dt;
  while (state.reinforceTimer <= 0) {
    state.reinforceTimer += STRATEGY_REINFORCE_INTERVAL_SEC;
    for (const country of Object.values(state.countries)) {
      // Spielerland wächst etwas schneller, damit die Eroberung in 3 Minuten klappt.
      const gain = country.owner === STRATEGY_PLAYER ? 2 : 1;
      country.troops = Math.min(STRATEGY_MAX_TROOPS, country.troops + gain);
    }
    result.reinforced = true;
  }

  for (const code of Object.keys(state.countries)) {
    if (code === STRATEGY_PLAYER) continue;
    const remaining = (state.aiTimers[code] ?? 0) - dt;
    if (remaining > 0) {
      state.aiTimers[code] = remaining;
      continue;
    }
    const profile = profiles[code];
    if (!profile) {
      state.aiTimers[code] = 60;
      continue;
    }
    const span = Math.max(0.2, profile.decisionMaxSec - profile.decisionMinSec);
    state.aiTimers[code] = profile.decisionMinSec + rng() * span;
    if (ownedCountries(state, code).length === 0) continue;
    const outcome = runAiDecision(state, code, profile, adjacency, grid, rng);
    if (outcome.acted) result.aiActions += 1;
  }

  const before = state.status;
  const count = playerCountryCount(state);
  if (count >= state.goalCountries) {
    state.status = 'victory';
    pushEvent(state, `Sieg! Du hältst ${count} Länder.`, 'player');
  } else if (count === 0) {
    state.status = 'defeat';
    pushEvent(state, 'Niederlage. Du hast kein Land mehr.', 'ai');
  } else if (state.elapsedSec >= state.durationSec) {
    state.status = 'defeat';
    pushEvent(
      state,
      `Zeit vorbei. Nur ${count} von ${state.goalCountries} Ländern. Niederlage.`,
      'ai',
    );
  }
  result.statusChanged = before !== state.status;
  return result;
}
