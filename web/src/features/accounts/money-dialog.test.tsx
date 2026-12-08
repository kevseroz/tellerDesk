import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Account } from '../../api/types';
import { Toaster } from '../../components/toaster';
import { mockApi, renderWithProviders } from '../../test-utils';
import { CustomerDetailPage } from '../customers/customer-detail-page';

const AYSE = '00000000-0000-4000-8000-000000000001';
const ELIF = '00000000-0000-4000-8000-000000000002';

function account(n: number, extra: Partial<Account> = {}): Account {
  return {
    id: `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`,
    customerId: AYSE,
    accountNumber: `10000000${String(n).padStart(2, '0')}`,
    currency: 'TRY',
    balance: '500.00',
    status: 'ACTIVE',
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-01T09:00:00.000Z',
    ...extra,
  };
}

const source = account(1);
const ownOther = account(3, { balance: '0.00' });
const receiver = account(5, { customerId: ELIF });
const euroAccount = account(9, { customerId: ELIF, currency: 'EUR' });
const passiveReceiver = account(7, { customerId: ELIF, status: 'PASSIVE' });

// What GET /api/accounts?search= answers: Elif's accounts, plus Ayşe's own source account
// (the form must leave that one out).
const match = (a: Account, customerName: string) => ({
  id: a.id,
  accountNumber: a.accountNumber,
  currency: a.currency,
  status: a.status,
  customerId: a.customerId,
  customerName,
});
const searchResults = [
  match(receiver, 'Elif Kaya'),
  match(passiveReceiver, 'Elif Kaya'),
  match(source, 'Ayşe Yılmaz'),
];

type Answer = { status?: number; body?: unknown };

const created = (type: string, amount: string): Answer => ({
  status: 201,
  body: {
    id: 't1',
    referenceNo: 'TRX-20261208-00000099',
    type,
    status: 'COMPLETED',
    amount,
    currency: 'TRY',
  },
});

// The customer page of Ayşe's TRY account. `posts` answers the money requests in order.
function setup({ posts = [] as Answer[], sourceAccount = source } = {}) {
  const fetchMock = mockApi((method, url) => {
    const path = url.pathname;
    if (method === 'POST') return posts.shift() ?? { status: 500 };
    if (path.endsWith('/transactions'))
      return { body: { data: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } } };
    if (path.startsWith('/api/reports/'))
      return {
        body: { totalIn: '0.00', totalOut: '0.00', openingBalance: '0', closingBalance: '0' },
      };
    if (path === '/api/accounts') {
      const search = url.searchParams.get('search')?.toLowerCase() ?? '';
      return { body: { data: search.includes('el') ? searchResults : [] } };
    }
    if (path === `/api/customers/${AYSE}/accounts`)
      return { body: { data: [sourceAccount, ownOther] } };
    if (path.startsWith('/api/accounts/by-number/')) {
      const found = [receiver, euroAccount, ownOther].find((a) => path.endsWith(a.accountNumber));
      return found
        ? { body: found }
        : { status: 404, body: { error: { code: 'NOT_FOUND', message: 'Account not found' } } };
    }
    const id = path.split('/').pop();
    return {
      body: {
        id,
        fullName: id === ELIF ? 'Elif Kaya' : 'Ayşe Yılmaz',
        email: 'x@y.co',
        phone: null,
        createdAt: '2026-12-01T09:00:00.000Z',
        updatedAt: '2026-12-01T09:00:00.000Z',
      },
    };
  });

  renderWithProviders(
    <>
      <Routes>
        <Route path="/customers/:customerId/accounts/:accountId" element={<CustomerDetailPage />} />
      </Routes>
      <Toaster />
    </>,
    { url: `/customers/${AYSE}/accounts/${source.id}` },
  );

  // The money requests sent: where, what, and with which Idempotency-Key.
  const sent = () =>
    fetchMock.mock.calls
      .filter(([, init]) => init?.method === 'POST')
      .map(([url, init]) => ({
        url,
        body: JSON.parse(String(init?.body)),
        key: (init?.headers as Record<string, string>)['Idempotency-Key'],
      }));
  // The account searches sent, as "?search=...&currency=...".
  const searches = () =>
    fetchMock.mock.calls
      .map(([url]) => new URL(String(url), 'http://localhost'))
      .filter((url) => url.pathname === '/api/accounts')
      .map((url) => url.search);
  return { sent, searches };
}

async function openForm(button: string, title: string) {
  await userEvent.click(await screen.findByRole('button', { name: button }));
  return screen.getByRole('dialog', { name: title });
}

describe('MoneyDialog', () => {
  it('deposits money with an Idempotency-Key, then shows the result', async () => {
    const { sent } = setup({ posts: [created('DEPOSIT', '250.50')] });
    const dialog = await openForm('Deposit', 'Deposit money');
    expect(within(dialog).getByText('Money the customer brings in.')).toBeTruthy();
    expect(within(dialog).getByText('Into')).toBeTruthy();
    expect(within(dialog).getByText('TRY · 1000 0000 01')).toBeTruthy();

    await userEvent.type(within(dialog).getByLabelText('Amount in turkish lira'), '250.5');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Deposit ₺250.50' }));

    expect(await screen.findByText('₺250.50 deposited · TRX-20261208-00000099')).toBeTruthy();
    expect(sent()).toEqual([
      {
        url: '/api/transactions/deposit',
        body: { accountId: source.id, amount: '250.5' },
        key: expect.stringMatching(/^[0-9a-f-]{36}$/),
      },
    ]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('checks the amount before sending anything', async () => {
    const { sent } = setup();
    const dialog = await openForm('Withdraw', 'Withdraw money');

    await userEvent.type(within(dialog).getByLabelText('Amount in turkish lira'), '12.345');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Withdraw' }));

    expect(within(dialog).getByText(/Use a number like 100\.50/)).toBeTruthy();
    expect(sent()).toEqual([]);
  });

  it('takes a comma as the decimal point, and shows it as a dot', async () => {
    const { sent } = setup({ posts: [created('DEPOSIT', '50.25')] });
    const dialog = await openForm('Deposit', 'Deposit money');
    const amount = within(dialog).getByLabelText('Amount in turkish lira') as HTMLInputElement;

    await userEvent.type(amount, '50,25');

    expect(amount.value).toBe('50.25');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Deposit ₺50.25' }));
    await screen.findByText(/₺50\.25 deposited/);
    expect(sent()[0].body).toMatchObject({ amount: '50.25' });
  });

  it('checks the amount when leaving the field, before any click', async () => {
    setup();
    const dialog = await openForm('Deposit', 'Deposit money');

    await userEvent.type(within(dialog).getByLabelText('Amount in turkish lira'), '1.234');
    await userEvent.tab();

    expect(within(dialog).getByText(/at most 2 decimals/)).toBeTruthy();
  });

  it('finds the receiver by name, and fills in the number that is picked', async () => {
    const { sent, searches } = setup({ posts: [created('TRANSFER', '20.00')] });
    const dialog = await openForm('Transfer', 'Send a transfer');
    const field = within(dialog).getByLabelText('To account') as HTMLInputElement;

    await userEvent.type(field, 'elif');
    const list = await within(dialog).findByRole('list', { name: 'Matching accounts' });

    // Only lira accounts are asked for; the account money is sent from isn't offered.
    expect(searches().at(-1)).toBe('?search=elif&currency=TRY');
    expect(within(list).queryByText('Ayşe Yılmaz')).toBeNull();
    // A passive account is listed, but it can't be picked.
    const passive = within(list).getByRole('button', { name: /Passive/ });
    expect((passive as HTMLButtonElement).disabled).toBe(true);

    await userEvent.click(within(list).getByRole('button', { name: /TRY · 1000 0000 05/ }));

    expect(field.value).toBe('1000 0000 05');
    expect(await within(dialog).findByText(/Elif Kaya · Turkish lira account/)).toBeTruthy();
    expect(within(dialog).queryByRole('list', { name: 'Matching accounts' })).toBeNull();

    await userEvent.type(within(dialog).getByLabelText('Amount in turkish lira'), '20');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send ₺20.00' }));
    await screen.findByText(/₺20\.00 sent/);
    expect(sent()[0].body).toMatchObject({ targetAccountId: receiver.id });
  });

  it('says when no account matches the search', async () => {
    setup();
    const dialog = await openForm('Transfer', 'Send a transfer');

    await userEvent.type(within(dialog).getByLabelText('To account'), 'zz');

    expect(await within(dialog).findByText('No TRY account matches “zz”.')).toBeTruthy();
  });

  it('shows "not enough balance" under the amount, and a new try is a new request', async () => {
    const refused: Answer = {
      status: 422,
      body: { error: { code: 'INSUFFICIENT_FUNDS', message: 'Account balance is not enough' } },
    };
    const { sent } = setup({ posts: [refused, refused] });
    const dialog = await openForm('Withdraw', 'Withdraw money');

    await userEvent.type(within(dialog).getByLabelText('Amount in turkish lira'), '9000');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Withdraw ₺9,000.00' }));
    expect(
      await within(dialog).findByText("The balance isn't enough for this amount."),
    ).toBeTruthy();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Withdraw ₺9,000.00' }));
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1].key).not.toBe(sent()[0].key);
  });

  it('sends a retry with the SAME key when the first answer was unclear', async () => {
    const { sent } = setup({ posts: [{ status: 503 }, created('DEPOSIT', '10.00')] });
    const dialog = await openForm('Deposit', 'Deposit money');

    await userEvent.type(within(dialog).getByLabelText('Amount in turkish lira'), '10');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Deposit ₺10.00' }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Deposit ₺10.00' }));
    expect(await screen.findByText(/₺10\.00 deposited/)).toBeTruthy();
    expect(sent()).toHaveLength(2);
    expect(sent()[1].key).toBe(sent()[0].key);
  });

  it('uses a new key once the form is changed after an unclear answer', async () => {
    const { sent } = setup({ posts: [{ status: 503 }, created('DEPOSIT', '20.00')] });
    const dialog = await openForm('Deposit', 'Deposit money');
    const amount = within(dialog).getByLabelText('Amount in turkish lira');

    await userEvent.type(amount, '10');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Deposit ₺10.00' }));
    await within(dialog).findByRole('alert');
    await userEvent.clear(amount);
    await userEvent.type(amount, '20');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Deposit ₺20.00' }));

    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1].key).not.toBe(sent()[0].key);
  });

  it('transfers to a typed account number after showing its owner', async () => {
    const { sent } = setup({ posts: [created('TRANSFER', '100.00')] });
    const dialog = await openForm('Transfer', 'Send a transfer');

    await userEvent.type(within(dialog).getByLabelText('To account'), '1000 0000 05');
    expect(await within(dialog).findByText(/Elif Kaya · Turkish lira account/)).toBeTruthy();
    await userEvent.type(within(dialog).getByLabelText('Amount in turkish lira'), '100');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send ₺100.00' }));

    expect(await screen.findByText(/₺100\.00 sent/)).toBeTruthy();
    expect(sent()[0]).toMatchObject({
      url: '/api/transactions/transfer',
      body: { sourceAccountId: source.id, targetAccountId: receiver.id, amount: '100' },
    });
  });

  it('refuses an account in another currency before sending', async () => {
    const { sent } = setup();
    const dialog = await openForm('Transfer', 'Send a transfer');

    await userEvent.type(within(dialog).getByLabelText('To account'), '1000000009');
    expect(
      await within(dialog).findByText('This is a EUR account. Money can only go to a TRY account.'),
    ).toBeTruthy();
    await userEvent.type(within(dialog).getByLabelText('Amount in turkish lira'), '5');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send ₺5.00' }));

    expect(sent()).toEqual([]);
  });

  it('says when no account has the number', async () => {
    setup();
    const dialog = await openForm('Transfer', 'Send a transfer');

    await userEvent.type(within(dialog).getByLabelText('To account'), '1000000077');

    expect(await within(dialog).findByText('No account has this number.')).toBeTruthy();
  });

  it('offers the customer’s other accounts in the same currency', async () => {
    setup();
    const dialog = await openForm('Transfer', 'Send a transfer');

    const chip = await within(dialog).findByRole('button', { name: /1000 0000 03/ });
    await userEvent.click(chip);

    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect((within(dialog).getByLabelText('To account') as HTMLInputElement).value).toBe(
      '1000 0000 03',
    );
  });

  it('turns the money buttons off for a passive account', async () => {
    setup({ sourceAccount: { ...source, status: 'PASSIVE' } });

    expect(
      ((await screen.findByRole('button', { name: 'Deposit' })) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect((screen.getByRole('button', { name: 'Transfer' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });
});
