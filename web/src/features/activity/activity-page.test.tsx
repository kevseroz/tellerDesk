import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { AuditEntry, StaffMember, StaffUser } from '../../api/types';
import { mockApi, renderWithProviders } from '../../test-utils';
import { queryFromParams } from './activity-filters';
import { ActivityPage } from './activity-page';

const ADMIN: StaffUser = {
  id: '00000000-0000-4000-8000-0000000000a1',
  email: 'admin@tellerdesk.test',
  fullName: 'Selin Arslan',
  role: 'ADMIN',
};
const TELLER: StaffMember = {
  id: '00000000-0000-4000-8000-0000000000b1',
  email: 'teller@tellerdesk.test',
  fullName: 'Deniz Kaya',
  role: 'TELLER',
  isActive: true,
};
const FORMER: StaffMember = {
  ...TELLER,
  id: TELLER.id.replace('b1', 'c1'),
  fullName: 'Ex Teller',
  isActive: false,
};

function entry(n: number, extra: Partial<AuditEntry>): AuditEntry {
  return {
    id: String(n),
    action: 'CUSTOMER_CREATED',
    entityType: 'CUSTOMER',
    entityId: `00000000-0000-4000-9000-00000000000${n}`,
    details: {},
    createdAt: '2026-12-15T09:30:00.000Z',
    actor: TELLER,
    ...extra,
  };
}

const ENTRIES: AuditEntry[] = [
  entry(1, {
    action: 'TRANSFER',
    entityType: 'TRANSACTION',
    details: {
      referenceNo: 'TRX-20261215-00000007',
      status: 'FAILED',
      failureReason: 'INSUFFICIENT_FUNDS',
      amount: '250.00',
      currency: 'TRY',
      sourceAccountId: 'source-account',
      targetAccountId: 'target-account',
    },
  }),
  entry(2, {
    action: 'ACCOUNT_STATUS_CHANGED',
    entityType: 'ACCOUNT',
    details: { accountNumber: '1000000042', from: 'ACTIVE', to: 'PASSIVE' },
    actor: { ...ADMIN },
  }),
  entry(3, {
    action: 'CUSTOMER_UPDATED',
    details: {
      fullName: 'Ada Lovelace',
      changes: {
        email: { from: 'ada@old.com', to: 'ada@new.com' },
        phone: { from: null, to: '+90 532 000 00 00' },
      },
    },
  }),
  entry(4, {
    action: 'ACCOUNT_OPENED',
    entityType: 'ACCOUNT',
    details: { accountNumber: '1000000043', currency: 'EUR', customerName: 'Ada Lovelace' },
  }),
  // By the system, not a person: the recovery job cancelled a stuck request.
  entry(5, {
    action: 'TRANSACTION_TIMED_OUT',
    entityType: 'TRANSACTION',
    actor: null,
    details: {
      referenceNo: 'TRX-20261216-00000003',
      type: 'WITHDRAWAL',
      status: 'FAILED',
      failureReason: 'TIMED_OUT',
      amount: '40.00',
      currency: 'TRY',
      sourceAccountId: 'source-account',
      targetAccountId: null,
      timeoutMinutes: 5,
    },
  }),
];

// A fake API: the logged-in user (an admin unless `me` says otherwise), the staff list,
// and one page of the log.
function fakeApi({ me = ADMIN as StaffUser, entries = ENTRIES } = {}) {
  return mockApi((_method, url) => {
    if (url.pathname === '/api/auth/me') return { body: me };
    if (url.pathname === '/api/staff-users') return { body: { data: [TELLER, FORMER] } };
    return {
      body: {
        data: entries,
        pagination: { page: 1, pageSize: 25, total: entries.length, totalPages: 1 },
      },
    };
  });
}

// The audit-log requests sent so far, as their query strings (without pageSize).
function logQueries(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls
    .map(([url]) => new URL(url, 'http://localhost'))
    .filter((url) => url.pathname === '/api/audit-log')
    .map((url) => {
      url.searchParams.delete('pageSize');
      return url.searchParams.toString();
    });
}

describe('ActivityPage', () => {
  it('describes each change in words, with a link to the record', async () => {
    fakeApi();
    renderWithProviders(<ActivityPage />, { url: '/activity' });

    const rows = await screen.findAllByRole('row');
    const [transfer, status, edit, opened, cancelled] = rows.slice(1); // [0] is the header

    expect(within(transfer).getByText('Transfer')).toBeTruthy();
    expect(within(transfer).getByText('Failed')).toBeTruthy();
    expect(within(transfer).getByText('Failed: Not enough balance')).toBeTruthy();
    expect(
      within(transfer)
        .getByRole('link', { name: '₺250.00 · TRX-20261215-00000007' })
        .getAttribute('href'),
    ).toBe('/accounts/source-account');

    expect(within(status).getByText('Made an account passive')).toBeTruthy();
    expect(within(status).getAllByText(/Selin Arslan/).length).toBeGreaterThan(0);
    expect(within(status).getByRole('link', { name: 'Account 1000 0000 42' })).toBeTruthy();

    expect(within(edit).getByText('Edited a customer')).toBeTruthy();
    expect(
      within(edit).getByText('Email: ada@old.com → ada@new.com · Phone: none → +90 532 000 00 00'),
    ).toBeTruthy();

    expect(within(opened).getByText('Opened an account')).toBeTruthy();
    expect(within(opened).getByText('For Ada Lovelace')).toBeTruthy();

    expect(within(cancelled).getByText('Cancelled a stuck withdrawal')).toBeTruthy();
    expect(within(cancelled).getByText('Automatic')).toBeTruthy();
    expect(within(cancelled).getAllByText(/System/).length).toBeGreaterThan(0);
    expect(
      within(cancelled).getByText('Still pending after 5 minutes. No money moved.'),
    ).toBeTruthy();
  });

  it('filters by staff (deactivated users included) and by action', async () => {
    const fetchMock = fakeApi();
    renderWithProviders(<ActivityPage />, { url: '/activity' });
    await screen.findAllByRole('row');

    const user = userEvent.setup();
    const staff = screen.getByLabelText('Staff');
    expect(within(staff).getByRole('option', { name: 'Ex Teller (deactivated)' })).toBeTruthy();
    await user.selectOptions(staff, TELLER.id);
    await user.selectOptions(screen.getByLabelText('Action'), 'Transfer');

    await waitFor(() =>
      expect(logQueries(fetchMock).at(-1)).toBe(`page=1&actorId=${TELLER.id}&action=TRANSFER`),
    );

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(logQueries(fetchMock).at(-1)).toBe('page=1'));
  });

  it('says when no change matches the filters', async () => {
    fakeApi({ entries: [] });
    renderWithProviders(<ActivityPage />, { url: '/activity?action=DEPOSIT' });

    expect(await screen.findByText('No activity matches these filters')).toBeTruthy();
  });

  it('tells a teller it is for admins, without asking the API for the log', async () => {
    const fetchMock = fakeApi({ me: TELLER });
    renderWithProviders(<ActivityPage />, { url: '/activity' });

    expect(await screen.findByText('Only admins can see activity')).toBeTruthy();
    expect(logQueries(fetchMock)).toEqual([]);
  });
});

describe('queryFromParams', () => {
  it('reads the filters from the URL', () => {
    const params = new URLSearchParams(
      `page=3&actorId=${TELLER.id}&action=DEPOSIT&from=2026-12-01&to=2026-12-15`,
    );

    expect(queryFromParams(params)).toEqual({
      page: 3,
      actorId: TELLER.id,
      action: 'DEPOSIT',
      from: '2026-12-01',
      to: '2026-12-15',
    });
  });

  it('ignores values edited by hand into something the API would refuse', () => {
    const params = new URLSearchParams(
      'page=-2&actorId=1;DROP&action=DELETE_ALL&from=2026-12-20&to=2026-12-01',
    );

    expect(queryFromParams(params)).toEqual({
      page: 1,
      actorId: '',
      action: '',
      from: '', // after "to": dropped
      to: '2026-12-01',
    });
  });
});
