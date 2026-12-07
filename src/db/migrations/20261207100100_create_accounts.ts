import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    CREATE TABLE accounts (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      customer_id     UUID NOT NULL REFERENCES customers (id),
      account_number  TEXT NOT NULL,
      currency        CHAR(3) NOT NULL,
      balance         NUMERIC(19, 4) NOT NULL DEFAULT 0,
      status          TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

      CONSTRAINT accounts_account_number_unique UNIQUE (account_number),
      CONSTRAINT accounts_currency_format CHECK (currency ~ '^[A-Z]{3}$'),
      CONSTRAINT accounts_status_valid CHECK (status IN ('ACTIVE', 'PASSIVE')),
      -- Last line of defence: even with a bug in the code, a balance can never go below zero.
      CONSTRAINT accounts_balance_not_negative CHECK (balance >= 0)
    );

    -- Postgres does not index foreign keys automatically.
    -- Needed for "list the accounts of a customer".
    CREATE INDEX accounts_customer_id_idx ON accounts (customer_id);
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`DROP TABLE accounts;`);
}
