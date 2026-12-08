import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Currency, PeriodKind, PeriodRow } from '../../api/types';
import { formatMoney } from '../../format';
import { periodLabel } from './report-query';

type Props = { rows: PeriodRow[]; currency: Currency; period: PeriodKind };

type ChartRow = { label: string; in: number; out: number; row: PeriodRow };

// The two series. Text never takes the series color: the swatch next to it carries it.
const SERIES = [
  { key: 'in', name: 'Money in', color: 'var(--color-chart-in)' },
  { key: 'out', name: 'Money out', color: 'var(--color-chart-out)' },
] as const;

// Money in and out per day, week or month, for one currency (amounts in different
// currencies can't be added up). Hover shows the exact numbers; the same numbers are in
// the table under the chart, for keyboard and screen-reader users.
export function ActivityChart({ rows, currency, period }: Props) {
  // Number() only for the bar heights: drawing doesn't need cent precision. Every number
  // shown as text uses the API's exact string.
  const data: ChartRow[] = rows.map((row) => ({
    label: periodLabel(row.period, period),
    in: Number(row.totalIn),
    out: Number(row.totalOut),
    row,
  }));
  const compact = new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    notation: 'compact',
    maximumFractionDigits: 1,
  });

  return (
    <div>
      <ul className="flex gap-4 px-5 text-sm" aria-label="Legend">
        {SERIES.map((series) => (
          <li key={series.key} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-sm"
              style={{ background: series.color }}
            />
            {series.name}
          </li>
        ))}
      </ul>

      <div
        role="img"
        aria-label={`Bar chart of money in and out per ${period}, in ${currency}. The numbers are in the table below.`}
        className="mt-3 h-64 px-2"
      >
        <ResponsiveContainer
          width="100%"
          height="100%"
          initialDimension={{ width: 600, height: 256 }}
        >
          <BarChart
            data={data}
            accessibilityLayer={false}
            barGap={2}
            barCategoryGap="28%"
            margin={{ top: 8, right: 12, bottom: 0, left: 4 }}
          >
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={{ stroke: 'var(--color-field)' }}
              tick={{ fill: 'var(--color-muted)', fontSize: 12 }}
              tickMargin={8}
            />
            <YAxis
              tickFormatter={(value: number) => compact.format(value)}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--color-muted)', fontSize: 12 }}
              width={56}
            />
            <Tooltip
              cursor={{ fill: 'var(--color-hover)' }}
              content={({ active, payload, label }) => (
                <ChartTooltip active={active} payload={payload} label={label} currency={currency} />
              )}
            />
            {SERIES.map((series) => (
              <Bar
                key={series.key}
                dataKey={series.key}
                name={series.name}
                fill={series.color}
                radius={[4, 4, 0, 0]}
                maxBarSize={36}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      <details className="mt-2 border-t border-line">
        <summary className="cursor-pointer px-5 py-3 text-sm text-muted transition-colors duration-150 hover:text-ink">
          Show the numbers
        </summary>
        <div className="overflow-x-auto pb-2">
          <table className="w-full text-sm tabular-nums">
            <thead className="border-b border-line text-left text-xs text-muted">
              <tr>
                <th scope="col" className="px-5 py-2 font-medium">
                  {period === 'day' ? 'Day' : period === 'week' ? 'Week' : 'Month'}
                </th>
                <th scope="col" className="px-5 py-2 text-right font-medium">
                  Money in
                </th>
                <th scope="col" className="px-5 py-2 text-right font-medium">
                  Money out
                </th>
                <th scope="col" className="px-5 py-2 text-right font-medium">
                  Transfers
                </th>
                <th scope="col" className="px-5 py-2 text-right font-medium">
                  Transactions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.map(({ label, row }) => (
                <tr key={row.period}>
                  <th scope="row" className="px-5 py-2 text-left font-normal">
                    {label}
                  </th>
                  <td className="px-5 py-2 text-right">{formatMoney(row.totalIn, currency)}</td>
                  <td className="px-5 py-2 text-right">{formatMoney(row.totalOut, currency)}</td>
                  <td className="px-5 py-2 text-right">
                    {formatMoney(row.transferTotal, currency)}
                  </td>
                  <td className="px-5 py-2 text-right">
                    {row.transactionCount}
                    {/* The space is outside the span: inside, it's dropped from what a
                        screen reader reads ("5(1 failed)"). */}
                    {row.failedCount > 0 && (
                      <>
                        {' '}
                        <span className="text-muted">({row.failedCount} failed)</span>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

// What Recharts passes to a custom tooltip: only the parts used here.
type TooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: unknown }>;
  label?: string | number;
  currency: Currency;
};

function ChartTooltip({ active, payload, label, currency }: TooltipProps) {
  const row = (payload?.[0]?.payload as ChartRow | undefined)?.row;
  if (!active || !row) return null;
  return (
    <div className="flex min-w-44 flex-col gap-1 rounded-xl bg-panel px-3 py-2.5 text-xs shadow-elev tabular-nums">
      <p className="font-medium">{label}</p>
      {SERIES.map((series) => (
        <p key={series.key} className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-2 rounded-sm"
            style={{ background: series.color }}
          />
          {series.name}
          <span className="ml-auto font-medium">
            {formatMoney(series.key === 'in' ? row.totalIn : row.totalOut, currency)}
          </span>
        </p>
      ))}
      <p className="text-muted">
        {row.transactionCount} transactions
        {row.failedCount > 0 && `, ${row.failedCount} failed`}
      </p>
    </div>
  );
}
