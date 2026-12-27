/** Admin-only flag: true unless the value is explicitly turned off. */
function parseAdminOnlyFlag(raw: string | undefined): boolean {
  const v = (raw ?? '').trim().toLowerCase();
  return !(v === 'false' || v === '0' || v === 'off' || v === 'no');
}

/** Art eines Eintrags: nur echte Spiele bekommen eine Download-Karte. */
export type PortalGameArt = 'game' | 'app';

/** Welches Download-Bauwerk erzeugt das ZIP? */
export type DownloadBuild = 'europa' | 'subway';

export interface PortalGameDownload {
  /** Dateiname unter public/downloads/ */
  zipFile: string;
  /** Ordnername nach dem Entpacken */
  folder: string;
  /** Bauwerk im Download-Skript */
  build: DownloadBuild;
}

export interface PortalGameEntry {
  id: string;
  name: string;
  tagline: string;
  /** Seite auf dem Portal, auf der das Spiel im Browser läuft. */
  playPath: string;
  art: PortalGameArt;
  /** Schalter, der das Spiel für alle öffnet; fehlt er, ist es öffentlich. */
  adminOnlyEnv?: string;
  download: PortalGameDownload | null;
}

/**
 * Zentrale Spieleliste des Portals. Nach dem Neustart (V1.7) ist sie leer.
 * Neue Spiele werden hier einmal eingetragen.
 */
export const PORTAL_GAMES: PortalGameEntry[] = [];

export type GameEnv = Record<string, string | undefined>;

/** Öffentlich spielbar und mit Download-Bauwerk ausgestattet? */
export function istOeffentlichSpielbar(game: PortalGameEntry, env: GameEnv): boolean {
  if (game.art !== 'game') return false;
  if (!game.download) return false;
  if (game.adminOnlyEnv && parseAdminOnlyFlag(env?.[game.adminOnlyEnv])) return false;
  return true;
}

/** Alle Spiele, die gerade öffentlich spielbar sind und ein ZIP haben. */
export function gelisteteDownloads(env: GameEnv): PortalGameEntry[] {
  return PORTAL_GAMES.filter((game) => istOeffentlichSpielbar(game, env));
}
