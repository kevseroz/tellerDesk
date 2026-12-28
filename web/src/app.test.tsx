import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createQueryClient } from './api/query-client';
import type { StaffUser } from './api/types';
import { routes } from './router';
import { mockApi } from './test-utils';

const TELLER: StaffUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'teller@tellerdesk.test',
  fullName: 'Deniz Kaya',
  role: 'TELLER',
};

const EMPTY_PAGE = { data: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } };
const NOT_LOGGED_IN = { status: 401, body: { error: { code: 'UNAUTHORIZED', message: 'x' } } };

// Like mockApi, but GET /api/demo-logins answers like the real API outside the demo:
// public, and an empty list.
function mockAppApi(answer: Parameters<typeof mockApi>[0]) {
  return mockApi((method, url) =>
    url.pathname === '/api/demo-logins' ? { body: { logins: [] } } : answer(method, url),
  );
}

// The whole app (all routes, the real query client with its 401 handling) at a URL.
function renderApp(url: string) {
  const router = createMemoryRouter(routes, { initialEntries: [url] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

function currentUrl(router: ReturnType<typeof renderApp>) {
  return router.state.location.pathname + router.state.location.search;
}

describe('App login flow', () => {
  it('sends a visitor to the login page, and back to the same page after logging in', async () => {
    let loggedIn = false;
    mockAppApi((_method, url) => {
      if (url.pathname === '/api/auth/login') {
        loggedIn = true;
        return { body: TELLER };
      }
      if (!loggedIn) return NOT_LOGGED_IN;
      if (url.pathname === '/api/auth/me') return { body: TELLER };
      return { body: EMPTY_PAGE };
    });
    const router = renderApp('/customers?search=ada');

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeTruthy();
    expect(currentUrl(router)).toBe(`/login?next=${encodeURIComponent('/customers?search=ada')}`);

    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), TELLER.email);
    await user.type(screen.getByLabelText('Password'), 'teller-demo-pass');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('heading', { name: 'Customers' })).toBeTruthy();
    expect(currentUrl(router)).toBe('/customers?search=ada');
    expect(screen.getByText('Deniz Kaya')).toBeTruthy(); // in the header
  });

  it('goes to the login page when the session ends while working (any 401)', async () => {
    let sessionEnded = false;
    mockAppApi((_method, url) => {
      if (sessionEnded) return NOT_LOGGED_IN;
      if (url.pathname === '/api/auth/me') return { body: TELLER };
      // The session expires right during the first page's request.
      sessionEnded = true;
      return NOT_LOGGED_IN;
    });
    const router = renderApp('/customers');

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeTruthy();
    expect(currentUrl(router)).toBe(`/login?next=${encodeURIComponent('/customers')}`);
  });

  it('logs out: ends the session on the server and shows the login page', async () => {
    let loggedIn = true;
    const fetchMock = mockAppApi((_method, url) => {
      if (url.pathname === '/api/auth/logout') {
        loggedIn = false;
        return { status: 204 };
      }
      if (!loggedIn) return NOT_LOGGED_IN;
      if (url.pathname === '/api/auth/me') return { body: TELLER };
      return { body: EMPTY_PAGE };
    });
    renderApp('/customers');

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeTruthy();
    const logoutCalls = fetchMock.mock.calls.filter(([url]) => url === '/api/auth/logout');
    expect(logoutCalls).toHaveLength(1);
  });

  it('shows the app at once to someone who is already logged in', async () => {
    mockAppApi((_method, url) =>
      url.pathname === '/api/auth/me' ? { body: TELLER } : { body: EMPTY_PAGE },
    );
    const router = renderApp('/');

    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeTruthy();
    await waitFor(() => expect(currentUrl(router)).toBe('/customers'));
  });

  it('shows the Activity link to admins only', async () => {
    const ADMIN: StaffUser = { ...TELLER, fullName: 'Selin Arslan', role: 'ADMIN' };
    let me = TELLER;
    mockAppApi((_method, url) =>
      url.pathname === '/api/auth/me' ? { body: me } : { body: EMPTY_PAGE },
    );

    renderApp('/customers');
    const tellerNav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(tellerNav).getByRole('link', { name: 'Reports' })).toBeTruthy();
    expect(within(tellerNav).queryByRole('link', { name: 'Activity' })).toBeNull();
    cleanup(); // a fresh app (and cache) for the admin

    me = ADMIN;
    renderApp('/customers');
    const adminNav = await screen.findByRole('navigation', { name: 'Main' });
    expect(await within(adminNav).findByRole('link', { name: 'Activity' })).toBeTruthy();
  });
});
