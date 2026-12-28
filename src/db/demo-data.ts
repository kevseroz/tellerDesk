import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import type { Account } from '../modules/accounts/account.repository';
import type { Currency } from '../modules/accounts/account.schemas';
import type { Transaction, TransactionType } from '../modules/transactions/transaction.repository';
import {
  checkTransactionRules,
  TransactionRuleError,
  type FailureReason,
} from '../modules/transactions/transaction.rules';
import { moneyAuditDetails } from '../modules/transactions/transaction.service';
import { Decimal } from '../shared/money';

// Fake customers with a few months of history, for the public demo (src/db/demo-reset.ts).
//
// The history has to be in the past, so the Reports chart has something to show. The API
// can't do that: the database stamps every row with now(). So this file writes the rows
// itself, the same rows the API would write:
// - every movement goes through the API's own rules (checkTransactionRules), so a
//   withdrawal larger than the balance, or money for a passive account, is FAILED here too;
// - a SUCCESS has its ledger entries with the balance after them; a FAILED has none;
// - every action has its audit row, with the same details the services write.
// At the end the database checks that every balance equals the sum of its ledger.
//
// The data is made up but the same every time (fixed random seed). The dates move: the
// history always ends at `now`.

type DemoCustomer = {
  fullName: string;
  email: string;
  phone: string | null;
  currencies: Currency[];
  salary?: number; // in lira, paid on the 15th
};

const DEMO_CUSTOMERS: DemoCustomer[] = [
  {
    fullName: 'Ayşe Yılmaz',
    email: 'ayse.yilmaz@example.com',
    phone: '+90 532 410 1201',
    currencies: ['TRY', 'USD'],
    salary: 48000,
  },
  {
    fullName: 'Mehmet Kaya',
    email: 'mehmet.kaya@example.com',
    phone: '+90 533 410 1202',
    currencies: ['TRY'],
    salary: 39000,
  },
  {
    fullName: 'Zeynep Demir',
    email: 'zeynep.demir@example.com',
    phone: null,
    currencies: ['TRY', 'EUR'],
    salary: 52000,
  },
  {
    fullName: 'Emre Şahin',
    email: 'emre.sahin@example.com',
    phone: '+90 535 410 1204',
    currencies: ['TRY'],
  },
  {
    fullName: 'Elif Çelik',
    email: 'elif.celik@example.com',
    phone: '+90 536 410 1205',
    currencies: ['TRY', 'USD'],
    salary: 61000,
  },
  {
    fullName: 'Burak Öztürk',
    email: 'burak.ozturk@example.com',
    phone: '+90 542 410 1206',
    currencies: ['TRY'],
  },
  {
    fullName: 'Defne Aydın',
    email: 'defne.aydin@example.com',
    phone: null,
    currencies: ['TRY', 'EUR'],
  },
  {
    fullName: 'Can Koç',
    email: 'can.koc@example.com',
    phone: '+90 544 410 1208',
    currencies: ['TRY'],
    salary: 35000,
  },
  {
    fullName: 'Hakan Yıldız',
    email: 'hakan.yildiz@example.com',
    phone: '+90 545 410 1209',
    currencies: ['TRY', 'USD'],
  },
  {
    fullName: 'Merve Doğan',
    email: 'merve.dogan@example.com',
    phone: '+90 505 410 1210',
    currencies: ['TRY'],
    salary: 44000,
  },
];

const TRANSFER_NOTES = ['Rent', 'Dinner', 'Gift', 'Shared bills', 'Paying back', 'Phone repair'];

// Opening deposit, a cash withdrawal and a transfer: [smallest, largest] amount.
const AMOUNTS: Record<Currency, { opening: number[]; cash: number[]; transfer: number[] }> = {
  TRY: { opening: [5000, 20000], cash: [200, 2500], transfer: [100, 3000] },
  USD: { opening: [500, 2000], cash: [50, 400], transfer: [20, 500] },
  EUR: { opening: [300, 1500], cash: [50, 300], transfer: [20, 400] },
};

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
// Turkey is UTC+3 all year (no summer time since 2016).
const ISTANBUL_OFFSET = 3 * HOUR;

export type DemoOptions = {
  tellerId: string; // does most of the work
  adminId: string; // does some, and makes one account passive
  now?: Date; // the history ends here
  days?: number; // and starts this many days earlier
};

// A step of the story, in time order. Each one becomes rows in the database.
type Step =
  | { at: number; kind: 'customer'; customer: CustomerRow }
  | { at: number; kind: 'account'; account: Account }
  | { at: number; kind: 'passive'; account: Account }
  | {
      at: number;
      kind: 'money';
      type: TransactionType;
      source?: Account;
      target?: Account;
      amount: number;
      description: string;
    };

type CustomerRow = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  created_at: Date;
  updated_at: Date;
};

export async function seedDemoData(db: Knex, options: DemoOptions) {
  const now = options.now ?? new Date();
  const days = options.days ?? 90;
  const random = randomNumbers(20261216);
  const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)];
  const between = ([min, max]: number[], step = 10) =>
    Math.round((min + random() * (max - min)) / step) * step;
  // A cash deposit has only a target, a cash withdrawal only a source.
  const cashMovement = (account: Account) =>
    random() < 0.6
      ? { type: 'DEPOSIT' as const, target: account }
      : { type: 'WITHDRAWAL' as const, source: account };

  // Midnight in Istanbul, `days` days ago. dayStart(n) is the start of day n after it.
  const firstDay = istanbulMidnight(now) - days * DAY;
  const dayStart = (day: number) => firstDay + day * DAY;
  const workingHours = (day: number) => dayStart(day) + 9 * HOUR + random() * 9 * HOUR; // 09-18

  return db.transaction(async (trx) => {
    const steps: Step[] = [];

    // 1. A new customer every three days, with their accounts and a first deposit.
    const accountNumbers = await nextNumbers(
      trx,
      'account_number_seq',
      DEMO_CUSTOMERS.reduce((sum, customer) => sum + customer.currencies.length, 0),
    );
    const accounts: Account[] = [];
    const customers = DEMO_CUSTOMERS.map((demo, index) => {
      const joinedDay = index * 3;
      const joinedAt = dayStart(joinedDay) + 10 * HOUR + index * MINUTE;
      const customer: CustomerRow = {
        id: randomUUID(),
        full_name: demo.fullName,
        email: demo.email,
        phone: demo.phone,
        created_at: new Date(joinedAt),
        updated_at: new Date(joinedAt),
      };
      steps.push({ at: joinedAt, kind: 'customer', customer });

      const own = demo.currencies.map((currency, position) => {
        const openedAt = joinedAt + (position + 1) * 5 * MINUTE;
        const account: Account = {
          id: randomUUID(),
          customerId: customer.id,
          accountNumber: accountNumbers[accounts.length],
          currency,
          balance: '0',
          status: 'ACTIVE',
          createdAt: new Date(openedAt),
          updatedAt: new Date(openedAt),
        };
        accounts.push(account);
        steps.push({ at: openedAt, kind: 'account', account });
        steps.push({
          at: openedAt + 2 * MINUTE,
          kind: 'money',
          type: 'DEPOSIT',
          target: account,
          amount: between(AMOUNTS[currency].opening, 100),
          description: 'Opening deposit',
        });
        return account;
      });
      return { ...demo, id: customer.id, joinedDay, accounts: own };
    });

    // 2. Every day except Sunday: salaries on the 15th, cash withdrawals and transfers.
    //    Only customers who joined on an earlier day take part.
    for (let day = 1; day <= days; day++) {
      const date = new Date(dayStart(day) + ISTANBUL_OFFSET); // its UTC fields = Istanbul date
      if (date.getUTCDay() === 0) continue;
      const active = customers.filter((customer) => customer.joinedDay < day);
      const withCurrency = (currency: Currency) =>
        active.flatMap((customer) => customer.accounts.filter((a) => a.currency === currency));

      for (const customer of active) {
        const lira = customer.accounts[0];
        if (customer.salary && date.getUTCDate() === 15) {
          steps.push({
            at: dayStart(day) + 9 * HOUR + random() * HOUR,
            kind: 'money',
            type: 'DEPOSIT',
            target: lira,
            amount: customer.salary,
            description: 'Salary',
          });
        }
        if (random() < 0.08) {
          steps.push({
            at: workingHours(day),
            kind: 'money',
            type: 'DEPOSIT',
            target: lira,
            amount: between([1000, 8000], 100),
            description: 'Cash deposit',
          });
        }
        if (random() < 0.22) {
          // Now and then a big one, which the balance can't always cover.
          const amount = between(AMOUNTS.TRY.cash) * (random() < 0.1 ? 6 : 1);
          steps.push({
            at: workingHours(day),
            kind: 'money',
            type: 'WITHDRAWAL',
            source: lira,
            amount,
            description: 'Cash withdrawal',
          });
        }
      }

      for (const currency of ['TRY', 'USD', 'EUR'] as const) {
        const candidates = withCurrency(currency);
        // Lira moves every day, dollars and euros less often.
        const count = currency === 'TRY' ? 1 + Math.floor(random() * 2) : random() < 0.35 ? 1 : 0;
        for (let i = 0; i < count && candidates.length >= 2; i++) {
          const source = pick(candidates);
          const target = pick(
            candidates.filter((account) => account.customerId !== source.customerId),
          );
          if (!target) continue;
          steps.push({
            at: workingHours(day),
            kind: 'money',
            type: 'TRANSFER',
            source,
            target,
            amount: between(AMOUNTS[currency].transfer),
            description: pick(TRANSFER_NOTES),
          });
        }
        if (currency !== 'TRY' && candidates.length > 0 && random() < 0.3) {
          steps.push({
            at: workingHours(day),
            kind: 'money',
            ...cashMovement(pick(candidates)),
            amount: between(AMOUNTS[currency].cash),
            description: 'Cash',
          });
        }
      }
    }

    // 3. Twelve days ago an admin made Hakan's dollar account passive. Money for it fails
    //    from then on, like it would in the API.
    const hakan = customers.find((customer) => customer.fullName === 'Hakan Yıldız')!;
    const hakanDollars = hakan.accounts.find((account) => account.currency === 'USD')!;
    steps.push({ at: dayStart(days - 12) + 11 * HOUR, kind: 'passive', account: hakanDollars });

    // Nothing in the future: today's story stops at `now`.
    const story = steps.filter((step) => step.at <= now.getTime()).sort((a, b) => a.at - b.at);

    // 4. Play the story, in time order, into rows.
    const moneySteps = story.filter((step) => step.kind === 'money');
    const references = await nextNumbers(trx, 'transaction_reference_seq', moneySteps.length);
    const customerRows: CustomerRow[] = [];
    const transactionRows: Record<string, unknown>[] = [];
    const ledgerRows: Record<string, unknown>[] = [];
    const auditRows: Record<string, unknown>[] = [];
    const audit = (at: number, actorId: string, entry: Record<string, unknown>) =>
      auditRows.push({ ...entry, actor_id: actorId, created_at: new Date(at) });
    const byWhom = () => (random() < 0.15 ? options.adminId : options.tellerId);
    const nameOf = (customerId: string) =>
      customers.find((customer) => customer.id === customerId)!.fullName;

    for (const step of story) {
      if (step.kind === 'customer') {
        customerRows.push(step.customer);
        audit(step.at, options.tellerId, {
          action: 'CUSTOMER_CREATED',
          entity_type: 'CUSTOMER',
          entity_id: step.customer.id,
          details: { fullName: step.customer.full_name, email: step.customer.email },
        });
      } else if (step.kind === 'account') {
        const { account } = step;
        audit(step.at, options.tellerId, {
          action: 'ACCOUNT_OPENED',
          entity_type: 'ACCOUNT',
          entity_id: account.id,
          details: {
            accountNumber: account.accountNumber,
            currency: account.currency,
            customerId: account.customerId,
            customerName: nameOf(account.customerId),
          },
        });
      } else if (step.kind === 'passive') {
        step.account.status = 'PASSIVE';
        step.account.updatedAt = new Date(step.at);
        audit(step.at, options.adminId, {
          action: 'ACCOUNT_STATUS_CHANGED',
          entity_type: 'ACCOUNT',
          entity_id: step.account.id,
          details: { accountNumber: step.account.accountNumber, from: 'ACTIVE', to: 'PASSIVE' },
        });
      } else {
        const amount = step.amount.toFixed(2);
        let failureReason: FailureReason | null = null;
        try {
          checkTransactionRules({ source: step.source, target: step.target, amount });
        } catch (error) {
          if (!(error instanceof TransactionRuleError)) throw error;
          failureReason = error.reason;
        }

        const createdAt = new Date(step.at);
        const transaction: Transaction = {
          id: randomUUID(),
          referenceNo: `TRX-${createdAt.toISOString().slice(0, 10).replaceAll('-', '')}-${references[transactionRows.length].padStart(8, '0')}`,
          type: step.type,
          status: failureReason ? 'FAILED' : 'SUCCESS',
          amount,
          currency: (step.source ?? step.target)!.currency,
          sourceAccountId: step.source?.id ?? null,
          targetAccountId: step.target?.id ?? null,
          description: step.description,
          failureReason,
          createdAt,
          completedAt: new Date(step.at + 40),
        };
        transactionRows.push({
          id: transaction.id,
          reference_no: transaction.referenceNo,
          type: transaction.type,
          status: transaction.status,
          amount,
          currency: transaction.currency,
          source_account_id: transaction.sourceAccountId,
          target_account_id: transaction.targetAccountId,
          failure_reason: failureReason,
          description: transaction.description,
          created_at: createdAt,
          completed_at: transaction.completedAt,
        });

        // Like the API: the source is debited first, then the target credited.
        if (!failureReason) {
          for (const [account, direction] of [
            [step.source, 'DEBIT'],
            [step.target, 'CREDIT'],
          ] as const) {
            if (!account) continue;
            const balance = new Decimal(account.balance);
            account.balance = (
              direction === 'DEBIT' ? balance.minus(amount) : balance.plus(amount)
            ).toFixed(2);
            account.updatedAt = createdAt;
            ledgerRows.push({
              transaction_id: transaction.id,
              account_id: account.id,
              direction,
              amount,
              balance_after: account.balance,
              created_at: new Date(step.at + 20),
            });
          }
        }

        audit(step.at + 40, byWhom(), {
          action: transaction.type,
          entity_type: 'TRANSACTION',
          entity_id: transaction.id,
          details: moneyAuditDetails(transaction),
        });
      }
    }

    // 5. Write it all. The order matters for the foreign keys.
    await insertAll(trx, 'customers', customerRows);
    await insertAll(
      trx,
      'accounts',
      accounts.map((account) => ({
        id: account.id,
        customer_id: account.customerId,
        account_number: account.accountNumber,
        currency: account.currency,
        balance: account.balance,
        status: account.status,
        created_at: account.createdAt,
        updated_at: account.updatedAt,
      })),
    );
    await insertAll(trx, 'transactions', transactionRows);
    await insertAll(trx, 'ledger_entries', ledgerRows);
    await insertAll(trx, 'audit_log', auditRows);

    // 6. The same check as the tests: every balance written here is the sum of its ledger.
    const { rows } = await trx.raw(
      `SELECT count(*)::int AS wrong
       FROM accounts a
       WHERE a.id = ANY(?)
         AND a.balance <> (
           SELECT COALESCE(sum(CASE l.direction WHEN 'CREDIT' THEN l.amount ELSE -l.amount END), 0)
           FROM ledger_entries l
           WHERE l.account_id = a.id
         )`,
      [accounts.map((account) => account.id)],
    );
    if (rows[0].wrong > 0) {
      throw new Error(`Demo data is wrong: ${rows[0].wrong} balances don't match their ledger`);
    }

    return {
      customers: customerRows.length,
      accounts: accounts.length,
      transactions: transactionRows.length,
      failed: transactionRows.filter((row) => row.status === 'FAILED').length,
    };
  });
}

// The next `count` numbers of a database sequence, smallest first. pg returns a BIGINT
// as a string ("42"); sorted as a number, not as text ("10" before "9").
async function nextNumbers(trx: Knex.Transaction, sequence: string, count: number) {
  const { rows } = await trx.raw<{ rows: { n: string }[] }>(
    `SELECT nextval(?) AS n FROM generate_series(1, ?) ORDER BY n`,
    [sequence, count],
  );
  return rows.map((row) => row.n);
}

// In chunks: one INSERT with thousands of rows could pass Postgres's parameter limit.
async function insertAll(trx: Knex.Transaction, table: string, rows: object[]) {
  for (let i = 0; i < rows.length; i += 500) {
    await trx(table).insert(rows.slice(i, i + 500));
  }
}

function istanbulMidnight(date: Date): number {
  const local = new Date(date.getTime() + ISTANBUL_OFFSET);
  return (
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - ISTANBUL_OFFSET
  );
}

// Random numbers between 0 and 1 that are the same on every run for the same seed
// (the mulberry32 generator). Math.random() would give different demo data every reset.
function randomNumbers(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
