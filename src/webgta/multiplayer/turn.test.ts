import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FIXED_STUN_SERVERS,
  FIXED_TURN_SERVERS,
  buildIceServers,
  fetchTurnIceServers,
  loadIceServers,
  parseTurnResponse,
  type IceServerLike,
} from './turn.ts';

test('parseTurnResponse filtert ungültige ICE-Server und behält TURN-Zugangsdaten', () => {
  const servers = parseTurnResponse({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: ['turn:global.relay.metered.ca:80', 'turn:global.relay.metered.ca:443?transport=tcp'], username: 'u', credential: 'p' },
      { urls: 'http://böse.example' },
      { urls: ['wss://kein-turn'] },
      'quatsch',
    ],
  });
  assert.equal(servers.length, 2);
  assert.equal(servers[0]!.urls, 'stun:stun.l.google.com:19302');
  assert.equal(servers[1]!.username, 'u');
  assert.equal(servers[1]!.credential, 'p');
  assert.deepEqual(parseTurnResponse({ iceServers: [] }), []);
  assert.deepEqual(parseTurnResponse(null), []);
});

test('fetchTurnIceServers liefert leere Liste, wenn Route nichts liefert oder fehlschlägt', async () => {
  const empty = await fetchTurnIceServers(async () => ({ ok: true, json: async () => ({ iceServers: [] }) }));
  assert.deepEqual(empty, []);

  const failing = await fetchTurnIceServers(async () => {
    throw new Error('offline');
  });
  assert.deepEqual(failing, []);

  const badStatus = await fetchTurnIceServers(async () => ({ ok: false, json: async () => ({}) }));
  assert.deepEqual(badStatus, []);

  const ok = await fetchTurnIceServers(async (url) => {
    assert.equal(url, '/api?mp=turn');
    return {
      ok: true,
      json: async () => ({ iceServers: [{ urls: 'turn:relay.example:443', username: 'a', credential: 'b' }] }),
    };
  });
  assert.equal(ok.length, 1);
  assert.equal(ok[0]!.urls, 'turn:relay.example:443');
});

test('buildIceServers ordnet Server, feste TURN und feste STUN in dieser Reihenfolge an', () => {
  const server: IceServerLike[] = [
    { urls: 'turn:relay.example:443', username: 'u', credential: 'p' },
  ];
  const merged = buildIceServers(server);
  const urls = merged.map((entry) => entry.urls);

  // 1. Server-Eintrag zuerst
  assert.equal(urls[0], 'turn:relay.example:443');
  assert.equal(merged[0]!.username, 'u');
  // 2. Danach feste TURN-Server (UDP, TCP, TLS)
  const fixedTurnCount = FIXED_TURN_SERVERS.reduce((n, entry) =>
    n + (Array.isArray(entry.urls) ? entry.urls.length : 1), 0);
  assert.equal(urls[1], 'turn:openrelay.metered.ca:80');
  assert.ok(urls.includes('turn:openrelay.metered.ca:80?transport=tcp'));
  assert.ok(urls.includes('turn:openrelay.metered.ca:443?transport=tcp'));
  assert.ok(urls.includes('turns:openrelay.metered.ca:443?transport=tcp'));
  // 3. STUN-Server ganz am Ende
  const firstStunIndex = merged.findIndex((entry) => String(entry.urls).startsWith('stun:'));
  assert.equal(firstStunIndex, 1 + fixedTurnCount);
  const fixedStunCount = FIXED_STUN_SERVERS.reduce((n, entry) =>
    n + (Array.isArray(entry.urls) ? entry.urls.length : 1), 0);
  assert.equal(merged.slice(firstStunIndex).length, fixedStunCount);
  assert.equal(urls[firstStunIndex], 'stun:stun.l.google.com:19302');
});

test('buildIceServers entfernt doppelte URLs und behält die erste Quelle (Server vor fest)', () => {
  const server: IceServerLike[] = [
    { urls: ['turn:openrelay.metered.ca:80', 'TURN:OPENRELAY.METERED.CA:80'], username: 'vom-server', credential: 'geheim' },
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun.l.google.com:19302' },
  ];
  const merged = buildIceServers(server);
  const urls = merged.map((entry) => String(entry.urls).toLowerCase());
  assert.equal(new Set(urls).size, urls.length);
  const entry = merged.find((item) => String(item.urls).toLowerCase() === 'turn:openrelay.metered.ca:80');
  assert.equal(entry!.username, 'vom-server');
  assert.equal(entry!.credential, 'geheim');
  // Vom Server geliefertes STUN steht vorn und wird nicht hinten wiederholt.
  assert.equal(urls[0], 'turn:openrelay.metered.ca:80');
  assert.equal(urls.filter((url) => url === 'stun:stun.l.google.com:19302').length, 1);
});

test('loadIceServers nutzt feste TURN- und STUN-Server, wenn /api leer ist oder fehlschlägt', async () => {
  const empty = await loadIceServers(async () => ({ ok: true, json: async () => ({ iceServers: [] }) }));
  assert.ok(empty.length > 0);
  assert.match(String(empty[0]!.urls), /^turn:openrelay\.metered\.ca:80/);
  assert.ok(empty.some((entry) => String(entry.urls).startsWith('turn:')));
  assert.ok(empty.some((entry) => String(entry.urls).startsWith('turns:')));
  assert.ok(empty.some((entry) => String(entry.urls).startsWith('stun:stun.l.google.com:19302')));

  const failing = await loadIceServers(async () => {
    throw new Error('offline');
  });
  assert.deepEqual(failing, empty);
});

test('loadIceServers stellt Server-Einträge vor die festen Fallback-Server', async () => {
  const merged = await loadIceServers(async () => ({
    ok: true,
    json: async () => ({
      iceServers: [{ urls: 'turn:relay.example:443', username: 'a', credential: 'b' }],
    }),
  }));
  assert.equal(merged[0]!.urls, 'turn:relay.example:443');
  assert.equal(merged[0]!.username, 'a');
  assert.equal(merged[1]!.urls, 'turn:openrelay.metered.ca:80');
  const unique = merged.map((entry) => String(entry.urls).toLowerCase());
  assert.equal(new Set(unique).size, unique.length);
});
