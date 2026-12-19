/**
 * ICE-Server für den Web-GTA-Multiplayer.
 *
 * Reihenfolge beim Zusammenbauen:
 * 1. Server-Daten von GET /api?mp=turn (z. B. eigene Metered-Zugangsdaten),
 * 2. feste öffentliche TURN-Server (Metered Open Relay, offene Zugangsdaten),
 * 3. feste STUN-Server (Google, Cloudflare, Twilio).
 *
 * Doppelte URLs werden entfernt. Ist /api leer oder nicht erreichbar, bleiben
 * die festen TURN- und STUN-Server übrig, damit PeerJS nie ohne ICE-Konfiguration startet.
 */

export interface IceServerLike {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/** Validiert die Antwort der TURN-Route. Ungültige Einträge werden verworfen. */
export function parseTurnResponse(raw: unknown): IceServerLike[] {
  if (!raw || typeof raw !== 'object') return [];
  const list = (raw as { iceServers?: unknown }).iceServers;
  if (!Array.isArray(list)) return [];
  const out: IceServerLike[] = [];
  for (const item of list.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const rawUrls = record.urls;
    const urls: string[] = [];
    if (typeof rawUrls === 'string') urls.push(rawUrls);
    else if (Array.isArray(rawUrls)) {
      for (const url of rawUrls) {
        if (typeof url === 'string') urls.push(url);
      }
    }
    const cleanUrls = urls.filter((url) => /^(stun|turns?):/i.test(url));
    if (cleanUrls.length === 0) continue;
    const server: IceServerLike = { urls: cleanUrls.length === 1 ? cleanUrls[0]! : cleanUrls };
    if (typeof record.username === 'string' && record.username) server.username = record.username;
    if (typeof record.credential === 'string' && record.credential) server.credential = record.credential;
    out.push(server);
  }
  return out;
}

/**
 * Feste öffentliche TURN-Server ohne eigenes Konto.
 * Quelle: Metered Open Relay (https://www.metered.ca/tools/openrelay), offene
 * Zugangsdaten openrelayproject/openrelayproject, Ports 80/443 (UDP, TCP, TLS).
 * Hinweis (Stand 18.12.2026): openrelay.metered.ca zeigt aktuell auf 192.0.2.1
 * (nicht erreichbar). Die Einträge schaden nicht und greifen automatisch, sobald
 * der Dienst wieder erreichbar ist; zuverlässig ist nur ein eigener TURN-Zugang
 * über /api?mp=turn.
 */
export const FIXED_TURN_SERVERS: readonly IceServerLike[] = [
  {
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:80?transport=tcp',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:443?transport=tcp',
      'turns:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

/** Übliche kostenlose STUN-Server als letzter Teil der ICE-Liste. */
export const FIXED_STUN_SERVERS: readonly IceServerLike[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];

/**
 * Baut die endgültige ICE-Server-Liste: Server → feste TURN → feste STUN.
 * Jede URL wird einzeln übernommen, doppelte URLs (ohne Groß/Klein) entfernt.
 * Die erste Quelle gewinnt (z. B. Zugangsdaten vom Server vor den festen).
 */
export function buildIceServers(
  serverIceServers: readonly IceServerLike[] = [],
  fixedTurn: readonly IceServerLike[] = FIXED_TURN_SERVERS,
  fixedStun: readonly IceServerLike[] = FIXED_STUN_SERVERS,
): IceServerLike[] {
  const seen = new Set<string>();
  const out: IceServerLike[] = [];
  const add = (server: IceServerLike): void => {
    const raw = typeof server.urls === 'string' ? [server.urls] : server.urls;
    for (const url of raw) {
      if (typeof url !== 'string') continue;
      const clean = url.trim();
      if (!/^(stun|turns?):\S+$/i.test(clean)) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const entry: IceServerLike = { urls: clean };
      if (server.username) entry.username = server.username;
      if (server.credential) entry.credential = server.credential;
      out.push(entry);
    }
  };
  for (const server of serverIceServers) add(server);
  for (const server of fixedTurn) add(server);
  for (const server of fixedStun) add(server);
  return out;
}

export interface FetchLike {
  (input: string, init?: { signal?: AbortSignal }): Promise<{ ok: boolean; json(): Promise<unknown> }>;
}

/** Lädt TURN-Daten von der bestehenden Serverless-Function. Fehler ergeben eine leere Liste. */
export async function fetchTurnIceServers(
  fetchImpl?: FetchLike,
  timeoutMs = 4000,
): Promise<IceServerLike[]> {
  const doFetch = fetchImpl ?? (typeof fetch === 'function' ? (fetch as unknown as FetchLike) : null);
  if (!doFetch) return [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (controller) {
      timer = setTimeout(() => controller.abort(), timeoutMs);
    }
    const response = await doFetch('/api?mp=turn', controller ? { signal: controller.signal } : undefined);
    if (!response.ok) return [];
    const json = await response.json();
    return parseTurnResponse(json);
  } catch {
    return [];
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

/** Lädt die Server-Liste und ergänzt sie um feste TURN- und STUN-Server. */
export async function loadIceServers(
  fetchImpl?: FetchLike,
  timeoutMs = 4000,
): Promise<IceServerLike[]> {
  const serverIceServers = await fetchTurnIceServers(fetchImpl, timeoutMs);
  return buildIceServers(serverIceServers);
}

/** Prüft, ob ein ICE-Eintrag ein TURN-Relais (turn: oder turns:) ist. */
export function isTurnServer(server: IceServerLike): boolean {
  const urls = typeof server.urls === 'string' ? [server.urls] : server.urls;
  return urls.some((url) => /^turns?:/i.test(url));
}

/**
 * Ergebnis des ICE-Ladens mit Status: Hat die Route /api?mp=turn echte TURN-Zugangsdaten
 * geliefert? Nur dann ist das Relay im Mobilfunk zuverlässig. Fehlt der Schlüssel in Vercel,
 * bleibt es bei STUN (+ toten festen TURN-Fallbacks) – das Spiel läuft weiter, zeigt aber
 * einen ehrlichen Hinweis und nutzt TURN automatisch, sobald die Route Daten liefert.
 */
export interface TurnConfig {
  iceServers: IceServerLike[];
  /** /api?mp=turn hat mindestens einen TURN-Server geliefert. */
  serverTurn: boolean;
  /** Die endgültige Liste enthält mindestens einen TURN-Server. */
  turnAvailable: boolean;
}

export async function loadIceServerConfig(
  fetchImpl?: FetchLike,
  timeoutMs = 4000,
): Promise<TurnConfig> {
  const serverIceServers = await fetchTurnIceServers(fetchImpl, timeoutMs);
  const iceServers = buildIceServers(serverIceServers);
  return {
    iceServers,
    serverTurn: serverIceServers.some(isTurnServer),
    turnAvailable: iceServers.some(isTurnServer),
  };
}

/** Welcher Verbindungsweg gerade aktiv ist (aus ICE-Kandidaten abgeleitet). */
export type ConnectionPathKind = 'lan' | 'stun' | 'turn' | 'unknown';

/** Leitet den aktiven Weg aus den ICE-Kandidatentypen eines Paars ab. */
export function connectionPathFromCandidates(localType: string | null, remoteType: string | null): ConnectionPathKind {
  const types = [localType, remoteType];
  if (types.includes('relay')) return 'turn';
  if (types.includes('host')) return 'lan';
  if (types.includes('srflx') || types.includes('prflx')) return 'stun';
  return 'unknown';
}

/** Kombiniert mehrere Verbindungen: TURN schlägt STUN, STUN schlägt LAN. */
export function combineConnectionPaths(kinds: readonly ConnectionPathKind[]): ConnectionPathKind {
  if (kinds.includes('turn')) return 'turn';
  if (kinds.includes('stun')) return 'stun';
  if (kinds.includes('lan')) return 'lan';
  return 'unknown';
}

/** Ehrlicher Text zum aktiven Verbindungsweg (auch wenn kein TURN verfügbar ist). */
export function connectionPathText(
  kind: ConnectionPathKind,
  config: Pick<TurnConfig, 'serverTurn'> | null,
): string {
  switch (kind) {
    case 'turn':
      return 'Aktiver Weg: TURN-Relais (läuft auch im Mobilfunk).';
    case 'lan':
      return 'Aktiver Weg: Direkt im gleichen Netz (LAN) – kein TURN nötig.';
    case 'stun':
      return 'Aktiver Weg: Direkt über STUN (Internet) – kein TURN-Relais aktiv.';
    default:
      return config?.serverTurn
        ? 'Aktiver Weg: wird ermittelt …'
        : 'Aktiver Weg: noch offen – ohne TURN nur gleiches Netz oder STUN (Mobilfunk kann blockieren).';
  }
}

/** Verständlicher Hinweis, wenn der Server noch keine TURN-Daten liefert. */
export const TURN_MISSING_HINT =
  'Handynetz blockiert direkte Verbindungen – TURN wird noch aktiviert. Im WLAN klappt es meist sofort.';

/** Kurzer Lobby-Hinweis zum TURN-Status (null = alles bereit). */
export function turnHintText(config: Pick<TurnConfig, 'serverTurn'> | null): string | null {
  if (config?.serverTurn) return null;
  return TURN_MISSING_HINT;
}

/**
 * Ergänzt eine Verbindungs-Fehlermeldung um den TURN-Hinweis, wenn kein Server-TURN verfügbar ist.
 * Bereits vorhandene Hinweise werden nicht doppelt angehängt.
 */
export function describeConnectError(error: unknown, config: Pick<TurnConfig, 'serverTurn'> | null): string {
  const base = error instanceof Error && error.message ? error.message : 'Verbindung fehlgeschlagen.';
  if (config?.serverTurn) return base;
  if (/TURN|WLAN|Mobilfunk|Handynetz/i.test(base)) return base;
  return `${base} ${TURN_MISSING_HINT}`;
}
