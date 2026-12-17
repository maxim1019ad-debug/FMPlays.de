import {
  DEFAULT_UPGRADE_LEVELS,
  type GameModeId,
  type UpgradeId,
  type UpgradeLevels,
} from '../data/maps';
import {
  DEFAULT_ADVENT_PROGRESS,
  type AdventMissionProgress,
  type PortalState,
  type UserRole,
} from '../utils/portalLogic';
import {
  DEFAULT_ADMIN_RUNTIME_CONFIG,
  normalizeAdminRuntimeConfig,
  type AdminCommandAction,
  type AdminRuntimeConfig,
} from '../utils/adminRuntimeConfig';

export interface ServerAccountProfile {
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

export interface FriendSummary {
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
}

export interface AdminOverviewResponse {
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
  activeLobbies: Array<{
    code: string;
    mapId: string;
    modeId: string;
    status: string;
    isStreamerLobby: boolean;
    streamerName: string | null;
    prizeLabel: string | null;
    playerCount: number;
    players: Array<{
      id: string;
      accountId: string | null;
      name: string;
      isHost: boolean;
      alive: boolean;
    }>;
  }>;
}

// Das Token bleibt im JS-Speicher; die dauerhafte Geräte-Sitzung läuft über ein
// HttpOnly-Cookie und wird beim App-Start über /api/auth/me wiederhergestellt.
let inMemoryToken: string | null = null;
const allowOfflineMode = !import.meta.env.PROD;
const LOCAL_ACCOUNTS_KEY = 'fmplays-local-accounts-v1';
const LOCAL_SESSION_KEY = 'fmplays-local-session-v1';
const LOCAL_ADMIN_CONFIG_KEY = 'fmplays-admin-runtime-config-v1';

interface LocalAccountRecord {
  salt: string;
  passwordHash: string;
  account: ServerAccountProfile;
}

class ApiUnavailableError extends Error {}

function isApiUnavailable(error: unknown): error is ApiUnavailableError {
  return error instanceof ApiUnavailableError;
}

function responseErrorMessage(status: number, statusText: string, code: string, message: string): string {
  const statusLabel = `HTTP ${status}${statusText ? ` ${statusText}` : ''}`;
  const codeLabel = code ? ` [${code}]` : '';
  return `${statusLabel}${codeLabel}: ${message}`;
}

function readLocalAccounts(): Record<string, LocalAccountRecord> {
  try {
    const raw = window.localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, LocalAccountRecord>
      : {};
  } catch {
    return {};
  }
}

function saveLocalAccounts(accounts: Record<string, LocalAccountRecord>): void {
  try {
    window.localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    throw new Error('Lokales Konto konnte nicht gespeichert werden. Prüfe den verfügbaren Browser-Speicher.');
  }
}

function isLocalAccountId(id: string): boolean {
  return id.startsWith('local_');
}

function sanitizeLocalAccount(account: ServerAccountProfile, id: string): ServerAccountProfile {
  return {
    ...account,
    id,
    role: account.role === 'streamer' ? 'streamer' : 'player',
  };
}

function randomHex(byteCount: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteCount));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hashLocalPassword(password: string, saltHex: string): Promise<string> {
  const salt = Uint8Array.from(saltHex.match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 210_000, hash: 'SHA-256' },
    key,
    256,
  );
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function createLocalAccount(username: string, role: UserRole): ServerAccountProfile {
  const now = Date.now();
  return {
    id: `local_${randomHex(12)}`,
    username: username.trim().replace(/\s+/g, ' ').slice(0, 18),
    friendId: `FM-${Math.floor(1000 + Math.random() * 8999)}`,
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
    signatureValid: true,
  };
}

function setLocalSession(id: string | null): void {
  try {
    if (id) window.localStorage.setItem(LOCAL_SESSION_KEY, id);
    else window.localStorage.removeItem(LOCAL_SESSION_KEY);
  } catch {
    // The local account itself remains usable for this page session.
  }
}

export function getOfflineSessionAccount(): ServerAccountProfile | null {
  if (!allowOfflineMode) return null;
  try {
    const id = window.localStorage.getItem(LOCAL_SESSION_KEY);
    if (!id || !isLocalAccountId(id)) return null;
    const account = readLocalAccounts()[id]?.account;
    return account ? sanitizeLocalAccount(account, id) : null;
  } catch {
    return null;
  }
}

export function isOfflineAccount(id: string): boolean {
  return isLocalAccountId(id);
}

export function getStoredAdminRuntimeConfig(): AdminRuntimeConfig {
  try {
    const raw = window.localStorage.getItem(LOCAL_ADMIN_CONFIG_KEY);
    return raw ? normalizeAdminRuntimeConfig(JSON.parse(raw)) : { ...DEFAULT_ADMIN_RUNTIME_CONFIG };
  } catch {
    return { ...DEFAULT_ADMIN_RUNTIME_CONFIG };
  }
}

export function storeAdminRuntimeConfig(config: AdminRuntimeConfig): void {
  try {
    window.localStorage.setItem(LOCAL_ADMIN_CONFIG_KEY, JSON.stringify(config));
  } catch {
    throw new Error('Admin-Konfiguration konnte nicht im Browser gespeichert werden.');
  }
}

export function syncOfflineAccountFromPortalState(id: string, state: PortalState): void {
  if (!isLocalAccountId(id)) return;
  const accounts = readLocalAccounts();
  const record = accounts[id];
  if (!record) return;
  record.account = {
    ...record.account,
    coins: state.coins,
    fmCoins: state.fmCoins,
    keys: state.keys,
    hoverboards: state.hoverboards,
    rankPoints: state.rankPoints,
    runsPlayed: state.totalRuns,
    bestScore: state.bestScore,
    bestNoCoinTimeSec: state.bestNoCoinTimeSec,
    bestNoCoinDistance: state.bestNoCoinDistance,
    totalDistance: state.totalDistance,
    activeSkinId: state.activeSkinId,
    ownedSkinIds: [...state.ownedSkinIds],
    activeBoardId: state.activeBoardId,
    ownedBoardIds: [...state.ownedBoardIds],
    upgradeLevels: { ...state.upgradeLevels },
    badges: [...state.badges],
    redeemedCodes: [...state.redeemedCodes],
    adventClaimedDays: [...state.adventClaimedDays],
    adventProgress: { ...state.adventProgress },
    christmasGiftClaimed: state.christmasGiftClaimed,
    silvesterGiftClaimed: state.silvesterGiftClaimed,
    username: state.playerName,
    friendId: state.friendId,
  };
  accounts[id] = record;
  saveLocalAccounts(accounts);
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  let res: Response;
  try {
    res = await fetch(url, { credentials: 'same-origin', ...init, headers });
  } catch (error) {
    if (error instanceof TypeError) throw new ApiUnavailableError('API ist nicht erreichbar.');
    throw error;
  }
  const isJson = res.headers.get('content-type')?.includes('application/json') ?? false;
  const responseText = await res.text();
  let data: (T & { error?: string; code?: string }) | undefined;
  if (isJson && responseText) {
    try {
      data = JSON.parse(responseText) as T & { error?: string; code?: string };
    } catch {
      data = undefined;
    }
  }
  const responseSnippet = responseText.trim().replace(/\s+/g, ' ').slice(0, 500);
  const serverMessage = typeof data?.error === 'string' && data.error.trim()
    ? data.error
    : responseSnippet || res.statusText || 'Keine Fehlermeldung im Server-Response.';
  const detail = `${url}: ${responseErrorMessage(res.status, res.statusText, data?.code || '', serverMessage)}`;
  if (!res.ok) {
    if (res.status === 404 || res.status === 405 || !isJson) {
      throw new ApiUnavailableError(detail);
    }
    throw new Error(detail);
  }
  if (!isJson || !data) throw new ApiUnavailableError(detail);
  return data;
}

export async function fetchBootstrapStatus(): Promise<{
  hasAdmin: boolean;
  serverSetupCodeConfigured: boolean;
}> {
  try {
    return await apiFetch('/api/auth/bootstrap-status');
  } catch (error) {
    if (isApiUnavailable(error) && allowOfflineMode) {
      return { hasAdmin: true, serverSetupCodeConfigured: false };
    }
    throw error;
  }
}

export async function registerAccount(
  username: string,
  password: string,
  role: UserRole = 'player',
  setupCode?: string,
): Promise<{ token: string; account: ServerAccountProfile; hasAdmin: boolean }> {
  try {
    const res = await apiFetch<{ token: string; account: ServerAccountProfile; hasAdmin: boolean }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify({ username, password, role, setupCode }),
      },
    );
    inMemoryToken = res.token;
    setLocalSession(null);
    return res;
  } catch (error) {
    if (!isApiUnavailable(error)) throw error;
    if (!allowOfflineMode) throw error;
    if (role === 'admin') {
      throw new Error('Admin-Konten können aus Sicherheitsgründen nur über den Server-Setup-Code erstellt werden.');
    }
    const cleanName = username.trim().replace(/\s+/g, ' ').slice(0, 18);
    if (cleanName.length < 3) throw new Error('Benutzername muss mindestens 3 Zeichen haben.');
    if (password.length < 6) throw new Error('Passwort muss mindestens 6 Zeichen lang sein.');
    const accounts = readLocalAccounts();
    if (Object.values(accounts).some((entry) => entry.account.username.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error('Dieser Benutzername ist bereits vergeben.');
    }
    const account = createLocalAccount(cleanName, role);
    const salt = randomHex(16);
    accounts[account.id] = { salt, passwordHash: await hashLocalPassword(password, salt), account };
    saveLocalAccounts(accounts);
    setLocalSession(account.id);
    return { token: '', account, hasAdmin: false };
  }
}

export async function loginAccount(
  username: string,
  password: string,
): Promise<{ token: string; account: ServerAccountProfile; hasAdmin: boolean }> {
  try {
    const res = await apiFetch<{ token: string; account: ServerAccountProfile; hasAdmin: boolean }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      },
    );
    inMemoryToken = res.token;
    setLocalSession(null);
    return res;
  } catch (error) {
    if (!isApiUnavailable(error)) throw error;
    if (!allowOfflineMode) throw error;
    const match = Object.entries(readLocalAccounts()).find(
      ([, entry]) => entry.account.username.toLowerCase() === username.trim().toLowerCase(),
    );
    if (!match || await hashLocalPassword(password, match[1].salt) !== match[1].passwordHash) {
      throw new Error('Ungültiger Benutzername oder falsches Passwort.');
    }
    const [id, record] = match;
    setLocalSession(id);
    return { token: '', account: sanitizeLocalAccount(record.account, id), hasAdmin: false };
  }
}

export async function logoutAccount(): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch {
    // ignore
  }
  inMemoryToken = null;
  setLocalSession(null);
}

export async function fetchCurrentAccount(): Promise<{
  account: ServerAccountProfile;
  hasAdmin: boolean;
}> {
  try {
    return await apiFetch('/api/auth/me');
  } catch (error) {
    if (!isApiUnavailable(error)) throw error;
    if (!allowOfflineMode) throw error;
    const account = getOfflineSessionAccount();
    if (!account) throw error;
    return { account, hasAdmin: false };
  }
}

export async function claimAdminRole(setupCode?: string): Promise<{ account: ServerAccountProfile }> {
  return apiFetch('/api/admin/verify', {
    method: 'POST',
    body: JSON.stringify({ setupCode }),
  });
}

/**
 * Serverseitige Admin-Prüfung für GTA FM. Kein Offline-Fallback:
 * Ohne gültige Admin-Sitzung wird der Zugriff immer verweigert.
 */
export async function verifyGtaFmAccess(): Promise<{
  allowed: true;
  accountId: string;
  role: 'admin';
}> {
  return apiFetch('/api/gta-fm/access');
}

export interface GtaFmLeaderboardResponse {
  entries: Array<{
    id: string;
    username: string;
    vehicleId: string;
    totalMs: number;
    bestLapMs: number | null;
    createdAt: number;
  }>;
  persistent: boolean;
  trackId: string;
  entry?: {
    id: string;
    username: string;
    vehicleId: string;
    totalMs: number;
    bestLapMs: number | null;
    createdAt: number;
  };
}

/** Lädt die Speedway-Bestenliste (nur Admin-Sitzung, kein Offline-Fallback). */
export async function fetchGtaFmLeaderboard(): Promise<GtaFmLeaderboardResponse> {
  return apiFetch('/api/gta-fm/leaderboard');
}

/** Speichert ein Speedway-Rennergebnis in der Bestenliste. */
export async function submitGtaFmRaceTime(payload: {
  trackId: string;
  vehicleId: string;
  totalMs: number;
  bestLapMs: number | null;
  laps: number;
}): Promise<GtaFmLeaderboardResponse> {
  return apiFetch('/api/gta-fm/leaderboard', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitServerRunReport(payload: {
  modeId: GameModeId;
  durationSec: number;
  distance: number;
  score: number;
  coinsEarned: number;
  fmDropsEarned: number;
  maxSpeedKmh: number;
  keysCollected: number;
  roofRolls: number;
  iceRailHits: number;
  hoverboardUses: number;
  mysteryBoxes: number;
  isContinuation?: boolean;
  totalScore?: number;
  totalDurationSec?: number;
  totalCoinsInRun?: number;
  totalDistanceInRun?: number;
}): Promise<{ account: ServerAccountProfile }> {
  return apiFetch('/api/profile/run-report', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function consumeServerItem(
  kind: 'hoverboard' | 'key',
  cost = 1,
): Promise<{ account: ServerAccountProfile }> {
  return apiFetch('/api/profile/consume-item', {
    method: 'POST',
    body: JSON.stringify({ kind, cost }),
  });
}

export async function redeemServerCode(
  code: string,
): Promise<{ account: ServerAccountProfile; message: string }> {
  return apiFetch('/api/profile/redeem-code', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function buyOrEquipServerSkin(skinId: string): Promise<{ account: ServerAccountProfile }> {
  return apiFetch('/api/profile/shop/skin', {
    method: 'POST',
    body: JSON.stringify({ skinId }),
  });
}

export async function buyOrEquipServerBoard(
  boardId: string,
): Promise<{ account: ServerAccountProfile }> {
  return apiFetch('/api/profile/shop/board', {
    method: 'POST',
    body: JSON.stringify({ boardId }),
  });
}

export async function buyServerUpgrade(
  upgradeId: UpgradeId,
): Promise<{ account: ServerAccountProfile }> {
  return apiFetch('/api/profile/shop/upgrade', {
    method: 'POST',
    body: JSON.stringify({ upgradeId }),
  });
}

export async function buyServerPack(
  kind: 'keys' | 'hoverboards',
): Promise<{ account: ServerAccountProfile }> {
  return apiFetch('/api/profile/shop/pack', {
    method: 'POST',
    body: JSON.stringify({ kind }),
  });
}

export async function claimServerAdventDay(
  day: number,
): Promise<{ account: ServerAccountProfile }> {
  return apiFetch('/api/profile/advent/claim', {
    method: 'POST',
    body: JSON.stringify({ day }),
  });
}

export async function claimServerChristmasGift(): Promise<{ account: ServerAccountProfile }> {
  return apiFetch('/api/profile/christmas-gift', {
    method: 'POST',
  });
}

export async function claimServerSilvesterGift(): Promise<{ account: ServerAccountProfile }> {
  return apiFetch('/api/profile/silvester-gift', {
    method: 'POST',
  });
}

export async function fetchFriendsList(): Promise<{ friends: FriendSummary[] }> {
  return apiFetch('/api/friends');
}

export async function addFriendByQuery(query: string): Promise<{ friends: FriendSummary[] }> {
  return apiFetch('/api/friends/add', {
    method: 'POST',
    body: JSON.stringify({ query }),
  });
}

export async function removeFriendById(id: string): Promise<{ friends: FriendSummary[] }> {
  return apiFetch('/api/friends/remove', {
    method: 'POST',
    body: JSON.stringify({ id }),
  });
}

export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  return apiFetch('/api/admin/overview');
}

export async function adminBanUser(targetId: string, banned: boolean): Promise<{ ok: boolean }> {
  return apiFetch('/api/admin/ban', {
    method: 'POST',
    body: JSON.stringify({ targetId, banned }),
  });
}

export async function adminSetUserRole(
  targetId: string,
  role: UserRole,
): Promise<{ ok: boolean }> {
  return apiFetch('/api/admin/role', {
    method: 'POST',
    body: JSON.stringify({ targetId, role }),
  });
}

export async function adminKickPlayer(
  roomCode: string,
  playerId: string,
): Promise<{ ok: boolean }> {
  return apiFetch('/api/admin/kick', {
    method: 'POST',
    body: JSON.stringify({ roomCode, playerId }),
  });
}

export async function requestAiAutopilotReview(diagnostics: {
  fps: number;
  errors: Array<{ type: string; message: string; time: number }>;
}): Promise<{ coder: string; reviewer: string; secondCheck: string }> {
  return apiFetch('/api/ai-autopilot', {
    method: 'POST',
    body: JSON.stringify({ diagnostics }),
  });
}

export interface AdminWatcherStatus {
  database: boolean;
  registeredPlayers: number;
  errors: Array<{
    id: number;
    source: string;
    message: string;
    fps: number | null;
    createdAt: string;
  }>;
  autopilotLogs: Array<Record<string, unknown>>;
}

export async function fetchAdminWatcherStatus(): Promise<AdminWatcherStatus> {
  return apiFetch('/api/admin/errors');
}

export async function reportClientErrors(payload: {
  fps: number;
  errors: Array<{ type: string; message: string; stack?: string }>;
}): Promise<{ ok: boolean }> {
  return apiFetch('/api/admin/errors', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminRuntimeConfig(): Promise<AdminRuntimeConfig> {
  try {
    const response = await apiFetch<{ config: Record<string, unknown> }>('/api/config');
    const config = normalizeAdminRuntimeConfig(response.config);
    if (response.config.winterMode === true) {
      config.winterOverride = 'on';
    } else if (response.config.winterMode === false && config.winterOverride !== 'auto') {
      config.winterOverride = 'off';
    }
    if (
      typeof response.config.coinSpawnMultiplier === 'number' &&
      Number.isFinite(response.config.coinSpawnMultiplier) &&
      response.config.coinSpawnMultiplier >= 0.6 &&
      response.config.coinSpawnMultiplier <= 2
    ) {
      config.spawnRateMultiplier = response.config.coinSpawnMultiplier;
      config.gameplayOverride = true;
    }
    if (typeof response.config.activeEvent === 'string') {
      config.liveEvents = {
        ...config.liveEvents,
        doubleCoins: response.config.activeEvent === 'doubleCoins',
      };
      config.liveEventsOverride = true;
    }
    if (response.config.safeModeGraphics === true) {
      config.graphicsQuality = 'low';
      config.settingsOverride = true;
      config.snowfallEnabled = false;
    }
    storeAdminRuntimeConfig(config);
    return config;
  } catch (error) {
    if (isApiUnavailable(error) && allowOfflineMode) return getStoredAdminRuntimeConfig();
    throw error;
  }
}

export async function executeAdminCommand(command: string): Promise<{
  summary: string;
  actions: AdminCommandAction[];
  config: AdminRuntimeConfig;
  provider: string;
  logs: Array<Record<string, unknown>>;
}> {
  const result = await apiFetch<{
    summary: string;
    actions: AdminCommandAction[];
    config: AdminRuntimeConfig;
    provider: string;
    logs: Array<Record<string, unknown>>;
  }>('/api/admin/autopilot', {
    method: 'POST',
    body: JSON.stringify({ command }),
  });
  const config = normalizeAdminRuntimeConfig(result.config);
  storeAdminRuntimeConfig(config);
  return { ...result, config };
}
