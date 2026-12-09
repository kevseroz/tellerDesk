import type { Knex } from 'knex';
import {
  BUSINESS_TIME_ZONE,
  type DateRange,
  whereBeforeDay,
  whereInDateRange,
} from '../../shared/date-range';
import { formatAmount } from '../../shared/money';
import type { Currency } from '../accounts/account.schemas';
import type { TransactionType } from '../transactions/transaction.repository';
import type { ReportPeriod } from './report.schemas';

// All the counting and adding happens IN THE DATABASE (GROUP BY, SUM, COUNT).
// Node only gets the few result rows, never the thousands of transactions behind them.
//
// Money is always grouped by currency: adding TRY and USD together would be meaningless.
// COUNT(*) comes back from pg as a string (bigint), SUM as a NUMERIC string.
// "FILTER (WHERE ...)" = count or add only the rows that match, inside one GROUP BY.

export type CurrencySummary = {
  currency: Currency;
  totalIn: string; // deposits: money that came into the bank
  totalOut: string; // withdrawals: money that left the bank
  net: string; // totalIn - totalOut
  transferTotal: string; // transfers only move money between accounts inside the bank
  depositCount: number;
  withdrawalCount: number;
  transferCount: number;
};

export type PeriodRow = {
  period: string; // the first day of the period, e.g. "2026-12-07" (a Monday for weeks)
  currency: Currency;
  transactionCount: number; // every attempt, also FAILED and PENDING
  successCount: number;
  failedCount: number;
  totalIn: string; // amounts: SUCCESS only (money that really moved)
  totalOut: string;
  transferTotal: string;
};

export type StatusCounts = {
  type: TransactionType;
  total: number;
  success: number;
  failed: number;
  pending: number;
};

export type FailureReasonCount = {
  reason: string;
  count: number;
};

export type AccountMovement = {
  type: TransactionType;
  direction: 'DEBIT' | 'CREDIT';
  count: number;
  total: string;
};

// What pg returns for each query (counts and sums are strings, see above).
type SummaryRow = {
  currency: Currency;
  total_in: string;
  total_out: string;
  transfer_total: string;
  deposit_count: string;
  withdrawal_count: string;
  transfer_count: string;
  net: string;
};

type PeriodDbRow = {
  period: string;
  currency: Currency;
  transaction_count: string;
  success_count: string;
  failed_count: string;
  total_in: string;
  total_out: string;
  transfer_total: string;
};

type StatusRow = {
  type: TransactionType;
  total: string;
  success: string;
  failed: string;
  pending: string;
};

type MovementRow = {
  type: TransactionType;
  direction: 'DEBIT' | 'CREDIT';
  count: string;
  total: string;
};

// Small SQL helpers, to keep the queries short. The condition is always written in
// this file (never a value from the request), so putting it into the SQL text is safe.
function sumIf(condition: string, alias: string): string {
  return `COALESCE(SUM(amount) FILTER (WHERE ${condition}), 0) AS ${alias}`;
}

function countIf(condition: string, alias: string): string {
  return `COUNT(*) FILTER (WHERE ${condition}) AS ${alias}`;
}

export class ReportRepository {
  constructor(private readonly db: Knex) {}

  // Uses transactions_created_at_idx when there is a date range.
  async summary(range: DateRange): Promise<CurrencySummary[]> {
    const rows = await this.db('transactions')
      .where({ status: 'SUCCESS' })
      .modify((qb) => whereInDateRange(qb, 'created_at', range))
      .groupBy('currency')
      .orderBy('currency')
      .select<SummaryRow[]>(
        'currency',
        this.db.raw(sumIf(`type = 'DEPOSIT'`, 'total_in')),
        this.db.raw(sumIf(`type = 'WITHDRAWAL'`, 'total_out')),
        this.db.raw(sumIf(`type = 'TRANSFER'`, 'transfer_total')),
        this.db.raw(countIf(`type = 'DEPOSIT'`, 'deposit_count')),
        this.db.raw(countIf(`type = 'WITHDRAWAL'`, 'withdrawal_count')),
        this.db.raw(countIf(`type = 'TRANSFER'`, 'transfer_count')),
        this.db.raw(
          `COALESCE(SUM(CASE type WHEN 'DEPOSIT' THEN amount WHEN 'WITHDRAWAL' THEN -amount END), 0) AS net`,
        ),
      );

    return rows.map((row) => ({
      currency: row.currency,
      totalIn: formatAmount(row.total_in),
      totalOut: formatAmount(row.total_out),
      net: formatAmount(row.net),
      transferTotal: formatAmount(row.transfer_total),
      depositCount: Number(row.deposit_count),
      withdrawalCount: Number(row.withdrawal_count),
      transferCount: Number(row.transfer_count),
    }));
  }

  // One row per period and currency. Periods with no transactions are not in the result.
  async byPeriod(period: ReportPeriod, range: DateRange): Promise<PeriodRow[]> {
    const rows = await this.db('transactions')
      .modify((qb) => whereInDateRange(qb, 'created_at', range))
      .select<PeriodDbRow[]>(
        // date_trunc('week', ...) gives the Monday of the week (ISO weeks).
        // "AT TIME ZONE": the moment as Istanbul's clock showed it, so days, weeks and
        // months are cut in Istanbul time, whatever the database server's time zone is.
        this.db.raw(`to_char(date_trunc(?, created_at AT TIME ZONE ?), 'YYYY-MM-DD') AS period`, [
          period,
          BUSINESS_TIME_ZONE,
        ]),
        'currency',
        this.db.raw('COUNT(*) AS transaction_count'),
        this.db.raw(countIf(`status = 'SUCCESS'`, 'success_count')),
        this.db.raw(countIf(`status = 'FAILED'`, 'failed_count')),
        this.db.raw(sumIf(`status = 'SUCCESS' AND type = 'DEPOSIT'`, 'total_in')),
        this.db.raw(sumIf(`status = 'SUCCESS' AND type = 'WITHDRAWAL'`, 'total_out')),
        this.db.raw(sumIf(`status = 'SUCCESS' AND type = 'TRANSFER'`, 'transfer_total')),
      )
      // "period" here is the name given in the SELECT above.
      .groupBy('period', 'currency')
      .orderBy(['period', 'currency']);

    return rows.map((row) => ({
      period: row.period,
      currency: row.currency,
      transactionCount: Number(row.transaction_count),
      successCount: Number(row.success_count),
      failedCount: Number(row.failed_count),
      totalIn: formatAmount(row.total_in),
      totalOut: formatAmount(row.total_out),
      transferTotal: formatAmount(row.transfer_total),
    }));
  }

  // How many transactions of each type ended in each status.
  async statusCounts(range: DateRange): Promise<StatusCounts[]> {
    const rows = await this.db('transactions')
      .modify((qb) => whereInDateRange(qb, 'created_at', range))
      .groupBy('type')
      .orderBy('type')
      .select<StatusRow[]>(
        'type',
        this.db.raw('COUNT(*) AS total'),
        this.db.raw(countIf(`status = 'SUCCESS'`, 'success')),
        this.db.raw(countIf(`status = 'FAILED'`, 'failed')),
        this.db.raw(countIf(`status = 'PENDING'`, 'pending')),
      );

    return rows.map((row) => ({
      type: row.type,
      total: Number(row.total),
      success: Number(row.success),
      failed: Number(row.failed),
      pending: Number(row.pending),
    }));
  }

  // Why transactions failed, the most common reason first.
  async failureReasons(range: DateRange): Promise<FailureReasonCount[]> {
    const rows = await this.db('transactions')
      .where({ status: 'FAILED' })
      .modify((qb) => whereInDateRange(qb, 'created_at', range))
      .groupBy('failure_reason')
      .orderBy([{ column: 'count', order: 'desc' }, { column: 'failure_reason' }])
      .select<{ failure_reason: string; count: string }[]>(
        'failure_reason',
        this.db.raw('COUNT(*) AS count'),
      );

    return rows.map((row) => ({ reason: row.failure_reason, count: Number(row.count) }));
  }

  // What happened to one account, from the ledger: money in and out, by transaction type.
  async accountMovements(accountId: string, range: DateRange): Promise<AccountMovement[]> {
    const rows = await this.db('ledger_entries as l')
      .join('transactions as t', 't.id', 'l.transaction_id')
      .where('l.account_id', accountId)
      .modify((qb) => whereInDateRange(qb, 'l.created_at', range))
      .groupBy('t.type', 'l.direction')
      .orderBy(['t.type', 'l.direction'])
      .select<MovementRow[]>(
        't.type',
        'l.direction',
        this.db.raw('COUNT(*) AS count'),
        this.db.raw('SUM(l.amount) AS total'),
      );

    return rows.map((row) => ({
      type: row.type,
      direction: row.direction,
      count: Number(row.count),
      total: formatAmount(row.total),
    }));
  }

  // The account's balance just before `day` starts (in the bank's time zone): the
  // balance_after of the last ledger entry written before it ("0.00" if there is none).
  // Without a day: the latest balance.
  // Uses the (account_id, created_at DESC, id DESC) index: it reads one index entry.
  async balanceBefore(accountId: string, day?: string): Promise<string> {
    const row = await this.db('ledger_entries')
      .where({ account_id: accountId })
      .modify((qb) => {
        if (day) {
          whereBeforeDay(qb, 'created_at', day);
        }
      })
      .orderBy([
        { column: 'created_at', order: 'desc' },
        { column: 'id', order: 'desc' },
      ])
      .first('balance_after');

    return formatAmount(row?.balance_after ?? '0');
  }
}
