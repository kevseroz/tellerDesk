import type { Knex } from 'knex';
import { formatAmount } from '../../shared/money';
import type { Currency } from '../accounts/account.schemas';

export type TransactionType = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';
export type TransactionStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

export type Transaction = {
  id: string;
  referenceNo: string;
  type: TransactionType;
  status: TransactionStatus;
  amount: string;
  currency: Currency;
  sourceAccountId: string | null;
  targetAccountId: string | null;
  description: string | null;
  failureReason: string | null;
  createdAt: Date;
  completedAt: Date | null;
};

type TransactionRow = {
  id: string;
  reference_no: string;
  type: TransactionType;
  status: TransactionStatus;
  amount: string;
  currency: Currency;
  source_account_id: string | null;
  target_account_id: string | null;
  failure_reason: string | null;
  idempotency_key: string;
  description: string | null;
  created_at: Date;
  completed_at: Date | null;
};

function toTransaction(row: TransactionRow): Transaction {
  return {
    id: row.id,
    referenceNo: row.reference_no,
    type: row.type,
    status: row.status,
    amount: formatAmount(row.amount),
    currency: row.currency,
    sourceAccountId: row.source_account_id,
    targetAccountId: row.target_account_id,
    description: row.description,
    failureReason: row.failure_reason,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

export type NewTransaction = {
  type: TransactionType;
  amount: string;
  currency: Currency;
  sourceAccountId: string | null;
  targetAccountId: string | null;
  description?: string;
  idempotencyKey: string;
};

export class TransactionRepository {
  constructor(private readonly db: Knex) {}

  // Runs on its own (not inside the money-moving DB transaction), so the PENDING row
  // is committed straight away. reference_no and status come from the column defaults.
  // Throws a unique violation if the idempotency key was already used.
  async createPending(input: NewTransaction): Promise<Transaction> {
    const [row] = await this.db<TransactionRow>('transactions')
      .insert({
        type: input.type,
        amount: input.amount,
        currency: input.currency,
        source_account_id: input.sourceAccountId,
        target_account_id: input.targetAccountId,
        description: input.description ?? null,
        idempotency_key: input.idempotencyKey,
      })
      .returning('*');

    return toTransaction(row);
  }

  async findByIdempotencyKey(key: string): Promise<Transaction | undefined> {
    const row = await this.db<TransactionRow>('transactions')
      .where({ idempotency_key: key })
      .first();
    return row && toTransaction(row);
  }

  async findByReferenceNo(referenceNo: string): Promise<Transaction | undefined> {
    const row = await this.db<TransactionRow>('transactions')
      .where({ reference_no: referenceNo })
      .first();
    return row && toTransaction(row);
  }

  // Part of the money-moving DB transaction: SUCCESS is committed together
  // with the balances and ledger entries, or not at all.
  async markSuccess(trx: Knex.Transaction, id: string): Promise<Transaction> {
    const [row] = await trx<TransactionRow>('transactions')
      .where({ id, status: 'PENDING' })
      .update({ status: 'SUCCESS', completed_at: trx.fn.now() })
      .returning('*');

    return toTransaction(row);
  }

  // "WHERE status = 'PENDING'": only an unfinished transaction can fail.
  // In its own DB transaction (trx) with the audit row, after the money one was rolled back.
  async markFailed(trx: Knex.Transaction, id: string, reason: string): Promise<Transaction> {
    const [row] = await trx<TransactionRow>('transactions')
      .where({ id, status: 'PENDING' })
      .update({ status: 'FAILED', failure_reason: reason, completed_at: trx.fn.now() })
      .returning('*');

    return toTransaction(row);
  }
}
