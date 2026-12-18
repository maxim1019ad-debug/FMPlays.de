import {
  HARD_MAX_PLAYERS,
  PEER_TIMEOUT_MS,
  PROTOCOL_VERSION,
  SNAPSHOT_INTERVAL_MS,
  parseClientMessage,
  parseHello,
  toSnapshotEntry,
  type DriverProfile,
  type DriverState,
  type HostMessage,
  type PlayerInfo,
} from './protocol.ts';

export interface HostRoomResume {
  /** Spielerliste beim Übernehmen (inkl. neuem Host unter seiner neuen Peer-ID). */
  players?: ReadonlyArray<PlayerInfo>;
  /** Läuft das Spiel schon? */
  started?: boolean;
}

export interface HostRoomOptions {
  code: string;
  hostId: string;
  hostProfile: DriverProfile;
  maxPlayers?: number;
  now?: () => number;
  /** Nur beim Host-Wechsel: bestehenden Raum mit diesen Spielern weiterführen. */
  resume?: HostRoomResume;
  send(peerId: string, message: HostMessage): void;
  broadcast(message: HostMessage): void;
  closePeer(peerId: string): void;
  /** Wird bei jedem Client-Zustand gerufen (für die lokale Interpolation auf dem Host). */
  onClientState?(peerId: string, state: DriverState): void;
  /** Raumzustand hat sich geändert (Spielerliste, Start). */
  onChange?(): void;
}

/**
 * Reine Host-Logik eines Raums: Spieler verwalten, Bereit-Status, eigene Fahrzeugwahl,
 * Start, Kick, Timeouts und das Weiterverteilen der Zustände als Schnappschuss.
 * Kein DOM, kein Netzwerk – der Transport wird injiziert.
 */
export class HostRoom {
  readonly code: string;
  readonly hostId: string;
  readonly maxPlayers: number;

  private readonly opts: HostRoomOptions;
  private readonly now: () => number;
  private readonly players = new Map<string, PlayerInfo>();
  private readonly lastSeen = new Map<string, number>();
  private readonly lastStates = new Map<string, DriverState>();
  private started = false;
  private closed = false;
  private lastSnapshotAt = Number.NEGATIVE_INFINITY;

  constructor(options: HostRoomOptions) {
    this.opts = options;
    this.now = options.now ?? (() => Date.now());
    this.code = options.code;
    this.hostId = options.hostId;
    this.maxPlayers = Math.max(2, Math.min(HARD_MAX_PLAYERS, Math.floor(options.maxPlayers ?? 4)));
    const now = this.now();
    const host: PlayerInfo = {
      id: this.hostId,
      name: options.hostProfile.name,
      model: options.hostProfile.model,
      color: options.hostProfile.color,
      ready: true,
    };
    const resume = options.resume;
    if (resume?.players && resume.players.length > 0) {
      this.players.set(this.hostId, host);
      this.lastSeen.set(this.hostId, now);
      for (const player of resume.players) {
        if (player.id === this.hostId) continue;
        if (this.players.size >= this.maxPlayers) break;
        this.players.set(player.id, {
          id: player.id,
          name: player.name,
          model: player.model,
          color: player.color,
          ready: true,
        });
        this.lastSeen.set(player.id, now);
      }
      this.started = resume.started === true;
    } else {
      this.players.set(this.hostId, host);
      this.lastSeen.set(this.hostId, now);
    }
  }

  isStarted(): boolean {
    return this.started;
  }

  isClosed(): boolean {
    return this.closed;
  }

  getPlayers(): PlayerInfo[] {
    return Array.from(this.players.values()).map((player) => ({ ...player }));
  }

  getHostProfile(): DriverProfile {
    const host = this.players.get(this.hostId);
    return {
      name: host?.name ?? 'Host',
      model: host?.model ?? 'kestrel240',
      color: host?.color ?? 0x2f6f7a,
    };
  }

  setHostProfile(profile: DriverProfile): void {
    if (this.started || this.closed) return;
    const host = this.players.get(this.hostId);
    if (!host) return;
    host.name = profile.name;
    host.model = profile.model;
    host.color = profile.color;
    this.broadcastRoom();
  }

  setHostState(state: DriverState): void {
    this.lastStates.set(this.hostId, state);
  }

  /** Neuer Peer verbindet sich (Hello steckt im Metadatum). Liefert true, wenn er aufgenommen wurde. */
  handlePeerOpen(peerId: string, hello: unknown): boolean {
    if (this.closed) return false;
    if (this.players.has(peerId)) {
      // Doppelter Verbindungsversuch desselben Peers: nicht doppelt aufnehmen, aber neu begrüßen.
      this.lastSeen.set(peerId, this.now());
      this.sendWelcome(peerId);
      return true;
    }
    const profile = parseHello(hello);
    if (!profile) {
      this.reject(peerId, 'Ungültige Verbindung.');
      return false;
    }
    if (this.started) {
      this.reject(peerId, 'Das Spiel läuft bereits.');
      return false;
    }
    if (this.players.size >= this.maxPlayers) {
      this.reject(peerId, 'Der Raum ist voll.');
      return false;
    }
    this.players.set(peerId, {
      id: peerId,
      name: profile.name,
      model: profile.model,
      color: profile.color,
      ready: false,
    });
    this.lastSeen.set(peerId, this.now());
    this.sendWelcome(peerId);
    this.broadcastRoom();
    return true;
  }

  /** Eingehende Nachricht eines Clients. */
  handleMessage(peerId: string, raw: unknown, now = this.now()): void {
    if (this.closed) return;
    const player = this.players.get(peerId);
    if (!player) return;
    this.lastSeen.set(peerId, now);
    const message = parseClientMessage(raw);
    if (!message) return;
    switch (message.t) {
      case 'ready': {
        if (this.started) return;
        if (player.ready !== message.ready) {
          player.ready = message.ready;
          this.broadcastRoom();
        }
        return;
      }
      case 'profile': {
        if (this.started) return;
        player.name = message.name;
        player.model = message.model;
        player.color = message.color;
        this.broadcastRoom();
        return;
      }
      case 'state': {
        const state: DriverState = {
          x: message.x,
          z: message.z,
          h: message.h,
          s: message.s,
          inCar: message.inCar,
          model: message.model,
          color: message.color,
        };
        this.lastStates.set(peerId, state);
        this.opts.onClientState?.(peerId, state);
        return;
      }
      case 'ping': {
        this.opts.send(peerId, { t: 'pong', v: PROTOCOL_VERSION, at: message.at });
        return;
      }
      case 'leave': {
        this.removePlayer(peerId);
        return;
      }
    }
  }

  handlePeerClose(peerId: string): void {
    if (peerId === this.hostId) return;
    this.removePlayer(peerId);
  }

  /** Startet das Spiel, sobald alle Spieler bereit sind. */
  start(now = this.now()): boolean {
    if (this.closed || this.started) return false;
    for (const player of this.players.values()) {
      if (player.id !== this.hostId && !player.ready) return false;
    }
    this.started = true;
    this.opts.broadcast({ t: 'start', v: PROTOCOL_VERSION, at: now });
    this.broadcastRoom();
    return true;
  }

  kick(peerId: string): boolean {
    if (this.closed || peerId === this.hostId || !this.players.has(peerId)) return false;
    this.opts.send(peerId, { t: 'kicked', v: PROTOCOL_VERSION, reason: 'Du wurdest vom Host entfernt.' });
    this.removePlayer(peerId);
    this.opts.closePeer(peerId);
    return true;
  }

  /** Schickt allen Clients den aktuellen Zustand und wirft stumme Spieler raus. */
  tick(now = this.now()): void {
    if (this.closed) return;
    let changed = false;
    for (const id of Array.from(this.players.keys())) {
      if (id === this.hostId) continue;
      const seen = this.lastSeen.get(id) ?? 0;
      if (now - seen > PEER_TIMEOUT_MS) {
        this.opts.closePeer(id);
        this.removePlayer(id, false);
        changed = true;
      }
    }
    if (changed) this.broadcastRoom();
    if (this.started && now - this.lastSnapshotAt >= SNAPSHOT_INTERVAL_MS) {
      this.lastSnapshotAt = now;
      const entries = [];
      for (const id of this.players.keys()) {
        const state = this.lastStates.get(id);
        if (state) entries.push(toSnapshotEntry(id, state));
      }
      if (entries.length > 0) {
        this.opts.broadcast({ t: 'snap', v: PROTOCOL_VERSION, at: now, p: entries });
      }
    }
  }

  /** Beendet den Raum und informiert alle Clients. */
  close(reason = 'Der Host hat den Raum geschlossen.'): void {
    if (this.closed) return;
    this.closed = true;
    this.opts.broadcast({ t: 'closed', v: PROTOCOL_VERSION, reason });
    for (const id of this.players.keys()) {
      if (id !== this.hostId) this.lastSeen.delete(id);
    }
  }

  private sendWelcome(peerId: string): void {
    this.opts.send(peerId, {
      t: 'welcome',
      v: PROTOCOL_VERSION,
      you: peerId,
      code: this.code,
      players: this.getPlayers(),
      started: this.started,
    });
  }

  private reject(peerId: string, reason: string): void {
    this.lastSeen.delete(peerId);
    this.opts.send(peerId, { t: 'kicked', v: PROTOCOL_VERSION, reason });
    this.opts.closePeer(peerId);
  }

  private removePlayer(peerId: string, notify = true): void {
    if (peerId === this.hostId) return;
    const had = this.players.delete(peerId);
    this.lastSeen.delete(peerId);
    this.lastStates.delete(peerId);
    if (had && notify) this.broadcastRoom();
  }

  private broadcastRoom(): void {
    this.opts.broadcast({
      t: 'room',
      v: PROTOCOL_VERSION,
      players: this.getPlayers(),
      started: this.started,
    });
    this.opts.onChange?.();
  }
}
