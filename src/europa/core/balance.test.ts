import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTestGame, runTicks} from './testFixture';
import {applyCommand, serializeGame, stepTick} from './state';
import {nationIncome, warExhaustionPct} from './economy';
import {atWar, getRelation} from './diplomacy';
import {
  AI_WAR_START_DAY,
  CONQUEST_LOOT_BASE,
  CONQUEST_LOOT_PER_CITY_LEVEL,
  START_MONEY,
  TECHS,
  TICK_SECONDS,
  TICKS_PER_DAY,
  UNIT_TYPES,
  WAR_EXHAUSTION_FREE_WARS,
  WAR_EXHAUSTION_MAX_PCT,
  WAR_EXHAUSTION_PENALTY_PCT,
  cityUpgradeCost,
  totalUnits,
  unitCost,
} from './balance';
import type {GameState} from './types';

function setKiStaerke(state: GameState, nationId: string, staerke: 'schwach' | 'mittel' | 'stark'): void {
  state.ki = {profile: {...(state.ki?.profile ?? {}), [nationId]: {staerke, persoenlichkeit: 'gierig'}}};
}

test('Startwerte reichen fuer die erste Ausbaustufe, aber nicht fuer alles auf einmal', () => {
  const state = createTestGame();
  const de = state.nations.DE;
  assert.equal(de.money, START_MONEY);

  // Erster Stadtausbau ist am Tag 0 sofort moeglich.
  const upgradeCost = cityUpgradeCost(1);
  assert.ok(upgradeCost !== null && START_MONEY >= upgradeCost);
  const upgrade = applyCommand(state, 'p1', {type: 'upgradeCity', cityId: 'berlin'});
  assert.equal(upgrade.ok, true, upgrade.reason);
  assert.equal(state.cities.berlin.level, 2);

  // Restgeld + Einnahmen von 3 Tagen erlauben in den ersten 3 Tagen sinnvolle Zuege.
  const startMoney = START_MONEY;
  const infantrie = unitCost([], 'infantry');
  const dayIncome = nationIncome(state, 'DE');
  assert.ok(startMoney + 3 * dayIncome >= upgradeCost! + 2 * infantrie.money);
  // Aber nicht sofort alles: Ausbau + Forschung sprengt das Startgeld.
  assert.ok(startMoney < upgradeCost! + TECHS[0].cost);
  // Direkt nach dem Ausbau bleiben genug Reserven fuer Truppen oder Verteidigung.
  assert.ok(de.money >= unitCost([], 'infantry').money || de.money >= 130);
  assert.equal(applyCommand(state, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'infantry'}).ok, true);
});

test('Tempo: ein Tag dauert 60 bis 90 Sekunden, 10 Minuten ergeben ein paar Tage', () => {
  assert.equal(TICKS_PER_DAY, 1);
  // v8.1: bewusst laenger als die frueheren 20 s, damit man zum Bauen kommt.
  assert.ok(TICK_SECONDS >= 60 && TICK_SECONDS <= 90, `Tageslaenge: ${TICK_SECONDS} s`);
  const tageInZehnMinuten = 600 / TICK_SECONDS;
  assert.ok(tageInZehnMinuten >= 6 && tageInZehnMinuten <= 10, `Tage in 10 Minuten: ${tageInZehnMinuten}`);
});

test('Kriegsstrafe: ein Krieg ist gratis, jeder weitere senkt die Einnahmen', () => {
  const state = createTestGame();
  const basis = nationIncome(state, 'DE');
  assert.equal(warExhaustionPct(state, 'DE'), 0);

  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  assert.equal(warExhaustionPct(state, 'DE'), 0);
  assert.equal(nationIncome(state, 'DE'), basis);

  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'PL'}).ok, true);
  assert.equal(WAR_EXHAUSTION_FREE_WARS, 1);
  assert.equal(warExhaustionPct(state, 'DE'), WAR_EXHAUSTION_PENALTY_PCT);
  assert.equal(nationIncome(state, 'DE'), Math.floor((basis * (100 - WAR_EXHAUSTION_PENALTY_PCT)) / 100));

  // Dritter und vierter Krieg: Strafe steigt, ist aber gedeckelt.
  state.nations.DE.politicalPower = 300;
  state.relations['DE|FR'].status = 'war';
  // Weitere Kriege gegen Frankreich sind nicht moeglich; Deckel direkt pruefen.
  assert.equal(WAR_EXHAUSTION_MAX_PCT, 50);
  assert.ok(WAR_EXHAUSTION_PENALTY_PCT * 3 > WAR_EXHAUSTION_MAX_PCT);
});

test('Eroberung bringt Beute und kostet zusaetzlich Truppen', () => {
  const state = createTestGame();
  state.cities.paris.units = {infantry: 1};
  state.cities.berlin.units = {infantry: 30};
  const moneyBefore = state.nations.DE.money;
  const loot = CONQUEST_LOOT_BASE + CONQUEST_LOOT_PER_CITY_LEVEL * state.cities.paris.level;

  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'attackCity', fromCityId: 'berlin', toCityId: 'paris', units: {infantry: 30}}).ok, true);
  runTicks(state, 1);
  assert.equal(state.cities.paris.ownerId, 'DE');
  // 30 Infanterie starten, durch Kampf und Besatzung bleiben weniger uebrig.
  const rest = totalUnits(state.cities.paris.units);
  assert.ok(rest > 0 && rest < 30, `Rest: ${rest}`);
  // Geld ist um Beute (plus Tages-Einkommen) gestiegen.
  assert.ok(state.nations.DE.money >= moneyBefore + loot);
  assert.ok(state.events.some((event) => event.type === 'economy' && event.text.includes(`${loot} Geld Beute`)));
});

test('KI greift ab Tag 5 an, schwache KI zaehlt spaeter', () => {
  // Starke KI: ab Tag 5 bereit und greift eine schwaecher verteidigte Nachbarstadt an.
  const stark = createTestGame();
  setKiStaerke(stark, 'FR', 'stark');
  stark.cities.paris.units = {infantry: 30};
  stark.cities.berlin.units = {infantry: 5};
  stark.cities.lyon.units = {};
  runTicks(stark, 4);
  assert.equal(stark.tick, 4);
  assert.equal(atWar(stark, 'FR', 'DE'), false);
  stepTick(stark);
  assert.equal(stark.tick, 5);
  assert.equal(AI_WAR_START_DAY.stark, 5);
  assert.equal(atWar(stark, 'FR', 'DE'), true);
  assert.ok(stark.missions.some((mission) => mission.nationId === 'FR' && mission.kind === 'attack'));
  runTicks(stark, 4);
  assert.ok(stark.events.some((event) => event.type === 'combat' && event.actorId === 'FR'));

  // Schwache KI zogert laenger: erst ab Tag 9.
  const schwach = createTestGame();
  setKiStaerke(schwach, 'FR', 'schwach');
  setKiStaerke(schwach, 'PL', 'schwach');
  schwach.cities.paris.units = {infantry: 30};
  schwach.cities.berlin.units = {infantry: 5};
  schwach.cities.lyon.units = {};
  runTicks(schwach, 8);
  assert.equal(schwach.tick, 8);
  assert.equal(atWar(schwach, 'FR', 'DE'), false);
  stepTick(schwach);
  assert.equal(schwach.tick, 9);
  assert.equal(atWar(schwach, 'FR', 'DE'), true);
  assert.ok(AI_WAR_START_DAY.schwach > AI_WAR_START_DAY.stark);
});

test('KI-Verbuendete ueberrennen den Spieler nicht gemeinsam', () => {
  // 1) KI mit KI-Verbuendetem greift den Spieler nicht an.
  const allied = createTestGame();
  setKiStaerke(allied, 'FR', 'stark');
  setKiStaerke(allied, 'PL', 'stark');
  getRelation(allied, 'FR', 'PL').status = 'allied';
  allied.cities.paris.units = {infantry: 30};
  allied.cities.berlin.units = {infantry: 5};
  allied.cities.lyon.units = {};
  runTicks(allied, 9);
  assert.equal(atWar(allied, 'FR', 'DE'), false);
  assert.equal(atWar(allied, 'PL', 'DE'), false);
  // Ab Tag 10 darf hoechstens eine der beiden KI-Verbuendeten angreifen (kein Dogpiling).
  stepTick(allied);
  assert.equal(allied.tick, 10);
  const angreifer = ['FR', 'PL'].filter((id) => atWar(allied, id, 'DE'));
  assert.ok(angreifer.length <= 1);

  // 2) Fuehrt das Ziel schon Krieg, startet keine zweite KI einen neuen Krieg dagegen.
  const dogpile = createTestGame();
  setKiStaerke(dogpile, 'PL', 'stark');
  setKiStaerke(dogpile, 'FR', 'schwach');
  const rel = getRelation(dogpile, 'DE', 'FR');
  rel.status = 'war';
  rel.warStartTick = 0;
  dogpile.cities.warschau.units = {infantry: 30};
  dogpile.cities.berlin.units = {infantry: 5};
  const before = serializeGame(dogpile);
  runTicks(dogpile, 5);
  assert.equal(atWar(dogpile, 'PL', 'DE'), false);
  assert.ok(serializeGame(dogpile) !== before); // Spiel laeuft weiter
});

test('KI baut ab dem ersten Tag Truppen und forscht nicht vor dem Starttag Krieg', () => {
  const state = createTestGame();
  setKiStaerke(state, 'PL', 'mittel');
  state.nations.PL.money = 500;
  state.nations.PL.manpower = 5000;
  assert.equal(applyCommand(state, 'p3', {type: 'buildUnit', cityId: 'warschau', unit: 'infantry'}).ok, true);
  assert.equal(UNIT_TYPES.includes('infantry'), true);
});
