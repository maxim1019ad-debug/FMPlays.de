import type { IncomingMessage, ServerResponse } from 'node:http';
import { normalizeModeId } from '../data/maps.ts';
import { validateRunPlausibility } from '../utils/portalLogic.ts';
import { ServerAccountStore } from './store.ts';
import { checkDatabaseConnection, ensureDatabaseSchema, hasDatabaseUrl } from './db.ts';
import { initializeServerSecret } from './security.ts';

export type VercelApiRequest = IncomingMessage & { body?: unknown };
export type JsonBody = Record<string, unknown>;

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
    sendJson(res, status, { error: message, code });
  }
}

export function requireMethod(req: VercelApiRequest, method: string): void {
  if (req.method === method) return;
  throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', `Methode ${req.method ?? 'unbekannt'} nicht erlaubt.`);
}

export async function readJsonBody(req: VercelApiRequest): Promise<JsonBody> {
  let raw = req.body;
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

export function getBearerToken(req: VercelApiRequest): string | null {
  const authorization = req.headers.authorization;
  if (typeof authorization !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  return match?.[1]?.trim() || null;
}

export async function requireAccount(
  req: VercelApiRequest,
  store: ServerAccountStore,
) {
  const account = store.getAccountByToken(getBearerToken(req));
  if (!account) throw new ApiHttpError(401, 'UNAUTHENTICATED', 'Bitte melde dich erneut an.');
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

export async function handleCurrentAccount(
  req: VercelApiRequest,
  res: ServerResponse,
): Promise<void> {
  await runApiHandler(req, res, async () => {
    requireMethod(req, 'GET');
    const store = await loadAccountStore();
    const account = await requireAccount(req, store);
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
    const token = getBearerToken(req);
    if (token) store.revokeSession(token);
    await store.persistToDatabase();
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
    const database = await checkDatabaseConnection();
    sendJson(res, 200, {
      ok: true,
      database,
      websocketAvailable: false,
      version: 'V1.3',
      rooms: 0,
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
