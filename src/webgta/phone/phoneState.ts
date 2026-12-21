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

export type PhoneAppId =
  | 'map'
  | 'missions'
  | 'gangs'
  | 'messages'
  | 'car'
  | 'contacts'
  | 'settings'
  | 'bank'
  | 'notruf'
  | 'polizei'
  | 'camera'
  | 'radio'
  | 'notes'
  | 'wardrobe'
  | 'ausruestung'
  | 'career'
  | 'album'
  | 'advent'
  | 'daily'
  | 'feste'
  | 'turniere'
  | 'home'
  | 'crashlog';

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
  { id: 'polizei', label: 'Polizei', hint: 'Bußgeld, Anwalt, Haftbefehl', icon: '⚖', accent: '#4f8cff' },
  { id: 'camera', label: 'Kamera', hint: 'Foto & Galerie', icon: '◉', accent: '#ff7ad9' },
  { id: 'radio', label: 'Radio', hint: 'Sender & Lautstärke', icon: '♫', accent: '#ffb84d' },
  { id: 'notes', label: 'Notizen', hint: 'Kurze Texte', icon: '✎', accent: '#8ad1ff' },
  { id: 'wardrobe', label: 'Kleiderschrank', hint: 'Outfits & Kleidung', icon: '👕', accent: '#ffb86b' },
  { id: 'ausruestung', label: 'Ausrüstung', hint: 'Waffe, Anbauteile, Schutz', icon: '⛨', accent: '#7dffb2' },
  { id: 'career', label: 'Statistik', hint: 'Erfolge & Zahlen', icon: '▦', accent: '#ffd23f' },
  { id: 'album', label: 'Album', hint: 'Sammlung & Fotos', icon: '◈', accent: '#ffb347' },
  { id: 'advent', label: 'Adventskalender', hint: '24 Türchen', icon: '🎄', accent: '#ff5a4a' },
  { id: 'daily', label: 'Tagesaufgaben', hint: '3 Aufgaben täglich', icon: '✓', accent: '#7dffb2' },
  { id: 'feste', label: 'Feste', hint: 'Jahreszeiten-Feste', icon: '🎪', accent: '#ff8ec7' },
  { id: 'turniere', label: 'Turniere', hint: 'Ligen & Pokale', icon: '🏆', accent: '#ffd23f' },
  { id: 'home', label: 'Wohnung', hint: 'Miete, Möbel, Umzug', icon: '⌂', accent: '#ffb86b' },
  { id: 'crashlog', label: 'Fehlerprotokoll', hint: 'Abstürze & Meldungen', icon: '⚠', accent: '#ff7a7a' },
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

export interface PhoneNote {
  id: string;
  text: string;
  at: number;
}

export interface PhonePhoto {
  id: string;
  at: number;
  label: string;
  /** Kleines JPEG als Data-URL (kann bei fehlender Quelle null sein). */
  data: string | null;
}

export interface PhoneRadioSave {
  /** 0..2 = Sender, -1 = Radio aus. */
  stationIndex: number;
  muted: boolean;
}

export interface PhoneCallRecord {
  id: string;
  callerId: string;
  callerName: string;
  at: number;
  durationSec: number;
}

export interface PhoneSave {
  messages: PhoneMessage[];
  contacts: PhoneContact[];
  waypoint: PhoneWaypoint | null;
  transactions: PhoneTransaction[];
  notes: PhoneNote[];
  photos: PhonePhoto[];
  radio: PhoneRadioSave;
  calls: PhoneCallRecord[];
  /** Startseite (ab v10.1): angeheftete Apps in eigener Reihenfolge (optional für alte Stände). */
  pinnedApps?: PhoneAppId[];
  /** Eigene App-Reihenfolge (nur gültige App-IDs, additiv, optional für alte Stände). */
  appOrder?: PhoneAppId[];
  /** Weggewischte Startseiten-Meldungen (erscheinen bei neuer Lage wieder, optional). */
  dismissedNotifications?: string[];
}

export const PHONE_MAX_MESSAGES = 80;
export const PHONE_MAX_TRANSACTIONS = 40;
export const PHONE_MAX_NOTES = 30;
export const PHONE_MAX_PHOTOS = 6;
export const PHONE_MAX_CALLS = 20;
export const PHONE_MAX_PHOTO_CHARS = 160000;
export const PHONE_CAR_CALL_DELAY_MS = 2400;
/** Kartenausschnitt der Handy-Karte in Metern (ganze Stadt, zentriert um 0,0). */
export const PHONE_MAP_SPAN = 1600;

export function createDefaultPhoneSave(): PhoneSave {
  return {
    messages: [],
    contacts: [],
    waypoint: null,
    transactions: [],
    notes: [],
    photos: [],
    radio: { stationIndex: -1, muted: false },
    calls: [],
    pinnedApps: [],
    appOrder: [],
    dismissedNotifications: [],
  };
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

  if (Array.isArray(raw.notes)) {
    const seen = new Set<string>();
    for (const item of raw.notes) {
      if (!isRecord(item)) continue;
      const id = cleanText(item.id, 80);
      const text = cleanText(item.text, 280);
      if (!id || !text.trim() || seen.has(id)) continue;
      seen.add(id);
      out.notes.push({ id, text, at: Math.max(0, cleanNumber(item.at)) });
      if (out.notes.length >= PHONE_MAX_NOTES) break;
    }
  }

  if (Array.isArray(raw.photos)) {
    const seen = new Set<string>();
    for (const item of raw.photos) {
      if (!isRecord(item)) continue;
      const id = cleanText(item.id, 80);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const data = typeof item.data === 'string' && item.data.startsWith('data:image/')
        ? item.data.slice(0, PHONE_MAX_PHOTO_CHARS)
        : null;
      out.photos.push({
        id,
        at: Math.max(0, cleanNumber(item.at)),
        label: cleanText(item.label, 80) || 'Foto',
        data,
      });
      if (out.photos.length >= PHONE_MAX_PHOTOS) break;
    }
  }

  if (isRecord(raw.radio)) {
    const stationIndex = Math.round(cleanNumber(raw.radio.stationIndex, -1));
    out.radio = {
      stationIndex: stationIndex >= 0 && stationIndex <= 2 ? stationIndex : -1,
      muted: raw.radio.muted === true,
    };
  }

  if (Array.isArray(raw.calls)) {
    const seen = new Set<string>();
    for (const item of raw.calls) {
      if (!isRecord(item)) continue;
      const id = cleanText(item.id, 80);
      const callerId = cleanText(item.callerId, 60);
      if (!id || !callerId || seen.has(id)) continue;
      seen.add(id);
      out.calls.push({
        id,
        callerId,
        callerName: cleanText(item.callerName, 80) || 'Unbekannt',
        at: Math.max(0, cleanNumber(item.at)),
        durationSec: Math.max(0, Math.min(3600, cleanNumber(item.durationSec))),
      });
      if (out.calls.length >= PHONE_MAX_CALLS) break;
    }
  }

  // Startseite (ab v10.1): alte Stände ohne diese Felder starten leer.
  const appIds = new Set(PHONE_APPS.map((app) => app.id));
  const cleanAppIds = (value: unknown): PhoneAppId[] => {
    if (!Array.isArray(value)) return [];
    const ids: PhoneAppId[] = [];
    for (const item of value) {
      if (typeof item !== 'string' || !appIds.has(item as PhoneAppId) || ids.includes(item as PhoneAppId)) continue;
      ids.push(item as PhoneAppId);
    }
    return ids;
  };
  out.pinnedApps = cleanAppIds(raw.pinnedApps);
  out.appOrder = cleanAppIds(raw.appOrder);
  const dismissedNotifications: string[] = [];
  if (Array.isArray(raw.dismissedNotifications)) {
    const seenDismissed = new Set<string>();
    for (const item of raw.dismissedNotifications) {
      if (typeof item !== 'string') continue;
      const id = cleanText(item, 120);
      if (!id || seenDismissed.has(id)) continue;
      seenDismissed.add(id);
      dismissedNotifications.push(id);
      if (dismissedNotifications.length >= 40) break;
    }
  }
  out.dismissedNotifications = dismissedNotifications;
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
  if (!Object.prototype.hasOwnProperty.call(MISSION_SCRIPT_NAMES, missionId)) return [];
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
  if (!Object.prototype.hasOwnProperty.call(MISSION_SCRIPT_NAMES, missionId)) return [];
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
  'ch10-vorbereitung': {
    start: 'Vorbereitung: Ausrüstung an der Wache holen, zu Kalle in die Schrauberei, dann zu Vince ans Neonrad. Unauffällig bleiben.',
    done: 'Ausrüstung, Wagen, Rückendeckung. Es fehlt nur noch der Schlag.',
  },
  'ch10-durchfuehrung': {
    start: 'Das letzte Spiel: Kronenturm stürmen, zwei Wellen ausschalten, Akte sichern, Fahndung abschütteln und zur Abrechnung an den Hafenkai.',
    done: 'Alle stehen am Hafenkai. Jetzt entscheidest du, wie Neon Bay endet.',
  },
  'ch11-verfolgung': {
    start: 'Dorns Leute fahren mit den Bauplänen los. Bleib mit dem Auto dran und verliere den Wagen nicht aus den Augen.',
    done: 'Der Wagen hat am Werksparkplatz gehalten. Die Pläne liegen im Bürocontainer.',
  },
  'ch11-einbruch': {
    start: 'Einbruch ins Büro: Schleich zum Bürocontainer am Werksparkplatz und sichere die Baupläne, ohne gesehen zu werden.',
    done: 'Pläne gesichert. Dorn will Eisenkai und das Industriegebiet Ost platt machen.',
  },
  'ch11-gespraech': {
    start: 'Fahr zurück nach Eisenkai und sprich in der Schrauberei mit Kalle. Er weiß mehr über Dorn.',
    done: 'Kalle kennt Dorns nächsten Schritt: Industriegebiet Ost.',
  },
  'ch12-konfrontation': {
    start: 'Dorn wartet am Containerhof im Industriegebiet Ost. Stell dich seinen Leuten und dann ihm im Bürocontainer.',
    done: 'Dorn ist gestellt. Der Koffer liegt offen. Jetzt entscheidest du.',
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

// ------------------------------------------------------------ Notizen, Galerie, Radio, Anrufe, SMS, Bank

export function addPhoneNote(phone: PhoneSave, note: PhoneNote): { phone: PhoneSave; added: boolean } {
  const text = note.text.trim().slice(0, 280);
  if (!text) return { phone, added: false };
  if (phone.notes.some((entry) => entry.id === note.id)) return { phone, added: false };
  const notes = [{ ...note, text }, ...phone.notes].slice(0, PHONE_MAX_NOTES);
  return { phone: { ...phone, notes }, added: true };
}

export function deletePhoneNote(phone: PhoneSave, id: string): PhoneSave {
  if (!phone.notes.some((entry) => entry.id === id)) return phone;
  return { ...phone, notes: phone.notes.filter((entry) => entry.id !== id) };
}

export function addPhonePhoto(phone: PhoneSave, photo: PhonePhoto): { phone: PhoneSave; added: boolean } {
  if (phone.photos.some((entry) => entry.id === photo.id)) return { phone, added: false };
  const data = typeof photo.data === 'string' && photo.data.startsWith('data:image/')
    ? photo.data.slice(0, PHONE_MAX_PHOTO_CHARS)
    : null;
  const photos = [{ ...photo, data }, ...phone.photos].slice(0, PHONE_MAX_PHOTOS);
  return { phone: { ...phone, photos }, added: true };
}

export function deletePhonePhoto(phone: PhoneSave, id: string): PhoneSave {
  if (!phone.photos.some((entry) => entry.id === id)) return phone;
  return { ...phone, photos: phone.photos.filter((entry) => entry.id !== id) };
}

export function setPhoneRadio(phone: PhoneSave, radio: PhoneRadioSave): PhoneSave {
  const stationIndex = Number.isFinite(radio.stationIndex) ? Math.round(radio.stationIndex) : -1;
  return {
    ...phone,
    radio: {
      stationIndex: stationIndex >= 0 && stationIndex <= 2 ? stationIndex : -1,
      muted: radio.muted === true,
    },
  };
}

export function addPhoneCallRecord(
  phone: PhoneSave,
  record: PhoneCallRecord,
): { phone: PhoneSave; added: boolean } {
  if (phone.calls.some((entry) => entry.id === record.id)) return { phone, added: false };
  const calls = [record, ...phone.calls].slice(0, PHONE_MAX_CALLS);
  return { phone: { ...phone, calls }, added: true };
}

/** Vorgegebene SMS-Antworten beim Verfassen (je Figur leicht angepasst). */
export function phoneSmsOptions(callerId: string): readonly string[] {
  const specific: Readonly<Record<string, string>> = {
    mara: 'Was ist der nächste Auftrag?',
    kalle: 'Brauche ich ein Auto?',
    brandt: 'Hast du ein Auto für mich?',
    ida: 'Wo ist der nächste Hinweis?',
    vince: 'Was springt für mich raus?',
    hannes: 'Wie läuft es auf dem Hof?',
  };
  const extra = specific[callerId];
  return extra
    ? ['Bin unterwegs.', 'Alles klar.', extra]
    : ['Bin unterwegs.', 'Alles klar.', 'Ich melde mich später.'];
}

const PHONE_SMS_AUTO_REPLY: Readonly<Record<string, string>> = {
  mara: 'Alles klar. Ich melde mich, sobald es Neues gibt.',
  kalle: 'Verstanden. Die Werkstatt ist offen.',
  brandt: 'Danke für die Nachricht, ich kümmere mich.',
  ida: 'Notiert. Bleib wachsam in Neon Bay.',
  vince: 'Schon gehört. Melde dich, wenn du soweit bist.',
  hannes: 'Grüße vom Hof, bis bald.',
};

/** Verschickt eine SMS aus vorgegebenen Optionen und speichert eine kurze Antwort der Figur. */
export function sendPhoneSms(
  phone: PhoneSave,
  threadId: string,
  senderName: string,
  text: string,
  at: number,
): { phone: PhoneSave; sent: boolean; reply: PhoneMessage | null } {
  const clean = text.trim().slice(0, 280);
  if (!clean) return { phone, sent: false, reply: null };
  const contact = phone.contacts.find((entry) => entry.id === threadId) ?? PHONE_STORY_CONTACTS[threadId];
  const name = contact?.name ?? senderName;
  const stamp = Math.max(0, Math.round(at));
  const seq = phone.messages.filter((entry) => entry.threadId === threadId).length;
  const outId = `sms:${threadId}:${stamp}:${seq}`;
  const out: PhoneMessage = {
    id: outId,
    threadId,
    from: 'player',
    senderName: 'Du',
    text: clean,
    at: stamp,
    read: true,
    replies: [],
    answeredReplyId: null,
  };
  let next: PhoneSave = { ...phone, messages: [...phone.messages, out].slice(-PHONE_MAX_MESSAGES) };
  const replyId = `sms-reply:${threadId}:${stamp}:${seq}`;
  if (next.messages.some((entry) => entry.id === replyId)) {
    return { phone: next, sent: true, reply: null };
  }
  const reply: PhoneMessage = {
    id: replyId,
    threadId,
    from: 'contact',
    senderName: name,
    text: PHONE_SMS_AUTO_REPLY[threadId] ?? 'Alles klar, ich habe deine Nachricht.',
    at: stamp + 1,
    read: false,
    replies: [],
    answeredReplyId: null,
  };
  next = { ...next, messages: [...next.messages, reply].slice(-PHONE_MAX_MESSAGES) };
  return { phone: next, sent: true, reply };
}

export interface PhoneBankTransferResult {
  ok: boolean;
  reason?: 'amount' | 'funds' | 'recipient';
  message: string;
}

/** Prüft eine Überweisung an eine Figur (Bargeld auf dem Konto). */
export function validateBankTransfer(cash: number, amount: number, recipientId: string): PhoneBankTransferResult {
  if (!recipientId) return { ok: false, reason: 'recipient', message: 'Bitte eine Figur wählen.' };
  const safeAmount = Math.round(Number.isFinite(amount) ? amount : 0);
  if (safeAmount < 1) return { ok: false, reason: 'amount', message: 'Bitte einen Betrag ab 1 $ eingeben.' };
  if (!Number.isFinite(cash) || safeAmount > cash) {
    return { ok: false, reason: 'funds', message: 'Nicht genug Bargeld auf dem Konto.' };
  }
  return { ok: true, message: `Überweisung über ${safeAmount} $ bereit.` };
}

// ------------------------------------------------------------ Anrufe

export interface PhoneCallerDef {
  id: string;
  name: string;
  role: string;
  info: string;
}

/** Story-Figuren, die im Handy angerufen werden können. */
export const PHONE_CALL_CHARACTERS: readonly PhoneCallerDef[] = [
  PHONE_STORY_CONTACTS.mara!,
  PHONE_STORY_CONTACTS.kalle!,
  PHONE_STORY_CONTACTS.brandt!,
  PHONE_STORY_CONTACTS.ida!,
  PHONE_STORY_CONTACTS.vince!,
  PHONE_STORY_CONTACTS.hannes!,
];

export function getCallerDef(callerId: string): PhoneCallerDef | null {
  return PHONE_CALL_CHARACTERS.find((entry) => entry.id === callerId) ?? null;
}

export interface PhoneCallProgress {
  chapterIndex: number;
  finished: boolean;
}

const CALL_HINTS: Readonly<Record<string, { early: string[]; mid: string[]; late: string[] }>> = {
  mara: {
    early: [
      'Hey! Fahr erst mal die Missionen am gelben Marker ab – die bringen dich in der Stadt herum.',
      'Kleine Jobs wie Küstenjagd und Nachtkurier sind ein guter Start. Spar dein Bargeld!',
    ],
    mid: [
      'Du bist schon weit gekommen. Schau im Handy unter Missionen, welches Kapitel als Nächstes läuft.',
      'Kalle hat oft heiße Ware. Ruf ihn an, bevor du dich in etwas Großes stürzt.',
    ],
    late: [
      'Die Nacht wird ernst. Bleib in Bewegung und lies die SMS deiner Kontakte genau.',
      'Wenn es brenzlig wird: Verstecke dich oder ruf die Werkstatt an.',
    ],
  },
  kalle: {
    early: [
      'Komm in die Schrauberei am Eisenkai. Autos kaufen und umbauen lohnt sich früh.',
      'Tuning macht dein Auto schneller – aber pass auf dein Bargeld auf.',
    ],
    mid: [
      'Die Schattenfahrt ist ein guter Test. Bleib dran am Van, dann läuft es.',
      'In der Garage kannst du Autos einlagern. Rufe sie jederzeit übers Handy.',
    ],
    late: [
      'Mit der Fahndung im Nacken ist ein schnelles Auto Gold wert. Tuning hilft.',
      'Fahr nicht in Straßensperren. Nimm Abkürzungen durch die Seitenstraßen.',
    ],
  },
  brandt: {
    early: [
      'Im Autohaus an der Skyline-Allee bekommst du faire Preise.',
      'Ein eigenes Auto spart dir viel Laufarbeit in Neon Bay.',
    ],
    mid: [
      'Deine Garage füllt sich. Verkauf, was du nicht brauchst, und rüste auf.',
      'Rufe dein Auto über die Handy-App, dann steht es an der nächsten Straße.',
    ],
    late: [
      'Für Verfolgungsjagden brauchst du das richtige Fahrzeug. Schau in deiner Garage.',
      'Ein starkes Auto hält mehr aus als drei Streifenwagen.',
    ],
  },
  ida: {
    early: [
      'Ich bin Kommissarin Ida Kern. Die Altstadt wird später wichtig – bleib aufmerksam.',
      'Sammle Hinweise in der Stadt. Die Story öffnet sich mit jedem Kapitel.',
    ],
    mid: [
      'Schau in der Handy-App Missionen nach dem aktuellen Kapitel und Beat.',
      'Am Marktplatz und an der Wache Altstadt warten die nächsten Schritte.',
    ],
    late: [
      'Lagerhaus Hafenkai, Hafenkai-Schlüssel, Fahndung abschütteln – die Reihenfolge zählt.',
      'Vor der Wache Altstadt warten zwei Wellen. Halte Deckung und nutze Deckungsknöpfe.',
    ],
  },
  vince: {
    early: [
      'Hier ist Vince vom Neon Strip. Casino, Kino und Riesenrad – ich hab immer einen Plan.',
      'Später wird es auf dem Strip heiß. Spar dir etwas Geld für den Einsatz.',
    ],
    mid: [
      'Der Tresor im Casino ist voll. Bleib am Tisch ruhig, dann läuft es.',
      'Das Neon-Rennen ist schnell verdientes Geld – mit gutem Auto.',
    ],
    late: [
      'Vorsicht bei meinen Aufträgen – ich spiele gern doppelt.',
      'Wenn es am Neonrad knallt, wehr dich und verschwinde zur Lagune.',
    ],
  },
  hannes: {
    early: [
      'Hannes Brandl vom Bauernhof Kiefernbrunn. Landluft ist eine eigene Geschichte.',
      'Fahr raus aufs Land, wenn du eine Pause von der Stadt brauchst.',
    ],
    mid: [
      'Auf dem Hof wartet immer Arbeit: Ernte, Vieh, Feldbrand und mehr.',
      'In Kiefernbrunn kannst du gut Geld verdienen, ohne Fahndung in der Stadt.',
    ],
    late: [
      'Die Missionen auf dem Land sind auch neben der Hauptstory machbar.',
      'Schau im Handy unter Missionen bei Landluft, was als Nächstes offen ist.',
    ],
  },
};

/** Fortschrittsabhängige Hinweise einer Story-Figur für den Anruf. */
export function callHintsFor(callerId: string, progress: PhoneCallProgress): string[] {
  const entry = CALL_HINTS[callerId] ?? CALL_HINTS.mara!;
  const chapter = Math.max(0, Math.floor(progress.chapterIndex));
  if (progress.finished || chapter >= 7) return entry.late;
  if (chapter >= 3) return entry.mid;
  return entry.early;
}

export const PHONE_CALL_RING_MS = 1800;
export const PHONE_CALL_SUBTITLE_MS = 2600;

export type PhoneCallPhase = 'ringing' | 'connected' | 'ended';

export interface PhoneCallState {
  id: string;
  callerId: string;
  callerName: string;
  phase: PhoneCallPhase;
  startedAt: number;
  connectedAt: number | null;
  endedAt: number | null;
  subtitles: string[];
  subtitleIndex: number;
}

export function startPhoneCall(
  callerId: string,
  callerName: string,
  subtitles: readonly string[],
  at: number,
): PhoneCallState {
  const lines = subtitles.filter((line) => line.trim().length > 0);
  return {
    id: `call:${callerId}:${Math.round(at)}`,
    callerId,
    callerName,
    phase: 'ringing',
    startedAt: Math.max(0, at),
    connectedAt: null,
    endedAt: null,
    subtitles: lines.length > 0 ? [...lines] : ['…'],
    subtitleIndex: 0,
  };
}

/** Reine Zustandsmaschine: Klingeln → Abnehmen nach kurzer Zeit, Untertitel laufen weiter. */
export function advancePhoneCall(call: PhoneCallState, now: number): PhoneCallState {
  if (call.phase === 'ended') return call;
  const t = Math.max(0, now);
  if (call.phase === 'ringing') {
    if (t - call.startedAt < PHONE_CALL_RING_MS) return call;
    const connectedAt = call.startedAt + PHONE_CALL_RING_MS;
    const subtitleIndex = Math.floor((t - connectedAt) / PHONE_CALL_SUBTITLE_MS) % call.subtitles.length;
    return { ...call, phase: 'connected', connectedAt, subtitleIndex };
  }
  if (call.connectedAt === null) return call;
  const subtitleIndex = Math.floor((t - call.connectedAt) / PHONE_CALL_SUBTITLE_MS);
  const wrapped = ((subtitleIndex % call.subtitles.length) + call.subtitles.length) % call.subtitles.length;
  if (wrapped === call.subtitleIndex) return call;
  return { ...call, subtitleIndex: wrapped };
}

export function endPhoneCall(call: PhoneCallState, now: number): PhoneCallState {
  if (call.phase === 'ended') return call;
  return { ...call, phase: 'ended', endedAt: Math.max(call.startedAt, Math.round(now)) };
}

export function phoneCallDurationSec(call: PhoneCallState, now: number): number {
  if (call.connectedAt === null) return 0;
  const end = call.endedAt ?? Math.max(call.connectedAt, now);
  return Math.max(0, Math.round((end - call.connectedAt) / 1000));
}


/** Spieltasten, die bei offenem Handy nicht auslösen dürfen (ESC/H bleiben frei). */
const PHONE_BLOCKED_GAME_CODES: ReadonlySet<string> = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyF', 'KeyQ', 'KeyR', 'KeyG', 'KeyZ',
  'KeyV', 'KeyB', 'KeyP', 'KeyT', 'KeyM', 'KeyK', 'KeyL', 'KeyN', 'KeyX', 'KeyC', 'KeyU',
  'Space', 'Tab', 'ShiftLeft', 'ControlLeft', 'AltLeft',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9',
]);

export function isGameKeyBlockedWhilePhoneOpen(code: string): boolean {
  return PHONE_BLOCKED_GAME_CODES.has(code);
}
