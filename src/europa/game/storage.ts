// Speichern und Laden des Spielstands im localStorage (mit Versionspruefung).
import {deserializeGame, serializeGame} from '../core/state';
import type {GameState} from '../core/types';

export const SAVE_KEY = 'europa-krone.save';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type LoadResult =
  | {status: 'ok'; state: GameState}
  | {status: 'empty'}
  | {status: 'invalid'; reason: string};

/** Speichert den Spielstand; false, wenn der Speicher voll oder gesperrt ist. */
export function saveGame(storage: StorageLike | null, state: GameState): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SAVE_KEY, serializeGame(state));
    return true;
  } catch {
    return false;
  }
}

/**
 * Laedt den Spielstand. Prueft Version und Pflichtfelder ueber deserializeGame und
 * stellt sicher, dass der menschliche Spieler und seine Nation im Stand vorkommen.
 * Kaputte oder veraltete Staende werden geloescht.
 */
export function loadGame(storage: StorageLike | null, humanPlayerId: string): LoadResult {
  if (!storage) return {status: 'empty'};
  let raw: string | null;
  try {
    raw = storage.getItem(SAVE_KEY);
  } catch {
    return {status: 'empty'};
  }
  if (!raw) return {status: 'empty'};
  try {
    const state = deserializeGame(raw);
    const player = state.players[humanPlayerId];
    const nationId = player ? state.playerNation[humanPlayerId] : undefined;
    const nation = nationId ? state.nations[nationId] : undefined;
    if (!player || !nation) {
      throw new Error('Spielstand enthält kein eigenes Land.');
    }
    if (Object.keys(state.cities).length === 0) {
      throw new Error('Spielstand enthält keine Städte.');
    }
    return {status: 'ok', state};
  } catch (error) {
    try {
      storage.removeItem(SAVE_KEY);
    } catch {
      // Speicher gesperrt: nichts weiter zu tun.
    }
    return {status: 'invalid', reason: error instanceof Error ? error.message : 'Spielstand ist ungültig.'};
  }
}

export function clearSave(storage: StorageLike | null): void {
  if (!storage) return;
  try {
    storage.removeItem(SAVE_KEY);
  } catch {
    // ignorieren
  }
}
