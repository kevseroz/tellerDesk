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

  // Returns undefined if no account has this id.
  async updateStatus(id: string, status: AccountStatus): Promise<Account | undefined> {
    const [row] = await this.db<AccountRow>('accounts')
      .where({ id })
      .update({ status, updated_at: this.db.fn.now() })
      .returning('*');

    return row && toAccount(row);
  }
}
