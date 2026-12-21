import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type {ServerResponse} from 'node:http';
import {createTestGame} from '../core/testFixture';
import {erstelleLagebericht} from '../ki/lage';
import {
  KI_ANBIETER,
  frageAnbieterKette,
  handleEuropaKi,
  kiBremseZuruecksetzen,
  type KiServerOptionen,
} from '../../server/europaKi';

const GUELTIG = '{"aktion":"rekrutieren","stadt":"paris","typ":"tank","anzahl":2,"begruendung":"Panzer."}';

function lageBody(landId = 'FR'): Record<string, unknown> {
  const state = createTestGame();
  return {lage: erstelleLagebericht(state, landId)};
}

interface TestAntwort {
  status: number;
  headers: Record<string, string>;
  json: Record<string, unknown> | null;
}

function testRes(): {res: ServerResponse; antwort: () => TestAntwort} {
  const headers: Record<string, string> = {};
  let body = '';
  let status = 200;
  const res = {
    headersSent: false,
    get statusCode() {
      return status;
    },
    set statusCode(wert: number) {
      status = wert;
    },
    setHeader(name: string, wert: string) {
      headers[name.toLowerCase()] = String(wert);
      return this;
    },
    end(chunk?: string) {
      body += chunk ?? '';
      (this as {headersSent: boolean}).headersSent = true;
      return this;
    },
  } as unknown as ServerResponse;
  return {
    res,
    antwort: () => {
      let json: Record<string, unknown> | null = null;
      try {
        json = JSON.parse(body) as Record<string, unknown>;
      } catch {
        json = null;
      }
      return {status, headers, json};
    },
  };
}

function testReq(body: unknown, ip = '203.0.113.7', method = 'POST'): {
  req: Parameters<typeof handleEuropaKi>[0];
  res: ServerResponse;
  antwort: () => TestAntwort;
} {
  const {res, antwort} = testRes();
  const req = {
    method,
    url: '/api/ki',
    headers: {'x-forwarded-for': ip},
    body,
  } as unknown as Parameters<typeof handleEuropaKi>[0];
  return {req, res, antwort};
}

function envMitAllen(): Record<string, string> {
  return {
    GROQ_API_KEY: 'test-groq-key-1234567890',
    GEMINI_API_KEY: 'test-gemini-key-1234567890',
    OPENROUTER_API_KEY: 'test-openrouter-key-1234567890',
  };
}

function openAiAntwort(text: string): Response {
  return new Response(JSON.stringify({choices: [{message: {content: text}}]}), {
    status: 200,
    headers: {'Content-Type': 'application/json'},
  });
}

function geminiAntwort(text: string): Response {
  return new Response(JSON.stringify({candidates: [{content: {parts: [{text}]}}]}), {
    status: 200,
    headers: {'Content-Type': 'application/json'},
  });
}

interface AnbieterMock {
 antwortFuer: (anbieterId: string) => Promise<Response> | Response;
}

let fetchKetteAktuellesSignal: AbortSignal | null | undefined = null;

function fetchKette(mock: AnbieterMock) {
  const folge: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    fetchKetteAktuellesSignal = init?.signal ?? null;
    const url = String(input);
    const anbieter = KI_ANBIETER.find((a) => url.startsWith(a.basis));
    const id = anbieter?.id ?? 'unbekannt';
    folge.push(id);
    // Kein Schluessel darf in eine URL geraten (Gemini nutzt Header).
    if (url.includes('test-') || url.includes('key=')) throw new Error('Schluessel in URL');
    const headers = JSON.stringify(init?.headers ?? {});
    if (!headers.includes('test-')) throw new Error('Schluessel fehlt im Header');
    return await mock.antwortFuer(id);
  }) as typeof fetch;
  return {fetchImpl, folge};
}

beforeEach(() => {
  kiBremseZuruecksetzen();
});

afterEach(() => {
  kiBremseZuruecksetzen();
});

describe('KI-Server: gueltige und kaputte Anbieter-Antworten', () => {
  it('liefert die gepruefte Aktion bei gueltiger Antwort und baut den Prompt auf dem Server', async () => {
    let gesehenerPrompt = '';
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {messages?: {content: string}[]};
      gesehenerPrompt = body.messages?.map((m) => m.content).join('\n') ?? '';
      return openAiAntwort(GUELTIG);
    }) as typeof fetch;
    const {req, res, antwort} = testReq(lageBody('FR'));
    await handleEuropaKi(req, res, {fetch: fetchImpl, env: envMitAllen(), timeoutMs: 100});
    const a = antwort();
    expect(a.status).toBe(200);
    expect(a.json).toEqual({
      ok: true,
      aktion: {aktion: 'rekrutieren', stadt: 'paris', typ: 'tank', anzahl: 2, begruendung: 'Panzer.'},
    });
    expect(gesehenerPrompt).toContain('Europa beherrschen');
    expect(gesehenerPrompt).toContain('"landId":"FR"');
    // Die Antwort enthaelt keine Schluessel.
    expect(JSON.stringify(a.json)).not.toContain('test-');
  });

  it('behandelt kaputte Antworten als Ausfall und probiert den naechsten Anbieter', async () => {
    const {fetchImpl, folge} = fetchKette({
      antwortFuer: (id) => (id === 'groq' ? openAiAntwort('Ich baue mal was.') : geminiAntwort(GUELTIG)),
    });
    const {req, res, antwort} = testReq(lageBody());
    await handleEuropaKi(req, res, {fetch: fetchImpl, env: envMitAllen(), timeoutMs: 100});
    const a = antwort();
    expect(a.status).toBe(200);
    expect((a.json?.aktion as {aktion: string}).aktion).toBe('rekrutieren');
    expect(folge).toEqual(['groq', 'gemini']);
  });

  it('behandelt HTTP 429 eines Anbieters als Ausfall und nimmt den naechsten', async () => {
    const {fetchImpl, folge} = fetchKette({
      antwortFuer: (id) =>
        id === 'groq'
          ? new Response('rate limit', {status: 429, headers: {'Content-Type': 'application/json'}})
          : geminiAntwort(GUELTIG),
    });
    const {req, res, antwort} = testReq(lageBody());
    await handleEuropaKi(req, res, {fetch: fetchImpl, env: envMitAllen(), timeoutMs: 100});
    expect(antwort().status).toBe(200);
    expect(folge).toEqual(['groq', 'gemini']);
  });

  it('bricht bei Zeitlimit ab und nimmt den naechsten Anbieter', async () => {
    const {fetchImpl, folge} = fetchKette({
      antwortFuer: (id) => {
        if (id === 'groq') {
          return new Promise<Response>((_, reject) => {
            // Wie echtes fetch: Abbruch ueber das Signal bricht sofort ab.
            const signal = (fetchKetteAktuellesSignal ?? null) as AbortSignal | null;
            const scheitern = () => reject(Object.assign(new Error('Zeit um'), {name: 'AbortError'}));
            if (signal?.aborted) scheitern();
            else signal?.addEventListener('abort', scheitern);
          });
        }
        return geminiAntwort(GUELTIG);
      },
    });
    const start = Date.now();
    const {req, res, antwort} = testReq(lageBody());
    await handleEuropaKi(req, res, {fetch: fetchImpl, env: envMitAllen(), timeoutMs: 30});
    expect(Date.now() - start).toBeLessThan(2_000);
    expect(antwort().status).toBe(200);
    expect(folge).toEqual(['groq', 'gemini']);
  });
});

describe('KI-Server: Fallback-Kette', () => {
  it('fragt in der Reihenfolge Groq, Gemini, OpenRouter und nimmt die erste gueltige Antwort', async () => {
    const {fetchImpl, folge} = fetchKette({
      antwortFuer: (id) => {
        if (id === 'openrouter') return openAiAntwort(GUELTIG);
        return new Response('kaputt', {status: 500});
      },
    });
    const ergebnis = await frageAnbieterKette('Testprompt', {fetch: fetchImpl, env: envMitAllen(), timeoutMs: 100});
    expect(ergebnis.aktion?.aktion).toBe('rekrutieren');
    expect(folge).toEqual(['groq', 'gemini', 'openrouter']);
    expect(ergebnis.gruende.groq).toBe('http_500');
    expect(ergebnis.gruende.gemini).toBe('http_500');
    expect(ergebnis.gruende.openrouter).toBe('ok');
  });

  it('ueberspringt Anbieter ohne Schluessel', async () => {
    const {fetchImpl, folge} = fetchKette({
      antwortFuer: (id) => (id === 'gemini' ? geminiAntwort(GUELTIG) : openAiAntwort(GUELTIG)),
    });
    const env = {GEMINI_API_KEY: 'test-gemini-key-1234567890'};
    const ergebnis = await frageAnbieterKette('Testprompt', {fetch: fetchImpl, env, timeoutMs: 100});
    expect(ergebnis.aktion?.aktion).toBe('rekrutieren');
    expect(folge).toEqual(['gemini']);
    expect(ergebnis.gruende.groq).toBe('kein_schluessel');
  });

  it('gibt bei allen 429 eine 429-Antwort mit klarem Grund', async () => {
    const {fetchImpl} = fetchKette({
      antwortFuer: () => new Response('zu viel', {status: 429}),
    });
    const {req, res, antwort} = testReq(lageBody());
    await handleEuropaKi(req, res, {fetch: fetchImpl, env: envMitAllen(), timeoutMs: 100});
    const a = antwort();
    expect(a.status).toBe(429);
    expect(a.json?.ok).toBe(false);
    expect(a.json?.code).toBe('KI_RATE_LIMITED');
    expect(a.json?.grund).toBe('provider_rate_limited');
    expect(typeof a.json?.error).toBe('string');
  });

  it('gibt ohne konfigurierte Schluessel 503 zurueck', async () => {
    const {req, res, antwort} = testReq(lageBody());
    await handleEuropaKi(req, res, {env: {}, timeoutMs: 100});
    expect(antwort().status).toBe(503);
    expect(antwort().json?.code).toBe('KI_NOT_CONFIGURED');
  });

  it('begrenzt zu grosse Anbieter-Antworten', async () => {
    const {fetchImpl, folge} = fetchKette({
      antwortFuer: (id) =>
        id === 'groq'
          ? openAiAntwort(`{"aktion":"nichts","begruendung":"${'x'.repeat(500)}"}`)
          : geminiAntwort('{"aktion":"nichts"}'),
    });
    const ergebnis = await frageAnbieterKette('Test', {
      fetch: fetchImpl,
      env: envMitAllen(),
      timeoutMs: 100,
      maxAntwortBytes: 250,
    });
    expect(ergebnis.aktion).toEqual({aktion: 'nichts'});
    expect(ergebnis.gruende.groq).toBe('too_large');
    expect(folge).toEqual(['groq', 'gemini']);
  });
});

describe('KI-Server: Bremse, Eingaben und Fehler', () => {
  it('erlaubt 20 Anfragen pro Minute je Aufrufer und blockt die 21. mit 429', async () => {
    const fetchImpl = (async () => openAiAntwort(GUELTIG)) as typeof fetch;
    const jetzt = 5_000_000;
    const optionen: KiServerOptionen = {fetch: fetchImpl, env: envMitAllen(), timeoutMs: 100, jetzt: () => jetzt};
    for (let i = 0; i < 20; i++) {
      const {req, res, antwort} = testReq(lageBody(), '198.51.100.1');
      await handleEuropaKi(req, res, optionen);
      expect(antwort().status).toBe(200);
    }
    const {req, res, antwort} = testReq(lageBody(), '198.51.100.1');
    await handleEuropaKi(req, res, optionen);
    expect(antwort().status).toBe(429);
    expect(antwort().json?.code).toBe('RATE_LIMITED');
    expect(antwort().json?.grund).toBe('rate_limited');
    expect(typeof antwort().json?.error).toBe('string');
    expect(antwort().headers['retry-after']).toBeDefined();

    // Anderer Aufrufer ist nicht betroffen.
    const anderer = testReq(lageBody(), '198.51.100.2');
    await handleEuropaKi(anderer.req, anderer.res, optionen);
    expect(anderer.antwort().status).toBe(200);
  });

  it('gibt bei falscher Methode, kaputtem JSON und fehlender Lage klare Fehler', async () => {
    const optionen: KiServerOptionen = {env: envMitAllen(), fetch: (async () => openAiAntwort(GUELTIG)) as typeof fetch};
    const falsch = testReq(lageBody(), '203.0.113.20', 'GET');
    await handleEuropaKi(falsch.req, falsch.res, optionen);
    expect(falsch.antwort().status).toBe(405);
    expect(falsch.antwort().json?.grund).toBe('method_not_allowed');

    const kaputt = testReq('{kein json', '203.0.113.21');
    await handleEuropaKi(kaputt.req, kaputt.res, optionen);
    expect(kaputt.antwort().status).toBe(400);
    expect(kaputt.antwort().json?.grund).toBe('invalid_json');

    const ohneLage = testReq({foo: 1}, '203.0.113.22');
    await handleEuropaKi(ohneLage.req, ohneLage.res, optionen);
    expect(ohneLage.antwort().status).toBe(400);
    expect(ohneLage.antwort().json?.grund).toBe('invalid_lage');
  });

  it('faengt unerwartete Fehler ab und antwortet mit JSON statt abzustuerzen', async () => {
    const fetchImpl = (async () => {
      throw new Error('Boom mit test-groq-key-1234567890');
    }) as typeof fetch;
    const {req, res, antwort} = testReq(lageBody());
    await handleEuropaKi(req, res, {fetch: fetchImpl, env: envMitAllen(), timeoutMs: 100});
    const a = antwort();
    expect(a.status).toBe(502);
    expect(a.json?.ok).toBe(false);
    expect(JSON.stringify(a.json)).not.toContain('test-groq-key');
  });
});

describe('Keine Schluessel im Client', () => {
  const rootDir = path.resolve(__dirname, '../../..');
  const kiVerzeichnis = path.resolve(rootDir, 'src/europa/ki');
  const schluesselAnfaenge = ['gsk_', 'sk-or-v1-', 'AQ.Ab8RN6'];

  it('die Schluessel-Datei ist entfernt und der Client nennt keine Anbieter-Endpunkte', () => {
    expect(fs.existsSync(path.join(kiVerzeichnis, 'schluessel.ts'))).toBe(false);
    for (const datei of fs.readdirSync(kiVerzeichnis)) {
      const inhalt = fs.readFileSync(path.join(kiVerzeichnis, datei), 'utf8');
      for (const anfang of schluesselAnfaenge) expect(inhalt, datei).not.toContain(anfang);
      expect(inhalt, datei).not.toContain('api.groq.com');
      expect(inhalt, datei).not.toContain('generativelanguage.googleapis.com');
      expect(inhalt, datei).not.toContain('openrouter.ai');
    }
  });

  it('das gebaute Client-Bundle enthaelt keine Schluessel-Anfaenge (falls dist/ existiert)', () => {
    const distDir = path.join(rootDir, 'dist');
    if (!fs.existsSync(distDir)) return;
    const stapel = [distDir];
    while (stapel.length > 0) {
      const ordner = stapel.pop()!;
      for (const eintrag of fs.readdirSync(ordner, {withFileTypes: true})) {
        const voll = path.join(ordner, eintrag.name);
        if (eintrag.isDirectory()) {
          stapel.push(voll);
          continue;
        }
        if (!eintrag.name.endsWith('.js') && !eintrag.name.endsWith('.html')) continue;
        const inhalt = fs.readFileSync(voll, 'utf8');
        for (const anfang of schluesselAnfaenge) {
          expect(inhalt, `${voll} enthaelt ${anfang}`).not.toContain(anfang);
        }
      }
    }
  });
});
