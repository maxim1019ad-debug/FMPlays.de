import assert from 'node:assert/strict';
import test from 'node:test';
import { SAVE_KEY, SaveManager, type StorageLike } from '../save/SaveManager';
import { VEHICLE_SPECS } from '../vehicle/vehicleData';
import { START_OWNED_VEHICLE } from '../save/SaveManager';
import {
  PHONE_APPS,
  PHONE_CAR_CALL_DELAY_MS,
  PHONE_MAP_SPAN,
  PHONE_STORY_CONTACTS,
  PHONE_CALL_RING_MS,
  PHONE_CALL_SUBTITLE_MS,
  PHONE_CALL_CHARACTERS,
  addPhoneCallRecord,
  addPhoneContact,
  addPhoneMessage,
  addPhoneNote,
  addPhonePhoto,
  addPhoneTransaction,
  advancePhoneCall,
  answerPhoneMessage,
  callHintsFor,
  createDefaultPhoneSave,
  deletePhoneNote,
  deletePhonePhoto,
  endPhoneCall,
  isGameKeyBlockedWhilePhoneOpen,
  phoneCallDurationSec,
  phoneSmsOptions,
  sendPhoneSms,
  setPhoneRadio,
  startPhoneCall,
  validateBankTransfer,
  mapTapToWorld,
  markThreadRead,
  missionCompletedScripts,
  missionStartedScripts,
  npcTipScript,
  planCarCall,
  safehouseBoughtScript,
  sanitizePhoneSave,
  scriptToMessage,
  setPhoneWaypoint,
  storyChapterScript,
  storyMissionCompletedScripts,
  storyMissionStartedScripts,
  unreadCount,
  welcomeScript,
  worldToMapPercent,
} from './phoneState';

function memoryStorage(initial?: Record<string, string>): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>(Object.entries(initial ?? {}));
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

test('Handy hat alle 23 Apps (inkl. Polizei, Kamera, Radio, Notizen, Kleiderschrank, Ausrüstung, Statistik, Album, Adventskalender, Tagesaufgaben, Feste, Turniere, Wohnung, Fehlerprotokoll)', () => {
  const ids = PHONE_APPS.map((app) => app.id);
  assert.deepEqual(ids, [
    'map', 'missions', 'gangs', 'messages', 'car', 'contacts', 'settings', 'bank', 'notruf', 'polizei',
    'camera', 'radio', 'notes', 'wardrobe', 'ausruestung', 'career', 'album', 'advent', 'daily', 'feste', 'turniere', 'home',
    'crashlog',
  ]);
  for (const app of PHONE_APPS) {
    assert.ok(app.label.length > 0);
    assert.ok(app.hint.length > 0);
    assert.ok(app.icon.length > 0);
  }
});

test('Neue Nachricht erhöht Badge, Lesen und Antworten funktionieren', () => {
  let phone = createDefaultPhoneSave();
  assert.equal(unreadCount(phone), 0);

  const welcome = addPhoneMessage(phone, scriptToMessage(welcomeScript(), 1000));
  assert.equal(welcome.added, true);
  phone = welcome.phone;
  assert.equal(unreadCount(phone), 1);
  assert.equal(phone.messages[0]!.replies.length, 2);

  // Doppelte ID wird ignoriert (kein doppelter Badge).
  const again = addPhoneMessage(phone, scriptToMessage(welcomeScript(), 2000));
  assert.equal(again.added, false);
  assert.equal(unreadCount(again.phone), 1);

  // Antworten: eingehende Nachricht wird gelesen und beantwortet, Antwort erscheint als eigene Nachricht.
  const answered = answerPhoneMessage(phone, welcome.phone.messages[0]!.id, 'r1', 3000);
  assert.equal(answered.answered, true);
  assert.equal(unreadCount(answered.phone), 0);
  assert.equal(answered.phone.messages.length, 2);
  assert.equal(answered.phone.messages[1]!.from, 'player');
  assert.equal(answered.phone.messages[1]!.text, 'Alles klar, Mara.');
  // Zweite Antwort auf dieselbe Nachricht geht nicht.
  const second = answerPhoneMessage(answered.phone, welcome.phone.messages[0]!.id, 'r2', 4000);
  assert.equal(second.answered, false);

  // Thread lesen setzt alle eingehenden Nachrichten auf gelesen.
  const two = addPhoneMessage(answered.phone, scriptToMessage(missionStartedScripts('delivery')[0]!, 5000)).phone;
  assert.equal(unreadCount(two), 1);
  const read = markThreadRead(two, 'mara');
  assert.equal(unreadCount(read), 0);
});

test('Mission, Story, Wohnung und NPC-Tipp liefern Nachrichten mit Antworten', () => {
  const started = missionStartedScripts('delivery');
  assert.equal(started.length, 1);
  assert.equal(started[0]!.senderName, 'Mara');
  assert.ok(started[0]!.text.includes('Nachtkurier'));
  assert.equal(started[0]!.replies?.length, 2);

  for (const id of ['race', 'escape', 'delivery', 'shadow', 'heist'] as const) {
    assert.ok(missionStartedScripts(id).length >= 1, `Start-Nachricht fehlt für ${id}`);
    assert.ok(missionCompletedScripts(id).length >= 1, `Abschluss-Nachricht fehlt für ${id}`);
  }
  assert.equal(missionStartedScripts('race')[0]!.senderName, 'Tarek');

  const chapter = storyChapterScript(1);
  assert.ok(chapter);
  assert.ok(chapter!.text.includes('Kapitel 2'));
  assert.equal(storyChapterScript(0), null);
  assert.ok(storyChapterScript(2)!.text.includes('Kapitel 3'));

  const house = safehouseBoughtScript('bude-eisenkai', 'Bude am Eisenkai');
  assert.equal(house.senderName, 'Herr Brandt');
  assert.ok(house.text.includes('Bude am Eisenkai'));

  const tip = npcTipScript('lena', 'Lena Kowalski', 'Kiez-Tipp', 'Hinter der Kneipe liegt ein Paket.');
  assert.equal(tip.threadId, 'lena');
  assert.ok(tip.text.includes('Kiez-Tipp'));
});

test('Kontakte und Transaktionen werden ohne Dubletten gespeichert', () => {
  let phone = createDefaultPhoneSave();
  const first = addPhoneContact(phone, {
    id: 'mara',
    name: 'Mara Vogt',
    role: 'Barista',
    info: 'Auftraggeberin',
  });
  assert.equal(first.added, true);
  phone = first.phone;
  assert.equal(addPhoneContact(phone, { id: 'mara', name: 'Mara', role: '', info: '' }).added, false);

  const tx = addPhoneTransaction(phone, {
    id: 'tx:1',
    label: 'Autohaus: Verkauf',
    amount: 600,
    at: 1000,
    kind: 'sale',
  });
  assert.equal(tx.added, true);
  phone = tx.phone;
  // Neueste zuerst.
  const tx2 = addPhoneTransaction(phone, {
    id: 'tx:2',
    label: 'Imbiss: Hotdog',
    amount: -15,
    at: 2000,
    kind: 'purchase',
  });
  assert.equal(tx2.added, true);
  phone = tx2.phone;
  assert.equal(phone.transactions[0]!.label, 'Imbiss: Hotdog');
  assert.equal(phone.transactions[0]!.amount, -15);
  assert.equal(addPhoneTransaction(phone, { id: 'tx:2', label: 'Doppelt', amount: -5, at: 3000, kind: 'other' }).added, false);
  assert.equal(addPhoneTransaction(phone, { id: 'tx:0', label: 'Null', amount: 0, at: 3000, kind: 'other' }).added, false);
});

test('Wegpunkt: Kartentipp wird zu Weltkoordinaten und zurück', () => {
  assert.deepEqual(mapTapToWorld(0.5, 0.5), { x: 0, z: 0 });
  assert.deepEqual(mapTapToWorld(0, 0), { x: -PHONE_MAP_SPAN / 2, z: -PHONE_MAP_SPAN / 2 });
  assert.deepEqual(mapTapToWorld(1, 1), { x: PHONE_MAP_SPAN / 2, z: PHONE_MAP_SPAN / 2 });
  // Außerhalb wird begrenzt.
  assert.deepEqual(mapTapToWorld(-1, 2), mapTapToWorld(0, 1));

  assert.deepEqual(worldToMapPercent(0, 0), { left: 50, top: 50 });
  assert.deepEqual(worldToMapPercent(-800, 800), { left: 0, top: 100 });

  const phone = setPhoneWaypoint(createDefaultPhoneSave(), { x: 120, z: -40, label: 'Mission: Nachtkurier' });
  assert.deepEqual(phone.waypoint, { x: 120, z: -40, label: 'Mission: Nachtkurier' });
  assert.equal(setPhoneWaypoint(phone, null).waypoint, null);
});

test('Auto rufen: leere Garage, Wunschauto, nächstgelegene Straße und Ausweichauto', () => {
  const nodes = [
    { x: 0, z: 0 },
    { x: 100, z: 0 },
    { x: 100, z: 100 },
  ];
  const empty = planCarCall([], null, 10, 10, nodes);
  assert.equal(empty.ok, false);
  if (!empty.ok) {
    assert.equal(empty.reason, 'empty');
    assert.ok(empty.message.includes('Garage'));
  }

  const owned = [START_OWNED_VEHICLE, 'viperaRS'];
  const plan = planCarCall(owned, 'viperaRS', 92, 7, nodes);
  assert.equal(plan.ok, true);
  if (plan.ok) {
    assert.equal(plan.specId, 'viperaRS');
    assert.equal(plan.specName, VEHICLE_SPECS.viperaRS!.name);
    assert.equal(plan.x, 100);
    assert.equal(plan.z, 0);
    assert.ok(plan.distance > 10.5 && plan.distance < 10.7, `Distanz unerwartet: ${plan.distance}`);
    // Auto schaut in Richtung Spieler (heading = atan2(dx, dz)).
    assert.ok(Math.abs(plan.heading - Math.atan2(92 - 100, 7 - 0)) < 1e-6);
  }

  // Unbekanntes Wunschauto → letztes Garagenauto.
  const fallback = planCarCall(owned, 'gibt-es-nicht', 0, 0, nodes);
  assert.equal(fallback.ok, true);
  if (fallback.ok) {
    assert.equal(fallback.specId, 'viperaRS');
    assert.equal(fallback.x, 0);
    assert.equal(fallback.heading, 0);
  }

  const noRoad = planCarCall(owned, null, 0, 0, []);
  assert.equal(noRoad.ok, false);
  if (!noRoad.ok) assert.equal(noRoad.reason, 'no-road');
  assert.ok(PHONE_CAR_CALL_DELAY_MS >= 1000);
});

test('Sanitize bereinigt kaputte Handy-Daten', () => {
  const cleaned = sanitizePhoneSave({
    messages: [
      { id: 'a', threadId: 'mara', from: 'contact', senderName: 'Mara', text: 'Hallo', at: 5, read: false, replies: [{ id: 'r1', label: 'Hi' }], answeredReplyId: 'r1' },
      { id: 'a', threadId: 'mara', from: 'contact', senderName: 'Mara', text: 'Doppelt', at: 6, read: false },
      { id: 'b', threadId: 7, from: 'quatsch', senderName: '', text: 'Text', at: -3, read: 'ja', answeredReplyId: 'r9' },
      { id: '', text: 'ohne id' },
      'kaputt',
    ],
    contacts: [{ id: 'lena', name: 'Lena', role: 'Studentin', info: 'Tipp' }, { id: 'lena', name: 'Doppelt' }, { name: 'Ohne ID' }],
    waypoint: { x: 'kaputt', z: 5 },
    transactions: [{ id: 't1', label: 'Kauf', amount: -20.4, at: 10, kind: 'purchase' }],
  });
  assert.equal(cleaned.messages.length, 2);
  assert.equal(cleaned.messages[0]!.answeredReplyId, 'r1');
  assert.equal(cleaned.messages[1]!.read, false);
  assert.equal(cleaned.messages[1]!.answeredReplyId, null);
  assert.equal(cleaned.messages[1]!.at, 0);
  assert.equal(cleaned.contacts.length, 1);
  assert.equal(cleaned.waypoint, null);
  assert.equal(cleaned.transactions.length, 1);
  assert.equal(cleaned.transactions[0]!.amount, -20);
  assert.deepEqual(sanitizePhoneSave(null), createDefaultPhoneSave());
});

test('Spielstand speichert Handy additiv und alte Spielstände laden weiter', () => {
  const storage = memoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  assert.deepEqual(save.state.phone, createDefaultPhoneSave());

  save.updatePhone({
    messages: [scriptToMessage(welcomeScript(), 1000), scriptToMessage(missionStartedScripts('delivery')[0]!, 2000)],
    contacts: [{ id: 'mara', name: 'Mara Vogt', role: 'Barista', info: 'Auftraggeberin' }],
    waypoint: { x: 12, z: -34, label: 'Wegpunkt (12, -34)' },
    transactions: [{ id: 'tx:1', label: 'Autohaus: Verkauf', amount: 600, at: 3000, kind: 'sale' }],
  });
  assert.equal(save.save('phone'), true);
  const raw = JSON.parse(storage.data.get(SAVE_KEY)!) as { version?: number; phone?: unknown };
  assert.equal(raw.version, 3);
  assert.ok(raw.phone);

  const again = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(again.status, 'ok');
  assert.equal(again.state.phone.messages.length, 2);
  assert.equal(again.state.phone.contacts[0]!.name, 'Mara Vogt');
  assert.deepEqual(again.state.phone.waypoint, { x: 12, z: -34, label: 'Wegpunkt (12, -34)' });
  assert.equal(again.state.phone.transactions[0]!.amount, 600);

  // Version-1-Spielstand ohne phone-Feld lädt weiter und bekommt leere Handy-Daten.
  const oldSave = {
    version: 1,
    savedAt: 500,
    player: { x: 5, z: 6, heading: 0, health: 90, armor: 0, cash: 123, stamina: 80 },
    missions: { completed: [], failed: [], active: null },
    settings: { preset: 'low' },
  };
  const oldStorage = memoryStorage({ [SAVE_KEY]: JSON.stringify(oldSave) });
  const oldManager = new SaveManager({ storage: oldStorage, now: () => 1000, browserTimer: false });
  assert.equal(oldManager.status, 'ok');
  assert.equal(oldManager.state.player.cash, 123);
  assert.deepEqual(oldManager.state.phone, createDefaultPhoneSave());
});

test('Kapitel 4-8: neue Kontakte Ida und Vince, Kapitel-Nachrichten und Story-Missions-SMS', () => {
  assert.equal(PHONE_STORY_CONTACTS.ida.name, 'Kommissarin Ida Kern');
  assert.equal(PHONE_STORY_CONTACTS.vince.name, 'Vince Marlow');
  assert.equal(PHONE_STORY_CONTACTS.ida.role.includes('Altstadt'), true);
  assert.equal(PHONE_STORY_CONTACTS.vince.role.includes('Neon Strip'), true);

  const ch4 = storyChapterScript(3)!;
  assert.ok(ch4.text.includes('Kapitel 4'));
  assert.equal(ch4.threadId, 'ida');
  const ch5 = storyChapterScript(4)!;
  assert.ok(ch5.text.includes('Kapitel 5'));
  assert.equal(ch5.threadId, 'vince');
  const ch6 = storyChapterScript(5)!;
  assert.ok(ch6.text.includes('Kapitel 6'));
  assert.equal(ch6.threadId, 'ida');
  const ch7 = storyChapterScript(6)!;
  assert.ok(ch7.text.includes('Kapitel 7'));
  assert.equal(ch7.threadId, 'ida');
  const ch8 = storyChapterScript(7)!;
  assert.ok(ch8.text.includes('Kapitel 8'));
  assert.equal(ch8.threadId, 'ida');
  const end = storyChapterScript(8)!;
  assert.equal(end.id, 'm:chapter:ende');
  assert.equal(storyChapterScript(9), null);

  const missions = [
    'ch4-fluesterpost',
    'ch4-kalte-spur',
    'ch4-fussjagd',
    'ch4-motorradjagd',
    'ch4-schrotflinte',
    'ch4-anklage',
    'ch5-casino-glueck',
    'ch5-neon-rennen',
    'ch5-vince-auftrag',
    'ch5-verrat',
    'ch5-fahndungsspitze',
    'ch5-doppelspiel',
    'ch6-stadion-sturm',
    'ch6-kronenturm',
    'ch6-heli-flucht',
    'ch6-lagunenflucht',
    'ch6-letzte-entscheidung',
    'ch7-verfolgung',
    'ch7-einbruch',
    'ch7-flucht',
    'ch8-fahndung',
    'ch8-showdown',
  ] as const;
  for (const id of missions) {
    const start = storyMissionStartedScripts(id);
    const done = storyMissionCompletedScripts(id);
    assert.equal(start.length, 1, `Start-SMS fehlt für ${id}`);
    assert.equal(done.length, 1, `Abschluss-SMS fehlt für ${id}`);
    assert.ok(start[0]!.senderName.length > 0);
    assert.ok(done[0]!.text.includes('Belohnung'));
    assert.ok((start[0]!.replies?.length ?? 0) >= 1);
    assert.ok((done[0]!.replies?.length ?? 0) >= 1);
  }
  // Schrotflinte und Fahrzeug-Freischaltung stehen in der Abschluss-SMS.
  assert.ok(storyMissionCompletedScripts('ch4-schrotflinte')[0]!.text.includes('Schrotflinte'));
  assert.ok(storyMissionCompletedScripts('ch4-motorradjagd')[0]!.text.includes('Road Rebel'));
});


test('Neue Apps: Notizen, Galerie, Radio und Anrufliste werden im Handy-Zustand gespeichert', () => {
  let phone = createDefaultPhoneSave();
  assert.deepEqual(phone.notes, []);
  assert.deepEqual(phone.photos, []);
  assert.deepEqual(phone.radio, { stationIndex: -1, muted: false });
  assert.deepEqual(phone.calls, []);

  const note = addPhoneNote(phone, { id: 'note:1', text: '  Treffpunkt Kino  ', at: 100 });
  assert.equal(note.added, true);
  phone = note.phone;
  assert.equal(phone.notes[0]!.text, 'Treffpunkt Kino');
  assert.equal(addPhoneNote(phone, { id: 'note:2', text: '   ', at: 200 }).added, false);
  assert.equal(deletePhoneNote(phone, 'note:1').notes.length, 0);

  const photo = addPhonePhoto(phone, {
    id: 'photo:1',
    at: 300,
    label: 'Foto 1',
    data: 'data:image/jpeg;base64,AAAA',
  });
  assert.equal(photo.added, true);
  phone = photo.phone;
  assert.equal(phone.photos[0]!.label, 'Foto 1');
  assert.equal(addPhonePhoto(phone, { id: 'photo:2', at: 400, label: 'Kalt', data: 'javascript:boom' }).phone.photos[0]!.data, null);
  assert.equal(deletePhonePhoto(phone, 'photo:1').photos.length, 0);

  phone = setPhoneRadio(phone, { stationIndex: 2, muted: true });
  assert.deepEqual(phone.radio, { stationIndex: 2, muted: true });
  assert.equal(setPhoneRadio(phone, { stationIndex: 99, muted: false }).radio.stationIndex, -1);

  const call = addPhoneCallRecord(phone, { id: 'call:1', callerId: 'mara', callerName: 'Mara Vogt', at: 500, durationSec: 12 });
  assert.equal(call.added, true);
  assert.equal(call.phone.calls[0]!.callerName, 'Mara Vogt');
  assert.equal(addPhoneCallRecord(call.phone, { id: 'call:1', callerId: 'mara', callerName: 'Mara Vogt', at: 500, durationSec: 12 }).added, false);

  // Sanitize bereinigt kaputte neue Felder additiv.
  const cleaned = sanitizePhoneSave({
    notes: [{ id: 'n1', text: 'Hallo', at: 5 }, { id: 'n1', text: 'doppelt' }, { id: '', text: 'x' }, 'kaputt'],
    photos: [{ id: 'p1', at: 5, label: 'Foto', data: 'data:image/png;base64,AA' }, { id: 'p2', data: 'http://böse' }],
    radio: { stationIndex: 7, muted: 'ja' },
    calls: [{ id: 'c1', callerId: 'mara', callerName: 'Mara', at: 10, durationSec: -5 }, { id: 'c2' }],
  });
  assert.equal(cleaned.notes.length, 1);
  assert.equal(cleaned.photos.length, 2);
  assert.equal(cleaned.photos[1]!.data, null);
  assert.deepEqual(cleaned.radio, { stationIndex: -1, muted: false });
  assert.equal(cleaned.calls.length, 1);
  assert.equal(cleaned.calls[0]!.durationSec, 0);
});

test('Neue Handy-Daten landen im Spielstand (additiv, alte Stände bleiben lesbar)', () => {
  const storage = memoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  save.updatePhone({
    notes: [{ id: 'note:1', text: 'Geheimcode GELD', at: 100 }],
    photos: [{ id: 'photo:1', at: 200, label: 'Foto 1', data: 'data:image/jpeg;base64,AAAA' }],
    radio: { stationIndex: 1, muted: true },
    calls: [{ id: 'call:1', callerId: 'mara', callerName: 'Mara Vogt', at: 300, durationSec: 9 }],
  });
  assert.equal(save.save('phone'), true);
  const raw = JSON.parse(storage.data.get(SAVE_KEY)!) as { version?: number; phone?: Record<string, unknown> };
  assert.equal(raw.version, 3);
  assert.equal((raw.phone?.notes as unknown[]).length, 1);
  assert.equal((raw.phone?.photos as unknown[]).length, 1);
  assert.deepEqual(raw.phone?.radio, { stationIndex: 1, muted: true });
  assert.equal((raw.phone?.calls as unknown[]).length, 1);

  const again = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(again.status, 'ok');
  assert.equal(again.state.phone.notes[0]!.text, 'Geheimcode GELD');
  assert.equal(again.state.phone.photos[0]!.data, 'data:image/jpeg;base64,AAAA');
  assert.deepEqual(again.state.phone.radio, { stationIndex: 1, muted: true });
  assert.equal(again.state.phone.calls[0]!.durationSec, 9);

  // Alter Stand ohne neue Handy-Felder bekommt leere Standardwerte.
  const oldStorage = memoryStorage({ [SAVE_KEY]: JSON.stringify({ version: 3, savedAt: 1, phone: { messages: [], contacts: [] } }) });
  const oldManager = new SaveManager({ storage: oldStorage, now: () => 1000, browserTimer: false });
  assert.equal(oldManager.status, 'ok');
  assert.deepEqual(oldManager.state.phone.notes, []);
  assert.deepEqual(oldManager.state.phone.photos, []);
  assert.deepEqual(oldManager.state.phone.radio, { stationIndex: -1, muted: false });
  assert.deepEqual(oldManager.state.phone.calls, []);
});

test('Anrufablauf: Klingeln, Abnehmen nach kurzer Zeit, Untertitel laufen, Auflegen', () => {
  assert.ok(PHONE_CALL_CHARACTERS.some((c) => c.id === 'mara'));
  assert.ok(PHONE_CALL_CHARACTERS.some((c) => c.id === 'hannes'));
  const lines = ['Hinweis eins.', 'Hinweis zwei.'];
  let call = startPhoneCall('mara', 'Mara Vogt', lines, 1000);
  assert.equal(call.phase, 'ringing');
  assert.equal(call.connectedAt, null);
  // Vor Ablauf der Klingelzeit klingelt es weiter.
  call = advancePhoneCall(call, 1000 + PHONE_CALL_RING_MS - 1);
  assert.equal(call.phase, 'ringing');
  // Nach kurzem Klingeln nimmt die Figur ab.
  call = advancePhoneCall(call, 1000 + PHONE_CALL_RING_MS);
  assert.equal(call.phase, 'connected');
  assert.equal(call.connectedAt, 1000 + PHONE_CALL_RING_MS);
  assert.equal(call.subtitles[call.subtitleIndex], 'Hinweis eins.');
  // Untertitel wechseln weiter.
  const later = advancePhoneCall(call, call.connectedAt! + PHONE_CALL_SUBTITLE_MS);
  assert.equal(later.subtitleIndex, 1);
  assert.equal(later.subtitles[later.subtitleIndex], 'Hinweis zwei.');
  const looped = advancePhoneCall(call, call.connectedAt! + PHONE_CALL_SUBTITLE_MS * 2);
  assert.equal(looped.subtitleIndex, 0);
  // Auflegen beendet den Anruf und die Dauer wird berechnet.
  const ended = endPhoneCall(call, call.connectedAt! + 5200);
  assert.equal(ended.phase, 'ended');
  assert.equal(phoneCallDurationSec(ended, 999999), 5);
  assert.equal(endPhoneCall(ended, 100000).endedAt, ended.endedAt);
});

test('Story-Figuren geben je nach Fortschritt unterschiedliche Anruf-Hinweise', () => {
  for (const character of PHONE_CALL_CHARACTERS) {
    const early = callHintsFor(character.id, { chapterIndex: 0, finished: false });
    const mid = callHintsFor(character.id, { chapterIndex: 4, finished: false });
    const late = callHintsFor(character.id, { chapterIndex: 7, finished: false });
    assert.ok(early.length >= 2, `frühe Hinweise fehlen für ${character.id}`);
    assert.ok(mid.length >= 2);
    assert.ok(late.length >= 2);
    assert.notDeepEqual(early, mid);
    assert.notDeepEqual(mid, late);
  }
  // Unbekannte Figur fällt auf Mara zurück.
  assert.deepEqual(callHintsFor('gibt-es-nicht', { chapterIndex: 0, finished: false }), callHintsFor('mara', { chapterIndex: 0, finished: false }));
});

test('SMS aus vorgegebenen Optionen verschickt und beantwortet, Bank-Überweisung wird geprüft', () => {
  let phone = createDefaultPhoneSave();
  const options = phoneSmsOptions('mara');
  assert.ok(options.length >= 2);
  assert.ok(options.includes('Bin unterwegs.'));
  assert.ok(phoneSmsOptions('ida').some((text) => text.includes('Hinweis')));

  const sent = sendPhoneSms(phone, 'mara', 'Mara Vogt', 'Bin unterwegs.', 5000);
  assert.equal(sent.sent, true);
  phone = sent.phone;
  assert.equal(phone.messages.length, 2);
  assert.equal(phone.messages[0]!.from, 'player');
  assert.equal(phone.messages[0]!.text, 'Bin unterwegs.');
  assert.equal(phone.messages[1]!.from, 'contact');
  assert.ok(phone.messages[1]!.text.length > 0);
  assert.equal(sendPhoneSms(phone, 'mara', 'Mara Vogt', '   ', 6000).sent, false);

  assert.equal(validateBankTransfer(500, 50, 'mara').ok, true);
  assert.equal(validateBankTransfer(500, 0, 'mara').ok, false);
  assert.equal(validateBankTransfer(500, 900, 'mara').reason, 'funds');
  assert.equal(validateBankTransfer(500, 50, '').reason, 'recipient');
});

test('Spieltasten werden bei offenem Handy blockiert, ESC/H bleiben frei', () => {
  for (const code of ['KeyE', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'Space', 'Tab', 'ArrowUp']) {
    assert.equal(isGameKeyBlockedWhilePhoneOpen(code), true, `${code} muss blockiert sein`);
  }
  assert.equal(isGameKeyBlockedWhilePhoneOpen('Escape'), false);
  assert.equal(isGameKeyBlockedWhilePhoneOpen('KeyH'), false);
  assert.equal(isGameKeyBlockedWhilePhoneOpen('KeyM'), true);
});
