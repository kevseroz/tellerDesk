import type { HistoryQuery } from '../../api/accounts';
import type { TransactionType } from '../../api/types';

// The history filters live in the URL (?type=TRANSFER&minAmount=100&page=2).
// These functions turn the URL into a query for the API and back, and check what the
// user typed. The API checks the same rules; checking here first means the API only
// ever gets valid filters, and the user sees the problem next to the field.

export const TRANSACTION_TYPES: TransactionType[] = ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER'];

const DAY = /^\d{4}-\d{2}-\d{2}$/; // a calendar day, as the date picker gives it: 2026-12-08
const AMOUNT = /^\d{1,15}(\.\d{1,2})?$/; // same rule as the API

export const DEFAULT_HISTORY_QUERY: HistoryQuery = {
  page: 1,
  from: '',
  to: '',
  type: '',
  minAmount: '',
  maxAmount: '',
  sortBy: 'createdAt',
  sortOrder: 'desc',
};

// The four typed filters. Kept apart from the rest because they're edited as text.
export type FilterDraft = Pick<HistoryQuery, 'from' | 'to' | 'minAmount' | 'maxAmount'>;
export type FilterErrors = Partial<Record<keyof FilterDraft, string>>;

// URL -> query. A value that isn't valid (someone edited the URL by hand) is ignored,
// as if it wasn't there.
export function queryFromParams(params: URLSearchParams): HistoryQuery {
  const get = (name: string) => params.get(name) ?? '';
  const type = get('type') as TransactionType;

  const draft: FilterDraft = {
    from: get('from'),
    to: get('to'),
    minAmount: get('minAmount'),
    maxAmount: get('maxAmount'),
  };
  const errors = validateFilters(draft);
  const valid = (field: keyof FilterDraft) => (errors[field] ? '' : draft[field]);

  return {
    page: Math.max(1, Math.floor(Number(get('page'))) || 1),
    from: valid('from'),
    to: valid('to'),
    type: TRANSACTION_TYPES.includes(type) ? type : '',
    minAmount: valid('minAmount'),
    maxAmount: valid('maxAmount'),
    sortBy: get('sortBy') === 'amount' ? 'amount' : 'createdAt',
    sortOrder: get('sortOrder') === 'asc' ? 'asc' : 'desc',
  };
}

// Query -> URL. Default values are left out, so a plain page has a plain URL.
export function paramsFromQuery(query: HistoryQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== DEFAULT_HISTORY_QUERY[name as keyof HistoryQuery])
      params.set(name, String(value));
  }
  return params;
}

export function validateFilters(draft: FilterDraft): FilterErrors {
  const errors: FilterErrors = {};

  if (draft.from && !DAY.test(draft.from)) errors.from = 'Enter a full date.';
  if (draft.to && !DAY.test(draft.to)) errors.to = 'Enter a full date.';
  // "YYYY-MM-DD" text sorts like the dates themselves, so > works.
  if (!errors.from && !errors.to && draft.from && draft.to && draft.from > draft.to) {
    errors.from = 'Must be on or before the “To” date.';
  }

  if (draft.minAmount && !AMOUNT.test(draft.minAmount))
    errors.minAmount = 'Use a number like 100.50.';
  if (draft.maxAmount && !AMOUNT.test(draft.maxAmount))
    errors.maxAmount = 'Use a number like 100.50.';
  if (
    !errors.minAmount &&
    !errors.maxAmount &&
    draft.minAmount &&
    draft.maxAmount &&
    toCents(draft.minAmount) > toCents(draft.maxAmount)
  ) {
    errors.minAmount = 'Must not be more than the max.';
  }

  return errors;
}

export function hasActiveFilters(query: HistoryQuery): boolean {
  return Boolean(query.from || query.to || query.type || query.minAmount || query.maxAmount);
}

// "100.5" -> 10050n. Whole cents as a BigInt: exact for any size, unlike a JS number.
function toCents(amount: string): bigint {
  const [whole, fraction = ''] = amount.split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}
