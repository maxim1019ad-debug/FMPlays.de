import {describe, expect, it} from 'vitest';
import {createGame, stepTick} from '../core/state';
import {pushEvent} from '../core/types';
import type {GameEvent, GameState} from '../core/types';
import {buildGameSetup} from '../game/setup';
import {
  MELDUNGEN_KOMBI_FENSTER,
  MELDUNGEN_VERLAUF_ANZAHL,
  NUR_WICHTIG_SPEICHER,
  erstelleVerlauf,
  hatTruppen,
  keineTruppenMeldungNoetig,
  ladeNurWichtigeMeldungen,
  meldungsStufe,
  ohneTruppenText,
  speichereNurWichtigeMeldungen,
  verlaufTagText,
  wichtigeMeldungAktuell,
} from '../game/meldungen';
import type {StorageLike} from '../game/storage';

class FakeStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

function ev(tick: number, type: GameEvent['type'], text: string, extra: Partial<GameEvent> = {}): GameEvent {
  return {tick, type, text, ...extra};
}

const HALT = 'Deutschland hält Berlin (Verluste: 2 zu 5 Einheiten in dieser Runde).';
const HALT2 = 'Deutschland hält Hamburg (Verluste: 1 zu 4 Einheiten in dieser Runde).';
const HALT3 = 'Deutschland hält Köln (Verluste: 0 zu 3 Einheiten in dieser Runde).';

describe('Meldungen einstufen: wichtig, routine, normal', () => {
  it('wichtig: Angriff auf eigene Stadt, Stadt verloren/erobert, Forschung fertig, keine Truppen mehr', () => {
    // Angriff auf eigene Stadt (Schlacht beginnt gegen uns).
    expect(meldungsStufe(ev(1, 'combat', 'Polen beginnt die Schlacht um Berlin gegen Deutschland (5 Infanterie gegen 3 Infanterie).', {actorId: 'PL', targetId: 'DE'}), 'DE')).toBe('wichtig');
    // Eigene Stadt gehalten.
    expect(meldungsStufe(ev(1, 'combat', HALT, {actorId: 'PL', targetId: 'DE'}), 'DE')).toBe('wichtig');
    // Stadt erobert und Stadt verloren.
    expect(meldungsStufe(ev(1, 'capture', 'Deutschland erobert Paris von Frankreich.', {actorId: 'DE', targetId: 'FR'}), 'DE')).toBe('wichtig');
    expect(meldungsStufe(ev(1, 'capture', 'Polen erobert Berlin von Deutschland.', {actorId: 'PL', targetId: 'DE'}), 'DE')).toBe('wichtig');
    // Forschung fertig.
    expect(meldungsStufe(ev(1, 'research', 'Deutschland hat landwirtschaft erforscht.', {actorId: 'DE'}), 'DE')).toBe('wichtig');
    // Keine Truppen mehr.
    expect(meldungsStufe(ev(1, 'info', ohneTruppenText('Deutschland'), {actorId: 'DE'}), 'DE')).toBe('wichtig');
    // Krieg an uns, Annexion, Sieg, eigenes Zufallsereignis.
    expect(meldungsStufe(ev(1, 'war', 'Polen erklärt Deutschland den Krieg.', {actorId: 'PL', targetId: 'DE'}), 'DE')).toBe('wichtig');
    expect(meldungsStufe(ev(1, 'annex', 'Polen annektiert Deutschland.', {actorId: 'PL', targetId: 'DE'}), 'DE')).toBe('wichtig');
    expect(meldungsStufe(ev(1, 'victory', 'Deutschland beherrscht Europa und gewinnt das Spiel.', {actorId: 'DE'}), 'DE')).toBe('wichtig');
    expect(meldungsStufe(ev(1, 'ereignis', 'Grippewelle in Deutschland.', {actorId: 'DE'}), 'DE')).toBe('wichtig');
  });

  it('routine: Truppen angekommen, Marsch gestartet; normal: alles ohne Beteiligung und Zwischenmeldungen', () => {
    expect(meldungsStufe(ev(1, 'movement', '3 Infanterie aus Deutschland erreichen Athen.', {actorId: 'DE'}), 'DE')).toBe('routine');
    expect(meldungsStufe(ev(1, 'movement', 'Deutschland verlegt 2 Infanterie von Berlin nach Hamburg.', {actorId: 'DE'}), 'DE')).toBe('routine');
    expect(meldungsStufe(ev(1, 'movement', 'Deutschland greift Warschau (Polen) mit 4 Infanterie an.', {actorId: 'DE', targetId: 'PL'}), 'DE')).toBe('routine');
    expect(meldungsStufe(ev(1, 'build', 'Deutschland stellt 1 Infanterie in Berlin fertig.', {actorId: 'DE'}), 'DE')).toBe('routine');
    expect(meldungsStufe(ev(1, 'build', 'Deutschland: 1 Panzer erreicht Berlin.', {actorId: 'DE'}), 'DE')).toBe('routine');
    // Schlachtrunden, Belagerung, fremde Ereignisse: normal (nur Verlauf).
    expect(meldungsStufe(ev(1, 'combat', 'Schlacht um Berlin, Runde 1: Polen verliert 1 Infanterie, Deutschland verliert 1 Infanterie.', {actorId: 'PL', targetId: 'DE'}), 'DE')).toBe('normal');
    // Feind rückt auf eigene Stadt an: wichtig (Angriff auf eigene Stadt).
    expect(meldungsStufe(ev(1, 'movement', 'Bulgarien greift Ioanina (Griechenland) mit 1 Infanterie an.', {actorId: 'BG', targetId: 'GR'}), 'GR')).toBe('wichtig');
    expect(meldungsStufe(ev(1, 'movement', 'Bulgarien verlegt 1 Infanterie von Sofia nach Plowdiw.', {actorId: 'BG'}), 'GR')).toBe('normal');
    expect(meldungsStufe(ev(1, 'combat', 'Polen beginnt die Schlacht um Paris gegen Frankreich (3 Infanterie gegen 2 Infanterie).', {actorId: 'PL', targetId: 'FR'}), 'DE')).toBe('normal');
    expect(meldungsStufe(ev(1, 'capture', 'Polen erobert Warschau von Belarus.', {actorId: 'PL', targetId: 'BY'}), 'DE')).toBe('normal');
    expect(meldungsStufe(ev(1, 'research', 'Deutschland startet die Forschung für Panzerung.', {actorId: 'DE'}), 'DE')).toBe('normal');
    expect(meldungsStufe(ev(1, 'movement', 'Polen verlegt 2 Infanterie von Krakau nach Warschau.', {actorId: 'PL'}), 'DE')).toBe('normal');
    expect(meldungsStufe(ev(1, 'economy', 'Deutschland macht in Paris 60 Geld Beute.', {actorId: 'DE'}), 'DE')).toBe('normal');
    expect(meldungsStufe(ev(1, 'capture', 'Polen erobert Berlin von Deutschland.', {actorId: 'PL', targetId: 'DE'}), null)).toBe('normal');
  });
});

describe('Meldungsverlauf: zusammenfassen, filtern, begrenzen', () => {
  it('fasst drei abgewehrte Angriffe zu "3 Angriffe abgewehrt" zusammen und behält den Zeitraum', () => {
    const events = [
      ev(4, 'combat', HALT, {actorId: 'PL', targetId: 'DE', cityId: 'berlin'}),
      ev(5, 'combat', HALT2, {actorId: 'AT', targetId: 'DE', cityId: 'hamburg'}),
      ev(6, 'combat', HALT3, {actorId: 'CZ', targetId: 'DE', cityId: 'koeln'}),
    ];
    const verlauf = erstelleVerlauf(events, 'DE');
    expect(verlauf).toHaveLength(1);
    expect(verlauf[0].text).toBe('3 Angriffe abgewehrt');
    expect(verlauf[0].anzahl).toBe(3);
    expect(verlauf[0].stufe).toBe('wichtig');
    expect(verlauf[0].wichtig).toBe(true);
    expect(verlauf[0].vonTick).toBe(4);
    expect(verlauf[0].bisTick).toBe(6);
    expect(verlauf[0].quelle).toHaveLength(3);
    expect(verlaufTagText(verlauf[0])).toBe('Tag 5–7');
    // Nach dem Zeitfenster beginnt ein neuer Eintrag.
    const spaeter = [...events, ev(6 + MELDUNGEN_KOMBI_FENSTER + 1, 'combat', 'Deutschland hält Bonn (Verluste: 1 zu 2 Einheiten in dieser Runde).', {actorId: 'FR', targetId: 'DE'})];
    const neu = erstelleVerlauf(spaeter, 'DE');
    expect(neu).toHaveLength(2);
    expect(neu[0].text).toBe('3 Angriffe abgewehrt');
    expect(neu[1].text).toBe('Deutschland hält Bonn (Verluste: 1 zu 2 Einheiten in dieser Runde).');
    expect(neu[1].anzahl).toBe(1);
  });

  it('fasst Märsche, Angriffe und Ankünfte zusammen und mischt sie mit wichtigen Meldungen', () => {
    const events = [
      ev(2, 'movement', 'Deutschland verlegt 2 Infanterie von Berlin nach Hamburg.', {actorId: 'DE'}),
      ev(2, 'movement', 'Deutschland verlegt 3 Infanterie von Berlin nach Köln.', {actorId: 'DE'}),
      ev(2, 'movement', 'Deutschland greift Warschau (Polen) mit 4 Infanterie an.', {actorId: 'DE', targetId: 'PL'}),
      ev(3, 'capture', 'Polen erobert Berlin von Deutschland.', {actorId: 'PL', targetId: 'DE'}),
      ev(3, 'movement', '3 Infanterie aus Deutschland erreichen Hamburg.', {actorId: 'DE'}),
      ev(3, 'movement', '4 Infanterie aus Deutschland erreichen Warschau.', {actorId: 'DE'}),
      ev(3, 'movement', 'Polen verlegt 2 Infanterie von Krakau nach Warschau.', {actorId: 'PL'}),
    ];
    const verlauf = erstelleVerlauf(events, 'DE');
    expect(verlauf.map((e) => e.text)).toEqual([
      '2 Märsche gestartet',
      'Deutschland greift Warschau (Polen) mit 4 Infanterie an.',
      'Polen hat Berlin von dir zurückerobert.',
      '2× Verstärkung angekommen',
    ]);
    expect(verlauf.map((e) => e.stufe)).toEqual(['routine', 'routine', 'wichtig', 'routine']);
    // v7.7: Nur der Verlust der eigenen Stadt traegt die Verlust-Markierung (roter Rand).
    expect(verlauf.map((e) => Boolean(e.verlust))).toEqual([false, false, true, false]);
    // Nur wichtige Meldungen: der zusammengefasste Angriff bleibt, Routinemeldungen fallen weg.
    const wichtig = erstelleVerlauf(
      [ev(4, 'combat', HALT, {actorId: 'PL', targetId: 'DE'}), ev(4, 'combat', HALT2, {actorId: 'AT', targetId: 'DE'}), ...events],
      'DE',
      {nurWichtig: true},
    );
    expect(wichtig.map((e) => e.text)).toEqual(['2 Angriffe abgewehrt', 'Polen hat Berlin von dir zurückerobert.']);
  });

  it('zeigt höchstens 20 Einträge, die neuesten, und ordnet Routinemeldungen am Ende ein', () => {
    const events: GameEvent[] = [];
    for (let i = 0; i < 30; i++) {
      events.push(ev(i, 'economy', `Deutschland macht in Stadt ${i} 10 Geld Beute.`, {actorId: 'DE'}));
    }
    const verlauf = erstelleVerlauf(events, 'DE');
    expect(MELDUNGEN_VERLAUF_ANZAHL).toBe(20);
    expect(verlauf).toHaveLength(20);
    expect(verlauf[0].text).toBe('Deutschland macht in Stadt 10 10 Geld Beute.');
    expect(verlauf[19].text).toBe('Deutschland macht in Stadt 29 10 Geld Beute.');
    // Fremde Meldungen und Meldungen ohne Beteiligung tauchen nicht auf.
    const fremd = erstelleVerlauf(
      [
        ev(1, 'capture', 'Polen erobert Warschau von Belarus.', {actorId: 'PL', targetId: 'BY'}),
        ev(1, 'ereignis', 'Aufstand in Lyon (Frankreich).', {actorId: 'FR'}),
        ev(1, 'start', 'Spiel gestartet: 40 Nationen kämpfen um die Europa-Krone.'),
      ],
      'DE',
    );
    expect(fremd).toHaveLength(0);
    expect(erstelleVerlauf([], 'DE')).toEqual([]);
  });

  it('Schlachtrunden stehen nicht im Verlauf, Beginn und Ergebnis schon', () => {
    const events = [
      ev(3, 'combat', 'Griechenland beginnt die Schlacht um Volos gegen Bulgarien (2 Infanterie gegen 1 Infanterie).', {actorId: 'GR', targetId: 'BG'}),
      ev(3, 'combat', 'Schlacht um Volos, Runde 1: Griechenland verliert keine Truppen, Bulgarien verliert 1 Infanterie.', {actorId: 'GR', targetId: 'BG'}),
      ev(3, 'combat', 'Schlacht um Volos, Runde 2: Griechenland verliert keine Truppen, Bulgarien verliert keine Truppen.', {actorId: 'GR', targetId: 'BG'}),
      ev(3, 'capture', 'Griechenland erobert Volos von Bulgarien.', {actorId: 'GR', targetId: 'BG'}),
    ];
    const verlauf = erstelleVerlauf(events, 'GR');
    expect(verlauf.map((e) => e.text)).toEqual([
      'Griechenland beginnt die Schlacht um Volos gegen Bulgarien (2 Infanterie gegen 1 Infanterie).',
      'Griechenland erobert Volos von Bulgarien.',
    ]);
    expect(verlauf.map((e) => e.stufe)).toEqual(['wichtig', 'wichtig']);
  });

  it('Routine-Meldungen nur innerhalb desselben Ticks zusammenfassen (fensterTicks 0)', () => {
    const events = [
      ev(5, 'movement', 'Deutschland verlegt 2 Infanterie von Berlin nach Hamburg.', {actorId: 'DE'}),
      ev(6, 'movement', 'Deutschland verlegt 3 Infanterie von Berlin nach Köln.', {actorId: 'DE'}),
    ];
    const einzeln = erstelleVerlauf(events, 'DE', {fensterTicks: 0});
    expect(einzeln.map((e) => e.text)).toEqual([
      'Deutschland verlegt 2 Infanterie von Berlin nach Hamburg.',
      'Deutschland verlegt 3 Infanterie von Berlin nach Köln.',
    ]);
    const zusammen = erstelleVerlauf(events, 'DE');
    expect(zusammen.map((e) => e.text)).toEqual(['2 Märsche gestartet']);
  });
});

describe('Aktuelle wichtige Meldung und keine Truppen mehr', () => {
  it('News-Zeile: wichtige Meldung von heute oder gestern geht vor, sonst nichts', () => {
    const events = [
      ev(5, 'capture', 'Polen erobert Warschau von Belarus.', {actorId: 'PL', targetId: 'BY'}),
      ev(5, 'capture', 'Deutschland erobert Paris von Frankreich.', {actorId: 'DE', targetId: 'FR'}),
      ev(6, 'movement', 'Deutschland verlegt 2 Infanterie von Berlin nach Hamburg.', {actorId: 'DE'}),
    ];
    expect(wichtigeMeldungAktuell(events, 6, 'DE')?.text).toBe('Deutschland erobert Paris von Frankreich.');
    // Zwei Tage später ist die Meldung nicht mehr aktuell.
    expect(wichtigeMeldungAktuell(events, 8, 'DE')).toBeNull();
    // Nur fremde Ereignisse: keine News für den Spieler.
    expect(wichtigeMeldungAktuell([ev(5, 'capture', 'Polen erobert Warschau von Belarus.', {actorId: 'PL', targetId: 'BY'})], 5, 'DE')).toBeNull();
  });

  it('hatTruppen erkennt Städte, Märsche, Schlachten und laufende Einsätze', () => {
    const game = createGame(buildGameSetup('DE')) as GameState;
    // Eigene Stadt leer räumen.
    const berlin = game.cities[game.nations.DE.capitalCityId];
    berlin.units = {};
    // Andere eigene Städte leeren, bis keine Truppen mehr da sind.
    for (const city of Object.values(game.cities)) {
      if (city.ownerId === 'DE') city.units = {};
    }
    expect(hatTruppen(game, 'DE')).toBe(false);
    // Truppen in einer Stadt.
    berlin.units = {infantry: 1};
    expect(hatTruppen(game, 'DE')).toBe(true);
    berlin.units = {};
    // Truppen auf dem Marsch.
    game.missions.push({id: 'm-test', nationId: 'DE', kind: 'move', fromCityId: berlin.id, toCityId: berlin.id, units: {infantry: 2}, ticksLeft: 1, totalTicks: 2});
    expect(hatTruppen(game, 'DE')).toBe(true);
    game.missions = [];
    // Truppen in einer Schlacht (Angreifer oder Verteidiger).
    game.battles.push({
      id: 'b-test',
      cityId: berlin.id,
      attackerId: 'DE',
      defenderId: 'PL',
      attackerUnits: {infantry: 1},
      defenderUnits: {},
      attackerMults: {},
      defenderMults: {},
      attackerCarry: 0,
      defenderCarry: 0,
      round: 0,
      startTick: game.tick,
    } as GameState['battles'][number]);
    expect(hatTruppen(game, 'DE')).toBe(true);
    game.battles = [];
    // Laufender Einsatz (Truppe kommt noch an).
    game.spawns = [{id: 's-test', nationId: 'DE', cityId: berlin.id, unit: 'infantry', ticksLeft: 1, totalTicks: 2}];
    expect(hatTruppen(game, 'DE')).toBe(true);
    game.spawns = [];
    expect(hatTruppen(game, 'DE')).toBe(false);
  });

  it('„keine Truppen mehr“ wird nur beim Übergang gemeldet und ist wichtig', () => {
    const game = createGame(buildGameSetup('DE')) as GameState;
    expect(ohneTruppenText('Deutschland')).toBe('Deutschland hat keine Truppen mehr! Baue neue Truppen.');
    // Hatte Truppen und hat noch welche: keine Meldung.
    expect(keineTruppenMeldungNoetig(game, 'DE', true)).toBe(false);
    for (const city of Object.values(game.cities)) {
      if (city.ownerId === 'DE') city.units = {};
    }
    // Übergang von Truppen zu keinen Truppen: Meldung nötig.
    expect(keineTruppenMeldungNoetig(game, 'DE', true)).toBe(true);
    // Schon vorher keine Truppen (z. B. nach dem Laden): kein Fehlalarm.
    expect(keineTruppenMeldungNoetig(game, 'DE', false)).toBe(false);
    // Der Text ist als wichtige Meldung eingestuft.
    const event = ev(game.tick, 'info', ohneTruppenText('Deutschland'), {actorId: 'DE', wichtigkeit: 'hoch'});
    expect(meldungsStufe(event, 'DE')).toBe('wichtig');
    const verlauf = erstelleVerlauf([event], 'DE', {nurWichtig: true});
    expect(verlauf.map((e) => e.text)).toEqual(['Deutschland hat keine Truppen mehr! Baue neue Truppen.']);
  });
});

describe('Filter „Nur wichtige Meldungen“ bleibt gespeichert', () => {
  it('ist standardmäßig aus und wird im Browser-Speicher gemerkt', () => {
    const storage = new FakeStorage();
    expect(ladeNurWichtigeMeldungen(null)).toBe(false);
    expect(ladeNurWichtigeMeldungen(storage)).toBe(false);
    speichereNurWichtigeMeldungen(storage, true);
    expect(storage.getItem(NUR_WICHTIG_SPEICHER)).toBe('1');
    expect(ladeNurWichtigeMeldungen(storage)).toBe(true);
    speichereNurWichtigeMeldungen(storage, false);
    expect(storage.getItem(NUR_WICHTIG_SPEICHER)).toBe('0');
    expect(ladeNurWichtigeMeldungen(storage)).toBe(false);
    // Kaputter Speicher wirft nicht.
    const kaputt: StorageLike = {
      getItem() {
        throw new Error('gesperrt');
      },
      setItem() {
        throw new Error('gesperrt');
      },
      removeItem() {},
    };
    expect(ladeNurWichtigeMeldungen(kaputt)).toBe(false);
    expect(() => speichereNurWichtigeMeldungen(kaputt, true)).not.toThrow();
  });
});

describe('Verlauf im echten Spiel', () => {
  it('liefert nach Spieltagen einen Verlauf nur mit eigenen Meldungen', () => {
    const game = createGame(buildGameSetup('DE'));
    for (let i = 0; i < 3; i++) stepTick(game);
    pushEvent(game, 'movement', 'Deutschland verlegt 2 Infanterie von Berlin nach Hamburg.', {actorId: 'DE'});
    for (let i = 0; i < 3; i++) stepTick(game);
    const verlauf = erstelleVerlauf(game.events, 'DE', {anzahl: 50});
    expect(verlauf.length).toBeGreaterThan(0);
    expect(verlauf.some((eintrag) => eintrag.text === 'Deutschland verlegt 2 Infanterie von Berlin nach Hamburg.')).toBe(true);
    for (const eintrag of verlauf) {
      expect(eintrag.quelle.every((event) => event.actorId === 'DE' || event.targetId === 'DE')).toBe(true);
      expect(eintrag.anzahl).toBeGreaterThanOrEqual(1);
      expect(eintrag.text.length).toBeGreaterThan(0);
    }
  });
});
