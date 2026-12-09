import type { useSummaryReport } from '../../api/reports';
import { CURRENCIES, type Currency, type CurrencySummary } from '../../api/types';
import { ErrorState } from '../../components/error-state';
import { ArrowDownLeftIcon, ArrowUpRightIcon } from '../../components/icons';
import { CURRENCY_NAMES, CURRENCY_SYMBOLS, formatMoney, plural } from '../../format';

// One card per currency the bank has; they share the row and wrap on small screens.
const CURRENCY_GRID = 'grid grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] gap-4';

// Money in and out for each currency, one card each.
export function CurrencyTotals({ summary }: { summary: ReturnType<typeof useSummaryReport> }) {
  return (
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
