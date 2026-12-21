import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { RAUMCODE_ALPHABET } from './raumcode.ts';
import { BEFEHL_MAX_BYTES, MAX_SPIELER, SPIELSTAND_MAX_BYTES } from './types.ts';

const sqlPfad = path.resolve(import.meta.dirname, '../../../supabase/europa.sql');
const sql = fs.readFileSync(sqlPfad, 'utf8');
const sqlKlein = sql.toLowerCase();

function enthaelt(text: string): void {
  assert.ok(sql.includes(text), `SQL enthaelt nicht: ${text}`);
}

test('europa.sql legt die vier Tabellen mit den erwarteten Spalten an', () => {
  enthaelt('create table if not exists public.europa_rooms');
  enthaelt('create table if not exists public.europa_players');
  enthaelt('create table if not exists public.europa_commands');
  enthaelt('create table if not exists public.europa_saves');

  // Raum
  for (const spalte of ['code text not null unique', 'host_spieler_id uuid', 'status text not null', 'erstellt_am timestamptz', 'spielerzahl smallint']) {
    enthaelt(spalte);
  }
  // Spieler
  for (const spalte of ['raum uuid not null', 'name text not null', 'land_id text', 'ist_ki boolean', 'verbunden boolean', 'letzter_kontakt timestamptz']) {
    enthaelt(spalte);
  }
  // Befehle
  for (const spalte of ['spieler uuid not null', 'runde integer not null', 'befehl jsonb not null', 'erstellt_am timestamptz']) {
    enthaelt(spalte);
  }
  // Spielstand
  for (const spalte of ['spielstand jsonb not null', 'version integer not null', 'aktualisiert_am timestamptz']) {
    enthaelt(spalte);
  }
});

test('europa.sql hat Indizes, Spalten-Pruefungen und Grenzen passend zum Client', () => {
  enthaelt('create unique index if not exists europa_players_raum_user_idx');
  enthaelt('create unique index if not exists europa_players_raum_land_idx');
  enthaelt('create index if not exists europa_commands_raum_runde_idx');
  enthaelt('create index if not exists europa_rooms_erstellt_idx');

  // Raumcode-Format = Zeichenvorrat aus raumcode.ts, ohne 0/O/1/I/L.
  enthaelt(`check (code ~ '^[${RAUMCODE_ALPHABET}]{6}$')`);
  enthaelt("check (status in ('wartend', 'laeuft', 'beendet'))");
  enthaelt(`check (spielerzahl between 0 and ${MAX_SPIELER})`);
  enthaelt(`< ${MAX_SPIELER} `);
  enthaelt('char_length(btrim(name)) between 1 and 24');
  enthaelt("check (land_id is null or land_id ~ '^[a-z]{2}$')");
  enthaelt(`pg_column_size(befehl) <= ${BEFEHL_MAX_BYTES}`);
  enthaelt(`pg_column_size(spielstand) <= ${SPIELSTAND_MAX_BYTES}`);
  enthaelt("jsonb_typeof(befehl) = 'object'");
  enthaelt("jsonb_typeof(spielstand) = 'object'");
  enthaelt("befehl ? 'spielId'");
  enthaelt("befehl ? 'typ'");
});

test('europa.sql aktiviert Row Level Security auf allen vier Tabellen', () => {
  for (const tabelle of ['europa_rooms', 'europa_players', 'europa_commands', 'europa_saves']) {
    enthaelt(`alter table public.${tabelle} enable row level security`);
  }
  assert.ok((sql.match(/revoke all on public\.europa_rooms, public\.europa_players, public\.europa_commands, public\.europa_saves from anon/gi) ?? []).length >= 1);
});

test('europa.sql: Lesen nur fuer Mitglieder, Anlegen offen, Befehle im eigenen Namen, Spielstand nur Host', () => {
  // Lesen nur Mitglieder
  enthaelt('using (public.europa_ist_im_raum(id))');
  enthaelt('using (public.europa_ist_im_raum(raum))');
  assert.ok(sql.split('public.europa_ist_im_raum(raum)').length - 1 >= 4, 'Lesen-Policies fuer Spieler, Befehle, Spielstand');

  // Raum anlegen fuer jeden angemeldeten Nutzer
  enthaelt('create policy "europa_rooms_anlegen"');
  enthaelt('with check (auth.uid() is not null)');

  // Befehle nur im eigenen Namen (Host zusaetzlich fuer KI)
  enthaelt('create policy "europa_commands_einfuegen"');
  enthaelt('public.europa_spieler_gehoert_mir(spieler, raum)');

  // Spielstand: schreiben nur Host
  enthaelt('create policy "europa_saves_einfuegen"');
  enthaelt('create policy "europa_saves_aendern"');
  const speichernAbschnitt = sql.slice(sql.indexOf('-- --- Spielstand'), sql.indexOf('-- 7. Realtime'));
  assert.ok((speichernAbschnitt.match(/with check \(public\.europa_ist_host\(raum\)\)/g) ?? []).length >= 2, 'insert + update nur Host');
  assert.ok((speichernAbschnitt.match(/using \(public\.europa_ist_host\(raum\)\)/g) ?? []).length >= 2, 'update + delete nur Host');

  // Raum-Mitgliedschaft ueber eigene Sicherheitsfunktionen (keine Rekursion)
  enthaelt('create or replace function public.europa_ist_im_raum');
  enthaelt('create or replace function public.europa_ist_host');
  enthaelt('security definer');
});

test('europa.sql: Raum anlegen/beitreten, 15-Sekunden-Host-Regel und Aufraeumen', () => {
  enthaelt('create or replace function public.europa_raum_anlegen');
  enthaelt('create or replace function public.europa_raum_beitreten');
  enthaelt('create or replace function public.europa_raum_finden');
  enthaelt("using errcode = 'EUR02'");
  enthaelt("using errcode = 'EUR01'");

  // Host-Wechsel nur durch Host/neuen Host und erst nach 15 s ohne Kontakt
  enthaelt('create or replace function public.europa_raum_update_waechter');
  enthaelt("interval '15 seconds'");
  enthaelt('create trigger europa_raum_update_waechter_trg');

  // Aufraeumen alter Raeume
  enthaelt('create or replace function public.europa_alte_raeume_aufraeumen');
  enthaelt('delete from public.europa_rooms r');
  enthaelt('p_alter_stunden');
  enthaelt('pg_cron');
});

test('europa.sql: private Realtime-Kanaele europa:raum:CODE nur fuer Mitglieder', () => {
  enthaelt("'europa:raum:' || r.code");
  enthaelt('alter table realtime.messages enable row level security');
  enthaelt('create policy "europa_realtime_empfangen" on realtime.messages');
  enthaelt('create policy "europa_realtime_senden" on realtime.messages');
  enthaelt("realtime.messages.extension in ('broadcast', 'presence')");
  enthaelt('public.europa_raum_aus_topic((select realtime.topic()))');
  assert.ok(sqlKlein.includes('kommentar') || sql.includes('-- '), 'deutsche Kommentare vorhanden');
});
