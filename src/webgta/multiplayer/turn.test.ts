import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchTurnIceServers, parseTurnResponse } from './turn.ts';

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
