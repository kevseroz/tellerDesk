import type { Knex } from 'knex';
import { NotFoundError } from '../../shared/errors';
import type { AuditService } from '../audit/audit.service';
import type { CustomerService } from '../customers/customer.service';
import type { Account, AccountMatch, AccountRepository } from './account.repository';
import type { AccountStatus, CreateAccountInput, SearchAccountsQuery } from './account.schemas';

export class AccountService {
  constructor(
    private readonly db: Knex, // the service decides where a DB transaction starts and ends
    private readonly accounts: AccountRepository,
    // The accounts module asks the customers module (its service), instead of
    // reading the customers table itself.
    private readonly customers: CustomerService,
    private readonly audit: AuditService,
  ) {}

  // A customer can have any number of accounts: this can be called again and again.
  // actorId = the logged-in staff user, for the audit log.
  async create(customerId: string, input: CreateAccountInput, actorId: string): Promise<Account> {
    const customer = await this.customers.getById(customerId); // 404 if there is no such customer

    // The account and its audit row are saved together, or not at all.
    return this.db.transaction(async (trx) => {
      const account = await this.accounts.create(trx, customerId, input.currency);
      await this.audit.record(trx, {
        actorId,
        action: 'ACCOUNT_OPENED',
        entityType: 'ACCOUNT',
        entityId: account.id,
        details: {
          accountNumber: account.accountNumber,
          currency: account.currency,
          customerId,
          customerName: customer.fullName,
        },
      });
      return account;
    });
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

  // Passive accounts are found too: the form says why they can't receive money,
  // instead of acting as if they didn't exist.
  async search(query: SearchAccountsQuery): Promise<AccountMatch[]> {
    return this.accounts.search(query);
  }

  // A PASSIVE account can still be viewed, but cannot send or receive money.
  // That rule is checked by the transaction service (step 5), on the locked row.
  // Only an ADMIN gets here (see account.routes.ts).
  async updateStatus(id: string, status: AccountStatus, actorId: string): Promise<Account> {
    return this.db.transaction(async (trx) => {
      // Locked, so the "from" status in the audit row is really the one that was changed.
      // A transfer that holds the lock finishes first, and this waits for it.
      const before = await this.accounts.lockForUpdate(trx, id);
      if (!before) {
        throw new NotFoundError('Account', id);
      }
      const after = await this.accounts.updateStatus(trx, id, status);
      await this.audit.record(trx, {
        actorId,
        action: 'ACCOUNT_STATUS_CHANGED',
        entityType: 'ACCOUNT',
        entityId: id,
        details: { accountNumber: after.accountNumber, from: before.status, to: after.status },
      });
      return after;
    });
  }
}
