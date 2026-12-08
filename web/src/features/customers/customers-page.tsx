import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useCustomers } from '../../api/customers';
import type { Customer } from '../../api/types';
import { ErrorState } from '../../components/error-state';
import { PlusIcon, SearchIcon, UsersIcon } from '../../components/icons';
import { Pagination } from '../../components/pagination';
import { showToast } from '../../components/toaster';
import { Button } from '../../components/ui/button';
import { formatDate, initials } from '../../format';
import { NewCustomerDialog } from './new-customer-dialog';

const SEARCH_DELAY_MS = 300;

// The URL holds the page and the search (?search=ay&page=2), so the back button,
// a refresh or a shared link show the same list.
function listParams(page: number, search: string) {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (page > 1) params.set('page', String(page));
  return params;
}

export function CustomersPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const search = params.get('search') ?? '';

  const [dialogOpen, setDialogOpen] = useState(false);
  const { data, isPending, isError, error, refetch, isPlaceholderData } = useCustomers({
    page,
    search,
  });

  // What is typed in the search box. It reaches the URL (and the API) only after typing
  // has paused for 300 ms: typing "ayşe" sends one request, not four.
  const [searchText, setSearchText] = useState(search);
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(searchTimer.current), []); // stop the timer on leaving

  // The URL can also change without typing (back button). Then the box follows the URL.
  // (React's way to update state from a changed value: during render, not in an effect.)
  const [shownSearch, setShownSearch] = useState(search);
  if (search !== shownSearch) {
    setShownSearch(search);
    if (search !== searchText.trim()) setSearchText(search);
  }

  function handleSearchChange(text: string) {
    setSearchText(text);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(
      () => setParams(listParams(1, text.trim()), { replace: true }), // new search = page 1
      SEARCH_DELAY_MS,
    );
  }

  function goToPage(nextPage: number) {
    setParams(listParams(nextPage, search));
    window.scrollTo({ top: 0 });
  }

  function clearSearch() {
    clearTimeout(searchTimer.current);
    setSearchText('');
    setParams(listParams(1, ''));
  }

  function handleCreated(customer: Customer) {
    showToast(`${customer.fullName} was added`);
    clearSearch(); // the list is newest first: the new customer is at the top of page 1
  }

  const total = data?.pagination.total ?? 0;

  return (
    <section aria-labelledby="customers-title" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 id="customers-title" className="text-xl font-semibold tracking-tight">
            Customers
          </h1>
          {/* Same height while loading, so nothing jumps when the number arrives. */}
          <p className="mt-1 min-h-5 text-sm text-muted tabular-nums">
            {data &&
              (search ? `${total} found` : `${total} ${total === 1 ? 'customer' : 'customers'}`)}
          </p>
        </div>
        <Button variant="primary" onClick={() => setDialogOpen(true)}>
          <PlusIcon />
          New customer
        </Button>
      </div>

      <div className="rounded-2xl bg-panel shadow-elev">
        <div className="border-b border-line p-4">
          <label htmlFor="customer-search" className="sr-only">
            Search customers
          </label>
          <div className="relative max-w-sm">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
            <input
              id="customer-search"
              type="search"
              placeholder="Search by name or email"
              autoComplete="off"
              spellCheck={false}
              value={searchText}
              onChange={(event) => handleSearchChange(event.target.value)}
              className="h-10 w-full rounded-full border border-field bg-panel pr-4 pl-10 text-base placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus sm:text-sm"
            />
          </div>
        </div>

        {isPending ? (
          <CustomersSkeleton />
        ) : isError ? (
          <ErrorState title="Couldn't load customers" error={error} onRetry={() => refetch()} />
        ) : data.data.length === 0 ? (
          <EmptyCustomers
            search={search}
            outOfRange={total > 0}
            onClearSearch={clearSearch}
            onFirstPage={() => goToPage(1)}
            onNewCustomer={() => setDialogOpen(true)}
          />
        ) : (
          // While another page or search loads, the old rows stay visible but faded.
          <div
            aria-busy={isPlaceholderData}
            className={`transition-opacity duration-150 ${isPlaceholderData ? 'opacity-60' : ''}`}
          >
            <CustomersTable customers={data.data} />
            <Pagination
              page={data.pagination.page}
              pageSize={data.pagination.pageSize}
              total={total}
              totalPages={data.pagination.totalPages}
              onPageChange={goToPage}
            />
          </div>
        )}
      </div>

      <NewCustomerDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onCreated={handleCreated}
      />
    </section>
  );
}

function CustomersTable({ customers }: { customers: Customer[] }) {
  return (
    <table className="w-full text-sm">
      <thead className="border-b border-line">
        <tr className="text-left text-xs text-muted">
          <th scope="col" className="px-4 py-2.5 font-medium">
            Customer
          </th>
          <th scope="col" className="hidden px-4 py-2.5 font-medium md:table-cell">
            Phone
          </th>
          <th scope="col" className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">
            Joined
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {customers.map((customer) => (
          // "relative" + the link's ::after covering the row: the whole row is clickable,
          // but there's still one real link per row for keyboards and screen readers.
          <tr key={customer.id} className="relative transition-colors duration-150 hover:bg-hover">
            <td className="w-full max-w-0 px-4 py-3">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-lime-soft text-xs font-semibold text-lime-ink"
                >
                  {initials(customer.fullName)}
                </span>
                <div className="min-w-0">
                  <Link
                    to={`/customers/${customer.id}`}
                    title={customer.fullName}
                    className="block truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
                  >
                    {customer.fullName}
                  </Link>
                  <p className="truncate text-xs text-muted" title={customer.email}>
                    {customer.email}
                  </p>
                </div>
              </div>
            </td>
            <td className="hidden px-4 py-3 whitespace-nowrap tabular-nums md:table-cell">
              {customer.phone ?? <span className="text-muted">—</span>}
            </td>
            <td className="hidden px-4 py-3 text-right whitespace-nowrap text-muted tabular-nums sm:table-cell">
              {formatDate(customer.createdAt)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Grey rows the size of real rows: the page keeps its shape while the first load runs.
function CustomersSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading customers…</span>
      <div aria-hidden="true" className="divide-y divide-line">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="flex items-center gap-3 px-4 py-3">
            <span className="size-9 shrink-0 animate-pulse rounded-full bg-hover motion-reduce:animate-none" />
            <div className="flex flex-col gap-1.5">
              <span className="h-3.5 w-44 animate-pulse rounded bg-hover motion-reduce:animate-none" />
              <span className="h-3 w-32 animate-pulse rounded bg-hover motion-reduce:animate-none" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

type EmptyProps = {
  search: string;
  outOfRange: boolean;
  onClearSearch: () => void;
  onFirstPage: () => void;
  onNewCustomer: () => void;
};

// Three different "nothing here" cases, each with the action that helps.
function EmptyCustomers({
  search,
  outOfRange,
  onClearSearch,
  onFirstPage,
  onNewCustomer,
}: EmptyProps) {
  const content = outOfRange
    ? {
        icon: <UsersIcon className="size-5" />,
        title: 'This page is empty',
        text: 'There are fewer customers than this page number.',
        action: <Button onClick={onFirstPage}>Go to the first page</Button>,
      }
    : search
      ? {
          icon: <SearchIcon className="size-5" />,
          title: `No customers match “${search}”`,
          text: 'Check the spelling, or search with part of the name or email.',
          action: <Button onClick={onClearSearch}>Clear search</Button>,
        }
      : {
          icon: <UsersIcon className="size-5" />,
          title: 'No customers yet',
          text: 'Create the first customer, then open accounts and move money.',
          action: (
            <Button variant="primary" onClick={onNewCustomer}>
              <PlusIcon />
              New customer
            </Button>
          ),
        };

  return (
    <div className="flex flex-col items-center gap-1 px-6 py-16 text-center">
      <span className="mb-3 grid size-12 place-items-center rounded-full bg-lime-soft text-lime-ink">
        {content.icon}
      </span>
      <p className="font-semibold text-balance">{content.title}</p>
      <p className="max-w-prose text-sm text-pretty text-muted">{content.text}</p>
      <div className="mt-4">{content.action}</div>
    </div>
  );
}
