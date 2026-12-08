import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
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
import { formatAccountNumber, formatDate, formatMoney, initials } from '../../format';
import { AccountPanel } from '../accounts/account-panel';
import { accountUrl } from '../accounts/account-url';
import { OpenAccountDialog } from '../accounts/open-account-dialog';

export function CustomerDetailPage() {
  const { customerId = '', accountId } = useParams();
  const navigate = useNavigate();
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
    navigate(accountUrl(account)); // show the new account straight away
  }

  // The account named in the URL, or the first one when the URL names none.
  const selected = accountId
    ? accounts.data?.find((account) => account.id === accountId)
    : accounts.data?.[0];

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
      ) : accounts.data.length === 0 ? (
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
      ) : (
        <>
          <AccountTabs
            accounts={accounts.data}
            selectedId={selected?.id}
            canOpen={Boolean(customer.data)}
            onOpenAccount={() => setDialogOpen(true)}
          />
          {selected ? (
            // key: a different account starts with fresh state (errors, typed filters).
            <AccountPanel key={selected.id} account={selected} />
          ) : (
            <div className="flex flex-col items-center gap-1 rounded-2xl bg-panel px-6 py-14 text-center shadow-elev">
              <p className="font-semibold">Account not found</p>
              <p className="max-w-prose text-sm text-pretty text-muted">
                This customer has no account with this link. Pick one of the accounts above.
              </p>
            </div>
          )}
        </>
      )}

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

// Who the customer is, as one quiet line under the name: the accounts are the main thing.
function CustomerHeader({ customer }: { customer: Customer }) {
  const details = [
    customer.email,
    customer.phone,
    `Customer since ${formatDate(customer.createdAt)}`,
  ].filter(Boolean);
  return (
    <section aria-labelledby="customer-name" className="flex items-center gap-4">
      <span
        aria-hidden="true"
        className="grid size-12 shrink-0 place-items-center rounded-full bg-lime-soft font-semibold text-lime-ink"
      >
        {initials(customer.fullName)}
      </span>
      <div className="min-w-0">
        <h1
          id="customer-name"
          className="text-xl font-semibold tracking-tight text-balance break-words"
        >
          {customer.fullName}
        </h1>
        <p className="mt-0.5 text-sm break-words text-muted tabular-nums">{details.join(' · ')}</p>
      </div>
    </section>
  );
}

const SYMBOLS: Record<string, string> = { TRY: '₺', USD: '$', EUR: '€' };

type TabsProps = {
  accounts: Account[];
  selectedId?: string;
  canOpen: boolean;
  onOpenAccount: () => void;
};

// One tab per account, with its balance, and a tile to open another one. The tabs are
// links: the selected account is in the URL, so it survives a reload or the back button.
// A grid, not a wrapping row: every row is filled edge to edge with tiles of the same
// width (as many as fit, at least 15rem each), and "Open account" is simply the last tile.
function AccountTabs({ accounts, selectedId, canOpen, onOpenAccount }: TabsProps) {
  return (
    <nav aria-label="Accounts">
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-2">
        {accounts.map((account) => {
          const selected = account.id === selectedId;
          return (
            <li key={account.id} className="flex">
              <Link
                to={accountUrl(account)}
                aria-current={selected ? 'page' : undefined}
                className={`flex flex-1 items-center gap-3 rounded-2xl px-4 py-3 transition-[background-color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                  selected
                    ? 'bg-lime-soft shadow-[inset_0_0_0_2px_var(--color-forest)]'
                    : 'bg-panel shadow-elev hover:bg-hover'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`grid size-9 shrink-0 place-items-center rounded-full font-semibold text-lime-ink ${
                    selected ? 'bg-white/70' : 'bg-lime-soft'
                  }`}
                >
                  {SYMBOLS[account.currency]}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-xs text-muted tabular-nums">
                    {account.currency} · {formatAccountNumber(account.accountNumber)}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold tabular-nums">
                      {formatMoney(account.balance, account.currency)}
                    </span>
                    {account.status === 'PASSIVE' && <StatusBadge status={account.status} />}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
        <li className="flex">
          <button
            type="button"
            disabled={!canOpen}
            onClick={onOpenAccount}
            className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-dashed border-field px-4 text-sm font-medium text-muted transition-[background-color,color,transform] duration-150 ease-out hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[0.96] disabled:pointer-events-none disabled:text-disabled-ink"
          >
            <PlusIcon />
            Open account
          </button>
        </li>
      </ul>
    </nav>
  );
}

function CustomerHeaderSkeleton() {
  return (
    <div role="status" className="flex items-center gap-4">
      <span className="sr-only">Loading customer…</span>
      <span
        aria-hidden="true"
        className="size-12 shrink-0 animate-pulse rounded-full bg-hover motion-reduce:animate-none"
      />
      <div aria-hidden="true" className="flex flex-1 flex-col gap-2">
        <span className="h-6 w-64 max-w-full animate-pulse rounded bg-hover motion-reduce:animate-none" />
        <span className="h-4 w-80 max-w-full animate-pulse rounded bg-hover motion-reduce:animate-none" />
      </div>
    </div>
  );
}

function AccountsSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-5">
      <span className="sr-only">Loading accounts…</span>
      <div
        aria-hidden="true"
        className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-2"
      >
        {[0, 1].map((index) => (
          <span
            key={index}
            className="h-16 animate-pulse rounded-2xl bg-panel shadow-elev motion-reduce:animate-none"
          />
        ))}
      </div>
      <div
        aria-hidden="true"
        className="h-[345px] animate-pulse rounded-3xl bg-lime-soft motion-reduce:animate-none"
      />
    </div>
  );
}
