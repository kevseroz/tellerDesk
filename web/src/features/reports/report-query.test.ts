import { describe, expect, it } from 'vitest';
import {
  addDays,
  paramsFromReportQuery,
  periodLabel,
  presetsFor,
  rangeError,
  rangeLabel,
  reportQueryFromParams,
} from './report-query';

describe('reportQueryFromParams / paramsFromReportQuery', () => {
  it('reads valid values and ignores hand-edited nonsense', () => {
    expect(
      reportQueryFromParams(
        new URLSearchParams('from=2026-12-01&to=yesterday&period=year&currency=GBP'),
      ),
    ).toEqual({ from: '2026-12-01', to: '', period: 'day', currency: '' });
    expect(reportQueryFromParams(new URLSearchParams('period=week&currency=EUR'))).toMatchObject({
      period: 'week',
      currency: 'EUR',
    });
  });

  it('leaves defaults out of the URL', () => {
    expect(
      paramsFromReportQuery({ from: '', to: '2026-12-08', period: 'day', currency: '' }).toString(),
    ).toBe('to=2026-12-08');
  });
});

describe('dates', () => {
  it('adds days across months and years, in UTC', () => {
    expect(addDays('2026-12-08', -6)).toBe('2026-12-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('builds the presets from today', () => {
    expect(presetsFor('2026-12-08')).toEqual([
      { label: 'All time', from: '', to: '' },
      { label: 'This month', from: '2026-12-01', to: '2026-12-08' },
      { label: 'Last 30 days', from: '2026-11-09', to: '2026-12-08' },
      { label: 'Last 7 days', from: '2026-12-02', to: '2026-12-08' },
    ]);
  });

  it('refuses a start after the end', () => {
    expect(rangeError({ from: '2026-12-09', to: '2026-12-08' })).toBeDefined();
    expect(rangeError({ from: '2026-12-08', to: '2026-12-08' })).toBeUndefined();
    expect(rangeError({ from: '2026-12-09', to: '' })).toBeUndefined();
  });

  it('names ranges and bars for people', () => {
    expect(rangeLabel({ from: '', to: '' })).toBe('All time');
    expect(rangeLabel({ from: '2026-12-01', to: '2026-12-08' })).toBe('1 Dec 2026 – 8 Dec 2026');
    expect(rangeLabel({ from: '2026-12-01', to: '' })).toBe('Since 1 Dec 2026');
    expect(periodLabel('2026-12-07', 'day')).toBe('7 Dec');
    expect(periodLabel('2026-12-07', 'week')).toBe('Week of 7 Dec');
    expect(periodLabel('2026-12-01', 'month')).toBe('Dec 2026');
  });
});
