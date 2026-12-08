import { NotFoundError } from '../../shared/errors';
import type { CustomerService } from '../customers/customer.service';
import type { Account, AccountRepository } from './account.repository';
import type { AccountStatus, CreateAccountInput } from './account.schemas';

export class AccountService {
  constructor(
    private readonly accounts: AccountRepository,
    // The accounts module asks the customers module (its service), instead of
    // reading the customers table itself.
    private readonly customers: CustomerService,
  ) {}

  // A customer can have any number of accounts: this can be called again and again.
  async create(customerId: string, input: CreateAccountInput): Promise<Account> {
    await this.customers.getById(customerId); // throws 404 if the customer does not exist
    return this.accounts.create(customerId, input.currency);
  }

  async listByCustomer(customerId: string): Promise<Account[]> {
    await this.customers.getById(customerId);
    return this.accounts.findByCustomerId(customerId);
  }

  async getById(id: string): Promise<Account> {
    const account = await this.accounts.findById(id);
    if (!account) {
      throw new NotFoundError('Account', id);
    }
    return account;
  }

  async getByNumber(accountNumber: string): Promise<Account> {
    const account = await this.accounts.findByNumber(accountNumber);
    if (!account) {
      throw new NotFoundError('Account', accountNumber);
    }
    return account;
  }

  // A PASSIVE account can still be viewed, but cannot send or receive money.
  // That rule is checked by the transaction service (step 5), on the locked row.
  async updateStatus(id: string, status: AccountStatus): Promise<Account> {
    const account = await this.accounts.updateStatus(id, status);
    if (!account) {
      throw new NotFoundError('Account', id);
    }
    return account;
  }
}
