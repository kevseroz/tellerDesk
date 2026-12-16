import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import type { Knex } from 'knex';
import request from 'supertest';
import { createApp } from '../../src/app';
import { config } from '../../src/config';
import { createDb } from '../../src/db/knex';
import type { StaffRole } from '../../src/modules/auth/auth.repository';
import { hashPassword } from '../../src/modules/auth/password';
import { SESSION_COOKIE } from '../../src/modules/auth/session-cookie';
import { hashSessionToken } from '../../src/modules/auth/session-token';
import { createLogger } from '../../src/shared/logger';
import { ADMIN_SESSION_TOKEN, TEST_SESSION_TOKEN } from './test-staff';

// The real app, connected to the test database.
// `api` sends the test teller's session cookie with every request, `adminApi` the test
// admin's (see test-staff.ts). Most tests act as the teller: the everyday role.
export function createTestApp() {
  const db = createDb(config.databaseUrl);
  const app = createApp({
    cookieSecure: config.cookieSecure,
    logger: createLogger(config.logLevel),
    db,
  });
  const api = request.agent(app).set('Cookie', sessionCookie(TEST_SESSION_TOKEN));
  const adminApi = request.agent(app).set('Cookie', sessionCookie(ADMIN_SESSION_TOKEN));

  return { app, db, api, adminApi };
}

// The Cookie header a browser would send with this session token.
export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}`;
}

// A new staff user with a unique email. Returns what is needed to log in as them.
export async function createStaffUser(
  db: Knex,
  { role = 'TELLER', isActive = true }: { role?: StaffRole; isActive?: boolean } = {},
) {
  const email = uniqueEmail();
  const password = 'a-test-password-123';
  const [user] = await db('staff_users')
    .insert({
      email,
      full_name: `Test ${role.toLowerCase()}`,
      role,
      is_active: isActive,
      password_hash: await hashPassword(password),
    })
    .returning('id');

  return { id: user.id as string, email, password };
}

// An agent that acts as this staff user, with a new session made straight in the database.
export async function actAs(app: Express, db: Knex, userId: string) {
  const token = randomUUID();
  await db('staff_sessions').insert({
    token_hash: hashSessionToken(token),
    user_id: userId,
    expires_at: db.raw("now() + interval '1 hour'"),
  });
  return request.agent(app).set('Cookie', sessionCookie(token));
}

type Api = ReturnType<typeof createTestApp>['api'];

// Test files run at the same time against one database, so emails must never clash.
export function uniqueEmail(): string {
  return `${randomUUID()}@test.com`;
}

// A new customer with one new account.
export async function openAccount(api: Api, currency = 'TRY'): Promise<{ id: string }> {
  const customer = await api
    .post('/api/customers')
    .send({ fullName: 'Test Customer', email: uniqueEmail() });
  const account = await api.post(`/api/customers/${customer.body.id}/accounts`).send({ currency });
  return account.body;
}

// POST /api/transactions/<action> with a new Idempotency-Key (or the given one).
export function postTransaction(
  api: Api,
  action: 'deposit' | 'withdraw' | 'transfer',
  body: Record<string, unknown>,
  idempotencyKey: string = randomUUID(),
) {
  return api.post(`/api/transactions/${action}`).set('Idempotency-Key', idempotencyKey).send(body);
}
