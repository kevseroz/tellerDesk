import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HISTORY_QUERY,
  paramsFromQuery,
  queryFromParams,
  validateFilters,
} from './history-filters';

const empty = { from: '', to: '', minAmount: '', maxAmount: '' };

describe('queryFromParams / paramsFromQuery', () => {
  it('reads every filter from the URL', () => {
    const query = queryFromParams(
      new URLSearchParams(
        'page=3&from=2026-12-01&to=2026-12-31&type=TRANSFER&minAmount=100&maxAmount=250.5&sortBy=amount&sortOrder=asc',
      ),
    );
    expect(query).toEqual({
      page: 3,
      from: '2026-12-01',
      to: '2026-12-31',
      type: 'TRANSFER',
      minAmount: '100',
      maxAmount: '250.5',
      sortBy: 'amount',
      sortOrder: 'asc',
    });
  });

  it('ignores values that are not valid (a URL edited by hand)', () => {
    const query = queryFromParams(
      new URLSearchParams(
        'page=-2&type=REFUND&minAmount=abc&sortBy=name&sortOrder=up&from=yesterday',
      ),
    );
    expect(query).toEqual(DEFAULT_HISTORY_QUERY);
  });

  it('writes only what differs from the defaults', () => {
    const params = paramsFromQuery({ ...DEFAULT_HISTORY_QUERY, type: 'DEPOSIT', page: 2 });
    expect(params.toString()).toBe('page=2&type=DEPOSIT');
    expect(paramsFromQuery(DEFAULT_HISTORY_QUERY).toString()).toBe('');
  });
});

describe('validateFilters', () => {
  it('accepts empty filters and valid ones', () => {
    expect(validateFilters(empty)).toEqual({});
    expect(
      validateFilters({ from: '2026-12-01', to: '2026-12-01', minAmount: '0', maxAmount: '99.99' }),
    ).toEqual({});
  });

  it.each(['abc', '1.234', '-5', '1,5', '1234567890123456'])(
    'rejects the amount "%s"',
    (amount) => {
      expect(validateFilters({ ...empty, minAmount: amount }).minAmount).toBe(
        'Use a number like 100.50.',
      );
    },
  );

  it('rejects a "from" date after the "to" date', () => {
    expect(validateFilters({ ...empty, from: '2026-12-31', to: '2026-12-01' }).from).toBe(
      'Must be on or before the “To” date.',
    );
  });

  it('compares min and max as amounts, not as text', () => {
    // As text "9" > "10"; as amounts 9 < 10.
    expect(validateFilters({ ...empty, minAmount: '9', maxAmount: '10' })).toEqual({});
    expect(validateFilters({ ...empty, minAmount: '100.5', maxAmount: '100.50' })).toEqual({});
    expect(validateFilters({ ...empty, minAmount: '100.01', maxAmount: '100' }).minAmount).toBe(
      'Must not be more than the max.',
    );
  });
});
