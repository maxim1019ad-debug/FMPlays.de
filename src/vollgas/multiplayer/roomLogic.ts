/**
 * Vollgas v1.31: Reine Raumlogik für den Mehrspieler-Modus.
 * Ohne Supabase, DOM oder Three.js, damit alles direkt testbar bleibt.
 */

export const MAX_ROOM_PLAYERS = 4;
export const ROOM_CODE_LENGTH = 4;
/** Zeichen ohne Verwechslung (kein I, O, 0, 1). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_NAME_LENGTH = 16;
export const NAME_STORAGE_KEY = 'fmplays_vollgas_mp_name';
export const PLAYER_STALE_MS = 12000;
export const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
export const DEFAULT_COLOR = '#c6a15b';

export type Rng = () => number;

export interface RoomMember {
  id: string;
  name: string;
  color: string;
  /** Platz 0 bis 3 im Raum. */
  slot: number;
  joinedAt: number;
  lastSeenAt: number;
}

export interface RoomState {
  code: string;
  createdAt: number;
  updatedAt: number;
  hostId: string;
  members: RoomMember[];
}

export interface RoomResult {
  ok: boolean;
  room?: RoomState;
  member?: RoomMember;
  error?: string;
}

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';

/** Raumcode auf 4 erlaubte Zeichen bringen (Großbuchstaben, ohne I/O/0/1). */
export function normalizeRoomCode(input: string): string {
  return input
    .toUpperCase()
    .split('')
    .filter((char) => ROOM_CODE_ALPHABET.includes(char))
    .join('')
    .slice(0, ROOM_CODE_LENGTH);
}

export function isValidRoomCode(code: string): boolean {
  return code.length === ROOM_CODE_LENGTH && normalizeRoomCode(code) === code;
}

/** Zufälliger 4-Zeichen-Code, z. B. "K7MP". */
export function generateRoomCode(rng: Rng = Math.random): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
    const index = Math.min(ROOM_CODE_ALPHABET.length - 1, Math.floor(rng() * ROOM_CODE_ALPHABET.length));
    code += ROOM_CODE_ALPHABET[index];
  }
  return code;
}

/** Namen säubern: keine Steuerzeichen/Klammern, Leerzeichen zusammenfassen, max. 16 Zeichen. */
export function sanitizePlayerName(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH)
    .trim();
  return cleaned.length > 0 ? cleaned : 'Fahrer';
}

export function isValidPlayerName(raw: string): boolean {
  const cleaned = raw.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.length >= 1 && cleaned.length <= MAX_NAME_LENGTH;
}

export function normalizeColor(raw: string | undefined): string {
  const value = (raw ?? '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : DEFAULT_COLOR;
}

export function connectionLabel(status: ConnectionStatus): string {
  if (status === 'connected') return 'Verbunden';
  if (status === 'connecting' || status === 'reconnecting') return 'Versuche neu …';
  return 'Getrennt';
}

export function roomFullMessage(): string {
  return `Der Raum ist voll (maximal ${MAX_ROOM_PLAYERS} Spieler).`;
}

export function roomNotFoundMessage(code: string): string {
  return `Raum ${code} gibt es nicht (mehr).`;
}

/** Supabase/Postgres: Raumcode existiert schon (Unique-Verletzung). */
export function isDuplicateRoomCodeError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: string; message?: string };
  const code = e.code ?? '';
  const message = (e.message ?? '').toLowerCase();
  return code === '23505' || message.includes('duplicate key') || message.includes('already exists');
}

/** Zeitstempel aus der Tabelle (ISO-Text) älter als die Raum-Lebenszeit? */
export function isStoredRoomStale(
  updatedAt: string | null | undefined,
  now: number = Date.now(),
  ttlMs: number = ROOM_TTL_MS,
): boolean {
  if (typeof updatedAt !== 'string' || updatedAt.trim().length === 0) return false;
  const ms = Date.parse(updatedAt);
  return Number.isFinite(ms) && now - ms > ttlMs;
}

function cloneRoom(room: RoomState): RoomState {
  return { ...room, members: room.members.map((member) => ({ ...member })) };
}

function nextFreeSlot(members: RoomMember[]): number {
  const used = new Set(members.map((member) => member.slot));
  for (let slot = 0; slot < MAX_ROOM_PLAYERS; slot += 1) {
    if (!used.has(slot)) return slot;
  }
  return -1;
}

function makeMember(id: string, name: string, color: string, slot: number, now: number): RoomMember {
  return {
    id,
    name: sanitizePlayerName(name),
    color: normalizeColor(color),
    slot,
    joinedAt: now,
    lastSeenAt: now,
  };
}

export function createRoom(code: string, host: { id: string; name: string; color: string }, now: number): RoomState {
  const member = makeMember(host.id, host.name, host.color, 0, now);
  return {
    code: normalizeRoomCode(code),
    createdAt: now,
    updatedAt: now,
    hostId: host.id,
    members: [member],
  };
}

/** Neuen Spieler aufnehmen, wenn ein Platz frei ist. */
export function joinRoom(
  room: RoomState,
  player: { id: string; name: string; color: string },
  now: number,
): RoomResult {
  const existing = room.members.find((member) => member.id === player.id);
  if (existing) {
    existing.lastSeenAt = now;
    existing.name = sanitizePlayerName(player.name);
    existing.color = normalizeColor(player.color);
    room.updatedAt = now;
    return { ok: true, room, member: existing };
  }
  if (room.members.length >= MAX_ROOM_PLAYERS) {
    return { ok: false, room, error: roomFullMessage() };
  }
  const slot = nextFreeSlot(room.members);
  if (slot < 0) return { ok: false, room, error: 'Kein freier Platz im Raum.' };
  const member = makeMember(player.id, player.name, player.color, slot, now);
  room.members.push(member);
  room.members.sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));
  room.updatedAt = now;
  if (!room.members.some((m) => m.id === room.hostId)) room.hostId = pickHost(room.members);
  return { ok: true, room, member };
}

/** Deterministischer Host: wer am längsten da ist (bei Gleichstand kleinere id). */
export function pickHost(members: RoomMember[]): string {
  if (members.length === 0) return '';
  const sorted = [...members].sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));
  return sorted[0]!.id;
}

/** Spieler verlässt den Raum; der Host wechselt automatisch, leerer Raum wird geschlossen. */
export function leaveRoom(room: RoomState, playerId: string, now: number): { room: RoomState | null; newHostId: string | null } {
  const next = cloneRoom(room);
  next.members = next.members.filter((member) => member.id !== playerId);
  next.updatedAt = now;
  if (next.members.length === 0) return { room: null, newHostId: null };
  let newHostId: string | null = null;
  if (next.hostId === playerId || !next.members.some((member) => member.id === next.hostId)) {
    next.hostId = pickHost(next.members);
    newHostId = next.hostId;
  }
  return { room: next, newHostId };
}

export function touchMember(room: RoomState, playerId: string, now: number): RoomState {
  const next = cloneRoom(room);
  const member = next.members.find((m) => m.id === playerId);
  if (member) {
    member.lastSeenAt = now;
    next.updatedAt = now;
  }
  return next;
}

/** Teilnehmerliste aus Presence-Einträgen bauen: eindeutig, sortiert, max. 4. */
export function membersFromPresence(
  raw: Array<{ id: string; name?: string; color?: string; joinedAt?: number }>,
  now: number,
  limit: number = MAX_ROOM_PLAYERS,
): RoomMember[] {
  const byId = new Map<string, { id: string; name?: string; color?: string; joinedAt?: number }>();
  for (const meta of raw) {
    if (!meta || typeof meta.id !== 'string' || meta.id.length === 0 || meta.id.length > 80) continue;
    const previous = byId.get(meta.id);
    if (!previous || (meta.joinedAt ?? 0) < (previous.joinedAt ?? 0)) byId.set(meta.id, meta);
  }
  return [...byId.values()]
    .sort((a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0) || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, limit))
    .map((meta, index) => ({
      id: meta.id,
      name: sanitizePlayerName(meta.name ?? 'Fahrer'),
      color: normalizeColor(meta.color),
      slot: index,
      joinedAt: meta.joinedAt ?? 0,
      lastSeenAt: now,
    }));
}

/**
 * Presence auf den Raum anwenden: die ersten 4 (älteste zuerst) bleiben drin.
 * Wer als späterer Fahrer dazukommt, wird als abgelehnt markiert.
 */
export function selectRoomMembers(
  raw: Array<{ id: string; name?: string; color?: string; joinedAt?: number }>,
  now: number,
  selfId: string,
): { members: RoomMember[]; overCapacity: boolean; rejectedSelf: boolean } {
  const all = membersFromPresence(raw, now, Number.MAX_SAFE_INTEGER);
  const members = all.slice(0, MAX_ROOM_PLAYERS).map((member, index) => ({ ...member, slot: index }));
  const overCapacity = all.length > MAX_ROOM_PLAYERS;
  const rejectedSelf = overCapacity && !members.some((member) => member.id === selfId);
  return { members, overCapacity, rejectedSelf };
}

/** Spieler entfernen, die länger als timeoutMs kein Lebenszeichen gesendet haben. */
export function pruneStaleMembers(
  room: RoomState,
  now: number,
  timeoutMs = PLAYER_STALE_MS,
): { room: RoomState | null; removed: string[]; newHostId: string | null } {
  const stale = room.members.filter((member) => now - member.lastSeenAt > timeoutMs).map((member) => member.id);
  if (stale.length === 0) return { room, removed: [], newHostId: null };
  let current: RoomState | null = cloneRoom(room);
  let newHostId: string | null = null;
  for (const id of stale) {
    if (!current) break;
    const result = leaveRoom(current, id, now);
    current = result.room;
    if (result.newHostId) newHostId = result.newHostId;
  }
  return { room: current, removed: stale, newHostId };
}

export function isRoomStale(room: Pick<RoomState, 'updatedAt'>, now: number, ttlMs = ROOM_TTL_MS): boolean {
  return now - room.updatedAt > ttlMs;
}
