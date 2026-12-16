import type { Knex } from 'knex';
import { hashPassword } from '../../src/modules/auth/password';
import { hashSessionToken } from '../../src/modules/auth/session-token';

// The staff users the integration tests act as, each with a session that global-setup.ts
// creates directly in the database. Tests then send its token as the cookie, without
// logging in through the API in every file. (auth.test.ts tests the real login.)
export const TEST_TELLER = {
  email: 'test-teller@tellerdesk.test',
  fullName: 'Test Teller',
  role: 'TELLER',
  password: 'test-teller-password',
};
export const TEST_SESSION_TOKEN = 'integration-tests-session-token';

// Only an admin may make an account passive and read the audit log.
export const TEST_ADMIN = {
  email: 'test-admin@tellerdesk.test',
  fullName: 'Test Admin',
  role: 'ADMIN',
  password: 'test-admin-password',
};
export const ADMIN_SESSION_TOKEN = 'integration-tests-admin-session-token';

export async function seedTestStaff(db: Knex): Promise<void> {
  await createUserWithSession(db, TEST_TELLER, TEST_SESSION_TOKEN);
  await createUserWithSession(db, TEST_ADMIN, ADMIN_SESSION_TOKEN);
}

async function createUserWithSession(
  db: Knex,
  staff: typeof TEST_TELLER,
  sessionToken: string,
): Promise<void> {
  const [user] = await db('staff_users')
    .insert({
      email: staff.email,
      full_name: staff.fullName,
      role: staff.role,
      password_hash: await hashPassword(staff.password),
    })
    .returning('id');

  await db('staff_sessions').insert({
    token_hash: hashSessionToken(sessionToken),
    user_id: user.id,
    expires_at: db.raw("now() + interval '1 day'"),
  });
}
