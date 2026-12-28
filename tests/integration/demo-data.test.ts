import type { Knex } from 'knex';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../src/config';
import { seedDemoData } from '../../src/db/demo-data';
import { createDb } from '../../src/db/knex';
import { TEST_ADMIN, TEST_TELLER } from './test-staff';

const db = createDb(config.databaseUrl);
const NOW = new Date('2026-12-16T14:00:00Z'); // 17:00 in Istanbul
const DAY = 24 * 60 * 60 * 1000;
let staff: { tellerId: string; adminId: string };

beforeAll(async () => {
  const idOf = async (email: string) => (await db('staff_users').where({ email }).first('id')).id;
  staff = { tellerId: await idOf(TEST_TELLER.email), adminId: await idOf(TEST_ADMIN.email) };
});

afterAll(async () => {
  await db.destroy();
});

// The demo data is written inside a DB transaction that is rolled back at the end, so the
// other test files (running at the same time) never see it.
async function withDemoData<T>(read: (trx: Knex.Transaction) => Promise<T>): Promise<T> {
  const trx = await db.transaction();
  try {
    await seedDemoData(trx, { ...staff, now: NOW });
    return await read(trx);
  } finally {
    await trx.rollback();
  }
}

// Only the demo's own rows: the test database also has the other tests' data.
const DEMO_TRANSACTIONS = `
  SELECT t.* FROM transactions t
  JOIN accounts a ON a.id = coalesce(t.source_account_id, t.target_account_id)
  JOIN customers c ON c.id = a.customer_id
  WHERE c.email LIKE '%@example.com'`;

describe('demo data', () => {
  it('has customers, accounts and a history that follows the rules', async () => {
    const result = await withDemoData(async (trx) => {
      const { rows } = await trx.raw(`
        SELECT status, failure_reason, count(*)::int AS count,
               min(created_at) AS first, max(created_at) AS last,
               count(*) FILTER (WHERE status = 'SUCCESS' AND ledger_count = 0)::int AS no_ledger
        FROM (${DEMO_TRANSACTIONS}) t
        CROSS JOIN LATERAL (
          SELECT count(*) AS ledger_count FROM ledger_entries l WHERE l.transaction_id = t.id
        ) l
        GROUP BY status, failure_reason`);
      const passive = await trx('accounts as a')
        .join('customers as c', 'c.id', 'a.customer_id')
        .where({ 'a.status': 'PASSIVE', 'c.email': 'hakan.yildiz@example.com' })
        .count({ count: '*' })
        .first();
      return { rows, passive: Number(passive?.count) };
    });

    const reasons = result.rows.map((row: { failure_reason: string | null }) => row.failure_reason);
    expect(reasons).toEqual(expect.arrayContaining([null, 'INSUFFICIENT_FUNDS']));
    for (const row of result.rows) {
      expect(row.no_ledger).toBe(0); // every SUCCESS moved money
      // The history covers the last 90 days and nothing after now.
      expect(row.first.getTime()).toBeGreaterThanOrEqual(NOW.getTime() - 91 * DAY);
      expect(row.last.getTime()).toBeLessThanOrEqual(NOW.getTime());
    }
    expect(result.passive).toBe(1);
  });

  it('has an audit row for every customer, account and money request', async () => {
    // For each kind of record: how many the demo made, and how many audit rows are about them.
    const { rows } = await withDemoData((trx) =>
      trx.raw(`
        WITH demo AS (
          SELECT id, 'customer' AS kind FROM customers WHERE email LIKE '%@example.com'
          UNION ALL
          SELECT a.id, 'account' FROM accounts a
          JOIN customers c ON c.id = a.customer_id WHERE c.email LIKE '%@example.com'
          UNION ALL
          SELECT id, 'transaction' FROM (${DEMO_TRANSACTIONS}) t
        )
        SELECT kind, count(*)::int AS records,
               (SELECT count(*)::int FROM audit_log WHERE entity_id IN
                 (SELECT id FROM demo d2 WHERE d2.kind = demo.kind)) AS audit_rows
        FROM demo GROUP BY kind ORDER BY kind`),
    );

    expect(rows).toEqual([
      { kind: 'account', records: 15, audit_rows: 16 }, // + Hakan's dollars made passive
      { kind: 'customer', records: 10, audit_rows: 10 },
      { kind: 'transaction', records: expect.any(Number), audit_rows: rows[2].records },
    ]);
    expect(rows[2].records).toBeGreaterThan(200);
  });

  it('is the same every time for the same day', async () => {
    const story = (trx: Knex.Transaction) =>
      trx.raw(
        `SELECT type, status, amount, created_at FROM (${DEMO_TRANSACTIONS}) t ORDER BY created_at`,
      );

    const first = await withDemoData(story);
    const second = await withDemoData(story);

    expect(second.rows).toEqual(first.rows);
  });
});
