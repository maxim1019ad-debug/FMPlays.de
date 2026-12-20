import type { ActivityKind, ActivitySnapshot } from './activities.ts';
import {
  CHAT_HISTORY_LIMIT,
  HEARTBEAT_INTERVAL_MS,
  MAX_PLAYERS,
  PEER_TIMEOUT_MS,
  PROTOCOL_VERSION,
  STATE_INTERVAL_MS,
  fromSnapshotEntry,
  parseHostMessage,
  type ChatEntry,
  type ClosedCode,
  type ClientMessage,
  type DriverProfile,
  type DriverState,
  type EmoteId,
  type FxEvent,
  type PlayerInfo,
  type RoomAccess,
} from './protocol.ts';

export interface ClientRoomOptions {
  code: string;
  profile: DriverProfile;
  now?: () => number;
  send(message: ClientMessage): void;
  /** Raumzustand (Spielerliste, gestartet) hat sich geändert. */
  onRoom(players: PlayerInfo[], started: boolean): void;
  onStarted(at: number): void;
  /** Zustand eines fremden Spielers aus einem Host-Schnappschuss. */
  onRemoteState(id: string, state: DriverState): void;
  onEmote?(from: string, name: string, emote: EmoteId, at: number): void;
  onFx?(fx: FxEvent & { from: string; at: number }): void;
  onActivity?(activity: ActivitySnapshot | null): void;
  onKicked(reason: string): void;
  onClosed(reason: string, code: ClosedCode): void;
}

/** Wie lange ein frisch verbundener Client auf das Welcome des Hosts wartet. */
export const WELCOME_TIMEOUT_MS = 8000;

/**
 * Reine Client-Logik: wartet auf Welcome, schickt Bereit/Fahrzeugwahl, sendet den eigenen
 * Zustand ~12×/s an den Host, misst die Laufzeit per Ping und erkennt einen toten Host.
 */
export class ClientRoom {
  readonly code: string;
  readonly profile: DriverProfile;

  private readonly opts: ClientRoomOptions;
  private readonly now: () => number;
  private players: PlayerInfo[] = [];
  private selfId = '';
  private started = false;
  private welcomed = false;
  private closed = false;
  private createdAt: number;
  private lastHostSeen = 0;
  private lastStateAt = Number.NEGATIVE_INFINITY;
  private lastPingAt: number;
  private localState: DriverState | null = null;
  private localReady = false;
  private latency: number | null = null;
  private access: RoomAccess = 'open';
  private maxPlayers: number = MAX_PLAYERS;
  private roomName = '';
  private readonly chat: ChatEntry[] = [];

  constructor(options: ClientRoomOptions) {
    this.opts = options;
    this.now = options.now ?? (() => Date.now());
    this.code = options.code;
    this.profile = { ...options.profile };
    this.createdAt = this.now();
    this.lastHostSeen = this.createdAt;
    this.lastPingAt = this.createdAt;
  }

  isStarted(): boolean {
    return this.started;
  }

  isClosed(): boolean {
    return this.closed;
  }

  isWelcomed(): boolean {
    return this.welcomed;
  }

  getSelfId(): string {
    return this.selfId;
  }

  getPlayers(): PlayerInfo[] {
    return this.players.map((player) => ({ ...player }));
  }

  getProfile(): DriverProfile {
    return { ...this.profile };
  }

  getLatencyMs(): number | null {
    return this.latency;
  }

  getAccess(): RoomAccess {
    return this.access;
  }

  getMaxPlayers(): number {
    return this.maxPlayers;
  }

  getRoomName(): string {
    return this.roomName;
  }

  getChat(): ChatEntry[] {
    return this.chat.map((entry) => ({ ...entry }));
  }

  /** Chat-Nachricht an den Host schicken (Text ist bereits bereinigt). */
  sendChat(text: string): boolean {
    if (this.closed || !text) return false;
    this.opts.send({ t: 'chat', v: PROTOCOL_VERSION, text });
    return true;
  }

  /** Geste an den Host schicken (wird an alle verteilt). */
  sendEmote(emote: EmoteId): boolean {
    if (this.closed) return false;
    this.opts.send({ t: 'emote', v: PROTOCOL_VERSION, emote });
    return true;
  }

  /** Darstellungs-Ereignis (Schuss/Explosion/Feuerwerk) an den Host schicken. */
  sendFx(fx: FxEvent): boolean {
    if (this.closed) return false;
    this.opts.send({ t: 'fx', v: PROTOCOL_VERSION, ...fx });
    return true;
  }

  /** Aktivität: beitreten, verlassen oder nächstes Ziel melden. */
  sendActivity(action: 'join' | 'leave' | 'ring' | 'deliver', kind: ActivityKind, index: number, x: number, z: number): boolean {
    if (this.closed) return false;
    this.opts.send({ t: 'act', v: PROTOCOL_VERSION, action, kind, index, x, z });
    return true;
  }

  setProfile(profile: DriverProfile): void {
    if (this.closed || this.started) return;
    this.profile.name = profile.name;
    this.profile.model = profile.model;
    this.profile.color = profile.color;
    if (profile.crewColor !== undefined) this.profile.crewColor = profile.crewColor;
    else delete this.profile.crewColor;
    const message: { t: 'profile'; v: number; name: string; model: DriverProfile['model']; color: number; crewColor?: number } = {
      t: 'profile',
      v: PROTOCOL_VERSION,
      name: profile.name,
      model: profile.model,
      color: profile.color,
    };
    if (profile.crewColor !== undefined) message.crewColor = profile.crewColor;
    this.opts.send(message);
  }

  setReady(ready: boolean): void {
    if (this.closed || this.started) return;
    this.localReady = ready;
    this.opts.send({ t: 'ready', v: PROTOCOL_VERSION, ready });
  }

  isLocalReady(): boolean {
    return this.localReady;
  }

  setLocalState(state: DriverState): void {
    this.localState = state;
  }

  /** Lebenszeichen vom Host (z. B. wenn die Datenverbindung offen ist). */
  markHostAlive(now = this.now()): void {
    if (this.closed) return;
    this.lastHostSeen = now;
  }

  handleMessage(raw: unknown, now = this.now()): void {
    if (this.closed) return;
    const message = parseHostMessage(raw);
    if (!message) return;
    this.lastHostSeen = now;
    switch (message.t) {
      case 'welcome': {
        this.welcomed = true;
        this.selfId = message.you;
        this.players = message.players;
        this.started = message.started;
        this.access = message.access;
        this.maxPlayers = message.maxPlayers;
        if (message.roomName !== undefined) this.roomName = message.roomName;
        this.opts.onRoom(this.getPlayers(), this.started);
        if (this.started) this.opts.onStarted(now);
        return;
      }
      case 'room': {
        this.players = message.players;
        this.access = message.access;
        this.maxPlayers = message.maxPlayers;
        if (message.roomName !== undefined) this.roomName = message.roomName;
        this.opts.onRoom(this.getPlayers(), this.started);
        return;
      }
      case 'chat': {
        this.chat.push({ from: message.from, name: message.name, text: message.text, at: message.at });
        if (this.chat.length > CHAT_HISTORY_LIMIT) this.chat.splice(0, this.chat.length - CHAT_HISTORY_LIMIT);
        this.opts.onRoom(this.getPlayers(), this.started);
        return;
      }
      case 'start': {
        if (this.started) return;
        this.started = true;
        this.opts.onStarted(now);
        this.opts.onRoom(this.getPlayers(), true);
        return;
      }
      case 'snap': {
        if (!this.started) return;
        for (const entry of message.p) {
          if (entry[0] === this.selfId) continue;
          const parsed = fromSnapshotEntry(entry);
          this.opts.onRemoteState(parsed.id, parsed.state);
        }
        return;
      }
      case 'emote': {
        if (message.from !== this.selfId) this.opts.onEmote?.(message.from, message.name, message.emote, message.at);
        return;
      }
      case 'fx': {
        if (message.from !== this.selfId) {
          this.opts.onFx?.({
            kind: message.kind,
            x: message.x,
            y: message.y,
            z: message.z,
            dx: message.dx,
            dy: message.dy,
            dz: message.dz,
            weapon: message.weapon,
            from: message.from,
            at: message.at,
          });
        }
        return;
      }
      case 'act': {
        this.opts.onActivity?.(message.a);
        return;
      }
      case 'pong': {
        const rtt = now - message.at;
        if (Number.isFinite(rtt) && rtt >= 0) {
          this.latency = Math.round(rtt);
          // Eigene Laufzeit an den Host melden, damit alle die Spielerliste mit Ping sehen.
          this.opts.send({ t: 'rtt', v: PROTOCOL_VERSION, ms: this.latency });
        }
        return;
      }
      case 'kicked': {
        this.closed = true;
        this.opts.onKicked(message.reason);
        return;
      }
      case 'closed': {
        this.closed = true;
        this.opts.onClosed(message.reason, 'host-closed');
        return;
      }
    }
  }

  /** Verbindung zum Host wurde auf Transportebene geschlossen. */
  handleHostConnectionClosed(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.welcomed) {
      this.opts.onClosed('Verbindung zum Host verloren.', 'host-lost');
    } else {
      this.opts.onClosed('Host nicht erreichbar. Bitte nochmal versuchen.', 'timeout');
    }
  }

  tick(now = this.now()): void {
    if (this.closed) return;
    if (!this.welcomed) {
      if (now - this.createdAt > WELCOME_TIMEOUT_MS) {
        this.closed = true;
        this.opts.onClosed('Der Host hat nicht geantwortet. Verbindung über Mobilfunk fehlgeschlagen, bitte WLAN probieren. Bitte nochmal versuchen.', 'timeout');
      }
      return;
    }
    if (now - this.lastHostSeen > PEER_TIMEOUT_MS) {
      this.closed = true;
      this.opts.onClosed('Verbindung zum Host verloren.', 'host-lost');
      return;
    }
    if (this.started && this.localState && now - this.lastStateAt >= STATE_INTERVAL_MS) {
      this.lastStateAt = now;
      this.opts.send({
        t: 'state',
        v: PROTOCOL_VERSION,
        x: this.localState.x,
        z: this.localState.z,
        h: this.localState.h,
        s: this.localState.s,
        inCar: this.localState.inCar,
        model: this.localState.model,
        color: this.localState.color,
        ...(this.localState.hp !== undefined ? { hp: this.localState.hp } : {}),
        ...(this.localState.emote !== undefined ? { emote: this.localState.emote } : {}),
        ...(this.localState.horn !== undefined ? { horn: this.localState.horn } : {}),
        ...(this.localState.indicator !== undefined ? { indicator: this.localState.indicator } : {}),
      });
    }
    if (now - this.lastPingAt >= HEARTBEAT_INTERVAL_MS) {
      this.lastPingAt = now;
      this.opts.send({ t: 'ping', v: PROTOCOL_VERSION, at: now });
    }
  }

  /** Freiwilliges Verlassen des Raums. */
  leave(): void {
    if (this.closed) return;
    this.closed = true;
    this.opts.send({ t: 'leave', v: PROTOCOL_VERSION });
  }
}
