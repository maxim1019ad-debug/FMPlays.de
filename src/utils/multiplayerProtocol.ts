import type { GameModeId, MapId } from '../data/maps.ts';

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
