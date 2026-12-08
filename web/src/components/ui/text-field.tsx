import { useId, type ComponentProps, type ReactNode } from 'react';
import { AlertIcon } from '../icons';

type Props = ComponentProps<'input'> & {
  label: ReactNode;
  error?: string;
  hint?: ReactNode;
};

// A labelled input with an optional hint or error message under it.
// - The label is a real <label for>, so clicking it focuses the input.
// - aria-invalid + aria-describedby: a screen reader announces "invalid" and reads the error.
// - The error has an icon and text, not only a red border (color alone is not enough).
// - text-base (16px) on phones: iOS zooms into any input with smaller text.
export function TextField({ label, error, hint, className = '', ...input }: Props) {
  const id = useId();
  const messageId = `${id}-message`;
  const hasMessage = Boolean(error || hint);

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={hasMessage ? messageId : undefined}
        className={`h-11 w-full rounded-xl border border-field bg-panel px-3.5 text-base text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus aria-invalid:border-danger sm:text-sm ${className}`}
        {...input}
      />
      {error ? (
        <p id={messageId} className="flex items-start gap-1.5 text-sm text-danger">
          <AlertIcon className="mt-0.5 size-4" />
          {error}
        </p>
      ) : hint ? (
        <p id={messageId} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
