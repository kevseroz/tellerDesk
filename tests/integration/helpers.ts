import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../../src/app';
import { config } from '../../src/config';
import { createDb } from '../../src/db/knex';
import { createLogger } from '../../src/shared/logger';

// The real app, connected to the test database.
// `api` sends the API key with every request.
export function createTestApp() {
  const db = createDb(config.databaseUrl);
  const app = createApp({ apiKey: config.apiKey, logger: createLogger(config.logLevel), db });
  const api = request.agent(app).set('X-API-Key', config.apiKey);

  return { app, db, api };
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
