import type { Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { config } from '../../src/config';
import { createDb } from '../../src/db/knex';
import { createLogger } from '../../src/shared/logger';
import { sessionCookie, uniqueEmail } from './helpers';
import { TEST_SESSION_TOKEN } from './test-staff';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let db: Knex;
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  db = createDb(config.databaseUrl);
  app = createApp({
    cookieSecure: config.cookieSecure,
    logger: createLogger(config.logLevel),
    db,
  });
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
      cookieSecure: config.cookieSecure,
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

describe('login required', () => {
  it('rejects /api requests without a session', async () => {
    const res = await request(app).get('/api/customers');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: {
        code: 'UNAUTHORIZED',
        message: 'You are not logged in, or your session has ended',
      },
    });
  });

  it('rejects a session token that does not exist', async () => {
    const res = await request(app)
      .get('/api/customers')
      .set('Cookie', sessionCookie('made-up-token-0123456789'));

    expect(res.status).toBe(401);
  });

  it('lets a valid session through (to the normal 404 for an unknown route)', async () => {
    const res = await request(app)
      .get('/api/does-not-exist')
      .set('Cookie', sessionCookie(TEST_SESSION_TOKEN));

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('checks the session before reading the body', async () => {
    const res = await request(app)
      .post('/api/customers')
      .set('Content-Type', 'application/json')
      .send('{ broken json');

    // 401, not 400: a stranger never gets as far as body parsing.
    expect(res.status).toBe(401);
  });
});

// CSRF: a page on another site must not be able to make a logged-in browser change data.
describe('requests from other sites', () => {
  const loggedIn = () =>
    request(app).post('/api/customers').set('Cookie', sessionCookie(TEST_SESSION_TOKEN));
  const newCustomer = () => ({ fullName: 'Csrf Test', email: uniqueEmail() });

  it('refuses a change when the browser says another site started it', async () => {
    const res = await loggedIn().set('Sec-Fetch-Site', 'cross-site').send(newCustomer());

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CROSS_ORIGIN_REQUEST');
  });

  it('refuses a change from a sibling subdomain too (same site, but not same origin)', async () => {
    const res = await loggedIn().set('Sec-Fetch-Site', 'same-site').send(newCustomer());

    expect(res.status).toBe(403);
  });

  it('refuses a change whose Origin is another host (older browsers)', async () => {
    const res = await loggedIn().set('Origin', 'https://evil.example').send(newCustomer());

    expect(res.status).toBe(403);
  });

  it('refuses even a login from another site', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ email: 'x@test.com', password: 'x' });

    expect(res.status).toBe(403);
  });

  it('accepts a change from our own pages', async () => {
    const res = await loggedIn().set('Sec-Fetch-Site', 'same-origin').send(newCustomer());

    expect(res.status).toBe(201);
  });

  it('accepts a change whose Origin is this host (older browsers)', async () => {
    const res = await loggedIn()
      .set('Host', 'bank.test')
      .set('Origin', 'http://bank.test')
      .send(newCustomer());

    expect(res.status).toBe(201);
  });

  it('never refuses a GET: reading changes nothing', async () => {
    const res = await request(app)
      .get('/api/customers')
      .set('Cookie', sessionCookie(TEST_SESSION_TOKEN))
      .set('Sec-Fetch-Site', 'cross-site');

    // In a real browser SameSite=Lax keeps the cookie off such a request, and without
    // CORS the other site can't read the answer anyway.
    expect(res.status).toBe(200);
  });
});
