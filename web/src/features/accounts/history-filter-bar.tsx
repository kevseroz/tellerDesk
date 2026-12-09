import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import type { HistoryQuery } from '../../api/accounts';
import { AlertIcon } from '../../components/icons';
import { Button } from '../../components/ui/button';
import { DateRangeField, type DayRange } from '../../components/ui/date-range-field';
import { validateFilters, type FilterDraft, type FilterErrors } from './history-filters';

const APPLY_DELAY_MS = 300;

type Props = {
  query: HistoryQuery;
  onApply: (filters: FilterDraft) => void;
  onClear: () => void;
  canClear: boolean;
};

const draftOf = (query: HistoryQuery): FilterDraft => ({
  from: query.from,
  to: query.to,
  minAmount: query.minAmount,
  maxAmount: query.maxAmount,
});

// Dates and amounts. The amounts are typed: what is typed is a "draft", applied (sent to
// the URL and the API) 300 ms after typing pauses, and only when every field is valid.
// Otherwise the problems are shown under the fields and the list keeps the last valid
// filters. Dates are picked in a calendar, so they're applied at once.
export function HistoryFilterBar({ query, onApply, onClear, canClear }: Props) {
  const [draft, setDraft] = useState<FilterDraft>(() => draftOf(query));
  const [errors, setErrors] = useState<FilterErrors>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // When the URL changes from outside (Clear, back button), the fields follow it.
  const urlFilters = [query.from, query.to, query.minAmount, query.maxAmount].join('|');
  const [shownFilters, setShownFilters] = useState(urlFilters);
  if (urlFilters !== shownFilters) {
    setShownFilters(urlFilters);
    setDraft(draftOf(query));
    setErrors({});
  }

  function change(field: keyof FilterDraft, value: string) {
    const next = { ...draft, [field]: value.trim() };
    setDraft(next);
    setErrors((old) => ({ ...old, [field]: undefined })); // being fixed: hide its error
    clearTimeout(timer.current);
    timer.current = setTimeout(() => apply(next), APPLY_DELAY_MS);
  }

  function apply(next: FilterDraft) {
    const found = validateFilters(next);
    setErrors(found);
    if (Object.keys(found).length === 0) onApply(next);
  }

  function pickDates(range: DayRange) {
    clearTimeout(timer.current); // a pending amount change is applied together with it
    const next = { ...draft, ...range };
    setDraft(next);
    apply(next);
  }

  function clear() {
    clearTimeout(timer.current);
    setErrors({});
    onClear();
  }

  return (
    <div className="flex flex-wrap items-start gap-3">
      <DateRangeField
        label="Dates"
        value={{ from: draft.from, to: draft.to }}
        error={errors.from ?? errors.to}
        onChange={pickDates}
      />
      <FilterField
        label="Min amount"
        inputMode="decimal"
        placeholder="0.00"
        value={draft.minAmount}
        error={errors.minAmount}
        onChange={(event) => change('minAmount', event.target.value)}
        className="w-28"
      />
      <FilterField
        label="Max amount"
        inputMode="decimal"
        placeholder="Any"
        value={draft.maxAmount}
        error={errors.maxAmount}
        onChange={(event) => change('maxAmount', event.target.value)}
        className="w-28"
      />
      {canClear && (
        <Button variant="ghost" className="mt-5 h-9 rounded-lg px-3" onClick={clear}>
          Clear filters
        </Button>
      )}
    </div>
  );
}

type FieldProps = ComponentProps<'input'> & { label: string; error?: string };

// A small labelled filter input, with its error under it. The error is outside the
// <label>: inside, it would become part of the field's name ("Min amount Use a number…").
// aria-describedby links it instead, so it's read as a description after the name.
function FilterField({ label, error, className = '', ...input }: FieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-1 text-xs text-muted">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={`h-9 rounded-lg border border-field bg-panel px-2.5 text-base text-ink tabular-nums placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus aria-invalid:border-danger sm:text-sm ${className}`}
        {...input}
      />
      {error && (
        <p id={errorId} className="flex max-w-44 items-start gap-1 text-danger">
          <AlertIcon className="mt-px size-3.5" />
          {error}
        </p>
      )}
    </div>
  );
}
