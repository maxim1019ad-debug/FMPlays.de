/**
 * Baustein F (v0.8): Reine Raumlogik ohne Supabase, DOM oder Three.js.
 * Räume haben höchstens 4 Spieler, einen Host und verschwinden automatisch,
 * wenn sie zu lange leer oder inaktiv sind.
 */

export const MAX_ROOM_PLAYERS = 4;
export const ROOM_CODE_LENGTH = 4;
/** Zeichen ohne Verwechslung (kein I, O, 0, 1). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Ab dieser Zeit ohne Lebenszeichen gilt ein Spieler als weg (Millisekunden). */
export const PLAYER_STALE_MS = 12000;
/** So lange bleibt die letzte bekannte Position einer Figur sichtbar (Millisekunden). */
export const PLAYER_POSITION_STALE_MS = 12000;
/** Ein leerer/inaktiver Raum wird nach 2 Stunden aufgeräumt. */
export const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
export const MAX_NAME_LENGTH = 14;

export const AVATAR_COLORS: Array<{ id: string; hex: string; label: string }> = [
  { id: 'gold', hex: '#fbbf24', label: 'Gold' },
  { id: 'sky', hex: '#38bdf8', label: 'Himmelblau' },
  { id: 'rose', hex: '#fb7185', label: 'Rosé' },
  { id: 'lime', hex: '#4ade80', label: 'Grün' },
  { id: 'violet', hex: '#a78bfa', label: 'Violett' },
  { id: 'orange', hex: '#fb923c', label: 'Orange' },
];

/** Startländer je Platz im Raum: Deutschland, Frankreich, Polen, Großbritannien. */
export const HOME_COUNTRIES_BY_SLOT = ['G', 'F', 'P', 'K'] as const;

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
  /** Letzte Aktivität (für Aufräumen alter Räume). */
  updatedAt: number;
  hostId: string;
  members: RoomMember[];
}

export interface RoomResult {
  ok: boolean;
  room?: RoomState;
  error?: string;
  member?: RoomMember;
}

function cloneRoom(room: RoomState): RoomState {
  return { ...room, members: room.members.map((member) => ({ ...member })) };
}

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

/** Namen säubern: keine Steuerzeichen, Leerzeichen zusammenfassen, max. 14 Zeichen. */
export function sanitizePlayerName(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH)
    .trim();
  return cleaned.length > 0 ? cleaned : 'Spieler';
}

export function isValidPlayerName(raw: string): boolean {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  return trimmed.length >= 1 && trimmed.length <= MAX_NAME_LENGTH;
}

/** Gültige Avatar-Farbe; unbekannte Werte fallen auf Himmelblau zurück. */
export function normalizeAvatarColor(raw: string | undefined): string {
  const match = AVATAR_COLORS.find((color) => color.id === raw || color.hex.toLowerCase() === (raw ?? '').toLowerCase());
  return match?.hex ?? AVATAR_COLORS[1]!.hex;
}

export function homeCountryForSlot(slot: number): string {
  return HOME_COUNTRIES_BY_SLOT[slot % HOME_COUNTRIES_BY_SLOT.length]!;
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
    color: normalizeAvatarColor(color),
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
    existing.color = normalizeAvatarColor(player.color);
    room.updatedAt = now;
    return { ok: true, room, member: existing };
  }
  if (room.members.length >= MAX_ROOM_PLAYERS) {
    return { ok: false, room, error: `Der Raum ist voll (maximal ${MAX_ROOM_PLAYERS} Spieler).` };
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

/**
 * Spieler verlässt den Raum. Der Host wechselt automatisch zum nächsten Spieler.
 * Bleibt niemand übrig, ist der Raum zu (null).
 */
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

/** Lebenszeichen eines Spielers setzen. */
export function touchMember(room: RoomState, playerId: string, now: number): RoomState {
  const next = cloneRoom(room);
  const member = next.members.find((m) => m.id === playerId);
  if (member) {
    member.lastSeenAt = now;
    next.updatedAt = now;
  }
  return next;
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

/** Raum zu alt (länger als ttlMs keine Aktivität) → darf aufgeräumt werden. */
export function isRoomStale(room: Pick<RoomState, 'updatedAt'>, now: number, ttlMs = ROOM_TTL_MS): boolean {
  return now - room.updatedAt > ttlMs;
}
