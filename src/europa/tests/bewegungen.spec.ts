import {describe, expect, it} from 'vitest';
import {createTestGame} from '../core/testFixture';
import {stepTick} from '../core/state';
import {totalUnits} from '../core/balance';
import {bewegungAbbrechen, bewegungenLage} from '../game/bewegungen';
import {baueBewegungsStrecken, punktAufWeg} from '../map/bewegungen';

function mitBewegung(
  game: ReturnType<typeof createTestGame>,
  overrides: Partial<{
    id: string;
    nationId: string;
    kind: 'move' | 'attack';
    fromCityId: string;
    toCityId: string;
    units: Record<string, number>;
    ticksLeft: number;
    totalTicks: number;
  }> = {},
): void {
  game.missions.push({
    id: overrides.id ?? 'm1',
    nationId: overrides.nationId ?? 'DE',
    kind: overrides.kind ?? 'move',
    fromCityId: overrides.fromCityId ?? 'berlin',
    toCityId: overrides.toCityId ?? 'hamburg',
    units: (overrides.units ?? {infantry: 3}) as never,
    ticksLeft: overrides.ticksLeft ?? 2,
    totalTicks: overrides.totalTicks ?? 3,
  });
}

describe('bewegungenLage', () => {
  it('liefert eine leere Liste ohne laufende Bewegungen', () => {
    const game = createTestGame();
    expect(bewegungenLage(game, 'DE')).toEqual([]);
    expect(bewegungenLage(game)).toEqual([]);
  });

  it('beschreibt eine Bewegung mit Von-Stadt, Ziel, Anzahl, Typ, Ankunftstag, Resttagen und Text', () => {
    const game = createTestGame();
    game.tick = 7;
    mitBewegung(game, {units: {infantry: 3}, ticksLeft: 1, totalTicks: 4});
    const lage = bewegungenLage(game, 'DE');
    expect(lage).toHaveLength(1);
    const b = lage[0];
    expect(b).toMatchObject({
      id: 'm1',
      vonCityId: 'berlin',
      vonName: 'Berlin',
      zielCityId: 'hamburg',
      zielName: 'Hamburg',
      anzahl: 3,
      einheit: 'infantry',
      einheitName: 'Infanterie',
      eigen: true,
      ankunftstag: 9,
      resttage: 1,
      gesamtTage: 4,
      fortschritt: 0.75,
      abbrechbar: true,
      art: 'move',
    });
    expect(b.einheiten).toEqual([{unit: 'infantry', name: 'Infanterie', anzahl: 3}]);
    expect(b.text).toBe('3 Infanterie Berlin -> Hamburg, an Tag 9, noch 1 Tag');
  });

  it('nimmt ohne nationId die menschliche Nation als eigene', () => {
    const game = createTestGame();
    mitBewegung(game, {nationId: 'DE'});
    mitBewegung(game, {id: 'm2', nationId: 'FR', fromCityId: 'paris', toCityId: 'lyon', ticksLeft: 3});
    const lage = bewegungenLage(game);
    expect(lage.find((b) => b.id === 'm1')?.eigen).toBe(true);
    expect(lage.find((b) => b.id === 'm2')?.eigen).toBe(false);
  });

  it('sortiert eigene Bewegungen zuerst und danach nach Ankunftstag', () => {
    const game = createTestGame();
    mitBewegung(game, {id: 'fremd', nationId: 'FR', fromCityId: 'paris', toCityId: 'lyon', ticksLeft: 1, totalTicks: 2});
    mitBewegung(game, {id: 'eigen-spaet', nationId: 'DE', fromCityId: 'berlin', toCityId: 'hamburg', ticksLeft: 4, totalTicks: 5});
    mitBewegung(game, {id: 'eigen-frueh', nationId: 'DE', fromCityId: 'hamburg', toCityId: 'berlin', ticksLeft: 2, totalTicks: 5});
    mitBewegung(game, {id: 'fremd2', nationId: 'PL', fromCityId: 'warschau', toCityId: 'danzig', ticksLeft: 3, totalTicks: 5});
    const lage = bewegungenLage(game, 'DE');
    expect(lage.map((b) => b.id)).toEqual(['eigen-frueh', 'eigen-spaet', 'fremd', 'fremd2']);
    expect(lage.map((b) => b.eigen)).toEqual([true, true, false, false]);
    // Ankunftstag = angezeigter Tag (tick + 1) + Resttage
    expect(lage.map((b) => b.ankunftstag)).toEqual([3, 5, 2, 4]);
  });

  it('summiert gemischte Truppen und nennt die groesste Art', () => {
    const game = createTestGame();
    game.tick = 4;
    mitBewegung(game, {kind: 'attack', toCityId: 'paris', units: {infantry: 2, tank: 5}, ticksLeft: 3, totalTicks: 6});
    const lage = bewegungenLage(game, 'DE');
    expect(lage[0].anzahl).toBe(7);
    expect(lage[0].einheit).toBe('tank');
    expect(lage[0].einheitName).toBe('Einheiten');
    expect(lage[0].art).toBe('attack');
    expect(lage[0].text).toBe('7 Einheiten (2 Infanterie, 5 Panzer) Berlin -> Paris, an Tag 8, noch 3 Tage');
  });

  it('zaehlt Resttage nach Spieltagen herunter', () => {
    const game = createTestGame();
    mitBewegung(game, {ticksLeft: 2, totalTicks: 3});
    expect(bewegungenLage(game, 'DE')[0].resttage).toBe(2);
    expect(bewegungenLage(game, 'DE')[0].fortschritt).toBeCloseTo(1 / 3, 6);
    stepTick(game);
    const nachTick = bewegungenLage(game, 'DE')[0];
    expect(nachTick.resttage).toBe(1);
    expect(nachTick.ankunftstag).toBe(3);
    expect(nachTick.fortschritt).toBeCloseTo(2 / 3, 6);
  });
});

describe('bewegungAbbrechen', () => {
  it('gibt bei einer eigenen Bewegung die Truppen in die Startstadt zurueck und entfernt den Eintrag', () => {
    const game = createTestGame();
    game.cities.berlin.units = {infantry: 10, tank: 1};
    mitBewegung(game, {units: {infantry: 4, tank: 1}, ticksLeft: 2, totalTicks: 4});
    game.cities.berlin.units = {infantry: 6}; // 4 Infanterie + 1 Panzer sind unterwegs
    const vorherEvents = game.events.length;

    const result = bewegungAbbrechen(game, 'DE', 'm1');
    expect(result.ok).toBe(true);
    expect(game.missions).toHaveLength(0);
    expect(game.cities.berlin.units).toEqual({infantry: 10, tank: 1});
    expect(bewegungenLage(game, 'DE')).toEqual([]);
    expect(game.events.length).toBeGreaterThan(vorherEvents);
    expect(game.events[game.events.length - 1].type).toBe('cancelled');
  });

  it('verstärkt beim Zurückholen die Verteidiger, wenn die Startstadt belagert wird', () => {
    const game = createTestGame();
    game.cities.berlin.units = {};
    game.battles.push({
      id: 'b1',
      cityId: 'berlin',
      attackerId: 'FR',
      defenderId: 'DE',
      attackerUnits: {infantry: 5},
      defenderUnits: {infantry: 2},
      attackerMults: {infantry: 1, tank: 1, artillery: 1, aircraft: 1, battleship: 1},
      defenderMults: {infantry: 1, tank: 1, artillery: 1, aircraft: 1, battleship: 1},
      attackerCarry: 0,
      defenderCarry: 0,
      round: 1,
      startTick: 0,
    });
    mitBewegung(game, {units: {infantry: 3}, ticksLeft: 2, totalTicks: 3});
    const result = bewegungAbbrechen(game, 'DE', 'm1');
    expect(result.ok).toBe(true);
    expect(game.battles[0].defenderUnits).toEqual({infantry: 5});
    expect(game.cities.berlin.units).toEqual({});
  });

  it('verweigert den Abbruch einer fremden Bewegung', () => {
    const game = createTestGame();
    mitBewegung(game, {id: 'fremd', nationId: 'FR', fromCityId: 'paris', toCityId: 'lyon', units: {infantry: 5}, ticksLeft: 2});
    game.cities.paris.units = {};
    const result = bewegungAbbrechen(game, 'DE', 'fremd');
    expect(result.ok).toBe(false);
    expect(result.reason).toBeTruthy();
    expect(game.missions).toHaveLength(1);
    expect(game.cities.paris.units).toEqual({});
    expect(totalUnits(game.cities.paris.units)).toBe(0);
  });

  it('verweigert den Abbruch einer abgelaufenen Bewegung und unbekannter Ids', () => {
    const game = createTestGame();
    mitBewegung(game, {id: 'alt', ticksLeft: 0, totalTicks: 2});
    expect(bewegungAbbrechen(game, 'DE', 'alt').ok).toBe(false);
    expect(game.missions).toHaveLength(1);
    expect(bewegungAbbrechen(game, 'DE', 'gibts-nicht').ok).toBe(false);
  });
});

describe('baueBewegungsStrecken', () => {
  const staedte = {
    berlin: {lon: 13.4, lat: 52.5},
    paris: {lon: 2.35, lat: 48.85},
  };

  it('setzt den Punkt aus den Resttagen und markiert Gestrichelt bei mehr als 1 Tag', () => {
    const game = createTestGame();
    mitBewegung(game, {id: 'lang', toCityId: 'paris', units: {infantry: 2}, ticksLeft: 3, totalTicks: 4});
    mitBewegung(game, {id: 'kurz', nationId: 'FR', fromCityId: 'paris', toCityId: 'lyon', ticksLeft: 1, totalTicks: 2});
    const lage = bewegungenLage(game, 'DE');
    const strecken = baueBewegungsStrecken(lage, staedte);
    // lyon fehlt in den Testkoordinaten -> nur die erste Strecke bleibt.
    expect(strecken).toHaveLength(1);
    const s = strecken[0];
    expect(s.gestrichelt).toBe(true);
    expect(s.eigen).toBe(true);
    expect(s.fortschritt).toBeCloseTo(0.25, 6);
    expect(s.punkt.lon).toBeCloseTo(13.4 + (2.35 - 13.4) * 0.25, 6);
    expect(s.punkt.lat).toBeCloseTo(52.5 + (48.85 - 52.5) * 0.25, 6);
  });

  it('ist bei Ankunft in 1 Tag nicht gestrichelt', () => {
    const game = createTestGame();
    mitBewegung(game, {id: 'kurz', toCityId: 'paris', ticksLeft: 1, totalTicks: 3});
    const strecken = baueBewegungsStrecken(bewegungenLage(game, 'DE'), staedte);
    expect(strecken[0].gestrichelt).toBe(false);
    expect(strecken[0].fortschritt).toBeCloseTo(2 / 3, 6);
    // v5.16: Strecke traegt die Truppenart(en) fuer Figur und Schild.
    expect(strecken[0].einheit).toBe('infantry');
    expect(strecken[0].einheiten).toEqual([{unit: 'infantry', anzahl: 3}]);
  });

  it('v5.16: gemischte Truppen nennen die groesste Art und alle Arten', () => {
    const game = createTestGame();
    mitBewegung(game, {id: 'mix', toCityId: 'paris', units: {infantry: 2, tank: 5, artillery: 1}, ticksLeft: 2, totalTicks: 3});
    const strecken = baueBewegungsStrecken(bewegungenLage(game, 'DE'), staedte);
    expect(strecken[0].einheit).toBe('tank');
    expect(strecken[0].einheiten.map((e) => e.unit)).toEqual(['infantry', 'tank', 'artillery']);
    expect(strecken[0].anzahl).toBe(8);
  });

  it('v6.5: nutzt den Landweg als Pfad und setzt den Punkt darauf', () => {
    const game = createTestGame();
    mitBewegung(game, {id: 'kurz', toCityId: 'paris', ticksLeft: 2, totalTicks: 4});
    const pfad = [
      {lon: 13.4, lat: 52.5},
      {lon: 8.0, lat: 54.0},
      {lon: 2.35, lat: 48.85},
    ];
    const strecken = baueBewegungsStrecken(bewegungenLage(game, 'DE'), staedte, {'berlin>paris': pfad});
    const s = strecken[0];
    expect(s.pfad).toEqual(pfad);
    // Ohne Pfad bleibt es die Luftlinie, die Punkt-Rechnung ist gleich.
    const ohne = baueBewegungsStrecken(bewegungenLage(game, 'DE'), staedte)[0];
    expect(ohne.pfad).toBeUndefined();
    expect(s.punkt.lon).not.toBeCloseTo(ohne.punkt.lon, 1);
    // Start und Ziel bleiben die Staedte, der Punkt liegt auf dem Pfad (nicht neben der Luftlinie).
    expect(s.von).toEqual({lon: 13.4, lat: 52.5});
    expect(s.nach).toEqual({lon: 2.35, lat: 48.85});
  });
});

describe('punktAufWeg (v6.5)', () => {
  const von = {lon: 0, lat: 0};
  const mitte = {lon: 5, lat: 5};
  const nach = {lon: 10, lat: 0};

  it('laeuft ohne Pfad gerade von Start nach Ziel', () => {
    expect(punktAufWeg(von, nach, null, 0.5)).toEqual({lon: 5, lat: 0});
    expect(punktAufWeg(von, nach, undefined, 0)).toEqual(von);
    expect(punktAufWeg(von, nach, null, 2)).toEqual(nach);
  });

  it('laeuft mit Pfad entlang der Stuetzpunkte (Längen in Metern)', () => {
    const pfad = [von, mitte, nach];
    // Beide Teilstuecke sind gleich lang (5 Grad Laenge = 5 Breitengrade in Metern) -> Mitte bei f = 0,5.
    const halb = punktAufWeg(von, nach, pfad, 0.5);
    expect(halb.lon).toBeCloseTo(5, 6);
    expect(halb.lat).toBeCloseTo(5, 6);
    // Viertel: auf halbem Weg des ersten Teilstuecks.
    const viertel = punktAufWeg(von, nach, pfad, 0.25);
    expect(viertel.lon).toBeCloseTo(2.5, 6);
    expect(viertel.lat).toBeCloseTo(2.5, 6);
    expect(punktAufWeg(von, nach, pfad, 0)).toEqual(von);
    expect(punktAufWeg(von, nach, pfad, 1)).toEqual(nach);
    // Werte ausserhalb 0..1 werden begrenzt.
    expect(punktAufWeg(von, nach, pfad, -1)).toEqual(von);
    expect(punktAufWeg(von, nach, pfad, 3)).toEqual(nach);
  });
});
