// Speichern, Laden, Autosave und Hilfe-Merkung fuer Europa-Krone (ohne DOM).
// Baut auf dem Format aus storage.ts auf und ergaenzt Datum und Player-Land.
import {deserializeGame, serializeGame} from '../core/state';
import {GAME_SAVE_VERSION, begrenzeMeldungen, type GameState} from '../core/types';
import {SAVE_KEY, type StorageLike} from './storage';
import {sanitizeVerlauf, type VerlaufPunkt} from '../statistik/verlauf';
import {hatErfolgsKennung} from '../statistik/erfolge';
import {normalisiereStand, type TutorialStand} from '../tutorial/stand';
import {ergaenzeSeeNachbarn} from './setup';

/** Abstand des automatischen Speicherns: 30 Sekunden. */
export const AUTOSAVE_MS = 30_000;
/** Schluessel fuer die einmalige Hilfe beim ersten Spiel. */
export const HILFE_KEY = 'europa-krone.hilfe';
/** So viele Ereignisse werden im Spielstand aufbewahrt (die neuesten). */
export const GESPEICHERTE_EREIGNISSE = 60;

export interface SpielstandInfo {
  nationId: string;
  landName: string;
  tag: number;
  /** ISO-Zeitpunkt des Speicherns oder null, wenn nicht vorhanden. */
  gespeichertAm: string | null;
}

export type LadeErgebnis =
  | {status: 'ok'; state: GameState; info: SpielstandInfo; verlauf: VerlaufPunkt[]; tutorial: TutorialStand}
  | {status: 'empty'}
  | {status: 'invalid'; grund: 'version' | 'kaputt'; reason: string; hinweis: string};

/**
 * Baut den Spielstand-Text wie er im localStorage steht (ohne zu speichern).
 * Version, Spieler-Land, Datum, Verlauf, Einstieg und die gekuerzte Ereignisliste stecken darin.
 * Wird auch fuer Teil-Code und Datei-Export benutzt, damit ueberall derselbe Stand steckt.
 */
export function baueSpielstandText(
  state: GameState,
  humanPlayerId: string,
  now: Date = new Date(),
  verlauf: readonly VerlaufPunkt[] = [],
  tutorial: TutorialStand | null = null,
): string {
  const raw = JSON.parse(serializeGame(state)) as Record<string, unknown>;
  raw.savedAt = now.toISOString();
  raw.savedCountry = state.playerNation[humanPlayerId] ?? null;
  // Verlauf additiv im Spielstand (alte Staende ohne Verlauf laden mit leerem Verlauf).
  raw.verlauf = sanitizeVerlauf(verlauf);
  // Einstieg (Tutorial) additiv im Spielstand; alte Staende ohne Feld gelten als fertig.
  raw.tutorial = tutorial ? {...tutorial} : null;
  // Meldungen mit festen Plaetzen je Wichtigkeit (hohe bleiben, max. 60) plus alle
  // Aufgaben- und Erfolgs-Ereignisse (Belohnung/Erfolg nur einmal, auch nach dem Laden).
  const behalten = new Set([
    ...begrenzeMeldungen(state.events, GESPEICHERTE_EREIGNISSE),
    ...state.events.filter((event) => event.aufgabeId !== undefined || hatErfolgsKennung(event)),
  ]);
  raw.events = state.events.filter((event) => behalten.has(event));
  return JSON.stringify(raw);
}

/**
 * Speichert den Spielstand mit Datum und Spieler-Land in localStorage.
 * Version, Spieler-Land, Laender, Staedte, Truppen, Forschungen, Bauauftraege,
 * Tag und die letzten Ereignisse stecken im Zustand.
 */
export function speichereSpielstand(
  storage: StorageLike | null,
  state: GameState,
  humanPlayerId: string,
  now: Date = new Date(),
  verlauf: readonly VerlaufPunkt[] = [],
  tutorial: TutorialStand | null = null,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SAVE_KEY, baueSpielstandText(state, humanPlayerId, now, verlauf, tutorial));
    return true;
  } catch {
    return false;
  }
}

type StandPruefung =
  | {ok: true; state: GameState; info: SpielstandInfo; verlauf: VerlaufPunkt[]; tutorial: TutorialStand}
  | {ok: false; grund: 'version' | 'kaputt'; reason: string};

/** Prueft einen Spielstand-Text (alte Staende werden dabei bereinigt) und liefert die Teile. */
function pruefeSpielstandText(text: string, humanPlayerId: string): StandPruefung {
  let roh: unknown;
  try {
    roh = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return {ok: false, grund: 'kaputt', reason: 'Spielstand ist kein gültiges JSON.'};
  }

  const version = roh && typeof roh === 'object' && !Array.isArray(roh) ? (roh as {version?: unknown}).version : undefined;
  if (typeof version !== 'number' || version !== GAME_SAVE_VERSION) {
    return {ok: false, grund: 'version', reason: `Nicht unterstützte Spielstand-Version: ${String(version)}.`};
  }

  try {
    const state = deserializeGame(text.replace(/^\uFEFF/, ''));
    // v6.9: Seeverbindungen nachtragen (alte Spielstaende kennen das Feld noch nicht).
    ergaenzeSeeNachbarn(state);
    const player = state.players[humanPlayerId];
    const nationId = player ? state.playerNation[humanPlayerId] : undefined;
    const nation = nationId ? state.nations[nationId] : undefined;
    if (!player || !nation || !nationId) {
      throw new Error('Spielstand enthält kein eigenes Land.');
    }
    if (Object.keys(state.cities).length === 0) {
      throw new Error('Spielstand enthält keine Städte.');
    }
    const savedAt = (roh as {savedAt?: unknown}).savedAt;
    const info: SpielstandInfo = {
      nationId,
      landName: nation.name,
      tag: state.tick + 1,
      gespeichertAm: typeof savedAt === 'string' && savedAt.length > 0 ? savedAt : null,
    };
    return {
      ok: true,
      state,
      info,
      verlauf: sanitizeVerlauf((roh as {verlauf?: unknown}).verlauf),
      tutorial: normalisiereStand((roh as {tutorial?: unknown}).tutorial, state.tick),
    };
  } catch (error) {
    return {
      ok: false,
      grund: 'kaputt',
      reason: error instanceof Error ? error.message : 'Spielstand ist ungültig.',
    };
  }
}

/**
 * Laedt einen Spielstand aus Text (z. B. Code oder Datei), ohne Speicher und ohne den
 * laufenden Stand anzufassen. Altdaten werden wie beim Laden aus dem Speicher bereinigt.
 */
export function ladeSpielstandAusText(text: string, humanPlayerId: string): LadeErgebnis {
  if (!text || text.trim().length === 0) {
    return {
      status: 'invalid',
      grund: 'kaputt',
      reason: 'Der Spielstand ist leer.',
      hinweis: 'Der laufende Spielstand bleibt unverändert.',
    };
  }
  const pruefung = pruefeSpielstandText(text, humanPlayerId);
  if (pruefung.ok) {
    return {status: 'ok', state: pruefung.state, info: pruefung.info, verlauf: pruefung.verlauf, tutorial: pruefung.tutorial};
  }
  return {
    status: 'invalid',
    grund: pruefung.grund,
    reason: pruefung.reason,
    hinweis:
      pruefung.grund === 'version'
        ? 'Der Stand gehört zu einer nicht unterstützten Version und kann nicht geladen werden. Der laufende Spielstand bleibt unverändert.'
        : 'Der Stand ist beschädigt und kann nicht geladen werden. Der laufende Spielstand bleibt unverändert.',
  };
}

/**
 * Laedt den Spielstand. Alte Versionen und kaputte Staende werden geloescht
 * und mit einem klaren Hinweis gemeldet (kein Absturz).
 */
export function ladeSpielstand(storage: StorageLike | null, humanPlayerId: string): LadeErgebnis {
  if (!storage) return {status: 'empty'};
  let text: string | null;
  try {
    text = storage.getItem(SAVE_KEY);
  } catch {
    return {status: 'empty'};
  }
  if (!text) return {status: 'empty'};

  const pruefung = pruefeSpielstandText(text, humanPlayerId);
  if (pruefung.ok) {
    return {status: 'ok', state: pruefung.state, info: pruefung.info, verlauf: pruefung.verlauf, tutorial: pruefung.tutorial};
  }
  entferne(storage);
  return {
    status: 'invalid',
    grund: pruefung.grund,
    reason: pruefung.reason,
    hinweis:
      pruefung.grund === 'version'
        ? 'Dein alter Spielstand gehört zu einer älteren Version und wurde verworfen. Starte ein neues Spiel.'
        : 'Ein beschädigter Spielstand wurde verworfen. Starte ein neues Spiel.',
  };
}

function entferne(storage: StorageLike): void {
  try {
    storage.removeItem(SAVE_KEY);
  } catch {
    // Speicher gesperrt: nichts weiter zu tun.
  }
}

/** Datum als TT.MM.JJJJ oder leerer Text, wenn kein gueltiges Datum vorliegt. */
export function formatDatum(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/** Text auf dem Knopf "Weiterspielen": Land, Tag und Datum. */
export function weiterText(info: SpielstandInfo): string {
  const datum = formatDatum(info.gespeichertAm);
  return `${info.landName} · Tag ${info.tag}${datum ? ` · ${datum}` : ''}`;
}

/**
 * Rueckfrage vor "Neues Spiel": null, wenn kein Spielstand ueberschrieben wuerde.
 * Sonst der Text mit Land, Tag und Datum des vorhandenen Spielstands.
 */
export function neuesSpielFrage(info: SpielstandInfo | null): string | null {
  if (!info) return null;
  if (!info.landName) {
    return 'Wirklich neu starten? Dein Spielstand auf diesem Gerät wird überschrieben.';
  }
  const datum = formatDatum(info.gespeichertAm);
  return `Wirklich neu starten? Dein Spielstand „${info.landName} · Tag ${info.tag}${datum ? ` · ${datum}` : ''}“ wird überschrieben.`;
}

export interface AutosaveOptionen {
  intervallMs?: number;
  setIntervalFn?: (fn: () => void, ms: number) => unknown;
  clearIntervalFn?: (id: unknown) => void;
}

/** Startet das automatische Speichern im festen Takt; liefert die Stopp-Funktion. */
export function starteAutosave(speichern: () => void, optionen: AutosaveOptionen = {}): () => void {
  const ms = optionen.intervallMs ?? AUTOSAVE_MS;
  const setzen = optionen.setIntervalFn ?? ((fn, zeit) => setInterval(fn, zeit));
  const loeschen = optionen.clearIntervalFn ?? ((id) => clearInterval(id as ReturnType<typeof setInterval>));
  const id = setzen(() => {
    try {
      speichern();
    } catch {
      // Ein Fehler beim Speichern darf das Spiel nicht stoppen.
    }
  }, ms);
  return () => loeschen(id);
}

/** Wurde die Hilfe beim ersten Spiel schon gezeigt? */
export function hilfeGesehen(storage: StorageLike | null): boolean {
  if (!storage) return true;
  try {
    return storage.getItem(HILFE_KEY) !== null;
  } catch {
    return true;
  }
}

/** Merkt sich, dass die Hilfe gezeigt wurde (danach nie wieder automatisch). */
export function merkeHilfeGesehen(storage: StorageLike | null): void {
  if (!storage) return;
  try {
    storage.setItem(HILFE_KEY, '1');
  } catch {
    // Speicher gesperrt: Hilfe erscheint dann eben noch einmal.
  }
}
