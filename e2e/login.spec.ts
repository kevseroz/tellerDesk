import { expect, test } from '@playwright/test';
import { logIn, logOut, TELLER } from './helpers';

test('a logged-out visitor logs in and lands on the page they asked for', async ({ page }) => {
  await page.goto('/reports');
  await expect(page).toHaveURL(/\/login\?next=%2Freports$/);

  await page.getByLabel('Email').fill(TELLER.email);
  await page.getByLabel('Password').fill('not-the-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Email or password is wrong');

  await page.getByLabel('Password').fill(TELLER.password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL(/\/reports$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible();
});

test('logging out ends the session on the server, not only in the browser', async ({
  page,
  request,
}) => {
  await logIn(page, TELLER);
  const cookies = await page.context().cookies();
  const session = cookies.find((cookie) => cookie.name === 'tellerdesk_session');
  const oldCookie = { cookie: `tellerdesk_session=${session?.value}` };
  expect((await request.get('/api/auth/me', { headers: oldCookie })).status()).toBe(200);

  await logOut(page);
  await page.goto('/customers');
  await expect(page).toHaveURL(/\/login\?next=%2Fcustomers$/);
  // Someone who copied the cookie before the logout can't use it either.
  expect((await request.get('/api/auth/me', { headers: oldCookie })).status()).toBe(401);
});
