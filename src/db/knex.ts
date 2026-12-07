import knex, { type Knex } from 'knex';
import { MigrationSource } from './migration-source';

// Takes the URL as a parameter (instead of reading config) so the tests
// can create a connection to the test database with the same code.
export function createDb(databaseUrl: string): Knex {
  return knex({
    client: 'pg',
    connection: databaseUrl,
    pool: { min: 0, max: 10 },
    migrations: {
      migrationSource: new MigrationSource(),
    },
  });
}
