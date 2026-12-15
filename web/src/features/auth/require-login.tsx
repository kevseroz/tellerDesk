import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { meQuery } from '../../api/auth';
import { ErrorState } from '../../components/error-state';

// Shows its pages only to a logged-in user. Anyone else goes to the login page, with the
// page they wanted in ?next=, so the login can bring them back to it.
// It also reacts later: when a request gets a 401, the session is marked as ended
// (query-client.ts) and this component sends the user to the login page.
export function RequireLogin({ children }: { children: ReactNode }) {
  const me = useQuery(meQuery);
  const location = useLocation();

  if (me.isPending) {
    return (
      <p role="status" className="sr-only">
        Loading…
      </p>
    );
  }
  if (me.isError) {
    // Not a 401 (that is "null"): the server couldn't be reached or failed.
    return (
      <main className="grid min-h-dvh place-items-center">
        <ErrorState
          title="Couldn't reach TellerDesk"
          error={me.error}
          onRetry={() => me.refetch()}
        />
      </main>
    );
  }
  if (!me.data) {
    const next = location.pathname + location.search;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  return children;
}
