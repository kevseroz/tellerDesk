import type { TestProject } from 'vitest/node';
import { loadConfig } from '../../src/config/load-config';
import { createDb } from '../../src/db/knex';
import { seedTestStaff } from './test-staff';

// Runs once before all integration tests.
// Rolls back every migration (drops all tables) and runs them again,
// so each test run starts from an empty database with the latest schema.
// Then it adds the staff user the tests act as.
export default async function setup(project: TestProject) {
  // The same env the tests get (the "env" block in vitest.config.mts).
  const { databaseUrl } = loadConfig(project.config.env);

  // Dropping every table must only ever happen to a test database.
  if (!new URL(databaseUrl).pathname.endsWith('_test')) {
    throw new Error(`Refusing to reset "${databaseUrl}": the database name must end with _test`);
  }

  const db = createDb(databaseUrl);
  try {
    await db.migrate.rollback(undefined, true); // true = roll back ALL batches
    await db.migrate.latest();
    await seedTestStaff(db);
  } finally {
    await db.destroy();
  }
}
