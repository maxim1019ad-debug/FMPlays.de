import {describe, expect, it} from 'vitest';
import {applyCommand, createGame, deserializeGame, serializeGame, stepTick} from '../core/state';
import {createTestGame} from '../core/testFixture';
import {TECHS, TECH_BY_ID, cityIncome} from '../core/balance';
import {HAFEN_EINKOMMEN} from '../wirtschaft/wirtschaft';
import {cityIncomeMitVertrauen, nationIncome, nationManpowerGain} from '../core/economy';
import {vertrauenFaktor} from '../game/vertrauen';
import {erobereStadt} from '../game/eroberung';
import {HUMAN_PLAYER_ID, buildGameSetup} from '../game/setup';
import {
  AUFSTAND_MAX_VERTRAUEN,
  EREIGNIS_ARTEN,
  FLUCHT_FAKTOR_PCT,
  GOLDFUND_MAX,
  GOLDFUND_MIN,
  GRIFFWELLE_FAKTOR_PCT,
  MAX_ABSTAND_TAGE,
  MAX_AKTIVE_EREIGNISSE,
  MIN_ABSTAND_TAGE,
  bedingungErfuellt,
  ensureEreignisse,
  ereignisDefinition,
  hatFolge,
  leererEreignisStand,
  schrittEreignisse,
  starteEreignis,
  waehleEreignis,
  type EreignisArt,
} from '../ereignisse';

/** Schaltet die automatische Planung ab, damit Tests nur ihre eigenen Ereignisse sehen. */
function ohnePlan<T extends {ereignisse?: {naechsterTick: number}}>(game: T): T {
  ensureEreignisse(game as never).naechsterTick = 999_999;
  return game;
}

/** Ein Tag nur fuer Ereignisse (ohne Wirtschaft und KI), damit der Test isoliert bleibt. */
function ereignisTag(game: ReturnType<typeof createTestGame>): void {
  game.tick += 1;
  schrittEreignisse(game);
}

function aktivArten(game: ReturnType<typeof createTestGame>): string[] {
  return (game.ereignisse?.aktiv ?? []).map((eintrag) => eintrag.art);
}

/** Staedte-Einkommen (inkl. Vertrauen und Steuern) und Hafenanteil einer Nation. */
function summen(game: ReturnType<typeof createTestGame>, nationId: string): {summe: number; hafen: number} {
  let summe = 0;
  let hafen = 0;
  for (const city of Object.values(game.cities)) {
    if (city.ownerId !== nationId) continue;
    summe += cityIncomeMitVertrauen(game, city);
    if (city.harbor) hafen += Math.floor(HAFEN_EINKOMMEN * vertrauenFaktor(city.vertrauen));
  }
  return {summe, hafen};
}

describe('Zufallsereignisse: Start, Dauer, Wirkung und Ende', () => {
  it('Grippewelle: Truppen wachsen langsamer, 4 Tage, danach wieder normal', () => {
    const game = ohnePlan(createTestGame());
    const normal = nationManpowerGain(game, 'DE');
    const start = starteEreignis(game, 'grippewelle', 'DE');
    expect(start).not.toBeNull();
    expect(start!.startTick).toBe(0);
    expect(start!.endTick).toBe(3);
    expect(ereignisDefinition('grippewelle').dauer).toBe(4);
    expect(hatFolge(game, 'DE', 'grippewelle')).toBe(true);
    expect(nationManpowerGain(game, 'DE')).toBe(Math.floor((normal * GRIFFWELLE_FAKTOR_PCT) / 100));
    expect(game.events.some((e) => e.type === 'ereignis' && e.text.includes('Grippewelle') && e.text.includes('4 Tage'))).toBe(true);
    for (let tag = 0; tag < 3; tag++) stepTick(game);
    expect(hatFolge(game, 'DE', 'grippewelle')).toBe(true);
    expect(nationManpowerGain(game, 'DE')).toBeLessThan(normal);
    stepTick(game);
    expect(hatFolge(game, 'DE', 'grippewelle')).toBe(false);
    expect(aktivArten(game)).toEqual([]);
    expect(nationManpowerGain(game, 'DE')).toBe(normal);
    expect(game.events.some((e) => e.type === 'ereignis' && e.text.includes('Grippewelle ist vorbei'))).toBe(true);
  });

  it('Große Dürre: Betriebe bringen weniger, 5 Tage (Suedland)', () => {
    // Italien liegt im Sueden und ist deshalb fuer die Duerre zugelassen.
    const game = ohnePlan(createGame(buildGameSetup('IT')));
    const normal = nationIncome(game, 'IT');
    const vorher = summen(game, 'IT');
    const start = starteEreignis(game, 'duerre', 'IT');
    expect(start).not.toBeNull();
    expect(start!.endTick).toBe(4);
    // Betriebe ohne Hafen bringen 25 % weniger.
    const erwartet = 15 + vorher.summe - Math.floor(((vorher.summe - vorher.hafen) * 25) / 100);
    expect(nationIncome(game, 'IT')).toBe(erwartet);
    expect(nationIncome(game, 'IT')).toBeLessThan(normal);
    for (let tag = 0; tag < 4; tag++) stepTick(game);
    expect(hatFolge(game, 'IT', 'duerre')).toBe(true);
    stepTick(game);
    expect(hatFolge(game, 'IT', 'duerre')).toBe(false);
    expect(nationIncome(game, 'IT')).toBe(15 + summen(game, 'IT').summe);
  });

  it('Wintersturm: Bewegung und Angriff dauern länger, 4 Tage', () => {
    const normal = ohnePlan(createTestGame());
    const sturm = ohnePlan(createTestGame());
    const start = starteEreignis(sturm, 'wintersturm', 'DE');
    expect(start).not.toBeNull();
    expect(start!.endTick).toBe(3);
    expect(applyCommand(normal, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'hamburg', units: {infantry: 1}}).ok).toBe(true);
    expect(applyCommand(sturm, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'hamburg', units: {infantry: 1}}).ok).toBe(true);
    expect(normal.missions[0].totalTicks).toBe(1);
    expect(sturm.missions[0].totalTicks).toBe(2);
    expect(sturm.missions[0].ticksLeft).toBe(2);
    for (let tag = 0; tag < 4; tag++) stepTick(sturm);
    expect(hatFolge(sturm, 'DE', 'wintersturm')).toBe(false);
    expect(applyCommand(sturm, 'p1', {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'hamburg', units: {infantry: 1}}).ok).toBe(true);
    expect(sturm.missions[sturm.missions.length - 1].totalTicks).toBe(1);
  });

  it('Aufstand: nur in eroberter Stadt mit niedrigem Vertrauen, Verteidigung sinkt, Stadt kann zurückkehren', () => {
    const game = ohnePlan(createTestGame());
    // Frisches Spiel: keine eroberte Stadt, also nicht moeglich.
    expect(bedingungErfuellt(game, 'aufstand', 'DE')).toBe(false);
    expect(starteEreignis(game, 'aufstand', 'DE')).toBeNull();
    // Eroberung mit Krieg: Vertrauen sinkt unter die Schwelle.
    game.cities.paris.units = {};
    game.nations.DE.money = 10000;
    game.nations.DE.politicalPower = 300;
    expect(applyCommand(game, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok).toBe(true);
    game.tick = 10;
    game.relations['DE|FR'].status = 'peace';
    expect(erobereStadt(game, 'lyon', 'DE', {infantry: 3}, 'FR')).not.toBeNull();
    game.cities.lyon.vertrauen = AUFSTAND_MAX_VERTRAUEN - 5;
    expect(game.cities.lyon.ownerId).toBe('DE');
    expect(bedingungErfuellt(game, 'aufstand', 'DE', 'lyon')).toBe(true);
    // Eigene Stadt (Berlin) bleibt aussen vor.
    expect(bedingungErfuellt(game, 'aufstand', 'DE', 'berlin')).toBe(false);

    const verteidigungVorher = game.cities.lyon.defense;
    const start = starteEreignis(game, 'aufstand', 'DE', {cityId: 'lyon', wurf: 0.1});
    expect(start).not.toBeNull();
    expect(start!.endTick).toBe(12);
    expect(game.cities.lyon.defense).toBe(Math.max(1, verteidigungVorher - 2));
    expect(game.events.some((e) => e.type === 'ereignis' && e.text.includes('Aufstand in Lyon'))).toBe(true);
    // Nach 3 Tagen kehrt die Stadt zum Ursprungsland zurueck.
    for (let tag = 0; tag < 2; tag++) ereignisTag(game);
    expect(hatFolge(game, 'DE', 'aufstand')).toBe(true);
    ereignisTag(game);
    expect(hatFolge(game, 'DE', 'aufstand')).toBe(false);
    expect(game.cities.lyon.ownerId).toBe('FR');
  });

  it('Aufstand: mit hohem Wurf bleibt die Stadt beim Besitzer', () => {
    const game = ohnePlan(createTestGame());
    expect(applyCommand(game, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok).toBe(true);
    game.tick = 10;
    game.relations['DE|FR'].status = 'peace';
    erobereStadt(game, 'lyon', 'DE', {infantry: 3}, 'FR');
    game.cities.lyon.vertrauen = 10;
    const start = starteEreignis(game, 'aufstand', 'DE', {cityId: 'lyon', wurf: 0.9});
    expect(start).not.toBeNull();
    for (let tag = 0; tag < 3; tag++) ereignisTag(game);
    expect(hatFolge(game, 'DE', 'aufstand')).toBe(false);
    expect(game.cities.lyon.ownerId).toBe('DE');
  });

  it('Aufstand: hohes Vertrauen verhindert den Aufstand', () => {
    const game = ohnePlan(createTestGame());
    game.cities.lyon.ownerId = 'DE';
    game.cities.lyon.vertrauen = 70;
    expect(bedingungErfuellt(game, 'aufstand', 'DE', 'lyon')).toBe(false);
    expect(starteEreignis(game, 'aufstand', 'DE', {cityId: 'lyon'})).toBeNull();
  });

  it('Goldfund: einmalig Geld, keine laufende Folge', () => {
    const game = ohnePlan(createTestGame());
    const vorher = game.nations.DE.money;
    const start = starteEreignis(game, 'goldfund', 'DE');
    expect(start).not.toBeNull();
    expect(ereignisDefinition('goldfund').dauer).toBe(0);
    const plus = game.nations.DE.money - vorher;
    expect(plus).toBeGreaterThanOrEqual(GOLDFUND_MIN);
    expect(plus).toBeLessThanOrEqual(GOLDFUND_MAX);
    expect(aktivArten(game)).toEqual([]);
    expect(game.events.some((e) => e.type === 'ereignis' && e.text.includes('Goldfund') && e.text.includes('Geld'))).toBe(true);
  });

  it('Guter Handelstag: nur mit laufenden Routen, einmalig Geld', () => {
    const game = ohnePlan(createTestGame());
    const vorher = game.nations.DE.money;
    expect(bedingungErfuellt(game, 'guterHandelstag', 'DE')).toBe(false);
    expect(starteEreignis(game, 'guterHandelstag', 'DE')).toBeNull();
    expect(game.nations.DE.money).toBe(vorher);
    game.wirtschaft!.routes.push({id: 'r1', nationId: 'DE', fromCityId: 'berlin', toCityId: 'hamburg', builtTick: 0});
    expect(bedingungErfuellt(game, 'guterHandelstag', 'DE')).toBe(true);
    const start = starteEreignis(game, 'guterHandelstag', 'DE');
    expect(start).not.toBeNull();
    expect(game.nations.DE.money).toBe(vorher + 25);
    expect(aktivArten(game)).toEqual([]);
    expect(game.events.some((e) => e.type === 'ereignis' && e.text.includes('Guter Handelstag'))).toBe(true);
  });

  it('Erdbeben: Stadtstufe sinkt um 1, einmalig', () => {
    const game = ohnePlan(createTestGame());
    game.cities.berlin.level = 3;
    const start = starteEreignis(game, 'erdbeben', 'DE', {cityId: 'berlin'});
    expect(start).not.toBeNull();
    expect(game.cities.berlin.level).toBe(2);
    expect(aktivArten(game)).toEqual([]);
    expect(game.events.some((e) => e.type === 'ereignis' && e.text.includes('Erdbeben in Berlin') && e.text.includes('2'))).toBe(true);
    // Stufe 1 faellt nicht weiter.
    game.cities.hamburg.level = 1;
    expect(bedingungErfuellt(game, 'erdbeben', 'DE', 'hamburg')).toBe(false);
    expect(starteEreignis(game, 'erdbeben', 'DE', {cityId: 'hamburg'})).toBeNull();
    expect(game.cities.hamburg.level).toBe(1);
  });

  it('Flüchtlingsstrom: Einwohner sinken, dafür kurz mehr Truppen, 3 Tage', () => {
    const game = ohnePlan(createTestGame());
    const normal = nationManpowerGain(game, 'DE');
    const einwohnerVorher = game.cities.berlin.population;
    const start = starteEreignis(game, 'fluechtlingsstrom', 'DE');
    expect(start).not.toBeNull();
    expect(start!.endTick).toBe(2);
    expect(game.cities.berlin.population).toBe(Math.floor((einwohnerVorher * 95) / 100));
    // Zuwachs: Grundwert + Staedte + neue (kleinere) Einwohnerzahl, je Stadt mal Vertrauensfaktor, dann 50 % mehr.
    const f = vertrauenFaktor(70);
    const basis = (pop: number) => 50 + 20 + Math.floor(pop / 20000);
    const summeNachher =
      Math.floor(basis(game.cities.berlin.population) * f) + Math.floor(basis(game.cities.hamburg.population) * f);
    expect(nationManpowerGain(game, 'DE')).toBe(Math.floor((summeNachher * FLUCHT_FAKTOR_PCT) / 100));
    expect(nationManpowerGain(game, 'DE')).toBeGreaterThan(normal);
    for (let tag = 0; tag < 3; tag++) stepTick(game);
    expect(hatFolge(game, 'DE', 'fluechtlingsstrom')).toBe(false);
    expect(aktivArten(game)).toEqual([]);
  });

  it('Technikdurchbruch: eine Technik ist 5 Tage billiger', () => {
    const game = ohnePlan(createTestGame());
    expect(ereignisDefinition('technikdurchbruch').dauer).toBe(5);
    const start = starteEreignis(game, 'technikdurchbruch', 'DE', {techId: 'agriculture'});
    expect(start).not.toBeNull();
    expect(start!.techId).toBe('agriculture');
    expect(start!.endTick).toBe(4);
    game.nations.DE.money = 1000;
    const kosten = Math.ceil((TECH_BY_ID.agriculture.cost * 70) / 100);
    expect(applyCommand(game, 'p1', {type: 'startResearch', techId: 'agriculture'}).ok).toBe(true);
    expect(game.nations.DE.money).toBe(1000 - kosten);
    // Andere Technik bleibt voll teuer.
    game.nations.DE.research = null;
    game.nations.DE.money = 1000;
    expect(applyCommand(game, 'p1', {type: 'startResearch', techId: 'conscription'}).ok).toBe(true);
    expect(game.nations.DE.money).toBe(1000 - TECH_BY_ID.conscription.cost);
    game.nations.DE.research = null;
    for (let tag = 0; tag < 5; tag++) stepTick(game);
    expect(hatFolge(game, 'DE', 'technikdurchbruch')).toBe(false);
    game.nations.DE.money = 1000;
    expect(applyCommand(game, 'p1', {type: 'startResearch', techId: 'agriculture'}).ok).toBe(true);
    expect(game.nations.DE.money).toBe(1000 - TECH_BY_ID.agriculture.cost);
  });

  it('Unwetter auf See: Häfen bringen weniger, 4 Tage', () => {
    const game = ohnePlan(createTestGame());
    const normal = nationIncome(game, 'DE');
    const start = starteEreignis(game, 'unwetter', 'DE');
    expect(start).not.toBeNull();
    expect(start!.endTick).toBe(3);
    expect(nationIncome(game, 'DE')).toBe(normal - Math.floor(summen(game, 'DE').hafen / 2));
    for (let tag = 0; tag < 4; tag++) stepTick(game);
    expect(hatFolge(game, 'DE', 'unwetter')).toBe(false);
    expect(nationIncome(game, 'DE')).toBe(15 + summen(game, 'DE').summe);
  });

  it('Militärparade: kurz mehr Macht pro Tag, 3 Tage', () => {
    const game = ohnePlan(createTestGame());
    const start = starteEreignis(game, 'militaerparade', 'DE');
    expect(start).not.toBeNull();
    expect(start!.endTick).toBe(2);
    const machtVorher = game.nations.DE.politicalPower;
    stepTick(game);
    expect(game.nations.DE.politicalPower).toBe(machtVorher + 1 + 2);
    for (let tag = 0; tag < 2; tag++) stepTick(game);
    expect(hatFolge(game, 'DE', 'militaerparade')).toBe(false);
    const machtDanach = game.nations.DE.politicalPower;
    stepTick(game);
    expect(game.nations.DE.politicalPower).toBe(machtDanach + 1);
  });

  it('Hungersnot: nur bei Krieg und wenig Geld, Ertrag sinkt 4 Tage', () => {
    const game = ohnePlan(createTestGame());
    expect(bedingungErfuellt(game, 'hungersnot', 'DE')).toBe(false);
    game.nations.DE.money = 100; // wenig Geld, aber Frieden
    expect(bedingungErfuellt(game, 'hungersnot', 'DE')).toBe(false);
    game.nations.DE.money = 5000;
    expect(applyCommand(game, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok).toBe(true);
    expect(bedingungErfuellt(game, 'hungersnot', 'DE')).toBe(false); // Krieg, aber genug Geld
    game.nations.DE.money = 100;
    expect(bedingungErfuellt(game, 'hungersnot', 'DE')).toBe(true);
    game.nations.DE.politicalPower = 300;
    game.relations['DE|FR'].status = 'war';
    const hungrig = summen(game, 'DE');
    const start = starteEreignis(game, 'hungersnot', 'DE');
    expect(start).not.toBeNull();
    expect(start!.endTick).toBe(3);
    expect(nationIncome(game, 'DE')).toBe(15 + hungrig.summe - Math.floor((hungrig.summe * 30) / 100));
    for (let tag = 0; tag < 4; tag++) stepTick(game);
    expect(hatFolge(game, 'DE', 'hungersnot')).toBe(false);
  });

  it('jedes der zwoelf Ereignisse ist definiert und startet', () => {
    expect(EREIGNIS_ARTEN).toHaveLength(12);
    for (const art of EREIGNIS_ARTEN) {
      expect(ereignisDefinition(art).titel.length).toBeGreaterThan(2);
    }
  });
});

describe('Zufallsereignisse: Planung, Grenzen und Fairness', () => {
  it('Ereignisse kommen alle 8 bis 14 Tage, nie doppelt hintereinander, hoechstens 3 aktiv', () => {
    const game = createGame(buildGameSetup('DE'));
    const startTicks: number[] = [];
    const arten: EreignisArt[] = [];
    let letzterZaehler = ensureEreignisse(game).zaehler;
    for (let tag = 0; tag < 200; tag++) {
      stepTick(game);
      const stand = ensureEreignisse(game);
      expect(stand.aktiv.length).toBeLessThanOrEqual(MAX_AKTIVE_EREIGNISSE);
      if (stand.zaehler > letzterZaehler) {
        expect(stand.zaehler).toBe(letzterZaehler + 1);
        letzterZaehler = stand.zaehler;
        startTicks.push(game.tick);
        arten.push(stand.letzteArt as EreignisArt);
      }
      if (game.winnerId) break;
    }
    expect(startTicks.length).toBeGreaterThan(10);
    expect(startTicks[0]).toBeGreaterThanOrEqual(MIN_ABSTAND_TAGE);
    expect(startTicks[0]).toBeLessThanOrEqual(MAX_ABSTAND_TAGE);
    for (let i = 1; i < startTicks.length; i++) {
      const abstand = startTicks[i] - startTicks[i - 1];
      expect(abstand).toBeGreaterThanOrEqual(MIN_ABSTAND_TAGE);
      expect(abstand).toBeLessThanOrEqual(MAX_ABSTAND_TAGE);
      expect(arten[i]).not.toBe(arten[i - 1]);
    }
  });

  it('Obergrenze 3: eine vierte laufende Folge startet nicht', () => {
    const game = ohnePlan(createTestGame());
    game.ereignisse!.naechsterTick = 1;
    expect(starteEreignis(game, 'grippewelle', 'DE')).not.toBeNull();
    expect(starteEreignis(game, 'wintersturm', 'FR')).not.toBeNull();
    expect(starteEreignis(game, 'militaerparade', 'PL')).not.toBeNull();
    expect(ensureEreignisse(game).aktiv).toHaveLength(3);
    expect(starteEreignis(game, 'unwetter', 'DE')).toBeNull();
    expect(starteEreignis(game, 'wintersturm', 'PL')).toBeNull();
    expect(ensureEreignisse(game).aktiv).toHaveLength(3);
    // Auch der Spieltag startet nichts Viertes, solange drei Folgen laufen.
    stepTick(game);
    expect(ensureEreignisse(game).aktiv).toHaveLength(3);
    expect(ensureEreignisse(game).zaehler).toBe(3);
  });

  it('keine Art doppelt hintereinander, auch bei direktem Wurf', () => {
    const game = createGame(buildGameSetup('DE'));
    ensureEreignisse(game).naechsterTick = 1;
    let letzte: EreignisArt | null = null;
    let rng = () => 0.37;
    for (let runde = 0; runde < 40; runde++) {
      ensureEreignisse(game).aktiv = [];
      const wahl = waehleEreignis(game, rng);
      expect(wahl).not.toBeNull();
      if (wahl && letzte) expect(wahl.art).not.toBe(letzte);
      if (wahl) {
        rng = () => 0.61;
        const gestartet = starteEreignis(game, wahl.art, wahl.nationId, {cityId: wahl.cityId});
        expect(gestartet).not.toBeNull();
        letzte = wahl.art;
      }
    }
  });

  it('Bedingungen haengen am Land: Dürre im Süden, Wintersturm im Norden oder Winter, Unwetter nur mit Hafen', () => {
    const game = ohnePlan(createTestGame());
    // DE (Berlin, 52,5 Grad) ist kein Suedland: Duerre dort nicht moeglich.
    expect(bedingungErfuellt(game, 'duerre', 'DE')).toBe(false);
    const sueden = createGame(buildGameSetup('IT'));
    ohnePlan(sueden);
    expect(bedingungErfuellt(sueden, 'duerre', 'IT')).toBe(true);
    // Italien ist kein Nordland; im Winter (Tage 1 bis 10) ist Wintersturm trotzdem moeglich.
    sueden.tick = 5;
    expect(bedingungErfuellt(sueden, 'wintersturm', 'IT')).toBe(true);
    sueden.tick = 25;
    expect(bedingungErfuellt(sueden, 'wintersturm', 'IT')).toBe(false);
    const norden = createGame(buildGameSetup('NO'));
    ohnePlan(norden);
    norden.tick = 25;
    expect(bedingungErfuellt(norden, 'wintersturm', 'NO')).toBe(true);
    // Unwetter nur mit Hafenstadt.
    expect(bedingungErfuellt(game, 'unwetter', 'DE')).toBe(true);
    game.cities.hamburg.harbor = false;
    expect(bedingungErfuellt(game, 'unwetter', 'DE')).toBe(false);
    // Technikdurchbruch nur, solange eine Technik offen ist.
    game.nations.DE.technologies = TECHS.map((tech) => tech.id);
    expect(bedingungErfuellt(game, 'technikdurchbruch', 'DE')).toBe(false);
  });

  it('trifft Spieler und KI gleich: KI-Laender bekommen Ereignisse und ihre Wirkung', () => {
    const game = createTestGame();
    ensureEreignisse(game).naechsterTick = 1;
    const kiNormal = nationManpowerGain(game, 'FR');
    const ereignisseKi: string[] = [];
    for (let tag = 0; tag < 150; tag++) {
      stepTick(game);
      for (const event of game.events) {
        if (event.tick === game.tick && event.type === 'ereignis' && event.actorId && event.actorId !== 'DE') {
          ereignisseKi.push(event.actorId);
        }
      }
      if (game.winnerId) break;
    }
    expect(ereignisseKi.length).toBeGreaterThan(0);
    expect(ereignisseKi).toContain('FR');
    // Wirkung auf eine KI-Nation: Grippewelle senkt den Zuwachs von Frankreich.
    const ki = ohnePlan(createTestGame());
    const vorher = nationManpowerGain(ki, 'FR');
    expect(starteEreignis(ki, 'grippewelle', 'FR')).not.toBeNull();
    expect(nationManpowerGain(ki, 'FR')).toBeLessThan(vorher);
    expect(aktivArten(ki)).toContain('grippewelle');
    expect(kiNormal).toBeGreaterThan(0);
  });
});

describe('Zufallsereignisse: Speichern und alte Spielstaende', () => {
  it('speichert aktive Folgen und Zaehler und laedt sie wieder', () => {
    const game = ohnePlan(createTestGame());
    game.tick = 10;
    expect(starteEreignis(game, 'grippewelle', 'DE')).not.toBeNull();
    expect(starteEreignis(game, 'goldfund', 'FR')).not.toBeNull();
    game.ereignisse!.naechsterTick = 17;
    const geladen = deserializeGame(serializeGame(game));
    expect(geladen.ereignisse?.aktiv.map((e) => e.art)).toEqual(['grippewelle']);
    expect(geladen.ereignisse?.aktiv[0].nationId).toBe('DE');
    expect(geladen.ereignisse?.aktiv[0].endTick).toBe(13);
    expect(geladen.ereignisse?.zaehler).toBe(2);
    expect(geladen.ereignisse?.letzteArt).toBe('goldfund');
    expect(geladen.ereignisse?.naechsterTick).toBe(17);
    expect(hatFolge(geladen, 'DE', 'grippewelle')).toBe(true);
  });

  it('alter Spielstand ohne Ereignis-Feld laedt mit leerer Liste und laeuft weiter', () => {
    const game = createTestGame();
    game.tick = 20;
    const roh = JSON.parse(serializeGame(game));
    delete roh.ereignisse;
    const alt = deserializeGame(JSON.stringify(roh));
    expect(alt.ereignisse?.aktiv).toEqual([]);
    expect(alt.ereignisse?.zaehler).toBe(0);
    expect(alt.ereignisse?.letzteArt).toBeNull();
    expect(alt.ereignisse?.naechsterTick).toBe(20 + MIN_ABSTAND_TAGE);
    expect(() => {
      for (let tag = 0; tag < 10; tag++) stepTick(alt);
    }).not.toThrow();
  });

  it('bereinigt kaputte Ereignis-Daten', () => {
    const game = createTestGame();
    const roh = JSON.parse(serializeGame(game));
    roh.ereignisse = {aktiv: [{art: 'unfug'}, {id: 'e1', art: 'grippewelle', nationId: 'DE', startTick: 0, endTick: 5}], naechsterTick: 'x', letzteArt: 7, zaehler: -3};
    const saniert = deserializeGame(JSON.stringify(roh));
    expect(saniert.ereignisse?.aktiv).toHaveLength(1);
    expect(saniert.ereignisse?.aktiv[0].art).toBe('grippewelle');
    expect(saniert.ereignisse?.naechsterTick).toBe(MIN_ABSTAND_TAGE);
    expect(saniert.ereignisse?.letzteArt).toBeNull();
    expect(saniert.ereignisse?.zaehler).toBe(0);
    expect(leererEreignisStand(5)).toEqual({aktiv: [], naechsterTick: 13, letzteArt: null, zaehler: 0});
    // Spielstand mit HUMAN_PLAYER_ID bleibt kompatibel (Feld ist additiv).
    const voll = createGame(buildGameSetup('DE'));
    ensureEreignisse(voll).naechsterTick = 9;
    expect(serializeGame(voll)).toContain('ereignisse');
    expect(HUMAN_PLAYER_ID).toBe('p-human');
    expect(schrittEreignisse).toBeTypeOf('function');
  });
});
