import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    -- Double-entry ledger: what actually happened to each account.
    -- Deposit = 1 CREDIT, withdrawal = 1 DEBIT, transfer = 1 DEBIT + 1 CREDIT.
    CREATE TABLE ledger_entries (
      id              BIGSERIAL PRIMARY KEY,
      transaction_id  UUID NOT NULL REFERENCES transactions (id),
      account_id      UUID NOT NULL REFERENCES accounts (id),
      direction       TEXT NOT NULL,
      amount          NUMERIC(19, 4) NOT NULL,
      balance_after   NUMERIC(19, 4) NOT NULL,
      -- clock_timestamp() = the real time of this insert.
      -- now() would be the time the DB transaction STARTED, which can be earlier
      -- than a row written by another transaction that got the lock first.
      created_at      TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),

      CONSTRAINT ledger_entries_direction_valid CHECK (direction IN ('DEBIT', 'CREDIT')),
      CONSTRAINT ledger_entries_amount_positive CHECK (amount > 0),
      CONSTRAINT ledger_entries_balance_after_not_negative CHECK (balance_after >= 0)
    );

    -- Account history is the most frequent query:
    --   WHERE account_id = <id> ORDER BY created_at DESC, id DESC
    -- The index has the rows already in that order, so Postgres does not need to sort.
    CREATE INDEX ledger_entries_account_history_idx
      ON ledger_entries (account_id, created_at DESC, id DESC);

    -- Find the entries of one transaction (transaction detail page).
    CREATE INDEX ledger_entries_transaction_id_idx ON ledger_entries (transaction_id);
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`DROP TABLE ledger_entries;`);
}
