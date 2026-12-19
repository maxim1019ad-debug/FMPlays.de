/**
 * Abstrakte Transportschnittstelle für Web-GTA-Multiplayer.
 * Der PeerJS-Transport und ein Mock-Transport (Tests) implementieren sie.
 */

import type { ConnectionPathKind } from './turn.ts';

export type TransportRole = 'host' | 'client';

export interface TransportCallbacks {
  /** Eigene Signalisierung/Verbindung ist offen. */
  onOpen?(): void;
  /** Fehler beim Aufbau oder Betrieb. fatal = Verbindung ist nicht mehr nutzbar. */
  onError?(message: string, fatal: boolean): void;
  /** Host: neuer Peer hat eine Datenverbindung geöffnet (metadata = Hello). Client: Host-Verbindung offen. */
  onPeerOpen?(peerId: string, metadata: unknown): void;
  /** Datenverbindung zu einem Peer wurde geschlossen. */
  onPeerClose?(peerId: string): void;
  /** Rohdaten (JSON-String oder Objekt) von einem Peer empfangen. */
  onMessage?(peerId: string, data: unknown): void;
}

export interface MultiplayerTransport {
  readonly role: TransportRole;
  /** Eigene Peer-ID. */
  readonly localId: string;
  /** Client: Peer-ID des Hosts. Host: null. */
  readonly hostId: string | null;
  setCallbacks(callbacks: TransportCallbacks): void;
  send(peerId: string, data: unknown): void;
  broadcast(data: unknown): void;
  closePeer(peerId: string): void;
  /** Schließt die Verbindung erst nach kurzer Wartezeit (letzte Nachricht kann noch rausgehen). */
  closeGracefully?(delayMs?: number): void;
  /** Aktiver Verbindungsweg aus ICE-Kandidaten (LAN, STUN, TURN oder unbekannt). */
  getConnectionPathKind?(): ConnectionPathKind;
  close(): void;
}
