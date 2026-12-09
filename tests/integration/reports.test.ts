import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, openAccount, postTransaction } from './helpers';

const { db, api } = createTestApp();

afterAll(async () => {
  await db.destroy();
});

// Other test files run at the same time and create transactions dated TODAY.
// To get exact numbers, this file writes its own transactions straight into the
// database, dated in January and February 2020, and every report below asks for
// that range only. (Writing old dates is also the only way to test weeks and months.)
//
// Times are written in Istanbul time (+03:00), the bank's time zone, where days are cut.
// Two of them are at 00:30 in Istanbul, when it's still the day before in UTC.
const RANGE = { from: '2020-01-01', to: '2020-02-29' };

let a: string; // TRY
let b: string; // TRY
let u: string; // USD

type Fixture = {
  at: string; // a moment with its offset, e.g. '2020-01-06T12:00:00+03:00'
  type: 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';
  status: 'SUCCESS' | 'FAILED' | 'PENDING';
  amount: string;
  currency: 'TRY' | 'USD';
  source?: string;
  target?: string;
  failureReason?: string;
  // For SUCCESS: the ledger entries, with the balance after each one.
  entries?: { account: string; direction: 'DEBIT' | 'CREDIT'; balanceAfter: string }[];
};

async function insert(fixture: Fixture): Promise<void> {
  const at = new Date(fixture.at);
  const [transaction] = await db('transactions')
    .insert({
      type: fixture.type,
      status: fixture.status,
      amount: fixture.amount,
      currency: fixture.currency,
      source_account_id: fixture.source ?? null,
      target_account_id: fixture.target ?? null,
      failure_reason: fixture.failureReason ?? null,
      idempotency_key: randomUUID(),
      created_at: at,
      completed_at: fixture.status === 'PENDING' ? null : at,
    })
    .returning('id');

  for (const entry of fixture.entries ?? []) {
    await db('ledger_entries').insert({
      transaction_id: transaction.id,
      account_id: entry.account,
      direction: entry.direction,
      amount: fixture.amount,
      balance_after: entry.balanceAfter,
      created_at: at,
    });
  }
}

beforeAll(async () => {
  a = (await openAccount(api, 'TRY')).id;
  b = (await openAccount(api, 'TRY')).id;
  u = (await openAccount(api, 'USD')).id;

  // prettier-ignore
  const fixtures: Fixture[] = [
    // Mon 6 Jan 2020
    { at: '2020-01-06T12:00:00+03:00', type: 'DEPOSIT', status: 'SUCCESS', amount: '100', currency: 'TRY', target: a,
      entries: [{ account: a, direction: 'CREDIT', balanceAfter: '100' }] },
    { at: '2020-01-06T13:00:00+03:00', type: 'DEPOSIT', status: 'SUCCESS', amount: '200', currency: 'USD', target: u,
      entries: [{ account: u, direction: 'CREDIT', balanceAfter: '200' }] },
    // Tue 7 Jan 2020. The first one at 00:30 in Istanbul = Mon 6 Jan 21:30 in UTC.
    { at: '2020-01-07T00:30:00+03:00', type: 'WITHDRAWAL', status: 'SUCCESS', amount: '30', currency: 'TRY', source: a,
      entries: [{ account: a, direction: 'DEBIT', balanceAfter: '70' }] },
    { at: '2020-01-07T13:00:00+03:00', type: 'TRANSFER', status: 'SUCCESS', amount: '20', currency: 'TRY', source: a, target: b,
      entries: [{ account: a, direction: 'DEBIT', balanceAfter: '50' }, { account: b, direction: 'CREDIT', balanceAfter: '20' }] },
    { at: '2020-01-07T14:00:00+03:00', type: 'WITHDRAWAL', status: 'FAILED', amount: '500', currency: 'TRY', source: a,
      failureReason: 'INSUFFICIENT_FUNDS' },
    // Mon 13 Jan 2020 (the next week). The first one at 00:30 in Istanbul = Sun 12 Jan in UTC,
    // which would still be the week before.
    { at: '2020-01-13T00:30:00+03:00', type: 'DEPOSIT', status: 'SUCCESS', amount: '50', currency: 'TRY', target: b,
      entries: [{ account: b, direction: 'CREDIT', balanceAfter: '70' }] },
    { at: '2020-01-13T13:00:00+03:00', type: 'TRANSFER', status: 'FAILED', amount: '10', currency: 'TRY', source: a, target: u,
      failureReason: 'CURRENCY_MISMATCH' },
    // Mon 3 Feb 2020 (the next month)
    { at: '2020-02-03T12:00:00+03:00', type: 'WITHDRAWAL', status: 'SUCCESS', amount: '40', currency: 'USD', source: u,
      entries: [{ account: u, direction: 'DEBIT', balanceAfter: '160' }] },
    { at: '2020-02-03T13:00:00+03:00', type: 'DEPOSIT', status: 'PENDING', amount: '5', currency: 'TRY', target: a },
  ];
  for (const fixture of fixtures) {
    await insert(fixture);
  }
  // Keep the rule "balance = sum of the ledger" true for these accounts too.
  await db('accounts').where({ id: a }).update({ balance: '50' });
  await db('accounts').where({ id: b }).update({ balance: '70' });
  await db('accounts').where({ id: u }).update({ balance: '160' });
});

function report(path: string, query: Record<string, string> = {}) {
  return api.get(`/api/reports/${path}`).query(query);
}

describe('GET /api/reports/summary', () => {
  it('totals money in and out per currency, SUCCESS only', async () => {
    const res = await report('summary', RANGE);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ...RANGE,
      data: [
        {
          currency: 'TRY',
          totalIn: '150.00', // deposits 100 + 50
          totalOut: '30.00', // the failed 500 does not count
          net: '120.00',
          transferTotal: '20.00', // inside the bank: not "in" or "out"
          depositCount: 2,
          withdrawalCount: 1,
          transferCount: 1,
        },
        {
          currency: 'USD',
          totalIn: '200.00',
          totalOut: '40.00',
          net: '160.00',
          transferTotal: '0.00',
          depositCount: 1,
          withdrawalCount: 1,
          transferCount: 0,
        },
      ],
    });
  });

  it('can be limited to a shorter range', async () => {
    const res = await report('summary', { from: '2020-01-07', to: '2020-01-07' });

    expect(res.body.data).toEqual([
      expect.objectContaining({ currency: 'TRY', totalOut: '30.00' }),
    ]);
  });
});

describe('days are Istanbul days', () => {
  // The 30.00 withdrawal happened at 00:30 on 7 Jan in Istanbul: 6 Jan 21:30 in UTC.
  // A bank clerk in Istanbul did it on the 7th, so that's the day it belongs to.
  it('a transaction at 00:30 Istanbul time is counted on that Istanbul day', async () => {
    const on7th = await report('summary', { from: '2020-01-07', to: '2020-01-07' });
    const on6th = await report('summary', { from: '2020-01-06', to: '2020-01-06' });

    expect(on7th.body.data).toEqual([
      expect.objectContaining({ currency: 'TRY', withdrawalCount: 1, totalOut: '30.00' }),
    ]);
    expect(on6th.body.data).toContainEqual(
      expect.objectContaining({ currency: 'TRY', withdrawalCount: 0, totalOut: '0.00' }),
    );
  });
});

describe('GET /api/reports/periodic', () => {
  it('daily (the default)', async () => {
    const res = await report('periodic', RANGE);

    expect(res.body.period).toBe('day');
    expect(
      res.body.data.map((r: Record<string, unknown>) => [
        r.period,
        r.currency,
        r.transactionCount,
        r.successCount,
        r.failedCount,
        r.totalIn,
        r.totalOut,
        r.transferTotal,
      ]),
    ).toEqual([
      ['2020-01-06', 'TRY', 1, 1, 0, '100.00', '0.00', '0.00'],
      ['2020-01-06', 'USD', 1, 1, 0, '200.00', '0.00', '0.00'],
      ['2020-01-07', 'TRY', 3, 2, 1, '0.00', '30.00', '20.00'],
      ['2020-01-13', 'TRY', 2, 1, 1, '50.00', '0.00', '0.00'],
      ['2020-02-03', 'TRY', 1, 0, 0, '0.00', '0.00', '0.00'], // only the PENDING one
      ['2020-02-03', 'USD', 1, 1, 0, '0.00', '40.00', '0.00'],
    ]);
  });

  it('weekly: weeks start on Monday', async () => {
    const res = await report('periodic', { ...RANGE, period: 'week' });

    expect(
      res.body.data.map((r: Record<string, unknown>) => [r.period, r.currency, r.transactionCount]),
    ).toEqual([
      ['2020-01-06', 'TRY', 4],
      ['2020-01-06', 'USD', 1],
      ['2020-01-13', 'TRY', 2],
      ['2020-02-03', 'TRY', 1],
      ['2020-02-03', 'USD', 1],
    ]);
  });

  it('monthly', async () => {
    const res = await report('periodic', { ...RANGE, period: 'month' });

    expect(res.body.data).toEqual([
      {
        period: '2020-01-01',
        currency: 'TRY',
        transactionCount: 6,
        successCount: 4,
        failedCount: 2,
        totalIn: '150.00',
        totalOut: '30.00',
        transferTotal: '20.00',
      },
      expect.objectContaining({ period: '2020-01-01', currency: 'USD', totalIn: '200.00' }),
      expect.objectContaining({ period: '2020-02-01', currency: 'TRY', transactionCount: 1 }),
      expect.objectContaining({ period: '2020-02-01', currency: 'USD', totalOut: '40.00' }),
    ]);
  });
});

describe('GET /api/reports/status', () => {
  it('counts success, failure and pending, with the success rate', async () => {
    const res = await report('status', RANGE);

    expect(res.body).toEqual({
      ...RANGE,
      overall: { total: 9, success: 6, failed: 2, pending: 1, successRate: 75 },
      byType: [
        { type: 'DEPOSIT', total: 4, success: 3, failed: 0, pending: 1, successRate: 100 },
        { type: 'WITHDRAWAL', total: 3, success: 2, failed: 1, pending: 0, successRate: 66.67 },
        { type: 'TRANSFER', total: 2, success: 1, failed: 1, pending: 0, successRate: 50 },
      ],
      failureReasons: [
        { reason: 'CURRENCY_MISMATCH', count: 1 },
        { reason: 'INSUFFICIENT_FUNDS', count: 1 },
      ],
    });
  });

  it('lists every type even with no transactions, with a null success rate', async () => {
    const res = await report('status', { from: '2020-02-03', to: '2020-02-03' });

    expect(res.body.byType).toContainEqual({
      type: 'TRANSFER',
      total: 0,
      success: 0,
      failed: 0,
      pending: 0,
      successRate: null,
    });
  });
});

describe('GET /api/reports/accounts/:id', () => {
  it('shows opening balance, money in and out, and closing balance', async () => {
    const res = await report(`accounts/${a}`, { from: '2020-01-07', to: '2020-01-31' });

    expect(res.body).toEqual({
      accountId: a,
      currency: 'TRY',
      from: '2020-01-07',
      to: '2020-01-31',
      openingBalance: '100.00', // after the deposit on 6 Jan
      totalIn: '0.00',
      totalOut: '50.00',
      closingBalance: '50.00', // 100 + 0 - 50
      movements: [
        { type: 'TRANSFER', direction: 'DEBIT', count: 1, total: '20.00' },
        { type: 'WITHDRAWAL', direction: 'DEBIT', count: 1, total: '30.00' },
      ],
    });
  });

  it('without a range: from the very first movement until now', async () => {
    const res = await report(`accounts/${b}`);

    expect(res.body).toMatchObject({
      openingBalance: '0.00',
      totalIn: '70.00',
      totalOut: '0.00',
      closingBalance: '70.00',
    });
  });

  it('works with real transactions made through the API', async () => {
    const account = (await openAccount(api)).id;
    const other = (await openAccount(api)).id;
    await postTransaction(api, 'deposit', { accountId: account, amount: '100' });
    await postTransaction(api, 'withdraw', { accountId: account, amount: '30' });
    await postTransaction(api, 'transfer', {
      sourceAccountId: account,
      targetAccountId: other,
      amount: '20',
    });
    await postTransaction(api, 'transfer', {
      sourceAccountId: other,
      targetAccountId: account,
      amount: '5',
    });

    const res = await report(`accounts/${account}`);
    const balance = (await api.get(`/api/accounts/${account}`)).body.balance;

    expect(res.body).toMatchObject({
      totalIn: '105.00',
      totalOut: '50.00',
      closingBalance: '55.00',
    });
    expect(res.body.closingBalance).toBe(balance); // the ledger agrees with the stored balance
  });

  it('returns 404 for an unknown account', async () => {
    const res = await report(`accounts/${randomUUID()}`);

    expect(res.status).toBe(404);
  });
});

describe('validation', () => {
  it.each([
    ['summary', { from: '2020-02-01', to: '2020-01-01' }],
    ['summary', { from: '01.01.2020' }],
    ['periodic', { period: 'year' }],
    ['periodic', { period: "day', created_at) --" }],
    ['status', { to: '2020-13-01' }],
  ])('GET /api/reports/%s with %j returns 400', async (path, query) => {
    const res = await report(path, query);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
