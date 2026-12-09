import type { useStatusReport } from '../../api/reports';
import type { FailureReason, TransactionType } from '../../api/types';
import { ErrorState } from '../../components/error-state';
import { AlertIcon } from '../../components/icons';
import { MintRings } from '../../components/mint-rings';
import { plural } from '../../format';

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

const percent = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });

// How many transactions went through, per type, and why the others failed.
export function SuccessCard({ status }: { status: ReturnType<typeof useStatusReport> }) {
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

      {/* Same two columns as above (subgrid): the heading on the left, under the rate;
          the reasons on the right, under the types. Only gap-y here: a gap-x would
          replace the card's column gap and push this row out of line. */}
      <div className="grid gap-y-4 border-t border-lime-ink/15 pt-4 text-sm md:col-span-2 md:grid-cols-subgrid">
        <div>
          <h3 className="font-medium">Why transactions failed</h3>
          <p className="text-lime-ink tabular-nums">
            {finished === 0 ? 'Nothing finished yet' : `${overall.failed} of ${finished} failed`}
          </p>
        </div>
        {failureReasons.length === 0 ? (
          <p className="text-lime-ink md:self-center">Nothing failed in this period.</p>
        ) : (
          // Only the reasons that happened, the most common first (the API sorts them).
          <ul className="grid gap-x-10 gap-y-4 lg:grid-cols-2">
            {failureReasons.map(({ reason, count }) => (
              <li key={reason}>
                <div className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-2">
                    <AlertIcon className="shrink-0 text-danger" />
                    {REASON_LABELS[reason]}
                  </span>
                  <span className="font-semibold tabular-nums">{count}</span>
                </div>
                {/* Its share of all finished transactions, like the "17 of 55" on the left. */}
                <div aria-hidden="true" className="mt-2 h-1.5 rounded-full bg-white/70">
                  <div
                    className="h-full rounded-full bg-danger"
                    style={{ width: `${(count / finished) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
