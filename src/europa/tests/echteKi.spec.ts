import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {createGame, stepTick} from '../core/state';
import {createTestGame, testSetup} from '../core/testFixture';
import {relationKey} from '../core/diplomacy';
import type {GameSetup, GameState} from '../core/types';
import {aktionZuBefehlen, angriffsmenge, parseAktion} from '../ki/aktion';
import {anbieterAnfragen, frageEchteKi} from '../ki/anfrage';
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
  echteKiZuruecksetzen,
  warteAufEchteKiAnfragen,
  type EchteKiOptionen,
} from '../ki/steuerung';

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
          signal.addEventListener('abort', () => reject(new Error('abgebrochen')));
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
  let jetzt = 1_000_000;
  const optionen: EchteKiOptionen = {
    fetch: fetchMock,
    jetzt: () => jetzt,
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
  // Kette in beide Richtungen verbinden.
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
});

afterEach(() => {
  echteKiZuruecksetzen();
});

describe('strenge Aktionspruefung', () => {
  it('akzeptiert nur das feste JSON-Schema', () => {
    expect(parseAktion('{"aktion":"abwarten"}')).toEqual({aktion: 'abwarten'});
    expect(parseAktion('{"aktion":"ausbauen","stadt":"berlin"}')).toEqual({aktion: 'ausbauen', stadt: 'berlin'});
    expect(parseAktion('{"aktion":"einheit","stadt":"berlin","typ":"tank"}')).toEqual({
      aktion: 'einheit',
      stadt: 'berlin',
      typ: 'tank',
    });
    expect(parseAktion('{"aktion":"angriff","von":"berlin","ziel":"paris","typ":"infantry"}')).toEqual({
      aktion: 'angriff',
      von: 'berlin',
      ziel: 'paris',
      typ: 'infantry',
    });

    // kaputte Antworten gelten als Ausfall
    expect(parseAktion('Ich baue eine Einheit.')).toBeNull();
    expect(parseAktion('```json\n{"aktion":"abwarten"}\n```')).toBeNull();
    expect(parseAktion('[]')).toBeNull();
    expect(parseAktion('{"aktion":"unbekannt"}')).toBeNull();
    expect(parseAktion('{"aktion":"einheit","stadt":"berlin","typ":"laser"}')).toBeNull();
    expect(parseAktion('{"aktion":"abwarten","extra":1}')).toBeNull();
    expect(parseAktion('{"aktion":"ausbauen"}')).toBeNull();
    expect(parseAktion('')).toBeNull();
  });

  it('macht aus Aktionen gueltige Spielbefehle und lehnt unpassende ab', () => {
    const state = createTestGame();
    expect(aktionZuBefehlen(state, 'FR', {aktion: 'ausbauen', stadt: 'paris'})).toEqual([
      {type: 'upgradeCity', cityId: 'paris'},
    ]);
    expect(aktionZuBefehlen(state, 'FR', {aktion: 'einheit', stadt: 'paris', typ: 'infantry'})).toEqual([
      {type: 'buildUnit', cityId: 'paris', unit: 'infantry', count: 1},
    ]);
    // fremde Stadt ist ungueltig
    expect(aktionZuBefehlen(state, 'FR', {aktion: 'ausbauen', stadt: 'berlin'})).toBeNull();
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
    // Angriff bei Frieden erklaert zuerst Krieg, bei Buendnis ungueltig
    const angriff = aktionZuBefehlen(state, 'PL', {aktion: 'angriff', von: 'warschau', ziel: 'berlin', typ: 'infantry'});
    expect(angriff?.[0]).toEqual({type: 'declareWar', targetNationId: 'DE'});
    expect(angriff?.[1]?.type).toBe('attackCity');
    // keine passende Einheit vorhanden
    expect(aktionZuBefehlen(state, 'FR', {aktion: 'angriff', von: 'lyon', ziel: 'berlin', typ: 'battleship'})).toBeNull();
    // Angriffsmenge schickt nie alles
    expect(angriffsmenge(1)).toBe(1);
    expect(angriffsmenge(2)).toBe(1);
    expect(angriffsmenge(3)).toBe(2);
    expect(angriffsmenge(30)).toBe(20);
  });
});

describe('heisse Laender und Lagebericht', () => {
  it('ruhige Laender sind nicht heiss, Kriege und Schildwachen schon', () => {
    const state = createTestGame();
    expect(heisseLaender(state)).toEqual([]);

    setzeKrieg(state, 'FR', 'PL');
    const heiss = heisseLaender(state);
    expect(heiss).toContain('FR');
    expect(heiss).toContain('PL');
    expect(heiss.length).toBeLessThanOrEqual(4);
  });

  it('hoechstens 4 heisse Laender, Schlachten zuerst', () => {
    const {setup, kiIds} = mehrLaenderSetup(5);
    const state = createGame(setup);
    // Alle KI-Laender im Krieg miteinander.
    for (let i = 0; i < kiIds.length; i++) {
      for (let j = i + 1; j < kiIds.length; j++) setzeKrieg(state, kiIds[i], kiIds[j]);
    }
    const heiss = heisseLaender(state);
    expect(heiss.length).toBe(4);
  });

  it('Lagebericht enthaelt Staedte, Nachbarn, Kaempfe und klare Hinweise', () => {
    const state = createGame(testSetup());
    setzeKrieg(state, 'DE', 'FR');
    // Paris schwach verteidigen, damit der Hinweis auf einen verwundbaren Nachbarn kommt.
    state.cities.paris.units = {};
    const lage = erstelleLagebericht(state, 'DE');
    expect(lage.spiel).toBe('Europa-Krone');
    expect(lage.landId).toBe('DE');
    expect(lage.eigeneStaedte.map((s) => s.id)).toEqual(['berlin', 'hamburg']);
    expect(lage.nachbarn.some((n) => n.landId === 'FR' && n.status === 'krieg')).toBe(true);
    expect(lage.hinweise.length).toBeGreaterThan(3);
    // Hinweis zu Geld/Ausbau und Schwaeche/Verteidigung vorhanden
    expect(lage.hinweise.some((h) => h.includes('Ausbau'))).toBe(true);
    expect(lage.hinweise.some((h) => h.includes('knapp verteidigt') || h.includes('verwundbar'))).toBe(true);

    const prompt = lageZuPrompt(lage);
    for (const aktion of ['ausbauen', 'verteidigung', 'einheit', 'angriff', 'frieden', 'buendnis', 'abwarten']) {
      expect(prompt).toContain(aktion);
    }
    expect(prompt).toContain('Europa beherrschen');
    // keine Anbieter-/Markennamen im Prompt
    for (const anbieter of KI_ANBIETER) {
      expect(prompt).not.toContain(anbieter.name);
    }
  });
});

describe('Anfrage mit Fallback-Reihenfolge', () => {
  it('nimmt die erste gueltige Antwort in der Reihenfolge Groq, Gemini, OpenRouter', async () => {
    // Groq liefert Muell, Gemini liefert gueltiges JSON.
    const {fetchMock: mock2} = fetchAttrappe({
      antwortFuerPrompt: () => '{"aktion":"abwarten"}',
    });
    const reihenfolge: string[] = [];
    const fetchReihenfolge = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const anbieter = KI_ANBIETER.find((a) => url.startsWith(a.basis));
      reihenfolge.push(anbieter?.name ?? '?');
      if (anbieter?.name === 'Groq') return jsonAntwort('kaputt');
      return mock2(input, init);
    }) as typeof fetch;

    const aktion = await frageEchteKi('Test', {fetch: fetchReihenfolge, timeoutMs: 100});
    expect(aktion).toEqual({aktion: 'abwarten'});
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
    const {fetchMock, aufrufe} = fetchAttrappe({antwortFuerPrompt: () => '{"aktion":"abwarten"}'});
    const text = await anbieterAnfragen(gemini, 'Test', fetchMock, 100);
    expect(text).toBe('{"aktion":"abwarten"}');
    expect(aufrufe[0].url).toContain(':generateContent');
  });
});

describe('Steuerung: Ticks, Schalter, Bremse, Fallback', () => {
  it('macht beim ruhigen Start keine Netzwerkaufrufe', () => {
    const state = createTestGame();
    const {fetchMock, aufrufe} = fetchAttrappe({antwortFuerPrompt: () => '{"aktion":"abwarten"}'});
    const optionen = optionenMit(fetchMock);
    const ergebnis = echteKiTick(state, 'p1', optionen);
    expect(aufrufe).toHaveLength(0);
    // Regel-Bot war fuer FR und PL aktiv
    expect(Object.keys(ergebnis).sort()).toEqual(['FR', 'PL']);
    expect(echteKiAktiv()).toBe(true);
  });

  it('fragt im Krieg nebenher an und benutzt das Ergebnis im naechsten Tick', async () => {
    const state = createTestGame();
    setzeKrieg(state, 'FR', 'PL');
    // Genug Vorrat, damit die KI-Aktionen unabhaengig vom Regel-Bot im ersten Tick gueltig bleiben.
    for (const id of ['FR', 'PL']) {
      state.nations[id].money = 5_000;
      state.nations[id].manpower = 50_000;
    }
    const {fetchMock, aufrufe} = fetchAttrappe({
      antwortFuerPrompt(prompt) {
        if (prompt.includes('"landId":"FR"')) return '{"aktion":"einheit","stadt":"paris","typ":"tank"}';
        return '{"aktion":"ausbauen","stadt":"warschau"}';
      },
    });
    const optionen = optionenMit(fetchMock);
    echteKiTick(state, 'p1', optionen);
    expect(aufrufe.length).toBeGreaterThan(0);
    await warteAufEchteKiAnfragen();

    const tickZwei = echteKiTick(state, 'p1', optionen);
    expect(tickZwei.FR).toEqual([{type: 'buildUnit', cityId: 'paris', unit: 'tank', count: 1}]);
    expect(tickZwei.PL).toEqual([{type: 'upgradeCity', cityId: 'warschau'}]);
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
    const tickZwei = echteKiTick(state, 'p1', optionen);
    expect(tickZwei.FR).toBeDefined();
    expect(tickZwei.PL).toBeDefined();
  });

  it('faellt bei Netzfehler auf den Regel-Bot zurueck', async () => {
    const state = createTestGame();
    setzeKrieg(state, 'FR', 'PL');
    const {fetchMock} = fetchAttrappe({fehler: true});
    const optionen = optionenMit(fetchMock);
    echteKiTick(state, 'p1', optionen);
    await warteAufEchteKiAnfragen();
    const tickZwei = echteKiTick(state, 'p1', optionen);
    expect(tickZwei.FR).toBeDefined();
    expect(tickZwei.PL).toBeDefined();
  });

  it('ungueltige KI-Aktion wird im naechsten Tick vom Regel-Bot ersetzt', async () => {
    const state = createTestGame();
    setzeKrieg(state, 'FR', 'PL');
    const {fetchMock} = fetchAttrappe({
      antwortFuerPrompt: () => '{"aktion":"ausbauen","stadt":"berlin"}', // fremde Stadt
    });
    const optionen = optionenMit(fetchMock);
    echteKiTick(state, 'p1', optionen);
    await warteAufEchteKiAnfragen();
    const tickZwei = echteKiTick(state, 'p1', optionen);
    for (const befehl of tickZwei.FR) {
      expect(befehl.type === 'upgradeCity' ? befehl.cityId : '').not.toBe('berlin');
    }
    expect(tickZwei.PL).toBeDefined();
  });

  it('Schalter aus: keine Anfragen, echteKiAktiv meldet den Zustand', () => {
    const state = createTestGame();
    setzeKrieg(state, 'FR', 'PL');
    const {fetchMock, aufrufe} = fetchAttrappe({antwortFuerPrompt: () => '{"aktion":"abwarten"}'});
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

  it('Bremse: hoechstens alle 10 Sekunden je heissem Land', async () => {
    const state = createTestGame();
    setzeKrieg(state, 'FR', 'PL');
    const {fetchMock, aufrufe} = fetchAttrappe({antwortFuerPrompt: () => '{"aktion":"abwarten"}'});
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
