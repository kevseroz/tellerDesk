import request, { type Response } from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { config } from '../../src/config';
import { LOGIN_ATTEMPTS } from '../../src/modules/auth/login-rate-limit';
import { SESSION_COOKIE } from '../../src/modules/auth/session-cookie';
import { hashSessionToken } from '../../src/modules/auth/session-token';
import { createLogger } from '../../src/shared/logger';
import { createStaffUser, createTestApp, sessionCookie } from './helpers';

const { app, db } = createTestApp();

afterAll(async () => {
  await db.destroy();
});

function login(body: { email: string; password: string }, target = app) {
  return request(target).post('/api/auth/login').send(body);
}

// The session cookie's Set-Cookie line, e.g. "tellerdesk_session=abc; Path=/api; ..."
function setCookieLine(res: Response): string | undefined {
  const lines = res.headers['set-cookie'] as unknown as string[] | undefined;
  return lines?.find((line) => line.startsWith(`${SESSION_COOKIE}=`));
}

function tokenFrom(res: Response): string {
  const line = setCookieLine(res);
  expect(line, 'the response sets the session cookie').toBeDefined();
  return line!.split(';')[0].slice(SESSION_COOKIE.length + 1);
}

function me(token: string) {
  return request(app).get('/api/auth/me').set('Cookie', sessionCookie(token));
}

// A new app, so its login rate limit starts from zero.
function freshApp() {
  return createApp({ cookieSecure: config.cookieSecure, logger: createLogger('silent'), db });
}

describe('POST /api/auth/login', () => {
  it('logs in and sets an httpOnly, Secure, SameSite=Lax session cookie', async () => {
    const user = await createStaffUser(db, { role: 'ADMIN' });

    const res = await login(user);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: user.id,
      email: user.email,
      fullName: 'Test admin',
      role: 'ADMIN',
    });

    const cookie = setCookieLine(res)!;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/api');
    // The cookie ends with the session: 8 hours from now.
    const expires = new Date(/Expires=([^;]+)/.exec(cookie)![1]).getTime();
    expect(Math.abs(expires - (Date.now() + 8 * 60 * 60 * 1000))).toBeLessThan(60_000);
  });

  it('gives a session that opens the API', async () => {
    const user = await createStaffUser(db);
    const token = tokenFrom(await login(user));

    const who = await me(token);
    expect(who.status).toBe(200);
    expect(who.body.email).toBe(user.email);

    const customers = await request(app).get('/api/customers').set('Cookie', sessionCookie(token));
    expect(customers.status).toBe(200);
  });

  it('stores only hashes: an argon2id password hash and a SHA-256 of the token', async () => {
    const user = await createStaffUser(db);
    const token = tokenFrom(await login(user));

    const { password_hash } = await db('staff_users').where({ id: user.id }).first();
    expect(password_hash).toMatch(/^\$argon2id\$/);
    expect(password_hash).not.toContain(user.password);

    const sessions = await db('staff_sessions').where({ user_id: user.id });
    expect(sessions.map((session) => session.token_hash)).toEqual([hashSessionToken(token)]);
  });

  it('ignores case and spaces in the email', async () => {
    const user = await createStaffUser(db);

    const res = await login({ email: `  ${user.email.toUpperCase()} `, password: user.password });

    expect(res.status).toBe(200);
  });

  it('refuses a wrong password, and sets no cookie', async () => {
    const user = await createStaffUser(db);

    const res = await login({ email: user.email, password: 'not-the-password' });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is wrong' },
    });
    expect(setCookieLine(res)).toBeUndefined();
  });

  it('answers an unknown email exactly like a wrong password', async () => {
    const user = await createStaffUser(db);

    const wrongPassword = await login({ email: user.email, password: 'not-the-password' });
    const unknownEmail = await login({ email: 'nobody@test.com', password: 'not-the-password' });

    expect(unknownEmail.status).toBe(wrongPassword.status);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it('refuses a deactivated user, even with the right password', async () => {
    const user = await createStaffUser(db, { isActive: false });

    const res = await login(user);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('USER_INACTIVE');
    expect(setCookieLine(res)).toBeUndefined();
  });

  it('answers 400 when the password is missing', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'a@test.com' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('the end of a session', () => {
  it('logout ends the session on the server: the old cookie stops working', async () => {
    const user = await createStaffUser(db);
    const token = tokenFrom(await login(user));

    const res = await request(app).post('/api/auth/logout').set('Cookie', sessionCookie(token));

    expect(res.status).toBe(204);
    // The browser is told to drop the cookie (an empty value that expired long ago).
    expect(setCookieLine(res)).toMatch(/^tellerdesk_session=;.*Expires=Thu, 01 Jan 1970/);
    // Someone who copied the cookie before the logout can't use it either.
    expect((await me(token)).status).toBe(401);
    expect(await db('staff_sessions').where({ user_id: user.id })).toEqual([]);
  });

  it('logout without a session is fine too', async () => {
    const res = await request(app).post('/api/auth/logout');

    expect(res.status).toBe(204);
  });

  it('an expired session is refused', async () => {
    const user = await createStaffUser(db);
    const token = tokenFrom(await login(user));

    await db('staff_sessions')
      .where({ token_hash: hashSessionToken(token) })
      .update({ expires_at: db.raw("now() - interval '1 second'") });

    const res = await me(token);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('deactivating a user ends their sessions at once', async () => {
    const user = await createStaffUser(db);
    const token = tokenFrom(await login(user));
    expect((await me(token)).status).toBe(200);

    await db('staff_users').where({ id: user.id }).update({ is_active: false });

    expect((await me(token)).status).toBe(401);
  });

  it('GET /api/auth/me without a session is 401', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
  });
});

describe('login rate limit', () => {
  it(`blocks the address after ${LOGIN_ATTEMPTS} failed logins, even with the right password`, async () => {
    const target = freshApp();
    const user = await createStaffUser(db);
    const wrong = { email: user.email, password: 'guess' };

    for (let attempt = 1; attempt <= LOGIN_ATTEMPTS; attempt++) {
      expect((await login(wrong, target)).status).toBe(401);
    }

    const blocked = await login(wrong, target);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);

    // The right password doesn't help now: otherwise guessing could just go on.
    expect((await login(user, target)).status).toBe(429);
  });

  it('does not count successful logins', async () => {
    const target = freshApp();
    const user = await createStaffUser(db);

    for (let attempt = 1; attempt <= LOGIN_ATTEMPTS + 2; attempt++) {
      expect((await login(user, target)).status).toBe(200);
    }
  });
});
