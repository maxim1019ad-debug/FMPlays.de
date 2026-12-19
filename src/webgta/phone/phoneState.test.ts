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
  addPhoneContact,
  addPhoneMessage,
  addPhoneTransaction,
  answerPhoneMessage,
  createDefaultPhoneSave,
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

test('Handy hat alle neun Apps', () => {
  const ids = PHONE_APPS.map((app) => app.id);
  assert.deepEqual(ids, ['map', 'missions', 'gangs', 'messages', 'car', 'contacts', 'settings', 'bank', 'notruf']);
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
