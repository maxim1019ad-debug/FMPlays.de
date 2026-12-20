import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BIO_MAX_LENGTH,
  CREW_OFFLINE_MS,
  PROFILE_STORAGE_KEY,
  createCrew,
  crewColorForSlot,
  crewInviteUrl,
  crewMemberViews,
  crewOnlineCount,
  generateCrewCode,
  isCrewMemberOnline,
  isValidCrewCode,
  joinCrewLocally,
  leaveCrew,
  loadCrew,
  loadPlayerProfile,
  lookLabel,
  makeCrewMember,
  normalizeCrewCode,
  readCrewCodeFromUrl,
  sanitizeCrewSave,
  sanitizePlayerProfile,
  saveCrew,
  savePlayerProfile,
  upsertCrewMember,
  type StorageLike,
} from './social.ts';
import {
  CHAT_MAX_LENGTH,
  PROTOCOL_VERSION,
  filterChatWords,
  parseClientMessage,
  parseHostMessage,
  sanitizeChatText,
  encodeMessage,
} from './protocol.ts';
import {
  activityLabel,
  activityRewardFor,
  activityStatusText,
  createActivity,
  joinActivity,
  removeActivityParticipant,
  tickActivity,
} from './activities.ts';
import { filterMutedChat } from './chat.ts';
import {
  LocalClientTransport,
  LocalHostTransport,
  probeLocalHost,
} from './broadcastTransport.ts';
import { MultiplayerSession } from './session.ts';
import type { DriverProfile } from './protocol.ts';

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

test('Spielerprofil: speichern, laden und bereinigen (Name, Aussehen, Lieblingsauto, Text)', () => {
  const storage = memoryStorage();
  const saved = savePlayerProfile(storage, {
    name: '  Max   Muster  ',
    look: { outfit: 'neon', hairStyle: 'mohawk', hairColor: 'blue' },
    favCar: 'Vulkan 460',
    bio: 'Immer für eine Spazierfahrt zu haben.',
  });
  assert.equal(saved.name, 'Max Muster');
  assert.deepEqual(saved.look, { outfit: 'neon', hairStyle: 'mohawk', hairColor: 'blue' });
  assert.equal(saved.favCar, 'Vulkan 460');
  assert.equal(saved.bio, 'Immer für eine Spazierfahrt zu haben.');
  assert.ok(storage.data.has(PROFILE_STORAGE_KEY));

  const loaded = loadPlayerProfile(storage);
  assert.deepEqual(loaded, saved);

  // Ungültige Werte fallen auf vorhandene Standardwerte zurück, Text wird begrenzt.
  const fallback = sanitizePlayerProfile({
    name: 123,
    look: { outfit: 'unbekannt', hairStyle: 'x', hairColor: 'y' },
    favCar: '',
    bio: 'a'.repeat(300),
  });
  assert.equal(fallback.name, 'Fahrer');
  assert.deepEqual(fallback.look, { outfit: 'klassik', hairStyle: 'short', hairColor: 'dark' });
  assert.equal(fallback.favCar, 'Kestrel 240');
  assert.equal(fallback.bio.length, BIO_MAX_LENGTH);
  assert.match(lookLabel(saved.look), /Neon · Irokesenschnitt · Blau/);

  // Defekter Speicherinhalt → Standardprofil.
  storage.setItem(PROFILE_STORAGE_KEY, '{kaputt');
  assert.equal(loadPlayerProfile(storage).name, 'Fahrer');
});

test('Crew: Einladungscode erzeugen und einlösen, Mitgliederliste, Online-Status, verlassen', () => {
  const storage = memoryStorage();
  const now = 1_000_000;
  const code = generateCrewCode();
  assert.equal(code.length, 6);
  assert.ok(isValidCrewCode(code));
  assert.equal(normalizeCrewCode(` ${code.toLowerCase()} - `), code);
  assert.equal(isValidCrewCode('ABC'), false);

  const profile = { name: 'Max', look: { outfit: 'klassik', hairStyle: 'short', hairColor: 'dark' }, favCar: 'Kestrel 240', bio: 'Hallo' };
  const crew = createCrew(code, 'crew-max', profile, now, 'Hafenrunde');
  assert.equal(crew.name, 'Hafenrunde');
  assert.equal(crew.leaderId, 'crew-max');
  assert.equal(crew.members.length, 1);
  assert.equal(crew.members[0]!.color, crewColorForSlot(0));
  saveCrew(storage, crew);
  assert.equal(loadCrew(storage)?.code, code);

  // Zweiter Spieler löst denselben Code ein.
  const lena = { ...profile, name: 'Lena', favCar: 'Vipera RS', bio: 'Bereit' };
  const joined = joinCrewLocally(null, code, 'crew-lena', lena, now + 100);
  assert.ok(joined);
  assert.equal(joined!.code, code);
  assert.equal(joined!.members[0]!.name, 'Lena');
  // Ungültiger Code wird abgelehnt.
  assert.equal(joinCrewLocally(null, 'ZZZ', 'x', lena, now), null);

  // Leiter nimmt Lena auf (andere Farbe).
  const withLena = upsertCrewMember(crew, makeCrewMember('crew-lena', lena, now + 100, 0), now + 100);
  assert.equal(withLena.members.length, 2);
  assert.equal(withLena.members[1]!.color, crewColorForSlot(1));
  assert.notEqual(withLena.members[0]!.color, withLena.members[1]!.color);

  // Online/Offline nach Zeitstempel.
  assert.equal(isCrewMemberOnline(withLena.members[0]!, 'crew-lena', now, CREW_OFFLINE_MS), true);
  const later = now + CREW_OFFLINE_MS + 5000;
  assert.equal(isCrewMemberOnline(withLena.members[0]!, 'crew-lena', later), false);
  assert.equal(isCrewMemberOnline(withLena.members[1]!, 'crew-lena', later), true);
  assert.equal(crewOnlineCount(withLena, later), 1);
  const views = crewMemberViews(withLena, later);
  // Eigene Zeile gilt immer als online, andere ohne Lebenszeichen als offline.
  assert.equal(views.find((m) => m.id === 'crew-max')?.online, true);
  assert.equal(views.find((m) => m.id === 'crew-lena')?.online, false);
  assert.equal(views.find((m) => m.id === 'crew-max')?.isLeader, true);

  // Verlassen: Mitglied entfernt, leer → null; Leiterwechsel wenn Leiter geht.
  const left = leaveCrew(withLena, 'crew-max');
  assert.equal(left?.members.length, 1);
  assert.equal(left?.leaderId, 'crew-lena');
  assert.equal(leaveCrew(left!, 'crew-lena'), null);

  // Alte/defekte Crew-Daten werden bereinigt.
  assert.equal(sanitizeCrewSave({ code: 'X', selfId: 'a' }), null);
  const parsed = sanitizeCrewSave(JSON.parse(JSON.stringify(withLena)));
  assert.equal(parsed?.members.length, 2);

  // Einladungslink.
  const url = crewInviteUrl('https://fm-plays-de.vercel.app/webgta?x=1', code);
  assert.match(url, new RegExp(`crew=${code}`));
  assert.equal(readCrewCodeFromUrl(url), code);
  assert.equal(readCrewCodeFromUrl('https://fm-plays-de.vercel.app/webgta'), null);
});

test('Chat-Nachrichten: Zeichenlimit, Wortfilter, Stummschalten', () => {
  const short = sanitizeChatText('  Hallo   Crew!  ');
  assert.equal(short, 'Hallo Crew!');
  assert.equal(sanitizeChatText('Hallo du Idiot'), 'Hallo du ***');
  assert.equal(filterChatWords('arschloch'), '***');
  const long = sanitizeChatText('x'.repeat(200));
  assert.equal(long.length, CHAT_MAX_LENGTH);
  assert.equal(sanitizeChatText('   '), '');

  const entries = [
    { from: 'a', name: 'Max', text: 'Hallo', at: 1 },
    { from: 'b', name: 'Lena', text: 'Hi', at: 2 },
  ];
  const filtered = filterMutedChat(entries, ['b']);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]!.from, 'a');
});

test('Aktivitäts-Einladung: Rennen, Heist, Spazierfahrt – beitreten, Status, verlassen', () => {
  const now = 10_000;
  // Rennen: bestehendes Verhalten.
  const race = createActivity('race', 'host', 'Max', now);
  assert.match(activityLabel('race'), /Stadtrennen/);
  const joined = joinActivity(race, 'client', 'Lena', now + 10)!;
  assert.equal(joined.participants.length, 2);
  const left = removeActivityParticipant(joined, 'client', now + 20)!;
  assert.equal(left.participants.length, 1);
  assert.equal(left.participants[0]!.id, 'host');

  // Heist: gemeinsames Beuteziel mit Belohnung.
  const heist = createActivity('heist', 'host', 'Max', now);
  assert.equal(activityLabel('heist'), 'Heist: Beutezug');
  assert.equal(heist.total, 6);
  assert.equal(heist.reward, 720);
  const runningHeist = tickActivity(heist, now + 3000)!;
  assert.equal(runningHeist.phase, 'running');
  const withLena = joinActivity(runningHeist, 'client', 'Lena', now + 3100)!;
  assert.match(activityStatusText(withLena, 'client', now + 3200), /Heist: Beutezug/);
  assert.match(activityStatusText(withLena, 'client', now + 3200), /Team \d+\/\d+/);
  assert.match(activityStatusText(withLena, 'client', now + 3200), /\d+ Punkte/);

  // Spazierfahrt: gemeinsame Stopps, keine Belohnung.
  const cruise = createActivity('cruise', 'host', 'Max', now);
  assert.equal(activityLabel('cruise'), 'Spazierfahrt');
  assert.equal(cruise.total, 5);
  assert.equal(cruise.reward, 0);
  const runningCruise = tickActivity(cruise, now + 4000)!;
  assert.equal(runningCruise.phase, 'running');
  assert.match(activityStatusText(runningCruise, 'host', now + 4100), /Spazierfahrt/);
  const expired = tickActivity(runningCruise, now + 4000 + 300_001)!;
  assert.equal(expired.phase, 'finished');
  assert.equal(activityRewardFor(expired, 'host'), 0);

  // Protokoll: neue Arten und „leave“ überstehen die Validierung.
  const actMsg = parseClientMessage(
    encodeMessage({ t: 'act', v: PROTOCOL_VERSION, action: 'leave', kind: 'heist', index: 0, x: 0, z: 0 }),
  );
  assert.equal(actMsg?.t, 'act');
  assert.equal(actMsg?.t === 'act' ? actMsg.action : '', 'leave');
  const hostAct = parseHostMessage(
    encodeMessage({ t: 'act', v: PROTOCOL_VERSION, a: { ...runningHeist, kind: 'heist' } }),
  );
  assert.equal(hostAct?.t, 'act');
  assert.equal(hostAct?.t === 'act' ? hostAct.a?.kind : '', 'heist');
});

function waitFor(condition: () => boolean, timeoutMs = 3000): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (condition()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error('Bedingung nicht erfüllt'));
      }
    }, 10);
  });
}

test('Lokaler Raum über BroadcastChannel: zwei Tabs finden sich per Code, Lobby, Chat, Aktivität', async () => {
  const code = 'LOC234';
  assert.equal(await probeLocalHost(code, 120), false);

  const hostProfile: DriverProfile = { name: 'Max', model: 'kestrel240', color: 0x2f6f7a };
  const clientProfile: DriverProfile = { name: 'Lena', model: 'viperaRS', color: 0xc41f2b, crewColor: 0x38d9ff };
  const hostTransport = new LocalHostTransport(code);
  let hostStarted = false;
  let hostClosed = '';
  const hostSession = new MultiplayerSession({
    code,
    profile: hostProfile,
    transport: hostTransport,
    events: {
      onStarted: () => {
        hostStarted = true;
      },
      onClosed: (reason) => {
        hostClosed = reason;
      },
    },
  });

  assert.equal(await probeLocalHost(code, 500), true);

  const clientTransport = new LocalClientTransport(code);
  await clientTransport.open({
    v: PROTOCOL_VERSION,
    name: clientProfile.name,
    model: clientProfile.model,
    color: clientProfile.color,
    crewColor: clientProfile.crewColor,
  });
  let clientStarted = false;
  const clientSession = new MultiplayerSession({
    code,
    profile: clientProfile,
    transport: clientTransport,
    events: {
      onStarted: () => {
        clientStarted = true;
      },
    },
  });

  await waitFor(() => hostSession.getSnapshot().players.length === 2 && clientSession.getSnapshot().players.length === 2);
  const hostView = hostSession.getSnapshot();
  const clientView = clientSession.getSnapshot();
  assert.equal(hostView.role, 'host');
  assert.equal(clientView.role, 'client');
  assert.ok(clientView.players.some((p) => p.name === 'Lena' && p.crewColor === 0x38d9ff));
  assert.equal(clientSession.getConnectionPathKind(), 'lan');

  // Chat: Host schreibt, Client sieht die Nachricht.
  assert.equal(hostSession.sendChat('Hallo Lena'), true);
  await waitFor(() => clientSession.getSnapshot().chat.some((entry) => entry.text === 'Hallo Lena'));
  assert.equal(clientSession.getSnapshot().chat.at(-1)?.from, hostView.selfId);

  // Lobby: Client ist bereit, Host startet.
  clientSession.setReady(true);
  await waitFor(() => hostSession.getSnapshot().players.find((p) => p.name === 'Lena')?.ready === true);
  assert.equal(hostSession.start(), true);
  await waitFor(() => hostStarted && clientStarted && clientSession.isPlaying());

  // Aktivität (Heist): Host lädt ein, Client tritt bei und verlässt wieder.
  assert.equal(hostSession.startActivity('heist'), true);
  await waitFor(() => clientSession.getSnapshot().activity?.kind === 'heist');
  hostSession.tick();
  clientSession.tick();
  assert.equal(clientSession.joinActivity('heist'), true);
  await waitFor(() => (hostSession.getSnapshot().activity?.participants.length ?? 0) === 2);
  assert.equal(clientSession.leaveActivity('heist'), true);
  await waitFor(() => (hostSession.getSnapshot().activity?.participants.length ?? 0) === 1);

  // Verlassen: Host schließt, Client bekommt die Meldung.
  clientSession.leave();
  hostSession.leave();
  assert.ok(hostClosed.length > 0 || hostSession.isClosed());
  assert.equal(clientSession.isClosed(), true);
  assert.ok(hostSession.getSnapshot().players.length <= 2);
  // Kanal aufräumen (BroadcastChannel in Node offen halten den Prozess sonst wach).
  hostTransport.close();
  clientTransport.close();
  await waitFor(() => hostSession.isClosed());
});
