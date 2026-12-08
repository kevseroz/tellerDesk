import type { Knex } from 'knex';
import { z } from 'zod';

// Date range filters (?from=2026-12-01&to=2026-12-31), used by history and reports.
// Days only, in UTC (like the date in the reference number). Both days are included.

// abort: if the date is wrong, stop there, and skip the "from <= to" check below.
const day = z.iso.date({ message: 'Date must look like 2026-12-07', abort: true });

// Fields to put into a query schema: z.object({ ...dateRangeFields, ... })
export const dateRangeFields = {
  from: day.optional(),
  to: day.optional(),
};

export type DateRange = {
  from?: string;
  to?: string;
};

// Use as: schema.refine(isValidDateRange, invalidDateRangeError)
// "YYYY-MM-DD" strings sort the same way as the dates, so <= works on them.
export function isValidDateRange({ from, to }: DateRange): boolean {
  return !from || !to || from <= to;
}

export const invalidDateRangeError = {
  message: '"from" must be on or before "to"',
  path: ['from'],
};

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// "2026-12-07" -> 2026-12-07T00:00:00Z
export function startOfDay(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

// "2026-12-07" -> 2026-12-08T00:00:00Z: "to" includes the whole day,
// so the query asks for everything BEFORE the start of the next day.
export function startOfNextDay(day: string): Date {
  return new Date(startOfDay(day).getTime() + ONE_DAY_MS);
}

// Adds the range to a query, on the given timestamp column. Dates are parameters.
export function whereInDateRange(qb: Knex.QueryBuilder, column: string, range: DateRange): void {
  if (range.from) {
    qb.where(column, '>=', startOfDay(range.from));
  }
  if (range.to) {
    qb.where(column, '<', startOfNextDay(range.to));
  }
}
