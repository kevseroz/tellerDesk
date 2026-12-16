import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccountRepository } from '../../src/modules/accounts/account.repository';
import { AccountService } from '../../src/modules/accounts/account.service';
import { AuditRepository } from '../../src/modules/audit/audit.repository';
import { AuditService } from '../../src/modules/audit/audit.service';
import { CustomerRepository } from '../../src/modules/customers/customer.repository';
import { CustomerService } from '../../src/modules/customers/customer.service';
import { LedgerRepository } from '../../src/modules/transactions/ledger.repository';
import { TransactionRepository } from '../../src/modules/transactions/transaction.repository';
import { TransactionService } from '../../src/modules/transactions/transaction.service';
import {
  actAs,
  createStaffUser,
  createTestApp,
  openAccount,
  postTransaction,
  uniqueEmail,
} from './helpers';
import { TEST_ADMIN, TEST_TELLER } from './test-staff';

const { app, db, api, adminApi } = createTestApp();

let tellerId: string;
let adminId: string;

beforeAll(async () => {
  tellerId = (await db('staff_users').where({ email: TEST_TELLER.email }).first()).id;
  adminId = (await db('staff_users').where({ email: TEST_ADMIN.email }).first()).id;
});

afterAll(async () => {
  await db.destroy();
});

// The audit rows about one record, oldest first.
function auditRowsOf(entityId: string) {
  return db('audit_log')
    .where({ entity_id: entityId })
    .orderBy('id')
    .select('actor_id', 'action', 'entity_type', 'details');
}

async function transactionIdOf(referenceNo: string): Promise<string> {
  return (await db('transactions').where({ reference_no: referenceNo }).first()).id;
}

async function fundedAccount(amount: string) {
  const account = await openAccount(api);
  await postTransaction(api, 'deposit', { accountId: account.id, amount });
  return account;
}

describe('every change writes exactly one audit row, in the name of who made it', () => {
  it('adding and editing a customer', async () => {
    const email = uniqueEmail();
    const created = await api.post('/api/customers').send({ fullName: 'Ada Lovelace', email });
    const newEmail = uniqueEmail();
    // fullName is sent with the same value: it isn't listed as a change.
    await api
      .patch(`/api/customers/${created.body.id}`)
      .send({ fullName: 'Ada Lovelace', email: newEmail });

    expect(await auditRowsOf(created.body.id)).toEqual([
      {
        actor_id: tellerId,
        action: 'CUSTOMER_CREATED',
        entity_type: 'CUSTOMER',
        details: { fullName: 'Ada Lovelace', email },
      },
      {
        actor_id: tellerId,
        action: 'CUSTOMER_UPDATED',
        entity_type: 'CUSTOMER',
        details: { fullName: 'Ada Lovelace', changes: { email: { from: email, to: newEmail } } },
      },
    ]);
  });

  it('a customer that is not saved (email taken) writes nothing', async () => {
    const email = uniqueEmail();
    await api.post('/api/customers').send({ fullName: 'First', email });

    const res = await api.post('/api/customers').send({ fullName: 'Second', email });

    expect(res.status).toBe(409);
    const rows = await db('audit_log').whereRaw("details->>'email' = ?", [email]);
    expect(rows).toHaveLength(1); // only the first customer's
  });

  it('opening an account', async () => {
    const customer = await api
      .post('/api/customers')
      .send({ fullName: 'Grace Hopper', email: uniqueEmail() });
    const account = await api
      .post(`/api/customers/${customer.body.id}/accounts`)
      .send({ currency: 'EUR' });

    expect(await auditRowsOf(account.body.id)).toEqual([
      {
        actor_id: tellerId,
        action: 'ACCOUNT_OPENED',
        entity_type: 'ACCOUNT',
        details: {
          accountNumber: account.body.accountNumber,
          currency: 'EUR',
          customerId: customer.body.id,
          customerName: 'Grace Hopper',
        },
      },
    ]);
  });

  it('making an account passive (admin); a refused teller writes nothing', async () => {
    const account = await openAccount(api);

    const refused = await api
      .patch(`/api/accounts/${account.id}/status`)
      .send({ status: 'PASSIVE' });
    await adminApi.patch(`/api/accounts/${account.id}/status`).send({ status: 'PASSIVE' });

    expect(refused.status).toBe(403);
    const rows = await auditRowsOf(account.id);
    expect(rows.map((row) => row.action)).toEqual(['ACCOUNT_OPENED', 'ACCOUNT_STATUS_CHANGED']);
    expect(rows[1]).toMatchObject({
      actor_id: adminId,
      details: { from: 'ACTIVE', to: 'PASSIVE' },
    });
  });

  it('deposit, withdrawal and transfer: one row each', async () => {
    const a = await openAccount(api);
    const b = await openAccount(api);

    const responses = [
      await postTransaction(api, 'deposit', { accountId: a.id, amount: '100' }),
      await postTransaction(api, 'withdraw', { accountId: a.id, amount: '10' }),
      await postTransaction(api, 'transfer', {
        sourceAccountId: a.id,
        targetAccountId: b.id,
        amount: '25.5',
      }),
    ];

    for (const res of responses) {
      expect(res.status).toBe(201);
      expect(await auditRowsOf(res.body.id)).toEqual([
        {
          actor_id: tellerId,
          action: res.body.type,
          entity_type: 'TRANSACTION',
          details: {
            referenceNo: res.body.referenceNo,
            status: 'SUCCESS',
            failureReason: null,
            amount: res.body.amount,
            currency: 'TRY',
            sourceAccountId: res.body.sourceAccountId,
            targetAccountId: res.body.targetAccountId,
          },
        },
      ]);
    }
  });

  it('a failed withdrawal: one row that says it failed and why', async () => {
    const account = await fundedAccount('5');

    const res = await postTransaction(api, 'withdraw', { accountId: account.id, amount: '50' });

    expect(res.status).toBe(422);
    const rows = await auditRowsOf(await transactionIdOf(res.body.error.details.referenceNo));
    expect(rows).toEqual([
      expect.objectContaining({
        actor_id: tellerId,
        action: 'WITHDRAWAL',
        details: expect.objectContaining({
          status: 'FAILED',
          failureReason: 'INSUFFICIENT_FUNDS',
        }),
      }),
    ]);
  });

  it('the same request sent twice (same Idempotency-Key): still one row', async () => {
    const account = await openAccount(api);
    const key = randomUUID();

    const first = await postTransaction(
      api,
      'deposit',
      { accountId: account.id, amount: '7' },
      key,
    );
    const replay = await postTransaction(
      api,
      'deposit',
      { accountId: account.id, amount: '7' },
      key,
    );

    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(await auditRowsOf(first.body.id)).toHaveLength(1);
  });
});

// The services are built here by hand, with an actor id that isn't a staff user. The
// audit row then breaks its foreign key, and everything in its DB transaction must go too.
describe('the audit row is part of the DB transaction of the change', () => {
  const audit = new AuditService(new AuditRepository(db));
  const customers = new CustomerService(db, new CustomerRepository(db), audit);
  const accountRepository = new AccountRepository(db);
  const accounts = new AccountService(db, accountRepository, customers, audit);
  const transactions = new TransactionService(
    db,
    new TransactionRepository(db),
    new LedgerRepository(db),
    accountRepository,
    accounts,
    audit,
  );
  const unknownActor = randomUUID();

  it('a row written inside a DB transaction that is rolled back is gone', async () => {
    const entityId = randomUUID();

    await expect(
      db.transaction(async (trx) => {
        await audit.record(trx, {
          actorId: tellerId,
          action: 'CUSTOMER_CREATED',
          entityType: 'CUSTOMER',
          entityId,
          details: {},
        });
        throw new Error('the change itself failed');
      }),
    ).rejects.toThrow('the change itself failed');

    expect(await auditRowsOf(entityId)).toEqual([]);
  });

  it('no audit row, no customer', async () => {
    const email = uniqueEmail();

    await expect(customers.create({ fullName: 'Nobody', email }, unknownActor)).rejects.toThrow();

    expect(await db('customers').where({ email })).toEqual([]);
  });

  it('no audit row, no money moved', async () => {
    const account = await openAccount(api);

    await expect(
      transactions.deposit({ accountId: account.id, amount: '10' }, randomUUID(), unknownActor),
    ).rejects.toThrow();

    const after = await api.get(`/api/accounts/${account.id}`);
    expect(after.body.balance).toBe('0.00');
    expect(await db('ledger_entries').where({ account_id: account.id })).toEqual([]);
  });
});

describe('GET /api/audit-log', () => {
  // A new teller of its own, so the log can be filtered to exactly this test's rows
  // (other test files write to the same table at the same time).
  let actor: Awaited<ReturnType<typeof createStaffUser>>;
  let accountId: string;
  let customerId: string;

  beforeAll(async () => {
    actor = await createStaffUser(db, { role: 'TELLER' });
    const asActor = await actAs(app, db, actor.id);
    const customer = await asActor
      .post('/api/customers')
      .send({ fullName: 'Logged Customer', email: uniqueEmail() });
    customerId = customer.body.id;
    const account = await asActor.post(`/api/customers/${customerId}/accounts`).send({});
    accountId = account.body.id;
    await postTransaction(asActor, 'deposit', { accountId, amount: '40' });
  });

  it("lists a staff user's actions, newest first, with who did them", async () => {
    const res = await adminApi.get('/api/audit-log').query({ actorId: actor.id });

    expect(res.status).toBe(200);
    expect(res.body.data.map((row: { action: string }) => row.action)).toEqual([
      'DEPOSIT',
      'ACCOUNT_OPENED',
      'CUSTOMER_CREATED',
    ]);
    expect(res.body.data[1]).toEqual({
      id: expect.any(String),
      action: 'ACCOUNT_OPENED',
      entityType: 'ACCOUNT',
      entityId: accountId,
      details: expect.objectContaining({ customerId, customerName: 'Logged Customer' }),
      createdAt: expect.any(String),
      actor: { id: actor.id, fullName: 'Test teller', email: actor.email, role: 'TELLER' },
    });
    expect(res.body.pagination).toEqual({ page: 1, pageSize: 20, total: 3, totalPages: 1 });
  });

  it('filters by action', async () => {
    const res = await adminApi
      .get('/api/audit-log')
      .query({ actorId: actor.id, action: 'DEPOSIT' });

    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].details).toMatchObject({ amount: '40.00', status: 'SUCCESS' });
  });

  it('filters by date', async () => {
    const res = await adminApi
      .get('/api/audit-log')
      .query({ actorId: actor.id, from: '2020-01-01', to: '2020-12-31' });

    expect(res.body.pagination.total).toBe(0);
  });

  it('pages', async () => {
    const res = await adminApi
      .get('/api/audit-log')
      .query({ actorId: actor.id, pageSize: 2, page: 2 });

    expect(res.body.data.map((row: { action: string }) => row.action)).toEqual([
      'CUSTOMER_CREATED',
    ]);
    expect(res.body.pagination).toEqual({ page: 2, pageSize: 2, total: 3, totalPages: 2 });
  });

  it('returns 400 for an unknown action or a wrong id', async () => {
    const badAction = await adminApi.get('/api/audit-log').query({ action: 'DELETE_EVERYTHING' });
    const badId = await adminApi.get('/api/audit-log').query({ actorId: 'not-a-uuid' });

    expect(badAction.status).toBe(400);
    expect(badId.status).toBe(400);
  });

  it('is for admins only: 403 for a teller, 401 without a login', async () => {
    const teller = await api.get('/api/audit-log');
    const nobody = await request(app).get('/api/audit-log');

    expect(teller.status).toBe(403);
    expect(teller.body.error.code).toBe('FORBIDDEN');
    expect(nobody.status).toBe(401);
  });
});

describe('GET /api/staff-users', () => {
  it('lists every staff user for an admin, deactivated ones too, without password hashes', async () => {
    const inactive = await createStaffUser(db, { isActive: false });

    const res = await adminApi.get('/api/staff-users');

    expect(res.status).toBe(200);
    expect(res.body.data).toContainEqual({
      id: tellerId,
      email: TEST_TELLER.email,
      fullName: TEST_TELLER.fullName,
      role: 'TELLER',
      isActive: true,
    });
    expect(res.body.data).toContainEqual(
      expect.objectContaining({ id: inactive.id, isActive: false }),
    );
    expect(JSON.stringify(res.body)).not.toContain('argon2');
  });

  it('is for admins only', async () => {
    const res = await api.get('/api/staff-users');

    expect(res.status).toBe(403);
  });
});
