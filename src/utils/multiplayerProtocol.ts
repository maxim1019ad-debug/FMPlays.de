import { normalizeMapId, normalizeModeId, type GameModeId, type MapId } from '../data/maps.ts';

export type EmoteSymbol = '🎅' | '❄️' | '🔥';

export type StreamerPrizeType = 'coins' | 'fm_coins' | 'board' | 'badge' | 'rank_points';

export interface StreamerPrizeConfig {
  type: StreamerPrizeType;
  amount: number;
  itemId?: string;
  label: string;
}

export interface PodiumEntry {
  rank: 1 | 2 | 3;
  playerId: string;
  name: string;
  skinId: string;
  boardId: string;
  distance: number;
  score: number;
  rankPointsAwarded: number;
}

export interface RemotePlayerState {
  id: string;
  name: string;
  skinId: string;
  boardId: string;
  isHost: boolean;
  isStreamer?: boolean;
  hasIceCrown?: boolean;
  rankTier?: string;
  connected: boolean;
  alive: boolean;
  x: number;
  y: number;
  lane: number;
  distance: number;
  score: number;
  coins: number;
  stumble: boolean;
  jetpack: boolean;
  hoverboard?: boolean;
  emote?: EmoteSymbol | null;
  emoteAt?: number;
  finishedReason: string | null;
  /** Zeitversatz beim Multiplayer-Start in Sekunden */
  spawnDelaySec: number;
  /** Versetzte Start-Spur (-1, 0, +1) zur Vermeidung von Kollisionen beim Spawn */
  spawnLane: -1 | 0 | 1;
}

export type RoomStatus = 'waiting' | 'running' | 'finished';

export interface RoomSnapshot {
  code: string;
  hostId: string;
  mapId: MapId;
  modeId: GameModeId;
  seed: number;
  status: RoomStatus;
  isStreamerLobby: boolean;
  streamerName?: string | null;
  prize?: StreamerPrizeConfig | null;
  previousWinnerId?: string | null;
  previousWinnerName?: string | null;
  blizzardActiveUntil?: number;
  blizzardCooldownUntil?: number;
  aliveCount: number;
  totalCount: number;
  podium?: PodiumEntry[];
  players: RemotePlayerState[];
}

export const MULTIPLAYER_SPAWN_STAGGER_SEC = 1.2;
export const MAX_VISIBLE_GHOST_PEERS = 8;

export function computeStaggeredStartAssignment(
  playerIndex: number,
): { spawnDelaySec: number; spawnLane: -1 | 0 | 1 } {
  const safeIdx = Math.max(0, Math.floor(playerIndex));
  const lanes: Array<-1 | 0 | 1> = [0, -1, 1];
  // Cap stagger cycle so 100+ player lobbies start cleanly within 3.6s across lanes
  const waveSlot = safeIdx % 4;
  return {
    spawnDelaySec: Number((waveSlot * MULTIPLAYER_SPAWN_STAGGER_SEC).toFixed(1)),
    spawnLane: lanes[safeIdx % lanes.length],
  };
}

/**
 * Ghost-Culling for 100+/1000-player Mega-Multiplayer:
 * Only returns the closest `maxVisible` (default 8) alive peers around the local runner.
 * Eliminated players and far-away runners stay synced in the survivor count & leaderboard only.
 */
export function selectVisibleGhostPeers(
  peers: readonly RemotePlayerState[],
  selfId: string | null,
  selfDistance: number,
  maxVisible = MAX_VISIBLE_GHOST_PEERS,
): RemotePlayerState[] {
  const candidates = peers.filter((p) => {
    if (selfId && p.id === selfId) return false;
    if (!p.alive) return false;
    const delta = p.distance - selfDistance;
    return delta > -24 && delta < 95;
  });

  candidates.sort((a, b) => {
    const da = Math.abs(a.distance - selfDistance);
    const db = Math.abs(b.distance - selfDistance);
    return da - db;
  });

  return candidates.slice(0, Math.max(1, maxVisible));
}

export function computePlacementRank(
  peers: readonly RemotePlayerState[],
  selfId: string | null,
  selfDistance: number,
  selfAlive: boolean,
): { rank: number; aliveCount: number; totalCount: number } {
  const list = peers.length > 0 ? peers : [];
  const totalCount = list.length || 1;
  const aliveCount = list.filter((p) => p.alive).length;

  const sorted = [...list].sort((a, b) => {
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    const distA = selfId && a.id === selfId ? selfDistance : a.distance;
    const distB = selfId && b.id === selfId ? selfDistance : b.distance;
    return distB - distA;
  });

  if (!selfId) {
    return { rank: 1, aliveCount: selfAlive ? Math.max(1, aliveCount) : aliveCount, totalCount };
  }
  const idx = sorted.findIndex((p) => p.id === selfId);
  return {
    rank: idx >= 0 ? idx + 1 : 1,
    aliveCount,
    totalCount,
  };
}

export type ClientToServerMessage =
  | {
      type: 'auth:identify';
      token?: string | null;
      playerName?: string;
      modeLabel?: string;
    }
  | {
      type: 'room:create';
      playerName: string;
      skinId: string;
      boardId?: string;
      mapId: MapId;
      modeId: GameModeId;
      isStreamerLobby?: boolean;
      prize?: StreamerPrizeConfig | null;
      token?: string | null;
    }
  | {
      type: 'room:join';
      code: string;
      playerName: string;
      skinId: string;
      boardId?: string;
      token?: string | null;
    }
  | {
      type: 'room:config';
      mapId: MapId;
      modeId: GameModeId;
      prize?: StreamerPrizeConfig | null;
    }
  | {
      type: 'room:start';
    }
  | {
      type: 'room:leave';
    }
  | {
      type: 'streamer:blizzard';
    }
  | {
      type: 'player:emote';
      emote: EmoteSymbol;
    }
  | {
      type: 'player:state';
      x: number;
      y: number;
      lane: number;
      distance: number;
      score: number;
      coins: number;
      alive: boolean;
      stumble: boolean;
      jetpack: boolean;
      hoverboard?: boolean;
      skinId: string;
      boardId?: string;
      finishedReason?: string | null;
    };

export type ServerToClientMessage =
  | {
      type: 'welcome';
      playerId: string;
    }
  | {
      type: 'room:state';
      room: RoomSnapshot;
    }
  | {
      type: 'room:started';
      room: RoomSnapshot;
    }
  | {
      type: 'player:update';
      player: RemotePlayerState;
      aliveCount: number;
      totalCount: number;
    }
  | {
      type: 'room:blizzard';
      untilMs: number;
      cooldownUntilMs: number;
      triggeredBy: string;
    }
  | {
      type: 'room:emote';
      playerId: string;
      emote: EmoteSymbol;
      emoteAt: number;
    }
  | {
      type: 'room:kicked';
      message: string;
    }
  | {
      type: 'room:payout';
      winnerId: string;
      winnerName: string;
      prizeLabel: string;
      podium: PodiumEntry[];
    }
  | {
      type: 'room:error';
      message: string;
    };

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CHARS[Math.floor(rng() * ROOM_CHARS.length)];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function sanitizePlayerName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 18);
  return cleaned || 'Runner';
}

export interface OpenRoomSummary {
  code: string;
  mapId: MapId;
  modeId: GameModeId;
  status: RoomStatus;
  isStreamerLobby: boolean;
  streamerName?: string | null;
  prizeLabel?: string | null;
  aliveCount?: number;
  totalCount: number;
}

/** Bereinigt die Antwort von GET /api/rooms für die Lobby-Liste. */
export function normalizeOpenRooms(raw: unknown): OpenRoomSummary[] {
  if (!Array.isArray(raw)) return [];
  const result: OpenRoomSummary[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const r = entry as Record<string, unknown>;
    const code = normalizeRoomCode(typeof r.code === 'string' ? r.code : '');
    if (code.length < 4 || seen.has(code)) continue;
    const totalCount = Number.isFinite(Number(r.totalCount))
      ? Math.max(0, Math.floor(Number(r.totalCount)))
      : 0;
    const aliveCount = Number.isFinite(Number(r.aliveCount))
      ? Math.max(0, Math.floor(Number(r.aliveCount)))
      : totalCount;
    seen.add(code);
    result.push({
      code,
      mapId: normalizeMapId(typeof r.mapId === 'string' ? r.mapId : undefined),
      modeId: normalizeModeId(typeof r.modeId === 'string' ? r.modeId : undefined),
      status: r.status === 'running' || r.status === 'finished' ? r.status : 'waiting',
      isStreamerLobby: Boolean(r.isStreamerLobby),
      streamerName: typeof r.streamerName === 'string' ? r.streamerName : null,
      prizeLabel: typeof r.prizeLabel === 'string' ? r.prizeLabel : null,
      aliveCount,
      totalCount,
    });
  }
  return result;
}

/** Wählt für „Schnell beitreten“ die beste offene, wartende Lobby. */
export function selectBestOpenRoom(rooms: readonly OpenRoomSummary[]): OpenRoomSummary | null {
  const joinable = rooms.filter((room) => room.status === 'waiting' && room.totalCount < 200);
  if (joinable.length === 0) return null;
  return [...joinable].sort((a, b) => {
    if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
    if (a.isStreamerLobby !== b.isStreamerLobby) return a.isStreamerLobby ? 1 : -1;
    return a.code.localeCompare(b.code);
  })[0];
}

export interface StoredRoomMembership {
  roomCode: string;
  playerId: string;
  playerName: string;
  skinId: string;
  boardId: string;
  savedAt: number;
}

/** Prüft eine lokal gespeicherte Lobby-Mitgliedschaft (für Auto-Rejoin nach Reload). */
export function normalizeStoredRoomMembership(raw: unknown): StoredRoomMembership | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const roomCode = normalizeRoomCode(typeof data.roomCode === 'string' ? data.roomCode : '');
  const playerId = typeof data.playerId === 'string' ? data.playerId.trim().slice(0, 80) : '';
  if (roomCode.length < 4 || !playerId) return null;
  return {
    roomCode,
    playerId,
    playerName: sanitizePlayerName(typeof data.playerName === 'string' ? data.playerName : ''),
    skinId: typeof data.skinId === 'string' && data.skinId.trim() ? data.skinId.trim().slice(0, 48) : 'old-school',
    boardId:
      typeof data.boardId === 'string' && data.boardId.trim()
        ? data.boardId.trim().slice(0, 48)
        : 'standard-board',
    savedAt: Number.isFinite(Number(data.savedAt)) ? Number(data.savedAt) : 0,
  };
}
