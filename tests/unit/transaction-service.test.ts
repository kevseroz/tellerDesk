import type { Knex } from 'knex';
import { DatabaseError } from 'pg';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Account, AccountRepository } from '../../src/modules/accounts/account.repository';
import { AccountService } from '../../src/modules/accounts/account.service';
import type { NewAuditEntry } from '../../src/modules/audit/audit.repository';
import type { AuditService } from '../../src/modules/audit/audit.service';
import type { CustomerService } from '../../src/modules/customers/customer.service';
import type {
  LedgerRepository,
  NewLedgerEntry,
} from '../../src/modules/transactions/ledger.repository';
import type {
  NewTransaction,
  Transaction,
  TransactionRepository,
} from '../../src/modules/transactions/transaction.repository';
import { TransactionService } from '../../src/modules/transactions/transaction.service';

// The REAL TransactionService, with FAKE repositories that keep their data in memory.
// This tests the service's own logic (the order of the steps, what is recorded when a
// rule fails, the idempotency answers) without Postgres. Locking, triggers and real
// concurrency are tested against the real database in tests/integration.
//
// Each fake implements only the methods the service uses (Pick<...>), so TypeScript
// still checks that the names and types match the real repositories.

class FakeAccountRepository implements Pick<
  AccountRepository,
  'findById' | 'lockForUpdate' | 'updateBalance'
> {
  readonly accounts = new Map<string, Account>();
  readonly lockOrder: string[] = [];

  add(id: string, changes: Partial<Account> = {}): void {
    this.accounts.set(id, {
      id,
      customerId: 'customer-1',
      accountNumber: '1000000001',
      currency: 'TRY',
      balance: '0.00',
      status: 'ACTIVE',
      createdAt: new Date(),
      updatedAt: new Date(),
      ...changes,
    });
  }

  balanceOf(id: string): string | undefined {
    return this.accounts.get(id)?.balance;
  }

  async findById(id: string) {
    const account = this.accounts.get(id);
    return account && { ...account }; // a copy, like a fresh row from the database
  }

  async lockForUpdate(_trx: Knex.Transaction, id: string) {
    this.lockOrder.push(id);
    return this.findById(id);
  }

  async updateBalance(_trx: Knex.Transaction, id: string, balance: string) {
    this.accounts.get(id)!.balance = balance;
  }
}

class FakeTransactionRepository implements Pick<
  TransactionRepository,
  'createPending' | 'findByIdempotencyKey' | 'findByReferenceNo' | 'markSuccess' | 'markFailed'
> {
  readonly byKey = new Map<string, Transaction>();

  async createPending(input: NewTransaction) {
    if (this.byKey.has(input.idempotencyKey)) {
      throw uniqueViolation('transactions_idempotency_key_unique');
    }
    const n = this.byKey.size + 1;
    const transaction: Transaction = {
      id: `transaction-${n}`,
      referenceNo: `TRX-20261207-${String(n).padStart(8, '0')}`,
      type: input.type,
      status: 'PENDING',
      amount: input.amount,
      currency: input.currency,
      sourceAccountId: input.sourceAccountId,
      targetAccountId: input.targetAccountId,
      description: input.description ?? null,
      failureReason: null,
      createdAt: new Date(),
      completedAt: null,
    };
    this.byKey.set(input.idempotencyKey, transaction);
    return { ...transaction };
  }

  async findByIdempotencyKey(key: string) {
    return this.byKey.get(key);
  }

  async findByReferenceNo(referenceNo: string) {
    return this.all().find((t) => t.referenceNo === referenceNo);
  }

  async markSuccess(_trx: Knex.Transaction, id: string) {
    const transaction = this.findById(id);
    transaction.status = 'SUCCESS';
    transaction.completedAt = new Date();
    return { ...transaction };
  }

  async markFailed(_trx: Knex.Transaction, id: string, reason: string) {
    const transaction = this.findById(id);
    transaction.status = 'FAILED';
    transaction.failureReason = reason;
    transaction.completedAt = new Date();
    return { ...transaction };
  }

  all(): Transaction[] {
    return [...this.byKey.values()];
  }

  private findById(id: string): Transaction {
    return this.all().find((t) => t.id === id)!;
  }
}

class FakeLedgerRepository implements Pick<LedgerRepository, 'insert'> {
  entries: NewLedgerEntry[] = [];
  failNextInsert = false; // to simulate an unexpected error, e.g. the database going down

  async insert(_trx: Knex.Transaction, entry: NewLedgerEntry) {
    if (this.failNextInsert) {
      throw new Error('connection lost');
    }
    this.entries.push(entry);
  }
}

class FakeAuditService implements Pick<AuditService, 'record'> {
  entries: NewAuditEntry[] = [];

  async record(_trx: Knex.Transaction, entry: NewAuditEntry) {
    this.entries.push(entry);
  }
}

// The error pg throws for a duplicate key. The service looks at code and constraint.
function uniqueViolation(constraint: string): DatabaseError {
  const error = new DatabaseError('duplicate key value', 0, 'error');
  error.code = '23505';
  error.constraint = constraint;
  return error;
}

// db.transaction(work) just runs the work. There is no rollback in this fake, which is
// fine: the service checks the rules BEFORE it writes anything (a test below proves it).
const fakeDb = {
  transaction: (work: (trx: Knex.Transaction) => Promise<unknown>) => work({} as Knex.Transaction),
} as unknown as Knex;

let accounts: FakeAccountRepository;
let transactions: FakeTransactionRepository;
let ledger: FakeLedgerRepository;
let audit: FakeAuditService;
let service: TransactionService;

const ACTOR = 'staff-1'; // the logged-in staff user who sends every request below

beforeEach(() => {
  accounts = new FakeAccountRepository();
  transactions = new FakeTransactionRepository();
  ledger = new FakeLedgerRepository();
  audit = new FakeAuditService();

  const accountRepository = accounts as unknown as AccountRepository;
  const auditService = audit as unknown as AuditService;
  service = new TransactionService(
    fakeDb,
    transactions as unknown as TransactionRepository,
    ledger as unknown as LedgerRepository,
    accountRepository,
    // customers are not used here
    new AccountService(fakeDb, accountRepository, {} as CustomerService, auditService),
    auditService,
  );
});

describe('successful money movements', () => {
  it('deposit: adds to the balance, writes a CREDIT entry, marks SUCCESS', async () => {
    accounts.add('acc-a', { balance: '10.00' });

    const result = await service.deposit({ accountId: 'acc-a', amount: '5.50' }, 'key-1', ACTOR);

    expect(result.replayed).toBe(false);
    expect(result.transaction).toMatchObject({ type: 'DEPOSIT', status: 'SUCCESS' });
    expect(accounts.balanceOf('acc-a')).toBe('15.50');
    expect(ledger.entries).toEqual([
      {
        transactionId: result.transaction.id,
        accountId: 'acc-a',
        direction: 'CREDIT',
        amount: '5.50',
        balanceAfter: '15.50',
      },
    ]);
    expect(audit.entries).toEqual([
      {
        actorId: ACTOR,
        action: 'DEPOSIT',
        entityType: 'TRANSACTION',
        entityId: result.transaction.id,
        details: {
          referenceNo: result.transaction.referenceNo,
          status: 'SUCCESS',
          failureReason: null,
          amount: '5.50',
          currency: 'TRY',
          sourceAccountId: null,
          targetAccountId: 'acc-a',
        },
      },
    ]);
  });

  it('transfer: one DEBIT and one CREDIT entry, total money unchanged', async () => {
    accounts.add('acc-a', { balance: '100.00' });
    accounts.add('acc-b', { balance: '20.00' });

    await service.transfer(
      { sourceAccountId: 'acc-a', targetAccountId: 'acc-b', amount: '30' },
      'key-1',
      ACTOR,
    );

    expect(accounts.balanceOf('acc-a')).toBe('70.00');
    expect(accounts.balanceOf('acc-b')).toBe('50.00');
    expect(ledger.entries.map((e) => [e.accountId, e.direction, e.balanceAfter])).toEqual([
      ['acc-a', 'DEBIT', '70.00'],
      ['acc-b', 'CREDIT', '50.00'],
    ]);
  });

  it('locks the accounts in sorted id order, whatever the direction of the transfer', async () => {
    accounts.add('acc-a', { balance: '100.00' });
    accounts.add('acc-b', { balance: '100.00' });

    await service.transfer(
      { sourceAccountId: 'acc-b', targetAccountId: 'acc-a', amount: '1' },
      'k1',
      ACTOR,
    );
    await service.transfer(
      { sourceAccountId: 'acc-a', targetAccountId: 'acc-b', amount: '1' },
      'k2',
      ACTOR,
    );

    // Both directions lock "acc-a" first: this is what prevents deadlocks.
    expect(accounts.lockOrder).toEqual(['acc-a', 'acc-b', 'acc-a', 'acc-b']);
  });
});

describe('a business rule says no', () => {
  it('insufficient funds: 422 with the reference number, recorded as FAILED, nothing moved', async () => {
    accounts.add('acc-a', { balance: '10.00' });

    const attempt = service.withdraw({ accountId: 'acc-a', amount: '10.01' }, 'key-1', ACTOR);

    await expect(attempt).rejects.toMatchObject({
      statusCode: 422,
      code: 'INSUFFICIENT_FUNDS',
      details: { referenceNo: 'TRX-20261207-00000001' },
    });
    expect(transactions.all()).toEqual([
      expect.objectContaining({ status: 'FAILED', failureReason: 'INSUFFICIENT_FUNDS' }),
    ]);
    expect(ledger.entries).toEqual([]);
    expect(accounts.balanceOf('acc-a')).toBe('10.00');
    // The attempt is in the audit log too: who tried it, and why it failed.
    expect(audit.entries).toEqual([
      expect.objectContaining({
        actorId: ACTOR,
        action: 'WITHDRAWAL',
        details: expect.objectContaining({
          status: 'FAILED',
          failureReason: 'INSUFFICIENT_FUNDS',
        }),
      }),
    ]);
  });

  it('passive source account: FAILED with SOURCE_ACCOUNT_PASSIVE', async () => {
    accounts.add('acc-a', { balance: '100.00', status: 'PASSIVE' });
    accounts.add('acc-b');

    const attempt = service.transfer(
      { sourceAccountId: 'acc-a', targetAccountId: 'acc-b', amount: '10' },
      'key-1',
      ACTOR,
    );

    await expect(attempt).rejects.toMatchObject({ code: 'SOURCE_ACCOUNT_PASSIVE' });
    expect(transactions.all()[0].failureReason).toBe('SOURCE_ACCOUNT_PASSIVE');
    expect(accounts.balanceOf('acc-a')).toBe('100.00');
  });

  it('different currencies: FAILED with CURRENCY_MISMATCH, target gets nothing', async () => {
    accounts.add('acc-a', { balance: '100.00', currency: 'TRY' });
    accounts.add('acc-b', { currency: 'USD' });

    const attempt = service.transfer(
      { sourceAccountId: 'acc-a', targetAccountId: 'acc-b', amount: '10' },
      'key-1',
      ACTOR,
    );

    await expect(attempt).rejects.toMatchObject({ code: 'CURRENCY_MISMATCH' });
    expect(accounts.balanceOf('acc-b')).toBe('0.00');
  });

  it('unknown account: 404 and no transaction is recorded at all', async () => {
    accounts.add('acc-a', { balance: '100.00' });

    const attempt = service.transfer(
      { sourceAccountId: 'acc-a', targetAccountId: 'no-such-account', amount: '10' },
      'key-1',
      ACTOR,
    );

    await expect(attempt).rejects.toMatchObject({ statusCode: 404 });
    expect(transactions.all()).toEqual([]);
  });
});

describe('an unexpected error', () => {
  it('is passed on unchanged, and the transaction stays PENDING (not FAILED)', async () => {
    accounts.add('acc-a');
    ledger.failNextInsert = true;

    const attempt = service.deposit({ accountId: 'acc-a', amount: '10' }, 'key-1', ACTOR);

    // Not a business rule: we do not know what happened, so we do not claim FAILED.
    // In the real database the DB transaction is rolled back; a recovery job would
    // later mark old PENDING rows as FAILED.
    await expect(attempt).rejects.toThrow('connection lost');
    expect(transactions.all()[0].status).toBe('PENDING');
    expect(audit.entries).toEqual([]); // nothing finished, so nothing to record yet
  });
});

describe('Idempotency-Key', () => {
  it('same key and same request after SUCCESS: the same transaction, money moved once', async () => {
    accounts.add('acc-a');

    const first = await service.deposit({ accountId: 'acc-a', amount: '25' }, 'key-1', ACTOR);
    const second = await service.deposit({ accountId: 'acc-a', amount: '25.00' }, 'key-1', ACTOR);

    expect(second).toEqual({ transaction: first.transaction, replayed: true });
    expect(accounts.balanceOf('acc-a')).toBe('25.00');
    expect(ledger.entries).toHaveLength(1);
    expect(audit.entries).toHaveLength(1); // a replay is not a new action
  });

  it('same key after FAILED: the same 422 again, with the same reference number', async () => {
    accounts.add('acc-a', { balance: '5.00' });
    const request = { accountId: 'acc-a', amount: '10' };

    const first = await service.withdraw(request, 'key-1', ACTOR).catch((error) => error);
    accounts.add('acc-a', { balance: '1000.00' }); // even if there is enough money now
    const second = await service.withdraw(request, 'key-1', ACTOR).catch((error) => error);

    expect(second).toMatchObject({
      code: 'INSUFFICIENT_FUNDS',
      details: { referenceNo: first.details.referenceNo },
    });
    expect(transactions.all()).toHaveLength(1);
    expect(audit.entries).toHaveLength(1);
  });

  it('same key while the first request is still PENDING: 409', async () => {
    accounts.add('acc-a');
    await transactions.createPending({
      type: 'DEPOSIT',
      amount: '10',
      currency: 'TRY',
      sourceAccountId: null,
      targetAccountId: 'acc-a',
      idempotencyKey: 'key-1',
    });

    const attempt = service.deposit({ accountId: 'acc-a', amount: '10' }, 'key-1', ACTOR);

    await expect(attempt).rejects.toMatchObject({
      statusCode: 409,
      code: 'TRANSACTION_IN_PROGRESS',
    });
  });

  it('same key with a different request: 422 IDEMPOTENCY_KEY_REUSED, nothing moved', async () => {
    accounts.add('acc-a');
    await service.deposit({ accountId: 'acc-a', amount: '25' }, 'key-1', ACTOR);

    const attempt = service.deposit({ accountId: 'acc-a', amount: '99' }, 'key-1', ACTOR);

    await expect(attempt).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
    expect(accounts.balanceOf('acc-a')).toBe('25.00');
  });
});
