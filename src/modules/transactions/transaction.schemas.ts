import { z } from 'zod';
import { amountSchema } from '../../shared/money';

const description = z.string().trim().max(255).optional();

export const depositSchema = z.object({
  accountId: z.uuid(),
  amount: amountSchema,
  description,
});

export const withdrawSchema = z.object({
  accountId: z.uuid(),
  amount: amountSchema,
  description,
});

export const transferSchema = z
  .object({
    sourceAccountId: z.uuid(),
    targetAccountId: z.uuid(),
    amount: amountSchema,
    description,
  })
  .refine((body) => body.sourceAccountId !== body.targetAccountId, {
    message: 'Source and target accounts must be different',
    path: ['targetAccountId'],
  });

// Every money request must carry an Idempotency-Key header (e.g. a UUID made by the client).
// If the same request is sent again (double click, network retry), the key tells us
// it is the same request, and the money is not moved twice.
export const idempotencyHeadersSchema = z.object({
  'idempotency-key': z
    .string({ error: 'Idempotency-Key header is required' })
    .trim()
    .min(1)
    .max(100),
});

export const referenceNoParamsSchema = z.object({
  referenceNo: z.string().regex(/^TRX-\d{8}-\d{8}$/, 'Invalid reference number'),
});

export type DepositInput = z.infer<typeof depositSchema>;
export type WithdrawInput = z.infer<typeof withdrawSchema>;
export type TransferInput = z.infer<typeof transferSchema>;
