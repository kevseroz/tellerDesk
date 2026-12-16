import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Account, HistoryEntry, StaffUser } from '../../api/types';
import { Toaster } from '../../components/toaster';
import { mockApi, renderWithProviders, sentBodies } from '../../test-utils';
import { CustomerDetailPage } from '../customers/customer-detail-page';
import { AccountRedirect } from './account-redirect';

const ACCOUNT_ID = '00000000-0000-4000-9000-000000000042';
const OTHER_ID = '00000000-0000-4000-9000-000000000043';

const CUSTOMER_ID = '00000000-0000-4000-8000-000000000001';
const ACCOUNT_URL = `/customers/${CUSTOMER_ID}/accounts/${ACCOUNT_ID}`;

const baseAccount: Account = {
  id: ACCOUNT_ID,
  customerId: CUSTOMER_ID,
  accountNumber: '1000000042',
  currency: 'TRY',
  balance: '183559.84',
  status: 'ACTIVE',
  createdAt: '2026-11-02T09:00:00.000Z',
  updatedAt: '2026-11-02T09:00:00.000Z',
};

function entry(n: number, extra: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    id: String(n),
    referenceNo: `TRX-20261208-${String(n).padStart(8, '0')}`,
    type: 'DEPOSIT',
    direction: 'CREDIT',
    amount: '500.00',
    balanceAfter: '500.00',
    currency: 'TRY',
    description: null,
    counterpartyAccountId: null,
    createdAt: '2026-12-08T06:29:17.000Z',
    ...extra,
  };
}

// A fake API for the customer page with one account, seen by a teller unless `role` says
// otherwise. Returns the fetch mock to look at the requests.
function fakeApi({
  entries = [entry(1)],
  account = baseAccount,
  role = 'TELLER' as StaffUser['role'],
} = {}) {
  let current = account;
  return mockApi((method, url) => {
    const path = url.pathname;
    if (path === '/api/auth/me') {
      return { body: { id: 'staff-1', email: 's@b.co', fullName: 'Staff', role } };
    }
    if (method === 'PATCH') {
      current = { ...current, status: current.status === 'ACTIVE' ? 'PASSIVE' : 'ACTIVE' };
      return { body: current };
    }
    if (path.endsWith('/transactions')) {
      return {
        body: {
          data: entries,
          pagination: { page: 1, pageSize: 20, total: entries.length, totalPages: 1 },
        },
      };
    }
    if (path.startsWith('/api/reports/')) {
      return {
        body: {
          accountId: ACCOUNT_ID,
          currency: 'TRY',
          from: null,
          to: null,
          openingBalance: '0.00',
          totalIn: '76140.03',
          totalOut: '23151.00',
          closingBalance: '0',
        },
      };
    }
    if (path.endsWith('/accounts')) return { body: { data: [current] } };
    if (path.startsWith('/api/customers/')) {
      return {
        body: {
          id: current.customerId,
          fullName: 'Ayşe Yılmaz',
          email: 'a@b.co',
          phone: null,
          createdAt: '2026-11-01T09:00:00.000Z',
          updatedAt: '2026-11-01T09:00:00.000Z',
        },
      };
    }
    return { body: current };
  });
}

// The history requests sent so far, as their query strings (without pageSize).
function historyQueries(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls
    .map(([url]) => new URL(url, 'http://localhost'))
    .filter((url) => url.pathname.endsWith('/transactions'))
    .map((url) => {
      url.searchParams.delete('pageSize');
      return url.searchParams.toString();
    });
}

// The account is shown on its customer's page; /accounts/:id forwards there.
function renderPage(url = ACCOUNT_URL) {
  renderWithProviders(
    <>
      <Routes>
        <Route path="/customers/:customerId/accounts/:accountId" element={<CustomerDetailPage />} />
        <Route path="/accounts/:accountId" element={<AccountRedirect />} />
      </Routes>
      <Toaster />
    </>,
    { url },
  );
}

describe('AccountPanel on the customer page', () => {
  it('shows the balance card with this month’s totals', async () => {
    fakeApi();
    renderPage();

    const card = await screen.findByRole('region', { name: 'Turkish lira account' });
    expect(within(card).getByText('₺183,559.84')).toBeTruthy();
    expect(within(card).getByText(/Account 1000 0000 42/)).toBeTruthy();
    expect(await within(card).findByText(/76,140\.03/)).toBeTruthy();
    expect(within(card).getByText(/23,151\.00/)).toBeTruthy();
  });

  it('copies the account number, without spaces', async () => {
    fakeApi();
    renderPage();
    // setup() gives the test a fake clipboard that can be read back.
    const user = userEvent.setup();

    const card = await screen.findByRole('region', { name: 'Turkish lira account' });
    await user.click(within(card).getByRole('button', { name: 'Copy account number' }));

    expect(await navigator.clipboard.readText()).toBe('1000000042');
    expect(await screen.findByText('Account number 1000 0000 42 copied')).toBeTruthy();
  });

  it('lists the movements with sign, type and a link to the other account of a transfer', async () => {
    fakeApi({
      entries: [
        entry(2, {
          type: 'TRANSFER',
          direction: 'DEBIT',
          amount: '18500.00',
          balanceAfter: '160070.81',
          description: 'Rent',
          counterpartyAccountId: OTHER_ID,
        }),
        entry(1, { amount: '48000.00' }),
      ],
    });
    renderPage();

    const rows = await screen.findAllByRole('row');
    expect(within(rows[1]).getByText('Transfer out')).toBeTruthy();
    expect(within(rows[1]).getByText('−₺18,500.00')).toBeTruthy();
    expect(within(rows[1]).getByRole('link', { name: 'to account' }).getAttribute('href')).toBe(
      `/accounts/${OTHER_ID}`,
    );
    expect(within(rows[2]).getByText('+₺48,000.00')).toBeTruthy();
  });

  it('sorts by amount, and flips the order on a second click', async () => {
    const fetchMock = fakeApi();
    renderPage();
    await screen.findByText('+₺500.00');

    await userEvent.click(screen.getByRole('button', { name: 'Amount' }));
    await waitFor(() =>
      expect(historyQueries(fetchMock).at(-1)).toBe('page=1&sortBy=amount&sortOrder=desc'),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Amount' }));
    await waitFor(() =>
      expect(historyQueries(fetchMock).at(-1)).toBe('page=1&sortBy=amount&sortOrder=asc'),
    );
    expect(screen.getByRole('columnheader', { name: 'Amount' }).getAttribute('aria-sort')).toBe(
      'ascending',
    );
  });

  it('filters by the dates picked in the calendar', async () => {
    const fetchMock = fakeApi();
    // A November range in the URL: the calendar opens on November, whatever today is.
    renderPage(`${ACCOUNT_URL}?from=2026-11-01&to=2026-11-30`);
    await screen.findByText('+₺500.00');

    await userEvent.click(screen.getByRole('button', { name: /^Dates/ }));
    await userEvent.click(screen.getByRole('button', { name: /, 2 November 2026/ }));
    await userEvent.click(screen.getByRole('button', { name: /, 6 November 2026/ }));

    await waitFor(() =>
      expect(historyQueries(fetchMock).at(-1)).toBe(
        'page=1&from=2026-11-02&to=2026-11-06&sortBy=createdAt&sortOrder=desc',
      ),
    );
  });

  it('filters by type and starts again from page 1', async () => {
    const fetchMock = fakeApi();
    renderPage(`${ACCOUNT_URL}?page=2`);
    await screen.findByText('+₺500.00');

    await userEvent.click(screen.getByRole('button', { name: 'Transfers' }));

    await waitFor(() =>
      expect(historyQueries(fetchMock).at(-1)).toBe(
        'page=1&type=TRANSFER&sortBy=createdAt&sortOrder=desc',
      ),
    );
    expect(screen.getByRole('button', { name: 'Transfers' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('explains a wrong amount filter and does not send it', async () => {
    const fetchMock = fakeApi();
    renderPage();
    await screen.findByText('+₺500.00');
    const before = historyQueries(fetchMock).length;

    await userEvent.type(screen.getByLabelText('Min amount'), '12,5');

    expect(await screen.findByText('Use a number like 100.50.')).toBeTruthy();
    expect(screen.getByLabelText('Min amount').getAttribute('aria-invalid')).toBe('true');
    expect(historyQueries(fetchMock).length).toBe(before);
  });

  it('sends a valid amount filter', async () => {
    const fetchMock = fakeApi();
    renderPage();
    await screen.findByText('+₺500.00');

    await userEvent.type(screen.getByLabelText('Min amount'), '100.5');

    await waitFor(() => expect(historyQueries(fetchMock).at(-1)).toContain('minAmount=100.5'));
  });

  it('lets an admin make the account passive and back', async () => {
    const fetchMock = fakeApi({ role: 'ADMIN' });
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: 'Make passive' }));

    expect(await screen.findByText('Account is now passive')).toBeTruthy();
    expect(screen.getByText('This account is passive.')).toBeTruthy();
    const tab = screen.getByRole('link', { name: /1000 0000 42/ });
    expect(within(tab).getByText('Passive')).toBeTruthy();
    expect(sentBodies(fetchMock, 'PATCH')).toEqual([{ status: 'PASSIVE' }]);

    await userEvent.click(screen.getByRole('button', { name: 'Make active' }));
    expect(await screen.findByText('Account is active again')).toBeTruthy();
    expect(screen.queryByText('This account is passive.')).toBeNull();
  });

  it('shows no status switch to a teller, and says who can change it', async () => {
    fakeApi({ account: { ...baseAccount, status: 'PASSIVE' } });
    renderPage();

    expect(await screen.findByText(/Only an admin can do that/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Make active' })).toBeNull();
  });

  it('shows "No movements yet" for a new account', async () => {
    fakeApi({ entries: [] });
    renderPage();

    expect(await screen.findByText('No movements yet')).toBeTruthy();
  });

  it('follows an /accounts/:id link to the account on its customer’s page', async () => {
    fakeApi();
    renderPage(`/accounts/${ACCOUNT_ID}`);

    expect(await screen.findByRole('region', { name: 'Turkish lira account' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Ayşe Yılmaz' })).toBeTruthy();
  });

  it('says "Account not found" for an unknown /accounts/:id link', async () => {
    mockApi(() => ({
      status: 404,
      body: { error: { code: 'NOT_FOUND', message: 'Account not found' } },
    }));
    renderPage(`/accounts/${OTHER_ID}`);

    expect(await screen.findByRole('heading', { name: 'Account not found' })).toBeTruthy();
  });
});
