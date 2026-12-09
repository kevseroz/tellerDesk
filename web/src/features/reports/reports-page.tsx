import { useSearchParams } from 'react-router';
import {
  usePeriodicReport,
  useStatusReport,
  useSummaryReport,
  type DateRange,
} from '../../api/reports';
import { DateRangeField } from '../../components/ui/date-range-field';
import { businessToday, formatDayRange } from '../../format';
import { ActivityCard } from './activity-card';
import { Chip } from './chip';
import { CurrencyTotals } from './currency-totals';
import {
  paramsFromReportQuery,
  presetsFor,
  rangeError,
  reportQueryFromParams,
  type ReportQuery,
} from './report-query';
import { SuccessCard } from './success-card';

// The whole bank at a glance: money per currency, activity over time, and how many
// transactions succeeded. Everything follows the date range at the top.
export function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const query = reportQueryFromParams(params);
  const range: DateRange = { from: query.from, to: query.to };
  const error = rangeError(range);

  const summary = useSummaryReport(range, !error);
  const periodic = usePeriodicReport(query.period, range, !error);
  const status = useStatusReport(range, !error);

  function update(changes: Partial<ReportQuery>) {
    setParams(paramsFromReportQuery({ ...query, ...changes }));
  }

  const today = businessToday(); // in Istanbul time, like the API

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Reports</h1>
        <p className="mt-0.5 text-sm text-muted">
          Every account at the bank · {formatDayRange(range)}
        </p>
      </div>

      <div className="flex flex-wrap items-start gap-3">
        <div role="group" aria-label="Range" className="mt-5 flex flex-wrap gap-1.5">
          {presetsFor(today).map((preset) => (
            <Chip
              key={preset.label}
              pressed={preset.from === query.from && preset.to === query.to}
              onClick={() => update({ from: preset.from, to: preset.to })}
            >
              {preset.label}
            </Chip>
          ))}
        </div>
        {/* Shows an error only for a broken range typed into the URL by hand: the calendar
            itself can't pick a start after the end. */}
        <DateRangeField label="Dates" value={range} error={error} onChange={update} />
      </div>

      {!error && (
        <>
          <SuccessCard status={status} />
          <CurrencyTotals summary={summary} />
          <ActivityCard query={query} update={update} periodic={periodic} />
        </>
      )}
    </div>
  );
}
