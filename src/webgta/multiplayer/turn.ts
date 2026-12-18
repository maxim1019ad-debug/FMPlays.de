/**
 * Holt optionale TURN-Daten (z. B. Metered Open Relay) von der eigenen API: GET /api?mp=turn.
 * Sind dort keine Umgebungsvariablen gesetzt, bleibt die Liste leer und PeerJS nutzt
 * seine Standard-Konfiguration (STUN) – das Spiel läuft dann direkt im WLAN.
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
