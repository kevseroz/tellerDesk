import { config } from '../config';
import { hashPassword } from '../modules/auth/password';
import { createDb } from './knex';

// Demo staff users, so there is someone to log in as on a new database.
//   npm run db:seed   (docker compose runs it for you)
//
// Safe to run again: a user whose email already exists is left exactly as it is
// (its password is NOT reset).
//
// These passwords are public. Never run this against a database with real data.
const DEMO_STAFF = [
  {
    email: 'teller@tellerdesk.test',
    fullName: 'Deniz Kaya',
    role: 'TELLER',
    password: 'teller-demo-pass',
  },
  {
    email: 'admin@tellerdesk.test',
    fullName: 'Selin Arslan',
    role: 'ADMIN',
    password: 'admin-demo-pass',
  },
];

async function main() {
  const db = createDb(config.databaseUrl);

  try {
    for (const user of DEMO_STAFF) {
      const result = await db.raw(
        `INSERT INTO staff_users (email, full_name, role, password_hash)
         VALUES (?, ?, ?, ?)
         ON CONFLICT ((lower(email))) DO NOTHING`,
        [user.email, user.fullName, user.role, await hashPassword(user.password)],
      );
      const created = result.rowCount === 1;
      console.log(`${user.email} (${user.role}): ${created ? 'created' : 'already exists'}`);
    }
  } finally {
    await db.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
