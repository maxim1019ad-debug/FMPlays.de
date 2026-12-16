import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

let cachedSecret: string | null = null;
const SECRET_FILE = path.resolve(
  process.env.VERCEL ? '/tmp/fmplays' : path.resolve(process.cwd(), '.data'),
  '.hmac-secret',
);

export function getServerSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured !== 'REPLACE_WITH_LONG_RANDOM_SECRET') {
    return configured;
  }
  if (cachedSecret) {
    return cachedSecret;
  }
  try {
    if (fs.existsSync(SECRET_FILE)) {
      const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
      if (existing.length >= 32) {
        cachedSecret = existing;
        return cachedSecret;
      }
    }
    fs.mkdirSync(path.dirname(SECRET_FILE), { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_FILE, generated, { encoding: 'utf8', mode: 0o600 });
    cachedSecret = generated;
    return cachedSecret;
  } catch {
    cachedSecret = crypto.randomBytes(32).toString('hex');
    return cachedSecret;
  }
}

export async function initializeServerSecret(): Promise<void> {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured !== 'REPLACE_WITH_LONG_RANDOM_SECRET') {
    cachedSecret = configured;
    return;
  }
  if (process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim()) {
    const { queryDatabase, withDatabaseTransaction } = await import('./db.ts');
    const existing = await queryDatabase<{ config_value: string }>(
      `SELECT config_value #>> '{}' AS config_value
       FROM system_config WHERE config_key = 'sessionSecret'`,
    );
    if (existing[0]?.config_value && existing[0].config_value.length >= 32) {
      cachedSecret = existing[0].config_value;
      return;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    await withDatabaseTransaction(async (client) => {
      await client.query(
        `INSERT INTO system_config (config_key, config_value)
         VALUES ('sessionSecret', to_jsonb($1::text))
         ON CONFLICT (config_key) DO NOTHING`,
        [generated],
      );
    });
    const saved = await queryDatabase<{ config_value: string }>(
      `SELECT config_value #>> '{}' AS config_value
       FROM system_config WHERE config_key = 'sessionSecret'`,
    );
    if (!saved[0]?.config_value) throw new Error('Datenbankgeheimnis konnte nicht initialisiert werden.');
    cachedSecret = saved[0].config_value;
    return;
  }
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET oder eine persistente Datenbank wird in Production benötigt.');
  }
}

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(storedHash, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function signAccountBalance(payload: {
  id: string;
  coins: number;
  fmCoins: number;
  keys: number;
  hoverboards: number;
  rankPoints: number;
  ownedSkinIds: string[];
  ownedBoardIds: string[];
}): string {
  const canonical = JSON.stringify({
    id: payload.id,
    c: payload.coins,
    fm: payload.fmCoins,
    k: payload.keys,
    hb: payload.hoverboards,
    rp: payload.rankPoints,
    sk: [...payload.ownedSkinIds].sort(),
    bd: [...payload.ownedBoardIds].sort(),
  });
  return crypto.createHmac('sha256', getServerSecret()).update(canonical).digest('hex');
}

export function verifyAccountSignature(
  payload: {
    id: string;
    coins: number;
    fmCoins: number;
    keys: number;
    hoverboards: number;
    rankPoints: number;
    ownedSkinIds: string[];
    ownedBoardIds: string[];
  },
  sig: string,
): boolean {
  const expected = signAccountBalance(payload);
  try {
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(sig, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
