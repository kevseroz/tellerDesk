# TellerDesk

A money-transfer system for a small bank, built to explore concurrency and data
consistency.

It's a REST API for customers, accounts in TRY / USD / EUR, deposits, withdrawals,
transfers between accounts, account history and reports, with a back-office web app for
bank staff.

The API makes sure that money is never lost or created by mistake:

- every movement is written to an append-only ledger that can't be changed, and a transfer
  is a debit and a credit in the same database transaction (double-entry);
- accounts are locked while money moves, so parallel requests can't overspend a balance;
- an `Idempotency-Key` means a retried request never moves money twice.

The reasons for these choices, and what I rejected, are in [ARCHITECTURE.md](ARCHITECTURE.md).

**Stack:** Node.js 22, TypeScript, Express 5, PostgreSQL 16, Knex, Zod, pino, Vitest.
The web app uses React 19, Vite, TanStack Query, Tailwind CSS and Recharts. Browser tests
use Playwright.

## Screenshots

The back-office web app, with made-up demo customers.

**An account:** the balance with this month's money in and out, and its movements
filtered to withdrawals between 50 and 1000, largest first.

![Account page with the balance card and filtered movements](docs/screenshots/account.png)

**A transfer:** the receiver's account is checked, and its owner is shown before any money
moves.

![Transfer dialog with the receiver confirmed](docs/screenshots/transfer.png)

**Reports:** the success rate and why transactions failed, money per currency, and a daily
chart.

![Reports page with the success-rate banner and the activity chart](docs/screenshots/reports.png)

**Customers:** search by name or email.

![Customers list filtered by a search](docs/screenshots/customers.png)

## Run it

You need Docker.

```sh
docker compose up --build
```

If port 5432 or 3000 is already in use, start with
`DB_PORT=5433 API_PORT=3001 docker compose up --build` (the web app is then on port 3001).

| What                  | Where                        |
| --------------------- | ---------------------------- |
| Web app               | http://localhost:3000        |
| API docs (Swagger UI) | http://localhost:3000/docs   |
| Health check          | http://localhost:3000/health |

Log in with one of the demo staff users:

| Role   | Email                    | Password           |
| ------ | ------------------------ | ------------------ |
| Teller | `teller@tellerdesk.test` | `teller-demo-pass` |
| Admin  | `admin@tellerdesk.test`  | `admin-demo-pass`  |

When the API container starts, it runs the migrations and creates these two users
(`src/db/seed.ts`; an existing user is never changed).

The bank starts empty. For made-up customers with 90 days of history, start with
`DEMO_MODE=true docker compose up --build` and then run
`docker compose exec api node dist/db/demo-reset.js`. It deletes everything first, so it
only runs in demo mode. Demo mode also shows the demo logins on the login page.

A **teller** works with customers, accounts and money. An **admin** can also make an
account passive or active again, and sees **Activity**: who changed what, and when.

## Try the API

Every route is under `/api` and needs a login. The login answer sets a session cookie,
which `curl` keeps in a file with `-c` and sends back with `-b`, as a browser would.
Amounts are **strings** with at most 2 decimals (`"100.50"`), so no precision is lost on
the way. Each money request needs its own `Idempotency-Key`: any unique string, for
example a UUID.

```sh
API=http://localhost:3000/api
JAR=$(mktemp)   # the cookie file

# 0. Log in
curl -s -c $JAR -X POST $API/auth/login -H 'Content-Type: application/json' \
  -d '{"email": "teller@tellerdesk.test", "password": "teller-demo-pass"}'

# 1. A customer, then an account for them (use the "id" from each answer)
curl -s -X POST $API/customers -b $JAR -H 'Content-Type: application/json' \
  -d '{"fullName": "Ada Yılmaz", "email": "ada@example.com"}'
curl -s -X POST $API/customers/<customerId>/accounts -b $JAR -H 'Content-Type: application/json' \
  -d '{"currency": "TRY"}'

# 2. Put money in
curl -s -X POST $API/transactions/deposit -b $JAR -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"accountId": "<accountId>", "amount": "500.00"}'

# 3. Send some of it to another TRY account
curl -s -X POST $API/transactions/transfer -b $JAR -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"sourceAccountId": "<accountId>", "targetAccountId": "<otherAccountId>", "amount": "120.25", "description": "Rent"}'

# 4. History of the account, and two reports
curl -s "$API/accounts/<accountId>/transactions?type=TRANSFER&from=2026-12-01&sortBy=amount&sortOrder=desc" -b $JAR
curl -s "$API/reports/periodic?period=week" -b $JAR
curl -s "$API/reports/status" -b $JAR
```

If you send the same request again with the same key, you get the first answer back,
with an `Idempotent-Replayed: true` header, and no money moves. The same key with a
different body is refused.

### Endpoints

|                                                                        |                                                                                                   |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `POST /api/auth/login` · `/logout`, `GET /api/auth/me`                 | Log in (sets the session cookie), log out, the logged-in user                                     |
| `GET /api/audit-log`, `GET /api/staff-users`                           | Admins only: who did what and when (filter by person, action, dates; paged), and the staff list   |
| `POST/GET /api/customers`, `GET/PATCH /api/customers/:id`              | Create, list (paged, search by name or email), read and edit customers                            |
| `POST/GET /api/customers/:id/accounts`                                 | Open an account, list a customer's accounts                                                       |
| `GET /api/accounts/:id`, `GET /api/accounts/by-number/:number`         | One account, with its balance                                                                     |
| `PATCH /api/accounts/:id/status`                                       | Admins only: `ACTIVE` or `PASSIVE` (a passive account can't send or receive money)                |
| `GET /api/accounts?search=&currency=`                                  | Find an account by owner name or part of its number (used for picking a transfer receiver)        |
| `POST /api/transactions/deposit` · `/withdraw` · `/transfer`           | Move money (needs `Idempotency-Key`)                                                              |
| `GET /api/transactions/:referenceNo`                                   | One transaction and what it did to each account                                                   |
| `GET /api/accounts/:id/transactions`                                   | Account history: date range, type, min/max amount, sorting, pages                                 |
| `GET /api/reports/summary` · `/periodic` · `/status` · `/accounts/:id` | Money in/out per currency, per day/week/month, success and failure rates, one account's statement |

The full contract, with every field and error, is in [docs/openapi.yaml](docs/openapi.yaml)
and at `/docs`.

### Errors

Every error has the same shape:

```json
{
  "error": {
    "code": "INSUFFICIENT_FUNDS",
    "message": "Account balance is not enough",
    "details": { "referenceNo": "TRX-20261209-00000042" }
  }
}
```

| Status | When                                                                                                                        |
| ------ | --------------------------------------------------------------------------------------------------------------------------- |
| `400`  | The request is invalid (missing field, an amount like `10.123`, a bad date)                                                 |
| `401`  | Not logged in, or the session has ended. At login: a wrong email or password, or a deactivated user                         |
| `403`  | Logged in, but your role may not do this (`FORBIDDEN`); or a change sent from another website                               |
| `404`  | The customer, account or transaction doesn't exist                                                                          |
| `409`  | It clashes with existing data: an email that's already used, or a request with this key is still running                    |
| `422`  | A business rule says no: not enough balance, passive account, different currencies, or a key reused for a different request |
| `429`  | Too many failed logins from this address (10 in 15 minutes)                                                                 |

A transfer refused by a business rule is still saved, as `FAILED` with its reason.
That way it shows up in the reports.

A request that got stuck half-way (say the server crashed) stays `PENDING`. A background
job in the API cancels it after 5 minutes (`PENDING_TIMEOUT_MINUTES`): `FAILED` with
`TIMED_OUT`, and no money moves. Admins see it on the Activity page, done by "System".

## Develop locally

You need Node.js 22 and Docker (for PostgreSQL).

```sh
npm ci
cp .env.example .env
npm run db:up          # PostgreSQL only, in Docker
npm run db:migrate
npm run db:seed        # the demo staff users (see "Run it")
npm run dev            # API on http://localhost:3000
```

The web app, in a second terminal. Vite forwards `/api` to the API, so no CORS setup
is needed:

```sh
cd web
npm ci
npm run dev            # http://localhost:5173
```

## Tests

```sh
npm run db:up          # the integration tests need PostgreSQL
npm test               # API: unit + integration tests
npm run test:unit      # only the unit tests, no database needed
cd web && npm test     # web app
npm run e2e            # browser tests: builds and starts its own Docker stack
```

- **Unit tests** check the business rules, validation, config and error handling without
  a database.
- **Integration tests** call the real HTTP API against a real PostgreSQL. They include
  the concurrency tests in [tests/integration/concurrency.test.ts](tests/integration/concurrency.test.ts):
  - 20 parallel withdrawals from one account;
  - 50 + 50 transfers between two accounts in both directions at once;
  - transfers in a circle;
  - the same key sent 5 times at once;
  - a final check that every balance equals the sum of its ledger.
- Integration tests use a separate `tellerdesk_test` database, never the development data.
  Docker creates it the first time the database volume is created. If your volume is
  older than that: `docker compose exec db createdb -U tellerdesk tellerdesk_test`.
- **Web tests** (Vitest and Testing Library) cover the forms, filters, the date picker and
  the pages, with a mocked API.
- **Browser tests** (Playwright, Chromium) click through the real app in Docker: log in
  and land on the page you asked for; add two customers, open accounts, deposit, transfer,
  and check the balances, the movements on both sides and the Reports page; a withdrawal
  larger than the balance; what a teller and an admin can each see and do.
  - `npm run e2e` starts its own stack (project `tellerdesk-e2e`, port 3100) with an empty
    database, and deletes it at the end. Your own stack on port 3000 is not touched.
  - Against an app that is already running: `E2E_BASE_URL=http://localhost:3000 npm run e2e`.
  - The first time, install the browser: `npx playwright install chromium`.
  - A failed test keeps a trace: `npx playwright show-trace test-results/…/trace.zip`.

Also: `npm run typecheck`, `npm run lint` and `npm run format:check` (the web app has the
same first two).

## Project layout

```
src/
  app.ts, server.ts      the Express app (no port, so tests can use it) and the process that starts it
  container.ts           creates repositories → services → controllers, in one place
  config/                environment variables, checked with Zod at startup
  db/                    Knex, migrations (schema, constraints, indexes, triggers), seed and demo data
  modules/               one folder per feature: routes → controller → service → repository
    auth/ audit/ customers/ accounts/ transactions/ history/ reports/
  shared/                errors, middlewares (request id + logs, CSRF check, errors), money, dates, pages
  web-app.ts             serves the built web app in production
tests/unit, tests/integration
e2e/                     browser tests (Playwright) and the Docker stack they run against
web/                     the back-office web app (React)
.github/workflows/      the nightly reset of the public demo
docs/                    OpenAPI spec, EXPLAIN ANALYZE of the history query, UI design notes
```

## More documents

- [ARCHITECTURE.md](ARCHITECTURE.md): the decisions, the alternatives and what I'd do with
  more time.
- [docs/explain-account-history.md](docs/explain-account-history.md): how PostgreSQL runs
  the history query on 200,000 rows, and which index it uses.
- [docs/ui-design.md](docs/ui-design.md): how the look of the web app was chosen.
