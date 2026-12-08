import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiRequest } from './client';
import type { CurrencySummary, PeriodKind, PeriodRow, StatusReport } from './types';

// A date range: "YYYY-MM-DD" days, both included. An empty string means "no limit".
export type DateRange = { from: string; to: string };

// Every report starts with 'reports': after money moves, all of them are refreshed.
export const reportKeys = {
  all: ['reports'] as const,
  summary: (range: DateRange) => ['reports', 'summary', range] as const,
  periodic: (period: PeriodKind, range: DateRange) =>
    ['reports', 'periodic', period, range] as const,
  status: (range: DateRange) => ['reports', 'status', range] as const,
};

// `enabled: false` while the range is wrong (from after to): nothing is asked then.
// keepPreviousData: the old numbers stay on screen while a new range loads.

export function useSummaryReport(range: DateRange, enabled: boolean) {
  return useQuery({
    queryKey: reportKeys.summary(range),
    queryFn: () =>
      apiRequest<{ data: CurrencySummary[] }>('/reports/summary', { query: range }).then(
        (response) => response.data,
      ),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function usePeriodicReport(period: PeriodKind, range: DateRange, enabled: boolean) {
  return useQuery({
    queryKey: reportKeys.periodic(period, range),
    queryFn: () =>
      apiRequest<{ data: PeriodRow[] }>('/reports/periodic', {
        query: { period, ...range },
      }).then((response) => response.data),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useStatusReport(range: DateRange, enabled: boolean) {
  return useQuery({
    queryKey: reportKeys.status(range),
    queryFn: () => apiRequest<StatusReport>('/reports/status', { query: range }),
    enabled,
    placeholderData: keepPreviousData,
  });
}
