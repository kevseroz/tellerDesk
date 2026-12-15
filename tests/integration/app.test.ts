import type { Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { config } from '../../src/config';
import { createDb } from '../../src/db/knex';
import { createLogger } from '../../src/shared/logger';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let db: Knex;
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  db = createDb(config.databaseUrl);
  app = createApp({ apiKey: config.apiKey, logger: createLogger(config.logLevel), db });
});

afterAll(async () => {
  await db.destroy();
});

describe('GET /health', () => {
  it('is public and reports the database as up', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('returns 503 when the database is not reachable', async () => {
    const brokenDb = createDb('postgres://tellerdesk:tellerdesk@localhost:1/nothing');
    const brokenApp = createApp({
      apiKey: config.apiKey,
      logger: createLogger('silent'),
      db: brokenDb,
    });

    const res = await request(brokenApp).get('/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'error', database: 'down' });
    await brokenDb.destroy();
  });
});

describe('request id', () => {
  it('adds a new X-Request-Id to every response', async () => {
    const res = await request(app).get('/health');

    expect(res.headers['x-request-id']).toMatch(UUID);
  });

  it('keeps a valid X-Request-Id sent by the client', async () => {
    const res = await request(app).get('/health').set('X-Request-Id', 'gateway-abc-123');

    expect(res.headers['x-request-id']).toBe('gateway-abc-123');
  });

  it('replaces an X-Request-Id with unsafe characters', async () => {
    const res = await request(app).get('/health').set('X-Request-Id', 'fake "log" line');

    expect(res.headers['x-request-id']).toMatch(UUID);
  });
});

describe('API key', () => {
  it('rejects /api requests without a key', async () => {
    const res = await request(app).get('/api/customers');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: { code: 'UNAUTHORIZED', message: 'Missing or invalid API key' },
    });
  });

  it('rejects a wrong key', async () => {
    const res = await request(app).get('/api/customers').set('X-API-Key', 'wrong-key-0123456789');

    expect(res.status).toBe(401);
  });

  it('lets a correct key through (to the normal 404 for an unknown route)', async () => {
    const res = await request(app).get('/api/does-not-exist').set('X-API-Key', config.apiKey);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('checks the key before reading the body', async () => {
    const res = await request(app)
      .post('/api/customers')
      .set('Content-Type', 'application/json')
      .send('{ broken json');

    // 401, not 400: an unknown client never gets as far as body parsing.
    expect(res.status).toBe(401);
  });
});
