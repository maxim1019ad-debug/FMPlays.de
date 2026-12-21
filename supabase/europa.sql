-- ============================================================================
-- Europa-Krone: Mehrspieler-Schema fuer Supabase (Postgres)
-- ----------------------------------------------------------------------------
-- Einspielen: Supabase Dashboard -> SQL Editor -> diese Datei ausfuehren
-- (oder: supabase db push). Danach im Dashboard unter Authentication ->
-- Providers -> Anonymous Sign-Ins einschalten, unter Realtime -> Settings
-- "Allow public access" ausschalten (private Kanaele).
--
-- Aufbau:
--   europa_rooms     Raum (Code, Host, Status, Spielerzahl)
--   europa_players   Spieler im Raum (Mensch oder KI), mit Land und Kontakt
--   europa_commands  Befehle der Spieler (jsonb, Runde, Spiele-ID)
--   europa_saves     Spielstand je Raum (jsonb, nur der Host schreibt)
--
-- Sicherheit:
--   - Row Level Security auf allen Tabellen.
--   - Lesen nur Mitglieder eines Raums (ueber die Funktionen unten, damit
--     keine Policy sich selbst abfragt).
--   - Raum anlegen/beitreten: RPC-Funktionen europa_raum_anlegen und
--     europa_raum_beitreten (atomar, mit Pruefung von Code, Name, Land,
--     Status und Hoechstzahl 14 Spieler).
--   - Befehle: nur im eigenen Namen (Host zusaetzlich fuer KI-Spieler).
--   - Spielstand: schreiben nur der eingetragene Host des Raums.
--   - Host-Wechsel: nur der bisherige Host oder der neue Host, und der neue
--     Host nur, wenn der alte Host seit mindestens 15 Sekunden kein
--     Lebenszeichen (letzter_kontakt) mehr hat.
--   - Realtime: private Kanaele "europa:raum:<CODE>" nur fuer Mitglieder.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Tabellen
-- ----------------------------------------------------------------------------

-- Raum. Code: 6 Zeichen, Grossbuchstaben und Ziffern ohne 0, O, 1, I, L.
create table if not exists public.europa_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_spieler_id uuid,
  status text not null default 'wartend',
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  spielerzahl smallint not null default 0,
  constraint europa_rooms_code_format check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  constraint europa_rooms_status_gueltig check (status in ('wartend', 'laeuft', 'beendet')),
  constraint europa_rooms_spielerzahl_bereich check (spielerzahl between 0 and 14)
);

-- Spieler. user_id ist null bei KI-Spielern, sonst auth.uid().
create table if not exists public.europa_players (
  id uuid primary key default gen_random_uuid(),
  raum uuid not null references public.europa_rooms(id) on delete cascade,
  user_id uuid default auth.uid(),
  name text not null,
  land_id text,
  ist_ki boolean not null default false,
  verbunden boolean not null default true,
  letzter_kontakt timestamptz not null default now(),
  beigetreten_am timestamptz not null default now(),
  constraint europa_players_name_laenge check (char_length(btrim(name)) between 1 and 24),
  constraint europa_players_land_format check (land_id is null or land_id ~ '^[a-z]{2}$'),
  constraint europa_players_ki_ohne_user check ((ist_ki and user_id is null) or (not ist_ki and user_id is not null))
);

-- Fremdschluessel Raum -> Host-Spieler (nach europa_players, wegen Kreisbezug).
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'europa_rooms_host_fk'
  ) then
    alter table public.europa_rooms
      add constraint europa_rooms_host_fk
      foreign key (host_spieler_id) references public.europa_players(id) on delete set null;
  end if;
end $$;

-- Befehle. befehl enthaelt mindestens { spielId, typ, ... }.
create table if not exists public.europa_commands (
  id bigint generated always as identity primary key,
  raum uuid not null references public.europa_rooms(id) on delete cascade,
  spieler uuid not null references public.europa_players(id) on delete cascade,
  runde integer not null,
  befehl jsonb not null,
  erstellt_am timestamptz not null default now(),
  constraint europa_commands_runde_bereich check (runde between 0 and 1000000),
  constraint europa_commands_befehl_objekt check (jsonb_typeof(befehl) = 'object'),
  constraint europa_commands_befehl_groesse check (pg_column_size(befehl) <= 4096),
  constraint europa_commands_befehl_spiel_id check (
    befehl ? 'spielId' and char_length(coalesce(befehl->>'spielId', '')) between 1 and 64
  ),
  constraint europa_commands_befehl_typ check (
    befehl ? 'typ' and char_length(coalesce(befehl->>'typ', '')) between 1 and 40
  )
);

-- Spielstand. version zaehlt bei jedem Speichern hoch (optimistisches Sperren).
create table if not exists public.europa_saves (
  raum uuid primary key references public.europa_rooms(id) on delete cascade,
  spielstand jsonb not null,
  version integer not null default 1,
  aktualisiert_am timestamptz not null default now(),
  constraint europa_saves_spielstand_objekt check (jsonb_typeof(spielstand) = 'object'),
  constraint europa_saves_spielstand_groesse check (pg_column_size(spielstand) <= 262144),
  constraint europa_saves_version_positiv check (version >= 1)
);

-- ----------------------------------------------------------------------------
-- 2. Indizes
-- ----------------------------------------------------------------------------
create unique index if not exists europa_players_raum_user_idx
  on public.europa_players (raum, user_id) where user_id is not null;
create unique index if not exists europa_players_raum_land_idx
  on public.europa_players (raum, land_id) where land_id is not null;
create index if not exists europa_players_raum_idx
  on public.europa_players (raum);
create index if not exists europa_players_kontakt_idx
  on public.europa_players (raum, letzter_kontakt);
create index if not exists europa_commands_raum_runde_idx
  on public.europa_commands (raum, runde, erstellt_am, id);
create index if not exists europa_commands_spieler_idx
  on public.europa_commands (spieler);
create index if not exists europa_rooms_erstellt_idx
  on public.europa_rooms (erstellt_am);

-- ----------------------------------------------------------------------------
-- 3. Hilfsfunktionen (security definer, damit RLS-Policies sich nicht selbst
--    abfragen und keine Endlosschleife entsteht)
-- ----------------------------------------------------------------------------

-- Bin ich (auth.uid()) Mitglied dieses Raums?
create or replace function public.europa_ist_im_raum(p_raum uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.europa_players p
    where p.raum = p_raum and p.user_id = auth.uid() and p.user_id is not null
  );
$$;

-- Bin ich der eingetragene Host dieses Raums?
create or replace function public.europa_ist_host(p_raum uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.europa_rooms r
    join public.europa_players p on p.id = r.host_spieler_id
    where r.id = p_raum and p.user_id = auth.uid() and p.user_id is not null
  );
$$;

-- Gehoert dieser Spieler zu diesem Raum und mir?
create or replace function public.europa_spieler_gehoert_mir(p_spieler uuid, p_raum uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.europa_players p
    where p.id = p_spieler and p.raum = p_raum and p.user_id = auth.uid() and p.user_id is not null
  );
$$;

-- Gehoert dieser Spieler ueberhaupt zu diesem Raum?
create or replace function public.europa_spieler_ist_im_raum(p_spieler uuid, p_raum uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.europa_players p
    where p.id = p_spieler and p.raum = p_raum
  );
$$;

-- Darf ein neuer Spieler in den Raum? (offen fuer Menschen bzw. KI, < 14 Plaetze)
create or replace function public.europa_raum_hat_platz(p_raum uuid, p_ki boolean default false)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.europa_rooms r
    where r.id = p_raum
      and (r.status = 'wartend' or (p_ki and r.status = 'laeuft'))
      and (select count(*) from public.europa_players p where p.raum = r.id) < 14
  );
$$;

-- Raum-ID zu einem Realtime-Kanalnamen "europa:raum:<CODE>" (fuer RLS auf realtime.messages).
create or replace function public.europa_raum_aus_topic(p_topic text)
returns uuid
language sql stable security definer set search_path = public
as $$
  select r.id from public.europa_rooms r
  where p_topic = 'europa:raum:' || r.code
  limit 1;
$$;

-- ----------------------------------------------------------------------------
-- 4. Trigger: Spielerzahl pflegen und Host-Wechsel absichern
-- ----------------------------------------------------------------------------

-- Spielerzahl im Raum immer aktuell halten (nach Insert/Delete).
create or replace function public.europa_players_zaehler()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_raum uuid := coalesce(new.raum, old.raum);
begin
  update public.europa_rooms r
    set spielerzahl = (select count(*) from public.europa_players p where p.raum = r.id),
        aktualisiert_am = now()
    where r.id = v_raum;
  return coalesce(new, old);
end;
$$;

drop trigger if exists europa_players_zaehler_trg on public.europa_players;
create trigger europa_players_zaehler_trg
  after insert or delete on public.europa_players
  for each row execute function public.europa_players_zaehler();

-- Host-Wechsel nur durch bisherigen Host oder neuen Host, neuer Host nur
-- wenn der alte Host seit mindestens 15 Sekunden kein Lebenszeichen hat.
create or replace function public.europa_raum_update_waechter()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.host_spieler_id is distinct from old.host_spieler_id then
    -- Neuer Host muss Spieler im selben Raum sein.
    if new.host_spieler_id is not null and not exists (
      select 1 from public.europa_players p
      where p.id = new.host_spieler_id and p.raum = new.id
    ) then
      raise exception 'Europa: neuer Host muss Spieler im Raum sein' using errcode = '23514';
    end if;

    if auth.uid() is not null then
      -- Bin ich der bisherige Host?
      if old.host_spieler_id is not null and exists (
        select 1 from public.europa_players p
        where p.id = old.host_spieler_id and p.user_id = auth.uid()
      ) then
        null; -- bisheriger Host darf uebergeben
      -- Bin ich der neue Host? Dann muss der alte Host stumm sein (15 s).
      elsif new.host_spieler_id is not null and exists (
        select 1 from public.europa_players p
        where p.id = new.host_spieler_id and p.raum = new.id and p.user_id = auth.uid()
      ) then
        if old.host_spieler_id is not null and exists (
          select 1 from public.europa_players p
          where p.id = old.host_spieler_id
            and p.letzter_kontakt > now() - interval '15 seconds'
        ) then
          raise exception 'Europa: der bisherige Host ist noch aktiv' using errcode = '42501';
        end if;
      else
        raise exception 'Europa: nur der Host oder der neue Host darf den Host wechseln' using errcode = '42501';
      end if;
    end if;
  end if;

  new.aktualisiert_am := now();
  return new;
end;
$$;

drop trigger if exists europa_raum_update_waechter_trg on public.europa_rooms;
create trigger europa_raum_update_waechter_trg
  before update on public.europa_rooms
  for each row execute function public.europa_raum_update_waechter();

-- ----------------------------------------------------------------------------
-- 5. Raum anlegen, beitreten, finden (RPC, laeuft als security definer)
-- ----------------------------------------------------------------------------
-- Fehlercodes (SQLSTATE) fuer den Client:
--   EUR01 Raum nicht gefunden
--   EUR02 Raum ist voll (14 Spieler)
--   EUR03 Raum ist nicht mehr offen (Status nicht 'wartend')
--   EUR04 Land ist schon belegt
--   EUR05 Name ungueltig (1 bis 24 Zeichen)
--   EUR06 Raumcode hat falsches Format
--   EUR07 Anmeldung fehlt
--   EUR08 Land ungueltig
--   EUR09 Raumcode ist schon vergeben

create or replace function public.europa_raum_anlegen(p_code text, p_name text, p_land_id text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_raum public.europa_rooms;
  v_spieler public.europa_players;
begin
  if auth.uid() is null then
    raise exception 'Anmeldung fehlt' using errcode = 'EUR07';
  end if;
  if v_code !~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$' then
    raise exception 'Raumcode hat falsches Format' using errcode = 'EUR06';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 24 then
    raise exception 'Name ungueltig' using errcode = 'EUR05';
  end if;
  if p_land_id is not null and p_land_id !~ '^[a-z]{2}$' then
    raise exception 'Land ungueltig' using errcode = 'EUR08';
  end if;

  begin
    insert into public.europa_rooms (code) values (v_code) returning * into v_raum;
  exception when unique_violation then
    raise exception 'Raumcode ist schon vergeben' using errcode = 'EUR09';
  end;

  insert into public.europa_players (raum, user_id, name, land_id)
  values (v_raum.id, auth.uid(), v_name, p_land_id)
  returning * into v_spieler;

  update public.europa_rooms
    set host_spieler_id = v_spieler.id, spielerzahl = 1, aktualisiert_am = now()
    where id = v_raum.id
    returning * into v_raum;

  return jsonb_build_object('raum', to_jsonb(v_raum), 'spieler', to_jsonb(v_spieler));
end;
$$;

create or replace function public.europa_raum_beitreten(p_code text, p_name text, p_land_id text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_raum public.europa_rooms;
  v_spieler public.europa_players;
  v_anzahl integer;
  v_neu boolean := true;
begin
  if auth.uid() is null then
    raise exception 'Anmeldung fehlt' using errcode = 'EUR07';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 24 then
    raise exception 'Name ungueltig' using errcode = 'EUR05';
  end if;
  if p_land_id is not null and p_land_id !~ '^[a-z]{2}$' then
    raise exception 'Land ungueltig' using errcode = 'EUR08';
  end if;

  -- Raum sperren, damit zwei Beitritte gleichzeitig nicht 15 Spieler ergeben.
  select * into v_raum from public.europa_rooms where code = v_code for update;
  if not found then
    raise exception 'Raum nicht gefunden' using errcode = 'EUR01';
  end if;

  -- Schon im Raum? Dann nur neu verbinden (gleicher Platz, gleiches Land).
  select * into v_spieler from public.europa_players
    where raum = v_raum.id and user_id = auth.uid();
  if found then
    v_neu := false;
    if p_land_id is not null and p_land_id is distinct from v_spieler.land_id and exists (
      select 1 from public.europa_players p
      where p.raum = v_raum.id and p.land_id = p_land_id and p.id <> v_spieler.id
    ) then
      raise exception 'Land ist schon belegt' using errcode = 'EUR04';
    end if;
    update public.europa_players
      set name = v_name,
          land_id = coalesce(p_land_id, land_id),
          verbunden = true,
          letzter_kontakt = now()
      where id = v_spieler.id
      returning * into v_spieler;
  else
    if v_raum.status <> 'wartend' then
      raise exception 'Raum ist nicht mehr offen' using errcode = 'EUR03';
    end if;
    select count(*) into v_anzahl from public.europa_players where raum = v_raum.id;
    if v_anzahl >= 14 then
      raise exception 'Raum ist voll' using errcode = 'EUR02';
    end if;
    if p_land_id is not null and exists (
      select 1 from public.europa_players p where p.raum = v_raum.id and p.land_id = p_land_id
    ) then
      raise exception 'Land ist schon belegt' using errcode = 'EUR04';
    end if;
    insert into public.europa_players (raum, user_id, name, land_id)
    values (v_raum.id, auth.uid(), v_name, p_land_id)
    returning * into v_spieler;
  end if;

  update public.europa_rooms
    set spielerzahl = (select count(*) from public.europa_players p where p.raum = v_raum.id),
        aktualisiert_am = now()
    where id = v_raum.id
    returning * into v_raum;

  return jsonb_build_object('raum', to_jsonb(v_raum), 'spieler', to_jsonb(v_spieler), 'wiederverbunden', not v_neu);
end;
$$;

-- Raum nur ueber den Code suchen (fuer Beitritt/Vorschau durch Nicht-Mitglieder).
create or replace function public.europa_raum_finden(p_code text)
returns table (
  id uuid,
  code text,
  host_spieler_id uuid,
  status text,
  erstellt_am timestamptz,
  spielerzahl smallint
)
language sql stable security definer set search_path = public
as $$
  select r.id, r.code, r.host_spieler_id, r.status, r.erstellt_am, r.spielerzahl
  from public.europa_rooms r
  where r.code = upper(btrim(coalesce(p_code, '')))
  limit 1;
$$;

-- Kein oeffentlicher Aufruf (anon), nur angemeldete Nutzer.
revoke all on function public.europa_ist_im_raum(uuid) from public, anon;
revoke all on function public.europa_ist_host(uuid) from public, anon;
revoke all on function public.europa_spieler_gehoert_mir(uuid, uuid) from public, anon;
revoke all on function public.europa_spieler_ist_im_raum(uuid, uuid) from public, anon;
revoke all on function public.europa_raum_hat_platz(uuid, boolean) from public, anon;
revoke all on function public.europa_raum_aus_topic(text) from public, anon;
revoke all on function public.europa_raum_anlegen(text, text, text) from public, anon;
revoke all on function public.europa_raum_beitreten(text, text, text) from public, anon;
revoke all on function public.europa_raum_finden(text) from public, anon;
revoke all on function public.europa_alte_raeume_aufraeumen(integer) from public, anon;

grant execute on function public.europa_ist_im_raum(uuid) to authenticated;
grant execute on function public.europa_ist_host(uuid) to authenticated;
grant execute on function public.europa_spieler_gehoert_mir(uuid, uuid) to authenticated;
grant execute on function public.europa_spieler_ist_im_raum(uuid, uuid) to authenticated;
grant execute on function public.europa_raum_hat_platz(uuid, boolean) to authenticated;
grant execute on function public.europa_raum_aus_topic(text) to authenticated;
grant execute on function public.europa_raum_anlegen(text, text, text) to authenticated;
grant execute on function public.europa_raum_beitreten(text, text, text) to authenticated;
grant execute on function public.europa_raum_finden(text) to authenticated;

-- ----------------------------------------------------------------------------
-- 6. Row Level Security
-- ----------------------------------------------------------------------------
alter table public.europa_rooms enable row level security;
alter table public.europa_players enable row level security;
alter table public.europa_commands enable row level security;
alter table public.europa_saves enable row level security;

revoke all on public.europa_rooms, public.europa_players, public.europa_commands, public.europa_saves from anon;
grant select, insert, update, delete on public.europa_rooms, public.europa_players, public.europa_commands, public.europa_saves to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- --- Raeume -----------------------------------------------------------------
drop policy if exists "europa_rooms_lesen" on public.europa_rooms;
create policy "europa_rooms_lesen" on public.europa_rooms
  for select to authenticated
  using (public.europa_ist_im_raum(id));

drop policy if exists "europa_rooms_anlegen" on public.europa_rooms;
create policy "europa_rooms_anlegen" on public.europa_rooms
  for insert to authenticated
  with check (auth.uid() is not null);

-- Aendern (Status, Host-Wechsel) darf jedes Mitglied; der Trigger
-- europa_raum_update_waechter prueft den Host-Wechsel (15-Sekunden-Regel).
drop policy if exists "europa_rooms_aendern" on public.europa_rooms;
create policy "europa_rooms_aendern" on public.europa_rooms
  for update to authenticated
  using (public.europa_ist_im_raum(id))
  with check (public.europa_ist_im_raum(id));

drop policy if exists "europa_rooms_loeschen" on public.europa_rooms;
create policy "europa_rooms_loeschen" on public.europa_rooms
  for delete to authenticated
  using (public.europa_ist_host(id));

-- --- Spieler ----------------------------------------------------------------
drop policy if exists "europa_players_lesen" on public.europa_players;
create policy "europa_players_lesen" on public.europa_players
  for select to authenticated
  using (public.europa_ist_im_raum(raum));

-- Mensch: nur sich selbst (user_id = auth.uid()), Raum offen und < 14 Spieler.
-- KI: nur der Host des Raums, Raum wartend oder laufend und < 14 Spieler.
drop policy if exists "europa_players_einfuegen" on public.europa_players;
create policy "europa_players_einfuegen" on public.europa_players
  for insert to authenticated
  with check (
    (ist_ki = false and user_id = auth.uid() and public.europa_raum_hat_platz(raum, false))
    or (ist_ki = true and public.europa_ist_host(raum) and public.europa_raum_hat_platz(raum, true))
  );

-- Eigenen Eintrag aendern (Name, Land, verbunden, letzter_kontakt) oder als Host.
drop policy if exists "europa_players_aendern" on public.europa_players;
create policy "europa_players_aendern" on public.europa_players
  for update to authenticated
  using (user_id = auth.uid() or public.europa_ist_host(raum))
  with check (user_id = auth.uid() or public.europa_ist_host(raum));

drop policy if exists "europa_players_loeschen" on public.europa_players;
create policy "europa_players_loeschen" on public.europa_players
  for delete to authenticated
  using (user_id = auth.uid() or public.europa_ist_host(raum));

-- --- Befehle ----------------------------------------------------------------
drop policy if exists "europa_commands_lesen" on public.europa_commands;
create policy "europa_commands_lesen" on public.europa_commands
  for select to authenticated
  using (public.europa_ist_im_raum(raum));

-- Nur im eigenen Namen; der Host zusaetzlich fuer KI-Spieler im selben Raum.
drop policy if exists "europa_commands_einfuegen" on public.europa_commands;
create policy "europa_commands_einfuegen" on public.europa_commands
  for insert to authenticated
  with check (
    public.europa_ist_im_raum(raum)
    and (
      public.europa_spieler_gehoert_mir(spieler, raum)
      or (public.europa_ist_host(raum) and public.europa_spieler_ist_im_raum(spieler, raum))
    )
  );

drop policy if exists "europa_commands_loeschen" on public.europa_commands;
create policy "europa_commands_loeschen" on public.europa_commands
  for delete to authenticated
  using (public.europa_ist_host(raum));

-- --- Spielstand -------------------------------------------------------------
drop policy if exists "europa_saves_lesen" on public.europa_saves;
create policy "europa_saves_lesen" on public.europa_saves
  for select to authenticated
  using (public.europa_ist_im_raum(raum));

-- Schreiben (anlegen und aendern) darf nur der eingetragene Host.
drop policy if exists "europa_saves_einfuegen" on public.europa_saves;
create policy "europa_saves_einfuegen" on public.europa_saves
  for insert to authenticated
  with check (public.europa_ist_host(raum));

drop policy if exists "europa_saves_aendern" on public.europa_saves;
create policy "europa_saves_aendern" on public.europa_saves
  for update to authenticated
  using (public.europa_ist_host(raum))
  with check (public.europa_ist_host(raum));

drop policy if exists "europa_saves_loeschen" on public.europa_saves;
create policy "europa_saves_loeschen" on public.europa_saves
  for delete to authenticated
  using (public.europa_ist_host(raum));

-- ----------------------------------------------------------------------------
-- 7. Realtime: private Kanaele "europa:raum:<CODE>" (Broadcast + Presence)
-- ----------------------------------------------------------------------------
-- Nur Mitglieder duerfen den Kanal empfangen (select) und senden (insert).
-- Voraussetzung: Dashboard -> Realtime -> Settings -> "Allow public access"
-- ausschalten; Clients verbinden mit config.private = true.
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'realtime' and table_name = 'messages'
  ) then
    execute 'alter table realtime.messages enable row level security';

    if not exists (
      select 1 from pg_policies
      where schemaname = 'realtime' and tablename = 'messages' and policyname = 'europa_realtime_empfangen'
    ) then
      execute $p$
        create policy "europa_realtime_empfangen" on realtime.messages
          for select to authenticated
          using (
            realtime.messages.extension in ('broadcast', 'presence')
            and public.europa_ist_im_raum(public.europa_raum_aus_topic((select realtime.topic())))
          )
      $p$;
    end if;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'realtime' and tablename = 'messages' and policyname = 'europa_realtime_senden'
    ) then
      execute $p$
        create policy "europa_realtime_senden" on realtime.messages
          for insert to authenticated
          with check (
            realtime.messages.extension in ('broadcast', 'presence')
            and public.europa_ist_im_raum(public.europa_raum_aus_topic((select realtime.topic())))
          )
      $p$;
    end if;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 8. Aufraeumen alter Raeume
-- ----------------------------------------------------------------------------
-- Loescht Raeume, die aelter als p_alter_stunden sind und in denen seit
-- 5 Minuten niemand mehr verbunden war (Kaskade loescht Spieler, Befehle,
-- Spielstand). Rueckgabe: Anzahl geloeschter Raeume.
-- Aufruf: select public.europa_alte_raeume_aufraeumen(24);
-- Taeglich automatisch (im Supabase SQL Editor einmal ausfuehren, falls die
-- pg_cron-Erweiterung verfuegbar ist):
--   select cron.schedule('europa-aufraeumen', '15 3 * * *',
--     $$select public.europa_alte_raeume_aufraeumen(24)$$);
create or replace function public.europa_alte_raeume_aufraeumen(p_alter_stunden integer default 24)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_geloescht integer;
begin
  if p_alter_stunden is null or p_alter_stunden < 1 then
    raise exception 'p_alter_stunden muss mindestens 1 sein';
  end if;

  delete from public.europa_rooms r
  where r.erstellt_am < now() - make_interval(hours => p_alter_stunden)
    and not exists (
      select 1 from public.europa_players p
      where p.raum = r.id
        and p.verbunden
        and p.letzter_kontakt > now() - interval '5 minutes'
    );

  get diagnostics v_geloescht = row_count;
  return v_geloescht;
end;
$$;

revoke all on function public.europa_alte_raeume_aufraeumen(integer) from public, anon, authenticated;
grant execute on function public.europa_alte_raeume_aufraeumen(integer) to service_role;
