/**
 * Raumcodes für Web-GTA-Multiplayer: 6 Zeichen, ohne I/O/0/1 (leicht zu lesen und vorzulesen).
 * Reine Logik ohne DOM/Three – direkt testbar.
 */

import { isPublicRoomCode } from './publicRooms.ts';

/** 32 eindeutige Zeichen: A–Z ohne I und O, Ziffern 2–9. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

/** Erzeugt einen zufälligen Raumcode (ohne Modulo-Verzerrung). */
export function generateRoomCode(random: () => number = Math.random): string {
  const alphabet = ROOM_CODE_ALPHABET;
  const limit = Math.floor(256 / alphabet.length) * alphabet.length;
  let code = '';
  while (code.length < ROOM_CODE_LENGTH) {
    const value = Math.floor(random() * 256);
    if (value >= limit) continue;
    code += alphabet[value % alphabet.length]!;
  }
  return code;
}

/** Macht aus Benutzereingaben die kanonische Code-Form (Großbuchstaben, ohne Leerzeichen/Bindestriche). */
export function normalizeRoomCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[\s\-_]+/g, '')
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, ROOM_CODE_LENGTH);
}

/** Prüft einen bereits normalisierten Code. */
export function isValidRoomCode(code: string): boolean {
  if (code.length !== ROOM_CODE_LENGTH) return false;
  for (const char of code) {
    if (!ROOM_CODE_ALPHABET.includes(char)) return false;
  }
  return true;
}

/**
 * Baut den Einladungslink `/webgta?mp=CODE`. Bestehende Query-Parameter bleiben erhalten,
 * ein alter `mp`-Parameter wird ersetzt.
 */
export function buildInviteUrl(baseUrl: string, code: string): string {
  const publicCode = code.trim().toUpperCase();
  const normalized = isPublicRoomCode(publicCode) ? publicCode : normalizeRoomCode(code);
  const fallback = 'https://fmplays.de/webgta';
  try {
    const url = new URL(baseUrl || fallback);
    url.searchParams.set('mp', normalized);
    url.hash = '';
    return url.toString();
  } catch {
    return `${fallback}?mp=${encodeURIComponent(normalized)}`;
  }
}

/** Liest `?mp=CODE` aus einer URL (oder einem Query-String) und liefert einen gültigen Code oder null. */
export function readRoomCodeFromUrl(url: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url, 'https://fmplays.de');
    const raw = parsed.searchParams.get('mp');
    if (!raw) return null;
    return resolveRoomCodeParam(raw);
  } catch {
    const match = /[?&]mp=([^&#]+)/i.exec(url);
    if (!match) return null;
    return resolveRoomCodeParam(decodeURIComponent(match[1]!));
  }
}

function resolveRoomCodeParam(raw: string): string | null {
  const upper = raw.trim().toUpperCase();
  if (isPublicRoomCode(upper)) return upper;
  const code = normalizeRoomCode(raw);
  return isValidRoomCode(code) ? code : null;
}

/** Entfernt `mp` aus der aktuellen URL (nach dem Beitritt), ohne die Seite neu zu laden. */
export function stripRoomCodeFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.searchParams.delete('mp');
    return parsed.toString();
  } catch {
    return url.replace(/([?&])mp=[^&#]*(&?)/i, (_all, prefix: string, suffix: string) => {
      if (prefix === '?' && suffix === '&') return '?';
      if (prefix === '&') return suffix === '&' ? '&' : '';
      return '';
    });
  }
}
