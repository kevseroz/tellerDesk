import type { Knex } from 'knex';
import type { StaffRole } from '../modules/auth/auth.repository';
import { hashPassword } from '../modules/auth/password';

// The demo staff users. The seed adds them (src/db/seed.ts), and on the public demo
// (DEMO_MODE=true) the login page shows their email and password.
//
// These passwords are public. Never use them on a database with real data.
export const DEMO_STAFF: {
  email: string;
  fullName: string;
  role: StaffRole;
  password: string;
}[] = [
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

// Adds the demo staff users. Safe to run again: a user whose email already exists is left
// exactly as it is (its password is NOT reset).
export async function seedDemoStaff(db: Knex): Promise<void> {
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
}
