import crypto from 'node:crypto';
import { HOVERBOARDS_CATALOG, getRankTier } from '../data/catalog.ts';
import { normalizeMapId, normalizeModeId, type GameModeId, type MapId } from '../data/maps.ts';
import {
  computeStaggeredStartAssignment,
  generateRoomCode,
  normalizeRoomCode,
  sanitizePlayerName,
  type EmoteSymbol,
  type PodiumEntry,
  type RemotePlayerState,
  type RoomSnapshot,
  type RoomStatus,
  type StreamerPrizeConfig,
} from '../utils/multiplayerProtocol.ts';
import { hasDatabaseUrl, queryDatabase, withDatabaseTransaction } from './db.ts';

export interface RoomPlayerRecord extends RemotePlayerState {
  accountId: string | null;
  lastSeenAt: number;
  eliminatedAt: number | null;
}

export interface PayoutReward {
  playerId: string;
  accountId: string;
  rank: number;
  rankPoints: number;
  prize: StreamerPrizeConfig | null;
}

export interface PayoutPayload {
  winnerId: string;
  winnerName: string;
  prizeLabel: string;
  podium: PodiumEntry[];
}

export interface RoomEventRecord {
  id: number;
  type: 'room:blizzard' | 'room:emote' | 'room:payout' | 'room:kicked';
  targetPlayerId: string | null;
  payload: Record<string, unknown>;
  createdAt: number;
}

export interface StoredRoom {
  code: string;
  hostId: string;
  mapId: MapId;
  modeId: GameModeId;
  seed: number;
  status: RoomStatus;
  isStreamerLobby: boolean;
  streamerName: string | null;
  prize: StreamerPrizeConfig | null;
  previousWinnerId: string | null;
  previousWinnerName: string | null;
  blizzardActiveUntil: number;
  blizzardCooldownUntil: number;
  podium: PodiumEntry[];
  payoutDistributed: boolean;
  payout: PayoutPayload | null;
  rewards: PayoutReward[];
  createdAt: number;
  updatedAt: number;
  players: Record<string, RoomPlayerRecord>;
  events: RoomEventRecord[];
  nextEventId: number;
  kicked: Record<string, { message: string; at: number }>;
}

export interface RoomAccountContext {
  id: string;
  username: string;
  role: 'player' | 'streamer' | 'admin';
  rankPoints: number;
  activeSkinId?: string;
  activeBoardId?: string;
}

export interface RoomClientEvent {
  id: number;
  type: RoomEventRecord['type'];
  payload: Record<string, unknown>;
}

export interface RoomCursorResponse {
  room: RoomSnapshot;
  events: RoomClientEvent[];
  cursor: number;
  youAreInRoom: boolean;
  kickedMessage?: string;
}

export class RoomServiceError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'RoomServiceError';
  }
}

export const ROOM_PLAYER_TIMEOUT_MS = 120_000;
export const ROOM_TOUCH_INTERVAL_MS = 15_000;
const MAX_PLAYERS_PER_ROOM = 200;
const MAX_ROOM_EVENTS = 80;
const MAX_ROOM_AGE_MS = 12 * 60 * 60 * 1000;
const KICKED_MEMORY_MS = 120_000;
const TABLE_NAME = 'multiplayer_rooms';

// Local dev / unit tests run without a database: keep rooms in memory.
const memoryRooms = new Map<string, StoredRoom>();

function isProductionRuntime(): boolean {
  return Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
}

export function isRoomPersistenceAvailable(): boolean {
  return hasDatabaseUrl() || !isProductionRuntime();
}

function assertRoomPersistence(): void {
  if (!isRoomPersistenceAvailable()) {
    throw new RoomServiceError(
      503,
      'DATABASE_URL_MISSING',
      'Multiplayer benötigt eine Datenbankverbindung: DATABASE_URL muss in der Vercel-Umgebung gesetzt sein.',
    );
  }
}

function cloneRoom(room: StoredRoom): StoredRoom {
  return JSON.parse(JSON.stringify(room)) as StoredRoom;
}

function normalizeStoredRoom(raw: unknown): StoredRoom | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const room = raw as Partial<StoredRoom>;
  if (typeof room.code !== 'string' || !room.code) return null;
  const now = Date.now();
  const players: Record<string, RoomPlayerRecord> = {};
  if (room.players && typeof room.players === 'object') {
    for (const [id, rawPlayer] of Object.entries(room.players)) {
      if (!rawPlayer || typeof rawPlayer !== 'object') continue;
      const p = rawPlayer as Partial<RoomPlayerRecord>;
      if (typeof p.id !== 'string' || !p.id) continue;
      players[id] = {
        id: p.id,
        name: typeof p.name === 'string' ? p.name : 'Runner',
        skinId: typeof p.skinId === 'string' ? p.skinId : 'old-school',
        boardId: typeof p.boardId === 'string' ? p.boardId : 'standard-board',
        isHost: Boolean(p.isHost),
        isStreamer: Boolean(p.isStreamer),
        hasIceCrown: Boolean(p.hasIceCrown),
        rankTier: typeof p.rankTier === 'string' ? p.rankTier : undefined,
        connected: p.connected !== false,
        alive: p.alive !== false,
        x: Number.isFinite(p.x) ? Number(p.x) : 0,
        y: Number.isFinite(p.y) ? Number(p.y) : 0,
        lane: Number.isFinite(p.lane) ? Number(p.lane) : 0,
        distance: Number.isFinite(p.distance) ? Number(p.distance) : 0,
        score: Number.isFinite(p.score) ? Number(p.score) : 0,
        coins: Number.isFinite(p.coins) ? Number(p.coins) : 0,
        stumble: Boolean(p.stumble),
        jetpack: Boolean(p.jetpack),
        hoverboard: Boolean(p.hoverboard),
        emote: (p.emote as EmoteSymbol | null | undefined) ?? null,
        emoteAt: Number.isFinite(p.emoteAt) ? Number(p.emoteAt) : 0,
        finishedReason: typeof p.finishedReason === 'string' ? p.finishedReason : null,
        spawnDelaySec: Number.isFinite(p.spawnDelaySec) ? Number(p.spawnDelaySec) : 0,
        spawnLane: p.spawnLane === -1 || p.spawnLane === 1 ? p.spawnLane : 0,
        accountId: typeof p.accountId === 'string' ? p.accountId : null,
        lastSeenAt: Number.isFinite(p.lastSeenAt) ? Number(p.lastSeenAt) : now,
        eliminatedAt: Number.isFinite(p.eliminatedAt) ? Number(p.eliminatedAt) : null,
      };
    }
  }
  return {
    code: room.code,
    hostId: typeof room.hostId === 'string' ? room.hostId : Object.keys(players)[0] ?? '',
    mapId: normalizeMapId(room.mapId),
    modeId: normalizeModeId(room.modeId),
    seed: Number.isFinite(room.seed) ? Number(room.seed) : 1,
    status: room.status === 'running' || room.status === 'finished' ? room.status : 'waiting',
    isStreamerLobby: Boolean(room.isStreamerLobby),
    streamerName: typeof room.streamerName === 'string' ? room.streamerName : null,
    prize: room.prize && typeof room.prize === 'object' ? (room.prize as StreamerPrizeConfig) : null,
    previousWinnerId: typeof room.previousWinnerId === 'string' ? room.previousWinnerId : null,
    previousWinnerName: typeof room.previousWinnerName === 'string' ? room.previousWinnerName : null,
    blizzardActiveUntil: Number.isFinite(room.blizzardActiveUntil) ? Number(room.blizzardActiveUntil) : 0,
    blizzardCooldownUntil: Number.isFinite(room.blizzardCooldownUntil) ? Number(room.blizzardCooldownUntil) : 0,
    podium: Array.isArray(room.podium) ? (room.podium as PodiumEntry[]) : [],
    payoutDistributed: Boolean(room.payoutDistributed),
    payout: room.payout && typeof room.payout === 'object' ? (room.payout as PayoutPayload) : null,
    rewards: Array.isArray(room.rewards) ? (room.rewards as PayoutReward[]) : [],
    createdAt: Number.isFinite(room.createdAt) ? Number(room.createdAt) : now,
    updatedAt: Number.isFinite(room.updatedAt) ? Number(room.updatedAt) : now,
    players,
    events: Array.isArray(room.events) ? (room.events as RoomEventRecord[]) : [],
    nextEventId: Number.isFinite(room.nextEventId) ? Number(room.nextEventId) : 1,
    kicked: room.kicked && typeof room.kicked === 'object' ? room.kicked : {},
  };
}

export function sanitizePrizeConfig(
  raw: StreamerPrizeConfig | null | undefined,
  role: RoomAccountContext['role'] | null,
): StreamerPrizeConfig | null {
  if (!raw) return null;
  const canAwardFmCoins = role === 'streamer' || role === 'admin';
  const type = raw.type;
  if (type === 'fm_coins') {
    if (!canAwardFmCoins) {
      return { type: 'coins', amount: 250, label: '250 Spiel-Münzen' };
    }
    const amt = Math.max(10, Math.min(250, Math.floor(raw.amount || 50)));
    return { type: 'fm_coins', amount: amt, label: `${amt} seltene FM Münzen` };
  }
  if (type === 'board') {
    const board = HOVERBOARDS_CATALOG.find((b) => b.id === raw.itemId) ?? HOVERBOARDS_CATALOG[1];
    return { type: 'board', amount: 1, itemId: board.id, label: `Board: ${board.name}` };
  }
  if (type === 'badge') {
    return { type: 'badge', amount: 1, itemId: 'streamer-champion', label: 'Champion-Abzeichen' };
  }
  if (type === 'rank_points') {
    const amt = Math.max(50, Math.min(300, Math.floor(raw.amount || 120)));
    return { type: 'rank_points', amount: amt, label: `+${amt} Rang-Punkte` };
  }
  const amt = Math.max(100, Math.min(2500, Math.floor(raw.amount || 300)));
  return { type: 'coins', amount: amt, label: `${amt} Spiel-Münzen` };
}

function serializePlayer(p: RoomPlayerRecord): RemotePlayerState {
  return {
    id: p.id,
    name: p.name,
    skinId: p.skinId,
    boardId: p.boardId,
    isHost: p.isHost,
    isStreamer: p.isStreamer,
    hasIceCrown: p.hasIceCrown,
    rankTier: p.rankTier,
    connected: p.connected,
    alive: p.alive,
    x: p.x,
    y: p.y,
    lane: p.lane,
    distance: p.distance,
    score: p.score,
    coins: p.coins,
    stumble: p.stumble,
    jetpack: p.jetpack,
    hoverboard: p.hoverboard,
    emote: p.emote,
    emoteAt: p.emoteAt,
    finishedReason: p.finishedReason,
    spawnDelaySec: p.spawnDelaySec,
    spawnLane: p.spawnLane,
  };
}

export function serializeRoom(room: StoredRoom): RoomSnapshot {
  const playersArr = Object.values(room.players);
  return {
    code: room.code,
    hostId: room.hostId,
    mapId: room.mapId,
    modeId: room.modeId,
    seed: room.seed,
    status: room.status,
    isStreamerLobby: room.isStreamerLobby,
    streamerName: room.streamerName,
    prize: room.prize,
    previousWinnerId: room.previousWinnerId,
    previousWinnerName: room.previousWinnerName,
    blizzardActiveUntil: room.blizzardActiveUntil,
    blizzardCooldownUntil: room.blizzardCooldownUntil,
    aliveCount: playersArr.filter((p) => p.alive).length,
    totalCount: playersArr.length,
    podium: room.podium,
    players: playersArr.map(serializePlayer),
  };
}

function pushEvent(
  room: StoredRoom,
  type: RoomEventRecord['type'],
  targetPlayerId: string | null,
  payload: Record<string, unknown>,
): void {
  const id = room.nextEventId++;
  room.events.push({
    id,
    type,
    targetPlayerId,
    payload,
    createdAt: Date.now(),
  });
  if (room.events.length > MAX_ROOM_EVENTS) {
    room.events.splice(0, room.events.length - MAX_ROOM_EVENTS);
  }
}

function transferHostIfNeeded(room: StoredRoom): void {
  const players = Object.values(room.players);
  if (players.length === 0) return;
  const currentHost = room.players[room.hostId];
  if (currentHost) {
    for (const p of players) p.isHost = p.id === currentHost.id;
    return;
  }
  const nextHost = players[0];
  room.hostId = nextHost.id;
  for (const p of players) p.isHost = p.id === nextHost.id;
}

function pruneRoom(room: StoredRoom, now: number): void {
  for (const [id, p] of Object.entries(room.players)) {
    if (now - p.lastSeenAt > ROOM_PLAYER_TIMEOUT_MS) {
      delete room.players[id];
    }
  }
  for (const [id, kicked] of Object.entries(room.kicked)) {
    if (now - kicked.at > KICKED_MEMORY_MS) delete room.kicked[id];
  }
  transferHostIfNeeded(room);
}

function maybeFinalizeRunningRoom(room: StoredRoom): boolean {
  if (room.status !== 'running' || room.payoutDistributed) return false;
  const playersArr = Object.values(room.players);
  const aliveList = playersArr.filter((p) => p.alive);
  const shouldFinish =
    aliveList.length === 0 ||
    (room.modeId === 'last-runner' && playersArr.length > 1 && aliveList.length <= 1);
  if (!shouldFinish) return false;
  finalizeRoom(room);
  return true;
}

function finalizeRoom(room: StoredRoom): void {
  if (room.payoutDistributed) return;
  room.payoutDistributed = true;
  room.status = 'finished';

  const ranked = Object.values(room.players).sort((a, b) => {
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    if (b.distance !== a.distance) return b.distance - a.distance;
    return b.score - a.score;
  });

  const rankRewards = [120, 75, 45];
  const podium: PodiumEntry[] = ranked.slice(0, 3).map((p, idx) => ({
    rank: (idx + 1) as 1 | 2 | 3,
    playerId: p.id,
    name: p.name,
    skinId: p.skinId,
    boardId: p.boardId,
    distance: Math.round(p.distance),
    score: Math.round(p.score),
    rankPointsAwarded: rankRewards[idx] ?? 20,
  }));
  room.podium = podium;
  room.rewards = ranked.map((p, idx) => ({
    playerId: p.id,
    accountId: p.accountId ?? '',
    rank: idx + 1,
    rankPoints: idx < 3 ? rankRewards[idx] : 20,
    prize: idx === 0 ? room.prize : null,
  }));

  const winner = ranked[0];
  if (winner) {
    room.previousWinnerId = winner.accountId ?? winner.id;
    room.previousWinnerName = winner.name;
    for (const p of Object.values(room.players)) {
      p.hasIceCrown = p.id === winner.id;
    }
    room.payout = {
      winnerId: winner.id,
      winnerName: winner.name,
      prizeLabel: room.prize?.label ?? '+120 Rang-Punkte',
      podium,
    };
    pushEvent(room, 'room:payout', null, { ...room.payout });
  }
}

async function insertRoom(room: StoredRoom): Promise<void> {
  if (hasDatabaseUrl()) {
    const rows = await queryDatabase(
      `INSERT INTO ${TABLE_NAME} (code, state, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (code) DO NOTHING
       RETURNING code`,
      [room.code, JSON.stringify(room)],
    );
    if (rows.length === 0) {
      throw new RoomServiceError(409, 'ROOM_CODE_CONFLICT', 'Raumcode bereits vergeben, bitte erneut versuchen.');
    }
    return;
  }
  memoryRooms.set(room.code, room);
}

type RoomMutationOutcome<T> = { room: StoredRoom; result: T };

async function mutateRoom<T>(
  code: string,
  mutator: (room: StoredRoom, now: number) => T,
  options: { allowMissing?: boolean } = {},
): Promise<RoomMutationOutcome<T> | null> {
  assertRoomPersistence();
  const now = Date.now();
  if (hasDatabaseUrl()) {
    return withDatabaseTransaction(async (client) => {
      const selected = await client.query<{ state: unknown }>(
        `SELECT state FROM ${TABLE_NAME} WHERE code = $1 FOR UPDATE`,
        [code],
      );
      if (selected.rows.length === 0) {
        if (options.allowMissing) return null;
        throw new RoomServiceError(404, 'ROOM_NOT_FOUND', `Raum "${code}" wurde nicht gefunden.`);
      }
      const room = normalizeStoredRoom(selected.rows[0].state);
      if (!room) {
        if (options.allowMissing) return null;
        throw new RoomServiceError(404, 'ROOM_NOT_FOUND', `Raum "${code}" wurde nicht gefunden.`);
      }
      pruneRoom(room, now);
      const result = mutator(room, now);
      room.updatedAt = now;
      if (Object.keys(room.players).length === 0) {
        await client.query(`DELETE FROM ${TABLE_NAME} WHERE code = $1`, [code]);
      } else {
        await client.query(
          `UPDATE ${TABLE_NAME} SET state = $2::jsonb, updated_at = NOW() WHERE code = $1`,
          [code, JSON.stringify(room)],
        );
      }
      return { room, result };
    });
  }

  const existing = memoryRooms.get(code);
  if (!existing) {
    if (options.allowMissing) return null;
    throw new RoomServiceError(404, 'ROOM_NOT_FOUND', `Raum "${code}" wurde nicht gefunden.`);
  }
  const room = cloneRoom(existing);
  pruneRoom(room, now);
  const result = mutator(room, now);
  room.updatedAt = now;
  if (Object.keys(room.players).length === 0) {
    memoryRooms.delete(code);
  } else {
    memoryRooms.set(code, cloneRoom(room));
  }
  return { room, result };
}

async function readRoom(code: string): Promise<StoredRoom | null> {
  assertRoomPersistence();
  if (hasDatabaseUrl()) {
    const rows = await queryDatabase<{ state: unknown }>(
      `SELECT state FROM ${TABLE_NAME} WHERE code = $1`,
      [code],
    );
    if (rows.length === 0) return null;
    return normalizeStoredRoom(rows[0].state);
  }
  const room = memoryRooms.get(code);
  return room ? cloneRoom(room) : null;
}

function createPlayerId(): string {
  return `p_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function clampSkinId(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, 48) : fallback;
}

function buildPlayer(
  id: string,
  account: RoomAccountContext | null,
  input: { playerName?: unknown; skinId?: unknown; boardId?: unknown },
  options: { isHost: boolean; staggerIndex: number; alive: boolean; hasIceCrown: boolean },
): RoomPlayerRecord {
  const stagger = computeStaggeredStartAssignment(options.staggerIndex);
  const name = sanitizePlayerName(account?.username || String(input.playerName ?? ''));
  return {
    id,
    accountId: account?.id ?? null,
    name,
    skinId: clampSkinId(input.skinId, account?.activeSkinId || 'old-school'),
    boardId: clampSkinId(input.boardId, account?.activeBoardId || 'standard-board'),
    isHost: options.isHost,
    isStreamer: account?.role === 'streamer' || account?.role === 'admin',
    hasIceCrown: options.hasIceCrown,
    rankTier: getRankTier(account?.rankPoints ?? 0).name,
    connected: true,
    alive: options.alive,
    x: stagger.spawnLane * 2.8,
    y: 0,
    lane: stagger.spawnLane,
    distance: 0,
    score: 0,
    coins: 0,
    stumble: false,
    jetpack: false,
    hoverboard: false,
    emote: null,
    emoteAt: 0,
    finishedReason: null,
    spawnDelaySec: stagger.spawnDelaySec,
    spawnLane: stagger.spawnLane,
    lastSeenAt: Date.now(),
    eliminatedAt: null,
  };
}

export async function createRoom(
  input: {
    playerName?: unknown;
    skinId?: unknown;
    boardId?: unknown;
    mapId?: unknown;
    modeId?: unknown;
    isStreamerLobby?: unknown;
    prize?: StreamerPrizeConfig | null;
  },
  account: RoomAccountContext | null,
): Promise<{ playerId: string; playerIdForAccount: string; room: RoomSnapshot; cursor: number }> {
  assertRoomPersistence();
  const now = Date.now();
  const playerId = createPlayerId();
  const modeId = normalizeModeId(typeof input.modeId === 'string' ? input.modeId : undefined);
  const mapId = normalizeMapId(typeof input.mapId === 'string' ? input.mapId : undefined);
  const isStreamerLobby = Boolean(input.isStreamerLobby);
  const prize = sanitizePrizeConfig(input.prize, account?.role ?? null);
  const player = buildPlayer(playerId, account, input, {
    isHost: true,
    staggerIndex: 0,
    alive: true,
    hasIceCrown: false,
  });

  for (let attempt = 0; attempt < 12; attempt++) {
    const code = generateRoomCode();
    const room: StoredRoom = {
      code,
      hostId: playerId,
      mapId,
      modeId,
      seed: Math.floor(Math.random() * 1_000_000_000) + 1,
      status: 'waiting',
      isStreamerLobby,
      streamerName: isStreamerLobby ? player.name : null,
      prize,
      previousWinnerId: null,
      previousWinnerName: null,
      blizzardActiveUntil: 0,
      blizzardCooldownUntil: 0,
      podium: [],
      payoutDistributed: false,
      payout: null,
      rewards: [],
      createdAt: now,
      updatedAt: now,
      players: { [playerId]: player },
      events: [],
      nextEventId: 1,
      kicked: {},
    };
    try {
      if (memoryRooms.has(code)) continue;
      await insertRoom(room);
      return { playerId, playerIdForAccount: playerId, room: serializeRoom(room), cursor: 0 };
    } catch (error) {
      if (error instanceof RoomServiceError && error.code === 'ROOM_CODE_CONFLICT') continue;
      throw error;
    }
  }
  throw new RoomServiceError(503, 'ROOM_CODE_UNAVAILABLE', 'Es konnte kein freier Raumcode erzeugt werden.');
}

export async function joinRoom(
  rawCode: string,
  input: { playerName?: unknown; skinId?: unknown; boardId?: unknown; playerId?: unknown },
  account: RoomAccountContext | null,
): Promise<{ playerId: string; room: RoomSnapshot; cursor: number }> {
  const code = normalizeRoomCode(rawCode);
  if (!code) throw new RoomServiceError(400, 'INVALID_ROOM_CODE', 'Ungültiger Raumcode.');
  const outcome = await mutateRoom(code, (room, now) => {
    // Re-use an existing membership for the same account or player id to avoid ghost duplicates.
    const requestedPlayerId = typeof input.playerId === 'string' ? input.playerId.trim() : '';
    for (const p of Object.values(room.players)) {
      if (requestedPlayerId && p.id === requestedPlayerId) {
        p.lastSeenAt = now;
        p.connected = true;
        return p.id;
      }
      if (account?.id && p.accountId === account.id) {
        p.lastSeenAt = now;
        p.connected = true;
        return p.id;
      }
    }
    if (Object.keys(room.players).length >= MAX_PLAYERS_PER_ROOM) {
      throw new RoomServiceError(409, 'ROOM_FULL', 'Die Lobby ist voll.');
    }
    if (room.status === 'finished') {
      room.status = 'waiting';
      room.podium = [];
      room.payoutDistributed = false;
      room.payout = null;
      room.rewards = [];
      for (const p of Object.values(room.players)) {
        p.alive = true;
        p.finishedReason = null;
        p.eliminatedAt = null;
      }
    }
    const playerId = createPlayerId();
    const player = buildPlayer(playerId, account, input, {
      isHost: false,
      staggerIndex: Object.keys(room.players).length,
      alive: room.status !== 'running',
      hasIceCrown: Boolean(
        room.previousWinnerId &&
          (account?.id === room.previousWinnerId || playerId === room.previousWinnerId),
      ),
    });
    room.players[playerId] = player;
    if (room.status === 'running') {
      player.alive = false;
      player.finishedReason = 'late-join';
    }
    return playerId;
  });
  if (!outcome) throw new RoomServiceError(404, 'ROOM_NOT_FOUND', `Raum "${code}" wurde nicht gefunden.`);
  return {
    playerId: outcome.result,
    room: serializeRoom(outcome.room),
    cursor: outcome.room.nextEventId - 1,
  };
}

export async function leaveRoom(code: string, playerId: string): Promise<{ ok: boolean }> {
  const cleanCode = normalizeRoomCode(code);
  if (!cleanCode || !playerId) return { ok: true };
  const outcome = await mutateRoom(
    cleanCode,
    (room) => {
      if (room.players[playerId]) {
        delete room.players[playerId];
        transferHostIfNeeded(room);
        maybeFinalizeRunningRoom(room);
      }
      return true;
    },
    { allowMissing: true },
  );
  void outcome;
  return { ok: true };
}

export async function updateRoomConfig(
  code: string,
  playerId: string,
  input: { mapId?: unknown; modeId?: unknown; prize?: StreamerPrizeConfig | null; role: RoomAccountContext['role'] | null },
): Promise<{ room: RoomSnapshot }> {
  const cleanCode = normalizeRoomCode(code);
  const outcome = await mutateRoom(cleanCode, (room, now) => {
    const player = room.players[playerId];
    if (!player) throw new RoomServiceError(404, 'PLAYER_NOT_IN_ROOM', 'Du bist nicht in diesem Raum.');
    if (room.hostId !== playerId) {
      throw new RoomServiceError(403, 'NOT_HOST', 'Nur der Host kann die Lobby-Einstellungen ändern.');
    }
    room.mapId = normalizeMapId(typeof input.mapId === 'string' ? input.mapId : room.mapId);
    room.modeId = normalizeModeId(typeof input.modeId === 'string' ? input.modeId : room.modeId);
    if (input.prize !== undefined) {
      room.prize = sanitizePrizeConfig(input.prize, input.role);
    }
    player.lastSeenAt = now;
    return true;
  });
  if (!outcome) throw new RoomServiceError(404, 'ROOM_NOT_FOUND', 'Raum nicht gefunden.');
  return { room: serializeRoom(outcome.room) };
}

export async function startRoomMatch(
  code: string,
  playerId: string,
): Promise<{ room: RoomSnapshot }> {
  const cleanCode = normalizeRoomCode(code);
  const outcome = await mutateRoom(cleanCode, (room, now) => {
    const player = room.players[playerId];
    if (!player) throw new RoomServiceError(404, 'PLAYER_NOT_IN_ROOM', 'Du bist nicht in diesem Raum.');
    if (room.hostId !== playerId) {
      throw new RoomServiceError(403, 'NOT_HOST', 'Nur der Host kann das Rennen starten.');
    }
    room.seed = Math.floor(Math.random() * 1_000_000_000) + 1;
    room.status = 'running';
    room.podium = [];
    room.payoutDistributed = false;
    room.payout = null;
    room.rewards = [];
    room.blizzardActiveUntil = 0;
    let idx = 0;
    for (const p of Object.values(room.players)) {
      const stagger = computeStaggeredStartAssignment(idx++);
      p.alive = true;
      p.lane = stagger.spawnLane;
      p.x = stagger.spawnLane * 2.8;
      p.y = 0;
      p.distance = 0;
      p.score = 0;
      p.coins = 0;
      p.stumble = false;
      p.jetpack = false;
      p.hoverboard = false;
      p.finishedReason = null;
      p.eliminatedAt = null;
      p.spawnDelaySec = stagger.spawnDelaySec;
      p.spawnLane = stagger.spawnLane;
      p.lastSeenAt = now;
      p.hasIceCrown = Boolean(
        room.previousWinnerId &&
          (p.accountId === room.previousWinnerId || p.id === room.previousWinnerId),
      );
    }
    return true;
  });
  if (!outcome) throw new RoomServiceError(404, 'ROOM_NOT_FOUND', 'Raum nicht gefunden.');
  return { room: serializeRoom(outcome.room) };
}

export async function updatePlayerState(
  code: string,
  playerId: string,
  input: Record<string, unknown>,
): Promise<{ room: RoomSnapshot; rewards: PayoutReward[]; finished: boolean }> {
  const cleanCode = normalizeRoomCode(code);
  const outcome = await mutateRoom(cleanCode, (room, now) => {
    const player = room.players[playerId];
    if (!player) throw new RoomServiceError(404, 'PLAYER_NOT_IN_ROOM', 'Spieler ist nicht im Raum.');
    const safeDist = Number.isFinite(Number(input.distance)) ? Math.max(0, Number(input.distance)) : 0;
    if (safeDist - player.distance <= 180) {
      player.distance = safeDist;
    }
    player.x = Number.isFinite(Number(input.x)) ? Math.max(-4, Math.min(4, Number(input.x))) : player.x;
    player.y = Number.isFinite(Number(input.y)) ? Math.max(0, Math.min(25, Number(input.y))) : player.y;
    player.lane = Number.isFinite(Number(input.lane))
      ? Math.max(-1, Math.min(1, Math.round(Number(input.lane))))
      : player.lane;
    player.score = Number.isFinite(Number(input.score)) ? Math.max(0, Number(input.score)) : player.score;
    player.coins = Number.isFinite(Number(input.coins)) ? Math.max(0, Number(input.coins)) : player.coins;
    player.alive = Boolean(input.alive);
    player.stumble = Boolean(input.stumble);
    player.jetpack = Boolean(input.jetpack);
    player.hoverboard = Boolean(input.hoverboard);
    if (typeof input.skinId === 'string' && input.skinId.trim()) {
      player.skinId = clampSkinId(input.skinId, player.skinId);
    }
    if (typeof input.boardId === 'string' && input.boardId.trim()) {
      player.boardId = clampSkinId(input.boardId, player.boardId);
    }
    player.finishedReason = typeof input.finishedReason === 'string' ? input.finishedReason.slice(0, 120) : null;
    if (!player.alive && player.eliminatedAt === null) player.eliminatedAt = now;
    player.lastSeenAt = now;
    const finished = maybeFinalizeRunningRoom(room);
    return { finished };
  });
  if (!outcome) throw new RoomServiceError(404, 'ROOM_NOT_FOUND', 'Raum nicht gefunden.');
  const finished = outcome.result.finished;
  return {
    room: serializeRoom(outcome.room),
    rewards: finished ? outcome.room.rewards : [],
    finished,
  };
}

export async function sendRoomEmote(
  code: string,
  playerId: string,
  rawEmote: unknown,
): Promise<{ ok: boolean }> {
  const emote: EmoteSymbol | null =
    rawEmote === '🎅' || rawEmote === '❄️' || rawEmote === '🔥' ? rawEmote : null;
  if (!emote) throw new RoomServiceError(400, 'INVALID_EMOTE', 'Unbekanntes Emote.');
  const cleanCode = normalizeRoomCode(code);
  await mutateRoom(cleanCode, (room, now) => {
    const player = room.players[playerId];
    if (!player) throw new RoomServiceError(404, 'PLAYER_NOT_IN_ROOM', 'Du bist nicht in diesem Raum.');
    player.emote = emote;
    player.emoteAt = now;
    player.lastSeenAt = now;
    pushEvent(room, 'room:emote', null, { playerId, emote, emoteAt: now });
    return true;
  });
  return { ok: true };
}

export async function triggerRoomBlizzard(
  code: string,
  playerId: string,
): Promise<{ untilMs: number; cooldownUntilMs: number; triggeredBy: string }> {
  const cleanCode = normalizeRoomCode(code);
  const outcome = await mutateRoom(cleanCode, (room, now) => {
    const player = room.players[playerId];
    if (!player) throw new RoomServiceError(404, 'PLAYER_NOT_IN_ROOM', 'Du bist nicht in diesem Raum.');
    if (room.hostId !== playerId || !room.isStreamerLobby || room.status !== 'running') {
      throw new RoomServiceError(403, 'BLIZZARD_NOT_ALLOWED', 'Schneesturm ist nur in einer laufenden Streamer-Lobby erlaubt.');
    }
    if (now < room.blizzardCooldownUntil) {
      const seconds = Math.ceil((room.blizzardCooldownUntil - now) / 1000);
      throw new RoomServiceError(429, 'BLIZZARD_COOLDOWN', `Schneesturm lädt noch (${seconds}s).`);
    }
    room.blizzardActiveUntil = now + 7000;
    room.blizzardCooldownUntil = now + 30_000;
    pushEvent(room, 'room:blizzard', null, {
      untilMs: room.blizzardActiveUntil,
      cooldownUntilMs: room.blizzardCooldownUntil,
      triggeredBy: player.name,
    });
    player.lastSeenAt = now;
    return {
      untilMs: room.blizzardActiveUntil,
      cooldownUntilMs: room.blizzardCooldownUntil,
      triggeredBy: player.name,
    };
  });
  if (!outcome) throw new RoomServiceError(404, 'ROOM_NOT_FOUND', 'Raum nicht gefunden.');
  return outcome.result;
}

export async function kickRoomPlayer(
  code: string,
  targetPlayerId: string,
  message: string,
): Promise<{ ok: boolean }> {
  const cleanCode = normalizeRoomCode(code);
  const outcome = await mutateRoom(cleanCode, (room, now) => {
    const target = room.players[targetPlayerId];
    if (!target) throw new RoomServiceError(404, 'PLAYER_NOT_FOUND', 'Spieler nicht in dieser Lobby.');
    room.kicked[targetPlayerId] = { message, at: now };
    delete room.players[targetPlayerId];
    transferHostIfNeeded(room);
    maybeFinalizeRunningRoom(room);
    pushEvent(room, 'room:kicked', targetPlayerId, { message });
    return true;
  });
  if (!outcome) throw new RoomServiceError(404, 'ROOM_NOT_FOUND', 'Lobby nicht gefunden.');
  return { ok: true };
}

export async function getRoomForClient(
  rawCode: string,
  playerId: string | null,
  afterEventId: number,
): Promise<RoomCursorResponse> {
  const code = normalizeRoomCode(rawCode);
  if (!code) throw new RoomServiceError(400, 'INVALID_ROOM_CODE', 'Ungültiger Raumcode.');
  let room = await readRoom(code);
  if (!room || Object.keys(room.players).length === 0) {
    throw new RoomServiceError(404, 'ROOM_NOT_FOUND', 'Raum nicht gefunden.');
  }
  const now = Date.now();
  const membership = playerId ? room.players[playerId] : undefined;
  if (membership && now - membership.lastSeenAt > ROOM_TOUCH_INTERVAL_MS) {
    const touched = await mutateRoom(
      code,
      (fresh, touchNow) => {
        const p = fresh.players[playerId as string];
        if (p) {
          p.lastSeenAt = touchNow;
          p.connected = true;
        }
        return true;
      },
      { allowMissing: true },
    );
    if (touched) room = touched.room;
    else throw new RoomServiceError(404, 'ROOM_NOT_FOUND', 'Raum nicht gefunden.');
  }
  const kicked = playerId ? room.kicked[playerId] : undefined;
  if (kicked && now - kicked.at <= KICKED_MEMORY_MS) {
    return {
      room: serializeRoom(room),
      events: [],
      cursor: room.nextEventId - 1,
      youAreInRoom: false,
      kickedMessage: kicked.message,
    };
  }
  const cursor = room.nextEventId - 1;
  const events: RoomClientEvent[] = room.events
    .filter((e) => e.id > afterEventId && (e.targetPlayerId === null || e.targetPlayerId === playerId))
    .map((e) => ({ id: e.id, type: e.type, payload: e.payload }));
  return {
    room: serializeRoom(room),
    events,
    cursor,
    youAreInRoom: Boolean(membership),
  };
}

export async function listActiveRooms(): Promise<RoomSnapshot[]> {
  assertRoomPersistence();
  const now = Date.now();
  let rooms: StoredRoom[] = [];
  if (hasDatabaseUrl()) {
    const rows = await queryDatabase<{ state: unknown }>(
      `SELECT state FROM ${TABLE_NAME} ORDER BY updated_at DESC LIMIT 50`,
    );
    rooms = rows
      .map((row) => normalizeStoredRoom(row.state))
      .filter((r): r is StoredRoom => Boolean(r));
  } else {
    rooms = Array.from(memoryRooms.values()).map(cloneRoom);
  }
  const active = rooms.filter((room) => {
    if (Object.keys(room.players).length === 0) return false;
    if (now - room.updatedAt > MAX_ROOM_AGE_MS) return false;
    return true;
  });
  active.sort((a, b) => b.updatedAt - a.updatedAt);
  return active.map(serializeRoom);
}

export async function countActiveRooms(): Promise<number> {
  try {
    return (await listActiveRooms()).length;
  } catch {
    return 0;
  }
}

/** Test helper: clears the in-memory room store. */
export function resetMemoryRoomsForTests(): void {
  memoryRooms.clear();
}
