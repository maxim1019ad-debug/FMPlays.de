import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createRoom,
  generateRoomCode,
  homeCountryForSlot,
  isRoomStale,
  isValidRoomCode,
  joinRoom,
  leaveRoom,
  MAX_ROOM_PLAYERS,
  normalizeRoomCode,
  pickHost,
  PLAYER_STALE_MS,
  pruneStaleMembers,
  ROOM_TTL_MS,
  sanitizePlayerName,
} from './roomLogic.ts';

function player(id: string, name = `Spieler ${id}`) {
  return { id, name, color: '#38bdf8' };
}

test('Raumcode: 4 Zeichen ohne I/O/0/1, normalisieren und prüfen', () => {
  const values = [0.01, 0.2, 0.4, 0.6, 0.8];
  let i = 0;
  const code = generateRoomCode(() => values[i++ % values.length]!);
  assert.equal(code.length, 4);
  assert.ok(isValidRoomCode(code));
  assert.equal(normalizeRoomCode('k7mp'), 'K7MP');
  assert.equal(normalizeRoomCode(' k7-mp! '), 'K7MP');
  assert.equal(normalizeRoomCode('i0o1'), '');
  assert.equal(isValidRoomCode('K7M'), false);
});

test('Name säubern: leer wird Spieler, zu lang wird gekürzt, Sonderzeichen raus', () => {
  assert.equal(sanitizePlayerName('   '), 'Spieler');
  assert.equal(sanitizePlayerName('  Max   der  Tolle  '), 'Max der Tolle');
  assert.equal(sanitizePlayerName('<b>Max</b>'), 'b Max /b');
  assert.equal(sanitizePlayerName('ABCDEFGHIJKLMNOPQRST').length, 14);
});

test('Raum erstellen und beitreten: Host, Plätze und Startländer', () => {
  const room = createRoom('K7MP', player('a', 'Anna'), 1000);
  assert.equal(room.hostId, 'a');
  assert.equal(room.members.length, 1);
  assert.equal(room.members[0]!.slot, 0);
  assert.equal(homeCountryForSlot(0), 'G');

  const r2 = joinRoom(room, player('b', 'Ben'), 1100);
  assert.equal(r2.ok, true);
  assert.equal(r2.member?.slot, 1);
  assert.equal(homeCountryForSlot(1), 'F');

  const r3 = joinRoom(room, player('c', 'Cem'), 1200);
  const r4 = joinRoom(room, player('d', 'Dana'), 1300);
  assert.equal(r3.ok && r4.ok, true);
  assert.equal(room.members.length, 4);
  assert.equal(room.hostId, 'a');
});

test('Spielerlimit: maximal 4 Spieler, der fünfte wird abgelehnt', () => {
  const room = createRoom('K7MP', player('a'), 1000);
  for (const id of ['b', 'c', 'd']) {
    assert.equal(joinRoom(room, player(id), 1000).ok, true);
  }
  assert.equal(room.members.length, MAX_ROOM_PLAYERS);
  const full = joinRoom(room, player('e'), 1000);
  assert.equal(full.ok, false);
  assert.match(full.error ?? '', /voll/);
  assert.equal(room.members.length, MAX_ROOM_PLAYERS);
});

test('Doppelter Beitritt mit gleicher ID belegt keinen zweiten Platz', () => {
  const room = createRoom('K7MP', player('a'), 1000);
  const again = joinRoom(room, player('a', 'Anna Neu'), 1500);
  assert.equal(again.ok, true);
  assert.equal(room.members.length, 1);
  assert.equal(room.members[0]!.name, 'Anna Neu');
});

test('Verlassen: Host wechselt automatisch, leerer Raum wird geschlossen', () => {
  const room = createRoom('K7MP', player('a'), 1000);
  joinRoom(room, player('b'), 1100);
  joinRoom(room, player('c'), 1200);

  const leftHost = leaveRoom(room, 'a', 1300);
  assert.equal(leftHost.room?.hostId, 'b');
  assert.equal(leftHost.newHostId, 'b');
  assert.equal(leftHost.room?.members.length, 2);
  // Original bleibt unverändert.
  assert.equal(room.members.length, 3);

  const leftSecond = leaveRoom(leftHost.room!, 'b', 1400);
  assert.equal(leftSecond.room?.hostId, 'c');
  const empty = leaveRoom(leftSecond.room!, 'c', 1500);
  assert.equal(empty.room, null);
  assert.equal(empty.newHostId, null);
});

test('Abgelaufene Spieler werden entfernt und der Host wechselt', () => {
  const room = createRoom('K7MP', player('a'), 1000);
  joinRoom(room, player('b'), 2000);
  joinRoom(room, player('c'), 3000);
  // a und b senden kein Lebenszeichen mehr, c schon.
  const now = 3000 + PLAYER_STALE_MS + 50;
  const touched = room.members.map((m) => (m.id === 'c' ? { ...m, lastSeenAt: now } : m));
  const result = pruneStaleMembers({ ...room, members: touched }, now);
  assert.deepEqual(result.removed.sort(), ['a', 'b']);
  assert.equal(result.room?.members.length, 1);
  assert.equal(result.room?.hostId, 'c');
  assert.equal(result.newHostId, 'c');
});

test('Alte Räume werden nach Ablauf aufgeräumt', () => {
  const room = createRoom('K7MP', player('a'), 1000);
  assert.equal(isRoomStale(room, 1000 + ROOM_TTL_MS - 1), false);
  assert.equal(isRoomStale(room, 1000 + ROOM_TTL_MS + 1), true);
});

test('Host-Wahl ist deterministisch nach joinedAt, dann ID', () => {
  const members = [
    { id: 'z', name: 'Z', color: '#38bdf8', slot: 2, joinedAt: 100, lastSeenAt: 100 },
    { id: 'b', name: 'B', color: '#38bdf8', slot: 1, joinedAt: 100, lastSeenAt: 100 },
    { id: 'a', name: 'A', color: '#38bdf8', slot: 0, joinedAt: 200, lastSeenAt: 200 },
  ];
  assert.equal(pickHost(members), 'b');
  assert.equal(pickHost([]), '');
});
