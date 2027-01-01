# Vollgas v1.34: Mehrspieler-SQL für Supabase

**Stand v1.34:** Die Tabellen `public.vollgas_rooms` und `public.vollgas_players` sind im Projekt
`mmqcrvynlqrokameoywk` bereits angelegt, RLS ist aktiv und Realtime ist für beide Tabellen
eingeschaltet. In v1.33 wurden `vollgas_players` um die Renn-Spalten erweitert; in v1.34 kam
`race_place` (Platz im Ziel) dazu. Beide Änderungen wurden im Projekt ausgeführt und per Abfrage
der Spalten bestätigt (14 Spalten):

| Spalte | Typ | Bedeutung |
| --- | --- | --- |
| `race_id` | `text` | Kennung des Mehrspieler-Rennens |
| `race_route` | `text` | Strecke: `altstadt`, `hafen` oder `stadt` |
| `race_laps` | `int` | Gefahrene Runden |
| `race_time_ms` | `int` | Eigene Rennzeit in Millisekunden |
| `race_place` | `int` | Platz im Ziel (v1.34, z. B. 1 oder 2) |
| `race_finished_at` | `timestamptz` | Zeitpunkt des Zieleinlaufs |

Jeder Browser rechnet Runden und Zeit selbst und schreibt beim eigenen Zieleinlauf die eigene
Zeile in `vollgas_players` (Upsert über `room_code, player_id`) inklusive `race_place`. Der Platz
wird bei jedem Ziel und beim Abgleich nach Wiederverbinden aus allen bekannten Zielzeiten neu
berechnet und bei Bedarf in der eigenen Zeile aktualisiert. Beim Start eines neuen Rennens werden
die sechs Renn-Spalten der eigenen Zeile wieder geleert. Alte Spalten wie Name, Farbe, Platz und
Fahrzeug bleiben unverändert.

## Änderung für ein bestehendes Projekt (v1.34)

Dieses SQL wurde im Projekt `mmqcrvynlqrokameoywk` ausgeführt:

```sql
alter table public.vollgas_players add column if not exists race_place int;
```

Die frühere v1.33-Nachrüstung bleibt gültig:

```sql
alter table public.vollgas_players
  add column if not exists race_id text,
  add column if not exists race_route text,
  add column if not exists race_laps int,
  add column if not exists race_time_ms int,
  add column if not exists race_finished_at timestamptz;
```

## Komplettes SQL für ein Neuaufsetzen oder anderes Projekt

Anleitung: In Supabase das Projekt öffnen, links **SQL Editor → New query** wählen,
den kompletten Block unten einfügen und **Run** drücken. Danach sind beide Tabellen da,
Row-Level-Security ist aktiv und Realtime ist für beide Tabellen eingeschaltet.

Die Tabellen:

- `vollgas_rooms`: ein Raum je 4-stelligem Code (Spielleitung, Spielerzahl, Zeitstempel).
- `vollgas_players`: ein Eintrag je Fahrer und Raum (Name, Farbe, Platz, Fahrzeug, letztes
  Lebenszeichen sowie seit v1.33 die Renn-Spalten für Strecke, Runden, Zeit und Zielzeitpunkt,
  seit v1.34 zusätzlich `race_place` für den Platz im Ziel).

Der Live-Abgleich läuft über Supabase Realtime (Broadcast + Presence). Solange das SQL nicht
ausgeführt wurde, zeigt das Mehrspieler-Panel den Hinweis
„Mehrspieler braucht noch die Tabellen, SQL liegt in docs/vollgas-multiplayer-sql.md.“,
der Raum funktioniert live trotzdem über Realtime, und der Einzelspieler läuft normal weiter.

```sql
-- Vollgas v1.34: Mehrspieler-Tabellen in Supabase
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

-- v1.33/v1.34: Renn-Spalten auch bei bestehenden Tabellen nachruesten.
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
-- delete from public.vollgas_players where last_seen_at < now() - interval '10 minutes';
```

## Sicherheitshinweis

Die Policies erlauben jedem mit dem öffentlichen Publishable Key das Lesen, Schreiben und
Löschen in beiden Tabellen. Das ist für ein kostenloses Spiel ohne Anmeldung Absicht, damit
Freunde mit Raumcode beitreten können. Es sollten keine persönlichen Daten in Namen stehen.
