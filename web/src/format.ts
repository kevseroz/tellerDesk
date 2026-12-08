// How dates and numbers look everywhere in the app (one place, so they always match).
// The API sends UTC timestamps; they're shown in the user's own time zone.

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

// "2026-12-08T09:15:00.000Z" -> "8 Dec 2026"
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

// "Ayşe Nur Karadeniz" -> "AK": the first letters of the first and last word.
export function initials(fullName: string): string {
  const words = fullName.trim().split(/\s+/);
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words.at(-1)?.[0] ?? '') : '';
  return (first + last).toLocaleUpperCase('tr');
}
