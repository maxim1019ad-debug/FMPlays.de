import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {createGame} from '../core/state';
import {createTestGame, testSetup} from '../core/testFixture';
import {relationKey} from '../core/diplomacy';
import type {GameSetup, GameState} from '../core/types';
import {BEGRUENDUNG_MAX_ZEICHEN} from '../ki/typen';
import {aktionZuBefehlen, beschreibeAktion, parseAktion} from '../ki/aktion';
import {
  ECHTE_KI_FEHLER_BIS_PAUSE,
  ECHTE_KI_PAUSE_MS,
  anbieterAnfragen,
  echteKiAnbieterZuruecksetzen,
  frageEchteKi,
} from '../ki/anfrage';
import {KI_ANBIETER} from '../ki/schluessel';
import {erstelleLagebericht, heisseLaender, lageZuPrompt} from '../ki/lage';
import {
  ECHTE_KI_JITTER_MS,
  ECHTE_KI_MAX_GLEICHZEITIG,
  ECHTE_KI_TAKT_MS,
  echteKiAbonnieren,
  echteKiAktiv,
  echteKiAn,
  echteKiTick,
  echteKiTickInfo,
  echteKiZuletzt,
  echteKiZuruecksetzen,
  warteAufEchteKiAnfragen,
  type EchteKiOptionen,
} from '../ki/steuerung';

const NICHTS = '{"aktion":"nichts"}';

function setzeKrieg(state: GameState, a: string, b: string): void {
  const key = relationKey(a, b);
  const relation = state.relations[key];
  if (relation) {
    relation.status = 'war';
    relation.warStartTick = state.tick;
  } else {
    state.relations[key] = {
      a: a < b ? a : b,
      b: a < b ? b : a,
      status: 'war',
      trust: 0,
      sinceTick: state.tick,
      warStartTick: state.tick,
      truceUntilTick: 0,
      betrayal: null,
      allianceOffer: null,
      peaceOffers: [],
    };
  }
}

function jsonAntwort(text: string): Response {
  return new Response(
    JSON.stringify({choices: [{message: {content: text}}]}),
    {status: 200, headers: {'Content-Type': 'application/json'}},
  );
}

function anbieterAntwort(art: string, text: string): Response {
  if (art === 'gemini') {
    return new Response(
      JSON.stringify({candidates: [{content: {parts: [{text}]}}]}),
      {status: 200, headers: {'Content-Type': 'application/json'}},
    );
  }
  return jsonAntwort(text);
}

function promptAus(init: RequestInit | undefined): string {
  const body = typeof init?.body === 'string' ? init.body : '';
  try {
    const daten = JSON.parse(body) as {messages?: {content: string}[]; contents?: {parts: {text: string}[]}[]};
    if (daten.messages) return daten.messages.map((m) => m.content).join('\n');
    if (daten.contents) return daten.contents.map((c) => c.parts.map((p) => p.text).join('')).join('');
  } catch {
    // Rohtext
  }
  return body;
}

interface MockOptionen {
  antwortFuerPrompt?: (prompt: string) => string | null;
  fehler?: boolean;
  haengen?: boolean;
}

function fetchAttrappe(optionen: MockOptionen = {}) {
  const aufrufe: {url: string; prompt: string; art: string}[] = [];
  const fetchMock = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const prompt = promptAus(init);
    const anbieter = KI_ANBIETER.find((a) => url.startsWith(a.basis));
    const art = anbieter?.art ?? 'openai';
    aufrufe.push({url, prompt, art});
    if (optionen.haengen) {
      return await new Promise<Response>((_, reject) => {
        const signal = init?.signal;
        if (signal) {
          if (signal.aborted) reject(new Error('abgebrochen'));
          else signal.addEventListener('abort', () => reject(new Error('abgebrochen')));
        }
      });
    }
    if (optionen.fehler) throw new Error('Netz weg');
    const text = optionen.antwortFuerPrompt ? optionen.antwortFuerPrompt(prompt) : null;
    if (text === null) throw new Error('keine Antwort');
    return anbieterAntwort(art, text);
  }) as typeof fetch;
  return {fetchMock, aufrufe};
}

function optionenMit(fetchMock: typeof fetch, extra: Partial<EchteKiOptionen> = {}): EchteKiOptionen {
  const optionen: EchteKiOptionen = {
    fetch: fetchMock,
    jetzt: () => 1_000_000,
    zufall: () => 0,
    seed: 1,
    ...extra,
  };
  return optionen;
}

function mehrLaenderSetup(anzahlKi: number): {setup: GameSetup; kiIds: string[]} {
  const ids = ['DE', ...Array.from({length: anzahlKi}, (_, i) => `L${i + 1}`)];
  const countries = ids.map((id, index) => ({
    id,
    name: `Land ${id}`,
    color: '#334455',
    cities: [
      {
        id: `stadt-${id}`,
        name: `Stadt ${id}`,
        population: 1_000_000,
        level: 1,
        defense: 2,
        neighbors: index > 0 ? [`stadt-${ids[index - 1]}`] : [],
      },
    ],
  }));
  for (let i = 1; i < ids.length; i++) {
    const prev = countries[i - 1].cities[0];
    const cur = countries[i].cities[0];
    if (!prev.neighbors.includes(cur.id)) prev.neighbors.push(cur.id);
    if (!cur.neighbors.includes(prev.id)) cur.neighbors.push(prev.id);
  }
  const players = ids.map((id, index) => ({
    id: index === 0 ? 'p-human' : `p-${id}`,
    name: index === 0 ? 'Mensch' : `Bot ${id}`,
    kind: (index === 0 ? 'human' : 'ai') as 'human' | 'ai',
    countryId: id,
  }));
  return {setup: {countries, players}, kiIds: ids.slice(1)};
}

beforeEach(() => {
  echteKiZuruecksetzen();
  echteKiAnbieterZuruecksetzen();
});

afterEach(() => {
  echteKiZuruecksetzen();
  echteKiAnbieterZuruecksetzen();
});

describe('strenge Aktionspruefung', () => {
  it('akzeptiert nur das feste JSON-Schema', () => {
    expect(parseAktion(NICHTS)).toEqual({aktion: 'nichts'});
    expect(parseAktion('{"aktion":"nichts","begruendung":"Kein Zug."}')).toEqual({
      aktion: 'nichts',
      begruendung: 'Kein Zug.',
    });
    expect(parseAktion('{"aktion":"rekrutieren","stadt":"berlin","typ":"tank","anzahl":2}')).toEqual({
      aktion: 'rekrutieren',
      stadt: 'berlin',
      typ: 'tank',
      anzahl: 2,
    });
    expect(parseAktion('{"aktion":"verteidigen","stadt":"berlin"}')).toEqual({aktion: 'verteidigen', stadt: 'berlin'});
    expect(
      parseAktion('{"aktion":"angreifen","von":"berlin","ziel":"paris","typ":"infantry","anzahl":5,"begruendung":"Schwach."}'),
    ).toEqual({
      aktion: 'angreifen',
      von: 'berlin',
      ziel: 'paris',
      typ: 'infantry',
      anzahl: 5,
      begruendung: 'Schwach.',
    });
    expect(parseAktion('{"aktion":"frieden","ziel":"PL"}')).toEqual({aktion: 'frieden', ziel: 'PL'});
    expect(parseAktion('{"aktion":"buendnis","ziel":"PL"}')).toEqual({aktion: 'buendnis', ziel: 'PL'});

    // kaputte Antworten gelten als Ausfall
    expect(parseAktion('Ich baue eine Einheit.')).toBeNull();
    expect(parseAktion('```json\n{"aktion":"nichts"}\n```')).toBeNull();
    expect(parseAktion('[]')).toBeNull();
    expect(parseAktion('{"aktion":"unbekannt"}')).toBeNull();
    expect(parseAktion('{"aktion":"abwarten"}')).toBeNull();
    expect(parseAktion('{"aktion":"rekrutieren","stadt":"berlin","typ":"laser","anzahl":1}')).toBeNull();
    expect(parseAktion('{"aktion":"nichts","extra":1}')).toBeNull();
    expect(parseAktion('{"aktion":"verteidigen"}')).toBeNull();
    expect(parseAktion('{"aktion":"rekrutieren","stadt":"berlin","typ":"tank","anzahl":0}')).toBeNull();
    expect(parseAktion('{"aktion":"rekrutieren","stadt":"berlin","typ":"tank","anzahl":1.5}')).toBeNull();
    expect(parseAktion('{"aktion":"rekrutieren","stadt":"berlin","typ":"tank","anzahl":101}')).toBeNull();
    expect(parseAktion('{"aktion":"rekrutieren","stadt":"berlin","typ":"tank","anzahl":"2"}')).toBeNull();
    expect(parseAktion('{"aktion":"angreifen","von":"berlin","ziel":"paris","typ":"tank","anzahl":-1}')).toBeNull();
    expect(parseAktion('{"aktion":"nichts","begruendung":5}')).toBeNull();
    expect(parseAktion('')).toBeNull();
  });

  it('kuerzt eine zu lange Begruendung auf 200 Zeichen', () => {
    const lang = 'x'.repeat(350);
    const aktion = parseAktion(`{"aktion":"nichts","begruendung":"${lang}"}`);
    expect(aktion?.begruendung).toHaveLength(BEGRUENDUNG_MAX_ZEICHEN);
    expect(aktion?.begruendung).toBe('x'.repeat(200));
  });

  it('macht aus Aktionen gueltige Spielbefehle und lehnt unmoegliche ab', () => {
    const state = createTestGame();
    expect(aktionZuBefehlen(state, 'FR', {aktion: 'rekrutieren', stadt: 'paris', typ: 'tank', anzahl: 2})).toEqual([
      {type: 'buildUnit', cityId: 'paris', unit: 'tank', count: 2},
    ]);
    // fremde Stadt, unbekannte Stadt, zu viele Einheiten
    expect(aktionZuBefehlen(state, 'FR', {aktion: 'rekrutieren', stadt: 'berlin', typ: 'tank', anzahl: 1})).toBeNull();
    expect(aktionZuBefehlen(state, 'FR', {aktion: 'rekrutieren', stadt: 'atlantis', typ: 'tank', anzahl: 1})).toBeNull();
    expect(aktionZuBefehlen(state, 'FR', {aktion: 'rekrutieren', stadt: 'paris', typ: 'tank', anzahl: 101})).toBeNull();
    expect(aktionZuBefehlen(state, 'FR', {aktion: 'verteidigen', stadt: 'paris'})).toEqual([
      {type: 'upgradeDefense', cityId: 'paris'},
    ]);
    expect(aktionZuBefehlen(state, 'FR', {aktion: 'verteidigen', stadt: 'berlin'})).toBeNull();
    // Frieden nur im Krieg
    expect(aktionZuBefehlen(state, 'FR', {aktion: 'frieden', ziel: 'PL'})).toBeNull();
    setzeKrieg(state, 'FR', 'PL');
    expect(aktionZuBefehlen(state, 'FR', {aktion: 'frieden', ziel: 'PL'})).toEqual([
      {type: 'offerPeace', targetNationId: 'PL', reparationsPct: 0},
    ]);
    // Buendnis nur im Frieden
    expect(aktionZuBefehlen(state, 'FR', {aktion: 'buendnis', ziel: 'PL'})).toBeNull();
    expect(aktionZuBefehlen(state, 'FR', {aktion: 'buendnis', ziel: 'DE'})).toEqual([
      {type: 'offerAlliance', targetNationId: 'DE'},
    ]);

    // Angriff: genaue Anzahl wird uebernommen, bei Frieden zuerst Krieg erklaert
    const angriff = aktionZuBefehlen(state, 'PL', {
      aktion: 'angreifen',
      von: 'warschau',
      ziel: 'berlin',
      typ: 'infantry',
      anzahl: 5,
    });
    expect(angriff?.[0]).toEqual({type: 'declareWar', targetNationId: 'DE'});
    expect(angriff?.[1]).toEqual({type: 'attackCity', fromCityId: 'warschau', toCityId: 'berlin', units: {infantry: 5}});

    // unmoegliche Ziele und zu viele Einheiten
    expect(
      aktionZuBefehlen(state, 'PL', {aktion: 'angreifen', von: 'warschau', ziel: 'atlantis', typ: 'infantry', anzahl: 1}),
    ).toBeNull();
    expect(
      aktionZuBefehlen(state, 'PL', {aktion: 'angreifen', von: 'warschau', ziel: 'danzig', typ: 'infantry', anzahl: 1}),
    ).toBeNull();
    expect(
      aktionZuBefehlen(state, 'PL', {aktion: 'angreifen', von: 'paris', ziel: 'berlin', typ: 'infantry', anzahl: 1}),
    ).toBeNull();
    expect(
      aktionZuBefehlen(state, 'PL', {aktion: 'angreifen', von: 'warschau', ziel: 'berlin', typ: 'battleship', anzahl: 1}),
    ).toBeNull();
    expect(
      aktionZuBefehlen(state, 'PL', {aktion: 'angreifen', von: 'warschau', ziel: 'berlin', typ: 'infantry', anzahl: 999}),
    ).toBeNull();

    // Buendnis: Angriff auf Verbuendete ist unmoeglich
    state.relations[relationKey('PL', 'DE')]!.status = 'allied';
    expect(
      aktionZuBefehlen(state, 'PL', {aktion: 'angreifen', von: 'warschau', ziel: 'berlin', typ: 'infantry', anzahl: 1}),
    ).toBeNull();

    expect(aktionZuBefehlen(state, 'FR', {aktion: 'nichts'})).toEqual([]);
  });

  it('baut kurze Ereigniszeilen fuer ausgefuehrte Aktionen', () => {
    const state = createTestGame();
    setzeKrieg(state, 'FR', 'PL');
    expect(beschreibeAktion(state, 'FR', {aktion: 'angreifen', von: 'paris', ziel: 'warschau', typ: 'infantry', anzahl: 5})).toBe(
      'Frankreich (KI) greift Warschau an.',
    );
    expect(beschreibeAktion(state, 'FR', {aktion: 'rekrutieren', stadt: 'paris', typ: 'tank', anzahl: 2})).toBe(
      'Frankreich (KI) rekrutiert 2 Panzer in Paris.',
    );
    expect(beschreibeAktion(state, 'FR', {aktion: 'verteidigen', stadt: 'paris'})).toBe(
      'Frankreich (KI) verstärkt die Verteidigung von Paris.',
    );
    expect(beschreibeAktion(state, 'FR', {aktion: 'frieden', ziel: 'PL'})).toBe('Frankreich (KI) bietet Polen Frieden an.');
    expect(beschreibeAktion(state, 'FR', {aktion: 'buendnis', ziel: 'DE'})).toBe(
      'Frankreich (KI) bietet Deutschland ein Bündnis an.',
    );
    expect(beschreibeAktion(state, 'FR', {aktion: 'nichts'})).toBeNull();
  });
});

describe('heisse Laender und Lagebericht', () => {
  it('ruhige Laender sind nicht heiss, Kriege und Stadtverluste schon', () => {
    const state = createTestGame();
    expect(heisseLaender(state)).toEqual([]);

    setzeKrieg(state, 'FR', 'PL');
    const heiss = heisseLaender(state);
    expect(heiss).toContain('FR');
    expect(heiss).toContain('PL');
    expect(heiss.length).toBeLessThanOrEqual(4);
  });

  it('ein frischer Stadtverlust macht ein Land heiss, ein alter nicht', () => {
    const state = createTestGame();
    state.events.push({tick: state.tick, type: 'capture', text: 'Test', actorId: 'PL', targetId: 'FR'});
    expect(heisseLaender(state)).toContain('FR');
    state.events = [{tick: state.tick - 100, type: 'capture', text: 'Alt', actorId: 'PL', targetId: 'FR'}];
    expect(heisseLaender(state)).not.toContain('FR');
  });

  it('hoechstens 4 heisse Laender, Schlachten zuerst', () => {
    const {setup, kiIds} = mehrLaenderSetup(5);
    const state = createGame(setup);
    for (let i = 0; i < kiIds.length; i++) {
      for (let j = i + 1; j < kiIds.length; j++) setzeKrieg(state, kiIds[i], kiIds[j]);
    }
    const heiss = heisseLaender(state);
    expect(heiss.length).toBe(4);
  });

  it('Lagebericht enthaelt Staedte, Nachbarn, Schwache, Kaempfe und klare Hinweise', () => {
    const state = createGame(testSetup());
    setzeKrieg(state, 'DE', 'FR');
    state.cities.paris.units = {};
    const lage = erstelleLagebericht(state, 'DE');
    expect(lage.spiel).toBe('Europa-Krone');
    expect(lage.landId).toBe('DE');
    expect(lage.eigeneStaedte.map((s) => s.id)).toEqual(['berlin', 'hamburg']);
    expect(lage.nachbarn.some((n) => n.landId === 'FR' && n.status === 'krieg')).toBe(true);
    expect(lage.kriegsgegner).toEqual(['FR']);
    expect(lage.schwach.some((s) => s.landId === 'FR' && s.zielStadtId === 'paris')).toBe(true);
    expect(lage.hinweise.length).toBeGreaterThan(3);
    expect(lage.hinweise.some((h) => h.includes('Ausbau'))).toBe(true);
    expect(lage.hinweise.some((h) => h.includes('knapp verteidigt') || h.includes('schwach'))).toBe(true);

    const prompt = lageZuPrompt(lage);
    for (const aktion of ['rekrutieren', 'angreifen', 'verteidigen', 'frieden', 'buendnis', 'nichts']) {
      expect(prompt).toContain(aktion);
    }
    expect(prompt).toContain('Europa beherrschen');
    expect(prompt).toContain('200 Zeichen');
    expect(prompt).toContain('anzahl');
    expect(prompt).toContain('"schwach"');
    // keine Anbieter-/Markennamen im Prompt
    for (const anbieter of KI_ANBIETER) {
      expect(prompt).not.toContain(anbieter.name);
    }
  });
});

describe('Anfrage mit Fallback-Reihenfolge und Anbieter-Pause', () => {
  it('nimmt die erste gueltige Antwort in der Reihenfolge Groq, Gemini, OpenRouter', async () => {
    const {fetchMock: mock2} = fetchAttrappe({antwortFuerPrompt: () => NICHTS});
    const reihenfolge: string[] = [];
    const fetchReihenfolge = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const anbieter = KI_ANBIETER.find((a) => url.startsWith(a.basis));
      reihenfolge.push(anbieter?.name ?? '?');
      if (anbieter?.name === 'Groq') return jsonAntwort('kaputt');
      return mock2(input, init);
    }) as typeof fetch;

    const aktion = await frageEchteKi('Test', {fetch: fetchReihenfolge, timeoutMs: 100});
    expect(aktion).toEqual({aktion: 'nichts'});
    expect(reihenfolge).toEqual(['Groq', 'Gemini']);
  });

  it('liefert null, wenn alle Anbieter ausfallen', async () => {
    const {fetchMock, aufrufe} = fetchAttrappe({fehler: true});
    const aktion = await frageEchteKi('Test', {fetch: fetchMock, timeoutMs: 100});
    expect(aktion).toBeNull();
    expect(aufrufe.map((a) => a.url)).toHaveLength(KI_ANBIETER.length);
  });

  it('bricht nach dem Zeitlimit ab und liefert null', async () => {
    const {fetchMock} = fetchAttrappe({haengen: true});
    const start = Date.now();
    const aktion = await frageEchteKi('Test', {fetch: fetchMock, timeoutMs: 20});
    expect(aktion).toBeNull();
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it('anbieterAnfragen nutzt den Gemini-Pfad fuer Gemini', async () => {
    const gemini = KI_ANBIETER.find((a) => a.art === 'gemini')!;
    const {fetchMock, aufrufe} = fetchAttrappe({antwortFuerPrompt: () => NICHTS});
    const text = await anbieterAnfragen(gemini, 'Test', fetchMock, 100);
    expect(text).toBe(NICHTS);
    expect(aufrufe[0].url).toContain(':generateContent');
  });

  it('pausiert einen Anbieter nach 3 Fehlern in Folge fuer 60 Sekunden', async () => {
    let jetzt = 1_000_000;
    const anbieterFolge: string[] = [];
    const fetchMock = (async (input: RequestInfo | URL) => {
      const url = String(input);
      const anbieter = KI_ANBIETER.find((a) => url.startsWith(a.basis));
      anbieterFolge.push(anbieter?.name ?? '?');
      if (anbieter?.name === 'Groq') throw new Error('Groq kaputt');
      return anbieterAntwort(anbieter?.art ?? 'openai', NICHTS);
    }) as typeof fetch;
    const optionen = {fetch: fetchMock, timeoutMs: 100, jetzt: () => jetzt};

    // 3 Fehler in Folge fuer Groq: danach ist Groq 60 s pausiert.
    for (let i = 0; i < ECHTE_KI_FEHLER_BIS_PAUSE; i++) {
      expect(await frageEchteKi('Test', optionen)).toEqual({aktion: 'nichts'});
    }
    expect(anbieterFolge.filter((name) => name === 'Groq')).toHaveLength(3);
    expect(anbieterFolge.filter((name) => name === 'Gemini')).toHaveLength(3);

    // 4. Aufruf: Groq wird uebersprungen.
    anbieterFolge.length = 0;
    jetzt += 1_000;
    expect(await frageEchteKi('Test', optionen)).toEqual({aktion: 'nichts'});
    expect(anbieterFolge).toEqual(['Gemini']);

    // Kurz vor Ablauf der 60 s ist Groq noch pausiert.
    jetzt += ECHTE_KI_PAUSE_MS - 2_000;
    expect(await frageEchteKi('Test', optionen)).toEqual({aktion: 'nichts'});
    expect(anbieterFolge).toEqual(['Gemini', 'Gemini']);

    // Nach 60 s ist Groq wieder dran.
    jetzt += 1_000;
    anbieterFolge.length = 0;
    expect(await frageEchteKi('Test', optionen)).toEqual({aktion: 'nichts'});
    expect(anbieterFolge).toEqual(['Groq', 'Gemini']);
  });

  it('ein gueltiger Treffer setzt den Fehlerzaehler des Anbieters zurueck', async () => {
    let jetzt = 1_000_000;
    let groqKaputt = true;
    const anbieterFolge: string[] = [];
    const fetchMock = (async (input: RequestInfo | URL) => {
      const url = String(input);
      const anbieter = KI_ANBIETER.find((a) => url.startsWith(a.basis));
      anbieterFolge.push(anbieter?.name ?? '?');
      if (anbieter?.name === 'Groq') {
        if (groqKaputt) throw new Error('Groq kaputt');
        return anbieterAntwort('openai', NICHTS);
      }
      return anbieterAntwort(anbieter?.art ?? 'openai', NICHTS);
    }) as typeof fetch;
    const optionen = {fetch: fetchMock, timeoutMs: 100, jetzt: () => jetzt};

    for (let i = 0; i < ECHTE_KI_FEHLER_BIS_PAUSE - 1; i++) await frageEchteKi('Test', optionen);
    groqKaputt = false;
    anbieterFolge.length = 0;
    await frageEchteKi('Test', optionen);
    expect(anbieterFolge).toEqual(['Groq']);
    groqKaputt = true;
    // Zaehler steht wieder auf 0: zwei weitere Fehler pausieren noch nicht.
    for (let i = 0; i < ECHTE_KI_FEHLER_BIS_PAUSE - 1; i++) await frageEchteKi('Test', optionen);
    anbieterFolge.length = 0;
    jetzt += 1_000;
    await frageEchteKi('Test', optionen);
    expect(anbieterFolge).toEqual(['Groq', 'Gemini']);
  });
});

describe('Steuerung: Ticks, Schalter, Bremse, Fallback', () => {
  it('macht beim ruhigen Start keine Netzwerkaufrufe', () => {
    const state = createTestGame();
    const {fetchMock, aufrufe} = fetchAttrappe({antwortFuerPrompt: () => NICHTS});
    const optionen = optionenMit(fetchMock);
    const ergebnis = echteKiTickInfo(state, 'p1', optionen);
    expect(aufrufe).toHaveLength(0);
    // Regel-Bot war fuer FR und PL aktiv
    expect(Object.keys(ergebnis.befehle).sort()).toEqual(['FR', 'PL']);
    expect(ergebnis.quelle.FR).toBe('regel');
    expect(ergebnis.quelle.PL).toBe('regel');
    expect(echteKiAktiv()).toBe(true);
  });

  it('fragt im Krieg nebenher an und benutzt das Ergebnis im naechsten Tick', async () => {
    const state = createTestGame();
    setzeKrieg(state, 'FR', 'PL');
    for (const id of ['FR', 'PL']) {
      state.nations[id].money = 5_000;
      state.nations[id].manpower = 50_000;
    }
    const {fetchMock, aufrufe} = fetchAttrappe({
      antwortFuerPrompt(prompt) {
        if (prompt.includes('"landId":"FR"')) {
          return '{"aktion":"rekrutieren","stadt":"paris","typ":"tank","anzahl":1,"begruendung":"Panzer fuer die Front."}';
        }
        return '{"aktion":"verteidigen","stadt":"warschau","begruendung":"Stadt sichern."}';
      },
    });
    const optionen = optionenMit(fetchMock);
    echteKiTick(state, 'p1', optionen);
    expect(aufrufe.length).toBeGreaterThan(0);
    await warteAufEchteKiAnfragen();

    const tickZwei = echteKiTickInfo(state, 'p1', optionen);
    expect(tickZwei.befehle.FR).toEqual([{type: 'buildUnit', cityId: 'paris', unit: 'tank', count: 1}]);
    expect(tickZwei.befehle.PL).toEqual([{type: 'upgradeDefense', cityId: 'warschau'}]);
    expect(tickZwei.quelle.FR).toBe('echt');
    expect(tickZwei.quelle.PL).toBe('echt');

    // Ereignisliste und Zeichen zeigen die echte KI-Entscheidung.
    const texte = state.events.map((e) => e.text);
    expect(texte).toContain('Frankreich (KI) rekrutiert 1 Panzer in Paris.');
    expect(texte).toContain('Polen (KI) verstärkt die Verteidigung von Warschau.');
    expect(echteKiZuletzt('FR', state.tick)?.aktion).toBe('rekrutieren');
    expect(echteKiZuletzt('FR', state.tick + 500)).toBeNull();
    expect(echteKiZuletzt('DE', state.tick)).toBeNull();
  });

  it('greift mit genau der gemeldeten Anzahl eigener Einheiten an', async () => {
    const {setup} = mehrLaenderSetup(2);
    const state = createGame(setup);
    setzeKrieg(state, 'L1', 'L2');
    state.cities['stadt-L1'].units = {infantry: 30};
    const {fetchMock} = fetchAttrappe({
      antwortFuerPrompt(prompt) {
        if (prompt.includes('"landId":"L1"')) {
          return '{"aktion":"angreifen","von":"stadt-L1","ziel":"stadt-L2","typ":"infantry","anzahl":5,"begruendung":"Angriff."}';
        }
        return NICHTS;
      },
    });
    const optionen = optionenMit(fetchMock);
    echteKiTick(state, 'p-human', optionen);
    await warteAufEchteKiAnfragen();
    const tickZwei = echteKiTickInfo(state, 'p-human', optionen);
    expect(tickZwei.quelle.L1).toBe('echt');
    expect(tickZwei.befehle.L1).toEqual([
      {type: 'attackCity', fromCityId: 'stadt-L1', toCityId: 'stadt-L2', units: {infantry: 5}},
    ]);
    expect(state.events.some((e) => e.text === 'Land L1 (KI) greift Stadt L2 an.' && e.tick === state.tick)).toBe(true);
  });

  it('nichts tun: Ergebnis wird uebernommen, ohne neuen Regel-Bot-Zug', async () => {
    const state = createTestGame();
    setzeKrieg(state, 'FR', 'PL');
    const {fetchMock} = fetchAttrappe({antwortFuerPrompt: () => NICHTS});
    const optionen = optionenMit(fetchMock);
    echteKiTick(state, 'p1', optionen);
    await warteAufEchteKiAnfragen();
    const tickZwei = echteKiTickInfo(state, 'p1', optionen);
    expect(tickZwei.befehle.FR).toEqual([]);
    expect(tickZwei.quelle.FR).toBe('echt');
    expect(echteKiZuletzt('FR', state.tick)?.aktion).toBe('nichts');
  });

  it('faellt bei kaputter Antwort auf den Regel-Bot zurueck', async () => {
    const state = createTestGame();
    setzeKrieg(state, 'FR', 'PL');
    const {fetchMock, aufrufe} = fetchAttrappe({antwortFuerPrompt: () => 'Hallo, ich bin eine KI!'});
    const optionen = optionenMit(fetchMock);
    echteKiTick(state, 'p1', optionen);
    await warteAufEchteKiAnfragen();
    // alle drei Anbieter wurden fuer beide heissen Laender versucht
    expect(aufrufe).toHaveLength(KI_ANBIETER.length * 2);
    // naechster Tick: kein KI-Ergebnis gespeichert, Regel-Bot macht den Zug (nichts haengt)
    const tickZwei = echteKiTickInfo(state, 'p1', optionen);
    expect(tickZwei.befehle.FR).toBeDefined();
    expect(tickZwei.befehle.PL).toBeDefined();
    expect(tickZwei.quelle.FR).toBe('regel');
    expect(tickZwei.quelle.PL).toBe('regel');
  });

  it('faellt bei Netzfehler auf den Regel-Bot zurueck', async () => {
    const state = createTestGame();
    setzeKrieg(state, 'FR', 'PL');
    const {fetchMock} = fetchAttrappe({fehler: true});
    const optionen = optionenMit(fetchMock);
    echteKiTick(state, 'p1', optionen);
    await warteAufEchteKiAnfragen();
    const tickZwei = echteKiTickInfo(state, 'p1', optionen);
    expect(tickZwei.befehle.FR).toBeDefined();
    expect(tickZwei.befehle.PL).toBeDefined();
    expect(tickZwei.quelle.FR).toBe('regel');
  });

  it('unmoegliche KI-Aktion (fremde Stadt, zu viele Einheiten) wird vom Regel-Bot ersetzt', async () => {
    const state = createTestGame();
    setzeKrieg(state, 'FR', 'PL');
    const {fetchMock} = fetchAttrappe({
      antwortFuerPrompt: (prompt) =>
        prompt.includes('"landId":"FR"')
          ? '{"aktion":"rekrutieren","stadt":"berlin","typ":"tank","anzahl":1}' // fremde Stadt
          : '{"aktion":"angreifen","von":"warschau","ziel":"berlin","typ":"infantry","anzahl":99}', // zu viele Einheiten
    });
    const optionen = optionenMit(fetchMock);
    echteKiTick(state, 'p1', optionen);
    await warteAufEchteKiAnfragen();
    const tickZwei = echteKiTickInfo(state, 'p1', optionen);
    for (const befehl of tickZwei.befehle.FR) {
      expect(befehl.type === 'buildUnit' ? befehl.cityId : '').not.toBe('berlin');
    }
    expect(tickZwei.quelle.FR).toBe('regel');
    expect(tickZwei.quelle.PL).toBe('regel');
    expect(tickZwei.befehle.PL.some((b) => b.type === 'attackCity' && b.units.infantry === 99)).toBe(false);
  });

  it('Schalter aus: keine Anfragen, echteKiAktiv meldet den Zustand', () => {
    const state = createTestGame();
    setzeKrieg(state, 'FR', 'PL');
    const {fetchMock, aufrufe} = fetchAttrappe({antwortFuerPrompt: () => NICHTS});
    const meldungen: boolean[] = [];
    echteKiAbonnieren(() => meldungen.push(echteKiAktiv()));
    echteKiAn(false);
    expect(echteKiAktiv()).toBe(false);
    expect(meldungen).toEqual([false]);
    echteKiTick(state, 'p1', optionenMit(fetchMock));
    expect(aufrufe).toHaveLength(0);
    echteKiAn(true);
    expect(echteKiAktiv()).toBe(true);
    expect(meldungen).toEqual([false, true]);
    echteKiTick(state, 'p1', optionenMit(fetchMock));
    expect(aufrufe.length).toBeGreaterThan(0);
  });

  it('Schalter aus bricht laufende Anfragen ab und loescht das KI-Zeichen', async () => {
    const state = createTestGame();
    setzeKrieg(state, 'FR', 'PL');
    const {fetchMock} = fetchAttrappe({haengen: true});
    echteKiTick(state, 'p1', optionenMit(fetchMock, {timeoutMs: 5_000}));
    echteKiAn(false);
    const start = Date.now();
    await warteAufEchteKiAnfragen();
    expect(Date.now() - start).toBeLessThan(1000);
    expect(echteKiZuletzt('FR', state.tick)).toBeNull();
    echteKiAn(true);
    const tickZwei = echteKiTickInfo(state, 'p1', optionenMit(fetchMock));
    expect(tickZwei.quelle.FR).toBe('regel');
  });

  it('Bremse: hoechstens alle 10 Sekunden je heissem Land', async () => {
    const state = createTestGame();
    setzeKrieg(state, 'FR', 'PL');
    const {fetchMock, aufrufe} = fetchAttrappe({antwortFuerPrompt: () => NICHTS});
    let jetzt = 1_000_000;
    const optionen: EchteKiOptionen = {
      fetch: fetchMock,
      jetzt: () => jetzt,
      zufall: () => 0,
      timeoutMs: 50,
    };
    echteKiTick(state, 'p1', optionen);
    await warteAufEchteKiAnfragen();
    const nachErsterRunde = aufrufe.length;
    expect(nachErsterRunde).toBeGreaterThan(0);

    jetzt += ECHTE_KI_TAKT_MS - 1_000;
    echteKiTick(state, 'p1', optionen);
    await warteAufEchteKiAnfragen();
    expect(aufrufe.length).toBe(nachErsterRunde);

    jetzt += 1_000 + ECHTE_KI_JITTER_MS + 1;
    echteKiTick(state, 'p1', optionen);
    await warteAufEchteKiAnfragen();
    expect(aufrufe.length).toBeGreaterThan(nachErsterRunde);
  });

  it('Bremse: hoechstens 3 Anfragen gleichzeitig, Zufall verteilt den Start', async () => {
    const {setup} = mehrLaenderSetup(4);
    const state = createGame(setup);
    for (const id of Object.keys(state.nations)) {
      if (id === 'DE') continue;
      setzeKrieg(state, 'DE', id);
      for (const other of Object.keys(state.nations)) {
        if (other === id || other === 'DE') continue;
        setzeKrieg(state, id, other);
      }
    }
    const {fetchMock, aufrufe} = fetchAttrappe({haengen: true});
    echteKiTick(state, 'p-human', {
      fetch: fetchMock,
      jetzt: () => 5_000,
      zufall: () => 0,
      timeoutMs: 30,
    });
    expect(aufrufe.length).toBe(ECHTE_KI_MAX_GLEICHZEITIG);
    await warteAufEchteKiAnfragen();
  });
});
