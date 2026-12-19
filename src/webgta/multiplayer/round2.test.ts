import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COOP_PACKAGES,
  COOP_REWARD_PER_PACKAGE,
  RACE_REWARD_PLACES,
  RACE_RINGS,
  activityRewardFor,
  activityStatusText,
  createActivity,
  joinActivity,
  nextActivityTarget,
  recordProgress,
  removeActivityParticipant,
  tickActivity,
  totalProgress,
} from './activities.ts';
import { MultiplayerSession, type SessionSnapshot } from './session.ts';
import type { MultiplayerTransport, TransportCallbacks, TransportRole } from './transport.ts';
import {
  EMOTE_LABELS,
  PROTOCOL_VERSION,
  filterChatWords,
  fromSnapshotEntry,
  parseClientMessage,
  parseHostMessage,
  sanitizeChatText,
  sanitizeEmote,
  toSnapshotEntry,
  type DriverProfile,
  type DriverState,
  type EmoteId,
  type FxEvent,
} from './protocol.ts';
import { buildIceServers } from './turn.ts';
import { describeConnectError, loadIceServerConfig, TURN_MISSING_HINT, turnHintText } from './turn.ts';
import { otherPublicRooms, pickAutoJoinRoom, pingQuality, pingQualityLabel, PUBLIC_ROOMS, type PublicRoomCounts } from './publicRooms.ts';
import { addMultiplayerRewardToPlayer, captureMpAnchor, restoreMpAnchor } from './saveGuard.ts';

// ------------------------------------------------------------ Aktivitäten

test('Rennen: Countdown, Ringe der Reihe nach, Platzierungen, Sieger und Belohnung', () => {
  let state = createActivity('race', 'host', 'Max', 1000);
  assert.equal(state.phase, 'countdown');
  assert.equal(state.total, RACE_RINGS.length);
  state = joinActivity(state, 'c1', 'Lena', 1100)!;
  assert.equal(state.participants.length, 2);

  // Vor Start zählt kein Ring.
  const first = RACE_RINGS[0]!;
  assert.equal(recordProgress(state, 'host', 0, first.x, first.z, 1200), null);

  state = tickActivity(state, 1000 + 4000)!;
  assert.equal(state.phase, 'running');
  assert.ok(state.endsAt !== null);

  // Falscher Index, zu weit weg oder fremder Spieler werden abgelehnt.
  assert.equal(recordProgress(state, 'host', 1, first.x, first.z, 5100), null);
  assert.equal(recordProgress(state, 'host', 0, first.x + 60, first.z, 5100), null);
  assert.equal(recordProgress(state, 'fremd', 0, first.x, first.z, 5100), null);

  // Host fährt alle Ringe, Client nur den ersten.
  for (let i = 0; i < RACE_RINGS.length; i += 1) {
    const ring = RACE_RINGS[i]!;
    const next = recordProgress(state, 'host', i, ring.x, ring.z, 6000 + i * 100);
    assert.ok(next, `Ring ${i} muss zählen`);
    state = next;
  }
  assert.equal(state.winnerId, 'host');
  assert.equal(state.winnerName, 'Max');
  assert.equal(state.phase, 'running', 'Lena ist noch nicht fertig');
  state = recordProgress(state, 'c1', 0, first.x, first.z, 7000)!;
  assert.ok(state);

  // Zeit läuft ab: Lena wird nach Fortschritt platziert.
  state = tickActivity(state, state.endsAt! + 1)!;
  assert.equal(state.phase, 'finished');
  const host = state.participants.find((p) => p.id === 'host')!;
  const lena = state.participants.find((p) => p.id === 'c1')!;
  assert.equal(host.place, 1);
  assert.equal(lena.place, 2);
  assert.equal(activityRewardFor(state, 'host'), RACE_REWARD_PLACES[0]);
  assert.equal(activityRewardFor(state, 'c1'), 0, 'nicht ins Ziel gekommen = keine Rennprämie');
  assert.match(activityStatusText(state, 'host'), /Sieger: Max/);
});

test('Rennen: zweiter Finisher bekommt Platz 2 und eigene Belohnung, ungültige Meldungen ändern nichts', () => {
  let state = createActivity('race', 'a', 'A', 0);
  state = joinActivity(state, 'b', 'B', 0)!;
  state = tickActivity(state, 4000)!;
  for (let i = 0; i < RACE_RINGS.length; i += 1) {
    const ring = RACE_RINGS[i]!;
    state = recordProgress(state, 'b', i, ring.x, ring.z, 5000 + i)!;
  }
  // B ist Sieger; A fährt danach ins Ziel.
  for (let i = 0; i < RACE_RINGS.length; i += 1) {
    const ring = RACE_RINGS[i]!;
    state = recordProgress(state, 'a', i, ring.x, ring.z, 6000 + i)!;
  }
  assert.equal(state.phase, 'finished');
  assert.equal(state.winnerName, 'B');
  assert.equal(activityRewardFor(state, 'a'), RACE_REWARD_PLACES[1]);
  assert.equal(activityRewardFor(state, 'b'), RACE_REWARD_PLACES[0]);
  // Nach dem Ende wird nichts mehr angenommen.
  assert.equal(recordProgress(state, 'a', 0, RACE_RINGS[0]!.x, RACE_RINGS[0]!.z, 9000), null);
});

test('Coop: gemeinsamer Paketstrom, alle Beteiligten bekommen die Belohnung', () => {
  let state = createActivity('coop', 'host', 'Max', 0);
  state = joinActivity(state, 'c1', 'Lena', 0)!;
  state = tickActivity(state, 1500)!;
  assert.equal(state.phase, 'running');

  // Falscher Paketindex (nicht das nächste gemeinsame Paket) zählt nicht.
  assert.equal(recordProgress(state, 'host', 2, COOP_PACKAGES[2]!.x, COOP_PACKAGES[2]!.z, 2000), null);

  // Abwechselnd liefern: Host Paket 0, Client Paket 1, Host Paket 2 …
  const order = ['host', 'c1', 'host', 'c1', 'host'];
  for (let i = 0; i < COOP_PACKAGES.length; i += 1) {
    const pkg = COOP_PACKAGES[i]!;
    const next = recordProgress(state, order[i]!, i, pkg.x, pkg.z, 3000 + i);
    assert.ok(next, `Paket ${i} muss zählen`);
    state = next;
  }
  assert.equal(totalProgress(state), COOP_PACKAGES.length);
  assert.equal(state.phase, 'finished');
  const reward = COOP_PACKAGES.length * COOP_REWARD_PER_PACKAGE;
  assert.equal(activityRewardFor(state, 'host'), reward);
  assert.equal(activityRewardFor(state, 'c1'), reward);
  assert.equal(activityRewardFor(state, 'fremd'), 0);
  assert.match(activityStatusText(state, 'host'), /für alle/);
});

test('Coop: Zeitablauf ohne alle Pakete = keine Belohnung; Verlassen entfernt Teilnehmer', () => {
  let state = createActivity('coop', 'host', 'Max', 0);
  state = joinActivity(state, 'c1', 'Lena', 0)!;
  state = tickActivity(state, 1500)!;
  state = recordProgress(state, 'host', 0, COOP_PACKAGES[0]!.x, COOP_PACKAGES[0]!.z, 2000)!;
  assert.equal(nextActivityTarget(state, 'host')?.x, COOP_PACKAGES[1]!.x);
  state = tickActivity(state, state.endsAt! + 1)!;
  assert.equal(state.phase, 'finished');
  assert.equal(activityRewardFor(state, 'host'), 0);

  let solo = createActivity('race', 'host', 'Max', 0);
  solo = joinActivity(solo, 'c1', 'Lena', 0)!;
  const after = removeActivityParticipant(solo, 'c1', 10)!;
  assert.equal(after.participants.length, 1);
  assert.equal(removeActivityParticipant(after, 'host', 11), null, 'letzter Teilnehmer beendet die Aktivität');
});

// ------------------------------------------------------------ Lobby / Raumliste

test('Schnell beitreten wählt den belebtesten freien offenen Raum, sonst den ersten freien', () => {
  assert.equal(PUBLIC_ROOMS.length, 3);
  const counts: PublicRoomCounts = {
    'public-1': { players: 8, maxPlayers: 8, access: 'open' },
    'public-2': { players: 2, maxPlayers: 8, access: 'open' },
    'public-3': { players: 5, maxPlayers: 8, access: 'open' },
  };
  assert.equal(pickAutoJoinRoom(counts)?.id, 'public-3');

  const codeOnly: PublicRoomCounts = {
    'public-1': { players: 1, maxPlayers: 8, access: 'code' },
    'public-2': { players: 3, maxPlayers: 8, access: 'open' },
    'public-3': { players: 3, maxPlayers: 8, access: 'open' },
  };
  assert.equal(pickAutoJoinRoom(codeOnly)?.id, 'public-2');

  assert.equal(pickAutoJoinRoom({})?.id, 'public-1', 'ohne Hosts erster Raum');
  const allFull: PublicRoomCounts = {
    'public-1': { players: 8, maxPlayers: 8, access: 'open' },
    'public-2': { players: 8, maxPlayers: 8, access: 'open' },
    'public-3': { players: 8, maxPlayers: 8, access: 'code' },
  };
  assert.equal(pickAutoJoinRoom(allFull), null);
  assert.equal(pickAutoJoinRoom(null)?.id, 'public-1');
});

test('Ping-Qualität und Raumwechsel-Liste', () => {
  assert.equal(pingQuality(null, 'host'), 'host');
  assert.equal(pingQuality(null, 'client'), 'unknown');
  assert.equal(pingQuality(60, 'client'), 'good');
  assert.equal(pingQuality(200, 'client'), 'ok');
  assert.equal(pingQuality(400, 'client'), 'bad');
  assert.equal(pingQualityLabel('good'), 'gut');
  assert.equal(pingQualityLabel('bad'), 'schlecht');
  assert.deepEqual(otherPublicRooms('public-2').map((r) => r.id), ['public-1', 'public-3']);
  assert.deepEqual(otherPublicRooms(null).map((r) => r.id), ['public-1', 'public-2', 'public-3']);
});

// ------------------------------------------------------------ Emotes / Chat / Protokoll

test('Chat-Filter: gesperrte Wörter werden gefiltert, Länge begrenzt, Steuerzeichen raus', () => {
  assert.equal(filterChatWords('Hallo Welt'), 'Hallo Welt');
  assert.equal(filterChatWords('Du Idiot!'), 'Du ***!');
  assert.equal(filterChatWords('klasse'), 'klasse', 'nur ganze Wörter filtern');
  assert.equal(sanitizeChatText('  Hallo\u0000   Scheiße  '), 'Hallo ***');
  assert.equal(sanitizeChatText('x'.repeat(200)).length, 80);
  assert.equal(sanitizeChatText('   '), '');
});

test('Emotes: nur erlaubte IDs, Labels vorhanden', () => {
  assert.equal(sanitizeEmote('wave'), 'wave');
  assert.equal(sanitizeEmote('dance'), 'dance');
  assert.equal(sanitizeEmote('laugh'), 'laugh');
  assert.equal(sanitizeEmote('thumbsup'), 'thumbsup');
  assert.equal(sanitizeEmote('horn'), 'horn');
  assert.equal(sanitizeEmote('böse'), null);
  for (const label of Object.values(EMOTE_LABELS)) assert.ok(label.length > 0);
  const msg = parseClientMessage(JSON.stringify({ t: 'emote', v: PROTOCOL_VERSION, emote: 'wave' }));
  assert.deepEqual(msg, { t: 'emote', v: PROTOCOL_VERSION, emote: 'wave' });
  assert.equal(parseClientMessage(JSON.stringify({ t: 'emote', v: PROTOCOL_VERSION, emote: 'x' })), null);
});

test('Erweiterte Zustände (HP, Emote, Blinker, Hupe) überleben Schnappschuss hin und zurück', () => {
  const state: DriverState = {
    x: 1,
    z: 2,
    h: 0.5,
    s: 10,
    inCar: true,
    model: 'kestrel240',
    color: 0x112233,
    hp: 0.42,
    emote: 'dance',
    horn: true,
    indicator: -1,
  };
  const entry = toSnapshotEntry('p1', state);
  const parsed = fromSnapshotEntry(entry);
  assert.equal(parsed.state.hp, 0.42);
  assert.equal(parsed.state.emote, 'dance');
  assert.equal(parsed.state.horn, true);
  assert.equal(parsed.state.indicator, -1);

  // Alter 8er-Eintrag bleibt gültig (Standardwerte).
  const legacy = fromSnapshotEntry(['p2', 0, 0, 0, 0, 0, 'kestrel240', 0]);
  assert.equal(legacy.state.hp, undefined);
  assert.equal(legacy.state.emote, undefined);

  const fx = parseClientMessage(
    JSON.stringify({ t: 'fx', v: PROTOCOL_VERSION, kind: 'shot', x: 1, y: 2, z: 3, dx: 0, dy: 0, dz: 1, weapon: 'pistol' }),
  );
  assert.ok(fx && fx.t === 'fx');
  assert.equal(fx.weapon, 'pistol');
  assert.equal(parseClientMessage(JSON.stringify({ t: 'fx', v: PROTOCOL_VERSION, kind: 'böse', x: 0, y: 0, z: 0 })), null);

  const hostFx = parseHostMessage(
    JSON.stringify({ t: 'fx', v: PROTOCOL_VERSION, from: 'c1', at: 5, kind: 'explosion', x: 0, y: 1, z: 0, dx: 0, dy: 0, dz: 0, weapon: 'car' }),
  );
  assert.ok(hostFx && hostFx.t === 'fx' && hostFx.from === 'c1');
});

// ------------------------------------------------------------ TURN / leere iceServers

test('TURN: leere Server-Antwort → STUN-Fallback, Hinweis und verständliche Fehlermeldung', async () => {
  const empty = await loadIceServerConfig(async () => ({ ok: true, json: async () => ({ iceServers: [] }) }));
  assert.equal(empty.serverTurn, false);
  assert.ok(empty.iceServers.some((s) => String(s.urls).startsWith('stun:')));
  assert.equal(empty.turnAvailable, true, 'feste TURN-Fallbacks bleiben in der Liste');
  assert.equal(turnHintText(empty), TURN_MISSING_HINT);

  const message = describeConnectError(new Error('Verbindung fehlgeschlagen.'), empty);
  assert.match(message, /Handynetz blockiert direkte Verbindungen/);
  // Kein doppelter Hinweis, wenn schon einer drin ist.
  assert.equal(describeConnectError(new Error('Keine Verbindung. Bitte WLAN probieren.'), empty), 'Keine Verbindung. Bitte WLAN probieren.');

  const withTurn = await loadIceServerConfig(async () => ({
    ok: true,
    json: async () => ({ iceServers: [{ urls: 'turn:relay.example:443', username: 'u', credential: 'p' }] }),
  }));
  assert.equal(withTurn.serverTurn, true);
  assert.equal(turnHintText(withTurn), null);
  assert.equal(withTurn.iceServers[0]!.urls, 'turn:relay.example:443');
  assert.equal(describeConnectError(new Error('Zeitüberschreitung.'), withTurn), 'Zeitüberschreitung.');
  // Feste Server bleiben unverändert vorhanden.
  assert.ok(buildIceServers([]).length > 0);
});

// ------------------------------------------------------------ Mock-Netzwerk für Sitzungstests

class MockNetwork {
  private readonly peers = new Map<string, MockTransport>();
  private readonly links = new Map<string, Set<string>>();
  readonly clock = { now: 10_000 };

  add(transport: MockTransport): void {
    this.peers.set(transport.localId, transport);
    this.links.set(transport.localId, new Set());
  }

  remove(peerId: string): void {
    this.peers.delete(peerId);
    for (const set of this.links.values()) set.delete(peerId);
    this.links.delete(peerId);
  }

  connect(a: MockTransport, bind: string): void {
    const b = this.peers.get(bind);
    if (!b) return;
    this.links.get(a.localId)?.add(bind);
    this.links.get(bind)?.add(a.localId);
    a.callbacks.onPeerOpen?.(bind, null);
    b.callbacks.onPeerOpen?.(a.localId, { v: PROTOCOL_VERSION, name: a.helloName, model: 'kestrel240', color: 0x2f6f7a, via: 'public' });
  }

  send(from: string, to: string, data: unknown): void {
    if (!this.links.get(from)?.has(to)) return;
    const target = this.peers.get(to);
    if (!target || target.isClosed()) return;
    target.callbacks.onMessage?.(from, data);
  }
}

class MockTransport implements MultiplayerTransport {
  readonly role: TransportRole;
  readonly localId: string;
  readonly hostId: string | null;
  callbacks: TransportCallbacks = {};
  helloName = 'Client';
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
    for (const id of Array.from((this.network as unknown as { links: Map<string, Set<string>> }).links.get(this.localId) ?? [])) {
      this.network.send(this.localId, id, data);
    }
  }

  closePeer(peerId: string): void {
    const target = (this.network as unknown as { peers: Map<string, MockTransport> }).peers.get(peerId);
    if (target && !target.isClosed()) target.callbacks.onPeerClose?.(this.localId);
  }

  close(): void {
    this.closed = true;
    this.network.remove(this.localId);
  }
}

interface Rig {
  network: MockNetwork;
  host: MultiplayerSession;
  hostTransport: MockTransport;
  hostEmotes: Array<{ from: string; emote: EmoteId }>;
  hostFx: Array<FxEvent & { from: string }>;
  client: MultiplayerSession;
  clientEmotes: Array<{ from: string; emote: EmoteId }>;
  clientFx: Array<FxEvent & { from: string }>;
  clientChat: string[];
  clientClosed: string[];
}

const HOST_PROFILE: DriverProfile = { name: 'Max', model: 'kestrel240', color: 0x2f6f7a };
const CLIENT_PROFILE: DriverProfile = { name: 'Lena', model: 'viperaRS', color: 0xc41f2b };

function createRig(): Rig {
  const network = new MockNetwork();
  const now = () => network.clock.now;
  const hostTransport = new MockTransport(network, 'host', 'host-peer');
  const hostEmotes: Rig['hostEmotes'] = [];
  const hostFx: Rig['hostFx'] = [];
  const host = new MultiplayerSession({
    code: 'PUBLIC-1',
    profile: HOST_PROFILE,
    transport: hostTransport,
    maxPlayers: 8,
    migrateOnLeave: true,
    now,
    events: {
      onEmote: (from, _name, emote) => hostEmotes.push({ from, emote }),
      onFx: (fx) => hostFx.push(fx),
    },
  });
  const clientTransport = new MockTransport(network, 'client', 'client-peer', 'host-peer');
  clientTransport.helloName = 'Lena';
  const clientEmotes: Rig['clientEmotes'] = [];
  const clientFx: Rig['clientFx'] = [];
  const clientChat: string[] = [];
  const clientClosed: string[] = [];
  const client = new MultiplayerSession({
    code: 'PUBLIC-1',
    profile: CLIENT_PROFILE,
    transport: clientTransport,
    now,
    events: {
      onEmote: (from, _name, emote) => clientEmotes.push({ from, emote }),
      onFx: (fx) => clientFx.push(fx),
      onUpdate: (snap: SessionSnapshot) => {
        const last = snap.chat.at(-1);
        if (last && !clientChat.includes(`${last.name}:${last.text}`)) clientChat.push(`${last.name}:${last.text}`);
      },
      onClosed: (reason) => clientClosed.push(reason),
    },
  });
  network.connect(clientTransport, 'host-peer');
  client.setReady(true);
  return { network, host, hostTransport, hostEmotes, hostFx, client, clientEmotes, clientFx, clientChat, clientClosed };
}

// ------------------------------------------------------------ Sitzung: Emotes, FX, Chat, Aktivitäten

test('Sitzung: Emotes und FX erreichen die anderen Spieler, nicht den Absender selbst', () => {
  const rig = createRig();
  assert.equal(rig.host.getSnapshot().players.length, 2);
  assert.equal(rig.host.start(), true);

  // Host winkt → Client sieht es, Host nicht doppelt.
  rig.host.sendEmote('wave');
  assert.deepEqual(rig.clientEmotes, [{ from: 'host-peer', emote: 'wave' }]);
  assert.equal(rig.hostEmotes.length, 0);

  // Client tanzt → Host sieht es, Client nicht.
  rig.client.sendEmote('dance');
  assert.deepEqual(rig.hostEmotes, [{ from: 'client-peer', emote: 'dance' }]);
  assert.equal(rig.clientEmotes.length, 1);

  // Schuss-Ereignis des Clients → Host bekommt es als FX, nicht der Client selbst.
  rig.client.sendFx({ kind: 'shot', x: 1, y: 2, z: 3, dx: 1, dy: 0, dz: 0, weapon: 'pistol' });
  assert.equal(rig.hostFx.length, 1);
  assert.equal(rig.hostFx[0]!.kind, 'shot');
  assert.equal(rig.hostFx[0]!.from, 'client-peer');
  assert.equal(rig.clientFx.length, 0);
  rig.host.sendFx({ kind: 'explosion', x: 5, y: 1, z: 5, dx: 0, dy: 0, dz: 0, weapon: 'car' });
  assert.equal(rig.clientFx.length, 1);
  assert.equal(rig.clientFx[0]!.kind, 'explosion');
});

test('Sitzung: Chat wird gefiltert und kommt bei allen an', () => {
  const rig = createRig();
  rig.host.start();
  rig.client.sendChat('Hallo du Idiot');
  assert.ok(rig.clientChat.includes('Lena:Hallo du ***'));
  assert.ok(rig.host.getSnapshot().chat.some((c) => c.text === 'Hallo du ***'));
});

test('Sitzung: Rennen starten, beitreten, Fortschritt melden, Belohnung für beide Seiten', () => {
  const rig = createRig();
  rig.host.start();
  assert.equal(rig.host.startActivity('race'), true);
  const running = rig.host.getSnapshot().activity!;
  assert.equal(running.phase, 'countdown');

  // Client tritt bei.
  rig.client.joinActivity('race');
  assert.equal(rig.host.getSnapshot().activity!.participants.length, 2);

  // Countdown abwarten.
  rig.network.clock.now += 5000;
  rig.host.tick();
  assert.equal(rig.host.getSnapshot().activity!.phase, 'running');
  rig.client.tick();
  assert.equal(rig.client.getSnapshot().activity!.phase, 'running');

  // Host meldet Ring 0, Client Ring 1 (falsch: muss erst 0 liefern) → abgelehnt.
  rig.host.reportActivityProgress('race', 0, RACE_RINGS[0]!.x, RACE_RINGS[0]!.z);
  assert.equal(rig.host.getSnapshot().activity!.participants.find((p) => p.id === 'host-peer')!.progress, 1);
  rig.client.reportActivityProgress('race', 1, RACE_RINGS[1]!.x, RACE_RINGS[1]!.z);
  assert.equal(rig.host.getSnapshot().activity!.participants.find((p) => p.id === 'client-peer')!.progress, 0);

  // Host fährt alle Ringe fertig, Client den ersten.
  for (let i = 1; i < RACE_RINGS.length; i += 1) {
    rig.host.reportActivityProgress('race', i, RACE_RINGS[i]!.x, RACE_RINGS[i]!.z);
  }
  rig.client.reportActivityProgress('race', 0, RACE_RINGS[0]!.x, RACE_RINGS[0]!.z);
  // Zeit in kleinen Schritten laufen lassen, damit beide Peers per Heartbeat verbunden bleiben.
  for (let i = 0; i < 50; i += 1) {
    rig.network.clock.now += 3000;
    rig.client.tick();
    rig.host.tick();
  }
  const doneClient = rig.client.getSnapshot().activity!;
  assert.equal(doneClient.phase, 'finished');
  assert.equal(doneClient.winnerName, 'Max');
  assert.equal(doneClient.participants.find((p) => p.id === 'host-peer')!.place, 1);
  assert.equal(doneClient.participants.find((p) => p.id === 'client-peer')!.place, 2);
  // Zweite Aktivität erst nach Ende möglich.
  assert.equal(rig.host.startActivity('coop'), true);
  assert.equal(rig.host.startActivity('race'), false, 'läuft schon');
  rig.host.cancelActivity();
  assert.equal(rig.client.getSnapshot().activity, null);
});

test('Sitzung: Coop-Pakete werden geteilt gezählt; Verlassen des Clients beendet seine Teilnahme sauber', () => {
  const rig = createRig();
  rig.host.start();
  rig.host.startActivity('coop');
  rig.client.joinActivity('coop');
  rig.network.clock.now += 2000;
  rig.host.tick();
  rig.host.reportActivityProgress('coop', 0, COOP_PACKAGES[0]!.x, COOP_PACKAGES[0]!.z);
  rig.client.reportActivityProgress('coop', 1, COOP_PACKAGES[1]!.x, COOP_PACKAGES[1]!.z);
  let state = rig.client.getSnapshot().activity!;
  assert.equal(totalProgress(state), 2);
  for (let i = 2; i < COOP_PACKAGES.length; i += 1) {
    rig.client.reportActivityProgress('coop', i, COOP_PACKAGES[i]!.x, COOP_PACKAGES[i]!.z);
  }
  state = rig.client.getSnapshot().activity!;
  assert.equal(state.phase, 'finished');
  assert.equal(activityRewardFor(state, 'client-peer'), COOP_PACKAGES.length * COOP_REWARD_PER_PACKAGE);

  // Neues Rennen: Client verlässt den Raum → nur noch Host in der Aktivität.
  rig.host.startActivity('race');
  rig.client.joinActivity('race');
  assert.equal(rig.host.getSnapshot().activity!.participants.length, 2);
  rig.client.leave();
  assert.equal(rig.host.getSnapshot().activity!.participants.length, 1);
  assert.equal(rig.host.getSnapshot().players.length, 1);
});

// ------------------------------------------------------------ Save-Unabhängigkeit

test('Save-Schutz: Multiplayer-Anker wird gemerkt und wiederhergestellt, Belohnung ändert nur die Kopie', () => {
  const singlePlayer = { x: 123.5, y: 0.2, z: -45.25, heading: 1.5, cash: 2500, health: 100 };
  const original = Object.freeze({ ...singlePlayer });
  const anchor = captureMpAnchor(singlePlayer);
  // Multiplayer bewegt den Spieler an einen Spawnpunkt – der Anker bleibt unverändert.
  singlePlayer.x = -24;
  singlePlayer.z = 10;
  assert.deepEqual(anchor, { x: 123.5, y: 0.2, z: -45.25, heading: 1.5 });
  const restored = restoreMpAnchor(anchor);
  assert.equal(restored.x, original.x);
  assert.equal(restored.z, original.z);

  const rewarded = addMultiplayerRewardToPlayer(original, 350);
  assert.equal(rewarded.cash, original.cash + 350);
  assert.equal(rewarded.x, original.x, 'Position bleibt Einzelspieler-Position');
  assert.equal(original.cash, 2500, 'Originalobjekt wird nicht verändert');
  assert.equal(addMultiplayerRewardToPlayer(original, -50).cash, 2500, 'negative Beträge zählen nicht');
});
