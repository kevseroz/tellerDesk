import type { Knex } from 'knex';

// Who did what, when, on which record. One row per action of a staff user, written in
// the same DB transaction as the action: if the action is rolled back, so is its row,
// and an action can't be saved without its row.
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    CREATE TABLE audit_log (
      id           BIGSERIAL PRIMARY KEY,
      -- A staff user is deactivated, never deleted: this reference stops a delete, so the
      -- log can always say who it was.
      actor_id     UUID NOT NULL REFERENCES staff_users (id),
      action       TEXT NOT NULL,   -- e.g. CUSTOMER_CREATED, ACCOUNT_STATUS_CHANGED, TRANSFER
      entity_type  TEXT NOT NULL,   -- CUSTOMER, ACCOUNT or TRANSACTION
      entity_id    UUID NOT NULL,   -- the record the action was on
      -- What the action was, as it was at that moment: e.g. the old and new status, or
      -- the amount and outcome of a transfer. A snapshot, so later changes don't rewrite it.
      details      JSONB NOT NULL DEFAULT '{}',
      -- The real time of the insert, like the ledger (see its migration).
      created_at   TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),

      CONSTRAINT audit_log_entity_type_valid
        CHECK (entity_type IN ('CUSTOMER', 'ACCOUNT', 'TRANSACTION'))
    );

    -- The Activity page: newest first, optionally only one staff user's actions.
    CREATE INDEX audit_log_created_at_idx ON audit_log (created_at DESC, id DESC);
    CREATE INDEX audit_log_actor_idx ON audit_log (actor_id, created_at DESC, id DESC);

    -- Append-only, like the ledger: the same function rejects every change.
    CREATE TRIGGER audit_log_no_update_delete
      BEFORE UPDATE OR DELETE ON audit_log
      FOR EACH ROW EXECUTE FUNCTION reject_history_change();

    CREATE TRIGGER audit_log_no_truncate
      BEFORE TRUNCATE ON audit_log
      FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`DROP TABLE audit_log;`); // its triggers go with it
}
