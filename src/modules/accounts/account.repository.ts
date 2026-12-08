import type { Knex } from 'knex';
import { formatAmount } from '../../shared/money';
import type { AccountStatus, Currency } from './account.schemas';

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
  async create(customerId: string, currency: Currency): Promise<Account> {
    const [row] = await this.db<AccountRow>('accounts')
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

  // Returns undefined if no account has this id.
  async updateStatus(id: string, status: AccountStatus): Promise<Account | undefined> {
    const [row] = await this.db<AccountRow>('accounts')
      .where({ id })
      .update({ status, updated_at: this.db.fn.now() })
      .returning('*');

    return row && toAccount(row);
  }
}
