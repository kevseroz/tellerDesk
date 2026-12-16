import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createTestApp, openAccount, postTransaction } from './helpers';

const { db, api, adminApi } = createTestApp();

afterAll(async () => {
  await db.destroy();
});

async function balanceOf(accountId: string): Promise<string> {
  const res = await api.get(`/api/accounts/${accountId}`);
  return res.body.balance;
}

// Read straight from the database: what really happened to the accounts.
function ledgerOf(transactionId: string) {
  return db('ledger_entries')
    .where({ transaction_id: transactionId })
    .orderBy('id')
    .select('account_id', 'direction', 'amount', 'balance_after');
}

async function fundedAccount(amount: string, currency = 'TRY') {
  const account = await openAccount(api, currency);
  await postTransaction(api, 'deposit', { accountId: account.id, amount });
  return account;
}

describe('POST /api/transactions/deposit', () => {
  it('adds money and writes one CREDIT ledger entry', async () => {
    const account = await openAccount(api);

    const res = await postTransaction(api, 'deposit', { accountId: account.id, amount: '100.50' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      referenceNo: expect.stringMatching(/^TRX-\d{8}-\d{8}$/),
      type: 'DEPOSIT',
      status: 'SUCCESS',
      amount: '100.50',
      currency: 'TRY',
      sourceAccountId: null,
      targetAccountId: account.id,
      failureReason: null,
      completedAt: expect.any(String),
    });
    expect(res.headers.location).toBe(`/api/transactions/${res.body.referenceNo}`);
    expect(await balanceOf(account.id)).toBe('100.50');
    expect(await ledgerOf(res.body.id)).toEqual([
      {
        account_id: account.id,
        direction: 'CREDIT',
        amount: '100.5000',
        balance_after: '100.5000',
      },
    ]);
  });

  it('fails on a passive account and records the attempt as FAILED', async () => {
    const account = await openAccount(api);
    await adminApi.patch(`/api/accounts/${account.id}/status`).send({ status: 'PASSIVE' });

    const res = await postTransaction(api, 'deposit', { accountId: account.id, amount: '10' });

    expect(res.status).toBe(422);
    expect(res.body.error).toEqual({
      code: 'TARGET_ACCOUNT_PASSIVE',
      message: 'Target account is passive and cannot receive money',
      details: { referenceNo: expect.stringMatching(/^TRX-/) },
    });

    const stored = await api.get(`/api/transactions/${res.body.error.details.referenceNo}`);
    expect(stored.body).toMatchObject({
      status: 'FAILED',
      failureReason: 'TARGET_ACCOUNT_PASSIVE',
    });
    expect(await ledgerOf(stored.body.id)).toEqual([]); // no money moved
    expect(await balanceOf(account.id)).toBe('0.00');
  });
});

describe('POST /api/transactions/withdraw', () => {
  it('takes money out and writes one DEBIT ledger entry', async () => {
    const account = await fundedAccount('100');

    const res = await postTransaction(api, 'withdraw', { accountId: account.id, amount: '40.25' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ type: 'WITHDRAWAL', status: 'SUCCESS', amount: '40.25' });
    expect(await balanceOf(account.id)).toBe('59.75');
    expect(await ledgerOf(res.body.id)).toEqual([
      { account_id: account.id, direction: 'DEBIT', amount: '40.2500', balance_after: '59.7500' },
    ]);
  });

  it('can take out the whole balance', async () => {
    const account = await fundedAccount('50');

    const res = await postTransaction(api, 'withdraw', { accountId: account.id, amount: '50.00' });

    expect(res.status).toBe(201);
    expect(await balanceOf(account.id)).toBe('0.00');
  });

  it('fails with INSUFFICIENT_FUNDS and leaves the balance unchanged', async () => {
    const account = await fundedAccount('50');

    const res = await postTransaction(api, 'withdraw', { accountId: account.id, amount: '50.01' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INSUFFICIENT_FUNDS');
    expect(await balanceOf(account.id)).toBe('50.00');

    const stored = await api.get(`/api/transactions/${res.body.error.details.referenceNo}`);
    expect(stored.body).toMatchObject({ status: 'FAILED', failureReason: 'INSUFFICIENT_FUNDS' });
  });
});

describe('POST /api/transactions/transfer', () => {
  it('moves money between two accounts with a DEBIT and a CREDIT entry', async () => {
    const source = await fundedAccount('100');
    const target = await openAccount(api);

    const res = await postTransaction(api, 'transfer', {
      sourceAccountId: source.id,
      targetAccountId: target.id,
      amount: '30',
      description: 'Rent',
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      type: 'TRANSFER',
      status: 'SUCCESS',
      amount: '30.00',
      sourceAccountId: source.id,
      targetAccountId: target.id,
      description: 'Rent',
    });
    expect(await balanceOf(source.id)).toBe('70.00');
    expect(await balanceOf(target.id)).toBe('30.00');
    expect(await ledgerOf(res.body.id)).toEqual([
      { account_id: source.id, direction: 'DEBIT', amount: '30.0000', balance_after: '70.0000' },
      { account_id: target.id, direction: 'CREDIT', amount: '30.0000', balance_after: '30.0000' },
    ]);
  });

  it('fails when the source account is passive', async () => {
    const source = await fundedAccount('100');
    const target = await openAccount(api);
    await adminApi.patch(`/api/accounts/${source.id}/status`).send({ status: 'PASSIVE' });

    const res = await postTransaction(api, 'transfer', {
      sourceAccountId: source.id,
      targetAccountId: target.id,
      amount: '10',
    });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('SOURCE_ACCOUNT_PASSIVE');
    expect(await balanceOf(source.id)).toBe('100.00');
  });

  it('fails when the currencies are different', async () => {
    const source = await fundedAccount('100', 'TRY');
    const target = await openAccount(api, 'USD');

    const res = await postTransaction(api, 'transfer', {
      sourceAccountId: source.id,
      targetAccountId: target.id,
      amount: '10',
    });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('CURRENCY_MISMATCH');
    expect(await balanceOf(target.id)).toBe('0.00');
  });

  it('returns 400 for a transfer to the same account', async () => {
    const account = await fundedAccount('100');

    const res = await postTransaction(api, 'transfer', {
      sourceAccountId: account.id,
      targetAccountId: account.id,
      amount: '10',
    });

    expect(res.status).toBe(400);
  });

  it('returns 404 for an unknown account and records nothing', async () => {
    const source = await fundedAccount('100');
    const key = randomUUID();

    const res = await postTransaction(
      api,
      'transfer',
      { sourceAccountId: source.id, targetAccountId: randomUUID(), amount: '10' },
      key,
    );

    expect(res.status).toBe(404);
    expect(await db('transactions').where({ idempotency_key: key })).toEqual([]);
  });
});

describe('input validation', () => {
  it.each([['0'], ['-5'], ['10.123'], ['abc'], [''], ['1234567890123456'], [10]])(
    'rejects the amount %j with 400',
    async (amount) => {
      const account = await openAccount(api);

      const res = await postTransaction(api, 'deposit', { accountId: account.id, amount });

      expect(res.status).toBe(400);
    },
  );

  it('returns 400 when the Idempotency-Key header is missing', async () => {
    const account = await openAccount(api);

    const res = await api
      .post('/api/transactions/deposit')
      .send({ accountId: account.id, amount: '10' });

    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { path: 'idempotency-key', message: 'Idempotency-Key header is required' },
    ]);
  });
});

describe('Idempotency-Key', () => {
  it('moves the money only once when the same request is sent twice', async () => {
    const account = await openAccount(api);
    const key = randomUUID();
    const body = { accountId: account.id, amount: '25' };

    const first = await postTransaction(api, 'deposit', body, key);
    const second = await postTransaction(api, 'deposit', body, key);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(second.body.id).toBe(first.body.id);
    expect(await balanceOf(account.id)).toBe('25.00'); // not 50.00
  });

  it('answers a repeated FAILED request with the same error', async () => {
    const account = await fundedAccount('10');
    const key = randomUUID();
    const body = { accountId: account.id, amount: '20' };

    const first = await postTransaction(api, 'withdraw', body, key);
    const second = await postTransaction(api, 'withdraw', body, key);

    expect(first.status).toBe(422);
    expect(second.status).toBe(422);
    expect(second.body).toEqual(first.body);
    expect(await db('transactions').where({ idempotency_key: key })).toHaveLength(1);
  });

  it('rejects the same key with a different request', async () => {
    const account = await openAccount(api);
    const key = randomUUID();

    await postTransaction(api, 'deposit', { accountId: account.id, amount: '25' }, key);
    const res = await postTransaction(api, 'deposit', { accountId: account.id, amount: '99' }, key);

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await balanceOf(account.id)).toBe('25.00');
  });
});

describe('GET /api/transactions/:referenceNo', () => {
  it('returns the transaction with its ledger entries', async () => {
    const source = await fundedAccount('100');
    const target = await openAccount(api);
    const created = await postTransaction(api, 'transfer', {
      sourceAccountId: source.id,
      targetAccountId: target.id,
      amount: '30',
    });

    const res = await api.get(`/api/transactions/${created.body.referenceNo}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ...created.body,
      entries: [
        {
          accountId: source.id,
          direction: 'DEBIT',
          amount: '30.00',
          balanceAfter: '70.00',
          createdAt: expect.any(String),
        },
        {
          accountId: target.id,
          direction: 'CREDIT',
          amount: '30.00',
          balanceAfter: '30.00',
          createdAt: expect.any(String),
        },
      ],
    });
  });

  it('a FAILED transaction has no ledger entries', async () => {
    const account = await openAccount(api);
    const failed = await postTransaction(api, 'withdraw', { accountId: account.id, amount: '5' });

    const res = await api.get(`/api/transactions/${failed.body.error.details.referenceNo}`);

    expect(res.body).toMatchObject({ status: 'FAILED', entries: [] });
  });

  it('returns 404 for an unknown reference number', async () => {
    const res = await api.get('/api/transactions/TRX-20261207-99999999');

    expect(res.status).toBe(404);
  });

  it('returns 400 for a badly formed reference number', async () => {
    const res = await api.get('/api/transactions/abc');

    expect(res.status).toBe(400);
  });
});
