import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTestGame, fight, runTicks} from './testFixture';
import {applyCommand, activeNationIds, serializeGame} from './state';
import {BASE_DEFENSE_BONUS_PCT, UNIT_DEFS, cityDefenseBonusPct, totalUnits, unitCount} from './balance';
import {attackMultsFor, combatRound, defenseMultsFor} from './combat';
import {unitMults} from './testFixture';

function conquer(state: ReturnType<typeof createTestGame>, fromCityId: string, toCityId: string, maxTicks = 100): void {
  const from = state.cities[fromCityId];
  const units = {...from.units};
  const result = applyCommand(state, 'p1', {type: 'attackCity', fromCityId, toCityId, units});
  assert.equal(result.ok, true, result.reason);
  for (let i = 0; i < maxTicks; i++) {
    runTicks(state, 1);
    if (state.cities[toCityId].ownerId === 'DE' && state.battles.every((battle) => battle.cityId !== toCityId)) {
      return;
    }
  }
  assert.fail(`Stadt ${toCityId} wurde nicht erobert.`);
}

test('Stärkerer Angreifer gewinnt, schwächerer verliert (ohne Zufall)', () => {
  const strong = fight({infantry: 25}, {infantry: 20}, 1, 1);
  assert.equal(totalUnits(strong.defenderLeft), 0);
  assert.ok(totalUnits(strong.attackerLeft) > 0);
  assert.ok(strong.rounds >= 1);

  const weak = fight({infantry: 10}, {infantry: 20}, 1, 1);
  assert.equal(totalUnits(weak.attackerLeft), 0);
  assert.ok(totalUnits(weak.defenderLeft) > 0);

  // Panzer sind stärker als Infanterie: 5 Panzer schlagen 10 Infanterie
  const tanks = fight({tank: 5}, {infantry: 10}, 1, 1);
  assert.equal(totalUnits(tanks.defenderLeft), 0);
  assert.ok(totalUnits(tanks.attackerLeft) > 0);

  // Gleich starke Angreifer, leichter Verteidigungsbonus: Angreifer wird abgewehrt
  const equal = fight({infantry: 20}, {infantry: 20}, 1, 1.1);
  assert.equal(totalUnits(equal.attackerLeft), 0);
  assert.ok(totalUnits(equal.defenderLeft) > 0);

  // Selbe Eingabe = selbes Ergebnis
  const again = fight({infantry: 25}, {infantry: 20}, 1, 1);
  assert.deepStrictEqual(again, strong);
});

test('Verteidigungsbonus wirkt: Stadtstufe, Verteidigungsstufe und Radar reduzieren Angreifer-Erfolg', () => {
  const state = createTestGame();
  const fresh = defenseMultsFor([], {defense: 1, level: 1});
  assert.ok(Math.abs(fresh.infantry - (1 + BASE_DEFENSE_BONUS_PCT / 100)) < 1e-9); // Heimvorteil

  // Maximaler Bonus: Heimvorteil + Verteidigung 10 + Stadtstufe 10 + Radar
  const fortified = defenseMultsFor(['radar', 'agriculture'], {defense: 10, level: 10});
  const expectedMult = 1 + (cityDefenseBonusPct(10, 10) + 15) / 100;
  assert.ok(Math.abs(fortified.infantry - expectedMult) < 1e-9);
  assert.equal(fortified.tank, fortified.infantry);
  assert.ok(expectedMult > 2);

  // Gleiche Angreifer: ohne Bonus gewinnt er, gegen den Bonus verliert er
  const plain = fight({infantry: 25}, {infantry: 20}, 1, 1);
  assert.equal(totalUnits(plain.defenderLeft), 0);
  const withBonus = fight({infantry: 25}, {infantry: 20}, 1, expectedMult);
  assert.equal(totalUnits(withBonus.attackerLeft), 0);
  assert.ok(totalUnits(withBonus.defenderLeft) > 0);

  // Einzelne Runde: der Bonus trifft den Angreifer (höhere Verluste),
  // der Schaden am Verteidiger hängt nur von der Angriffskraft ab
  const a = {infantry: 20};
  const d = {infantry: 20};
  const without = combatRound({...a}, {...d}, unitMults(1), unitMults(1));
  const withDef = combatRound({...a}, {...d}, unitMults(1), unitMults(expectedMult));
  assert.equal(totalUnits(withDef.defenderLosses), totalUnits(without.defenderLosses));
  assert.ok(totalUnits(withDef.attackerLosses) > totalUnits(without.attackerLosses));

  // Tech-Angriffsbonus: Infanterie-Doktrin + Total War = +40 %
  const mults = attackMultsFor(['infantryDoctrine', 'totalWar', 'steel']);
  assert.ok(Math.abs(mults.infantry - 1.4) < 1e-9);
  assert.ok(Math.abs(mults.tank - 1.35) < 1e-9);
  assert.ok(Math.abs(mults.aircraft - 1.15) < 1e-9);
  // wird in der Schlacht genutzt
  assert.ok(state.nations.DE.active);
});

test('Stadt wird erobert und wechselt Besitz; Angriff nur mit Kriegserklärung', () => {
  const state = createTestGame();
  state.cities.paris.units = {infantry: 1};
  state.cities.berlin.units = {infantry: 30};

  // Ohne Krieg: abgelehnt
  const noWar = applyCommand(state, 'p1', {type: 'attackCity', fromCityId: 'berlin', toCityId: 'paris', units: {infantry: 30}});
  assert.equal(noWar.ok, false);
  assert.match(noWar.reason ?? '', /Krieg/);
  assert.equal(unitCount(state.cities.berlin.units, 'infantry'), 30);

  // Krieg erklären, dann angreifen
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'attackCity', fromCityId: 'berlin', toCityId: 'paris', units: {infantry: 30}}).ok, true);
  assert.equal(unitCount(state.cities.berlin.units, 'infantry'), 0); // Truppen sind unterwegs
  assert.equal(state.missions.length, 1);

  runTicks(state, 1); // Ankunft + erste Kampfrunde
  assert.equal(state.cities.paris.ownerId, 'DE');
  assert.ok(unitCount(state.cities.paris.units, 'infantry') > 0);
  assert.equal(state.nations.FR.active, true); // Frankreich hat noch Lyon
  const texts = state.events.map((event) => event.text);
  assert.ok(texts.some((text) => text.includes('erobert Paris')));
  assert.ok(texts.some((text) => text.includes('Schlacht um Paris')));

  // Eigene Stadt kann nicht angegriffen werden
  assert.equal(applyCommand(state, 'p1', {type: 'attackCity', fromCityId: 'hamburg', toCityId: 'berlin', units: {infantry: 1}}).ok, false);
});

test('Schlacht läuft über mehrere Ticks, Verluste sind je Runde im Log nachvollziehbar', () => {
  const state = createTestGame();
  state.nations.DE.money = 5000;
  state.nations.DE.manpower = 20000;
  assert.equal(applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'tank', count: 3}).ok, true);
  runTicks(state, UNIT_DEFS.tank.buildTicks);
  assert.equal(unitCount(state.cities.berlin.units, 'tank'), 3);
  state.cities.paris.units = {infantry: 15}; // Frankreich startet mit 15 Infanterie in Paris

  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'attackCity', fromCityId: 'berlin', toCityId: 'paris', units: {tank: 3, infantry: 15}}).ok, true);

  runTicks(state, 1);
  assert.equal(state.battles.length, 1);
  assert.equal(state.battles[0].round, 1);
  assert.equal(unitCount(state.cities.paris.units, 'infantry'), 0); // Verteidiger stehen in der Schlacht
  assert.equal(state.cities.paris.ownerId, 'FR');

  runTicks(state, 1);
  assert.equal(state.battles.length, 1);
  assert.equal(state.battles[0].round, 2);
  assert.equal(state.cities.paris.ownerId, 'FR');
  const roundTexts = state.events.filter((event) => event.type === 'combat' && event.text.includes('Runde')).map((event) => event.text);
  assert.ok(roundTexts.length >= 2);
  assert.ok(roundTexts.some((text) => text.includes('Runde 1')));
  assert.ok(roundTexts.some((text) => text.includes('Runde 2')));
  // Jede Runde nennt die Verluste beider Seiten
  for (const text of roundTexts) {
    assert.match(text, /Deutschland verliert .+, Frankreich verliert .+/);
  }

  runTicks(state, 40);
  assert.equal(state.battles.length, 0);
  assert.equal(state.cities.paris.ownerId, 'DE');
});

test('Land ohne Städte ist raus und wird annektiert', () => {
  const state = createTestGame();
  // Beide französischen Städte schwach verteidigen
  state.cities.paris.units = {infantry: 1};
  state.cities.lyon.units = {infantry: 1};
  state.cities.berlin.units = {infantry: 30};
  state.nations.FR.money = 500;

  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  conquer(state, 'berlin', 'paris');
  assert.equal(state.nations.FR.active, true);
  assert.ok(state.cities.paris.units.infantry && state.cities.paris.units.infantry > 0);

  // Von Paris aus weiter nach Lyon
  conquer(state, 'paris', 'lyon');
  assert.equal(state.cities.lyon.ownerId, 'DE');
  assert.equal(state.nations.FR.active, false);
  assert.deepStrictEqual(activeNationIds(state), ['DE', 'PL']);
  assert.ok(state.nations.DE.money >= 500); // Geld der annektierten Nation geht an den Eroberer
  const texts = state.events.map((event) => event.text);
  assert.ok(texts.some((text) => text.includes('annektiert Frankreich')));
  // Kein Sieg, solange Polen noch lebt
  assert.equal(state.winnerId, null);
  // Ausgeschiedene Nation kann keine Befehle mehr geben
  const dead = applyCommand(state, 'p2', {type: 'buildUnit', cityId: 'paris', unit: 'infantry'});
  assert.equal(dead.ok, false);
  assert.match(dead.reason ?? '', /ausgeschieden/);

  // Gegen die ausgeschiedene Nation ist keine neue Kriegserklärung mehr möglich
  const deadWar = applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'});
  assert.equal(deadWar.ok, false);
});

test('Eroberte Stadt bricht laufende Bauaufträge des alten Besitzers ab', () => {
  const state = createTestGame();
  state.nations.FR.money = 5000;
  state.nations.FR.manpower = 20000;
  assert.equal(applyCommand(state, 'p2', {type: 'buildUnit', cityId: 'paris', unit: 'tank', count: 1}).ok, true);
  assert.equal(state.builds.length, 1);
  state.cities.paris.units = {infantry: 1};
  state.cities.berlin.units = {infantry: 30};
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  conquer(state, 'berlin', 'paris');
  assert.equal(state.cities.paris.ownerId, 'DE');
  assert.equal(state.builds.filter((order) => order.cityId === 'paris').length, 0);
  assert.equal(unitCount(state.cities.paris.units, 'tank'), 0);
  // Der Spielstand bleibt gültig
  assert.deepStrictEqual(JSON.parse(serializeGame(state)).version, state.version);
});
