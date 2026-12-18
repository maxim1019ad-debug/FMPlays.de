/**
 * Feste öffentliche Räume für Web GTA (ohne Backend).
 * Der Raumcode ist fest (PUBLIC-1 … PUBLIC-3); der erste Spieler öffnet den Raum als Host,
 * weitere Spieler treten automatisch bei. Reine Logik ohne DOM/Three – direkt testbar.
 */

import type { RoomAccess } from './protocol.ts';

export type PublicRoomId = 'public-1' | 'public-2' | 'public-3';

/** Antwort des Hosts auf eine kurze Spielerzahl-Abfrage (Serverliste). */
export interface PublicRoomInfo {
  players: number;
  maxPlayers: number;
  access: RoomAccess;
}

export interface PublicRoomDef {
  id: PublicRoomId;
  /** Kurzer Name für die Lobby (z. B. „Public 1“). */
  name: string;
  /** Ausgeschriebener Name für die Serverliste (z. B. „Neon Bay Public 1“). */
  title: string;
  /** Fester Raumcode (PeerJS-ID wird daraus abgeleitet). */
  code: string;
  maxPlayers: number;
}

/** Öffentliche Räume sind größer als private (bis 8 Spieler inkl. Host). */
export const PUBLIC_MAX_PLAYERS = 8;

export const PUBLIC_ROOMS: readonly PublicRoomDef[] = [
  { id: 'public-1', name: 'Public 1', title: 'Neon Bay Public 1', code: 'PUBLIC-1', maxPlayers: PUBLIC_MAX_PLAYERS },
  { id: 'public-2', name: 'Public 2', title: 'Neon Bay Public 2', code: 'PUBLIC-2', maxPlayers: PUBLIC_MAX_PLAYERS },
  { id: 'public-3', name: 'Public 3', title: 'Neon Bay Public 3', code: 'PUBLIC-3', maxPlayers: PUBLIC_MAX_PLAYERS },
];

/** Liefert den öffentlichen Raum zur ID (oder null bei unbekannter/privater Eingabe). */
export function publicRoomById(id: string): PublicRoomDef | null {
  return PUBLIC_ROOMS.find((room) => room.id === id) ?? null;
}

/** Liefert den öffentlichen Raum zum exakten festen Code (z. B. „PUBLIC-1“). */
export function publicRoomByCode(code: string): PublicRoomDef | null {
  const upper = typeof code === 'string' ? code.trim().toUpperCase() : '';
  return PUBLIC_ROOMS.find((room) => room.code === upper) ?? null;
}

/** Prüft, ob ein Code ein fester öffentlicher Raumcode ist. */
export function isPublicRoomCode(code: string): boolean {
  return publicRoomByCode(code) !== null;
}

/** Anzeigename in der Lobby: „Public 1“ für öffentliche Räume, sonst der Code. */
export function roomDisplayName(code: string): string {
  return publicRoomByCode(code)?.name ?? code;
}
