import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import {
  usePeriodicReport,
  useStatusReport,
  useSummaryReport,
  type DateRange,
} from '../../api/reports';
import {
  CURRENCIES,
  type Currency,
  type CurrencySummary,
  type FailureReason,
  type TransactionType,
} from '../../api/types';
import { ErrorState } from '../../components/error-state';
import { AlertIcon, ArrowDownLeftIcon, ArrowUpRightIcon } from '../../components/icons';
import { MintRings } from '../../components/mint-rings';
import { CURRENCY_NAMES, CURRENCY_SYMBOLS, formatMoney } from '../../format';
import { FilterField } from '../accounts/history-filter-bar';
import { ActivityChart } from './activity-chart';
import {
  paramsFromReportQuery,
  PERIODS,
  presetsFor,
  rangeError,
  rangeLabel,
  reportQueryFromParams,
  type ReportQuery,
} from './report-query';

const TYPE_LABELS: Record<TransactionType, string> = {
  DEPOSIT: 'Deposits',
  WITHDRAWAL: 'Withdrawals',
  TRANSFER: 'Transfers',
};

const REASON_LABELS: Record<FailureReason, string> = {
  INSUFFICIENT_FUNDS: 'Not enough balance',
  SOURCE_ACCOUNT_PASSIVE: 'Sending account was passive',
  TARGET_ACCOUNT_PASSIVE: 'Receiving account was passive',
  CURRENCY_MISMATCH: 'Different currencies',
};

// One card per currency the bank has; they share the row and wrap on small screens.
const CURRENCY_GRID = 'grid grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] gap-4';

const percent = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });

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

  function update(changes: Partial<ReportQuery>, { replace = false } = {}) {
    setParams(paramsFromReportQuery({ ...query, ...changes }), { replace });
  }

  const today = new Date().toISOString().slice(0, 10); // UTC, like the API

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Reports</h1>
        <p className="mt-0.5 text-sm text-muted">Every account at the bank · {rangeLabel(range)}</p>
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
        <RangeFields range={range} onApply={(typed) => update(typed, { replace: true })} />
      </div>

      {!error && (
        <>
          <SuccessCard status={status} />

          <section aria-labelledby="totals-title" className="flex flex-col gap-3">
            <h2 id="totals-title" className="text-base font-semibold tracking-tight">
              Money per currency
            </h2>
            {summary.isPending ? (
              <div role="status" className={CURRENCY_GRID}>
                <span className="sr-only">Loading totals…</span>
                {CURRENCIES.map((code) => (
                  <div
                    key={code}
                    aria-hidden="true"
                    className="h-[250px] animate-pulse rounded-2xl bg-panel shadow-elev motion-reduce:animate-none"
                  />
                ))}
              </div>
            ) : summary.isError ? (
              <div className="rounded-2xl bg-panel shadow-elev">
                <ErrorState
                  title="Couldn't load the totals"
                  error={summary.error}
                  onRetry={() => summary.refetch()}
                />
              </div>
            ) : summary.data.length === 0 ? (
              <EmptyPanel />
            ) : (
              <ul
                className={`${CURRENCY_GRID} transition-opacity duration-150 ${summary.isPlaceholderData ? 'opacity-60' : ''}`}
              >
                {[...CURRENCIES].sort().map((code) => {
                  const totals = summary.data.find((row) => row.currency === code);
                  return totals ? (
                    <CurrencyCard key={code} totals={totals} />
                  ) : (
                    <QuietCurrencyCard key={code} currency={code} />
                  );
                })}
              </ul>
            )}
          </section>

          <section
            aria-labelledby="activity-title"
            className="rounded-2xl bg-panel pb-2 shadow-elev"
          >
            <ActivityCard query={query} update={update} periodic={periodic} />
          </section>
        </>
      )}
    </div>
  );
}

const APPLY_DELAY_MS = 300;

// The From / To dates. What is typed is a draft, applied 300 ms after typing stops and only
// when the range is valid (like the account history filters). While a year is being typed,
// the date input reports 0002-12-09, 0020-12-09…: without the pause, each would be a request.
function RangeFields({
  range,
  onApply,
}: {
  range: DateRange;
  onApply: (range: DateRange) => void;
}) {
  const [draft, setDraft] = useState(range);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // When the URL changes from outside (a preset, the back button), the fields follow it.
  const urlRange = `${range.from}|${range.to}`;
  const [shownRange, setShownRange] = useState(urlRange);
  if (urlRange !== shownRange) {
    setShownRange(urlRange);
    setDraft(range);
  }

  function change(field: keyof DateRange, value: string) {
    const next = { ...draft, [field]: value };
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!rangeError(next)) onApply(next);
    }, APPLY_DELAY_MS);
  }

  return (
    <>
      <FilterField
        label="From"
        type="date"
        value={draft.from}
        error={rangeError(draft)}
        onChange={(event) => change('from', event.target.value)}
      />
      <FilterField
        label="To"
        type="date"
        value={draft.to}
        onChange={(event) => change('to', event.target.value)}
      />
    </>
  );
}

function Chip({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`h-9 rounded-full px-3.5 text-sm whitespace-nowrap transition-[background-color,color,transform] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[0.96] ${
        pressed ? 'bg-forest text-lime' : 'bg-panel text-muted shadow-elev hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}

function EmptyPanel() {
  return (
    <div className="flex flex-col items-center gap-1 rounded-2xl bg-panel px-6 py-12 text-center shadow-elev">
      <p className="font-semibold">No money moved in this period</p>
      <p className="max-w-prose text-sm text-pretty text-muted">
        Pick a longer range, or make a deposit from a customer’s account.
      </p>
    </div>
  );
}

// "+₺629.75" / "−₺12.00" (a real minus sign) / "₺0.00"
function signedMoney(amount: string, currency: string): string {
  if (amount.startsWith('-')) return `−${formatMoney(amount.slice(1), currency)}`;
  return /^0+(\.0+)?$/.test(amount)
    ? formatMoney(amount, currency)
    : `+${formatMoney(amount, currency)}`;
}

function plural(count: number, word: string): string {
  return `${count} ${count === 1 ? word : `${word}s`}`;
}

// One currency: net change, money in and out, and transfers inside the bank.
function CurrencyCard({ totals }: { totals: CurrencySummary }) {
  const { currency } = totals;
  return (
    <li className="flex flex-col rounded-2xl bg-panel p-5 shadow-elev">
      <h3 className="flex items-center gap-2.5 text-sm font-medium">
        <span
          aria-hidden="true"
          className="grid size-8 place-items-center rounded-full bg-lime-soft font-semibold text-lime-ink"
        >
          {CURRENCY_SYMBOLS[currency]}
        </span>
        {CURRENCY_NAMES[currency]}
      </h3>
      <p className="mt-4 text-xs text-muted">Net change</p>
      <p className="text-2xl font-semibold tracking-tight tabular-nums">
        {signedMoney(totals.net, currency)}
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm tabular-nums">
        <div>
          <dt className="flex items-center gap-1 text-xs text-muted">
            <ArrowDownLeftIcon className="size-3.5 text-green" />
            In
          </dt>
          <dd className="font-medium text-green">+{formatMoney(totals.totalIn, currency)}</dd>
          <dd className="text-xs text-muted">{plural(totals.depositCount, 'deposit')}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-1 text-xs text-muted">
            <ArrowUpRightIcon className="size-3.5" />
            Out
          </dt>
          <dd className="font-medium">−{formatMoney(totals.totalOut, currency)}</dd>
          <dd className="text-xs text-muted">{plural(totals.withdrawalCount, 'withdrawal')}</dd>
        </div>
      </dl>
      <p className="mt-4 border-t border-line pt-3 text-xs text-muted tabular-nums">
        {formatMoney(totals.transferTotal, currency)} moved between accounts ·{' '}
        {plural(totals.transferCount, 'transfer')}
      </p>
    </li>
  );
}

// The API reports only currencies where money moved. The card still shows up, so a
// missing currency doesn't look like a bug.
function QuietCurrencyCard({ currency }: { currency: Currency }) {
  return (
    <li className="flex flex-col rounded-2xl bg-panel p-5 shadow-elev">
      <h3 className="flex items-center gap-2.5 text-sm font-medium">
        <span
          aria-hidden="true"
          className="grid size-8 place-items-center rounded-full bg-hover font-semibold text-muted"
        >
          {CURRENCY_SYMBOLS[currency]}
        </span>
        {CURRENCY_NAMES[currency]}
      </h3>
      <p className="my-auto py-6 text-center text-sm text-muted">No money moved in this period.</p>
    </li>
  );
}

function ActivityCard({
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
    <>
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
    </>
  );
}

// How many transactions went through, per type, and why the others failed.
function SuccessCard({ status }: { status: ReturnType<typeof useStatusReport> }) {
  if (status.isPending) {
    return (
      <div
        role="status"
        className="h-[349px] animate-pulse rounded-3xl md:h-[205px] bg-lime-soft motion-reduce:animate-none"
      >
        <span className="sr-only">Loading the success rate…</span>
      </div>
    );
  }
  if (status.isError) {
    return (
      <div className="rounded-3xl bg-panel shadow-elev">
        <ErrorState
          title="Couldn't load the success rate"
          error={status.error}
          onRetry={() => status.refetch()}
        />
      </div>
    );
  }

  const { overall, byType, failureReasons } = status.data;
  const finished = overall.success + overall.failed;

  return (
    <section
      aria-labelledby="success-title"
      className={`relative isolate grid gap-6 overflow-hidden rounded-3xl bg-lime-soft p-6 transition-opacity duration-150 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-x-10 md:pr-24 lg:grid-cols-[18rem_minmax(0,1fr)] ${status.isPlaceholderData ? 'opacity-60' : ''}`}
    >
      {/* pr-24 above keeps the text clear of the lime circle in the corner. */}
      <MintRings className="-top-56 -right-56" />
      <div>
        <h2 id="success-title" className="text-sm font-medium text-lime-ink">
          Success rate
        </h2>
        <p className="mt-1 text-5xl font-semibold tracking-[-0.03em] tabular-nums">
          {overall.successRate === null ? '—' : `${percent.format(overall.successRate)}%`}
        </p>
        <p className="mt-1 text-sm text-lime-ink tabular-nums">
          {finished === 0
            ? 'No finished transactions yet'
            : `${overall.success} of ${plural(finished, 'finished transaction')}`}
          {overall.pending > 0 && ` · ${overall.pending} still running`}
        </p>
      </div>

      <div>
        <h3 className="sr-only">By type</h3>
        <ul className="grid grid-cols-3 gap-4 sm:gap-5">
          {byType.map((type) => {
            const typeFinished = type.success + type.failed;
            return (
              <li key={type.type} className="flex flex-col text-sm tabular-nums">
                <span className="text-lime-ink">{TYPE_LABELS[type.type]}</span>
                <span className="mt-1 text-2xl font-semibold tracking-tight">
                  {type.successRate === null ? '—' : `${percent.format(type.successRate)}%`}
                </span>
                <span className="text-lime-ink">
                  {type.success} of {typeFinished}
                </span>
                {/* The text above says the same; the bar is only a quick visual. */}
                <div aria-hidden="true" className="mt-2.5 h-1.5 rounded-full bg-white/70">
                  <div
                    className="h-full rounded-full bg-green"
                    style={{ width: `${type.successRate ?? 0}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-lime-ink/15 pt-4 text-sm md:col-span-2">
        <h3 className="font-medium">Why transactions failed</h3>
        {failureReasons.length === 0 ? (
          <p className="text-lime-ink">Nothing failed in this period.</p>
        ) : (
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {failureReasons.map(({ reason, count }) => (
              <li key={reason} className="flex items-center gap-2">
                <AlertIcon className="text-danger" />
                {REASON_LABELS[reason]}
                <span className="font-semibold tabular-nums">{count}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
