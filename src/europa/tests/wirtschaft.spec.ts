import {describe, expect, it} from 'vitest';
import {applyCommand, deserializeGame, serializeGame, stepTick} from '../core/state';
import {createTestGame, runTicks} from '../core/testFixture';
import {cityIncomeMitVertrauen, nationIncome} from '../core/economy';
import {vertrauenFaktor} from '../game/vertrauen';
import {buildGameSetup} from '../game/setup';
import {createGame} from '../core/state';
import {
  EROBERUNG_DAMPFUNG_TAGE,
  HANDELSROUTE_ERTRAG_JE_ENDPUNKT,
  HANDELSROUTE_KOSTEN,
  HAFEN_EINKOMMEN,
  MAX_HANDELSROUTEN,
  WIRTSCHAFTSBERICHT_TAGE,
  betriebeJeStadt,
  daempfungRestTage,
  ensureWirtschaft,
  findeRoutePfad,
  handelsrouteErtrag,
  handleRouteBauen,
  handleRouteEntfernen,
  hafenEinkommenFuerStadt,
  routeBauenGrund,
  routenAnzahl,
  sanitizeWirtschaft,
  stadtIstGedaempft,
  wirtschaftsberichtFaellig,
  type Handelsroute,
} from '../wirtschaft/wirtschaft';
import {wirtschaftLage} from '../wirtschaft/lage';

describe('Wirtschaft: Handelsrouten', () => {
  it('baut und entfernt eine Landweg-Route mit Geld und Ertrag pro Tag', () => {
    const game = createTestGame();
    const vorher = nationIncome(game, 'DE');
    game.nations.DE.money = 1000;

    const gebaut = handleRouteBauen(game, 'DE', 'berlin', 'hamburg');
    expect(gebaut.ok).toBe(true);
    expect(game.nations.DE.money).toBe(1000 - HANDELSROUTE_KOSTEN);
    expect(routenAnzahl(game, 'DE')).toBe(1);
    const route = game.wirtschaft!.routes[0];
    expect(handelsrouteErtrag(game, route)).toBe(2 * HANDELSROUTE_ERTRAG_JE_ENDPUNKT);
    // Route bringt 16 Geld pro Tag extra (2 Endpunkte je 8).
    expect(nationIncome(game, 'DE')).toBe(vorher + 2 * HANDELSROUTE_ERTRAG_JE_ENDPUNKT);
    expect(game.events.some((e) => e.type === 'economy' && e.text.includes('Handelsroute Berlin – Hamburg'))).toBe(true);

    // Geld kommt im Tick an
    const geldVorher = game.nations.DE.money;
    stepTick(game);
    expect(game.nations.DE.money).toBe(geldVorher + nationIncome(game, 'DE') - 0); // nationIncome konstant ohne KI-Krieg
    const entfernt = handleRouteEntfernen(game, 'DE', route.id);
    expect(entfernt.ok).toBe(true);
    expect(routenAnzahl(game, 'DE')).toBe(0);
    expect(nationIncome(game, 'DE')).toBe(vorher);
    // Zweites Entfernen schlaegt fehl
    expect(handleRouteEntfernen(game, 'DE', route.id).ok).toBe(false);
  });

  it('Landweg nur ueber eigene Staedte, Kueste nur mit Hafen an beiden Enden', () => {
    const game = createTestGame();
    game.nations.DE.money = 5000;

    // Berlin (DE) - Lyon (FR): fremde Stadt, kein Landweg
    expect(routeBauenGrund(game, 'DE', 'berlin', 'lyon')).toMatch(/gehören/);
    // Danzig gehoert Polen: erst erobern waere noetig
    expect(routeBauenGrund(game, 'DE', 'hamburg', 'danzig')).toMatch(/gehören/);

    // Lyon und Paris gehoeren jetzt Deutschland; Lyon hat keinen Hafen, Paris auch nicht.
    game.cities.paris.ownerId = 'DE';
    game.cities.lyon.ownerId = 'DE';
    game.cities.lyon.harbor = false;
    game.cities.paris.harbor = false;
    // Berlin-Paris-Lyon: Landweg ueber eigene Staedte (2 Schritte) ist erlaubt.
    expect(findeRoutePfad(game, 'DE', 'berlin', 'lyon')).toEqual(['berlin', 'paris', 'lyon']);
    expect(handleRouteBauen(game, 'DE', 'berlin', 'lyon').ok).toBe(true);

    // Kueste: zwei eigene Hafenstaedte ohne eigenen Landweg dazwischen (Danzig erobern).
    const coast = createTestGame();
    coast.nations.DE.money = 5000;
    coast.cities.danzig.ownerId = 'DE';
    // Danzig (Hafen) ist nur mit Warschau (Polen) verbunden, nicht ueber eigenes Land mit Hamburg.
    expect(findeRoutePfad(coast, 'DE', 'hamburg', 'danzig')).toEqual(['hamburg', 'danzig']);
    expect(routeBauenGrund(coast, 'DE', 'hamburg', 'danzig')).toBeNull();

    // Ohne Hafen an einem Ende und ohne eigenen Landweg: abgelehnt.
    coast.cities.danzig.harbor = false;
    expect(findeRoutePfad(coast, 'DE', 'hamburg', 'danzig')).toBeNull();
    expect(routeBauenGrund(coast, 'DE', 'hamburg', 'danzig')).toMatch(/Straße/);

    // Doppelte Route und gleiche Stadt: abgelehnt.
    const game2 = createTestGame();
    game2.nations.DE.money = 5000;
    expect(handleRouteBauen(game2, 'DE', 'berlin', 'berlin').ok).toBe(false);
    expect(handleRouteBauen(game2, 'DE', 'berlin', 'hamburg').ok).toBe(true);
    expect(routeBauenGrund(game2, 'DE', 'hamburg', 'berlin')).toMatch(/schon/);

    // Zu wenig Geld: abgelehnt, nichts gebaut.
    game2.nations.DE.money = HANDELSROUTE_KOSTEN - 1;
    const arm = createTestGame();
    arm.nations.DE.money = 10;
    expect(handleRouteBauen(arm, 'DE', 'berlin', 'hamburg').ok).toBe(false);
    expect(routenAnzahl(arm, 'DE')).toBe(0);
  });

  it('hoechstens 8 aktive Routen je Nation', () => {
    const game = createGame(buildGameSetup('DE'));
    game.nations.DE.money = 100000;
    const eigene = Object.values(game.cities).filter((c) => c.ownerId === 'DE');
    expect(eigene.length).toBeGreaterThanOrEqual(9);
    let gebaut = 0;
    for (let i = 0; i < eigene.length && gebaut < MAX_HANDELSROUTEN; i++) {
      for (let j = i + 1; j < eigene.length && gebaut < MAX_HANDELSROUTEN; j++) {
        if (findeRoutePfad(game, 'DE', eigene[i].id, eigene[j].id)) {
          expect(handleRouteBauen(game, 'DE', eigene[i].id, eigene[j].id).ok).toBe(true);
          gebaut += 1;
        }
      }
    }
    expect(routenAnzahl(game, 'DE')).toBe(MAX_HANDELSROUTEN);
    // Neunte Route: abgelehnt
    const offen: [string, string] | null = (() => {
      for (let i = 0; i < eigene.length; i++) {
        for (let j = i + 1; j < eigene.length; j++) {
          if (routeBauenGrund(game, 'DE', eigene[i].id, eigene[j].id)?.includes('Höchstens')) return [eigene[i].id, eigene[j].id];
        }
      }
      return null;
    })();
    expect(offen).not.toBeNull();
    expect(handleRouteBauen(game, 'DE', offen![0], offen![1]).ok).toBe(false);
    expect(routenAnzahl(game, 'DE')).toBe(MAX_HANDELSROUTEN);
  });

  it('Krieg oder feindliche Truppen auf dem Weg halbieren den Ertrag', () => {
    const game = createTestGame();
    game.nations.DE.money = 5000;
    expect(handleRouteBauen(game, 'DE', 'berlin', 'hamburg').ok).toBe(true);
    const route = game.wirtschaft!.routes[0];
    expect(handelsrouteErtrag(game, route)).toBe(16);
    const ohneKrieg = nationIncome(game, 'DE');

    // Krieg gegen Frankreich: Paris liegt an Berlin, also Krieg auf dem Weg.
    expect(applyCommand(game, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok).toBe(true);
    expect(handelsrouteErtrag(game, route)).toBe(8);
    expect(nationIncome(game, 'DE')).toBe(ohneKrieg - 8);

    // Feindliche Truppen unterwegs zur Route (Angriffsmarsch auf Berlin) halten den Ertrag halbiert.
    game.missions.push({
      id: 'mission-test',
      nationId: 'FR',
      kind: 'attack',
      fromCityId: 'paris',
      toCityId: 'hamburg',
      units: {infantry: 1},
      ticksLeft: 2,
      totalTicks: 2,
    });
    expect(handelsrouteErtrag(game, route)).toBe(8);

    // Frieden: Ertrag wieder voll.
    const relation = game.relations['DE|FR'];
    relation.status = 'peace';
    game.missions = [];
    expect(handelsrouteErtrag(game, route)).toBe(16);
  });
});

describe('Wirtschaft: Hafen und Anzeige', () => {
  it('Hafen bringt kleineres Extra-Einkommen, Betriebe und Laenderwerte sind da', () => {
    const game = createTestGame();
    expect(hafenEinkommenFuerStadt(game.cities.hamburg)).toBe(HAFEN_EINKOMMEN);
    expect(hafenEinkommenFuerStadt(game.cities.berlin)).toBe(0);
    expect(betriebeJeStadt(game.cities.berlin)).toBeGreaterThan(betriebeJeStadt(game.cities.lyon));
    const f = vertrauenFaktor(70);
    expect(nationIncome(game, 'DE')).toBe(15 + Math.floor(15 * f) + Math.floor((15 + HAFEN_EINKOMMEN) * f));

    const lage = wirtschaftLage(game, 'DE');
    expect(lage.hafenStaedte.map((s) => s.cityId)).toEqual(['hamburg']);
    // Hafenanteil mit Vertrauensfaktor (70) und normalen Steuern, wie im Stadtpanel.
    expect(lage.hafenGesamt).toBe(Math.floor(HAFEN_EINKOMMEN * f));
    const hamburg = lage.staedte.find((s) => s.cityId === 'hamburg')!;
    expect(hamburg.hafenEinkommenProTag).toBe(Math.floor(HAFEN_EINKOMMEN * f));
    expect(hamburg.einkommenProTag).toBe(cityIncomeMitVertrauen(game, game.cities.hamburg));
    expect(lage.staedte.find((s) => s.cityId === 'berlin')?.einkommenProTag).toBe(
      cityIncomeMitVertrauen(game, game.cities.berlin),
    );
    // Steuern wirken auch auf die Anzeige im Wirtschafts-Panel.
    game.cities.berlin.steuer = 'hoch';
    const mitSteuer = wirtschaftLage(game, 'DE').staedte.find((s) => s.cityId === 'berlin')!;
    expect(mitSteuer.einkommenProTag).toBe(cityIncomeMitVertrauen(game, game.cities.berlin));
    expect(mitSteuer.einkommenProTag).toBeGreaterThan(lage.staedte.find((s) => s.cityId === 'berlin')!.einkommenProTag);
    game.cities.berlin.steuer = 'normal';
    expect(lage.laender.length).toBe(3);
    const de = lage.laender.find((l) => l.nationId === 'DE')!;
    expect(de.isHuman).toBe(true);
    expect(de.population).toBeGreaterThan(0);
    expect(de.betriebe).toBeGreaterThan(0);
    expect(de.einkommenProTag).toBe(nationIncome(game, 'DE'));
    expect(lage.staedte.find((s) => s.cityId === 'berlin')?.betriebe).toBe(betriebeJeStadt(game.cities.berlin));
  });
});

describe('Wirtschaft: Eroberungs-Dämpfung', () => {
  it('eroberte Stadt zahlt 5 Tage halb, dann wieder voll, mit Hinweis in der Ereignisliste', () => {
    const game = createTestGame();
    game.nations.DE.money = 10000;
    game.nations.DE.politicalPower = 300;
    game.cities.berlin.units = {infantry: 30};
    game.cities.paris.units = {}; // Paris faellt beim Eintreffen sofort.
    expect(applyCommand(game, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok).toBe(true);
    expect(applyCommand(game, 'p1', {type: 'attackCity', fromCityId: 'berlin', toCityId: 'paris', units: {infantry: 1}}).ok).toBe(true);
    stepTick(game); // Ankunft und Eroberung in Tick 1
    expect(game.cities.paris.ownerId).toBe('DE');
    expect(stadtIstGedaempft(game, game.cities.paris)).toBe(true);
    expect(daempfungRestTage(game, game.cities.paris)).toBe(EROBERUNG_DAMPFUNG_TAGE);
    expect(game.events.some((e) => e.type === 'economy' && e.text.includes('Paris') && e.text.includes('halbes Einkommen'))).toBe(true);

    // Frankreichs restliche Stadt greift nicht an; Paris gut besetzen, damit der Test ruhig bleibt.
    game.relations['DE|FR'].status = 'peace';
    game.missions = [];
    game.battles = [];
    game.cities.paris.units = {infantry: 20};
    game.cities.lyon.units = {};

    // Einnahmen mit halbem Paris (Vertrauen nach Eroberung 40) plus Berlin und Hamburg.
    expect(game.cities.paris.vertrauen).toBe(40);
    const eigen = () => 15 + cityIncomeMitVertrauen(game, game.cities.berlin) + cityIncomeMitVertrauen(game, game.cities.hamburg);
    const erwartetHalb = eigen() + cityIncomeMitVertrauen(game, game.cities.paris);
    expect(nationIncome(game, 'DE')).toBe(erwartetHalb);
    // Fuenf weitere Tage lang bleibt es halb (Wert inkl. Vertrauensveraenderung).
    for (let tag = 0; tag < EROBERUNG_DAMPFUNG_TAGE; tag++) {
      stepTick(game);
      expect(stadtIstGedaempft(game, game.cities.paris)).toBe(true);
      expect(nationIncome(game, 'DE')).toBe(eigen() + cityIncomeMitVertrauen(game, game.cities.paris));
    }
    // Danach wieder voll.
    stepTick(game);
    expect(stadtIstGedaempft(game, game.cities.paris)).toBe(false);
    expect(nationIncome(game, 'DE')).toBe(eigen() + cityIncomeMitVertrauen(game, game.cities.paris));
  });
});

describe('Wirtschaft: Spielstand und Meldung', () => {
  it('speichert Routen und Haltezeiten und laedt sie wieder', () => {
    const game = createTestGame();
    game.nations.DE.money = 5000;
    expect(handleRouteBauen(game, 'DE', 'berlin', 'hamburg').ok).toBe(true);
    game.tick = 12;
    ensureWirtschaft(game).occupation.paris = {nationId: 'DE', capturedTick: 10};
    game.cities.paris.ownerId = 'DE';
    const geladen = deserializeGame(serializeGame(game));
    expect(geladen.wirtschaft?.routes).toHaveLength(1);
    expect(geladen.wirtschaft?.routes[0].fromCityId).toBe('berlin');
    expect(geladen.wirtschaft?.occupation.paris).toEqual({nationId: 'DE', capturedTick: 10});
    expect(stadtIstGedaempft(geladen, geladen.cities.paris)).toBe(true);
  });

  it('alte Spielstaende ohne Wirtschaftsfeld laden mit keiner Route und laufen weiter', () => {
    const game = createTestGame();
    const roh = JSON.parse(serializeGame(game));
    delete roh.wirtschaft;
    const alt = deserializeGame(JSON.stringify(roh));
    expect(alt.wirtschaft).toEqual({routes: [], occupation: {}});
    expect(alt.wirtschaft?.routes).toHaveLength(0);
    const vorher = nationIncome(alt, 'DE');
    stepTick(alt);
    expect(nationIncome(alt, 'DE')).toBe(vorher);
    expect(() => runTicks(alt, 2)).not.toThrow();
    // Kaputte Wirtschaftsdaten werden bereinigt.
    expect(sanitizeWirtschaft(null)).toEqual({routes: [], occupation: {}});
    expect(sanitizeWirtschaft({routes: 'kaputt', occupation: []})).toEqual({routes: [], occupation: {}});
    const route: Handelsroute = {id: 'r1', nationId: 'DE', fromCityId: 'berlin', toCityId: 'hamburg', builtTick: 3};
    expect(sanitizeWirtschaft({routes: [route, {id: 1}], occupation: {paris: {nationId: 'DE', capturedTick: 2}}}).routes).toHaveLength(1);
  });

  it('alle 25 Tage eine kurze Wirtschaftsmeldung mit Staerke und Verlusten', () => {
    const game = createTestGame();
    expect(WIRTSCHAFTSBERICHT_TAGE).toBe(25);
    expect(wirtschaftsberichtFaellig(game)).toBe(false);
    runTicks(game, 24);
    expect(game.events.some((e) => e.type === 'economy' && e.text.includes('Wirtschaftsbericht'))).toBe(false);
    stepTick(game); // Tag 25
    expect(wirtschaftsberichtFaellig(game)).toBe(true);
    const meldung = game.events.find((e) => e.type === 'economy' && e.text.includes('Wirtschaftsbericht Tag 25'));
    expect(meldung).toBeDefined();
    expect(meldung!.text).toContain('Deutschland');
    expect(meldung!.text).toContain('am stärksten in');
    expect(meldung!.text).toContain('Verluste');
    // Mit Dämpfung nennt der Bericht den Verlust.
    const game2 = createTestGame();
    game2.tick = 25;
    game2.cities.paris.ownerId = 'DE';
    ensureWirtschaft(game2).occupation.paris = {nationId: 'DE', capturedTick: 23};
    wirtschaftsbericht(game2);
    const text = game2.events[game2.events.length - 1].text;
    expect(text).toContain('Wirtschaftsbericht Tag 25');
    expect(text).toContain('Paris');
    expect(text).toContain('Eroberung');
  });
});

// Import am Ende genutzt, damit die Liste oben uebersichtlich bleibt.
import {wirtschaftsbericht} from '../wirtschaft/wirtschaft';
