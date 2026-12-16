import type { Knex } from 'knex';
import { formatAmount } from '../../shared/money';
import { escapeLike } from '../../shared/pagination';
import type { AccountStatus, Currency, SearchAccountsQuery } from './account.schemas';

export type Account = {
  id: string;
  customerId: string;
  accountNumber: string;
  currency: Currency;
  balance: string; // money is a string, never a JS number (float)
  status: AccountStatus;
  createdAt: Date;
  updatedAt: Date;
};

// A search result: who owns the account, without its balance (not needed to pick it).
export type AccountMatch = {
  id: string;
  accountNumber: string;
  currency: Currency;
  status: AccountStatus;
  customerId: string;
  customerName: string;
};

export const ACCOUNT_SEARCH_LIMIT = 10;

type AccountRow = {
  id: string;
  customer_id: string;
  account_number: string;
  currency: Currency;
  balance: string; // NUMERIC comes from pg as a string, e.g. "0.0000"
  status: AccountStatus;
  created_at: Date;
  updated_at: Date;
};

function toAccount(row: AccountRow): Account {
  return {
    id: row.id,
    customerId: row.customer_id,
    accountNumber: row.account_number,
    currency: row.currency,
    balance: formatAmount(row.balance),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class AccountRepository {
  constructor(private readonly db: Knex) {}

  // account_number, balance (0) and status (ACTIVE) come from the column defaults.
  // Runs inside the service's DB transaction (trx), together with the audit row.
  async create(trx: Knex.Transaction, customerId: string, currency: Currency): Promise<Account> {
    const [row] = await trx<AccountRow>('accounts')
      .insert({ customer_id: customerId, currency })
      .returning('*');

    return toAccount(row);
  }

  async findById(id: string): Promise<Account | undefined> {
    const row = await this.db<AccountRow>('accounts').where({ id }).first();
    return row && toAccount(row);
  }

  // Uses the index behind the accounts_account_number_unique constraint.
  async findByNumber(accountNumber: string): Promise<Account | undefined> {
    const row = await this.db<AccountRow>('accounts')
      .where({ account_number: accountNumber })
      .first();
    return row && toAccount(row);
  }

  // Uses the accounts_customer_id_idx index.
  async findByCustomerId(customerId: string): Promise<Account[]> {
    const rows = await this.db<AccountRow>('accounts')
      .where({ customer_id: customerId })
      .orderBy([
        { column: 'created_at', order: 'asc' },
        { column: 'id', order: 'asc' },
      ]);

    return rows.map(toAccount);
  }

  // Text finds the owner's name; digits find any part of the account number ("05" is
  // enough). One query with a JOIN: the other modules only read customers through the
  // customer service, but a search across both tables would otherwise be one request per
  // account. %...% can't use a normal index: fine at this size; a big bank would add a
  // trigram (pg_trgm) index.
  async search(query: SearchAccountsQuery): Promise<AccountMatch[]> {
    const digits = query.search.replace(/\s/g, '');
    const byNumber = /^\d+$/.test(digits);
    // A parameter (not string concatenation), so no SQL injection.
    const pattern = `%${escapeLike(byNumber ? digits : query.search)}%`;

    const rows: Array<{
      id: string;
      account_number: string;
      currency: Currency;
      status: AccountStatus;
      customer_id: string;
      full_name: string;
    }> = await this.db('accounts as a')
      .join('customers as c', 'c.id', 'a.customer_id')
      .select('a.id', 'a.account_number', 'a.currency', 'a.status', 'a.customer_id', 'c.full_name')
      .modify((qb) => {
        if (byNumber) qb.whereLike('a.account_number', pattern);
        else qb.whereILike('c.full_name', pattern);
        if (query.currency) qb.where('a.currency', query.currency);
      })
      .orderBy([
        { column: 'c.full_name', order: 'asc' },
        { column: 'a.account_number', order: 'asc' },
      ])
      .limit(ACCOUNT_SEARCH_LIMIT);

    return rows.map((row) => ({
      id: row.id,
      accountNumber: row.account_number,
      currency: row.currency,
      status: row.status,
      customerId: row.customer_id,
      customerName: row.full_name,
    }));
  }

  // Reads the account AND locks its row until the DB transaction ends (commit or rollback).
  // Another request that wants to lock the same row waits here until then.
  //
  // FOR NO KEY UPDATE instead of FOR UPDATE: both block other balance changes the same way,
  // but FOR UPDATE would also block foreign-key checks (inserting a transaction that
  // references this account). Those waits can turn into deadlocks, and we never change
  // the account's id, so the weaker lock is the right one.
  async lockForUpdate(trx: Knex.Transaction, id: string): Promise<Account | undefined> {
    const row = await trx<AccountRow>('accounts').where({ id }).forNoKeyUpdate().first();
    return row && toAccount(row);
  }

  // Only call this inside the DB transaction that holds the lock on the row.
  async updateBalance(trx: Knex.Transaction, id: string, balance: string): Promise<void> {
    await trx<AccountRow>('accounts').where({ id }).update({ balance, updated_at: trx.fn.now() });
  }

  // Only call this inside the DB transaction that holds the lock on the row.
  async updateStatus(trx: Knex.Transaction, id: string, status: AccountStatus): Promise<Account> {
    const [row] = await trx<AccountRow>('accounts')
      .where({ id })
      .update({ status, updated_at: trx.fn.now() })
      .returning('*');

    return toAccount(row);
  }
}
