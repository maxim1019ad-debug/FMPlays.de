import type { RaceTrackId } from '../races/raceData.ts';
import type { ActivityKind, ActivitySnapshot } from './activities.ts';
import { ClientRoom } from './clientRoom.ts';
import { HostRoom, type HostRoomResume } from './hostRoom.ts';
import {
  HARD_MAX_PLAYERS,
  MAX_PLAYERS,
  PROTOCOL_VERSION,
  encodeMessage,
  sanitizeChatText,
  type ChatEntry,
  type ClosedCode,
  type DriverProfile,
  type DriverState,
  type EmoteId,
  type FxEvent,
  type HostMessage,
  type PlayerInfo,
  type RoomAccess,
} from './protocol.ts';
import type { MultiplayerTransport, TransportRole } from './transport.ts';
import type { ConnectionPathKind } from './turn.ts';

export type SessionPhase = 'lobby' | 'playing' | 'closed';

export interface SessionSnapshot {
  role: TransportRole;
  code: string;
  selfId: string;
  phase: SessionPhase;
  players: PlayerInfo[];
  latencyMs: number | null;
  maxPlayers: number;
  /** Offen für alle oder nur mit Code. */
  access: RoomAccess;
  /** Letzte Chat-Nachrichten (öffentliche Räume). */
  chat: ChatEntry[];
  /** Laufende oder letzte Aktivität (Rennen/Coop), null = keine. */
  activity: ActivitySnapshot | null;
  /** Eigener Raumname (privat custom oder öffentlich). */
  roomName: string;
}

export interface SessionEvents {
  onUpdate?(snapshot: SessionSnapshot): void;
  onStarted?(): void;
  onRemoteState?(id: string, state: DriverState): void;
  /** Fehler beim Verbindungsaufbau oder im Betrieb (Meldung für die Oberfläche). */
  onError?(message: string): void;
  /** Sitzung ist beendet (Verlassen, Kick, Host weg, Timeout, Fehler). */
  onClosed?(reason: string, code: ClosedCode): void;
  /** Geste eines anderen Spielers. */
  onEmote?(from: string, name: string, emote: EmoteId, at: number): void;
  /** Darstellungs-Ereignis eines anderen Spielers (Schuss, Explosion, Feuerwerk). */
  onFx?(fx: FxEvent & { from: string; at: number }): void;
  /** Aktivität hat sich geändert. */
  onActivity?(activity: ActivitySnapshot | null): void;
}

export interface SessionOptions {
  code: string;
  profile: DriverProfile;
  transport: MultiplayerTransport;
  events?: SessionEvents;
  maxPlayers?: number;
  /** Offen für alle oder nur mit Code (Standard: offen). */
  access?: RoomAccess;
  /** Eigener Raumname (nur Host). */
  roomName?: string;
  /** Optionales Raum-Passwort (nur Host). */
  password?: string;
  /** Öffentlicher Raum: Host verlässt den Raum, die anderen übernehmen (kein Schließen). */
  migrateOnLeave?: boolean;
  now?: () => number;
  /** Nur beim Host-Wechsel: Raum mit bestehenden Spielern und laufendem Spiel weiterführen. */
  resume?: HostRoomResume;
}

/**
 * Verbindet Transport und Raumlogik (Host oder Client) und liefert einen einheitlichen
 * Zustand für Oberfläche und Spiel. Frei von DOM/Three-Abhängigkeiten.
 */
export class MultiplayerSession {
  readonly role: TransportRole;
  readonly code: string;
  readonly selfId: string;
  readonly maxPlayers: number;

  private readonly transport: MultiplayerTransport;
  private readonly events: SessionEvents;
  private readonly now: () => number;
  private readonly migrateOnLeave: boolean;
  private readonly hostRoom: HostRoom | null = null;
  private readonly clientRoom: ClientRoom | null = null;
  private phase: SessionPhase = 'lobby';
  private closed = false;
  private lastSnapshotSignature = '';
  private activity: ActivitySnapshot | null = null;

  constructor(options: SessionOptions) {
    this.role = options.transport.role;
    this.code = options.code;
    this.selfId = options.transport.localId;
    this.maxPlayers = Math.max(2, Math.min(HARD_MAX_PLAYERS, options.maxPlayers ?? MAX_PLAYERS));
    this.transport = options.transport;
    this.events = options.events ?? {};
    this.now = options.now ?? (() => Date.now());
    this.migrateOnLeave = options.migrateOnLeave === true;

    if (this.role === 'host') {
      this.hostRoom = new HostRoom({
        code: this.code,
        hostId: this.selfId,
        hostProfile: options.profile,
        maxPlayers: this.maxPlayers,
        access: options.access,
        roomName: options.roomName,
        password: options.password,
        now: this.now,
        resume: options.resume,
        send: (peerId, message) => this.transport.send(peerId, encodeMessage(message)),
        broadcast: (message) => this.transport.broadcast(encodeMessage(message)),
        closePeer: (peerId) => this.transport.closePeer(peerId),
        onClientState: (peerId, state) => this.events.onRemoteState?.(peerId, state),
        onChange: () => this.emitUpdate(),
        onEmote: (from, name, emote, at) => {
          // Eigene Gesten nicht als fremde Geste melden.
          if (from !== this.selfId) this.events.onEmote?.(from, name, emote, at);
        },
        onFx: (fx) => {
          if (fx.from !== this.selfId) this.events.onFx?.(fx);
        },
        onActivity: (activity) => {
          this.activity = activity;
          this.events.onActivity?.(activity);
          this.emitUpdate(true);
        },
      });
      if (options.resume?.started) this.phase = 'playing';
    } else {
      this.clientRoom = new ClientRoom({
        code: this.code,
        profile: options.profile,
        now: this.now,
        send: (message) => {
          const hostId = this.transport.hostId;
          if (hostId) this.transport.send(hostId, encodeMessage(message));
        },
        onRoom: () => this.emitUpdate(),
        onStarted: () => {
          if (this.phase === 'playing') return;
          this.phase = 'playing';
          this.events.onStarted?.();
          this.emitUpdate(true);
        },
        onRemoteState: (id, state) => this.events.onRemoteState?.(id, state),
        onEmote: (from, name, emote, at) => this.events.onEmote?.(from, name, emote, at),
        onFx: (fx) => this.events.onFx?.(fx),
        onActivity: (activity) => {
          this.activity = activity;
          this.events.onActivity?.(activity);
          this.emitUpdate(true);
        },
        onKicked: (reason) => this.finishClosed(reason, 'kicked'),
        onClosed: (reason, code) => this.finishClosed(reason, code),
      });
    }

    this.transport.setCallbacks({
      onError: (message, fatal) => {
        this.events.onError?.(message);
        if (fatal) this.finishClosed(message, 'error');
      },
      onPeerOpen: (peerId, metadata) => {
        if (this.hostRoom) {
          this.hostRoom.handlePeerOpen(peerId, metadata);
        } else {
          this.clientRoom?.markHostAlive();
        }
      },
      onPeerClose: (peerId) => {
        if (this.hostRoom) {
          this.hostRoom.handlePeerClose(peerId);
        } else {
          this.clientRoom?.handleHostConnectionClosed();
        }
      },
      onMessage: (peerId, data) => {
        if (this.closed) return;
        if (this.hostRoom) {
          this.hostRoom.handleMessage(peerId, data);
        } else if (peerId === this.transport.hostId) {
          // Nur Nachrichten des festen Hosts annehmen – fremde Peers werden ignoriert.
          this.clientRoom?.handleMessage(data);
        }
      },
    });
  }

  getSnapshot(): SessionSnapshot {
    const players = this.hostRoom ? this.hostRoom.getPlayers() : (this.clientRoom?.getPlayers() ?? []);
    return {
      role: this.role,
      code: this.code,
      selfId: this.selfId,
      phase: this.phase,
      players,
      latencyMs: this.clientRoom?.getLatencyMs() ?? null,
      maxPlayers: this.hostRoom ? this.maxPlayers : (this.clientRoom?.getMaxPlayers() ?? this.maxPlayers),
      access: this.hostRoom ? this.hostRoom.getAccess() : (this.clientRoom?.getAccess() ?? 'open'),
      chat: this.hostRoom ? this.hostRoom.getChat() : (this.clientRoom?.getChat() ?? []),
      activity: this.hostRoom ? this.hostRoom.getActivity() : this.activity,
      roomName: this.hostRoom ? this.hostRoom.getRoomName() : (this.clientRoom?.getRoomName() ?? ''),
    };
  }

  isHost(): boolean {
    return this.role === 'host';
  }

  isPlaying(): boolean {
    return this.phase === 'playing';
  }

  isClosed(): boolean {
    return this.closed;
  }

  /** Lobby: Name/Fahrzeug/Lack ändern. */
  setProfile(profile: DriverProfile): void {
    if (this.closed || this.phase !== 'lobby') return;
    if (this.hostRoom) {
      this.hostRoom.setHostProfile(profile);
    } else {
      this.clientRoom?.setProfile(profile);
      this.emitUpdate(true);
    }
  }

  /** Client: Bereit-Status umschalten. */
  setReady(ready: boolean): void {
    if (this.closed || this.phase !== 'lobby') return;
    if (this.clientRoom) {
      this.clientRoom.setReady(ready);
      this.emitUpdate(true);
    }
  }

  /** Nur Host: Spiel starten, wenn alle bereit sind. */
  start(): boolean {
    if (this.closed || this.phase !== 'lobby' || !this.hostRoom) return false;
    const ok = this.hostRoom.start(this.now());
    if (ok) {
      this.phase = 'playing';
      this.events.onStarted?.();
      this.emitUpdate(true);
    }
    return ok;
  }

  /** Nur Host: Spieler entfernen. */
  kick(peerId: string): boolean {
    if (this.closed || !this.hostRoom) return false;
    return this.hostRoom.kick(peerId);
  }

  /** Nur Host: „offen für alle“ oder „nur mit Code“ (in der Lobby). */
  setAccess(access: RoomAccess): boolean {
    if (this.closed || !this.hostRoom) return false;
    return this.hostRoom.setAccess(access);
  }

  /** Geste senden (Host verteilt sie an alle; Host selbst über HostRoom). */
  sendEmote(emote: EmoteId): boolean {
    if (this.closed) return false;
    if (this.hostRoom) {
      this.hostRoom.sendHostEmote(emote, this.now());
      return true;
    }
    return this.clientRoom?.sendEmote(emote) ?? false;
  }

  /** Darstellungs-Ereignis (Schuss/Explosion/Feuerwerk) senden. */
  sendFx(fx: FxEvent): boolean {
    if (this.closed) return false;
    if (this.hostRoom) {
      this.hostRoom.sendHostFx(fx, this.now());
      return true;
    }
    return this.clientRoom?.sendFx(fx) ?? false;
  }

  /** Nur Host: Rennen (auf Wunsch auf einer vorhandenen Strecke) oder Coop-Beutezug starten. */
  startActivity(kind: ActivityKind, trackId?: RaceTrackId): boolean {
    if (this.closed || !this.hostRoom) return false;
    return this.hostRoom.startActivity(kind, this.now(), trackId);
  }

  /** Aktiver Verbindungsweg (vom Transport, z. B. LAN/STUN/TURN). */
  getConnectionPathKind(): ConnectionPathKind {
    return this.transport.getConnectionPathKind?.() ?? 'unknown';
  }

  /** Nur Host: laufende Aktivität abbrechen. */
  cancelActivity(): boolean {
    if (this.closed || !this.hostRoom) return false;
    return this.hostRoom.cancelActivity(this.now());
  }

  /** Aktivität: beitreten (Client). Der Host ist beim Start schon dabei. */
  joinActivity(kind: ActivityKind): boolean {
    if (this.closed || !this.clientRoom) return false;
    return this.clientRoom.sendActivity('join', kind, 0, 0, 0);
  }

  /** Aktivität verlassen (Client). */
  leaveActivity(kind: ActivityKind): boolean {
    if (this.closed || !this.clientRoom) return false;
    return this.clientRoom.sendActivity('leave', kind, 0, 0, 0);
  }

  /** Nächstes Ziel melden (Ring beim Rennen, Paket beim Coop). */
  reportActivityProgress(kind: ActivityKind, index: number, x: number, z: number): boolean {
    if (this.closed) return false;
    if (this.hostRoom) return this.hostRoom.reportHostProgress(kind, index, x, z, this.now());
    return this.clientRoom?.sendActivity(kind === 'race' ? 'ring' : 'deliver', kind, index, x, z) ?? false;
  }

  /** Chat-Nachricht senden (Host verteilt sie an alle). */
  sendChat(text: string): boolean {
    if (this.closed) return false;
    const clean = sanitizeChatText(text);
    if (!clean) return false;
    if (this.hostRoom) return this.hostRoom.sendHostChat(clean, this.now());
    return this.clientRoom?.sendChat(clean) ?? false;
  }

  /** Eigenen Fahrzeugzustand setzen (jeden Frame aufrufbar). */
  setLocalState(state: DriverState): void {
    if (this.closed) return;
    if (this.hostRoom) {
      this.hostRoom.setHostState(state);
    } else {
      this.clientRoom?.setLocalState(state);
    }
  }

  /** Regelmäßig aufrufen (ca. alle 80 ms): Heartbeat, Timeouts, Zustandsversand, Schnappschüsse. */
  tick(now = this.now()): void {
    if (this.closed) return;
    if (this.hostRoom) {
      this.hostRoom.tick(now);
    } else {
      this.clientRoom?.tick(now);
    }
  }

  /** Verbindung sauber beenden. */
  leave(reason = 'Raum verlassen.'): void {
    if (this.closed) return;
    if (this.hostRoom) {
      const migrate = this.migrateOnLeave && this.hostRoom.getPlayers().length > 1;
      if (migrate) {
        // Öffentlicher Raum: nicht "closed" schicken, damit die anderen den Host-Wechsel starten.
        this.transport.close();
        this.finishClosed(reason, 'left');
        return;
      }
      this.hostRoom.close('Der Host hat den Raum geschlossen.');
      // Kurz warten, damit "closed" noch bei allen Clients ankommt.
      if (this.transport.closeGracefully) this.transport.closeGracefully(200);
      else this.transport.close();
    } else {
      this.clientRoom?.leave();
      this.transport.close();
    }
    this.finishClosed(reason, 'left');
  }

  private finishClosed(reason: string, code: ClosedCode): void {
    if (this.closed) return;
    this.closed = true;
    this.phase = 'closed';
    const safeReason = reason || 'Verbindung getrennt.';
    this.events.onClosed?.(safeReason, code);
    this.emitUpdate(true);
  }

  private emitUpdate(force = false): void {
    const snapshot = this.getSnapshot();
    const signature = JSON.stringify([
      snapshot.phase,
      snapshot.players,
      snapshot.latencyMs,
      snapshot.access,
      snapshot.maxPlayers,
      snapshot.chat,
      snapshot.activity,
    ]);
    if (!force && signature === this.lastSnapshotSignature) return;
    this.lastSnapshotSignature = signature;
    this.events.onUpdate?.(snapshot);
  }
}

/** Baut die kompakte Host-Begrüßung für PeerJS-Metadaten. */
export function helloForProfile(profile: DriverProfile) {
  return { v: PROTOCOL_VERSION, name: profile.name, model: profile.model, color: profile.color };
}

/** Prüft, ob eine Host-Nachricht ein Schnappschuss ist (für Tests/Debug). */
export function isSnapshotMessage(message: HostMessage): boolean {
  return message.t === 'snap';
}
