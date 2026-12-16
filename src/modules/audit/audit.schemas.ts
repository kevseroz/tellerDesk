import { z } from 'zod';
import { dateRangeFields, invalidDateRangeError, isValidDateRange } from '../../shared/date-range';
import { paginationQuerySchema } from '../../shared/pagination';

// Every action that writes an audit row. The money actions use the transaction's type.
export const AUDIT_ACTIONS = [
  'CUSTOMER_CREATED',
  'CUSTOMER_UPDATED',
  'ACCOUNT_OPENED',
  'ACCOUNT_STATUS_CHANGED',
  'DEPOSIT',
  'WITHDRAWAL',
  'TRANSFER',
  // By the system, not a person: the recovery job cancelled a stuck PENDING transaction.
  'TRANSACTION_TIMED_OUT',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

// GET /api/audit-log?actorId=...&action=TRANSFER&from=2026-12-01&to=2026-12-15&page=2
export const auditLogQuerySchema = paginationQuerySchema
  .extend({
    ...dateRangeFields,
    actorId: z.uuid().optional(),
    action: z.enum(AUDIT_ACTIONS).optional(),
  })
  .refine(isValidDateRange, invalidDateRangeError);

export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;
