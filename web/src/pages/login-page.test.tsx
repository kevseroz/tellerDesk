import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { safeNextPath } from '../api/auth';
import { mockApi, renderWithProviders, sentBodies } from '../test-utils';
import { LoginPage } from './login-page';

const TELLER = { id: '1', email: 'teller@tellerdesk.test', fullName: 'Deniz Kaya', role: 'TELLER' };
const DEMO_LOGINS = [
  {
    role: 'TELLER',
    fullName: 'Deniz Kaya',
    email: 'teller@tellerdesk.test',
    password: 'teller-demo-pass',
  },
  {
    role: 'ADMIN',
    fullName: 'Selin Arslan',
    email: 'admin@tellerdesk.test',
    password: 'admin-demo-pass',
  },
];
const NOT_LOGGED_IN = { status: 401, body: { error: { code: 'UNAUTHORIZED', message: 'x' } } };

// The login page, plus a stand-in for every other page that says where we ended up.
function renderLogin(url = '/login') {
  renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="*" element={<p>Arrived at the app</p>} />
    </Routes>,
    { url },
  );
}

async function logIn(email: string, password: string) {
  const user = userEvent.setup();
  if (email) await user.type(screen.getByLabelText('Email'), email);
  if (password) await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Log in' }));
}

describe('LoginPage', () => {
  it('logs in with the trimmed email and opens the app', async () => {
    const fetchMock = mockApi((_method, url) =>
      url.pathname === '/api/auth/login' ? { body: TELLER } : NOT_LOGGED_IN,
    );
    renderLogin('/login?next=%2Freports');

    await logIn('  teller@tellerdesk.test  ', 'teller-demo-pass');

    expect(await screen.findByText('Arrived at the app')).toBeTruthy();
    expect(sentBodies(fetchMock, 'POST')).toEqual([
      { email: 'teller@tellerdesk.test', password: 'teller-demo-pass' },
    ]);
  });

  it("shows the API's message when the login is refused", async () => {
    mockApi((_method, url) =>
      url.pathname === '/api/auth/login'
        ? {
            status: 401,
            body: { error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is wrong' } },
          }
        : NOT_LOGGED_IN,
    );
    renderLogin();

    await logIn('teller@tellerdesk.test', 'wrong');

    expect((await screen.findByRole('alert')).textContent).toContain('Email or password is wrong');
    expect(screen.queryByText('Arrived at the app')).toBeNull();
  });

  it('explains a blocked login (too many attempts)', async () => {
    mockApi((_method, url) =>
      url.pathname === '/api/auth/login'
        ? {
            status: 429,
            body: {
              error: {
                code: 'TOO_MANY_REQUESTS',
                message: 'Too many failed logins. Try again in 15 minutes.',
              },
            },
          }
        : NOT_LOGGED_IN,
    );
    renderLogin();

    await logIn('teller@tellerdesk.test', 'guess');

    expect((await screen.findByRole('alert')).textContent).toContain('Try again in 15 minutes');
  });

  it('asks for both fields before sending anything', async () => {
    const fetchMock = mockApi(() => NOT_LOGGED_IN);
    renderLogin();

    await logIn('', '');

    expect(screen.getByText('Enter your email.')).toBeTruthy();
    expect(screen.getByText('Enter your password.')).toBeTruthy();
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
    expect(sentBodies(fetchMock, 'POST')).toEqual([]);
  });

  it('on the public demo, logs in as a demo user with one click', async () => {
    const fetchMock = mockApi((_method, url) => {
      if (url.pathname === '/api/demo-logins') return { body: { logins: DEMO_LOGINS } };
      if (url.pathname === '/api/auth/login') return { body: TELLER };
      return NOT_LOGGED_IN;
    });
    renderLogin();

    const demo = await screen.findByRole('region', { name: 'Try the demo' });
    expect(demo.textContent).toContain('teller@tellerdesk.test');
    expect(demo.textContent).toContain('Password: teller-demo-pass');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Log in as teller' }));

    expect(await screen.findByText('Arrived at the app')).toBeTruthy();
    expect(sentBodies(fetchMock, 'POST')).toEqual([
      { email: 'teller@tellerdesk.test', password: 'teller-demo-pass' },
    ]);
  });

  it('shows no demo logins anywhere but the public demo', async () => {
    const fetchMock = mockApi((_method, url) =>
      url.pathname === '/api/demo-logins' ? { body: { logins: [] } } : NOT_LOGGED_IN,
    );
    renderLogin();

    await vi.waitFor(() =>
      expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith('/demo-logins'))).toBe(
        true,
      ),
    );
    // The answer arrives a moment after the request: the card must not show up then either.
    await expect(
      screen.findByRole('region', { name: 'Try the demo' }, { timeout: 300 }),
    ).rejects.toThrow();
    expect(screen.queryByRole('button', { name: /Log in as/ })).toBeNull();
  });

  it('skips the form for someone who is already logged in', async () => {
    mockApi((_method, url) => (url.pathname === '/api/auth/me' ? { body: TELLER } : NOT_LOGGED_IN));
    renderLogin();

    expect(await screen.findByText('Arrived at the app')).toBeTruthy();
  });
});

describe('safeNextPath', () => {
  it('keeps a path on this site, with its query', () => {
    expect(safeNextPath('/customers/42?account=7')).toBe('/customers/42?account=7');
  });

  it('never leads to another site (open redirect)', () => {
    expect(safeNextPath('https://evil.example')).toBe('/customers');
    expect(safeNextPath('//evil.example')).toBe('/customers');
    expect(safeNextPath('/\\evil.example')).toBe('/customers');
  });

  it('falls back to the customer list when there is nothing useful', () => {
    expect(safeNextPath(null)).toBe('/customers');
    expect(safeNextPath('')).toBe('/customers');
    expect(safeNextPath('/login?next=/reports')).toBe('/customers');
  });
});
