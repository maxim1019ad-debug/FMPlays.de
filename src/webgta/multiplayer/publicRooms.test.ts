import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHAT_HISTORY_LIMIT,
  CHAT_MIN_INTERVAL_MS,
  PROTOCOL_VERSION,
  encodeHello,
  encodeMessage,
  parseClientMessage,
  parseHelloInfo,
  parseHostMessage,
  type DriverProfile,
  type PlayerInfo,
} from './protocol.ts';
import {
  PUBLIC_MAX_PLAYERS,
  PUBLIC_ROOMS,
  isPublicRoomCode,
  publicRoomByCode,
  publicRoomById,
  roomDisplayName,
} from './publicRooms.ts';
import { buildInviteUrl, readRoomCodeFromUrl } from './roomCode.ts';
import { MultiplayerSession, type SessionSnapshot } from './session.ts';
import type { MultiplayerTransport, TransportCallbacks, TransportRole } from './transport.ts';
import { electNextHost, resumePlayersForHost, shouldTakeOverHost } from './hostMigration.ts';

// ------------------------------------------------------------ Raumwahl / Codes

test('Öffentliche Server: drei feste Räume mit Namen und Codes PUBLIC-1 bis PUBLIC-3', () => {
  assert.equal(PUBLIC_ROOMS.length, 3);
  assert.deepEqual(
    PUBLIC_ROOMS.map((room) => [room.id, room.name, room.code]),
    [
      ['public-1', 'Public 1', 'PUBLIC-1'],
      ['public-2', 'Public 2', 'PUBLIC-2'],
      ['public-3', 'Public 3', 'PUBLIC-3'],
    ],
  );
  assert.equal(PUBLIC_ROOMS[0]!.title, 'Neon Bay Public 1');
  for (const room of PUBLIC_ROOMS) {
    assert.equal(room.maxPlayers, PUBLIC_MAX_PLAYERS);
    assert.equal(room.maxPlayers, 8);
    assert.equal(publicRoomById(room.id)?.code, room.code);
    assert.equal(publicRoomByCode(room.code)?.id, room.id);
    assert.equal(isPublicRoomCode(room.code), true);
  }
  assert.equal(publicRoomByCode(' public-2 ')?.id, 'public-2');
  assert.equal(publicRoomById('public-4'), null);
  assert.equal(publicRoomById('K7M2QX'), null);
  assert.equal(publicRoomByCode('PUBLIC-4'), null);
  assert.equal(publicRoomByCode('PUBLIC1'), null);
  assert.equal(isPublicRoomCode('K7M2QX'), false);
  assert.equal(roomDisplayName('PUBLIC-1'), 'Public 1');
  assert.equal(roomDisplayName('K7M2QX'), 'K7M2QX');
});

test('Einladungslink unterstützt feste öffentliche Codes, private Codes bleiben unverändert', () => {
  assert.equal(readRoomCodeFromUrl('https://fmplays.de/webgta?mp=PUBLIC-1'), 'PUBLIC-1');
  assert.equal(readRoomCodeFromUrl('/webgta?mp=public-3'), 'PUBLIC-3');
  assert.equal(readRoomCodeFromUrl('https://fmplays.de/webgta?mp=K7M2QX'), 'K7M2QX');
  assert.equal(readRoomCodeFromUrl('https://fmplays.de/webgta?mp=PUBLIC-9'), null);
  assert.equal(buildInviteUrl('https://fmplays.de/webgta', 'PUBLIC-2'), 'https://fmplays.de/webgta?mp=PUBLIC-2');
  assert.equal(buildInviteUrl('https://fmplays.de/webgta', 'k7m2qx'), 'https://fmplays.de/webgta?mp=K7M2QX');
});

// ------------------------------------------------------------ Protokoll

test('Protokoll: Zugriff, Kapazität, Info und Chat werden streng geparst', () => {
  const room = parseHostMessage(
    JSON.stringify({
      t: 'room',
      v: PROTOCOL_VERSION,
      players: [],
      started: false,
      access: 'code',
      maxPlayers: 8,
    }),
  );
  assert.ok(room && room.t === 'room');
  assert.equal(room.access, 'code');
  assert.equal(room.maxPlayers, 8);

  const legacy = parseHostMessage(JSON.stringify({ t: 'room', v: PROTOCOL_VERSION, players: [], started: false }));
  assert.ok(legacy && legacy.t === 'room');
  assert.equal(legacy.access, 'open');
  assert.equal(legacy.maxPlayers, 4);

  const info = parseHostMessage(JSON.stringify({ t: 'info', v: PROTOCOL_VERSION, players: 99, maxPlayers: 99, access: 'x' }));
  assert.ok(info && info.t === 'info');
  assert.equal(info.players, 8);
  assert.equal(info.maxPlayers, 8);
  assert.equal(info.access, 'open');
  assert.equal(parseHostMessage(JSON.stringify({ t: 'info', v: PROTOCOL_VERSION, players: 'viele' })), null);

  const chat = parseClientMessage(JSON.stringify({ t: 'chat', v: PROTOCOL_VERSION, text: '  Hallo\u0000   Welt  ' }));
  assert.deepEqual(chat, { t: 'chat', v: PROTOCOL_VERSION, text: 'Hallo Welt' });
  assert.equal(parseClientMessage(JSON.stringify({ t: 'chat', v: PROTOCOL_VERSION, text: '   ' })), null);
  assert.equal(parseClientMessage(JSON.stringify({ t: 'chat', v: PROTOCOL_VERSION, text: 'x'.repeat(200) }))?.t, 'chat');
  const long = parseClientMessage(JSON.stringify({ t: 'chat', v: PROTOCOL_VERSION, text: 'x'.repeat(200) }));
  assert.ok(long && long.t === 'chat');
  assert.equal(long.text.length, 80);

  assert.equal(parseHelloInfo(encodeHello({ name: 'Max', model: 'kestrel240', color: 0 }, 'public'))?.via, 'public');
  assert.equal(parseHelloInfo(encodeHello({ name: 'Max', model: 'kestrel240', color: 0 }))?.via, 'code');
  assert.equal(parseHelloInfo({ v: 99, name: 'Alt', via: 'probe' }), null);
});

// ------------------------------------------------------------ Mock-Netzwerk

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
  received: unknown[] = [];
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
const PUBLIC_CODE = 'PUBLIC-1';
const PUBLIC_MAX = 8;

interface PublicRig {
  network: MockNetwork;
  clock: { now: number };
  host: MultiplayerSession;
  hostTransport: MockTransport;
  hostUpdates: SessionSnapshot[];
  clients: MockClient[];
}

interface MockClient {
  transport: MockTransport;
  session: MultiplayerSession;
  updates: SessionSnapshot[];
  closed: string[];
  kicked: string[];
}

function createPublicRig(options: { access?: 'open' | 'code'; maxPlayers?: number } = {}): PublicRig {
  const network = new MockNetwork();
  const clock = { now: 1000 };
  const hostTransport = new MockTransport(network, 'host', 'host-peer');
  const hostUpdates: SessionSnapshot[] = [];
  const host = new MultiplayerSession({
    code: PUBLIC_CODE,
    profile: HOST_PROFILE,
    transport: hostTransport,
    maxPlayers: options.maxPlayers ?? PUBLIC_MAX,
    access: options.access ?? 'open',
    migrateOnLeave: true,
    now: () => clock.now,
    events: {
      onUpdate: (snapshot) => hostUpdates.push(snapshot),
    },
  });
  return { network, clock, host, hostTransport, hostUpdates, clients: [] };
}

function addPublicClient(
  rig: PublicRig,
  profile: DriverProfile,
  options: { via?: 'code' | 'public'; id?: string } = {},
): MockClient {
  const id = options.id ?? `client-${rig.clients.length + 1}`;
  const transport = new MockTransport(rig.network, 'client', id, 'host-peer');
  const updates: SessionSnapshot[] = [];
  const closed: string[] = [];
  const kicked: string[] = [];
  const client: MockClient = {
    transport,
    session: null as unknown as MultiplayerSession,
    updates,
    closed,
    kicked,
  };
  const session = new MultiplayerSession({
    code: PUBLIC_CODE,
    profile,
    transport,
    now: () => rig.clock.now,
    events: {
      onUpdate: (snapshot) => updates.push(snapshot),
      onClosed: (reason) => {
        if (/entfernt|voll|läuft bereits|Ungültige|nur mit Code/.test(reason)) kicked.push(reason);
        else closed.push(reason);
      },
    },
  });
  client.session = session;
  rig.clients.push(client);
  rig.network.connect(transport, 'host-peer', encodeHello(profile, options.via ?? 'public'));
  return client;
}

function clientProfile(n: number): DriverProfile {
  return { name: `Gast ${n}`, model: 'viperaRS', color: 0xc41f2b };
}

// ------------------------------------------------------------ Kapazität / Zugriff / Kick

test('Öffentlicher Raum: bis zu 8 Spieler, der neunte wird abgelehnt', () => {
  const rig = createPublicRig();
  for (let i = 1; i <= 7; i += 1) addPublicClient(rig, clientProfile(i));
  assert.equal(rig.host.getSnapshot().players.length, 8);
  assert.equal(rig.host.getSnapshot().maxPlayers, 8, 'Host-Snapshot kennt die Kapazität 8');
  assert.equal(rig.clients[0]!.session.getSnapshot().maxPlayers, 8, 'Client-Snapshot kennt die Kapazität 8');
  const extra = addPublicClient(rig, clientProfile(8));
  assert.equal(rig.host.getSnapshot().players.length, 8);
  assert.equal(extra.session.isClosed(), true);
  assert.equal(extra.kicked.length, 1);
  assert.match(extra.kicked[0]!, /voll/);
});

test('Öffentlicher Raum: Host stellt „nur mit Code“ ein – Liste wird abgelehnt, Code funktioniert', () => {
  const rig = createPublicRig();
  const a = addPublicClient(rig, clientProfile(1));
  assert.equal(a.session.getSnapshot().access, 'open');
  assert.equal(rig.host.setAccess('code'), true);
  assert.equal(rig.host.getSnapshot().access, 'code');
  assert.equal(a.session.getSnapshot().access, 'code', 'Client sieht den neuen Zugriff');

  const fromList = addPublicClient(rig, clientProfile(2), { via: 'public' });
  assert.equal(fromList.session.isClosed(), true);
  assert.match(fromList.kicked[0] ?? '', /nur mit Code/);
  assert.equal(rig.host.getSnapshot().players.length, 2);

  const viaCode = addPublicClient(rig, clientProfile(3), { via: 'code' });
  assert.equal(viaCode.session.isClosed(), false);
  assert.equal(rig.host.getSnapshot().players.length, 3);

  assert.equal(rig.host.setAccess('open'), true);
  const openAgain = addPublicClient(rig, clientProfile(4), { via: 'public' });
  assert.equal(openAgain.session.isClosed(), false);
  assert.equal(rig.host.getSnapshot().players.length, 4);
});

test('Öffentlicher Raum: Host kann Spieler kicken, andere bleiben', () => {
  const rig = createPublicRig();
  const a = addPublicClient(rig, clientProfile(1));
  const b = addPublicClient(rig, clientProfile(2));
  assert.equal(rig.host.getSnapshot().players.length, 3);
  rig.host.kick('client-1');
  assert.equal(a.session.isClosed(), true);
  assert.match(a.kicked[0] ?? '', /entfernt/);
  assert.equal(b.session.isClosed(), false);
  assert.deepEqual(
    rig.host.getSnapshot().players.map((p: PlayerInfo) => p.id),
    ['host-peer', 'client-2'],
  );
  assert.equal(b.session.getSnapshot().players.length, 2);
  assert.equal(rig.host.kick('host-peer'), false, 'Host kann sich nicht selbst kicken');
});

// ------------------------------------------------------------ Chat / Sicherheit

test('Chat im öffentlichen Raum: Host und Clients sehen Nachrichten, Spam wird begrenzt', () => {
  const rig = createPublicRig();
  const a = addPublicClient(rig, clientProfile(1));
  const b = addPublicClient(rig, clientProfile(2));

  assert.equal(rig.host.sendChat('Hallo'), true);
  assert.equal(a.session.getSnapshot().chat.length, 1);
  assert.equal(b.session.getSnapshot().chat[0]!.name, 'Max');
  assert.equal(b.session.getSnapshot().chat[0]!.text, 'Hallo');

  // Client schreibt: Steuerzeichen werden bereinigt, alle sehen es.
  assert.equal(a.session.sendChat('  Folge\tmir\u0000 '), true);
  const seenByB = b.session.getSnapshot().chat.at(-1);
  assert.deepEqual(seenByB && { from: seenByB.from, text: seenByB.text }, { from: 'client-1', text: 'Folge mir' });
  assert.equal(rig.host.getSnapshot().chat.at(-1)?.from, 'client-1');

  // Sofortige zweite Nachricht wird verworfen (Spam-Schutz), nach Ablauf geht sie durch.
  assert.equal(a.session.sendChat('Rennen?'), true);
  assert.equal(rig.host.getSnapshot().chat.length, 2);
  rig.clock.now += CHAT_MIN_INTERVAL_MS + 1;
  assert.equal(a.session.sendChat('Rennen?'), true);
  assert.equal(rig.host.getSnapshot().chat.length, 3);
  assert.equal(a.session.sendChat('   '), false, 'leere Nachrichten werden ignoriert');

  // Verlauf ist begrenzt.
  for (let i = 0; i < CHAT_HISTORY_LIMIT + 3; i += 1) {
    rig.clock.now += CHAT_MIN_INTERVAL_MS + 1;
    rig.host.sendChat(`Nachricht ${i}`);
  }
  assert.equal(rig.host.getSnapshot().chat.length, CHAT_HISTORY_LIMIT);
  assert.equal(rig.host.getSnapshot().chat.at(-1)?.text, `Nachricht ${CHAT_HISTORY_LIMIT + 2}`);
});

test('Sicherheit: kaputte/fremde Nachrichten werden ignoriert, Client übernimmt keinen fremden Code', () => {
  const rig = createPublicRig();
  const a = addPublicClient(rig, clientProfile(1));
  const before = JSON.stringify(a.session.getSnapshot());

  // Fremder Peer (nicht der Host) schickt gefälschte Raumdaten und Chat.
  const fake = encodeMessage({
    t: 'welcome',
    v: PROTOCOL_VERSION,
    you: 'boeser-peer',
    code: 'HACKED',
    players: [{ id: 'boeser-peer', name: 'Böse', model: 'kestrel240', color: 0, ready: true }],
    started: true,
    access: 'open',
    maxPlayers: 8,
  });
  a.transport.callbacks.onMessage?.('fremder-peer', fake);
  a.transport.callbacks.onMessage?.('fremder-peer', JSON.stringify({ t: 'chat', v: PROTOCOL_VERSION, from: 'x', name: 'Böse', text: 'Hallo', at: 1 }));
  assert.equal(JSON.stringify(a.session.getSnapshot()), before, 'Nachricht eines fremden Peers ändert nichts');

  // Kaputte Daten und falsche Version werden ignoriert.
  rig.hostTransport.callbacks.onMessage?.('client-1', '{kaputt');
  rig.hostTransport.callbacks.onMessage?.('client-1', JSON.stringify({ t: 'chat', v: 99, text: 'Alt' }));
  rig.hostTransport.callbacks.onMessage?.('client-1', JSON.stringify({ t: 'chat', v: PROTOCOL_VERSION, text: 42 }));
  rig.hostTransport.callbacks.onMessage?.('client-1', null);
  assert.equal(rig.host.getSnapshot().chat.length, 0);
  assert.equal(rig.host.getSnapshot().players.length, 2);

  // Der eigene Raumcode bleibt der Raumcode der Sitzung, nicht der aus welcome.code.
  assert.equal(a.session.getSnapshot().code, PUBLIC_CODE);
  assert.equal(a.session.getSnapshot().phase, 'lobby');
});

test('Serverliste: Probe fragt nur die Spielerzahl ab und wird nicht als Spieler aufgenommen', () => {
  const rig = createPublicRig();
  addPublicClient(rig, clientProfile(1));
  rig.clock.now += 100;
  rig.host.setAccess('code');

  const probe = new MockTransport(rig.network, 'client', 'probe-1', 'host-peer');
  const messages: unknown[] = [];
  let closeCalls = 0;
  // Direkt über die Host-Session: Peer öffnen mit Probe-Hello und Antwort mitschneiden.
  const callbacks = rig.hostTransport.callbacks;
  const originalClosePeer = rig.hostTransport.closePeer.bind(rig.hostTransport);
  rig.hostTransport.closePeer = (peerId: string): void => {
    if (peerId === 'probe-1') closeCalls += 1;
    originalClosePeer(peerId);
  };
  probe.callbacks.onMessage = (_from, data) => messages.push(parseHostMessage(data));
  callbacks.onPeerOpen?.('probe-1', encodeHello(HOST_PROFILE, 'probe'));

  assert.equal(rig.host.getSnapshot().players.length, 2, 'Probe zählt nicht als Spieler');
  const info = messages[0] as { t?: string; players?: number; maxPlayers?: number; access?: string } | undefined;
  assert.equal(info?.t, 'info');
  assert.equal(info?.players, 2);
  assert.equal(info?.maxPlayers, 8);
  assert.equal(info?.access, 'code');
  assert.equal(closeCalls, 1);
});

// ------------------------------------------------------------ Host-Wechsel

test('Öffentlicher Raum: Host-Wechsel nutzt die bestehende Wahl und behält Zugriff/Kapazität', () => {
  const rig = createPublicRig();
  const a = addPublicClient(rig, clientProfile(1));
  const b = addPublicClient(rig, clientProfile(2));
  assert.equal(rig.host.setAccess('code'), true);
  const players = rig.host.getSnapshot().players;
  assert.equal(players.length, 3);

  assert.equal(electNextHost(players, 'host-peer'), 'client-1');
  assert.equal(shouldTakeOverHost('client-1', players, 'host-peer'), true);
  assert.equal(shouldTakeOverHost('client-2', players, 'host-peer'), false);

  const resumed = resumePlayersForHost(players, 'host-peer', 'client-1', 'host-peer', clientProfile(1));
  const newHostTransport = new MockTransport(rig.network, 'host', 'host-peer');
  const newHost = new MultiplayerSession({
    code: PUBLIC_CODE,
    profile: clientProfile(1),
    transport: newHostTransport,
    maxPlayers: PUBLIC_MAX,
    migrateOnLeave: true,
    now: () => rig.clock.now,
    resume: { players: resumed, started: false, access: 'code' },
  });
  const snap = newHost.getSnapshot();
  assert.equal(snap.players.length, 2);
  assert.equal(snap.players[0]!.name, 'Gast 1');
  assert.equal(snap.access, 'code', 'Zugriff bleibt beim Host-Wechsel erhalten');
  assert.equal(snap.maxPlayers, 8);
  assert.equal(snap.players.some((p: PlayerInfo) => p.name === 'Max'), false);

  // Ohne „nur mit Code“-Schutz: offener Raum nimmt nach Wechsel wieder Normalnutzer auf.
  const viaList = addPublicClient(rig, clientProfile(3), { via: 'public' });
  assert.equal(viaList.session.isClosed(), true);
  assert.match(viaList.kicked[0] ?? '', /nur mit Code/);

  // Verlässt der öffentliche Host den Raum mit Mitspielern, wird kein „closed“ verschickt.
  const prevHostClosed = a.closed.length;
  const prevHostKicked = a.kicked.length;
  const prevSession = b.session.isClosed();
  newHost.leave();
  assert.equal(newHost.isClosed(), true);
  assert.equal(a.session.isClosed(), false, 'alte Test-Sitzung bleibt offen (kein closed an neue Clients)');
  assert.equal(a.closed.length, prevHostClosed);
  assert.equal(a.kicked.length, prevHostKicked);
  assert.equal(prevSession, false);
  void rig;
});

test('Privater Raum bleibt beim Verlassen des Hosts geschlossen (Standardverhalten)', () => {
  const network = new MockNetwork();
  const clock = { now: 1000 };
  const hostTransport = new MockTransport(network, 'host', 'host-peer');
  const host = new MultiplayerSession({
    code: 'K7M2QX',
    profile: HOST_PROFILE,
    transport: hostTransport,
    maxPlayers: 4,
    now: () => clock.now,
  });
  const clientTransport = new MockTransport(network, 'client', 'client-1', 'host-peer');
  const closedReasons: string[] = [];
  const client = new MultiplayerSession({
    code: 'K7M2QX',
    profile: clientProfile(1),
    transport: clientTransport,
    now: () => clock.now,
    events: { onClosed: (reason) => closedReasons.push(reason) },
  });
  network.connect(clientTransport, 'host-peer', encodeHello(clientProfile(1)));
  assert.equal(host.getSnapshot().players.length, 2);
  host.leave();
  assert.equal(client.isClosed(), true);
  assert.match(closedReasons[0] ?? '', /Host/);
});
