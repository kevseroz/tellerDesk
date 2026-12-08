import { z } from 'zod';
import { Decimal } from '../../shared/money';
import { paginationQuerySchema } from '../../shared/pagination';

// The client only chooses a NAME from this list. The repository maps the name to a
// column. A value from the URL never goes into the SQL as a column name, so
// "?sortBy=amount; DROP TABLE accounts" is just a 400.
export const HISTORY_SORT_FIELDS = ['createdAt', 'amount'] as const;

// A filter amount: like a money amount, but 0 is allowed ("minAmount=0").
// abort: if a field is wrong, stop there. Otherwise Zod still runs the checks at the
// bottom, and new Decimal("abc") would throw (a 500 instead of a 400).
const filterAmount = z.string().regex(/^\d{1,15}(\.\d{1,2})?$/, {
  message: 'Amount must be a number like "100.50" (max 2 decimals)',
  abort: true,
});

// A day like "2026-12-07". Both ends of the range are included (the whole day), in UTC.
const day = z.iso.date({ message: 'Date must look like 2026-12-07', abort: true });

export const accountHistoryQuerySchema = paginationQuerySchema
  .extend({
    from: day.optional(),
    to: day.optional(),
    type: z.enum(['DEPOSIT', 'WITHDRAWAL', 'TRANSFER']).optional(),
    minAmount: filterAmount.optional(),
    maxAmount: filterAmount.optional(),
    sortBy: z.enum(HISTORY_SORT_FIELDS).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'), // newest first by default
  })
  // "YYYY-MM-DD" strings sort the same way as the dates, so < works on them.
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: '"from" must be on or before "to"',
    path: ['from'],
  })
  .refine(
    (q) => !q.minAmount || !q.maxAmount || new Decimal(q.minAmount).lessThanOrEqualTo(q.maxAmount),
    { message: '"minAmount" must not be greater than "maxAmount"', path: ['minAmount'] },
  );

export type AccountHistoryQuery = z.infer<typeof accountHistoryQuerySchema>;
