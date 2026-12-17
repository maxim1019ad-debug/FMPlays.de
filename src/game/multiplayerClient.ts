import type { GameModeId, MapId } from '../data/maps';
import { getAuthToken } from '../portal/apiClient';
import {
  normalizeOpenRooms,
  normalizeRoomCode,
  normalizeStoredRoomMembership,
  type ClientToServerMessage,
  type EmoteSymbol,
  type OpenRoomSummary,
  type PodiumEntry,
  type RemotePlayerState,
  type RoomSnapshot,
  type StoredRoomMembership,
  type StreamerPrizeConfig,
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
  /** Nach Reload automatisch wieder in die letzte Lobby eingetreten. */
  onRestored?: (room: RoomSnapshot) => void;
}

interface RoomPollResponse {
  room: RoomSnapshot;
  events: Array<{ id: number; type: string; payload: Record<string, unknown> }>;
  cursor: number;
  youAreInRoom: boolean;
  kickedMessage?: string;
}

interface CreateRoomResponse {
  playerId: string;
  room: RoomSnapshot;
  cursor: number;
}

interface JoinRoomResponse {
  playerId: string;
  room: RoomSnapshot;
  cursor: number;
}

class MultiplayerHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'MultiplayerHttpError';
  }
}

const POLL_INTERVAL_MS = 750;
const STATE_SEND_INTERVAL_MS = 140;
const REQUEST_TIMEOUT_MS = 9000;
const MEMBERSHIP_STORAGE_KEY = 'fmplays-mp-room-v1';

function readStoredMembership(): StoredRoomMembership | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(MEMBERSHIP_STORAGE_KEY);
    return raw ? normalizeStoredRoomMembership(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeStoredMembership(membership: StoredRoomMembership): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MEMBERSHIP_STORAGE_KEY, JSON.stringify(membership));
  } catch {
    // Speichern ist optional; die Lobby funktioniert auch ohne Auto-Rejoin.
  }
}

function clearStoredMembership(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(MEMBERSHIP_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * HTTP/Neon multiplayer client (no WebSockets).
 * Uses the existing /api/rooms endpoints for room actions, state sync and polling.
 */
export class MultiplayerClient {
  private listener: MultiplayerListener;
  private selfId: string | null = null;
  private currentRoom: RoomSnapshot | null = null;
  private roomCode: string | null = null;
  private eventCursor = 0;
  private connected = false;
  private disposed = false;
  private connectRequested = false;
  private availabilityCheck: Promise<void> | null = null;
  private availabilityTimer: number | null = null;
  private pollTimer: number | null = null;
  private pollInFlight = false;
  private pollFailures = 0;
  private rejoinInFlight = false;
  private lastSnapshotKey = '';
  private lastJoinProfile: {
    playerName: string;
    skinId: string;
    boardId: string;
  } | null = null;
  private pendingStatePayload: Omit<
    Extract<ClientToServerMessage, { type: 'player:state' }>,
    'type'
  > | null = null;
  private stateForcePending = false;
  private stateInFlight = false;
  private stateFlushTimer: number | null = null;
  private lastStateSentAt = 0;
  private modeLabel = 'Portal';
  private restoredAttempted = false;
  private lifecycleBound = false;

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
    return this.connected;
  }

  connect(): void {
    if (typeof window === 'undefined' || this.disposed) return;
    this.connectRequested = true;
    if (!this.lifecycleBound) {
      window.addEventListener('online', this.handleOnline);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      this.lifecycleBound = true;
    }
    if (this.availabilityCheck) return;
    this.availabilityCheck = this.checkAvailability().finally(() => {
      this.availabilityCheck = null;
    });
  }

  private handleOnline = (): void => {
    if (this.disposed || !this.connectRequested) return;
    this.connect();
    this.pollNow();
  };

  private handleVisibilityChange = (): void => {
    if (this.disposed || !this.connectRequested) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      if (this.roomCode) this.pollNow();
      else void this.tryRestoreMembership();
    }
  };

  private pollNow(): void {
    if (this.disposed || !this.roomCode) return;
    this.pollFailures = 0;
    this.stopPolling();
    this.startPolling();
  }

  /** Stellt nach Reload/App-Neustart die letzte Lobby-Mitgliedschaft wieder her. */
  private async tryRestoreMembership(): Promise<void> {
    if (this.disposed || this.roomCode || this.restoredAttempted) return;
    const stored = readStoredMembership();
    if (!stored) {
      this.restoredAttempted = true;
      return;
    }
    this.lastJoinProfile = {
      playerName: stored.playerName,
      skinId: stored.skinId,
      boardId: stored.boardId,
    };
    const previousSelfId = this.selfId;
    this.selfId = stored.playerId;
    try {
      const res = await this.request<JoinRoomResponse>(
        `/api/rooms/${encodeURIComponent(stored.roomCode)}/join`,
        {
          method: 'POST',
          body: JSON.stringify({
            playerName: stored.playerName,
            skinId: stored.skinId,
            boardId: stored.boardId,
            playerId: stored.playerId,
          }),
        },
      );
      if (this.disposed || this.roomCode) return;
      this.restoredAttempted = true;
      this.adoptRoom(res.playerId, res.room, res.cursor);
      this.setConnected(true);
      this.listener.onRestored?.(this.cloneRoom(res.room));
    } catch (error) {
      if (this.disposed) return;
      this.selfId = previousSelfId;
      if (
        error instanceof MultiplayerHttpError &&
        (error.status === 404 || error.status === 400 || error.status === 403 || error.status === 409)
      ) {
        clearStoredMembership();
        this.restoredAttempted = true;
        this.lastJoinProfile = null;
        return;
      }
      if (error instanceof MultiplayerHttpError && error.status === 0) this.setConnected(false);
      if (this.availabilityTimer === null) {
        this.availabilityTimer = window.setTimeout(() => {
          this.availabilityTimer = null;
          if (!this.disposed && this.connectRequested) void this.tryRestoreMembership();
        }, 4000);
      }
    }
  }

  private persistMembership(): void {
    if (!this.roomCode || !this.selfId || !this.lastJoinProfile) return;
    writeStoredMembership({
      roomCode: this.roomCode,
      playerId: this.selfId,
      playerName: this.lastJoinProfile.playerName,
      skinId: this.lastJoinProfile.skinId,
      boardId: this.lastJoinProfile.boardId,
      savedAt: Date.now(),
    });
  }

  identify(modeLabel: string): void {
    this.modeLabel = modeLabel;
  }

  private setConnected(next: boolean): void {
    if (this.connected === next) return;
    this.connected = next;
    this.listener.onConnectionChange?.(next);
  }

  private async checkAvailability(): Promise<void> {
    try {
      const res = await this.request<{ rooms?: unknown[] }>('/api/rooms', { method: 'GET' });
      if (this.disposed) return;
      void res;
      this.setConnected(true);
      if (this.connectRequested && this.roomCode && !this.pollTimer) {
        this.startPolling();
      } else if (this.connectRequested && !this.roomCode) {
        void this.tryRestoreMembership();
      }
    } catch {
      if (this.disposed) return;
      this.setConnected(false);
      if (this.availabilityTimer === null) {
        this.availabilityTimer = window.setTimeout(() => {
          this.availabilityTimer = null;
          if (!this.disposed && this.connectRequested) this.connect();
        }, 3000);
      }
    }
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const headers = new Headers(init.headers);
    headers.set('Content-Type', 'application/json');
    const token = getAuthToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (this.selfId) headers.set('x-mp-player-id', this.selfId);
    try {
      let res: Response;
      try {
        res = await fetch(path, {
          credentials: 'same-origin',
          ...init,
          headers,
          signal: controller.signal,
        });
      } catch {
        throw new MultiplayerHttpError(0, 'NETWORK_ERROR', 'Server nicht erreichbar. Bitte Verbindung prüfen.');
      }
      let data: Record<string, unknown> | null = null;
      try {
        data = (await res.json()) as Record<string, unknown>;
      } catch {
        data = null;
      }
      if (!res.ok) {
        const message =
          typeof data?.error === 'string' && data.error.trim()
            ? data.error
            : `Serverfehler (HTTP ${res.status}).`;
        throw new MultiplayerHttpError(
          res.status,
          typeof data?.code === 'string' ? data.code : '',
          message,
        );
      }
      if (!data) {
        throw new MultiplayerHttpError(res.status, 'INVALID_RESPONSE', 'Ungültige Server-Antwort.');
      }
      return data as T;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  private errorMessage(error: unknown): string {
    if (error instanceof MultiplayerHttpError) {
      if (error.status === 0) return error.message;
      return error.message;
    }
    if (error instanceof Error && error.name === 'AbortError') {
      return 'Zeitüberschreitung beim Raum-Server. Bitte erneut versuchen.';
    }
    return 'Raum-Aktion fehlgeschlagen. Bitte erneut versuchen.';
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
    void this.doCreateRoom(playerName, skinId, boardId, mapId, modeId, isStreamerLobby, prize);
  }

  private async doCreateRoom(
    playerName: string,
    skinId: string,
    boardId: string,
    mapId: MapId,
    modeId: GameModeId,
    isStreamerLobby: boolean,
    prize: StreamerPrizeConfig | null,
  ): Promise<void> {
    try {
      const res = await this.request<CreateRoomResponse>('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          playerName,
          skinId,
          boardId,
          mapId,
          modeId,
          isStreamerLobby,
          prize,
        }),
      });
      if (this.disposed) return;
      this.adoptRoom(res.playerId, res.room, res.cursor);
      this.setConnected(true);
    } catch (error) {
      if (this.disposed) return;
      if (error instanceof MultiplayerHttpError && error.status === 0) this.setConnected(false);
      this.listener.onError?.(this.errorMessage(error));
    }
  }

  joinRoom(code: string, playerName: string, skinId: string, boardId: string): void {
    this.lastJoinProfile = { playerName, skinId, boardId };
    void this.doJoinRoom(code, playerName, skinId, boardId);
  }

  private async doJoinRoom(
    rawCode: string,
    playerName: string,
    skinId: string,
    boardId: string,
    options: { silentError?: boolean } = {},
  ): Promise<boolean> {
    const code = normalizeRoomCode(rawCode);
    if (!code) {
      this.listener.onError?.('Bitte gib einen gültigen Lobby-Code ein.');
      return false;
    }
    try {
      const res = await this.request<JoinRoomResponse>(
        `/api/rooms/${encodeURIComponent(code)}/join`,
        {
          method: 'POST',
          body: JSON.stringify({ playerName, skinId, boardId, playerId: this.selfId }),
        },
      );
      if (this.disposed) return false;
      const previousCode = this.roomCode;
      if (previousCode && previousCode !== res.room.code) {
        this.stopPolling();
      }
      this.adoptRoom(res.playerId, res.room, res.cursor);
      this.setConnected(true);
      return true;
    } catch (error) {
      if (this.disposed) return false;
      if (error instanceof MultiplayerHttpError && error.status === 0) this.setConnected(false);
      if (!options.silentError) {
        this.listener.onError?.(this.errorMessage(error));
      }
      return false;
    }
  }

  private adoptRoom(playerId: string, room: RoomSnapshot, cursor: number): void {
    const isNewPlayer = this.selfId !== playerId;
    this.selfId = playerId;
    this.roomCode = room.code;
    this.currentRoom = room;
    this.eventCursor = cursor;
    this.pollFailures = 0;
    this.rejoinInFlight = false;
    this.lastSnapshotKey = this.snapshotKey(room);
    this.persistMembership();
    if (isNewPlayer) this.listener.onWelcome?.(playerId);
    this.listener.onRoomState?.(this.cloneRoom(room));
    this.startPolling();
  }

  private snapshotKey(room: RoomSnapshot): string {
    return JSON.stringify({
      c: room.code,
      h: room.hostId,
      m: room.mapId,
      g: room.modeId,
      s: room.status,
      p: room.prize,
      w: room.previousWinnerName,
      b: room.blizzardActiveUntil,
      pl: room.players.map((p) => [
        p.id,
        p.name,
        p.skinId,
        p.boardId,
        p.isHost,
        p.hasIceCrown,
        p.alive,
        Math.round(p.x * 100),
        Math.round(p.y * 100),
        p.lane,
        Math.round(p.distance * 10),
        Math.round(p.score),
        p.coins,
        p.stumble,
        p.jetpack,
        p.hoverboard,
        p.emote,
        p.emoteAt,
        p.finishedReason,
      ]),
    });
  }

  private cloneRoom(room: RoomSnapshot): RoomSnapshot {
    return { ...room, players: room.players.map((p) => ({ ...p })) };
  }

  private startPolling(): void {
    if (this.pollTimer !== null || this.disposed) return;
    const tick = () => {
      this.pollTimer = null;
      if (this.disposed || !this.roomCode) return;
      void this.pollRoom().finally(() => {
        if (!this.disposed && this.roomCode) {
          const delay = POLL_INTERVAL_MS + Math.min(this.pollFailures, 3) * 500;
          this.pollTimer = window.setTimeout(tick, delay);
        }
      });
    };
    this.pollTimer = window.setTimeout(tick, 120);
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) {
      window.clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async pollRoom(): Promise<void> {
    const code = this.roomCode;
    if (!code || this.pollInFlight) return;
    this.pollInFlight = true;
    try {
      const playerId = this.selfId ?? '';
      const res = await this.request<RoomPollResponse>(
        `/api/rooms/${encodeURIComponent(code)}?playerId=${encodeURIComponent(playerId)}&after=${this.eventCursor}`,
        { method: 'GET' },
      );
      if (this.disposed || this.roomCode !== code) return;
      this.pollFailures = 0;
      this.setConnected(true);

      if (res.kickedMessage) {
        this.handleKicked(res.kickedMessage);
        return;
      }

      if (!res.youAreInRoom) {
        if (!this.rejoinInFlight && this.lastJoinProfile) {
          this.rejoinInFlight = true;
          const rejoined = await this.doJoinRoom(
            code,
            this.lastJoinProfile.playerName,
            this.lastJoinProfile.skinId,
            this.lastJoinProfile.boardId,
            { silentError: true },
          );
          this.rejoinInFlight = false;
          if (rejoined) return;
        }
        if (this.roomCode === code) {
          this.clearRoom();
          this.listener.onError?.('Du bist nicht mehr in dieser Lobby.');
        }
        return;
      }

      this.eventCursor = Math.max(this.eventCursor, res.cursor);

      const previousRoom = this.currentRoom;
      const wasRunning = previousRoom?.status === 'running';
      const room = res.room;

      for (const event of res.events) {
        this.handleEvent(event, room);
        if (!this.roomCode) return;
      }

      const key = this.snapshotKey(room);
      const changed = key !== this.lastSnapshotKey;
      const justStarted = room.status === 'running' && !wasRunning;
      this.currentRoom = room;
      this.lastSnapshotKey = key;

      if (justStarted) {
        this.listener.onRoomStarted?.(this.cloneRoom(room));
      } else if (changed && this.roomCode === code) {
        this.listener.onRoomState?.(this.cloneRoom(room));
        const selfId = this.selfId;
        for (const player of room.players) {
          if (player.id === selfId) continue;
          this.listener.onPeerUpdate?.(player, room.aliveCount, room.totalCount);
        }
      }
    } catch (error) {
      if (this.disposed) return;
      this.pollFailures += 1;
      if (error instanceof MultiplayerHttpError && error.status === 404) {
        if (this.roomCode === code) {
          this.clearRoom();
          this.listener.onError?.('Raum wurde nicht gefunden oder ist geschlossen.');
        }
        return;
      }
      if (error instanceof MultiplayerHttpError && error.status === 0) {
        this.setConnected(false);
      } else if (this.pollFailures >= 2) {
        this.setConnected(false);
      }
    } finally {
      this.pollInFlight = false;
    }
  }

  private handleEvent(
    event: { id: number; type: string; payload: Record<string, unknown> },
    room: RoomSnapshot | null,
  ): void {
    if (event.type === 'room:blizzard') {
      const untilMs = Number(event.payload.untilMs ?? 0);
      const cooldownUntilMs = Number(event.payload.cooldownUntilMs ?? 0);
      const triggeredBy = String(event.payload.triggeredBy ?? 'Streamer');
      this.listener.onBlizzard?.(untilMs, cooldownUntilMs, triggeredBy);
      return;
    }
    if (event.type === 'room:emote') {
      const playerId = String(event.payload.playerId ?? '');
      const emote = event.payload.emote as EmoteSymbol;
      const emoteAt = Number(event.payload.emoteAt ?? Date.now());
      if (room) {
        const p = room.players.find((pl) => pl.id === playerId);
        if (p) {
          p.emote = emote;
          p.emoteAt = emoteAt;
        }
      }
      this.listener.onEmote?.(playerId, emote, emoteAt);
      return;
    }
    if (event.type === 'room:payout') {
      const podium = Array.isArray(event.payload.podium)
        ? (event.payload.podium as PodiumEntry[])
        : [];
      this.listener.onPayout?.({
        winnerId: String(event.payload.winnerId ?? ''),
        winnerName: String(event.payload.winnerName ?? ''),
        prizeLabel: String(event.payload.prizeLabel ?? ''),
        podium,
      });
      return;
    }
    if (event.type === 'room:kicked') {
      this.handleKicked(String(event.payload.message ?? 'Du wurdest aus der Lobby entfernt.'));
    }
  }

  private handleKicked(message: string): void {
    this.clearRoom();
    this.listener.onKicked?.(message);
  }

  private clearRoom(): void {
    this.stopPolling();
    this.roomCode = null;
    this.currentRoom = null;
    this.eventCursor = 0;
    this.lastSnapshotKey = '';
    this.pendingStatePayload = null;
    this.stateForcePending = false;
    clearStoredMembership();
    this.listener.onRoomState?.(null);
  }

  /** Offene Lobbys für die Lobby-Liste / „Schnell beitreten“ laden. */
  async fetchOpenRooms(): Promise<OpenRoomSummary[]> {
    const res = await this.request<{ rooms?: unknown[] }>('/api/rooms', { method: 'GET' });
    if (this.disposed) return [];
    this.setConnected(true);
    return normalizeOpenRooms(res.rooms);
  }

  updateConfig(mapId: MapId, modeId: GameModeId, prize?: StreamerPrizeConfig | null): void {
    const code = this.roomCode;
    if (!code || !this.selfId) return;
    void this.request<{ room: RoomSnapshot }>(`/api/rooms/${encodeURIComponent(code)}/config`, {
      method: 'POST',
      body: JSON.stringify({ playerId: this.selfId, mapId, modeId, prize }),
    })
      .then((res) => {
        if (this.roomCode !== code || !res.room) return;
        this.currentRoom = res.room;
        this.lastSnapshotKey = this.snapshotKey(res.room);
        this.listener.onRoomState?.(this.cloneRoom(res.room));
      })
      .catch((error) => {
        this.listener.onError?.(this.errorMessage(error));
      });
  }

  startMatch(): void {
    const code = this.roomCode;
    if (!code || !this.selfId) return;
    void this.request<{ room: RoomSnapshot }>(`/api/rooms/${encodeURIComponent(code)}/start`, {
      method: 'POST',
      body: JSON.stringify({ playerId: this.selfId }),
    })
      .then((res) => {
        if (this.roomCode !== code || !res.room) return;
        this.currentRoom = res.room;
        this.lastSnapshotKey = this.snapshotKey(res.room);
        this.listener.onRoomStarted?.(this.cloneRoom(res.room));
      })
      .catch((error) => {
        this.listener.onError?.(this.errorMessage(error));
      });
  }

  triggerBlizzard(): void {
    const code = this.roomCode;
    if (!code || !this.selfId) return;
    void this.request(`/api/rooms/${encodeURIComponent(code)}/blizzard`, {
      method: 'POST',
      body: JSON.stringify({ playerId: this.selfId }),
    }).catch((error) => {
      this.listener.onError?.(this.errorMessage(error));
    });
  }

  sendEmote(emote: EmoteSymbol): void {
    const code = this.roomCode;
    if (!code || !this.selfId) return;
    void this.request(`/api/rooms/${encodeURIComponent(code)}/emote`, {
      method: 'POST',
      body: JSON.stringify({ playerId: this.selfId, emote }),
    }).catch(() => {
      // Emotes are non-critical; do not interrupt the run on network hiccups.
    });
  }

  leaveRoom(): void {
    const code = this.roomCode;
    const playerId = this.selfId;
    this.lastJoinProfile = null;
    this.clearRoom();
    if (code && playerId) {
      void this.request(`/api/rooms/${encodeURIComponent(code)}/leave`, {
        method: 'POST',
        body: JSON.stringify({ playerId }),
        keepalive: true,
      }).catch(() => {
        // Leaving is best-effort; stale players are pruned server-side.
      });
    }
  }

  sendPlayerState(
    payload: Omit<Extract<ClientToServerMessage, { type: 'player:state' }>, 'type'>,
    force = false,
  ): void {
    if (!this.currentRoom || !this.roomCode || !this.selfId) return;
    this.pendingStatePayload = payload;
    if (force) this.stateForcePending = true;
    this.scheduleStateFlush();
  }

  private scheduleStateFlush(): void {
    if (this.stateInFlight || this.stateFlushTimer !== null) return;
    const elapsed = performance.now() - this.lastStateSentAt;
    const wait = this.stateForcePending
      ? 0
      : Math.max(0, STATE_SEND_INTERVAL_MS - elapsed);
    this.stateFlushTimer = window.setTimeout(() => {
      this.stateFlushTimer = null;
      void this.flushState();
    }, wait);
  }

  private async flushState(): Promise<void> {
    const code = this.roomCode;
    const playerId = this.selfId;
    const payload = this.pendingStatePayload;
    if (!code || !playerId || !payload || this.stateInFlight || this.disposed) return;
    this.pendingStatePayload = null;
    this.stateForcePending = false;
    this.stateInFlight = true;
    this.lastStateSentAt = performance.now();
    try {
      await this.request(`/api/rooms/${encodeURIComponent(code)}/state`, {
        method: 'POST',
        body: JSON.stringify({ playerId, ...payload }),
      });
    } catch {
      // Keep gameplay smooth: state sync errors are retried with the next tick.
    } finally {
      this.stateInFlight = false;
      if (this.pendingStatePayload && this.roomCode === code) {
        this.scheduleStateFlush();
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    this.connectRequested = false;
    if (this.lifecycleBound && typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      this.lifecycleBound = false;
    }
    this.stopPolling();
    if (this.availabilityTimer !== null) {
      window.clearTimeout(this.availabilityTimer);
      this.availabilityTimer = null;
    }
    if (this.stateFlushTimer !== null) {
      window.clearTimeout(this.stateFlushTimer);
      this.stateFlushTimer = null;
    }
    this.roomCode = null;
    this.currentRoom = null;
    this.pendingStatePayload = null;
  }

  /** Exposed for diagnostics: current presence label, no WebSocket involved. */
  getModeLabel(): string {
    return this.modeLabel;
  }
}
