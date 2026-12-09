import { nextDay } from '../../shared/date-range';
import { Decimal } from '../../shared/money';
import type { AccountService } from '../accounts/account.service';
import type { TransactionType } from '../transactions/transaction.repository';
import type { ReportRepository, StatusCounts } from './report.repository';
import type { PeriodicReportQuery, ReportQuery } from './report.schemas';

const TRANSACTION_TYPES: TransactionType[] = ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER'];

export class ReportService {
  constructor(
    private readonly reports: ReportRepository,
    private readonly accounts: AccountService,
  ) {}

  // Total money in and out of the bank, per currency.
  async summary(query: ReportQuery) {
    return { ...rangeOf(query), data: await this.reports.summary(query) };
  }

  // Daily, weekly or monthly numbers.
  async periodic(query: PeriodicReportQuery) {
    return {
      period: query.period,
      ...rangeOf(query),
      data: await this.reports.byPeriod(query.period, query),
    };
  }

  // Successful and failed transactions, overall and per type.
  async statusStats(query: ReportQuery) {
    const [counts, failureReasons] = await Promise.all([
      this.reports.statusCounts(query),
      this.reports.failureReasons(query),
    ]);

    // Every type is in the answer, also one with no transactions (all zeros).
    const byType = TRANSACTION_TYPES.map((type) => {
      const found = counts.find((c) => c.type === type);
      return withSuccessRate(found ?? { type, total: 0, success: 0, failed: 0, pending: 0 });
    });
    const overall = withSuccessRate({
      total: sum(byType.map((t) => t.total)),
      success: sum(byType.map((t) => t.success)),
      failed: sum(byType.map((t) => t.failed)),
      pending: sum(byType.map((t) => t.pending)),
    });

    return { ...rangeOf(query), overall, byType, failureReasons };
  }

  // One account's movements in a period, like a statement summary:
  //   openingBalance + totalIn - totalOut = closingBalance
  async accountReport(accountId: string, query: ReportQuery) {
    const account = await this.accounts.getById(accountId); // 404 for an unknown account

    const [openingBalance, closingBalance, movements] = await Promise.all([
      // Without "from" the report starts at the very beginning, when the balance was 0.
      query.from ? this.reports.balanceBefore(accountId, query.from) : '0.00',
      // Closing balance: before the day after "to" starts, so "to" is a whole day.
      this.reports.balanceBefore(accountId, query.to ? nextDay(query.to) : undefined),
      this.reports.accountMovements(accountId, query),
    ]);

    const totalOf = (direction: 'CREDIT' | 'DEBIT') =>
      movements
        .filter((m) => m.direction === direction)
        .reduce((total, m) => total.plus(m.total), new Decimal(0))
        .toFixed(2);

    return {
      accountId,
      currency: account.currency,
      ...rangeOf(query),
      openingBalance,
      totalIn: totalOf('CREDIT'),
      totalOut: totalOf('DEBIT'),
      closingBalance,
      movements,
    };
  }
}

function rangeOf(query: ReportQuery) {
  return { from: query.from ?? null, to: query.to ?? null };
}

function sum(numbers: number[]): number {
  return numbers.reduce((total, n) => total + n, 0);
}

// Success rate in percent, with 2 decimals: success / (success + failed).
// PENDING is left out: it has not finished yet. null when nothing has finished.
function withSuccessRate<T extends Omit<StatusCounts, 'type'>>(counts: T) {
  const finished = counts.success + counts.failed;
  const successRate = finished === 0 ? null : Math.round((counts.success / finished) * 10000) / 100;
  return { ...counts, successRate };
}
