import type { Knex } from 'knex';
import { hashPassword } from '../../src/modules/auth/password';
import { hashSessionToken } from '../../src/modules/auth/session-token';

// The staff user the integration tests act as, with a session that global-setup.ts
// creates directly in the database. Tests then send its token as the cookie, without
// logging in through the API in every file. (auth.test.ts tests the real login.)
export const TEST_TELLER = {
  email: 'test-teller@tellerdesk.test',
  fullName: 'Test Teller',
  role: 'TELLER',
  password: 'test-teller-password',
};
export const TEST_SESSION_TOKEN = 'integration-tests-session-token';

export async function seedTestStaff(db: Knex): Promise<void> {
  const [user] = await db('staff_users')
    .insert({
      email: TEST_TELLER.email,
      full_name: TEST_TELLER.fullName,
      role: TEST_TELLER.role,
      password_hash: await hashPassword(TEST_TELLER.password),
    })
    .returning('id');

  await db('staff_sessions').insert({
    token_hash: hashSessionToken(TEST_SESSION_TOKEN),
    user_id: user.id,
    expires_at: db.raw("now() + interval '1 day'"),
  });
}
