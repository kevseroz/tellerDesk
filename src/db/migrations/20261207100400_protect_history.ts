import type { Knex } from 'knex';

// History must never be edited or deleted. A mistake is fixed with a new,
// reversing transaction. These triggers make the DATABASE enforce that rule,
// so it also holds for scripts or other services, not only for our code.
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    -- Used for every change that is never allowed.
    CREATE FUNCTION reject_history_change() RETURNS trigger AS $$
    BEGIN
      RAISE EXCEPTION '% on % is not allowed: history is append-only', TG_OP, TG_TABLE_NAME;
    END;
    $$ LANGUAGE plpgsql;

    -- ledger_entries: insert only. No UPDATE, no DELETE.
    CREATE TRIGGER ledger_entries_no_update_delete
      BEFORE UPDATE OR DELETE ON ledger_entries
      FOR EACH ROW EXECUTE FUNCTION reject_history_change();

    -- TRUNCATE skips row triggers, so it needs its own statement-level trigger.
    CREATE TRIGGER ledger_entries_no_truncate
      BEFORE TRUNCATE ON ledger_entries
      FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();

    -- transactions: never deleted.
    CREATE TRIGGER transactions_no_delete
      BEFORE DELETE ON transactions
      FOR EACH ROW EXECUTE FUNCTION reject_history_change();

    CREATE TRIGGER transactions_no_truncate
      BEFORE TRUNCATE ON transactions
      FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();

    -- transactions CAN be updated, but only to finish them:
    -- a PENDING row may become SUCCESS or FAILED. After that it is frozen.
    -- The business data (what was asked for) can never change.
    CREATE FUNCTION check_transaction_update() RETURNS trigger AS $$
    BEGIN
      IF OLD.status <> 'PENDING' THEN
        RAISE EXCEPTION 'Transaction % is already %, it cannot be changed',
          OLD.reference_no, OLD.status;
      END IF;

      IF (NEW.reference_no, NEW.type, NEW.amount, NEW.currency, NEW.source_account_id,
          NEW.target_account_id, NEW.idempotency_key, NEW.description, NEW.created_at)
         IS DISTINCT FROM
         (OLD.reference_no, OLD.type, OLD.amount, OLD.currency, OLD.source_account_id,
          OLD.target_account_id, OLD.idempotency_key, OLD.description, OLD.created_at)
      THEN
        RAISE EXCEPTION 'Only status, failure_reason and completed_at of a transaction can change';
      END IF;

      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER transactions_check_update
      BEFORE UPDATE ON transactions
      FOR EACH ROW EXECUTE FUNCTION check_transaction_update();
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`
    DROP TRIGGER transactions_check_update ON transactions;
    DROP FUNCTION check_transaction_update();
    DROP TRIGGER transactions_no_truncate ON transactions;
    DROP TRIGGER transactions_no_delete ON transactions;
    DROP TRIGGER ledger_entries_no_truncate ON ledger_entries;
    DROP TRIGGER ledger_entries_no_update_delete ON ledger_entries;
    DROP FUNCTION reject_history_change();
  `);
}
