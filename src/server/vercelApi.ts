import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  HOVERBOARD_PACK_AMOUNT,
  HOVERBOARD_PACK_COST_COINS,
  KEY_PACK_AMOUNT,
  KEY_PACK_COST_COINS,
  UPGRADES_CATALOG,
  getUpgradeCost,
  normalizeModeId,
  type UpgradeId,
} from '../data/maps.ts';
import { HOVERBOARDS_CATALOG, SKINS_CATALOG } from '../data/catalog.ts';
import {
  ADVENT_CHAPTERS,
  FROST_VAULT_CODES,
  getChristmasCountdown,
  getUnlockedAdventMaxDay,
} from '../data/adventCalendar.ts';
import {
  SILVESTER_GIFT_REWARDS,
  getSilvesterStatus,
} from '../data/silvester.ts';
import {
  isAdventMissionComplete,
  validateRunPlausibility,
} from '../utils/portalLogic.ts';
import {
  applyAdminCommandActions,
  type AdminRuntimeConfig,
} from '../utils/adminRuntimeConfig.ts';
import { normalizeRoomCode, type StreamerPrizeConfig } from '../utils/multiplayerProtocol.ts';
import { ServerAccountStore, type ServerAccountRecord } from './store.ts';
import {
  RoomServiceError,
  countActiveRooms,
  createRoom,
  getRoomForClient,
  isRoomPersistenceAvailable,
  joinRoom,
  kickRoomPlayer,
  leaveRoom,
  listActiveRooms,
  sendRoomEmote,
  startRoomMatch,
  triggerRoomBlizzard,
  updatePlayerState,
  updateRoomConfig,
  type RoomAccountContext,
  type PayoutReward,
} from './roomService.ts';
import {
  checkDatabaseConnection,
  ensureDatabaseSchema,
  hasDatabaseUrl,
  queryDatabase,
} from './db.ts';
import { initializeServerSecret } from './security.ts';
import { analyzeDiagnostics, interpretAdminCommand } from './aiAutopilot.ts';
import {
  loadAutopilotLogs,
  readAdminRuntimeConfig,
  readPublicRuntimeConfig,
  saveAdminRuntimeConfigPersistent,
} from './adminRuntimeConfigStore.ts';
import {
  insertGtaRaceTime,
  listGtaLeaderboard,
  parseGtaRaceSubmission,
} from './gtaLeaderboard.ts';
import { GTA_RACE_TRACK_ID } from '../data/gtaFm.ts';
import { handleWebgtaTurn } from './webgtaTurn.ts';

export type VercelApiRequest = IncomingMessage & { body?: unknown };
export type JsonBody = Record<string, unknown>;

const SESSION_COOKIE_NAME = 'fmplays_token';
const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60;
const adminCommandTimes = new Map<string, number>();
const aiRequestTimes = new Map<string, number>();

export class ApiHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiHttpError';
  }
}

export function sendJson(
  res: ServerResponse,
  status: number,
  payload: unknown,
): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export async function runApiHandler(
  req: VercelApiRequest,
  res: ServerResponse,
  handler: () => Promise<void>,
): Promise<void> {
  try {
    await handler();
  } catch (error) {
    const status = error instanceof ApiHttpError ? error.status : 500;
    const code = error instanceof ApiHttpError ? error.code : getErrorCode(error);
    const message = redactSensitiveDetails(errorMessage(error));
    console.error(`[FMPlays API] ${req.method} ${req.url} failed (${code}):`, message);
    if (!res.headersSent) {
      sendJson(res, status, { error: message, code });
    }
  }
}

export function requireMethod(req: VercelApiRequest, method: string): void {
  if (req.method === method) return;
  throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', `Methode ${req.method ?? 'unbekannt'} nicht erlaubt.`);
}

export async function readJsonBody(req: VercelApiRequest): Promise<JsonBody> {
  let raw: unknown;
  try {
    raw = req.body;
  } catch {
    throw new ApiHttpError(400, 'INVALID_JSON', 'Request-Body enthält kein gültiges JSON.');
  }
  if (raw === undefined) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const text = Buffer.concat(chunks).toString('utf8');
    if (!text.trim()) return {};
    try {
      raw = JSON.parse(text);
    } catch {
      throw new ApiHttpError(400, 'INVALID_JSON', 'Request-Body enthält kein gültiges JSON.');
    }
  } else if (typeof raw === 'string' || Buffer.isBuffer(raw)) {
    try {
      raw = JSON.parse(raw.toString());
    } catch {
      throw new ApiHttpError(400, 'INVALID_JSON', 'Request-Body enthält kein gültiges JSON.');
    }
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ApiHttpError(400, 'INVALID_BODY', 'Request-Body muss ein JSON-Objekt sein.');
  }
  return raw as JsonBody;
}

export async function loadAccountStore(): Promise<ServerAccountStore> {
  if (process.env.VERCEL && !hasDatabaseUrl()) {
    throw new ApiHttpError(503, 'DATABASE_URL_MISSING', 'Datenbankverbindung fehlt: DATABASE_URL muss in der Vercel-Umgebung gesetzt sein.');
  }
  await ensureDatabaseSchema();
  await initializeServerSecret();
  const store = new ServerAccountStore();
  await store.loadFromDatabase();
  return store;
}

function requireDatabaseForProduction(): void {
  if (process.env.VERCEL && !hasDatabaseUrl()) {
    throw new ApiHttpError(503, 'DATABASE_URL_MISSING', 'Datenbankverbindung fehlt: DATABASE_URL muss in der Vercel-Umgebung gesetzt sein.');
  }
}

export function getBearerToken(req: VercelApiRequest): string | null {
  const authorization = req.headers.authorization;
  if (typeof authorization !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  return match?.[1]?.trim() || null;
}

function parseCookieHeader(header: string | string[] | undefined): Record<string, string> {
  if (!header) return {};
  const raw = Array.isArray(header) ? header.join('; ') : header;
  const cookies: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    const value = part.slice(index + 1).trim();
    try {
      cookies[key] = decodeURIComponent(value);
    } catch {
      cookies[key] = value;
    }
  }
  return cookies;
}

export function getAuthToken(req: VercelApiRequest): string | null {
  const bearer = getBearerToken(req);
  if (bearer) return bearer;
  const cookies = parseCookieHeader(req.headers.cookie);
  for (const name of [SESSION_COOKIE_NAME, 'fmplays_session', 'token']) {
    const value = cookies[name]?.trim();
    if (value) return value;
  }
  return null;
}

function setSessionCookie(res: ServerResponse, token: string): void {
  const secure = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SEC}${secure ? '; Secure' : ''}`,
  );
}

function clearSessionCookie(res: ServerResponse): void {
  const secure = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`,
  );
}

export async function requireAccount(
  req: VercelApiRequest,
  store: ServerAccountStore,
) {
  const account = store.getAccountByToken(getAuthToken(req));
  if (!account) throw new ApiHttpError(401, 'UNAUTHENTICATED', 'Bitte melde dich erneut an.');
  return account;
}

async function requireAdmin(
  req: VercelApiRequest,
  store: ServerAccountStore,
) {
  const account = await requireAccount(req, store);
  if (account.role !== 'admin') {
    throw new ApiHttpError(403, 'ADMIN_REQUIRED', 'Nur Administratoren erlaubt.');
  }
  return account;
}

export async function handleRegister(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const role = body.role === 'streamer' || body.role === 'admin' ? body.role : 'player';
    const adminAttempt = role === 'admin' || (typeof body.setupCode === 'string' && Boolean(body.setupCode.trim()));
    if (adminAttempt && !process.env.ADMIN_SETUP_CODE?.trim()) {
      throw new ApiHttpError(
        503,
        'ADMIN_SETUP_CODE_MISSING',
        'Admin-Verifizierung ist nicht konfiguriert: ADMIN_SETUP_CODE fehlt in der Vercel-Umgebung.',
      );
    }
    const store = await loadAccountStore();
    const result = store.register(
      String(body.username ?? ''),
      String(body.password ?? ''),
      role,
      typeof body.setupCode === 'string' ? body.setupCode : undefined,
    );
    if (!result.ok) throw new ApiHttpError(400, 'REGISTRATION_REJECTED', result.error);
    await store.persistToDatabase();
    setSessionCookie(res, result.token);
    sendJson(res, 200, {
      token: result.token,
      account: result.account,
      hasAdmin: store.hasAnyAdmin(),
    });
  });
}

export async function handleLogin(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    const result = store.login(String(body.username ?? ''), String(body.password ?? ''));
    if (!result.ok) throw new ApiHttpError(401, 'LOGIN_REJECTED', result.error);
    await store.persistToDatabase();
    setSessionCookie(res, result.token);
    sendJson(res, 200, {
      token: result.token,
      account: result.account,
      hasAdmin: store.hasAnyAdmin(),
    });
  });
}

export async function handleBootstrapStatus(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'GET');
    const store = await loadAccountStore();
    sendJson(res, 200, {
      hasAdmin: store.hasAnyAdmin(),
      serverSetupCodeConfigured: Boolean(process.env.ADMIN_SETUP_CODE?.trim()),
    });
  });
}

export async function handleAdminVerify(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    if (!process.env.ADMIN_SETUP_CODE?.trim()) {
      throw new ApiHttpError(
        503,
        'ADMIN_SETUP_CODE_MISSING',
        'Admin-Verifizierung ist nicht konfiguriert: ADMIN_SETUP_CODE fehlt in der Vercel-Umgebung.',
      );
    }
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    const result = store.claimAdmin(
      account.id,
      typeof body.setupCode === 'string' ? body.setupCode : undefined,
    );
    if (!result.ok) throw new ApiHttpError(403, 'ADMIN_CODE_REJECTED', result.error ?? 'Admin-Code abgelehnt.');
    await store.persistToDatabase();
    sendJson(res, 200, { account: store.toPublicView(account) });
  });
}

export async function handleAdminClaim(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  return handleAdminVerify(req, res);
}

/** GTA FM ist aktuell eine reine Admin-Beta: serverseitige Freigabe mit Rollen- & Integritätsprüfung. */
export async function handleGtaFmAccess(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'GET');
    const store = await loadAccountStore();
    const account = await requireAdmin(req, store);
    if (!store.isSignatureValid(account)) {
      throw new ApiHttpError(403, 'ACCOUNT_INTEGRITY_FAILED', 'Konto-Integritätsprüfung fehlgeschlagen.');
    }
    sendJson(res, 200, { allowed: true, accountId: account.id, role: account.role });
  });
}

/**
 * GTA FM Bestenliste für den Speedway: nur für verifizierte Admins.
 * GET liefert die Top-Zeiten, POST speichert ein neues Rennergebnis.
 */
export async function handleGtaFmLeaderboard(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    if (req.method !== 'GET' && req.method !== 'POST') {
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', `Methode ${req.method ?? 'unbekannt'} nicht erlaubt.`);
    }
    const store = await loadAccountStore();
    const account = await requireAdmin(req, store);
    if (!store.isSignatureValid(account)) {
      throw new ApiHttpError(403, 'ACCOUNT_INTEGRITY_FAILED', 'Konto-Integritätsprüfung fehlgeschlagen.');
    }
    if (req.method === 'GET') {
      if (!hasDatabaseUrl()) {
        sendJson(res, 200, { entries: [], persistent: false, trackId: GTA_RACE_TRACK_ID });
        return;
      }
      const entries = await listGtaLeaderboard(GTA_RACE_TRACK_ID);
      sendJson(res, 200, { entries, persistent: true, trackId: GTA_RACE_TRACK_ID });
      return;
    }
    const body = await readJsonBody(req);
    const parsed = parseGtaRaceSubmission(body);
    if (!parsed.ok) {
      throw new ApiHttpError(400, 'INVALID_RACE_RESULT', parsed.error);
    }
    if (!hasDatabaseUrl()) {
      throw new ApiHttpError(
        503,
        'DATABASE_URL_MISSING',
        'Bestenliste benötigt eine Datenbankverbindung: DATABASE_URL muss in der Vercel-Umgebung gesetzt sein.',
      );
    }
    const entry = await insertGtaRaceTime(account.id, account.username, parsed.value);
    const entries = await listGtaLeaderboard(GTA_RACE_TRACK_ID);
    sendJson(res, 200, { entry, entries, persistent: true, trackId: GTA_RACE_TRACK_ID });
  });
}

export async function handleCurrentAccount(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'GET');
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    const token = getAuthToken(req);
    if (token) setSessionCookie(res, token);
    store.updatePresence(account.id, account.currentMode || 'Portal', account.currentRoomCode);
    await store.persistToDatabase();
    sendJson(res, 200, { account: store.toPublicView(account), hasAdmin: store.hasAnyAdmin() });
  });
}

export async function handleLogout(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const store = await loadAccountStore();
    const token = getAuthToken(req);
    if (token) store.revokeSession(token);
    await store.persistToDatabase();
    clearSessionCookie(res);
    sendJson(res, 200, { ok: true });
  });
}

export async function handleHealth(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'GET');
    if (!hasDatabaseUrl()) {
      throw new ApiHttpError(503, 'DATABASE_URL_MISSING', 'Datenbankverbindung fehlt: DATABASE_URL muss gesetzt sein.');
    }
    let database = false;
    try {
      database = await checkDatabaseConnection();
    } catch (error) {
      console.error('[FMPlays API] Database health check failed:', errorMessage(error));
    }
    if (!database) {
      throw new ApiHttpError(503, 'DATABASE_UNAVAILABLE', 'Datenbank ist derzeit nicht erreichbar.');
    }
    sendJson(res, 200, {
      ok: true,
      database,
      websocketAvailable: false,
      transport: 'http',
      version: 'V1.4',
      rooms: await countActiveRooms(),
    });
  });
}

export async function handleConsumeItem(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    const kind = String(body.kind ?? '');
    if (kind === 'hoverboard') {
      if (account.hoverboards < 1) {
        throw new ApiHttpError(400, 'NO_HOVERBOARDS', 'Keine Hoverboards mehr im Vorrat.');
      }
      account.hoverboards -= 1;
    } else if (kind === 'key') {
      const requestedCost = Number(body.cost ?? 1);
      const cost = [1, 2, 4, 8, 16, 32, 64].includes(requestedCost) ? requestedCost : -1;
      if (cost < 1) throw new ApiHttpError(400, 'INVALID_KEY_COST', 'Ungültige Schlüssel-Anzahl.');
      if (account.keys < cost) throw new ApiHttpError(400, 'NOT_ENOUGH_KEYS', 'Nicht genug Rettungs-Schlüssel.');
      account.keys -= cost;
    } else {
      throw new ApiHttpError(400, 'UNKNOWN_ITEM', 'Unbekanntes Verbrauchs-Item.');
    }
    const updated = store.saveAndSign(account);
    await store.persistToDatabase();
    sendJson(res, 200, { account: updated });
  });
}

export async function handleRunReport(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    const modeId = normalizeModeId(String(body.modeId ?? ''));
    const durationSec = Number(body.durationSec ?? 0);
    const distance = Number(body.distance ?? 0);
    const score = Number(body.score ?? 0);
    const coinsEarned = Number(body.coinsEarned ?? 0);
    const fmDropsEarned = Number(body.fmDropsEarned ?? 0);
    const maxSpeedKmh = Number(body.maxSpeedKmh ?? 0);
    const check = validateRunPlausibility({
      modeId,
      durationSec,
      distance,
      coinsEarned,
      fmDropsEarned,
      maxSpeedKmh,
    });
    if (!check.valid) {
      throw new ApiHttpError(400, 'RUN_REJECTED', check.reason || 'Unplausible Laufdaten blockiert.');
    }

    const safeCoins = Math.max(0, Math.floor(coinsEarned));
    const safeFm = Math.max(0, Math.floor(fmDropsEarned));
    const safeDist = Math.max(0, Math.floor(distance));
    const safeScore = Math.max(0, Math.floor(score));
    const safeDur = Math.max(0, Number(durationSec.toFixed(2)));
    const totalScore = Math.max(safeScore, Math.floor(Number(body.totalScore ?? safeScore)));
    const totalDuration = Math.max(safeDur, Number(Number(body.totalDurationSec ?? safeDur).toFixed(2)));
    const totalCoins = Math.max(safeCoins, Math.floor(Number(body.totalCoinsInRun ?? safeCoins)));
    const totalDistance = Math.max(safeDist, Math.floor(Number(body.totalDistanceInRun ?? safeDist)));
    const totalCheck = validateRunPlausibility({
      modeId,
      durationSec: totalDuration,
      distance: totalDistance,
      coinsEarned: totalCoins,
      fmDropsEarned: safeFm,
      maxSpeedKmh,
    });
    if (!totalCheck.valid) {
      throw new ApiHttpError(400, 'RUN_TOTAL_REJECTED', totalCheck.reason || 'Unplausible Gesamtlaufdaten blockiert.');
    }

    account.coins += safeCoins;
    account.fmCoins += safeFm;
    account.keys += Math.max(0, Math.min(3, Math.floor(Number(body.keysCollected ?? 0))));
    if (!body.isContinuation) account.runsPlayed += 1;
    account.totalDistance += safeDist;
    account.bestScore = Math.max(account.bestScore, totalScore);
    if (modeId === 'no-coin') {
      account.bestNoCoinTimeSec = Math.max(account.bestNoCoinTimeSec, totalDuration);
      account.bestNoCoinDistance = Math.max(account.bestNoCoinDistance, totalDistance);
    }

    account.adventProgress.bestClassicCoinsInRun = Math.max(
      account.adventProgress.bestClassicCoinsInRun,
      modeId === 'classic' || modeId === 'speed-rush' ? totalCoins : 0,
    );
    account.adventProgress.bestNoCoinSeconds = Math.max(
      account.adventProgress.bestNoCoinSeconds,
      modeId === 'no-coin' ? totalDuration : 0,
    );
    account.adventProgress.totalRoofRolls += Math.max(0, Math.min(100, Math.floor(Number(body.roofRolls ?? 0))));
    account.adventProgress.totalIceRailHits += Math.max(0, Math.min(50, Math.floor(Number(body.iceRailHits ?? 0))));
    account.adventProgress.totalHoverboardUses += Math.max(0, Math.min(25, Math.floor(Number(body.hoverboardUses ?? 0))));
    account.adventProgress.bestSpeedRushDistance = Math.max(
      account.adventProgress.bestSpeedRushDistance,
      modeId === 'speed-rush' ? totalDistance : 0,
    );
    account.adventProgress.totalMysteryBoxes += Math.max(0, Math.min(25, Math.floor(Number(body.mysteryBoxes ?? 0))));
    account.adventProgress.totalDistance += safeDist;

    const updated = store.saveAndSign(account);
    await store.persistToDatabase();
    sendJson(res, 200, { account: updated });
  });
}

export async function handleRedeemCode(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    const code = String(body.code ?? '').trim().toUpperCase();
    const reward = FROST_VAULT_CODES[code];
    if (!reward) throw new ApiHttpError(404, 'INVALID_CODE', `Code "${code}" ist ungültig.`);
    if (account.redeemedCodes.includes(code)) {
      throw new ApiHttpError(409, 'CODE_ALREADY_REDEEMED', `Code "${code}" wurde bereits eingelöst (1x pro Account).`);
    }
    account.coins += reward.coins;
    account.fmCoins += reward.fmCoins;
    account.hoverboards += reward.hoverboards;
    account.keys += reward.keys;
    account.redeemedCodes.push(code);
    const updated = store.saveAndSign(account);
    await store.persistToDatabase();
    sendJson(res, 200, {
      account: updated,
      message: `${reward.title}: +${reward.fmCoins} FM, +${reward.coins} Münzen, +${reward.hoverboards} Boards!`,
    });
  });
}

export async function handleShopSkin(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    const skinId = String(body.skinId ?? '');
    const skin = SKINS_CATALOG.find((s) => s.id === skinId);
    if (!skin) throw new ApiHttpError(404, 'SKIN_NOT_FOUND', 'Skin nicht gefunden.');
    if (account.ownedSkinIds.includes(skin.id)) {
      account.activeSkinId = skin.id;
      const updated = store.saveAndSign(account);
      await store.persistToDatabase();
      sendJson(res, 200, { account: updated });
      return;
    }
    if (skin.eventExclusive) {
      throw new ApiHttpError(403, 'SKIN_EVENT_EXCLUSIVE', 'Dieser Skin ist Heiligabend-exklusiv!');
    }
    if (skin.currency === 'fm') {
      if (account.fmCoins < skin.price) throw new ApiHttpError(400, 'NOT_ENOUGH_FM', 'Zu wenig seltene FM Münzen.');
      account.fmCoins -= skin.price;
    } else {
      if (account.coins < skin.price) throw new ApiHttpError(400, 'NOT_ENOUGH_COINS', 'Zu wenig Spiel-Münzen.');
      account.coins -= skin.price;
    }
    account.ownedSkinIds.push(skin.id);
    account.activeSkinId = skin.id;
    const updated = store.saveAndSign(account);
    await store.persistToDatabase();
    sendJson(res, 200, { account: updated });
  });
}

export async function handleShopBoard(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    const boardId = String(body.boardId ?? '');
    const board = HOVERBOARDS_CATALOG.find((b) => b.id === boardId);
    if (!board) throw new ApiHttpError(404, 'BOARD_NOT_FOUND', 'Hoverboard nicht gefunden.');
    if (account.ownedBoardIds.includes(board.id)) {
      account.activeBoardId = board.id;
      const updated = store.saveAndSign(account);
      await store.persistToDatabase();
      sendJson(res, 200, { account: updated });
      return;
    }
    if (board.currency === 'fm') {
      if (account.fmCoins < board.price) throw new ApiHttpError(400, 'NOT_ENOUGH_FM', 'Zu wenig seltene FM Münzen.');
      account.fmCoins -= board.price;
    } else {
      if (account.coins < board.price) throw new ApiHttpError(400, 'NOT_ENOUGH_COINS', 'Zu wenig Spiel-Münzen.');
      account.coins -= board.price;
    }
    account.ownedBoardIds.push(board.id);
    account.activeBoardId = board.id;
    const updated = store.saveAndSign(account);
    await store.persistToDatabase();
    sendJson(res, 200, { account: updated });
  });
}

export async function handleShopUpgrade(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    const upgradeId = String(body.upgradeId ?? '') as UpgradeId;
    const spec = UPGRADES_CATALOG.find((u) => u.id === upgradeId);
    if (!spec) throw new ApiHttpError(404, 'UPGRADE_NOT_FOUND', 'Upgrade nicht gefunden.');
    const lvl = account.upgradeLevels[upgradeId] ?? 1;
    const cost = getUpgradeCost(spec, lvl);
    if (cost === null || account.coins < cost) {
      throw new ApiHttpError(400, 'UPGRADE_REJECTED', 'Upgrade nicht möglich oder zu wenig Münzen.');
    }
    account.coins -= cost;
    account.upgradeLevels[upgradeId] = lvl + 1;
    const updated = store.saveAndSign(account);
    await store.persistToDatabase();
    sendJson(res, 200, { account: updated });
  });
}

export async function handleShopPack(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    const kind = String(body.kind ?? '');
    if (kind === 'keys') {
      if (account.coins < KEY_PACK_COST_COINS) throw new ApiHttpError(400, 'NOT_ENOUGH_COINS', 'Zu wenig Spiel-Münzen.');
      account.coins -= KEY_PACK_COST_COINS;
      account.keys += KEY_PACK_AMOUNT;
    } else if (kind === 'hoverboards') {
      if (account.coins < HOVERBOARD_PACK_COST_COINS) throw new ApiHttpError(400, 'NOT_ENOUGH_COINS', 'Zu wenig Spiel-Münzen.');
      account.coins -= HOVERBOARD_PACK_COST_COINS;
      account.hoverboards += HOVERBOARD_PACK_AMOUNT;
    } else {
      throw new ApiHttpError(400, 'UNKNOWN_PACK', 'Unbekanntes Paket.');
    }
    const updated = store.saveAndSign(account);
    await store.persistToDatabase();
    sendJson(res, 200, { account: updated });
  });
}

export async function handleAdventClaim(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    const day = Number(body.day ?? 0);
    const maxDay = getUnlockedAdventMaxDay(new Date());
    if (day < 1 || day > 24 || day > maxDay) {
      throw new ApiHttpError(403, 'ADVENT_LOCKED', `Türchen ${day} öffnet erst am ${day}. Dezember.`);
    }
    if (account.adventClaimedDays.includes(day)) {
      throw new ApiHttpError(409, 'ADVENT_ALREADY_CLAIMED', 'Bereits abgeholt.');
    }
    const chapter = ADVENT_CHAPTERS.find((c) => c.day === day);
    if (!chapter) throw new ApiHttpError(404, 'ADVENT_CHAPTER_NOT_FOUND', 'Kapitel nicht gefunden.');
    if (!isAdventMissionComplete(chapter, account.adventProgress)) {
      throw new ApiHttpError(400, 'ADVENT_MISSION_INCOMPLETE', 'Mission dieses Kapitels noch nicht erfüllt.');
    }
    const r = chapter.reward;
    account.coins += r.coins ?? 0;
    account.fmCoins += r.fmCoins ?? 0;
    account.hoverboards += r.hoverboards ?? 0;
    account.keys += r.keys ?? 0;
    if (r.unlockBoardId && !account.ownedBoardIds.includes(r.unlockBoardId)) {
      account.ownedBoardIds.push(r.unlockBoardId);
    }
    if (r.unlockSkinId && !account.ownedSkinIds.includes(r.unlockSkinId)) {
      account.ownedSkinIds.push(r.unlockSkinId);
    }
    if (r.badgeLabel && !account.badges.includes(r.badgeLabel)) {
      account.badges.push(r.badgeLabel);
    }
    account.adventClaimedDays.push(day);
    const updated = store.saveAndSign(account);
    await store.persistToDatabase();
    sendJson(res, 200, { account: updated });
  });
}

export async function handleChristmasGift(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    const cd = getChristmasCountdown(Date.now());
    if (!cd.expired) {
      throw new ApiHttpError(403, 'CHRISTMAS_GIFT_LOCKED', 'Heiligabend-Mega-Geschenk öffnet am 24.12.2026 um 18:00 Uhr!');
    }
    if (account.christmasGiftClaimed) {
      throw new ApiHttpError(409, 'CHRISTMAS_GIFT_CLAIMED', 'Bereits abgeholt.');
    }
    account.fmCoins += 300;
    account.coins += 1000;
    if (!account.ownedSkinIds.includes('heiligabend-legendaer')) {
      account.ownedSkinIds.push('heiligabend-legendaer');
    }
    if (!account.ownedBoardIds.includes('ice-crystal-board')) {
      account.ownedBoardIds.push('ice-crystal-board');
    }
    account.activeSkinId = 'heiligabend-legendaer';
    account.activeBoardId = 'ice-crystal-board';
    account.christmasGiftClaimed = true;
    const updated = store.saveAndSign(account);
    await store.persistToDatabase();
    sendJson(res, 200, { account: updated });
  });
}

export async function handleSilvesterGift(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    const status = getSilvesterStatus(Date.now());
    if (!status.unlocked) {
      throw new ApiHttpError(403, 'SILVESTER_GIFT_LOCKED', 'Das Silvester-Geschenk öffnet am 31.12.2026 um 00:00 Uhr!');
    }
    if (account.silvesterGiftClaimed) {
      throw new ApiHttpError(409, 'SILVESTER_GIFT_CLAIMED', 'Silvester-Geschenk bereits abgeholt.');
    }
    const r = SILVESTER_GIFT_REWARDS;
    account.coins += r.coins;
    account.fmCoins += r.fmCoins;
    account.hoverboards += r.hoverboards;
    account.keys += r.keys;
    if (!account.ownedSkinIds.includes(r.unlockSkinId)) {
      account.ownedSkinIds.push(r.unlockSkinId);
    }
    if (!account.ownedBoardIds.includes(r.unlockBoardId)) {
      account.ownedBoardIds.push(r.unlockBoardId);
    }
    if (!account.badges.includes(r.badgeLabel)) {
      account.badges.push(r.badgeLabel);
    }
    account.activeSkinId = r.unlockSkinId;
    account.activeBoardId = r.unlockBoardId;
    account.silvesterGiftClaimed = true;
    const updated = store.saveAndSign(account);
    await store.persistToDatabase();
    sendJson(res, 200, { account: updated });
  });
}

export async function handleFriendsList(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'GET');
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    store.updatePresence(account.id, account.currentMode || 'Portal', account.currentRoomCode);
    await store.persistToDatabase();
    sendJson(res, 200, { friends: store.getFriendSummaries(account) });
  });
}

export async function handleFriendAdd(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    const targetQuery = String(body.query ?? '').trim();
    const target = store.findByFriendIdOrUsername(targetQuery);
    if (!target) throw new ApiHttpError(404, 'PLAYER_NOT_FOUND', `Spieler "${targetQuery}" nicht gefunden.`);
    if (target.id === account.id) {
      throw new ApiHttpError(400, 'SELF_FRIEND', 'Du kannst dich nicht selbst hinzufügen.');
    }
    if (!account.friends.includes(target.id)) account.friends.push(target.id);
    if (!target.friends.includes(account.id)) {
      target.friends.push(account.id);
      store.saveAndSign(target);
    }
    store.saveAndSign(account);
    await store.persistToDatabase();
    sendJson(res, 200, { friends: store.getFriendSummaries(account) });
  });
}

export async function handleFriendRemove(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    const friendId = String(body.id ?? '');
    account.friends = account.friends.filter((id) => id !== friendId);
    store.saveAndSign(account);
    await store.persistToDatabase();
    sendJson(res, 200, { friends: store.getFriendSummaries(account) });
  });
}

export async function handleAdminOverview(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'GET');
    const store = await loadAccountStore();
    await requireAdmin(req, store);
    const overview = store.getAdminOverview();
    let activeLobbies: Array<{
      code: string;
      mapId: string;
      modeId: string;
      status: string;
      isStreamerLobby: boolean;
      streamerName: string | null;
      prizeLabel: string | null;
      playerCount: number;
      players: Array<{ id: string; accountId: string | null; name: string; isHost: boolean; alive: boolean }>;
    }> = [];
    try {
      const rooms = await listActiveRooms();
      activeLobbies = rooms.map((room) => ({
        code: room.code,
        mapId: room.mapId,
        modeId: room.modeId,
        status: room.status,
        isStreamerLobby: room.isStreamerLobby,
        streamerName: room.streamerName ?? null,
        prizeLabel: room.prize?.label ?? null,
        playerCount: room.players.length,
        players: room.players.map((p) => ({
          id: p.id,
          accountId: null,
          name: p.name,
          isHost: p.isHost,
          alive: p.alive,
        })),
      }));
    } catch {
      activeLobbies = [];
    }
    sendJson(res, 200, { ...overview, activeLobbies });
  });
}

export async function handleAdminRuntimeConfig(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'GET');
    const store = await loadAccountStore();
    await requireAdmin(req, store);
    requireDatabaseForProduction();
    const config = await readAdminRuntimeConfig();
    sendJson(res, 200, { config });
  });
}

export async function handleRuntimeConfig(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'GET');
    requireDatabaseForProduction();
    const config = await readAdminRuntimeConfig();
    sendJson(res, 200, { config });
  });
}

export async function handlePublicConfig(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'GET');
    requireDatabaseForProduction();
    const config = await readPublicRuntimeConfig();
    sendJson(res, 200, { config });
  });
}

export async function handleUserSync(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
    sendJson(res, 200, { account: store.toPublicView(account) });
  });
}

export async function handleAdminAutopilot(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    const account = await requireAdmin(req, store);
    const now = Date.now();
    const previousRequest = adminCommandTimes.get(account.id) ?? 0;
    if (now - previousRequest < 10_000) {
      throw new ApiHttpError(429, 'RATE_LIMITED', 'Bitte warte kurz, bevor du den nächsten Admin-Befehl sendest.');
    }
    adminCommandTimes.set(account.id, now);

    let interpreted: Awaited<ReturnType<typeof interpretAdminCommand>>;
    try {
      interpreted = await interpretAdminCommand(body.command);
    } catch (error) {
      const message = errorMessage(error);
      const status = message.startsWith('Der Befehl muss')
        ? 400
        : message.startsWith('Admin-Befehle benötigen')
          ? 503
          : message.startsWith('Nicht unterstützt') || message.includes('abgelehnt')
            ? 422
            : 502;
      throw new ApiHttpError(status, 'ADMIN_COMMAND_REJECTED', message);
    }

    requireDatabaseForProduction();
    const config: AdminRuntimeConfig = applyAdminCommandActions(
      await readAdminRuntimeConfig(),
      interpreted.actions,
    );
    try {
      await saveAdminRuntimeConfigPersistent(config, account.username, {
        adminUsername: account.username,
        commandText: String(body.command ?? ''),
        actions: interpreted.actions,
        summary: interpreted.summary,
        provider: interpreted.provider,
      });
    } catch (error) {
      console.error('[FMPlays Admin Config] Failed to save command result:', error);
      throw new ApiHttpError(500, 'ADMIN_CONFIG_SAVE_FAILED', 'Konfiguration konnte nicht gespeichert werden; Änderungen wurden nicht angewendet.');
    }
    const logs = await loadAutopilotLogs();
    sendJson(res, 200, { ...interpreted, config, logs });
  });
}

export async function handleAdminErrorsList(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'GET');
    const store = await loadAccountStore();
    await requireAdmin(req, store);
    if (!hasDatabaseUrl()) {
      sendJson(res, 200, {
        database: false,
        registeredPlayers: store.getAdminOverview().totalAccounts,
        errors: [],
        autopilotLogs: [],
      });
      return;
    }
    try {
      const database = await checkDatabaseConnection();
      const [errors, counts, autopilotLogs] = await Promise.all([
        queryDatabase(
          `SELECT id, source, message, fps, stack, user_agent AS "userAgent", created_at AS "createdAt"
           FROM error_reports ORDER BY created_at DESC LIMIT 20`,
        ),
        queryDatabase<{ count: string }>('SELECT COUNT(*)::text AS count FROM users'),
        loadAutopilotLogs(),
      ]);
      sendJson(res, 200, {
        database,
        registeredPlayers: Number(counts[0]?.count ?? 0),
        errors,
        autopilotLogs,
      });
    } catch (error) {
      console.error('[FMPlays Error Watcher] Failed to load reports:', error);
      throw new ApiHttpError(503, 'ERROR_REPORTS_UNAVAILABLE', 'Fehlerberichte konnten nicht geladen werden.');
    }
  });
}

export async function handleAdminErrorReport(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    await requireAccount(req, store);
    if (!hasDatabaseUrl()) {
      throw new ApiHttpError(503, 'DATABASE_URL_MISSING', 'Fehlerberichte benötigen eine konfigurierte Datenbank.');
    }
    const items = Array.isArray(body.errors) ? body.errors.slice(-10) : [];
    const fps = typeof body.fps === 'number' && Number.isFinite(body.fps)
      ? Math.max(0, Math.min(240, Math.round(body.fps)))
      : null;
    if (items.length === 0 && !(fps !== null && fps < 20)) {
      throw new ApiHttpError(400, 'NO_CRITICAL_ERRORS', 'Es wurden keine kritischen Fehler oder FPS-Einbrüche gemeldet.');
    }
    try {
      for (const rawItem of items) {
        const item = rawItem && typeof rawItem === 'object' ? rawItem as Record<string, unknown> : {};
        const message = typeof item.message === 'string'
          ? item.message.replace(/https?:\/\/\S+/gi, '[URL]').slice(0, 1000)
          : 'Unbekannter Runtime-Fehler';
        await queryDatabase(
          `INSERT INTO error_reports (source, message, fps, stack, user_agent)
           SELECT $1, $2, $3, $4, $5
           WHERE NOT EXISTS (
             SELECT 1 FROM error_reports WHERE source = $1 AND message = $2
               AND created_at > NOW() - INTERVAL '5 minutes'
           )`,
          [
            String(item.type ?? 'client').slice(0, 64),
            message,
            fps,
            typeof item.stack === 'string' ? item.stack.slice(0, 4000) : null,
            String(req.headers['user-agent'] ?? '').slice(0, 500),
          ],
        );
      }
      if (fps !== null && fps < 20) {
        await queryDatabase(
          `INSERT INTO error_reports (source, message, fps, user_agent)
           SELECT 'fps-monitor', 'Dauerhafter FPS-Einbruch erkannt', $1, $2
           WHERE NOT EXISTS (
             SELECT 1 FROM error_reports WHERE source = 'fps-monitor'
               AND created_at > NOW() - INTERVAL '5 minutes'
           )`,
          [fps, String(req.headers['user-agent'] ?? '').slice(0, 500)],
        );
      }
      sendJson(res, 200, { ok: true });
    } catch (error) {
      console.error('[FMPlays Error Watcher] Failed to save report:', error);
      throw new ApiHttpError(503, 'ERROR_REPORT_SAVE_FAILED', 'Fehlerbericht konnte nicht gespeichert werden.');
    }
  });
}

export async function handleAdminErrors(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  if (req.method === 'POST') return handleAdminErrorReport(req, res);
  return handleAdminErrorsList(req, res);
}

export async function handleAdminBan(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    const account = await requireAdmin(req, store);
    const targetId = String(body.targetId ?? '');
    const banned = Boolean(body.banned);
    const target = store.getAccountById(targetId);
    if (!target) throw new ApiHttpError(404, 'ACCOUNT_NOT_FOUND', 'Konto nicht gefunden.');
    if (target.id === account.id) {
      throw new ApiHttpError(400, 'SELF_BAN', 'Du kannst dich nicht selbst sperren.');
    }
    target.banned = banned;
    store.saveAndSign(target);
    await store.persistToDatabase();
    sendJson(res, 200, { ok: true });
  });
}

export async function handleAdminRole(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    await requireAdmin(req, store);
    const targetId = String(body.targetId ?? '');
    const nextRole = body.role;
    if (nextRole !== 'player' && nextRole !== 'streamer' && nextRole !== 'admin') {
      throw new ApiHttpError(400, 'INVALID_ROLE', 'Ungültige Rolle.');
    }
    const target = store.getAccountById(targetId);
    if (!target) throw new ApiHttpError(404, 'ACCOUNT_NOT_FOUND', 'Konto nicht gefunden.');
    target.role = nextRole;
    store.saveAndSign(target);
    await store.persistToDatabase();
    sendJson(res, 200, { ok: true });
  });
}

export async function handleAdminKick(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    await requireAdmin(req, store);
    const roomCode = normalizeRoomCode(String(body.roomCode ?? ''));
    const playerId = String(body.playerId ?? '');
    if (!roomCode || !playerId) {
      throw new ApiHttpError(400, 'INVALID_KICK_REQUEST', 'Lobby-Code und Spieler-ID sind erforderlich.');
    }
    try {
      await kickRoomPlayer(
        roomCode,
        playerId,
        'Du wurdest von einem Administrator aus der Lobby entfernt.',
      );
    } catch (error) {
      rethrowRoomError(error);
    }
    sendJson(res, 200, { ok: true });
  });
}

function rethrowRoomError(error: unknown): never {
  if (error instanceof RoomServiceError) {
    throw new ApiHttpError(error.status, error.code, error.message);
  }
  throw error;
}

function toRoomAccount(account: ServerAccountRecord | null | undefined): RoomAccountContext | null {
  if (!account) return null;
  return {
    id: account.id,
    username: account.username,
    role: account.role,
    rankPoints: account.rankPoints,
    activeSkinId: account.activeSkinId,
    activeBoardId: account.activeBoardId,
  };
}

function readPlayerIdFromRequest(req: VercelApiRequest, body: JsonBody): string {
  const headerValue = req.headers['x-mp-player-id'];
  const fromHeader = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  const raw = typeof body.playerId === 'string' && body.playerId.trim()
    ? body.playerId
    : typeof fromHeader === 'string'
      ? fromHeader
      : '';
  return raw.trim().slice(0, 80);
}

async function applyPayoutRewards(rewards: PayoutReward[]): Promise<void> {
  if (rewards.length === 0) return;
  try {
    const store = await loadAccountStore();
    let changed = false;
    for (const reward of rewards) {
      if (!reward.accountId) continue;
      const acc = store.getAccountById(reward.accountId);
      if (!acc || !store.isSignatureValid(acc)) continue;
      acc.rankPoints += Math.min(300, Math.max(0, reward.rankPoints));
      const prize = reward.prize;
      if (prize && reward.rank === 1) {
        if (prize.type === 'coins') {
          acc.coins += Math.min(2500, Math.max(0, prize.amount));
        } else if (prize.type === 'fm_coins') {
          acc.fmCoins += Math.min(250, Math.max(0, prize.amount));
        } else if (prize.type === 'rank_points') {
          acc.rankPoints += Math.min(300, Math.max(0, prize.amount));
        } else if (prize.type === 'board' && prize.itemId) {
          if (!acc.ownedBoardIds.includes(prize.itemId)) acc.ownedBoardIds.push(prize.itemId);
        } else if (prize.type === 'badge') {
          if (!acc.badges.includes('Streamer-Event Champion')) {
            acc.badges.push('Streamer-Event Champion');
          }
        }
      }
      store.saveAndSign(acc);
      changed = true;
    }
    if (changed) await store.persistToDatabase();
  } catch (error) {
    console.error('[FMPlays Rooms] Failed to apply multiplayer payout rewards:', errorMessage(error));
  }
}

function parsePrizeInput(raw: unknown): StreamerPrizeConfig | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) return null;
  const p = raw as Record<string, unknown>;
  const type = p.type;
  if (
    type !== 'coins' &&
    type !== 'fm_coins' &&
    type !== 'board' &&
    type !== 'badge' &&
    type !== 'rank_points'
  ) {
    return null;
  }
  return {
    type,
    amount: Number.isFinite(Number(p.amount)) ? Number(p.amount) : 1,
    itemId: typeof p.itemId === 'string' ? p.itemId : undefined,
    label: typeof p.label === 'string' ? p.label.slice(0, 80) : '',
  };
}

export async function handleRoomList(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'GET');
    if (!isRoomPersistenceAvailable()) {
      throw new ApiHttpError(
        503,
        'DATABASE_URL_MISSING',
        'Multiplayer benötigt eine Datenverbindung: DATABASE_URL muss in der Vercel-Umgebung gesetzt sein.',
      );
    }
    const rooms = await listActiveRooms();
    sendJson(res, 200, {
      rooms: rooms.map((room) => ({
        code: room.code,
        mapId: room.mapId,
        modeId: room.modeId,
        status: room.status,
        isStreamerLobby: room.isStreamerLobby,
        totalCount: room.totalCount,
      })),
      websocketAvailable: false,
      transport: 'http',
      version: 'V1.4',
    });
  });
}

export async function handleRoomGet(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'GET');
    const pathname = extractApiPathname(req);
    const codePart = pathname.startsWith('/api/rooms/') ? pathname.slice('/api/rooms/'.length) : '';
    let decodedCode = codePart;
    try {
      decodedCode = decodeURIComponent(codePart);
    } catch {
      decodedCode = codePart;
    }
    const code = normalizeRoomCode(decodedCode.split('/')[0] ?? '');
    if (!code) throw new ApiHttpError(400, 'INVALID_ROOM_CODE', 'Ungültiger Raumcode.');
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const playerId = url.searchParams.get('playerId')?.trim().slice(0, 80) || null;
      const after = Number(url.searchParams.get('after') ?? 0);
      const payload = await getRoomForClient(code, playerId, Number.isFinite(after) ? Math.max(0, Math.floor(after)) : 0);
      sendJson(res, 200, payload);
    } catch (error) {
      rethrowRoomError(error);
    }
  });
}

export async function handleRoomsRequest(
  req: VercelApiRequest,
  res: ServerResponse,
  pathname: string,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    if (!isRoomPersistenceAvailable()) {
      throw new ApiHttpError(
        503,
        'DATABASE_URL_MISSING',
        'Multiplayer benötigt eine Datenverbindung: DATABASE_URL muss in der Vercel-Umgebung gesetzt sein.',
      );
    }
    const subPath = pathname === '/api/rooms' ? '' : pathname.slice('/api/rooms/'.length);
    const segments = subPath.split('/').filter(Boolean);
    const rawCodePart = segments[0] ?? '';
    let decodedCode = rawCodePart;
    try {
      decodedCode = decodeURIComponent(rawCodePart);
    } catch {
      decodedCode = rawCodePart;
    }
    const code = normalizeRoomCode(decodedCode);
    const action = segments[1] ?? '';

    if (segments.length === 0) {
      if (req.method === 'GET') {
        const rooms = await listActiveRooms();
        sendJson(res, 200, {
          rooms: rooms.map((room) => ({
            code: room.code,
            mapId: room.mapId,
            modeId: room.modeId,
            status: room.status,
            isStreamerLobby: room.isStreamerLobby,
            streamerName: room.streamerName ?? null,
            prizeLabel: room.prize?.label ?? null,
            aliveCount: room.aliveCount,
            totalCount: room.totalCount,
          })),
          websocketAvailable: false,
          transport: 'http',
          version: 'V1.4',
        });
        return;
      }
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const store = await loadAccountStore();
        const account = store.getAccountByToken(getAuthToken(req));
        try {
          const created = await createRoom(
            {
              playerName: body.playerName,
              skinId: body.skinId,
              boardId: body.boardId,
              mapId: body.mapId,
              modeId: body.modeId,
              isStreamerLobby: body.isStreamerLobby,
              prize: parsePrizeInput(body.prize) ?? null,
            },
            toRoomAccount(account),
          );
          if (account) {
            try {
              store.updatePresence(account.id, 'Lobby (Multiplayer)', created.room.code);
              await store.persistToDatabase();
            } catch {
              // Presence is best-effort and must never block room creation.
            }
          }
          sendJson(res, 200, created);
        } catch (error) {
          rethrowRoomError(error);
        }
        return;
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', `Methode ${req.method ?? 'unbekannt'} nicht erlaubt.`);
    }

    if (!code) throw new ApiHttpError(400, 'INVALID_ROOM_CODE', 'Ungültiger Raumcode.');

    if (segments.length === 1 && req.method === 'GET') {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const playerId = url.searchParams.get('playerId')?.trim().slice(0, 80) || null;
      const after = Number(url.searchParams.get('after') ?? 0);
      try {
        const payload = await getRoomForClient(
          code,
          playerId,
          Number.isFinite(after) ? Math.max(0, Math.floor(after)) : 0,
        );
        sendJson(res, 200, payload);
      } catch (error) {
        rethrowRoomError(error);
      }
      return;
    }

    if (req.method !== 'POST') {
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', `Methode ${req.method ?? 'unbekannt'} nicht erlaubt.`);
    }
    const body = await readJsonBody(req);
    const playerId = readPlayerIdFromRequest(req, body);

    if (action === 'join') {
      const store = await loadAccountStore();
      const account = store.getAccountByToken(getAuthToken(req));
      try {
        const joined = await joinRoom(
          code,
          {
            playerName: body.playerName,
            skinId: body.skinId,
            boardId: body.boardId,
            playerId,
          },
          toRoomAccount(account),
        );
        if (account) {
          try {
            store.updatePresence(account.id, 'Lobby (Multiplayer)', code);
            await store.persistToDatabase();
          } catch {
            // Presence is best-effort and must never block joining.
          }
        }
        sendJson(res, 200, joined);
      } catch (error) {
        rethrowRoomError(error);
      }
      return;
    }

    if (action === 'leave') {
      if (!playerId) {
        sendJson(res, 200, { ok: true });
        return;
      }
      const result = await leaveRoom(code, playerId);
      sendJson(res, 200, result);
      return;
    }

    if (!playerId) {
      throw new ApiHttpError(400, 'PLAYER_ID_REQUIRED', 'Spieler-ID fehlt.');
    }

    if (action === 'config') {
      const token = getAuthToken(req);
      let role: RoomAccountContext['role'] | null = null;
      if (token) {
        const store = await loadAccountStore();
        role = store.getAccountByToken(token)?.role ?? null;
      }
      try {
        const result = await updateRoomConfig(code, playerId, {
          mapId: body.mapId,
          modeId: body.modeId,
          prize: parsePrizeInput(body.prize),
          role,
        });
        sendJson(res, 200, result);
      } catch (error) {
        rethrowRoomError(error);
      }
      return;
    }

    if (action === 'start') {
      try {
        const result = await startRoomMatch(code, playerId);
        sendJson(res, 200, result);
      } catch (error) {
        rethrowRoomError(error);
      }
      return;
    }

    if (action === 'state') {
      try {
        const result = await updatePlayerState(code, playerId, body);
        if (result.rewards.length > 0) {
          await applyPayoutRewards(result.rewards);
        }
        sendJson(res, 200, { ok: true, finished: result.finished, room: result.room });
      } catch (error) {
        rethrowRoomError(error);
      }
      return;
    }

    if (action === 'emote') {
      try {
        const result = await sendRoomEmote(code, playerId, body.emote);
        sendJson(res, 200, result);
      } catch (error) {
        rethrowRoomError(error);
      }
      return;
    }

    if (action === 'blizzard') {
      try {
        const result = await triggerRoomBlizzard(code, playerId);
        sendJson(res, 200, result);
      } catch (error) {
        rethrowRoomError(error);
      }
      return;
    }

    throw new ApiHttpError(404, 'API_ROUTE_NOT_FOUND', 'Unbekannte Raum-Aktion.');
  });
}

export async function handleAiAutopilot(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'POST');
    const body = await readJsonBody(req);
    const store = await loadAccountStore();
    const account = await requireAdmin(req, store);
    const now = Date.now();
    const previousRequest = aiRequestTimes.get(account.id) ?? 0;
    if (now - previousRequest < 30_000) {
      throw new ApiHttpError(429, 'RATE_LIMITED', 'Bitte warte 30 Sekunden zwischen KI-Analysen.');
    }
    aiRequestTimes.set(account.id, now);
    try {
      const report = await analyzeDiagnostics(body.diagnostics);
      sendJson(res, 200, report);
    } catch (error) {
      throw new ApiHttpError(502, 'AI_ANALYSIS_FAILED', errorMessage(error));
    }
  });
}

type ApiRouteHandler = (req: VercelApiRequest, res: ServerResponse) => Promise<void>;

const API_ROUTES: Record<string, ApiRouteHandler> = {
  '/api/health': handleHealth,
  '/api/auth/register': handleRegister,
  '/api/auth/login': handleLogin,
  '/api/auth/logout': handleLogout,
  '/api/auth/me': handleCurrentAccount,
  '/api/auth/bootstrap-status': handleBootstrapStatus,
  '/api/auth/claim-admin': handleAdminClaim,
  '/api/admin/claim': handleAdminClaim,
  '/api/admin/verify': handleAdminVerify,
  '/api/admin/overview': handleAdminOverview,
  '/api/admin/runtime-config': handleAdminRuntimeConfig,
  '/api/admin/command': handleAdminAutopilot,
  '/api/admin/autopilot': handleAdminAutopilot,
  '/api/admin/errors': handleAdminErrors,
  '/api/admin/ban': handleAdminBan,
  '/api/admin/role': handleAdminRole,
  '/api/admin/kick': handleAdminKick,
  '/api/gta-fm/access': handleGtaFmAccess,
  '/api/gta-fm/leaderboard': handleGtaFmLeaderboard,
  '/api/config': handlePublicConfig,
  '/api/runtime-config': handleRuntimeConfig,
  '/api/user/sync': handleUserSync,
  '/api/profile/run-report': handleRunReport,
  '/api/profile/consume-item': handleConsumeItem,
  '/api/profile/redeem-code': handleRedeemCode,
  '/api/profile/shop/skin': handleShopSkin,
  '/api/profile/shop/board': handleShopBoard,
  '/api/profile/shop/upgrade': handleShopUpgrade,
  '/api/profile/shop/pack': handleShopPack,
  '/api/profile/advent/claim': handleAdventClaim,
  '/api/profile/christmas-gift': handleChristmasGift,
  '/api/profile/silvester-gift': handleSilvesterGift,
  '/api/friends': handleFriendsList,
  '/api/friends/add': handleFriendAdd,
  '/api/friends/remove': handleFriendRemove,
  '/api/ai-autopilot': handleAiAutopilot,
  '/api/_internal/ai-autopilot': handleAiAutopilot,
};

function readHeader(req: VercelApiRequest, name: string): string | null {
  const value = req.headers[name];
  if (Array.isArray(value)) return value[0] ?? null;
  return typeof value === 'string' ? value : null;
}

function normalizePathname(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

function extractApiPathname(req: VercelApiRequest): string {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let pathname = normalizePathname(url.pathname);
  if (pathname === '/api' || pathname === '/api/index') {
    for (const headerName of ['x-vercel-original-url', 'x-original-url', 'x-rewrite-url', 'x-forwarded-uri']) {
      const candidate = readHeader(req, headerName);
      if (!candidate) continue;
      try {
        const candidatePath = normalizePathname(new URL(candidate, 'http://localhost').pathname);
        if (candidatePath.startsWith('/api/')) {
          pathname = candidatePath;
          break;
        }
      } catch {
        // Ignore malformed rewrite headers and keep the request pathname.
      }
    }
  }
  if (pathname === '/api/index') pathname = '/api';
  if (pathname !== '/api' && !pathname.startsWith('/api/')) {
    pathname = normalizePathname(`/api${pathname.startsWith('/') ? pathname : `/${pathname}`}`);
  }
  return pathname;
}

export async function routeVercelApiRequest(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  const pathname = extractApiPathname(req);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.end();
    return;
  }
  if (pathname === '/api') {
    // Web-GTA-Multiplayer: optionale TURN-Daten (leer, solange METERED_* nicht gesetzt ist).
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.searchParams.get('mp') === 'turn') {
      await handleWebgtaTurn(req, res);
      return;
    }
  }
  if (pathname === '/api/rooms' || pathname.startsWith('/api/rooms/')) {
    await handleRoomsRequest(req, res, pathname);
    return;
  }
  const handler = API_ROUTES[pathname];
  if (handler) {
    await handler(req, res);
    return;
  }
  sendJson(res, 404, {
    error: `API-Endpunkt ${req.method ?? 'GET'} ${req.url ?? ''} nicht gefunden.`,
    code: 'API_ROUTE_NOT_FOUND',
  });
}

function getErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  return 'INTERNAL_SERVER_ERROR';
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unbekannter Serverfehler.';
}

function redactSensitiveDetails(message: string): string {
  const connectionString = process.env.DATABASE_URL?.trim();
  const redacted = connectionString ? message.replaceAll(connectionString, '[DATABASE_URL]') : message;
  return redacted.replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, 'postgres://[redacted]@');
}
