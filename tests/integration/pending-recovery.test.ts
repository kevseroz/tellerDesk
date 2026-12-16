import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditRepository } from '../../src/modules/audit/audit.repository';
import { AuditService } from '../../src/modules/audit/audit.service';
import { PendingRecovery } from '../../src/modules/transactions/pending-recovery';
import { TransactionRepository } from '../../src/modules/transactions/transaction.repository';
import { createTestApp, openAccount, postTransaction } from './helpers';

const { db, api, adminApi } = createTestApp();

const TIMEOUT_MINUTES = 5;
let accountId: string;

beforeAll(async () => {
  accountId = (await openAccount(api)).id;
});

afterAll(async () => {
  await db.destroy();
});

// Other test files leave PENDING rows on purpose (reports.test.ts writes some dated 2020),
// and they run at the same time as this one. A real run of the job would cancel those
// too. So every run here happens inside a DB transaction that is rolled back at the end:
// the job's own DB transactions become savepoints in it, and nothing is ever committed.
async function inRolledBackTransaction(work: (trx: Knex.Transaction) => Promise<void>) {
  const trx = await db.transaction();
  try {
    await work(trx);
  } finally {
    await trx.rollback();
  }
}

function recoveryOn(trx: Knex.Transaction, batchSize?: number) {
  const audit = new AuditService(new AuditRepository(trx));
  return new PendingRecovery(
    trx,
    new TransactionRepository(trx),
    audit,
    TIMEOUT_MINUTES,
    batchSize,
  );
}

// A deposit that has been PENDING for `minutesAgo` minutes, as a crash would leave it.
async function pendingDeposit(minutesAgo: number, idempotencyKey = randomUUID()) {
  const [row] = await db('transactions')
    .insert({
      type: 'DEPOSIT',
      amount: '10',
      currency: 'TRY',
      target_account_id: accountId,
      idempotency_key: idempotencyKey,
      created_at: db.raw('now() - make_interval(mins => ?)', [minutesAgo]),
    })
    .returning('*');
  return row;
}

describe('PendingRecovery', () => {
  it('cancels a stuck transaction: FAILED, TIMED_OUT, one audit row by the system', async () => {
    const stuck = await pendingDeposit(10);
    const recent = await pendingDeposit(1); // may still be running: left alone

    await inRolledBackTransaction(async (trx) => {
      expect(await recoveryOn(trx).run()).toBeGreaterThanOrEqual(1);

      const after = await trx('transactions').where({ id: stuck.id }).first();
      expect(after).toMatchObject({ status: 'FAILED', failure_reason: 'TIMED_OUT' });
      expect(after.completed_at).toBeInstanceOf(Date);
      expect((await trx('transactions').where({ id: recent.id }).first()).status).toBe('PENDING');

      expect(await trx('audit_log').where({ entity_id: stuck.id })).toEqual([
        expect.objectContaining({
          actor_id: null,
          action: 'TRANSACTION_TIMED_OUT',
          entity_type: 'TRANSACTION',
          details: expect.objectContaining({
            referenceNo: stuck.reference_no,
            type: 'DEPOSIT',
            status: 'FAILED',
            failureReason: 'TIMED_OUT',
            timeoutMinutes: TIMEOUT_MINUTES,
          }),
        }),
      ]);
      expect(await trx('audit_log').where({ entity_id: recent.id })).toEqual([]);

      // Nothing was moved for it, and nothing is moved now.
      expect(await trx('ledger_entries').where({ transaction_id: stuck.id })).toEqual([]);
      expect((await trx('accounts').where({ id: accountId }).first()).balance).toBe('0.0000');
    });
  });

  it('takes at most one batch per statement, whatever plan Postgres picks', async () => {
    await Promise.all(Array.from({ length: 5 }, () => pendingDeposit(10)));

    await inRolledBackTransaction(async (trx) => {
      // Push the planner to the plan that broke the first version of this query
      // ("WHERE id IN (SELECT ... LIMIT ...)"): a nested loop that runs the subquery again
      // for every row it compares, so each run locked and updated more rows. Postgres only
      // picks it with some table statistics, so the test asks for it. SET LOCAL ends with
      // this DB transaction.
      for (const setting of ['material', 'hashjoin', 'mergejoin', 'sort', 'memoize', 'hashagg']) {
        await trx.raw(`SET LOCAL enable_${setting} = off`);
      }

      const batch = await new TransactionRepository(trx).failStalePending(trx, TIMEOUT_MINUTES, 2);

      expect(batch).toHaveLength(2);
    });
  });

  it('skips a row another DB transaction has locked, without waiting for it', async () => {
    const stuck = await pendingDeposit(10);
    // Like a request that is writing its ledger rows right now.
    const other = await db.transaction();
    await other('transactions').where({ id: stuck.id }).forUpdate();

    try {
      await inRolledBackTransaction(async (trx) => {
        await recoveryOn(trx).run(); // would hang here (test timeout) if it waited

        expect((await trx('transactions').where({ id: stuck.id }).first()).status).toBe('PENDING');
      });
    } finally {
      await other.rollback();
    }
  });

  it('two runs at the same time (two API instances) cancel each transaction once', async () => {
    const stuck = await Promise.all(Array.from({ length: 10 }, () => pendingDeposit(10)));
    const ids = stuck.map((row) => row.id);

    // Two separate DB connections, small batches so both loop over the rows.
    const first = await db.transaction();
    const second = await db.transaction();
    try {
      await Promise.all([recoveryOn(first, 3).run(), recoveryOn(second, 3).run()]);

      const cancelledBy = async (trx: Knex.Transaction) =>
        (await trx('audit_log').whereIn('entity_id', ids).select('entity_id')).map(
          (row) => row.entity_id as string,
        );
      const byFirst = await cancelledBy(first);
      const bySecond = await cancelledBy(second);

      // Every row was cancelled, by exactly one of the two, with exactly one audit row.
      expect([...byFirst, ...bySecond].sort()).toEqual([...ids].sort());
    } finally {
      await first.rollback();
      await second.rollback();
    }
  });
});

describe('a money request cancelled by the job', () => {
  it('moves no money when the cancel comes while it waits for a lock: 422 TIMED_OUT', async () => {
    const account = await openAccount(api);

    // Hold the account's lock, so the deposit below waits inside its money DB transaction.
    const lockHolder = await db.transaction();
    await lockHolder('accounts').where({ id: account.id }).forNoKeyUpdate().first();
    const response = postTransaction(api, 'deposit', { accountId: account.id, amount: '50' }).then(
      (res) => res,
    );

    try {
      // Its PENDING row is committed before it waits. Cancel it, like the job would.
      const pending = await waitForPendingTransaction(account.id);
      await db('transactions')
        .where({ id: pending.id })
        .update({ status: 'FAILED', failure_reason: 'TIMED_OUT', completed_at: db.fn.now() });
    } finally {
      await lockHolder.rollback(); // the deposit goes on now
    }

    const res = await response;
    expect(res.status).toBe(422);
    expect(res.body.error).toMatchObject({
      code: 'TIMED_OUT',
      details: { referenceNo: expect.stringMatching(/^TRX-/) },
    });
    const after = await api.get(`/api/accounts/${account.id}`);
    expect(after.body.balance).toBe('0.00');
    expect(await db('ledger_entries').where({ account_id: account.id })).toEqual([]);
  });

  it('a retry with the same Idempotency-Key gets 409 before the cancel, 422 after it', async () => {
    const key = randomUUID();
    const stuck = await pendingDeposit(10, key);
    const retry = () => postTransaction(api, 'deposit', { accountId, amount: '10' }, key);

    expect((await retry()).status).toBe(409); // still PENDING: "in progress"

    await db('transactions')
      .where({ id: stuck.id })
      .update({ status: 'FAILED', failure_reason: 'TIMED_OUT', completed_at: db.fn.now() });
    const res = await retry();

    expect(res.status).toBe(422);
    expect(res.body.error).toEqual({
      code: 'TIMED_OUT',
      message: 'The request did not finish in time and was cancelled. No money was moved',
      details: { referenceNo: stuck.reference_no },
    });
  });

  it("shows on the Activity log as the system's action, with no staff user", async () => {
    const stuck = await pendingDeposit(10);
    await db('audit_log').insert({
      actor_id: null,
      action: 'TRANSACTION_TIMED_OUT',
      entity_type: 'TRANSACTION',
      entity_id: stuck.id,
      details: { referenceNo: stuck.reference_no },
    });

    const res = await adminApi
      .get('/api/audit-log')
      .query({ action: 'TRANSACTION_TIMED_OUT', pageSize: 100 });

    expect(res.status).toBe(200);
    expect(res.body.data).toContainEqual(
      expect.objectContaining({ entityId: stuck.id, actor: null }),
    );
  });
});

// The PENDING row of the money request now running on this account.
async function waitForPendingTransaction(accountId: string) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const row = await db('transactions')
      .where({ target_account_id: accountId, status: 'PENDING' })
      .first();
    if (row) return row;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('The request never saved its PENDING row');
}
