// Europa-Krone – Anfrage an die echte KI (nur Browser-fetch, kein Server).
// Reihenfolge: erst Groq, dann Gemini, dann OpenRouter. Das erste gueltige Ergebnis gewinnt.
// Faellt ein Anbieter 3 Mal in Folge aus, pausiert er 60 Sekunden.
import {KI_ANBIETER, type KiAnbieter} from './schluessel';
import {parseAktion} from './aktion';
import type {Aktion} from './typen';

/** Zeitlimit je Anbieter in Millisekunden. */
export const ECHTE_KI_TIMEOUT_MS = 4_000;
/** So viele Fehler in Folge, bis ein Anbieter pausiert. */
export const ECHTE_KI_FEHLER_BIS_PAUSE = 3;
/** Pause fuer einen Anbieter nach 3 Fehlern in Folge. */
export const ECHTE_KI_PAUSE_MS = 60_000;

export interface AnfrageOptionen {
  /** Fuer Tests: eigene fetch-Funktion. Standard ist window.fetch/globalThis.fetch. */
  fetch?: typeof fetch;
  /** Zeitlimit je Anbieter; Standard 4000 ms. */
  timeoutMs?: number;
  /** Fuer Tests: eigene Uhr in Millisekunden. */
  jetzt?: () => number;
}

interface AnbieterZustand {
  fehlerInFolge: number;
  pauseBis: number;
}

const anbieterZustand = new Map<string, AnbieterZustand>();
const aktiveController = new Set<AbortController>();
let abbruchStand = 0;

function zustandFuer(name: string): AnbieterZustand {
  let zustand = anbieterZustand.get(name);
  if (!zustand) {
    zustand = {fehlerInFolge: 0, pauseBis: 0};
    anbieterZustand.set(name, zustand);
  }
  return zustand;
}

/** Setzt Fehlerzaehler und Pausen aller Anbieter zurueck (nur fuer Tests). */
export function echteKiAnbieterZuruecksetzen(): void {
  anbieterZustand.clear();
  abbruchStand += 1;
  for (const controller of aktiveController) controller.abort();
  aktiveController.clear();
}

/** Bricht alle laufenden Anfragen ab (z. B. wenn der Schalter auf aus geht). */
export function brichAlleKiAnfragenAb(): void {
  abbruchStand += 1;
  for (const controller of aktiveController) controller.abort();
  aktiveController.clear();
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

/** Eine Anfrage an einen Anbieter mit Zeitlimit. Liefert Rohtext oder null bei jedem Fehler. */
export async function anbieterAnfragen(
  anbieter: KiAnbieter,
  prompt: string,
  fetchImpl: typeof fetch,
  timeoutMs: number = ECHTE_KI_TIMEOUT_MS,
): Promise<string | null> {
  const controller = new AbortController();
  aktiveController.add(controller);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    let url: string;
    let init: RequestInit;
    if (anbieter.art === 'gemini') {
      url = `${anbieter.basis}/models/${anbieter.modell}:generateContent`;
      init = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': anbieter.schluessel,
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
      if (anbieter.name === 'Groq') koerper.response_format = {type: 'json_object'};
      init = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${anbieter.schluessel}`,
        },
        body: JSON.stringify(koerper),
        signal: controller.signal,
      };
    }

    const zeitlimit = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('Zeitlimit erreicht'));
      }, timeoutMs);
    });
    const antwort = await Promise.race([fetchImpl(url, init), zeitlimit]);
    if (!antwort || !antwort.ok) return null;
    const daten: unknown = await antwort.json();
    return anbieter.art === 'gemini' ? textAusGemini(daten) : textAusOpenAi(daten);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    aktiveController.delete(controller);
  }
}

/**
 * Fragt die echte KI. Probiert die Anbieter der Reihe nach; liefert die erste gueltige Aktion.
 * Anbieter mit 3 Fehlern in Folge werden 60 s uebersprungen.
 * Bei Ausfall (Fehler, Zeitlimit, kaputtes JSON, kein Schluessel) kommt null zurueck.
 */
export async function frageEchteKi(prompt: string, optionen: AnfrageOptionen = {}): Promise<Aktion | null> {
  const fetchImpl =
    optionen.fetch ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  if (!fetchImpl) return null;
  const timeoutMs = optionen.timeoutMs ?? ECHTE_KI_TIMEOUT_MS;
  const jetzt = optionen.jetzt ?? (() => Date.now());
  for (const anbieter of KI_ANBIETER) {
    if (!anbieter.schluessel) continue;
    const zustand = zustandFuer(anbieter.name);
    if (jetzt() < zustand.pauseBis) continue;

    const vorher = abbruchStand;
    const text = await anbieterAnfragen(anbieter, prompt, fetchImpl, timeoutMs);
    // Abbruch durch Schalter aus: kein Fehler des Anbieters, sofort aufhoeren.
    if (abbruchStand !== vorher) return null;

    const aktion = text === null ? null : parseAktion(text);
    if (aktion) {
      zustand.fehlerInFolge = 0;
      zustand.pauseBis = 0;
      return aktion;
    }
    zustand.fehlerInFolge += 1;
    if (zustand.fehlerInFolge >= ECHTE_KI_FEHLER_BIS_PAUSE) {
      zustand.pauseBis = jetzt() + ECHTE_KI_PAUSE_MS;
    }
  }
  return null;
}
