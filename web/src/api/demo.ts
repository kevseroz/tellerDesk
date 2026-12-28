import { queryOptions } from '@tanstack/react-query';
import { apiRequest } from './client';
import type { StaffUser } from './types';

// A login of the public demo, shown on the login page (passwords are public there).
export type DemoLogin = Pick<StaffUser, 'role' | 'fullName' | 'email'> & { password: string };

// The demo logins (GET /api/demo-logins). An empty list anywhere but the public demo.
export const demoLoginsQuery = queryOptions({
  // Under 'auth': not data of a session, so it stays cached when a session ends.
  queryKey: ['auth', 'demo-logins'],
  queryFn: async () => (await apiRequest<{ logins: DemoLogin[] }>('/demo-logins')).logins,
  staleTime: Infinity, // they never change while the page is open
});
