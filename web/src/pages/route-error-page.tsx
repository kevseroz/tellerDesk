import { useRouteError } from 'react-router';
import { ErrorState } from '../components/error-state';

// Shown when a page crashes while rendering (a bug), instead of a blank white screen.
// It replaces only the page: the header and navigation stay, so the user can move on.
export function RouteErrorPage() {
  const error = useRouteError();
  return (
    <ErrorState
      title="This page stopped working"
      error={error}
      onRetry={() => window.location.reload()}
    />
  );
}
