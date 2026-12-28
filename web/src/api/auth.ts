import { queryOptions, useQuery, type QueryClient } from '@tanstack/react-query';
import { ApiError, apiRequest } from './client';
import type { StaffUser } from './types';

export const ME_QUERY_KEY = ['auth', 'me'] as const;

// Who is logged in: the user, or null when nobody is. "Not logged in" is a normal answer
// here, not an error, so a 401 becomes null.
export const meQuery = queryOptions({
  queryKey: ME_QUERY_KEY,
  queryFn: async (): Promise<StaffUser | null> => {
    try {
      return await apiRequest<StaffUser>('/auth/me');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
});

// True when the logged-in user is an admin. Only to show or hide things in the app:
// the API checks the role on every request anyway, so hiding a button is no protection.
export function useIsAdmin(): boolean {
  const { data: user } = useQuery(meQuery);
  return user?.role === 'ADMIN';
}

// The answer sets the session cookie; the browser keeps it, this code never sees it.
export function login(email: string, password: string): Promise<StaffUser> {
  return apiRequest<StaffUser>('/auth/login', { method: 'POST', body: { email, password } });
}

export function logout(): Promise<void> {
  return apiRequest<void>('/auth/logout', { method: 'POST' });
}

// Marks "nobody is logged in", which sends the user to the login page (RequireLogin), and
// forgets everything loaded in this session, so none of it shows up in the next one.
export function endSession(queryClient: QueryClient): void {
  queryClient.setQueryData(ME_QUERY_KEY, null);
  removeSessionData(queryClient);
}

// After a login: the new user, and nothing cached from an earlier session.
export function startSession(queryClient: QueryClient, user: StaffUser): void {
  removeSessionData(queryClient);
  queryClient.setQueryData(ME_QUERY_KEY, user);
}

// Every cached answer except those under "auth": who is logged in (the pages watching it
// must keep it) and the demo logins (they belong to no session).
function removeSessionData(queryClient: QueryClient): void {
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== ME_QUERY_KEY[0] });
}

// Where to go after logging in. `next` comes from the URL, so anyone can write a link
// like /login?next=https://evil.example: only a path on this site is accepted
// ("//evil.example" would also leave the site), otherwise the customer list.
export function safeNextPath(next: string | null): string {
  const leavesTheSite = !next?.startsWith('/') || next.startsWith('//') || next.startsWith('/\\');
  if (!next || leavesTheSite || next.startsWith('/login')) {
    return '/customers';
  }
  return next;
}
