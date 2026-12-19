import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateWebgtaAccess,
  fetchWebgtaAccount,
  isAdminAccount,
  parseAdminOnlyFlag,
} from './adminAccess.ts';

test('Schalter: Standard ist "nur Admins"', () => {
  assert.equal(parseAdminOnlyFlag(undefined), true);
  assert.equal(parseAdminOnlyFlag(null), true);
  assert.equal(parseAdminOnlyFlag(''), true);
  assert.equal(parseAdminOnlyFlag('   '), true);
  assert.equal(parseAdminOnlyFlag('true'), true);
  assert.equal(parseAdminOnlyFlag('1'), true);
});

test('Schalter: false/0/off öffnet das Spiel für alle', () => {
  for (const value of ['false', 'FALSE', '0', 'off', 'no', 'nein', 'aus', ' false ']) {
    assert.equal(parseAdminOnlyFlag(value), false, `Wert ${JSON.stringify(value)}`);
  }
});

test('Zugriff: ohne Admin-Schalter ist jeder erlaubt', () => {
  const guest = evaluateWebgtaAccess(false, null);
  assert.equal(guest.allowed, true);
  assert.equal(guest.adminOnly, false);
  assert.equal(guest.loggedIn, false);
  const player = evaluateWebgtaAccess(false, { role: 'player' });
  assert.equal(player.allowed, true);
});

test('Zugriff: Admin-Schalter erlaubt nur role === admin', () => {
  const admin = evaluateWebgtaAccess(true, { role: 'admin' });
  assert.deepEqual(admin, { allowed: true, adminOnly: true, loggedIn: true, isAdmin: true });

  const player = evaluateWebgtaAccess(true, { role: 'player' });
  assert.deepEqual(player, { allowed: false, adminOnly: true, loggedIn: true, isAdmin: false });

  const streamer = evaluateWebgtaAccess(true, { role: 'streamer' });
  assert.equal(streamer.allowed, false);

  const guest = evaluateWebgtaAccess(true, null);
  assert.deepEqual(guest, { allowed: false, adminOnly: true, loggedIn: false, isAdmin: false });
});

test('isAdminAccount prüft exakt role admin', () => {
  assert.equal(isAdminAccount({ role: 'admin' }), true);
  assert.equal(isAdminAccount({ role: 'Admin' }), false);
  assert.equal(isAdminAccount({ role: 'player' }), false);
  assert.equal(isAdminAccount(null), false);
  assert.equal(isAdminAccount(undefined), false);
});

test('fetchWebgtaAccount: Admin-Konto wird erkannt', async () => {
  const account = await fetchWebgtaAccount(async () =>
    new Response(JSON.stringify({ account: { role: 'admin', username: 'Max' }, hasAdmin: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );
  assert.deepEqual(account, { role: 'admin', username: 'Max' });
});

test('fetchWebgtaAccount: ausgeloggt (401), Fehler und kaputtes JSON → null', async () => {
  assert.equal(await fetchWebgtaAccount(async () => new Response('Unauthorized', { status: 401 })), null);
  assert.equal(
    await fetchWebgtaAccount(async () => {
      throw new TypeError('offline');
    }),
    null,
  );
  assert.equal(
    await fetchWebgtaAccount(async () => new Response('kein json', { status: 200 })),
    null,
  );
  assert.equal(
    await fetchWebgtaAccount(async () => new Response(JSON.stringify({ account: { username: 'x' } }), { status: 200 })),
    null,
  );
});
