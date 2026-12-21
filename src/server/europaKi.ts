// Europa-Krone – Server-Weg fuer die echte KI unter /api/ki.
// Baut den Prompt auf dem Server, fragt die Anbieter in der Kette
// Groq -> Gemini -> OpenRouter mit Schluesseln aus den Umgebungsvariablen,
// prueft die Antwort streng und gibt nur die gepruefte Aktion zurueck.
// Schluessel werden nie geloggt und nie an den Browser geschickt.
import type {ServerResponse} from 'node:http';
import type {VercelApiRequest} from './vercelApi.ts';
// Nur reine Konstanten mit expliziter .ts-Endung importieren: der Client-Code unter
// src/europa nutzt bundler-Importe ohne Endung, die Vercel (Node ESM) zur Laufzeit nicht findet.
import {MAX_BUILD_COUNT, PP_COST_DECLARE_WAR, UNIT_DEFS, UNIT_TYPES} from '../europa/core/balance.ts';
import type {Aktion, AktionName, Lagebericht} from '../europa/ki/typen.ts';
import type {UnitType} from '../europa/core/types.ts';

const ERLAUBTE_KEYS: Record<AktionName, readonly string[]> = {
  rekrutieren: ['aktion', 'stadt', 'typ', 'anzahl', 'begruendung'],
  angreifen: ['aktion', 'von', 'ziel', 'typ', 'anzahl', 'begruendung'],
  verteidigen: ['aktion', 'stadt', 'begruendung'],
  frieden: ['aktion', 'ziel', 'begruendung'],
  buendnis: ['aktion', 'ziel', 'begruendung'],
  nichts: ['aktion', 'begruendung'],
};

const PFLICHT_KEYS: Record<AktionName, readonly string[]> = {
  rekrutieren: ['aktion', 'stadt', 'typ', 'anzahl'],
  angreifen: ['aktion', 'von', 'ziel', 'typ', 'anzahl'],
  verteidigen: ['aktion', 'stadt'],
  frieden: ['aktion', 'ziel'],
  buendnis: ['aktion', 'ziel'],
  nichts: ['aktion'],
};

const ANGRIFF_ANZAHL_MAX = 10_000;
const BEGRUENDUNG_MAX_ZEICHEN = 200;

function istKiEinheit(wert: unknown): wert is UnitType {
  return typeof wert === 'string' && (UNIT_TYPES as readonly string[]).includes(wert);
}

function istKiId(wert: unknown): wert is string {
  return typeof wert === 'string' && wert.trim().length > 0 && wert.length <= 80;
}

function istKiAnzahl(wert: unknown, max: number): wert is number {
  return typeof wert === 'number' && Number.isInteger(wert) && wert >= 1 && wert <= max;
}

/** Strenge Pruefung der KI-Antwort (gleiche Regeln wie src/europa/ki/aktion.ts). */
export function parseKiAktion(text: string): Aktion | null {
  if (typeof text !== 'string') return null;
  const roh = text.trim();
  if (roh.length === 0 || roh.length > 2000) return null;
  let daten: unknown;
  try {
    daten = JSON.parse(roh);
  } catch {
    return null;
  }
  if (typeof daten !== 'object' || daten === null || Array.isArray(daten)) return null;
  const obj = daten as Record<string, unknown>;
  const aktion = obj.aktion;
  if (typeof aktion !== 'string' || !Object.prototype.hasOwnProperty.call(ERLAUBTE_KEYS, aktion)) return null;
  const name = aktion as AktionName;
  const erlaubt = ERLAUBTE_KEYS[name];
  if (Object.keys(obj).some((key) => !erlaubt.includes(key))) return null;
  if (PFLICHT_KEYS[name].some((key) => !Object.prototype.hasOwnProperty.call(obj, key))) return null;

  let begruendung: string | undefined;
  if (obj.begruendung !== undefined) {
    if (typeof obj.begruendung !== 'string') return null;
    const textTeil = obj.begruendung.trim().slice(0, BEGRUENDUNG_MAX_ZEICHEN);
    if (textTeil.length > 0) begruendung = textTeil;
  }
  const mitBegruendung = begruendung === undefined ? {} : {begruendung};

  switch (name) {
    case 'rekrutieren':
      if (!istKiId(obj.stadt) || !istKiEinheit(obj.typ) || !istKiAnzahl(obj.anzahl, MAX_BUILD_COUNT)) return null;
      return {aktion: 'rekrutieren', stadt: obj.stadt.trim(), typ: obj.typ, anzahl: obj.anzahl, ...mitBegruendung};
    case 'angreifen':
      if (
        !istKiId(obj.von) ||
        !istKiId(obj.ziel) ||
        !istKiEinheit(obj.typ) ||
        !istKiAnzahl(obj.anzahl, ANGRIFF_ANZAHL_MAX)
      ) {
        return null;
      }
      return {
        aktion: 'angreifen',
        von: obj.von.trim(),
        ziel: obj.ziel.trim(),
        typ: obj.typ,
        anzahl: obj.anzahl,
        ...mitBegruendung,
      };
    case 'verteidigen':
      return istKiId(obj.stadt) ? {aktion: 'verteidigen', stadt: obj.stadt.trim(), ...mitBegruendung} : null;
    case 'frieden':
      return istKiId(obj.ziel) ? {aktion: 'frieden', ziel: obj.ziel.trim(), ...mitBegruendung} : null;
    case 'buendnis':
      return istKiId(obj.ziel) ? {aktion: 'buendnis', ziel: obj.ziel.trim(), ...mitBegruendung} : null;
    case 'nichts':
      return {aktion: 'nichts', ...mitBegruendung};
  }
}

/** Baut den Prompt auf dem Server (gleicher Aufbau wie src/europa/ki/lage.ts). */
export function baueKiPrompt(lage: Lagebericht): string {
  const einheitenListe = (['infantry', 'tank', 'artillery', 'aircraft', 'battleship'] as const)
    .map((typ) => `${typ} (${UNIT_DEFS[typ].name})`)
    .join(', ');
  return [
    `Du bist der Oberbefehlshaber von ${lage.name} im Strategiespiel "Europa-Krone". Ziel: Europa beherrschen und alle anderen Nationen ausschalten.`,
    '',
    'Lagebericht (JSON):',
    JSON.stringify(lage),
    '',
    'Erlaubte Aktionen (genau eine wählen):',
    '- rekrutieren: Einheiten in einer eigenen Stadt bauen; Felder: stadt (eigene Stadt-ID), typ, anzahl (1 bis 100)',
    `- angreifen: fremde Stadt angreifen; Felder: von (eigene Stadt-ID mit genug Einheiten), ziel (fremde Stadt-ID), typ, anzahl (1 bis vorhandene Einheiten). Bei Frieden wird zuerst Krieg erklärt (kostet ${PP_COST_DECLARE_WAR} politische Macht)`,
    '- verteidigen: Verteidigung einer eigenen Stadt ausbauen; Felder: stadt (eigene Stadt-ID)',
    '- frieden: einem Kriegsgegner Frieden anbieten; Feld: ziel (Land-ID)',
    '- buendnis: einem Land im Frieden ein Bündnis anbieten; Feld: ziel (Land-ID)',
    '- nichts: nichts tun',
    '',
    `Einheitentypen: ${einheitenListe}.`,
    'Regeln:',
    '- Nutze nur IDs aus dem Lagebericht. Städte immer als Stadt-ID angeben, Länder als Land-ID.',
    '- Greife nur an, wenn deine Kraft reicht (siehe schwach und hinweise). Verteidige bedrohte Städte zuerst.',
    '- Rekrutiere nur, wenn Geld und Mannstärke reichen. Baue nicht sinnlos, wenn du im Krieg unterlegen bist.',
    '- Antworte NUR mit genau einem JSON-Objekt, ohne Erklärung und ohne Codeblock.',
    '- Die optionale Begründung "begruendung" ist höchstens 200 Zeichen lang und ein kurzer Satz.',
    '',
    'Beispiele:',
    '{"aktion":"rekrutieren","stadt":"<eigene-stadt-id>","typ":"tank","anzahl":2,"begruendung":"Wir brauchen Panzer an der Front."}',
    '{"aktion":"angreifen","von":"<eigene-stadt-id>","ziel":"<fremde-stadt-id>","typ":"infantry","anzahl":8,"begruendung":"Der Nachbar ist schwach."}',
    '{"aktion":"verteidigen","stadt":"<eigene-stadt-id>","begruendung":"Die Stadt ist bedroht."}',
    '{"aktion":"frieden","ziel":"<land-id>","begruendung":"Wir sind unterlegen."}',
    '{"aktion":"buendnis","ziel":"<land-id>","begruendung":"Sichert unsere Flanke."}',
    '{"aktion":"nichts","begruendung":"Kein sinnvoller Zug."}',
  ].join('\n');
}

export interface KiAnbieter {
  id: 'groq' | 'gemini' | 'openrouter';
  name: string;
  art: 'openai' | 'gemini';
  basis: string;
  modell: string;
  envName: 'GROQ_API_KEY' | 'GEMINI_API_KEY' | 'OPENROUTER_API_KEY';
}

/** Feste Reihenfolge = Fallback-Kette. Keine Schluessel hier, nur Namen der Umgebungsvariablen. */
export const KI_ANBIETER: readonly KiAnbieter[] = [
  {
    id: 'groq',
    name: 'Groq',
    art: 'openai',
    basis: 'https://api.groq.com/openai/v1',
    modell: 'qwen/qwen3.8-27b',
    envName: 'GROQ_API_KEY',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    art: 'gemini',
    basis: 'https://generativelanguage.googleapis.com/v1beta',
    modell: 'gemini-3.8-flash',
    envName: 'GEMINI_API_KEY',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    art: 'openai',
    basis: 'https://openrouter.ai/api/v1',
    modell: 'openrouter/free',
    envName: 'OPENROUTER_API_KEY',
  },
];

/** Zeitlimit je Anbieter in Millisekunden. */
export const KI_ANBIETER_TIMEOUT_MS = 4_000;
/** Harte Obergrenze fuer den Request-Body in Bytes. */
export const KI_BODY_MAX_BYTES = 32_768;
/** Harte Obergrenze fuer die Antwortgroesse eines Anbieters in Bytes. */
export const KI_ANTWORT_MAX_BYTES = 32_768;
/** Harte Obergrenze fuer die Lage als JSON in Zeichen. */
export const KI_LAGE_MAX_ZEICHEN = 16_000;
/** Hoechstens so viele Anfragen pro Aufrufer (IP) in einer Minute. */
export const KI_BREMSE_MAX_PRO_MINUTE = 20;
/** Zeitfenster der Bremse in Millisekunden. */
export const KI_BREMSE_FENSTER_MS = 60_000;

export interface KiServerOptionen {
  /** Fuer Tests: eigene fetch-Funktion. */
  fetch?: typeof fetch;
  /** Zeitlimit je Anbieter; Standard 4000 ms. */
  timeoutMs?: number;
  /** Fuer Tests: eigene Umgebungsvariablen statt process.env. */
  env?: Record<string, string | undefined>;
  /** Fuer Tests: eigene Uhr in Millisekunden. */
  jetzt?: () => number;
  /** Fuer Tests: maximale Anfragen je Aufrufer und Minute. */
  maxAnfragenProMinute?: number;
  maxAntwortBytes?: number;
}

type AnbieterErgebnis =
  | {ok: true; text: string}
  | {ok: false; grund: string};

// --- Bremse pro Aufrufer (IP) ---
const bremsSpuren = new Map<string, number[]>();

/** Setzt die Bremse zurueck (nur fuer Tests). */
export function kiBremseZuruecksetzen(): void {
  bremsSpuren.clear();
}

function aufruferIp(req: VercelApiRequest): string {
  const vorwaerts = req.headers['x-forwarded-for'];
  const roh = Array.isArray(vorwaerts) ? vorwaerts[0] : vorwaerts;
  if (typeof roh === 'string' && roh.trim()) {
    return roh.split(',')[0].trim().slice(0, 80);
  }
  const echt = req.headers['x-real-ip'];
  const echtRoh = Array.isArray(echt) ? echt[0] : echt;
  if (typeof echtRoh === 'string' && echtRoh.trim()) return echtRoh.trim().slice(0, 80);
  const socket = (req as {socket?: {remoteAddress?: string}}).socket;
  return (socket?.remoteAddress ?? 'unbekannt').slice(0, 80);
}

function bremsePruefen(
  ip: string,
  jetzt: number,
  maximum: number,
): {erlaubt: true} | {erlaubt: false; warteMs: number} {
  const grenze = jetzt - KI_BREMSE_FENSTER_MS;
  const liste = (bremsSpuren.get(ip) ?? []).filter((zeit) => zeit > grenze);
  if (liste.length >= maximum) {
    const aeltester = liste[0] ?? jetzt;
    bremsSpuren.set(ip, liste);
    return {erlaubt: false, warteMs: Math.max(1_000, aeltester + KI_BREMSE_FENSTER_MS - jetzt)};
  }
  liste.push(jetzt);
  bremsSpuren.set(ip, liste);
  // Alte Eintraege anderer Aufrufer gelegentlich wegraeumen, damit die Map nicht waechst.
  if (bremsSpuren.size > 500) {
    for (const [key, zeiten] of bremsSpuren) {
      const frisch = zeiten.filter((zeit) => zeit > grenze);
      if (frisch.length === 0) bremsSpuren.delete(key);
      else bremsSpuren.set(key, frisch);
    }
  }
  return {erlaubt: true};
}

function sendeJson(res: ServerResponse, status: number, payload: unknown): void {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function leseBody(req: VercelApiRequest, maxBytes: number): Promise<
  | {ok: true; body: unknown}
  | {ok: false; status: number; code: string; grund: string; error: string}
> {
  let roh: unknown = req.body;
  if (roh === undefined) {
    const teile: Buffer[] = [];
    let gesamt = 0;
    try {
      for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        gesamt += buf.length;
        if (gesamt > maxBytes) {
          return {ok: false, status: 413, code: 'BODY_TOO_LARGE', grund: 'body_too_large', error: 'Anfrage ist zu gross.'};
        }
        teile.push(buf);
      }
    } catch {
      return {ok: false, status: 400, code: 'INVALID_BODY', grund: 'invalid_body', error: 'Anfrage konnte nicht gelesen werden.'};
    }
    const text = Buffer.concat(teile).toString('utf8');
    if (!text.trim()) {
      return {ok: false, status: 400, code: 'EMPTY_BODY', grund: 'empty_body', error: 'Anfrage-Body fehlt.'};
    }
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      return {ok: false, status: 413, code: 'BODY_TOO_LARGE', grund: 'body_too_large', error: 'Anfrage ist zu gross.'};
    }
    try {
      roh = JSON.parse(text);
    } catch {
      return {ok: false, status: 400, code: 'INVALID_JSON', grund: 'invalid_json', error: 'Anfrage-Body enthaelt kein gueltiges JSON.'};
    }
  } else if (typeof roh === 'string' || Buffer.isBuffer(roh)) {
    const text = roh.toString();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      return {ok: false, status: 413, code: 'BODY_TOO_LARGE', grund: 'body_too_large', error: 'Anfrage ist zu gross.'};
    }
    try {
      roh = JSON.parse(text);
    } catch {
      return {ok: false, status: 400, code: 'INVALID_JSON', grund: 'invalid_json', error: 'Anfrage-Body enthaelt kein gueltiges JSON.'};
    }
  }
  if (roh && typeof roh === 'object' && !Array.isArray(roh)) {
    try {
      if (JSON.stringify(roh).length > maxBytes) {
        return {ok: false, status: 413, code: 'BODY_TOO_LARGE', grund: 'body_too_large', error: 'Anfrage ist zu gross.'};
      }
    } catch {
      return {ok: false, status: 400, code: 'INVALID_BODY', grund: 'invalid_body', error: 'Anfrage konnte nicht gelesen werden.'};
    }
  }
  return {ok: true, body: roh};
}

/** Prueft die kurze Lage grob auf Form und Groesse. Gibt die Lage oder null zurueck. */
export function pruefeLage(wert: unknown): Lagebericht | null {
  if (!wert || typeof wert !== 'object' || Array.isArray(wert)) return null;
  const lage = wert as Record<string, unknown>;
  if (typeof lage.landId !== 'string' || lage.landId.trim().length === 0 || lage.landId.length > 40) return null;
  if (typeof lage.name !== 'string' || lage.name.trim().length === 0 || lage.name.length > 120) return null;
  if (!Array.isArray(lage.eigeneStaedte)) return null;
  if (!Array.isArray(lage.nachbarn)) return null;
  if (!Array.isArray(lage.hinweise)) return null;
  let groesse = 0;
  try {
    groesse = JSON.stringify(lage).length;
  } catch {
    return null;
  }
  if (groesse > KI_LAGE_MAX_ZEICHEN) return null;
  // Ergänzt fehlende Pflichtfelder neutral, damit lageZuPrompt nicht bricht.
  return {
    spiel: 'Europa-Krone',
    tick: Number.isFinite(Number(lage.tick)) ? Number(lage.tick) : 0,
    landId: lage.landId.trim(),
    name: lage.name.trim(),
    geld: Number.isFinite(Number(lage.geld)) ? Number(lage.geld) : 0,
    mannstaerke: Number.isFinite(Number(lage.mannstaerke)) ? Number(lage.mannstaerke) : 0,
    politischeMacht: Number.isFinite(Number(lage.politischeMacht)) ? Number(lage.politischeMacht) : 0,
    macht: Number.isFinite(Number(lage.macht)) ? Number(lage.macht) : 0,
    truppen: Number.isFinite(Number(lage.truppen)) ? Number(lage.truppen) : 0,
    eigeneStaedte: lage.eigeneStaedte as Lagebericht['eigeneStaedte'],
    nachbarn: lage.nachbarn as Lagebericht['nachbarn'],
    kriegsgegner: Array.isArray(lage.kriegsgegner) ? (lage.kriegsgegner as string[]) : [],
    kaempfe: Array.isArray(lage.kaempfe) ? (lage.kaempfe as Lagebericht['kaempfe']) : [],
    schwach: Array.isArray(lage.schwach) ? (lage.schwach as Lagebericht['schwach']) : [],
    hinweise: lage.hinweise as string[],
  };
}

function textAusOpenAi(daten: unknown): string | null {
  if (typeof daten !== 'object' || daten === null) return null;
  const choices = (daten as {choices?: unknown}).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const message = (choices[0] as {message?: unknown}).message;
  if (typeof message !== 'object' || message === null) return null;
  const content = (message as {content?: unknown}).content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    const teile = content
      .map((teil) => (typeof teil === 'object' && teil !== null ? (teil as {text?: unknown}).text : null))
      .filter((teil): teil is string => typeof teil === 'string');
    return teile.length > 0 ? teile.join('') : null;
  }
  return null;
}

function textAusGemini(daten: unknown): string | null {
  if (typeof daten !== 'object' || daten === null) return null;
  const candidates = (daten as {candidates?: unknown}).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const content = (candidates[0] as {content?: unknown}).content;
  if (typeof content !== 'object' || content === null) return null;
  const parts = (content as {parts?: unknown}).parts;
  if (!Array.isArray(parts)) return null;
  const teile = parts
    .map((teil) => (typeof teil === 'object' && teil !== null ? (teil as {text?: unknown}).text : null))
    .filter((teil): teil is string => typeof teil === 'string');
  return teile.length > 0 ? teile.join('') : null;
}

/** Liest die Antwort als Text, bricht ab, sobald die harte Obergrenze ueberschritten wird. */
async function leseAntwortText(antwort: Response, maxBytes: number): Promise<string | null> {
  if (!antwort.body) {
    const text = await antwort.text();
    return Buffer.byteLength(text, 'utf8') > maxBytes ? null : text;
  }
  const reader = antwort.body.getReader();
  const teile: Uint8Array[] = [];
  let gesamt = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      if (!value) continue;
      gesamt += value.byteLength;
      if (gesamt > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // Abbruch ist best effort.
        }
        return null;
      }
      teile.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignorieren.
    }
  }
  return Buffer.concat(teile.map((teil) => Buffer.from(teil))).toString('utf8');
}

/** Eine Anfrage an einen Anbieter mit Zeitlimit und Groessenbegrenzung. */
export async function anbieterAnfragen(
  anbieter: KiAnbieter,
  prompt: string,
  schluessel: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  maxAntwortBytes: number,
): Promise<AnbieterErgebnis> {
  const controller = new AbortController();
  let zeitAbgelaufen = false;
  const timer = setTimeout(() => {
    zeitAbgelaufen = true;
    controller.abort();
  }, timeoutMs);
  try {
    let url: string;
    let init: RequestInit;
    if (anbieter.art === 'gemini') {
      url = `${anbieter.basis}/models/${anbieter.modell}:generateContent`;
      init = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': schluessel,
        },
        body: JSON.stringify({
          contents: [{role: 'user', parts: [{text: prompt}]}],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 400,
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      };
    } else {
      url = `${anbieter.basis}/chat/completions`;
      const koerper: Record<string, unknown> = {
        model: anbieter.modell,
        messages: [
          {role: 'system', content: 'Du antwortest ausschliesslich mit einem einzelnen gueltigen JSON-Objekt.'},
          {role: 'user', content: prompt},
        ],
        temperature: 0.1,
        max_tokens: 400,
      };
      if (anbieter.id === 'groq') koerper.response_format = {type: 'json_object'};
      init = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${schluessel}`,
        },
        body: JSON.stringify(koerper),
        signal: controller.signal,
      };
    }

    const antwort = await fetchImpl(url, init);
    if (!antwort) return {ok: false, grund: 'network'};
    const status = typeof antwort.status === 'number' ? antwort.status : 500;
    if (status === 429) return {ok: false, grund: 'http_429'};
    if (status < 200 || status >= 300) return {ok: false, grund: `http_${status}`};
    const text = await leseAntwortText(antwort, maxAntwortBytes);
    if (text === null) return {ok: false, grund: 'too_large'};
    let daten: unknown;
    try {
      daten = JSON.parse(text);
    } catch {
      return {ok: false, grund: 'invalid_json'};
    }
    const inhalt = anbieter.art === 'gemini' ? textAusGemini(daten) : textAusOpenAi(daten);
    if (typeof inhalt !== 'string' || inhalt.trim().length === 0) return {ok: false, grund: 'empty'};
    return {ok: true, text: inhalt};
  } catch (error) {
    if (zeitAbgelaufen || (error instanceof Error && error.name === 'AbortError')) {
      return {ok: false, grund: 'timeout'};
    }
    return {ok: false, grund: 'network'};
  } finally {
    clearTimeout(timer);
  }
}

export interface KetteErgebnis {
  aktion: Aktion | null;
  /** Grund je versuchtem Anbieter (nur fuer Fehlersuche, keine Schluessel). */
  gruende: Record<string, string>;
  /** Wie viele Anbieter ueberhaupt einen Schluessel hatten. */
  konfiguriert: number;
}

/** Fragt die Anbieter der Reihe nach; liefert die erste gueltige, gepruefte Aktion. */
export async function frageAnbieterKette(
  prompt: string,
  optionen: KiServerOptionen = {},
): Promise<KetteErgebnis> {
  const env = optionen.env ?? process.env;
  const fetchImpl = optionen.fetch ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const timeoutMs = optionen.timeoutMs ?? KI_ANBIETER_TIMEOUT_MS;
  const maxAntwortBytes = optionen.maxAntwortBytes ?? KI_ANTWORT_MAX_BYTES;
  const gruende: Record<string, string> = {};
  let konfiguriert = 0;
  for (const anbieter of KI_ANBIETER) {
    const schluessel = env[anbieter.envName]?.trim();
    if (!schluessel) {
      gruende[anbieter.id] = 'kein_schluessel';
      continue;
    }
    konfiguriert += 1;
    if (!fetchImpl) {
      gruende[anbieter.id] = 'network';
      continue;
    }
    const ergebnis = await anbieterAnfragen(anbieter, prompt, schluessel, fetchImpl, timeoutMs, maxAntwortBytes);
    if (!ergebnis.ok) {
      gruende[anbieter.id] = ergebnis.grund;
      continue;
    }
    const aktion = parseKiAktion(ergebnis.text);
    if (!aktion) {
      gruende[anbieter.id] = 'ungueltige_aktion';
      continue;
    }
    gruende[anbieter.id] = 'ok';
    return {aktion, gruende, konfiguriert};
  }
  return {aktion: null, gruende, konfiguriert};
}

function redigiere(text: string, env: Record<string, string | undefined>): string {
  let ergebnis = text.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [KEY]');
  for (const name of ['GROQ_API_KEY', 'GEMINI_API_KEY', 'OPENROUTER_API_KEY']) {
    const wert = env[name]?.trim();
    if (wert && wert.length >= 8) ergebnis = ergebnis.split(wert).join('[KEY]');
  }
  return ergebnis.slice(0, 300);
}

/**
 * Handler fuer POST /api/ki. Nimmt {lage} als JSON, prueft die Lage, baut den Prompt
 * auf dem Server und liefert {ok:true, aktion} oder eine klare JSON-Fehlermeldung.
 * Wirft nie.
 */
export async function handleEuropaKi(
  req: VercelApiRequest,
  res: ServerResponse,
  optionen: KiServerOptionen = {},
): Promise<void> {
  const env = optionen.env ?? process.env;
  const jetzt = optionen.jetzt ?? (() => Date.now());
  try {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      sendeJson(res, 405, {
        ok: false,
        code: 'METHOD_NOT_ALLOWED',
        grund: 'method_not_allowed',
        error: 'Nur POST ist erlaubt.',
      });
      return;
    }

    const ip = aufruferIp(req);
    const maximum = optionen.maxAnfragenProMinute ?? KI_BREMSE_MAX_PRO_MINUTE;
    const bremse = bremsePruefen(ip, jetzt(), maximum);
    if (!bremse.erlaubt) {
      const sekunden = Math.ceil(bremse.warteMs / 1000);
      res.setHeader('Retry-After', String(sekunden));
      sendeJson(res, 429, {
        ok: false,
        code: 'RATE_LIMITED',
        grund: 'rate_limited',
        error: `Zu viele Anfragen. Bitte warte ${sekunden} Sekunden.`,
      });
      return;
    }

    const gelesen = await leseBody(req, KI_BODY_MAX_BYTES);
    if (!gelesen.ok) {
      sendeJson(res, gelesen.status, {
        ok: false,
        code: gelesen.code,
        grund: gelesen.grund,
        error: gelesen.error,
      });
      return;
    }
    const body = gelesen.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      sendeJson(res, 400, {
        ok: false,
        code: 'INVALID_BODY',
        grund: 'invalid_body',
        error: 'Anfrage muss ein JSON-Objekt mit "lage" sein.',
      });
      return;
    }
    const lage = pruefeLage((body as {lage?: unknown}).lage);
    if (!lage) {
      sendeJson(res, 400, {
        ok: false,
        code: 'INVALID_LAGE',
        grund: 'invalid_lage',
        error: 'Die Lage fehlt oder ist ungueltig.',
      });
      return;
    }

    const prompt = baueKiPrompt(lage);
    const ergebnis = await frageAnbieterKette(prompt, optionen);
    if (ergebnis.aktion) {
      sendeJson(res, 200, {ok: true, aktion: ergebnis.aktion});
      return;
    }
    if (ergebnis.konfiguriert === 0) {
      sendeJson(res, 503, {
        ok: false,
        code: 'KI_NOT_CONFIGURED',
        grund: 'not_configured',
        error: 'Kein KI-Anbieter konfiguriert. Der Regel-Bot uebernimmt.',
      });
      return;
    }
    const versuchte = Object.values(ergebnis.gruende).filter((grund) => grund !== 'kein_schluessel');
    const alleGedrosselt = versuchte.length > 0 && versuchte.every((grund) => grund === 'http_429');
    if (alleGedrosselt) {
      sendeJson(res, 429, {
        ok: false,
        code: 'KI_RATE_LIMITED',
        grund: 'provider_rate_limited',
        error: 'Alle KI-Anbieter drosseln gerade (429). Der Regel-Bot uebernimmt.',
        anbieter: ergebnis.gruende,
      });
      return;
    }
    sendeJson(res, 502, {
      ok: false,
      code: 'KI_UNAVAILABLE',
      grund: 'no_valid_answer',
      error: 'Keine gueltige KI-Antwort erhalten. Der Regel-Bot uebernimmt.',
      anbieter: ergebnis.gruende,
    });
  } catch (error) {
    const nachricht = error instanceof Error ? error.message : 'Unbekannter Fehler.';
    console.error('[Europa KI] Unerwarteter Fehler:', redigiere(nachricht, env));
    sendeJson(res, 500, {
      ok: false,
      code: 'KI_INTERNAL_ERROR',
      grund: 'internal_error',
      error: 'Interner Fehler im KI-Server. Der Regel-Bot uebernimmt.',
    });
  }
}
