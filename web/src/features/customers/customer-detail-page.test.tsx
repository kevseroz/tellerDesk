import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Account, Customer } from '../../api/types';
import { Toaster } from '../../components/toaster';
import { mockApi, renderWithProviders, sentBodies } from '../../test-utils';
import { CustomerDetailPage } from './customer-detail-page';

const CUSTOMER_ID = '00000000-0000-4000-8000-000000000001';

const customer: Customer = {
  id: CUSTOMER_ID,
  fullName: 'Ayşe Nur Karadeniz-Yıldırımoğlu',
  email: 'ayse@mail.com',
  phone: null,
  createdAt: '2026-12-07T09:00:00.000Z',
  updatedAt: '2026-12-07T09:00:00.000Z',
};

function account(n: number, extra: Partial<Account> = {}): Account {
  return {
    id: `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`,
    customerId: CUSTOMER_ID,
    accountNumber: `10000000${String(n).padStart(2, '0')}`,
    currency: 'TRY',
    balance: '0.00',
    status: 'ACTIVE',
    createdAt: '2026-12-08T09:00:00.000Z',
    updatedAt: '2026-12-08T09:00:00.000Z',
    ...extra,
  };
}

const EMPTY_HISTORY = {
  data: [],
  pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
};
const EMPTY_REPORT = {
  accountId: '',
  currency: 'TRY',
  from: null,
  to: null,
  openingBalance: '0.00',
  totalIn: '0.00',
  totalOut: '0.00',
  closingBalance: '0.00',
};

// The fake API's answer to a GET: the customer, their accounts, an empty history.
function getAnswer(url: URL, accounts: Account[]) {
  const path = url.pathname;
  if (path.endsWith('/transactions')) return { body: EMPTY_HISTORY };
  if (path.startsWith('/api/reports/')) return { body: EMPTY_REPORT };
  if (path.endsWith('/accounts')) return { body: { data: accounts } };
  return { body: customer };
}

const tryAccount = account(42, { balance: '183559.84' });
const usdAccount = account(43, { currency: 'USD', balance: '12.50', status: 'PASSIVE' });

function renderPage(url = `/customers/${CUSTOMER_ID}`) {
  renderWithProviders(
    <>
      <Routes>
        <Route path="/customers/:customerId" element={<CustomerDetailPage />} />
        <Route path="/customers/:customerId/accounts/:accountId" element={<CustomerDetailPage />} />
      </Routes>
      <Toaster />
    </>,
    { url },
  );
}

describe('CustomerDetailPage', () => {
  it('shows the customer, a tab per account, and the first account below', async () => {
    mockApi((_method, url) => getAnswer(url, [tryAccount, usdAccount]));
    renderPage();

    expect(await screen.findByRole('heading', { name: customer.fullName })).toBeTruthy();
    expect(screen.getByText(/ayse@mail\.com/)).toBeTruthy();

    const first = await screen.findByRole('link', { name: /1000 0000 42/ });
    expect(first.getAttribute('href')).toBe(`/customers/${CUSTOMER_ID}/accounts/${tryAccount.id}`);
    expect(first.getAttribute('aria-current')).toBe('page');
    expect(within(first).getByText('₺183,559.84')).toBeTruthy();

    const second = screen.getByRole('link', { name: /1000 0000 43/ });
    expect(second.getAttribute('aria-current')).toBeNull();
    expect(within(second).getByText('$12.50')).toBeTruthy();
    expect(within(second).getByText('Passive')).toBeTruthy();

    expect(screen.getByRole('region', { name: 'Turkish lira account' })).toBeTruthy();
  });

  it('shows the account named in the URL, and switches with the tabs', async () => {
    mockApi((_method, url) => getAnswer(url, [tryAccount, usdAccount]));
    renderPage(`/customers/${CUSTOMER_ID}/accounts/${usdAccount.id}`);

    expect(await screen.findByRole('region', { name: 'US dollar account' })).toBeTruthy();

    await userEvent.click(screen.getByRole('link', { name: /1000 0000 42/ }));

    expect(await screen.findByRole('region', { name: 'Turkish lira account' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /1000 0000 42/ }).getAttribute('aria-current')).toBe(
      'page',
    );
  });

  it('says "Account not found" when the URL names an account this customer doesn’t have', async () => {
    mockApi((_method, url) => getAnswer(url, [tryAccount]));
    renderPage(`/customers/${CUSTOMER_ID}/accounts/00000000-0000-4000-9000-999999999999`);

    expect(await screen.findByText('Account not found')).toBeTruthy();
    expect(screen.getByRole('link', { name: /1000 0000 42/ })).toBeTruthy();
  });

  it('says "Customer not found" for an unknown customer', async () => {
    mockApi(() => ({
      status: 404,
      body: { error: { code: 'NOT_FOUND', message: 'Customer not found' } },
    }));
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Customer not found' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to customers' })).toBeTruthy();
  });

  it('opens an account in the chosen currency and shows it', async () => {
    let accounts: Account[] = [];
    const fetchMock = mockApi((method, url) => {
      if (method === 'POST') {
        const opened = account(44, { currency: 'EUR' });
        accounts = [opened];
        return { status: 201, body: opened };
      }
      return getAnswer(url, accounts);
    });
    renderPage();

    // No accounts yet: the empty state offers to open one.
    expect(await screen.findByText('No accounts yet')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Open account' }));
    const dialog = screen.getByRole('dialog', { name: 'Open an account' });
    await userEvent.click(within(dialog).getByRole('radio', { name: /EUR/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Open EUR account' }));

    expect(await screen.findByText('EUR account 1000 0000 44 opened')).toBeTruthy();
    expect(sentBodies(fetchMock, 'POST')).toEqual([{ currency: 'EUR' }]);
    expect(await screen.findByRole('region', { name: 'Euro account' })).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByRole('link', { name: /1000 0000 44/ }).getAttribute('aria-current')).toBe(
        'page',
      ),
    );
  });

  it('shows the error inside the dialog when opening fails', async () => {
    mockApi((method, url) => {
      if (method === 'POST') return { status: 503 };
      return getAnswer(url, []);
    });
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: 'Open account' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open TRY account' }));

    const dialog = screen.getByRole('dialog');
    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'Something went wrong on the server',
    );
  });
});
