import { Pool, type PoolClient, type QueryResultRow } from 'pg';

let pool: Pool | null = null;
let poolConnectionString: string | null = null;
let schemaPromise: Promise<void> | null = null;

function getConnectionString(): string | undefined {
  const value = process.env.DATABASE_URL?.trim();
  return value || undefined;
}

function isProductionRuntime(): boolean {
  return Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
}

export function hasDatabaseUrl(): boolean {
  return Boolean(getConnectionString());
}

export async function ensureDatabaseSchema(): Promise<boolean> {
  const connectionString = getConnectionString();
  if (!connectionString) {
    if (isProductionRuntime()) {
      throw new Error('Datenbankverbindung fehlt: DATABASE_URL muss gesetzt sein.');
    }
    return false;
  }
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const db = getPool();
      await db.query(`
        CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          username VARCHAR(64) UNIQUE NOT NULL,
          username_lower VARCHAR(64) UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          role VARCHAR(20) NOT NULL DEFAULT 'player',
          coins INTEGER NOT NULL DEFAULT 400,
          fm_points INTEGER NOT NULL DEFAULT 0,
          unlocked_skins JSONB NOT NULL DEFAULT '["default"]'::jsonb,
          equipped_skin VARCHAR(64) NOT NULL DEFAULT 'default',
          quest_progress JSONB NOT NULL DEFAULT '{}'::jsonb,
          stats JSONB NOT NULL DEFAULT '{"highScore": 0, "runs": 0, "totalCoins": 0}'::jsonb,
          profile JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(64);
        ALTER TABLE users ADD COLUMN IF NOT EXISTS username_lower VARCHAR(64);
        ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT NOT NULL DEFAULT '';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'player';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS coins INTEGER NOT NULL DEFAULT 400;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS fm_points INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS unlocked_skins JSONB NOT NULL DEFAULT '["default"]'::jsonb;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS equipped_skin VARCHAR(64) NOT NULL DEFAULT 'default';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS quest_progress JSONB NOT NULL DEFAULT '{}'::jsonb;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS stats JSONB NOT NULL DEFAULT '{"highScore": 0, "runs": 0, "totalCoins": 0}'::jsonb;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS profile JSONB NOT NULL DEFAULT '{}'::jsonb;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
        ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
        UPDATE users SET username_lower = LOWER(username) WHERE username_lower IS NULL OR username_lower = '';
        CREATE UNIQUE INDEX IF NOT EXISTS users_username_key ON users(username);
        CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_key ON users(username_lower);
        CREATE TABLE IF NOT EXISTS sessions (
          token VARCHAR(128) PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        ALTER TABLE sessions ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
        CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);
        CREATE TABLE IF NOT EXISTS system_config (
          config_key VARCHAR(64) PRIMARY KEY,
          config_value JSONB NOT NULL,
          updated_by VARCHAR(64),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        ALTER TABLE system_config ADD COLUMN IF NOT EXISTS updated_by VARCHAR(64);
        ALTER TABLE system_config ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
        CREATE TABLE IF NOT EXISTS autopilot_logs (
          id SERIAL PRIMARY KEY,
          admin_username VARCHAR(64) NOT NULL,
          command_text TEXT NOT NULL,
          parsed_actions JSONB NOT NULL,
          ai_summary TEXT NOT NULL,
          provider_used VARCHAR(32),
          status VARCHAR(20) NOT NULL DEFAULT 'applied',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS autopilot_logs_created_at_idx ON autopilot_logs(created_at DESC);
        CREATE TABLE IF NOT EXISTS error_reports (
          id SERIAL PRIMARY KEY,
          source VARCHAR(64) NOT NULL,
          message TEXT NOT NULL,
          fps INTEGER,
          stack TEXT,
          user_agent TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS error_reports_created_at_idx ON error_reports(created_at DESC);
        CREATE TABLE IF NOT EXISTS multiplayer_rooms (
          code VARCHAR(16) PRIMARY KEY,
          state JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS multiplayer_rooms_updated_at_idx ON multiplayer_rooms(updated_at DESC);
        CREATE TABLE IF NOT EXISTS gta_fm_race_times (
          id SERIAL PRIMARY KEY,
          account_ref VARCHAR(64) NOT NULL,
          username VARCHAR(64) NOT NULL,
          track_id VARCHAR(32) NOT NULL DEFAULT 'speedway',
          vehicle_id VARCHAR(24) NOT NULL,
          total_ms INTEGER NOT NULL,
          best_lap_ms INTEGER,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS gta_fm_race_times_track_idx ON gta_fm_race_times(track_id, total_ms ASC, created_at ASC);
        INSERT INTO system_config (config_key, config_value)
        VALUES (
          'gameplayConfig',
          '{"winterMode":false,"season":"winter","activeEvent":"","coinSpawnMultiplier":1,"obstacleSpeedMultiplier":1,"announcement":"","safeModeGraphics":false}'::jsonb
        )
        ON CONFLICT (config_key) DO NOTHING;
      `);
    })().catch((error: unknown) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
  return true;
}

export function getPool(): Pool {
  const connectionString = getConnectionString();
  if (!connectionString) {
    throw new Error('Datenbankverbindung fehlt: DATABASE_URL muss gesetzt sein.');
  }
  if (!pool || poolConnectionString !== connectionString) {
    const url = new URL(connectionString);
    pool = new Pool({
      connectionString,
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      ssl: url.hostname.endsWith('.neon.tech') || url.searchParams.get('sslmode') === 'require'
        ? { rejectUnauthorized: false }
        : undefined,
    });
    poolConnectionString = connectionString;
  }
  return pool;
}

export async function queryDatabase<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const result = await getPool().query<T>(text, values);
  return result.rows;
}

export async function withDatabaseTransaction<T>(
  callback: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function checkDatabaseConnection(): Promise<boolean> {
  if (!hasDatabaseUrl()) return false;
  await getPool().query('SELECT 1');
  return true;
}
