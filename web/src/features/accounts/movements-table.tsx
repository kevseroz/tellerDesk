import { Link } from 'react-router';
import type { HistoryQuery } from '../../api/accounts';
import type { HistoryEntry } from '../../api/types';
import {
  ArrowDownIcon,
  ArrowDownLeftIcon,
  ArrowUpIcon,
  ArrowUpRightIcon,
  SortIcon,
} from '../../components/icons';
import { formatDate, formatMoney, formatTime } from '../../format';

type SortField = HistoryQuery['sortBy'];

type Props = {
  entries: HistoryEntry[];
  sortBy: SortField;
  sortOrder: HistoryQuery['sortOrder'];
  onSort: (field: SortField) => void;
};

function titleOf(entry: HistoryEntry): string {
  if (entry.type === 'DEPOSIT') return 'Deposit';
  if (entry.type === 'WITHDRAWAL') return 'Withdrawal';
  return entry.direction === 'DEBIT' ? 'Transfer out' : 'Transfer in';
}

// "+₺500.00" / "−₺120.25" (a real minus sign, not a hyphen)
function signedAmount(entry: HistoryEntry): string {
  return `${entry.direction === 'CREDIT' ? '+' : '−'}${formatMoney(entry.amount, entry.currency)}`;
}

// The account's statement: one row per change to the balance.
export function MovementsTable({ entries, sortBy, sortOrder, onSort }: Props) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-line">
          <tr className="text-left text-xs text-muted">
            <SortableHeader field="createdAt" label="Date" {...{ sortBy, sortOrder, onSort }} />
            <th scope="col" className="px-4 py-2.5 font-medium">
              Description
            </th>
            <SortableHeader
              field="amount"
              label="Amount"
              align="right"
              {...{ sortBy, sortOrder, onSort }}
            />
            <th
              scope="col"
              className="hidden px-4 py-2.5 text-right font-medium whitespace-nowrap sm:table-cell"
            >
              Balance after
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {entries.map((entry) => {
            const credit = entry.direction === 'CREDIT';
            return (
              <tr key={entry.id} className="transition-colors duration-150 hover:bg-hover">
                {/* On a phone the time goes under the date, so the description keeps room. */}
                <td className="px-4 py-2.5 whitespace-nowrap text-muted tabular-nums">
                  {formatDate(entry.createdAt)}
                  <span className="block sm:ml-1.5 sm:inline">{formatTime(entry.createdAt)}</span>
                </td>
                <td className="w-full max-w-0 px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    {/* The arrow only repeats what the title and the +/− sign say. */}
                    <span
                      aria-hidden="true"
                      className={`hidden size-8 shrink-0 place-items-center rounded-full sm:grid ${
                        credit ? 'bg-green-bg text-green' : 'bg-hover text-muted'
                      }`}
                    >
                      {credit ? (
                        <ArrowDownLeftIcon className="size-3.5" />
                      ) : (
                        <ArrowUpRightIcon className="size-3.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-medium">{titleOf(entry)}</div>
                      <div
                        className="truncate text-xs text-muted"
                        title={entry.description ?? undefined}
                      >
                        <span className="tabular-nums">{entry.referenceNo}</span>
                        {entry.description && ` · ${entry.description}`}
                        {entry.counterpartyAccountId && (
                          <>
                            {' · '}
                            <Link
                              to={`/accounts/${entry.counterpartyAccountId}`}
                              className="text-ink underline decoration-field underline-offset-2 transition-colors duration-150 hover:decoration-ink"
                            >
                              {credit ? 'from account' : 'to account'}
                            </Link>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </td>
                <td
                  className={`px-4 py-2.5 text-right font-medium whitespace-nowrap tabular-nums ${
                    credit ? 'text-green' : ''
                  }`}
                >
                  {signedAmount(entry)}
                </td>
                <td className="hidden px-4 py-2.5 text-right whitespace-nowrap text-muted tabular-nums sm:table-cell">
                  {formatMoney(entry.balanceAfter, entry.currency)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type HeaderProps = {
  field: SortField;
  label: string;
  align?: 'left' | 'right';
  sortBy: SortField;
  sortOrder: HistoryQuery['sortOrder'];
  onSort: (field: SortField) => void;
};

// A column header that sorts. aria-sort tells screen readers the current order.
function SortableHeader({ field, label, align = 'left', sortBy, sortOrder, onSort }: HeaderProps) {
  const active = sortBy === field;
  const Icon = !active ? SortIcon : sortOrder === 'asc' ? ArrowUpIcon : ArrowDownIcon;
  return (
    <th
      scope="col"
      aria-sort={active ? (sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`px-4 py-2.5 font-medium ${align === 'right' ? 'text-right' : ''}`}
    >
      <button
        type="button"
        onClick={() => onSort(field)}
        className={`-mx-1.5 inline-flex items-center gap-1 rounded px-1.5 py-1 transition-colors duration-150 hover:text-ink focus-visible:outline-2 focus-visible:outline-focus ${
          active ? 'text-ink' : ''
        }`}
      >
        {label}
        <Icon className="size-3.5" />
      </button>
    </th>
  );
}
