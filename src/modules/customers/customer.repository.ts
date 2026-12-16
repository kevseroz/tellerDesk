import type { Knex } from 'knex';
import { escapeLike, type Page } from '../../shared/pagination';
import type {
  CreateCustomerInput,
  ListCustomersQuery,
  UpdateCustomerInput,
} from './customer.schemas';

// What the rest of the app works with (camelCase).
export type Customer = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  createdAt: Date;
  updatedAt: Date;
};

// A row exactly as it is stored in the database (snake_case).
type CustomerRow = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  created_at: Date;
  updated_at: Date;
};

// The repository is the only place that knows the column names.
function toCustomer(row: CustomerRow): Customer {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// SQL only. No business rules here (those are in the service).
export class CustomerRepository {
  constructor(private readonly db: Knex) {}

  // create and update run inside the service's DB transaction (trx), together with
  // the audit row.
  async create(trx: Knex.Transaction, input: CreateCustomerInput): Promise<Customer> {
    const [row] = await trx<CustomerRow>('customers')
      .insert({ full_name: input.fullName, email: input.email, phone: input.phone ?? null })
      .returning('*');

    return toCustomer(row);
  }

  async findById(id: string): Promise<Customer | undefined> {
    const row = await this.db<CustomerRow>('customers').where({ id }).first();
    return row && toCustomer(row);
  }

  // Reads the customer AND locks the row until the DB transaction ends, so the "before"
  // values the audit log records can't be changed by another request in the meantime.
  // FOR NO KEY UPDATE: the id never changes, so accounts can still reference the row.
  async lockById(trx: Knex.Transaction, id: string): Promise<Customer | undefined> {
    const row = await trx<CustomerRow>('customers').where({ id }).forNoKeyUpdate().first();
    return row && toCustomer(row);
  }

  // Only call this on a row locked with lockById.
  // Fields that are undefined in `changes` are left as they are (Knex skips them).
  async update(trx: Knex.Transaction, id: string, changes: UpdateCustomerInput): Promise<Customer> {
    const [row] = await trx<CustomerRow>('customers')
      .where({ id })
      .update({
        full_name: changes.fullName,
        email: changes.email,
        phone: changes.phone,
        updated_at: trx.fn.now(),
      })
      .returning('*');

    return toCustomer(row);
  }

  async list(query: ListCustomersQuery): Promise<Page<Customer>> {
    // The filter is shared by the "rows" query and the "count" query.
    const filtered = this.db<CustomerRow>('customers').modify((qb) => {
      if (query.search) {
        // A parameter (not string concatenation), so no SQL injection.
        const pattern = `%${escapeLike(query.search)}%`;
        qb.where((where) => where.whereILike('full_name', pattern).orWhereILike('email', pattern));
      }
    });

    const [rows, counted] = await Promise.all([
      filtered
        .clone()
        .orderBy([
          { column: 'created_at', order: 'desc' },
          { column: 'id', order: 'desc' }, // tie-breaker: same order on every page
        ])
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      filtered.clone().count({ total: '*' }).first(),
    ]);

    // COUNT(*) is a bigint, which pg returns as a string.
    return { items: rows.map(toCustomer), total: Number(counted?.total ?? 0) };
  }
}
