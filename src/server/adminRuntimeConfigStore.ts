import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_ADMIN_RUNTIME_CONFIG,
  normalizeAdminRuntimeConfig,
  type AdminRuntimeConfig,
} from '../utils/adminRuntimeConfig.ts';
import {
  ensureDatabaseSchema,
  hasDatabaseUrl,
  queryDatabase,
  withDatabaseTransaction,
} from './db.ts';

const DATA_DIR = process.env.FMPLAYS_DATA_DIR
  ? path.resolve(process.env.FMPLAYS_DATA_DIR)
  : path.resolve(process.cwd(), '.data');
const isProduction = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
const CONFIG_PATH = path.join(DATA_DIR, 'admin-runtime-config.json');

export interface PublicAdminRuntimeConfig extends AdminRuntimeConfig {
  winterMode: boolean;
  season: string;
  activeEvent: string;
  coinSpawnMultiplier: number;
  obstacleSpeedMultiplier: number;
  safeModeGraphics: boolean;
}

export interface AdminAutopilotLogInput {
  adminUsername: string;
  commandText: string;
  actions: unknown;
  summary: string;
  provider: string;
}

function loadConfig(): AdminRuntimeConfig {
  if (isProduction) return { ...DEFAULT_ADMIN_RUNTIME_CONFIG };
  try {
    if (!fs.existsSync(CONFIG_PATH)) return { ...DEFAULT_ADMIN_RUNTIME_CONFIG };
    const saved: unknown = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    if (!saved || typeof saved !== 'object') return { ...DEFAULT_ADMIN_RUNTIME_CONFIG };
    return normalizeAdminRuntimeConfig(saved);
  } catch (error) {
    console.error('[FMPlays Admin Config] Failed to load config:', error);
    return { ...DEFAULT_ADMIN_RUNTIME_CONFIG };
  }
}

let currentConfig = loadConfig();

export function getAdminRuntimeConfig(): AdminRuntimeConfig {
  return {
    ...currentConfig,
    liveEvents: { ...currentConfig.liveEvents },
  };
}

export function saveAdminRuntimeConfig(config: AdminRuntimeConfig): AdminRuntimeConfig {
  if (isProduction) {
    throw new Error('Die Admin-Konfiguration kann in Production nur in der Datenbank gespeichert werden.');
  }
  const tmpPath = `${CONFIG_PATH}.tmp`;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(tmpPath, JSON.stringify(config, null, 2), 'utf8');
  fs.renameSync(tmpPath, CONFIG_PATH);
  currentConfig = {
    ...config,
    liveEvents: { ...config.liveEvents },
  };
  return getAdminRuntimeConfig();
}

export async function readAdminRuntimeConfig(): Promise<AdminRuntimeConfig> {
  if (!hasDatabaseUrl()) {
    if (isProduction) {
      throw new Error('Datenbankverbindung fehlt: DATABASE_URL muss in der Vercel-Umgebung gesetzt sein.');
    }
    return getAdminRuntimeConfig();
  }
  await ensureDatabaseSchema();
  const rows = await queryDatabase<{ config_value: unknown }>(
    `SELECT config_value FROM system_config WHERE config_key = 'adminRuntimeConfig'`,
  );
  const saved = rows[0]?.config_value;
  return saved ? normalizeAdminRuntimeConfig(saved) : getAdminRuntimeConfig();
}

export async function readPublicRuntimeConfig(): Promise<PublicAdminRuntimeConfig> {
  const runtime = await readAdminRuntimeConfig();
  if (!hasDatabaseUrl()) {
    return {
      ...runtime,
      winterMode: runtime.winterOverride === 'on',
      season: 'winter',
      activeEvent: runtime.liveEvents.doubleCoins ? 'doubleCoins' : '',
      coinSpawnMultiplier: runtime.liveEvents.doubleCoins ? 2 : runtime.spawnRateMultiplier,
      obstacleSpeedMultiplier: 1,
      safeModeGraphics: runtime.graphicsQuality === 'low',
    };
  }
  const rows = await queryDatabase<{ config_value: Record<string, unknown> }>(
    `SELECT config_value FROM system_config WHERE config_key = 'gameplayConfig'`,
  );
  return { ...runtime, ...(rows[0]?.config_value ?? {}) } as PublicAdminRuntimeConfig;
}

export async function saveAdminRuntimeConfigPersistent(
  config: AdminRuntimeConfig,
  updatedBy: string,
  log?: AdminAutopilotLogInput,
): Promise<void> {
  if (!hasDatabaseUrl()) {
    saveAdminRuntimeConfig(config);
    return;
  }
  await ensureDatabaseSchema();
  await withDatabaseTransaction(async (client) => {
    await client.query(
      `INSERT INTO system_config (config_key, config_value, updated_by, updated_at)
       VALUES ('adminRuntimeConfig', $1::jsonb, $2, NOW())
       ON CONFLICT (config_key) DO UPDATE SET
         config_value = EXCLUDED.config_value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
      [JSON.stringify(config), updatedBy],
    );
    await client.query(
      `INSERT INTO system_config (config_key, config_value, updated_by, updated_at)
       VALUES ('gameplayConfig', $1::jsonb, $2, NOW())
       ON CONFLICT (config_key) DO UPDATE SET
         config_value = EXCLUDED.config_value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
      [JSON.stringify({
        winterMode: config.winterOverride === 'on',
        season: config.winterOverride === 'on' ? 'winter' : 'spring',
        activeEvent: config.liveEvents.doubleCoins ? 'doubleCoins' : '',
        coinSpawnMultiplier: config.liveEvents.doubleCoins ? 2 : config.spawnRateMultiplier,
        obstacleSpeedMultiplier: 1,
        announcement: config.announcement,
        safeModeGraphics: config.graphicsQuality === 'low',
      }), updatedBy],
    );
    if (log) {
      await client.query(
        `INSERT INTO autopilot_logs
          (admin_username, command_text, parsed_actions, ai_summary, provider_used, status)
         VALUES ($1, $2, $3::jsonb, $4, $5, 'applied')`,
        [log.adminUsername, log.commandText.slice(0, 500), JSON.stringify(log.actions), log.summary, log.provider],
      );
    }
  });
}

export async function loadAutopilotLogs(): Promise<Array<Record<string, unknown>>> {
  if (!hasDatabaseUrl()) return [];
  await ensureDatabaseSchema();
  return queryDatabase(
    `SELECT id, admin_username AS "adminUsername", command_text AS "commandText",
            parsed_actions AS "parsedActions", ai_summary AS "aiSummary",
            provider_used AS "providerUsed", status, created_at AS "createdAt"
     FROM autopilot_logs ORDER BY created_at DESC LIMIT 20`,
  );
}
