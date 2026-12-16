import assert from 'node:assert/strict';
import test from 'node:test';
import type { ServerResponse } from 'node:http';
import {
  ApiHttpError,
  handleAdminVerify,
  handleLogin,
  runApiHandler,
  type VercelApiRequest,
} from './vercelApi.ts';

function createResponse(): ServerResponse & { body: string } {
  const headers = new Map<string, string>();
  const response = {
    statusCode: 0,
    body: '',
    setHeader(name: string, value: string) {
      headers.set(name, value);
      return this;
    },
    end(body = '') {
      this.body = body;
      return this;
    },
  };
  return response as unknown as ServerResponse & { body: string };
}

test('serverless API responses preserve HTTP status, server message and code', async () => {
  const req = { method: 'POST', url: '/api/auth/login' } as VercelApiRequest;
  const res = createResponse();

  await runApiHandler(req, res, async () => {
    throw new ApiHttpError(401, 'LOGIN_REJECTED', 'Ungültiger Benutzername oder falsches Passwort.');
  });

  assert.equal(res.statusCode, 401);
  assert.deepEqual(JSON.parse(res.body), {
    error: 'Ungültiger Benutzername oder falsches Passwort.',
    code: 'LOGIN_REJECTED',
  });
});

test('admin verification reports missing ADMIN_SETUP_CODE separately', async () => {
  const previousCode = process.env.ADMIN_SETUP_CODE;
  const req = {
    method: 'POST',
    url: '/api/admin/verify',
    headers: {},
    body: { setupCode: 'provided-code' },
  } as VercelApiRequest;
  const res = createResponse();
  delete process.env.ADMIN_SETUP_CODE;
  try {
    await handleAdminVerify(req, res);
    assert.equal(res.statusCode, 503);
    assert.deepEqual(JSON.parse(res.body), {
      error: 'Admin-Verifizierung ist nicht konfiguriert: ADMIN_SETUP_CODE fehlt in der Vercel-Umgebung.',
      code: 'ADMIN_SETUP_CODE_MISSING',
    });
  } finally {
    if (previousCode === undefined) delete process.env.ADMIN_SETUP_CODE;
    else process.env.ADMIN_SETUP_CODE = previousCode;
  }
});

test('login reports missing DATABASE_URL and does not depend on admin setup configuration', async () => {
  const previousVercel = process.env.VERCEL;
  const previousDatabaseUrl = process.env.DATABASE_URL;
  const previousCode = process.env.ADMIN_SETUP_CODE;
  const req = {
    method: 'POST',
    url: '/api/auth/login',
    headers: {},
    body: { username: 'admin', password: 'password' },
  } as VercelApiRequest;
  const res = createResponse();
  process.env.VERCEL = '1';
  delete process.env.DATABASE_URL;
  delete process.env.ADMIN_SETUP_CODE;
  try {
    await handleLogin(req, res);
    assert.equal(res.statusCode, 503);
    assert.deepEqual(JSON.parse(res.body), {
      error: 'Datenbankverbindung fehlt: DATABASE_URL muss in der Vercel-Umgebung gesetzt sein.',
      code: 'DATABASE_URL_MISSING',
    });
  } finally {
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
    if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousDatabaseUrl;
    if (previousCode === undefined) delete process.env.ADMIN_SETUP_CODE;
    else process.env.ADMIN_SETUP_CODE = previousCode;
  }
});

test('serverless API responses expose database error codes while redacting the connection URL', async () => {
  const previousUrl = process.env.DATABASE_URL;
  const databaseUrl = 'postgresql://db.example.invalid/neon?mode=test';
  process.env.DATABASE_URL = databaseUrl;
  try {
    const req = { method: 'POST', url: '/api/auth/login' } as VercelApiRequest;
    const res = createResponse();
    const databaseError = Object.assign(
      new Error(`connection failed for ${databaseUrl}`),
      { code: '28P01' },
    );

    await runApiHandler(req, res, async () => {
      throw databaseError;
    });

    assert.equal(res.statusCode, 500);
    assert.deepEqual(JSON.parse(res.body), {
      error: 'connection failed for [DATABASE_URL]',
      code: '28P01',
    });
  } finally {
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  }
});
