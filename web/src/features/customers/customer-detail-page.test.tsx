import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

function renderPage() {
  renderWithProviders(
    <>
      <CustomerDetailPage />
      <Toaster />
    </>,
    { url: `/customers/${CUSTOMER_ID}`, path: '/customers/:customerId' },
  );
}

describe('CustomerDetailPage', () => {
  it("shows the customer and their accounts, each linking to the account's page", async () => {
    mockApi((_method, url) =>
      url.pathname.endsWith('/accounts')
        ? {
            body: {
              data: [
                account(42, { balance: '183559.84' }),
                account(43, { currency: 'USD', balance: '12.50', status: 'PASSIVE' }),
              ],
            },
          }
        : { body: customer },
    );
    renderPage();

    expect(await screen.findByRole('heading', { name: customer.fullName })).toBeTruthy();
    expect(screen.getByText('ayse@mail.com')).toBeTruthy();

    const link = await screen.findByRole('link', { name: 'Account 1000 0000 42' });
    expect(link.getAttribute('href')).toBe('/accounts/00000000-0000-4000-9000-000000000042');
    expect(screen.getByText('₺183,559.84')).toBeTruthy();
    expect(screen.getByText('$12.50')).toBeTruthy();
    expect(screen.getByText('Passive')).toBeTruthy();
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

  it('opens an account in the chosen currency', async () => {
    let accounts: Account[] = [];
    const fetchMock = mockApi((method, url) => {
      if (method === 'POST') {
        const opened = account(44, { currency: 'EUR' });
        accounts = [opened];
        return { status: 201, body: opened };
      }
      return url.pathname.endsWith('/accounts') ? { body: { data: accounts } } : { body: customer };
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
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Account 1000 0000 44' })).toBeTruthy(),
    );
  });

  it('shows the error inside the dialog when opening fails', async () => {
    mockApi((method, url) => {
      if (method === 'POST') return { status: 503 };
      return url.pathname.endsWith('/accounts') ? { body: { data: [] } } : { body: customer };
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
