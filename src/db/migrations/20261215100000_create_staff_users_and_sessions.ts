import type { Knex } from 'knex';

// Bank staff who log in to the back office, and their login sessions.
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    CREATE TABLE staff_users (
      id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email          TEXT NOT NULL,
      full_name      TEXT NOT NULL,
      -- argon2id hash in PHC format ($argon2id$v=19$m=...). Never the password itself.
      password_hash  TEXT NOT NULL,
      role           TEXT NOT NULL,
      -- A user who leaves is deactivated, not deleted: their name stays on what they did.
      is_active      BOOLEAN NOT NULL DEFAULT true,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),

      CONSTRAINT staff_users_role_valid CHECK (role IN ('TELLER', 'ADMIN')),
      CONSTRAINT staff_users_full_name_not_blank CHECK (length(trim(full_name)) > 0)
    );

    CREATE UNIQUE INDEX staff_users_email_unique ON staff_users (lower(email));

    -- One row per logged-in browser. The browser holds a random token in a cookie;
    -- only its SHA-256 hash is stored, so someone who reads this table (a leaked backup)
    -- still can't use the sessions in it.
    CREATE TABLE staff_sessions (
      token_hash  TEXT PRIMARY KEY,
      user_id     UUID NOT NULL REFERENCES staff_users (id) ON DELETE CASCADE,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at  TIMESTAMPTZ NOT NULL
    );

    -- For deleting a user's old sessions when they log in again.
    CREATE INDEX staff_sessions_user_id_idx ON staff_sessions (user_id);
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`
    DROP TABLE staff_sessions;
    DROP TABLE staff_users;
  `);
}
