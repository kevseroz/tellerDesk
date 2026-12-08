import { z } from 'zod';
import { dateRangeFields, invalidDateRangeError, isValidDateRange } from '../../shared/date-range';

// Every report can be limited to a date range: ?from=2026-12-01&to=2026-12-31
export const reportQuerySchema = z
  .object(dateRangeFields)
  .refine(isValidDateRange, invalidDateRangeError);

// A whitelist again: the period goes into date_trunc(), so only these 3 are allowed.
export const REPORT_PERIODS = ['day', 'week', 'month'] as const;

export const periodicReportQuerySchema = z
  .object({ ...dateRangeFields, period: z.enum(REPORT_PERIODS).default('day') })
  .refine(isValidDateRange, invalidDateRangeError);

export type ReportQuery = z.infer<typeof reportQuerySchema>;
export type PeriodicReportQuery = z.infer<typeof periodicReportQuerySchema>;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];
