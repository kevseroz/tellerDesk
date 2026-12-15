import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { safeNextPath } from '../api/auth';
import { mockApi, renderWithProviders, sentBodies } from '../test-utils';
import { LoginPage } from './login-page';

const TELLER = { id: '1', email: 'teller@tellerdesk.test', fullName: 'Deniz Kaya', role: 'TELLER' };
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
