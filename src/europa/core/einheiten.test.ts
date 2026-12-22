import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTestGame, fight, runTicks} from './testFixture';
import {applyCommand, deserializeGame, serializeGame} from './state';
import {nationIncome, reachTicks} from './economy';
import {GAME_SAVE_VERSION} from './types';
import {
  CITY_INCOME,
  START_MONEY,
  UNIT_DEFS,
  UNIT_TYPES,
  totalUnits,
  unitCount,
} from './balance';
import {describeUnits} from './combat';
import type {GameState, UnitCount} from './types';

const OPEN = {inCity: false};
const CITY = {inCity: true};

function winner(attacker: UnitCount, defender: UnitCount, inCity: boolean): 'attacker' | 'defender' | 'draw' {
  const result = fight(attacker, defender, 1, 1, inCity ? CITY : OPEN);
  const a = totalUnits(result.attackerLeft);
  const d = totalUnits(result.defenderLeft);
  if (d === 0 && a > 0) return 'attacker';
  if (a === 0 && d > 0) return 'defender';
  return 'draw';
}

test('Kampf-Tabelle: jede Einheit hat klare Staerken und Schwaechen', () => {
  // [Angreifer, Verteidiger, in der Stadt?, erwarteter Sieger, Begruendung]
  const faelle: [UnitCount, UnitCount, boolean, 'attacker' | 'defender', string][] = [
    [{infantry: 25}, {infantry: 20}, false, 'attacker', 'Mehr Infanterie gewinnt im Feld'],
    [{infantry: 10}, {infantry: 20}, false, 'defender', 'Weniger Infanterie verliert'],
    [{tank: 5}, {infantry: 20}, false, 'attacker', 'Panzer stark im offenen Feld'],
    [{tank: 5}, {infantry: 20}, true, 'defender', 'Panzer schwach in Staedten'],
    [{aircraft: 4}, {infantry: 20}, false, 'attacker', 'Flugzeuge stark gegen Infanterie im Feld'],
    [{aircraft: 4}, {infantry: 20}, true, 'defender', 'Flugzeuge schwach gegen Infanterie in Staedten'],
    [{aircraft: 4}, {tank: 5}, false, 'attacker', 'Flugzeuge stark gegen Panzer'],
    [{aircraft: 4}, {tank: 5}, true, 'attacker', 'Flugzeuge stark gegen Panzer'],
    [{aircraft: 4}, {artillery: 6}, false, 'attacker', 'Flugzeuge stark gegen Artillerie'],
    [{tank: 5}, {artillery: 6}, false, 'attacker', 'Panzer stark gegen ungedeckte Artillerie'],
    [{infantry: 10}, {artillery: 4}, true, 'attacker', 'Artillerie allein schwach in der Stadt'],
    [{infantry: 20}, {infantry: 10}, true, 'attacker', 'Infanterie stark beim Angriff auf Staedte'],
  ];
  for (const [attacker, defender, inCity, expected, grund] of faelle) {
    assert.equal(winner(attacker, defender, inCity), expected, `${describeUnits(attacker)} gegen ${describeUnits(defender)} (${inCity ? 'Stadt' : 'Feld'}): ${grund}`);
  }
});

test('Gemischter Verband ist besser als nur eine Einheitart (gleiches Geld, offenes Feld)', () => {
  // 8 Inf + 1 Panzer + 1 Artillerie + 1 Flugzeug = 1020 Geld
  const gemischt: UnitCount = {infantry: 8, tank: 1, artillery: 1, aircraft: 1};
  const rein: [string, UnitCount][] = [
    ['nur Infanterie', {infantry: 20}],
    ['nur Panzer', {tank: 5}],
    ['nur Artillerie', {artillery: 6}],
    ['nur Flugzeuge', {aircraft: 4}],
  ];
  for (const [name, gegner] of rein) {
    assert.equal(winner(gemischt, gegner, false), 'attacker', `Gemischt muss gegen ${name} gewinnen`);
  }
  // Jede reine Art hat eine klare Schwaeche, die der gemischte Verband abdeckt.
  assert.equal(winner({tank: 5}, {infantry: 20}, true), 'defender');
  assert.equal(winner({aircraft: 4}, {infantry: 20}, true), 'defender');
});

test('Kampfregel bleibt: Schaden = 30 % der Kampfkraft, Verluste werden benannt', () => {
  const state = createTestGame();
  state.cities.paris.units = {infantry: 3};
  state.cities.berlin.units = {infantry: 30};
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'attackCity', fromCityId: 'berlin', toCityId: 'paris', units: {infantry: 25}}).ok, true);
  runTicks(state, 1);
  const lines = state.events.filter((event) => event.type === 'combat' && event.text.includes('Runde')).map((event) => event.text);
  assert.ok(lines.length >= 1);
  assert.match(lines[0], /Deutschland verliert .+, Frankreich verliert .+\./);
});

test('Kosten und Bauzeit je Art: Infanterie bleibt die Basis', () => {
  const tabelle: [keyof typeof UNIT_DEFS & (typeof UNIT_TYPES)[number], number, number, number, number, number][] = [
    // id, Geld, Mannstärke, Bauzeit, Angriff, Verteidigung
    ['infantry', 50, 1000, 2, 10, 10],
    ['tank', 200, 500, 3, 44, 32],
    ['artillery', 160, 650, 3, 34, 16],
    ['aircraft', 260, 300, 4, 56, 30],
    ['battleship', 400, 1500, 6, 60, 45],
  ];
  for (const [id, money, manpower, ticks, attack, defense] of tabelle) {
    const def = UNIT_DEFS[id];
    assert.equal(def.money, money, `${id} Geld`);
    assert.equal(def.manpower, manpower, `${id} Mannstärke`);
    assert.equal(def.buildTicks, ticks, `${id} Bauzeit`);
    assert.equal(def.attack, attack, `${id} Angriff`);
    assert.equal(def.defense, defense, `${id} Verteidigung`);
  }
  // Infanterie ist die billigste und schnellste Art.
  for (const other of ['tank', 'artillery', 'aircraft', 'battleship'] as const) {
    assert.ok(UNIT_DEFS.infantry.money < UNIT_DEFS[other].money, `Infanterie billiger als ${other}`);
    assert.ok(UNIT_DEFS.infantry.buildTicks <= UNIT_DEFS[other].buildTicks, `Infanterie mindestens so schnell wie ${other}`);
  }
});

test('Panzer und Flugzeug lohnen sich erst spaeter (Tag 10)', () => {
  const state = createTestGame();
  const tagesEinkommen = nationIncome(state, 'DE'); // 45 Geld pro Tag
  // Ein gemischter Verband (8 Inf + Panzer + Artillerie + Flugzeug = 1020 Geld) ist
  // vor Tag 10 nicht bezahlbar, ab Tag 10 schon.
  const gemischtKosten = 8 * 50 + 200 + 160 + 260;
  assert.ok(START_MONEY + 8 * tagesEinkommen < gemischtKosten, 'vor Tag 10 nicht bezahlbar');
  assert.ok(START_MONEY + 10 * tagesEinkommen >= gemischtKosten, 'ab Tag 10 bezahlbar');
  // Panzer und Flugzeug kosten ein Vielfaches der Infanterie.
  assert.ok(UNIT_DEFS.tank.money >= 3 * UNIT_DEFS.infantry.money, 'Panzer kosten mindestens das Dreifache');
  assert.ok(UNIT_DEFS.aircraft.money >= 4 * UNIT_DEFS.infantry.money, 'Flugzeuge kosten mindestens das Vierfache');
  // Keine Uebermacht einer Art: reine Panzer verlieren in der Stadt gegen Infanterie,
  // reine Infanterie verliert im Feld gegen Panzer und Flugzeuge.
  assert.equal(winner({tank: 5}, {infantry: 20}, true), 'defender');
  assert.equal(winner({infantry: 20}, {tank: 5}, false), 'defender');
  // Angreifende Flugzeuge schlagen Infanterie im Feld, in der Stadt nicht.
  assert.equal(winner({aircraft: 4}, {infantry: 20}, false), 'attacker');
  assert.equal(winner({aircraft: 4}, {infantry: 20}, true), 'defender');
  // Infanterie verteidigt in der Stadt besser als im Feld.
  const feld = winner({infantry: 20}, {infantry: 20}, false);
  const stadt = winner({infantry: 20}, {infantry: 20}, true);
  assert.notEqual(feld, 'attacker');
  assert.equal(stadt, 'defender');
  assert.ok(CITY_INCOME[0] > 0);
});

test('Voraussetzungen: Flugzeug braucht Flughafen, Schlachtschiff braucht Hafen', () => {
  const state = createTestGame();
  state.nations.DE.money = 5000;
  state.nations.DE.manpower = 20000;
  // Hamburg: Hafen, aber kein Flughafen.
  assert.equal(state.cities.hamburg.harbor, true);
  assert.equal(state.cities.hamburg.airport, false);
  const flugOhne = applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'hamburg', unit: 'aircraft'});
  assert.equal(flugOhne.ok, false);
  assert.match(flugOhne.reason ?? '', /Flughafen/);
  // Berlin: Flughafen, aber kein Hafen.
  assert.equal(state.cities.berlin.airport, true);
  assert.equal(state.cities.berlin.harbor, false);
  const schiffOhne = applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'battleship'});
  assert.equal(schiffOhne.ok, false);
  assert.match(schiffOhne.reason ?? '', /Hafen/);
  // Mit Flughafen klappt der Flugzeugbau.
  assert.equal(applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'aircraft'}).ok, true);
  runTicks(state, UNIT_DEFS.aircraft.buildTicks);
  assert.equal(unitCount(state.cities.berlin.units, 'aircraft'), 1);

  // Flugzeuge erreichen nur Staedte mit Flughafen, Schiffe nur Hafen zu Hafen.
  const berlin = state.cities.berlin;
  const hamburg = state.cities.hamburg;
  const lyon = state.cities.lyon;
  assert.equal(lyon.airport, false);
  berlin.units = {aircraft: 1};
  const zuLyon = reachTicks(state, berlin, lyon, {aircraft: 1});
  assert.equal(zuLyon.ok, false);
  assert.match(zuLyon.ok ? '' : zuLyon.reason, /Flughafen/);
  const zuParis = reachTicks(state, berlin, state.cities.paris, {aircraft: 1});
  assert.equal(zuParis.ok, true);
  const schiffNachBerlin = reachTicks(state, hamburg, berlin, {battleship: 1});
  assert.equal(schiffNachBerlin.ok, false);
  assert.match(schiffNachBerlin.ok ? '' : schiffNachBerlin.reason, /Hafen/);
});

test('Alte Spielstaende ohne neue Arten laden weiter (fehlende Arten = 0)', () => {
  const state = createTestGame();
  // Alten Stand nachstellen: Version 1, nur Infanterie, keine neuen Felder.
  const alt = JSON.parse(serializeGame(state)) as Record<string, unknown>;
  alt.version = GAME_SAVE_VERSION;
  const rawCities = alt.cities as Record<string, {units: UnitCount}>;
  rawCities.berlin.units = {infantry: 30};
  rawCities.paris.units = {infantry: 5};
  rawCities.hamburg.units = {infantry: 0, tank: -3} as unknown as UnitCount;
  alt.builds = [];
  alt.missions = [];
  alt.battles = [];
  const geladen: GameState = deserializeGame(JSON.stringify(alt));
  assert.equal(geladen.cities.berlin.ownerId, 'DE');
  assert.equal(unitCount(geladen.cities.berlin.units, 'infantry'), 30);
  for (const type of ['tank', 'artillery', 'aircraft', 'battleship'] as const) {
    assert.equal(unitCount(geladen.cities.berlin.units, type), 0, `${type} fehlt = 0`);
  }
  // Ungueltige Werte werden bereinigt, der Stand bleibt spielbar.
  assert.deepStrictEqual(geladen.cities.hamburg.units, {});

  // Weiterlaufen: Angriff mit alter Infanterie und Bau einer neuen Art funktionieren.
  // Zufallsereignisse hier ausschalten, damit der Test nur die Einheiten-Regeln prueft.
  geladen.ereignisse = {aktiv: [], naechsterTick: 99999, letzteArt: null, zaehler: 0};
  geladen.nations.DE.money = 5000;
  geladen.nations.DE.manpower = 20000;
  assert.equal(applyCommand(geladen, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'tank'}).ok, true);
  assert.equal(applyCommand(geladen, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  assert.equal(applyCommand(geladen, 'p1', {type: 'attackCity', fromCityId: 'berlin', toCityId: 'paris', units: {infantry: 20}}).ok, true);
  runTicks(geladen, 30);
  assert.equal(geladen.cities.paris.ownerId, 'DE');
  assert.equal(unitCount(geladen.cities.berlin.units, 'tank'), 1);

  // Auch ein alter laufender Kampfstand mit nur Infanterie bleibt lesbar.
  const mitSchlacht = createTestGame();
  mitSchlacht.cities.paris.units = {infantry: 10};
  mitSchlacht.cities.berlin.units = {infantry: 25};
  assert.equal(applyCommand(mitSchlacht, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  assert.equal(applyCommand(mitSchlacht, 'p1', {type: 'attackCity', fromCityId: 'berlin', toCityId: 'paris', units: {infantry: 25}}).ok, true);
  runTicks(mitSchlacht, 1);
  const altMitSchlacht = JSON.parse(serializeGame(mitSchlacht)) as Record<string, unknown>;
  const battle = (altMitSchlacht.battles as Record<string, unknown>[])[0];
  battle.attackerUnits = {infantry: 20};
  battle.defenderUnits = {infantry: 8};
  const geladenMitSchlacht = deserializeGame(JSON.stringify(altMitSchlacht));
  assert.equal(geladenMitSchlacht.battles.length, 1);
  runTicks(geladenMitSchlacht, 10);
  assert.equal(geladenMitSchlacht.battles.length, 0);
});
