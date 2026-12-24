import { MAIN_GAME } from './catalog.ts';
import { EUROPA_VERSION } from '../europa/version.ts';
import { GAME_TITLE } from '../webgta/ui/content.ts';
import { parseAdminOnlyFlag } from '../webgta/access/adminAccess.ts';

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
 * Zentrale Spieleliste des Portals. Die Download-Seite und das Download-Skript
 * lesen aus dieser Liste; neue Spiele werden hier einmal eingetragen.
 */
export const PORTAL_GAMES: PortalGameEntry[] = [
  {
    id: 'subway-surfers-fm',
    name: MAIN_GAME.title.replace(/\s+V[\d.]+$/, ''),
    tagline: 'Endlos-Runner durch sieben Städte mit Modi, Skins und Hoverboards.',
    playPath: '/',
    art: 'game',
    download: {
      zipFile: 'subway-surfers.zip',
      folder: 'Subway-Surfers',
      build: 'subway',
    },
  },
  {
    id: 'europa-krone',
    name: 'Europa-Krone',
    tagline: `Strategiespiel auf der großen Europa-Karte: Länder, Städte, Truppen und Forschung (${EUROPA_VERSION}).`,
    playPath: '/europa',
    art: 'game',
    download: {
      zipFile: 'europa-krone.zip',
      folder: 'Europa-Krone',
      build: 'europa',
    },
  },
  {
    id: 'webgta',
    name: GAME_TITLE,
    tagline: 'Offene Welt in Neon Bay: Missionen, Verkehr, Tag und Nacht, Nebenjobs.',
    playPath: '/webgta',
    art: 'game',
    adminOnlyEnv: 'NEXT_PUBLIC_WEBGTA_ADMIN_ONLY',
    download: null,
  },
];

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
