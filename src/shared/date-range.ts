import type { Knex } from 'knex';
import { z } from 'zod';

// Date range filters (?from=2026-12-01&to=2026-12-31), used by history and reports.
// Days only. Both days are included.

// The bank's time zone: a "day" in filters and reports is a day in Istanbul.
// A transfer at 00:30 on 8 Dec in Istanbul is on 8 Dec, although in UTC it's still
// 7 Dec 21:30. Timestamps are still stored in UTC (TIMESTAMPTZ); only the day cut uses this.
export const BUSINESS_TIME_ZONE = 'Europe/Istanbul';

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

// "2026-12-07" -> "2026-12-08". Only calendar maths: no time zone is involved, so the
// date is read and written in UTC just to keep JavaScript from shifting it.
export function nextDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

// SQL for "the moment this day starts in the bank's time zone".
// '2026-12-08'::date::timestamp is midnight without a zone; AT TIME ZONE 'Europe/Istanbul'
// says "midnight in Istanbul" and gives that moment: 2026-12-07 21:00 UTC.
// PostgreSQL knows the zone's rules, also for years when Turkey still changed its clocks.
// The day and the zone are parameters (?); ?? is the column name.
const DAY_START = '(?::date)::timestamp AT TIME ZONE ?';

// Rows from the start of `day` on.
export function whereFromDay(qb: Knex.QueryBuilder, column: string, day: string): void {
  qb.whereRaw(`?? >= ${DAY_START}`, [column, day, BUSINESS_TIME_ZONE]);
}

// Rows before `day` starts.
export function whereBeforeDay(qb: Knex.QueryBuilder, column: string, day: string): void {
  qb.whereRaw(`?? < ${DAY_START}`, [column, day, BUSINESS_TIME_ZONE]);
}

// Adds the range to a query, on the given timestamp column. "to" includes the whole day,
// so the query asks for everything BEFORE the start of the next day.
export function whereInDateRange(qb: Knex.QueryBuilder, column: string, range: DateRange): void {
  if (range.from) {
    whereFromDay(qb, column, range.from);
  }
  if (range.to) {
    whereBeforeDay(qb, column, nextDay(range.to));
  }
}
