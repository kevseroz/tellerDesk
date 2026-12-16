import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../src/config';
import { createDb } from '../../src/db/knex';

// These tests write straight to the database, without any app code.
// They prove the rules hold even if the code has a bug.

let db: Knex;

beforeAll(() => {
  // config.databaseUrl is the test database here (see vitest.config.mts).
  db = createDb(config.databaseUrl);
});

afterAll(async () => {
  await db.destroy();
});

async function createAccount(balance = '0') {
  const [customer] = await db('customers')
    .insert({ full_name: 'Test User', email: `${randomUUID()}@test.com` })
    .returning('*');

  const [account] = await db('accounts')
    .insert({
      customer_id: customer.id,
      account_number: randomUUID(),
      currency: 'TRY',
      balance,
    })
    .returning('*');

  return account;
}

async function createDeposit(accountId: string) {
  const [transaction] = await db('transactions')
    .insert({ type: 'DEPOSIT', amount: '100', currency: 'TRY', target_account_id: accountId })
    .returning('*');

  return transaction;
}

describe('customers', () => {
  it('rejects the same email with different letter case', async () => {
    const email = `${randomUUID()}@Mail.com`;
    await db('customers').insert({ full_name: 'Ali', email });

    await expect(
      db('customers').insert({ full_name: 'Ali', email: email.toLowerCase() }),
    ).rejects.toMatchObject({ constraint: 'customers_email_unique' });
  });
});

describe('accounts', () => {
  it('rejects a negative balance', async () => {
    const account = await createAccount('10');

    await expect(
      db('accounts').where({ id: account.id }).update({ balance: '-0.01' }),
    ).rejects.toMatchObject({ constraint: 'accounts_balance_not_negative' });
  });

  it('keeps exact decimal values (0.1 + 0.2 = 0.3)', async () => {
    const account = await createAccount('0.1');

    await db('accounts')
      .where({ id: account.id })
      .update({ balance: db.raw('balance + ?', ['0.2']) });

    const updated = await db('accounts').where({ id: account.id }).first();
    // NUMERIC comes back as a string, so no float rounding on the way into JS either.
    expect(updated.balance).toBe('0.3000');
  });
});

describe('transactions', () => {
  it('generates a reference number like TRX-20261207-00000042', async () => {
    const account = await createAccount();
    const transaction = await createDeposit(account.id);

    expect(transaction.reference_no).toMatch(/^TRX-\d{8}-\d{8}$/);
    expect(transaction.status).toBe('PENDING');
  });

  it('rejects a deposit that has a source account', async () => {
    const account = await createAccount();

    await expect(
      db('transactions').insert({
        type: 'DEPOSIT',
        amount: '10',
        currency: 'TRY',
        source_account_id: account.id,
        target_account_id: account.id,
      }),
    ).rejects.toMatchObject({ constraint: 'transactions_accounts_match_type' });
  });

  it('rejects a transfer to the same account', async () => {
    const account = await createAccount();

    await expect(
      db('transactions').insert({
        type: 'TRANSFER',
        amount: '10',
        currency: 'TRY',
        source_account_id: account.id,
        target_account_id: account.id,
      }),
    ).rejects.toMatchObject({ constraint: 'transactions_accounts_match_type' });
  });

  it('rejects a zero amount', async () => {
    const account = await createAccount();

    await expect(
      db('transactions').insert({
        type: 'DEPOSIT',
        amount: '0',
        currency: 'TRY',
        target_account_id: account.id,
      }),
    ).rejects.toMatchObject({ constraint: 'transactions_amount_positive' });
  });

  it('rejects the same idempotency key twice', async () => {
    const account = await createAccount();
    const row = {
      type: 'DEPOSIT',
      amount: '10',
      currency: 'TRY',
      target_account_id: account.id,
      idempotency_key: randomUUID(),
    };
    await db('transactions').insert(row);

    await expect(db('transactions').insert(row)).rejects.toMatchObject({
      constraint: 'transactions_idempotency_key_unique',
    });
  });

  it('can finish a PENDING transaction, but not change it afterwards', async () => {
    const account = await createAccount();
    const transaction = await createDeposit(account.id);

    await db('transactions')
      .where({ id: transaction.id })
      .update({ status: 'SUCCESS', completed_at: db.fn.now() });

    await expect(
      db('transactions').where({ id: transaction.id }).update({ status: 'FAILED' }),
    ).rejects.toThrow(/is already SUCCESS, it cannot be changed/);
  });

  it('cannot change the amount, even while PENDING', async () => {
    const account = await createAccount();
    const transaction = await createDeposit(account.id);

    await expect(
      db('transactions').where({ id: transaction.id }).update({ amount: '999' }),
    ).rejects.toThrow(/Only status, failure_reason and completed_at/);
  });

  it('cannot be deleted', async () => {
    const account = await createAccount();
    const transaction = await createDeposit(account.id);

    await expect(db('transactions').where({ id: transaction.id }).delete()).rejects.toThrow(
      /DELETE on transactions is not allowed/,
    );
  });
});

describe('ledger_entries', () => {
  async function createLedgerEntry() {
    const account = await createAccount();
    const transaction = await createDeposit(account.id);
    const [entry] = await db('ledger_entries')
      .insert({
        transaction_id: transaction.id,
        account_id: account.id,
        direction: 'CREDIT',
        amount: '100',
        balance_after: '100',
      })
      .returning('*');

    return entry;
  }

  it('cannot be updated', async () => {
    const entry = await createLedgerEntry();

    await expect(
      db('ledger_entries').where({ id: entry.id }).update({ amount: '1' }),
    ).rejects.toThrow(/UPDATE on ledger_entries is not allowed/);
  });

  it('cannot be deleted', async () => {
    const entry = await createLedgerEntry();

    await expect(db('ledger_entries').where({ id: entry.id }).delete()).rejects.toThrow(
      /DELETE on ledger_entries is not allowed/,
    );
  });

  it('cannot be truncated', async () => {
    await createLedgerEntry();

    await expect(db.raw('TRUNCATE ledger_entries')).rejects.toThrow(
      /TRUNCATE on ledger_entries is not allowed/,
    );
  });
});

describe('audit_log', () => {
  // A staff user of its own, so the delete test below only touches this test's rows.
  async function createAuditRow() {
    const [user] = await db('staff_users')
      .insert({
        email: `${randomUUID()}@test.com`,
        full_name: 'Audited User',
        role: 'TELLER',
        password_hash: 'not-a-real-hash',
      })
      .returning('id');
    const [row] = await db('audit_log')
      .insert({
        actor_id: user.id,
        action: 'CUSTOMER_CREATED',
        entity_type: 'CUSTOMER',
        entity_id: randomUUID(),
      })
      .returning('*');

    return row;
  }

  it('cannot be updated', async () => {
    const row = await createAuditRow();

    await expect(
      db('audit_log').where({ id: row.id }).update({ action: 'CUSTOMER_UPDATED' }),
    ).rejects.toThrow(/UPDATE on audit_log is not allowed/);
  });

  it('cannot be deleted', async () => {
    const row = await createAuditRow();

    await expect(db('audit_log').where({ id: row.id }).delete()).rejects.toThrow(
      /DELETE on audit_log is not allowed/,
    );
  });

  it('cannot be truncated', async () => {
    await createAuditRow();

    await expect(db.raw('TRUNCATE audit_log')).rejects.toThrow(
      /TRUNCATE on audit_log is not allowed/,
    );
  });

  it('keeps the staff user it names: a user with audit rows cannot be deleted', async () => {
    const row = await createAuditRow();

    await expect(db('staff_users').where({ id: row.actor_id }).delete()).rejects.toMatchObject({
      constraint: 'audit_log_actor_id_fkey',
    });
  });

  it('rejects an unknown kind of record', async () => {
    const row = await createAuditRow();

    await expect(
      db('audit_log').insert({
        actor_id: row.actor_id,
        action: 'CUSTOMER_CREATED',
        entity_type: 'SOMETHING_ELSE',
        entity_id: randomUUID(),
      }),
    ).rejects.toMatchObject({ constraint: 'audit_log_entity_type_valid' });
  });
});

describe('audit_log actor', () => {
  it('needs a staff user for every action except the system cancelling a stuck transaction', async () => {
    const row = { entity_type: 'TRANSACTION', entity_id: randomUUID() };
    const staff = await db('staff_users').first('id');

    await expect(
      db('audit_log').insert({ ...row, actor_id: null, action: 'DEPOSIT' }),
    ).rejects.toMatchObject({ constraint: 'audit_log_actor_matches_action' });
    await expect(
      db('audit_log').insert({ ...row, actor_id: staff.id, action: 'TRANSACTION_TIMED_OUT' }),
    ).rejects.toMatchObject({ constraint: 'audit_log_actor_matches_action' });
    await db('audit_log').insert({ ...row, actor_id: null, action: 'TRANSACTION_TIMED_OUT' });
  });
});
