import type { usePeriodicReport } from '../../api/reports';
import { CURRENCIES, type Currency } from '../../api/types';
import { ErrorState } from '../../components/error-state';
import { ActivityChart } from './activity-chart';
import { Chip } from './chip';
import { PERIODS, type ReportQuery } from './report-query';

// Money in and out over time for one currency, as a chart (with a table of the numbers).
export function ActivityCard({
  query,
  update,
  periodic,
}: {
  query: ReportQuery;
  update: (changes: Partial<ReportQuery>) => void;
  periodic: ReturnType<typeof usePeriodicReport>;
}) {
  // Only currencies that had activity get a chip, in A–Z order like the cards above.
  // The one in the URL, if it had any, otherwise the first.
  const rows = periodic.data ?? [];
  const available = [...CURRENCIES]
    .sort()
    .filter((code) => rows.some((row) => row.currency === code));
  const currency: Currency =
    available.find((code) => code === query.currency) ?? available[0] ?? 'TRY';

  return (
    <section aria-labelledby="activity-title" className="rounded-2xl bg-panel pb-2 shadow-elev">
      <div className="flex flex-wrap items-center gap-3 px-5 pt-5 pb-4">
        <h2 id="activity-title" className="mr-auto text-base font-semibold tracking-tight">
          Money in and out
        </h2>
        {available.length > 1 && (
          <div role="group" aria-label="Currency" className="flex gap-1.5">
            {available.map((code) => (
              <Chip
                key={code}
                pressed={code === currency}
                onClick={() => update({ currency: code })}
              >
                {code}
              </Chip>
            ))}
          </div>
        )}
        <div role="group" aria-label="Bars per" className="flex gap-1.5">
          {PERIODS.map((option) => (
            <Chip
              key={option.value}
              pressed={option.value === query.period}
              onClick={() => update({ period: option.value })}
            >
              {option.label}
            </Chip>
          ))}
        </div>
      </div>

      {periodic.isPending ? (
        <div
          role="status"
          className="mx-5 mb-4 h-72 animate-pulse rounded-xl bg-hover motion-reduce:animate-none"
        >
          <span className="sr-only">Loading the chart…</span>
        </div>
      ) : periodic.isError ? (
        <ErrorState
          title="Couldn't load the chart"
          error={periodic.error}
          onRetry={() => periodic.refetch()}
        />
      ) : available.length === 0 ? (
        <p className="px-5 pt-10 pb-14 text-center text-sm text-muted">
          No money moved in this period.
        </p>
      ) : (
        <div
          className={`transition-opacity duration-150 ${periodic.isPlaceholderData ? 'opacity-60' : ''}`}
        >
          <ActivityChart
            rows={rows.filter((row) => row.currency === currency)}
            currency={currency}
            period={query.period}
          />
        </div>
      )}
    </section>
  );
}
