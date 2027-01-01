# Vollgas v1.32: Mehrspieler-SQL für Supabase

**Stand v1.32:** Die Tabellen `public.vollgas_rooms` und `public.vollgas_players` sind im Projekt
`mmqcrvynlqrokameoywk` bereits angelegt (SQL von Max ausgeführt), RLS ist aktiv und Realtime ist
für beide Tabellen eingeschaltet. Der Block unten bleibt für ein Neuaufsetzen oder ein anderes
Projekt erhalten.

Anleitung: In Supabase das Projekt öffnen, links **SQL Editor → New query** wählen,
den kompletten Block unten einfügen und **Run** drücken. Danach sind beide Tabellen da,
Row-Level-Security ist aktiv und Realtime ist für beide Tabellen eingeschaltet.

Die Tabellen:

- `vollgas_rooms`: ein Raum je 4-stelligem Code (Spielleitung, Spielerzahl, Zeitstempel).
- `vollgas_players`: ein Eintrag je Fahrer und Raum (Name, Farbe, Platz, Fahrzeug, letztes Lebenszeichen).

Der Live-Abgleich läuft über Supabase Realtime (Broadcast + Presence). Solange das SQL nicht
ausgeführt wurde, zeigt das Mehrspieler-Panel den Hinweis
„Mehrspieler braucht noch die Tabellen, SQL liegt in docs/vollgas-multiplayer-sql.md.“,
der Raum funktioniert live trotzdem über Realtime, und der Einzelspieler läuft normal weiter.

```sql
-- Vollgas v1.31: Mehrspieler-Tabellen in Supabase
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
  primary key (room_code, player_id)
);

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
-- delete from public.vollgas_players where last_seen_at < now() - interval '10 minutes';
```

## Sicherheitshinweis

Die Policies erlauben jedem mit dem öffentlichen Publishable Key das Lesen, Schreiben und
Löschen in beiden Tabellen. Das ist für ein kostenloses Spiel ohne Anmeldung Absicht, damit
Freunde mit Raumcode beitreten können. Es sollten keine persönlichen Daten in Namen stehen.
