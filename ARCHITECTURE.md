# Architecture decisions

The decisions that shape this project. Each one says what I chose, why, what I rejected and
what it costs. How to run it is in the [README](README.md).

## The short version

- Money moves inside **one database transaction** that **locks the account rows** first,
  always in the same order.
- Every movement is written to an **append-only ledger**. A transfer is double-entry: a
  debit and a credit in the same transaction. A deposit or withdrawal is one entry (see
  "Known limitations"). The balance on the account is a cached value, written in the same
  transaction.
- The **database enforces the rules** too: no negative balance, history can't be edited,
  unique keys. A bug in the code can't break them.
- A retried request with the same **Idempotency-Key** never moves money twice.
- Reports are calculated **in SQL**, so Node only receives the result rows.
- Every change writes one **audit row** (who, what, when, on which record) in the **same
  transaction** as the change. The audit log is append-only, like the ledger.

## 1. Layers, one folder per feature

```
HTTP → routes → controller → service → repository → PostgreSQL
```

- **Controller:** reads the request, checks it with a Zod schema, calls the service and
  sends the response. No business logic.
- **Service:** the business rules, and where a database transaction starts and ends.
- **Repository:** SQL only.
- **`container.ts`:** the one place where repositories, services and controllers are
  created and passed to each other through their constructors. The unit tests pass fake
  repositories the same way.

The code is grouped by feature (`modules/transactions/`, `modules/reports/` ...), so a
change to transfers stays in one folder.

**Rejected:**

- **NestJS:** it would give me modules and dependency injection, but I'd spend the time
  learning the framework instead of building the system. My own small layers do the same
  job, and every part of them can be explained.
- **One folder per kind of file** (`controllers/`, `services/` ...): one feature would be
  spread over five folders.

**Trade-off:** a little more wiring by hand in `container.ts`.

## 2. Two tables for money: `transactions` and `ledger_entries`

**Decision:**

- A `transactions` row is the **request**: what was asked for (type, amount, accounts) and
  how it ended (`PENDING` → `SUCCESS` or `FAILED`, with a reason).
- `ledger_entries` are **what actually happened to each account**:
  - a deposit is 1 `CREDIT`;
  - a withdrawal is 1 `DEBIT`;
  - a transfer is 1 `DEBIT` + 1 `CREDIT`, in the same transaction.
- Each entry stores `balance_after`.

**Why:**

- Account history is a simple, indexed read of one account's entries, whatever the
  transaction type.
- `balance_after` makes a statement possible without adding anything up.
- A failed attempt has a `transactions` row but no entries, so the reports can count
  failures without them ever touching a balance.

**`accounts.balance` is a cache of the ledger:**

- It's updated in the same database transaction as the entry, so the two can't disagree.
- A test checks that every balance equals the sum of its ledger entries.

**Rejected:**

- **Only a `transactions` table:** a transfer is one row that touches two accounts, so
  per-account history and checking a balance get messy.
- **Calculating the balance from the ledger on every read:** always correct, but it gets
  slower as history grows. The cached balance gives speed, and the ledger still proves it.

**Trade-off:** two writes per account per movement, and the balance must only ever be
changed together with an entry. Only the transaction service does that.

## 3. Money is exact: `NUMERIC(19,4)`, strings, decimal.js

**Decision:**

- **Database:** amounts are `NUMERIC(19,4)`.
- **API:** amounts travel as **strings** with at most 2 decimals (`"100.50"`). Anything
  else is a `400`, for example `10.123` or a JSON number.
- **Code:** amount maths uses `decimal.js`, never a JavaScript `number`.

**Why:**

- `0.1 + 0.2 !== 0.3` with floats.
- A JSON number is already a float when it's parsed, so precision can be lost before my
  code even sees it.
- The `pg` driver returns `NUMERIC` as a string, so it stays a string all the way through.
- I **reject** a third decimal instead of rounding it, so money is never changed silently.

**Rejected:** whole minor units (kuruş as `BIGINT`). They're also exact and a little faster,
but every amount would need converting at the edges, and `NUMERIC` is easier to read in SQL.

**Trade-off:** clients must send strings. The OpenAPI spec and the error message say so.

## 4. The database enforces the rules too

Validation in the code gives clear error messages. Constraints in the database keep the
data right even if the code has a bug, or a script writes to the tables directly.

- `CHECK (balance >= 0)` on accounts, and on `balance_after` in the ledger: the last line of
  defence against overspending.
- `CHECK` that each transaction type has exactly the accounts it needs:
  - a deposit has only a target;
  - a withdrawal has only a source;
  - a transfer has two different accounts.
- **History can't be changed.** Triggers refuse:
  - `UPDATE`, `DELETE` and `TRUNCATE` on `ledger_entries`;
  - `DELETE` and `TRUNCATE` on `transactions`.

  A transaction can only move from `PENDING` to `SUCCESS` or `FAILED` once. After that it's
  frozen. A mistake would be fixed with a new, reversing transaction.

- `UNIQUE` on `lower(email)`, so `Ali@mail.com` and `ali@mail.com` are the same customer.
  `UNIQUE` on `account_number`, `reference_no` and `idempotency_key`.
- **Sequences give the numbers:**
  - account numbers have 10 digits (`1000000001`, ...);
  - reference numbers look like `TRX-20261209-00000042`.

  Two requests at the same moment can never get the same number, so there's no "pick a
  random number, check it, retry" code.

**Indexes:**

- `ledger_entries (account_id, created_at DESC, id DESC)`: the history query. It's already
  in the right order, so there's no sort. See
  [docs/explain-account-history.md](docs/explain-account-history.md).
- `transactions (created_at)`: the reports' date ranges.
- A partial index on `PENDING` transactions: for finding stuck ones (see 6).
- `accounts (customer_id)`: PostgreSQL doesn't index foreign keys on its own.

## 5. Concurrency: lock the rows, always in the same order

**The problem:** an account holds 100. Two withdrawals of 80 arrive at the same moment.
Both read 100, both pass the check, and the balance ends at −60.

**Decision:** in one database transaction:

1. Lock the accounts with `SELECT … FOR NO KEY UPDATE`. A second request for the same
   account waits here.
2. Check status, currency and balance **on the locked rows**. The rules are a pure function
   (`transaction.rules.ts`).
3. Write the ledger entries and the new balances, and mark the transaction `SUCCESS`.
4. Commit, which releases the locks.

**Deadlocks:** a transfer A→B locks A then B. At the same moment B→A locks B then A, and
both would wait forever. Every request locks its accounts **sorted by id**, so that cycle
can't form.

**Why `FOR NO KEY UPDATE`, not `FOR UPDATE`:** both stop a second request from changing the
same balance. But `FOR UPDATE` also blocks the foreign-key check PostgreSQL runs when a
new `transactions` row references the account, and those checks don't follow the sorted
order. So transfers still deadlocked, even with sorted locking. `FOR NO KEY UPDATE` lets
foreign-key checks through, and an account's id never changes, so nothing is lost.
Measured with the 50 + 50 opposite transfers: with `FOR UPDATE`, 12–33 of the 100 failed
with a deadlock. With `FOR NO KEY UPDATE`, none did.

**Isolation level:** PostgreSQL's default, `READ COMMITTED`, is enough, because the row
locks do the protecting.

**Proof** ([tests/integration/concurrency.test.ts](tests/integration/concurrency.test.ts)):

- 20 parallel withdrawals of 10 from 100 → exactly 10 succeed, and the balance is 0;
- 50 + 50 opposite transfers at once → no deadlock, and the total is unchanged;
- a circle of transfers A→B→C→A → no deadlock;
- the same key 5 times at once → the money moves once;
- afterwards, every balance equals the sum of its ledger.

The tests check final state, not timing, so they aren't flaky.

**Rejected:**

- **Optimistic locking** (a `version` column and retries): good when conflicts are rare. On
  a busy account they aren't, so I'd need retry loops everywhere.
- **One conditional `UPDATE`** (`… SET balance = balance - x WHERE balance >= x`): fast and
  fine for a single withdrawal. A transfer also needs status and currency checks on two
  accounts, and explicit locks keep those in one readable place.
- **`SERIALIZABLE`:** it also works, but it needs retries on serialization errors.
- **A lock in Node's memory:** it breaks as soon as there are two API instances.

**Trade-off:** requests on one very busy account queue behind each other. Each transaction
is a few short queries, so the wait is small. For a truly hot account, see "With more time".

## 6. A transaction's life: PENDING → SUCCESS or FAILED

1. **Check that the accounts exist.** If not, it's a `404`, and nothing is recorded.
2. **Insert the transaction as `PENDING`, in its own short commit.** This gives it a
   reference number and claims the idempotency key.
3. **Move the money** (section 5). If a business rule says no:
   - everything is rolled back;
   - the transaction is set to `FAILED` with the reason;
   - the client gets a `422` with the reference number.

   `FAILED` is recorded because a refused attempt is a real event: the reports show the
   failure rate and its reasons, and staff can look it up.

4. **If the server crashes, or the database goes away, between steps 2 and 3,** nothing has
   moved and the row stays `PENDING`. The recovery job below finishes it.

### The recovery job: stuck PENDING → FAILED

Every minute, each API process runs `PendingRecovery.run()`
(`src/modules/transactions/pending-recovery.ts`). It marks transactions that are still
`PENDING` after 5 minutes (`PENDING_TIMEOUT_MINUTES`) as `FAILED` with the reason
`TIMED_OUT`, and writes one audit row per transaction, done by "the system" (no staff
user).

- **Why `FAILED` is the truth:** `SUCCESS` is written in the same DB transaction as the
  balances and the ledger. So a row that is still `PENDING` never had its money moved:
  that DB transaction either never committed, or hasn't yet.
- **A slow request, not a dead one:** a request may still be waiting for its locks when it
  gets cancelled. Then its `markSuccess` (`WHERE status = 'PENDING'`) finds the row
  `FAILED`, changes nothing and throws. Everything it did is rolled back, and it answers
  `422 TIMED_OUT`, the same answer a retry with that key gets. A test holds an account
  lock to make a request wait, cancels it, and checks that no money moved.
- **The query:** a CTE picks the batch, and the `UPDATE` joins it:
  `WITH stale AS MATERIALIZED (SELECT id ... WHERE status = 'PENDING' AND created_at <
now() - 5 minutes ORDER BY created_at LIMIT 100 FOR UPDATE SKIP LOCKED) UPDATE ... FROM
stale`. The `SELECT` uses the partial index `transactions_pending_idx`, which only holds
  `PENDING` rows, so it stays tiny however big the table grows. Batches of 100, each its
  own short DB transaction, until a batch comes back smaller than that.
- **A bug that breaking the code found:** the first version was
  `UPDATE ... WHERE id IN (SELECT ... LIMIT 100 FOR UPDATE SKIP LOCKED)`. Making the job
  stop after its first batch didn't fail any test, and that was the clue. `EXPLAIN` showed
  that Postgres can run that `IN` as a nested loop that runs the subquery again for every
  row it compares. Each run skipped the rows the statement had just changed, so it took
  new ones: one statement with `LIMIT 3` updated 13 rows. Postgres picks that plan only
  with some table statistics. A CTE that locks rows always runs exactly once. The test now
  forces the bad plan (`SET LOCAL enable_material = off`, ...) and checks that a batch
  never goes over its limit. The old query fails it, the CTE passes.
- **Safe with several API instances:** every instance runs the job, with no coordination.
  `FOR UPDATE SKIP LOCKED` locks the rows it picks and skips rows someone else holds:
  another instance's batch, or a request writing its ledger rows right now (the foreign
  key check locks its transaction row). Each row is cancelled by exactly one runner, and
  gets exactly one audit row. A test runs two at once and checks exactly that. On top,
  `WHERE status = 'PENDING'` in both statements means a finished row is never touched, and
  the trigger from section 4 would refuse it anyway.
- **In one process, runs never overlap:** `repeatEvery` (`src/shared/repeat.ts`) waits a
  minute after a run has ended, instead of `setInterval`, which fires on time even while
  the last run is still going. On shutdown it waits for a run in progress before the
  database pool closes.
- **Rejected: an advisory lock** (`pg_try_advisory_xact_lock`), so only one instance runs
  the job at a time. It would work, but it's a second mechanism on top of the row locks
  that the job needs anyway, and it stops instances from sharing a big backlog.
- **Rejected: a separate cron container or `pg_cron`.** It's one more thing to deploy
  and watch. Inside the API it's a few lines, and it's tested like the rest of the code.
- **Why 5 minutes:** a normal request takes milliseconds. The limit only has to be longer
  than any real wait for a lock, and if a request ever waits longer, the result is still
  correct: it's cancelled and moves nothing.

## 7. Idempotency-Key

Every money request must send an `Idempotency-Key` header. It's stored with a `UNIQUE`
constraint, so the database, not the code, decides which of two parallel copies wins.

**When a key comes again:**

| The first request    | The answer now                                                             |
| -------------------- | -------------------------------------------------------------------------- |
| `SUCCESS`            | The same `201` and body, plus `Idempotent-Replayed: true`. No money moves. |
| `FAILED`             | The same `422`                                                             |
| Still `PENDING`      | `409 TRANSACTION_IN_PROGRESS`: try again later                             |
| Had a different body | `422 IDEMPOTENCY_KEY_REUSED`: the client has a bug                         |

**In the web app:**

- A money form makes a new key each time it opens, and again whenever a field changes,
  because a changed form is a new request.
- It **keeps** the key only when the answer was lost (a network error or a 5xx), so
  pressing the button again is a safe retry.

**Rejected:** relying on the button being disabled. That stops double clicks, but not a
network retry or a second tab.

## 8. Account history

`GET /api/accounts/:id/transactions` supports:

- a date range;
- type;
- a minimum and maximum amount;
- sorting by `createdAt` or `amount`;
- pages of up to 100 rows, with a total count.

**Safety:**

- Filters are always query **parameters**, never string concatenation.
- The sort field comes from a **whitelist** of names that the repository maps to columns,
  so `?sortBy=amount; DROP TABLE …` is a `400`.

**Pagination:** offset pages (`page`, `pageSize`) with an `id` tie-breaker, so a row never
shows up on two pages.

**Rejected:** keyset (cursor) pagination is faster on very deep pages, but the UI shows page
numbers and a total, which offsets give directly.

**Trade-off:** page 5,000 of a huge account would be slow. Nobody pages that far by hand;
an export or an infinite scroll would use keyset pagination.

## 9. Reports are SQL

The work happens in PostgreSQL with `GROUP BY`, `SUM`, `COUNT … FILTER (WHERE …)` and
`date_trunc('day' | 'week' | 'month', …)`. Node gets a few result rows, never thousands
of transactions.

**What the reports do:**

- **Money is always grouped per currency.** Adding TRY and USD together means nothing.
- **Amounts count `SUCCESS` only** (money that really moved). **Counts include `FAILED`**
  (attempts).
- **Transfers are shown on their own.** They move money inside the bank, so they aren't
  "money in" or "money out" of it.
- **The period name** goes into `date_trunc` from a whitelist.
- **Days are Istanbul days** (see below).

**The account report** is a statement:

- the opening balance is the last `balance_after` before the range;
- then money in and out;
- then the closing balance.

Each balance is read from one index entry.

**At a larger scale:** a read replica for reports, or materialized views refreshed every
few minutes.

### Days are Istanbul days

**Decision:** every place that cuts time into days uses one constant,
`BUSINESS_TIME_ZONE = 'Europe/Istanbul'`, in `src/shared/date-range.ts`:

- the `from` / `to` filters of the history and the reports;
- `date_trunc` for days, weeks and months, on `created_at AT TIME ZONE 'Europe/Istanbul'`;
- the opening and closing balance of the account report.

Timestamps are still stored as `TIMESTAMPTZ` and returned in UTC. Only the day cut
changes.

**Why:** the bank and its staff are in Istanbul. A transfer at 00:30 on 8 Dec is an
8 Dec transfer to them, but in UTC it's still 7 Dec 21:30. With UTC days, everything
between midnight and 03:00 landed on the wrong day, week or month.
`tests/integration/reports.test.ts` and `history.test.ts` have transactions at 00:30
Istanbul time that failed before the change.

**How:** the day's start is worked out in SQL:
`('2026-12-08'::date)::timestamp AT TIME ZONE 'Europe/Istanbul'` is the moment Istanbul's
clock shows midnight (7 Dec 21:00 UTC). PostgreSQL works it out once per query, so the
history index is still used (checked with `EXPLAIN`).

**Rejected:**

- **A fixed `+03:00` offset in the code:** it's right today, but Turkey changed its clocks
  until 2016. The zone name lets PostgreSQL apply the right rule for any date.
- **The viewer's own time zone, sent with each request:** two people would see different
  numbers for "the same" day. A bank's daily report should have one answer.

**Trade-off:** one zone for the whole bank. A bank in several countries would store a zone
per branch or per account.

## 10. Security and operations

**Access: staff logins with a server-side session**

- **Passwords** are stored as **argon2id** hashes, the first choice of the OWASP password
  storage guide: slow and memory-hungry on purpose, so guessing from a stolen hash is
  expensive.
- **Login** (`POST /api/auth/login`) gives the same answer for a wrong email and a wrong
  password. For an unknown email it still checks the password against a dummy hash, so the
  response time doesn't reveal which emails belong to staff either. A deactivated user is
  only told so after the right password.
- **The session:** a login stores a row in `staff_sessions` and puts a random 256-bit token
  in a cookie that is **httpOnly** (JavaScript can't read it, so an XSS bug can't steal
  it), **Secure** (HTTPS only), **SameSite=Lax** and limited to the path `/api`. The table
  keeps only a SHA-256 of the token, so a leaked backup holds no usable sessions.
- **Every `/api` request looks the session up** (one primary-key query, before the body is
  parsed). Logout, the 8-hour expiry and deactivating a user all take effect on the very
  next request.
- **Why a session table, not a JWT?** A JWT is checked without the database. That's its
  strength and its problem: it can't be taken back before it expires. Logout, a
  deactivated user or a stolen token would need a deny list in the database, which is a
  session table again. One indexed query per request costs little at this size.
- **CSRF:** the browser sends the cookie by itself, so another website could try to make a
  logged-in teller's browser post a transfer. `SameSite=Lax` already keeps the cookie off
  cross-site `POST`s. On top of that, a request that changes data is refused with `403`
  when the browser says another site started it (`Sec-Fetch-Site`, or `Origin` in older
  browsers). These headers are set by the browser and a page can't fake them. It also
  covers what Lax lets through: a sibling subdomain counts as the "same site". `GET`
  requests never change anything. A CSRF token would work too, but needs more code on
  both sides for no extra protection here.
- **Password guessing:** at most 10 failed logins per IP address in 15 minutes
  (`express-rate-limit`), then `429` even with the right password. Successful logins don't
  count, so a branch whose tellers share one IP isn't locked out.
- **Too many changes:** at most 60 requests that change data (`POST`, `PATCH`) per IP
  address per minute (`WRITE_RATE_LIMIT_PER_MINUTE`), then `429`. Reading isn't limited.
  A teller makes a few changes a minute; a script filling the public demo makes hundreds.
- **Behind a proxy** (the host's load balancer), every request comes from the proxy's
  address. `TRUST_PROXY=1` tells Express to take the visitor's address from
  `X-Forwarded-For`, so each visitor has their own limits. Only as many hops as set: that
  header is easy to fake, and a test checks that a made-up one is ignored without a proxy.
- **No API key any more.** The old shared key had no identity (the audit log needs "who"),
  couldn't be taken back from one client, and the browser had to keep it in
  `localStorage`. A script logs in like a person (see the `curl` example in the README).
- `/health`, `/docs` and the login itself are public. `/health` also pings the database,
  so Docker can mark the container unhealthy.

**Roles: checked in one middleware**

- Two roles. A **TELLER** works with customers, accounts and money, and sees history and
  reports. An **ADMIN** can do all of that, and also make an account passive or active
  again and read the audit log.
- **One place:** `requireRole('ADMIN')` (`src/modules/auth/require-role.ts`), put on the
  route it protects: `router.patch('/accounts/:id/status', requireRole('ADMIN'), ...)`.
  Reading the routes file shows who may call what. Every other `/api` route is open to any
  logged-in user. `401` = not logged in, `403 FORBIDDEN` = logged in but not allowed.
- **Rejected: checks inside the services.** Every service call would then need the user's
  role, and the rules would be spread over many files. A rule that depends on the data
  (say, "only accounts of your own branch") would have to go in the service, but there's
  none yet.
- **Two roles where ADMIN is TELLER plus a little** don't need a permissions table. That
  would come with a third role whose rights don't simply contain another's.
- **The web app hides** what a teller can't use: the Activity link and the status switch.
  That's for a clean screen, not for safety: the API refuses the request either way.

**Audit log: who did what, in the same transaction**

- `audit_log` gets one row per change:
  - a customer added or edited;
  - an account opened, or its status changed;
  - every finished money request, `SUCCESS` or `FAILED`.

  Each row has the staff user, the action, the record (type and id), a time and `details`
  (JSONB).

- **Written in the same DB transaction as the change**, through the caller's `trx`. If
  the change is rolled back, so is its row. A change can't be saved without its row:
  a test points the row at a staff user that doesn't exist, so the insert fails, and
  checks that the customer, or the deposit, is then not saved either.
- **`details` is a snapshot** of that moment: the old and new status, the old and new email
  (read with a row lock, so another request can't change the "before" in between), the
  amount and outcome of a transfer. A customer renamed later still shows the old name in
  old rows, as it was.
- **Append-only, enforced by the database:** the same trigger function as the ledger
  rejects `UPDATE`, `DELETE` and `TRUNCATE`. The reference to `staff_users` stops a staff
  user with audit rows from being deleted. Staff are deactivated instead, so the log can
  always say who.
- **Money:** a successful deposit, withdrawal or transfer writes its row in the same
  transaction as the balances and the ledger. A failed one writes it with the `FAILED`
  status. A replay of the same Idempotency-Key writes nothing, because nothing new
  happened. A request that crashed half-way writes nothing until the recovery job cancels
  it (section 6). That row, `TRANSACTION_TIMED_OUT`, is the only one without a staff user:
  a CHECK constraint allows a missing actor for that action, and only for it.
- **Rejected: database triggers on every table.** They would log rows, not actions: one
  transfer changes two accounts, a transaction and two ledger entries, which would be
  five rows nobody can read as "Deniz sent ₺250". They would also need the user id passed
  into the session (`SET LOCAL`) on every transaction. The services know the action and
  the user, so they write it.
- **Rejected: passing the user around invisibly** (`AsyncLocalStorage`). The controller
  passes `staffIdOf(req)` to the service as a normal argument, so every signature shows it
  needs one.
- **The Activity page** (admins) lists the log newest first, with filters for staff
  member, action and dates, and pages. Two indexes serve it: by time, and by staff user
  then time.

**Errors:** services throw typed errors (`NotFoundError`, `BusinessRuleError` ...). One
middleware turns them into `{ error: { code, message, details } }` with the right status.
Anything unexpected becomes a `500` without internal details.

**Logs:** pino, JSON, one line per request, with a request id that's also returned to the
client. That makes one request easy to find.

**Config:** checked with Zod at startup. A missing or invalid value stops the app at once
with a clear message, instead of failing later.

**Docker:**

- A multi-stage build: the final image has only the compiled API, production dependencies
  and the built web app.
- It runs as the `node` user, not root.
- Migrations run before the server starts.
- `SIGTERM` closes the server and the database pool cleanly.

**The web app is served by the API** in production. It's the same origin and the same
port, so no CORS is needed. In development, Vite forwards `/api` to the API, the same way.

## 11. Tests

| Level       | What                                                                                                               | Why this level                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| Unit        | Business rules, schemas, config, error handling, the transaction service with fake repositories                    | Fast. Every rule is checked without a database        |
| Integration | Every endpoint through HTTP (supertest) against a real PostgreSQL. Constraints and triggers. The concurrency tests | Locks, constraints and SQL can't be tested with mocks |
| Web         | Forms, filters, the date picker, the pages (Testing Library, mocked API)                                           | What a user sees and does, not the implementation     |
| Browser     | 5 flows in a real Chromium against the app in Docker (Playwright)                                                  | The pieces together: UI, API, database, cookies       |

Integration tests use their own `tellerdesk_test` database:

- It's rebuilt from the migrations at the start of every run. The setup refuses any
  database whose name doesn't end in `_test`.
- Each test creates its own customers and accounts, so tests don't depend on each other.
  History can't be deleted anyway.

### Do the tests catch real bugs?

A passing test only proves something if it fails when the code is wrong. So I removed each
protection on purpose, ran the tests, and put it back:

- **No row lock:** all 20 parallel withdrawals of 10 succeeded, so 200 was taken from an
  account holding 100. The concurrency test failed.
- **No sorted lock order:** 89 of the 100 opposite transfers failed with a deadlock. The
  concurrency test failed.
- **A broken business rule or report query:** the matching unit test or report test failed.

### Browser tests: few, and on purpose

The other tests already check the rules, the SQL and each screen. The browser tests check
that the pieces work together: a real browser, the built web app, the API, the database,
and the session cookie. So there are only five, one per thing a teller or admin really does
(log in, move money, a refused withdrawal, roles).

What keeps them stable:

- **Their own stack.** `npm run e2e` starts Docker Compose under another project name and
  other ports, with an empty database, and deletes it at the end
  ([e2e/stack.ts](e2e/stack.ts)). The same command works on any machine with Docker.
- **Find things the way a user does:** by role and label, never by CSS class:
  `getByRole('button', { name: 'Deposit' })`, `getByLabel('Amount')`. A restyle doesn't
  break them.
- **No sleeps.** Every check waits until it's true (Playwright's `expect` retries for a
  few seconds), so a slow request isn't a failure and a fast one isn't a race.
- **Each test makes its own data**, with a random ending on every name, and the Reports
  page is compared **before and after**, not with a fixed number. So the tests also pass
  against a database that already has data (`E2E_BASE_URL`), and in any order.
- **One worker, no retries.** The tests share one database, and the Reports page shows the
  whole bank. A retry would hide a test that fails now and then.

I planted seven bugs, one at a time, and each one failed a browser test: logout that keeps
the session on the server, a debit that adds money, a refused withdrawal that isn't
recorded, tellers seeing "Make passive", no "not enough balance" message, transfer
directions swapped, and a login that forgets the page you asked for. The third one passed
at first: the test only checked that "Not enough balance" appeared on Reports, and an
earlier run had already put it there. It now compares the count before and after.

## 12. Web app

- **Stack:** React 19, Vite, TanStack Query and Tailwind CSS.
  - TanStack Query handles server state: caching, loading and error states, and keeping
    the previous page visible while the next one loads.
  - Recharts draws the charts.
- **Activity** (admins only) shows the audit log in words ("Made an account passive",
  "Transfer ₺250.00 · Failed: Not enough balance"), each with a link to the record.
- **Login:** the app never sees the session cookie (it's httpOnly). It asks
  `GET /api/auth/me` who is logged in. A `401` from any request means the session ended,
  so the app shows the login page and then goes back to the page the user was on
  (`/login?next=...`). Only a path on this site is accepted as `next`, so a crafted link
  can't send someone to another website after logging in (open redirect).
- **Filters, pages, dates and the selected account live in the URL.** A view can be
  reloaded, shared or opened in a new tab, and Back works.
- **Every state is designed:**
  - loading skeletons that are the same size as the content;
  - empty states that say what to do;
  - errors with a retry;
  - form errors next to the field they belong to.
- **The design direction** was chosen from throwaway prototypes:
  [docs/ui-design.md](docs/ui-design.md).

## 13. The public demo

The same image as everywhere else, with `DEMO_MODE=true`. It changes two things:

- **The login page shows the demo logins** (a teller and an admin) with a one-click login.
  It gets them from `GET /api/demo-logins`, which is an empty list without demo mode, so
  no password is ever sent anywhere else. Rejected: building them into the web app with a
  Vite variable. The image would then differ between the demo and everywhere else.
- **The data can be reset:** `npm run demo:reset` drops every table, runs the migrations,
  and fills the bank with made-up data ([src/db/demo-reset.ts](src/db/demo-reset.ts)). It
  refuses to run without `DEMO_MODE=true`, and a test checks that.
  - **Why drop the tables?** History can't be deleted (the triggers, section 4), on
    purpose. A reset that needed a way around that would be a hole in it. Dropping the
    tables is what the integration tests do too.
  - **When:** every night at 03:00 Istanbul time, from a GitHub Actions schedule
    ([.github/workflows/demo-reset.yml](.github/workflows/demo-reset.yml)), and by hand
    from the Actions tab. A timer inside the API was rejected: a free host puts the app to
    sleep when nobody uses it, and a sleeping app doesn't run timers.

**The demo data** ([src/db/demo-data.ts](src/db/demo-data.ts)): 10 customers and close to 400
transactions over the last 90 days, so the Reports chart has something to show.

- **Written as rows, not through the API.** The history must be in the past, and the
  database stamps every row it writes with `now()`. So the script writes the rows itself,
  but with the API's parts: every movement goes through the same `checkTransactionRules`
  (a big withdrawal really fails for "not enough balance", money for the passive account
  really fails), and the audit rows have the same `details`. At the end the database
  checks that every balance equals the sum of its ledger, or nothing is saved.
- **The same every time:** a fixed random seed (Math.random would change it on every
  reset). Only the dates move, so the history always ends today. A test checks this.

**Secrets** live only in the host's settings and in GitHub's secret store
(`DEMO_DATABASE_URL`, for the nightly reset), never in the repo. The demo passwords are
not secrets: they're on the login page.

## Known limitations

- **Deposits and withdrawals have one side.** A deposit is a `CREDIT` with no matching
  `DEBIT` inside the system, because the cash comes from outside. A full double-entry book
  would post the other side to a cash/clearing account (see "With more time").
- **The date inside a reference number is the UTC date** (`TRX-20261207-…` for a
  transfer at 00:30 on 8 Dec in Istanbul). The database sets it in a migration, and it's
  only an identifier, never used to filter. Changing it would need a new migration.
- **The rate limits are counted in memory, per API process.** With several processes
  each one counts on its own, and a restart forgets the counts. A shared store (Redis, or
  a PostgreSQL table) would fix it.
- **Sessions have no idle timeout.** A session lasts 8 hours from the login, even when
  nobody uses it. A bank would also end it after, say, 15 idle minutes.
- **The money forms need HTTPS or `localhost`.** `crypto.randomUUID()` (the idempotency
  key) and the copy button only work in a secure context. Plain HTTP on another host would
  break them.
- **Account search** uses `ILIKE '%text%'`, which reads every account. It's fine at this
  size, and capped at 10 results.
- **The activity chart** leaves out days with no transactions instead of drawing them as 0.
- **Roles are read on every request**, so a changed role works at once. But there's no
  screen to manage staff yet: users, roles and deactivation are changed in the database.
- **Logins are not in the audit log.** Only changes are. Failed logins are only counted
  for the rate limit, not kept.

## With more time

1. **A cash/clearing account**, so every movement has two sides and the whole ledger adds
   up to zero.
2. **A staff admin screen:** add users, change roles, deactivate, all audit-logged; and
   log-ins and failed log-ins in the audit log.
3. **An outbox table** written in the same transaction, so other services (notifications,
   fraud checks) get every money event exactly once.
4. **Rate limits in a shared store**, so they hold across several API processes.
5. **Keyset pagination and a CSV export** for long histories and reports.
6. **Monthly partitions** for `ledger_entries` and `transactions` when they grow into the
   hundreds of millions of rows. Old partitions could also be archived.
7. **A `pg_trgm` index** for the account and customer search.
8. **Migrations as their own deploy step** in CI, instead of on container start. That
   matters once there's more than one API instance.
9. **For one extremely busy account:** a queue per account, or splitting its balance into
   sub-accounts, so requests don't all wait on one row lock.
10. **An alert when the recovery job cancels anything.** It logs a warning now; a stuck
    request means something crashed, and someone should look.
