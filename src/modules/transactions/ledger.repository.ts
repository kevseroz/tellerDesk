import type { Knex } from 'knex';

export type NewLedgerEntry = {
  transactionId: string;
  accountId: string;
  direction: 'DEBIT' | 'CREDIT'; // DEBIT = money leaves the account, CREDIT = money arrives
  amount: string;
  balanceAfter: string;
};

// The ledger is append-only: there is only an insert here, no update or delete
// (and the database triggers would reject them anyway).
export class LedgerRepository {
  async insert(trx: Knex.Transaction, entry: NewLedgerEntry): Promise<void> {
    await trx('ledger_entries').insert({
      transaction_id: entry.transactionId,
      account_id: entry.accountId,
      direction: entry.direction,
      amount: entry.amount,
      balance_after: entry.balanceAfter,
    });
  }
}
