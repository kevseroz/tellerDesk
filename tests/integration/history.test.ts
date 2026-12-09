import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, openAccount, postTransaction } from './helpers';

const { db, api } = createTestApp();

afterAll(async () => {
  await db.destroy();
});

// "YYYY-MM-DD" in Istanbul, the bank's time zone, `days` from today.
// (The en-CA locale writes dates as YYYY-MM-DD.)
function istanbulDay(days = 0): string {
  const moment = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(moment);
}

let accountId: string;
let otherId: string;

function history(query: Record<string, string | number> = {}) {
  return api.get(`/api/accounts/${accountId}/transactions`).query(query);
}

function amountsOf(res: { body: { data: { amount: string }[] } }): string[] {
  return res.body.data.map((entry) => entry.amount);
}

// One account with 5 movements, made one after another (so the order is known):
//   +100.00 deposit, +50.50 deposit, -20.00 withdrawal, -30.00 transfer out, +10.00 transfer in
// and 1 failed withdrawal, which must NOT appear (no money moved).
beforeAll(async () => {
  accountId = (await openAccount(api)).id;
  otherId = (await openAccount(api)).id;

  await postTransaction(api, 'deposit', { accountId, amount: '100' });
  await postTransaction(api, 'deposit', { accountId, amount: '50.50' });
  await postTransaction(api, 'withdraw', { accountId, amount: '20' });
  await postTransaction(api, 'transfer', {
    sourceAccountId: accountId,
    targetAccountId: otherId,
    amount: '30',
    description: 'Rent',
  });
  await postTransaction(api, 'transfer', {
    sourceAccountId: otherId,
    targetAccountId: accountId,
    amount: '10',
  });
  await postTransaction(api, 'withdraw', { accountId, amount: '1000' }); // FAILED
});

describe('GET /api/accounts/:id/transactions', () => {
  it('lists the movements newest first, with the balance after each one', async () => {
    const res = await history();

    expect(res.status).toBe(200);
    expect(res.body.pagination).toEqual({ page: 1, pageSize: 20, total: 5, totalPages: 1 });
    expect(res.body.data.map((e: { direction: string }) => e.direction)).toEqual([
      'CREDIT',
      'DEBIT',
      'DEBIT',
      'CREDIT',
      'CREDIT',
    ]);
    expect(amountsOf(res)).toEqual(['10.00', '30.00', '20.00', '50.50', '100.00']);
    expect(res.body.data.map((e: { balanceAfter: string }) => e.balanceAfter)).toEqual([
      '110.50',
      '100.50',
      '130.50',
      '150.50',
      '100.00',
    ]);
  });

  it('shows the reference number, the type and the other account of a transfer', async () => {
    const res = await history({ type: 'TRANSFER', sortOrder: 'asc' });

    expect(res.body.data[0]).toEqual({
      id: expect.any(String),
      referenceNo: expect.stringMatching(/^TRX-\d{8}-\d{8}$/),
      type: 'TRANSFER',
      direction: 'DEBIT',
      amount: '30.00',
      balanceAfter: '100.50',
      currency: 'TRY',
      description: 'Rent',
      counterpartyAccountId: otherId,
      createdAt: expect.any(String),
    });
    expect(res.body.data[1]).toMatchObject({ direction: 'CREDIT', counterpartyAccountId: otherId });
  });

  it('does not list failed attempts (no money moved)', async () => {
    const res = await history({ minAmount: '1000' });

    expect(res.body.data).toEqual([]);
  });

  describe('filters', () => {
    it('by type', async () => {
      expect(amountsOf(await history({ type: 'DEPOSIT' }))).toEqual(['50.50', '100.00']);
      expect(amountsOf(await history({ type: 'WITHDRAWAL' }))).toEqual(['20.00']);
    });

    it('by minimum and maximum amount (both included)', async () => {
      expect(amountsOf(await history({ minAmount: '30' }))).toEqual(['30.00', '50.50', '100.00']);
      expect(amountsOf(await history({ maxAmount: '20' }))).toEqual(['10.00', '20.00']);
      expect(amountsOf(await history({ minAmount: '10', maxAmount: '30' }))).toEqual([
        '10.00',
        '30.00',
        '20.00',
      ]);
    });

    it('by date range: "to" includes the whole day', async () => {
      // Everything was created today. from=today&to=today must find all of it,
      // even though "to=today" means "until the END of today".
      expect(
        (await history({ from: istanbulDay(), to: istanbulDay() })).body.pagination.total,
      ).toBe(5);
      expect((await history({ to: istanbulDay(-1) })).body.pagination.total).toBe(0);
      expect((await history({ from: istanbulDay(1) })).body.pagination.total).toBe(0);
    });

    it('cuts days in Istanbul time: a movement at 00:30 there is on that day', async () => {
      // Written straight into the database: through the API, a movement is always "now".
      const account = (await openAccount(api)).id;
      const at = new Date('2020-03-10T00:30:00+03:00'); // 9 Mar 21:30 in UTC
      const [transaction] = await db('transactions')
        .insert({
          type: 'DEPOSIT',
          status: 'SUCCESS',
          amount: '25',
          currency: 'TRY',
          target_account_id: account,
          idempotency_key: randomUUID(),
          created_at: at,
          completed_at: at,
        })
        .returning('id');
      await db('ledger_entries').insert({
        transaction_id: transaction.id,
        account_id: account,
        direction: 'CREDIT',
        amount: '25',
        balance_after: '25',
        created_at: at,
      });
      await db('accounts').where({ id: account }).update({ balance: '25' }); // = its ledger
      const historyOf = (query: Record<string, string>) =>
        api.get(`/api/accounts/${account}/transactions`).query(query);

      const on10th = await historyOf({ from: '2020-03-10', to: '2020-03-10' });
      const on9th = await historyOf({ from: '2020-03-09', to: '2020-03-09' });

      expect(on10th.body.pagination.total).toBe(1);
      expect(on9th.body.pagination.total).toBe(0);
    });

    it('can combine filters', async () => {
      const res = await history({ type: 'TRANSFER', minAmount: '20', from: istanbulDay() });

      expect(amountsOf(res)).toEqual(['30.00']);
      expect(res.body.pagination.total).toBe(1);
    });
  });

  describe('sorting', () => {
    it('by amount, smallest first', async () => {
      const res = await history({ sortBy: 'amount', sortOrder: 'asc' });

      expect(amountsOf(res)).toEqual(['10.00', '20.00', '30.00', '50.50', '100.00']);
    });

    it('by date, oldest first', async () => {
      const res = await history({ sortOrder: 'asc' });

      expect(amountsOf(res)).toEqual(['100.00', '50.50', '20.00', '30.00', '10.00']);
    });
  });

  describe('pagination', () => {
    it('splits the list into pages with no gaps and no duplicates', async () => {
      const pages = await Promise.all([1, 2, 3].map((page) => history({ page, pageSize: 2 })));

      expect(pages.map(amountsOf)).toEqual([['10.00', '30.00'], ['20.00', '50.50'], ['100.00']]);
      expect(pages[2].body.pagination).toEqual({ page: 3, pageSize: 2, total: 5, totalPages: 3 });
    });

    it('returns an empty page after the last one, with the right total', async () => {
      const res = await history({ page: 4, pageSize: 2 });

      expect(res.body.data).toEqual([]);
      expect(res.body.pagination.total).toBe(5);
    });
  });

  it('returns an empty list for an account with no movements', async () => {
    const empty = await openAccount(api);

    const res = await api.get(`/api/accounts/${empty.id}/transactions`);

    expect(res.body).toEqual({
      data: [],
      pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    });
  });

  it('returns 404 for an unknown account', async () => {
    const res = await api.get(`/api/accounts/${randomUUID()}/transactions`);

    expect(res.status).toBe(404);
  });

  it.each<[Record<string, string | number>, string]>([
    [{ sortBy: 'balance_after' }, 'sort field that is not allowed'],
    [{ sortBy: 'amount; DROP TABLE accounts' }, 'SQL in the sort field'],
    [{ sortOrder: 'sideways' }, 'unknown sort order'],
    [{ type: 'PAYMENT' }, 'unknown type'],
    [{ from: '07.12.2026' }, 'date in the wrong format'],
    [{ from: '2026-02-30' }, 'a day that does not exist'],
    [{ from: '2026-12-08', to: '2026-12-01' }, '"from" after "to"'],
    [{ minAmount: 'abc' }, 'amount that is not a number'],
    [{ minAmount: '50', maxAmount: '10' }, 'minAmount greater than maxAmount'],
    [{ pageSize: 101 }, 'page size over the maximum'],
    [{ page: 0 }, 'page 0'],
  ])('returns 400 for %j (%s)', async (query) => {
    const res = await history(query);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
