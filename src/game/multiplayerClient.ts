import type { GameModeId, MapId } from '../data/maps';
import { getAuthToken } from '../portal/apiClient';
import type {
  ClientToServerMessage,
  EmoteSymbol,
  PodiumEntry,
  RemotePlayerState,
  RoomSnapshot,
  ServerToClientMessage,
  StreamerPrizeConfig,
} from '../utils/multiplayerProtocol';

export interface MultiplayerListener {
  onWelcome?: (playerId: string) => void;
  onRoomState?: (room: RoomSnapshot | null) => void;
  onRoomStarted?: (room: RoomSnapshot) => void;
  onPeerUpdate?: (peer: RemotePlayerState, aliveCount: number, totalCount: number) => void;
  onBlizzard?: (untilMs: number, cooldownUntilMs: number, triggeredBy: string) => void;
  onEmote?: (playerId: string, emote: EmoteSymbol, emoteAt: number) => void;
  onPayout?: (payload: {
    winnerId: string;
    winnerName: string;
    prizeLabel: string;
    podium: PodiumEntry[];
  }) => void;
  onKicked?: (message: string) => void;
  onError?: (message: string) => void;
  onConnectionChange?: (connected: boolean) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listener: MultiplayerListener;
  private selfId: string | null = null;
  private currentRoom: RoomSnapshot | null = null;
  private closedByUser = false;
  private reconnectTimer: number | null = null;
  private pendingQueue: ClientToServerMessage[] = [];
  private lastSendMs = 0;
  private lastJoinProfile: { playerName: string; skinId: string; boardId: string } | null = null;
  private pendingRejoinCode: string | null = null;
  private websocketAvailability: Promise<boolean> | null = null;
  private connectionCheck: Promise<void> | null = null;

  constructor(listener: MultiplayerListener = {}) {
    this.listener = listener;
  }

  setListener(listener: MultiplayerListener): void {
    this.listener = listener;
  }

  getSelfId(): string | null {
    return this.selfId;
  }

  getRoom(): RoomSnapshot | null {
    return this.currentRoom;
  }

  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  connect(): void {
    if (typeof window === 'undefined') return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    if (this.connectionCheck) return;

    this.closedByUser = false;
    this.connectionCheck = this.isWebSocketAvailable()
      .then((available) => {
        if (available && !this.closedByUser) this.openWebSocket();
      })
      .finally(() => {
        this.connectionCheck = null;
      });
  }

  private isWebSocketAvailable(): Promise<boolean> {
    if (!this.websocketAvailability) {
      this.websocketAvailability = fetch('/api/health')
        .then((response) => response.json() as Promise<{ websocketAvailable?: boolean }>)
        .then((status) => status.websocketAvailable === true)
        .catch(() => false);
    }
    return this.websocketAvailability;
  }

  private openWebSocket(): void {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      this.listener.onConnectionChange?.(true);
      const token = getAuthToken();
      if (token) {
        ws.send(JSON.stringify({ type: 'auth:identify', token }));
      }
      while (this.pendingQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
        const msg = this.pendingQueue.shift();
        if (msg) ws.send(JSON.stringify(msg));
      }
      if (this.pendingRejoinCode && this.lastJoinProfile) {
        const code = this.pendingRejoinCode;
        this.pendingRejoinCode = null;
        ws.send(
          JSON.stringify({
            type: 'room:join',
            code,
            playerName: this.lastJoinProfile.playerName,
            skinId: this.lastJoinProfile.skinId,
            boardId: this.lastJoinProfile.boardId,
            token: getAuthToken(),
          }),
        );
      }
    };

    ws.onmessage = (ev) => {
      let msg: ServerToClientMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerToClientMessage;
      } catch {
        return;
      }
      if (msg.type === 'welcome') {
        this.selfId = msg.playerId;
        this.listener.onWelcome?.(msg.playerId);
      } else if (msg.type === 'room:state') {
        this.currentRoom = msg.room;
        this.listener.onRoomState?.(msg.room);
      } else if (msg.type === 'room:started') {
        this.currentRoom = msg.room;
        this.listener.onRoomStarted?.(msg.room);
      } else if (msg.type === 'player:update') {
        if (this.currentRoom) {
          this.currentRoom.aliveCount = msg.aliveCount;
          this.currentRoom.totalCount = msg.totalCount;
          const idx = this.currentRoom.players.findIndex((p) => p.id === msg.player.id);
          if (idx >= 0) {
            this.currentRoom.players[idx] = msg.player;
          } else {
            this.currentRoom.players.push(msg.player);
          }
        }
        this.listener.onPeerUpdate?.(msg.player, msg.aliveCount, msg.totalCount);
      } else if (msg.type === 'room:blizzard') {
        if (this.currentRoom) {
          this.currentRoom.blizzardActiveUntil = msg.untilMs;
          this.currentRoom.blizzardCooldownUntil = msg.cooldownUntilMs;
        }
        this.listener.onBlizzard?.(msg.untilMs, msg.cooldownUntilMs, msg.triggeredBy);
      } else if (msg.type === 'room:emote') {
        if (this.currentRoom) {
          const p = this.currentRoom.players.find((pl) => pl.id === msg.playerId);
          if (p) {
            p.emote = msg.emote;
            p.emoteAt = msg.emoteAt;
          }
        }
        this.listener.onEmote?.(msg.playerId, msg.emote, msg.emoteAt);
      } else if (msg.type === 'room:payout') {
        this.listener.onPayout?.({
          winnerId: msg.winnerId,
          winnerName: msg.winnerName,
          prizeLabel: msg.prizeLabel,
          podium: msg.podium,
        });
      } else if (msg.type === 'room:kicked') {
        this.pendingRejoinCode = null;
        this.currentRoom = null;
        this.listener.onRoomState?.(null);
        this.listener.onKicked?.(msg.message);
      } else if (msg.type === 'room:error') {
        this.listener.onError?.(msg.message);
      }
    };

    ws.onclose = () => {
      this.listener.onConnectionChange?.(false);
      if (!this.closedByUser && this.currentRoom) {
        this.pendingRejoinCode = this.currentRoom.code;
        this.currentRoom = null;
        this.listener.onRoomState?.(null);
      }
      if (!this.closedByUser && this.reconnectTimer === null) {
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          this.connect();
        }, 1800);
      }
    };
  }

  private send(msg: ClientToServerMessage): void {
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
      this.connect();
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else {
      this.pendingQueue.push(msg);
    }
  }

  identify(modeLabel: string): void {
    const token = getAuthToken();
    this.send({ type: 'auth:identify', token, modeLabel });
  }

  createRoom(
    playerName: string,
    skinId: string,
    boardId: string,
    mapId: MapId,
    modeId: GameModeId,
    isStreamerLobby = false,
    prize: StreamerPrizeConfig | null = null,
  ): void {
    this.lastJoinProfile = { playerName, skinId, boardId };
    this.pendingRejoinCode = null;
    this.send({
      type: 'room:create',
      playerName,
      skinId,
      boardId,
      mapId,
      modeId,
      isStreamerLobby,
      prize,
      token: getAuthToken(),
    });
  }

  joinRoom(code: string, playerName: string, skinId: string, boardId: string): void {
    this.lastJoinProfile = { playerName, skinId, boardId };
    this.pendingRejoinCode = null;
    this.send({
      type: 'room:join',
      code,
      playerName,
      skinId,
      boardId,
      token: getAuthToken(),
    });
  }

  updateConfig(mapId: MapId, modeId: GameModeId, prize?: StreamerPrizeConfig | null): void {
    this.send({ type: 'room:config', mapId, modeId, prize });
  }

  startMatch(): void {
    this.send({ type: 'room:start' });
  }

  triggerBlizzard(): void {
    this.send({ type: 'streamer:blizzard' });
  }

  sendEmote(emote: EmoteSymbol): void {
    this.send({ type: 'player:emote', emote });
  }

  leaveRoom(): void {
    this.pendingRejoinCode = null;
    this.currentRoom = null;
    this.send({ type: 'room:leave' });
    this.listener.onRoomState?.(null);
  }

  sendPlayerState(
    payload: Omit<Extract<ClientToServerMessage, { type: 'player:state' }>, 'type'>,
    force = false,
  ): void {
    if (!this.currentRoom) return;
    const now = performance.now();
    if (!force && now - this.lastSendMs < 65) return;
    this.lastSendMs = now;
    this.send({ type: 'player:state', ...payload });
  }

  dispose(): void {
    this.closedByUser = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}
