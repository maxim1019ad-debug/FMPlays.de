import type { GameModeId, UpgradeId, UpgradeLevels } from '../data/maps';
import type { AdventMissionProgress, UserRole } from '../utils/portalLogic';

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

// Keep auth token strictly in JS memory (never localStorage) for security
let inMemoryToken: string | null = null;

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
  const res = await fetch(url, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Serverfehler (${res.status})`);
  }
  return data;
}

export async function fetchBootstrapStatus(): Promise<{
  hasAdmin: boolean;
  serverSetupCodeConfigured: boolean;
}> {
  return apiFetch('/api/auth/bootstrap-status');
}

export async function registerAccount(
  username: string,
  password: string,
  role: UserRole = 'player',
  setupCode?: string,
): Promise<{ token: string; account: ServerAccountProfile; hasAdmin: boolean }> {
  const res = await apiFetch<{ token: string; account: ServerAccountProfile; hasAdmin: boolean }>(
    '/api/auth/register',
    {
      method: 'POST',
      body: JSON.stringify({ username, password, role, setupCode }),
    },
  );
  inMemoryToken = res.token;
  return res;
}

export async function loginAccount(
  username: string,
  password: string,
): Promise<{ token: string; account: ServerAccountProfile; hasAdmin: boolean }> {
  const res = await apiFetch<{ token: string; account: ServerAccountProfile; hasAdmin: boolean }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    },
  );
  inMemoryToken = res.token;
  return res;
}

export async function logoutAccount(): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch {
    // ignore
  }
  inMemoryToken = null;
}

export async function fetchCurrentAccount(): Promise<{
  account: ServerAccountProfile;
  hasAdmin: boolean;
}> {
  return apiFetch('/api/auth/me');
}

export async function claimAdminRole(setupCode?: string): Promise<{ account: ServerAccountProfile }> {
  return apiFetch('/api/auth/claim-admin', {
    method: 'POST',
    body: JSON.stringify({ setupCode }),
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
