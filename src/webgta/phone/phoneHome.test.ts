import assert from 'node:assert/strict';
import test from 'node:test';
import { SAVE_KEY, SaveManager, createDefaultSave, type StorageLike } from '../save/SaveManager';
import { addPhoneMessage, createDefaultPhoneSave, sanitizePhoneSave, scriptToMessage, welcomeScript, type PhoneSave } from './phoneState';
import {
  buildPhoneBadges,
  buildPhoneHomePages,
  buildPhoneNotifications,
  buildPhoneSearchEntries,
  dismissPhoneNotification,
  movePhoneApp,
  pinPhoneApp,
  searchPhoneEntries,
  unpinPhoneApp,
  visiblePhoneNotifications,
} from './phoneHome';
import { createDefaultDailyTasksSave } from '../daily/dailyTasks';
import { createDefaultHomeLifeSave } from '../gameplay/homeLifeData';
import { createRaceChampionshipState } from '../tournaments/tournamentData';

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

test('Startseite hat Ordnung: Wichtig zuerst, dann Geld & Arbeit, Freizeit & Wohnen, hinten Seltenes', () => {
  const pages = buildPhoneHomePages(createDefaultPhoneSave());
  assert.deepEqual(pages.map((page) => page.title), ['Wichtig', 'Geld & Arbeit', 'Freizeit & Wohnen', 'Seltenes']);
  assert.deepEqual(pages[0]!.apps.map((app) => app.id), ['map', 'missions', 'messages', 'car']);
  assert.ok(pages[1]!.apps.some((app) => app.id === 'bank'));
  assert.ok(pages[2]!.apps.some((app) => app.id === 'home'));
  assert.equal(pages[3]!.apps.some((app) => app.id === 'settings'), true);
  const all = pages.flatMap((page) => page.apps.map((app) => app.id));
  assert.equal(new Set(all).size, 22);
});

test('Suche findet Apps und Inhalte und springt zum Eintrag (Miete, Kredit, Fisch, Tagesaufgabe)', () => {
  const save = createDefaultSave(1000);
  save.safehouses.owned = ['bude-eisenkai'];
  save.homeLife = {
    ...createDefaultHomeLifeSave(),
    rent: { 'bude-eisenkai': { day: 1, status: 'mahnung', lastDay: 2, overdue: 1 } },
  };
  save.dailyTasks = {
    ...createDefaultDailyTasksSave(),
    day: 1,
    tasks: [
      { id: 'fish2', progress: 2, done: true },
      { id: 'tow3', progress: 1, done: false },
    ],
  };
  save.phone = addPhoneMessage(save.phone, {
    id: 'm:test-miete',
    threadId: 'mara',
    from: 'contact',
    senderName: 'Mara',
    text: 'Die Miete für die Bude ist offen.',
    at: 1000,
    read: false,
    replies: [],
    answeredReplyId: null,
  }).phone;
  const entries = buildPhoneSearchEntries({
    save,
    policeFines: [{ id: 'f1', reason: 'Blitzer', amount: 80, paid: false }],
    leisure: {
      fishCount: 1,
      caught: 1,
      recent: [{ name: 'Hecht', kg: 2.4 }],
      places: [],
    },
  });

  const miete = searchPhoneEntries(entries, 'Miete');
  assert.ok(miete.some((hit) => hit.app === 'home' && hit.kind === 'app'));
  const house = miete.find((hit) => hit.anchor?.kind === 'house');
  assert.ok(house, 'Miete-Treffer springt zur Wohnung');
  assert.equal(house!.anchor!.id, 'bude-eisenkai');

  const kredit = searchPhoneEntries(entries, 'Kredit');
  assert.ok(kredit.some((hit) => hit.app === 'bank' && hit.kind === 'content'));

  const fisch = searchPhoneEntries(entries, 'Fisch');
  assert.ok(fisch.some((hit) => hit.app === 'missions' && hit.anchor?.kind === 'section' && hit.anchor.id === 'leisure'));
  assert.ok(fisch.some((hit) => hit.app === 'daily' && hit.anchor?.kind === 'task' && hit.anchor.id === 'fish2'));

  const tag = searchPhoneEntries(entries, 'Tagesaufgabe');
  assert.ok(tag.some((hit) => hit.app === 'daily' && hit.kind === 'app'));
  assert.ok(tag.some((hit) => hit.app === 'daily' && hit.anchor?.kind === 'task'));
  assert.equal(tag.some((hit) => hit.app === 'daily' && hit.anchor?.kind === 'task' && hit.title === 'Abschleppdienst'), true);

  const message = searchPhoneEntries(entries, 'Miete offen').find((hit) => hit.app === 'messages');
  assert.ok(message?.threadId === 'mara' || searchPhoneEntries(entries, 'Mara').some((hit) => hit.threadId === 'mara'));
  assert.equal(searchPhoneEntries(entries, '   ').length, 0);
});

test('Anheften und Verschieben speichert die Ordnung im Spielstand', () => {
  let phone: PhoneSave = createDefaultPhoneSave();
  phone = pinPhoneApp(phone, 'bank');
  phone = pinPhoneApp(phone, 'home');
  assert.deepEqual(phone.pinnedApps, ['bank', 'home']);
  let pages = buildPhoneHomePages(phone);
  assert.deepEqual(pages[0]!.apps.map((app) => app.id), ['map', 'missions', 'messages', 'car', 'bank', 'home']);

  // Verschieben innerhalb der angehefteten Apps.
  phone = movePhoneApp(phone, 'home', -1);
  assert.deepEqual(phone.pinnedApps, ['home', 'bank']);
  // Feste Wichtig-Apps bleiben vorn.
  const same = movePhoneApp(phone, 'home', -1);
  assert.equal(same, phone);
  // Lösen entfernt nur die Anheftung.
  phone = unpinPhoneApp(phone, 'home');
  assert.deepEqual(phone.pinnedApps, ['bank']);

  // Innerhalb der Themenseite verschieben (Bank vor Tagesaufgaben), auch wenn sie angeheftet ist.
  phone = movePhoneApp(phone, 'bank', -1, 'work');
  pages = buildPhoneHomePages(phone);
  const work = pages.find((page) => page.id === 'work')!;
  assert.equal(work.apps[0]!.id, 'bank');
  assert.equal(work.apps[1]!.id, 'daily');
  assert.ok((phone.appOrder ?? []).length >= 22);
  assert.ok((phone.appOrder ?? []).indexOf('bank') < (phone.appOrder ?? []).indexOf('daily'));

  const storage = memoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  save.updatePhone({ pinnedApps: phone.pinnedApps, appOrder: phone.appOrder });
  save.save('phone');
  const again = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(again.status, 'ok');
  assert.deepEqual(again.state.phone.pinnedApps, ['bank']);
  assert.ok((again.state.phone.appOrder ?? []).indexOf('bank') < (again.state.phone.appOrder ?? []).indexOf('daily'));

  // Alter Spielstand ohne neue Felder bleibt gültig und startet mit leerer Startseiten-Ordnung.
  const old = sanitizePhoneSave({ messages: [] });
  assert.deepEqual(old.pinnedApps, []);
  assert.deepEqual(old.appOrder, []);
  assert.deepEqual(old.dismissedNotifications, []);
  const raw = JSON.parse(storage.data.get(SAVE_KEY)!) as { phone?: { pinnedApps?: string[] } };
  assert.deepEqual(raw.phone?.pinnedApps, ['bank']);
});

test('Benachrichtigungen zählen Nachricht, Tagesaufgabe, Miete, Bußgeld und Turnierstart', () => {
  const save = createDefaultSave(1000);
  save.phone = addPhoneMessage(createDefaultPhoneSave(), scriptToMessage(welcomeScript(), 1000)).phone;
  save.phone = addPhoneMessage(save.phone, {
    id: 'm:test-zwei',
    threadId: 'mara',
    from: 'contact',
    senderName: 'Mara',
    text: 'Noch eine Nachricht.',
    at: 2000,
    read: false,
    replies: [],
    answeredReplyId: null,
  }).phone;
  save.safehouses.owned = ['bude-eisenkai'];
  save.homeLife = {
    ...createDefaultHomeLifeSave(),
    rent: { 'bude-eisenkai': { day: 1, status: 'mahnung', lastDay: 2, overdue: 1 } },
  };
  save.dailyTasks = {
    ...createDefaultDailyTasksSave(),
    day: 1,
    tasks: [{ id: 'fish2', progress: 2, done: true }],
  };
  save.tournaments = {
    racing: { ...createRaceChampionshipState(0), registered: true },
    shooting: null,
    fishing: null,
    festivals: null,
    trophies: [],
    totalEarned: 0,
  };
  const fines = [
    { id: 'f1', reason: 'Blitzer', amount: 80, paid: false },
    { id: 'f2', reason: 'Parken', amount: 25, paid: false },
    { id: 'f3', reason: 'Alt', amount: 40, paid: true },
  ];
  const source = { save, policeFines: fines };

  const badges = buildPhoneBadges(source);
  assert.equal(badges.messages, 2);
  assert.equal(badges.daily, 1);
  assert.equal(badges.home, 1);
  assert.equal(badges.polizei, 2);
  assert.equal(badges.turniere, 1);

  const notifications = buildPhoneNotifications(source);
  assert.equal(notifications.length, 5);
  assert.ok(notifications.some((entry) => entry.app === 'messages' && entry.count === 2));
  assert.ok(notifications.some((entry) => entry.app === 'daily' && /Tagesaufgabe/.test(entry.title)));
  assert.ok(notifications.some((entry) => entry.app === 'home' && entry.title === 'Miete offen'));
  assert.ok(notifications.some((entry) => entry.app === 'polizei' && entry.count === 2));
  assert.ok(notifications.some((entry) => entry.app === 'turniere' && entry.title === 'Turnierstart'));

  // Wegwischen blendet die Meldung aus; Badge bleibt als Erinnerung, neue Lage erscheint wieder.
  const messagesId = notifications.find((entry) => entry.app === 'messages')!.id;
  const dismissed = dismissPhoneNotification(save.phone, messagesId);
  assert.ok((dismissed.dismissedNotifications ?? []).includes(messagesId));
  const nextSource = { save: { ...save, phone: dismissed }, policeFines: fines };
  assert.equal(visiblePhoneNotifications(nextSource).some((entry) => entry.id === messagesId), false);
  assert.equal(visiblePhoneNotifications(nextSource).length, 4);
  assert.equal(buildPhoneBadges(nextSource).messages, 2);

  const withNewMessage = {
    ...save,
    phone: addPhoneMessage(dismissed, {
      id: 'm:test-drei',
      threadId: 'mara',
      from: 'contact',
      senderName: 'Mara',
      text: 'Dritte Nachricht.',
      at: 3000,
      read: false,
      replies: [],
      answeredReplyId: null,
    }).phone,
  };
  const newId = buildPhoneNotifications({ save: withNewMessage, policeFines: fines }).find((entry) => entry.app === 'messages')!.id;
  assert.notEqual(newId, messagesId);
  assert.equal(visiblePhoneNotifications({ save: withNewMessage, policeFines: fines }).some((entry) => entry.id === newId), true);
});

test('Handy-Speicherung: alte Einstellungen ohne neue Felder bleiben lesbar, neue Ordnung wird gespeichert', () => {
  const storage = memoryStorage();
  const oldSave = {
    version: 1,
    savedAt: 500,
    player: { x: 5, z: 6, heading: 0, health: 90, armor: 0, cash: 123, stamina: 80 },
    missions: { completed: [], failed: [], active: null },
    settings: { preset: 'low' },
    phone: {
      messages: [],
      contacts: [],
      waypoint: null,
      transactions: [],
      notes: [],
      photos: [],
      radio: { stationIndex: -1, muted: false },
      calls: [],
    },
  };
  const oldManager = new SaveManager({
    storage: memoryStorage({ [SAVE_KEY]: JSON.stringify(oldSave) }),
    now: () => 1000,
    browserTimer: false,
  });
  assert.equal(oldManager.status, 'ok');
  assert.deepEqual(oldManager.state.phone, createDefaultPhoneSave());

  const manager = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  const phone = pinPhoneApp(dismissPhoneNotification(createDefaultPhoneSave(), 'daily:1:1'), 'bank');
  manager.updatePhone({
    pinnedApps: phone.pinnedApps,
    appOrder: ['bank', 'daily'],
    dismissedNotifications: phone.dismissedNotifications,
  });
  assert.equal(manager.save('phone'), true);
  const reloaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.deepEqual(reloaded.state.phone.pinnedApps, ['bank']);
  assert.deepEqual((reloaded.state.phone.appOrder ?? []).slice(0, 2), ['bank', 'daily']);
  assert.deepEqual(reloaded.state.phone.dismissedNotifications ?? [], ['daily:1:1']);
  // Kaputte Werte werden bereinigt.
  const cleaned = sanitizePhoneSave({ pinnedApps: ['bank', 'gibtsnicht', 'bank'], appOrder: 'kaputt', dismissedNotifications: [1, '', 'x'] });
  assert.deepEqual(cleaned.pinnedApps, ['bank']);
  assert.deepEqual(cleaned.appOrder, []);
  assert.deepEqual(cleaned.dismissedNotifications, ['x']);
});
