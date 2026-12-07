import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createTestApp, openAccount, postTransaction } from './helpers';

// These tests send many requests AT THE SAME TIME (Promise.all) to the real app
// and the real Postgres. They only check the final state (counts, balances, ledger),
// never timing, so they are not flaky: the result must be the same on every run.

const { db, api } = createTestApp();

// Every account created here, for the ledger check at the end.
const accountIds: string[] = [];

afterAll(async () => {
  await db.destroy();
});

async function fundedAccount(amount: string): Promise<string> {
  const account = await openAccount(api);
  accountIds.push(account.id);
  if (amount !== '0') {
    await postTransaction(api, 'deposit', { accountId: account.id, amount });
  }
  return account.id;
}

async function balanceOf(accountId: string): Promise<string> {
  const res = await api.get(`/api/accounts/${accountId}`);
  return res.body.balance;
}

function statusCounts(responses: { status: number }[]): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const res of responses) {
    counts[res.status] = (counts[res.status] ?? 0) + 1;
  }
  return counts;
}

// The normal run takes about 1 second. The long timeout is for a BROKEN version:
// deadlocks make it slow, and then the test should fail with a clear message
// like "{ 201: 11, 500: 89 }" instead of "timed out after 5000ms".
describe('concurrency', { timeout: 60_000 }, () => {
  it('20 parallel withdrawals of 10 from 100: exactly 10 succeed, balance ends at 0', async () => {
    const accountId = await fundedAccount('100');

    const responses = await Promise.all(
      Array.from({ length: 20 }, () =>
        postTransaction(api, 'withdraw', { accountId, amount: '10' }),
      ),
    );

    // Without locking, several requests would read "100" at the same time,
    // all pass the balance check, and the balance would go wrong.
    expect(statusCounts(responses)).toEqual({ 201: 10, 422: 10 });
    for (const res of responses.filter((r) => r.status === 422)) {
      expect(res.body.error.code).toBe('INSUFFICIENT_FUNDS');
    }
    expect(await balanceOf(accountId)).toBe('0.00');

    // Each withdrawal saw the result of the one before it: the balances after
    // each step are exactly 90, 80, ..., 0, with no value twice.
    const debits = await db('ledger_entries')
      .where({ account_id: accountId, direction: 'DEBIT' })
      .select('balance_after');
    const balancesAfter = debits.map((d) => Number(d.balance_after)).sort((a, b) => b - a);
    expect(balancesAfter).toEqual([90, 80, 70, 60, 50, 40, 30, 20, 10, 0]);
  });

  it('50 transfers A->B and 50 transfers B->A at the same time: no deadlock, no money lost', async () => {
    const a = await fundedAccount('1000');
    const b = await fundedAccount('1000');

    // Mixed in one list, so both directions really run at the same time.
    const requests = Array.from({ length: 100 }, (_, i) =>
      i % 2 === 0
        ? postTransaction(api, 'transfer', { sourceAccountId: a, targetAccountId: b, amount: '10' })
        : postTransaction(api, 'transfer', {
            sourceAccountId: b,
            targetAccountId: a,
            amount: '10',
          }),
    );
    const responses = await Promise.all(requests);

    // A deadlock would make Postgres abort one transaction -> a 500 here.
    expect(statusCounts(responses)).toEqual({ 201: 100 });
    expect(await balanceOf(a)).toBe('1000.00');
    expect(await balanceOf(b)).toBe('1000.00');
  });

  it('transfers in a circle A->B, B->C, C->A at the same time: no deadlock', async () => {
    const a = await fundedAccount('500');
    const b = await fundedAccount('500');
    const c = await fundedAccount('500');
    const pairs = [
      [a, b],
      [b, c],
      [c, a],
    ];

    const responses = await Promise.all(
      Array.from({ length: 60 }, (_, i) => {
        const [sourceAccountId, targetAccountId] = pairs[i % 3];
        return postTransaction(api, 'transfer', { sourceAccountId, targetAccountId, amount: '5' });
      }),
    );

    expect(statusCounts(responses)).toEqual({ 201: 60 });
    // Every account sent 20 x 5 and received 20 x 5.
    expect([await balanceOf(a), await balanceOf(b), await balanceOf(c)]).toEqual([
      '500.00',
      '500.00',
      '500.00',
    ]);
  });

  it('the same Idempotency-Key sent 5 times at once moves the money only once', async () => {
    const accountId = await fundedAccount('0');
    const key = randomUUID();

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        postTransaction(api, 'deposit', { accountId, amount: '30' }, key),
      ),
    );

    // One request does the work. The others get the same result (201, replay),
    // or 409 if they arrive while the first one is still running.
    for (const res of responses) {
      expect([201, 409]).toContain(res.status);
    }
    expect(await db('transactions').where({ idempotency_key: key })).toHaveLength(1);
    expect(await balanceOf(accountId)).toBe('30.00');
  });

  it('afterwards, every balance equals the sum of its ledger entries', async () => {
    // The ledger is the source of truth; the balance is a cached copy.
    // Credits minus debits must give exactly the stored balance, for every account.
    const mismatches = await db('accounts as a')
      .leftJoin('ledger_entries as l', 'l.account_id', 'a.id')
      .whereIn('a.id', accountIds)
      .groupBy('a.id', 'a.balance')
      .havingRaw(
        `a.balance <> COALESCE(SUM(CASE WHEN l.direction = 'CREDIT' THEN l.amount ELSE -l.amount END), 0)`,
      )
      .select('a.id');

    expect(accountIds.length).toBeGreaterThan(0);
    expect(mismatches).toEqual([]);

    // And nothing got stuck half-way.
    const stuck = await db('transactions')
      .where({ status: 'PENDING' })
      .where((q) =>
        q.whereIn('source_account_id', accountIds).orWhereIn('target_account_id', accountIds),
      );
    expect(stuck).toEqual([]);
  });
});
