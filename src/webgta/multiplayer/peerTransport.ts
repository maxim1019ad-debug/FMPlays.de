import Peer from 'peerjs';
import type { DataConnection, PeerOptions } from 'peerjs';
import { encodeHello, type DriverProfile } from './protocol.ts';
import type { IceServerLike } from './turn.ts';
import type { MultiplayerTransport, TransportCallbacks, TransportRole } from './transport.ts';

/** Feste Peer-ID des Hosts pro Raumcode (PeerJS Cloud als Vermittler, kein Konto nötig). */
export const HOST_ID_PREFIX = 'fmp-webgta-v1-';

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
      return 'WebRTC-Verbindung fehlgeschlagen. Bitte Netzwerk prüfen.';
    default:
      return 'Verbindung fehlgeschlagen. Bitte nochmal versuchen.';
  }
}

function peerOptions(iceServers: readonly IceServerLike[]): PeerOptions {
  const options: PeerOptions = { debug: 0 };
  if (iceServers.length > 0) {
    options.config = { iceServers: iceServers as RTCIceServer[] };
  }
  return options;
}

class PeerTransport implements MultiplayerTransport {
  readonly role: TransportRole;
  readonly hostId: string | null;
  private local: string;
  private readonly peer: Peer;
  private readonly connections = new Map<string, DataConnection>();
  private callbacks: TransportCallbacks = {};
  private closed = false;
  private readonly closeTimers = new Set<ReturnType<typeof setTimeout>>();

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
  }

  emitError(message: string, fatal: boolean): void {
    if (this.closed) return;
    this.callbacks.onError?.(message, fatal);
  }

  attachConnection(connection: DataConnection): void {
    const peerId = connection.peer;
    this.connections.set(peerId, connection);
    const announceOpen = (): void => {
      if (this.closed) return;
      this.callbacks.onPeerOpen?.(peerId, connection.metadata);
    };
    connection.on('data', (data: unknown) => {
      if (this.closed) return;
      this.callbacks.onMessage?.(peerId, data);
    });
    connection.on('close', () => {
      if (this.connections.get(peerId) === connection) this.connections.delete(peerId);
      if (this.closed) return;
      this.callbacks.onPeerClose?.(peerId);
    });
    connection.on('error', () => {
      // Fehler auf einer einzelnen Datenverbindung schließt sie meist selbst.
      if (this.connections.get(peerId) === connection) this.connections.delete(peerId);
    });
    if (connection.open) {
      announceOpen();
    } else {
      connection.on('open', announceOpen);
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
      this.connections.delete(peerId);
      try {
        connection.close();
      } catch {
        // schon zu
      }
    }, 150);
    this.closeTimers.add(timer);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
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
    try {
      this.peer.destroy();
    } catch {
      // schon zerstört
    }
  }

  isClosed(): boolean {
    return this.closed;
  }
}

function waitForOpen(peer: Peer, timeoutMs = 12000): Promise<string> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('Der Vermittlungsserver antwortet nicht. Bitte Internet prüfen.'));
    }, timeoutMs);
    peer.on('open', (id: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(id);
    });
    peer.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(peerErrorMessage(error)));
    });
  });
}

/** Öffnet einen Host-Transport für den Raumcode (PeerJS-ID = fmp-webgta-v1-<code>). */
export async function openHostTransport(
  roomCode: string,
  iceServers: readonly IceServerLike[] = [],
): Promise<MultiplayerTransport> {
  const hostId = hostPeerIdForCode(roomCode);
  const peer = new Peer(hostId, peerOptions(iceServers));
  const transport = new PeerTransport('host', peer, hostId, null);
  peer.on('connection', (connection: DataConnection) => {
    transport.attachConnection(connection);
  });
  peer.on('error', (error) => {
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
  try {
    await waitForOpen(peer);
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
): Promise<MultiplayerTransport> {
  const hostId = hostPeerIdForCode(roomCode);
  const peer = new Peer(peerOptions(iceServers));
  let transport: PeerTransport | null = null;
  try {
    const localId = await waitForOpen(peer);
    transport = new PeerTransport('client', peer, localId, hostId);
    peer.on('connection', (connection: DataConnection) => {
      transport?.attachConnection(connection);
    });
    peer.on('error', (error) => {
      transport?.emitError(peerErrorMessage(error), true);
    });
    peer.on('disconnected', () => {
      if (!transport || transport.isClosed()) return;
      try {
        peer.reconnect();
      } catch {
        // ignorieren
      }
    });
    const readyTransport = transport;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Host nicht erreichbar. Prüfe den Code und das Netzwerk.'));
      }, 12000);
      const connection = peer.connect(hostId, { reliable: true, metadata: encodeHello(profile) });
      const onOpen = (): void => {
        clearTimeout(timer);
        readyTransport.attachConnection(connection);
        resolve();
      };
      if (connection.open) {
        onOpen();
        return;
      }
      connection.on('open', onOpen);
      connection.on('error', () => {
        clearTimeout(timer);
        reject(new Error('Verbindung zum Host fehlgeschlagen.'));
      });
      const onPeerError = (error: { type?: string }): void => {
        if (error.type === 'peer-unavailable') {
          clearTimeout(timer);
          reject(new Error('Raum nicht gefunden. Prüfe den Code.'));
        }
      };
      peer.on('error', onPeerError);
    });
    return transport;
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
