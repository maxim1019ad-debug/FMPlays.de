/**
 * Multiplayer-Protokoll Version 1 (WebRTC-Host-Stern).
 * Kompakte JSON-Nachrichten mit Versionsnummer, strenger Validierung und reinen Hilfsfunktionen.
 * Keine DOM-/Three-Abhängigkeiten – direkt testbar.
 */

import { isRaceTrackId, type RaceTrackId } from '../races/raceData.ts';

export const PROTOCOL_VERSION = 1;

/** Weiche Obergrenze für einen Raum (inkl. Host). */
export const MAX_PLAYERS = 4;
/** Harte Obergrenze (Schutz vor zu vielen Verbindungen). */
export const HARD_MAX_PLAYERS = 8;

/** Abstand eigener Zustandsnachrichten (ca. 12–13×/s). */
export const STATE_INTERVAL_MS = 80;
/** Abstand der Host-Schnappschüsse an alle Clients. */
export const SNAPSHOT_INTERVAL_MS = 80;
/** Heartbeat/Ping-Abstand. */
export const HEARTBEAT_INTERVAL_MS = 3000;
/** Nach dieser Zeit ohne Lebenszeichen gilt ein Peer als getrennt. */
export const PEER_TIMEOUT_MS = 7000;
/** Puffer für die Interpolation fremder Autos. */
export const INTERPOLATION_DELAY_MS = 100;

export const NAME_MAX_LENGTH = 16;
export const ROOM_NAME_MAX_LENGTH = 24;
export const PASSWORD_MAX_LENGTH = 32;
export const PLAYER_PING_MAX_MS = 5000;
export const REASON_MAX_LENGTH = 120;
export const CHAT_MAX_LENGTH = 80;
export const CHAT_HISTORY_LIMIT = 6;
/** Mindestabstand zwischen zwei Chat-Nachrichten desselben Spielers (Schutz vor Spam). */
export const CHAT_MIN_INTERVAL_MS = 600;

/** Emotes (Runde 2): kurze Gesten, die über dem eigenen Auto/Spieler erscheinen. */
export const EMOTE_IDS = ['wave', 'dance', 'laugh', 'thumbsup', 'horn'] as const;
export type EmoteId = (typeof EMOTE_IDS)[number];
export const EMOTE_LABELS: Readonly<Record<EmoteId, string>> = {
  wave: '👋 Winkt',
  dance: '💃 Tanzt',
  laugh: '😂 Lacht',
  thumbsup: '👍 Daumen hoch',
  horn: '📯 Hupt',
};
export const EMOTE_DURATION_MS = 3600;

/** FX-Ereignisse anderer Spieler (nur Darstellung, keine Schusslogik). */
export const FX_KINDS = ['shot', 'explosion', 'firework', 'hit'] as const;
export type FxKind = (typeof FX_KINDS)[number];
export const FX_MAX_DISTANCE_M = 260;

/** Wörter, die im Chat sternchenweise gefiltert werden (ganze Wörter, Groß/Klein egal). */
export const CHAT_BLOCKED_WORDS: readonly string[] = [
  'fuck', 'shit', 'bitch', 'asshole', 'dick', 'pussy', 'nigger', 'nazi', 'hitler',
  'scheisse', 'scheiße', 'fotze', 'wichser', 'hurensohn', 'arschloch', 'idiot', 'porno',
];

/** Wie ein Spieler einem Raum beitritt: per Code, über die öffentliche Liste oder als Kurzabfrage. */
export type JoinVia = 'code' | 'public' | 'probe';
/** Offen für alle oder nur mit Code (Host-Einstellung). */
export type RoomAccess = 'open' | 'code';

export interface ChatEntry {
  /** Peer-ID des Absenders. */
  from: string;
  /** Anzeigename des Absenders. */
  name: string;
  text: string;
  at: number;
}

/** Warum eine Sitzung beendet wurde (steuert Reconnect/Host-Wechsel in der Oberfläche). */
export type ClosedCode =
  | 'left'
  | 'kicked'
  | 'host-closed'
  | 'host-lost'
  | 'timeout'
  | 'error'
  | 'rejected';

/** Die 7 wählbaren Fahrzeuge (6 aus VEHICLE_SPECS + Neon Van). */
export const MULTIPLAYER_VEHICLE_IDS = [
  'kestrel240',
  'viperaRS',
  'bronto440',
  'terraHauler',
  'cityCab90',
  'precinct9',
  'neonVan',
] as const;
export type MultiplayerVehicleId = (typeof MULTIPLAYER_VEHICLE_IDS)[number];
export const DEFAULT_VEHICLE_ID: MultiplayerVehicleId = 'kestrel240';
export const DEFAULT_VEHICLE_COLOR = 0x2f6f7a;

/** Lack-Auswahl in der Lobby (Name → Farbwert). */
export const DRIVER_COLOR_PALETTE: ReadonlyArray<{ name: string; color: number }> = [
  { name: 'Petrol', color: 0x2f6f7a },
  { name: 'Rot', color: 0xc41f2b },
  { name: 'Orange', color: 0xe0661a },
  { name: 'Waldgrün', color: 0x2e4a35 },
  { name: 'Taxi-Gelb', color: 0xf2b705 },
  { name: 'Nachtblau', color: 0x1c2f5e },
  { name: 'Weiß', color: 0xf2f4f8 },
  { name: 'Schwarz', color: 0x14161c },
  { name: 'Violett', color: 0x7c3aed },
  { name: 'Pink', color: 0xff3fa4 },
];

export interface DriverProfile {
  name: string;
  model: MultiplayerVehicleId;
  color: number;
  /** Optionale Crew-Farbe (aus der Crew/Freundesliste), färbt Namensschild und Kartenpunkt. */
  crewColor?: number;
}

export interface PlayerInfo {
  id: string;
  name: string;
  model: MultiplayerVehicleId;
  color: number;
  ready: boolean;
  /** Gemessener Ping in ms (0 = Host, null = unbekannt). */
  ping?: number | null;
  /** Optionale Crew-Farbe des Spielers. */
  crewColor?: number;
}

export interface DriverState {
  x: number;
  z: number;
  h: number;
  s: number;
  inCar: boolean;
  model: MultiplayerVehicleId;
  color: number;
  /** Sichtbare Gesundheit 0..1 (Auto bzw. Spieler), optional für alte Clients. */
  hp?: number;
  /** Aktuelle Geste (läuft nach EMOTE_DURATION_MS ab), null = keine. */
  emote?: EmoteId | null;
  /** Hupe gedrückt (für Hupen-Sync). */
  horn?: boolean;
  /** Blinker: -1 links, 1 rechts, 0 aus, undefined = unbekannt. */
  indicator?: -1 | 0 | 1;
}

/**
 * Eine Zeile im Host-Schnappschuss: [id, x, z, h, s, inCar(0/1), model, color, hp?, emote?, indicator?, horn?].
 * Alte Clients senden/lesen nur die ersten 8 Felder; die Zusatzfelder sind optional.
 */
export type SnapshotEntry = [
  string,
  number,
  number,
  number,
  number,
  0 | 1,
  MultiplayerVehicleId,
  number,
  ...(number | EmoteId | null | undefined)[],
];

/** Begrüßung, die ein Client beim Verbinden als PeerJS-Metadatum mitschickt. */
export interface HelloMeta {
  v: number;
  name: string;
  model: MultiplayerVehicleId;
  color: number;
  via?: JoinVia;
  /** Optionales Raum-Passwort (nur für geschützte private Räume). */
  pass?: string;
  crewColor?: number;
}

export interface FxEvent {
  kind: FxKind;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  weapon: string;
}

export type ClientMessage =
  | { t: 'ready'; v: number; ready: boolean }
  | { t: 'profile'; v: number; name: string; model: MultiplayerVehicleId; color: number; crewColor?: number }
  | { t: 'state'; v: number; x: number; z: number; h: number; s: number; inCar: boolean; model: MultiplayerVehicleId; color: number; hp?: number; emote?: EmoteId | null; horn?: boolean; indicator?: -1 | 0 | 1 }
  | { t: 'ping'; v: number; at: number }
  | { t: 'rtt'; v: number; ms: number }
  | { t: 'chat'; v: number; text: string }
  | { t: 'emote'; v: number; emote: EmoteId }
  | ({ t: 'fx'; v: number } & FxEvent)
  | { t: 'act'; v: number; action: 'join' | 'leave' | 'ring' | 'deliver'; kind: 'race' | 'coop' | 'heist' | 'cruise'; index: number; x: number; z: number }
  | { t: 'leave'; v: number };

export type HostMessage =
  | { t: 'welcome'; v: number; you: string; code: string; players: PlayerInfo[]; started: boolean; access: RoomAccess; maxPlayers: number; roomName?: string }
  | { t: 'room'; v: number; players: PlayerInfo[]; started: boolean; access: RoomAccess; maxPlayers: number; roomName?: string }
  | { t: 'start'; v: number; at: number }
  | { t: 'snap'; v: number; at: number; p: SnapshotEntry[] }
  | { t: 'pong'; v: number; at: number }
  | { t: 'info'; v: number; players: number; maxPlayers: number; access: RoomAccess }
  | { t: 'chat'; v: number; from: string; name: string; text: string; at: number }
  | { t: 'emote'; v: number; from: string; name: string; emote: EmoteId; at: number }
  | ({ t: 'fx'; v: number; from: string; at: number } & FxEvent)
  | { t: 'act'; v: number; a: import('./activities.ts').ActivitySnapshot | null }
  | { t: 'kicked'; v: number; reason: string }
  | { t: 'closed'; v: number; reason: string };

export type NetMessage = ClientMessage | HostMessage;

export function isVehicleId(value: unknown): value is MultiplayerVehicleId {
  return typeof value === 'string' && (MULTIPLAYER_VEHICLE_IDS as readonly string[]).includes(value);
}

/** Bereinigt einen Spielernamen: Steuerzeichen raus, Leerraum zusammen, max. 16 Zeichen. */
export function sanitizeName(value: unknown): string {
  if (typeof value !== 'string') return 'Fahrer';
  // Steuerzeichen entfernen, dann Leerraum zusammenfassen.
  let out = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    out += code < 32 || code === 127 ? ' ' : char;
  }
  out = out.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX_LENGTH);
  return out || 'Fahrer';
}

export function sanitizeVehicle(value: unknown): MultiplayerVehicleId {
  return isVehicleId(value) ? value : DEFAULT_VEHICLE_ID;
}

export function sanitizeColor(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_VEHICLE_COLOR;
  const int = Math.trunc(value);
  if (int < 0 || int > 0xffffff) return DEFAULT_VEHICLE_COLOR;
  return int;
}

export function sanitizeProfile(input: { name?: unknown; model?: unknown; color?: unknown; crewColor?: unknown }): DriverProfile {
  const profile: DriverProfile = {
    name: sanitizeName(input.name),
    model: sanitizeVehicle(input.model),
    color: sanitizeColor(input.color),
  };
  if (typeof input.crewColor === 'number' && Number.isFinite(input.crewColor)) {
    const crew = Math.trunc(input.crewColor);
    if (crew >= 0 && crew <= 0xffffff) profile.crewColor = crew;
  }
  return profile;
}

/** Bereinigt einen Raumnamen (max. 24 Zeichen, leer erlaubt). */
export function sanitizeRoomName(value: unknown): string {
  if (typeof value !== 'string') return '';
  let out = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    out += code < 32 || code === 127 ? ' ' : char;
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, ROOM_NAME_MAX_LENGTH);
}

/** Bereinigt ein optionales Raum-Passwort (max. 32 Zeichen, leer = keins). */
export function sanitizePassword(value: unknown): string {
  if (typeof value !== 'string') return '';
  let out = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    out += code < 32 || code === 127 ? '' : char;
  }
  return out.trim().slice(0, PASSWORD_MAX_LENGTH);
}

export function sanitizeReason(value: unknown, fallback = 'Verbindung getrennt.'): string {
  if (typeof value !== 'string') return fallback;
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, REASON_MAX_LENGTH);
  return text || fallback;
}

/** Bereinigt eine Chat-Nachricht: Steuerzeichen raus, Leerraum zusammen, max. 80 Zeichen. */
export function sanitizeChatText(value: unknown): string {
  if (typeof value !== 'string') return '';
  let out = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    out += code < 32 || code === 127 ? ' ' : char;
  }
  return filterChatWords(out.replace(/\s+/g, ' ').trim()).slice(0, CHAT_MAX_LENGTH);
}

/** Ersetzt gesperrte Wörter (ganze Wörter, Groß/Klein egal) durch *** . */
export function filterChatWords(text: string): string {
  if (!text) return '';
  let out = text;
  for (const word of CHAT_BLOCKED_WORDS) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(^|[^A-Za-zÄÖÜäöüß0-9])(${escaped})(?=$|[^A-Za-zÄÖÜäöüß0-9])`, 'gi');
    out = out.replace(pattern, (_match, prefix: string) => `${prefix}***`);
  }
  return out;
}

export function isEmoteId(value: unknown): value is EmoteId {
  return typeof value === 'string' && (EMOTE_IDS as readonly string[]).includes(value);
}

export function sanitizeEmote(value: unknown): EmoteId | null {
  return isEmoteId(value) ? value : null;
}

export function isFxKind(value: unknown): value is FxKind {
  return typeof value === 'string' && (FX_KINDS as readonly string[]).includes(value);
}

function clamp01(value: unknown, fallback = 1): number {
  const n = finite(value);
  if (n === null) return fallback;
  return Math.max(0, Math.min(1, Math.round(n * 100) / 100));
}

function parseIndicator(value: unknown): -1 | 0 | 1 | undefined {
  const n = finite(value);
  if (n === null) return undefined;
  if (n === 0) return 0;
  return n < 0 ? -1 : 1;
}

function sanitizeWeaponTag(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[^a-z0-9_]/gi, '').slice(0, 16);
}

function parseFxEvent(data: Record<string, unknown>): FxEvent | null {
  if (!isFxKind(data.kind)) return null;
  const x = finite(data.x);
  const y = finite(data.y);
  const z = finite(data.z);
  if (x === null || y === null || z === null) return null;
  if (Math.abs(x) > 20000 || Math.abs(z) > 20000 || Math.abs(y) > 5000) return null;
  const dx = finite(data.dx) ?? 0;
  const dy = finite(data.dy) ?? 0;
  const dz = finite(data.dz) ?? 0;
  return {
    kind: data.kind,
    x,
    y,
    z,
    dx: Math.max(-1, Math.min(1, dx)),
    dy: Math.max(-1, Math.min(1, dy)),
    dz: Math.max(-1, Math.min(1, dz)),
    weapon: sanitizeWeaponTag(data.weapon),
  };
}

function parseActivitySnapshot(raw: unknown): import('./activities.ts').ActivitySnapshot | null {
  if (!isRecord(raw)) return null;
  const kind =
    raw.kind === 'race' || raw.kind === 'coop' || raw.kind === 'heist' || raw.kind === 'cruise' ? raw.kind : null;
  const phase = raw.phase === 'countdown' || raw.phase === 'running' || raw.phase === 'finished' ? raw.phase : null;
  if (!kind || !phase) return null;
  if (!Array.isArray(raw.participants)) return null;
  const participants: import('./activities.ts').ActivityParticipant[] = [];
  for (const item of raw.participants.slice(0, 8)) {
    if (!isRecord(item)) continue;
    const id = sanitizeSenderId(item.id);
    if (!id) continue;
    const progress = finite(item.progress);
    const place = finite(item.place);
    const finishedAt = finite(item.finishedAt);
    participants.push({
      id,
      name: sanitizeName(item.name),
      progress: Math.max(0, Math.min(64, Math.floor(progress ?? 0))),
      finished: item.finished === true,
      finishedAt: finishedAt === null ? null : finishedAt,
      place: place === null ? null : Math.max(1, Math.min(8, Math.floor(place))),
      points: Math.max(0, Math.min(100000, Math.floor(finite(item.points) ?? 0))),
    });
  }
  if (participants.length === 0) return null;
  const startsAt = finite(raw.startsAt) ?? 0;
  const endsAt = finite(raw.endsAt);
  const total = Math.max(1, Math.min(64, Math.floor(finite(raw.total) ?? 1)));
  const reward = Math.max(0, Math.min(100000, Math.floor(finite(raw.reward) ?? 0)));
  const winnerIdRaw = typeof raw.winnerId === 'string' ? sanitizeSenderId(raw.winnerId) : '';
  const winnerId = winnerIdRaw && participants.some((p) => p.id === winnerIdRaw) ? winnerIdRaw : null;
  const out: import('./activities.ts').ActivitySnapshot = {
    kind,
    phase,
    startsAt,
    endsAt,
    participants,
    winnerId,
    winnerName: winnerId ? sanitizeName(raw.winnerName) : null,
    total,
    reward,
    teamPoints: Math.max(0, Math.min(1000000, Math.floor(finite(raw.teamPoints) ?? 0))),
    startedAt: finite(raw.startedAt) ?? startsAt,
    updatedAt: finite(raw.updatedAt) ?? 0,
  };
  if (kind === 'race' && isRaceTrackId(raw.trackId)) {
    out.trackId = raw.trackId as RaceTrackId;
    if (typeof raw.trackName === 'string') out.trackName = sanitizeName(raw.trackName);
  }
  return out;
}

export function sanitizeSenderId(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 64);
}

export function sanitizeAccess(value: unknown): RoomAccess {
  return value === 'code' ? 'code' : 'open';
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function parseMaxPlayers(value: unknown): number {
  const n = finite(value);
  if (n === null) return MAX_PLAYERS;
  return Math.max(2, Math.min(HARD_MAX_PLAYERS, Math.floor(n)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function encodeHello(profile: DriverProfile, via: JoinVia = 'code', password?: string): HelloMeta {
  const meta: HelloMeta = {
    v: PROTOCOL_VERSION,
    name: profile.name,
    model: profile.model,
    color: profile.color,
  };
  if (via !== 'code') meta.via = via;
  const pass = sanitizePassword(password);
  if (pass) meta.pass = pass;
  if (typeof profile.crewColor === 'number' && Number.isFinite(profile.crewColor)) meta.crewColor = profile.crewColor;
  return meta;
}

export function parseHelloInfo(raw: unknown): { profile: DriverProfile; via: JoinVia; password: string } | null {
  if (!isRecord(raw)) return null;
  if (finite(raw.v) !== PROTOCOL_VERSION) return null;
  const via: JoinVia = raw.via === 'public' || raw.via === 'probe' ? raw.via : 'code';
  return {
    profile: sanitizeProfile({ name: raw.name, model: raw.model, color: raw.color, crewColor: raw.crewColor }),
    via,
    password: sanitizePassword(raw.pass),
  };
}

export function parseHello(raw: unknown): DriverProfile | null {
  return parseHelloInfo(raw)?.profile ?? null;
}

function parsePlayerInfo(raw: unknown): PlayerInfo | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  const pingRaw = finite(raw.ping);
  const player: PlayerInfo = {
    id: raw.id,
    name: sanitizeName(raw.name),
    model: sanitizeVehicle(raw.model),
    color: sanitizeColor(raw.color),
    ready: raw.ready === true,
  };
  if (pingRaw !== null) player.ping = Math.max(0, Math.min(PLAYER_PING_MAX_MS, Math.round(pingRaw)));
  if (typeof raw.crewColor === 'number' && Number.isFinite(raw.crewColor)) {
    const crew = Math.trunc(raw.crewColor);
    if (crew >= 0 && crew <= 0xffffff) player.crewColor = crew;
  }
  return player;
}

function parsePlayerList(raw: unknown, max: number): PlayerInfo[] | null {
  if (!Array.isArray(raw)) return null;
  const out: PlayerInfo[] = [];
  for (const item of raw.slice(0, max)) {
    const player = parsePlayerInfo(item);
    if (player) out.push(player);
  }
  return out;
}

function parseSnapshotEntries(raw: unknown): SnapshotEntry[] | null {
  if (!Array.isArray(raw)) return null;
  const out: SnapshotEntry[] = [];
  for (const item of raw.slice(0, HARD_MAX_PLAYERS + 1)) {
    if (!Array.isArray(item) || item.length < 8) continue;
    const id = item[0];
    const x = finite(item[1]);
    const z = finite(item[2]);
    const h = finite(item[3]);
    const s = finite(item[4]);
    if (typeof id !== 'string' || !id || x === null || z === null || h === null || s === null) continue;
    const entry: SnapshotEntry = [
      id,
      x,
      z,
      h,
      s,
      item[5] === 1 || item[5] === true ? 1 : 0,
      sanitizeVehicle(item[6]),
      sanitizeColor(item[7]),
    ];
    if (item.length >= 9) entry.push(clamp01(item[8]));
    if (item.length >= 10) entry.push(sanitizeEmote(item[9]));
    if (item.length >= 11) {
      const indicator = parseIndicator(item[10]);
      entry.push(indicator === undefined ? 0 : indicator + 1);
    }
    if (item.length >= 12) entry.push(item[11] === 1 || item[11] === true ? 1 : 0);
    out.push(entry);
  }
  return out;
}

/** Kodiert eine Nachricht als kompakten JSON-String. */
export function encodeMessage(message: NetMessage): string {
  return JSON.stringify(message);
}

/** Dekodiert JSON-Text sicher (ungültiges JSON → null). */
export function decodeJson(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** Validiert eine Client→Host-Nachricht. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  const data = decodeJson(raw);
  if (!isRecord(data)) return null;
  if (finite(data.v) !== PROTOCOL_VERSION) return null;
  const t = data.t;
  if (t === 'ready') {
    return { t: 'ready', v: PROTOCOL_VERSION, ready: data.ready === true };
  }
  if (t === 'profile') {
    const message: Extract<ClientMessage, { t: 'profile' }> = {
      t: 'profile',
      v: PROTOCOL_VERSION,
      name: sanitizeName(data.name),
      model: sanitizeVehicle(data.model),
      color: sanitizeColor(data.color),
    };
    if (typeof data.crewColor === 'number' && Number.isFinite(data.crewColor)) {
      const crew = Math.trunc(data.crewColor);
      if (crew >= 0 && crew <= 0xffffff) message.crewColor = crew;
    }
    return message;
  }
  if (t === 'state') {
    const x = finite(data.x);
    const z = finite(data.z);
    const h = finite(data.h);
    const s = finite(data.s);
    if (x === null || z === null || h === null || s === null) return null;
    if (Math.abs(x) > 20000 || Math.abs(z) > 20000) return null;
    const message: Extract<ClientMessage, { t: 'state' }> = {
      t: 'state',
      v: PROTOCOL_VERSION,
      x,
      z,
      h,
      s: Math.max(-200, Math.min(200, s)),
      inCar: data.inCar === true,
      model: sanitizeVehicle(data.model),
      color: sanitizeColor(data.color),
    };
    if (data.hp !== undefined) message.hp = clamp01(data.hp);
    if (data.emote !== undefined) message.emote = sanitizeEmote(data.emote);
    if (data.horn !== undefined) message.horn = data.horn === true;
    if (data.indicator !== undefined) {
      const indicator = parseIndicator(data.indicator);
      if (indicator !== undefined) message.indicator = indicator;
    }
    return message;
  }
  if (t === 'emote') {
    const emote = sanitizeEmote(data.emote);
    return emote ? { t: 'emote', v: PROTOCOL_VERSION, emote } : null;
  }
  if (t === 'fx') {
    const fx = parseFxEvent(data);
    return fx ? { t: 'fx', v: PROTOCOL_VERSION, ...fx } : null;
  }
  if (t === 'act') {
    const action =
      data.action === 'join' || data.action === 'leave' || data.action === 'ring' || data.action === 'deliver'
        ? data.action
        : null;
    const kind =
      data.kind === 'race' || data.kind === 'coop' || data.kind === 'heist' || data.kind === 'cruise' ? data.kind : null;
    const x = finite(data.x);
    const z = finite(data.z);
    const index = finite(data.index);
    if (!action || !kind || x === null || z === null || index === null) return null;
    if (Math.abs(x) > 20000 || Math.abs(z) > 20000) return null;
    return { t: 'act', v: PROTOCOL_VERSION, action, kind, index: Math.max(0, Math.min(64, Math.floor(index))), x, z };
  }
  if (t === 'ping') {
    const at = finite(data.at);
    return at === null ? null : { t: 'ping', v: PROTOCOL_VERSION, at };
  }
  if (t === 'rtt') {
    const ms = finite(data.ms);
    if (ms === null) return null;
    return { t: 'rtt', v: PROTOCOL_VERSION, ms: Math.max(0, Math.min(PLAYER_PING_MAX_MS, Math.round(ms))) };
  }
  if (t === 'chat') {
    const text = sanitizeChatText(data.text);
    return text ? { t: 'chat', v: PROTOCOL_VERSION, text } : null;
  }
  if (t === 'leave') {
    return { t: 'leave', v: PROTOCOL_VERSION };
  }
  return null;
}

/** Validiert eine Host→Client-Nachricht. */
export function parseHostMessage(raw: unknown): HostMessage | null {
  const data = decodeJson(raw);
  if (!isRecord(data)) return null;
  if (finite(data.v) !== PROTOCOL_VERSION) return null;
  const t = data.t;
  if (t === 'welcome') {
    if (typeof data.you !== 'string' || !data.you) return null;
    const players = parsePlayerList(data.players, HARD_MAX_PLAYERS + 1);
    if (!players) return null;
    return {
      t: 'welcome',
      v: PROTOCOL_VERSION,
      you: data.you,
      code: typeof data.code === 'string' ? data.code : '',
      players,
      started: data.started === true,
      access: sanitizeAccess(data.access),
      maxPlayers: parseMaxPlayers(data.maxPlayers),
      ...(typeof data.roomName === 'string' ? { roomName: sanitizeRoomName(data.roomName) } : {}),
    };
  }
  if (t === 'room') {
    const players = parsePlayerList(data.players, HARD_MAX_PLAYERS + 1);
    if (!players) return null;
    return {
      t: 'room',
      v: PROTOCOL_VERSION,
      players,
      started: data.started === true,
      access: sanitizeAccess(data.access),
      maxPlayers: parseMaxPlayers(data.maxPlayers),
      ...(typeof data.roomName === 'string' ? { roomName: sanitizeRoomName(data.roomName) } : {}),
    };
  }
  if (t === 'start') {
    const at = finite(data.at);
    return { t: 'start', v: PROTOCOL_VERSION, at: at ?? 0 };
  }
  if (t === 'snap') {
    const at = finite(data.at) ?? 0;
    const p = parseSnapshotEntries(data.p);
    if (!p) return null;
    return { t: 'snap', v: PROTOCOL_VERSION, at, p };
  }
  if (t === 'pong') {
    const at = finite(data.at);
    return at === null ? null : { t: 'pong', v: PROTOCOL_VERSION, at };
  }
  if (t === 'info') {
    const players = finite(data.players);
    const maxPlayers = finite(data.maxPlayers);
    if (players === null || maxPlayers === null) return null;
    return {
      t: 'info',
      v: PROTOCOL_VERSION,
      players: Math.max(0, Math.min(HARD_MAX_PLAYERS, Math.floor(players))),
      maxPlayers: Math.max(2, Math.min(HARD_MAX_PLAYERS, Math.floor(maxPlayers))),
      access: sanitizeAccess(data.access),
    };
  }
  if (t === 'chat') {
    const from = sanitizeSenderId(data.from);
    const text = sanitizeChatText(data.text);
    if (!from || !text) return null;
    return {
      t: 'chat',
      v: PROTOCOL_VERSION,
      from,
      name: sanitizeName(data.name),
      text,
      at: finite(data.at) ?? 0,
    };
  }
  if (t === 'emote') {
    const from = sanitizeSenderId(data.from);
    const emote = sanitizeEmote(data.emote);
    if (!from || !emote) return null;
    return {
      t: 'emote',
      v: PROTOCOL_VERSION,
      from,
      name: sanitizeName(data.name),
      emote,
      at: finite(data.at) ?? 0,
    };
  }
  if (t === 'fx') {
    const from = sanitizeSenderId(data.from);
    const fx = parseFxEvent(data);
    if (!from || !fx) return null;
    return { t: 'fx', v: PROTOCOL_VERSION, from, at: finite(data.at) ?? 0, ...fx };
  }
  if (t === 'act') {
    if (data.a === null || data.a === undefined) return { t: 'act', v: PROTOCOL_VERSION, a: null };
    const a = parseActivitySnapshot(data.a);
    if (!a) return null;
    return { t: 'act', v: PROTOCOL_VERSION, a };
  }
  if (t === 'kicked') {
    return { t: 'kicked', v: PROTOCOL_VERSION, reason: sanitizeReason(data.reason, 'Du wurdest entfernt.') };
  }
  if (t === 'closed') {
    return { t: 'closed', v: PROTOCOL_VERSION, reason: sanitizeReason(data.reason, 'Der Raum wurde geschlossen.') };
  }
  return null;
}

/** Baut einen Schnappschuss-Eintrag aus Spieler-ID und Zustand. */
export function toSnapshotEntry(id: string, state: DriverState): SnapshotEntry {
  const indicator = state.indicator === -1 ? 0 : state.indicator === 1 ? 2 : 1;
  return [
    id,
    Math.round(state.x * 100) / 100,
    Math.round(state.z * 100) / 100,
    Math.round(state.h * 1000) / 1000,
    Math.round(state.s * 10) / 10,
    state.inCar ? 1 : 0,
    state.model,
    state.color,
    clamp01(state.hp ?? 1),
    state.emote ?? null,
    indicator,
    state.horn ? 1 : 0,
  ];
}

/** Wandelt einen Schnappschuss-Eintrag in einen Zustand um. */
export function fromSnapshotEntry(entry: SnapshotEntry): { id: string; state: DriverState } {
  const state: DriverState = {
    x: entry[1],
    z: entry[2],
    h: entry[3],
    s: entry[4],
    inCar: entry[5] === 1,
    model: entry[6],
    color: entry[7],
  };
  if (entry.length >= 9) state.hp = clamp01(entry[8]);
  if (entry.length >= 10) state.emote = sanitizeEmote(entry[9]);
  if (entry.length >= 11) {
    const raw = finite(entry[10]);
    state.indicator = raw === null || raw === 1 ? 0 : raw <= 0 ? -1 : 1;
  }
  if (entry.length >= 12) state.horn = entry[11] === 1;
  return { id: entry[0], state };
}
