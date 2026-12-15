// The TellerDesk mark: a lime "T" on a forest-green square. The T is also a desk seen
// from the front (a counter top on one leg). Same drawing as web/public/favicon.svg.
export function Logo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 28 28" className="size-7 shrink-0">
      <rect width="28" height="28" rx="8" className="fill-forest" />
      <rect x="7" y="8" width="14" height="3.5" rx="1.25" className="fill-lime" />
      <rect x="12.25" y="11" width="3.5" height="9" rx="1.25" className="fill-lime" />
    </svg>
  );
}
