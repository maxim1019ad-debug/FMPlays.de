import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Baustein F (v0.8): Supabase-Zugang für Multiplayer.
 * Der Publishable Key ist öffentlich (nur Lesen/Schreiben über RLS-Policies).
 * Werte kommen bevorzugt aus VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY,
 * sonst gilt das Projekt von FMPlays als Standard.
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

/** Tabellenname für Raumliste und Aufräumen. */
export const ROOMS_TABLE = 'europa_rooms';
/** Momentaufnahme der Spieler je Raum (inkl. Besitz/Bunker-Stand). */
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

/** Komplettes SQL: Tabellen, Spalten, Realtime-Aktivierung, Row-Level-Security. */
export const SUPABASE_SETUP_SQL = `-- Europa-Krone v0.8: Multiplayer-Tabellen in Supabase
-- SQL Editor -> New query -> einfügen -> Run

create table if not exists public.europa_rooms (
  code text primary key,
  host_id text not null,
  host_name text not null default '',
  player_count int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.europa_players (
  room_code text not null references public.europa_rooms(code) on delete cascade,
  player_id text not null,
  name text not null default '',
  color text not null default '#38bdf8',
  slot int not null default 0,
  owned_countries text[] not null default '{}',
  bunker_troops jsonb not null default '{}'::jsonb,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (room_code, player_id)
);

-- Für bestehende Tabellen aus einer älteren Version ergänzen:
alter table public.europa_players add column if not exists owned_countries text[] not null default '{}';
alter table public.europa_players add column if not exists bunker_troops jsonb not null default '{}'::jsonb;

create index if not exists europa_players_room_idx on public.europa_players (room_code);
create index if not exists europa_rooms_updated_idx on public.europa_rooms (updated_at);

alter table public.europa_rooms enable row level security;
alter table public.europa_players enable row level security;

drop policy if exists "europa_rooms read" on public.europa_rooms;
drop policy if exists "europa_rooms insert" on public.europa_rooms;
drop policy if exists "europa_rooms update" on public.europa_rooms;
drop policy if exists "europa_rooms delete" on public.europa_rooms;
create policy "europa_rooms read" on public.europa_rooms
  for select to anon, authenticated using (true);
create policy "europa_rooms insert" on public.europa_rooms
  for insert to anon, authenticated with check (true);
create policy "europa_rooms update" on public.europa_rooms
  for update to anon, authenticated using (true) with check (true);
create policy "europa_rooms delete" on public.europa_rooms
  for delete to anon, authenticated using (true);

drop policy if exists "europa_players read" on public.europa_players;
drop policy if exists "europa_players insert" on public.europa_players;
drop policy if exists "europa_players update" on public.europa_players;
drop policy if exists "europa_players delete" on public.europa_players;
create policy "europa_players read" on public.europa_players
  for select to anon, authenticated using (true);
create policy "europa_players insert" on public.europa_players
  for insert to anon, authenticated with check (true);
create policy "europa_players update" on public.europa_players
  for update to anon, authenticated using (true) with check (true);
create policy "europa_players delete" on public.europa_players
  for delete to anon, authenticated using (true);

-- Realtime für beide Tabellen aktivieren (doppeltes Hinzufügen wird ignoriert).
do $$
begin
  alter publication supabase_realtime add table public.europa_rooms;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.europa_players;
exception when duplicate_object then null;
end $$;

-- Optional: alte Räume aufräumen (der Client macht es auch beim Erstellen):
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
