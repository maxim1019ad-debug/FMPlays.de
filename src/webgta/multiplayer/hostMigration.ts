import type { ClosedCode, PlayerInfo } from './protocol.ts';

/**
 * Reine Logik für Host-Wechsel und Wiederverbinden (ohne DOM/Netzwerk, direkt testbar).
 * Wenn der Host unerwartet wegfällt, übernimmt der Spieler mit der kleinsten Peer-ID
 * (alphabetisch) den Raum. Alle anderen versuchen, sich neu zum Host zu verbinden.
 */

/** Wartezeiten bis zum nächsten Verbindungsversuch (ms). */
export const RECONNECT_DELAYS_MS: readonly number[] = [900, 1500, 2500];

/** IDs der verbleibenden Spieler (ohne alten Host), stabil sortiert. */
export function remainingPlayerIds(players: readonly PlayerInfo[], oldHostId: string | null): string[] {
  return players
    .map((player) => player.id)
    .filter((id) => id !== oldHostId)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Bestimmt, welcher Spieler den Raum als Host übernehmen soll (oder null). */
export function electNextHost(players: readonly PlayerInfo[], oldHostId: string | null): string | null {
  return remainingPlayerIds(players, oldHostId)[0] ?? null;
}

/** Soll dieser Client nach dem Host-Verlust selbst Host werden? */
export function shouldTakeOverHost(
  selfId: string,
  players: readonly PlayerInfo[],
  oldHostId: string | null,
): boolean {
  if (!selfId) return false;
  return electNextHost(players, oldHostId) === selfId;
}

/**
 * Baut die Spielerliste für den neuen Host: alter Host raus, neuer Host bekommt die feste
 * Host-Peer-ID und steht wieder an erster Stelle. Alle übrigen bleiben mit ihren Daten.
 */
export function resumePlayersForHost(
  players: readonly PlayerInfo[],
  oldHostId: string | null,
  newHostOldId: string,
  newHostPeerId: string,
  newHostProfile: { name: string; model: PlayerInfo['model']; color: number },
): PlayerInfo[] {
  const others = players.filter((player) => player.id !== oldHostId && player.id !== newHostOldId);
  const host: PlayerInfo = {
    id: newHostPeerId,
    name: newHostProfile.name,
    model: newHostProfile.model,
    color: newHostProfile.color,
    ready: true,
  };
  return [host, ...others.map((player) => ({ ...player }))];
}

/**
 * Muss die Sitzung nach einem unerwarteten Verbindungsabriss weiterlaufen (Host-Wechsel/Reconnect)?
 * Bei freiwilligem Verlassen, Kick oder bewusstem Schließen des Raums nein.
 */
export function shouldAttemptHostRecovery(
  code: ClosedCode,
  role: 'host' | 'client',
  playerCount: number,
): boolean {
  if (role !== 'client') return false;
  if (code !== 'host-lost') return false;
  return playerCount > 0;
}

/** Einfacher Text für Spieler (einfaches Deutsch). */
export function recoverStatusText(willHost: boolean): string {
  return willHost
    ? 'Der Host ist weg. Du übernimmst den Raum …'
    : 'Der Host ist weg. Neuer Host wird gesucht …';
}
