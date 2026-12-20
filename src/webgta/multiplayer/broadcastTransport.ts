/**
 * Lokaler Multiplayer-Weg über BroadcastChannel (gleicher Browser, zwei Tabs).
 * Kein Internet, kein Server, keine Schlüssel nötig – damit lässt sich der komplette
 * Raumablauf (Code, Lobby, Start, Chat, Aktivitäten) auf einem Rechner testen.
 * Host und Client implementieren dieselbe Transportschnittstelle wie PeerJS.
 */

import type { MultiplayerTransport, TransportCallbacks, TransportRole } from './transport.ts';
import type { ConnectionPathKind } from './turn.ts';

export const LOCAL_CHANNEL_PREFIX = 'webgta-room-';
export const LOCAL_HOST_ID_PREFIX = 'local-host-';

interface Envelope {
  kind: 'probe' | 'here' | 'open' | 'accept' | 'msg' | 'peer-close' | 'close-host' | 'close';
  from: string;
  to: string;
  metadata?: unknown;
  data?: unknown;
}

export function localChannelName(code: string): string {
  return `${LOCAL_CHANNEL_PREFIX}${code.toUpperCase()}`;
}

export function localHostId(code: string): string {
  return `${LOCAL_HOST_ID_PREFIX}${code.toUpperCase()}`;
}

export function isLocalPeerId(peerId: string): boolean {
  return peerId.startsWith('local-');
}

function createChannel(name: string): BroadcastChannel | null {
  try {
    if (typeof BroadcastChannel !== 'undefined') return new BroadcastChannel(name);
  } catch {
    // z. B. gesperrt
  }
  return null;
}

function post(channel: BroadcastChannel | null, envelope: Envelope): void {
  if (!channel) return;
  try {
    channel.postMessage(envelope);
  } catch {
    // Kanal schon geschlossen
  }
}

/** Host-Seite des lokalen Raums (lauscht auf dem Kanal des Raumcodes). */
export class LocalHostTransport implements MultiplayerTransport {
  readonly role: TransportRole = 'host';
  readonly localId: string;
  readonly hostId: string | null = null;
  private readonly channel: BroadcastChannel | null;
  private callbacks: TransportCallbacks = {};
  private closed = false;
  private readonly peers = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(code: string) {
    this.localId = localHostId(code);
    this.channel = createChannel(localChannelName(code));
    if (this.channel) {
      this.channel.onmessage = (event: MessageEvent<Envelope>) => this.handle(event.data);
    }
  }

  get available(): boolean {
    return this.channel !== null;
  }

  setCallbacks(callbacks: TransportCallbacks): void {
    this.callbacks = callbacks;
  }

  send(peerId: string, data: unknown): void {
    if (this.closed) return;
    post(this.channel, { kind: 'msg', from: this.localId, to: peerId, data });
  }

  broadcast(data: unknown): void {
    if (this.closed) return;
    post(this.channel, { kind: 'msg', from: this.localId, to: '*', data });
  }

  closePeer(peerId: string): void {
    this.peers.delete(peerId);
    post(this.channel, { kind: 'peer-close', from: this.localId, to: peerId });
  }

  closeGracefully(delayMs = 180): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.close(), delayMs);
  }

  getConnectionPathKind(): ConnectionPathKind {
    return 'lan';
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    post(this.channel, { kind: 'close-host', from: this.localId, to: '*' });
    try {
      this.channel?.close();
    } catch {
      // ignorieren
    }
  }

  private handle(envelope: Envelope | null | undefined): void {
    if (this.closed || !envelope || envelope.from === this.localId) return;
    if (envelope.to !== this.localId && envelope.to !== '*') return;
    if (envelope.kind === 'probe') {
      post(this.channel, { kind: 'here', from: this.localId, to: envelope.from });
      return;
    }
    if (envelope.kind === 'open') {
      this.peers.add(envelope.from);
      post(this.channel, { kind: 'accept', from: this.localId, to: envelope.from });
      this.callbacks.onPeerOpen?.(envelope.from, envelope.metadata);
      return;
    }
    if (envelope.kind === 'close') {
      if (this.peers.delete(envelope.from)) this.callbacks.onPeerClose?.(envelope.from);
      return;
    }
    if (envelope.kind === 'msg') {
      if (!this.peers.has(envelope.from) && envelope.data === undefined) return;
      this.callbacks.onMessage?.(envelope.from, envelope.data);
    }
  }
}

/** Client-Seite des lokalen Raums: verbindet sich mit dem Host-Tab per BroadcastChannel. */
export class LocalClientTransport implements MultiplayerTransport {
  readonly role: TransportRole = 'client';
  readonly localId: string;
  readonly hostId: string;
  private readonly channel: BroadcastChannel | null;
  private callbacks: TransportCallbacks = {};
  private openedNotified = false;
  private accepted = false;
  private closed = false;
  private readonly pending: Array<{ from: string; data: unknown }> = [];
  private acceptTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(code: string, _metadata?: unknown, localId?: string) {
    this.hostId = localHostId(code);
    this.localId = localId ?? `local-${Math.random().toString(36).slice(2, 10)}`;
    this.channel = createChannel(localChannelName(code));
    if (this.channel) {
      this.channel.onmessage = (event: MessageEvent<Envelope>) => this.handle(event.data);
    }
  }

  get available(): boolean {
    return this.channel !== null;
  }

  setCallbacks(callbacks: TransportCallbacks): void {
    this.callbacks = callbacks;
    if (this.accepted && !this.openedNotified && !this.closed) {
      this.openedNotified = true;
      this.callbacks.onPeerOpen?.(this.hostId, null);
    }
    while (this.pending.length > 0 && !this.closed) {
      const entry = this.pending.shift()!;
      this.callbacks.onMessage?.(entry.from, entry.data);
    }
  }

  /** Schickt die Beitritts-Anfrage und wartet auf die Antwort des Hosts. */
  open(metadata?: unknown, timeoutMs = 2000): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.channel) {
        reject(new Error('Lokaler Raum in diesem Browser nicht verfügbar.'));
        return;
      }
      this.acceptTimer = setTimeout(() => {
        if (!this.accepted) {
          reject(new Error('Kein lokaler Host für diesen Raumcode gefunden.'));
        }
      }, timeoutMs);
      // accept wird in handle() aufgelöst
      this.resolveAccept = () => {
        if (this.acceptTimer !== null) clearTimeout(this.acceptTimer);
        this.acceptTimer = null;
        resolve();
      };
      post(this.channel, { kind: 'open', from: this.localId, to: this.hostId, metadata });
    });
  }

  private resolveAccept: (() => void) | null = null;

  send(peerId: string, data: unknown): void {
    if (this.closed) return;
    post(this.channel, { kind: 'msg', from: this.localId, to: peerId, data });
  }

  broadcast(data: unknown): void {
    if (this.closed) return;
    post(this.channel, { kind: 'msg', from: this.localId, to: '*', data });
  }

  closePeer(): void {
    // Im lokalen Raum gibt es nur die eine Host-Verbindung.
  }

  getConnectionPathKind(): ConnectionPathKind {
    return 'lan';
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.acceptTimer !== null) {
      clearTimeout(this.acceptTimer);
      this.acceptTimer = null;
    }
    post(this.channel, { kind: 'close', from: this.localId, to: this.hostId });
    try {
      this.channel?.close();
    } catch {
      // ignorieren
    }
  }

  private handle(envelope: Envelope | null | undefined): void {
    if (this.closed || !envelope || envelope.from === this.localId) return;
    if (envelope.to !== this.localId && envelope.to !== '*') return;
    if (envelope.kind === 'accept' && envelope.from === this.hostId) {
      this.accepted = true;
      this.resolveAccept?.();
      this.resolveAccept = null;
      if (this.callbacks.onPeerOpen && !this.openedNotified) {
        this.openedNotified = true;
        this.callbacks.onPeerOpen(this.hostId, null);
      }
      return;
    }
    if ((envelope.kind === 'close-host' || envelope.kind === 'peer-close') && envelope.from === this.hostId) {
      this.callbacks.onPeerClose?.(this.hostId);
      return;
    }
    if (envelope.kind === 'msg') {
      if (!this.accepted) return;
      if (envelope.from !== this.hostId && envelope.to !== '*') return;
      if (!this.openedNotified && this.callbacks.onPeerOpen) {
        this.openedNotified = true;
        this.callbacks.onPeerOpen(this.hostId, null);
      }
      if (this.openedNotified) this.callbacks.onMessage?.(envelope.from, envelope.data);
      else this.pending.push({ from: envelope.from, data: envelope.data });
    }
  }
}

/** Prüft, ob im gleichen Browser ein Host-Tab für den Raumcode läuft. */
export function probeLocalHost(code: string, timeoutMs = 400): Promise<boolean> {
  return new Promise((resolve) => {
    const channel = createChannel(localChannelName(code));
    if (!channel) {
      resolve(false);
      return;
    }
    const probeId = `probe-${Math.random().toString(36).slice(2, 8)}`;
    let done = false;
    const finish = (found: boolean): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        channel.close();
      } catch {
        // ignorieren
      }
      resolve(found);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    channel.onmessage = (event: MessageEvent<Envelope>) => {
      const envelope = event.data;
      if (envelope && envelope.kind === 'here' && envelope.to === probeId) finish(true);
    };
    post(channel, { kind: 'probe', from: probeId, to: '*' });
  });
}

/**
 * Host-Transport, der PeerJS (Internet) UND BroadcastChannel (gleicher Browser) bedient.
 * So finden sich zwei Tabs auch dann, wenn WebRTC im Netz blockiert ist; entfernte
 * Spieler laufen weiter über PeerJS.
 */
export class CombinedHostTransport implements MultiplayerTransport {
  readonly role: TransportRole = 'host';
  readonly localId: string;
  readonly hostId: string | null = null;
  private readonly remote: MultiplayerTransport;
  private readonly local: LocalHostTransport;
  private readonly localPeers = new Set<string>();
  private callbacks: TransportCallbacks = {};
  private closed = false;

  constructor(remote: MultiplayerTransport, local: LocalHostTransport) {
    this.remote = remote;
    this.local = local;
    this.localId = remote.localId;
    this.local.setCallbacks({
      onPeerOpen: (peerId, metadata) => {
        if (this.closed) return;
        this.localPeers.add(peerId);
        this.callbacks.onPeerOpen?.(peerId, metadata);
      },
      onMessage: (peerId, data) => {
        if (this.closed) return;
        this.callbacks.onMessage?.(peerId, data);
      },
      onPeerClose: (peerId) => {
        if (this.closed) return;
        this.localPeers.delete(peerId);
        this.callbacks.onPeerClose?.(peerId);
      },
    });
    this.remote.setCallbacks({
      onError: (message, fatal) => {
        if (!this.closed) this.callbacks.onError?.(message, fatal);
      },
      onPeerOpen: (peerId, metadata) => {
        if (!this.closed) this.callbacks.onPeerOpen?.(peerId, metadata);
      },
      onPeerClose: (peerId) => {
        if (!this.closed) this.callbacks.onPeerClose?.(peerId);
      },
      onMessage: (peerId, data) => {
        if (!this.closed) this.callbacks.onMessage?.(peerId, data);
      },
    });
  }

  setCallbacks(callbacks: TransportCallbacks): void {
    this.callbacks = callbacks;
  }

  send(peerId: string, data: unknown): void {
    if (this.closed) return;
    if (this.localPeers.has(peerId)) this.local.send(peerId, data);
    else this.remote.send(peerId, data);
  }

  broadcast(data: unknown): void {
    if (this.closed) return;
    this.local.broadcast(data);
    this.remote.broadcast(data);
  }

  closePeer(peerId: string): void {
    if (this.localPeers.has(peerId)) {
      this.localPeers.delete(peerId);
      this.local.closePeer(peerId);
    } else {
      this.remote.closePeer(peerId);
    }
  }

  closeGracefully(delayMs = 180): void {
    this.remote.closeGracefully?.(delayMs);
    this.local.closeGracefully(delayMs);
  }

  getConnectionPathKind(): ConnectionPathKind {
    return this.remote.getConnectionPathKind?.() ?? 'lan';
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.local.close();
    this.remote.close();
  }
}
