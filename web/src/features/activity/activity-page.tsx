import { useQuery } from '@tanstack/react-query';
import { useId, type ComponentProps } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAuditLog, useStaffUsers, type AuditQuery } from '../../api/audit';
import { meQuery } from '../../api/auth';
import { AUDIT_ACTIONS, type AuditEntry } from '../../api/types';
import { ErrorState } from '../../components/error-state';
import { Pagination } from '../../components/pagination';
import { Button } from '../../components/ui/button';
import { DateRangeField } from '../../components/ui/date-range-field';
import { formatDate, formatTime } from '../../format';
import {
  DEFAULT_AUDIT_QUERY,
  hasActiveFilters,
  paramsFromQuery,
  queryFromParams,
} from './activity-filters';
import { ACTION_LABELS, describeEntry } from './describe-entry';

// The audit log: who changed what, and when. Admins only. The API refuses everyone else
// (403), so for a teller this page says so instead of asking.
export function ActivityPage() {
  // Loaded before any page is shown (RequireLogin). Until then, nothing: neither the log
  // nor the "admins only" message.
  const { data: user } = useQuery(meQuery);
  if (!user) return null;
  const isAdmin = user.role === 'ADMIN';

  return (
    <section aria-labelledby="activity-title" className="flex flex-col gap-5">
      <div>
        <h1 id="activity-title" className="text-xl font-semibold tracking-tight">
          Activity
        </h1>
        <p className="mt-1 text-sm text-muted">
          Every change made by staff, newest first. Entries can't be edited or deleted.
        </p>
      </div>
      {isAdmin ? (
        <ActivityLog />
      ) : (
        <div className="flex flex-col items-center gap-1 rounded-2xl bg-panel px-6 py-16 text-center shadow-elev">
          <p className="font-semibold">Only admins can see activity</p>
          <p className="max-w-prose text-sm text-pretty text-muted">
            Ask an admin if you need to know who changed something.
          </p>
          <Link
            to="/customers"
            className="mt-4 rounded-full px-4 py-2.5 text-sm font-medium shadow-elev transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Go to customers
          </Link>
        </div>
      )}
    </section>
  );
}

function ActivityLog() {
  const [params, setParams] = useSearchParams();
  const query = queryFromParams(params);
  const log = useAuditLog(query);
  const staff = useStaffUsers();

  // Any filter change starts again at page 1.
  function update(changes: Partial<AuditQuery>) {
    setParams(paramsFromQuery({ ...query, page: 1, ...changes }), { replace: true });
  }

  function clearFilters() {
    setParams(paramsFromQuery(DEFAULT_AUDIT_QUERY));
  }

  const filtered = hasActiveFilters(query);

  return (
    <div className="rounded-2xl bg-panel shadow-elev">
      <div className="flex flex-wrap items-start gap-3 border-b border-line p-4">
        <FilterSelect
          label="Staff"
          value={query.actorId}
          onChange={(event) => update({ actorId: event.target.value })}
        >
          <option value="">All staff</option>
          {staff.data?.map((member) => (
            <option key={member.id} value={member.id}>
              {member.fullName}
              {member.isActive ? '' : ' (deactivated)'}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          label="Action"
          value={query.action}
          onChange={(event) => update({ action: event.target.value as AuditQuery['action'] })}
        >
          <option value="">All actions</option>
          {AUDIT_ACTIONS.map((action) => (
            <option key={action} value={action}>
              {ACTION_LABELS[action]}
            </option>
          ))}
        </FilterSelect>
        <DateRangeField
          label="Dates"
          value={{ from: query.from, to: query.to }}
          onChange={(range) => update(range)}
        />
        {filtered && (
          <Button variant="ghost" className="mt-5 h-9 rounded-lg px-3" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </div>

      {log.isPending ? (
        <ActivitySkeleton />
      ) : log.isError ? (
        <ErrorState
          title="Couldn't load the activity"
          error={log.error}
          onRetry={() => log.refetch()}
        />
      ) : log.data.data.length === 0 ? (
        <div className="flex flex-col items-center gap-1 px-6 py-16 text-center">
          <p className="font-semibold">
            {log.data.pagination.total > 0
              ? 'This page is empty'
              : filtered
                ? 'No activity matches these filters'
                : 'No activity yet'}
          </p>
          <p className="max-w-prose text-sm text-pretty text-muted">
            {log.data.pagination.total > 0
              ? 'There are fewer entries than this page number.'
              : filtered
                ? 'Try another person, another action or a wider date range.'
                : 'Changes to customers, accounts and money will be listed here.'}
          </p>
          {log.data.pagination.total > 0 ? (
            <Button className="mt-4" onClick={() => update({})}>
              Go to the first page
            </Button>
          ) : (
            filtered && (
              <Button className="mt-4" onClick={clearFilters}>
                Clear filters
              </Button>
            )
          )}
        </div>
      ) : (
        // While another page or filter loads, the old rows stay visible but faded.
        <div
          aria-busy={log.isPlaceholderData}
          className={`transition-opacity duration-150 ${log.isPlaceholderData ? 'opacity-60' : ''}`}
        >
          <ActivityTable entries={log.data.data} />
          <Pagination
            page={log.data.pagination.page}
            pageSize={log.data.pagination.pageSize}
            total={log.data.pagination.total}
            totalPages={log.data.pagination.totalPages}
            onPageChange={(page) => {
              setParams(paramsFromQuery({ ...query, page }));
              window.scrollTo({ top: 0 });
            }}
          />
        </div>
      )}
    </div>
  );
}

function ActivityTable({ entries }: { entries: AuditEntry[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-line">
          <tr className="text-left text-xs text-muted">
            <th scope="col" className="px-4 py-2.5 font-medium">
              When
            </th>
            <th scope="col" className="hidden px-4 py-2.5 font-medium md:table-cell">
              Staff
            </th>
            <th scope="col" className="px-4 py-2.5 font-medium">
              What
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {entries.map((entry) => {
            const described = describeEntry(entry);
            return (
              <tr
                key={entry.id}
                className="align-top transition-colors duration-150 hover:bg-hover"
              >
                {/* On a phone the time goes under the date, so the description keeps room. */}
                <td className="px-4 py-3 whitespace-nowrap text-muted tabular-nums">
                  {formatDate(entry.createdAt)}
                  <span className="block sm:ml-1.5 sm:inline">{formatTime(entry.createdAt)}</span>
                </td>
                <td className="hidden px-4 py-3 whitespace-nowrap md:table-cell">
                  {actorName(entry)}
                  <span className="block text-xs text-muted">{actorRole(entry)}</span>
                </td>
                <td className="w-full max-w-0 px-4 py-3">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium">{described.title}</span>
                    {described.failed && (
                      <span className="rounded-full bg-danger-bg px-2 py-0.5 text-xs font-medium text-danger">
                        Failed
                      </span>
                    )}
                  </p>
                  <p className="truncate">
                    <Link
                      to={described.link}
                      className="tabular-nums underline decoration-line underline-offset-2 transition-colors duration-150 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      {described.subject}
                    </Link>
                  </p>
                  {described.note && (
                    <p className="text-xs break-words text-muted">{described.note}</p>
                  )}
                  {/* The Staff column is hidden on small screens: say who here instead. */}
                  <p className="text-xs text-muted md:hidden">By {actorName(entry)}</p>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// No actor = the system did it (it cancelled a stuck request).
function actorName({ actor }: AuditEntry): string {
  return actor ? actor.fullName : 'System';
}

function actorRole({ actor }: AuditEntry): string {
  if (!actor) return 'Automatic';
  return actor.role === 'ADMIN' ? 'Admin' : 'Teller';
}

type SelectProps = ComponentProps<'select'> & { label: string };

// A small labelled filter dropdown, the same size as the date filter next to it.
function FilterSelect({ label, children, ...select }: SelectProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1 text-xs text-muted">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        className="h-9 max-w-56 rounded-lg border border-field bg-panel px-2.5 text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus sm:text-sm"
        {...select}
      >
        {children}
      </select>
    </div>
  );
}

// Grey rows the size of real rows: the page keeps its shape while the first load runs.
function ActivitySkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading activity…</span>
      <div aria-hidden="true" className="divide-y divide-line">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="flex items-start gap-6 px-4 py-3">
            <span className="h-3.5 w-28 animate-pulse rounded bg-hover motion-reduce:animate-none" />
            <div className="flex flex-col gap-1.5">
              <span className="h-3.5 w-40 animate-pulse rounded bg-hover motion-reduce:animate-none" />
              <span className="h-3 w-56 animate-pulse rounded bg-hover motion-reduce:animate-none" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
