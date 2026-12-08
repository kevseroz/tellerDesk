import { errorMessage } from '../api/client';
import { AlertIcon, RetryIcon } from './icons';
import { Button } from './ui/button';

type Props = {
  title?: string;
  error: unknown;
  onRetry?: () => void;
};

// Shown in place of content that failed to load: what happened, and what to do next.
export function ErrorState({ title = "Couldn't load this", error, onRetry }: Props) {
  return (
    <div role="alert" className="flex flex-col items-center gap-1 px-6 py-16 text-center">
      <span className="mb-3 grid size-12 place-items-center rounded-full bg-danger-bg text-danger">
        <AlertIcon className="size-5" />
      </span>
      <p className="font-semibold">{title}</p>
      <p className="max-w-prose text-sm text-pretty text-muted">{errorMessage(error)}</p>
      {onRetry && (
        <Button className="mt-4" onClick={onRetry}>
          <RetryIcon />
          Try again
        </Button>
      )}
    </div>
  );
}
