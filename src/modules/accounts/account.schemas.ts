import { z } from 'zod';

export const SUPPORTED_CURRENCIES = ['TRY', 'USD', 'EUR'] as const;
export const ACCOUNT_STATUSES = ['ACTIVE', 'PASSIVE'] as const;

export type Currency = (typeof SUPPORTED_CURRENCIES)[number];
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const customerIdParamsSchema = z.object({
  customerId: z.uuid(),
});

export const accountIdParamsSchema = z.object({
  id: z.uuid(),
});

// Account numbers come from a sequence that starts at 1000000001: always 10 digits.
export const accountNumberParamsSchema = z.object({
  accountNumber: z.string().regex(/^\d{10}$/, 'Account number must be 10 digits'),
});

// There is no "balance" field on purpose: a new account always starts at 0.
// Money only comes in through a deposit, so every lira of a balance has a
// ledger entry that explains it. (Unknown fields like "balance" are dropped by Zod.)
export const createAccountSchema = z.object({
  currency: z.enum(SUPPORTED_CURRENCIES).default('TRY'),
});

export const updateAccountStatusSchema = z.object({
  status: z.enum(ACCOUNT_STATUSES),
});

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
