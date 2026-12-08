import type { PeriodKind } from '../../api/types';
import { CURRENCIES } from '../../api/types';
import { formatDay } from '../../format';

// The Reports page keeps its choices in the URL (?from=2026-12-01&to=2026-12-08&period=week),
// like the account history: reload, back and share all keep them. Days are UTC, like the API.

export type ReportQuery = {
  from: string; // '' = no start
  to: string; // '' = no end
  period: PeriodKind; // the chart's bars: one per day, week or month
  currency: string; // the chart's currency; '' = the first one with activity
};

export const PERIODS: { value: PeriodKind; label: string }[] = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
];

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// URL -> query. A value that isn't valid (a hand-edited URL) is ignored.
export function reportQueryFromParams(params: URLSearchParams): ReportQuery {
  const get = (name: string) => params.get(name) ?? '';
  const period = get('period');
  const currency = get('currency');
  return {
    from: DAY.test(get('from')) ? get('from') : '',
    to: DAY.test(get('to')) ? get('to') : '',
    period: period === 'week' || period === 'month' ? period : 'day',
    currency: (CURRENCIES as readonly string[]).includes(currency) ? currency : '',
  };
}

// Query -> URL. Defaults are left out.
export function paramsFromReportQuery(query: ReportQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.period !== 'day') params.set('period', query.period);
  if (query.currency) params.set('currency', query.currency);
  return params;
}

// The API refuses from > to; checking first means it's shown next to the dates instead.
// ("YYYY-MM-DD" text sorts like the dates themselves.)
export function rangeError({ from, to }: Pick<ReportQuery, 'from' | 'to'>): string | undefined {
  return from && to && from > to ? 'The start must be on or before the end.' : undefined;
}

// "2026-12-08" plus n days (n can be negative), in UTC.
export function addDays(day: string, n: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

export type Preset = { label: string; from: string; to: string };

// One-click ranges, counted back from today (UTC).
export function presetsFor(today: string): Preset[] {
  return [
    { label: 'All time', from: '', to: '' },
    { label: 'This month', from: `${today.slice(0, 8)}01`, to: today },
    { label: 'Last 30 days', from: addDays(today, -29), to: today },
    { label: 'Last 7 days', from: addDays(today, -6), to: today },
  ];
}

// "1 Dec 2026 – 8 Dec 2026", "Since 1 Dec 2026", "All time"
export function rangeLabel({ from, to }: Pick<ReportQuery, 'from' | 'to'>): string {
  if (from && to) return from === to ? formatDay(from) : `${formatDay(from)} – ${formatDay(to)}`;
  if (from) return `Since ${formatDay(from)}`;
  if (to) return `Until ${formatDay(to)}`;
  return 'All time';
}

// A bar's name under the chart: "8 Dec", "Week of 7 Dec", "Dec 2026".
export function periodLabel(day: string, period: PeriodKind): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (period === 'month') {
    return date.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  }
  const short = date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return period === 'week' ? `Week of ${short}` : short;
}
