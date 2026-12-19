import Peer from 'peerjs';
import type { DataConnection, PeerOptions } from 'peerjs';
import {
  encodeHello,
  parseHostMessage,
  sanitizeProfile,
  type DriverProfile,
  type JoinVia,
} from './protocol.ts';
import type { PublicRoomInfo } from './publicRooms.ts';
import {
  buildIceServers,
  combineConnectionPaths,
  connectionPathFromCandidates,
  type ConnectionPathKind,
  type IceServerLike,
} from './turn.ts';
import type { MultiplayerTransport, TransportCallbacks, TransportRole } from './transport.ts';

/** Feste Peer-ID des Hosts pro Raumcode (PeerJS Cloud als Vermittler, kein Konto nötig). */
export const HOST_ID_PREFIX = 'fmp-webgta-v1-';
/** Wie lange auf den PeerJS-Vermittlungsserver gewartet wird. */
export const PEER_CONNECT_TIMEOUT_MS = 10000;
/** Wie lange ein Client auf den Host wartet (Verbindungsaufbau). */
export const HOST_CONNECT_TIMEOUT_MS = 10000;
/** Zusatz-Hinweis bei Verbindungsfehlern (Mobilfunk/NAT ohne Relay). */
export const MOBILE_HINT = 'Verbindung über Mobilfunk fehlgeschlagen, bitte WLAN probieren.';
/** localStorage-Schlüssel: erzwingt ICE-Relay (nur für Diagnose/Tests). */
export const MP_FORCE_RELAY_KEY = 'webgta-mp-force-relay';

export function hostPeerIdForCode(code: string): string {
  return `${HOST_ID_PREFIX}${code.toLowerCase()}`;
}

export function peerErrorMessage(error: { type?: string }): string {
  switch (error.type) {
    case 'unavailable-id':
      return 'Dieser Raumcode ist gerade belegt. Bitte nochmal erstellen.';
    case 'peer-unavailable':
      return 'Raum nicht gefunden. Prüfe den Code.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
      return 'Keine Verbindung zum Vermittlungsserver. Bitte Internet prüfen.';
    case 'browser-incompatible':
      return 'Dieser Browser unterstützt kein WebRTC. Bitte Chrome oder Firefox nutzen.';
    case 'webrtc':
      return `Direkte Verbindung fehlgeschlagen. ${MOBILE_HINT}`;
    case 'invalid-id':
    case 'invalid-version':
      return 'Verbindung abgelehnt. Bitte Seite neu laden.';
    default:
      return `Verbindung fehlgeschlagen. ${MOBILE_HINT} Bitte nochmal versuchen.`;
  }
}

/** Fehler der reinen Signalisierung: bestehende Direktverbindungen laufen weiter. */
export function isSignalingError(type: string | undefined): boolean {
  return type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed';
}

/** true, wenn per ?iceRelay=1 oder localStorage ICE-Relay erzwungen wird. */
export function isForceRelayEnabled(): boolean {
  try {
    if (typeof location !== 'undefined' && /[?&]iceRelay=1(?:&|$)/.test(location.search)) return true;
    if (typeof localStorage !== 'undefined' && localStorage.getItem(MP_FORCE_RELAY_KEY) === '1') return true;
  } catch {
    // Zugriff gesperrt – normal fortfahren
  }
  return false;
}

/**
 * PeerJS-Optionen mit vollständiger ICE-Liste (Server → feste TURN → STUN).
 * Auch bei leerer Eingabe werden die festen TURN- und STUN-Server gesetzt.
 */
export function buildPeerOptions(
  iceServers: readonly IceServerLike[],
  forceRelay = isForceRelayEnabled(),
): PeerOptions {
  const merged = buildIceServers(iceServers);
  const config: RTCConfiguration = { iceServers: merged as RTCIceServer[] };
  if (forceRelay) config.iceTransportPolicy = 'relay';
  const options: PeerOptions = { debug: 0, config };
  const urls = merged.map((server) => (typeof server.urls === 'string' ? server.urls : server.urls.join(', ')));
  if (typeof console !== 'undefined') {
    console.info(`[WebGTA][MP] ICE-Server (${merged.length})${forceRelay ? ' · relay erzwungen' : ''}: ${urls.join(', ')}`);
  }
  if (typeof globalThis !== 'undefined') {
    (globalThis as { __WEBGTA_MP_ICE__?: unknown }).__WEBGTA_MP_ICE__ = {
      iceServers: merged.map((server) => ({ ...server })),
      iceTransportPolicy: config.iceTransportPolicy ?? 'all',
    };
  }
  return options;
}

function peerOptions(iceServers: readonly IceServerLike[]): PeerOptions {
  return buildPeerOptions(iceServers);
}

class PeerTransport implements MultiplayerTransport {
  readonly role: TransportRole;
  readonly hostId: string | null;
  private local: string;
  private readonly peer: Peer;
  private readonly connections = new Map<string, DataConnection>();
  private callbacks: TransportCallbacks | null = null;
  private closed = false;
  private readonly closeTimers = new Set<ReturnType<typeof setTimeout>>();
  // Puffer: Nachrichten/Öffnungen, die eintreffen, bevor die Sitzung Callbacks gesetzt hat.
  // Ohne Puffer gehen z. B. "welcome" oder "kicked" direkt nach dem Verbindungsaufbau verloren.
  private pendingOpens: Array<{ peerId: string; metadata: unknown }> = [];
  private pendingMessages: Array<{ peerId: string; data: unknown }> = [];
  private pendingCloses: string[] = [];
  private readonly notifiedClose = new Set<string>();
  private readonly pathKinds = new Map<string, ConnectionPathKind>();
  private pathTimer: ReturnType<typeof setInterval> | null = null;

  constructor(role: TransportRole, peer: Peer, localId: string, hostId: string | null) {
    this.role = role;
    this.peer = peer;
    this.local = localId;
    this.hostId = hostId;
  }

  get localId(): string {
    return this.local;
  }

  setLocalId(id: string): void {
    this.local = id;
  }

  setCallbacks(callbacks: TransportCallbacks): void {
    this.callbacks = callbacks;
    const opens = this.pendingOpens.splice(0);
    const messages = this.pendingMessages.splice(0);
    const closes = this.pendingCloses.splice(0);
    for (const open of opens) callbacks.onPeerOpen?.(open.peerId, open.metadata);
    for (const message of messages) callbacks.onMessage?.(message.peerId, message.data);
    for (const peerId of closes) callbacks.onPeerClose?.(peerId);
  }

  emitError(message: string, fatal: boolean): void {
    if (this.closed) return;
    this.callbacks?.onError?.(message, fatal);
  }

  attachConnection(connection: DataConnection): void {
    const peerId = connection.peer;
    const existing = this.connections.get(peerId);
    if (existing && existing !== connection) {
      // Doppelverbindung zum selben Peer: alte schließen, neue gilt.
      try {
        existing.close();
      } catch {
        // schon zu
      }
    }
    this.connections.set(peerId, connection);
    this.notifiedClose.delete(peerId);
    this.ensurePathPolling();

    let opened = false;
    const announceOpen = (): void => {
      if (this.closed || opened) return;
      opened = true;
      if (this.callbacks) this.callbacks.onPeerOpen?.(peerId, connection.metadata);
      else this.pendingOpens.push({ peerId, metadata: connection.metadata });
    };
    const announceClose = (): void => {
      if (this.connections.get(peerId) === connection) this.connections.delete(peerId);
      if (this.closed || !opened || this.notifiedClose.has(peerId)) return;
      this.notifiedClose.add(peerId);
      if (this.callbacks) this.callbacks.onPeerClose?.(peerId);
      else this.pendingCloses.push(peerId);
    };

    connection.on('data', (data: unknown) => {
      if (this.closed) return;
      if (this.callbacks) this.callbacks.onMessage?.(peerId, data);
      else this.pendingMessages.push({ peerId, data });
    });
    connection.on('close', announceClose);
    connection.on('error', () => {
      // Fehler auf einer einzelnen Datenverbindung: Peer gilt als weg, nicht als Geist behalten.
      announceClose();
    });
    connection.on('open', announceOpen);
    if (connection.open) {
      announceOpen();
    }
  }

  send(peerId: string, data: unknown): void {
    if (this.closed) return;
    const connection = this.connections.get(peerId);
    if (!connection) return;
    try {
      if (connection.open) connection.send(data);
    } catch {
      // Kanal gerade geschlossen – Heartbeat/Timeout räumt den Peer auf.
    }
  }

  broadcast(data: unknown): void {
    if (this.closed) return;
    for (const connection of this.connections.values()) {
      try {
        if (connection.open) connection.send(data);
      } catch {
        // siehe send()
      }
    }
  }

  closePeer(peerId: string): void {
    const connection = this.connections.get(peerId);
    if (!connection) return;
    // Kurz warten, damit eine letzte Nachricht (z. B. "kicked") noch rausgeht.
    const timer = setTimeout(() => {
      this.closeTimers.delete(timer);
      if (this.connections.get(peerId) === connection) this.connections.delete(peerId);
      try {
        connection.close();
      } catch {
        // schon zu
      }
    }, 150);
    this.closeTimers.add(timer);
  }

  /** Lässt bereits gesendete Nachrichten noch raus und schließt dann. */
  closeGracefully(delayMs = 180): void {
    if (this.closed) return;
    const timer = setTimeout(() => {
      this.closeTimers.delete(timer);
      this.close();
    }, delayMs);
    this.closeTimers.add(timer);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.pathTimer !== null) {
      clearInterval(this.pathTimer);
      this.pathTimer = null;
    }
    this.pathKinds.clear();
    for (const timer of this.closeTimers) clearTimeout(timer);
    this.closeTimers.clear();
    for (const connection of this.connections.values()) {
      try {
        connection.close();
      } catch {
        // schon zu
      }
    }
    this.connections.clear();
    this.pendingOpens = [];
    this.pendingMessages = [];
    this.pendingCloses = [];
    try {
      this.peer.destroy();
    } catch {
      // schon zerstört
    }
  }

  isClosed(): boolean {
    return this.closed;
  }

  getConnectionPathKind(): ConnectionPathKind {
    return combineConnectionPaths(Array.from(this.pathKinds.values()));
  }

  private ensurePathPolling(): void {
    if (this.pathTimer !== null || this.closed) return;
    void this.pollPaths();
    this.pathTimer = setInterval(() => {
      void this.pollPaths();
    }, 1500);
  }

  /** Liest die aktiven ICE-Kandidatenpaare (host = LAN, srflx = STUN, relay = TURN). */
  private async pollPaths(): Promise<void> {
    if (this.closed) return;
    for (const [peerId, connection] of this.connections) {
      const pc = (connection as unknown as { peerConnection?: RTCPeerConnection }).peerConnection;
      if (!pc || typeof pc.getStats !== 'function') continue;
      try {
        const stats = await pc.getStats();
        const reports = new Map<string, Record<string, unknown>>();
        const pairs: Record<string, unknown>[] = [];
        stats.forEach((report: Record<string, unknown>) => {
          const id = typeof report.id === 'string' ? report.id : '';
          if (id) reports.set(id, report);
          if (report.type !== 'candidate-pair') return;
          const succeeded = report.state === 'succeeded' || report.state === 'in-progress';
          if (succeeded) pairs.push(report);
        });
        const chosen = pairs.find((p) => p.nominated === true || p.selected === true) ?? pairs[0];
        if (!chosen) continue;
        const local = reports.get(String(chosen.localCandidateId ?? ''));
        const remote = reports.get(String(chosen.remoteCandidateId ?? ''));
        const localType = typeof local?.candidateType === 'string' ? local.candidateType : null;
        const remoteType = typeof remote?.candidateType === 'string' ? remote.candidateType : null;
        const kind = connectionPathFromCandidates(localType, remoteType);
        if (kind !== 'unknown') this.pathKinds.set(peerId, kind);
      } catch {
        // Stats nicht verfügbar → unbekannter Weg
      }
    }
  }
}

function waitForOpen(peer: Peer, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = (): void => {
      peer.off('open', onOpen);
      peer.off('error', onError);
    };
    const finish = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      fn();
    };
    const timer = setTimeout(() => {
      finish(() => reject(new Error('Der Vermittlungsserver antwortet nicht. Bitte Internet prüfen.')));
    }, timeoutMs);
    const onOpen = (id: string): void => {
      finish(() => resolve(id));
    };
    const onError = (error: { type?: string }): void => {
      finish(() => reject(new Error(peerErrorMessage(error))));
    };
    peer.on('open', onOpen);
    peer.on('error', onError);
  });
}

function waitForConnectionOpen(
  connection: DataConnection,
  peer: Peer,
  timeoutMs: number,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = (): void => {
      connection.off('open', onOpen);
      connection.off('error', onError);
      peer.off('error', onPeerError);
    };
    const finish = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      fn();
    };
    const timer = setTimeout(() => {
      finish(() => reject(new Error(`Verbindung zum Host fehlgeschlagen. Prüfe den Code und das Netzwerk. ${MOBILE_HINT}`)));
    }, timeoutMs);
    const onOpen = (): void => {
      finish(() => resolve());
    };
    const onError = (error: { type?: string }): void => {
      finish(() => reject(new Error(peerErrorMessage(error))));
    };
    const onPeerError = (error: { type?: string }): void => {
      // Während des Verbindungsaufbaus ist jeder Peer-Fehler ein Abbruchgrund.
      finish(() => reject(new Error(peerErrorMessage(error))));
    };
    if (connection.open) {
      finish(() => resolve());
      return;
    }
    connection.on('open', onOpen);
    connection.on('error', onError);
    peer.on('error', onPeerError);
  });
}

function attachPeerErrorHandling(peer: Peer, transport: PeerTransport): void {
  peer.on('error', (error: { type?: string }) => {
    if (transport.isClosed()) return;
    if (isSignalingError(error.type)) {
      // Signalisierung weg: direkte Datenverbindungen laufen weiter, nur neu verbinden.
      transport.emitError('Vermittlungsserver kurz nicht erreichbar. Verbindung läuft weiter.', false);
      try {
        peer.reconnect();
      } catch {
        // ignorieren
      }
      return;
    }
    transport.emitError(peerErrorMessage(error), true);
  });
  peer.on('disconnected', () => {
    if (transport.isClosed()) return;
    try {
      peer.reconnect();
    } catch {
      // Signalisierung kurz weg – Datenverbindungen laufen weiter.
    }
  });
}

export interface OpenTransportOptions {
  timeoutMs?: number;
  /** Feste eigene Peer-ID (für sauberes Wiederverbinden unter gleicher Spieler-ID). */
  localId?: string;
  /** Wie der Raum betreten wird (Code, öffentliche Liste oder Kurzabfrage). */
  via?: JoinVia;
  /** Optionales Raum-Passwort (geschützter privater Raum). */
  password?: string;
}

/**
 * Kurze Abfrage der Spielerzahl eines festen öffentlichen Raums (ohne beizutreten).
 * Der Host antwortet mit "info" und schließt die Verbindung; kein Host → null.
 */
export function probePublicRoom(code: string, timeoutMs = 3500): Promise<PublicRoomInfo | null> {
  const hostId = hostPeerIdForCode(code);
  let peer: Peer;
  try {
    peer = new Peer(peerOptions([]));
  } catch {
    return Promise.resolve(null);
  }
  return new Promise<PublicRoomInfo | null>((resolve) => {
    let settled = false;
    let probeSentAt = 0;
    const finish = (value: PublicRoomInfo | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        peer.destroy();
      } catch {
        // schon zu
      }
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    peer.on('error', () => finish(null));
    peer.on('open', () => {
      if (settled) return;
      try {
        probeSentAt = Date.now();
        const connection = peer.connect(hostId, {
          metadata: encodeHello(sanitizeProfile({}), 'probe'),
          reliable: true,
        });
        connection.on('data', (data: unknown) => {
          const message = parseHostMessage(data);
          if (message?.t === 'info') {
            const pingMs = probeSentAt > 0 ? Math.max(0, Math.round(Date.now() - probeSentAt)) : null;
            finish({ players: message.players, maxPlayers: message.maxPlayers, access: message.access, pingMs });
          }
        });
        connection.on('error', () => finish(null));
        connection.on('close', () => finish(null));
      } catch {
        finish(null);
      }
    });
  });
}

/** Öffnet einen Host-Transport für den Raumcode (PeerJS-ID = fmp-webgta-v1-<code>). */
export async function openHostTransport(
  roomCode: string,
  iceServers: readonly IceServerLike[] = [],
  options: OpenTransportOptions = {},
): Promise<MultiplayerTransport> {
  const hostId = hostPeerIdForCode(roomCode);
  const peer = new Peer(hostId, peerOptions(iceServers));
  const transport = new PeerTransport('host', peer, hostId, null);
  peer.on('connection', (connection: DataConnection) => {
    transport.attachConnection(connection);
  });
  attachPeerErrorHandling(peer, transport);
  try {
    await waitForOpen(peer, options.timeoutMs ?? PEER_CONNECT_TIMEOUT_MS);
  } catch (error) {
    transport.close();
    throw new Error(error instanceof Error ? error.message : 'Verbindung fehlgeschlagen.');
  }
  return transport;
}

/** Öffnet eine Client-Verbindung zum Host des Raumcodes. */
export async function openClientTransport(
  roomCode: string,
  profile: DriverProfile,
  iceServers: readonly IceServerLike[] = [],
  options: OpenTransportOptions = {},
): Promise<MultiplayerTransport> {
  const hostId = hostPeerIdForCode(roomCode);
  const peer = options.localId
    ? new Peer(options.localId, peerOptions(iceServers))
    : new Peer(peerOptions(iceServers));
  let transport: PeerTransport | null = null;
  const timeoutMs = options.timeoutMs ?? HOST_CONNECT_TIMEOUT_MS;
  try {
    const localId = await waitForOpen(peer, timeoutMs);
    const readyTransport = new PeerTransport('client', peer, localId, hostId);
    transport = readyTransport;
    peer.on('connection', (connection: DataConnection) => {
      readyTransport.attachConnection(connection);
    });
    attachPeerErrorHandling(peer, readyTransport);
    // Listener sofort anhängen (nicht erst bei "open"), damit "welcome"/"kicked" nicht verloren gehen.
    const connection = peer.connect(hostId, {
      metadata: encodeHello(profile, options.via ?? 'code', options.password),
    });
    readyTransport.attachConnection(connection);
    await waitForConnectionOpen(connection, peer, timeoutMs);
    return readyTransport;
  } catch (error) {
    transport?.close();
    try {
      peer.destroy();
    } catch {
      // ignorieren
    }
    throw new Error(error instanceof Error ? error.message : 'Verbindung fehlgeschlagen.');
  }
}
