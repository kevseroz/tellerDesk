import { config } from '../config';
import { seedDemoStaff } from './demo-staff';
import { createDb } from './knex';

// Demo staff users, so there is someone to log in as on a new database.
//   npm run db:seed   (docker compose runs it for you)
//
// Safe to run again: existing users are left as they are. The users and their (public)
// passwords are in demo-staff.ts. Never run this against a database with real data.
async function main() {
  const db = createDb(config.databaseUrl);
  try {
    await seedDemoStaff(db);
  } finally {
    await db.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
