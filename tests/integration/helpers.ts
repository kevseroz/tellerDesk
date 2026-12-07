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

// Test files run at the same time against one database, so emails must never clash.
export function uniqueEmail(): string {
  return `${randomUUID()}@test.com`;
}
