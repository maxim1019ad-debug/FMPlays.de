import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Vollgas v1.31: Supabase-Zugang für den Mehrspieler-Modus.
 * Der Publishable Key ist öffentlich (nur Lesen/Schreiben über RLS-Policies).
 * Werte kommen bevorzugt aus VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY,
 * sonst gilt das FMPlays-Projekt als Standard.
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

export const VOLLGAS_ROOMS_TABLE = 'vollgas_rooms';
export const VOLLGAS_PLAYERS_TABLE = 'vollgas_players';

export const MULTIPLAYER_MISSING_TABLES_MESSAGE =
  'Mehrspieler braucht noch die Tabellen, SQL liegt in docs/vollgas-multiplayer-sql.md.';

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

/** Komplettes SQL: Tabellen, Spalten, Realtime-Aktivierung, Row-Level-Security. */
export const VOLLGAS_SUPABASE_SETUP_SQL = `-- Vollgas v1.31: Mehrspieler-Tabellen in Supabase
-- SQL Editor -> New query -> einfuegen -> Run

create table if not exists public.vollgas_rooms (
  code text primary key,
  host_id text not null,
  host_name text not null default '',
  player_count int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.vollgas_players (
  room_code text not null references public.vollgas_rooms(code) on delete cascade,
  player_id text not null,
  name text not null default '',
  color text not null default '#c6a15b',
  slot int not null default 0,
  vehicle_id text not null default 'rally',
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  race_id text,
  race_route text,
  race_laps int,
  race_time_ms int,
  race_place int,
  race_finished_at timestamptz,
  primary key (room_code, player_id)
);

-- v1.33: Renn-Spalten auch bei bestehenden Tabellen nachruesten.
alter table public.vollgas_players add column if not exists race_id text;
alter table public.vollgas_players add column if not exists race_route text;
alter table public.vollgas_players add column if not exists race_laps int;
alter table public.vollgas_players add column if not exists race_time_ms int;
alter table public.vollgas_players add column if not exists race_place int;
alter table public.vollgas_players add column if not exists race_finished_at timestamptz;

create index if not exists vollgas_players_room_idx on public.vollgas_players (room_code);
create index if not exists vollgas_rooms_updated_idx on public.vollgas_rooms (updated_at);

alter table public.vollgas_rooms enable row level security;
alter table public.vollgas_players enable row level security;

drop policy if exists "vollgas_rooms read" on public.vollgas_rooms;
drop policy if exists "vollgas_rooms insert" on public.vollgas_rooms;
drop policy if exists "vollgas_rooms update" on public.vollgas_rooms;
drop policy if exists "vollgas_rooms delete" on public.vollgas_rooms;
create policy "vollgas_rooms read" on public.vollgas_rooms
  for select to anon, authenticated using (true);
create policy "vollgas_rooms insert" on public.vollgas_rooms
  for insert to anon, authenticated with check (true);
create policy "vollgas_rooms update" on public.vollgas_rooms
  for update to anon, authenticated using (true) with check (true);
create policy "vollgas_rooms delete" on public.vollgas_rooms
  for delete to anon, authenticated using (true);

drop policy if exists "vollgas_players read" on public.vollgas_players;
drop policy if exists "vollgas_players insert" on public.vollgas_players;
drop policy if exists "vollgas_players update" on public.vollgas_players;
drop policy if exists "vollgas_players delete" on public.vollgas_players;
create policy "vollgas_players read" on public.vollgas_players
  for select to anon, authenticated using (true);
create policy "vollgas_players insert" on public.vollgas_players
  for insert to anon, authenticated with check (true);
create policy "vollgas_players update" on public.vollgas_players
  for update to anon, authenticated using (true) with check (true);
create policy "vollgas_players delete" on public.vollgas_players
  for delete to anon, authenticated using (true);

-- Realtime für beide Tabellen aktivieren (doppeltes Hinzufügen wird ignoriert).
do $$
begin
  alter publication supabase_realtime add table public.vollgas_rooms;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.vollgas_players;
exception when duplicate_object then null;
end $$;

-- Optional: alte Räume aufräumen (der Client macht es auch beim Erstellen):
-- delete from public.vollgas_rooms where updated_at < now() - interval '2 hours';
-- delete from public.vollgas_players where last_seen_at < now() - interval '10 minutes';`;

/** v1.34: Renn-Spalten inkl. Platz für eine bereits vorhandene Tabelle. */
export const VOLLGAS_RACE_MIGRATION_SQL = `alter table public.vollgas_players
  add column if not exists race_id text,
  add column if not exists race_route text,
  add column if not exists race_laps int,
  add column if not exists race_time_ms int,
  add column if not exists race_place int,
  add column if not exists race_finished_at timestamptz;`;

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
  if (isMissingTableError(error)) return MULTIPLAYER_MISSING_TABLES_MESSAGE;
  return e.code ? `${message} (${e.code})` : message;
}
