import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, uniqueEmail } from './helpers';

const { db, api } = createTestApp();

let customerId: string;

beforeAll(async () => {
  const res = await api
    .post('/api/customers')
    .send({ fullName: 'Mehmet Demir', email: uniqueEmail() });
  customerId = res.body.id;
});

afterAll(async () => {
  await db.destroy();
});

async function openAccount(body: Record<string, unknown> = {}) {
  const res = await api.post(`/api/customers/${customerId}/accounts`).send(body);
  expect(res.status).toBe(201);
  return res.body;
}

describe('POST /api/customers/:customerId/accounts', () => {
  it('opens an ACTIVE TRY account with a zero balance by default', async () => {
    const res = await api.post(`/api/customers/${customerId}/accounts`);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      customerId,
      accountNumber: expect.stringMatching(/^\d{10}$/),
      currency: 'TRY',
      balance: '0.00',
      status: 'ACTIVE',
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect(res.headers.location).toBe(`/api/accounts/${res.body.id}`);
  });

  it('ignores a balance sent by the client: money only comes in by deposit', async () => {
    const account = await openAccount({ currency: 'EUR', balance: '1000000' });

    expect(account.currency).toBe('EUR');
    expect(account.balance).toBe('0.00');
  });

  it('returns 400 for an unsupported currency', async () => {
    const res = await api.post(`/api/customers/${customerId}/accounts`).send({ currency: 'XYZ' });

    expect(res.status).toBe(400);
  });

  it('returns 404 when the customer does not exist', async () => {
    const res = await api.post(`/api/customers/${randomUUID()}/accounts`).send({});

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Customer not found');
  });
});

describe('GET /api/customers/:customerId/accounts', () => {
  it('lists all accounts of a customer (one customer, many accounts)', async () => {
    const owner = await api
      .post('/api/customers')
      .send({ fullName: 'Zeynep Arslan', email: uniqueEmail() });
    const ownerId = owner.body.id;

    const tryAccount = await api
      .post(`/api/customers/${ownerId}/accounts`)
      .send({ currency: 'TRY' });
    const usdAccount = await api
      .post(`/api/customers/${ownerId}/accounts`)
      .send({ currency: 'USD' });
    const secondTry = await api
      .post(`/api/customers/${ownerId}/accounts`)
      .send({ currency: 'TRY' });

    const res = await api.get(`/api/customers/${ownerId}/accounts`);

    expect(res.status).toBe(200);
    expect(res.body.data.map((a: { id: string }) => a.id)).toEqual([
      tryAccount.body.id,
      usdAccount.body.id,
      secondTry.body.id,
    ]);
    const numbers = res.body.data.map((a: { accountNumber: string }) => a.accountNumber);
    expect(new Set(numbers).size).toBe(3); // every account has its own number
  });

  it('returns 404 when the customer does not exist', async () => {
    const res = await api.get(`/api/customers/${randomUUID()}/accounts`);

    expect(res.status).toBe(404);
  });
});

describe('GET /api/accounts/:id', () => {
  it('returns the account details with the balance', async () => {
    const account = await openAccount();

    const res = await api.get(`/api/accounts/${account.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(account);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await api.get(`/api/accounts/${randomUUID()}`);

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Account not found');
  });
});

describe('GET /api/accounts/by-number/:accountNumber', () => {
  it('finds an account by its 10-digit number', async () => {
    const account = await openAccount({ currency: 'EUR' });

    const res = await api.get(`/api/accounts/by-number/${account.accountNumber}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(account);
  });

  it('returns 404 for a number no account has', async () => {
    const res = await api.get('/api/accounts/by-number/9999999999');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 400 when the number is not 10 digits', async () => {
    const res = await api.get('/api/accounts/by-number/12345');

    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { path: 'accountNumber', message: 'Account number must be 10 digits' },
    ]);
  });
});

describe('PATCH /api/accounts/:id/status', () => {
  it('makes an account PASSIVE and ACTIVE again', async () => {
    const account = await openAccount();

    const passive = await api
      .patch(`/api/accounts/${account.id}/status`)
      .send({ status: 'PASSIVE' });
    expect(passive.status).toBe(200);
    expect(passive.body.status).toBe('PASSIVE');

    const active = await api.patch(`/api/accounts/${account.id}/status`).send({ status: 'ACTIVE' });
    expect(active.body.status).toBe('ACTIVE');
  });

  it('returns 400 for an unknown status', async () => {
    const account = await openAccount();

    const res = await api.patch(`/api/accounts/${account.id}/status`).send({ status: 'CLOSED' });

    expect(res.status).toBe(400);
  });

  it('returns 404 for an unknown account', async () => {
    const res = await api.patch(`/api/accounts/${randomUUID()}/status`).send({ status: 'PASSIVE' });

    expect(res.status).toBe(404);
  });
});
