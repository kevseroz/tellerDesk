import type { Knex } from 'knex';
import { isUniqueViolation } from '../../db/errors';
import { ConflictError, NotFoundError } from '../../shared/errors';
import type { Page } from '../../shared/pagination';
import type { AuditService } from '../audit/audit.service';
import type { Customer, CustomerRepository } from './customer.repository';
import type {
  CreateCustomerInput,
  ListCustomersQuery,
  UpdateCustomerInput,
} from './customer.schemas';

// Business rules for customers. Knows nothing about HTTP (no req/res, no status codes).
export class CustomerService {
  constructor(
    private readonly db: Knex, // the service decides where a DB transaction starts and ends
    private readonly customers: CustomerRepository,
    private readonly audit: AuditService,
  ) {}

  // actorId = the logged-in staff user, for the audit log.
  async create(input: CreateCustomerInput, actorId: string): Promise<Customer> {
    try {
      // The customer and its audit row are saved together, or not at all.
      return await this.db.transaction(async (trx) => {
        const customer = await this.customers.create(trx, input);
        await this.audit.record(trx, {
          actorId,
          action: 'CUSTOMER_CREATED',
          entityType: 'CUSTOMER',
          entityId: customer.id,
          details: { fullName: customer.fullName, email: customer.email },
        });
        return customer;
      });
    } catch (error) {
      throw toDuplicateEmailError(error, input.email);
    }
  }

  async getById(id: string): Promise<Customer> {
    const customer = await this.customers.findById(id);
    if (!customer) {
      throw new NotFoundError('Customer', id);
    }
    return customer;
  }

  async update(id: string, changes: UpdateCustomerInput, actorId: string): Promise<Customer> {
    try {
      return await this.db.transaction(async (trx) => {
        const before = await this.customers.lockById(trx, id);
        if (!before) {
          throw new NotFoundError('Customer', id);
        }
        const after = await this.customers.update(trx, id, changes);
        await this.audit.record(trx, {
          actorId,
          action: 'CUSTOMER_UPDATED',
          entityType: 'CUSTOMER',
          entityId: id,
          details: { fullName: after.fullName, changes: changedFields(before, after) },
        });
        return after;
      });
    } catch (error) {
      throw toDuplicateEmailError(error, changes.email);
    }
  }

  async list(query: ListCustomersQuery): Promise<Page<Customer>> {
    return this.customers.list(query);
  }
}

// What really changed, as { email: { from: 'old@x.com', to: 'new@x.com' } }.
// A field that was sent with the same value is left out.
function changedFields(before: Customer, after: Customer) {
  const changes: Record<string, { from: string | null; to: string | null }> = {};
  for (const field of ['fullName', 'email', 'phone'] as const) {
    if (before[field] !== after[field]) {
      changes[field] = { from: before[field], to: after[field] };
    }
  }
  return changes;
}

// "Is this email free?" is NOT checked with a SELECT before the INSERT: two requests
// at the same moment could both see it as free. The unique index in the database is
// the real guard, and here its error is turned into a clear 409 for the client.
function toDuplicateEmailError(error: unknown, email: string | undefined): unknown {
  if (isUniqueViolation(error, 'customers_email_unique')) {
    return new ConflictError('EMAIL_ALREADY_EXISTS', 'A customer with this email already exists', {
      email,
    });
  }
  return error;
}
