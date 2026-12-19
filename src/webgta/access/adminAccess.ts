/**
 * Admin-Vorabzugang für Web GTA.
 * Standard: nur Konten mit role === 'admin' dürfen spielen.
 * Schalter: NEXT_PUBLIC_WEBGTA_ADMIN_ONLY=false öffnet das Spiel für alle (Build-Zeit).
 * Diese Datei darf NICHTS aus Three.js oder dem Spiel importieren, damit sie im Gate schlank bleibt.
 */

export const WEBGTA_ADMIN_ONLY_ENV = 'NEXT_PUBLIC_WEBGTA_ADMIN_ONLY';

export interface WebgtaAuthAccount {
  role?: string;
  username?: string;
}

export interface WebgtaAccessDecision {
  allowed: boolean;
  adminOnly: boolean;
  loggedIn: boolean;
  isAdmin: boolean;
}

/** Liest den Schalter. Nicht gesetzt oder leer = standardmäßig nur Admins. */
export function parseAdminOnlyFlag(raw: string | null | undefined): boolean {
  if (raw == null) return true;
  const value = raw.trim().toLowerCase();
  if (!value) return true;
  return !['0', 'false', 'off', 'no', 'nein', 'aus'].includes(value);
}

/** Wert aus der Vite-Umgebung (Build-Zeit eingebettet). */
export function readWebgtaAdminOnlyFlag(): boolean {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return parseAdminOnlyFlag(env?.[WEBGTA_ADMIN_ONLY_ENV]);
}

export function isAdminAccount(account: WebgtaAuthAccount | null | undefined): boolean {
  return account?.role === 'admin';
}

export function evaluateWebgtaAccess(
  adminOnly: boolean,
  account: WebgtaAuthAccount | null | undefined,
): WebgtaAccessDecision {
  const loggedIn = account != null;
  const isAdmin = isAdminAccount(account);
  return {
    allowed: !adminOnly || isAdmin,
    adminOnly,
    loggedIn,
    isAdmin,
  };
}

/**
 * Holt das eingeloggte Konto über den bestehenden HttpOnly-Cookie-Login.
 * Ausgeloggt (401), offline oder Fehler → null (sichere Sperre).
 */
export async function fetchWebgtaAccount(
  fetchImpl: typeof fetch = fetch,
): Promise<WebgtaAuthAccount | null> {
  try {
    const res = await fetchImpl('/api/auth/me', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (!data || typeof data !== 'object') return null;
    const account = (data as { account?: unknown }).account;
    if (!account || typeof account !== 'object') return null;
    const role = (account as { role?: unknown }).role;
    if (typeof role !== 'string') return null;
    const username = (account as { username?: unknown }).username;
    return { role, username: typeof username === 'string' ? username : undefined };
  } catch {
    return null;
  }
}
