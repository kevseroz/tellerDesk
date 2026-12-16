import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiRequest } from './client';
import type { AuditAction, AuditEntry, Paginated, StaffMember } from './types';

export const AUDIT_PAGE_SIZE = 25;

// The query string of GET /api/audit-log. Empty strings are left out by apiRequest.
export type AuditQuery = {
  page: number;
  actorId: string;
  action: AuditAction | '';
  from: string;
  to: string;
};

// Both start with 'audit': after any change, invalidateQueries({ queryKey: ['audit'] })
// would refresh them. (Nothing needs that yet: the log is read on its own page.)
export const auditKeys = {
  log: (query: AuditQuery) => ['audit', 'log', query] as const,
  staff: ['audit', 'staff'] as const,
};

// Admins only: the API answers 403 to anyone else.
export function useAuditLog(query: AuditQuery) {
  return useQuery({
    queryKey: auditKeys.log(query),
    queryFn: () =>
      apiRequest<Paginated<AuditEntry>>('/audit-log', {
        query: { ...query, pageSize: AUDIT_PAGE_SIZE },
      }),
    placeholderData: keepPreviousData, // keep the rows while a new filter loads
  });
}

// Everyone who can appear in the log, for the "Staff" filter.
export function useStaffUsers() {
  return useQuery({
    queryKey: auditKeys.staff,
    queryFn: () =>
      apiRequest<{ data: StaffMember[] }>('/staff-users').then((response) => response.data),
  });
}
