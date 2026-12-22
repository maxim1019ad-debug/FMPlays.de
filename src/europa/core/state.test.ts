import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTestGame, runTicks, testSetup} from './testFixture';
import {
  activeNationIds,
  applyCommand,
  createGame,
  deserializeGame,
  serializeGame,
  stepTick,
} from './state';
import {
  MAX_POLITICAL_POWER,
  PP_COST_DECLARE_WAR,
  TECHS,
  UNIT_TYPES,
  totalUnits,
  unitCount,
} from './balance';
import {GAME_SAVE_VERSION, MAX_EVENTS} from './types';
import type {Command, GameSetup, GameState, UnitCount} from './types';
import {atWar, getRelation} from './diplomacy';

test('Ungültige Befehle werden abgelehnt und ändern nichts', () => {
  const state = createTestGame();
  const before = serializeGame(state);

  // Unbekannter Spieler / unbekannter Befehl / kaputter Befehl
  assert.equal(applyCommand(state, 'gibtsnicht', {type: 'upgradeCity', cityId: 'berlin'}).ok, false);
  assert.equal(applyCommand(state, 'p1', {type: 'weltraum' } as unknown as Command).ok, false);
  assert.equal(applyCommand(state, 'p1', null as unknown as Command).ok, false);

  // Fremde Stadt: Upgrade, Verteidigung, Bau
  const foreignUpgrade = applyCommand(state, 'p1', {type: 'upgradeCity', cityId: 'paris'});
  assert.equal(foreignUpgrade.ok, false);
  assert.match(foreignUpgrade.reason ?? '', /gehört nicht dem Spieler/);
  assert.equal(applyCommand(state, 'p1', {type: 'upgradeDefense', cityId: 'paris'}).ok, false);
  assert.equal(applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'paris', unit: 'infantry'}).ok, false);
  // Unbekannte Stadt
  assert.equal(applyCommand(state, 'p1', {type: 'upgradeCity', cityId: 'atlantis'}).ok, false);
  assert.equal(applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'atlantis', unit: 'infantry'}).ok, false);

  // Zu wenig Geld (Startgeld reicht nicht für zwei Upgrades)
  state.nations.DE.money = 100;
  const afterMoney = serializeGame(state);
  const poor = applyCommand(state, 'p1', {type: 'upgradeCity', cityId: 'berlin'});
  assert.equal(poor.ok, false);
  assert.match(poor.reason ?? '', /Nicht genug Geld/);
  assert.equal(serializeGame(state), afterMoney);
  state.nations.DE.money = 600;

  // Ungültige Truppenangaben
  assert.equal(applyCommand(state, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'hamburg', units: {}}).ok, false);
  assert.equal(applyCommand(state, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'hamburg', units: {infantry: 0}}).ok, false);
  assert.equal(applyCommand(state, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'hamburg', units: {infantry: -2}}).ok, false);
  assert.equal(applyCommand(state, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'hamburg', units: {infantry: 1.5}}).ok, false);
  assert.equal(applyCommand(state, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'hamburg', units: {raumschiff: 1} as unknown as UnitCount}).ok, false);
  // Mehr Truppen als vorhanden
  const tooMany = applyCommand(state, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'hamburg', units: {infantry: 999}});
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.reason ?? '', /Nicht genug Infanterie/);
  // Ziel ist eigene Stadt / Ausgangsstadt / fremde Stadt ohne Krieg
  assert.equal(applyCommand(state, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'berlin', units: {infantry: 1}}).ok, false);
  assert.equal(applyCommand(state, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'paris', units: {infantry: 1}}).ok, false);
  assert.equal(applyCommand(state, 'p1', {type: 'attackCity', fromCityId: 'berlin', toCityId: 'paris', units: {infantry: 1}}).ok, false);
  // Frieden ohne Krieg
  assert.equal(applyCommand(state, 'p1', {type: 'offerPeace', targetNationId: 'FR', reparationsPct: 10}).ok, false);
  assert.equal(applyCommand(state, 'p1', {type: 'respondPeace', targetNationId: 'FR', accept: true}).ok, false);
  // Bündnisbruch ohne Bündnis
  assert.equal(applyCommand(state, 'p1', {type: 'breakAlliance', targetNationId: 'FR'}).ok, false);
  // Antwort ohne Angebot
  assert.equal(applyCommand(state, 'p1', {type: 'respondAlliance', targetNationId: 'FR', accept: true}).ok, false);

  // Nach all den abgelehnten Befehlen ist der Zustand bis auf das zurückgesetzte Geld identisch
  const parsedBefore = JSON.parse(before);
  const parsedNow = JSON.parse(serializeGame(state));
  parsedBefore.nations.DE.money = 600;
  assert.deepStrictEqual(parsedNow, parsedBefore);
});

test('createGame prüft die Eingabe', () => {
  const setup = testSetup();
  assert.throws(() => createGame({countries: setup.countries.slice(0, 1), players: setup.players.slice(0, 1)}), /Mindestens zwei Länder/);
  assert.throws(() => createGame({countries: setup.countries, players: setup.players.slice(0, 2)}), /genau einen Spieler/);
  assert.throws(
    () =>
      createGame({
        countries: setup.countries,
        players: [setup.players[0], setup.players[1], {...setup.players[2], countryId: 'XX'}],
      }),
    /unbekanntes Land/,
  );
  const duplicateCity = testSetup();
  duplicateCity.countries[1].cities[0].id = 'berlin';
  assert.throws(() => createGame(duplicateCity), /Stadt doppelt/);

  // Startwerte und Nachbarschaften sind symmetrisch
  const state = createGame(setup);
  assert.equal(state.tick, 0);
  assert.equal(state.winnerId, null);
  assert.equal(state.nations.DE.money, 600);
  assert.equal(state.nations.DE.manpower, 2000);
  assert.equal(state.nations.DE.politicalPower, 100);
  assert.equal(totalUnits(state.cities.berlin.units) + totalUnits(state.cities.hamburg.units), 30);
  assert.ok(state.cities.berlin.neighbors.includes('paris'));
  assert.ok(state.cities.paris.neighbors.includes('berlin'));
  assert.equal(Object.keys(state.relations).length, 3);
  assert.equal(state.events[0].type, 'start');
});

test('Sieg-Prüfung: letzte Nation gewinnt, danach ist Schluss', () => {
  const setup: GameSetup = {
    countries: [
      {id: 'DE', name: 'Deutschland', color: '#333333', cities: [{id: 'berlin', name: 'Berlin', population: 1000000, neighbors: ['paris']}]},
      {id: 'FR', name: 'Frankreich', color: '#2255aa', cities: [{id: 'paris', name: 'Paris', population: 1000000, neighbors: ['berlin']}]},
    ],
    players: [
      {id: 'p1', name: 'Anna', kind: 'human', countryId: 'DE'},
      {id: 'p2', name: 'Bot', kind: 'ai', countryId: 'FR'},
    ],
  };
  const state = createGame(setup);
  assert.equal(state.winnerId, null);
  state.cities.paris.units = {infantry: 1};
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'attackCity', fromCityId: 'berlin', toCityId: 'paris', units: {infantry: 30}}).ok, true);

  runTicks(state, 1);
  assert.equal(state.cities.paris.ownerId, 'DE');
  assert.equal(state.nations.FR.active, false);
  assert.equal(state.winnerId, 'DE');
  assert.deepStrictEqual(activeNationIds(state), ['DE']);
  assert.ok(state.events.some((event) => event.type === 'victory' && event.text.includes('gewinnt das Spiel')));

  // Nach dem Sieg läuft kein Tick und kein Befehl mehr
  const frozen = serializeGame(state);
  stepTick(state);
  stepTick(state);
  assert.equal(serializeGame(state), frozen);
  const afterWin = applyCommand(state, 'p1', {type: 'upgradeCity', cityId: 'berlin'});
  assert.equal(afterWin.ok, false);
  assert.match(afterWin.reason ?? '', /beendet/);
});

test('Speichern und Laden ergibt einen identischen Zustand (mit Versionsfeld)', () => {
  const state = createTestGame();
  state.nations.DE.money = 2000;
  state.nations.DE.manpower = 10000;
  assert.equal(applyCommand(state, 'p1', {type: 'upgradeCity', cityId: 'berlin'}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'tank', count: 2}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'startResearch', techId: 'logistics'}).ok, true);
  runTicks(state, 5);
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'attackCity', fromCityId: 'berlin', toCityId: 'paris', units: {infantry: 10}}).ok, true);
  runTicks(state, 3);

  const json = serializeGame(state);
  assert.equal(JSON.parse(json).version, GAME_SAVE_VERSION);
  const loaded = deserializeGame(json);
  assert.deepStrictEqual(loaded, state);
  assert.notEqual(loaded, state);
  // Weiterspielen mit dem geladenen Stand ergibt denselben Verlauf
  const original = deserializeGame(json);
  runTicks(state, 20);
  runTicks(loaded, 20);
  assert.equal(serializeGame(loaded), serializeGame(state));
  assert.equal(serializeGame(original), json);

  // Kaputte / falsche Spielstände werden abgelehnt
  assert.throws(() => deserializeGame('kein json'), /JSON/);
  assert.throws(() => deserializeGame('[]'), /Format/);
  assert.throws(() => deserializeGame(JSON.stringify({...JSON.parse(json), version: 999})), /Version/);
  assert.throws(() => deserializeGame(JSON.stringify({version: GAME_SAVE_VERSION, tick: 1})), /unvollständig/);
});

function runScript(state: GameState): void {
  state.nations.DE.money = 3000;
  state.nations.DE.manpower = 20000;
  assert.equal(applyCommand(state, 'p1', {type: 'upgradeCity', cityId: 'berlin'}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'upgradeDefense', cityId: 'berlin'}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'tank', count: 2}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'hamburg', unit: 'infantry', count: 3}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'startResearch', techId: 'logistics'}).ok, true);
  runTicks(state, 12);
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'attackCity', fromCityId: 'berlin', toCityId: 'paris', units: {infantry: 15, tank: 2}}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'moveUnits', fromCityId: 'hamburg', toCityId: 'berlin', units: {infantry: 5}}).ok, true);
  runTicks(state, 25);
  assert.equal(applyCommand(state, 'p1', {type: 'offerAlliance', targetNationId: 'PL'}).ok, true);
  assert.equal(applyCommand(state, 'p3', {type: 'respondAlliance', targetNationId: 'DE', accept: true}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'breakAlliance', targetNationId: 'PL'}).ok, true);
  runTicks(state, 70);
  // Durch die KI-Kriegsregeln kann sich die Lage verschoben haben: nur angreifen, wenn es geht.
  const zielNation = state.cities.warschau.ownerId;
  if (zielNation !== 'DE' && state.nations[zielNation]?.active && state.cities.berlin.ownerId === 'DE') {
    if (!atWar(state, 'DE', zielNation)) {
      applyCommand(state, 'p1', {type: 'declareWar', targetNationId: zielNation});
    }
    if (atWar(state, 'DE', zielNation)) {
      state.cities.berlin.units = {infantry: 5};
      assert.equal(applyCommand(state, 'p1', {type: 'attackCity', fromCityId: 'berlin', toCityId: 'warschau', units: {infantry: 5}}).ok, true);
    }
  }
  runTicks(state, 30);
}

test('Determinismus: gleicher Zustand + gleiche Befehle = gleiches Ergebnis', () => {
  const first = createTestGame();
  const second = createTestGame();
  runScript(first);
  runScript(second);
  assert.equal(serializeGame(first), serializeGame(second));
  assert.ok(first.tick > 100);
  assert.ok(first.events.length > 10);

  // Auch ein bereits laufender Stand verhält sich mit denselben Befehlen gleich
  const cloneA = deserializeGame(serializeGame(first));
  const cloneB = deserializeGame(serializeGame(first));
  for (const state of [cloneA, cloneB]) {
    state.nations.DE.money = 5000;
    applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'artillery', count: 2});
    applyCommand(state, 'p1', {type: 'startResearch', techId: 'agriculture'});
    runTicks(state, 40);
  }
  assert.equal(serializeGame(cloneA), serializeGame(cloneB));
});

/** Einfache, feste Test-KI: baut, forscht, erklärt Krieg und greift Nachbarn an. */
export function botTurn(state: GameState, playerId: string): void {
  const player = state.players[playerId];
  if (!player) {
    return;
  }
  const nation = state.nations[player.nationId];
  if (!nation || !nation.active) {
    return;
  }
  const cities = Object.values(state.cities)
    .filter((city) => city.ownerId === nation.id)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (cities.length === 0) {
    return;
  }

  // 1. Angriff: Nachbarstadt einer Nation im Krieg, wenn genug Truppen bereitstehen
  for (const city of cities) {
    for (const neighborId of [...city.neighbors].sort()) {
      const target = state.cities[neighborId];
      if (!target || target.ownerId === nation.id || !atWar(state, nation.id, target.ownerId)) {
        continue;
      }
      if (totalUnits(city.units) < 20) {
        continue;
      }
      const send: UnitCount = {};
      for (const type of UNIT_TYPES) {
        const amount = Math.floor(unitCount(city.units, type) * 0.6);
        if (amount > 0) {
          send[type] = amount;
        }
      }
      if (totalUnits(send) > 0) {
        applyCommand(state, playerId, {type: 'attackCity', fromCityId: city.id, toCityId: target.id, units: send});
        return;
      }
    }
  }

  // 2. Krieg erklären (alle 30 Ticks prüfen)
  if (state.tick % 30 === 0 && nation.politicalPower >= PP_COST_DECLARE_WAR + 20) {
    for (const city of cities) {
      for (const neighborId of [...city.neighbors].sort()) {
        const target = state.cities[neighborId];
        if (!target || target.ownerId === nation.id) {
          continue;
        }
        const other = state.nations[target.ownerId];
        if (!other || !other.active) {
          continue;
        }
        const relation = getRelation(state, nation.id, other.id);
        if (relation.status === 'peace' && state.tick > relation.truceUntilTick) {
          if (applyCommand(state, playerId, {type: 'declareWar', targetNationId: other.id}).ok) {
            return;
          }
        }
      }
    }
  }

  // 3. Einheiten bauen
  const buildCity = cities[0];
  if (nation.money >= 400 && nation.manpower >= 400) {
    if (applyCommand(state, playerId, {type: 'buildUnit', cityId: buildCity.id, unit: 'tank', count: 1}).ok) {
      return;
    }
  }
  if (nation.money >= 150 && nation.manpower >= 1000) {
    if (applyCommand(state, playerId, {type: 'buildUnit', cityId: buildCity.id, unit: 'infantry', count: 1}).ok) {
      return;
    }
  }

  // 4. Stadt ausbauen
  if (nation.money >= 800 && nation.manpower >= 500) {
    const cheapest = [...cities].sort((a, b) => a.level - b.level || (a.id < b.id ? -1 : 1))[0];
    if (applyCommand(state, playerId, {type: 'upgradeCity', cityId: cheapest.id}).ok) {
      return;
    }
  }

  // 5. Forschung
  if (!nation.research) {
    const tech = TECHS.find((entry) => !nation.technologies.includes(entry.id) && nation.money >= entry.cost + 800);
    if (tech) {
      applyCommand(state, playerId, {type: 'startResearch', techId: tech.id});
    }
  }
}

test('600-Tick-Simulation mit 3 einfachen Test-Spielern läuft ohne Fehler durch', () => {
  const state = createTestGame();
  // Ereignisse koennen aus der auf 1000 Eintraege begrenzten Liste fallen; deshalb waehrend der Partie mitschreiben.
  const gesehen = new Set<string>();
  for (let i = 0; i < 600; i++) {
    if (state.winnerId) {
      break; // Partie vorzeitig entschieden: stepTick wäre ab hier wirkungslos
    }
    const tickVorher = state.tick;
    for (const playerId of ['p1', 'p2', 'p3']) {
      botTurn(state, playerId);
    }
    stepTick(state);
    for (const event of state.events) {
      if (event.tick >= tickVorher) {
        gesehen.add(event.type);
      }
    }
  }

  assert.ok(state.tick === 600 || state.winnerId !== null, `Tick ${state.tick}, Sieger ${state.winnerId}`);
  assert.ok(state.events.length > 0 && state.events.length <= MAX_EVENTS);
  // Die Simulation hat wirklich gespielt: Krieg, Kämpfe und Eroberungen
  assert.ok(gesehen.has('war') || Object.values(state.relations).some((relation) => relation.warStartTick !== null));
  assert.ok(gesehen.has('combat'));
  assert.ok(gesehen.has('capture'));
  assert.ok(gesehen.has('build'));

  // Alle Werte bleiben in gültigen Grenzen
  for (const nation of Object.values(state.nations)) {
    assert.ok(Number.isInteger(nation.money) && nation.money >= 0, `Geld von ${nation.id}`);
    assert.ok(Number.isInteger(nation.manpower) && nation.manpower >= 0, `Mannstärke von ${nation.id}`);
    assert.ok(nation.politicalPower >= 0 && nation.politicalPower <= MAX_POLITICAL_POWER, `Macht von ${nation.id}`);
    assert.ok(Array.isArray(nation.technologies));
  }
  for (const city of Object.values(state.cities)) {
    assert.ok(city.level >= 1 && city.level <= 10);
    assert.ok(city.defense >= 1 && city.defense <= 10);
    for (const type of UNIT_TYPES) {
      const amount = unitCount(city.units, type);
      assert.ok(Number.isInteger(amount) && amount >= 0);
    }
    const owner = state.nations[city.ownerId];
    assert.ok(owner && owner.active, `Besitzer von ${city.id} ist aktiv`);
  }
  for (const battle of state.battles) {
    assert.ok(totalUnits(battle.attackerUnits) > 0);
    assert.ok(totalUnits(battle.defenderUnits) > 0);
    assert.ok(battle.round >= 1);
  }
  // Der Stand lässt sich speichern und identisch wieder laden
  assert.deepStrictEqual(deserializeGame(serializeGame(state)), state);
});
