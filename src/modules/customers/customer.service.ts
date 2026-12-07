import { isUniqueViolation } from '../../db/errors';
import { ConflictError, NotFoundError } from '../../shared/errors';
import type { Page } from '../../shared/pagination';
import type { Customer, CustomerRepository } from './customer.repository';
import type {
  CreateCustomerInput,
  ListCustomersQuery,
  UpdateCustomerInput,
} from './customer.schemas';

// Business rules for customers. Knows nothing about HTTP (no req/res, no status codes).
export class CustomerService {
  constructor(private readonly customers: CustomerRepository) {}

  async create(input: CreateCustomerInput): Promise<Customer> {
    try {
      return await this.customers.create(input);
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

  async update(id: string, changes: UpdateCustomerInput): Promise<Customer> {
    let customer: Customer | undefined;
    try {
      customer = await this.customers.update(id, changes);
    } catch (error) {
      throw toDuplicateEmailError(error, changes.email);
    }

    if (!customer) {
      throw new NotFoundError('Customer', id);
    }
    return customer;
  }

  async list(query: ListCustomersQuery): Promise<Page<Customer>> {
    return this.customers.list(query);
  }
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
