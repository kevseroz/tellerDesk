import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { CurrencySummary, PeriodRow, StatusReport } from '../../api/types';
import { mockApi, renderWithProviders } from '../../test-utils';
import { addDays } from './report-query';
import { ReportsPage } from './reports-page';

const summary: CurrencySummary[] = [
  {
    currency: 'EUR',
    totalIn: '11366.20',
    totalOut: '4606.75',
    net: '6759.45',
    transferTotal: '50.00',
    depositCount: 11,
    withdrawalCount: 17,
    transferCount: 1,
  },
  {
    currency: 'TRY',
    totalIn: '750.00',
    totalOut: '120.25',
    net: '629.75',
    transferTotal: '80.50',
    depositCount: 2,
    withdrawalCount: 1,
    transferCount: 1,
  },
];

const periodRows: PeriodRow[] = [
  {
    period: '2026-12-08',
    currency: 'EUR',
    transactionCount: 30,
    successCount: 29,
    failedCount: 1,
    totalIn: '11366.20',
    totalOut: '4606.75',
    transferTotal: '50.00',
  },
  {
    period: '2026-12-08',
    currency: 'TRY',
    transactionCount: 5,
    successCount: 4,
    failedCount: 1,
    totalIn: '750.00',
    totalOut: '120.25',
    transferTotal: '80.50',
  },
];

const counts = (total: number, success: number, failed: number, successRate: number) => ({
  total,
  success,
  failed,
  pending: 0,
  successRate,
});

const status: StatusReport = {
  overall: counts(35, 33, 2, 94.29),
  byType: [
    { type: 'DEPOSIT', ...counts(13, 13, 0, 100) },
    { type: 'WITHDRAWAL', ...counts(20, 18, 2, 90) },
    { type: 'TRANSFER', ...counts(2, 2, 0, 100) },
  ],
  failureReasons: [{ reason: 'INSUFFICIENT_FUNDS', count: 2 }],
};

function setup(url = '/reports') {
  const fetchMock = mockApi((_method, requestUrl) => {
    const path = requestUrl.pathname;
    if (path === '/api/reports/summary') return { body: { from: null, to: null, data: summary } };
    if (path === '/api/reports/periodic')
      return { body: { period: 'day', from: null, to: null, data: periodRows } };
    return { body: { from: null, to: null, ...status } };
  });
  renderWithProviders(<ReportsPage />, { url, path: '/reports' });

  // The report requests sent, as "path?query".
  const requests = () =>
    fetchMock.mock.calls.map(([input]) => {
      const sent = new URL(input, 'http://localhost');
      return `${sent.pathname.replace('/api/reports/', '')}${sent.search}`;
    });
  return { requests };
}

describe('ReportsPage', () => {
  it('shows the totals of each currency', async () => {
    setup();

    const lira = (await screen.findByRole('heading', { name: 'Turkish lira' })).closest('li');
    expect(lira).toBeTruthy();
    const card = within(lira as HTMLElement);
    expect(card.getByText('+₺629.75')).toBeTruthy();
    expect(card.getByText('+₺750.00')).toBeTruthy();
    expect(card.getByText('−₺120.25')).toBeTruthy();
    expect(card.getByText('2 deposits')).toBeTruthy();
    expect(card.getByText('1 withdrawal')).toBeTruthy();
    expect(card.getByText('₺80.50 moved between accounts · 1 transfer')).toBeTruthy();
  });

  it('still shows a currency where no money moved', async () => {
    setup();

    // The summary has euro and lira only; the bank also has dollar accounts.
    const dollar = (await screen.findByRole('heading', { name: 'US dollar' })).closest('li');
    expect(within(dollar as HTMLElement).getByText('No money moved in this period.')).toBeTruthy();
  });

  it('shows the success rate, per type, and why transactions failed', async () => {
    setup();

    const card = within(await screen.findByRole('region', { name: 'Success rate' }));
    expect(card.getByText('94.3%')).toBeTruthy();
    expect(card.getByText('33 of 35 finished transactions')).toBeTruthy();
    expect(card.getByText('Withdrawals')).toBeTruthy();
    expect(card.getByText('90%')).toBeTruthy();
    // Only the reasons that happened, each with its count.
    expect(card.getByText('2 of 35 failed')).toBeTruthy();
    expect(card.getByText('Not enough balance').closest('li')?.textContent).toBe(
      'Not enough balance2',
    );
    expect(card.queryByText('Different currencies')).toBeNull();
  });

  it('charts one currency at a time, with the numbers in a table', async () => {
    setup();
    const chart = within(await screen.findByRole('region', { name: 'Money in and out' }));

    // Euro comes first, A–Z like the currency cards; the table has the exact amounts.
    await userEvent.click(await chart.findByText('Show the numbers'));
    expect(chart.getByRole('row', { name: /8 Dec €11,366\.20 €4,606\.75/ })).toBeTruthy();
    expect(chart.getByRole('button', { name: 'EUR' }).getAttribute('aria-pressed')).toBe('true');

    await userEvent.click(chart.getByRole('button', { name: 'TRY' }));
    expect(
      chart.getByRole('row', { name: /8 Dec ₺750\.00 ₺120\.25 ₺80\.50 5 \(1 failed\)/ }),
    ).toBeTruthy();
    expect(chart.getByRole('button', { name: 'TRY' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('asks for weekly numbers when "Weekly" is chosen', async () => {
    const { requests } = setup();
    await screen.findByRole('region', { name: 'Money in and out' });

    await userEvent.click(screen.getByRole('button', { name: 'Weekly' }));

    await waitFor(() => expect(requests()).toContain('periodic?period=week'));
  });

  it('sends the range of a preset to every report', async () => {
    const { requests } = setup();
    await screen.findByRole('region', { name: 'Success rate' });

    await userEvent.click(screen.getByRole('button', { name: 'Last 7 days' }));

    const today = new Date().toISOString().slice(0, 10);
    const range = `from=${addDays(today, -6)}&to=${today}`;
    await waitFor(() =>
      expect(requests()).toEqual(
        expect.arrayContaining([
          `summary?${range}`,
          `periodic?period=day&${range}`,
          `status?${range}`,
        ]),
      ),
    );
    expect(screen.getByRole('button', { name: 'Last 7 days' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('explains a start after the end and asks nothing', async () => {
    const { requests } = setup('/reports?from=2026-12-09&to=2026-12-01');

    expect(await screen.findByText('The start must be on or before the end.')).toBeTruthy();
    expect(requests()).toEqual([]);
  });

  it('asks every report for the range picked in the calendar', async () => {
    // A November range in the URL: the calendar opens on November, whatever today is.
    const { requests } = setup('/reports?from=2026-11-01&to=2026-11-30');
    await screen.findByRole('region', { name: 'Success rate' });

    await userEvent.click(screen.getByRole('button', { name: /^Dates/ }));
    await userEvent.click(screen.getByRole('button', { name: /, 2 November 2026/ }));
    await userEvent.click(screen.getByRole('button', { name: /, 6 November 2026/ }));

    const range = 'from=2026-11-02&to=2026-11-06';
    await waitFor(() =>
      expect(requests()).toEqual(
        expect.arrayContaining([
          `summary?${range}`,
          `periodic?period=day&${range}`,
          `status?${range}`,
        ]),
      ),
    );
    expect(screen.getByText('Every account at the bank · 2 Nov 2026 – 6 Nov 2026')).toBeTruthy();
  });
});
