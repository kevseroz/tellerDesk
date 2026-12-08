import type { Knex } from 'knex';
import { formatAmount } from '../../shared/money';

export type NewLedgerEntry = {
  transactionId: string;
  accountId: string;
  direction: 'DEBIT' | 'CREDIT'; // DEBIT = money leaves the account, CREDIT = money arrives
  amount: string;
  balanceAfter: string;
};

// One entry as shown in the transaction detail.
export type LedgerEntry = {
  accountId: string;
  direction: 'DEBIT' | 'CREDIT';
  amount: string;
  balanceAfter: string;
  createdAt: Date;
};

type LedgerEntryRow = {
  account_id: string;
  direction: 'DEBIT' | 'CREDIT';
  amount: string;
  balance_after: string;
  created_at: Date;
};

// The ledger is append-only: there is an insert and reads here, no update or delete
// (and the database triggers would reject them anyway).
export class LedgerRepository {
  constructor(private readonly db: Knex) {}

  // Always part of the money-moving DB transaction (trx).
  async insert(trx: Knex.Transaction, entry: NewLedgerEntry): Promise<void> {
    await trx('ledger_entries').insert({
      transaction_id: entry.transactionId,
      account_id: entry.accountId,
      direction: entry.direction,
      amount: entry.amount,
      balance_after: entry.balanceAfter,
    });
  }

  // Uses the ledger_entries_transaction_id_idx index. id order = the order they were written
  // (a transfer: DEBIT first, then CREDIT).
  async findByTransactionId(transactionId: string): Promise<LedgerEntry[]> {
    const rows = await this.db('ledger_entries')
      .where({ transaction_id: transactionId })
      .orderBy('id')
      .select<LedgerEntryRow[]>('account_id', 'direction', 'amount', 'balance_after', 'created_at');

    return rows.map((row) => ({
      accountId: row.account_id,
      direction: row.direction,
      amount: formatAmount(row.amount),
      balanceAfter: formatAmount(row.balance_after),
      createdAt: row.created_at,
    }));
  }
}
