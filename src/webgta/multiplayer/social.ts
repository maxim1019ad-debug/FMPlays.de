/**
 * Spielerprofil, Crew/Freundesliste und Chat-Regeln für den Web-GTA-Multiplayer.
 * Reine Logik ohne DOM/Three/Netzwerk – direkt testbar.
 */

import { HAIR_COLORS, HAIR_STYLES } from '../appearance/clothingData.ts';
import { OUTFITS } from '../player/outfits.ts';
import { sanitizeName } from './protocol.ts';
import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from './roomCode.ts';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export const PROFILE_STORAGE_KEY = 'webgta.mp.playerProfile.v2';
export const CREW_STORAGE_KEY = 'webgta.mp.crew.v1';
export const BIO_MAX_LENGTH = 80;
export const FAV_CAR_MAX_LENGTH = 24;
export const DEFAULT_FAV_CAR = 'Kestrel 240';

export interface PlayerLook {
  /** Outfit-ID aus der vorhandenen Figur/Kleidung (player/outfits.ts). */
  outfit: string;
  /** Frisur-ID aus dem vorhandenen Friseur-Katalog. */
  hairStyle: string;
  /** Haarfarben-ID aus dem vorhandenen Friseur-Katalog. */
  hairColor: string;
}

export interface PlayerProfile {
  name: string;
  look: PlayerLook;
  favCar: string;
  bio: string;
}

const OUTFIT_IDS = new Set<string>(OUTFITS.map((entry) => entry.id as string));
const HAIR_STYLE_IDS = new Set<string>(HAIR_STYLES.map((entry) => entry.id as string));
const HAIR_COLOR_IDS = new Set<string>(HAIR_COLORS.map((entry) => entry.id as string));

export function defaultPlayerLook(): PlayerLook {
  return { outfit: OUTFITS[0]!.id, hairStyle: HAIR_STYLES[0]!.id, hairColor: HAIR_COLORS[0]!.id };
}

export function defaultPlayerProfile(name = 'Fahrer'): PlayerProfile {
  return { name: sanitizeName(name), look: defaultPlayerLook(), favCar: DEFAULT_FAV_CAR, bio: '' };
}

/** Bereinigt das Aussehen (nur vorhandene Outfit-/Frisur-IDs, sonst Standard). */
export function sanitizePlayerLook(raw: unknown): PlayerLook {
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    outfit: typeof record.outfit === 'string' && OUTFIT_IDS.has(record.outfit) ? record.outfit : OUTFITS[0]!.id,
    hairStyle:
      typeof record.hairStyle === 'string' && HAIR_STYLE_IDS.has(record.hairStyle)
        ? (record.hairStyle as PlayerLook['hairStyle'])
        : HAIR_STYLES[0]!.id,
    hairColor:
      typeof record.hairColor === 'string' && HAIR_COLOR_IDS.has(record.hairColor) ? record.hairColor : HAIR_COLORS[0]!.id,
  };
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  let out = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    out += code < 32 || code === 127 ? ' ' : char;
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Bereinigt das Spielerprofil (Name, Aussehen, Lieblingsauto, kurzer Text). */
export function sanitizePlayerProfile(
  input: { name?: unknown; look?: unknown; favCar?: unknown; bio?: unknown },
  fallbackName = 'Fahrer',
): PlayerProfile {
  const name = typeof input.name === 'string' && input.name.trim() ? sanitizeName(input.name) : sanitizeName(fallbackName);
  return {
    name,
    look: sanitizePlayerLook(input.look),
    favCar: cleanText(input.favCar, FAV_CAR_MAX_LENGTH) || DEFAULT_FAV_CAR,
    bio: cleanText(input.bio, BIO_MAX_LENGTH),
  };
}

/** Lesbarer Text für das Aussehen (z. B. „Klassik · Kurz · Schwarz“). */
export function lookLabel(look: PlayerLook): string {
  const outfit = OUTFITS.find((entry) => entry.id === look.outfit)?.name ?? 'Klassik';
  const hair = HAIR_STYLES.find((entry) => entry.id === look.hairStyle)?.name ?? 'Kurz';
  const color = HAIR_COLORS.find((entry) => entry.id === look.hairColor)?.name ?? 'Schwarz';
  return `${outfit} · ${hair} · ${color}`;
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // gesperrt
  }
  return null;
}

export function loadPlayerProfile(storage: StorageLike | null = defaultStorage(), fallbackName = 'Fahrer'): PlayerProfile {
  if (!storage) return defaultPlayerProfile(fallbackName);
  try {
    const raw = storage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const record = parsed as Record<string, unknown>;
        return sanitizePlayerProfile(record, fallbackName);
      }
    }
  } catch {
    // defekt oder gesperrt → Standard
  }
  return defaultPlayerProfile(fallbackName);
}

export function savePlayerProfile(storage: StorageLike | null, profile: PlayerProfile): PlayerProfile {
  const clean = sanitizePlayerProfile(profile);
  if (!storage) return clean;
  try {
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // optional
  }
  return clean;
}

// ------------------------------------------------------------ Crew / Freundesliste

export const CREW_MAX_MEMBERS = 12;
export const CREW_OFFLINE_MS = 9000;
export const CREW_NAME_MAX_LENGTH = 24;

/** Feste, gut unterscheidbare Crew-Farben (auch auf der Karte und am Namensschild). */
export const CREW_COLORS: readonly number[] = [
  0x38d9ff, 0xffd23f, 0xff5fd2, 0x8fe06a, 0xff8a3d, 0xa78bfa, 0xff5d7a, 0x4ade80,
  0x60a5fa, 0xf472b6, 0xfacc15, 0x2dd4bf,
];

export function crewColorForSlot(index: number): number {
  if (!Number.isFinite(index) || index < 0) return CREW_COLORS[0]!;
  return CREW_COLORS[Math.floor(index) % CREW_COLORS.length]!;
}

export interface CrewMember {
  id: string;
  name: string;
  color: number;
  look: PlayerLook;
  favCar: string;
  bio: string;
  joinedAt: number;
  lastSeen: number;
}

export interface CrewSave {
  code: string;
  name: string;
  selfId: string;
  leaderId: string;
  joinedAt: number;
  members: CrewMember[];
}

export interface CrewMemberView {
  id: string;
  name: string;
  color: number;
  online: boolean;
  isSelf: boolean;
  isLeader: boolean;
  look: PlayerLook;
  favCar: string;
  bio: string;
}

export interface CrewView {
  code: string;
  name: string;
  isLeader: boolean;
  connection: 'local' | 'p2p' | 'connecting' | 'offline';
  members: CrewMemberView[];
  error: string;
}

/** Erzeugt einen Einladungscode für die Crew (6 Zeichen, wie Raumcode, gut vorlesbar). */
export function generateCrewCode(random: () => number = Math.random): string {
  return generateRoomCode(random);
}

export function normalizeCrewCode(input: string): string {
  return normalizeRoomCode(input);
}

export function isValidCrewCode(code: string): boolean {
  return isValidRoomCode(code);
}

export function crewInviteUrl(baseUrl: string, code: string): string {
  const clean = normalizeCrewCode(code);
  try {
    const url = new URL(baseUrl || 'https://fmplays.de/webgta');
    url.searchParams.set('crew', clean);
    url.hash = '';
    return url.toString();
  } catch {
    return `https://fmplays.de/webgta?crew=${encodeURIComponent(clean)}`;
  }
}

export function readCrewCodeFromUrl(url: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url, 'https://fmplays.de');
    const raw = parsed.searchParams.get('crew');
    if (!raw) return null;
    const code = normalizeCrewCode(raw);
    return isValidCrewCode(code) ? code : null;
  } catch {
    return null;
  }
}

export function makeCrewMember(
  id: string,
  profile: PlayerProfile,
  now: number,
  color: number,
): CrewMember {
  const clean = sanitizePlayerProfile(profile);
  return {
    id,
    name: clean.name,
    color,
    look: clean.look,
    favCar: clean.favCar,
    bio: clean.bio,
    joinedAt: now,
    lastSeen: now,
  };
}

/** Legt eine neue Crew an (Ersteller ist Leiter und erstes Mitglied). */
export function createCrew(code: string, selfId: string, profile: PlayerProfile, now: number, name = ''): CrewSave {
  const cleanCode = normalizeCrewCode(code);
  const cleanName = cleanText(name, CREW_NAME_MAX_LENGTH) || `Crew ${cleanCode}`;
  return {
    code: cleanCode,
    name: cleanName,
    selfId,
    leaderId: selfId,
    joinedAt: now,
    members: [makeCrewMember(selfId, profile, now, crewColorForSlot(0))],
  };
}

/**
 * Löst einen Einladungscode lokal ein: Der Code muss gültig sein. Existiert schon eine
 * gespeicherte Crew mit demselben Code, bleiben die bekannten Mitglieder erhalten.
 */
export function joinCrewLocally(
  existing: CrewSave | null,
  codeInput: string,
  selfId: string,
  profile: PlayerProfile,
  now: number,
): CrewSave | null {
  const code = normalizeCrewCode(codeInput);
  if (!isValidCrewCode(code)) return null;
  if (existing && existing.code === code && existing.selfId === selfId) {
    return upsertCrewMember(existing, makeCrewMember(selfId, profile, now, 0), now);
  }
  return {
    code,
    name: `Crew ${code}`,
    selfId,
    leaderId: '',
    joinedAt: now,
    members: [makeCrewMember(selfId, profile, now, 0)],
  };
}

function clampMember(member: CrewMember, index: number): CrewMember {
  const clean = sanitizePlayerProfile({
    name: member.name,
    look: member.look,
    favCar: member.favCar,
    bio: member.bio,
  });
  return {
    id: member.id.slice(0, 64),
    name: clean.name,
    color: CREW_COLORS.includes(member.color) ? member.color : crewColorForSlot(index),
    look: clean.look,
    favCar: clean.favCar,
    bio: clean.bio,
    joinedAt: Number.isFinite(member.joinedAt) ? member.joinedAt : 0,
    lastSeen: Number.isFinite(member.lastSeen) ? member.lastSeen : 0,
  };
}

/** Fügt ein Mitglied hinzu oder aktualisiert es (gleiche ID, max. CREW_MAX_MEMBERS). */
export function upsertCrewMember(crew: CrewSave, member: CrewMember, now: number): CrewSave {
  const index = crew.members.findIndex((entry) => entry.id === member.id);
  const members = crew.members.map((entry) => ({ ...entry }));
  if (index >= 0) {
    const prev = members[index]!;
    members[index] = {
      ...clampMember({ ...member, color: prev.color, joinedAt: prev.joinedAt }, index),
      lastSeen: Math.max(prev.lastSeen, now),
    };
  } else {
    if (members.length >= CREW_MAX_MEMBERS) return crew;
    members.push(clampMember({ ...member, color: crewColorForSlot(members.length), lastSeen: now }, members.length));
  }
  return { ...crew, members };
}

export function touchCrewMember(crew: CrewSave, id: string, now: number): CrewSave {
  let changed = false;
  const members = crew.members.map((entry) => {
    if (entry.id !== id) return entry;
    if (entry.lastSeen >= now) return entry;
    changed = true;
    return { ...entry, lastSeen: now };
  });
  return changed ? { ...crew, members } : crew;
}

export function removeCrewMember(crew: CrewSave, id: string): CrewSave {
  const members = crew.members.filter((entry) => entry.id !== id);
  return { ...crew, members };
}

/** Crew verlassen: entfernt das eigene Mitglied. Liefert null, wenn die Crew danach leer ist. */
export function leaveCrew(crew: CrewSave, selfId: string): CrewSave | null {
  const members = crew.members.filter((entry) => entry.id !== selfId);
  if (members.length === 0) return null;
  const leaderId = crew.leaderId === selfId ? (members[0]?.id ?? '') : crew.leaderId;
  return { ...crew, leaderId, members };
}

/** Neuer Leiter, falls der bisherige Leiter die Crew verlassen hat. */
export function promoteCrewLeader(crew: CrewSave): CrewSave {
  if (crew.leaderId && crew.members.some((entry) => entry.id === crew.leaderId)) return crew;
  return { ...crew, leaderId: crew.members[0]?.id ?? '' };
}

export function setCrewMemberColor(crew: CrewSave, id: string, color: number): CrewSave {
  let changed = false;
  const members = crew.members.map((entry) => {
    if (entry.id !== id || entry.color === color) return entry;
    changed = true;
    return { ...entry, color };
  });
  return changed ? { ...crew, members } : crew;
}

export function crewColorForMember(crew: CrewSave, id: string): number | undefined {
  return crew.members.find((entry) => entry.id === id)?.color;
}

export function isCrewMemberOnline(
  member: Pick<CrewMember, 'id' | 'lastSeen'>,
  selfId: string,
  now: number,
  timeoutMs = CREW_OFFLINE_MS,
): boolean {
  if (member.id === selfId) return true;
  return now - member.lastSeen <= timeoutMs;
}

export function crewMemberViews(crew: CrewSave, now: number, timeoutMs = CREW_OFFLINE_MS): CrewMemberView[] {
  return crew.members.map((member) => ({
    id: member.id,
    name: member.name,
    color: member.color,
    online: isCrewMemberOnline(member, crew.selfId, now, timeoutMs),
    isSelf: member.id === crew.selfId,
    isLeader: member.id === crew.leaderId,
    look: member.look,
    favCar: member.favCar,
    bio: member.bio,
  }));
}

export function crewOnlineCount(crew: CrewSave, now: number): number {
  return crew.members.filter((member) => isCrewMemberOnline(member, crew.selfId, now)).length;
}

export function sanitizeCrewSave(raw: unknown): CrewSave | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.code !== 'string' || typeof record.selfId !== 'string' || !record.selfId) return null;
  const code = normalizeCrewCode(record.code);
  if (!isValidCrewCode(code)) return null;
  const selfId = record.selfId.slice(0, 64);
  const members: CrewMember[] = [];
  if (Array.isArray(record.members)) {
    for (const item of record.members.slice(0, CREW_MAX_MEMBERS)) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      if (typeof entry.id !== 'string' || !entry.id) continue;
      if (members.some((m) => m.id === entry.id)) continue;
      const profile = sanitizePlayerProfile({
        name: entry.name,
        look: entry.look,
        favCar: entry.favCar,
        bio: entry.bio,
      });
      members.push(
        clampMember(
          {
            id: entry.id,
            name: profile.name,
            color: typeof entry.color === 'number' ? entry.color : crewColorForSlot(members.length),
            look: profile.look,
            favCar: profile.favCar,
            bio: profile.bio,
            joinedAt: typeof entry.joinedAt === 'number' ? entry.joinedAt : 0,
            lastSeen: typeof entry.lastSeen === 'number' ? entry.lastSeen : 0,
          },
          members.length,
        ),
      );
    }
  }
  if (!members.some((m) => m.id === selfId)) return null;
  const leaderId = typeof record.leaderId === 'string' && members.some((m) => m.id === record.leaderId)
    ? record.leaderId
    : members[0]!.id;
  return promoteCrewLeader({
    code,
    name: cleanText(record.name, CREW_NAME_MAX_LENGTH) || `Crew ${code}`,
    selfId,
    leaderId,
    joinedAt: typeof record.joinedAt === 'number' ? record.joinedAt : 0,
    members,
  });
}

/**
 * Crew wird pro Tab gespeichert (sessionStorage), damit zwei Tabs im selben Browser
 * verschiedene Mitglieder sein können und sich über den Einladungscode finden.
 */
export function defaultCrewStorage(): StorageLike | null {
  try {
    if (typeof sessionStorage !== 'undefined') return sessionStorage;
  } catch {
    // gesperrt
  }
  return defaultStorage();
}

export function loadCrew(storage: StorageLike | null = defaultCrewStorage()): CrewSave | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(CREW_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeCrewSave(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveCrew(storage: StorageLike | null, crew: CrewSave | null): void {
  if (!storage) return;
  try {
    if (!crew) storage.removeItem?.(CREW_STORAGE_KEY);
    else storage.setItem(CREW_STORAGE_KEY, JSON.stringify(crew));
  } catch {
    // optional
  }
}
