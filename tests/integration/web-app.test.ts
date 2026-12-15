import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { config } from '../../src/config';
import { createDb } from '../../src/db/knex';
import { createLogger } from '../../src/shared/logger';
import { sessionCookie } from './helpers';
import { TEST_SESSION_TOKEN } from './test-staff';

const INDEX_HTML = '<!doctype html><title>TellerDesk</title><div id="root"></div>';

let dir: string;
let db: Knex;
let app: ReturnType<typeof createApp>;

// A tiny fake build: the same shape as web/dist.
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'tellerdesk-web-'));
  writeFileSync(path.join(dir, 'index.html'), INDEX_HTML);
  writeFileSync(path.join(dir, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  mkdirSync(path.join(dir, 'assets'));
  writeFileSync(path.join(dir, 'assets', 'index-abc123.js'), 'console.log("app")');

  db = createDb(config.databaseUrl);
  app = createApp({
    cookieSecure: config.cookieSecure,
    logger: createLogger(config.logLevel),
    db,
    webDir: dir,
  });
});

afterAll(async () => {
  await db.destroy();
  rmSync(dir, { recursive: true, force: true });
});

describe('web UI', () => {
  it('serves the app at /', async () => {
    const res = await request(app).get('/');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toBe(INDEX_HTML);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('serves the app for a page address, so reloading a deep link works', async () => {
    const res = await request(app).get('/customers/42/accounts/7');

    expect(res.status).toBe(200);
    expect(res.text).toBe(INDEX_HTML);
  });

  it('serves built files, and lets the browser keep the hashed ones', async () => {
    const script = await request(app).get('/assets/index-abc123.js');
    expect(script.status).toBe(200);
    expect(script.headers['content-type']).toMatch(/javascript/);
    expect(script.headers['cache-control']).toBe('public, max-age=31536000, immutable');

    const icon = await request(app).get('/favicon.svg');
    expect(icon.status).toBe(200);
    expect(icon.headers['content-type']).toMatch(/svg/);
  });

  it('answers a missing file with a 404, not with the page', async () => {
    const res = await request(app).get('/assets/index-gone.js');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('never answers an API route with the page', async () => {
    const unknown = await request(app)
      .get('/api/does-not-exist')
      .set('Cookie', sessionCookie(TEST_SESSION_TOKEN));
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');

    const loggedOut = await request(app).get('/api/customers');
    expect(loggedOut.status).toBe(401);
  });

  it('keeps /health and /docs', async () => {
    expect((await request(app).get('/health')).body).toEqual({ status: 'ok', database: 'up' });
    expect((await request(app).get('/openapi.json')).body.openapi).toMatch(/^3\./);
  });

  it('does not stand in for other methods', async () => {
    const res = await request(app).post('/customers');

    expect(res.status).toBe(404);
  });
});

describe('without WEB_DIR', () => {
  it('is the API only', async () => {
    const apiOnly = createApp({
      cookieSecure: config.cookieSecure,
      logger: createLogger('silent'),
      db,
    });

    const res = await request(apiOnly).get('/');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
