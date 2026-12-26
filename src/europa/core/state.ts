// Europa-Krone – Spielzustand: erzeugen, Tick, Befehle, Speichern/Laden.

import type {
  BattleState,
  CityInput,
  CityState,
  Command,
  CommandResult,
  GameEventType,
  GameSetup,
  GameState,
  Mission,
  NationState,
  Player,
  Relation,
  UnitCount,
} from './types';
import {GAME_SAVE_VERSION, nextId, pushEvent, standardWichtigkeit} from './types';
export {
  HOCH_MINDESTENS,
  MELDUNGS_LISTE_MAX,
  MELDUNGS_PLAETZE,
  SPEICHER_HOCH_RESERVE,
  begrenzeMeldungen,
  letzteMeldungen,
  newsMeldung,
  standardWichtigkeit,
} from './types';
export type {EventImportance, KiBauArt} from './types';
import {
  CONQUEST_LOOT_BASE,
  CONQUEST_LOOT_PER_CITY_LEVEL,
  CONQUEST_OCCUPATION_LOSS_PCT,
  MAX_COMBAT_ROUNDS,
  MAX_POLITICAL_POWER,
  START_DEFENSE_LEVEL,
  START_INFANTRY_UNITS,
  START_MONEY,
  START_MANPOWER,
  START_POLITICAL_POWER,
  START_REPUTATION,
  UNIT_DEFS,
  UNIT_TYPES,
  addUnits,
  clampCityLevel,
  clampDefenseLevel,
  totalUnits,
} from './balance';
import {applyDamage, attackMultsFor, combatRound, defenseMultsFor, describeUnits, powerOf} from './combat';
import {stepAiRegeln} from './aiRegeln';
import {spielstufeAusState} from './spielstufe';
import {
  annexNation,
  askAllianceHelp,
  atWar,
  breakAlliance,
  breakPact,
  createRelation,
  declareWar,
  offerAlliance,
  offerPact,
  offerPeace,
  offerTrade,
  relationKey,
  respondAlliance,
  respondPact,
  respondPeace,
  respondTrade,
  stepDiplomacy,
} from './diplomacy';
import {erobereStadt} from '../game/eroberung';
import {einsatzStarten, stepEinsaetze} from '../game/einsatz';
import {setzeAutoAngriff, stepAutoAngriff} from '../game/autoAngriff';
import {
  VERTRAUEN_START,
  clampVertrauen,
  schrittVertrauen,
  setzeSteuer,
  steuerStufeGueltig,
  vertrauenMachtBonus,
} from '../game/vertrauen';
import {ensureWirtschaft, recordOccupation, sanitizeWirtschaft, wirtschaftsbericht, wirtschaftsberichtFaellig} from '../wirtschaft/wirtschaft';
import {leererEreignisStand, sanitizeEreignisse, schrittEreignisse} from '../ereignisse/ereignisse';
import {ereignisMachtBonus} from '../ereignisse/wirkung';
import {
  attackCity,
  buildUnit,
  countNationCities,
  deliverDefenders,
  getOwnedCity,
  moveUnits,
  nationIncome,
  nationManpowerGain,
  nationPoliticalPowerGain,
  startResearch,
  upgradeCity,
  upgradeDefense,
} from './economy';

// --- Spiel erzeugen ---

/** Erzeugt einen frischen, deterministischen Spielzustand aus Ländern + Spielern. */
export function createGame(setup: GameSetup): GameState {
  if (!setup || !Array.isArray(setup.countries) || !Array.isArray(setup.players)) {
    throw new Error('Ungültige Spielkonfiguration.');
  }
  if (setup.countries.length < 2) {
    throw new Error('Mindestens zwei Länder werden benötigt.');
  }
  if (setup.players.length !== setup.countries.length) {
    throw new Error('Jedes Land braucht genau einen Spieler.');
  }

  const state: GameState = {
    version: GAME_SAVE_VERSION,
    tick: 0,
    nextId: 0,
    players: {},
    playerNation: {},
    nations: {},
    cities: {},
    relations: {},
    builds: [],
    missions: [],
    battles: [],
    events: [],
    winnerId: null,
    wirtschaft: {routes: [], occupation: {}},
    ereignisse: leererEreignisStand(0),
    spawns: [],
    autoAngriffe: [],
    spielstufe: 'normal',
  };

  const countryIds = new Set<string>();
  for (const country of setup.countries) {
    if (countryIds.has(country.id)) {
      throw new Error(`Land doppelt: ${country.id}`);
    }
    countryIds.add(country.id);
    if (!country.cities || country.cities.length === 0) {
      throw new Error(`Land ${country.id} hat keine Städte.`);
    }
  }

  // Spieler + Nationen
  const usedCountries = new Set<string>();
  for (const playerSetup of setup.players) {
    if (!playerSetup || typeof playerSetup.id !== 'string' || playerSetup.id.length === 0) {
      throw new Error('Spieler ohne gültige Id.');
    }
    if (state.players[playerSetup.id]) {
      throw new Error(`Spieler doppelt: ${playerSetup.id}`);
    }
    if (!countryIds.has(playerSetup.countryId)) {
      throw new Error(`Spieler ${playerSetup.id} verweist auf unbekanntes Land ${playerSetup.countryId}.`);
    }
    if (usedCountries.has(playerSetup.countryId)) {
      throw new Error(`Land ${playerSetup.countryId} hat mehrere Spieler.`);
    }
    usedCountries.add(playerSetup.countryId);
    const country = setup.countries.find((entry) => entry.id === playerSetup.countryId)!;
    const player: Player = {
      id: playerSetup.id,
      name: playerSetup.name,
      kind: playerSetup.kind,
      nationId: country.id,
    };
    state.players[player.id] = player;
    state.playerNation[player.id] = country.id;
    const nation: NationState = {
      id: country.id,
      countryId: country.id,
      playerId: player.id,
      name: country.name,
      color: country.color,
      money: START_MONEY,
      manpower: START_MANPOWER,
      politicalPower: START_POLITICAL_POWER,
      technologies: [],
      research: null,
      active: true,
      capitalCityId: country.cities[0].id,
      reputation: START_REPUTATION,
    };
    state.nations[nation.id] = nation;
  }

  // Städte
  for (const country of setup.countries) {
    if (!state.nations[country.id]) {
      throw new Error(`Land ${country.id} hat keinen Spieler.`);
    }
    for (const cityInput of country.cities) {
      if (!cityInput || typeof cityInput.id !== 'string' || cityInput.id.length === 0) {
        throw new Error(`Stadt ohne gültige Id in ${country.id}.`);
      }
      if (state.cities[cityInput.id]) {
        throw new Error(`Stadt doppelt: ${cityInput.id}`);
      }
      state.cities[cityInput.id] = {
        id: cityInput.id,
        name: cityInput.name,
        countryId: country.id,
        ownerId: country.id,
        population: Math.max(0, Math.floor(Number.isFinite(cityInput.population) ? cityInput.population : 0)),
        level: clampCityLevel(cityInput.level ?? 1),
        defense: clampDefenseLevel(cityInput.defense ?? START_DEFENSE_LEVEL),
        harbor: Boolean(cityInput.harbor),
        airport: Boolean(cityInput.airport),
        neighbors: [],
        seaNeighbors: [],
        units: {},
        vertrauen: VERTRAUEN_START,
        steuer: 'normal',
      };
    }
  }

  // Nachbarschaften (ungerichtet, nur bekannte Städte, ohne Selbstbezug)
  for (const country of setup.countries) {
    for (const cityInput of country.cities) {
      linkNeighbors(state, cityInput);
    }
  }

  // Starttruppen: 30.000 Infanterie (30 Einheiten) je Nation, gleichmäßig auf die Startstädte verteilt
  for (const nation of Object.values(state.nations)) {
    const owned = Object.values(state.cities).filter((city) => city.ownerId === nation.id);
    const base = Math.floor(START_INFANTRY_UNITS / owned.length);
    const remainder = START_INFANTRY_UNITS - base * owned.length;
    owned.forEach((city, index) => {
      const amount = base + (index === 0 ? remainder : 0);
      if (amount > 0) {
        city.units = {infantry: amount};
      }
    });
  }

  // Beziehungen: alle Paare beginnen in Frieden
  const nationIds = Object.keys(state.nations);
  for (let i = 0; i < nationIds.length; i++) {
    for (let j = i + 1; j < nationIds.length; j++) {
      const relation: Relation = createRelation(nationIds[i], nationIds[j], 0);
      state.relations[relationKey(nationIds[i], nationIds[j])] = relation;
    }
  }

  pushEvent(state, 'start', `Spiel gestartet: ${nationIds.length} Nationen kämpfen um die Europa-Krone.`);
  return state;
}

function linkNeighbors(state: GameState, cityInput: CityInput): void {
  const city = state.cities[cityInput.id];
  for (const rawNeighbor of cityInput.neighbors ?? []) {
    if (rawNeighbor === city.id || !state.cities[rawNeighbor]) {
      continue;
    }
    if (!city.neighbors.includes(rawNeighbor)) {
      city.neighbors.push(rawNeighbor);
    }
    const other = state.cities[rawNeighbor];
    if (!other.neighbors.includes(city.id)) {
      other.neighbors.push(city.id);
    }
  }
  // v6.9: Seeverbindungen kennzeichnen (nur bekannte Nachbarn, ungerichtet).
  for (const rawNeighbor of cityInput.seaNeighbors ?? []) {
    if (rawNeighbor === city.id || !city.neighbors.includes(rawNeighbor)) {
      continue;
    }
    if (!city.seaNeighbors) {
      city.seaNeighbors = [];
    }
    if (!city.seaNeighbors.includes(rawNeighbor)) {
      city.seaNeighbors.push(rawNeighbor);
    }
    const other = state.cities[rawNeighbor];
    if (!other.seaNeighbors) {
      other.seaNeighbors = [];
    }
    if (!other.seaNeighbors.includes(city.id)) {
      other.seaNeighbors.push(city.id);
    }
  }
}

// --- Tick ---

/** Ein Spieltick: Einkommen, Bau, Forschung, Diplomatie-Timer, Bewegung, Kämpfe, Sieg. */
export function stepTick(state: GameState): void {
  if (state.winnerId) {
    return;
  }
  state.tick += 1;
  schrittEreignisse(state);
  schrittVertrauen(state);
  stepEconomyPhase(state);
  stepBuilds(state);
  stepEinsaetze(state);
  stepResearch(state);
  stepDiplomacy(state);
  stepMissions(state);
  stepBattles(state);
  stepAutoAngriff(state);
  stepAiRegeln(state);
  checkVictory(state);
}

function stepEconomyPhase(state: GameState): void {
  // v7.8: Handelseinnahmen einmal je Tick fuer alle Nationen sammeln.
  const handelsBonus = new Map<string, number>();
  for (const relation of Object.values(state.relations)) {
    const deal = relation.tradeDeal;
    if (!deal || state.tick >= deal.endsTick) continue;
    handelsBonus.set(relation.a, (handelsBonus.get(relation.a) ?? 0) + deal.goldPerDay);
    handelsBonus.set(relation.b, (handelsBonus.get(relation.b) ?? 0) + deal.goldPerDay);
  }
  for (const nation of Object.values(state.nations)) {
    if (!nation.active) {
      continue;
    }
    nation.money += nationIncome(state, nation.id, handelsBonus.get(nation.id) ?? 0);
    nation.manpower += nationManpowerGain(state, nation.id);
    nation.politicalPower = Math.min(
      MAX_POLITICAL_POWER,
      nation.politicalPower +
        nationPoliticalPowerGain(nation) +
        ereignisMachtBonus(state, nation.id) +
        vertrauenMachtBonus(state, nation.id),
    );
  }
  if (wirtschaftsberichtFaellig(state)) {
    wirtschaftsbericht(state);
  }
}

function stepBuilds(state: GameState): void {
  const remaining: typeof state.builds = [];
  for (const order of state.builds) {
    const city = state.cities[order.cityId];
    const nation = state.nations[order.nationId];
    if (!city || !nation || !nation.active || city.ownerId !== order.nationId) {
      pushEvent(state, 'cancelled', `Bauauftrag in ${city ? city.name : order.cityId} wurde abgebrochen.`, {
        actorId: order.nationId,
        cityId: order.cityId,
      });
      continue;
    }
    order.ticksLeft -= 1;
    if (order.ticksLeft > 0) {
      remaining.push(order);
      continue;
    }
    const units: UnitCount = {[order.unit]: 1};
    deliverDefenders(state, city, units);
    pushEvent(state, 'build', `${nation.name} stellt 1 ${UNIT_DEFS[order.unit].name} in ${city.name} fertig.`, {
      actorId: order.nationId,
      cityId: city.id,
    });
  }
  state.builds = remaining;
}

function stepResearch(state: GameState): void {
  for (const nation of Object.values(state.nations)) {
    if (!nation.active || !nation.research) {
      continue;
    }
    nation.research.ticksLeft -= 1;
    if (nation.research.ticksLeft <= 0) {
      const techId = nation.research.techId;
      nation.research = null;
      if (!nation.technologies.includes(techId)) {
        nation.technologies.push(techId);
      }
      pushEvent(state, 'research', `${nation.name} hat ${techId} erforscht.`, {actorId: nation.id});
    }
  }
}

/** Schickt Truppen zurück in die Ausgangsstadt oder löst sie auf, wenn die Stadt weg ist. */
function withdrawUnits(state: GameState, nationId: string, fromCityId: string, units: UnitCount): void {
  const fromCity = getOwnedCity(state, nationId, fromCityId);
  if (fromCity) {
    addUnits(fromCity.units, units);
  }
}

function stepMissions(state: GameState): void {
  const remaining: Mission[] = [];
  for (const mission of state.missions) {
    const nation = state.nations[mission.nationId];
    const fromCity = state.cities[mission.fromCityId];
    const toCity = state.cities[mission.toCityId];
    if (!nation || !nation.active || !fromCity || !toCity) {
      pushEvent(state, 'cancelled', 'Ein Truppenzug wurde abgebrochen.', {actorId: mission.nationId});
      continue;
    }
    mission.ticksLeft -= 1;
    if (mission.ticksLeft > 0) {
      remaining.push(mission);
      continue;
    }
    if (mission.kind === 'move') {
      if (toCity.ownerId !== mission.nationId) {
        withdrawUnits(state, mission.nationId, mission.fromCityId, mission.units);
        pushEvent(state, 'cancelled', `${nation.name}: Zug nach ${toCity.name} aufgelöst (Stadt nicht mehr in eigener Hand).`, {
          actorId: mission.nationId,
          cityId: toCity.id,
        });
        continue;
      }
      deliverDefenders(state, toCity, mission.units);
      pushEvent(state, 'movement', `${describeUnits(mission.units)} aus ${nation.name} erreichen ${toCity.name}.`, {
        actorId: mission.nationId,
        cityId: toCity.id,
      });
      continue;
    }

    // Angriff
    const defenderId = toCity.ownerId;
    const defender = state.nations[defenderId];
    if (defenderId === mission.nationId || !defender || !defender.active || !atWar(state, mission.nationId, defenderId)) {
      withdrawUnits(state, mission.nationId, mission.fromCityId, mission.units);
      pushEvent(state, 'cancelled', `${nation.name}: Angriff auf ${toCity.name} abgebrochen (kein Krieg mehr).`, {
        actorId: mission.nationId,
        targetId: defenderId,
        cityId: toCity.id,
      });
      continue;
    }

    const existing = state.battles.find((battle) => battle.cityId === toCity.id);
    if (existing) {
      if (existing.attackerId === mission.nationId) {
        addUnits(existing.attackerUnits, mission.units);
        pushEvent(state, 'combat', `${nation.name} verstärkt die Belagerung von ${toCity.name}.`, {
          actorId: mission.nationId,
          targetId: defenderId,
          cityId: toCity.id,
        });
      } else {
        withdrawUnits(state, mission.nationId, mission.fromCityId, mission.units);
        pushEvent(state, 'cancelled', `${nation.name}: Angriff auf ${toCity.name} abgebrochen (Stadt wird bereits belagert).`, {
          actorId: mission.nationId,
          cityId: toCity.id,
        });
      }
      continue;
    }

    if (totalUnits(toCity.units) === 0) {
      // Niemand verteidigt: Stadt fällt sofort.
      captureCity(state, toCity, mission.nationId, mission.units, defenderId);
      continue;
    }

    const battle: BattleState = {
      id: nextId(state, 'battle'),
      cityId: toCity.id,
      attackerId: mission.nationId,
      defenderId,
      attackerUnits: {...mission.units},
      defenderUnits: {...toCity.units},
      attackerMults: attackMultsFor(nation.technologies),
      defenderMults: defenseMultsFor(defender.technologies, toCity),
      attackerCarry: 0,
      defenderCarry: 0,
      round: 0,
      startTick: state.tick,
    };
    toCity.units = {};
    state.battles.push(battle);
    pushEvent(
      state,
      'combat',
      `${nation.name} beginnt die Schlacht um ${toCity.name} gegen ${defender.name} (${describeUnits(battle.attackerUnits)} gegen ${describeUnits(battle.defenderUnits)}).`,
      {actorId: nation.id, targetId: defenderId, cityId: toCity.id},
    );
  }
  state.missions = remaining;
}

function stepBattles(state: GameState): void {
  const snapshot = [...state.battles];
  for (const battle of snapshot) {
    const city = state.cities[battle.cityId];
    const attacker = state.nations[battle.attackerId];
    const defender = state.nations[battle.defenderId];
    if (!city || !attacker || !defender || !attacker.active || !defender.active || city.ownerId !== battle.defenderId || !atWar(state, battle.attackerId, battle.defenderId)) {
      removeBattle(state, battle.id);
      if (city && defender && city.ownerId === battle.defenderId) {
        deliverDefenders(state, city, battle.defenderUnits);
      }
      pushEvent(state, 'cancelled', `Die Schlacht um ${city ? city.name : battle.cityId} wurde abgebrochen.`, {
        actorId: battle.attackerId,
        targetId: battle.defenderId,
        cityId: battle.cityId,
      });
      continue;
    }

    const result = combatRound(
      battle.attackerUnits,
      battle.defenderUnits,
      battle.attackerMults,
      battle.defenderMults,
      battle.attackerCarry,
      battle.defenderCarry,
      {inCity: true},
    );
    battle.attackerUnits = result.attackerLeft;
    battle.defenderUnits = result.defenderLeft;
    battle.attackerCarry = result.attackerCarry;
    battle.defenderCarry = result.defenderCarry;
    battle.round += 1;

    const attackerLossCount = totalUnits(result.attackerLosses);
    const defenderLossCount = totalUnits(result.defenderLosses);
    pushEvent(
      state,
      'combat',
      `Schlacht um ${city.name}, Runde ${battle.round}: ${attacker.name} verliert ${describeUnits(result.attackerLosses)}, ${defender.name} verliert ${describeUnits(result.defenderLosses)}.`,
      {actorId: battle.attackerId, targetId: battle.defenderId, cityId: city.id},
    );

    const attackerLeft = totalUnits(battle.attackerUnits);
    const defenderLeft = totalUnits(battle.defenderUnits);
    const over = defenderLeft === 0 || attackerLeft === 0 || battle.round >= MAX_COMBAT_ROUNDS;
    if (!over) {
      continue;
    }

    removeBattle(state, battle.id);
    if (attackerLeft === 0 || defenderLeft > 0) {
      // Verteidiger hält die Stadt (auch bei Gleichstand oder Rundenlimit).
      if (defenderLeft > 0) {
        deliverDefenders(state, city, battle.defenderUnits);
      }
      pushEvent(
        state,
        'combat',
        `${defender.name} hält ${city.name} (Verluste: ${attackerLossCount} zu ${defenderLossCount} Einheiten in dieser Runde).`,
        {actorId: battle.attackerId, targetId: battle.defenderId, cityId: city.id},
      );
      continue;
    }
    captureCity(state, city, battle.attackerId, battle.attackerUnits, battle.defenderId);
  }
}

function removeBattle(state: GameState, battleId: string): void {
  state.battles = state.battles.filter((battle) => battle.id !== battleId);
}

/** Stadt wechselt den Besitzer; hat der Verlierer keine Städte mehr, wird er annektiert. */
function captureCity(state: GameState, city: CityState, attackerId: string, remainingUnits: UnitCount, defenderId: string): void {
  const previousOwner = city.ownerId;
  const attacker = state.nations[attackerId];
  // Beute: Eroberung bringt Geld, die Besatzung kostet zusaetzlich Truppen.
  const loot = CONQUEST_LOOT_BASE + CONQUEST_LOOT_PER_CITY_LEVEL * city.level;
  const occupationDamage = Math.floor(
    (powerOf(remainingUnits, attackMultsFor(attacker ? attacker.technologies : [])) * CONQUEST_OCCUPATION_LOSS_PCT) / 100,
  );
  applyDamage(remainingUnits, occupationDamage);
  if (attacker && attacker.active) {
    attacker.money += loot;
  }
  // Besitzerwechsel, Hauptstadt (Goldring), abbrechende Auftraege und Meldung in game/eroberung.
  const eroberung = erobereStadt(state, city.id, attackerId, remainingUnits, defenderId);
  if (!eroberung) return;
  if (attacker && attacker.active) {
    pushEvent(state, 'economy', `${attacker.name} macht in ${city.name} ${loot} Geld Beute.`, {actorId: attackerId, cityId: city.id});
  }
  recordOccupation(state, city.id, attackerId);
  pushEvent(
    state,
    'economy',
    `${city.name} zahlt nach der Eroberung 5 Tage lang nur halbes Einkommen.`,
    {actorId: attackerId, cityId: city.id},
  );
  // Laufende Friedensangebote/Kriegsdiplomatie bleiben, nur Besitz wechselt.
  if (previousOwner !== attackerId && eroberung.annexion) {
    annexNation(state, defenderId, attackerId);
  }
}

// --- Sieg ---

/** Prüft, ob nur noch eine Nation Städte hat; setzt dann winnerId. */
export function checkVictory(state: GameState): string | null {
  if (state.winnerId) {
    return state.winnerId;
  }
  const alive = Object.values(state.nations).filter((nation) => nation.active && countNationCities(state, nation.id) > 0);
  if (alive.length === 1 && Object.keys(state.nations).length > 1) {
    state.winnerId = alive[0].id;
    pushEvent(state, 'victory', `${alive[0].name} beherrscht Europa und gewinnt das Spiel.`, {actorId: alive[0].id});
    return state.winnerId;
  }
  return null;
}

// --- Befehle ---

const COMMAND_TYPES = new Set([
  'upgradeCity',
  'upgradeDefense',
  'buildUnit',
  'startResearch',
  'moveUnits',
  'attackCity',
  'declareWar',
  'offerAlliance',
  'respondAlliance',
  'breakAlliance',
  'offerPeace',
  'respondPeace',
  'offerPact',
  'respondPact',
  'breakPact',
  'offerTrade',
  'respondTrade',
  'requestAllianceHelp',
  'setSteuer',
  'spawnUnit',
  'setAutoAngriff',
]);

/**
 * Führt einen Befehl eines Spielers aus, nachdem er geprüft wurde.
 * Der Zustand wird nur bei ok = true verändert.
 */
export function applyCommand(state: GameState, playerId: string, command: Command): CommandResult {
  if (state.winnerId) {
    return {ok: false, reason: 'Das Spiel ist beendet.'};
  }
  if (!command || typeof command !== 'object' || typeof (command as {type?: unknown}).type !== 'string') {
    return {ok: false, reason: 'Ungültiger Befehl.'};
  }
  if (!COMMAND_TYPES.has(command.type)) {
    return {ok: false, reason: `Unbekannter Befehl: ${(command as {type: string}).type}.`};
  }
  const player = state.players[playerId];
  if (!player) {
    return {ok: false, reason: 'Unbekannter Spieler.'};
  }
  const nation = state.nations[player.nationId];
  if (!nation || !nation.active) {
    return {ok: false, reason: 'Nation ist ausgeschieden.'};
  }
  const nationId = nation.id;

  switch (command.type) {
    case 'upgradeCity':
      return upgradeCity(state, nationId, command.cityId);
    case 'upgradeDefense':
      return upgradeDefense(state, nationId, command.cityId);
    case 'buildUnit':
      return buildUnit(state, nationId, command.cityId, command.unit, command.count ?? 1);
    case 'startResearch':
      return startResearch(state, nationId, command.techId);
    case 'moveUnits':
      return moveUnits(state, nationId, command.fromCityId, command.toCityId, command.units);
    case 'attackCity':
      return attackCity(state, nationId, command.fromCityId, command.toCityId, command.units);
    case 'declareWar':
      return declareWar(state, nationId, command.targetNationId);
    case 'offerAlliance':
      return offerAlliance(state, nationId, command.targetNationId);
    case 'respondAlliance':
      return respondAlliance(state, nationId, command.targetNationId, command.accept === true);
    case 'breakAlliance':
      return breakAlliance(state, nationId, command.targetNationId);
    case 'offerPeace':
      return offerPeace(state, nationId, command.targetNationId, command.reparationsPct);
    case 'respondPeace':
      return respondPeace(state, nationId, command.targetNationId, command.accept === true);
    case 'offerPact':
      return offerPact(state, nationId, command.targetNationId);
    case 'respondPact':
      return respondPact(state, nationId, command.targetNationId, command.accept === true);
    case 'breakPact':
      return breakPact(state, nationId, command.targetNationId);
    case 'offerTrade':
      return offerTrade(state, nationId, command.targetNationId);
    case 'respondTrade':
      return respondTrade(state, nationId, command.targetNationId, command.accept === true);
    case 'requestAllianceHelp':
      return askAllianceHelp(state, nationId, command.targetNationId);
    case 'setSteuer':
      return setzeSteuer(state, nationId, command.cityId, command.stufe);
    case 'spawnUnit':
      return einsatzStarten(state, nationId, command.cityId, command.unit, command.count ?? 1);
    case 'setAutoAngriff':
      return setzeAutoAngriff(state, nationId, command.cityId, command.name, command.units, command.an === true);
    default:
      return {ok: false, reason: 'Unbekannter Befehl.'};
  }
}

// --- Speichern / Laden ---

/** Serialisiert den Spielstand als JSON-Text (inkl. Versionsfeld). */
export function serializeGame(state: GameState): string {
  return JSON.stringify({...state, version: GAME_SAVE_VERSION});
}

/** Bereinigt eine Truppenmenge: nur bekannte Typen mit positiven ganzen Zahlen (fehlende = 0). */
function sanitizeUnitCount(raw: unknown): UnitCount {
  const result: UnitCount = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return result;
  }
  const record = raw as Record<string, unknown>;
  for (const type of UNIT_TYPES) {
    const value = record[type];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      result[type] = Math.floor(value);
    }
  }
  return result;
}

/** Lädt einen Spielstand aus JSON; wirft bei kaputtem Text oder falscher Version. */
export function deserializeGame(json: string): GameState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Spielstand ist kein gültiges JSON.');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Spielstand hat ein ungültiges Format.');
  }
  const raw = parsed as Partial<GameState>;
  if (raw.version !== GAME_SAVE_VERSION) {
    throw new Error(`Nicht unterstützte Spielstand-Version: ${String(raw.version)}.`);
  }
  if (
    typeof raw.tick !== 'number' ||
    typeof raw.nextId !== 'number' ||
    typeof raw.players !== 'object' || raw.players === null ||
    typeof raw.playerNation !== 'object' || raw.playerNation === null ||
    typeof raw.nations !== 'object' || raw.nations === null ||
    typeof raw.cities !== 'object' || raw.cities === null ||
    typeof raw.relations !== 'object' || raw.relations === null ||
    !Array.isArray(raw.builds) ||
    !Array.isArray(raw.missions) ||
    !Array.isArray(raw.battles) ||
    !Array.isArray(raw.events)
  ) {
    throw new Error('Spielstand ist unvollständig.');
  }
  const state = raw as GameState;
  if (state.winnerId === undefined) {
    state.winnerId = null;
  }
  // Alte Spielstaende ohne Spielstufe laufen als Normal.
  state.spielstufe = spielstufeAusState(state);
  // Alte Spielstaende ohne Wirtschaftsdaten laden mit leerem Wirtschaftsstand (keine Routen).
  state.wirtschaft = sanitizeWirtschaft(state.wirtschaft);
  ensureWirtschaft(state);
  // Alte Spielstaende ohne Ereignisse laden mit leerer Liste laufender Folgen.
  sanitizeEreignisse(state);
  // Alte Spielstaende ohne Ruf und ohne Pakt-Felder weiter laden (Standardwerte ergaenzen).
  for (const nation of Object.values(state.nations)) {
    if (typeof nation.reputation !== 'number' || !Number.isFinite(nation.reputation)) {
      nation.reputation = START_REPUTATION;
    } else {
      nation.reputation = Math.min(100, Math.max(0, Math.round(nation.reputation)));
    }
  }
  for (const relation of Object.values(state.relations)) {
    if (relation.pactOffer === undefined) relation.pactOffer = null;
    if (typeof relation.pactUntilTick !== 'number') relation.pactUntilTick = 0;
    if (typeof relation.noPeaceUntilTick !== 'number') relation.noPeaceUntilTick = 0;
    if (typeof relation.peaceCooldownUntilTick !== 'number') relation.peaceCooldownUntilTick = 0;
    if (typeof relation.allianceCooldownUntilTick !== 'number') relation.allianceCooldownUntilTick = 0;
    if (typeof relation.pactCooldownUntilTick !== 'number') relation.pactCooldownUntilTick = 0;
    if (typeof relation.helpRequestedBy !== 'string') relation.helpRequestedBy = null;
    if (typeof relation.helpRequestedUntilTick !== 'number') relation.helpRequestedUntilTick = 0;
    if (relation.tradeOffer === undefined) relation.tradeOffer = null;
    if (relation.tradeDeal === undefined) relation.tradeDeal = null;
    if (typeof relation.tradeCooldownUntilTick !== 'number') relation.tradeCooldownUntilTick = 0;
    if (relation.status === 'pact' && !relation.pactUntilTick) {
      relation.pactUntilTick = state.tick;
    }
  }
  // Alte Spielstaende kennen nur Infanterie: fehlende Arten gelten als 0,
  // ungueltige Werte werden bereinigt (nichts wird geloescht oder umgeschrieben).
  for (const city of Object.values(state.cities)) {
    city.units = sanitizeUnitCount(city.units);
    // Alte Spielstaende ohne Vertrauen laden mit 70 und normalen Steuern.
    const vertrauen = (city as {vertrauen?: unknown}).vertrauen;
    city.vertrauen = typeof vertrauen === 'number' && Number.isFinite(vertrauen) ? clampVertrauen(vertrauen) : VERTRAUEN_START;
    city.steuer = steuerStufeGueltig((city as {steuer?: unknown}).steuer) ? city.steuer : 'normal';
  }
  for (const mission of state.missions) {
    mission.units = sanitizeUnitCount(mission.units);
  }
  // v5.16: Alte Spielstaende ohne Einsaetze/Auto-Angriffe laden mit leeren Listen.
  if (!Array.isArray(state.spawns)) state.spawns = [];
  state.spawns = state.spawns
    .filter((order) => order && typeof order === 'object' && typeof order.cityId === 'string' && typeof order.nationId === 'string' && UNIT_TYPES.includes(order.unit))
    .map((order) => ({
      id: typeof order.id === 'string' ? order.id : `spawn-${state.nextId++}`,
      nationId: order.nationId,
      cityId: order.cityId,
      unit: order.unit,
      ticksLeft: Math.max(1, Math.floor(Number.isFinite(order.ticksLeft) ? order.ticksLeft : 1)),
      totalTicks: Math.max(1, Math.floor(Number.isFinite(order.totalTicks) ? order.totalTicks : 1)),
    }));
  if (!Array.isArray(state.autoAngriffe)) state.autoAngriffe = [];
  state.autoAngriffe = state.autoAngriffe
    .filter((auftrag) => auftrag && typeof auftrag === 'object' && typeof auftrag.cityId === 'string' && typeof auftrag.nationId === 'string')
    .map((auftrag) => ({
      id: typeof auftrag.id === 'string' ? auftrag.id : `auto-${state.nextId++}`,
      nationId: auftrag.nationId,
      cityId: auftrag.cityId,
      name: typeof auftrag.name === 'string' && auftrag.name.length > 0 ? auftrag.name : 'Trupp',
      units: sanitizeUnitCount(auftrag.units),
    }));
  for (const battle of state.battles) {
    battle.attackerUnits = sanitizeUnitCount(battle.attackerUnits);
    battle.defenderUnits = sanitizeUnitCount(battle.defenderUnits);
    if (typeof battle.attackerCarry !== 'number') {
      battle.attackerCarry = 0;
    }
    if (typeof battle.defenderCarry !== 'number') {
      battle.defenderCarry = 0;
    }
  }
  // Alte Spielstaende ohne Wichtigkeit: aus Art und Zusatzangaben ergaenzen (Reihenfolge bleibt).
  for (const event of state.events) {
    event.wichtigkeit = standardWichtigkeit(event.type, event.text, event);
  }
  return state;
}

/** Nur für Anzeige/Tests: Ereignisse eines Typs seit einem Tick. */
export function eventsOfType(state: GameState, type: GameEventType, sinceTick = 0): string[] {
  return state.events.filter((event) => event.type === type && event.tick >= sinceTick).map((event) => event.text);
}

/** Nur für Anzeige/Tests: Namen der noch aktiven Nationen. */
export function activeNationIds(state: GameState): string[] {
  return Object.values(state.nations)
    .filter((nation) => nation.active)
    .map((nation) => nation.id)
    .sort();
}
