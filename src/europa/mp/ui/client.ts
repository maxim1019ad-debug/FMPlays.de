// Zugang zum Mehrspieler-Server fuer den Browser.
// URL und oeffentlicher Schluessel kommen aus den Build-Variablen (Vite).
// Fehlen sie, bleibt der Mehrspieler-Knopf sichtbar, aber deaktiviert.

import { createClient } from '@supabase/supabase-js';
import type { EuropaSupabaseClient } from '../../net/types.ts';

export interface MpKonfig {
  bereit: boolean;
  url: string;
  anonKey: string;
  meldung: string | null;
}

export const MP_KONFIG_MELDUNG =
  'Mehrspieler ist gerade nicht verfügbar: Der Server-Zugang fehlt in dieser Version.';

function wertAus(env: Record<string, string | undefined>, ...schluessel: string[]): string {
  for (const key of schluessel) {
    const roh = env[key];
    if (typeof roh === 'string' && roh.trim()) return roh.trim();
  }
  return '';
}

/** Prueft die Umgebungsvariablen fuer den Mehrspieler-Server. */
export function leseMpKonfig(env: Record<string, string | undefined>): MpKonfig {
  const url = wertAus(env, 'VITE_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL');
  const anonKey = wertAus(env, 'VITE_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const gueltigeUrl = /^https?:\/\/\S+$/i.test(url);
  if (!gueltigeUrl || !anonKey) {
    return { bereit: false, url: '', anonKey: '', meldung: MP_KONFIG_MELDUNG };
  }
  return { bereit: true, url, anonKey, meldung: null };
}

/** Erzeugt den echten Client. Der Netz-Teil erwartet nur die schmale Schnittstelle aus net/types.ts. */
export function erstelleEchtenClient(url: string, anonKey: string): EuropaSupabaseClient {
  const client = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return client as unknown as EuropaSupabaseClient;
}
