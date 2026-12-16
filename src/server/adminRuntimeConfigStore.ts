import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_ADMIN_RUNTIME_CONFIG,
  normalizeAdminRuntimeConfig,
  type AdminCommandAction,
  type AdminRuntimeConfig,
} from '../utils/adminRuntimeConfig.ts';

const DATA_DIR = process.env.FMPLAYS_DATA_DIR
  ? path.resolve(process.env.FMPLAYS_DATA_DIR)
  : path.resolve(process.cwd(), '.data');
const isProduction = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
const CONFIG_PATH = path.join(DATA_DIR, 'admin-runtime-config.json');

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
