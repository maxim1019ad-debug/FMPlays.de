/**
 * Handy-Startseite (ab v10.1): Seitenordnung, Anheften/Verschieben,
 * Suche über Apps und Inhalte sowie Benachrichtigungen.
 * Reine Daten/Logik ohne DOM – testbar und additiv im Spielstand.
 */
import type { GameSave } from '../save/SaveManager';
import { DAILY_TASK_DEFS } from '../daily/dailyTasks';
import { SAFEHOUSES } from '../gameplay/safehouseData';
import { tournamentSeasonOfDay } from '../tournaments/tournamentData';
import {
  PHONE_APPS,
  unreadCount,
  type PhoneAppDef,
  type PhoneAppId,
  type PhoneSave,
} from './phoneState';

/* ------------------------------------------------------------------ Seitenordnung */

export const PHONE_IMPORTANT_APPS: readonly PhoneAppId[] = ['map', 'missions', 'messages', 'car'];

export type PhoneHomePageId = 'important' | 'work' | 'leisure' | 'rare';

export interface PhoneHomePageDef {
  id: PhoneHomePageId;
  title: string;
  apps: readonly PhoneAppId[];
}

/** Ordentliche Seiten: Wichtiges zuerst, dann Geld & Arbeit, Freizeit & Wohnen, ganz hinten Seltenes. */
export const PHONE_HOME_PAGE_DEFS: readonly PhoneHomePageDef[] = [
  { id: 'important', title: 'Wichtig', apps: PHONE_IMPORTANT_APPS },
  {
    id: 'work',
    title: 'Geld & Arbeit',
    apps: ['daily', 'bank', 'gangs', 'career', 'polizei'],
  },
  {
    id: 'leisure',
    title: 'Freizeit & Wohnen',
    apps: ['home', 'wardrobe', 'feste', 'turniere', 'album', 'camera', 'radio', 'notes'],
  },
  {
    id: 'rare',
    title: 'Seltenes',
    apps: ['advent', 'contacts', 'notruf', 'settings', 'crashlog'],
  },
];

const APP_BY_ID = new Map<PhoneAppId, PhoneAppDef>(PHONE_APPS.map((app) => [app.id, app]));

export function isPhoneAppId(value: unknown): value is PhoneAppId {
  return typeof value === 'string' && APP_BY_ID.has(value as PhoneAppId);
}

export function isImportantPhoneApp(app: PhoneAppId): boolean {
  return PHONE_IMPORTANT_APPS.includes(app);
}

const DEFAULT_APP_ORDER: readonly PhoneAppId[] = [
  ...PHONE_IMPORTANT_APPS,
  ...PHONE_HOME_PAGE_DEFS.flatMap((page) => page.apps),
];

function cleanAppList(value: unknown): PhoneAppId[] {
  if (!Array.isArray(value)) return [];
  const out: PhoneAppId[] = [];
  for (const item of value) {
    if (!isPhoneAppId(item) || out.includes(item)) continue;
    out.push(item);
  }
  return out;
}

/** Gespeicherte Reihenfolge + noch fehlende Apps in Standardreihenfolge. */
export function normalizedPhoneAppOrder(phone: Pick<PhoneSave, 'appOrder'>): PhoneAppId[] {
  const out = cleanAppList(phone.appOrder ?? []);
  for (const id of DEFAULT_APP_ORDER) {
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

export function normalizedPinnedApps(phone: Pick<PhoneSave, 'pinnedApps'>): PhoneAppId[] {
  return cleanAppList(phone.pinnedApps ?? []);
}

export interface PhoneHomePage {
  id: PhoneHomePageId;
  title: string;
  apps: PhoneAppDef[];
  /** Anzahl der festen Wichtig-Apps am Anfang von Seite 0. */
  fixedCount: number;
}

/** Berechnet die sichtbaren Seiten der Startseite inklusive angehefteter Apps. */
export function buildPhoneHomePages(phone: Pick<PhoneSave, 'pinnedApps' | 'appOrder'>): PhoneHomePage[] {
  const order = normalizedPhoneAppOrder(phone);
  const orderIndex = new Map<PhoneAppId, number>();
  order.forEach((id, index) => orderIndex.set(id, index));
  const pinned = normalizedPinnedApps(phone).filter((id) => !isImportantPhoneApp(id));
  const pages: PhoneHomePage[] = [];

  for (const def of PHONE_HOME_PAGE_DEFS) {
    if (def.id === 'important') {
      const fixed = PHONE_IMPORTANT_APPS.map((id) => APP_BY_ID.get(id)).filter(
        (app): app is PhoneAppDef => app !== undefined,
      );
      const shortcuts = pinned
        .map((id) => APP_BY_ID.get(id))
        .filter((app): app is PhoneAppDef => app !== undefined);
      pages.push({
        id: def.id,
        title: def.title,
        apps: [...fixed, ...shortcuts],
        fixedCount: fixed.length,
      });
      continue;
    }
    const apps = def.apps
      .map((id) => APP_BY_ID.get(id))
      .filter((app): app is PhoneAppDef => app !== undefined)
      .sort((a, b) => (orderIndex.get(a.id) ?? 999) - (orderIndex.get(b.id) ?? 999));
    pages.push({ id: def.id, title: def.title, apps, fixedCount: 0 });
  }
  return pages;
}

/** Heftet eine App an die Startseite (Seite 1, hinter den festen wichtigen Apps). */
export function pinPhoneApp(phone: PhoneSave, appId: PhoneAppId): PhoneSave {
  if (!isPhoneAppId(appId)) return phone;
  const pinned = normalizedPinnedApps(phone);
  if (pinned.includes(appId)) return phone;
  return { ...phone, pinnedApps: [...pinned, appId] };
}

/** Löst die Anheftung wieder; die App bleibt in ihrer Seite. */
export function unpinPhoneApp(phone: PhoneSave, appId: PhoneAppId): PhoneSave {
  const pinned = normalizedPinnedApps(phone);
  if (!pinned.includes(appId)) return phone;
  return { ...phone, pinnedApps: pinned.filter((id) => id !== appId) };
}

/**
 * Verschiebt eine App innerhalb ihres Bereichs (angeheftete Apps auf Seite 1
 * oder Apps innerhalb ihrer Themenseite). Die festen Wichtig-Apps bleiben fest.
 */
export function movePhoneApp(
  phone: PhoneSave,
  appId: PhoneAppId,
  delta: -1 | 1,
  pageId?: PhoneHomePageId,
): PhoneSave {
  if (!isPhoneAppId(appId) || isImportantPhoneApp(appId)) return phone;
  const pages = buildPhoneHomePages(phone);
  const page = pageId
    ? pages.find((entry) => entry.id === pageId)
    : pages.find((entry) => entry.apps.some((app) => app.id === appId));
  if (!page || !page.apps.some((app) => app.id === appId)) return phone;
  const visible = page.apps.map((app) => app.id);
  const index = visible.indexOf(appId);
  const partner = visible[index + delta];
  if (index < 0 || !partner) return phone;
  if (isImportantPhoneApp(partner)) return phone;

  if (page.id === 'important') {
    // Angeheftete Apps: Reihenfolge in pinnedApps tauschen.
    const pinned = normalizedPinnedApps(phone);
    const a = pinned.indexOf(appId);
    const b = pinned.indexOf(partner);
    if (a < 0 || b < 0) return phone;
    const next = [...pinned];
    next[a] = partner;
    next[b] = appId;
    return { ...phone, pinnedApps: next };
  }

  // Themenseite: volle Reihenfolge tauschen, damit die Ordnung gespeichert bleibt.
  const order = normalizedPhoneAppOrder(phone);
  const a = order.indexOf(appId);
  const b = order.indexOf(partner);
  if (a < 0 || b < 0) return phone;
  const next = [...order];
  next[a] = partner;
  next[b] = appId;
  return { ...phone, appOrder: next };
}

/* ------------------------------------------------------------------ Suche */

export interface PhoneSearchAnchor {
  kind: 'section' | 'task' | 'house' | 'note';
  id: string;
}

export interface PhoneSearchEntry {
  id: string;
  kind: 'app' | 'content';
  app: PhoneAppId;
  title: string;
  subtitle: string;
  /** Zusätzliche Suchwörter (klein geschrieben, ohne Umlaute). */
  keywords: string;
  /** Direkter Sprung innerhalb der App (z. B. Thread, Aufgabe, Notiz). */
  threadId?: string;
  anchor?: PhoneSearchAnchor;
}

export interface PhoneSearchSource {
  save: Pick<GameSave, 'phone' | 'safehouses' | 'homeLife' | 'dailyTasks' | 'tournaments' | 'time'>;
  policeFines?: ReadonlyArray<{ id: string; reason: string; amount: number; paid: boolean }> | null;
  leisure?: {
    fishCount: number;
    caught: number;
    recent: ReadonlyArray<{ name: string; kg: number }>;
    places: ReadonlyArray<{ title: string; subtitle: string }>;
  } | null;
}

const APP_KEYWORDS: Readonly<Record<PhoneAppId, string>> = {
  map: 'stadt karte stadtplan wegpunkt marker navigieren navi suche ort orte',
  missions: 'mission missionen auftrag aufträge story landluft job jobs angeln fisch fische fischsammlung freizeit minispiele bowling darts billard arcade',
  gangs: 'bande banden revier reviere respekt gebiet krieg',
  messages: 'nachricht nachrichten sms chat mara kalle brandt ida vince hannes post',
  car: 'auto autos fahrzeug garage rufen anrufen',
  contacts: 'kontakt kontakte nummer telefon anrufen leute bekannte',
  settings: 'einstellung einstellungen ton lautstärke kamera grafik steuerung ducken stimme',
  bank: 'konto kredit sparkonto girokonto tresor immobilie immobilien überweisen umbuchen rate zins zinsen mahnung',
  notruf: 'notruf polizei feuerwehr krankenwagen 110 112',
  polizei: 'polizei bußgeld bussgeld buße strafe haftbefehl anwalt fahndung führerschein verkehrskontrolle auto light licht',
  camera: 'foto fotos bild kamera galerie aufnehmen selfie',
  radio: 'radio sender musik nachrichten pop rock lautstärke',
  notes: 'notiz notizen text merken zettel',
  wardrobe: 'kleidung outfit outfits frisur kleiderschrank anziehen mode',
  ausruestung: 'ausrüstung ausruestung waffe waffen anbauteile visier griff lauf magazin schalldämpfer tarnfarbe weste helm munition munitionstaschen waffenschrank waffenschrank waffenkammer',
  career: 'statistik erfolge erfolg fortschritt zahlen rekorde karriere',
  album: 'album sammlung fotos sammelobjekte',
  advent: 'adventskalender türchen weihnachten geschenk',
  daily: 'tagesaufgabe tagesaufgaben aufgabe aufgaben täglich serie wochenziel rabatt belohnung',
  feste: 'fest feste jahreszeit weihnachten ostern sommer festwertung',
  turniere: 'turnier turniere liga ligen pokal meisterschaft rennen schießen schiessen angeln fischen fisch',
  home: 'wohnung wohnungen haus miete miere möbel umzug alarmanlage zuhause wohnen',
  crashlog: 'fehler fehlerprotokoll protokoll absturz crash log meldung problem',
};

function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function makeSearchEntry(entry: PhoneSearchEntry): PhoneSearchEntry {
  return {
    ...entry,
    keywords: `${entry.title} ${entry.subtitle} ${entry.keywords}`.trim(),
  };
}

/** Baut den Suchindex aus Apps, Handy-Inhalten und Spielstandsdaten. */
export function buildPhoneSearchEntries(source: PhoneSearchSource): PhoneSearchEntry[] {
  const { save } = source;
  const phone = save.phone;
  const entries: PhoneSearchEntry[] = [];

  for (const app of PHONE_APPS) {
    entries.push(
      makeSearchEntry({
        id: `app:${app.id}`,
        kind: 'app',
        app: app.id,
        title: app.label,
        subtitle: app.hint,
        keywords: APP_KEYWORDS[app.id] ?? '',
      }),
    );
  }

  // Nachrichten (direkt in den Thread springen).
  const incoming = phone.messages.filter((message) => message.from !== 'player');
  for (const message of [...incoming].reverse().slice(0, 40)) {
    entries.push(
      makeSearchEntry({
        id: `msg:${message.id}`,
        kind: 'content',
        app: 'messages',
        title: message.senderName,
        subtitle: message.text.slice(0, 90),
        keywords: `nachricht sms chat ${message.read ? '' : 'ungelesen neu'}`,
        threadId: message.threadId,
      }),
    );
  }

  // Kontakte.
  for (const contact of phone.contacts) {
    entries.push(
      makeSearchEntry({
        id: `contact:${contact.id}`,
        kind: 'content',
        app: 'contacts',
        title: contact.name,
        subtitle: [contact.role, contact.info].filter(Boolean).join(' · ').slice(0, 100),
        keywords: 'kontakt nummer anrufen',
      }),
    );
  }

  // Notizen (zur Notiz springen).
  for (const note of phone.notes) {
    entries.push(
      makeSearchEntry({
        id: `note:${note.id}`,
        kind: 'content',
        app: 'notes',
        title: note.text.slice(0, 60),
        subtitle: 'Notiz',
        keywords: 'notiz zettel merken',
        anchor: { kind: 'note', id: note.id },
      }),
    );
  }

  // Wohnungen & offene Miete.
  for (const house of SAFEHOUSES) {
    if (!save.safehouses.owned.includes(house.id)) continue;
    const rent = save.homeLife.rent[house.id];
    const open = rent?.status === 'mahnung' || (rent?.overdue ?? 0) > 0;
    entries.push(
      makeSearchEntry({
        id: `house:${house.id}`,
        kind: 'content',
        app: 'home',
        title: `Miete · ${house.name}`,
        subtitle: open
          ? `Miete offen · Mahnung · ${house.rent} $/Tag`
          : `${house.district} · ${house.rent} $/Tag`,
        keywords: `wohnung miete möbel umzug ${open ? 'offen mahnung' : ''}`,
        anchor: { kind: 'house', id: house.id },
      }),
    );
  }

  // Tagesaufgaben (zur Aufgabe springen).
  const dailyTasks = save.dailyTasks.tasks;
  for (const task of dailyTasks) {
    const def = DAILY_TASK_DEFS[task.id];
    if (!def) continue;
    entries.push(
      makeSearchEntry({
        id: `daily:${task.id}`,
        kind: 'content',
        app: 'daily',
        title: def.title,
        subtitle: `${task.done ? 'Erledigt · ' : ''}${def.description}`,
        keywords: 'tagesaufgabe aufgabe täglich',
        anchor: { kind: 'task', id: task.id },
      }),
    );
  }

  // Bank-Einträge (Kredit, Konten, Immobilien).
  const bankEntries: ReadonlyArray<[string, string]> = [
    ['Kredit & Rate', 'Kredit aufnehmen, Rate zahlen, Kredit ablösen'],
    ['Sparkonto', 'Tageszins und Umbuchungen'],
    ['Girokonto', 'Kontostand und Umsätze'],
    ['Tresor', 'Bargeld sicher lagern'],
    ['Immobilien', 'Kaufen, renovieren, Miete einnehmen'],
    ['Überweisung', 'Geld an eine Figur senden'],
  ];
  for (const [title, subtitle] of bankEntries) {
    entries.push(
      makeSearchEntry({
        id: `bank:${normalizeSearchText(title).replace(/ /g, '-')}`,
        kind: 'content',
        app: 'bank',
        title,
        subtitle,
        keywords: 'bank konto geld kredit rate zins immobilie sparkonto tresor überweisen',
      }),
    );
  }

  // Wohnungs-App-Hilfen.
  const homeEntries: ReadonlyArray<[string, string]> = [
    ['Miete zahlen', 'Offene Miete begleichen'],
    ['Möbel', 'Einrichtung kaufen und aufstellen'],
    ['Umzug', 'Zuhause wechseln'],
    ['Alarmanlage', 'Einbruchschutz einbauen'],
  ];
  for (const [title, subtitle] of homeEntries) {
    entries.push(
      makeSearchEntry({
        id: `home:${normalizeSearchText(title).replace(/ /g, '-')}`,
        kind: 'content',
        app: 'home',
        title,
        subtitle,
        keywords: 'wohnung haus miete möbel umzug alarm',
      }),
    );
  }

  // Freizeit & Fischsammlung in der Missionen-App.
  entries.push(
    makeSearchEntry({
      id: 'missions:leisure',
      kind: 'content',
      app: 'missions',
      title: 'Fischsammlung & Angeln',
      subtitle: 'Freizeit-Orte, Angelsteg und gefangene Fische',
      keywords: 'fisch fische angeln angelsteg freizeit sammlung see',
      anchor: { kind: 'section', id: 'leisure' },
    }),
  );
  if (source.leisure) {
    entries.push(
      makeSearchEntry({
        id: 'missions:fish-count',
        kind: 'content',
        app: 'missions',
        title: `Fischsammlung · ${source.leisure.fishCount} Fische`,
        subtitle: `${source.leisure.caught} gefangen · Wert und Arten in der Missionen-App`,
        keywords: 'fisch fische angeln fischsammlung',
        anchor: { kind: 'section', id: 'leisure' },
      }),
    );
    for (const fish of source.leisure.recent.slice(0, 8)) {
      entries.push(
        makeSearchEntry({
          id: `fish:${fish.name}:${fish.kg}`,
          kind: 'content',
          app: 'missions',
          title: fish.name,
          subtitle: `Fisch · ${fish.kg.toFixed(2)} kg`,
          keywords: 'fisch fische angeln fischsammlung',
          anchor: { kind: 'section', id: 'leisure' },
        }),
      );
    }
  }

  // Turniere & Feste.
  const tournamentEntries: ReadonlyArray<[string, string]> = [
    ['Turniere & Ligen', 'Renn-Meisterschaft, Schießwettbewerb, Angel-Turnier, Festwertung'],
    ['Angel-Turnier', 'Fisch-Wettbewerb mit Prämien'],
    ['Renn-Meisterschaft', 'Acht Rennen um den Meisterpokal'],
  ];
  for (const [title, subtitle] of tournamentEntries) {
    entries.push(
      makeSearchEntry({
        id: `turniere:${normalizeSearchText(title).replace(/ /g, '-')}`,
        kind: 'content',
        app: 'turniere',
        title,
        subtitle,
        keywords: 'turnier turniere liga pokal meisterschaft angeln fisch fischen rennen',
      }),
    );
  }

  // Offene Bußgelder.
  for (const fine of source.policeFines ?? []) {
    if (fine.paid) continue;
    entries.push(
      makeSearchEntry({
        id: `fine:${fine.id}`,
        kind: 'content',
        app: 'polizei',
        title: `Bußgeld: ${fine.reason}`,
        subtitle: `Offen · ${fine.amount} $`,
        keywords: 'bußgeld bussgeld strafe polizei offen',
      }),
    );
  }

  return entries;
}

/** Einfache Suche: alle Suchwörter müssen vorkommen; Apps und Titel-Treffer zuerst. */
export function searchPhoneEntries(
  entries: readonly PhoneSearchEntry[],
  rawQuery: string,
  limit = 16,
): PhoneSearchEntry[] {
  const needle = normalizeSearchText(rawQuery);
  if (!needle) return [];
  const tokens = needle.split(' ').filter(Boolean);
  const scored: Array<{ entry: PhoneSearchEntry; score: number; order: number }> = [];
  entries.forEach((entry, order) => {
    const haystack = normalizeSearchText(entry.keywords);
    const title = normalizeSearchText(entry.title);
    if (!tokens.every((token) => haystack.includes(token))) return;
    let score = 0;
    if (title === needle) score += 100;
    else if (title.startsWith(needle)) score += 60;
    else if (title.includes(needle)) score += 35;
    if (entry.kind === 'app') score += 15;
    if (entry.app === 'daily' && title.includes('tagesaufgabe')) score += 10;
    if (entry.anchor) score += 4;
    scored.push({ entry, score, order });
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, limit).map((item) => item.entry);
}

/* ------------------------------------------------------------------ Benachrichtigungen */

export interface PhoneNotification {
  id: string;
  app: PhoneAppId;
  count: number;
  title: string;
  detail: string;
}

export interface PhoneNotificationInput {
  save: Pick<GameSave, 'phone' | 'time' | 'safehouses' | 'homeLife' | 'dailyTasks' | 'tournaments'>;
  policeFines?: ReadonlyArray<{ id: string; reason: string; amount: number; paid: boolean }> | null;
}

function activeTournamentNames(save: PhoneNotificationInput['save']): string[] {
  const season = tournamentSeasonOfDay(save.time?.day ?? 1);
  const t = save.tournaments;
  if (!t) return [];
  const out: string[] = [];
  if (t.racing && t.racing.season === season && t.racing.registered && !t.racing.done) out.push('Renn-Meisterschaft');
  if (t.shooting && t.shooting.season === season && t.shooting.registered && !t.shooting.done) out.push('Schießwettbewerb');
  if (t.fishing && t.fishing.season === season && t.fishing.registered && !t.fishing.done) out.push('Angel-Turnier');
  if (t.festivals && t.festivals.season === season && t.festivals.registered && !t.festivals.done) out.push('Festwertung');
  return out;
}

function openRentIds(save: PhoneNotificationInput['save']): string[] {
  const out: string[] = [];
  for (const [id, entry] of Object.entries(save.homeLife?.rent ?? {})) {
    if (entry && (entry.status === 'mahnung' || entry.overdue > 0)) out.push(id);
  }
  return out;
}

function unpaidFines(source: PhoneNotificationInput): Array<{ id: string; reason: string; amount: number }> {
  return (source.policeFines ?? []).filter((fine) => !fine.paid);
}

/** Aktuelle Zahlen für die App-Symbole (nur Apps mit Neuem erscheinen). */
export function buildPhoneBadges(source: PhoneNotificationInput): Partial<Record<PhoneAppId, number>> {
  const badges: Partial<Record<PhoneAppId, number>> = {};
  const unread = unreadCount(source.save.phone);
  if (unread > 0) badges.messages = unread;
  const dailyDone = (source.save.dailyTasks?.tasks ?? []).filter((task) => task.done).length;
  if (dailyDone > 0) badges.daily = dailyDone;
  const rent = openRentIds(source.save).length;
  if (rent > 0) badges.home = rent;
  const fines = unpaidFines(source).length;
  if (fines > 0) badges.polizei = fines;
  const tournaments = activeTournamentNames(source.save).length;
  if (tournaments > 0) badges.turniere = tournaments;
  return badges;
}

/** Zusammengefasste Liste für die Startseite (eine Zeile je Quelle). */
export function buildPhoneNotifications(source: PhoneNotificationInput): PhoneNotification[] {
  const out: PhoneNotification[] = [];
  const phone = source.save.phone;

  const unreadMessages = phone.messages.filter((message) => !message.read && message.from !== 'player');
  if (unreadMessages.length > 0) {
    const latest = unreadMessages[unreadMessages.length - 1]!;
    out.push({
      id: `messages:${unreadMessages.length}:${latest.id}`,
      app: 'messages',
      count: unreadMessages.length,
      title: unreadMessages.length === 1 ? 'Neue Nachricht' : `${unreadMessages.length} neue Nachrichten`,
      detail: `${latest.senderName}: ${latest.text.slice(0, 70)}`,
    });
  }

  const dailyDone = (source.save.dailyTasks?.tasks ?? []).filter((task) => task.done).length;
  if (dailyDone > 0) {
    const total = Math.max(1, source.save.dailyTasks.tasks.length);
    const day = Math.max(1, Math.round(source.save.time?.day ?? 1));
    out.push({
      id: `daily:${day}:${dailyDone}`,
      app: 'daily',
      count: dailyDone,
      title: dailyDone >= total ? 'Alle Tagesaufgaben fertig' : 'Tagesaufgabe fertig',
      detail: `${dailyDone} von ${total} erledigt`,
    });
  }

  const rentIds = openRentIds(source.save);
  if (rentIds.length > 0) {
    const names = rentIds
      .map((id) => SAFEHOUSES.find((house) => house.id === id)?.name ?? id)
      .slice(0, 2);
    out.push({
      id: `rent:${rentIds.join(',')}`,
      app: 'home',
      count: rentIds.length,
      title: 'Miete offen',
      detail: `${names.join(', ')}${rentIds.length > 2 ? ' …' : ''} · bitte zahlen`,
    });
  }

  const fines = unpaidFines(source);
  if (fines.length > 0) {
    const sum = fines.reduce((total, fine) => total + Math.max(0, Math.round(fine.amount)), 0);
    out.push({
      id: `fines:${fines.map((fine) => fine.id).join(',')}`,
      app: 'polizei',
      count: fines.length,
      title: fines.length === 1 ? 'Bußgeld offen' : `${fines.length} Bußgelder offen`,
      detail: `${fines[0]?.reason ?? 'Verstoß'}${fines.length > 1 ? ' …' : ''} · ${sum} $`,
    });
  }

  const tournaments = activeTournamentNames(source.save);
  if (tournaments.length > 0) {
    out.push({
      id: `tournaments:${tournamentSeasonOfDay(source.save.time?.day ?? 1)}:${tournaments.join(',')}`,
      app: 'turniere',
      count: tournaments.length,
      title: 'Turnierstart',
      detail: tournaments.join(', '),
    });
  }

  return out;
}

/** Liste ohne weggewischte Meldungen. */
export function visiblePhoneNotifications(source: PhoneNotificationInput): PhoneNotification[] {
  const dismissed = new Set(source.save.phone.dismissedNotifications ?? []);
  return buildPhoneNotifications(source).filter((notification) => !dismissed.has(notification.id));
}

/** Wischt eine Meldung weg; bei neuer Lage erscheint sie wieder. */
export function dismissPhoneNotification(phone: PhoneSave, id: string): PhoneSave {
  const cleanId = String(id).slice(0, 120);
  if (!cleanId) return phone;
  const current = phone.dismissedNotifications ?? [];
  if (current.includes(cleanId)) return phone;
  return { ...phone, dismissedNotifications: [...current, cleanId].slice(-40) };
}
