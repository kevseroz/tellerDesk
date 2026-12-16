import { expect, test } from '@playwright/test';
import { addCustomer, ADMIN, liraAccount, logIn, logOut, openLiraAccount, TELLER } from './helpers';

test('only an admin sees the activity log and can make an account passive', async ({ page }) => {
  // The teller opens an account. They have no Activity page and no status switch.
  await logIn(page, TELLER);
  const customer = await addCustomer(page, 'Elif Şahin');
  await openLiraAccount(page);
  const accountPage = page.url();
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Customers' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Activity' })).toHaveCount(0);
  await expect(liraAccount(page).getByRole('button', { name: 'Make passive' })).toHaveCount(0);
  await page.goto('/activity');
  await expect(page.getByText('Only admins can see activity')).toBeVisible();
  await logOut(page);

  // The admin sees what the teller did, and that it was the teller.
  await logIn(page, ADMIN);
  await nav.getByRole('link', { name: 'Activity' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Activity' })).toBeVisible();
  const opened = page
    .getByRole('row')
    .filter({ hasText: 'Opened an account' })
    .filter({ hasText: customer });
  await expect(opened).toContainText(TELLER.name);

  // The admin makes the account passive: no money can move then.
  await page.goto(accountPage);
  const account = liraAccount(page);
  await account.getByRole('button', { name: 'Make passive' }).click();
  await expect(page.getByText('Account is now passive')).toBeVisible();
  await expect(account.getByRole('button', { name: 'Deposit', exact: true })).toBeDisabled();
});
