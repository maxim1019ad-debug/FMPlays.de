import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COOP_PACKAGES,
  COOP_TEAM_POINTS_PER_PACKAGE,
  RACE_TEAM_POINTS_BY_PLACE,
  activityRewardFor,
  activityStatusText,
  activityTargets,
  createActivity,
  joinActivity,
  recordProgress,
  tickActivity,
  totalProgress,
} from './activities.ts';
import { QUICK_CHAT_MESSAGES, QUICK_EMOTE_IDS, filterMutedChat, isQuickEmote } from './chat.ts';
import { PlayerModeration, MODERATION_STORAGE_KEY, playerPingText, type ModerationStorage } from './playerList.ts';
import {
  EMOTE_LABELS,
  encodeHello,
  sanitizePassword,
  sanitizeRoomName,
  type DriverProfile,
  type PlayerInfo,
} from './protocol.ts';
import { PUBLIC_ROOMS, describePublicRoomRow } from './publicRooms.ts';
import { MultiplayerSession, type SessionSnapshot } from './session.ts';
import type { MultiplayerTransport, TransportCallbacks, TransportRole } from './transport.ts';
import { RECONNECT_GRACE_MS, canResumeRecentPeer, hostGoneMessage } from './hostMigration.ts';
import { RACE_TRACK_DEFS, RACE_TRACK_ORDER } from '../races/raceData.ts';
import { connectionPathFromCandidates, connectionPathText, combineConnectionPaths } from './turn.ts';

// ------------------------------------------------------------ Server-Liste

test('Server-Liste: Name, Modus, Spielerzahl und Ping werden ehrlich beschrieben', () => {
  const room = PUBLIC_ROOMS[0]!;
  assert.ok(PUBLIC_ROOMS.every((entry) => entry.mode.length > 0), 'jeder öffentliche Raum hat einen Modus');
  const row = describePublicRoomRow(room, { players: 3, maxPlayers: 8, access: 'open', pingMs: 42 });
  assert.equal(row.name, room.title);
  assert.equal(row.mode, room.mode);
  assert.match(row.players, /3\/8/);
  assert.match(row.players, /offen/);
  assert.equal(row.ping, '42 ms');
  assert.equal(row.canJoin, true);

  const codeOnly = describePublicRoomRow(PUBLIC_ROOMS[1]!, {
    players: 8,
    maxPlayers: 8,
    access: 'code',
    mode: 'Rennen & Coop',
    pingMs: null,
  });
  assert.equal(codeOnly.mode, 'Rennen & Coop');
  assert.equal(codeOnly.ping, 'Ping unbekannt');
  assert.equal(codeOnly.canJoin, false);
  assert.match(codeOnly.players, /nur mit Code/);

  const free = describePublicRoomRow(room, null);
  assert.match(free.players, /frei/);
  assert.equal(free.ping, 'frei');
  const loading = describePublicRoomRow(room, null, true);
  assert.match(loading.players, /geladen/);
});

// ------------------------------------------------------------ Chat & Emotes

class MemoryStorage implements ModerationStorage {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

test('Chat: Schnellnachrichten, Stummschalten filtert Nachrichten', () => {
  assert.ok(QUICK_CHAT_MESSAGES.length >= 3);
  assert.ok(QUICK_CHAT_MESSAGES.includes('Hallo'));
  const entries = [
    { from: 'a', name: 'Anna', text: 'Hallo', at: 1 },
    { from: 'b', name: 'Ben', text: 'Folge mir', at: 2 },
    { from: 'a', name: 'Anna', text: 'Rennen?', at: 3 },
  ];
  assert.equal(filterMutedChat(entries, []).length, 3);
  const filtered = filterMutedChat(entries, ['a']);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]!.from, 'b');
  assert.equal(entries.length, 3, 'Original bleibt unverändert');

  const storage = new MemoryStorage();
  const moderation = new PlayerModeration(storage, () => 5000);
  assert.equal(moderation.isMuted('a'), false);
  assert.equal(moderation.toggleMute('a'), true);
  assert.equal(moderation.isMuted('a'), true);
  const reloaded = new PlayerModeration(storage);
  assert.equal(reloaded.isMuted('a'), true, 'Stummschalten bleibt gespeichert');
  assert.equal(reloaded.toggleMute('a'), false);
  assert.ok(storage.getItem(MODERATION_STORAGE_KEY)!.includes('muted'));
});

test('Melden und Ping-Anzeige in der Spielerliste', () => {
  const storage = new MemoryStorage();
  const moderation = new PlayerModeration(storage, () => 7777);
  assert.equal(moderation.report({ id: 'p2', name: 'Ben' }), true);
  assert.equal(moderation.isReported('p2'), true);
  assert.equal(moderation.reportedIds().includes('p2'), true);
  const [entry] = moderation.reportEntries();
  assert.equal(entry!.name, 'Ben');
  assert.equal(entry!.at, 7777);
  // Einmal melden reicht.
  assert.equal(moderation.reportEntries().length, 1);

  const host: PlayerInfo = { id: 'h', name: 'Host', model: 'kestrel240', color: 0, ready: true, ping: 0 };
  const client: PlayerInfo = { id: 'c', name: 'Gast', model: 'viperaRS', color: 0, ready: true, ping: 88 };
  const unknown: PlayerInfo = { id: 'u', name: 'Neu', model: 'viperaRS', color: 0, ready: true };
  assert.equal(playerPingText(host, 'h', 'host', null), 'Host');
  assert.equal(playerPingText(host, 'c', 'client', 55), 'Host');
  assert.equal(playerPingText(client, 'h', 'host', null), '88 ms');
  assert.equal(playerPingText(unknown, 'h', 'host', null), 'Ping …');
  assert.equal(playerPingText(client, 'c', 'client', 120), '120 ms');
});

test('Emotes: winken, hupen, tanzen als Schnellauswahl und mit Label', () => {
  assert.deepEqual([...QUICK_EMOTE_IDS], ['wave', 'horn', 'dance']);
  for (const id of QUICK_EMOTE_IDS) {
    assert.equal(isQuickEmote(id), true);
    assert.ok(EMOTE_LABELS[id].length > 0);
  }
  assert.equal(isQuickEmote('laugh'), false);
  assert.equal(isQuickEmote('böse'), false);
});

// ------------------------------------------------------------ Koop-Punkte & Strecken

test('Koop-Beutezug: Team-Punkte wachsen mit jedem Paket und Belohnung kommt am Ende', () => {
  let state = createActivity('coop', 'host', 'Max', 0);
  state = joinActivity(state, 'c1', 'Lena', 0)!;
  state = tickActivity(state, 1500)!;
  assert.equal(state.teamPoints, 0);
  for (let i = 0; i < COOP_PACKAGES.length; i += 1) {
    const pkg = COOP_PACKAGES[i]!;
    const next = recordProgress(state, i % 2 === 0 ? 'host' : 'c1', i, pkg.x, pkg.z, 2000 + i);
    assert.ok(next, `Beute ${i} muss zählen`);
    state = next;
  }
  assert.equal(totalProgress(state), COOP_PACKAGES.length);
  assert.equal(state.teamPoints, COOP_PACKAGES.length * COOP_TEAM_POINTS_PER_PACKAGE);
  assert.equal(state.phase, 'finished');
  assert.equal(activityRewardFor(state, 'host'), COOP_PACKAGES.length * 50);
  assert.equal(activityRewardFor(state, 'c1'), COOP_PACKAGES.length * 50);
  assert.match(activityStatusText(state, 'host'), /Team \d+ Punkte/);
  assert.match(activityStatusText(state, 'host'), /für alle/);
});

test('Rennen auf vorhandenen Strecken: Checkpoints der Strecke, Team-Punkte und Belohnung', () => {
  const trackId = RACE_TRACK_ORDER[0]!;
  const track = RACE_TRACK_DEFS[trackId];
  const targets = activityTargets('race', trackId);
  assert.equal(targets.length, track.checkpoints.length);
  assert.equal(targets[0]!.x, track.checkpoints[0]!.x);
  assert.equal(targets[0]!.z, track.checkpoints[0]!.z);

  let state = createActivity('race', 'host', 'Max', 0, { trackId });
  assert.equal(state.trackId, trackId);
  assert.equal(state.trackName, track.name);
  assert.equal(state.total, track.checkpoints.length);
  state = joinActivity(state, 'c1', 'Lena', 0)!;
  state = tickActivity(state, 5000)!;
  assert.equal(state.phase, 'running');
  // Host fährt alle Checkpoints, Client nur den ersten.
  for (let i = 0; i < targets.length; i += 1) {
    const cp = targets[i]!;
    const next = recordProgress(state, 'host', i, cp.x, cp.z, 6000 + i * 100);
    assert.ok(next, `Checkpoint ${i} muss zählen`);
    state = next;
  }
  const first = targets[0]!;
  state = recordProgress(state, 'c1', 0, first.x, first.z, 7000)!;
  state = tickActivity(state, state.endsAt! + 1)!;
  assert.equal(state.phase, 'finished');
  assert.equal(state.winnerName, 'Max');
  assert.equal(state.teamPoints, RACE_TEAM_POINTS_BY_PLACE[0]! + RACE_TEAM_POINTS_BY_PLACE[1]!);
  assert.equal(activityRewardFor(state, 'host'), 500);
  assert.equal(activityRewardFor(state, 'c1'), 0);
});

// ------------------------------------------------------------ Verbindungsweg

test('Verbindungsweg: LAN, STUN und TURN werden korrekt erkannt und ehrlich benannt', () => {
  assert.equal(connectionPathFromCandidates('host', 'host'), 'lan');
  assert.equal(connectionPathFromCandidates('srflx', 'srflx'), 'stun');
  assert.equal(connectionPathFromCandidates('srflx', 'relay'), 'turn');
  assert.equal(connectionPathFromCandidates(null, null), 'unknown');
  assert.equal(combineConnectionPaths(['lan', 'stun']), 'stun');
  assert.equal(combineConnectionPaths(['stun', 'turn']), 'turn');
  assert.equal(combineConnectionPaths(['lan', 'lan']), 'lan');
  assert.match(connectionPathText('lan', { serverTurn: false }), /gleichen Netz/);
  assert.match(connectionPathText('stun', { serverTurn: false }), /STUN/);
  assert.match(connectionPathText('turn', { serverTurn: true }), /TURN/);
  assert.match(connectionPathText('unknown', { serverTurn: false }), /ohne TURN nur gleiches Netz oder STUN/);
  assert.match(hostGoneMessage(), /Host ist weg/);
});

// ------------------------------------------------------------ Wiederverbinden / Passwort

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
    if (!this.closed) this.network.send(this.localId, peerId, data);
  }
  broadcast(data: unknown): void {
    if (this.closed) return;
    for (const id of Array.from(this.network.peers.keys())) {
      if (id !== this.localId) this.network.send(this.localId, id, data);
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
const CLIENT_PROFILE: DriverProfile = { name: 'Lena', model: 'viperaRS', color: 0xc41f2b };

interface Rig {
  network: MockNetwork;
  clock: { now: number };
  host: MultiplayerSession;
  hostTransport: MockTransport;
  client: MultiplayerSession;
  clientTransport: MockTransport;
  clientClosed: string[];
  clientUpdates: SessionSnapshot[];
}

function createRig(options: { password?: string; roomName?: string; code?: string } = {}): Rig {
  const network = new MockNetwork();
  const clock = { now: 1000 };
  const hostTransport = new MockTransport(network, 'host', 'host-peer');
  const host = new MultiplayerSession({
    code: options.code ?? 'K7M2QX',
    profile: HOST_PROFILE,
    transport: hostTransport,
    maxPlayers: 8,
    roomName: options.roomName,
    password: options.password,
    now: () => clock.now,
  });
  const clientTransport = new MockTransport(network, 'client', 'client-peer', 'host-peer');
  const clientClosed: string[] = [];
  const clientUpdates: SessionSnapshot[] = [];
  const client = new MultiplayerSession({
    code: options.code ?? 'K7M2QX',
    profile: CLIENT_PROFILE,
    transport: clientTransport,
    now: () => clock.now,
    events: {
      onUpdate: (snapshot) => clientUpdates.push(snapshot),
      onClosed: (reason) => clientClosed.push(reason),
    },
  });
  network.connect(clientTransport, 'host-peer', encodeHello(CLIENT_PROFILE, 'code', options.password));
  return { network, clock, host, hostTransport, client, clientTransport, clientClosed, clientUpdates };
}

test('Raum erstellen: Name, optionales Passwort und falsches Passwort wird abgelehnt', () => {
  assert.equal(sanitizeRoomName('  Feierabend   Runde  '), 'Feierabend Runde');
  assert.equal(sanitizePassword(' geheim '), 'geheim');

  const network = new MockNetwork();
  const hostTransport = new MockTransport(network, 'host', 'host-peer');
  const host = new MultiplayerSession({
    code: 'K7M2QX',
    profile: HOST_PROFILE,
    transport: hostTransport,
    maxPlayers: 4,
    roomName: 'Feierabendrunde',
    password: 'geheim',
    now: () => 1000,
  });

  // Falsches Passwort → abgelehnt.
  const wrongTransport = new MockTransport(network, 'client', 'wrong-peer', 'host-peer');
  const wrongReasons: string[] = [];
  const wrong = new MultiplayerSession({
    code: 'K7M2QX',
    profile: CLIENT_PROFILE,
    transport: wrongTransport,
    now: () => 1000,
    events: { onClosed: (reason) => wrongReasons.push(reason) },
  });
  network.connect(wrongTransport, 'host-peer', encodeHello(CLIENT_PROFILE, 'code', 'falsch'));
  assert.equal(wrong.isClosed(), true);
  assert.match(wrongReasons[0] ?? '', /Passwort/);
  assert.equal(host.getSnapshot().players.length, 1);

  // Richtiges Passwort → drin, Raumname kommt beim Client an.
  const okTransport = new MockTransport(network, 'client', 'ok-peer', 'host-peer');
  const ok = new MultiplayerSession({
    code: 'K7M2QX',
    profile: CLIENT_PROFILE,
    transport: okTransport,
    now: () => 1000,
  });
  network.connect(okTransport, 'host-peer', encodeHello(CLIENT_PROFILE, 'code', 'geheim'));
  assert.equal(ok.isClosed(), false);
  assert.equal(host.getSnapshot().players.length, 2);
  assert.equal(host.getSnapshot().roomName, 'Feierabendrunde');
  assert.equal(ok.getSnapshot().roomName, 'Feierabendrunde');
});

test('Wiederverbinden: kurz getrennter Client kommt mit gleicher ID in den laufenden Raum zurück', () => {
  const rig = createRig();
  rig.client.setReady(true);
  assert.equal(rig.host.start(), true);
  assert.equal(rig.client.getSnapshot().phase, 'playing');
  assert.equal(rig.host.getSnapshot().players.length, 2);

  // Kurze Trennung: Host verliert die Verbindung, wirft den Spieler sauber aus der aktiven Liste.
  rig.hostTransport.callbacks.onPeerClose?.('client-peer');
  assert.equal(rig.host.getSnapshot().players.length, 1, 'kein Geist in der Spielerliste');

  // Neuer Verbindungsversuch mit gleicher Peer-ID innerhalb der Frist.
  rig.clock.now += 1500;
  const reconnectTransport = new MockTransport(rig.network, 'client', 'client-peer', 'host-peer');
  const reconnectReasons: string[] = [];
  const reconnect = new MultiplayerSession({
    code: 'K7M2QX',
    profile: CLIENT_PROFILE,
    transport: reconnectTransport,
    now: () => rig.clock.now,
    events: { onClosed: (reason) => reconnectReasons.push(reason) },
  });
  rig.network.connect(reconnectTransport, 'host-peer', encodeHello(CLIENT_PROFILE));
  assert.equal(reconnect.isClosed(), false, `nicht abgelehnt: ${reconnectReasons.join(', ')}`);
  assert.equal(reconnect.getSnapshot().phase, 'playing', 'läuft direkt weiter');
  assert.equal(reconnect.getSnapshot().selfId, 'client-peer');
  assert.equal(reconnect.getSnapshot().players.length, 2);
  assert.equal(rig.host.getSnapshot().players.length, 2);
  assert.equal(rig.host.getSnapshot().players.some((p) => p.id === 'client-peer'), true);

  // Nach Ablauf der Frist wird ein neuer Spieler im laufenden Spiel abgelehnt.
  rig.hostTransport.callbacks.onPeerClose?.('client-peer');
  rig.clock.now += RECONNECT_GRACE_MS + 1000;
  rig.host.tick();
  const lateTransport = new MockTransport(rig.network, 'client', 'client-peer', 'host-peer');
  const lateReasons: string[] = [];
  const late = new MultiplayerSession({
    code: 'K7M2QX',
    profile: CLIENT_PROFILE,
    transport: lateTransport,
    now: () => rig.clock.now,
    events: { onClosed: (reason) => lateReasons.push(reason) },
  });
  rig.network.connect(lateTransport, 'host-peer', encodeHello(CLIENT_PROFILE));
  assert.equal(late.isClosed(), true);
  assert.match(lateReasons.join(' '), /läuft bereits/);
  assert.equal(canResumeRecentPeer(3000, 3000), true);
  assert.equal(canResumeRecentPeer(3000, 3001), false);
});
