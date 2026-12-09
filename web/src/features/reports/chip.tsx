import type { ReactNode } from 'react';

// A pill button that stays pressed while its option is the chosen one (date presets,
// currency, bars per day/week/month).
export function Chip({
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
