import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useCustomerAccounts } from '../../api/accounts';
import { isNotFoundError } from '../../api/client';
import { useCustomer } from '../../api/customers';
import type { Account, Customer } from '../../api/types';
import { ErrorState } from '../../components/error-state';
import { PlusIcon, WalletIcon } from '../../components/icons';
import { NotFoundState } from '../../components/not-found-state';
import { StatusBadge } from '../../components/status-badge';
import { showToast } from '../../components/toaster';
import { Button } from '../../components/ui/button';
import {
  CURRENCY_NAMES,
  formatAccountNumber,
  formatDate,
  formatMoney,
  initials,
} from '../../format';
import { OpenAccountDialog } from '../accounts/open-account-dialog';

export function CustomerDetailPage() {
  const { customerId = '' } = useParams();
  const customer = useCustomer(customerId);
  const accounts = useCustomerAccounts(customerId);
  const [dialogOpen, setDialogOpen] = useState(false);

  if (customer.isError && isNotFoundError(customer.error)) {
    return (
      <NotFoundState
        title="Customer not found"
        text="This customer doesn't exist. The link may be wrong or incomplete."
      />
    );
  }

  function handleOpened(account: Account) {
    showToast(`${account.currency} account ${formatAccountNumber(account.accountNumber)} opened`);
  }

  const hasAccounts = Boolean(accounts.data?.length);

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="flex min-w-0 gap-2 text-sm text-muted">
        <Link to="/customers" className="transition-colors duration-150 hover:text-ink">
          Customers
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="truncate text-ink">
          {customer.data?.fullName ?? '…'}
        </span>
      </nav>

      {customer.isPending ? (
        <CustomerHeaderSkeleton />
      ) : customer.isError ? (
        <div className="rounded-2xl bg-panel shadow-elev">
          <ErrorState
            title="Couldn't load this customer"
            error={customer.error}
            onRetry={() => customer.refetch()}
          />
        </div>
      ) : (
        <CustomerHeader customer={customer.data} />
      )}

      <section aria-labelledby="accounts-title" className="flex flex-col gap-4">
        {/* min-h: same height with or without the button, so nothing jumps. */}
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
          <h2 id="accounts-title" className="text-base font-semibold tracking-tight">
            Accounts
            {hasAccounts && (
              <span className="ml-2 font-normal text-muted tabular-nums">
                {accounts.data?.length}
              </span>
            )}
          </h2>
          {/* Only one main action on screen: with no accounts, the empty state has it. */}
          {hasAccounts && customer.data && (
            <Button variant="primary" onClick={() => setDialogOpen(true)}>
              <PlusIcon />
              Open account
            </Button>
          )}
        </div>

        {accounts.isPending ? (
          <AccountsSkeleton />
        ) : accounts.isError ? (
          <div className="rounded-2xl bg-panel shadow-elev">
            <ErrorState
              title="Couldn't load the accounts"
              error={accounts.error}
              onRetry={() => accounts.refetch()}
            />
          </div>
        ) : hasAccounts ? (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {accounts.data.map((account) => (
              <AccountCard key={account.id} account={account} />
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-1 rounded-2xl bg-panel px-6 py-14 text-center shadow-elev">
            <span className="mb-3 grid size-12 place-items-center rounded-full bg-lime-soft text-lime-ink">
              <WalletIcon className="size-5" />
            </span>
            <p className="font-semibold">No accounts yet</p>
            <p className="max-w-prose text-sm text-pretty text-muted">
              Open an account in lira, dollars or euros. Then money can be deposited and sent.
            </p>
            <Button
              variant="primary"
              className="mt-4"
              disabled={!customer.data}
              onClick={() => setDialogOpen(true)}
            >
              <PlusIcon />
              Open account
            </Button>
          </div>
        )}
      </section>

      {customer.data && (
        <OpenAccountDialog
          customerId={customerId}
          customerName={customer.data.fullName}
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          onOpened={handleOpened}
        />
      )}
    </div>
  );
}

function CustomerHeader({ customer }: { customer: Customer }) {
  return (
    <section
      aria-labelledby="customer-name"
      className="flex flex-col gap-5 rounded-2xl bg-panel p-6 shadow-elev sm:flex-row sm:items-center"
    >
      <span
        aria-hidden="true"
        className="grid size-14 shrink-0 place-items-center rounded-full bg-lime-soft text-lg font-semibold text-lime-ink"
      >
        {initials(customer.fullName)}
      </span>
      <div className="min-w-0 flex-1">
        <h1
          id="customer-name"
          className="text-xl font-semibold tracking-tight text-balance break-words"
        >
          {customer.fullName}
        </h1>
        <dl className="mt-3 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-[auto_auto_auto] sm:justify-start">
          <div className="min-w-0">
            <dt className="text-xs text-muted">Email</dt>
            <dd className="truncate" title={customer.email}>
              {customer.email}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Phone</dt>
            <dd className="tabular-nums">
              {customer.phone ?? <span className="text-muted">—</span>}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Customer since</dt>
            <dd className="tabular-nums">{formatDate(customer.createdAt)}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

const SYMBOLS: Record<string, string> = { TRY: '₺', USD: '$', EUR: '€' };

function AccountCard({ account }: { account: Account }) {
  const passive = account.status === 'PASSIVE';
  return (
    // The link's ::after covers the card, so the whole card opens the account.
    <li className="relative flex flex-col rounded-2xl bg-panel p-5 shadow-elev transition-colors duration-150 hover:bg-hover">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2.5 text-sm font-medium">
          <span
            aria-hidden="true"
            className="grid size-8 place-items-center rounded-full bg-lime-soft font-semibold text-lime-ink"
          >
            {SYMBOLS[account.currency]}
          </span>
          {CURRENCY_NAMES[account.currency]}
        </span>
        <StatusBadge status={account.status} />
      </div>
      <p
        className={`mt-6 text-2xl font-semibold tracking-tight tabular-nums ${passive ? 'text-muted' : ''}`}
      >
        {formatMoney(account.balance, account.currency)}
      </p>
      <Link
        to={`/accounts/${account.id}`}
        className="mt-1 text-sm text-muted tabular-nums outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus"
      >
        Account {formatAccountNumber(account.accountNumber)}
      </Link>
    </li>
  );
}

function CustomerHeaderSkeleton() {
  return (
    <div role="status" className="flex items-center gap-5 rounded-2xl bg-panel p-6 shadow-elev">
      <span className="sr-only">Loading customer…</span>
      <span
        aria-hidden="true"
        className="size-14 shrink-0 animate-pulse rounded-full bg-hover motion-reduce:animate-none"
      />
      <div aria-hidden="true" className="flex flex-1 flex-col gap-3">
        <span className="h-6 w-64 max-w-full animate-pulse rounded bg-hover motion-reduce:animate-none" />
        <span className="h-9 w-96 max-w-full animate-pulse rounded bg-hover motion-reduce:animate-none" />
      </div>
    </div>
  );
}

function AccountsSkeleton() {
  return (
    <div role="status" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <span className="sr-only">Loading accounts…</span>
      {[0, 1].map((index) => (
        <div
          key={index}
          aria-hidden="true"
          className="h-[146px] animate-pulse rounded-2xl bg-panel shadow-elev motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}
