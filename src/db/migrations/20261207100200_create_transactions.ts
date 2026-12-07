import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    -- Gives every transaction a unique, increasing number for its reference_no.
    -- MAXVALUE matches the 8 digits below: when it runs out, Postgres throws an error
    -- instead of silently cutting the number and creating duplicates.
    CREATE SEQUENCE transaction_reference_seq MAXVALUE 99999999;

    CREATE TABLE transactions (
      id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      -- Human-readable id, e.g. TRX-20261207-00000042 (date in UTC)
      reference_no       TEXT NOT NULL DEFAULT
                           'TRX-' || to_char(now() AT TIME ZONE 'UTC', 'YYYYMMDD') || '-' ||
                           lpad(nextval('transaction_reference_seq')::text, 8, '0'),
      type               TEXT NOT NULL,
      status             TEXT NOT NULL DEFAULT 'PENDING',
      amount             NUMERIC(19, 4) NOT NULL,
      currency           CHAR(3) NOT NULL,
      source_account_id  UUID REFERENCES accounts (id),
      target_account_id  UUID REFERENCES accounts (id),
      failure_reason     TEXT,
      idempotency_key    TEXT,
      description        TEXT,
      created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
      completed_at       TIMESTAMPTZ,

      CONSTRAINT transactions_reference_no_unique UNIQUE (reference_no),
      -- Same key sent twice (double click, network retry) can never create a second transaction.
      CONSTRAINT transactions_idempotency_key_unique UNIQUE (idempotency_key),
      CONSTRAINT transactions_type_valid CHECK (type IN ('DEPOSIT', 'WITHDRAWAL', 'TRANSFER')),
      CONSTRAINT transactions_status_valid CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED')),
      CONSTRAINT transactions_amount_positive CHECK (amount > 0),
      -- Each type has exactly the accounts it needs:
      --   DEPOSIT    -> only a target (money comes in)
      --   WITHDRAWAL -> only a source (money goes out)
      --   TRANSFER   -> both, and they must be different
      CONSTRAINT transactions_accounts_match_type CHECK (
        (type = 'DEPOSIT'    AND source_account_id IS NULL     AND target_account_id IS NOT NULL) OR
        (type = 'WITHDRAWAL' AND source_account_id IS NOT NULL AND target_account_id IS NULL) OR
        (type = 'TRANSFER'   AND source_account_id IS NOT NULL AND target_account_id IS NOT NULL
                             AND source_account_id <> target_account_id)
      )
    );

    -- Reports filter by date range (daily / weekly / monthly, status stats).
    CREATE INDEX transactions_created_at_idx ON transactions (created_at);

    -- Partial index: only PENDING rows are in it, so it stays tiny.
    -- Used to find transactions that got stuck (e.g. the server crashed mid-way).
    CREATE INDEX transactions_pending_idx ON transactions (created_at) WHERE status = 'PENDING';
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`
    DROP TABLE transactions;
    DROP SEQUENCE transaction_reference_seq;
  `);
}
