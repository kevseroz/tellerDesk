import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { config } from '../../src/config';
import { createDb } from '../../src/db/knex';
import { createLogger } from '../../src/shared/logger';
import { sessionCookie, uniqueEmail } from './helpers';
import { TEST_SESSION_TOKEN } from './test-staff';

// The settings for the public demo: the demo logins, the limit on changes per IP address,
// and the proxy in front of the API.

const db = createDb(config.databaseUrl);

afterAll(async () => {
  await db.destroy();
});

function appWith(options: {
  demoMode?: boolean;
  writeRateLimitPerMinute?: number;
  trustProxy?: number;
}) {
  return createApp({ cookieSecure: false, logger: createLogger('silent'), db, ...options });
}

function newCustomer() {
  return { fullName: 'Rate Limit Test', email: uniqueEmail() };
}

describe('GET /api/demo-logins', () => {
  it('lists the demo users with their passwords on the public demo, without a login', async () => {
    const res = await request(appWith({ demoMode: true })).get('/api/demo-logins');

    expect(res.status).toBe(200);
    expect(res.body.logins).toEqual([
      {
        role: 'TELLER',
        fullName: 'Deniz Kaya',
        email: 'teller@tellerdesk.test',
        password: 'teller-demo-pass',
      },
      {
        role: 'ADMIN',
        fullName: 'Selin Arslan',
        email: 'admin@tellerdesk.test',
        password: 'admin-demo-pass',
      },
    ]);
  });

  it('is an empty list anywhere else, so no password is ever sent', async () => {
    const res = await request(appWith({})).get('/api/demo-logins');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ logins: [] });
  });
});

describe('limit on changes per IP address', () => {
  it('refuses the change after the limit with 429, and reading still works', async () => {
    const api = request.agent(appWith({ writeRateLimitPerMinute: 2 }));
    api.set('Cookie', sessionCookie(TEST_SESSION_TOKEN));

    expect((await api.post('/api/customers').send(newCustomer())).status).toBe(201);
    expect((await api.post('/api/customers').send(newCustomer())).status).toBe(201);
    const refused = await api.post('/api/customers').send(newCustomer());

    expect(refused.status).toBe(429);
    expect(refused.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    expect((await api.get('/api/customers')).status).toBe(200);
  });

  it('counts each visitor on their own behind a trusted proxy', async () => {
    const api = request.agent(appWith({ writeRateLimitPerMinute: 1, trustProxy: 1 }));
    api.set('Cookie', sessionCookie(TEST_SESSION_TOKEN));
    const from = (ip: string) =>
      api.post('/api/customers').set('X-Forwarded-For', ip).send(newCustomer());

    expect((await from('203.0.113.1')).status).toBe(201);
    expect((await from('203.0.113.2')).status).toBe(201); // another visitor
    expect((await from('203.0.113.1')).status).toBe(429);
  });

  it("can't be dodged with a made-up X-Forwarded-For when there is no proxy", async () => {
    const api = request.agent(appWith({ writeRateLimitPerMinute: 1 }));
    api.set('Cookie', sessionCookie(TEST_SESSION_TOKEN));
    const from = (ip: string) =>
      api.post('/api/customers').set('X-Forwarded-For', ip).send(newCustomer());

    expect((await from('203.0.113.1')).status).toBe(201);
    expect((await from('203.0.113.2')).status).toBe(429); // the header is ignored
  });
});

describe('npm run demo:reset', () => {
  it('refuses to run unless DEMO_MODE=true, because it deletes every row', async () => {
    const root = path.join(__dirname, '..', '..');
    const run = promisify(execFile)(
      path.join(root, 'node_modules', '.bin', 'tsx'),
      [path.join(root, 'src', 'db', 'demo-reset.ts')],
      {
        // A database that doesn't exist: if the check were missing, it couldn't reach any.
        env: {
          ...process.env,
          DEMO_MODE: 'false',
          DATABASE_URL: 'postgres://x:x@127.0.0.1:1/none',
        },
      },
    );

    await expect(run).rejects.toMatchObject({
      stderr: expect.stringContaining('Refusing to reset: DEMO_MODE is not true'),
    });
  });
});
