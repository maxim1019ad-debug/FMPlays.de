import {
  createActivity,
  joinActivity,
  recordProgress,
  removeActivityParticipant,
  tickActivity,
  type ActivityKind,
  type ActivitySnapshot,
} from './activities.ts';
import type { RaceTrackId } from '../races/raceData.ts';
import { RECONNECT_GRACE_MS, canResumeRecentPeer } from './hostMigration.ts';
import {
  CHAT_HISTORY_LIMIT,
  CHAT_MIN_INTERVAL_MS,
  HARD_MAX_PLAYERS,
  PEER_TIMEOUT_MS,
  PROTOCOL_VERSION,
  SNAPSHOT_INTERVAL_MS,
  parseClientMessage,
  parseHelloInfo,
  sanitizeChatText,
  sanitizePassword,
  sanitizeRoomName,
  toSnapshotEntry,
  type ChatEntry,
  type DriverProfile,
  type DriverState,
  type EmoteId,
  type FxEvent,
  type HostMessage,
  type PlayerInfo,
  type RoomAccess,
} from './protocol.ts';

export interface HostRoomResume {
  /** Spielerliste beim Übernehmen (inkl. neuem Host unter seiner neuen Peer-ID). */
  players?: ReadonlyArray<PlayerInfo>;
  /** Läuft das Spiel schon? */
  started?: boolean;
  /** Zugriffsmodus beim Übernehmen beibehalten. */
  access?: RoomAccess;
}

export interface HostRoomOptions {
  code: string;
  hostId: string;
  hostProfile: DriverProfile;
  maxPlayers?: number;
  /** Offen für alle oder nur mit Code (Standard: offen). */
  access?: RoomAccess;
  /** Eigener Raumname (optional, z. B. „Feierabendrunde“). */
  roomName?: string;
  /** Optionales Raum-Passwort (leer = offen). */
  password?: string;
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
  /** Geste eines Spielers (auch des Hosts selbst) – für lokale Anzeige. */
  onEmote?(from: string, name: string, emote: EmoteId, at: number): void;
  /** Darstellungs-Ereignis (Schuss, Explosion, Feuerwerk) eines Spielers. */
  onFx?(fx: FxEvent & { from: string; at: number }): void;
  /** Aktivität (Rennen/Coop) hat sich geändert. */
  onActivity?(activity: ActivitySnapshot | null): void;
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
  private access: RoomAccess;
  private readonly chat: ChatEntry[] = [];
  private readonly lastChatAt = new Map<string, number>();
  private lastSnapshotAt = Number.NEGATIVE_INFINITY;
  private activity: ActivitySnapshot | null = null;
  private lastActivitySignature = '';
  private readonly roomName: string;
  private readonly password: string;
  private readonly lastPing = new Map<string, number>();
  private readonly recent = new Map<string, { player: PlayerInfo; expiresAt: number }>();

  constructor(options: HostRoomOptions) {
    this.opts = options;
    this.now = options.now ?? (() => Date.now());
    this.code = options.code;
    this.hostId = options.hostId;
    this.maxPlayers = Math.max(2, Math.min(HARD_MAX_PLAYERS, Math.floor(options.maxPlayers ?? 4)));
    this.access = options.resume?.access ?? options.access ?? 'open';
    this.roomName = sanitizeRoomName(options.roomName);
    this.password = sanitizePassword(options.password);
    const now = this.now();
    const host: PlayerInfo = {
      id: this.hostId,
      name: options.hostProfile.name,
      model: options.hostProfile.model,
      color: options.hostProfile.color,
      ready: true,
    };
    if (options.hostProfile.crewColor !== undefined) host.crewColor = options.hostProfile.crewColor;
    const resume = options.resume;
    if (resume?.players && resume.players.length > 0) {
      this.players.set(this.hostId, host);
      this.lastSeen.set(this.hostId, now);
      for (const player of resume.players) {
        if (player.id === this.hostId) continue;
        if (this.players.size >= this.maxPlayers) break;
        const resumed: PlayerInfo = {
          id: player.id,
          name: player.name,
          model: player.model,
          color: player.color,
          ready: true,
        };
        if (player.crewColor !== undefined) resumed.crewColor = player.crewColor;
        this.players.set(player.id, resumed);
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

  getAccess(): RoomAccess {
    return this.access;
  }

  getRoomName(): string {
    return this.roomName;
  }

  /** Nur Host, nur in der Lobby: „offen für alle“ oder „nur mit Code“. */
  setAccess(access: RoomAccess): boolean {
    if (this.closed || this.started) return false;
    if (access !== 'open' && access !== 'code') return false;
    if (this.access === access) return true;
    this.access = access;
    this.broadcastRoom();
    return true;
  }

  getChat(): ChatEntry[] {
    return this.chat.map((entry) => ({ ...entry }));
  }

  /** Host schreibt selbst in den Chat (wird an alle verteilt). */
  sendHostChat(text: string, now = this.now()): boolean {
    if (this.closed) return false;
    const clean = sanitizeChatText(text);
    if (!clean) return false;
    const name = this.players.get(this.hostId)?.name ?? 'Host';
    this.pushChat(this.hostId, name, clean, now);
    return true;
  }

  getPlayers(): PlayerInfo[] {
    return Array.from(this.players.values()).map((player) => ({
      ...player,
      ping: player.id === this.hostId ? 0 : (this.lastPing.get(player.id) ?? null),
    }));
  }

  getActivity(): ActivitySnapshot | null {
    return this.activity ? { ...this.activity, participants: this.activity.participants.map((p) => ({ ...p })) } : null;
  }

  /** Nur Host: startet ein Rennen (auf Wunsch auf einer vorhandenen Strecke) oder den Coop-Beutezug. */
  startActivity(kind: ActivityKind, now = this.now(), trackId?: RaceTrackId): boolean {
    if (this.closed) return false;
    if (this.activity && this.activity.phase !== 'finished') return false;
    const name = this.players.get(this.hostId)?.name ?? 'Host';
    this.activity = createActivity(kind, this.hostId, name, now, { trackId });
    this.broadcastActivity();
    return true;
  }

  /** Nur Host: bricht die laufende Aktivität ab. */
  cancelActivity(now = this.now()): boolean {
    if (this.closed || !this.activity) return false;
    this.activity = null;
    this.lastActivitySignature = '';
    this.broadcastActivity();
    // now nur für Signatur/Tests – Broadcast oben reicht.
    void now;
    return true;
  }

  /** Host meldet seinen eigenen Fortschritt (Ring/Paket). */
  reportHostProgress(kind: ActivityKind, index: number, x: number, z: number, now = this.now()): boolean {
    if (this.closed || !this.activity || this.activity.kind !== kind) return false;
    const next = recordProgress(this.activity, this.hostId, index, x, z, now);
    if (!next && this.activity.phase === 'finished') return false;
    if (next) {
      this.activity = next;
      this.broadcastActivity();
    }
    return next !== null;
  }

  /** Host löst selbst eine Geste aus. */
  sendHostEmote(emote: EmoteId, now = this.now()): void {
    if (this.closed) return;
    const name = this.players.get(this.hostId)?.name ?? 'Host';
    this.broadcastEmote(this.hostId, name, emote, now);
  }

  /** Host löst selbst ein Darstellungs-Ereignis aus. */
  sendHostFx(fx: FxEvent, now = this.now()): void {
    if (this.closed) return;
    this.broadcastFx(this.hostId, fx, now);
  }

  getHostProfile(): DriverProfile {
    const host = this.players.get(this.hostId);
    const profile: DriverProfile = {
      name: host?.name ?? 'Host',
      model: host?.model ?? 'kestrel240',
      color: host?.color ?? 0x2f6f7a,
    };
    if (host?.crewColor !== undefined) profile.crewColor = host.crewColor;
    return profile;
  }

  setHostProfile(profile: DriverProfile): void {
    if (this.started || this.closed) return;
    const host = this.players.get(this.hostId);
    if (!host) return;
    host.name = profile.name;
    host.model = profile.model;
    host.color = profile.color;
    if (profile.crewColor !== undefined) host.crewColor = profile.crewColor;
    else delete host.crewColor;
    this.broadcastRoom();
  }

  setHostState(state: DriverState): void {
    this.lastStates.set(this.hostId, state);
  }

  /** Neuer Peer verbindet sich (Hello steckt im Metadatum). Liefert true, wenn er aufgenommen wurde. */
  handlePeerOpen(peerId: string, hello: unknown): boolean {
    if (this.closed) return false;
    const info = parseHelloInfo(hello);
    if (!info) {
      this.reject(peerId, 'Ungültige Verbindung.');
      return false;
    }
    if (info.via === 'probe') {
      // Kurze Spielerzahl-Abfrage aus der Serverliste: nur Antwort schicken, nicht aufnehmen.
      this.opts.send(peerId, {
        t: 'info',
        v: PROTOCOL_VERSION,
        players: this.players.size,
        maxPlayers: this.maxPlayers,
        access: this.access,
      });
      this.opts.closePeer(peerId);
      return false;
    }
    if (this.players.has(peerId)) {
      // Doppelter Verbindungsversuch desselben Peers: nicht doppelt aufnehmen, aber neu begrüßen.
      this.lastSeen.set(peerId, this.now());
      this.sendWelcome(peerId);
      return true;
    }
    if (this.password && info.password !== this.password) {
      this.reject(peerId, 'Falsches Passwort für diesen Raum.');
      return false;
    }
    // Kurz getrennter Spieler mit gleicher Peer-ID: sauber zurück in den laufenden Raum.
    const recent = this.recent.get(peerId);
    if (recent && canResumeRecentPeer(recent.expiresAt, this.now())) {
      this.recent.delete(peerId);
      const resumedPlayer: PlayerInfo = {
        ...recent.player,
        name: info.profile.name,
        model: info.profile.model,
        color: info.profile.color,
        ready: true,
      };
      if (info.profile.crewColor !== undefined) resumedPlayer.crewColor = info.profile.crewColor;
      else delete resumedPlayer.crewColor;
      this.players.set(peerId, resumedPlayer);
      this.lastSeen.set(peerId, this.now());
      this.sendWelcome(peerId);
      this.broadcastRoom();
      return true;
    }
    if (recent) this.recent.delete(peerId);
    const profile = info.profile;
    if (info.via === 'public' && this.access === 'code') {
      this.reject(peerId, 'Dieser Raum ist nur mit Code offen.');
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
    const newPlayer: PlayerInfo = {
      id: peerId,
      name: profile.name,
      model: profile.model,
      color: profile.color,
      ready: false,
    };
    if (profile.crewColor !== undefined) newPlayer.crewColor = profile.crewColor;
    this.players.set(peerId, newPlayer);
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
        if (message.crewColor !== undefined) player.crewColor = message.crewColor;
        else delete player.crewColor;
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
        if (message.hp !== undefined) state.hp = message.hp;
        if (message.emote !== undefined) state.emote = message.emote;
        if (message.horn !== undefined) state.horn = message.horn;
        if (message.indicator !== undefined) state.indicator = message.indicator;
        this.lastStates.set(peerId, state);
        this.opts.onClientState?.(peerId, state);
        return;
      }
      case 'ping': {
        this.opts.send(peerId, { t: 'pong', v: PROTOCOL_VERSION, at: message.at });
        return;
      }
      case 'rtt': {
        const prev = this.lastPing.get(peerId);
        this.lastPing.set(peerId, message.ms);
        if (prev === undefined || Math.abs(prev - message.ms) >= 25) this.broadcastRoom();
        return;
      }
      case 'chat': {
        const last = this.lastChatAt.get(peerId) ?? Number.NEGATIVE_INFINITY;
        if (now - last < CHAT_MIN_INTERVAL_MS) return;
        this.lastChatAt.set(peerId, now);
        this.pushChat(peerId, player.name, message.text, now);
        return;
      }
      case 'leave': {
        this.removePlayer(peerId, true, false);
        return;
      }
      case 'emote': {
        this.broadcastEmote(peerId, player.name, message.emote, now);
        return;
      }
      case 'fx': {
        this.broadcastFx(
          peerId,
          { kind: message.kind, x: message.x, y: message.y, z: message.z, dx: message.dx, dy: message.dy, dz: message.dz, weapon: message.weapon },
          now,
        );
        return;
      }
      case 'act': {
        this.handleActivityMessage(peerId, message.action, message.kind, message.index, message.x, message.z, now);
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
    this.removePlayer(peerId, true, false);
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
        this.removePlayer(id, false, true);
        changed = true;
      }
    }
    for (const [id, entry] of Array.from(this.recent.entries())) {
      if (!canResumeRecentPeer(entry.expiresAt, now)) this.recent.delete(id);
    }
    if (changed) this.broadcastRoom();
    if (this.activity) {
      const ticked = tickActivity(this.activity, now);
      if (ticked !== this.activity) {
        this.activity = ticked;
        this.broadcastActivity();
      }
    }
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
    this.recent.clear();
    for (const id of this.players.keys()) {
      if (id !== this.hostId) this.lastSeen.delete(id);
    }
  }

  private pushChat(from: string, name: string, text: string, at: number): void {
    const entry: ChatEntry = { from, name, text, at };
    this.chat.push(entry);
    if (this.chat.length > CHAT_HISTORY_LIMIT) this.chat.splice(0, this.chat.length - CHAT_HISTORY_LIMIT);
    this.opts.broadcast({ t: 'chat', v: PROTOCOL_VERSION, ...entry });
    this.opts.onChange?.();
  }

  private sendWelcome(peerId: string): void {
    this.opts.send(peerId, {
      t: 'welcome',
      v: PROTOCOL_VERSION,
      you: peerId,
      code: this.code,
      players: this.getPlayers(),
      started: this.started,
      access: this.access,
      maxPlayers: this.maxPlayers,
      roomName: this.roomName,
    });
  }

  private reject(peerId: string, reason: string): void {
    this.lastSeen.delete(peerId);
    this.opts.send(peerId, { t: 'kicked', v: PROTOCOL_VERSION, reason });
    this.opts.closePeer(peerId);
  }

  private removePlayer(peerId: string, notify = true, keepRecent = true): void {
    if (peerId === this.hostId) return;
    const player = this.players.get(peerId);
    const had = this.players.delete(peerId);
    this.lastSeen.delete(peerId);
    this.lastStates.delete(peerId);
    this.lastChatAt.delete(peerId);
    this.lastPing.delete(peerId);
    if (had && player && keepRecent) {
      this.recent.set(peerId, {
        player: { ...player },
        expiresAt: this.now() + RECONNECT_GRACE_MS,
      });
    } else {
      this.recent.delete(peerId);
    }
    if (this.activity) {
      const next = removeActivityParticipant(this.activity, peerId, this.now());
      if (next !== this.activity) {
        this.activity = next;
        this.broadcastActivity();
      }
    }
    if (had && notify) this.broadcastRoom();
  }

  private handleActivityMessage(
    peerId: string,
    action: 'join' | 'leave' | 'ring' | 'deliver',
    kind: ActivityKind,
    index: number,
    x: number,
    z: number,
    now: number,
  ): void {
    if (action === 'leave') {
      if (!this.activity || this.activity.kind !== kind) return;
      const next = removeActivityParticipant(this.activity, peerId, now);
      if (next !== this.activity) {
        this.activity = next;
        this.broadcastActivity();
      }
      return;
    }
    if (action === 'join') {
      if (!this.activity || this.activity.kind !== kind) return;
      const player = this.players.get(peerId);
      if (!player) return;
      const next = joinActivity(this.activity, peerId, player.name, now);
      if (next && next !== this.activity) {
        this.activity = next;
        this.broadcastActivity();
      }
      return;
    }
    if (!this.activity || this.activity.kind !== kind) return;
    // Coop: liefern und sammeln laufen über denselben Zähler (Index = nächstes Paket).
    const next = recordProgress(this.activity, peerId, index, x, z, now);
    if (next) {
      this.activity = next;
      this.broadcastActivity();
    }
  }

  private broadcastEmote(from: string, name: string, emote: EmoteId, at: number): void {
    this.opts.broadcast({ t: 'emote', v: PROTOCOL_VERSION, from, name, emote, at });
    this.opts.onEmote?.(from, name, emote, at);
  }

  private broadcastFx(from: string, fx: FxEvent, at: number): void {
    this.opts.broadcast({ t: 'fx', v: PROTOCOL_VERSION, from, at, ...fx });
    this.opts.onFx?.({ ...fx, from, at });
  }

  private broadcastActivity(): void {
    const activity = this.getActivity();
    this.opts.broadcast({ t: 'act', v: PROTOCOL_VERSION, a: activity });
    const signature = JSON.stringify(activity);
    if (signature !== this.lastActivitySignature) {
      this.lastActivitySignature = signature;
      this.opts.onActivity?.(activity);
    }
    this.opts.onChange?.();
  }

  private broadcastRoom(): void {
    this.opts.broadcast({
      t: 'room',
      v: PROTOCOL_VERSION,
      players: this.getPlayers(),
      started: this.started,
      access: this.access,
      maxPlayers: this.maxPlayers,
      roomName: this.roomName,
    });
    this.opts.onChange?.();
  }
}
