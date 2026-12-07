import Decimal from 'decimal.js';

// Postgres returns NUMERIC columns as strings, e.g. "1250.5000".
// We keep money as a string all the way (never a JS number, which is a float)
// and show it with 2 decimals in the API: "1250.50".
// Decimal does exact decimal math, so even very large amounts are not rounded.
export function formatAmount(value: string): string {
  return new Decimal(value).toFixed(2);
}
