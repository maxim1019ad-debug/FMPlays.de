import assert from 'node:assert/strict';
import test from 'node:test';
import { clearWebgtaTurnCache, resolveWebgtaTurnIceServers, sanitizeIceServers } from './webgtaTurn.ts';

test('TURN-Route liefert ohne Umgebungsvariablen einfach keine ICE-Server', async () => {
  clearWebgtaTurnCache();
  const servers = await resolveWebgtaTurnIceServers({});
  assert.deepEqual(servers, []);
  const partial = await resolveWebgtaTurnIceServers({ METERED_API_KEY: 'key' });
  assert.deepEqual(partial, []);
  const badDomain = await resolveWebgtaTurnIceServers({ METERED_API_KEY: 'key', METERED_DOMAIN: 'javascript:alert(1)' });
  assert.deepEqual(badDomain, []);
});

test('TURN-Route lädt und filtert die Metered-Credentials und cached sie', async () => {
  clearWebgtaTurnCache();
  let calls = 0;
  const fakeFetch = (async (url: string) => {
    calls += 1;
    assert.equal(url, 'https://meinprojekt.metered.live/api/v1/turn/credentials?apiKey=secret-key');
    return {
      ok: true,
      json: async () => [
        { urls: 'stun:stun.example:80' },
        { urls: 'turn:global.relay.metered.ca:443?transport=tcp', username: 'u', credential: 'p' },
        { urls: 'http://ungültig' },
      ],
    };
  }) as unknown as typeof fetch;
  const env = { METERED_API_KEY: 'secret-key', METERED_DOMAIN: 'https://MeinProjekt.metered.live/' };
  let now = 1000;
  const first = await resolveWebgtaTurnIceServers(env, fakeFetch, () => now);
  assert.equal(first.length, 2);
  assert.equal(first[1]!.username, 'u');
  assert.equal(calls, 1);

  now += 60_000;
  const second = await resolveWebgtaTurnIceServers(env, fakeFetch, () => now);
  assert.deepEqual(second, first);
  assert.equal(calls, 1, 'Cache verhindert zweiten Abruf');

  now += 11 * 60_000;
  await resolveWebgtaTurnIceServers(env, fakeFetch, () => now);
  assert.equal(calls, 2, 'nach Ablauf wird neu geladen');
  clearWebgtaTurnCache();
});

test('TURN-Route bleibt leer, wenn Metered nicht erreichbar ist oder Fehler liefert', async () => {
  clearWebgtaTurnCache();
  const env = { METERED_API_KEY: 'k', METERED_DOMAIN: 'app.metered.live' };
  const throwing = (async () => {
    throw new Error('offline');
  }) as unknown as typeof fetch;
  assert.deepEqual(await resolveWebgtaTurnIceServers(env, throwing), []);

  const notOk = (async () => ({ ok: false, json: async () => [] })) as unknown as typeof fetch;
  assert.deepEqual(await resolveWebgtaTurnIceServers(env, notOk), []);
});

test('sanitizeIceServers akzeptiert nur stun/turn/turns-URLs', () => {
  const result = sanitizeIceServers([{ urls: ['stun:a:1', 'turn:b:2'], username: 5 }, { urls: 'ws:böse' }, null]);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0]!.urls, ['stun:a:1', 'turn:b:2']);
  assert.equal(result[0]!.username, undefined);
});
