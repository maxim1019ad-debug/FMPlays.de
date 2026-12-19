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
  /** Gemessene Antwortzeit der Abfrage in ms (null = unbekannt). */
  pingMs?: number | null;
  /** Spielmodus des Raums (für die Serverliste). */
  mode?: string;
}

export interface PublicRoomDef {
  id: PublicRoomId;
  /** Kurzer Name für die Lobby (z. B. „Public 1“). */
  name: string;
  /** Ausgeschriebener Name für die Serverliste (z. B. „Neon Bay Public 1“). */
  title: string;
  /** Spielmodus für die Serverliste. */
  mode: string;
  /** Fester Raumcode (PeerJS-ID wird daraus abgeleitet). */
  code: string;
  maxPlayers: number;
}

/** Öffentliche Räume sind größer als private (bis 8 Spieler inkl. Host). */
export const PUBLIC_MAX_PLAYERS = 8;

export const PUBLIC_ROOMS: readonly PublicRoomDef[] = [
  { id: 'public-1', name: 'Public 1', title: 'Neon Bay Public 1', mode: 'Freies Spiel', code: 'PUBLIC-1', maxPlayers: PUBLIC_MAX_PLAYERS },
  { id: 'public-2', name: 'Public 2', title: 'Neon Bay Public 2', mode: 'Rennen & Coop', code: 'PUBLIC-2', maxPlayers: PUBLIC_MAX_PLAYERS },
  { id: 'public-3', name: 'Public 3', title: 'Neon Bay Public 3', mode: 'Stadt-Tour', code: 'PUBLIC-3', maxPlayers: PUBLIC_MAX_PLAYERS },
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

export type PublicRoomCounts = Record<string, PublicRoomInfo | null>;

/** Beschreibt einen Eintrag der Serverliste (Name, Modus, Spielerzahl, Ping). */
export function describePublicRoomRow(
  room: PublicRoomDef,
  info: PublicRoomInfo | null | undefined,
  loading = false,
): { name: string; mode: string; players: string; ping: string; canJoin: boolean } {
  const mode = info?.mode ?? room.mode;
  if (loading && !info) {
    return { name: room.title, mode, players: 'Spieler werden geladen …', ping: '…', canJoin: true };
  }
  if (!info) {
    return { name: room.title, mode, players: `0/${room.maxPlayers} Spieler · frei`, ping: 'frei', canJoin: true };
  }
  const access = info.access === 'code' ? 'nur mit Code' : 'offen';
  const pingMs = typeof info.pingMs === 'number' && Number.isFinite(info.pingMs) ? Math.max(0, Math.round(info.pingMs)) : null;
  const ping = pingMs === null ? 'Ping unbekannt' : `${pingMs} ms`;
  return {
    name: room.title,
    mode,
    players: `${info.players}/${info.maxPlayers} Spieler · ${access}`,
    ping,
    canJoin: info.access === 'open' && info.players < info.maxPlayers,
  };
}

/**
 * Wählt den nächsten freien öffentlichen Raum für „Schnell beitreten“:
 * bevorzugt einen Raum mit freien Plätzen, in dem schon Spieler sind (damit man sich trifft),
 * sonst den ersten freien Raum. null = alle voll oder nur mit Code.
 */
export function pickAutoJoinRoom(counts: PublicRoomCounts | null): PublicRoomDef | null {
  let best: PublicRoomDef | null = null;
  let bestPlayers = -1;
  for (const room of PUBLIC_ROOMS) {
    const info = counts?.[room.id] ?? null;
    if (info) {
      if (info.access !== 'open') continue;
      if (info.players >= info.maxPlayers) continue;
      if (info.players > bestPlayers) {
        best = room;
        bestPlayers = info.players;
      }
    } else if (best === null) {
      // Freier Raum (kein Host): nur nehmen, wenn kein belebterer Raum gefunden wird.
      best = room;
      bestPlayers = Math.max(bestPlayers, 0);
    }
  }
  return best;
}

/** Andere öffentliche Räume zum Wechseln (ohne den aktuellen). */
export function otherPublicRooms(currentId: string | null): PublicRoomDef[] {
  return PUBLIC_ROOMS.filter((room) => room.id !== currentId);
}

export type PingQuality = 'host' | 'good' | 'ok' | 'bad' | 'unknown';

/** Verbindungsqualität aus der Ping-Zeit (ms). */
export function pingQuality(latencyMs: number | null, role: 'host' | 'client' | null): PingQuality {
  if (role === 'host') return 'host';
  if (latencyMs === null || !Number.isFinite(latencyMs) || latencyMs < 0) return 'unknown';
  if (latencyMs <= 120) return 'good';
  if (latencyMs <= 300) return 'ok';
  return 'bad';
}

/** Einfache deutsche Beschriftung der Verbindungsqualität. */
export function pingQualityLabel(quality: PingQuality): string {
  switch (quality) {
    case 'host':
      return 'Host';
    case 'good':
      return 'gut';
    case 'ok':
      return 'mittel';
    case 'bad':
      return 'schlecht';
    default:
      return 'wird gemessen';
  }
}
