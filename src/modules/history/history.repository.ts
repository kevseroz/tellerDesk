import type { Knex } from 'knex';
import type { Currency } from '../accounts/account.schemas';
import type { TransactionType } from '../transactions/transaction.repository';
import { formatAmount } from '../../shared/money';
import type { Page } from '../../shared/pagination';
import type { AccountHistoryQuery } from './history.schemas';

// One line of an account's history, like a line on a bank statement:
// what happened to THIS account (DEBIT = money out, CREDIT = money in),
// and the balance right after it.
export type HistoryEntry = {
  id: string;
  referenceNo: string;
  type: TransactionType;
  direction: 'DEBIT' | 'CREDIT';
  amount: string;
  balanceAfter: string;
  currency: Currency;
  description: string | null;
  counterpartyAccountId: string | null; // the other account of a transfer
  createdAt: Date;
};

type HistoryRow = {
  id: string; // BIGSERIAL: pg returns a bigint as a string
  reference_no: string;
  type: TransactionType;
  direction: 'DEBIT' | 'CREDIT';
  amount: string;
  balance_after: string;
  currency: Currency;
  description: string | null;
  source_account_id: string | null;
  target_account_id: string | null;
  created_at: Date;
};

function toHistoryEntry(row: HistoryRow): HistoryEntry {
  return {
    id: row.id,
    referenceNo: row.reference_no,
    type: row.type,
    direction: row.direction,
    amount: formatAmount(row.amount),
    balanceAfter: formatAmount(row.balance_after),
    currency: row.currency,
    description: row.description,
    // Money went OUT -> the other side is the target; money came IN -> the source.
    // A deposit or a withdrawal has no other side: null.
    counterpartyAccountId:
      row.direction === 'DEBIT' ? row.target_account_id : row.source_account_id,
    createdAt: row.created_at,
  };
}

// The sort names the client may use, and the column each one means (the whitelist).
const SORT_COLUMNS = {
  createdAt: 'l.created_at',
  amount: 'l.amount',
} as const;

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export class HistoryRepository {
  constructor(private readonly db: Knex) {}

  // The history is read from the LEDGER: one row per change to this account.
  // Only money that really moved is here (a FAILED attempt has no ledger entry).
  // Uses the ledger_entries_account_history_idx index (account_id, created_at, id).
  async findByAccount(accountId: string, query: AccountHistoryQuery): Promise<Page<HistoryEntry>> {
    // Every value below is sent as a parameter ($1, $2, ...), never glued into the SQL text,
    // so a filter value can't change the query (no SQL injection).
    //
    // The filters only use the ledger table. The count needs nothing else, so it does
    // not join transactions (EXPLAIN showed that join made the count read the whole
    // transactions table). Only the page of rows joins it, for 20 rows at most.
    const filtered = this.db('ledger_entries as l')
      .where('l.account_id', accountId)
      .modify((qb) => {
        if (query.from) {
          qb.where('l.created_at', '>=', startOfDay(query.from));
        }
        if (query.to) {
          // "to" includes the whole day: everything before the start of the NEXT day.
          qb.where('l.created_at', '<', new Date(startOfDay(query.to).getTime() + ONE_DAY_MS));
        }
        if (query.type) {
          // "entries whose transaction has this type"
          qb.whereIn(
            'l.transaction_id',
            this.db('transactions').select('id').where({ type: query.type }),
          );
        }
        if (query.minAmount) {
          qb.where('l.amount', '>=', query.minAmount);
        }
        if (query.maxAmount) {
          qb.where('l.amount', '<=', query.maxAmount);
        }
      });

    const [rows, counted] = await Promise.all([
      filtered
        .clone()
        .join('transactions as t', 't.id', 'l.transaction_id')
        .select<HistoryRow[]>(
          'l.id',
          't.reference_no',
          't.type',
          'l.direction',
          'l.amount',
          'l.balance_after',
          't.currency',
          't.description',
          't.source_account_id',
          't.target_account_id',
          'l.created_at',
        )
        .orderBy([
          { column: SORT_COLUMNS[query.sortBy], order: query.sortOrder },
          { column: 'l.id', order: query.sortOrder }, // tie-breaker: same order on every page
        ])
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      filtered.clone().count({ total: '*' }).first(),
    ]);

    return { items: rows.map(toHistoryEntry), total: Number(counted?.total ?? 0) };
  }
}

// "2026-12-07" -> 2026-12-07T00:00:00Z (all dates in this API are UTC).
function startOfDay(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}
