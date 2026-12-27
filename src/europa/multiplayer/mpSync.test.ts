import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildClaims,
  claimsSignature,
  fallbackNotice,
  freshPositions,
  sanitizeClaims,
  sanitizePositionPayload,
  type ClaimsSourceCountry,
  type RemotePosition,
} from './mpSync.ts';
import { PLAYER_POSITION_STALE_MS } from './roomLogic.ts';
import { isMissingTableError, SUPABASE_SETUP_SQL } from './supabaseClient.ts';

test('Position aus dem Netz: gültige Werte bleiben, Unsinn und Ausreißer werden abgelehnt/begrenzt', () => {
  const ok = sanitizePositionPayload({ x: 12.5, y: 1, z: -34, yaw: 1.2, moving: true, sprint: true }, 'player-a');
  assert.ok(ok);
  assert.equal(ok.x, 12.5);
  assert.equal(ok.z, -34);
  assert.equal(ok.moving, true);
  assert.equal(ok.sprint, true);
  assert.equal(sanitizePositionPayload({ x: Number.NaN, z: 0 }, 'a'), null);
  assert.equal(sanitizePositionPayload({ x: 0, z: Number.POSITIVE_INFINITY }, 'a'), null);
  assert.equal(sanitizePositionPayload({ x: 0, z: 0 }, ''), null);
  const clamped = sanitizePositionPayload({ x: 9999, y: -999, z: -9999, yaw: 0, moving: false }, 'b');
  assert.ok(clamped);
  assert.equal(clamped.x, 200);
  assert.equal(clamped.z, -200);
  assert.equal(clamped.y, -50);
});

test('Sync: alte Positionen verschwinden nach Ablauf der Frist, frische bleiben', () => {
  const now = 50_000;
  const positions: RemotePosition[] = [
    { id: 'a', x: 0, y: 0, z: 0, yaw: 0, moving: false, seenAt: now - 500 },
    { id: 'b', x: 1, y: 0, z: 1, yaw: 0, moving: true, seenAt: now - PLAYER_POSITION_STALE_MS - 1 },
    { id: 'c', x: 2, y: 0, z: 2, yaw: 0, moving: false, seenAt: now - PLAYER_POSITION_STALE_MS },
  ];
  const fresh = freshPositions(positions, now, PLAYER_POSITION_STALE_MS).map((p) => p.id);
  assert.deepEqual(fresh, ['a', 'c']);
});

test('Besitz und Bunker: nur eigene Länder werden gesendet, Bunkerstand bleibt erhalten', () => {
  const views: Record<string, ClaimsSourceCountry> = {
    G: { code: 'G', name: 'Deutschland', isPlayer: true, bunkerTroops: 4 },
    F: { code: 'F', name: 'Frankreich', isPlayer: true, bunkerTroops: 0 },
    P: { code: 'P', name: 'Polen', isPlayer: false, bunkerTroops: 9 },
  };
  const claims = buildClaims(views, 1234);
  assert.deepEqual(
    claims.countries.map((c) => [c.code, c.bunkerTroops]),
    [['F', 0], ['G', 4]],
  );
  assert.equal(claims.updatedAt, 1234);
  const again = buildClaims(views, 9999);
  assert.equal(claimsSignature(claims), claimsSignature(again));
  const changed = buildClaims({ ...views, G: { ...views.G!, bunkerTroops: 5 } }, 9999);
  assert.notEqual(claimsSignature(claims), claimsSignature(changed));
});

test('Fremde Besitzdaten werden geprüft und begrenzt, kaputte Daten ignoriert', () => {
  assert.equal(sanitizeClaims(null), null);
  assert.equal(sanitizeClaims({ countries: 'nein' }), null);
  const clean = sanitizeClaims({
    countries: [
      { code: 'G', name: 'Deutschland', bunkerTroops: 2 },
      { code: '', name: 'Leer', bunkerTroops: 1 },
      { code: 'F', name: '<script>', bunkerTroops: 5000 },
    ],
    updatedAt: 77,
  });
  assert.ok(clean);
  assert.equal(clean.countries.length, 2);
  assert.equal(clean.countries[1]!.bunkerTroops, 999);
  assert.equal(clean.countries[0]!.name, 'Deutschland');
});

test('Rückfall ohne Tabellen: fehlende Tabelle wird erkannt und klar gemeldet', () => {
  assert.equal(isMissingTableError({ code: 'PGRST205', message: 'Could not find the table' }), true);
  assert.equal(isMissingTableError({ code: '42P01', message: 'relation does not exist' }), true);
  assert.equal(isMissingTableError({ code: '23505', message: 'duplicate key' }), false);
  assert.equal(isMissingTableError(null), false);
  const notice = fallbackNotice('table');
  assert.match(notice, /Einzelspieler/);
  assert.match(notice, /SQL/);
  assert.match(fallbackNotice('offline'), /Einzelspieler/);
  assert.match(fallbackNotice('network'), /Einzelspieler/);
});

test('Setup-SQL enthält Tabellen, Spalten, RLS-Policies und Realtime-Aktivierung', () => {
  for (const needle of [
    'create table if not exists public.europa_rooms',
    'create table if not exists public.europa_players',
    'owned_countries',
    'bunker_troops',
    'enable row level security',
    'create policy "europa_rooms read"',
    'create policy "europa_players read"',
    'alter publication supabase_realtime add table public.europa_rooms',
    'alter publication supabase_realtime add table public.europa_players',
  ]) {
    assert.ok(SUPABASE_SETUP_SQL.includes(needle), `SQL fehlt: ${needle}`);
  }
});
