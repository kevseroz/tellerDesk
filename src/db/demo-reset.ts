import { config } from '../config';
import { seedDemoData } from './demo-data';
import { DEMO_STAFF, seedDemoStaff } from './demo-staff';
import { createDb } from './knex';

// Empties the demo database and fills it again:
//   npm run demo:reset            (from the repo)
//   node dist/db/demo-reset.js    (in the Docker image)
//
// 1. Rolls back every migration, which drops every table, and runs them again.
//    History can't be deleted row by row (the triggers stop that, on purpose), so the
//    tables are dropped instead, the same way the integration tests start.
// 2. Adds the demo staff, and the demo customers with 90 days of history.
//
// Everyone is logged out (the sessions are gone too). For a few seconds while it runs,
// the API answers with errors.
//
// It deletes everything, so it refuses to run unless DEMO_MODE=true.
async function main() {
  if (!config.demoMode) {
    throw new Error('Refusing to reset: DEMO_MODE is not true. This deletes every row.');
  }

  const db = createDb(config.databaseUrl);
  try {
    await db.migrate.rollback(undefined, true); // true = roll back ALL batches
    await db.migrate.latest();
    await seedDemoStaff(db);

    const idOf = async (role: 'TELLER' | 'ADMIN') => {
      const email = DEMO_STAFF.find((user) => user.role === role)!.email;
      const { id } = await db('staff_users').where({ email }).first('id');
      return id as string;
    };
    const result = await seedDemoData(db, {
      tellerId: await idOf('TELLER'),
      adminId: await idOf('ADMIN'),
    });
    console.log(
      `Demo data: ${result.customers} customers, ${result.accounts} accounts, ` +
        `${result.transactions} transactions (${result.failed} failed)`,
    );
  } finally {
    await db.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
