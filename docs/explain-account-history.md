# EXPLAIN ANALYZE: account history

The account history (`GET /api/accounts/:id/transactions`) runs two queries: one page of
rows and a count for the pagination. This file shows how PostgreSQL runs them on a large
table.

**Data:** 100 accounts with 2,000 deposits each, so 200,000 `transactions` and 200,000
`ledger_entries`, spread over 2026. PostgreSQL 16, after `ANALYZE`. The SQL is exactly
what Knex sends; the parameters (`$1`, `$2`, ...) are filled in here so it can be read.

The index the history depends on:

```sql
CREATE INDEX ledger_entries_account_history_idx
  ON ledger_entries (account_id, created_at DESC, id DESC);
```

## 1. Default page (newest first, 20 rows)

```sql
SELECT l.id, t.reference_no, t.type, l.direction, l.amount, l.balance_after, t.currency,
       t.description, t.source_account_id, t.target_account_id, l.created_at
FROM ledger_entries AS l
JOIN transactions AS t ON t.id = l.transaction_id
WHERE l.account_id = '9616abf1-...'
ORDER BY l.created_at DESC, l.id DESC
LIMIT 20;
```

```
 Limit (actual time=0.064..0.332 rows=20 loops=1)
   Buffers: shared hit=103
   ->  Nested Loop (actual time=0.063..0.329 rows=20 loops=1)
         ->  Index Scan using ledger_entries_account_history_idx on ledger_entries l (actual time=0.035..0.132 rows=20 loops=1)
               Index Cond: (account_id = '9616abf1-...'::uuid)
         ->  Index Scan using transactions_pkey on transactions t (actual time=0.009..0.009 rows=1 loops=20)
               Index Cond: (id = l.transaction_id)
 Execution Time: 0.414 ms
```

- The index scan reads **only 20 rows** of the account's 2,000. The index already has
  them in `created_at DESC, id DESC` order, so there is **no Sort step**, and the scan
  stops at the LIMIT.
- `transactions` is read by primary key, once for each of the 20 rows.

## 2. The count

```sql
SELECT count(*) AS total FROM ledger_entries AS l WHERE l.account_id = '9616abf1-...';
```

```
 Aggregate (actual time=0.313..0.313 rows=1 loops=1)
   Buffers: shared hit=19
   ->  Index Only Scan using ledger_entries_account_history_idx on ledger_entries l (actual time=0.012..0.217 rows=2000 loops=1)
         Index Cond: (account_id = '9616abf1-...'::uuid)
         Heap Fetches: 0
 Execution Time: 0.330 ms
```

**Index Only Scan, Heap Fetches: 0:** the count is answered from the index alone,
without reading the table.

### Found with EXPLAIN: the first version joined `transactions` in the count too

The count used the same base query as the rows, including the `JOIN transactions`.
It changed nothing in the result (every ledger entry has exactly one transaction),
but PostgreSQL still had to do the join:

```
 Finalize Aggregate (actual time=29.436..31.394 rows=1 loops=1)
   Buffers: shared hit=5730
   ->  Parallel Hash Join (actual time=7.808..22.919 rows=667 loops=3)
         Hash Cond: (t.id = l.transaction_id)
         ->  Parallel Seq Scan on transactions t (actual time=0.016..8.573 rows=66741 loops=3)
         ->  Parallel Hash
               ->  Parallel Bitmap Heap Scan on ledger_entries l
 Execution Time: 31.474 ms
```

A **Seq Scan of the whole `transactions` table** (200,000 rows) just to count 2,000
entries. This cost grows with ALL transactions in the bank, not with one account.

**Fix:** the filters use only `ledger_entries` (the type filter is a
`transaction_id IN (SELECT id FROM transactions WHERE type = ...)`), and only the
page of rows joins `transactions`.

| Count query        | Plan                                 | Pages read | Time    |
| ------------------ | ------------------------------------ | ---------- | ------- |
| Before (with JOIN) | Seq Scan on transactions + Hash Join | 5,730      | 31.5 ms |
| After              | Index Only Scan                      | 19         | 0.33 ms |

## 3. With every filter

`?from=2026-06-01&to=2026-06-30&type=DEPOSIT&minAmount=100&maxAmount=500`

```sql
... WHERE l.account_id = '9616abf1-...'
      AND l.created_at >= '2026-06-01T00:00:00Z'
      AND l.created_at <  '2026-07-01T00:00:00Z'   -- "to" includes the whole day
      AND l.transaction_id IN (SELECT id FROM transactions WHERE type = 'DEPOSIT')
      AND l.amount >= '100' AND l.amount <= '500'
ORDER BY l.created_at DESC, l.id DESC LIMIT 20;
```

```
 Limit (actual time=0.059..0.407 rows=20 loops=1)
   ->  Nested Loop
         ->  Nested Loop
               ->  Index Scan using ledger_entries_account_history_idx on ledger_entries l (actual time=0.025..0.225 rows=20 loops=1)
                     Index Cond: ((account_id = '9616abf1-...'::uuid) AND (created_at >= '2026-06-01 00:00:00+00') AND (created_at < '2026-07-01 00:00:00+00'))
                     Filter: ((amount >= '100'::numeric) AND (amount <= '500'::numeric))
                     Rows Removed by Filter: 36
               ->  Index Scan using transactions_pkey on transactions t (rows=1 loops=20)
         ->  Index Scan using transactions_pkey on transactions (rows=1 loops=20)
               Filter: (type = 'DEPOSIT'::text)
 Execution Time: 0.440 ms
```

- The **date range is part of the Index Cond**: PostgreSQL jumps straight to June in the
  index, instead of reading the whole account and filtering.
- The amount is a Filter on those rows (36 rows skipped). An index on amount would not
  help much here: the account and date already narrow the rows down.
- The type is checked with a primary-key lookup per row (the `IN (...)` became a join).

Count for the same filters: Bitmap Index Scan on the same index, **0.71 ms**.

> **Update, 9 Dec 2026:** days are now cut in Istanbul time, not UTC
> (`BUSINESS_TIME_ZONE` in `src/shared/date-range.ts`). The bounds became
> `created_at >= ('2026-06-01'::date)::timestamp AT TIME ZONE 'Europe/Istanbul'`, which
> is 31 May 21:00 UTC. PostgreSQL works the bound out once, before it reads the index, so
> the plan keeps the same shape. Checked with `EXPLAIN`: both bounds are still in the
> `Index Cond` of `ledger_entries_account_history_idx`.

## How to run it again

The integration tests reset `tellerdesk_test` (rollback + migrate) on every run, so it is safe
to load test data there. Load this, then run any query above with
`EXPLAIN (ANALYZE, BUFFERS)` in front:

```bash
docker compose exec -T db psql -U tellerdesk -d tellerdesk_test
```

```sql
-- 100 accounts x 2000 deposits = 200,000 transactions and ledger entries, spread over 2026.
INSERT INTO customers (full_name, email) VALUES ('Explain Seed', 'explain-seed@test.com');
INSERT INTO accounts (customer_id, currency)
  SELECT (SELECT id FROM customers WHERE email = 'explain-seed@test.com'), 'TRY' FROM generate_series(1, 100);
WITH accs AS (
  SELECT id, row_number() OVER (ORDER BY id) AS n FROM accounts
  WHERE customer_id = (SELECT id FROM customers WHERE email = 'explain-seed@test.com')
), tx AS (
  INSERT INTO transactions (type, status, amount, currency, target_account_id, idempotency_key, created_at, completed_at)
  SELECT 'DEPOSIT', 'SUCCESS', round((random() * 1000 + 1)::numeric, 2), 'TRY', a.id,
         'seed-' || a.n || '-' || g, ts, ts
  FROM accs a, generate_series(1, 2000) g,
       LATERAL (SELECT timestamptz '2026-01-01' + random() * interval '340 days' + g * interval '0 s' AS ts) t
  RETURNING id, target_account_id, amount, created_at
)
INSERT INTO ledger_entries (transaction_id, account_id, direction, amount, balance_after, created_at)
  SELECT id, target_account_id, 'CREDIT', amount, amount, created_at FROM tx;
ANALYZE;
SELECT (SELECT count(*) FROM ledger_entries) AS ledger_rows, (SELECT count(*) FROM transactions) AS transactions;
```
