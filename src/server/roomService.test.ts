import assert from 'node:assert/strict';
import test from 'node:test';
import type { ServerResponse } from 'node:http';
import {
  RoomServiceError,
  createRoom,
  getRoomForClient,
  joinRoom,
  kickRoomPlayer,
  leaveRoom,
  resetMemoryRoomsForTests,
  sendRoomEmote,
  startRoomMatch,
  triggerRoomBlizzard,
  updatePlayerState,
  updateRoomConfig,
} from './roomService.ts';
import { handleRoomsRequest, type VercelApiRequest } from './vercelApi.ts';

function createResponse(): ServerResponse & { body: string } {
  const res = {
    statusCode: 0,
    body: '',
    headersSent: false,
    setHeader() {
      return res;
    },
    end(body = '') {
      res.body = body;
      return res;
    },
  };
  return res as unknown as ServerResponse & { body: string };
}

function jsonReq(
  method: string,
  url: string,
  body?: Record<string, unknown>,
): VercelApiRequest {
  return {
    method,
    url,
    headers: {},
    body,
  } as unknown as VercelApiRequest;
}

test('HTTP room API creates, joins, syncs, starts and leaves a room without WebSockets', async () => {
  resetMemoryRoomsForTests();
  const createRes = createResponse();
  await handleRoomsRequest(
    jsonReq('POST', '/api/rooms', {
      playerName: 'HostRunner',
      skinId: 'old-school',
      boardId: 'standard-board',
      mapId: 'berlin',
      modeId: 'last-runner',
    }),
    createRes,
    '/api/rooms',
  );
  assert.equal(createRes.statusCode, 200);
  const created = JSON.parse(createRes.body) as {
    playerId: string;
    room: { code: string; hostId: string; players: unknown[] };
    cursor: number;
  };
  assert.equal(created.room.players.length, 1);
  assert.equal(created.room.hostId, created.playerId);

  const code = created.room.code;
  const joinRes = createResponse();
  await handleRoomsRequest(
    jsonReq('POST', `/api/rooms/${code}/join`, {
      playerName: 'GuestRunner',
      skinId: 'street-classic',
      boardId: 'sled-board',
    }),
    joinRes,
    `/api/rooms/${code}/join`,
  );
  assert.equal(joinRes.statusCode, 200);
  const joined = JSON.parse(joinRes.body) as {
    playerId: string;
    room: { players: Array<{ id: string; isHost: boolean }> };
  };
  assert.equal(joined.room.players.length, 2);
  assert.notEqual(joined.playerId, created.playerId);

  // Guest cannot change config or start -> clean 403 instead of hanging.
  const guestConfigRes = createResponse();
  await handleRoomsRequest(
    jsonReq('POST', `/api/rooms/${code}/config`, {
      playerId: joined.playerId,
      mapId: 'paris',
      modeId: 'classic',
    }),
    guestConfigRes,
    `/api/rooms/${code}/config`,
  );
  assert.equal(guestConfigRes.statusCode, 403);
  assert.equal(JSON.parse(guestConfigRes.body).code, 'NOT_HOST');

  const guestStartRes = createResponse();
  await handleRoomsRequest(
    jsonReq('POST', `/api/rooms/${code}/start`, { playerId: joined.playerId }),
    guestStartRes,
    `/api/rooms/${code}/start`,
  );
  assert.equal(guestStartRes.statusCode, 403);
  assert.equal(JSON.parse(guestStartRes.body).code, 'NOT_HOST');

  // Host configures and starts the match.
  const configRes = createResponse();
  await handleRoomsRequest(
    jsonReq('POST', `/api/rooms/${code}/config`, {
      playerId: created.playerId,
      mapId: 'paris',
      modeId: 'last-runner',
    }),
    configRes,
    `/api/rooms/${code}/config`,
  );
  assert.equal(configRes.statusCode, 200);
  assert.equal(JSON.parse(configRes.body).room.mapId, 'paris');

  const startRes = createResponse();
  await handleRoomsRequest(
    jsonReq('POST', `/api/rooms/${code}/start`, { playerId: created.playerId }),
    startRes,
    `/api/rooms/${code}/start`,
  );
  assert.equal(startRes.statusCode, 200);
  assert.equal(JSON.parse(startRes.body).room.status, 'running');

  // Player state sync works and is visible to peers on poll.
  const stateRes = createResponse();
  await handleRoomsRequest(
    jsonReq('POST', `/api/rooms/${code}/state`, {
      playerId: created.playerId,
      x: 0,
      y: 0,
      lane: 0,
      distance: 42,
      score: 420,
      coins: 3,
      alive: true,
      stumble: false,
      jetpack: false,
      hoverboard: false,
      skinId: 'old-school',
      boardId: 'standard-board',
    }),
    stateRes,
    `/api/rooms/${code}/state`,
  );
  assert.equal(stateRes.statusCode, 200);

  const pollRes = createResponse();
  await handleRoomsRequest(
    jsonReq('GET', `/api/rooms/${code}?playerId=${joined.playerId}&after=0`),
    pollRes,
    `/api/rooms/${code}`,
  );
  assert.equal(pollRes.statusCode, 200);
  const polled = JSON.parse(pollRes.body) as {
    room: { players: Array<{ id: string; distance: number }> };
    youAreInRoom: boolean;
  };
  assert.equal(polled.youAreInRoom, true);
  assert.equal(polled.room.players.find((p) => p.id === created.playerId)?.distance, 42);

  // Host leaves -> host transfers to the remaining player, room still exists.
  const leaveRes = createResponse();
  await handleRoomsRequest(
    jsonReq('POST', `/api/rooms/${code}/leave`, { playerId: created.playerId }),
    leaveRes,
    `/api/rooms/${code}/leave`,
  );
  assert.equal(leaveRes.statusCode, 200);

  const afterLeave = createResponse();
  await handleRoomsRequest(
    jsonReq('GET', `/api/rooms/${code}?playerId=${joined.playerId}&after=0`),
    afterLeave,
    `/api/rooms/${code}`,
  );
  const afterLeaveBody = JSON.parse(afterLeave.body) as {
    room: { hostId: string; players: Array<{ id: string; isHost: boolean }> };
  };
  assert.equal(afterLeaveBody.room.hostId, joined.playerId);
  assert.equal(afterLeaveBody.room.players.length, 1);
  assert.equal(afterLeaveBody.room.players[0].isHost, true);

  // Last player leaves -> room is cleaned up and GET returns a clean 404.
  const lastLeave = createResponse();
  await handleRoomsRequest(
    jsonReq('POST', `/api/rooms/${code}/leave`, { playerId: joined.playerId }),
    lastLeave,
    `/api/rooms/${code}/leave`,
  );
  const goneRes = createResponse();
  await handleRoomsRequest(
    jsonReq('GET', `/api/rooms/${code}?playerId=${joined.playerId}&after=0`),
    goneRes,
    `/api/rooms/${code}`,
  );
  assert.equal(goneRes.statusCode, 404);
  assert.equal(JSON.parse(goneRes.body).code, 'ROOM_NOT_FOUND');

  const listRes = createResponse();
  await handleRoomsRequest(jsonReq('GET', '/api/rooms'), listRes, '/api/rooms');
  assert.equal(listRes.statusCode, 200);
  const listed = JSON.parse(listRes.body) as { rooms: unknown[]; websocketAvailable: boolean };
  assert.equal(listed.websocketAvailable, false);
  assert.equal(listed.rooms.length, 0);
});

test('joining an unknown room returns a clean 404 error instead of hanging', async () => {
  resetMemoryRoomsForTests();
  const res = createResponse();
  await handleRoomsRequest(
    jsonReq('POST', '/api/rooms/ZZZZZZ/join', {
      playerName: 'LostRunner',
      skinId: 'old-school',
      boardId: 'standard-board',
    }),
    res,
    '/api/rooms/ZZZZZZ/join',
  );
  assert.equal(res.statusCode, 404);
  const body = JSON.parse(res.body) as { code: string; error: string };
  assert.equal(body.code, 'ROOM_NOT_FOUND');
  assert.ok(body.error.includes('ZZZZZZ'));
});

test('room service handles emotes, blizzard cooldown, last-runner payout and admin kick', async () => {
  resetMemoryRoomsForTests();
  const hostAcc = {
    id: 'acc-host',
    username: 'StreamerHost',
    role: 'streamer' as const,
    rankPoints: 100,
    activeSkinId: 'old-school',
    activeBoardId: 'standard-board',
  };
  const guestAcc = {
    id: 'acc-guest',
    username: 'GuestPlayer',
    role: 'player' as const,
    rankPoints: 50,
    activeSkinId: 'old-school',
    activeBoardId: 'standard-board',
  };

  const created = await createRoom(
    {
      playerName: 'StreamerHost',
      skinId: 'old-school',
      boardId: 'standard-board',
      mapId: 'berlin',
      modeId: 'last-runner',
      isStreamerLobby: true,
      prize: { type: 'fm_coins', amount: 50, label: '50 FM' },
    },
    hostAcc,
  );
  const code = created.room.code;
  const joined = await joinRoom(code, { playerName: 'GuestPlayer' }, guestAcc);
  assert.equal(joined.room.players.length, 2);

  // Duplicate join with same account reuses the seat instead of creating a ghost player.
  const rejoined = await joinRoom(code, { playerName: 'GuestPlayer' }, guestAcc);
  assert.equal(rejoined.playerId, joined.playerId);
  assert.equal(rejoined.room.players.length, 2);

  await sendRoomEmote(code, joined.playerId, '🔥');
  const afterEmote = await getRoomForClient(code, hostAcc.id ? created.playerId : null, 0);
  assert.ok(afterEmote.events.some((e) => e.type === 'room:emote'));

  await startRoomMatch(code, created.playerId);
  const blizzard = await triggerRoomBlizzard(code, created.playerId);
  assert.ok(blizzard.untilMs > Date.now());
  await assert.rejects(
    () => triggerRoomBlizzard(code, created.playerId),
    (error: unknown) => error instanceof RoomServiceError && error.code === 'BLIZZARD_COOLDOWN',
  );

  // Host is eliminated -> in last-runner with 2 players the match finishes and pays out.
  const hostState = await updatePlayerState(code, created.playerId, {
    x: 0,
    y: 0,
    lane: 0,
    distance: 120,
    score: 1200,
    coins: 4,
    alive: false,
    stumble: false,
    jetpack: false,
    hoverboard: false,
    finishedReason: 'crash',
  });
  assert.equal(hostState.finished, true);
  assert.equal(hostState.room.status, 'finished');
  assert.equal(hostState.room.podium?.length ?? 0, 2);
  assert.ok(hostState.rewards.some((r) => r.accountId === guestAcc.id && r.rank === 1));

  const payoutPoll = await getRoomForClient(code, guestAcc.id ? joined.playerId : null, 0);
  assert.ok(payoutPoll.events.some((e) => e.type === 'room:payout'));

  // Admin kick removes the player and delivers a targeted kick message on poll.
  await kickRoomPlayer(code, joined.playerId, 'Kick-Test');
  const kickedPoll = await getRoomForClient(code, joined.playerId, 0);
  assert.equal(kickedPoll.youAreInRoom, false);
  assert.equal(kickedPoll.kickedMessage, 'Kick-Test');

  // Leaving a missing room is idempotent (no 404/500).
  const leaveMissing = await leaveRoom('NOPE99', 'p_test');
  assert.equal(leaveMissing.ok, true);
});

test('prize config falls back to coins for non-streamer hosts and room config validates host', async () => {
  resetMemoryRoomsForTests();
  const playerAcc = {
    id: 'acc-player',
    username: 'Normalo',
    role: 'player' as const,
    rankPoints: 0,
  };
  const created = await createRoom(
    {
      playerName: 'Normalo',
      mapId: 'bogus',
      modeId: 'bogus',
      isStreamerLobby: true,
      prize: { type: 'fm_coins', amount: 200, label: '200 FM' },
    },
    playerAcc,
  );
  assert.equal(created.room.mapId, 'winter-wonderland');
  assert.equal(created.room.modeId, 'classic');
  assert.equal(created.room.prize?.type, 'coins');

  await assert.rejects(
    () => updateRoomConfig(created.room.code, 'unknown-player', { mapId: 'berlin', modeId: 'classic', role: 'player' }),
    (error: unknown) => error instanceof RoomServiceError && error.code === 'PLAYER_NOT_IN_ROOM',
  );
});
