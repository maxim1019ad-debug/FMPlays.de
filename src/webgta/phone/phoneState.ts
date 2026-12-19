import type { MissionId } from '../missions/types';
import type { SafehouseId } from '../gameplay/safehouseData';
import { VEHICLE_SPECS } from '../vehicle/vehicleData';
import { STORY_MISSION_DEFS, STORY_MISSION_ORDER } from '../story/missions/storyMissionsData';
import type { StoryMissionId } from '../story/missions/storyMissionTypes';
import { LAND_CONTACT, LAND_MISSION_DEFS, LAND_MISSION_ORDER } from '../landstory/landStoryData';
import type { LandMissionId, LandStorySave } from '../landstory/landStoryTypes';
import { getLandStoryOverview, getNextOpenLandMission, isLandMissionUnlockedInSave } from '../landstory/landStoryCore';

/**
 * In-Game-Handy: reiner Zustand (ohne DOM/Three), damit testbar.
 * Alle Felder werden additiv im Spielstand (nebelhafen.save.v1) gespeichert.
 */

export type PhoneAppId = 'map' | 'missions' | 'gangs' | 'messages' | 'car' | 'contacts' | 'settings' | 'bank' | 'notruf';

export interface PhoneAppDef {
  id: PhoneAppId;
  label: string;
  /** Kurzer Untertitel auf dem Homescreen. */
  hint: string;
  /** Einfaches Symbol (Unicode), damit es ohne Bildassets überall gleich aussieht. */
  icon: string;
  accent: string;
}

export const PHONE_APPS: readonly PhoneAppDef[] = [
  { id: 'map', label: 'Karte', hint: 'Stadt & Wegpunkt', icon: '◎', accent: '#4be3ff' },
  { id: 'missions', label: 'Missionen', hint: 'Story & Fortschritt', icon: '★', accent: '#ffd23f' },
  { id: 'gangs', label: 'Reviere', hint: 'Banden & Respekt', icon: '⚑', accent: '#ff8a3d' },
  { id: 'messages', label: 'Nachrichten', hint: 'SMS & Chat', icon: '✉', accent: '#7dffb2' },
  { id: 'car', label: 'Auto rufen', hint: 'Garage', icon: '⛟', accent: '#ff9d5c' },
  { id: 'contacts', label: 'Kontakte', hint: 'Bekannte', icon: '☻', accent: '#b388ff' },
  { id: 'settings', label: 'Einstellungen', hint: 'Kamera, Ton, Ducken', icon: '⚙', accent: '#9fb4d0' },
  { id: 'bank', label: 'Bank', hint: 'Konto & Umsätze', icon: '$', accent: '#5cffa8' },
  { id: 'notruf', label: 'Notruf', hint: '110 · 112', icon: '☎', accent: '#ff6b6b' },
];

export type PhoneMessageFrom = 'contact' | 'player' | 'system';

export interface PhoneReply {
  id: string;
  label: string;
}

export interface PhoneMessage {
  id: string;
  threadId: string;
  from: PhoneMessageFrom;
  senderName: string;
  text: string;
  at: number;
  read: boolean;
  replies: PhoneReply[];
  answeredReplyId: string | null;
}

export interface PhoneContact {
  id: string;
  name: string;
  role: string;
  info: string;
}

export interface PhoneWaypoint {
  x: number;
  z: number;
  label: string;
}

export type PhoneTransactionKind = 'purchase' | 'sale' | 'fine' | 'reward' | 'other';

export interface PhoneTransaction {
  id: string;
  label: string;
  /** Vorzeichenbehaftet: negativ = Ausgabe, positiv = Einnahme. */
  amount: number;
  at: number;
  kind: PhoneTransactionKind;
}

export interface PhoneSave {
  messages: PhoneMessage[];
  contacts: PhoneContact[];
  waypoint: PhoneWaypoint | null;
  transactions: PhoneTransaction[];
}

export const PHONE_MAX_MESSAGES = 80;
export const PHONE_MAX_TRANSACTIONS = 40;
export const PHONE_CAR_CALL_DELAY_MS = 2400;
/** Kartenausschnitt der Handy-Karte in Metern (ganze Stadt, zentriert um 0,0). */
export const PHONE_MAP_SPAN = 1600;

export function createDefaultPhoneSave(): PhoneSave {
  return { messages: [], contacts: [], waypoint: null, transactions: [] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function cleanNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function cleanReplies(value: unknown): PhoneReply[] {
  if (!Array.isArray(value)) return [];
  const out: PhoneReply[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const id = cleanText(item.id, 40);
    const label = cleanText(item.label, 120);
    if (!id || !label) continue;
    out.push({ id, label });
    if (out.length >= 4) break;
  }
  return out;
}

/** Bereinigt den Handy-Teil eines Spielstands; alte Spielstände ohne phone bekommen leere Listen. */
export function sanitizePhoneSave(raw: unknown): PhoneSave {
  const out = createDefaultPhoneSave();
  if (!isRecord(raw)) return out;

  if (Array.isArray(raw.messages)) {
    const seen = new Set<string>();
    for (const item of raw.messages) {
      if (!isRecord(item)) continue;
      const id = cleanText(item.id, 120);
      const text = cleanText(item.text, 600);
      if (!id || !text || seen.has(id)) continue;
      seen.add(id);
      const from: PhoneMessageFrom =
        item.from === 'player' || item.from === 'system' ? item.from : 'contact';
      const replies = cleanReplies(item.replies);
      const answered =
        typeof item.answeredReplyId === 'string' &&
        replies.some((reply) => reply.id === item.answeredReplyId)
          ? item.answeredReplyId
          : null;
      out.messages.push({
        id,
        threadId: cleanText(item.threadId, 80) || 'system',
        from,
        senderName: cleanText(item.senderName, 80) || 'Neon Bay',
        text,
        at: Math.max(0, cleanNumber(item.at)),
        read: item.read === true,
        replies,
        answeredReplyId: answered,
      });
      if (out.messages.length >= PHONE_MAX_MESSAGES) break;
    }
  }

  if (Array.isArray(raw.contacts)) {
    const seen = new Set<string>();
    for (const item of raw.contacts) {
      if (!isRecord(item)) continue;
      const id = cleanText(item.id, 60);
      const name = cleanText(item.name, 80);
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      out.contacts.push({
        id,
        name,
        role: cleanText(item.role, 120),
        info: cleanText(item.info, 240),
      });
      if (out.contacts.length >= 100) break;
    }
  }

  if (isRecord(raw.waypoint)) {
    const x = cleanNumber(raw.waypoint.x, Number.NaN);
    const z = cleanNumber(raw.waypoint.z, Number.NaN);
    if (Number.isFinite(x) && Number.isFinite(z)) {
      out.waypoint = {
        x: Math.max(-100000, Math.min(100000, x)),
        z: Math.max(-100000, Math.min(100000, z)),
        label: cleanText(raw.waypoint.label, 80) || 'Wegpunkt',
      };
    }
  }

  if (Array.isArray(raw.transactions)) {
    const seen = new Set<string>();
    for (const item of raw.transactions) {
      if (!isRecord(item)) continue;
      const id = cleanText(item.id, 120);
      const label = cleanText(item.label, 120);
      const amount = cleanNumber(item.amount, Number.NaN);
      if (!id || !label || !Number.isFinite(amount) || seen.has(id)) continue;
      seen.add(id);
      const kind: PhoneTransactionKind =
        item.kind === 'purchase' ||
        item.kind === 'sale' ||
        item.kind === 'fine' ||
        item.kind === 'reward'
          ? item.kind
          : 'other';
      out.transactions.push({
        id,
        label,
        amount: Math.max(-1e9, Math.min(1e9, Math.round(amount))),
        at: Math.max(0, cleanNumber(item.at)),
        kind,
      });
      if (out.transactions.length >= PHONE_MAX_TRANSACTIONS) break;
    }
  }
  return out;
}

/** Anzahl ungelesener eingehender Nachrichten (Badge am Handy-Symbol). */
export function unreadCount(phone: PhoneSave): number {
  let count = 0;
  for (const message of phone.messages) {
    if (!message.read && message.from !== 'player') count += 1;
  }
  return count;
}

/** Fügt eine Nachricht hinzu (doppelte IDs werden ignoriert). */
export function addPhoneMessage(phone: PhoneSave, message: PhoneMessage): { phone: PhoneSave; added: boolean } {
  if (phone.messages.some((entry) => entry.id === message.id)) return { phone, added: false };
  const messages = [...phone.messages, message].slice(-PHONE_MAX_MESSAGES);
  return { phone: { ...phone, messages }, added: true };
}

/** Markiert alle Nachrichten eines Threads als gelesen. */
export function markThreadRead(phone: PhoneSave, threadId: string): PhoneSave {
  let changed = false;
  const messages = phone.messages.map((message) => {
    if (message.threadId !== threadId || message.read) return message;
    changed = true;
    return { ...message, read: true };
  });
  return changed ? { ...phone, messages } : phone;
}

/** Beantwortet eine Nachricht mit einer der vorgegebenen Antworten. */
export function answerPhoneMessage(
  phone: PhoneSave,
  messageId: string,
  replyId: string,
  at: number,
): { phone: PhoneSave; answered: boolean } {
  const target = phone.messages.find((message) => message.id === messageId);
  if (!target || target.answeredReplyId !== null) return { phone, answered: false };
  const reply = target.replies.find((entry) => entry.id === replyId);
  if (!reply) return { phone, answered: false };
  const replyMessageId = `reply:${messageId}`;
  const messages = phone.messages.map((message) =>
    message.id === messageId ? { ...message, answeredReplyId: replyId, read: true } : message,
  );
  if (!messages.some((message) => message.id === replyMessageId)) {
    messages.push({
      id: replyMessageId,
      threadId: target.threadId,
      from: 'player',
      senderName: 'Du',
      text: reply.label,
      at,
      read: true,
      replies: [],
      answeredReplyId: null,
    });
  }
  return { phone: { ...phone, messages: messages.slice(-PHONE_MAX_MESSAGES) }, answered: true };
}

/** Trägt einen Kontakt ein (vorhandene IDs bleiben unverändert). */
export function addPhoneContact(phone: PhoneSave, contact: PhoneContact): { phone: PhoneSave; added: boolean } {
  if (phone.contacts.some((entry) => entry.id === contact.id)) return { phone, added: false };
  return { phone: { ...phone, contacts: [...phone.contacts, contact] }, added: true };
}

export function setPhoneWaypoint(phone: PhoneSave, waypoint: PhoneWaypoint | null): PhoneSave {
  return { ...phone, waypoint };
}

/** Fügt eine Konto-Transaktion hinzu (neueste zuerst, Liste begrenzt). */
export function addPhoneTransaction(
  phone: PhoneSave,
  transaction: PhoneTransaction,
): { phone: PhoneSave; added: boolean } {
  if (phone.transactions.some((entry) => entry.id === transaction.id)) {
    return { phone, added: false };
  }
  const amount = Math.round(transaction.amount);
  if (amount === 0) return { phone, added: false };
  const transactions = [{ ...transaction, amount }, ...phone.transactions].slice(0, PHONE_MAX_TRANSACTIONS);
  return { phone: { ...phone, transactions }, added: true };
}

// ------------------------------------------------------------ Karte

export interface PhoneMapPoint {
  x: number;
  z: number;
  label: string;
}

/** Wandelt einen Tipp auf die Karte (0..1 relativ zur Kartenfläche) in Weltkoordinaten um. */
export function mapTapToWorld(relX: number, relY: number, span = PHONE_MAP_SPAN): { x: number; z: number } {
  const cx = Math.max(0, Math.min(1, relX));
  const cy = Math.max(0, Math.min(1, relY));
  return {
    x: Math.round((cx - 0.5) * span),
    z: Math.round((cy - 0.5) * span),
  };
}

/** Position eines Weltpunkts auf der Karte in Prozent (0..100) für Overlay-Marker. */
export function worldToMapPercent(
  x: number,
  z: number,
  span = PHONE_MAP_SPAN,
): { left: number; top: number } {
  return {
    left: Math.max(0, Math.min(100, 50 + (x / span) * 100)),
    top: Math.max(0, Math.min(100, 50 + (z / span) * 100)),
  };
}

export function makeWaypointLabel(x: number, z: number): string {
  return `Wegpunkt (${Math.round(x)}, ${Math.round(z)})`;
}

// ------------------------------------------------------------ Auto rufen

export interface CarCallRoadNode {
  x: number;
  z: number;
}

export type CarCallPlan =
  | {
      ok: true;
      specId: string;
      specName: string;
      x: number;
      z: number;
      heading: number;
      distance: number;
    }
  | {
      ok: false;
      reason: 'empty' | 'not-owned' | 'no-road';
      message: string;
    };

/**
 * Plant das Rufen eines Garagenautos: wählt das Fahrzeug und die nächste Straßenkreuzung.
 * Reine Funktion (ohne Three), damit im Test prüfbar.
 */
export function planCarCall(
  ownedSpecs: readonly string[],
  requestedSpecId: string | null,
  playerX: number,
  playerZ: number,
  roadNodes: readonly CarCallRoadNode[],
): CarCallPlan {
  if (ownedSpecs.length === 0) {
    return { ok: false, reason: 'empty', message: 'Deine Garage ist leer – kein Auto zum Rufen.' };
  }
  const specId =
    requestedSpecId && ownedSpecs.includes(requestedSpecId)
      ? requestedSpecId
      : ownedSpecs[ownedSpecs.length - 1]!;
  if (!ownedSpecs.includes(specId)) {
    return { ok: false, reason: 'not-owned', message: 'Dieses Auto ist nicht in deiner Garage.' };
  }
  if (roadNodes.length === 0) {
    return { ok: false, reason: 'no-road', message: 'Keine Straße in der Nähe gefunden.' };
  }
  let best = roadNodes[0]!;
  let bestDist = Infinity;
  for (const node of roadNodes) {
    const dx = node.x - playerX;
    const dz = node.z - playerZ;
    const dist = dx * dx + dz * dz;
    if (dist < bestDist) {
      bestDist = dist;
      best = node;
    }
  }
  const distance = Math.sqrt(bestDist);
  const heading = distance > 0.5 ? Math.atan2(playerX - best.x, playerZ - best.z) : 0;
  const spec = VEHICLE_SPECS[specId];
  return {
    ok: true,
    specId,
    specName: spec?.name ?? specId,
    x: Math.round(best.x * 10) / 10,
    z: Math.round(best.z * 10) / 10,
    heading,
    distance: Math.round(distance * 10) / 10,
  };
}

// ------------------------------------------------------------ Nachrichten-Skripte

export interface PhoneScript {
  /** Eindeutige ID; verhindert doppelte Nachrichten beim Laden/Neustart. */
  id: string;
  threadId: string;
  senderName: string;
  text: string;
  replies?: readonly [string, string] | readonly [string];
}

export interface PhoneScriptContact {
  id: string;
  name: string;
  role: string;
  info: string;
}

/** Feste Ansprechpartner der Story (Mara, Kalle, Herr Brandt). */
export const PHONE_STORY_CONTACTS: Readonly<Record<string, PhoneScriptContact>> = {
  mara: {
    id: 'mara',
    name: 'Mara Vogt',
    role: 'Barista & Auftraggeberin',
    info: 'Gibt dir die Story-Aufträge in Neon Bay. Antreibt per Funk, SMS oder Kaffee.',
  },
  kalle: {
    id: 'kalle',
    name: 'Kalle',
    role: 'Werkstattmeister, Schrauberei Kalle',
    info: 'Eisenkai. Repariert, lackiert und besorgt heiße Ware – wenn der Preis stimmt.',
  },
  brandt: {
    id: 'brandt',
    name: 'Herr Brandt',
    role: 'Autohaus Neon Bay',
    info: 'Skyline-Allee, Neon Heights. Verkauft Autos und zahlt 60 % beim Rückkauf.',
  },
  ida: {
    id: 'ida',
    name: 'Kommissarin Ida Kern',
    role: 'Polizeiwache Altstadt',
    info: 'Ermittlerin für Kapitel 4–6. Führt dich durch Altstadt, Lindenpark und zum Finale am Kronenturm.',
  },
  vince: {
    id: 'vince',
    name: 'Vince Marlow',
    role: 'Kontakt auf dem Neon Strip',
    info: 'Casino, Kino, Riesenrad. Spielt gern doppelt – in Kapitel 5 brauchst du ihn trotzdem.',
  },
  hannes: {
    id: LAND_CONTACT.id,
    name: LAND_CONTACT.name,
    role: LAND_CONTACT.role,
    info: LAND_CONTACT.info,
  },
};

/** Kontakt der Nebenstory „Landluft“ (Hannes Brandl vom Bauernhof). */
export const LAND_STORY_CONTACT = PHONE_STORY_CONTACTS.hannes!;

/** Trägt Hannes Brandl als Handy-Kontakt ein (falls noch nicht vorhanden). */
export function ensureLandContact(phone: PhoneSave): { phone: PhoneSave; added: boolean } {
  return addPhoneContact(phone, { ...LAND_STORY_CONTACT });
}

/** Kurzinfos der Landluft-Missionen (Funktext beim Start / Abschluss). */
const LAND_MISSION_LINES: Readonly<Record<LandMissionId, { start: string; done: string }>> = {
  'land-ernte': {
    start: 'Ernte auf dem Hof: Der Traktor steht am Hof. Fahr über die Felder und liefer beim Hofladen ab – die Uhr läuft!',
    done: 'Die Ernte ist im Hofladen. Sauber gefahren!',
  },
  'land-schmuggler': {
    start: 'Schmuggler am Kiefernsee: Sicher die Kiste am Steg, bleib am Pickup dran und liefere beim Hofladen ab.',
    done: 'Kiste ist im Hofladen. Die Schmuggler haben sich verzogen – fürs Erste.',
  },
  'land-feldbrand': {
    start: 'Feldbrand! Lösch alle Feuerstellen im Weizenfeld und schick die Leute am Dorfplatz in Sicherheit.',
    done: 'Feuer aus, alle in Sicherheit. Das Feld ist gerettet.',
  },
  'land-vieh': {
    start: 'Vieh entlaufen: Treib die Schafe an der Seewiese ein und flick den Zaun.',
    done: 'Alle Tiere sind zurück auf der Weide. Der Zaun hält wieder.',
  },
  'land-wilderer': {
    start: 'Wilderer im Wald: Schleich zum Waldrand West, sichere das Beweisstück und stell sie zur Rede.',
    done: 'Beweisstück ist auf dem Hof. Die Wilderer sind erstmal weg.',
  },
  'land-kutter': {
    start: 'Sturm an der Klippenküste! Fahr runter und berg die Fracht vom gestrandeten Kutter, bevor der Sturm sie fortreißt.',
    done: 'Bergung ist in Sicherheit. Der Sturm kam zu spät.',
  },
  'land-verfolgung': {
    start: 'Verfolgungsjagd auf der Landstraße: Fahr durch alle Checkpoints und schüttle die Fahndung an der Raststätte ab.',
    done: 'Fahndung abgeschüttelt. Die Raststätte ist ruhig.',
  },
  'land-finale': {
    start: 'Showdown am Aussichtspunkt: Steig hinauf, stell die Bande und entscheide, was mit der Beute passiert.',
    done: 'Die Bande ist geschlagen. Was für ein Finale!',
  },
};

export function landMissionStartedScripts(missionId: LandMissionId): PhoneScript[] {
  const def = LAND_MISSION_DEFS[missionId];
  return [
    {
      id: `m:land-mission-start:${missionId}`,
      threadId: def.contactId,
      senderName: def.contactName,
      text: LAND_MISSION_LINES[missionId].start,
      replies: ['Bin unterwegs.', 'Verstanden, Hannes.'],
    },
  ];
}

export function landMissionCompletedScripts(missionId: LandMissionId, rewardCash?: number): PhoneScript[] {
  const def = LAND_MISSION_DEFS[missionId];
  const cash = typeof rewardCash === 'number' && Number.isFinite(rewardCash) ? rewardCash : def.reward.cash;
  const rewardParts = [`+$${cash}`];
  for (const vehicle of def.reward.vehicles ?? []) rewardParts.push(`Fahrzeug: ${vehicle.name}`);
  return [
    {
      id: `m:land-mission-done:${missionId}`,
      threadId: def.contactId,
      senderName: def.contactName,
      text: `${LAND_MISSION_LINES[missionId].done} Belohnung: ${rewardParts.join(' · ')}.`,
      replies: ['Danke, Hannes.', 'Was kommt als Nächstes?'],
    },
  ];
}

/** Handy-Modell der Nebenstory „Landluft“ (Missionen mit Status, nächste offene). */
export function landStoryPhoneModel(save: LandStorySave): {
  title: string;
  progressText: string;
  nextId: LandMissionId | null;
  missions: Array<{
    id: LandMissionId;
    title: string;
    tagline: string;
    status: 'completed' | 'open' | 'locked';
    isNext: boolean;
    playable: boolean;
    rewardCash: number;
  }>;
} {
  const overview = getLandStoryOverview(save);
  const done = overview.filter((entry) => entry.status === 'completed').length;
  return {
    title: 'Landluft',
    progressText: `${done}/${LAND_MISSION_ORDER.length} Missionen erledigt`,
    nextId: getNextOpenLandMission(save),
    missions: overview.map((entry) => ({
      ...entry,
      playable: isLandMissionUnlockedInSave(save, entry.id),
      rewardCash: LAND_MISSION_DEFS[entry.id].reward.cash,
    })),
  };
}

function toMessage(script: PhoneScript, at: number, read = false): PhoneMessage {
  const replies: PhoneReply[] = (script.replies ?? []).map((label, index) => ({
    id: `r${index + 1}`,
    label,
  }));
  return {
    id: script.id,
    threadId: script.threadId,
    from: 'system',
    senderName: script.senderName,
    text: script.text,
    at,
    read,
    replies,
    answeredReplyId: null,
  };
}

export function scriptToMessage(script: PhoneScript, at: number): PhoneMessage {
  return toMessage(script, at, false);
}

export function welcomeScript(): PhoneScript {
  return {
    id: 'm:welcome',
    threadId: 'mara',
    senderName: 'Mara',
    text: 'Willkommen in Neon Bay. Speicher meine Nummer – hier kommen Aufträge, Tipps und der Rest der Nacht rein.',
    replies: ['Alles klar, Mara.', 'Bin bereit.'],
  };
}

const MISSION_SCRIPT_NAMES: Readonly<Record<MissionId, { title: string; contact: string; sender: string }>> = {
  race: { title: 'Küstenjagd', contact: 'tarek', sender: 'Tarek' },
  escape: { title: 'Schmutzige Fracht', contact: 'mara', sender: 'Mara' },
  delivery: { title: 'Nachtkurier', contact: 'mara', sender: 'Mara' },
  shadow: { title: 'Schattenfahrt', contact: 'kalle', sender: 'Kalle' },
  heist: { title: 'Heisse Ware', contact: 'kalle', sender: 'Kalle' },
};

export function missionStartedScripts(missionId: MissionId): PhoneScript[] {
  const info = MISSION_SCRIPT_NAMES[missionId];
  const map: Record<MissionId, Omit<PhoneScript, 'id' | 'threadId' | 'senderName'>> = {
    race: {
      text: 'Küstenjagd läuft! Ich steh am Parkplatz Lagunenbucht und feuere dich an. Fahr sauber durch die Checkpoints.',
      replies: ['Ich geb Gas.', 'Bis gleich an der Küste.'],
    },
    escape: {
      text: 'Schmutzige Fracht: Die Bullen suchen dich. Ab zum Tarnort bei Aurora Park und dort bleiben, bis die Sterne weg sind.',
      replies: ['Ich bleib unauffällig.', 'Bin schon unterwegs.'],
    },
    delivery: {
      text: 'Nachtkurier ist unterwegs: Bring das Paket zum Grand Lagoon Hotel. Jeder Unfall kostet Paketzustand.',
      replies: ['Ich fahr vorsichtig.', 'Paket ist sicher.'],
    },
    shadow: {
      text: 'Schattenfahrt: Bleib an dem dunklen Van dran. Nicht weiter als 35 Meter weg – das ist der ganze Trick.',
      replies: ['Ich klebe dran.', 'Verstanden, Kalle.'],
    },
    heist: {
      text: 'Heisse Ware: Der neongrüne Vipera RS steht am Hafenkai. Bring ihn in die Tiefgarage in der Lagunenbucht.',
      replies: ['Ich hol das Auto.', 'Auf dem Weg.'],
    },
  };
  return [
    {
      id: `m:mission-start:${missionId}`,
      threadId: info.contact,
      senderName: info.sender,
      ...map[missionId],
    },
  ];
}

export function missionCompletedScripts(missionId: MissionId): PhoneScript[] {
  const info = MISSION_SCRIPT_NAMES[missionId];
  const texts: Record<MissionId, string> = {
    race: 'Sauberer Lauf bei der Küstenjagd! Die Kohle ist unterwegs. Nächstes Mal vielleicht Platz 1.',
    escape: 'Saubere Fracht – Fahndung ist weg. Ich wusste, dass du das kannst. Ruh dich aus, morgen wird es ernster.',
    delivery: 'Paket angekommen, Kunde zufrieden. Deine Belohnung ist raus. Schlaf gut.',
    shadow: 'Der Van ist am Ziel auseinandergefallen. Gute Arbeit – das bringt uns beiden was ein.',
    heist: 'Ware ist in der Garage. Der Vipera ist heiß, aber du bist heißer. Stark gefahren.',
  };
  const replies: Partial<Record<MissionId, [string, string]>> = {
    delivery: ['Danke, Mara.', 'Läuft bei mir.'],
    race: ['Danke!', 'Nächstes Mal Platz 1.'],
    shadow: ['Gern, Kalle.', 'War knapp.'],
    heist: ['Danke.', 'Was kommt als Nächstes?'],
    escape: ['Ende gut.', 'Danke.'],
  };
  return [
    {
      id: `m:mission-done:${missionId}`,
      threadId: info.contact,
      senderName: info.sender,
      text: texts[missionId],
      ...(replies[missionId] ? { replies: replies[missionId] } : {}),
    },
  ];
}

/** Kurzinfos für Kapitel 4–6 (Kontakt, Funktext, Antworten). */
const STORY_MISSION_LINES: Readonly<Record<StoryMissionId, { start: string; done: string }>> = {
  'ch4-fluesterpost': {
    start: 'Flüsterpost: Der Zeuge ist im Krone & Kelle. Schleichen, zuhören, Notiz holen – dann ab zur Polizeiwache Altstadt.',
    done: 'Die Notiz ist bei mir. Damit haben wir endlich etwas in der Hand.',
  },
  'ch4-kalte-spur': {
    start: 'Kalte Spur: Am Marktplatz warten Schützen. Deckung halten, zwei Wellen ausschalten, Beweise am Kronenturm sichern.',
    done: 'Beweise gesichert. Der Mordfall ist keiner mehr ohne Namen.',
  },
  'ch4-fussjagd': {
    start: 'Der Zeuge rennt! Bleib zu Fuß an ihm dran und bring ihn zur Wache.',
    done: 'Zeuge in Sicherheit. Gute Beinarbeit.',
  },
  'ch4-motorradjagd': {
    start: 'Schnapp dir das Motorrad am Kronenring. Fünf Checkpoints, ein Zeitlimit – fahr sauber!',
    done: 'Fluchtwagen gestellt. Das Motorrad ist deins.',
  },
  'ch4-schrotflinte': {
    start: 'Die Wache Altstadt wird gestürmt! Deckung, zwei Wellen aufhalten, Schrotflinte aus dem Waffenschrank holen.',
    done: 'Wache gehalten. Die Schrotflinte ist freigeschaltet.',
  },
  'ch4-anklage': {
    start: 'Komm zur Wache Altstadt und entscheide, wen du beschuldigst. Diese Wahl bleibt.',
    done: 'Die Anklage steht. Jetzt muss sie halten.',
  },
  'ch5-casino-glueck': {
    start: 'Casino Neon Bay: erst am Tisch ruhig bleiben, dann Foyer sichern und den Tresor leeren.',
    done: 'Der Tresor ist leer. Vince zahlt – diesmal.',
  },
  'ch5-neon-rennen': {
    start: 'Neon-Rennen! Fünf Checkpoints auf dem Strip mit dem Vipera RS. Zeig ihnen, wer fährt.',
    done: 'Starker Lauf. Der Strip redet über dich.',
  },
  'ch5-vince-auftrag': {
    start: 'Fahr zum Kino und bleib am Kurier dran. Die Übergabe am Riesenrad will ich sehen.',
    done: 'Gute Beobachtung. Das war kein normaler Kurier.',
  },
  'ch5-verrat': {
    start: 'Vince hat dich reingelegt. Entscheide, was du tust – und wehr dich am Neonrad.',
    done: 'Hinterhalt überstanden. Vince wird sich erinnern.',
  },
  'ch5-fahndungsspitze': {
    start: 'Vier Sterne! Bring den Vipera RS in die Tiefgarage in der Lagunenbucht.',
    done: 'Fahndung abgeschüttelt. Sauber verschwunden.',
  },
  'ch5-doppelspiel': {
    start: 'Triff Vince im Kino, halt den Hinterhalt auf und verschwinde zum Anleger an der Lagune.',
    done: 'Doppelspiel gewonnen. Der Vipera RS steht in deiner Garage.',
  },
  'ch6-stadion-sturm': {
    start: 'Lindenstadion: SWAT am Tor. Deckung halten, zwei Wellen aufhalten, Akte sichern.',
    done: 'Akte gesichert. Der Kronenturm ist das letzte Ziel.',
  },
  'ch6-kronenturm': {
    start: 'Ersteig den Kronenturm und räum die Schützen auf der Plattform aus.',
    done: 'Plattform gesichert. Aber die Fahndung schickt ihren Heli.',
  },
  'ch6-heli-flucht': {
    start: 'Helikopter am Helipad Lagune nehmen und unter Fahndung zum Kronenturm fliegen.',
    done: 'Du bist am Turm. Der Landweg ist dicht.',
  },
  'ch6-lagunenflucht': {
    start: 'Rennboot am Anleger Lagunenbucht nehmen und auf die offene Lagune fahren.',
    done: 'Raus auf dem Wasser. Jetzt zählt nur noch deine Entscheidung.',
  },
  'ch6-letzte-entscheidung': {
    start: 'Kronenturm. Letzte Entscheidung. Was du tust – und was du vorher getan hast – bestimmt das Ende.',
    done: 'Die Nacht ist vorbei. Sieh dir dein Ende an.',
  },
  'ch7-verfolgung': {
    start: 'Ein Kurier mit einem Schlüssel fährt vom Marktplatz zum Hafenkai. Bleib dran, aber unauffällig.',
    done: 'Kurier am Hafenkai gestellt. Der Schlüssel liegt im Lagerhaus.',
  },
  'ch7-einbruch': {
    start: 'Schleich ins Lagerhaus Hafenkai, öffne den Schlüsselschrank und komm unentdeckt raus. Kein Alarm!',
    done: 'Schlüssel sicher, kein Alarm. Jetzt nur noch weg vom Hafenkai.',
  },
  'ch7-flucht': {
    start: 'Die Fahndung ist wach! Bring den Schlüssel zum Tarnort bei Aurora Park.',
    done: 'Abgeschüttelt. Der Schlüssel passt zur Polizeiwache Altstadt.',
  },
  'ch8-fahndung': {
    start: 'Die Fahndung läuft heiß. Häng die Streifen ab und komm zum Marktplatz Altstadt.',
    done: 'Am Marktplatz angekommen. Jetzt geht es zur Wache.',
  },
  'ch8-showdown': {
    start: 'Vor der Wache Altstadt warten zwei Wellen. Halte durch und entscheide, wie die Nacht endet.',
    done: 'Showdown vorbei. Deine letzte Entscheidung steht.',
  },
};

export function storyMissionStartedScripts(missionId: StoryMissionId): PhoneScript[] {
  const def = STORY_MISSION_DEFS[missionId];
  return [
    {
      id: `m:story-mission-start:${missionId}`,
      threadId: def.contactId,
      senderName: def.contactName,
      text: STORY_MISSION_LINES[missionId].start,
      replies: ['Bin unterwegs.', 'Verstanden.'],
    },
  ];
}

export function storyMissionCompletedScripts(missionId: StoryMissionId): PhoneScript[] {
  const def = STORY_MISSION_DEFS[missionId];
  const rewardParts = [`+$${def.reward.cash}`];
  if (def.reward.vehicleName) rewardParts.push(`Fahrzeug: ${def.reward.vehicleName}`);
  if (def.reward.weaponName) rewardParts.push(`Waffe: ${def.reward.weaponName}`);
  return [
    {
      id: `m:story-mission-done:${missionId}`,
      threadId: def.contactId,
      senderName: def.contactName,
      text: `${STORY_MISSION_LINES[missionId].done} Belohnung: ${rewardParts.join(' · ')}.`,
      replies: ['Danke.', 'Was kommt als Nächstes?'],
    },
  ];
}

/** Alle Story-Missions-IDs in Kapitel-Reihenfolge (für Handy-Liste/Tests). */
export const PHONE_STORY_MISSION_ORDER: readonly StoryMissionId[] = STORY_MISSION_ORDER;

/** Nachricht beim Betreten eines neuen Story-Kapitels (chapterIndex = neues Kapitel). */
export function storyChapterScript(chapterIndex: number): PhoneScript | null {
  if (chapterIndex === 1) {
    return {
      id: 'm:chapter:2',
      threadId: 'mara',
      senderName: 'Mara',
      text: 'Kapitel 2: Offene Rechnungen. Kalle meldet sich wegen einer Schattenfahrt. Hör zu, was er zu sagen hat.',
      replies: ['Ich ruf ihn an.', 'Bin dabei.'],
    };
  }
  if (chapterIndex === 2) {
    return {
      id: 'm:chapter:3',
      threadId: 'mara',
      senderName: 'Mara',
      text: 'Kapitel 3: Letzte Runde. Heute Nacht entscheidet sich alles – bleibt dran, ich melde mich per Funk.',
      replies: ['Ich bin bereit.', 'Auf geht’s.'],
    };
  }
  if (chapterIndex === 3) {
    return {
      id: 'm:chapter:4',
      threadId: 'ida',
      senderName: 'Kommissarin Ida Kern',
      text: 'Kapitel 4: Kronen und Kugeln. Ich warte an der Polizeiwache Altstadt. Am Marktplatz ist etwas passiert – wir brauchen dich.',
      replies: ['Ich komm zur Altstadt.', 'Was ist passiert?'],
    };
  }
  if (chapterIndex === 4) {
    return {
      id: 'm:chapter:5',
      threadId: 'vince',
      senderName: 'Vince Marlow',
      text: 'Kapitel 5: Neon Strip. Hier liegt Geld auf der Straße – und im Casino. Melde dich am Kino Lichtspielhaus, ich hab einen Plan.',
      replies: ['Ich bin dabei.', 'Was springt für mich raus?'],
    };
  }
  if (chapterIndex === 5) {
    return {
      id: 'm:chapter:6',
      threadId: 'ida',
      senderName: 'Kommissarin Ida Kern',
      text: 'Kapitel 6: Finale Lindenpark. Die Zentrale steckt im Lindenstadion. Danach entscheidet der Kronenturm. Sei bereit.',
      replies: ['Ich bin bereit.', 'Auf zum Finale.'],
    };
  }
  if (chapterIndex === 6) {
    return {
      id: 'm:chapter:7',
      threadId: 'ida',
      senderName: 'Kommissarin Ida Kern',
      text: 'Kapitel 7: Stille Beute. Ein Kurier mit einem Schlüssel führt uns zum Lagerhaus Hafenkai. Erst verfolgen, dann still einsteigen.',
      replies: ['Ich bin dran.', 'Kein Alarm, verstanden.'],
    };
  }
  if (chapterIndex === 7) {
    return {
      id: 'm:chapter:8',
      threadId: 'ida',
      senderName: 'Kommissarin Ida Kern',
      text: 'Kapitel 8: Showdown an der Wache. Die Fahndung läuft heiß – komm zum Marktplatz, dann sehen wir uns vor der Wache.',
      replies: ['Ich komm.', 'Diesmal endet es hier.'],
    };
  }
  if (chapterIndex === 8) {
    return {
      id: 'm:chapter:ende',
      threadId: 'mara',
      senderName: 'Mara',
      text: 'Du hast die Nacht überstanden. Was auch immer in Neon Bay passiert – du hast jetzt eine Geschichte zu erzählen.',
      replies: ['Bis bald, Mara.'],
    };
  }
  return null;
}

/** Nachricht von Herr Brandt, wenn eine Wohnung gekauft wurde. */
export function safehouseBoughtScript(id: SafehouseId, name: string): PhoneScript {
  return {
    id: `m:safehouse:${id}`,
    threadId: 'brandt',
    senderName: 'Herr Brandt',
    text: `Glückwunsch zum Kauf: ${name} gehört jetzt dir. Schlaf dich aus – im Safehouse speichert das Spiel und heilt dich voll.`,
    replies: ['Danke, Herr Brandt.', 'Gutes Geschäft.'],
  };
}

/** Nachricht eines NPCs, wenn er dir einen Tipp/Geschenk gegeben hat. */
export function npcTipScript(npcId: string, name: string, title: string, detail: string): PhoneScript {
  return {
    id: `m:tip:${npcId}`,
    threadId: npcId,
    senderName: name,
    text: `Tipp notiert – ${title}: ${detail}`,
    replies: ['Danke für den Tipp.', 'Merke ich mir.'],
  };
}

/** Kurzinfo für die Kontakte-App aus einem Tipp. */
export function npcContactFromGift(npcId: string, name: string, role: string, title: string): PhoneContact {
  return { id: npcId, name, role, info: `Tipp: ${title}` };
}
