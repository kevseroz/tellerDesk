import { useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  useAccountHistory,
  useAccountReport,
  useUpdateAccountStatus,
  type HistoryQuery,
} from '../../api/accounts';
import { useIsAdmin } from '../../api/auth';
import { errorMessage } from '../../api/client';
import type { MoneyAction } from '../../api/transactions';
import type { Account, TransactionType } from '../../api/types';
import { CopyButton } from '../../components/copy-button';
import { ErrorState } from '../../components/error-state';
import {
  AlertIcon,
  ArrowDownLeftIcon,
  ArrowLeftRightIcon,
  ArrowUpRightIcon,
  InfoIcon,
} from '../../components/icons';
import { MintRings } from '../../components/mint-rings';
import { Pagination } from '../../components/pagination';
import { StatusBadge } from '../../components/status-badge';
import { showToast } from '../../components/toaster';
import { Button } from '../../components/ui/button';
import {
  BUSINESS_TIME_ZONE,
  businessToday,
  CURRENCY_NAMES,
  formatAccountNumber,
  formatDate,
  formatMoney,
} from '../../format';
import { HistoryFilterBar } from './history-filter-bar';
import {
  DEFAULT_HISTORY_QUERY,
  hasActiveFilters,
  paramsFromQuery,
  queryFromParams,
  TRANSACTION_TYPES,
} from './history-filters';
import { MoneyDialog } from './money-dialog';
import { MovementsTable } from './movements-table';

const TYPE_LABELS: Record<TransactionType, string> = {
  DEPOSIT: 'Deposits',
  WITHDRAWAL: 'Withdrawals',
  TRANSFER: 'Transfers',
};

// One account on the customer page: its balance card, a banner while it's passive, and
// its movements. `account` comes from the customer's account list.
export function AccountPanel({ account }: { account: Account }) {
  const isAdmin = useIsAdmin();
  return (
    <div className="flex flex-col gap-5">
      <BalanceCard account={account} />
      {account.status === 'PASSIVE' && (
        <p className="flex items-start gap-3 rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn-ink">
          <InfoIcon className="mt-0.5" />
          <span>
            <span className="font-medium">This account is passive.</span> It can't send or receive
            money until it's made active again.{!isAdmin && ' Only an admin can do that.'}
          </span>
        </p>
      )}
      <Movements account={account} />
    </div>
  );
}

// The days of the current month so far, in Istanbul time like the API ("2026-12-01" .. today).
function thisMonth() {
  const now = new Date();
  const today = businessToday(now);
  const name = new Intl.DateTimeFormat('en-GB', {
    month: 'long',
    timeZone: BUSINESS_TIME_ZONE,
  }).format(now);
  return { from: `${today.slice(0, 8)}01`, to: today, name };
}

function BalanceCard({ account }: { account: Account }) {
  const month = thisMonth();
  const report = useAccountReport(account.id, month.from, month.to);
  const updateStatus = useUpdateAccountStatus(account.id);
  const isAdmin = useIsAdmin(); // only an admin may make an account passive or active
  const passive = account.status === 'PASSIVE';
  const [action, setAction] = useState<MoneyAction | null>(null); // the open money form

  function toggleStatus() {
    updateStatus.mutate(passive ? 'ACTIVE' : 'PASSIVE', {
      onSuccess: (updated) =>
        showToast(
          updated.status === 'PASSIVE' ? 'Account is now passive' : 'Account is active again',
        ),
    });
  }

  return (
    <section
      aria-labelledby="account-title"
      className="relative isolate overflow-hidden rounded-3xl bg-lime-soft p-6 sm:p-8"
    >
      {/* On a phone the rings move further into the corner, and the text keeps clear of them. */}
      <MintRings className="-top-56 -right-56 sm:-top-28 sm:-right-28" />
      <div className="flex flex-wrap items-center gap-3 pr-12 sm:pr-0">
        <h2 id="account-title" className="text-lg font-semibold tracking-tight">
          {CURRENCY_NAMES[account.currency]} account
        </h2>
        <StatusBadge status={account.status} />
      </div>
      <p className="mt-0.5 pr-12 text-sm text-lime-ink tabular-nums sm:pr-0">
        Account {formatAccountNumber(account.accountNumber)}{' '}
        <CopyButton
          text={account.accountNumber}
          label="Copy account number"
          copiedMessage={`Account number ${formatAccountNumber(account.accountNumber)} copied`}
        />{' '}
        · Opened {formatDate(account.createdAt)}
      </p>

      <p className="mt-8 text-sm font-medium text-lime-ink">Balance</p>
      <p className="mt-1 text-[clamp(36px,7vw,60px)] leading-[1.05] font-semibold tracking-[-0.03em] break-all tabular-nums">
        {formatMoney(account.balance, account.currency)}
      </p>

      {/* Fixed height: the pills arrive a moment later, and nothing should jump. */}
      <div className="mt-4 flex min-h-8 flex-wrap gap-2 text-sm tabular-nums">
        {report.data && (
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1.5">
              <ArrowDownLeftIcon className="size-3.5 text-green" />+
              {formatMoney(report.data.totalIn, account.currency)}
              <span className="text-muted">in {month.name}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1.5">
              <ArrowUpRightIcon className="size-3.5 text-muted" />−
              {formatMoney(report.data.totalOut, account.currency)}
              <span className="text-muted">out</span>
            </span>
          </>
        )}
      </div>

      {/* Money actions on the left, the status switch (admins only) on the right. A passive
          account can't move money, so its money buttons are off (the banner below says why). */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={passive} onClick={() => setAction('deposit')}>
          <ArrowDownLeftIcon />
          Deposit
        </Button>
        <Button disabled={passive} onClick={() => setAction('withdraw')}>
          <ArrowUpRightIcon />
          Withdraw
        </Button>
        <Button disabled={passive} onClick={() => setAction('transfer')}>
          <ArrowLeftRightIcon />
          Transfer
        </Button>
        {isAdmin && (
          <Button
            variant="ghost"
            className="ml-auto text-lime-ink hover:bg-white/60 hover:text-lime-ink"
            disabled={updateStatus.isPending}
            onClick={toggleStatus}
          >
            {updateStatus.isPending ? 'Saving…' : passive ? 'Make active' : 'Make passive'}
          </Button>
        )}
      </div>
      {updateStatus.isError && (
        <p role="alert" className="mt-2 flex items-start justify-end gap-1.5 text-sm text-danger">
          <AlertIcon className="mt-0.5" />
          {errorMessage(updateStatus.error)}
        </p>
      )}
      <MoneyDialog action={action} account={account} onClose={() => setAction(null)} />
    </section>
  );
}

function Movements({ account }: { account: Account }) {
  const [params, setParams] = useSearchParams();
  const query = queryFromParams(params);
  const history = useAccountHistory(account.id, query);

  // Any filter or sort change starts again at page 1.
  function update(changes: Partial<HistoryQuery>, { replace = false } = {}) {
    setParams(paramsFromQuery({ ...query, page: 1, ...changes }), { replace });
  }

  function sort(field: HistoryQuery['sortBy']) {
    const sameField = query.sortBy === field;
    update({
      sortBy: field,
      // Clicking the sorted column again flips the order; a new column starts newest/largest first.
      sortOrder: sameField && query.sortOrder === 'desc' ? 'asc' : 'desc',
    });
  }

  function clearFilters() {
    update({ ...DEFAULT_HISTORY_QUERY, sortBy: query.sortBy, sortOrder: query.sortOrder });
  }

  const filtered = hasActiveFilters(query);

  return (
    <section aria-labelledby="movements-title" className="rounded-2xl bg-panel shadow-elev">
      <div className="flex flex-wrap items-center gap-3 px-4 pt-4">
        <h2 id="movements-title" className="mr-auto text-base font-semibold tracking-tight">
          Movements
        </h2>
        <div role="group" aria-label="Type" className="flex flex-wrap gap-1.5">
          {(['', ...TRANSACTION_TYPES] as const).map((type) => {
            const active = query.type === type;
            return (
              <button
                key={type || 'all'}
                type="button"
                aria-pressed={active}
                onClick={() => update({ type })}
                className={`h-9 rounded-full px-3.5 text-sm transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                  active ? 'bg-forest text-lime' : 'bg-bg text-muted hover:text-ink'
                }`}
              >
                {type ? TYPE_LABELS[type] : 'All'}
              </button>
            );
          })}
        </div>
      </div>
      <div className="border-b border-line px-4 pt-3 pb-4">
        <HistoryFilterBar
          query={query}
          onApply={(filters) => update(filters, { replace: true })}
          onClear={clearFilters}
          canClear={filtered}
        />
      </div>

      {history.isPending ? (
        <div role="status" className="divide-y divide-line">
          <span className="sr-only">Loading movements…</span>
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} aria-hidden="true" className="flex items-center gap-4 px-4 py-3">
              <span className="h-3.5 w-28 animate-pulse rounded bg-hover motion-reduce:animate-none" />
              <span className="size-8 animate-pulse rounded-full bg-hover motion-reduce:animate-none" />
              <span className="h-3.5 w-56 animate-pulse rounded bg-hover motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      ) : history.isError ? (
        <ErrorState
          title="Couldn't load the movements"
          error={history.error}
          onRetry={() => history.refetch()}
        />
      ) : history.data.data.length === 0 ? (
        <div className="flex flex-col items-center gap-1 px-6 py-16 text-center">
          <p className="font-semibold">
            {history.data.pagination.total > 0
              ? 'This page is empty'
              : filtered
                ? 'No movements match these filters'
                : 'No movements yet'}
          </p>
          <p className="max-w-prose text-sm text-pretty text-muted">
            {history.data.pagination.total > 0
              ? 'There are fewer movements than this page number.'
              : filtered
                ? 'Try a wider date range, another type or a lower minimum amount.'
                : 'Money that comes into or goes out of this account will be listed here.'}
          </p>
          {history.data.pagination.total > 0 ? (
            <Button className="mt-4" onClick={() => update({})}>
              Go to the first page
            </Button>
          ) : (
            filtered && (
              <Button className="mt-4" onClick={clearFilters}>
                Clear filters
              </Button>
            )
          )}
        </div>
      ) : (
        <div
          aria-busy={history.isPlaceholderData}
          className={`transition-opacity duration-150 ${history.isPlaceholderData ? 'opacity-60' : ''}`}
        >
          <MovementsTable
            entries={history.data.data}
            sortBy={query.sortBy}
            sortOrder={query.sortOrder}
            onSort={sort}
          />
          <Pagination
            page={history.data.pagination.page}
            pageSize={history.data.pagination.pageSize}
            total={history.data.pagination.total}
            totalPages={history.data.pagination.totalPages}
            onPageChange={(page) => setParams(paramsFromQuery({ ...query, page }))}
          />
        </div>
      )}
    </section>
  );
}
