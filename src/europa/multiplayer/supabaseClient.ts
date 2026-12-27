import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Baustein F (v0.7): Supabase-Zugang für Multiplayer.
 * Der Publishable Key ist öffentlich (nur Lesen/Schreiben über RLS-Policies).
 * Werte kommen bevorzugt aus VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY,
 * sonst gilt Max' eigenes Projekt als Standard.
 */

const FALLBACK_URL = 'https://mmqcrvynlqrokameoywk.supabase.co';
const FALLBACK_PUBLISHABLE_KEY = 'sb_publishable_FLZO5lUIesUqdP7-eOeKEw_YesFit72';

function readEnv(): Record<string, string | undefined> {
  try {
    const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
    return meta.env ?? {};
  } catch {
    return {};
  }
}

const env = readEnv();

export const SUPABASE_URL = (env.VITE_SUPABASE_URL ?? FALLBACK_URL).trim().replace(/\/+$/, '');
export const SUPABASE_KEY = (
  env.VITE_SUPABASE_ANON_KEY ??
  env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  FALLBACK_PUBLISHABLE_KEY
).trim();

/** Tabellenname für Raumliste und Aufräumen (nicht bike_queue / bike_parts). */
export const ROOMS_TABLE = 'europa_rooms';
/** Optional: Momentaufnahme der Spieler je Raum. */
export const PLAYERS_TABLE = 'europa_players';

export function isSupabaseConfigured(): boolean {
  return SUPABASE_URL.length > 0 && SUPABASE_KEY.length > 0;
}

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 20 } },
    });
  }
  return client;
}

/** Klartext-Anleitung, die Max in Supabase ausführen muss, falls die Tabelle fehlt. */
export const SUPABASE_SETUP_SQL = `-- In Supabase: SQL Editor -> New query -> einfügen -> Run
create table if not exists public.europa_rooms (
  code text primary key,
  host_id text not null,
  host_name text not null default '',
  player_count int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.europa_rooms enable row level security;

create policy "europa_rooms read" on public.europa_rooms
  for select to anon, authenticated using (true);
create policy "europa_rooms insert" on public.europa_rooms
  for insert to anon, authenticated with check (true);
create policy "europa_rooms update" on public.europa_rooms
  for update to anon, authenticated using (true) with check (true);
create policy "europa_rooms delete" on public.europa_rooms
  for delete to anon, authenticated using (true);

create table if not exists public.europa_players (
  room_code text not null,
  player_id text not null,
  name text not null default '',
  color text not null default '#38bdf8',
  slot int not null default 0,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (room_code, player_id)
);

alter table public.europa_players enable row level security;

create policy "europa_players read" on public.europa_players
  for select to anon, authenticated using (true);
create policy "europa_players insert" on public.europa_players
  for insert to anon, authenticated with check (true);
create policy "europa_players update" on public.europa_players
  for update to anon, authenticated using (true) with check (true);
create policy "europa_players delete" on public.europa_players
  for delete to anon, authenticated using (true);

-- Alte Räume aufräumen (optional als pg_cron-Job, oder der Client macht es beim Erstellen):
-- delete from public.europa_rooms where updated_at < now() - interval '2 hours';
-- delete from public.europa_players where last_seen_at < now() - interval '10 minutes';`;

export function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: string; message?: string };
  const code = e.code ?? '';
  const message = (e.message ?? '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    code === '42P01' ||
    message.includes('could not find the table') ||
    message.includes('does not exist')
  );
}

export function describeSupabaseError(error: unknown): string {
  if (!error) return 'Unbekannter Fehler.';
  if (typeof error === 'string') return error;
  const e = error as { message?: string; code?: string };
  const message = e.message ?? 'Unbekannter Fehler.';
  if (isMissingTableError(error)) {
    return `Supabase-Tabelle fehlt (${e.code ?? 'PGRST205'}). SQL in der Anleitung ausführen.`;
  }
  return e.code ? `${message} (${e.code})` : message;
}
