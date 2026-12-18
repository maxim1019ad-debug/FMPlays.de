/**
 * Multiplayer-Protokoll Version 1 (WebRTC-Host-Stern).
 * Kompakte JSON-Nachrichten mit Versionsnummer, strenger Validierung und reinen Hilfsfunktionen.
 * Keine DOM-/Three-Abhängigkeiten – direkt testbar.
 */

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
export const REASON_MAX_LENGTH = 120;
export const CHAT_MAX_LENGTH = 80;
export const CHAT_HISTORY_LIMIT = 6;
/** Mindestabstand zwischen zwei Chat-Nachrichten desselben Spielers (Schutz vor Spam). */
export const CHAT_MIN_INTERVAL_MS = 600;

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
}

export interface PlayerInfo {
  id: string;
  name: string;
  model: MultiplayerVehicleId;
  color: number;
  ready: boolean;
}

export interface DriverState {
  x: number;
  z: number;
  h: number;
  s: number;
  inCar: boolean;
  model: MultiplayerVehicleId;
  color: number;
}

/** Eine Zeile im Host-Schnappschuss: [id, x, z, h, s, inCar(0/1), model, color]. */
export type SnapshotEntry = [string, number, number, number, number, 0 | 1, MultiplayerVehicleId, number];

/** Begrüßung, die ein Client beim Verbinden als PeerJS-Metadatum mitschickt. */
export interface HelloMeta {
  v: number;
  name: string;
  model: MultiplayerVehicleId;
  color: number;
  via?: JoinVia;
}

export type ClientMessage =
  | { t: 'ready'; v: number; ready: boolean }
  | { t: 'profile'; v: number; name: string; model: MultiplayerVehicleId; color: number }
  | { t: 'state'; v: number; x: number; z: number; h: number; s: number; inCar: boolean; model: MultiplayerVehicleId; color: number }
  | { t: 'ping'; v: number; at: number }
  | { t: 'chat'; v: number; text: string }
  | { t: 'leave'; v: number };

export type HostMessage =
  | { t: 'welcome'; v: number; you: string; code: string; players: PlayerInfo[]; started: boolean; access: RoomAccess; maxPlayers: number }
  | { t: 'room'; v: number; players: PlayerInfo[]; started: boolean; access: RoomAccess; maxPlayers: number }
  | { t: 'start'; v: number; at: number }
  | { t: 'snap'; v: number; at: number; p: SnapshotEntry[] }
  | { t: 'pong'; v: number; at: number }
  | { t: 'info'; v: number; players: number; maxPlayers: number; access: RoomAccess }
  | { t: 'chat'; v: number; from: string; name: string; text: string; at: number }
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

export function sanitizeProfile(input: { name?: unknown; model?: unknown; color?: unknown }): DriverProfile {
  return {
    name: sanitizeName(input.name),
    model: sanitizeVehicle(input.model),
    color: sanitizeColor(input.color),
  };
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
  return out.replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX_LENGTH);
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

export function encodeHello(profile: DriverProfile, via: JoinVia = 'code'): HelloMeta {
  const meta: HelloMeta = {
    v: PROTOCOL_VERSION,
    name: profile.name,
    model: profile.model,
    color: profile.color,
  };
  if (via !== 'code') meta.via = via;
  return meta;
}

export function parseHelloInfo(raw: unknown): { profile: DriverProfile; via: JoinVia } | null {
  if (!isRecord(raw)) return null;
  if (finite(raw.v) !== PROTOCOL_VERSION) return null;
  const via: JoinVia = raw.via === 'public' || raw.via === 'probe' ? raw.via : 'code';
  return {
    profile: sanitizeProfile({ name: raw.name, model: raw.model, color: raw.color }),
    via,
  };
}

export function parseHello(raw: unknown): DriverProfile | null {
  return parseHelloInfo(raw)?.profile ?? null;
}

function parsePlayerInfo(raw: unknown): PlayerInfo | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  return {
    id: raw.id,
    name: sanitizeName(raw.name),
    model: sanitizeVehicle(raw.model),
    color: sanitizeColor(raw.color),
    ready: raw.ready === true,
  };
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
    out.push([
      id,
      x,
      z,
      h,
      s,
      item[5] === 1 || item[5] === true ? 1 : 0,
      sanitizeVehicle(item[6]),
      sanitizeColor(item[7]),
    ]);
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
    return {
      t: 'profile',
      v: PROTOCOL_VERSION,
      name: sanitizeName(data.name),
      model: sanitizeVehicle(data.model),
      color: sanitizeColor(data.color),
    };
  }
  if (t === 'state') {
    const x = finite(data.x);
    const z = finite(data.z);
    const h = finite(data.h);
    const s = finite(data.s);
    if (x === null || z === null || h === null || s === null) return null;
    if (Math.abs(x) > 20000 || Math.abs(z) > 20000) return null;
    return {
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
  }
  if (t === 'ping') {
    const at = finite(data.at);
    return at === null ? null : { t: 'ping', v: PROTOCOL_VERSION, at };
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
  return [
    id,
    Math.round(state.x * 100) / 100,
    Math.round(state.z * 100) / 100,
    Math.round(state.h * 1000) / 1000,
    Math.round(state.s * 10) / 10,
    state.inCar ? 1 : 0,
    state.model,
    state.color,
  ];
}

/** Wandelt einen Schnappschuss-Eintrag in einen Zustand um. */
export function fromSnapshotEntry(entry: SnapshotEntry): { id: string; state: DriverState } {
  return {
    id: entry[0],
    state: {
      x: entry[1],
      z: entry[2],
      h: entry[3],
      s: entry[4],
      inCar: entry[5] === 1,
      model: entry[6],
      color: entry[7],
    },
  };
}
