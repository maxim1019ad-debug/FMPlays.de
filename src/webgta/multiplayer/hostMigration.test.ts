import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeHello, type ClosedCode, type DriverProfile, type DriverState, type PlayerInfo } from './protocol.ts';
import {
  RECONNECT_DELAYS_MS,
  electNextHost,
  recoverStatusText,
  remainingPlayerIds,
  resumePlayersForHost,
  shouldAttemptHostRecovery,
  shouldTakeOverHost,
} from './hostMigration.ts';
import { MultiplayerSession } from './session.ts';
import type { MultiplayerTransport, TransportCallbacks, TransportRole } from './transport.ts';

const PLAYERS: PlayerInfo[] = [
  { id: 'host-peer', name: 'Max', model: 'kestrel240', color: 0x2f6f7a, ready: true },
  { id: 'client-b', name: 'Ben', model: 'viperaRS', color: 0xc41f2b, ready: true },
  { id: 'client-a', name: 'Carla', model: 'cityCab90', color: 0xf2b705, ready: true },
];

test('Host-Wahl: kleinste verbleibende Peer-ID übernimmt, alter Host zählt nicht', () => {
  assert.deepEqual(remainingPlayerIds(PLAYERS, 'host-peer'), ['client-a', 'client-b']);
  assert.equal(electNextHost(PLAYERS, 'host-peer'), 'client-a');
  assert.equal(shouldTakeOverHost('client-a', PLAYERS, 'host-peer'), true);
  assert.equal(shouldTakeOverHost('client-b', PLAYERS, 'host-peer'), false);
  assert.equal(shouldTakeOverHost('host-peer', PLAYERS, 'host-peer'), false);
  assert.equal(electNextHost([PLAYERS[0]!], 'host-peer'), null);
});

test('resumePlayersForHost: alter Host raus, neuer Host mit fester Peer-ID an erster Stelle', () => {
  const resumed = resumePlayersForHost(PLAYERS, 'host-peer', 'client-a', 'host-peer', {
    name: 'Carla',
    model: 'neonVan',
    color: 0xff3fa4,
  });
  assert.equal(resumed.length, 2);
  assert.equal(resumed[0]!.id, 'host-peer');
  assert.equal(resumed[0]!.name, 'Carla');
  assert.equal(resumed[0]!.model, 'neonVan');
  assert.equal(resumed[0]!.ready, true);
  assert.equal(resumed[1]!.id, 'client-b');
  assert.equal(resumed.some((player) => player.id === 'client-a'), false);
  assert.equal(resumed.some((player) => player.name === 'Max'), false);
});

test('Recovery nur bei Client + unerwartetem Host-Verlust + Mitspielern', () => {
  assert.equal(shouldAttemptHostRecovery('host-lost', 'client', 2), true);
  assert.equal(shouldAttemptHostRecovery('host-lost', 'host', 2), false);
  assert.equal(shouldAttemptHostRecovery('left', 'client', 2), false);
  assert.equal(shouldAttemptHostRecovery('kicked', 'client', 2), false);
  assert.equal(shouldAttemptHostRecovery('host-closed', 'client', 2), false);
  assert.equal(shouldAttemptHostRecovery('host-lost', 'client', 0), false);
  assert.ok(RECONNECT_DELAYS_MS.length >= 2);
  assert.match(recoverStatusText(true), /übernimmst/);
  assert.match(recoverStatusText(false), /gesucht/);
});

// --- Kleines In-Memory-Netzwerk für den Host-Wechsel-Test -------------------------

class Net {
  readonly peers = new Map<string, MockPeer>();

  add(peer: MockPeer): void {
    this.peers.set(peer.localId, peer);
  }

  remove(peerId: string): void {
    this.peers.delete(peerId);
  }

  /** Peer fällt unerwartet weg (Tab zu / Netzwerk weg): alle anderen bekommen "close". */
  destroy(peerId: string): void {
    const peer = this.peers.get(peerId);
    if (peer) peer.closed = true;
    this.peers.delete(peerId);
    for (const other of Array.from(this.peers.values())) {
      other.callbacks.onPeerClose?.(peerId);
    }
  }

  send(from: string, to: string, data: unknown): void {
    const target = this.peers.get(to);
    if (!target || target.closed) return;
    target.callbacks.onMessage?.(from, data);
  }

  connect(client: MockPeer, hello: unknown): void {
    const hostId = client.hostId;
    if (!hostId) return;
    const host = this.peers.get(hostId);
    if (!host) return;
    host.callbacks.onPeerOpen?.(client.localId, hello);
    client.callbacks.onPeerOpen?.(hostId, null);
  }
}

class MockPeer implements MultiplayerTransport {
  readonly role: TransportRole;
  readonly localId: string;
  readonly hostId: string | null;
  callbacks: TransportCallbacks = {};
  closed = false;
  private readonly net: Net;

  constructor(net: Net, role: TransportRole, localId: string, hostId: string | null = null) {
    this.net = net;
    this.role = role;
    this.localId = localId;
    this.hostId = hostId;
    net.add(this);
  }

  setCallbacks(callbacks: TransportCallbacks): void {
    this.callbacks = callbacks;
  }

  send(peerId: string, data: unknown): void {
    if (!this.closed) this.net.send(this.localId, peerId, data);
  }

  broadcast(data: unknown): void {
    if (this.closed) return;
    for (const id of Array.from(this.net.peers.keys())) {
      if (id !== this.localId) this.net.send(this.localId, id, data);
    }
  }

  closePeer(peerId: string): void {
    const target = this.net.peers.get(peerId);
    if (target && !target.closed) target.callbacks.onPeerClose?.(this.localId);
  }

  close(): void {
    this.closed = true;
    this.net.remove(this.localId);
  }
}

const PROFILE_A: DriverProfile = { name: 'Max', model: 'kestrel240', color: 0x2f6f7a };
const PROFILE_B: DriverProfile = { name: 'Ben', model: 'viperaRS', color: 0xc41f2b };
const PROFILE_C: DriverProfile = { name: 'Carla', model: 'cityCab90', color: 0xf2b705 };

function makeCar(x: number, model: DriverState['model'], color: number): DriverState {
  return { x, z: 0, h: 0, s: 0, inCar: true, model, color };
}

test('Host-Wechsel: nach Host-Verlust übernimmt Carla, Ben verbindet sich neu und das Spiel läuft weiter', () => {
  const net = new Net();
  let now = 1000;
  const clock = () => now;

  // Alte Runde: Host + Ben + Carla spielen.
  const oldHostTransport = new MockPeer(net, 'host', 'host-peer');
  const oldHost = new MultiplayerSession({
    code: 'K7M2QX',
    profile: PROFILE_A,
    transport: oldHostTransport,
    now: clock,
  });
  const benTransport = new MockPeer(net, 'client', 'client-b', 'host-peer');
  const benClosed: ClosedCode[] = [];
  const ben = new MultiplayerSession({
    code: 'K7M2QX',
    profile: PROFILE_B,
    transport: benTransport,
    now: clock,
    events: { onClosed: (_reason, code) => benClosed.push(code) },
  });
  net.connect(benTransport, encodeHello(PROFILE_B));
  const carlaTransport = new MockPeer(net, 'client', 'client-a', 'host-peer');
  const carlaClosed: ClosedCode[] = [];
  const carla = new MultiplayerSession({
    code: 'K7M2QX',
    profile: PROFILE_C,
    transport: carlaTransport,
    now: clock,
    events: { onClosed: (_reason, code) => carlaClosed.push(code) },
  });
  net.connect(carlaTransport, encodeHello(PROFILE_C));

  ben.setReady(true);
  carla.setReady(true);
  assert.equal(oldHost.start(), true);
  oldHost.setLocalState(makeCar(5, 'kestrel240', 0x2f6f7a));
  oldHost.tick();
  oldHost.tick();
  assert.equal(ben.getSnapshot().phase, 'playing');
  assert.equal(carla.getSnapshot().phase, 'playing');

  const lastPlayers = ben.getSnapshot().players;
  assert.equal(lastPlayers.length, 3);

  // Host fällt unerwartet weg (Tab zu / Netzwerk weg): Verbindung bricht ab.
  net.destroy('host-peer');
  assert.deepEqual(benClosed, ['host-lost']);
  assert.deepEqual(carlaClosed, ['host-lost']);
  assert.equal(ben.getSnapshot().phase, 'closed');
  assert.equal(oldHost.isClosed(), false, 'alter Host hat kein Aufräumen mehr geschafft');

  // Wahl: Carla ('client-a') übernimmt.
  assert.equal(electNextHost(lastPlayers, 'host-peer'), 'client-a');
  assert.equal(shouldTakeOverHost('client-a', lastPlayers, 'host-peer'), true);
  assert.equal(shouldTakeOverHost('client-b', lastPlayers, 'host-peer'), false);

  // Neue Host-Sitzung mit derselben festen Peer-ID und fortgeführten Spielern.
  const resumed = resumePlayersForHost(lastPlayers, 'host-peer', 'client-a', 'host-peer', PROFILE_C);
  const newHostTransport = new MockPeer(net, 'host', 'host-peer');
  const newHost = new MultiplayerSession({
    code: 'K7M2QX',
    profile: PROFILE_C,
    transport: newHostTransport,
    now: clock,
    resume: { players: resumed, started: true },
  });
  assert.equal(newHost.getSnapshot().phase, 'playing');
  assert.equal(newHost.getSnapshot().selfId, 'host-peer');
  assert.deepEqual(
    newHost.getSnapshot().players.map((player) => player.name),
    ['Carla', 'Ben'],
  );

  // Ben verbindet sich mit gleicher Peer-ID neu → wird als bestehender Spieler begrüßt.
  const benReconnect = new MockPeer(net, 'client', 'client-b', 'host-peer');
  const benRemote: DriverState[] = [];
  const ben2 = new MultiplayerSession({
    code: 'K7M2QX',
    profile: PROFILE_B,
    transport: benReconnect,
    now: clock,
    events: { onRemoteState: (_id, state) => benRemote.push(state) },
  });
  net.connect(benReconnect, encodeHello(PROFILE_B));
  assert.equal(ben2.getSnapshot().phase, 'playing');
  assert.equal(ben2.getSnapshot().selfId, 'client-b');
  assert.equal(ben2.getSnapshot().players.length, 2);
  assert.equal(ben2.getSnapshot().players.some((player) => player.name === 'Max'), false);

  // Neuer Host schickt Zustände, Ben sieht Carla, Carla sieht Ben.
  newHost.setLocalState(makeCar(77, 'cityCab90', 0xf2b705));
  newHost.tick();
  newHost.tick();
  assert.ok(benRemote.some((state) => state.x === 77));
  ben2.setLocalState(makeCar(88, 'viperaRS', 0xc41f2b));
  ben2.tick();
  newHost.tick();
  const seenByHost = newHost.getSnapshot();
  assert.equal(seenByHost.players.length, 2);
  // Alte Sitzung ist zu.
  assert.equal(carla.isClosed(), true);
  newHost.leave();
  assert.equal(ben2.isClosed(), true);
});
