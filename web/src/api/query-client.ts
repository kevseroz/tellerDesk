import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './client';

// TanStack Query keeps the server data (customers, accounts, balances) in a cache,
// tracks loading and error states, and refetches when data may be old.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Data younger than 10 seconds is shown from the cache without asking again.
      staleTime: 10_000,
      // Retry only when trying again can help: no answer, or a server error.
      // A 4xx (not found, invalid key, bad filter) gives the same answer every time.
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
