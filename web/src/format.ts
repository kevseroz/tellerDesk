import type { FailureReason } from './api/types';

// How dates and numbers look everywhere in the app (one place, so they always match).
// The API sends UTC timestamps; they're shown in the user's own time zone.

// The bank's time zone. The API cuts days in Istanbul time (BUSINESS_TIME_ZONE in the
// API's src/shared/date-range.ts), so "today" in the app must be the same day.
export const BUSINESS_TIME_ZONE = 'Europe/Istanbul';

// Today in Istanbul: "2026-12-09". (The en-CA locale writes dates as YYYY-MM-DD.)
// At 00:30 in Istanbul it's already the new day, while UTC is still on the one before.
export function businessToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TIME_ZONE }).format(now);
}

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

// "2026-12-08T09:15:00.000Z" -> "8 Dec 2026"
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

const dayFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

// A day without a time, as the API sends it in reports: "2026-12-07" -> "7 Dec 2026".
// "2026-12-07" is a calendar day, not a moment. timeZone UTC only keeps it from shifting:
// read as midnight in the user's own zone, it could show as the 6th.
export function formatDay(day: string): string {
  return dayFormat.format(new Date(`${day}T00:00:00Z`));
}

// A date filter in words: "1 Dec 2026 – 8 Dec 2026", "Since 1 Dec 2026", "All time".
export function formatDayRange({ from, to }: { from: string; to: string }): string {
  if (from && to) return from === to ? formatDay(from) : `${formatDay(from)} – ${formatDay(to)}`;
  if (from) return `Since ${formatDay(from)}`;
  if (to) return `Until ${formatDay(to)}`;
  return 'All time';
}

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

// "2026-12-08T06:29:17.052Z" -> "09:29" (in the user's time zone)
export function formatTime(iso: string): string {
  return timeFormat.format(new Date(iso));
}

// "Ayşe Nur Karadeniz" -> "AK": the first letters of the first and last word.
export function initials(fullName: string): string {
  const words = fullName.trim().split(/\s+/);
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words.at(-1)?.[0] ?? '') : '';
  return (first + last).toLocaleUpperCase('tr');
}

// One formatter per currency, made once (creating them is slow).
const moneyFormats = new Map<string, Intl.NumberFormat>();

// formatMoney("1250.5", "TRY") -> "₺1,250.50"
// The amount stays a string all the way: Intl.NumberFormat formats a decimal string
// exactly, while turning it into a JS number first could change the last digits.
export function formatMoney(amount: string, currency: string): string {
  let format = moneyFormats.get(currency);
  if (!format) {
    format = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol', // "₺" instead of "TRY"
    });
    moneyFormats.set(currency, format);
  }
  return format.format(amount as Intl.StringNumericLiteral);
}

// "1000000042" -> "1000 0000 42": easier to read aloud and to compare.
export function formatAccountNumber(accountNumber: string): string {
  return accountNumber.replace(/^(\d{4})(\d{4})(\d+)$/, '$1 $2 $3');
}

export const CURRENCY_SYMBOLS: Record<string, string> = { TRY: '₺', USD: '$', EUR: '€' };

export const CURRENCY_NAMES: Record<string, string> = {
  TRY: 'Turkish lira',
  USD: 'US dollar',
  EUR: 'Euro',
};

// Why a money request failed, in words (the API sends the code). Reports and Activity.
export const FAILURE_REASON_LABELS: Record<FailureReason, string> = {
  INSUFFICIENT_FUNDS: 'Not enough balance',
  SOURCE_ACCOUNT_PASSIVE: 'Sending account was passive',
  TARGET_ACCOUNT_PASSIVE: 'Receiving account was passive',
  CURRENCY_MISMATCH: 'Different currencies',
  TIMED_OUT: 'Got stuck and was cancelled',
};

// "1 deposit", "3 deposits": English only needs an "s" for the words used here.
export function plural(count: number, word: string): string {
  return `${count} ${count === 1 ? word : `${word}s`}`;
}
