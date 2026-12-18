import 'dotenv/config';
import http, { type ServerResponse } from 'node:http';
import { routeVercelApiRequest, type VercelApiRequest } from './src/server/vercelApi.ts';
import path from 'node:path';
import fs from 'node:fs';
import express, { type Express, type Request, type Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  computeStaggeredStartAssignment,
  generateRoomCode,
  normalizeRoomCode,
  sanitizePlayerName,
  type ClientToServerMessage,
  type EmoteSymbol,
  type PodiumEntry,
  type RemotePlayerState,
  type RoomSnapshot,
  type ServerToClientMessage,
  type StreamerPrizeConfig,
} from './src/utils/multiplayerProtocol.ts';
import {
  HOVERBOARD_PACK_AMOUNT,
  HOVERBOARD_PACK_COST_COINS,
  KEY_PACK_AMOUNT,
  KEY_PACK_COST_COINS,
  UPGRADES_CATALOG,
  getUpgradeCost,
  normalizeMapId,
  normalizeModeId,
  type GameModeId,
  type MapId,
  type UpgradeId,
} from './src/data/maps.ts';
import {
  HOVERBOARDS_CATALOG,
  SKINS_CATALOG,
  getRankTier,
} from './src/data/catalog.ts';
import {
  ADVENT_CHAPTERS,
  FROST_VAULT_CODES,
  getChristmasCountdown,
  getUnlockedAdventMaxDay,
} from './src/data/adventCalendar.ts';
import {
  SILVESTER_GIFT_REWARDS,
  getSilvesterStatus,
} from './src/data/silvester.ts';
import {
  isAdventMissionComplete,
  validateRunPlausibility,
} from './src/utils/portalLogic.ts';
import { ServerAccountStore, type ServerAccountRecord } from './src/server/store.ts';
import { checkDatabaseConnection, ensureDatabaseSchema, hasDatabaseUrl, queryDatabase } from './src/server/db.ts';
import { initializeServerSecret } from './src/server/security.ts';
import { analyzeDiagnostics, interpretAdminCommand } from './src/server/aiAutopilot.ts';
import {
  applyAdminCommandActions,
  type AdminRuntimeConfig,
} from './src/utils/adminRuntimeConfig.ts';
import {
  GTA_LEADERBOARD_MAX_ENTRIES,
  GTA_RACE_TRACK_ID,
  sortGtaLeaderboardEntries,
  type GtaLeaderboardEntry,
} from './src/data/gtaFm.ts';
import {
  insertGtaRaceTime,
  listGtaLeaderboard,
  parseGtaRaceSubmission,
} from './src/server/gtaLeaderboard.ts';
import {
  loadAutopilotLogs,
  readAdminRuntimeConfig,
  readPublicRuntimeConfig,
  saveAdminRuntimeConfigPersistent,
} from './src/server/adminRuntimeConfigStore.ts';

interface ServerPlayer extends RemotePlayerState {
  ws: WebSocket;
  accountId: string | null;
  eliminatedAt: number | null;
}

interface ServerRoom {
  code: string;
  hostId: string;
  mapId: MapId;
  modeId: GameModeId;
  seed: number;
  status: 'waiting' | 'running' | 'finished';
  isStreamerLobby: boolean;
  streamerName: string | null;
  prize: StreamerPrizeConfig | null;
  previousWinnerId: string | null;
  previousWinnerName: string | null;
  blizzardActiveUntil: number;
  blizzardCooldownUntil: number;
  podium: PodiumEntry[];
  payoutDistributed: boolean;
  players: Map<string, ServerPlayer>;
  createdAt: number;
}

const PORT = Number(process.env.PORT || 3000);
const store = new ServerAccountStore();
const rooms = new Map<string, ServerRoom>();
const clientRoomMap = new Map<WebSocket, { roomCode: string; playerId: string }>();
const socketAccountMap = new Map<WebSocket, { accountId: string | null; playerId: string }>();

let nextClientSeq = 1;
let application: Express | null = null;
let initialization: Promise<void> | null = null;
const aiRequestTimes = new Map<string, number>();

export async function handleVercelRequest(req: Request, res: Response): Promise<void> {
  if (!initialization) {
    throw new Error('FMPlays API wurde nicht initialisiert.');
  }
  await initialization;
  if (!application) {
    throw new Error('FMPlays API ist nicht verfügbar.');
  }
  application(req, res);
}

const SESSION_COOKIE_NAME = 'fmplays_token';
const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60;

function parseCookieHeader(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(value);
    } catch {
      cookies[key] = value;
    }
  }
  return cookies;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function extractAuthToken(req: Request): string | null {
  const bearer = extractBearerToken(req);
  if (bearer) return bearer;
  const cookies = parseCookieHeader(req.headers.cookie);
  for (const name of [SESSION_COOKIE_NAME, 'fmplays_session', 'token']) {
    const value = cookies[name]?.trim();
    if (value) return value;
  }
  return null;
}

function setSessionCookie(res: Response, token: string): void {
  const secure = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SEC}${secure ? '; Secure' : ''}`,
  );
}

function clearSessionCookie(res: Response): void {
  const secure = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`,
  );
}

function requireAuth(req: Request, res: Response): ServerAccountRecord | null {
  const token = extractAuthToken(req);
  const acc = store.getAccountByToken(token);
  if (!acc) {
    res.status(401).json({ error: 'Nicht angemeldet oder Sitzung abgelaufen.' });
    return null;
  }
  return acc;
}

function requireVerifiedAccount(req: Request, res: Response): ServerAccountRecord | null {
  const acc = requireAuth(req, res);
  if (!acc) return null;
  if (!store.isSignatureValid(acc)) {
    res.status(403).json({
      error: 'Konto-Integritätsprüfung fehlgeschlagen (Manipulation erkannt).',
    });
    return null;
  }
  return acc;
}

function serializePlayer(p: ServerPlayer): RemotePlayerState {
  return {
    id: p.id,
    name: p.name,
    skinId: p.skinId,
    boardId: p.boardId,
    isHost: p.isHost,
    isStreamer: p.isStreamer,
    hasIceCrown: p.hasIceCrown,
    rankTier: p.rankTier,
    connected: p.connected,
    alive: p.alive,
    x: p.x,
    y: p.y,
    lane: p.lane,
    distance: p.distance,
    score: p.score,
    coins: p.coins,
    stumble: p.stumble,
    jetpack: p.jetpack,
    hoverboard: p.hoverboard,
    emote: p.emote,
    emoteAt: p.emoteAt,
    finishedReason: p.finishedReason,
    spawnDelaySec: p.spawnDelaySec,
    spawnLane: p.spawnLane,
  };
}

function serializeRoom(room: ServerRoom): RoomSnapshot {
  const playersArr = Array.from(room.players.values());
  const aliveCount = playersArr.filter((p) => p.alive).length;
  return {
    code: room.code,
    hostId: room.hostId,
    mapId: room.mapId,
    modeId: room.modeId,
    seed: room.seed,
    status: room.status,
    isStreamerLobby: room.isStreamerLobby,
    streamerName: room.streamerName,
    prize: room.prize,
    previousWinnerId: room.previousWinnerId,
    previousWinnerName: room.previousWinnerName,
    blizzardActiveUntil: room.blizzardActiveUntil,
    blizzardCooldownUntil: room.blizzardCooldownUntil,
    aliveCount,
    totalCount: playersArr.length,
    podium: room.podium,
    players: playersArr.map(serializePlayer),
  };
}

function sendJson(ws: WebSocket, msg: ServerToClientMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastRoomState(
  room: ServerRoom,
  type: 'room:state' | 'room:started' = 'room:state',
): void {
  const snapshot = serializeRoom(room);
  for (const player of room.players.values()) {
    sendJson(player.ws, { type, room: snapshot });
  }
}

function sanitizePrizeConfig(
  raw: StreamerPrizeConfig | null | undefined,
  acc: ServerAccountRecord | null,
): StreamerPrizeConfig | null {
  if (!raw) return null;
  const canAwardFmCoins = acc?.role === 'streamer' || acc?.role === 'admin';
  const type = raw.type;
  if (type === 'fm_coins') {
    if (!canAwardFmCoins) {
      return { type: 'coins', amount: 250, label: '250 Spiel-Münzen' };
    }
    const amt = Math.max(10, Math.min(250, Math.floor(raw.amount || 50)));
    return { type: 'fm_coins', amount: amt, label: `${amt} seltene FM Münzen` };
  }
  if (type === 'board') {
    const board = HOVERBOARDS_CATALOG.find((b) => b.id === raw.itemId) ?? HOVERBOARDS_CATALOG[1];
    return { type: 'board', amount: 1, itemId: board.id, label: `Board: ${board.name}` };
  }
  if (type === 'badge') {
    return { type: 'badge', amount: 1, itemId: 'streamer-champion', label: 'Champion-Abzeichen' };
  }
  if (type === 'rank_points') {
    const amt = Math.max(50, Math.min(300, Math.floor(raw.amount || 120)));
    return { type: 'rank_points', amount: amt, label: `+${amt} Rang-Punkte` };
  }
  const amt = Math.max(100, Math.min(2500, Math.floor(raw.amount || 300)));
  return { type: 'coins', amount: amt, label: `${amt} Spiel-Münzen` };
}

function finalizeMatchAndPayout(room: ServerRoom): void {
  if (room.payoutDistributed) return;
  room.payoutDistributed = true;
  room.status = 'finished';

  const ranked = Array.from(room.players.values()).sort((a, b) => {
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    if (b.distance !== a.distance) return b.distance - a.distance;
    return b.score - a.score;
  });

  const rankRewards = [120, 75, 45];
  const podium: PodiumEntry[] = ranked.slice(0, 3).map((p, idx) => ({
    rank: (idx + 1) as 1 | 2 | 3,
    playerId: p.id,
    name: p.name,
    skinId: p.skinId,
    boardId: p.boardId,
    distance: Math.round(p.distance),
    score: Math.round(p.score),
    rankPointsAwarded: rankRewards[idx] ?? 20,
  }));
  room.podium = podium;

  // Award Rank Points to authenticated players
  for (let i = 0; i < ranked.length; i++) {
    const rp = ranked[i];
    if (!rp.accountId) continue;
    const acc = store.getAccountById(rp.accountId);
    if (!acc || !store.isSignatureValid(acc)) continue;
    const pts = i < 3 ? rankRewards[i] : 20;
    acc.rankPoints += pts;
    store.saveAndSign(acc);
  }

  const winner = ranked[0];
  if (winner) {
    room.previousWinnerId = winner.accountId ?? winner.id;
    room.previousWinnerName = winner.name;
    for (const p of room.players.values()) {
      p.hasIceCrown = p.id === winner.id;
    }

    // Validated Prize Payout to Rank 1
    if (room.prize && winner.accountId) {
      const winnerAcc = store.getAccountById(winner.accountId);
      if (winnerAcc && store.isSignatureValid(winnerAcc)) {
        if (room.prize.type === 'coins') {
          winnerAcc.coins += Math.min(2500, Math.max(0, room.prize.amount));
        } else if (room.prize.type === 'fm_coins') {
          winnerAcc.fmCoins += Math.min(250, Math.max(0, room.prize.amount));
        } else if (room.prize.type === 'rank_points') {
          winnerAcc.rankPoints += Math.min(300, Math.max(0, room.prize.amount));
        } else if (room.prize.type === 'board' && room.prize.itemId) {
          if (!winnerAcc.ownedBoardIds.includes(room.prize.itemId)) {
            winnerAcc.ownedBoardIds.push(room.prize.itemId);
          }
        } else if (room.prize.type === 'badge') {
          if (!winnerAcc.badges.includes('Streamer-Event Champion')) {
            winnerAcc.badges.push('Streamer-Event Champion');
          }
        }
        store.saveAndSign(winnerAcc);
      }
    }

    for (const p of room.players.values()) {
      sendJson(p.ws, {
        type: 'room:payout',
        winnerId: winner.id,
        winnerName: winner.name,
        prizeLabel: room.prize?.label ?? '+120 Rang-Punkte',
        podium,
      });
    }
  }

  broadcastRoomState(room, 'room:state');
}

function leaveCurrentRoom(ws: WebSocket): void {
  const link = clientRoomMap.get(ws);
  if (!link) return;
  clientRoomMap.delete(ws);

  const sockInfo = socketAccountMap.get(ws);
  if (sockInfo?.accountId) {
    store.updatePresence(sockInfo.accountId, 'Portal', null);
  }

  const room = rooms.get(link.roomCode);
  if (!room) return;
  room.players.delete(link.playerId);

  if (room.players.size === 0) {
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === link.playerId) {
    const nextHost = room.players.values().next().value as ServerPlayer | undefined;
    if (nextHost) {
      room.hostId = nextHost.id;
      nextHost.isHost = true;
    }
  }

  if (room.status === 'running') {
    const aliveList = Array.from(room.players.values()).filter((p) => p.alive);
    if (aliveList.length === 0 || (room.modeId === 'last-runner' && room.players.size > 1 && aliveList.length <= 1)) {
      finalizeMatchAndPayout(room);
      return;
    }
  }

  broadcastRoomState(room, 'room:state');
}

async function main(): Promise<void> {
  await ensureDatabaseSchema();
  await initializeServerSecret();
  await store.loadFromDatabase();
  const app = express();
  application = app;
  app.use((req, res, next) => {
    if (process.env.VERCEL && req.body !== undefined) {
      next();
      return;
    }
    express.json()(req, res, next);
  });

  app.use('/api', (_req, res, next) => {
    if (!hasDatabaseUrl()) {
      next();
      return;
    }
    const sendJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      void store.persistToDatabase().then(
        () => sendJson(body),
        (error: unknown) => {
          console.error('[FMPlays DB] Persisting request state failed:', error);
          if (!res.headersSent) {
            res.status(503);
            sendJson({ error: 'Daten konnten nicht dauerhaft gespeichert werden. Bitte erneut versuchen.' });
          }
        },
      );
      return res;
    }) as Response['json'];
    next();
  });

  app.use('/api', (req, res, next) => {
    if (!hasDatabaseUrl()) {
      next();
      return;
    }
    void store.loadFromDatabase().then(
      () => next(),
      (error: unknown) => {
        console.error('[FMPlays DB] Loading request state failed:', error);
        res.status(503).json({ error: 'Datenbank ist vorübergehend nicht verfügbar. Bitte erneut versuchen.' });
      },
    );
  });

  app.options('/api/*', (_req, res) => {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.status(204).end();
  });

  app.get('/api/health', (_req, res) => {
    void checkDatabaseConnection()
      .then((database) => res.json({
        ok: true,
        database,
        websocketAvailable: false,
        transport: 'http',
        version: 'V1.4',
        rooms: rooms.size,
      }))
      .catch(() => res.status(503).json({
        ok: false,
        database: false,
        websocketAvailable: !process.env.VERCEL,
        error: 'Datenbankverbindung nicht verfügbar.',
      }));
  });

  app.get('/api/runtime-config', (_req, res) => {
    void readAdminRuntimeConfig()
      .then((config) => res.json({ config }))
      .catch(() => res.status(503).json({ error: 'Systemkonfiguration konnte nicht geladen werden.' }));
  });

  app.get('/api/config', (_req, res) => {
    void readPublicRuntimeConfig()
      .then((config) => res.json({ config }))
      .catch(() => res.status(503).json({ error: 'Systemkonfiguration konnte nicht geladen werden.' }));
  });

  app.post('/api/user/sync', (req, res) => {
    const acc = requireVerifiedAccount(req, res);
    if (!acc) return;
    res.json({ account: store.toPublicView(acc) });
  });

  // === AUTH ENDPOINTS ===
  app.post('/api/auth/register', (req, res) => {
    const { username, password, role, setupCode } = req.body ?? {};
    const adminAttempt = role === 'admin' || (typeof setupCode === 'string' && Boolean(setupCode.trim()));
    if (adminAttempt && !process.env.ADMIN_SETUP_CODE?.trim()) {
      res.status(503).json({ error: 'Admin-Verifizierung ist nicht konfiguriert: ADMIN_SETUP_CODE fehlt in der Server-Umgebung.' });
      return;
    }
    const result = store.register(
      String(username ?? ''),
      String(password ?? ''),
      role === 'streamer' || role === 'admin' ? role : 'player',
      typeof setupCode === 'string' ? setupCode : undefined,
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    setSessionCookie(res, result.token);
    res.json({ token: result.token, account: result.account, hasAdmin: store.hasAnyAdmin() });
  });

  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body ?? {};
    const result = store.login(String(username ?? ''), String(password ?? ''));
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    setSessionCookie(res, result.token);
    res.json({ token: result.token, account: result.account, hasAdmin: store.hasAnyAdmin() });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractAuthToken(req);
    if (token) store.revokeSession(token);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    const acc = requireAuth(req, res);
    if (!acc) return;
    const token = extractAuthToken(req);
    if (token) setSessionCookie(res, token);
    store.updatePresence(acc.id, acc.currentMode || 'Portal', acc.currentRoomCode);
    res.json({ account: store.toPublicView(acc), hasAdmin: store.hasAnyAdmin() });
  });

  app.get('/api/auth/bootstrap-status', (_req, res) => {
    res.json({
      hasAdmin: store.hasAnyAdmin(),
      serverSetupCodeConfigured: Boolean(process.env.ADMIN_SETUP_CODE?.trim()),
    });
  });

  const handleClaimAdmin = (req: Request, res: Response) => {
    const acc = requireAuth(req, res);
    if (!acc) return;
    if (!process.env.ADMIN_SETUP_CODE?.trim()) {
      res.status(503).json({ error: 'Admin-Verifizierung ist nicht konfiguriert: ADMIN_SETUP_CODE fehlt in der Server-Umgebung.' });
      return;
    }
    const { setupCode } = req.body ?? {};
    const result = store.claimAdmin(acc.id, typeof setupCode === 'string' ? setupCode : undefined);
    if (!result.ok) {
      res.status(403).json({ error: result.error });
      return;
    }
    res.json({ account: store.toPublicView(acc) });
  };
  app.post('/api/auth/claim-admin', handleClaimAdmin);
  app.post('/api/admin/claim', handleClaimAdmin);

  const handleAiAutopilot = async (req: Request, res: Response) => {
    const acc = requireAuth(req, res);
    if (!acc) return;
    if (acc.role !== 'admin') {
      res.status(403).json({ error: 'Nur Administratoren erlaubt.' });
      return;
    }
    const now = Date.now();
    const previousRequest = aiRequestTimes.get(acc.id) ?? 0;
    if (now - previousRequest < 30_000) {
      res.status(429).json({ error: 'Bitte warte 30 Sekunden zwischen KI-Analysen.' });
      return;
    }
    aiRequestTimes.set(acc.id, now);

    try {
      const report = await analyzeDiagnostics(req.body?.diagnostics);
      res.json(report);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'KI-Analyse fehlgeschlagen.';
      res.status(502).json({ error: message });
    }
  };
  app.post('/api/ai-autopilot', handleAiAutopilot);
  app.post('/api/_internal/ai-autopilot', handleAiAutopilot);

  // === PROFILE & VALIDATED ECONOMY ENDPOINTS ===
  app.post('/api/profile/consume-item', (req, res) => {
    const acc = requireVerifiedAccount(req, res);
    if (!acc) return;
    const kind = String(req.body?.kind ?? '');
    if (kind === 'hoverboard') {
      if (acc.hoverboards < 1) {
        res.status(400).json({ error: 'Keine Hoverboards mehr im Vorrat.' });
        return;
      }
      acc.hoverboards -= 1;
      res.json({ account: store.saveAndSign(acc) });
      return;
    }
    if (kind === 'key') {
      const rawCost = Number(req.body?.cost ?? 1);
      const allowedCosts = [1, 2, 4, 8, 16, 32, 64];
      const cost = allowedCosts.includes(rawCost) ? rawCost : -1;
      if (cost < 1) {
        res.status(400).json({ error: 'Ungültige Schlüssel-Anzahl.' });
        return;
      }
      if (acc.keys < cost) {
        res.status(400).json({ error: 'Nicht genug Rettungs-Schlüssel.' });
        return;
      }
      acc.keys -= cost;
      res.json({ account: store.saveAndSign(acc) });
      return;
    }
    res.status(400).json({ error: 'Unbekanntes Verbrauchs-Item.' });
  });

  app.post('/api/profile/run-report', (req, res) => {
    const acc = requireVerifiedAccount(req, res);
    if (!acc) return;
    const body = req.body ?? {};
    const modeId = normalizeModeId(body.modeId);
    const durationSec = Number(body.durationSec ?? 0);
    const distance = Number(body.distance ?? 0);
    const score = Number(body.score ?? 0);
    const coinsEarned = Number(body.coinsEarned ?? 0);
    const fmDropsEarned = Number(body.fmDropsEarned ?? 0);
    const maxSpeedKmh = Number(body.maxSpeedKmh ?? 0);
    const isContinuation = Boolean(body.isContinuation);

    const check = validateRunPlausibility({
      modeId,
      durationSec,
      distance,
      coinsEarned,
      fmDropsEarned,
      maxSpeedKmh,
    });
    if (!check.valid) {
      res.status(400).json({ error: check.reason || 'Unplausible Laufdaten blockiert.' });
      return;
    }

    const safeCoins = Math.max(0, Math.floor(coinsEarned));
    const safeFm = Math.max(0, Math.floor(fmDropsEarned));
    const safeDist = Math.max(0, Math.floor(distance));
    const safeScore = Math.max(0, Math.floor(score));
    const safeDur = Math.max(0, Number(durationSec.toFixed(2)));
    const safeKeys = Math.max(0, Math.min(3, Math.floor(Number(body.keysCollected ?? 0))));

    const totalScoreVal = Math.max(safeScore, Math.floor(Number(body.totalScore ?? safeScore)));
    const totalDurVal = Math.max(safeDur, Number(Number(body.totalDurationSec ?? safeDur).toFixed(2)));
    const totalCoinsVal = Math.max(safeCoins, Math.floor(Number(body.totalCoinsInRun ?? safeCoins)));
    const totalDistVal = Math.max(safeDist, Math.floor(Number(body.totalDistanceInRun ?? safeDist)));

    const totalCheck = validateRunPlausibility({
      modeId,
      durationSec: totalDurVal,
      distance: totalDistVal,
      coinsEarned: totalCoinsVal,
      fmDropsEarned: safeFm,
      maxSpeedKmh,
    });
    if (!totalCheck.valid) {
      res.status(400).json({ error: totalCheck.reason || 'Unplausible Gesamtlaufdaten blockiert.' });
      return;
    }

    acc.coins += safeCoins;
    acc.fmCoins += safeFm;
    acc.keys += safeKeys;
    if (!isContinuation) {
      acc.runsPlayed += 1;
    }
    acc.totalDistance += safeDist;
    acc.bestScore = Math.max(acc.bestScore, totalScoreVal);
    if (modeId === 'no-coin') {
      acc.bestNoCoinTimeSec = Math.max(acc.bestNoCoinTimeSec, totalDurVal);
      acc.bestNoCoinDistance = Math.max(acc.bestNoCoinDistance, totalDistVal);
    }

    acc.adventProgress.bestClassicCoinsInRun = Math.max(
      acc.adventProgress.bestClassicCoinsInRun,
      modeId === 'classic' || modeId === 'speed-rush' ? totalCoinsVal : 0,
    );
    acc.adventProgress.bestNoCoinSeconds = Math.max(
      acc.adventProgress.bestNoCoinSeconds,
      modeId === 'no-coin' ? totalDurVal : 0,
    );
    acc.adventProgress.totalRoofRolls += Math.max(0, Math.min(100, Math.floor(Number(body.roofRolls ?? 0))));
    acc.adventProgress.totalIceRailHits += Math.max(0, Math.min(50, Math.floor(Number(body.iceRailHits ?? 0))));
    acc.adventProgress.totalHoverboardUses += Math.max(0, Math.min(25, Math.floor(Number(body.hoverboardUses ?? 0))));
    acc.adventProgress.bestSpeedRushDistance = Math.max(
      acc.adventProgress.bestSpeedRushDistance,
      modeId === 'speed-rush' ? totalDistVal : 0,
    );
    acc.adventProgress.totalMysteryBoxes += Math.max(0, Math.min(25, Math.floor(Number(body.mysteryBoxes ?? 0))));
    acc.adventProgress.totalDistance += safeDist;

    const updated = store.saveAndSign(acc);
    res.json({ account: updated });
  });

  app.post('/api/profile/redeem-code', (req, res) => {
    const acc = requireVerifiedAccount(req, res);
    if (!acc) return;
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    const reward = FROST_VAULT_CODES[code];
    if (!reward) {
      res.status(404).json({ error: `Code "${code}" ist ungültig.` });
      return;
    }
    if (acc.redeemedCodes.includes(code)) {
      res.status(409).json({ error: `Code "${code}" wurde bereits eingelöst (1x pro Account).` });
      return;
    }
    acc.coins += reward.coins;
    acc.fmCoins += reward.fmCoins;
    acc.hoverboards += reward.hoverboards;
    acc.keys += reward.keys;
    acc.redeemedCodes.push(code);
    const updated = store.saveAndSign(acc);
    res.json({
      account: updated,
      message: `${reward.title}: +${reward.fmCoins} FM, +${reward.coins} Münzen, +${reward.hoverboards} Boards!`,
    });
  });

  app.post('/api/profile/shop/skin', (req, res) => {
    const acc = requireVerifiedAccount(req, res);
    if (!acc) return;
    const skinId = String(req.body?.skinId ?? '');
    const skin = SKINS_CATALOG.find((s) => s.id === skinId);
    if (!skin) {
      res.status(404).json({ error: 'Skin nicht gefunden.' });
      return;
    }
    if (acc.ownedSkinIds.includes(skin.id)) {
      acc.activeSkinId = skin.id;
      res.json({ account: store.saveAndSign(acc) });
      return;
    }
    if (skin.eventExclusive) {
      res.status(403).json({ error: 'Dieser Skin ist Heiligabend-exklusiv!' });
      return;
    }
    if (skin.currency === 'fm') {
      if (acc.fmCoins < skin.price) {
        res.status(400).json({ error: 'Zu wenig seltene FM Münzen.' });
        return;
      }
      acc.fmCoins -= skin.price;
    } else {
      if (acc.coins < skin.price) {
        res.status(400).json({ error: 'Zu wenig Spiel-Münzen.' });
        return;
      }
      acc.coins -= skin.price;
    }
    acc.ownedSkinIds.push(skin.id);
    acc.activeSkinId = skin.id;
    res.json({ account: store.saveAndSign(acc) });
  });

  app.post('/api/profile/shop/board', (req, res) => {
    const acc = requireVerifiedAccount(req, res);
    if (!acc) return;
    const boardId = String(req.body?.boardId ?? '');
    const board = HOVERBOARDS_CATALOG.find((b) => b.id === boardId);
    if (!board) {
      res.status(404).json({ error: 'Hoverboard nicht gefunden.' });
      return;
    }
    if (acc.ownedBoardIds.includes(board.id)) {
      acc.activeBoardId = board.id;
      res.json({ account: store.saveAndSign(acc) });
      return;
    }
    if (board.currency === 'fm') {
      if (acc.fmCoins < board.price) {
        res.status(400).json({ error: 'Zu wenig seltene FM Münzen.' });
        return;
      }
      acc.fmCoins -= board.price;
    } else {
      if (acc.coins < board.price) {
        res.status(400).json({ error: 'Zu wenig Spiel-Münzen.' });
        return;
      }
      acc.coins -= board.price;
    }
    acc.ownedBoardIds.push(board.id);
    acc.activeBoardId = board.id;
    res.json({ account: store.saveAndSign(acc) });
  });

  app.post('/api/profile/shop/upgrade', (req, res) => {
    const acc = requireVerifiedAccount(req, res);
    if (!acc) return;
    const upgradeId = String(req.body?.upgradeId ?? '') as UpgradeId;
    const spec = UPGRADES_CATALOG.find((u) => u.id === upgradeId);
    if (!spec) {
      res.status(404).json({ error: 'Upgrade nicht gefunden.' });
      return;
    }
    const lvl = acc.upgradeLevels[upgradeId] ?? 1;
    const cost = getUpgradeCost(spec, lvl);
    if (cost === null || acc.coins < cost) {
      res.status(400).json({ error: 'Upgrade nicht möglich oder zu wenig Münzen.' });
      return;
    }
    acc.coins -= cost;
    acc.upgradeLevels[upgradeId] = lvl + 1;
    res.json({ account: store.saveAndSign(acc) });
  });

  app.post('/api/profile/shop/pack', (req, res) => {
    const acc = requireVerifiedAccount(req, res);
    if (!acc) return;
    const kind = String(req.body?.kind ?? '');
    if (kind === 'keys') {
      if (acc.coins < KEY_PACK_COST_COINS) {
        res.status(400).json({ error: 'Zu wenig Spiel-Münzen.' });
        return;
      }
      acc.coins -= KEY_PACK_COST_COINS;
      acc.keys += KEY_PACK_AMOUNT;
    } else if (kind === 'hoverboards') {
      if (acc.coins < HOVERBOARD_PACK_COST_COINS) {
        res.status(400).json({ error: 'Zu wenig Spiel-Münzen.' });
        return;
      }
      acc.coins -= HOVERBOARD_PACK_COST_COINS;
      acc.hoverboards += HOVERBOARD_PACK_AMOUNT;
    } else {
      res.status(400).json({ error: 'Unbekanntes Paket.' });
      return;
    }
    res.json({ account: store.saveAndSign(acc) });
  });

  app.post('/api/profile/advent/claim', (req, res) => {
    const acc = requireVerifiedAccount(req, res);
    if (!acc) return;
    const day = Number(req.body?.day ?? 0);
    const maxDay = getUnlockedAdventMaxDay(new Date());
    if (day < 1 || day > 24 || day > maxDay) {
      res.status(403).json({ error: `Türchen ${day} öffnet erst am ${day}. Dezember.` });
      return;
    }
    if (acc.adventClaimedDays.includes(day)) {
      res.status(409).json({ error: 'Bereits abgeholt.' });
      return;
    }
    const chapter = ADVENT_CHAPTERS.find((c) => c.day === day);
    if (!chapter) {
      res.status(404).json({ error: 'Kapitel nicht gefunden.' });
      return;
    }
    if (!isAdventMissionComplete(chapter, acc.adventProgress)) {
      res.status(400).json({ error: 'Mission dieses Kapitels noch nicht erfüllt.' });
      return;
    }
    const r = chapter.reward;
    acc.coins += r.coins ?? 0;
    acc.fmCoins += r.fmCoins ?? 0;
    acc.hoverboards += r.hoverboards ?? 0;
    acc.keys += r.keys ?? 0;
    if (r.unlockBoardId && !acc.ownedBoardIds.includes(r.unlockBoardId)) {
      acc.ownedBoardIds.push(r.unlockBoardId);
    }
    if (r.unlockSkinId && !acc.ownedSkinIds.includes(r.unlockSkinId)) {
      acc.ownedSkinIds.push(r.unlockSkinId);
    }
    if (r.badgeLabel && !acc.badges.includes(r.badgeLabel)) {
      acc.badges.push(r.badgeLabel);
    }
    acc.adventClaimedDays.push(day);
    res.json({ account: store.saveAndSign(acc) });
  });

  app.post('/api/profile/christmas-gift', (req, res) => {
    const acc = requireVerifiedAccount(req, res);
    if (!acc) return;
    const cd = getChristmasCountdown(Date.now());
    if (!cd.expired) {
      res.status(403).json({ error: 'Heiligabend-Mega-Geschenk öffnet am 24.12.2026 um 18:00 Uhr!' });
      return;
    }
    if (acc.christmasGiftClaimed) {
      res.status(409).json({ error: 'Bereits abgeholt.' });
      return;
    }
    acc.fmCoins += 300;
    acc.coins += 1000;
    if (!acc.ownedSkinIds.includes('heiligabend-legendaer')) {
      acc.ownedSkinIds.push('heiligabend-legendaer');
    }
    if (!acc.ownedBoardIds.includes('ice-crystal-board')) {
      acc.ownedBoardIds.push('ice-crystal-board');
    }
    acc.activeSkinId = 'heiligabend-legendaer';
    acc.activeBoardId = 'ice-crystal-board';
    acc.christmasGiftClaimed = true;
    res.json({ account: store.saveAndSign(acc) });
  });

  app.post('/api/profile/silvester-gift', (req, res) => {
    const acc = requireVerifiedAccount(req, res);
    if (!acc) return;
    const status = getSilvesterStatus(Date.now());
    if (!status.unlocked) {
      res.status(403).json({ error: 'Das Silvester-Geschenk öffnet am 31.12.2026 um 00:00 Uhr!' });
      return;
    }
    if (acc.silvesterGiftClaimed) {
      res.status(409).json({ error: 'Silvester-Geschenk bereits abgeholt.' });
      return;
    }
    const r = SILVESTER_GIFT_REWARDS;
    acc.coins += r.coins;
    acc.fmCoins += r.fmCoins;
    acc.hoverboards += r.hoverboards;
    acc.keys += r.keys;
    if (!acc.ownedSkinIds.includes(r.unlockSkinId)) {
      acc.ownedSkinIds.push(r.unlockSkinId);
    }
    if (!acc.ownedBoardIds.includes(r.unlockBoardId)) {
      acc.ownedBoardIds.push(r.unlockBoardId);
    }
    if (!acc.badges.includes(r.badgeLabel)) {
      acc.badges.push(r.badgeLabel);
    }
    acc.activeSkinId = r.unlockSkinId;
    acc.activeBoardId = r.unlockBoardId;
    acc.silvesterGiftClaimed = true;
    res.json({ account: store.saveAndSign(acc) });
  });

  // === FRIENDS & ONLINE PRESENCE ENDPOINTS ===
  app.get('/api/friends', (req, res) => {
    const acc = requireAuth(req, res);
    if (!acc) return;
    store.updatePresence(acc.id, acc.currentMode || 'Portal', acc.currentRoomCode);
    res.json({ friends: store.getFriendSummaries(acc) });
  });

  app.post('/api/friends/add', (req, res) => {
    const acc = requireAuth(req, res);
    if (!acc) return;
    const targetQuery = String(req.body?.query ?? '').trim();
    const target = store.findByFriendIdOrUsername(targetQuery);
    if (!target) {
      res.status(404).json({ error: `Spieler "${targetQuery}" nicht gefunden.` });
      return;
    }
    if (target.id === acc.id) {
      res.status(400).json({ error: 'Du kannst dich nicht selbst hinzufügen.' });
      return;
    }
    if (!acc.friends.includes(target.id)) {
      acc.friends.push(target.id);
    }
    if (!target.friends.includes(acc.id)) {
      target.friends.push(acc.id);
      store.saveAndSign(target);
    }
    store.saveAndSign(acc);
    res.json({ friends: store.getFriendSummaries(acc) });
  });

  app.post('/api/friends/remove', (req, res) => {
    const acc = requireAuth(req, res);
    if (!acc) return;
    const friendId = String(req.body?.id ?? '');
    acc.friends = acc.friends.filter((id) => id !== friendId);
    store.saveAndSign(acc);
    res.json({ friends: store.getFriendSummaries(acc) });
  });

  // === ADMIN DASHBOARD ENDPOINTS (STRICTLY ADMIN ONLY, ZERO COIN CHEATS) ===
  app.get('/api/admin/overview', async (req, res) => {
    await routeVercelApiRequest(req as unknown as VercelApiRequest, res as unknown as ServerResponse);
  });

  app.get('/api/admin/runtime-config', (req, res) => {
    const acc = requireAuth(req, res);
    if (!acc) return;
    if (acc.role !== 'admin') {
      res.status(403).json({ error: 'Nur Administratoren erlaubt.' });
      return;
    }
    void readAdminRuntimeConfig()
      .then((config) => res.json({ config }))
      .catch(() => res.status(503).json({ error: 'Systemkonfiguration konnte nicht geladen werden.' }));
  });

  app.post(['/api/admin/command', '/api/admin/autopilot'], async (req, res) => {
    const acc = requireAuth(req, res);
    if (!acc) return;
    if (acc.role !== 'admin') {
      res.status(403).json({ error: 'Nur Administratoren erlaubt.' });
      return;
    }
    const now = Date.now();
    const previousRequest = aiRequestTimes.get(acc.id) ?? 0;
    if (now - previousRequest < 10_000) {
      res.status(429).json({ error: 'Bitte warte kurz, bevor du den nächsten Admin-Befehl sendest.' });
      return;
    }
    aiRequestTimes.set(acc.id, now);

    let interpreted: Awaited<ReturnType<typeof interpretAdminCommand>>;
    try {
      interpreted = await interpretAdminCommand(req.body?.command);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Admin-Befehl konnte nicht ausgeführt werden.';
      const status = message.startsWith('Der Befehl muss')
        ? 400
        : message.startsWith('Admin-Befehle benötigen')
          ? 503
          : message.startsWith('Nicht unterstützt') || message.includes('abgelehnt')
            ? 422
            : 502;
      res.status(status).json({ error: message });
      return;
    }

    const config: AdminRuntimeConfig = applyAdminCommandActions(
      await readAdminRuntimeConfig(),
      interpreted.actions,
    );
    try {
      await saveAdminRuntimeConfigPersistent(config, acc.username, {
        adminUsername: acc.username,
        commandText: String(req.body?.command ?? ''),
        actions: interpreted.actions,
        summary: interpreted.summary,
        provider: interpreted.provider,
      });
    } catch (error) {
      console.error('[FMPlays Admin Config] Failed to save command result:', error);
      res.status(500).json({ error: 'Konfiguration konnte nicht gespeichert werden; Änderungen wurden nicht angewendet.' });
      return;
    }
    const logs = await loadAutopilotLogs();
    res.json({ ...interpreted, config, logs });
  });

  app.get('/api/admin/errors', async (req, res) => {
    const acc = requireAuth(req, res);
    if (!acc) return;
    if (acc.role !== 'admin') {
      res.status(403).json({ error: 'Nur Administratoren erlaubt.' });
      return;
    }
    if (!hasDatabaseUrl()) {
      res.json({ database: false, registeredPlayers: store.getAdminOverview().totalAccounts, errors: [], autopilotLogs: [] });
      return;
    }
    try {
      const [errors, counts, autopilotLogs] = await Promise.all([
        queryDatabase(
          `SELECT id, source, message, fps, stack, user_agent AS "userAgent", created_at AS "createdAt"
           FROM error_reports ORDER BY created_at DESC LIMIT 20`,
        ),
        queryDatabase<{ count: string }>('SELECT COUNT(*)::text AS count FROM users'),
        queryDatabase(
          `SELECT id, admin_username AS "adminUsername", command_text AS "commandText",
                  parsed_actions AS "parsedActions", ai_summary AS "aiSummary",
                  provider_used AS "providerUsed", status, created_at AS "createdAt"
           FROM autopilot_logs ORDER BY created_at DESC LIMIT 20`,
        ),
      ]);
      res.json({ database: true, registeredPlayers: Number(counts[0]?.count ?? 0), errors, autopilotLogs });
    } catch (error) {
      console.error('[FMPlays Error Watcher] Failed to load reports:', error);
      res.status(503).json({ error: 'Fehlerberichte konnten nicht geladen werden.' });
    }
  });

  app.post('/api/admin/errors', async (req, res) => {
    const acc = requireAuth(req, res);
    if (!acc) return;
    if (!hasDatabaseUrl()) {
      res.status(503).json({ error: 'Fehlerberichte benötigen eine konfigurierte Datenbank.' });
      return;
    }
    const items = Array.isArray(req.body?.errors) ? req.body.errors.slice(-10) : [];
    const fps = typeof req.body?.fps === 'number' && Number.isFinite(req.body.fps)
      ? Math.max(0, Math.min(240, Math.round(req.body.fps)))
      : null;
    if (items.length === 0 && !(fps !== null && fps < 20)) {
      res.status(400).json({ error: 'Es wurden keine kritischen Fehler oder FPS-Einbrüche gemeldet.' });
      return;
    }
    try {
      for (const item of items) {
        const message = typeof item?.message === 'string'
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
            String(item?.type ?? 'client').slice(0, 64),
            message,
            fps,
            typeof item?.stack === 'string' ? item.stack.slice(0, 4000) : null,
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
      res.json({ ok: true });
    } catch (error) {
      console.error('[FMPlays Error Watcher] Failed to save report:', error);
      res.status(503).json({ error: 'Fehlerbericht konnte nicht gespeichert werden.' });
    }
  });

  app.post('/api/admin/ban', (req, res) => {
    const acc = requireAuth(req, res);
    if (!acc) return;
    if (acc.role !== 'admin') {
      res.status(403).json({ error: 'Nur Administratoren erlaubt.' });
      return;
    }
    const targetId = String(req.body?.targetId ?? '');
    const banned = Boolean(req.body?.banned);
    const target = store.getAccountById(targetId);
    if (!target) {
      res.status(404).json({ error: 'Konto nicht gefunden.' });
      return;
    }
    if (target.id === acc.id) {
      res.status(400).json({ error: 'Du kannst dich nicht selbst sperren.' });
      return;
    }
    target.banned = banned;
    store.saveAndSign(target);

    if (banned) {
      // Kick from any active WebSocket room
      for (const room of rooms.values()) {
        for (const p of room.players.values()) {
          if (p.accountId === targetId) {
            sendJson(p.ws, { type: 'room:kicked', message: 'Dein Konto wurde von einem Admin gesperrt.' });
            leaveCurrentRoom(p.ws);
          }
        }
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/role', (req, res) => {
    const acc = requireAuth(req, res);
    if (!acc) return;
    if (acc.role !== 'admin') {
      res.status(403).json({ error: 'Nur Administratoren erlaubt.' });
      return;
    }
    const targetId = String(req.body?.targetId ?? '');
    const nextRole = req.body?.role;
    if (nextRole !== 'player' && nextRole !== 'streamer' && nextRole !== 'admin') {
      res.status(400).json({ error: 'Ungültige Rolle.' });
      return;
    }
    const target = store.getAccountById(targetId);
    if (!target) {
      res.status(404).json({ error: 'Konto nicht gefunden.' });
      return;
    }
    target.role = nextRole;
    store.saveAndSign(target);
    res.json({ ok: true });
  });

  app.post('/api/admin/kick', async (req, res) => {
    await routeVercelApiRequest(req as unknown as VercelApiRequest, res as unknown as ServerResponse);
  });

  // GTA FM Admin-Beta: serverseitige Freigabe nur für verifizierte Admin-Konten.
  app.get('/api/gta-fm/access', (req, res) => {
    const acc = requireVerifiedAccount(req, res);
    if (!acc) return;
    if (acc.role !== 'admin' || acc.banned) {
      res.status(403).json({ error: 'Nur Administratoren erlaubt.', code: 'ADMIN_REQUIRED' });
      return;
    }
    res.json({ allowed: true, accountId: acc.id, role: 'admin' });
  });

  // GTA FM Bestenliste (Speedway): im Dev-Server mit In-Memory-Fallback ohne DB.
  const devGtaLeaderboard: GtaLeaderboardEntry[] = [];
  const requireGtaAdmin = (req: Request, res: Response): ServerAccountRecord | null => {
    const acc = requireVerifiedAccount(req, res);
    if (!acc) return null;
    if (acc.role !== 'admin' || acc.banned) {
      res.status(403).json({ error: 'Nur Administratoren erlaubt.', code: 'ADMIN_REQUIRED' });
      return null;
    }
    return acc;
  };
  app.get('/api/gta-fm/leaderboard', async (req, res) => {
    const acc = requireGtaAdmin(req, res);
    if (!acc) return;
    if (hasDatabaseUrl()) {
      try {
        const entries = await listGtaLeaderboard(GTA_RACE_TRACK_ID);
        res.json({ entries, persistent: true, trackId: GTA_RACE_TRACK_ID });
      } catch {
        res.status(500).json({ error: 'Bestenliste konnte nicht geladen werden.' });
      }
      return;
    }
    res.json({
      entries: sortGtaLeaderboardEntries(devGtaLeaderboard).slice(0, GTA_LEADERBOARD_MAX_ENTRIES),
      persistent: false,
      trackId: GTA_RACE_TRACK_ID,
    });
  });
  app.post('/api/gta-fm/leaderboard', async (req, res) => {
    const acc = requireGtaAdmin(req, res);
    if (!acc) return;
    const parsed = parseGtaRaceSubmission((req.body ?? {}) as Record<string, unknown>);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error, code: 'INVALID_RACE_RESULT' });
      return;
    }
    if (hasDatabaseUrl()) {
      try {
        const entry = await insertGtaRaceTime(acc.id, acc.username, parsed.value);
        const entries = await listGtaLeaderboard(GTA_RACE_TRACK_ID);
        res.json({ entry, entries, persistent: true, trackId: GTA_RACE_TRACK_ID });
      } catch {
        res.status(500).json({ error: 'Bestenliste konnte nicht gespeichert werden.' });
      }
      return;
    }
    const entry: GtaLeaderboardEntry = {
      id: `dev-${Date.now()}-${devGtaLeaderboard.length}`,
      username: acc.username,
      vehicleId: parsed.value.vehicleId,
      totalMs: parsed.value.totalMs,
      bestLapMs: parsed.value.bestLapMs,
      createdAt: Date.now(),
    };
    devGtaLeaderboard.push(entry);
    res.json({
      entry,
      entries: sortGtaLeaderboardEntries(devGtaLeaderboard).slice(0, GTA_LEADERBOARD_MAX_ENTRIES),
      persistent: false,
      trackId: GTA_RACE_TRACK_ID,
    });
  });

  // Multiplayer läuft über HTTP + Neon-DB (keine WebSockets nötig).
  app.all(['/api/rooms', '/api/rooms/*'], async (req, res) => {
    await routeVercelApiRequest(req as unknown as VercelApiRequest, res as unknown as ServerResponse);
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API-Endpunkt nicht gefunden.' });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket) => {
    const playerId = `p_${Date.now().toString(36)}_${nextClientSeq++}`;
    socketAccountMap.set(ws, { accountId: null, playerId });
    sendJson(ws, { type: 'welcome', playerId });

    ws.on('message', (raw) => {
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(String(raw)) as ClientToServerMessage;
      } catch {
        return;
      }

      if (msg.type === 'auth:identify') {
        const acc = store.getAccountByToken(msg.token);
        socketAccountMap.set(ws, { accountId: acc?.id ?? null, playerId });
        if (acc) {
          const link = clientRoomMap.get(ws);
          store.updatePresence(acc.id, msg.modeLabel || 'Portal', link?.roomCode ?? null);
        }
        return;
      }

      if (msg.type === 'room:create') {
        leaveCurrentRoom(ws);
        const acc = store.getAccountByToken(msg.token) ?? null;
        if (acc) {
          socketAccountMap.set(ws, { accountId: acc.id, playerId });
        }

        let code = generateRoomCode();
        while (rooms.has(code)) {
          code = generateRoomCode();
        }
        const isStreamerLobby = Boolean(msg.isStreamerLobby);
        const safePrize = sanitizePrizeConfig(msg.prize, acc);
        const modeId = normalizeModeId(msg.modeId);
        const mapId = normalizeMapId(msg.mapId);
        const name = sanitizePlayerName(acc?.username || msg.playerName);
        const rankTier = getRankTier(acc?.rankPoints ?? 0).name;

        const player: ServerPlayer = {
          id: playerId,
          accountId: acc?.id ?? null,
          name,
          skinId: msg.skinId || acc?.activeSkinId || 'old-school',
          boardId: msg.boardId || acc?.activeBoardId || 'standard-board',
          isHost: true,
          isStreamer: acc?.role === 'streamer' || acc?.role === 'admin' || isStreamerLobby,
          hasIceCrown: false,
          rankTier,
          connected: true,
          alive: true,
          x: 0,
          y: 0,
          lane: 0,
          distance: 0,
          score: 0,
          coins: 0,
          stumble: false,
          jetpack: false,
          hoverboard: false,
          emote: null,
          emoteAt: 0,
          finishedReason: null,
          eliminatedAt: null,
          spawnDelaySec: 0,
          spawnLane: 0,
          ws,
        };
        const room: ServerRoom = {
          code,
          hostId: playerId,
          mapId,
          modeId,
          seed: Math.floor(Math.random() * 1_000_000_000) + 1,
          status: 'waiting',
          isStreamerLobby,
          streamerName: isStreamerLobby ? name : null,
          prize: safePrize,
          previousWinnerId: null,
          previousWinnerName: null,
          blizzardActiveUntil: 0,
          blizzardCooldownUntil: 0,
          podium: [],
          payoutDistributed: false,
          players: new Map([[playerId, player]]),
          createdAt: Date.now(),
        };
        rooms.set(code, room);
        clientRoomMap.set(ws, { roomCode: code, playerId });
        if (acc) {
          store.updatePresence(acc.id, `Lobby (${modeId})`, code);
        }
        broadcastRoomState(room, 'room:state');
        return;
      }

      if (msg.type === 'room:join') {
        const code = normalizeRoomCode(msg.code || '');
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, {
            type: 'room:error',
            message: `Raum "${code}" wurde nicht gefunden.`,
          });
          return;
        }
        leaveCurrentRoom(ws);
        const acc = store.getAccountByToken(msg.token) ?? null;
        if (acc) {
          socketAccountMap.set(ws, { accountId: acc.id, playerId });
        }
        const stagger = computeStaggeredStartAssignment(room.players.size);
        const hasCrown = Boolean(
          room.previousWinnerId && (acc?.id === room.previousWinnerId || playerId === room.previousWinnerId),
        );
        const player: ServerPlayer = {
          id: playerId,
          accountId: acc?.id ?? null,
          name: sanitizePlayerName(acc?.username || msg.playerName),
          skinId: msg.skinId || acc?.activeSkinId || 'old-school',
          boardId: msg.boardId || acc?.activeBoardId || 'standard-board',
          isHost: false,
          isStreamer: acc?.role === 'streamer' || acc?.role === 'admin',
          hasIceCrown: hasCrown,
          rankTier: getRankTier(acc?.rankPoints ?? 0).name,
          connected: true,
          alive: room.status !== 'running',
          x: stagger.spawnLane * 2.8,
          y: 0,
          lane: stagger.spawnLane,
          distance: 0,
          score: 0,
          coins: 0,
          stumble: false,
          jetpack: false,
          hoverboard: false,
          emote: null,
          emoteAt: 0,
          finishedReason: null,
          eliminatedAt: null,
          spawnDelaySec: stagger.spawnDelaySec,
          spawnLane: stagger.spawnLane,
          ws,
        };
        room.players.set(playerId, player);
        clientRoomMap.set(ws, { roomCode: code, playerId });
        if (acc) {
          store.updatePresence(acc.id, `Lobby (${room.modeId})`, code);
        }
        broadcastRoomState(room, 'room:state');
        return;
      }

      if (msg.type === 'room:leave') {
        leaveCurrentRoom(ws);
        return;
      }

      const link = clientRoomMap.get(ws);
      if (!link) return;
      const room = rooms.get(link.roomCode);
      if (!room) return;
      const player = room.players.get(link.playerId);
      if (!player) return;

      if (msg.type === 'room:config') {
        if (room.hostId !== player.id) return;
        room.mapId = normalizeMapId(msg.mapId);
        room.modeId = normalizeModeId(msg.modeId);
        if (msg.prize !== undefined) {
          const acc = player.accountId ? store.getAccountById(player.accountId) ?? null : null;
          room.prize = sanitizePrizeConfig(msg.prize, acc);
        }
        broadcastRoomState(room, 'room:state');
        return;
      }

      if (msg.type === 'room:start') {
        if (room.hostId !== player.id) return;
        room.seed = Math.floor(Math.random() * 1_000_000_000) + 1;
        room.status = 'running';
        room.podium = [];
        room.payoutDistributed = false;
        room.blizzardActiveUntil = 0;
        let playerIdx = 0;
        for (const p of room.players.values()) {
          const stagger = computeStaggeredStartAssignment(playerIdx++);
          p.alive = true;
          p.lane = stagger.spawnLane;
          p.x = stagger.spawnLane * 2.8;
          p.y = 0;
          p.distance = 0;
          p.score = 0;
          p.coins = 0;
          p.stumble = false;
          p.jetpack = false;
          p.hoverboard = false;
          p.finishedReason = null;
          p.eliminatedAt = null;
          p.spawnDelaySec = stagger.spawnDelaySec;
          p.spawnLane = stagger.spawnLane;
          p.hasIceCrown = Boolean(
            room.previousWinnerId && (p.accountId === room.previousWinnerId || p.id === room.previousWinnerId),
          );
          if (p.accountId) {
            store.updatePresence(p.accountId, `Im Match (${room.modeId})`, room.code);
          }
        }
        broadcastRoomState(room, 'room:started');
        return;
      }

      if (msg.type === 'streamer:blizzard') {
        if (room.hostId !== player.id || !room.isStreamerLobby || room.status !== 'running') {
          return;
        }
        const now = Date.now();
        if (now < room.blizzardCooldownUntil) {
          sendJson(ws, {
            type: 'room:error',
            message: `Schneesturm lädt noch (${Math.ceil((room.blizzardCooldownUntil - now) / 1000)}s).`,
          });
          return;
        }
        room.blizzardActiveUntil = now + 7000;
        room.blizzardCooldownUntil = now + 30_000;
        for (const p of room.players.values()) {
          sendJson(p.ws, {
            type: 'room:blizzard',
            untilMs: room.blizzardActiveUntil,
            cooldownUntilMs: room.blizzardCooldownUntil,
            triggeredBy: player.name,
          });
        }
        return;
      }

      if (msg.type === 'player:emote') {
        const emote: EmoteSymbol | null =
          msg.emote === '🎅' || msg.emote === '❄️' || msg.emote === '🔥' ? msg.emote : null;
        if (!emote) return;
        const now = Date.now();
        player.emote = emote;
        player.emoteAt = now;
        for (const p of room.players.values()) {
          sendJson(p.ws, {
            type: 'room:emote',
            playerId: player.id,
            emote,
            emoteAt: now,
          });
        }
        return;
      }

      if (msg.type === 'player:state') {
        const safeDist = Number.isFinite(msg.distance) ? Math.max(0, msg.distance) : 0;
        // Plausibility anti-teleport guard on live distance jumps
        if (safeDist - player.distance > 180) {
          return;
        }

        player.x = Number.isFinite(msg.x) ? Math.max(-4, Math.min(4, msg.x)) : 0;
        player.y = Number.isFinite(msg.y) ? Math.max(0, Math.min(25, msg.y)) : 0;
        player.lane = Number.isFinite(msg.lane) ? Math.max(-1, Math.min(1, msg.lane)) : 0;
        player.distance = safeDist;
        player.score = Number.isFinite(msg.score) ? Math.max(0, msg.score) : 0;
        player.coins = Number.isFinite(msg.coins) ? Math.max(0, msg.coins) : 0;
        player.alive = Boolean(msg.alive);
        player.stumble = Boolean(msg.stumble);
        player.jetpack = Boolean(msg.jetpack);
        player.hoverboard = Boolean(msg.hoverboard);
        if (msg.skinId) player.skinId = msg.skinId;
        if (msg.boardId) player.boardId = msg.boardId;
        player.finishedReason = msg.finishedReason ?? null;
        if (!player.alive && player.eliminatedAt === null) {
          player.eliminatedAt = Date.now();
        }

        const playersArr = Array.from(room.players.values());
        const aliveCount = playersArr.filter((p) => p.alive).length;
        const totalCount = playersArr.length;
        const payload = serializePlayer(player);

        for (const peer of playersArr) {
          if (peer.id !== player.id) {
            sendJson(peer.ws, {
              type: 'player:update',
              player: payload,
              aliveCount,
              totalCount,
            });
          }
        }

        const shouldFinish =
          room.status === 'running' &&
          (aliveCount === 0 || (room.modeId === 'last-runner' && totalCount > 1 && aliveCount <= 1));

        if (shouldFinish) {
          finalizeMatchAndPayout(room);
        }
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(ws);
      socketAccountMap.delete(ws);
    });
  });

  if (!process.env.VERCEL) {
    const wsHeartbeat = setInterval(() => {
      for (const client of wss.clients) {
        if (client.readyState === WebSocket.OPEN) {
          client.ping();
        }
      }
    }, 20_000);
    wss.on('close', () => {
      clearInterval(wsHeartbeat);
    });
  }

  // Lokale Entwicklung/Preview: /webgta und /webgta/ wie auf Vercel auf web-gta.html zeigen.
  app.use((req, _res, next) => {
    if (req.path === '/webgta' || req.path === '/webgta/') {
      req.url = '/web-gta.html';
    }
    next();
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res) => {
        if (req.path === '/api' || req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'API route not found.' });
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  if (!process.env.VERCEL) {
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`[FMPlays V1.4 Server] Listening on http://0.0.0.0:${PORT}`);
    });
  }
}

initialization = main();
