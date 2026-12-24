import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTestGame, runTicks} from './testFixture';
import {atWar, aiKriegStartTag} from './diplomacy';
import {stepTick, deserializeGame, serializeGame, applyCommand} from './state';
import {START_MONEY, totalUnits} from './balance';
import {
  SPIELSTUFE_KEY,
  SPIELSTUFE_REGELN,
  SPIELSTUFE_STANDARD,
  angriffAbTickFuerSpielstufe,
  angriffsTruppenFuerSpielstufe,
  istSpielstufe,
  ladeSpielstufe,
  spielstufeAusState,
  spielstufeAusText,
  spielstufeRegeln,
  startgeldFuerSpielstufe,
  speichereSpielstufe,
  wendeStartgeldAn,
} from './spielstufe';
import type {GameState} from './types';

function setKiStaerke(state: GameState, nationId: string, staerke: 'schwach' | 'mittel' | 'stark'): void {
  state.ki = {profile: {...(state.ki?.profile ?? {}), [nationId]: {staerke, persoenlichkeit: 'gierig'}}};
}

test('Spielstufe: Standard ist Normal, unbekannte Werte fallen auf Normal zurück', () => {
  assert.equal(SPIELSTUFE_STANDARD, 'normal');
  assert.equal(istSpielstufe('leicht'), true);
  assert.equal(istSpielstufe('normal'), true);
  assert.equal(istSpielstufe('schwer'), true);
  assert.equal(istSpielstufe('extreme'), false);
  assert.equal(spielstufeAusText(null), 'normal');
  assert.equal(spielstufeAusText('schwer'), 'schwer');
  assert.equal(spielstufeAusState(null), 'normal');
  assert.equal(spielstufeAusState({spielstufe: 'leicht'}), 'leicht');
  assert.equal(spielstufeAusState({} as GameState), 'normal');
  assert.equal(spielstufeAusState({spielstufe: 'quatsch'} as unknown as GameState), 'normal');
  assert.equal(spielstufeRegeln('unbekannt' as never).label, 'Normal');
});

test('Spielstufe: Regeln für Leicht, Normal und Schwer', () => {
  assert.equal(SPIELSTUFE_REGELN.leicht.label, 'Leicht');
  assert.equal(SPIELSTUFE_REGELN.normal.label, 'Normal');
  assert.equal(SPIELSTUFE_REGELN.schwer.label, 'Schwer');
  assert.equal(SPIELSTUFE_REGELN.leicht.angriffsAnteil, 0.6);
  assert.equal(SPIELSTUFE_REGELN.normal.angriffsAnteil, 1);
  assert.equal(SPIELSTUFE_REGELN.schwer.angriffsAnteil, 1);
  assert.equal(SPIELSTUFE_REGELN.leicht.startgeldFaktor, 1.5);
  assert.equal(SPIELSTUFE_REGELN.normal.startgeldFaktor, 1);
  assert.ok(SPIELSTUFE_REGELN.schwer.startgeldFaktor < 1);
});

test('Spielstufe: Startgeld wird umgerechnet und nur beim Spieler angewendet', () => {
  assert.equal(startgeldFuerSpielstufe('leicht'), Math.round(START_MONEY * 1.5));
  assert.equal(startgeldFuerSpielstufe('normal'), START_MONEY);
  assert.equal(startgeldFuerSpielstufe('schwer'), Math.round(START_MONEY * 0.75));
  assert.equal(startgeldFuerSpielstufe('leicht') > startgeldFuerSpielstufe('normal'), true);
  assert.equal(startgeldFuerSpielstufe('schwer') < startgeldFuerSpielstufe('normal'), true);

  const state = createTestGame();
  const vorherFr = state.nations.FR.money;
  assert.equal(wendeStartgeldAn(state, 'DE', 'leicht'), 900);
  assert.equal(state.nations.DE.money, 900);
  assert.equal(state.nations.FR.money, vorherFr);
  assert.equal(wendeStartgeldAn(state, 'DE', 'schwer'), 450);
  assert.equal(wendeStartgeldAn(state, 'DE', 'normal'), 600);
  assert.equal(wendeStartgeldAn(state, 'XX', 'leicht'), 0);
});

test('Spielstufe: KI-Angriffstruppen sind bei Leicht rund 60 %, sonst alle', () => {
  assert.deepEqual(angriffsTruppenFuerSpielstufe('leicht', {infantry: 10}), {infantry: 6});
  assert.deepEqual(angriffsTruppenFuerSpielstufe('leicht', {infantry: 5, tank: 1, artillery: 3}), {
    infantry: 3,
    tank: 1,
    artillery: 2,
  });
  assert.deepEqual(angriffsTruppenFuerSpielstufe('leicht', {infantry: 1}), {infantry: 1});
  assert.deepEqual(angriffsTruppenFuerSpielstufe('normal', {infantry: 10, tank: 2}), {infantry: 10, tank: 2});
  assert.deepEqual(angriffsTruppenFuerSpielstufe('schwer', {infantry: 10, tank: 2}), {infantry: 10, tank: 2});
  assert.deepEqual(angriffsTruppenFuerSpielstufe('leicht', {}), {});
});

test('Spielstufe: Angriffsbeginn verschiebt sich (Leicht Tag 10, Schwer Tag 3)', () => {
  assert.equal(angriffAbTickFuerSpielstufe('normal', 5), 5);
  assert.equal(angriffAbTickFuerSpielstufe('normal', 9), 9);
  assert.equal(angriffAbTickFuerSpielstufe('leicht', 5), 9);
  assert.equal(angriffAbTickFuerSpielstufe('leicht', 9), 9);
  assert.equal(angriffAbTickFuerSpielstufe('schwer', 9), 2);
  assert.equal(angriffAbTickFuerSpielstufe('schwer', 2), 2);

  const leicht = createTestGame();
  leicht.spielstufe = 'leicht';
  setKiStaerke(leicht, 'FR', 'stark');
  assert.equal(aiKriegStartTag(leicht, 'FR'), 9);
  const schwer = createTestGame();
  schwer.spielstufe = 'schwer';
  setKiStaerke(schwer, 'FR', 'schwach');
  assert.equal(aiKriegStartTag(schwer, 'FR'), 2);
  const normal = createTestGame();
  normal.spielstufe = 'normal';
  setKiStaerke(normal, 'FR', 'stark');
  assert.equal(aiKriegStartTag(normal, 'FR'), 5);
});

test('Spielstufe: Leicht greift später und mit weniger Truppen an, Schwer früher mit allen', () => {
  // Normal: starke KI ab Tick 5 (Tag 6), alle 30 Infanterie.
  const normal = createTestGame();
  normal.spielstufe = 'normal';
  setKiStaerke(normal, 'FR', 'stark');
  normal.cities.paris.units = {infantry: 30};
  normal.cities.berlin.units = {infantry: 5};
  normal.cities.lyon.units = {};
  runTicks(normal, 4);
  assert.equal(atWar(normal, 'FR', 'DE'), false);
  stepTick(normal);
  assert.equal(normal.tick, 5);
  assert.equal(atWar(normal, 'FR', 'DE'), true);
  const normalAngriff = normal.missions.find((m) => m.nationId === 'FR' && m.kind === 'attack');
  assert.ok(normalAngriff);
  assert.equal(totalUnits(normalAngriff.units), 30);

  // Leicht: erst ab Tick 9 (Tag 10), dann nur 60 % (18 von 30 Infanterie).
  const leicht = createTestGame();
  leicht.spielstufe = 'leicht';
  setKiStaerke(leicht, 'FR', 'stark');
  leicht.cities.paris.units = {infantry: 30};
  leicht.cities.berlin.units = {infantry: 5};
  leicht.cities.lyon.units = {};
  runTicks(leicht, 8);
  assert.equal(atWar(leicht, 'FR', 'DE'), false);
  stepTick(leicht);
  assert.equal(leicht.tick, 9);
  assert.equal(atWar(leicht, 'FR', 'DE'), true);
  const leichtAngriff = leicht.missions.find((m) => m.nationId === 'FR' && m.kind === 'attack');
  assert.ok(leichtAngriff);
  assert.equal(totalUnits(leichtAngriff.units), 18);

  // Schwer: schon ab Tick 2 (Tag 3), mit allen 30 Infanterie.
  const schwer = createTestGame();
  schwer.spielstufe = 'schwer';
  setKiStaerke(schwer, 'FR', 'stark');
  schwer.cities.paris.units = {infantry: 30};
  schwer.cities.berlin.units = {infantry: 5};
  schwer.cities.lyon.units = {};
  runTicks(schwer, 1);
  assert.equal(atWar(schwer, 'FR', 'DE'), false);
  stepTick(schwer);
  assert.equal(schwer.tick, 2);
  assert.equal(atWar(schwer, 'FR', 'DE'), true);
  const schwerAngriff = schwer.missions.find((m) => m.nationId === 'FR' && m.kind === 'attack');
  assert.ok(schwerAngriff);
  assert.equal(totalUnits(schwerAngriff.units), 30);
});

test('Spielstufe: Speichern, Laden und localStorage', () => {
  const state = createTestGame();
  state.spielstufe = 'schwer';
  assert.equal(applyCommand(state, 'p1', {type: 'upgradeCity', cityId: 'berlin'}).ok, true);
  const geladen = deserializeGame(serializeGame(state));
  assert.equal(geladen.spielstufe, 'schwer');
  assert.equal(spielstufeAusState(geladen), 'schwer');

  const memory = new Map<string, string>();
  const speicher = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, value);
    },
  };
  assert.equal(ladeSpielstufe(speicher), 'normal');
  assert.equal(ladeSpielstufe(null), 'normal');
  assert.equal(speichereSpielstufe(speicher, 'leicht'), true);
  assert.equal(memory.get(SPIELSTUFE_KEY), 'leicht');
  assert.equal(ladeSpielstufe(speicher), 'leicht');
  assert.equal(speichereSpielstufe(speicher, 'unbekannt' as never), true);
  assert.equal(memory.get(SPIELSTUFE_KEY), 'normal');
  assert.equal(speichereSpielstufe(null, 'leicht'), false);
});
