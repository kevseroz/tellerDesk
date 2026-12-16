import type { Knex } from 'knex';
import type { AuditService } from '../audit/audit.service';
import type { TransactionRepository } from './transaction.repository';
import { moneyAuditDetails } from './transaction.service';

export const RECOVERY_INTERVAL_MS = 60_000; // how often server.ts runs the job
export const RECOVERY_BATCH_SIZE = 100;

// Finishes transactions that got stuck in PENDING. That happens when the server crashes,
// or the database goes away, after the PENDING row was saved but before the money moved
// (step 4 in TransactionService.execute).
//
// Why FAILED is the truth for them: SUCCESS is written in the SAME DB transaction as the
// balances and the ledger. So a row that is still PENDING never had its money moved: that
// DB transaction either never committed, or hasn't yet. For the second case (a request
// that is just slow, waiting for locks), markSuccess finds the row FAILED and rolls its
// own work back, so it can't move the money after being cancelled.
export class PendingRecovery {
  constructor(
    private readonly db: Knex,
    private readonly transactions: TransactionRepository,
    private readonly audit: AuditService,
    private readonly timeoutMinutes: number, // PENDING longer than this = stuck
    private readonly batchSize = RECOVERY_BATCH_SIZE,
  ) {}

  // Returns how many transactions it marked FAILED. Works in batches, each in its own
  // short DB transaction, so a big backlog never holds many locks for long. Stops when a
  // batch comes back smaller than a full one: nothing (unlocked) is left.
  async run(): Promise<number> {
    let total = 0;
    for (;;) {
      const count = await this.db.transaction(async (trx) => {
        const failed = await this.transactions.failStalePending(
          trx,
          this.timeoutMinutes,
          this.batchSize,
        );
        // One audit row per cancelled transaction, in the same DB transaction. No staff
        // user did this, so the actor is empty (null).
        for (const transaction of failed) {
          await this.audit.record(trx, {
            actorId: null,
            action: 'TRANSACTION_TIMED_OUT',
            entityType: 'TRANSACTION',
            entityId: transaction.id,
            details: {
              ...moneyAuditDetails(transaction),
              type: transaction.type,
              timeoutMinutes: this.timeoutMinutes,
            },
          });
        }
        return failed.length;
      });
      total += count;
      if (count < this.batchSize) {
        return total;
      }
    }
  }
}
