import assert from 'node:assert/strict';
import test from 'node:test';
import type { ServerResponse } from 'node:http';
import {
  ApiHttpError,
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
