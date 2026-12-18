import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PROTOCOL_VERSION,
  decodeJson,
  encodeMessage,
  fromSnapshotEntry,
  parseClientMessage,
  parseHello,
  parseHostMessage,
  sanitizeColor,
  sanitizeName,
  sanitizeProfile,
  sanitizeVehicle,
  toSnapshotEntry,
  type DriverState,
} from './protocol.ts';

test('sanitizeName entfernt Steuerzeichen, kürzt auf 16 Zeichen und fällt auf Fahrer zurück', () => {
  assert.equal(sanitizeName('  Max   Mustermann  '), 'Max Mustermann');
  assert.equal(sanitizeName('Max\u0000\u001fMustermann1234567890'), 'Max Mustermann12');
  assert.equal(sanitizeName(''), 'Fahrer');
  assert.equal(sanitizeName(undefined), 'Fahrer');
  assert.equal(sanitizeName('12345678901234567890'), '1234567890123456');
});

test('sanitizeProfile prüft Fahrzeug, Lack und Name', () => {
  const profile = sanitizeProfile({ name: 'Max', model: 'neonVan', color: 0xff0000 });
  assert.deepEqual(profile, { name: 'Max', model: 'neonVan', color: 0xff0000 });
  const fallback = sanitizeProfile({ name: 42, model: 'raumschiff', color: -5 });
  assert.equal(fallback.model, 'kestrel240');
  assert.equal(fallback.color, 0x2f6f7a);
  assert.equal(sanitizeVehicle('viperaRS'), 'viperaRS');
  assert.equal(sanitizeColor(0xffffff), 0xffffff);
  assert.equal(sanitizeColor(0x1000000), 0x2f6f7a);
});

test('Hello-Metadaten: Version muss passen, Profil wird bereinigt', () => {
  assert.deepEqual(parseHello({ v: PROTOCOL_VERSION, name: ' Max ', model: 'viperaRS', color: 0xc41f2b }), {
    name: 'Max',
    model: 'viperaRS',
    color: 0xc41f2b,
  });
  assert.equal(parseHello({ v: PROTOCOL_VERSION + 1, name: 'Max' }), null);
  assert.equal(parseHello({ name: 'Max' }), null);
  assert.equal(parseHello(null), null);
});

test('Client-Nachrichten: gültige werden geparst, falsche Version/Form abgelehnt', () => {
  const ready = parseClientMessage(encodeMessage({ t: 'ready', v: PROTOCOL_VERSION, ready: true }));
  assert.deepEqual(ready, { t: 'ready', v: PROTOCOL_VERSION, ready: true });
  assert.equal(parseClientMessage(JSON.stringify({ t: 'ready', v: 2, ready: true })), null);
  assert.equal(parseClientMessage('kein json'), null);
  assert.equal(parseClientMessage(JSON.stringify({ t: 'state', v: PROTOCOL_VERSION, x: 1, z: 2, h: 0 })), null);

  const state = parseClientMessage(
    JSON.stringify({
      t: 'state',
      v: PROTOCOL_VERSION,
      x: 10.5,
      z: -3,
      h: 1.2,
      s: 999,
      inCar: true,
      model: 'precinct9',
      color: 0x1c2f5e,
    }),
  );
  assert.ok(state && state.t === 'state');
  assert.equal(state.s, 200);
  assert.equal(state.inCar, true);
  assert.equal(state.model, 'precinct9');

  const far = parseClientMessage(
    JSON.stringify({ t: 'state', v: PROTOCOL_VERSION, x: 1e9, z: 0, h: 0, s: 0 }),
  );
  assert.equal(far, null);
});

test('Host-Nachrichten: welcome, room, snap, kicked, closed', () => {
  const welcome = parseHostMessage(
    encodeMessage({
      t: 'welcome',
      v: PROTOCOL_VERSION,
      you: 'client-1',
      code: 'K7M2QX',
      players: [{ id: 'host', name: 'Max', model: 'kestrel240', color: 0x2f6f7a, ready: true }],
      started: false,
      access: 'open',
      maxPlayers: 4,
    }),
  );
  assert.ok(welcome && welcome.t === 'welcome');
  assert.equal(welcome.players.length, 1);

  const snap = parseHostMessage(
    JSON.stringify({
      t: 'snap',
      v: PROTOCOL_VERSION,
      at: 1234,
      p: [['host', 1.5, 2.5, 0.5, 12, 1, 'bronto440', 0xe0661a]],
    }),
  );
  assert.ok(snap && snap.t === 'snap');
  assert.deepEqual(snap.p[0], ['host', 1.5, 2.5, 0.5, 12, 1, 'bronto440', 0xe0661a]);

  const kicked = parseHostMessage(JSON.stringify({ t: 'kicked', v: PROTOCOL_VERSION, reason: '  Raum   voll ' }));
  assert.ok(kicked && kicked.t === 'kicked');
  assert.equal(kicked.reason, 'Raum voll');

  assert.equal(parseHostMessage(JSON.stringify({ t: 'welcome', v: 99, you: 'x', players: [] })), null);
  assert.equal(parseHostMessage(JSON.stringify({ t: 'snap', v: PROTOCOL_VERSION, at: 0, p: 'x' })), null);
});

test('Schnappschuss-Eintrag hin und zurück', () => {
  const state: DriverState = {
    x: 12.345,
    z: -5.678,
    h: 1.23456,
    s: 17.89,
    inCar: true,
    model: 'cityCab90',
    color: 0xf2b705,
  };
  const entry = toSnapshotEntry('p1', state);
  const parsed = fromSnapshotEntry(entry);
  assert.equal(parsed.id, 'p1');
  assert.ok(Math.abs(parsed.state.x - state.x) < 0.01);
  assert.ok(Math.abs(parsed.state.h - state.h) < 0.001);
  assert.equal(parsed.state.inCar, true);
  assert.equal(parsed.state.model, 'cityCab90');
  assert.equal(parsed.state.color, 0xf2b705);
});

test('decodeJson liefert null bei kaputtem JSON und reicht Objekte durch', () => {
  assert.equal(decodeJson('{kaputt'), null);
  assert.deepEqual(decodeJson({ a: 1 }), { a: 1 });
});
