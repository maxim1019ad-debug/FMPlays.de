import type { ServerResponse } from 'node:http';
import type { VercelApiRequest } from './vercelApi.ts';
import { sendJson } from './vercelApi.ts';

/**
 * Optionale TURN-Daten für Web-GTA-Multiplayer (Metered Open Relay, 20 GB/Monat gratis).
 * Route: GET /api?mp=turn
 *
 * Umgebungsvariablen (Vercel → Settings → Environment Variables):
 *   METERED_DOMAIN  z. B. "meinprojekt.metered.live"
 *   METERED_API_KEY der credenzial-bezogene API-Key des TURN-Credentials
 *
 * Fehlen sie, liefert die Route einfach { iceServers: [] } – das Spiel nutzt dann
 * die Standard-PeerJS-Konfiguration (STUN) und läuft ohne Konto direkt im WLAN.
 */

const CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;

export interface WebgtaIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

interface CacheEntry {
  key: string;
  at: number;
  iceServers: WebgtaIceServer[];
}

let cache: CacheEntry | null = null;

export function clearWebgtaTurnCache(): void {
  cache = null;
}

function normalizeDomain(value: string | undefined): string {
  if (!value) return '';
  let domain = value.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  domain = domain.split('/')[0] ?? '';
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) return '';
  return domain.toLowerCase();
}

/** Filtert die Metered-Antwort auf gültige ICE-Server (nur stun/turn/turns). */
export function sanitizeIceServers(raw: unknown): WebgtaIceServer[] {
  if (!Array.isArray(raw)) return [];
  const out: WebgtaIceServer[] = [];
  for (const item of raw.slice(0, 12)) {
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
    const clean = urls.filter((url) => /^(stun|turns?):/i.test(url));
    if (clean.length === 0) continue;
    const server: WebgtaIceServer = { urls: clean.length === 1 ? clean[0]! : clean };
    if (typeof record.username === 'string' && record.username) server.username = record.username;
    if (typeof record.credential === 'string' && record.credential) server.credential = record.credential;
    out.push(server);
  }
  return out;
}

export async function resolveWebgtaTurnIceServers(
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch | null = typeof fetch === 'function' ? fetch : null,
  now: () => number = () => Date.now(),
): Promise<WebgtaIceServer[]> {
  const apiKey = env.METERED_API_KEY?.trim() ?? '';
  const domain = normalizeDomain(env.METERED_DOMAIN);
  if (!apiKey || !domain || !fetchImpl) return [];

  const cacheKey = `${domain}:${apiKey}`;
  const timestamp = now();
  if (cache && cache.key === cacheKey && timestamp - cache.at < CACHE_TTL_MS) {
    return cache.iceServers;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null;
  try {
    const url = `https://${domain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`;
    const response = await fetchImpl(url, controller ? { signal: controller.signal } : undefined);
    if (!response.ok) return [];
    const json: unknown = await response.json();
    const iceServers = sanitizeIceServers(json);
    if (iceServers.length > 0) {
      cache = { key: cacheKey, at: timestamp, iceServers };
    }
    return iceServers;
  } catch {
    // Metered nicht erreichbar → Standard-PeerJS (STUN) bleibt aktiv.
    return [];
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export async function handleWebgtaTurn(req: VercelApiRequest, res: ServerResponse): Promise<void> {
  const method = req.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD, OPTIONS');
    sendJson(res, 405, { error: 'Methode nicht erlaubt.', code: 'METHOD_NOT_ALLOWED' });
    return;
  }
  const iceServers = await resolveWebgtaTurnIceServers(process.env);
  sendJson(res, 200, { iceServers });
}
