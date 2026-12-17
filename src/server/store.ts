import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AdventMissionProgress, UserRole } from '../utils/portalLogic.ts';
import { DEFAULT_ADVENT_PROGRESS } from '../utils/portalLogic.ts';
import { DEFAULT_UPGRADE_LEVELS, type UpgradeLevels } from '../data/maps.ts';
import {
  generateSessionToken,
  hashPassword,
  signAccountBalance,
  verifyAccountSignature,
  verifyPassword,
} from './security.ts';
import {
  hasDatabaseUrl,
  queryDatabase,
  withDatabaseTransaction,
} from './db.ts';
import type { PoolClient } from 'pg';

export interface ServerAccountRecord {
  id: string;
  username: string;
  friendId: string;
  passwordHash: string;
  salt: string;
  role: UserRole;
  banned: boolean;
  createdAt: number;
  lastSeenAt: number;
  currentMode: string;
  currentRoomCode: string | null;
  coins: number;
  fmCoins: number;
  keys: number;
  hoverboards: number;
  rankPoints: number;
  runsPlayed: number;
  bestScore: number;
  bestNoCoinTimeSec: number;
  bestNoCoinDistance: number;
  totalDistance: number;
  activeSkinId: string;
  ownedSkinIds: string[];
  activeBoardId: string;
  ownedBoardIds: string[];
  upgradeLevels: UpgradeLevels;
  badges: string[];
  redeemedCodes: string[];
  adventClaimedDays: number[];
  adventProgress: AdventMissionProgress;
  christmasGiftClaimed: boolean;
  silvesterGiftClaimed: boolean;
  friends: string[];
  hmacSignature: string;
}

export interface SessionRecord {
  token: string;
  accountId: string;
  createdAt: number;
  expiresAt: number;
}

interface StoreFileSchema {
  accounts: ServerAccountRecord[];
}

export interface PublicAccountView {
  id: string;
  username: string;
  friendId: string;
  role: UserRole;
  banned: boolean;
  createdAt: number;
  lastSeenAt: number;
  currentMode: string;
  currentRoomCode: string | null;
  coins: number;
  fmCoins: number;
  keys: number;
  hoverboards: number;
  rankPoints: number;
  runsPlayed: number;
  bestScore: number;
  bestNoCoinTimeSec: number;
  bestNoCoinDistance: number;
  totalDistance: number;
  activeSkinId: string;
  ownedSkinIds: string[];
  activeBoardId: string;
  ownedBoardIds: string[];
  upgradeLevels: UpgradeLevels;
  badges: string[];
  redeemedCodes: string[];
  adventClaimedDays: number[];
  adventProgress: AdventMissionProgress;
  christmasGiftClaimed: boolean;
  silvesterGiftClaimed: boolean;
  friends: string[];
  signatureValid: boolean;
}

function serializeDatabaseProfile(account: ServerAccountRecord): string {
  const { passwordHash: _passwordHash, salt: _salt, ...profile } = account;
  return JSON.stringify(profile);
}

function toFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function toStringValue(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function toStringArray(value: unknown, fallback: string[] = []): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [...fallback];
}

function toIntegerArray(value: unknown): number[] {
  return Array.isArray(value)
    ? value.filter((item): item is number => typeof item === 'number' && Number.isInteger(item))
    : [];
}

function normalizeLoadedAccount(
  profileInput: unknown,
  credentials: { username: string; passwordHash: string; salt: string; role: string },
): ServerAccountRecord | null {
  if (!profileInput || typeof profileInput !== 'object' || Array.isArray(profileInput)) return null;
  const profile = profileInput as Record<string, unknown>;
  if (typeof profile.id !== 'string' || !profile.id) return null;
  const now = Date.now();
  const upgradeLevels: UpgradeLevels = { ...DEFAULT_UPGRADE_LEVELS };
  if (profile.upgradeLevels && typeof profile.upgradeLevels === 'object' && !Array.isArray(profile.upgradeLevels)) {
    const savedLevels = profile.upgradeLevels as Record<string, unknown>;
    for (const key of Object.keys(upgradeLevels) as Array<keyof UpgradeLevels>) {
      const level = Number(savedLevels[key]);
      if (Number.isFinite(level) && level >= 1) upgradeLevels[key] = Math.floor(level);
    }
  }
  const adventProgress: AdventMissionProgress = {
    ...DEFAULT_ADVENT_PROGRESS,
    ...(profile.adventProgress && typeof profile.adventProgress === 'object' && !Array.isArray(profile.adventProgress)
      ? profile.adventProgress as Partial<AdventMissionProgress>
      : {}),
  };
  const role: UserRole = credentials.role === 'admin' || credentials.role === 'streamer'
    ? credentials.role
    : 'player';
  return {
    id: profile.id,
    username: credentials.username,
    friendId: toStringValue(profile.friendId, `FM-${Math.floor(1000 + Math.random() * 8999)}`),
    passwordHash: credentials.passwordHash,
    salt: credentials.salt,
    role,
    banned: Boolean(profile.banned),
    createdAt: toFiniteNumber(profile.createdAt, now),
    lastSeenAt: toFiniteNumber(profile.lastSeenAt, now),
    currentMode: toStringValue(profile.currentMode, 'Portal'),
    currentRoomCode: typeof profile.currentRoomCode === 'string' ? profile.currentRoomCode : null,
    coins: toFiniteNumber(profile.coins, 400),
    fmCoins: toFiniteNumber(profile.fmCoins, 0),
    keys: toFiniteNumber(profile.keys, 3),
    hoverboards: toFiniteNumber(profile.hoverboards, 4),
    rankPoints: toFiniteNumber(profile.rankPoints, 0),
    runsPlayed: toFiniteNumber(profile.runsPlayed, 0),
    bestScore: toFiniteNumber(profile.bestScore, 0),
    bestNoCoinTimeSec: toFiniteNumber(profile.bestNoCoinTimeSec, 0),
    bestNoCoinDistance: toFiniteNumber(profile.bestNoCoinDistance, 0),
    totalDistance: toFiniteNumber(profile.totalDistance, 0),
    activeSkinId: toStringValue(profile.activeSkinId, 'old-school'),
    ownedSkinIds: toStringArray(profile.ownedSkinIds, ['old-school']),
    activeBoardId: toStringValue(profile.activeBoardId, 'standard-board'),
    ownedBoardIds: toStringArray(profile.ownedBoardIds, ['standard-board']),
    upgradeLevels,
    badges: toStringArray(profile.badges),
    redeemedCodes: toStringArray(profile.redeemedCodes),
    adventClaimedDays: toIntegerArray(profile.adventClaimedDays),
    adventProgress,
    christmasGiftClaimed: Boolean(profile.christmasGiftClaimed),
    silvesterGiftClaimed: Boolean(profile.silvesterGiftClaimed),
    friends: toStringArray(profile.friends),
    hmacSignature: toStringValue(profile.hmacSignature, ''),
  };
}

const DATA_DIR = process.env.FMPLAYS_DATA_DIR
  ? path.resolve(process.env.FMPLAYS_DATA_DIR)
  : path.resolve(process.cwd(), '.data');
const isProduction = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
const STORE_PATH = path.join(DATA_DIR, 'fmplays-v12.json');
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ONLINE_WINDOW_MS = 90_000;

export class ServerAccountStore {
  private accounts = new Map<string, ServerAccountRecord>();
  private sessions = new Map<string, SessionRecord>();
  private liveSocketPresence = new Map<string, { lastSeenAt: number; mode: string; roomCode: string | null }>();
  private databaseUserIds = new Map<string, number>();
  private databaseProfiles = new Map<string, string>();
  private revokedSessionTokens = new Set<string>();

  constructor() {
    if (!hasDatabaseUrl() && !isProduction) this.loadFromDisk();
  }

  async loadFromDatabase(): Promise<void> {
    if (!hasDatabaseUrl()) return;
    this.accounts.clear();
    this.sessions.clear();
    this.databaseUserIds.clear();
    this.databaseProfiles.clear();
    this.revokedSessionTokens.clear();
    const users = await queryDatabase<{
      id: number;
      username: string;
      password_hash: string;
      role: UserRole;
      profile: unknown;
    }>('SELECT id, username, password_hash, role, profile FROM users');
    for (const row of users) {
      const [salt, passwordHash] = row.password_hash.split(':', 2);
      if (!salt || !passwordHash) continue;
      const account = normalizeLoadedAccount(row.profile, {
        username: row.username,
        passwordHash,
        salt,
        role: row.role,
      });
      if (!account) continue;
      this.accounts.set(account.id, account);
      this.databaseUserIds.set(account.id, row.id);
      this.databaseProfiles.set(account.id, JSON.stringify(row.profile));
    }
    const sessions = await queryDatabase<{
      token: string;
      user_id: number;
      expires_at: Date;
      created_at: Date;
    }>('SELECT token, user_id, expires_at, created_at FROM sessions WHERE expires_at > NOW()');
    const accountIdByUserId = new Map(
      Array.from(this.databaseUserIds, ([accountId, dbId]) => [dbId, accountId]),
    );
    for (const session of sessions) {
      const accountId = accountIdByUserId.get(session.user_id);
      if (!accountId) continue;
      this.sessions.set(session.token, {
        token: session.token,
        accountId,
        createdAt: session.created_at.getTime(),
        expiresAt: session.expires_at.getTime(),
      });
    }
  }

  async persistToDatabase(client?: PoolClient): Promise<void> {
    if (!hasDatabaseUrl()) return;
    const savedProfiles = new Map<string, string>();
    let revokedTokensToClear: string[] = [];
    const persist = async (tx: PoolClient) => {
      for (const account of this.accounts.values()) {
        const serializedProfile = serializeDatabaseProfile(account);
        if (this.databaseProfiles.get(account.id) === serializedProfile) continue;
        const values = [
          account.username,
          account.username.toLowerCase(),
          `${account.salt}:${account.passwordHash}`,
          account.role,
          account.coins,
          account.fmCoins,
          JSON.stringify(account.ownedSkinIds),
          account.activeSkinId,
          JSON.stringify(account.adventProgress),
          JSON.stringify({
            highScore: account.bestScore,
            runs: account.runsPlayed,
            totalCoins: account.coins,
          }),
          serializedProfile,
        ];
        const previousProfile = this.databaseProfiles.get(account.id);
        const result = await tx.query<{ id: number }>(
          `INSERT INTO users
            (username, username_lower, password_hash, role, coins, fm_points, unlocked_skins,
             equipped_skin, quest_progress, stats, profile, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9::jsonb, $10::jsonb, $11::jsonb, NOW())
           ON CONFLICT (username_lower) DO UPDATE SET
             username = EXCLUDED.username, password_hash = EXCLUDED.password_hash,
             role = EXCLUDED.role, coins = EXCLUDED.coins, fm_points = EXCLUDED.fm_points,
             unlocked_skins = EXCLUDED.unlocked_skins, equipped_skin = EXCLUDED.equipped_skin,
             quest_progress = EXCLUDED.quest_progress, stats = EXCLUDED.stats,
             profile = EXCLUDED.profile, updated_at = NOW()
           WHERE users.profile = $12::jsonb
           RETURNING id`,
          [...values, previousProfile ?? null],
        );
        if (!result.rows[0]) {
          throw new Error(previousProfile !== undefined
            ? `Kontodaten für ${account.username} wurden parallel geändert. Bitte Konto neu laden.`
            : 'Benutzername wurde parallel registriert. Bitte erneut anmelden.');
        }
        this.databaseUserIds.set(account.id, result.rows[0].id);
        savedProfiles.set(account.id, serializedProfile);
      }
      if (this.revokedSessionTokens.size) {
        revokedTokensToClear = [...this.revokedSessionTokens];
        await tx.query('DELETE FROM sessions WHERE token = ANY($1::varchar[])', [revokedTokensToClear]);
      }
      await tx.query('DELETE FROM sessions WHERE expires_at <= NOW()');
      for (const session of this.sessions.values()) {
        const userId = this.databaseUserIds.get(session.accountId);
        if (!userId || session.expiresAt <= Date.now()) continue;
        await tx.query(
          `INSERT INTO sessions (token, user_id, expires_at, created_at)
           VALUES ($1, $2, to_timestamp($3 / 1000.0), to_timestamp($4 / 1000.0))
           ON CONFLICT (token) DO UPDATE SET
             user_id = EXCLUDED.user_id, expires_at = EXCLUDED.expires_at,
             created_at = EXCLUDED.created_at`,
          [session.token, userId, session.expiresAt, session.createdAt],
        );
      }
    };
    if (client) await persist(client);
    else await withDatabaseTransaction(persist);
    for (const [accountId, profile] of savedProfiles) {
      this.databaseProfiles.set(accountId, profile);
    }
    for (const token of revokedTokensToClear) this.revokedSessionTokens.delete(token);
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(STORE_PATH)) return;
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as StoreFileSchema;
      if (!Array.isArray(parsed.accounts)) return;
      for (const acc of parsed.accounts) {
        if (acc && typeof acc.id === 'string' && typeof acc.username === 'string') {
          this.accounts.set(acc.id, acc);
        }
      }
    } catch (err) {
      console.error('[FMPlays Store] Failed to read store:', err);
    }
  }

  persist(): void {
    if (hasDatabaseUrl()) return;
    if (isProduction) {
      throw new Error('Kontodaten können in Production nur mit DATABASE_URL gespeichert werden.');
    }
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const payload: StoreFileSchema = {
        accounts: Array.from(this.accounts.values()),
      };
      const tmp = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmp, STORE_PATH);
    } catch (err) {
      console.error('[FMPlays Store] Failed to save store:', err);
    }
  }

  private resign(acc: ServerAccountRecord): void {
    acc.hmacSignature = signAccountBalance({
      id: acc.id,
      coins: acc.coins,
      fmCoins: acc.fmCoins,
      keys: acc.keys,
      hoverboards: acc.hoverboards,
      rankPoints: acc.rankPoints,
      ownedSkinIds: acc.ownedSkinIds,
      ownedBoardIds: acc.ownedBoardIds,
    });
  }

  isSignatureValid(acc: ServerAccountRecord): boolean {
    return verifyAccountSignature(
      {
        id: acc.id,
        coins: acc.coins,
        fmCoins: acc.fmCoins,
        keys: acc.keys,
        hoverboards: acc.hoverboards,
        rankPoints: acc.rankPoints,
        ownedSkinIds: acc.ownedSkinIds,
        ownedBoardIds: acc.ownedBoardIds,
      },
      acc.hmacSignature,
    );
  }

  toPublicView(acc: ServerAccountRecord): PublicAccountView {
    const signatureValid = this.isSignatureValid(acc);

    const live = this.liveSocketPresence.get(acc.id);
    return {
      id: acc.id,
      username: acc.username,
      friendId: acc.friendId,
      role: acc.role,
      banned: acc.banned,
      createdAt: acc.createdAt,
      lastSeenAt: live ? Math.max(acc.lastSeenAt, live.lastSeenAt) : acc.lastSeenAt,
      currentMode: live ? live.mode : acc.currentMode,
      currentRoomCode: live ? live.roomCode : acc.currentRoomCode,
      coins: acc.coins,
      fmCoins: acc.fmCoins,
      keys: acc.keys,
      hoverboards: acc.hoverboards,
      rankPoints: acc.rankPoints,
      runsPlayed: acc.runsPlayed,
      bestScore: acc.bestScore,
      bestNoCoinTimeSec: acc.bestNoCoinTimeSec,
      bestNoCoinDistance: acc.bestNoCoinDistance,
      totalDistance: acc.totalDistance,
      activeSkinId: acc.activeSkinId,
      ownedSkinIds: [...acc.ownedSkinIds],
      activeBoardId: acc.activeBoardId,
      ownedBoardIds: [...acc.ownedBoardIds],
      upgradeLevels: { ...acc.upgradeLevels },
      badges: [...acc.badges],
      redeemedCodes: [...acc.redeemedCodes],
      adventClaimedDays: [...acc.adventClaimedDays],
      adventProgress: { ...acc.adventProgress },
      christmasGiftClaimed: acc.christmasGiftClaimed,
      silvesterGiftClaimed: acc.silvesterGiftClaimed,
      friends: [...acc.friends],
      signatureValid,
    };
  }

  hasAnyAdmin(): boolean {
    for (const acc of this.accounts.values()) {
      if (acc.role === 'admin' && !acc.banned) return true;
    }
    return false;
  }

  private generateUniqueFriendId(): string {
    for (let attempt = 0; attempt < 40; attempt++) {
      const candidate = `FM-${Math.floor(1000 + Math.random() * 8999)}`;
      let exists = false;
      for (const acc of this.accounts.values()) {
        if (acc.friendId === candidate) {
          exists = true;
          break;
        }
      }
      if (!exists) return candidate;
    }
    return `FM-${Date.now().toString().slice(-5)}`;
  }

  findByUsername(username: string): ServerAccountRecord | undefined {
    const lower = username.trim().toLowerCase();
    for (const acc of this.accounts.values()) {
      if (acc.username.toLowerCase() === lower) return acc;
    }
    return undefined;
  }

  findByFriendIdOrUsername(query: string): ServerAccountRecord | undefined {
    const clean = query.trim();
    if (!clean) return undefined;
    const upper = clean.toUpperCase();
    for (const acc of this.accounts.values()) {
      if (acc.friendId.toUpperCase() === upper) return acc;
    }
    return this.findByUsername(clean);
  }

  register(
    username: string,
    password: string,
    requestedRole?: UserRole,
    setupCode?: string,
  ): { ok: true; token: string; account: PublicAccountView } | { ok: false; error: string } {
    const cleanName = username.trim().replace(/\s+/g, ' ').slice(0, 18);
    if (cleanName.length < 3) {
      return { ok: false, error: 'Benutzername muss mindestens 3 Zeichen haben.' };
    }
    if (password.length < 6) {
      return { ok: false, error: 'Passwort muss mindestens 6 Zeichen lang sein.' };
    }
    if (this.findByUsername(cleanName)) {
      return { ok: false, error: 'Dieser Benutzername ist bereits vergeben.' };
    }

    let role: UserRole = 'player';
    if (requestedRole === 'streamer') {
      role = 'streamer';
    } else if (requestedRole === 'admin' || setupCode?.trim()) {
      if (!this.isValidAdminSetupCode(setupCode)) {
        return { ok: false, error: 'Ungültiger Server-Admin-Code.' };
      }
      role = 'admin';
    }

    const { hash, salt } = hashPassword(password);
    const id = `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const now = Date.now();
    const record: ServerAccountRecord = {
      id,
      username: cleanName,
      friendId: this.generateUniqueFriendId(),
      passwordHash: hash,
      salt,
      role,
      banned: false,
      createdAt: now,
      lastSeenAt: now,
      currentMode: 'Portal',
      currentRoomCode: null,
      coins: 400,
      fmCoins: 0,
      keys: 3,
      hoverboards: 4,
      rankPoints: 0,
      runsPlayed: 0,
      bestScore: 0,
      bestNoCoinTimeSec: 0,
      bestNoCoinDistance: 0,
      totalDistance: 0,
      activeSkinId: 'old-school',
      ownedSkinIds: ['old-school'],
      activeBoardId: 'standard-board',
      ownedBoardIds: ['standard-board'],
      upgradeLevels: { ...DEFAULT_UPGRADE_LEVELS },
      badges: [],
      redeemedCodes: [],
      adventClaimedDays: [],
      adventProgress: { ...DEFAULT_ADVENT_PROGRESS },
      christmasGiftClaimed: false,
      silvesterGiftClaimed: false,
      friends: [],
      hmacSignature: '',
    };
    this.resign(record);
    this.accounts.set(id, record);
    this.persist();

    const token = this.createSession(id);
    return { ok: true, token, account: this.toPublicView(record) };
  }

  login(
    username: string,
    password: string,
  ): { ok: true; token: string; account: PublicAccountView } | { ok: false; error: string } {
    const acc = this.findByUsername(username);
    if (!acc || !verifyPassword(password, acc.salt, acc.passwordHash)) {
      return { ok: false, error: 'Ungültiger Benutzername oder falsches Passwort.' };
    }
    if (acc.banned) {
      return { ok: false, error: 'Dieses Konto wurde wegen Verstoßes gegen die Regeln gesperrt.' };
    }
    acc.lastSeenAt = Date.now();
    this.persist();
    const token = this.createSession(acc.id);
    return { ok: true, token, account: this.toPublicView(acc) };
  }

  private createSession(accountId: string): string {
    const token = generateSessionToken();
    const now = Date.now();
    this.sessions.set(token, {
      token,
      accountId,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    });
    return token;
  }

  revokeSession(token: string): void {
    this.sessions.delete(token);
    this.revokedSessionTokens.add(token);
  }

  getAccountByToken(token: string | null | undefined): ServerAccountRecord | null {
    if (!token) return null;
    const sess = this.sessions.get(token);
    if (!sess) return null;
    const now = Date.now();
    if (sess.expiresAt < now) {
      this.sessions.delete(token);
      return null;
    }
    const acc = this.accounts.get(sess.accountId);
    if (!acc || acc.banned) return null;
    // Gleitende Sitzung: wer das Gerät nutzt, bleibt angemeldet.
    sess.expiresAt = now + SESSION_TTL_MS;
    return acc;
  }

  getAccountById(id: string): ServerAccountRecord | undefined {
    return this.accounts.get(id);
  }

  updatePresence(accountId: string, mode: string, roomCode: string | null): void {
    const now = Date.now();
    this.liveSocketPresence.set(accountId, { lastSeenAt: now, mode, roomCode });
    const acc = this.accounts.get(accountId);
    if (acc) {
      acc.lastSeenAt = now;
      acc.currentMode = mode;
      acc.currentRoomCode = roomCode;
    }
  }

  claimAdmin(accountId: string, setupCode?: string): { ok: boolean; error?: string } {
    const acc = this.accounts.get(accountId);
    if (!acc) return { ok: false, error: 'Konto nicht gefunden.' };
    if (!this.isValidAdminSetupCode(setupCode)) {
      return { ok: false, error: 'Ungültiger Server-Admin-Code.' };
    }
    acc.role = 'admin';
    this.persist();
    return { ok: true };
  }

  private isValidAdminSetupCode(candidate?: string): boolean {
    const configured = process.env.ADMIN_SETUP_CODE?.trim();
    if (!configured || !candidate) return false;
    const expected = Buffer.from(configured);
    const actual = Buffer.from(candidate.trim());
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  }

  saveAndSign(acc: ServerAccountRecord): PublicAccountView {
    this.resign(acc);
    this.persist();
    return this.toPublicView(acc);
  }

  getFriendSummaries(acc: ServerAccountRecord): Array<{
    id: string;
    username: string;
    friendId: string;
    online: boolean;
    lastSeenAt: number;
    currentMode: string;
    currentRoomCode: string | null;
    rankPoints: number;
    activeSkinId: string;
    role: UserRole;
  }> {
    const now = Date.now();
    const list: Array<{
      id: string;
      username: string;
      friendId: string;
      online: boolean;
      lastSeenAt: number;
      currentMode: string;
      currentRoomCode: string | null;
      rankPoints: number;
      activeSkinId: string;
      role: UserRole;
    }> = [];

    for (const fid of acc.friends) {
      const friend = this.accounts.get(fid);
      if (!friend) continue;
      const view = this.toPublicView(friend);
      list.push({
        id: view.id,
        username: view.username,
        friendId: view.friendId,
        online: !view.banned && now - view.lastSeenAt < ONLINE_WINDOW_MS,
        lastSeenAt: view.lastSeenAt,
        currentMode: view.currentMode,
        currentRoomCode: view.currentRoomCode,
        rankPoints: view.rankPoints,
        activeSkinId: view.activeSkinId,
        role: view.role,
      });
    }
    list.sort((a, b) => Number(b.online) - Number(a.online) || b.lastSeenAt - a.lastSeenAt);
    return list;
  }

  getAdminOverview(): {
    totalAccounts: number;
    onlineCount: number;
    players: Array<{
      id: string;
      username: string;
      friendId: string;
      role: UserRole;
      banned: boolean;
      online: boolean;
      lastSeenAt: number;
      currentMode: string;
      currentRoomCode: string | null;
      runsPlayed: number;
      rankPoints: number;
      coins: number;
      fmCoins: number;
    }>;
  } {
    const now = Date.now();
    let onlineCount = 0;
    const players = Array.from(this.accounts.values()).map((acc) => {
      const view = this.toPublicView(acc);
      const online = !view.banned && now - view.lastSeenAt < ONLINE_WINDOW_MS;
      if (online) onlineCount++;
      return {
        id: view.id,
        username: view.username,
        friendId: view.friendId,
        role: view.role,
        banned: view.banned,
        online,
        lastSeenAt: view.lastSeenAt,
        currentMode: view.currentMode,
        currentRoomCode: view.currentRoomCode,
        runsPlayed: view.runsPlayed,
        rankPoints: view.rankPoints,
        coins: view.coins,
        fmCoins: view.fmCoins,
      };
    });
    players.sort((a, b) => Number(b.online) - Number(a.online) || b.lastSeenAt - a.lastSeenAt);
    return {
      totalAccounts: this.accounts.size,
      onlineCount,
      players,
    };
  }

  isOnline(accountId: string): boolean {
    const acc = this.accounts.get(accountId);
    if (!acc || acc.banned) return false;
    const view = this.toPublicView(acc);
    return Date.now() - view.lastSeenAt < ONLINE_WINDOW_MS;
  }
}
