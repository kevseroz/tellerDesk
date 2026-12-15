import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { endSession } from './auth';
import { ApiError } from './client';

// TanStack Query keeps the server data (customers, accounts, balances) in a cache,
// tracks loading and error states, and refetches when data may be old.
export function createQueryClient(): QueryClient {
  // A 401 from any request means the session has ended: it expired, the user logged out
  // in another tab, or an admin deactivated them. Then the app goes to the login page and
  // comes back to the same page after the login (RequireLogin).
  const onError = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) endSession(client);
  };

  const client = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        // Data younger than 10 seconds is shown from the cache without asking again.
        staleTime: 10_000,
        // Retry only when trying again can help: no answer, or a server error.
        // A 4xx (not found, not logged in, bad filter) gives the same answer every time.
        retry: (failureCount, error) =>
          failureCount < 2 &&
          error instanceof ApiError &&
          (error.status === 0 || error.status >= 500),
      },
      mutations: {
        // Never retry by itself: a request that moves money is only sent again on purpose,
        // and then with the same Idempotency-Key.
        retry: false,
      },
    },
  });
  return client;
}

export const queryClient = createQueryClient();
