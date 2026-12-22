import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTestGame, runTicks} from './testFixture';
import {applyCommand, activeNationIds, serializeGame, stepTick} from './state';
import {nationIncome, nationManpowerGain, nationPoliticalPowerGain} from './economy';
import {vertrauenFaktor} from '../game/vertrauen';
import {
  BASE_INCOME,
  CITY_INCOME,
  CITY_UPGRADE_MANPOWER_COST,
  COMBAT_MIN_DAMAGE,
  COMBAT_ROUND_FACTOR,
  MAX_CITY_LEVEL,
  MAX_COMBAT_ROUNDS,
  PP_COST_DECLARE_WAR,
  START_MONEY,
  START_POLITICAL_POWER,
  TECHS,
  cityDefenseBonusPct,
  cityIncome,
  cityUpgradeCost,
  defenseUpgradeCost,
  UNIT_DEFS,
  emptyUnits,
  unitCost,
  unitCount,
} from './balance';
import {describeUnits, powerOf, applyDamage} from './combat';
import {unitMults} from './testFixture';

test('Einkommen wächst mit Stadtstufe', () => {
  const state = createTestGame();
  // DE: Grundwert + Berlin (Stufe 1) + Hamburg (Stufe 1, mit Hafen +4), je Stadt mal Vertrauensfaktor (Start 70)
  const start = nationIncome(state, 'DE');
  const f = vertrauenFaktor(70);
  assert.equal(start, BASE_INCOME + Math.floor(CITY_INCOME[0] * f) + Math.floor((CITY_INCOME[0] + 4) * f));
  for (let level = 2; level <= MAX_CITY_LEVEL; level++) {
    state.cities.berlin.level = level;
    assert.ok(nationIncome(state, 'DE') > start);
  }
  // Höhere Stufe = mehr Einkommen, Tabelle ist streng steigend
  for (let level = 1; level < CITY_INCOME.length; level++) {
    assert.ok(cityIncome(level + 1) > cityIncome(level));
  }
  // Einkommen kommt im Tick an
  state.cities.berlin.level = 1;
  const moneyBefore = state.nations.DE.money;
  stepTick(state);
  assert.equal(state.nations.DE.money, moneyBefore + start);
});

test('Stadtausbau kostet Geld und Mannstärke und erhöht Stufe und Einkommen', () => {
  const state = createTestGame();
  state.nations.DE.money = 1000;
  state.nations.DE.manpower = 5000;
  const incomeBefore = nationIncome(state, 'DE');

  const result = applyCommand(state, 'p1', {type: 'upgradeCity', cityId: 'berlin'});
  assert.equal(result.ok, true);
  assert.equal(state.cities.berlin.level, 2);
  assert.equal(state.nations.DE.money, 1000 - cityUpgradeCost(1)!);
  assert.equal(state.nations.DE.manpower, 5000 - CITY_UPGRADE_MANPOWER_COST);
  assert.ok(nationIncome(state, 'DE') > incomeBefore);

  // Zu wenig Geld: abgelehnt, nichts ändert sich
  const before = serializeGame(state);
  state.nations.DE.money = 10;
  const poor = applyCommand(state, 'p1', {type: 'upgradeCity', cityId: 'hamburg'});
  assert.equal(poor.ok, false);
  assert.match(poor.reason ?? '', /Nicht genug Geld/);
  assert.deepStrictEqual(JSON.parse(serializeGame(state)).nations.DE.money, 10);
  assert.equal(JSON.parse(before).cities.hamburg.level, 1);

  // Maximalstufe: abgelehnt
  state.cities.berlin.level = MAX_CITY_LEVEL;
  state.nations.DE.money = 100000;
  assert.equal(cityUpgradeCost(MAX_CITY_LEVEL), null);
  const maxed = applyCommand(state, 'p1', {type: 'upgradeCity', cityId: 'berlin'});
  assert.equal(maxed.ok, false);
});

test('Verteidigungsausbau kostet Geld und erhöht den Verteidigungsbonus', () => {
  const state = createTestGame();
  state.nations.DE.money = 1000;
  const levelBefore = state.cities.berlin.defense;
  const bonusBefore = cityDefenseBonusPct(state.cities.berlin.defense, state.cities.berlin.level);
  const result = applyCommand(state, 'p1', {type: 'upgradeDefense', cityId: 'berlin'});
  assert.equal(result.ok, true);
  assert.equal(state.cities.berlin.defense, levelBefore + 1);
  assert.equal(state.nations.DE.money, 1000 - defenseUpgradeCost(levelBefore)!);
  const bonusAfter = cityDefenseBonusPct(state.cities.berlin.defense, state.cities.berlin.level);
  assert.ok(bonusAfter > bonusBefore);
  assert.equal(defenseUpgradeCost(10), null);
});

test('Einheitenbau kostet sofort und dauert genau die Bauzeit', () => {
  const state = createTestGame();
  // Start: 30.000 Infanterie = 15 Einheiten je Stadt
  assert.equal(unitCount(state.cities.berlin.units, 'infantry'), 15);
  assert.equal(unitCount(state.cities.hamburg.units, 'infantry'), 15);
  state.nations.DE.money = 1000;
  state.nations.DE.manpower = 5000;
  const cost = unitCost([], 'infantry');
  const buildTicks = UNIT_DEFS.infantry.buildTicks;

  const result = applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'infantry', count: 1});
  assert.equal(result.ok, true);
  assert.equal(state.nations.DE.money, 1000 - cost.money);
  assert.equal(state.nations.DE.manpower, 5000 - cost.manpower);
  assert.equal(state.builds.length, 1);
  assert.equal(state.builds[0].ticksLeft, buildTicks);

  for (let i = 0; i < buildTicks - 1; i++) {
    stepTick(state); // noch nicht fertig
    assert.equal(unitCount(state.cities.berlin.units, 'infantry'), 15);
    assert.equal(state.builds.length, 1);
  }

  stepTick(state); // letzter Tick: fertig
  assert.equal(unitCount(state.cities.berlin.units, 'infantry'), 16);
  assert.equal(state.builds.length, 0);
});

test('Einheitenbau: Panzer braucht seine Bauzeit, Hafen-/Flughafen-Bedingungen gelten', () => {
  const state = createTestGame();
  state.nations.DE.money = 5000;
  state.nations.DE.manpower = 20000;

  // Schlachtschiff braucht Hafen, Flugzeug braucht Flughafen
  const noHarbor = applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'battleship'});
  assert.equal(noHarbor.ok, false);
  const noAirport = applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'hamburg', unit: 'aircraft'});
  assert.equal(noAirport.ok, false);

  const tankTicks = UNIT_DEFS.tank.buildTicks;
  assert.equal(applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'tank', count: 1}).ok, true);
  for (let i = 0; i < tankTicks - 1; i++) {
    stepTick(state);
    assert.equal(unitCount(state.cities.berlin.units, 'tank'), 0);
  }
  stepTick(state);
  assert.equal(unitCount(state.cities.berlin.units, 'tank'), 1);

  assert.equal(applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'hamburg', unit: 'battleship'}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'aircraft'}).ok, true);

  // Zu wenig Mannstärke: abgelehnt
  state.nations.DE.manpower = 10;
  state.nations.DE.money = 5000;
  const poor = applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'infantry'});
  assert.equal(poor.ok, false);
  assert.match(poor.reason ?? '', /Mannstärke/);

  // Ungültige Stückzahl: abgelehnt
  state.nations.DE.manpower = 50000;
  assert.equal(applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'infantry', count: 0}).ok, false);
  assert.equal(applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'infantry', count: 1.5}).ok, false);
  assert.equal(applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'infantry', count: -3}).ok, false);
});

test('Forschung: kostet Geld, dauert die Forschungszeit und wirkt danach', () => {
  const state = createTestGame();
  state.nations.DE.money = START_MONEY;
  const tech = TECHS.find((entry) => entry.id === 'agriculture')!;
  const incomeBefore = nationIncome(state, 'DE');

  const start = applyCommand(state, 'p1', {type: 'startResearch', techId: 'agriculture'});
  assert.equal(start.ok, true);
  assert.equal(state.nations.DE.money, START_MONEY - tech.cost);
  assert.equal(state.nations.DE.research?.ticksLeft, tech.researchTicks);

  // Zweite Forschung parallel: abgelehnt
  assert.equal(applyCommand(state, 'p1', {type: 'startResearch', techId: 'conscription'}).ok, false);

  runTicks(state, tech.researchTicks - 1);
  assert.equal(state.nations.DE.technologies.length, 0);
  assert.ok(state.nations.DE.research !== null);
  assert.equal(nationIncome(state, 'DE'), incomeBefore); // vorher wirkt nichts

  runTicks(state, 1);
  assert.equal(state.nations.DE.research, null);
  assert.deepStrictEqual(state.nations.DE.technologies, ['agriculture']);
  assert.equal(nationIncome(state, 'DE'), Math.floor((incomeBefore * 120) / 100));
  assert.ok(nationIncome(state, 'DE') > incomeBefore);

  // Bereits erforscht: abgelehnt
  state.nations.DE.money = 5000;
  const again = applyCommand(state, 'p1', {type: 'startResearch', techId: 'agriculture'});
  assert.equal(again.ok, false);
  // Unbekannte Technologie: abgelehnt
  assert.equal(applyCommand(state, 'p1', {type: 'startResearch', techId: 'mondbasis'}).ok, false);

  // Wehrpflicht erhöht den Mannstärke-Zuwachs
  const manpowerBefore = nationManpowerGain(state, 'DE');
  state.nations.DE.technologies.push('conscription');
  assert.ok(nationManpowerGain(state, 'DE') > manpowerBefore);

  // Staatskunst erhöht die politische Macht pro Tick
  const ppBefore = nationPoliticalPowerGain(state.nations.DE);
  state.nations.DE.technologies.push('statecraft');
  assert.equal(nationPoliticalPowerGain(state.nations.DE), ppBefore + 1);
});

test('Politische Macht wächst pro Tick und ist gedeckelt', () => {
  const state = createTestGame();
  assert.equal(state.nations.DE.politicalPower, START_POLITICAL_POWER);
  stepTick(state);
  assert.equal(state.nations.DE.politicalPower, START_POLITICAL_POWER + 1);
  state.nations.DE.politicalPower = 1000;
  stepTick(state);
  assert.equal(state.nations.DE.politicalPower, 300);
  assert.ok(PP_COST_DECLARE_WAR > 0);
});

test('Truppenbewegung: Land nur zur Nachbarstadt, Flugzeug 2 Schritte, Schiff nur Hafen zu Hafen', () => {
  // Flugzeug: Berlin -> Lyon sind 2 Schritte (über Paris), Paris gehört dafür im Test Deutschland
  const air = createTestGame();
  air.cities.paris.ownerId = 'DE';
  air.cities.lyon.ownerId = 'DE';
  air.cities.lyon.airport = true;
  air.cities.berlin.units = {aircraft: 3};
  air.nations.DE.money = 5000;

  // Infanterie kann nicht 2 Schritte fliegen
  assert.equal(applyCommand(air, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'lyon', units: {infantry: 1}}).ok, false);
  // Flugzeug darf 2 Schritte
  const airMove = applyCommand(air, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'lyon', units: {aircraft: 2}});
  assert.equal(airMove.ok, true);
  assert.equal(air.missions.length, 1);
  assert.equal(air.missions[0].ticksLeft, 2);
  stepTick(air);
  assert.equal(unitCount(air.cities.lyon.units, 'aircraft'), 0); // noch unterwegs
  stepTick(air);
  assert.equal(unitCount(air.cities.lyon.units, 'aircraft'), 2);
  assert.equal(unitCount(air.cities.berlin.units, 'aircraft'), 1);

  // Flugzeug zu Stadt ohne Flughafen (Lyon hat keinen): abgelehnt
  const airNoAirport = createTestGame();
  airNoAirport.cities.lyon.ownerId = 'DE';
  airNoAirport.cities.berlin.units = {aircraft: 1};
  assert.equal(applyCommand(airNoAirport, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'lyon', units: {aircraft: 1}}).ok, false);

  // Schlachtschiff: nur Hafen zu Hafen
  const sea = createTestGame();
  sea.nations.DE.money = 5000;
  sea.nations.DE.manpower = 20000;
  assert.equal(applyCommand(sea, 'p1', {type: 'buildUnit', cityId: 'hamburg', unit: 'battleship'}).ok, true);
  runTicks(sea, UNIT_DEFS.battleship.buildTicks);
  assert.equal(unitCount(sea.cities.hamburg.units, 'battleship'), 1);
  // Hamburg (Hafen) -> Berlin (kein Hafen): abgelehnt
  assert.equal(applyCommand(sea, 'p1', {type: 'moveUnits', fromCityId: 'hamburg', toCityId: 'berlin', units: {battleship: 1}}).ok, false);
  // Hamburg (Hafen) -> Danzig (Hafen, Polen): erst Krieg, dann Angriff erlaubt
  assert.equal(applyCommand(sea, 'p1', {type: 'attackCity', fromCityId: 'hamburg', toCityId: 'danzig', units: {battleship: 1}}).ok, false);
  assert.equal(applyCommand(sea, 'p1', {type: 'declareWar', targetNationId: 'PL'}).ok, true);
  const seaAttack = applyCommand(sea, 'p1', {type: 'attackCity', fromCityId: 'hamburg', toCityId: 'danzig', units: {battleship: 1}});
  assert.equal(seaAttack.ok, true);
  assert.equal(sea.missions[0].ticksLeft, 2);
});

test('Kampf-Hilfsfunktionen: Schaden, Rest-Schaden und Beschreibung sind deterministisch', () => {
  const units = {infantry: 3, tank: 1};
  const hit = applyDamage(units, COMBAT_ROUND_FACTOR > 0 ? 45 : 0);
  // 45 Schaden: 3 Infanterie (je 10) = 30, Rest 15 tötet keinen Panzer (30) -> Carry 15
  assert.deepStrictEqual(hit.lost, {infantry: 3});
  assert.equal(hit.carry, 15);
  assert.deepStrictEqual(units, {tank: 1});
  // Mindestschaden 1
  assert.ok(COMBAT_MIN_DAMAGE >= 1);
  assert.equal(powerOf({infantry: 2, tank: 1}, unitMults(1)), 2 * UNIT_DEFS.infantry.attack + UNIT_DEFS.tank.attack);
  assert.equal(describeUnits({infantry: 2, aircraft: 1}), '2 Infanterie, 1 Flugzeug');
  assert.equal(describeUnits(emptyUnits()), 'keine Truppen');
  assert.ok(MAX_COMBAT_ROUNDS > 0);
});

test('Aktive Nationen bleiben nach Spielstart unverändert', () => {
  const state = createTestGame();
  assert.deepStrictEqual(activeNationIds(state), ['DE', 'FR', 'PL']);
});
