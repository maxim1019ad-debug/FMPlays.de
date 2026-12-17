import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeOpenRooms,
  normalizeStoredRoomMembership,
  selectBestOpenRoom,
} from './multiplayerProtocol';

test('open room list is sanitized and best room for quick join is chosen', () => {
  const rooms = normalizeOpenRooms([
    {
      code: 'ab4k92',
      mapId: 'berlin',
      modeId: 'classic',
      status: 'waiting',
      isStreamerLobby: false,
      totalCount: 2,
    },
    {
      code: 'WINT3R',
      mapId: 'winter-wonderland',
      modeId: 'last-runner',
      status: 'waiting',
      isStreamerLobby: true,
      streamerName: 'Maxi',
      prizeLabel: '300 Spiel-Münzen',
      aliveCount: 3,
      totalCount: 4,
    },
    {
      code: 'RUN123',
      mapId: 'paris',
      modeId: 'classic',
      status: 'running',
      totalCount: 9,
    },
    {
      code: 'FULL99',
      mapId: 'paris',
      modeId: 'classic',
      status: 'waiting',
      totalCount: 200,
    },
    { code: '', status: 'waiting', totalCount: 1 },
    { code: 'AB4K92', status: 'waiting', totalCount: 1 },
  ]);

  assert.equal(rooms.length, 4);
  assert.equal(rooms[0].code, 'AB4K92');
  assert.equal(rooms[1].modeId, 'last-runner');
  assert.equal(rooms[1].prizeLabel, '300 Spiel-Münzen');
  assert.equal(rooms[1].aliveCount, 3);
  assert.equal(rooms[2].status, 'running');

  const best = selectBestOpenRoom(rooms);
  assert.ok(best);
  assert.equal(best.code, 'WINT3R');
  assert.equal(selectBestOpenRoom(rooms.filter((r) => r.status !== 'waiting')), null);
  assert.equal(selectBestOpenRoom([]), null);
});

test('stored room membership is validated for automatic rejoin', () => {
  const valid = normalizeStoredRoomMembership({
    roomCode: 'ab4k92',
    playerId: 'p_1234567890abcdef',
    playerName: '  Maxi   Runner ',
    skinId: 'frost-ninja',
    boardId: 'sled-board',
    savedAt: 123456,
  });
  assert.ok(valid);
  assert.equal(valid.roomCode, 'AB4K92');
  assert.equal(valid.playerName, 'Maxi Runner');
  assert.equal(valid.skinId, 'frost-ninja');
  assert.equal(valid.boardId, 'sled-board');

  assert.equal(normalizeStoredRoomMembership(null), null);
  assert.equal(normalizeStoredRoomMembership({ roomCode: 'AB', playerId: 'p_1' }), null);
  assert.equal(normalizeStoredRoomMembership({ roomCode: 'AB4K92', playerId: '' }), null);

  const defaults = normalizeStoredRoomMembership({ roomCode: 'AB4K92', playerId: 'p_1' });
  assert.ok(defaults);
  assert.equal(defaults.playerName, 'Runner');
  assert.equal(defaults.skinId, 'old-school');
  assert.equal(defaults.boardId, 'standard-board');
});
