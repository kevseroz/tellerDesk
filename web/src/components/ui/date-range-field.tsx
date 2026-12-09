import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { DayPicker, type Modifiers } from 'react-day-picker';
import { enGB } from 'react-day-picker/locale';
import { businessToday, formatDayRange } from '../../format';
import { AlertIcon, CalendarIcon } from '../icons';

// A date filter: "2026-12-01", or '' when that side is open.
export type DayRange = { from: string; to: string };

type Props = {
  label: string;
  value: DayRange;
  onChange: (range: DayRange) => void;
  error?: string;
};

// One button that shows the range; it opens a calendar (react-day-picker) in our colours.
// Click a day and "Done" for that day alone, or click two days for a range. Days after
// today can't be picked: nothing has happened there yet. "Today" is the bank's day, in
// Istanbul time like the API (after midnight in Istanbul, UTC is still on the day before).
export function DateRangeField({ label, value, onChange, error }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<Date>(); // the first click, waiting for the second
  const [pointed, setPointed] = useState<Date>(); // the day under the mouse or keyboard focus
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const today = dayToDate(businessToday());

  // Closes without changing anything (Escape, or after a range was applied).
  function close({ focusTrigger = true } = {}) {
    setOpen(false);
    setStart(undefined);
    setPointed(undefined);
    if (focusTrigger) trigger.current?.focus(); // keyboard users carry on from the button
  }

  // Leaving the calendar without the second click (a click outside, Tab, or the button
  // again) keeps what was clicked: a lone first day becomes a one-day range. A click is
  // never silently lost. Escape is the way to cancel.
  function leave({ focusTrigger = true } = {}) {
    if (start) onChange({ from: toDay(start), to: toDay(start) });
    close({ focusTrigger });
  }

  // Near the bottom of the screen, the calendar's last weeks would be below the edge.
  useEffect(() => {
    if (open) panel.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  // A click anywhere outside leaves the calendar, like a menu. useEffectEvent: the listener
  // is added once when the calendar opens, but always sees the latest picked day.
  const onPointerDown = useEffectEvent((event: PointerEvent) => {
    if (!root.current?.contains(event.target as Node)) leave({ focusTrigger: false });
  });
  useEffect(() => {
    if (!open) return;
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  // Our own two-click rule. The library's range mode treats the first click as a whole
  // one-day range, so we only take the clicked day from it: first click = start, second
  // click = end (if it's before the start, the two are swapped), then the range is applied.
  function pick(day: Date) {
    if (!start) {
      setStart(day);
      return;
    }
    const range = between(start, day);
    onChange({ from: toDay(range.from), to: toDay(range.to) });
    close();
  }

  // Once the start is picked, the day the mouse is on (or the keyboard is on) shows the
  // range a click would pick, so people see what will happen before they click.
  function point(day: Date, modifiers: Modifiers) {
    setPointed(modifiers.disabled ? undefined : day);
  }

  // What the calendar colours: while picking, from the start to the pointed day (the
  // library only colours a range with both ends, so a lone start is a one-day range).
  // Otherwise the range that is applied now.
  const preview = start ? between(start, pointed ?? start) : undefined;
  const selected = preview ?? { from: toDate(value.from), to: toDate(value.to) };

  return (
    <div
      ref={root}
      className="relative flex flex-col gap-1 text-xs text-muted"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation(); // only the calendar closes, not a dialog around it
          close();
        }
      }}
      // Tabbing out of the calendar closes it too.
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (open && next && !root.current?.contains(next)) leave({ focusTrigger: false });
      }}
    >
      <span id={`${id}-label`}>{label}</span>
      <button
        ref={trigger}
        type="button"
        // Its name is the label and the value: "Dates 1 Dec 2026 – 8 Dec 2026".
        aria-labelledby={`${id}-label ${id}-value`}
        aria-describedby={error ? `${id}-error` : undefined}
        aria-invalid={error ? true : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? leave() : setOpen(true))}
        className="flex h-9 items-center gap-2 rounded-lg border border-field bg-panel px-2.5 text-sm whitespace-nowrap text-ink tabular-nums transition-[border-color] duration-150 ease-out hover:border-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus aria-invalid:border-danger"
      >
        <CalendarIcon className="text-muted" />
        <span id={`${id}-value`}>{formatDayRange(value)}</span>
      </button>
      {error && (
        <p id={`${id}-error`} className="flex max-w-56 items-start gap-1 text-danger">
          <AlertIcon className="mt-px size-3.5" />
          {error}
        </p>
      )}

      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label={label}
          // Above the page content that comes after it (cards, the chart).
          className="absolute top-full left-0 z-20 mt-2 rounded-2xl bg-panel p-3 text-sm text-ink shadow-modal"
        >
          {/* Off the days (out of the calendar, or down to "Done"): the preview goes, so
              "Done" never looks like it would pick a range. */}
          <div onMouseLeave={() => setPointed(undefined)}>
            <DayPicker
              mode="range"
              locale={enGB} // weeks start on Monday, day names in British English
              selected={selected}
              onSelect={(_range, day) => pick(day)}
              onDayMouseEnter={point}
              onDayFocus={point}
              onDayBlur={() => setPointed(undefined)}
              disabled={{ after: today }}
              endMonth={today} // no paging into future months
              defaultMonth={start ?? toDate(value.to) ?? toDate(value.from) ?? today}
              autoFocus // focus goes to the selected day (or today), so arrows work at once
              className="yui-calendar" // our colours: see index.css
            />
          </div>
          <div className="mt-2 flex min-h-8 items-center justify-between gap-3 border-t border-line px-1 pt-2 text-xs text-muted">
            <span role="status">
              {!start
                ? 'Pick a day, or two days for a range.'
                : preview && pointed && pointed.getTime() !== start.getTime()
                  ? `${formatDayRange({ from: toDay(preview.from), to: toDay(preview.to) })}: click to pick it`
                  : `${formatDayRange({ from: toDay(start), to: toDay(start) })}. Pick another day for a range.`}
            </span>
            {/* One day is enough too: "Done" keeps it and closes. */}
            {start && (
              <button
                type="button"
                onClick={() => leave()}
                className="h-8 shrink-0 rounded-full bg-forest px-3.5 font-medium text-lime transition-[background-color,transform] duration-150 ease-out hover:bg-forest-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[0.96]"
              >
                Done
              </button>
            )}
            {(value.from || value.to) && !start && (
              <button
                type="button"
                onClick={() => {
                  onChange({ from: '', to: '' });
                  close();
                }}
                className="rounded-md px-2 py-1 font-medium text-ink transition-colors duration-150 ease-out hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// The two days in order, earliest first: the end may be clicked before the start.
function between(a: Date, b: Date): { from: Date; to: Date } {
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

// The API and the URL use calendar days ("2026-12-08"); the calendar uses Date objects.
// The conversion is at local midnight, so the same day number shows in every time zone.
function dayToDate(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

// The same, for a value that can be empty ('' = no day picked).
function toDate(day: string): Date | undefined {
  return day ? dayToDate(day) : undefined;
}

function toDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
