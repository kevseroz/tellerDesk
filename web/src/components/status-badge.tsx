import type { AccountStatus } from '../api/types';

// Active / Passive, with a dot and a word: never color alone.
export function StatusBadge({
  status,
  className = '',
}: {
  status: AccountStatus;
  className?: string;
}) {
  const passive = status === 'PASSIVE';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
        passive ? 'bg-warn-bg text-warn-ink' : 'bg-green-bg text-green'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`size-1.5 rounded-full ${passive ? 'bg-warn' : 'bg-green'}`}
      />
      {passive ? 'Passive' : 'Active'}
    </span>
  );
}
