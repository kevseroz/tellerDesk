import type { Knex } from 'knex';

// The recovery job (src/modules/transactions/pending-recovery.ts) cancels stuck PENDING
// transactions. That is done by the system, not by a person, so its audit rows have no
// staff user. The CHECK keeps it that way: only the job's action may have no actor, and the
// job's action must not have one.
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    ALTER TABLE audit_log ALTER COLUMN actor_id DROP NOT NULL;

    ALTER TABLE audit_log ADD CONSTRAINT audit_log_actor_matches_action
      CHECK ((actor_id IS NULL) = (action = 'TRANSACTION_TIMED_OUT'));
  `);
}

// NOT NULL is not put back: the job's rows may exist by then, and audit rows are never
// deleted, not even to undo a migration.
export async function down(knex: Knex): Promise<void> {
  await knex.raw(`ALTER TABLE audit_log DROP CONSTRAINT audit_log_actor_matches_action;`);
}
