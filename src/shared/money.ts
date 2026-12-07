import Decimal from 'decimal.js';
import { z } from 'zod';

// Postgres returns NUMERIC columns as strings, e.g. "1250.5000".
// We keep money as a string all the way (never a JS number, which is a float)
// and show it with 2 decimals in the API: "1250.50".
// Decimal does exact decimal math, so even very large amounts are not rounded.
export function formatAmount(value: string): string {
  return new Decimal(value).toFixed(2);
}

// Amounts must be sent as a STRING, e.g. "100.50":
// - a JSON number is a float, so precision could already be lost while parsing it,
// - at most 2 decimals: NUMERIC(19,4) would silently round "10.12345" to "10.1235",
//   so we reject it instead,
// - at most 15 digits before the point (what fits in NUMERIC(19,4)).
// - abort: Zod normally runs every check, even after one failed. Without it the
//   "> 0" check would get "abc", and new Decimal("abc") throws (a 500 instead of a 400).
export const amountSchema = z
  .string()
  .regex(/^\d{1,15}(\.\d{1,2})?$/, {
    message: 'Amount must be a string like "100.50" (max 2 decimals)',
    abort: true,
  })
  .refine((value) => new Decimal(value).greaterThan(0), 'Amount must be greater than 0');

export { Decimal };
