import {describe, expect, it} from 'vitest';
import {applyCommand} from '../core/state';
import {createTestGame} from '../core/testFixture';
import {UNIT_TYPES, totalUnits} from '../core/balance';
import {truppenBefehl, truppenZielPruefen} from '../actions/truppen';
import {
  MAX_FRONT_ZIELE,
  angriffAufStadt,
  angriffsTruppen,
  formatVerhaeltnis,
  frontLage,
  militaerLage,
} from '../game/militaer';

function kriegMit(game: ReturnType<typeof createTestGame>, zielId: string): void {
  const result = applyCommand(game, 'p1', {type: 'declareWar', targetNationId: zielId});
  expect(result.ok).toBe(true);
}

describe('Militär-Panel: Einheiten nach Art und Stadt (militaerLage)', () => {
  it('summiert Einheiten je Stadt und je Art zur Gesamtzahl', () => {
    const game = createTestGame();
    game.cities.berlin.units = {infantry: 10, tank: 2, aircraft: 1};
    game.cities.hamburg.units = {infantry: 4, artillery: 3, battleship: 2};
    const lage = militaerLage(game, 'DE');

    expect(lage.arten.map((a) => a.unit)).toEqual([...UNIT_TYPES]);
    expect(lage.arten.map((a) => a.anzahl)).toEqual([14, 2, 3, 1, 2]);
    expect(lage.gesamtzahl).toBe(22);

    const berlin = lage.staedte.find((s) => s.cityId === 'berlin');
    const hamburg = lage.staedte.find((s) => s.cityId === 'hamburg');
    expect(berlin?.gesamt).toBe(13);
    expect(hamburg?.gesamt).toBe(9);
    expect(berlin?.einheiten.find((e) => e.unit === 'tank')?.anzahl).toBe(2);
    expect(berlin?.einheiten.find((e) => e.unit === 'battleship')?.anzahl).toBe(0);
    expect(berlin?.einheiten).toHaveLength(5);

    // Jede Art ist die Summe der Städte; die Städte ergeben die Gesamtzahl.
    for (const art of lage.arten) {
      const summe = lage.staedte.reduce((sum, s) => sum + (s.einheiten.find((e) => e.unit === art.unit)?.anzahl ?? 0), 0);
      expect(summe).toBe(art.anzahl);
    }
    expect(lage.staedte.reduce((sum, s) => sum + s.gesamt, 0)).toBe(lage.gesamtzahl);
  });

  it('listet laufende Rekrutierungen als Baustellen mit Resttagen und Stadt', () => {
    const game = createTestGame();
    game.nations.DE.money = 10000;
    game.nations.DE.manpower = 100000;
    expect(applyCommand(game, 'p1', {type: 'buildUnit', cityId: 'berlin', unit: 'infantry', count: 2}).ok).toBe(true);
    expect(applyCommand(game, 'p1', {type: 'buildUnit', cityId: 'hamburg', unit: 'tank', count: 1}).ok).toBe(true);
    const lage = militaerLage(game, 'DE');
    expect(lage.baustellen).toHaveLength(2);
    const berlin = lage.baustellen.find((b) => b.cityId === 'berlin');
    const hamburg = lage.baustellen.find((b) => b.cityId === 'hamburg');
    expect(berlin).toMatchObject({cityName: 'Berlin', art: 'rekrutierung', unit: 'infantry', anzahl: 2, ticksLeft: 2, totalTicks: 2});
    expect(hamburg).toMatchObject({cityName: 'Hamburg', unit: 'tank', anzahl: 1, ticksLeft: 3});
  });

  it('liefert leere Listen für unbekannte Nationen und Spiele ohne Truppen oder Baustellen', () => {
    const game = createTestGame();
    expect(militaerLage(game, 'XX')).toEqual({gesamtzahl: 0, arten: expect.any(Array), staedte: [], front: [], baustellen: []});
    expect(militaerLage(game, 'XX').arten).toHaveLength(5);
    expect(militaerLage(game, 'XX').arten.every((a) => a.anzahl === 0)).toBe(true);
    expect(militaerLage(game, 'DE').baustellen).toEqual([]);
    game.cities.berlin.units = {};
    game.cities.hamburg.units = {};
    const leer = militaerLage(game, 'DE');
    expect(leer.gesamtzahl).toBe(0);
    expect(leer.front).toEqual([]);
  });
});

describe('Militär-Panel: Front (frontLage)', () => {
  it('zeigt ohne Krieg keine angreifbaren Ziele', () => {
    const game = createTestGame();
    expect(frontLage(game, 'DE')).toEqual([]);
    expect(frontLage(game, 'XX')).toEqual([]);
  });

  it('sortiert die Front nach Verhältnis (beste Aussicht zuerst) und nennt alle Werte', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    kriegMit(game, 'PL');
    // Berlin greift Paris (starke Verteidigung) und Warschau (schwache Verteidigung) an.
    game.cities.berlin.units = {infantry: 20, artillery: 5};
    game.cities.paris.units = {infantry: 40};
    game.cities.warschau.units = {infantry: 3};
    const front = frontLage(game, 'DE');

    expect(front.map((z) => z.toCityId)).toEqual(['warschau', 'paris']);
    const [warschau, paris] = front;
    expect(warschau.toName).toBe('Warschau');
    expect(warschau.ownerName).toBe('Polen');
    expect(warschau.fromCityId).toBe('berlin');
    expect(warschau.verteidigung).toBe(game.cities.warschau.defense);
    expect(warschau.meineStaerke).toBeGreaterThan(0);
    expect(warschau.verhaeltnis).not.toBeNull();
    expect(warschau.verhaeltnis!).toBeGreaterThan(paris.verhaeltnis!);
    expect(warschau.verhaeltnisText).toBe(formatVerhaeltnis(warschau.verhaeltnis));
    expect(warschau.verhaeltnisText).toMatch(/^\d+,\dx$/);
    expect(totalUnits(warschau.angriffsTruppen)).toBe(25);
    // Absteigend sortiert.
    for (let i = 1; i < front.length; i++) {
      const vorher = front[i - 1].verhaeltnis ?? -1;
      const jetzt = front[i].verhaeltnis ?? -1;
      expect(vorher).toBeGreaterThanOrEqual(jetzt);
    }
  });

  it('begrenzt die Front auf höchstens 5 Ziele', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    kriegMit(game, 'PL');
    // Zusätzliche Nachbarstädte von Berlin, die alle erreichbar sind.
    for (let i = 1; i <= 5; i++) {
      const id = `ziel${i}`;
      game.cities[id] = {
        ...game.cities.paris,
        id,
        name: `Ziel ${i}`,
        neighbors: ['berlin'],
        units: {infantry: i},
      };
      game.cities.berlin.neighbors.push(id);
    }
    game.cities.berlin.units = {infantry: 30};
    const front = frontLage(game, 'DE');
    expect(front).toHaveLength(MAX_FRONT_ZIELE);
    expect(front.length).toBeLessThanOrEqual(5);
    expect(front[0].toCityId).toBe('ziel1');
  });

  it('nutzt bei laufender Belagerung die Verteidiger aus der Schlacht statt der leeren Stadt', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    game.cities.berlin.units = {infantry: 10};
    game.cities.paris.units = {};
    game.battles.push({
      id: 'b1',
      cityId: 'paris',
      attackerId: 'DE',
      defenderId: 'FR',
      attackerUnits: {infantry: 4},
      defenderUnits: {infantry: 3, artillery: 1},
      attackerMults: {infantry: 1, tank: 1, artillery: 1, aircraft: 1, battleship: 1},
      defenderMults: {infantry: 1, tank: 1, artillery: 1, aircraft: 1, battleship: 1},
      attackerCarry: 0,
      defenderCarry: 0,
      round: 1,
      startTick: 0,
    });
    const ziel = frontLage(game, 'DE').find((z) => z.toCityId === 'paris');
    expect(ziel).toBeDefined();
    // Trotz leerer Stadt sind die Verteidiger der Schlacht sichtbar und das Verhältnis ist berechnet.
    expect(ziel?.gegnerStaerke).toBeGreaterThan(0);
    expect(ziel?.verhaeltnis).not.toBeNull();
  });

  it('lässt Verteidigung und Verhältnis weg, wenn ein Ziel keine Truppen hat, und zeigt es trotzdem an', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    game.cities.berlin.units = {infantry: 10};
    game.cities.paris.units = {};
    game.cities.lyon.units = {};
    const front = frontLage(game, 'DE');
    const paris = front.find((z) => z.toCityId === 'paris');
    expect(paris).toBeDefined();
    expect(paris?.gegnerStaerke).toBe(0);
    expect(paris?.verhaeltnis).toBeNull();
    expect(paris?.verhaeltnisText).toBe('—');
    // Ziele ohne Kampfkraft stehen am Ende.
    expect(front[front.length - 1].toCityId).toBe('paris');
  });
});

describe('Militär-Panel: Angreifen-Knopf nutzt dieselbe Aktion wie das Stadtpanel', () => {
  it('löst mit denselben Truppen denselben Angriffsbefehl aus', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    game.cities.berlin.units = {infantry: 12, tank: 2};
    const ziel = frontLage(game, 'DE').find((z) => z.toCityId === 'paris');
    expect(ziel).toBeDefined();
    if (!ziel) return;

    // Stadtpanel-Weg: Prüfung + truppenBefehl('attack', ...).
    const pruefung = truppenZielPruefen(game, 'DE', 'berlin', 'paris', {...game.cities.berlin.units});
    expect(pruefung).toMatchObject({ok: true, art: 'attack'});
    const panelBefehl = truppenBefehl('attack', 'berlin', 'paris', {...game.cities.berlin.units});
    const frontBefehl = truppenBefehl('attack', ziel.fromCityId, ziel.toCityId, ziel.angriffsTruppen);
    expect(frontBefehl).toEqual(panelBefehl);

    // Der Befehl aus der Front wird genauso ausgeführt.
    const result = applyCommand(game, 'p1', frontBefehl);
    expect(result.ok).toBe(true);
    expect(game.missions).toHaveLength(1);
    expect(game.missions[0]).toMatchObject({kind: 'attack', fromCityId: 'berlin', toCityId: 'paris'});
    expect(totalUnits(game.missions[0].units)).toBe(totalUnits(ziel.angriffsTruppen));
  });

  it('wählt nur Truppen, die das Ziel erreichen (z.B. kein Schlachtschiff auf Landweg)', () => {
    const game = createTestGame();
    kriegMit(game, 'PL');
    game.cities.berlin.units = {};
    game.cities.hamburg.units = {infantry: 5, battleship: 2};
    game.cities.hamburg.neighbors.push('warschau');
    game.cities.warschau.neighbors.push('hamburg');
    const truppen = angriffsTruppen(game, 'DE', 'hamburg', 'warschau');
    // Ohne Hafen in Warschau bleibt das Schlachtschiff zu Hause, Infanterie fährt.
    expect(truppen).toEqual({infantry: 5});
    const front = frontLage(game, 'DE');
    const ziel = front.find((z) => z.toCityId === 'warschau');
    expect(ziel?.angriffsTruppen).toEqual({infantry: 5});
  });

  it('formatVerhaeltnis schreibt deutsche Kommazahlen', () => {
    expect(formatVerhaeltnis(1.4)).toBe('1,4x');
    expect(formatVerhaeltnis(0.75)).toBe('0,8x');
    expect(formatVerhaeltnis(null)).toBe('—');
  });
});

describe('Stadt-Panel Laufmodus v4.2: Angreifen-Knopf (angriffAufStadt)', () => {
  it('liefert im Krieg beide Staerkten und dieselben Truppen wie die Militaer-Front', () => {
    const game = createTestGame();
    kriegMit(game, 'FR');
    game.cities.berlin.units = {infantry: 12, tank: 2};
    game.cities.paris.units = {infantry: 6};
    const ergebnis = angriffAufStadt(game, 'DE', 'paris');
    expect(ergebnis.ok).toBe(true);
    if (!ergebnis.ok) return;
    const a = ergebnis.angriff;
    const front = frontLage(game, 'DE').find((z) => z.toCityId === 'paris');
    expect(front).toBeDefined();
    // Gleiche Rechnung wie die Front: eigene Staerke, Staerke der Stadt, Verhaeltnis, Truppen.
    expect(a.fromCityId).toBe(front?.fromCityId);
    expect(a.fromCityId).toBe('berlin');
    expect(a.toCityId).toBe('paris');
    expect(a.meineStaerke).toBe(front?.meineStaerke);
    expect(a.meineStaerke).toBeGreaterThan(0);
    expect(a.gegnerStaerke).toBe(front?.gegnerStaerke);
    expect(a.gegnerStaerke).toBeGreaterThan(0);
    expect(a.verhaeltnisText).toBe(front?.verhaeltnisText);
    expect(a.verhaeltnisText).toMatch(/^\d+,\dx$/);
    expect(a.angriffsTruppen).toEqual(front?.angriffsTruppen);
    expect(a.ticks).toBeGreaterThanOrEqual(1);
    // Der Weg ist derselbe wie im Stadtpanel: Pruefung + truppenBefehl.
    const befehl = truppenBefehl('attack', a.fromCityId, a.toCityId, a.angriffsTruppen);
    expect(truppenZielPruefen(game, 'DE', a.fromCityId, a.toCityId, a.angriffsTruppen)).toMatchObject({ok: true, art: 'attack'});
    expect(applyCommand(game, 'p1', befehl).ok).toBe(true);
    expect(game.missions[0]).toMatchObject({kind: 'attack', fromCityId: 'berlin', toCityId: 'paris'});
  });

  it('ohne Krieg und ohne Truppen kommt ein kurzer Grund statt Staerkten', () => {
    const game = createTestGame();
    game.cities.berlin.units = {infantry: 12};
    game.cities.paris.units = {infantry: 6};
    const frieden = angriffAufStadt(game, 'DE', 'paris');
    expect(frieden.ok).toBe(false);
    if (!frieden.ok) expect(frieden.grund).toContain('Kein Krieg');
    kriegMit(game, 'FR');
    game.cities.berlin.units = {};
    const leer = angriffAufStadt(game, 'DE', 'paris');
    expect(leer.ok).toBe(false);
    if (!leer.ok) expect(leer.grund.length).toBeGreaterThan(5);
  });

  it('eigene, unbekannte und fremde Staedte ohne aktives Land ergeben einen Grund', () => {
    const game = createTestGame();
    expect(angriffAufStadt(game, 'DE', 'berlin').ok).toBe(false);
    expect(angriffAufStadt(game, 'DE', 'gibtesnicht').ok).toBe(false);
    kriegMit(game, 'FR');
    game.cities.berlin.units = {infantry: 12};
    game.nations.FR.active = false;
    const inaktiv = angriffAufStadt(game, 'DE', 'paris');
    expect(inaktiv.ok).toBe(false);
    if (!inaktiv.ok) expect(inaktiv.grund.length).toBeGreaterThan(5);
  });
});
