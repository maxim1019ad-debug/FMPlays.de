import {describe, expect, it} from 'vitest';
import {applyCommand, stepTick} from '../core/state';
import {createTestGame, runTicks} from '../core/testFixture';
import {
  MILITAER_TECH_IDS,
  TECHS,
  TECH_BY_ID,
  UNIT_DEFS,
  unitAttackMultiplier,
  unitMarchTicks,
} from '../core/balance';
import {relationKey} from '../core/diplomacy';
import {militaerForschungsLage} from '../game/militaer';
import {einsatzLage, einsatzPruefung, einsatzTicks} from '../game/einsatz';
import {
  AUTO_ANGRIFF_MIN_VERHAELTNIS,
  autoAngriffLage,
  setzeAutoAngriff,
} from '../game/autoAngriff';

function kriegMit(game: ReturnType<typeof createTestGame>, zielId: string): void {
  const result = applyCommand(game, 'p1', {type: 'declareWar', targetNationId: zielId});
  expect(result.ok).toBe(true);
}

function buendnisMit(game: ReturnType<typeof createTestGame>, a: string, b: string): void {
  const relation = game.relations[relationKey(a, b)];
  expect(relation).toBeDefined();
  relation.status = 'allied';
}

function reichMachen(game: ReturnType<typeof createTestGame>): void {
  game.nations.DE.money = 100000;
  game.nations.DE.manpower = 1000000;
}

describe('Militär-Upgrades: Technologien im Militär-Bereich (v5.16)', () => {
  it('bietet 3 bis 5 Militär-Technologien mit klarer Wirkung an', () => {
    expect(MILITAER_TECH_IDS.length).toBeGreaterThanOrEqual(3);
    expect(MILITAER_TECH_IDS.length).toBeLessThanOrEqual(5);
    for (const id of MILITAER_TECH_IDS) {
      const tech = TECH_BY_ID[id];
      expect(tech, id).toBeDefined();
      expect(TECHS.some((entry) => entry.id === id)).toBe(true);
      expect(tech.cost).toBeGreaterThan(0);
      expect(tech.researchTicks).toBeGreaterThan(0);
    }
    const lage = militaerForschungsLage(createTestGame(), 'DE');
    expect(lage.techniken.map((tech) => tech.techId)).toEqual([...MILITAER_TECH_IDS]);
    // Nicht-militärische Techs (z. B. Landwirtschaft) stehen nicht im Militär-Bereich.
    expect(lage.techniken.some((tech) => tech.techId === 'agriculture')).toBe(false);
  });

  it('lässt sich im Militär-Bereich erforschen und wirkt danach im Kampf', () => {
    const game = createTestGame();
    reichMachen(game);
    const infanterieVorher = unitAttackMultiplier(game.nations.DE.technologies, 'infantry');
    const artillerieVorher = unitAttackMultiplier(game.nations.DE.technologies, 'artillery');

    const start = applyCommand(game, 'p1', {type: 'startResearch', techId: 'veteranInfantry'});
    expect(start.ok).toBe(true);
    expect(game.nations.DE.money).toBe(100000 - TECH_BY_ID.veteranInfantry.cost);
    const lage = militaerForschungsLage(game, 'DE');
    expect(lage.laufend?.techId).toBe('veteranInfantry');
    expect(lage.techniken.find((tech) => tech.techId === 'veteranInfantry')?.laeuft).toBe(true);

    runTicks(game, TECH_BY_ID.veteranInfantry.researchTicks);
    expect(game.nations.DE.technologies).toContain('veteranInfantry');
    expect(unitAttackMultiplier(game.nations.DE.technologies, 'infantry')).toBeGreaterThan(infanterieVorher);
    expect(unitAttackMultiplier(game.nations.DE.technologies, 'infantry')).toBeCloseTo(infanterieVorher * 1.3, 5);

    // Zweite Militär-Technik: bessere Artillerie.
    expect(applyCommand(game, 'p1', {type: 'startResearch', techId: 'heavyArtillery'}).ok).toBe(true);
    runTicks(game, TECH_BY_ID.heavyArtillery.researchTicks);
    expect(unitAttackMultiplier(game.nations.DE.technologies, 'artillery')).toBeGreaterThan(artillerieVorher);
  });

  it('macht Truppen mit "Schnellere Truppen" messbar schneller (Marsch und Einsatz)', () => {
    expect(unitMarchTicks([], 4)).toBe(4);
    expect(unitMarchTicks(['rapidMarch'], 2)).toBeLessThan(2);
    expect(unitMarchTicks(['rapidMarch'], 4)).toBeLessThan(4);
    expect(unitMarchTicks(['rapidMarch'], 1)).toBe(1);

    const game = createTestGame();
    reichMachen(game);
    const vorher = einsatzTicks(game, 'DE', 'infantry');
    game.nations.DE.technologies.push('rapidMarch');
    expect(einsatzTicks(game, 'DE', 'infantry')).toBeLessThan(vorher);

    // Fahrtzeit im Missionsbefehl wird ebenfalls kürzer.
    game.cities.berlin.units = {infantry: 10};
    game.cities.paris.ownerId = 'DE';
    game.cities.lyon.ownerId = 'DE';
    game.cities.berlin.neighbors.push('lyon');
    expect(applyCommand(game, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'lyon', units: {infantry: 1}}).ok).toBe(true);
    expect(game.missions[0].ticksLeft).toBe(unitMarchTicks(game.nations.DE.technologies, 1));
  });

  it('zeigt mehr Verteidigung als Tech mit Wirkung auf den Verteidigungs-Multiplikator', () => {
    expect(TECH_BY_ID.fieldFortification.effect.defensePct).toBeGreaterThan(0);
  });
});

describe('Truppen auf der Karte spawnen (v5.16)', () => {
  it('lässt Truppen auf eigenem Land nach Wartezeit entstehen (Timer sichtbar)', () => {
    const game = createTestGame();
    reichMachen(game);
    const vorher = game.cities.berlin.units.infantry ?? 0;
    const ticks = einsatzTicks(game, 'DE', 'infantry');
    expect(ticks).toBeGreaterThan(1);

    const start = applyCommand(game, 'p1', {type: 'spawnUnit', cityId: 'berlin', unit: 'infantry', count: 1});
    expect(start.ok).toBe(true);
    expect(game.cities.berlin.units.infantry).toBe(vorher); // noch nicht da
    expect(game.nations.DE.money).toBe(100000 - UNIT_DEFS.infantry.money);

    const lage = einsatzLage(game, 'DE');
    expect(lage).toHaveLength(1);
    expect(lage[0]).toMatchObject({cityId: 'berlin', cityName: 'Berlin', unit: 'infantry', ticksLeft: ticks, totalTicks: ticks, zielArt: 'eigen'});

    runTicks(game, ticks - 1);
    expect(game.cities.berlin.units.infantry).toBe(vorher);
    expect(einsatzLage(game, 'DE')[0].ticksLeft).toBe(1);
    runTicks(game, 1);
    expect(game.cities.berlin.units.infantry).toBe(vorher + 1);
    expect(einsatzLage(game, 'DE')).toHaveLength(0);
    expect(game.spawns).toHaveLength(0);
  });

  it('erlaubt Spawn nur auf eigenem Land oder bei Bündnispartnern', () => {
    const game = createTestGame();
    reichMachen(game);
    // Frankreich ist kein Bündnispartner: abgelehnt.
    const fremd = applyCommand(game, 'p1', {type: 'spawnUnit', cityId: 'paris', unit: 'infantry', count: 1});
    expect(fremd.ok).toBe(false);
    expect(fremd.reason).toMatch(/Bündnis/);
    expect(game.spawns ?? []).toHaveLength(0);

    // Bündnis: Paris wird erlaubt, die Truppe zählt danach zu Paris.
    buendnisMit(game, 'DE', 'FR');
    expect(einsatzPruefung(game, 'DE', 'paris', 'infantry').ok).toBe(true);
    const vorher = game.cities.paris.units.infantry ?? 0;
    const start = applyCommand(game, 'p1', {type: 'spawnUnit', cityId: 'paris', unit: 'infantry', count: 1});
    expect(start.ok).toBe(true);
    expect(einsatzLage(game, 'DE')[0]).toMatchObject({cityId: 'paris', zielArt: 'verbuendet'});
    runTicks(game, einsatzTicks(game, 'DE', 'infantry'));
    expect(game.cities.paris.units.infantry).toBe(vorher + 1);
    expect(game.cities.paris.ownerId).toBe('FR');

    // Bündnis gebrochen: weiterer Spawn wird abgelehnt.
    game.relations[relationKey('DE', 'FR')].status = 'war';
    expect(applyCommand(game, 'p1', {type: 'spawnUnit', cityId: 'paris', unit: 'infantry', count: 1}).ok).toBe(false);
  });

  it('prüft Kosten, Flughafen/Hafen und bricht Einsätze bei Verlust des Landes sauber ab', () => {
    const game = createTestGame();
    expect(applyCommand(game, 'p1', {type: 'spawnUnit', cityId: 'berlin', unit: 'infantry', count: 1}).ok).toBe(true);

    // Flugzeug auf Lyon (kein Flughafen) auf eigenem Land: abgelehnt.
    game.cities.lyon.ownerId = 'DE';
    reichMachen(game);
    const flughafen = applyCommand(game, 'p1', {type: 'spawnUnit', cityId: 'lyon', unit: 'aircraft', count: 1});
    expect(flughafen.ok).toBe(false);
    expect(flughafen.reason).toMatch(/Flughafen/);

    // Schlachtschiff in Berlin (kein Hafen): abgelehnt.
    expect(applyCommand(game, 'p1', {type: 'spawnUnit', cityId: 'berlin', unit: 'battleship', count: 1}).ok).toBe(false);
    // Unbekanntes Feld: abgelehnt.
    expect(applyCommand(game, 'p1', {type: 'spawnUnit', cityId: 'atlantis', unit: 'infantry', count: 1}).ok).toBe(false);

    // Stadt geht verloren, während die Truppe noch unterwegs ist: Einsatz wird abgebrochen.
    const vorEinsatz = (game.spawns ?? []).length;
    expect(vorEinsatz).toBeGreaterThan(0);
    game.cities.berlin.ownerId = 'FR';
    runTicks(game, einsatzTicks(game, 'DE', 'infantry') + 1);
    expect(game.spawns ?? []).toHaveLength(0);
  });
});

describe('Auto-Angriff je Trupp/Gruppe (v5.16)', () => {
  it('ist als Schalter an/aus speicherbar und nur für eigene Städte erlaubt', () => {
    const game = createTestGame();
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Trupp', {infantry: 10}, true).ok).toBe(true);
    expect(autoAngriffLage(game, 'DE')).toHaveLength(1);
    expect(autoAngriffLage(game, 'DE')[0]).toMatchObject({cityId: 'berlin', name: 'Trupp', anzahl: 10, ziel: null});
    // Gruppe mit eigenem Namen parallel.
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Nordgruppe', {infantry: 5}, true).ok).toBe(true);
    expect(autoAngriffLage(game, 'DE')).toHaveLength(2);
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Trupp', {}, false).ok).toBe(true);
    expect(autoAngriffLage(game, 'DE').map((a) => a.name)).toEqual(['Nordgruppe']);
    // Fremde Stadt / ungültige Einheiten: abgelehnt.
    expect(setzeAutoAngriff(game, 'DE', 'paris', 'Trupp', {infantry: 5}, true).ok).toBe(false);
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Leer', {}, true).ok).toBe(false);
    expect(autoAngriffLage(game, 'XX')).toEqual([]);
  });

  it('greift bei klarer Übermacht von selbst an und wählt das günstige Ziel', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    game.cities.berlin.units = {infantry: 40};
    game.cities.paris.units = {infantry: 2};
    game.cities.lyon.units = {infantry: 1};
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Trupp', {infantry: 40}, true).ok).toBe(true);

    const lage = autoAngriffLage(game, 'DE')[0];
    expect(lage.ziel).not.toBeNull();
    expect(lage.ziel!.toCityId).toBe('paris');
    expect(lage.ziel!.verhaeltnis!).toBeGreaterThanOrEqual(AUTO_ANGRIFF_MIN_VERHAELTNIS);

    stepTick(game);
    const angriff = game.missions.find((m) => m.nationId === 'DE' && m.kind === 'attack');
    expect(angriff).toBeDefined();
    expect(angriff).toMatchObject({fromCityId: 'berlin', toCityId: 'paris'});
    expect((angriff!.units.infantry ?? 0)).toBeGreaterThan(0);
    // Ereignis nennt den Auto-Angriff.
    expect(game.events.some((e) => e.text.startsWith('Auto-Angriff: Deutschland'))).toBe(true);
  });

  it('läuft nicht sinnlos in Übermacht und bleibt inaktiv, solange der Trupp unterwegs ist', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    game.cities.berlin.units = {infantry: 5};
    game.cities.paris.units = {infantry: 80};
    game.cities.lyon.units = {infantry: 50};
    expect(setzeAutoAngriff(game, 'DE', 'berlin', 'Trupp', {infantry: 5}, true).ok).toBe(true);
    const lage = autoAngriffLage(game, 'DE')[0];
    expect(lage.ziel).toBeNull();
    expect(lage.grund).toMatch(/Kein günstiges Ziel/);

    stepTick(game);
    expect(game.missions.some((m) => m.nationId === 'DE' && m.kind === 'attack')).toBe(false);

    // Klare Übermacht: Angriff geht raus; solange er läuft, kein zweiter.
    game.cities.berlin.units = {infantry: 40};
    game.cities.paris.units = {infantry: 2};
    game.cities.lyon.units = {infantry: 1};
    stepTick(game);
    const missionen = () => game.missions.filter((m) => m.nationId === 'DE' && m.kind === 'attack').length;
    expect(missionen()).toBe(1);
    expect(autoAngriffLage(game, 'DE')[0].grund).toMatch(/unterwegs/);
    stepTick(game);
    expect(missionen()).toBeLessThanOrEqual(1);
  });

  it('schickt keine Truppen weg, wenn die eigene Stadt belagert wird', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    game.cities.berlin.units = {};
    game.cities.paris.units = {infantry: 1};
    game.battles.push({
      id: 'b1',
      cityId: 'berlin',
      attackerId: 'FR',
      defenderId: 'DE',
      attackerUnits: {infantry: 2},
      defenderUnits: {infantry: 3},
      attackerMults: {infantry: 1, tank: 1, artillery: 1, aircraft: 1, battleship: 1},
      defenderMults: {infantry: 1, tank: 1, artillery: 1, aircraft: 1, battleship: 1},
      attackerCarry: 0,
      defenderCarry: 0,
      round: 1,
      startTick: 0,
    });
    game.autoAngriffe = [{id: 'auto-1', nationId: 'DE', cityId: 'berlin', name: 'Trupp', units: {infantry: 30}}];
    const lage = autoAngriffLage(game, 'DE')[0];
    expect(lage.ziel).toBeNull();
    expect(lage.grund).toMatch(/belagert/);
  });
});
