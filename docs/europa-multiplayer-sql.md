# Europa-Krone v0.8: Multiplayer-SQL für Supabase

Anleitung für Max: In Supabase das Projekt öffnen, links **SQL Editor → New query** wählen,
den kompletten Block unten einfügen und **Run** drücken. Danach sind beide Tabellen da,
Row-Level-Security ist aktiv und Realtime ist für beide Tabellen eingeschaltet.

Die Tabellen:

- `europa_rooms`: ein Raum je 4-stelligem Code (Host, Spielerzahl, Zeitstempel).
- `europa_players`: ein Eintrag je Spieler und Raum, inklusive `owned_countries` und `bunker_troops`
  für Eroberungen und Bunker.

Solange das SQL nicht ausgeführt wurde, läuft der Raum live über Supabase Realtime
(Broadcast + Presence), die Oberfläche zeigt einen Hinweis mit diesem SQL, und der
Einzelspieler bleibt normal spielbar.

```sql
-- Europa-Krone v0.8: Multiplayer-Tabellen in Supabase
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
-- delete from public.europa_players where last_seen_at < now() - interval '10 minutes';
```

## Sicherheitshinweis

Die Policies erlauben jedem mit dem öffentlichen Publishable Key das Lesen, Schreiben und
Löschen in beiden Tabellen. Das ist für ein kostenloses Spiel ohne Anmeldung Absicht, damit
Freunde mit Raumcode beitreten können. Es sollten keine persönlichen Daten in Namen stehen.
