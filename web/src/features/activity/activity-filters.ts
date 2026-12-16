import type { AuditQuery } from '../../api/audit';
import { AUDIT_ACTIONS, type AuditAction } from '../../api/types';

// The Activity filters live in the URL (?actorId=...&action=TRANSFER&from=...&page=2), so
// the back button, a refresh or a shared link show the same rows.

const DAY = /^\d{4}-\d{2}-\d{2}$/; // as the date picker gives it: 2026-12-08
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DEFAULT_AUDIT_QUERY: AuditQuery = {
  page: 1,
  actorId: '',
  action: '',
  from: '',
  to: '',
};

// URL -> query. A value that isn't valid (someone edited the URL by hand) is ignored, as
// if it wasn't there, so the API never gets a filter it would answer with a 400.
export function queryFromParams(params: URLSearchParams): AuditQuery {
  const get = (name: string) => params.get(name) ?? '';
  const action = get('action') as AuditAction;
  const from = DAY.test(get('from')) ? get('from') : '';
  const to = DAY.test(get('to')) ? get('to') : '';

  return {
    page: Math.max(1, Math.floor(Number(get('page'))) || 1),
    actorId: UUID.test(get('actorId')) ? get('actorId') : '',
    action: AUDIT_ACTIONS.includes(action) ? action : '',
    // "YYYY-MM-DD" text sorts like the dates, so > works. A range the wrong way round
    // keeps only its end.
    from: from && to && from > to ? '' : from,
    to,
  };
}

// Query -> URL. Default values are left out, so a plain page has a plain URL.
export function paramsFromQuery(query: AuditQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== DEFAULT_AUDIT_QUERY[name as keyof AuditQuery]) params.set(name, String(value));
  }
  return params;
}

export function hasActiveFilters(query: AuditQuery): boolean {
  return Boolean(query.actorId || query.action || query.from || query.to);
}
