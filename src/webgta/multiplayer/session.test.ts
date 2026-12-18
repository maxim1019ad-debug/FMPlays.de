import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeHello, type DriverProfile, type DriverState, type PlayerInfo } from './protocol.ts';
import { MultiplayerSession, type SessionSnapshot } from './session.ts';
import type { MultiplayerTransport, TransportCallbacks, TransportRole } from './transport.ts';

/** In-Memory-Netzwerk für Tests: verbindet Mock-Transporte direkt miteinander. */
class MockNetwork {
  readonly peers = new Map<string, MockTransport>();

  add(transport: MockTransport): void {
    this.peers.set(transport.localId, transport);
  }

  remove(peerId: string): void {
    this.peers.delete(peerId);
  }

  send(from: string, to: string, data: unknown): void {
    const target = this.peers.get(to);
    if (!target || target.isClosed()) return;
    target.callbacks.onMessage?.(from, data);
  }

  connect(client: MockTransport, hostId: string, hello: unknown): void {
    const host = this.peers.get(hostId);
    if (!host) return;
    host.callbacks.onPeerOpen?.(client.localId, hello);
    client.callbacks.onPeerOpen?.(hostId, null);
  }
}

class MockTransport implements MultiplayerTransport {
  readonly role: TransportRole;
  readonly localId: string;
  readonly hostId: string | null;
  callbacks: TransportCallbacks = {};
  private closed = false;
  private readonly network: MockNetwork;

  constructor(network: MockNetwork, role: TransportRole, localId: string, hostId: string | null = null) {
    this.network = network;
    this.role = role;
    this.localId = localId;
    this.hostId = hostId;
    network.add(this);
  }

  setCallbacks(callbacks: TransportCallbacks): void {
    this.callbacks = callbacks;
  }

  isClosed(): boolean {
    return this.closed;
  }

  send(peerId: string, data: unknown): void {
    if (this.closed) return;
    this.network.send(this.localId, peerId, data);
  }

  broadcast(data: unknown): void {
    if (this.closed) return;
    for (const id of Array.from(this.network.peers.keys())) {
      if (id === this.localId) continue;
      this.network.send(this.localId, id, data);
    }
  }

  closePeer(peerId: string): void {
    const target = this.network.peers.get(peerId);
    if (target && !target.isClosed()) target.callbacks.onPeerClose?.(this.localId);
  }

  close(): void {
    this.closed = true;
    this.network.remove(this.localId);
  }
}

const HOST_PROFILE: DriverProfile = { name: 'Max', model: 'kestrel240', color: 0x2f6f7a };
const CLIENT_PROFILE: DriverProfile = { name: 'Ben', model: 'viperaRS', color: 0xc41f2b };
const CODE = 'K7M2QX';

function hostState(x: number): DriverState {
  return { x, z: 0, h: 0, s: 10, inCar: true, model: 'kestrel240', color: 0x2f6f7a };
}

function clientState(x: number): DriverState {
  return { x, z: 5, h: 1, s: 12, inCar: true, model: 'viperaRS', color: 0xc41f2b };
}

interface Rig {
  network: MockNetwork;
  clock: { now: number };
  host: MultiplayerSession;
  hostTransport: MockTransport;
  hostUpdates: SessionSnapshot[];
  hostRemotes: Array<{ id: string; state: DriverState }>;
  hostClosed: string[];
  clients: MockClient[];
}

interface MockClient {
  transport: MockTransport;
  session: MultiplayerSession;
  updates: SessionSnapshot[];
  remotes: Array<{ id: string; state: DriverState }>;
  closed: string[];
  kicked: string[];
  errors: string[];
  started: number;
}

function createRig(maxPlayers = 4): Rig {
  const network = new MockNetwork();
  const clock = { now: 1000 };
  const hostTransport = new MockTransport(network, 'host', 'host-peer');
  const hostUpdates: SessionSnapshot[] = [];
  const hostRemotes: Array<{ id: string; state: DriverState }> = [];
  const hostClosed: string[] = [];
  const host = new MultiplayerSession({
    code: CODE,
    profile: HOST_PROFILE,
    transport: hostTransport,
    maxPlayers,
    now: () => clock.now,
    events: {
      onUpdate: (snapshot) => hostUpdates.push(snapshot),
      onRemoteState: (id, state) => hostRemotes.push({ id, state }),
      onClosed: (reason) => hostClosed.push(reason),
    },
  });
  return { network, clock, host, hostTransport, hostUpdates, hostRemotes, hostClosed, clients: [] };
}

function addClient(rig: Rig, profile: DriverProfile = CLIENT_PROFILE): MockClient {
  const id = `client-${rig.clients.length + 1}`;
  const transport = new MockTransport(rig.network, 'client', id, 'host-peer');
  const updates: SessionSnapshot[] = [];
  const remotes: Array<{ id: string; state: DriverState }> = [];
  const closed: string[] = [];
  const kicked: string[] = [];
  const errors: string[] = [];
  const client: MockClient = {
    transport,
    session: null as unknown as MultiplayerSession,
    updates,
    remotes,
    closed,
    kicked,
    errors,
    started: 0,
  };
  const session = new MultiplayerSession({
    code: CODE,
    profile,
    transport,
    now: () => rig.clock.now,
    events: {
      onUpdate: (snapshot) => updates.push(snapshot),
      onStarted: () => {
        client.started += 1;
      },
      onRemoteState: (peerId, state) => remotes.push({ id: peerId, state }),
      onClosed: (reason) => {
        if (/entfernt|voll|läuft bereits|Ungültige/.test(reason)) kicked.push(reason);
        else closed.push(reason);
      },
      onError: (message) => errors.push(message),
    },
  });
  client.session = session;
  rig.clients.push(client);
  rig.network.connect(transport, 'host-peer', encodeHello(profile));
  return client;
}

test('Beitritt: Host und Client sehen sich in der Lobby, Standard = nicht bereit', () => {
  const rig = createRig();
  const client = addClient(rig);
  rig.host.tick();
  const hostSnap = rig.host.getSnapshot();
  const clientSnap = client.session.getSnapshot();
  assert.equal(hostSnap.phase, 'lobby');
  assert.equal(hostSnap.players.length, 2);
  assert.equal(hostSnap.players[0]!.name, 'Max');
  assert.equal(hostSnap.players[0]!.ready, true);
  assert.equal(hostSnap.players[1]!.name, 'Ben');
  assert.equal(hostSnap.players[1]!.model, 'viperaRS');
  assert.equal(hostSnap.players[1]!.ready, false);
  assert.equal(clientSnap.phase, 'lobby');
  assert.equal(clientSnap.selfId, 'client-1');
  assert.equal(clientSnap.players.length, 2);
});

test('Lobby: Profil ändern und Bereit umschalten, Start erst wenn alle bereit', () => {
  const rig = createRig();
  const client = addClient(rig);
  client.session.setProfile({ name: 'Benny', model: 'bronto440', color: 0xe0661a });
  assert.equal(rig.host.getSnapshot().players[1]!.name, 'Benny');
  assert.equal(rig.host.getSnapshot().players[1]!.model, 'bronto440');

  assert.equal(rig.host.start(), false, 'Client ist noch nicht bereit');
  assert.equal(rig.host.getSnapshot().phase, 'lobby');

  client.session.setReady(true);
  assert.equal(rig.host.getSnapshot().players[1]!.ready, true);
  assert.equal(rig.host.start(), true);
  assert.equal(rig.host.getSnapshot().phase, 'playing');
  assert.equal(client.session.getSnapshot().phase, 'playing');
  assert.equal(client.started, 1);
  assert.equal(rig.host.start(), false, 'zweiter Start wird ignoriert');
});

test('Spielstart: Host verteilt Schnappschüsse, Client sendet seinen Zustand', () => {
  const rig = createRig();
  const client = addClient(rig);
  client.session.setReady(true);
  assert.equal(rig.host.start(), true);

  rig.host.setLocalState(hostState(10));
  rig.host.tick();
  assert.equal(client.remotes.length, 1);
  assert.equal(client.remotes[0]!.id, 'host-peer');
  assert.equal(client.remotes[0]!.state.x, 10);
  assert.equal(client.remotes[0]!.state.model, 'kestrel240');

  client.session.setLocalState(clientState(42));
  client.session.tick();
  rig.host.tick();
  assert.equal(rig.hostRemotes.length, 1);
  assert.equal(rig.hostRemotes[0]!.id, 'client-1');
  assert.equal(rig.hostRemotes[0]!.state.x, 42);
  assert.equal(rig.hostRemotes[0]!.state.model, 'viperaRS');

  // Nächster Host-Schnappschuss enthält beide Spieler; Client sieht nur den Host.
  rig.clock.now += 100;
  rig.host.setLocalState(hostState(12));
  rig.host.tick();
  rig.host.tick();
  const hostEntries = client.remotes.filter((entry) => entry.id === 'host-peer');
  assert.ok(hostEntries.length >= 2);
  assert.equal(client.remotes.some((entry) => entry.id === 'client-1'), false, 'Client ignoriert eigenen Zustand');
  assert.equal(client.session.getSnapshot().selfId, 'client-1');
});

test('Raum voll: fünfter Spieler wird abgelehnt (max. 4 inkl. Host)', () => {
  const rig = createRig();
  addClient(rig, { name: 'C1', model: 'kestrel240', color: 0x2f6f7a });
  addClient(rig, { name: 'C2', model: 'kestrel240', color: 0x2f6f7a });
  addClient(rig, { name: 'C3', model: 'kestrel240', color: 0x2f6f7a });
  assert.equal(rig.host.getSnapshot().players.length, 4);
  const extra = addClient(rig, { name: 'C4', model: 'kestrel240', color: 0x2f6f7a });
  assert.equal(rig.host.getSnapshot().players.length, 4);
  assert.equal(extra.session.isClosed(), true);
  assert.equal(extra.kicked.length, 1);
  assert.match(extra.kicked[0]!, /voll/);
});

test('Nach Spielstart wird kein weiterer Spieler aufgenommen (harte Grenze 8)', () => {
  const rig = createRig(8);
  const client = addClient(rig);
  client.session.setReady(true);
  assert.equal(rig.host.start(), true);
  const late = addClient(rig, { name: 'Spät', model: 'kestrel240', color: 0x2f6f7a });
  assert.equal(late.kicked.length, 1);
  assert.match(late.kicked[0]!, /läuft bereits/);
  assert.equal(rig.host.getSnapshot().players.length, 2);
});

test('Host entfernt Spieler: Client bekommt Grund und Sitzung endet', () => {
  const rig = createRig();
  const a = addClient(rig);
  const b = addClient(rig, { name: 'Carla', model: 'cityCab90', color: 0xf2b705 });
  assert.equal(rig.host.getSnapshot().players.length, 3);
  assert.equal(rig.host.kick('client-1'), true);
  assert.equal(rig.host.getSnapshot().players.length, 2);
  assert.equal(a.session.isClosed(), true);
  assert.match(a.kicked[0]!, /entfernt/);
  assert.equal(b.session.isClosed(), false);
  assert.deepEqual(
    b.session.getSnapshot().players.map((p: PlayerInfo) => p.name),
    ['Max', 'Carla'],
  );
  assert.equal(rig.host.kick('host-peer'), false);
});

test('Timeout: Client ohne Lebenszeichen fliegt nach 7 s raus', () => {
  const rig = createRig();
  const client = addClient(rig);
  client.session.setReady(true);
  rig.host.start();
  rig.clock.now += 1000;
  client.session.tick(); // Ping hält die Verbindung am Leben
  rig.host.tick();
  assert.equal(rig.host.getSnapshot().players.length, 2);

  rig.clock.now += 8000; // Client sendet nichts mehr
  rig.host.tick();
  assert.equal(rig.host.getSnapshot().players.length, 1);
  assert.equal(client.session.isClosed(), true);
  assert.ok(client.closed.length + client.kicked.length >= 1);
});

test('Client erkennt toten Host nach 7 s ohne Antwort', () => {
  const rig = createRig();
  const client = addClient(rig);
  rig.clock.now += 8000;
  client.session.tick();
  assert.equal(client.session.isClosed(), true);
  assert.match(client.closed[0] ?? '', /Host verloren/);
});

test('Host schließt Raum: alle Clients erfahren den Grund', () => {
  const rig = createRig();
  const a = addClient(rig);
  const b = addClient(rig, { name: 'Carla', model: 'cityCab90', color: 0xf2b705 });
  rig.host.leave();
  assert.equal(rig.host.isClosed(), true);
  assert.equal(a.session.isClosed(), true);
  assert.equal(b.session.isClosed(), true);
  assert.match(a.closed[0] ?? '', /Host/);
  assert.match(b.closed[0] ?? '', /Host/);
});

test('Client verlässt freiwillig: Host entfernt ihn aus der Lobby', () => {
  const rig = createRig();
  const client = addClient(rig);
  assert.equal(rig.host.getSnapshot().players.length, 2);
  client.session.leave();
  assert.equal(client.session.isClosed(), true);
  assert.equal(rig.host.getSnapshot().players.length, 1);
  assert.equal(rig.hostClosed.length, 0);
});

test('Falsche Protokollversion im Hello wird abgelehnt', () => {
  const rig = createRig();
  const transport = new MockTransport(rig.network, 'client', 'bad-client', 'host-peer');
  const badSession = new MultiplayerSession({
    code: CODE,
    profile: CLIENT_PROFILE,
    transport,
    now: () => rig.clock.now,
  });
  rig.network.connect(transport, 'host-peer', { v: 99, name: 'Alt', model: 'kestrel240', color: 0 });
  assert.equal(rig.host.getSnapshot().players.length, 1);
  assert.equal(badSession.isClosed(), true);
});
