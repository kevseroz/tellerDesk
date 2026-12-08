// The decoration of the Mint design: a lime circle with thin rings around it.
// Purely visual: hidden from screen readers and it never catches clicks.
// The parent needs "relative isolate overflow-hidden"; -z-10 puts the rings behind its content.
export function MintRings({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 440 440"
      fill="none"
      className={`pointer-events-none absolute -z-10 size-[440px] select-none text-lime-ink ${className}`}
    >
      <circle cx="220" cy="220" r="70" className="fill-lime" />
      {[110, 150, 190, 218].map((radius) => (
        <circle
          key={radius}
          cx="220"
          cy="220"
          r={radius}
          stroke="currentColor"
          strokeOpacity={0.09}
        />
      ))}
    </svg>
  );
}
