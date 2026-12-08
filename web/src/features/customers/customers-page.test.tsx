import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Customer } from '../../api/types';
import { Toaster } from '../../components/toaster';
import { mockApi, renderWithProviders, sentBodies } from '../../test-utils';
import { CustomersPage } from './customers-page';

function customer(n: number, extra: Partial<Customer> = {}): Customer {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    fullName: `Customer ${n}`,
    email: `customer${n}@mail.com`,
    phone: null,
    createdAt: '2026-12-08T09:00:00.000Z',
    updatedAt: '2026-12-08T09:00:00.000Z',
    ...extra,
  };
}

function page(customers: Customer[], { page = 1, total = customers.length } = {}) {
  return {
    data: customers,
    pagination: { page, pageSize: 20, total, totalPages: Math.ceil(total / 20) },
  };
}

function renderPage(url = '/customers') {
  renderWithProviders(
    <>
      <CustomersPage />
      <Toaster />
    </>,
    { url },
  );
}

// The list requests sent so far, as their query strings.
function listQueries(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls
    .filter(([, init]) => (init?.method ?? 'GET') === 'GET')
    .map(([url]) => new URL(url, 'http://localhost').search);
}

describe('CustomersPage', () => {
  it('lists the customers with a link to each one', async () => {
    mockApi(() => ({
      body: page([
        customer(1, { fullName: 'Ayşe Yılmaz', phone: '+90 532 123 45 67' }),
        customer(2),
      ]),
    }));
    renderPage();

    const link = await screen.findByRole('link', { name: 'Ayşe Yılmaz' });
    expect(link.getAttribute('href')).toBe('/customers/00000000-0000-4000-8000-000000000001');
    expect(screen.getByText('+90 532 123 45 67')).toBeTruthy();
    expect(screen.getByText('2 customers')).toBeTruthy();
    expect(screen.getByText('1–2 of 2')).toBeTruthy();
  });

  it('searches after typing stops and starts again from page 1', async () => {
    const fetchMock = mockApi((_method, url) =>
      url.searchParams.get('search') === 'zz'
        ? { body: page([]) }
        : { body: page([customer(1)], { page: 2, total: 21 }) },
    );
    renderPage('/customers?page=2');
    await screen.findByText('Customer 1');

    await userEvent.type(screen.getByLabelText('Search customers'), 'zz');

    expect(await screen.findByText('No customers match “zz”')).toBeTruthy();
    // One request for the whole word (not one per letter), and back on page 1.
    expect(listQueries(fetchMock)).toEqual([
      '?page=2&pageSize=20',
      '?page=1&pageSize=20&search=zz',
    ]);
  });

  it('moves to the next page', async () => {
    const fetchMock = mockApi((_method, url) => {
      const n = Number(url.searchParams.get('page'));
      return { body: page([customer(n)], { page: n, total: 25 }) };
    });
    renderPage();
    await screen.findByText('Customer 1');

    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));

    expect(await screen.findByText('Customer 2')).toBeTruthy();
    expect(listQueries(fetchMock).at(-1)).toBe('?page=2&pageSize=20');
    expect(screen.getByRole('button', { name: 'Next page' })).toHaveProperty('disabled', true);
  });

  it('invites to create the first customer when there are none', async () => {
    mockApi(() => ({ body: page([]) }));
    renderPage();

    expect(await screen.findByText('No customers yet')).toBeTruthy();
  });

  it('shows an error with a working "Try again"', async () => {
    let fail = true;
    mockApi(() =>
      fail
        ? {
            status: 500,
            body: { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } },
          }
        : { body: page([customer(1)]) },
    );
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText("Couldn't load customers")).toBeTruthy();

    fail = false;
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Customer 1')).toBeTruthy();
  });

  it('creates a customer and shows it at the top of the list', async () => {
    let created: Customer | undefined;
    const fetchMock = mockApi((method) => {
      if (method === 'POST') {
        created = customer(9, { fullName: 'Mehmet Öztürk', email: 'mehmet@mail.com' });
        return { status: 201, body: created };
      }
      return { body: page(created ? [created, customer(1)] : [customer(1)]) };
    });
    renderPage();
    await screen.findByText('Customer 1');

    await userEvent.click(screen.getByRole('button', { name: 'New customer' }));
    const dialog = screen.getByRole('dialog', { name: 'New customer' });
    await userEvent.type(within(dialog).getByLabelText('Full name'), ' Mehmet Öztürk ');
    await userEvent.type(within(dialog).getByLabelText('Email'), 'mehmet@mail.com');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create customer' }));

    expect(await screen.findByText('Mehmet Öztürk was added')).toBeTruthy();
    expect(sentBodies(fetchMock, 'POST')).toEqual([
      { fullName: 'Mehmet Öztürk', email: 'mehmet@mail.com' },
    ]);
    await waitFor(() => expect(screen.getByRole('link', { name: 'Mehmet Öztürk' })).toBeTruthy());
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
