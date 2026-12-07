import { DatabaseError } from 'pg';

// Postgres error code for "duplicate key value violates unique constraint".
// Full list: https://www.postgresql.org/docs/current/errcodes-appendix.html
const UNIQUE_VIOLATION = '23505';

// True if the error is a unique violation on the given constraint/index name
// (the names are set in the migrations, e.g. "customers_email_unique").
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  return (
    error instanceof DatabaseError &&
    error.code === UNIQUE_VIOLATION &&
    error.constraint === constraint
  );
}
