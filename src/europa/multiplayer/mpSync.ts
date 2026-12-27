/**
 * Baustein F (v0.8): Reine Hilfsfunktionen für den Multiplayer-Abgleich.
 * Ohne Netz, DOM oder Three.js, damit sie in Tests direkt laufen.
 */

export interface NetPosition {
  x: number;
  y: number;
  z: number;
  yaw: number;
  moving: boolean;
  sprint?: boolean;
}

export interface RemotePosition extends NetPosition {
  id: string;
  seenAt: number;
}

export const CLAIMS_COUNTRY_LIMIT = 48;
export const CLAIMS_BUNKER_LIMIT = 999;

export interface ClaimedCountry {
  code: string;
  name: string;
  bunkerTroops: number;
}

/** Was ein Spieler gerade besitzt und im Bunker hat (sichtbar für alle im Raum). */
export interface MpClaims {
  countries: ClaimedCountry[];
  updatedAt: number;
}

export interface ClaimsSourceCountry {
  code: string;
  name: string;
  isPlayer: boolean;
  bunkerTroops: number;
}

/** Aus dem Strategie-Snapshot nur die eigenen Länder und Bunker übernehmen. */
export function buildClaims(
  countries: Record<string, ClaimsSourceCountry>,
  now: number = Date.now(),
): MpClaims {
  const own = Object.values(countries)
    .filter((country) => country.isPlayer)
    .sort((a, b) => a.code.localeCompare(b.code))
    .slice(0, CLAIMS_COUNTRY_LIMIT)
    .map((country) => ({
      code: country.code.slice(0, 2),
      name: country.name.slice(0, 32),
      bunkerTroops: clampInt(country.bunkerTroops, 0, CLAIMS_BUNKER_LIMIT),
    }));
  return { countries: own, updatedAt: now };
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

/** Fremde Claims-Daten prüfen, bevor sie angezeigt werden. */
export function sanitizeClaims(raw: unknown): MpClaims | null {
  if (!raw || typeof raw !== 'object') return null;
  const input = raw as { countries?: unknown; updatedAt?: unknown };
  if (!Array.isArray(input.countries)) return null;
  const countries: ClaimedCountry[] = [];
  for (const item of input.countries.slice(0, CLAIMS_COUNTRY_LIMIT)) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as { code?: unknown; name?: unknown; bunkerTroops?: unknown };
    if (typeof entry.code !== 'string' || entry.code.length === 0) continue;
    countries.push({
      code: entry.code.slice(0, 2),
      name: typeof entry.name === 'string' && entry.name.trim().length > 0 ? entry.name.slice(0, 32) : entry.code.slice(0, 2),
      bunkerTroops: typeof entry.bunkerTroops === 'number' ? clampInt(entry.bunkerTroops, 0, CLAIMS_BUNKER_LIMIT) : 0,
    });
  }
  return {
    countries,
    updatedAt: typeof input.updatedAt === 'number' ? input.updatedAt : 0,
  };
}

/** Kurzer Vergleichsschlüssel, damit nur echte Änderungen gesendet werden. */
export function claimsSignature(claims: MpClaims | null): string {
  if (!claims) return '';
  return claims.countries.map((country) => `${country.code}:${country.bunkerTroops}`).join('|');
}

/** Positionsdaten aus dem Netz prüfen und begrenzen. */
export function sanitizePositionPayload(raw: unknown, id: string): RemotePosition | null {
  if (!raw || typeof raw !== 'object' || id.length === 0 || id.length > 80) return null;
  const p = raw as Partial<NetPosition>;
  if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) return null;
  const x = Math.max(-200, Math.min(200, p.x as number));
  const z = Math.max(-200, Math.min(200, p.z as number));
  const y = Number.isFinite(p.y) ? Math.max(-50, Math.min(200, p.y as number)) : 0;
  const yaw = Number.isFinite(p.yaw) ? (p.yaw as number) : 0;
  return {
    id,
    x,
    y,
    z,
    yaw,
    moving: Boolean(p.moving),
    sprint: Boolean(p.sprint),
    seenAt: Date.now(),
  };
}

/** Nur frische Positionen zurückgeben; alte verschwinden automatisch. */
export function freshPositions(
  positions: Iterable<RemotePosition>,
  now: number,
  staleMs: number,
): RemotePosition[] {
  const out: RemotePosition[] = [];
  for (const pos of positions) {
    if (now - pos.seenAt <= staleMs) out.push(pos);
  }
  return out;
}

/** Verbindungs-Rückfall: klare Meldung, wenn Tabellen fehlen oder das Netz weg ist. */
export function fallbackNotice(kind: 'table' | 'network' | 'offline'): string {
  if (kind === 'table') {
    return 'Mehrspieler-Tabellen fehlen noch. Der Raum läuft live; Einzelspieler geht immer. SQL in docs/europa-multiplayer-sql.md.';
  }
  if (kind === 'offline') {
    return 'Kein Internet – Einzelspieler läuft normal weiter. Der Raum bleibt offen, sobald du wieder online bist.';
  }
  return 'Mehrspieler nicht erreichbar – Einzelspieler läuft normal weiter.';
}
